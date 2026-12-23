import {installEvidence} from './evidence-view.js';
import {estimate,cashSummary} from './fair-value-panel.js';
import * as D from '/data.js';
import * as U from '/ui.js';

const definitions = {
  sales: ['Revenue', 'annualCr', 'Reported annual revenue in ₹ crore.'],
  operatingProfit: ['Operating Profit', 'annualCr', 'Reported annual operating profit (EBITDA/EBIT per Screener methodology) in ₹ crore.'],
  profit: ['Net Profit', 'annualCr', 'Reported annual net profit in ₹ crore.'],
  eps: ['EPS', 'inr', 'Reported diluted annual earnings per share in ₹.'],
  cfo: ['Operating Cash Flow', 'annualCr', 'Cash generated from operating activities in ₹ crore.'],
  fcf: ['Free Cash Flow', 'annualCr', 'Operating cash flow less capital expenditure in ₹ crore.'],
  roce: ['ROCE', '%', 'Return on capital employed in %.'],
  de: ['Debt / Equity', '×', 'Total borrowings divided by shareholder equity.'],
  marketCap: ['Market Cap', 'cr', 'Market value of all outstanding shares.'],
  pe: ['P/E (TTM)', '×', 'Share price relative to trailing 12-month diluted earnings per share.'],
  pb: ['Price / Book', '×', 'Share price relative to latest book value per share.'],
  ps: ['Price / Sales', '×', 'Market capitalisation relative to trailing 12-month revenue.'],
  peg: ['PEG Ratio', '×', 'Trailing P/E divided by trailing YoY EPS growth (%).'],
  dividend: ['Dividend Yield', '%', 'Annual dividend relative to share price.'],
  ev: ['Enterprise Value', 'cr', 'Market cap plus total debt minus cash and short-term investments.'],
  evEbitda: ['EV / EBITDA', '×', 'Enterprise value relative to trailing EBITDA.'],
  evSales: ['EV / Sales', '×', 'Enterprise value relative to trailing revenue.'],
  bookValue: ['Book Value / Share', 'inr', 'Net book equity per share reported in Screener.'],
  faceValue: ['Face Value', 'inr', 'Nominal par value per share.'],
  roe: ['ROE', '%', 'Trailing return on shareholder equity.'],
  roa: ['ROA', '%', 'Trailing return on total assets.'],
  roic: ['ROIC', '%', 'Return on invested capital.'],
  grossMargin: ['Gross Margin', '%', 'Trailing gross profit as % of revenue.'],
  operatingMargin: ['Operating Margin', '%', 'Trailing operating profit as % of revenue.'],
  ebitdaMargin: ['EBITDA Margin', '%', 'Trailing EBITDA as % of revenue.'],
  netMargin: ['Net Profit Margin', '%', 'Trailing net income as % of revenue.'],
  revenueGrowth: ['Revenue Growth (YoY)', '%', 'Year-over-year trailing 12-month revenue change.'],
  epsGrowth: ['EPS Growth (YoY)', '%', 'Year-over-year trailing 12-month diluted EPS change.'],
  currentRatio: ['Current Ratio', '×', 'Current assets divided by current liabilities.'],
  quickRatio: ['Quick Ratio', '×', 'Liquid current assets less inventory divided by current liabilities.'],
  netDebt: ['Net Debt / EBITDA', '×', 'Latest net debt divided by trailing EBITDA.'],
  totalDebtCr: ['Total Debt', 'annualCr', 'Total reported short and long-term borrowings in ₹ crore.'],
  totalCashCr: ['Cash & Equivalents', 'annualCr', 'Cash and short-term investments in ₹ crore.'],
  fcfy: ['Free Cash Flow Yield', '%', 'Trailing or latest annual free cash flow relative to market capitalisation.'],
  fcfCr: ['Free Cash Flow (TTM/Latest)', 'annualCr', 'Latest reported free cash flow in ₹ crore.'],
  ccc: ['Cash Conversion Cycle', 'days', 'Debtor days plus inventory days minus payable days.'],
  debtorDays: ['Debtor Days', 'days', 'Average collection period for trade receivables.'],
  inventoryDays: ['Inventory Days', 'days', 'Average days inventory is held before sale.'],
  payableDays: ['Days Payable', 'days', 'Average days taken to pay suppliers.'],
  wcDays: ['Working Capital Days', 'days', 'Net working capital cycle days.'],
  float: ['Free Float', '%', 'Public float shares relative to total shares outstanding.'],
  promoters: ['Promoter Holding', '%', 'Latest promoter group shareholding percentage.'],
  fii: ['FII Holding', '%', 'Foreign Institutional Investors holding percentage.'],
  dii: ['DII Holding', '%', 'Domestic Institutional Investors holding percentage.'],
  beta: ['Beta (1Y)', '×', '1-year sensitivity to NSE benchmark returns.'],
  bookSales: ['Book / Sales', '×', 'Total book equity divided by trailing revenue.'],
  nim: ['Net Interest Margin', '%', 'Net interest income relative to average earning assets.'],
  credit: ['Credit Cost', '%', 'Credit provisions relative to average advances.'],
  coverage: ['Provision Coverage', '%', 'Provision coverage ratio on gross NPAs.'],
  gnpa: ['Gross NPA', '%', 'Gross non-performing assets as % of gross advances.'],
  nnpa: ['Net NPA', '%', 'Net non-performing assets as % of net advances.'],
  casa: ['CASA Ratio', '%', 'Current and savings account deposits as % of total deposits.'],
  crar: ['CRAR / CAR', '%', 'Capital to risk-weighted assets ratio.'],
  costToIncome: ['Cost-to-Income', '%', 'Operating expenses relative to net operating income.'],
  slippage: ['Slippage Ratio', '%', 'Fresh NPA additions relative to opening advances.'],
  loanGrowth: ['Loan Growth', '%', 'Year-over-year advances growth.'],
  depositGrowth: ['Deposit Growth', '%', 'Year-over-year deposits growth.'],
};

