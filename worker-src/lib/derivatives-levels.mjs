const INDEX_SYMBOLS = new Set(['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTYNXT50']);
const NSE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);

function normalizeNseSym(raw) {
  const s = String(raw || 'NIFTY').trim().toUpperCase().replace(/^(?:NSE|BSE):/, '').replace(/\.(?:NS|BO)$/, '');
  if (s === 'NIFTY50' || s === '^NSEI') return 'NIFTY';
  if (s === 'NIFTYBANK' || s === '^NSEBANK') return 'BANKNIFTY';
  return s;
}

async function fetchNseCookie() {
  const res = await fetch('https://www.nseindia.com', {
    headers: {
      'User-Agent': NSE_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(4500),
  });
  const cookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean);
  return cookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

async function fetchNseJson(url, cookie) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': NSE_UA,
      Accept: 'application/json,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://www.nseindia.com/option-chain',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) throw new Error('NSE option feed returned HTTP ' + res.status);
  return res.json();
}

export function analyzeOptionChainPayload(payload, sym, futuresInfo = null) {
  const rec = payload?.records;
  const spot = num(rec?.underlyingValue);
  const expiries = Array.isArray(rec?.expiryDates) ? rec.expiryDates : [];
  const nearExpiry = expiries[0] || null;
  const allRows = Array.isArray(rec?.data) ? rec.data : [];
  if (!(spot > 0) || !allRows.length) return null;

  const filtered = nearExpiry ? allRows.filter((r) => r.expiryDate === nearExpiry) : allRows;
  const strikeMap = new Map();
  let complete=!!nearExpiry, callChange=0, putChange=0;
  let totalCallOI = 0;
  let totalPutOI = 0;

  for (const row of filtered) {
    const strike = num(row?.strikePrice);
    if (!(strike > 0)) continue;
    const ce = row.CE || null;
    const pe = row.PE || null;
    if(strikeMap.has(strike))return null;
    if([ce,pe].some(v=>num(v?.openInterest)==null||num(v?.openInterest)<0||num(v?.changeinOpenInterest)==null))complete=false;
    callChange+=num(ce?.changeinOpenInterest)??0;putChange+=num(pe?.changeinOpenInterest)??0;
    const ceOI = num(ce?.openInterest) || 0;
    const peOI = num(pe?.openInterest) || 0;
    const ceChgOI = num(ce?.changeinOpenInterest) || 0;
    const peChgOI = num(pe?.changeinOpenInterest) || 0;
    const ceLtp = num(ce?.lastPrice);
    const peLtp = num(pe?.lastPrice);
    totalCallOI += ceOI;
    totalPutOI += peOI;
    strikeMap.set(strike, {
      strike,
      call: ce ? { oi: ceOI, changeOI: ceChgOI, price: ceLtp, iv: num(ce.impliedVolatility) } : null,
      put: pe ? { oi: peOI, changeOI: peChgOI, price: peLtp, iv: num(pe.impliedVolatility) } : null,
    });
  }

  const rows = [...strikeMap.values()].sort((a, b) => a.strike - b.strike);
  if (!rows.length) return null;

  // ATM Straddle & Max Pain
  const atm = rows.reduce((best, r) => (Math.abs(r.strike - spot) < Math.abs(best.strike - spot) ? r : best), rows[0]);
  const atmCe = atm.call?.price || 0;
  const atmPe = atm.put?.price || 0;
  const straddlePts = atmCe > 0 && atmPe > 0 ? Number((atmCe + atmPe).toFixed(2)) : null;

  // Max Pain (O(S) prefix-sum calculation across local strikes near spot)
  const localStrikes = rows;
  let maxPain = atm.strike;
  if (localStrikes.length) {
    let totalPutLoss = 0, totalPutOI = 0;
    for (let i = 0; i < localStrikes.length; i++) {
      const r = localStrikes[i];
      const pOI = r.put?.oi || 0;
      totalPutOI += pOI;
      totalPutLoss += r.strike * pOI;
    }
    let callCumOI = 0, callWeightedStrike = 0;
    let putPrefixOI = 0, putPrefixWeighted = 0;
    let bestPain = Infinity;
    for (let i = 0; i < localStrikes.length; i++) {
      const cStrike = localStrikes[i].strike;
      const cOI = localStrikes[i].call?.oi || 0;
      const pOI = localStrikes[i].put?.oi || 0;
      putPrefixOI += pOI;
      putPrefixWeighted += cStrike * pOI;
      const callPain = cStrike * callCumOI - callWeightedStrike;
      const putPain = (totalPutLoss - putPrefixWeighted) - cStrike * (totalPutOI - putPrefixOI);
      const payout = callPain + putPain;
      if (payout < bestPain) {
        bestPain = payout;
        maxPain = cStrike;
      }
      callCumOI += cOI;
      callWeightedStrike += cStrike * cOI;
    }
  }

  const bandRows = rows.filter((r) => r.strike >= spot * 0.94 && r.strike <= spot * 1.06);
  const ceWalls = bandRows
    .filter((r) => r.strike >= spot * 0.995 && (r.call?.oi || 0) > 0)
    .sort((a, b) => (b.call?.oi || 0) - (a.call?.oi || 0))
    .slice(0, 3)
    .map((r, i) => ({
      strike: r.strike,
      oi: r.call.oi,
      changeOI: r.call.changeOI,
      price: r.call.price,
      side: 'resistance',
      role: i === 0 ? 'Max Call OI Wall' : 'Call OI Cluster',
    }));

  const peWalls = bandRows
    .filter((r) => r.strike <= spot * 1.005 && (r.put?.oi || 0) > 0)
    .sort((a, b) => (b.put?.oi || 0) - (a.put?.oi || 0))
    .slice(0, 3)
    .map((r, i) => ({
      strike: r.strike,
      oi: r.put.oi,
      changeOI: r.put.changeOI,
      price: r.put.price,
      side: 'support',
      role: i === 0 ? 'Max Put OI Wall' : 'Put OI Cluster',
    }));

  const pcr = totalCallOI > 0 ? Number((totalPutOI / totalCallOI).toFixed(2)) : null;
  const futuresPrice = num(futuresInfo?.price);
  const futuresBasis = futuresPrice > 0 ? Number((futuresPrice - spot).toFixed(2)) : null;

  const atmCallIv = num(atm.call?.iv);
  const atmPutIv = num(atm.put?.iv);
  const atmIV = atmCallIv > 0 && atmPutIv > 0
    ? Number(((atmCallIv + atmPutIv) / 2).toFixed(2))
    : (atmCallIv > 0 ? Number(atmCallIv.toFixed(2)) : atmPutIv > 0 ? Number(atmPutIv.toFixed(2)) : null);

  return {
    available: true,
    symbol: sym,
    source: 'NSE Option Chain (Public)',
    retrievedAt: new Date().toISOString(),
    expiry: nearExpiry,
    expiries: expiries.slice(0, 4),
    spot,
    atmIV,
    futuresPrice,
    futuresContract: futuresInfo?.contract || null,
    futuresBasis,
    pcr: complete?pcr:null,
    maxPain: complete&&(totalCallOI+totalPutOI)>0?maxPain:null,
    timestamp: rec.timestamp||null,
    callChangePct: complete&&totalCallOI>callChange?100*callChange/(totalCallOI-callChange):null,
    putChangePct: complete&&totalPutOI>putChange?100*putChange/(totalPutOI-putChange):null,
    atmStrike: atm.strike,
    straddlePts,
    impliedUpper: straddlePts ? Number((spot + straddlePts).toFixed(2)) : null,
    impliedLower: straddlePts ? Number((spot - straddlePts).toFixed(2)) : null,
    ceWalls,
    peWalls,
    rows: bandRows,
  };
}

