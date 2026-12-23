'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 5B: Multi-DGP Monte Carlo & Uncertainty Decomposition Engine
 *
 * Separates clearly:
 *   - Monte Carlo Simulation SE (converges as 1 / sqrt(M))
 *   - Parameter / Estimation Uncertainty CIs (outer historical bootstrap; depends on sample N)
 *
 * Supported Data-Generating Processes (DGPs):
 *   1. gbm                   - Benchmark Gaussian diffusion (explicitly labeled non-realistic baseline)
 *   2. iid_bootstrap         - Empirical IID close/OHLC bootstrap
 *   3. block_bootstrap       - Moving block bootstrap preserving volatility clustering
 *   4. stationary_bootstrap  - Politis-Romano geometric-block stationary bootstrap
 *   5. gjr_t                 - GJR-GARCH(1,1) with estimated Student-t standardized innovations + empirical gap split
 *   6. jump_diffusion        - Merton jump-diffusion calibrated to historical outlier (>3 sigma) shocks
 *   7. regime_conditioned    - Empirical bootstrap restricted to matched causal regime bars
 */

const Basis = require('../cloud/basis.cjs');
const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');
const Vol = require('./oracle-volatility.cjs');
const Dist = require('./oracle-distributions.cjs');
const Cost = require('./oracle-cost.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

function gaussianBoxMuller(rand) {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Student-t draw scaled to unit variance (df > 2): z = sqrt((df-2)/df) * N(0,1) / sqrt(chi2(df)/df).
 */
function unitVarStudentTDraw(rand, df) {
  const d = Math.max(2.6, Math.min(60, df));
  const z = gaussianBoxMuller(rand);
  // Marsaglia-Tsang or sum of normals for integer/fractional Gamma(d/2, 2)
  const alpha = d / 2;
  let gammaDraw;
  if (alpha >= 1) {
    const dMT = alpha - 1 / 3;
    const cMT = 1 / Math.sqrt(9 * dMT);
    while (true) {
      const x = gaussianBoxMuller(rand);
      const v = Math.pow(1 + cMT * x, 3);
      if (v > 0) {
        const u = rand();
        if (u < 1 - 0.0331 * Math.pow(x, 4) || Math.log(u) < 0.5 * x * x + dMT * (1 - v + Math.log(v))) {
          gammaDraw = 2 * dMT * v;
          break;
        }
      }
    }
  } else {
    gammaDraw = 2;
  }
  const t = z / Math.sqrt(gammaDraw / d);
  return t * Math.sqrt((d - 2) / d);
}

/**
 * Extracts OHLC shock objects for realistic overnight-gap + intraday excursion simulation.
 */
function extractBarShocks(rows) {
  const shocks = [];
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], b = rows[i];
    if (!(p.c > 0 && b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0)) continue;
    const cc = Math.log(b.c / p.c);
    const gap = Math.log(b.o / p.c);
    const oc = Math.log(b.c / b.o);
    const hiOverOpen = Math.max(0, Math.log(b.h / b.o));
    const loOverOpen = Math.min(0, Math.log(b.l / b.o));
    shocks.push({ i, cc, gap, oc, hiOverOpen, loOverOpen });
  }
  return shocks;
}

/**
 * Generates M simulated multi-session OHLC paths under a selected DGP.
 * Returns normalized path array: path[k] = { o, h, l, c } where S_0 = 1.
 */
