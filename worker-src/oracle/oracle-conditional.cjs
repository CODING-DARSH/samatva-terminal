'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 3: Historical Conditional Probability & MAE/MFE Engine
 * Strict causal point-in-time state classification with dependence-adjusted confidence intervals.
 */

const Basis = require('../cloud/basis.cjs');
const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const dayKey = (t) => new Date(t + 19800000).toISOString().slice(0, 10);

/**
 * Computes Yang-Zhang 21-session volatility series strictly causally.
 */
function causalYangZhangSeries(bars, window = 21) {
  const n = bars.length;
  const out = Array(n).fill(null);
  if (n <= window) return out;
  const k = 0.34 / (1.34 + (window + 1) / (window - 1));
  for (let i = window; i < n; i++) {
    const o = [], c = [], rs = [];
    for (let j = i - window + 1; j <= i; j++) {
      const b = bars[j], p = bars[j - 1];
      if (!(b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0 && p.c > 0)) continue;
      o.push(Math.log(b.o / p.c));
      c.push(Math.log(b.c / b.o));
      rs.push(Math.log(b.h / b.c) * Math.log(b.h / b.o) + Math.log(b.l / b.c) * Math.log(b.l / b.o));
    }
    if (o.length < Math.max(5, Math.floor(window * 0.7))) continue;
    const mO = Analytics.mean(o), mC = Analytics.mean(c);
    const vO = o.reduce((s, v) => s + (v - mO) ** 2, 0) / (o.length - 1);
    const vC = c.reduce((s, v) => s + (v - mC) ** 2, 0) / (c.length - 1);
    const vRS = Analytics.mean(rs);
    const yzVar = Math.max(0, vO + k * vC + (1 - k) * vRS);
    out[i] = Math.sqrt(yzVar) * Math.sqrt(252) * 100;
  }
  return out;
}

/**
 * Classifies causal point-in-time market state at every bar index i >= 200.
 */
function buildCausalStates(bars, benchmarkBars = []) {
  const adjStock = Basis.adjusted(bars);
  const rows = adjStock.bars;
  const feat = Quant.features(rows);
  const yzVol = causalYangZhangSeries(rows, 21);

  const adjBench = benchmarkBars?.length ? Basis.adjusted(benchmarkBars).bars : [];
  const benchMap = new Map(adjBench.map((b, idx) => [dayKey(b.t), { b, idx }]));

  const states = new Array(feat.length);
  for (let i = 0; i < feat.length; i++) {
    const f = feat[i];
    if (i < 200 || f.ema200 == null) {
      states[i] = null;
      continue;
    }

    let trend = 'bear';
    if (f.c > f.ema50 && f.ema20 > f.ema50) trend = 'bull';
    else if (f.c > f.ema200) trend = 'pullback';

    // Causal volatility tercile over prior up to 252 observations (zero allocation)
    const vCur = yzVol[i];
    let volRegime = 'normal';
    let volPercentile = null;
    if (finite(vCur)) {
      let tot = 0, leq = 0;
      const startJ = Math.max(21, i - 251);
      for (let j = startJ; j <= i; j++) {
        const vj = yzVol[j];
        if (finite(vj)) {
          tot++;
          if (vj <= vCur) leq++;
        }
      }
      if (tot >= 30) {
        volPercentile = (leq / tot) * 100;
        volRegime = volPercentile <= 33.33 ? 'low' : volPercentile >= 66.67 ? 'elevated' : 'normal';
      }
    }

    let structure = 'neutral';
    if (finite(f.priorHigh55) && f.c > f.priorHigh55) structure = 'breakout';
    else if (f.squeeze === true) structure = 'compression';
    else if ((finite(f.z20) && f.z20 < -1.5) || (finite(f.rsi) && f.rsi < 38)) structure = 'oversold';
    else if (finite(f.adx) && f.adx >= 20) structure = 'trending';

    const rvolRegime = finite(f.rvol) ? (f.rvol >= 1.4 ? 'high' : f.rvol <= 0.75 ? 'low' : 'normal') : 'unknown';

    // Relative strength vs benchmark 21d
    let rsRegime = 'unavailable';
    let rs21Pct = null;
    const bmEntry = benchMap.get(dayKey(f.t));
    if (bmEntry && bmEntry.idx >= 21 && i >= 21) {
      const stockRet = f.c / rows[i - 21].c - 1;
      const benchRet = bmEntry.b.c / adjBench[bmEntry.idx - 21].c - 1;
      rs21Pct = (stockRet - benchRet) * 100;
      rsRegime = rs21Pct > 1.5 ? 'outperforming' : rs21Pct < -1.5 ? 'underperforming' : 'inline';
    }

    // 20d median rupee turnover (Cr) computed strictly causally up to bar i
    const tBuf = [], vBuf = [];
    for (let j = Math.max(0, i - 19); j <= i; j++) {
      const x = rows[j];
      if (finite(x.v) && x.v > 0) {
        tBuf.push((x.c * x.v) / 1e7);
        vBuf.push(x.v);
      }
    }
    const advCr = tBuf.length >= 10 ? Quant.quantile(tBuf, 0.5) : null;
    const advShares = vBuf.length >= 10 ? Quant.quantile(vBuf, 0.5) : null;

    states[i] = {
      i,
      t: f.t,
      get date() { return dayKey(f.t); },
      close: f.c,
      trend,
      volRegime,
      yzVolPct: yzVol[i],
      volPercentile,
      atrPercent: f.atrPercent,
      structure,
      rvolRegime,
      rvol: f.rvol,
      rsRegime,
      rs21Pct,
      advCr,
      advShares,
    };
  }
  return { rows, states, returnBasis: adjStock.basis };
}

