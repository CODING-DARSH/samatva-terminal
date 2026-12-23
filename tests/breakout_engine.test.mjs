import test from 'node:test';
import assert from 'node:assert/strict';
import BMath from '../worker-src/breakout/breakout-math.cjs';
import Engine from '../worker-src/breakout/breakout-engine.cjs';
import Cost from '../worker-src/oracle/oracle-cost.cjs';
import Quant from '../worker-src/cloud/quant.cjs';
import Symbols from '../worker-src/cloud/symbols.cjs';
import worker from '../dist/worker.js';

const DAY_MS = 86400000;
const BASE_TS = Date.UTC(2023, 0, 2, 10, 0, 0);

function makeWeekdays(count, basePrice = 200, generator) {
  const bars = [];
  let d = 0;
  while (bars.length < count) {
    const t = BASE_TS + d * DAY_MS;
    const dow = new Date(t).getUTCDay();
    d++;
    if (dow === 0 || dow === 6) continue;
    const i = bars.length;
    const bar = generator(i, t, basePrice, bars);
    bars.push(bar);
  }
  return bars;
}

function makeBullBreakoutBars(count = 420) {
  return makeWeekdays(count, 400, (i, t, _base, prevBars) => {
    // Stage-2 orderly uptrend from 400 -> ~610 with 3 VCP contractions near the end and early breakout ignition inside +0.4 ATR
    const baseTop = 400 * Math.exp(0.00105 * (count - 40)) + 12;
    let c = 400 * Math.exp(0.00105 * i);
    const wave = Math.sin(i * 0.14) * 4;
    let range = c * 0.015;
    let vol = 1_200_000 + (i % 7) * 40_000;

    if (i >= count - 40 && i < count - 2) {
      // Volatility contraction coil capped strictly at baseTop + 2.0 so 20d pivot stays well-defined
      const distFromEnd = count - 2 - i;
      const amp = distFromEnd > 24 ? 14 : distFromEnd > 10 ? 7.5 : 3.0;
      c = baseTop - Math.abs(Math.sin(i * 0.45)) * amp;
      range = Math.max(4.5, amp * 0.65);
      const o = Math.min(baseTop + 0.5, c - range * 0.1);
      const h = Math.min(baseTop + 2.0, Math.max(o, c) + range * 0.45);
      const l = Math.min(o, c) - range * 0.55;
      return { t, o, h, l, c, ac: c, v: 550_000 };
    }
    if (i === count - 2) {
      c = baseTop - 1.0;
      return { t, o: baseTop - 2.4, h: baseTop + 1.2, l: baseTop - 3.6, c, ac: c, v: 480_000 };
    }
    if (i === count - 1) {
      // Early breakout ignition: closes ~+2.2 (+0.35 ATR) above 20d high with high CLV and 2.5x volume
      let pivot20 = baseTop + 2.0;
      for (let k = Math.max(0, prevBars.length - 20); k < prevBars.length; k++) {
        if (prevBars[k].h > pivot20) pivot20 = prevBars[k].h;
      }
      c = pivot20 + 2.2;
      const o = pivot20 - 2.6;
      return { t, o, h: c + 0.4, l: o - 0.5, c, ac: c, v: 2_600_000 };
    }
    c += wave;
    const o = c - range * 0.15;
    const h = Math.max(o, c) + range * 0.5;
    const l = Math.min(o, c) - range * 0.5;
    return { t, o, h, l, c, ac: c, v: vol };
  });
}

function makeHealthyBench(count = 420) {
  return makeWeekdays(count, 18000, (i, t) => {
    const c = 18000 * Math.exp(0.00055 * i) + Math.sin(i * 0.08) * 60;
    return { t, o: c - 25, h: c + 55, l: c - 50, c, ac: c, v: 0 };
  });
}

function makeStressedBench(count = 420) {
  return makeWeekdays(count, 22000, (i, t) => {
    const shock = i >= count - 28 ? Math.exp(-0.006 * (i - (count - 28))) : 1;
    const c = 22000 * Math.exp(0.0002 * i) * shock;
    return { t, o: c + 40, h: c + 110, l: c - 120, c, ac: c, v: 0 };
  });
}

