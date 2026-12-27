/**
 * EQUORA — Global Breakout & Pullback Confirmation Empirical Research Script
 * Tests institutional statistical/econometric breakout & pullback models on real 5y NSE daily histories
 * using strict causal feature calculation and chronological 60/40 purged out-of-sample evaluation.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const Public = require('../worker-src/cloud/public-data.cjs');
const Basis = require('../worker-src/cloud/basis.cjs');
const Analytics = require('../worker-src/cloud/analytics.cjs');
const Quant = require('../worker-src/cloud/quant.cjs');
const { completedHistory } = require('../worker-src/lib/completed-history.cjs');
const Cond = require('../worker-src/oracle/oracle-conditional.cjs');
const Cost = require('../worker-src/oracle/oracle-cost.cjs');

const SYMBOLS = [
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'LT', 'BHARTIARTL',
  'SUNPHARMA', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'TITAN', 'WIPRO', 'HAL', 'BEL',
  'TRENT', 'NTPC',
];

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

// 1. Yang-Zhang 21d causal series
function yangZhangSeries(bars, w = 21) {
  const n = bars.length;
  const out = new Float64Array(n).fill(NaN);
  const k = 0.34 / (1.34 + (w + 1) / (w - 1));
  for (let i = w; i < n; i++) {
    let so = 0, sc = 0, srs = 0, mo = 0, mc = 0, cnt = 0;
    const os = [], cs = [];
    for (let j = i - w + 1; j <= i; j++) {
      const b = bars[j], p = bars[j - 1];
      if (!(b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0 && p.c > 0)) continue;
      const uo = Math.log(b.o / p.c);
      const uc = Math.log(b.c / b.o);
      const rs = Math.log(b.h / b.c) * Math.log(b.h / b.o) + Math.log(b.l / b.c) * Math.log(b.l / b.o);
      os.push(uo); cs.push(uc);
      mo += uo; mc += uc; srs += rs; cnt++;
    }
    if (cnt < 12) continue;
    mo /= cnt; mc /= cnt;
    for (let m = 0; m < cnt; m++) {
      so += (os[m] - mo) ** 2;
      sc += (cs[m] - mc) ** 2;
    }
    const vo = so / (cnt - 1);
    const vc = sc / (cnt - 1);
    const vrs = srs / cnt;
    out[i] = Math.sqrt(Math.max(1e-9, vo + k * vc + (1 - k) * vrs)); // daily decimal std
  }
  return out;
}

// 2. Shiryaev-Roberts (SR) + Page-Hinkley sequential change-point detection on standardized returns
function sequentialChangePointSeries(bars, yzDaily) {
  const n = bars.length;
  const srProb = new Float64Array(n).fill(0);
  const phStat = new Float64Array(n).fill(0);
  const srRaw = new Float64Array(n).fill(0);

  let R = 0;
  let m = 0, mMin = 0;
  const theta1 = 0.55; // Post-breakout drift SNR ~ 0.55 sigma/day
  const delta = 0.20;  // Tolerance slack
  let runMean = 0, runN = 0;

  for (let i = 30; i < n; i++) {
    const r = Math.log(bars[i].c / bars[i - 1].c);
    const sig = finite(yzDaily[i - 1]) ? Math.max(0.004, yzDaily[i - 1]) : 0.015;
    const z = Math.max(-4, Math.min(4, r / sig));

    // Exponentially weighted pre-change baseline mean for Page-Hinkley
    runN++;
    runMean = runN === 1 ? z : 0.95 * runMean + 0.05 * Math.max(-2, Math.min(2, z));
    m += (z - runMean - delta);
    if (m < mMin) mMin = m;
    const ph = Math.max(0, m - mMin);
    phStat[i] = ph;

    // Shiryaev-Roberts recursive likelihood ratio for upward regime shift H1: z ~ N(theta1, 1)
    const lr = Math.exp(Math.max(-10, Math.min(10, theta1 * z - 0.5 * theta1 * theta1)));
    R = Math.min(1e6, (1 + R) * lr);
    // Exponential reset if clear sharp breakdown (z < -2.2) so stale old bull cycle doesn't saturate
    if (z < -2.0) { R *= 0.25; m = 0; mMin = 0; }
    srRaw[i] = R;
    // Bayesian-Shiryaev posterior transform with false-alarm baseline A=35
    srProb[i] = R / (R + 35);
  }
  return { srProb, phStat, srRaw };
}

// 3. Causal 3-State Hamilton Gaussian Markov Regime-Switching Filter
function hamiltonRegimeSeries(bars, yzDaily) {
  const n = bars.length;
  const pLowVolAccum = new Float64Array(n).fill(0.33);
  const pExpansion = new Float64Array(n).fill(0.33);
  const pStress = new Float64Array(n).fill(0.34);

  // State parameters anchored in volatility-standardized daily return & YZ vol ratio:
  // State 0: Low-Vol Accumulation / Coil (zRet~0.02, zSd~0.70, volRatio~0.78)
  // State 1: Bullish Expansion (zRet~+0.42, zSd~1.05, volRatio~1.08)
  // State 2: Stress / Breakdown (zRet~-0.38, zSd~1.45, volRatio~1.38)
  const meansZ = [0.02, 0.42, -0.38];
  const sdsZ = [0.72, 1.05, 1.45];
  const meansVR = [0.78, 1.08, 1.38];
  const sdsVR = [0.22, 0.28, 0.38];

  // Persistent Markov transition matrix (rows sum to 1)
  const A = [
    [0.88, 0.08, 0.04],
    [0.08, 0.87, 0.05],
    [0.06, 0.06, 0.88],
  ];

  let pi = [0.5, 0.3, 0.2];
  const normPdf = (x, mu, s) => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * 2.50662827463);

  for (let i = 64; i < n; i++) {
    // Predict prior: pi_pred = pi * A
    const prior = [0, 0, 0];
    for (let s = 0; s < 3; s++) {
      for (let prev = 0; prev < 3; prev++) prior[s] += pi[prev] * A[prev][s];
    }

    const prevSig = finite(yzDaily[i - 1]) ? Math.max(0.004, yzDaily[i - 1]) : 0.015;
    // Causal trailing 63d YZ baseline
    let vrSum = 0, vrCnt = 0;
    for (let j = i - 63; j < i; j++) {
      if (finite(yzDaily[j])) { vrSum += yzDaily[j]; vrCnt++; }
    }
    const baseSig = vrCnt >= 20 ? vrSum / vrCnt : prevSig;
    const zRet = Math.max(-4, Math.min(4, Math.log(bars[i].c / bars[i - 1].c) / baseSig));
    const vr = finite(yzDaily[i]) && baseSig > 0 ? Math.max(0.4, Math.min(2.4, yzDaily[i] / baseSig)) : 1.0;

    let sumPost = 0;
    const post = [0, 0, 0];
    for (let s = 0; s < 3; s++) {
      const lik = Math.max(1e-12, normPdf(zRet, meansZ[s], sdsZ[s]) * normPdf(vr, meansVR[s], sdsVR[s]));
      post[s] = prior[s] * lik;
      sumPost += post[s];
    }
    if (sumPost > 0) {
      pi = post.map((x) => x / sumPost);
    }
    pLowVolAccum[i] = pi[0];
    pExpansion[i] = pi[1];
    pStress[i] = pi[2];
  }
  return { pLowVolAccum, pExpansion, pStress };
}

// 4. Causal Scalar Kalman + OU AR(1) Pullback Estimator
function ouPullbackAt(bars, idx, ema20, window = 63) {
  if (idx < window + 25) return null;
  // Build causal Kalman trend on log price
  let xEst = Math.log(bars[idx - window].c);
  let pCov = 0.01;
  const Q = 0.00018, R = 0.0007; // tuned process vs observation variance ratio for swing trend baseline
  const spreads = [];
  for (let i = idx - window; i <= idx; i++) {
    const obs = Math.log(bars[i].c);
    const pPred = pCov + Q;
    const K = pPred / (pPred + R);
    xEst = xEst + K * (obs - xEst);
    pCov = (1 - K) * pPred;
    const ref = finite(ema20[i]) && ema20[i] > 0 ? Math.log(ema20[i]) : xEst;
    spreads.push(obs - ref);
  }
  // Fit discrete AR(1): s_{t+1} = a + b s_t + eps over the causal window
  const n = spreads.length - 1;
  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += spreads[i]; sy += spreads[i + 1]; }
  const mx = sx / n, my = sy / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (spreads[i] - mx) * (spreads[i + 1] - my);
    den += (spreads[i] - mx) ** 2;
  }
  const b = den > 1e-12 ? Math.max(0.05, Math.min(0.995, num / den)) : 0.9;
  const a = my - b * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const e = spreads[i + 1] - (a + b * spreads[i]);
    sse += e * e;
  }
  const sigEps = Math.sqrt(Math.max(1e-10, sse / Math.max(1, n - 2)));
  const muOU = b < 0.999 ? a / (1 - b) : mx;
  const sigEq = sigEps / Math.sqrt(Math.max(1e-6, 1 - b * b));
  const theta = -Math.log(b);
  const halfLife = Math.log(2) / Math.max(1e-4, theta);
  const zNow = sigEq > 1e-6 ? (spreads.at(-1) - muOU) / sigEq : 0;
  const zMin3 = sigEq > 1e-6 ? Math.min(...spreads.slice(-4, -1).map((s) => (s - muOU) / sigEq)) : zNow;
  return { zNow, zMin3, halfLife, theta, muOU, sigEq, kalmanPx: Math.exp(xEst) };
}

// 5. Causal VCP + Hawkes + Pocket Pivot + FIP + Conformal forward check
function computeBarFeatures(bars, benchBars) {
  const n = bars.length;
  const feat = Quant.features(bars);
  const yz = yangZhangSeries(bars, 21);
  const yz5 = yangZhangSeries(bars, 5);
  const { srProb, phStat } = sequentialChangePointSeries(bars, yz);
  const hmm = hamiltonRegimeSeries(bars, yz);
  const benchHmm = benchBars.length ? hamiltonRegimeSeries(benchBars, yangZhangSeries(benchBars, 21)) : null;

  const benchMap = new Map(benchBars.map((b, idx) => [new Date(b.t + 19800000).toISOString().slice(0, 10), idx]));

  // Hawkes volume intensity recursion (causal)
  const hawkes = new Float64Array(n).fill(0);
  let lam = 0.1;
  const decay = Math.exp(-0.35);

  const ema20Arr = feat.map((f) => f.ema20);
  const out = new Array(n).fill(null);

  for (let i = 210; i < n; i++) {
    const f = feat[i];
    const b = bars[i];
    if (!(f.c > 0 && finite(f.rvol) && finite(f.atr) && f.atr > 0)) continue;
    const rng = Math.max(1e-6, b.h - b.l);
    const clv = ((b.c - b.l) - (b.h - b.c)) / rng;

    // Hawkes update
    const impulse = (b.c > b.o && f.rvol >= 1.35) ? Math.min(3.5, (f.rvol - 1) * Math.max(0.1, clv)) : 0;
    lam = 0.08 + decay * (lam - 0.08) + 0.55 * impulse;
    hawkes[i] = lam;

    // Pocket pivot: up close and volume > max down-day volume over prior 10 bars
    let maxDownVol10 = 0;
    for (let j = i - 10; j < i; j++) {
      if (bars[j].c < bars[j - 1].c && finite(bars[j].v)) maxDownVol10 = Math.max(maxDownVol10, bars[j].v);
    }
    const pocketPivot = b.c > bars[i - 1].c && finite(b.v) && maxDownVol10 > 0 && b.v > maxDownVol10;

    // 20d Up/Down Volume Ratio + 20d CLV Accumulation
    let upVol = 0, dnVol = 0, clvSum = 0;
    for (let j = i - 19; j <= i; j++) {
      const bj = bars[j], pj = bars[j - 1];
      if (!finite(bj.v)) continue;
      if (bj.c >= pj.c) upVol += bj.v; else dnVol += bj.v;
      const rj = Math.max(1e-6, bj.h - bj.l);
      clvSum += ((bj.c - bj.l) - (bj.h - bj.c)) / rj * bj.v;
    }
    const udVolRatio = dnVol > 0 ? upVol / dnVol : 2;
    const vSum20 = upVol + dnVol;
    const clv20 = vSum20 > 0 ? clvSum / vSum20 : 0;

    // Causal VCP Contraction: compare swings/ranges [i-60..i-31], [i-30..i-11], [i-10..i-1]
    const spanPct = (from, to) => {
      let hi = -Infinity, lo = Infinity;
      for (let j = from; j <= to; j++) { if (bars[j].h > hi) hi = bars[j].h; if (bars[j].l < lo) lo = bars[j].l; }
      return hi > 0 ? { hi, lo, depth: (hi - lo) / hi } : { hi: 0, lo: 0, depth: 1 };
    };
    const leg1 = spanPct(i - 55, i - 28);
    const leg2 = spanPct(i - 27, i - 11);
    const leg3 = spanPct(i - 10, i - 1);
    const vcpContracting = leg2.depth < leg1.depth * 0.90 && leg3.depth < leg2.depth * 0.90 && leg3.depth < 0.095;
    const vcpRatio = leg1.depth > 0 ? leg3.depth / leg1.depth : 1;

    // Volatility Squeeze percentile (trailing 252d YZ)
    const curYz = yz[i];
    let sqPctile = 50;
    if (finite(curYz)) {
      let tot = 0, leq = 0;
      for (let j = Math.max(21, i - 251); j < i; j++) {
        if (finite(yz[j])) { tot++; if (yz[j] <= curYz) leq++; }
      }
      if (tot >= 40) sqPctile = (leq / tot) * 100;
    }

    // Prior 20d pivot & 52w proximity
    let hi20 = -Infinity, hi252 = -Infinity;
    for (let j = i - 20; j < i; j++) if (bars[j].h > hi20) hi20 = bars[j].h;
    for (let j = Math.max(0, i - 252); j < i; j++) if (bars[j].h > hi252) hi252 = bars[j].h;
    const prox52 = hi252 > 0 ? b.c / hi252 : 0;

    // Frog-in-the-Pan Information Discreteness (Da, Gurung, Warachka 2014)
    let posDays = 0, negDays = 0;
    for (let j = i - 62; j <= i; j++) {
      const r = bars[j].c / bars[j - 1].c - 1;
      if (r > 0) posDays++; else if (r < 0) negDays++;
    }
    const ret63 = b.c / bars[i - 63].c - 1;
    const fipId = Math.sign(ret63) * (negDays / 63 - posDays / 63); // lower (negative) = smoother steady momentum

    // OU Pullback
    const ou = ouPullbackAt(bars, i, ema20Arr, 63);

    // Macro regime match on date
    const dStr = new Date(b.t + 19800000).toISOString().slice(0, 10);
    const bi = benchMap.get(dStr);
    const macroBullProb = bi != null && benchHmm ? (1 - benchHmm.pStress[bi]) : 0.5;
    const stockResRet21 = bi != null && bi >= 21 ? ((b.c / bars[i - 21].c - 1) - (benchBars[bi].c / benchBars[bi - 21].c - 1)) * 100 : 0;

    // Conformal trailing 10d Winner-MAE & MFE quantiles strictly over past closed windows [i-200 .. i-11]
    const maes = [], mfes = [];
    for (let j = Math.max(21, i - 200); j <= i - 11; j += 5) {
      const e0 = bars[j].c;
      let mx = -Infinity, mn = Infinity;
      for (let k = j + 1; k <= j + 10; k++) {
        if (bars[k].h > mx) mx = bars[k].h;
        if (bars[k].l < mn) mn = bars[k].l;
      }
      mfes.push(Math.max(0, mx / e0 - 1));
      maes.push(Math.max(0, 1 - mn / e0));
    }
    maes.sort((a, z) => a - z); mfes.sort((a, z) => a - z);
    const q = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : null;

    // Candidate setup classifications (strictly causal at close i)
    const aboveTrend = b.c > f.ema50 && f.ema20 > f.ema50 && b.c > f.ema200;
    const earlyBreakout20 = b.c > hi20 && bars[i - 1].c <= hi20 && b.c <= hi20 + 0.9 * f.atr;
    const naiveBreakout55 = finite(f.priorHigh55) && b.c > f.priorHigh55 && bars[i - 1].c <= f.priorHigh55;
    const earlyCoilVCP = !earlyBreakout20 && aboveTrend && prox52 >= 0.85 && (vcpContracting || sqPctile <= 35) && (pocketPivot || srProb[i] >= 0.45);
    const earlyBreakoutVCP = aboveTrend && earlyBreakout20 && (f.rvol >= 1.25 || pocketPivot || hawkes[i] >= 0.65) && (vcpRatio < 0.78 || sqPctile <= 50 || srProb[i] >= 0.50);
    const pullbackOU = aboveTrend && ou && ou.halfLife <= 18 && ou.zMin3 <= -0.6 && ou.zNow > ou.zMin3 && clv > 0.15 && udVolRatio >= 1.0;

    out[i] = {
      i, date: dStr, c: b.c, o: b.o, h: b.h, l: b.l, atr: f.atr,
      yzDaily: curYz, yz5: yz5[i], sqPctile,
      srProb: srProb[i], phStat: phStat[i],
      hmmExp: hmm.pExpansion[i], hmmAccum: hmm.pLowVolAccum[i], hmmStress: hmm.pStress[i],
      macroBullProb, stockResRet21,
      hawkes: hawkes[i], pocketPivot, udVolRatio, clv20, fipId,
      vcpContracting, vcpRatio, prox52, hi20, ou,
      confMae80: q(maes, 0.80) ?? 0.035,
      confMfe50: q(mfes, 0.50) ?? 0.04,
      confMfe75: q(mfes, 0.75) ?? 0.075,
      naiveBreakout55, earlyCoilVCP, earlyBreakoutVCP, pullbackOU,
      aboveTrend,
    };
  }
  return out;
}

function evalForwardTrade(bars, idx, { horizon = 10, stopRatio = 0.96, targetRatio = 1.07, feeBps = 24 }) {
  if (idx + 1 + horizon >= bars.length) return null;
  const entry = bars[idx + 1].o; // Execute cleanly at next session Open (ZERO look-ahead!)
  if (!(entry > 0)) return null;
  const stopPx = entry * stopRatio;
  const targetPx = entry * targetRatio;
  let exitPx = bars[idx + horizon].c;
  let outcome = 'TIME';

  for (let k = idx + 1; k <= idx + horizon; k++) {
    const bk = bars[k];
    if (bk.o <= stopPx) { exitPx = bk.o; outcome = 'STOP'; break; }
    if (bk.o >= targetPx && k > idx + 1) { exitPx = bk.o; outcome = 'TARGET'; break; }
    const hitS = bk.l <= stopPx;
    const hitT = bk.h >= targetPx;
    if (hitS && hitT) { exitPx = stopPx; outcome = 'STOP'; break; } // Conservative ambiguity
    if (hitS) { exitPx = stopPx; outcome = 'STOP'; break; }
    if (hitT) { exitPx = targetPx; outcome = 'TARGET'; break; }
  }
  const netRetPct = ((exitPx / entry - 1) * 100) - feeBps / 100;
  return { outcome, netRetPct };
}

async function runResearch() {
  const benchRaw = await Public.history('NIFTY', '5y');
  const benchBars = Basis.adjusted(completedHistory(benchRaw, 'NIFTY', Date.now()).bars).bars;

  const cohorts = {
    naive_55d_breakout: [],
    early_coil_vcp_sr: [],
    early_breakout_vcp_hawkes: [],
    pullback_ou_reclaim: [],
    global_composite_confirmed: [],
    global_composite_conformal_sl_tgt: [],
  };

  for (const sym of SYMBOLS) {
    try {
      const raw = await Public.history(sym, '5y');
      const bars = Basis.adjusted(completedHistory(raw, sym, Date.now()).bars).bars;
      if (bars.length < 400) continue;
      const feats = computeBarFeatures(bars, benchBars);
      const splitIdx = Math.floor(bars.length * 0.60); // STRICT 40% out-of-sample holdout!

      const pushNonOverlap = (key, fromIdx, predFn, levelFn) => {
        let nextAllow = fromIdx;
        for (let i = fromIdx; i < bars.length - 12; i++) {
          if (i < nextAllow) continue;
          const ft = feats[i];
          if (!ft || !predFn(ft)) continue;
          const lv = levelFn(ft);
          const tr = evalForwardTrade(bars, i, { horizon: 10, stopRatio: lv.stopRatio, targetRatio: lv.targetRatio, feeBps: 24 });
          if (tr) {
            cohorts[key].push({ sym, date: ft.date, ...tr, srProb: ft.srProb, hmmExp: ft.hmmExp, fipId: ft.fipId });
            nextAllow = i + 10;
          }
        }
      };

      const fixed = () => ({ stopRatio: 0.96, targetRatio: 1.07 });
      const conf = (ft) => {
        const stopDist = Math.max(0.02, Math.min(0.08, Math.max(1.8 * ft.atr / ft.c, ft.confMae80 * 0.9)));
        const tgtDist = Math.max(stopDist * 1.45, Math.min(0.16, ft.confMfe75));
        return { stopRatio: 1 - stopDist, targetRatio: 1 + tgtDist };
      };

      pushNonOverlap('naive_55d_breakout', splitIdx, (ft) => ft.naiveBreakout55, fixed);
      pushNonOverlap('early_coil_vcp_sr', splitIdx, (ft) => ft.earlyCoilVCP && ft.macroBullProb > 0.45, fixed);
      pushNonOverlap('early_breakout_vcp_hawkes', splitIdx, (ft) => ft.earlyBreakoutVCP && ft.macroBullProb > 0.45, fixed);
      pushNonOverlap('pullback_ou_reclaim', splitIdx, (ft) => ft.pullbackOU && ft.macroBullProb > 0.45, fixed);
      pushNonOverlap('global_composite_confirmed', splitIdx, (ft) =>
        ft.macroBullProb > 0.48 &&
        ft.stockResRet21 > 0 &&
        ft.fipId < 0.05 &&
        (ft.earlyBreakoutVCP || ft.pullbackOU) &&
        (ft.srProb >= 0.40 || ft.hmmExp >= 0.25), fixed);
      pushNonOverlap('global_composite_conformal_sl_tgt', splitIdx, (ft) =>
        ft.macroBullProb > 0.48 &&
        ft.stockResRet21 > 0 &&
        ft.fipId < 0.05 &&
        (ft.earlyBreakoutVCP || ft.pullbackOU) &&
        (ft.srProb >= 0.40 || ft.hmmExp >= 0.25), conf);
    } catch (err) {
      console.error('Skip', sym, err.message);
    }
  }

  console.log('\n=== OUT-OF-SAMPLE (Final 40% Chronological Holdout, Next-Open Execution, Net of 24bps Costs, H=10) ===');
  const summary = {};
  for (const [k, rows] of Object.entries(cohorts)) {
    const n = rows.length;
    const wins = rows.filter((r) => r.netRetPct > 0).length;
    const targets = rows.filter((r) => r.outcome === 'TARGET').length;
    const meanRet = n ? Analytics.mean(rows.map((r) => r.netRetPct)) : null;
    const grossW = rows.filter((r) => r.netRetPct > 0).reduce((s, r) => s + r.netRetPct, 0);
    const grossL = Math.abs(rows.filter((r) => r.netRetPct < 0).reduce((s, r) => s + r.netRetPct, 0));
    const pf = grossL > 0 ? grossW / grossL : null;
    summary[k] = {
      n,
      winRatePct: n ? Number(((wins / n) * 100).toFixed(1)) : null,
      targetFirstPct: n ? Number(((targets / n) * 100).toFixed(1)) : null,
      meanNetRetPct: meanRet != null ? Number(meanRet.toFixed(3)) : null,
      profitFactor: pf != null ? Number(pf.toFixed(2)) : null,
    };
  }
  console.table(summary);
  fs.writeFileSync('scripts/research_breakout_results.json', JSON.stringify(summary, null, 2));
}

runResearch();
