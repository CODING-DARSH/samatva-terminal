import * as D from '/data.js';
import * as U from '/ui.js';
import { googleSession } from '/google-account.js';
import { renderAdvancedOrders } from '/advanced-orders.js';
import { openKiteOrderTicket } from '/zerodha-trade.js';
import { renderZerodhaConnectCard } from '/zerodha-workspace.js';
import {cashQuoteSymbol, portfolioInstruments, portfolioKey, portfolioQuote, pricePortfolio, quoteUsable} from '/portfolio-pricing.js';
import {
  loadLedger,
  saveLedger,
  appendTradeFill,
  removeTradeFill,
  syncZerodhaOrdersToLedger,
  syncZerodhaHoldingsToLedger,
  parseZerodhaTradebookCSV,
  importFillsBatch,
  buildPortfolioLedger,
  collectBenchmarkWindows,
  formatJournalCsv,
  estimateLegCharges,
  todayIstDate,
} from '/portfolio-ledger.js';

const moneyInr = (v) => (typeof v === 'number' && Number.isFinite(v) ? '₹' + U.num(v, 2) : '—');
const pnlHtml = (v, suffix = '') => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  const cls = v > 0 ? 'positive' : v < 0 ? 'negative' : 'muted';
  return U.raw(`<span class="${cls}">${v > 0 ? '+' : v < 0 ? '−' : ''}₹${U.num(Math.abs(v), 2)}${suffix ? U.esc(suffix) : ''}</span>`);
};
const priceHtml = row => row.marketQuote
  ? U.raw('<span title="' + U.esc(row.marketQuote.source + ' · ' + U.time(row.marketQuote.timestamp)) + '">' + moneyInr(row.lastPrice) + '</span>')
  : moneyInr(row.lastPrice);
const pctHtml = (value) => U.pctTone(value).html || '—';
const alphaBadge = (alpha, labelPrefix = 'N500') => {
  if (typeof alpha !== 'number' || !Number.isFinite(alpha)) return '—';
  const cls = alpha > 0 ? 'green' : alpha < 0 ? 'red' : '';
  const verb = alpha > 0 ? 'Beat' : alpha < 0 ? 'Trailed' : 'Flat';
  return U.raw(`<span class="pill ${cls}">${verb} ${U.esc(labelPrefix)} ${alpha > 0 ? '+' : ''}${U.num(alpha, 2)} pp</span>`);
};

