'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 4: Finite-Horizon First-Passage & Competing-Risk Engine
 *
 * Strictly separates terminal probability P(S_H >= U) from path-dependent barrier probabilities:
 *   pTargetFirst + pStopFirst + pTimeExit = 1
 *
 * Implements three complementary estimators:
 *   1. Continuous-time drifted Brownian motion double-barrier eigenfunction benchmark
 *   2. Empirical historical OHLC path evaluator with Open-gap priority & ambiguity bounds [min, max]
 *   3. Discrete-time Open-gap + intraday Brownian bridge Monte Carlo competing-risk simulator
 *
 * Also handles limit-entry / entry-zone order fill conditioning: P(fill) and conditional EV | fill.
 */

const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Continuous-time finite-horizon double-barrier first-passage benchmark under drifted GBM.
 * Note: Assumes continuous Gaussian paths without overnight gaps; labeled as a theoretical benchmark.
 *
 * @param {object} params
 * @param {number} params.entry
 * @param {number} params.stop
 * @param {number} params.target
 * @param {number} params.horizon - Trading sessions H >= 1
 * @param {number} params.dailyDrift - Daily arithmetic drift mu (or log drift if isLogDrift=true)
 * @param {number} params.dailyVol - Daily volatility sigma > 0
 * @param {boolean} [params.isLogDrift=false]
 * @param {number} [params.terms=300]
 */
function analyticalDoubleBarrier({
  entry,
  stop,
  target,
  horizon,
  dailyDrift = 0,
  dailyVol,
  isLogDrift = false,
  terms = 300,
}) {
  if (!(finite(entry) && finite(stop) && finite(target) && stop > 0 && stop < entry && entry < target)) {
    throw Object.assign(new Error('analyticalDoubleBarrier requires 0 < stop < entry < target.'), { status: 400 });
  }
  if (!(Number.isInteger(horizon) && horizon >= 1)) {
    throw Object.assign(new Error('horizon must be an integer >= 1.'), { status: 400 });
  }
  if (!(finite(dailyVol) && dailyVol > 0)) {
    throw Object.assign(new Error('dailyVol must be > 0.'), { status: 400 });
  }

  const s2 = dailyVol * dailyVol;
  const m = isLogDrift ? dailyDrift : (dailyDrift - 0.5 * s2);
  const a = Math.log(target / entry);   // > 0
  const b = Math.log(stop / entry);     // < 0
  const L = a - b;                      // = ln(target / stop) > 0
  const x0 = -b;                        // = ln(entry / stop) in (0, L)
  const T = horizon;

  let pTargetRaw = 0;
  let pStopRaw = 0;
  let intTFu = 0;
  let intTFd = 0;

  const prefU = (Math.PI * s2) / (L * L) * Math.exp(Math.max(-40, Math.min(40, (m / s2) * a)));
  const prefD = (Math.PI * s2) / (L * L) * Math.exp(Math.max(-40, Math.min(40, (m / s2) * b)));

  for (let n = 1; n <= terms; n++) {
    const lambda = (m * m) / (2 * s2) + (n * n * Math.PI * Math.PI * s2) / (2 * L * L);
    const expLT = Math.exp(-lambda * T);
    const integral1 = (1 - expLT) / lambda;
    const integralT = (1 - (1 + lambda * T) * expLT) / (lambda * lambda);
    const s = Math.sin((n * Math.PI * x0) / L);
    const signU = n % 2 === 1 ? 1 : -1;

    pTargetRaw += prefU * signU * n * s * integral1;
    pStopRaw += prefD * n * s * integral1;
    intTFu += prefU * signU * n * s * integralT;
    intTFd += prefD * n * s * integralT;
  }

  // Numerical safety clamp & exact simplex partition
  let pTargetFirst = Math.max(0, Math.min(1, pTargetRaw));
  let pStopFirst = Math.max(0, Math.min(1, pStopRaw));
  if (pTargetFirst + pStopFirst > 1) {
    const tot = pTargetFirst + pStopFirst;
    pTargetFirst /= tot;
    pStopFirst /= tot;
  }
  const pTimeExit = Math.max(0, 1 - pTargetFirst - pStopFirst);

  const expectedTauTarget = pTargetFirst > 1e-9 ? Math.min(T, Math.max(0, intTFu / pTargetFirst)) : null;
  const expectedTauStop = pStopFirst > 1e-9 ? Math.min(T, Math.max(0, intTFd / pStopFirst)) : null;
  const expectedTauAll = (intTFu + intTFd) + T * pTimeExit;

  // Terminal diffusion probability P(S_T >= target) ignoring barriers for stark contrast
  const zTerm = (a - m * T) / (dailyVol * Math.sqrt(T));
  const erfcApprox = 0.5 * (1 - erf(zTerm / Math.SQRT2));

  return {
    model: 'analytical_continuous_gbm_barrier',
    label: 'Continuous Diffusion Benchmark (no overnight gaps)',
    pTargetFirst,
    pStopFirst,
    pTimeExit,
    pTerminalAboveTarget: erfcApprox,
    expectedHoldingSessions: Math.max(0, Math.min(T, expectedTauAll)),
    expectedTauTarget,
    expectedTauStop,
  };
}

