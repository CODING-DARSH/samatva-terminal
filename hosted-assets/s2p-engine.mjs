/**
 * S2P E1_TrendRS | R25 | L10 — Causal Swing-to-Position Engine
 *
 * Verified offline on leading_edge_trial_screener (wealth_pos_v3, 2023-10-13 to 2026-12-17,
 * ₹10,00,000 start, Standard 40 bp, lag=0, 231 entries / 222 closed / 9 open):
 *   - S2P E1_TrendRS | R25 | L10 : 35.09% CAGR | -6.98% DD (160d) | Calmar 5.03 | PF 3.32 | Sh 2.45 | Win 60.81%
 *   - Breadth 1.1 Demand (Base)  : 34.05% CAGR | -7.01% DD (223d) | Calmar 4.86 | PF 3.22 | Sh 2.47 | Win 62.16%
 *   - S2P E1_TrendRS | R25 | ATR3: 34.58% CAGR | -6.93% DD (162d) | Calmar 4.99 | PF 3.34 | Sh 2.45 | Win 61.71%
 *
 * Strictly causal: completed daily bars only, zero lookahead, zero fake probabilities.
 * Unavailable inputs are marked null / 'UNKNOWN' — never penalized as failures.
 */

export const S2P_STORAGE_KEY = 'samatva:s2p-tracker:v1';

export const S2P_STATS = {
  window: '2023-10-13 to 2026-12-17',
  startNav: 1000000,
  primary: {
    id: 'S2P_E1_R25_L10',
    name: 'S2P E1_TrendRS | R25 | L10',
    shortName: 'S2P R25 · L10',
    cagr: 35.09, win: 60.81, wins: 135, closed: 222, open: 9,
    maxDd: -6.98, ddDays: 160, sharpe: 2.45, sortino: 3.81, calmar: 5.03,
    pf: 3.32, avgExp: 41.38, endNav: 2601493,
    medCagr40: 32.73, worstDd40: -11.00, medSharpe40: 2.39,
    medCagr80: 29.31, worstDd80: -11.58,
    medCagr120: 25.95, worstDd120: -12.24,
    extremeSlipCagr: 24.29, extremeSlipWin: 46.22,
    yearly: { '2023 Q4': 15.2, '2024': 75.3, '2025': 10.1, '2026*': 16.9 },
  },
  atr3: {
    id: 'S2P_E1_R25_ATR3',
    name: 'S2P E1_TrendRS | R25 | ATR3',
    shortName: 'S2P R25 · ATR3',
    cagr: 34.58, win: 61.71, wins: 137, closed: 222, open: 9,
    maxDd: -6.93, ddDays: 162, sharpe: 2.45, sortino: 3.78, calmar: 4.99,
    pf: 3.34, avgExp: 41.88, endNav: 2570506,
    medCagr40: 32.07, worstDd40: -11.22, medSharpe40: 2.34,
    medCagr80: 28.75, worstDd80: -12.04,
    medCagr120: 25.54, worstDd120: -12.70,
  },
  demandBase: {
    id: 'BREADTH_1_1_DEMAND',
    name: 'Breadth 1.1 Demand (Base)',
    shortName: 'Demand Base',
    cagr: 34.05, win: 62.16, wins: 138, closed: 222, open: 9,
    maxDd: -7.01, ddDays: 223, sharpe: 2.47, sortino: 3.96, calmar: 4.86,
    pf: 3.22, avgExp: 39.27, endNav: 2538203,
    medCagr40: 32.34, worstDd40: -11.58, medSharpe40: 2.43,
    medCagr80: 28.88, worstDd80: -11.77,
    medCagr120: 25.67, worstDd120: -12.38,
    extremeSlipCagr: 23.46, extremeSlipWin: 46.22,
  },
  l3p90: {
    id: 'L3_P90',
    name: 'L3 P90 (Defensive Ref)',
    shortName: 'L3 P90',
    cagr: 22.07, win: 74.77, wins: 166, closed: 222, open: 9,
    maxDd: -3.84, ddDays: 148, sharpe: 2.47, sortino: 4.84, calmar: 5.75,
    pf: 3.52, avgExp: 23.90, endNav: 1885144,
    medCagr40: 23.26, worstDd40: -7.38, medSharpe40: 2.42,
    extremeSlipCagr: 12.94, extremeSlipWin: 42.22,
  },
  nifty500Tri: {
    id: 'NIFTY500_TRI',
    name: 'Nifty 500 TRI (B&H)',
    cagr: 11.74, maxDd: -18.59, ddDays: 785, sharpe: 0.86, endNav: 1423284,
  },
  caveats: [
    '2026 was already inspected in prior research rounds — track new post-2026-12-17 closed trades for forward verification (60–100 trades spanning ≥1 drawdown).',
    '0 of 270 stress scenarios achieved all 4 targets simultaneously (≥70% win, 30–35%+ CAGR, <5% DD, >2.2 Sharpe).',
    'Purged OOS logistic probability models scored BSS −0.076 / AUC 0.482 — no fake win probabilities are shown.',
    '50% retention (R50) raised max drawdown (−7.93% to −8.16%) and EMA20 trailing whipsawed (−₹14.6k to −₹29.7k) — both rejected.',
    'No live broker orders are placed from Samatva Terminal. Research & paper tracking only.',
  ],
};

