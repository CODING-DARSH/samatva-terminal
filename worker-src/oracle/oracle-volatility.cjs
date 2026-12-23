'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 5A: Causal Volatility Estimation & Term-Structure Forecasting
 *
 * Implements range-based and dynamic conditional heteroskedasticity estimators strictly causally:
 *   - Close-to-Close (21d), Parkinson (21d), Garman-Klass (21d), Rogers-Satchell (21d), Yang-Zhang (21d)
 *   - EWMA (lambda = 0.94 & QLIKE-optimized)
 *   - GARCH(1,1), GJR-GARCH(1,1) (leverage effect), EGARCH(1,1)
 *   - Intraday Realized Volatility (explicitly UNAVAILABLE without verified intraday bars)
 *
 * Strictly uses daily close-to-close adjusted returns from Basis.adjusted() for GARCH-family QLIKE fitting
 * and outputs multi-step variance term structures E_t[sigma^2_{t+k}] for k = 1..H.
 */

const Basis = require('../cloud/basis.cjs');
const Analytics = require('../cloud/analytics.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const ANN_SQRT = Math.sqrt(252) * 100;

function extractCausalSeries(bars, cutoffIndex = null) {
  const adj = Basis.adjusted(bars);
  const limit = cutoffIndex == null ? adj.bars.length - 1 : Math.min(cutoffIndex, adj.bars.length - 1);
  const rows = adj.bars.slice(0, limit + 1).filter((b) => finite(b.c) && b.c > 0);
  const logReturns = [];
  for (let i = 1; i < rows.length; i++) {
    logReturns.push(Math.log(rows[i].c / rows[i - 1].c));
  }
  return { rows, logReturns, returnBasis: adj.basis };
}

function rangeEstimators(rows, window = 21) {
  const n = rows.length;
  if (n <= window) return null;
  const slice = rows.slice(n - window);
  const ccRets = [];
  let sumPark = 0, sumGK = 0, sumRS = 0, validOHLC = 0;
  const yzO = [], yzC = [], yzRS = [];

  for (let i = n - window; i < n; i++) {
    const b = rows[i];
    const p = rows[i - 1];
    if (p && p.c > 0 && b.c > 0) ccRets.push(Math.log(b.c / p.c));
    if (b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0) {
      const hl = Math.log(b.h / b.l);
      const co = Math.log(b.c / b.o);
      const rsTerm = Math.log(b.h / b.c) * Math.log(b.h / b.o) + Math.log(b.l / b.c) * Math.log(b.l / b.o);
      sumPark += (hl * hl) / (4 * Math.LN2);
      sumGK += 0.5 * hl * hl - (2 * Math.LN2 - 1) * co * co;
      sumRS += rsTerm;
      validOHLC++;
      if (p && p.c > 0) {
        yzO.push(Math.log(b.o / p.c));
        yzC.push(co);
        yzRS.push(rsTerm);
      }
    }
  }

  const ccVar = ccRets.length >= 10
    ? ccRets.reduce((s, v) => s + (v - Analytics.mean(ccRets)) ** 2, 0) / (ccRets.length - 1)
    : null;
  const parkVar = validOHLC >= 10 ? Math.max(0, sumPark / validOHLC) : null;
  const gkVar = validOHLC >= 10 ? Math.max(0, sumGK / validOHLC) : null;
  const rsVar = validOHLC >= 10 ? Math.max(0, sumRS / validOHLC) : null;

  let yzVar = null;
  if (yzO.length >= 10) {
    const k = 0.34 / (1.34 + (yzO.length + 1) / (yzO.length - 1));
    const mO = Analytics.mean(yzO);
    const mC = Analytics.mean(yzC);
    const vO = yzO.reduce((s, v) => s + (v - mO) ** 2, 0) / (yzO.length - 1);
    const vC = yzC.reduce((s, v) => s + (v - mC) ** 2, 0) / (yzC.length - 1);
    const vRS = Analytics.mean(yzRS);
    yzVar = Math.max(0, vO + k * vC + (1 - k) * vRS);
  }

  const fmt = (v) => (finite(v) ? { dailyVar: v, dailyVol: Math.sqrt(v), annualizedVolPct: Math.sqrt(v) * ANN_SQRT } : null);
  return {
    window,
    closeToClose: fmt(ccVar),
    parkinson: fmt(parkVar),
    garmanKlass: fmt(gkVar),
    rogersSatchell: fmt(rsVar),
    yangZhang: fmt(yzVar),
  };
}

function ewmaSeries(rets, lambda = 0.94) {
  const n = rets.length;
  if (n < 20) return null;
  const meanR = Analytics.mean(rets);
  const initLen = Math.min(21, n);
  let h = Math.max(1e-8, rets.slice(0, initLen).reduce((s, r) => s + (r - meanR) ** 2, 0) / initLen);
  let qlikeSum = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const e2 = (rets[i] - meanR) ** 2;
    if (i >= 20) {
      qlikeSum += Math.log(h) + e2 / h;
      count++;
    }
    h = Math.max(1e-9, lambda * h + (1 - lambda) * e2);
  }
  return {
    lambda,
    nextDailyVar: h,
    nextDailyVol: Math.sqrt(h),
    annualizedVolPct: Math.sqrt(h) * ANN_SQRT,
    qlike: count ? qlikeSum / count : null,
  };
}

