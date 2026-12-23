import P from '../cloud/providers.cjs';
import Cap from './signal-capture.cjs';
import Fwd from './forward-returns.cjs';
import Exc from './excursion-engine.cjs';
import constants from './constants.cjs';
import {
  upsertOhlcDaily,
  upsertBenchmarkDaily,
  insertImmutableSnapshots,
  upsertForwardReturns,
  upsertExcursions,
} from './research-store.mjs';

const { RESEARCH_HORIZONS, BENCHMARK_SYMBOLS } = constants;

const BHAV_BASE = 'https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_';
const INDEX_BASE = 'https://nsearchives.nseindia.com/content/indices/ind_close_all_';

function ddmmyyyy(iso) {
  const [y, m, d] = String(iso).split('-');
  return `${d}${m}${y}`;
}

export function istDateIso(nowMs = Date.now()) {
  return new Date(nowMs + 19800000).toISOString().slice(0, 10);
}

function splitCsvRow(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseBhavCsvForResearch(txt, tradeDate) {
  if (!txt || typeof txt !== 'string') return null;
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if (lines.length < 10) return null;
  const hdr = splitCsvRow(lines[0]).map((h) => h.toUpperCase());
  const col = (n) => hdr.indexOf(n);
  const iSym = col('SYMBOL'), iSer = col('SERIES'), iPrev = col('PREV_CLOSE'), iOpen = col('OPEN_PRICE'),
    iHigh = col('HIGH_PRICE'), iLow = col('LOW_PRICE'), iClose = col('CLOSE_PRICE'),
    iQty = col('TTL_TRD_QNTY'), iLakh = col('TURNOVER_LACS'), iDelQty = col('DELIV_QTY'), iDelPct = col('DELIV_PER');
  if (iSym < 0 || iClose < 0 || iLakh < 0) return null;

  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const r = splitCsvRow(lines[i]);
    const series = (r[iSer] || '').toUpperCase();
    if (!['EQ', 'RR', 'BE'].includes(series)) continue;
    const symbol = (r[iSym] || '').toUpperCase();
    const close = Number(r[iClose]);
    if (!symbol || !(close > 0)) continue;
    const o = Number(r[iOpen]), h = Number(r[iHigh]), l = Number(r[iLow]), pc = Number(r[iPrev]);
    const vol = Number(r[iQty]), turn = Number(r[iLakh]), dq = Number(r[iDelQty]), dp = Number(r[iDelPct]);
    const prevValid = Number.isFinite(pc) && pc > 0 ? pc : null;
    map.set(symbol, {
      symbol,
      date: tradeDate,
      trade_date: tradeDate,
      series,
      prevClose: prevValid,
      prev_close: prevValid,
      reportedLow: l > 0 ? l : null,
      reportedHigh: h > 0 ? h : null,
      reportedOpen: o > 0 ? o : null,
      o: Number.isFinite(o) && o > 0 ? o : close,
      open: Number.isFinite(o) && o > 0 ? o : close,
      h: Number.isFinite(h) && h > 0 ? h : close,
      high: Number.isFinite(h) && h > 0 ? h : close,
      l: Number.isFinite(l) && l > 0 ? l : close,
      low: Number.isFinite(l) && l > 0 ? l : close,
      c: close,
      close,
      volume: Number.isFinite(vol) && vol >= 0 ? vol : null,
      turnoverLakh: Number.isFinite(turn) && turn >= 0 ? turn : null,
      turnover_lakh: Number.isFinite(turn) && turn >= 0 ? turn : null,
      deliveryQty: Number.isFinite(dq) && dq >= 0 ? dq : null,
      delivery_qty: Number.isFinite(dq) && dq >= 0 ? dq : null,
      deliveryPct: Number.isFinite(dp) && dp >= 0 ? dp : null,
      delivery_pct: Number.isFinite(dp) && dp >= 0 ? dp : null,
      change: prevValid ? ((close / prevValid) - 1) * 100 : null,
    });
  }
  return map.size > 50 ? map : null;
}

export function parseIndexCsvForResearch(txt, tradeDate) {
  if (!txt || typeof txt !== 'string') return null;
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if (lines.length < 3) return null;
  const hdr = splitCsvRow(lines[0]).map((h) => h.toUpperCase());
  const iName = hdr.indexOf('INDEX NAME'), iOpen = hdr.indexOf('OPEN INDEX VALUE'),
    iHigh = hdr.indexOf('HIGH INDEX VALUE'), iLow = hdr.indexOf('LOW INDEX VALUE'),
    iClose = hdr.indexOf('CLOSING INDEX VALUE');
  if (iName < 0 || iClose < 0) return null;

  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const r = splitCsvRow(lines[i]);
    const name = (r[iName] || '').trim().toUpperCase();
    const close = Number(r[iClose]);
    if (!name || !(close > 0)) continue;
    const o = Number(r[iOpen]), h = Number(r[iHigh]), l = Number(r[iLow]);
    map.set(name, {
      benchmark_symbol: name,
      trade_date: tradeDate,
      open: Number.isFinite(o) && o > 0 ? o : null,
      high: Number.isFinite(h) && h > 0 ? h : null,
      low: Number.isFinite(l) && l > 0 ? l : null,
      close,
    });
  }
  return map.has('NIFTY 50') ? map : null;
}

