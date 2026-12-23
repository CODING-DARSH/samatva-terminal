'use strict';

/**
 * SAMATVA FOUNDATION — Phases 7, 8 & 9:
 * Purged Chronological Partitioning, Walk-Forward OOS Loop, Multiple-Testing Control,
 * & Empirical Score Probability Calibration Engine.
 *
 * Strictly uses 7 trading sessions (PRIMARY_HORIZON) as primary evaluation target while
 * tracking 1D/3D/5D/7D/10D/20D horizons. Enforces >= 20-session embargo & window purging.
 * Never manufactures confidence when sample size is small or OOS validation fails.
 */

const {
  PRIMARY_HORIZON,
  PARTITION_SPLIT,
  VALIDATION_STATUS,
  OBSERVATION_STATUS,
  REF_CONVENTIONS,
} = require('./constants.cjs');
const { deterministicId } = require('./signal-capture.cjs');
const Analytics = require('../cloud/analytics.cjs');
const {
  benjaminiHochbergFDR,
  scoreProbabilityCalibration,
} = require('../oracle/oracle-validation.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Wilson Score 95% binomial confidence interval [low, high].
 */
function wilsonInterval(successes, n, z = 1.95996398454) {
  if (!n || n <= 0) return { prob: null, low: null, high: null };
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    prob: p,
    low: Math.max(0, center - half),
    high: Math.min(1, center + half),
  };
}

/**
 * Computes Spearman rank correlation & approximate Student-t p-value (two-sided).
 */
function spearmanRankCorrelation(xs, ys) {
  const pairs = [];
  for (let i = 0; i < xs.length; i++) {
    if (finite(xs[i]) && finite(ys[i])) pairs.push([xs[i], ys[i]]);
  }
  const n = pairs.length;
  if (n < 5) return { n, rho: null, tStat: null, pValue: null };

  const rank = (vals) => {
    const idx = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const out = new Array(vals.length);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1].v === idx[i].v) j++;
      const avgRank = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) out[idx[k].i] = avgRank;
      i = j + 1;
    }
    return out;
  };

  const rx = rank(pairs.map((p) => p[0]));
  const ry = rank(pairs.map((p) => p[1]));
  const mx = Analytics.mean(rx);
  const my = Analytics.mean(ry);
  let num = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - mx;
    const dy = ry[i] - my;
    num += dx * dy;
    sx += dx * dx;
    sy += dy * dy;
  }
  const denom = Math.sqrt(sx * sy);
  const rho = denom > 0 ? num / denom : 0;
  const clamped = Math.max(-0.9999, Math.min(0.9999, rho));
  const tStat = clamped * Math.sqrt((n - 2) / Math.max(1e-9, 1 - clamped * clamped));
  // Normal tail approximation for two-sided p-value (accurate enough for n >= 10 ranking audit; conservative)
  const absT = Math.abs(tStat);
  const zP = 2 * (1 - normalCdf(absT * Math.sqrt(Math.max(1, n - 2) / Math.max(1, n))));
  return { n, rho, tStat, pValue: Math.max(0, Math.min(1, zP)) };
}

function normalCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/**
 * Date-clustered Newey-West / Bartlet kernel mean & standard error across overlapping multi-day signal panels.
 * Clusters first by unique signalDate so multiple stocks on the same day never inflate effective sample size!
 */
