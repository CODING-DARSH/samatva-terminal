/**
 * Immutable Forward Audit Scoreboard — Leading Edge & Confirmation Filter Gate
 * Evaluates strictly non-overlapping, matured, next-open D1 observations.
 * A confirmation filter is promoted ONLY when n >= 40, net expectancy > 0,
 * and it improves either net expectancy or worst drawdown vs baseline.
 */

const MIN_PROMOTE_N = 40;
const ROUND_TRIP_COST_PCT = 0.40; // 40 bps baseline conservative NSE cost

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

function nonOverlapping(rows, horizonSessions) {
  const sorted = [...rows]
    .filter((r) => r && r.signal_date && finite(r.netRet))
    .sort((a, b) => a.signal_date.localeCompare(b.signal_date) || String(a.symbol).localeCompare(String(b.symbol)));
  const lastEndBySym = new Map();
  const kept = [];
  const gapMs = Math.max(1, horizonSessions) * 86400000 * 1.4; // approx calendar gap for trading sessions
  for (const r of sorted) {
    const t = Date.parse(r.signal_date + 'T00:00:00Z');
    const prev = lastEndBySym.get(r.symbol);
    if (prev != null && t < prev) continue;
    kept.push(r);
    lastEndBySym.set(r.symbol, t + gapMs);
  }
  return kept;
}

