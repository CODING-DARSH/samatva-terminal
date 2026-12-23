/**
 * Deep company research endpoint (/api/v2/company-deep?symbol=SYM).
 * Pulls public, unauthenticated Screener.in HTML + schedules + named investors
 * and extended TradingView metadata. Zero fabricated data — missing feeds stay null/empty.
 */
const active = new Map();
const TV_SCANNER = 'https://scanner.tradingview.com/symbol?';

const plain = html => String(html || '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#x27;|&#39;/gi, "'")
  .replace(/\s+/g, ' ')
  .trim();

const numeric = input => {
  const s = String(input ?? '').trim().replace(/[₹,%\s]/g, '').replace(/^−/, '-');
  const m = s.match(/^([+-]?\d+(?:\.\d+)?)([KMBT]?)$/i);
  return m ? Number(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2].toUpperCase()] || 1) : null;
};

const safeHttps = url => {
  try {
    const u = new URL(String(url || '').trim());
    if (!['https:', 'http:'].includes(u.protocol)) return null;
    return u.protocol === 'http:' ? u.href : u.href;
  } catch { return null; }
};

function parseTable(html, id) {
  const sec = html.match(new RegExp('<section\\b[^>]*\\bid="' + id + '"[^>]*>([\\s\\S]*?)<\\/section>', 'i'))?.[1] || '';
  const tbl = sec.match(/<table\b[\s\S]*?<\/table>/i)?.[0] || sec;
  const head = tbl.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1] || '';
  const periods = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(m => plain(m[1])).slice(1);
  const rows = new Map();
  for (const row of tbl.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => plain(m[1]));
    if (cells.length < 2) continue;
    const key = cells[0].replace(/\s*\+$/, '').trim();
    if (!key || rows.has(key)) continue;
    rows.set(key, cells.slice(1));
  }
  const getSeries = (labels, maxCols = 8) => {
    const arr = Array.isArray(labels) ? labels : [labels];
    let cells = null;
    for (const l of arr) {
      if (rows.has(l)) { cells = rows.get(l); break; }
    }
    if (!cells) return null;
    const sliceP = periods.slice(-maxCols);
    const offset = Math.max(0, periods.length - sliceP.length);
    return sliceP.map((p, i) => ({ period: p, value: numeric(cells[offset + i]) }));
  };
  return { periods: periods.slice(-8), rows, getSeries };
}

