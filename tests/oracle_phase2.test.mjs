import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Cost = require('../worker-src/oracle/oracle-cost.cjs');

test('NSE tick size ladder and rounding match verified NSE cash brackets', () => {
  assert.equal(Cost.nseTickSize(120), 0.01);
  assert.equal(Cost.nseTickSize(500), 0.05);
  assert.equal(Cost.nseTickSize(2500), 0.10);
  assert.equal(Cost.nseTickSize(7500), 0.50);
  assert.equal(Cost.nseTickSize(15000), 1.00);
  assert.equal(Cost.nseTickSize(25000), 5.00);

  assert.equal(Cost.snapToTick(2517.34, 'nearest'), 2517.3);
  assert.equal(Cost.snapToTick(2517.34, 'floor'), 2517.3);
  assert.equal(Cost.snapToTick(2517.34, 'ceil'), 2517.4);
  assert.equal(Cost.snapToTick(500.03, 'floor'), 500.0);
});

test('NSE equity delivery statutory cost calculation accounts for STT, Stamp, Exch, IPFT, SEBI, GST, and DP', () => {
  const buy = Cost.legTransactionCost(100000, 'buy', { roundStt: false, roundStamp: false });
  assert.ok(Math.abs(buy.stt - 100) < 1e-9);
  assert.ok(Math.abs(buy.stampDuty - 15) < 1e-9);
  assert.ok(Math.abs(buy.exchangeTxn - 2.97) < 1e-9);
  assert.ok(Math.abs(buy.ipft - 0.10) < 1e-9);
  assert.ok(Math.abs(buy.sebi - 0.10) < 1e-9);
  assert.ok(Math.abs(buy.gst - (2.97 + 0.10 + 0.10) * 0.18) < 1e-9);
  assert.equal(buy.dpCharge, 0);

  const sell = Cost.legTransactionCost(100000, 'sell', { roundStt: false, roundStamp: false });
  assert.equal(sell.stampDuty, 0);
  assert.equal(sell.dpCharge, 15.34);
  assert.ok(Math.abs(sell.total - (100 + 2.97 + 0.10 + 0.10 + 3.17 * 0.18 + 15.34)) < 1e-9);
});

test('sizeLongPosition strictly enforces integer shares, capital cap, monetary loss budget (including costs), liquidity cap, and gap stress', () => {
  const res = Cost.sizeLongPosition({
    capital: 100000,
    maxMonetaryLoss: 2000,
    maxPctLoss: 3, // ₹3000 -> min(2000, 3000) = 2000 binding
    entry: 1000,
    stop: 960,
    target: 1100,
    slippageBps: 5,
    costConfig: { brokerageMode: 'zero' },
  });

  assert.equal(res.viable, true);
  assert.ok(Number.isInteger(res.sizing.shares));
  assert.ok(res.sizing.shares > 0 && res.sizing.shares < 50); // naive 2000/40 = 50 exceeds ₹2,000 once statutory costs + slippage included!
  assert.ok(res.sizing.capitalDeployed <= 100000);
  assert.ok(res.sizing.plannedNetLossAtStop <= 2000);
  assert.ok(res.sizing.netRiskReward < res.sizing.grossRiskReward);
  assert.ok(res.sizing.breakEvenWinProb > 0 && res.sizing.breakEvenWinProb < 1);
  assert.equal(res.sizing.gapStress.length, 4);
  assert.ok(res.sizing.gapStress[1].realizedLoss > res.sizing.plannedNetLossAtStop);

  // Check liquidity ADV constraint caps size properly
  const illiquid = Cost.sizeLongPosition({
    capital: 1000000,
    maxMonetaryLoss: 50000,
    entry: 100,
    stop: 90,
    target: 120,
    advShares: 500,
    maxAdvPct: 2, // max 10 shares!
  });
  assert.equal(illiquid.sizing.shares, 10);
  assert.equal(illiquid.constraints.bindingConstraint, 'liquidity_adv_cap');

  // Check invalid direction throws cleanly
  assert.throws(() => Cost.sizeLongPosition({ capital: 100000, maxMonetaryLoss: 1000, entry: 100, stop: 105, target: 120 }));
});
