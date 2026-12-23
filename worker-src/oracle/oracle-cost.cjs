'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 2: Deterministic NSE Execution Cost, Tick & Position-Sizing Engine
 *
 * Verified NSE Equity Delivery Fee Schedule (2025/2026 statutory rates):
 * - STT: 0.10% (0.001) on Buy and Sell turnover (Cash Equity Delivery)
 * - NSE Exchange Transaction Charge: 0.00297% (0.0000297) on Buy and Sell turnover
 * - NSE IPFT (Investor Protection Fund Trust, NSE/FA/56129): 0.0001% (₹10/crore) on Buy and Sell turnover
 * - SEBI Turnover Fee: 0.0001% (₹10/crore) on Buy and Sell turnover
 * - Stamp Duty (Indian Stamp Act, 1899): 0.015% (0.00015) on Buy turnover only
 * - GST: 18% on (Brokerage + NSE Exchange Txn + IPFT + SEBI Turnover Fee)
 * - DP Charge (CDSL/NSDL debit): ₹15.34 (₹13 + 18% GST) default on Sell delivery, configurable >= 0
 */

const NSE_DELIVERY_TARIFF = Object.freeze({
  version: '2026-NSE-DELIVERY-V1',
  sttBuyRate: 0.001,
  sttSellRate: 0.001,
  exchangeTxnRate: 0.0000297,
  ipftRate: 0.000001,
  sebiRate: 0.000001,
  stampDutyBuyRate: 0.00015,
  gstRate: 0.18,
  defaultDpSellCharge: 15.34,
});

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * NSE Cash Market price-linked tick size schedule.
 * @param {number} price
 * @param {number|null} [tickOverride]
 * @returns {number|null}
 */
function nseTickSize(price, tickOverride = null) {
  if (finite(tickOverride) && tickOverride > 0) return tickOverride;
  if (!finite(price) || price <= 0) return null;
  if (price < 250) return 0.01;
  if (price <= 1000) return 0.05;
  if (price <= 5000) return 0.10;
  if (price <= 10000) return 0.50;
  if (price <= 20000) return 1.00;
  return 5.00;
}

/**
 * Snaps a price cleanly to the active NSE tick grid.
 * @param {number} price
 * @param {'nearest'|'floor'|'ceil'} [mode='nearest']
 * @param {number|null} [tickOverride]
 * @returns {number|null}
 */
function snapToTick(price, mode = 'nearest', tickOverride = null) {
  const tick = nseTickSize(price, tickOverride);
  if (!tick) return null;
  const inv = Math.round(1 / tick);
  const ratio = price / tick;
  let units;
  if (mode === 'floor') units = Math.floor(ratio + 1e-9);
  else if (mode === 'ceil') units = Math.ceil(ratio - 1e-9);
  else units = Math.round(ratio);
  const snapped = units * tick;
  return inv >= 1 ? Math.round(snapped * inv) / inv : Number(snapped.toFixed(4));
}

/**
 * Computes brokerage on one leg under configurable fee presets.
 */
function computeBrokerage(turnover, cfg = {}) {
  if (!finite(turnover) || turnover <= 0) return 0;
  const mode = cfg.brokerageMode || 'zero';
  if (mode === 'zero') return 0;
  if (mode === 'flat20') return Math.min(20, turnover * 0.0003);
  if (mode === 'pct_capped') {
    const rate = finite(cfg.brokerageRate) && cfg.brokerageRate >= 0 ? cfg.brokerageRate : 0.0003;
    const cap = finite(cfg.brokerageCap) && cfg.brokerageCap > 0 ? cfg.brokerageCap : 20;
    return Math.min(cap, turnover * rate);
  }
  if (mode === 'custom_flat') {
    return finite(cfg.brokerageFlat) && cfg.brokerageFlat >= 0 ? cfg.brokerageFlat : 0;
  }
  if (mode === 'custom_bps') {
    const bps = finite(cfg.brokerageBps) && cfg.brokerageBps >= 0 ? cfg.brokerageBps : 0;
    return turnover * (bps / 10000);
  }
  throw Object.assign(new Error(`Unsupported brokerage mode: ${mode}`), { status: 400 });
}

/**
 * Exact statutory transaction cost for one side ('buy' or 'sell').
 */
