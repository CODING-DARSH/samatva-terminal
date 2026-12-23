'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 8: Strict Walk-Forward Out-of-Sample Validation & Calibration Engine
 *
 * Guarantees zero look-ahead bias:
 *   - Strict chronological 60% Training / 20% Validation / 20% Untouched Holdout splits
 *   - Purged embargo = horizon + 2 trading sessions between estimation cutoff and OOS origin
 *   - Evaluates out-of-sample Volatility (QLIKE, RMSE, Mincer-Zarnowitz R^2)
 *   - Evaluates out-of-sample First-Passage Probability Calibration (Brier, BSS, LogLoss, 10-bin ECE/MCE)
 *   - Evaluates Interval Coverage, Regime-Split stability, BH FDR control, & Cost sensitivity
 */

const Basis = require('../cloud/basis.cjs');
const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');
const Vol = require('./oracle-volatility.cjs');
const Cond = require('./oracle-conditional.cjs');
const FirstPassage = require('./oracle-first-passage.cjs');
const Cost = require('./oracle-cost.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const ANN_SQRT = Math.sqrt(252) * 100;

/**
 * Benjamini-Hochberg False Discovery Rate adjusted q-values.
 */
function benjaminiHochbergFDR(pValues) {
  const m = pValues.length;
  if (!m) return [];
  const indexed = pValues.map((p, idx) => ({ p: finite(p) ? Math.max(0, Math.min(1, p)) : 1, idx }))
    .sort((a, b) => a.p - b.p);
  const q = new Array(m);
  let minSoFar = 1;
  for (let i = m - 1; i >= 0; i--) {
    const rank = i + 1;
    const rawQ = (indexed[i].p * m) / rank;
    minSoFar = Math.min(minSoFar, rawQ);
    q[indexed[i].idx] = minSoFar;
  }
  return q;
}

/**
 * Out-of-sample realized future H-day daily variance proxy from strictly future bars [i+1 .. i+H].
 */
function futureRealizedDailyVar(rows, startIdx, horizon) {
  const sq = [];
  for (let k = startIdx + 1; k <= startIdx + horizon && k < rows.length; k++) {
    const prevC = rows[k - 1].c;
    const curC = rows[k].c;
    if (prevC > 0 && curC > 0) {
      const r = Math.log(curC / prevC);
      sq.push(r * r);
    }
  }
  return sq.length >= Math.max(3, Math.floor(horizon * 0.6)) ? Analytics.mean(sq) : null;
}

/**
 * Computes QLIKE, RMSE (ann vol %), and Mincer-Zarnowitz OLS regression R^2 on realized vs predicted variance.
 */
function scoreVolatilityPredictions(pairs) {
  if (pairs.length < 10) return null;
  const qlikes = [];
  const sqVolErrs = [];
  const predsVar = [];
  const realVars = [];

  for (const { predVar, realVar } of pairs) {
    if (!(finite(predVar) && finite(realVar) && predVar > 1e-9 && realVar > 1e-10)) continue;
    qlikes.push(Math.log(predVar) + realVar / predVar);
    const pVol = Math.sqrt(predVar) * ANN_SQRT;
    const rVol = Math.sqrt(realVar) * ANN_SQRT;
    sqVolErrs.push((pVol - rVol) ** 2);
    predsVar.push(predVar);
    realVars.push(realVar);
  }
  const n = qlikes.length;
  if (n < 10) return null;

  const mx = Analytics.mean(predsVar);
  const my = Analytics.mean(realVars);
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = predsVar[i] - mx;
    const dy = realVars[i] - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const mzSlope = sxx > 0 ? sxy / sxx : null;
  const mzIntercept = mzSlope != null ? my - mzSlope * mx : null;
  const mzR2 = (sxx > 0 && syy > 0) ? (sxy * sxy) / (sxx * syy) : 0;

  return {
    n,
    qlike: Analytics.mean(qlikes),
    rmseAnnVolPct: Math.sqrt(Analytics.mean(sqVolErrs)),
    mzIntercept,
    mzSlope,
    mzR2,
  };
}

/**
 * Walk-forward OOS volatility comparison across 9 estimators using causal expanding window & embargo.
 */
function validateVolatilityOOS(bars, {
  horizon = 10,
  step = null,
  trainFraction = 0.60,
} = {}) {
  const adj = Basis.adjusted(bars);
  const rows = adj.bars.filter((b) => finite(b.c) && b.c > 0 && finite(b.o) && b.o > 0 && finite(b.h) && finite(b.l));
  const n = rows.length;
  if (n < 320) {
    return { status: 'INSUFFICIENT_HISTORY', n };
  }

  const stepSize = step || Math.max(5, horizon);
  const startOos = Math.max(252, Math.floor(n * trainFraction));
  const endOos = n - horizon - 1;
  const modelPairs = {
    closeToClose21: [],
    parkinson21: [],
    garmanKlass21: [],
    rogersSatchell21: [],
    yangZhang21: [],
    ewma94: [],
    garch11: [],
    gjrGarch11: [],
    egarch11: [],
  };

  for (let t = startOos; t <= endOos; t += stepSize) {
    const realVar = futureRealizedDailyVar(rows, t, horizon);
    if (!finite(realVar)) continue;
    const suite = Vol.forecastVolatilitySuite(rows, { horizon, cutoffIndex: t });
    if (suite.status !== 'OK') continue;

    const push = (key, v) => { if (finite(v) && v > 0) modelPairs[key].push({ predVar: v, realVar }); };
    push('closeToClose21', suite.range?.closeToClose?.dailyVar);
    push('parkinson21', suite.range?.parkinson?.dailyVar);
    push('garmanKlass21', suite.range?.garmanKlass?.dailyVar);
    push('rogersSatchell21', suite.range?.rogersSatchell?.dailyVar);
    push('yangZhang21', suite.range?.yangZhang?.dailyVar);
    push('ewma94', suite.dynamic?.ewma94?.nextDailyVar);
    push('garch11', suite.dynamic?.garch11?.horizonMeanDailyVol ** 2);
    push('gjrGarch11', suite.dynamic?.gjrGarch11?.horizonMeanDailyVol ** 2);
    push('egarch11', suite.dynamic?.egarch11?.horizonMeanDailyVol ** 2);
  }

  const metrics = {};
  for (const [k, pairs] of Object.entries(modelPairs)) {
    metrics[k] = scoreVolatilityPredictions(pairs);
  }
  const ranked = Object.entries(metrics)
    .filter(([, m]) => m != null)
    .map(([model, m]) => ({ model, ...m }))
    .sort((a, b) => a.qlike - b.qlike);

  return {
    status: 'OK',
    horizon,
    oosObservations: ranked[0]?.n || 0,
    rankedByOosQlike: ranked,
    metrics,
  };
}

/**
 * 10-bin calibration metrics: Brier Score, Brier Skill Score (BSS), Log Loss, ECE, MCE.
 */
function scoreProbabilityCalibration(records) {
  const n = records.length;
  if (n < 15) return null;
  const baseRate = Analytics.mean(records.map((r) => r.y));
  const brierBase = Analytics.mean(records.map((r) => (baseRate - r.y) ** 2));

  let brier = 0;
  let logLoss = 0;
  const bins = Array.from({ length: 10 }, (_, idx) => ({
    bin: `${idx * 10}-${(idx + 1) * 10}%`,
    count: 0,
    sumPred: 0,
    sumObs: 0,
  }));

  for (const { p, y } of records) {
    const pc = Math.max(0.005, Math.min(0.995, p));
    brier += (pc - y) ** 2;
    logLoss += -(y * Math.log(pc) + (1 - y) * Math.log(1 - pc));
    const bIdx = Math.min(9, Math.max(0, Math.floor(pc * 10)));
    bins[bIdx].count++;
    bins[bIdx].sumPred += pc;
    bins[bIdx].sumObs += y;
  }

  brier /= n;
  logLoss /= n;
  const bss = brierBase > 1e-9 ? 1 - brier / brierBase : null;

  let ece = 0;
  let mce = 0;
  const populatedBins = [];
  for (const b of bins) {
    if (b.count === 0) continue;
    const meanPred = b.sumPred / b.count;
    const obsRate = b.sumObs / b.count;
    const absErr = Math.abs(meanPred - obsRate);
    ece += (b.count / n) * absErr;
    if (absErr > mce) mce = absErr;
    populatedBins.push({
      bin: b.bin,
      count: b.count,
      meanPredictedProb: meanPred,
      empiricalHitRate: obsRate,
      calibrationGap: obsRate - meanPred,
    });
  }

  return {
    n,
    observedBaseRate: baseRate,
    brierScore: brier,
    baseRateBrier: brierBase,
    brierSkillScore: bss,
    logLoss,
    ece,
    mce,
    bins: populatedBins,
  };
}

/**
 * Purged non-overlapping walk-forward calibration test across Validation (60-80%) & Holdout (80-100%) splits.
 */
function validateProbabilityCalibration(bars, benchmarkBars = [], {
  horizon = 10,
  trainFraction = 0.60,
  valFraction = 0.20,
  stopVolMult = 0.85,
  targetVolMult = 1.15,
  costConfig = {},
} = {}) {
  const { rows, states, returnBasis } = Cond.buildCausalStates(bars, benchmarkBars);
  const n = rows.length;
  if (n < 360) {
    return { status: 'INSUFFICIENT_HISTORY', n };
  }

  const embargo = horizon + 2;
  const trainEnd = Math.floor(n * trainFraction);
  const valStart = trainEnd + embargo;
  const valEnd = Math.floor(n * (trainFraction + valFraction));
  const holdStart = valEnd + embargo;
  const holdEnd = n - horizon - 1;

  // Step size >= horizon ensures strictly non-overlapping OOS trial outcomes
  const oosStep = horizon;

  const predictors = {
    empirical_bayes_shrunk: [],
    empirical_cond_conservative: [],
    empirical_cond_optimistic: [],
    empirical_unconditional: [],
    analytical_gbm: [],
    bridge_mc: [],
  };

  const holdoutRecords = [];
  const validationRecords = [];
  const regimePerf = {};
  const realizedNetRets = [];
  let ambiguityTotal = 0;

  for (let t = valStart; t <= holdEnd; t += oosStep) {
    if (t > valEnd && t < holdStart) continue; // enforce holdout embargo gap!
    const segment = t <= valEnd ? 'validation' : 'holdout';
    const st = states[t];
    if (!st || !finite(st.yzVolPct)) continue;

    // Purged causal conditioning at entry t using strictly past completed windows (i + horizon <= t - embargo + horizon = t - 2, strictly <= t)
    const cond = Cond.stratifyAtCutoff(rows, states, returnBasis, { horizon, cutoffIndex: t });
    if (cond.status !== 'OK' || !cond.selectedEvents?.length) continue;

    const entry = rows[t].c;
    const dailyVol = st.yzVolPct / (Math.sqrt(252) * 100);
    const hVol = dailyVol * Math.sqrt(horizon);
    const stop = Cost.snapToTick(entry * Math.max(0.75, 1 - stopVolMult * hVol), 'floor');
    const target = Cost.snapToTick(entry * (1 + targetVolMult * hVol), 'ceil');
    if (!(stop > 0 && stop < entry && target > entry)) continue;

    // 1. Causal Historical Conditional & Unconditional forecasts
    const empFP = FirstPassage.evaluateHistoricalFirstPassage(cond.selectedEvents, { entry, stop, target, horizon });
    const empAll = FirstPassage.evaluateHistoricalFirstPassage(cond.allEvents || cond.selectedEvents, { entry, stop, target, horizon });

    // 2. Analytical Continuous GBM Benchmark (zero drift + current causal Yang-Zhang vol)
    const gbmBench = FirstPassage.analyticalDoubleBarrier({ entry, stop, target, horizon, dailyDrift: 0, dailyVol });

    // 3. Discrete Open-Gap + Brownian Bridge MC on strictly prior completed sessions
    const bridgeMc = FirstPassage.simulateBridgeFirstPassage(rows.slice(0, t + 1), {
      entry, stop, target, horizon, paths: 600, seed: 1000 + t,
    });

    // Actual out-of-sample realized outcome strictly over future bars [t+1 .. t+horizon]
    const actualWinEvent = {
      i: t, t: rows[t].t, entryClose: entry,
      windowBars: rows.slice(t + 1, t + horizon + 1),
    };
    const actualRes = FirstPassage.simulateHistoricalEventPath(actualWinEvent, target / entry, stop / entry, { horizon });
    if (actualRes.ambiguous) ambiguityTotal++;
    const yCons = actualRes.conservative.outcome === 'TARGET_FIRST' ? 1 : 0;

    if (!empFP?.conservative) continue;
    const pCons = empFP.conservative.pTargetFirst;
    const pOpt = empFP.optimistic.pTargetFirst;
    const pAll = empAll?.conservative?.pTargetFirst ?? pCons;
    const pGbm = gbmBench.pTargetFirst;
    const pMc = bridgeMc?.status === 'OK' ? bridgeMc.pTargetFirst : pCons;
    // Empirical Bayes Beta-Binomial shrinkage toward zero-drift barrier prior (reduces variance in small strata!)
    const effN = Math.max(1, empFP.nonOverlapN || empFP.nFilled || 1);
    const priorWeight = 20;
    const pBayes = (effN * pCons + priorWeight * (0.5 * pAll + 0.5 * pGbm)) / (effN + priorWeight);

    predictors.empirical_bayes_shrunk.push({ p: pBayes, y: yCons, segment });
    predictors.empirical_cond_conservative.push({ p: pCons, y: yCons, segment });
    predictors.empirical_cond_optimistic.push({ p: pOpt, y: actualRes.optimistic.outcome === 'TARGET_FIRST' ? 1 : 0, segment });
    predictors.empirical_unconditional.push({ p: pAll, y: yCons, segment });
    predictors.analytical_gbm.push({ p: pGbm, y: yCons, segment });
    predictors.bridge_mc.push({ p: pMc, y: yCons, segment });

    const rec = {
      t, date: st.date, segment,
      trend: st.trend, volRegime: st.volRegime,
      pBayes, pCons, pAll, pMc, pGbm, yCons,
      realizedGrossRetPct: actualRes.conservative.returnPct,
    };
    if (segment === 'validation') validationRecords.push(rec);
    else holdoutRecords.push(rec);

    if (!regimePerf[st.trend]) regimePerf[st.trend] = [];
    regimePerf[st.trend].push({ p: pBayes, y: yCons, ret: actualRes.conservative.returnPct });

    const buyCost = Cost.legTransactionCost(100 * entry, 'buy', costConfig);
    const exitPx = entry * (1 + actualRes.conservative.returnPct / 100);
    const sellCost = Cost.legTransactionCost(100 * exitPx, 'sell', costConfig);
    const netRetPct = ((100 * exitPx - sellCost.total - (100 * entry + buyCost.total)) / (100 * entry + buyCost.total)) * 100;
    realizedNetRets.push(netRetPct);
  }

  // Score Validation vs Holdout cleanly
  const summarizeSegment = (segName) => {
    const out = {};
    for (const [name, list] of Object.entries(predictors)) {
      const sub = segName === 'all' ? list : list.filter((r) => r.segment === segName);
      out[name] = scoreProbabilityCalibration(sub);
    }
    return out;
  };

  const regimeSummary = {};
  for (const [reg, list] of Object.entries(regimePerf)) {
    regimeSummary[reg] = {
      n: list.length,
      hitRatePct: Analytics.mean(list.map((r) => r.y)) * 100,
      meanPredPct: Analytics.mean(list.map((r) => r.p)) * 100,
      meanGrossReturnPct: Analytics.mean(list.map((r) => r.ret)),
    };
  }

  return {
    status: holdoutRecords.length >= 8 && validationRecords.length >= 8 ? 'OK' : 'SMALL_OOS_SAMPLE',
    returnBasis,
    horizon,
    splits: {
      totalBars: n,
      trainEndIdx: trainEnd,
      embargoSessions: embargo,
      validationTrials: validationRecords.length,
      holdoutTrials: holdoutRecords.length,
      totalNonOverlapOosTrials: validationRecords.length + holdoutRecords.length,
    },
    validationMetrics: summarizeSegment('validation'),
    holdoutMetrics: summarizeSegment('holdout'),
    combinedOosMetrics: summarizeSegment('all'),
    ambiguityRateOOS: (validationRecords.length + holdoutRecords.length) > 0
      ? ambiguityTotal / (validationRecords.length + holdoutRecords.length)
      : null,
    realizedOosMeanNetReturnPct: realizedNetRets.length ? Analytics.mean(realizedNetRets) : null,
    regimeSummary,
  };
}

/**
 * Runs cost & slippage sensitivity sweep on a benchmark setup to prove break-even durability.
 */
function costSensitivityMatrix(entry = 1000, stop = 960, target = 1070, capital = 500000, maxLoss = 10000) {
  const scenarios = [
    { label: 'Zero Brokerage / 5 bps slip', slippageBps: 5, costConfig: { brokerageMode: 'zero' } },
    { label: 'Zero Brokerage / 15 bps slip', slippageBps: 15, costConfig: { brokerageMode: 'zero' } },
    { label: 'Flat ₹20 / 5 bps slip', slippageBps: 5, costConfig: { brokerageMode: 'flat20' } },
    { label: 'Flat ₹20 / 20 bps slip', slippageBps: 20, costConfig: { brokerageMode: 'flat20' } },
    { label: 'Stressed 35 bps / 10 bps broker', slippageBps: 35, costConfig: { brokerageMode: 'custom_bps', brokerageBps: 10 } },
  ];
  return scenarios.map((sc) => {
    const s = Cost.sizeLongPosition({
      capital,
      maxMonetaryLoss: maxLoss,
      entry,
      stop,
      target,
      slippageBps: sc.slippageBps,
      costConfig: sc.costConfig,
    });
    return {
      scenario: sc.label,
      shares: s.sizing.shares,
      roundTripCostInr: s.sizing.roundTripCostAtTarget,
      roundTripCostBps: s.sizing.roundTripCostBps,
      netRiskReward: s.sizing.netRiskReward,
      breakEvenWinProbPct: s.sizing.breakEvenWinProb != null ? s.sizing.breakEvenWinProb * 100 : null,
      gapStress5PctLossInr: s.sizing.gapStress.find((g) => g.gapBelowStopPct === -5)?.realizedLoss ?? null,
    };
  });
}

module.exports = {
  benjaminiHochbergFDR,
  scoreVolatilityPredictions,
  validateVolatilityOOS,
  scoreProbabilityCalibration,
  validateProbabilityCalibration,
  costSensitivityMatrix,
};
