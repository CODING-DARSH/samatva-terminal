'use strict';

/**
 * SAMATVA FOUNDATION — Phase 3/4 Price Path Normalization & Corporate Action Engine
 *
 * Strictly separates:
 *   1. Price Return (split/bonus adjusted OHLC — excludes cash dividends)
 *   2. Total Return (split/bonus + cash dividend adjusted via provider adjClose or ex-date cash dividends)
 *   3. Trading Suspensions, Missing Sessions, & Delisted Securities (NEVER silently filled or imputed)
 */

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Builds cumulative forward multiplier array for bars [0..N-1] relative to bar `anchorIdx`.
 * A 2:1 split or 1:1 bonus on `exDate` gives factor 2.0 on all bars with `date >= exDate`,
 * so post-split prices multiplied by `splitMult` are directly comparable to the pre-split anchor price.
 *
 * Note: If Yahoo-style backward-split-adjusted OHLC is used (where `rawClose` differs from split-adjusted `c`
 * OR `barsAdjustedForSplits === true`), set `alreadySplitAdjusted: true` so actions aren't double-counted.
 *
 * @param {Array<object>} bars Sorted chronological bars: { date, o, h, l, c, ac?, prevClose?, volume?, series? }
 * @param {number} anchorIdx Index in `bars` representing reference base date (signal date or entry date)
 * @param {Array<object>} [corporateActions=[]] [{ ex_date, action_type, ratio_num, ratio_den, cash_dividend }]
 * @param {object} [opts={}]
 */
function buildAdjustedPath(bars, anchorIdx, corporateActions = [], opts = {}) {
  const {
    alreadySplitAdjusted = false,
    useBhavcopyPrevCloseFallback = true,
  } = opts;

  const n = Array.isArray(bars) ? bars.length : 0;
  if (!n || anchorIdx < 0 || anchorIdx >= n) return [];

  const sortedActions = [...(corporateActions || [])]
    .filter((a) => a && a.ex_date && a.action_type)
    .sort((a, b) => (a.ex_date < b.ex_date ? -1 : a.ex_date > b.ex_date ? 1 : 0));

  const actionByDate = new Map();
  for (const act of sortedActions) {
    if (!actionByDate.has(act.ex_date)) actionByDate.set(act.ex_date, []);
    actionByDate.get(act.ex_date).push(act);
  }

  // Forward pass from anchorIdx to n-1 accumulating forward split multiplier and cumulative dividends
  const out = new Array(n);
  let cumSplitFromAnchor = 1.0;
  let cumDividendPerAnchorShare = 0.0;
  let hasExplicitDividends = false;
  let anyCorpAction = false;
  let verifiedActionsCount = 0;
  let heuristicGapCount = 0;

  // Backward pass for indices < anchorIdx (if caller inspects baseline) -> keep factor = 1.0 before anchor for simplicity
  for (let i = 0; i < anchorIdx; i++) {
    out[i] = { ...bars[i], priceMult: 1.0, adjO: bars[i].o, adjH: bars[i].h, adjL: bars[i].l, adjC: bars[i].c, totalClose: bars[i].ac ?? null, corpAdjusted: false, adjSource: 'PRE_ANCHOR' };
  }

  for (let i = anchorIdx; i < n; i++) {
    const b = bars[i];
    const acts = actionByDate.get(b.date) || [];
    let daySource = alreadySplitAdjusted ? 'PRE_ADJUSTED_SERIES' : 'RAW_UNADJUSTED';

    if (i > anchorIdx) {
      let splitAppliedToday = false;
      for (const act of acts) {
        if (!alreadySplitAdjusted && (act.action_type === 'SPLIT' || act.action_type === 'BONUS')) {
          const factor = finite(act.ratio_num) && finite(act.ratio_den) && act.ratio_den > 0 ? act.ratio_num / act.ratio_den : 1;
          if (finite(factor) && factor > 0 && Math.abs(factor - 1) > 1e-6) {
            cumSplitFromAnchor *= factor;
            anyCorpAction = true;
            verifiedActionsCount++;
            splitAppliedToday = true;
            daySource = `CORP_ACTION_${act.action_type}`;
          }
        }
        if (act.action_type === 'DIVIDEND' && finite(act.cash_dividend) && act.cash_dividend > 0) {
          cumDividendPerAnchorShare += act.cash_dividend * cumSplitFromAnchor;
          hasExplicitDividends = true;
          anyCorpAction = true;
        }
      }

      // Exchange Bhavcopy split/bonus inference: on ex-date NSE updates PREV_CLOSE to adjusted prior close
      // while prior bar CLOSE_PRICE remains unadjusted. Detect ratio = prevCloseRaw / curPrevClose.
      if (!alreadySplitAdjusted && !splitAppliedToday && useBhavcopyPrevCloseFallback) {
        const prevBar = bars[i - 1];
        if (finite(b.prevClose) && b.prevClose > 0 && finite(prevBar?.c) && prevBar.c > 0) {
          const impliedFactor = prevBar.c / b.prevClose;
          // Trigger for meaningful corporate adjustments (>= 8%, catching 1:10 bonuses as well as splits).
          if (impliedFactor > 1.08 || impliedFactor < 0.925) {
            cumSplitFromAnchor *= impliedFactor;
            anyCorpAction = true;
            heuristicGapCount++;
            daySource = 'BHAVCOPY_PREV_CLOSE_FACTOR';
          }
        }
      }
    }

    const adjO = finite(b.o) ? b.o * cumSplitFromAnchor : null;
    const adjH = finite(b.h) ? b.h * cumSplitFromAnchor : null;
    const adjL = finite(b.l) ? b.l * cumSplitFromAnchor : null;
    const adjC = finite(b.c) ? b.c * cumSplitFromAnchor : null;

    // Total return close: strictly separate from price return!
    // Available ONLY when provider adjClose (ac) exists on both anchor and bar, OR explicit dividend schedule exists.
    let totalClose = null;
    let totalReturnBasis = 'UNAVAILABLE';
    const anchorAc = bars[anchorIdx]?.ac;
    if (finite(b.ac) && b.ac > 0 && finite(anchorAc) && anchorAc > 0) {
      // Normalize totalClose to anchor's raw close scale so ratios match Total Return Factor
      totalClose = bars[anchorIdx].c * (b.ac / anchorAc);
      totalReturnBasis = 'PROVIDER_ADJ_CLOSE';
    } else if (hasExplicitDividends && finite(adjC)) {
      totalClose = adjC + cumDividendPerAnchorShare;
      totalReturnBasis = 'EXPLICIT_DIVIDEND_SUM';
    }

    out[i] = {
      ...b,
      priceMult: cumSplitFromAnchor,
      adjO,
      adjH,
      adjL,
      adjC,
      totalClose,
      totalReturnBasis,
      cumDividendPerAnchorShare,
      corpAdjusted: anyCorpAction,
      verifiedActionsCount,
      heuristicGapCount,
      adjustmentConfidence: heuristicGapCount === 0 && verifiedActionsCount > 0 ? 'VERIFIED_ACTIONS' : heuristicGapCount > 0 && verifiedActionsCount > 0 ? 'MIXED' : heuristicGapCount > 0 ? 'HEURISTIC_ONLY' : 'NO_ADJUSTMENT_NEEDED',
      adjSource: daySource,
    };
  }

  // When explicit dividends occurred inside [anchorIdx+1 .. n-1] without provider adjClose,
  // set anchor's totalClose = adjC and fill prior pre-dividend bars cleanly so entryTotalRef is defined!
  if (hasExplicitDividends && out[anchorIdx] && out[anchorIdx].totalClose == null && finite(out[anchorIdx].adjC)) {
    for (let i = anchorIdx; i < n; i++) {
      if (out[i].totalClose == null && finite(out[i].adjC)) {
        out[i].totalClose = out[i].adjC + (out[i].cumDividendPerAnchorShare || 0);
        out[i].totalReturnBasis = 'EXPLICIT_DIVIDEND_SUM';
      }
    }
  }

  return out;
}