function erf(x) {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-ax * ax);
  return sign * y;
}

/**
 * Evaluates a single historical window under realistic NSE OHLC rules:
 *   1. Open-gap check first (O_k <= D triggers stop at O_k with gap slippage; O_k >= U triggers target at O_k).
 *   2. Intraday L_k <= D and H_k >= U checked when Open stays strictly inside (D, U).
 *   3. Same-candle dual trigger H_k >= U && L_k <= D flagged as AMBIGUOUS unless resolved by intradayResolver;
 *      returns separate conservative (stop-first) and optimistic (target-first) paths.
 */
function getNormRatios(event) {
  if (event._norm && event._normLen === event.windowBars.length) return event._norm;
  const wb = event.windowBars;
  const len = wb.length;
  const inv = 1 / event.entryClose;
  const o = new Float64Array(len), h = new Float64Array(len), l = new Float64Array(len), c = new Float64Array(len);
  for (let k = 0; k < len; k++) {
    const b = wb[k];
    o[k] = b.o * inv;
    h[k] = b.h * inv;
    l[k] = b.l * inv;
    c[k] = b.c * inv;
  }
  event._norm = { o, h, l, c };
  event._normLen = len;
  return event._norm;
}

function simulateHistoricalEventPath(event, targetRatio, stopRatio, {
  horizon = null,
  limitEntryRatio = null,
  limitFillWindow = 1,
  intradayResolver = null,
} = {}) {
  const wbLen = event.windowBars.length;
  const H = horizon ? Math.min(horizon, wbLen) : wbLen;
  const { o: nO, h: nH, l: nL, c: nC } = getNormRatios(event);

  let filled = true;
  let fillBarIdx = -1; // -1 means immediate entry at t0 close (gap check starts bar 0)
  let fillPriceRatio = 1;

  if (finite(limitEntryRatio) && limitEntryRatio > 0 && limitEntryRatio < 1) {
    filled = false;
    const maxFillIdx = Math.min(H - 1, Math.max(0, limitFillWindow - 1));
    for (let k = 0; k <= maxFillIdx; k++) {
      const oR = nO[k];
      const lR = nL[k];
      if (oR <= limitEntryRatio) {
        filled = true;
        fillBarIdx = k;
        fillPriceRatio = oR;
        break;
      }
      if (lR <= limitEntryRatio) {
        filled = true;
        fillBarIdx = k;
        fillPriceRatio = limitEntryRatio;
        break;
      }
    }
  } else if (finite(limitEntryRatio) && limitEntryRatio > 1) {
    // Buy-stop breakout entry inside window
    filled = false;
    const maxFillIdx = Math.min(H - 1, Math.max(0, limitFillWindow - 1));
    for (let k = 0; k <= maxFillIdx; k++) {
      const oR = nO[k];
      const hR = nH[k];
      if (oR >= limitEntryRatio) {
        filled = true;
        fillBarIdx = k;
        fillPriceRatio = oR;
        break;
      }
      if (hR >= limitEntryRatio) {
        filled = true;
        fillBarIdx = k;
        fillPriceRatio = limitEntryRatio;
        break;
      }
    }
  }

  if (!filled) {
    return {
      i: event.i,
      t: event.t,
      filled: false,
      ambiguous: false,
      conservative: { outcome: 'UNFILLED', tau: 0, returnPct: 0, exitRatio: null, gapThroughStop: false, gapSlipPct: 0 },
      optimistic: { outcome: 'UNFILLED', tau: 0, returnPct: 0, exitRatio: null, gapThroughStop: false, gapSlipPct: 0 },
    };
  }

  // Absolute barrier levels in refClose units relative to actual fillPriceRatio
  const absTarget = fillPriceRatio * targetRatio;
  const absStop = fillPriceRatio * stopRatio;

  const startBar = fillBarIdx === -1 ? 0 : fillBarIdx;
  let ambiguous = false;
  let conservative = null;
  let optimistic = null;

  for (let k = startBar; k < H; k++) {
    const oR = nO[k];
    const hR = nH[k];
    const lR = nL[k];
    const cR = nC[k];
    const tau = k + 1 - (fillBarIdx === -1 ? 0 : fillBarIdx);

    // If filled intraday on fillBarIdx (not at open gap), only post-fill adverse exit on same day is conservatively Stop
    const sameFillDayIntraday = k === fillBarIdx && oR > limitEntryRatio && limitEntryRatio < 1;

    if (!sameFillDayIntraday) {
      // 1. Open-gap check first
      if (oR <= absStop) {
        const retPct = (oR / fillPriceRatio - 1) * 100;
        const gapSlipPct = Math.max(0, (absStop - oR) / fillPriceRatio * 100);
        const res = { outcome: 'STOP_FIRST', tau, returnPct: retPct, exitRatio: oR / fillPriceRatio, gapThroughStop: oR < absStop, gapSlipPct };
        conservative = res;
        optimistic = res;
        break;
      }
      if (oR >= absTarget) {
        const retPct = (oR / fillPriceRatio - 1) * 100;
        const res = { outcome: 'TARGET_FIRST', tau, returnPct: retPct, exitRatio: oR / fillPriceRatio, gapThroughStop: false, gapSlipPct: 0 };
        conservative = res;
        optimistic = res;
        break;
      }
    }

    // 2. Intraday Low/High check
    const hitStop = lR <= absStop;
    const hitTarget = !sameFillDayIntraday && hR >= absTarget;

    if (hitStop && hitTarget) {
      const resolved = typeof intradayResolver === 'function' ? intradayResolver(event, k, absTarget, absStop) : null;
      if (resolved === 'TARGET_FIRST' || resolved === 'STOP_FIRST') {
        const isT = resolved === 'TARGET_FIRST';
        const exitR = isT ? targetRatio : stopRatio;
        const res = {
          outcome: resolved,
          tau,
          returnPct: (exitR - 1) * 100,
          exitRatio: exitR,
          gapThroughStop: false,
          gapSlipPct: 0,
        };
        conservative = res;
        optimistic = res;
      } else {
        ambiguous = true;
        conservative = { outcome: 'STOP_FIRST', tau, returnPct: (stopRatio - 1) * 100, exitRatio: stopRatio, gapThroughStop: false, gapSlipPct: 0 };
        optimistic = { outcome: 'TARGET_FIRST', tau, returnPct: (targetRatio - 1) * 100, exitRatio: targetRatio, gapThroughStop: false, gapSlipPct: 0 };
      }
      break;
    }

    if (hitStop) {
      const res = { outcome: 'STOP_FIRST', tau, returnPct: (stopRatio - 1) * 100, exitRatio: stopRatio, gapThroughStop: false, gapSlipPct: 0 };
      conservative = res;
      optimistic = res;
      break;
    }

    if (hitTarget) {
      const res = { outcome: 'TARGET_FIRST', tau, returnPct: (targetRatio - 1) * 100, exitRatio: targetRatio, gapThroughStop: false, gapSlipPct: 0 };
      conservative = res;
      optimistic = res;
      break;
    }

    if (k === H - 1) {
      const exitR = cR / fillPriceRatio;
      const res = { outcome: 'TIME_EXIT', tau: H - (fillBarIdx === -1 ? 0 : fillBarIdx), returnPct: (exitR - 1) * 100, exitRatio: exitR, gapThroughStop: false, gapSlipPct: 0 };
      conservative = res;
      optimistic = res;
    }
  }

  return {
    i: event.i,
    t: event.t,
    filled: true,
    ambiguous,
    fillPriceRatio,
    conservative,
    optimistic,
  };
}

