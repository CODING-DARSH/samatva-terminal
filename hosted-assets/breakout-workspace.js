/**
 * Breakout & Pullback — Fixed & Enhanced S2P E1_TrendRS | R25 | L10 workspace.
 * Fixes:
 *   1. Eliminates Plan & Chart infinite recursion bug (showTab vs openPlan cleanly separated).
 *   2. Dedicated hollow-candle S2P chart (s2p-chart.mjs) with EMA20, Pivot, 10D Low, Stop, 3xATR overlays.
 *   3. Full ~2,357 NSE official equities + all 17 universes from breakout-engine (with live streaming bar scanner & Stop).
 *   4. Smooth horizontal table scroll (sticky Stock column, ‹ / › buttons, drag-to-scroll, pagination).
 *   5. Inline Runner Tracker Promote 75/25 & Close panels (no browser prompt()).
 *   6. Capital + Max Risk % sizing helper inside Plan & Chart.
 */
import * as U from '/ui.js';
import * as D from '/data.js';
import { scoreChecks, renderScoreMeter } from './score-meter.js';
import {
  fin,
  evaluateS2P,
  computeS2PSplit,
  evaluateTrackedPosition,
  positionPnl,
  loadTrackerPositions,
  saveTrackerPositions,
} from './s2p-engine.mjs';
import { mountS2PChart } from './s2p-chart.mjs';
import {
  loadFullMarketSnapshot,
  loadUniverseCatalog,
  wireTableScroll,
  renderScrollControls,
} from './s2p-table.js';