/**
 * Bartlett autocorrelation-adjusted effective sample size for overlapping forward windows.
 */
function effectiveSampleSize(values, horizon) {
  const n = values.length;
  if (n < 5) return n;
  const m = Analytics.mean(values);
  const den = values.reduce((s, v) => s + (v - m) ** 2, 0);
  if (!(den > 0)) return n;
  const maxLag = Math.min(horizon - 1, Math.floor(n / 3));
  let sumWeightRho = 0;
  for (let k = 1; k <= maxLag; k++) {
    let num = 0;
    for (let t = k; t < n; t++) num += (values[t] - m) * (values[t - k] - m);
    const rk = num / den;
    const weight = 1 - k / (maxLag + 1);
    sumWeightRho += weight * rk;
  }
  return Math.max(1, n / Math.max(1, 1 + 2 * sumWeightRho));
}

function summarizeEvents(events, horizon) {
  const n = events.length;
  if (!n) {
    return {
      n: 0, nonOverlapN: 0, nEff: 0, sampleAdequacy: 'INSUFFICIENT_SAMPLE',
      winRatePct: null, winRateCI: null, meanReturnPct: null, medianReturnPct: null,
      meanCI: null, returnQuantiles: null, mfeQuantiles: null, maeQuantiles: null, maeWinnersQuantiles: null,
    };
  }
  // Greedily select non-overlapping indices spaced by >= horizon
  const nonOverlap = [];
  let nextIdx = -Infinity;
  for (const e of events) {
    if (e.i >= nextIdx) {
      nonOverlap.push(e);
      nextIdx = e.i + horizon;
    }
  }

  const rets = events.map((e) => e.forwardReturnPct);
  const mfe = events.map((e) => e.mfePct);
  const mae = events.map((e) => e.maePct);
  const maeWinners = events.filter((e) => e.forwardReturnPct > 0).map((e) => e.maePct);

  const nonOvRets = nonOverlap.map((e) => e.forwardReturnPct);
  const winsNonOv = nonOvRets.filter((r) => r > 0).length;
  const nNonOv = nonOverlap.length;
  const nEff = effectiveSampleSize(rets, horizon);

  const qPack = (arr) => arr.length ? {
    n: arr.length,
    mean: Analytics.mean(arr),
    p5: Quant.quantile(arr, 0.05),
    p10: Quant.quantile(arr, 0.10),
    p25: Quant.quantile(arr, 0.25),
    p50: Quant.quantile(arr, 0.50),
    p75: Quant.quantile(arr, 0.75),
    p90: Quant.quantile(arr, 0.90),
    p95: Quant.quantile(arr, 0.95),
  } : null;

  const sampleAdequacy = n < 15 || nNonOv < 8
    ? 'INSUFFICIENT_SAMPLE'
    : nNonOv < 20 || n < 30
      ? 'SMALL_SAMPLE'
      : 'ADEQUATE';

  const blockCI = rets.length >= 10 ? Quant.blockCI(rets, 140) : null;
  const sdAll = Analytics.sd(rets);
  const effSE = finite(sdAll) && nEff > 1 ? sdAll / Math.sqrt(nEff) : null;

  return {
    n,
    nonOverlapN: nNonOv,
    nEff: Number(nEff.toFixed(1)),
    sampleAdequacy,
    winRateAllPct: (rets.filter((r) => r > 0).length / n) * 100,
    winRateNonOverlapPct: nNonOv ? (winsNonOv / nNonOv) * 100 : null,
    winRateCI: nNonOv ? Quant.wilson(winsNonOv, nNonOv) : null,
    meanReturnPct: Analytics.mean(rets),
    medianReturnPct: Quant.quantile(rets, 0.5),
    meanCI: blockCI,
    effectiveStandardErrorPct: effSE,
    returnQuantiles: qPack(rets),
    mfeQuantiles: qPack(mfe),
    maeQuantiles: qPack(mae),
    maeWinnersQuantiles: maeWinners.length >= 5 ? qPack(maeWinners) : null,
    avgGapEntryPct: Analytics.mean(events.map((e) => e.gapEntryPct)),
  };
}

