'use strict';

/**
 * EQUORA PROJECT ORACLE — Phase 3: Probability Distributions, Tail EVT & Diagnostics Engine
 */

const Basis = require('../cloud/basis.cjs');
const Quant = require('../cloud/quant.cjs');
const Analytics = require('../cloud/analytics.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// Lanczos approximation for ln(Gamma(z))
function logGamma(z) {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.001208650973866179, -0.000005395239384953
  ];
  let x = z, y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / (++y);
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}

function logBeta(a, b) {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

// Regularized incomplete beta I_x(a, b) via Lentz continued fraction
function betacf(a, b, x) {
  const MAXIT = 200, EPS = 3e-12, FPMIN = 1e-30;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function betainc(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

// Upper regularized gamma Q(a, x) for chi-square p-values
function gammaQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let ap = a, del = 1 / a, sum = del;
    for (let n = 1; n <= 200; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a, c = 1 / 1e-30, d = 1 / b, h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function chi2PValue(stat, df) {
  if (!finite(stat) || stat < 0 || !finite(df) || df <= 0) return null;
  return clamp(gammaQ(df / 2, stat / 2), 0, 1);
}

// Standard Normal PDF, CDF (Abramowitz & Stegun / Hart) & Acklam Inverse CDF
function normPdf(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-0.5 * x * x);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

function normInv(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];
  const pLow = 0.02425, pHigh = 1 - pLow;
  let q, r;
  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= pHigh) {
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

function studentTCdf(x, nu) {
  const x2 = x * x;
  const ib = betainc(nu / (nu + x2), nu / 2, 0.5);
  return x >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
}

function studentTPdf(x, nu) {
  const logC = logGamma((nu + 1) / 2) - logGamma(nu / 2) - 0.5 * Math.log(Math.PI * nu);
  return Math.exp(logC - ((nu + 1) / 2) * Math.log(1 + (x * x) / nu));
}

function studentTInv(p, nu) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (Math.abs(p - 0.5) < 1e-12) return 0;
  let lo = -100, hi = 100;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if (studentTCdf(mid, nu) < p) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// Hansen (1994) Skewed Student-t
function hansenConstants(nu, lambda) {
  const c = Math.exp(logGamma((nu + 1) / 2) - logGamma(nu / 2)) / Math.sqrt(Math.PI * (nu - 2));
  const a = 4 * lambda * c * ((nu - 2) / (nu - 1));
  const b = Math.sqrt(Math.max(1e-8, 1 + 3 * lambda * lambda - a * a));
  return { a, b, c };
}

function hansenPdf(z, nu, lambda) {
  const { a, b, c } = hansenConstants(nu, lambda);
  const thr = -a / b;
  const s = z < thr ? 1 - lambda : 1 + lambda;
  const arg = (b * z + a) / s;
  return b * c * Math.pow(1 + (arg * arg) / (nu - 2), -(nu + 1) / 2);
}

function hansenCdf(z, nu, lambda) {
  const { a, b } = hansenConstants(nu, lambda);
  const thr = -a / b;
  const factor = Math.sqrt(nu / (nu - 2));
  if (z < thr) {
    return (1 - lambda) * studentTCdf(((b * z + a) / (1 - lambda)) * factor, nu);
  }
  return 0.5 * (1 - lambda) + (1 + lambda) * (studentTCdf(((b * z + a) / (1 + lambda)) * factor, nu) - 0.5);
}

function hansenInv(p, nu, lambda) {
  const { a, b } = hansenConstants(nu, lambda);
  const split = 0.5 * (1 - lambda);
  const factor = Math.sqrt((nu - 2) / nu);
  if (p < split) {
    const q = p / (1 - lambda);
    return (studentTInv(q, nu) * factor * (1 - lambda) - a) / b;
  }
  const q = 0.5 + (p - split) / (1 + lambda);
  return (studentTInv(q, nu) * factor * (1 + lambda) - a) / b;
}

/**
 * Extracts causally validated daily return decomposition from OHLC bars:
 * adjusted log returns, simple returns, overnight gaps, intraday returns.
 */
function extractReturnSeries(bars) {
  const clean = Analytics.cleanBars(bars);
  if (clean.length < 3) {
    throw Object.assign(new Error('At least 3 valid candles are required to build return series.'), { status: 422 });
  }
  const adj = Basis.adjusted(clean);
  const rows = adj.bars;
  const logReturns = [];
  const simpleReturns = [];
  const overnightGaps = [];
  const intradayReturns = [];
  const dates = [];

  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1], cur = rows[i];
    logReturns.push(Math.log(cur.c / prev.c));
    simpleReturns.push(cur.c / prev.c - 1);
    overnightGaps.push(Math.log(cur.o / prev.c));
    intradayReturns.push(Math.log(cur.c / cur.o));
    dates.push(cur.t);
  }
  return {
    bars: rows,
    dates,
    returnBasis: adj.basis,
    fullyAdjusted: adj.basis.startsWith('Complete'),
    logReturns,
    simpleReturns,
    overnightGaps,
    intradayReturns,
  };
}

function fitNormal(x) {
  const n = x.length;
  const mu = Analytics.mean(x);
  const sigma = Analytics.sd(x);
  const ll = -0.5 * n * Math.log(2 * Math.PI * sigma * sigma) -
    x.reduce((s, v) => s + ((v - mu) ** 2) / (2 * sigma * sigma), 0);
  const k = 2;
  return {
    id: 'DIST_NORMAL',
    mu,
    sigma,
    logLik: ll,
    aic: 2 * k - 2 * ll,
    bic: k * Math.log(n) - 2 * ll,
    cdf: (v) => normCdf((v - mu) / sigma),
    pdf: (v) => normPdf((v - mu) / sigma) / sigma,
    quantile: (p) => mu + sigma * normInv(p),
  };
}

function fitLognormal(x) {
  // Log returns x follow normal => P_T/P_0 = exp(sum x) follows lognormal
  const base = fitNormal(x);
  const sigma2 = base.sigma * base.sigma;
  return {
    id: 'DIST_LOGNORMAL',
    muLog: base.mu,
    sigmaLog: base.sigma,
    expectedSimpleReturn: Math.exp(base.mu + 0.5 * sigma2) - 1,
    medianSimpleReturn: Math.exp(base.mu) - 1,
    logLik: base.logLik,
    aic: base.aic,
    bic: base.bic,
    simpleReturnCdf: (r) => r <= -1 ? 0 : normCdf((Math.log(1 + r) - base.mu) / base.sigma),
    simpleReturnQuantile: (p) => Math.exp(base.mu + base.sigma * normInv(p)) - 1,
  };
}

function studentTLogLik(x, mu, scale, nu) {
  const c = logGamma((nu + 1) / 2) - logGamma(nu / 2) - 0.5 * Math.log(Math.PI * nu) - Math.log(scale);
  let sum = 0;
  for (let i = 0; i < x.length; i++) {
    const z = (x[i] - mu) / scale;
    sum += c - ((nu + 1) / 2) * Math.log(1 + (z * z) / nu);
  }
  return sum;
}

// IRLS for location/scale of Student-t given fixed nu
function fitStudentTFixedNu(x, nu) {
  let mu = Quant.quantile(x, 0.5);
  const absDev = new Array(x.length);
  for (let i = 0; i < x.length; i++) absDev[i] = Math.abs(x[i] - mu);
  const mad = Quant.quantile(absDev, 0.5) * 1.4826;
  let scale = Math.max(1e-6, mad || Analytics.sd(x) * Math.sqrt((nu - 2) / nu));
  for (let iter = 0; iter < 12; iter++) {
    let wSum = 0, wxSum = 0, wsSum = 0;
    const invS2 = 1 / (scale * scale);
    const nup1 = nu + 1;
    for (let i = 0; i < x.length; i++) {
      const d = x[i] - mu;
      const w = nup1 / (nu + d * d * invS2);
      wSum += w;
      wxSum += w * x[i];
    }
    const nextMu = wxSum / wSum;
    for (let i = 0; i < x.length; i++) {
      const d = x[i] - nextMu;
      const w = nup1 / (nu + d * d * invS2);
      wsSum += w * d * d;
    }
    const nextScale = Math.sqrt(Math.max(1e-12, wsSum / x.length));
    if (Math.abs(nextMu - mu) < 1e-6 && Math.abs(nextScale - scale) < 1e-6) {
      mu = nextMu; scale = nextScale; break;
    }
    mu = nextMu; scale = nextScale;
  }
  return { mu, scale, nu, ll: studentTLogLik(x, mu, scale, nu) };
}

function fitStudentT(x) {
  const n = x.length;
  // Golden-section search over nu in [2.15, 60]
  let a = 2.15, b = 60.0;
  const gr = (Math.sqrt(5) - 1) / 2;
  let c = b - gr * (b - a), d = a + gr * (b - a);
  let fc = fitStudentTFixedNu(x, c), fd = fitStudentTFixedNu(x, d);
  for (let i = 0; i < 14; i++) {
    if (fc.ll > fd.ll) {
      b = d; d = c; fd = fc; c = b - gr * (b - a); fc = fitStudentTFixedNu(x, c);
    } else {
      a = c; c = d; fc = fd; d = a + gr * (b - a); fd = fitStudentTFixedNu(x, d);
    }
  }
  const best = fc.ll >= fd.ll ? fc : fd;
  const impliedSigma = best.scale * Math.sqrt(best.nu / (best.nu - 2));
  const k = 3;
  return {
    id: 'DIST_STUDENT_T',
    mu: best.mu,
    scale: best.scale,
    nu: best.nu,
    impliedSigma,
    logLik: best.ll,
    aic: 2 * k - 2 * best.ll,
    bic: k * Math.log(n) - 2 * best.ll,
    cdf: (v) => studentTCdf((v - best.mu) / best.scale, best.nu),
    pdf: (v) => studentTPdf((v - best.mu) / best.scale, best.nu) / best.scale,
    quantile: (p) => best.mu + best.scale * studentTInv(p, best.nu),
  };
}

function fitSkewedT(x, baseStudentT = null) {
  const n = x.length;
  const baseT = baseStudentT || fitStudentT(x);
  const mu0 = baseT.mu;
  const sd0 = Math.max(1e-6, Analytics.sd(x));
  const evalLL = (nu, lam, mu, sd) => {
    let sum = 0;
    const { a, b, c } = hansenConstants(nu, lam);
    const logBC = Math.log(b * c) - Math.log(sd);
    const cutoff = -a / b;
    const invSd = 1 / sd;
    const expP = (nu + 1) / 2;
    const invNu2 = 1 / (nu - 2);
    const sLo = 1 - lam;
    const sHi = 1 + lam;
    for (let i = 0; i < n; i++) {
      const z = (x[i] - mu) * invSd;
      const s = z < cutoff ? sLo : sHi;
      const arg = (b * z + a) / s;
      sum += logBC - expP * Math.log(1 + arg * arg * invNu2);
    }
    return sum;
  };
  let best = { nu: clamp(baseT.nu, 2.3, 45), lambda: 0, mu: mu0, sd: sd0, ll: evalLL(clamp(baseT.nu, 2.3, 45), 0, mu0, sd0) };
  for (const lam of [-0.35, -0.15, 0, 0.15, 0.35]) {
    for (const nu of [3.2, 5.0, 8.0, 14.0]) {
      const ll = evalLL(nu, lam, mu0, sd0);
      if (ll > best.ll) best = { nu, lambda: lam, mu: mu0, sd: sd0, ll };
    }
  }
  // Local coordinate refinement
  for (let step = 0.08; step >= 0.04; step *= 0.5) {
    let improved = true;
    while (improved) {
      improved = false;
      for (const dLam of [-step, step, 0]) {
        for (const dNu of [-step * 8, step * 8, 0]) {
          for (const dMu of [-step * sd0 * 0.5, step * sd0 * 0.5, 0]) {
            const nu = clamp(best.nu + dNu, 2.25, 50);
            const lambda = clamp(best.lambda + dLam, -0.8, 0.8);
            const mu = best.mu + dMu;
            const ll = evalLL(nu, lambda, mu, best.sd);
            if (ll > best.ll + 1e-6) { best = { nu, lambda, mu, sd: best.sd, ll }; improved = true; }
          }
        }
      }
    }
  }
  const k = 4;
  return {
    id: 'DIST_SKEW_T',
    mu: best.mu,
    sigma: best.sd,
    nu: best.nu,
    lambda: best.lambda,
    logLik: best.ll,
    aic: 2 * k - 2 * best.ll,
    bic: k * Math.log(n) - 2 * best.ll,
    cdf: (v) => hansenCdf((v - best.mu) / best.sd, best.nu, best.lambda),
    pdf: (v) => hansenPdf((v - best.mu) / best.sd, best.nu, best.lambda) / best.sd,
    quantile: (p) => best.mu + best.sd * hansenInv(p, best.nu, best.lambda),
  };
}

// Harrell-Davis quantile estimator with safe support-band pruning (|w_i| < 1e-12 outside 7 sigma)
function harrellDavisQuantile(sorted, p) {
  const n = sorted.length;
  if (!n) return null;
  if (p <= 0) return sorted[0];
  if (p >= 1) return sorted[n - 1];
  const a = (n + 1) * p;
  const b = (n + 1) * (1 - p);
  const stdIdx = Math.sqrt(Math.max(1e-6, p * (1 - p)) / n);
  const loFrac = Math.max(0, p - 7 * stdIdx);
  const hiFrac = Math.min(1, p + 7 * stdIdx);
  const iStart = Math.max(1, Math.floor(loFrac * n));
  const iEnd = Math.min(n, Math.ceil(hiFrac * n));
  let q = 0;
  let prev = iStart > 1 ? betainc((iStart - 1) / n, a, b) : 0;
  for (let i = iStart; i <= iEnd; i++) {
    const cur = i === n ? 1 : betainc(i / n, a, b);
    q += (cur - prev) * sorted[i - 1];
    prev = cur;
  }
  if (iEnd < n) q += (1 - prev) * sorted[iEnd - 1];
  return q;
}

function fitKDE(x) {
  const n = x.length;
  const sorted = [...x].sort((a, b) => a - b);
  const s = Analytics.sd(x);
  const iqr = Quant.quantile(sorted, 0.75) - Quant.quantile(sorted, 0.25);
  const robustSd = iqr > 0 ? Math.min(s, iqr / 1.34) : s;
  const h = Math.max(1e-6, 0.9 * robustSd * Math.pow(n, -0.2));
  const invH = 1 / h;
  const invSqrt2Pi = 1 / Math.sqrt(2 * Math.PI);
  const pdf = (v) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += normPdf((v - x[i]) * invH);
    return sum / (n * h);
  };
  const cdf = (v) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += normCdf((v - x[i]) * invH);
    return sum / n;
  };
  const maxBand = 6 * h;
  let cvLogLik = 0;
  for (let i = 0; i < n; i++) {
    const xi = sorted[i];
    let loo = 0;
    for (let j = i - 1; j >= 0 && xi - sorted[j] <= maxBand; j--) {
      const z = (xi - sorted[j]) * invH;
      loo += Math.exp(-0.5 * z * z) * invSqrt2Pi;
    }
    for (let j = i + 1; j < n && sorted[j] - xi <= maxBand; j++) {
      const z = (sorted[j] - xi) * invH;
      loo += Math.exp(-0.5 * z * z) * invSqrt2Pi;
    }
    cvLogLik += Math.log(Math.max(1e-12, loo / ((n - 1) * h)));
  }
  return {
    id: 'DIST_KDE',
    bandwidth: h,
    looLogLik: cvLogLik,
    pdf,
    cdf,
    quantile: (p) => {
      let lo = sorted[0] - 4 * h, hi = sorted[n - 1] + 4 * h;
      for (let i = 0; i < 48; i++) {
        const mid = 0.5 * (lo + hi);
        if (cdf(mid) < p) lo = mid; else hi = mid;
      }
      return 0.5 * (lo + hi);
    },
    harrellDavisP05: harrellDavisQuantile(sorted, 0.05),
    harrellDavisP50: harrellDavisQuantile(sorted, 0.50),
    harrellDavisP95: harrellDavisQuantile(sorted, 0.95),
  };
}

