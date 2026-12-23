import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bsPrice,
  bsImpliedVol,
  bsGreeks,
  parseExpiryDate,
  enrichChainWithGreeksAndGex,
  parseParticipantOiCsv,
} from '../worker-src/lib/derivatives-desk.mjs';
import { classifyCompounderLenses } from '../worker-src/lib/compounder-screener.mjs';

const approx = (actual, expected, tol, msg) => {
  assert.ok(Number.isFinite(actual), `${msg || 'value'} must be finite, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || 'mismatch'}: expected ${expected} ± ${tol}, got ${actual}`);
};

test('Black-Scholes satisfies put-call parity and round-trips IV', () => {
  const S = 24500, K = 24500, T = 14 / 365, r = 0.065, sigma = 0.18;
  const c = bsPrice('call', S, K, T, r, sigma);
  const p = bsPrice('put', S, K, T, r, sigma);
  const rhs = S - K * Math.exp(-r * T);
  approx(c - p, rhs, 0.05, 'put-call parity');
  approx(bsImpliedVol('call', c, S, K, T, r), sigma, 0.002, 'IV solver ATM call');
  approx(bsImpliedVol('put', p, S, K, T, r), sigma, 0.002, 'IV solver ATM put');
  approx(bsImpliedVol('call', bsPrice('call', 1000, 1100, 30 / 365, r, 0.42), 1000, 1100, 30 / 365, r), 0.42, 0.003, 'IV solver OTM high-vol');
});

test('Black-Scholes Greeks satisfy textbook identities', () => {
  const S = 24500, K = 24600, T = 10 / 365, r = 0.065, sigma = 0.16;
  const gc = bsGreeks('call', S, K, T, r, sigma);
  const gp = bsGreeks('put', S, K, T, r, sigma);
  assert.ok(gc.delta > 0 && gc.delta < 1);
  assert.ok(gp.delta < 0 && gp.delta > -1);
  approx(gc.delta - gp.delta, 1, 0.001, 'call delta - put delta = 1');
  approx(gc.gamma, gp.gamma, 1e-6, 'call/put gamma equal');
  approx(gc.vega, gp.vega, 0.005, 'call/put vega equal');
  assert.ok(gc.gamma > 0 && gc.vega > 0 && gc.theta < 0 && gc.rho > 0 && gp.rho < 0);
});

test('parseExpiryDate handles ISO and NSE DD-Mon-YYYY formats', () => {
  assert.equal(parseExpiryDate('2026-12-31'), '2026-12-31');
  assert.equal(parseExpiryDate('31-Dec-2026'), '2026-12-31');
  assert.equal(parseExpiryDate('07-Jan-2027'), '2027-01-07');
  assert.equal(parseExpiryDate('bad'), null);
});

test('enrichChainWithGreeksAndGex preserves ALL strikes (no ±6% clip) and fills BS fallback Greeks', () => {
  const spot = 1000;
  const rawRows = [700, 800, 900, 950, 1000, 1050, 1100, 1200, 1300].map((strike) => ({
    strike,
    call: { oi: strike >= 1000 ? 150000 : 20000, changeOI: 5000, volume: 12000, price: Math.max(1, spot - strike + 20), iv: 18, delta: null, gamma: null, theta: null, vega: null },
    put: { oi: strike <= 1000 ? 180000 : 15000, changeOI: 6000, volume: 14000, price: Math.max(1, strike - spot + 20), iv: 19, delta: null, gamma: null, theta: null, vega: null },
  }));
  const out = enrichChainWithGreeksAndGex({
    symbol: 'TEST',
    source: 'NSE Option Chain (Public)',
    spot,
    expiry: '2027-01-28',
    expiries: ['2027-01-28'],
    rawRows,
    nowMs: Date.parse('2026-12-22T10:00:00Z'),
  });
  assert.equal(out.strikeCount, 9, 'must keep far ±30% strikes with zero clipping');
  assert.equal(out.greekMode, 'bs');
  assert.equal(out.summary.atmStrike, 1000);
  assert.ok(Number.isFinite(out.summary.pcrOI) && out.summary.pcrOI > 0);
  assert.ok(Number.isFinite(out.summary.maxPain));
  assert.ok(Number.isFinite(out.summary.netGexCr));
  assert.ok(out.rows[4].call.vega > 0 && out.rows[4].call.gamma > 0 && out.rows[4].call.theta < 0);
});

test('enrichChainWithGreeksAndGex preserves broker Greeks when supplied', () => {
  const out = enrichChainWithGreeksAndGex({
    symbol: 'NIFTY',
    source: 'Upstox Live Option Chain',
    spot: 24000,
    expiry: '2026-12-31',
    expiries: ['2026-12-31'],
    rawRows: [{
      strike: 24000,
      call: { oi: 100000, changeOI: 1000, volume: 5000, price: 220, iv: 14.2, delta: 0.5123, gamma: 0.000711, theta: -15.4, vega: 12.8, rho: 4.1 },
      put: { oi: 120000, changeOI: 2000, volume: 6000, price: 195, iv: 14.8, delta: -0.4877, gamma: 0.000711, theta: -14.2, vega: 12.8, rho: -3.9 },
    }],
    nowMs: Date.parse('2026-12-22T10:00:00Z'),
  });
  assert.equal(out.greekMode, 'broker');
  assert.equal(out.rows[0].call.delta, 0.5123);
  assert.equal(out.rows[0].call.vega, 12.8);
  assert.equal(out.rows[0].call.greekSource, 'broker');
});

