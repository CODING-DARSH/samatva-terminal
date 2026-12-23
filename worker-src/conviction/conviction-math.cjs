'use strict';
const { evaluatePublishedSignals } = require('./forward-evidence.cjs');

/**
 * EQUORA — Standalone Multi-Horizon Quantitative Conviction Engine
 *
 * Independent first-principles implementation (no coupling to legacy breakout/bullish scorers).
 * Evaluates EVERY stock across two distinct horizons:
 *   1. Intraday / Short-Term (1D–7D): Microstructure tape, intraday VWAP/ORB, short-term quant triggers,
 *      cash delivery spikes, F&O OI/option walls, causal 1–7D triple-barrier backtest, live news/filings.
 *   2. Positional / Swing (5D–60D / 1–2 Months): Weinstein Stage 1–4, Minervini 8-pt SEPA & VCP,
 *      Blitz Residual Momentum, Barroso Vol-Managed Momentum, Hurst persistence, Asness QMJ / Novy-Marx
 *      Profitability & India PEAD earnings drift, FII/DII QoQ ownership + FPI sector flows, 10–42D OOS test.
 */

const DAY = 86400000;
const IST_OFFSET = 19800000;
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const tanhNorm = (x, scale) => (fin(x) && scale > 0 ? Math.tanh(x / scale) : null);
const istDateStr = (ms) => new Date(ms + IST_OFFSET).toISOString().slice(0, 10);

function cleanCompletedDailyBars(rawBars, nowMs = Date.now(), includeToday = false) {
  if (!Array.isArray(rawBars)) return [];
  const todayIso = istDateStr(nowMs);
  const byDate = new Map();
  for (const b of rawBars) {
    if (!b || !fin(b.t) || !(b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0)) continue;
    if (b.l > Math.min(b.o, b.c) * 1.0001 || b.h < Math.max(b.o, b.c) * 0.9999) continue;
    const d = istDateStr(b.t);
    if (!includeToday && d >= todayIso) continue;
    if (d > todayIso) continue;
    byDate.set(d, {
      t: b.t,
      d,
      o: b.o,
      h: Math.max(b.h, b.o, b.c),
      l: Math.min(b.l, b.o, b.c),
      c: b.c,
      v: fin(b.v) && b.v >= 0 ? b.v : null,
    });
  }
  return [...byDate.values()].sort((a, b) => a.t - b.t);
}