/**
 * Nelder-Mead / coordinate optimizer for QLIKE minimization on compact low-D parameter vectors.
 */
function coordinatePolish(objFn, init, bounds, stepsizes, passes = 4) {
  let x = init.slice();
  let best = objFn(x);
  for (let p = 0; p < passes; p++) {
    const scale = Math.pow(0.45, p);
    for (let d = 0; d < x.length; d++) {
      const step = stepsizes[d] * scale;
      for (const dir of [-1, 1, -0.5, 0.5]) {
        const cand = x.slice();
        cand[d] = Math.max(bounds[d][0], Math.min(bounds[d][1], x[d] + dir * step));
        const val = objFn(cand);
        if (finite(val) && val < best) {
          best = val;
          x = cand;
        }
      }
    }
  }
  return { params: x, qlike: best };
}

function fitGarch11(rets, horizon = 10, { maxRounds = 5 } = {}) {
  if (rets.length < 60) return null;
  const meanR = Analytics.mean(rets);
  const eps = rets.map((r) => r - meanR);
  const var0 = Math.max(1e-8, eps.reduce((s, e) => s + e * e, 0) / (eps.length - 1));

  const evalModel = ([alpha, beta], recordPath = false) => {
    if (alpha < 0.005 || beta < 0.05 || alpha + beta >= 0.992) return 1e9;
    const omega = var0 * (1 - alpha - beta);
    let h = var0;
    let qlike = 0;
    const hs = recordPath ? new Array(eps.length) : null;
    for (let i = 0; i < eps.length; i++) {
      if (recordPath) hs[i] = h;
      const e2 = eps[i] * eps[i];
      if (i >= 15) qlike += Math.log(h) + e2 / h;
      h = Math.max(1e-9, omega + alpha * e2 + beta * h);
    }
    return recordPath ? { qlike: qlike / (eps.length - 15), omega, alpha, beta, nextH: h, hs, eps } : qlike / (eps.length - 15);
  };

  let bestInit = [0.07, 0.88];
  let bestVal = evalModel(bestInit);
  for (const a of [0.03, 0.06, 0.10, 0.14]) {
    for (const b of [0.75, 0.84, 0.90, 0.94]) {
      const v = evalModel([a, b]);
      if (v < bestVal) { bestVal = v; bestInit = [a, b]; }
    }
  }

  const polished = coordinatePolish(evalModel, bestInit, [[0.005, 0.35], [0.1, 0.96]], [0.03, 0.04], maxRounds);
  const res = evalModel(polished.params, true);
  const pers = res.alpha + res.beta;
  const uncond = res.omega / (1 - pers);
  const termVars = [];
  for (let k = 1; k <= horizon; k++) {
    termVars.push(uncond + Math.pow(pers, k - 1) * (res.nextH - uncond));
  }
  const cumMeanVar = Analytics.mean(termVars);

  return {
    model: 'garch_11',
    omega: res.omega,
    alpha: res.alpha,
    beta: res.beta,
    persistence: pers,
    unconditionalVolPct: Math.sqrt(uncond) * ANN_SQRT,
    nextDailyVar: res.nextH,
    nextDailyVol: Math.sqrt(res.nextH),
    annualizedVolPct: Math.sqrt(res.nextH) * ANN_SQRT,
    horizonMeanDailyVol: Math.sqrt(cumMeanVar),
    horizonAnnualizedVolPct: Math.sqrt(cumMeanVar) * ANN_SQRT,
    termDailyVars: termVars,
    qlike: res.qlike,
    series: res.hs,
    residuals: res.eps,
  };
}

