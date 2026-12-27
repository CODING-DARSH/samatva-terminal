/**
 * Long-Term Multibagger & High-Growth Compounders Screener backend.
 *
 * Uses a SINGLE TradingView India scanner call to cover ~2,200+ NSE stocks
 * across fundamentals, growth, capital efficiency, valuation, float, and
 * Stage-2 structure, joined with D1 NSE EOD delivery/turnover/AMFI snapshot.
 *
 * HONEST LIMITATION: Current/TTM fundamentals only — NO 5–10Y point-in-time
 * historical fundamental backtest exists yet. Zero fabricated win rates/CAGRs.
 */

const SCAN_URL = 'https://scanner.tradingview.com/india/scan';
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (v, d = 2) => (fin(v) ? Number(v.toFixed(d)) : null);

const COLUMNS = [
  'name',
  'description',
  'sector',
  'industry',
  'close',
  'market_cap_basic',
  'price_earnings_ttm',
  'price_book_fq',
  'price_sales_current',
  'price_free_cash_flow_ttm',
  'enterprise_value_ebitda_ttm',
  'return_on_equity',
  'return_on_invested_capital',
  'return_on_assets',
  'operating_margin_ttm',
  'net_margin_ttm',
  'gross_margin_ttm',
  'total_revenue_yoy_growth_ttm',
  'earnings_per_share_diluted_yoy_growth_ttm',
  'debt_to_equity',
  'current_ratio',
  'free_cash_flow_ttm',
  'cash_f_operating_activities_ttm',
  'capital_expenditures_ttm',
  'total_debt_fq',
  'cash_n_short_term_invest_fq',
  'total_revenue_ttm',
  'net_income_ttm',
  'ebitda_ttm',
  'dividends_yield_current',
  'float_shares_outstanding',
  'total_shares_outstanding',
  'EMA50',
  'EMA200',
  'price_52_week_high',
  'price_52_week_low',
  'Volatility.M',
  'Perf.1M',
  'Perf.3M',
  'Perf.6M',
  'Perf.Y',
  'Perf.5Y',
  'average_volume_30d_calc',
  'Value.Traded',
];

export function classifyCompounderLenses(r) {
  const lenses = [];
  const mcCr = r.marketCapCr;
  const revG = r.revGrowth;
  const epsG = r.epsGrowth;
  const roe = r.roe;
  const de = r.de;
  const isBank = /\bbank|financ|nbfc|insur/i.test(String(r.industry || '') + ' ' + String(r.sector || ''));
  const debtOk = isBank ? true : (de == null ? false : de <= 0.85);
  const stage2 = fin(r.close) && fin(r.ema200) && r.close > r.ema200;
  const realCashOk = isBank ? (fin(roe) && roe >= 13) : (fin(r.cfoToPat) ? r.cfoToPat >= 0.65 : (fin(r.fcfCr) && r.fcfCr > 0));

  // 1. Cash-Backed Growth (anti-manipulation: real operating cash >= 65% of profit, NOT easy-to-game ratios!)
  if (
    fin(revG) && revG >= 12 &&
    fin(epsG) && epsG >= 15 &&
    realCashOk &&
    debtOk
  ) {
    lenses.push('cash_growth');
  }

  // 2. Delivery & Accumulation Trail (TMD Behaviour Inferred — NEVER confused with disclosed buyer identity!)
  if (
    (r.accumStreak >= 2 || (fin(r.deliveryZScore) && r.deliveryZScore >= 1.0)) &&
    fin(r.turnoverCr) && r.turnoverCr >= 2 &&
    (stage2 || (fin(r.from52wHighPct) && r.from52wHighPct >= -20))
  ) {
    lenses.push('smart_trail');
  }

  // 3. Reinvestment / Small-Mid Runway (active capex OR FCF-funded small/mid compounders)
  if (
    fin(mcCr) && mcCr >= 250 && mcCr <= 35000 &&
    fin(revG) && revG >= 15 &&
    (isBank || (fin(r.capexToRevPct) && r.capexToRevPct >= 4) || (fin(r.fcfCr) && r.fcfCr > 0)) &&
    debtOk &&
    (isBank || !fin(r.cfoToPat) || r.cfoToPat >= 0.5)
  ) {
    lenses.push('capex_runway');
  }

  // 4. Recovery & Absorption (turnaround EPS + tight volatility / base forming near EMA50)
  if (
    fin(epsG) && epsG >= 20 &&
    fin(r.from52wHighPct) && r.from52wHighPct <= -10 && r.from52wHighPct >= -55 &&
    fin(r.close) && fin(r.ema50) && r.close >= r.ema50 * 0.96 &&
    (!fin(r.volM) || r.volM <= 4.5)
  ) {
    lenses.push('turnaround_vcp');
  }

  // 5. Stage-2 Runway (emerging compounders: cash-backed + growth + small/mid runway + Stage-2 base transition)
  if (
    fin(mcCr) && mcCr >= 250 && mcCr <= 45000 &&
    fin(revG) && revG >= 12 &&
    fin(epsG) && epsG >= 15 &&
    realCashOk &&
    debtOk &&
    stage2 &&
    fin(r.from52wHighPct) && r.from52wHighPct >= -22
  ) {
    lenses.push('stage2_runway');
  }

  return lenses;
}

