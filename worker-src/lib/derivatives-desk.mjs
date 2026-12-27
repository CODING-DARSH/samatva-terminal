/**
 * Derivatives Desk backend — dedicated full strike-by-strike Option Chain with
 * Broker + Black-Scholes Greeks & estimated Net GEX/Gamma Flip,
 * complete 4-party × 6-contract NSE Participant OI, and F&O Futures Scanner.
 *
 * Strictly zero order execution. Non-F&O symbols return available:false cleanly.
 */
import { fetchFoDayIndex, fetchFoTermStructureDay, computeRolloverMetrics } from './futures-oi-series.mjs';
import calendar from './sector-intelligence.cjs';

const NSE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UPSTOX_API = 'https://api.upstox.com';
const DAY_MS = 86400000;
const IST_OFFSET = 19800000;
const DEFAULT_R = 0.065; // Approx India 91D T-bill / MIBOR risk-free rate (disclosed)

export const INDEX_MAP = {
  NIFTY: { upstoxKey: 'NSE_INDEX|Nifty 50', nse: 'NIFTY', name: 'NIFTY 50' },
  BANKNIFTY: { upstoxKey: 'NSE_INDEX|Nifty Bank', nse: 'BANKNIFTY', name: 'NIFTY BANK' },
  FINNIFTY: { upstoxKey: 'NSE_INDEX|Nifty Fin Service', nse: 'FINNIFTY', name: 'NIFTY FIN SERVICE' },
  MIDCPNIFTY: { upstoxKey: 'NSE_INDEX|NIFTY MID SELECT', nse: 'MIDCPNIFTY', name: 'NIFTY MIDCAP SELECT' },
  NIFTYNXT50: { upstoxKey: 'NSE_INDEX|Nifty Next 50', nse: 'NIFTYNXT50', name: 'NIFTY NEXT 50' },
};

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};
const round = (v, d = 4) => (fin(v) ? Number(v.toFixed(d)) : null);
const istDate = (ms = Date.now()) => new Date(ms + IST_OFFSET).toISOString().slice(0, 10);
const dateTag = (d) => d.split('-').reverse().join('');

export function normalizeDerivSymbol(raw) {
  const s = String(raw || 'NIFTY').trim().toUpperCase().replace(/^(?:NSE|BSE):/, '').replace(/\.(?:NS|BO)$/, '');
  if (s === 'NIFTY50' || s === '^NSEI') return 'NIFTY';
  if (s === 'NIFTYBANK' || s === '^NSEBANK') return 'BANKNIFTY';
  return /^[A-Z0-9&.-]{1,28}$/.test(s) ? s : 'NIFTY';
}

/* ── Black-Scholes math (pure, causal, exported for unit tests) ── */
const SQRT_2PI = Math.sqrt(2 * Math.PI);
export function normPdf(x) {
  return Math.exp(-0.5 * x * x) / SQRT_2PI;
}
export function normCdf(x) {
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return 0.5 * (1 + sign * y);
}

export function parseExpiryDate(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})$/);
  if (!m) return null;
  const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const mo = months[m[2].toLowerCase()];
  return mo ? `${m[3]}-${mo}-${m[1].padStart(2, '0')}` : null;
}

export function timeToExpiryYears(expiryIso, nowMs = Date.now()) {
  const iso = parseExpiryDate(expiryIso);
  if (!iso) return null;
  // NSE expiry at 15:30 IST = 10:00 UTC
  const expMs = Date.parse(iso + 'T10:00:00Z');
  if (!Number.isFinite(expMs)) return null;
  const hours = (expMs - nowMs) / 3600000;
  // Minimum floor of 2 trading hours on expiry day to keep gamma finite
  return Math.max(hours, 2) / (365 * 24);
}

export function bsPrice(type, S, K, T, r, sigma) {
  if (!(S > 0 && K > 0 && T > 0 && sigma > 0)) return null;
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const disc = Math.exp(-r * T);
  return type === 'put' ? K * disc * normCdf(-d2) - S * normCdf(-d1) : S * normCdf(d1) - K * disc * normCdf(d2);
}