export const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const round = (x, d = 2) => (fin(x) ? Number(x.toFixed(d)) : null);

export function normalizeBars(rawBars) {
  if (!Array.isArray(rawBars)) return [];
  const seen = new Set();
  const out = [];
  for (const b of rawBars) {
    if (!b || !fin(b.o) || !fin(b.h) || !fin(b.l) || !fin(b.c)) continue;
    if (b.o <= 0 || b.h <= 0 || b.l <= 0 || b.c <= 0 || b.h < b.l) continue;
    const t = fin(b.t) ? b.t : Date.parse(b.date || b.time || '');
    const day = Number.isFinite(t) ? new Date(t + 19800000).toISOString().slice(0, 10) : String(b.date || '').slice(0, 10);
    if (!day || day.length !== 10 || seen.has(day)) continue;
    seen.add(day);
    out.push({
      t: Number.isFinite(t) ? t : Date.parse(day + 'T00:00:00+05:30'),
      day,
      o: Number(b.o),
      h: Number(b.h),
      l: Number(b.l),
      c: Number(b.c),
      v: fin(b.v) && b.v >= 0 ? Number(b.v) : null,
    });
  }
  out.sort((a, b) => a.day.localeCompare(b.day));
  return out;
}

/** Standard recursive EMA (matches pandas ewm(span=p, adjust=False, min_periods=p)). */
export function emaSeries(values, period) {
  const n = values.length;
  const out = new Array(n).fill(null);
  if (n < period || period < 1) return out;
  const k = 2 / (period + 1);
  let e = null;
  let validCount = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (!fin(v)) {
      out[i] = null;
      continue;
    }
    validCount++;
    if (e === null) e = v;
    else e = v * k + e * (1 - k);
    out[i] = validCount >= period ? e : null;
  }
  return out;
}

/** Wilder ATR(period). */
export function atrSeries(bars, period = 14) {
  const n = bars.length;
  const out = new Array(n).fill(null);
  if (n < period + 1) return out;
  const tr = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const pc = bars[i - 1].c;
    tr[i] = Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - pc), Math.abs(bars[i].l - pc));
  }
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let a = sum / period;
  out[period] = a;
  for (let i = period + 1; i < n; i++) {
    a = (a * (period - 1) + tr[i]) / period;
    out[i] = a;
  }
  return out;
}

/** RVOL20 strictly comparing bar i volume against the PRIOR 20 bars (excludes i). */
export function rvolSeries(bars, period = 20) {
  const n = bars.length;
  const out = new Array(n).fill(null);
  for (let i = period; i < n; i++) {
    const vToday = bars[i].v;
    if (!fin(vToday) || vToday < 0) continue;
    let sum = 0;
    let cnt = 0;
    for (let k = i - period; k < i; k++) {
      if (fin(bars[k].v) && bars[k].v > 0) {
        sum += bars[k].v;
        cnt++;
      }
    }
    if (cnt >= Math.min(10, period) && sum > 0) {
      out[i] = vToday / (sum / cnt);
    }
  }
  return out;
}

/** Chaikin Money Flow (20). Returns null if volume data is missing. */
export function cmfSeries(bars, period = 20) {
  const n = bars.length;
  const out = new Array(n).fill(null);
  for (let i = period - 1; i < n; i++) {
    let mfvSum = 0;
    let volSum = 0;
    let cnt = 0;
    for (let k = i - period + 1; k <= i; k++) {
      const b = bars[k];
      if (!fin(b.v) || b.v < 0) continue;
      const rng = b.h - b.l;
      const mfm = rng > 0 ? ((b.c - b.l) - (b.h - b.c)) / rng : 0;
      mfvSum += mfm * b.v;
      volSum += b.v;
      cnt++;
    }
    if (cnt >= Math.min(12, period) && volSum > 0) {
      out[i] = mfvSum / volSum;
    }
  }
  return out;
}

