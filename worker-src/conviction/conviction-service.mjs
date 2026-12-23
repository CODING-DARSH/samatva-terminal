import { latestCohorts, officialAuditBars } from './score-cohorts.mjs';
import amfi from '../cloud/amfi-nse-cap-2026-06.json' with {type:'json'};
import { companyProfile } from '../lib/company-profile.mjs';
import { routeDerivativesLevels } from '../lib/derivatives-levels.mjs';
import { getFpiSectorFlows } from '../lib/fpi-sector-flows.mjs';
import { routeUpstox, upstoxSession, upstoxKey, upstoxHistory, upstoxDailyHistory } from '../lib/hosted-upstox.mjs';
import { fetchStockWebAndFilings, findResearchMethods } from './conviction-web.mjs';
import ConvictionMath from './conviction-math.cjs';

const FO_BASE = 'https://nsearchives.nseindia.com/content/fo/';
const DAY = 86400000;
export const MARKET_SNAPSHOT_MODEL = 'nse-full-v2';
const num = (v) => (v != null && String(v).trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const VERIFIED_DOSSIERS = new Map();
let _cacheTableReady = false;

async function ensureVerifiedTable(db) {
  if (_cacheTableReady || !db) return;
  try {
    await db.prepare('CREATE TABLE IF NOT EXISTS conviction_dossier_cache (symbol TEXT NOT NULL, trade_date TEXT NOT NULL, payload_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (symbol, trade_date))').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_cdc_date ON conviction_dossier_cache(trade_date)').run();
    _cacheTableReady = true;
  } catch {}
}

async function persistVerifiedDossier(db, d) {
  if (!d?.available || !d.symbol || !d.asOfDate) return;
  const s = d.shortTerm?.summary?.finalScore;
  const w = d.swingTerm?.summary?.finalScore;
  if (!Number.isFinite(s) || !Number.isFinite(w)) return;
  const shortBias = s >= 26 ? 'BULLISH' : s <= -26 ? 'BEARISH' : 'NEUTRAL';
  const swingBias = w >= 26 ? 'BULLISH' : w <= -26 ? 'BEARISH' : 'NEUTRAL';
  const snap = {
    symbol: d.symbol,
    tradeDate: d.asOfDate,
    verified: true,
    shortScore: s,
    swingScore: w,
    dualScore: Math.round(0.5 * s + 0.5 * w),
    dualAligned: (s >= 26 && w >= 26) || (s <= -26 && w <= -26),
    shortBias,
    swingBias,
    stage: d.indicators?.stage || null,
    from52wHighPct: Number.isFinite(d.indicators?.high52wPct) ? Number((d.indicators.high52wPct - 100).toFixed(1)) : null,
    qualityGrade: d.indicators?.qualityGrade || null,
    shortReasons: (d.shortTerm?.pillars || []).filter((p) => p.available && Math.abs(p.score) >= 25).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 3).map((p) => `${p.name.split(' ')[0]} ${p.score > 0 ? '+' : ''}${p.score}`),
    swingReasons: (d.swingTerm?.pillars || []).filter((p) => p.available && Math.abs(p.score) >= 25).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 3).map((p) => `${p.name.split(' ')[0]} ${p.score > 0 ? '+' : ''}${p.score}`),
  };
  if (VERIFIED_DOSSIERS.size >= 400) VERIFIED_DOSSIERS.delete(VERIFIED_DOSSIERS.keys().next().value);
  VERIFIED_DOSSIERS.set(d.symbol, snap);
  if (db) {
    try {
      await ensureVerifiedTable(db);
      await db.prepare('INSERT OR REPLACE INTO conviction_dossier_cache (symbol, trade_date, payload_json, updated_at) VALUES (?, ?, ?, ?)')
        .bind(d.symbol, d.asOfDate, JSON.stringify(snap), new Date().toISOString()).run();
    } catch {}
  }
}

async function overlayVerifiedRows(rows, tradeDate, db) {
  if (!Array.isArray(rows) || !tradeDate) return rows;
  const bySym = new Map();
  for (const [sym, snap] of VERIFIED_DOSSIERS.entries()) {
    if (snap?.tradeDate === tradeDate) bySym.set(sym, snap);
  }
  if (db) {
    try {
      await ensureVerifiedTable(db);
      const res = await db.prepare('SELECT symbol, payload_json FROM conviction_dossier_cache WHERE trade_date = ?').bind(tradeDate).all();
      for (const r of res?.results || []) {
        if (!bySym.has(r.symbol) && r.payload_json) {
          const parsed = JSON.parse(r.payload_json);
          bySym.set(r.symbol, parsed);
        }
      }
    } catch {}
  }
  return rows.map((row) => {
    const v = bySym.get(row.symbol);
    const flowShort = row.flowShort ?? row.shortScore;
    const flowSwing = row.flowSwing ?? row.swingScore;
    if (!v) return { ...row, flowShort, flowSwing, verified: false };
    return {
      ...row,
      flowShort,
      flowSwing,
      verified: true,
      shortScore: v.shortScore,
      swingScore: v.swingScore,
      dualScore: v.dualScore,
      dualAligned: v.dualAligned,
      shortBias: v.shortBias,
      swingBias: v.swingBias,
      from52wHighPct: v.from52wHighPct ?? row.from52wHighPct,
      shortReasons: v.shortReasons?.length ? v.shortReasons : row.shortReasons,
      swingReasons: v.swingReasons?.length ? v.swingReasons : row.swingReasons,
      stage: v.stage,
      qualityGrade: v.qualityGrade,
    };
  });
}

