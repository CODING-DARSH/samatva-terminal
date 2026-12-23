import * as D from '/data.js';
import * as U from '/ui.js';
import { openKiteOrderTicket, readStoredKiteKey, saveStoredKiteKey } from '/zerodha-trade.js';

const moneyInr = (v) => (typeof v === 'number' && Number.isFinite(v) ? '₹' + U.num(v, 2) : '—');
const pnlHtml = (v, unit = '') => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  const cls = v > 0 ? 'positive' : v < 0 ? 'negative' : 'muted';
  return U.raw(`<span class="${cls}">${v > 0 ? '+' : v < 0 ? '-' : ''}₹${U.num(Math.abs(v), 2)}${U.esc(unit)}</span>`);
};

export function renderZerodhaConnectCard(connHost, { status, account = 'primary', reqTokenFromUrl = '', isValid = () => true, onConnected, onDisconnected } = {}) {
  const secondary = account === 'secondary';
  const path = (action) => 'kite/' + action + (secondary ? '?account=secondary' : '');
  const keyName = 'samatva:kite-secondary-key';
  let savedKey = status?.publisherApiKey || '';
  if (!savedKey) {
    try { savedKey = secondary ? sessionStorage.getItem(keyName) || '' : readStoredKiteKey(); } catch {}
  }
  const rememberKey = (value) => {
    const clean = String(value || '').trim();
    if (!secondary) return saveStoredKiteKey(clean);
    try { if (/^[A-Za-z0-9]{8,64}$/.test(clean)) sessionStorage.setItem(keyName, clean); } catch {}
    return clean;
  };
  if (status?.connected) {
    connHost.innerHTML = U.card(
      'Zerodha Account Connected',
      `<div class="pad actions">
        <span class="pill green">Connected · ${U.esc(status.userName || status.userId || 'Zerodha')} (${U.esc(status.userId || '')})</span>
        <span class="small muted">Auto-expires ${U.esc(U.time(status.expiresAt))}</span>
        <button type="button" id="kite-disconnect">Disconnect</button>
        <div id="kite-disconnect-msg" role="status"></div>
      </div>
      <p class="small muted">Live holdings, positions, orders, and margins are read-only via your Personal Kite token sealed in an HttpOnly encrypted browser cookie (never shared with other visitors).</p>`,
    );
    connHost.querySelector('#kite-disconnect').onclick = async () => {
      try {
        await D.api(path('disconnect'), { method: 'POST' });
        if (!isValid()) return;
        const nextStatus = { ...status, connected: false, userId: null, userName: null };
        renderZerodhaConnectCard(connHost, { status: nextStatus, account, reqTokenFromUrl, isValid, onConnected, onDisconnected });
        U.toast('Zerodha session disconnected.');
        if (onDisconnected) await onDisconnected(nextStatus);
      } catch (err) {
        if (isValid()) connHost.querySelector('#kite-disconnect-msg').innerHTML = U.error(err);
      }
    };
    return;
  }

  connHost.innerHTML = U.card(
    secondary ? 'Add a second Zerodha account' : 'Connect Zerodha',
    `<div class="pad">
      ${status?.oauthEnabled ? '<p><button type="button" class="primary" id="kite-oauth-btn">One-Click Sign in with Zerodha Kite ↗</button></p>' : ''}
      <p>${secondary ? 'Use the secondary account’s Kite Connect app. Its holdings and positions get their own view.' : 'Enter your Kite Connect API key, then open Kite Login or paste your daily access token.'} ${U.link('Kite developer console', 'https://developers.kite.trade').html}</p>
      <form id="kite-personal-form" class="kite-personal-form" style="margin-top:10px">
        <div class="kite-form-grid">
          <label>Kite API Key
            <input name="apiKey" value="${U.esc(savedKey)}" maxlength="64" required placeholder="e.g. abc123xyz456" autocomplete="off">
          </label>
          <label>Request Token (auto-filled on Open Kite Login)
            <input name="requestToken" value="${U.esc(reqTokenFromUrl)}" maxlength="128" placeholder="Auto-filled or paste ?request_token=..." autocomplete="off">
          </label>
          <label>API Secret (exchanged once, never stored)
            <input name="apiSecret" type="password" maxlength="128" placeholder="Optional if using access_token" autocomplete="off">
          </label>
          <label>Or Daily Access Token
            <input name="accessToken" type="password" maxlength="128" placeholder="Optional direct access_token" autocomplete="off">
          </label>
        </div>
        <div class="actions kite-conn-actions">
          ${secondary ? '' : '<button type="button" id="kite-save-pub">Save key for trade tickets</button>'}
          <button type="button" id="kite-launch-login">Open Kite Login ↗</button>
          <button type="submit" class="primary">Verify &amp; Sync Holdings</button>
        </div>
      </form>
      <p class="small muted kite-callback-note" style="margin-top:8px">Registered Callback URL (set in your developers.kite.trade app): <code class="kite-cb-url">${U.esc(status?.callback || location.origin + '/api/v2/kite/callback')}</code> · API Secret is used strictly for the one-time SHA-256 handshake on our Cloudflare edge worker and immediately discarded.</p>
      <div id="kite-connect-msg" role="status"></div>
    </div>`,
  );

  const form = connHost.querySelector('#kite-personal-form');
  const msg = connHost.querySelector('#kite-connect-msg');
  if (status?.oauthEnabled) {
    connHost.querySelector('#kite-oauth-btn').onclick = async () => {
      const res = await D.api('kite/connect', { method: 'POST' });
      if (res?.url) location.assign(res.url);
    };
  }
  const saveButton = connHost.querySelector('#kite-save-pub');
  if (saveButton) saveButton.onclick = () => {
    const k = saveStoredKiteKey(form.elements.apiKey.value);
    msg.innerHTML = k
      ? U.note('Saved Kite Publisher API Key in this browser. Buy/Sell tickets on Charts, Breakout Radar & ORACLE are now active!')
      : U.note('Enter your Kite api_key first.', true);
  };
  connHost.querySelector('#kite-launch-login').onclick = () => {
    const k = rememberKey(form.elements.apiKey.value);
    if (!/^[A-Za-z0-9]{8,64}$/.test(k)) {
      msg.innerHTML = U.note('Enter your 8–64 char Kite API Key first, then click Open Kite Login.', true);
      return;
    }
    const query = new URLSearchParams({ v: '3', api_key: k });
    if (secondary) query.set('redirect_params', 'account=secondary');
    try { sessionStorage.setItem('samatva:kite-login-account', account); } catch {}
    location.assign('https://kite.zerodha.com/connect/login?' + query);
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const apiKey = rememberKey(form.elements.apiKey.value);
    const requestToken = form.elements.requestToken.value.trim();
    const apiSecret = form.elements.apiSecret.value.trim();
    const accessToken = form.elements.accessToken.value.trim();
    msg.innerHTML = U.loading('Authenticating Zerodha Kite session…');
    try {
      const res = await D.api(path('connect-session'), {
        method: 'POST',
        body: { apiKey, requestToken, apiSecret, accessToken },
      });
      form.elements.apiSecret.value = '';
      form.elements.accessToken.value = '';
      if (!isValid()) return;
      const nextStatus = { ...status, ...res, connected: true };
      renderZerodhaConnectCard(connHost, { status: nextStatus, account, reqTokenFromUrl: '', isValid, onConnected, onDisconnected });
      if (onConnected) await onConnected(nextStatus);
    } catch (err) {
      if (isValid()) msg.innerHTML = U.error(err);
    }
  };
}

