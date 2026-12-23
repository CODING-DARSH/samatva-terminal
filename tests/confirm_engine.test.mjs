import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateConfirmation, compareConfirmBacktest } from '../hosted-assets/confirm-engine.mjs';

function makeBars(count, fn) {
  const out = [];
  let px = 100;
  const t0 = Date.parse('2025-01-01T09:15:00Z');
  for (let i = 0; i < count; i++) {
    const { ret, range = 0.015, vol = 1000000 } = fn(i, px);
    const o = px;
    const c = Math.max(5, o * (1 + ret));
    const hi = Math.max(o, c) * (1 + range * 0.5);
    const lo = Math.min(o, c) * (1 - range * 0.5);
    out.push({ t: t0 + i * 86400000, o, h: hi, l: lo, c, v: vol });
    px = c;
  }
  return out;
}

const smoothLeader = () => makeBars(265, (i) => ({
  ret: i % 5 === 0 ? -0.0025 : 0.0038,
  range: 0.013,
  vol: 1200000,
}));

const benchFlat = () => makeBars(265, (i) => ({ ret: i % 4 === 0 ? -0.002 : 0.001, range: 0.009, vol: 5000000 }));

test('causal prefix invariance: appending future crash bars cannot alter APEX verdict or plan', () => {
  const base = smoothLeader();
  const bench = benchFlat();
  const withFuture = [...base, ...makeBars(20, () => ({ ret: -0.06, range: 0.03, vol: 3000000 }))];
  const r1 = evaluateConfirmation({ symbol: 'APEX', dailyBars: base, benchBars: bench, turnoverCr: 45 });
  const r2 = evaluateConfirmation({ symbol: 'APEX', dailyBars: withFuture.slice(0, base.length), benchBars: bench, turnoverCr: 45 });
  assert.deepEqual(r1.verdict, r2.verdict);
  assert.deepEqual(r1.plan, r2.plan);
});

test('missing macro, benchmark, and fundamentals stay UNKNOWN and never penalize', () => {
  const res = evaluateConfirmation({ symbol: 'NODATA', dailyBars: smoothLeader(), benchBars: [], macro: null, profile: null, turnoverCr: 50 });
  assert.equal(res.eras[0].status, 'UNKNOWN');
  assert.equal(res.eras[3].status, 'UNKNOWN');
  assert.notEqual(res.verdict, 'AVOID_REGIME');
});

test('SAMATVA APEX confirms smooth leader with InvVol parity, Profit-Lock target, and 50/50 Shield gear', () => {
  const bars = smoothLeader();
  const res = evaluateConfirmation({
    symbol: 'LEADER',
    dailyBars: bars,
    benchBars: benchFlat(),
    macro: { niftyAboveEma50: true, indiaVix: 13.8, breadthAboveEma200Pct: 62 },
    profile: { available: true, metrics: { roce: 22, roe: 19, epsGrowth: 21 } },
    turnoverCr: 85,
    capital: 1000000,
    equityWeight: 0.5,
  });
  assert.equal(res.verdict, 'CONFIRM_SETUP');
  assert.ok(res.metrics.apexScore > 0);
  assert.ok(res.plan.invVolMult >= 0.5 && res.plan.invVolMult <= 1.45);
  assert.equal(res.plan.liquidReserve, 500000); // 50% Shield reserve
  assert.ok(Math.abs((res.plan.profitLockTrigger / res.plan.close) - 1.35) < 0.005);
  assert.ok(Math.abs((res.plan.disasterStop / res.plan.close) - 0.85) < 0.005);
  assert.ok(res.plan.ema100Exit > 0);
});

test('extended blow-off, broken trend, thin liquidity, macro shock & binary events are gated', () => {
  const extended = makeBars(265, (i) => (i >= 259 ? { ret: 0.035, range: 0.02, vol: 2000000 } : { ret: 0.0025, range: 0.012, vol: 1000000 }));
  assert.equal(evaluateConfirmation({ symbol: 'CHASE', dailyBars: extended, benchBars: benchFlat(), turnoverCr: 50 }).verdict, 'WAIT_PULLBACK');

  const bear = makeBars(265, () => ({ ret: -0.004, range: 0.02, vol: 1100000 }));
  assert.equal(evaluateConfirmation({ symbol: 'FALL', dailyBars: bear, benchBars: benchFlat(), turnoverCr: 50 }).verdict, 'AVOID_WEAK_TREND');

  const bars = smoothLeader();
  assert.equal(evaluateConfirmation({ symbol: 'THIN', dailyBars: bars, benchBars: benchFlat(), turnoverCr: 2.5 }).verdict, 'AVOID_ILLIQUID');

  assert.equal(evaluateConfirmation({
    symbol: 'DEF', dailyBars: bars, benchBars: benchFlat(),
    macro: { niftyAboveEma50: false, indiaVix: 24.5, breadthAboveEma200Pct: 30 }, turnoverCr: 50,
  }).verdict, 'AVOID_REGIME');

  assert.equal(evaluateConfirmation({
    symbol: 'EVT', dailyBars: bars, benchBars: benchFlat(),
    upcomingEvents: [{ daysUntil: 2, purpose: 'Financial Results' }], turnoverCr: 50,
  }).verdict, 'WAIT_EVENT');
});

test('compareConfirmBacktest runs causally with EMA100/Lock exit', () => {
  const bars = makeBars(340, (i) => ({ ret: i % 6 === 0 ? -0.004 : 0.0035, range: 0.014, vol: 1000000 }));
  const bt = compareConfirmBacktest(bars, bars, { costPct: 0.40 });
  assert.equal(bt.available, true);
  assert.equal(bt.holdSessions, 'EMA100/Lock');
  assert.ok(bt.baseline.n > 0);
  assert.ok(Number.isFinite(bt.baseline.meanPct));
});