function mapTvRow(row, cashMap) {
  const vals = row?.d;
  if (!Array.isArray(vals) || vals.length < COLUMNS.length) return null;
  const o = {};
  COLUMNS.forEach((k, i) => { o[k] = vals[i]; });
  const sym = String(o.name || '').trim().toUpperCase().replaceAll('_', '-');
  if (!sym) return null;

  const close = fin(o.close) ? round(o.close, 2) : null;
  const mcCr = fin(o.market_cap_basic) ? round(o.market_cap_basic / 1e7, 0) : null;
  const fcfCr = fin(o.free_cash_flow_ttm) ? round(o.free_cash_flow_ttm / 1e7, 1) : null;
  const cfoCr = fin(o.cash_f_operating_activities_ttm) ? round(o.cash_f_operating_activities_ttm / 1e7, 1) : null;
  const capexCr = fin(o.capital_expenditures_ttm) ? round(Math.abs(o.capital_expenditures_ttm) / 1e7, 1) : null;
  const debtCr = fin(o.total_debt_fq) ? round(o.total_debt_fq / 1e7, 1) : null;
  const cashCr = fin(o.cash_n_short_term_invest_fq) ? round(o.cash_n_short_term_invest_fq / 1e7, 1) : null;
  const netCashCr = fin(cashCr) && fin(debtCr) ? round(cashCr - debtCr, 1) : null;
  const revCr = fin(o.total_revenue_ttm) ? round(o.total_revenue_ttm / 1e7, 1) : null;
  const niCr = fin(o.net_income_ttm) ? round(o.net_income_ttm / 1e7, 1) : null;
  const capexToRevPct = fin(capexCr) && fin(revCr) && revCr > 0 ? round((100 * capexCr) / revCr, 1) : null;
  const cfoToPat = fin(cfoCr) && fin(niCr) && niCr > 0 ? round(cfoCr / niCr, 2) : null;
  const floatPct = fin(o.float_shares_outstanding) && fin(o.total_shares_outstanding) && o.total_shares_outstanding > 0
    ? round(Math.min(100, Math.max(0, (100 * o.float_shares_outstanding) / o.total_shares_outstanding)), 1)
    : null;
  const fcfYield = fin(fcfCr) && fin(mcCr) && mcCr > 0 ? round((100 * fcfCr) / mcCr, 2) : null;
  const cfoQuality = fin(fcfCr) && fin(niCr) && niCr > 0 ? round(fcfCr / niCr, 2) : null;
  const from52wHighPct = fin(close) && fin(o.price_52_week_high) && o.price_52_week_high > 0
    ? round((100 * (close - o.price_52_week_high)) / o.price_52_week_high, 1)
    : null;
  const vsEma200Pct = fin(close) && fin(o.EMA200) && o.EMA200 > 0
    ? round((100 * (close - o.EMA200)) / o.EMA200, 1)
    : null;
  const pe = fin(o.price_earnings_ttm) && o.price_earnings_ttm > 0 ? round(o.price_earnings_ttm, 1) : null;
  const epsG = fin(o.earnings_per_share_diluted_yoy_growth_ttm) ? round(o.earnings_per_share_diluted_yoy_growth_ttm, 1) : null;
  const peg = fin(pe) && fin(epsG) && epsG >= 5 ? round(pe / epsG, 2) : null;
  const isBank = /\bbank|financ|nbfc|insur/i.test(String(o.industry || '') + ' ' + String(o.sector || ''));
  const redFlags = [];
  if (!isBank && fin(cfoToPat) && cfoToPat < 0.45) redFlags.push('Low CFO/PAT');
  if (!isBank && fin(o.debt_to_equity) && o.debt_to_equity > 1.5) redFlags.push('High D/E');
  if (!isBank && fin(o.operating_margin_ttm) && o.operating_margin_ttm < 0) redFlags.push('Neg OPM');
  if (fin(niCr) && niCr < 0) redFlags.push('Net Loss');
  if (fin(o.total_revenue_yoy_growth_ttm) && o.total_revenue_yoy_growth_ttm < -10) redFlags.push('Rev Drop');
  if (fin(floatPct) && floatPct < 15) redFlags.push('Tiny Float');

  const cash = cashMap.get(sym);
  const rec = {
    symbol: sym,
    name: o.description || sym,
    sector: cash?.sector || o.sector || null,
    industry: o.industry || null,
    isBank,
    cap: cash?.cap || (mcCr >= 25000 ? 'large' : mcCr >= 5000 ? 'mid' : mcCr > 0 ? 'small' : 'unclassified'),
    capRank: cash?.capRank ?? null,
    close,
    marketCapCr: mcCr,
    revCr,
    niCr,
    cfoCr,
    capexCr,
    fcfCr,
    debtCr,
    cashCr,
    netCashCr,
    cfoToPat,
    capexToRevPct,
    redFlags,
    pe,
    peg,
    pb: fin(o.price_book_fq) ? round(o.price_book_fq, 2) : null,
    ps: fin(o.price_sales_current) ? round(o.price_sales_current, 2) : null,
    pFcf: fin(o.price_free_cash_flow_ttm) && o.price_free_cash_flow_ttm > 0 ? round(o.price_free_cash_flow_ttm, 1) : null,
    evEbitda: fin(o.enterprise_value_ebitda_ttm) && o.enterprise_value_ebitda_ttm > 0 ? round(o.enterprise_value_ebitda_ttm, 1) : null,
    divYield: fin(o.dividends_yield_current) ? round(o.dividends_yield_current, 2) : null,
    roe: fin(o.return_on_equity) ? round(o.return_on_equity, 1) : null,
    roic: fin(o.return_on_invested_capital) ? round(o.return_on_invested_capital, 1) : null,
    roa: fin(o.return_on_assets) ? round(o.return_on_assets, 1) : null,
    opm: fin(o.operating_margin_ttm) ? round(o.operating_margin_ttm, 1) : null,
    npm: fin(o.net_margin_ttm) ? round(o.net_margin_ttm, 1) : null,
    gm: fin(o.gross_margin_ttm) ? round(o.gross_margin_ttm, 1) : null,
    revGrowth: fin(o.total_revenue_yoy_growth_ttm) ? round(o.total_revenue_yoy_growth_ttm, 1) : null,
    epsGrowth: epsG,
    de: fin(o.debt_to_equity) ? round(o.debt_to_equity, 2) : null,
    currentRatio: fin(o.current_ratio) ? round(o.current_ratio, 2) : null,
    fcfYield,
    fcfToPat: cfoQuality,
    floatPct,
    ema50: fin(o.EMA50) ? round(o.EMA50, 2) : null,
    ema200: fin(o.EMA200) ? round(o.EMA200, 2) : null,
    vsEma200Pct,
    stage2: fin(close) && fin(o.EMA50) && fin(o.EMA200) ? (close > o.EMA200 && o.EMA50 >= o.EMA200 * 0.98) : null,
    from52wHighPct,
    volM: fin(o['Volatility.M']) ? round(o['Volatility.M'], 2) : null,
    perf1m: fin(o['Perf.1M']) ? round(o['Perf.1M'], 1) : null,
    perf3m: fin(o['Perf.3M']) ? round(o['Perf.3M'], 1) : null,
    perf6m: fin(o['Perf.6M']) ? round(o['Perf.6M'], 1) : null,
    perf1y: fin(o['Perf.Y']) ? round(o['Perf.Y'], 1) : null,
    perf5y: fin(o['Perf.5Y']) ? round(o['Perf.5Y'], 1) : null,
    turnoverCr: cash?.turnoverCr ?? (fin(o['Value.Traded']) ? round(o['Value.Traded'] / 1e7, 2) : null),
    deliveryPct: cash?.deliveryPct ?? null,
    deliveryZScore: cash?.deliveryZScore ?? null,
    accumStreak: cash?.accumulationStreak ?? 0,
    distStreak: cash?.distributionStreak ?? 0,
    relTurnover: cash?.relativeTurnover ?? null,
    futuresRegime: cash?.futuresRegime || null,
    upcomingEvent: cash?.upcomingEvent || null,
  };
  rec.lenses = classifyCompounderLenses(rec);
  return rec;
}