export async function zerodhaDesk(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const notice = params.get('kite');
  const reqTokenFromUrl = params.get('request_token') || '';
  const root = ctx.root;

  root.innerHTML =
    U.head(
      'Zerodha · Portfolio & Trade',
      'Place zero-fee Buy/Sell orders via Zerodha Kite and view your live Zerodha holdings, net/day positions, orders, and cash margins inside Samatva.',
      '<button type="button" class="primary" id="kite-new-order">Buy / Sell Ticket ↗</button><button type="button" id="kite-refresh-all">Refresh Portfolio</button>',
      'Broker Integration · ₹0 Fee',
    ) +
    '<div id="kite-notice"></div>' +
    '<div id="kite-conn-card">' + U.loading('Checking Zerodha Kite connection…') + '</div>' +
    '<div class="section" id="kite-portfolio-host"></div>';

  const noticeHost = root.querySelector('#kite-notice');
  const connHost = root.querySelector('#kite-conn-card');
  const portHost = root.querySelector('#kite-portfolio-host');

  if (notice === 'connected') noticeHost.innerHTML = U.note('Zerodha Kite session connected and sealed in your browser cookie.');
  else if (notice === 'token-ready' && reqTokenFromUrl) noticeHost.innerHTML = U.note('Request Token captured automatically from Zerodha! Enter your API Secret below and click Verify & Sync Holdings.');
  else if (notice && notice !== 'connected') noticeHost.innerHTML = U.note(`Zerodha sign-in returned: ${notice}. Retry below.`, true);

  root.querySelector('#kite-new-order').onclick = () => openKiteOrderTicket({ symbol: D.symbolValue() || 'RELIANCE' });

  let activeTab = 'holdings';
  let status = null;
  let portfolio = null;

  function renderPortfolio() {
    if (!status?.connected) {
      portHost.innerHTML = '';
      return;
    }
    if (!portfolio) {
      portHost.innerHTML = U.loading('Fetching live Zerodha holdings, positions, orders & funds…');
      return;
    }
    const s = portfolio.summary || {};
    const pnlCls = (v) => (v > 0 ? 'positive' : v < 0 ? 'negative' : '');
    const signedPct = (v) => (Number.isFinite(v) ? ` (${v > 0 ? '+' : ''}${U.num(v, 2)}%)` : '');

    const kpis = `
      <div class="oracle-kpi-grid">
        <div class="kpi">
          <small>Holdings Current Value</small>
          <strong class="num">${moneyInr(s.currentValue)}</strong>
          <span>Invested ${moneyInr(s.invested)} · ${U.num(s.holdingsCount || 0, 0)} stocks</span>
        </div>
        <div class="kpi">
          <small>Holdings Total P&amp;L</small>
          <strong class="num ${pnlCls(s.holdingsPnl)}">${pnlHtml(s.holdingsPnl).html}${U.esc(signedPct(s.holdingsPnlPct))}</strong>
          <span>Day P&amp;L: <span class="${pnlCls(s.holdingsDayPnl)}">${pnlHtml(s.holdingsDayPnl).html}</span></span>
        </div>
        <div class="kpi">
          <small>Open / Net Positions M2M</small>
          <strong class="num ${pnlCls(s.positionsPnl)}">${pnlHtml(s.positionsPnl).html}</strong>
          <span>${U.num(s.openPositionsCount || 0, 0)} open · Unrealised ${pnlHtml(s.unrealised).html} · Realised ${pnlHtml(s.realised).html}</span>
        </div>
        <div class="kpi">
          <small>Available Equity Cash</small>
          <strong class="num">${moneyInr(s.availableCash)}</strong>
          <span>Margin utilised ${moneyInr(s.usedMargin)} · Updated ${U.esc(U.time(portfolio.fetchedAt))}</span>
        </div>
      </div>
    `;

    const tabs = `
      <nav class="flow-nav" aria-label="Zerodha portfolio sections">
        <button type="button" data-z-tab="holdings" aria-pressed="${activeTab === 'holdings'}">Holdings (${portfolio.holdings.length})</button>
        <button type="button" data-z-tab="net" aria-pressed="${activeTab === 'net'}">Net Positions (${portfolio.positionsNet.length})</button>
        <button type="button" data-z-tab="day" aria-pressed="${activeTab === 'day'}">Day Positions (${portfolio.positionsDay.length})</button>
        <button type="button" data-z-tab="orders" aria-pressed="${activeTab === 'orders'}">Today's Orders (${portfolio.orders.length})</button>
      </nav>
    `;

    let tableHtml = '';
    if (activeTab === 'holdings') {
      tableHtml = portfolio.holdings.length
        ? U.table(
            ['Symbol', 'Qty', 'Avg Price', 'LTP', 'Day Chg', 'Total P&L', 'P&L %', 'Cur Value', 'Trade'],
            portfolio.holdings.map((h) => [
              U.symLink(h.symbol),
              U.num(h.qty, 0) + (h.t1Qty ? ` (+${h.t1Qty} T1)` : ''),
              moneyInr(h.avgPrice),
              moneyInr(h.lastPrice),
              U.pctTone(h.dayChangePct),
              pnlHtml(h.pnl),
              U.pctTone(h.pnlPct),
              moneyInr(h.currentValue),
              U.raw(
                `<span class="actions"><button type="button" class="chip positive" data-trade-sym="${U.esc(h.symbol)}" data-trade-ex="${U.esc(h.exchange)}" data-trade-side="BUY" data-trade-qty="1" data-trade-px="${h.lastPrice}">+ Buy</button><button type="button" class="chip negative" data-trade-sym="${U.esc(h.symbol)}" data-trade-ex="${U.esc(h.exchange)}" data-trade-side="SELL" data-trade-qty="${Math.max(1, h.qty)}" data-trade-px="${h.lastPrice}">Sell</button></span>`,
              ),
            ]),
          )
        : U.empty('No DEMAT equity holdings found in your connected Zerodha account.');
    } else if (activeTab === 'net' || activeTab === 'day') {
      const list = activeTab === 'net' ? portfolio.positionsNet : portfolio.positionsDay;
      tableHtml = list.length
        ? U.table(
            ['Instrument', 'Prod', 'Net Qty', 'Avg Price', 'LTP', 'Unrealised', 'M2M P&L', 'Trade'],
            list.map((p) => [
              U.symLink(p.symbol),
              p.product,
              U.num(p.qty, 0),
              moneyInr(p.avgPrice),
              moneyInr(p.lastPrice),
              pnlHtml(p.unrealised),
              pnlHtml(p.m2m),
              U.raw(
                p.qty !== 0
                  ? `<button type="button" class="chip ${p.qty > 0 ? 'negative' : 'positive'}" data-trade-sym="${U.esc(p.symbol)}" data-trade-ex="${U.esc(p.exchange)}" data-trade-prod="${U.esc(p.product)}" data-trade-side="${p.qty > 0 ? 'SELL' : 'BUY'}" data-trade-qty="${Math.abs(p.qty)}" data-trade-px="${p.lastPrice}">Exit</button>`
                  : `<button type="button" class="chip" data-trade-sym="${U.esc(p.symbol)}" data-trade-ex="${U.esc(p.exchange)}" data-trade-prod="${U.esc(p.product)}" data-trade-side="BUY" data-trade-qty="1" data-trade-px="${p.lastPrice}">Re-enter</button>`,
              ),
            ]),
          )
        : U.empty(`No ${activeTab} positions active for this trading session.`);
    } else {
      tableHtml = portfolio.orders.length
        ? U.table(
            ['Time', 'Symbol', 'Side', 'Prod', 'Type', 'Qty', 'Price', 'Status'],
            portfolio.orders.map((o) => [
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
        : U.empty('No orders placed today in your Zerodha account.');
    }

    portHost.innerHTML = U.card('Live Zerodha Account Snapshot', kpis + tabs + tableHtml, portfolio.user?.userId || 'Kite Personal');

    for (const btn of portHost.querySelectorAll('[data-z-tab]')) {
      btn.onclick = () => {
        activeTab = btn.dataset.zTab;
        renderPortfolio();
      };
    }
    for (const btn of portHost.querySelectorAll('[data-trade-sym]')) {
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
  }

  function renderConn() {
    renderZerodhaConnectCard(connHost, {
      status,
      reqTokenFromUrl,
      isValid: () => ctx.valid(),
      onConnected: async (nextStatus) => {
        status = nextStatus;
        await loadPortfolio();
      },
      onDisconnected: async (nextStatus) => {
        status = nextStatus;
        portfolio = null;
        renderPortfolio();
      },
    });
  }

  async function loadPortfolio() {
    if (!status?.connected) return;
    portfolio = null;
    renderPortfolio();
    try {
      const data = await D.api('kite/portfolio');
      if (!ctx.valid()) return;
      portfolio = data;
      renderPortfolio();
    } catch (err) {
      if (!ctx.valid()) return;
      if (err.status === 401) {
        status.connected = false;
        renderConn();
      }
      portHost.innerHTML = U.card('Live Zerodha Account Snapshot', U.error(err));
    }
  }

  async function init() {
    try {
      status = await D.api('kite/status');
      if (!ctx.valid()) return;
      renderConn();
      if (status.connected) await loadPortfolio();
    } catch (err) {
      if (ctx.valid()) connHost.innerHTML = U.error(err);
    }
  }

  root.querySelector('#kite-refresh-all').onclick = async () => {
    await init();
  };

  await init();
}
