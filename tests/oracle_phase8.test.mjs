import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Val = require('../worker-src/oracle/oracle-validation.cjs');

function makeOosSeries(n = 850, seed = 42) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());

  const bars = [];
  let c = 1000;
  let h = 0.015 * 0.015;
  const t0 = Date.UTC(2021, 0, 1);
  for (let i = 0; i < n; i++) {
    const r = 0.0003 + Math.sqrt(h) * norm();
    const gap = r * 0.3;
    const o = c * Math.exp(gap);
    const cNew = c * Math.exp(r);
    const hi = Math.max(o, cNew) * Math.exp(Math.abs(norm()) * Math.sqrt(h) * 0.45);
    const lo = Math.min(o, cNew) * Math.exp(-Math.abs(norm()) * Math.sqrt(h) * 0.45);
    bars.push({ t: t0 + i * 86400000, o, h: hi, l: lo, c: cNew, ac: cNew, v: 900000 });
    h = 0.000004 + (0.04 + (r < 0 ? 0.10 : 0)) * r * r + 0.86 * h;
    c = cNew;
  }
  return bars;
}

test('benjaminiHochbergFDR controls multi-testing monotonicity', () => {
  const qs = Val.benjaminiHochbergFDR([0.002, 0.018, 0.045, 0.50]);
  assert.equal(qs.length, 4);
  assert.ok(qs[0] <= qs[1] && qs[1] <= qs[2] && qs[2] <= qs[3]);
  assert.ok(Math.abs(qs[0] - 0.008) < 1e-9);
});

test('validateVolatilityOOS & validateProbabilityCalibration run cleanly with purged embargo splits', () => {
  const bars = makeOosSeries(800, 707);
  const volOos = Val.validateVolatilityOOS(bars, { horizon: 10, step: 15 });
  assert.equal(volOos.status, 'OK');
  assert.ok(volOos.rankedByOosQlike.length >= 6);
  assert.ok(Number.isFinite(volOos.rankedByOosQlike[0].qlike));

  const probCal = Val.validateProbabilityCalibration(bars, [], { horizon: 10 });
  assert.equal(probCal.status, 'OK');
  assert.ok(probCal.splits.validationTrials >= 8);
  assert.ok(probCal.splits.holdoutTrials >= 8);
  assert.ok(probCal.combinedOosMetrics.empirical_cond_conservative.brierScore >= 0);
  assert.ok(probCal.combinedOosMetrics.analytical_gbm.brierScore >= 0);
  assert.ok(Val.costSensitivityMatrix().length === 5);
});