/**
 * Aligns a symbol's observed daily bars to the exchange trading calendar strictly after `signalDate`.
 * Never fills gaps with prior close. Explicitly flags missing sessions, suspensions, or delistings.
 *
 * @param {string} signalDate YYYY-MM-DD
 * @param {Array<string>} exchangeCalendar Sorted array of official NSE trading session dates
 * @param {Map<string, object>|Array<object>} barsInput
 */
function alignForwardSessions(signalDate, exchangeCalendar, barsInput) {
  const barMap = barsInput instanceof Map
    ? barsInput
    : new Map((barsInput || []).map((b) => [b.date || b.trade_date, b]));

  const calIdx = exchangeCalendar.indexOf(signalDate);
  if (calIdx < 0) {
    return { valid: false, reason: 'SIGNAL_DATE_NOT_IN_CALENDAR', subsequentCalendarDates: [], sessions: [] };
  }

  const subsequentCalendarDates = exchangeCalendar.slice(calIdx + 1);
  const sessions = subsequentCalendarDates.map((date, idx) => {
    const bar = barMap.get(date) || null;
    const isSuspended = !bar || bar.is_suspended === 1 || !(finite(bar.c) && bar.c > 0);
    return {
      sessionOffset: idx + 1,
      date,
      present: !!bar && !isSuspended,
      isSuspended: !!bar?.is_suspended,
      isDelisted: !!bar?.is_delisted,
      bar,
    };
  });

  // Detect delisting: if missing continuously at tail for >= 5 completed sessions after an explicit delisting flag or disappearance
  let trailingMissing = 0;
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (!sessions[i].present) trailingMissing++;
    else break;
  }
  const hasExplicitDelist = sessions.some((s) => s.isDelisted);
  const likelyDelisted = hasExplicitDelist || (trailingMissing >= 10 && sessions.some((s) => s.present));

  return {
    valid: true,
    signalDate,
    signalBar: barMap.get(signalDate) || null,
    subsequentCalendarDates,
    maturedSessionsAvailable: subsequentCalendarDates.length,
    sessions,
    trailingMissing,
    likelyDelisted,
  };
}

module.exports = {
  buildAdjustedPath,
  alignForwardSessions,
};
