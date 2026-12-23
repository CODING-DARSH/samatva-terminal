'use strict';

/**
 * SAMATVA FOUNDATION — Phase 4: MFE & MAE Excursion Path Engine
 *
 * Captures full post-signal price path excursions (MFE & MAE) across all 6 horizons
 * and strictly separates SIGNAL_CLOSE vs NEXT_OPEN_EXEC entry reference conventions.
 * Discloses DAILY_OHLC path ambiguity (unknown high-vs-low sequence within the same session).
 */

const {
  RESEARCH_HORIZONS,
  REF_CONVENTIONS,
  OBSERVATION_STATUS,
  MFE_HIT_THRESHOLDS,
  MAE_HIT_THRESHOLDS,
} = require('./constants.cjs');
const Analytics = require('../cloud/analytics.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

function quantileSorted(sorted, q) {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Evaluates MFE, MAE, Return Capture Ratio, |MAE|/MFE, time-to-MFE, & drawdown recovery
 * for one signal snapshot using pre-aligned session sequence and forward return rows.
 *
 * @param {object} snapshot
 * @param {object} evalCtx Output from evaluateForwardReturnsForSnapshot ({ alignment, adjByDate, rows })
 * @param {object} [opts]
 */
function evaluateExcursionsForSnapshot(snapshot, evalCtx, opts = {}) {
  const { alignment, adjByDate, rows: forwardRows = [] } = evalCtx || {};
  const computedAt = finite(opts.computedAt) ? opts.computedAt : Date.now();
  const slipBps = finite(opts.execSlippageBps) && opts.execSlippageBps >= 0 ? opts.execSlippageBps : 5;
  const execSlipMult = 1 + slipBps / 10000;
  const excursions = [];

  const fwdByKey = new Map();
  for (const r of forwardRows) {
    fwdByKey.set(`${r.horizon_sessions}:${r.ref_convention}`, r);
  }

  for (const h of RESEARCH_HORIZONS) {
    for (const conv of [REF_CONVENTIONS.SIGNAL_CLOSE, REF_CONVENTIONS.NEXT_OPEN_EXEC]) {
      const fwd = fwdByKey.get(`${h}:${conv}`);

      if (!fwd || fwd.status !== OBSERVATION_STATUS.REALIZED) {
        excursions.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          mfe_pct: null,
          mae_pct: null,
          max_high_adj: null,
          min_low_adj: null,
          mfe_date: null,
          mae_date: null,
          sessions_to_mfe: null,
          sessions_to_mae: null,
          recovered_above_ref: null,
          sessions_to_recover: null,
          return_capture_ratio: null,
          adverse_to_favorable_ratio: null,
          path_resolution: 'DAILY_OHLC',
          intraday_sequence_unknown: 1,
          status: fwd?.status || OBSERVATION_STATUS.PENDING,
          computed_at: computedAt,
        });
        continue;
      }

      const windowSessions = alignment.sessions.slice(0, h);
      let entryRefAdj = fwd.entry_price_adj;

      // In case caller passed raw entry price, guard denominator > 0
      if (!(finite(entryRefAdj) && entryRefAdj > 0)) {
        excursions.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          mfe_pct: null,
          mae_pct: null,
          max_high_adj: null,
          min_low_adj: null,
          mfe_date: null,
          mae_date: null,
          sessions_to_mfe: null,
          sessions_to_mae: null,
          recovered_above_ref: null,
          sessions_to_recover: null,
          return_capture_ratio: null,
          adverse_to_favorable_ratio: null,
          path_resolution: 'DAILY_OHLC',
          intraday_sequence_unknown: 1,
          status: OBSERVATION_STATUS.MISSING_ENTRY,
          computed_at: computedAt,
        });
        continue;
      }

      let maxHigh = -Infinity;
      let minLow = Infinity;
      let mfeDate = null;
      let maeDate = null;
      let sessionsToMfe = null;
      let sessionsToMae = null;
      let maeArrayIdx = -1;

      for (let idx = 0; idx < windowSessions.length; idx++) {
        const s = windowSessions[idx];
        if (!s.present) continue;
        const bar = adjByDate.get(s.date);
        if (!bar || !(finite(bar.adjH) && finite(bar.adjL))) continue;

        // If NEXT_OPEN_EXEC, bar 0 is t+1 where we entered at adjO * execSlipMult.
        // We track daily H & L of [t+1 .. t+H] consistently (DAILY_OHLC intraday sequence after open is unknown).
        if (bar.adjH > maxHigh) {
          maxHigh = bar.adjH;
          mfeDate = s.date;
          sessionsToMfe = s.sessionOffset;
        }
        if (bar.adjL < minLow) {
          minLow = bar.adjL;
          maeDate = s.date;
          sessionsToMae = s.sessionOffset;
          maeArrayIdx = idx;
        }
      }

      if (!Number.isFinite(maxHigh) || !Number.isFinite(minLow)) {
        excursions.push({
          snapshot_id: snapshot.snapshot_id,
          horizon_sessions: h,
          ref_convention: conv,
          mfe_pct: null,
          mae_pct: null,
          max_high_adj: null,
          min_low_adj: null,
          mfe_date: null,
          mae_date: null,
          sessions_to_mfe: null,
          sessions_to_mae: null,
          recovered_above_ref: null,
          sessions_to_recover: null,
          return_capture_ratio: null,
          adverse_to_favorable_ratio: null,
          path_resolution: 'DAILY_OHLC',
          intraday_sequence_unknown: 1,
          status: OBSERVATION_STATUS.MISSING_EXIT,
          computed_at: computedAt,
        });
        continue;
      }

      // Normalize NEXT_OPEN_EXEC slippage reference safely
      const refPrice = conv === REF_CONVENTIONS.NEXT_OPEN_EXEC && adjByDate.get(windowSessions[0]?.date)?.adjO > 0
        ? adjByDate.get(windowSessions[0].date).adjO * execSlipMult
        : entryRefAdj;

      const mfePct = ((maxHigh / refPrice) - 1) * 100;
      const maePct = ((minLow / refPrice) - 1) * 100;

      // Drawdown recovery check: if stock experienced adverse excursion below refPrice,
      // check whether close on a strictly later session >= refPrice (or recovered by end of window)
      let recoveredAboveRef = null;
      let sessionsToRecover = null;
      if (maePct < 0 && maeArrayIdx >= 0) {
        recoveredAboveRef = 0;
        for (let j = maeArrayIdx; j < windowSessions.length; j++) {
          const sj = windowSessions[j];
          if (!sj.present) continue;
          const b = adjByDate.get(sj.date);
          // Same-day close recovery is valid if MAE bar closes >= refPrice, OR later session close >= refPrice
          if (b && finite(b.adjC) && b.adjC >= refPrice) {
            recoveredAboveRef = 1;
            sessionsToRecover = sj.sessionOffset - (sessionsToMae || 0);
            break;
          }
        }
      } else if (maePct >= 0) {
        recoveredAboveRef = 1;
        sessionsToRecover = 0;
      }

      const retCapture = mfePct > 1e-6 && finite(fwd.price_return_pct)
        ? fwd.price_return_pct / mfePct
        : null;
      const advToFav = mfePct > 1e-6 && finite(maePct)
        ? Math.abs(maePct) / mfePct
        : null;

      excursions.push({
        snapshot_id: snapshot.snapshot_id,
        horizon_sessions: h,
        ref_convention: conv,
        mfe_pct: mfePct,
        mae_pct: maePct,
        max_high_adj: maxHigh,
        min_low_adj: minLow,
        mfe_date: mfeDate,
        mae_date: maeDate,
        sessions_to_mfe: sessionsToMfe,
        sessions_to_mae: sessionsToMae,
        recovered_above_ref: recoveredAboveRef,
        sessions_to_recover: sessionsToRecover,
        return_capture_ratio: retCapture,
        adverse_to_favorable_ratio: advToFav,
        path_resolution: 'DAILY_OHLC',
        intraday_sequence_unknown: 1,
        status: OBSERVATION_STATUS.REALIZED,
        computed_at: computedAt,
      });
    }
  }

  return excursions;
}

