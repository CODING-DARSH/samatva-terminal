'use strict';

/**
 * EQUORA PROJECT SINGULARITY — Phase 5: Isolated Paper-Trading Execution State Machine
 *
 * STRICT SAFETY GUARANTEE:
 *   - Execution is 100% SIMULATED_PAPER_ONLY. Live broker routing is disabled in code.
 *   - Enforces emergency kill switch, duplicate clientOrderId prevention, stale/invalid price rejection,
 *     drawdown auto-suspension, NSE statutory fees, partial fills, trailing stops, and gap-through-stop fills.
 */

const Cost = require('../oracle/oracle-cost.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

function createPaperEngineState({
  initialCapital = 500000,
  maxDrawdownSuspendPct = 10,
  maxSinglePositionPct = 25,
  maxPortfolioExposurePct = 90,
  slippageBps = 5,
  costConfig = {},
} = {}) {
  return {
    executionMode: 'SIMULATED_PAPER_ONLY',
    liveBrokerRouting: false,
    initialCapital,
    cash: initialCapital,
    peakEquity: initialCapital,
    currentDrawdownPct: 0,
    killSwitchActive: false,
    strategySuspended: false,
    suspensionReason: null,
    config: {
      maxDrawdownSuspendPct,
      maxSinglePositionPct,
      maxPortfolioExposurePct,
      slippageBps,
      costConfig,
    },
    seenOrderIds: [],
    orders: [],
    positions: {},   // symbol -> { symbol, shares, entryPrice, stopPrice, targetPrice, trailingStopPct, costBasisInr, openedAt }
    closedTrades: [],
    auditLog: [{ ts: new Date().toISOString(), event: 'ENGINE_INIT', detail: `Simulated capital ₹${initialCapital}` }],
  };
}

function logEvent(state, event, detail, meta = null) {
  state.auditLog.push({ ts: new Date().toISOString(), event, detail, ...(meta ? { meta } : {}) });
  if (state.auditLog.length > 500) state.auditLog = state.auditLog.slice(-500);
}

function triggerKillSwitch(state, reason = 'Manual emergency kill switch activated') {
  state.killSwitchActive = true;
  state.strategySuspended = true;
  state.suspensionReason = reason;
  logEvent(state, 'KILL_SWITCH_TRIGGERED', reason);
  return state;
}

function resetKillSwitch(state, note = 'Simulated resumption authorized') {
  state.killSwitchActive = false;
  if (state.currentDrawdownPct < state.config.maxDrawdownSuspendPct) {
    state.strategySuspended = false;
    state.suspensionReason = null;
  }
  logEvent(state, 'KILL_SWITCH_CLEARED', note);
  return state;
}

function computeEquity(state, markPrices = {}) {
  let marketValue = 0;
  for (const pos of Object.values(state.positions)) {
    const px = finite(markPrices[pos.symbol]) ? markPrices[pos.symbol] : pos.entryPrice;
    marketValue += pos.shares * px;
  }
  const equity = state.cash + marketValue;
  if (equity > state.peakEquity) state.peakEquity = equity;
  state.currentDrawdownPct = state.peakEquity > 0 ? Math.max(0, ((state.peakEquity - equity) / state.peakEquity) * 100) : 0;
  if (state.currentDrawdownPct >= state.config.maxDrawdownSuspendPct && !state.strategySuspended) {
    state.strategySuspended = true;
    state.suspensionReason = `Drawdown ${state.currentDrawdownPct.toFixed(2)}% breached limit ${state.config.maxDrawdownSuspendPct}%`;
    logEvent(state, 'AUTO_SUSPEND_DRAWDOWN', state.suspensionReason);
  }
  return { equity, cash: state.cash, marketValue, drawdownPct: state.currentDrawdownPct };
}

/**
 * Submits a simulated order through full pre-trade guards, order state machine, and NSE tariff ledger.
 */
function submitSimulatedOrder(state, orderReq) {
  if (orderReq?.liveMode === true) {
    logEvent(state, 'SECURITY_BLOCK', 'Rejected attempt to set liveMode=true');
    throw Object.assign(new Error('Live broker execution is permanently prohibited in SINGULARITY Paper Lab.'), { status: 403 });
  }

  const {
    clientOrderId = `SIM-${state.orders.length + 1}`,
    symbol,
    side,
    shares,
    limitPrice,
    stopPrice = null,
    targetPrice = null,
    trailingStopPct = null,
    advShares = null,
    maxFillFraction = 1.0,
    marketTimestampMs = null,
    nowMs = Date.now(),
    maxStaleMs = 7 * 86400000,
    forceReject = false,
  } = orderReq || {};

  const reject = (code, reason) => {
    const ord = {
      orderId: clientOrderId,
      symbol,
      side,
      requestedShares: shares,
      filledShares: 0,
      status: 'REJECTED',
      rejectCode: code,
      reason,
      executionMode: 'SIMULATED_PAPER_ONLY',
      ts: new Date(nowMs).toISOString(),
    };
    state.orders.push(ord);
    logEvent(state, 'ORDER_REJECTED', `${symbol} ${side}: [${code}] ${reason}`);
    return ord;
  };

  if (state.seenOrderIds.includes(clientOrderId)) {
    return reject('DUPLICATE_ORDER_ID', `Duplicate clientOrderId ${clientOrderId} blocked.`);
  }
  state.seenOrderIds.push(clientOrderId);

  if (marketTimestampMs!=null&&(!finite(marketTimestampMs)||marketTimestampMs>nowMs||!finite(maxStaleMs)||maxStaleMs<0||nowMs-marketTimestampMs>maxStaleMs)) {
    return reject('STALE_MARKET_DATA','Market data must have a valid, non-future timestamp within the permitted age.');
  }
  if (typeof symbol!=='string'||!(/^[A-Z0-9][A-Z0-9&.-]{0,59}$/).test(symbol)||!['BUY', 'SELL'].includes(side)) {
    return reject('INVALID_ORDER_FIELDS', 'Order requires valid symbol and BUY/SELL side.');
  }
  if (!Number.isInteger(shares) || shares <= 0 || !finite(limitPrice) || limitPrice <= 0) {
    return reject('INVALID_PRICE_OR_QTY', 'Shares must be positive integer and price > 0.');
  }
  if (forceReject) {
    return reject('SIMULATED_EXCHANGE_REJECT', 'Simulated exchange/RMS order rejection scenario.');
  }

  const slipFrac = (state.config.slippageBps ?? 5) / 10000;

  if (side === 'BUY') {
    if (state.killSwitchActive || state.strategySuspended) {
      return reject('KILL_SWITCH_OR_SUSPENDED', state.suspensionReason || 'Kill switch active.');
    }
    if (!finite(stopPrice) || stopPrice <= 0 || stopPrice >= limitPrice) {
      return reject('INVALID_STOP_LEVEL', 'Long BUY requires valid stopPrice < limitPrice.');
    }
    if (finite(targetPrice) && targetPrice <= limitPrice) {
      return reject('INVALID_TARGET_LEVEL', 'Long BUY targetPrice must exceed limitPrice.');
    }

    // Partial-fill liquidity cap check
    if(!finite(maxFillFraction)||maxFillFraction<0||maxFillFraction>1)return reject('INVALID_FILL_FRACTION','Set the simulated fill fraction between 0 and 1.');
    let fillQty = Math.floor(shares * maxFillFraction);
    if (finite(advShares) && advShares > 0) {
      fillQty = Math.min(fillQty, Math.floor(advShares * 0.02));
    }
    if (fillQty <= 0) return reject('ZERO_FILL_LIQUIDITY', 'Liquidity cap leaves 0 fillable shares.');

    const snappedEntry = Cost.snapToTick(limitPrice * (1 + slipFrac), 'nearest') || limitPrice;
    const turnover = fillQty * snappedEntry;
    const buyCost = Cost.legTransactionCost(turnover, 'buy', state.config.costConfig);
    const outlay = turnover + buyCost.total;

    if (outlay > state.cash) {
      return reject('INSUFFICIENT_SIM_CASH', `Outlay ₹${outlay.toFixed(0)} exceeds simulated cash ₹${state.cash.toFixed(0)}.`);
    }

    const eq = computeEquity(state, { [symbol]: limitPrice }).equity;
    if(state.strategySuspended)return reject('KILL_SWITCH_OR_SUSPENDED',state.suspensionReason);
    const existingSym = (state.positions[symbol]?.shares || 0) * limitPrice;
    if (((existingSym + turnover) / Math.max(1, eq)) * 100 > state.config.maxSinglePositionPct) {
      return reject('CONCENTRATION_LIMIT', `Exceeds ${state.config.maxSinglePositionPct}% single-symbol cap.`);
    }
    const totalExp = Object.values(state.positions).reduce((s, p) => s + p.shares * p.entryPrice, 0) + turnover;
    if ((totalExp / Math.max(1, eq)) * 100 > state.config.maxPortfolioExposurePct) {
      return reject('EXPOSURE_LIMIT', `Exceeds ${state.config.maxPortfolioExposurePct}% portfolio gross exposure cap.`);
    }

    state.cash -= outlay;
    const prev = state.positions[symbol];
    if (prev) {
      const totSh = prev.shares + fillQty;
      prev.entryPrice = (prev.entryPrice * prev.shares + snappedEntry * fillQty) / totSh;
      prev.shares = totSh;
      prev.costBasisInr += outlay;
      prev.stopPrice = Math.max(prev.stopPrice, Cost.snapToTick(stopPrice, 'floor'));
      if (finite(targetPrice)) prev.targetPrice = Cost.snapToTick(targetPrice, 'ceil');
    } else {
      state.positions[symbol] = {
        symbol,
        shares: fillQty,
        entryPrice: snappedEntry,
        highWaterPrice: snappedEntry,
        stopPrice: Cost.snapToTick(stopPrice, 'floor'),
        targetPrice: finite(targetPrice) ? Cost.snapToTick(targetPrice, 'ceil') : null,
        trailingStopPct: finite(trailingStopPct) && trailingStopPct > 0 ? trailingStopPct : null,
        costBasisInr: outlay,
        openedAt: new Date(nowMs).toISOString(),
      };
    }

    const ord = {
      orderId: clientOrderId,
      symbol,
      side,
      requestedShares: shares,
      filledShares: fillQty,
      fillPrice: snappedEntry,
      feesInr: buyCost.total,
      status: fillQty < shares ? 'PARTIAL_FILL' : 'FILLED',
      executionMode: 'SIMULATED_PAPER_ONLY',
      ts: new Date(nowMs).toISOString(),
    };
    state.orders.push(ord);
    logEvent(state, 'ORDER_FILLED_BUY', `${symbol} BUY ${fillQty}/${shares} @ ₹${snappedEntry.toFixed(2)} (Fees ₹${buyCost.total.toFixed(2)})`);
    return ord;
  }

  // SELL execution
  const pos = state.positions[symbol];
  if (!pos || pos.shares <= 0) {
    return reject('NO_POSITION_TO_SELL', `No open simulated position for ${symbol}.`);
  }
  const sellQty = Math.min(pos.shares, shares);
  const execSell = Math.max(0.01, limitPrice * (1 - slipFrac));
  const sellTurnover = sellQty * execSell;
  const sellCost = Cost.legTransactionCost(sellTurnover, 'sell', state.config.costConfig);
  const netProceeds = sellTurnover - sellCost.total;
  const allocCost = pos.costBasisInr * (sellQty / pos.shares);
  const netPnlInr = netProceeds - allocCost;

  state.cash += netProceeds;
  pos.shares -= sellQty;
  pos.costBasisInr -= allocCost;
  if (pos.shares <= 0) delete state.positions[symbol];

  const tradeRec = {
    symbol,
    shares: sellQty,
    entryPrice: pos.entryPrice,
    exitPrice: execSell,
    netPnlInr,
    netReturnPct: allocCost > 0 ? (netPnlInr / allocCost) * 100 : 0,
    closedAt: new Date(nowMs).toISOString(),
  };
  state.closedTrades.push(tradeRec);

  const ord = {
    orderId: clientOrderId,
    symbol,
    side,
    requestedShares: shares,
    filledShares: sellQty,
    fillPrice: execSell,
    feesInr: sellCost.total,
    status: sellQty < shares ? 'PARTIAL_FILL' : 'FILLED',
    executionMode: 'SIMULATED_PAPER_ONLY',
    ts: new Date(nowMs).toISOString(),
  };
  state.orders.push(ord);
  logEvent(state, 'ORDER_FILLED_SELL', `${symbol} SELL ${sellQty} @ ₹${execSell.toFixed(2)} (Net P&L ₹${netPnlInr.toFixed(2)})`);
  computeEquity(state, { [symbol]: execSell });
  return ord;
}

/**
 * Steps existing open positions across a bar (Open-gap priority, trailing stop ratchet, target exit).
 */
function stepPositionOnBar(state, symbol, bar) {
  const pos = state.positions[symbol];
  if (!pos || !bar) return null;

  // 1. Open gap checks before intraday
  if (bar.o <= pos.stopPrice) {
    return submitSimulatedOrder(state, {
      clientOrderId: `GAPSTOP-${symbol}-${bar.t}`,
      symbol, side: 'SELL', shares: pos.shares, limitPrice: bar.o, nowMs: bar.t,
    });
  }
  if (pos.targetPrice && bar.o >= pos.targetPrice) {
    return submitSimulatedOrder(state, {
      clientOrderId: `GAPTARGET-${symbol}-${bar.t}`,
      symbol, side: 'SELL', shares: pos.shares, limitPrice: bar.o, nowMs: bar.t,
    });
  }

  // 2. Conservative intraday barrier: stop checked before target if both trip
  if (bar.l <= pos.stopPrice) {
    return submitSimulatedOrder(state, {
      clientOrderId: `STOP-${symbol}-${bar.t}`,
      symbol, side: 'SELL', shares: pos.shares, limitPrice: pos.stopPrice, nowMs: bar.t,
    });
  }
  if (pos.targetPrice && bar.h >= pos.targetPrice) {
    return submitSimulatedOrder(state, {
      clientOrderId: `TARGET-${symbol}-${bar.t}`,
      symbol, side: 'SELL', shares: pos.shares, limitPrice: pos.targetPrice, nowMs: bar.t,
    });
  }

  // 3. Ratchet trailing stop upward cleanly at bar close
  if (bar.h > pos.highWaterPrice) {
    pos.highWaterPrice = bar.h;
    if (pos.trailingStopPct) {
      const candidateTrail = Cost.snapToTick(pos.highWaterPrice * (1 - pos.trailingStopPct / 100), 'floor');
      if (candidateTrail > pos.stopPrice) pos.stopPrice = candidateTrail;
    }
  }
  computeEquity(state, { [symbol]: bar.c });
  return { status: 'HOLDING', symbol, trailingStop: pos.stopPrice, unrealizedPnlInr: (bar.c * pos.shares) - pos.costBasisInr };
}

/**
 * Deterministic isolated backtest-to-paper-ledger replay over last N bars using validated causal entry.
 */
function simulatePaperTrajectory(bars, {
  entryIndex,
  horizon = 10,
  capital = 500000,
  maxMonetaryLoss = 10000,
  stopPct = 4.0,
  targetPct = 7.0,
  trailingStopPct = 3.5,
  slippageBps = 5,
  symbol = 'RELIANCE',
} = {}) {
  const st = createPaperEngineState({ initialCapital: capital, slippageBps });
  const startBar = bars[entryIndex];
  const stopPx = Cost.snapToTick(startBar.c * (1 - stopPct / 100), 'floor');
  const targetPx = Cost.snapToTick(startBar.c * (1 + targetPct / 100), 'ceil');
  const sized = Cost.sizeLongPosition({
    capital, maxMonetaryLoss, entry: startBar.c, stop: stopPx, target: targetPx, slippageBps,
    maxConcentrationPct: st.config.maxSinglePositionPct * 0.95,
  });

  if (sized.sizing.shares <= 0) {
    return { status: 'NO_ADMISSIBLE_SHARES', state: st };
  }

  const buyOrd = submitSimulatedOrder(st, {
    clientOrderId: `ENTRY-${symbol}-${startBar.t}`,
    symbol,
    side: 'BUY',
    shares: sized.sizing.shares,
    limitPrice: startBar.c,
    stopPrice: stopPx,
    targetPrice: targetPx,
    trailingStopPct,
    marketTimestampMs: startBar.t,
    nowMs: startBar.t,
  });

  const timeline = [];
  for (let k = 1; k <= horizon && entryIndex + k < bars.length; k++) {
    const b = bars[entryIndex + k];
    const step = st.positions[symbol] ? stepPositionOnBar(st, symbol, b) : null;
    const eq = computeEquity(st, { [symbol]: b.c });
    timeline.push({ day: k, close: b.c, equity: eq.equity, drawdownPct: eq.drawdownPct, event: step?.status || 'FLAT' });
    if (!st.positions[symbol]) break;
  }

  if (st.positions[symbol]) {
    const lastB = bars[Math.min(bars.length - 1, entryIndex + horizon)];
    submitSimulatedOrder(st, {
      clientOrderId: `TIMEEXIT-${symbol}-${lastB.t}`,
      symbol, side: 'SELL', shares: st.positions[symbol].shares, limitPrice: lastB.c, nowMs: lastB.t,
    });
  }

  const realizedPnlSum = st.closedTrades.reduce((s, t) => s + t.netPnlInr, 0);
  const reconciledCashDiff = (st.cash - st.initialCapital) - realizedPnlSum;

  return {
    status: 'OK',
    executionMode: st.executionMode,
    liveBrokerRouting: st.liveBrokerRouting,
    entryOrder: buyOrd,
    closedTrades: st.closedTrades,
    finalCash: st.cash,
    realizedNetPnlInr: realizedPnlSum,
    reconciliationErrorInr: Math.abs(reconciledCashDiff),
    reconciled: Math.abs(reconciledCashDiff) < 1e-4,
    timeline,
    auditLog: st.auditLog,
  };
}

module.exports = {
  createPaperEngineState,
  triggerKillSwitch,
  resetKillSwitch,
  computeEquity,
  submitSimulatedOrder,
  stepPositionOnBar,
  simulatePaperTrajectory,
};
