import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Vol = require('../worker-src/oracle/oracle-volatility.cjs');
const MC = require('../worker-src/oracle/oracle-montecarlo.cjs');

function makeClusteredBars(n = 500, seed = 101) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());

  const bars = [];
  let c = 1000;
  let hVar = 0.014 * 0.014;
  const t0 = Date.UTC(2023, 0, 1);
  for (let i = 0; i < n; i++) {
    const z = norm();
    const r = 0.0004 + Math.sqrt(hVar) * z;
    const gap = r * 0.35;
    const o = c * Math.exp(gap);
    const cNew = c * Math.exp(r);
    const hi = Math.max(o, cNew) * Math.exp(Math.abs(norm()) * Math.sqrt(hVar) * 0.5);
    const lo = Math.min(o, cNew) * Math.exp(-Math.abs(norm()) * Math.sqrt(hVar) * 0.5);
    bars.push({ t: t0 + i * 86400000, o, h: hi, l: lo, c: cNew, ac: cNew, v: 500000 });
    hVar = 0.000005 + (0.04 + (r < 0 ? 0.12 : 0)) * r * r + 0.85 * hVar;
    c = cNew;
  }
  return bars;
}

test('Volatility suite fits range estimators, GJR leverage, multi-step term structure, and keeps missing intraday RV unavailable', () => {
  const bars = makeClusteredBars(450);
  const suite = Vol.forecastVolatilitySuite(bars, { horizon: 10 });
  assert.equal(suite.status, 'OK');
  assert.ok(suite.range.yangZhang.annualizedVolPct > 5);
  assert.ok(suite.dynamic.garch11.termDailyVars.length === 10);
  assert.ok(suite.dynamic.gjrGarch11.gamma > 0, `Expected positive GJR leverage gamma on asymmetric DGP, got ${suite.dynamic.gjrGarch11.gamma}`);
  assert.equal(suite.intradayRealizedVol.status, 'UNAVAILABLE');
  assert.equal(suite.intradayRealizedVol.annualizedVolPct, null);
});

test('Monte Carlo engine satisfies simplex, separates Simulation SE from Parameter Uncertainty, and stays deterministic', () => {
  const bars = makeClusteredBars(420, 202);
  const a = MC.runMonteCarloEngine(bars, {
    entry: 1000,
    stop: 950,
    target: 1080,
    horizon: 15,
    shares: 100,
    dgp: 'gjr_t',
    paths: 2000,
    seed: 12345,
    outerBootstrapReplicates: 20,
  });
  const b = MC.runMonteCarloEngine(bars, {
    entry: 1000,
    stop: 950,
    target: 1080,
    horizon: 15,
    shares: 100,
    dgp: 'gjr_t',
    paths: 2000,
    seed: 12345,
    outerBootstrapReplicates: 20,
  });

  assert.equal(a.status, 'OK');
  assert.equal(a.summary.pTargetFirst, b.summary.pTargetFirst, 'Same seed must be bit-identical');
  const sum = a.summary.pTargetFirst + a.summary.pStopFirst + a.summary.pTimeExit;
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.ok(a.summary.netES95Pct <= a.summary.netVaR95Pct, 'ES95 must be <= VaR95 in left tail');
  assert.ok(a.summary.simSE.pTargetSE > 0 && a.summary.simSE.pTargetSE < 0.02);
  assert.ok(a.parameterUncertainty.pTargetCI95[0] <= a.parameterUncertainty.pTargetCI95[1]);
  assert.equal(a.fanChart.length, 15);
  assert.equal(a.convergence.checkpoints.length, 3);
});
