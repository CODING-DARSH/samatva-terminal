'use strict';

/**
 * SAMATVA FOUNDATION — Phase 3 & Phase 5 Forward Return & Benchmark-Relative Engine
 *
 * Computes 1D, 3D, 5D, 7D (PRIMARY), 10D, & 20D forward returns strictly using actual NSE trading sessions.
 * Enforces:
 *   - Strictly PENDING until all H subsequent exchange sessions have completed
 *   - Separate SIGNAL_CLOSE vs NEXT_OPEN_EXEC entry conventions
 *   - Strict Price Return vs Total Return separation
 *   - Explicit status for suspended / missing / delisted securities (no silent substitution)
 *   - Benchmark-relative excess returns vs Nifty 50, Nifty 500, & matched Sector index
 */

const {
  RESEARCH_HORIZONS,
  REF_CONVENTIONS,
  OBSERVATION_STATUS,
  BENCHMARK_SYMBOLS,
} = require('./constants.cjs');
const { buildAdjustedPath, alignForwardSessions } = require('./corporate-adjuster.cjs');
const { legTransactionCost } = require('../oracle/oracle-cost.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Computes net percentage return on a notional Rs 1,00,000 unit equity delivery trade using verified statutory fees.
 */
function netDeliveryReturnPct(entryPrice, exitPrice, costConfig = {}) {
  if (!(finite(entryPrice) && entryPrice > 0 && finite(exitPrice) && exitPrice > 0)) return null;
  const notional = 100000;
  const shares = Math.max(1, Math.round(notional / entryPrice));
  const buyTurnover = shares * entryPrice;
  const sellTurnover = shares * exitPrice;
  const buyCost = legTransactionCost(buyTurnover, 'buy', costConfig);
  const sellCost = legTransactionCost(sellTurnover, 'sell', costConfig);
  const netOutlay = buyTurnover + buyCost.total;
  const netProceeds = sellTurnover - sellCost.total;
  return netOutlay > 0 ? ((netProceeds / netOutlay) - 1) * 100 : null;
}

/**
 * Computes benchmark simple return % between exact `entryDate` and `exitDate` under chosen convention.
 * For SIGNAL_CLOSE: exitClose / entryClose - 1.
 * For NEXT_OPEN_EXEC: exitClose / entryOpen - 1 (falls back to null if open unavailable so zero distortion).
 */
function benchmarkReturnForDates(benchMap, entryDate, exitDate, refConvention) {
  if (!(benchMap instanceof Map) || !entryDate || !exitDate) return null;
  const entryBar = benchMap.get(entryDate);
  const exitBar = benchMap.get(exitDate);
  if (!entryBar || !exitBar) return null;
  const exitPx = finite(exitBar.close) && exitBar.close > 0 ? exitBar.close : null;
  const entryPx = refConvention === REF_CONVENTIONS.NEXT_OPEN_EXEC
    ? (finite(entryBar.open) && entryBar.open > 0 ? entryBar.open : null)
    : (finite(entryBar.close) && entryBar.close > 0 ? entryBar.close : null);
  if (!(entryPx > 0 && exitPx > 0)) return null;
  return ((exitPx / entryPx) - 1) * 100;
}

/**
 * Evaluates all horizons [1,3,5,7,10,20] and both entry conventions for one immutable signal snapshot.
 *
 * @param {object} snapshot Immutable row from captureCausalSignalsForDate / research_signal_snapshots
 * @param {object} context
 * @param {Array<string>} context.exchangeCalendar Sorted NSE trading dates covering signal_date .. latest
 * @param {Array<object>|Map<string, object>} context.symbolBars Raw daily bars for snapshot.symbol
 * @param {Array<object>} [context.corporateActions=[]]
 * @param {Map<string, Map<string, object>>} [context.benchmarks] Map<benchName, Map<date, {open, close}>>
 * @param {object} [context.opts]
 * @param {boolean} [context.opts.alreadySplitAdjusted=false]
 * @param {number} [context.opts.execSlippageBps=5] Slippage applied on NEXT_OPEN_EXEC entry open
 * @param {object} [context.opts.costConfig]
 * @param {number} [context.opts.computedAt]
 */
function evaluateForwardReturnsForSnapshot(snapshot, context) {
  const {
    exchangeCalendar = [],
    symbolBars = [],
    corporateActions = [],
    benchmarks = new Map(),
    opts = {},
  } = context || {};

  const slipBps = finite(opts.execSlippageBps) && opts.execSlippageBps >= 0 ? opts.execSlippageBps : 5;
  const computedAt = finite(opts.computedAt) ? opts.computedAt : Date.now();
  const alignment = alignForwardSessions(snapshot.signal_date, exchangeCalendar, symbolBars);
  const results = [];

  if (!alignment.valid || !alignment.signalBar) {
    for (const h of RESEARCH_HORIZONS) {
      for (const conv of [REF_CONVENTIONS.SIGNAL_CLOSE, REF_CONVENTIONS.NEXT_OPEN_EXEC]) {
        results.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          entry_date: null,
          entry_price_raw: null,
          entry_price_adj: null,
          exit_date: null,
          exit_price_raw: null,
          exit_price_adj: null,
          price_return_pct: null,
          total_return_pct: null,
          net_return_pct: null,
          bench_nifty50_ret_pct: null,
          bench_nifty500_ret_pct: null,
          bench_sector_ret_pct: null,
          excess_nifty50_pct: null,
          excess_nifty500_pct: null,
          excess_sector_pct: null,
          matured_sessions: 0,
          missing_sessions: 0,
          corp_action_adjusted: 0,
          status: OBSERVATION_STATUS.MISSING_ENTRY,
          computed_at: computedAt,
        });
      }
    }
    return { alignment, adjustedBars: [], rows: results };
  }

  // Construct raw forward sequence [signalBar, ...availableBarsAfterSignal] sorted by date
  const presentFutureBars = alignment.sessions.filter((s) => s.present).map((s) => s.bar);
  const rawSeries = [alignment.signalBar, ...presentFutureBars];
  const adjustedPath = buildAdjustedPath(rawSeries, 0, corporateActions, {
    alreadySplitAdjusted: !!opts.alreadySplitAdjusted,
  });
  const adjByDate = new Map(adjustedPath.map((b) => [b.date || b.trade_date, b]));
  const adjSignalBar = adjByDate.get(snapshot.signal_date);

  const bench50Map = benchmarks.get(BENCHMARK_SYMBOLS.NIFTY50) || null;
  const bench500Map = benchmarks.get(BENCHMARK_SYMBOLS.NIFTY500) || null;
  const benchSecMap = snapshot.benchmark_symbol ? benchmarks.get(snapshot.benchmark_symbol) || null : null;

  const execSlipMult = 1 + slipBps / 10000;

  for (const h of RESEARCH_HORIZONS) {
    const windowSessions = alignment.sessions.slice(0, h);
    const maturedSessions = alignment.maturedSessionsAvailable;
    const isWindowMatured = maturedSessions >= h;
    const exitSlot = isWindowMatured ? alignment.sessions[h - 1] : null;
    const nextSlot = alignment.sessions[0] || null;
    const missingCount = windowSessions.filter((s) => !s.present).length;

    for (const conv of [REF_CONVENTIONS.SIGNAL_CLOSE, REF_CONVENTIONS.NEXT_OPEN_EXEC]) {
      // PENDING guard: never compute a horizon result before all H subsequent sessions have completed
      if (!isWindowMatured) {
        results.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          entry_date: conv === REF_CONVENTIONS.SIGNAL_CLOSE ? snapshot.signal_date : (nextSlot?.date || null),
          entry_price_raw: conv === REF_CONVENTIONS.SIGNAL_CLOSE ? alignment.signalBar.c : (nextSlot?.bar?.o ?? null),
          entry_price_adj: conv === REF_CONVENTIONS.SIGNAL_CLOSE ? adjSignalBar?.adjC ?? null : null,
          exit_date: null,
          exit_price_raw: null,
          exit_price_adj: null,
          price_return_pct: null,
          total_return_pct: null,
          net_return_pct: null,
          bench_nifty50_ret_pct: null,
          bench_nifty500_ret_pct: null,
          bench_sector_ret_pct: null,
          excess_nifty50_pct: null,
          excess_nifty500_pct: null,
          excess_sector_pct: null,
          matured_sessions: maturedSessions,
          missing_sessions: missingCount,
          corp_action_adjusted: 0,
          status: OBSERVATION_STATUS.PENDING,
          computed_at: computedAt,
        });
        continue;
      }

      // Entry resolution
      let entryDate = snapshot.signal_date;
      let entryRaw = alignment.signalBar.c;
      let entryAdj = adjSignalBar?.adjC;
      let entryTotalRef = adjSignalBar?.totalClose;
      let entryMissing = !(finite(entryAdj) && entryAdj > 0);

      if (conv === REF_CONVENTIONS.NEXT_OPEN_EXEC) {
        const nextAdj = nextSlot?.present ? adjByDate.get(nextSlot.date) : null;
        if (!nextSlot || !nextSlot.present || !(finite(nextAdj?.adjO) && nextAdj.adjO > 0)) {
          entryDate = nextSlot?.date || null;
          entryRaw = null;
          entryAdj = null;
          entryTotalRef = null;
          entryMissing = true;
        } else {
          entryDate = nextSlot.date;
          entryRaw = nextAdj.o * execSlipMult;
          entryAdj = nextAdj.adjO * execSlipMult;
          // If total return series uses provider adjClose, approximate open->close ratio at t+1 using split-adj C/O
          entryTotalRef = finite(nextAdj.totalClose) && nextAdj.adjC > 0
            ? nextAdj.totalClose * (entryAdj / nextAdj.adjC)
            : (finite(adjSignalBar?.totalClose) ? entryAdj : null);
        }
      }

      if (entryMissing) {
        results.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          entry_date: entryDate,
          entry_price_raw: null,
          entry_price_adj: null,
          exit_date: exitSlot?.date || null,
          exit_price_raw: null,
          exit_price_adj: null,
          price_return_pct: null,
          total_return_pct: null,
          net_return_pct: null,
          bench_nifty50_ret_pct: null,
          bench_nifty500_ret_pct: null,
          bench_sector_ret_pct: null,
          excess_nifty50_pct: null,
          excess_nifty500_pct: null,
          excess_sector_pct: null,
          matured_sessions: h,
          missing_sessions: missingCount,
          corp_action_adjusted: 0,
          status: alignment.likelyDelisted ? OBSERVATION_STATUS.DELISTED : OBSERVATION_STATUS.MISSING_ENTRY,
          computed_at: computedAt,
        });
        continue;
      }

      const exitAdjBar = exitSlot?.present ? adjByDate.get(exitSlot.date) : null;
      if (!exitSlot || !exitSlot.present || !(finite(exitAdjBar?.adjC) && exitAdjBar.adjC > 0)) {
        const status = alignment.likelyDelisted
          ? OBSERVATION_STATUS.DELISTED
          : (exitSlot?.isSuspended ? OBSERVATION_STATUS.SUSPENDED_GAP : OBSERVATION_STATUS.MISSING_EXIT);
        results.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          entry_date: entryDate,
          entry_price_raw: entryRaw,
          entry_price_adj: entryAdj,
          exit_date: exitSlot?.date || null,
          exit_price_raw: null,
          exit_price_adj: null,
          price_return_pct: null,
          total_return_pct: null,
          net_return_pct: null,
          bench_nifty50_ret_pct: null,
          bench_nifty500_ret_pct: null,
          bench_sector_ret_pct: null,
          excess_nifty50_pct: null,
          excess_nifty500_pct: null,
          excess_sector_pct: null,
          matured_sessions: h,
          missing_sessions: missingCount,
          corp_action_adjusted: 0,
          status,
          computed_at: computedAt,
        });
        continue;
      }

      // Valid realized exit
      const priceReturnPct = ((exitAdjBar.adjC / entryAdj) - 1) * 100;
      const netReturnPct = netDeliveryReturnPct(entryAdj, exitAdjBar.adjC, opts.costConfig);

      // Total return (only when non-null verified dividend / adjClose adjustment exists on BOTH legs)
      let totalReturnPct = null;
      if (conv === REF_CONVENTIONS.SIGNAL_CLOSE && finite(exitAdjBar.totalClose) && finite(entryTotalRef) && entryTotalRef > 0) {
        totalReturnPct = ((exitAdjBar.totalClose / entryTotalRef) - 1) * 100;
      } else if (conv === REF_CONVENTIONS.NEXT_OPEN_EXEC && finite(exitAdjBar.totalClose) && finite(entryTotalRef) && entryTotalRef > 0 && exitAdjBar.totalReturnBasis !== 'UNAVAILABLE') {
        totalReturnPct = ((exitAdjBar.totalClose / entryTotalRef) - 1) * 100;
      }

      const b50 = benchmarkReturnForDates(bench50Map, entryDate, exitSlot.date, conv);
      const b500 = benchmarkReturnForDates(bench500Map, entryDate, exitSlot.date, conv);
      const bSec = benchmarkReturnForDates(benchSecMap, entryDate, exitSlot.date, conv);

      results.push({
        snapshot_id: snapshot.snapshot_id,
        horizon_sessions: h,
        ref_convention: conv,
        entry_date: entryDate,
        entry_price_raw: entryRaw,
        entry_price_adj: entryAdj,
        exit_date: exitSlot.date,
        exit_price_raw: exitAdjBar.c,
        exit_price_adj: exitAdjBar.adjC,
        price_return_pct: priceReturnPct,
        total_return_pct: totalReturnPct,
        net_return_pct: netReturnPct,
        bench_nifty50_ret_pct: b50,
        bench_nifty500_ret_pct: b500,
        bench_sector_ret_pct: bSec,
        excess_nifty50_pct: finite(b50) ? priceReturnPct - b50 : null,
        excess_nifty500_pct: finite(b500) ? priceReturnPct - b500 : null,
        excess_sector_pct: finite(bSec) ? priceReturnPct - bSec : null,
        matured_sessions: h,
        missing_sessions: missingCount,
        corp_action_adjusted: exitAdjBar.corpAdjusted ? 1 : 0,
        status: OBSERVATION_STATUS.REALIZED,
        computed_at: computedAt,
      });
    }
  }

  return { alignment, adjustedBars: adjustedPath, adjByDate, rows: results };
}

