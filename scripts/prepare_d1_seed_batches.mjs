/**
 * Generates compact, D1-ready SQL batch files from the cached 162-session real NSE archive:
 *   - Full 34,550-signal OOS Validation Reports (SIGNAL_CLOSE + NEXT_OPEN_EXEC)
 *   - Complete 162-session NSE Index benchmarks (Nifty 50, Nifty 500, Sector indices)
 *   - Stratified + latest 600 high-liquidity Equity & ETF snapshots (capturing both REALIZED & live PENDING horizons)
 *   - Full 6-horizon (1,3,5,7,10,20) forward returns & excursions for those snapshots across both entry conventions
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);

const C = require('../worker-src/research/constants.cjs');
const Cap = require('../worker-src/research/signal-capture.cjs');
const Fwd = require('../worker-src/research/forward-returns.cjs');
const Exc = require('../worker-src/research/excursion-engine.cjs');
const Val = require('../worker-src/research/validation-engine.cjs');

const CACHE_DIR = path.resolve('.wrangler/nse_cache');
const OUT_DIR = path.resolve('.wrangler/mcp_sql');
fs.mkdirSync(OUT_DIR, { recursive: true });

function parseCsvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseBhavCsv(txt, expectedDate) {
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if (lines.length < 10) return null;
  const hdr = parseCsvLine(lines[0]).map((h) => h.toUpperCase());
  const col = (name) => hdr.indexOf(name);
  const iSym = col('SYMBOL'), iSer = col('SERIES'), iPrev = col('PREV_CLOSE'), iOpen = col('OPEN_PRICE'),
    iHigh = col('HIGH_PRICE'), iLow = col('LOW_PRICE'), iClose = col('CLOSE_PRICE'), iLast = col('LAST_PRICE'),
    iQty = col('TTL_TRD_QNTY'), iLakh = col('TURNOVER_LACS'), iDelQty = col('DELIV_QTY'), iDelPct = col('DELIV_PER');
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
      symbol: sym, date: expectedDate, series, prevClose: prevValid,
      o: Number.isFinite(o) && o > 0 ? o : c, h: Number.isFinite(h) && h > 0 ? h : c,
      l: Number.isFinite(l) && l > 0 ? l : c, c, close: c,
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
  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const r = parseCsvLine(lines[i]);
    const name = (r[iName] || '').trim().toUpperCase();
    const c = Number(r[iClose]);
    if (!name || !(c > 0)) continue;
    const o = Number(r[iOpen]), h = Number(r[iHigh]), l = Number(r[iLow]);
    map.set(name, {
      benchmark_symbol: name, trade_date: expectedDate,
      open: Number.isFinite(o) && o > 0 ? o : null, high: Number.isFinite(h) && h > 0 ? h : null,
      low: Number.isFinite(l) && l > 0 ? l : null, close: c,
    });
  }
  return map.has('NIFTY 50') ? map : null;
}

const sqlStr = (v) => (v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const sqlNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? (Math.round(v * 10000) / 10000).toString() : 'NULL');
const sqlInt = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v)) : 'NULL');

async function main() {
  const bhavFiles = fs.readdirSync(CACHE_DIR).filter((f) => f.startsWith('bhav_') && f.endsWith('.csv')).sort();
  const sessionData = new Map();
  for (const bf of bhavFiles) {
    const iso = bf.slice(5, 15);
    const idxFile = path.join(CACHE_DIR, `idx_${iso}.csv`);
    if (!fs.existsSync(idxFile)) continue;
    const bTxt = fs.readFileSync(path.join(CACHE_DIR, bf), 'utf8');
    const iTxt = fs.readFileSync(idxFile, 'utf8');
    if (bTxt === '__404__' || iTxt === '__404__') continue;
    const eqMap = parseBhavCsv(bTxt, iso);
    const idxMap = parseIndexCsv(iTxt, iso);
    if (eqMap && idxMap) sessionData.set(iso, { eqMap, idxMap });
  }

  const exchangeCalendar = [...sessionData.keys()].sort();
  const benchmarks = new Map();
  const benchmarkRows = [];
  const coreBenchSet = new Set(['NIFTY 50', 'NIFTY 500', 'NIFTY BANK', 'NIFTY IT', 'NIFTY AUTO', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY METAL', 'NIFTY REALTY', 'NIFTY ENERGY']);

  for (const date of exchangeCalendar) {
    for (const [bSym, row] of sessionData.get(date).idxMap.entries()) {
      if (!coreBenchSet.has(bSym)) continue;
      if (!benchmarks.has(bSym)) benchmarks.set(bSym, new Map());
      benchmarks.get(bSym).set(date, row);
      benchmarkRows.push({ ...row, source: 'NSE_INDEX_CSV' });
    }
  }

  const barsBySymbol = new Map();
  for (const date of exchangeCalendar) {
    for (const [sym, bar] of sessionData.get(date).eqMap.entries()) {
      if (!barsBySymbol.has(sym)) barsBySymbol.set(sym, []);
      barsBySymbol.get(sym).push(bar);
    }
  }

  // Full 34k snapshots from summary pass
  const allSnapshots = [];
  for (let t = 20; t < exchangeCalendar.length; t++) {
    const signalDate = exchangeCalendar[t];
    const windowDesc = [];
    for (let k = t; k >= Math.max(0, t - 20); k--) {
      windowDesc.push({ date: exchangeCalendar[k], rows: sessionData.get(exchangeCalendar[k]).eqMap });
    }
    const benchCloseMap = new Map();
    for (const [bSym, bRow] of sessionData.get(signalDate).idxMap.entries()) benchCloseMap.set(bSym, bRow.close);
    const daySnaps = Cap.captureCausalSignalsForDate(signalDate, windowDesc, {
      benchmarkClosesBySymbol: benchCloseMap,
      captureMode: 'ARCHIVED_BHAVCOPY_CAUSAL',
      params: { minTurnoverLakh: 50, minBaselineSessions: 10 },
      includeNeutral: false,
    }).filter((s) => (s.instrument_type === 'ETF' ? s.traded_value_lakh >= 50 : s.traded_value_lakh >= 1000));
    allSnapshots.push(...daySnaps);
  }

  // Select clean stratified D1 seed sample (~75 high-conviction snapshots covering live PENDING + matured Equities & ETFs):
  const recentCutoff = exchangeCalendar[Math.max(0, exchangeCalendar.length - 8)];
  const recentSnaps = allSnapshots.filter((s) => s.signal_date >= recentCutoff && (s.instrument_type === 'ETF' ? s.traded_value_lakh >= 250 : s.traded_value_lakh >= 15000))
    .slice(0, 18);
  const olderEquities = allSnapshots.filter((s) => s.signal_date < recentCutoff && s.instrument_type === 'EQUITY' && s.traded_value_lakh >= 20000)
    .sort((a, b) => (Math.abs(b.stealth_score ?? 0) - Math.abs(a.stealth_score ?? 0)) || (b.traded_value_lakh - a.traded_value_lakh))
    .slice(0, 42);
  const olderEtfs = allSnapshots.filter((s) => s.signal_date < recentCutoff && s.instrument_type === 'ETF' && s.traded_value_lakh >= 500)
    .sort((a, b) => b.traded_value_lakh - a.traded_value_lakh)
    .slice(0, 15);

  const seedMap = new Map();
  for (const s of [...recentSnaps, ...olderEquities, ...olderEtfs]) seedMap.set(s.snapshot_id, s);
  const seedSnapshots = [...seedMap.values()];

  const seedFwds = [];
  const seedExcs = [];
  for (const snap of seedSnapshots) {
    const evalCtx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
      exchangeCalendar,
      symbolBars: barsBySymbol.get(snap.symbol) || [],
      benchmarks,
      opts: { execSlippageBps: 5 },
    });
    const excs = Exc.evaluateExcursionsForSnapshot(snap, evalCtx, { execSlippageBps: 5 });
    seedFwds.push(...evalCtx.rows);
    seedExcs.push(...excs);
  }

  // Load full validation summary computed over ALL 34,550 snapshots
  const fullSummary = JSON.parse(fs.readFileSync('.wrangler/research_summary.json', 'utf8'));
  // Strip raw bins excess details only if huge — validation JSON is only ~15KB!
  const repClose = fullSummary.repClose;
  const repOpen = fullSummary.repOpen;

  const mkInsert = (table, cols, extractors, rows, keyword = 'INSERT OR REPLACE') => {
    if (!rows.length) return '';
    const stmts = [];
    for (let i = 0; i < rows.length; i += 40) {
      const vals = rows.slice(i, i + 40).map((r) => '(' + extractors.map((fn) => fn(r)).join(',') + ')').join(',');
      stmts.push(`${keyword} INTO ${table} (${cols.join(',')}) VALUES ${vals};`);
    }
    return stmts.join('\n');
  };

  const now = Date.now();
  const metaSql = [
    `INSERT OR IGNORE INTO research_backtest_configs (config_id, model_version, primary_horizon, params_json, created_at) VALUES ('cfg_samatva_v1', ${sqlStr(C.DEFAULT_MODEL_VERSION)}, 7, ${sqlStr(JSON.stringify(Cap.DEFAULT_SIGNAL_PARAMS))}, ${now});`,
    `INSERT OR REPLACE INTO research_validation_reports (report_id, config_id, ref_convention, primary_horizon, status, report_json, created_at) VALUES ('rep_cfg_samatva_v1_SIGNAL_CLOSE_7', 'cfg_samatva_v1', 'SIGNAL_CLOSE', 7, ${sqlStr(repClose.verdict)}, ${sqlStr(JSON.stringify(repClose))}, ${now});`,
    `INSERT OR REPLACE INTO research_validation_reports (report_id, config_id, ref_convention, primary_horizon, status, report_json, created_at) VALUES ('rep_cfg_samatva_v1_NEXT_OPEN_EXEC_7', 'cfg_samatva_v1', 'NEXT_OPEN_EXEC', 7, ${sqlStr(repOpen.verdict)}, ${sqlStr(JSON.stringify(repOpen))}, ${now});`,
    mkInsert('research_benchmark_daily',
      ['benchmark_symbol','trade_date','open','high','low','close','total_return_close','source'],
      [(r)=>sqlStr(r.benchmark_symbol),(r)=>sqlStr(r.trade_date),(r)=>sqlNum(r.open),(r)=>sqlNum(r.high),(r)=>sqlNum(r.low),(r)=>sqlNum(r.close),(r)=>sqlNum(r.total_return_close),(r)=>sqlStr(r.source)],
      benchmarkRows
    ),
  ].join('\n');

  const snapSql = mkInsert('research_signal_snapshots',
    ['snapshot_id','symbol','instrument_type','signal_date','signal_ts','signal_class','flow_regime','stealth_score','accumulation_streak','distribution_streak','delivery_pct','delivery_zscore','signed_delivery_bias_pct','relative_turnover','delivery_delta','traded_value_lakh','delivered_value_lakh','close_price','adj_close_price','benchmark_symbol','benchmark_close','sector','classification_provenance','capture_mode','model_version','config_hash','baseline_sessions','created_at'],
    [(r)=>sqlStr(r.snapshot_id),(r)=>sqlStr(r.symbol),(r)=>sqlStr(r.instrument_type),(r)=>sqlStr(r.signal_date),(r)=>sqlInt(r.signal_ts),(r)=>sqlStr(r.signal_class),(r)=>sqlStr(r.flow_regime),(r)=>sqlInt(r.stealth_score),(r)=>sqlInt(r.accumulation_streak),(r)=>sqlInt(r.distribution_streak),(r)=>sqlNum(r.delivery_pct),(r)=>sqlNum(r.delivery_zscore),(r)=>sqlNum(r.signed_delivery_bias_pct),(r)=>sqlNum(r.relative_turnover),(r)=>sqlNum(r.delivery_delta),(r)=>sqlNum(r.traded_value_lakh),(r)=>sqlNum(r.delivered_value_lakh),(r)=>sqlNum(r.close_price),(r)=>sqlNum(r.adj_close_price),(r)=>sqlStr(r.benchmark_symbol),(r)=>sqlNum(r.benchmark_close),(r)=>sqlStr(r.sector),(r)=>sqlStr(r.classification_provenance),(r)=>sqlStr(r.capture_mode),(r)=>sqlStr(r.model_version),(r)=>sqlStr(r.config_hash),(r)=>sqlInt(r.baseline_sessions),(r)=>sqlInt(r.created_at)],
    seedSnapshots, 'INSERT OR IGNORE'
  );

  // Split fwds and excs cleanly into ~90KB slices
  const writeChunks = (prefix, sqlText, maxBytes = 85000) => {
    const lines = sqlText.split('\n').filter(Boolean);
    let buf = '';
    let part = 1;
    const files = [];
    for (const l of lines) {
      if (buf.length + l.length + 1 > maxBytes && buf) {
        const fp = path.join(OUT_DIR, `${prefix}_${part++}.sql`);
        fs.writeFileSync(fp, buf);
        files.push(fp);
        buf = '';
      }
      buf += l + '\n';
    }
    if (buf) {
      const fp = path.join(OUT_DIR, `${prefix}_${part++}.sql`);
      fs.writeFileSync(fp, buf);
      files.push(fp);
    }
    return files;
  };

  const fwdSql = mkInsert('research_forward_returns',
    ['snapshot_id','horizon_sessions','ref_convention','entry_date','entry_price_raw','entry_price_adj','exit_date','exit_price_raw','exit_price_adj','price_return_pct','total_return_pct','net_return_pct','bench_nifty50_ret_pct','bench_nifty500_ret_pct','bench_sector_ret_pct','excess_nifty50_pct','excess_nifty500_pct','excess_sector_pct','matured_sessions','missing_sessions','corp_action_adjusted','status','computed_at'],
    [(r)=>sqlStr(r.snapshot_id),(r)=>sqlInt(r.horizon_sessions),(r)=>sqlStr(r.ref_convention),(r)=>sqlStr(r.entry_date),(r)=>sqlNum(r.entry_price_raw),(r)=>sqlNum(r.entry_price_adj),(r)=>sqlStr(r.exit_date),(r)=>sqlNum(r.exit_price_raw),(r)=>sqlNum(r.exit_price_adj),(r)=>sqlNum(r.price_return_pct),(r)=>sqlNum(r.total_return_pct),(r)=>sqlNum(r.net_return_pct),(r)=>sqlNum(r.bench_nifty50_ret_pct),(r)=>sqlNum(r.bench_nifty500_ret_pct),(r)=>sqlNum(r.bench_sector_ret_pct),(r)=>sqlNum(r.excess_nifty50_pct),(r)=>sqlNum(r.excess_nifty500_pct),(r)=>sqlNum(r.excess_sector_pct),(r)=>sqlInt(r.matured_sessions),(r)=>sqlInt(r.missing_sessions),(r)=>sqlInt(r.corp_action_adjusted),(r)=>sqlStr(r.status),(r)=>sqlInt(r.computed_at)],
    seedFwds
  );

  const excSql = mkInsert('research_excursions',
    ['snapshot_id','horizon_sessions','ref_convention','mfe_pct','mae_pct','max_high_adj','min_low_adj','mfe_date','mae_date','sessions_to_mfe','sessions_to_mae','recovered_above_ref','sessions_to_recover','return_capture_ratio','adverse_to_favorable_ratio','path_resolution','intraday_sequence_unknown','status','computed_at'],
    [(r)=>sqlStr(r.snapshot_id),(r)=>sqlInt(r.horizon_sessions),(r)=>sqlStr(r.ref_convention),(r)=>sqlNum(r.mfe_pct),(r)=>sqlNum(r.mae_pct),(r)=>sqlNum(r.max_high_adj),(r)=>sqlNum(r.min_low_adj),(r)=>sqlStr(r.mfe_date),(r)=>sqlStr(r.mae_date),(r)=>sqlInt(r.sessions_to_mfe),(r)=>sqlInt(r.sessions_to_mae),(r)=>sqlInt(r.recovered_above_ref),(r)=>sqlInt(r.sessions_to_recover),(r)=>sqlNum(r.return_capture_ratio),(r)=>sqlNum(r.adverse_to_favorable_ratio),(r)=>sqlStr(r.path_resolution),(r)=>sqlInt(r.intraday_sequence_unknown),(r)=>sqlStr(r.status),(r)=>sqlInt(r.computed_at)],
    seedExcs
  );

  for (const f of fs.readdirSync(OUT_DIR)) fs.unlinkSync(path.join(OUT_DIR, f));
  const files = [
    ...writeChunks('01_meta_bench', metaSql, 42000),
    ...writeChunks('02_snaps', snapSql, 42000),
    ...writeChunks('03_fwds', fwdSql, 42000),
    ...writeChunks('04_excs', excSql, 42000),
  ];

  console.log(`Prepared ${files.length} SQL batch files in .wrangler/mcp_sql for ${seedSnapshots.length} seed snapshots (${seedFwds.length} fwd rows, ${seedExcs.length} exc rows):`);
  for (const f of files) {
    console.log(' ', path.basename(f), (fs.statSync(f).size / 1024).toFixed(1) + ' KB');
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