test('parseParticipantOiCsv maps columns dynamically by header (even if Call Short precedes Put Long)', () => {
  const csv = [
    'Participant wise Open Interest (no. of contracts) as on Dec 22, 2026',
    'Client Type,Future Index Long,Future Index Short,Future Stock Long,Future Stock Short,Option Index Call Long,Option Index Call Short,Option Index Put Long,Option Index Put Short,Option Stock Call Long,Option Stock Put Long,Option Stock Call Short,Option Stock Put Short,Total Long Contracts,Total Short Contracts',
    'Client,100,50,200,100,300,100,400,250,50,60,30,40,1110,570',
    'DII,20,40,100,300,10,5,30,10,0,0,5,10,160,365',
    'FII,60,140,250,150,150,200,220,100,80,70,60,50,830,700',
    'Pro,40,20,100,100,100,255,150,440,20,30,55,60,440,930',
  ].join('\n');
  const parsed = parseParticipantOiCsv(csv, '2026-12-22');
  assert.equal(parsed.parties.length, 4);
  const fii = parsed.parties.find((p) => p.party === 'FII');
  assert.equal(fii.futIndex.net, -80);
  approx(fii.futIndex.lsRatioPct, 30.0, 0.1, 'FII idx fut L/S %');
  assert.equal(fii.optIdxCall.net, -50); // 150 - 200 (must NOT confuse with Put Long 220!)
  assert.equal(fii.optIdxPut.net, 120); // 220 - 100
});

test('classifyCompounderLenses identifies cash-backed growth, capex runway, delivery trail, and exempts banks', () => {
  const realCash = classifyCompounderLenses({
    marketCapCr: 8500, revGrowth: 26, epsGrowth: 35, roe: 24, roic: 22, opm: 19,
    de: 0.2, cfoToPat: 0.92, capexToRevPct: 7.5, fcfCr: 420,
    close: 500, ema200: 410, ema50: 470, from52wHighPct: -5,
    turnoverCr: 25, accumStreak: 3, deliveryZScore: 1.4,
    industry: 'Electronic Equipment', sector: 'Technology',
  });
  assert.ok(realCash.includes('cash_growth'));
  assert.ok(realCash.includes('capex_runway'));
  assert.ok(realCash.includes('smart_trail'));

  const fakeProfit = classifyCompounderLenses({
    marketCapCr: 8500, revGrowth: 26, epsGrowth: 35, roe: 24, roic: 22, opm: 19,
    de: 0.2, cfoToPat: 0.2, capexToRevPct: 1, fcfCr: -100,
    close: 500, ema200: 410, ema50: 470, from52wHighPct: -5,
    industry: 'Electronic Equipment', sector: 'Technology',
  });
  assert.ok(!fakeProfit.includes('cash_growth'), 'accounting profit without cash must NOT pass cash_growth');

  const bank = classifyCompounderLenses({
    marketCapCr: 15000, revGrowth: 22, epsGrowth: 28, roe: 18, roic: null, opm: 32,
    de: 5.5, cfoToPat: null, fcfCr: null, close: 220, ema200: 185, ema50: 210, from52wHighPct: -4,
    industry: 'Regional Banks', sector: 'Finance',
  });
  assert.ok(bank.includes('cash_growth'), 'banks must NOT be penalized for high D/E or missing CFO/PAT');
  assert.ok(bank.includes('capex_runway'));
});

test('account-broker injects D1 Upstox session cookie on derivatives-desk and derivatives-levels', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../worker-src/lib/account-broker.mjs', import.meta.url), 'utf8');
  assert.match(src, /derivatives-desk\$/);
  assert.match(src, /derivatives-levels\$/);
});

test('routeDerivativesDesk surfaces diagnostics when upstream feeds fail without poisoning cache', async () => {
  const { routeDerivativesDesk } = await import('../worker-src/lib/derivatives-desk.mjs');
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('blocked', { status: 403 });
  try {
    const P = { cached: async (_k, fn) => fn() };
    const req = new Request('https://equora-research.equora-public.workers.dev/api/v2/derivatives-desk?view=chain&symbol=NIFTY');
    const res = await routeDerivativesDesk(req, {}, new URL(req.url), { P, monitor: null, Symbols: null, upstoxSession: async () => null });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.available, false);
    assert.equal(body.upstoxConnected, false);
    assert.ok(Array.isArray(body.diagnostics) && body.diagnostics.length >= 2);
    assert.ok(body.diagnostics.some((d) => /Upstox:/.test(d)));
    assert.ok(body.diagnostics.some((d) => /NSE Public:/.test(d)));
  } finally {
    globalThis.fetch = origFetch;
  }
});