/**
 * Formats leaderboard rows cleanly sorting by primary horizon (7D default) or chosen horizon,
 * separating equities & ETFs, and clearly tagging PENDING vs REALIZED observations.
 */
function buildForwardLeaderboard(snapshots, forwardReturnRows, opts = {}) {
  const {
    instrumentFilter = 'ALL', // 'ALL' | 'EQUITY' | 'ETF'
    sortHorizon = 7,
    sortMetric = 'price_return_pct', // 'price_return_pct' | 'excess_nifty500_pct' | 'excess_sector_pct' | 'stealth_score'
    refConvention = REF_CONVENTIONS.SIGNAL_CLOSE,
    sortDir = 'desc',
    regime = 'ALL',
    signalClass = 'ALL',
    statusFilter = 'ALL', // 'ALL' | 'REALIZED' | 'PENDING'
  } = opts;

  const retBySnapHorizon = new Map();
  for (const r of forwardReturnRows || []) {
    if (r.ref_convention !== refConvention) continue;
    if (!retBySnapHorizon.has(r.snapshot_id)) retBySnapHorizon.set(r.snapshot_id, {});
    retBySnapHorizon.get(r.snapshot_id)[r.horizon_sessions] = r;
  }

  const rows = [];
  for (const snap of snapshots || []) {
    if (instrumentFilter !== 'ALL' && snap.instrument_type !== instrumentFilter) continue;
    if (regime !== 'ALL' && snap.flow_regime !== regime) continue;
    if (signalClass !== 'ALL' && snap.signal_class !== signalClass) continue;

    const horizons = retBySnapHorizon.get(snap.snapshot_id) || {};
    const primaryObs = horizons[sortHorizon] || horizons[7] || null;
    if (statusFilter !== 'ALL' && primaryObs?.status !== statusFilter) continue;

    const horizonSummary = {};
    for (const h of RESEARCH_HORIZONS) {
      const obs = horizons[h] || null;
      horizonSummary[h] = obs
        ? {
            status: obs.status,
            priceReturnPct: obs.price_return_pct,
            totalReturnPct: obs.total_return_pct,
            netReturnPct: obs.net_return_pct,
            excessNifty50Pct: obs.excess_nifty50_pct,
            excessNifty500Pct: obs.excess_nifty500_pct,
            excessSectorPct: obs.excess_sector_pct,
            maturedSessions: obs.matured_sessions,
            exitDate: obs.exit_date,
          }
        : { status: OBSERVATION_STATUS.PENDING, maturedSessions: 0 };
    }

    rows.push({
      snapshotId: snap.snapshot_id,
      symbol: snap.symbol,
      instrumentType: snap.instrument_type,
      signalDate: snap.signal_date,
      regime: snap.flow_regime,
      signalClass: snap.signal_class,
      score: snap.stealth_score,
      accumulationStreak: snap.accumulation_streak,
      deliveryPct: snap.delivery_pct,
      relativeTurnover: snap.relative_turnover,
      sector: snap.sector,
      benchmarkSymbol: snap.benchmark_symbol,
      horizons: horizonSummary,
    });
  }

  const getSortVal = (row) => {
    if (sortMetric === 'stealth_score') return finite(row.score) ? row.score : null;
    const hObj = row.horizons?.[sortHorizon];
    if (!hObj || hObj.status !== OBSERVATION_STATUS.REALIZED) return null;
    if (sortMetric === 'excess_nifty500_pct') return finite(hObj.excessNifty500Pct) ? hObj.excessNifty500Pct : null;
    if (sortMetric === 'excess_nifty50_pct') return finite(hObj.excessNifty50Pct) ? hObj.excessNifty50Pct : null;
    if (sortMetric === 'excess_sector_pct') return finite(hObj.excessSectorPct) ? hObj.excessSectorPct : null;
    return finite(hObj.priceReturnPct) ? hObj.priceReturnPct : null;
  };

  rows.sort((a, b) => {
    const va = getSortVal(a);
    const vb = getSortVal(b);
    if (va == null && vb == null) return a.signalDate > b.signalDate ? -1 : 1;
    if (va == null) return 1; // keep incomplete/pending observations visible at bottom when sorting by realized returns
    if (vb == null) return -1;
    return sortDir === 'asc' ? va - vb : vb - va;
  });

  return rows;
}

module.exports = {
  netDeliveryReturnPct,
  benchmarkReturnForDates,
  evaluateForwardReturnsForSnapshot,
  buildForwardLeaderboard,
};
