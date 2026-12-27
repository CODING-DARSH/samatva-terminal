import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBuyerLadder, precisionBattleLevels, rogersSatchellParkinsonSigma } from '../hosted-assets/chart-math.js';

test('rogersSatchellParkinsonSigma matches analytical Parkinson & Rogers-Satchell formulas', () => {
  const d = [{ o: 100, h: 102, l: 98, c: 100 }];
  const pVar = (Math.log(102 / 98) ** 2) / (4 * Math.LN2);
  const rsVar = Math.log(102 / 100) * Math.log(102 / 100) + Math.log(98 / 100) * Math.log(98 / 100);
  const expected = Math.sqrt(0.5 * pVar + 0.5 * rsVar);
  const got = rogersSatchellParkinsonSigma(d);
  assert.ok(Math.abs(got - expected) < 1e-10, `got=${got} expected=${expected}`);

  // Strong trend day (drift-independent RS handles O=L, C=H cleanly with zero negative NaN)
  const trend = [{ o: 100, h: 103, l: 100, c: 103 }];
  const gotTrend = rogersSatchellParkinsonSigma(trend);
  assert.ok(Number.isFinite(gotTrend) && gotTrend > 0.01);
});

test('buildBuyerLadder uses exact lognormal scaling & symmetric unbiased first-passage multipliers', () => {
  const anchor = 25412, sigma = 210.3;
  const rel = sigma / anchor;
  const lad = buildBuyerLadder({
    anchor,
    dailySigma: sigma,
    confluences: [
      { value: 25800, weight: 3.0, source: 'Distant Call OI Wall', kind: 'oi' },
      { value: 25000, weight: 3.0, source: 'Distant Put OI Wall', kind: 'oi' },
    ],
    sigmaSource: 'ATM IV 13.1%',
  });
  assert.equal(lad.ce.length, 3);
  assert.equal(lad.pe.length, 3);
  assert.ok(Math.abs(lad.ce[0].price - anchor * Math.exp(0.10 * rel)) <= 0.15);
  assert.ok(Math.abs(lad.ce[1].price - anchor * Math.exp(0.30 * rel)) <= 0.15);
  assert.ok(Math.abs(lad.ce[2].price - anchor * Math.exp(0.55 * rel)) <= 0.15);
  assert.ok(Math.abs(lad.pe[0].price - anchor * Math.exp(-0.10 * rel)) <= 0.15);
  assert.ok(Math.abs(lad.pe[1].price - anchor * Math.exp(-0.30 * rel)) <= 0.15);
  assert.ok(Math.abs(lad.pe[2].price - anchor * Math.exp(-0.55 * rel)) <= 0.15);
  // Theoretical driftless BM reflection-principle touch probabilities: 2*(1 - Φ(m))
  assert.equal(lad.ce[0].bmTouchPct, 92);
  assert.equal(lad.ce[1].bmTouchPct, 76.4);
  assert.equal(lad.ce[2].bmTouchPct, 58.2);
  assert.equal(lad.pe[2].bmTouchPct, 58.2);
  // Distant ±400pt OI walls must NOT stretch the intraday ladder
  assert.ok(lad.ce[1].price - lad.ce[0].price < 60);
  assert.ok(lad.ce[2].price - lad.ce[1].price < 70);
});

test('precisionBattleLevels finds TRUE 09:15 Day Open on 1m chart with >240 bars & enforces true 30m ORB', () => {
  const baseMs = Date.parse('2026-12-24T03:45:00Z'); // 09:15 IST
  // 280 1-minute bars (09:15 to 13:54 IST) — old 240-bar slice truncated Day Open to 09:55 IST!
  const bars1m = Array.from({ length: 280 }, (_, i) => {
    const px = 25465 - i * 0.5;
    return { t: baseMs + i * 60000, o: px, h: px + 3, l: px - 3, c: px - 0.5, v: 500, atr: 6, sessionVWAP: px + 2 };
  });
  const late = precisionBattleLevels(bars1m, 279, { available: true, summary: { atmIV: 13.1 }, ceWalls: [], peWalls: [] });
  assert.equal(late.anchor, 25465, 'Must lock to true 09:15 IST Day Open, NOT bar #40!');
  assert.ok(late.ce.every((l) => l.price > 25465));
  assert.ok(late.pe.every((l) => l.price < 25465));

  // On 5m chart, 3 bars = 15 minutes (MUST still be WAIT_ORB, NOT falsely confirmed!)
  const bars5m = Array.from({ length: 6 }, (_, i) => ({
    t: baseMs + i * 5 * 60000, o: 25400 + i * 10, h: 25415 + i * 10, l: 25395 + i * 10, c: 25410 + i * 10, v: 1000, atr: 15,
  }));
  assert.equal(precisionBattleLevels(bars5m, 2, null).executionState.status, 'WAIT_ORB');
  assert.notEqual(precisionBattleLevels(bars5m, 5, null).executionState.status, 'WAIT_ORB');
});