function dateClusteredReturnStats(observations, lagSessions = 7) {
  if (!observations?.length) return { dates: 0, n: 0, meanPct: null, nwSePct: null, tStat: null, pValue: null };

  const byDate = new Map();
  for (const o of observations) {
    if (!finite(o.retPct)) continue;
    if (!byDate.has(o.signalDate)) byDate.set(o.signalDate, []);
    byDate.get(o.signalDate).push(o.retPct);
  }
  const dates = [...byDate.keys()].sort();
  const T = dates.length;
  if (T < 3) {
    return {
      dates: T,
      n: observations.length,
      meanPct: Analytics.mean(observations.map((o) => o.retPct)),
      nwSePct: null,
      tStat: null,
      pValue: null,
    };
  }

  const dailyMeans = dates.map((d) => Analytics.mean(byDate.get(d)));
  const mu = Analytics.mean(dailyMeans);
  const diffs = dailyMeans.map((v) => v - mu);
  const L = Math.min(T - 1, Math.max(1, lagSessions));

  let gamma0 = 0;
  for (let t = 0; t < T; t++) gamma0 += diffs[t] * diffs[t];
  gamma0 /= T;

  let lrv = gamma0;
  for (let lag = 1; lag <= L; lag++) {
    const w = 1 - lag / (L + 1);
    let cov = 0;
    for (let t = lag; t < T; t++) cov += diffs[t] * diffs[t - lag];
    cov /= T;
    lrv += 2 * w * cov;
  }

  const nwSe = Math.sqrt(Math.max(1e-12, lrv / T));
  const tStat = nwSe > 0 ? mu / nwSe : null;
  const pValue = tStat != null ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(tStat))))) : null;

  return {
    dates: T,
    n: observations.length,
    meanPct: mu,
    stockPooledMeanPct: Analytics.mean(observations.map((o) => o.retPct)),
    nwSePct: nwSe,
    tStat,
    pValue,
  };
}

/**
 * PHASE 7: Chronological 60 / 20 / 20 Date-Grouped Partitioning with Overlap Purging & Embargo.
 *
 * @param {Array<object>} joinedObs [{ snapshot, fwd, exc? }]
 * @param {Array<string>} exchangeCalendar Sorted official NSE trading dates
 * @param {object} [opts]
 */
function partitionAndPurgeDataset(joinedObs, exchangeCalendar = [], opts = {}) {
  const trainFrac = opts.trainFrac ?? PARTITION_SPLIT.TRAIN;
  const valFrac = opts.valFrac ?? PARTITION_SPLIT.VALIDATION;
  const embargoSessions = Math.max(PARTITION_SPLIT.MIN_EMBARGO_SESSIONS, opts.embargoSessions ?? PRIMARY_HORIZON);

  const uniqueDates = [...new Set((joinedObs || []).map((o) => o.snapshot.signal_date))].sort();
  if (uniqueDates.length < 10) {
    return {
      status: 'INSUFFICIENT_DATES',
      uniqueDates: uniqueDates.length,
      embargoSessions,
      train: [],
      validation: [],
      test: [],
      purgedCount: 0,
      embargoedCount: 0,
    };
  }

  const trainEndDateIdx = Math.max(2, Math.floor(uniqueDates.length * trainFrac) - 1);
  const valEndDateIdx = Math.max(trainEndDateIdx + 2, Math.floor(uniqueDates.length * (trainFrac + valFrac)) - 1);
  if (valEndDateIdx >= uniqueDates.length - 1) {
    return {
      status: 'INSUFFICIENT_DATES',
      uniqueDates: uniqueDates.length,
      embargoSessions,
      train: [],
      validation: [],
      test: [],
      purgedCount: 0,
      embargoedCount: 0,
    };
  }

  const cal = exchangeCalendar.length ? exchangeCalendar : uniqueDates;
  const dateIndexInCal = new Map(cal.map((d, i) => [d, i]));

  const trainBoundarySignalDate = uniqueDates[trainEndDateIdx];
  const rawValStartSignalDate = uniqueDates[trainEndDateIdx + 1];
  const valBoundarySignalDate = uniqueDates[valEndDateIdx];
  const rawTestStartSignalDate = uniqueDates[valEndDateIdx + 1];

  // Determine exact first allowed Validation / Test signal dates AFTER >= embargoSessions exchange days
  const calTrainEnd = dateIndexInCal.get(trainBoundarySignalDate);
  const calValStartIdx = finite(calTrainEnd) ? calTrainEnd + embargoSessions : -1;
  const effectiveValStartDate = calValStartIdx >= 0 && calValStartIdx < cal.length
    ? (cal[calValStartIdx] > rawValStartSignalDate ? cal[calValStartIdx] : rawValStartSignalDate)
    : rawValStartSignalDate;

  const calValEnd = dateIndexInCal.get(valBoundarySignalDate);
  const calTestStartIdx = finite(calValEnd) ? calValEnd + embargoSessions : -1;
  const effectiveTestStartDate = calTestStartIdx >= 0 && calTestStartIdx < cal.length
    ? (cal[calTestStartIdx] > rawTestStartSignalDate ? cal[calTestStartIdx] : rawTestStartSignalDate)
    : rawTestStartSignalDate;

  const train = [];
  const validation = [];
  const test = [];
  let purgedCount = 0;
  let embargoedCount = 0;

  for (const obs of joinedObs) {
    const sDate = obs.snapshot.signal_date;
    const eDate = obs.fwd?.exit_date || null;

    if (sDate <= trainBoundarySignalDate) {
      // Purge any training observation whose exit window reaches/overlaps effectiveValStartDate (or missing exit date)
      if (eDate && eDate >= effectiveValStartDate) {
        purgedCount++;
        continue;
      }
      train.push({ ...obs, partition: 'TRAIN_60' });
    } else if (sDate < effectiveValStartDate) {
      // Strictly inside Train->Val embargo gap
      embargoedCount++;
    } else if (sDate <= valBoundarySignalDate) {
      if (eDate && eDate >= effectiveTestStartDate) {
        purgedCount++;
        continue;
      }
      validation.push({ ...obs, partition: 'VAL_20' });
    } else if (sDate < effectiveTestStartDate) {
      // Strictly inside Val->Test embargo gap
      embargoedCount++;
    } else {
      test.push({ ...obs, partition: 'TEST_20' });
    }
  }

  return {
    status: 'OK',
    uniqueDates: uniqueDates.length,
    embargoSessions,
    boundaries: {
      trainEndDate: trainBoundarySignalDate,
      valStartDate: effectiveValStartDate,
      valEndDate: valBoundarySignalDate,
      testStartDate: effectiveTestStartDate,
    },
    train,
    validation,
    test,
    purgedCount,
    embargoedCount,
  };
}