function summarizeCohort(id, label, rows, horizonSessions, baseline = null) {
  const distinct = nonOverlapping(rows, horizonSessions);
  const n = distinct.length;
  if (!n) {
    return {
      id, label, n: 0, targetN: MIN_PROMOTE_N,
      winRatePct: null, meanNetPct: null, medianNetPct: null,
      profitFactor: null, worstDrawdownPct: null,
      gateStatus: 'COLLECTING_EVIDENCE',
      reason: `0 / ${MIN_PROMOTE_N} non-overlapping matured observations in D1`,
    };
  }
  const rets = distinct.map((r) => r.netRet);
  const wins = rets.filter((x) => x > 0);
  const losses = rets.filter((x) => x < 0);
  const meanNetPct = rets.reduce((s, x) => s + x, 0) / n;
  const sortedRets = [...rets].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  const medianNetPct = n % 2 ? sortedRets[mid] : (sortedRets[mid - 1] + sortedRets[mid]) / 2;
  const grossWin = wins.reduce((s, x) => s + x, 0);
  const grossLoss = Math.abs(losses.reduce((s, x) => s + x, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? null : 0;

  // Sequential cumulative equity curve drawdown across distinct cohort picks (equal 10% slot proxy)
  let eq = 1, peak = 1, worstDd = 0;
  for (const x of rets) {
    eq *= 1 + (x / 100) * 0.10;
    if (eq > peak) peak = eq;
    const dd = (eq / peak - 1) * 100;
    if (dd < worstDd) worstDd = dd;
  }

  let gateStatus = 'COLLECTING_EVIDENCE';
  let reason = `${n} / ${MIN_PROMOTE_N} non-overlapping matured observations — insufficient for promotion`;
  if (n >= MIN_PROMOTE_N) {
    if (!baseline) {
      gateStatus = meanNetPct > 0 ? 'BASELINE_POSITIVE' : 'BASELINE_NEGATIVE';
      reason = meanNetPct > 0
        ? `Baseline positive (${meanNetPct.toFixed(2)}% net avg across ${n} distinct windows)`
        : `Baseline negative (${meanNetPct.toFixed(2)}% net avg across ${n} distinct windows)`;
    } else {
      const improvesExp = baseline.meanNetPct != null && meanNetPct > baseline.meanNetPct;
      const improvesDd = baseline.worstDrawdownPct != null && worstDd > baseline.worstDrawdownPct;
      if (meanNetPct > 0 && (improvesExp || improvesDd)) {
        gateStatus = 'PROMOTED';
        reason = improvesExp && improvesDd
          ? 'Improves both net expectancy and drawdown vs baseline'
          : improvesExp
            ? 'Improves net expectancy vs baseline'
            : 'Reduces drawdown vs baseline with positive expectancy';
      } else {
        gateStatus = 'REJECTED';
        reason = meanNetPct <= 0
          ? 'Negative or flat net expectancy on non-overlapping OOS observations'
          : 'Does not improve net expectancy or drawdown vs baseline';
      }
    }
  }

  return {
    id, label, n, targetN: MIN_PROMOTE_N,
    winRatePct: Number(((wins.length / n) * 100).toFixed(1)),
    meanNetPct: Number(meanNetPct.toFixed(2)),
    medianNetPct: Number(medianNetPct.toFixed(2)),
    profitFactor: profitFactor == null ? null : Number(profitFactor.toFixed(2)),
    worstDrawdownPct: Number(worstDd.toFixed(2)),
    gateStatus,
    reason,
  };
}

export function computeFilterScoreboard(rawRows = [], { horizon = 20, refConvention = 'NEXT_OPEN_EXEC' } = {}) {
  const normalized = (rawRows || []).map((r) => {
    const netRet = finite(r.net_return_pct)
      ? r.net_return_pct
      : finite(r.price_return_pct)
        ? r.price_return_pct - ROUND_TRIP_COST_PCT
        : null;
    return { ...r, netRet };
  }).filter((r) => finite(r.netRet));

  const baseline = summarizeCohort('baseline', 'Baseline (All Eligible Signals)', normalized, horizon, null);
  const pullbackRows = normalized.filter((r) => /pullback|reclaim|accum/i.test(String(r.signal_class || '') + ' ' + String(r.flow_regime || '')));
  const regimeRows = normalized.filter((r) => !/distrib|churn|defensive/i.test(String(r.flow_regime || '') + ' ' + String(r.signal_class || '')));
  const deliveryRows = normalized.filter((r) => finite(r.delivery_zscore) && r.delivery_zscore >= 1.0);
  const combinedRows = normalized.filter((r) =>
    finite(r.delivery_zscore) && r.delivery_zscore >= 1.0 &&
    !/distrib|churn|defensive/i.test(String(r.flow_regime || ''))
  );

  return {
    available: true,
    horizon,
    refConvention,
    minPromoteN: MIN_PROMOTE_N,
    roundTripCostBps: ROUND_TRIP_COST_PCT * 100,
    totalMaturedRows: normalized.length,
    cohorts: [
      baseline,
      summarizeCohort('pullback_reclaim', '+ Pullback / Accumulation Filter', pullbackRows, horizon, baseline),
      summarizeCohort('regime_gate', '+ Market/Flow Regime Gate', regimeRows, horizon, baseline),
      summarizeCohort('delivery_z', '+ Delivery Z-Score ≥ 1.0', deliveryRows, horizon, baseline),
      summarizeCohort('combined_del_regime', '+ Delivery Z ≥ 1.0 & Regime Gate', combinedRows, horizon, baseline),
    ],
    methodology: 'Strictly non-overlapping matured observations per symbol from D1 research_signal_snapshots joined with research_forward_returns. Equal 10% slot proxy for drawdown. Never fabricates missing observations.',
  };
}

export async function serveFilterScoreboard(env, url) {
  const horizon = [5, 7, 10, 20].includes(Number(url.searchParams.get('horizon'))) ? Number(url.searchParams.get('horizon')) : 20;
  const refConvention = url.searchParams.get('refConvention') === 'SIGNAL_CLOSE' ? 'SIGNAL_CLOSE' : 'NEXT_OPEN_EXEC';
  const db = env?.SAMATVA_DB;
  if (!db) {
    return Response.json({
      ...computeFilterScoreboard([], { horizon, refConvention }),
      available: false,
      note: 'D1 database binding unavailable in this environment.',
    });
  }
  try {
    const res = await db.prepare(
      `SELECT s.symbol, s.signal_date, s.signal_class, s.flow_regime, s.delivery_zscore,
              f.price_return_pct, f.net_return_pct
         FROM research_signal_snapshots s
         INNER JOIN research_forward_returns f ON f.snapshot_id = s.snapshot_id
        WHERE f.horizon_sessions = ?1
          AND f.ref_convention = ?2
          AND f.status = 'REALIZED'
          AND s.instrument_type = 'EQUITY'
        ORDER BY s.signal_date ASC
        LIMIT 2500`
    ).bind(horizon, refConvention).all();
    return Response.json(computeFilterScoreboard(res?.results || [], { horizon, refConvention }), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return Response.json({
      ...computeFilterScoreboard([], { horizon, refConvention }),
      note: 'Forward snapshot tables not yet populated with matured observations.',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
}
