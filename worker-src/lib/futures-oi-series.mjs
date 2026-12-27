const REPORT_ROOT = 'https://nsearchives.nseindia.com';
const IST_OFFSET = 19800000;
const DAY_MS = 86400000;
const memoryDays = new Map();

const num = v => v?.trim() && Number.isFinite(Number(v)) ? Number(v) : null;
const pct = (now, prior) => Number.isFinite(now) && now >= 0 && prior > 0 ? 100 * (now / prior - 1) : null;
const istDate = ms => new Date(ms + IST_OFFSET).toISOString().slice(0, 10);
const archiveName = date => 'BhavCopy_NSE_FO_0_0_0_' + date.replaceAll('-', '') + '_F_0000.csv';
const archiveUrl = date => REPORT_ROOT + '/content/fo/' + archiveName(date) + '.zip';

function foRegime(priceChg, oiChg) {
  if (!Number.isFinite(priceChg) || !Number.isFinite(oiChg)) return 'Neutral';
  if (priceChg > 0 && oiChg > 0) return 'Long buildup';
  if (priceChg > 0 && oiChg < 0) return 'Short covering';
  if (priceChg < 0 && oiChg > 0) return 'Short buildup';
  if (priceChg < 0 && oiChg < 0) return 'Long unwinding';
  return 'Neutral';
}

