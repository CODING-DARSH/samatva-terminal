'use strict';

/**
 * EQUORA PROJECT SINGULARITY — Phase 4: Purged Walk-Forward ML Research Laboratory
 *
 * Non-negotiable controls:
 *   - Strict chronological purged expanding walk-forward CV (zero random splits; embargo = H + 2 sessions)
 *   - In-fold-only feature scaling (zero mean/sd leakage across test boundaries)
 *   - Explicit comparison against causal Climatology baseline
 *   - Post-cost OOS evaluation (NSE ~24 bps statutory round-trip drag subtracted)
 *   - Automatic REJECTED_NO_OOS_EDGE gating when complex models fail to beat baseline out-of-sample
 */

const Basis = require('../cloud/basis.cjs');
const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-25, Math.min(25, z))));

const FEATURE_NAMES = ['emaTrendDist', 'mom21', 'zScore20', 'vol21', 'rsiCentered', 'rvolLog', 'relStrength21'];

/**
 * Extracts strictly causal feature vectors paired with strictly future H-session forward return targets.
 */
function buildCausalFeatureDataset(bars, benchmarkBars = [], { horizon = 10, cutoffIndex = null } = {}) {
  const adj = Basis.adjusted(bars);
  const limit = cutoffIndex == null ? adj.bars.length - 1 : Math.min(cutoffIndex, adj.bars.length - 1);
  const rows = adj.bars.slice(0, limit + 1);
  if (rows.length < 240) return { status: 'INSUFFICIENT_HISTORY', rowsCount: rows.length };

  const feat = Quant.features(rows);
  const benchAdj = benchmarkBars?.length ? Basis.adjusted(benchmarkBars).bars : [];
  const benchmarkFeature=benchAdj.length>0;
  const featureNames=benchmarkFeature?FEATURE_NAMES:FEATURE_NAMES.slice(0,-1);
  const dayKey = (t) => new Date(t + 19800000).toISOString().slice(0, 10);
  const benchMap = new Map(benchAdj.map(b=>[dayKey(b.t),b.c]));

  const samples = [];
  for (let i = 200; i < rows.length; i++) {
    const f = feat[i];
    if (!(finite(f.ema50) && finite(f.ema200) && finite(f.c) && f.c > 0 && finite(f.atrPercent) && finite(f.z20) && finite(f.rsi)&&finite(f.rvol)&&f.rvol>0)) continue;

    // 21d rolling realized vol strictly over [i-20..i]
    const rets21 = [];
    for (let j = i - 20; j <= i; j++) {
      if (rows[j - 1].c > 0) rets21.push(Math.log(rows[j].c / rows[j - 1].c));
    }
    const vol21 = rets21.length >= 15 ? Analytics.sd(rets21) * Math.sqrt(252) * 100 : null;
    if (!finite(vol21)) continue;

    const mom21 = (f.c / rows[i - 21].c - 1) * 100;
    const x = [
      ((f.c / f.ema50) - 1) * 100,
      mom21,
      Math.max(-4, Math.min(4, f.z20)),
      vol21,
      (f.rsi - 50) / 10,
      Math.log(f.rvol),
    ];
    if(benchmarkFeature){
      const current=benchMap.get(dayKey(f.t)),past=benchMap.get(dayKey(rows[i-21].t));
      if(!(Number.isFinite(current)&&current>0&&Number.isFinite(past)&&past>0))continue;
      x.push(mom21-(current/past-1)*100);
    }

    const hasFuture = i + horizon < rows.length;
    const fwdGrossPct = hasFuture ? ((rows[i + horizon].c / f.c) - 1) * 100 : null;
    // NSE delivery friction benchmark (~0.24% round-trip statutory + slippage)
    const fwdNetPct = hasFuture ? (fwdGrossPct - 0.24) : null;
    samples.push({
      i,
      date: dayKey(f.t),
      x,
      hasFuture,
      yReturnPct: fwdNetPct,
      yBinary: hasFuture ? (fwdNetPct > 0 ? 1 : 0) : null,
    });
  }

  return {
    status: 'OK',
    returnBasis: adj.basis,
    horizon,
    featureNames,
    omittedFeatures:benchmarkFeature?[]:['relStrength21'],
    samples,
  };
}