test('buildBuyerLadder snaps gently to nearby confluence while preserving spacing', () => {
  const lad = buildBuyerLadder({
    anchor: 25412,
    dailySigma: 210,
    confluences: [
      { value: 25478, weight: 2.2, source: 'Camarilla H3', kind: 'camarilla' },
      { value: 25532, weight: 2.4, source: 'PDH', kind: 'session' },
      { value: 25350, weight: 2.0, source: 'Session Low', kind: 'session' },
    ],
  });
  assert.equal(lad.ce[1].price, 25478);
  assert.ok(lad.ce[1].references.includes('Camarilla H3'));
  assert.equal(lad.ce[2].price, 25532);
  assert.equal(lad.pe[1].price, 25350);
});

test('buildBuyerLadder scales proportionally for BANKNIFTY and individual stocks', () => {
  const bn = buildBuyerLadder({ anchor: 62700, dailySigma: 632 });
  assert.ok(bn.ce[0].price > 62700 && bn.ce[2].price > bn.ce[1].price && bn.ce[1].price > bn.ce[0].price);
  assert.ok(bn.pe[0].price < 62700 && bn.pe[2].price < bn.pe[1].price && bn.pe[1].price < bn.pe[0].price);

  const rel = buildBuyerLadder({ anchor: 1500, dailySigma: 22.5 });
  assert.ok(Math.abs(rel.ce[0].price - 1502.3) <= 0.2);
  assert.ok(Math.abs(rel.ce[1].price - 1506.8) <= 0.2);
  assert.ok(Math.abs(rel.pe[0].price - 1497.8) <= 0.2);
});

test('precisionBattleLevels computes ORB confirmation state and Anchor SL on intraday bars', () => {
  const baseMs = Date.parse('2026-12-23T03:45:00Z'); // 09:15 IST
  const bars = [
    { t: baseMs, o: 25400, h: 25420, l: 25390, c: 25410, v: 1000, atr: 30, sessionVWAP: 25405 },
    { t: baseMs + 15 * 60000, o: 25410, h: 25425, l: 25400, c: 25415, v: 1200, atr: 30, sessionVWAP: 25408 },
    { t: baseMs + 30 * 60000, o: 25415, h: 25455, l: 25412, c: 25450, v: 2000, atr: 30, sessionVWAP: 25415 },
    { t: baseMs + 45 * 60000, o: 25450, h: 25458, l: 25440, c: 25448, v: 1500, atr: 30, sessionVWAP: 25418 },
  ];
  const orbClosed = precisionBattleLevels(bars, 1, null);
  assert.equal(orbClosed.executionState.orbReady, true);
  assert.equal(orbClosed.executionState.status, 'UNCONFIRMED_CE');
  const confirmed = precisionBattleLevels(bars, 2, { available: true, summary: { atmIV: 13.1 }, ceWalls: [], peWalls: [] });
  assert.equal(confirmed.executionState.orbHigh, 25425);
  assert.equal(confirmed.executionState.orbLow, 25390);
  assert.ok(['CE_CONFIRMED', 'EXTENDED_CE'].includes(confirmed.executionState.status));
  assert.equal(confirmed.executionState.stopLoss, confirmed.anchor);
});

test('precisionBattleLevels locks intraday CE above Day Open and PE below Day Open during a selloff', () => {
  const baseMs = Date.parse('2026-12-24T03:45:00Z'); // 09:15 IST
  const bars = [
    { t: baseMs, o: 25464.5, h: 25474.5, l: 25412.7, c: 25413.8, v: 1500, atr: 35, sessionVWAP: 25430 },
    { t: baseMs + 15 * 60000, o: 25413.8, h: 25420, l: 25360, c: 25365, v: 1600, atr: 35, sessionVWAP: 25400 },
    { t: baseMs + 30 * 60000, o: 25365, h: 25370, l: 25310, c: 25320, v: 1700, atr: 35, sessionVWAP: 25360 },
    { t: baseMs + 45 * 60000, o: 25320, h: 25335, l: 25305, c: 25316.45, v: 1400, atr: 35, sessionVWAP: 25345 },
  ];
  const res = precisionBattleLevels(bars, 3, { available: true, summary: { atmIV: 13.1 }, ceWalls: [], peWalls: [] });
  assert.equal(res.anchor, 25464.5);
  assert.ok(res.ce.every((l) => l.price > 25464.5), `Expected all CE > 25464.5, got ${res.ce.map((l) => l.price)}`);
  assert.ok(res.pe.every((l) => l.price < 25464.5), `Expected all PE < 25464.5, got ${res.pe.map((l) => l.price)}`);
  assert.equal(res.executionState.status, 'EXTENDED_PE');
});