export async function portfolioDesk(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const kiteNotice = params.get('kite');
  let reqTokenFromUrl = params.get('request_token') || '';
  let account = params.get('account') === 'secondary' ? 'secondary' : 'primary';
  try {
    if (reqTokenFromUrl && sessionStorage.getItem('samatva:kite-login-account') === 'secondary') account = 'secondary';
    if (reqTokenFromUrl) sessionStorage.removeItem('samatva:kite-login-account');
  } catch {}
  const kitePath = (action) => 'kite/' + action + (account === 'secondary' ? '?account=secondary' : '');
  const initialTabParam = account === 'secondary' && params.get('tab') === 'journal' ? 'overview' : params.get('tab');
  const root = ctx.root;

  let activeTab =
    initialTabParam && ['overview', 'positions', 'advanced', 'journal', 'connect'].includes(initialTabParam)
      ? initialTabParam
      : kiteNotice && kiteNotice !== 'connected'
        ? 'connect'
        : 'overview';
  let logDrawerOpen = false;
  let kiteStatus = null;
  let kiteSnapshot = null;
  let kitePortfolio = null;
  let portfolioMarks = new Map();
  let googleState = null;
  let ltpMap = {};
  let benchmarkMap = {};
  let benchmarkMeta = {};
  let refreshJob = null;
  let accountRevision = 0;
  let portfolioError = '';
  let kiteChecking = true;
  let gtt = null;
  let gttError = '';
  let gttJob = null;
  let secondaryStatus = null;
  let autoSyncedBanner = '';

  root.innerHTML =
    '<div class="pf-shell">' +
    U.head(
      'Portfolio',
      'Holdings, positions and your trade journal.',
      `<button type="button" class="primary" id="pf-toggle-log">Log trade</button>
       <button type="button" id="pf-sync-all">Refresh</button>
       <details class="pf-more"><summary>More</summary><div class="actions">
        <button type="button" id="pf-buy-sell">Kite trade ticket ↗</button>
        <button type="button" id="pf-export-csv">Export journal CSV</button>
       </div></details>`,
    ) +
    '<div class="folio-account-layout"><aside class="folio-accounts"><h2>Accounts</h2><div id="pf-status-bar" class="pf-status-bar"></div></aside><div class="folio-holdings">' +
    '<div id="pf-tabs-bar"></div><div id="pf-kpis"></div>' +
    '<div id="pf-notice"></div>' +
    '<div id="pf-log-panel" hidden></div>' +
    '<div class="section" id="pf-body"></div></div></div>' +
    '</div>';

  const statusBar = root.querySelector('#pf-status-bar');
  const noticeEl = root.querySelector('#pf-notice');
  const logPanelEl = root.querySelector('#pf-log-panel');
  const kpiEl = root.querySelector('#pf-kpis');
  const tabsBarEl = root.querySelector('#pf-tabs-bar');
  const bodyEl = root.querySelector('#pf-body');
  const shell = root.querySelector('.pf-shell');
  if (reqTokenFromUrl) history.replaceState(history.state, '', '#portfolio?tab=connect&account=' + account);

  if (kiteNotice === 'connected') noticeEl.innerHTML = U.note('Zerodha Kite connected! Completed orders today auto-journal below.');
  else if (kiteNotice === 'token-ready' && reqTokenFromUrl) noticeEl.innerHTML = U.note('Kite returned a request token. Enter your API secret to finish connecting.');
  else if (kiteNotice && kiteNotice !== 'connected') noticeEl.innerHTML = U.note(`Zerodha sign-in returned: ${kiteNotice}. Retry under Zerodha Connect.`, true);

  function switchAccount(next, tab) {
    if (next !== account) {
      account = next;
      accountRevision++;
      kiteStatus = null;
      kiteSnapshot = null;
      kitePortfolio = null;
      portfolioMarks = new Map();
      kiteChecking = true;
      gtt = null;
      gttError = '';
      portfolioError = '';
      reqTokenFromUrl = '';
      autoSyncedBanner = '';
      logDrawerOpen = false;
    }
    activeTab = tab || (next === 'secondary' && !secondaryStatus?.connected ? 'connect' : 'overview');
    history.replaceState(history.state, '', '#portfolio?account=' + account + '&tab=' + activeTab);
    renderAll();
    void refreshKiteAndSync();
  }

  function renderStatusBar() {
    const accountName = kiteStatus?.userId || kiteStatus?.userName;
    const connection = kiteStatus?.connected
      ? `<span class="pill green">${U.esc(accountName || 'Zerodha connected')}</span>`
      : `<button type="button" class="chip" id="pf-jump-connect">${kiteChecking ? 'Checking Kite…' : 'Connect Zerodha'}</button>`;
    const coverage = kitePortfolio?.quoteCoverage;
    const timestamp = kitePortfolio?.fetchedAt ? `<span>Account synced ${U.esc(U.time(kitePortfolio.fetchedAt))}</span>` : '';
    const quoteStatus = coverage?.priced
      ? `<span id="pf-prices-status">${coverage.priced}/${coverage.total} quotes · ${coverage.public ? 'Public quotes may be delayed' : coverage.stale ? 'Last broker quotes' : 'Broker quotes'} · Latest ${U.esc(U.time(coverage.latest))}</span>`
      : coverage?.total ? '<span id="pf-prices-status">Kite account prices · Quote time unavailable</span>' : '';
    statusBar.innerHTML = `
      <label class="pf-account-picker">Account
        <select id="pf-account"><option value="primary">Primary</option><option value="secondary">Secondary</option></select>
      </label>
      ${connection}${timestamp}${quoteStatus}
      ${!secondaryStatus?.connected && account === 'primary' ? '<button type="button" class="chip" id="pf-add-account">+ Add Zerodha account</button>' : ''}
      ${!googleState?.user && account === 'primary' ? '<button type="button" class="chip pf-google" id="pf-open-google">Sign in to sync journal</button>' : ''}
      ${portfolioError || kitePortfolio?.incomplete ? '<span class="pf-refresh-error" role="status">' + U.esc(portfolioError || 'Some Kite data is temporarily unavailable.') + '</span>' : ''}
    `;
    const picker = statusBar.querySelector('#pf-account');
    picker.value = account;
    picker.onchange = () => switchAccount(picker.value);
    statusBar.querySelector('#pf-add-account')?.addEventListener('click', () => switchAccount('secondary', 'connect'));
    statusBar.querySelector('#pf-open-google')?.addEventListener('click', () => document.querySelector('#equora-account')?.click());
    statusBar.querySelector('#pf-jump-connect')?.addEventListener('click', () => {
      activeTab = 'connect';
      renderAll();
    });
  }

  function renderLogPanel() {
    if (!logDrawerOpen) {
      logPanelEl.hidden = true;
      logPanelEl.innerHTML = '';
      return;
    }
    logPanelEl.hidden = false;
    const defaultSym = D.symbolValue() || 'RELIANCE';
    const defPrice = Number(ltpMap[defaultSym]) || '';
    const today = todayIstDate();
    logPanelEl.innerHTML = U.card(
      'Log Trade Entry or Import Zerodha Tradebook CSV',
      `<form id="pf-log-form" class="pf-log-form">
        <div class="pf-log-grid">
          <label>Symbol (NSE/BSE)
            <input name="symbol" value="${U.esc(defaultSym)}" maxlength="24" required placeholder="e.g. RELIANCE">
          </label>
          <label>Side
            <select name="side">
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          </label>
          <label>Product
            <select name="product">
              <option value="CNC">CNC · Delivery (₹0)</option>
              <option value="MIS">MIS · Intraday</option>
            </select>
          </label>
          <label>Qty
            <input name="qty" type="number" min="1" step="1" value="10" required>
          </label>
          <label>Trade Price (₹)
            <input name="price" type="number" min="0.05" step="0.05" value="${U.esc(defPrice)}" placeholder="e.g. 1285.50" required>
          </label>
          <label>Trade Date
            <input name="date" type="date" value="${today}" max="${today}" required>
          </label>
        </div>
        <div class="pf-log-foot">
          <label class="pf-note-field">Setup / Journal Note
            <input name="note" maxlength="140" placeholder="e.g. Stage 2 breakout above 20 EMA">
          </label>
          <div class="pf-fee-preview" id="pf-fee-preview">Est. Statutory Charges: —</div>
          <div class="actions">
            <button type="button" id="pf-log-cancel">Close</button>
            <button type="submit" class="primary">Save Trade &amp; Compare Index</button>
          </div>
        </div>
      </form>
      <div class="pf-csv-row">
        <div>
          <strong>Import Zerodha Console Tradebook CSV</strong>
          <span class="small muted">Export Tradebook CSV from Zerodha Console → upload here to auto-compute historical FIFO P&amp;L, fees &amp; Nifty 50/500 alpha at ₹0.</span>
        </div>
        <label class="button pf-csv-btn">Choose Tradebook CSV
          <input type="file" id="pf-csv-input" accept=".csv,text/csv" hidden>
        </label>
      </div>`,
    );

    const form = logPanelEl.querySelector('#pf-log-form');
    const feeEl = logPanelEl.querySelector('#pf-fee-preview');
    const updateFee = () => {
      const ch = estimateLegCharges({
        side: form.elements.side.value,
        product: form.elements.product.value,
        qty: Number(form.elements.qty.value) || 0,
        price: Number(form.elements.price.value) || 0,
      });
      feeEl.textContent = ch.turnover > 0
        ? `Turnover ${moneyInr(ch.turnover)} · Est. Charges ₹${U.num(ch.total, 2)} (STT ₹${ch.stt} · Stamp ₹${ch.stampDuty}${ch.dpCharge ? ' · DP ₹15.34' : ''}${ch.brokerage ? ' · Brok ₹' + ch.brokerage : ' · Brok ₹0'})`
        : 'Est. Statutory Charges: Enter qty & price';
    };
    form.addEventListener('input', updateFee);
    form.addEventListener('change', updateFee);
    updateFee();

    logPanelEl.querySelector('#pf-log-cancel').onclick = () => {
      logDrawerOpen = false;
      renderLogPanel();
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const res = appendTradeFill({
        symbol: form.elements.symbol.value,
        side: form.elements.side.value,
        product: form.elements.product.value,
        qty: Number(form.elements.qty.value),
        price: Number(form.elements.price.value),
        date: form.elements.date.value,
        source: 'manual',
        note: form.elements.note.value,
      });
      if (!res.added) {
        U.toast('Check symbol, positive quantity, and price.');
        return;
      }
      logDrawerOpen = false;
      renderLogPanel();
      U.toast(`Logged ${res.fill.side} ${res.fill.qty} ${res.fill.symbol} on ${res.fill.date}.`);
      await refreshMarketAndBenchmarks();
    };
    logPanelEl.querySelector('#pf-csv-input').onchange = async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const parsed = parseZerodhaTradebookCSV(text);
      if (!parsed.length) {
        U.toast('No valid trade rows found in CSV (need symbol, quantity, price, trade_date, trade_type).');
        return;
      }
      const res = importFillsBatch(parsed);
      U.toast(`Imported ${res.addedCount} new fills from ${file.name} (${parsed.length} rows read).`);
      await refreshMarketAndBenchmarks();
    };
  }

  function currentLedger() {
    return buildPortfolioLedger(loadLedger().fills, ltpMap, benchmarkMap, todayIstDate());
  }

  function renderKpis(ledger) {
    const ls = ledger.summary;
    const ks = kitePortfolio?.summary;

    const eqValue = ks ? ks.currentValue : account === 'secondary' ? null : ls.openCurrentValue;
    const eqInvested = ks ? ks.invested : account === 'secondary' ? null : ls.openInvested;
    const eqStocks = ks ? ks.holdingsCount : account === 'secondary' ? null : ls.openSymbolsCount;

    const liveUnreal = ks ? (ks.holdingsPnl || 0) + (ks.unrealised || 0) : account === 'secondary' ? null : ls.unrealisedNetPnl;
    const liveUnrealPct = eqInvested > 0 && typeof liveUnreal === 'number' ? (liveUnreal / eqInvested) * 100 : null;

    const ob = ls.overallBenchmark;
    const pnlCls = (v) => (typeof v === 'number' && v > 0 ? 'positive' : typeof v === 'number' && v < 0 ? 'negative' : '');

    kpiEl.innerHTML = `
      <div class="oracle-kpi-grid">
        <div class="kpi">
          <small>Holdings value</small>
          <strong class="num">${moneyInr(eqValue)}</strong>
          <span>Invested ${moneyInr(eqInvested)} · ${U.num(eqStocks || 0, 0)} stocks${ks?.availableCash != null ? ' · Cash ' + moneyInr(ks.availableCash) : ''}</span>
        </div>
        <div class="kpi">
          <small>Unrealised P&amp;L</small>
          <strong class="num ${pnlCls(liveUnreal)}">${typeof liveUnreal === 'number' ? pnlHtml(liveUnreal).html : '—'}${liveUnrealPct != null ? ` <span class="pf-kpi-pct">(${liveUnrealPct > 0 ? '+' : ''}${U.num(liveUnrealPct, 2)}%)</span>` : ''}</strong>
          <span>${ks ? 'Day P&L: ' + (typeof ks.holdingsDayPnl === 'number' ? pnlHtml(ks.holdingsDayPnl).html : '—') : (account === 'secondary' ? 'Connect Zerodha to view holdings and P&L' : ledger.openLots?.length ? ledger.openLots.length + ' open lots' : 'Log trades or connect Zerodha')}</span>
        </div>
        <div class="kpi pf-journal-kpi">
          <small>Realised P&amp;L</small>
          <strong class="num ${pnlCls(ls.realisedNetPnl)}">${pnlHtml(ls.realisedNetPnl).html}</strong>
          <span>Gross ${pnlHtml(ls.realisedGrossPnl).html} · Fees ₹${U.num(ls.realisedCharges, 2)} · ${U.num(ls.closedCount, 0)} closed (${ls.winRatePct != null ? U.num(ls.winRatePct, 0) + '% win' : '—'})</span>
        </div>
        <div class="kpi pf-journal-kpi">
          <small>Journal return</small>
          <strong class="num ${pnlCls(ob.portfolioPct)}">${ob.portfolioPct != null ? `${ob.portfolioPct > 0 ? '+' : ''}${U.num(ob.portfolioPct, 2)}%` : '—'}</strong>
          <span>${
            ob.nifty500Pct != null
              ? `Nifty 50 ${pctHtml(ob.nifty50Pct)} · N500 ${pctHtml(ob.nifty500Pct)} · ${alphaBadge(ob.alphaN500, 'N500').html || '—'}`
              : 'Log trades to compare matched-date Nifty 50 & Nifty 500 returns'
          }</span>
        </div>
      </div>
    `;
  }

  function renderTabs(ledger) {
    const holdCnt = kitePortfolio ? kitePortfolio.holdings.length : account === 'secondary' ? 0 : ledger.openHoldings.length;
    const posCnt = kitePortfolio ? kitePortfolio.positionsNet.length : 0;
    tabsBarEl.innerHTML = `
      <nav class="flow-nav workbench-subtabs" aria-label="Portfolio sections">
        <button type="button" data-pf-tab="overview" aria-pressed="${activeTab === 'overview'}">Holdings (${holdCnt})</button>
        <button type="button" data-pf-tab="positions" aria-pressed="${activeTab === 'positions'}">Positions (${posCnt})</button>
        <button type="button" data-pf-tab="advanced" aria-pressed="${activeTab === 'advanced'}">Advanced orders</button>
        <button type="button" data-pf-tab="journal" aria-pressed="${activeTab === 'journal'}">Journal</button>
        <button type="button" data-pf-tab="connect" aria-pressed="${activeTab === 'connect'}">Connection</button>
      </nav>
    `;
    for (const btn of tabsBarEl.querySelectorAll('[data-pf-tab]')) {
      btn.onclick = () => {
        activeTab = btn.dataset.pfTab;
        history.replaceState(history.state, '', '#portfolio?account=' + account + '&tab=' + activeTab);
        renderAll();
        if (activeTab === 'advanced') void refreshAdvancedOrders();
      };
    }
  }

  function bindTradeAndJournalButtons(scopeEl) {
    for (const btn of scopeEl.querySelectorAll('[data-trade-sym]')) {
      btn.onclick = () =>
        openKiteOrderTicket({
          symbol: btn.dataset.tradeSym,
          exchange: btn.dataset.tradeEx || 'NSE',
          side: btn.dataset.tradeSide || 'BUY',
          product: btn.dataset.tradeProd || 'CNC',
          qty: Number(btn.dataset.tradeQty) || 1,
          price: Number(btn.dataset.tradePx) || null,
        });
    }
    for (const btn of scopeEl.querySelectorAll('[data-quick-exit]')) {
      btn.onclick = () => {
        logDrawerOpen = true;
        renderLogPanel();
        const form = logPanelEl.querySelector('#pf-log-form');
        if (form) {
          form.elements.symbol.value = btn.dataset.quickExit;
          form.elements.side.value = 'SELL';
          form.elements.product.value = btn.dataset.quickProd || 'CNC';
          form.elements.qty.value = btn.dataset.quickQty || '1';
          if (btn.dataset.quickPx) form.elements.price.value = btn.dataset.quickPx;
          form.elements.price.focus();
          form.dispatchEvent(new Event('input'));
        }
        logPanelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
    }
    for (const btn of scopeEl.querySelectorAll('[data-del-fill]')) {
      btn.onclick = async () => {
        removeTradeFill(btn.dataset.delFill);
        U.toast('Removed fill from journal.');
        await refreshMarketAndBenchmarks();
      };
    }
  }

  function renderBody(ledger) {
    if (activeTab === 'advanced') {
      renderAdvancedOrders(bodyEl, {
        account, checking: kiteChecking, connected: kiteStatus?.connected, portfolio: kitePortfolio,
        portfolioError, gtt, gttError, loading: gttJob?.revision === accountRevision,
        symbol: D.symbolValue() || 'RELIANCE',
        connect: () => switchAccount(account, 'connect'),
      });
      return;
    }
    if (activeTab === 'connect') {
      if (kiteChecking) {
        bodyEl.innerHTML = U.loading('Checking Zerodha connection…');
        return;
      }
      bodyEl.innerHTML = '<div id="pf-kite-conn"></div>';
      const renderedAccount = account;
      renderZerodhaConnectCard(bodyEl.querySelector('#pf-kite-conn'), {
        status: kiteStatus,
        account,
        reqTokenFromUrl,
        isValid: () => ctx.valid() && account === renderedAccount && activeTab === 'connect',
        onConnected: async (nextStatus) => {
          kiteStatus = nextStatus;
          if (account === 'secondary') secondaryStatus = nextStatus;
          reqTokenFromUrl = '';
          noticeEl.replaceChildren();
          activeTab = 'overview';
          history.replaceState(history.state, '', '#portfolio?account=' + account + '&tab=overview');
          await refreshKiteAndSync();
        },
        onDisconnected: async (nextStatus) => {
          kiteStatus = nextStatus;
          if (account === 'secondary') secondaryStatus = nextStatus;
          reqTokenFromUrl = '';
          kiteSnapshot = null;
          kitePortfolio = null;
          gtt = null;
          gttError = '';
          portfolioMarks = new Map();
          renderAll();
        },
      });
      return;
    }

    if (!kitePortfolio && (kiteChecking || portfolioError) && (account === 'secondary' || activeTab === 'positions')) {
      bodyEl.innerHTML = portfolioError ? U.note(portfolioError, true) : U.loading('Checking Zerodha…');
      return;
    }
    if (account === 'secondary' && activeTab === 'overview' && !kitePortfolio) {
      bodyEl.innerHTML = U.card('Secondary holdings', '<div class="pad"><button type="button" data-pf-connect-secondary>Connect Zerodha</button></div>');
      bodyEl.querySelector('[data-pf-connect-secondary]').onclick = () => { activeTab = 'connect'; renderAll(); };
      return;
    }
    if (activeTab === 'positions') {
      if (!kiteStatus?.connected) {
        bodyEl.innerHTML = U.card(
          'Live Zerodha Positions & Orders',
          `<div class="pad">
            <p>Connect your free Zerodha Kite session (no Static IP needed for read-only portfolio sync) to see real-time <strong>Net Positions, Day Positions, M2M P&amp;L, Cash Margins</strong>, and <strong>Today's Executed Orders</strong> automatically entered into your Trade Journal.</p>
            <p class="actions"><button type="button" class="primary" id="pf-go-connect">Connect Zerodha Account (₹0)</button></p>
          </div>`,
        );
        bodyEl.querySelector('#pf-go-connect').onclick = () => { activeTab = 'connect'; renderAll(); };
        return;
      }
      if (!kitePortfolio) {
        bodyEl.innerHTML = U.loading('Fetching live Zerodha positions & orders…');
        return;
      }
      const posNetHtml = kitePortfolio.positionsNet.length
        ? U.table(
            ['Symbol', 'Prod', 'Qty', 'Avg ₹', 'LTP', 'Unrealised', 'M2M P&L', 'Action'],
            kitePortfolio.positionsNet.map((p) => [
              U.symLink(p.symbol),
              p.product,
              U.num(p.qty, 0),
              moneyInr(p.avgPrice),
              priceHtml(p),
              pnlHtml(p.unrealised),
              pnlHtml(p.m2m),
              U.raw(
                p.qty !== 0
                  ? `<button type="button" class="chip ${p.qty > 0 ? 'negative' : 'positive'}" data-trade-sym="${U.esc(p.symbol)}" data-trade-ex="${U.esc(p.exchange)}" data-trade-prod="${U.esc(p.product)}" data-trade-side="${p.qty > 0 ? 'SELL' : 'BUY'}" data-trade-qty="${Math.abs(p.qty)}" data-trade-px="${p.lastPrice}">Exit ↗</button>`
                  : `<button type="button" class="chip" data-trade-sym="${U.esc(p.symbol)}" data-trade-ex="${U.esc(p.exchange)}" data-trade-prod="${U.esc(p.product)}" data-trade-side="BUY" data-trade-qty="1" data-trade-px="${p.lastPrice}">Re-enter</button>`,
              ),
            ]),
          )
        : U.empty('No active net positions today.');

      const ordersHtml = kitePortfolio.orders.length
        ? U.table(
            ['Time', 'Symbol', 'Side', 'Prod', 'Type', 'Qty', 'Price', 'Status'],
            kitePortfolio.orders.map((o) => [
              U.esc(String(o.timestamp || '').slice(11, 19) || o.timestamp || '—'),
              U.symLink(o.symbol),
              U.raw(`<span class="pill ${o.side === 'BUY' ? 'green' : 'red'}">${U.esc(o.side)}</span>`),
              o.product,
              o.orderType,
              `${o.filledQty}/${o.qty}`,
              o.price > 0 ? moneyInr(o.price) : 'Market',
              U.raw(`<span class="pill ${/COMPLETE/i.test(o.status) ? 'green' : /REJECT|CANCEL/i.test(o.status) ? 'red' : 'amber'}" title="${U.esc(o.statusMessage || '')}">${U.esc(o.status)}</span>`),
            ]),
          )
        : U.empty('No orders placed today in Zerodha.');

      bodyEl.innerHTML =
        U.card('Net & Day Positions', posNetHtml, kitePortfolio.user?.userId || 'Zerodha') +
        '<div class="section">' +
        U.card("Today's Orders (COMPLETE orders auto-journaled)", ordersHtml, `${kitePortfolio.orders.length} orders`) +
        '</div>';
      bindTradeAndJournalButtons(bodyEl);
      return;
    }

    if (activeTab === 'journal') {
      const cb = ledger.summary.closedBenchmark;
      const summaryBanner = ledger.closedTrades.length
        ? `<div class="oracle-banner ${cb.alphaN500 > 0 ? 'approve' : cb.alphaN500 < 0 ? 'no-trade' : ''}" style="margin-bottom:12px">
            <div class="oracle-banner-top">
              <strong>Realised Portfolio vs Universe (${ledger.closedTrades.length} Closed Trades)</strong>
              ${cb.alphaN500 != null ? alphaBadge(cb.alphaN500, 'Nifty 500').html : ''}
            </div>
            <p class="small" style="margin:6px 0 0">
              Your Realised Net Return (after charges): <strong class="${cb.portfolioPct > 0 ? 'positive' : cb.portfolioPct < 0 ? 'negative' : ''}">${cb.portfolioPct != null ? (cb.portfolioPct > 0 ? '+' : '') + U.num(cb.portfolioPct, 2) + '%' : '—'}</strong>
              · Matched Nifty 50: <strong>${cb.nifty50Pct != null ? (cb.nifty50Pct > 0 ? '+' : '') + U.num(cb.nifty50Pct, 2) + '%' : '—'}</strong>
              · Matched Nifty 500: <strong>${cb.nifty500Pct != null ? (cb.nifty500Pct > 0 ? '+' : '') + U.num(cb.nifty500Pct, 2) + '%' : '—'}</strong>
              · Beat Nifty 500 in <strong>${ledger.summary.beatN500Count}/${ledger.summary.beatN500Total}</strong> closed trades.
            </p>
          </div>`
        : '';

      const closedTable = ledger.closedTrades.length
        ? U.table(
            ['Symbol', 'Prod', 'Qty', 'Buy Date', 'Buy ₹', 'Sell Date', 'Sell ₹', 'Held', 'Gross P&L', 'Fees ₹', 'Net P&L', 'Ret %', 'N50 %', 'N500 %', 'Alpha N500'],
            ledger.closedTrades.map((t) => [
              U.symLink(t.symbol),
              t.product,
              U.num(t.qty, 0),
              t.buyDate,
              moneyInr(t.buyPrice),
              t.sellDate,
              moneyInr(t.sellPrice),
              `${t.holdingDays}d`,
              pnlHtml(t.grossPnl),
              moneyInr(t.charges),
              pnlHtml(t.netPnl),
              U.pctTone(t.netReturnPct),
              U.pctTone(t.nifty50Pct),
              U.pctTone(t.nifty500Pct),
              alphaBadge(t.alphaN500, 'N500'),
            ]),
          )
        : U.empty('No closed round-trip trades yet. Click "+ Log Trade", place an order via Samatva/Zerodha, or import your Zerodha Console Tradebook CSV to see exact FIFO P&L, fees, holding period & Nifty 50 / Nifty 500 outperformance.');

      const unmatchedHtml = ledger.unmatchedSells.length
        ? U.note(
            `${ledger.unmatchedSells.length} SELL fill(s) had no prior BUY in this journal (${ledger.unmatchedSells.map((u) => `${u.symbol} ${u.qty}sh on ${u.sellDate}`).join(', ')}). Log the original buy entry or import your Tradebook CSV to match FIFO & compute Nifty alpha.`,
            true,
          )
        : '';

      const fillsRows = ledger.fills.length
        ? U.table(
            ['Date', 'Symbol', 'Side', 'Prod', 'Qty', 'Price ₹', 'Est. Fees', 'Source', 'Note', 'Remove'],
            [...ledger.fills].reverse().map((f) => {
              const ch = estimateLegCharges({ side: f.side, product: f.product, qty: f.qty, price: f.price });
              return [
                f.date,
                U.symLink(f.symbol),
                U.raw(`<span class="pill ${f.side === 'BUY' ? 'green' : 'red'}">${U.esc(f.side)}</span>`),
                f.product,
                U.num(f.qty, 0),
                moneyInr(f.price),
                moneyInr(ch.total),
                f.source,
                f.note || '—',
                U.raw(`<button type="button" class="chip" data-del-fill="${U.esc(f.id)}" title="Delete this fill">×</button>`),
              ];
            }),
          )
        : '';

      const rawAccordion = ledger.fills.length
        ? `<details class="pf-fills-acc" style="margin-top:12px">
            <summary>All Recorded Trade Executions (${ledger.fills.length}) · Edit / Delete Entries</summary>
            ${fillsRows}
            <div class="pad actions" style="justify-content:flex-end">
              <button type="button" id="pf-clear-all" class="chip negative">Clear All Journal Entries</button>
            </div>
          </details>`
        : '';

      bodyEl.innerHTML = U.card(
        'Trade Journal & Nifty Benchmark Comparison',
        `<div class="pad">${summaryBanner}${unmatchedHtml}</div>${closedTable}${rawAccordion}`,
        benchmarkMeta.asOfNifty500 ? `Benchmarks through ${benchmarkMeta.asOfNifty500}` : 'FIFO Ledger',
      );
      bindTradeAndJournalButtons(bodyEl);
      bodyEl.querySelector('#pf-clear-all')?.addEventListener('click', async () => {
        if (!(await U.confirmChange('Clear trade journal?', 'This removes all recorded buy/sell fills from your local journal (and synced cloud profile). Your actual Zerodha DEMAT holdings are unaffected.'))) return;
        saveLedger([]);
        U.toast('Trade journal cleared.');
        await refreshMarketAndBenchmarks();
      });
      return;
    }

    // Default Overview tab: "Holdings & Open Lots"
    let blocks = [];
    const allocationRows = kitePortfolio ? kitePortfolio.holdings : account === 'primary' ? ledger.openHoldings : [];
    const amounts = new Map();
    for (const holding of allocationRows || []) {
      if (Number.isFinite(holding.currentValue) && holding.currentValue > 0) {
        amounts.set(holding.symbol, (amounts.get(holding.symbol) || 0) + holding.currentValue);
      }
    }
    if (amounts.size > 1) {
      const sorted = [...amounts].sort((a,b) => b[1] - a[1]);
      const total = sorted.reduce((sum,entry) => sum + entry[1], 0);
      const slices = sorted.slice(0,3);
      if (sorted.length > 3) slices.push(['Other holdings', sorted.slice(3).reduce((sum,entry) => sum + entry[1], 0)]);
      const bars = slices.map(([,v],i) => '<i class="allocation-'+i+'" style="width:'+100*v/total+'%"></i>').join('');
      const legend = slices.map(([symbol,v],i) => '<span><i class="allocation-'+i+'"></i>'+U.esc(symbol)+' <strong>'+U.num(100*v/total,1)+'%</strong></span>').join('');
      blocks.push('<figure class="holdings-allocation"><figcaption>Allocation by priced holding value</figcaption><div class="allocation-bar" aria-hidden="true">'+bars+'</div><div class="allocation-key">'+legend+'</div></figure>');
    }

    if (kitePortfolio?.holdings?.length) {
      const journalOpenMap = new Map(ledger.openHoldings.map((oh) => [oh.symbol, oh]));
      const untrackedCount = kitePortfolio.holdings.filter((h) => !journalOpenMap.has(h.symbol)).length;
      const seedBanner = account === 'primary' && untrackedCount
        ? `<div class="pad pf-seed-row">
            <span><strong>${untrackedCount}</strong> holdings can be imported into the journal.</span>
            <button type="button" class="chip positive" id="pf-seed-holdings">Import ${untrackedCount} Holdings to Journal</button>
          </div>`
        : '';

      const liveHoldingsHtml = U.table(
        ['Symbol', 'Qty', 'Last price', 'Day %', 'P&L', 'Current value', ...(account === 'primary' ? ['Trade'] : [])],
        kitePortfolio.holdings.map((h) => {
          return [
            U.symLink(h.symbol),
            U.num(h.qty, 0) + (h.t1Qty ? ` (+${h.t1Qty})` : ''),
            priceHtml(h),
            U.pctTone(h.dayChangePct),
            pnlHtml(h.pnl),
            moneyInr(h.currentValue),
            ...(account === 'primary' ? [U.raw(
              `<span class="actions"><button type="button" class="chip positive" data-trade-sym="${U.esc(h.symbol)}" data-trade-ex="${U.esc(h.exchange)}" data-trade-side="BUY" data-trade-qty="1" data-trade-px="${h.lastPrice}">+Buy</button><button type="button" class="chip negative" data-trade-sym="${U.esc(h.symbol)}" data-trade-ex="${U.esc(h.exchange)}" data-trade-side="SELL" data-trade-qty="${Math.max(1, h.qty)}" data-trade-px="${h.lastPrice}">Sell</button></span>`,
            )] : []),
          ];
        }),
      );
      const costDetails = '<details class="pf-holdings-details" data-pf-details="cost"><summary>Cost and return details</summary>' +
        U.table(['Symbol', 'Average buy', 'Invested', 'P&L %', ...(account === 'primary' ? ['Alpha vs Nifty 500'] : [])],
          kitePortfolio.holdings.map(h => [
            U.symLink(h.symbol), moneyInr(h.avgPrice), moneyInr(h.invested), U.pctTone(h.pnlPct),
            ...(account === 'primary' ? [alphaBadge(journalOpenMap.get(h.symbol)?.alphaN500)] : []),
          ])) + '</details>';
      blocks.push(U.card('Zerodha holdings', seedBanner + liveHoldingsHtml + costDetails, kitePortfolio.user?.userId || 'Zerodha'));
    }

    if (account === 'primary' && ledger.openHoldings.length) {
      const shortDate = (iso) => {
        const ms = Date.parse(iso);
        return Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : iso;
      };
      const openTable = U.table(
        ['Symbol', 'Prod', 'Qty', 'Entry · Held', 'Avg Buy ₹', 'LTP', 'Invested', 'Value', 'Net Unrealised', 'Ret %', 'N50 %', 'N500 %', 'Alpha N500', 'Action'],
        ledger.openHoldings.map((h) => [
          U.symLink(h.symbol),
          h.product,
          U.num(h.qty, 0),
          `${shortDate(h.firstBuyDate)} · ${h.holdingDays}d`,
          moneyInr(h.avgPrice),
          moneyInr(h.ltp),
          moneyInr(h.invested),
          moneyInr(h.currentValue),
          pnlHtml(h.netUnrealised),
          U.pctTone(h.returnPct),
          U.pctTone(h.nifty50Pct),
          U.pctTone(h.nifty500Pct),
          alphaBadge(h.alphaN500, 'N500'),
          U.raw(
            `<span class="actions"><button type="button" class="chip negative" data-quick-exit="${U.esc(h.symbol)}" data-quick-prod="${U.esc(h.product)}" data-quick-qty="${h.qty}" data-quick-px="${h.ltp || ''}">Log Sell</button><button type="button" class="chip" data-trade-sym="${U.esc(h.symbol)}" data-trade-ex="${U.esc(h.exchange)}" data-trade-side="SELL" data-trade-qty="${Math.max(1, Math.round(h.qty))}" data-trade-px="${h.ltp || ''}">Exit ↗</button></span>`,
          ),
        ]),
      );
      blocks.push(kitePortfolio?.holdings?.length
        ? '<details class="card pf-holdings-details" data-pf-details="journal"><summary>Journal holdings &amp; benchmark returns</summary>' + openTable + '</details>'
        : U.card('Journal holdings', openTable));
    }

    if (!blocks.length && account === 'secondary') {
      blocks.push(U.card('Zerodha holdings', U.empty('This account has no holdings.')));
    }
    if (!blocks.length) {
      blocks.push(
        U.card(
          'Your portfolio is empty',
          `<div class="pad">
            <p>Connect Zerodha to see your holdings or log a trade to start your journal.</p>
            <div class="actions">
              <button type="button" class="primary" id="pf-empty-log">+ Log First Buy / Sell</button>
              <button type="button" id="pf-empty-connect">Connect Zerodha (₹0)</button>
              <button type="button" id="pf-empty-demo" class="chip">Load Sample 3-Trade Preview</button>
            </div>
          </div>`,
        ),
      );
    }

    bodyEl.innerHTML = blocks.join('<div class="section"></div>');
    bindTradeAndJournalButtons(bodyEl);

    bodyEl.querySelector('#pf-seed-holdings')?.addEventListener('click', async () => {
      const res = syncZerodhaHoldingsToLedger(kitePortfolio?.holdings || []);
      U.toast(res.addedCount ? `Added ${res.addedCount} holding(s) into Journal.` : 'All holdings already tracked.');
      await refreshMarketAndBenchmarks();
    });
    bodyEl.querySelector('#pf-empty-log')?.addEventListener('click', () => {
      logDrawerOpen = true;
      renderLogPanel();
    });
    bodyEl.querySelector('#pf-empty-connect')?.addEventListener('click', () => {
      activeTab = 'connect';
      renderAll();
    });
    bodyEl.querySelector('#pf-empty-demo')?.addEventListener('click', async () => {
      importFillsBatch([
        { id: 'demo-tcs-buy', symbol: 'TCS', side: 'BUY', product: 'CNC', qty: 10, price: 3650, date: '2026-07-15', source: 'manual', note: 'Sample open swing hold' },
        { id: 'demo-infy-buy', symbol: 'INFY', side: 'BUY', product: 'CNC', qty: 15, price: 1520, date: '2026-05-12', source: 'manual', note: 'Sample IT breakout entry' },
        { id: 'demo-infy-sell', symbol: 'INFY', side: 'SELL', product: 'CNC', qty: 15, price: 1710, date: '2026-09-25', source: 'manual', note: 'Sample target exit' },
        { id: 'demo-rel-buy', symbol: 'RELIANCE', side: 'BUY', product: 'CNC', qty: 20, price: 1290, date: '2026-06-18', source: 'manual', note: 'Sample core holding' },
      ]);
      U.toast('Loaded 3-stock sample journal. Fetch live NSE quotes & Nifty 50 / Nifty 500 comparison…');
      await refreshMarketAndBenchmarks();
    });
  }

  function renderAll(keepLog = false) {
    if (!ctx.valid()) return;
    const focused = document.activeElement;
    const tabToFocus = focused?.dataset?.pfTab;
    const accountFocused = focused?.id === 'pf-account';
    shell.dataset.kiteScope = account;
    const ledger = currentLedger();
    shell.dataset.researchHoldings=JSON.stringify((kitePortfolio?.holdings||(account==='primary'?ledger.openHoldings:[])).map(x=>x.symbol).filter(Boolean));
    renderStatusBar();
    if (!keepLog) renderLogPanel();
    kpiEl.hidden=!['overview','journal'].includes(activeTab);
    if(!kpiEl.hidden)renderKpis(ledger);
    renderTabs(ledger);
    const openHoldings = new Set([...bodyEl.querySelectorAll('[data-pf-details][open]')].map(detail => detail.dataset.pfDetails));
    const offsets = keepLog ? [...bodyEl.querySelectorAll('.table-wrap')].map(table => table.scrollLeft) : [];
    renderBody(ledger);
    for (const detail of bodyEl.querySelectorAll('[data-pf-details]')) detail.open = openHoldings.has(detail.dataset.pfDetails);
    bodyEl.querySelectorAll('.table-wrap').forEach((table, i) => { if (offsets[i]) table.scrollLeft = offsets[i]; });
    if (tabToFocus) tabsBarEl.querySelector('[data-pf-tab="' + tabToFocus + '"]')?.focus({preventScroll: true});
    if (accountFocused) statusBar.querySelector('#pf-account')?.focus({preventScroll: true});
  }

  async function refreshMarketAndBenchmarks({ quotesOnly = false, keepLog = false } = {}) {
    if (!ctx.valid()) return;
    if (!keepLog) renderAll();
    const revision = accountRevision;
    const snapshot = kiteSnapshot;
    const rows = portfolioInstruments(snapshot);
    const ledger = account === 'primary' ? currentLedger() : null;
    const journal = ledger?.openHoldings || [];
    const bySymbol = new Map();
    const add = row => {
      const symbol = cashQuoteSymbol(row);
      if (!symbol) return;
      const list = bySymbol.get(symbol) || [];
      list.push(row);
      bySymbol.set(symbol, list);
    };
    for (const row of [...rows, ...journal]) {
      const mark = portfolioMarks.get(portfolioKey(row));
      if (mark?.providerType === 'broker' && quoteUsable(row, mark) && Date.now() - Date.parse(mark.timestamp) <= 120000) continue;
      add(row);
    }
    const symbols = [...bySymbol.keys()];
    const windows = !quotesOnly && ledger ? collectBenchmarkWindows(ledger, todayIstDate()) : [];
    const batches = [];
    for (let i = 0; i < symbols.length; i += 25) batches.push(symbols.slice(i, i + 25));
    const fetchPrices = async () => {
      const quotes = new Map();
      for (let i = 0; i < batches.length; i += 3) {
        if (!ctx.valid() || revision !== accountRevision) return quotes;
        const batch = await Promise.allSettled(batches.slice(i, i + 3).map(symbols =>
          D.api('quotes?' + new URLSearchParams({symbols: symbols.join(',')}))));
        for (const item of batch) {
          for (const [symbol, result] of Object.entries(item.value?.results || {})) {
            if (result?.ok) quotes.set(symbol, result.data);
          }
        }
      }
      return quotes;
    };
    const benchmarks = windows.length ? D.api('portfolio-benchmarks', {method: 'POST', body: {windows}}).catch(() => null) : null;
    const quotes = await fetchPrices();
    if (!ctx.valid() || revision !== accountRevision) return;
    if (snapshot === kiteSnapshot) {
      for (const [symbol, mark] of quotes) {
        for (const row of bySymbol.get(symbol) || []) {
          const key = portfolioKey(row);
          const next = portfolioQuote(portfolioMarks.get(key), mark);
          if (next) portfolioMarks.set(key, next);
        }
      }
      kitePortfolio = pricePortfolio(kiteSnapshot, portfolioMarks);
    }
    if (account === 'primary') {
      for (const row of journal) {
        const verified = portfolioMarks.get(portfolioKey(row));
        const brokerRow = kitePortfolio?.holdings.find(candidate => portfolioKey(candidate) === portfolioKey(row));
        const price = quoteUsable(brokerRow || row, verified) ? verified.price : brokerRow?.lastPrice;
        if (Number.isFinite(price) && price > 0) ltpMap[row.symbol] = price;
      }
    }
    if (activeTab !== 'connect') renderAll(true);
    const comparison = await benchmarks;
    if (comparison && ctx.valid() && revision === accountRevision) {
      benchmarkMap = { ...benchmarkMap, ...(comparison.results || {}) };
      benchmarkMeta = {asOfNifty50: comparison.asOfNifty50 || null, asOfNifty500: comparison.asOfNifty500 || null};
      if (activeTab !== 'connect') renderAll(true);
    }
  }

  function refreshAdvancedOrders() {
    if (!kiteStatus?.connected || activeTab !== 'advanced') return;
    const revision = accountRevision;
    if (gttJob?.revision === revision) return gttJob.promise;
    const job = {revision};
    gttJob = job;
    const current = () => ctx.valid() && accountRevision === revision && kiteStatus?.connected;
    job.promise = D.api(kitePath('gtt')).then(value => {
      if (!current()) return;
      gtt = value;
      gttError = '';
    }).catch(error => {
      if (!current() || D.cancelled(error)) return;
      gttError = error.message || 'Kite GTT triggers could not be loaded.';
    }).finally(() => {
      if (gttJob === job) gttJob = null;
      if (current() && activeTab === 'advanced') renderAll(true);
    });
    return job.promise;
  }

  function refreshKiteAndSync({automatic = false} = {}) {
    const revision = accountRevision;
    if (refreshJob?.revision === revision) return refreshJob.promise;
    const current = () => ctx.valid() && revision === accountRevision;
    const job = {revision};
    refreshJob = job;
    job.promise = (async () => {
      try {
        const [gSess, status, second] = await Promise.allSettled([
          automatic ? googleState : googleSession(),
          D.api(kitePath('status')),
          account === 'primary' && !automatic ? D.api('kite/status?account=secondary') : secondaryStatus,
        ]);
        if (!current()) return;
        if (gSess.status === 'fulfilled') googleState = gSess.value;
        if (second.status === 'fulfilled' && second.value) secondaryStatus = second.value;
        if (status.status === 'rejected') throw status.reason;
        kiteStatus = status.value;
        if (account === 'secondary') secondaryStatus = kiteStatus;
        if (!kiteStatus.connected) {
          kiteSnapshot = null;
          kitePortfolio = null;
          gtt = null;
          gttError = '';
        } else {
          void refreshAdvancedOrders();
          const port = await D.api(kitePath('portfolio'));
          if (!current()) return;
          kiteSnapshot = port;
          for (const [key, mark] of Object.entries(port.marketQuotes || {})) {
            const next = portfolioQuote(portfolioMarks.get(key), mark);
            if (next) portfolioMarks.set(key, next);
          }
          kitePortfolio = pricePortfolio(kiteSnapshot, portfolioMarks);
          if (account === 'primary') {
            for (const row of [...kitePortfolio.holdings, ...kitePortfolio.positionsNet]) {
              if (row.exchange === 'NSE' && row.symbol && row.lastPrice > 0) ltpMap[row.symbol] = row.lastPrice;
            }
            const synced = syncZerodhaOrdersToLedger(port.orders || []);
            if (synced.addedCount > 0) {
              autoSyncedBanner = `${synced.addedCount} Kite orders added to the journal`;
              noticeEl.innerHTML = U.note(autoSyncedBanner);
            }
          }
        }
        portfolioError = '';
      } catch (err) {
        if (!current() || D.cancelled(err)) return;
        if (err?.status === 401 && kiteStatus) {
          kiteStatus.connected = false;
          kiteSnapshot = null;
          kitePortfolio = null;
        }
        portfolioError = err?.message || 'Kite refresh did not finish.';
      } finally {
        if (current()) {
          const wasChecking = kiteChecking;
          kiteChecking = false;
          if (activeTab !== 'connect' || wasChecking) renderAll(true);
          else renderStatusBar();
        }
      }
      if (current() && activeTab !== 'connect') {
        await Promise.all([
          refreshMarketAndBenchmarks({quotesOnly: automatic, keepLog: true}),
          activeTab === 'advanced' ? gttJob?.promise : null,
        ]);
      }
    })().finally(() => {
      if (refreshJob === job) refreshJob = null;
    });
    return job.promise;
  }

  root.querySelector('#pf-toggle-log').onclick = () => {
    logDrawerOpen = !logDrawerOpen;
    renderLogPanel();
  };
  root.querySelector('#pf-buy-sell').onclick = () =>
    openKiteOrderTicket({ symbol: D.symbolValue() || 'RELIANCE' });
  root.querySelector('#pf-sync-all').onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Refreshing…';
    try { await refreshKiteAndSync(); } finally {
      button.disabled = false;
      button.textContent = 'Refresh';
    }
  };
  root.querySelector('#pf-export-csv').onclick = () => {
    const ledger = currentLedger();
    if (!ledger.closedTrades.length && !ledger.openLots.length) {
      U.toast('No trades in journal to export yet.');
      return;
    }
    U.download(`samatva-portfolio-journal-${todayIstDate()}.csv`, formatJournalCsv(ledger), 'text/csv;charset=utf-8');
  };

  const onCloudSynced = () => {
    if (!ctx.valid()) {
      window.removeEventListener('samatva-cloud-synced', onCloudSynced);
      return;
    }
    if (account === 'primary' && activeTab !== 'connect') refreshMarketAndBenchmarks({keepLog:true});
  };
  const onAccountChange = (ev) => {
    if (!ctx.valid()) {
      window.removeEventListener('equora-account-change', onAccountChange);
      return;
    }
    googleState = { user: ev?.detail?.user || null };
    renderStatusBar();
  };
  window.addEventListener('samatva-cloud-synced', onCloudSynced);
  window.addEventListener('equora-account-change', onAccountChange);

  renderAll();
  const poll = () => {
    if (!document.hidden && ctx.valid() && activeTab !== 'connect') {
      void refreshKiteAndSync({ automatic: true });
    }
  };
  const timer = setInterval(poll, 20000);
  document.addEventListener('visibilitychange', poll);
  ctx.cleanup(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', poll);
    window.removeEventListener('samatva-cloud-synced', onCloudSynced);
    window.removeEventListener('equora-account-change', onAccountChange);
  });
  await refreshKiteAndSync();
}
