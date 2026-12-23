import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Dist = require('../worker-src/oracle/oracle-distributions.cjs');
const Cond = require('../worker-src/oracle/oracle-conditional.cjs');
const Quant = require('../worker-src/cloud/quant.cjs');

// Deterministic synthetic Student-t / heavy-tailed OHLC generator strictly for unit testing
function makeHeavyTailBars(n = 500, seed = 42) {
  const rng = Quant.seedRandom(seed);
  const bars = [];
  let c = 1000;
  const t0 = Date.parse('2024-01-01T00:00:00Z');
  for (let i = 0; i < n; i++) {
    const u1 = Math.max(1e-6, rng()), u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    // Inject periodic volatility spikes & jumps
    const spike = (i % 45 === 0) ? (rng() < 0.6 ? -0.045 : 0.035) : 0;
    const gap = (0.004 * z) + spike * 0.6;
    const o = c * Math.exp(gap);
    const intra = 0.011 * ((rng() - 0.5) * 2) + spike * 0.4;
    const nextC = Math.max(10, o * Math.exp(intra));
    const h = Math.max(o, nextC) * (1 + 0.006 * rng());
    const l = Math.min(o, nextC) * (1 - 0.006 * rng());
    bars.push({
      t: t0 + i * 86400000,
      o, h, l, c: nextC, ac: nextC,
      v: Math.round(100000 + rng() * 50000),
    });
    c = nextC;
  }
  return bars;
}

test('Distributions engine accurately detects fat tails, ranks Student-t/Mixture over Normal, and computes POT GPD ES', () => {
  const bars = makeHeavyTailBars(500, 101);
  const res = Dist.analyzeDistributions(bars);
  assert.equal(res.observations, 499);
  assert.ok(res.summaryStats.excessKurtosis > 1.5);
  assert.equal(res.summaryStats.normalityRejected, true);
  assert.ok(res.models.studentT.nu < 15);
  assert.ok(res.models.studentT.bic < res.models.normal.bic);
  assert.equal(res.qqPlot.length, 19);
  assert.equal(res.models.evt.status, 'ESTIMATED');
  assert.ok(res.models.evt.es95Pct < res.models.evt.var95Pct);
  assert.ok(res.models.kde.cdf(0) > 0 && res.models.kde.cdf(0) < 1);
});

test('Conditional engine strictly obeys causality, accounts for overlap via nEff/nonOverlapN, and flags insufficient samples', () => {
  const bars = makeHeavyTailBars(420, 777);
  const full = Cond.analyzeConditionalHistory(bars, bars, { horizon: 10 });
  assert.ok(['OK', 'INSUFFICIENT_SAMPLE'].includes(full.status));
  assert.ok(full.currentState.trend);
  assert.ok(full.selectedSummary.n >= full.selectedSummary.nonOverlapN);
  assert.ok(full.selectedSummary.nEff <= full.selectedSummary.n + 0.1);
  assert.ok(full.selectedSummary.maeQuantiles.p50 <= 0);
  assert.ok(full.selectedSummary.mfeQuantiles.p50 >= 0);

  // Strict causality check: modifying future bars after cutoffIndex=350 must NOT alter cutoffIndex state or history!
  const mutated = bars.map((b, idx) => idx > 350 ? { ...b, c: b.c * 3, h: b.h * 3, l: b.l * 3, ac: b.ac * 3 } : b);
  const cutA = Cond.analyzeConditionalHistory(bars, bars, { horizon: 10, cutoffIndex: 350 });
  const cutB = Cond.analyzeConditionalHistory(mutated, mutated, { horizon: 10, cutoffIndex: 350 });
  assert.deepEqual(cutA.currentState, cutB.currentState);
  assert.equal(cutA.selectedSummary.n, cutB.selectedSummary.n);
  assert.equal(cutA.selectedSummary.meanReturnPct, cutB.selectedSummary.meanReturnPct);

  // Short history triggers explicit INSUFFICIENT_HISTORY
  const shortRes = Cond.analyzeConditionalHistory(bars.slice(0, 150), [], { horizon: 10 });
  assert.equal(shortRes.status, 'INSUFFICIENT_HISTORY');
});
