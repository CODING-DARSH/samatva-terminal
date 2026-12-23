export const LEDGER_KEY = 'samatva:portfolio-ledger:v1';

const IST_OFFSET_MS = 19800000;
const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);

export function todayIstDate(now = Date.now()) {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function normalizeSymbol(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^(?:NSE|BSE):/, '')
    .replace(/\.(?:NS|BO)$/, '')
    .slice(0, 24);
}

export function normalizeDate(raw, fallback = todayIstDate()) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return fallback;
}

export function normalizeFill(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const symbol = normalizeSymbol(raw.symbol || raw.tradingsymbol);
  const side = String(raw.side || raw.transaction_type || '').trim().toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  const productRaw = String(raw.product || 'CNC').trim().toUpperCase();
  const product = productRaw === 'MIS' || productRaw === 'NRML' ? productRaw : 'CNC';
  const exchange = String(raw.exchange || 'NSE').trim().toUpperCase() === 'BSE' ? 'BSE' : 'NSE';
  const qty = Math.abs(Number(raw.qty ?? raw.quantity));
  const price = Number(raw.price ?? raw.avgPrice ?? raw.average_price);
  if (!symbol || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) return null;

  const date = normalizeDate(raw.date || raw.trade_date || raw.timestamp);
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt.slice(0, 40) : new Date().toISOString();
  const orderId = raw.orderId != null && String(raw.orderId).trim() ? String(raw.orderId).trim().slice(0, 80) : '';
  const id =
    raw.id != null && String(raw.id).trim()
      ? String(raw.id).trim().slice(0, 80)
      : orderId || `${symbol}-${date}-${side}-${qty}-${round2(price)}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    orderId,
    symbol,
    exchange,
    side,
    product,
    qty: Math.round(qty * 1000) / 1000,
    price: round2(price),
    date,
    source: String(raw.source || 'manual').slice(0, 32),
    note: String(raw.note || '').trim().slice(0, 160),
    createdAt,
  };
}

export function sortFills(fills) {
  return [...(fills || [])].sort(
    (a, b) =>
      String(a.date || '').localeCompare(String(b.date || '')) ||
      (a.side === b.side ? 0 : a.side === 'BUY' ? -1 : 1) ||
      String(a.createdAt || '').localeCompare(String(b.createdAt || '')) ||
      String(a.id || '').localeCompare(String(b.id || '')),
  );
}

/**
 * Exact Indian equity cash statutory & Zerodha fee schedule (INR).
 * Matches worker-src/oracle/oracle-cost.cjs NSE cash delivery / intraday rates.
 */
export function estimateLegCharges({ side = 'BUY', product = 'CNC', qty = 0, price = 0, applyDpOnSell = true } = {}) {
  const turnover = Math.max(0, Number(qty) || 0) * Math.max(0, Number(price) || 0);
  if (!(turnover > 0)) {
    return {
      turnover: 0,
      brokerage: 0,
      stt: 0,
      exchangeTxn: 0,
      ipft: 0,
      sebi: 0,
      stampDuty: 0,
      gst: 0,
      dpCharge: 0,
      total: 0,
    };
  }
  const isSell = String(side).toUpperCase() === 'SELL';
  const isIntraday = String(product).toUpperCase() === 'MIS' || String(product).toUpperCase() === 'NRML';

  const brokerage = isIntraday ? round2(Math.min(20, turnover * 0.0003)) : 0;
  const stt = isIntraday ? (isSell ? round2(turnover * 0.00025) : 0) : round2(turnover * 0.001);
  const exchangeTxn = round2(turnover * 0.0000297);
  const ipft = round2(turnover * 0.000001);
  const sebi = round2(turnover * 0.000001);
  const stampDuty = isSell ? 0 : round2(turnover * (isIntraday ? 0.00003 : 0.00015));
  const gst = round2((brokerage + exchangeTxn + ipft + sebi) * 0.18);
  const dpCharge = !isIntraday && isSell && applyDpOnSell ? 15.34 : 0;
  const total = round2(brokerage + stt + exchangeTxn + ipft + sebi + stampDuty + gst + dpCharge);

  return { turnover: round2(turnover), brokerage, stt, exchangeTxn, ipft, sebi, stampDuty, gst, dpCharge, total };
}

export function loadLedger(storage = globalThis?.localStorage) {
  try {
    const raw = storage?.getItem?.(LEDGER_KEY);
    if (!raw) return { version: 1, fills: [], updatedAt: null };
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.fills) ? parsed.fills.map(normalizeFill).filter(Boolean) : [];
    return {
      version: 1,
      fills: sortFills(list),
      updatedAt: parsed?.updatedAt || null,
    };
  } catch {
    return { version: 1, fills: [], updatedAt: null };
  }
}

export function saveLedger(fills, storage = globalThis?.localStorage) {
  const clean = sortFills((fills || []).map(normalizeFill).filter(Boolean));
  const payload = { version: 1, fills: clean, updatedAt: new Date().toISOString() };
  try {
    storage?.setItem?.(LEDGER_KEY, JSON.stringify(payload));
  } catch {}
  return payload;
}

export function appendTradeFill(rawFill, storage = globalThis?.localStorage) {
  const fill = normalizeFill(rawFill);
  const existing = loadLedger(storage).fills;
  if (!fill) return { added: false, fill: null, fills: existing };

  const dup = existing.some((f) => (fill.orderId && f.orderId === fill.orderId) || f.id === fill.id);
  if (dup) return { added: false, fill: null, fills: existing };

  const next = saveLedger([...existing, fill], storage);
  return { added: true, fill, fills: next.fills };
}

export function removeTradeFill(id, storage = globalThis?.localStorage) {
  const target = String(id || '');
  const existing = loadLedger(storage).fills;
  const filtered = existing.filter((f) => f.id !== target && f.orderId !== target);
  if (filtered.length === existing.length) return { removed: false, fills: existing };
  const next = saveLedger(filtered, storage);
  return { removed: true, fills: next.fills };
}

export function syncZerodhaOrdersToLedger(orders, storage = globalThis?.localStorage) {
  if (!Array.isArray(orders) || !orders.length) return { addedCount: 0, fills: loadLedger(storage).fills };
  const existing = loadLedger(storage).fills;
  const seenKeys = new Set(existing.flatMap((f) => [f.id, f.orderId].filter(Boolean)));
  const additions = [];
  const today = todayIstDate();

  for (const o of orders) {
    if (!/COMPLETE/i.test(String(o?.status || ''))) continue;
    const qty = Number(o.filledQty || o.qty);
    const price = Number(o.avgPrice || o.price);
    const oid = String(o.orderId || o.order_id || '').trim();
    if (!(qty > 0) || !(price > 0) || !oid) continue;
    if (seenKeys.has(oid)) continue;
    const f = normalizeFill({
      id: `kite-${oid}`,
      orderId: oid,
      symbol: o.symbol || o.tradingsymbol,
      exchange: o.exchange || 'NSE',
      side: o.side || o.transaction_type,
      product: o.product || 'CNC',
      qty,
      price,
      date: normalizeDate(o.timestamp || o.order_timestamp, today),
      source: 'zerodha-sync',
      note: 'Auto-synced from Zerodha executed order',
    });
    if (f) {
      seenKeys.add(f.id);
      seenKeys.add(oid);
      additions.push(f);
    }
  }

  if (!additions.length) return { addedCount: 0, fills: existing };
  const next = saveLedger([...existing, ...additions], storage);
  return { addedCount: additions.length, fills: next.fills };
}

export function syncZerodhaHoldingsToLedger(holdings, defaultDate = todayIstDate(), storage = globalThis?.localStorage) {
  if (!Array.isArray(holdings) || !holdings.length) return { addedCount: 0, fills: loadLedger(storage).fills };
  const existing = loadLedger(storage).fills;
  const ledger = buildPortfolioLedger(existing);
  const trackedSyms = new Set(ledger.openHoldings.map((h) => h.symbol));
  const additions = [];

  for (const h of holdings) {
    const sym = normalizeSymbol(h.symbol);
    const qty = Math.max(0, Number(h.qty || 0) + Number(h.t1Qty || 0));
    const avg = Number(h.avgPrice || 0);
    if (!sym || trackedSyms.has(sym) || !(qty > 0) || !(avg > 0)) continue;
    const f = normalizeFill({
      id: `holding-seed-${sym}`,
      orderId: `holding-seed-${sym}`,
      symbol: sym,
      exchange: h.exchange || 'NSE',
      side: 'BUY',
      product: 'CNC',
      qty,
      price: avg,
      date: defaultDate,
      source: 'holding-seed',
      note: 'Imported from Zerodha DEMAT holding snapshot (adjust buy date for exact benchmark window)',
    });
    if (f) additions.push(f);
  }

  if (!additions.length) return { addedCount: 0, fills: existing };
  const next = saveLedger([...existing, ...additions], storage);
  return { addedCount: additions.length, fills: next.fills };
}

function splitCsvRow(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseZerodhaTradebookCSV(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = splitCsvRow(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const col = (...names) => {
    for (const n of names) {
      const idx = header.indexOf(n);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const iSym = col('symbol', 'tradingsymbol', 'stock', 'ticker');
  const iDate = col('trade_date', 'date', 'buy_date', 'order_execution_time', 'execution_time');
  const iSide = col('trade_type', 'side', 'transaction_type', 'type');
  const iQty = col('quantity', 'qty');
  const iPrice = col('price', 'avg_price', 'trade_price', 'rate');
  const iEx = col('exchange');
  const iSeg = col('segment', 'product');
  const iTradeId = col('trade_id', 'order_id', 'id');

  if (iSym < 0 || iQty < 0 || iPrice < 0) return [];

  const parsed = [];
  for (let idx = 1; idx < lines.length; idx++) {
    const cells = splitCsvRow(lines[idx]);
    const symbol = normalizeSymbol(cells[iSym]);
    const qty = Number(String(cells[iQty] || '').replace(/,/g, ''));
    const price = Number(String(cells[iPrice] || '').replace(/[₹,]/g, ''));
    if (!symbol || !(qty > 0) || !(price > 0)) continue;

    const segRaw = iSeg >= 0 ? String(cells[iSeg] || '').toUpperCase() : '';
    const product = segRaw === 'MIS' || segRaw === 'NRML' ? segRaw : 'CNC';
    const side = iSide >= 0 && /sell|^s$/i.test(String(cells[iSide] || '')) ? 'SELL' : 'BUY';
    const date = normalizeDate(iDate >= 0 ? cells[iDate] : '');
    const rawId = iTradeId >= 0 ? String(cells[iTradeId] || '').trim() : '';
    const orderId = rawId ? `csv-${rawId}` : `csv-${symbol}-${date}-${side}-${qty}-${round2(price)}-${idx}`;

    const fill = normalizeFill({
      id: orderId,
      orderId,
      symbol,
      exchange: iEx >= 0 && /BSE/i.test(cells[iEx]) ? 'BSE' : 'NSE',
      side,
      product,
      qty,
      price,
      date,
      source: 'zerodha-csv',
      note: 'Imported from tradebook CSV',
    });
    if (fill) parsed.push(fill);
  }
  return sortFills(parsed);
}

export function importFillsBatch(newFills, storage = globalThis?.localStorage) {
  const existing = loadLedger(storage).fills;
  const seen = new Set(existing.flatMap((f) => [f.id, f.orderId].filter(Boolean)));
  const additions = [];
  for (const raw of newFills || []) {
    const f = normalizeFill(raw);
    if (!f) continue;
    if (seen.has(f.id) || (f.orderId && seen.has(f.orderId))) continue;
    seen.add(f.id);
    if (f.orderId) seen.add(f.orderId);
    additions.push(f);
  }
  if (!additions.length) return { addedCount: 0, fills: existing };
  const next = saveLedger([...existing, ...additions], storage);
  return { addedCount: additions.length, fills: next.fills };
}

function calcDaysHeld(fromIso, toIso) {
  const t1 = Date.parse(fromIso);
  const t2 = Date.parse(toIso);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

function weightedBenchmarkSummary(items, pnlKey, pctKey) {
  let totalCap = 0;
  let totalPnl = 0;
  let n50Cap = 0;
  let n50Sum = 0;
  let n500Cap = 0;
  let n500Sum = 0;

  for (const it of items) {
    const cap = Number(it.invested) || 0;
    const pnl = Number(it[pnlKey]);
    if (!(cap > 0) || !Number.isFinite(pnl)) continue;
    totalCap += cap;
    totalPnl += pnl;
    if (Number.isFinite(it.nifty50Pct)) {
      n50Cap += cap;
      n50Sum += cap * it.nifty50Pct;
    }
    if (Number.isFinite(it.nifty500Pct)) {
      n500Cap += cap;
      n500Sum += cap * it.nifty500Pct;
    }
  }

  const portfolioPct = totalCap > 0 ? round2((totalPnl / totalCap) * 100) : null;
  const nifty50Pct = n50Cap > 0 ? round2(n50Sum / n50Cap) : null;
  const nifty500Pct = n500Cap > 0 ? round2(n500Sum / n500Cap) : null;

  return {
    invested: round2(totalCap),
    pnl: round2(totalPnl),
    portfolioPct,
    nifty50Pct,
    nifty500Pct,
    alphaN50: portfolioPct != null && nifty50Pct != null ? round2(portfolioPct - nifty50Pct) : null,
    alphaN500: portfolioPct != null && nifty500Pct != null ? round2(portfolioPct - nifty500Pct) : null,
    pctKey,
  };
}

/**
 * Pure FIFO Trade Matcher + Indian Charges + Nifty 50 / Nifty 500 Alpha Attribution.
 */
export function buildPortfolioLedger(fills, ltpMap = {}, benchmarkMap = {}, today = todayIstDate()) {
  const ordered = sortFills((fills || []).map(normalizeFill).filter(Boolean));
  const queues = new Map();
  const closedTrades = [];
  const unmatchedSells = [];

  for (const fill of ordered) {
    const key = `${fill.symbol}::${fill.product}`;
    if (!queues.has(key)) queues.set(key, []);
    const q = queues.get(key);

    if (fill.side === 'BUY') {
      const charges = estimateLegCharges({ side: 'BUY', product: fill.product, qty: fill.qty, price: fill.price });
      q.push({
        lotId: fill.id,
        symbol: fill.symbol,
        exchange: fill.exchange,
        product: fill.product,
        buyDate: fill.date,
        buyPrice: fill.price,
        origQty: fill.qty,
        qtyRemaining: fill.qty,
        buyChargesTotal: charges.total,
        buyChargesDetail: charges,
        source: fill.source,
        note: fill.note,
      });
    } else {
      let remainingSell = fill.qty;
      const sellCharges = estimateLegCharges({ side: 'SELL', product: fill.product, qty: fill.qty, price: fill.price });

      while (remainingSell > 1e-6 && q.length) {
        const lot = q[0];
        const matched = Math.min(remainingSell, lot.qtyRemaining);
        const buyChargeShare = round2(lot.buyChargesTotal * (matched / lot.origQty));
        const sellChargeShare = round2(sellCharges.total * (matched / fill.qty));
        const totalCharges = round2(buyChargeShare + sellChargeShare);
        const invested = round2(matched * lot.buyPrice);
        const proceeds = round2(matched * fill.price);
        const grossPnl = round2(proceeds - invested);
        const netPnl = round2(grossPnl - totalCharges);
        const netReturnPct = invested > 0 ? round2((netPnl / invested) * 100) : null;
        const holdingDays = calcDaysHeld(lot.buyDate, fill.date);
        const windowId = `w:${lot.buyDate}:${fill.date}`;
        const bm = benchmarkMap?.[windowId] || null;
        const nifty50Pct = Number.isFinite(bm?.nifty50Pct) ? bm.nifty50Pct : null;
        const nifty500Pct = Number.isFinite(bm?.nifty500Pct) ? bm.nifty500Pct : null;
        const alphaN50 = netReturnPct != null && nifty50Pct != null ? round2(netReturnPct - nifty50Pct) : null;
        const alphaN500 = netReturnPct != null && nifty500Pct != null ? round2(netReturnPct - nifty500Pct) : null;

        closedTrades.push({
          id: `${lot.lotId}->${fill.id}:${closedTrades.length}`,
          windowId,
          symbol: fill.symbol,
          exchange: fill.exchange,
          product: fill.product,
          qty: Math.round(matched * 1000) / 1000,
          buyDate: lot.buyDate,
          buyPrice: lot.buyPrice,
          sellDate: fill.date,
          sellPrice: fill.price,
          holdingDays,
          invested,
          proceeds,
          grossPnl,
          charges: totalCharges,
          buyCharges: buyChargeShare,
          sellCharges: sellChargeShare,
          netPnl,
          netReturnPct,
          nifty50Pct,
          nifty500Pct,
          alphaN50,
          alphaN500,
        });

        lot.qtyRemaining = Math.round((lot.qtyRemaining - matched) * 1000) / 1000;
        remainingSell = Math.round((remainingSell - matched) * 1000) / 1000;
        if (lot.qtyRemaining <= 1e-6) q.shift();
      }

      if (remainingSell > 1e-6) {
        unmatchedSells.push({
          id: fill.id,
          symbol: fill.symbol,
          product: fill.product,
          qty: remainingSell,
          sellDate: fill.date,
          sellPrice: fill.price,
        });
      }
    }
  }

  const openLots = [];
  const openBySymbol = new Map();

  for (const lots of queues.values()) {
    for (const lot of lots) {
      if (lot.qtyRemaining <= 1e-6) continue;
      const ltp = Number(ltpMap?.[lot.symbol]);
      const hasLtp = Number.isFinite(ltp) && ltp > 0;
      const invested = round2(lot.qtyRemaining * lot.buyPrice);
      const currentValue = hasLtp ? round2(lot.qtyRemaining * ltp) : null;
      const buyCharges = round2(lot.buyChargesTotal * (lot.qtyRemaining / lot.origQty));
      const estExitCharges = hasLtp ? estimateLegCharges({ side: 'SELL', product: lot.product, qty: lot.qtyRemaining, price: ltp }).total : 0;
      const grossPnl = currentValue != null ? round2(currentValue - invested) : null;
      const netUnrealised = grossPnl != null ? round2(grossPnl - buyCharges - estExitCharges) : null;
      const returnPct = netUnrealised != null && invested > 0 ? round2((netUnrealised / invested) * 100) : null;
      const holdingDays = calcDaysHeld(lot.buyDate, today);
      const windowId = `w:${lot.buyDate}:${today}`;
      const bm = benchmarkMap?.[windowId] || null;
      const nifty50Pct = Number.isFinite(bm?.nifty50Pct) ? bm.nifty50Pct : null;
      const nifty500Pct = Number.isFinite(bm?.nifty500Pct) ? bm.nifty500Pct : null;
      const alphaN50 = returnPct != null && nifty50Pct != null ? round2(returnPct - nifty50Pct) : null;
      const alphaN500 = returnPct != null && nifty500Pct != null ? round2(returnPct - nifty500Pct) : null;

      const enriched = {
        lotId: lot.lotId,
        windowId,
        symbol: lot.symbol,
        exchange: lot.exchange,
        product: lot.product,
        qty: lot.qtyRemaining,
        buyDate: lot.buyDate,
        buyPrice: lot.buyPrice,
        ltp: hasLtp ? ltp : null,
        holdingDays,
        invested,
        currentValue,
        buyCharges,
        estExitCharges,
        grossPnl,
        netUnrealised,
        returnPct,
        nifty50Pct,
        nifty500Pct,
        alphaN50,
        alphaN500,
        source: lot.source,
        note: lot.note,
      };
      openLots.push(enriched);

      const symKey = `${lot.symbol}::${lot.product}`;
      if (!openBySymbol.has(symKey)) {
        openBySymbol.set(symKey, {
          symbol: lot.symbol,
          exchange: lot.exchange,
          product: lot.product,
          qty: 0,
          invested: 0,
          currentValue: hasLtp ? 0 : null,
          ltp: hasLtp ? ltp : null,
          firstBuyDate: lot.buyDate,
          buyCharges: 0,
          estExitCharges: 0,
          _n50Num: 0,
          _n50Den: 0,
          _n500Num: 0,
          _n500Den: 0,
        });
      }
      const agg = openBySymbol.get(symKey);
      agg.qty = round2(agg.qty + lot.qtyRemaining);
      agg.invested = round2(agg.invested + invested);
      if (lot.buyDate < agg.firstBuyDate) agg.firstBuyDate = lot.buyDate;
      agg.buyCharges = round2(agg.buyCharges + buyCharges);
      agg.estExitCharges = round2(agg.estExitCharges + estExitCharges);
      if (currentValue != null) agg.currentValue = round2((agg.currentValue || 0) + currentValue);
      if (nifty50Pct != null) { agg._n50Num += invested * nifty50Pct; agg._n50Den += invested; }
      if (nifty500Pct != null) { agg._n500Num += invested * nifty500Pct; agg._n500Den += invested; }
    }
  }

  const openHoldings = [...openBySymbol.values()].map((agg) => {
    const avgPrice = agg.qty > 0 ? round2(agg.invested / agg.qty) : 0;
    const grossPnl = agg.currentValue != null ? round2(agg.currentValue - agg.invested) : null;
    const netUnrealised = grossPnl != null ? round2(grossPnl - agg.buyCharges - agg.estExitCharges) : null;
    const returnPct = netUnrealised != null && agg.invested > 0 ? round2((netUnrealised / agg.invested) * 100) : null;
    const nifty50Pct = agg._n50Den > 0 ? round2(agg._n50Num / agg._n50Den) : null;
    const nifty500Pct = agg._n500Den > 0 ? round2(agg._n500Num / agg._n500Den) : null;
    return {
      symbol: agg.symbol,
      exchange: agg.exchange,
      product: agg.product,
      qty: agg.qty,
      avgPrice,
      ltp: agg.ltp,
      firstBuyDate: agg.firstBuyDate,
      holdingDays: calcDaysHeld(agg.firstBuyDate, today),
      invested: agg.invested,
      currentValue: agg.currentValue,
      grossPnl,
      netUnrealised,
      returnPct,
      nifty50Pct,
      nifty500Pct,
      alphaN50: returnPct != null && nifty50Pct != null ? round2(returnPct - nifty50Pct) : null,
      alphaN500: returnPct != null && nifty500Pct != null ? round2(returnPct - nifty500Pct) : null,
    };
  });

  const realisedGrossPnl = round2(closedTrades.reduce((s, t) => s + t.grossPnl, 0));
  const realisedCharges = round2(closedTrades.reduce((s, t) => s + t.charges, 0));
  const realisedNetPnl = round2(closedTrades.reduce((s, t) => s + t.netPnl, 0));
  const openInvested = round2(openLots.reduce((s, l) => s + l.invested, 0));
  const openValueList = openLots.filter((l) => l.currentValue != null);
  const openCurrentValue = openValueList.length === openLots.length && openLots.length ? round2(openValueList.reduce((s, l) => s + l.currentValue, 0)) : openValueList.length ? round2(openValueList.reduce((s, l) => s + l.currentValue, 0)) : null;
  const unrealisedGrossPnl = openLots.some((l) => l.grossPnl != null) ? round2(openLots.reduce((s, l) => s + (l.grossPnl || 0), 0)) : null;
  const unrealisedNetPnl = openLots.some((l) => l.netUnrealised != null) ? round2(openLots.reduce((s, l) => s + (l.netUnrealised || 0), 0)) : null;

  const closedBm = weightedBenchmarkSummary(closedTrades, 'netPnl', 'netReturnPct');
  const openBm = weightedBenchmarkSummary(openLots.map((l) => ({ ...l, _pnl: l.netUnrealised })), '_pnl', 'returnPct');
  const combinedItems = [
    ...closedTrades.map((t) => ({ invested: t.invested, _pnl: t.netPnl, nifty50Pct: t.nifty50Pct, nifty500Pct: t.nifty500Pct })),
    ...openLots.map((l) => ({ invested: l.invested, _pnl: l.netUnrealised, nifty50Pct: l.nifty50Pct, nifty500Pct: l.nifty500Pct })),
  ];
  const overallBm = weightedBenchmarkSummary(combinedItems, '_pnl', 'combinedPct');

  const winTrades = closedTrades.filter((t) => t.netPnl > 0).length;
  const beatN500Closed = closedTrades.filter((t) => t.alphaN500 != null && t.alphaN500 > 0).length;
  const evalN500Closed = closedTrades.filter((t) => t.alphaN500 != null).length;

  return {
    fills: ordered,
    closedTrades: [...closedTrades].reverse(),
    openLots,
    openHoldings,
    unmatchedSells,
    summary: {
      totalFills: ordered.length,
      closedCount: closedTrades.length,
      openSymbolsCount: openHoldings.length,
      realisedGrossPnl,
      realisedCharges,
      realisedNetPnl,
      openInvested,
      openCurrentValue,
      unrealisedGrossPnl,
      unrealisedNetPnl,
      combinedNetPnl: round2(realisedNetPnl + (unrealisedNetPnl || 0)),
      winTrades,
      lossTrades: closedTrades.length - winTrades,
      winRatePct: closedTrades.length ? round2((winTrades / closedTrades.length) * 100) : null,
      beatN500Count: beatN500Closed,
      beatN500Total: evalN500Closed,
      closedBenchmark: closedBm,
      openBenchmark: openBm,
      overallBenchmark: overallBm,
    },
  };
}

export function collectBenchmarkWindows(ledger, today = todayIstDate()) {
  const seen = new Map();
  for (const t of ledger?.closedTrades || []) {
    if (!seen.has(t.windowId)) seen.set(t.windowId, { id: t.windowId, fromDate: t.buyDate, toDate: t.sellDate });
  }
  for (const l of ledger?.openLots || []) {
    if (!seen.has(l.windowId)) seen.set(l.windowId, { id: l.windowId, fromDate: l.buyDate, toDate: today });
  }
  return [...seen.values()];
}

export function formatJournalCsv(ledger) {
  const heads = [
    'Status',
    'Symbol',
    'Product',
    'Qty',
    'Buy Date',
    'Buy Price',
    'Sell Date',
    'Sell/LTP Price',
    'Days Held',
    'Invested INR',
    'Gross P&L INR',
    'Charges INR',
    'Net P&L INR',
    'Net Return %',
    'Nifty 50 %',
    'Nifty 500 %',
    'Alpha vs Nifty 500 (pp)',
  ];
  const rows = [
    ...(ledger?.closedTrades || []).map((t) => [
      'CLOSED',
      t.symbol,
      t.product,
      t.qty,
      t.buyDate,
      t.buyPrice,
      t.sellDate,
      t.sellPrice,
      t.holdingDays,
      t.invested,
      t.grossPnl,
      t.charges,
      t.netPnl,
      t.netReturnPct ?? '',
      t.nifty50Pct ?? '',
      t.nifty500Pct ?? '',
      t.alphaN500 ?? '',
    ]),
    ...(ledger?.openLots || []).map((l) => [
      'OPEN',
      l.symbol,
      l.product,
      l.qty,
      l.buyDate,
      l.buyPrice,
      'OPEN',
      l.ltp ?? '',
      l.holdingDays,
      l.invested,
      l.grossPnl ?? '',
      l.buyCharges,
      l.netUnrealised ?? '',
      l.returnPct ?? '',
      l.nifty50Pct ?? '',
      l.nifty500Pct ?? '',
      l.alphaN500 ?? '',
    ]),
  ];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [heads.map(q).join(','), ...rows.map((r) => r.map(q).join(','))].join('\r\n');
}
