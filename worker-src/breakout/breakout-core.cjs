'use strict';

/**
 * EQUORA — Pure Quantitative Breakout & Pullback Signal Core (Shared by Edge Worker & Client Web Worker)
 */

const Basis = require('../cloud/basis.cjs');
const Analytics = require('../cloud/analytics.cjs');
const MarketData = require('../lib/market-data.cjs');
const { completedHistory, sessionDate } = require('../lib/completed-history.cjs');
const Cost = require('../oracle/oracle-cost.cjs');
const FirstPassage = require('../oracle/oracle-first-passage.cjs');
const Vol = require('../oracle/oracle-volatility.cjs');
const Ind = require('../singularity/singularity-indicators.cjs');
const BMath = require('./breakout-math.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const _benchMacroCache = new Map();

function buildSignalAndLevelsAt({
  feat,
  bars,
  yz21,
  yz5,
  hmm,
  sr,
  rvolArr,
  hawkes,
  macroByDate,
  benchCloseByDate,
  idx,
  horizon = 15,
  slippageBps = 5,
  costConfig = {},
}) {
  const f = feat[idx];
  const b = bars[idx];
  const prev = bars[idx - 1];
  const dStr = sessionDate(b.t);
  const atr = f.atr;
  if (!(f.c > 0 && finite(atr) && atr > 0 && f.ema50 > 0)) return null;
  const hasEma200 = finite(f.ema200) && f.ema200 > 0;
  const isYoungListing = !hasEma200 || bars.length < 220;

  const ema20Arr = feat._ema20Arr;
  const vcp = BMath.parametricVcpAt(bars, idx);
  const ou = BMath.ouKalmanAt(bars, idx, ema20Arr, 63);
  const micro = BMath.volumeAndFipSnapshotAt(bars, idx, rvolArr, hawkes);
  const conf = BMath.conformalExcursionBounds(bars, idx, horizon, 220);
  if (!vcp || !micro) return null;

  const rets = [];
  const startRet = Math.max(1, idx - 127);
  for (let j = startRet; j <= idx; j++) {
    if (bars[j].c > 0 && bars[j - 1].c > 0) rets.push(Math.log(bars[j].c / bars[j - 1].c));
  }
  const vr5 = rets.length >= 60 ? Ind.varianceRatio(rets, 5) : null;
  const hurst = rets.length >= 64 ? Ind.hurstExponentRS(rets) : null;

  const macro = macroByDate?.get(dStr) || null;
  const macroHealthy = macro ? (macro.aboveEma200 !== false && (macro.aboveEma50 ? macro.pStress < 0.72 : (macro.ret21Pct > -2.5 && macro.pStress < 0.62))) : true;
  const macroCaution = macro ? (!macro.aboveEma50 || macro.aboveEma200 === false || macro.ret21Pct <= -1.0 || macro.pStress >= 0.48) : false;
  const macroStress = macro ? macro.pStress : null;

  const bToday = benchCloseByDate?.get(dStr);
  const b21 = idx >= 21 ? benchCloseByDate?.get(sessionDate(bars[idx - 21].t)) : null;
  const b63 = idx >= 63 ? benchCloseByDate?.get(sessionDate(bars[idx - 63].t)) : null;
  const rs21Pct = bToday > 0 && b21 > 0 ? ((b.c / bars[idx - 21].c - 1) - (bToday / b21 - 1)) * 100 : null;
  const rs63Pct = bToday > 0 && b63 > 0 ? ((b.c / bars[idx - 63].c - 1) - (bToday / b63 - 1)) * 100 : null;

  const yzCur = yz21[idx];
  let yzPctile = null;
  if (finite(yzCur)) {
    let tot = 0, leq = 0;
    for (let j = Math.max(21, idx - 251); j < idx; j++) {
      if (finite(yz21[j])) { tot++; if (yz21[j] <= yzCur) leq++; }
    }
    if (tot >= 20) yzPctile = (leq / tot) * 100;
  }

  const srProb = sr.srProb[idx];
  const srStat = sr.srStat[idx];
  const phStat = sr.phStat[idx];
  const pExp = hmm.pExp[idx];
  const pAccum = hmm.pAccum[idx];
  const pStress = hmm.pStress[idx];

  const stage2Uptrend = hasEma200
    ? (b.c > f.ema50 && f.ema50 > f.ema200 && f.ema20 >= f.ema50 * 0.99)
    : (b.c > f.ema50 && f.ema20 >= f.ema50 * 0.99);
  const ema50Lag = feat[Math.max(0, idx - 15)]?.ema50;
  const stage1Turnaround = hasEma200 && !stage2Uptrend && b.c > f.ema50 && b.c >= f.ema50 * 1.005 && (!finite(ema50Lag) || f.ema50 >= ema50Lag * 0.995);
  const historyProfile = isYoungListing
    ? 'YOUNG_LISTING_ADAPTIVE'
    : stage2Uptrend
      ? 'STAGE2_LEADER'
      : stage1Turnaround
        ? 'STAGE1_BASE_TRANSITION'
        : 'CONSOLIDATION_OR_DOWNTREND';
  const persistentTrend = (hurst?.hurst ?? 0.5) >= 0.52 || (vr5?.vr ?? 1) >= 1.02;
  const pivotRes = vcp.prior20High;
  const nearPivotPct = pivotRes > 0 ? ((pivotRes - b.c) / b.c) * 100 : null;
  const brokenAbove20 = b.c > pivotRes && prev.c <= pivotRes;
  const holdingBreakout = b.c > pivotRes && bars.slice(Math.max(0, idx - 5), idx).some((x) => x.c <= pivotRes);
  const failedTrap = b.h > pivotRes && b.c < pivotRes * 0.992 && micro.clvToday < -0.25;
  const extendedAboveCap = b.c > pivotRes + 0.95 * atr;
  const prevRvol = idx > 0 ? rvolArr[idx - 1] : null;
  const volConfirm = (micro.rvol != null && micro.rvol >= 1.18) || (prevRvol != null && prevRvol >= 1.25 && b.c >= prev.c * 0.995) || micro.pocketPivot || micro.hawkesIntensity >= 0.40 || micro.clvWeighted20 >= 0.10;
  const pullbackTroughOk = ou && ((ou.zMin3 <= -0.35 && ou.zNow > ou.zMin3) || Math.min(b.l, prev.l) <= f.ema20 * 1.018) && b.c > prev.c && b.c >= f.ema20 * 0.992 && micro.clvToday >= 0.12;

  let setupClass = 'NO_SETUP_CHOP';
  let setupFamily = 'NONE';
  if (failedTrap) {
    setupClass = 'FAILED_BREAKOUT_TRAP';
    setupFamily = 'TRAP';
  } else if (stage2Uptrend && (brokenAbove20 || holdingBreakout) && !extendedAboveCap && volConfirm && micro.clvToday >= 0.10) {
    setupClass = 'CONFIRMED_EARLY_BREAKOUT';
    setupFamily = 'BREAKOUT';
  } else if (stage1Turnaround && (brokenAbove20 || holdingBreakout) && !extendedAboveCap && volConfirm && micro.clvToday >= 0.15 && (rs63Pct == null || rs63Pct > -5)) {
    setupClass = 'CONFIRMED_STAGE1_BASE_BREAKOUT';
    setupFamily = 'BASE_BREAKOUT';
  } else if ((stage2Uptrend || stage1Turnaround) && b.c > pivotRes && extendedAboveCap) {
    setupClass = 'EXTENDED_WAIT_PULLBACK';
    setupFamily = 'PULLBACK_TARGETED';
  } else if ((stage2Uptrend || stage1Turnaround) && (vcp.proximity52WPct ?? 0) >= 74 && b.c <= pivotRes * 1.005 && (nearPivotPct ?? 99) <= 6.0 &&
    (vcp.isVcpContracting || (yzPctile ?? 50) <= 45 || f.squeeze === true) && (micro.pocketPivot || srProb >= 0.34 || micro.clvWeighted20 > 0.02)) {
    setupClass = 'EARLY_COIL_WATCH';
    setupFamily = 'COIL';
  } else if (b.c > f.ema50 && (!hasEma200 || b.c > f.ema200 * 0.97 || f.ema50 > f.ema200) && pullbackTroughOk) {
    setupClass = 'CONFIRMED_PULLBACK_RECLAIM';
    setupFamily = 'PULLBACK';
  }

  const tickSnap = (px, mode = 'nearest') => Cost.snapToTick(px, mode) || Number(px.toFixed(2));
  const vwapApprox = f.vwap || ou?.kalmanPx || f.ema20;
  const recentSwingLow = vcp.nearbySupports?.[0]?.price || vcp.recent10Low;

  let entryTrigger, entryFloor, entryCap, entryRationale;
  if (setupFamily === 'BREAKOUT' || setupFamily === 'BASE_BREAKOUT' || setupFamily === 'COIL') {
    entryTrigger = tickSnap(Math.max(pivotRes, b.c), 'ceil');
    entryFloor = tickSnap(Math.max(recentSwingLow + 0.5 * atr, Math.min(entryTrigger - 0.40 * atr, b.c * 0.995)), 'floor');
    entryCap = tickSnap(Math.min(entryTrigger + 0.65 * atr, f.ema20 + 2.6 * atr), 'floor');
    entryRationale = setupFamily === 'COIL'
      ? 'Early VCP Coil trigger: enter on confirmed close/move above structural pivot; cap avoids chasing stretched gaps.'
      : setupFamily === 'BASE_BREAKOUT'
        ? 'Stage-1 Base Transition Breakout: recovering above EMA50 + 20d pivot before slower EMA200 crossover; bounded below extension cap.'
        : 'Confirmed Breakout Zone: trigger anchored to 20d pivot break; buy zone bounded below extension cap (+0.65 ATR).';
  } else if (setupFamily === 'PULLBACK' || setupFamily === 'PULLBACK_TARGETED') {
    const pbAnchor = Math.max(recentSwingLow + 0.5 * atr, Math.min(vwapApprox, f.ema20));
    entryTrigger = tickSnap(setupFamily === 'PULLBACK' ? b.c : pbAnchor, 'nearest');
    entryFloor = tickSnap(Math.max(recentSwingLow + 0.35 * atr, entryTrigger - 0.45 * atr), 'floor');
    entryCap = tickSnap(Math.min(entryTrigger + 0.55 * atr, Math.max(pivotRes * 0.998, entryTrigger + 0.35 * atr)), 'floor');
    entryRationale = setupFamily === 'PULLBACK_TARGETED'
      ? 'Extended above breakout cap: wait for low-volume pullback to EMA20/Kalman equilibrium zone.'
      : 'OU / Kalman Pullback Reclaim: entry anchored near equilibrium trough after down-pressure dried up.';
  } else {
    entryTrigger = tickSnap(pivotRes, 'ceil');
    entryFloor = tickSnap(Math.max(recentSwingLow + 0.35 * atr, entryTrigger - 0.55 * atr), 'floor');
    entryCap = tickSnap(entryTrigger + 0.55 * atr, 'floor');
    entryRationale = 'Reference pivot breakout levels shown for monitoring (no active trade setup confirmed).';
  }

  if (entryFloor >= entryTrigger) entryFloor = tickSnap(entryTrigger * 0.993, 'floor');
  if (entryCap < entryTrigger) entryCap = tickSnap(entryTrigger * 1.005, 'ceil');

  const planEntry = ['COIL', 'PULLBACK_TARGETED', 'NONE', 'TRAP'].includes(setupFamily)
    ? entryTrigger
    : tickSnap(Math.min(Math.max(b.c, entryFloor), entryCap), 'nearest');

  const yzDailySigma = finite(yzCur) ? yzCur : atr / b.c;
  const noiseAtrMult = setupFamily === 'BASE_BREAKOUT' ? 2.35 : 2.2;
  const structStopRaw = recentSwingLow - 0.35 * atr;
  const volNoiseStopRaw = planEntry - Math.max(noiseAtrMult * atr, 1.5 * yzDailySigma * Math.sqrt(5) * planEntry);
  const confMaeStopRaw = conf ? planEntry * (1 - Math.max(conf.maeWinnerQ80Pct, 2.5) / 100) : volNoiseStopRaw;
  const minSafeSl = planEntry - Math.min(3.8 * atr, planEntry * 0.10);
  const maxTightSl = planEntry - 1.65 * atr;
  const blendedSl = Math.min(volNoiseStopRaw, 0.45 * structStopRaw + 0.35 * volNoiseStopRaw + 0.20 * confMaeStopRaw);
  let stopLoss = tickSnap(Math.max(minSafeSl, Math.min(maxTightSl, blendedSl)), 'floor');
  if (stopLoss >= entryFloor) stopLoss = tickSnap(Math.max(1, entryFloor - Math.max(0.5 * atr, entryFloor * 0.02)), 'floor');
  const stopDistPct = ((planEntry - stopLoss) / planEntry) * 100;

  const riskDist = planEntry - stopLoss;
  const nextOverheadRes = vcp.overheadResistances?.find((r) => r.price > planEntry + riskDist * 1.25)?.price || null;
  const confT1Raw = conf ? planEntry * (1 + Math.max(conf.mfeQ50Pct, (riskDist * 1.35 / planEntry) * 100) / 100) : planEntry + 2.3 * atr;
  const confT2Raw = conf ? planEntry * (1 + Math.min(20, Math.max(conf.mfeQ75Pct, (riskDist * 1.9 / planEntry) * 100)) / 100) : planEntry + 3.5 * atr;

  let target1Raw = Math.max(planEntry + 1.3 * riskDist, Math.min(confT1Raw, planEntry + 2.6 * atr));
  if (nextOverheadRes && nextOverheadRes > planEntry + 1.2 * riskDist && nextOverheadRes < target1Raw * 1.05) {
    target1Raw = nextOverheadRes;
  }
  const target1 = tickSnap(Math.max(entryCap + 0.5 * atr, planEntry + 1.25 * riskDist, target1Raw), 'nearest');

  let target2Raw = Math.max(target1 + 0.55 * riskDist, Math.max(confT2Raw, planEntry + 3.2 * atr));
  if (conf && conf.mfeQ85Pct > 0) {
    target2Raw = Math.min(target2Raw, planEntry * (1 + Math.max(conf.mfeQ85Pct, (riskDist * 1.95 / planEntry) * 100) / 100));
  }
  const target2 = tickSnap(Math.max(target1 + 0.45 * atr, planEntry + 1.8 * riskDist, target2Raw), 'nearest');

  const rawTrail = Math.max(stopLoss, vcp.recent10Low - 0.35 * atr, f.ema20 - 1.1 * atr);
  const trailStop = tickSnap(Math.max(stopLoss, Math.min(entryFloor * 0.99, rawTrail)), 'floor');

  const muHist = rets.length >= 60 ? Analytics.mean(rets) : 0;
  // Shrink drift toward zero and remove arbitrary positive setup-family drift injection.
  const regimeDrift = Math.max(-0.001, Math.min(0.001, 0.15 * muHist));
  const fpT1 = FirstPassage.analyticalDoubleBarrier({
    entry: planEntry, stop: stopLoss, target: target1, horizon,
    dailyDrift: regimeDrift, dailyVol: Math.max(0.005, yzDailySigma),
  });
  const fpT2 = FirstPassage.analyticalDoubleBarrier({
    entry: planEntry, stop: stopLoss, target: target2, horizon,
    dailyDrift: regimeDrift, dailyVol: Math.max(0.005, yzDailySigma),
  });

  const compScores = {
    regimeScore: (macroHealthy ? 20 : 4) + 12 * Math.max(0, Math.min(1, pExp + 0.4 * pAccum - pStress)),
    persistenceScore: (persistentTrend ? 16 : 4) + (micro.fipId < 0 ? 6 : 0) + (finite(rs63Pct) && rs63Pct > 3 ? 8 : rs63Pct > 0 ? 4 : 0),
    contractionOrReclaimScore: setupFamily === 'BREAKOUT' ? 20 : setupFamily === 'BASE_BREAKOUT' ? 17 : setupFamily === 'COIL' ? 16 : setupFamily === 'PULLBACK' ? 14 : 4,
    volumeScore: (micro.pocketPivot ? 6 : 0) + (finite(micro.rvol) && micro.rvol >= 1.3 ? 6 : 2) + (micro.clvToday > 0.25 ? 4 : 0) + (micro.hawkesIntensity >= 0.4 ? 4 : 1),
  };
  const compositeScore = Math.max(0, Math.min(100, Math.round(
    compScores.regimeScore + compScores.persistenceScore + compScores.contractionOrReclaimScore + compScores.volumeScore
  )));

  const condTimeRetPct = (Math.exp(regimeDrift * horizon * 0.45) - 1) * 100;
  const evT1 = fpT1.pTargetFirst * ((target1 / planEntry - 1) * 100) - fpT1.pStopFirst * stopDistPct + fpT1.pTimeExit * condTimeRetPct - 0.24;
  const evT2 = fpT2.pTargetFirst * ((target2 / planEntry - 1) * 100) - fpT2.pStopFirst * stopDistPct + fpT2.pTimeExit * condTimeRetPct - 0.24;
  const evEstPctT2 = 0.55 * evT1 + 0.45 * evT2;

  const levelProof = {
    entryFormula: `Pivot(${pivotRes.toFixed(2)}) & OU/Kalman Eq(${(ou?.kalmanPx || f.ema20).toFixed(2)}) constrained by +0.65×ATR cap`,
    stopFormula: `max(StructSwing(${vcp.recentSwingLow?.price?.toFixed(2) || vcp.recent10Low.toFixed(2)})−0.35ATR, YZ/ATR NoiseGuard(2.2ATR=${(planEntry - 2.2 * atr).toFixed(2)}), Conf MAE80=${confMaeStopRaw.toFixed(2)})`,
    target1Formula: `Competing-Risk T1: min/blend(Conformal Q50=${confT1Raw.toFixed(2)}, OverheadRes=${nextOverheadRes ? nextOverheadRes.toFixed(2) : 'Free'}, Min 1.35R)`,
    target2Formula: `Competing-Risk T2: Optimal MFE/Barrier Target(Conformal Q75=${confT2Raw.toFixed(2)}, Min 1.85R)`,
    anchors: {
      pivotResistance20: pivotRes,
      prior55High: vcp.prior55High,
      prior252High: vcp.prior252High,
      swingSupport: recentSwingLow,
      overheadResistance: nextOverheadRes,
      ema20: f.ema20,
      ema50: f.ema50,
      ema200: f.ema200,
      vwap20: f.vwap,
      kalmanEquilibrium: ou?.kalmanPx || null,
      ouEquilibrium: ou?.ouEqPx || null,
      atr14: atr,
      yzDailyVolPct: yzDailySigma * 100,
      yzAnnualizedVolPct: yzDailySigma * Math.sqrt(252) * 100,
      confMaeWinner80Pct: conf?.maeWinnerQ80Pct ?? null,
      confMfe50Pct: conf?.mfeQ50Pct ?? null,
      confMfe75Pct: conf?.mfeQ75Pct ?? null,
    },
  };

  return {
    idx,
    date: dStr,
    close: f.c,
    setupClass,
    setupFamily,
    macroHealthy,
    macroCaution,
    persistentTrend,
    rs21Pct,
    rs63Pct,
    stage2Uptrend,
    stage1Turnaround,
    isYoungListing,
    historyProfile,
    compositeScore,
    compScores,
    models: {
      vcp: {
        ...vcp,
        yz21AnnPct: finite(yzCur) ? yzCur * Math.sqrt(252) * 100 : null,
        yz5AnnPct: finite(yz5[idx]) ? yz5[idx] * Math.sqrt(252) * 100 : null,
        yzSqueezePctile: yzPctile,
        bbCompressionPctile: f.compressionPercentile ?? null,
        ttmSqueeze: f.squeeze ?? null,
      },
      hmm: {
        pAccumulation: pAccum,
        pExpansion: pExp,
        pStress: pStress,
        dominantState: pStress >= pExp && pStress >= pAccum ? 'HIGH_VOL_STRESS' : pExp >= pAccum ? 'BULL_EXPANSION' : 'ACCUMULATION_COIL',
        macroBullProb: macro ? 1 - macro.pStress : null,
        macroStressProb: macroStress,
        macroAboveEma50: macro ? macro.aboveEma50 : null,
        macroAboveEma200: macro ? macro.aboveEma200 : null,
        macroRet21Pct: macro ? macro.ret21Pct : null,
        macroState: !macro ? 'UNAVAILABLE' : !macroHealthy ? 'STRESS_RISK_OFF' : macroCaution ? 'MIXED_CAUTION' : 'BULL_HEALTHY',
      },
      changePoint: {
        shiryaevRobertsR: srStat,
        srPosteriorProb: srProb,
        pageHinkleyStat: phStat,
        earlyShiftTriggered: srProb >= 0.48 || phStat >= 2.2,
      },
      meanReversion: {
        ou,
        hurst126: hurst?.hurst ?? null,
        hurstRegime: hurst?.interpretation ?? 'unavailable',
        vr5: vr5?.vr ?? null,
        vr5ZStat: vr5?.zStat ?? null,
        vr5Regime: vr5?.regime ?? 'unavailable',
      },
      microProxy: micro,
      conformal: conf,
    },
    levels: {
      entryFloor,
      entryTrigger,
      entryCap,
      planEntry,
      stopLoss,
      stopDistPct,
      target1,
      target1DistPct: ((target1 / planEntry - 1) * 100),
      target2,
      target2DistPct: ((target2 / planEntry - 1) * 100),
      trailStop,
      entryRationale,
      proof: levelProof,
    },
    firstPassage: {
      t1: fpT1,
      t2: fpT2,
      estimatedEvPct: evEstPctT2,
    },
  };
}

function analyzeBreakoutCandidate(barsRaw, benchBarsRaw = [], options = {}) {
  const {
    symbol = 'SYMBOL',
    horizon = 15,
    capital = 500000,
    maxMonetaryLoss = 10000,
    maxPctLoss = 2.0,
    slippageBps = 5,
    brokerageMode = 'zero',
    brokerageBps = 0,
    currency = 'INR',
    deep = true,
  } = options;

  if (!Array.isArray(barsRaw) || barsRaw.length < 65) {
    return { status: 'INSUFFICIENT_HISTORY', symbol, reason: `Need >= 65 completed sessions (found ${barsRaw?.length || 0}).` };
  }

  const isEdge = (typeof caches !== 'undefined' && Boolean(caches?.default)) || (typeof navigator !== 'undefined' && /Cloudflare/i.test(navigator.userAgent || ''));
  const adj = Basis.adjusted(barsRaw);
  const bars = adj.bars;
  const benchRawSliced = isEdge && benchBarsRaw?.length > 580 ? benchBarsRaw.slice(-580) : benchBarsRaw;
  const adjBench = benchRawSliced?.length ? Basis.adjusted(benchRawSliced).bars : [];

  let macroByDate = new Map();
  let benchCloseByDate = new Map();
  if (adjBench.length >= 80) {
    const cacheKey = `${adjBench.length}:${adjBench[0].t}:${adjBench.at(-1).t}:${adjBench.at(-1).c}`;
    const cached = _benchMacroCache.get(cacheKey);
    if (cached) {
      macroByDate = cached.macroByDate;
      benchCloseByDate = cached.benchCloseByDate;
    } else {
      const bFeat = BMath.fastBreakoutFeatures(adjBench);
      const bYz = BMath.yangZhangSeries(adjBench, 21);
      const bHmm = BMath.hamiltonRegimeSeries(adjBench, bYz);
      for (let j = 0; j < adjBench.length; j++) {
        const ds = sessionDate(adjBench[j].t);
        benchCloseByDate.set(ds, adjBench[j].c);
        const r21 = j >= 21 && adjBench[j - 21].c > 0 ? (adjBench[j].c / adjBench[j - 21].c - 1) * 100 : 0;
        macroByDate.set(ds, {
          pAccum: bHmm.pAccum[j],
          pExp: bHmm.pExp[j],
          pStress: bHmm.pStress[j],
          aboveEma50: bFeat[j]?.ema50 ? adjBench[j].c > bFeat[j].ema50 : true,
          aboveEma200: bFeat[j]?.ema200 ? adjBench[j].c > bFeat[j].ema200 : true,
          ret21Pct: r21,
        });
      }
      if (_benchMacroCache.size >= 4) _benchMacroCache.clear();
      _benchMacroCache.set(cacheKey, { macroByDate, benchCloseByDate });
    }
  }

  const feat = BMath.fastBreakoutFeatures(bars);
  const yz21 = BMath.yangZhangSeries(bars, 21);
  const yz5 = BMath.yangZhangSeries(bars, 5);
  const hmm = BMath.hamiltonRegimeSeries(bars, yz21);
  const sr = BMath.sequentialChangePointSeries(bars, yz21);
  const rvolArr = feat.map((x) => x.rvol);
  const hawkes = BMath.volumeMicroProxySeries(bars, rvolArr);
  const costConfig = { brokerageMode, brokerageBps };

  const lastIdx = bars.length - 1;
  const current = buildSignalAndLevelsAt({
    feat, bars, yz21, yz5, hmm, sr, rvolArr, hawkes,
    macroByDate, benchCloseByDate, idx: lastIdx, horizon, slippageBps, costConfig,
  });

  if (!current) {
    return { status: 'INSUFFICIENT_HISTORY', symbol, reason: 'Insufficient valid OHLCV indicator history.' };
  }

  const volSlice = bars.slice(-20).map((b) => b.v).filter(finite);
  const advShares = volSlice.length >= 10 ? BMath.meanArr(volSlice) : null;
  const lv = current.levels;
  const sizing = Cost.sizeLongPosition({
    capital, maxMonetaryLoss, maxPctLoss,
    entry: lv.planEntry, stop: lv.stopLoss, target: lv.target2,
    slippageBps, advShares, costConfig,
  });
  const sizingT1 = sizing.sizing.shares > 0
    ? Cost.evaluateTradeEconomics({ shares: sizing.sizing.shares, entry: lv.planEntry, stop: lv.stopLoss, target: lv.target1, slippageBps, advShares, costConfig })
    : null;

  const modelTournament = (() => {
    const featNames = ['Trend Sep (EMA20−50)/ATR', 'Stretch (C−EMA20)/ATR', 'Log Relative Vol', 'Range Tightness', 'Close Location (CLV)', '21D Momentum', 'VCP contraction'];
    const extractVec = (idx) => {
      const b = bars[idx], fi = feat[idx];
      if (!b || !fi || !finite(fi.ema20) || !finite(fi.ema50)) return null;
      const atr = finite(fi.atr) && fi.atr > 0 ? fi.atr : b.c * 0.018;
      const rv = finite(rvolArr[idx]) && rvolArr[idx] > 0 ? Math.log(Math.max(0.25, rvolArr[idx])) : 0;
      const hi20 = Math.max(...bars.slice(Math.max(0, idx - 19), idx + 1).map((x) => x.h));
      const lo20 = Math.min(...bars.slice(Math.max(0, idx - 19), idx + 1).map((x) => x.l));
      const bw = b.c > 0 ? (hi20 - lo20) / b.c : 0.08;
      const clv = b.h > b.l ? (2 * b.c - b.h - b.l) / (b.h - b.l) : 0;
      const mom21 = idx >= 21 && bars[idx - 21].c > 0 ? Math.max(-2, Math.min(2, (b.c / bars[idx - 21].c - 1) * 8)) : 0;
      return [
        Math.max(-3, Math.min(3, (fi.ema20 - fi.ema50) / atr)),
        Math.max(-3, Math.min(3, (b.c - fi.ema20) / atr)),
        Math.max(-2, Math.min(2.5, rv)),
        Math.max(-2, Math.min(2, (0.10 - bw) * 18)),
        Math.max(-1, Math.min(1, clv)),
        mom21,
        BMath.parametricVcpAt(bars, idx)?.isVcpContracting ? 1 : 0,
      ];
    };

    const samples = [];
    const step = bars.length > 350 ? 2 : 1;
    const endIdx = lastIdx - horizon - 2;
    for (let i = 65; i <= endIdx; i += step) {
      const x = extractVec(i);
      const fi = feat[i];
      if (!x || !fi) continue;
      const atr = finite(fi.atr) && fi.atr > 0 ? fi.atr : bars[i].c * 0.018;
      const entryPx = bars[i + 1]?.o > 0 ? bars[i + 1].o : bars[i].c;
      const costFrac = 0.005;
      const tgt = entryPx * (1 + costFrac) + 1.5 * atr;
      const sl = entryPx - 1.25 * atr;
      let y = 0;
      for (let j = i + 1; j <= i + horizon; j++) {
        if (bars[j].o <= sl) { y = 0; break; }
        if (bars[j].o >= tgt && j > i + 1) { y = 1; break; }
        if (bars[j].l <= sl) { y = 0; break; }
        if (bars[j].h >= tgt) { y = 1; break; }
      }
      samples.push({ x, y, idx:i });
    }

    const fitLogit = (train, l2 = 2.0, epochs = 90) => {
      const k = featNames.length;
      const mu = Array(k).fill(0), sig = Array(k).fill(1);
      if (train.length >= 10) {
        for (let j = 0; j < k; j++) {
          mu[j] = train.reduce((s, r) => s + r.x[j], 0) / train.length;
          const v = train.reduce((s, r) => s + Math.pow(r.x[j] - mu[j], 2), 0) / train.length;
          sig[j] = Math.max(0.25, Math.sqrt(v));
        }
      }
      const stdX = (vec) => vec.map((v, j) => (v - mu[j]) / sig[j]);
      const posRate = train.length ? train.reduce((s, r) => s + r.y, 0) / train.length : 0.4;
      let b = Math.log(Math.max(0.05, posRate) / Math.max(0.05, 1 - posRate));
      const w = Array(k).fill(0);
      if (train.length >= 12) {
        const lr = 0.22;
        for (let ep = 0; ep < epochs; ep++) {
          let gb = 0;
          const gw = Array(k).fill(0);
          for (let i = 0; i < train.length; i++) {
            const z = b + train[i].x.reduce((s, val, j) => s + w[j] * ((val - mu[j]) / sig[j]), 0);
            const p = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
            const err = p - train[i].y;
            gb += err;
            for (let j = 0; j < k; j++) gw[j] += err * ((train[i].x[j] - mu[j]) / sig[j]);
          }
          b -= (lr / train.length) * gb;
          for (let j = 0; j < k; j++) w[j] -= (lr / train.length) * (gw[j] + l2 * w[j]);
        }
      }
      const predict = (vec) => {
        const sx = stdX(vec);
        const contrib = sx.map((v, j) => w[j] * v);
        const z = b + contrib.reduce((s, v) => s + v, 0);
        const p = 1 / (1 + Math.exp(-Math.max(-18, Math.min(18, z))));
        return { prob: Math.max(0.04, Math.min(0.96, p)), contrib };
      };
      return { predict, posRate };
    };

    let spacedCount=0,spacedLoss=0,spacedBase=0,spacedWins=0,lastEnd=-1,oosModel=null
    let oosAccuracyPct = null, oosBrier = null, oosBaseBrier = null;
    const cut = Math.floor(samples.length * 0.65);
    const te = samples.slice(cut);
    // No training label may include a price from the holdout period.
    const tr = te.length ? samples.slice(0, cut).filter(row => row.idx + horizon < te[0].idx) : [];
    const diverse = rows => rows.some(r=>r.y===1) && rows.some(r=>r.y===0);
    const evaluated = tr.length >= 20 && te.length >= 10 && diverse(tr) && diverse(te);
    if (evaluated) {
      oosModel = fitLogit(tr);
      let hits = 0, bs = 0, bbs = 0;
      for (const row of te) {
        const { prob } = oosModel.predict(row.x);
        // Require disjoint outcome windows for a second skill estimate.
        if(row.idx>lastEnd){
          spacedCount++;spacedWins+=row.y;lastEnd=row.idx+horizon
          spacedLoss+=(prob-row.y)**2
          spacedBase+=(oosModel.posRate-row.y)**2
        }
        if ((prob >= 0.5 ? 1 : 0) === row.y) hits++;
        bs += Math.pow(prob - row.y, 2);
        bbs += Math.pow(oosModel.posRate - row.y, 2);
      }
      oosAccuracyPct = (hits / te.length) * 100;
      oosBrier = bs / te.length;
      oosBaseBrier = bbs / te.length;
    }

    // Use causal out-of-sample model for live prediction to eliminate full-sample leakage.
    const liveVec = extractVec(lastIdx);
    const activeModel = oosModel;
    const pred = liveVec && activeModel ? activeModel.predict(liveVec) : { prob: null, contrib: [] };
    const drivers = pred.prob == null ? [] : featNames.map((name, idx) => ({ name, logOdds: Number(pred.contrib[idx].toFixed(3)) }))
      .sort((a, b) => Math.abs(b.logOdds) - Math.abs(a.logOdds))
      .slice(0, 4);

    const pLogit = pred.prob;
    const pFp = current.firstPassage?.t1?.pTargetFirst ?? null;
    const hasSkill = evaluated && finite(oosBrier) && finite(oosBaseBrier) && oosBrier < oosBaseBrier;
    // Do NOT mix regime posteriors (pHmm) or CUSUM ratios (pSr) with barrier hit probabilities.
    const barrierVotes = [hasSkill ? pLogit : null, pFp].filter(finite);
    const modelsBullish = barrierVotes.filter((p) => p >= 0.5).length;
    const ensembleProb = hasSkill ? pLogit : null;

    return {
      status: evaluated ? (hasSkill ? 'EVALUATED' : 'NO_OOS_SKILL') : 'LOW_SAMPLE',
      modelVersion: 'vcp-logit-v2',
      trainCount: tr.length, holdoutCount: te.length, purgeCount: cut - tr.length,
      samplesCount: samples.length,
      baseRatePct: oosModel ? oosModel.posRate * 100 : null,
      pLogistic: pLogit,
      pLogisticPct: pLogit == null ? null : pLogit * 100,
      oosAccuracyPct,
      oosBrier,
      spacedCount,
      spacedSkillPct: spacedCount>=10&&spacedWins>0&&spacedWins<spacedCount&&spacedBase>0?100*(1-spacedLoss/spacedBase):null,
      brierSkillPct: oosBaseBrier > 0 ? (1 - oosBrier / oosBaseBrier) * 100 : null,
      drivers,
      modelsBullish,
      modelsTotal: barrierVotes.length,
      ensembleProbPct: ensembleProb == null ? null : ensembleProb * 100,
    };
  })();

  let walkForward = null;
  let historicalSignals = [];
  let projectionCone = null;
  let singularityInd = null;

  if (deep) {
    const indBars = isEdge && bars.length > 260 ? bars.slice(-260) : bars;
    const indBench = isEdge && adjBench.length > 260 ? adjBench.slice(-260) : adjBench;
    singularityInd = bars.length >= 90 ? Ind.analyzeAdvancedIndicators(indBars, indBench) : null;
    if (bars.length >= 280) {
      const splitIdx = Math.max(252, Math.floor(bars.length * 0.60));
      const simulateAt = (i, setup) => {
        if (i + 1 + horizon >= bars.length) return null;
        const sigLv = setup.levels;
        let fill = null, startBar = i + 1;
        for (let d = i + 1; d <= Math.min(i + 2, bars.length - 1); d++) {
          if (bars[d].o <= sigLv.entryCap && bars[d].o >= sigLv.entryFloor * 0.99 && bars[d].o > sigLv.stopLoss) {
            fill = bars[d].o; startBar = d; break;
          }
          if (bars[d].l <= sigLv.entryTrigger && bars[d].h >= sigLv.entryTrigger && sigLv.entryTrigger > sigLv.stopLoss) {
            fill = sigLv.entryTrigger; startBar = d; break;
          }
        }
        if (!(fill > sigLv.stopLoss && fill < sigLv.target2)) return null;
        let exitPx = bars[i + horizon].c;
        let exitBar = i + horizon;
        let outcome = 'TIME_EXIT';
        let t1Hit = false;
        for (let k = startBar; k <= i + horizon; k++) {
          const bk = bars[k];
          if (bk.h >= sigLv.target1) t1Hit = true;
          if (k > startBar && bk.o <= sigLv.stopLoss) { exitPx = bk.o; exitBar = k; outcome = 'STOP'; break; }
          if (k > startBar && bk.o >= sigLv.target2) { exitPx = bk.o; exitBar = k; outcome = 'TARGET_2'; break; }
          if (bk.l <= sigLv.stopLoss) { exitPx = sigLv.stopLoss; exitBar = k; outcome = 'STOP'; break; }
          if (bk.h >= sigLv.target2) { exitPx = sigLv.target2; exitBar = k; outcome = 'TARGET_2'; break; }
        }
        const netPct = ((exitPx / fill - 1) * 100) - (0.24 + (slippageBps * 2) / 100);
        return {
          signalDate: sessionDate(bars[i].t),
          entryDate: sessionDate(bars[startBar].t),
          exitDate: sessionDate(bars[exitBar].t),
          signalBarTime: bars[i].t,
          setupClass: setup.setupClass,
          entryPx: fill, stopPx: sigLv.stopLoss, target1Px: sigLv.target1, target2Px: sigLv.target2,
          exitPx, t1Hit, outcome, netPct,
        };
      };

      const allEvents = [];
      let nextOk = 252;
      const scanStep = isEdge ? 5 : 1;
      for (let i = 252; i < bars.length - horizon - 2; i += scanStep) {
        if (i < nextOk) continue;
        const fi = feat[i];
        if (!(fi.c > fi.ema50)) continue;
        let hi20 = -Infinity;
        for (let k = i - 20; k < i; k++) if (bars[k].h > hi20) hi20 = bars[k].h;
        const quickBreak = fi.c > hi20 && bars[i - 1].c <= hi20;
        const quickPb = finite(fi.z20) && fi.z20 <= -0.1 && feat[i - 1].z20 <= -0.6 && bars[i].c > bars[i - 1].c;
        if (!quickBreak && !quickPb) continue;
        if (!quickBreak && !(fi.ema50 > fi.ema200)) continue;
        const sig = buildSignalAndLevelsAt({
          feat, bars, yz21, yz5, hmm, sr, rvolArr, hawkes, macroByDate, benchCloseByDate, idx: i, horizon, slippageBps, costConfig,
        });
        if (!sig) continue;
        if (['CONFIRMED_EARLY_BREAKOUT', 'CONFIRMED_STAGE1_BASE_BREAKOUT', 'CONFIRMED_PULLBACK_RECLAIM'].includes(sig.setupClass) && sig.macroHealthy) {
          const sim = simulateAt(i, sig);
          if (sim) {
            allEvents.push({ ...sim, partition: i >= splitIdx ? 'HOLDOUT_40PCT' : 'DEV_60PCT' });
            nextOk = i + Math.max(8, Math.floor(horizon * 0.7));
          }
        }
      }

      const summarize = (ev) => {
        const n = ev.length;
        if (!n) return { n: 0, winRatePct: null, wilsonLowPct: null, wilsonHighPct: null, meanNetPct: null, profitFactor: null, t1HitPct: null, t2HitPct: null, stopPct: null };
        const wins = ev.filter((e) => e.netPct > 0).length;
        const z = 1.96, p = wins / n, den = 1 + (z * z) / n;
        const cMid = (p + (z * z) / (2 * n)) / den;
        const cHalf = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
        const gw = ev.filter((e) => e.netPct > 0).reduce((s, e) => s + e.netPct, 0);
        const gl = Math.abs(ev.filter((e) => e.netPct < 0).reduce((s, e) => s + e.netPct, 0));
        return {
          n,
          winRatePct: (wins / n) * 100,
          wilsonLowPct: Math.max(0, cMid - cHalf) * 100,
          wilsonHighPct: Math.min(1, cMid + cHalf) * 100,
          meanNetPct: Analytics.mean(ev.map((e) => e.netPct)),
          profitFactor: gl > 0 ? gw / gl : gw > 0 ? 9.99 : null,
          t1HitPct: (ev.filter((e) => e.t1Hit).length / n) * 100,
          t2HitPct: (ev.filter((e) => e.outcome === 'TARGET_2').length / n) * 100,
          stopPct: (ev.filter((e) => e.outcome === 'STOP').length / n) * 100,
        };
      };

      const holdoutEv = allEvents.filter((e) => e.partition === 'HOLDOUT_40PCT');
      walkForward = {
        status: allEvents.length >= 6 ? 'OK' : 'SMALL_SAMPLE',
        splitDate: sessionDate(bars[splitIdx].t),
        horizon,
        allStats: summarize(allEvents),
        holdoutStats: summarize(holdoutEv),
        recentTrades: allEvents.slice(-8).reverse(),
      };
      historicalSignals = allEvents.slice(-12);
    } else {
      walkForward = {
        status: 'YOUNG_LISTING',
        splitDate: '—',
        horizon,
        note: `Under 280 completed sessions (${bars.length} available); multi-year OOS walk-forward skipped to avoid overfitting short IPO history.`,
        allStats: { n: 0, winRatePct: null, wilsonLowPct: null, wilsonHighPct: null, meanNetPct: null, profitFactor: null, t1HitPct: null, t2HitPct: null, stopPct: null },
        holdoutStats: { n: 0, winRatePct: null, wilsonLowPct: null, wilsonHighPct: null, meanNetPct: null, profitFactor: null, t1HitPct: null, t2HitPct: null, stopPct: null },
        recentTrades: [],
      };
    }

    const volBars = isEdge && bars.length > 265 ? bars.slice(-265) : bars;
    const volSuite = Vol.forecastVolatilitySuite(volBars, { horizon, fastMode: isEdge });
    const termVars = volSuite?.dynamic?.gjrGarch11?.termDailyVars || volSuite?.dynamic?.egarch11?.termDailyVars || null;
    const baseDailyVar = Math.pow(lv.proof.anchors.yzDailyVolPct / 100, 2);
    const rets63 = [];
    for (let j = Math.max(1, lastIdx - 62); j <= lastIdx; j++) {
      rets63.push(Math.log(bars[j].c / bars[j - 1].c));
    }
    const driftEst = Math.max(-0.001, Math.min(0.0022, 0.4 * Analytics.mean(rets63) + (current.models.hmm.pExpansion - current.models.hmm.pStress) * 0.001));
    const cone = [{ day: 0, p10: lv.planEntry, p25: lv.planEntry, p50: lv.planEntry, p75: lv.planEntry, p90: lv.planEntry }];
    let cumVar = 0;
    for (let d = 1; d <= horizon; d++) {
      cumVar += termVars && termVars[d - 1] > 0 ? termVars[d - 1] : baseDailyVar;
      const sigCum = Math.sqrt(cumVar);
      cone.push({
        day: d,
        p10: Cost.snapToTick(lv.planEntry * Math.exp(driftEst * d - 1.38 * sigCum)) || lv.planEntry * Math.exp(driftEst * d - 1.38 * sigCum),
        p25: Cost.snapToTick(lv.planEntry * Math.exp(driftEst * d - 0.72 * sigCum)) || lv.planEntry * Math.exp(driftEst * d - 0.72 * sigCum),
        p50: Cost.snapToTick(lv.planEntry * Math.exp(driftEst * d)) || lv.planEntry * Math.exp(driftEst * d),
        p75: Cost.snapToTick(lv.planEntry * Math.exp(driftEst * d + 0.72 * sigCum)) || lv.planEntry * Math.exp(driftEst * d + 0.72 * sigCum),
        p90: Cost.snapToTick(lv.planEntry * Math.exp(driftEst * d + 1.44 * sigCum)) || lv.planEntry * Math.exp(driftEst * d + 1.44 * sigCum),
      });
    }
    projectionCone = {
      status: 'OK',
      model: volSuite?.dynamic?.gjrGarch11 ? 'GJR-GARCH(1,1) + Student-t Asymmetric Cone' : 'Yang-Zhang Scaled Diffusion Cone',
      horizon,
      dailyVolAnnPct: volSuite?.dynamic?.gjrGarch11?.annualizedVolPct || lv.proof.anchors.yzAnnualizedVolPct,
      points: cone,
    };
  }

  const wfStats = walkForward?.holdoutStats;
  const wfNegative = wfStats && wfStats.n >= 5 && finite(wfStats.meanNetPct) && wfStats.meanNetPct <= -0.35;
  const gatesFailed = [];
  const cautions = [];

  if (!macroByDate.has(sessionDate(bars[lastIdx].t))) gatesFailed.push('BENCHMARK_UNAVAILABLE (Missing same-session benchmark or short history)');
  else if (!current.macroHealthy) gatesFailed.push(`MACRO_REGIME_RISK (${current.models.hmm.macroState}: NIFTY stress ${(current.models.hmm.macroStressProb * 100).toFixed(0)}%)`);
  else if (current.macroCaution) cautions.push(`Macro index choppy (${current.models.hmm.macroState}: NIFTY stress ${(current.models.hmm.macroStressProb * 100).toFixed(0)}%) — apply selective sizing.`);
  if (current.setupClass === 'FAILED_BREAKOUT_TRAP') gatesFailed.push('FAILED_BREAKOUT_REJECTION (Price closed back inside pivot)');
  if (current.setupClass === 'NO_SETUP_CHOP') gatesFailed.push('NO_ACTIVE_BREAKOUT_OR_PULLBACK_SETUP');
  if (sizing.sizing.shares <= 0) gatesFailed.push('ZERO_ADMISSIBLE_SHARES (Budget / Capital limit)');
  if (current.firstPassage.estimatedEvPct <= 0) gatesFailed.push(`NON_POSITIVE_FIRST_PASSAGE_EV (${current.firstPassage.estimatedEvPct.toFixed(2)}%)`);
  if (wfNegative) cautions.push(`Symbol trailing walk-forward net EV was negative (${wfStats.meanNetPct.toFixed(2)}%, n=${wfStats.n})`);
  if (current.isYoungListing) cautions.push(`Young listing adaptive profile (${bars.length} sessions < 220): EMA200 & multi-year OOS walk-forward unavailable.`);
  if (current.stage1Turnaround) cautions.push('Stage-1 Base Transition (above EMA50 while lagging EMA200): requires stronger volume discipline & wider noise stop.');
  if (!current.persistentTrend && (current.setupFamily === 'BREAKOUT' || current.setupFamily === 'BASE_BREAKOUT')) {
    cautions.push(`Low trend persistence (Hurst=${current.models.meanReversion.hurst126?.toFixed(2) ?? 'n/a'}, VR5=${current.models.meanReversion.vr5?.toFixed(2) ?? 'n/a'}) — breakout follow-through less reliable`);
  }
  if ((current.models.microProxy.fipId ?? 0) > 0.03) cautions.push('Choppy/discrete return path (positive Frog-in-the-Pan ID)');

  let verdict = 'NO_TRADE_GATED';
  let actionText = 'HOLD / NO_TRADE — Conditional levels plotted as structural reference.';
  if (!gatesFailed.length && current.setupClass === 'EXTENDED_WAIT_PULLBACK') {
    verdict = 'WAIT_FOR_PULLBACK';
    actionText = `DO NOT CHASE ABOVE ${lv.entryCap.toFixed(2)} — Wait for pullback into ${lv.entryFloor.toFixed(2)}–${lv.entryTrigger.toFixed(2)} (SL ${lv.stopLoss.toFixed(2)}, T1 ${lv.target1.toFixed(2)})`;
  } else if (!gatesFailed.length && current.setupClass === 'EARLY_COIL_WATCH') {
    verdict = 'WATCH_EARLY_COIL';
    actionText = `COIL ARMED — Act ABOVE Trigger ${lv.entryTrigger.toFixed(2)} (Max Cap ${lv.entryCap.toFixed(2)}) · SL ${lv.stopLoss.toFixed(2)} · T1 ${lv.target1.toFixed(2)} / T2 ${lv.target2.toFixed(2)}`;
  } else if (!gatesFailed.length && current.setupClass === 'CONFIRMED_EARLY_BREAKOUT') {
    verdict = current.persistentTrend ? 'ACTIONABLE_BREAKOUT' : 'WATCH_CAUTION';
    actionText = `BREAKOUT ZONE ${lv.entryFloor.toFixed(2)}–${lv.entryCap.toFixed(2)} · SL ${lv.stopLoss.toFixed(2)} (-${lv.stopDistPct.toFixed(1)}%) · T1 ${lv.target1.toFixed(2)} / T2 ${lv.target2.toFixed(2)} (${sizing.sizing.shares} sh)`;
  } else if (!gatesFailed.length && current.setupClass === 'CONFIRMED_STAGE1_BASE_BREAKOUT') {
    verdict = current.persistentTrend ? 'ACTIONABLE_BASE_BREAKOUT' : 'WATCH_CAUTION';
    actionText = `STAGE-1 BASE BREAKOUT ${lv.entryFloor.toFixed(2)}–${lv.entryCap.toFixed(2)} · SL ${lv.stopLoss.toFixed(2)} (-${lv.stopDistPct.toFixed(1)}%) · T1 ${lv.target1.toFixed(2)} / T2 ${lv.target2.toFixed(2)} (${sizing.sizing.shares} sh)`;
  } else if (!gatesFailed.length && current.setupClass === 'CONFIRMED_PULLBACK_RECLAIM') {
    verdict = 'ACTIONABLE_PULLBACK';
    actionText = `PULLBACK RECLAIM ZONE ${lv.entryFloor.toFixed(2)}–${lv.entryCap.toFixed(2)} · SL ${lv.stopLoss.toFixed(2)} (-${lv.stopDistPct.toFixed(1)}%) · T1 ${lv.target1.toFixed(2)} / T2 ${lv.target2.toFixed(2)} (${sizing.sizing.shares} sh)`;
  }

  const vcpCur = current.models.vcp;
  const vcpLegs = vcpCur.legs;
  const coilBox = finite(vcpCur.baseHigh) && finite(vcpCur.baseLow) ? {
    high: vcpCur.baseHigh,
    low: vcpCur.baseLow,
    fromTime: bars[vcpCur.baseStartIdx ?? Math.max(0, lastIdx - 32)]?.t ?? bars[Math.max(0, lastIdx - 32)].t,
  } : null;
  const historicalMarkers = (historicalSignals || []).map((ev) => ({
    time: ev.signalBarTime,
    outcome: ev.outcome,
  }));
  const callouts = current.setupClass !== 'NO_SETUP_CHOP' ? [{
    time: bars[lastIdx].t,
    price: current.close,
    kind: current.setupFamily === 'COIL' ? 'COIL' : 'SIGNAL',
    text: current.setupFamily === 'COIL' ? 'COIL' : verdict.startsWith('ACTIONABLE') ? 'BUY ZONE' : current.setupFamily,
  }] : [];
  const chartBlueprint = {
    symbol,
    currency,
    verdict,
    setupClass: current.setupClass,
    actionText,
    horizon,
    lastBarTime: bars[lastIdx].t,
    lastBarDate: current.date,
    lastClose: current.close,
    levels: {
      entryFloor: lv.entryFloor,
      entryTrigger: lv.entryTrigger,
      entryCap: lv.entryCap,
      planEntry: lv.planEntry,
      stopLoss: lv.stopLoss,
      trailStop: lv.trailStop,
      target1: lv.target1,
      target2: lv.target2,
      pivotResistance: lv.proof?.anchors?.pivotResistance20 ?? vcpCur.prior20High,
    },
    sizingSummary: {
      shares: sizing.sizing.shares,
      netRR_T2: sizing.sizing.netRiskReward,
      pT1First: current.firstPassage?.t1?.pTargetFirst ?? null,
      pT2First: current.firstPassage?.t2?.pTargetFirst ?? null,
      pSlFirst: current.firstPassage?.t2?.pStopFirst ?? null,
    },
    coilBox,
    vcpLegs,
    projectionCone,
    historicalMarkers,
    historicalSignals,
    callouts,
  };

  const sigStart = Math.max(1, lastIdx - 62);
  const retSig = [];
  const stockByDay = new Map();
  for (let i = sigStart; i <= lastIdx; i++) {
    if (bars[i].c > 0 && bars[i - 1].c > 0) {
      const dayInt = Math.floor((bars[i].t + 19800000) / 86400000);
      const rPct = ((bars[i].c / bars[i - 1].c) - 1) * 100;
      retSig.push([dayInt, Number(rPct.toFixed(3))]);
      stockByDay.set(dayInt, rPct);
    }
  }
  let benchBeta63 = null, benchCorr63 = null;
  if (Array.isArray(adjBench) && adjBench.length > 10) {
    const pairs = [];
    for (let i = Math.max(1, adjBench.length - 85); i < adjBench.length; i++) {
      if (adjBench[i].c > 0 && adjBench[i - 1].c > 0) {
        const dayInt = Math.floor((adjBench[i].t + 19800000) / 86400000);
        const rs = stockByDay.get(dayInt);
        if (rs !== undefined) pairs.push([rs, ((adjBench[i].c / adjBench[i - 1].c) - 1) * 100]);
      }
    }
    if (pairs.length >= 20) {
      let mx = 0, my = 0;
      for (const [x, y] of pairs) { mx += x; my += y; }
      mx /= pairs.length; my /= pairs.length;
      let cov = 0, vx = 0, vy = 0;
      for (const [x, y] of pairs) {
        const dx = x - mx, dy = y - my;
        cov += dx * dy; vx += dx * dx; vy += dy * dy;
      }
      if (vy > 1e-9) benchBeta63 = Number((cov / vy).toFixed(2));
      if (vx > 1e-9 && vy > 1e-9) benchCorr63 = Number((cov / Math.sqrt(vx * vy)).toFixed(2));
    }
  }

  return {
    status: 'OK',
    symbol,
    currency,
    horizon,
    asOfDate: current.date,
    lastClose: current.close,
    returnBasis: adj.basis,
    verdict,
    actionText,
    gatesFailed,
    cautions,
    setupClass: current.setupClass,
    setupFamily: current.setupFamily,
    stage2Uptrend: current.stage2Uptrend,
    stage1Turnaround: current.stage1Turnaround,
    isYoungListing: current.isYoungListing,
    historyProfile: current.historyProfile,
    compositeScore: current.compositeScore,
    compScores: current.compScores,
    macroHealthy: current.macroHealthy,
    persistentTrend: current.persistentTrend,
    rs21Pct: current.rs21Pct,
    rs63Pct: current.rs63Pct,
    benchBeta63,
    benchCorr63,
    retSig,
    models: current.models,
    levels: current.levels,
    firstPassage: current.firstPassage,
    sizing: {
      shares: sizing.sizing.shares,
      capitalDeployed: sizing.sizing.capitalDeployed,
      plannedNetLossAtStop: sizing.sizing.plannedNetLossAtStop,
      netProfitAtT1: sizingT1?.netProfitAtTarget ?? null,
      netProfitAtT2: sizing.sizing.netProfitAtTarget,
      netRiskRewardT1: sizingT1?.netRiskReward ?? null,
      netRiskRewardT2: sizing.sizing.netRiskReward,
      breakEvenWinProb: sizing.sizing.breakEvenWinProb,
      bindingConstraint: sizing.constraints.bindingConstraint,
      advShares,
      gapStress: sizing.gapStress,
    },
    walkForward,
    modelTournament,
    singularityIndicators: singularityInd,
    chartBlueprint,
  };
}

function formatScanRow(res) {
  if (res.status !== 'OK') return { symbol: res.symbol, status: res.status, error: res.reason };
  return {
    symbol: res.symbol,
    currency: res.currency,
    status: 'OK',
    asOfDate: res.asOfDate,
    lastClose: res.lastClose,
    verdict: res.verdict,
    setupClass: res.setupClass,
    setupFamily: res.setupFamily,
    isYoungListing: res.isYoungListing,
    historyProfile: res.historyProfile,
    compositeScore: res.compositeScore,
    macroHealthy: res.macroHealthy,
    persistentTrend: res.persistentTrend,
    rs21Pct: res.rs21Pct,
    rs63Pct: res.rs63Pct,
    benchBeta63: res.benchBeta63,
    benchCorr63: res.benchCorr63,
    retSig: res.retSig,
    yzPctile: res.models.vcp.yzSqueezePctile,
    vcpContracting: res.models.vcp.isVcpContracting,
    vcr31: res.models.vcp.vcr31,
    hmmExpansionProb: res.models.hmm.pExpansion,
    hmmStressProb: res.models.hmm.pStress,
    srProb: res.models.changePoint.srPosteriorProb,
    phStat: res.models.changePoint.pageHinkleyStat,
    ouHalfLife: res.models.meanReversion.ou?.halfLife ?? null,
    ouZ: res.models.meanReversion.ou?.zNow ?? null,
    hurst126: res.models.meanReversion.hurst126,
    vr5: res.models.meanReversion.vr5,
    pocketPivot: res.models.microProxy.pocketPivot,
    rvol: res.models.microProxy.rvol,
    fipId: res.models.microProxy.fipId,
    entryFloor: res.levels.entryFloor,
    entryTrigger: res.levels.entryTrigger,
    entryCap: res.levels.entryCap,
    stopLoss: res.levels.stopLoss,
    stopDistPct: res.levels.stopDistPct,
    target1: res.levels.target1,
    target2: res.levels.target2,
    shares: res.sizing.shares,
    netRiskRewardT2: res.sizing.netRiskRewardT2,
    pT1First: res.firstPassage.t1.pTargetFirst,
    pT2First: res.firstPassage.t2.pTargetFirst,
    modelVersion: res.modelTournament?.modelVersion,
    spacedCount: res.modelTournament?.spacedCount??0,
    spacedSkillPct: res.modelTournament?.spacedSkillPct??null,
    brierSkillPct: res.modelTournament?.brierSkillPct,
    trainCount: res.modelTournament?.trainCount,
    holdoutCount: res.modelTournament?.holdoutCount,
    pLogistic: res.modelTournament?.pLogistic ?? null,
    modelsBullish: res.modelTournament?.modelsBullish ?? 0,
    modelsTotal: res.modelTournament?.modelsTotal ?? 4,
    estimatedEvPct: res.firstPassage.estimatedEvPct,
    actionText: res.actionText,
    gatesFailed: res.gatesFailed,
  };
}

function analyzeFromHistories({ stockHist, benchHist = null, symbol, horizon = 15, capital = 500000, maxMonetaryLoss = 10000, maxPctLoss = 2.0, slippageBps = 5, brokerageMode = 'zero', brokerageBps = 0, now = Date.now(), deep = true, isEdge = false }) {
  const isUs = symbol.endsWith('.US');
  const valid = completedHistory(stockHist, symbol, now);
  const cleanBars = valid.bars || [];
  const sliceBars = deep ? (isEdge && cleanBars.length > 440 ? cleanBars.slice(-440) : cleanBars) : (isEdge && cleanBars.length > 300 ? cleanBars.slice(-300) : cleanBars);
  const benchSym = isUs ? 'SP500' : 'NIFTY';
  const rawBench = benchHist ? completedHistory(benchHist, benchSym, now).bars : [];
  const benchBars = deep ? (isEdge && rawBench.length > 440 ? rawBench.slice(-440) : rawBench) : (isEdge && rawBench.length > 300 ? rawBench.slice(-300) : rawBench);

  const analysis = analyzeBreakoutCandidate(sliceBars, benchBars, {
    symbol, horizon, capital, maxMonetaryLoss, maxPctLoss, slippageBps, brokerageMode, brokerageBps,
    currency: isUs ? 'USD' : 'INR', deep,
  });
  if (!deep) return formatScanRow({ symbol, ...analysis });
  if (analysis.status !== 'OK') return analysis;

  const chartBars = Basis.adjusted(sliceBars).bars.slice(-260);
  return {
    ...analysis,
    provenance: {
      symbol,
      exchange: isUs ? 'US / Global' : (symbol.startsWith('BSE:') || symbol.endsWith('.BO')) ? 'BSE' : (MarketData.exchangeFor ? MarketData.exchangeFor(symbol) : 'NSE'),
      provider: stockHist?.source || 'Yahoo Finance / Public Research',
      dataClassification: 'DELAYED_EOD_PUBLIC_RESEARCH',
      barsCount: sliceBars.length,
      tariffVersion: isUs ? 'US equity ($ currency, zero Indian STT assumption)' : Cost.NSE_DELIVERY_TARIFF.version,
      retrievedAt: stockHist?.fetchedAt || new Date(now).toISOString(),
    },
    chartBars,
    benchmarkChart: Basis.adjusted(benchBars).bars.slice(-260).map((b) => ({ t: b.t, c: b.c })),
  };
}

module.exports = {
  buildSignalAndLevelsAt,
  analyzeBreakoutCandidate,
  formatScanRow,
  analyzeFromHistories,
};
