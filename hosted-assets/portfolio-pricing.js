const minute = 60000;
const indiaOffset = 19800000;
const day = 86400000;
const validPrice = (value) => Number.isFinite(value) && value > 0;

export const portfolioKey = (row) => (row.exchange || 'NSE') + ':' + row.symbol;

export function cashQuoteSymbol(row) {
  const exchange = row.exchange || 'NSE';
  if (!['NSE', 'BSE'].includes(exchange) || !/^[A-Z0-9&._-]{1,60}$/.test(row.symbol || '')) return null;
  return exchange === 'BSE' && !row.symbol.endsWith('.BO') ? row.symbol + '.BO' : row.symbol;
}

export function portfolioInstruments(snapshot) {
  if (!snapshot) return [];
  return [...new Map([...snapshot.holdings, ...snapshot.positionsNet, ...snapshot.positionsDay]
    .filter(row => row.qty !== 0 && row.symbol)
    .map(row => [portfolioKey(row), row])).values()];
}

function cashMarketHours(now) {
  const india = new Date(now + indiaOffset);
  const minutes = india.getUTCHours() * 60 + india.getUTCMinutes();
  return india.getUTCDay() > 0 && india.getUTCDay() < 6 && minutes >= 555 && minutes < 930;
}

export function quoteUsable(row, mark, now = Date.now()) {
  const at = Date.parse(mark?.timestamp);
  if (!(validPrice(mark?.price) && at > 0 && at <= now + minute && now - at <= 7 * day)) return false;
  const marketOpen = ['NSE', 'BSE', 'NFO', 'BFO'].includes(row.exchange || 'NSE') && cashMarketHours(now);
  return !marketOpen || now - at <= 25 * minute || !validPrice(row.lastPrice);
}

export function portfolioQuote(previous, next) {
  const at = Date.parse(next?.timestamp);
  if (!(validPrice(next?.price) && at > 0 && at <= Date.now() + minute) || next.dataMode === 'historical' ||
      next.providerType === 'historical' || next.status === 'historical-close') return previous;
  const previousAt = Date.parse(previous?.timestamp) || 0;
  if (at < previousAt || (at === previousAt && previous?.providerType === 'broker' && next.providerType !== 'broker')) return previous;
  const previousClose = validPrice(next.previousClose) ? next.previousClose :
    Number.isFinite(next.change) && validPrice(next.price - next.change) ? next.price - next.change : null;
  return {price: next.price, timestamp: new Date(at).toISOString(), previousClose,
    providerType: next.providerType === 'broker' ? 'broker' : 'public', source: next.source || 'Market snapshot'};
}

export function pricePortfolio(snapshot, marks, now = Date.now()) {
  if (!snapshot) return null;
  const current = row => {
    const mark = marks.get(portfolioKey(row));
    return row.qty !== 0 && quoteUsable(row, mark, now) ? mark : null;
  };
  const holdings = snapshot.holdings.map(row => {
    const mark = current(row);
    if (!mark) return row;
    const close = mark.previousClose || row.closePrice;
    const value = mark.price * row.qty;
    const pnl = validPrice(row.lastPrice) && Number.isFinite(row.pnl)
      ? row.pnl + (mark.price - row.lastPrice) * row.qty : value - row.invested;
    return {
      ...row, lastPrice: mark.price, marketQuote: mark, currentValue: value, pnl,
      pnlPct: row.invested > 0 ? pnl / row.invested * 100 : null,
      dayPnl: validPrice(close) ? (mark.price - close) * row.qty : row.dayPnl,
      dayChangePct: validPrice(close) ? (mark.price / close - 1) * 100 : row.dayChangePct,
    };
  });
  const position = row => {
    const mark = current(row);
    if (!mark) return row;
    const multiplier = validPrice(row.multiplier) ? row.multiplier :
      ['NSE', 'BSE'].includes(row.exchange || 'NSE') ? 1 : null;
    if (!multiplier || !Number.isFinite(row.lastPrice)) return {...row, lastPrice: mark.price, marketQuote: mark};
    const change = (mark.price - row.lastPrice) * row.qty * multiplier;
    const reprice = value => Number.isFinite(value) ? value + change : value;
    return {...row, lastPrice: mark.price, marketQuote: mark,
      pnl: reprice(row.pnl), unrealised: reprice(row.unrealised), m2m: reprice(row.m2m)};
  };
  const positionsNet = snapshot.positionsNet.map(position), positionsDay = snapshot.positionsDay.map(position);
  const sum = (rows, field) => rows.reduce((total, row) => total + (Number.isFinite(row[field]) ? row[field] : 0), 0);
  const priced = portfolioInstruments({holdings, positionsNet, positionsDay});
  const observed = priced.filter(row => row.marketQuote);
  const latest = observed.map(row => row.marketQuote.timestamp).sort().at(-1) || null;
  const holdingsPnl = sum(holdings, 'pnl');
  const summary = {...snapshot.summary,
    currentValue: sum(holdings, 'currentValue'), holdingsPnl,
    holdingsPnlPct: snapshot.summary.invested > 0 ? holdingsPnl / snapshot.summary.invested * 100 : null,
    holdingsDayPnl: sum(holdings, 'dayPnl'), positionsPnl: sum(positionsNet, 'pnl'), unrealised: sum(positionsNet, 'unrealised')};
  return {...snapshot, holdings, positionsNet, positionsDay, summary, quoteCoverage: {
    total: priced.length, priced: observed.length, latest,
    public: observed.some(row => row.marketQuote.providerType === 'public'),
    stale: observed.some(row => now - Date.parse(row.marketQuote.timestamp) > 2 * minute),
  }};
}