function fitGaussianMixture2(x) {
  const n = x.length;
  const m = Analytics.mean(x), s = Math.max(1e-6, Analytics.sd(x));
  let pi = 0.80;
  let mu1 = m, s1 = s * 0.65;
  let mu2 = m - 0.5 * s, s2 = s * 1.85;
  const minS = s * 0.1;
  let ll = -Infinity;

  for (let iter = 0; iter < 35; iter++) {
    let rSum = 0, wx1 = 0, wx2 = 0, wv1 = 0, wv2 = 0, nextLL = 0;
    const resp = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p1 = pi * normPdf((x[i] - mu1) / s1) / s1;
      const p2 = (1 - pi) * normPdf((x[i] - mu2) / s2) / s2;
      const tot = Math.max(1e-30, p1 + p2);
      nextLL += Math.log(tot);
      const r = p1 / tot;
      resp[i] = r;
      rSum += r;
      wx1 += r * x[i];
      wx2 += (1 - r) * x[i];
    }
    if (rSum < 2 || n - rSum < 2) break;
    mu1 = wx1 / rSum;
    mu2 = wx2 / (n - rSum);
    for (let i = 0; i < n; i++) {
      wv1 += resp[i] * ((x[i] - mu1) ** 2);
      wv2 += (1 - resp[i]) * ((x[i] - mu2) ** 2);
    }
    s1 = Math.max(minS, Math.sqrt(wv1 / rSum));
    s2 = Math.max(minS, Math.sqrt(wv2 / (n - rSum)));
    pi = clamp(rSum / n, 0.05, 0.95);
    if (Math.abs(nextLL - ll) < 1e-4) { ll = nextLL; break; }
    ll = nextLL;
  }
  const k = 5;
  const cdf = (v) => pi * normCdf((v - mu1) / s1) + (1 - pi) * normCdf((v - mu2) / s2);
  return {
    id: 'DIST_MIXTURE_2',
    calmWeight: pi,
    calmMu: mu1,
    calmSigma: s1,
    stressWeight: 1 - pi,
    stressMu: mu2,
    stressSigma: s2,
    logLik: ll,
    aic: 2 * k - 2 * ll,
    bic: k * Math.log(n) - 2 * ll,
    cdf,
    pdf: (v) => pi * normPdf((v - mu1) / s1) / s1 + (1 - pi) * normPdf((v - mu2) / s2) / s2,
  };
}