/** Strictly prior N-session low: min(Low[endIdx - lookback .. endIdx - 1]). Excludes endIdx! */
export function priorLow(bars, endIdx, lookback = 10) {
  if (!Array.isArray(bars) || endIdx < lookback || lookback < 1) return null;
  let lo = Infinity;
  let seen = 0;
  for (let k = endIdx - lookback; k < endIdx; k++) {
    const v = bars[k]?.l;
    if (fin(v) && v > 0) {
      if (v < lo) lo = v;
      seen++;
    }
  }
  return seen >= Math.ceil(lookback * 0.7) && Number.isFinite(lo) ? lo : null;
}

/** Strictly prior N-session high: max(High[endIdx - lookback .. endIdx - 1]). Excludes endIdx! */
export function priorHigh(bars, endIdx, lookback = 20) {
  if (!Array.isArray(bars) || endIdx < lookback || lookback < 1) return null;
  let hi = -Infinity;
  let seen = 0;
  for (let k = endIdx - lookback; k < endIdx; k++) {
    const v = bars[k]?.h;
    if (fin(v) && v > 0) {
      if (v > hi) hi = v;
      seen++;
    }
  }
  return seen >= Math.ceil(lookback * 0.7) && Number.isFinite(hi) ? hi : null;
}

/** Date-aligned 63-session Relative Strength spread vs benchmark (percentage points). */
export function computeRS63(bars, benchBars, lookback = 63) {
  if (!Array.isArray(bars) || bars.length <= lookback) return null;
  if (!Array.isArray(benchBars) || benchBars.length <= lookback) return null;
  const bMap = new Map(benchBars.map((b) => [b.day, b.c]));
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 1 - lookback];
  const bLast = bMap.get(last.day) ?? nearestPriorClose(benchBars, last.day);
  const bPrev = bMap.get(prev.day) ?? nearestPriorClose(benchBars, prev.day);
  if (!fin(bLast) || !fin(bPrev) || bPrev <= 0 || prev.c <= 0) return null;
  const stockRet = ((last.c / prev.c) - 1) * 100;
  const benchRet = ((bLast / bPrev) - 1) * 100;
  return round(stockRet - benchRet, 2);
}

function nearestPriorClose(benchBars, targetDay) {
  let ans = null;
  for (let i = benchBars.length - 1; i >= 0; i--) {
    if (benchBars[i].day <= targetDay) {
      ans = benchBars[i].c;
      break;
    }
  }
  return ans;
}

/** Raw Breadth 1.1 Demand components (causal at latest bar). */
export function computeDemandRaw(bars, rvolArr, cmfArr) {
  const n = bars.length;
  let signedRvolSum = 0;
  let signedRvolCnt = 0;
  for (let i = Math.max(1, n - 15); i < n; i++) {
    const rv = rvolArr[i];
    if (!fin(rv)) continue;
    const ret = bars[i].c / bars[i - 1].c - 1;
    const sgn = ret > 0 ? 1 : ret < 0 ? -1 : 0;
    signedRvolSum += sgn * Math.min(3, Math.max(0, rv));
    signedRvolCnt++;
  }
  const signedRvol15 = signedRvolCnt >= 8 ? round(signedRvolSum / signedRvolCnt, 3) : null;
  const cmfNow = cmfArr[n - 1];
  const cmfPrev10 = n >= 11 ? cmfArr[n - 11] : null;
  const cmfDiff10 = fin(cmfNow) && fin(cmfPrev10) ? round(cmfNow - cmfPrev10, 3) : null;
  return { signedRvol15, cmfDiff10 };
}

/** Assign cross-sectional Demand percentile (0–100) across a scanned list of results. */
export function attachCrossSectionalDemand(results) {
  const valid = results.filter((r) => fin(r.metrics?.signedRvol15) || fin(r.metrics?.cmfDiff10));
  if (valid.length < 2) return results;
  const pctRank = (arr, key) => {
    const vals = arr.map((r) => r.metrics[key]).filter(fin).sort((a, b) => a - b);
    return (x) => {
      if (!fin(x) || !vals.length) return 50;
      let le = 0;
      for (const v of vals) if (v <= x) le++;
      return (le / vals.length) * 100;
    };
  };
  const rankRv = pctRank(valid, 'signedRvol15');
  const rankCm = pctRank(valid, 'cmfDiff10');
  for (const r of results) {
    if (fin(r.metrics?.signedRvol15) && fin(r.metrics?.cmfDiff10)) {
      r.metrics.demandListPct = round((rankRv(r.metrics.signedRvol15) + rankCm(r.metrics.cmfDiff10)) / 2, 1);
    } else if (fin(r.metrics?.signedRvol15)) {
      r.metrics.demandListPct = round(rankRv(r.metrics.signedRvol15), 1);
    } else {
      r.metrics.demandListPct = null;
    }
  }
  return results;
}