function legTransactionCost(turnover, side, cfg = {}) {
  if (!finite(turnover) || turnover <= 0) {
    return {
      turnover: 0, brokerage: 0, stt: 0, exchangeTxn: 0, ipft: 0,
      sebi: 0, stampDuty: 0, gst: 0, dpCharge: 0, total: 0
    };
  }
  const tariff = { ...NSE_DELIVERY_TARIFF, ...(cfg.tariff || {}) };
  const brokerage = computeBrokerage(turnover, cfg);
  const sttRaw = turnover * (side === 'buy' ? tariff.sttBuyRate : tariff.sttSellRate);
  const stt = cfg.roundStt === false ? sttRaw : Math.round(sttRaw);
  const exchangeTxn = turnover * tariff.exchangeTxnRate;
  const ipft = turnover * tariff.ipftRate;
  const sebi = turnover * tariff.sebiRate;
  const stampDutyRaw = side === 'buy' ? turnover * tariff.stampDutyBuyRate : 0;
  const stampDuty = cfg.roundStamp === false ? stampDutyRaw : Math.round(stampDutyRaw);
  const gst = (brokerage + exchangeTxn + ipft + sebi) * tariff.gstRate;
  const dpCharge = side === 'sell'
    ? (finite(cfg.dpCharge) && cfg.dpCharge >= 0 ? cfg.dpCharge : tariff.defaultDpSellCharge)
    : 0;
  const total = brokerage + stt + exchangeTxn + ipft + sebi + stampDuty + gst + dpCharge;
  return { turnover, brokerage, stt, exchangeTxn, ipft, sebi, stampDuty, gst, dpCharge, total };
}

/**
 * Computes effective execution prices accounting for linear bps slippage + optional sqrt(ADV) market impact.
 */
function effectiveExecutionPrices({ entry, stop, target, shares = 0, slippageBps = 5, advShares = null, impactCoeffBps = 0 }) {
  const slip = Math.max(0, Number(slippageBps) || 0) / 10000;
  let impact = 0;
  if (finite(advShares) && advShares > 0 && shares > 0 && finite(impactCoeffBps) && impactCoeffBps > 0) {
    impact = (impactCoeffBps / 10000) * Math.sqrt(shares / advShares);
  }
  const totalSlipFrac = slip + impact;
  const effEntry = entry * (1 + totalSlipFrac);
  const effStop = Math.max(0.01, stop * (1 - totalSlipFrac));
  const effTarget = target * (1 - Math.min(slip, totalSlipFrac * 0.5)); // Limit exit assumes <= half-spread or zero impact, conservative slip if configured
  return { effEntry, effStop, effTarget, entrySlipFrac: totalSlipFrac, exitSlipFrac: totalSlipFrac };
}

/**
 * Evaluates full P&L, capital outlay, break-even win rate, and gap-stress loss for a fixed integer share count.
 */