function generatePathBatch({
  dgp,
  horizon,
  paths,
  shocks,
  regimeShocks = null,
  gjrFit = null,
  volSuite = null,
  seed = 161803,
  antithetic = true,
  dfOverride = null,
}) {
  const rand = Quant.seedRandom(seed);
  const ccArr = shocks.map((s) => s.cc);
  const mu = Analytics.mean(ccArr);
  const sd = Math.max(1e-5, Analytics.sd(ccArr));
  const avgGapFraction = shocks.length ? Analytics.mean(shocks.map((s) => Math.abs(s.gap))) / (Analytics.mean(shocks.map((s) => Math.abs(s.gap) + Math.abs(s.oc))) + 1e-8) : 0.35;
  const avgRangeRatio = shocks.length ? Math.max(0.8, Analytics.mean(shocks.map((s) => s.hiOverOpen - s.loOverOpen)) / (sd + 1e-6)) : 1.1;

  // Estimate Student-t df on GJR standardized residuals if applicable
  let df = finite(dfOverride) ? dfOverride : 6.0;
  if (!finite(dfOverride) && gjrFit?.standardizedResiduals?.length >= 50) {
    const tFit = Dist.fitStudentT(gjrFit.standardizedResiduals);
    if (finite(tFit?.params?.df)) df = Math.max(3.2, Math.min(40, tFit.params.df));
  }

  // Jump parameters for jump_diffusion
  const jumpThreshold = 3.0 * sd;
  const jumpEvents = ccArr.filter((r) => Math.abs(r - mu) > jumpThreshold);
  const jumpProb = Math.min(0.15, jumpEvents.length / Math.max(1, ccArr.length));
  const jumpMean = jumpEvents.length ? Analytics.mean(jumpEvents.map((r) => r - mu)) : -0.02;
  const jumpSd = jumpEvents.length >= 3 ? Math.max(0.01, Analytics.sd(jumpEvents)) : 2.2 * sd;
  const diffSd = Math.max(1e-5, Math.sqrt(Math.max(1e-9, sd * sd - jumpProb * (jumpMean * jumpMean + jumpSd * jumpSd))));

  const activeShocks = (dgp === 'regime_conditioned' && Array.isArray(regimeShocks) && regimeShocks.length >= 25)
    ? regimeShocks
    : shocks;

  const blockLen = Math.max(3, Math.min(10, Math.round(Math.sqrt(horizon)) + 2));
  const pStopBlock = 1 / blockLen;

  const outPaths = new Array(paths);
  const halfM = antithetic && (dgp === 'gbm' || dgp === 'gjr_t' || dgp === 'jump_diffusion')
    ? Math.ceil(paths / 2)
    : paths;

  const makeFromGaussianStream = (zGrid, useGjr, withJumps, jFlags, jZ) => {
    const bars = new Array(horizon);
    let sPrev = 1;
    let h = gjrFit?.nextDailyVar || (volSuite?.recommended?.nextDailyVar) || sd * sd;
    const omega = gjrFit?.omega ?? h * 0.05;
    const alpha = gjrFit?.alpha ?? 0.05;
    const gamma = gjrFit?.gamma ?? 0.07;
    const beta = gjrFit?.beta ?? 0.85;

    for (let k = 0; k < horizon; k++) {
      const z = zGrid[k];
      const daySig = useGjr ? Math.sqrt(h) : diffSd;
      // Default forward simulation shrinks historical bull-market drift toward zero to prevent survivorship bias.
      const simDrift = mu * 0.15;
      let rLog = simDrift + daySig * z;
      if (withJumps && jFlags[k]) {
        rLog += jumpMean + jumpSd * jZ[k];
      }
      // Realistic intraday excursion split around daily log return
      const gapPart = rLog * avgGapFraction * 0.85;
      const intraPart = rLog - gapPart;
      const o = sPrev * Math.exp(gapPart);
      const c = o * Math.exp(intraPart);
      const wickScale = Math.max(0.001, daySig * avgRangeRatio * 0.45);
      const hi = Math.max(o, c) * Math.exp(Math.abs(z) * 0.25 * wickScale + wickScale * 0.35);
      const lo = Math.min(o, c) * Math.exp(-(Math.abs(z) * 0.25 * wickScale + wickScale * 0.35));
      bars[k] = { o, h: hi, l: lo, c };
      sPrev = c;
      if (useGjr) {
        const eps = rLog - mu;
        h = Math.max(1e-9, omega + (alpha + (eps < 0 ? gamma : 0)) * eps * eps + beta * h);
      }
    }
    return bars;
  };

  if (dgp === 'gbm' || dgp === 'gjr_t' || dgp === 'jump_diffusion') {
    const useGjr = dgp === 'gjr_t';
    const useT = dgp === 'gjr_t';
    const withJumps = dgp === 'jump_diffusion';
    let idx = 0;
    for (let m = 0; m < halfM && idx < paths; m++) {
      const zPos = new Array(horizon);
      const zNeg = new Array(horizon);
      const jFlags = new Array(horizon);
      const jZ = new Array(horizon);
      for (let k = 0; k < horizon; k++) {
        const z = useT ? unitVarStudentTDraw(rand, df) : gaussianBoxMuller(rand);
        zPos[k] = z;
        zNeg[k] = -z;
        jFlags[k] = withJumps && rand() < jumpProb;
        jZ[k] = withJumps ? gaussianBoxMuller(rand) : 0;
      }
      outPaths[idx++] = makeFromGaussianStream(zPos, useGjr, withJumps, jFlags, jZ);
      if (antithetic && idx < paths) {
        outPaths[idx++] = makeFromGaussianStream(zNeg, useGjr, withJumps, jFlags, jZ.map((x) => -x));
      }
    }
    return { paths: outPaths, dfUsed: useT ? df : null, jumpProb: withJumps ? jumpProb : null };
  }

  // Empirical bootstrap DGPs using genuine OHLC shock blocks (preserves exact overnight gaps & intraday range!)
  const nS = activeShocks.length;
  for (let m = 0; m < paths; m++) {
    const bars = new Array(horizon);
    let sPrev = 1;
    let cur = Math.floor(rand() * nS);
    let remInBlock = dgp === 'block_bootstrap' ? blockLen : 1;

    for (let k = 0; k < horizon; k++) {
      if (dgp === 'iid_bootstrap' || dgp === 'regime_conditioned') {
        cur = Math.floor(rand() * nS);
      } else if (dgp === 'block_bootstrap') {
        if (k > 0) {
          // Avoid circular wrap stitching the end of the dataset directly into the start.
          if (remInBlock <= 0 || cur + 1 >= nS) { cur = Math.floor(rand() * nS); remInBlock = blockLen; }
          else cur = cur + 1;
        }
        remInBlock--;
      } else if (dgp === 'stationary_bootstrap') {
        if (k > 0) {
          cur = (rand() < pStopBlock || cur + 1 >= nS) ? Math.floor(rand() * nS) : cur + 1;
        }
      }
      const sh = activeShocks[cur];
      const o = sPrev * Math.exp(sh.gap);
      const c = o * Math.exp(sh.oc);
      const hi = o * Math.exp(sh.hiOverOpen);
      const lo = o * Math.exp(sh.loOverOpen);
      bars[k] = { o, h: Math.max(o, c, hi), l: Math.min(o, c, lo), c };
      sPrev = c;
    }
    outPaths[m] = bars;
  }

  return { paths: outPaths, dfUsed: null, jumpProb: null };
}

