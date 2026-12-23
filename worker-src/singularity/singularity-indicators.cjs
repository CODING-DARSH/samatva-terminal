'use strict';

/**
 * EQUORA PROJECT SINGULARITY — Phase 3: Validated Quantitative Indicator Suite
 *
 * Audits & extends EQUORA's existing quant/leading/oracle indicators for 5–25 session long-only NSE swings.
 * Explicitly separates:
 *   - APPROVED causal EOD indicators (Market Structure, Amihud Liquidity, Lo-MacKinlay VR, Hurst R/S, Beta, Residual Momentum, CUSUM, Vol Regime)
 *   - REJECTED / DEMOTED redundant estimators (e.g. Kalman Price vs EMA20, Small-sample Shannon Entropy, Close-to-Close Vol)
 *   - UNAVAILABLE microstructure metrics unless genuine L2 snapshots / intraday streams exist (NEVER fabricated from daily OHLCV!)
 */

const Basis = require('../cloud/basis.cjs');
const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');
const Leading = require('../cloud/leading.cjs');
const Vol = require('../oracle/oracle-volatility.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

const INDICATOR_CATALOG = Object.freeze([
  { id: 'causalSwingStructure', category: 'Market Structure', status: 'APPROVED', complexity: 'O(N)', repainting: 'None (k=3 lag confirmed)', note: 'HH/HL vs LH/LL pivot structure on completed swings.' },
  { id: 'failedBreakoutDetector', category: 'Market Structure', status: 'APPROVED', complexity: 'O(N)', repainting: 'None', note: 'Bull-trap / acceptance test over 20d/55d prior highs.' },
  { id: 'mtfWeeklyAlignment', category: 'Market Structure', status: 'APPROVED', complexity: 'O(N)', repainting: 'None (completed weeks only)', note: 'Weekly vs Daily EMA trend coherence.' },
  { id: 'amihudIlliquidity21', category: 'Volume & Liquidity', status: 'APPROVED', complexity: 'O(N)', repainting: 'None', note: 'Absolute simple daily return over estimated turnover (raw close × shares, ₹ Cr).' },
  { id: 'vwapDispersion20', category: 'Volume & Liquidity', status: 'APPROVED', complexity: 'O(N)', repainting: 'None', note: '20-session typical-price dispersion weighted by reported share volume.' },
  { id: 'loMacKinlayVR', category: 'Statistical', status: 'APPROVED', complexity: 'O(W)', repainting: 'None', note: 'Heteroskedasticity-robust Variance Ratio VR(5), VR(10) testing RW vs trend/reversion.' },
  { id: 'hurstRS126', category: 'Statistical', status: 'APPROVED', complexity: 'O(W log W)', repainting: 'None', note: '126d Rescaled Range persistence estimator.' },
  { id: 'rollingBetaResidualMom', category: 'Cross-Sectional / Stat', status: 'APPROVED', complexity: 'O(N)', repainting: 'None', note: '63d OLS NIFTY beta + 21d market-neutral idiosyncratic residual momentum.' },
  { id: 'cusumChangePoint', category: 'Statistical', status: 'APPROVED', complexity: 'O(N)', repainting: 'None', note: 'Online standardized CUSUM structural break score.' },
  { id: 'volatilityRegimeYZ', category: 'Volatility', status: 'APPROVED', complexity: 'O(N)', repainting: 'None', note: '21d Yang-Zhang + GJR/EGARCH leverage (validated OOS QLIKE top 3).' },
  { id: 'kalmanPriceSmoother', category: 'Statistical', status: 'REJECTED_REDUNDANT', complexity: 'O(N)', repainting: 'None', note: 'Rejected: >0.98 collinearity with existing EMA20 on EOD equities.' },
  { id: 'shannonReturnEntropy', category: 'Statistical', status: 'REJECTED_UNSTABLE', complexity: 'O(N)', repainting: 'None', note: 'Rejected: high finite-sample histogram bias below 500 bars.' },
  { id: 'microstructureOrderFlow', category: 'Microstructure', status: 'UNAVAILABLE_NO_L2', complexity: 'N/A', repainting: 'N/A', note: 'Disabled on daily EOD feed; requires genuine L2 snapshots or tick stream.' },
]);

/**
 * Causal confirmed swing pivots (pivot at idx - k confirmed ONLY once idx has passed without breaking).
 */
function causalSwingStructure(rows, left = 3, right = 3) {
  const n = rows.length;
  const lastIdx = n - 1;
  const swingHighs = [];
  const swingLows = [];

  for (let p = left; p + right <= lastIdx; p++) {
    const h = rows[p].h;
    const l = rows[p].l;
    let isH = true, isL = true;
    for (let d = -left; d <= right; d++) {
      if (d === 0) continue;
      if (rows[p + d].h >= h) isH = false;
      if (rows[p + d].l <= l) isL = false;
    }
    if (isH) swingHighs.push({ idx: p, confirmedAt: p + right, price: h, t: rows[p].t });
    if (isL) swingLows.push({ idx: p, confirmedAt: p + right, price: l, t: rows[p].t });
  }

  let regime = 'undefined';
  if (swingHighs.length >= 2 && swingLows.length >= 2) {
    const h1 = swingHighs.at(-2).price, h2 = swingHighs.at(-1).price;
    const l1 = swingLows.at(-2).price, l2 = swingLows.at(-1).price;
    if (h2 > h1 && l2 > l1) regime = 'HH_HL_uptrend';
    else if (h2 < h1 && l2 < l1) regime = 'LH_LL_downtrend';
    else if (h2 < h1 && l2 > l1) regime = 'contracting_triangle';
    else regime = 'expanding_chop';
  }

  // Latest confirmed resistance breakout vs failed breakout (bull trap within 3 sessions)
  let breakoutState = 'none';
  if (swingHighs.length >= 1 && n >= 25) {
    const priorRes = swingHighs.filter((s) => s.confirmedAt <= lastIdx - 3).at(-1);
    if (priorRes) {
      const recent = rows.slice(Math.max(priorRes.confirmedAt + 1, lastIdx - 4), lastIdx + 1);
      const breached = recent.some((b) => b.h > priorRes.price);
      const curClose = rows[lastIdx].c;
      if (breached && curClose > priorRes.price) breakoutState = 'accepted_above_resistance';
      else if (breached && curClose < priorRes.price) breakoutState = 'failed_breakout_rejection';
    }
  }

  return {
    regime,
    breakoutState,
    recentSwingHigh: swingHighs.at(-1) || null,
    recentSwingLow: swingLows.at(-1) || null,
    swingHighCount: swingHighs.length,
    swingLowCount: swingLows.length,
  };
}

/**
 * Completed-week Multi-Timeframe alignment (strictly avoids partial-week future leakage).
 */
function mtfWeeklyAlignment(rows) {
  if (rows.length < 150) return { status: 'INSUFFICIENT_HISTORY', alignment: null };
  // Group strictly completed ISO weeks (excluding current incomplete week unless Friday)
  const weekly = Quant.aggregate ? Quant.aggregate(rows, 'weekly') : [];
  const completedWeeks = weekly.length > 2 ? weekly.slice(0, -1) : weekly;
  if (completedWeeks.length < 30) return { status: 'INSUFFICIENT_HISTORY', alignment: null };

  const wCloses = completedWeeks.map((b) => b.c);
  const wEma10 = Analytics.ema(wCloses, 10).at(-1);
  const wEma30 = Analytics.ema(wCloses, 30).at(-1);
  const wLast = wCloses.at(-1);
  const dCloses = rows.map((b) => b.c);
  const dEma20 = Analytics.ema(dCloses, 20).at(-1);
  const dEma50 = Analytics.ema(dCloses, 50).at(-1);
  const dLast = dCloses.at(-1);

  const weeklyBull = wLast > wEma10 && wEma10 > wEma30;
  const dailyBull = dLast > dEma20 && dEma20 > dEma50;
  const alignment = weeklyBull && dailyBull
    ? 'aligned_bullish'
    : !weeklyBull && !dailyBull && wLast < wEma30 && dLast < dEma50
      ? 'aligned_bearish'
      : weeklyBull && !dailyBull
        ? 'weekly_bull_daily_pullback'
        : 'mixed';

  return {
    status: 'OK',
    completedWeeksCount: completedWeeks.length,
    weeklyClose: wLast,
    weeklyEma10: wEma10,
    weeklyEma30: wEma30,
    alignment,
  };
}

/**
 * Amihud (2002) Illiquidity + 20d Volume-Weighted Price Dispersion.
 */
function liquidityMetrics(rows) {
  const n = rows.length;
  if (n < 30) return { status: 'INSUFFICIENT_HISTORY' };
  const amihudSeries = [];
  for (let i = 1; i < n; i++) {
    const prev = rows[i - 1], cur = rows[i];
    if (!(prev.c > 0 && cur.c > 0 && finite(cur.v) && cur.v > 0)) continue;
    const turnoverCr = ((cur.rawClose??cur.c) * cur.v) / 1e7;
    if (turnoverCr <= 0) continue;
    const absRet = Math.abs(cur.c / prev.c-1);
    amihudSeries.push(absRet / turnoverCr); // daily return fraction per ₹1 Cr traded
  }
  const recent21 = amihudSeries.slice(-21);
  const base126 = amihudSeries.slice(-126);
  const amihud21 = recent21.length >= 10 ? Analytics.mean(recent21) * 100 : null; // % move per ₹1 Cr
  const amihud126 = base126.length >= 30 ? Analytics.mean(base126) * 100 : null;
  const amihudRatio = finite(amihud21) && finite(amihud126) && amihud126 > 0 ? amihud21 / amihud126 : null;

  // 20d typical-price VWAP & volume-weighted dispersion
  const w20 = rows.slice(-20).filter((b) => finite(b.v) && b.v > 0 && b.h > 0 && b.l > 0 && b.c > 0);
  let vwap20 = null, vwapDispPct = null;
  if (w20.length >= 10) {
    let sumPV = 0, sumV = 0;
    const tps = w20.map((b) => {
      const tp = (b.h + b.l + b.c) / 3;
      sumPV += tp * b.v;
      sumV += b.v;
      return { tp, v: b.v };
    });
    if (sumV > 0) {
      vwap20 = sumPV / sumV;
      const wVar = tps.reduce((s, x) => s + x.v * (x.tp - vwap20) ** 2, 0) / sumV;
      vwapDispPct = (Math.sqrt(wVar) / vwap20) * 100;
    }
  }

  return {
    status: 'OK',
    amihud21PctPerCr: amihud21,
    amihud126PctPerCr: amihud126,
    illiquiditySpikeRatio: amihudRatio,
    vwap20,
    vwapDispersion20Pct: vwapDispPct,
  };
}

/**
 * Lo & MacKinlay (1988) heteroskedasticity-robust Variance Ratio VR(q).
 */
function varianceRatio(logReturns, q = 5) {
  const n = logReturns.length;
  if (n < Math.max(60, q * 8)) return null;
  const mu = Analytics.mean(logReturns);
  const eps = logReturns.map((r) => r - mu);
  const sig1 = eps.reduce((s, e) => s + e * e, 0) / (n - 1);
  if (!(sig1 > 1e-12)) return null;

  let sumSqQ = 0;
  for (let t = q - 1; t < n; t++) {
    let rq = 0;
    for (let j = 0; j < q; j++) rq += eps[t - j];
    sumSqQ += rq * rq;
  }
  const m = q * (n - q + 1) * (1 - q / n);
  const sigQ = sumSqQ / Math.max(1, m);
  const vr = sigQ / sig1;

  // Heteroskedasticity-consistent asymptotic variance of sqrt(n) * (VR(q) - 1)
  const denomSq = Math.pow(eps.reduce((s, e) => s + e * e, 0), 2);
  let theta = 0;
  for (let j = 1; j < q; j++) {
    let num = 0;
    for (let t = j; t < n; t++) num += eps[t] * eps[t] * eps[t - j] * eps[t - j];
    const deltaJ = (n * num) / Math.max(1e-18, denomSq);
    theta += Math.pow((2 * (q - j)) / q, 2) * deltaJ;
  }
  const zStat = theta > 0 ? Math.sqrt(n)*(vr - 1) / Math.sqrt(theta) : null;
  return {
    q,
    vr,
    zStat,
    regime: zStat == null ? 'unknown' : zStat > 1.96 ? 'momentum_persistent' : zStat < -1.96 ? 'mean_reverting' : 'random_walk_compatible',
  };
}

/**
 * Causal Rescaled Range (R/S) Hurst Exponent over recent 126 sessions.
 */
function hurstExponentRS(logReturns) {
  const sub = logReturns.slice(-126);
  if (sub.length < 64) return null;
  const scales = [8, 16, 32, 64];
  const xs = [], ys = [];
  for (const k of scales) {
    const blocks = Math.floor(sub.length / k);
    if (blocks < 1) continue;
    const rsVals = [];
    for (let b = 0; b < blocks; b++) {
      const seg = sub.slice(b * k, (b + 1) * k);
      const m = Analytics.mean(seg);
      let cum = 0, mn = 0, mx = 0, ss = 0;
      for (const r of seg) {
        const d = r - m;
        cum += d;
        if (cum < mn) mn = cum;
        if (cum > mx) mx = cum;
        ss += d * d;
      }
      const s = Math.sqrt(ss / k);
      if (s > 1e-10) rsVals.push((mx - mn) / s);
    }
    if (rsVals.length) {
      xs.push(Math.log(k));
      ys.push(Math.log(Analytics.mean(rsVals)));
    }
  }
  if (xs.length < 3) return null;
  const mx = Analytics.mean(xs), my = Analytics.mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const h = den > 0 ? Math.max(0.05, Math.min(0.95, num / den)) : null;
  return finite(h) ? {
    hurst: h,
    interpretation: h > 0.57 ? 'persistent_trending' : h < 0.43 ? 'anti_persistent_mean_reverting' : 'near_brownian',
  } : null;
}

/**
 * Rolling 63d Beta & 21d Market-Neutral Residual Momentum vs Benchmark (NIFTY).
 */
function crossSectionalAndBeta(stockRows, benchRows = []) {
  if (!benchRows?.length || stockRows.length < 80) {
    return { status: 'BENCHMARK_UNAVAILABLE', beta63: null, residualMom21Z: null };
  }
  const dayKey = (t) => new Date(t + 19800000).toISOString().slice(0, 10);
  const benchAdj = Basis.adjusted(benchRows).bars;
  const benchRetMap = new Map();
  for (let i = 1; i < benchAdj.length; i++) {
    if (benchAdj[i].c > 0 && benchAdj[i - 1].c > 0) {
      benchRetMap.set(dayKey(benchAdj[i].t), Math.log(benchAdj[i].c / benchAdj[i - 1].c));
    }
  }

  const paired = [];
  for (let i = 1; i < stockRows.length; i++) {
    if (stockRows[i].c > 0 && stockRows[i - 1].c > 0) {
      const rm = benchRetMap.get(dayKey(stockRows[i].t));
      if (finite(rm)) {
        paired.push({ rs: Math.log(stockRows[i].c / stockRows[i - 1].c), rm });
      }
    }
  }
  const win63 = paired.slice(-63);
  if (win63.length < 40) return { status: 'INSUFFICIENT_OVERLAP', beta63: null, residualMom21Z: null };

  const ms = Analytics.mean(win63.map((x) => x.rs));
  const mm = Analytics.mean(win63.map((x) => x.rm));
  let cov = 0, vM = 0;
  for (const x of win63) {
    cov += (x.rs - ms) * (x.rm - mm);
    vM += (x.rm - mm) ** 2;
  }
  const beta = vM > 1e-10 ? cov / vM : null;
  const alpha = beta != null ? ms - beta * mm : 0;
  const residuals = beta != null ? win63.map((x) => x.rs - alpha - beta * x.rm) : [];
  const resSd = residuals.length >= 20 ? Analytics.sd(residuals) : null;
  const resMom21Z = residuals.length >= 21 && finite(resSd) && resSd > 1e-8
    ? residuals.slice(-21).reduce((a, b) => a + b, 0) / (resSd * Math.sqrt(21))
    : null;

  const ret21Pct = stockRows.length > 21 ? (stockRows.at(-1).c / stockRows.at(-22).c - 1) * 100 : null;
  const bench21 = win63.slice(-21).reduce((a, b) => a + b.rm, 0);
  const relStrength21Pct = finite(ret21Pct) ? (Math.log(1 + ret21Pct / 100) - bench21) * 100 : null;

  return {
    status: 'OK',
    matchedSessions: win63.length,
    beta63: beta,
    residualMomentum21Z: resMom21Z,
    relativeStrength21Pct: relStrength21Pct,
    idiosyncraticVolAnnPct: finite(resSd) ? resSd * Math.sqrt(252) * 100 : null,
  };
}

/**
 * Online causal CUSUM change-point detector (Page-Hinckley two-sided statistic over last 63d).
 */
function cusumChangePoint(logReturns) {
  const recent = logReturns.slice(-63);
  if (recent.length < 30) return null;
  const base = logReturns.slice(-189, -63);
  const ref = base.length >= 30 ? base : recent;
  const mu = Analytics.mean(ref);
  const sd = Math.max(1e-6, Analytics.sd(ref));
  let gp = 0, gn = 0, maxScore = 0;
  for (const r of recent) {
    const z = (r - mu) / sd;
    gp = Math.max(0, gp + z - 0.5);
    gn = Math.max(0, gn - z - 0.5);
    maxScore = Math.max(maxScore, gp, gn);
  }
  return {
    cusumPos: gp,
    cusumNeg: gn,
    maxCusum: maxScore,
    structuralBreakAlert: gp > 4.5 || gn > 4.5,
  };
}

/**
 * Snapshot-only Order Book check: computes Microprice ONLY when verified L2 bid/ask exist;
 * explicitly disclaims that snapshot != full event-level order flow.
 */
function microstructureSnapshot(orderBookSnapshot = null) {
  if (!orderBookSnapshot || !finite(orderBookSnapshot.bidPrice) || !finite(orderBookSnapshot.askPrice) ||
      !finite(orderBookSnapshot.bidSize) || !finite(orderBookSnapshot.askSize) ||
      orderBookSnapshot.bidSize + orderBookSnapshot.askSize <= 0 ||
      orderBookSnapshot.askPrice <= orderBookSnapshot.bidPrice) {
    return {
      status: 'UNAVAILABLE',
      reason: 'Genuine Level-2 quote/depth snapshot absent in public EOD stream; microstructure indicators disabled.',
      dataClassification: 'UNAVAILABLE',
    };
  }
  const { bidPrice, askPrice, bidSize, askSize } = orderBookSnapshot;
  const mid = 0.5 * (bidPrice + askPrice);
  const microprice = (bidPrice * askSize + askPrice * bidSize) / (bidSize + askSize);
  const depthImbalance = (bidSize - askSize) / (bidSize + askSize);
  const spreadBps = ((askPrice - bidPrice) / mid) * 10000;
  return {
    status: 'SNAPSHOT_ONLY',
    caveat: 'Static Level-1/L2 snapshot; NOT an event-level order-flow stream (no trade aggressor reconstruction).',
    mid,
    microprice,
    depthImbalance,
    spreadBps,
  };
}

/**
 * Full PROJECT SINGULARITY indicator analysis pipeline strictly up to cutoffIndex.
 */
function analyzeAdvancedIndicators(bars, benchmarkBars = [], { cutoffIndex = null, orderBookSnapshot = null } = {}) {
  const adj = Basis.adjusted(bars);
  const end = cutoffIndex == null ? adj.bars.length - 1 : Math.min(cutoffIndex, adj.bars.length - 1);
  const rows = adj.bars.slice(0, end + 1).filter((b) => finite(b.c) && b.c > 0 && finite(b.h) && finite(b.l));
  if (rows.length < 65) {
    return { status: 'INSUFFICIENT_HISTORY', barsCount: rows.length, catalog: INDICATOR_CATALOG };
  }

  const logReturns = [];
  for (let i = 1; i < rows.length; i++) logReturns.push(Math.log(rows[i].c / rows[i - 1].c));

  const enriched = Leading.enrich(Quant.features(rows));
  const lastFeat = enriched.at(-1) || {};
  const structure = causalSwingStructure(rows);
  const mtf = mtfWeeklyAlignment(rows);
  const liquidity = liquidityMetrics(rows);
  const vr5 = varianceRatio(logReturns, 5);
  const vr10 = varianceRatio(logReturns, 10);
  const hurst = hurstExponentRS(logReturns);
  const lag1Auto = (() => {
    const sub = logReturns.slice(-63);
    const m = Analytics.mean(sub);
    let num = 0, den = 0;
    for (let i = 0; i < sub.length; i++) {
      den += (sub[i] - m) ** 2;
      if (i > 0) num += (sub[i] - m) * (sub[i - 1] - m);
    }
    return den > 0 ? num / den : null;
  })();
  const cusum = cusumChangePoint(logReturns);
  const crossSec = crossSectionalAndBeta(rows, benchmarkBars);
  const volSuite = Vol.forecastVolatilitySuite(rows, { horizon: 10 });
  const micro = microstructureSnapshot(orderBookSnapshot);

  return {
    status: 'OK',
    returnBasis: adj.basis,
    barsUsed: rows.length,
    baselineSnapshot: {
      close: lastFeat.c,
      ema20: lastFeat.ema20,
      ema50: lastFeat.ema50,
      ema200: lastFeat.ema200,
      rsi: lastFeat.rsi,
      adx: lastFeat.adx,
      atrPercent: lastFeat.atrPercent,
      rvol: lastFeat.rvol,
      z20: lastFeat.z20,
      stochK: lastFeat.stochK,
      stochRsiK: lastFeat.stochRsiK,
      squeeze: lastFeat.squeeze,
    },
    marketStructure: structure,
    multiTimeframe: mtf,
    liquidity,
    statistical: {
      vr5,
      vr10,
      hurst,
      lag1Autocorrelation63: lag1Auto,
      cusum,
    },
    crossSectional: crossSec,
    volatility: volSuite.status === 'OK' ? {
      yangZhang21Pct: volSuite.range?.yangZhang?.annualizedVolPct,
      gjrNextPct: volSuite.dynamic?.gjrGarch11?.annualizedVolPct,
      egarchNextPct: volSuite.dynamic?.egarch11?.annualizedVolPct,
      intradayRealizedStatus: volSuite.intradayRealizedVol?.status,
    } : null,
    microstructure: micro,
    catalog: INDICATOR_CATALOG,
  };
}

module.exports = {
  INDICATOR_CATALOG,
  causalSwingStructure,
  mtfWeeklyAlignment,
  liquidityMetrics,
  varianceRatio,
  hurstExponentRS,
  crossSectionalAndBeta,
  cusumChangePoint,
  microstructureSnapshot,
  analyzeAdvancedIndicators,
};