/**
 * Fast causal event stratification reusing pre-built states (zero future look-ahead: i + horizon <= currentIdx).
 */
function stratifyAtCutoff(rows, states, returnBasis, {
  horizon = 10,
  cutoffIndex = null,
  minCutoffIndex = 200,
} = {}) {
  const currentIdx = cutoffIndex == null ? rows.length - 1 : cutoffIndex;
  const currentState = states[currentIdx];
  if (!currentState) {
    return {
      status: 'INSUFFICIENT_HISTORY',
      reason: 'Need at least 201 completed daily bars to establish causal EMA200 and regime conditioning.',
      horizon,
      returnBasis,
    };
  }

  // Forward event outcomes strictly ending at or before currentIdx so zero future bars leak
  const allEvents = [];
  for (let i = minCutoffIndex; i + horizon <= currentIdx; i++) {
    const st = states[i];
    if (!st) continue;
    const entry = rows[i].c;
    const winBars = rows.slice(i + 1, i + horizon + 1);
    let maxH = -Infinity, minL = Infinity;
    for (let k = 0; k < winBars.length; k++) {
      const b = winBars[k];
      if (b.h > maxH) maxH = b.h;
      if (b.l < minL) minL = b.l;
    }
    const lastB = winBars[winBars.length - 1];
    allEvents.push({
      i,
      t: rows[i].t,
      endT: lastB.t,
      state: st,
      entryClose: entry,
      gapEntryPct: (winBars[0].o / entry - 1) * 100,
      mfePct: (maxH / entry - 1) * 100,
      maePct: (minL / entry - 1) * 100,
      forwardReturnPct: (lastB.c / entry - 1) * 100,
      windowBars: winBars,
    });
  }

  const strataDefs = [
    {
      level: 'exact_multi',
      label: `Trend (${currentState.trend}) · Vol (${currentState.volRegime}) · Structure (${currentState.structure})`,
      filter: (e) => e.state.trend === currentState.trend && e.state.volRegime === currentState.volRegime && e.state.structure === currentState.structure,
    },
    {
      level: 'trend_x_vol',
      label: `Trend (${currentState.trend}) · Vol (${currentState.volRegime})`,
      filter: (e) => e.state.trend === currentState.trend && e.state.volRegime === currentState.volRegime,
    },
    {
      level: 'trend_only',
      label: `Trend (${currentState.trend})`,
      filter: (e) => e.state.trend === currentState.trend,
    },
    {
      level: 'unconditional',
      label: 'All comparable causal sessions',
      filter: () => true,
    },
  ];

  const hierarchy = strataDefs.map((def) => {
    const matched = allEvents.filter(def.filter);
    return {
      level: def.level,
      label: def.label,
      matchedEvents: matched,
      summary: summarizeEvents(matched, horizon),
    };
  });

  // Automatically pick finest stratum satisfying minimum adequacy, else fall back cleanly with explicit warning
  let selected = hierarchy.find((h) => h.summary.sampleAdequacy === 'ADEQUATE') ||
    hierarchy.find((h) => h.summary.sampleAdequacy === 'SMALL_SAMPLE') ||
    hierarchy.at(-1);

  return {
    status: selected.summary.sampleAdequacy === 'INSUFFICIENT_SAMPLE' ? 'INSUFFICIENT_SAMPLE' : 'OK',
    horizon,
    returnBasis,
    currentState,
    selectedLevel: selected.level,
    selectedLabel: selected.label,
    selectedSummary: selected.summary,
    selectedEvents: selected.matchedEvents,
    allEvents,
    hierarchy: hierarchy.map(({ level, label, summary }) => ({ level, label, summary })),
    totalCandidateWindows: allEvents.length,
  };
}

/**
 * Analyzes historical conditional setups up to cutoffIndex (inclusive, defaults to latest bar).
 */
function analyzeConditionalHistory(bars, benchmarkBars = [], {
  horizon = 10,
  cutoffIndex = null,
  minCutoffIndex = 200,
} = {}) {
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 120) {
    throw Object.assign(new Error('Holding horizon must be an integer between 1 and 120 trading sessions.'), { status: 400 });
  }
  const { rows, states, returnBasis } = buildCausalStates(bars, benchmarkBars);
  return stratifyAtCutoff(rows, states, returnBasis, { horizon, cutoffIndex, minCutoffIndex });
}

module.exports = {
  causalYangZhangSeries,
  buildCausalStates,
  effectiveSampleSize,
  summarizeEvents,
  stratifyAtCutoff,
  analyzeConditionalHistory,
};