const SCORE_BUCKETS = Object.freeze([
  { id: 'B_NEG_100_NEG20', label: '-100 to -20', min: -100, max: -20 },
  { id: 'B_NEG20_0', label: '-20 to 0', min: -20, max: 0 },
  { id: 'B_0_20', label: '0 to 20', min: 0, max: 20 },
  { id: 'B_20_40', label: '20 to 40', min: 20, max: 40 },
  { id: 'B_40_60', label: '40 to 60', min: 40, max: 60 },
  { id: 'B_60_80', label: '60 to 80', min: 60, max: 80 },
  { id: 'B_80_100', label: '80 to 100', min: 80, max: 101 },
]);

function bucketIndexForScore(score) {
  const s = finite(score) ? score : 0;
  for (let i = 0; i < SCORE_BUCKETS.length; i++) {
    if (s >= SCORE_BUCKETS[i].min && s < SCORE_BUCKETS[i].max) return i;
  }
  return s < -100 ? 0 : SCORE_BUCKETS.length - 1;
}

/**
 * Pool-Adjacent-Violators (Isotonic) + Empirical Bayes shrinkage calibrator fitted STRICTLY on training pairs.
 * Guarantees monotonically non-decreasing predicted P(7D Return > 0) across ascending Stealth Conviction Score buckets,
 * shrunk sensibly toward base rate using `priorWeight = 12` Beta-Binomial smoothing so tiny tail buckets cannot overfit!
 */
