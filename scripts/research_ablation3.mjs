/**
 * Round 3 Ablation: Isolate Stop-Width sensitivity, Hurst/VR regime-matching,
 * Macro Index Gate, and Trailing Empirical Expectancy Gate on OOS Holdout.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Public = require('../worker-src/cloud/public-data.cjs');
const Basis = require('../worker-src/cloud/basis.cjs');
const Analytics = require('../worker-src/cloud/analytics.cjs');
const Quant = require('../worker-src/cloud/quant.cjs');
const Ind = require('../worker-src/singularity/singularity-indicators.cjs');
const { completedHistory } = require('../worker-src/lib/completed-history.cjs');

const UNIVERSE = [
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'LT', 'BHARTIARTL',
  'SUNPHARMA', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'TITAN', 'HAL', 'BEL', 'TRENT',
  'DIXON', 'PERSISTENT', 'COFORGE', 'INDIGO', 'TVSMOTOR', 'CUMMINSIND', 'POLYCAB',
  'MCX', 'CDSL', 'PFC', 'RECLTD', 'SIEMENS', 'ABB', 'MAZDOCK', 'KPITTECH', 'ASHOKLEY',
  'NTPC', 'TATAPOWER', 'CIPLA',
];
const finite = (x) => typeof x === 'number' && Number.isFinite(x);

function evalTrade(bars, i, H, stopPx, targetPx, capPx) {
  if (i + 1 + H >= bars.length) return null;
  const entry = bars[i + 1].o;
  if (!(entry > 0 && entry <= capPx && entry > stopPx && entry < targetPx)) return null;
  let exitPx = bars[i + H].c, outcome = 'TIME';
  for (let k = i + 1; k <= i + H; k++) {
    const bk = bars[k];
    if (bk.o <= stopPx && k > i + 1) { exitPx = bk.o; outcome = 'SL'; break; }
    if (bk.o >= targetPx && k > i + 1) { exitPx = bk.o; outcome = 'TP'; break; }
    if (bk.l <= stopPx) { exitPx = stopPx; outcome = 'SL'; break; }
    if (bk.h >= targetPx) { exitPx = targetPx; outcome = 'TP'; break; }
  }
  const net = ((exitPx / entry - 1) * 100) - 0.24;
  return { net, outcome };
}

async function main() {
  const bRaw = await Public.history('NIFTY', '5y');
  const bBars = Basis.adjusted(completedHistory(bRaw, 'NIFTY', Date.now()).bars).bars;
  const bFeat = Quant.features(bBars);
  const bMap = new Map(bFeat.map((b, idx) => [new Date(b.t + 19800000).toISOString().slice(0, 10), idx]));

  const cohorts = {
    bo_strict_wideSL: { train: [], test: [] },
    bo_hurst_persistent: { train: [], test: [] },
    bo_ev_self_gated: { train: [], test: [] },
    pb_strict_mktUp: { train: [], test: [] },
    pb_self_gated: { train: [], test: [] },
  };

  for (const sym of UNIVERSE) {
    try {
      const r = await Public.history(sym, '5y');
      const rawBars = Basis.adjusted(completedHistory(r, sym, Date.now()).bars).bars;
      if (rawBars.length < 450) continue;
      const feat = Quant.features(rawBars);
      const logRets = [];
      for (let k = 1; k < feat.length; k++) logRets.push(Math.log(feat[k].c / feat[k - 1].c));
      const split = Math.floor(feat.length * 0.60);

      const nextAllow = {};
      const push = (arm, i, stopPx, targetPx, capPx, H = 20) => {
        if ((nextAllow[arm] || 0) > i) return;
        const part = i < split ? 'train' : 'test';
        const res = evalTrade(feat, i, H, stopPx, targetPx, capPx);
        if (res) { cohorts[arm][part].push(res); nextAllow[arm] = i + 10; }
      };

      for (let i = 252; i < feat.length - 25; i++) {
        const b = feat[i];
        if (!b.atr || !b.ema20 || !b.ema50 || !b.ema200 || !finite(b.rvol)) continue;
        const dStr = new Date(b.t + 19800000).toISOString().slice(0, 10);
        const bi = bMap.get(dStr);
        const mktUp = bi != null && bi >= 63 && bFeat[bi].c > bFeat[bi].ema50 && bFeat[bi].c > bBars[bi - 21].c * 0.99;
        const rs63 = (bi != null && bi >= 63) ? ((b.c / feat[i - 63].c - 1) - (bBars[bi].c / bBars[bi - 63].c - 1)) * 100 : -99;
        const upTrend = b.c > b.ema50 && b.ema50 > b.ema200 && b.ema20 > b.ema50;
        let hi20 = -Infinity;
        for (let j = i - 20; j < i; j++) if (feat[j].h > hi20) hi20 = feat[j].h;
        const clv = b.h > b.l ? ((b.c - b.l) - (b.h - b.c)) / (b.h - b.l) : 0;

        // Causal Hurst & VR(5) on trailing 126 bars
        const subRets = logRets.slice(Math.max(0, i - 127), i);
        const vr5 = Ind.varianceRatio(subRets, 5);
        const hRS = Ind.hurstExponentRS(subRets);

        // Trailing 20-day causal hit-rate & EV of breakout/pullback on THIS stock before bar i!
        const priorRets = [];
        for (let j = Math.max(210, i - 250); j <= i - 21; j += 10) {
          if (feat[j].c > feat[j].ema50) {
            const tr = evalTrade(feat, j, 20, feat[j].c - 2.0 * feat[j].atr, feat[j].c + 3.5 * feat[j].atr, feat[j].c + 0.5 * feat[j].atr);
            if (tr) priorRets.push(tr.net);
          }
        }
        const trailingEv = priorRets.length >= 6 ? Analytics.mean(priorRets) : 0;

        const isBo = upTrend && mktUp && b.c > hi20 && feat[i - 1].c <= hi20 && b.rvol >= 1.3 && clv > 0.25 && rs63 > 3;
        if (isBo) {
          const sl = b.c - 2.2 * b.atr;
          const tp = b.c + 3.6 * b.atr;
          push('bo_strict_wideSL', i, sl, tp, b.c + 0.5 * b.atr);
          if ((hRS?.hurst ?? 0.5) >= 0.52 || (vr5?.vr ?? 1) >= 1.02) {
            push('bo_hurst_persistent', i, sl, tp, b.c + 0.5 * b.atr);
          }
          if (trailingEv > 0.3) {
            push('bo_ev_self_gated', i, sl, tp, b.c + 0.5 * b.atr);
          }
        }

        const isPb = upTrend && mktUp && rs63 > 5 && b.z20 != null && b.z20 <= -0.2 && feat[i - 1].z20 <= -0.7 && b.c > feat[i - 1].c && clv > 0.3;
        if (isPb) {
          const sl = b.c - 2.2 * b.atr;
          const tp = b.c + 3.6 * b.atr;
          push('pb_strict_mktUp', i, sl, tp, b.c + 0.4 * b.atr);
          if (trailingEv > 0.3) {
            push('pb_self_gated', i, sl, tp, b.c + 0.4 * b.atr);
          }
        }
      }
    } catch {}
  }

  const stat = (arr) => {
    if (!arr.length) return { n: 0 };
    const wins = arr.filter((x) => x.net > 0).length;
    const mean = Analytics.mean(arr.map((x) => x.net));
    const gw = arr.filter((x) => x.net > 0).reduce((a, b) => a + b.net, 0);
    const gl = Math.abs(arr.filter((x) => x.net < 0).reduce((a, b) => a + b.net, 0));
    return { n: arr.length, winPct: Number(((wins / arr.length) * 100).toFixed(1)), meanNetPct: Number(mean.toFixed(3)), pf: gl > 0 ? Number((gw / gl).toFixed(2)) : null };
  };

  console.log('\n=== ROUND 3 ABLATION ===');
  for (const [k, v] of Object.entries(cohorts)) {
    console.log(k);
    console.table({ TRAIN: stat(v.train), HOLDOUT: stat(v.test) });
  }
}

main();