function emaArray(vals, period) {
  const n = vals.length;
  const out = new Float64Array(n).fill(NaN);
  if (n < period) return out;
  let sum = 0, cnt = 0;
  for (let i = 0; i < period; i++) {
    if (fin(vals[i])) { sum += vals[i]; cnt++; }
  }
  if (cnt < period) return out;
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < n; i++) {
    ema = vals[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function wilderAtrArray(bars, period = 14) {
  const n = bars.length;
  const out = new Float64Array(n).fill(NaN);
  if (n <= period) return out;
  let trSum = 0;
  for (let i = 1; i <= period; i++) {
    const tr = Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
    trSum += tr;
  }
  let atr = trSum / period;
  out[period] = atr;
  for (let i = period + 1; i < n; i++) {
    const tr = Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
    atr = (atr * (period - 1) + tr) / period;
    out[i] = atr;
  }
  return out;
}

function rsiArray(closes, period = 14) {
  const n = closes.length;
  const out = new Float64Array(n).fill(NaN);
  if (n <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gain += diff;
    else loss -= diff;
  }
  let avgG = gain / period, avgL = loss / period;
  out[period] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  for (let i = period + 1; i < n; i++) {
    const diff = closes[i] - closes[i - 1];
    avgG = (avgG * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgL = (avgL * (period - 1) + (diff < 0 ? -diff : 0)) / period;
    out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  }
  return out;
}

function yangZhangSeries(bars, win = 21) {
  const n = bars.length;
  const out = new Float64Array(n).fill(NaN);
  if (n <= win) return out;
  const k = 0.34 / (1.34 + (win + 1) / (win - 1));
  const os = new Float64Array(win), cs = new Float64Array(win);
  for (let i = win; i < n; i++) {
    let mo = 0, mc = 0, srs = 0, cnt = 0;
    for (let j = i - win + 1; j <= i; j++) {
      const b = bars[j], p = bars[j - 1];
      const uo = Math.log(b.o / p.c);
      const uc = Math.log(b.c / b.o);
      const rs = Math.log(b.h / b.c) * Math.log(b.h / b.o) + Math.log(b.l / b.c) * Math.log(b.l / b.o);
      os[cnt] = uo; cs[cnt] = uc;
      mo += uo; mc += uc; srs += rs;
      cnt++;
    }
    mo /= cnt; mc /= cnt;
    let vo = 0, vc = 0;
    for (let m = 0; m < cnt; m++) {
      vo += (os[m] - mo) ** 2;
      vc += (cs[m] - mc) ** 2;
    }
    out[i] = Math.sqrt(Math.max(1e-9, vo / (cnt - 1) + k * (vc / (cnt - 1)) + (1 - k) * (srs / cnt)));
  }
  return out;
}

function hurstAndVrAt(bars, idx, len = 126) {
  const start = Math.max(1, idx - len + 1);
  const rets = [];
  for (let i = start; i <= idx; i++) {
    if (bars[i].c > 0 && bars[i - 1].c > 0) rets.push(Math.log(bars[i].c / bars[i - 1].c));
  }
  const n = rets.length;
  if (n < 60) return { hurst: null, vr5: null };

  // Lo-MacKinlay Variance Ratio q=5
  const mean = rets.reduce((s, r) => s + r, 0) / n;
  let v1 = 0;
  for (let i = 0; i < n; i++) v1 += (rets[i] - mean) ** 2;
  v1 /= Math.max(1, n - 1);
  let vq = 0, qCnt = 0;
  for (let i = 5; i <= n; i++) {
    let sum = 0;
    for (let j = i - 5; j < i; j++) sum += rets[j];
    vq += (sum - 5 * mean) ** 2;
    qCnt++;
  }
  const vr5 = v1 > 0 && qCnt > 1 ? vq / (qCnt * 5 * v1) : null;

  // Multi-scale R/S Hurst estimate across sub-blocks [8, 16, 32, 64]
  const pts = [];
  for (const w of [8, 16, 32, 64]) {
    const blocks = Math.floor(n / w);
    if (blocks < 2) continue;
    let rsSum = 0, validB = 0;
    for (let b = 0; b < blocks; b++) {
      const slice = rets.slice(b * w, (b + 1) * w);
      const bm = slice.reduce((s, r) => s + r, 0) / w;
      let cum = 0, mn = 0, mx = 0, s2 = 0;
      for (let j = 0; j < w; j++) {
        const d = slice[j] - bm;
        cum += d;
        if (cum < mn) mn = cum;
        if (cum > mx) mx = cum;
        s2 += d * d;
      }
      const sd = Math.sqrt(s2 / w);
      if (sd > 1e-8) { rsSum += (mx - mn) / sd; validB++; }
    }
    if (validB >= 2) pts.push([Math.log(w), Math.log(rsSum / validB)]);
  }
  let hurst = null;
  if (pts.length >= 2) {
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    let num = 0, den = 0;
    for (const [x, y] of pts) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
    if (den > 0) hurst = clamp(num / den, 0.1, 0.95);
  }
  return {
    hurst: hurst != null ? Number(hurst.toFixed(3)) : null,
    vr5: vr5 != null ? Number(vr5.toFixed(3)) : null,
  };
}

function residualMomentumAt(bars, benchByDate, idx) {
  const win = 63;
  if (idx < win + 1) return { beta: null, alpha21Pct: null, alpha63Pct: null, residualT: null };
  const xs = [], ys = [], ds = [];
  for (let i = idx - win + 1; i <= idx; i++) {
    const bc0 = benchByDate.get(bars[i - 1].d);
    const bc1 = benchByDate.get(bars[i].d);
    if (bc0 > 0 && bc1 > 0 && bars[i - 1].c > 0 && bars[i].c > 0) {
      xs.push(Math.log(bc1 / bc0));
      ys.push(Math.log(bars[i].c / bars[i - 1].c));
      ds.push(bars[i].d);
    }
  }
  const n = xs.length;
  if (n < 35) return { beta: null, alpha21Pct: null, alpha63Pct: null, residualT: null };
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let cov = 0, varX = 0;
  for (let i = 0; i < n; i++) { cov += (xs[i] - mx) * (ys[i] - my); varX += (xs[i] - mx) ** 2; }
  const beta = varX > 1e-10 ? clamp(cov / varX, -1, 3.5) : 1;
  const eps = ys.map((y, i) => y - beta * xs[i]);
  const meanE = eps.reduce((s, e) => s + e, 0) / n;
  let se2 = 0;
  for (let i = 0; i < n; i++) se2 += (eps[i] - meanE) ** 2;
  const sdE = Math.sqrt(Math.max(1e-9, se2 / (n - 2)));
  const alpha63Pct = (Math.exp(eps.reduce((s, e) => s + e, 0)) - 1) * 100;
  const eps21 = eps.slice(-21);
  const alpha21Pct = eps21.length >= 15 ? (Math.exp(eps21.reduce((s, e) => s + e, 0)) - 1) * 100 : null;
  const residualT = sdE > 0 ? (meanE * Math.sqrt(n)) / sdE : 0;
  return {
    beta: Number(beta.toFixed(2)),
    alpha21Pct: alpha21Pct != null ? Number(alpha21Pct.toFixed(2)) : null,
    alpha63Pct: Number(alpha63Pct.toFixed(2)),
    residualT: Number(residualT.toFixed(2)),
  };
}

function buildCausalSeries(bars, benchBars = []) {
  const n = bars.length;
  const closes = bars.map((b) => b.c);
  const ema10 = emaArray(closes, 10);
  const ema20 = emaArray(closes, 20);
  const ema50 = emaArray(closes, 50);
  const ema150 = emaArray(closes, 150);
  const ema200 = emaArray(closes, 200);
  const atr14 = wilderAtrArray(bars, 14);
  const rsi2 = rsiArray(closes, 2);
  const rsi14 = rsiArray(closes, 14);
  const yz21 = yangZhangSeries(bars, 21);

  const benchByDate = new Map();
  for (const b of benchBars) {
    if (b && fin(b.t) && b.c > 0) benchByDate.set(istDateStr(b.t), b.c);
  }

  const stage = new Array(n).fill('UNKNOWN');
  const sepaBull = new Int8Array(n);
  const sepaBear = new Int8Array(n);
  const rvol20 = new Float64Array(n).fill(NaN);
  const vcpRatio = new Float64Array(n).fill(NaN);
  const high52wPct = new Float64Array(n).fill(NaN);

  for (let i = 0; i < n; i++) {
    const c = closes[i];
    if (i >= 20 && bars[i].v != null) {
      let vs = 0, vc = 0;
      for (let j = i - 20; j < i; j++) {
        if (bars[j].v != null && bars[j].v > 0) { vs += bars[j].v; vc++; }
      }
      if (vc >= 10 && vs > 0) rvol20[i] = bars[i].v / (vs / vc);
    }

    // 52W High / Low strictly over trailing [Math.max(0, i-251) .. i]
    const w52Start = Math.max(0, i - 251);
    let hi52 = -Infinity, lo52 = Infinity;
    for (let j = w52Start; j <= i; j++) {
      if (bars[j].h > hi52) hi52 = bars[j].h;
      if (bars[j].l < lo52) lo52 = bars[j].l;
    }
    if (hi52 > 0) high52wPct[i] = (c / hi52) * 100;

    if (i >= 40) {
      let hi10 = -Infinity, lo10 = Infinity, hi40 = -Infinity, lo40 = Infinity;
      for (let j = i - 9; j <= i; j++) { if (bars[j].h > hi10) hi10 = bars[j].h; if (bars[j].l < lo10) lo10 = bars[j].l; }
      for (let j = i - 39; j <= i; j++) { if (bars[j].h > hi40) hi40 = bars[j].h; if (bars[j].l < lo40) lo40 = bars[j].l; }
      const r10 = c > 0 ? (hi10 - lo10) / c : 0;
      const r40 = c > 0 ? (hi40 - lo40) / c : 0;
      if (r40 > 0) vcpRatio[i] = r10 / r40;
    }

    const e50 = ema50[i], e150 = ema150[i], e200 = ema200[i];
    const e200Prev = i >= 220 ? ema200[i - 21] : NaN;
    const e150Prev = i >= 170 ? ema150[i - 20] : NaN;

    // Stan Weinstein Stage + Minervini SEPA strict causal checks
    if (fin(e50) && fin(e150)) {
      const ma200Ok = !fin(e200) || (c > e200 && e150 > e200);
      const ma200Up = !fin(e200Prev) || e200 >= e200Prev * 0.999;
      const ma150Up = !fin(e150Prev) || e150 >= e150Prev * 0.998;
      const ma200Down = !fin(e200Prev) || e200 <= e200Prev * 1.001;
      const ma150Down = !fin(e150Prev) || e150 <= e150Prev * 1.002;

      const prevWasStage2 = i > 0 && stage[i - 1] === 'STAGE_2_ADVANCING';
      const shallowDip50 = prevWasStage2 && c >= e50 * 0.985 && fin(ema50[i - 1]) && closes[i - 1] > ema50[i - 1];
      if ((c > e50 || shallowDip50) && c > e150 && e50 > e150 && ma200Ok && ma200Up) stage[i] = 'STAGE_2_ADVANCING';
      else if (c < e50 && c < e150 && e50 < e150 && ma150Down) stage[i] = 'STAGE_4_DECLINING';
      else if (c < e50 && e150 >= (e150Prev || 0) * 0.995 && c > lo52 * 1.2) stage[i] = 'STAGE_3_TOPPING';
      else stage[i] = 'STAGE_1_BASING';

      let bullScore = 0;
      if (c > e150 && (!fin(e200) || c > e200)) bullScore++;
      if (!fin(e200) || e150 > e200) bullScore++;
      if (ma200Up && ma150Up) bullScore++;
      if (e50 > e150 && (!fin(e200) || e50 > e200)) bullScore++;
      if (c > e50) bullScore++;
      if (c >= lo52 * 1.25) bullScore++;
      if (c >= hi52 * 0.75) bullScore++;
      if (fin(ema20[i]) && ema20[i] >= e50 * 0.98) bullScore++;
      sepaBull[i] = bullScore;

      let bearScore = 0;
      if (c < e150 && (!fin(e200) || c < e200)) bearScore++;
      if (!fin(e200) || e150 < e200) bearScore++;
      if (ma200Down && ma150Down) bearScore++;
      if (e50 < e150 && (!fin(e200) || e50 < e200)) bearScore++;
      if (c < e50) bearScore++;
      if (c <= hi52 * 0.80) bearScore++;
      if (c <= lo52 * 1.25) bearScore++;
      if (fin(ema20[i]) && ema20[i] <= e50 * 1.02) bearScore++;
      sepaBear[i] = bearScore;
    } else if (fin(e50)) {
      stage[i] = c > e50 ? 'STAGE_2_ADVANCING' : 'STAGE_4_DECLINING';
      sepaBull[i] = c > e50 ? 5 : 2;
      sepaBear[i] = c < e50 ? 5 : 2;
    }
  }

  return { bars, closes, ema10, ema20, ema50, ema150, ema200, atr14, rsi2, rsi14, yz21, rvol20, vcpRatio, high52wPct, stage, sepaBull, sepaBear, benchByDate };
}

function oneSidedBreakEvenP(wins, total, p0 = 0.5) {
  if (total <= 0) return 1;
  const se = Math.sqrt((p0 * (1 - p0)) / total);
  if (!(se > 0)) return 1;
  const z = ((wins / total) - p0) / se;
  if (z <= 0) return Number(clamp(1 - 0.5 * Math.exp(-0.5 * z * z), 0.5, 1).toFixed(4));
  const p = 1 / (1 + 0.2316419 * z);
  const tail = (Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)) *
    p * (0.31938153 + p * (-0.35656378 + p * (1.78147794 + p * (-1.82125598 + p * 1.33027443))));
  return clamp(Number(tail.toFixed(4)), 0.0001, 1);
}

/**
 * Strictly Causal Out-of-Sample Walk-Forward Analog Calibration.
 * Never looks ahead beyond bar i when encoding bar i's state; measures conservative triple-barrier
 * outcomes over future [i+1 .. i+H] with worst-case tie-break when High and Low both cross barriers.
 */
function runCausalWalkForward(series, curState) {
  const { bars, closes, ema20, ema50, atr14, rsi2, rvol20, stage, benchByDate } = series;
  const n = bars.length;
  const minStart = Math.min(60, Math.floor(n * 0.25));
  if (n < 90) {
    return { available: false, reason: 'At least 90 completed daily sessions are required for historical setup comparisons.' };
  }

  function stateSignature(i) {
    if (!fin(atr14[i]) || !(atr14[i] > 0) || !fin(ema20[i])) return null;
    const st = stage[i] === 'STAGE_2_ADVANCING' || stage[i] === 'STAGE_1_BASING' ? 'BULL_STRUCT'
      : stage[i] === 'STAGE_4_DECLINING' || stage[i] === 'STAGE_3_TOPPING' ? 'BEAR_STRUCT' : 'NEUT';
    const ret21 = i >= 21 ? closes[i] / closes[i - 21] - 1 : 0;
    const mom = ret21 > 0.025 ? 'UP' : ret21 < -0.025 ? 'DN' : 'FLAT';
    const stretch = fin(rsi2[i]) ? (rsi2[i] <= 20 ? 'OVERSOLD' : rsi2[i] >= 80 ? 'OVERBOUGHT' : 'MID') : 'MID';
    const vol = fin(rvol20[i]) && rvol20[i] >= 1.3 ? 'VOL' : 'NORM';
    return { st, mom, stretch, vol };
  }

  function tripleBarrierOutcome(idx, H, tpMult, slMult, isBull) {
    if (idx + H >= n) return null;
    const entry = bars[idx + 1].o;
    const atr = atr14[idx];
    if (!(entry > 0 && atr > 0)) return null;
    const tpPx = isBull ? entry + tpMult * atr : entry - tpMult * atr;
    const slPx = isBull ? entry - slMult * atr : entry + slMult * atr;
    let outcome = 0; // +1 win, -1 loss, 0 vertical expiry
    let retEnd = ((bars[idx + H].c / entry - 1) * (isBull ? 1 : -1)) * 100;
    let mfe = 0, mae = 0;
    for (let k = 1; k <= H; k++) {
      const fb = bars[idx + k];
      const fav = isBull ? (fb.h / entry - 1) * 100 : (1 - fb.l / entry) * 100;
      const adv = isBull ? (fb.l / entry - 1) * 100 : (1 - fb.h / entry) * 100;
      if (fav > mfe) mfe = fav;
      if (adv < mae) mae = adv;
      const hitTp = isBull ? fb.h >= tpPx : fb.l <= tpPx;
      const hitSl = isBull ? fb.l <= slPx : fb.h >= slPx;
      if (hitSl && hitTp) {
        const openGapWin = isBull ? fb.o >= tpPx : fb.o <= tpPx;
        outcome = openGapWin ? 1 : -1;
        retEnd = openGapWin
          ? (isBull ? (fb.o / entry - 1) : (1 - fb.o / entry)) * 100
          : (isBull ? (Math.min(fb.o, slPx) / entry - 1) : (1 - Math.max(fb.o, slPx) / entry)) * 100;
        break;
      }
      if (hitSl) {
        outcome = -1;
        retEnd = (isBull ? (Math.min(fb.o, slPx) / entry - 1) : (1 - Math.max(fb.o, slPx) / entry)) * 100;
        break;
      }
      if (hitTp) {
        outcome = 1;
        retEnd = (isBull ? (Math.max(fb.o, tpPx) / entry - 1) : (1 - Math.min(fb.o, tpPx) / entry)) * 100;
        break;
      }
    }
    const b0 = benchByDate.get(bars[idx].d);
    const bH = benchByDate.get(bars[idx + H].d);
    const benchMove = b0 > 0 && bH > 0 ? ((bH / b0 - 1) * (isBull ? 1 : -1)) * 100 : null;
    const rawCloseRet = ((bars[idx + H].c / bars[idx].c - 1) * (isBull ? 1 : -1)) * 100;
    const excessPct = benchMove != null ? rawCloseRet - benchMove : null;
    return { outcome, retEnd, rawCloseRet, excessPct, mfe, mae };
  }

  function evaluateHorizon(H, tpMult, slMult) {
    const bullMatches = [], bearMatches = [];
    const curBullMode = curState.stageBullBias;
    for (let i = minStart; i < n - H; i++) {
      const sig = stateSignature(i);
      if (!sig) continue;
      // Strict structure + momentum match; relax stretch if sample pool sparse via tier weighting
      const exactMatch = sig.st === curState.st && sig.mom === curState.mom;
      const broadMatch = sig.st === curState.st;
      if (!broadMatch) continue;
      const isOos = i >= minStart + Math.floor((n - H - minStart) * 0.65);
      const resB = tripleBarrierOutcome(i, H, tpMult, slMult, true);
      const resS = tripleBarrierOutcome(i, H, tpMult, slMult, false);
      if (resB) bullMatches.push({ ...resB, exactMatch, isOos, signalIndex: i });
      if (resS) bearMatches.push({ ...resS, exactMatch, isOos, signalIndex: i });
    }

    const breakeven = H <= 10 ? 40 : 37.5;
    const summarize = (list) => {
      const recent = [];
      let previousExit = -1;
      for (const match of list) {
        if (!match.exactMatch || !match.isOos || match.signalIndex < previousExit) continue;
        recent.push(match.retEnd - 0.5);
        previousExit = match.signalIndex + H;
      }
      const gains = recent.reduce((a, r) => a + Math.max(r, 0), 0);
      const losses = recent.reduce((a, r) => a + Math.max(-r, 0), 0);
      const heldOut = { n: recent.length,
        winRate: recent.length ? 100 * recent.filter(r => r > 0).length / recent.length : null,
        profitFactor: losses > 0 ? gains / losses : null,
        meanNetPct: recent.length ? (gains-losses)/recent.length : null };
      const exact = list.filter((x) => x.exactMatch);
      const pool = exact.length >= 15 ? exact : list;
      if (pool.length < 8) return { heldOut, n: pool.length, verified: false, winRate: null, oosWinRate: null, profitFactor: null, meanRetPct: null, meanExcessPct: null, medianMaePct: null, medianMfePct: null, pValue: 1, edgeDirScore: 0 };
      const wins = pool.filter((x) => x.outcome === 1 || (x.outcome === 0 && x.retEnd > 0)).length;
      const oos = pool.filter((x) => x.isOos);
      const oosWins = oos.filter((x) => x.outcome === 1 || (x.outcome === 0 && x.retEnd > 0)).length;
      let grossWin = 0, grossLoss = 0, retSum = 0, exSum = 0, exCnt = 0;
      const maes = [], mfes = [];
      for (const item of pool) {
        retSum += item.retEnd;
        if (item.retEnd > 0) grossWin += item.retEnd;
        else grossLoss += Math.abs(item.retEnd);
        if (item.excessPct != null) { exSum += item.excessPct; exCnt++; }
        maes.push(item.mae); mfes.push(item.mfe);
      }
      maes.sort((a, b) => a - b); mfes.sort((a, b) => a - b);
      const winRate = (wins / pool.length) * 100;
      const oosWinRate = oos.length >= 5 ? (oosWins / oos.length) * 100 : null;
      const pf = grossLoss > 0 ? grossWin / grossLoss : null;
      const pVal = oneSidedBreakEvenP(wins, pool.length, breakeven / 100);
      // Require non-overlapping net-of-cost heldOut evidence (n >= 12) instead of overlapping gross bars.
      const verified = heldOut.n >= 12 && (heldOut.profitFactor ?? 0) >= 1.12 && (heldOut.meanNetPct ?? 0) > 0 && pVal <= 0.05;
      return {
        n: pool.length,
        heldOut,
        exactN: exact.length,
        oosN: oos.length,
        verified,
        winRate: Number(winRate.toFixed(1)),
        oosWinRate: oosWinRate != null ? Number(oosWinRate.toFixed(1)) : null,
        profitFactor: pf == null ? null : Number(pf.toFixed(2)),
        meanRetPct: Number((retSum / pool.length).toFixed(2)),
        meanExcessPct: exCnt >= 5 ? Number((exSum / exCnt).toFixed(2)) : null,
        medianMaePct: Number((maes[Math.floor(maes.length / 2)] || 0).toFixed(2)),
        medianMfePct: Number((mfes[Math.floor(mfes.length / 2)] || 0).toFixed(2)),
        pValue: pVal,
      };
    };

    const longStats = summarize(bullMatches);
    const shortStats = summarize(bearMatches);
    // Directional edge vs true asymmetric breakeven & PF >= 1.0 (never rewards negative-expectancy trends!)
    const edgeDirScore = (() => {
      const lw = longStats.winRate, sw = shortStats.winRate;
      const lp = longStats.profitFactor, sp = shortStats.profitFactor;
      const lN = longStats.n || 0, sN = shortStats.n || 0;
      const lEdge = lN >= 10 && lw != null && lp != null
        ? clamp(((lw - breakeven) / 22) * 0.45 + Math.tanh((lp - 1.04) / 0.45) * 0.55, -1, 1) : 0;
      const sEdge = sN >= 10 && sw != null && sp != null
        ? clamp(((sw - breakeven) / 22) * 0.45 + Math.tanh((sp - 1.04) / 0.45) * 0.55, -1, 1) : 0;
      const raw = curBullMode > 0 ? lEdge : curBullMode < 0 ? -sEdge : (lEdge - sEdge) * 0.5;
      const sampleN = curBullMode > 0 ? lN : curBullMode < 0 ? sN : Math.min(lN, sN);
      const sampleAtten = clamp(sampleN / 22, 0.35, 1);
      return Number(clamp(raw * sampleAtten, -1, 1).toFixed(3));
    })();
    return { horizonDays: H, long: longStats, short: shortStats, directionalScore: edgeDirScore, biasDir: curBullMode };
  }

  return {
    available: true,
    tactical7d: evaluateHorizon(7, 1.5, 1.0),
    swing42d: evaluateHorizon(42, 2.5, 1.5),
  };
}

function combineWeightedPillars(pillars) {
  let wNum = 0, wDen = 0;
  const scores = [];
  for (const p of pillars) {
    if (p.available && fin(p.score)) {
      const s = clamp(p.score, -100, 100);
      wNum += p.weight * s;
      wDen += p.weight;
      scores.push(s);
    }
  }
  const coveragePct = Math.round(wDen * 100);
  if (!scores.length || wDen <= 0) {
    return { rawScore: 0, finalScore: 0, coveragePct: 0, dispersion: 0, agreementLabel: 'INSUFFICIENT_DATA', tier: 'INSUFFICIENT_DATA' };
  }
  const mean = wNum / wDen;
  let variance = 0;
  for (const s of scores) variance += (s - mean) ** 2;
  const dispersion = Math.sqrt(variance / scores.length);
  // Penalize severely conflicting pillars (> 45 std dev) and low data coverage (< 60%)
  const conflictMult = dispersion > 50 ? clamp(1 - (dispersion - 50) / 110, 0.45, 1) : 1;
  const covMult = coveragePct < 60 ? clamp(coveragePct / 60, 0.45, 1) : 1;
  const finalScore = Math.round(clamp(mean * conflictMult * covMult, -100, 100));

  const agreementLabel = scores.every((s) => s > 10) ? 'UNANIMOUS_BULLISH'
    : scores.every((s) => s < -10) ? 'UNANIMOUS_BEARISH'
      : dispersion > 52 ? 'CONFLICTING_SIGNALS'
        : Math.abs(finalScore) >= 45 ? 'HIGH_ALIGNMENT' : 'MIXED_ALIGNMENT';

  const tier = coveragePct < 40 ? 'INSUFFICIENT_DATA'
    : finalScore >= 62 && dispersion <= 45 ? 'HIGH_CONVICTION_BULLISH'
      : finalScore >= 26 ? 'MODERATELY_BULLISH'
        : finalScore <= -62 && dispersion <= 45 ? 'HIGH_CONVICTION_BEARISH'
          : finalScore <= -26 ? 'MODERATELY_BEARISH'
            : 'NEUTRAL_NO_EDGE';

  return {
    rawScore: Math.round(mean),
    finalScore,
    coveragePct,
    dispersion: Math.round(dispersion),
    agreementLabel,
    tier,
  };
}

function analyzeConvictionDossier(payload) {
  const nowMs = payload.nowMs ?? Date.now();
  const indiaTime = new Date(nowMs + IST_OFFSET);
  const afterNseClose = indiaTime.getUTCHours() * 60 + indiaTime.getUTCMinutes() >= 930;
  const foreign = /^US:|\.US$/.test(payload.symbol || '');
  const includeToday = foreign || afterNseClose;
  const bars = cleanCompletedDailyBars(payload.dailyBars || [], nowMs, includeToday);
  const benchBars = cleanCompletedDailyBars(payload.benchBars || [], nowMs, includeToday);
  if (bars.length < 30) {
    return { available: false, symbol: payload.symbol, reason: 'Fewer than 30 valid completed daily candles available.' };
  }

  const series = buildCausalSeries(bars, benchBars);
  const n = bars.length, idx = n - 1;
  const cur = bars[idx], prev = bars[idx - 1];
  const atr = fin(series.atr14[idx]) && series.atr14[idx] > 0 ? series.atr14[idx] : cur.c * 0.02;
  const atrPct = (atr / cur.c) * 100;
  const resMom = residualMomentumAt(bars, series.benchByDate, idx);
  const hv = hurstAndVrAt(bars, idx, 126);
  const stNow = series.stage[idx];
  const bullSepa = series.sepaBull[idx];
  const bearSepa = series.sepaBear[idx];
  const rvolNow = fin(series.rvol20[idx]) ? series.rvol20[idx] : null;
  const clvNow = cur.h > cur.l ? (2 * cur.c - cur.h - cur.l) / (cur.h - cur.l) : 0;
  const ret1dPct = prev?.c > 0 ? ((cur.c / prev.c - 1) * 100) : 0;
  const ret5dPct = idx >= 5 ? ((cur.c / bars[idx - 5].c - 1) * 100) : null;
  const ret21dPct = idx >= 21 ? ((cur.c / bars[idx - 21].c - 1) * 100) : null;
  const ret63dPct = idx >= 63 ? ((cur.c / bars[idx - 63].c - 1) * 100) : null;

  // Vol-managed momentum (Barroso & Santa-Clara 2015)
  const annVol = fin(series.yz21[idx]) ? series.yz21[idx] * Math.sqrt(252) * 100 : null;
  const volManagedMom = ret63dPct != null && annVol > 5 ? Number((ret63dPct / annVol).toFixed(2)) : null;

  // Intraday Structure (from genuine 15m/5m bars or live Upstox snapshot)
  const intra = Array.isArray(payload.intradayBars) ? payload.intradayBars.filter((b) => fin(b.t) && b.c > 0) : [];
  let intraVwap = null, intraOrbBias = 0, intraRvol = null, intraRangePct = null, intraSource = null;
  if (intra.length >= 6) {
    const lastDay = istDateStr(intra.at(-1).t);
    const todayBars = intra.filter((b) => istDateStr(b.t) === lastDay);
    if (todayBars.length >= 2) {
      let pv = 0, vv = 0, hi = -Infinity, lo = Infinity;
      for (const b of todayBars) {
        const tp = (b.h + b.l + b.c) / 3;
        const v = fin(b.v) && b.v > 0 ? b.v : 1;
        pv += tp * v; vv += v;
        if (b.h > hi) hi = b.h;
        if (b.l < lo) lo = b.l;
      }
      intraVwap = vv > 0 ? pv / vv : null;
      const lastIntra = todayBars.at(-1);
      const orbHi = Math.max(todayBars[0].h, todayBars[1].h);
      const orbLo = Math.min(todayBars[0].l, todayBars[1].l);
      intraOrbBias = lastIntra.c > orbHi ? 1 : lastIntra.c < orbLo ? -1 : 0;
      intraRangePct = hi > lo ? clamp(((lastIntra.c - lo) / (hi - lo)) * 100, 0, 100) : null;
      intraSource = 'Intraday 15m Session (' + lastDay + ')';
    }
  }

  // Upstox live quote book augmentation if provided
  const liveBook = payload.liveOrderBook || null;
  const vwapRef = fin(liveBook?.vwap) ? liveBook.vwap : intraVwap;
  const vwapDistPct = vwapRef > 0 ? ((cur.c - vwapRef) / vwapRef) * 100 : null;
  const rangeNowPct = fin(liveBook?.rangePosPct) ? liveBook.rangePosPct : intraRangePct;

  // Walk-forward empirical analog test
  const curState = {
    st: stNow === 'STAGE_2_ADVANCING' || stNow === 'STAGE_1_BASING' ? 'BULL_STRUCT'
      : stNow === 'STAGE_4_DECLINING' || stNow === 'STAGE_3_TOPPING' ? 'BEAR_STRUCT' : 'NEUT',
    mom: (ret21dPct ?? 0) > 2.5 ? 'UP' : (ret21dPct ?? 0) < -2.5 ? 'DN' : 'FLAT',
    stageBullBias: bullSepa >= bearSepa + 2 ? 1 : bearSepa >= bullSepa + 2 ? -1 : 0,
  };
  const walkForward = runCausalWalkForward(series, curState);

  // Pillar 1 (1–7D): Intraday Tape & Order Book Microstructure
  const pIntraday = (() => {
    const terms = [];
    if (vwapDistPct != null) terms.push({ w: 0.35, v: Math.tanh(vwapDistPct / 1.0) });
    if (rangeNowPct != null) terms.push({ w: 0.25, v: (rangeNowPct - 50) / 50 });
    terms.push({ w: 0.20, v: clamp(clvNow, -1, 1) });
    if (intraOrbBias !== 0) terms.push({ w: 0.20, v: intraOrbBias * 0.75 });
    if (fin(liveBook?.deepImbalance)) terms.push({ w: 0.25, v: clamp(liveBook.deepImbalance, -1, 1) });
    if (fin(liveBook?.weightedImbalance)) terms.push({ w: 0.15, v: clamp(liveBook.weightedImbalance, -1, 1) });
    let wn = 0, wd = 0;
    for (const t of terms) { wn += t.w * t.v; wd += t.w; }
    let intraScore = wd > 0 ? Math.round((wn / wd) * 100) : null;
    if (intraScore !== null && intraScore > 20 && fin(series.ema20[idx]) && atr > 0 && ((cur.c - series.ema20[idx]) / atr) > 2.0 && vwapDistPct > 1.2) {
      intraScore = Math.round(intraScore * 0.5);
    }
    return {
      id: 'intraday_micro',
      name: 'Intraday Tape & Microstructure',
      weight: 0.24,
      available: wd > 0,
      score: intraScore,
      detail: [
        vwapDistPct != null ? `${vwapDistPct >= 0 ? '+' : ''}${vwapDistPct.toFixed(2)}% vs VWAP` : null,
        rangeNowPct != null ? `Range ${Math.round(rangeNowPct)}%` : null,
        `Daily CLV ${clvNow >= 0 ? '+' : ''}${clvNow.toFixed(2)}`,
        liveBook?.deepImbalance != null ? `Deep Book ${(liveBook.deepImbalance * 100).toFixed(0)}%` : intraSource,
      ].filter(Boolean).join(' · '),
    };
  })();

  // Pillar 2 (1–7D): Proven V3 Short-Term Quant Trigger (Pullback Reclaim + VCP Pivot Breakout, strict overextension chase guard)
  const e20Now = series.ema20[idx], e50Now = series.ema50[idx];
  const distEma20Atr = fin(e20Now) && atr > 0 ? (cur.c - e20Now) / atr : 0;
  const barRangeAtr = atr > 0 ? (cur.h - cur.l) / atr : 1;
  const ret3dPct = idx >= 3 ? ((cur.c / bars[idx - 3].c - 1) * 100) : 0;
  let p20Hi = -Infinity, p20Lo = Infinity;
  for (let j = Math.max(0, idx - 20); j < idx; j++) {
    if (bars[j].h > p20Hi) p20Hi = bars[j].h;
    if (bars[j].l < p20Lo) p20Lo = bars[j].l;
  }
  let minRsi2_3 = 100, maxRsi2_3 = 0;
  for (let j = Math.max(0, idx - 2); j <= idx; j++) {
    if (fin(series.rsi2[j])) {
      if (series.rsi2[j] < minRsi2_3) minRsi2_3 = series.rsi2[j];
      if (series.rsi2[j] > maxRsi2_3) maxRsi2_3 = series.rsi2[j];
    }
  }
  const pShortQuant = (() => {
    const rsi14Val = series.rsi14[idx];
    const r20 = fin(series.rvol20[idx]) ? series.rvol20[idx] : 1;
    const isUptrend = stNow === 'STAGE_2_ADVANCING' || (fin(e20Now) && fin(e50Now) && cur.c > e50Now && e20Now >= e50Now);
    const isDowntrend = stNow === 'STAGE_4_DECLINING' || (fin(e20Now) && fin(e50Now) && cur.c < e50Now && e20Now <= e50Now);

    const pullbackReclaim = isUptrend && ((minRsi2_3 <= 22) || (fin(e20Now) && Math.min(cur.l, prev?.l ?? cur.l) <= e20Now * 1.015)) && cur.c > prev.c && clvNow >= 0.05 && distEma20Atr <= 1.35;
    const tightBreakout = isUptrend && cur.c > p20Hi && (prev?.c ?? cur.c) <= p20Hi && ((series.vcpRatio[idx] || 1) <= 0.65 || r20 >= 1.25) && clvNow >= 0.15 && distEma20Atr <= 1.85 && barRangeAtr <= 2.2;
    const bearRejection = isDowntrend && (maxRsi2_3 >= 72 || (fin(e20Now) && Math.max(cur.h, prev?.h ?? cur.h) >= e20Now * 0.985)) && cur.c < prev.c && clvNow <= -0.15 && distEma20Atr >= -1.4;
    const bearBreakdown = isDowntrend && cur.c < p20Lo && (prev?.c ?? cur.c) >= p20Lo && r20 >= 1.25 && clvNow <= -0.20 && distEma20Atr >= -1.8 && barRangeAtr <= 2.2;

    let score = 0;
    const notes = [];
    if (pullbackReclaim) { score += 58; notes.push(`Pullback Reclaim (RSI2 ${minRsi2_3.toFixed(0)})`); }
    else if (tightBreakout) { score += 56; notes.push(`Pivot Breakout (${r20.toFixed(1)}× vol)`); }
    else if (isUptrend && distEma20Atr >= -0.4 && distEma20Atr <= 1.25 && clvNow >= 0) { score += 28; notes.push('Healthy Uptrend Hold'); }
    if (isUptrend && fin(series.vcpRatio[idx]) && series.vcpRatio[idx] <= 0.50 && cur.c >= p20Hi * 0.96) {
      score += 18; notes.push(`Tight VCP (${(series.vcpRatio[idx] * 100).toFixed(0)}%)`);
    }
    if (distEma20Atr > 1.85 || ret3dPct > 5.8 || barRangeAtr > 2.3) {
      score += (isUptrend ? -8 : -24);
      notes.push(`Extended (+${distEma20Atr.toFixed(1)} ATR above 20EMA · wait pullback)`);
    }
    if (bearRejection) { score -= 56; notes.push('Bear Rally Rejection'); }
    else if (bearBreakdown) { score -= 52; notes.push(`Support Breakdown (${r20.toFixed(1)}× vol)`); }
    else if (isDowntrend && distEma20Atr <= 0.4 && distEma20Atr >= -1.2 && clvNow <= 0) { score -= 24; notes.push('Stage-4 Downtrend Supply'); }
    if (distEma20Atr < -1.8) { score += 32; notes.push('Oversold Bounce Risk'); }
    return {
      id: 'short_quant',
      name: 'Short-Term Quant & Trigger (1–7D)',
      weight: 0.24,
      available: true,
      score: clamp(Math.round(score), -100, 100),
      detail: notes.join(' · ') || `RSI(14) ${fin(rsi14Val) ? rsi14Val.toFixed(1) : '—'} · Dist20 ${distEma20Atr.toFixed(1)} ATR`,
    };
  })();

  // Pillar 3 (1–7D): NSE Cash Delivery & F&O OI/Options
  const deliv = payload.delivery || null;
  const futures = payload.futures || null;
  const options = payload.options || null;
  const deals = payload.deals || null;
  const pFlowsFo = (() => {
    const terms = [];
    const notes = [];
    if (deliv?.available) {
      if (fin(deliv.deliveryZScore)) terms.push({ w: 0.30, v: clamp(deliv.deliveryZScore / 2.2, -1, 1) * (ret1dPct >= 0 ? 1 : -0.7) });
      if (fin(deliv.netDeliveryBiasPct)) terms.push({ w: 0.25, v: clamp(deliv.netDeliveryBiasPct / 60, -1, 1) });
      notes.push(`Deliv ${fin(deliv.deliveryPct) ? deliv.deliveryPct.toFixed(1) + '%' : '—'} (${fin(deliv.deliveryZScore) ? (deliv.deliveryZScore >= 0 ? '+' : '') + deliv.deliveryZScore.toFixed(2) + 'σ' : '—'})`);
      if ((deliv.accumulationStreak || 0) >= 2) { terms.push({ w: 0.2, v: 0.85 }); notes.push(`${deliv.accumulationStreak}D Accum`); }
      if ((deliv.distributionStreak || 0) >= 2) { terms.push({ w: 0.2, v: -0.85 }); notes.push(`${deliv.distributionStreak}D Distrib`); }
    }
    if (futures?.regime) {
      const fMap = { 'Long buildup': 0.9, 'Short covering': 0.35, 'Long unwinding': -0.45, 'Short buildup': -0.9 };
      const fv = fMap[futures.regime] ?? 0;
      terms.push({ w: 0.35, v: fv });
      notes.push(`Fut: ${futures.regime} (OI ${fin(futures.oiChange) ? (futures.oiChange >= 0 ? '+' : '') + futures.oiChange.toFixed(1) + '%' : '—'})`);
    }
    if (options?.pcr != null) {
      const optV = clamp((options.pcr - 1.0) * 1.4, -0.8, 0.8);
      terms.push({ w: 0.20, v: optV });
      notes.push(`PCR ${options.pcr.toFixed(2)}${fin(options.maxPain) ? ' · MaxPain ₹' + Math.round(options.maxPain) : ''}`);
    }
    if (deals && fin(deals.netValueCr) && Math.abs(deals.netValueCr) >= 1) {
      terms.push({ w: 0.25, v: clamp(deals.netValueCr / 25, -1, 1) });
      notes.push(`Bulk/Block ${deals.netValueCr >= 0 ? '+' : ''}₹${deals.netValueCr.toFixed(1)} Cr`);
    }
    let wn = 0, wd = 0;
    for (const t of terms) { wn += t.w * t.v; wd += t.w; }
    return {
      id: 'flows_fo',
      name: 'NSE Delivery, F&O OI & Bulk Deals',
      weight: 0.22,
      available: wd > 0,
      score: wd > 0 ? Math.round((wn / wd) * 100) : null,
      detail: notes.join(' · ') || 'No NSE delivery or F&O data',
    };
  })();

  // Pillar 4 (5D–60D): Champion Stage & Minervini SEPA Structure (+16 leader bonus on Stage-2 SEPA>=7 near 52W High)
  const pChampion = (() => {
    const netSepa = (bullSepa - bearSepa) / 8;
    const h52 = series.high52wPct[idx];
    const h52Score = fin(h52) ? clamp((h52 - 78) / 22, -1, 1) : 0;
    const stBase = stNow === 'STAGE_2_ADVANCING' ? 0.90 : stNow === 'STAGE_1_BASING' ? 0.20 : stNow === 'STAGE_3_TOPPING' ? -0.45 : -0.85;
    let s = (stBase * 0.42 + netSepa * 0.36 + h52Score * 0.22) * 100;
    if (stNow === 'STAGE_2_ADVANCING' && bullSepa >= 7 && fin(h52) && h52 >= 88) s += 16;
    return {
      id: 'champion_structure',
      name: 'Champion Stage & SEPA (Weinstein/Minervini)',
      weight: 0.25,
      available: true,
      score: clamp(Math.round(s), -100, 100),
      detail: `${stNow.replace(/_/g, ' ')} · Bull SEPA ${bullSepa}/8 vs Bear ${bearSepa}/8 · ${fin(h52) ? h52.toFixed(1) + '% of 52W High' : '—'}`,
    };
  })();

  // Pillar 5 (5D–60D): Academic Alpha (Blitz Residual Mom, Vol-Managed Mom, Hurst)
  const pAcademic = (() => {
    const terms = [];
    const notes = [];
    if (resMom.alpha63Pct != null) {
      terms.push({ w: 0.45, v: Math.tanh(resMom.alpha63Pct / 15) });
      notes.push(`63d Res.Alpha ${resMom.alpha63Pct >= 0 ? '+' : ''}${resMom.alpha63Pct.toFixed(1)}% (β=${resMom.beta})`);
    }
    if (resMom.alpha21Pct != null) {
      terms.push({ w: 0.25, v: Math.tanh(resMom.alpha21Pct / 8) });
    }
    if (volManagedMom != null) {
      terms.push({ w: 0.30, v: Math.tanh(volManagedMom / 0.65) });
      notes.push(`Vol-Mgd ${volManagedMom >= 0 ? '+' : ''}${volManagedMom}`);
    }
    if (hv.hurst != null) {
      notes.push(`Hurst ${hv.hurst.toFixed(2)}${hv.hurst >= 0.55 ? ' (Trend)' : hv.hurst <= 0.45 ? ' (MeanRev)' : ''}`);
    }
    let wn = 0, wd = 0;
    for (const t of terms) { wn += t.w * t.v; wd += t.w; }
    // Attenuate slightly if random walk / anti-persistent Hurst for swing trend
    const hurstMult = hv.hurst != null && hv.hurst < 0.44 ? 0.72 : 1;
    return {
      id: 'academic_alpha',
      name: 'Academic Residual & Vol-Managed Alpha',
      weight: 0.20,
      available: wd > 0,
      score: wd > 0 ? Math.round((wn / wd) * 100 * hurstMult) : null,
      detail: notes.join(' · ') || 'Insufficient benchmark overlap for Residual Momentum',
    };
  })();

  // Pillar 6 (5D–60D): Fundamentals, Quality (QMJ/Novy-Marx/Piotroski), OPM Margins & India PEAD
  const prof = payload.companyProfile || null;
  let qualityScore6 = null;
  const pFundamentals = (() => {
    if (!prof?.available && !prof?.metrics) {
      return { id: 'fundamentals_pead', name: 'Fundamentals, QMJ & Earnings PEAD', weight: 0.20, available: false, score: null, detail: 'Fundamental profile unavailable' };
    }
    const m = prof.metrics || {};
    const qtrs = Array.isArray(prof.quarters) ? prof.quarters : [];
    const terms = [];
    const notes = [];
    if (fin(m.roce)) { terms.push({ w: 0.20, v: clamp((m.roce - 14) / 14, -1, 1) }); notes.push(`ROCE ${m.roce.toFixed(1)}%`); }
    if (fin(m.roe)) { terms.push({ w: 0.14, v: clamp((m.roe - 13) / 13, -1, 1) }); }
    if (fin(m.revenueGrowth)) { terms.push({ w: 0.16, v: clamp(m.revenueGrowth / 25, -1, 1) }); notes.push(`Sales ${m.revenueGrowth >= 0 ? '+' : ''}${m.revenueGrowth.toFixed(1)}%`); }
    if (fin(m.epsGrowth)) { terms.push({ w: 0.20, v: clamp(m.epsGrowth / 30, -1, 1) }); notes.push(`EPS ${m.epsGrowth >= 0 ? '+' : ''}${m.epsGrowth.toFixed(1)}%`); }
    if (fin(m.de)) { terms.push({ w: 0.12, v: clamp((0.6 - m.de) / 0.8, -1, 1) }); if (m.de > 1.5) notes.push(`High Debt D/E ${m.de.toFixed(2)}`); }
    if (fin(m.peg) && m.peg > 4.0) { terms.push({ w: 0.10, v: -0.45 }); notes.push(`Rich PEG ${m.peg.toFixed(1)}`); }
    if (qtrs.length >= 2) {
      const qLast = qtrs.at(-1), qPrev = qtrs.at(-2);
      if (fin(qLast.profit) && fin(qPrev.profit) && Math.abs(qPrev.profit) > 0) {
        const qChg = (qLast.profit - qPrev.profit) / Math.abs(qPrev.profit);
        terms.push({ w: 0.18, v: clamp(qChg * 2, -1, 1) });
      }
      const prevOpms = qtrs.slice(-4, -1).map((q) => q.opm).filter(fin);
      if (fin(qLast.opm) && prevOpms.length) {
        const opmDelta = qLast.opm - prevOpms.reduce((s, v) => s + v, 0) / prevOpms.length;
        terms.push({ w: 0.14, v: clamp(opmDelta / 3, -1, 1) });
        if (Math.abs(opmDelta) >= 1.5) notes.push(`OPM ${opmDelta >= 0 ? '+' : ''}${opmDelta.toFixed(1)}pp`);
      }
    }
    const shp = Array.isArray(prof.shareholding) ? prof.shareholding : [];
    if (shp.length >= 2) {
      const sLast = shp.at(-1), sPrev = shp.at(-2);
      const instNow = (sLast.fii || 0) + (sLast.dii || 0);
      const instPrev = (sPrev.fii || 0) + (sPrev.dii || 0);
      if (instNow > 0 || instPrev > 0) {
        const delta = instNow - instPrev;
        terms.push({ w: 0.14, v: clamp(delta / 2.5, -1, 1) });
        notes.push(`Inst QoQ ${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%`);
      }
      if (fin(sLast.promoters) && fin(sPrev.promoters)) {
        const promD = sLast.promoters - sPrev.promoters;
        if (promD <= -1.5) { terms.push({ w: 0.15, v: -0.75 }); notes.push(`Promoter Cut ${promD.toFixed(1)}%`); }
        else if (promD >= 0.3) { terms.push({ w: 0.10, v: 0.55 }); notes.push(`Promoter +${promD.toFixed(1)}%`); }
      }
    }
    const hist = Array.isArray(prof.history) ? prof.history : [];
    let q6 = 0, qChecks = 0;
    if (fin(m.roce)) { qChecks++; if (m.roce >= 15) q6++; }
    if (fin(m.de)) { qChecks++; if (m.de <= 0.75) q6++; }
    if (fin(m.revenueGrowth)) { qChecks++; if (m.revenueGrowth >= 10) q6++; }
    if (fin(m.epsGrowth)) { qChecks++; if (m.epsGrowth >= 12) q6++; }
    if (hist.length >= 1) {
      const hLast = hist.at(-1);
      if (fin(hLast.cfo)) { qChecks++; if (hLast.cfo > 0) q6++; }
      if (fin(hLast.cfo) && fin(hLast.profit)) {
        qChecks++;
        if (hLast.profit > 0 && hLast.cfo >= hLast.profit * 0.7) q6++;
        if (hLast.profit > 0 && hLast.cfo < hLast.profit * 0.5) { terms.push({ w: 0.16, v: -0.65 }); notes.push('Weak CFO/PAT'); }
      }
    }
    if (qChecks >= 3) qualityScore6 = `${q6}/${qChecks}`;
    let wn = 0, wd = 0;
    for (const t of terms) { wn += t.w * t.v; wd += t.w; }
    return {
      id: 'fundamentals_pead',
      name: 'Fundamentals, QMJ & Earnings PEAD',
      weight: 0.20,
      available: wd > 0,
      score: wd > 0 ? Math.round((wn / wd) * 100) : null,
      detail: (qualityScore6 ? `Quality ${qualityScore6} · ` : '') + (notes.join(' · ') || 'Limited fundamental coverage'),
    };
  })();

  // Pillar 7: Empirical Walk-Forward OOS Backtest (Split per Horizon)
  const pBacktestShort = {
    id: 'oos_short',
    name: 'Historical analogues (7 sessions)',
    weight: 0.16,
    available: Boolean(walkForward.available && Math.max(walkForward.tactical7d.long.n, walkForward.tactical7d.short.n) >= 10),
    score: walkForward.available ? Math.round(walkForward.tactical7d.directionalScore * 100) : null,
    detail: walkForward.available
      ? `${walkForward.tactical7d.long.n} historical matches · +1.5 ATR target / 1 ATR stop`
      : walkForward.reason,
  };
  const pBacktestSwing = {
    id: 'oos_swing',
    name: 'Historical analogues (42 sessions)',
    weight: 0.15,
    available: Boolean(walkForward.available && Math.max(walkForward.swing42d.long.n, walkForward.swing42d.short.n) >= 10),
    score: walkForward.available ? Math.round(walkForward.swing42d.directionalScore * 100) : null,
    detail: walkForward.available
      ? `${walkForward.swing42d.long.n} historical matches · +2.5 ATR target / 1.5 ATR stop`
      : walkForward.reason,
  };

  // Pillar 8: Live Financial Newspapers & NSE Filings
  const wf = payload.webAndFilings || null;
  const pWebShort = {
    id: 'web_filings',
    name: 'Live Financial Press & NSE 90D Filings',
    weight: 0.09,
    available: Boolean(wf?.available && wf.netSentiment != null),
    score: wf?.netSentiment != null ? Math.round(wf.netSentiment * 100) : null,
    detail: wf?.available
      ? `${wf.newsCount || 0} news · ${wf.filingsCount || 0} NSE filings · ${wf.bullishCatalysts || 0} bull / ${wf.bearishHazards || 0} bear catalysts`
      : 'News & corporate filings feed unavailable',
  };
  const pWebSwing = { ...pWebShort, weight: 0.05 };

  // Pillar 9: Macro Regime + Sector Rotation & NSDL FPI Flow
  const macro = payload.macro || {};
  const sectorCtx = payload.sectorContext || null;
  const pMacroSectorShort = (() => {
    const terms = [];
    const notes = [];
    if (fin(macro.niftyAboveEma50)) { terms.push({ w: 0.4, v: macro.niftyAboveEma50 ? 0.65 : -0.75 }); notes.push(`Nifty ${macro.niftyAboveEma50 ? '> 50EMA' : '< 50EMA'}`); }
    if (fin(macro.indiaVix)) { const vs = macro.indiaVix >= 22 ? -0.8 : macro.indiaVix <= 15 ? 0.45 : 0; terms.push({ w: 0.2, v: vs }); notes.push(`VIX ${macro.indiaVix.toFixed(1)}`); }
    if (fin(sectorCtx?.ret1w)) { terms.push({ w: 0.25, v: Math.tanh(sectorCtx.ret1w / 2.5) }); notes.push(`${sectorCtx.sectorName || 'Sector'} 1W ${sectorCtx.ret1w >= 0 ? '+' : ''}${sectorCtx.ret1w.toFixed(1)}%`); }
    if (fin(sectorCtx?.fpiNetCr)) { terms.push({ w: 0.15, v: Math.tanh(sectorCtx.fpiNetCr / 3000) }); }
    let wn = 0, wd = 0;
    for (const t of terms) { wn += t.w * t.v; wd += t.w; }
    return {
      id: 'macro_sector',
      name: 'Market Regime & Sector Tailwind',
      weight: 0.05,
      available: wd > 0,
      score: wd > 0 ? Math.round((wn / wd) * 100) : null,
      detail: notes.join(' · ') || 'Macro context unavailable',
    };
  })();

  const pInstSwing = {
    id: 'inst_sector_swing',
    name: 'Institutional Delivery Streaks & Sector FPI',
    weight: 0.15,
    available: Boolean(deliv?.available || sectorCtx?.fpiNetCr != null || (payload.insiders?.length)),
    score: (() => {
      const t = [];
      if (deliv?.available && fin(deliv.netDeliveryBiasPct)) t.push({ w: 0.45, v: clamp(deliv.netDeliveryBiasPct / 50, -1, 1) });
      if ((deliv?.accumulationStreak || 0) >= 2) t.push({ w: 0.12, v: 0.6 });
      if ((deliv?.distributionStreak || 0) >= 2) t.push({ w: 0.12, v: -0.65 });
      if (fin(sectorCtx?.ret1m)) t.push({ w: 0.25, v: Math.tanh(sectorCtx.ret1m / 5) });
      if (fin(sectorCtx?.fpiNetCr)) t.push({ w: 0.30, v: Math.tanh(sectorCtx.fpiNetCr / 3000) });
      let wn = 0, wd = 0;
      for (const item of t) { wn += item.w * item.v; wd += item.w; }
      return wd > 0 ? Math.round((wn / wd) * 100) : null;
    })(),
    detail: [
      deliv?.available ? `20d Bias ${fin(deliv.netDeliveryBiasPct) ? deliv.netDeliveryBiasPct.toFixed(0) + '%' : '—'}` : null,
      fin(sectorCtx?.fpiNetCr) ? `FPI Sec ${sectorCtx.fpiNetCr >= 0 ? '+' : ''}₹${Math.round(sectorCtx.fpiNetCr)} Cr` : null,
      fin(sectorCtx?.ret1m) ? `Sec 1M ${sectorCtx.ret1m >= 0 ? '+' : ''}${sectorCtx.ret1m.toFixed(1)}%` : null,
    ].filter(Boolean).join(' · ') || 'Institutional flow feed unavailable',
  };

  const shortPillars = [pIntraday, pShortQuant, pFlowsFo, pBacktestShort, pWebShort, pMacroSectorShort];
  const swingPillars = [pChampion, pAcademic, pFundamentals, pInstSwing, pBacktestSwing, pWebSwing];

  const shortSummary = combineWeightedPillars(shortPillars);
  const swingSummary = combineWeightedPillars(swingPillars);

  // V3 Empirical Self-Calibration, Market Regime Gate & Event Blackout Caps
  const calibrationCaps = [];
  let adjShort = { ...shortSummary };
  let adjSwing = { ...swingSummary };

  const weakBreadth = fin(macro.breadthAd) && macro.breadthAd < 0.85;
  const highVix = fin(macro.indiaVix) && macro.indiaVix >= 20;
  const hasMacro = macro.niftyAboveEma50 === true || macro.niftyAboveEma50 === false || fin(macro.indiaVix) || fin(macro.breadthAd);
  const regimeState = !hasMacro
    ? 'UNKNOWN'
    : (macro.niftyAboveEma50 === false && (weakBreadth || highVix))
      ? 'DEFENSIVE'
      : (macro.niftyAboveEma50 === false || (fin(macro.indiaVix) && macro.indiaVix >= 19))
        ? 'CAUTIOUS'
        : 'RISK_ON';

  const nearEvent = (payload.upcomingEvents || []).find((ev) => ev && ev.daysUntil >= 0 && ev.daysUntil <= 3) || null;
  const shpArr = Array.isArray(prof?.shareholding) ? prof.shareholding : [];
  const promCut = shpArr.length >= 2 && fin(shpArr.at(-1).promoters) && fin(shpArr.at(-2).promoters)
    ? (shpArr.at(-1).promoters - shpArr.at(-2).promoters) <= -1.5
    : false;

  const pf7Long = walkForward.available && walkForward.tactical7d.long.n >= 12 ? walkForward.tactical7d.long.profitFactor : null;
  const pf42Long = walkForward.available && walkForward.swing42d.long.n >= 12 ? walkForward.swing42d.long.profitFactor : null;
  const pf7Short = walkForward.available && walkForward.tactical7d.short.n >= 12 ? walkForward.tactical7d.short.profitFactor : null;
  const pf42Short = walkForward.available && walkForward.swing42d.short.n >= 12 ? walkForward.swing42d.short.profitFactor : null;

  if (adjShort.finalScore >= 62) {
    if (regimeState !== 'RISK_ON' || distEma20Atr > 1.85 || (pf7Long != null && pf7Long < 1.04)) {
      adjShort.finalScore = regimeState === 'DEFENSIVE' ? 52 : 56;
      adjShort.tier = 'MODERATELY_BULLISH';
      calibrationCaps.push(`Short-horizon evidence is capped (${regimeState} market regime, price extension or weak historical results).`);
    }
  }
  if (adjSwing.finalScore >= 62) {
    const resGateFail = resMom.residualT != null && resMom.residualT < 0.7;
    if (regimeState !== 'RISK_ON' || resGateFail || (pf42Long != null && pf42Long < 1.05) || promCut) {
      adjSwing.finalScore = regimeState === 'DEFENSIVE' || promCut ? 50 : 56;
      adjSwing.tier = 'MODERATELY_BULLISH';
      calibrationCaps.push(promCut
        ? 'Positional score capped due to recent promoter stake reduction (>= 1.5%).'
        : `Positional evidence is capped (${regimeState} market regime, weak residual momentum or weak historical results).`);
    }
  }
  if (nearEvent) {
    if (Math.abs(adjShort.finalScore) > 55) {
      adjShort.finalScore = adjShort.finalScore > 0 ? 55 : -55;
      adjShort.tier = adjShort.finalScore > 0 ? 'MODERATELY_BULLISH' : 'MODERATELY_BEARISH';
    }
    if (Math.abs(adjSwing.finalScore) > 55) {
      adjSwing.finalScore = adjSwing.finalScore > 0 ? 55 : -55;
      adjSwing.tier = adjSwing.finalScore > 0 ? 'MODERATELY_BULLISH' : 'MODERATELY_BEARISH';
    }
    calibrationCaps.push(`Event Blackout (${nearEvent.purpose || 'Corporate Event'} in ${nearEvent.daysUntil}d) — high-conviction entries capped.`);
  }
  const shortable7d = (pf7Short == null || pf7Short >= 1.05) && distEma20Atr >= -1.8;
  const shortable42d = pf42Short != null && pf42Short >= 1.08 && distEma20Atr >= -1.8 && macro.niftyAboveEma50 !== true;

  // Explicit Execution Plans for Both Horizons (strictly aligned with tier >= 26 / <= -26)
  const buildPlan = (summary, tpMult, slMult, horizonName, isShortable) => {
    const isBear = summary.finalScore <= -26;
    const isBull = summary.finalScore >= 26;
    if (!isBull && !isBear) {
      return { horizonName, direction: 'NEUTRAL / STAND ASIDE', entry: cur.c, stopLoss: null, target1: null, target2: null, riskReward: null, risk1PctShares: null, invalidation: 'Score inside neutral noise band (-25 to +25); wait for multi-pillar convergence before committing risk.' };
    }
    const dir = isBull ? 'BULLISH' : (isShortable ? 'BEARISH (SHORTABLE)' : 'BEARISH · AVOID LONGS');
    const entry = Number(cur.c.toFixed(2));
    const stopLoss = Number((isBull ? cur.c - slMult * atr : cur.c + slMult * atr).toFixed(2));
    const target1 = Number((isBull ? cur.c + tpMult * 0.7 * atr : cur.c - tpMult * 0.7 * atr).toFixed(2));
    const target2 = Number((isBull ? cur.c + tpMult * 1.25 * atr : cur.c - tpMult * 1.25 * atr).toFixed(2));
    const risk = Math.abs(entry - stopLoss);
    const rr = risk > 0 ? Number((Math.abs(target2 - entry) / risk).toFixed(2)) : null;
    const risk1PctShares = risk > 0 ? Math.max(1, Math.floor(5000 / risk)) : null; // 1% risk on Rs 5,00,000 ref capital
    const vwapStopHint = vwapRef > 0 ? ` or sustained break ${isBull ? 'below' : 'above'} VWAP ₹${vwapRef.toFixed(2)}` : '';
    return {
      horizonName,
      direction: dir,
      entry,
      stopLoss,
      target1,
      target2,
      riskReward: rr,
      risk1PctShares,
      invalidation: `Thesis invalidates on ${isBull ? 'close below' : 'close above'} ₹${stopLoss}${vwapStopHint}.`,
    };
  };

  // Literature & Champion Rulebook Checklist
  const literatureChecklist = [
    { source: 'Stan Weinstein (Stage Analysis)', status: stNow === 'STAGE_2_ADVANCING' ? 'PASS' : stNow === 'STAGE_4_DECLINING' ? 'BEAR' : 'NEUTRAL', evidence: stNow.replace(/_/g, ' ') },
    { source: 'Mark Minervini SEPA Trend Template', status: bullSepa >= 6 ? 'PASS' : bearSepa >= 6 ? 'BEAR' : 'NEUTRAL', evidence: `Bull ${bullSepa}/8 · Bear ${bearSepa}/8 · VCP ${fin(series.vcpRatio[idx]) ? (series.vcpRatio[idx] * 100).toFixed(0) + '%' : '—'}` },
    { source: 'Blitz et al. (2011) Residual Momentum', status: resMom.residualT >= 1.5 ? 'PASS' : resMom.residualT <= -1.5 ? 'BEAR' : 'NEUTRAL', evidence: `63d α ${resMom.alpha63Pct ?? '—'}% · t-stat ${resMom.residualT ?? '—'}` },
    { source: 'George & Hwang (2004) 52W High Anchor', status: (series.high52wPct[idx] || 0) >= 85 ? 'PASS' : (series.high52wPct[idx] || 100) <= 65 ? 'BEAR' : 'NEUTRAL', evidence: `${fin(series.high52wPct[idx]) ? series.high52wPct[idx].toFixed(1) + '% of 52W High' : '—'}` },
    { source: 'Barroso & Santa-Clara Vol-Managed Mom', status: volManagedMom >= 0.45 ? 'PASS' : volManagedMom <= -0.45 ? 'BEAR' : 'NEUTRAL', evidence: `Vol-scaled ${volManagedMom ?? '—'} (AnnVol ${annVol ? annVol.toFixed(1) + '%' : '—'})` },
    { source: 'Asness QMJ / Novy-Marx & India PEAD', status: (pFundamentals.score ?? 0) >= 25 ? 'PASS' : (pFundamentals.score ?? 0) <= -25 ? 'BEAR' : 'NEUTRAL', evidence: pFundamentals.detail },
    { source: 'Cont–Kukanov–Stoikov & NSE Delivery Z', status: (pFlowsFo.score ?? 0) >= 25 ? 'PASS' : (pFlowsFo.score ?? 0) <= -25 ? 'BEAR' : 'NEUTRAL', evidence: pFlowsFo.detail },
    { source: 'López de Prado OOS Triple-Barrier', status: walkForward.available && (walkForward.swing42d.long.verified || walkForward.swing42d.short.verified) ? ((walkForward.swing42d.directionalScore || 0) >= 0 ? 'PASS' : 'BEAR') : 'NEUTRAL', evidence: pBacktestSwing.detail },
  ];

  // Existing-Holder Position Guidance & Entry Timing Guard (prevents 2-day whipsaw panic-sells)
  const entryGuard = (distEma20Atr > 1.85 || ret3dPct > 5.8)
    ? 'OVEREXTENDED_WAIT_PULLBACK'
    : distEma20Atr < -1.8
      ? 'OVERSOLD_BOUNCE_RISK'
      : 'OK';

  const holderGuidance = (() => {
    const hist = Array.isArray(payload.signalHistory) ? payload.signalHistory : [];
    const recentPrior = hist.filter((h) => h && h.session_date && h.session_date < cur.d && Array.isArray(h.scores)).slice(-5);
    const barByDate = new Map(bars.map((b) => [b.d, b]));
    let lastStrong = null;
    for (let i = recentPrior.length - 1; i >= 0; i--) {
      const h = recentPrior[i];
      const sh = fin(h.scores[0]) ? h.scores[0] : 0;
      const sw = fin(h.scores[1]) ? h.scores[1] : 0;
      if (sh >= 60 || sw >= 60) { lastStrong = { side: 'BULLISH', date: h.session_date, shortScore: sh, swingScore: sw }; break; }
      if (sh <= -60 || sw <= -60) { lastStrong = { side: 'BEARISH', date: h.session_date, shortScore: sh, swingScore: sw }; break; }
    }
    if (!lastStrong) {
      return { status: 'NONE', side: null, signalDate: null, signalClose: null, stopLoss: null, drawdownPct: null, message: null };
    }
    const sigBar = barByDate.get(lastStrong.date);
    const sigClose = sigBar?.c > 0 ? sigBar.c : cur.c;
    const isBullSig = lastStrong.side === 'BULLISH';
    const stopFloor = Number((isBullSig ? sigClose - 1.5 * atr : sigClose + 1.5 * atr).toFixed(2));
    const pnlPct = Number((((cur.c / sigClose - 1) * (isBullSig ? 1 : -1)) * 100).toFixed(2));
    const stillAligned = isBullSig ? (adjSwing.finalScore >= 26 && adjShort.finalScore >= 0) : (adjSwing.finalScore <= -26 && adjShort.finalScore <= 0);
    const stopBroken = isBullSig ? cur.c <= stopFloor : cur.c >= stopFloor;
    if (stopBroken) {
      return {
        status: 'THESIS_INVALIDATED',
        side: lastStrong.side,
        signalDate: lastStrong.date,
        signalClose: Number(sigClose.toFixed(2)),
        stopLoss: stopFloor,
        drawdownPct: pnlPct,
        message: `Closed ${isBullSig ? 'below' : 'above'} structural stop ₹${stopFloor} for the ${lastStrong.date} ${lastStrong.side.toLowerCase()} signal — exit to protect capital.`,
      };
    }
    if (!stillAligned) {
      return {
        status: 'HOLD_PULLBACK',
        side: lastStrong.side,
        signalDate: lastStrong.date,
        signalClose: Number(sigClose.toFixed(2)),
        stopLoss: stopFloor,
        drawdownPct: pnlPct,
        message: `Recent ${lastStrong.side.toLowerCase()} signal (${lastStrong.date}) is still above its structural stop (₹${stopFloor}). Hold existing position with stop at ₹${stopFloor}; pause fresh entries until alignment returns.`,
      };
    }
    return {
      status: 'ACTIVE_ALIGNED',
      side: lastStrong.side,
      signalDate: lastStrong.date,
      signalClose: Number(sigClose.toFixed(2)),
      stopLoss: stopFloor,
      drawdownPct: pnlPct,
      message: `${lastStrong.side} thesis from ${lastStrong.date} remains active; trail structural stop at ₹${stopFloor}.`,
    };
  })();

  const positionSizing = nearEvent || holderGuidance.status === 'THESIS_INVALIDATED'
    ? 'ZERO_STAND_ASIDE'
    : holderGuidance.status === 'HOLD_PULLBACK'
      ? 'HOLD_EXISTING_ONLY'
      : (adjShort.finalScore >= 26 && adjSwing.finalScore >= 26)
        ? (regimeState === 'RISK_ON' && entryGuard === 'OK' && !promCut ? 'FULL_1_0R' : 'HALF_0_5R')
        : (adjSwing.finalScore >= 26 && regimeState === 'RISK_ON' && entryGuard === 'OK')
          ? 'HALF_0_5R'
          : 'ZERO_STAND_ASIDE';

  // Kill-switch Risk Warnings & Executive Thesis Summary
  const killSwitches = [...calibrationCaps];
  if (entryGuard === 'OVEREXTENDED_WAIT_PULLBACK' && (adjShort.finalScore >= 26 || adjSwing.finalScore >= 26)) {
    killSwitches.push(`Price is extended (+${distEma20Atr.toFixed(1)} ATR above 20 EMA) — wait for a pullback rather than chasing.`);
  }
  if (holderGuidance.status === 'HOLD_PULLBACK' || holderGuidance.status === 'THESIS_INVALIDATED') {
    killSwitches.push(holderGuidance.message);
  }
  if ((payload.upcomingEvents || []).some((ev) => ev.daysUntil >= 0 && ev.daysUntil <= 7)) {
    const ev = payload.upcomingEvents.find((e) => e.daysUntil >= 0 && e.daysUntil <= 7);
    killSwitches.push(`Upcoming Corporate Event in ${ev.daysUntil}d (${ev.purpose || 'Board Meeting'} on ${ev.displayDate || ev.date}) — overnight gap risk elevated.`);
  }
  if ((wf?.bearishHazards || 0) > 0) {
    killSwitches.push(`${wf.bearishHazards} bearish regulatory/press flag(s) detected in recent news/NSE filings — inspect the News & Filings ledger below.`);
  }
  if (adjShort.dispersion > 48 || adjSwing.dispersion > 48) {
    killSwitches.push('Audit inputs disagree across price, flows, fundamentals or historical evidence.');
  }
  if (walkForward.available && walkForward.tactical7d.long.n < 12) {
    killSwitches.push('Fewer than 12 historical matches for the current 7-session setup.');
  }
  if (annVol && annVol > 52) {
    killSwitches.push(`Elevated annualized Yang–Zhang volatility (${annVol.toFixed(1)}%).`);
  }

  const allPillars = [...shortPillars, ...swingPillars];
  const bullishDrivers = allPillars.filter((p) => p.available && p.score >= 25).sort((a, b) => b.score - a.score).slice(0, 4).map((p) => `${p.name} (+${p.score}): ${p.detail}`);
  const bearishDrivers = allPillars.filter((p) => p.available && p.score <= -25).sort((a, b) => a.score - b.score).slice(0, 4).map((p) => `${p.name} (${p.score}): ${p.detail}`);

  return {
    available: true,
    symbol: payload.symbol,
    companyName: prof?.name || payload.symbol,
    asOfDate: cur.d,
    publishedHistory:payload.signalHistory?.slice(-90) || [],
    exchangeBars:payload.officialBars?.slice(-150) || [],
    completedSessions:payload.evidenceCalendar?.slice(-150) || [],
    cohortEvidence: payload.cohortEvidence || null,
    forwardEvidence: evaluatePublishedSignals(payload.signalHistory, payload.officialBars || [], (payload.evidenceCalendar || []).map(d=>({d}))),
    bearishEvidence: evaluatePublishedSignals(payload.signalHistory, payload.officialBars || [], (payload.evidenceCalendar || []).map(d=>({d})), -1),
    lastPrice: Number(cur.c.toFixed(2)),
    dayChangePct: Number(ret1dPct.toFixed(2)),
    returns: { d1: Number(ret1dPct.toFixed(2)), d5: ret5dPct != null ? Number(ret5dPct.toFixed(2)) : null, d21: ret21dPct != null ? Number(ret21dPct.toFixed(2)) : null, d63: ret63dPct != null ? Number(ret63dPct.toFixed(2)) : null },
    indicators: {
      stage: stNow,
      sepaBull: bullSepa,
      sepaBear: bearSepa,
      qualityGrade: qualityScore6,
      distEma20Atr: Number(distEma20Atr.toFixed(2)),
      atr14: Number(atr.toFixed(2)),
      atrPct: Number(atrPct.toFixed(2)),
      rsi2: fin(series.rsi2[idx]) ? Number(series.rsi2[idx].toFixed(1)) : null,
      rsi14: fin(series.rsi14[idx]) ? Number(series.rsi14[idx].toFixed(1)) : null,
      rvol20: rvolNow != null ? Number(rvolNow.toFixed(2)) : null,
      vcpRatio: fin(series.vcpRatio[idx]) ? Number(series.vcpRatio[idx].toFixed(2)) : null,
      high52wPct: fin(series.high52wPct[idx]) ? Number(series.high52wPct[idx].toFixed(1)) : null,
      hurst: hv.hurst,
      vr5: hv.vr5,
      beta: resMom.beta,
      alpha21Pct: resMom.alpha21Pct,
      alpha63Pct: resMom.alpha63Pct,
      residualT: resMom.residualT,
      volManagedMom,
      annVolPct: annVol != null ? Number(annVol.toFixed(1)) : null,
      vwap: vwapRef != null ? Number(vwapRef.toFixed(2)) : null,
      vwapDistPct: vwapDistPct != null ? Number(vwapDistPct.toFixed(2)) : null,
    },
    shortTerm: {
      horizonLabel: 'Intraday / 1D–7D',
      summary: adjShort,
      pillars: shortPillars,
      plan: buildPlan(adjShort, 1.5, 1.0, 'Intraday / 1D–7D', shortable7d),
    },
    swingTerm: {
      horizonLabel: 'Positional / 5D–60D (1–2M)',
      summary: adjSwing,
      pillars: swingPillars,
      plan: buildPlan(adjSwing, 2.5, 1.5, 'Positional / 5D–60D', shortable42d),
    },
    dualAgreement:
      adjShort.finalScore >= 26 && adjSwing.finalScore >= 26 ? 'STRONG_DUAL_BULLISH'
        : adjShort.finalScore <= -26 && adjSwing.finalScore <= -26 ? 'STRONG_DUAL_BEARISH'
          : (adjShort.finalScore >= 26 && adjSwing.finalScore <= -26) || (adjShort.finalScore <= -26 && adjSwing.finalScore >= 26) ? 'HORIZON_DIVERGENCE'
            : 'SELECTIVE_BIAS',
    regimeState,
    entryGuard,
    positionSizing,
    holderGuidance,
    bullishDrivers,
    bearishDrivers,
    walkForward,
    literatureChecklist,
    killSwitches,
    webAndFilings: wf,
    companyProfile: prof,
    delivery: deliv,
    futures,
    options,
    deals,
    upcomingEvents: payload.upcomingEvents || [],
    sectorContext: sectorCtx,
    macro,
    liveOrderBook: liveBook,
    computedAt: new Date(nowMs).toISOString(),
  };
}

/**
 * Full All-India NSE Universe (~2,357 stocks) Dual-Horizon Screener.
 * Ranks every liquid equity honestly on Intraday/1D–7D AND 5D–60D (1–2 Months) Conviction.
 */
function screenConvictionUniverse({ scanRows = [], futuresMap = {}, dealsMap = {}, sectorBySymbol = {}, capRanks = {}, upstoxRows = {}, closeMap = {}, week52Map = {}, macro = {}, priorHistoryBySymbol = {}, evMap = {} }) {
  const weakBreadth = fin(macro?.breadthAd) && macro.breadthAd < 0.85;
  const highVix = fin(macro?.indiaVix) && macro.indiaVix >= 20;
  const hasMacro = macro?.niftyAboveEma50 === true || macro?.niftyAboveEma50 === false || fin(macro?.indiaVix) || fin(macro?.breadthAd);
  const regimeState = !hasMacro
    ? 'UNKNOWN'
    : (macro?.niftyAboveEma50 === false && (weakBreadth || highVix))
      ? 'DEFENSIVE'
      : (macro?.niftyAboveEma50 === false || (fin(macro?.indiaVix) && macro.indiaVix >= 19))
        ? 'CAUTIOUS'
        : 'RISK_ON';
  const macroMult = regimeState === 'DEFENSIVE' ? 0.72 : regimeState === 'CAUTIOUS' ? 0.85 : 1;
  const biasOf = (score) => score >= 25 ? 'BULLISH' : score <= -25 ? 'BEARISH' : 'NEUTRAL';
  const results = [];

  for (const r of scanRows) {
    if (!r || !r.symbol || !r.available) continue;
    const turnCr = fin(r.turnover) ? r.turnover / 100 : 0;
    if (!(turnCr > 0) || !fin(r.change)) continue;

    const fut = futuresMap[r.symbol] || null;
    const deal = dealsMap[r.symbol] || null;
    const sec = sectorBySymbol[r.symbol] || null;
    const uBook = upstoxRows[r.symbol] || null;
    const w52 = week52Map[r.symbol] || null;
    const closePx = fin(closeMap[r.symbol]) ? closeMap[r.symbol] : (r.close ?? null);
    const from52wHighPct = closePx > 0 && w52?.high > 0 ? Number((((closePx / w52.high) - 1) * 100).toFixed(1)) : null;
    const rank = capRanks[r.symbol] || null;
    const cap = Number.isInteger(rank) ? (rank <= 100 ? 'large' : rank <= 250 ? 'mid' : 'small') : 'unclassified';

    const chg = fin(r.change) ? r.change : 0;
    const relTurn = fin(r.relativeTurnover) ? r.relativeTurnover : 1;
    const delZ = fin(r.deliveryZScore) ? r.deliveryZScore : 0;
    const delPct = fin(r.deliveryPct) ? r.deliveryPct : 0;
    const biasPct = fin(r.netDeliveryBiasPct) ? r.netDeliveryBiasPct : 0;
    const accum = r.accumulationStreak || 0;
    const dist = r.distributionStreak || 0;

    // 1. Tactical Intraday / 1D–7D Score (-100 to +100)
    let short = 0;
    const shortReasons = [];
    if (relTurn >= 1.25 && chg > 0.6) {
      short += clamp((relTurn - 1) * 14, 0, 26) + (delPct >= 42 ? 16 : 6);
      shortReasons.push(`${chg.toFixed(1)}% on ${relTurn.toFixed(1)}× vol`);
    } else if (relTurn >= 1.25 && chg < -0.6) {
      short -= clamp((relTurn - 1) * 14, 0, 26) + (delPct >= 38 ? 14 : 6);
      shortReasons.push(`${chg.toFixed(1)}% drop on ${relTurn.toFixed(1)}× vol`);
    } else if (chg >= 2.0 && delPct >= 48) {
      short += 16;
      shortReasons.push(`${chg.toFixed(1)}% high-deliv (${delPct.toFixed(0)}%)`);
    } else if (chg <= -2.0 && delPct >= 45) {
      short -= 16;
      shortReasons.push(`${chg.toFixed(1)}% supply (${delPct.toFixed(0)}%)`);
    }
    if (accum >= 2 && chg > 0) short += Math.min(14, accum * 4);
    else if (dist >= 2 && chg < 0) short -= Math.min(14, dist * 4);
    // Avoid extreme blow-off chase > +8% in single day unless high delivery
    if (chg >= 8.5 && delPct < 45) { short -= 14; shortReasons.push('Extended spike'); }
    if (Math.abs(delZ) >= 0.7) {
      const zSigned = clamp(delZ / 2.2, -1, 1) * (chg >= 0 ? 22 : -22);
      short += zSigned;
      if (Math.abs(delZ) >= 1.0) shortReasons.push(`Del Z ${delZ >= 0 ? '+' : ''}${delZ.toFixed(1)}σ`);
    }
    if (fut?.regime === 'Long buildup') { short += 22; shortReasons.push('Fut Long Buildup'); }
    else if (fut?.regime === 'Short buildup') { short -= 24; shortReasons.push('Fut Short Buildup'); }
    else if (fut?.regime === 'Short covering') { short += 10; shortReasons.push('Short Covering'); }
    else if (fut?.regime === 'Long unwinding') { short -= 12; shortReasons.push('Long Unwinding'); }

    if (deal && fin(deal.netValueCr) && Math.abs(deal.netValueCr) >= 1) {
      short += clamp(deal.netValueCr * 1.2, -16, 16);
      shortReasons.push(`Deals ${deal.netValueCr >= 0 ? '+' : ''}₹${deal.netValueCr.toFixed(0)} Cr`);
    }
    if (uBook && fin(uBook.structScore)) {
      short += clamp(uBook.structScore * 0.25, -24, 24);
      if (Math.abs(uBook.structScore) >= 25) shortReasons.push(`Live Hold ${uBook.structScore >= 0 ? '+' : ''}${uBook.structScore}`);
    }
    let shortScore = clamp(Math.round(short * (short > 0 ? macroMult : 1)), -100, 100);

    // 2. Positional 5D–60D (1–2M) Score with George & Hwang 52W High Leadership, EWMA smoothing & hysteresis!
    let swing = 0;
    const swingReasons = [];
    swing += clamp((biasPct / 50) * 32, -32, 32);
    if (Math.abs(biasPct) >= 5) swingReasons.push(`Signed delivery proxy ${biasPct > 0 ? '+' : ''}${biasPct.toFixed(0)}%`);
    if (accum >= 2) { swing += Math.min(14, accum * 4); swingReasons.push(`${accum}D Accum Streak`); }
    if (dist >= 2) { swing -= Math.min(14, dist * 4); swingReasons.push(`${dist}D Distrib Streak`); }
    if (delPct >= 52 && chg >= 0) { swing += 8; swingReasons.push(`${delPct.toFixed(0)}% Deliv`); }
    else if (r.flowRegime === 'DISTRIBUTION_WARNING') { swing -= 10; swingReasons.push('Distrib Pressure'); }
    if (from52wHighPct != null) {
      if (from52wHighPct >= -12) { swing += 22; swingReasons.push(`${from52wHighPct.toFixed(0)}% off 52W Hi (Leader)`); }
      else if (from52wHighPct <= -40) { swing -= 18; swingReasons.push(`${from52wHighPct.toFixed(0)}% below 52W Hi`); }
    }
    if (sec && fin(sec.ret1m)) {
      swing += clamp(sec.ret1m * 1.5, -14, 14);
      if (Math.abs(sec.ret1m) >= 2) swingReasons.push(`Sec 1M ${sec.ret1m >= 0 ? '+' : ''}${sec.ret1m.toFixed(1)}%`);
    }
    if (sec && fin(sec.fpiNetCr)) swing += clamp(sec.fpiNetCr / 300, -10, 10);
    const rawSwingScore = clamp(Math.round(swing * (swing > 0 ? macroMult : 1)), -100, 100);

    // EWMA smoothing over prior 5 sessions (prevents 1–2 day positional whipsaws while reacting to true shocks)
    const symHist = Array.isArray(priorHistoryBySymbol[r.symbol]) ? priorHistoryBySymbol[r.symbol] : [];
    let swingScore = rawSwingScore;
    let recentPeakSwing = null;
    if (symHist.length) {
      let emaSwing = null;
      for (const h of symHist) {
        const hs = Array.isArray(h) ? h[1] : null;
        if (fin(hs)) {
          emaSwing = emaSwing == null ? hs : (0.25 * hs + 0.75 * emaSwing);
          if (recentPeakSwing == null || hs > recentPeakSwing) recentPeakSwing = hs;
        }
      }
      if (emaSwing != null) {
        const isShock = chg <= -4.5 && relTurn >= 1.5;
        const alpha = isShock ? 0.55 : 0.25;
        swingScore = clamp(Math.round(alpha * rawSwingScore + (1 - alpha) * emaSwing), -100, 100);
      }
    }

    // Event Blackout & Liquidity Trap Vetoes
    const evs = Array.isArray(evMap[r.symbol]) ? evMap[r.symbol] : [];
    const nearEv = evs.find((e) => e && e.daysUntil >= 0 && e.daysUntil <= 3) || null;
    if (nearEv) {
      shortScore = clamp(shortScore, -55, 55);
      swingScore = clamp(swingScore, -55, 55);
      shortReasons.unshift(`Event Blackout (${nearEv.daysUntil}d)`);
      swingReasons.unshift(`Event Blackout (${nearEv.daysUntil}d)`);
    }
    if (turnCr < 10) {
      shortScore = clamp(shortScore, -50, 50);
      swingScore = clamp(swingScore, -50, 50);
    }
    if (regimeState === 'DEFENSIVE' && swingScore > 54) swingScore = 54;
    if (regimeState === 'DEFENSIVE' && shortScore > 54) shortScore = 54;

    const dualScore = Math.round(0.5 * shortScore + 0.5 * swingScore);
    const shortBias = biasOf(shortScore);

    // Asymmetric hysteresis on positional bias: require passing through NEUTRAL instead of flipping overnight
    const prevSwingVal = symHist.length && Array.isArray(symHist.at(-1)) && fin(symHist.at(-1)[1]) ? symHist.at(-1)[1] : null;
    const prevSwingBias = prevSwingVal != null ? biasOf(prevSwingVal) : null;
    let swingBias;
    if (prevSwingBias === 'BULLISH') {
      swingBias = swingScore >= 15 ? 'BULLISH' : 'NEUTRAL';
    } else if (prevSwingBias === 'BEARISH') {
      swingBias = swingScore <= -15 ? 'BEARISH' : 'NEUTRAL';
    } else {
      swingBias = biasOf(swingScore);
    }
    const dualAligned = shortBias === swingBias && shortBias !== 'NEUTRAL';
    const entryStatus = nearEv
      ? 'EVENT_BLACKOUT'
      : chg >= 5.5
        ? 'EXTENDED_WAIT'
        : (recentPeakSwing != null && recentPeakSwing >= 55 && swingScore >= 0 && swingScore < 25)
          ? 'PULLBACK_HOLD'
          : turnCr < 10
            ? 'LOW_LIQUIDITY'
            : (dualAligned && swingBias === 'BULLISH')
              ? 'READY_BULLISH'
              : (dualAligned && swingBias === 'BEARISH')
                ? 'AVOID_BEARISH'
                : 'WATCH';
    const positionSizing = entryStatus === 'EVENT_BLACKOUT' || entryStatus === 'LOW_LIQUIDITY'
      ? 'ZERO_STAND_ASIDE'
      : entryStatus === 'PULLBACK_HOLD'
        ? 'HOLD_EXISTING_ONLY'
        : (entryStatus === 'READY_BULLISH' && regimeState === 'RISK_ON')
          ? 'FULL_1_0R'
          : (entryStatus === 'READY_BULLISH' || (swingBias === 'BULLISH' && regimeState === 'RISK_ON'))
            ? 'HALF_0_5R'
            : 'ZERO_STAND_ASIDE';

    results.push({
      symbol: r.symbol,
      cap,
      capRank: rank,
      sector: sec?.sectorName || null,
      close: closePx,
      from52wHighPct,
      change: r.change ?? null,
      turnoverCr: Number(turnCr.toFixed(2)),
      relativeTurnover: r.relativeTurnover ?? null,
      deliveryPct: r.deliveryPct ?? null,
      deliveryZScore: r.deliveryZScore ?? null,
      accumulationStreak: accum,
      distributionStreak: dist,
      flowRegime: r.flowRegime || 'NEUTRAL',
      futuresRegime: fut?.regime || null,
      futuresOiDelta: fut?.oiChange ?? null,
      dealNetCr: deal?.netValueCr ?? null,
      shortScore,
      swingScore,
      rawSwingScore,
      dualScore,
      dualAligned,
      shortBias,
      swingBias,
      entryStatus,
      positionSizing,
      regimeState,
      shortReasons: shortReasons.slice(0, 3),
      swingReasons: swingReasons.slice(0, 3),
    });
  }

  return results;
}

module.exports = {
  cleanCompletedDailyBars,
  buildCausalSeries,
  runCausalWalkForward,
  analyzeConvictionDossier,
  screenConvictionUniverse,
  combineWeightedPillars,
};
