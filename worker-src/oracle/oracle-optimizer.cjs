'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 6: Constrained Probabilistic Trade Optimizer & Evaluation Engine
 *
 * Replaces arbitrary fixed risk-reward ratios with:
 *   1. Statistically anchored candidate generation (Winner-MAE stops, Yang-Zhang vol stops, MFE targets, ATR pullbacks)
 *   2. Exact NSE tick-snapped integer share sizing & full statutory transaction cost accounting
 *   3. Multi-method probability evaluation (Empirical gap/ambiguity-aware + GJR-t MC + Continuous Benchmark)
 *   4. Local-neighborhood parameter stability regularization (anti-overfitting plateau check)
 *   5. Non-dominated Pareto frontier + 6 specialized objective profiles
 *   6. Hard NO_TRADE governance when edge, sample adequacy, tail risk, or model agreement fails
 */

const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');
const Cost = require('./oracle-cost.cjs');
const Dist = require('./oracle-distributions.cjs');
const Cond = require('./oracle-conditional.cjs');
const FirstPassage = require('./oracle-first-passage.cjs');
const Vol = require('./oracle-volatility.cjs');
const MC = require('./oracle-montecarlo.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

const STRATEGY_PROFILES = Object.freeze({
  conservative: { label: 'Conservative (High Hit-Rate / Low Tail Risk)', weights: { ev: 0.25, tail: 0.35, prob: 0.25, stability: 0.15 } },
  balanced:     { label: 'Balanced (Institutional Risk-Adjusted)', weights: { ev: 0.35, tail: 0.25, prob: 0.20, stability: 0.20 } },
  aggressive:   { label: 'Aggressive (Asymmetric Payoff)', weights: { ev: 0.55, tail: 0.15, prob: 0.10, stability: 0.20 } },
  min_tail_risk:{ label: 'Minimum Tail Risk (CVaR / Drawdown Shield)', weights: { ev: 0.15, tail: 0.55, prob: 0.15, stability: 0.15 } },
  max_ev:       { label: 'Maximum Net Expectancy', weights: { ev: 0.70, tail: 0.10, prob: 0.10, stability: 0.10 } },
  robust:       { label: 'Robust Plateau (Anti-Overfit Stability)', weights: { ev: 0.25, tail: 0.20, prob: 0.15, stability: 0.40 } },
});

/**
 * Computes conservative net expected return % from empirical historical event outcomes using exact NSE fees.
 */
function historicalNetExpectancy(histFP, branchKey, sized, costConfig, slippageBps) {
  const br = histFP?.[branchKey];
  const econ = sized?.sizing;
  const lv = sized?.levels;
  if (!br || !econ || !lv || econ.shares <= 0) return null;
  const targetRetPct = econ.capitalDeployed > 0 ? (econ.netProfitAtTarget / econ.capitalDeployed) * 100 : null;
  // Incorporate historical gap-through-stop realized loss!
  const avgStopGrossPct = finite(br.meanStopReturnPct) ? br.meanStopReturnPct : ((lv.stop / lv.entry - 1) * 100);
  const stopExitPx = Math.max(0.01, lv.entry * (1 + avgStopGrossPct / 100));
  const stopEffExit = stopExitPx * (1 - (slippageBps || 5) / 10000);
  const stopSellCost = Cost.legTransactionCost(econ.shares * stopEffExit, 'sell', costConfig);
  const realStopNetPct = ((econ.shares * stopEffExit - stopSellCost.total - econ.capitalDeployed) / econ.capitalDeployed) * 100;

  const avgTimeGrossPct = finite(br.meanTimeExitReturnPct) ? br.meanTimeExitReturnPct : 0;
  const timeExitPx = Math.max(0.01, lv.entry * (1 + avgTimeGrossPct / 100));
  const timeEffExit = timeExitPx * (1 - (slippageBps || 5) / 10000);
  const timeSellCost = Cost.legTransactionCost(econ.shares * timeEffExit, 'sell', costConfig);
  const realTimeNetPct = ((econ.shares * timeEffExit - timeSellCost.total - econ.capitalDeployed) / econ.capitalDeployed) * 100;

  const netEvGivenFillPct = br.pTargetFirst * targetRetPct + br.pStopFirst * realStopNetPct + br.pTimeExit * realTimeNetPct;
  const pFill = finite(histFP.pFill) ? histFP.pFill : 1;
  return {
    pFill,
    netEvGivenFillPct,
    unconditionalNetEvPct: pFill * netEvGivenFillPct,
    targetNetReturnPct: targetRetPct,
    realizedStopNetReturnPct: realStopNetPct,
    timeExitNetReturnPct: realTimeNetPct,
    dailyNetEvPct: netEvGivenFillPct / Math.max(1, br.expectedHoldingSessions || 1),
  };
}

/**
 * Evaluates institutional NO_TRADE / CAUTION gates. Never coerces a bad trade into APPROVED.
 */
function evaluateNoTradeGates({
  sizing,
  cond,
  histFP,
  mcResult,
  histNetCons,
  userConstraints = {},
}) {
  const blockers = [];
  const cautions = [];

  const minEv = finite(userConstraints.minExpectedReturnPct) ? userConstraints.minExpectedReturnPct : 0;
  const maxDD = finite(userConstraints.maxAcceptableDrawdownPct) ? Math.abs(userConstraints.maxAcceptableDrawdownPct) : null;

  if (!sizing?.sizing || sizing.sizing.shares <= 0) {
    blockers.push({
      code: 'ZERO_POSITION_SIZE',
      detail: 'Hard loss budget, capital, or liquidity constraint yields 0 admissible integer NSE shares.',
    });
  }

  if (cond?.status !== 'OK' || histFP?.status === 'INSUFFICIENT_SAMPLE') {
    blockers.push({
      code: 'INSUFFICIENT_SAMPLE',
      detail: `Effective non-overlapping sample is too small (nonOverlapN=${histFP?.nonOverlapN ?? 0}, n=${histFP?.nFilled ?? 0}). Minimum 8 non-overlapping / 15 total setups required.`,
    });
  } else if (cond?.selectedSummary?.sampleAdequacy === 'SMALL_SAMPLE' || histFP?.status === 'SMALL_SAMPLE') {
    cautions.push({
      code: 'SMALL_SAMPLE_SIZE',
      detail: `Moderate sample size (nonOverlapN=${histFP?.nonOverlapN}); probability intervals remain wide.`,
    });
  }

  const mcEv = mcResult?.summary?.expectedNetReturnPct;
  const histEv = histNetCons?.netEvGivenFillPct;
  const blendedEv = finite(histEv) && finite(mcEv) ? 0.5 * histEv + 0.5 * mcEv : (finite(histEv) ? histEv : mcEv);

  if (!finite(histEv) || histEv <= 0 || (finite(mcEv) && mcEv <= 0 && histEv <= 0.15)) {
    blockers.push({
      code: 'NEGATIVE_EXPECTED_VALUE',
      detail: `Net after-cost expectancy is non-positive (Historical Conservative=${histEv?.toFixed(2) ?? 'n/a'}%, MC=${mcEv?.toFixed(2) ?? 'n/a'}%).`,
    });
  } else if (finite(blendedEv) && blendedEv < minEv) {
    blockers.push({
      code: 'BELOW_MIN_EXPECTED_RETURN',
      detail: `Blended net EV (${blendedEv.toFixed(2)}%) falls below user minimum acceptable return (${minEv.toFixed(2)}%).`,
    });
  }

  if (finite(histFP?.ambiguityRate) && histFP.ambiguityRate >= 0.20) {
    blockers.push({
      code: 'EXCESSIVE_OHLC_AMBIGUITY',
      detail: `${(histFP.ambiguityRate * 100).toFixed(1)}% of historical exits hit both barriers in the same daily candle (>= 20% limit).`,
    });
  } else if (finite(histFP?.ambiguityRate) && histFP.ambiguityRate >= 0.08) {
    cautions.push({
      code: 'MODERATE_CANDLE_AMBIGUITY',
      detail: `${(histFP.ambiguityRate * 100).toFixed(1)}% same-candle dual barrier hits; conservative bound assumes Stop-First.`,
    });
  }

  if (histFP?.conservative && mcResult?.summary) {
    const pDiff = Math.abs(histFP.conservative.pTargetFirst - mcResult.summary.pTargetFirst);
    if (pDiff > 0.22) {
      blockers.push({
        code: 'SEVERE_MODEL_DISAGREEMENT',
        detail: `Empirical (${(histFP.conservative.pTargetFirst * 100).toFixed(1)}%) and GJR-t MC (${(mcResult.summary.pTargetFirst * 100).toFixed(1)}%) disagree by ${(pDiff * 100).toFixed(1)} pp (> 22 pp tolerance).`,
      });
    } else if (pDiff > 0.12) {
      cautions.push({
        code: 'MODERATE_MODEL_DISAGREEMENT',
        detail: `Empirical vs GJR-t MC probability divergence of ${(pDiff * 100).toFixed(1)} pp.`,
      });
    }
  }

  const es95Mag = mcResult?.summary ? Math.abs(mcResult.summary.netES95Pct) : null;
  if (maxDD != null && finite(es95Mag) && es95Mag > maxDD) {
    blockers.push({
      code: 'DRAWDOWN_TAIL_BREACH',
      detail: `Trade net ES95 left-tail loss (-${es95Mag.toFixed(2)}%) exceeds max acceptable drawdown (${maxDD.toFixed(2)}%).`,
    });
  }

  if (sizing?.sizing?.breakEvenWinProb > 0.72) {
    cautions.push({
      code: 'HIGH_BREAKEVEN_THRESHOLD',
      detail: `After-cost break-even target win rate is ${(sizing.sizing.breakEvenWinProb * 100).toFixed(1)}%.`,
    });
  }

  const status = blockers.length > 0 ? 'NO_TRADE' : cautions.length > 0 ? 'CAUTION' : 'APPROVE';
  return { status, blockers, cautions };
}

/**
 * Measures local neighborhood stability across +/- 0.5% stop and +/- 1.0% target perturbations.
 */
function measureLocalStability(events, { entry, stop, target, horizon, limitEntry, limitFillWindow, sizingBase, costConfig, slippageBps }) {
  const shifts = [
    [stop * 0.994, target],
    [stop * 1.006, target],
    [stop, target * 0.99],
    [stop, target * 1.01],
  ].filter(([s, t]) => s > 0 && s < entry && t > entry);

  const shares = sizingBase?.sizing?.shares || 0;
  if (!shifts.length || !events?.length || shares <= 0) return { score: 0, positiveNeighbors: 0, testedNeighbors: 0, maxDropPct: null };
  let posCount = 0;
  const evs = [];
  for (const [s, t] of shifts) {
    const fp = FirstPassage.evaluateHistoricalFirstPassage(events, { entry, stop: s, target: t, horizon, limitEntry, limitFillWindow, includeCI: false });
    const econ = Cost.evaluateTradeEconomics({ shares, entry, stop: s, target: t, slippageBps, costConfig });
    const net = historicalNetExpectancy(fp, 'conservative', { levels: { entry, stop: s, target: t }, sizing: econ }, costConfig, slippageBps);
    if (net && finite(net.netEvGivenFillPct)) {
      evs.push(net.netEvGivenFillPct);
      if (net.netEvGivenFillPct > 0) posCount++;
    }
  }
  const minEv = evs.length ? Math.min(...evs) : -10;
  const meanEv = evs.length ? Analytics.mean(evs) : -10;
  const spread = evs.length >= 2 ? Math.max(...evs) - Math.min(...evs) : 5;
  const rawScore = Math.max(0, Math.min(1, (posCount / shifts.length) * (meanEv > 0 ? 1 / (1 + spread / Math.max(0.5, Math.abs(meanEv))) : 0.25)));
  return {
    score: rawScore,
    positiveNeighbors: posCount,
    testedNeighbors: shifts.length,
    minNeighborEvPct: minEv,
    meanNeighborEvPct: meanEv,
  };
}

/**
 * Core Evaluation Mode: deep multi-model analysis of one explicit trade configuration.
 */
function evaluateTradeSetup(bars, benchmarkBars = [], params = {}) {
  const {
    capital = 500000,
    maxMonetaryLoss = 10000,
    maxPctLoss = 2.0,
    entry = null,
    entryRange = null,
    stop,
    target,
    horizon = 10,
    slippageBps = 5,
    maxAdvPct = 2.0,
    existingExposure = 0,
    maxConcentrationPct = 25,
    maxAcceptableDrawdownPct = null,
    minExpectedReturnPct = 0,
    limitFillWindow = 1,
    dgp = 'gjr_t',
    mcPaths = 600,
    outerBootstrapReplicates = 10,
    costConfig = {},
    cutoffIndex = null,
    seed = 161803,
    _precomputed = null,
    skipBenchmarkMc = false,
    fastMode = false,
  } = params;

  const cond = _precomputed?.cond || Cond.analyzeConditionalHistory(bars, benchmarkBars, { horizon, cutoffIndex });
  if (cond.status === 'INSUFFICIENT_HISTORY') {
    return { status: 'INSUFFICIENT_HISTORY', reason: cond.reason };
  }

  const refClose = cond.currentState.close;
  const rawEntry = finite(entry) && entry > 0
    ? entry
    : (entryRange && finite(entryRange.min) && finite(entryRange.max))
      ? (entryRange.min + entryRange.max) / 2
      : refClose;

  const limitEntry = Math.abs(rawEntry - refClose) / refClose > 0.0025 ? rawEntry : null;

  const sizing = Cost.sizeLongPosition({
    capital,
    maxMonetaryLoss,
    maxPctLoss,
    entry: rawEntry,
    stop,
    target,
    slippageBps,
    advShares: cond.currentState.advShares,
    maxAdvPct,
    existingExposure,
    maxConcentrationPct,
    costConfig,
  });

  const dist = Dist.analyzeDistributions(bars.slice(0, cutoffIndex == null ? undefined : cutoffIndex + 1));
  const volSuite = _precomputed?.volSuite || Vol.forecastVolatilitySuite(bars, { horizon, cutoffIndex, fastMode });
  const dailyVol = volSuite?.recommended?.horizonMeanDailyVol || (cond.currentState.yzVolPct ? cond.currentState.yzVolPct / (Math.sqrt(252) * 100) : 0.015);
  const histDailyMean = dist?.sampleStats?.mean || 0;

  const lv = sizing.levels;
  const econ = sizing.sizing;

  const analyticalBenchmark = FirstPassage.analyticalDoubleBarrier({
    entry: lv.entry,
    stop: lv.stop,
    target: lv.target,
    horizon,
    dailyDrift: histDailyMean,
    dailyVol,
  });

  const histFP = FirstPassage.evaluateHistoricalFirstPassage(cond.selectedEvents, {
    entry: lv.entry,
    stop: lv.stop,
    target: lv.target,
    horizon,
    limitEntry: limitEntry ? lv.entry : null,
    limitFillWindow,
  });

  const histUnconditionalFP = FirstPassage.evaluateHistoricalFirstPassage(
    cond.allEvents?.length ? cond.allEvents : (cond.hierarchy?.at(-1)?.summary?.n ? cond.selectedEvents : []),
    { entry: lv.entry, stop: lv.stop, target: lv.target, horizon, includeCI: false }
  );

  const sharedShocks = MC.extractBarShocks(bars.slice(0, cutoffIndex == null ? undefined : cutoffIndex + 1));
  const mcMain = MC.runMonteCarloEngine(bars, {
    entry: lv.entry,
    stop: lv.stop,
    target: lv.target,
    horizon,
    shares: Math.max(1, econ.shares),
    dgp,
    paths: mcPaths,
    seed,
    outerBootstrapReplicates,
    regimeEventIndices: cond.selectedEvents.map((e) => e.i),
    cutoffIndex,
    costConfig,
    volSuiteOverride: volSuite,
    shocksOverride: sharedShocks,
  });

  // Also run GBM benchmark & stationary bootstrap comparison side-by-side at lighter path count
  const mcGbm = skipBenchmarkMc ? null : MC.runMonteCarloEngine(bars, {
    entry: lv.entry, stop: lv.stop, target: lv.target,
    horizon, shares: Math.max(1, econ.shares), dgp: 'gbm',
    paths: Math.min(400, mcPaths), seed: seed + 17, outerBootstrapReplicates: 0, cutoffIndex, costConfig,
    volSuiteOverride: volSuite, shocksOverride: sharedShocks,
  });
  const mcBoot = skipBenchmarkMc ? null : MC.runMonteCarloEngine(bars, {
    entry: lv.entry, stop: lv.stop, target: lv.target,
    horizon, shares: Math.max(1, econ.shares), dgp: 'stationary_bootstrap',
    paths: Math.min(400, mcPaths), seed: seed + 37, outerBootstrapReplicates: 0, cutoffIndex, costConfig,
    volSuiteOverride: volSuite, shocksOverride: sharedShocks,
  });

  const histNetCons = historicalNetExpectancy(histFP, 'conservative', sizing, costConfig, slippageBps);
  const histNetOpt = historicalNetExpectancy(histFP, 'optimistic', sizing, costConfig, slippageBps);

  const stability = measureLocalStability(cond.selectedEvents, {
    entry: lv.entry,
    stop: lv.stop,
    target: lv.target,
    horizon,
    limitEntry: limitEntry ? lv.entry : null,
    limitFillWindow,
    sizingBase: sizing,
    costConfig,
    slippageBps,
  });

  const benchmarks = Cost.researchSizingBenchmarks({
    capital,
    entry: lv.entry,
    stop: lv.stop,
    target: lv.target,
    annVolPct: volSuite?.recommended?.annualizedVolPct,
    maxRiskBudget: sizing.constraints?.effectiveRiskBudget,
    pWin: histFP?.conservative?.pTargetFirst ?? mcMain?.summary?.pTargetFirst ?? 0.45,
    costConfig,
    slippageBps,
  });

  const governance = evaluateNoTradeGates({
    sizing,
    cond,
    histFP,
    mcResult: mcMain,
    histNetCons,
    userConstraints: { maxAcceptableDrawdownPct, minExpectedReturnPct },
  });

  // Portfolio-level account risk impact
  const capDep = econ.capitalDeployed;
  const accountImpact = {
    capitalDeployedInr: capDep,
    capitalAllocationPct: (capDep / capital) * 100,
    plannedAccountRiskPct: (econ.plannedNetLossAtStop / capital) * 100,
    expectedNetPnlInr: mcMain?.summary?.expectedNetPnlInr ?? (capDep * ((histNetCons?.netEvGivenFillPct || 0) / 100)),
    accountExpectedReturnPct: ((mcMain?.summary?.expectedNetPnlInr ?? 0) / capital) * 100,
    mcAccountES95LossInr: mcMain?.summary ? (capDep * Math.abs(mcMain.summary.netES95Pct) / 100) : null,
    mcAccountES95Pct: mcMain?.summary ? ((capDep * Math.abs(mcMain.summary.netES95Pct) / 100) / capital) * 100 : null,
    gapStress5PctAccountPct: ((econ.gapStress?.find((g) => g.gapBelowStopPct === -5)?.realizedLoss ?? 0) / capital) * 100,
  };

  return {
    status: 'OK',
    mode: 'evaluate',
    horizon,
    referenceClose: refClose,
    returnBasis: cond.returnBasis,
    currentState: cond.currentState,
    conditionalHistory: {
      selectedLevel: cond.selectedLevel,
      selectedLabel: cond.selectedLabel,
      selectedSummary: cond.selectedSummary,
      hierarchy: cond.hierarchy,
      maeMfeSample: cond.selectedEvents.slice(-120).map((e) => ({
        date: e.state.date,
        maePct: e.maePct,
        mfePct: e.mfePct,
        retPct: e.forwardReturnPct,
      })),
    },
    distributions: dist,
    volatility: {
      recommended: volSuite.recommended,
      range: volSuite.range,
      intradayRealizedVol: volSuite.intradayRealizedVol,
      rankedByQlike: volSuite.rankedByQlike,
      gjrParams: volSuite.dynamic?.gjrGarch11 ? {
        alpha: volSuite.dynamic.gjrGarch11.alpha,
        gamma: volSuite.dynamic.gjrGarch11.gamma,
        beta: volSuite.dynamic.gjrGarch11.beta,
        persistence: volSuite.dynamic.gjrGarch11.persistence,
        hasLeverageEffect: volSuite.dynamic.gjrGarch11.hasLeverageEffect,
      } : null,
    },
    sizing,
    researchSizingBenchmarks: benchmarks,
    accountImpact,
    firstPassage: {
      historical: histFP,
      historicalNetConservative: histNetCons,
      historicalNetOptimistic: histNetOpt,
      analyticalContinuousBenchmark: analyticalBenchmark,
    },
    monteCarlo: {
      primary: mcMain,
      comparisons: [
        { dgp: mcMain.dgp, label: mcMain.dgpLabel, summary: mcMain.summary },
        mcBoot?.status === 'OK' ? { dgp: mcBoot.dgp, label: mcBoot.dgpLabel, summary: mcBoot.summary } : null,
        mcGbm?.status === 'OK' ? { dgp: mcGbm.dgp, label: mcGbm.dgpLabel, summary: mcGbm.summary, isBenchmarkOnly: true } : null,
      ].filter(Boolean),
    },
    stability,
    governance,
    _unconditionalRef: histUnconditionalFP?.nTotal ?? null,
  };
}

/**
 * Generates statistically grounded NSE-tick-aligned candidate levels from ATR, Yang-Zhang vol, MAE, and MFE.
 */
function buildStatisticalCandidateGrid(refClose, cond, volSuite, userEntryRange = null) {
  const atrPct = finite(cond.currentState.atrPercent) && cond.currentState.atrPercent > 0
    ? cond.currentState.atrPercent / 100
    : 0.018;
  const hVolFrac = (volSuite?.recommended?.horizonMeanDailyVol || 0.015) * Math.sqrt(cond.horizon);
  const sum = cond.selectedSummary;

  // Entry candidates (market close + ATR pullbacks constrained within entryRange if provided)
  let entries = [Cost.snapToTick(refClose, 'nearest')];
  if (userEntryRange && finite(userEntryRange.min) && finite(userEntryRange.max) && userEntryRange.max >= userEntryRange.min) {
    const mid = (userEntryRange.min + userEntryRange.max) / 2;
    entries = [
      Cost.snapToTick(userEntryRange.max, 'nearest'),
      Cost.snapToTick(mid, 'nearest'),
      Cost.snapToTick(userEntryRange.min, 'nearest'),
    ];
  } else {
    entries.push(Cost.snapToTick(refClose * (1 - 0.65 * atrPct), 'floor'));
  }
  entries = [...new Set(entries.filter((x) => finite(x) && x > 0))];

  // Stop distances derived from MAE of historical winners, ATR noise floor, & horizon vol
  const maeWin75 = sum?.maeWinnersQuantiles?.p25 != null ? Math.abs(sum.maeWinnersQuantiles.p25) / 100 : null; // P25 of negative MAE = 75% winners stay above
  const maeWin90 = sum?.maeWinnersQuantiles?.p10 != null ? Math.abs(sum.maeWinnersQuantiles.p10) / 100 : null;
  const rawStopDists = [
    Math.max(1.25 * atrPct, 0.015),
    maeWin75 ? Math.max(0.015, maeWin75) : 0.7 * hVolFrac,
    Math.max(2.0 * atrPct, 0.9 * hVolFrac),
    maeWin90 ? Math.max(0.02, maeWin90) : 1.25 * hVolFrac,
    1.5 * hVolFrac,
  ].filter((d) => finite(d) && d >= 0.012 && d <= 0.22);

  // Target distances derived from MFE distribution & horizon vol
  const mfe40 = sum?.mfeQuantiles?.p50 != null ? Math.max(0.025, (sum.mfeQuantiles.p50 * 0.85) / 100) : 1.0 * hVolFrac;
  const mfe60 = sum?.mfeQuantiles?.p75 != null ? Math.max(0.035, (sum.mfeQuantiles.p75 * 0.85) / 100) : 1.45 * hVolFrac;
  const mfe75 = sum?.mfeQuantiles?.p75 != null ? Math.max(0.045, (sum.mfeQuantiles.p75 * 1.1) / 100) : 1.9 * hVolFrac;
  const rawTargetDists = [
    Math.max(1.8 * atrPct, 0.75 * hVolFrac),
    mfe40,
    mfe60,
    mfe75,
  ].filter((d) => finite(d) && d >= 0.02 && d <= 0.40);

  const dedupeSorted = (arr, minGap = 0.006) => {
    const s = arr.slice().sort((a, b) => a - b);
    const out = [];
    for (const v of s) {
      if (!out.length || v - out.at(-1) >= minGap) out.push(v);
    }
    return out;
  };

  return {
    entries,
    stopFracs: dedupeSorted(rawStopDists),
    targetFracs: dedupeSorted(rawTargetDists, 0.008),
  };
}

/**
 * Constrained Optimization Mode:
 * Screens statistically derived candidates, extracts Pareto Frontier + 6 profiles, verifies finalists with MC.
 */
function optimizeTradeSetups(bars, benchmarkBars = [], params = {}) {
  const {
    capital = 500000,
    maxMonetaryLoss = 10000,
    maxPctLoss = 2.0,
    horizon = 10,
    entryRange = null,
    slippageBps = 5,
    maxAdvPct = 2.0,
    existingExposure = 0,
    maxConcentrationPct = 25,
    maxAcceptableDrawdownPct = null,
    minExpectedReturnPct = 0,
    limitFillWindow = 2,
    costConfig = {},
    cutoffIndex = null,
    seed = 161803,
    mcPaths = 600,
    outerBootstrapReplicates = 10,
    skipBenchmarkMc = false,
    fastMode = false,
  } = params;

  const cond = Cond.analyzeConditionalHistory(bars, benchmarkBars, { horizon, cutoffIndex });
  if (cond.status === 'INSUFFICIENT_HISTORY') {
    return { status: 'INSUFFICIENT_HISTORY', reason: cond.reason };
  }
  const refClose = cond.currentState.close;
  const volSuite = Vol.forecastVolatilitySuite(bars, { horizon, cutoffIndex, fastMode });
  if (volSuite.status !== 'OK') {
    return { status: 'INSUFFICIENT_HISTORY', reason: volSuite.reason };
  }

  const grid = buildStatisticalCandidateGrid(refClose, cond, volSuite, entryRange);
  const events = cond.selectedEvents;
  const candidates = [];

  for (const entryPx of grid.entries) {
    const isLimit = Math.abs(entryPx - refClose) / refClose > 0.0025;
    for (const sf of grid.stopFracs) {
      const stopPx = Cost.snapToTick(entryPx * (1 - sf), 'floor');
      if (!stopPx || stopPx <= 0 || stopPx >= entryPx) continue;
      for (const tf of grid.targetFracs) {
        if (tf < sf * 0.85) continue; // Avoid absurd inverted payoffs
        const targetPx = Cost.snapToTick(entryPx * (1 + tf), 'ceil');
        if (!targetPx || targetPx <= entryPx) continue;

        const sizing = Cost.sizeLongPosition({
          capital, maxMonetaryLoss, maxPctLoss,
          entry: entryPx, stop: stopPx, target: targetPx,
          slippageBps, advShares: cond.currentState.advShares, maxAdvPct,
          existingExposure, maxConcentrationPct, costConfig,
        });
        if (!sizing?.sizing || sizing.sizing.shares <= 0) continue;

        const lv = sizing.levels;
        const econ = sizing.sizing;

        const histFP = FirstPassage.evaluateHistoricalFirstPassage(events, {
          entry: lv.entry, stop: lv.stop, target: lv.target, horizon,
          limitEntry: isLimit ? lv.entry : null, limitFillWindow, includeCI: false,
        });
        const histNet = historicalNetExpectancy(histFP, 'conservative', sizing, costConfig, slippageBps);
        if (!histFP?.conservative || !histNet) continue;

        // Tail drawdown & ambiguity proxies for Stage-1 ranking
        const pT = histFP.conservative.pTargetFirst;
        const gap5 = econ.gapStress.find((g) => g.gapBelowStopPct === -5)?.realizedLoss || econ.plannedNetLossAtStop;
        const tailRiskPct = econ.capitalDeployed > 0 ? (gap5 / econ.capitalDeployed) * 100 : 10;

        candidates.push({
          entry: lv.entry,
          stop: lv.stop,
          target: lv.target,
          stopPct: ((lv.stop / lv.entry) - 1) * 100,
          targetPct: ((lv.target / lv.entry) - 1) * 100,
          isLimitEntry: isLimit,
          pFill: histFP.pFill,
          shares: econ.shares,
          capitalDeployed: econ.capitalDeployed,
          netRiskReward: econ.netRiskReward,
          breakEvenWinProb: econ.breakEvenWinProb,
          pTargetFirst: pT,
          pStopFirst: histFP.conservative.pStopFirst,
          pTimeExit: histFP.conservative.pTimeExit,
          ambiguityRate: histFP.ambiguityRate,
          netEvPct: histNet.netEvGivenFillPct,
          unconditionalNetEvPct: histNet.unconditionalNetEvPct,
          dailyNetEvPct: histNet.dailyNetEvPct,
          expectedHoldingSessions: histFP.conservative.expectedHoldingSessions,
          tailRiskPct,
          sizing,
          histFP,
          histNet,
        });
      }
    }
  }

  // Stability check on top 8 by netEvPct + pTargetFirst to keep latency fast
  const rankedPre = candidates.slice().sort((a, b) => b.unconditionalNetEvPct - a.unconditionalNetEvPct);
  const topForStability = rankedPre.slice(0, fastMode ? 4 : 8);
  for (const c of topForStability) {
    c.stability = measureLocalStability(events, {
      entry: c.entry, stop: c.stop, target: c.target, horizon,
      limitEntry: c.isLimitEntry ? c.entry : null, limitFillWindow,
      sizingBase: c.sizing, costConfig, slippageBps,
    });
  }
  for (const c of candidates) {
    if (!c.stability) c.stability = { score: 0.25, positiveNeighbors: 0, testedNeighbors: 0 };
  }

  // Filter feasible candidates for Pareto frontier & profiles
  const feasible = candidates.filter((c) => (
    c.netEvPct > Math.max(0, minExpectedReturnPct) &&
    c.ambiguityRate < 0.20 &&
    (maxAcceptableDrawdownPct == null || c.tailRiskPct <= Math.abs(maxAcceptableDrawdownPct) * 1.25)
  ));

  // Non-dominated Pareto frontier over (unconditionalNetEvPct UP, pTargetFirst UP, -tailRiskPct UP)
  const pool = feasible.length ? feasible : rankedPre.slice(0, 10);
  const paretoFrontier = pool.filter((a, idx) => !pool.some((b, jdx) => (
    jdx !== idx &&
    b.unconditionalNetEvPct >= a.unconditionalNetEvPct &&
    b.pTargetFirst >= a.pTargetFirst &&
    b.tailRiskPct <= a.tailRiskPct &&
    (b.unconditionalNetEvPct > a.unconditionalNetEvPct || b.pTargetFirst > a.pTargetFirst || b.tailRiskPct < a.tailRiskPct)
  )));

  // Normalize metrics across pool for clean multi-objective profile selection
  const normArr = (arr) => {
    const mn = Math.min(...arr), mx = Math.max(...arr);
    const span = mx - mn;
    return arr.map((v) => (span > 1e-9 ? (v - mn) / span : 0.5));
  };
  const nEv = normArr(pool.map((c) => c.unconditionalNetEvPct));
  const nTail = normArr(pool.map((c) => -c.tailRiskPct));
  const nProb = normArr(pool.map((c) => c.pTargetFirst));
  const nStab = normArr(pool.map((c) => c.stability.score));

  const profileSelections = {};
  for (const [key, cfg] of Object.entries(STRATEGY_PROFILES)) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const sc = cfg.weights.ev * nEv[i] + cfg.weights.tail * nTail[i] + cfg.weights.prob * nProb[i] + cfg.weights.stability * nStab[i];
      if (sc > bestScore) { bestScore = sc; bestIdx = i; }
    }
    const chosen = pool[bestIdx];
    profileSelections[key] = {
      profile: key,
      label: cfg.label,
      score: bestScore,
      feasible: feasible.includes(chosen),
      candidate: {
        entry: chosen.entry,
        stop: chosen.stop,
        target: chosen.target,
        stopPct: chosen.stopPct,
        targetPct: chosen.targetPct,
        shares: chosen.shares,
        capitalDeployed: chosen.capitalDeployed,
        netRiskReward: chosen.netRiskReward,
        pFill: chosen.pFill,
        pTargetFirst: chosen.pTargetFirst,
        pStopFirst: chosen.pStopFirst,
        netEvPct: chosen.netEvPct,
        unconditionalNetEvPct: chosen.unconditionalNetEvPct,
        expectedHoldingSessions: chosen.expectedHoldingSessions,
        tailRiskPct: chosen.tailRiskPct,
        stabilityScore: chosen.stability.score,
      },
    };
  }

  // Deep GJR-t verification on Balanced recommended candidate (or top feasible)
  const primaryPick = profileSelections.balanced.candidate;
  const fullEvaluation = evaluateTradeSetup(bars, benchmarkBars, {
    capital, maxMonetaryLoss, maxPctLoss,
    entry: primaryPick.entry, stop: primaryPick.stop, target: primaryPick.target,
    horizon, slippageBps, maxAdvPct, existingExposure, maxConcentrationPct,
    maxAcceptableDrawdownPct, minExpectedReturnPct, limitFillWindow,
    dgp: 'gjr_t', mcPaths, outerBootstrapReplicates, costConfig, cutoffIndex, seed,
    _precomputed: { cond, volSuite },
    skipBenchmarkMc,
  });

  // 2D Heatmap for market close entry across stopFracs x targetFracs
  const mktEntry = grid.entries[0];
  const mktCandidates = candidates.filter((c) => Math.abs(c.entry - mktEntry) < 1e-6);
  const stopAxis = [...new Set(mktCandidates.map((c) => Number(c.stopPct.toFixed(2))))].sort((a, b) => b - a);
  const targetAxis = [...new Set(mktCandidates.map((c) => Number(c.targetPct.toFixed(2))))].sort((a, b) => a - b);
  const heatmapCells = mktCandidates.map((c) => ({
    stopPct: Number(c.stopPct.toFixed(2)),
    targetPct: Number(c.targetPct.toFixed(2)),
    stop: c.stop,
    target: c.target,
    pTargetFirst: c.pTargetFirst,
    netEvPct: c.netEvPct,
    netRiskReward: c.netRiskReward,
  }));

  return {
    status: 'OK',
    mode: 'optimize',
    horizon,
    referenceClose: refClose,
    returnBasis: cond.returnBasis,
    totalCandidatesScreened: candidates.length,
    feasibleCandidatesCount: feasible.length,
    noTradeOverall: feasible.length === 0 || fullEvaluation.governance.status === 'NO_TRADE',
    primaryRecommendation: fullEvaluation,
    profiles: profileSelections,
    paretoFrontier: paretoFrontier.slice(0, 15).map((c) => ({
      entry: c.entry,
      stop: c.stop,
      target: c.target,
      stopPct: c.stopPct,
      targetPct: c.targetPct,
      pTargetFirst: c.pTargetFirst,
      unconditionalNetEvPct: c.unconditionalNetEvPct,
      tailRiskPct: c.tailRiskPct,
      shares: c.shares,
      stabilityScore: c.stability.score,
    })),
    heatmap: {
      entry: mktEntry,
      stopPcts: stopAxis,
      targetPcts: targetAxis,
      cells: heatmapCells,
    },
  };
}

module.exports = {
  STRATEGY_PROFILES,
  evaluateNoTradeGates,
  evaluateTradeSetup,
  optimizeTradeSetups,
};