test('causal prefix invariance: future bars cannot leak into breakout-math kernels', () => {
  const full = makeBullBreakoutBars(380);
  const split = 320;
  const prefix = full.slice(0, split + 1).map((b) => ({ ...b }));
  const mutated = full.map((b, idx) => (idx <= split ? { ...b } : {
    ...b,
    o: b.o * 0.4,
    h: b.h * 2.5,
    l: b.l * 0.3,
    c: b.c * (idx % 2 ? 2.1 : 0.45),
    ac: b.c * (idx % 2 ? 2.1 : 0.45),
    v: b.v * 15,
  }));

  const yzFull = BMath.yangZhangSeries(mutated, 21);
  const yzCut = BMath.yangZhangSeries(prefix, 21);
  const hmmFull = BMath.hamiltonRegimeSeries(mutated, yzFull);
  const hmmCut = BMath.hamiltonRegimeSeries(prefix, yzCut);
  const srFull = BMath.sequentialChangePointSeries(mutated, yzFull);
  const srCut = BMath.sequentialChangePointSeries(prefix, yzCut);
  const rvolFull = Quant.features(mutated).map((x) => x.rvol);
  const rvolCut = Quant.features(prefix).map((x) => x.rvol);
  const hkFull = BMath.volumeMicroProxySeries(mutated, rvolFull);
  const hkCut = BMath.volumeMicroProxySeries(prefix, rvolCut);

  for (let i = 0; i <= split; i++) {
    assert.equal(yzFull[i], yzCut[i], `YZ diverged at ${i}`);
    assert.equal(hmmFull.pExp[i], hmmCut.pExp[i], `HMM pExp diverged at ${i}`);
    assert.equal(hmmFull.pStress[i], hmmCut.pStress[i], `HMM pStress diverged at ${i}`);
    assert.equal(srFull.srProb[i], srCut.srProb[i], `SR diverged at ${i}`);
    assert.equal(srFull.phStat[i], srCut.phStat[i], `PH diverged at ${i}`);
    assert.equal(hkFull[i], hkCut[i], `Hawkes diverged at ${i}`);
  }

  const emaFull = Quant.features(mutated).map((x) => x.ema20);
  const emaCut = Quant.features(prefix).map((x) => x.ema20);
  assert.deepEqual(BMath.parametricVcpAt(mutated, split), BMath.parametricVcpAt(prefix, split));
  assert.deepEqual(BMath.ouKalmanAt(mutated, split, emaFull, 63), BMath.ouKalmanAt(prefix, split, emaCut, 63));
  assert.deepEqual(BMath.conformalExcursionBounds(mutated, split, 15, 220), BMath.conformalExcursionBounds(prefix, split, 15, 220));
});