function unpackSingleZipMember(bytes, expectedName) {
  const view = new DataView(bytes);
  if (view.byteLength < 30 || view.byteLength > 8_000_000 || view.getUint32(0, true) !== 0x04034b50) {
    throw new Error('Unexpected F&O archive format.');
  }
  let footer = view.byteLength - 22;
  const earliest = Math.max(0, footer - 65535);
  while (
    footer >= earliest &&
    (view.getUint32(footer, true) !== 0x06054b50 ||
      footer + 22 + view.getUint16(footer + 20, true) !== view.byteLength)
  ) footer--;
  if (footer < earliest || view.getUint16(footer + 10, true) !== 1) throw new Error('F&O zip central directory invalid.');
  const central = view.getUint32(footer + 16, true);
  if (
    central + 46 > footer ||
    view.getUint32(central, true) !== 0x02014b50 ||
    view.getUint32(central + 42, true) !== 0 ||
    view.getUint16(central + 10, true) !== 8 ||
    (view.getUint16(central + 8, true) & 1)
  ) throw new Error('Unsupported F&O archive compression.');
  const size = view.getUint32(central + 20, true);
  const uncompressed = view.getUint32(central + 24, true);
  const fileLength = view.getUint16(26, true);
  const start = 30 + fileLength + view.getUint16(28, true);
  const filename = new TextDecoder().decode(bytes.slice(30, 30 + fileLength));
  if (filename !== expectedName || !size || start + size > central || !uncompressed || uncompressed > 32_000_000) {
    throw new Error('F&O archive contents mismatch.');
  }
  const payload = new Blob([bytes.slice(start, start + size)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(payload).text();
}

function parseEodFutures(csvText, dateIso) {
  const nl = csvText.indexOf('\n');
  if (nl < 0) return {};
  const fields = csvText.slice(0, nl).trim().split(',');
  const col = Object.fromEntries(fields.map((f, i) => [f.trim(), i]));
  const req = ['TradDt', 'FinInstrmTp', 'TckrSymb', 'FininstrmActlXpryDt', 'ClsPric', 'PrvsClsgPric', 'OpnIntrst', 'ChngInOpnIntrst', 'TtlTradgVol'];
  if (req.some((k) => !Object.hasOwn(col, k))) return {};
  const best = new Map();
  const marker = ',STF,';
  for (let pos = csvText.indexOf(marker, nl); pos !== -1; pos = csvText.indexOf(marker, pos + marker.length)) {
    const start = csvText.lastIndexOf('\n', pos) + 1;
    const end = csvText.indexOf('\n', pos);
    const row = csvText.slice(start, end === -1 ? csvText.length : end).trimEnd().split(',');
    if (row[col.TradDt] !== dateIso || row[col.FinInstrmTp] !== 'STF') continue;
    const symbol = row[col.TckrSymb];
    const expiry = row[col.FininstrmActlXpryDt];
    if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(expiry || '') || expiry < dateIso) continue;
    const prev = best.get(symbol);
    if (prev && prev.expiry <= expiry) continue;
    const close = num(row[col.ClsPric]);
    const prior = num(row[col.PrvsClsgPric]);
    const oi = num(row[col.OpnIntrst]);
    const oiDelta = num(row[col.ChngInOpnIntrst]);
    const traded = (num(row[col.TtlTradgVol]) || 0) > 0;
    const priceChange = traded && close > 0 && prior > 0 ? 100 * (close / prior - 1) : null;
    const oiChange = oi !== null && oiDelta !== null && oi - oiDelta > 0 ? 100 * (oi / (oi - oiDelta) - 1) : null;
    let regime = 'Neutral';
    if (priceChange != null && oiChange != null) {
      if (priceChange > 0 && oiChange > 0) regime = 'Long buildup';
      else if (priceChange > 0 && oiChange < 0) regime = 'Short covering';
      else if (priceChange < 0 && oiChange > 0) regime = 'Short buildup';
      else if (priceChange < 0 && oiChange < 0) regime = 'Long unwinding';
    }
    const daysToExpiry = Math.round((Date.parse(expiry + 'T00:00:00Z') - Date.parse(dateIso + 'T00:00:00Z')) / DAY);
    const rollWarning = daysToExpiry >= 0 && daysToExpiry <= 3 ? `Expiry in ${daysToExpiry}d (${expiry}) — OI shift may reflect rollover` : null;
    best.set(symbol, { symbol, expiry, daysToExpiry, rollWarning, close, priceChange: priceChange != null ? Number(priceChange.toFixed(2)) : null, oi, oiChange: oiChange != null ? Number(oiChange.toFixed(2)) : null, regime });
  }
  return Object.fromEntries(best);
}

async function fetchEodFuturesMap(P, targetDateIso) {
  return P.cached('conviction:eod-fo:' + targetDateIso, async () => {
    const startMs = Date.parse(targetDateIso + 'T00:00:00Z');
    for (let i = 0; i < 6; i++) {
      const ms = startMs - i * DAY;
      const dow = new Date(ms).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      const d = new Date(ms).toISOString().slice(0, 10);
      const name = 'BhavCopy_NSE_FO_0_0_0_' + d.replaceAll('-', '') + '_F_0000.csv';
      const url = FO_BASE + name + '.zip';
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/zip, application/octet-stream', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
          cf: { cacheEverything: true, cacheTtl: 43200 },
        });
        if (!res.ok) continue;
        const csvTxt = await unpackSingleZipMember(await res.arrayBuffer(), name);
        const map = parseEodFutures(csvTxt, d);
        if (Object.keys(map).length > 20) return { available: true, date: d, map };
      } catch {}
    }
    return { available: false, date: null, map: {} };
  }, 600000);
}

