import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseGoogleNewsRss, classifyNseAnnouncements, scoreHeadlineText } from '../worker-src/conviction/conviction-web.mjs';

const require = createRequire(import.meta.url);
const ConvictionMath = require('../worker-src/conviction/conviction-math.cjs');

function makeBars(count, driftFn, startPrice = 100) {
  const startMs = Date.UTC(2024, 0, 1, 3, 45);
  const bars = [];
  let px = startPrice, ms = startMs;
  while (bars.length < count) {
    const dow = new Date(ms).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const i = bars.length;
      const ret = driftFn(i);
      const o = Number(px.toFixed(2));
      const c = Number(Math.max(5, o * (1 + ret)).toFixed(2));
      const h = Number((Math.max(o, c) * 1.011).toFixed(2));
      const l = Number((Math.min(o, c) * 0.990).toFixed(2));
      const v = 500000 + (i === count - 1 && ret > 0 ? 1200000 : (i % 10) * 20000);
      bars.push({ t: ms, o, h, l, c, v });
      px = c;
    }
    ms += 86400000;
  }
  return bars;
}

test('conviction-web.mjs accurately scores headlines and filters unsafe URLs', () => {
  const bull = scoreHeadlineText('L&T wins mega ₹8,500 crore order as EBITDA margin expands; Jefferies raises target');
  assert.ok(bull.score >= 2.0 && bull.label === 'Bullish');
  const bear = scoreHeadlineText('SEBI imposes fine as CFO resigns following profit plunges in Q3');
  assert.ok(bear.score <= -2.0 && bear.label === 'Bearish');

  const rssXml = `<rss><channel>
    <item><title>TCS wins multi-year mega order - Economic Times</title><link>https://economictimes.indiatimes.com/tcs</link><source>Economic Times</source><pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate></item>
    <item><title>Bad Link Test</title><link>javascript:alert(1)</link><source>X</source><pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate></item>
  </channel></rss>`;
  const parsed = parseGoogleNewsRss(rssXml, 10);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, 'TCS wins multi-year mega order');
  assert.equal(parsed[0].sentimentLabel, 'Bullish');
  assert.equal(parsed[1].url, null);

  const filings = classifyNseAnnouncements([
    { symbol: 'RELIANCE', desc: 'Awarded mega contract', attchmntText: 'Bags order worth 1000 Cr', attchmntFile: 'https://nsearchives.nseindia.com/f1.pdf', sort_date: '2026-12-08 18:00:00' },
    { symbol: 'RELIANCE', desc: 'Spoofed Host', attchmntFile: 'https://evil.example.com/x.pdf', sort_date: '2026-12-07 10:00:00' },
    { symbol: 'OTHER', desc: 'Ignored symbol', attchmntFile: 'https://nsearchives.nseindia.com/f2.pdf', sort_date: '2026-12-08 10:00:00' },
  ], 'RELIANCE', 10);
  assert.equal(filings.length, 2);
  assert.equal(filings[0].category, 'Contract / Order');
  assert.equal(filings[1].url, null);
});