/**
 * Computes summary distributions, hit thresholds, & chart arrays for COMPLETED observations only.
 */
function summarizeExcursions(snapshots, forwardRows, excursionRows, filter = {}) {
  const {
    horizon = 7,
    refConvention = REF_CONVENTIONS.SIGNAL_CLOSE,
    instrumentType = 'ALL',
    regime = 'ALL',
    signalClass = 'ALL',
    minScore = null,
    minStreak = null,
    sector = 'ALL',
  } = filter;

  const snapMap = new Map();
  for (const s of snapshots || []) {
    if (instrumentType !== 'ALL' && s.instrument_type !== instrumentType) continue;
    if (regime !== 'ALL' && s.flow_regime !== regime) continue;
    if (signalClass !== 'ALL' && s.signal_class !== signalClass) continue;
    if (finite(minScore) && (s.stealth_score ?? -999) < minScore) continue;
    if (finite(minStreak) && (s.accumulation_streak ?? 0) < minStreak) continue;
    if (sector !== 'ALL' && s.sector !== sector) continue;
    snapMap.set(s.snapshot_id, s);
  }

  const fwdMap = new Map();
  for (const r of forwardRows || []) {
    if (r.horizon_sessions === horizon && r.ref_convention === refConvention && r.status === OBSERVATION_STATUS.REALIZED) {
      fwdMap.set(r.snapshot_id, r);
    }
  }

  const matched = [];
  for (const ex of excursionRows || []) {
    if (ex.horizon_sessions !== horizon || ex.ref_convention !== refConvention || ex.status !== OBSERVATION_STATUS.REALIZED) continue;
    const snap = snapMap.get(ex.snapshot_id);
    const fwd = fwdMap.get(ex.snapshot_id);
    if (!snap || !fwd || !finite(ex.mfe_pct) || !finite(ex.mae_pct)) continue;
    matched.push({ snap, fwd, ex });
  }

  const n = matched.length;
  if (!n) {
    return {
      n: 0,
      horizon,
      refConvention,
      disclosure: 'All excursion statistics use completed observations only; DAILY_OHLC intraday sequence unknown.',
      points: [],
    };
  }

  const mfes = matched.map((m) => m.ex.mfe_pct).sort((a, b) => a - b);
  const maes = matched.map((m) => m.ex.mae_pct).sort((a, b) => a - b);
  const rets = matched.map((m) => m.fwd.price_return_pct).sort((a, b) => a - b);
  const caps = matched.map((m) => m.ex.return_capture_ratio).filter(finite).sort((a, b) => a - b);
  const ratios = matched.map((m) => m.ex.adverse_to_favorable_ratio).filter(finite).sort((a, b) => a - b);
  const tMfes = matched.map((m) => m.ex.sessions_to_mfe).filter(finite).sort((a, b) => a - b);

  const mfeHits = {};
  for (const th of MFE_HIT_THRESHOLDS) {
    mfeHits[`ge${th}Pct`] = (100 * matched.filter((m) => m.ex.mfe_pct >= th).length) / n;
  }
  const maeHits = {};
  for (const th of MAE_HIT_THRESHOLDS) {
    maeHits[`le${th}Pct`] = (100 * matched.filter((m) => m.ex.mae_pct <= th).length) / n;
  }

  const drawdownCases = matched.filter((m) => m.ex.mae_pct <= -1.0);
  const recoveryRatePct = drawdownCases.length
    ? (100 * drawdownCases.filter((m) => m.ex.recovered_above_ref === 1).length) / drawdownCases.length
    : null;

  return {
    n,
    horizon,
    refConvention,
    disclosure: 'Completed observations only. Intraday high-before-low ordering is unknown under DAILY_OHLC.',
    mfe: {
      meanPct: Analytics.mean(mfes),
      medianPct: quantileSorted(mfes, 0.5),
      p25Pct: quantileSorted(mfes, 0.25),
      p75Pct: quantileSorted(mfes, 0.75),
      p90Pct: quantileSorted(mfes, 0.9),
      hits: mfeHits,
    },
    mae: {
      meanPct: Analytics.mean(maes),
      medianPct: quantileSorted(maes, 0.5),
      p10Pct: quantileSorted(maes, 0.1),
      p25Pct: quantileSorted(maes, 0.25),
      hits: maeHits,
    },
    forwardReturn: {
      meanPct: Analytics.mean(rets),
      medianPct: quantileSorted(rets, 0.5),
      winRatePct: (100 * matched.filter((m) => m.fwd.price_return_pct > 0).length) / n,
    },
    capture: {
      meanReturnCaptureRatio: caps.length ? Analytics.mean(caps) : null,
      medianReturnCaptureRatio: quantileSorted(caps, 0.5),
      medianAdverseToFavorable: quantileSorted(ratios, 0.5),
      meanSessionsToMfe: tMfes.length ? Analytics.mean(tMfes) : null,
      recoveryRateAfter1PctDrawdownPct: recoveryRatePct,
      drawdownSampleN: drawdownCases.length,
    },
    points: matched.map((m) => ({
      symbol: m.snap.symbol,
      signalDate: m.snap.signal_date,
      regime: m.snap.flow_regime,
      score: m.snap.stealth_score,
      mfePct: m.ex.mfe_pct,
      maePct: m.ex.mae_pct,
      returnPct: m.fwd.price_return_pct,
      excess500Pct: m.fwd.excess_nifty500_pct,
      sessionsToMfe: m.ex.sessions_to_mfe,
      returnCaptureRatio: m.ex.return_capture_ratio,
    })),
  };
}

module.exports = {
  evaluateExcursionsForSnapshot,
  summarizeExcursions,
  quantileSorted,
};
