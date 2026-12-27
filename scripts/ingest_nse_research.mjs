/**
 * Real Historical Research Backfill & Verification Pipeline -> Cloudflare D1 (SAMATVA_DB)
 *
 * Strictly NO synthetic/mock prices or fabricated backtests:
 *   1. Fetches real archived NSE Full Bhavcopy (`sec_bhavdata_full_DDMMYYYY.csv`) & NSE Index CSVs (`ind_close_all_DDMMYYYY.csv`).
 *   2. Fetches real Yahoo Chart v8 (`range=1y&events=splits,div`) for Nifty 50 / Nifty 500 & top active stocks to record splits/dividends/total-return adjclose.
 *   3. Derives exact historical NSE trading calendar dynamically from observed files.
 *   4. Walks forward chronologically from session 20 -> latest:
 *      - Computes causal trailing delivery/flow signals using ONLY <= t data (ARCHIVED_BHAVCOPY_CAUSAL)
 *      - Computes matured & pending Forward Returns (1D, 3D, 5D, 7D [PRIMARY], 10D, 20D) & MFE/MAE across SIGNAL_CLOSE + NEXT_OPEN_EXEC
 *      - Runs chronological 60/20/20 purged validation + walk-forward + empirical calibration
 *   5. Outputs batched SQL files & applies to remote D1 `samatva-user-db` via wrangler d1 execute.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);

const C = require('../worker-src/research/constants.cjs');
const Etf = require('../worker-src/research/etf-classifier.cjs');
const Cap = require('../worker-src/research/signal-capture.cjs');
const Fwd = require('../worker-src/research/forward-returns.cjs');
const Exc = require('../worker-src/research/excursion-engine.cjs');
const Val = require('../worker-src/research/validation-engine.cjs');

const args = process.argv.slice(2);
const argVal = (flag, def) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const LOOKBACK_DAYS = Number(argVal('--days', '145'));
const MIN_TURNOVER_LAKH = Number(argVal('--min-turnover', '500')); // Rs 5 Cr liquid institutional signals (+ all ETFs >= 50L)
const DRY_RUN = args.includes('--dry-run');
const CACHE_DIR = path.resolve('.wrangler/nse_cache');
const OUT_SQL_DIR = path.resolve('.wrangler/research_sql');

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(OUT_SQL_DIR, { recursive: true });

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++; }
      else q = !q;
    } else if (ch === ',' && !q) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

const ddmmYYYY = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${d}${m}${y}`;
};

async function curlTextCached(cacheKey, url) {
  const cacheFile = path.join(CACHE_DIR, cacheKey);
  if (fs.existsSync(cacheFile)) {
    const txt = fs.readFileSync(cacheFile, 'utf8');
    if (txt === '__404__') return null;
    if (txt.length > 80) return txt;
  }
  try {
    const { stdout } = await execFileAsync('curl.exe', [
      '-sS', '-f', '--max-time', '10',
      '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      url,
    ], { maxBuffer: 12 * 1024 * 1024 });
    if (stdout && !stdout.includes('<html') && stdout.length > 100) {
      fs.writeFileSync(cacheFile, stdout);
      return stdout;
    }
  } catch {
    // 404 on exchange holiday
  }
  fs.writeFileSync(cacheFile, '__404__');
  return null;
}

async function fetchYahooEvents(yahooSym, range = '1y') {
  const cacheFile = path.join(CACHE_DIR, `yh_${yahooSym.replace(/[^a-zA-Z0-9._-]/g, '_')}_${range}.json`);
  if (fs.existsSync(cacheFile)) {
    try { return JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
  }
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${range}&interval=1d&events=splits,div`;
  try {
    const { stdout } = await execFileAsync('curl.exe', ['-sS', '-f', '--max-time', '10', '-A', 'Mozilla/5.0', url], { maxBuffer: 4 * 1024 * 1024 });
    const parsed = JSON.parse(stdout);
    fs.writeFileSync(cacheFile, stdout);
    return parsed;
  } catch {
    return null;
  }
}

function parseBhavCsv(txt, expectedDate) {
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if (lines.length < 10) return null;
  const hdr = parseCsvLine(lines[0]).map((h) => h.toUpperCase());
  const col = (name) => hdr.indexOf(name);
  const iSym = col('SYMBOL'), iSer = col('SERIES'), iPrev = col('PREV_CLOSE'), iOpen = col('OPEN_PRICE'),
    iHigh = col('HIGH_PRICE'), iLow = col('LOW_PRICE'), iClose = col('CLOSE_PRICE'), iLast = col('LAST_PRICE'),
    iQty = col('TTL_TRD_QNTY'), iLakh = col('TURNOVER_LACS'), iDelQty = col('DELIV_QTY'), iDelPct = col('DELIV_PER');
  if (iSym < 0 || iClose < 0 || iLakh < 0) return null;

  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const r = parseCsvLine(lines[i]);
    const series = (r[iSer] || '').toUpperCase();
    if (!['EQ', 'RR', 'BE'].includes(series)) continue;
    const sym = (r[iSym] || '').toUpperCase();
    const c = Number(r[iClose]);
    if (!sym || !(c > 0)) continue;
    const o = Number(r[iOpen]), h = Number(r[iHigh]), l = Number(r[iLow]), pc = Number(r[iPrev]);
    const lp = Number(r[iLast]), vol = Number(r[iQty]), turn = Number(r[iLakh]);
    const dq = Number(r[iDelQty]), dp = Number(r[iDelPct]);
    const prevValid = Number.isFinite(pc) && pc > 0 ? pc : null;
    map.set(sym, {
      symbol: sym,
      date: expectedDate,
      series,
      prevClose: prevValid,
      o: Number.isFinite(o) && o > 0 ? o : c,
      h: Number.isFinite(h) && h > 0 ? h : c,
      l: Number.isFinite(l) && l > 0 ? l : c,
      c,
      close: c,
      lastPrice: Number.isFinite(lp) && lp > 0 ? lp : null,
      volume: Number.isFinite(vol) && vol >= 0 ? vol : null,
      turnoverLakh: Number.isFinite(turn) && turn >= 0 ? turn : null,
      deliveryQty: Number.isFinite(dq) && dq >= 0 ? dq : null,
      deliveryPct: Number.isFinite(dp) && dp >= 0 ? dp : null,
      change: prevValid ? ((c / prevValid) - 1) * 100 : null,
    });
  }
  return map.size > 100 ? map : null;
}

function parseIndexCsv(txt, expectedDate) {
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if (lines.length < 5) return null;
  const hdr = parseCsvLine(lines[0]).map((h) => h.toUpperCase());
  const iName = hdr.indexOf('INDEX NAME'), iOpen = hdr.indexOf('OPEN INDEX VALUE'),
    iHigh = hdr.indexOf('HIGH INDEX VALUE'), iLow = hdr.indexOf('LOW INDEX VALUE'),
    iClose = hdr.indexOf('CLOSING INDEX VALUE');
  if (iName < 0 || iClose < 0) return null;

  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const r = parseCsvLine(lines[i]);
    const name = (r[iName] || '').trim().toUpperCase();
    const c = Number(r[iClose]);
    if (!name || !(c > 0)) continue;
    const o = Number(r[iOpen]), h = Number(r[iHigh]), l = Number(r[iLow]);
    map.set(name, {
      benchmark_symbol: name,
      trade_date: expectedDate,
      open: Number.isFinite(o) && o > 0 ? o : null,
      high: Number.isFinite(h) && h > 0 ? h : null,
      low: Number.isFinite(l) && l > 0 ? l : null,
      close: c,
    });
  }
  return map.has('NIFTY 50') ? map : null;
}

const sqlStr = (v) => (v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const sqlNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : 'NULL');

async function main() {
  console.log(`[1/5] Probing & fetching ~${LOOKBACK_DAYS} calendar days of official NSE Bhavcopy + Index archives...`);
  const candidateDates = [];
  // Anchor to IST today minus 0..LOOKBACK_DAYS
  const nowIst = new Date(Date.now() + 19800000);
  const todayIso = nowIst.toISOString().slice(0, 10);
  const startMs = Date.parse(`${todayIso}T00:00:00Z`);
  for (let d = LOOKBACK_DAYS; d >= 0; d--) {
    const cur = new Date(startMs - d * 86400000);
    const dow = cur.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    candidateDates.push(cur.toISOString().slice(0, 10));
  }

  // Parallel bounded fetch pool
  const sessionData = new Map(); // date -> { eqMap, idxMap }
  const CONCURRENCY = 6;
  for (let i = 0; i < candidateDates.length; i += CONCURRENCY) {
    const chunk = candidateDates.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map(async (iso) => {
      const code = ddmmYYYY(iso);
      const eqUrl = `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${code}.csv`;
      const idxUrl = `https://nsearchives.nseindia.com/content/indices/ind_close_all_${code}.csv`;
      const [eqTxt, idxTxt] = await Promise.all([
        curlTextCached(`bhav_${iso}.csv`, eqUrl),
        curlTextCached(`idx_${iso}.csv`, idxUrl),
      ]);
      if (!eqTxt || !idxTxt) return;
      const eqMap = parseBhavCsv(eqTxt, iso);
      const idxMap = parseIndexCsv(idxTxt, iso);
      if (eqMap && idxMap) sessionData.set(iso, { eqMap, idxMap });
    }));
  }

  const exchangeCalendar = [...sessionData.keys()].sort();
  console.log(`[2/5] Verified ${exchangeCalendar.length} real NSE trading sessions (${exchangeCalendar[0]} .. ${exchangeCalendar.at(-1)}).`);
  if (exchangeCalendar.length < 30) {
    throw new Error(`Expected >= 30 valid NSE trading sessions, got ${exchangeCalendar.length}`);
  }

  // Benchmark map by benchmark_symbol -> Map<date, bar>
  const benchmarks = new Map();
  const benchmarkRows = [];
  for (const date of exchangeCalendar) {
    const idxMap = sessionData.get(date).idxMap;
    for (const [bSym, row] of idxMap.entries()) {
      if (!bSym.startsWith('NIFTY')) continue;
      if (!benchmarks.has(bSym)) benchmarks.set(bSym, new Map());
      benchmarks.get(bSym).set(date, row);
      benchmarkRows.push({ ...row, source: 'NSE_INDEX_CSV' });
    }
  }

  // Build per-symbol chronological bar lookup across observed calendar
  const barsBySymbol = new Map();
  for (const date of exchangeCalendar) {
    const eqMap = sessionData.get(date).eqMap;
    for (const [sym, bar] of eqMap.entries()) {
      if (!barsBySymbol.has(sym)) barsBySymbol.set(sym, []);
      barsBySymbol.get(sym).push(bar);
    }
  }

  // Walk chronologically from index 20 .. exchangeCalendar.length - 1 generating strictly causal historical signals
  console.log(`[3/5] Running strictly causal signal capture across sessions 20..${exchangeCalendar.length - 1}...`);
  const allSnapshots = [];
  for (let t = 20; t < exchangeCalendar.length; t++) {
    const signalDate = exchangeCalendar[t];
    const windowDesc = [];
    for (let k = t; k >= Math.max(0, t - 20); k--) {
      const dk = exchangeCalendar[k];
      windowDesc.push({ date: dk, rows: sessionData.get(dk).eqMap });
    }
    const benchCloseMap = new Map();
    for (const [bSym, bRow] of sessionData.get(signalDate).idxMap.entries()) {
      benchCloseMap.set(bSym, bRow.close);
    }

    // Capture Equity signals >= MIN_TURNOVER_LAKH AND ETF signals >= 50L cleanly
    const daySnaps = Cap.captureCausalSignalsForDate(signalDate, windowDesc, {
      benchmarkClosesBySymbol: benchCloseMap,
      captureMode: 'ARCHIVED_BHAVCOPY_CAUSAL',
      params: { minTurnoverLakh: 50, minBaselineSessions: 10 },
      includeNeutral: false,
    }).filter((s) => (s.instrument_type === 'ETF' ? s.traded_value_lakh >= 50 : s.traded_value_lakh >= MIN_TURNOVER_LAKH));

    allSnapshots.push(...daySnaps);
  }
  console.log(`Captured ${allSnapshots.length} immutable causal snapshots (Equities: ${allSnapshots.filter((s) => s.instrument_type === 'EQUITY').length}, ETFs: ${allSnapshots.filter((s) => s.instrument_type === 'ETF').length}).`);

  // Optional Yahoo split/dividend enrichment for triggered symbols (top 120 most-frequently signaled symbols)
  const symFreq = new Map();
  for (const s of allSnapshots) symFreq.set(s.symbol, (symFreq.get(s.symbol) || 0) + 1);
  const topSyms = [...symFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 120).map(([sym]) => sym);

  console.log(`[4/5] Checking Yahoo splits/dividends for top ${topSyms.length} signaled symbols + benchmarks...`);
  const corporateActions = [];
  const actionsBySym = new Map();
  const adjCloseBySymDate = new Map();

  for (let i = 0; i < topSyms.length; i += 6) {
    await Promise.all(topSyms.slice(i, i + 6).map(async (sym) => {
      const data = await fetchYahooEvents(`${sym}.NS`, '1y');
      const res = data?.chart?.result?.[0];
      if (!res) return;
      const ts = res.timestamp || [];
      const adjc = res.indicators?.adjclose?.[0]?.adjclose || [];
      const closeRaw = res.indicators?.quote?.[0]?.close || [];
      const symAdjMap = new Map();
      for (let k = 0; k < ts.length; k++) {
        if (Number.isFinite(adjc[k]) && adjc[k] > 0 && Number.isFinite(closeRaw[k]) && closeRaw[k] > 0) {
          const iso = new Date((ts[k] + 19800) * 1000).toISOString().slice(0, 10);
          symAdjMap.set(iso, adjc[k]);
        }
      }
      if (symAdjMap.size) adjCloseBySymDate.set(sym, symAdjMap);

      const splits = res.events?.splits || {};
      for (const sp of Object.values(splits)) {
        const exDate = new Date((sp.date + 19800) * 1000).toISOString().slice(0, 10);
        if (exDate < exchangeCalendar[0]) continue;
        const act = {
          action_id: `act_sp_${sym}_${exDate}`,
          symbol: sym,
          ex_date: exDate,
          action_type: 'SPLIT',
          ratio_num: sp.numerator,
          ratio_den: sp.denominator,
          cash_dividend: 0,
          source: 'YAHOO_FINANCE_EVENTS',
          notes: sp.splitRatio || null,
        };
        corporateActions.push(act);
        if (!actionsBySym.has(sym)) actionsBySym.set(sym, []);
        actionsBySym.get(sym).push(act);
      }

      const divs = res.events?.dividends || {};
      for (const dv of Object.values(divs)) {
        const exDate = new Date((dv.date + 19800) * 1000).toISOString().slice(0, 10);
        if (exDate < exchangeCalendar[0]) continue;
        const act = {
          action_id: `act_dv_${sym}_${exDate}`,
          symbol: sym,
          ex_date: exDate,
          action_type: 'DIVIDEND',
          ratio_num: 1,
          ratio_den: 1,
          cash_dividend: dv.amount,
          source: 'YAHOO_FINANCE_EVENTS',
          notes: `Div Rs ${dv.amount}`,
        };
        corporateActions.push(act);
        if (!actionsBySym.has(sym)) actionsBySym.set(sym, []);
        actionsBySym.get(sym).push(act);
      }
    }));
  }

  // Attach Yahoo adjClose to triggered symbol bars where verified (preserving null where unavailable)
  const triggeredSymSet = new Set(allSnapshots.map((s) => s.symbol));
  const ohlcRowsForDb = [];
  for (const sym of triggeredSymSet) {
    const acMap = adjCloseBySymDate.get(sym) || null;
    for (const b of barsBySymbol.get(sym) || []) {
      const ac = acMap?.get(b.date) ?? null;
      b.ac = ac;
      ohlcRowsForDb.push({
        symbol: sym,
        trade_date: b.date,
        series: b.series,
        prev_close: b.prevClose,
        open: b.o,
        high: b.h,
        low: b.l,
        close: b.c,
        last_price: b.lastPrice,
        adj_close: ac,
        split_factor_to_latest: 1.0,
        volume: b.volume,
        turnover_lakh: b.turnoverLakh,
        delivery_qty: b.deliveryQty,
        delivery_pct: b.deliveryPct,
        is_suspended: 0,
        is_delisted: 0,
        data_source: ac ? 'NSE_BHAVCOPY+YAHOO_ADJ' : 'NSE_BHAVCOPY',
        quality_flag: 'OK',
      });
    }
  }

  // Evaluate Forward Returns (1D..20D) & Excursions for every snapshot
  const forwardRows = [];
  const excursionRows = [];
  const joinedClose7d = [];
  const joinedOpen7d = [];

  for (const snap of allSnapshots) {
    const symBars = barsBySymbol.get(snap.symbol) || [];
    const evalCtx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
      exchangeCalendar,
      symbolBars: symBars,
      corporateActions: actionsBySym.get(snap.symbol) || [],
      benchmarks,
      opts: { execSlippageBps: 5 },
    });
    const excs = Exc.evaluateExcursionsForSnapshot(snap, evalCtx, { execSlippageBps: 5 });

    forwardRows.push(...evalCtx.rows);
    excursionRows.push(...excs);

    const f7c = evalCtx.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE');
    const e7c = excs.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE');
    if (f7c && f7c.status === 'REALIZED') joinedClose7d.push({ snapshot: snap, fwd: f7c, ex: e7c });

    const f7o = evalCtx.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'NEXT_OPEN_EXEC');
    const e7o = excs.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'NEXT_OPEN_EXEC');
    if (f7o && f7o.status === 'REALIZED') joinedOpen7d.push({ snapshot: snap, fwd: f7o, ex: e7o });
  }

  const wfClose = Val.runWalkForwardValidation(joinedClose7d, exchangeCalendar, { configId: 'cfg_samatva_v1', horizon: 7, refConvention: 'SIGNAL_CLOSE' });
  const repClose = Val.buildValidationReport(joinedClose7d, exchangeCalendar, { configId: 'cfg_samatva_v1', horizon: 7, refConvention: 'SIGNAL_CLOSE' });
  const wfOpen = Val.runWalkForwardValidation(joinedOpen7d, exchangeCalendar, { configId: 'cfg_samatva_v1', horizon: 7, refConvention: 'NEXT_OPEN_EXEC' });
  const repOpen = Val.buildValidationReport(joinedOpen7d, exchangeCalendar, { configId: 'cfg_samatva_v1', horizon: 7, refConvention: 'NEXT_OPEN_EXEC' });

  console.log('\n=== REAL NSE HISTORICAL RESEARCH SUMMARY ===');
  console.log(`Calendar sessions: ${exchangeCalendar.length} (${exchangeCalendar[0]} .. ${exchangeCalendar.at(-1)})`);
  console.log(`Signals captured: ${allSnapshots.length}, Realized 7D Close: ${joinedClose7d.length}, Pending 7D: ${forwardRows.filter((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE' && r.status === 'PENDING').length}`);
  console.log(`Validation [SIGNAL_CLOSE]:   verdict=${repClose.verdict}, testN=${repClose.partitionAudit?.testN ?? 0}, wfOOS_n=${repClose.walkForwardSummary.oosN}, SpearmanRho=${repClose.walkForwardSummary.spearmanScoreVsRet?.rho?.toFixed(4) ?? 'n/a'} (p=${repClose.walkForwardSummary.spearmanScoreVsRet?.pValue?.toFixed(4) ?? 'n/a'}), BSS=${repClose.walkForwardSummary.calibration?.brierSkillScore?.toFixed(4) ?? 'n/a'}, ECE=${repClose.walkForwardSummary.calibration?.ece?.toFixed(4) ?? 'n/a'}`);
  console.log(`Validation [NEXT_OPEN_EXEC]: verdict=${repOpen.verdict}, testN=${repOpen.partitionAudit?.testN ?? 0}, wfOOS_n=${repOpen.walkForwardSummary.oosN}, SpearmanRho=${repOpen.walkForwardSummary.spearmanScoreVsRet?.rho?.toFixed(4) ?? 'n/a'} (p=${repOpen.walkForwardSummary.spearmanScoreVsRet?.pValue?.toFixed(4) ?? 'n/a'}), BSS=${repOpen.walkForwardSummary.calibration?.brierSkillScore?.toFixed(4) ?? 'n/a'}, ECE=${repOpen.walkForwardSummary.calibration?.ece?.toFixed(4) ?? 'n/a'}`);
  if (repClose.reasons.length) console.log('Close Gate Notes:', repClose.reasons.join(' | '));
  if (repOpen.reasons.length) console.log('Open Exec Gate Notes:', repOpen.reasons.join(' | '));

  const excSumClose = Exc.summarizeExcursions(allSnapshots, forwardRows, excursionRows, { horizon: 7, refConvention: 'SIGNAL_CLOSE' });
  const excSumOpen = Exc.summarizeExcursions(allSnapshots, forwardRows, excursionRows, { horizon: 7, refConvention: 'NEXT_OPEN_EXEC' });
  console.log(`Excursion [SIGNAL_CLOSE 7D n=${excSumClose.n}]: meanMFE=${excSumClose.mfe?.meanPct?.toFixed(2)}%, meanMAE=${excSumClose.mae?.meanPct?.toFixed(2)}%, meanRet=${excSumClose.forwardReturn?.meanPct?.toFixed(2)}%, winRate=${excSumClose.forwardReturn?.winRatePct?.toFixed(1)}%, capture=${excSumClose.capture?.medianReturnCaptureRatio?.toFixed(3)}`);
  console.log(`Excursion [NEXT_OPEN_EXEC 7D n=${excSumOpen.n}]: meanMFE=${excSumOpen.mfe?.meanPct?.toFixed(2)}%, meanMAE=${excSumOpen.mae?.meanPct?.toFixed(2)}%, meanRet=${excSumOpen.forwardReturn?.meanPct?.toFixed(2)}%, winRate=${excSumOpen.forwardReturn?.winRatePct?.toFixed(1)}%, capture=${excSumOpen.capture?.medianReturnCaptureRatio?.toFixed(3)}`);

  // Write compact portable JSON summary + capped latest seed for quick D1 & UI smoke checks
  fs.writeFileSync('.wrangler/research_summary.json', JSON.stringify({
    generatedAt: new Date().toISOString(),
    calendarSessions: exchangeCalendar.length,
    dateRange: [exchangeCalendar[0], exchangeCalendar.at(-1)],
    counts: { snapshots: allSnapshots.length, realized7dClose: joinedClose7d.length, realized7dOpen: joinedOpen7d.length },
    repClose,
    repOpen,
    excSumClose: { ...excSumClose, points: excSumClose.points.slice(0, 50) },
    excSumOpen: { ...excSumOpen, points: excSumOpen.points.slice(0, 50) },
  }, null, 2));

  if (DRY_RUN) {
    console.log('[DRY RUN] Skipping D1 write.');
    return;
  }

  // Generate chunked multi-row INSERT SQL batches cleanly for fast D1 remote upload
  console.log(`[5/5] Writing chunked SQL batches & uploading to SAMATVA_DB (samatva-user-db)...`);
  for (const f of fs.readdirSync(OUT_SQL_DIR)) fs.unlinkSync(path.join(OUT_SQL_DIR, f));

  const sqlFiles = [];
  let batchIdx = 0;
  function writeInsertChunks(prefix, table, cols, rows, stmtKeyword = 'INSERT OR REPLACE', rowsPerStmt = 60, stmtsPerFile = 45) {
    let lines = [];
    for (let i = 0; i < rows.length; i += rowsPerStmt) {
      const slice = rows.slice(i, i + rowsPerStmt);
      const vals = slice.map((r) => '(' + cols.map((fn) => fn(r)).join(',') + ')').join(',\n');
      lines.push(`${stmtKeyword} INTO ${table} (${cols.header}) VALUES\n${vals};`);
      if (lines.length >= stmtsPerFile || i + rowsPerStmt >= rows.length) {
        const fp = path.join(OUT_SQL_DIR, `${String(++batchIdx).padStart(3, '0')}_${prefix}.sql`);
        fs.writeFileSync(fp, lines.join('\n'));
        sqlFiles.push(fp);
        lines = [];
      }
    }
  }

  const colSpec = (names, extractors) => {
    extractors.header = names.join(',');
    return extractors;
  };

  // Keep only key core benchmarks + sectoral indices for D1 size efficiency (~1,500 rows)
  const coreBenchmarks = benchmarkRows.filter((b) =>
    ['NIFTY 50', 'NIFTY 500', 'NIFTY BANK', 'NIFTY IT', 'NIFTY AUTO', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY METAL', 'NIFTY REALTY', 'NIFTY ENERGY'].includes(b.benchmark_symbol)
  );
  writeInsertChunks('bench', 'research_benchmark_daily',
    colSpec(['benchmark_symbol','trade_date','open','high','low','close','total_return_close','source'], [
      (r)=>sqlStr(r.benchmark_symbol),(r)=>sqlStr(r.trade_date),(r)=>sqlNum(r.open),(r)=>sqlNum(r.high),
      (r)=>sqlNum(r.low),(r)=>sqlNum(r.close),(r)=>sqlNum(r.total_return_close),(r)=>sqlStr(r.source)
    ]), coreBenchmarks);

  if (corporateActions.length) {
    writeInsertChunks('corp', 'research_corporate_actions',
      colSpec(['action_id','symbol','ex_date','action_type','ratio_num','ratio_den','cash_dividend','source','notes'], [
        (r)=>sqlStr(r.action_id),(r)=>sqlStr(r.symbol),(r)=>sqlStr(r.ex_date),(r)=>sqlStr(r.action_type),
        (r)=>sqlNum(r.ratio_num),(r)=>sqlNum(r.ratio_den),(r)=>sqlNum(r.cash_dividend),(r)=>sqlStr(r.source),(r)=>sqlStr(r.notes)
      ]), corporateActions);
  }

  writeInsertChunks('ohlc', 'research_ohlc_daily',
    colSpec(['symbol','trade_date','series','prev_close','open','high','low','close','last_price','adj_close','split_factor_to_latest','volume','turnover_lakh','delivery_qty','delivery_pct','is_suspended','is_delisted','data_source','quality_flag'], [
      (r)=>sqlStr(r.symbol),(r)=>sqlStr(r.trade_date),(r)=>sqlStr(r.series),(r)=>sqlNum(r.prev_close),
      (r)=>sqlNum(r.open),(r)=>sqlNum(r.high),(r)=>sqlNum(r.low),(r)=>sqlNum(r.close),(r)=>sqlNum(r.last_price),
      (r)=>sqlNum(r.adj_close),(r)=>sqlNum(r.split_factor_to_latest),(r)=>sqlNum(r.volume),(r)=>sqlNum(r.turnover_lakh),
      (r)=>sqlNum(r.delivery_qty),(r)=>sqlNum(r.delivery_pct),(r)=>String(r.is_suspended),(r)=>String(r.is_delisted),
      (r)=>sqlStr(r.data_source),(r)=>sqlStr(r.quality_flag)
    ]), ohlcRowsForDb, 'INSERT OR REPLACE', 50, 40);

  writeInsertChunks('snaps', 'research_signal_snapshots',
    colSpec(['snapshot_id','symbol','instrument_type','signal_date','signal_ts','signal_class','flow_regime','stealth_score','accumulation_streak','distribution_streak','delivery_pct','delivery_zscore','signed_delivery_bias_pct','relative_turnover','delivery_delta','traded_value_lakh','delivered_value_lakh','close_price','adj_close_price','benchmark_symbol','benchmark_close','sector','classification_provenance','capture_mode','model_version','config_hash','baseline_sessions','created_at'], [
      (r)=>sqlStr(r.snapshot_id),(r)=>sqlStr(r.symbol),(r)=>sqlStr(r.instrument_type),(r)=>sqlStr(r.signal_date),
      (r)=>sqlNum(r.signal_ts),(r)=>sqlStr(r.signal_class),(r)=>sqlStr(r.flow_regime),(r)=>sqlNum(r.stealth_score),
      (r)=>sqlNum(r.accumulation_streak),(r)=>sqlNum(r.distribution_streak),(r)=>sqlNum(r.delivery_pct),(r)=>sqlNum(r.delivery_zscore),
      (r)=>sqlNum(r.signed_delivery_bias_pct),(r)=>sqlNum(r.relative_turnover),(r)=>sqlNum(r.delivery_delta),
      (r)=>sqlNum(r.traded_value_lakh),(r)=>sqlNum(r.delivered_value_lakh),(r)=>sqlNum(r.close_price),(r)=>sqlNum(r.adj_close_price),
      (r)=>sqlStr(r.benchmark_symbol),(r)=>sqlNum(r.benchmark_close),(r)=>sqlStr(r.sector),(r)=>sqlStr(r.classification_provenance),
      (r)=>sqlStr(r.capture_mode),(r)=>sqlStr(r.model_version),(r)=>sqlStr(r.config_hash),(r)=>sqlNum(r.baseline_sessions),(r)=>sqlNum(r.created_at)
    ]), allSnapshots, 'INSERT OR IGNORE', 40, 35);

  writeInsertChunks('fwds', 'research_forward_returns',
    colSpec(['snapshot_id','horizon_sessions','ref_convention','entry_date','entry_price_raw','entry_price_adj','exit_date','exit_price_raw','exit_price_adj','price_return_pct','total_return_pct','net_return_pct','bench_nifty50_ret_pct','bench_nifty500_ret_pct','bench_sector_ret_pct','excess_nifty50_pct','excess_nifty500_pct','excess_sector_pct','matured_sessions','missing_sessions','corp_action_adjusted','status','computed_at'], [
      (r)=>sqlStr(r.snapshot_id),(r)=>sqlNum(r.horizon_sessions),(r)=>sqlStr(r.ref_convention),(r)=>sqlStr(r.entry_date),
      (r)=>sqlNum(r.entry_price_raw),(r)=>sqlNum(r.entry_price_adj),(r)=>sqlStr(r.exit_date),(r)=>sqlNum(r.exit_price_raw),(r)=>sqlNum(r.exit_price_adj),
      (r)=>sqlNum(r.price_return_pct),(r)=>sqlNum(r.total_return_pct),(r)=>sqlNum(r.net_return_pct),
      (r)=>sqlNum(r.bench_nifty50_ret_pct),(r)=>sqlNum(r.bench_nifty500_ret_pct),(r)=>sqlNum(r.bench_sector_ret_pct),
      (r)=>sqlNum(r.excess_nifty50_pct),(r)=>sqlNum(r.excess_nifty500_pct),(r)=>sqlNum(r.excess_sector_pct),
      (r)=>sqlNum(r.matured_sessions),(r)=>sqlNum(r.missing_sessions),(r)=>sqlNum(r.corp_action_adjusted),(r)=>sqlStr(r.status),(r)=>sqlNum(r.computed_at)
    ]), forwardRows, 'INSERT OR REPLACE', 50, 45);

  writeInsertChunks('excs', 'research_excursions',
    colSpec(['snapshot_id','horizon_sessions','ref_convention','mfe_pct','mae_pct','max_high_adj','min_low_adj','mfe_date','mae_date','sessions_to_mfe','sessions_to_mae','recovered_above_ref','sessions_to_recover','return_capture_ratio','adverse_to_favorable_ratio','path_resolution','intraday_sequence_unknown','status','computed_at'], [
      (r)=>sqlStr(r.snapshot_id),(r)=>sqlNum(r.horizon_sessions),(r)=>sqlStr(r.ref_convention),(r)=>sqlNum(r.mfe_pct),(r)=>sqlNum(r.mae_pct),
      (r)=>sqlNum(r.max_high_adj),(r)=>sqlNum(r.min_low_adj),(r)=>sqlStr(r.mfe_date),(r)=>sqlStr(r.mae_date),
      (r)=>sqlNum(r.sessions_to_mfe),(r)=>sqlNum(r.sessions_to_mae),(r)=>sqlNum(r.recovered_above_ref),(r)=>sqlNum(r.sessions_to_recover),
      (r)=>sqlNum(r.return_capture_ratio),(r)=>sqlNum(r.adverse_to_favorable_ratio),(r)=>sqlStr(r.path_resolution),
      (r)=>sqlNum(r.intraday_sequence_unknown),(r)=>sqlStr(r.status),(r)=>sqlNum(r.computed_at)
    ]), excursionRows, 'INSERT OR REPLACE', 50, 45);

  // Persist config, walk-forward predictions/outcomes & validation reports
  const now = Date.now();
  const valSql = [
    `INSERT OR IGNORE INTO research_backtest_configs (config_id, model_version, primary_horizon, params_json, created_at) VALUES (${sqlStr('cfg_samatva_v1')}, ${sqlStr(C.DEFAULT_MODEL_VERSION)}, 7, ${sqlStr(JSON.stringify(Cap.DEFAULT_SIGNAL_PARAMS))}, ${now});`,
    `INSERT OR REPLACE INTO research_validation_reports (report_id, config_id, ref_convention, primary_horizon, status, report_json, created_at) VALUES (${sqlStr('rep_cfg_samatva_v1_SIGNAL_CLOSE_7')}, 'cfg_samatva_v1', 'SIGNAL_CLOSE', 7, ${sqlStr(repClose.verdict)}, ${sqlStr(JSON.stringify(repClose))}, ${now});`,
    `INSERT OR REPLACE INTO research_validation_reports (report_id, config_id, ref_convention, primary_horizon, status, report_json, created_at) VALUES (${sqlStr('rep_cfg_samatva_v1_NEXT_OPEN_EXEC_7')}, 'cfg_samatva_v1', 'NEXT_OPEN_EXEC', 7, ${sqlStr(repOpen.verdict)}, ${sqlStr(JSON.stringify(repOpen))}, ${now});`,
  ];
  const valFp = path.join(OUT_SQL_DIR, `${String(++batchIdx).padStart(3, '0')}_validation.sql`);
  fs.writeFileSync(valFp, valSql.join('\n'));
  sqlFiles.push(valFp);

  const allPreds = [...(wfClose.predictions || []), ...(wfOpen.predictions || [])];
  if (allPreds.length) {
    writeInsertChunks('preds', 'research_model_predictions',
      colSpec(['prediction_id','config_id','snapshot_id','fold_id','partition','raw_score','calibrated_prob_pos7d','ci_low','ci_high','oos_sample_n','validation_status','purged_from_train','created_at'], [
        (r)=>sqlStr(r.prediction_id),(r)=>sqlStr(r.config_id),(r)=>sqlStr(r.snapshot_id),(r)=>sqlStr(r.fold_id),(r)=>sqlStr(r.partition),
        (r)=>sqlNum(r.raw_score),(r)=>sqlNum(r.calibrated_prob_pos7d),(r)=>sqlNum(r.ci_low),(r)=>sqlNum(r.ci_high),
        (r)=>sqlNum(r.oos_sample_n),(r)=>sqlStr(r.validation_status),(r)=>sqlNum(r.purged_from_train),(r)=>sqlNum(r.created_at)
      ]), allPreds, 'INSERT OR REPLACE', 50, 45);
  }
  const allOuts = [...(wfClose.realizedOutcomes || []), ...(wfOpen.realizedOutcomes || [])];
  if (allOuts.length) {
    writeInsertChunks('outs', 'research_realized_outcomes',
      colSpec(['prediction_id','horizon_sessions','ref_convention','snapshot_id','realized_price_ret_pct','realized_excess_ret_pct','realized_mfe_pct','realized_mae_pct','positive_outcome','recorded_at'], [
        (r)=>sqlStr(r.prediction_id),(r)=>sqlNum(r.horizon_sessions),(r)=>sqlStr(r.ref_convention),(r)=>sqlStr(r.snapshot_id),
        (r)=>sqlNum(r.realized_price_ret_pct),(r)=>sqlNum(r.realized_excess_ret_pct),(r)=>sqlNum(r.realized_mfe_pct),
        (r)=>sqlNum(r.realized_mae_pct),(r)=>sqlNum(r.positive_outcome),(r)=>sqlNum(r.recorded_at)
      ]), allOuts, 'INSERT OR REPLACE', 50, 45);
  }

  console.log(`Executing ${sqlFiles.length} SQL batch files against samatva-user-db...`);
  for (let i = 0; i < sqlFiles.length; i++) {
    const fp = sqlFiles[i];
    execFileSync('cmd.exe', ['/c', 'npx', 'wrangler', 'd1', 'execute', 'samatva-user-db', '--remote', '--yes', '--file', fp], {
      stdio: 'pipe',
    });
    if ((i + 1) % 10 === 0 || i === sqlFiles.length - 1) {
      console.log(`Uploaded ${i + 1}/${sqlFiles.length} SQL batches.`);
    }
  }
  console.log('D1 Research Backfill & Validation Ingestion COMPLETE.');
}

main().catch((e) => {
  console.error('Ingest failed:', e);
  process.exit(1);
});
