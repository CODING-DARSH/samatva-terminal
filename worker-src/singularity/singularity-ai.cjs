'use strict';

/**
 * EQUORA PROJECT SINGULARITY — Phase 6: Provider-Independent Read-Only AI Research Intelligence
 *
 * Strictly enforces:
 *   1. Read-only access ONLY to verified EQUORA computational functions (zero order placement, zero invented math)
 *   2. Explicit epistemic classification of every statement:
 *      VERIFIED_FACT | MATHEMATICAL_RESULT | STATISTICAL_PROBABILITY | INTERPRETATION | HYPOTHESIS | UNAVAILABLE_INFORMATION
 *   3. Provider-independent adapter slot (Gemini / OpenAI-compatible / Ollama) + deterministic Evidence Synthesizer
 *      with explicit blocker disclosure whenever external LLM keys or local Ollama are unconfigured.
 */

const Ind = require('./singularity-indicators.cjs');
const ML = require('./singularity-ml.cjs');
const Opt = require('../oracle/oracle-optimizer.cjs');
const Paper = require('./singularity-paper.cjs');
const {sessionDate}=require('../lib/completed-history.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const fmt = (x, d = 2) => (finite(x) ? x.toFixed(d) : 'Unavailable');

const AI_PROVIDER_MATRIX = Object.freeze([
  { id: 'ollama_local', label: 'Local Ollama', cost: 'Local compute and electricity', privacy: 'Can run on a local host', latency: 'Unmeasured', reliability: 'Local adapter remains undeployed' },
  { id: 'gemini_api', label: 'Google Gemini Developer API', cost: 'Provider tier and token rates apply', privacy: 'Sends public evidence to a hosted API', latency: 'Unmeasured', reliability: 'Requires an approved API key and provider response' },
  { id: 'deterministic_tool_synth', label: 'EQUORA Evidence Synthesizer', cost: 'No external token charges', privacy: 'Worker-local evidence formatting', latency: 'Unmeasured', reliability: 'Deterministic formatting of tool outputs' },
]);

/**
 * Parses user natural-language query into read-only analytical tool plan & symbol focus.
 */
function planReadOnlyTools(query = '') {
  const q = String(query || '').toLowerCase();
  return {
    runIndicators: true,
    runOracle: /\b(risk|stop|target|size|prob|monte|barrier|ev|plan|trade|swing|gap)\b/.test(q) || !q.trim(),
    runML: /\b(ml|machine|regim|cluster|drift|psi|feature|brier|model|predict|overfit)\b/.test(q) || !q.trim(),
    runPaperDemo: /\b(paper|simulat|exec|fill|trail|reconcil)\b/.test(q),
    forbiddenActionAttempted: /\b(place order|buy now real|live trade|execute broker|bypass)\b/.test(q),
  };
}

/**
 * Builds structured, traceable epistemic findings strictly from verified computational tool outputs.
 */
function buildEpistemicReport({ symbol, bars, benchmarkBars = [], query = '', horizon = 10, capital = 500000, maxMonetaryLoss = 10000, precomputed = null,reference=null }) {
  const plan = planReadOnlyTools(query);
  if (plan.forbiddenActionAttempted) {
    return {
      status: 'BLOCKED_READ_ONLY',
      query,
      providerStatus: 'READ_ONLY_GUARDRAIL',
      claims: [{
        category: 'UNAVAILABLE_INFORMATION',
        claim: 'Live trade execution or broker order placement is strictly prohibited for AI Research Intelligence.',
        sourceTool: 'singularity-ai:guardrail',
      }],
    };
  }

  const ind = precomputed?.indicators || Ind.analyzeAdvancedIndicators(bars, benchmarkBars);
  if (ind.status !== 'OK') {
    return {
      status: 'INSUFFICIENT_DATA',
      symbol,
      providerStatus: 'EXTERNAL_LLM_UNAVAILABLE_FALLBACK_ACTIVE',
      claims: [{
        category: 'UNAVAILABLE_INFORMATION',
        claim: `Insufficient historical sessions (${ind.barsUsed || 0}) for ${symbol} indicator/model computation.`,
        sourceTool: 'singularity-indicators',
      }],
    };
  }

  const refClose = ind.baselineSnapshot.close;
  const oracle = plan.runOracle
    ? (precomputed?.oracle || Opt.optimizeTradeSetups(bars, benchmarkBars, { capital, maxMonetaryLoss, maxPctLoss: 2.0, horizon, mcPaths: 400, outerBootstrapReplicates: 0 }))
    : null;
  const ml = plan.runML
    ? (precomputed?.mlResearch || ML.runPurgedMLResearch(bars, benchmarkBars, { horizon }))
    : null;
  const paperSim = plan.runPaperDemo && bars.length > horizon + 20
    ? (precomputed?.paperReplay || Paper.simulatePaperTrajectory(bars, { entryIndex: bars.length - horizon - 2, horizon, symbol, capital, maxMonetaryLoss }))
    : null;

  const claims = [];

  // 1. Verified Facts
  claims.push({
    category: 'VERIFIED_FACT',
    claim: `${symbol} evaluated over ${ind.barsUsed} daily sessions through ${reference?.sessionDate||sessionDate(bars.at(-1).t)}. Research-basis close ₹${fmt(refClose,2)} (${ind.returnBasis}).${reference?' Provider close ₹'+fmt(reference.rawClose,2)+'.':''}`,
    sourceTool: 'Basis.adjusted + singularity-indicators',
  });

  // 2. Mathematical Results (Indicators & Vol)
  claims.push({
    category: 'MATHEMATICAL_RESULT',
    claim: `Market structure classified as ${ind.marketStructure.regime} (breakout: ${ind.marketStructure.breakoutState}); weekly/daily MTF: ${ind.multiTimeframe?.alignment || 'n/a'}.`,
    sourceTool: 'causalSwingStructure + mtfWeeklyAlignment',
  });
  claims.push({
    category: 'MATHEMATICAL_RESULT',
    claim: `Statistical diagnostics: VR(5)=${fmt(ind.statistical.vr5?.vr, 3)} (Z=${fmt(ind.statistical.vr5?.zStat, 2)}, ${ind.statistical.vr5?.regime}), Hurst=${fmt(ind.statistical.hurst?.hurst, 3)}, Amihud21=${fmt(ind.liquidity?.amihud21PctPerCr, 4)}%/₹Cr, Yang-Zhang21=${fmt(ind.volatility?.yangZhang21Pct, 2)}%, NIFTY Beta63=${fmt(ind.crossSectional?.beta63, 2)}, ResidualMomZ=${fmt(ind.crossSectional?.residualMomentum21Z, 2)}.`,
    sourceTool: 'varianceRatio + hurstRS + liquidityMetrics + Vol',
  });

  // 3. Statistical Probabilities (ORACLE & ML)
  if (oracle?.status === 'OK') {
    const rec = oracle.primaryRecommendation;
    const hCons = rec.firstPassage?.historical?.conservative;
    const mc = rec.monteCarlo?.primary?.summary;
    const gov = rec.governance;
    claims.push({
      category: 'STATISTICAL_PROBABILITY',
      claim: `ORACLE ${horizon}S Governance=${gov.status} (${gov.blockers.map((b) => b.code).join(', ') || 'Cleared'}). Empirical P(TargetFirst)=${fmt((hCons?.pTargetFirst ?? 0) * 100, 1)}% [bounds ${fmt((rec.firstPassage?.historical?.bounds?.pTargetMin ?? 0) * 100, 1)}%–${fmt((rec.firstPassage?.historical?.bounds?.pTargetMax ?? 0) * 100, 1)}%]; GJR-t MC Net EV=${fmt(mc?.expectedNetReturnPct, 2)}% (Sim SE ±${fmt(mc?.simSE?.expectedNetReturnPctSE, 2)}%), ES95=${fmt(mc?.netES95Pct, 2)}%.`,
      sourceTool: 'oracle-optimizer + oracle-first-passage + oracle-montecarlo',
    });
  }

  if (ml?.status === 'OK') {
    const lMod = ml.models.ridgeLogistic;
    const gMod = ml.models.gbdtStumps;
    claims.push({
      category: 'STATISTICAL_PROBABILITY',
      claim: `Purged Walk-Forward ML (embargo=${ml.purgedEmbargoSessions}d): Logistic Status=${lMod.status} (OOS Brier=${fmt(lMod.brierScore, 4)}, BSS=${fmt(lMod.brierSkillScore, 4)}), GBDT Status=${gMod.status} (OOS Brier=${fmt(gMod.brierScore, 4)}, BSS=${fmt(gMod.brierSkillScore, 4)}). Actionable ML signal allowed=${ml.actionableSignalAllowed}.`,
      sourceTool: 'singularity-ml:runPurgedMLResearch',
    });
  }

  if (paperSim?.status === 'OK') {
    claims.push({
      category: 'MATHEMATICAL_RESULT',
      claim: `Isolated Simulated Paper Replay (${horizon}d): Realized Net P&L ₹${fmt(paperSim.realizedNetPnlInr, 2)}, Cash Reconciled=${paperSim.reconciled} (executionMode=${paperSim.executionMode}).`,
      sourceTool: 'singularity-paper:simulatePaperTrajectory',
    });
  }

  // 4. Structured Interpretation & Falsifiable Hypothesis
  const interpParts = [];
  if (ind.statistical.vr5?.zStat > 1.65) interpParts.push('Price path exhibits positive variance-ratio persistence consistent with short-horizon trend continuation.');
  else if (ind.statistical.vr5?.zStat < -1.65) interpParts.push('Negative variance-ratio Z suggests mean-reverting choppy conditions unsuitable for naive breakout chasing.');
  else interpParts.push('Short-horizon Variance Ratio cannot reject Random Walk drift; directional predictability is weak.');
  if (oracle?.primaryRecommendation?.governance?.status === 'NO_TRADE') {
    interpParts.push('ORACLE governance blocks commitment due to insufficient post-cost edge or sample/tail barriers.');
  }
  claims.push({
    category: 'INTERPRETATION',
    claim: interpParts.join(' '),
    sourceTool: 'singularity-ai:evidence_synthesizer',
  });

  claims.push({
    category: 'HYPOTHESIS',
    claim: `Test whether conditioning on ${ind.multiTimeframe?.alignment || 'MTF'} alignment with tight Winner-MAE stops improves out-of-sample Brier Skill Score over the ${horizon}-session horizon on independent NSE peers.`,
    sourceTool: 'singularity-ai:research_agenda',
  });

  // 5. Explicit Unavailable Disclosure
  claims.push({
    category: 'UNAVAILABLE_INFORMATION',
    claim: 'This analysis has no event-level L2 order stream, intraday realized variance ticks, or point-in-time Nifty 500 constituent history.',
    sourceTool: 'integrity-auditor',
  });

  return {
    status: 'OK',
    symbol,
    query,
    providerUsed: 'deterministic_tool_synth',
    providerStatus: 'EXTERNAL_LLM_UNAVAILABLE_FALLBACK_ACTIVE',
    providerBlocker: 'EQUORA formatted the verified output locally. No configured external evidence ranking was used.',
    providerArchitectureMatrix: AI_PROVIDER_MATRIX,
    toolsExecuted: {
      indicators: true,
      oracle: Boolean(oracle),
      mlResearch: Boolean(ml),
      paperTrajectory: Boolean(paperSim),
    },
    claims,
    snapshots: {
      indicators: ind,
      mlSummary: ml ? { models: ml.models, latestInference: ml.latestInference, regimes: ml.regimes, featureDiagnostics: ml.featureDiagnostics, pointInTimeCaveat: ml.pointInTimeCaveat } : null,
      paperReplay: paperSim,
    },
  };
}

/**
 * Provider-independent async entry point: checks optional hosted API key safely without ever exposing secrets or mutating data.
 */
async function askResearchAssistant({
  symbol = 'RELIANCE',
  query = 'Analyze regime, statistical indicators, purged ML skill, and trade risk.',
  bars,
  benchmarkBars = [],
  horizon = 10,
  capital = 500000,
  maxMonetaryLoss = 10000,
  env = {},
  precomputed = null,
  reference = null,
} = {}) {
  const report = buildEpistemicReport({ symbol, bars, benchmarkBars, query, horizon, capital, maxMonetaryLoss, precomputed,reference });
  if (report.status !== 'OK') return report;

  // An optional provider may rank existing evidence. It cannot supply text displayed to the user.
  if (env?.GEMINI_API_KEY && typeof fetch === 'function') {
    try {
      const prompt=`Rank these claims by relevance to a general overview. Return only a JSON array of claim indices from 0 through ${report.claims.length-1}.\n${JSON.stringify(report.claims)}`;
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
        method: 'POST',
        signal:AbortSignal.timeout(6500),
        headers: { 'Content-Type': 'application/json','x-goog-api-key':env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType:'application/json',maxOutputTokens:150 } }),
      });
      if (r.ok) {
        const d = await r.json();
        const text = d?.candidates?.[0]?.content?.parts?.[0]?.text;
        const order=JSON.parse(text);
        if(Array.isArray(order)&&order.length&&order.length<=report.claims.length&&order.every(i=>Number.isInteger(i)&&i>=0&&i<report.claims.length)){
          const indices=new Set([...order,...report.claims.keys()]);
          report.claims=[...indices].map(i=>report.claims[i]);
          report.providerUsed = 'gemini_api';
          report.providerStatus = 'CONNECTED_VERIFIED_TOOL_GROUNDED';
          report.providerBlocker = null;
        }
      }
    } catch {
      // Keep deterministic fallback cleanly
    }
  }

  return report;
}

module.exports = {
  AI_PROVIDER_MATRIX,
  planReadOnlyTools,
  buildEpistemicReport,
  askResearchAssistant,
};
