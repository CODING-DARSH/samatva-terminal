import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import worker from '../dist/worker.js';
import { analyzeOptionChainPayload } from '../worker-src/lib/derivatives-levels.mjs';
import { analyzeOrderPressure } from '../worker-src/lib/hosted-upstox.mjs';

const require = createRequire(import.meta.url);
const P = require('../worker-src/cloud/providers.cjs');
const Pro = require('../worker-src/cloud/advanced.cjs');
const OracleCore = require('../worker-src/oracle/oracle-core.cjs');
const BreakoutCore = require('../worker-src/breakout/breakout-core.cjs');
const SingularityCore = require('../worker-src/singularity/singularity-core.cjs');
const Monitor = require('../worker-src/lib/market-monitor.cjs');

const origin = 'https://equora-research.equora-public.workers.dev';
const baseEnv = {
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  EQUORA_AUTH_KEY: 'ab'.repeat(32),
  ASSETS: {
    fetch: async (req) => new Response('ok:' + new URL(req.url).pathname, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }),
  },
};

function urlStr(input) {
  return typeof input === 'string' ? input : (input?.href || input?.url || String(input));
}

function makeDailyYahoo(count = 340, startPrice = 1200, seedShift = 0.002) {
  const startSec = Math.floor(Date.UTC(2025, 0, 2, 3, 45) / 1000);
  const ts = [], open = [], high = [], low = [], close = [], volume = [], adj = [];
  let px = startPrice, sec = startSec;
  while (ts.length < count) {
    const d = new Date(sec * 1000).getUTCDay();
    if (d !== 0 && d !== 6) {
      const i = ts.length;
      const drift = seedShift + Math.sin(i * 0.17) * 0.014;
      const o = px;
      const c = Number((o * (1 + drift)).toFixed(2));
      const h = Number((Math.max(o, c) * 1.012).toFixed(2));
      const l = Number((Math.min(o, c) * 0.989).toFixed(2));
      ts.push(sec);
      open.push(o); high.push(h); low.push(l); close.push(c); adj.push(c);
      volume.push(1_200_000 + (i % 15) * 90_000);
      px = c;
    }
    sec += 86400;
  }
  return {
    chart: {
      result: [{
        meta: { currency: 'INR', exchangeName: 'NSI', dataGranularity: '5m', exchangeTimezoneName: 'Asia/Kolkata', regularMarketPrice: close.at(-1), regularMarketTime: ts.at(-1) },
        timestamp: ts,
        indicators: { quote: [{ open, high, low, close, volume }], adjclose: [{ adjclose: adj }] },
      }],
    },
  };
}

function makeIntradayYahoo(days = 2, startPrice = 1500) {
  const ts = [], open = [], high = [], low = [], close = [], volume = [];
  let px = startPrice;
  const baseDays = [Date.UTC(2026, 11, 1, 3, 45), Date.UTC(2026, 11, 2, 3, 45)];
  for (let d = 0; d < Math.min(days, baseDays.length); d++) {
    const dayStart = Math.floor(baseDays[d] / 1000);
    for (let i = 0; i < 74; i++) {
      const o = px;
      const c = Number((o * (1 + Math.cos((d * 74 + i) * 0.23) * 0.004)).toFixed(2));
      ts.push(dayStart + i * 300);
      open.push(o);
      high.push(Number((Math.max(o, c) * 1.002).toFixed(2)));
      low.push(Number((Math.min(o, c) * 0.998).toFixed(2)));
      close.push(c);
      volume.push(45_000 + (i % 7) * 5_000);
      px = c;
    }
  }
  return {
    chart: {
      result: [{
        meta: { currency: 'INR', exchangeName: 'NSI', dataGranularity: '5m', exchangeTimezoneName: 'Asia/Kolkata', regularMarketPrice: close.at(-1), regularMarketTime: ts.at(-1) },
        timestamp: ts,
        indicators: { quote: [{ open, high, low, close, volume }] },
      }],
    },
  };
}