/**
 * Extreme Value Theory — Peaks Over Threshold (Generalized Pareto Distribution) on left-tail losses L = -r.
 */
function fitPOTGPD(x, thresholdQuantile = 0.90) {
  const losses = x.map((r) => -r);
  const n = losses.length;
  const u = Quant.quantile(losses, thresholdQuantile);
  const exceedances = losses.filter((l) => l > u).map((l) => l - u).sort((a, b) => a - b);
  const nu = exceedances.length;
  if (nu < 15) {
    return { id: 'DIST_EVT_GPD', status: 'INSUFFICIENT_EXCEEDANCES', threshold: u, exceedances: nu, var95: null, var99: null, es95: null, es99: null };
  }
  // Probability-Weighted Moments estimator (Hosking & Wallis, 1987)
  const b0 = Analytics.mean(exceedances);
  let b1 = 0;
  for (let i = 0; i < nu; i++) {
    const p = (i + 0.35) / nu;
    b1 += (1 - p) * exceedances[i];
  }
  b1 /= nu;
  const denom = Math.max(1e-10, 2 * b1 - b0);
  // Standard PWM parametrization: k = b0 / (2*b1 - b0) - 2, xi = -k
  const kPwm = b0 / denom - 2;
  const xi = clamp(-kPwm, -0.4, 0.65);
  const beta = Math.max(1e-7, b0 * (1 - xi));

  const calcTail = (q) => {
    const tailProb = clamp(n * (1 - q) / nu, 1e-6, 10);
    const varL = Math.abs(xi) < 1e-6
      ? u - beta * Math.log(tailProb)
      : u + (beta / xi) * (Math.pow(tailProb, -xi) - 1);
    const esL = (varL / (1 - xi)) + (beta - xi * u) / (1 - xi);
    return { varPct: -varL * 100, esPct: -esL * 100 };
  };

  const t95 = calcTail(0.95);
  const t99 = calcTail(0.99);
  return {
    id: 'DIST_EVT_GPD',
    status: 'ESTIMATED',
    thresholdLossPct: u * 100,
    exceedances: nu,
    exceedanceRatePct: (nu / n) * 100,
    xi,
    beta,
    var95Pct: t95.varPct,
    es95Pct: t95.esPct,
    var99Pct: t99.varPct,
    es99Pct: t99.esPct,
  };
}

