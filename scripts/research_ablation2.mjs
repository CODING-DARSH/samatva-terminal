/**
 * Round 2 Empirical Ablation: Testing Hamilton HMM, Shiryaev-Roberts, Ornstein-Uhlenbeck,
 * Frog-in-the-Pan Info Discreteness, Hurst/VR, and Conformal/Competing-Risk Boundaries
 * on strict Chronological 60/40 Out-of-Sample NSE Equities (35 symbols).
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const Public = require('../worker-src/cloud/public-data.cjs');
const Basis = require('../worker-src/cloud/basis.cjs');
const Analytics = require('../worker-src/cloud/analytics.cjs');
const Quant = require('../worker-src/cloud/quant.cjs');
const { completedHistory } = require('../worker-src/lib/completed-history.cjs');

const UNIVERSE = [
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'LT', 'BHARTIARTL',
  'SUNPHARMA', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'TITAN', 'HAL', 'BEL', 'TRENT',
  'DIXON', 'PERSISTENT', 'COFORGE', 'INDIGO', 'TVSMOTOR', 'CUMMINSIND', 'POLYCAB',
  'MCX', 'CDSL', 'PFC', 'RECLTD', 'SIEMENS', 'ABB', 'MAZDOCK', 'KPITTECH', 'ASHOKLEY',
  'NTPC', 'TATAPOWER', 'CIPLA',
];

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

function yangZhang(bars, w = 21) {
  const out = new Float64Array(bars.length).fill(NaN);
  const k = 0.34 / (1.34 + (w + 1) / (w - 1));
  for (let i = w; i < bars.length; i++) {
    let mo = 0, mc = 0, srs = 0, cnt = 0;
    const os = [], cs = [];
    for (let j = i - w + 1; j <= i; j++) {
      const b = bars[j], p = bars[j - 1];
      if (!(b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0 && p.c > 0)) continue;
      const uo = Math.log(b.o / p.c), uc = Math.log(b.c / b.o);
      os.push(uo); cs.push(uc); mo += uo; mc += uc;
      srs += Math.log(b.h / b.c) * Math.log(b.h / b.o) + Math.log(b.l / b.c) * Math.log(b.l / b.o);
      cnt++;
    }
    if (cnt < 12) continue;
    mo /= cnt; mc /= cnt;
    let so = 0, sc = 0;
    for (let m = 0; m < cnt; m++) { so += (os[m] - mo) ** 2; sc += (cs[m] - mc) ** 2; }
    out[i] = Math.sqrt(Math.max(1e-9, so / (cnt - 1) + k * (sc / (cnt - 1)) + (1 - k) * (srs / cnt)));
  }
  return out;
}

function hamiltonRegime(bars, yzDaily) {
  const n = bars.length;
  const pAccum = new Float64Array(n).fill(0.33);
  const pExp = new Float64Array(n).fill(0.33);
  const pStress = new Float64Array(n).fill(0.34);
  const meansZ = [0.02, 0.40, -0.38], sdsZ = [0.72, 1.05, 1.45];
  const meansVR = [0.78, 1.06, 1.38], sdsVR = [0.22, 0.28, 0.38];
  const A = [[0.89, 0.07, 0.04], [0.07, 0.88, 0.05], [0.05, 0.06, 0.89]];
  let pi = [0.4, 0.4, 0.2];
  const normPdf = (x, mu, s) => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * 2.50662827463);

  for (let i = 64; i < n; i++) {
    const prior = [0, 0, 0];
    for (let s = 0; s < 3; s++) for (let prev = 0; prev < 3; prev++) prior[s] += pi[prev] * A[prev][s];
    let vrSum = 0, vrCnt = 0;
    for (let j = i - 63; j < i; j++) if (finite(yzDaily[j])) { vrSum += yzDaily[j]; vrCnt++; }
    const baseSig = vrCnt >= 20 ? vrSum / vrCnt : (finite(yzDaily[i - 1]) ? yzDaily[i - 1] : 0.015);
    const zRet = Math.max(-4, Math.min(4, Math.log(bars[i].c / bars[i - 1].c) / Math.max(0.004, baseSig)));
    const vr = finite(yzDaily[i]) && baseSig > 0 ? Math.max(0.4, Math.min(2.4, yzDaily[i] / baseSig)) : 1.0;
    let sumP = 0;
    const post = [0, 0, 0];
    for (let s = 0; s < 3; s++) {
      post[s] = prior[s] * Math.max(1e-12, normPdf(zRet, meansZ[s], sdsZ[s]) * normPdf(vr, meansVR[s], sdsVR[s]));
      sumP += post[s];
    }
    if (sumP > 0) pi = post.map((x) => x / sumP);
    pAccum[i] = pi[0]; pExp[i] = pi[1]; pStress[i] = pi[2];
  }
  return { pAccum, pExp, pStress };
}

function shiryaevRoberts(bars, yzDaily) {
  const n = bars.length;
  const srProb = new Float64Array(n).fill(0);
  let R = 0;
  const theta1 = 0.50;
  for (let i = 30; i < n; i++) {
    const sig = finite(yzDaily[i - 1]) ? Math.max(0.004, yzDaily[i - 1]) : 0.015;
    const z = Math.max(-4, Math.min(4, Math.log(bars[i].c / bars[i - 1].c) / sig));
    R = Math.min(1e6, (1 + R) * Math.exp(theta1 * z - 0.5 * theta1 * theta1));
    if (z < -1.8) R *= 0.20;
    srProb[i] = R / (R + 30);
  }
  return srProb;
}

function ouFit(bars, idx, ema20, window = 63) {
  const s = new Float64Array(window);
  for (let k = 0; k < window; k++) {
    const j = idx - window + 1 + k;
    s[k] = Math.log(bars[j].c / Math.max(1e-6, ema20[j] || bars[j].c));
  }
  let sx = 0, sy = 0;
  const n = window - 1;
  for (let i = 0; i < n; i++) { sx += s[i]; sy += s[i + 1]; }
  const mx = sx / n, my = sy / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (s[i] - mx) * (s[i + 1] - my); den += (s[i] - mx) ** 2; }
  const b = den > 1e-12 ? Math.max(0.05, Math.min(0.995, num / den)) : 0.9;
  const a = my - b * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) { const e = s[i + 1] - (a + b * s[i]); sse += e * e; }
  const sigEps = Math.sqrt(Math.max(1e-10, sse / Math.max(1, n - 2)));
  const muOU = b < 0.999 ? a / (1 - b) : mx;
  const sigEq = sigEps / Math.sqrt(Math.max(1e-6, 1 - b * b));
  const halfLife = Math.log(2) / Math.max(1e-4, -Math.log(b));
  const zNow = (s[n] - muOU) / Math.max(1e-6, sigEq);
  const zPrev = (s[n - 1] - muOU) / Math.max(1e-6, sigEq);
  const zMin3 = Math.min((s[n - 3] - muOU) / Math.max(1e-6, sigEq), (s[n - 2] - muOU) / Math.max(1e-6, sigEq), zPrev);
  return { halfLife, zNow, zMin3 };
}

function evalTrade(bars, i, H, stopPx, targetPx, capPx) {
  if (i + 1 + H >= bars.length) return null;
  let entry = null, startBar = i + 1;
  for (let d = i + 1; d <= Math.min(i + 2, bars.length - 1); d++) {
    if (bars[d].o <= capPx && bars[d].o > stopPx) { entry = bars[d].o; startBar = d; break; }
    if (bars[d].l <= bars[i].c && bars[d].h >= bars[i].c && bars[i].c > stopPx) { entry = bars[i].c; startBar = d; break; }
  }
  if (!(entry > stopPx && entry < targetPx)) return null;
  let exitPx = bars[i + H].c, outcome = 'TIME';
  for (let k = startBar; k <= i + H; k++) {
    const bk = bars[k];
    if (bk.o <= stopPx && k > startBar) { exitPx = bk.o; outcome = 'SL'; break; }
    if (bk.o >= targetPx && k > startBar) { exitPx = bk.o; outcome = 'TP'; break; }
    if (bk.l <= stopPx) { exitPx = stopPx; outcome = 'SL'; break; }
    if (bk.h >= targetPx) { exitPx = targetPx; outcome = 'TP'; break; }
  }
  const net = ((exitPx / entry - 1) * 100) - 0.24;
  return { net, outcome, holdRet: ((bars[i + H].c / entry - 1) * 100) - 0.24 };
}

async function main() {
  const bRaw = await Public.history('NIFTY', '5y');
  const bBars = Basis.adjusted(completedHistory(bRaw, 'NIFTY', Date.now()).bars).bars;
  const bYz = yangZhang(bBars, 21);
  const bHmm = hamiltonRegime(bBars, bYz);
  const bFeat = Quant.features(bBars);
  const bMap = new Map(bFeat.map((b, idx) => [new Date(b.t + 19800000).toISOString().slice(0, 10), idx]));

  const arms = {};
  const record = (k, part, res) => {
    if (!res) return;
    arms[k] ??= { train: [], test: [] };
    arms[k][part].push(res);
  };

  for (const sym of UNIVERSE) {
    try {
      const raw = await Public.history(sym, '5y');
      const barsRaw = Basis.adjusted(completedHistory(raw, sym, Date.now()).bars).bars;
      if (barsRaw.length < 450) continue;
      const feat = Quant.features(barsRaw);
      const yz = yangZhang(feat, 21);
      const hmm = hamiltonRegime(feat, yz);
      const srProb = shiryaevRoberts(feat, yz);
      const ema20Arr = feat.map((x) => x.ema20);
      const split = Math.floor(feat.length * 0.60);

      // Spaced by 10 bars per arm per stock
      const nextOk = {};
      const push = (arm, i, stopPx, targetPx, capPx, H = 20) => {
        if ((nextOk[arm] || 0) > i) return;
        const part = i < split ? 'train' : 'test';
        const res = evalTrade(feat, i, H, stopPx, targetPx, capPx);
        if (res) {
          record(arm, part, res);
          nextOk[arm] = i + 10;
        }
      };

      for (let i = 252; i < feat.length - 25; i++) {
        const b = feat[i];
        if (!b.atr || !b.ema20 || !b.ema50 || !b.ema200 || !finite(b.rvol) || !finite(yz[i])) continue;
        const dStr = new Date(b.t + 19800000).toISOString().slice(0, 10);
        const bi = bMap.get(dStr);
        const mktHealthy = bi != null && bi >= 50 && bHmm.pStress[bi] < 0.38 && bFeat[bi].c > bFeat[bi].ema50;
        const mktNotStress = bi != null && bHmm.pStress[bi] < 0.45;
        const rs21 = (bi != null && bi >= 21) ? ((b.c / feat[i - 21].c - 1) - (bBars[bi].c / bBars[bi - 21].c - 1)) * 100 : -99;
        const rs63 = (bi != null && bi >= 63) ? ((b.c / feat[i - 63].c - 1) - (bBars[bi].c / bBars[bi - 63].c - 1)) * 100 : -99;

        // Frog in the pan ID
        let pos = 0, neg = 0;
        for (let j = i - 62; j <= i; j++) { const r = feat[j].c / feat[j - 1].c - 1; if (r > 0) pos++; else if (r < 0) neg++; }
        const ret63 = b.c / feat[i - 63].c - 1;
        const fipId = Math.sign(ret63) * (neg / 63 - pos / 63);

        // Prior 20d high & swing low
        let hi20 = -Infinity, lo10 = Infinity, hi252 = -Infinity;
        for (let j = i - 20; j < i; j++) if (feat[j].h > hi20) hi20 = feat[j].h;
        for (let j = i - 10; j <= i; j++) if (feat[j].l < lo10) lo10 = feat[j].l;
        for (let j = i - 252; j < i; j++) if (feat[j].h > hi252) hi252 = feat[j].h;

        // Pocket pivot & CLV
        let maxDnVol = 0;
        for (let j = i - 10; j < i; j++) if (feat[j].c < feat[j - 1].c && finite(feat[j].v)) maxDnVol = Math.max(maxDnVol, feat[j].v);
        const pocketPivot = b.c > feat[i - 1].c && finite(b.v) && maxDnVol > 0 && b.v > maxDnVol;
        const clv = b.h > b.l ? ((b.c - b.l) - (b.h - b.c)) / (b.h - b.l) : 0;

        // Conformal trailing quantiles over [i-180 .. i-21]
        const maes = [], mfes = [];
        for (let j = Math.max(21, i - 180); j <= i - 21; j += 5) {
          const e0 = feat[j].c;
          let mx = -Infinity, mn = Infinity;
          for (let k = j + 1; k <= j + 20; k++) {
            if (feat[k].h > mx) mx = feat[k].h;
            if (feat[k].l < mn) mn = feat[k].l;
          }
          mfes.push(mx / e0 - 1);
          maes.push(Math.max(0, 1 - mn / e0));
        }
        maes.sort((a, z) => a - z); mfes.sort((a, z) => a - z);
        const confMae75 = maes[Math.floor(maes.length * 0.75)] ?? 0.04;
        const confMfe75 = mfes[Math.floor(mfes.length * 0.75)] ?? 0.09;

        const upTrend = b.c > b.ema50 && b.ema50 > b.ema200 && b.ema20 > b.ema50;
        const ou = ouFit(feat, i, ema20Arr, 63);

        // Model A: HMM Macro-Healthy Breakout + Smooth FIP + SR ChangePoint
        if (upTrend && mktHealthy && b.c > hi20 && feat[i - 1].c <= hi20 && (b.rvol >= 1.2 || pocketPivot) && clv > 0.2 && rs63 > 3 && fipId < 0.02 && (srProb[i] > 0.45 || hmm.pExp[i] > 0.25)) {
          const sl = Math.min(b.c - 1.8 * b.atr, b.c * (1 - confMae75 * 0.95));
          const tp = Math.max(b.c + 3.0 * b.atr, b.c * (1 + Math.min(0.18, confMfe75)));
          push('A_Breakout_HMM_SR_FIP_Conf', i, sl, tp, b.c + 0.35 * b.atr, 20);
        }

        // Model B: Pullback Reclaim with HMM Bull Regime + RS63 > 5 + OU half-life <= 15 + smooth FIP
        if (upTrend && mktHealthy && rs63 > 5 && rs21 > 0 && fipId < 0.02 && ou.halfLife <= 15 && ou.zMin3 <= -0.5 && ou.zNow > ou.zMin3 && b.c > feat[i - 1].c && clv > 0.25 && (pocketPivot || b.rvol >= 1.0)) {
          const sl = Math.min(lo10 - 0.3 * b.atr, b.c - 1.8 * b.atr);
          const tp = Math.max(b.c + 3.0 * b.atr, b.c * (1 + Math.min(0.16, confMfe75)));
          push('B_Pullback_HMM_OU_FIP_Conf', i, sl, tp, b.c + 0.3 * b.atr, 20);
        }

        // Model C: Early Coil / Pocket Pivot near 52W High inside healthy market + Low Stress
        if (upTrend && mktHealthy && b.c / hi252 >= 0.90 && b.c <= hi20 && pocketPivot && clv > 0.3 && rs63 > 5 && fipId < 0.02 && srProb[i] >= 0.40) {
          const sl = Math.min(lo10 - 0.25 * b.atr, b.c - 1.8 * b.atr);
          const tp = Math.max(b.c + 3.0 * b.atr, b.c * (1 + Math.min(0.16, confMfe75)));
          push('C_EarlyCoil_PocketPivot_HMM', i, sl, tp, b.c + 0.3 * b.atr, 20);
        }

        // Model D: Combined Ensemble (ANY A/B/C with strict macro HMM + RS + FIP gate) with Non-Overlapping Structural Stops
        if (upTrend && mktNotStress && rs63 > 4 && fipId < 0.02 && ((b.c > hi20 && feat[i - 1].c <= hi20 && clv > 0.2) || (pocketPivot && b.c / hi252 >= 0.90 && clv > 0.3) || (ou.halfLife <= 15 && ou.zMin3 <= -0.6 && ou.zNow > ou.zMin3 && clv > 0.25))) {
          const sl = b.c - 2.0 * b.atr;
          const tp = b.c + 3.5 * b.atr;
          push('D_Unified_HMM_Filter_ATR', i, sl, tp, b.c + 0.3 * b.atr, 20);
        }
      }
    } catch {}
  }

  const summ = (arr) => {
    if (!arr.length) return { n: 0 };
    const wins = arr.filter((x) => x.net > 0).length;
    const mean = Analytics.mean(arr.map((x) => x.net));
    const gw = arr.filter((x) => x.net > 0).reduce((a, b) => a + b.net, 0);
    const gl = Math.abs(arr.filter((x) => x.net < 0).reduce((a, b) => a + b.net, 0));
    return {
      n: arr.length,
      winPct: Number(((wins / arr.length) * 100).toFixed(1)),
      meanNetPct: Number(mean.toFixed(3)),
      hold20dNetPct: Number(Analytics.mean(arr.map((x) => x.holdRet)).toFixed(3)),
      pf: gl > 0 ? Number((gw / gl).toFixed(2)) : null,
    };
  };

  console.log('\n=== ROUND 2 GLOBAL QUANT MODEL ABLATION (H=20, Next-Open/Limit, Net of 24bps) ===');
  const outJson = {};
  for (const [k, v] of Object.entries(arms).sort()) {
    outJson[k] = { train: summ(v.train), test: summ(v.test) };
    console.log(k);
    console.table({ TRAIN: outJson[k].train, HOLDOUT: outJson[k].test });
  }
  fs.writeFileSync('scripts/research_ablation2_results.json', JSON.stringify(outJson, null, 2));
}

main();