export async function routeCompounders(request, env, url, { P }) {
  const force = url.searchParams.get('refresh') === '1';
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const load = async () => {
    const cashMap = new Map();
    let cashDate = null;
    try {
      const raw = await env?.SAMATVA_DB?.prepare('SELECT payload FROM conviction_nse_snapshot WHERE model_key=?').bind('nse-full-v2').first('payload');
      if (raw) {
        const snap = JSON.parse(raw);
        cashDate = snap?.date || null;
        for (const r of snap?.rows || []) cashMap.set(r.symbol, r);
      }
    } catch {}

    const body = {
      filter: [
        { left: 'exchange', operation: 'equal', right: 'NSE' },
        { left: 'type', operation: 'equal', right: 'stock' },
        { left: 'is_primary', operation: 'equal', right: true },
        { left: 'market_cap_basic', operation: 'greater', right: 150 * 1e7 },
      ],
      options: { lang: 'en' },
      symbols: { query: { types: ['stock'] }, tickers: [] },
      columns: COLUMNS,
      sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
      range: [0, 2600],
    };

    const res = await fetch(SCAN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw Error(`Screener feed returned HTTP ${res.status}`);
    const payload = await res.json();
    const rows = (Array.isArray(payload?.data) ? payload.data : [])
      .map((r) => mapTvRow(r, cashMap))
      .filter(Boolean);

    const counts = { all: rows.length, stage2_runway: 0, cash_growth: 0, capex_runway: 0, turnaround_vcp: 0, smart_trail: 0 };
    const sectorSet = new Set();
    for (const r of rows) {
      if (r.sector) sectorSet.add(r.sector);
      for (const l of r.lenses) counts[l] = (counts[l] || 0) + 1;
    }

    return {
      available: rows.length > 0,
      source: 'TradingView India Live Cash/Capex/Growth Scanner + NSE EOD Bhavcopy/Delivery Join',
      fetchedAt: new Date().toISOString(),
      cashDate,
      pitBacktest: false,
      note: 'Built on real cash flow (CFO/PAT), capex reinvestment, balance-sheet net cash, and inferred delivery persistence — NOT manipulable ratios alone. Current/TTM data has NO 5–10Y PIT fundamental backtest; see Backtest tab for tested market/VCP/staggered-entry/exit rules.',
      counts,
      sectors: [...sectorSet].sort(),
      rows,
    };
  };

  try {
    const data = force ? await load() : await P.cached('compounders:nse-scan-v3', load, 1800000);
    return new Response(JSON.stringify(data), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ available: false, error: err?.message || 'Compounder screener unavailable.', rows: [] }), { status: 502, headers });
  }
}
