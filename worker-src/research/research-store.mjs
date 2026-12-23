/**
 * SAMATVA FOUNDATION — Phase 6 Cloudflare D1 Persistence & Fast Query Layer
 *
 * Designed specifically for Cloudflare Workers Free Tier (< 8ms HTTP CPU budget):
 *   - Writes (Bhavcopy ingestion, snapshot freezing, forward-return maturity & OOS validation)
 *     run in scheduled cron / CLI batches, NEVER blocking user HTTP API requests.
 *   - Read queries use covered indexes and compact JSON tuples so client Web Workers handle
 *     interactive slicing, sorting, and chart binning with zero server CPU spikes.
 */

const CHUNK_SIZE = 45;

async function batchExecute(db, stmts) {
  for (let i = 0; i < stmts.length; i += CHUNK_SIZE) {
    const slice = stmts.slice(i, i + CHUNK_SIZE);
    if (slice.length) await db.batch(slice);
  }
}

/**
 * Persists daily OHLCV + delivery bars cleanly without fabricating missing sessions.
 */
export async function upsertOhlcDaily(db, rows) {
  if (!db || !rows?.length) return 0;
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO research_ohlc_daily
     (symbol, trade_date, series, prev_close, open, high, low, close, last_price, adj_close,
      split_factor_to_latest, volume, turnover_lakh, delivery_qty, delivery_pct, is_suspended, is_delisted, data_source, quality_flag)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const batch = rows.map((r) => stmt.bind(
    r.symbol, r.trade_date, r.series || 'EQ', r.prev_close ?? null,
    r.open, r.high, r.low, r.close, r.last_price ?? null, r.adj_close ?? null,
    r.split_factor_to_latest ?? 1.0, r.volume ?? null, r.turnover_lakh ?? null,
    r.delivery_qty ?? null, r.delivery_pct ?? null,
    r.is_suspended ? 1 : 0, r.is_delisted ? 1 : 0, r.data_source || 'NSE_BHAVCOPY', r.quality_flag || 'OK'
  ));
  await batchExecute(db, batch);
  return rows.length;
}

