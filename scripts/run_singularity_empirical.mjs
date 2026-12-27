import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Public = require('../worker-src/cloud/public-data.cjs');
const Basis = require('../worker-src/cloud/basis.cjs');
const MarketData = require('../worker-src/lib/market-data.cjs');
const Ind = require('../worker-src/singularity/singularity-indicators.cjs');
const ML = require('../worker-src/singularity/singularity-ml.cjs');
const AI = require('../worker-src/singularity/singularity-ai.cjs');

const symbols = ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'NIFTY'];
const benchHist = await Public.history('NIFTY', '5y');
const benchBars = Basis.adjusted(MarketData.validate(benchHist.bars, {
  symbol: 'NIFTY', frame: 'daily', source: benchHist.source, retrievedAt: Date.now(),
}).bars).bars;

const results = [];
for (const sym of symbols) {
  const hist = sym === 'NIFTY' ? benchHist : await Public.history(sym, '5y');
  const bars = sym === 'NIFTY' ? benchBars : Basis.adjusted(MarketData.validate(hist.bars, {
    symbol: sym, frame: 'daily', source: hist.source, retrievedAt: Date.now(),
  }).bars).bars;

  const ind = Ind.analyzeAdvancedIndicators(bars, sym === 'NIFTY' ? [] : benchBars);
  const ml = ML.runPurgedMLResearch(bars, sym === 'NIFTY' ? [] : benchBars, { horizon: 10 });
  const ai = sym === 'RELIANCE' ? await AI.askResearchAssistant({
    symbol: sym,
    query: 'Summarize current structure, ML OOS validation, and risk.',
    bars,
    benchmarkBars: benchBars,
    horizon: 10,
    capital: 500000,
    maxMonetaryLoss: 10000,
  }) : null;

  results.push({
    symbol: sym,
    barsUsed: bars.length,
    source: hist.source,
    structure: ind.marketStructure?.regime,
    breakout: ind.marketStructure?.breakoutState,
    mtf: ind.multiTimeframe?.alignment,
    amihud21: ind.liquidity?.amihudIlliquidity21,
    vr5: ind.statistical?.vr5?.vr,
    vr5Z: ind.statistical?.vr5?.zStat,
    vr10: ind.statistical?.vr10?.vr,
    hurst126: ind.statistical?.hurst?.hurst,
    beta63: ind.crossSectional?.beta63,
    yzVol21: ind.volatility?.yangZhang21Pct,
    microStatus: ind.microstructure?.status,
    mlLabeledN: ml.labeledObservations,
    climatologyBrier: ml.models?.climatologyBaseline?.brier,
    logiStatus: ml.models?.ridgeLogistic?.status,
    logiBrier: ml.models?.ridgeLogistic?.brier,
    logiBSS: ml.models?.ridgeLogistic?.brierSkillScore,
    logiTakenNetRet: ml.models?.ridgeLogistic?.oosTakenNetReturnPct,
    gbdtStatus: ml.models?.gbdtStumps?.status,
    gbdtBrier: ml.models?.gbdtStumps?.brier,
    gbdtBSS: ml.models?.gbdtStumps?.brierSkillScore,
    gbdtTakenNetRet: ml.models?.gbdtStumps?.oosTakenNetReturnPct,
    linRmse: ml.models?.ridgeLinear?.rmseNetReturnPct,
    actionableSignalAllowed: ml.actionableSignalAllowed,
    driftFeaturesAlert: (ml.featureDiagnostics || []).filter((d) => d.driftStatus !== 'STABLE').map((d) => `${d.feature}:${d.driftPSI.toFixed(3)}`),
    aiProviderUsed: ai?.providerUsed || null,
    aiClaimsCount: ai?.claims?.length || 0,
  });
}

fs.writeFileSync('singularity_empirical_results.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