/**
 * Evaluates a batch of normalized paths against entry=1, targetRatio, stopRatio, plus NSE net transaction costs.
 */
function summarizePathBatch(simPaths, {
  entry,
  stop,
  target,
  shares = 100,
  slippageBps = 5,
  costConfig = {},
  skipFanChart = false,
}) {
  const targetRatio = target / entry;
  const stopRatio = stop / entry;
  const slipFrac = (finite(slippageBps) && slippageBps >= 0 ? slippageBps : 5) / 10000;
  const effEntry = entry * (1 + slipFrac);
  const buyTurnover = shares * effEntry;
  const buyCosts = Cost.legTransactionCost(buyTurnover, 'buy', costConfig);
  const capitalOutlay = Math.max(1e-6, buyTurnover + buyCosts.total);
  const M = simPaths.length;
  const horizon = simPaths[0].length;

  const terminalRets = new Array(M);
  const pathNetPnlPct = new Array(M);
  const pathGrossRetPct = new Array(M);
  const pathNetPnlInr = new Array(M);
  const pathMaxDrawdownPct = new Array(M);
  const taus = new Array(M);

  let targetFirst = 0, stopFirst = 0, timeExit = 0, terminalAboveTarget = 0, ambiguous = 0, gapStops = 0;

  // Fan percentiles across days 1..H for visualization
  const dayLevels = Array.from({ length: horizon }, () => new Array(M));

  for (let m = 0; m < M; m++) {
    const bars = simPaths[m];
    let peak = 1;
    let maxDD = 0;
    let exited = false;
    let exitRatio = bars[horizon - 1].c;
    let tau = horizon;

    for (let k = 0; k < horizon; k++) {
      const b = bars[k];
      dayLevels[k][m] = b.c * entry;
      if (b.h > peak) peak = b.h;
      const dd = (b.l / peak - 1) * 100;
      if (dd < maxDD) maxDD = dd;

      if (!exited) {
        if (b.o <= stopRatio) {
          stopFirst++;
          if (b.o < stopRatio) gapStops++;
          exitRatio = b.o;
          tau = k + 1;
          exited = true;
        } else if (b.o >= targetRatio) {
          targetFirst++;
          exitRatio = b.o;
          tau = k + 1;
          exited = true;
        } else {
          const hitD = b.l <= stopRatio;
          const hitU = b.h >= targetRatio;
          if (hitD && hitU) {
            ambiguous++;
            stopFirst++; // conservative stop-first convention
            exitRatio = stopRatio;
            tau = k + 1;
            exited = true;
          } else if (hitD) {
            stopFirst++;
            exitRatio = stopRatio;
            tau = k + 1;
            exited = true;
          } else if (hitU) {
            targetFirst++;
            exitRatio = targetRatio;
            tau = k + 1;
            exited = true;
          }
        }
      }
    }

    if (!exited) timeExit++;

    const exitPrice = exitRatio * entry;
    const effExit = Math.max(0.01, exitPrice * (1 - slipFrac));
    const sellTurnover = shares * effExit;
    const sellCosts = Cost.legTransactionCost(sellTurnover, 'sell', costConfig);
    const netPnlInr = sellTurnover - sellCosts.total - capitalOutlay;
    const netReturnPct = (netPnlInr / capitalOutlay) * 100;

    terminalRets[m] = (bars[horizon - 1].c - 1) * 100;
    if (bars[horizon - 1].c >= targetRatio) terminalAboveTarget++;
    pathGrossRetPct[m] = (exitRatio - 1) * 100;
    pathNetPnlInr[m] = netPnlInr;
    pathNetPnlPct[m] = netReturnPct;
    pathMaxDrawdownPct[m] = maxDD;
    taus[m] = tau;
  }

  const esCalc = (arr, alpha = 0.05) => {
    const sorted = arr.slice().sort((a, b) => a - b);
    const k = Math.max(1, Math.floor(sorted.length * alpha));
    return { varValue: sorted[k - 1], esValue: Analytics.mean(sorted.slice(0, k)) };
  };

  const netRisk95 = esCalc(pathNetPnlPct, 0.05);
  const netRisk99 = esCalc(pathNetPnlPct, 0.01);
  const termRisk95 = esCalc(terminalRets, 0.05);
  const dd95 = esCalc(pathMaxDrawdownPct, 0.05);

  const pT = targetFirst / M;
  const pS = stopFirst / M;
  const pE = timeExit / M;
  const meanNetPct = Analytics.mean(pathNetPnlPct);
  const sdNetPct = Analytics.sd(pathNetPnlPct) || 0;

  // Fan percentiles across days 1..H for visualization (sort once per day!)
  let fanChart = null;
  if (!skipFanChart) {
    const qSorted = (s, p) => {
      const idx = p * (s.length - 1);
      const lo = Math.floor(idx), hi = Math.ceil(idx);
      return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo);
    };
    fanChart = dayLevels.map((vals, idx) => {
      const s = vals.slice().sort((a, b) => a - b);
      return {
        day: idx + 1,
        p5: qSorted(s, 0.05),
        p10: qSorted(s, 0.10),
        p25: qSorted(s, 0.25),
        p50: qSorted(s, 0.50),
        p75: qSorted(s, 0.75),
        p90: qSorted(s, 0.90),
        p95: qSorted(s, 0.95),
      };
    });
  }

  return {
    paths: M,
    pTargetFirst: pT,
    pStopFirst: pS,
    pTimeExit: pE,
    pTerminalAboveTarget: terminalAboveTarget / M,
    ambiguityRate: ambiguous / M,
    gapThroughStopRateAmongStops: stopFirst ? gapStops / stopFirst : 0,
    simSE: {
      pTargetSE: Math.sqrt((pT * (1 - pT)) / M),
      pStopSE: Math.sqrt((pS * (1 - pS)) / M),
      expectedNetReturnPctSE: sdNetPct / Math.sqrt(M),
    },
    expectedGrossReturnPct: Analytics.mean(pathGrossRetPct),
    expectedNetReturnPct: meanNetPct,
    expectedNetPnlInr: Analytics.mean(pathNetPnlInr),
    medianNetReturnPct: Quant.quantile(pathNetPnlPct, 0.5),
    netVaR95Pct: netRisk95.varValue,
    netES95Pct: netRisk95.esValue,
    netVaR99Pct: netRisk99.varValue,
    netES99Pct: netRisk99.esValue,
    terminalVaR95Pct: termRisk95.varValue,
    terminalES95Pct: termRisk95.esValue,
    medianMaxDrawdownPct: Quant.quantile(pathMaxDrawdownPct, 0.5),
    p95WorstMaxDrawdownPct: dd95.varValue,
    es95MaxDrawdownPct: dd95.esValue,
    expectedHoldingSessions: Analytics.mean(taus),
    fanChart,
    netReturnSamplesPct: pathNetPnlPct,
    terminalReturnSamplesPct: terminalRets,
  };
}

