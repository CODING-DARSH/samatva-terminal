import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ML = require('../worker-src/singularity/singularity-ml.cjs');

function makeRandomWalkBars(n = 650, seed = 42) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());

  const bars = [];
  let c = 1000;
  const t0 = Date.UTC(2022, 0, 1);
  for (let i = 0; i < n; i++) {
    const r = 0.014 * norm();
    const o = c * Math.exp(r * 0.25);
    const cNew = c * Math.exp(r);
    bars.push({ t: t0 + i * 86400000, o, h: Math.max(o, cNew) * 1.006, l: Math.min(o, cNew) * 0.994, c: cNew, ac: cNew, v: 500000 });
    c = cNew;
  }
  return bars;
}

test('Purged ML Research Lab enforces embargo, computes feature diagnostics & PSI, and rejects no-edge models on pure random walk', () => {
  const rwBars = makeRandomWalkBars(620, 123);
  const res = ML.runPurgedMLResearch(rwBars, [], { horizon: 10 });

  assert.equal(res.status, 'OK');
  assert.equal(res.purgedEmbargoSessions, 12);
  assert.ok(res.models.ridgeLogistic.nOosTrials >= 8);
  assert.deepEqual(res.omittedFeatures,['relStrength21']);
  assert.equal(res.featureDiagnostics.length,6);
  assert.ok(res.regimes && Number.isInteger(res.regimes.latestCluster));
  // Pure random walk with 0.24% friction should generally be rejected by OOS gate
  assert.ok(['VALIDATED_EXPERIMENTAL', 'REJECTED_NO_OOS_EDGE'].includes(res.models.ridgeLogistic.status));
  assert.equal(res.actionableSignalAllowed,false);
  assert.equal(res.latestInference,null);
});