function ljungBox(x, lags = 10) {
  const n = x.length;
  if (n < lags + 5) return { q: null, pValue: null, lags };
  const m = Analytics.mean(x);
  const den = x.reduce((s, v) => s + (v - m) ** 2, 0);
  if (!(den > 0)) return { q: 0, pValue: 1, lags };
  let sum = 0;
  for (let k = 1; k <= lags; k++) {
    let num = 0;
    for (let t = k; t < n; t++) num += (x[t] - m) * (x[t - k] - m);
    const rk = num / den;
    sum += (rk * rk) / (n - k);
  }
  const q = n * (n + 2) * sum;
  return { q, pValue: chi2PValue(q, lags), lags };
}

function ksDistance(sorted, cdfFn) {
  const n = sorted.length;
  let d = 0;
  for (let i = 0; i < n; i++) {
    const f = cdfFn(sorted[i]);
    d = Math.max(d, Math.abs((i + 1) / n - f), Math.abs(f - i / n));
  }
  // Stephens / Kolmogorov asymptotic approximation
  const z = (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n)) * d;
  let p = 0;
  for (let k = 1; k <= 8; k++) {
    p += 2 * ((k % 2 === 1 ? 1 : -1) * Math.exp(-2 * k * k * z * z));
  }
  return { d, pValue: clamp(p, 0, 1) };
}

