import amfi from '../cloud/amfi-nse-cap-2026-06.json' with {type:'json'};
import {parseBankDisclosures} from './bank-metrics.mjs';

const bankSymbols = new Set('HDFCBANK ICICIBANK AXISBANK KOTAKBANK SBIN BANKBARODA CANBK PNB UNIONBANK INDIANB BANKINDIA UCOBANK CENTRALBK MAHABANK PSB IOB IDBI IDFCFIRSTB INDUSINDBK FEDERALBNK AUBANK BANDHANBNK RBLBANK YESBANK CUB CSBBANK DCBBANK DHANBANK EQUITASBNK ESAFSFB FINOPB J&KBANK KARURVYSYA KTKBANK SOUTHBANK TMB UJJIVANSFB UTKARSHBNK SURYODAY CAPITALSFB JSFB'.split(' '));
const active = new Map();
const plain = html => String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;|&#160;/gi, ' ').replace(/&#x27;|&#39;/gi, "'").replace(/\s+/g, ' ').trim();

function numeric(input) {
  const match = String(input ?? '').trim().replace(/[₹,%\s]/g, '').replace(/^−/, '-').match(/^([+-]?\d+(?:\.\d+)?)([KMBT]?)$/i);
  return match ? Number(match[1]) * ({K: 1e3, M: 1e6, B: 1e9, T: 1e12}[match[2].toUpperCase()] || 1) : null;
}

function tableRows(html) {
  const rows = new Map();
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].map(m => ({label: plain(m[2]), attributes: m[1]}));
    if (cells.length > 1) {
      const cleanKey = cells[0].label.replace(/\s*\+$/, '').trim();
      if (cleanKey && !rows.has(cleanKey)) rows.set(cleanKey, cells.slice(1));
    }
  }
  return rows;
}

const value = (a, b, scale = 1) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b * scale : null;

async function page(url) {
  const response = await fetch(url, {headers: {Accept: 'text/html'}, signal: AbortSignal.timeout(8500), cf: {cacheTtlByStatus: {'200-299': 3600, '404': 900, '500-599': 0}, cacheEverything: true}});
  if (!response.ok) return '';
  const html = await response.text();
  const tag = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/i)?.[0];
  const canonical = tag?.match(/href=["']([^"']+)/i)?.[1]?.replace(/&amp;/g, '&');
  const samePath = u => decodeURIComponent(new URL(u).pathname).replace(/\/$/, '').toUpperCase();
  return canonical && samePath(canonical) === samePath(url) ? html : '';
}

async function jsonAt(url) {
  try {
    const r = await fetch(url, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(6500), cf: {cacheEverything: true, cacheTtlByStatus: {'200-299': 900, '400-599': 0}}});
    return r.ok ? await r.json() : {};
  } catch { return {}; }
}

const scanner = 'https://scanner.tradingview.com/symbol?';
export async function security(symbol, fields) {
  return jsonAt(scanner + new URLSearchParams({symbol, fields: fields.join(',')}));
}

function financialTable(html, id) {
  const section = html.match(new RegExp('<section\\b[^>]*\\bid="' + id + '"[^>]*>([\\s\\S]*?)</section>', 'i'))?.[1] || '';
  const tableHtml = section.match(/<table\b[\s\S]*?<\/table>/i)?.[0] || section;
  const header = tableHtml.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1] || '';
  const periods = [...header.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(m => plain(m[1])).slice(1);
  const rows = tableRows(tableHtml);
  return {
    periods,
    number(label, period) {
      const cells = rows.get(label) || rows.get(label + ' +');
      const idx = periods.indexOf(period);
      return idx >= 0 ? numeric(cells?.[idx]?.label) : null;
    },
  };
}

