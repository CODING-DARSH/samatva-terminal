import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Leading = require('./worker-src/cloud/leading.cjs');
const Quant = require('./worker-src/cloud/quant.cjs');
const Providers = require('./worker-src/cloud/providers.cjs');
const PublicData = require('./worker-src/cloud/public-data.cjs');
const OriginalFinancials = require('./worker-src/lib/original-financials.cjs');
const Intraday = require('./worker-src/lib/intraday.cjs');
const { analyzeOrderPressure, computeMultiLevelOfi, isNseMarketOpen, upstoxHistory, upstoxDailyHistory } = await import('./worker-src/lib/hosted-upstox.mjs');

const OPEN_NOW_MS = Date.parse('2026-11-24T11:00:00+05:30'); // Tue 11:00 IST
const CLOSED_NOW_MS = Date.parse('2026-11-24T23:15:00+05:30'); // Tue 23:15 IST
const FRESH_TS = new Date(OPEN_NOW_MS - 15000).toISOString();
const STALE_TS = new Date(OPEN_NOW_MS - 180000).toISOString();

test('leading.cjs separates price Stochastic from StochRSI', () => {
  const bars = Array.from({ length: 60 }, (_, i) => ({
    t: i * 86400000,
    o: 100 + i,
    h: 105 + i + (i % 3),
    l: 95 + i,
    c: 100 + i + (i % 5 === 0 ? 4 : -1),
    v: 10000 + i * 10
  }));
  const enriched = Quant.features(bars);
  const last = enriched.at(-1);
  assert.ok(Number.isFinite(last.stochK));
  assert.ok(Number.isFinite(last.stochD));
  assert.ok(Number.isFinite(last.stochRsiK));
  assert.ok(Number.isFinite(last.stochRsiD));
  assert.notEqual(last.stochK, last.stochRsiK);
});

test('quant.cjs uses non-circular blockCI and broadened financial sector detection', () => {
  const values = Array.from({ length: 25 }, (_, i) => i + 1);
  const ci = Quant.blockCI(values, 200);
  assert.equal(ci.method, '95% percentile moving-block bootstrap');
  assert.ok(ci.low <= ci.high);

  const nbfc = Quant.quality({
    sector: 'Diversified NBFC & Capital Markets',
    revenueGrowth: 20,
    earningsGrowth: 20,
    roe: 18,
    profitMargins: 15,
    debtToEquityRatio: 4.5,
    freeCashflow: -10,
    operatingCashflow: -20,
    pe: 25
  });
  assert.equal(nbfc.financialSector, true);
  assert.equal(nbfc.rules.find(r => r.key === 'debtToEquityRatio').applicable, false);
});

test('providers.cjs caches up to 500 entries and original-financials supports non-March FY ends', async () => {
  for (let i = 0; i < 120; i++) {
    await Providers.cached('k:' + i, async () => i, 60000);
  }
  let calls = 0;
  const hit = await Providers.cached('k:0', async () => { calls++; return 999; }, 60000);
  assert.equal(hit, 0);
  assert.equal(calls, 0);

  const src = fs.readFileSync(path.resolve('worker-src/lib/original-financials.cjs'), 'utf8');
  assert.match(src, /-12-31/);
  assert.match(src, /-09-30/);
  assert.match(src, /-06-30/);
});

