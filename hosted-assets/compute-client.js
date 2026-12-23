/**
 * Samatva Client Web Worker Bridge
 * Manages a single lazy Worker instance + in-flight history memoization on browser client.
 */
import * as D from '/data.js';

let worker = null;
let workerFailed = false;
let reqId = 0;
const pending = new Map();
const histCache = new Map();
const histInFlight = new Map();

function workerUrl() {
  const meta = typeof document !== 'undefined' ? document.querySelector('meta[name="equora-worker"]')?.content : '';
  return meta || '/compute-worker.bundle.js';
}

function getWorker() {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(workerUrl());
    worker.onmessage = (ev) => {
      const { id, ok, result, error, status } = ev.data || {};
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      clearTimeout(entry.timer);
      if (ok) entry.resolve(result);
      else {
        const err = new Error(error || 'Client computation failed');
        err.status = status || 500;
        entry.reject(err);
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      for (const [id, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Web Worker initialization error'));
        pending.delete(id);
      }
      try { worker?.terminate(); } catch {}
      worker = null;
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
  const prewarm = () => {
    if(!worker&&!workerFailed&&!document.hidden&&/^(technicals|conviction|breakout-radar|singularity)$/.test(document.body?.dataset.route))getWorker();
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prewarm, { timeout: 2500 });
  else setTimeout(prewarm, 900);
}

export function runComputeTask(task, payload, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    if (!w) {
      reject(Object.assign(new Error('Web Worker unavailable'), { fallback: true }));
      return;
    }
    const id = ++reqId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Compute task timed out'));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try{w.postMessage({ id, task, payload });}
    catch(error){pending.delete(id);clearTimeout(timer);reject(error)}
  });
}

let inUse=0,resumeAt=0
const waiting=[]
async function limitedHistory(signal,load){
 if(inUse>=3)await new Promise(resolve=>waiting.push(resolve))
 else inUse++
 try{
  if(signal.aborted)throw new DOMException('Cancelled','AbortError')
  if(Date.now()<resumeAt)throw Object.assign(new Error('History temporarily paused'),{status:429})
  return await load()
 }catch(err){
  if([429,503].includes(err?.status))resumeAt=Date.now()+30000
  throw err
 }finally{
  if(waiting.length)waiting.shift()()
  else inUse--
 }
}
export async function fetchCachedHistory(symbol, range = '5y') {
  const sym = String(symbol || '').trim().toUpperCase();
  const key = sym + '|' + range;
  const hit = histCache.get(key);
  if (hit && Date.now() - hit.at < 120000) return hit.data;
  const signal=D.requestSignal();
  const current=histInFlight.get(key);
  if(current?.signal===signal&&current)return current.promise;
  const p = limitedHistory(signal,()=>D.api('history?' + new URLSearchParams({ symbol: sym, range }))).then((data) => {
    if(signal.aborted)throw new DOMException('Request cancelled','AbortError');
    if(!Array.isArray(data?.bars)||!data.bars.length||data.stale||data.partial)return data;
    if (histCache.size >= 80) histCache.delete(histCache.keys().next().value);
    histCache.set(key, { at: Date.now(), data });
    return data;
  }).finally(() => {if(histInFlight.get(key)?.promise===p)histInFlight.delete(key)});
  histInFlight.set(key, {promise:p,signal});
  return p;
}

export async function proBuildOffload(query, anchor = null) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const rawPacket = await D.api(query + '&raw=1');
      return await runComputeTask('proBuild', { rawPacket, anchor });
    } catch (err) {
      if (D.cancelled(err) || [401,403,409,429,503].includes(err?.status) || err?.status === 400 || err?.status === 422) throw err;
    }
  }
  return D.api(query);
}

export async function intradayDecorateOffload(query) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const rawPacket = await D.api(query + '&raw=1');
      return await runComputeTask('intradayDecorate', { rawPacket });
    } catch (err) {
      if (D.cancelled(err) || [401,403,409,429,503].includes(err?.status) || err?.status === 400 || err?.status === 422) throw err;
    }
  }
  return D.api(query);
}

