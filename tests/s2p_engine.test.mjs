import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emaSeries,
  atrSeries,
  rvolSeries,
  cmfSeries,
  priorLow,
  priorHigh,
  computeRS63,
  computeS2PSplit,
  evaluateS2P,
  evaluateTrackedPosition,
  positionPnl,
  attachCrossSectionalDemand,
} from '../hosted-assets/s2p-engine.mjs';

function makeBars(count, startPx = 100, step = 1, startDate = '2026-01-01', vol = 100000) {
  const out = [];
  const base = Date.parse(startDate + 'T00:00:00Z');
  for (let i = 0; i < count; i++) {
    const c = startPx + i * step;
    const d = new Date(base + i * 86400000).toISOString().slice(0, 10);
    out.push({ day: d, t: base + i * 86400000, o: c - 0.5, h: c + 2, l: Math.max(1, c - 2), c, v: vol });
  }
  return out;
}

test('priorLow and priorHigh strictly exclude current bar (zero lookahead)', () => {
  const bars = makeBars(25, 100, 1);
  // Make bar 20 have an extreme crash low and extreme spike high
  bars[20].l = 1;
  bars[20].h = 9999;
  const lo10 = priorLow(bars, 20, 10);
  const hi20 = priorHigh(bars, 20, 20);
  assert.equal(lo10, 108); // min(low[10..19]) = 110 - 2 = 108 (ignores bar 20's l=1!)
  assert.equal(hi20, 121); // max(high[0..19]) = 119 + 2 = 121 (ignores bar 20's h=9999!)
});

test('rvolSeries excludes current bar from its 20-day baseline', () => {
  const bars = makeBars(25, 100, 0.5, '2026-01-01', 100000);
  bars[24].v = 300000;
  const rv = rvolSeries(bars, 20);
  assert.equal(rv[24], 3); // 300000 / 100000 exactly!
});

test('emaSeries, atrSeries, cmfSeries compute valid values and skip missing volume', () => {
  const bars = makeBars(35, 100, 1, '2026-01-01', 50000);
  const ema = emaSeries(bars.map((b) => b.c), 20);
  const atr = atrSeries(bars, 14);
  const cmf = cmfSeries(bars, 20);
  assert.equal(ema[18], null);
  assert.ok(Number.isFinite(ema[34]) && ema[34] > 115);
  assert.ok(Number.isFinite(atr[34]) && atr[34] > 3);
  assert.ok(Number.isFinite(cmf[34]) && Math.abs(cmf[34]) <= 1);
  // Missing volume -> cmf returns null (never treated as negative)
  const noVol = bars.map((b) => ({ ...b, v: null }));
  assert.equal(cmfSeries(noVol, 20)[34], null);
});

test('evaluateS2P passes E1_TrendRS on rising leader and handles missing benchmark cleanly', () => {
  const stock = makeBars(90, 100, 1.0);
  const bench = makeBars(90, 100, 0.2);
  const res = evaluateS2P({ symbol: 'TEST', dailyBars: stock, benchBars: bench });
  assert.equal(res.e1Pass, true);
  assert.equal(res.status, 'S2P_READY');
  assert.ok(res.metrics.rs63 > 0);
  assert.equal(res.levels.l10Prev, stock[79].l); // min(low[79..88]) = stock[79].l

  // Missing benchmark -> e1Pass is null (PARTIAL_DATA), NOT false!
  const partial = evaluateS2P({ symbol: 'TEST', dailyBars: stock, benchBars: [] });
  assert.equal(partial.e1Pass, null);
  assert.equal(partial.status, 'PARTIAL_DATA');
});

test('evaluateS2P detects 10D low breakdown', () => {
  const stock = makeBars(90, 100, 1.0);
  // Crash final close below prior 10-day low
  stock[89].c = 150;
  stock[89].l = 149;
  const bench = makeBars(90, 100, 0.2);
  const res = evaluateS2P({ symbol: 'TEST', dailyBars: stock, benchBars: bench });
  assert.equal(res.metrics.l10Break, true);
  assert.equal(res.setup, 'L10_BREAK');
  assert.equal(res.status, 'EXIT_RUNNER');
});

test('computeS2PSplit enforces whole shares, single trade count, and 75/25 split', () => {
  const pass = computeS2PSplit({ shares: 100, entryPrice: 100, stopLoss: 93, exitPrice: 112, e1Pass: true, roundTripBp: 40 });
  assert.equal(pass.countsAs, 1);
  assert.equal(pass.sellShares, 75);
  assert.equal(pass.keepShares, 25);
  assert.equal(pass.sellShares + pass.keepShares, 100);
  assert.ok(pass.lockedPnl > 850 && pass.lockedPnl < 900); // ~₹900 gross minus 40bp RT fee

  // Single share cannot split
  const oneSh = computeS2PSplit({ shares: 1, entryPrice: 100, stopLoss: 93, exitPrice: 112, e1Pass: true });
  assert.equal(oneSh.sellShares, 1);
  assert.equal(oneSh.keepShares, 0);

  // Failing E1 sells 100%
  const fail = computeS2PSplit({ shares: 100, entryPrice: 100, stopLoss: 93, exitPrice: 112, e1Pass: false });
  assert.equal(fail.sellShares, 100);
  assert.equal(fail.keepShares, 0);
});

test('evaluateTrackedPosition transitions & single-count positionPnl', () => {
  const stock = makeBars(90, 100, 1.0);
  const bench = makeBars(90, 100, 0.2);
  const analysis = evaluateS2P({ symbol: 'TEST', dailyBars: stock, benchBars: bench });
  const pos = {
    symbol: 'TEST', entryDate: stock[60].day, entryPrice: 160, shares: 100, stopLoss: 148,
    stage: 'RUNNER_25', sell75Shares: 75, sell75Price: 180, sell75Date: stock[80].day, trailMode: 'L10',
  };
  const st = evaluateTrackedPosition(pos, analysis, 'L10');
  assert.equal(st.action, 'HOLD_RUNNER');

  // Hard stop always overrides
  const stopped = evaluateTrackedPosition({ ...pos, stopLoss: 250 }, analysis, 'L10');
  assert.equal(stopped.action, 'HARD_STOP');

  // Combined P&L combines leg1 + remaining 25 shares into 1 position
  const closedPos = { ...pos, stage: 'CLOSED', runnerExitPrice: 200 };
  const pnl = positionPnl(closedPos, 200, 0);
  assert.equal(pnl.pnl, 75 * (180 - 160) + 25 * (200 - 160));
  assert.equal(pnl.realized, true);
});

test('attachCrossSectionalDemand ranks list cleanly', () => {
  const rows = [
    { metrics: { signedRvol15: -0.5, cmfDiff10: -0.1, demandListPct: null } },
    { metrics: { signedRvol15: 0.8, cmfDiff10: 0.12, demandListPct: null } },
    { metrics: { signedRvol15: 0.1, cmfDiff10: 0.0, demandListPct: null } },
  ];
  attachCrossSectionalDemand(rows);
  assert.ok(rows[1].metrics.demandListPct > rows[2].metrics.demandListPct);
  assert.ok(rows[2].metrics.demandListPct > rows[0].metrics.demandListPct);
});