test('hosted-upstox.mjs calculates separate 5-level & total book imbalance, prevents null->0 coercion, separates timestamps, and excludes invalid/one-sided/stale rows', () => {
  assert.equal(isNseMarketOpen(OPEN_NOW_MS), true);
  assert.equal(isNseMarketOpen(CLOSED_NOW_MS), false);

  const instruments = [
    { symbol: 'RELIANCE', key: 'NSE_EQ|RELIANCE' },
    { symbol: 'TCS', key: 'NSE_EQ|TCS' },
    { symbol: 'CIRCUIT', key: 'NSE_EQ|CIRCUIT' },
    { symbol: 'NULLQTY', key: 'NSE_EQ|NULLQTY' },
    { symbol: 'MISMATCH', key: 'NSE_EQ|MISMATCH' },
    { symbol: 'STALECO', key: 'NSE_EQ|STALECO' }
  ];

  const byKey = new Map([
    ['NSE_EQ|RELIANCE', {
      instrument_token: 'NSE_EQ|RELIANCE',
      last_price: 2500,
      average_price: 2475,
      volume: 1500000,
      ohlc: { open: 2465, high: 2520, low: 2440, close: 2460 },
      timestamp: FRESH_TS,
      last_trade_time: String(OPEN_NOW_MS - 20000),
      total_buy_quantity: 1000,
      total_sell_quantity: 500,
      depth: {
        buy: [{ price: 2499, quantity: 300, orders: 4 }, { price: 2498, quantity: 200, orders: 2 }],
        sell: [{ price: 2501, quantity: 100, orders: 1 }, { price: 2502, quantity: 100, orders: 1 }]
      }
    }],
    ['NSE_EQ|TCS', {
      instrument_token: 'NSE_EQ|TCS',
      last_price: 4000,
      timestamp: FRESH_TS,
      last_trade_time: String(OPEN_NOW_MS - 18000),
      total_buy_quantity: 400,
      total_sell_quantity: 1200,
      depth: {
        buy: [{ price: 3999, quantity: 100, orders: 1 }],
        sell: [{ price: 4001, quantity: 300, orders: 3 }]
      }
    }],
    ['NSE_EQ|CIRCUIT', {
      instrument_token: 'NSE_EQ|CIRCUIT',
      last_price: 500,
      timestamp: FRESH_TS,
      total_buy_quantity: 9000,
      total_sell_quantity: 0,
      depth: {
        buy: [{ price: 500, quantity: 5000, orders: 12 }],
        sell: [{ price: 0, quantity: 0, orders: 0 }]
      }
    }],
    ['NSE_EQ|NULLQTY', {
      instrument_token: 'NSE_EQ|NULLQTY',
      last_price: 150,
      timestamp: FRESH_TS,
      total_buy_quantity: 500,
      total_sell_quantity: null,
      depth: {
        buy: [{ price: 149.5, quantity: 100, orders: 1 }],
        sell: [{ price: 150.5, quantity: null, orders: 1 }]
      }
    }],
    ['NSE_EQ|MISMATCH', {
      instrument_token: 'NSE_EQ|MISMATCH',
      last_price: 300,
      timestamp: FRESH_TS,
      total_buy_quantity: 50, // < fiveLevelBid (200) -> inconsistent -> INCOMPLETE
      total_sell_quantity: 100,
      depth: {
        buy: [{ price: 299, quantity: 200, orders: 1 }],
        sell: [{ price: 301, quantity: 50, orders: 1 }]
      }
    }],
    ['NSE_EQ|STALECO', {
      instrument_token: 'NSE_EQ|STALECO',
      last_price: 700,
      timestamp: STALE_TS,
      total_buy_quantity: 600,
      total_sell_quantity: 300,
      depth: {
        buy: [{ price: 699, quantity: 200, orders: 2 }],
        sell: [{ price: 701, quantity: 100, orders: 1 }]
      }
    }]
  ]);

  const res = analyzeOrderPressure(instruments, byKey, { nowMs: OPEN_NOW_MS });
  const rel = res.rows.find(r => r.symbol === 'RELIANCE');
  const cir = res.rows.find(r => r.symbol === 'CIRCUIT');
  const nul = res.rows.find(r => r.symbol === 'NULLQTY');
  const mis = res.rows.find(r => r.symbol === 'MISMATCH');
  const sta = res.rows.find(r => r.symbol === 'STALECO');

  // Separate 5-level vs total imbalance on RELIANCE: (500-200)/700 = 3/7, total = (1000-500)/1500 = 1/3
  assert.equal(rel.quality, 'LIVE');
  assert.equal(rel.rankable, true);
  assert.ok(Math.abs(rel.fiveLevelImbalance - 3 / 7) < 1e-12);
  assert.ok(Math.abs(rel.book - 1 / 3) < 1e-12);
  assert.notEqual(rel.asOf, res.retrievedAt);
  assert.notEqual(rel.lastTradeTime, rel.asOf);

  // One-sided genuine vs Incomplete null->0 protection
  assert.equal(cir.quality, 'ONE-SIDED');
  assert.equal(cir.oneSidedSide, 'BID_ONLY');
  assert.equal(cir.rankable, false);

  assert.equal(nul.quality, 'INCOMPLETE');
  assert.equal(nul.ask, null);
  assert.equal(nul.book, null);
  assert.equal(nul.fiveLevelImbalance, null);
  assert.equal(nul.rankable, false);

  assert.equal(mis.quality, 'INCOMPLETE');
  assert.equal(mis.fiveLevelImbalance, null);
  assert.equal(mis.book, null);
  assert.equal(mis.rankable, false);

  assert.equal(sta.quality, 'STALE');
  assert.equal(sta.rankable, false);

  // Bullish/bearish only contain LIVE two-sided instruments
  assert.deepEqual(res.bullish.map(r => r.symbol), ['RELIANCE']);
  assert.deepEqual(res.bearish.map(r => r.symbol), ['TCS']);
  assert.equal(res.summary.liveCount, 2);
  assert.equal(res.summary.excludedCount, 4);

  // Closed market marks everything STALE and produces zero bullish/bearish rankings
  const closedRes = analyzeOrderPressure(instruments, byKey, { nowMs: CLOSED_NOW_MS });
  assert.equal(closedRes.marketOpen, false);
  assert.equal(closedRes.bullish.length, 0);
  assert.equal(closedRes.bearish.length, 0);
  assert.equal(closedRes.rows.find(r => r.symbol === 'RELIANCE').quality, 'STALE');

  // Compact mode preserves weightedImbalance, Stoikov microPriceBiasBps, and compact L5 arrays for Dynamic OFI
  const compactRes = analyzeOrderPressure(instruments, byKey, { nowMs: OPEN_NOW_MS, compact: true });
  const cRel = compactRes.rows.find(r => r.symbol === 'RELIANCE');
  assert.ok(cRel.weightedImbalance > 3 / 7 && cRel.weightedImbalance < 1);
  assert.ok(Math.abs(cRel.microPrice - 2500.5) < 1e-12);
  assert.ok(Math.abs(rel.microPriceBiasBps - 2.0) < 1e-12);
  assert.ok(Math.abs(cRel.deepImbalance - 0.25) < 1e-12);
  assert.ok(Math.abs(cRel.rangePosPct - 75) < 1e-12);
  assert.ok(Math.abs(cRel.vwapDistPct - ((2500 - 2475) / 2475) * 100) < 1e-12);
  assert.ok(Math.abs(cRel.lotRatio - (5 / 6)) < 1e-12);
  assert.equal(cRel.volume, 1500000);
  assert.deepEqual(cRel.l5Bids, [[2499, 300], [2498, 200]]);
  assert.deepEqual(cRel.l5Asks, [[2501, 100], [2502, 100]]);
  assert.equal(compactRes.rows.find(r => r.symbol === 'NULLQTY').microPriceBiasBps, null);

  // Cont-Kukanov-Stoikov Multi-Level Dynamic OFI: bid price step-up + ask cancellation -> positive flow
  const ofiUp = computeMultiLevelOfi(
    { bids: cRel.l5Bids, asks: cRel.l5Asks },
    { bids: [[2500, 250], [2499, 200]], asks: [[2501, 60], [2502, 100]] }
  );
  assert.equal(ofiUp.changed, true);
  assert.ok(ofiUp.ofi > 100);
});

