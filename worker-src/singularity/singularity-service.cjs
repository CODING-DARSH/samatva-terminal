'use strict';

/**
 * EQUORA PROJECT SINGULARITY — API Service Orchestrator
 * Handles /api/v2/singularity POST requests cleanly and strictly read-only on market data.
 */

const Public = require('../cloud/public-data.cjs');
const Symbols = require('../cloud/symbols.cjs');
const Basis = require('../cloud/basis.cjs');
const { completedHistory, sessionDate } = require('../lib/completed-history.cjs');
const Paper = require('./singularity-paper.cjs');
const AI = require('./singularity-ai.cjs');
const SingularityCore = require('./singularity-core.cjs');

async function runSingularityRequest(body = {}, env = {}) {
  const action = String(body.action || 'analyze').trim();
  const symbol = Symbols.resolve(String(body.symbol || 'RELIANCE').trim());
  const horizon = Math.max(5, Math.min(60, Math.trunc(Number(body.horizon) || 10)));
  const capital = Math.max(1000, Number(body.capital) || 500000);
  const maxMonetaryLoss = Math.max(100, Number(body.maxMonetaryLoss) || 10000);

  if (body.liveMode === true) {
    throw Object.assign(new Error('Live trading execution is strictly forbidden across all SINGULARITY endpoints.'), { status: 403 });
  }

  if (action === 'validate_paper_order') {
    const state = body.state || Paper.createPaperEngineState({ initialCapital: capital });
    if (body.killSwitchAction === 'trigger') {
      Paper.triggerKillSwitch(state, 'Emergency Kill Switch activated by researcher');
      return { status: 'OK', action, state };
    }
    if (body.killSwitchAction === 'reset') {
      Paper.resetKillSwitch(state, 'Researcher resumed simulated ledger');
      return { status: 'OK', action, state };
    }
    const order = Paper.submitSimulatedOrder(state, { ...body.order, nowMs: Date.now() });
    return { status: 'OK', action, order, state };
  }

  const [stockHist, benchHist] = await Promise.all([
    Public.history(symbol, '5y'),
    symbol === 'NIFTY' ? Promise.resolve(null) : Public.history('NIFTY', '5y').catch(() => null),
  ]);

  const now = Date.now();
  const isEdgeRuntime = (typeof caches !== 'undefined' && Boolean(caches?.default)) || (typeof navigator !== 'undefined' && /Cloudflare/i.test(navigator.userAgent || ''));

  if (action === 'ask_ai') {
    const valid = completedHistory(stockHist, symbol, now);
    const fullBars = Basis.adjusted(valid.bars || []).bars;
    const bars = isEdgeRuntime && fullBars.length > 500 ? fullBars.slice(-500) : fullBars;
    const rawBench = benchHist ? Basis.adjusted(completedHistory(benchHist, 'NIFTY', now).bars).bars : [];
    const benchBars = isEdgeRuntime && rawBench.length > 500 ? rawBench.slice(-500) : rawBench;
    const last = valid.bars.at(-1);
    const volumes = valid.bars.slice(-20).map((row) => row.v);
    const advShares = volumes.length === 20 && volumes.every((v) => Number.isFinite(v) && v > 0) ? volumes.reduce((sum, v) => sum + v, 0) / 20 : null;
    const reference = last ? { sessionDate: sessionDate(last.t), timestamp: last.t, rawClose: last.c, researchClose: bars.at(-1)?.c, advShares } : null;
    if (bars.length < 250) {
      return {
        status: 'INSUFFICIENT_HISTORY',
        symbol,
        reason: `Need at least 250 verified daily bars for SINGULARITY ML/indicator calibration (found ${bars.length}).`,
      };
    }
    const query = String(body.query || 'Summarize regime, indicators, ML out-of-sample skill, and risk.');
    const aiRep = await AI.askResearchAssistant({
      symbol, query, bars, benchmarkBars: benchBars, horizon, capital, maxMonetaryLoss, env, reference,
    });
    return { status: aiRep.status, symbol, action, ai: aiRep };
  }

  const singCache = isEdgeRuntime ? (globalThis.__samatvaSingCache || (globalThis.__samatvaSingCache = new Map())) : null;
  const lastBarT = stockHist?.bars?.at(-1)?.t || 0;
  const singKey = isEdgeRuntime ? `${symbol}|${horizon}|${capital}|${maxMonetaryLoss}|${lastBarT}` : null;
  const singHit = singKey ? singCache.get(singKey) : null;
  const cachedSlice = (singHit && Date.now() - singHit.at < 300000) ? singHit : null;

  const core = SingularityCore.computeSingularityCore({
    stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss, fastEdge: isEdgeRuntime, now, cached: cachedSlice,
  });
  if (core.status !== 'OK') return core;

  if (singKey && !cachedSlice) {
    if (singCache.size >= 40) {
      const oldest = singCache.keys().next().value;
      if (oldest !== undefined) singCache.delete(oldest);
    }
    singCache.set(singKey, { at: Date.now(), indicators: core.indicators, mlResearch: core.mlResearch, optSurface: core.optSurface });
  }

  const aiDefault = await AI.askResearchAssistant({
    symbol,
    query: 'Analyze current regime, statistical edge, ML out-of-sample status, and risk.',
    bars: core.bars,
    benchmarkBars: core.benchBars,
    horizon,
    capital,
    maxMonetaryLoss,
    env,
    reference: core.reference,
    precomputed: { indicators: core.indicators, oracle: core.optSurface, mlResearch: core.mlResearch, paperReplay: core.paperReplay },
  });

  return SingularityCore.finalizeSingularityResponse({ core, stockHist, symbol, horizon, aiResult: aiDefault });
}

module.exports = {
  runSingularityRequest,
};
