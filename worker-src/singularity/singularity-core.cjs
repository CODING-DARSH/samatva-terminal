'use strict';

/**
 * EQUORA PROJECT SINGULARITY — Pure Quantitative Core (Shared by Edge Worker & Client Web Worker)
 */

const Basis = require('../cloud/basis.cjs');
const MarketData = require('../lib/market-data.cjs');
const { completedHistory, sessionDate } = require('../lib/completed-history.cjs');
const Opt = require('../oracle/oracle-optimizer.cjs');
const Ind = require('./singularity-indicators.cjs');
const ML = require('./singularity-ml.cjs');
const Paper = require('./singularity-paper.cjs');
const AI = require('./singularity-ai.cjs');

function computeSingularityCore({ stockHist, benchHist = null, symbol, horizon = 10, capital = 500000, maxMonetaryLoss = 10000, fastEdge = false, now = Date.now(), cached = null }) {
  const valid = completedHistory(stockHist, symbol, now);
  const fullBars = Basis.adjusted(valid.bars || []).bars;
  const bars = fastEdge && fullBars.length > 500 ? fullBars.slice(-500) : fullBars;
  const rawBench = benchHist?.bars?.length ? Basis.adjusted(completedHistory(benchHist, 'NIFTY', now).bars).bars : [];
  const benchBars = fastEdge && rawBench.length > 500 ? rawBench.slice(-500) : rawBench;
  const last = valid.bars.at(-1);
  const volumes = valid.bars.slice(-20).map((row) => row.v);
  const advShares = volumes.length === 20 && volumes.every((v) => Number.isFinite(v) && v > 0) ? volumes.reduce((sum, v) => sum + v, 0) / 20 : null;
  const reference = last ? { sessionDate: sessionDate(last.t), timestamp: last.t, rawClose: last.c, researchClose: bars.at(-1).c, advShares } : null;

  if (bars.length < 250) {
    return {
      status: 'INSUFFICIENT_HISTORY',
      symbol,
      reason: `Need at least 250 verified daily bars for SINGULARITY ML/indicator calibration (found ${bars.length}).`,
    };
  }

  let indicators, mlResearch, optSurface;
  if (cached) {
    ({ indicators, mlResearch, optSurface } = cached);
  } else {
    indicators = Ind.analyzeAdvancedIndicators(bars, benchBars);
    mlResearch = ML.runPurgedMLResearch(bars, benchBars, { horizon, fastEdge });
    optSurface = Opt.optimizeTradeSetups(bars, benchBars, {
      capital, maxMonetaryLoss, maxPctLoss: 2.0, horizon,
      mcPaths: fastEdge ? 90 : 400,
      outerBootstrapReplicates: 0,
      skipBenchmarkMc: true,
      fastMode: fastEdge,
    });
  }

  const surface3D = optSurface?.heatmap?.cells?.length ? {
    status: 'OK',
    xLabel: 'Stop Loss (%)',
    yLabel: 'Target Gain (%)',
    zLabel: 'Net EV (%)',
    entryPrice: optSurface.heatmap.entry,
    points: optSurface.heatmap.cells.map((c) => ({
      stopPct: c.stopPct,
      targetPct: c.targetPct,
      netEvPct: c.netEvPct,
      pTargetFirst: c.pTargetFirst,
      netRiskReward: c.netRiskReward,
    })),
  } : { status: 'UNAVAILABLE', reason: 'Optimization grid produced no admissible points.' };

  const paperReplay = Paper.simulatePaperTrajectory(bars, {
    entryIndex: Math.max(210, bars.length - horizon - 2),
    horizon,
    capital,
    maxMonetaryLoss,
    symbol,
  });

  return {
    status: 'OK',
    bars,
    benchBars,
    reference,
    indicators,
    mlResearch,
    optSurface,
    surface3D,
    paperReplay,
    exchange: MarketData.exchangeFor ? MarketData.exchangeFor(symbol) : 'NSE',
  };
}

function finalizeSingularityResponse({ core, stockHist, symbol, horizon, aiResult }) {
  return {
    status: 'OK',
    symbol,
    horizon,
    provenance: {
      symbol,
      exchange: core.exchange,
      provider: stockHist?.source || 'Yahoo Finance / Public Research',
      dataClassification: 'DELAYED_EOD_PUBLIC_RESEARCH',
      barsCount: core.bars.length,
      returnBasis: core.indicators.returnBasis,
      reference: core.reference,
      retrievedAt: stockHist?.fetchedAt || null,
    },
    indicators: core.indicators,
    mlResearch: core.mlResearch,
    surface3D: core.surface3D,
    paperReplay: core.paperReplay,
    ai: {
      providerUsed: aiResult.providerUsed,
      providerStatus: aiResult.providerStatus,
      providerBlocker: aiResult.providerBlocker,
      providerArchitectureMatrix: aiResult.providerArchitectureMatrix,
      claims: aiResult.claims,
      llmNarrative: aiResult.llmNarrative || null,
    },
  };
}

function runSingularityLocalFromHistories({ stockHist, benchHist = null, symbol, horizon = 10, capital = 500000, maxMonetaryLoss = 10000, query = 'Analyze current regime, statistical edge, ML out-of-sample status, and risk.' }) {
  const core = computeSingularityCore({ stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss, fastEdge: false });
  if (core.status !== 'OK') return core;
  const aiResult = AI.buildEpistemicReport({
    symbol, query, bars: core.bars, benchmarkBars: core.benchBars, horizon, capital, maxMonetaryLoss, reference: core.reference,
    precomputed: { indicators: core.indicators, oracle: core.optSurface, mlResearch: core.mlResearch, paperReplay: core.paperReplay },
  });
  return finalizeSingularityResponse({ core, stockHist, symbol, horizon, aiResult });
}

module.exports = {
  computeSingularityCore,
  finalizeSingularityResponse,
  runSingularityLocalFromHistories,
};