/**
 * Runs complete distribution diagnostics and fits all candidate probability models.
 */
function analyzeDistributions(bars) {
  const series = extractReturnSeries(bars);
  const x = series.logReturns;
  const n = x.length;
  if (n < 30) {
    throw Object.assign(new Error('At least 30 daily return observations are required for distribution diagnostics.'), { status: 422 });
  }
  const mu = Analytics.mean(x), s = Analytics.sd(x);
  const skew = s > 0 ? x.reduce((a, v) => a + ((v - mu) / s) ** 3, 0) / n : 0;
  const excessKurtosis = s > 0 ? x.reduce((a, v) => a + ((v - mu) / s) ** 4, 0) / n - 3 : 0;
  const jb = (n / 6) * (skew * skew + (excessKurtosis * excessKurtosis) / 4);
  const jbPValue = chi2PValue(jb, 2);

  const normal = fitNormal(x);
  const lognormal = fitLognormal(x);
  const studentT = fitStudentT(x);
  const skewT = fitSkewedT(x, studentT);
  const kde = fitKDE(x);
  const mixture2 = fitGaussianMixture2(x);
  const evt = fitPOTGPD(x, 0.90);

  const sorted = [...x].sort((a, b) => a - b);
  const ksNormal = ksDistance(sorted, normal.cdf);
  const ksStudentT = ksDistance(sorted, studentT.cdf);
  const ksSkewT = ksDistance(sorted, skewT.cdf);

  const acfReturns = ljungBox(x, 10);
  const acfSqReturns = ljungBox(x.map((v) => v * v), 10);

  // Rolling 126-bar parameter stability check (non-overlapping halves / quartiles)
  const stability = [];
  const win = 126;
  if (n >= win) {
    const step = Math.max(63, Math.floor((n - win) / 4));
    for (let start = 0; start + win <= n; start += step) {
      const sub = x.slice(start, start + win);
      stability.push({
        startDate: new Date(series.dates[start]).toISOString().slice(0, 10),
        endDate: new Date(series.dates[start + win - 1]).toISOString().slice(0, 10),
        annMeanPct: Analytics.mean(sub) * 252 * 100,
        annVolPct: Analytics.sd(sub) * Math.sqrt(252) * 100,
      });
    }
  }
  const vols = stability.map((w) => w.annVolPct);
  const volRatio = vols.length >= 2 && Math.min(...vols) > 0 ? Math.max(...vols) / Math.min(...vols) : null;

  // QQ Plot Coordinates (21 empirical probability grid points)
  const probs = [0.01, 0.025, 0.05, 0.08, 0.12, 0.18, 0.25, 0.33, 0.41, 0.5, 0.59, 0.67, 0.75, 0.82, 0.88, 0.92, 0.95, 0.975, 0.99];
  const qqPlot = probs.map((p) => ({
    p,
    empiricalPct: Quant.quantile(sorted, p) * 100,
    normalPct: normal.quantile(p) * 100,
    studentTPct: studentT.quantile(p) * 100,
    skewTPct: skewT.quantile(p) * 100,
  }));

  // Rank parametric candidates strictly by BIC
  const modelRanking = [
    { id: normal.id, bic: normal.bic, aic: normal.aic, ksD: ksNormal.d, ksP: ksNormal.pValue },
    { id: studentT.id, bic: studentT.bic, aic: studentT.aic, ksD: ksStudentT.d, ksP: ksStudentT.pValue },
    { id: skewT.id, bic: skewT.bic, aic: skewT.aic, ksD: ksSkewT.d, ksP: ksSkewT.pValue },
    { id: mixture2.id, bic: mixture2.bic, aic: mixture2.aic, ksD: ksDistance(sorted, mixture2.cdf).d, ksP: ksDistance(sorted, mixture2.cdf).pValue },
  ].sort((a, b) => a.bic - b.bic);

  const gaps = series.overnightGaps;
  const intraday = series.intradayReturns;
  const gapVar = Analytics.sd(gaps) ** 2;
  const intraVar = Analytics.sd(intraday) ** 2;
  const overnightVarianceShare = (gapVar + intraVar) > 0 ? gapVar / (gapVar + intraVar) : 0.35;

  return {
    observations: n,
    returnBasis: series.returnBasis,
    fullyAdjusted: series.fullyAdjusted,
    summaryStats: {
      dailyMeanPct: mu * 100,
      dailyStdPct: s * 100,
      annVolPct: s * Math.sqrt(252) * 100,
      skewness: skew,
      excessKurtosis,
      jarqueBera: jb,
      jarqueBeraPValue: jbPValue,
      normalityRejected: jbPValue != null && jbPValue < 0.01,
      overnightVarianceShare,
      gapMeanPct: Analytics.mean(gaps) * 100,
      gapStdPct: Analytics.sd(gaps) * 100,
      maxGapDownPct: Math.min(...gaps) * 100,
      maxGapUpPct: Math.max(...gaps) * 100,
    },
    clusteringDiagnostics: {
      returnsLjungBox: acfReturns,
      squaredReturnsLjungBox: acfSqReturns,
      volatilityClustered: acfSqReturns.pValue != null && acfSqReturns.pValue < 0.01,
    },
    stability: { windows: stability, volMaxMinRatio: volRatio },
    models: { normal, lognormal, studentT, skewT, kde, mixture2, evt },
    ksTests: { normal: ksNormal, studentT: ksStudentT, skewT: ksSkewT },
    modelRankingByBIC: modelRanking,
    bestFitId: modelRanking[0].id,
    qqPlot,
  };
}

module.exports = {
  normPdf,
  normCdf,
  normInv,
  studentTPdf,
  studentTCdf,
  studentTInv,
  hansenPdf,
  hansenCdf,
  hansenInv,
  harrellDavisQuantile,
  extractReturnSeries,
  fitNormal,
  fitLognormal,
  fitStudentT,
  fitSkewedT,
  fitKDE,
  fitGaussianMixture2,
  fitPOTGPD,
  ljungBox,
  analyzeDistributions,
};
