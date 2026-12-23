-- SAMATVA TERMINAL: Forward Return Architecture, Excursion Analytics & Validation Engine
-- Target: Cloudflare D1 (SQLite) — Binding: SAMATVA_DB

-- 1. Immutable Historical Signal Snapshots (Never reconstructed with post-signal data)
CREATE TABLE IF NOT EXISTS research_signal_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  instrument_type TEXT NOT NULL CHECK(instrument_type IN ('EQUITY', 'ETF', 'UNKNOWN')),
  signal_date TEXT NOT NULL,
  signal_ts INTEGER NOT NULL,
  signal_class TEXT NOT NULL,
  flow_regime TEXT NOT NULL,
  stealth_score INTEGER,
  accumulation_streak INTEGER NOT NULL DEFAULT 0,
  distribution_streak INTEGER NOT NULL DEFAULT 0,
  delivery_pct REAL,
  delivery_zscore REAL,
  signed_delivery_bias_pct REAL,
  relative_turnover REAL,
  delivery_delta REAL,
  traded_value_lakh REAL,
  delivered_value_lakh REAL,
  close_price REAL NOT NULL,
  adj_close_price REAL,
  benchmark_symbol TEXT NOT NULL,
  benchmark_close REAL,
  sector TEXT,
  classification_provenance TEXT NOT NULL CHECK(classification_provenance IN ('LIVE_SNAPSHOT', 'STATIC_SNAPSHOT', 'POINT_IN_TIME_ARCHIVED', 'UNCLASSIFIED')),
  capture_mode TEXT NOT NULL CHECK(capture_mode IN ('LIVE_EOD_CAPTURE', 'ARCHIVED_BHAVCOPY_CAUSAL')),
  model_version TEXT NOT NULL,
  config_hash TEXT NOT NULL,
  baseline_sessions INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(symbol, signal_date, model_version)
);

CREATE INDEX IF NOT EXISTS idx_rss_date_type ON research_signal_snapshots(signal_date DESC, instrument_type);
CREATE INDEX IF NOT EXISTS idx_rss_symbol_date ON research_signal_snapshots(symbol, signal_date DESC);
CREATE INDEX IF NOT EXISTS idx_rss_regime ON research_signal_snapshots(flow_regime, signal_date DESC);

-- 2. Historical Daily OHLC + Delivery + Corporate Action Adjustment Factors
CREATE TABLE IF NOT EXISTS research_ohlc_daily (
  symbol TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  series TEXT NOT NULL DEFAULT 'EQ',
  prev_close REAL,
  open REAL NOT NULL,
  high REAL NOT NULL,
  low REAL NOT NULL,
  close REAL NOT NULL,
  last_price REAL,
  adj_close REAL,
  split_factor_to_latest REAL NOT NULL DEFAULT 1.0,
  volume REAL,
  turnover_lakh REAL,
  delivery_qty REAL,
  delivery_pct REAL,
  is_suspended INTEGER NOT NULL DEFAULT 0,
  is_delisted INTEGER NOT NULL DEFAULT 0,
  data_source TEXT NOT NULL,
  quality_flag TEXT NOT NULL DEFAULT 'OK',
  PRIMARY KEY (symbol, trade_date)
);

CREATE INDEX IF NOT EXISTS idx_rod_date ON research_ohlc_daily(trade_date DESC);

-- 3. Corporate Actions (Splits, Bonuses, Dividends, Suspensions, Delistings)
CREATE TABLE IF NOT EXISTS research_corporate_actions (
  action_id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  ex_date TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK(action_type IN ('SPLIT', 'BONUS', 'DIVIDEND', 'SUSPENSION', 'DELISTING')),
  ratio_num REAL NOT NULL DEFAULT 1.0,
  ratio_den REAL NOT NULL DEFAULT 1.0,
  cash_dividend REAL NOT NULL DEFAULT 0.0,
  source TEXT NOT NULL,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_rca_sym_date ON research_corporate_actions(symbol, ex_date);

-- 4. Benchmark Daily Series (Nifty 50, Nifty 500, Sector Benchmarks)
CREATE TABLE IF NOT EXISTS research_benchmark_daily (
  benchmark_symbol TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  open REAL,
  high REAL,
  low REAL,
  close REAL NOT NULL,
  total_return_close REAL,
  source TEXT NOT NULL,
  PRIMARY KEY (benchmark_symbol, trade_date)
);

CREATE INDEX IF NOT EXISTS idx_rbd_date ON research_benchmark_daily(trade_date DESC);

-- 5. Realized / Pending Forward-Return Observations (1D, 3D, 5D, 7D [Primary], 10D, 20D)
-- Separated strictly between SIGNAL_CLOSE and NEXT_OPEN_EXEC entry conventions.
CREATE TABLE IF NOT EXISTS research_forward_returns (
  snapshot_id TEXT NOT NULL,
  horizon_sessions INTEGER NOT NULL CHECK(horizon_sessions IN (1, 3, 5, 7, 10, 20)),
  ref_convention TEXT NOT NULL CHECK(ref_convention IN ('SIGNAL_CLOSE', 'NEXT_OPEN_EXEC')),
  entry_date TEXT,
  entry_price_raw REAL,
  entry_price_adj REAL,
  exit_date TEXT,
  exit_price_raw REAL,
  exit_price_adj REAL,
  price_return_pct REAL,
  total_return_pct REAL,
  net_return_pct REAL,
  bench_nifty50_ret_pct REAL,
  bench_nifty500_ret_pct REAL,
  bench_sector_ret_pct REAL,
  excess_nifty50_pct REAL,
  excess_nifty500_pct REAL,
  excess_sector_pct REAL,
  matured_sessions INTEGER NOT NULL DEFAULT 0,
  missing_sessions INTEGER NOT NULL DEFAULT 0,
  corp_action_adjusted INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('REALIZED', 'PENDING', 'MISSING_ENTRY', 'MISSING_EXIT', 'SUSPENDED_GAP', 'DELISTED')),
  computed_at INTEGER NOT NULL,
  PRIMARY KEY (snapshot_id, horizon_sessions, ref_convention)
);

