import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Ind = require('../worker-src/singularity/singularity-indicators.cjs');

function makeBars(n = 360, trending = true, seed = 11) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());

  const bars = [];
  let c = 500;
  const t0 = Date.UTC(2023, 0, 2);
  let prevNoise = 0;
  for (let i = 0; i < n; i++) {
    const z = norm();
    const eps = trending ? (0.001 + 0.012 * (0.4 * prevNoise + 0.6 * z)) : (0.014 * (z - 0.55 * prevNoise));
    prevNoise = z;
    const o = c * Math.exp(eps * 0.25);
    const cNew = c * Math.exp(eps);
    const h = Math.max(o, cNew) * 1.007;
    const l = Math.min(o, cNew) * 0.993;
    bars.push({ t: t0 + i * 86400000, o, h, l, c: cNew, ac: cNew, v: 400000 });
    c = cNew;
  }
  return bars;
}

test('SINGULARITY indicators maintain strict causality (zero future bar leakage) and keep missing L2 UNAVAILABLE', () => {
  const base = makeBars(340, true, 12);
  const mutated = base.map((b) => ({ ...b }));
  for (let i = 285; i < mutated.length; i++) {
    mutated[i].c *= 3.5;
    mutated[i].h *= 3.8;
    mutated[i].l *= 0.2;
  }

  const r1 = Ind.analyzeAdvancedIndicators(base, base, { cutoffIndex: 280 });
  const r2 = Ind.analyzeAdvancedIndicators(mutated, mutated, { cutoffIndex: 280 });

  assert.equal(r1.status, 'OK');
  assert.deepEqual(r1.marketStructure, r2.marketStructure);
  assert.deepEqual(r1.statistical, r2.statistical);
  assert.deepEqual(r1.liquidity, r2.liquidity);
  assert.equal(r1.microstructure.status, 'UNAVAILABLE');
  assert.ok(r1.catalog.some((c) => c.status === 'REJECTED_REDUNDANT'));
  assert.ok(r1.catalog.some((c) => c.status === 'UNAVAILABLE_NO_L2'));
});

test('Variance Ratio distinguishes persistent momentum from anti-persistent series and L2 snapshot tags SNAPSHOT_ONLY', () => {
  const trendBars = makeBars(340, true, 99);
  const revertBars = makeBars(340, false, 99);
  const tr = Ind.analyzeAdvancedIndicators(trendBars, []);
  const rv = Ind.analyzeAdvancedIndicators(revertBars, []);

  assert.ok(tr.statistical.vr5.vr > rv.statistical.vr5.vr, `Expected trend VR5 (${tr.statistical.vr5.vr}) > mean-revert VR5 (${rv.statistical.vr5.vr})`);
  assert.ok(tr.liquidity.amihud21PctPerCr > 0);
  const snap = Ind.microstructureSnapshot({ bidPrice: 100.0, askPrice: 100.2, bidSize: 800, askSize: 200 });
  assert.equal(snap.status, 'SNAPSHOT_ONLY');
  assert.ok(snap.microprice > 100.1 && snap.depthImbalance > 0.5);
});