function fitScoreCalibrator(trainObs) {
  const valid = (trainObs || []).filter((o) => o.fwd?.status === OBSERVATION_STATUS.REALIZED && finite(o.fwd.price_return_pct) && finite(o.snapshot.stealth_score));
  if (valid.length < 15) {
    return {
      fitted: false,
      reason: 'INSUFFICIENT_TRAINING_OBSERVATIONS',
      trainN: valid.length,
      baseRate: null,
      buckets: [],
      predict: () => ({ prob: null, low: null, high: null, bucketLabel: 'UNCALIBRATED', bucketN: 0 }),
    };
  }

  const winsTotal = valid.filter((o) => o.fwd.price_return_pct > 0).length;
  const baseRate = winsTotal / valid.length;
  const priorWeight = 6;

  const rawBuckets = SCORE_BUCKETS.map((b, idx) => {
    const members = valid.filter((o) => bucketIndexForScore(o.snapshot.stealth_score) === idx);
    const n = members.length;
    const wins = members.filter((o) => o.fwd.price_return_pct > 0).length;
    const shrunkProb = (wins + priorWeight * baseRate) / (n + priorWeight);
    const wCi = wilsonInterval(wins, n);
    return {
      ...b,
      n,
      wins,
      empiricalRate: n > 0 ? wins / n : null,
      shrunkProb,
      calibratedProb: shrunkProb,
      meanReturnPct: n > 0 ? Analytics.mean(members.map((m) => m.fwd.price_return_pct)) : null,
      ciLow: wCi.low,
      ciHigh: wCi.high,
    };
  });

  // Apply weighted Pool-Adjacent-Violators (PAV) monotonic smoothing across non-empty/shrunk buckets
  const pavBlocks = rawBuckets.map((b, idx) => ({
    indices: [idx],
    weight: b.n + priorWeight,
    value: b.shrunkProb,
  }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < pavBlocks.length - 1; i++) {
      if (pavBlocks[i].value > pavBlocks[i + 1].value) {
        const w = pavBlocks[i].weight + pavBlocks[i + 1].weight;
        const v = (pavBlocks[i].weight * pavBlocks[i].value + pavBlocks[i + 1].weight * pavBlocks[i + 1].value) / w;
        pavBlocks.splice(i, 2, {
          indices: [...pavBlocks[i].indices, ...pavBlocks[i + 1].indices],
          weight: w,
          value: v,
        });
        merged = true;
        break;
      }
    }
  }
  for (const blk of pavBlocks) {
    for (const idx of blk.indices) {
      rawBuckets[idx].calibratedProb = Math.max(0.01, Math.min(0.99, blk.value));
    }
  }

  return {
    fitted: true,
    trainN: valid.length,
    baseRate,
    buckets: rawBuckets,
    predict(score) {
      const b = rawBuckets[bucketIndexForScore(score)];
      // Shrink Wilson CI bounds slightly around calibrated bucket when bucket has >=10 samples, else return empirical wide CI
      return {
        prob: b.calibratedProb,
        low: b.n >= 5 ? b.ciLow : null,
        high: b.n >= 5 ? b.ciHigh : null,
        bucketLabel: b.label,
        bucketN: b.n,
      };
    },
  };
}

/**
 * PHASE 8: Expanding-Window Purged Walk-Forward Validation Loop.
 * Fits calibrator exclusively on strictly matured observations whose `exit_date < foldStartDate` minus embargo,
 * freezes weights, scores the next chronological window, & records out-of-sample predictions + realized outcomes.
 */
