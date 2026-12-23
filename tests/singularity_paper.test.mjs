import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Paper = require('../worker-src/singularity/singularity-paper.cjs');

test('Paper execution engine blocks liveMode=true, enforces kill switch, duplicate order IDs, stale quotes, and reconciles ledger', () => {
  const st = Paper.createPaperEngineState({ initialCapital: 200000 });
  assert.equal(st.executionMode, 'SIMULATED_PAPER_ONLY');
  assert.equal(st.liveBrokerRouting, false);

  assert.throws(
    () => Paper.submitSimulatedOrder(st, { symbol: 'RELIANCE', side: 'BUY', shares: 10, limitPrice: 1300, stopPrice: 1250, liveMode: true }),
    (e) => e.status === 403
  );

  // Stale quote rejected
  const staleOrd = Paper.submitSimulatedOrder(st, {
    clientOrderId: 'O-STALE',
    symbol: 'RELIANCE', side: 'BUY', shares: 10, limitPrice: 1300, stopPrice: 1250,
    marketTimestampMs: 1000, nowMs: 1000 + 10 * 86400000, maxStaleMs: 86400000,
  });
  assert.equal(staleOrd.rejectCode, 'STALE_MARKET_DATA');

  // Partial fill liquidity cap + duplicate check
  const ord1 = Paper.submitSimulatedOrder(st, {
    clientOrderId: 'O-1',
    symbol: 'RELIANCE', side: 'BUY', shares: 25, limitPrice: 1000, stopPrice: 950, targetPrice: 1080,
    advShares: 1000, // 2% ADV cap = 20 shares -> PARTIAL_FILL!
  });
  assert.equal(ord1.status, 'PARTIAL_FILL');
  assert.equal(ord1.filledShares, 20);

  const dup = Paper.submitSimulatedOrder(st, {
    clientOrderId: 'O-1',
    symbol: 'RELIANCE', side: 'BUY', shares: 5, limitPrice: 1000, stopPrice: 950,
  });
  assert.equal(dup.rejectCode, 'DUPLICATE_ORDER_ID');

  // Kill switch blocks new BUY
  Paper.triggerKillSwitch(st, 'Emergency halt test');
  const blocked = Paper.submitSimulatedOrder(st, {
    clientOrderId: 'O-2',
    symbol: 'TCS', side: 'BUY', shares: 5, limitPrice: 1000, stopPrice: 950,
  });
  assert.equal(blocked.rejectCode, 'KILL_SWITCH_OR_SUSPENDED');

  // Trajectory replay reconciles to < ₹0.0001
  const bars = [
    { t: 1e12, o: 1000, h: 1010, l: 990, c: 1000, v: 500000 },
    { t: 1e12 + 864e5, o: 1005, h: 1030, l: 1000, c: 1025, v: 500000 },
    { t: 1e12 + 2 * 864e5, o: 940, h: 1010, l: 935, c: 995, v: 500000 }, // gap through stop 960 at 940!
  ];
  const sim = Paper.simulatePaperTrajectory(bars, { entryIndex: 0, horizon: 2, symbol: 'TEST' });
  assert.equal(sim.status, 'OK');
  assert.equal(sim.reconciled, true);
  assert.ok(sim.realizedNetPnlInr < 0);
});