/** Core S2P E1_TrendRS | R25 | L10 single-stock evaluation. */
export function evaluateS2P({
  symbol = '',
  dailyBars = [],
  benchBars = [],
  sectorInfo = null,
  breadthStats = null,
  turnoverCr = null,
} = {}) {
  const bars = normalizeBars(dailyBars);
  const bench = normalizeBars(benchBars);
  const n = bars.length;

  if (n < 26) {
    return {
      symbol: String(symbol || '').toUpperCase(),
      asOf: bars[n - 1]?.day || null,
      status: 'INSUFFICIENT_DATA',
      statusLabel: 'Data N/A',
      statusTone: '',
      headline: `Need at least 26 completed daily bars (found ${n}).`,
      setup: 'DATA_NA',
      setupLabel: 'Data N/A',
      e1Pass: null,
      e1Checks: [],
      checklist: [],
      levels: null,
      metrics: { bars: n },
      bars,
    };
  }

  const closes = bars.map((b) => b.c);
  const ema20Arr = emaSeries(closes, 20);
  const ema50Arr = emaSeries(closes, 50);
  const atr14Arr = atrSeries(bars, 14);
  const rvolArr = rvolSeries(bars, 20);
  const cmfArr = cmfSeries(bars, 20);

  const i = n - 1;
  const last = bars[i];
  const prev = bars[i - 1];
  const close = last.c;
  const dayChgPct = ((close / prev.c) - 1) * 100;

  const ema20 = ema20Arr[i];
  const ema20Prev5 = i >= 5 ? ema20Arr[i - 5] : null;
  const ema50 = ema50Arr[i];
  const atr14 = atr14Arr[i];
  const rvol20 = rvolArr[i];
  const cmf20 = cmfArr[i];
  const rs63 = computeRS63(bars, bench, 63);
  const { signedRvol15, cmfDiff10 } = computeDemandRaw(bars, rvolArr, cmfArr);

  // Strictly prior levels (no self-bar leak)
  const l10Prev = priorLow(bars, i, 10);       // Today's trigger level: close[i] < l10Prev = BREAK!
  const l10Next = priorLow(bars, n, 10);       // Tomorrow's active 10-day low trail level
  const l20Next = priorLow(bars, n, 20);       // Reference 20-day low
  const hi20Prev = priorHigh(bars, i, 20);     // Breakout pivot
  const hi5Prev = priorLow(bars, i, 5);
  const hi252 = Math.max(...bars.slice(Math.max(0, n - 252)).map((b) => b.h));
  const dist52wPct = hi252 > 0 ? round(((close / hi252) - 1) * 100, 2) : null;
  const extAtr = fin(ema20) && fin(atr14) && atr14 > 0 ? round((close - ema20) / atr14, 2) : null;
  const peakClose20 = Math.max(...bars.slice(Math.max(0, n - 20)).map((b) => b.c));
  const atr3Trail = fin(atr14) ? round(peakClose20 - 3 * atr14, 2) : null;

  // Hard stop reference (never weaker than structural 5d low or 2x ATR, capped at -12%)
  const rawStop = fin(hi5Prev) && fin(atr14)
    ? Math.max(close * 0.88, Math.min(hi5Prev, close - 1.5 * atr14))
    : fin(atr14) ? Math.max(close * 0.88, close - 2 * atr14) : close * 0.92;
  const hardStop = round(Math.min(rawStop, close * 0.98), 2);
  const stopRiskPct = round(((close - hardStop) / close) * 100, 2);

  // Average turnover Cr (last 20 bars)
  const v20 = bars.slice(-20).filter((b) => fin(b.v) && b.v > 0);
  const estTurnoverCr = fin(turnoverCr) && turnoverCr > 0
    ? round(turnoverCr, 2)
    : v20.length >= 10 ? round((v20.reduce((s, b) => s + b.v * b.c, 0) / v20.length) / 1e7, 2) : null;

  // ── EXACT E1_TrendRS GATE (3 causal checks) ──
  const chkAboveEma20 = fin(ema20) ? close > ema20 : null;
  const chkRisingEma20 = fin(ema20) && fin(ema20Prev5) ? ema20 > ema20Prev5 : null;
  const chkRs63Pos = fin(rs63) ? rs63 > 0 : null;
  const e1Known = [chkAboveEma20, chkRisingEma20, chkRs63Pos].filter((x) => x !== null).length;
  const e1Fails = [chkAboveEma20, chkRisingEma20, chkRs63Pos].filter((x) => x === false).length;
  const e1Pass = e1Fails === 0 && e1Known === 3 ? true : e1Fails > 0 ? false : null;

  const e1Checks = [
    {
      id: 'above_ema20',
      label: 'Close > EMA 20',
      status: chkAboveEma20 === true ? 'PASS' : chkAboveEma20 === false ? 'FAIL' : 'UNKNOWN',
      value: fin(ema20) ? `₹${round(close)} vs ₹${round(ema20)}` : 'N/A',
      detail: fin(ema20) ? `${close > ema20 ? '+' : ''}${round(((close / ema20) - 1) * 100, 2)}% vs EMA 20` : 'Need 20 bars',
    },
    {
      id: 'rising_ema20',
      label: 'EMA 20 rising (vs 5d ago)',
      status: chkRisingEma20 === true ? 'PASS' : chkRisingEma20 === false ? 'FAIL' : 'UNKNOWN',
      value: fin(ema20) && fin(ema20Prev5) ? `${ema20 > ema20Prev5 ? '+' : ''}${round(((ema20 / ema20Prev5) - 1) * 100, 2)}%` : 'N/A',
      detail: fin(ema20Prev5) ? `₹${round(ema20Prev5)} → ₹${round(ema20)}` : 'Need 25 bars',
    },
    {
      id: 'rs63_pos',
      label: 'RS63 vs Nifty 500 > 0',
      status: chkRs63Pos === true ? 'PASS' : chkRs63Pos === false ? 'FAIL' : 'UNKNOWN',
      value: fin(rs63) ? `${rs63 > 0 ? '+' : ''}${rs63.toFixed(2)} pp` : 'Benchmark N/A',
      detail: fin(rs63) ? '3-month excess return vs Nifty 500' : 'Unavailable — not penalized',
    },
  ];

  // ── SETUP CLASSIFICATION (clean, non-overlapping) ──
  const l10Break = fin(l10Prev) && close < l10Prev;
  const bo20 = fin(hi20Prev) && close > hi20Prev && prev.c <= hi20Prev;
  const pbReclaim = fin(ema20) && fin(ema50) && close > ema50 && close > ema20 && (last.l <= ema20 * 1.015 || prev.l <= ema20 * 1.015) && close > prev.c;
  const extended = fin(extAtr) && extAtr > 2.5;

  let setup = 'UPTREND_HOLD';
  let setupLabel = 'Uptrend Hold';
  if (l10Break) {
    setup = 'L10_BREAK';
    setupLabel = '10D Low Break';
  } else if (extended) {
    setup = 'EXTENDED';
    setupLabel = 'Extended (>2.5 ATR)';
  } else if (bo20) {
    setup = 'BREAKOUT_20D';
    setupLabel = '20D Breakout';
  } else if (pbReclaim) {
    setup = 'PULLBACK_RECLAIM';
    setupLabel = 'Pullback Reclaim';
  } else if (e1Pass === true) {
    setup = 'E1_READY';
    setupLabel = 'E1 TrendRS Ready';
  } else if (fin(ema20) && close < ema20) {
    setup = 'BELOW_EMA20';
    setupLabel = 'Below EMA 20';
  } else {
    setup = 'CONSOLIDATING';
    setupLabel = 'Consolidating';
  }

  // ── STATUS VERDICT ──
  let status = 'DEVELOPING';
  let statusLabel = 'Developing';
  let statusTone = 'warn';
  let headline = 'Waiting for E1_TrendRS alignment.';

  if (l10Break) {
    status = 'EXIT_RUNNER';
    statusLabel = '10D Trail Break';
    statusTone = 'bad';
    headline = `Closed ₹${round(close)} below prior 10-day low (₹${round(l10Prev)}). Any 25% S2P runner exits next open.`;
  } else if (e1Pass === true && extended) {
    status = 'EXTENDED';
    statusLabel = 'Extended';
    statusTone = 'warn';
    headline = `E1_TrendRS passes, but price is ${extAtr}× ATR above EMA 20. Avoid chasing fresh entries; hold existing runner.`;
  } else if (e1Pass === true) {
    status = 'S2P_READY';
    statusLabel = 'E1_TrendRS Pass';
    statusTone = 'good';
    headline = `All 3 S2P checks pass. If holding into an ordinary exit: sell 75%, keep 25% trailing ₹${round(l10Next)} (10D low).`;
  } else if (e1Pass === null) {
    status = 'PARTIAL_DATA';
    statusLabel = 'Partial Data';
    statusTone = '';
    headline = 'Benchmark or history unavailable for one or more checks. Unavailable data is not penalized.';
  } else if (chkAboveEma20 === false) {
    status = 'NO_RETAIN';
    statusLabel = 'Sell 100% / Wait';
    statusTone = 'bad';
    headline = `Closed below EMA 20 (₹${round(ema20)}). Do NOT retain a 25% runner at exit — exit 100% normally.`;
  } else {
    status = 'NO_RETAIN';
    statusLabel = 'Wait / Exit 100%';
    statusTone = 'warn';
    headline = 'One or more E1_TrendRS checks failed. Exit 100% normally if an ordinary exit fires.';
  }

  // ── 5-ROW CHECKLIST (FACTUAL, NO FAKE SCORES) ──
  const secQuad = sectorInfo?.quadrant || null;
  const brPct = fin(breadthStats?.aboveEma20Pct) ? breadthStats.aboveEma20Pct : null;
  const brDiff10 = fin(breadthStats?.diff10Pct) ? breadthStats.diff10Pct : null;
  const volNote = fin(rvol20)
    ? (rvol20 >= 0.9 ? `${rvol20.toFixed(2)}× (≥0.9× liquid zone)` : `${rvol20.toFixed(2)}× (quiet <0.9×)`)
    : 'Volume N/A';

  const checklist = [
    {
      label: 'Trend & EMA 20',
      status: chkAboveEma20 === true && chkRisingEma20 === true ? 'PASS' : (chkAboveEma20 === false || chkRisingEma20 === false ? 'FAIL' : 'UNKNOWN'),
      value: fin(ema20) ? `EMA20 ₹${round(ema20)} · ${fin(ema50) ? `EMA50 ₹${round(ema50)}` : 'EMA50 N/A'}` : 'N/A',
      note: fin(ema20Prev5) ? `5d slope ${ema20 > ema20Prev5 ? '+' : ''}${round(((ema20 / ema20Prev5) - 1) * 100, 2)}% · Ext ${fin(extAtr) ? extAtr + '× ATR' : '—'}` : 'Need ≥25 bars',
    },
    {
      label: 'Relative Strength (RS63)',
      status: chkRs63Pos === true ? 'PASS' : chkRs63Pos === false ? 'FAIL' : 'UNKNOWN',
      value: fin(rs63) ? `${rs63 > 0 ? '+' : ''}${rs63.toFixed(2)} pp vs Nifty 500` : 'Unavailable',
      note: fin(dist52wPct) ? `${dist52wPct}% from 52W high` : '52W range unavailable',
    },
    {
      label: 'Demand & Volume Flow',
      status: fin(rvol20) && rvol20 >= 0.9 ? (fin(cmfDiff10) && cmfDiff10 > 0 ? 'PASS' : 'WARN') : (fin(rvol20) ? 'WARN' : 'UNKNOWN'),
      value: `RVOL ${volNote}`,
      note: `15d Signed RVOL ${fin(signedRvol15) ? (signedRvol15 > 0 ? '+' : '') + signedRvol15.toFixed(2) : '—'} · CMF20 ${fin(cmf20) ? cmf20.toFixed(2) : '—'} · ΔCMF10 ${fin(cmfDiff10) ? (cmfDiff10 > 0 ? '+' : '') + cmfDiff10.toFixed(2) : '—'}`,
    },
    {
      label: 'Sector Rotation',
      status: secQuad ? (['LEADING', 'IMPROVING'].includes(String(secQuad).toUpperCase()) ? 'PASS' : 'WARN') : 'UNKNOWN',
      value: secQuad ? String(secQuad).toUpperCase() : 'Unavailable',
      note: sectorInfo?.sector ? `${sectorInfo.sector} · Reference only (not penalized if N/A)` : 'Check Sector Rotation tab',
    },
    {
      label: 'Market Breadth & Sizing',
      status: brPct === null ? 'UNKNOWN' : brPct >= 65 ? 'PASS' : brPct >= 45 ? 'WARN' : 'FAIL',
      value: brPct === null ? 'Check Breadth tab' : `${round(brPct, 1)}% > EMA20`,
      note: brPct === null
        ? 'Weak breadth (<65% pos / <75% swing without +15% surge) uses 0.4×–0.5× size'
        : `10d ΔBreadth ${fin(brDiff10) ? (brDiff10 > 0 ? '+' : '') + round(brDiff10, 1) + ' pp' : '—'} · ${brPct < 65 ? 'Defensive sizing (0.4×–0.5×)' : 'Normal sizing (1.0×)'}`,
    },
  ];

  return {
    symbol: String(symbol || '').toUpperCase(),
    asOf: last.day,
    status,
    statusLabel,
    statusTone,
    headline,
    setup,
    setupLabel,
    e1Pass,
    e1Checks,
    checklist,
    levels: {
      close: round(close),
      dayChgPct: round(dayChgPct),
      ema20: round(ema20),
      ema50: round(ema50),
      atr14: round(atr14),
      pivot20: round(hi20Prev),
      hardStop,
      stopRiskPct,
      l10Prev: round(l10Prev),
      l10Trail: round(l10Next),
      l20Trail: round(l20Next),
      atr3Trail,
      hi252: round(hi252),
    },
    metrics: {
      close: round(close),
      dayChgPct: round(dayChgPct),
      rs63,
      rvol20: round(rvol20, 2),
      cmf20: round(cmf20, 3),
      signedRvol15,
      cmfDiff10,
      demandListPct: null,
      extAtr,
      dist52wPct,
      turnoverCr: estTurnoverCr,
      l10Break,
      bars: n,
    },
    bars,
  };
}