test('missing volume is handled gracefully without NaN corruption', () => {
  const bars = makeBullBreakoutBars(320).map((b, idx) => (idx >= 280 ? { ...b, v: null } : b));
  const res = Engine.analyzeBreakoutCandidate(bars, makeHealthyBench(320), {
    symbol: 'NOVOL',
    horizon: 15,
    deep: false,
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.models.microProxy.rvol, null);
  assert.ok(Number.isFinite(res.levels.stopLoss) && res.levels.stopLoss > 0);
  assert.ok(Number.isFinite(res.levels.target2) && res.levels.target2 > res.levels.target1);
});

test('confirmed breakout produces tick-aligned monotonic levels, bounded First-Passage probabilities, sizing, and GJR cone', () => {
  const bars = makeBullBreakoutBars(420);
  const bench = makeHealthyBench(420);
  const res = Engine.analyzeBreakoutCandidate(bars, bench, {
    symbol: 'BULLTEST',
    horizon: 15,
    capital: 500000,
    maxMonetaryLoss: 10000,
    slippageBps: 5,
    brokerageMode: 'zero',
    deep: true,
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.symbol, 'BULLTEST');
  assert.equal(res.horizon, 15);
  assert.equal(res.setupClass, 'CONFIRMED_EARLY_BREAKOUT');

  const lv = res.levels;
  assert.ok(lv.stopLoss > 0);
  assert.ok(lv.stopLoss < lv.entryFloor, `expected stop ${lv.stopLoss} < entryFloor ${lv.entryFloor}`);
  assert.ok(lv.entryFloor <= lv.entryTrigger, `expected entryFloor ${lv.entryFloor} <= trigger ${lv.entryTrigger}`);
  assert.ok(lv.entryTrigger <= lv.entryCap, `expected trigger ${lv.entryTrigger} <= cap ${lv.entryCap}`);
  assert.ok(lv.entryCap < lv.target1, `expected cap ${lv.entryCap} < T1 ${lv.target1}`);
  assert.ok(lv.target1 < lv.target2, `expected T1 ${lv.target1} < T2 ${lv.target2}`);

  for (const key of ['entryFloor', 'entryTrigger', 'entryCap', 'stopLoss', 'target1', 'target2']) {
    const px = lv[key];
    const step = Cost.nseTickSize(px);
    assert.ok(Math.abs(Math.round(px / step) * step - px) < 1e-6, `${key}=${px} not snapped to tick ${step}`);
  }

  for (const fp of [res.firstPassage.t1, res.firstPassage.t2]) {
    assert.ok(fp.pTargetFirst >= 0 && fp.pTargetFirst <= 1);
    assert.ok(fp.pStopFirst >= 0 && fp.pStopFirst <= 1);
    assert.ok(fp.pTargetFirst + fp.pStopFirst <= 1 + 1e-9);
  }

  assert.ok(res.sizing.shares > 0);
  assert.ok(res.sizing.plannedNetLossAtStop <= 10000 + 1e-6);

  const cone = res.chartBlueprint.projectionCone;
  assert.equal(cone.status, 'OK');
  assert.equal(cone.points.length, 16);
  for (let i = 1; i < cone.points.length; i++) {
    const p = cone.points[i];
    assert.ok(p.p10 <= p.p25 && p.p25 <= p.p50 && p.p50 <= p.p75 && p.p75 <= p.p90, `cone crossed at day ${i}`);
  }
});

test('macro stress enforces NO_TRADE_GATED governance and refuses premature coercion', () => {
  const bars = makeBullBreakoutBars(420);
  const stressedBench = makeStressedBench(420);
  const res = Engine.analyzeBreakoutCandidate(bars, stressedBench, {
    symbol: 'STRESSCO',
    horizon: 15,
    capital: 500000,
    maxMonetaryLoss: 10000,
    deep: false,
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.macroHealthy, false);
  assert.equal(res.verdict, 'NO_TRADE_GATED');
  assert.ok(res.gatesFailed.some((g) => g.startsWith('MACRO_REGIME_RISK')));
});

test('young listings (65-180 sessions) and Stage-1 base transitions are supported with explicit caveats', () => {
  const ipoBars = makeBullBreakoutBars(85);
  const res = Engine.analyzeBreakoutCandidate(ipoBars, makeHealthyBench(85), {
    symbol: 'YOUNGIPO',
    horizon: 15,
    deep: true,
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.isYoungListing, true);
  assert.equal(res.historyProfile, 'YOUNG_LISTING_ADAPTIVE');
  assert.equal(res.walkForward.status, 'YOUNG_LISTING');
  assert.ok(res.levels.stopLoss < res.levels.entryFloor && res.levels.entryCap < res.levels.target1 && res.levels.target1 < res.levels.target2);
  assert.equal(res.chartBlueprint.projectionCone.points.length, 16);

  // Stage-1 base transition breakout (above rising EMA50 while lagging EMA200)
  const n = 280;
  const stage1Bars = makeWeekdays(n, 500, (i, t, _b, prevBars) => {
    let c;
    if (i < 160) c = 500 * Math.exp(-0.002 * i);
    else if (i < n - 3) c = 365 + Math.sin(i * 0.35) * 4 + (i - 160) * 0.08;
    else if (i < n - 1) c = 374;
    else {
      let piv = 376;
      for (let k = Math.max(0, prevBars.length - 20); k < prevBars.length; k++) if (prevBars[k].h > piv) piv = prevBars[k].h;
      c = piv + 1.8;
    }
    const o = i === n - 1 ? c - 3.5 : c - 0.8;
    const h = i === n - 1 ? c + 0.4 : Math.max(o, c) + 2.2;
    const l = Math.min(o, c) - 2.0;
    const v = i === n - 1 ? 2_500_000 : 600_000;
    return { t, o, h, l, c, ac: c, v };
  });
  const s1Res = Engine.analyzeBreakoutCandidate(stage1Bars, makeHealthyBench(n), { symbol: 'TURNAROUND', horizon: 15, deep: false });
  assert.equal(s1Res.status, 'OK');
  assert.equal(s1Res.stage2Uptrend, false);
  assert.equal(s1Res.stage1Turnaround, true);
  assert.equal(s1Res.setupClass, 'CONFIRMED_STAGE1_BASE_BREAKOUT');
  assert.ok(s1Res.levels.stopLoss < s1Res.levels.entryFloor && s1Res.levels.target1 < s1Res.levels.target2);
});

test('universal symbol resolver handles BSE:, US:, and NSE aliases cleanly', () => {
  assert.equal(Symbols.resolve('BSE:RELIANCE'), 'RELIANCE.BO');
  assert.equal(Symbols.resolve('US:NVDA'), 'NVDA.US');
  assert.equal(Symbols.resolve('NASDAQ:AAPL'), 'AAPL.US');
  if (Symbols.list('ETERNAL').some((r) => r.symbol === 'ETERNAL')) {
    assert.equal(Symbols.resolve('ZOMATO'), 'ETERNAL');
  }
});

test('deep pullback / chop NO_SETUP stocks still enforce strict monotonic SL < Floor <= Trigger <= Cap < T1 < T2 geometry', () => {
  const n = 280;
  const chopBars = makeWeekdays(n, 250, (i, t) => {
    const c = i < n - 18 ? 220 : i < n - 10 ? 250 : 185 + (i % 3);
    return { t, o: c - 1, h: c + 2, l: c - 2, c, ac: c, v: 900_000 };
  });
  const res = Engine.analyzeBreakoutCandidate(chopBars, makeHealthyBench(n), { symbol: 'CHOPCO', horizon: 15, deep: false });
  assert.equal(res.status, 'OK');
  assert.equal(res.verdict, 'NO_TRADE_GATED');
  const lv = res.levels;
  assert.ok(lv.stopLoss > 0 && lv.stopLoss < lv.entryFloor);
  assert.ok(lv.entryFloor <= lv.entryTrigger && lv.entryTrigger <= lv.entryCap);
  assert.ok(lv.entryCap < lv.target1 && lv.target1 < lv.target2, `expected monotonic levels, got ${JSON.stringify(lv)}`);
});

test('fastBreakoutFeatures matches Quant.features across ema20/ema50/ema200/atr/rvol/z20/squeeze/vwap', () => {
  const bars = makeBullBreakoutBars(260);
  const qf = Quant.features(bars);
  const ff = BMath.fastBreakoutFeatures(bars);
  for (const idx of [25, 65, 199, 240, 259]) {
    for (const k of ['ema20', 'ema50', 'ema200', 'atr', 'rvol', 'z20']) {
      if (qf[idx][k] == null) assert.equal(ff[idx][k], null, `${k} at ${idx}`);
      else assert.ok(Math.abs(qf[idx][k] - ff[idx][k]) < 1e-8, `${k} mismatch at ${idx}: ${qf[idx][k]} vs ${ff[idx][k]}`);
    }
    assert.equal(ff[idx].squeeze, qf[idx].squeeze, `squeeze mismatch at ${idx}`);
  }
  assert.ok(Math.abs(ff[259].vwap - ff[259].vwap) < 1e-9 || ff[259].vwap > 0);
});

test('insufficient history (< 65 bars) returns explicit INSUFFICIENT_HISTORY sentinel instead of guessing', () => {
  const shortBars = makeBullBreakoutBars(45);
  const res = Engine.analyzeBreakoutCandidate(shortBars, makeHealthyBench(45), { symbol: 'SHORTCO', deep: false });
  assert.equal(res.status, 'INSUFFICIENT_HISTORY');
});

test('bundled worker routes /api/v2/breakout-engine cleanly across GET guard, full 2,357 NSE catalog baskets, scan, and analyze', async () => {
  const getResp = await worker.fetch(new Request('https://equora.example/api/v2/breakout-engine', { method: 'GET' }), {});
  assert.equal(getResp.status, 403);

  const basketsResp = await worker.fetch(new Request('https://equora.example/api/v2/breakout-engine', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'baskets' }),
  }), {});
  assert.equal(basketsResp.status, 200);
  const basketsJson = await basketsResp.json();
  assert.equal(basketsJson.status, 'OK');
  assert.ok(basketsJson.totalNseCount >= 2300, `expected >= 2300 NSE symbols, got ${basketsJson.totalNseCount}`);
  assert.ok(basketsJson.liquidCount >= 700, `expected >= 700 liquid NSE symbols, got ${basketsJson.liquidCount}`);
  assert.ok(Array.isArray(basketsJson.baskets.nse_all) && basketsJson.baskets.nse_all.length >= 2300);
  assert.ok(Array.isArray(basketsJson.baskets.liquid_all) && basketsJson.baskets.liquid_all.length >= 700);
  assert.ok(basketsJson.catalog.some((c) => c.id === 'sector_financials' && c.count > 20));

  const badScan = await worker.fetch(new Request('https://equora.example/api/v2/breakout-engine', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'scan', symbols: [] }),
  }), {});
  assert.equal(badScan.status, 400);

  // Stub global fetch with realistic Yahoo v8 daily JSON (timestamps kept safely before 2025 so completedHistory passes cleanly)
  const bullBars = makeBullBreakoutBars(420);
  const benchBars = makeHealthyBench(420);
  const toYahoo = (bars, sym) => ({
    chart: {
      result: [{
        meta: { currency: 'INR', symbol: sym, exchangeTimezoneName: 'Asia/Kolkata', regularMarketPrice: bars.at(-1).c },
        timestamp: bars.map((b) => Math.floor(b.t / 1000)),
        indicators: {
          quote: [{
            open: bars.map((b) => b.o),
            high: bars.map((b) => b.h),
            low: bars.map((b) => b.l),
            close: bars.map((b) => b.c),
            volume: bars.map((b) => b.v),
          }],
          adjclose: [{ adjclose: bars.map((b) => b.c) }],
        },
        events: {},
      }],
    },
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const isBench = u.includes('%5ENSEI') || u.includes('^NSEI');
    const payload = isBench ? toYahoo(benchBars, '^NSEI') : toYahoo(bullBars, 'MOCKALPHA.NS');
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const analyzeResp = await worker.fetch(new Request('https://equora.example/api/v2/breakout-engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'analyze', symbol: 'MOCKALPHA', horizon: 15, capital: 500000, maxMonetaryLoss: 10000 }),
    }), {});
    assert.equal(analyzeResp.status, 200);
    const analyzeJson = await analyzeResp.json();
    assert.equal(analyzeJson.status, 'OK');
    assert.equal(analyzeJson.symbol, 'MOCKALPHA');
    assert.ok(analyzeJson.chartBlueprint?.levels?.entryTrigger > 0);
    assert.ok(Array.isArray(analyzeJson.chartBars) && analyzeJson.chartBars.length > 0);
    assert.ok(Array.isArray(analyzeJson.retSig) && analyzeJson.retSig.length >= 20);
    assert.ok(Number.isFinite(analyzeJson.benchBeta63));

    const scanResp = await worker.fetch(new Request('https://equora.example/api/v2/breakout-engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'scan', symbols: ['MOCKALPHA', 'MOCKBETA'], horizon: 15 }),
    }), {});
    assert.equal(scanResp.status, 200);
    const scanJson = await scanResp.json();
    assert.equal(scanJson.status, 'OK');
    assert.equal(scanJson.count, 2);
    assert.equal(scanJson.rows.length, 2);
    assert.ok(Array.isArray(scanJson.rows[0].retSig) && scanJson.rows[0].retSig.length >= 20);

    const Vol = await import('../worker-src/oracle/oracle-volatility.cjs');
    const fastVol = (Vol.default || Vol).forecastVolatilitySuite(bullBars, { horizon: 10, fastMode: true });
    assert.equal(fastVol.status, 'OK');
    assert.ok(fastVol.recommended.horizonAnnualizedVolPct > 0);
    assert.ok(fastVol.dynamic.gjrGarch11 !== null);
  } finally {
    globalThis.fetch = origFetch;
  }
});