const DIRECT_SYMBOL_RX = /^(?:[A-Z]{1,6}:)?[A-Z0-9&._-]{1,24}$/;
const FAST_ALIASES = {
  NIFTY: 'NIFTY', NIFTY50: 'NIFTY', 'NIFTY 50': 'NIFTY', NIFTY500: 'NIFTY500', 'NIFTY 500': 'NIFTY500',
  BANKNIFTY: 'BANKNIFTY', 'NIFTY BANK': 'BANKNIFTY', SENSEX: 'SENSEX', 'INDIA VIX': 'INDIA_VIX', INDIA_VIX: 'INDIA_VIX',
  ZOMATO: 'ETERNAL', TATAMOTORS: 'TMPV',
};
async function fastResolveSymbol(raw) {
  const up = String(raw || 'RELIANCE').trim().toUpperCase();
  if (!up) return 'RELIANCE';
  if (FAST_ALIASES[up]) return FAST_ALIASES[up];
  if (DIRECT_SYMBOL_RX.test(up)) return up.replace(/^NSE:/, '').replace(/-EQ$/, '').replace(/\.NS$/, '');
  return D.resolveSymbol(raw).catch(() => up);
}

export async function oracleOffload(body) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const resolved = await fastResolveSymbol(body.symbol || 'RELIANCE');
      const [stockHist, benchHist] = await Promise.all([
        fetchCachedHistory(resolved, '5y'),
        resolved === 'NIFTY' ? Promise.resolve(null) : fetchCachedHistory('NIFTY', '5y').catch(e=>{if([429,503].includes(e?.status))throw e;return null}),
      ]);
      return await runComputeTask('oracleRun', { symbol: resolved, stockHist, benchHist, body });
    } catch (err) {
      if (D.cancelled(err) || [401,403,409,429,503].includes(err?.status) || err?.status === 400 || err?.status === 422) throw err;
    }
  }
  return D.api('oracle', { method: 'POST', body });
}

export async function breakoutAnalyzeOffload(params) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const symbol = await fastResolveSymbol(params.symbol || 'RELIANCE');
      const isUs = symbol.endsWith('.US');
      const benchSym = isUs ? 'SP500' : 'NIFTY';
      const [stockHist, benchHist, evRes] = await Promise.all([
        fetchCachedHistory(symbol, '5y'),
        (symbol === 'NIFTY' || symbol === 'SP500') ? Promise.resolve(null) : fetchCachedHistory(benchSym, '5y').catch(() => null),
        !isUs ? D.api('money-flow?' + new URLSearchParams({ view: 'events', symbol })).catch(() => null) : Promise.resolve(null),
      ]);
      return await runComputeTask('breakoutAnalyze', {
        stockHist, benchHist, symbol,
        horizon: params.horizon ?? 15,
        capital: params.capital ?? 500000,
        maxMonetaryLoss: params.maxMonetaryLoss ?? 10000,
        slippageBps: params.slippageBps ?? 5,
        brokerageMode: params.brokerageMode || 'zero',
        upcomingEvents: evRes?.events || [],
      });
    } catch (err) {
      if (D.cancelled(err) || [401,403,409,429,503].includes(err?.status) || err?.status === 400 || err?.status === 422) throw err;
    }
  }
  return D.api('breakout-engine', { method: 'POST', body: { action: 'analyze', ...params } });
}

export async function breakoutScanBatchOffload({ symbols, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode }) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const resolved = await Promise.all(symbols.map((s) => fastResolveSymbol(s)));
      const hasIndian = resolved.some((s) => !s.endsWith('.US'));
      const hasUs = resolved.some((s) => s.endsWith('.US'));
      const [benchHist, spHist, ...stockHists] = await Promise.all([
        hasIndian ? fetchCachedHistory('NIFTY', '5y').catch(e=>{if([429,503].includes(e?.status))throw e;return null}) : Promise.resolve(null),
        hasUs ? fetchCachedHistory('SP500', '5y').catch(e=>{if([429,503].includes(e?.status))throw e;return null}) : Promise.resolve(null),
        ...resolved.map((sym) => fetchCachedHistory(sym, '5y').then((stockHist) => ({ symbol: sym, stockHist })).catch((e) => {
          if(D.cancelled(e)||[429,503].includes(e?.status))throw e;
          return {symbol:sym,error:e?.message||'History unavailable'};
        })),
      ]);
      return await runComputeTask('breakoutScanBatch', {
        items: stockHists, benchHist, spHist, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode,
      });
    } catch (err) {
      if (D.cancelled(err)||[429,503].includes(err?.status)) throw err;
    }
  }
  return D.api('breakout-engine', {
    method: 'POST',
    body: { action: 'scan', symbols, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode },
  });
}