CREATE INDEX IF NOT EXISTS idx_rfr_horizon_status ON research_forward_returns(horizon_sessions, ref_convention, status, price_return_pct DESC);

-- 6. Maximum Favorable & Maximum Adverse Excursion Observations
CREATE TABLE IF NOT EXISTS research_excursions (
  snapshot_id TEXT NOT NULL,
  horizon_sessions INTEGER NOT NULL CHECK(horizon_sessions IN (1, 3, 5, 7, 10, 20)),
  ref_convention TEXT NOT NULL CHECK(ref_convention IN ('SIGNAL_CLOSE', 'NEXT_OPEN_EXEC')),
  mfe_pct REAL,
  mae_pct REAL,
  max_high_adj REAL,
  min_low_adj REAL,
  mfe_date TEXT,
  mae_date TEXT,
  sessions_to_mfe INTEGER,
  sessions_to_mae INTEGER,
  recovered_above_ref INTEGER,
  sessions_to_recover INTEGER,
  return_capture_ratio REAL,
  adverse_to_favorable_ratio REAL,
  path_resolution TEXT NOT NULL DEFAULT 'DAILY_OHLC',
  intraday_sequence_unknown INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK(status IN ('REALIZED', 'PENDING', 'MISSING_ENTRY', 'MISSING_EXIT', 'SUSPENDED_GAP', 'DELISTED')),
  computed_at INTEGER NOT NULL,
  PRIMARY KEY (snapshot_id, horizon_sessions, ref_convention)
);

CREATE INDEX IF NOT EXISTS idx_rexc_horizon ON research_excursions(horizon_sessions, ref_convention, status);

-- 7. Versioned Backtest & Calibration Configurations
CREATE TABLE IF NOT EXISTS research_backtest_configs (
  config_id TEXT PRIMARY KEY,
  model_version TEXT NOT NULL,
  primary_horizon INTEGER NOT NULL DEFAULT 7,
  params_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- 8. Timestamped Out-of-Sample & Partition Model Predictions (Zero Lookahead)
CREATE TABLE IF NOT EXISTS research_model_predictions (
  prediction_id TEXT PRIMARY KEY,
  config_id TEXT NOT NULL,
  snapshot_id TEXT NOT NULL,
  fold_id TEXT NOT NULL,
  partition TEXT NOT NULL CHECK(partition IN ('TRAIN_60', 'VAL_20', 'TEST_20', 'WALK_FORWARD_OOS')),
  raw_score REAL NOT NULL,
  calibrated_prob_pos7d REAL,
  ci_low REAL,
  ci_high REAL,
  oos_sample_n INTEGER NOT NULL DEFAULT 0,
  validation_status TEXT NOT NULL,
  purged_from_train INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rmp_cfg_part ON research_model_predictions(config_id, partition, snapshot_id);

-- 9. Realized Outcomes Linked to Predictions + Validation Reports
CREATE TABLE IF NOT EXISTS research_realized_outcomes (
  prediction_id TEXT NOT NULL,
  horizon_sessions INTEGER NOT NULL,
  ref_convention TEXT NOT NULL CHECK(ref_convention IN ('SIGNAL_CLOSE', 'NEXT_OPEN_EXEC')),
  snapshot_id TEXT NOT NULL,
  realized_price_ret_pct REAL,
  realized_excess_ret_pct REAL,
  realized_mfe_pct REAL,
  realized_mae_pct REAL,
  positive_outcome INTEGER,
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY (prediction_id, horizon_sessions, ref_convention)
);

CREATE INDEX IF NOT EXISTS idx_rro_snap ON research_realized_outcomes(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_rro_ref_h ON research_realized_outcomes(ref_convention, horizon_sessions);

CREATE TABLE IF NOT EXISTS research_validation_reports (
  report_id TEXT PRIMARY KEY,
  config_id TEXT NOT NULL,
  ref_convention TEXT NOT NULL CHECK(ref_convention IN ('SIGNAL_CLOSE', 'NEXT_OPEN_EXEC')),
  primary_horizon INTEGER NOT NULL DEFAULT 7,
  status TEXT NOT NULL,
  report_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rvr_lookup ON research_validation_reports(ref_convention, primary_horizon, created_at DESC);
