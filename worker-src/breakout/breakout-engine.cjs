'use strict';

/**
 * EQUORA — Global Early Breakout & Pullback Statistical Confirmation Engine
 */

const Public = require('../cloud/public-data.cjs');
const Symbols = require('../cloud/symbols.cjs');
const Basis = require('../cloud/basis.cjs');
const MarketData = require('../lib/market-data.cjs');
const { completedHistory } = require('../lib/completed-history.cjs');
const Cost = require('../oracle/oracle-cost.cjs');
const BreakoutCore = require('./breakout-core.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

const NIFTY_50_SYMBOLS = [
  'RELIANCE', 'TCS', 'HDFCBANK', 'BHARTIARTL', 'ICICIBANK', 'INFY', 'SBIN', 'LICI', 'ITC', 'HINDUNILVR',
  'LT', 'BAJFINANCE', 'HCLTECH', 'MARUTI', 'SUNPHARMA', 'AXISBANK', 'KOTAKBANK', 'TITAN', 'ONGC', 'TMPV',
  'ADANIENT', 'NTPC', 'ULTRACEMCO', 'ASIANPAINT', 'WIPRO', 'COALINDIA', 'ADANIPORTS', 'POWERGRID', 'BAJAJ-AUTO', 'BAJAJFINSV',
  'M&M', 'JSWSTEEL', 'TRENT', 'BEL', 'HAL', 'TATACONSUM', 'TECHM', 'INDUSINDBK', 'GRASIM', 'NESTLEIND',
  'SHRIRAMFIN', 'HINDALCO', 'JIOFIN', 'CIPLA', 'DRREDDY', 'EICHERMOT', 'HEROMOTOCO', 'TATASTEEL', 'APOLLOHOSP', 'SBILIFE',
];

const CORE_BASKETS = Object.freeze({
  nifty_leaders: [
    'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'INFY', 'TCS', 'BHARTIARTL', 'LT',
    'AXISBANK', 'BAJFINANCE', 'MARUTI', 'TITAN', 'SUNPHARMA', 'M&M', 'NTPC', 'TMPV',
  ],
  nifty50: NIFTY_50_SYMBOLS,
  momentum_leaders: [
    'HAL', 'BEL', 'TRENT', 'DIXON', 'PERSISTENT', 'COFORGE', 'INDIGO', 'TVSMOTOR',
    'CUMMINSIND', 'POLYCAB', 'MCX', 'CDSL', 'PFC', 'RECLTD', 'SIEMENS', 'MAZDOCK',
  ],
  banking_finance: [
    'HDFCBANK', 'ICICIBANK', 'SBIN', 'AXISBANK', 'KOTAKBANK', 'INDUSINDBK',
    'BAJFINANCE', 'BAJAJFINSV', 'CHOLAFIN', 'SHRIRAMFIN', 'PFC', 'RECLTD',
  ],
  tech_industrial: [
    'TCS', 'INFY', 'HCLTECH', 'TECHM', 'PERSISTENT', 'COFORGE', 'KPITTECH',
    'LT', 'SIEMENS', 'ABB', 'CGPOWER', 'BHEL',
  ],
});

let _universeCache = null;
function loadUniverseData() {
  if (_universeCache) return _universeCache;
  const NseDirectory = require('../cloud/nse-equities.json');
  const AlphaSnapshot = require('../cloud/alpha-snapshot.json');
  const alphaRows = Array.isArray(AlphaSnapshot?.rows) ? AlphaSnapshot.rows : [];
  const alphaSymbols = [...new Set(alphaRows.map((r) => r.symbol).filter(Boolean))];
  const allNseSymbols = [...new Set((NseDirectory?.symbols || []).map((r) => r.symbol).filter(Boolean))];
  const byIndustries = (matcher) => [...new Set(alphaRows.filter((r) => matcher(String(r.industry || ''))).map((r) => r.symbol))];
  const baskets = Object.freeze({
    ...CORE_BASKETS,
    liquid_100: alphaSymbols.slice(0, 100),
    liquid_300: alphaSymbols.slice(0, 300),
    liquid_all: alphaSymbols,
    nse_all: allNseSymbols,
    sector_financials: byIndustries((i) => i.includes('Financial')),
    sector_capital_goods: byIndustries((i) => i.includes('Capital Goods')),
    sector_healthcare: byIndustries((i) => i.includes('Healthcare')),
    sector_auto: byIndustries((i) => i.includes('Automobile')),
    sector_it: byIndustries((i) => i.includes('Information Technology')),
    sector_fmcg: byIndustries((i) => i.includes('Fast Moving Consumer') || i.includes('Consumer Durables')),
    sector_consumer_services: byIndustries((i) => i.includes('Consumer Services') || i === 'Services' || i === 'Telecommunication'),
    sector_chemicals: byIndustries((i) => i.includes('Chemicals')),
    sector_energy_power: byIndustries((i) => i.includes('Oil Gas') || i === 'Power'),
    sector_metals_realty: byIndustries((i) => i.includes('Metals') || i === 'Realty' || i.includes('Construction')),
  });
  const catalog = [
    { id: 'nifty_leaders', label: 'Nifty 50 Core Leaders (Fast · 16)', category: 'Core & Full-Market', count: baskets.nifty_leaders.length, symbols: baskets.nifty_leaders },
    { id: 'nifty50', label: `Nifty 50 Complete (${baskets.nifty50.length})`, category: 'Core & Full-Market', count: baskets.nifty50.length, symbols: baskets.nifty50 },
    { id: 'momentum_leaders', label: `High-Beta & Defence Leaders (${baskets.momentum_leaders.length})`, category: 'Core & Full-Market', count: baskets.momentum_leaders.length, symbols: baskets.momentum_leaders },
    { id: 'liquid_100', label: `Top 100 Liquid Ranked NSE (${baskets.liquid_100.length})`, category: 'Core & Full-Market', count: baskets.liquid_100.length, symbols: baskets.liquid_100 },
    { id: 'liquid_300', label: `Top 300 Liquid Ranked NSE (${baskets.liquid_300.length})`, category: 'Core & Full-Market', count: baskets.liquid_300.length, symbols: baskets.liquid_300 },
    { id: 'liquid_all', label: `Full Liquid NSE Universe (${baskets.liquid_all.length})`, category: 'Core & Full-Market', count: baskets.liquid_all.length, symbols: baskets.liquid_all },
    { id: 'nse_all', label: `ALL NSE Official Equities (${baskets.nse_all.length} Stocks)`, category: 'Core & Full-Market', count: baskets.nse_all.length, symbols: baskets.nse_all },
    { id: 'sector_financials', label: `Financial Services (${baskets.sector_financials.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_financials.length, symbols: baskets.sector_financials },
    { id: 'sector_capital_goods', label: `Capital Goods & Defence (${baskets.sector_capital_goods.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_capital_goods.length, symbols: baskets.sector_capital_goods },
    { id: 'sector_healthcare', label: `Healthcare & Pharma (${baskets.sector_healthcare.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_healthcare.length, symbols: baskets.sector_healthcare },
    { id: 'sector_auto', label: `Auto & EV Components (${baskets.sector_auto.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_auto.length, symbols: baskets.sector_auto },
    { id: 'sector_it', label: `Information Technology (${baskets.sector_it.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_it.length, symbols: baskets.sector_it },
    { id: 'sector_fmcg', label: `FMCG & Consumer Durables (${baskets.sector_fmcg.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_fmcg.length, symbols: baskets.sector_fmcg },
    { id: 'sector_consumer_services', label: `Consumer Tech, Retail & Telecom (${baskets.sector_consumer_services.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_consumer_services.length, symbols: baskets.sector_consumer_services },
    { id: 'sector_chemicals', label: `Specialty Chemicals (${baskets.sector_chemicals.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_chemicals.length, symbols: baskets.sector_chemicals },
    { id: 'sector_energy_power', label: `Oil, Gas & Power (${baskets.sector_energy_power.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_energy_power.length, symbols: baskets.sector_energy_power },
    { id: 'sector_metals_realty', label: `Metals, Realty & Infra (${baskets.sector_metals_realty.length})`, category: 'NSE Sectors (All Liquid)', count: baskets.sector_metals_realty.length, symbols: baskets.sector_metals_realty },
  ];
  _universeCache = { alphaSymbols, allNseSymbols, baskets, catalog };
  return _universeCache;
}

const PRESET_BASKETS = new Proxy({ ...CORE_BASKETS }, {
  get(target, prop) {
    if (Object.hasOwn(target, prop)) return target[prop];
    if (typeof prop === 'string') return loadUniverseData().baskets[prop];
    return undefined;
  },
  ownKeys() {
    return Object.keys(loadUniverseData().baskets);
  },
  getOwnPropertyDescriptor(target, prop) {
    const val = typeof prop === 'string' ? (CORE_BASKETS[prop] || loadUniverseData().baskets[prop]) : undefined;
    return val ? { enumerable: true, configurable: true, value: val } : undefined;
  },
});

async function runBreakoutEngineRequest(body = {}) {
  const action = String(body.action || 'analyze').trim();
  if (action === 'baskets' || action === 'universe') {
    const u = loadUniverseData();
    return {
      status: 'OK',
      totalNseCount: u.allNseSymbols.length,
      liquidCount: u.alphaSymbols.length,
      catalog: u.catalog,
      baskets: u.baskets,
    };
  }

  const horizon = Math.max(5, Math.min(25, Math.trunc(Number(body.horizon) || 15)));
  const capital = Math.max(1000, Number(body.capital) || 500000);
  const maxMonetaryLoss = Math.max(100, Number(body.maxMonetaryLoss) || 10000);
  const maxPctLoss = body.maxPctLoss != null ? Math.max(0.1, Math.min(25, Number(body.maxPctLoss))) : 2.0;
  const slippageBps = body.slippageBps != null ? Math.max(0, Math.min(200, Number(body.slippageBps))) : 5;
  const brokerageMode = ['zero', 'flat20', 'custom_bps'].includes(body.brokerageMode) ? body.brokerageMode : 'zero';
  const brokerageBps = finite(Number(body.brokerageBps)) ? Number(body.brokerageBps) : 0;

  const isEdge = (typeof caches !== 'undefined' && Boolean(caches?.default)) || (typeof navigator !== 'undefined' && /Cloudflare/i.test(navigator.userAgent || ''));
  const now = Date.now();

  if (action === 'scan') {
    const rawList = Array.isArray(body.symbols) ? body.symbols : (PRESET_BASKETS[body.basket] || PRESET_BASKETS.nifty_leaders);
    const symbols = [...new Set(rawList.map((s) => {
      try { return Symbols.resolve(String(s || '').trim()); } catch { return ''; }
    }).filter(Boolean))].slice(0, 12);
    if (!symbols.length) {
      throw Object.assign(new Error('Provide 1 to 12 symbols per scan batch.'), { status: 400 });
    }

    const hasIndian = symbols.some((s) => !s.endsWith('.US'));
    const hasUs = symbols.some((s) => s.endsWith('.US'));
    const scanRange = isEdge ? '1y' : '2y';
    const [niftyHist, spHist] = await Promise.all([
      hasIndian ? Public.history('NIFTY', scanRange).catch(() => null) : Promise.resolve(null),
      hasUs ? Public.history('SP500', scanRange).catch(() => null) : Promise.resolve(null),
    ]);
    const niftyAll = niftyHist ? completedHistory(niftyHist, 'NIFTY', now).bars : [];
    const spAll = spHist ? completedHistory(spHist, 'SP500', now).bars : [];
    const niftyBars = isEdge && niftyAll.length > 300 ? niftyAll.slice(-300) : niftyAll;
    const spBars = isEdge && spAll.length > 300 ? spAll.slice(-300) : spAll;

    const rows = await Promise.all(symbols.map(async (sym) => {
      try {
        const isUs = sym.endsWith('.US');
        const hist = await Public.history(sym, scanRange);
        const valid = completedHistory(hist, sym, now);
        const bars = isEdge && valid.bars.length > 300 ? valid.bars.slice(-300) : valid.bars;
        const res = BreakoutCore.analyzeBreakoutCandidate(bars, isUs ? spBars : niftyBars, {
          symbol: sym, horizon, capital, maxMonetaryLoss, maxPctLoss, slippageBps,
          brokerageMode, brokerageBps, currency: isUs ? 'USD' : 'INR', deep: false,
        });
        return BreakoutCore.formatScanRow({ symbol: sym, ...res });
      } catch (err) {
        return { symbol: sym, status: 'ERROR', error: err.message };
      }
    }));

    const rankOrder = {
      ACTIONABLE_BREAKOUT: 6, ACTIONABLE_PULLBACK: 5, ACTIONABLE_BASE_BREAKOUT: 4,
      WATCH_EARLY_COIL: 3, WATCH_CAUTION: 2, WAIT_FOR_PULLBACK: 1, NO_TRADE_GATED: 0,
    };
    rows.sort((a, b) => (rankOrder[b.verdict] ?? -1) - (rankOrder[a.verdict] ?? -1) || (b.compositeScore ?? -1) - (a.compositeScore ?? -1));

    return {
      status: 'OK',
      action: 'scan',
      horizon,
      macroContext: rows.find((r) => r.status === 'OK') ? {
        healthy: rows.find((r) => r.status === 'OK').macroHealthy,
      } : null,
      count: rows.length,
      rows,
    };
  }

  const symbol = Symbols.resolve(String(body.symbol || 'RELIANCE').trim());
  const isUs = symbol.endsWith('.US');
  const benchSym = isUs ? 'SP500' : 'NIFTY';
  const [stockHist, benchHist] = await Promise.all([
    Public.history(symbol, '5y'),
    (symbol === 'NIFTY' || symbol === 'SP500') ? Promise.resolve(null) : Public.history(benchSym, '5y').catch(() => null),
  ]);

  const boCache = isEdge ? (globalThis.__samatvaBreakoutAnalyzeCache || (globalThis.__samatvaBreakoutAnalyzeCache = new Map())) : null;
  const boKey = isEdge ? `${symbol}|${horizon}|${capital}|${maxMonetaryLoss}|${maxPctLoss}|${slippageBps}|${brokerageMode}|${brokerageBps}|${stockHist?.bars?.at(-1)?.t || 0}` : null;
  const boHit = boKey ? boCache.get(boKey) : null;
  if (boHit && now - boHit.at < 300000) return boHit.value;

  const result = BreakoutCore.analyzeFromHistories({
    stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss, maxPctLoss, slippageBps,
    brokerageMode, brokerageBps, now, deep: true, isEdge,
  });

  if (boKey && result.status === 'OK') {
    if (boCache.size >= 60) {
      const oldest = boCache.keys().next().value;
      if (oldest !== undefined) boCache.delete(oldest);
    }
    boCache.set(boKey, { at: now, value: result });
  }
  return result;
}

module.exports = {
  PRESET_BASKETS,
  buildSignalAndLevelsAt: BreakoutCore.buildSignalAndLevelsAt,
  analyzeBreakoutCandidate: BreakoutCore.analyzeBreakoutCandidate,
  runBreakoutEngineRequest,
};
