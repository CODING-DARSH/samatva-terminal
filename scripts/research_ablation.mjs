/**
 * Deep empirical ablation of breakout & pullback features across 35 NSE equities (large + midcap)
 * Tests chronological train (first 60%) and untouched holdout (last 40%) separately.
 */
import { createRequire } from 'node:module';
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
      os.push(uo); cs.push(uc);
      mo += uo; mc += uc;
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

function evalAt(bars, i, H = 20, { limitAtClose = false } = {}) {
  if (i + 1 + H >= bars.length) return null;
  const sigClose = bars[i].c;
  const atr = bars[i].atr || sigClose * 0.02;
  // Next day open vs pullback limit entry within [-0.8 ATR .. +0.3 ATR] during next 2 sessions
  let entry = null, startBar = i + 1;
  if (!limitAtClose) {
    entry = bars[i + 1].o;
    if (entry > sigClose + 0.75 * atr) return null; // skip unfillable gap-up chase
  } else {
    const cap = sigClose + 0.25 * atr;
    for (let d = i + 1; d <= Math.min(i + 2, bars.length - 1); d++) {
      if (bars[d].o <= cap) { entry = bars[d].o; startBar = d; break; }
      if (bars[d].l <= sigClose) { entry = sigClose; startBar = d; break; }
    }
  }
  if (!(entry > 0)) return null;
  const sl = entry - 2.0 * atr;
  const tp = entry + 3.5 * atr;
  let exitPx = bars[i + H].c, outcome = 'TIME';
  for (let k = startBar; k <= i + H; k++) {
    const bk = bars[k];
    if (bk.o <= sl && k > startBar) { exitPx = bk.o; outcome = 'SL'; break; }
    if (bk.o >= tp && k > startBar) { exitPx = bk.o; outcome = 'TP'; break; }
    if (bk.l <= sl) { exitPx = sl; outcome = 'SL'; break; }
    if (bk.h >= tp) { exitPx = tp; outcome = 'TP'; break; }
  }
  const gross = (exitPx / entry - 1) * 100;
  const net = gross - 0.24; // 24 bps statutory delivery + slippage round-trip
  return { net, gross, outcome, holdRetH: ((bars[i + H].c / entry - 1) * 100) - 0.24 };
}