export function parseScreenerDeep(html, symbol) {
  if (!html || typeof html !== 'string') return null;
  const companyId = html.match(/data-company-id="(\d+)"/i)?.[1] || html.match(/company_id\s*=\s*(\d+)/i)?.[1] || null;
  const profileBlock = html.match(/class="company-profile"[\s\S]{0,6000}?(?=<div class="company-ratios"|<ul[^>]*id="top-ratios")/i)?.[0]
    || html.match(/class="company-profile"[\s\S]{0,4500}/i)?.[0] || '';
  const aboutRaw = profileBlock.match(/class="[^"]*about[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1]
    || profileBlock.match(/About\s*<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  const about = plain(aboutRaw).replace(/\s*Read More\s*$/i, '').trim() || null;

  const commRaw = profileBlock.match(/class="[^"]*commentary[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1]
    || html.match(/<div[^>]*class="[^"]*commentary[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  const keyPointsText = plain(commRaw).replace(/\s*Read More\s*$/i, '').replace(/\s*\[[0-9,\s]+\]/g, '').trim() || null;

  // Company website, BSE code & NSE link
  let website = null, bseCode = null, bseUrl = null, nseUrl = null;
  for (const m of html.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = plain(m[2]);
    const href = safeHttps(m[1]);
    if (!href) continue;
    if (!website && /^website$/i.test(label)) website = href;
    if (!bseUrl && /^BSE:\s*(\d{5,6})/i.test(label)) {
      bseUrl = href;
      bseCode = label.match(/(\d{5,6})/)?.[1] || null;
    }
    if (!nseUrl && new RegExp('^NSE:\\s*' + symbol.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '$', 'i').test(label)) {
      nseUrl = href;
    }
  }

  // Full Statements
  const pnl = parseTable(html, 'profit-loss');
  const bs = parseTable(html, 'balance-sheet');
  const cf = parseTable(html, 'cash-flow');
  const rat = parseTable(html, 'ratios');
  const qtr = parseTable(html, 'quarters');

  const packTable = (tbl, defs) => {
    const cols = tbl.periods.filter(p => /^[A-Za-z]{3} 20\d\d$|^TTM$/i.test(p)).slice(-8);
    if (!cols.length) return null;
    const items = [];
    for (const [label, keys] of defs) {
      const series = tbl.getSeries(keys, tbl.periods.length);
      if (!series) continue;
      const byPeriod = new Map(series.map(x => [x.period, x.value]));
      const vals = cols.map(p => byPeriod.get(p) ?? null);
      if (vals.some(Number.isFinite)) items.push({ label, values: vals });
    }
    return items.length ? { periods: cols, rows: items } : null;
  };

  const fullPnl = packTable(pnl, [
    ['Sales / Revenue (₹ Cr)', ['Sales', 'Revenue']],
    ['Expenses (₹ Cr)', ['Expenses']],
    ['Operating Profit (₹ Cr)', ['Operating Profit', 'Financing Profit']],
    ['OPM %', ['OPM %', 'Financing Margin %']],
    ['Other Income (₹ Cr)', ['Other Income']],
    ['Interest (₹ Cr)', ['Interest']],
    ['Depreciation (₹ Cr)', ['Depreciation']],
    ['Profit before Tax (₹ Cr)', ['Profit before tax']],
    ['Tax %', ['Tax %']],
    ['Net Profit (₹ Cr)', ['Net Profit']],
    ['EPS (₹)', ['EPS in Rs']],
    ['Dividend Payout %', ['Dividend Payout %']],
  ]);

  const fullBalanceSheet = packTable(bs, [
    ['Equity Capital (₹ Cr)', ['Equity Capital']],
    ['Reserves (₹ Cr)', ['Reserves']],
    ['Borrowings (₹ Cr)', ['Borrowings', 'Borrowing']],
    ['Other Liabilities (₹ Cr)', ['Other Liabilities']],
    ['Total Liabilities (₹ Cr)', ['Total Liabilities']],
    ['Fixed Assets (₹ Cr)', ['Fixed Assets']],
    ['CWIP (₹ Cr)', ['CWIP']],
    ['Investments (₹ Cr)', ['Investments']],
    ['Other Assets (₹ Cr)', ['Other Assets']],
    ['Total Assets (₹ Cr)', ['Total Assets']],
  ]);

  const fullCashFlow = packTable(cf, [
    ['Cash from Operations (₹ Cr)', ['Cash from Operating Activity']],
    ['Cash from Investing (₹ Cr)', ['Cash from Investing Activity']],
    ['Cash from Financing (₹ Cr)', ['Cash from Financing Activity']],
    ['Net Cash Flow (₹ Cr)', ['Net Cash Flow']],
    ['Free Cash Flow (₹ Cr)', ['Free Cash Flow']],
  ]);

  const fullRatios = packTable(rat, [
    ['Debtor Days', ['Debtor Days']],
    ['Inventory Days', ['Inventory Days']],
    ['Days Payable', ['Days Payable']],
    ['Cash Conversion Cycle', ['Cash Conversion Cycle']],
    ['Working Capital Days', ['Working Capital Days']],
    ['ROCE %', ['ROCE %']],
  ]);

  // Seasonality check across all available quarters (up to 12)
  const qAll = parseTable(html, 'quarters');
  const qSalesSeries = qAll.getSeries(['Sales', 'Revenue'], 12) || [];
  const qOpmSeries = qAll.getSeries(['OPM %', 'Financing Margin %'], 12) || [];
  const seasonality = computeSeasonality(qSalesSeries, qOpmSeries);

  // Documents: Concalls, Credit Ratings, Annual Reports, Announcements
  const docSec = html.match(/<section\b[^>]*\bid="documents"[^>]*>([\s\S]*?)<\/section>/i)?.[1] || '';
  const concalls = [];
  const creditRatings = [];
  const annualReports = [];
  const announcements = [];

  for (const group of docSec.split(/<h3\b/i).slice(1)) {
    const cat = plain(group.match(/^[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '');
    if (/^Concalls$/i.test(cat)) {
      for (const li of group.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        const text = plain(li[1]);
        const period = text.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d\d\b/i)?.[0] || text.slice(0, 20);
        let transcriptUrl = null, pptUrl = null, recUrl = null;
        for (const a of li[1].matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
          const lbl = plain(a[2]);
          const href = safeHttps(a[1]);
          if (!href) continue;
          if (/transcript/i.test(lbl) && !transcriptUrl) transcriptUrl = href;
          else if (/ppt|presentation/i.test(lbl) && !pptUrl) pptUrl = href;
          else if (/rec|video|audio/i.test(lbl) && !recUrl) recUrl = href;
        }
        if (transcriptUrl || pptUrl || recUrl) {
          concalls.push({ period, transcriptUrl, pptUrl, recUrl });
          if (concalls.length >= 10) break;
        }
      }
    } else if (/^Credit ratings$/i.test(cat)) {
      for (const li of group.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        const a = li[1].match(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        const href = safeHttps(a?.[1]);
        if (!href) continue;
        creditRatings.push({ title: plain(a[2]).slice(0, 140), meta: plain(li[1]).slice(0, 160), url: href });
        if (creditRatings.length >= 6) break;
      }
    } else if (/^Annual reports$/i.test(cat)) {
      for (const li of group.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        const a = li[1].match(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        const href = safeHttps(a?.[1]);
        if (!href) continue;
        annualReports.push({ title: plain(a[2]).slice(0, 140), url: href });
        if (annualReports.length >= 6) break;
      }
    } else if (/^Announcements$/i.test(cat)) {
      for (const li of group.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        const a = li[1].match(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        const href = safeHttps(a?.[1]);
        if (!href) continue;
        announcements.push({ title: plain(a[2]).slice(0, 180), url: href });
        if (announcements.length >= 12) break;
      }
    }
  }

  return {
    companyId,
    about,
    keyPoints: keyPointsText,
    links: { website, bseCode, bseUrl, nseUrl },
    fullPnl,
    fullBalanceSheet,
    fullCashFlow,
    fullRatios,
    seasonality,
    concalls,
    creditRatings,
    annualReports,
    announcements,
  };
}

export function computeSeasonality(salesSeries, opmSeries) {
  const buckets = { Mar: [], Jun: [], Sep: [], Dec: [] };
  const opmMap = new Map((opmSeries || []).map(x => [x.period, x.value]));
  for (const x of (salesSeries || [])) {
    if (!Number.isFinite(x?.value) || x.value <= 0) continue;
    const m = String(x.period || '').match(/^(Mar|Jun|Sep|Dec)\b/i)?.[1];
    if (!m) continue;
    const key = m[0].toUpperCase() + m.slice(1).toLowerCase();
    const opm = opmMap.get(x.period);
    buckets[key].push({ sales: x.value, opm: Number.isFinite(opm) ? opm : null });
  }
  const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  const quarters = ['Jun', 'Sep', 'Dec', 'Mar'].map(q => {
    const items = buckets[q];
    const sales = avg(items.map(i => i.sales));
    const opm = avg(items.map(i => i.opm).filter(Number.isFinite));
    return { quarter: q, count: items.length, avgSales: sales, avgOpm: opm };
  }).filter(x => x.count > 0);
  if (quarters.length < 3) return null;
  const salesVals = quarters.map(q => q.avgSales);
  const maxS = Math.max(...salesVals), minS = Math.min(...salesVals);
  const spreadPct = minS > 0 ? ((maxS - minS) / minS) * 100 : null;
  const peak = quarters.reduce((a, b) => b.avgSales > a.avgSales ? b : a);
  const trough = quarters.reduce((a, b) => b.avgSales < a.avgSales ? b : a);
  return {
    quarters,
    spreadPct,
    peakQuarter: peak.quarter,
    troughQuarter: trough.quarter,
    isSeasonal: spreadPct != null && spreadPct >= 15,
  };
}

export function parseSchedule(json, maxPeriods = 8) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const keys = Object.keys(json).filter(k => k !== 'tooltips' && json[k] && typeof json[k] === 'object');
  if (!keys.length) return null;
  const periodSet = new Set();
  for (const k of keys) {
    for (const p of Object.keys(json[k])) {
      if (p !== 'tooltips' && /^(?:[A-Za-z]{3} 20\d\d|TTM)$/i.test(p)) periodSet.add(p);
    }
  }
  const monthIdx = m => ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(String(m).toLowerCase());
  const periods = [...periodSet].sort((a, b) => {
    if (a === 'TTM') return 1;
    if (b === 'TTM') return -1;
    const [ma, ya] = a.split(' '), [mb, yb] = b.split(' ');
    return (Number(ya) - Number(yb)) || (monthIdx(ma) - monthIdx(mb));
  }).slice(-maxPeriods);
  if (!periods.length) return null;
  const rows = [];
  for (const k of keys) {
    const obj = json[k];
    const tips = obj.tooltips && typeof obj.tooltips === 'object' ? obj.tooltips : {};
    const values = periods.map(p => ({
      raw: obj[p] ?? null,
      num: numeric(obj[p]),
      inr: tips[p] || null,
    }));
    if (values.some(v => v.raw != null && String(v.raw).trim() !== '')) {
      rows.push({ label: k, values });
    }
  }
  return rows.length ? { periods, rows } : null;
}

export function parseInvestorHolders(json, maxHolders = 18) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return [];
  const monthIdx = m => ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(String(m).toLowerCase());
  const sortP = list => [...list].sort((a, b) => {
    const [ma, ya] = a.split(' '), [mb, yb] = b.split(' ');
    return (Number(ya) - Number(yb)) || (monthIdx(ma) - monthIdx(mb));
  });
  const out = [];
  for (const [name, data] of Object.entries(json)) {
    if (!data || typeof data !== 'object') continue;
    const ps = sortP(Object.keys(data).filter(p => /^[A-Za-z]{3} 20\d\d$/.test(p)));
    if (!ps.length) continue;
    const latestP = ps.at(-1);
    const prevP = ps.length >= 2 ? ps.at(-2) : null;
    const yoyP = ps.length >= 5 ? ps.at(-5) : (ps.length >= 4 ? ps[0] : null);
    const latestPct = numeric(data[latestP]);
    if (!Number.isFinite(latestPct)) continue;
    const prevPct = prevP ? numeric(data[prevP]) : null;
    const yoyPct = yoyP && yoyP !== latestP ? numeric(data[yoyP]) : null;
    out.push({
      name: plain(name),
      latestPeriod: latestP,
      latestPct,
      prevPeriod: prevP,
      prevPct,
      qoqDelta: Number.isFinite(prevPct) ? latestPct - prevPct : null,
      yoyPeriod: yoyP !== latestP ? yoyP : null,
      yoyPct,
      yoyDelta: Number.isFinite(yoyPct) ? latestPct - yoyPct : null,
    });
  }
  return out.sort((a, b) => b.latestPct - a.latestPct).slice(0, maxHolders);
}

async function fetchJsonSafe(url, timeoutMs = 6500) {
  try {
    const r = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(timeoutMs),
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 1800, '400-599': 0 } },
    });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

async function fetchScreenerHtml(symbol) {
  for (const [scope, url] of [
    ['Consolidated', `https://www.screener.in/company/${encodeURIComponent(symbol)}/consolidated/`],
    ['Standalone', `https://www.screener.in/company/${encodeURIComponent(symbol)}/`],
  ]) {
    try {
      const r = await fetch(url, {
        headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
        cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 1800, '400-599': 0 } },
      });
      if (!r.ok) continue;
      const html = await r.text();
      if (html.length > 2000 && /id="profit-loss"/i.test(html)) {
        return { html, scope, url };
      }
    } catch {}
  }
  return null;
}