function fitGjrGarch11(rets, horizon = 10, { maxRounds = 5 } = {}) {
  if (rets.length < 60) return null;
  const meanR = Analytics.mean(rets);
  const eps = rets.map((r) => r - meanR);
  const var0 = Math.max(1e-8, eps.reduce((s, e) => s + e * e, 0) / (eps.length - 1));
  const negProb = eps.filter((e) => e < 0).length / eps.length;

  const evalModel = ([alpha, gamma, beta], recordPath = false) => {
    const pers = alpha + negProb * gamma + beta;
    if (alpha < 0.002 || gamma < -0.02 || beta < 0.05 || alpha + gamma < 0.002 || pers >= 0.992) return 1e9;
    const omega = var0 * (1 - pers);
    let h = var0;
    let qlike = 0;
    const hs = recordPath ? new Array(eps.length) : null;
    for (let i = 0; i < eps.length; i++) {
      if (recordPath) hs[i] = h;
      const e = eps[i];
      const e2 = e * e;
      if (i >= 15) qlike += Math.log(h) + e2 / h;
      const effAlpha = alpha + (e < 0 ? gamma : 0);
      h = Math.max(1e-9, omega + effAlpha * e2 + beta * h);
    }
    return recordPath ? { qlike: qlike / (eps.length - 15), omega, alpha, gamma, beta, pers, nextH: h, hs, eps } : qlike / (eps.length - 15);
  };

  let bestInit = [0.04, 0.08, 0.86];
  let bestVal = evalModel(bestInit);
  for (const a of [0.02, 0.05, 0.09]) {
    for (const g of [0.0, 0.06, 0.12]) {
      for (const b of [0.75, 0.84, 0.90]) {
        const v = evalModel([a, g, b]);
        if (v < bestVal) { bestVal = v; bestInit = [a, g, b]; }
      }
    }
  }

  const polished = coordinatePolish(evalModel, bestInit, [[0.002, 0.3], [-0.02, 0.3], [0.1, 0.96]], [0.025, 0.03, 0.035], maxRounds);
  const res = evalModel(polished.params, true);
  const uncond = res.omega / (1 - res.pers);
  const termVars = [];
  for (let k = 1; k <= horizon; k++) {
    termVars.push(uncond + Math.pow(res.pers, k - 1) * (res.nextH - uncond));
  }
  const cumMeanVar = Analytics.mean(termVars);
  const stdResiduals = res.eps.map((e, i) => e / Math.sqrt(res.hs[i]));

  return {
    model: 'gjr_garch_11',
    omega: res.omega,
    alpha: res.alpha,
    gamma: res.gamma,
    beta: res.beta,
    negIndicatorProb: negProb,
    persistence: res.pers,
    hasLeverageEffect: res.gamma > 0.015,
    unconditionalVolPct: Math.sqrt(uncond) * ANN_SQRT,
    nextDailyVar: res.nextH,
    nextDailyVol: Math.sqrt(res.nextH),
    annualizedVolPct: Math.sqrt(res.nextH) * ANN_SQRT,
    horizonMeanDailyVol: Math.sqrt(cumMeanVar),
    horizonAnnualizedVolPct: Math.sqrt(cumMeanVar) * ANN_SQRT,
    termDailyVars: termVars,
    qlike: res.qlike,
    series: res.hs,
    residuals: res.eps,
    standardizedResiduals: stdResiduals,
  };
}