function evaluateTradeEconomics({
  shares,
  entry,
  stop,
  target,
  slippageBps = 5,
  advShares = null,
  impactCoeffBps = 0,
  costConfig = {},
}) {
  if (!Number.isInteger(shares) || shares < 0) {
    throw Object.assign(new Error('Share quantity must be a non-negative integer.'), { status: 400 });
  }
  if (!finite(entry) || !finite(stop) || !finite(target) || entry <= 0 || stop <= 0 || target <= entry || stop >= entry) {
    throw Object.assign(new Error('Long-only equity setup requires 0 < stop < entry < target.'), { status: 400 });
  }

  const exec = effectiveExecutionPrices({ entry, stop, target, shares, slippageBps, advShares, impactCoeffBps });
  const buyTurnover = shares * exec.effEntry;
  const stopTurnover = shares * exec.effStop;
  const targetTurnover = shares * exec.effTarget;

  const buyCosts = legTransactionCost(buyTurnover, 'buy', costConfig);
  const stopSellCosts = shares > 0 ? legTransactionCost(stopTurnover, 'sell', costConfig) : legTransactionCost(0, 'sell', costConfig);
  const targetSellCosts = shares > 0 ? legTransactionCost(targetTurnover, 'sell', costConfig) : legTransactionCost(0, 'sell', costConfig);

  const capitalDeployed = buyTurnover + buyCosts.total;
  const plannedGrossLossAtStop = shares * (entry - stop);
  const plannedNetLossAtStop = shares * (exec.effEntry - exec.effStop) + buyCosts.total + stopSellCosts.total;
  const grossProfitAtTarget = shares * (target - entry);
  const netProfitAtTarget = shares * (exec.effTarget - exec.effEntry) - buyCosts.total - targetSellCosts.total;

  const netRiskReward = plannedNetLossAtStop > 0 ? netProfitAtTarget / plannedNetLossAtStop : null;
  const grossRiskReward = plannedGrossLossAtStop > 0 ? grossProfitAtTarget / plannedGrossLossAtStop : null;
  const breakEvenWinProb = (netProfitAtTarget + plannedNetLossAtStop) > 0 && netProfitAtTarget > 0
    ? plannedNetLossAtStop / (netProfitAtTarget + plannedNetLossAtStop)
    : null;

  const roundTripCostAtTarget = buyCosts.total + targetSellCosts.total;
  const roundTripCostBps = buyTurnover > 0 ? (roundTripCostAtTarget / buyTurnover) * 10000 : null;

  // Potential realized loss under discrete overnight gap-through-stop stress (-2%, -5%, -10%, -20% beyond planned stop)
  const gapStress = [0.02, 0.05, 0.10, 0.20].map((gap) => {
    const gapFill = Math.max(0.01, stop * (1 - gap));
    const sellCosts = shares > 0 ? legTransactionCost(shares * gapFill, 'sell', costConfig) : legTransactionCost(0, 'sell', costConfig);
    const realizedLoss = shares * (exec.effEntry - gapFill) + buyCosts.total + sellCosts.total;
    return {
      gapBelowStopPct: -(gap * 100),
      fillPrice: gapFill,
      realizedLoss,
      lossMultiplierVsPlanned: plannedNetLossAtStop > 0 ? realizedLoss / plannedNetLossAtStop : null,
    };
  });

  return {
    shares,
    entry,
    stop,
    target,
    effectiveEntry: exec.effEntry,
    effectiveStop: exec.effStop,
    effectiveTarget: exec.effTarget,
    capitalDeployed,
    buyCosts,
    stopSellCosts,
    targetSellCosts,
    roundTripCostAtTarget,
    roundTripCostBps,
    plannedGrossLossAtStop,
    plannedNetLossAtStop,
    grossProfitAtTarget,
    netProfitAtTarget,
    netRiskReward,
    grossRiskReward,
    breakEvenWinProb,
    gapStress,
  };
}

/**
 * Deterministic long-only NSE position sizer honoring ALL hard monetary, percentage, liquidity,
 * concentration, and NSE tick constraints.
 */