/**
 * Daily scheduled NSE EOD ingestion, causal snapshot capture, and forward outcome maturation.
 * Never fabricates prices on NSE holidays or upstream outages.
 */
export async function runDailyResearchIngestion(env, opts = {}) {
  const db = env?.SAMATVA_DB;
  if (!db) {
    return { ok: false, skipped: true, reason: 'SAMATVA_DB binding not configured' };
  }

  const targetDate = opts.dateIso || istDateIso(opts.nowMs ?? Date.now());
  const dow = new Date(`${targetDate}T00:00:00Z`).getUTCDay();
  if ((dow === 0 || dow === 6) && !opts.forceWeekend) {
    return { ok: true, skipped: true, date: targetDate, reason: 'Weekend non-trading day' };
  }

  const tag = ddmmyyyy(targetDate);
  const fetcher = opts.fetchRaw || (async (url) => {
    const raw = await P.fetchRaw(url, { timeout: 12000 });
    return typeof raw === 'string' ? raw : raw?.body || null;
  });
  const [bhavRaw, idxRaw] = await Promise.all([
    fetcher(`${BHAV_BASE}${tag}.csv`).catch(() => null),
    fetcher(`${INDEX_BASE}${tag}.csv`).catch(() => null),
  ]);
  const bhavTxt = typeof bhavRaw === 'string' ? bhavRaw : bhavRaw?.body || null;
  const idxTxt = typeof idxRaw === 'string' ? idxRaw : idxRaw?.body || null;

  const eqMap = parseBhavCsvForResearch(bhavTxt, targetDate);
  const idxMap = parseIndexCsvForResearch(idxTxt, targetDate);
  if (!eqMap || !idxMap) {
    return {
      ok: true,
      skipped: true,
      date: targetDate,
      reason: 'Official NSE Bhavcopy or Index CSV unavailable (holiday or pre-publish)',
    };
  }

  // Filter benchmark rows to standard research indices
  const trackedBenchNames = new Set(Object.values(BENCHMARK_SYMBOLS));
  const benchRows = [...idxMap.values()].filter((b) => trackedBenchNames.has(b.benchmark_symbol) || b.benchmark_symbol.startsWith('NIFTY '));
  await upsertBenchmarkDaily(db, benchRows);

  // Pull existing distinct OHLC dates and active signal symbols to avoid bloating free-tier D1
  const datesRes = await db.prepare('SELECT DISTINCT trade_date FROM research_ohlc_daily ORDER BY trade_date DESC LIMIT 25').all();
  const recentDates = (datesRes?.results || []).map((r) => r.trade_date);
  const allDatesAsc = [...new Set([...recentDates, targetDate])].sort();

  const pendingSnapsRes = await db.prepare(`
    SELECT s.*
    FROM research_signal_snapshots s
    WHERE NOT EXISTS (
      SELECT 1 FROM research_forward_returns f
      WHERE f.snapshot_id = s.snapshot_id
        AND f.horizon_sessions = 20
        AND f.ref_convention = 'SIGNAL_CLOSE'
        AND f.status != 'PENDING'
    )
    ORDER BY s.signal_date DESC
    LIMIT 250
  `).all();
  const pendingSnaps = pendingSnapsRes?.results || [];
  const activeSyms = new Set(pendingSnaps.map((s) => s.symbol));

  const liquidToday = [];
  for (const row of eqMap.values()) {
    const keep = (row.turnover_lakh >= 250) || activeSyms.has(row.symbol);
    if (!keep) continue;
    liquidToday.push({
      symbol: row.symbol,
      trade_date: targetDate,
      open: row.open,
      high: row.high,
      low: row.low,
      close: row.close,
      adj_close: null,
      prev_close: row.prev_close,
      volume: row.volume,
      turnover_lakh: row.turnover_lakh,
      delivery_qty: row.delivery_qty,
      delivery_pct: row.delivery_pct,
      series: row.series,
      source: 'NSE_BHAVCOPY_CRON',
    });
  }
  await upsertOhlcDaily(db, liquidToday);

  // Build trailing 21-session window from D1 + today's map to capture new causal signals
  const minWindowDate = allDatesAsc[Math.max(0, allDatesAsc.length - 22)] || targetDate;
  const histRes = await db.prepare(`
    SELECT symbol, trade_date, open, high, low, close, prev_close, volume, turnover_lakh, delivery_qty, delivery_pct
    FROM research_ohlc_daily
    WHERE trade_date >= ? AND trade_date <= ?
    ORDER BY trade_date ASC
  `).bind(minWindowDate, targetDate).all();

  const byDate = new Map();
  for (const row of histRes?.results || []) {
    if (!byDate.has(row.trade_date)) byDate.set(row.trade_date, new Map());
    byDate.get(row.trade_date).set(row.symbol, {
      symbol: row.symbol,
      date: row.trade_date,
      prevClose: row.prev_close,
      o: row.open,
      h: row.high,
      l: row.low,
      c: row.close,
      close: row.close,
      volume: row.volume,
      turnoverLakh: row.turnover_lakh,
      deliveryQty: row.delivery_qty,
      deliveryPct: row.delivery_pct,
    });
  }
  byDate.set(targetDate, eqMap);

  const windowDatesDesc = [...byDate.keys()].sort().reverse().slice(0, 21);
  const causalPacketsDesc = windowDatesDesc.map((d) => ({ date: d, rows: byDate.get(d) }));
  const benchCloseMap = new Map();
  for (const [bSym, bRow] of idxMap.entries()) benchCloseMap.set(bSym, bRow.close);

  const newSnaps = Cap.captureCausalSignalsForDate(targetDate, causalPacketsDesc, {
    benchmarkClosesBySymbol: benchCloseMap,
    captureMode: 'LIVE_EOD_CAPTURE',
    params: { minTurnoverLakh: 250, minBaselineSessions: 10 },
    includeNeutral: false,
  });

  if (newSnaps.length) {
    await insertImmutableSnapshots(db, newSnaps);
  }

  // Re-evaluate forward returns & excursions for matured/pending snapshots + newly created snapshots
  const benchHistRes = await db.prepare(`
    SELECT benchmark_symbol, trade_date, open, close
    FROM research_benchmark_daily
    ORDER BY trade_date ASC
  `).all();
  const benchBarsBySym = new Map();
  const benchCalendarSet = new Set();
  for (const b of benchHistRes?.results || []) {
    benchCalendarSet.add(b.trade_date);
    if (!benchBarsBySym.has(b.benchmark_symbol)) benchBarsBySym.set(b.benchmark_symbol, new Map());
    benchBarsBySym.get(b.benchmark_symbol).set(b.trade_date, { open: Number.isFinite(b.open) && b.open > 0 ? b.open : null, close: b.close });
  }
  const exchangeCalendar = [...benchCalendarSet].sort();

  const evalSnaps = [...pendingSnaps, ...newSnaps];
  const evalSyms = [...new Set(evalSnaps.map((s) => s.symbol))];
  const barsBySym = new Map();
  for (let i = 0; i < evalSyms.length; i += 40) {
    const chunk = evalSyms.slice(i, i + 40);
    const placeholders = chunk.map(() => '?').join(',');
    const ohlcRes = await db.prepare(`
      SELECT symbol, trade_date, open, high, low, close, prev_close, adj_close, turnover_lakh
      FROM research_ohlc_daily
      WHERE symbol IN (${placeholders})
      ORDER BY trade_date ASC
    `).bind(...chunk).all();
    for (const r of ohlcRes?.results || []) {
      if (!barsBySym.has(r.symbol)) barsBySym.set(r.symbol, []);
      barsBySym.get(r.symbol).push({
        date: r.trade_date,
        o: r.open,
        h: r.high,
        l: r.low,
        c: r.close,
        prevClose: r.prev_close,
        ac: r.adj_close,
        turnoverLakh: r.turnover_lakh,
      });
    }
  }

  const fwdRows = [];
  const excRows = [];
  for (const snap of evalSnaps) {
    const symBars = barsBySym.get(snap.symbol) || [];
    if (!symBars.some((b) => b.date === snap.signal_date)) continue;

    const evalCtx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
      exchangeCalendar,
      symbolBars: symBars,
      benchmarks: benchBarsBySym,
      corporateActions: [],
      horizons: RESEARCH_HORIZONS,
    });
    if (evalCtx?.rows?.length) fwdRows.push(...evalCtx.rows);
    const exc = Exc.evaluateExcursionsForSnapshot(snap, evalCtx);
    if (exc?.length) excRows.push(...exc);
  }

  if (fwdRows.length) await upsertForwardReturns(db, fwdRows);
  if (excRows.length) await upsertExcursions(db, excRows);

  return {
    ok: true,
    skipped: false,
    date: targetDate,
    ohlcUpserted: liquidToday.length,
    benchmarksUpserted: benchRows.length,
    newSnapshots: newSnaps.length,
    evaluatedSnapshots: evalSnaps.length,
    forwardRowsUpdated: fwdRows.length,
    excursionRowsUpdated: excRows.length,
  };
}
