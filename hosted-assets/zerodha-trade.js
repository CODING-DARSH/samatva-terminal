import * as D from '/data.js';
import * as U from '/ui.js';
import { estimateLegCharges } from '/portfolio-ledger.js';

const KEY_STORAGE = 'samatva:kite-api-key';
const KITE_BASKET_URL = 'https://kite.zerodha.com/connect/basket';

let cachedStatusKey = '';

export function readStoredKiteKey() {
  try {
    return (localStorage.getItem(KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveStoredKiteKey(key) {
  const clean = String(key || '').trim();
  try {
    if (clean) localStorage.setItem(KEY_STORAGE, clean);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {}
  return clean;
}

export async function resolvePublisherKey() {
  const local = readStoredKiteKey();
  if (local) return local;
  if (cachedStatusKey) return cachedStatusKey;
  try {
    const st = await D.api('kite/status');
    if (st?.publisherApiKey) {
      cachedStatusKey = String(st.publisherApiKey).trim();
      return cachedStatusKey;
    }
  } catch {}
  return '';
}

function parseExchangeAndSymbol(rawSym, fallbackEx = 'NSE') {
  const s = String(rawSym || 'RELIANCE').trim().toUpperCase();
  if (s.includes(':')) {
    const [ex, sym] = s.split(':', 2);
    return { exchange: ['NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'CDS'].includes(ex) ? ex : fallbackEx, symbol: sym || 'RELIANCE' };
  }
  return { exchange: fallbackEx, symbol: s };
}

function ensureDialog() {
  let dlg = document.getElementById('samatva-kite-order-dialog');
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'samatva-kite-order-dialog';
  dlg.className = 'chart-library kite-order-dialog';
  dlg.setAttribute('aria-labelledby', 'kite-order-title');
  dlg.innerHTML = `
    <div class="chart-library-head">
      <h2 id="kite-order-title">Zerodha Kite Order Ticket</h2>
      <form method="dialog"><button aria-label="Close order ticket">×</button></form>
    </div>
    <p class="small muted kite-ticket-sub"></p>
    <form id="samatva-kite-ticket-form" class="kite-ticket-form">
      <div class="kite-side-toggle" role="group" aria-label="Order side">
        <button type="button" data-kite-side="BUY" aria-pressed="true">BUY</button>
        <button type="button" data-kite-side="SELL" aria-pressed="false">SELL</button>
      </div>
      <div class="kite-ticket-grid">
        <label>Exchange
          <select name="exchange">
            <option value="NSE">NSE</option>
            <option value="BSE">BSE</option>
            <option value="NFO">NFO</option>
            <option value="BFO">BFO</option>
            <option value="MCX">MCX</option>
            <option value="CDS">CDS</option>
          </select>
        </label>
        <label>Trading Symbol
          <input name="tradingsymbol" required maxlength="40" autocomplete="off" style="text-transform:uppercase">
        </label>
        <label>Product
          <select name="product">
            <option value="CNC">CNC (Delivery / Positional)</option>
            <option value="MIS">MIS (Intraday)</option>
            <option value="NRML">NRML (F&amp;O Overnight)</option>
          </select>
        </label>
        <label>Order variety
          <select name="variety">
            <option value="regular">Regular</option>
            <option value="amo">After-market (AMO)</option>
            <option value="co">Cover order (CO)</option>
          </select>
        </label>
        <label>Order Type
          <select name="order_type">
            <option value="LIMIT">LIMIT</option>
            <option value="MARKET">MARKET</option>
            <option value="SL">SL (Stop-Limit)</option>
            <option value="SL-M">SL-M (Stop-Market)</option>
          </select>
        </label>
        <label>Quantity
          <input name="quantity" type="number" min="1" step="1" value="1" required>
        </label>
        <label data-kite-price-wrap>Price (₹)
          <input name="price" type="number" min="0.01" step="0.01" placeholder="Market">
        </label>
        <label data-kite-trig-wrap hidden>Trigger Price (₹)
          <input name="trigger_price" type="number" min="0.01" step="0.01">
        </label>
      </div>
      <div class="kite-ticket-estimate">
        <span>Est. Capital: <strong id="kite-est-val" class="num">—</strong></span>
        <span class="small muted">₹0 Samatva fee · Executes directly in Zerodha</span>
      </div>
      <details class="kite-key-box" id="kite-key-details">
        <summary>Zerodha Publisher API Key <span id="kite-key-badge" class="pill"></span></summary>
        <div class="kite-key-body">
          <label>Free Kite Publisher / Personal API Key · <a href="https://developers.kite.trade" target="_blank" rel="noopener noreferrer">developers.kite.trade ↗</a>
            <input name="api_key" maxlength="64" placeholder="Paste your free Kite api_key" autocomplete="off" spellcheck="false">
          </label>
          <p class="small muted">Saved in this browser (and synced when Google-signed-in). Shares settle directly in your Zerodha Kite &amp; CDSL Demat account.</p>
        </div>
      </details>
      <div class="kite-ticket-actions">
        <label class="kite-journal-chk"><input type="checkbox" name="logLocal"> Save a ticket note</label>
        <div class="actions">
          <button type="button" data-kite-cancel>Cancel</button>
          <button type="submit" class="primary" id="kite-submit-btn">Review in Zerodha Kite ↗</button>
        </div>
      </div>
    </form>
  `;
  document.body.appendChild(dlg);

  const form = dlg.querySelector('#samatva-kite-ticket-form');
  const sideButtons = [...dlg.querySelectorAll('[data-kite-side]')];
  let currentSide = 'BUY';

  const syncFields = () => {
    const cover = form.elements.variety.value === 'co';
    const optionsContract = ['NFO','BFO'].includes(form.elements.exchange.value) && /(?:CE|PE)$/.test(form.elements.tradingsymbol.value.toUpperCase());
    for (const option of form.elements.order_type.options) {
      option.disabled = (cover && ['SL','SL-M'].includes(option.value)) || (optionsContract && option.value === 'SL-M');
    }
    if (form.elements.order_type.selectedOptions[0]?.disabled) form.elements.order_type.value = cover ? 'LIMIT' : 'SL';
    if (cover) form.elements.product.value = 'MIS';
    form.elements.product.disabled = cover;
    const ot = form.elements.order_type.value;
    const needsPrice = ot === 'LIMIT' || ot === 'SL';
    const needsTrig = cover || ot === 'SL' || ot === 'SL-M';
    form.querySelector('[data-kite-price-wrap]').hidden = !needsPrice;
    form.elements.price.disabled = !needsPrice;
    form.elements.price.required = needsPrice;
    form.querySelector('[data-kite-trig-wrap]').hidden = !needsTrig;
    form.elements.trigger_price.disabled = !needsTrig;
    form.elements.trigger_price.required = needsTrig;

    const qty = Math.max(0, Number(form.elements.quantity.value) || 0);
    const px = Number(form.elements.price.value) || Number(form.dataset.refPrice) || 0;
    const chg = qty > 0 && px > 0 ? estimateLegCharges({ side: currentSide, product: form.elements.product.value, qty, price: px }) : null;
    const est = qty > 0 && px > 0 ? `${U.money(qty * px)} (est. fees ₹${U.num(chg?.total || 0, 2)})` : '—';
    dlg.querySelector('#kite-est-val').textContent = est;

    const subBtn = dlg.querySelector('#kite-submit-btn');
    subBtn.textContent = `Review ${currentSide.toLowerCase()} in Kite ↗`;
    subBtn.className = currentSide === 'BUY' ? 'primary kite-buy-btn' : 'primary kite-sell-btn';

    const k = form.elements.api_key.value.trim();
    const badge = dlg.querySelector('#kite-key-badge');
    badge.textContent = k ? 'Configured' : 'Required once';
    badge.className = 'pill ' + (k ? 'green' : 'amber');
  };

  const setSide = (side) => {
    currentSide = side === 'SELL' ? 'SELL' : 'BUY';
    for (const b of sideButtons) {
      b.setAttribute('aria-pressed', String(b.dataset.kiteSide === currentSide));
    }
    syncFields();
  };

  for (const b of sideButtons) {
    b.onclick = () => setSide(b.dataset.kiteSide);
  }
  form.addEventListener('input', syncFields);
  form.addEventListener('change', syncFields);
  dlg.querySelector('[data-kite-cancel]').onclick = () => dlg.close();
  dlg._setSide = setSide;
  dlg._syncFields = syncFields;

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const apiKey = saveStoredKiteKey(form.elements.api_key.value);
    if (!/^[A-Za-z0-9]{8,64}$/.test(apiKey)) {
      dlg.querySelector('#kite-key-details').open = true;
      form.elements.api_key.focus();
      U.toast('Paste your free Kite API key from developers.kite.trade to route orders to Zerodha.');
      return;
    }
    const symbol = form.elements.tradingsymbol.value.trim().toUpperCase();
    const exchange = form.elements.exchange.value;
    const qty = Math.max(1, Math.round(Number(form.elements.quantity.value) || 1));
    const orderType = form.elements.order_type.value;
    const variety = form.elements.variety.value;
    const product = form.elements.product.value;
    const price = Number(form.elements.price.value);
    const triggerPrice = Number(form.elements.trigger_price.value);

    if (orderType === 'SL' && (currentSide === 'BUY' ? price < triggerPrice : price > triggerPrice)) {
      U.toast('The buy limit must be at or above the trigger. The sell limit must be at or below it.');
      form.elements.price.focus();
      return;
    }
    if (variety === 'co' && orderType === 'LIMIT' && (currentSide === 'BUY' ? triggerPrice >= price : triggerPrice <= price)) {
      U.toast('Set the cover stop below a buy limit or above a sell limit.');
      form.elements.trigger_price.focus();
      return;
    }

    const item = {
      variety,
      tradingsymbol: symbol,
      exchange,
      transaction_type: currentSide,
      order_type: orderType,
      product,
      quantity: qty,
      readonly: false,
    };
    if ((orderType === 'LIMIT' || orderType === 'SL') && Number.isFinite(price) && price > 0) {
      item.price = Number(price.toFixed(2));
    }
    if ((variety === 'co' || orderType === 'SL' || orderType === 'SL-M') && Number.isFinite(triggerPrice) && triggerPrice > 0) {
      item.trigger_price = Number(triggerPrice.toFixed(2));
    }

    if (form.elements.logLocal.checked) {
      const notes = Array.isArray(D.workspace?.notes) ? D.workspace.notes : [];
      const refPx = Number.isFinite(price) && price > 0 ? price : Number(form.dataset.refPrice) || 0;
      D.save({
        notes: [
          {
            id: crypto.randomUUID(),
            symbol,
            text: `Zerodha ${currentSide} ticket (${product} ${orderType}, ${qty} sh${refPx > 0 ? ' @ ₹' + refPx.toFixed(2) : ''}) prepared in Samatva`,
            createdAt: new Date().toISOString(),
          },
          ...notes,
        ].slice(0, 200),
      }).catch(() => {});
    }

    const poster = document.createElement('form');
    poster.method = 'POST';
    poster.action = KITE_BASKET_URL;
    poster.target = '_blank';
    poster.rel = 'noopener noreferrer';
    poster.hidden = true;
    const keyInput = document.createElement('input');
    keyInput.type = 'hidden';
    keyInput.name = 'api_key';
    keyInput.value = apiKey;
    const dataInput = document.createElement('input');
    dataInput.type = 'hidden';
    dataInput.name = 'data';
    dataInput.value = JSON.stringify([item]);
    poster.append(keyInput, dataInput);
    document.body.appendChild(poster);
    poster.submit();
    setTimeout(() => poster.remove(), 1200);
    dlg.close();
    U.toast(`Opened Zerodha Kite checkout for ${currentSide} ${qty} ${symbol}.`);
  };

  return dlg;
}

export async function openKiteOrderTicket(opts = {}) {
  const dlg = ensureDialog();
  const form = dlg.querySelector('#samatva-kite-ticket-form');
  const { exchange, symbol } = parseExchangeAndSymbol(opts.symbol || 'RELIANCE', opts.exchange || 'NSE');
  form.elements.exchange.value = exchange;
  form.elements.tradingsymbol.value = symbol;
  form.elements.variety.value = opts.variety || 'regular';
  form.elements.product.value = opts.product || 'CNC';
  form.elements.logLocal.checked = false;
  form.elements.order_type.value = opts.orderType || (Number.isFinite(Number(opts.price)) && Number(opts.price) > 0 ? 'LIMIT' : 'MARKET');
  form.elements.quantity.value = String(Math.max(1, Math.round(Number(opts.qty) || 1)));
  form.elements.price.value = Number.isFinite(Number(opts.price)) && Number(opts.price) > 0 ? String(Number(Number(opts.price).toFixed(2))) : '';
  form.elements.trigger_price.value = Number.isFinite(Number(opts.triggerPrice)) && Number(opts.triggerPrice) > 0 ? String(Number(Number(opts.triggerPrice).toFixed(2))) : '';
  form.dataset.refPrice = String(Number(opts.price) || Number(opts.refPrice) || 0);

  const sub = dlg.querySelector('.kite-ticket-sub');
  const detailsParts = [];
  if (opts.label) detailsParts.push(opts.label);
  if (Number.isFinite(Number(opts.stoploss)) && Number(opts.stoploss) > 0) detailsParts.push(`Model SL ₹${U.num(Number(opts.stoploss), 2)}`);
  if (Number.isFinite(Number(opts.target)) && Number(opts.target) > 0) detailsParts.push(`T1/T2 ₹${U.num(Number(opts.target), 2)}`);
  sub.textContent = detailsParts.length ? detailsParts.join(' · ') : 'Review parameters and submit straight to your Zerodha Kite confirmation popup.';

  const pubKey = await resolvePublisherKey();
  form.elements.api_key.value = pubKey;
  dlg.querySelector('#kite-key-details').open = !pubKey;
  dlg._setSide(opts.side || 'BUY');
  dlg._syncFields();
  dlg.showModal();
}