function sizeLongPosition(params) {
  const {
    capital,
    maxMonetaryLoss = null,
    maxPctLoss = null,
    entry,
    stop,
    target,
    slippageBps = 5,
    advShares = null,
    maxAdvPct = 2.0,
    impactCoeffBps = 0,
    existingExposure = 0,
    maxConcentrationPct = 100,
    circuitBandPct = null,
    tickOverride = null,
    snapTicks = true,
    costConfig = {},
  } = params || {};

  if (!finite(capital) || capital <= 0) {
    throw Object.assign(new Error('Available capital must be a positive number.'), { status: 400 });
  }
  if (!finite(entry) || !finite(stop) || !finite(target) || entry <= 0 || stop <= 0 || stop >= entry || target <= entry) {
    throw Object.assign(new Error('Long-only NSE trade requires 0 < stop < entry < target.'), { status: 400 });
  }
  if (maxMonetaryLoss != null && (!finite(maxMonetaryLoss) || maxMonetaryLoss <= 0)) {
    throw Object.assign(new Error('Maximum monetary loss must be positive when specified.'), { status: 400 });
  }
  if (maxPctLoss != null && (!finite(maxPctLoss) || maxPctLoss <= 0 || maxPctLoss > 100)) {
    throw Object.assign(new Error('Maximum percentage loss must be in (0, 100].'), { status: 400 });
  }

  const adjEntry = snapTicks ? snapToTick(entry, 'nearest', tickOverride) : entry;
  const adjStop = snapTicks ? snapToTick(stop, 'floor', tickOverride) : stop;
  const adjTarget = snapTicks ? snapToTick(target, 'ceil', tickOverride) : target;

  if (!(adjStop > 0 && adjStop < adjEntry && adjTarget > adjEntry)) {
    throw Object.assign(new Error('Tick-aligned levels violate 0 < stop < entry < target.'), { status: 400 });
  }

  const pctLossBudget = maxPctLoss != null ? capital * (maxPctLoss / 100) : Infinity;
  const monLossBudget = maxMonetaryLoss != null ? maxMonetaryLoss : Infinity;
  const effectiveRiskBudget = Math.min(pctLossBudget, monLossBudget, capital);

  if (!Number.isFinite(effectiveRiskBudget) || effectiveRiskBudget <= 0) {
    throw Object.assign(new Error('Specify at least one valid loss limit (monetary or percentage).'), { status: 400 });
  }

  // Upper bound from pure cash & per-share distance before statutory fees + DP
  const naiveCapitalCap = Math.floor(capital / adjEntry);
  const perShareDist = Math.max(1e-6, adjEntry - adjStop);
  const naiveRiskCap = Math.floor(effectiveRiskBudget / perShareDist);
  const liquidityCap = finite(advShares) && advShares > 0 && finite(maxAdvPct) && maxAdvPct > 0
    ? Math.floor(advShares * (maxAdvPct / 100))
    : Infinity;
  const totalEquityBase = capital + Math.max(0, Number(existingExposure) || 0);
  const allowedExposure = finite(maxConcentrationPct) && maxConcentrationPct > 0
    ? Math.max(0, totalEquityBase * (maxConcentrationPct / 100) - Math.max(0, Number(existingExposure) || 0))
    : Infinity;
  const concentrationCap = Number.isFinite(allowedExposure) ? Math.floor(allowedExposure / adjEntry) : Infinity;

  let hi = Math.max(0, Math.min(naiveCapitalCap, naiveRiskCap, liquidityCap, concentrationCap));
  let lo = 0;

  // Binary search exact max integer Q satisfying BOTH capitalDeployed <= capital AND plannedNetLossAtStop <= effectiveRiskBudget
  const isFeasible = (q) => {
    if (q === 0) return true;
    const ev = evaluateTradeEconomics({
      shares: q,
      entry: adjEntry,
      stop: adjStop,
      target: adjTarget,
      slippageBps,
      advShares,
      impactCoeffBps,
      costConfig,
    });
    return ev.capitalDeployed <= capital + 1e-9 && ev.plannedNetLossAtStop <= effectiveRiskBudget + 1e-9;
  };

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (isFeasible(mid)) lo = mid;
    else hi = mid - 1;
  }

  const optimalShares = lo;
  const economics = evaluateTradeEconomics({
    shares: optimalShares,
    entry: adjEntry,
    stop: adjStop,
    target: adjTarget,
    slippageBps,
    advShares,
    impactCoeffBps,
    costConfig,
  });

  // Identify binding constraint cleanly
  let bindingConstraint = 'risk_budget';
  if (optimalShares === 0) {
    bindingConstraint = 'insufficient_budget_or_fixed_fees';
  } else if (Number.isFinite(liquidityCap) && optimalShares >= liquidityCap) {
    bindingConstraint = 'liquidity_adv_cap';
  } else if (Number.isFinite(concentrationCap) && optimalShares >= concentrationCap) {
    bindingConstraint = 'concentration_cap';
  } else {
    const plusOne = evaluateTradeEconomics({
      shares: optimalShares + 1,
      entry: adjEntry,
      stop: adjStop,
      target: adjTarget,
      slippageBps,
      advShares,
      impactCoeffBps,
      costConfig,
    });
    if (plusOne.capitalDeployed > capital) bindingConstraint = 'capital';
    else if (plusOne.plannedNetLossAtStop > effectiveRiskBudget) bindingConstraint = 'risk_budget';
  }

  const warnings = [];
  if (optimalShares === 0) {
    warnings.push('Zero feasible shares: fixed DP/statutory fees plus per-share stop risk exceed risk or capital budget.');
  }
  if (economics.roundTripCostBps != null && economics.netProfitAtTarget <= 0 && optimalShares > 0) {
    warnings.push('Target move does not cover round-trip statutory costs, DP charge, and slippage (Net Target Profit <= 0).');
  }
  const stopPct = ((adjEntry - adjStop) / adjEntry) * 100;
  const targetPct = ((adjTarget - adjEntry) / adjEntry) * 100;
  if (finite(circuitBandPct) && circuitBandPct > 0) {
    if (stopPct >= circuitBandPct * 0.9) {
      warnings.push(`Stop distance (${stopPct.toFixed(2)}%) approaches or exceeds single-session price band (${circuitBandPct}%): lower-circuit lock risk.`);
    }
    if (targetPct > circuitBandPct * 5) {
      warnings.push(`Target distance (${targetPct.toFixed(2)}%) requires multiple circuit-limit equivalents.`);
    }
  }
  if (finite(advShares) && advShares > 0 && optimalShares > 0) {
    const advPct = (optimalShares / advShares) * 100;
    if (advPct > 1) warnings.push(`Order size equals ${advPct.toFixed(2)}% of 20d ADV; expect market impact.`);
  }

  return {
    viable: optimalShares > 0 && economics.netProfitAtTarget > 0,
    tickSize: nseTickSize(adjEntry, tickOverride),
    levels: {
      requestedEntry: entry,
      requestedStop: stop,
      requestedTarget: target,
      entry: adjEntry,
      stop: adjStop,
      target: adjTarget,
      stopDistancePct: stopPct,
      targetDistancePct: targetPct,
    },
    constraints: {
      capital,
      effectiveRiskBudget,
      pctLossBudget: Number.isFinite(pctLossBudget) ? pctLossBudget : null,
      monLossBudget: Number.isFinite(monLossBudget) ? monLossBudget : null,
      liquidityCapShares: Number.isFinite(liquidityCap) ? liquidityCap : null,
      concentrationCapShares: Number.isFinite(concentrationCap) ? concentrationCap : null,
      bindingConstraint,
    },
    sizing: {
      ...economics,
      remainingCash: capital - economics.capitalDeployed,
      capitalUtilizationPct: (economics.capitalDeployed / capital) * 100,
      riskUtilizationPct: Number.isFinite(effectiveRiskBudget) ? (economics.plannedNetLossAtStop / effectiveRiskBudget) * 100 : null,
    },
    tariffVersion: NSE_DELIVERY_TARIFF.version,
    warnings,
  };
}