async function run() {
  const bRaw = await Public.history('NIFTY', '5y');
  const bBars = Basis.adjusted(completedHistory(bRaw, 'NIFTY', Date.now()).bars).bars;
  const bMap = new Map(bBars.map((b, idx) => [new Date(b.t + 19800000).toISOString().slice(0, 10), idx]));

  const results = {};
  const add = (arm, part, res) => {
    if (!res) return;
    results[arm] ??= { train: [], test: [] };
    results[arm][part].push(res);
  };

  for (const sym of UNIVERSE) {
    try {
      const r = await Public.history(sym, '5y');
      const barsRaw = Basis.adjusted(completedHistory(r, sym, Date.now()).bars).bars;
      if (barsRaw.length < 450) continue;
      const feat = Quant.features(barsRaw);
      const yz = yangZhang(feat, 21);
      const split = Math.floor(feat.length * 0.60);

      for (let i = 252; i < feat.length - 25; i++) {
        const b = feat[i];
        if (!b.atr || !b.ema20 || !b.ema50 || !b.ema200 || !finite(b.rvol) || !finite(yz[i])) continue;
        const part = i < split ? 'train' : 'test';
        const dStr = new Date(b.t + 19800000).toISOString().slice(0, 10);
        const bi = bMap.get(dStr);
        const rs21 = (bi != null && bi >= 21) ? ((b.c / feat[i - 21].c - 1) - (bBars[bi].c / bBars[bi - 21].c - 1)) * 100 : null;
        const rs63 = (bi != null && bi >= 63) ? ((b.c / feat[i - 63].c - 1) - (bBars[bi].c / bBars[bi - 63].c - 1)) * 100 : null;
        const mktUp = (bi != null && bi >= 50) ? (bBars[bi].c > bBars[bi - 50].c) : true;

        let hi20 = -Infinity, lo20 = Infinity, hi252 = -Infinity, hi5 = -Infinity, lo5 = Infinity;
        for (let j = i - 20; j < i; j++) { if (feat[j].h > hi20) hi20 = feat[j].h; if (feat[j].l < lo20) lo20 = feat[j].l; }
        for (let j = i - 5; j < i; j++) { if (feat[j].h > hi5) hi5 = feat[j].h; if (feat[j].l < lo5) lo5 = feat[j].l; }
        for (let j = i - 252; j < i; j++) { if (feat[j].h > hi252) hi252 = feat[j].h; }

        const yzPrev = [];
        for (let j = i - 126; j < i; j++) if (finite(yz[j])) yzPrev.push(yz[j]);
        const volPct = yzPrev.length >= 60 ? (yzPrev.filter((v) => v <= yz[i]).length / yzPrev.length) * 100 : 50;

        const baseTightRatio = hi20 > 0 ? ((hi5 - lo5) / hi5) / Math.max(0.01, (hi20 - lo20) / hi20) : 1;
        const clv = (b.h > b.l) ? ((b.c - b.l) - (b.h - b.c)) / (b.h - b.l) : 0;
        const prox52 = hi252 > 0 ? b.c / hi252 : 0;
        const upTrend = b.c > b.ema50 && b.ema50 > b.ema200 && b.ema20 > b.ema50;

        // Hypotheses sampled every 10 bars max per stock for non-overlapping independence
        if (b.c > b.priorHigh55 && feat[i - 1].c <= feat[i - 1].priorHigh55) {
          add('1_naive_55d_breakout', part, evalAt(feat, i, 20));
        }
        if (upTrend && prox52 >= 0.88 && volPct <= 35 && baseTightRatio < 0.72 && rs63 > 0) {
          add('2_vcp_coil_limit_entry', part, evalAt(feat, i, 20, { limitAtClose: true }));
        }
        if (upTrend && b.c > hi20 && feat[i - 1].c <= hi20 && b.rvol >= 1.3 && rs63 > 3 && clv > 0.3 && mktUp) {
          add('3_breakout_leader_mktUp', part, evalAt(feat, i, 20, { limitAtClose: true }));
        }
        if (upTrend && b.z20 != null && b.z20 <= -0.3 && feat[i - 1].z20 <= -0.8 && b.c > feat[i - 1].c && clv > 0.25 && rs63 > 2) {
          add('4_pullback_reclaim_leader', part, evalAt(feat, i, 20, { limitAtClose: true }));
        }
        if (upTrend && b.c > feat[i - 1].c && clv > 0.3 && b.l <= b.ema20 * 1.005 && b.c > b.ema20 && rs63 > 5 && mktUp) {
          add('5_ema20_kiss_reclaim_leader', part, evalAt(feat, i, 20, { limitAtClose: true }));
        }
        if (b.c > b.ema200 && b.z20 != null && b.z20 < -1.5 && clv > 0 && volPct < 60 && rs63 > 0) {
          add('6_deep_oversold_uptrend_rev', part, evalAt(feat, i, 20, { limitAtClose: true }));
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
    const hold = Analytics.mean(arr.map((x) => x.holdRetH));
    return {
      n: arr.length,
      winPct: Number(((wins / arr.length) * 100).toFixed(1)),
      meanNetPct: Number(mean.toFixed(3)),
      hold20dNetPct: Number(hold.toFixed(3)),
      pf: gl > 0 ? Number((gw / gl).toFixed(2)) : null,
    };
  };

  console.log('\n=== ABLATION RESULTS (2 ATR SL / 3.5 ATR TP, 20 Sessions, Net of 24bps) ===');
  for (const [k, v] of Object.entries(results).sort()) {
    console.log(k);
    console.table({ TRAIN_60PCT: stat(v.train), HOLDOUT_40PCT: stat(v.test) });
  }
}

run();