async function fetchCloseAnd52wMaps(P, targetDateIso) {
  return P.cached('conviction:eod-px52:' + targetDateIso, async () => {
    const startMs = Date.parse(targetDateIso + 'T00:00:00Z');
    const closeMap = {};
    let week52Map = {};

    const parseSimpleCsv = (body) => {
      const lines = String(body || '').split(/\r?\n/);
      if (lines.length < 2) return null;
      const splitCsv = (ln) => ln.split(',').map((s) => s.replace(/"/g, '').trim());
      const header = splitCsv(lines[0]).map((s) => s.toUpperCase());
      return { header, lines, splitCsv };
    };

    const bhavUrl = 'https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_' + targetDateIso.split('-').reverse().join('') + '.csv';
    const fetchBhav = (async () => {
      try {
        const raw = await P.fetchRaw(bhavUrl, { timeout: 4500 });
        if (!raw?.body || raw.body.trimStart().startsWith('<')) return;
        const parsed = parseSimpleCsv(raw.body);
        if (!parsed) return;
        const iSym = parsed.header.indexOf('SYMBOL');
        const iSer = parsed.header.indexOf('SERIES');
        const iClose = parsed.header.indexOf('CLOSE_PRICE');
        if (iSym < 0 || iSer < 0 || iClose < 0) return;
        for (let i = 1; i < parsed.lines.length; i++) {
          const ln = parsed.lines[i];
          if (!ln) continue;
          const cols = parsed.splitCsv(ln);
          if (cols[iSer] !== 'EQ' || !cols[iSym]) continue;
          const px = num(cols[iClose]);
          if (px > 0) closeMap[cols[iSym].toUpperCase()] = px;
        }
      } catch {}
    })();

    const fetch52w = (async () => {
      for (let i = 0; i < 5; i++) {
        const ms = startMs - i * DAY;
        const dow = new Date(ms).getUTCDay();
        if (dow === 0 || dow === 6) continue;
        const d = new Date(ms).toISOString().slice(0, 10);
        const url52 = 'https://nsearchives.nseindia.com/content/equities/CM_52_wk_High_low_' + d.split('-').reverse().join('') + '.csv';
        try {
          const raw = await P.fetchRaw(url52, { timeout: 4500 });
          if (!raw?.body || raw.body.trimStart().startsWith('<')) continue;
          const parsed = parseSimpleCsv(raw.body);
          if (!parsed) continue;
          const iSym = parsed.header.indexOf('SYMBOL');
          const iHigh = parsed.header.findIndex((h) => /52.*HIGH/.test(h) && !/DATE/.test(h));
          const iLow = parsed.header.findIndex((h) => /52.*LOW/.test(h) && !/DATE/.test(h));
          if (iSym < 0 || iHigh < 0 || iLow < 0) continue;
          const next = {};
          for (let r = 1; r < parsed.lines.length; r++) {
            const ln = parsed.lines[r];
            if (!ln) continue;
            const cols = parsed.splitCsv(ln);
            const sym = (cols[iSym] || '').toUpperCase();
            if (!sym) continue;
            const high = num(cols[iHigh]);
            const low = num(cols[iLow]);
            if (high > 0 && low > 0) next[sym] = { high, low };
          }
          if (Object.keys(next).length > 100) {
            week52Map = next;
            break;
          }
        } catch {}
      }
    })();

    await Promise.allSettled([fetchBhav, fetch52w]);
    return { closeMap, week52Map };
  }, 21600000);
}

function matchSectorContext(sectorText, perfRows = [], fpiSectors = []) {
  const s = String(sectorText || '').toLowerCase();
  if (!s) return null;
  const rules = [
    [/bank/, /nifty bank/i, /financial services/i],
    [/financ|nbfc|housing|insurance|capital market/, /nifty financial services/i, /financial services/i],
    [/software|\bit\b|tech|computer/, /\bnifty it\b/i, /information technology/i],
    [/pharma|health|hospital|drug|bio/, /pharma|health/i, /healthcare/i],
    [/auto|vehicle|tyre/, /auto/i, /automobile/i],
    [/fmcg|consumer staples|food|beverage|tobacco/, /fmcg/i, /fast moving/i],
    [/metal|steel|alumin|mining/, /metal/i, /metals/i],
    [/oil|gas|petro|refin|energy|power|utilit/, /energy|oil/i, /oil.*gas|power/i],
    [/cement|construct|infra|capital good|defence|aerospace|engineer/, /capital|infra|cement|india defence/i, /capital goods|construction/i],
    [/real estate|realty/, /realty/i, /realty/i],
    [/chemical|fertiliz/, /chemical/i, /chemicals/i],
    [/telecom|media/, /media|telecom/i, /telecommunication/i],
  ];
  for (const [keyRx, perfRx, fpiRx] of rules) {
    if (!keyRx.test(s)) continue;
    const pHit = (perfRows || []).find((r) => perfRx.test(r.name));
    const fHit = (fpiSectors || []).find((r) => fpiRx.test(r.sector));
    return {
      sectorName: pHit?.name || fHit?.sector || sectorText,
      ret1d: pHit?.returns?.['1D'] ?? null,
      ret1w: pHit?.returns?.['1W'] ?? null,
      ret1m: pHit?.returns?.['1M'] ?? null,
      fpiNetCr: fHit?.netLatestHalfCr ?? null,
      fpiMonthCr: fHit?.netMonthCr ?? null,
    };
  }
  return { sectorName: sectorText, ret1d: null, ret1w: null, ret1m: null, fpiNetCr: null, fpiMonthCr: null };
}

function extractMacroContext(idxSnap, niftyHist = null, throughDate = null) {
  let niftyAboveEma50 = null, indiaVix = null, niftyClose = null, niftyChangePct = null, breadthAd = null;
  if (idxSnap?.quotes) {
    const nRow = idxSnap.quotes.find((q) => q.name === 'NIFTY 50');
    const vRow = idxSnap.quotes.find((q) => q.name === 'INDIA VIX');
    if (nRow?.price > 0) { niftyClose = nRow.price; niftyChangePct = nRow.pct ?? null; }
    if (vRow?.price > 0) indiaVix = vRow.price;
  }
  const broad = idxSnap?.indices?.find((i) => i.name === 'NIFTY 500' || i.name === 'NIFTY 50');
  if (broad && broad.up + broad.down > 0) breadthAd = Number((broad.up / Math.max(1, broad.down)).toFixed(2));
  const bars = (niftyHist?.bars || []).filter((bar) => {
    if (!(bar.c > 0) || !Number.isFinite(bar.t)) return false;
    return !throughDate || new Date(bar.t + 19800000).toISOString().slice(0, 10) <= throughDate;
  });
  if (bars.length >= 55) {
    let ema = 0;
    for (let i = 0; i < 50; i++) ema += bars[i].c;
    ema /= 50;
    const k = 2 / 51;
    for (let i = 50; i < bars.length; i++) ema = bars[i].c * k + ema * (1 - k);
    niftyAboveEma50 = bars.at(-1).c > ema;
    if (!niftyClose) niftyClose = bars.at(-1).c;
  }
  return { niftyAboveEma50, indiaVix, niftyClose, niftyChangePct, breadthAd };
}

async function publishedNseScan(P, db, expectedDate, build) {
  await P.cached('conviction:nse-snapshot-schema', () => db.prepare(`
    CREATE TABLE IF NOT EXISTS conviction_nse_snapshot (
      model_key TEXT PRIMARY KEY,
      session_date TEXT NOT NULL,
      payload TEXT NOT NULL
    )
  `).run(), DAY);
  const read = db.prepare('SELECT payload FROM conviction_nse_snapshot WHERE model_key = ?').bind(MARKET_SNAPSHOT_MODEL);
  const payload = await read.first('payload');
  const published = payload ? JSON.parse(payload) : null;
  async function archive(snapshot) {
    await P.cached('conviction:signals-schema', () => db.prepare(`
      CREATE TABLE IF NOT EXISTS conviction_published_signals (
        model_key TEXT NOT NULL, session_date TEXT NOT NULL, published_at TEXT NOT NULL,
        signals TEXT NOT NULL, PRIMARY KEY(model_key, session_date)
      )
    `).run(), DAY);
    await P.cached('conviction:cohort-schema', () => db.prepare(`CREATE TABLE IF NOT EXISTS conviction_score_cohorts (
      model_key TEXT, session_date TEXT, published_at TEXT, signals TEXT, PRIMARY KEY(model_key,session_date))`).run(), DAY);
    const all = Object.fromEntries(snapshot.rows.map(r => [r.symbol, [r.shortScore,r.swingScore,r.turnoverCr]]));
    await db.prepare('INSERT OR IGNORE INTO conviction_score_cohorts VALUES (?, ?, ?, ?)')
      .bind(MARKET_SNAPSHOT_MODEL,snapshot.date,snapshot.fetchedAt,JSON.stringify(all)).run();
    const strong = Object.fromEntries(snapshot.rows
      .filter(r => r.turnoverCr >= 10 && (r.shortScore >= 60 || r.swingScore >= 60))
      .map(r => [r.symbol, [r.shortScore, r.swingScore, r.turnoverCr]]));
    await db.prepare('INSERT OR IGNORE INTO conviction_published_signals VALUES (?, ?, ?, ?)')
      .bind(MARKET_SNAPSHOT_MODEL, snapshot.date, snapshot.fetchedAt, JSON.stringify(strong)).run();
    return snapshot;
  }
  if (published?.date >= expectedDate) return archive(published);

  let candidate;
  try {
    candidate = await build();
  } catch (error) {
    if (!published) throw error;
    return { ...published, expectedDate };
  }

  if (!(candidate.baselineMinimum > 0 && candidate.baselineSessions >= candidate.baselineMinimum)) {
    if (published) return { ...published, expectedDate };
    throw Object.assign(new Error('Too few prior NSE sessions loaded to publish scores.'), { status: 503 });
  }
  if (published?.date >= candidate.date) return { ...published, expectedDate };

  // A qualifying snapshot is published once per session for every edge location.
  await db.prepare(`
    INSERT INTO conviction_nse_snapshot (model_key, session_date, payload)
    VALUES (?, ?, ?)
    ON CONFLICT(model_key) DO UPDATE SET
      session_date = excluded.session_date, payload = excluded.payload
    WHERE excluded.session_date > conviction_nse_snapshot.session_date
  `).bind(MARKET_SNAPSHOT_MODEL, candidate.date, JSON.stringify(candidate)).run();
  const stored = JSON.parse(await read.first('payload'));
  return { ...await archive(stored), expectedDate };
}

export async function routeConvictionScan(request, env, url, { P, Public, monitor, Symbols }) {
  const withUpstox = url.searchParams.get('live') === '1';
  const session = withUpstox ? await upstoxSession(request, env, url) : null;
  const build = async () => {
    const [scanRes, dealsRes, evRes, secRes, fpiRes, idxRes, niftyRes] = await Promise.allSettled([
      monitor.flowScan(),
      monitor.bulkBlockDeals(),
      monitor.eventCalendar(),
      monitor.sectorPerformance(),
      getFpiSectorFlows(),
      monitor.indexSnapshot(),
      Public.history('NIFTY', '6mo'),
    ]);

    const scan = scanRes.status === 'fulfilled' ? scanRes.value : null;
    if (!scan?.rows?.length) throw Object.assign(new Error('Official NSE closing market scan is temporarily unavailable.'), { status: 502 });

    const [foRes, px52Res] = await Promise.allSettled([
      fetchEodFuturesMap(P, scan.date),
      fetchCloseAnd52wMaps(P, scan.date),
    ]);
    const foPacket = foRes.status === 'fulfilled' && foRes.value ? foRes.value : { available: false, date: null, map: {} };
    const sameSessionFutures = foPacket.date === scan.date ? foPacket.map : {};
    const px52 = px52Res.status === 'fulfilled' && px52Res.value ? px52Res.value : { closeMap: {}, week52Map: {} };
    const dealsMap = {};
    for (const s of dealsRes.status === 'fulfilled' ? (dealsRes.value?.bySymbol || []) : []) {
      dealsMap[s.symbol] = s;
    }

    let upstoxRowsMap = {};
    let upstoxLiveActive = false;
    if (session) {
      try {
        const upUrl = new URL(url.origin + '/api/v2/upstox/order-pressure?scope=nse&compact=1');
        const upResp = await routeUpstox(new Request(upUrl.href, { headers: request.headers }), env, upUrl, Symbols);
        if (upResp?.ok) {
          const upJson = await upResp.json();
          upstoxLiveActive = Boolean(upJson?.marketOpen);
          for (const r of upJson?.rows || []) {
            if (upstoxLiveActive && r?.rankable) {
              const s = ((r.vwapDistPct || 0) * 18) + ((r.rangePosPct != null ? r.rangePosPct - 50 : 0) * 0.5) + ((r.deepImbalance || r.book || 0) * 35);
              upstoxRowsMap[r.symbol] = { ...r, structScore: Math.max(-100, Math.min(100, Math.round(s))) };
            }
          }
        }
      } catch {}
    }

    const macro = extractMacroContext(
      idxRes.status === 'fulfilled' ? idxRes.value : null,
      niftyRes.status === 'fulfilled' ? niftyRes.value : null,
      scan.date
    );

    const fpiList = fpiRes.status === 'fulfilled' && fpiRes.value?.available ? fpiRes.value.sectors : [];
    const secRows = secRes.status === 'fulfilled' ? (secRes.value?.rows || []) : [];

    // Build sectorBySymbol so slower 1M sector momentum & FPI sector flows anchor swingScore
    const sectorBySymbol = {};
    try {
      const symList = typeof Symbols?.list === 'function' ? Symbols.list() : [];
      for (const item of symList) {
        if (!item?.symbol) continue;
        const secText = item.sector || item.industry || '';
        if (!secText) continue;
        const matched = matchSectorContext(secText, secRows, fpiList);
        if (matched) sectorBySymbol[item.symbol.toUpperCase()] = matched;
      }
    } catch {}

    // Load prior 5 sessions from conviction_score_cohorts for EWMA smoothing & hysteresis
    const priorHistoryBySymbol = {};
    if (env.SAMATVA_DB && scan.date) {
      try {
        const histRes = await env.SAMATVA_DB.prepare(
          `SELECT session_date, signals FROM conviction_score_cohorts
           WHERE model_key = ? AND session_date < ?
           ORDER BY session_date DESC LIMIT 5`
        ).bind(MARKET_SNAPSHOT_MODEL, scan.date).all();
        const ordered = (histRes?.results || []).slice().reverse();
        for (const hr of ordered) {
          const sigs = JSON.parse(hr.signals || '{}');
          for (const [symKey, arr] of Object.entries(sigs)) {
            if (!priorHistoryBySymbol[symKey]) priorHistoryBySymbol[symKey] = [];
            priorHistoryBySymbol[symKey].push(arr);
          }
        }
      } catch {}
    }

    const evMap = evRes.status === 'fulfilled' ? (evRes.value?.bySymbol || {}) : {};

    const scored = ConvictionMath.screenConvictionUniverse({
      scanRows: scan.rows,
      futuresMap: sameSessionFutures,
      dealsMap,
      sectorBySymbol,
      capRanks: amfi?.ranks || {},
      upstoxRows: upstoxRowsMap,
      closeMap: px52.closeMap || {},
      week52Map: px52.week52Map || {},
      macro,
      priorHistoryBySymbol,
      evMap,
    });
    for (const row of scored) {
      const evs = evMap[row.symbol];
      row.upcomingEvent = Array.isArray(evs) && evs.length ? { purpose: evs[0].purpose, date: evs[0].displayDate || evs[0].date, daysUntil: evs[0].daysUntil, hazardLevel: evs[0].hazardLevel } : null;
    }

    return {
      available: true,
      date: scan.date,
      expectedDate: scan.expected,
      universeTotal: scan.rows.length,
      qualifiedCount: scored.length,
      baselineSessions: scan.reports ?? null,
      baselineTarget: scan.baselineWindow ?? null,
      baselineMinimum: scan.minSessions ?? null,
      futuresDate: foPacket.date,
      futuresCount: Object.keys(sameSessionFutures).length,
      week52Count: Object.keys(px52.week52Map || {}).length,
      scoreUnit: 'points',
      snapshotType: upstoxLiveActive ? 'nse-close-plus-upstox' : 'nse-close',
      upstoxConnected: Boolean(session),
      upstoxLiveActive,
      macro,
      sectors: secRows,
      fpiSectors: fpiList.slice(0, 10),
      summary: {
        shortBullish: scored.filter((r) => r.shortBias === 'BULLISH').length,
        shortBearish: scored.filter((r) => r.shortBias === 'BEARISH').length,
        swingBullish: scored.filter((r) => r.swingBias === 'BULLISH').length,
        swingBearish: scored.filter((r) => r.swingBias === 'BEARISH').length,
        dualBullish: scored.filter((r) => r.dualAligned && r.shortBias === 'BULLISH').length,
        dualBearish: scored.filter((r) => r.dualAligned && r.shortBias === 'BEARISH').length,
      },
      rows: scored,
      fetchedAt: new Date().toISOString(),
    };
  };
  // Keep authenticated broker results out of the shared response cache.
  if (session) {
    const liveSnap = await build();
    const overlaid = await overlayVerifiedRows(liveSnap.rows, liveSnap.date, env.SAMATVA_DB);
    return Response.json({ ...liveSnap, rows: overlaid }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const expectedDate = monitor.expectedEquityDate();
  const baseSnap = await P.cached(
    `conviction:scan:${MARKET_SNAPSHOT_MODEL}:${expectedDate}`,
    env.SAMATVA_DB ? async () => {
      const snapshot = await publishedNseScan(P, env.SAMATVA_DB, expectedDate, build);
      try {
        const prior = await env.SAMATVA_DB.prepare(`SELECT session_date,signals FROM conviction_score_cohorts
          WHERE model_key=? AND session_date<? ORDER BY session_date DESC LIMIT 1`)
          .bind(MARKET_SNAPSHOT_MODEL,snapshot.date).first();
        if (prior) {
          const previous = JSON.parse(prior.signals);
          return {...snapshot,previousDate:prior.session_date,
            rows:snapshot.rows.map(row=>({...row,previous:previous[row.symbol] || null}))};
        }
      } catch { /* Missing history cannot confirm the current signal. */ }
      return snapshot;
    } : build,
    60000
  );
  const rows = await overlayVerifiedRows(baseSnap.rows, baseSnap.date, env.SAMATVA_DB);
  return Response.json({ ...baseSnap, rows }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function routeConvictionDossier(request, env, url, { P, Public, monitor, Symbols }) {
  const rawSym = url.searchParams.get('symbol') || 'RELIANCE';
  const sym = Symbols.resolve(rawSym);
  const rawOnly = url.searchParams.get('raw') === '1';
  const session = await upstoxSession(request, env, url);

  const cacheKey = `conviction:dossier:v6:${sym}:${rawOnly ? 'raw' : 'full'}:pub`;
  const build = async () => {
    const dirInfo = Symbols.findBySymbol ? Symbols.findBySymbol(sym) : Symbols.list().find((x) => x.symbol === sym);
    const companyName = dirInfo?.name || '';
    const uKey = session ? upstoxKey(sym, Symbols) : null;

    const isForeign = sym.startsWith('US:') || sym.endsWith('.US');
    const cleanEqu = sym.replace(/^(?:NSE|BSE):/, '');
    const benchSym = isForeign ? 'SP500' : 'NIFTY';

    const dailyTask = (async () => {
      if (session && uKey) {
        const up = await upstoxDailyHistory(uKey, '5y', session.token).catch(() => null);
        if (up?.bars?.length >= 90) return up;
      }
      return Public.history(sym, '5y');
    })();

    const intraTask = (async () => {
      if (session && uKey) {
        const upI = await upstoxHistory(uKey, 'm15', '10d', session.token).catch(() => null);
        if (upI?.bars?.length >= 4) return upI;
      }
      return Public.intraday(sym, 'm15', '10d');
    })();

    const [
      dailyRes,
      benchRes,
      intraRes,
      profRes,
      delivRes,
      derivRes,
      dealsRes,
      evRes,
      secRes,
      fpiRes,
      idxRes,
      webRes,
    ] = await Promise.allSettled([
      dailyTask,
      sym === benchSym ? Promise.resolve(null) : Public.history(benchSym, '5y'),
      intraTask,
      !isForeign && /^[A-Z0-9][A-Z0-9&.-]{0,28}$/.test(cleanEqu)
        ? companyProfile(new Request(url.origin + '/api/v2/company-profile?symbol=' + encodeURIComponent(cleanEqu))).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      !isForeign ? monitor.flowStudy([cleanEqu]) : Promise.resolve(null),
      !isForeign ? routeDerivativesLevels(cleanEqu, monitor, P) : Promise.resolve(null),
      !isForeign ? monitor.bulkBlockDeals(cleanEqu) : Promise.resolve(null),
      !isForeign ? monitor.eventCalendar(cleanEqu) : Promise.resolve(null),
      monitor.sectorPerformance(),
      getFpiSectorFlows(),
      monitor.indexSnapshot(),
      fetchStockWebAndFilings(cleanEqu, companyName, { methods: () => P.cached('conviction:research-methods:v1', findResearchMethods, DAY) }),
    ]);

    if (dailyRes.status !== 'fulfilled' || !dailyRes.value?.bars?.length) {
      throw Object.assign(new Error(`Unable to fetch 5-year daily price history for ${sym}.`), { status: 502 });
    }

    const delivData = delivRes.status === 'fulfilled' ? delivRes.value : null;
    const foPacket = delivData?.date ? await fetchEodFuturesMap(P, delivData.date).catch(() => null) : null;

    let liveOrderBook = null;
    if (session && !sym.includes(':')) {
      try {
        const obUrl = new URL(url.origin + '/api/v2/upstox/order-pressure?symbols=' + encodeURIComponent(sym));
        const obResp = await routeUpstox(new Request(obUrl.href, { headers: request.headers }), env, obUrl, Symbols);
        if (obResp?.ok) {
          const obJson = await obResp.json();
          const row = (obJson?.rows || []).find((x) => x.symbol === sym);
          if (row?.rankable) liveOrderBook = row;
        }
      } catch {}
    }

    const prof = profRes.status === 'fulfilled' ? profRes.value : null;
    const sectorStr = prof?.priceContext?.sector || prof?.priceContext?.industry || '';
    const fpiList = fpiRes.status === 'fulfilled' && fpiRes.value?.available ? fpiRes.value.sectors : [];
    const secRows = secRes.status === 'fulfilled' ? (secRes.value?.rows || []) : [];

    let signalHistory = null;
    if (env.SAMATVA_DB && !isForeign) {
      try {
        const result = await env.SAMATVA_DB.prepare(`
          SELECT session_date, published_at, json_extract(signals, ?) AS scores
          FROM conviction_score_cohorts WHERE model_key = ? AND scores IS NOT NULL
          UNION ALL SELECT session_date,published_at,json_extract(signals, ?) AS scores FROM conviction_published_signals old
          WHERE model_key=? AND scores IS NOT NULL AND NOT EXISTS (SELECT 1 FROM conviction_score_cohorts c
            WHERE c.model_key=old.model_key AND c.session_date=old.session_date) ORDER BY session_date
        `).bind('$.' + JSON.stringify(sym), MARKET_SNAPSHOT_MODEL,'$.' + JSON.stringify(sym), MARKET_SNAPSHOT_MODEL).all();
        signalHistory = result.results.map(row => ({ ...row, scores: JSON.parse(row.scores) }));
      } catch { /* An unavailable history must remain distinguishable from zero observations. */ }
    }
    const sector = matchSectorContext(sectorStr, secRows, fpiList);
    const indiaNow = new Date(Date.now()+19800000);
    const closed = indiaNow.getUTCHours()*60+indiaNow.getUTCMinutes() >= 930;
    const calendar = ConvictionMath.cleanCompletedDailyBars(benchRes.value?.bars || [],Date.now(),closed).map(b => b.d);
    const officialBars = signalHistory?.length ? await officialAuditBars(env.SAMATVA_DB,P,sym,
      calendar.filter(d=>d>=signalHistory[0].session_date)).catch(()=>[]) : [];
    const cohortEvidence = env.SAMATVA_DB && !isForeign
      ? await latestCohorts(env.SAMATVA_DB, P, MARKET_SNAPSHOT_MODEL, calendar, sector?.sectorName).catch(() => null)
      : null;
    const packet = {
      officialBars, evidenceCalendar:calendar, cohortEvidence,
      signalHistory,
      symbol: sym,
      companyName: prof?.name || companyName || sym,
      dailyBars: dailyRes.value.bars,
      dailySource: dailyRes.value.source || 'Yahoo/Upstox OHLCV',
      benchBars: benchRes.status === 'fulfilled' ? (benchRes.value?.bars || []) : [],
      intradayBars: intraRes.status === 'fulfilled' ? (intraRes.value?.bars || []) : [],
      companyProfile: prof,
      delivery: delivData?.rows?.[0] ? { ...delivData.rows[0], date: delivData.date, reports: delivData.reports } : null,
      futures: foPacket?.date && foPacket.date === delivData?.date ? foPacket.map[sym] || null : null,
      options: derivRes.status === 'fulfilled' && derivRes.value?.available ? derivRes.value : null,
      deals: dealsRes.status === 'fulfilled' ? (dealsRes.value?.summary || null) : null,
      upcomingEvents: evRes.status === 'fulfilled' ? (evRes.value?.events || []) : [],
      sectorContext: sector,
      macro: extractMacroContext(idxRes.status === 'fulfilled' ? idxRes.value : null, benchRes.status === 'fulfilled' ? benchRes.value : null),
      webAndFilings: webRes.status === 'fulfilled' ? webRes.value : null,
      liveOrderBook,
      nowMs: Date.now(),
    };

    if (rawOnly) {
      return { mode: 'raw', ...packet };
    }
    const analyzed = ConvictionMath.analyzeConvictionDossier(packet);
    await persistVerifiedDossier(env.SAMATVA_DB, analyzed);
    return analyzed;
  };
  return session
    ? Response.json(await build(), { headers: { 'Cache-Control': 'private, no-store' } })
    : P.cachedJsonResponse(cacheKey, build, 120000);
}

export async function routeConvictionRawBatch(request, env, url, { P, Public, monitor, Symbols }) {
  let body = {};
  try { body = await request.json(); } catch {}
  const syms = [...new Set((Array.isArray(body?.symbols) ? body.symbols : [])
    .map((s) => { try { return Symbols.resolve(String(s || '')); } catch { return ''; } })
    .filter(Boolean))].slice(0, 4);
  if (!syms.length) return Response.json({ error: 'Provide 1 to 4 symbols.' }, { status: 400 });

  const [benchRes, secRes, fpiRes, idxRes, dealsRes, evRes, delivAllRes] = await Promise.allSettled([
    Public.history('NIFTY', '5y'),
    monitor.sectorPerformance(),
    getFpiSectorFlows(),
    monitor.indexSnapshot(),
    monitor.bulkBlockDeals(),
    monitor.eventCalendar(),
    monitor.flowStudy(syms),
  ]);
  const benchBars = benchRes.status === 'fulfilled' ? (benchRes.value?.bars || []) : [];
  const delivAll = delivAllRes.status === 'fulfilled' ? delivAllRes.value : null;
  const delivMap = new Map((delivAll?.rows || []).map((r) => [r.symbol, r]));
  const foPacket = delivAll?.date ? await fetchEodFuturesMap(P, delivAll.date).catch(() => null) : null;
  const fpiList = fpiRes.status === 'fulfilled' && fpiRes.value?.available ? fpiRes.value.sectors : [];
  const secRows = secRes.status === 'fulfilled' ? (secRes.value?.rows || []) : [];
  const macro = extractMacroContext(idxRes.status === 'fulfilled' ? idxRes.value : null, benchRes.status === 'fulfilled' ? benchRes.value : null);
  const dealsBySym = new Map((dealsRes.status === 'fulfilled' ? dealsRes.value?.bySymbol : [])?.map((d) => [d.symbol, d]) || []);
  const evBySym = evRes.status === 'fulfilled' ? (evRes.value?.bySymbol || {}) : {};
  const nowMs = Date.now();
  const indiaNow = new Date(nowMs + 19800000);
  const closed = indiaNow.getUTCHours() * 60 + indiaNow.getUTCMinutes() >= 930;
  const calendar = ConvictionMath.cleanCompletedDailyBars(benchBars, nowMs, closed).map((b) => b.d);

  const items = await Promise.all(syms.map(async (sym) => {
    try {
      const dirInfo = Symbols.findBySymbol ? Symbols.findBySymbol(sym) : Symbols.list().find((x) => x.symbol === sym);
      const companyName = dirInfo?.name || '';
      const cleanEqu = sym.replace(/^(?:NSE|BSE):/, '');
      const [dailyRes, intraRes, profRes, webRes] = await Promise.allSettled([
        Public.history(sym, '5y'),
        Public.intraday(sym, 'm15', '10d'),
        /^[A-Z0-9][A-Z0-9&.-]{0,28}$/.test(cleanEqu)
          ? companyProfile(new Request(url.origin + '/api/v2/company-profile?symbol=' + encodeURIComponent(cleanEqu))).then((r) => (r.ok ? r.json() : null))
          : Promise.resolve(null),
        fetchStockWebAndFilings(cleanEqu, companyName),
      ]);
      if (dailyRes.status !== 'fulfilled' || !dailyRes.value?.bars?.length) {
        return { symbol: sym, error: 'History unavailable' };
      }
      const prof = profRes.status === 'fulfilled' ? profRes.value : null;
      const sectorStr = prof?.priceContext?.sector || prof?.priceContext?.industry || '';
      const sector = matchSectorContext(sectorStr, secRows, fpiList);
      const delRow = delivMap.get(cleanEqu) || null;
      const packet = {
        symbol: sym,
        companyName: prof?.name || companyName || sym,
        dailyBars: dailyRes.value.bars,
        dailySource: dailyRes.value.source || 'Yahoo/Upstox OHLCV',
        benchBars,
        intradayBars: intraRes.status === 'fulfilled' ? (intraRes.value?.bars || []) : [],
        companyProfile: prof,
        delivery: delRow ? { ...delRow, date: delivAll?.date, reports: delivAll?.reports } : null,
        futures: foPacket?.date && foPacket.date === delivAll?.date ? foPacket.map[sym] || null : null,
        options: null,
        deals: dealsBySym.get(cleanEqu) || null,
        upcomingEvents: Array.isArray(evBySym[cleanEqu]) ? evBySym[cleanEqu] : [],
        sectorContext: sector,
        macro,
        webAndFilings: webRes.status === 'fulfilled' ? webRes.value : null,
        liveOrderBook: null,
        evidenceCalendar: calendar,
        nowMs,
      };
      return { symbol: sym, packet };
    } catch (err) {
      return { symbol: sym, error: err?.message || 'Fetch error' };
    }
  }));

  return Response.json({ available: true, date: delivAll?.date || calendar.at(-1) || null, items }, { headers: { 'Cache-Control': 'no-store' } });
}
