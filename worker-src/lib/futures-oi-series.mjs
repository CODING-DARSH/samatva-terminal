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
