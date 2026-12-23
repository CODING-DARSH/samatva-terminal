import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const FirstPassage = require('../worker-src/oracle/oracle-first-passage.cjs');
const Analytics = require('../worker-src/cloud/analytics.cjs');

function makeSyntheticDiffusionBars(n = 800, dailyVol = 0.015, seed = 42) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => {
    const u1 = Math.max(1e-12, rnd());
    const u2 = rnd();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  const bars = [];
  let c = 1000;
  const t0 = Date.UTC(2022, 0, 1);
  for (let i = 0; i < n; i++) {
    const gap = norm() * dailyVol * 0.35;
    const o = c * Math.exp(gap);
    const intra = norm() * dailyVol * 0.9;
    const cNew = o * Math.exp(intra);
    const h = Math.max(o, cNew) * Math.exp(Math.abs(norm()) * dailyVol * 0.45);
    const l = Math.min(o, cNew) * Math.exp(-Math.abs(norm()) * dailyVol * 0.45);
    bars.push({ t: t0 + i * 86400000, o, h, l, c: cNew, v: 1e6 });
    c = cNew;
  }
  return bars;
}

test('analyticalDoubleBarrier satisfies probability simplex, symmetry at drift=0, and differs from terminal probability', () => {
  // Symmetric log barriers around 1000: target = 1000 * e^0.05, stop = 1000 * e^-0.05, zero log drift
  const res = FirstPassage.analyticalDoubleBarrier({
    entry: 1000,
    stop: 1000 * Math.exp(-0.05),
    target: 1000 * Math.exp(0.05),
    horizon: 15,
    dailyDrift: 0,
    dailyVol: 0.018,
    isLogDrift: true,
  });

  const sum = res.pTargetFirst + res.pStopFirst + res.pTimeExit;
  assert.ok(Math.abs(sum - 1) < 1e-9, `Simplex sum should be 1, got ${sum}`);
  assert.ok(Math.abs(res.pTargetFirst - res.pStopFirst) < 1e-6, 'Symmetric barriers at zero log-drift must yield equal hitting probabilities');
  assert.ok(res.pTargetFirst > res.pTerminalAboveTarget, 'First-passage probability must exceed terminal probability at same barrier');
  assert.ok(res.expectedHoldingSessions > 0 && res.expectedHoldingSessions <= 15);
});

test('evaluateHistoricalFirstPassage enforces Open-gap slippage, ambiguity bounds [min,max], and limit-fill conditioning', () => {
  // Hand-crafted deterministic events testing exact OHLC precedence rules
  const ev1 = { // Gap down through stop (960) at Open=930 -> realizes -7%, gapSlipPct=3%
    i: 10, t: 1, entryClose: 1000,
    windowBars: [
      { o: 930, h: 1010, l: 920, c: 990 },
      { o: 990, h: 1060, l: 985, c: 1050 },
    ],
  };
  const ev2 = { // Ambiguous candle on day 1: Open=1005 inside (960,1050), High=1060 >= 1050 AND Low=950 <= 960
    i: 20, t: 2, entryClose: 1000,
    windowBars: [
      { o: 1005, h: 1060, l: 950, c: 1020 },
      { o: 1020, h: 1030, l: 1010, c: 1025 },
    ],
  };
  const ev3 = { // Target hit cleanly on day 2
    i: 30, t: 3, entryClose: 1000,
    windowBars: [
      { o: 1002, h: 1020, l: 990, c: 1015 },
      { o: 1020, h: 1055, l: 1015, c: 1045 },
    ],
  };
  const ev4 = { // Time exit on day 2 at 1010 (+1%)
    i: 40, t: 4, entryClose: 1000,
    windowBars: [
      { o: 1000, h: 1020, l: 980, c: 1010 },
      { o: 1010, h: 1025, l: 995, c: 1010 },
    ],
  };

  const fp = FirstPassage.evaluateHistoricalFirstPassage([ev1, ev2, ev3, ev4], {
    entry: 1000,
    stop: 960,
    target: 1050,
    horizon: 2,
  });

  assert.equal(fp.nFilled, 4);
  assert.equal(fp.ambiguousCount, 1);
  assert.equal(fp.ambiguityRate, 0.25);
  // Conservative: ev1=-7%, ev2=-4%, ev3=+5%, ev4=+1% -> pTarget=1/4, pStop=2/4, pTime=1/4
  assert.ok(Math.abs(fp.conservative.pTargetFirst - 0.25) < 1e-9);
  assert.ok(Math.abs(fp.conservative.pStopFirst - 0.50) < 1e-9);
  assert.ok(Math.abs(fp.conservative.pTimeExit - 0.25) < 1e-9);
  assert.ok(Math.abs(fp.conservative.worstStopReturnPct - (-7)) < 1e-9);
  assert.equal(fp.conservative.stopGapFrequencyPct, 50); // 1 of 2 stops was gap-down
  // Optimistic: ev2 counts as Target (+5%) -> pTarget=2/4, pStop=1/4
  assert.ok(Math.abs(fp.optimistic.pTargetFirst - 0.50) < 1e-9);
  assert.ok(fp.bounds.pTargetMin <= fp.bounds.pTargetMax);
  assert.ok(fp.bounds.pStopMin <= fp.bounds.pStopMax);

  // Limit fill check: limitEntry=980 only fills on ev1 (gap-down), ev2 (low 950), ev4 (low 980); NOT ev3 (low 990)
  const fpLim = FirstPassage.evaluateHistoricalFirstPassage([ev1, ev2, ev3, ev4], {
    entry: 1000,
    stop: 960,
    target: 1050,
    horizon: 2,
    limitEntry: 980,
    limitFillWindow: 1,
  });
  assert.equal(fpLim.nFilled, 3);
  assert.equal(fpLim.pFill, 0.75);
});

test('simulateBridgeFirstPassage produces finite simplex outcomes and reasonable convergence', () => {
  const bars = makeSyntheticDiffusionBars(500, 0.015, 77);
  const mc = FirstPassage.simulateBridgeFirstPassage(bars, {
    entry: 1000,
    stop: 960,
    target: 1060,
    horizon: 15,
    paths: 3000,
    seed: 999,
  });
  assert.equal(mc.status, 'OK');
  assert.ok(Math.abs(mc.pTargetFirst + mc.pStopFirst + mc.pTimeExit - 1) < 1e-9);
  assert.ok(mc.simSETarget < 0.015);
});