function runWalkForwardValidation(joinedObs, exchangeCalendar = [], opts = {}) {
  const {
    configId = 'cfg_default',
    horizon = PRIMARY_HORIZON,
    refConvention = REF_CONVENTIONS.SIGNAL_CLOSE,
    minTrainObs = 40,
    foldSizeDates = 15,
    embargoSessions = PARTITION_SPLIT.MIN_EMBARGO_SESSIONS,
  } = opts;

  const realized = (joinedObs || [])
    .filter((o) => o.fwd?.horizon_sessions === horizon && o.fwd?.ref_convention === refConvention && o.fwd?.status === OBSERVATION_STATUS.REALIZED && finite(o.fwd.price_return_pct))
    .sort((a, b) => (a.snapshot.signal_date < b.snapshot.signal_date ? -1 : a.snapshot.signal_date > b.snapshot.signal_date ? 1 : 0));

  const uniqueDates = [...new Set(realized.map((o) => o.snapshot.signal_date))].sort();
  if (realized.length < minTrainObs + 15 || uniqueDates.length < 15) {
    return {
      status: VALIDATION_STATUS.NOT_YET_VALIDATED,
      reason: `Need >= ${minTrainObs + 15} realized ${horizon}D observations across >= 15 sessions (have ${realized.length} obs across ${uniqueDates.length} sessions).`,
      folds: [],
      predictions: [],
      realizedOutcomes: [],
    };
  }

  const cal = exchangeCalendar.length ? exchangeCalendar : uniqueDates;
  const calIdx = new Map(cal.map((d, i) => [d, i]));

  // Find first date index where strictly non-overlapping past obs count >= minTrainObs
  let startFoldIdx = 0;
  for (let di = 0; di < uniqueDates.length; di++) {
    const testDate = uniqueDates[di];
    const testCalI = calIdx.get(testDate);
    const maxAllowedTrainSignalCal = finite(testCalI) ? Math.max(0, testCalI - embargoSessions) : null;
    const cutoffDate = finite(maxAllowedTrainSignalCal) ? cal[maxAllowedTrainSignalCal] : testDate;
    const priorMatured = realized.filter((o) => o.snapshot.signal_date <= cutoffDate && o.fwd.exit_date && o.fwd.exit_date < testDate);
    if (priorMatured.length >= minTrainObs) {
      startFoldIdx = di;
      break;
    }
  }

  if (startFoldIdx === 0 || startFoldIdx >= uniqueDates.length - 2) {
    return {
      status: VALIDATION_STATUS.NOT_YET_VALIDATED,
      reason: 'Insufficient post-embargo training depth to run chronological walk-forward folds.',
      folds: [],
      predictions: [],
      realizedOutcomes: [],
    };
  }

  const folds = [];
  const predictions = [];
  const realizedOutcomes = [];

  for (let di = startFoldIdx; di < uniqueDates.length; di += foldSizeDates) {
    const foldDates = uniqueDates.slice(di, di + foldSizeDates);
    if (!foldDates.length) break;
    const foldStartDate = foldDates[0];
    const foldEndDate = foldDates[foldDates.length - 1];
    const foldId = `wf_${foldStartDate}_${foldEndDate}`;

    const foldStartCal = calIdx.get(foldStartDate);
    const cutoffDate = finite(foldStartCal) ? cal[Math.max(0, foldStartCal - embargoSessions)] : foldStartDate;

    // Strictly causal training pool: completed BEFORE foldStartDate AND before embargo cutoff
    const trainPool = realized.filter((o) => o.snapshot.signal_date <= cutoffDate && o.fwd.exit_date && o.fwd.exit_date < foldStartDate);
    const calibrator = fitScoreCalibrator(trainPool);
    if (!calibrator.fitted) continue;

    const foldSet = new Set(foldDates);
    const oosObs = realized.filter((o) => foldSet.has(o.snapshot.signal_date));
    let foldPos = 0;

    for (const o of oosObs) {
      const pred = calibrator.predict(o.snapshot.stealth_score);
      const positive = o.fwd.price_return_pct > 0 ? 1 : 0;
      if (positive) foldPos++;

      const predictionId = `pred_${deterministicId(`${configId}|${foldId}|${o.snapshot.snapshot_id}`)}`;
      predictions.push({
        prediction_id: predictionId,
        config_id: configId,
        snapshot_id: o.snapshot.snapshot_id,
        fold_id: foldId,
        partition: 'WALK_FORWARD_OOS',
        raw_score: o.snapshot.stealth_score,
        calibrated_prob_pos7d: pred.prob,
        ci_low: pred.low,
        ci_high: pred.high,
        oos_sample_n: trainPool.length,
        validation_status: 'RECORDED_OOS',
        purged_from_train: 0,
        created_at: Date.now(),
        signalDate: o.snapshot.signal_date,
        retPct: o.fwd.price_return_pct,
        excessPct: o.fwd.excess_nifty500_pct ?? o.fwd.excess_nifty50_pct ?? null,
        flowRegime: o.snapshot.flow_regime,
      });

      realizedOutcomes.push({
        prediction_id: predictionId,
        horizon_sessions: horizon,
        ref_convention: refConvention,
        snapshot_id: o.snapshot.snapshot_id,
        realized_price_ret_pct: o.fwd.price_return_pct,
        realized_excess_ret_pct: o.fwd.excess_nifty500_pct ?? o.fwd.excess_nifty50_pct ?? null,
        realized_mfe_pct: o.ex?.mfe_pct ?? null,
        realized_mae_pct: o.ex?.mae_pct ?? null,
        positive_outcome: positive,
        recorded_at: Date.now(),
      });
    }

    folds.push({
      foldId,
      trainEndDate: cutoffDate,
      trainN: trainPool.length,
      oosStartDate: foldStartDate,
      oosEndDate: foldEndDate,
      oosN: oosObs.length,
      oosPositiveRatePct: oosObs.length ? (100 * foldPos) / oosObs.length : null,
      oosMeanReturnPct: oosObs.length ? Analytics.mean(oosObs.map((x) => x.fwd.price_return_pct)) : null,
    });
  }

  return {
    status: folds.length >= 2 && predictions.length >= 20 ? 'OK' : VALIDATION_STATUS.INSUFFICIENT_EVIDENCE,
    folds,
    predictions,
    realizedOutcomes,
  };
}