test('intraday.cjs and hosted-upstox.mjs support all 9 intraday timeframes plus Upstox daily history with chunking and complete ten-minute bars', async () => {
  for (const [f, r, expectedProvider] of [
    ['m1', '7d', 1], ['m3', '7d', 1], ['m5', '30d', 5], ['m10', '30d', 5],
    ['m15', '30d', 15], ['m20', '30d', 5], ['m30', '60d', 30], ['h1', '6mo', 60], ['h4', '6mo', 60]
  ]) {
    const req = Intraday.intradayRequest(f, r);
    assert.equal(req.providerSize, expectedProvider, `Unexpected providerSize for ${f} ${r}`);
  }

  // Mock Upstox V3 fetch calls and verify chunking on h1 6mo (> 1 quarter) + m10 resampling + days/1
  const origFetch = globalThis.fetch;
  const calledUrls = [];
  const sampleNow = Date.parse('2026-12-09T11:30:00+05:30');
  globalThis.fetch = async (url) => {
    const s = String(url);
    calledUrls.push(s);
    if (s.includes('/hours/1/')) {
      return new Response(JSON.stringify({
        status: 'success',
        data: {
          candles: [
            ['2026-12-08T10:15:00+05:30', 100, 102, 99, 101, 5000, 0],
            ['2026-12-08T09:15:00+05:30', 98, 101, 97, 100, 6000, 0]
          ]
        }
      }), { status: 200 });
    }
    if (s.includes('/hours/1') && s.includes('/intraday/')) {
      return new Response(JSON.stringify({
        status: 'success',
        data: {
          candles: [
            ['2026-12-09T11:15:00+05:30', 102, 103, 101.5, 102.5, 2500, 0],
            ['2026-12-09T09:15:00+05:30', 101, 102.2, 100.8, 102, 4200, 0]
          ]
        }
      }), { status: 200 });
    }
    if (s.includes('/minutes/5/')) {
      return new Response(JSON.stringify({
        status: 'success',
        data: {
          candles: [
            ['2026-12-08T09:15:00+05:30', 100, 101, 99.5, 100.5, 1000, 0],
            ['2026-12-08T09:20:00+05:30', 100.5, 102, 100, 101.5, 1200, 0],
            ['2026-12-08T09:30:00+05:30', 101.5, 102.5, 101, 102, 900, 0]
          ]
        }
      }), { status: 200 });
    }
    if (s.includes('/minutes/5')) {
      return new Response(JSON.stringify({ status: 'success', data: { candles: [] } }), { status: 200 });
    }
    return new Response(JSON.stringify({
      status: 'success',
      data: {
        candles: [
          ['2026-12-08T00:00:00+05:30', 99, 102, 98.5, 101.5, 120000, 0],
          ['2026-12-07T00:00:00+05:30', 97, 100, 96.5, 99, 110000, 0]
        ]
      }
    }), { status: 200 });
  };
  try {
    const h1 = await upstoxHistory('NSE_EQ|INE551C01044', 'h1', '6mo', 'tok', sampleNow);
    assert(calledUrls.filter(u => u.includes('/hours/1/')).length >= 2, '6mo h1 must chunk into >=2 80d slices');
    assert.equal(h1.bars.length, 3); // 09:15, 10:15 (Dec 8) + 09:15 (Dec 9)
    assert.equal(h1.forming?.c, 102.5); // 11:15 Dec 9 is still forming at 11:30

    const m10 = await upstoxHistory('NSE_EQ|INE551C01044', 'm10', '30d', 'tok', sampleNow);
    // The 09:25 constituent is missing. Never display the 09:30 half as an entire 10-minute candle.
    assert.deepEqual(m10.bars.map(b=>b.t),[Date.parse('2026-12-08T09:15:00+05:30')]);
    assert.equal(m10.bars[0].v,2200);
    assert.equal(m10.bars[0].c,101.5);
    assert.equal(m10.bars[0].h, 102);

    const d = await upstoxDailyHistory('NSE_EQ|INE551C01044', '1y', 'tok', sampleNow);
    assert.equal(d.bars.length, 2);
    assert.equal(d.source, 'Upstox NSE daily history');
    const mock=(candles)=>new Response(JSON.stringify({status:'success',data:{candles}}),{status:200});
    const sample=['2026-12-08T09:15:00+05:30',100,104,99,101,100];
    globalThis.fetch=async()=>mock([sample,[...sample.slice(0,4),102,100]]);
    await assert.rejects(upstoxHistory('NSE_EQ|INE551C01044','m10','30d','tok',sampleNow),/Conflicting intraday bars/);
    await assert.rejects(upstoxDailyHistory('NSE_EQ|INE551C01044','1y','tok',sampleNow),/Conflicting daily bars/);
    globalThis.fetch=async url=>String(url).includes('/intraday/')?mock([sample]):new Response('{}',{status:503});
    await assert.rejects(upstoxHistory('NSE_EQ|INE551C01044','m10','30d','tok',sampleNow));
    await assert.rejects(upstoxDailyHistory('NSE_EQ|INE551C01044','1y','tok',sampleNow));
  } finally {
    globalThis.fetch = origFetch;
  }
});