function format(v, key) {
  if (!Number.isFinite(v)) return '—';
  const unit = definitions[key]?.[1] || '';
  if (unit === 'cr') return '₹' + U.num(v / 1e7, 0) + ' Cr';
  if (unit === 'annualCr') return '₹' + U.num(v, 0) + ' Cr';
  if (unit === 'inr') return '₹' + U.num(v, 2);
  if (unit === 'days') return U.num(v, 0) + ' days';
  return U.num(v, 2) + unit;
}

function metricCard(title, keys, values, periodTag = '') {
  if(!keys.some(k=>Number.isFinite(values[k])))return U.card(title,U.empty('No reported values.'));
  return '<section class="fund-group"><div class="fund-group-head"><h2>' + U.esc(title) + '</h2>' +
    (periodTag ? '<small class="muted">' + U.esc(periodTag) + '</small>' : '') +
    '</div><dl>' + keys.filter(k=>Number.isFinite(values[k])).map(k =>
      '<div><dt title="' + U.esc(definitions[k][2]) + '">' + definitions[k][0] + '</dt>' +
      '<dd class="' + (Number.isFinite(values[k]) ? '' : 'muted') + '">' + format(values[k], k) + '</dd></div>'
    ).join('') + '</dl></section>';
}

function rangeBar52w(px) {
  if (!px || !Number.isFinite(px.close) || !Number.isFinite(px.low52w) || !Number.isFinite(px.high52w) || px.high52w <= px.low52w) return '';
  const pos = Math.max(0, Math.min(100, ((px.close - px.low52w) / (px.high52w - px.low52w)) * 100));
  const offHigh = ((px.close / px.high52w - 1) * 100);
  return '<div class="fund-52w">' +
    '<div class="fund-52w-head"><span>52W Range</span><span>' + U.num(offHigh, 1) + '% from 52W High</span></div>' +
    '<div class="fund-52w-track"><b>₹' + U.num(px.low52w, 1) + '</b><i><u style="left:' + pos.toFixed(1) + '%"></u></i><b>₹' + U.num(px.high52w, 1) + '</b></div>' +
    '</div>';
}