function fitEgarch11(rets, horizon = 10) {
  if (rets.length < 60) return null;
  const meanR = Analytics.mean(rets);
  const eps = rets.map((r) => r - meanR);
  const var0 = Math.max(1e-8, eps.reduce((s, e) => s + e * e, 0) / (eps.length - 1));
  const lnVar0 = Math.log(var0);
  const ez = Math.sqrt(2 / Math.PI);

  const evalModel = ([alpha, gamma, beta], recordPath = false) => {
    if (alpha < 0 || alpha > 0.45 || gamma < -0.35 || gamma > 0.25 || beta < 0.2 || beta >= 0.992) return 1e9;
    const omega = lnVar0 * (1 - beta);
    let lnH = lnVar0;
    let qlike = 0;
    for (let i = 0; i < eps.length; i++) {
      const h = Math.max(1e-9, Math.min(0.25, Math.exp(lnH)));
      const e2 = eps[i] * eps[i];
      if (i >= 15) qlike += Math.log(h) + e2 / h;
      const z = Math.max(-8, Math.min(8, eps[i] / Math.sqrt(h)));
      lnH = omega + alpha * (Math.abs(z) - ez) + gamma * z + beta * lnH;
      lnH = Math.max(-18, Math.min(-1.5, lnH));
    }
    const nextH = Math.exp(lnH);
    return recordPath ? { qlike: qlike / (eps.length - 15), omega, alpha, gamma, beta, nextH, nextLnH: lnH } : qlike / (eps.length - 15);
  };

  let bestInit = [0.14, -0.06, 0.92];
  let bestVal = evalModel(bestInit);
  for (const a of [0.08, 0.15, 0.24]) {
    for (const g of [-0.12, -0.05, 0.0]) {
      for (const b of [0.85, 0.92, 0.96]) {
        const v = evalModel([a, g, b]);
        if (v < bestVal) { bestVal = v; bestInit = [a, g, b]; }
      }
    }
  }

  const polished = coordinatePolish(evalModel, bestInit, [[0.01, 0.4], [-0.3, 0.2], [0.25, 0.985]], [0.04, 0.03, 0.03], 4);
  const res = evalModel(polished.params, true);
  const termVars = [];
  const stepInnovVar = res.alpha * res.alpha * (1 - 2 / Math.PI) + res.gamma * res.gamma;
  for (let k = 1; k <= horizon; k++) {
    const lnHk = lnVar0 + Math.pow(res.beta, k - 1) * (res.nextLnH - lnVar0);
    // Jensen's inequality adjustment for multi-step E[exp(ln h_{t+k})].
    const cumVarLn = k > 1 ? stepInnovVar * (1 - Math.pow(res.beta, 2 * (k - 1))) / Math.max(1e-6, 1 - res.beta * res.beta) : 0;
    termVars.push(Math.exp(lnHk + 0.5 * Math.min(0.5, cumVarLn)));
  }
  const cumMeanVar = Analytics.mean(termVars);

  return {
    model: 'egarch_11',
    omega: res.omega,
    alpha: res.alpha,
    gamma: res.gamma,
    beta: res.beta,
    hasLeverageEffect: res.gamma < -0.015,
    nextDailyVar: res.nextH,
    nextDailyVol: Math.sqrt(res.nextH),
    annualizedVolPct: Math.sqrt(res.nextH) * ANN_SQRT,
    horizonMeanDailyVol: Math.sqrt(cumMeanVar),
    horizonAnnualizedVolPct: Math.sqrt(cumMeanVar) * ANN_SQRT,
    termDailyVars: termVars,
    qlike: res.qlike,
  };
}

/**
 * Computes intraday realized volatility ONLY when verified intraday bars are provided.
 * Never fabricates or substitutes daily bars as intraday realized variance.
 */
function computeIntradayRealizedVol(intradayBars) {
  if (!Array.isArray(intradayBars) || intradayBars.length < 12) {
    return {
      status: 'UNAVAILABLE',
      reason: 'Verified intraday bar series not available in current session payload; intraday realized variance disabled.',
      annualizedVolPct: null,
      dailyVar: null,
    };
  }
  const byDay = new Map();
  for (const b of intradayBars) {
    if (!(finite(b.t) && finite(b.c) && b.c > 0)) continue;
    const key = new Date(b.t + 19800000).toISOString().slice(0, 10);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(b);
  }
  const dayVars = [];
  for (const [, list] of byDay) {
    if (list.length < 5) continue;
    list.sort((a, b) => a.t - b.t);
    let rv = 0;
    for (let i = 1; i < list.length; i++) {
      const r = Math.log(list[i].c / list[i - 1].c);
      rv += r * r;
    }
    dayVars.push(rv);
  }
  if (!dayVars.length) {
    return { status: 'UNAVAILABLE', reason: 'Insufficient intraday bars per session.', annualizedVolPct: null, dailyVar: null };
  }
  const dailyVar = Analytics.mean(dayVars.slice(-21));
  return {
    status: 'OK',
    sessionsUsed: Math.min(21, dayVars.length),
    dailyVar,
    dailyVol: Math.sqrt(dailyVar),
    annualizedVolPct: Math.sqrt(dailyVar) * ANN_SQRT,
  };
}

const _volSuiteCache = new Map();