export async function upsertBenchmarkDaily(db, rows) {
  if (!db || !rows?.length) return 0;
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO research_benchmark_daily
     (benchmark_symbol, trade_date, open, high, low, close, total_return_close, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const batch = rows.map((r) => stmt.bind(
    r.benchmark_symbol, r.trade_date, r.open ?? null, r.high ?? null, r.low ?? null,
    r.close, r.total_return_close ?? null, r.source || 'NSE_INDEX_CSV'
  ));
  await batchExecute(db, batch);
  return rows.length;
}

/**
 * Strictly immutable snapshot capture: INSERT OR IGNORE prevents retroactive signal overwriting!
 */
export async function insertImmutableSnapshots(db, snapshots) {
  if (!db || !snapshots?.length) return 0;
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO research_signal_snapshots
     (snapshot_id, symbol, instrument_type, signal_date, signal_ts, signal_class, flow_regime,
      stealth_score, accumulation_streak, distribution_streak, delivery_pct, delivery_zscore,
      signed_delivery_bias_pct, relative_turnover, delivery_delta, traded_value_lakh, delivered_value_lakh,
      close_price, adj_close_price, benchmark_symbol, benchmark_close, sector,
      classification_provenance, capture_mode, model_version, config_hash, baseline_sessions, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const batch = snapshots.map((s) => stmt.bind(
    s.snapshot_id, s.symbol, s.instrument_type, s.signal_date, s.signal_ts, s.signal_class, s.flow_regime,
    s.stealth_score, s.accumulation_streak ?? 0, s.distribution_streak ?? 0, s.delivery_pct ?? null, s.delivery_zscore ?? null,
    s.signed_delivery_bias_pct ?? null, s.relative_turnover ?? null, s.delivery_delta ?? null,
    s.traded_value_lakh ?? null, s.delivered_value_lakh ?? null,
    s.close_price, s.adj_close_price ?? null, s.benchmark_symbol, s.benchmark_close ?? null, s.sector ?? null,
    s.classification_provenance, s.capture_mode, s.model_version, s.config_hash, s.baseline_sessions ?? 0, s.created_at
  ));
  await batchExecute(db, batch);
  return snapshots.length;
}

export async function upsertForwardReturns(db, rows) {
  if (!db || !rows?.length) return 0;
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO research_forward_returns
     (snapshot_id, horizon_sessions, ref_convention, entry_date, entry_price_raw, entry_price_adj,
      exit_date, exit_price_raw, exit_price_adj, price_return_pct, total_return_pct, net_return_pct,
      bench_nifty50_ret_pct, bench_nifty500_ret_pct, bench_sector_ret_pct,
      excess_nifty50_pct, excess_nifty500_pct, excess_sector_pct,
      matured_sessions, missing_sessions, corp_action_adjusted, status, computed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const batch = rows.map((r) => stmt.bind(
    r.snapshot_id, r.horizon_sessions, r.ref_convention, r.entry_date ?? null, r.entry_price_raw ?? null, r.entry_price_adj ?? null,
    r.exit_date ?? null, r.exit_price_raw ?? null, r.exit_price_adj ?? null,
    r.price_return_pct ?? null, r.total_return_pct ?? null, r.net_return_pct ?? null,
    r.bench_nifty50_ret_pct ?? null, r.bench_nifty500_ret_pct ?? null, r.bench_sector_ret_pct ?? null,
    r.excess_nifty50_pct ?? null, r.excess_nifty500_pct ?? null, r.excess_sector_pct ?? null,
    r.matured_sessions ?? 0, r.missing_sessions ?? 0, r.corp_action_adjusted ? 1 : 0, r.status, r.computed_at
  ));
  await batchExecute(db, batch);
  return rows.length;
}

export async function upsertExcursions(db, rows) {
  if (!db || !rows?.length) return 0;
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO research_excursions
     (snapshot_id, horizon_sessions, ref_convention, mfe_pct, mae_pct, max_high_adj, min_low_adj,
      mfe_date, mae_date, sessions_to_mfe, sessions_to_mae, recovered_above_ref, sessions_to_recover,
      return_capture_ratio, adverse_to_favorable_ratio, path_resolution, intraday_sequence_unknown, status, computed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const batch = rows.map((r) => stmt.bind(
    r.snapshot_id, r.horizon_sessions, r.ref_convention, r.mfe_pct ?? null, r.mae_pct ?? null,
    r.max_high_adj ?? null, r.min_low_adj ?? null, r.mfe_date ?? null, r.mae_date ?? null,
    r.sessions_to_mfe ?? null, r.sessions_to_mae ?? null, r.recovered_above_ref ?? null, r.sessions_to_recover ?? null,
    r.return_capture_ratio ?? null, r.adverse_to_favorable_ratio ?? null,
    r.path_resolution || 'DAILY_OHLC', r.intraday_sequence_unknown ? 1 : 0, r.status, r.computed_at
  ));
  await batchExecute(db, batch);
  return rows.length;
}

export async function persistValidationBundle(db, { configId, modelVersion, paramsJson, refConvention, report, predictions, realizedOutcomes }) {
  if (!db) return;
  const now = Date.now();
  await db.prepare(
    `INSERT OR IGNORE INTO research_backtest_configs (config_id, model_version, primary_horizon, params_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).bind(configId, modelVersion || 'samatva-flow-v1.0.0', report.primaryHorizon || 7, paramsJson || '{}', now).run();

  if (predictions?.length) {
    const pStmt = db.prepare(
      `INSERT OR REPLACE INTO research_model_predictions
       (prediction_id, config_id, snapshot_id, fold_id, partition, raw_score, calibrated_prob_pos7d,
        ci_low, ci_high, oos_sample_n, validation_status, purged_from_train, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    await batchExecute(db, predictions.map((p) => pStmt.bind(
      p.prediction_id, p.config_id, p.snapshot_id, p.fold_id, p.partition, p.raw_score,
      p.calibrated_prob_pos7d ?? null, p.ci_low ?? null, p.ci_high ?? null,
      p.oos_sample_n ?? 0, p.validation_status || 'RECORDED_OOS', p.purged_from_train ? 1 : 0, p.created_at || now
    )));
  }

  if (realizedOutcomes?.length) {
    const oStmt = db.prepare(
      `INSERT OR REPLACE INTO research_realized_outcomes
       (prediction_id, horizon_sessions, ref_convention, snapshot_id, realized_price_ret_pct,
        realized_excess_ret_pct, realized_mfe_pct, realized_mae_pct, positive_outcome, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    await batchExecute(db, realizedOutcomes.map((o) => oStmt.bind(
      o.prediction_id, o.horizon_sessions, o.ref_convention, o.snapshot_id,
      o.realized_price_ret_pct ?? null, o.realized_excess_ret_pct ?? null,
      o.realized_mfe_pct ?? null, o.realized_mae_pct ?? null, o.positive_outcome ?? null, o.recorded_at || now
    )));
  }

  const reportId = `rep_${configId}_${refConvention}_${report.primaryHorizon}`;
  await db.prepare(
    `INSERT OR REPLACE INTO research_validation_reports (report_id, config_id, ref_convention, primary_horizon, status, report_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(reportId, configId, refConvention, report.primaryHorizon || 7, report.verdict, JSON.stringify(report), now).run();
}

/**
 * Fast HTTP-safe read endpoint for Forward Return Leaderboard (< 5ms Worker CPU).
 */
export async function fetchLeaderboardFromDb(db, {
  refConvention = 'SIGNAL_CLOSE',
  instrumentType = 'ALL',
  regime = 'ALL',
  limit = 160,
} = {}) {
  if (!db) return { available: false, reason: 'SAMATVA_DB D1 binding unavailable' };

  const conds = [];
  const binds = [];
  if (instrumentType !== 'ALL') { conds.push('s.instrument_type = ?'); binds.push(instrumentType); }
  if (regime !== 'ALL') { conds.push('s.flow_regime = ?'); binds.push(regime); }
  const whereClause = conds.length ? 'WHERE ' + conds.join(' AND ') : '';

  const snapSql = `
    SELECT s.snapshot_id, s.symbol, s.instrument_type, s.signal_date, s.signal_class, s.flow_regime,
           s.stealth_score, s.accumulation_streak, s.delivery_pct, s.relative_turnover, s.sector, s.benchmark_symbol,
           s.close_price, s.capture_mode, s.classification_provenance
    FROM research_signal_snapshots s
    ${whereClause}
    ORDER BY s.signal_date DESC, s.stealth_score DESC
    LIMIT ?`;
  const snapsRes = await db.prepare(snapSql).bind(...binds, Math.min(300, Math.max(20, limit))).all();
  const snapshots = snapsRes.results || [];
  if (!snapshots.length) return { available: true, snapshots: [], forwardRows: [], excursions: [] };

  const ids = snapshots.map((s) => s.snapshot_id);
  // Chunk IN clauses cleanly within SQLite 100-param limit
  const forwardRows = [];
  const excursions = [];
  for (let i = 0; i < ids.length; i += 45) {
    const chunk = ids.slice(i, i + 45);
    const ph = chunk.map(() => '?').join(',');
    const [fRes, eRes] = await Promise.all([
      db.prepare(`SELECT snapshot_id, horizon_sessions, ref_convention, price_return_pct, total_return_pct, net_return_pct,
                         bench_nifty50_ret_pct, bench_nifty500_ret_pct, bench_sector_ret_pct,
                         excess_nifty50_pct, excess_nifty500_pct, excess_sector_pct, matured_sessions, exit_date, status
                  FROM research_forward_returns WHERE ref_convention = ? AND snapshot_id IN (${ph})`)
        .bind(refConvention, ...chunk).all(),
      db.prepare(`SELECT snapshot_id, horizon_sessions, ref_convention, mfe_pct, mae_pct, mfe_date, mae_date,
                         sessions_to_mfe, recovered_above_ref, sessions_to_recover, return_capture_ratio, adverse_to_favorable_ratio, status
                  FROM research_excursions WHERE ref_convention = ? AND horizon_sessions = 7 AND snapshot_id IN (${ph})`)
        .bind(refConvention, ...chunk).all(),
    ]);
    forwardRows.push(...(fRes.results || []));
    excursions.push(...(eRes.results || []));
  }

  return { available: true, snapshots, forwardRows, excursions };
}

/**
 * Fast read of full realized 7D/selected-horizon observation tuples for Browser Web Worker excursion analytics.
 */
export async function fetchExcursionDatasetFromDb(db, { horizon = 7, refConvention = 'SIGNAL_CLOSE', instrumentType = 'ALL', regime = 'ALL', limit = 1500 } = {}) {
  if (!db) return { available: false, rows: [] };
  const where = ['e.horizon_sessions = ?', 'e.ref_convention = ?', "e.status = 'REALIZED'"];
  const binds = [horizon, refConvention];
  if (instrumentType && instrumentType !== 'ALL') { where.push('s.instrument_type = ?'); binds.push(instrumentType); }
  if (regime && regime !== 'ALL') { where.push('s.flow_regime = ?'); binds.push(regime); }
  binds.push(limit);
  const sql = `
    SELECT e.snapshot_id, e.horizon_sessions, e.ref_convention, e.status,
           s.symbol, s.instrument_type, s.signal_date, s.flow_regime, s.signal_class, s.stealth_score,
           s.accumulation_streak, s.sector, s.benchmark_symbol,
           f.price_return_pct, f.total_return_pct, f.excess_nifty500_pct, f.excess_sector_pct,
           e.mfe_pct, e.mae_pct, e.sessions_to_mfe, e.sessions_to_mae, e.recovered_above_ref,
           e.sessions_to_recover, e.return_capture_ratio, e.adverse_to_favorable_ratio, e.path_resolution
    FROM research_excursions e
    JOIN research_signal_snapshots s ON s.snapshot_id = e.snapshot_id
    JOIN research_forward_returns f ON f.snapshot_id = e.snapshot_id AND f.horizon_sessions = e.horizon_sessions AND f.ref_convention = e.ref_convention
    WHERE ${where.join(' AND ')}
    ORDER BY s.signal_date DESC
    LIMIT ?`;
  const res = await db.prepare(sql).bind(...binds).all();
  return { available: true, horizon, refConvention, rows: res.results || [] };
}

export async function fetchValidationReportFromDb(db, { refConvention = 'SIGNAL_CLOSE', primaryHorizon = 7 } = {}) {
  if (!db) return { available: false, reason: 'SAMATVA_DB D1 binding unavailable' };
  const res = await db.prepare(
    `SELECT report_id, config_id, ref_convention, primary_horizon, status, report_json, created_at
     FROM research_validation_reports
     WHERE ref_convention = ? AND primary_horizon = ?
     ORDER BY created_at DESC LIMIT 1`
  ).bind(refConvention, primaryHorizon).first();
  if (!res) return { available: true, exists: false, report: null };
  return {
    available: true,
    exists: true,
    reportId: res.report_id,
    createdAt: res.created_at,
    report: JSON.parse(res.report_json),
  };
}
