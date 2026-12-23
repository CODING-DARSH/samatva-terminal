import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { nicePriceStep, nicePriceTicks, precisionBattleLevels } from '../hosted-assets/chart-math.js';
import { enrichIndicators } from '../hosted-assets/indicator-library.js';
import { analyzeOptionChainPayload } from '../worker-src/lib/derivatives-levels.mjs';

const require = createRequire(import.meta.url);
const Intraday = require('../worker-src/lib/intraday.cjs');

test('intradayRequest supports deep 7d/60d/6mo/1y windows and 60m hourly source', () => {
  assert.deepEqual(Intraday.intradayRequest('m3', '7d'), { size: 3, days: 7, providerSize: 1 });
  assert.deepEqual(Intraday.intradayRequest('m15', '60d'), { size: 15, days: 60, providerSize: 15 });
  assert.deepEqual(Intraday.intradayRequest('h1', '6mo'), { size: 60, days: 180, providerSize: 60 });
  assert.deepEqual(Intraday.intradayRequest('h4', '1y'), { size: 240, days: 365, providerSize: 60 });
});

test('publicCandles preserves sparse 1m->3m buckets while keeping 5m->15m strict', () => {
  // 2026-11-26 09:15 IST = 03:45 UTC
  const t0Sec = Math.floor(Date.UTC(2026, 10, 26, 3, 45, 0) / 1000);
  const nowMs = (t0Sec + 240) * 1000;

  const sparse1mResult = {
    meta: { dataGranularity: '1m', exchangeTimezoneName: 'Asia/Kolkata' },
    timestamp: [t0Sec, t0Sec + 120], // middle 1m candle omitted by Yahoo
    indicators: {
      quote: [{
        open: [25800, 25805],
        high: [25810, 25818],
        low: [25796, 25802],
        close: [25806, 25815],
        volume: [120, 95],
      }],
    },
  };
  const m3 = Intraday.publicCandles(sparse1mResult, 3, 7, nowMs, 1);
  assert.equal(m3.bars.length, 1);
  assert.equal(m3.bars[0].o, 25800);
  assert.equal(m3.bars[0].h, 25818);
  assert.equal(m3.bars[0].l, 25796);
  assert.equal(m3.bars[0].c, 25815);

  const sparse5mResult = {
    meta: { dataGranularity: '5m', exchangeTimezoneName: 'Asia/Kolkata' },
    timestamp: [t0Sec, t0Sec + 600], // middle 5m candle missing in a 15m bar
    indicators: {
      quote: [{
        open: [25800, 25820],
        high: [25815, 25835],
        low: [25795, 25810],
        close: [25812, 25830],
        volume: [300, 310],
      }],
    },
  };
  const m15 = Intraday.publicCandles(sparse5mResult, 15, 30, (t0Sec + 960) * 1000, 5);
  assert.equal(m15.bars.length, 0);

  const yahoo1hResult = {
    meta: { dataGranularity: '1h', exchangeTimezoneName: 'Asia/Kolkata' },
    timestamp: [t0Sec, t0Sec + 3600],
    indicators: {
      quote: [{
        open: [25800, 25825],
        high: [25840, 25860],
        low: [25790, 25810],
        close: [25825, 25855],
        volume: [1200, 1400],
      }],
    },
  };
  const h1 = Intraday.publicCandles(yahoo1hResult, 60, 180, (t0Sec + 7200) * 1000, 60);
  assert.equal(h1.bars.length, 2);
});

test('enrichIndicators computes wick-weighted barDelta and Cumulative Volume Delta (cvd)', () => {
  const sample = [
    { t: 1, o: 100, h: 110, l: 100, c: 110, v: 1000 }, // full close at high -> pressure +1 -> +1000
    { t: 2, o: 110, h: 110, l: 100, c: 100, v: 400 },  // full close at low -> pressure -1 -> -400
    { t: 3, o: 100, h: 110, l: 100, c: 108, v: 500 },  // close near high -> (216-210)/10 = +0.6 -> +300
  ];
  const enriched = enrichIndicators(sample);
  assert.equal(enriched[0].barDelta, 1000);
  assert.equal(enriched[0].cvd, 1000);
  assert.equal(enriched[1].barDelta, -400);
  assert.equal(enriched[1].cvd, 600);
  assert.ok(Math.abs(enriched[2].barDelta - 300) < 1e-6);
  assert.ok(Math.abs(enriched[2].cvd - 900) < 1e-6);
});

test('nicePriceStep and nicePriceTicks snap Nifty intraday ranges to crisp 20-point steps', () => {
  const step = nicePriceStep(25650, 25930, 12);
  assert.equal(step, 20);
  const ticks = nicePriceTicks(25650, 25930, 12);
  assert.deepEqual(ticks, [25660, 25680, 25700, 25720, 25740, 25760, 25780, 25800, 25820, 25840, 25860, 25880, 25900, 25920]);
});