function forecastVolatilitySuite(bars, { horizon = 10, cutoffIndex = null, intradayBars = null, fastMode = false } = {}) {
  const { rows, logReturns, returnBasis } = extractCausalSeries(bars, cutoffIndex);
  if (logReturns.length < 60) {
    return {
      status: 'INSUFFICIENT_HISTORY',
      reason: `Need at least 61 completed sessions for dynamic volatility estimation (found ${rows.length}).`,
      returnBasis,
    };
  }
  const hasIntra = Array.isArray(intradayBars) && intradayBars.length >= 12;
  const cacheKey = !hasIntra ? `${rows.length}|${rows[0]?.t}|${rows[rows.length - 1]?.t}|${rows[rows.length - 1]?.c}|${horizon}|${fastMode ? 1 : 0}|${returnBasis}` : null;
  if (cacheKey) {
    const hit = _volSuiteCache.get(cacheKey);
    if (hit) { _volSuiteCache.delete(cacheKey); _volSuiteCache.set(cacheKey, hit); return hit; }
  }

  const range = rangeEstimators(rows, 21);
  const ewma94 = ewmaSeries(logReturns, 0.94);

  const fitReturns = fastMode && logReturns.length > 260 ? logReturns.slice(-260) : logReturns;
  let bestLam = 0.94;
  let bestEwma = ewma94;
  const lambdas = fastMode ? [0.86, 0.90, 0.94, 0.97] : [0.84, 0.86, 0.88, 0.90, 0.92, 0.94, 0.96];
  for (const l of lambdas) {
    const cand = ewmaSeries(fitReturns, l);
    if (cand && bestEwma && cand.qlike < bestEwma.qlike) {
      bestEwma = cand;
      bestLam = cand.lambda;
    }
  }

  const mleOpts = fastMode ? { maxRounds: 2 } : undefined;
  const garch = fitGarch11(fitReturns, horizon, mleOpts);
  const gjr = fitGjrGarch11(fitReturns, horizon, mleOpts);
  const egarch = fastMode ? null : fitEgarch11(logReturns, horizon);
  const intradayRV = computeIntradayRealizedVol(intradayBars);

  const rankedDynamic = [
    { name: 'ewma_94', label: 'EWMA (0.94)', ...ewma94, horizonAnnualizedVolPct: ewma94?.annualizedVolPct, horizonMeanDailyVol: ewma94?.nextDailyVol, termDailyVars: Array(horizon).fill(ewma94?.nextDailyVar) },
    { name: 'ewma_opt', label: `EWMA (${bestLam})`, ...bestEwma, horizonAnnualizedVolPct: bestEwma?.annualizedVolPct, horizonMeanDailyVol: bestEwma?.nextDailyVol, termDailyVars: Array(horizon).fill(bestEwma?.nextDailyVar) },
    garch ? { name: 'garch_11', label: 'GARCH(1,1)', ...garch } : null,
    gjr ? { name: 'gjr_garch_11', label: 'GJR-GARCH(1,1)', ...gjr } : null,
    egarch ? { name: 'egarch_11', label: 'EGARCH(1,1)', ...egarch } : null,
  ].filter(Boolean).sort((a, b) => (a.qlike ?? 1e9) - (b.qlike ?? 1e9));

  const primary = gjr || garch || ewma94;
  const volEstimatesPct = [
    range?.yangZhang?.annualizedVolPct,
    ewma94?.annualizedVolPct,
    garch?.annualizedVolPct,
    gjr?.annualizedVolPct,
    egarch?.annualizedVolPct,
  ].filter(finite);
  const dispersionPct = volEstimatesPct.length >= 2 ? Math.max(...volEstimatesPct) - Math.min(...volEstimatesPct) : 0;

  const result = {
    status: 'OK',
    returnBasis,
    sampleCount: logReturns.length,
    horizon,
    range,
    intradayRealizedVol: intradayRV,
    dynamic: {
      ewma94,
      ewmaOptimal: bestEwma,
      garch11: garch,
      gjrGarch11: gjr,
      egarch11: egarch,
    },
    rankedByQlike: rankedDynamic.map((m) => ({
      name: m.name,
      label: m.label,
      annualizedVolPct: m.annualizedVolPct,
      horizonAnnualizedVolPct: m.horizonAnnualizedVolPct,
      qlike: m.qlike,
      persistence: m.persistence ?? null,
    })),
    recommended: {
      model: primary.model || 'gjr_garch_11',
      nextDailyVol: primary.nextDailyVol,
      horizonMeanDailyVol: primary.horizonMeanDailyVol || primary.nextDailyVol,
      annualizedVolPct: primary.annualizedVolPct,
      horizonAnnualizedVolPct: primary.horizonAnnualizedVolPct || primary.annualizedVolPct,
      termDailyVars: primary.termDailyVars || Array(horizon).fill(primary.nextDailyVar),
      crossEstimatorSpreadPct: dispersionPct,
    },
  };
  if (cacheKey) {
    if (_volSuiteCache.size >= 36) _volSuiteCache.delete(_volSuiteCache.keys().next().value);
    _volSuiteCache.set(cacheKey, result);
  }
  return result;
}

module.exports = {
  extractCausalSeries,
  rangeEstimators,
  ewmaSeries,
  fitGarch11,
  fitGjrGarch11,
  fitEgarch11,
  computeIntradayRealizedVol,
  forecastVolatilitySuite,
};