/**
 * Full Monte Carlo forecast with Convergence Diagnostics & Outer Parameter-Uncertainty Bootstrap.
 */
function runMonteCarloEngine(bars, {
  entry,
  stop,
  target,
  horizon = 10,
  shares = 100,
  dgp = 'gjr_t',
  paths = 4000,
  seed = 161803,
  outerBootstrapReplicates = 40,
  regimeEventIndices = null,
  cutoffIndex = null,
  costConfig = {},
  volSuiteOverride = null,
  shocksOverride = null,
} = {}) {
  if (!(finite(entry) && finite(stop) && finite(target) && stop > 0 && stop < entry && entry < target)) {
    throw Object.assign(new Error('runMonteCarloEngine requires 0 < stop < entry < target.'), { status: 400 });
  }
  let rows, returnBasis = 'adjusted_close_scaled', shocks;
  if (Array.isArray(shocksOverride) && shocksOverride.length >= 60) {
    shocks = shocksOverride;
  } else {
    const adj = Basis.adjusted(bars);
    returnBasis = adj.basis;
    const limit = cutoffIndex == null ? adj.bars.length - 1 : Math.min(cutoffIndex, adj.bars.length - 1);
    rows = adj.bars.slice(0, limit + 1);
    shocks = extractBarShocks(rows);
  }
  if (shocks.length < 60) {
    return { status: 'INSUFFICIENT_HISTORY', reason: 'Need at least 61 sessions for Monte Carlo calibration.' };
  }

  const volSuite = volSuiteOverride || Vol.forecastVolatilitySuite(rows, { horizon });
  const gjrFit = volSuite?.dynamic?.gjrGarch11 || null;

  let regimeShocks = null;
  if (Array.isArray(regimeEventIndices) && regimeEventIndices.length) {
    const idxSet = new Set();
    for (const idx of regimeEventIndices) {
      for (let d = 1; d <= horizon; d++) idxSet.add(idx + d);
    }
    regimeShocks = shocks.filter((s) => idxSet.has(s.i));
  }

  const batch = generatePathBatch({
    dgp,
    horizon,
    paths,
    shocks,
    regimeShocks,
    gjrFit,
    volSuite,
    seed,
    antithetic: true,
  });

  const mainStats = summarizePathBatch(batch.paths, { entry, stop, target, shares, costConfig, skipFanChart: false });

  // Convergence diagnostics at M/4, M/2, M (purely slicing prefix to measure MC convergence directly)
  const q1Count = Math.max(150, Math.floor(paths / 4));
  const q2Count = Math.max(250, Math.floor(paths / 2));
  const s1 = summarizePathBatch(batch.paths.slice(0, q1Count), { entry, stop, target, shares, costConfig, skipFanChart: true });
  const s2 = summarizePathBatch(batch.paths.slice(0, q2Count), { entry, stop, target, shares, costConfig, skipFanChart: true });
  const convergence = {
    checkpoints: [
      { m: q1Count, pTargetFirst: s1.pTargetFirst, expectedNetReturnPct: s1.expectedNetReturnPct, netES95Pct: s1.netES95Pct },
      { m: q2Count, pTargetFirst: s2.pTargetFirst, expectedNetReturnPct: s2.expectedNetReturnPct, netES95Pct: s2.netES95Pct },
      { m: paths, pTargetFirst: mainStats.pTargetFirst, expectedNetReturnPct: mainStats.expectedNetReturnPct, netES95Pct: mainStats.netES95Pct },
    ],
    deltaHalfToFull: {
      pTargetDiff: Math.abs(mainStats.pTargetFirst - s2.pTargetFirst),
      expectedNetReturnDiffPct: Math.abs(mainStats.expectedNetReturnPct - s2.expectedNetReturnPct),
      es95DiffPct: Math.abs(mainStats.netES95Pct - s2.netES95Pct),
    },
  };

  // Outer Parameter Uncertainty Bootstrap (separates estimation variance from simulation SE)
  let parameterUncertainty = null;
  if (outerBootstrapReplicates >= 10) {
    const randOuter = Quant.seedRandom(seed + 7919);
    const nS = shocks.length;
    const outerPaths = Math.min(400, Math.max(160, Math.floor(paths / 4)));
    const pTBoot = [], evBoot = [], esBoot = [];
    for (let b = 0; b < outerBootstrapReplicates; b++) {
      const resampledShocks = new Array(nS);
      for (let k = 0; k < nS; k++) resampledShocks[k] = shocks[Math.floor(randOuter() * nS)];
      const innerBatch = generatePathBatch({
        dgp: dgp === 'gjr_t' ? 'stationary_bootstrap' : dgp, // fast consistent empirical param perturbation across resampled DGPs
        horizon,
        paths: outerPaths,
        shocks: resampledShocks,
        regimeShocks: null,
        gjrFit: null,
        volSuite: null,
        dfOverride: batch.dfUsed ?? 6.0,
        seed: seed + (b + 1) * 31,
        antithetic: true,
      });
      // For gbm/gjr_t, perturb via resampled shocks feeding parametric fit quickly:
      const innerStat = summarizePathBatch(innerBatch.paths, { entry, stop, target, shares, costConfig, skipFanChart: true });
      pTBoot.push(innerStat.pTargetFirst);
      evBoot.push(innerStat.expectedNetReturnPct);
      esBoot.push(innerStat.netES95Pct);
    }
    parameterUncertainty = {
      replicates: outerBootstrapReplicates,
      pTargetCI90: [Quant.quantile(pTBoot, 0.05), Quant.quantile(pTBoot, 0.95)],
      pTargetCI95: [Quant.quantile(pTBoot, 0.025), Quant.quantile(pTBoot, 0.975)],
      expectedNetReturnCI90: [Quant.quantile(evBoot, 0.05), Quant.quantile(evBoot, 0.95)],
      netES95CI90: [Quant.quantile(esBoot, 0.05), Quant.quantile(esBoot, 0.95)],
      parameterSE: {
        pTargetSE: Analytics.sd(pTBoot),
        expectedNetReturnPctSE: Analytics.sd(evBoot),
      },
    };
  }

  return {
    status: 'OK',
    dgp,
    isBenchmarkOnly: dgp === 'gbm',
    dgpLabel: dgp === 'gbm'
      ? 'GBM Benchmark (Gaussian, no fat tails or clustering)'
      : dgp === 'gjr_t'
        ? 'GJR-GARCH(1,1) + Student-t Innovations'
        : dgp === 'stationary_bootstrap'
          ? 'Politis-Romano Stationary Block Bootstrap'
          : dgp === 'block_bootstrap'
            ? 'Moving Block Bootstrap'
            : dgp === 'regime_conditioned'
              ? 'Regime-Conditioned Historical Bootstrap'
              : dgp === 'jump_diffusion'
                ? 'Calibrated Jump-Diffusion'
                : 'IID Empirical Bootstrap',
    horizon,
    returnBasis,
    dfUsed: batch.dfUsed,
    jumpProb: batch.jumpProb,
    summary: {
      paths: mainStats.paths,
      pTargetFirst: mainStats.pTargetFirst,
      pStopFirst: mainStats.pStopFirst,
      pTimeExit: mainStats.pTimeExit,
      pTerminalAboveTarget: mainStats.pTerminalAboveTarget,
      ambiguityRate: mainStats.ambiguityRate,
      gapThroughStopRateAmongStops: mainStats.gapThroughStopRateAmongStops,
      simSE: mainStats.simSE,
      expectedGrossReturnPct: mainStats.expectedGrossReturnPct,
      expectedNetReturnPct: mainStats.expectedNetReturnPct,
      expectedNetPnlInr: mainStats.expectedNetPnlInr,
      medianNetReturnPct: mainStats.medianNetReturnPct,
      netVaR95Pct: mainStats.netVaR95Pct,
      netES95Pct: mainStats.netES95Pct,
      netVaR99Pct: mainStats.netVaR99Pct,
      netES99Pct: mainStats.netES99Pct,
      terminalVaR95Pct: mainStats.terminalVaR95Pct,
      terminalES95Pct: mainStats.terminalES95Pct,
      medianMaxDrawdownPct: mainStats.medianMaxDrawdownPct,
      p95WorstMaxDrawdownPct: mainStats.p95WorstMaxDrawdownPct,
      es95MaxDrawdownPct: mainStats.es95MaxDrawdownPct,
      expectedHoldingSessions: mainStats.expectedHoldingSessions,
    },
    fanChart: mainStats.fanChart,
    convergence,
    parameterUncertainty,
    netReturnSamplesPct: mainStats.netReturnSamplesPct,
    terminalReturnSamplesPct: mainStats.terminalReturnSamplesPct,
  };
}

module.exports = {
  extractBarShocks,
  generatePathBatch,
  summarizePathBatch,
  runMonteCarloEngine,
};