export async function routeDerivativesLevels(rawSymbol, monitor, P) {
  const sym = normalizeNseSym(rawSymbol);
  if (!sym || sym === 'SENSEX' || sym === 'INDIA_VIX' || sym.includes('.')) {
    return { available: false, symbol: sym, reason: 'Public NSE option chain covers NIFTY, BANKNIFTY & NSE F&O stocks.' };
  }

  return P.cached('derivatives-levels:' + sym, async () => {
    let futuresInfo = null;
    try {
      const cookie = await fetchNseCookie();
      const isIdx = INDEX_SYMBOLS.has(sym);
      const chainUrl = isIdx
        ? `https://www.nseindia.com/api/option-chain-indices?symbol=${encodeURIComponent(sym)}`
        : `https://www.nseindia.com/api/option-chain-equities?symbol=${encodeURIComponent(sym)}`;

      const futTask = sym === 'NIFTY'
        ? fetchNseJson('https://www.nseindia.com/api/liveEquity-derivatives?index=nse50_fut', cookie).catch(() => null)
        : sym === 'BANKNIFTY'
          ? fetchNseJson('https://www.nseindia.com/api/liveEquity-derivatives?index=nsebank_fut', cookie).catch(() => null)
          : monitor?.activeFutures?.().catch(() => null);

      const [chainRes, futRes] = await Promise.allSettled([fetchNseJson(chainUrl, cookie), futTask]);

      if (futRes.status === 'fulfilled' && futRes.value) {
        if (Array.isArray(futRes.value.data) && futRes.value.data[0]?.lastPrice > 0) {
          futuresInfo = { price: Number(futRes.value.data[0].lastPrice), contract: futRes.value.data[0].contract || sym + ' FUT' };
        } else if (Array.isArray(futRes.value.rows)) {
          const match = futRes.value.rows.filter((r) => r.symbol === sym).sort((a, b) => a.expiry.localeCompare(b.expiry))[0];
          if (match?.price > 0) futuresInfo = { price: match.price, contract: match.contract };
        }
      }

      if (chainRes.status === 'fulfilled' && chainRes.value) {
        const analyzed = analyzeOptionChainPayload(chainRes.value, sym, futuresInfo);
        if (analyzed) return analyzed;
      }
    } catch {}

    return {
      available: false,
      symbol: sym,
      futuresPrice: futuresInfo?.price || null,
      futuresContract: futuresInfo?.contract || null,
      reason: 'NSE option chain snapshot is currently unavailable; using structural, CPR, Camarilla, VWAP & liquidity battle levels.',
    };
  }, 45000);
}
