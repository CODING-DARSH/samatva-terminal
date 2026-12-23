'use strict';

/**
 * EQUORA PROJECT ORACLE — Pure Quantitative Core (Shared by Worker & Browser Web Worker)
 */

const Basis = require('../cloud/basis.cjs');
const MarketData = require('../lib/market-data.cjs');
const { completedHistory } = require('../lib/completed-history.cjs');
const Analytics = require('../cloud/analytics.cjs');
const Cost = require('./oracle-cost.cjs');
const Opt = require('./oracle-optimizer.cjs');
const Val = require('./oracle-validation.cjs');
const Dist = require('./oracle-distributions.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const ISO_DAY = (t) => new Date(t + 19800000).toISOString().slice(0, 10);

function buildNetHistogram(samples, binCount = 24) {
  if (!Array.isArray(samples) || samples.length < 10) return [];
  const mn = Math.min(...samples);
  const mx = Math.max(...samples);
  const span = Math.max(0.1, mx - mn);
  const step = span / binCount;
  const bins = Array.from({ length: binCount }, (_, idx) => ({
    fromPct: mn + idx * step,
    toPct: mn + (idx + 1) * step,
    midPct: mn + (idx + 0.5) * step,
    count: 0,
    density: 0,
  }));
  for (const v of samples) {
    const k = Math.min(binCount - 1, Math.max(0, Math.floor((v - mn) / step)));
    bins[k].count++;
  }
  const n = samples.length;
  for (const b of bins) b.density = b.count / n;
  return bins;
}

function buildQQPoints(logReturns) {
  if (!Array.isArray(logReturns) || logReturns.length < 25) return [];
  const m = Analytics.mean(logReturns);
  const s = Math.max(1e-8, Analytics.sd(logReturns));
  const zSorted = logReturns.map((r) => (r - m) / s).sort((a, b) => a - b);
  const n = zSorted.length;
  const step = Math.max(1, Math.floor(n / 60));
  const pts = [];
  for (let i = 0; i < n; i += step) {
    const p = (i + 0.5) / n;
    const theo = Dist.normInv(p);
    if (finite(theo) && finite(zSorted[i])) {
      pts.push({ theoreticalZ: theo, empiricalZ: zSorted[i] });
    }
  }
  return pts;
}

function compactEvaluationPayload(ev, recentBars, benchmarkMeta) {
  if (!ev || ev.status !== 'OK') return ev;
  const mcPrimary = ev.monteCarlo?.primary;
  const compactMcPrimary = mcPrimary?.status === 'OK' ? {
    status: mcPrimary.status,
    dgp: mcPrimary.dgp,
    isBenchmarkOnly: mcPrimary.isBenchmarkOnly,
    dgpLabel: mcPrimary.dgpLabel,
    horizon: mcPrimary.horizon,
    dfUsed: mcPrimary.dfUsed,
    jumpProb: mcPrimary.jumpProb,
    summary: mcPrimary.summary,
    fanChart: mcPrimary.fanChart,
    convergence: mcPrimary.convergence,
    parameterUncertainty: mcPrimary.parameterUncertainty,
    netHistogram: buildNetHistogram(mcPrimary.netReturnSamplesPct, 24),
  } : mcPrimary;

  return {
    ...ev,
    distributions: ev.distributions,
    qqPlot: benchmarkMeta.qqPoints || [],
    monteCarlo: {
      primary: compactMcPrimary,
      comparisons: ev.monteCarlo?.comparisons || [],
    },
    recentBars: recentBars.slice(-65).map((b) => ({
      t: b.t,
      date: ISO_DAY(b.t),
      o: b.o,
      h: b.h,
      l: b.l,
      c: b.c,
      v: b.v,
    })),
  };
}

function computeOracleFromHistories({ symbol, stockHist, benchHist = null, body = {}, isEdgeRuntime = false, now = Date.now() }) {
  const mode = body.mode === 'evaluate' ? 'evaluate' : 'optimize';
  const horizon = Math.trunc(Number(body.horizon) || 10);
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 120) {
    throw Object.assign(new Error('Holding horizon must be an integer between 1 and 120 sessions.'), { status: 400 });
  }
  const capital = Number(body.capital);
  const maxMonetaryLoss = body.maxMonetaryLoss != null && body.maxMonetaryLoss !== '' ? Number(body.maxMonetaryLoss) : null;
  const maxPctLoss = body.maxPctLoss != null && body.maxPctLoss !== '' ? Number(body.maxPctLoss) : null;
  if (!finite(capital) || capital <= 0) {
    throw Object.assign(new Error('Available capital must be a positive INR amount.'), { status: 400 });
  }
  if (maxMonetaryLoss == null && maxPctLoss == null) {
    throw Object.assign(new Error('Specify at least one loss cap: Maximum Monetary Loss or Maximum % Loss.'), { status: 400 });
  }

  const slippageBps = body.slippageBps != null ? Number(body.slippageBps) : 5;
  const maxAdvPct = body.maxAdvPct != null ? Number(body.maxAdvPct) : 2.0;
  const existingExposure = body.existingExposure != null ? Number(body.existingExposure) : 0;
  const maxConcentrationPct = body.maxConcentrationPct != null ? Number(body.maxConcentrationPct) : 25;
  const maxAcceptableDrawdownPct = body.maxAcceptableDrawdownPct != null && body.maxAcceptableDrawdownPct !== ''
    ? Number(body.maxAcceptableDrawdownPct) : null;
  const minExpectedReturnPct = body.minExpectedReturnPct != null && body.minExpectedReturnPct !== ''
    ? Number(body.minExpectedReturnPct) : 0;
  const limitFillWindow = body.limitFillWindow != null ? Math.max(1, Math.min(10, Math.trunc(Number(body.limitFillWindow)))) : 2;
  const dgp = ['gjr_t', 'stationary_bootstrap', 'block_bootstrap', 'iid_bootstrap', 'regime_conditioned', 'jump_diffusion', 'gbm'].includes(body.dgp)
    ? body.dgp : 'gjr_t';

  const brokerageMode = ['zero', 'flat20', 'custom_bps'].includes(body.brokerageMode) ? body.brokerageMode : 'zero';
  const costConfig = {
    brokerageMode,
    brokerageBps: finite(Number(body.brokerageBps)) ? Number(body.brokerageBps) : 0,
    tariff: finite(Number(body.dpCharge)) && Number(body.dpCharge) >= 0
      ? { defaultDpSellCharge: Number(body.dpCharge) }
      : undefined,
  };

  const rawBars = stockHist?.bars || [];
  const validCheck = completedHistory(stockHist, symbol, now);
  const cleanBars = validCheck.bars || [];
  if (validCheck.quality?.status === 'unavailable' || cleanBars.length < 210) {
    return {
      status: 'INSUFFICIENT_HISTORY',
      symbol,
      reason: `Verified daily history insufficient (${cleanBars.length} valid sessions of ${rawBars.length}; need >= 210 completed NSE sessions).`,
      provenance: {
        symbol,
        exchange: validCheck.quality?.exchange || 'NSE',
        source: stockHist?.source || 'Public research',
        barsCount: cleanBars.length,
        qualityStatus: validCheck.quality?.status || 'unavailable',
        retrievedAt: new Date(now).toISOString(),
      },
    };
  }

  const adj = Basis.adjusted(cleanBars);
  const fullBars = adj.bars;
  const bars = isEdgeRuntime && fullBars.length > 520 ? fullBars.slice(-520) : fullBars;
  const rawBenchBars = benchHist?.bars?.length ? Basis.adjusted(completedHistory(benchHist, 'NIFTY', now).bars).bars : [];
  const benchBars = isEdgeRuntime && rawBenchBars.length > 520 ? rawBenchBars.slice(-520) : rawBenchBars;

  let entryRange = null;
  if (body.entryMin != null && body.entryMax != null && finite(Number(body.entryMin)) && finite(Number(body.entryMax))) {
    const eMin = Number(body.entryMin), eMax = Number(body.entryMax);
    if (eMin > 0 && eMax >= eMin) entryRange = { min: eMin, max: eMax };
  }

  const logRets = [];
  for (let i = 1; i < bars.length; i++) {
    if (bars[i].c > 0 && bars[i - 1].c > 0) logRets.push(Math.log(bars[i].c / bars[i - 1].c));
  }
  const qqPoints = buildQQPoints(logRets);

  let payload;
  if (mode === 'evaluate') {
    const entry = body.entry != null && body.entry !== '' ? Number(body.entry) : cleanBars.at(-1).c;
    const stop = Number(body.stop);
    const target = Number(body.target);
    if (!(finite(entry) && finite(stop) && finite(target) && stop > 0 && stop < entry && entry < target)) {
      throw Object.assign(new Error('Evaluation Mode requires valid numeric levels satisfying 0 < Stop < Entry < Target.'), { status: 400 });
    }
    const rawEval = Opt.evaluateTradeSetup(bars, benchBars, {
      capital, maxMonetaryLoss, maxPctLoss, entry, entryRange, stop, target, horizon,
      slippageBps, maxAdvPct, existingExposure, maxConcentrationPct,
      maxAcceptableDrawdownPct, minExpectedReturnPct, limitFillWindow,
      dgp, mcPaths: isEdgeRuntime ? 160 : 600, outerBootstrapReplicates: isEdgeRuntime ? 0 : 10,
      skipBenchmarkMc: isEdgeRuntime, fastMode: isEdgeRuntime, costConfig,
    });
    payload = compactEvaluationPayload(rawEval, bars, { qqPoints });
  } else {
    const rawOpt = Opt.optimizeTradeSetups(bars, benchBars, {
      capital, maxMonetaryLoss, maxPctLoss, horizon, entryRange,
      slippageBps, maxAdvPct, existingExposure, maxConcentrationPct,
      maxAcceptableDrawdownPct, minExpectedReturnPct, limitFillWindow, costConfig,
      mcPaths: isEdgeRuntime ? 140 : 500, outerBootstrapReplicates: isEdgeRuntime ? 0 : 10,
      skipBenchmarkMc: isEdgeRuntime, fastMode: isEdgeRuntime,
    });
    payload = rawOpt.status !== 'OK'
      ? rawOpt
      : { ...rawOpt, primaryRecommendation: compactEvaluationPayload(rawOpt.primaryRecommendation, bars, { qqPoints }) };
  }

  let walkForwardValidation = null;
  if (body.includeWalkForward === true) {
    const [volOos, probCal] = [
      Val.validateVolatilityOOS(cleanBars, { horizon, step: 15 }),
      Val.validateProbabilityCalibration(cleanBars, benchBars, { horizon }),
    ];
    walkForwardValidation = {
      status: probCal?.status || volOos?.status,
      volatilityOos: volOos,
      probabilityCalibration: probCal,
    };
  }

  return {
    status: payload?.status || 'OK',
    symbol,
    mode,
    provenance: {
      symbol,
      exchange: MarketData.exchangeFor ? MarketData.exchangeFor(symbol) : 'NSE',
      provider: stockHist?.source || 'Yahoo Finance / Public Research',
      dataClassification: 'DELAYED_EOD_PUBLIC_RESEARCH',
      returnBasis: adj.basis,
      corporateActionStatus: adj.basis === 'Complete provider adjusted-close returns'
        ? 'OHLC scaled by verified Adjusted Close ratio'
        : 'Raw unadjusted Close basis (split history unavailable)',
      barsCount: bars.length,
      firstDate: ISO_DAY(bars[0].t),
      lastDate: ISO_DAY(bars.at(-1).t),
      lastRawClose: cleanBars.at(-1).c,
      lastResearchClose: bars.at(-1).c,
      benchmarkUsed: benchBars.length ? 'NIFTY' : 'UNAVAILABLE',
      tariffVersion: Cost.NSE_DELIVERY_TARIFF.version,
      retrievedAt: new Date(now).toISOString(),
    },
    result: payload,
    walkForwardValidation,
  };
}

module.exports = {
  buildNetHistogram,
  buildQQPoints,
  compactEvaluationPayload,
  computeOracleFromHistories,
};
