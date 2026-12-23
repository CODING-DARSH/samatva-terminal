import {quoteTime} from './desk-quality.js';
import * as U from '/ui.js';
import { isNseMarketWindow } from '/data.js';

const indices = [['NIFTY', 'Nifty 50'], ['BANKNIFTY', 'Nifty Bank'], ['SENSEX', 'Sensex'], ['INDIA_VIX', 'India VIX']];
const CACHE_KEY = 'samatva:ticker-cache:v1';
const sessionDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', dateStyle: 'short' });
const label = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function fetchWithTimeout(url, ms) {
  if (typeof AbortController === 'undefined') return fetch(url, { cache: 'no-store' });
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try { controller.abort(); } catch {}
  }, ms);
  return fetch(url, { signal: controller.signal, cache: 'no-store' }).finally(() => clearTimeout(timer));
}

export function marketTicker(host) {
  if (!host) return;
  const quotes = new Map();
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    for (const [sym, q] of Object.entries(cached || {})) {
      if (quoteTime(q)!==null && Number.isFinite(Date.parse(q.timestamp))) quotes.set(sym, q);
    }
  } catch {}
  let pending = false;
  let retryCount = 0;
  let retryTimer = null;

  host.innerHTML = indices.map(([symbol, name]) =>
    '<a href="#technicals?' + new URLSearchParams({ symbol }) + '" data-market-index="' + symbol + '">' +
    '<span>' + name + '</span><strong>—</strong><b></b><small>Loading snapshot</small></a>'
  ).join('');
  const rows = [...host.querySelectorAll('[data-market-index]')];

  function paint(row, quote, retained, errMsg = '') {
    const price = row.querySelector('strong');
    const change = row.querySelector('b');
    const status = row.querySelector('small');
    price.textContent = quote ? U.num(quote.price, 2) : '—';
    change.className = Number.isFinite(quote?.pct) && quote.pct !== 0 ? U.tone(quote.pct) : 'muted';
    change.textContent = U.pct(quote?.pct);
    const t = Date.parse(quote?.timestamp);
    if (errMsg && !quote) {
      status.textContent = 'Unavailable';
      row.title = 'Live market feed error: ' + errMsg + '. Open Data sources to inspect provider status.';
      return;
    }
    const timeLabel = Number.isFinite(t)
      ? (retained ? 'Last cached · ' : sessionDate.format(t) !== sessionDate.format(Date.now()) ? 'Previous session · ' : '') + label.format(t) + ' IST'
      : quote ? 'Time unavailable' : 'Feed unavailable';
    status.textContent = !Number.isFinite(t)?timeLabel:(retained?'Cached · ':'')+label.format(t).replace(',','');
    status.classList.toggle('ticker-cached',retained);
    row.title = quote
      ? (quote.source || 'Quote snapshot') + ' · ' + timeLabel + (errMsg ? ' (Refresh error: ' + errMsg + ')' : '')
      : errMsg || 'Index snapshot unavailable. Open Data sources to inspect live feed connectivity.';
  }

  for (const row of rows) {
    const q = quotes.get(row.dataset.marketIndex);
    if (q) paint(row, q, true);
  }

  async function update(targets=rows) {
    if (pending || document.hidden) return;
    pending = true;
    clearTimeout(retryTimer);
    let retryRows = [];
    try {
      const query = new URLSearchParams({ symbols: targets.map(row=>row.dataset.marketIndex).join(',') });
      const response = await fetchWithTimeout('/api/v2/quotes?' + query, 16000);
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw Object.assign(Error(payload?.error || ('Live snapshot HTTP ' + response.status)),{status:response.status});
      const results = payload?.results || {};
      for (const row of targets) {
        const symbol = row.dataset.marketIndex;
        const result = results[symbol];
        if (result?.ok && quoteTime(result.data)!==null && Number.isFinite(Date.parse(result.data.timestamp))) {
          const nextTs = Date.parse(result.data.timestamp);
          const prevTs = Date.parse(quotes.get(symbol)?.timestamp);
          if (!Number.isFinite(prevTs) || (Number.isFinite(nextTs) && nextTs >= prevTs)) {
            quotes.set(symbol, result.data);
          }
        } else {
          retryRows.push(row);
        }
        const saved = quotes.get(symbol);

        paint(row, saved, !result?.ok || !!saved?.stale || saved!==result?.data, result?.ok ? '' : (result?.error || 'Quote unavailable'));
      }
      if (!retryRows.length) retryCount = 0;
      try {
        if (quotes.size) localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(quotes)));
      } catch {}
    } catch (err) {
      if(!err?.status||err.status>=500||err.status===408)retryRows=targets;
      const errMsg = err?.name === 'AbortError' ? 'Feed timed out · retrying' : (err?.message || 'Network unavailable');
      for (const row of targets) paint(row, quotes.get(row.dataset.marketIndex), true, errMsg);
    } finally {
      if(retryRows.length){
        try{
          const extra=await fetchWithTimeout('/api/v2/index-research-quotes',9000)
          if(extra.ok){
            const {results}=await extra.json()
            retryRows=retryRows.filter(row=>{
              const symbol=row.dataset.marketIndex,q=results?.[symbol]?.data
              if(quoteTime(q)==null||quoteTime(q)<(quoteTime(quotes.get(symbol))||0))return true
              quotes.set(symbol,q);paint(row,q,false);return false
            })
            localStorage.setItem(CACHE_KEY,JSON.stringify(Object.fromEntries(quotes)))
          }
        }catch{}
      }
      pending = false;
      if (retryRows.length && retryCount < 3 && !document.hidden) {
        retryCount++;
        const delay = Math.min(12000, 2500 * retryCount);
        retryTimer = setTimeout(() => { void update(retryRows); }, delay);
      }
    }
  }

  let lastFetchAt = 0;
  void update().then(() => { lastFetchAt = Date.now(); });
  setInterval(() => {
    if (!isNseMarketWindow() && quotes.size >= indices.length) return;
    retryCount = 0;
    lastFetchAt = Date.now();
    void update();
  }, 45000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (isNseMarketWindow() || Date.now() - lastFetchAt > 120000 || quotes.size < indices.length)) {
      retryCount = 0;
      lastFetchAt = Date.now();
      void update();
    }
  });
  window.addEventListener('online', () => { retryCount = 0; lastFetchAt = Date.now(); void update(); });
}
