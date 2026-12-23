import * as U from '/ui.js';
import {openKiteOrderTicket} from '/zerodha-trade.js';

const kiteOrders = 'https://kite.zerodha.com/orders';
const kiteGtt = 'https://kite.zerodha.com/orders/gtt';
const presets = {
  sl: {orderType: 'SL'},
  slm: {orderType: 'SL-M'},
  amo: {variety: 'amo', orderType: 'LIMIT'},
  co: {variety: 'co', orderType: 'MARKET', product: 'MIS'},
};
const money = value => Number.isFinite(value) && value > 0 ? U.money(value) : '—';
const statusBadge = state => U.raw(U.tag(
  String(state || 'Unknown').replaceAll('_', ' '),
  /COMPLETE|ACTIVE|TRIGGERED/i.test(state) ? 'green' : /REJECT|CANCEL|FAILED|DISABLED|EXPIRED/i.test(state) ? 'red' : 'amber',
));

export function renderAdvancedOrders(root, {account, checking, connected, portfolio, portfolioError, gtt, gttError, loading, connect, symbol}) {
  const nativeLink = (url, label) => `<a class="button" href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  const prep = account === 'primary' ? `
    <button type="button" data-advanced-ticket="sl">Stop-limit</button>
    <button type="button" data-advanced-ticket="slm">Stop-market</button>
    <button type="button" data-advanced-ticket="amo">After-market</button>
    <button type="button" data-advanced-ticket="co">Cover order</button>` : '';
  const actions = `<div class="pad">
    <div class="actions">${prep}${nativeLink(kiteGtt, 'Manage GTT / OCO in Kite')}${nativeLink(kiteOrders, 'Kite order book')}</div>
    <p class="small muted">${account === 'primary' ? 'Review and confirm tickets in Zerodha Kite.' : 'Use the secondary account in Kite to manage its orders.'}</p>
  </div>`;
  root.innerHTML = U.card('Advanced orders', actions);

  for (const button of root.querySelectorAll('[data-advanced-ticket]')) {
    button.onclick = () => openKiteOrderTicket({symbol, ...presets[button.dataset.advancedTicket]});
  }
  const results = document.createElement('div');
  results.className = 'section';
  root.append(results);
  if (!connected) {
    results.innerHTML = checking ? U.loading('Checking Zerodha connection…') : U.card('Zerodha connection', `
      <div class="pad">
        <p>Connect this account to see its stop orders and GTT triggers.</p>
        <button type="button" data-advanced-connect>Connect Zerodha</button>
      </div>`);
    const button = results.querySelector('[data-advanced-connect]');
    if (button) button.onclick = connect;
    return;
  }

  const today = (portfolio?.orders || []).filter(order =>
    /^(SL|SL-M)$/i.test(order.orderType) || order.parentOrderId || (order.variety && order.variety.toLowerCase() !== 'regular'));
  const orderLabel = order => ({amo: 'AMO', co: 'Cover', iceberg: 'Iceberg', auction: 'Auction'}[order.variety] || (order.variety === 'regular' ? '' : order.variety));
  const dayBody = today.length ? U.table(
    ['Time', 'Instrument', 'Side', 'Type', 'Product', 'Filled / Qty', 'Trigger', 'Price', 'Status'],
    today.map(order => [
      String(order.timestamp || '').slice(11, 19) || '—',
      order.exchange + ':' + order.symbol, order.side,
      [orderLabel(order), order.orderType].filter(Boolean).join(' · '),
      [order.product, order.validity].filter(Boolean).join(' · '), order.filledQty + ' / ' + order.qty,
      money(order.triggerPrice), money(order.price), statusBadge(order.status),
    ]),
  ) : portfolioError || portfolio?.ordersUnavailable
    ? U.note(portfolioError || 'Kite’s order book could not be loaded.', true)
    : portfolio ? U.empty('No advanced orders in today’s Kite order book.') : U.loading('Loading today’s Kite orders…');

  const triggers = [...(gtt?.items || [])].sort((a, b) =>
    Number(b.state === 'active') - Number(a.state === 'active') || String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const legs = triggers.flatMap(order => (order.legs.length ? order.legs : [{}]).map((leg, i) => [
    order.exchange + ':' + order.symbol,
    order.type === 'two-leg' ? 'OCO · ' + (i + 1) + '/' + order.legs.length : 'GTT',
    leg.side || '—', money(leg.trigger), money(leg.price), U.num(leg.quantity, 0),
    statusBadge(leg.result || order.state), String(order.expiresAt || '').slice(0, 10) || '—',
  ]));
  const gttBody = (gttError ? U.note(gttError, true) : '') + (legs.length ? U.table(
    ['Instrument', 'Trigger type', 'Side', 'Trigger', 'Limit', 'Qty', 'Status', 'Expires'], legs,
  ) : loading ? U.loading('Loading Kite GTT triggers…')
    : gtt ? U.empty('Kite returned no GTT or OCO triggers for this account.') : '');

  results.innerHTML = U.card('GTT & OCO', gttBody || U.loading('Loading Kite GTT triggers…'),
    gtt?.fetchedAt ? 'Synced ' + U.time(gtt.fetchedAt) : '') +
    '<div class="section">' + U.card('Today’s advanced orders', dayBody) + '</div>';
}