/**
 * Exact 75% / 25% whole-share S2P split calculator.
 * Partial exits NEVER count as separate wins (countsAs === 1).
 */
export function computeS2PSplit({
  shares = 0,
  entryPrice = 0,
  stopLoss = 0,
  exitPrice = 0,
  e1Pass = false,
  retainFrac = 0.25,
  roundTripBp = 40,
} = {}) {
  const sh = Math.max(0, Math.floor(Number(shares) || 0));
  const ep = Number(entryPrice) || 0;
  const sl = Number(stopLoss) || 0;
  const ex = Number(exitPrice) || ep;
  const fee = Math.max(0, Number(roundTripBp) || 0) / 10000;
  const unitCost = ep * (1 + fee / 2);

  if (sh < 1 || ep <= 0 || ex <= 0) {
    return { valid: false, countsAs: 1 };
  }

  const canRetain = e1Pass === true && sh >= 2;
  const rawKeep = canRetain ? Math.round(sh * retainFrac) : 0;
  const keepShares = canRetain && rawKeep >= 1 && rawKeep < sh ? rawKeep : 0;
  const sellShares = sh - keepShares;

  const netExitPerSh = ex * (1 - fee / 2) - unitCost;
  const lockedPnl = round(sellShares * netExitPerSh, 2);
  const cashReleased = round(sellShares * ex * (1 - fee / 2), 2);
  const capitalInRunner = round(keepShares * unitCost, 2);
  const totalRiskRs = sl > 0 && sl < ep ? round(sh * (ep - sl + ep * fee), 2) : null;
  const runnerRiskAtStop = sl > 0 && keepShares > 0 ? round(keepShares * (ep - sl), 2) : 0;

  return {
    valid: true,
    countsAs: 1,
    totalShares: sh,
    sellShares,
    keepShares,
    retainApplied: keepShares > 0,
    reason: keepShares > 0
      ? `E1_TrendRS PASS — sell ${sellShares} shares (75%), keep ${keepShares} runner (25%).`
      : sh < 2
        ? 'Need at least 2 whole shares to split — sell 100%.'
        : 'E1_TrendRS did not pass — sell 100% normally.',
    lockedPnl,
    cashReleased,
    capitalInRunner,
    totalRiskRs,
    runnerRiskAtStop,
  };
}