function trend(host, data, key) {
  const rows = data.history;
  const series = rows.map((r, i) => ({i, v: r[key]})).filter(p => Number.isFinite(p.v));
  if (series.length < 2) {
    host.innerHTML = U.empty('Fewer than two annual observations available for ' + definitions[key][0] + '.');
    return;
  }
  const low = Math.min(0, ...series.map(p => p.v)), high = Math.max(...series.map(p => p.v));
  const span = (high - low) || Math.max(1, Math.abs(high) * 0.1);
  const min = low - (low < 0 ? span * 0.08 : 0), max = high + span * 0.12;
  const x = i => 74 + 342 * i / Math.max(1, rows.length - 1), y = v => 112 - 94 * (v - min) / (max - min);
  const bw = Math.min(28, Math.max(12, 210 / Math.max(1, rows.length)));
  const zeroY = y(0);
  const bars = series.map(p => {
    const yy = y(p.v), top = Math.min(yy, zeroY), h = Math.max(2, Math.abs(zeroY - yy));
    return '<rect x="' + (x(p.i) - bw / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" class="fund-bar"><title>' + U.esc(rows[p.i].year) + ' · ' + format(p.v, key) + '</title></rect>';
  }).join('');
  const points = new Map(series.map(p => [p.i, p.v]));
  let path = '', previous = false;
  rows.forEach((r, i) => { if (!points.has(i)) { previous = false; return; } path += (previous ? ' L' : ' M') + x(i) + ' ' + y(r[key]); previous = true; });
  const unitLabel = definitions[key][1] === 'annualCr' ? ' · ₹ crore' : definitions[key][1] === 'inr' ? ' · ₹ / share' : ' · ' + definitions[key][1];
  host.innerHTML = '<figure class="fund-trend"><figcaption>' + U.esc(definitions[key][0] + unitLabel) + '</figcaption>' +
    '<svg viewBox="0 0 446 144" role="img" aria-label="' + definitions[key][0] + ' by fiscal year">' +
    [0, 1, 2].map(i => {
      const v = min + (max - min) * i / 2;
      return '<line x1="68" x2="424" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="62" y="' + (y(v) + 4) + '" text-anchor="end">' + (definitions[key][1] === 'annualCr' ? U.num(v, 0) : format(v, key)) + '</text>';
    }).join('') + bars + '<path d="' + path + '"/>' +
    series.map(p => '<circle cx="' + x(p.i) + '" cy="' + y(p.v) + '" r="3.5"><title>' + U.esc(rows[p.i].year) + ' · ' + format(p.v, key) + '</title></circle>').join('') +
    rows.map((r, i) => '<text x="' + x(i) + '" y="136" text-anchor="middle">' + U.esc(r.year.slice(-4)) + '</text>').join('') +
    '</svg></figure>';
}
function dirArrow(curr, prev, label = '') {
  if (!Number.isFinite(curr) || !Number.isFinite(prev)) return '';
  const diff = curr - prev;
  if (Math.abs(diff) < 1e-6) return '<span class="t-arr flat" title="Unchanged vs prior period">–</span>';
  const sign = diff > 0 ? '+' : '';
  const tip = (label ? label + ': ' : '') + 'vs prior ' + prev.toFixed(2) + ' → ' + curr.toFixed(2) + ' (' + sign + diff.toFixed(2) + ')';
  return diff > 0
    ? '<span class="t-arr up" aria-label="up" title="' + U.esc(tip) + '">▲</span>'
    : '<span class="t-arr down" aria-label="down" title="' + U.esc(tip) + '">▼</span>';
}
function annualReport(d){
 const rows=[...(d.history||[])].reverse();
 if(!rows.length)return U.empty('No annual statements returned.');
 const columns=[['Sales','sales'],['Op. profit','operatingProfit'],['OPM %','opm'],['Net profit','profit'],['EPS ₹','eps'],['Operating cash','cfo'],['Free cash','fcf'],['Debt','debt'],['Equity','equity'],['D/E','de'],['ROCE %','roce']].filter(([,k])=>rows.some(r=>Number.isFinite(r[k])));
 return U.card('Annual statements · ₹ crore except per-share figures and ratios (▲ up / ▼ down vs prior year)',
 U.table(['Year end',...columns.map(([title])=>title)],rows.map((r,i)=>{
  const prev=rows[i+1];
  return [r.year,...columns.map(([lbl,k])=>Number.isFinite(r[k])?U.raw(U.num(r[k],['eps','de','roce','opm'].includes(k)?2:0)+dirArrow(r[k],prev?.[k],lbl)):'—')];
 })));
}

function shareholdingPanel(d, vals) {
  const shp = d.shareholding || [];
  const latest = shp.at(-1);
  const slices = latest ? [
    ['Promoters', latest.promoters, '#1D4ED8'],
    ['FIIs', latest.fii, '#0EA5E9'],
    ['DIIs', latest.dii, '#15803D'],
    ['Govt', latest.government, '#D97706'],
    ['Public', latest.public, '#94A3B8'],
  ].filter(([, v]) => Number.isFinite(v) && v > 0) : [];
  return '<div class="fund-subgrid">' +
    U.card('Institutional & Promoter Ownership',
      (slices.length
        ? '<div class="fund-shp-bar" role="img" aria-label="Shareholding pattern">' +
            slices.map(([lbl, v, col]) => '<i style="width:' + v + '%;background:' + col + '" title="' + lbl + ': ' + U.num(v, 2) + '%"></i>').join('') +
          '</div>' +
          '<div class="fund-shp-legend">' +
            slices.map(([lbl, v, col]) => '<span><b style="background:' + col + '"></b>' + lbl + ' <strong>' + U.num(v, 2) + '%</strong></span>').join('') +
          '</div>'
        : '') +
      (shp.length
        ? (() => {
            const rev = [...shp].reverse();
            return U.table(['Quarter', 'Promoters %', 'FII %', 'DII %', 'Govt %', 'Public %', 'Shareholders'],
              rev.map((s, i) => {
                const prev = rev[i + 1];
                return [
                  s.period,
                  format(s.promoters, 'promoters') + dirArrow(s.promoters, prev?.promoters, 'Promoters pp'),
                  format(s.fii, 'fii') + dirArrow(s.fii, prev?.fii, 'FII pp'),
                  format(s.dii, 'dii') + dirArrow(s.dii, prev?.dii, 'DII pp'),
                  format(s.government, 'promoters') + dirArrow(s.government, prev?.government, 'Govt pp'),
                  format(s.public, 'promoters') + dirArrow(s.public, prev?.public, 'Public pp'),
                  Number.isFinite(s.shareholders) ? U.num(s.shareholders, 0) + dirArrow(s.shareholders, prev?.shareholders, 'Shareholders') : '—',
                ];
              }));
          })()
        : U.empty('Shareholding pattern unavailable from filings.'))) +
    metricCard('Working Capital & Balance Cycle', ['debtorDays', 'inventoryDays', 'payableDays', 'ccc', 'wcDays', 'float', 'beta'], vals, d.cccPeriod || '') +
    '</div>';
}

export async function companyWorkspace(ctx) {
  const requested = (ctx.params.get('symbol') || '').toUpperCase();
  const symbol = requested || D.workspace?.watchlist?.[0] || 'RELIANCE';
  ctx.root.innerHTML = U.head('Company research', 'Financial statements, ratios and shareholding.') +
    '<form class="fund-find"><label>NSE equity <input name="symbol" maxlength="29" required autocomplete="off" value="' + U.esc(symbol) + '"></label><button class="primary">View company</button></form><nav class="report-tabs company-research-links" aria-label="More company research"><a href="#business?view=overview&amp;symbol='+encodeURIComponent(symbol)+'">Filings</a><a href="#business?view=peers&amp;symbol='+encodeURIComponent(symbol)+'">Peers</a><a href="#exchange-of-hands?symbol='+encodeURIComponent(symbol)+'">Ownership changes</a></nav><div class="fund-content" aria-live="polite">' + U.loading('Loading company statements…') + '</div>';
  const form = ctx.root.querySelector('.fund-find'), out = ctx.root.querySelector('.fund-content');
  form.onsubmit = e => {
    e.preventDefault();
    const name = form.elements.symbol.value.trim().toUpperCase();
    if (name === symbol) load();
    else location.hash = 'fundamentals?' + new URLSearchParams({symbol: name});
  };
  let sequence = 0;

  async function load() {
    const id = ++sequence;
    form.querySelector('button').disabled = true;
    try {
      const d = await D.api('company-profile?' + new URLSearchParams({symbol}));
      if (!ctx.valid() || id !== sequence) return;
      if(d.symbol!==symbol)throw Error('Company mismatch. Check the NSE symbol.');
      const vals = {...d.metrics, ...d.bankMetrics};
      const cap = d.cap ? d.cap.type : 'Unclassified', annual = d.history?.length > 0;
      const px = d.priceContext || {};
      const metricChoices = ['sales', 'operatingProfit', 'profit', 'eps', 'cfo', 'fcf', 'roce', 'de'].filter(k=>d.history?.some(r=>Number.isFinite(r[k])));

      out.innerHTML =
        '<header class="fund-identity">' +
          '<div class="fund-identity-left">' +
            '<small>' + U.esc(symbol) + ' · NSE' + (px.sector ? ' · ' + U.esc(px.sector) : '') + '</small>' +
            '<h2>' + U.esc(d.name || symbol) + '</h2>' +
            '<div class="fund-identity-meta">' +
              '<span class="pill">' + U.esc(cap) + '</span>' +
              (d.cap ? '<span class="pill">AMFI #' + U.esc(d.cap.rank) + '</span>' : '') +
              (px.industry ? '<span class="pill">' + U.esc(px.industry) + '</span>' : '') +
              (vals.beta != null ? '<span class="pill">Beta ' + U.num(vals.beta, 2) + '×</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="fund-identity-right">' +
            (Number.isFinite(px.close) ? '<div class="fund-px-stat"><small>Reported close</small><strong>₹' + U.num(px.close, 2) + '</strong></div>' : '') +
            '<div class="fund-mcap-stat"><small>Market Cap</small><strong>' + format(vals.marketCap, 'marketCap') + '</strong></div>' +
            rangeBar52w(px) +
            '<div class="actions"><a class="button" href="#technicals?' + new URLSearchParams({symbol}) + '">Chart ↗</a></div>' +
          '</div>' +
        '</header>' +
        (!d.available ? U.note('The providers returned no financial observations for this security. Check the NSE symbol or retry.', true) : '') +
        '<div class="fund-4kpi">' +
          (d.bank
            ? '<div class="kpi"><small>Bank Valuation</small><strong>P/B ' + format(vals.pb, 'pb') + '</strong><span>P/E ' + format(vals.pe, 'pe') + ' · Div ' + format(vals.dividend, 'dividend') + '</span></div>' +
              '<div class="kpi"><small>Banking Returns</small><strong>ROE ' + format(vals.roe, 'roe') + '</strong><span>ROA ' + format(vals.roa, 'roa') + ' · NIM ' + format(vals.nim, 'nim') + '</span></div>' +
              '<div class="kpi"><small>Asset Quality (Reported)</small><strong>' + (Number.isFinite(vals.gnpa) ? 'GNPA ' + format(vals.gnpa, 'gnpa') : 'PCR ' + format(vals.coverage, 'coverage')) + '</strong><span>' + (Number.isFinite(vals.nnpa) ? 'NNPA ' + format(vals.nnpa, 'nnpa') : 'Credit cost ' + format(vals.credit, 'credit')) + (Number.isFinite(vals.gnpa) ? ' · PCR ' + format(vals.coverage, 'coverage') : ' · GNPA/NNPA n/a') + '</span></div>' +
              '<div class="kpi"><small>Capital &amp; Ownership</small><strong>' + (Number.isFinite(vals.crar) ? 'CRAR ' + format(vals.crar, 'crar') : 'Prom ' + format(vals.promoters, 'promoters')) + '</strong><span>' + (Number.isFinite(vals.casa) ? 'CASA ' + format(vals.casa, 'casa') + ' · ' : '') + 'FII ' + format(vals.fii, 'fii') + ' · DII ' + format(vals.dii, 'dii') + (Number.isFinite(vals.casa) || Number.isFinite(vals.crar) ? '' : ' · CASA/CRAR n/a') + '</span></div>'
            : '<div class="kpi"><small>Valuation Core</small><strong>P/E ' + format(vals.pe, 'pe') + '</strong><span>P/B ' + format(vals.pb, 'pb') + ' · EV/EBITDA ' + format(vals.evEbitda, 'evEbitda') + '</span></div>' +
              '<div class="kpi"><small>Capital Efficiency</small><strong>ROCE ' + format(vals.roce, 'roce') + '</strong><span>ROE ' + format(vals.roe, 'roe') + ' · ROIC ' + format(vals.roic, 'roic') + '</span></div>' +
              '<div class="kpi"><small>Growth &amp; Margins</small><strong class="' + (vals.revenueGrowth > 0 ? 'positive' : vals.revenueGrowth < 0 ? 'negative' : '') + '">Rev ' + (vals.revenueGrowth != null ? (vals.revenueGrowth >= 0 ? '+' : '') + U.num(vals.revenueGrowth, 1) + '%' : '—') + '</strong><span>OPM ' + format(vals.operatingMargin, 'operatingMargin') + ' · Net ' + format(vals.netMargin, 'netMargin') + '</span></div>' +
              '<div class="kpi"><small>Ownership &amp; Leverage</small><strong>D/E ' + format(vals.de, 'de') + '</strong><span>Prom ' + format(vals.promoters, 'promoters') + ' · FII ' + format(vals.fii, 'fii') + ' · DII ' + format(vals.dii, 'dii') + '</span></div>') +
        '</div>' +
        '<nav class="report-tabs" role="group" aria-label="Fundamentals sections">' +
          '<button type="button" data-fund-tab="evidence" aria-pressed="false">Evidence lab</button>'+
          '<button type="button" data-fund-tab="overview" aria-pressed="true">Annual &amp; ratios</button>' +
          '<button type="button" data-fund-tab="quarters" aria-pressed="false">Quarterly Results (' + (d.quarters?.length || 0) + ')</button>' +
          '<button type="button" data-fund-tab="ownership" aria-pressed="false">Shareholding &amp; Working Capital</button>' +
        '</nav>' +
        '<section data-fund-panel="evidence" hidden></section>'+
        '<section data-fund-panel="overview">' +
          '<div class="fund-inst-grid">' +
            '<div class="fund-trend-card"><header><h2>Annual trend (' + U.esc(d.scope) + ')</h2><select aria-label="Historical metric">' + metricChoices.map(k => '<option value="' + k + '">' + definitions[k][0] + '</option>').join('') + '</select></header><div data-trend></div></div>' +
            cashSummary(d) +
          '</div>'+annualReport(d)+
          '<div class="fund-metrics-col">' +
              metricCard(d.bank ? 'Bank Valuation' : 'Valuation & Multiples', d.bank ? ['pb', 'pe', 'dividend', 'bookValue', 'faceValue'] : ['pe', 'pb', 'ps', 'peg', 'ev', 'evEbitda', 'evSales', 'dividend', 'bookValue', 'faceValue'], vals) +
              metricCard(d.bank ? 'Bank Profitability & Asset Quality' : 'Profitability & Growth', d.bank ? ['nim', 'roa', 'roe', 'credit', 'coverage', 'gnpa', 'nnpa', 'casa', 'crar', 'costToIncome', 'slippage', 'loanGrowth', 'depositGrowth', 'netMargin', 'revenueGrowth', 'epsGrowth'] : ['roce', 'roe', 'roa', 'roic', 'grossMargin', 'operatingMargin', 'ebitdaMargin', 'netMargin', 'revenueGrowth', 'epsGrowth'], vals) +
              (d.bank
                ? (() => {
                    const missingBank = ['gnpa', 'nnpa', 'casa', 'crar', 'costToIncome', 'slippage', 'loanGrowth', 'depositGrowth'].filter(k => !Number.isFinite(vals[k]));
                    return missingBank.length
                      ? U.card('Bank Disclosures Not Supplied by Feed', U.note(missingBank.map(k => definitions[k][0]).join(', ') + ' are not available from the current free summary feed. Verify directly in quarterly bank filings (Filings & peers ↗).'))
                      : '';
                  })()
                : metricCard('Balance Sheet & Cash Flow', ['de', 'netDebt', 'totalDebtCr', 'totalCashCr', 'currentRatio', 'quickRatio', 'fcfy', 'fcfCr'], vals)) +
          '</div>' +
        '</section>' +
        '<section data-fund-panel="quarters" hidden>' +
          U.card('Quarterly results · ' + U.esc(d.scope) + ' · ₹ crore except EPS (▲ up / ▼ down vs prior quarter)',
            d.quarters?.length
              ? (() => {
                  const revQ = [...d.quarters].reverse();
                  return U.table(['Quarter', 'Sales', 'YoY Sales Growth', 'Operating Profit', 'OPM %', 'Net Profit', 'EPS'],
                    revQ.map((q, i) => {
                      const pq = revQ[i + 1];
                      return [
                        q.period,
                        format(q.sales, 'sales') + dirArrow(q.sales, pq?.sales, 'Sales'),
                        Number.isFinite(q.salesGrowth) ? U.pctTone(q.salesGrowth) + dirArrow(q.salesGrowth, pq?.salesGrowth, 'YoY Sales %') : '—',
                        format(q.operatingProfit, 'operatingProfit') + dirArrow(q.operatingProfit, pq?.operatingProfit, 'Op. Profit'),
                        Number.isFinite(q.opm) ? U.num(q.opm, 1) + '%' + dirArrow(q.opm, pq?.opm, 'OPM %') : '—',
                        format(q.profit, 'profit') + dirArrow(q.profit, pq?.profit, 'Net Profit'),
                        format(q.eps, 'eps') + dirArrow(q.eps, pq?.eps, 'EPS'),
                      ];
                    }));
                })()
              : U.empty('Quarterly filings unavailable for this listing.')) +
        '</section>' +
        '<section data-fund-panel="ownership" hidden>' + shareholdingPanel(d, vals) + '</section>' +
        '<p class="fund-timing">Market feed ' + U.esc(d.quoteDate ? U.time(d.quoteDate) : 'date unavailable') + (d.cccPeriod ? ' · Cash cycle ' + U.esc(d.cccPeriod) : '') + (!d.bank && d.fcfPeriod ? ' · FCF yield uses ' + U.esc(d.fcfPeriod) + ' cash flow' : '') + (d.cap ? ' · AMFI rank ' + d.cap.rank + ' at ' + U.esc(d.cap.asOf) : '') + '</p>' +
        (d.bank ? '<p class="fund-timing">' + U.esc(d.basis || 'The provider has no dated bank-specific observations for this listing.') + '</p>' : '') +
        '<details class="fund-method"><summary>Sources and metric definitions</summary><p>' + U.link('TradingView statistics', d.sources.stats).html + ' · ' + U.link('Screener financial statements', d.sources.history).html + ' · ' + U.link('AMFI classification', d.sources.cap).html + (d.bank ? ' · ' + U.link('Bank filings and calculation basis', d.sources.bank).html : '') + '</p><p>' + U.esc(d.moneyBasis) + '.' + (d.fxCurrency === 'USD' && Number.isFinite(d.fxRate) ? ' USD values converted at ₹' + U.num(d.fxRate, 4) + ' per USD.' : '') + '</p><dl>' + Object.entries(definitions).filter(([k]) => !['nim', 'credit', 'coverage'].includes(k) || d.bank).map(([, [name, , description]]) => '<dt>' + name + '</dt><dd>' + description + '</dd>').join('') + '</dl></details>';

      if(!d.available){
        const banner=out.querySelector('.fund-identity')
        out.replaceChildren(banner)
        out.insertAdjacentHTML('beforeend',U.card('Financial data unavailable','<div class="pad"><p>No verified statements or ratios were returned for '+U.esc(symbol)+'. Check the symbol or open the filing archive.</p><div class="actions"><button data-retry>Retry</button><a href="#business?symbol='+encodeURIComponent(symbol)+'">Check filings</a></div></div>'))
        out.querySelector('[data-retry]').onclick=load
        return
      }
      const select = out.querySelector('select'), slot = out.querySelector('[data-trend]');
      select.onchange = () => trend(slot, d, select.value);
      select.disabled = !annual||!metricChoices.length;
      if(!select.disabled)trend(slot, d, select.value);else slot.innerHTML=U.empty('Annual trend unavailable.');

      const loadEvidence=installEvidence(out,d)
      for (const tabBtn of out.querySelectorAll('[data-fund-tab]')) {
        tabBtn.onclick = () => {
          const target = tabBtn.dataset.fundTab;
          if(target==='evidence')void loadEvidence();
          for (const b of out.querySelectorAll('[data-fund-tab]')) b.setAttribute('aria-pressed', String(b === tabBtn));
          for (const p of out.querySelectorAll('[data-fund-panel]')) p.hidden = p.dataset.fundPanel !== target;
        };
      }
      const requestedPanel=[...out.querySelectorAll('[data-fund-tab]')].find(button=>button.dataset.fundTab===ctx.params.get('panel'));
      requestedPanel?.click();
    } catch (error) {
      if (ctx.valid() && id === sequence) out.innerHTML = U.error(error);
    } finally {
      if (ctx.valid() && id === sequence) form.querySelector('button').disabled = false;
    }
  }
  await load();
}