test('analyzeOptionChainPayload extracts CE/PE walls, PCR, Max Pain, straddle & futures basis', () => {
  const payload = {
    records: {
      underlyingValue: 25805,
      expiryDates: ['03-Dec-2026', '10-Dec-2026'],
      data: [
        { expiryDate: '03-Dec-2026', strikePrice: 25700, CE: { openInterest: 15000, changeinOpenInterest: 1000, lastPrice: 175 }, PE: { openInterest: 145000, changeinOpenInterest: 35000, lastPrice: 48 } },
        { expiryDate: '03-Dec-2026', strikePrice: 25750, CE: { openInterest: 32000, changeinOpenInterest: 4000, lastPrice: 138 }, PE: { openInterest: 95000, changeinOpenInterest: 18000, lastPrice: 64 } },
        { expiryDate: '03-Dec-2026', strikePrice: 25800, CE: { openInterest: 85000, changeinOpenInterest: 12000, lastPrice: 102 }, PE: { openInterest: 110000, changeinOpenInterest: 21000, lastPrice: 94 } },
        { expiryDate: '03-Dec-2026', strikePrice: 25900, CE: { openInterest: 175000, changeinOpenInterest: 42000, lastPrice: 54 }, PE: { openInterest: 18000, changeinOpenInterest: -2000, lastPrice: 155 } },
        { expiryDate: '03-Dec-2026', strikePrice: 26000, CE: { openInterest: 210000, changeinOpenInterest: 55000, lastPrice: 24 }, PE: { openInterest: 9000, changeinOpenInterest: -500, lastPrice: 230 } },
      ],
    },
  };
  const analyzed = analyzeOptionChainPayload(payload, 'NIFTY', { price: 25868, contract: 'NIFTY DEC FUT' });
  assert.equal(analyzed.available, true);
  assert.equal(analyzed.spot, 25805);
  assert.equal(analyzed.futuresBasis, 63);
  assert.equal(analyzed.atmStrike, 25800);
  assert.equal(analyzed.straddlePts, 196);
  assert.equal(analyzed.ceWalls[0].strike, 26000);
  assert.equal(analyzed.peWalls[0].strike, 25700);
  assert.ok(analyzed.pcr > 0);
});

test('precisionBattleLevels generates separated CE and PE battle trigger ladders from technical + OI confluence', () => {
  const day1Start = Date.UTC(2026, 10, 25, 3, 45, 0);
  const day2Start = Date.UTC(2026, 10, 26, 3, 45, 0);
  const bars = [];
  for (let i = 0; i < 40; i++) {
    const base = 25780 + Math.sin(i / 4) * 95;
    bars.push({
      t: day1Start + i * 300000,
      o: base - 6,
      h: base + 18,
      l: base - 16,
      c: base + 4,
      v: 1200 + i * 15,
      atr: 22,
      sessionVWAP: 25790,
      structure: { events: i === 10 ? [{ type: 'HH', price: 25870 }] : i === 25 ? [{ type: 'LL', price: 25710 }] : [] },
    });
  }
  for (let i = 0; i < 20; i++) {
    const base = 25805 - i * 1.5;
    bars.push({
      t: day2Start + i * 300000,
      o: base + 3,
      h: base + 12,
      l: base - 10,
      c: base,
      v: 1500 + i * 20,
      atr: 20,
      sessionVWAP: 25795,
      structure: { events: [] },
    });
  }
  const derivatives = {
    available: true,
    spot: 25776,
    maxPain: 25800,
    impliedUpper: 25955,
    impliedLower: 25665,
    ceWalls: [{ strike: 25900 }, { strike: 26000 }, { strike: 26050 }],
    peWalls: [{ strike: 25750 }, { strike: 25700 }, { strike: 25650 }],
  };
  const res = precisionBattleLevels(bars, bars.length - 1, derivatives);
  assert.ok(res.ce.length >= 2 && res.ce.length <= 4);
  assert.ok(res.pe.length >= 2 && res.pe.length <= 4);
  assert.ok(res.ce.every((lvl) => lvl.price > res.spotPrice));
  assert.ok(res.pe.every((lvl) => lvl.price < res.spotPrice));
  for (let i = 1; i < res.ce.length; i++) assert.ok(res.ce[i].price > res.ce[i - 1].price);
  for (let i = 1; i < res.pe.length; i++) assert.ok(res.pe[i].price < res.pe[i - 1].price);
  assert.ok(res.ce.some((lvl) => lvl.oiTagged) || res.pe.some((lvl) => lvl.oiTagged));
});