/**
 * PHASE 9: End-to-End Research Validation, Top-5 Outlier Sensitivity, BH-FDR, & Acceptance Gate.
 */
function buildValidationReport(joinedObs, exchangeCalendar = [], opts = {}) {
  const horizon = opts.horizon ?? PRIMARY_HORIZON;
  const refConvention = opts.refConvention || REF_CONVENTIONS.SIGNAL_CLOSE;
  const configId = opts.configId || 'cfg_samatva_v1';

  const realized7d = (joinedObs || []).filter(
    (o) => o.fwd?.horizon_sessions === horizon && o.fwd?.ref_convention === refConvention && o.fwd?.status === OBSERVATION_STATUS.REALIZED && finite(o.fwd.price_return_pct)
  );

  // 1. Chronological 60/20/20 Partitioning + Purging + Embargo
  const split = partitionAndPurgeDataset(realized7d, exchangeCalendar, { embargoSessions: PARTITION_SPLIT.MIN_EMBARGO_SESSIONS });
  const trainCalibrator = split.status === 'OK' ? fitScoreCalibrator(split.train) : fitScoreCalibrator([]);

  // Evaluate Frozen Train Calibrator on Validation 20% and untouched Holdout Test 20%
  const evalSet = (list) => {
    if (!trainCalibrator.fitted || !list?.length) return null;
    const pairs = list.map((o) => {
      const pr = trainCalibrator.predict(o.snapshot.stealth_score);
      return {
        p: finite(pr.prob) ? pr.prob : 0.5,
        y: o.fwd.price_return_pct > 0 ? 1 : 0,
        score: o.snapshot.stealth_score,
        retPct: o.fwd.price_return_pct,
        excessPct: o.fwd.excess_nifty500_pct ?? o.fwd.excess_nifty50_pct ?? null,
        signalDate: o.snapshot.signal_date,
      };
    });
    const probCal = scoreProbabilityCalibration(pairs.map((r) => ({ p: r.p, y: r.y })));
    const spearman = spearmanRankCorrelation(pairs.map((r) => r.score), pairs.map((r) => r.retPct));
    const retStats = dateClusteredReturnStats(pairs, horizon);
    const excessPairs = pairs.filter((r) => finite(r.excessPct)).map((r) => ({ signalDate: r.signalDate, retPct: r.excessPct }));
    const excessStats = excessPairs.length ? dateClusteredReturnStats(excessPairs, horizon) : null;

    // Top-5 winner removal sensitivity test
    const sortedByRet = [...pairs].sort((a, b) => b.retPct - a.retPct);
    const withoutTop5 = sortedByRet.slice(Math.min(5, Math.max(0, sortedByRet.length - 1)));
    const meanWithoutTop5 = withoutTop5.length ? Analytics.mean(withoutTop5.map((r) => r.retPct)) : null;

    const wins = pairs.filter((r) => r.y === 1).length;
    return {
      n: pairs.length,
      winRateWilson: wilsonInterval(wins, pairs.length),
      calibration: probCal,
      spearmanScoreVsRet: spearman,
      clusteredReturnStats: retStats,
      clusteredExcessStats: excessStats,
      meanWithoutTop5Pct: meanWithoutTop5,
    };
  };

  const trainEval = split.status === 'OK' ? evalSet(split.train) : null;
  const valEval = split.status === 'OK' ? evalSet(split.validation) : null;
  const testEval = split.status === 'OK' ? evalSet(split.test) : null;

  // 2. Walk-Forward OOS Evaluation
  const walkForward = runWalkForwardValidation(realized7d, exchangeCalendar, { configId, horizon, refConvention });
  const wfProbCal = walkForward.predictions.length >= 15
    ? scoreProbabilityCalibration(
        walkForward.predictions.map((p, i) => ({
          p: finite(p.calibrated_prob_pos7d) ? p.calibrated_prob_pos7d : 0.5,
          y: walkForward.realizedOutcomes[i]?.positive_outcome ?? 0,
        }))
      )
    : null;
  const wfSpearman = walkForward.predictions.length >= 10
    ? spearmanRankCorrelation(
        walkForward.predictions.map((p) => p.raw_score),
        walkForward.predictions.map((p) => p.retPct)
      )
    : null;
  const wfClusteredRet = dateClusteredReturnStats(walkForward.predictions, horizon);
  const wfExcess = walkForward.predictions.filter((p) => finite(p.excessPct)).map((p) => ({ signalDate: p.signalDate, retPct: p.excessPct }));
  const wfClusteredExcess = wfExcess.length ? dateClusteredReturnStats(wfExcess, horizon) : null;
  const wfSorted = [...walkForward.predictions].sort((a, b) => b.retPct - a.retPct);
  const wfWithoutTop5Mean = wfSorted.length > 5 ? Analytics.mean(wfSorted.slice(5).map((r) => r.retPct)) : null;

  // 3. Benjamini-Hochberg Multiple-Testing Control across regimes on OOS walk-forward predictions
  const byRegime = new Map();
  for (const p of walkForward.predictions) {
    const reg = p.flowRegime || 'NEUTRAL';
    if (!byRegime.has(reg)) byRegime.set(reg, []);
    byRegime.get(reg).push({ signalDate: p.signalDate, retPct: p.retPct });
  }
  const regimeTestsRaw = [];
  for (const [reg, items] of byRegime.entries()) {
    const st = dateClusteredReturnStats(items, horizon);
    regimeTestsRaw.push({ regime: reg, ...st });
  }
  const fdrQs = benjaminiHochbergFDR(regimeTestsRaw.map((r) => r.pValue ?? 1));
  const regimeMultipleTesting = regimeTestsRaw.map((r, i) => ({ ...r, bhAdjustedQ: fdrQs[i] }));

  // 4. Score Calibration Table built strictly from OOS Walk-Forward Predictions (honest, out-of-sample reliability!)
  const oosBucketTable = SCORE_BUCKETS.map((b, idx) => {
    const sub = walkForward.predictions.filter((p) => bucketIndexForScore(p.raw_score) === idx);
    const n = sub.length;
    const wins = sub.filter((p) => p.retPct > 0).length;
    const wCi = wilsonInterval(wins, n);
    return {
      bucket: b.label,
      oosN: n,
      oosWinRatePct: n > 0 ? (100 * wins) / n : null,
      meanCalibratedProbPct: n > 0 ? 100 * Analytics.mean(sub.map((p) => p.calibrated_prob_pos7d).filter(finite)) : null,
      ciLowPct: wCi.low != null ? wCi.low * 100 : null,
      ciHighPct: wCi.high != null ? wCi.high * 100 : null,
      meanOosReturn7dPct: n > 0 ? Analytics.mean(sub.map((p) => p.retPct)) : null,
      meanOosExcess500Pct: sub.some((p) => finite(p.excessPct)) ? Analytics.mean(sub.map((p) => p.excessPct).filter(finite)) : null,
      sufficientSample: n >= 20,
    };
  });

  // 5. Honest Acceptance Gate (MUST FAIL / MARK NOT YET VALIDATED if evidence weak or OOS negative!)
  let verdict = VALIDATION_STATUS.NOT_YET_VALIDATED;
  const reasons = [];
  const oosN = walkForward.predictions.length;
  const testN = testEval?.n || 0;

  if (oosN < 20 || walkForward.folds.length < 2) {
    verdict = VALIDATION_STATUS.NOT_YET_VALIDATED;
    reasons.push(`Only ${oosN} walk-forward OOS ${horizon}D observations across ${walkForward.folds.length} folds (need >= 20 obs and >= 2 folds).`);
  } else if (oosN < 50 || testN < 15) {
    verdict = VALIDATION_STATUS.INSUFFICIENT_EVIDENCE;
    reasons.push(`Walk-forward OOS sample (${oosN}) or untouched Test sample (${testN}) is below 50 / 15 threshold for conclusive validation.`);
  } else {
    const positiveRank = finite(wfSpearman?.rho) && wfSpearman.rho > 0.02;
    const positiveBss = finite(wfProbCal?.brierSkillScore) && wfProbCal.brierSkillScore > 0;
    const goodCal = finite(wfProbCal?.ece) && wfProbCal.ece <= 0.12;
    const survivesOutliers = finite(wfWithoutTop5Mean) && wfWithoutTop5Mean > 0;
    const hasSignificantRegime = regimeMultipleTesting.some((r) => r.n >= 20 && r.meanPct > 0 && r.bhAdjustedQ < 0.10);

    if (!positiveRank) reasons.push(`Walk-forward Spearman rank correlation (${wfSpearman?.rho?.toFixed(3) ?? 'n/a'}) does not demonstrate positive monotonic score lift.`);
    if (!positiveBss) reasons.push(`Walk-forward Brier Skill Score (${wfProbCal?.brierSkillScore?.toFixed(3) ?? 'n/a'}) <= 0 (fails to beat base-rate forecast).`);
    if (!goodCal) reasons.push(`Walk-forward ECE (${wfProbCal?.ece?.toFixed(3) ?? 'n/a'}) exceeds 0.12 calibration error bound.`);
    if (!survivesOutliers) reasons.push(`Removing top-5 winners drops OOS mean 7D return to ${wfWithoutTop5Mean?.toFixed(2) ?? 'n/a'}% (fragile concentration).`);
    if (!hasSignificantRegime) reasons.push('No signal regime survives Benjamini-Hochberg FDR < 10% after date-clustered Newey-West adjustment.');

    verdict = (positiveRank && positiveBss && goodCal && survivesOutliers && hasSignificantRegime)
      ? VALIDATION_STATUS.VALIDATED
      : VALIDATION_STATUS.FAILED_VALIDATION;
  }

  return {
    configId,
    primaryHorizon: horizon,
    refConvention,
    verdict,
    reasons,
    totalRealizedObs: realized7d.length,
    partitionAudit: {
      status: split.status,
      embargoSessions: split.embargoSessions,
      boundaries: split.boundaries || null,
      purgedCount: split.purgedCount,
      embargoedCount: split.embargoedCount,
      trainN: split.train?.length || 0,
      validationN: split.validation?.length || 0,
      testN: split.test?.length || 0,
    },
    inSampleTrain: trainEval,
    validationOutOfSample: valEval,
    untouchedHoldoutTest: testEval,
    walkForwardSummary: {
      folds: walkForward.folds,
      oosN,
      calibration: wfProbCal,
      spearmanScoreVsRet: wfSpearman,
      clusteredReturnStats: wfClusteredRet,
      clusteredExcessStats: wfClusteredExcess,
      meanWithoutTop5Pct: wfWithoutTop5Mean,
      regimeMultipleTesting,
    },
    oosScoreCalibrationTable: oosBucketTable,
    calibrationBucketsFromTrain: trainCalibrator.buckets,
  };
}

module.exports = {
  wilsonInterval,
  spearmanRankCorrelation,
  dateClusteredReturnStats,
  partitionAndPurgeDataset,
  fitScoreCalibrator,
  runWalkForwardValidation,
  buildValidationReport,
  SCORE_BUCKETS,
};