const e = U.esc;
const fmtPx = (x, d = 2) => (fin(x) ? '₹' + x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtNum = (x, d = 2) => (fin(x) ? x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtSigned = (x, sfx = '', d = 2) => (fin(x) ? `${x > 0 ? '+' : ''}${x.toFixed(d)}${sfx}` : '—');
const todayIso = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const PAGE_SIZE = 50;

const FALLBACK_UNIVERSES = {
  watchlist: { label: 'My Saved Watchlist', symbols: null },
  nifty_leaders: { label: 'Nifty 50 Core Leaders (16)', symbols: ['RELIANCE', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'INFY', 'TCS', 'BHARTIARTL', 'LT', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'TITAN', 'SUNPHARMA', 'M&M', 'NTPC', 'KOTAKBANK'] },
  momentum_leaders: { label: 'Momentum Leaders (14)', symbols: ['HAL', 'BEL', 'TRENT', 'DIXON', 'PERSISTENT', 'COFORGE', 'INDIGO', 'TVSMOTOR', 'CUMMINSIND', 'POLYCAB', 'MCX', 'CDSL', 'PFC', 'RECLTD'] },
  custom: { label: 'Custom / Paste Symbols', symbols: [] },
};

function parseSymbols(raw, limit = 2500) {
  return [...new Set(
    String(raw || '').toUpperCase().split(/[\s,;]+/).filter((s) => /^[A-Z0-9&.\-:]{1,28}$/.test(s))
  )].slice(0, limit);
}

export async function breakoutLab(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const urlSym = (params.get('symbol') || '').toUpperCase();
  const reqView = params.get('view');
  let activeTab = reqView === 'tracker' ? 'tracker'
    : (reqView === 'plan' || (urlSym && params.get('check') === '1')) ? 'plan'
      : 'setups';
  let currentSymbol = urlSym || D.symbolValue() || 'RELIANCE';

  let universeData = null;
  let marketSnap = null;
  let scanMode = 'snapshot'; // 'snapshot' (~2,357 instant) | 's2p' (deep completed bars)
  let s2pScanRows = [];
  let scanning = false;
  let scanAbort = false;
  let quickFilter = 'all';
  let sortState = { key: 'turnoverCr', dir: -1 };
  let page = 1;
  let cachedBench = null;
  let activeAnalysis = null;
  let chartDispose = null;
  let planReqSeq = 0;
  let trackerCache = new Map();
  let inlineAction = null; // { id, mode: 'promote' | 'close' }

  ctx.cleanup(() => {
    scanAbort = true;
    planReqSeq++;
    chartDispose?.();
    chartDispose = null;
  });

  ctx.root.innerHTML = U.head(
    'Breakout & pullback',
    'Use this tab to BUILD your position — spot breakout or dip entries, calculate exact share quantity, set stop-loss & trailing exits, and track open trades.',
    `<div class="actions"><a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(currentSymbol)}" data-bo-conv-link>Compounder Odds ↗</a><a class="button" href="#technicals?symbol=${encodeURIComponent(currentSymbol)}" data-bo-chart-link>Full Studio Chart ↗</a></div>`,
    'Plan & Size Positions'
  ) + `
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Breakout & Pullback views">
        <button type="button" role="tab" data-bo-tab="setups" aria-selected="${activeTab === 'setups'}">Setups (~2,350)</button>
        <button type="button" role="tab" data-bo-tab="plan" aria-selected="${activeTab === 'plan'}">Plan &amp; Chart</button>
        <button type="button" role="tab" data-bo-tab="tracker" aria-selected="${activeTab === 'tracker'}">Runner Tracker</button>
      </div>
      <form class="s2p-search" data-bo-focus-form>
        <input type="search" name="symbol" value="${e(currentSymbol)}" placeholder="Focus NSE symbol…" aria-label="Analyze symbol" maxlength="30" required>
        <button type="submit" class="primary">Plan</button>
      </form>
    </div>

    <div data-bo-panel="setups" ${activeTab === 'setups' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-form-grid">
          <label>Universe
            <select data-bo-universe>
              <option value="nse_all" selected>ALL NSE Official Equities (~2,357)</option>
              <option value="nifty_leaders">Nifty 50 Core Leaders (16)</option>
              <option value="momentum_leaders">Momentum Leaders (14)</option>
              <option value="watchlist">My Saved Watchlist</option>
              <option value="custom">Custom / Paste Symbols</option>
            </select>
          </label>
          <label>Filter Symbol / Sector
            <input type="search" data-bo-q placeholder="e.g. HAL, Auto, Bank…">
          </label>
          <label>Min Turnover
            <select data-bo-turn>
              <option value="0">All</option>
              <option value="2">₹2 Cr+</option>
              <option value="10" selected>₹10 Cr+</option>
              <option value="50">₹50 Cr+</option>
            </select>
          </label>
          <label>Market Cap
            <select data-bo-cap>
              <option value="all">All Caps</option>
              <option value="large">Large (1–100)</option>
              <option value="mid">Mid (101–250)</option>
              <option value="small">Small (251+)</option>
            </select>
          </label>
          <label>52W High
            <select data-bo-hi52>
              <option value="all">Any</option>
              <option value="-10">Within 10%</option>
              <option value="-20">Within 20%</option>
            </select>
          </label>
        </div>

        <div class="s2p-paste" data-bo-custom-wrap hidden style="margin-top:8px">
          <textarea data-bo-custom placeholder="Paste up to 2,500 NSE symbols (comma, space, or newline separated)…"></textarea>
        </div>

        <div class="actions" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap">
          <div class="actions" style="flex-wrap:wrap">
            <button type="button" class="primary" data-bo-scan>Run S2P Bar Scan</button>
            <button type="button" data-bo-stop hidden>Stop Scan</button>
            <button type="button" data-bo-show-snap>Instant NSE View</button>
            <button type="button" data-bo-export>Export CSV</button>
          </div>
          <span class="s2p-meta" data-bo-scan-status>Loading full NSE universe…</span>
        </div>
        <div class="s2p-progress" data-bo-prog hidden><i style="width:0%"></i></div>

        <div class="s2p-chips" style="margin-top:10px" role="group" aria-label="Quick filters" data-bo-chips></div>
      </div>
      <div data-bo-scan-out></div>
    </div>

    <div data-bo-panel="plan" ${activeTab === 'plan' ? '' : 'hidden'}>
      <div data-bo-plan-out></div>
    </div>

    <div data-bo-panel="tracker" ${activeTab === 'tracker' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>S2P Runner Tracker (Paper &amp; Manual Positions)</h2>
          <div class="actions">
            <button type="button" data-tr-refresh>Refresh Prices</button>
            <button type="button" data-tr-export>Export JSON</button>
            <label class="button" style="cursor:pointer;margin:0">Import JSON<input type="file" accept="application/json" data-tr-import hidden></label>
          </div>
        </div>
        <p class="small muted" style="margin:0 0 10px">Synced across PC &amp; phone via Samatva cloud sync (<code>samatva:s2p-tracker:v1</code>). Track post-<strong>2026-12-17</strong> paper trades. Each position counts <strong>once</strong> after combining 75% and 25% legs. Zero real orders are placed.</p>
        <form class="s2p-form-grid" data-tr-add>
          <label>Symbol<input name="symbol" placeholder="e.g. HAL" required maxlength="25"></label>
          <label>Entry Date<input name="entryDate" type="date" value="${todayIso()}" required></label>
          <label>Entry ₹<input name="entryPrice" type="number" step="0.01" min="0.01" placeholder="100.00" required></label>
          <label>Shares<input name="shares" type="number" step="1" min="1" placeholder="100" required></label>
          <label>Hard Stop ₹<input name="stopLoss" type="number" step="0.01" min="0.01" placeholder="93.00" required></label>
          <label>Runner Trail
            <select name="trailMode">
              <option value="L10" selected>L10 · 10-Day Low</option>
              <option value="ATR3">ATR3 · 3×ATR14</option>
            </select>
          </label>
          <button type="submit" class="primary" style="height:36px">+ Add Position</button>
        </form>
      </div>
      <div class="s2p-kpis" data-tr-kpis></div>
      <div data-tr-inline></div>
      <div data-tr-list></div>
    </div>
  </section>`;

  const focusForm = ctx.root.querySelector('[data-bo-focus-form]');
  const uniSel = ctx.root.querySelector('[data-bo-universe]');
  const qBox = ctx.root.querySelector('[data-bo-q]');
  const turnSel = ctx.root.querySelector('[data-bo-turn]');
  const capSel = ctx.root.querySelector('[data-bo-cap]');
  const hi52Sel = ctx.root.querySelector('[data-bo-hi52]');
  const customWrap = ctx.root.querySelector('[data-bo-custom-wrap]');
  const customBox = ctx.root.querySelector('[data-bo-custom]');
  const scanBtn = ctx.root.querySelector('[data-bo-scan]');
  const stopBtn = ctx.root.querySelector('[data-bo-stop]');
  const showSnapBtn = ctx.root.querySelector('[data-bo-show-snap]');
  const exportBtn = ctx.root.querySelector('[data-bo-export]');
  const scanStatus = ctx.root.querySelector('[data-bo-scan-status]');
  const progWrap = ctx.root.querySelector('[data-bo-prog]');
  const progBar = progWrap.querySelector('i');
  const chipsHost = ctx.root.querySelector('[data-bo-chips]');
  const scanOut = ctx.root.querySelector('[data-bo-scan-out]');
  const planOut = ctx.root.querySelector('[data-bo-plan-out]');
  const trKpis = ctx.root.querySelector('[data-tr-kpis]');
  const trInline = ctx.root.querySelector('[data-tr-inline]');
  const trList = ctx.root.querySelector('[data-tr-list]');
  const trAddForm = ctx.root.querySelector('[data-tr-add]');

  function syncLinks(sym) {
    const c = ctx.root.querySelector('[data-bo-conv-link]');
    const ch = ctx.root.querySelector('[data-bo-chart-link]');
    if (c) c.href = `#compounders?view=dossier&symbol=${encodeURIComponent(sym)}`;
    if (ch) ch.href = `#technicals?symbol=${encodeURIComponent(sym)}`;
  }

  // Strictly DOM-only tab switch — NEVER recurses into openPlan!
  function showTab(next) {
    activeTab = next;
    ctx.root.querySelectorAll('[data-bo-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.boTab === next)));
    ctx.root.querySelectorAll('[data-bo-panel]').forEach((p) => { p.hidden = p.dataset.boPanel !== next; });
  }

  function handleTabClick(next) {
    showTab(next);
    if (next === 'plan' && (!activeAnalysis || activeAnalysis.symbol !== currentSymbol)) {
      void openPlan(currentSymbol);
    } else if (next === 'tracker') {
      void renderTracker();
    } else if (next === 'setups') {
      wireTableScroll(scanOut);
    }
  }

  function renderChips() {
    const items = scanMode === 's2p'
      ? [['all', 'All Scanned'], ['e1', 'E1 Pass'], ['BREAKOUT_20D', '20D Breakout'], ['PULLBACK_RECLAIM', 'Pullback Reclaim'], ['L10_BREAK', '10D Trail Break'], ['EXTENDED', 'Extended']]
      : [['all', 'All'], ['fo', 'F&O Only'], ['accum', 'Accum ≥2D'], ['near10', 'Near 52W (10%)'], ['long_buildup', 'Long Buildup'], ['event', 'Event Risk']];
    chipsHost.innerHTML = items.map(([k, lbl]) => `<button type="button" data-bo-chip="${k}" aria-pressed="${quickFilter === k}">${lbl}</button>`).join('');
    chipsHost.querySelectorAll('[data-bo-chip]').forEach((b) => {
      b.onclick = () => {
        quickFilter = b.dataset.boChip;
        page = 1;
        renderChips();
        renderActiveTable();
      };
    });
  }

  function symbolsForUniverse(key) {
    if (key === 'watchlist') return D.workspace?.watchlist || ['RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ITC'];
    if (key === 'custom') return parseSymbols(customBox.value, 2500);
    if (universeData?.baskets?.[key]) return universeData.baskets[key];
    if (FALLBACK_UNIVERSES[key]?.symbols) return FALLBACK_UNIVERSES[key].symbols;
    return (marketSnap?.rows || []).map((r) => r.symbol);
  }

  async function hydrateCatalogAndSnapshot() {
    const [uRes, mRes] = await Promise.allSettled([loadUniverseCatalog(), loadFullMarketSnapshot()]);
    if (!ctx.valid()) return;
    if (uRes.status === 'fulfilled' && uRes.value?.catalog) {
      universeData = uRes.value;
      const curVal = uniSel.value || 'nse_all';
      const groups = {};
      for (const item of universeData.catalog) {
        (groups[item.category] ||= []).push(item);
      }
      let html = '';
      for (const [cat, list] of Object.entries(groups)) {
        html += `<optgroup label="${e(cat)}">` + list.map((it) => `<option value="${e(it.id)}">${e(it.label)}</option>`).join('') + `</optgroup>`;
      }
      html += `<optgroup label="Custom"><option value="watchlist">My Saved Watchlist</option><option value="custom">Custom / Paste Any Symbols</option></optgroup>`;
      uniSel.innerHTML = html;
      uniSel.value = [...uniSel.options].some((o) => o.value === curVal) ? curVal : 'nse_all';
      const setupsTab = ctx.root.querySelector('[data-bo-tab="setups"]');
      if (setupsTab && universeData.totalNseCount) setupsTab.textContent = `Setups (${universeData.totalNseCount.toLocaleString('en-IN')})`;
    }
    if (mRes.status === 'fulfilled' && mRes.value?.rows?.length) {
      marketSnap = mRes.value;
      scanStatus.textContent = `${marketSnap.rows.length.toLocaleString('en-IN')} NSE stocks loaded (${marketSnap.date || 'latest'}) · Pick any universe or click Run S2P Bar Scan`;
      if (scanMode === 'snapshot') renderActiveTable();
    } else if (scanMode === 'snapshot') {
      scanStatus.textContent = 'NSE snapshot unavailable — pick a basket and click Run S2P Bar Scan.';
      renderActiveTable();
    }
  }

  async function ensureBenchmark() {
    if (Array.isArray(cachedBench) && cachedBench.length >= 70) return cachedBench;
    try {
      const b500 = await D.api('history?symbol=NIFTY500&range=1y');
      if (Array.isArray(b500?.bars) && b500.bars.length >= 70) { cachedBench = b500.bars; return cachedBench; }
    } catch {}
    try {
      const b50 = await D.api('history?symbol=NIFTY&range=1y');
      if (Array.isArray(b50?.bars) && b50.bars.length >= 70) { cachedBench = b50.bars; return cachedBench; }
    } catch {}
    return [];
  }

  function filteredSnapshotRows() {
    const rows = marketSnap?.rows || [];
    const uniKey = uniSel.value;
    const allowedSet = (uniKey !== 'nse_all') ? new Set(symbolsForUniverse(uniKey)) : null;
    const q = (qBox.value || '').trim().toUpperCase();
    const minTurn = Number(turnSel.value || 0);
    const cap = capSel.value;
    const hi52 = hi52Sel.value;

    const out = rows.filter((r) => {
      if (allowedSet && !allowedSet.has(r.symbol)) return false;
      if (q && !(r.symbol.includes(q) || String(r.sector || '').toUpperCase().includes(q))) return false;
      if ((r.turnoverCr || 0) < minTurn) return false;
      if (cap !== 'all' && r.cap !== cap) return false;
      if (hi52 !== 'all' && (!fin(r.from52wHighPct) || r.from52wHighPct < Number(hi52))) return false;
      if (quickFilter === 'fo' && !r.futuresRegime) return false;
      if (quickFilter === 'accum' && (r.accumulationStreak || 0) < 2) return false;
      if (quickFilter === 'near10' && (!fin(r.from52wHighPct) || r.from52wHighPct < -10)) return false;
      if (quickFilter === 'long_buildup' && r.futuresRegime !== 'Long buildup') return false;
      if (quickFilter === 'event' && !r.upcomingEvent) return false;
      return true;
    });

    const { key, dir } = sortState;
    out.sort((a, b) => {
      const va = a[key], vb = b[key];
      if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * dir;
      return ((fin(va) ? va : -1e12) - (fin(vb) ? vb : -1e12)) * dir;
    });
    return out;
  }

  function filteredS2PRows() {
    const q = (qBox.value || '').trim().toUpperCase();
    let out = s2pScanRows.filter((r) => {
      if (q && !r.symbol.includes(q)) return false;
      if (quickFilter === 'e1') return r.e1Pass === true;
      if (quickFilter !== 'all') return r.setup === quickFilter;
      return true;
    });
    const rankMap = { BREAKOUT_20D: 0, PULLBACK_RECLAIM: 1, E1_READY: 2, CONSOLIDATING: 3, EXTENDED: 4, BELOW_EMA20: 5, L10_BREAK: 6, DATA_NA: 7 };
    const { key, dir } = sortState;
    out.sort((a, b) => {
      if (key === 'symbol') return a.symbol.localeCompare(b.symbol) * dir;
      if (key === 'rs63') return ((a.metrics?.rs63 ?? -999) - (b.metrics?.rs63 ?? -999)) * dir;
      if (key === 'rvol20') return ((a.metrics?.rvol20 ?? -1) - (b.metrics?.rvol20 ?? -1)) * dir;
      if (key === 'extAtr') return (Math.abs(a.metrics?.extAtr ?? 99) - Math.abs(b.metrics?.extAtr ?? 99)) * dir;
      return ((rankMap[a.setup] ?? 9) - (rankMap[b.setup] ?? 9)) * dir || ((b.metrics?.rs63 ?? -999) - (a.metrics?.rs63 ?? -999));
    });
    return out;
  }

  function renderActiveTable() {
    if (scanMode === 'snapshot') {
      if (!marketSnap?.rows?.length) {
        scanOut.innerHTML = U.loading('Loading all ~2,357 NSE equities…');
        return;
      }
      const rows = filteredSnapshotRows();
      const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      page = Math.max(1, Math.min(totalPages, page));
      const slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      if (!slice.length) { scanOut.innerHTML = U.empty('No NSE stocks match your filters.'); return; }

      const th = (lbl, k, num = false) => `<th data-bsort="${k}" class="${num ? 'num' : ''}">${lbl}<span class="s2p-sort-ind">${sortState.key === k ? (sortState.dir > 0 ? '▲' : '▼') : ''}</span></th>`;
      const body = slice.map((r) => {
        const chgCls = fin(r.change) ? (r.change > 0 ? 'positive' : r.change < 0 ? 'negative' : '') : '';
        return `<tr data-pick="${e(r.symbol)}">
          <td><strong>${e(r.symbol)}</strong></td>
          <td>${e(r.sector || '—')}</td>
          <td class="num">${fin(r.capRank) ? '#' + r.capRank : '—'}</td>
          <td class="num">${fmtPx(r.close)}</td>
          <td class="num ${chgCls}">${fmtSigned(r.change, '%')}</td>
          <td class="num">₹${fmtNum(r.turnoverCr, 1)}</td>
          <td class="num">${fin(r.from52wHighPct) ? fmtSigned(r.from52wHighPct, '%', 1) : '—'}</td>
          <td class="num">${fin(r.relativeTurnover) ? r.relativeTurnover.toFixed(2) + '×' : '—'}</td>
          <td class="num">${fin(r.deliveryPct) ? r.deliveryPct.toFixed(1) + '%' : '—'}</td>
          <td class="num">${r.accumulationStreak ? r.accumulationStreak + 'D' : '—'}</td>
          <td>${e(r.futuresRegime || '—')}</td>
          <td><button type="button">Plan &amp; Chart</button></td>
        </tr>`;
      }).join('');

      scanOut.innerHTML = `<div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Instant NSE Market Directory (${rows.length.toLocaleString('en-IN')} matched · Page ${page}/${totalPages})</h3>
          <span class="s2p-meta">Click any row for S2P Plan &amp; Chart, or click "Run S2P Bar Scan" for full EMA20/RS63/L10 rules</span>
        </div>
        <div class="s2p-scroll-shell">
          ${renderScrollControls('Swipe / drag sideways · Click header to sort')}
          <div class="table-wrap keep-key s2p-table-wrap"><table>
            <thead><tr>
              ${th('Stock', 'symbol')}
              ${th('Sector', 'sector')}
              ${th('Rank', 'capRank', true)}
              ${th('Close', 'close', true)}
              ${th('1D %', 'change', true)}
              ${th('Turnover Cr', 'turnoverCr', true)}
              ${th('vs 52W Hi', 'from52wHighPct', true)}
              ${th('Rel Turn', 'relativeTurnover', true)}
              ${th('Deliv %', 'deliveryPct', true)}
              <th class="num">Accum</th>
              ${th('Futures OI', 'futuresRegime')}
              <th>Action</th>
            </tr></thead>
            <tbody>${body}</tbody>
          </table></div>
        </div>
        <div class="s2p-pager">
          <span>Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, rows.length)} of ${rows.length.toLocaleString('en-IN')}</span>
          <div class="actions">
            <button type="button" data-bp="-1" ${page <= 1 ? 'disabled' : ''}>‹ Prev</button>
            <button type="button" data-bp="1" ${page >= totalPages ? 'disabled' : ''}>Next ›</button>
          </div>
        </div>
      </div>`;
    } else {
      const rows = filteredS2PRows();
      const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      page = Math.max(1, Math.min(totalPages, page));
      const slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      if (!slice.length) { scanOut.innerHTML = U.empty('No scanned S2P rows match your filter yet.'); return; }

      const th = (lbl, k, num = false) => `<th data-bsort="${k}" class="${num ? 'num' : ''}">${lbl}<span class="s2p-sort-ind">${sortState.key === k ? (sortState.dir > 0 ? '▲' : '▼') : ''}</span></th>`;
      const body = slice.map((r) => {
        const lv = r.levels || {}, m = r.metrics || {};
        const e1 = r.e1Pass === true ? '<span class="pill good">PASS</span>' : r.e1Pass === false ? '<span class="pill bad">FAIL</span>' : '<span class="pill">N/A</span>';
        const chgCls = fin(m.dayChgPct) ? (m.dayChgPct > 0 ? 'positive' : m.dayChgPct < 0 ? 'negative' : '') : '';
        return `<tr data-pick="${e(r.symbol)}">
          <td><strong>${e(r.symbol)}</strong></td>
          <td><span class="pill ${e(r.statusTone || '')}">${e(r.setupLabel)}</span></td>
          <td>${e1}</td>
          <td class="num">${fmtPx(lv.close)}</td>
          <td class="num ${chgCls}">${fmtSigned(m.dayChgPct, '%')}</td>
          <td class="num ${fin(m.rs63) ? (m.rs63 > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(m.rs63, ' pp', 1)}</td>
          <td class="num">${fin(m.rvol20) ? m.rvol20.toFixed(2) + '×' : '—'}</td>
          <td class="num">${fin(m.extAtr) ? m.extAtr.toFixed(1) + '×' : '—'}</td>
          <td class="num">${fmtPx(lv.pivot20)}</td>
          <td class="num negative">${fmtPx(lv.hardStop)}</td>
          <td class="num positive">${fmtPx(lv.l10Trail)}</td>
          <td class="num">${fmtPx(lv.atr3Trail)}</td>
          <td><button type="button">Plan</button></td>
        </tr>`;
      }).join('');

      scanOut.innerHTML = `<div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Deep S2P Bar Scan (${rows.length} matched / ${s2pScanRows.length} scanned · Page ${page}/${totalPages})</h3>
          <span class="s2p-meta">Click any row for hollow-candle chart &amp; 75/25 plan</span>
        </div>
        <div class="s2p-scroll-shell">
          ${renderScrollControls('Swipe / drag sideways · Click header to sort')}
          <div class="table-wrap keep-key s2p-table-wrap"><table>
            <thead><tr>
              ${th('Stock', 'symbol')}
              ${th('Setup', 'rank')}
              <th>E1 Gate</th>
              <th class="num">Close</th><th class="num">Day %</th>
              ${th('RS63', 'rs63', true)}
              ${th('RVOL20', 'rvol20', true)}
              ${th('Ext/ATR', 'extAtr', true)}
              <th class="num">Pivot</th><th class="num">Hard Stop</th><th class="num">10D Trail</th><th class="num">3×ATR</th><th>Open</th>
            </tr></thead>
            <tbody>${body}</tbody>
          </table></div>
        </div>
        <div class="s2p-pager">
          <span>Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, rows.length)} of ${rows.length}</span>
          <div class="actions">
            <button type="button" data-bp="-1" ${page <= 1 ? 'disabled' : ''}>‹ Prev</button>
            <button type="button" data-bp="1" ${page >= totalPages ? 'disabled' : ''}>Next ›</button>
          </div>
        </div>
      </div>`;
    }

    wireTableScroll(scanOut);
    scanOut.querySelectorAll('[data-bsort]').forEach((h) => {
      h.onclick = () => {
        const k = h.dataset.bsort;
        sortState = sortState.key === k ? { key: k, dir: -sortState.dir } : { key: k, dir: (k === 'symbol' || k === 'sector' || k === 'capRank' || k === 'rank' || k === 'extAtr') ? 1 : -1 };
        renderActiveTable();
      };
    });
    scanOut.querySelectorAll('[data-bp]').forEach((b) => {
      b.onclick = () => { page += Number(b.dataset.bp); renderActiveTable(); };
    });
    scanOut.querySelectorAll('[data-pick]').forEach((tr) => {
      tr.onclick = () => void openPlan(tr.dataset.pick);
    });
  }

  async function runDeepS2PScan() {
    if (scanning) return;
    const key = uniSel.value;
    // Respect active turnover/cap/search filters when scanning large universes!
    let syms = symbolsForUniverse(key);
    if (key === 'nse_all' && marketSnap?.rows?.length) {
      const f = filteredSnapshotRows().map((r) => r.symbol);
      if (f.length) syms = f;
    }
    if (!syms.length) { U.toast('No symbols in the selected universe / filters.'); return; }

    scanning = true;
    scanAbort = false;
    scanMode = 's2p';
    quickFilter = 'all';
    sortState = { key: 'rank', dir: 1 };
    page = 1;
    s2pScanRows = [];
    renderChips();
    scanBtn.disabled = true;
    stopBtn.hidden = false;
    progWrap.hidden = false;
    progBar.style.width = '0%';
    scanStatus.textContent = `Loading benchmark & scanning ${syms.length} symbols…`;

    const bench = await ensureBenchmark();
    let done = 0;
    const batchSize = 6;
    for (let i = 0; i < syms.length; i += batchSize) {
      if (scanAbort || !ctx.valid()) break;
      const chunk = syms.slice(i, i + batchSize);
      const resList = await Promise.all(chunk.map(async (sym) => {
        try {
          const h = await D.api('history?' + new URLSearchParams({ symbol: sym, range: '1y' }));
          return evaluateS2P({ symbol: sym, dailyBars: h?.bars || [], benchBars: bench });
        } catch {
          return evaluateS2P({ symbol: sym, dailyBars: [], benchBars: bench });
        }
      }));
      if (scanAbort || !ctx.valid()) break;
      s2pScanRows.push(...resList);
      done += chunk.length;
      const pct = Math.round((done / syms.length) * 100);
      progBar.style.width = pct + '%';
      const passN = s2pScanRows.filter((r) => r.e1Pass === true).length;
      const boN = s2pScanRows.filter((r) => r.setup === 'BREAKOUT_20D').length;
      const pbN = s2pScanRows.filter((r) => r.setup === 'PULLBACK_RECLAIM').length;
      scanStatus.textContent = `${done}/${syms.length} (${pct}%) · ${passN} E1 pass · ${boN} breakouts · ${pbN} pullbacks`;
      if (done === chunk.length || done % 24 === 0 || done === syms.length) renderActiveTable();
    }

    scanning = false;
    scanBtn.disabled = false;
    stopBtn.hidden = true;
    if (scanAbort) scanStatus.textContent += ' · Stopped by user';
    renderActiveTable();
  }

  async function openPlan(raw) {
    const sym = parseSymbols(raw, 1)[0];
    if (!sym) return;
    currentSymbol = sym;
    focusForm.elements.symbol.value = sym;
    syncLinks(sym);
    showTab('plan'); // DOM only — zero recursion!
    const id = ++planReqSeq;
    chartDispose?.();
    chartDispose = null;
    planOut.innerHTML = U.loading(`Loading daily chart & S2P 75/25 plan for ${sym}…`);

    const [histRes, bench] = await Promise.all([
      D.api('history?' + new URLSearchParams({ symbol: sym, range: '1y' })).catch((err) => ({ error: err?.message || 'Failed to load history' })),
      ensureBenchmark(),
    ]);
    if (!ctx.valid() || id !== planReqSeq) return;
    if (histRes?.error || !Array.isArray(histRes?.bars) || histRes.bars.length < 2) {
      planOut.innerHTML = U.error(histRes?.error || `No daily history available for ${sym}.`);
      return;
    }

    const res = evaluateS2P({ symbol: sym, dailyBars: histRes.bars, benchBars: bench });
    activeAnalysis = res;
    const lv = res.levels;
    if (!lv) { planOut.innerHTML = U.empty(res.headline); return; }

    const defaultCap = 100000;
    const defaultRiskPct = 1.5;
    const riskPerSh = Math.max(0.01, lv.close - lv.hardStop);
    const defaultShares = Math.max(2, Math.min(Math.floor(defaultCap / lv.close), Math.floor((defaultCap * defaultRiskPct / 100) / riskPerSh)));
    const defaultExit = Number((lv.close * 1.12).toFixed(2));
    const toneClass = res.statusTone === 'good' ? 'tone-good' : res.statusTone === 'bad' ? 'tone-bad' : 'tone-warn';

    const boScore = scoreChecks([
      ...(res.e1Checks || []).map((g) => ({ label: g.label, status: g.status === 'PASS' ? 'pass' : g.status === 'FAIL' ? 'fail' : 'na' })),
      { label: 'Setup Stage', status: res.statusTone === 'good' ? 'pass' : res.statusTone === 'bad' ? 'fail' : 'warn' },
      { label: 'Hard-Stop Risk', status: fin(lv.stopRiskPct) ? (lv.stopRiskPct <= 8 ? 'pass' : lv.stopRiskPct <= 13 ? 'warn' : 'fail') : 'na' },
    ], { requireAll: true });
    planOut.innerHTML = `
      ${renderScoreMeter(boScore, `${res.symbol} · Setup Benchmark`, 'Evaluates all trend/RS gates, setup stage & hard-stop risk before scoring · NOT a win-rate forecast.')}
      <div class="s2p-verdict ${toneClass}">
        <div>
          <div class="s2p-verdict-title">
            <h2>${e(res.symbol)}</h2>
            <span class="s2p-verdict-px">${fmtPx(lv.close)}</span>
            <span class="pill ${e(res.statusTone || '')}">${e(res.statusLabel)}</span>
            <span class="pill">${e(res.setupLabel)}</span>
          </div>
          <p>${e(res.headline)}</p>
          <div class="s2p-meta" style="margin-top:4px">Completed close ${e(res.asOf)} · E1_TrendRS: ${res.e1Pass === true ? '<strong class="positive">PASS (3/3)</strong>' : res.e1Pass === false ? '<strong class="negative">FAIL</strong>' : 'PARTIAL DATA'} · RS63 ${fmtSigned(res.metrics?.rs63, ' pp', 1)} · RVOL20 ${fin(res.metrics?.rvol20) ? res.metrics.rvol20.toFixed(2) + '×' : '—'}</div>
        </div>
        <div class="actions">
          <a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(res.symbol)}">Compounder Odds ↗</a>
          <a class="button" href="#technicals?symbol=${encodeURIComponent(res.symbol)}">Full Studio Chart ↗</a>
        </div>
      </div>

      <div class="s2p-grid-2" style="margin-top:12px">
        <div class="s2p-panel">
          <div class="s2p-panel-head"><h3>Hollow-Candle S2P Chart</h3><span class="s2p-meta">Purple: EMA20 · Blue: Pivot · Green: L10 · Red: Stop</span></div>
          <div data-bo-chart></div>
          <div class="s2p-level-strip">
            <span class="s2p-level-pill">Pivot 20D: <strong>${fmtPx(lv.pivot20)}</strong></span>
            <span class="s2p-level-pill">EMA 20: <strong>${fmtPx(lv.ema20)}</strong></span>
            <span class="s2p-level-pill">Hard Stop: <strong class="negative">${fmtPx(lv.hardStop)}</strong></span>
            <span class="s2p-level-pill">10D Low (L10): <strong class="positive">${fmtPx(lv.l10Trail)}</strong></span>
            <span class="s2p-level-pill">3×ATR14: <strong>${fmtPx(lv.atr3Trail)}</strong></span>
          </div>
        </div>

        <div class="s2p-panel">
          <div class="s2p-panel-head"><h3>75% / 25% S2P Plan &amp; Sizing</h3><span class="s2p-meta">Counts as 1 trade</span></div>
          <div class="s2p-form-grid" data-calc-form>
            <label>Capital ₹<input type="number" name="capital" step="5000" min="1000" value="${defaultCap}"></label>
            <label>Max Risk %<input type="number" name="riskPct" step="0.25" min="0.25" max="10" value="${defaultRiskPct}"></label>
            <label>Entry Price ₹<input type="number" name="entryPrice" step="0.01" min="0.01" value="${lv.close}"></label>
            <label>Hard Stop ₹<input type="number" name="stopLoss" step="0.01" min="0.01" value="${lv.hardStop}"></label>
            <label>Whole Shares<input type="number" name="shares" step="1" min="1" value="${defaultShares}"></label>
            <label>Ordinary Exit ₹<input type="number" name="exitPrice" step="0.01" min="0.01" value="${defaultExit}"></label>
            <label>Runner Trail
              <select name="trailMode">
                <option value="L10" selected>L10 · 10-Day Low (${fmtPx(lv.l10Trail)})</option>
                <option value="ATR3">ATR3 · 3×ATR14 (${fmtPx(lv.atr3Trail)})</option>
              </select>
            </label>
            <label>Cost (bp RT)<input type="number" name="bp" step="5" min="0" max="200" value="40"></label>
          </div>
          <div class="actions" style="margin-top:8px"><button type="button" data-calc-auto>Auto-Size Shares from Risk %</button></div>
          <div class="s2p-split-visual" style="margin-top:12px"><div class="s75"></div><div class="s25"></div></div>
          <div data-calc-out style="margin-top:8px"></div>
          <div class="actions" style="margin-top:12px">
            <button type="button" class="primary" data-plan-save>+ Save to Runner Tracker</button>
          </div>
        </div>
      </div>`;

    const chartHost = planOut.querySelector('[data-bo-chart]');
    chartDispose = mountS2PChart(chartHost, res.bars, { symbol: res.symbol, levels: lv, trailMode: 'L10' });

    const calcWrap = planOut.querySelector('[data-calc-form]');
    const calcOut = planOut.querySelector('[data-calc-out]');
    const trailSel = calcWrap.querySelector('[name="trailMode"]');

    function updateCalc() {
      const entryPrice = Number(calcWrap.querySelector('[name="entryPrice"]').value);
      const stopLoss = Number(calcWrap.querySelector('[name="stopLoss"]').value);
      const shares = Number(calcWrap.querySelector('[name="shares"]').value);
      const exitPrice = Number(calcWrap.querySelector('[name="exitPrice"]').value);
      const bp = Number(calcWrap.querySelector('[name="bp"]').value);
      const trailMode = trailSel.value;
      chartDispose?.setTrailMode?.(trailMode);
      const split = computeS2PSplit({ shares, entryPrice, stopLoss, exitPrice, e1Pass: res.e1Pass === true, roundTripBp: bp });
      if (!split.valid) { calcOut.innerHTML = '<p class="small muted">Enter valid positive prices and shares.</p>'; return; }
      const trailPx = trailMode === 'ATR3' ? lv.atr3Trail : lv.l10Trail;
      calcOut.innerHTML = `
        <div class="s2p-kpis">
          <div class="s2p-kpi"><small>Sell at Exit (75%)</small><strong>${split.sellShares} sh</strong><span>Cash ${fmtPx(split.cashReleased, 0)}</span></div>
          <div class="s2p-kpi"><small>Keep Runner (25%)</small><strong class="positive">${split.keepShares} sh</strong><span>${trailMode} ${fmtPx(trailPx)}</span></div>
          <div class="s2p-kpi"><small>Locked Leg P&amp;L</small><strong class="${split.lockedPnl >= 0 ? 'positive' : 'negative'}">${fmtPx(split.lockedPnl, 0)}</strong><span>After ${bp} bp RT</span></div>
          <div class="s2p-kpi"><small>Max Risk (100%)</small><strong class="negative">${fin(split.totalRiskRs) ? fmtPx(split.totalRiskRs, 0) : '—'}</strong><span>Runner cost ${fmtPx(split.capitalInRunner, 0)}</span></div>
        </div>
        <p class="small muted" style="margin:8px 0 0">${e(split.reason)}</p>`;
    }

    planOut.querySelector('[data-calc-auto]').onclick = () => {
      const cap = Math.max(1000, Number(calcWrap.querySelector('[name="capital"]').value) || 100000);
      const rPct = Math.max(0.1, Number(calcWrap.querySelector('[name="riskPct"]').value) || 1.5);
      const ep = Number(calcWrap.querySelector('[name="entryPrice"]').value) || lv.close;
      const sl = Number(calcWrap.querySelector('[name="stopLoss"]').value) || lv.hardStop;
      const rSh = Math.max(0.01, ep - sl);
      const sh = Math.max(1, Math.min(Math.floor(cap / ep), Math.floor((cap * rPct / 100) / rSh)));
      calcWrap.querySelector('[name="shares"]').value = String(sh);
      updateCalc();
    };
    calcWrap.querySelectorAll('input, select').forEach((inp) => { inp.oninput = updateCalc; inp.onchange = updateCalc; });
    updateCalc();

    planOut.querySelector('[data-plan-save]').onclick = () => {
      const list = loadTrackerPositions();
      const entryPrice = Number(calcWrap.querySelector('[name="entryPrice"]').value) || lv.close;
      const stopLoss = Number(calcWrap.querySelector('[name="stopLoss"]').value) || lv.hardStop;
      const shares = Math.max(1, Math.floor(Number(calcWrap.querySelector('[name="shares"]').value) || 1));
      const trailMode = trailSel.value || 'L10';
      list.unshift({
        id: 's2p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        symbol: res.symbol,
        entryDate: res.asOf || todayIso(),
        entryPrice, shares, stopLoss, trailMode,
        stage: 'OPEN', sell75Shares: 0, sell75Price: 0, sell75Date: '',
        runnerExitPrice: 0, runnerExitDate: '', peakClose: entryPrice, source: 'paper',
      });
      saveTrackerPositions(list);
      U.toast(`Saved ${res.symbol} (${shares} sh, ${trailMode}) to Runner Tracker.`);
      handleTabClick('tracker');
    };
  }

  function renderInlineTrackerPanel() {
    if (!inlineAction) { trInline.innerHTML = ''; return; }
    const item = loadTrackerPositions().find((x) => x.id === inlineAction.id);
    if (!item) { inlineAction = null; trInline.innerHTML = ''; return; }
    const an = trackerCache.get(item.symbol);
    const defPx = an?.levels?.close || item.entryPrice;
    const isPromote = inlineAction.mode === 'promote';
    const remSh = Math.max(0, item.shares - (item.sell75Shares || 0));
    const title = isPromote ? `Promote ${item.symbol} — Sell 75% / Keep 25% Runner` : `Close ${item.symbol} — Exit Remaining ${remSh} Shares`;
    trInline.innerHTML = `<div class="s2p-inline-box">
      <div class="s2p-panel-head" style="margin-bottom:8px"><h3>${e(title)}</h3><button type="button" data-il-cancel>Cancel</button></div>
      <form class="s2p-form-grid" data-il-form>
        <label>Execution Price ₹<input name="price" type="number" step="0.01" min="0.01" value="${defPx}" required></label>
        <label>Date<input name="date" type="date" value="${an?.asOf || todayIso()}" required></label>
        <button type="submit" class="primary" style="height:36px">${isPromote ? 'Confirm 75/25 Split' : 'Confirm Close'}</button>
      </form>
    </div>`;
    trInline.querySelector('[data-il-cancel]').onclick = () => { inlineAction = null; renderInlineTrackerPanel(); };
    trInline.querySelector('[data-il-form]').onsubmit = (ev) => {
      ev.preventDefault();
      const px = Number(ev.target.elements.price.value);
      const dt = ev.target.elements.date.value || todayIso();
      if (!fin(px) || px <= 0) { U.toast('Enter a valid price.'); return; }
      const items = loadTrackerPositions();
      const target = items.find((x) => x.id === item.id);
      if (!target) return;
      if (isPromote) {
        const split = computeS2PSplit({ shares: target.shares, entryPrice: target.entryPrice, stopLoss: target.stopLoss, exitPrice: px, e1Pass: true });
        if (split.keepShares < 1) { U.toast('Need at least 2 whole shares to split 75/25.'); return; }
        target.stage = 'RUNNER_25';
        target.sell75Shares = split.sellShares;
        target.sell75Price = px;
        target.sell75Date = dt;
        target.peakClose = Math.max(target.entryPrice, px, defPx);
        U.toast(`Sold ${split.sellShares} sh @ ${fmtPx(px)}. Holding ${split.keepShares} runner sh.`);
      } else {
        target.stage = 'CLOSED';
        target.runnerExitPrice = px;
        target.runnerExitDate = dt;
        U.toast(`Closed ${target.symbol} @ ${fmtPx(px)}.`);
      }
      saveTrackerPositions(items);
      inlineAction = null;
      void renderTracker();
    };
  }

  async function renderTracker(forceRefresh = false) {
    const list = loadTrackerPositions();
    renderInlineTrackerPanel();
    if (!list.length) {
      trKpis.innerHTML = '';
      trList.innerHTML = U.empty('No tracked positions yet. Add a paper trade above or save one from Plan & Chart.');
      return;
    }
    const openSyms = [...new Set(list.filter((p) => p.stage !== 'CLOSED').map((p) => p.symbol))];
    if (openSyms.length) {
      const bench = await ensureBenchmark();
      const missing = forceRefresh ? openSyms : openSyms.filter((s) => !trackerCache.has(s));
      if (missing.length) {
        trList.innerHTML = U.loading(`Refreshing ${missing.length} tracked symbol${missing.length > 1 ? 's' : ''}…`);
        for (let i = 0; i < missing.length; i += 4) {
          await Promise.all(missing.slice(i, i + 4).map(async (sym) => {
            try {
              const h = await D.api('history?' + new URLSearchParams({ symbol: sym, range: '1y' }));
              trackerCache.set(sym, evaluateS2P({ symbol: sym, dailyBars: h?.bars || [], benchBars: bench }));
            } catch { trackerCache.set(sym, null); }
          }));
        }
      }
    }
    if (!ctx.valid()) return;

    let openFull = 0, runners = 0, closed = 0, wins = 0, realizedRs = 0, unrealRs = 0;
    const body = list.map((pos) => {
      const an = trackerCache.get(pos.symbol) || null;
      const ev = pos.stage === 'CLOSED' ? { label: 'Closed', tone: '', detail: pos.runnerExitDate || '' } : evaluateTrackedPosition(pos, an, pos.trailMode);
      const pn = positionPnl(pos, an?.levels?.close, 40);
      if (pos.stage === 'CLOSED') { closed++; if (fin(pn.pnl) && pn.pnl > 0) wins++; realizedRs += pn.pnl || 0; }
      else { if (pos.stage === 'RUNNER_25') runners++; else openFull++; unrealRs += pn.pnl || 0; }
      const remSh = Math.max(0, (pos.shares || 0) - (pos.sell75Shares || 0));
      const pnlCls = fin(pn.pnl) ? (pn.pnl > 0 ? 'positive' : pn.pnl < 0 ? 'negative' : '') : '';
      const acts = [];
      if (pos.stage === 'OPEN') {
        acts.push(`<button type="button" data-tr-promote="${e(pos.id)}">75/25</button>`);
        acts.push(`<button type="button" data-tr-close="${e(pos.id)}">Close</button>`);
      } else if (pos.stage === 'RUNNER_25') {
        acts.push(`<button type="button" data-tr-close="${e(pos.id)}">Exit 25%</button>`);
      }
      acts.push(`<button type="button" data-tr-del="${e(pos.id)}">×</button>`);

      return `<tr>
        <td><a href="#breakout-radar?view=plan&symbol=${encodeURIComponent(pos.symbol)}" data-tr-plan="${e(pos.symbol)}"><strong>${e(pos.symbol)}</strong></a><br><span class="s2p-meta">${e(pos.entryDate)}</span></td>
        <td><span class="pill ${e(ev.tone || '')}">${e(ev.label)}</span><br><span class="s2p-meta">${e(ev.detail || '')}</span></td>
        <td class="num">${pos.stage === 'CLOSED' ? `0/${pos.shares}` : `${remSh}/${pos.shares}`}</td>
        <td class="num">${fmtPx(pos.entryPrice)}</td>
        <td class="num">${fmtPx(an?.levels?.close)}</td>
        <td class="num negative">${fmtPx(pos.stopLoss)}</td>
        <td class="num positive">${fin(ev.trailLevel) ? fmtPx(ev.trailLevel) : '—'}<br><span class="s2p-meta">${e(pos.trailMode || 'L10')}</span></td>
        <td class="num ${pnlCls}"><strong>${fin(pn.pnl) ? fmtPx(pn.pnl, 0) : '—'}</strong><br><span class="s2p-meta">${fmtSigned(pn.retPct, '%')}</span></td>
        <td><div class="actions" style="gap:4px;flex-wrap:nowrap">${acts.join('')}</div></td>
      </tr>`;
    }).join('');

    trKpis.innerHTML = `
      <div class="s2p-kpi"><small>Open Full</small><strong>${openFull}</strong><span>Waiting for exit/stop</span></div>
      <div class="s2p-kpi"><small>Active 25% Runners</small><strong class="positive">${runners}</strong><span>Trailing L10 / ATR3</span></div>
      <div class="s2p-kpi"><small>Closed Trades</small><strong>${closed}</strong><span>${closed ? `${((wins / closed) * 100).toFixed(1)}% win (${wins}/${closed})` : 'Single-count per entry'}</span></div>
      <div class="s2p-kpi"><small>Realized P&amp;L</small><strong class="${realizedRs >= 0 ? 'positive' : 'negative'}">${fmtPx(realizedRs, 0)}</strong><span>40 bp RT assumed</span></div>
      <div class="s2p-kpi"><small>Open MTM P&amp;L</small><strong class="${unrealRs >= 0 ? 'positive' : 'negative'}">${fmtPx(unrealRs, 0)}</strong><span>Latest EOD marks</span></div>`;

    trList.innerHTML = `<div class="s2p-panel">
      <div class="s2p-scroll-shell">
        ${renderScrollControls('Swipe / drag sideways')}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Symbol</th><th>S2P Status</th><th class="num">Qty Rem</th><th class="num">Entry</th><th class="num">Close</th><th class="num">Hard Stop</th><th class="num">Trail Level</th><th class="num">Total P&amp;L</th><th>Actions</th></tr></thead>
          <tbody>${body}</tbody>
        </table></div>
      </div>
    </div>`;
    wireTableScroll(trList);

    trList.querySelectorAll('[data-tr-plan]').forEach((a) => {
      a.onclick = (ev) => { ev.preventDefault(); void openPlan(a.dataset.trPlan); };
    });
    trList.querySelectorAll('[data-tr-promote]').forEach((btn) => {
      btn.onclick = () => { inlineAction = { id: btn.dataset.trPromote, mode: 'promote' }; renderInlineTrackerPanel(); };
    });
    trList.querySelectorAll('[data-tr-close]').forEach((btn) => {
      btn.onclick = () => { inlineAction = { id: btn.dataset.trClose, mode: 'close' }; renderInlineTrackerPanel(); };
    });
    trList.querySelectorAll('[data-tr-del]').forEach((btn) => {
      btn.onclick = async () => {
        const ok = await U.confirmChange('Remove tracked position?', 'This removes the position from your S2P Runner Tracker.');
        if (!ok) return;
        saveTrackerPositions(loadTrackerPositions().filter((x) => x.id !== btn.dataset.trDel));
        if (inlineAction?.id === btn.dataset.trDel) inlineAction = null;
        void renderTracker();
      };
    });
  }

  // Event wiring
  ctx.root.querySelectorAll('[data-bo-tab]').forEach((b) => { b.onclick = () => handleTabClick(b.dataset.boTab); });
  focusForm.onsubmit = async (ev) => {
    ev.preventDefault();
    const raw = focusForm.elements.symbol.value.trim();
    if (!raw) return;
    let sym = raw;
    try { const r = await D.resolveSymbol(raw); if (r) sym = r; } catch {}
    focusForm.elements.symbol.value = sym;
    void openPlan(sym);
  };
  uniSel.onchange = () => {
    customWrap.hidden = uniSel.value !== 'custom';
    page = 1;
    if (scanMode === 'snapshot') renderActiveTable();
  };
  [qBox, turnSel, capSel, hi52Sel].forEach((el) => {
    el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { page = 1; renderActiveTable(); });
  });
  scanBtn.onclick = () => void runDeepS2PScan();
  stopBtn.onclick = () => { scanAbort = true; };
  showSnapBtn.onclick = () => {
    scanMode = 'snapshot';
    quickFilter = 'all';
    sortState = { key: 'turnoverCr', dir: -1 };
    page = 1;
    progWrap.hidden = true;
    renderChips();
    renderActiveTable();
  };
  exportBtn.onclick = () => {
    if (scanMode === 'snapshot') {
      const rows = filteredSnapshotRows();
      const hdr = ['Symbol', 'Sector', 'Cap', 'CapRank', 'Close', 'ChangePct', 'TurnoverCr', 'From52wHighPct', 'RelTurnover', 'DeliveryPct', 'FuturesRegime'];
      const lines = rows.map((r) => [r.symbol, r.sector || '', r.cap || '', r.capRank ?? '', r.close ?? '', r.change ?? '', r.turnoverCr ?? '', r.from52wHighPct ?? '', r.relativeTurnover ?? '', r.deliveryPct ?? '', r.futuresRegime || ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
      U.download('samatva-nse-setups.csv', [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
    } else {
      const rows = filteredS2PRows();
      const hdr = ['Symbol', 'AsOf', 'Setup', 'E1_Pass', 'Close', 'DayPct', 'RS63_pp', 'RVOL20', 'Ext_ATR', 'Pivot20', 'HardStop', 'L10_Trail', 'ATR3_Trail'];
      const lines = rows.map((r) => [r.symbol, r.asOf || '', r.setupLabel, r.e1Pass === null ? 'NA' : r.e1Pass ? 'PASS' : 'FAIL', r.levels?.close ?? '', r.metrics?.dayChgPct ?? '', r.metrics?.rs63 ?? '', r.metrics?.rvol20 ?? '', r.metrics?.extAtr ?? '', r.levels?.pivot20 ?? '', r.levels?.hardStop ?? '', r.levels?.l10Trail ?? '', r.levels?.atr3Trail ?? ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
      U.download('samatva-s2p-bar-scan.csv', [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
    }
  };
  trAddForm.onsubmit = (ev) => {
    ev.preventDefault();
    const sym = parseSymbols(trAddForm.elements.symbol.value, 1)[0];
    const entryPrice = Number(trAddForm.elements.entryPrice.value);
    const shares = Math.floor(Number(trAddForm.elements.shares.value));
    const stopLoss = Number(trAddForm.elements.stopLoss.value);
    if (!sym || !fin(entryPrice) || entryPrice <= 0 || shares < 1 || !fin(stopLoss) || stopLoss <= 0) {
      U.toast('Check symbol, entry price, shares, and stop loss.');
      return;
    }
    const items = loadTrackerPositions();
    items.unshift({
      id: 's2p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      symbol: sym, entryDate: trAddForm.elements.entryDate.value || todayIso(),
      entryPrice, shares, stopLoss, trailMode: trAddForm.elements.trailMode.value || 'L10',
      stage: 'OPEN', sell75Shares: 0, sell75Price: 0, sell75Date: '',
      runnerExitPrice: 0, runnerExitDate: '', peakClose: entryPrice, source: 'paper',
    });
    saveTrackerPositions(items);
    trAddForm.reset();
    trAddForm.elements.entryDate.value = todayIso();
    U.toast(`Added ${sym} to S2P Runner Tracker.`);
    void renderTracker(true);
  };
  ctx.root.querySelector('[data-tr-refresh]').onclick = () => void renderTracker(true);
  ctx.root.querySelector('[data-tr-export]').onclick = () => U.download('samatva-s2p-tracker.json', loadTrackerPositions(), 'application/json');
  ctx.root.querySelector('[data-tr-import]').onchange = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error('Expected a JSON array.');
      const clean = data.filter((x) => x && typeof x.symbol === 'string' && fin(Number(x.entryPrice)) && Number(x.shares) >= 1);
      saveTrackerPositions(clean);
      U.toast(`Imported ${clean.length} positions.`);
      void renderTracker(true);
    } catch (err) { U.toast('Import failed: ' + (err?.message || 'invalid JSON')); }
  };

  renderChips();
  void hydrateCatalogAndSnapshot();
  if (activeTab === 'plan') await openPlan(currentSymbol);
  else if (activeTab === 'tracker') await renderTracker();
}