async function unpackZipCsv(bytes, expectedName) {
  const view = new DataView(bytes);
  if (view.byteLength < 30 || view.byteLength > 8_000_000 || view.getUint32(0, true) !== 0x04034b50) {
    throw Error('Unsupported NSE F&O archive format.');
  }
  let footer = view.byteLength - 22;
  const earliest = Math.max(0, footer - 65535);
  while (footer >= earliest && (view.getUint32(footer, true) !== 0x06054b50 ||
    footer + 22 + view.getUint16(footer + 20, true) !== view.byteLength)) footer--;
  if (footer < earliest || view.getUint16(footer + 10, true) !== 1) throw Error('Invalid ZIP footer.');
  const central = view.getUint32(footer + 16, true);
  if (central + 46 > footer || view.getUint32(central, true) !== 0x02014b50 ||
      view.getUint32(central + 42, true) !== 0 || view.getUint16(central + 10, true) !== 8 ||
      (view.getUint16(central + 8, true) & 1)) throw Error('Unsupported compression.');
  const size = view.getUint32(central + 20, true);
  const uncompressed = view.getUint32(central + 24, true);
  const fileLength = view.getUint16(26, true);
  const start = 30 + fileLength + view.getUint16(28, true);
  const filename = new TextDecoder().decode(bytes.slice(30, 30 + fileLength));
  if (filename !== expectedName || !size || start + size > central || !uncompressed || uncompressed > 32_000_000) {
    throw Error('Archive entry mismatch.');
  }
  const stream = new Blob([bytes.slice(start, start + size)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const report = await new Response(stream).arrayBuffer();
  return new TextDecoder().decode(report);
}

function parseDailyFoIndex(csvText, date) {
  const headerEnd = csvText.indexOf('\n');
  if (headerEnd < 0) return {};
  const fields = csvText.slice(0, headerEnd).trim().split(',');
  const col = Object.fromEntries(fields.map((f, i) => [f, i]));
  const req = ['TradDt', 'FinInstrmTp', 'TckrSymb', 'FininstrmActlXpryDt', 'ClsPric', 'PrvsClsgPric', 'OpnIntrst', 'ChngInOpnIntrst', 'TtlTradgVol'];
  if (req.some(f => !Object.hasOwn(col, f))) return {};
  const map = {};
  for (const marker of [',STF,', ',IDF,']) {
    for (let match = csvText.indexOf(marker, headerEnd); match !== -1; match = csvText.indexOf(marker, match + marker.length)) {
      const start = csvText.lastIndexOf('\n', match) + 1;
      const end = csvText.indexOf('\n', match);
      const row = csvText.slice(start, end === -1 ? csvText.length : end).trimEnd().split(',');
      if (row[col.TradDt] !== date) continue;
      const instType = row[col.FinInstrmTp];
      if (instType !== 'STF' && instType !== 'IDF') continue;
      const sym = row[col.TckrSymb], expiry = row[col.FininstrmActlXpryDt];
      if (!sym || !/^\d{4}-\d{2}-\d{2}$/.test(expiry || '') || expiry < date) continue;
      const prev = map[sym];
      if (prev && prev.expiry <= expiry) continue;
      const close = num(row[col.ClsPric]), prior = num(row[col.PrvsClsgPric]);
      const oi = num(row[col.OpnIntrst]), oiDelta = num(row[col.ChngInOpnIntrst]);
      const traded = (num(row[col.TtlTradgVol]) ?? 0) > 0;
      const priceChgPct = traded && close > 0 ? pct(close, prior) : null;
      const oiChgPct = oi !== null && oiDelta !== null ? pct(oi, oi - oiDelta) : null;
      map[sym] = {date, expiry, futClose: close, priceChgPct, oi, oiDelta, oiChgPct, regime: foRegime(priceChgPct, oiChgPct)};
    }
  }
  return map;
}

function parseTermStructureCsv(csvText, date) {
  const headerEnd = csvText.indexOf('\n');
  if (headerEnd < 0) return {};
  const fields = csvText.slice(0, headerEnd).trim().split(',');
  const col = Object.fromEntries(fields.map((f, i) => [f, i]));
  const req = ['TradDt', 'FinInstrmTp', 'TckrSymb', 'FininstrmActlXpryDt', 'ClsPric', 'PrvsClsgPric', 'OpnIntrst', 'ChngInOpnIntrst', 'TtlTradgVol'];
  if (req.some(f => !Object.hasOwn(col, f))) return {};
  const valCol = Object.hasOwn(col, 'TtlTrfVal') ? col.TtlTrfVal : -1;
  const undCol = Object.hasOwn(col, 'UndrlygPric') ? col.UndrlygPric : -1;
  const map = {};
  for (const marker of [',STF,', ',IDF,']) {
    for (let match = csvText.indexOf(marker, headerEnd); match !== -1; match = csvText.indexOf(marker, match + marker.length)) {
      const start = csvText.lastIndexOf('\n', match) + 1;
      const end = csvText.indexOf('\n', match);
      const row = csvText.slice(start, end === -1 ? csvText.length : end).trimEnd().split(',');
      if (row[col.TradDt] !== date) continue;
      const instType = row[col.FinInstrmTp];
      if (instType !== 'STF' && instType !== 'IDF') continue;
      const sym = row[col.TckrSymb], expiry = row[col.FininstrmActlXpryDt];
      if (!sym || !/^\d{4}-\d{2}-\d{2}$/.test(expiry || '') || expiry < date) continue;
      const close = num(row[col.ClsPric]), prior = num(row[col.PrvsClsgPric]);
      const oi = num(row[col.OpnIntrst]) ?? 0, oiDelta = num(row[col.ChngInOpnIntrst]);
      const vol = num(row[col.TtlTradgVol]) ?? 0;
      const turnoverCr = valCol >= 0 && num(row[valCol]) !== null ? num(row[valCol]) / 1e7 : null;
      const spotClose = undCol >= 0 && num(row[undCol]) > 0 ? num(row[undCol]) : null;
      if (!map[sym]) map[sym] = { date, instType, spotClose, contracts: [] };
      if (!map[sym].spotClose && spotClose) map[sym].spotClose = spotClose;
      map[sym].contracts.push({
        expiry,
        close,
        prior,
        priceChgPct: vol > 0 && close > 0 ? pct(close, prior) : null,
        oi,
        oiDelta,
        vol,
        turnoverCr,
      });
    }
  }
  for (const entry of Object.values(map)) {
    entry.contracts.sort((a, b) => a.expiry.localeCompare(b.expiry));
    if (entry.contracts.length > 3) entry.contracts = entry.contracts.slice(0, 3);
  }
  return map;
}

const memoryTermDays = new Map();
export async function fetchFoTermStructureDay(date) {
  if (memoryTermDays.has(date)) return memoryTermDays.get(date);
  const url = archiveUrl(date);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheReq = new Request(url + '?samatva=fo-term-v1');
  if (cache) {
    const hit = await cache.match(cacheReq).catch(() => null);
    if (hit) {
      const parsed = await hit.json();
      if (memoryTermDays.size > 12) memoryTermDays.delete(memoryTermDays.keys().next().value);
      memoryTermDays.set(date, parsed);
      return parsed;
    }
  }
  try {
    const res = await fetch(url, {headers: {Accept: 'application/zip, application/octet-stream', 'User-Agent': 'Mozilla/5.0'}, signal: AbortSignal.timeout(4500)});
    if (!res.ok) return null;
    const text = await unpackZipCsv(await res.arrayBuffer(), archiveName(date));
    const index = parseTermStructureCsv(text, date);
    if (!Object.keys(index).length) return null;
    if (memoryTermDays.size > 12) memoryTermDays.delete(memoryTermDays.keys().next().value);
    memoryTermDays.set(date, index);
    if (cache) await cache.put(cacheReq, Response.json(index, {headers: {'Cache-Control': 'public, max-age=43200'}})).catch(() => {});
    return index;
  } catch {
    return null;
  }
}

export function computeRolloverMetrics(symbol, cur, prev = null, cash = null, isBan = false, riskFreePct = 6.5) {
  const contracts = Array.isArray(cur?.contracts) ? cur.contracts : [];
  if (!contracts.length) return null;
  const near = contracts[0];
  const next = contracts[1] || null;
  const far = contracts[2] || null;
  const combinedOI = contracts.reduce((s, c) => s + (c.oi || 0), 0);
  const nextFarOI = (next?.oi || 0) + (far?.oi || 0);
  const rolloverPct = combinedOI > 0 ? Number(((100 * nextFarOI) / combinedOI).toFixed(1)) : 0;
  const totalTurnoverCr = contracts.reduce((s, c) => s + (c.turnoverCr || 0), 0);
  const oiValueCr = near.close > 0 ? Number(((combinedOI * near.close) / 1e7).toFixed(1)) : null;

  const priorCombinedOI = prev?.contracts?.length ? prev.contracts.reduce((s, c) => s + (c.oi || 0), 0) : null;
  const combinedOiChgPct = priorCombinedOI > 0 ? Number(((100 * (combinedOI - priorCombinedOI)) / priorCombinedOI).toFixed(2)) : null;

  const daysBetween = (a, b) => {
    const ms = Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z');
    return Number.isFinite(ms) && ms > 0 ? Math.round(ms / DAY_MS) : null;
  };
  const dteNear = cur.date ? daysBetween(cur.date, near.expiry) : null;
  const rollGapDays = next ? daysBetween(near.expiry, next.expiry) : null;
  const rollCostPts = next && near.close > 0 && next.close > 0 ? Number((next.close - near.close).toFixed(2)) : null;
  const rollCostPct = rollCostPts !== null ? Number(((100 * rollCostPts) / near.close).toFixed(3)) : null;
  const annCarryPct = rollCostPct !== null && rollGapDays > 0 ? Number(((rollCostPct * 365) / rollGapDays).toFixed(2)) : null;

  const pNear = prev?.contracts?.[0], pNext = prev?.contracts?.[1];
  const priorRollCostPct = pNear?.close > 0 && pNext?.close > 0 ? (100 * (pNext.close - pNear.close)) / pNear.close : null;
  const rollCostDeltaBps = rollCostPct !== null && priorRollCostPct !== null ? Number(((rollCostPct - priorRollCostPct) * 100).toFixed(1)) : null;

  const priceChgPct = near.priceChgPct !== null ? Number(near.priceChgPct.toFixed(2)) : null;
  const carryRising = rollCostDeltaBps !== null ? rollCostDeltaBps > 0.5 : (annCarryPct !== null ? annCarryPct >= riskFreePct - 0.5 : false);
  const carryWeak = rollCostPct !== null && (rollCostPct < 0 || (annCarryPct !== null && annCarryPct < 2.5) || (rollCostDeltaBps !== null && rollCostDeltaBps < -3));

  let verdict = 'Passive Roll', tone = 'neutral';
  if (rolloverPct >= 18 && combinedOiChgPct !== null && combinedOiChgPct >= -1) {
    if (carryRising && !carryWeak && (priceChgPct === null || priceChgPct >= -0.4)) {
      verdict = 'Bullish Long Roll'; tone = 'good';
    } else if (carryWeak && (priceChgPct === null || priceChgPct <= 0.4)) {
      verdict = 'Bearish Short Roll'; tone = 'bad';
    } else if (priceChgPct > 0.8) {
      verdict = 'Bullish Long Roll'; tone = 'good';
    } else if (priceChgPct < -0.8) {
      verdict = 'Bearish Short Roll'; tone = 'bad';
    }
  } else if (combinedOiChgPct !== null && combinedOiChgPct <= -1.5) {
    if (priceChgPct > 0) { verdict = 'Short Covering'; tone = 'warn'; }
    else if (priceChgPct < 0) { verdict = 'Long Unwinding'; tone = 'bad'; }
  } else if (combinedOiChgPct !== null && combinedOiChgPct >= 1.5) {
    if (priceChgPct > 0) { verdict = 'Fresh Longs'; tone = 'good'; }
    else if (priceChgPct < 0) { verdict = 'Fresh Shorts'; tone = 'bad'; }
  }

  const abnormalCarry = rollCostPct !== null
    ? (rollCostPct < 0 ? 'Backwardation' : annCarryPct !== null && annCarryPct < 2.0 ? 'Heavy Discount' : annCarryPct !== null && annCarryPct > 11.5 ? 'Rich Premium' : null)
    : null;

  const delZ = cash?.deliveryZScore ?? null;
  const smartMoneyTruth = delZ !== null && Number.isFinite(delZ)
    ? (delZ >= 1.2 && (verdict === 'Bearish Short Roll' || verdict === 'Fresh Shorts' || (combinedOiChgPct !== null && combinedOiChgPct < -1.5))
      ? 'Squeeze / Hedged Accum.'
      : delZ <= -0.8 && combinedOiChgPct !== null && combinedOiChgPct > 2
        ? 'Distribution Trap'
        : null)
    : null;

  const termStructure = contracts.map((c, i) => ({
    label: i === 0 ? 'Near' : i === 1 ? 'Next' : 'Far',
    expiry: c.expiry,
    close: c.close !== null ? Number(c.close.toFixed(2)) : null,
    oi: c.oi,
    oiSharePct: combinedOI > 0 ? Number(((100 * c.oi) / combinedOI).toFixed(1)) : 0,
    turnoverCr: c.turnoverCr !== null ? Number(c.turnoverCr.toFixed(1)) : null,
    dte: cur.date ? daysBetween(cur.date, c.expiry) : null,
  }));

  return {
    symbol,
    date: cur.date,
    instType: cur.instType,
    isIndex: cur.instType === 'IDF',
    spotClose: cur.spotClose || cash?.close || null,
    nearExpiry: near.expiry,
    nextExpiry: next?.expiry || null,
    dteNear,
    nearClose: near.close !== null ? Number(near.close.toFixed(2)) : null,
    nextClose: next?.close > 0 ? Number(next.close.toFixed(2)) : null,
    priceChgPct,
    combinedOI,
    oiValueCr,
    combinedOiChgPct,
    rolloverPct,
    rollCostPts,
    rollCostPct,
    annCarryPct,
    rollCostDeltaBps,
    totalTurnoverCr: totalTurnoverCr > 0 ? Number(totalTurnoverCr.toFixed(1)) : null,
    verdict,
    tone,
    abnormalCarry,
    smartMoneyTruth,
    banned: Boolean(isBan),
    deliveryPct: cash?.deliveryPct ?? null,
    deliveryZScore: delZ,
    sector: cash?.sector || (cur.instType === 'IDF' ? 'Index' : 'Other'),
    termStructure,
  };
}

export async function fetchFoDayIndex(date) {
  if (memoryDays.has(date)) return memoryDays.get(date);
  const url = archiveUrl(date);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheReq = new Request(url + '?samatva=fo-index-v2');
  if (cache) {
    const hit = await cache.match(cacheReq).catch(() => null);
    if (hit) {
      const parsed = await hit.json();
      if (memoryDays.size > 24) memoryDays.delete(memoryDays.keys().next().value);
      memoryDays.set(date, parsed);
      return parsed;
    }
  }
  try {
    const res = await fetch(url, {headers: {Accept: 'application/zip, application/octet-stream', 'User-Agent': 'Mozilla/5.0'}, signal: AbortSignal.timeout(3500)});
    if (!res.ok) {
      if (memoryDays.size > 40) memoryDays.delete(memoryDays.keys().next().value);
      // A missing report can become available later today.
      return null;
    }
    const text = await unpackZipCsv(await res.arrayBuffer(), archiveName(date));
    const index = parseDailyFoIndex(text, date);
    if (!Object.keys(index).length) return null;
    if (memoryDays.size > 40) memoryDays.delete(memoryDays.keys().next().value);
    memoryDays.set(date, index);
    if (cache) await cache.put(cacheReq, Response.json(index, {headers: {'Cache-Control': 'public, max-age=43200'}})).catch(() => {});
    return index;
  } catch {
    return null;
  }
}

export async function getFuturesOiSeries(symbol, monitor = null) {
  const sym = String(symbol || '').trim().toUpperCase();
  const baseMs = Date.now();
  const weekdays = [];
  for (let i = 0; i < 36 && weekdays.length < 22; i++) {
    const ms = baseMs - i * DAY_MS;
    const d = new Date(ms + IST_OFFSET);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) weekdays.push(d.toISOString().slice(0, 10));
  }
  const dayMaps = [];
  for (let i = 0; i < weekdays.length; i += 11) {
    const chunk = await Promise.all(weekdays.slice(i, i + 11).map(d => fetchFoDayIndex(d)));
    for (const m of chunk) if (m) dayMaps.push(m);
  }
  const rows = dayMaps
    .map(m => m[sym])
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (monitor?.activeFutures) {
    try {
      const live = await monitor.activeFutures();
      const liveDate = live?.at ? istDate(live.at) : null;
      const match = liveDate ? (live.rows || []).filter(r => r.symbol === sym).sort((a, b) => a.expiry.localeCompare(b.expiry))[0] : null;
      if (match && (!rows.length || liveDate > rows.at(-1).date)) {
        rows.push({
          date: liveDate,
          expiry: match.expiry,
          futClose: match.price,
          priceChgPct: match.change,
          oi: match.oi,
          oiDelta: null,
          oiChgPct: null,
          regime: 'Live snapshot',
        });
      }
    } catch {}
  }

  if (!rows.length) {
    return {symbol: sym, isFnO: false, source: 'NSE F&O Bhavcopy', rows: [], summary: null};
  }
  const eodRows = rows.filter(r => r.oiChgPct !== null);
  const latest = rows.at(-1);
  const latestEod = eodRows.at(-1) || latest;
  const activeExp = latestEod.expiry;
  const sameExp = eodRows.filter(r => r.expiry === activeExp && r.oi > 0).slice(-5);
  const netOi5dPct = sameExp.length >= 2 ? pct(sameExp.at(-1).oi, sameExp[0].oi) : latestEod.oiChgPct;
  return {
    symbol: sym,
    isFnO: true,
    source: 'NSE F&O Bhavcopy (front-month futures)',
    rows,
    summary: {
      latestDate: latestEod.date,
      latestRegime: latestEod.regime,
      latestOiChgPct: latestEod.oiChgPct,
      latestPriceChgPct: latestEod.priceChgPct,
      latestFutClose: latest.futClose,
      netOi5dPct,
      observations: rows.length,
    },
  };
}