/**
 * Aggregates empirical historical barrier evaluation across matched events.
 */
function evaluateHistoricalFirstPassage(events, {
  entry,
  stop,
  target,
  horizon,
  limitEntry = null,
  limitFillWindow = 1,
  intradayResolver = null,
  includeCI = true,
} = {}) {
  if (!(finite(entry) && finite(stop) && finite(target) && stop > 0 && stop < entry && entry < target)) {
    throw Object.assign(new Error('evaluateHistoricalFirstPassage requires 0 < stop < entry < target.'), { status: 400 });
  }
  const targetRatio = target / entry;
  const stopRatio = stop / entry;
  const limitEntryRatio = finite(limitEntry) && limitEntry > 0 && Math.abs(limitEntry - entry) > 1e-6
    ? limitEntry / entry
    : null;

  if (!events || !events.length) {
    return {
      status: 'INSUFFICIENT_SAMPLE',
      nTotal: 0,
      nFilled: 0,
      nonOverlapN: 0,
      ambiguousCount: 0,
      ambiguityRate: null,
      pFill: null,
      conservative: null,
      optimistic: null,
      bounds: null,
    };
  }

  const paths = events.map((ev) => simulateHistoricalEventPath(ev, targetRatio, stopRatio, {
    horizon,
    limitEntryRatio,
    limitFillWindow,
    intradayResolver,
  }));

  const filledPaths = paths.filter((p) => p.filled);
  const nTotal = paths.length;
  const nFilled = filledPaths.length;
  const pFill = nFilled / nTotal;

  // Non-overlapping subsample among filled paths for honest Wilson CIs
  const nonOverlapFilled = [];
  let nextIdx = -Infinity;
  for (const p of filledPaths) {
    if (p.i >= nextIdx) {
      nonOverlapFilled.push(p);
      nextIdx = p.i + horizon;
    }
  }

  const aggregateBranch = (key) => {
    if (!nFilled) return null;
    const outcomes = filledPaths.map((p) => p[key]);
    const nonOvOutcomes = nonOverlapFilled.map((p) => p[key]);
    const tHits = outcomes.filter((o) => o.outcome === 'TARGET_FIRST');
    const sHits = outcomes.filter((o) => o.outcome === 'STOP_FIRST');
    const timeHits = outcomes.filter((o) => o.outcome === 'TIME_EXIT');
    const gapStops = sHits.filter((o) => o.gapThroughStop);

    const nonOvTarget = nonOvOutcomes.filter((o) => o.outcome === 'TARGET_FIRST').length;
    const nonOvStop = nonOvOutcomes.filter((o) => o.outcome === 'STOP_FIRST').length;
    const rets = outcomes.map((o) => o.returnPct);

    return {
      pTargetFirst: tHits.length / nFilled,
      pStopFirst: sHits.length / nFilled,
      pTimeExit: timeHits.length / nFilled,
      pTargetFirstNonOverlap: nonOvOutcomes.length ? nonOvTarget / nonOvOutcomes.length : null,
      pTargetCI: nonOvOutcomes.length ? Quant.wilson(nonOvTarget, nonOvOutcomes.length) : null,
      pStopCI: nonOvOutcomes.length ? Quant.wilson(nonOvStop, nonOvOutcomes.length) : null,
      meanReturnGivenFillPct: Analytics.mean(rets),
      meanReturnCI: includeCI && rets.length >= 10 ? Quant.blockCI(rets, 140) : null,
      unconditionalExpectedReturnPct: pFill * Analytics.mean(rets),
      expectedHoldingSessions: Analytics.mean(outcomes.map((o) => o.tau)),
      expectedTauTarget: tHits.length ? Analytics.mean(tHits.map((o) => o.tau)) : null,
      expectedTauStop: sHits.length ? Analytics.mean(sHits.map((o) => o.tau)) : null,
      meanTargetReturnPct: tHits.length ? Analytics.mean(tHits.map((o) => o.returnPct)) : null,
      meanStopReturnPct: sHits.length ? Analytics.mean(sHits.map((o) => o.returnPct)) : null,
      meanTimeExitReturnPct: timeHits.length ? Analytics.mean(timeHits.map((o) => o.returnPct)) : null,
      stopGapFrequencyPct: sHits.length ? (gapStops.length / sHits.length) * 100 : 0,
      meanGapSlipPct: gapStops.length ? Analytics.mean(gapStops.map((o) => o.gapSlipPct)) : 0,
      worstStopReturnPct: sHits.length ? Math.min(...sHits.map((o) => o.returnPct)) : null,
    };
  };

  const conservative = aggregateBranch('conservative');
  const optimistic = aggregateBranch('optimistic');
  const ambiguousCount = filledPaths.filter((p) => p.ambiguous).length;

  // Cumulative incidence & survival curve across days 1..H (conservative convention)
  const dailyCurve = [];
  if (nFilled > 0) {
    let cumT = 0, cumS = 0;
    for (let day = 1; day <= horizon; day++) {
      cumT += filledPaths.filter((p) => p.conservative.outcome === 'TARGET_FIRST' && p.conservative.tau === day).length;
      cumS += filledPaths.filter((p) => p.conservative.outcome === 'STOP_FIRST' && p.conservative.tau === day).length;
      dailyCurve.push({
        day,
        cumPTarget: cumT / nFilled,
        cumPStop: cumS / nFilled,
        survival: Math.max(0, 1 - (cumT + cumS) / nFilled),
      });
    }
  }

  return {
    status: nFilled < 15 || nonOverlapFilled.length < 8 ? 'INSUFFICIENT_SAMPLE' : nonOverlapFilled.length < 20 ? 'SMALL_SAMPLE' : 'OK',
    nTotal,
    nFilled,
    nonOverlapN: nonOverlapFilled.length,
    ambiguousCount,
    ambiguityRate: nFilled ? ambiguousCount / nFilled : null,
    pFill,
    conservative,
    optimistic,
    bounds: conservative && optimistic ? {
      pTargetMin: conservative.pTargetFirst,
      pTargetMax: optimistic.pTargetFirst,
      pStopMin: optimistic.pStopFirst,
      pStopMax: conservative.pStopFirst,
      meanReturnMinPct: conservative.meanReturnGivenFillPct,
      meanReturnMaxPct: optimistic.meanReturnGivenFillPct,
    } : null,
    dailyCurve,
  };
}