test('conviction-math.cjs enforces strict causal prefix invariance & separates Stage-2 Bull vs Stage-4 Bear', () => {
  const bullBars = makeBars(380, (i) => (i < 120 ? 0.0005 : i < 370 ? 0.0025 + Math.sin(i * 0.25) * 0.006 : 0.006), 120);
  const bearBars = makeBars(380, (i) => (i < 120 ? 0.0008 : i < 370 ? -0.0028 + Math.sin(i * 0.25) * 0.006 : -0.007), 450);
  const benchBars = makeBars(380, (i) => 0.0004 + Math.cos(i * 0.15) * 0.004, 22000);

  // Prefix invariance check at bar 340
  const sFull = ConvictionMath.buildCausalSeries(bullBars, benchBars);
  const sPrefix = ConvictionMath.buildCausalSeries(bullBars.slice(0, 341), benchBars.slice(0, 341));
  assert.equal(sFull.stage[340], sPrefix.stage[340]);
  assert.equal(sFull.sepaBull[340], sPrefix.sepaBull[340]);
  assert.ok(Math.abs(sFull.ema50[340] - sPrefix.ema50[340]) < 1e-12);
  assert.ok(Math.abs(sFull.atr14[340] - sPrefix.atr14[340]) < 1e-12);

  const bullDossier = ConvictionMath.analyzeConvictionDossier({
    symbol: 'TESTBULL',
    dailyBars: bullBars,
    benchBars,
    delivery: { available: true, deliveryPct: 62, deliveryZScore: 2.1, netDeliveryBiasPct: 55, accumulationStreak: 4 },
    futures: { regime: 'Long buildup', oiChange: 12.4 },
    companyProfile: { available: true, metrics: { roce: 24, roe: 21, revenueGrowth: 28, epsGrowth: 35, de: 0.2 }, quarters: [{ profit: 100 }, { profit: 145 }] },
    macro: { niftyAboveEma50: true, indiaVix: 13.5 },
    webAndFilings: { available: true, netSentiment: 0.65, newsCount: 5, filingsCount: 3, bullishCatalysts: 4, bearishHazards: 0 },
  });

  const bearDossier = ConvictionMath.analyzeConvictionDossier({
    symbol: 'TESTBEAR',
    dailyBars: bearBars,
    benchBars,
    delivery: { available: true, deliveryPct: 58, deliveryZScore: 1.8, netDeliveryBiasPct: -60, distributionStreak: 4 },
    futures: { regime: 'Short buildup', oiChange: 15.0 },
    companyProfile: { available: true, metrics: { roce: 5, roe: 4, revenueGrowth: -12, epsGrowth: -30, de: 2.1 }, quarters: [{ profit: 100 }, { profit: 45 }] },
    macro: { niftyAboveEma50: false, indiaVix: 23.0 },
    webAndFilings: { available: true, netSentiment: -0.75, newsCount: 4, filingsCount: 2, bullishCatalysts: 0, bearishHazards: 3 },
  });

  assert.equal(bullDossier.available, true);
  assert.equal(bearDossier.available, true);
  assert.ok(bullDossier.shortTerm.summary.finalScore >= 40, `Expected bullish shortScore >= 40, got ${bullDossier.shortTerm.summary.finalScore}`);
  assert.ok(bullDossier.swingTerm.summary.finalScore >= 50, `Expected bullish swingScore >= 50, got ${bullDossier.swingTerm.summary.finalScore}`);
  assert.ok(bearDossier.shortTerm.summary.finalScore <= -40, `Expected bearish shortScore <= -40, got ${bearDossier.shortTerm.summary.finalScore}`);
  assert.ok(bearDossier.swingTerm.summary.finalScore <= -50, `Expected bearish swingScore <= -50, got ${bearDossier.swingTerm.summary.finalScore}`);
  assert.equal(bullDossier.dualAgreement, 'STRONG_DUAL_BULLISH');
  assert.equal(bearDossier.dualAgreement, 'STRONG_DUAL_BEARISH');
});

test('conviction-math.cjs penalizes severely conflicting pillars instead of over-stating conviction', () => {
  const conflicted = ConvictionMath.combineWeightedPillars([
    { available: true, weight: 0.35, score: 90 },
    { available: true, weight: 0.35, score: -85 },
    { available: true, weight: 0.30, score: 15 },
  ]);
  assert.equal(conflicted.agreementLabel, 'CONFLICTING_SIGNALS');
  assert.ok(Math.abs(conflicted.finalScore) < 20);
  assert.notEqual(conflicted.tier, 'HIGH_CONVICTION_BULLISH');
});

test('screenConvictionUniverse scores all liquid Indian equities across 1–7D & 5–60D horizons', () => {
  const rows = ConvictionMath.screenConvictionUniverse({
    scanRows: [
      { symbol: 'LEADERBULL', available: true, close: 500, change: 4.2, turnover: 5500, relativeTurnover: 2.3, deliveryPct: 62, deliveryZScore: 2.2, netDeliveryBiasPct: 58, accumulationStreak: 4, distributionStreak: 0, flowRegime: 'CONVICTION_BREAKOUT' },
      { symbol: 'LEADERBEAR', available: true, close: 220, change: -4.5, turnover: 4800, relativeTurnover: 2.1, deliveryPct: 55, deliveryZScore: 1.9, netDeliveryBiasPct: -55, accumulationStreak: 0, distributionStreak: 4, flowRegime: 'DISTRIBUTION_WARNING' },
      { symbol: 'ILLIQUIDMICRO', available: true, close: 12, change: 9.0, turnover: 25, relativeTurnover: 3.0, deliveryPct: 90 },
    ],
    futuresMap: {
      LEADERBULL: { regime: 'Long buildup', oiChange: 14.2 },
      LEADERBEAR: { regime: 'Short buildup', oiChange: 18.5 },
    },
    capRanks: { LEADERBULL: 45, LEADERBEAR: 130 },
    macro: { niftyAboveEma50: true },
  });
  assert.equal(rows.length, 3); // Turnover filters apply in the view.
  assert.equal(rows.find(r => r.symbol === 'ILLIQUIDMICRO').turnoverCr, 0.25);
  const bull = rows.find((r) => r.symbol === 'LEADERBULL');
  const bear = rows.find((r) => r.symbol === 'LEADERBEAR');
  assert.ok(bull.shortScore >= 45 && bull.swingScore >= 45 && bull.dualAligned);
  assert.ok(bear.shortScore <= -45 && bear.swingScore <= -45 && bear.dualAligned);
  assert.equal(bull.cap, 'large');
  assert.equal(bear.cap, 'mid');
});