/** Evaluate a tracked S2P position against its latest S2P analysis. */
export function evaluateTrackedPosition(pos, analysis, trailMode = null) {
  if (!pos || !analysis?.levels) {
    return { action: 'DATA_NA', label: 'Data N/A', tone: '', detail: 'History unavailable.' };
  }
  const mode = trailMode || pos.trailMode || 'L10';
  const lv = analysis.levels;
  const ep = Number(pos.entryPrice) || 0;
  const sl = Number(pos.stopLoss) || 0;
  const close = lv.close;
  const bars = analysis.bars || [];
  const lastIdx = bars.length - 1;

  // Hard stop always checked first (100% exit — S2P never weakens hard stops)
  if (pos.stage !== 'CLOSED' && sl > 0 && close <= sl) {
    return {
      action: 'HARD_STOP',
      label: 'Hard Stop — Exit 100%',
      tone: 'bad',
      detail: `Close ₹${round(close)} <= stop ₹${round(sl)}. Exit remaining shares.`,
    };
  }

  if (pos.stage === 'CLOSED') {
    return { action: 'CLOSED', label: 'Closed', tone: '', detail: 'Position finished.' };
  }

  if (pos.stage === 'RUNNER_25') {
    const startDay = pos.sell75Date || pos.entryDate || '';
    const runnerBars = bars.filter((b) => b.day >= startDay);
    const sessionsHeld = Math.max(0, runnerBars.length - 1);
    const peakClose = Math.max(Number(pos.peakClose) || ep, ...runnerBars.map((b) => b.c));
    const trailLevel = mode === 'ATR3' && fin(lv.atr14)
      ? round(peakClose - 3 * lv.atr14, 2)
      : lv.l10Prev;
    const activeTrailNext = mode === 'ATR3' && fin(lv.atr14)
      ? round(peakClose - 3 * lv.atr14, 2)
      : lv.l10Trail;
    if (sessionsHeld >= 60) {
      return {
        action: 'EXIT_RUNNER',
        label: '60D Cap — Exit Next Open',
        tone: 'bad',
        detail: `Runner reached ${sessionsHeld} extra sessions (60d max).`,
        trailLevel: activeTrailNext,
        sessionsHeld,
      };
    }
    if (fin(trailLevel) && close < trailLevel) {
      return {
        action: 'EXIT_RUNNER',
        label: `Exit 25% (${mode}) Next Open`,
        tone: 'bad',
        detail: `Close ₹${round(close)} broke below ${mode} level ₹${round(trailLevel)}.`,
        trailLevel: activeTrailNext,
        sessionsHeld,
      };
    }
    return {
      action: 'HOLD_RUNNER',
      label: `Hold 25% Runner`,
      tone: 'good',
      detail: `Above ${mode} trail ₹${round(activeTrailNext)} · Day ${sessionsHeld}/60.`,
      trailLevel: activeTrailNext,
      sessionsHeld,
    };
  }

  // Stage === 'OPEN'
  if (analysis.e1Pass === true) {
    return {
      action: 'READY_75_25',
      label: 'On Exit: 75/25 Split',
      tone: 'good',
      detail: `E1_TrendRS PASS. At ordinary exit sell 75%, keep 25% trailing ₹${round(lv.l10Trail)}.`,
      trailLevel: lv.l10Trail,
    };
  }
  return {
    action: 'HOLD_OR_SELL_100',
    label: 'On Exit: Sell 100%',
    tone: 'warn',
    detail: 'E1_TrendRS not passing. Exit 100% if an ordinary exit triggers.',
    trailLevel: lv.l10Trail,
  };
}