function fitScaler(X) {
  const n = X.length, p = X[0].length;
  const mean = Array(p).fill(0);
  const sd = Array(p).fill(1);
  for (let j = 0; j < p; j++) {
    const col = X.map((r) => r[j]);
    mean[j] = Analytics.mean(col);
    sd[j] = Math.max(1e-6, Analytics.sd(col));
  }
  return { mean, sd };
}

function transformX(X, scaler) {
  return X.map((row) => row.map((v, j) => Math.max(-5, Math.min(5, (v - scaler.mean[j]) / scaler.sd[j]))));
}

/**
 * L2 Regularized Logistic Regression via damped gradient descent.
 */
function fitRidgeLogistic(Xs, y, { l2 = 2.0, steps = 55, lr = 0.25 } = {}) {
  const n = Xs.length, p = Xs[0].length;
  const meanY = Math.max(0.05, Math.min(0.95, Analytics.mean(y)));
  let bias = Math.log(meanY / (1 - meanY));
  const w = new Float64Array(p);
  const gW = new Float64Array(p);
  const invN = 1 / n;
  const l2N = l2 / n;

  for (let it = 0; it < steps; it++) {
    let gB = 0;
    gW.fill(0);
    for (let i = 0; i < n; i++) {
      const row = Xs[i];
      let z = bias;
      for (let j = 0; j < p; j++) z += w[j] * row[j];
      const pred = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
      const err = pred - y[i];
      gB += err;
      for (let j = 0; j < p; j++) gW[j] += err * row[j];
    }
    bias -= lr * (gB * invN);
    for (let j = 0; j < p; j++) {
      w[j] -= lr * (gW[j] * invN + l2N * w[j]);
    }
  }

  const wArr = Array.from(w);
  return {
    weights: wArr,
    bias,
    predictProba: (XsTest) => XsTest.map((row) => {
      let z = bias;
      for (let j = 0; j < p; j++) z += wArr[j] * row[j];
      return Math.max(0.02, Math.min(0.98, sigmoid(z)));
    }),
  };
}

/**
 * Exact closed-form Ridge Linear Regression via Gaussian elimination on p x p normal system.
 */
function fitRidgeLinear(Xs, yRets, l2 = 12.0) {
  const n = Xs.length, p = Xs[0].length;
  const meanY = Analytics.mean(yRets);
  const A = Array.from({ length: p }, () => Array(p).fill(0));
  const b = Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    const dy = yRets[i] - meanY;
    for (let j = 0; j < p; j++) {
      b[j] += Xs[i][j] * dy;
      for (let k = 0; k < p; k++) A[j][k] += Xs[i][j] * Xs[i][k];
    }
  }
  for (let j = 0; j < p; j++) A[j][j] += l2;

  // Gauss-Jordan solver on small p=7 matrix
  const M = A.map((row, r) => [...row, b[r]]);
  for (let col = 0; col < p; col++) {
    let piv = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const div = Math.abs(M[col][col]) > 1e-12 ? M[col][col] : 1e-12;
    for (let k = col; k <= p; k++) M[col][k] /= div;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let k = col; k <= p; k++) M[r][k] -= f * M[col][k];
    }
  }
  const w = M.map((row) => row[p]);
  return {
    weights: w,
    bias: meanY,
    predict: (XsTest) => XsTest.map((row) => meanY + row.reduce((s, v, j) => s + v * w[j], 0)),
  };
}

/**
 * Gradient Boosted Depth-1 Stump Ensemble optimizing regularized binomial log-loss.
 */