function companyDocuments(html) {
  const section = html.match(/<section\b[^>]*id="documents"[^>]*>([\s\S]*?)<\/section>/i)?.[1];
  if (!section) return null;
  const documents = [];
  for (const group of section.split(/<h3\b/i).slice(1)) {
    const category = plain(group.match(/^[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '');
    if (!/^(Annual reports|Concalls|Announcements)$/i.test(category)) continue;
    let count = 0;
    for (const listItem of group.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
      const period = plain(listItem[1]).match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+20\d{2}\b/i)?.[0];
      for (const a of listItem[1].matchAll(/<a\b[^>]*href="(https:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const label = plain(a[2]);
        if (!label || documents.some(d => d.url === a[1])) continue;
        documents.push({title: [category, period, label.slice(0,120)].filter(Boolean).join(' · '), url: a[1]});
        if (++count === 5) break;
      }
      if (count === 5) break;
    }
  }
  return documents;
}

async function loadProfile(symbol) {
  const sym = encodeURIComponent(symbol);
  const sources = {
    stats: 'https://www.tradingview.com/symbols/NSE-' + sym + '/',
    cycle: 'https://www.screener.in/company/' + sym + '/consolidated/',
    bank: 'https://app.valarth.in/stocks/' + sym,
    cap: 'https://www.amfiindia.com/otherdata/categorisation-of-stocks',
  };
  const get = async url => { try { return await page(url); } catch { return ''; } };
  const fields = (
    'name exchange description type currency fundamental_currency_code close ' +
    'market_cap_basic enterprise_value_current enterprise_value_ebitda_ttm ' +
    'price_earnings_ttm price_book_fq price_sales_current price_free_cash_flow_ttm ' +
    'dividends_yield_current return_on_equity return_on_assets return_on_invested_capital ' +
    'gross_margin_ttm operating_margin_ttm net_margin_ttm ' +
    'current_ratio quick_ratio debt_to_equity total_debt_fq cash_n_short_term_invest_fq ' +
    'float_shares_outstanding total_shares_outstanding total_equity_fq total_revenue_ttm ' +
    'free_cash_flow_ttm net_debt_fq ebitda_ttm earnings_per_share_diluted_ttm ' +
    'total_revenue_yoy_growth_ttm earnings_per_share_diluted_yoy_growth_ttm ' +
    'price_52_week_high price_52_week_low beta_1_year sector industry last_bar_update_time'
  ).split(' ');
  const feedSymbol = symbol.replaceAll('-', '_');
  const [raw, consolidated, fx, bankInitial] = await Promise.all([
    security('NSE:' + feedSymbol, fields),
    get(sources.cycle),
    security('FX_IDC:USDINR', ['name', 'currency', 'close']),
    bankSymbols.has(symbol) ? get(sources.bank) : '',
  ]);
  const tv = raw.name === feedSymbol && raw.exchange === 'NSE' && raw.type === 'stock' ? raw : {};
  let annual = consolidated, scope = 'Consolidated';
  if (!annual) { sources.cycle = sources.cycle.replace('consolidated/', ''); annual = await get(sources.cycle); scope = 'Standalone'; }
  sources.history = sources.cycle;
  const bank = bankSymbols.has(symbol) || /\bbanks?\b/i.test(tv.industry || '') || />\s*Net NPA %\s*</i.test(annual);
  const bankPage = bank && !bankSymbols.has(symbol) ? await get(sources.bank) : bankInitial;
  const bankRows = new Map([...bankPage.matchAll(/<div class="lv">\s*<span>([^<]+)<\/span>\s*<b>([^<]*)<\/b>/g)].map(m => [plain(m[1]), numeric(m[2])]));
  const basis = plain(bankPage.match(/<div[^>]*>\s*(Basis:\s*standalone accounts[^<]*)<\/div>/i)?.[1]);
  const baseBankMetrics = Object.fromEntries([['nim', 'Net interest margin'], ['credit', 'Credit cost'], ['coverage', 'Provision coverage']].map(([key, label]) => [key, basis ? bankRows.get(label) ?? null : null]));

  const top = new Map();
  for (const match of (annual.match(/<ul[^>]*id="top-ratios"[^>]*>([\s\S]*?)<\/ul>/i)?.[1] || '').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const label = plain(match[1].match(/<span class="name">([\s\S]*?)<\/span>/)?.[1]);
    const v = numeric(match[1].match(/<span class="number">([^<]+)<\/span>/)?.[1]);
    if (label) top.set(label, v);
  }

  const getNum = k => Number.isFinite(tv[k]) ? tv[k] : null;
  const fxRate = tv.fundamental_currency_code === 'INR' ? 1 : tv.fundamental_currency_code === 'USD' && fx.name === 'USDINR' && fx.currency === 'INR' && fx.close > 0 ? fx.close : null;
  const converted = k => getNum(k) !== null && fxRate !== null ? getNum(k) * fxRate : null;
  const capCr = top.get('Market Cap');
  const marketCap = capCr > 0 ? capCr * 1e7 : converted('market_cap_basic');
  const moneyBasis = capCr > 0 ? 'Screener market capitalisation' : 'TradingView market capitalisation';

  const cash = financialTable(annual, 'cash-flow');
  const pnl = financialTable(annual, 'profit-loss');
  const bs = financialTable(annual, 'balance-sheet');
  const ratios = financialTable(annual, 'ratios');
  const quartersTbl = financialTable(annual, 'quarters');
  const shpTbl = financialTable(annual, 'shareholding');
  const bankParsed = bank ? parseBankDisclosures(bankPage, annual, quartersTbl) : { metrics: {}, availableKeys: [], missingKeys: [] };
  const bankMetrics = bank
    ? {
        ...bankParsed.metrics,
        nim: baseBankMetrics.nim ?? bankParsed.metrics.nim ?? null,
        credit: baseBankMetrics.credit ?? bankParsed.metrics.credit ?? null,
        coverage: baseBankMetrics.coverage ?? bankParsed.metrics.coverage ?? null,
        availableKeys: bankParsed.availableKeys,
        missingKeys: bankParsed.missingKeys,
      }
    : baseBankMetrics;

  // Parse Screener.in multi-year compounded growth summary tables (Sales / Profit / Stock CAGR / ROE)
  const growthRanges = {};
  for (const tbl of annual.matchAll(/<table[^>]*class="[^"]*ranges-table[^"]*"[^>]*>([\s\S]*?)<\/table>/gi)) {
    const title = plain(tbl[1].match(/<th\b[^>]*>([\s\S]*?)<\/th>/i)?.[1] || '');
    if (!title) continue;
    const map = {};
    for (const row of tbl[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const tds = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => plain(m[1]));
      if (tds.length >= 2) {
        const key = tds[0].replace(/:$/, '').trim();
        map[key] = numeric(tds[1]);
      }
    }
    growthRanges[title] = map;
  }

  // Parse Screener.in Pros / Cons (rule-based Screener notes — clearly labeled in UI)
  const extractList = (cls) => {
    const block = annual.match(new RegExp('<div[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>[\\s\\S]*?<ul[^>]*>([\\s\\S]*?)<\\/ul>', 'i'))?.[1] || '';
    return [...block.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m => plain(m[1])).filter(Boolean).slice(0, 8);
  };
  const screenerNotes = { pros: extractList('pros'), cons: extractList('cons') };

  const historyRows = [];
  for (const period of pnl.periods.filter(p => /^[A-Za-z]{3} 20\d\d$/.test(p)).slice(-8)) {
    const profit = pnl.number('Net Profit', period);
    const sales = pnl.number('Sales', period) ?? pnl.number('Revenue', period);
    const operatingProfit = pnl.number('Operating Profit', period);
    const opm = pnl.number('OPM %', period);
    const interest = pnl.number('Interest', period);
    const depreciation = pnl.number('Depreciation', period);
    const eps = pnl.number('EPS in Rs', period);
    const cfo = cash.number('Cash from Operating Activity', period);
    const cfi = cash.number('Cash from Investing Activity', period);
    const fcf = cash.number('Free Cash Flow', period);
    const roce = ratios.number('ROCE %', period);
    const eq = bs.number('Equity Capital', period), res = bs.number('Reserves', period);
    const equity = Number.isFinite(eq) && Number.isFinite(res) ? eq + res : null;
    const debt = bs.number('Borrowings', period) ?? bs.number('Borrowing', period);
    const fixedAssets = bs.number('Fixed Assets', period);
    const cwip = bs.number('CWIP', period);
    const totalAssets = bs.number('Total Assets', period);
    const debtorDaysYr = ratios.number('Debtor Days', period);
    const invDaysYr = ratios.number('Inventory Days', period);
    const cccYr = ratios.number('Cash Conversion Cycle', period);
    historyRows.push({
      year: period, sales, operatingProfit, opm, interest, depreciation, profit, eps,
      cfo, cfi, fcf, roce, equityCap: eq, reserves: res, equity, debt,
      fixedAssets, cwip, totalAssets, debtorDays: debtorDaysYr, inventoryDays: invDaysYr, ccc: cccYr,
      de: value(debt, equity),
    });
  }

  const quarters = quartersTbl.periods.filter(p => /^[A-Za-z]{3} 20\d\d$/.test(p)).slice(-8).map(period => ({
    period,
    sales: quartersTbl.number('Sales', period) ?? quartersTbl.number('Revenue', period),
    salesGrowth: quartersTbl.number('YoY Sales growth', period),
    operatingProfit: quartersTbl.number('Operating Profit', period),
    opm: quartersTbl.number('OPM %', period),
    profit: quartersTbl.number('Net Profit', period),
    eps: quartersTbl.number('EPS in Rs', period),
  }));

  const shpPeriods = shpTbl.periods.filter(p => /^[A-Za-z]{3} 20\d\d$/.test(p)).slice(-8);
  const shareholding = shpPeriods.map(period => ({
    period,
    promoters: shpTbl.number('Promoters', period),
    fii: shpTbl.number('FIIs', period),
    dii: shpTbl.number('DIIs', period),
    government: shpTbl.number('Government', period),
    public: shpTbl.number('Public', period),
    shareholders: shpTbl.number('No. of Shareholders', period),
  }));

  const nicheSignals = computeMultibaggerSignals(historyRows, shareholding, top.get('Pledged percentage') ?? null, bank);

  function latest(report, key) {
    for (const period of [...report.periods].reverse()) {
      const n = report.number(key, period);
      if (n !== null) return {number: n, period};
    }
    return {};
  }

  const ccc = latest(ratios, 'Cash Conversion Cycle');
  const debtorDays = latest(ratios, 'Debtor Days');
  const inventoryDays = latest(ratios, 'Inventory Days');
  const payableDays = latest(ratios, 'Days Payable');
  const wcDays = latest(ratios, 'Working Capital Days');
  const fcf = latest(cash, 'Free Cash Flow');
  const roceLatest = latest(ratios, 'ROCE %');
  const shares = getNum('total_shares_outstanding');
  const floatPct = value(getNum('float_shares_outstanding'), shares, 100);
  const revTtm = converted('total_revenue_ttm');
  const ebitdaTtm = converted('ebitda_ttm');
  const ev = converted('enterprise_value_current');
  const pe = getNum('price_earnings_ttm') ?? top.get('Stock P/E') ?? null;
  const epsGrowth = getNum('earnings_per_share_diluted_yoy_growth_ttm');
  const peg = Number.isFinite(pe) && Number.isFinite(epsGrowth) && epsGrowth > 1 ? pe / epsGrowth : null;
  const fcfVal = converted('free_cash_flow_ttm') ?? (fcf.number != null ? fcf.number * 1e7 : null);
  const totalDebt = converted('total_debt_fq');
  const totalCash = converted('cash_n_short_term_invest_fq');
  const latestShp = shareholding.at(-1) || {};

  const metrics = {
    marketCap,
    pe,
    pb: getNum('price_book_fq') ?? (top.get('Book Value') > 0 && getNum('close') > 0 ? getNum('close') / top.get('Book Value') : null),
    ps: getNum('price_sales_current'),
    peg,
    dividend: getNum('dividends_yield_current') ?? top.get('Dividend Yield') ?? null,
    ev,
    evEbitda: getNum('enterprise_value_ebitda_ttm'),
    evSales: ev != null && revTtm > 0 ? ev / revTtm : null,
    roe: getNum('return_on_equity') ?? top.get('ROE') ?? null,
    roce: top.get('ROCE') ?? roceLatest.number ?? null,
    roa: getNum('return_on_assets'),
    roic: getNum('return_on_invested_capital'),
    grossMargin: getNum('gross_margin_ttm'),
    operatingMargin: getNum('operating_margin_ttm') ?? quarters.at(-1)?.opm ?? null,
    ebitdaMargin: ebitdaTtm != null && revTtm > 0 ? (ebitdaTtm / revTtm) * 100 : null,
    netMargin: getNum('net_margin_ttm'),
    revenueGrowth: getNum('total_revenue_yoy_growth_ttm'),
    epsGrowth,
    revenueTtmCr: revTtm != null ? revTtm / 1e7 : null,
    ebitdaTtmCr: ebitdaTtm != null ? ebitdaTtm / 1e7 : null,
    epsTtm: converted('earnings_per_share_diluted_ttm'),
    bookValue: top.get('Book Value') ?? null,
    faceValue: top.get('Face Value') ?? null,
    float: floatPct !== null && floatPct >= 0 && floatPct <= 100 ? floatPct : null,
    promoters: latestShp.promoters ?? null,
    fii: latestShp.fii ?? null,
    dii: latestShp.dii ?? null,
    bookSales: value(getNum('total_equity_fq'), getNum('total_revenue_ttm')),
    de: getNum('debt_to_equity') ?? historyRows.at(-1)?.de ?? null,
    currentRatio: getNum('current_ratio'),
    quickRatio: getNum('quick_ratio'),
    totalDebtCr: totalDebt != null ? totalDebt / 1e7 : null,
    totalCashCr: totalCash != null ? totalCash / 1e7 : null,
    netDebt: value(converted('net_debt_fq'), converted('ebitda_ttm')),
    fcfy: value(fcfVal, marketCap, 100),
    fcfCr: fcfVal != null ? fcfVal / 1e7 : null,
    ccc: ccc.number ?? null,
    debtorDays: debtorDays.number ?? null,
    inventoryDays: inventoryDays.number ?? null,
    payableDays: payableDays.number ?? null,
    wcDays: wcDays.number ?? null,
    beta: getNum('beta_1_year'),
  };

  const highLowStr = String(top.get('High / Low') ?? '');
  const hlParts = highLowStr.match(/[\d,.]+/g);
  const screenerHigh = hlParts?.length >= 1 ? Number(hlParts[0].replaceAll(',', '')) : null;
  const screenerLow = hlParts?.length >= 2 ? Number(hlParts[1].replaceAll(',', '')) : null;
  const priceContext = {
    close: getNum('close') ?? top.get('Current Price') ?? null,
    high52w: getNum('price_52_week_high') ?? (Number.isFinite(screenerHigh) ? screenerHigh : null),
    low52w: getNum('price_52_week_low') ?? (Number.isFinite(screenerLow) ? screenerLow : null),
    sector: tv.sector || null,
    industry: tv.industry || null,
  };

  const rank = amfi.ranks[symbol];
  const cap = Number.isInteger(rank) ? {rank, type: rank <= 100 ? 'Large cap' : rank <= 250 ? 'Mid cap' : 'Small cap', asOf: amfi.date} : null;
  const quoteDate = Number.isFinite(tv.last_bar_update_time) ? new Date(tv.last_bar_update_time * 1000).toISOString() : null;
  const bankName = plain(annual.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1]);
  return {
    symbol,
    name: tv.description || bankName,
    cap,
    bank,
    bankMetrics,
    basis,
    metrics,
    priceContext,
    scope,
    moneyBasis,
    fxRate,
    fxCurrency: tv.fundamental_currency_code,
    cccPeriod: ccc.period || null,
    fcfPeriod: getNum('free_cash_flow_ttm') !== null ? 'TTM' : fcf.period || null,
    documents: companyDocuments(annual),
    growthRanges,
    screenerNotes,
    nicheSignals,
    history: historyRows.filter(r => Number.isFinite(r.profit) || Number.isFinite(r.sales)),
    quarters: quarters.filter(q => Number.isFinite(q.sales) || Number.isFinite(q.profit)),
    shareholding: shareholding.filter(s => Number.isFinite(s.promoters) || Number.isFinite(s.fii) || Number.isFinite(s.public)),
    quoteDate,
    sources,
    available: Number.isFinite(marketCap) || historyRows.length > 0 || quarters.length > 0 || Object.values(bankMetrics).some(Number.isFinite),
    fetchedAt: new Date().toISOString(),
  };
}

export function computeMultibaggerSignals(historyRows = [], shareholding = [], pledgedPct = null, bank = false) {
  const latestYr = historyRows.at(-1) || {};
  const yr3 = historyRows.length >= 4 ? historyRows.at(-4) : historyRows[0] || {};
  const distinct3Y = Boolean(latestYr.year && yr3.year && latestYr.year !== yr3.year);
  const last3 = historyRows.slice(-3);
  const sum3Cfo = last3.reduce((s, r) => s + (Number.isFinite(r.cfo) ? r.cfo : 0), 0);
  const sum3Pat = last3.reduce((s, r) => s + (Number.isFinite(r.profit) ? r.profit : 0), 0);
  const cfoToPat3Y = last3.length >= 2 && sum3Pat > 0 && last3.some(r => Number.isFinite(r.cfo)) ? sum3Cfo / sum3Pat : null;
  const cfoToPatLatest = Number.isFinite(latestYr.cfo) && Number.isFinite(latestYr.profit) && latestYr.profit > 0 ? latestYr.cfo / latestYr.profit : null;
  const cwipToFixedPct = Number.isFinite(latestYr.cwip) && Number.isFinite(latestYr.fixedAssets) && latestYr.fixedAssets > 0 ? (100 * latestYr.cwip) / latestYr.fixedAssets : null;
  const equityDilution3Y = distinct3Y && Number.isFinite(latestYr.equityCap) && Number.isFinite(yr3.equityCap) && yr3.equityCap > 0 ? (100 * (latestYr.equityCap - yr3.equityCap)) / yr3.equityCap : null;
  const opmExpansion3Y = distinct3Y && Number.isFinite(latestYr.opm) && Number.isFinite(yr3.opm) ? latestYr.opm - yr3.opm : null;
  const interestCoverage = Number.isFinite(latestYr.operatingProfit) && Number.isFinite(latestYr.interest) && latestYr.interest > 0 ? latestYr.operatingProfit / latestYr.interest : null;

  // Incremental ROIC (3Y): ΔEBIT ÷ ΔInvested Capital (non-banks only; guarded against IC <= 0)
  const ebitOf = (r) => Number.isFinite(r?.operatingProfit)
    ? (Number.isFinite(r?.depreciation) ? r.operatingProfit - r.depreciation : r.operatingProfit)
    : null;
  const icOf = (r) => Number.isFinite(r?.equity) && Number.isFinite(r?.debt) ? r.equity + r.debt : null;
  let incrementalRoic3Y = null, deltaEbit3Y = null, deltaIc3Y = null, icDirection = null;
  if (!bank && distinct3Y) {
    const eNow = ebitOf(latestYr), eOld = ebitOf(yr3);
    const icNow = icOf(latestYr), icOld = icOf(yr3);
    if (Number.isFinite(eNow) && Number.isFinite(eOld) && Number.isFinite(icNow) && Number.isFinite(icOld)) {
      deltaEbit3Y = eNow - eOld;
      deltaIc3Y = icNow - icOld;
      if (deltaIc3Y > 0) {
        incrementalRoic3Y = (100 * deltaEbit3Y) / deltaIc3Y;
        icDirection = 'expanding';
      } else if (deltaIc3Y < 0) {
        icDirection = 'shrinking';
      } else {
        icDirection = 'flat';
      }
    }
  }

  // Physical Asset Base Expansion (Fixed Assets + CWIP, 3Y %)
  const assetOf = (r) => Number.isFinite(r?.fixedAssets) ? r.fixedAssets + (Number.isFinite(r?.cwip) ? r.cwip : 0) : null;
  const aNow = assetOf(latestYr), aOld = assetOf(yr3);
  const assetBaseGrowth3Y = !bank && distinct3Y && Number.isFinite(aNow) && Number.isFinite(aOld) && aOld > 0
    ? (100 * (aNow - aOld)) / aOld
    : null;

  // Operating Margin Stability (5Y pricing-power proxy)
  const opmVals = historyRows.slice(-5).map(r => r.opm).filter(Number.isFinite);
  const opmMin5Y = opmVals.length >= 3 ? Math.min(...opmVals) : null;
  const opmMax5Y = opmVals.length >= 3 ? Math.max(...opmVals) : null;
  const opmRange5Y = Number.isFinite(opmMin5Y) && Number.isFinite(opmMax5Y) ? opmMax5Y - opmMin5Y : null;

  // Ownership migration (pp Δ) + Low-to-Rising Institutional Ownership detector
  const sLast = shareholding.at(-1) || {}, sPrev = shareholding.at(-2) || {}, sYoy = shareholding.length >= 5 ? shareholding.at(-5) : shareholding[0] || {};
  const distinctShpYoy = Boolean(sLast.period && sYoy.period && sLast.period !== sYoy.period);
  const promoterQoqDelta = Number.isFinite(sLast.promoters) && Number.isFinite(sPrev.promoters) && sLast.period !== sPrev.period ? sLast.promoters - sPrev.promoters : null;
  const promoterYoyDelta = distinctShpYoy && Number.isFinite(sLast.promoters) && Number.isFinite(sYoy.promoters) ? sLast.promoters - sYoy.promoters : null;
  const instOf = (s) => (Number.isFinite(s?.fii) ? s.fii : 0) + (Number.isFinite(s?.dii) ? s.dii : 0);
  const hasInstLast = Number.isFinite(sLast.fii) || Number.isFinite(sLast.dii);
  const hasInstPrev = Number.isFinite(sPrev.fii) || Number.isFinite(sPrev.dii);
  const hasInstYoy = Number.isFinite(sYoy.fii) || Number.isFinite(sYoy.dii);
  const instTotalNow = hasInstLast ? instOf(sLast) : null;
  const instTotalYoyAgo = distinctShpYoy && hasInstYoy ? instOf(sYoy) : null;
  const instYoyPp = Number.isFinite(instTotalNow) && Number.isFinite(instTotalYoyAgo) ? instTotalNow - instTotalYoyAgo : null;
  const fiiDiiQoqDelta = hasInstLast && hasInstPrev && sLast.period !== sPrev.period ? instOf(sLast) - instOf(sPrev) : null;
  const instEmerging = Number.isFinite(instTotalYoyAgo) && Number.isFinite(instYoyPp) ? (instTotalYoyAgo <= 15 && instYoyPp >= 1.5) : null;
  const shareholderDeltaPct = distinctShpYoy && Number.isFinite(sLast.shareholders) && Number.isFinite(sYoy.shareholders) && sYoy.shareholders > 0
    ? (100 * (sLast.shareholders - sYoy.shareholders)) / sYoy.shareholders
    : null;

  return {
    cfoToPatLatest, cfoToPat3Y, cwipCr: latestYr.cwip ?? null, fixedAssetsCr: latestYr.fixedAssets ?? null,
    cwipToFixedPct, equityDilution3Y, opmExpansion3Y, opmMin5Y, opmMax5Y, opmRange5Y,
    incrementalRoic3Y, deltaEbit3Y, deltaIc3Y, icDirection, assetBaseGrowth3Y,
    interestCoverage, promoterQoqDelta, promoterYoyDelta, fiiDiiQoqDelta,
    instTotalNow, instTotalYoyAgo, instYoyPp, instEmerging, shareholderDeltaPct, pledgedPct,
  };
}

export async function companyProfile(request) {
  const url = new URL(request.url), symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
  if (request.method !== 'GET') return Response.json({error: 'Use GET.'}, {status: 405, headers: {Allow: 'GET'}});
  if (!/^[A-Z0-9][A-Z0-9&.-]{0,28}$/.test(symbol)) return Response.json({error: 'Enter an NSE equity symbol.'}, {status: 400});
  const key = new Request(url.origin + '/api/v2/company-profile?docs=2&symbol=' + encodeURIComponent(symbol));
  const cache = globalThis.caches?.default, cached = await cache?.match(key);
  if (cached) return cached;
  let task = active.get(symbol);
  if (!task) {
    task = loadProfile(symbol).finally(() => active.delete(symbol));
    active.set(symbol, task);
  }
  const data = await task;
  const res = Response.json(data, {headers: {'Cache-Control': 'public, max-age=' + (data.available ? 1800 : 45), 'X-Content-Type-Options': 'nosniff'}});
  if (cache) await cache.put(key, res.clone()).catch(() => {});
  return res;
}