export function bsImpliedVol(type, price, S, K, T, r = DEFAULT_R) {
  if (!(price > 0 && S > 0 && K > 0 && T > 0)) return null;
  const disc = Math.exp(-r * T);
  const intrinsic = type === 'put' ? Math.max(0, K * disc - S) : Math.max(0, S - K * disc);
  if (price < intrinsic * 0.99 || price > (type === 'put' ? K * disc : S)) return null;
  let lo = 0.01, hi = 4.0;
  const pLo = bsPrice(type, S, K, T, r, lo);
  const pHi = bsPrice(type, S, K, T, r, hi);
  if (price < pLo || price > pHi) return null;
  for (let i = 0; i < 42; i++) {
    const mid = 0.5 * (lo + hi);
    const pMid = bsPrice(type, S, K, T, r, mid);
    if (Math.abs(pMid - price) < 0.01) return mid;
    if (pMid > price) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

export function bsGreeks(type, S, K, T, r, sigma) {
  if (!(S > 0 && K > 0 && T > 0 && sigma > 0)) {
    return { delta: null, gamma: null, theta: null, vega: null, rho: null };
  }
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const pdf = normPdf(d1);
  const disc = Math.exp(-r * T);
  const isPut = type === 'put';
  const delta = isPut ? normCdf(d1) - 1 : normCdf(d1);
  const gamma = pdf / (S * sigma * sqrtT);
  const term1 = -(S * pdf * sigma) / (2 * sqrtT);
  const thetaAnnual = isPut ? term1 + r * K * disc * normCdf(-d2) : term1 - r * K * disc * normCdf(d2);
  const vega = (S * pdf * sqrtT) / 100; // per 1 percentage-point IV move
  const rho = (isPut ? -K * T * disc * normCdf(-d2) : K * T * disc * normCdf(d2)) / 100; // per 1% rate move
  return {
    delta: round(delta, 4),
    gamma: round(gamma, 6),
    theta: round(thetaAnnual / 365, 3), // per calendar day
    vega: round(vega, 3),
    rho: round(rho, 4),
  };
}

/**
 * Normalizes and enriches EVERY strike row with Broker Greeks (preferred) or
 * Black-Scholes fallback Greeks, plus per-strike GEX, Net GEX, Gamma Flip,
 * Max Pain, PCR (OI / ΔOI / Volume), ATM Straddle, Implied Move %, and 25Δ skew.
 */
export function enrichChainWithGreeksAndGex({
  symbol,
  source,
  spot,
  expiry,
  expiries = [],
  rawRows = [],
  futures = null,
  ban = null,
  timestamp = null,
  r = DEFAULT_R,
  nowMs = Date.now(),
}) {
  if (!(spot > 0) || !rawRows.length) return null;
  const expiryIso = parseExpiryDate(expiry) || expiry;
  const T = timeToExpiryYears(expiryIso, nowMs) || (7 / 365);
  const dte = fin(Date.parse(expiryIso + 'T10:00:00Z'))
    ? Math.max(0, Math.round((Date.parse(expiryIso + 'T10:00:00Z') - nowMs) / DAY_MS * 10) / 10)
    : null;

  let totalCallOI = 0, totalPutOI = 0;
  let totalCallChgOI = 0, totalPutChgOI = 0;
  let totalCallVol = 0, totalPutVol = 0;
  let brokerGreeksUsed = 0, bsGreeksUsed = 0;
  let hasCompleteOI = true;

  const enrichLeg = (leg, type, strike) => {
    if (!leg) return null;
    const oi = num(leg.oi);
    const chgOI = num(leg.changeOI);
    const vol = num(leg.volume);
    const ltp = num(leg.price);
    const prevPrice = num(leg.prevPrice);
    const bid = num(leg.bid);
    const ask = num(leg.ask);
    let ivPct = num(leg.iv); // expected in percent (e.g. 14.5)
    let ivSource = ivPct > 0 ? 'broker' : null;
    if (!(ivPct > 0) && ltp > 0) {
      const solved = bsImpliedVol(type, ltp, spot, strike, T, r);
      if (solved > 0 && solved < 3.5) {
        ivPct = round(solved * 100, 2);
        ivSource = 'bs';
      }
    }
    const sigma = ivPct > 0 ? ivPct / 100 : null;
    const hasBrokerDelta = fin(leg.delta) && fin(leg.gamma);
    const bs = sigma ? bsGreeks(type, spot, strike, T, r, sigma) : { delta: null, gamma: null, theta: null, vega: null, rho: null };
    const delta = fin(leg.delta) ? round(leg.delta, 4) : bs.delta;
    const gamma = fin(leg.gamma) ? round(leg.gamma, 6) : bs.gamma;
    const theta = fin(leg.theta) ? round(leg.theta, 3) : bs.theta;
    const vega = fin(leg.vega) ? round(leg.vega, 3) : bs.vega;
    const rho = fin(leg.rho) ? round(leg.rho, 4) : bs.rho;
    if (hasBrokerDelta) brokerGreeksUsed++;
    else if (gamma != null || delta != null) bsGreeksUsed++;

    const greekSource = hasBrokerDelta ? 'broker' : (gamma != null || delta != null ? 'bs' : null);
    // Dollar/Rupee GEX per 1% underlying move using standard OI count (in ₹ Cr assuming qty units = OI).
    // Sign convention: dealers assumed net long calls / short puts → call GEX +, put GEX −.
    const gexCr = fin(gamma) && fin(oi) && oi > 0
      ? round(((type === 'put' ? -1 : 1) * gamma * oi * spot * spot * 0.01) / 1e7, 2)
      : null;

    return {
      oi: oi ?? 0,
      oiValid: oi != null && oi >= 0,
      changeOI: chgOI,
      volume: vol ?? 0,
      price: ltp,
      prevPrice,
      bid,
      ask,
      spreadPct: bid > 0 && ask >= bid ? round((100 * (ask - bid)) / ((ask + bid) / 2), 2) : null,
      iv: ivPct > 0 ? round(ivPct, 2) : null,
      ivSource,
      delta,
      gamma,
      theta,
      vega,
      rho,
      greekSource,
      gexCr,
    };
  };

  const strikeMap = new Map();
  for (const r0 of rawRows) {
    const strike = num(r0.strike);
    if (!(strike > 0) || strikeMap.has(strike)) continue;
    const call = enrichLeg(r0.call, 'call', strike);
    const put = enrichLeg(r0.put, 'put', strike);
    if ((call && !call.oiValid) || (put && !put.oiValid)) hasCompleteOI = false;
    totalCallOI += call?.oi || 0;
    totalPutOI += put?.oi || 0;
    totalCallChgOI += call?.changeOI || 0;
    totalPutChgOI += put?.changeOI || 0;
    totalCallVol += call?.volume || 0;
    totalPutVol += put?.volume || 0;
    strikeMap.set(strike, {
      strike,
      call,
      put,
      netGexCr: round((call?.gexCr || 0) + (put?.gexCr || 0), 2),
    });
  }

  const rows = [...strikeMap.values()].sort((a, b) => a.strike - b.strike);
  if (!rows.length) return null;

  // Max Pain (O(S) prefix sum)
  let maxPain = null;
  if (totalCallOI + totalPutOI > 0) {
    let totalPutLoss = 0, sumPutOI = 0;
    for (const row of rows) {
      const pOI = row.put?.oi || 0;
      sumPutOI += pOI;
      totalPutLoss += row.strike * pOI;
    }
    let callCumOI = 0, callWeighted = 0, putPrefOI = 0, putPrefWeighted = 0, bestPain = Infinity;
    for (const row of rows) {
      const s = row.strike, cOI = row.call?.oi || 0, pOI = row.put?.oi || 0;
      putPrefOI += pOI;
      putPrefWeighted += s * pOI;
      const payout = (s * callCumOI - callWeighted) + ((totalPutLoss - putPrefWeighted) - s * (sumPutOI - putPrefOI));
      if (payout < bestPain) { bestPain = payout; maxPain = s; }
      callCumOI += cOI;
      callWeighted += s * cOI;
    }
  }

  // Gamma Flip estimate: zero-crossing of cumulative net GEX ordered low→high strike
  let cumGex = 0, gammaFlip = null, prevGex = null, prevStrike = null;
  let totalCallGex = 0, totalPutGex = 0;
  for (const row of rows) {
    totalCallGex += row.call?.gexCr || 0;
    totalPutGex += row.put?.gexCr || 0;
    cumGex += row.netGexCr || 0;
    if (prevGex != null && ((prevGex < 0 && cumGex >= 0) || (prevGex > 0 && cumGex <= 0))) {
      const span = Math.abs(cumGex - prevGex);
      gammaFlip = span > 0 ? round(prevStrike + (row.strike - prevStrike) * (Math.abs(prevGex) / span), 0) : row.strike;
    }
    prevGex = cumGex;
    prevStrike = row.strike;
  }

  const atm = rows.reduce((b, x) => (Math.abs(x.strike - spot) < Math.abs(b.strike - spot) ? x : b), rows[0]);
  const atmCe = atm.call?.price || 0, atmPe = atm.put?.price || 0;
  const straddlePts = atmCe > 0 && atmPe > 0 ? round(atmCe + atmPe, 2) : null;
  const impliedMovePct = straddlePts && spot > 0 ? round((100 * straddlePts) / spot, 2) : null;
  const atmIV = atm.call?.iv > 0 && atm.put?.iv > 0
    ? round((atm.call.iv + atm.put.iv) / 2, 2)
    : (atm.call?.iv || atm.put?.iv || null);

  const wing = (side, targetDelta) => rows
    .filter((x) => (side === 'put' ? x.strike < spot : x.strike > spot) && x[side]?.iv > 0 && fin(x[side]?.delta) && Math.abs(x[side].delta - targetDelta) <= 0.12)
    .sort((a, b) => Math.abs(a[side].delta - targetDelta) - Math.abs(b[side].delta - targetDelta))[0] || null;
  const p25 = wing('put', -0.25);
  const c25 = wing('call', 0.25);
  const skew25d = p25 && c25 ? round(p25.put.iv - c25.call.iv, 2) : null;

  const walls = (side) => rows
    .filter((x) => (x[side]?.oi || 0) > 0)
    .sort((a, b) => (b[side]?.oi || 0) - (a[side]?.oi || 0))
    .slice(0, 3)
    .map((x) => ({
      strike: x.strike,
      oi: x[side].oi,
      changeOI: x[side].changeOI,
      price: x[side].price,
      iv: x[side].iv,
      distPct: round((100 * (x.strike - spot)) / spot, 2),
    }));

  return {
    available: true,
    symbol,
    source,
    greekMode: brokerGreeksUsed > 0 && bsGreeksUsed === 0 ? 'broker' : brokerGreeksUsed > 0 ? 'mixed' : 'bs',
    greekCounts: { broker: brokerGreeksUsed, bs: bsGreeksUsed },
    riskFreeRatePct: round(r * 100, 2),
    gexAssumption: 'Estimated assuming dealers are net short customer puts & long customer calls (standard market convention, NOT exchange-verified dealer inventory).',
    retrievedAt: new Date(nowMs).toISOString(),
    timestamp,
    expiry: expiryIso,
    dte,
    expiries: [...new Set(expiries.map((e) => parseExpiryDate(e) || e).filter(Boolean))].sort().slice(0, 8),
    spot: round(spot, 2),
    futures,
    ban,
    summary: {
      totalCallOI,
      totalPutOI,
      totalCallChgOI,
      totalPutChgOI,
      totalCallVol,
      totalPutVol,
      pcrOI: hasCompleteOI && totalCallOI > 0 ? round(totalPutOI / totalCallOI, 2) : null,
      pcrChgOI: totalCallChgOI > 0 && totalPutChgOI >= 0 ? round(totalPutChgOI / totalCallChgOI, 2) : null,
      pcrVol: totalCallVol > 0 ? round(totalPutVol / totalCallVol, 2) : null,
      maxPain,
      atmStrike: atm.strike,
      straddlePts,
      impliedMovePct,
      impliedUpper: straddlePts ? round(spot + straddlePts, 2) : null,
      impliedLower: straddlePts ? round(spot - straddlePts, 2) : null,
      atmIV,
      skew25d,
      put25Strike: p25?.strike ?? null,
      call25Strike: c25?.strike ?? null,
      totalCallGexCr: round(totalCallGex, 2),
      totalPutGexCr: round(totalPutGex, 2),
      netGexCr: round(totalCallGex + totalPutGex, 2),
      gammaFlip,
    },
    ceWalls: walls('call'),
    peWalls: walls('put'),
    strikeCount: rows.length,
    rows,
  };
}

/* ── Full Participant / Party OI CSV parser (dynamic header mapping) ── */
export function parseParticipantOiCsv(csvText, dateIso) {
  const lines = String(csvText || '').trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 3) return null;
  const headerIdx = lines.findIndex((l) => /^Client Type\s*,/i.test(l.trim()));
  if (headerIdx < 0) return null;
  const headers = lines[headerIdx].split(',').map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const idx = (label) => headers.indexOf(label.toLowerCase());
  const cols = {
    futIdxL: idx('future index long'),
    futIdxS: idx('future index short'),
    futStkL: idx('future stock long'),
    futStkS: idx('future stock short'),
    optIdxCallL: idx('option index call long'),
    optIdxPutL: idx('option index put long'),
    optIdxCallS: idx('option index call short'),
    optIdxPutS: idx('option index put short'),
    optStkCallL: idx('option stock call long'),
    optStkPutL: idx('option stock put long'),
    optStkCallS: idx('option stock call short'),
    optStkPutS: idx('option stock put short'),
    totL: idx('total long contracts'),
    totS: idx('total short contracts'),
  };
  if (Object.values(cols).slice(0, 12).some((i) => i < 0)) return null;

  const partyRows = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const parts = lines[i].split(',').map((p) => p.trim());
    const party = parts[0];
    if (!/^(FII|DII|Pro|Client)$/i.test(party)) continue;
    const g = (k) => (cols[k] >= 0 ? num(parts[cols[k]]) ?? 0 : 0);
    const pair = (lKey, sKey) => {
      const long = g(lKey), short = g(sKey);
      return { long, short, net: long - short, lsRatioPct: long + short > 0 ? round((100 * long) / (long + short), 1) : null };
    };
    const futIndex = pair('futIdxL', 'futIdxS');
    const futStock = pair('futStkL', 'futStkS');
    const optIdxCall = pair('optIdxCallL', 'optIdxCallS');
    const optIdxPut = pair('optIdxPutL', 'optIdxPutS');
    const optStkCall = pair('optStkCallL', 'optStkCallS');
    const optStkPut = pair('optStkPutL', 'optStkPutS');
    const total = {
      long: cols.totL >= 0 ? g('totL') : futIndex.long + futStock.long + optIdxCall.long + optIdxPut.long + optStkCall.long + optStkPut.long,
      short: cols.totS >= 0 ? g('totS') : futIndex.short + futStock.short + optIdxCall.short + optIdxPut.short + optStkCall.short + optStkPut.short,
    };
    total.net = total.long - total.short;
    partyRows.push({
      party: party.toUpperCase() === 'PRO' ? 'Pro' : party.toUpperCase() === 'CLIENT' ? 'Client' : party.toUpperCase(),
      futIndex,
      futStock,
      optIdxCall,
      optIdxPut,
      optStkCall,
      optStkPut,
      total,
    });
  }
  return partyRows.length >= 4 ? { date: dateIso, parties: partyRows } : null;
}