export async function singularityOffload({ symbol, horizon = 10 }) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const sym = await fastResolveSymbol(symbol || 'RELIANCE');
      const [stockHist, benchHist] = await Promise.all([
        fetchCachedHistory(sym, '5y'),
        sym === 'NIFTY' ? Promise.resolve(null) : fetchCachedHistory('NIFTY', '5y').catch(e=>{if([429,503].includes(e?.status))throw e;return null}),
      ]);
      return await runComputeTask('singularityAnalyze', { stockHist, benchHist, symbol: sym, horizon });
    } catch (err) {
      if (D.cancelled(err) || [401,403,409,429,503].includes(err?.status) || err?.status === 400 || err?.status === 422) throw err;
    }
  }
  return D.api('singularity', { method: 'POST', body: { action: 'analyze', symbol, horizon } });
}

export async function convictionDossierOffload({ symbol }) {
  const cleanSym = String(symbol || 'RELIANCE').trim().toUpperCase();
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const packet = await D.api('conviction-dossier?' + new URLSearchParams({ symbol: cleanSym, raw: '1' }));
      if (packet && Array.isArray(packet.dailyBars)) {
        const result=await runComputeTask('convictionAnalyze', { packet });
        const sessions=packet.evidenceCalendar?.slice(-150) || [];
        const official=packet.officialBars?.slice(-150) || [];
        const provider=packet.dailyBars.map(b=>({...b,d:new Date(b.t+19800000).toISOString().slice(0,10),factor:1}))
          .filter(b=>sessions.includes(b.d));
        return {...result,publishedHistory:packet.signalHistory?.slice(-90)||[],completedSessions:sessions,
          exchangeBars:official.length?official:provider,reviewSource:official.length?'NSE exchange prices':'Provider OHLC · share adjustments unverified'};
      }
    } catch (err) {
      if (D.cancelled(err) || [401,403,409,429,503].includes(err?.status) || err?.status === 400 || err?.status === 404 || err?.status === 422) throw err;
    }
  }
  return D.api('conviction-dossier?' + new URLSearchParams({ symbol: cleanSym }));
}

export async function convictionBatchOffload(symbols = []) {
  const batch = symbols.slice(0, 4).filter(Boolean);
  if (!batch.length) return [];
  const res = await D.api('conviction-raw-batch', { method: 'POST', body: { symbols: batch } });
  const items = res?.items || [];
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      return await runComputeTask('convictionBatchAnalyze', { items }, 45000);
    } catch (err) {
      if (D.cancelled(err)||[429,503].includes(err?.status)) throw err;
    }
  }
  return Promise.all(batch.map((symbol) => D.api('conviction-dossier?' + new URLSearchParams({ symbol })).catch((e) => ({ symbol, available: false, error: e?.message }))));
}

export async function researchLeaderboardOffload({ snapshots = [], forwardRows = [], opts = {} }) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      return await runComputeTask('researchLeaderboardSlice', { snapshots, forwardRows, opts });
    } catch (err) {
      if (D.cancelled(err)||[429,503].includes(err?.status)) throw err;
    }
  }
  const sortH = Number(opts.sortHorizon || 7);
  return { rows: [], totalCount: 0, realizedCount: 0, pendingCount: 0, sortHorizon: sortH, fallbackRequired: true };
}

export async function researchExcursionOffload({ snapshots = [], forwardRows = [], excursionRows = [], filter = {} }) {
  if (typeof Worker !== 'undefined' && !workerFailed) {
    try {
      return await runComputeTask('researchExcursionSummary', { snapshots, forwardRows, excursionRows, filter });
    } catch (err) {
      if (D.cancelled(err)||[429,503].includes(err?.status)) throw err;
    }
  }
  return { summary: null, scatter: [], timeToMfeBuckets: {}, fallbackRequired: true };
}