function makeHistBars(count = 320, startPrice = 1300, seed = 0.0018) {
  const rows = [];
  let sec = Math.floor(Date.UTC(2024, 6, 1) / 1000);
  let px = startPrice;
  while (rows.length < count) {
    const d = new Date(sec * 1000).getUTCDay();
    if (d !== 0 && d !== 6) {
      const i = rows.length;
      const c = Number((px * (1 + seed + Math.sin(i * 0.21) * 0.013)).toFixed(2));
      rows.push({
        t: sec * 1000,
        o: px,
        h: Number((Math.max(px, c) * 1.011).toFixed(2)),
        l: Number((Math.min(px, c) * 0.99).toFixed(2)),
        c,
        adjC: c,
        v: 1_500_000 + (i % 12) * 80_000,
      });
      px = c;
    }
    sec += 86400;
  }
  return {
    bars: rows,
    adjusted: 'split-and-dividend',
    source: 'Yahoo test fixture',
  };
}

test('P.cached performs singleflight deduplication and cachedJsonResponse reuses serialized payload', async () => {
  let runs = 0;
  const key = 'test:singleflight:' + Date.now() + ':' + Math.random();
  const loader = async () => {
    runs++;
    await new Promise((r) => setTimeout(r, 15));
    return { val: 42, runs };
  };
  const results = await Promise.all([
    P.cached(key, loader, 5000),
    P.cached(key, loader, 5000),
    P.cached(key, loader, 5000),
    P.cached(key, loader, 5000),
  ]);
  assert.equal(runs, 1);
  assert.deepEqual(results[0], { val: 42, runs: 1 });
  assert.deepEqual(results[3], results[0]);

  let jsonRuns = 0;
  const jKey = 'test:jsonresp:' + Date.now() + ':' + Math.random();
  const makeResp = async () => P.cachedJsonResponse(jKey, async () => {
    jsonRuns++;
    return { ok: true, count: jsonRuns };
  }, 5000, { 'Cache-Control': 'public, max-age=10' });
  const r1 = await makeResp();
  const r2 = await makeResp();
  assert.equal(jsonRuns, 1);
  assert.equal(r1.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.deepEqual(await r1.json(), { ok: true, count: 1 });
  assert.deepEqual(await r2.json(), { ok: true, count: 1 });
});

test('DerivativesLevels O(S) prefix-sum Max Pain matches exact O(S^2) formula', () => {
  const spot = 24120;
  const expiry = '28-Nov-2026';
  const rows = [
    { strikePrice: 23800, expiryDate: expiry, CE: { openInterest: 15000, changeinOpenInterest: 500, impliedVolatility: 12 }, PE: { openInterest: 85000, changeinOpenInterest: 4000, impliedVolatility: 14 } },
    { strikePrice: 23900, expiryDate: expiry, CE: { openInterest: 22000, changeinOpenInterest: 1000, impliedVolatility: 11.8 }, PE: { openInterest: 115000, changeinOpenInterest: 8000, impliedVolatility: 13.5 } },
    { strikePrice: 24000, expiryDate: expiry, CE: { openInterest: 48000, changeinOpenInterest: 2200, impliedVolatility: 11.5 }, PE: { openInterest: 195000, changeinOpenInterest: 14000, impliedVolatility: 13 } },
    { strikePrice: 24100, expiryDate: expiry, CE: { openInterest: 130000, changeinOpenInterest: 9500, impliedVolatility: 11.2, lastPrice: 125 }, PE: { openInterest: 140000, changeinOpenInterest: 9000, impliedVolatility: 12.1, lastPrice: 105 } },
    { strikePrice: 24200, expiryDate: expiry, CE: { openInterest: 210000, changeinOpenInterest: 18000, impliedVolatility: 11.9 }, PE: { openInterest: 62000, changeinOpenInterest: -2000, impliedVolatility: 12.6 } },
    { strikePrice: 24300, expiryDate: expiry, CE: { openInterest: 165000, changeinOpenInterest: 11000, impliedVolatility: 12.4 }, PE: { openInterest: 29000, changeinOpenInterest: -1500, impliedVolatility: 13.2 } },
    { strikePrice: 24400, expiryDate: expiry, CE: { openInterest: 95000, changeinOpenInterest: 5000, impliedVolatility: 12.8 }, PE: { openInterest: 12000, changeinOpenInterest: -500, impliedVolatility: 14.0 } },
  ];
  const analyzed = analyzeOptionChainPayload({
    records: { underlyingValue: spot, expiryDates: [expiry], data: rows },
  }, 'NIFTY');
  assert.ok(analyzed);

  let expectedMaxPain = null;
  let minPayout = Infinity;
  for (const cand of rows) {
    let payout = 0;
    for (const r of rows) {
      if (cand.strikePrice > r.strikePrice) payout += (cand.strikePrice - r.strikePrice) * r.CE.openInterest;
      if (cand.strikePrice < r.strikePrice) payout += (r.strikePrice - cand.strikePrice) * r.PE.openInterest;
    }
    if (payout < minPayout) {
      minPayout = payout;
      expectedMaxPain = cand.strikePrice;
    }
  }
  assert.equal(analyzed.maxPain, expectedMaxPain);
});

test('/api/v2/pro?raw=1 and /api/v2/intraday-history?raw=1 match full endpoints when evaluated by Web Worker math', async (t) => {
  const stockDaily = makeDailyYahoo(340, 1300, 0.0021);
  const benchDaily = makeDailyYahoo(340, 24000, 0.0014);
  // Keep the two recorded sessions inside the five-day provider window.
  t.mock.method(Date,'now',()=>Date.UTC(2026,11,2,12));
  const intra5m = makeIntradayYahoo(2, 1520);

  t.mock.method(globalThis, 'fetch', async (input) => {
    const u = urlStr(input);
    if (u.includes('%5ENSEI') || u.includes('^NSEI')) return Response.json(benchDaily);
    if (u.includes('interval=5m')) return Response.json(intra5m);
    if (u.includes('RELIANCE.NS') || u.includes('INFY.NS')) return Response.json(stockDaily);
    return new Response('[]', { status: 200 });
  });

  const [fullProRes, rawProRes] = await Promise.all([
    worker.fetch(new Request(origin + '/api/v2/pro?symbol=RELIANCE&frame=daily&range=1y&preview=1', {
      headers: { 'cf-connecting-ip': '203.0.113.10' },
    }), baseEnv),
    worker.fetch(new Request(origin + '/api/v2/pro?symbol=RELIANCE&frame=daily&range=1y&preview=1&raw=1', {
      headers: { 'cf-connecting-ip': '203.0.113.11' },
    }), baseEnv),
  ]);
  assert.equal(fullProRes.status, 200);
  assert.equal(rawProRes.status, 200);

  const fullPro = await fullProRes.json();
  const rawPro = await rawProRes.json();
  assert.ok(Array.isArray(rawPro.rawBars) && rawPro.rawBars.length > 200);
  assert.equal(rawPro.chart, undefined);

  const built = Pro.build(rawPro.rawBars, rawPro.benchmarkRawBars, { frame: rawPro.frame });
  assert.equal(built.chart.length, fullPro.chart.length);
  const aLast = built.chart.at(-1);
  const bLast = fullPro.chart.at(-1);
  assert.equal(aLast.c, bLast.c);
  assert.ok(Math.abs((aLast.rsi ?? 0) - (bLast.rsi ?? 0)) < 1e-9);
  assert.ok(Math.abs((aLast.stochRsiK ?? 0) - (bLast.stochRsiK ?? 0)) < 1e-9);
  assert.ok(Math.abs((aLast.ema200 ?? 0) - (bLast.ema200 ?? 0)) < 1e-9);
  assert.equal(built.relative.rows.length, fullPro.relative.rows.length);

  const [fullIntraRes, rawIntraRes] = await Promise.all([
    worker.fetch(new Request(origin + '/api/v2/intraday-history?symbol=INFY&frame=m5&range=5d', {
      headers: { 'cf-connecting-ip': '203.0.113.12' },
    }), baseEnv),
    worker.fetch(new Request(origin + '/api/v2/intraday-history?symbol=INFY&frame=m5&range=5d&raw=1', {
      headers: { 'cf-connecting-ip': '203.0.113.13' },
    }), baseEnv),
  ]);
  assert.equal(fullIntraRes.status, 200);
  assert.equal(rawIntraRes.status, 200);
  const fullIntra = await fullIntraRes.json();
  const rawIntra = await rawIntraRes.json();
  assert.ok(Array.isArray(rawIntra.rawBars) && rawIntra.rawBars.length > 50);
  const dec = Pro.decorate(rawIntra.rawBars);
  assert.equal(dec.chart.length, fullIntra.chart.length);
  assert.equal(dec.chart.at(-1).c, fullIntra.chart.at(-1).c);
  assert.ok(Math.abs((dec.chart.at(-1).vwap ?? 0) - (fullIntra.chart.at(-1).vwap ?? 0)) < 1e-9);
});

test('OracleCore, BreakoutCore, and SingularityCore compute validly without server secrets', () => {
  const stockHist = makeHistBars(320, 1300, 0.0018);
  const benchHist = makeHistBars(320, 24000, 0.0012);

  const oracle = OracleCore.computeOracleFromHistories({
    symbol: 'RELIANCE',
    stockHist,
    benchHist,
    body: { mode: 'optimize', capital: 500000, maxMonetaryLoss: 10000, horizon: 10, includeWalkForward: false },
    isEdgeRuntime: false,
    now: Date.now(),
  });
  assert.equal(oracle.status, 'OK');
  assert.ok(oracle.result.primaryRecommendation.sizing.sizing.shares > 0);
  assert.ok(Number.isFinite(oracle.result.primaryRecommendation.monteCarlo.primary.summary.netVaR95Pct));

  const bo = BreakoutCore.analyzeFromHistories({
    stockHist,
    benchHist,
    symbol: 'RELIANCE',
    horizon: 15,
    capital: 500000,
    maxMonetaryLoss: 10000,
    slippageBps: 5,
    brokerageMode: 'zero',
    deep: true,
    isEdge: false,
  });
  assert.equal(bo.status, 'OK');
  assert.ok(Number.isFinite(bo.levels.entryTrigger) && Number.isFinite(bo.levels.stopLoss) && Number.isFinite(bo.levels.target2));
  assert.ok(bo.chartBlueprint?.levels?.entryTrigger > 0);
  assert.ok(bo.chartBlueprint?.sizingSummary);

  const sing = SingularityCore.runSingularityLocalFromHistories({
    stockHist,
    benchHist,
    symbol: 'RELIANCE',
    horizon: 10,
  });
  assert.equal(sing.status, 'OK');
  assert.ok(sing.ai || sing.aiResult || sing.regime || sing.regimePanel);
});

test('CSP permits Web Workers, ESM chunks + compute worker bundle build cleanly, and /connections respects cache & ?fresh=1', async (t) => {
  const rootRes = await worker.fetch(new Request(origin + '/'), baseEnv);
  assert.equal(rootRes.status, 200);
  const csp = rootRes.headers.get('content-security-policy') || '';
  assert.match(csp, /worker-src 'self' blob:/);

  const html = fs.readFileSync(new URL('../hosted-assets/index.html', import.meta.url), 'utf8');
  assert.match(html, /<meta name="equora-worker" content="\/compute-worker\.bundle\.js\?v=[a-f0-9]+">/);
  assert.match(html, /<script type="module" src="\/workspace\.bundle\.js\?v=[a-f0-9]+">/);
  assert.ok(fs.existsSync(new URL('../hosted-assets/compute-worker.bundle.js', import.meta.url)));
  const chunkFiles = fs.readdirSync(new URL('../hosted-assets/chunks', import.meta.url)).filter((f) => f.endsWith('.js'));
  assert.ok(chunkFiles.length >= 8, `Expected lazy route chunks, found ${chunkFiles.length}`);

  let tNow = Date.now();
  t.mock.method(Date, 'now', () => tNow);
  let nseProbes = 0;
  t.mock.method(globalThis, 'fetch', async (input) => {
    const u = urlStr(input);
    if (u.includes('finance.yahoo.com')) {
      return Response.json(makeDailyYahoo(5, 1300, 0.001));
    }
    if (u.includes('nseindia.in/api/allIndices')) {
      nseProbes++;
      return Response.json({
        data: [{ indexSymbol: 'NIFTY 50', last: 24100, percentChange: 0.4, variation: 95, timestamp: '03-Dec-2026 15:30:00' }],
        timestamp: '03-Dec-2026 15:30:00',
      });
    }
    return new Response('[]', { status: 200, headers: { 'set-cookie': 'nsit=1' } });
  });

  // First seed edge-connections:public cache and nse:index-snapshot cache
  const rSeed = await worker.fetch(new Request(origin + '/api/v2/connections', {
    headers: { 'cf-connecting-ip': '203.0.113.20' },
  }), baseEnv);
  assert.equal(rSeed.status, 200);
  // Advance past 20s nse:index-snapshot TTL? Wait: if edge-connections:public was already warm from prior suite, fresh=1 + normal seeds cleanly:
  tNow += 26000;
  const rWarmSeed = await worker.fetch(new Request(origin + '/api/v2/connections', {
    headers: { 'cf-connecting-ip': '203.0.113.21' },
  }), baseEnv);
  assert.equal(rWarmSeed.status, 200);
  const countSeeded = nseProbes;

  // Advance 21s: nse:index-snapshot (20s TTL) expired, but edge-connections:public (25s TTL) is still warm!
  tNow += 21000;
  const rCached = await worker.fetch(new Request(origin + '/api/v2/connections', {
    headers: { 'cf-connecting-ip': '203.0.113.22' },
  }), baseEnv);
  assert.equal(rCached.status, 200);
  assert.equal(nseProbes, countSeeded);

  // ?fresh=1 bypasses edge-connections:public and triggers fresh probe against expired nse:index-snapshot
  const rFresh2 = await worker.fetch(new Request(origin + '/api/v2/connections?fresh=1', {
    headers: { 'cf-connecting-ip': '203.0.113.23' },
  }), baseEnv);
  assert.equal(rFresh2.status, 200);
  assert.ok(nseProbes > countSeeded);
});

test('analyzeOrderPressure compact mode preserves best bid, largest bid level, rankings, and summary', () => {
  const nowMs = Date.UTC(2026, 10, 26, 6, 30); // 12:00 IST (market open Thursday)
  const instruments = [
    { symbol: 'RELIANCE', key: 'NSE_EQ|RELIANCE' },
    { symbol: 'TCS', key: 'NSE_EQ|TCS' },
  ];
  const byKey = new Map([
    ['NSE_EQ|RELIANCE', {
      instrument_token: 'NSE_EQ|RELIANCE',
      last_price: 1300,
      timestamp: nowMs - 2000,
      last_trade_time: nowMs - 3000,
      total_buy_quantity: 12000,
      total_sell_quantity: 8000,
      depth: {
        buy: [
          { price: 1299.9, quantity: 100, orders: 2 },
          { price: 1299.5, quantity: 5000, orders: 14 },
          { price: 1299.0, quantity: 200, orders: 3 },
        ],
        sell: [
          { price: 1300.1, quantity: 300, orders: 4 },
          { price: 1300.5, quantity: 400, orders: 5 },
        ],
      },
    }],
    ['NSE_EQ|TCS', {
      instrument_token: 'NSE_EQ|TCS',
      last_price: 4100,
      timestamp: nowMs - 1000,
      total_buy_quantity: 1000,
      total_sell_quantity: 5000,
      depth: {
        buy: [{ price: 4099, quantity: 100, orders: 1 }],
        sell: [{ price: 4101, quantity: 900, orders: 6 }],
      },
    }],
  ]);

  const full = analyzeOrderPressure(instruments, byKey, { nowMs, compact: false });
  const compact = analyzeOrderPressure(instruments, byKey, { nowMs, compact: true });
  assert.deepEqual(compact.summary, full.summary);
  assert.equal(compact.rows.length, full.rows.length);
  assert.equal(compact.bullish, undefined);
  assert.equal(compact.rows[0].fiveLevelImbalance, full.rows[0].fiveLevelImbalance);
  assert.deepEqual(compact.rows[0].asks, []);
  assert.equal(compact.rows[0].bids.length, 2);
  assert.equal(compact.rows[0].bids[0].price, 1299.9);
  assert.equal(compact.rows[0].bids[1].price, 1299.5);
  assert.equal(compact.rows[1].bids.length, 1);
});

test('MarketMonitor fast CSV parser and counts-only breadth match quoted & unquoted bhavcopy rows', async (t) => {
  const today = Date.parse('2026-11-26T06:30:00Z');
  t.mock.method(Date, 'now', () => today);
  const header = 'SYMBOL,SERIES,PREV_CLOSE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_PER,DELIV_QTY\n';
  const unquoted = header + [
    'RELIANCE,EQ,100,104,1000,500,60,600',
    'TCS,EQ,200,196,500,300,45,225',
    'INFY,EQ,150,150,800,250,50,400',
    'BOND1,GS,100,101,10,1,100,10',
  ].join('\r\n');
  const quoted = header + [
    '"RELIANCE","EQ",100,104,1000,500,60,600',
    '"TCS", "EQ" ,200,196,500,300,45,225',
    '"INFY","EQ",150,150,800,250,50,400',
    '"BOND1","GS",100,101,10,1,100,10',
  ].join('\n');

  const mkMon = (body) => Monitor.create({
    cached: (_k, fn) => fn(),
    fetchRaw: async () => ({ body }),
  });
  const aU = await mkMon(unquoted).breadth('universe');
  const bU = await mkMon(quoted).breadth('universe');
  assert.equal(aU.up, 1);
  assert.equal(aU.down, 1);
  assert.equal(aU.flat, 1);
  assert.equal(aU.total, 3);
  assert.deepEqual(
    { up: bU.up, down: bU.down, flat: bU.flat, total: bU.total, mean: bU.analytics.equalWeightMovePct },
    { up: aU.up, down: aU.down, flat: aU.flat, total: aU.total, mean: aU.analytics.equalWeightMovePct }
  );

  const aStats = await mkMon(unquoted).breadthStatistics();
  const bStats = await mkMon(quoted).breadthStatistics();
  assert.equal(aStats.advRatioLatestPct, 50);
  assert.equal(bStats.advRatioLatestPct, aStats.advRatioLatestPct);
});

test('P.cachedJsonResponse shares pre-serialized JSON across cold isolates via caches.default and frontend secondary callers offload cleanly', async () => {
  const store = new Map();
  const prevCaches = globalThis.caches;
  globalThis.caches = {
    default: {
      match: async (k) => {
        const v = store.get(typeof k === 'string' ? k : k.url);
        return v ? v.clone() : undefined;
      },
      put: async (k, resp) => {
        store.set(typeof k === 'string' ? k : k.url, resp.clone());
      },
    },
  };
  try {
    let computeRuns = 0;
    const key1 = 'edge-test-l2-' + Date.now() + '-a';
    const r1 = await P.cachedJsonResponse(key1, async () => {
      computeRuns++;
      return { value: 777 };
    }, 60000);
    assert.equal(computeRuns, 1);
    assert.deepEqual(await r1.json(), { value: 777 });
    assert.equal(store.size, 1);

    // Seed caches.default directly under key2 to simulate another POP isolate having written it
    const key2 = 'edge-test-l2-' + Date.now() + '-b';
    store.set('https://equora-edge-cache.internal/json-v2/' + encodeURIComponent(key2), new Response(JSON.stringify({ fromOtherIsolate: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
    }));
    let remoteIsolateRuns = 0;
    const r2 = await P.cachedJsonResponse(key2, async () => {
      remoteIsolateRuns++;
      return { fromOtherIsolate: false };
    }, 60000);
    assert.equal(remoteIsolateRuns, 0);
    assert.deepEqual(await r2.json(), { fromOtherIsolate: true });
  } finally {
    if (prevCaches === undefined) delete globalThis.caches;
    else globalThis.caches = prevCaches;
  }

  // Verify no remaining direct D.api('pro?...') calls outside compute-client fallback
  for (const fname of ['chart-research-panel.js', 'experience.js', 'stock-flow-desk.js', 'pro.js']) {
    const src = fs.readFileSync(new URL('../hosted-assets/' + fname, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /D\.api\(['"]pro\?/, `${fname} must use proBuildOffload instead of D.api('pro?...')`);
  }
  const clientSrc = fs.readFileSync(new URL('../hosted-assets/compute-client.js', import.meta.url), 'utf8');
  assert.match(clientSrc, /fastResolveSymbol/);
  assert.match(clientSrc, /prewarm/);
  const dataSrc = fs.readFileSync(new URL('../hosted-assets/data.js', import.meta.url), 'utf8');
  assert.match(dataSrc, /r\.status===502\|\|r\.status===503\|\|r\.status===504/);
  const appSrc = fs.readFileSync(new URL('../hosted-assets/app.js', import.meta.url), 'utf8');
  assert.match(appSrc, /samatva:chunk-reload/);
});