/** Single-count P&L calculator for a tracked position (partial + runner legs combined). */
export function positionPnl(pos, currentClose = null, roundTripBp = 40) {
  const fee = roundTripBp / 10000;
  const ep = Number(pos.entryPrice) || 0;
  const sh = Math.floor(Number(pos.shares) || 0);
  const unitCost = ep * (1 + fee / 2);
  if (sh < 1 || ep <= 0) return { pnl: null, retPct: null, realized: false };

  const leg1Sh = Math.floor(Number(pos.sell75Shares) || 0);
  const leg1Px = Number(pos.sell75Price) || 0;
  const leg1Pnl = leg1Sh > 0 && leg1Px > 0 ? leg1Sh * (leg1Px * (1 - fee / 2) - unitCost) : 0;

  if (pos.stage === 'CLOSED') {
    const remSh = Math.max(0, sh - leg1Sh);
    const remPx = Number(pos.runnerExitPrice) || Number(pos.exitPrice) || 0;
    const leg2Pnl = remSh > 0 && remPx > 0 ? remSh * (remPx * (1 - fee / 2) - unitCost) : 0;
    const total = leg1Pnl + leg2Pnl;
    return { pnl: round(total, 2), retPct: round((total / (sh * unitCost)) * 100, 2), realized: true };
  }

  const mark = fin(currentClose) ? currentClose : ep;
  const remSh = Math.max(0, sh - leg1Sh);
  const total = leg1Pnl + remSh * (mark * (1 - fee / 2) - unitCost);
  return { pnl: round(total, 2), retPct: round((total / (sh * unitCost)) * 100, 2), realized: false };
}

export function loadTrackerPositions() {
  try {
    const raw = localStorage.getItem(S2P_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTrackerPositions(list) {
  try {
    localStorage.setItem(S2P_STORAGE_KEY, JSON.stringify(list.slice(0, 300)));
    window.dispatchEvent(new Event('samatva-s2p-updated'));
  } catch {}
}
