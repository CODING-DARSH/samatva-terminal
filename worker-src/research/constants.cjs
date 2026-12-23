'use strict';

/**
 * Canonical constants for Samatva Forward Return, Excursion Analytics, & OOS Validation.
 */

const PRIMARY_HORIZON = 7;

const RESEARCH_HORIZONS = Object.freeze([1, 3, 5, 7, 10, 20]);

const HORIZON_DESCRIPTIONS = Object.freeze({
  1: 'Immediate reaction (1 trading session)',
  3: 'Short-term momentum (3 trading sessions)',
  5: 'Weekly performance (5 trading sessions)',
  7: 'PRIMARY research horizon (7 trading sessions)',
  10: 'Continuation (10 trading sessions)',
  20: 'Extended performance (20 trading sessions)',
});

const REF_CONVENTIONS = Object.freeze({
  SIGNAL_CLOSE: 'SIGNAL_CLOSE',
  NEXT_OPEN_EXEC: 'NEXT_OPEN_EXEC',
});

const INSTRUMENT_TYPES = Object.freeze({
  EQUITY: 'EQUITY',
  ETF: 'ETF',
  UNKNOWN: 'UNKNOWN',
});

const OBSERVATION_STATUS = Object.freeze({
  REALIZED: 'REALIZED',
  PENDING: 'PENDING',
  MISSING_ENTRY: 'MISSING_ENTRY',
  MISSING_EXIT: 'MISSING_EXIT',
  SUSPENDED_GAP: 'SUSPENDED_GAP',
  DELISTED: 'DELISTED',
});

const PARTITION_SPLIT = Object.freeze({
  TRAIN: 0.60,
  VALIDATION: 0.20,
  TEST: 0.20,
  MIN_EMBARGO_SESSIONS: 20, // >= max research horizon (20D)
});

const VALIDATION_STATUS = Object.freeze({
  VALIDATED: 'VALIDATED',
  FAILED_VALIDATION: 'FAILED_VALIDATION',
  INSUFFICIENT_EVIDENCE: 'INSUFFICIENT_EVIDENCE',
  NOT_YET_VALIDATED: 'NOT_YET_VALIDATED',
});

const DEFAULT_MODEL_VERSION = 'samatva-flow-v1.0.0';

const MFE_HIT_THRESHOLDS = Object.freeze([2, 3, 5]);
const MAE_HIT_THRESHOLDS = Object.freeze([-2, -3, -5]);

const BENCHMARK_SYMBOLS = Object.freeze({
  NIFTY50: 'NIFTY 50',
  NIFTY500: 'NIFTY 500',
});

module.exports = {
  PRIMARY_HORIZON,
  RESEARCH_HORIZONS,
  HORIZON_DESCRIPTIONS,
  REF_CONVENTIONS,
  INSTRUMENT_TYPES,
  OBSERVATION_STATUS,
  PARTITION_SPLIT,
  VALIDATION_STATUS,
  DEFAULT_MODEL_VERSION,
  MFE_HIT_THRESHOLDS,
  MAE_HIT_THRESHOLDS,
  BENCHMARK_SYMBOLS,
};