function fitGbdtStumps(Xs, y, { trees = 10, lr = 0.12, l2Leaf = 10 } = {}) {
  const n = Xs.length, p = Xs[0].length;
  const baseP = Math.max(0.05, Math.min(0.95, Analytics.mean(y)));
  const initScore = Math.log(baseP / (1 - baseP));
  const fScores = new Float64Array(n).fill(initScore);
  const cols = Array.from({ length: p }, (_, j) => {
    const col = new Float64Array(n);
    for (let i = 0; i < n; i++) col[i] = Xs[i][j];
    return col;
  });
  const g = new Float64Array(n);
  const h = new Float64Array(n);
  const ths = [-1.5, -0.75, 0, 0.75, 1.5];
  const stumps = [];

  for (let m = 0; m < trees; m++) {
    let gTot = 0, hTot = 0;
    for (let i = 0; i < n; i++) {
      const z = fScores[i];
      const pr = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
      const gi = pr - y[i];
      const hi = Math.max(1e-4, pr * (1 - pr));
      g[i] = gi;
      h[i] = hi;
      gTot += gi;
      hTot += hi;
    }

    let bestGain = -Infinity;
    let bestStump = null;

    for (let j = 0; j < p; j++) {
      const col = cols[j];
      for (let tIdx = 0; tIdx < 5; tIdx++) {
        const th = ths[tIdx];
        let gL = 0, hL = 0;
        for (let i = 0; i < n; i++) {
          if (col[i] <= th) { gL += g[i]; hL += h[i]; }
        }
        const gR = gTot - gL, hR = hTot - hL;
        if (hL < 0.2 || hR < 0.2) continue;
        const wL = -gL / (hL + l2Leaf);
        const wR = -gR / (hR + l2Leaf);
        const gain = 0.5 * ((gL * gL) / (hL + l2Leaf) + (gR * gR) / (hR + l2Leaf));
        if (gain > bestGain) {
          bestGain = gain;
          bestStump = { featureIdx: j, threshold: th, leftVal: wL * lr, rightVal: wR * lr };
        }
      }
    }

    if (!bestStump) break;
    stumps.push(bestStump);
    const bCol = cols[bestStump.featureIdx];
    const bTh = bestStump.threshold, lVal = bestStump.leftVal, rVal = bestStump.rightVal;
    for (let i = 0; i < n; i++) {
      fScores[i] += bCol[i] <= bTh ? lVal : rVal;
    }
  }

  return {
    initScore,
    stumps,
    predictProba: (XsTest) => XsTest.map((row) => {
      let s = initScore;
      for (const st of stumps) s += row[st.featureIdx] <= st.threshold ? st.leftVal : st.rightVal;
      return Math.max(0.02, Math.min(0.98, sigmoid(s)));
    }),
  };
}

/**
 * Unsupervised deterministic K=3 Market Regime Clustering (fit exclusively on causal training data).
 */
function fitKMeansRegimes(Xs, k = 3) {
  const idxFeatures = [0, 1, 3]; // emaTrendDist, mom21, vol21
  const pts = Xs.map((r) => idxFeatures.map((idx) => r[idx]));
  // Deterministic quantile-sorted seeding along vol & trend
  let centroids = [
    [-1.2, -1.0, 1.0],
    [0.0, 0.0, 0.0],
    [1.2, 1.0, -0.5],
  ];
  const distSq = (a, b) => a.reduce((s, v, idx) => s + (v - b[idx]) ** 2, 0);

  let assign = Array(pts.length).fill(1);
  for (let iter = 0; iter < 15; iter++) {
    assign = pts.map((pt) => {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = distSq(pt, centroids[c]);
        if (d < bestD) { bestD = d; best = c; }
      }
      return best;
    });
    const nextC = Array.from({ length: k }, (_, c) => {
      const grp = pts.filter((_, i) => assign[i] === c);
      if (!grp.length) return centroids[c];
      return [0, 1, 2].map((d) => Analytics.mean(grp.map((g) => g[d])));
    });
    centroids = nextC;
  }

  const predictCluster = (XsTest) => XsTest.map((r) => {
    const pt = idxFeatures.map((idx) => r[idx]);
    let best = 0, bestD = Infinity;
    for (let c = 0; c < k; c++) {
      const d = distSq(pt, centroids[c]);
      if (d < bestD) { bestD = d; best = c; }
    }
    return { cluster: best, anomalyDistance: Math.sqrt(bestD) };
  });

  return { centroids, trainAssign: assign, predictCluster };
}

/**
 * Population Stability Index (PSI) between training & test scaled feature distributions (concept/covariate shift).
 */
function computePSI(trainCol, testCol) {
  const edges = [-Infinity, -1.5, -0.75, 0, 0.75, 1.5, Infinity];
  let psi = 0;
  for (let b = 0; b < edges.length - 1; b++) {
    const pTrain = Math.max(0.01, trainCol.filter((v) => v > edges[b] && v <= edges[b + 1]).length / trainCol.length);
    const pTest = Math.max(0.01, testCol.filter((v) => v > edges[b] && v <= edges[b + 1]).length / testCol.length);
    psi += (pTest - pTrain) * Math.log(pTest / pTrain);
  }
  return psi;
}