async function loadDeep(symbol) {
  const tvFields = [
    'name', 'exchange', 'description', 'type', 'country', 'sector', 'industry',
    'isin', 'ipo_offer_date', 'fundamental_currency_code', 'currency',
    'gross_profit_ttm', 'total_revenue_ttm', 'ebitda_ttm', 'net_income_ttm',
    'goodwill_fq', 'total_assets_fq', 'total_liabilities_fq',
  ];
  const feedSym = symbol.replaceAll('-', '_');
  const [scrPage, tvRaw, fxRaw] = await Promise.all([
    fetchScreenerHtml(symbol),
    fetchJsonSafe(TV_SCANNER + new URLSearchParams({ symbol: 'NSE:' + feedSym, fields: tvFields.join(',') }), 6000),
    fetchJsonSafe(TV_SCANNER + new URLSearchParams({ symbol: 'FX_IDC:USDINR', fields: 'name,currency,close' }), 5000),
  ]);

  const tv = tvRaw?.name === feedSym && tvRaw?.exchange === 'NSE' ? tvRaw : {};
  const fxRate = tv.fundamental_currency_code === 'INR' ? 1
    : tv.fundamental_currency_code === 'USD' && fxRaw?.name === 'USDINR' && fxRaw?.close > 0 ? fxRaw.close : null;
  const toCr = k => Number.isFinite(tv[k]) && fxRate ? (tv[k] * fxRate) / 1e7 : null;
  const listingDate = Number.isFinite(tv.ipo_offer_date) && tv.ipo_offer_date > 0
    ? new Date(tv.ipo_offer_date * 1000).toISOString().slice(0, 10)
    : null;

  const meta = {
    isin: tv.isin || null,
    listingDate,
    country: tv.country || null,
    sector: tv.sector || null,
    industry: tv.industry || null,
    currency: tv.fundamental_currency_code || null,
    fxRate,
    grossProfitTtmCr: toCr('gross_profit_ttm'),
    revenueTtmCr: toCr('total_revenue_ttm'),
    ebitdaTtmCr: toCr('ebitda_ttm'),
    netIncomeTtmCr: toCr('net_income_ttm'),
    goodwillCr: toCr('goodwill_fq'),
    totalAssetsCr: toCr('total_assets_fq'),
    totalLiabilitiesCr: toCr('total_liabilities_fq'),
  };

  const parsed = scrPage ? parseScreenerDeep(scrPage.html, symbol) : null;
  let schedules = {};
  let investors = { promoters: [], foreign_institutions: [], domestic_institutions: [], government: [], public: [] };

  if (parsed?.companyId) {
    const cid = parsed.companyId;
    const consFlag = scrPage.scope === 'Consolidated' ? '&consolidated=' : '';
    const schedDefs = [
      ['expenses', 'Expenses', 'profit-loss'],
      ['otherIncome', 'Other Income', 'profit-loss'],
      ['borrowings', 'Borrowings', 'balance-sheet'],
      ['fixedAssets', 'Fixed Assets', 'balance-sheet'],
      ['cfoBridge', 'Cash from Operating Activity', 'cash-flow'],
      ['cfiBridge', 'Cash from Investing Activity', 'cash-flow'],
    ];
    const invCats = ['promoters', 'foreign_institutions', 'domestic_institutions', 'government', 'public'];
    const [schedRes, invRes] = await Promise.all([
      Promise.allSettled(schedDefs.map(([, parent, sec]) =>
        fetchJsonSafe(`https://www.screener.in/api/company/${cid}/schedules/?parent=${encodeURIComponent(parent)}&section=${sec}${consFlag}`, 6500)
      )),
      Promise.allSettled(invCats.map(cat =>
        fetchJsonSafe(`https://www.screener.in/api/3/${cid}/investors/${cat}/quarterly/`, 6500)
      )),
    ]);
    schedDefs.forEach(([key], i) => {
      const r = schedRes[i];
      if (r.status === 'fulfilled' && r.value) {
        const s = parseSchedule(r.value, key === 'expenses' ? 8 : 7);
        if (s) schedules[key] = s;
      }
    });
    invCats.forEach((cat, i) => {
      const r = invRes[i];
      if (r.status === 'fulfilled' && r.value) {
        investors[cat] = parseInvestorHolders(r.value, cat === 'promoters' ? 24 : 15);
      }
    });
  }

  return {
    symbol,
    scope: scrPage?.scope || null,
    sourceUrl: scrPage?.url || null,
    meta,
    profile: parsed,
    schedules,
    investors,
    fetchedAt: new Date().toISOString(),
    available: Boolean(parsed || meta.isin),
  };
}

export async function companyDeep(request) {
  const url = new URL(request.url);
  const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
  if (request.method !== 'GET') return Response.json({ error: 'Use GET.' }, { status: 405, headers: { Allow: 'GET' } });
  if (!/^[A-Z0-9][A-Z0-9&.-]{0,28}$/.test(symbol)) return Response.json({ error: 'Enter an NSE equity symbol.' }, { status: 400 });
  const cacheKey = new Request(url.origin + '/api/v2/company-deep?v=1&symbol=' + encodeURIComponent(symbol));
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(cacheKey);
  if (cached) return cached;
  let task = active.get(symbol);
  if (!task) {
    task = loadDeep(symbol).finally(() => active.delete(symbol));
    active.set(symbol, task);
  }
  const data = await task;
  const res = Response.json(data, {
    headers: {
      'Cache-Control': 'public, max-age=' + (data.available ? 1800 : 60),
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (cache) await cache.put(cacheKey, res.clone()).catch(() => {});
  return res;
}