/**
 * Optional Research Position-Sizing Benchmarks:
 * Fractional Kelly (quarter/half Kelly, NEVER uncapped full Kelly) & Volatility-Targeted share counts.
 */
function researchSizingBenchmarks({ capital, entry, stop, target, annVolPct, maxRiskBudget, targetPortfolioVolPct = 10, pWin = null, costConfig = {}, slippageBps = 5 }) {
  const econ1 = evaluateTradeEconomics({ shares: 1, entry, stop, target, slippageBps, costConfig });
  const rRatio = econ1.netRiskReward;
  let fullKellyFraction = null;
  let quarterKellyShares = null;
  let halfKellyShares = null;
  if (finite(pWin) && pWin > 0 && pWin < 1 && finite(rRatio) && rRatio > 0) {
    fullKellyFraction = Math.max(0, pWin - (1 - pWin) / rRatio);
    const maxBudgetByRisk = finite(maxRiskBudget) ? maxRiskBudget : capital;
    const perShareRisk = Math.max(1e-6, entry - stop);
    // Cap Kelly capital deployment at available capital AND risk budget
    quarterKellyShares = Math.floor(Math.min(capital * (fullKellyFraction * 0.25) / entry, maxBudgetByRisk / perShareRisk));
    halfKellyShares = Math.floor(Math.min(capital * (fullKellyFraction * 0.50) / entry, maxBudgetByRisk / perShareRisk));
  }
  let volTargetShares = null;
  if (finite(annVolPct) && annVolPct > 0 && finite(targetPortfolioVolPct) && targetPortfolioVolPct > 0) {
    const weight = Math.min(1, targetPortfolioVolPct / annVolPct);
    volTargetShares = Math.floor((capital * weight) / entry);
  }
  return {
    fullKellyFractionDiagnosticOnly: fullKellyFraction,
    quarterKellyShares,
    halfKellyShares,
    volTargetShares,
    note: 'Fractional Kelly and volatility-targeted sizes are optional research references capped by capital; full Kelly is never an automatic default.',
  };
}

module.exports = {
  NSE_DELIVERY_TARIFF,
  nseTickSize,
  snapToTick,
  computeBrokerage,
  legTransactionCost,
  effectiveExecutionPrices,
  evaluateTradeEconomics,
  sizeLongPosition,
  researchSizingBenchmarks,
};