/**
 * Discrete-time Open-Gap + Intraday Brownian Bridge Monte Carlo barrier simulator.
 * Samples empirical (overnightGapLog, intradayCloseLog, intradayVarEst) triples from historical sessions
 * and tests continuous Brownian bridge excursion probability inside each trading day.
 */
function simulateBridgeFirstPassage(bars, {
  entry,
  stop,
  target,
  horizon,
  paths = 4000,
  seed = 161803,
} = {}) {
  if (!(finite(entry) && finite(stop) && finite(target) && stop > 0 && stop < entry && entry < target)) {
    throw Object.assign(new Error('simulateBridgeFirstPassage requires 0 < stop < entry < target.'), { status: 400 });
  }
  const innovations = [];
  for (let i = 1; i < bars.length; i++) {
    const p = bars[i - 1], b = bars[i];
    if (!(p.c > 0 && b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0)) continue;
    const gapLog = Math.log(b.o / p.c);
    const ocLog = Math.log(b.c / b.o);
    const rsVar = Math.max(1e-8,
      Math.log(b.h / b.c) * Math.log(b.h / b.o) + Math.log(b.l / b.c) * Math.log(b.l / b.o)
    );
    innovations.push({ gapLog, ocLog, rsVar });
  }
  if (innovations.length < 30) {
    return { status: 'INSUFFICIENT_HISTORY', nInnovations: innovations.length };
  }

  const a = Math.log(target / entry); // > 0
  const b = Math.log(stop / entry);   // < 0
  const rand = Quant.seedRandom(seed);
  const nInn = innovations.length;

  let targetHits = 0, stopHits = 0, timeExits = 0, ambiguousDays = 0;
  const rets = new Array(paths);
  const taus = new Array(paths);

  for (let p = 0; p < paths; p++) {
    let x = 0;
    let done = false;
    for (let day = 1; day <= horizon; day++) {
      const inn = innovations[Math.floor(rand() * nInn)];
      const xOpen = x + inn.gapLog;

      // Overnight open gap priority
      if (xOpen <= b) {
        stopHits++;
        rets[p] = (Math.exp(xOpen) - 1) * 100;
        taus[p] = day;
        done = true;
        break;
      }
      if (xOpen >= a) {
        targetHits++;
        rets[p] = (Math.exp(xOpen) - 1) * 100;
        taus[p] = day;
        done = true;
        break;
      }

      const xClose = xOpen + inn.ocLog;
      const v = inn.rsVar;
      let hitU = xClose >= a;
      let hitD = xClose <= b;

      if (!hitU) {
        const pBridgeU = Math.exp(-2 * (a - xOpen) * (a - xClose) / v);
        if (rand() < pBridgeU) hitU = true;
      }
      if (!hitD) {
        const pBridgeD = Math.exp(-2 * (xOpen - b) * (xClose - b) / v);
        if (rand() < pBridgeD) hitD = true;
      }

      if (hitU && hitD) {
        ambiguousDays++;
        // Conservative stop-first when both bridge barriers trip intraday
        stopHits++;
        rets[p] = (stop / entry - 1) * 100;
        taus[p] = day;
        done = true;
        break;
      }
      if (hitD) {
        stopHits++;
        rets[p] = (stop / entry - 1) * 100;
        taus[p] = day;
        done = true;
        break;
      }
      if (hitU) {
        targetHits++;
        rets[p] = (target / entry - 1) * 100;
        taus[p] = day;
        done = true;
        break;
      }

      x = xClose;
    }

    if (!done) {
      timeExits++;
      rets[p] = (Math.exp(x) - 1) * 100;
      taus[p] = horizon;
    }
  }

  const pT = targetHits / paths;
  const pS = stopHits / paths;
  const pE = timeExits / paths;
  const seT = Math.sqrt((pT * (1 - pT)) / paths);
  const seS = Math.sqrt((pS * (1 - pS)) / paths);

  return {
    model: 'discrete_gap_brownian_bridge_mc',
    status: 'OK',
    paths,
    pTargetFirst: pT,
    pStopFirst: pS,
    pTimeExit: pE,
    simSETarget: seT,
    simSEStop: seS,
    meanReturnPct: Analytics.mean(rets),
    expectedHoldingSessions: Analytics.mean(taus),
    ambiguousIntraDayRate: ambiguousDays / paths,
  };
}

module.exports = {
  analyticalDoubleBarrier,
  simulateHistoricalEventPath,
  evaluateHistoricalFirstPassage,
  simulateBridgeFirstPassage,
};
