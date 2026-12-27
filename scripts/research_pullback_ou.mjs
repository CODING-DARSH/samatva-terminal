/**
 * Focused Pullback Verification: Matching strategy geometry (mean/prior-high target vs extension target)
 * and regime persistence (Hurst < 0.52 / VR(5) < 1.05) on OOS NSE stocks.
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
  return { net: ((exitPx / entry - 1) * 100) - 0.24, outcome };
}

async function main() {
  const bRaw = await Public.history('NIFTY', '5y');
  const bBars = Basis.adjusted(completedHistory(bRaw, 'NIFTY', Date.now()).bars).bars;
  const bFeat = Quant.features(bBars);
  const bMap = new Map(bFeat.map((b, idx) => [new Date(b.t + 19800000).toISOString().slice(0, 10), idx]));

  const arms = {
    pb_mr_regime_resistance_tgt: { train: [], test: [] },
    pb_reclaim_vr5_lt1_tgt22: { train: [], test: [] },
    pb_higher_low_vcp_tight: { train: [], test: [] },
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
      const nextOk = {};

      const push = (arm, i, stopPx, targetPx, capPx, H = 15) => {
        if ((nextOk[arm] || 0) > i) return;
        const part = i < split ? 'train' : 'test';
        const res = evalTrade(feat, i, H, stopPx, targetPx, capPx);
        if (res) { arms[arm][part].push(res); nextOk[arm] = i + 10; }
      };

      for (let i = 252; i < feat.length - 20; i++) {
        const b = feat[i];
        if (!b.atr || !b.ema20 || !b.ema50 || !b.ema200 || !finite(b.rvol)) continue;
        const dStr = new Date(b.t + 19800000).toISOString().slice(0, 10);
        const bi = bMap.get(dStr);
        const mktUp = bi != null && bi >= 63 && bFeat[bi].c > bFeat[bi].ema50 && bFeat[bi].c > bBars[bi - 21].c * 0.99;
        const rs63 = (bi != null && bi >= 63) ? ((b.c / feat[i - 63].c - 1) - (bBars[bi].c / bBars[bi - 63].c - 1)) * 100 : -99;
        const upTrend = b.c > b.ema200 && b.ema50 > b.ema200;

        let hi20 = -Infinity, lo5 = Infinity;
        for (let j = i - 20; j < i; j++) if (feat[j].h > hi20) hi20 = feat[j].h;
        for (let j = i - 5; j <= i; j++) if (feat[j].l < lo5) lo5 = feat[j].l;
        const clv = b.h > b.l ? ((b.c - b.l) - (b.h - b.c)) / (b.h - b.l) : 0;

        // Low-vol pullback over prior 3 days vs recovery day
        const lowVolDip = feat[i - 1].rvol != null && feat[i - 1].rvol < 1.0 && b.c > feat[i - 1].c && clv > 0.25;
        const subRets = logRets.slice(Math.max(0, i - 127), i);
        const vr5 = Ind.varianceRatio(subRets, 5);
        const hRS = Ind.hurstExponentRS(subRets);

        // Arm 1: Mean-reverting pullback towards prior 20d high or +2.4 ATR
        if (upTrend && mktUp && rs63 > 3 && b.rsi >= 38 && b.rsi <= 56 && b.z20 != null && b.z20 <= 0 && feat[i - 1].z20 <= -0.8 && b.c > feat[i - 1].h) {
          const sl = Math.min(lo5 - 0.5 * b.atr, b.c - 2.0 * b.atr);
          const tp = Math.max(b.c + 2.5 * b.atr, hi20);
          push('pb_mr_regime_resistance_tgt', i, sl, tp, b.c + 0.3 * b.atr, 15);
        }

        // Arm 2: VR(5) < 1.05 or Hurst < 0.52 + Oversold Z < -1.0 + Strong Reclaim Close > EMA20/prior high
        if (upTrend && mktUp && ((vr5?.vr ?? 1) < 1.05 || (hRS?.hurst ?? 0.5) < 0.52) && b.z20 <= -0.4 && feat[i - 1].z20 <= -1.0 && b.c > feat[i - 1].c && clv > 0.35 && b.rvol >= 1.0) {
          const sl = b.c - 2.2 * b.atr;
          const tp = b.c + 2.8 * b.atr;
          push('pb_reclaim_vr5_lt1_tgt22', i, sl, tp, b.c + 0.3 * b.atr, 15);
        }

        // Arm 3: Higher-low pullback contraction near EMA20 with tight risk and room to overhead high
        if (upTrend && mktUp && rs63 > 5 && b.c > b.ema50 && b.ema20 > b.ema50 && lowVolDip && b.l <= b.ema20 && b.c > b.ema20 && hi20 - b.c >= 1.5 * b.atr) {
          const sl = lo5 - 0.5 * b.atr;
          const risk = b.c - sl;
          const tp = b.c + Math.max(2.0 * risk, hi20 - b.c + b.atr);
          if (risk >= 0.8 * b.atr && risk <= 2.6 * b.atr) {
            push('pb_higher_low_vcp_tight', i, sl, tp, b.c + 0.3 * b.atr, 15);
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
  console.log('\n=== PULLBACK ABLATION ===');
  for (const [k, v] of Object.entries(arms)) {
    console.log(k);
    console.table({ TRAIN: stat(v.train), HOLDOUT: stat(v.test) });
  }
}
main();
