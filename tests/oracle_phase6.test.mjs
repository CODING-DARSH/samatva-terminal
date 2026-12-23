import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Opt = require('../worker-src/oracle/oracle-optimizer.cjs');

function makeTrendingAndChoppyBars(n = 550, drift = 0.0007, vol = 0.014, seed = 55) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());

  const bars = [];
  let c = 1200;
  const t0 = Date.UTC(2022, 0, 1);
  for (let i = 0; i < n; i++) {
    const r = drift + vol * norm();
    const gap = r * 0.3;
    const o = c * Math.exp(gap);
    const cNew = c * Math.exp(r);
    const hi = Math.max(o, cNew) * Math.exp(Math.abs(norm()) * vol * 0.4);
    const lo = Math.min(o, cNew) * Math.exp(-Math.abs(norm()) * vol * 0.4);
    bars.push({ t: t0 + i * 86400000, o, h: hi, l: lo, c: cNew, ac: cNew, v: 650000 });
    c = cNew;
  }
  return bars;
}

test('Evaluation Mode enforces NO_TRADE gate on negative-drift edge-less setups', () => {
  const losingBars = makeTrendingAndChoppyBars(450, -0.0012, 0.016, 99);
  const lastC = losingBars.at(-1).c;
  const res = Opt.evaluateTradeSetup(losingBars, [], {
    capital: 500000,
    maxMonetaryLoss: 10000,
    maxPctLoss: 2,
    entry: lastC,
    stop: lastC * 0.96,
    target: lastC * 1.07,
    horizon: 10,
    mcPaths: 800,
    outerBootstrapReplicates: 12,
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.governance.status, 'NO_TRADE', 'Negative-drift negative-EV trade must trigger NO_TRADE governance');
  assert.ok(res.governance.blockers.some((b) => b.code === 'NEGATIVE_EXPECTED_VALUE'));
  assert.ok(res.accountImpact.capitalDeployedInr > 0);
  assert.ok(res.firstPassage.analyticalContinuousBenchmark.pTargetFirst >= 0);
});

test('Optimization Mode produces 6 strategy profiles, Pareto frontier, and heatmap grid cleanly', () => {
  const positiveBars = makeTrendingAndChoppyBars(500, 0.0011, 0.013, 303);
  const res = Opt.optimizeTradeSetups(positiveBars, [], {
    capital: 500000,
    maxMonetaryLoss: 12000,
    maxPctLoss: 2.5,
    horizon: 15,
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.mode, 'optimize');
  assert.ok(res.totalCandidatesScreened >= 8);
  assert.ok(res.feasibleCandidatesCount >= 1, `Expected feasible candidates in positive-drift market, got ${res.feasibleCandidatesCount}`);
  assert.equal(Object.keys(res.profiles).length, 6);
  assert.ok(res.paretoFrontier.length >= 1);
  assert.ok(res.heatmap.cells.length >= 4);
  assert.ok(['APPROVE', 'CAUTION', 'NO_TRADE'].includes(res.primaryRecommendation.governance.status));
});