/* ── HTTP helpers ── */
async function fetchText(url, headers = {}, timeout = 6000) {
  const res = await fetch(url, { headers: { 'User-Agent': NSE_UA, ...headers }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw Error(`HTTP ${res.status}`);
  return res.text();
}
async function fetchJson(url, headers = {}, timeout = 6000) {
  const res = await fetch(url, { headers: { 'User-Agent': NSE_UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) {
    let detail = '';
    try {
      const txt = await res.text();
      if (txt && txt.length < 400) {
        const j = JSON.parse(txt);
        detail = j?.errors?.[0]?.message || j?.message || '';
      }
    } catch {}
    throw Error(`HTTP ${res.status}${detail ? ' · ' + String(detail).slice(0, 90) : ''}`);
  }
  return res.json();
}
async function getNseCookie() {
  const res = await fetch('https://www.nseindia.com', {
    headers: { 'User-Agent': NSE_UA, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(4500),
  });
  const set = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return set.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

function recentSessions(count = 12) {
  const out = [];
  for (let i = 0; i < count + 12 && out.length < count; i++) {
    const d = istDate(Date.now() - i * DAY_MS);
    if (calendar.isSession(d)) out.push(d);
  }
  return out;
}

async function loadBanList(P) {
  return P.cached('deriv:ban:' + istDate(), async () => {
    try {
      const raw = await fetchText('https://nsearchives.nseindia.com/content/fo/fo_secban.csv', {}, 5000);
      const date = raw.split('\n')[0]?.match(/\d{1,2}[- /]\w+[- /]\d{4}/)?.[0] || istDate();
      const symbols = raw.split(/\r?\n/).slice(1).map((l) => l.split(',').at(-1)?.trim().toUpperCase()).filter((s) => /^[A-Z0-9&.-]{1,24}$/.test(s || ''));
      return { available: true, date, symbols };
    } catch {
      return { available: false, date: null, symbols: [] };
    }
  }, 900000);
}

async function loadParticipants(P) {
  try {
    return await P.cached('deriv:participants-v2:' + istDate(), async () => {
      const sessions = recentSessions(10);
      const fetched = await Promise.all(sessions.map(async (d) => {
        try {
          const text = await P.cached(
            'deriv:poi-day:' + d,
            async () => {
              const raw = await fetchText(`https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_${dateTag(d)}.csv`, {}, 5500);
              const parsed = parseParticipantOiCsv(raw, d);
              if (!parsed) throw Error('Invalid CSV');
              return parsed;
            },
            d === istDate() ? 600000 : 86400000
          );
          return text;
        } catch {
          return null;
        }
      }));
      const valid = fetched.filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
      if (!valid.length) throw Error('NSE Participant OI CSV is temporarily unavailable.');

      const latest = valid[0];
      const d1 = valid[1] || null;
      const d5 = valid[5] || valid.at(-1) || null;
      const segments = ['futIndex', 'futStock', 'optIdxCall', 'optIdxPut', 'optStkCall', 'optStkPut', 'total'];
      const parties = latest.parties.map((p) => {
        const p1 = d1?.parties.find((x) => x.party === p.party);
        const p5 = d5 && d5.date !== latest.date ? d5.parties.find((x) => x.party === p.party) : null;
        const out = { party: p.party };
        for (const seg of segments) {
          out[seg] = {
            ...p[seg],
            chg1d: p1 ? p[seg].net - p1[seg].net : null,
            chg5d: p5 ? p[seg].net - p5[seg].net : null,
          };
        }
        return out;
      });

      const history = valid.slice(0, 8).reverse().map((day) => {
        const row = { date: day.date };
        for (const p of day.parties) {
          row[p.party] = {
            futIndexNet: p.futIndex.net,
            futIndexLS: p.futIndex.lsRatioPct,
            futStockNet: p.futStock.net,
            optIdxCallNet: p.optIdxCall.net,
            optIdxPutNet: p.optIdxPut.net,
          };
        }
        return row;
      });

      return {
        available: true,
        source: 'NSE Clearing (fao_participant_oi CSV · EOD)',
        date: latest.date,
        compare1dDate: d1?.date || null,
        compare5dDate: d5 && d5.date !== latest.date ? d5.date : null,
        sessionsLoaded: valid.length,
        parties,
        history,
      };
    }, 900000);
  } catch (err) {
    return { available: false, error: err?.message || 'NSE Participant OI CSV is temporarily unavailable.', history: [], parties: [] };
  }
}

async function loadFuturesScanner(P, env) {
  return P.cached('deriv:fut-scanner-v1:' + istDate(), async () => {
    const days = recentSessions(6);
    const maps = await Promise.all(days.map(async (d) => {
      try { return await fetchFoDayIndex(d); } catch { return null; }
    }));
    const first = maps.findIndex((m) => m && Object.keys(m).length > 10);
    if (first < 0) return { available: false, error: 'NSE F&O Bhavcopy is temporarily unavailable.', rows: [] };
    const latest = maps[first];
    const prev = maps[first + 1] || {};
    const prev3 = maps[first + 3] || {};

    // Cross-join cash delivery snapshot from D1 (best-effort)
    let cashMap = new Map();
    let cashDate = null;
    try {
      const raw = await env?.SAMATVA_DB?.prepare('SELECT payload FROM conviction_nse_snapshot WHERE model_key=?').bind('nse-full-v2').first('payload');
      if (raw) {
        const snap = JSON.parse(raw);
        cashDate = snap?.date || null;
        for (const r of snap?.rows || []) cashMap.set(r.symbol, r);
      }
    } catch {}

    const ban = await loadBanList(P);
    const banSet = new Set(ban.symbols || []);
    const counts = { 'Long buildup': 0, 'Short covering': 0, 'Short buildup': 0, 'Long unwinding': 0, Neutral: 0 };
    const rows = Object.entries(latest).map(([sym, cur]) => {
      const p1 = prev[sym];
      const p3 = prev3[sym];
      const rollFlag = Boolean((p1 && p1.expiry !== cur.expiry) || (p3 && p3.expiry !== cur.expiry));
      const cash = cashMap.get(sym);
      const oi3ChgPct = p3 && p3.expiry === cur.expiry && p3.oi > 0 ? round(100 * (cur.oi / p3.oi - 1), 1) : null;
      const basisPct = cash?.close > 0 && cur.futClose > 0 ? round((100 * (cur.futClose - cash.close)) / cash.close, 2) : null;
      const divergence = cash && fin(cash.deliveryZScore) && fin(cur.oiChgPct)
        ? (cash.deliveryZScore >= 1.2 && cur.oiChgPct < -1 ? 'High Deliv + Falling OI'
          : cash.deliveryZScore <= -0.8 && cur.oiChgPct > 2 ? 'Low Deliv + Rising OI' : null)
        : null;
      const regime = cur.regime || 'Neutral';
      counts[regime] = (counts[regime] || 0) + 1;
      return {
        symbol: sym,
        isIndex: Boolean(INDEX_MAP[sym]),
        date: cur.date,
        expiry: cur.expiry,
        futClose: round(cur.futClose, 2),
        spotClose: cash?.close ?? null,
        basisPct,
        priceChgPct: round(cur.priceChgPct, 2),
        oi: cur.oi,
        oiDelta: cur.oiDelta,
        oiChgPct: round(cur.oiChgPct, 2),
        oi3ChgPct,
        regime,
        rollFlag,
        banned: banSet.has(sym),
        deliveryPct: cash?.deliveryPct ?? null,
        deliveryZScore: cash?.deliveryZScore ?? null,
        turnoverCr: cash?.turnoverCr ?? null,
        sector: cash?.sector || (INDEX_MAP[sym] ? 'Index' : null),
        cap: cash?.cap || null,
        capRank: cash?.capRank ?? null,
        from52wHighPct: cash?.from52wHighPct ?? null,
        divergence,
      };
    }).sort((a, b) => (b.isIndex - a.isIndex) || Math.abs(b.oiChgPct || 0) - Math.abs(a.oiChgPct || 0));

    return {
      available: true,
      source: 'NSE F&O Bhavcopy (STF/IDF) + Delivery Join',
      date: rows[0]?.date || null,
      cashDate,
      banDate: ban.date,
      banList: ban.symbols,
      counts,
      total: rows.length,
      rows,
    };
  }, 600000);
}

async function fetchUpstoxOptionChain(sym, requestedExpiry, session, Symbols) {
  if (!session?.token) throw Error('No active Upstox session for this account');
  const instKey = INDEX_MAP[sym]?.upstoxKey || (() => {
    const row = typeof Symbols?.findNse === 'function'
      ? Symbols.findNse(sym)
      : Symbols?.list?.().find((r) => r.symbol === sym && r.exchange === 'NSE' && /^IN[A-Z0-9]{10}$/.test(r.isin || ''));
    return row && /^IN[A-Z0-9]{10}$/.test(row.isin || '') ? 'NSE_EQ|' + row.isin : null;
  })();
  if (!instKey) throw Error(`No Upstox instrument key mapped for ${sym}`);
  const headers = { Authorization: 'Bearer ' + session.token, Accept: 'application/json', 'User-Agent': 'Equora/1.0' };
  const contractsRes = await fetchJson(UPSTOX_API + '/v2/option/contract?' + new URLSearchParams({ instrument_key: instKey }), headers, 7500);
  if (contractsRes?.status !== 'success' || !Array.isArray(contractsRes.data)) throw Error('Upstox returned no option contracts');
  const today = istDate();
  const expiries = [...new Set(contractsRes.data.map((r) => r.expiry).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d >= today))].sort();
  if (!expiries.length) throw Error(`No active option expiries found for ${sym}`);
  const target = requestedExpiry && expiries.includes(parseExpiryDate(requestedExpiry)) ? parseExpiryDate(requestedExpiry) : expiries[0];
  const chainRes = await fetchJson(UPSTOX_API + '/v2/option/chain?' + new URLSearchParams({ instrument_key: instKey, expiry_date: target }), headers, 9000);
  if (chainRes?.status !== 'success' || !Array.isArray(chainRes.data) || !chainRes.data.length) throw Error(`Upstox returned empty chain for ${sym} (${target})`);

  const side = (entry) => {
    if (!entry) return null;
    const m = entry.market_data || {}, g = entry.option_greeks || {};
    const oi = num(m.oi), prevOi = num(m.prev_oi);
    return {
      oi,
      changeOI: fin(oi) && fin(prevOi) ? oi - prevOi : null,
      volume: num(m.volume),
      price: num(m.ltp),
      prevPrice: num(m.close_price),
      bid: num(m.bid_price),
      ask: num(m.ask_price),
      iv: num(g.iv),
      delta: num(g.delta),
      gamma: num(g.gamma),
      theta: num(g.theta),
      vega: num(g.vega),
      rho: num(g.rho),
    };
  };
  const spot = num(chainRes.data.find((x) => num(x.underlying_spot_price) > 0)?.underlying_spot_price);
  if (!(spot > 0)) throw Error(`Upstox chain missing underlying spot price for ${sym}`);
  const rawRows = chainRes.data.map((x) => ({ strike: num(x.strike_price), call: side(x.call_options), put: side(x.put_options) }));
  return { source: 'Upstox Live Option Chain', spot, expiry: target, expiries, rawRows, timestamp: new Date().toISOString() };
}

async function fetchNseOptionChain(sym, requestedExpiry) {
  const cookie = await getNseCookie();
  const isIdx = Boolean(INDEX_MAP[sym]);
  const url = isIdx
    ? `https://www.nseindia.com/api/option-chain-indices?symbol=${encodeURIComponent(INDEX_MAP[sym].nse)}`
    : `https://www.nseindia.com/api/option-chain-equities?symbol=${encodeURIComponent(sym)}`;
  const payload = await fetchJson(url, { Referer: 'https://www.nseindia.com/option-chain', ...(cookie ? { Cookie: cookie } : {}) }, 6500);
  const rec = payload?.records;
  const spot = num(rec?.underlyingValue);
  const expiriesRaw = Array.isArray(rec?.expiryDates) ? rec.expiryDates : [];
  if (!(spot > 0) || !Array.isArray(rec?.data) || !rec.data.length) return null;

  const isoTarget = requestedExpiry ? parseExpiryDate(requestedExpiry) : null;
  const matchRaw = isoTarget
    ? expiriesRaw.find((e) => parseExpiryDate(e) === isoTarget) || expiriesRaw[0]
    : expiriesRaw[0];
  const filtered = matchRaw ? rec.data.filter((r) => r.expiryDate === matchRaw) : rec.data;

  const side = (leg) => leg ? ({
    oi: num(leg.openInterest),
    changeOI: num(leg.changeinOpenInterest),
    volume: num(leg.totalTradedVolume),
    price: num(leg.lastPrice),
    prevPrice: num(leg.lastPrice) != null && num(leg.change) != null ? num(leg.lastPrice) - num(leg.change) : null,
    bid: num(leg.bidprice),
    ask: num(leg.askPrice),
    iv: num(leg.impliedVolatility) > 0 ? num(leg.impliedVolatility) : null,
    delta: null, gamma: null, theta: null, vega: null, rho: null,
  }) : null;

  const rawRows = filtered.map((r) => ({ strike: num(r.strikePrice), call: side(r.CE), put: side(r.PE) }));
  return {
    source: 'NSE Option Chain (Public)',
    spot,
    expiry: matchRaw,
    expiries: expiriesRaw,
    rawRows,
    timestamp: rec?.timestamp || null,
  };
}

const liveChainCache = new Map();
const liveChainInFlight = new Map();
function isNseOpenNow(ms = Date.now()) {
  const d = new Date(ms + IST_OFFSET);
  const day = d.getUTCDay();
  if (day === 0 || day === 6) return false;
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  return mins >= 540 && mins <= 945;
}

async function loadRolloverEngine(P, env) {
  return P.cached('deriv:rollover-v1:' + istDate(), async () => {
    const days = recentSessions(6);
    const maps = await Promise.all(days.map(async (d) => {
      try { return await fetchFoTermStructureDay(d); } catch { return null; }
    }));
    const first = maps.findIndex((m) => m && Object.keys(m).length > 10);
    if (first < 0) throw Error('NSE F&O term-structure Bhavcopy is temporarily unavailable.');
    const latest = maps[first];
    const prev = maps[first + 1] || {};

    let cashMap = new Map();
    let cashDate = null;
    try {
      const raw = await env?.SAMATVA_DB?.prepare('SELECT payload FROM conviction_nse_snapshot WHERE model_key=?').bind('nse-full-v2').first('payload');
      if (raw) {
        const snap = JSON.parse(raw);
        cashDate = snap?.date || null;
        for (const r of snap?.rows || []) cashMap.set(r.symbol, r);
      }
    } catch {}

    const ban = await loadBanList(P);
    const banSet = new Set(ban.symbols || []);
    const counts = {};
    const rows = [];
    const sectorAcc = new Map();

    for (const [sym, cur] of Object.entries(latest)) {
      const m = computeRolloverMetrics(sym, cur, prev[sym] || null, cashMap.get(sym) || null, banSet.has(sym));
      if (!m) continue;
      rows.push(m);
      counts[m.verdict] = (counts[m.verdict] || 0) + 1;
      if (!m.isIndex && m.sector) {
        let acc = sectorAcc.get(m.sector);
        if (!acc) acc = { sector: m.sector, count: 0, oiVal: 0, rollWeighted: 0, carryWeighted: 0, carryWeight: 0, bull: 0, bear: 0, totalOiChg: 0 };
        const w = Math.max(1, m.oiValueCr || 1);
        acc.count++;
        acc.oiVal += w;
        acc.rollWeighted += m.rolloverPct * w;
        if (fin(m.annCarryPct)) { acc.carryWeighted += m.annCarryPct * w; acc.carryWeight += w; }
        if (m.tone === 'good') acc.bull++;
        if (m.tone === 'bad') acc.bear++;
        if (fin(m.combinedOiChgPct)) acc.totalOiChg += m.combinedOiChgPct;
        sectorAcc.set(m.sector, acc);
      }
    }

    rows.sort((a, b) => (b.isIndex - a.isIndex) || (b.oiValueCr || 0) - (a.oiValueCr || 0));
    const sectors = [...sectorAcc.values()].map((s) => ({
      sector: s.sector,
      count: s.count,
      oiValueCr: round(s.oiVal, 0),
      avgRollPct: round(s.rollWeighted / Math.max(1, s.oiVal), 1),
      avgAnnCarryPct: s.carryWeight > 0 ? round(s.carryWeighted / s.carryWeight, 2) : null,
      bullCount: s.bull,
      bearCount: s.bear,
      bias: s.bull > s.bear ? 'bull' : s.bear > s.bull ? 'bear' : 'neutral',
      avgOiChgPct: round(s.totalOiChg / Math.max(1, s.count), 2),
    })).sort((a, b) => (b.oiValueCr || 0) - (a.oiValueCr || 0));

    const stocks = rows.filter((r) => !r.isIndex);
    const totalOiVal = stocks.reduce((s, r) => s + (r.oiValueCr || 0), 0) || 1;
    const avgRollPct = round(stocks.reduce((s, r) => s + r.rolloverPct * (r.oiValueCr || 0), 0) / totalOiVal, 1);
    const carryRows = stocks.filter((r) => fin(r.annCarryPct));
    const carryW = carryRows.reduce((s, r) => s + (r.oiValueCr || 0), 0) || 1;
    const avgAnnCarryPct = carryRows.length ? round(carryRows.reduce((s, r) => s + r.annCarryPct * (r.oiValueCr || 0), 0) / carryW, 2) : null;

    const indices = rows.filter((r) => r.isIndex && INDEX_MAP[r.symbol]).slice(0, 5);
    const bullishRolls = stocks.filter((r) => r.verdict === 'Bullish Long Roll').sort((a, b) => b.rolloverPct - a.rolloverPct).slice(0, 8);
    const bearishRolls = stocks.filter((r) => r.verdict === 'Bearish Short Roll').sort((a, b) => b.rolloverPct - a.rolloverPct).slice(0, 8);
    const smartMoney = stocks.filter((r) => r.smartMoneyTruth).sort((a, b) => Math.abs(b.deliveryZScore || 0) - Math.abs(a.deliveryZScore || 0)).slice(0, 8);
    const abnormalCarry = stocks.filter((r) => r.abnormalCarry).sort((a, b) => (a.annCarryPct ?? 99) - (b.annCarryPct ?? 99)).slice(0, 10);
    const banSurge = stocks.filter((r) => r.banned || (r.combinedOiChgPct ?? 0) >= 8).sort((a, b) => (b.banned - a.banned) || (b.combinedOiChgPct || 0) - (a.combinedOiChgPct || 0)).slice(0, 8);

    const bullTotal = (counts['Bullish Long Roll'] || 0) + (counts['Fresh Longs'] || 0) + (counts['Short Covering'] || 0);
    const bearTotal = (counts['Bearish Short Roll'] || 0) + (counts['Fresh Shorts'] || 0) + (counts['Long Unwinding'] || 0);
    const headlineTone = bullTotal > bearTotal * 1.15 ? 'good' : bearTotal > bullTotal * 1.15 ? 'bad' : 'warn';
    const headlineVerdict = headlineTone === 'good' ? 'BULLISH ROLLOVER BIAS' : headlineTone === 'bad' ? 'BEARISH ROLLOVER BIAS' : 'MIXED / SELECTIVE ROLL';

    return {
      available: true,
      source: 'NSE F&O Bhavcopy (Near + Next + Far Futures) + Cash Delivery Join',
      date: rows[0]?.date || null,
      cashDate,
      nearExpiry: rows[0]?.nearExpiry || null,
      nextExpiry: rows[0]?.nextExpiry || null,
      dteNear: rows[0]?.dteNear ?? null,
      banDate: ban.date,
      banList: ban.symbols,
      summary: {
        headlineVerdict,
        headlineTone,
        avgRollPct,
        avgAnnCarryPct,
        bullTotal,
        bearTotal,
        smartMoneyCount: stocks.filter((r) => r.smartMoneyTruth).length,
        abnormalCarryCount: stocks.filter((r) => r.abnormalCarry).length,
        banCount: ban.symbols?.length || 0,
        riskFreeBenchmarkPct: 6.5,
      },
      counts,
      indices,
      sectors,
      highlights: { bullishRolls, bearishRolls, smartMoney, abnormalCarry, banSurge },
      total: rows.length,
      rows,
    };
  }, 600000);
}

export async function routeDerivativesDesk(request, env, url, { P, monitor, Symbols, upstoxSession }) {
  const view = (url.searchParams.get('view') || 'chain').toLowerCase();
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });

  if (view === 'participants' || view === 'positioning') {
    const [participants, ban] = await Promise.all([loadParticipants(P), loadBanList(P)]);
    return json({ ...participants, ban });
  }
  if (view === 'futures') {
    return json(await loadFuturesScanner(P, env));
  }
  if (view === 'rollover') {
    try {
      return json(await loadRolloverEngine(P, env));
    } catch (err) {
      return json({ available: false, error: err?.message || 'Rollover data unavailable.', rows: [] });
    }
  }

  // Default: view === 'chain'
  const sym = normalizeDerivSymbol(url.searchParams.get('symbol') || 'NIFTY');
  const reqExp = (url.searchParams.get('expiry') || '').trim();
  const fresh = url.searchParams.get('fresh') === '1';
  const session = upstoxSession ? await upstoxSession(request, env, url).catch(() => null) : null;
  // Isolate cache strictly by session presence + token hash suffix to avoid cross-account leakage
  const tokenTag = session?.token ? 'u_' + String(session.token.length) + '_' + session.token.slice(-6) : 'n';
  const cacheKey = `deriv:chain-v2:${tokenTag}:${sym}:${reqExp || 'near'}`;
  const ttlMs = isNseOpenNow() ? 12000 : 45000;

  if (!fresh) {
    const hit = liveChainCache.get(cacheKey);
    if (hit && Date.now() - hit.at < ttlMs) return json({ ...hit.data, cached: true });
    const inflight = liveChainInFlight.get(cacheKey);
    if (inflight) return json(await inflight);
  }

  const work = (async () => {
    const diagnostics = [];
    const [ban, futIdx, chainRaw] = await Promise.all([
      loadBanList(P),
      loadFuturesScanner(P, env).catch(() => null),
      (async () => {
        if (session?.token) {
          try {
            const up = await fetchUpstoxOptionChain(sym, reqExp, session, Symbols);
            if (up) return up;
            diagnostics.push('Upstox: empty response');
          } catch (err) {
            diagnostics.push('Upstox: ' + (err?.message || 'failed'));
          }
        } else {
          diagnostics.push('Upstox: not connected for this account');
        }
        try {
          const nse = await fetchNseOptionChain(sym, reqExp);
          if (nse) return nse;
          diagnostics.push('NSE Public: empty response');
        } catch (err) {
          diagnostics.push('NSE Public: ' + (err?.message || 'failed'));
        }
        return null;
      })(),
    ]);

    const futMatch = futIdx?.rows?.find((r) => r.symbol === sym) || null;
    const isBan = ban?.symbols?.includes(sym) || false;
    if (!chainRaw) {
      return {
        available: false,
        symbol: sym,
        isIndex: Boolean(INDEX_MAP[sym]),
        isFnO: Boolean(futMatch || INDEX_MAP[sym]),
        upstoxConnected: Boolean(session?.token),
        diagnostics,
        futures: futMatch,
        ban: { date: ban?.date || null, listed: isBan },
        reason: futMatch || INDEX_MAP[sym]
          ? `Option chain unavailable right now (${diagnostics.join(' · ') || 'upstream blocked'}).`
          : `${sym} does not trade in NSE F&O (Cash-only equity — never penalized).`,
      };
    }

    const enriched = enrichChainWithGreeksAndGex({
      symbol: sym,
      source: chainRaw.source,
      spot: chainRaw.spot,
      expiry: chainRaw.expiry,
      expiries: chainRaw.expiries,
      rawRows: chainRaw.rawRows,
      futures: futMatch ? (() => {
        const futIsSameDay = futMatch.date === istDate() || !isNseOpenNow();
        return {
          expiry: futMatch.expiry,
          price: futMatch.futClose,
          basisPts: futIsSameDay && fin(futMatch.futClose) && fin(chainRaw.spot) ? round(futMatch.futClose - chainRaw.spot, 2) : null,
          basisPct: futIsSameDay && fin(futMatch.futClose) && chainRaw.spot > 0 ? round((100 * (futMatch.futClose - chainRaw.spot)) / chainRaw.spot, 2) : null,
          basisNote: futIsSameDay ? null : `EOD futures close (${futMatch.date}) — omitted live basis vs spot to avoid stale mismatch`,
          oi: futMatch.oi,
          oiDelta: futMatch.oiDelta,
          oiChgPct: futMatch.oiChgPct,
          regime: futMatch.regime,
          date: futMatch.date,
        };
      })() : null,
      ban: { date: ban?.date || null, listed: isBan },
      timestamp: chainRaw.timestamp,
    });

    if (!enriched) {
      return { available: false, symbol: sym, diagnostics, futures: futMatch, ban: { date: ban?.date || null, listed: isBan }, reason: 'Option chain returned empty rows.' };
    }
    const payload = { ...enriched, upstoxConnected: Boolean(session?.token), marketOpen: isNseOpenNow(), diagnostics, cached: false };
    if (liveChainCache.size > 24) liveChainCache.delete(liveChainCache.keys().next().value);
    liveChainCache.set(cacheKey, { data: payload, at: Date.now() });
    return payload;
  })();

  liveChainInFlight.set(cacheKey, work);
  try {
    return json(await work);
  } finally {
    if (liveChainInFlight.get(cacheKey) === work) liveChainInFlight.delete(cacheKey);
  }
}