function runPurgedMLResearch(bars, benchmarkBars = [], { horizon = 10, fastEdge = false } = {}) {
  const ds = buildCausalFeatureDataset(bars, benchmarkBars, { horizon });
  if (ds.status !== 'OK') return ds;

  const labeled = ds.samples.filter((s) => s.hasFuture);
  const latestSample = ds.samples.at(-1);
  if (labeled.length < 320) {
    return { status: 'INSUFFICIENT_HISTORY', labeledSamples: labeled.length };
  }

  const n = labeled.length;
  const embargo = horizon + 2;
  const initTrainEnd = fastEdge ? Math.floor(n * 0.68) : Math.floor(n * 0.58);
  const refitStep = fastEdge ? Math.max(110, horizon * 10) : Math.max(65, horizon * 6);

  const oos = {
    climatology: [],
    ridgeLogistic: [],
    gbdtStumps: [],
    ridgeLinear: [],
  };

  let lastModelState = null;
  let lastTestIndex = -Infinity;

  for (let trainEnd = initTrainEnd; trainEnd + embargo + horizon < n; trainEnd += refitStep) {
    const trainSet = labeled.slice(0, trainEnd);
    const testStart = trainEnd + embargo;
    const testEnd = Math.min(n, testStart + refitStep);
    // Disjoint input-to-outcome windows across folds. Regimes can still create dependence.
    const testSet = [];
    for(let k=testStart;k<testEnd;k++){
      const observation=labeled[k];
      if(observation.i>(testSet.at(-1)?.i??lastTestIndex)+horizon)testSet.push(observation);
    }
    if (testSet.length < 2) continue;
    lastTestIndex=testSet.at(-1).i;

    const scaler = fitScaler(trainSet.map((s) => s.x));
    const XsTrain = transformX(trainSet.map((s) => s.x), scaler);
    const yTrainBin = trainSet.map((s) => s.yBinary);
    const yTrainRet = trainSet.map((s) => s.yReturnPct);

    const XsTest = transformX(testSet.map((s) => s.x), scaler);

    const pBase = Math.max(0.02, Math.min(0.98, Analytics.mean(yTrainBin)));
    const logi = fitRidgeLogistic(XsTrain, yTrainBin);
    const gbdt = fitGbdtStumps(XsTrain, yTrainBin);
    const lin = fitRidgeLinear(XsTrain, yTrainRet);

    const pLogi = logi.predictProba(XsTest);
    const pGbdt = gbdt.predictProba(XsTest);
    const yPredLin = lin.predict(XsTest);

    for (let idx = 0; idx < testSet.length; idx++) {
      const y = testSet[idx].yBinary;
      const rNet = testSet[idx].yReturnPct;
      oos.climatology.push({ p: pBase, y, rNet });
      oos.ridgeLogistic.push({ p: pLogi[idx], y, rNet });
      oos.gbdtStumps.push({ p: pGbdt[idx], y, rNet });
      oos.ridgeLinear.push({ predRet: yPredLin[idx], actualRet: rNet, p: yPredLin[idx] > 0 ? 0.6 : 0.4, y });
    }

    lastModelState = { scaler, XsTrain, XsTest, logi, gbdt, lin, trainSet, testSet };
  }

  const scoreCls = (recs, baseBrier) => {
    if (!recs.length) return null;
    const brier = Analytics.mean(recs.map((r) => (r.p - r.y) ** 2));
    const logLoss = Analytics.mean(recs.map((r) => -(r.y * Math.log(Math.max(0.01, r.p)) + (1 - r.y) * Math.log(Math.max(0.01, 1 - r.p)))));
    const acc = Analytics.mean(recs.map((r) => ((r.p >= 0.5 ? 1 : 0) === r.y ? 1 : 0))) * 100;
    const taken = recs.filter((r) => r.p > 0.52);
    const oosMeanNetRet = taken.length ? Analytics.mean(taken.map((r) => r.rNet)) : 0;
    return {
      nOosTrials: recs.length,
      brierScore: brier,
      brierSkillScore: baseBrier > 1e-9 ? 1 - brier / baseBrier : null,
      logLoss,
      accuracyPct: acc,
      activeSignals: taken.length,
      oosTakenNetReturnPct: oosMeanNetRet,
    };
  };

  const baseBrier = Analytics.mean(oos.climatology.map((r) => (r.p - r.y) ** 2));
  const climatologyMetrics = scoreCls(oos.climatology, baseBrier);
  const logisticMetrics = scoreCls(oos.ridgeLogistic, baseBrier);
  const gbdtMetrics = scoreCls(oos.gbdtStumps, baseBrier);

  const linPreds = oos.ridgeLinear;
  const linRmse = linPreds.length ? Math.sqrt(Analytics.mean(linPreds.map((r) => (r.predRet - r.actualRet) ** 2))) : null;

  // OOS Permutation Feature Importance on last fold logistic/GBDT + PSI drift audit
  let featureDiagnostics = [];
  let regimes = null;

  if (lastModelState && latestSample) {
    const { scaler, XsTrain, XsTest, logi, testSet } = lastModelState;
    const yTest = testSet.map((s) => s.yBinary);
    const baseFoldBrier = Analytics.mean(logi.predictProba(XsTest).map((p, i) => (p - yTest[i]) ** 2));

    featureDiagnostics = ds.featureNames.map((name, fIdx) => {
      // Deterministic cyclical permutation on test fold (zero RNG flakiness)
      const permX = XsTest.map((row, rIdx) => {
        const copy = row.slice();
        copy[fIdx] = XsTest[(rIdx + 1) % XsTest.length][fIdx];
        return copy;
      });
      const permBrier = Analytics.mean(logi.predictProba(permX).map((p, i) => (p - yTest[i]) ** 2));
      const psi = computePSI(XsTrain.map((r) => r[fIdx]), XsTest.map((r) => r[fIdx]));
      return {
        feature: name,
        logisticStdWeight: logi.weights[fIdx],
        oosPermutationBrierDelta: permBrier - baseFoldBrier,
        driftPSI: psi,
        driftStatus: psi > 0.25 ? 'DRIFT_ALERT' : psi > 0.10 ? 'MODERATE_SHIFT' : 'STABLE',
      };
    });

    const km = fitKMeansRegimes(XsTrain, 3);
    const xLatestScaled = transformX([latestSample.x], scaler);
    const regInfo = km.predictCluster(xLatestScaled)[0];

    regimes = {
      clusters: 3,
      latestCluster: regInfo.cluster,
      anomalyDistance: regInfo.anomalyDistance,
      anomalyFlag: regInfo.anomalyDistance > 3.0,
    };
  }

  // Honest Validation Gate: reject complex models unless OOS BSS > 0.01 AND positive taken net return
  const logiAccepted = (logisticMetrics?.brierSkillScore ?? -1) > 0.01 && (logisticMetrics?.oosTakenNetReturnPct ?? -1) > 0;
  const gbdtAccepted = (gbdtMetrics?.brierSkillScore ?? -1) > 0.01 && (gbdtMetrics?.oosTakenNetReturnPct ?? -1) > 0;

  return {
    status: 'OK',
    returnBasis: ds.returnBasis,
    horizon,
    labeledObservations: n,
    purgedEmbargoSessions: embargo,
    omittedFeatures:ds.omittedFeatures,
    pointInTimeCaveat: 'Single-instrument EOD walk-forward test; cross-sectional Nifty 500 historical index constituent membership history (survivorship-free PIT table) is UNAVAILABLE on free feeds.',
    models: {
      climatologyBaseline: { ...climatologyMetrics, status: 'BASELINE' },
      ridgeLogistic: { ...logisticMetrics, status: logiAccepted ? 'VALIDATED_EXPERIMENTAL' : 'REJECTED_NO_OOS_EDGE' },
      gbdtStumps: { ...gbdtMetrics, status: gbdtAccepted ? 'VALIDATED_EXPERIMENTAL' : 'REJECTED_NO_OOS_EDGE' },
      ridgeLinear: { nOosTrials: linPreds.length, rmseNetReturnPct: linRmse, status: 'DIAGNOSTIC_ONLY' },
    },
    actionableSignalAllowed: false,
    governanceNote: (logiAccepted || gbdtAccepted)
      ? 'At least one ML model cleared positive purged OOS BSS > 0.01 and net post-cost return.'
      : 'Neither Ridge Logistic nor GBDT cleared positive purged OOS skill over climatology baseline after NSE transaction costs; predictions are gated as research-only and NOT actionable trade signals.',
    regimes,
    featureDiagnostics,
    latestInference:null,
  };
}

module.exports = {
  FEATURE_NAMES,
  buildCausalFeatureDataset,
  runPurgedMLResearch,
};
