'use strict';

/**
 * SAMATVA FOUNDATION — Phase 2: Immutable Causal Signal Capture Engine
 *
 * Computes institutional flow & delivery metrics using STRICTLY causal information <= signal_date.
 * Zero forward information can ever enter signal features, regime labels, or scores.
 * Produces immutable snapshots ready for INSERT OR IGNORE persistence into SAMATVA_DB.
 */

const { DEFAULT_MODEL_VERSION } = require('./constants.cjs');
const { resolveBenchmarkAssignment } = require('./etf-classifier.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Pure-JS deterministic 128-bit FNV-1a hex digest (runs in Node, Cloudflare Worker, & Browser Worker).
 */
function deterministicId(input) {
  const s = String(input || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function classifyFlowRegime({ change, relativeTurnover, deliveryPct, deliveryDelta }) {
  if (!finite(relativeTurnover) || !finite(deliveryPct)) return 'NEUTRAL';
  if (change >= 1.5 && relativeTurnover >= 1.5 && deliveryPct >= 45 && (deliveryDelta == null || deliveryDelta >= 0)) {
    return 'CONVICTION_BREAKOUT';
  }
  if (change >= -1 && change <= 2.5 && relativeTurnover >= 1.4 && deliveryPct >= 50 && finite(deliveryDelta) && deliveryDelta >= 5) {
    return 'STEALTH_ACCUMULATION';
  }
  if (change >= 2 && relativeTurnover >= 1.8 && (deliveryPct < 25 || (finite(deliveryDelta) && deliveryDelta <= -6))) {
    return 'SPECULATIVE_CHURN';
  }
  if (change <= -1.5 && relativeTurnover >= 1.5 && deliveryPct >= 45) {
    return 'DISTRIBUTION_WARNING';
  }
  return 'NEUTRAL';
}

function classifySignalClass({ flowRegime, accumulationStreak, distributionStreak }) {
  if (flowRegime === 'CONVICTION_BREAKOUT') return 'CONVICTION_BREAKOUT';
  if (flowRegime === 'STEALTH_ACCUMULATION') return 'STEALTH_ACCUMULATION';
  if (accumulationStreak >= 2) return 'MULTI_DAY_ACCUM_STREAK';
  if (flowRegime === 'SPECULATIVE_CHURN') return 'SPECULATIVE_CHURN';
  if (flowRegime === 'DISTRIBUTION_WARNING' || distributionStreak >= 2) return 'DISTRIBUTION_WARNING';
  return 'NEUTRAL';
}

const DEFAULT_SIGNAL_PARAMS = Object.freeze({
  modelVersion: DEFAULT_MODEL_VERSION,
  baselineWindow: 20,
  minBaselineSessions: 7,
  minTurnoverLakh: 200, // >= Rs 2 Cr traded value for research signal capture filter (overridable)
});

function computeConfigHash(params = DEFAULT_SIGNAL_PARAMS) {
  const normalized = JSON.stringify({
    modelVersion: params.modelVersion || DEFAULT_MODEL_VERSION,
    baselineWindow: params.baselineWindow ?? 20,
    minBaselineSessions: params.minBaselineSessions ?? 7,
    minTurnoverLakh: params.minTurnoverLakh ?? 200,
  });
  return 'cfg_' + deterministicId(normalized);
}

/**
 * Generates immutable causal signal snapshots for `signalDate` given strictly chronological packets.
 *
 * @param {string} signalDate YYYY-MM-DD (NSE trading close date)
 * @param {Array<{date:string, rows:Map<string, object>}>} causalPacketsOrderedDesc
 *   Array `[todayPacket, tMinus1Packet, ..., tMinusKPacket]`. Caller/assert guarantees NO packet > signalDate.
 * @param {object} [opts]
 * @param {Map<string, number>} [opts.benchmarkClosesBySymbol] Map of benchmark index name -> closing level on `signalDate`
 * @param {string} [opts.captureMode='ARCHIVED_BHAVCOPY_CAUSAL'] 'LIVE_EOD_CAPTURE' | 'ARCHIVED_BHAVCOPY_CAUSAL'
 * @param {object} [opts.params]
 * @param {boolean} [opts.includeNeutral=false] Whether to include NEUTRAL rows (or capture qualifying signals + top universe)
 * @param {number} [opts.createdAt] Timestamp override for deterministic testing
 */
function captureCausalSignalsForDate(signalDate, causalPacketsOrderedDesc, opts = {}) {
  if (!Array.isArray(causalPacketsOrderedDesc) || !causalPacketsOrderedDesc.length) return [];

  // Strict anti-lookahead guard: refuse or strip any packet strictly after `signalDate`!
  const packets = causalPacketsOrderedDesc
    .filter((p) => p && p.date && p.date <= signalDate)
    .sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : 0));

  const todayPacket = packets.find((p) => p.date === signalDate);
  if (!todayPacket) return [];

  const params = { ...DEFAULT_SIGNAL_PARAMS, ...(opts.params || {}) };
  const windowPackets = packets.slice(0, params.baselineWindow + 1);
  const hLen = windowPackets.length;
  const configHash = computeConfigHash(params);
  const signalTs = Date.parse(`${signalDate}T10:00:00.000Z`); // 15:30 IST NSE closing timestamp
  const createdAt = finite(opts.createdAt) ? opts.createdAt : Date.now();
  const benchCloses = opts.benchmarkClosesBySymbol instanceof Map ? opts.benchmarkClosesBySymbol : new Map();
  const captureMode = opts.captureMode || 'ARCHIVED_BHAVCOPY_CAUSAL';
  const includeNeutral = !!opts.includeNeutral;

  const todayRows = todayPacket.rows instanceof Map ? todayPacket.rows : new Map(Object.entries(todayPacket.rows || {}));
  const snapshots = [];

  for (const [symbol, today] of todayRows.entries()) {
    if (!today || !(finite(today.close) && today.close > 0)) continue;
    const turnover = finite(today.turnoverLakh) ? today.turnoverLakh : today.turnover;
    if (!(finite(turnover) && turnover >= params.minTurnoverLakh)) continue;

    const vol = today.volume;
    const delivQty = today.deliveryQty;
    const todayDPct = finite(delivQty) && delivQty >= 0 && finite(vol) && vol > 0 && delivQty <= vol
      ? (100 * delivQty) / vol
      : (finite(today.deliveryPct) ? today.deliveryPct : null);

    let turnSum = 0, turnCnt = 0;
    let delivSum = 0, delivSqSum = 0, delivCnt = 0;
    let qtySum = 0, qtyCnt = 0;

    for (let i = 1; i < hLen; i++) {
      const m = windowPackets[i].rows;
      const r = m instanceof Map ? m.get(symbol) : m?.[symbol];
      if (!r) continue;
      const rTurn = finite(r.turnoverLakh) ? r.turnoverLakh : r.turnover;
      if (finite(rTurn) && rTurn >= 0) {
        turnSum += rTurn;
        turnCnt++;
      }
      if (finite(r.deliveryQty) && r.deliveryQty >= 0) {
        qtySum += r.deliveryQty;
        qtyCnt++;
        if (finite(r.volume) && r.volume > 0 && r.deliveryQty <= r.volume) {
          const dp = (100 * r.deliveryQty) / r.volume;
          delivSum += dp;
          delivSqSum += dp * dp;
          delivCnt++;
        }
      } else if (finite(r.deliveryPct)) {
        delivSum += r.deliveryPct;
        delivSqSum += r.deliveryPct * r.deliveryPct;
        delivCnt++;
      }
    }

    const meanTurn = turnCnt ? turnSum / turnCnt : null;
    const relTurnover = turnCnt >= params.minBaselineSessions && meanTurn > 0 ? turnover / meanTurn : null;
    const meanDeliv = delivCnt ? delivSum / delivCnt : null;
    const delivRatioOk = todayDPct !== null && delivCnt >= params.minBaselineSessions && meanDeliv > 0;
    const deliveryDelta = delivRatioOk ? todayDPct - meanDeliv : null;
    const meanQty = qtyCnt ? qtySum / qtyCnt : null;

    let deliveryZScore = null;
    if (delivCnt >= params.minBaselineSessions && todayDPct !== null && delivCnt > 1) {
      const variance = Math.max(0, (delivSqSum - delivCnt * meanDeliv * meanDeliv) / (delivCnt - 1));
      const sd = Math.sqrt(variance);
      if (sd > 1.0) deliveryZScore = (todayDPct - meanDeliv) / sd;
    }

    let totalDeliveredLakh = 0, signedDeliveredLakh = 0;
    let accumulationStreak = 0, distributionStreak = 0, accOpen = true, distOpen = true;

    for (let i = 0; i < hLen; i++) {
      const m = windowPackets[i].rows;
      const r = m instanceof Map ? m.get(symbol) : m?.[symbol];
      if (!r) {
        accOpen = false;
        distOpen = false;
        continue;
      }
      const rTurn = finite(r.turnoverLakh) ? r.turnoverLakh : r.turnover;
      const rChg = finite(r.change) ? r.change : (finite(r.prevClose) && r.prevClose > 0 ? ((r.close / r.prevClose) - 1) * 100 : 0);
      const dPct = finite(r.deliveryQty) && r.deliveryQty >= 0 && finite(r.volume) && r.volume > 0 && r.deliveryQty <= r.volume
        ? (100 * r.deliveryQty) / r.volume
        : (finite(r.deliveryPct) ? r.deliveryPct : null);

      if (finite(rTurn) && rTurn >= 0 && dPct !== null) {
        const dl = rTurn * (dPct / 100);
        totalDeliveredLakh += dl;
        signedDeliveredLakh += rChg > 0 ? dl : rChg < 0 ? -dl : 0;
      }

      if (accOpen || distOpen) {
        const qtyHigh = meanQty > 0 && finite(r.deliveryQty) && r.deliveryQty >= 1.15 * meanQty;
        const pctHigh = meanDeliv > 0 && dPct !== null && dPct >= Math.max(45, meanDeliv + 4);
        const elevated = qtyHigh || pctHigh;
        if (accOpen && elevated && rChg >= -0.75) accumulationStreak++;
        else accOpen = false;
        if (distOpen && elevated && rChg <= -0.75) distributionStreak++;
        else distOpen = false;
      }
    }

    const netDeliveryBiasPct = totalDeliveredLakh > 0 ? (100 * signedDeliveredLakh) / totalDeliveredLakh : null;
    const todayChange = finite(today.change)
      ? today.change
      : (finite(today.prevClose) && today.prevClose > 0 ? ((today.close / today.prevClose) - 1) * 100 : 0);

    const flowRegime = classifyFlowRegime({
      change: todayChange,
      relativeTurnover: relTurnover,
      deliveryPct: todayDPct,
      deliveryDelta,
    });
    const signalClass = classifySignalClass({ flowRegime, accumulationStreak, distributionStreak });

    if (!includeNeutral && signalClass === 'NEUTRAL') continue;

    const deliveredValueLakh = todayDPct !== null ? turnover * (todayDPct / 100) : null;
    const stealthScore = Math.max(-100, Math.min(100, Math.round(
      (deliveryDelta ?? 0) * 1.5 +
      (deliveryZScore ?? 0) * 10 +
      accumulationStreak * 11 -
      distributionStreak * 12 +
      ((netDeliveryBiasPct ?? 0) * 0.22) +
      ((relTurnover ?? 1) - 1) * 8
    )));

    const clsAssign = resolveBenchmarkAssignment(symbol, opts.classificationOverride?.get(symbol) || {});
    const benchClose = benchCloses.get(clsAssign.benchmarkSymbol) ?? benchCloses.get('NIFTY 500') ?? benchCloses.get('NIFTY 50') ?? null;
    const snapshotId = `sig_${deterministicId(`${signalDate}|${symbol}|${params.modelVersion}`)}`;

    snapshots.push({
      snapshot_id: snapshotId,
      symbol,
      instrument_type: clsAssign.instrumentType,
      signal_date: signalDate,
      signal_ts: signalTs,
      signal_class: signalClass,
      flow_regime: flowRegime,
      stealth_score: stealthScore,
      accumulation_streak: accumulationStreak,
      distribution_streak: distributionStreak,
      delivery_pct: todayDPct,
      delivery_zscore: deliveryZScore,
      signed_delivery_bias_pct: netDeliveryBiasPct,
      relative_turnover: relTurnover,
      delivery_delta: deliveryDelta,
      traded_value_lakh: turnover,
      delivered_value_lakh: deliveredValueLakh,
      close_price: today.close,
      adj_close_price: finite(today.adjClose) ? today.adjClose : null,
      benchmark_symbol: clsAssign.benchmarkSymbol,
      benchmark_close: finite(benchClose) ? benchClose : null,
      sector: clsAssign.sector,
      classification_provenance: clsAssign.classificationProvenance,
      capture_mode: captureMode,
      model_version: params.modelVersion,
      config_hash: configHash,
      baseline_sessions: Math.min(turnCnt, delivCnt),
      created_at: createdAt,
    });
  }

  return snapshots.sort((a, b) => (b.stealth_score ?? 0) - (a.stealth_score ?? 0));
}

module.exports = {
  deterministicId,
  classifyFlowRegime,
  classifySignalClass,
  computeConfigHash,
  captureCausalSignalsForDate,
  DEFAULT_SIGNAL_PARAMS,
};