test('a cash scan uses the cash close and trades without directional evidence stay neutral at any turnover', () => {
  const rows = ConvictionMath.screenConvictionUniverse({
    scanRows: [
      { symbol: 'LIQUID', available: true, turnover: 55000, change: 0 },
      { symbol: 'HAS_SPOT', available: true, turnover: 200, close: 100, change: 0 },
    ],
    futuresMap: { LIQUID: { close: 104 } },
    upstoxRows: { HAS_SPOT: { lastPrice: 105 } },
  });
  assert.equal(rows[0].swingScore, 0);
  assert.equal(rows[0].swingBias, 'NEUTRAL');
  assert.equal(rows[0].close, null);
  assert.equal(rows[1].close, 100);
});

test('NSE dossier excludes the incomplete daily candle until the exchange closes', () => {
  const dailyBars = makeBars(32, () => 0.002);
  const lastBar = dailyBars.at(-1);
  const asOf = (nowMs) => ConvictionMath.analyzeConvictionDossier({ symbol: 'TEST', dailyBars, nowMs }).asOfDate;
  assert.equal(asOf(lastBar.t + 6 * 3600000 + 14 * 60000), new Date(dailyBars.at(-2).t).toISOString().slice(0, 10));
  assert.equal(asOf(lastBar.t + 6 * 3600000 + 15 * 60000), new Date(lastBar.t).toISOString().slice(0, 10));
});

test('V3 enhancements: 52W High leadership, qualityGrade, overextension chase cap & risk1PctShares', () => {
  const screened = ConvictionMath.screenConvictionUniverse({
    scanRows: [
      { symbol: 'LEADER52W', available: true, change: 3.1, turnover: 6500, relativeTurnover: 2.0, deliveryPct: 58, deliveryZScore: 1.9, netDeliveryBiasPct: 50, accumulationStreak: 3 },
      { symbol: 'CHASER9PCT', available: true, change: 9.4, turnover: 6500, relativeTurnover: 2.2, deliveryPct: 28, deliveryZScore: -0.5, netDeliveryBiasPct: -10 },
      { symbol: 'LAGGARD52W', available: true, change: -1.8, turnover: 6500, relativeTurnover: 1.4, deliveryPct: 34, deliveryZScore: 0.4, netDeliveryBiasPct: -35 },
    ],
    closeMap: { LEADER52W: 960, CHASER9PCT: 440, LAGGARD52W: 110 },
    week52Map: { LEADER52W: { high: 1000, low: 520 }, CHASER9PCT: { high: 500, low: 300 }, LAGGARD52W: { high: 220, low: 100 } },
    macro: { niftyAboveEma50: true },
  });
  const leader = screened.find((r) => r.symbol === 'LEADER52W');
  const chaser = screened.find((r) => r.symbol === 'CHASER9PCT');
  const laggard = screened.find((r) => r.symbol === 'LAGGARD52W');
  assert.equal(leader.close, 960);
  assert.equal(leader.from52wHighPct, -4.0);
  assert.equal(laggard.from52wHighPct, -50.0);
  assert.ok(leader.swingScore > laggard.swingScore + 25);
  assert.ok(leader.shortScore > chaser.shortScore);

  const extendedBars = makeBars(380, (i) => (i < 375 ? 0.0018 + Math.sin(i * 0.2) * 0.004 : 0.032), 100);
  const benchBars = makeBars(380, (i) => 0.0004, 22000);
  const dossier = ConvictionMath.analyzeConvictionDossier({
    symbol: 'EXTENDEDV3',
    dailyBars: extendedBars,
    benchBars,
    delivery: { available: true, deliveryPct: 60, deliveryZScore: 1.8, netDeliveryBiasPct: 45, accumulationStreak: 3 },
    companyProfile: {
      available: true,
      metrics: { roce: 24, roe: 20, roe3Y: 18, peg: 1.4, de: 0.15, revenueGrowth: 24, epsGrowth: 32 },
      quarters: [{ opm: 14, profit: 90 }, { opm: 19, profit: 140 }],
      history: [{ cfo: 180, profit: 150 }],
      shareholding: [{ fii: 15, dii: 12, promoters: 57 }, { fii: 16.5, dii: 13.5, promoters: 58 }],
    },
    macro: { niftyAboveEma50: false, indiaVix: 15.0 },
  });
  assert.equal(dossier.indicators.qualityGrade, '6/6');
  assert.ok(dossier.indicators.distEma20Atr > 1.85);
  assert.ok(dossier.shortTerm.summary.finalScore <= 56, `Extended bar under weak macro must cap shortScore <= 56, got ${dossier.shortTerm.summary.finalScore}`);
  assert.ok(dossier.swingTerm.summary.finalScore <= 56, `Weak Nifty macro must cap swingScore <= 56, got ${dossier.swingTerm.summary.finalScore}`);
  assert.ok(Array.isArray(dossier.bullishDrivers) && dossier.bullishDrivers.length >= 1);
  assert.ok(dossier.shortTerm.plan.risk1PctShares >= 1);
});
