import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Public = require('../worker-src/cloud/public-data.cjs');
const Val = require('../worker-src/oracle/oracle-validation.cjs');
const Cost = require('../worker-src/oracle/oracle-cost.cjs');

const MC = require('../worker-src/oracle/oracle-montecarlo.cjs');

const SYMBOLS = ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'LT', 'SUNPHARMA'];

const niftyHist = await Public.history('NIFTY', '5y');
const results = {
  generatedAt: new Date().toISOString(),
  benchmarkSymbol: 'NIFTY',
  benchmarkBars: niftyHist.bars.length,
  horizon: 10,
  symbols: {},
  costSensitivityBenchmark: Val.costSensitivityMatrix(1500, 1440, 1605, 500000, 10000),
};

// MC convergence check across M=500..4000 on RELIANCE
const relHist = await Public.history('RELIANCE', '5y');
const lastRel = relHist.bars.at(-1).c;
results.mcConvergenceCheck = [500, 1000, 2000, 4000].map((m) => {
  const run = MC.runMonteCarloEngine(relHist.bars, {
    entry: lastRel,
    stop: Cost.snapToTick(lastRel * 0.96, 'floor'),
    target: Cost.snapToTick(lastRel * 1.06, 'ceil'),
    horizon: 10,
    shares: 100,
    dgp: 'gjr_t',
    paths: m,
    outerBootstrapReplicates: 0,
    seed: 161803,
  });
  return {
    paths: m,
    pTargetFirst: run.summary.pTargetFirst,
    pTargetSE: run.summary.simSE.pTargetSE,
    expectedNetReturnPct: run.summary.expectedNetReturnPct,
    netES95Pct: run.summary.netES95Pct,
  };
});

for (const sym of SYMBOLS) {
  const hist = sym === 'RELIANCE' ? relHist : await Public.history(sym, '5y');
  const volOos = Val.validateVolatilityOOS(hist.bars, { horizon: 10, step: 10 });
  const probCal = Val.validateProbabilityCalibration(hist.bars, niftyHist.bars, { horizon: 10 });
  results.symbols[sym] = {
    bars: hist.bars.length,
    volOos,
    probCal,
  };
  const topVol = volOos.rankedByOosQlike?.[0];
  const eb = probCal.combinedOosMetrics?.empirical_bayes_shrunk;
  const emp = probCal.combinedOosMetrics?.empirical_cond_conservative;
  const gbm = probCal.combinedOosMetrics?.analytical_gbm;
  const bridge = probCal.combinedOosMetrics?.bridge_mc;
  console.log(
    `${sym.padEnd(10)} | topVol=${topVol?.model?.padEnd(16)} QLIKE=${topVol?.qlike?.toFixed(3)} ` +
    `| OOS=${probCal.splits?.totalNonOverlapOosTrials} | Brier EB=${eb?.brierScore?.toFixed(4)} Emp=${emp?.brierScore?.toFixed(4)} ` +
    `GBM=${gbm?.brierScore?.toFixed(4)} Bridge=${bridge?.brierScore?.toFixed(4)} | ECE_EB=${eb?.ece?.toFixed(4)} Ambig=${((probCal.ambiguityRateOOS || 0) * 100).toFixed(1)}%`
  );
}

// Aggregate cross-stock volatility QLIKE rank & calibration metrics
const volAgg = {};
const calAgg = { empirical_bayes_shrunk: [], empirical_cond_conservative: [], empirical_unconditional: [], bridge_mc: [], analytical_gbm: [] };
for (const sym of SYMBOLS) {
  const s = results.symbols[sym];
  for (const r of (s.volOos?.rankedByOosQlike || [])) {
    if (!volAgg[r.model]) volAgg[r.model] = [];
    volAgg[r.model].push(r);
  }
  for (const k of Object.keys(calAgg)) {
    const m = s.probCal?.combinedOosMetrics?.[k];
    if (m) calAgg[k].push(m);
  }
}

const meanOf = (arr, k) => arr.reduce((s, x) => s + x[k], 0) / arr.length;
results.aggregateVolatility = Object.entries(volAgg).map(([model, list]) => ({
  model,
  stocks: list.length,
  meanQlike: meanOf(list, 'qlike'),
  meanRmseAnnVolPct: meanOf(list, 'rmseAnnVolPct'),
  meanMzR2: meanOf(list, 'mzR2'),
})).sort((a, b) => a.meanQlike - b.meanQlike);

results.aggregateCalibration = Object.entries(calAgg).map(([model, list]) => ({
  model,
  stocks: list.length,
  meanBrier: meanOf(list, 'brierScore'),
  meanBaseBrier: meanOf(list, 'baseRateBrier'),
  meanBss: meanOf(list, 'brierSkillScore'),
  meanLogLoss: meanOf(list, 'logLoss'),
  meanEce: meanOf(list, 'ece'),
  meanMce: meanOf(list, 'mce'),
}));

fs.writeFileSync(
  new URL('../oracle_validation_results.json', import.meta.url),
  JSON.stringify(results, null, 2),
  'utf8'
);
console.log('--- AGGREGATE VOLATILITY OOS ---');
console.table(results.aggregateVolatility.map(r => ({
  model: r.model,
  meanQlike: Number(r.meanQlike.toFixed(4)),
  rmseVolPct: Number(r.meanRmseAnnVolPct.toFixed(2)),
  mzR2: Number(r.meanMzR2.toFixed(4)),
})));
console.log('--- AGGREGATE PROBABILITY CALIBRATION OOS ---');
console.table(results.aggregateCalibration.map(r => ({
  model: r.model,
  brier: Number(r.meanBrier.toFixed(4)),
  baseBrier: Number(r.meanBaseBrier.toFixed(4)),
  bss: Number(r.meanBss.toFixed(4)),
  logLoss: Number(r.meanLogLoss.toFixed(4)),
  ece: Number(r.meanEce.toFixed(4)),
  mce: Number(r.meanMce.toFixed(4)),
})));
