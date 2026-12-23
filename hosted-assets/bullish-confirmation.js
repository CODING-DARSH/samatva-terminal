import * as D from '/data.js';
import * as U from '/ui.js';

const groups = {all: 'All caps', large: 'Large cap', mid: 'Mid cap', small: 'Small cap', unclassified: 'Unclassified'};
const PAGE_SIZE = 50;
const session = time => new Date(time + 19800000).toISOString().slice(0, 10);

const tone = state => U.raw(U.tag(
  state === true ? 'Long buildup' : state === false ? 'Other F&O' : 'Insufficient data',
  state === true ? 'green' : state === false ? '' : 'amber',
));

function futuresBadge(future, dateAvailable) {
  if (!future) return dateAvailable ? '<span class="muted">Cash only</span>' : '<span class="muted">F&amp;O pending</span>';
  const r = future.regime;
  const cls = r === 'Long buildup' ? 'green' : r === 'Short covering' ? 'amber' : r === 'Short buildup' ? 'red' : '';
  return U.tag(r || (future.supports ? 'Supports' : 'Weak'), cls);
}

function tierBadge(row) {
  if (row.passes) return U.tag('Confirmed', 'green');
  if (row.tier === 'accum') return U.tag('Accumulation', 'green');
  if (row.tier === 'watch') return U.tag('Quality watch', 'amber');
  return [row.priceChange, row.turnoverCr, row.relativeTurnover, row.deliveryPct].every(Number.isFinite)
    ? '<span class="muted">Below</span>' : '<span class="muted">Partial</span>';
}

export function bullishConfirmation(ctx) {
  const root = ctx.root;
  const params = new URLSearchParams(location.hash.split('?')[1]);
  let group = Object.hasOwn(groups, params.get('cap')) ? params.get('cap') : 'all';
  let page = 1;
  let data;
  let refreshing = false;
  let lookup = 0;

  root.innerHTML = U.head(
    'Bullish Confirmation',
    'Quality NSE equities combining institutional delivery conviction, liquidity depth, accumulation streaks, and stock futures OI positioning.',
    '<button type="button" data-bull-refresh>Refresh</button><a class="button" href="#breakout-radar">Breakout &amp; Pullback</a>',
  ) + `
  <section class="card bull-workspace">
    <div class="pad">
      <nav class="flow-nav" aria-label="Market capitalisation">${Object.entries(groups).map(([key, label]) =>
        '<button type="button" data-cap="' + key + '">' + label + '</button>').join('')}</nav>
      <div class="bull-kpi-strip" data-bull-kpis hidden></div>
      <div class="actions bull-filters">
        <label>Stock symbol<input type="search" data-bull-search placeholder="e.g. RELIANCE" maxlength="36"></label>
        <label>Quality screen<select data-bull-cash>
          <option value="quality">Quality &amp; Confirmed (Recommended)</option>
          <option value="confirmed">Strict Breakouts Only</option>
          <option value="score55">Quality Score ≥ 55</option>
          <option value="all">All screened stocks</option>
        </select></label>
        <label>Min Turnover<select data-bull-turn>
          <option value="10">₹10 Cr+ (Institutional)</option>
          <option value="50">₹50 Cr+ (High liquid)</option>
          <option value="200">₹200 Cr+ (Institutional core)</option>
          <option value="0">Any turnover</option>
        </select></label>
        <label>Min Delivery %<select data-bull-deliv>
          <option value="40">40%+ delivery</option>
          <option value="50">50%+ strong delivery</option>
          <option value="60">60%+ high conviction</option>
          <option value="0">Any delivery</option>
        </select></label>
        <label>Derivatives<select data-bull-fo>
          <option value="any">Any stock</option>
          <option value="linked">F&amp;O linked only</option>
          <option value="supports">Long buildup (Price↑ OI↑)</option>
          <option value="bullish_fo">Long buildup + Short covering</option>
        </select></label>
        <label>Sort by<select data-bull-sort>
          <option value="quality">Quality score</option>
          <option value="delivCr">Delivered ₹ Cr</option>
          <option value="move">Cash move %</option>
          <option value="relTurn">Relative turnover</option>
          <option value="delivPct">Delivery %</option>
        </select></label>
      </div>
      <div data-bull-meta role="status"></div>
      <div data-bull-live role="status" hidden></div>
    </div>
    <div data-bull-results></div>
    <div class="pad actions" data-bull-page hidden>
      <button type="button" data-bull-prev>Previous</button>
      <span class="muted" data-bull-count aria-live="polite"></span>
      <button type="button" data-bull-next>Next</button>
    </div>
  </section>`;

  const el = key => root.querySelector('[data-bull-' + key + ']');
  const search = el('search'), cash = el('cash'), turn = el('turn'), deliv = el('deliv'), fo = el('fo'), sort = el('sort');
  const meta = el('meta'), live = el('live'), results = el('results'), kpis = el('kpis');
  const tabs = [...root.querySelectorAll('[data-cap]')];

  const setTabs = () => {
    for (const tab of tabs) {
      const key = tab.dataset.cap;
      tab.setAttribute('aria-pressed', String(key === group));
      if (!data) { tab.textContent = groups[key]; continue; }
      const total = key === 'all'
        ? (data.cap.scope.large + data.cap.scope.mid + data.cap.scope.small + data.cap.scope.unclassified)
        : data.cap.scope[key];
      tab.textContent = groups[key] + ' (' + total + ')';
    }
  };

  function render() {
    setTabs();
    if (!data) return;
    const key = search.value.trim().toUpperCase();
    const minTurn = Number(turn.value) || 0;
    const minDeliv = Number(deliv.value) || 0;

    const capRows = data.rows.filter(r => group === 'all' || r.cap === group);
    const strictCnt = capRows.filter(r => r.passes).length;
    const accumCnt = capRows.filter(r => r.passes || r.tier === 'accum').length;
    const lbCnt = capRows.filter(r => r.future?.regime === 'Long buildup').length;
    const qualityDels = capRows.filter(r => (r.passes || r.tier === 'accum') && Number.isFinite(r.deliveryPct)).map(r => r.deliveryPct).sort((a, b) => a - b);
    const medDel = qualityDels.length ? qualityDels[Math.floor(qualityDels.length / 2)] : null;
    kpis.hidden = false;
    kpis.innerHTML =
      `<div class="kpi"><small>Strict Confirmed</small><strong class="positive">${U.num(strictCnt, 0)}</strong><span>≥${data.rules.cashMove}% move · ≥${data.rules.relativeTurnover}× vol · ≥${data.rules.deliveryPct}% del</span></div>` +
      `<div class="kpi"><small>Quality Accumulation</small><strong class="positive">${U.num(accumCnt, 0)}</strong><span>≥₹10 Cr turnover · High delivery / streaks</span></div>` +
      `<div class="kpi"><small>Futures Long Buildup</small><strong>${U.num(lbCnt, 0)}</strong><span>Front-month price↑ &amp; OI↑</span></div>` +
      `<div class="kpi"><small>Median Delivery %</small><strong>${medDel != null ? U.num(medDel, 1) + '%' : '—'}</strong><span>Across quality setups</span></div>`;

    const matches = capRows.filter(row => {
      if (key && !row.symbol.includes(key)) return false;
      if (minTurn > 0 && !(Number.isFinite(row.turnoverCr) && row.turnoverCr >= minTurn)) return false;
      if (minDeliv > 0 && !(Number.isFinite(row.deliveryPct) && row.deliveryPct >= minDeliv)) return false;
      if (cash.value === 'confirmed' && !row.passes) return false;
      if (cash.value === 'quality' && row.tier === 'below') return false;
      if (cash.value === 'score55' && (row.qualityScore ?? 0) < 55) return false;
      if (fo.value === 'linked' && !row.future) return false;
      if (fo.value === 'supports' && row.future?.supports !== true) return false;
      if (fo.value === 'bullish_fo' && !['Long buildup', 'Short covering'].includes(row.future?.regime)) return false;
      return true;
    });

    const sortKey = sort.value;
    matches.sort((a, b) => {
      if (sortKey === 'delivCr') return (b.deliveredValueCr ?? -1) - (a.deliveredValueCr ?? -1);
      if (sortKey === 'move') return (b.priceChange ?? -999) - (a.priceChange ?? -999);
      if (sortKey === 'relTurn') return (b.relativeTurnover ?? -1) - (a.relativeTurnover ?? -1);
      if (sortKey === 'delivPct') return (b.deliveryPct ?? -1) - (a.deliveryPct ?? -1);
      return (b.qualityScore ?? 0) - (a.qualityScore ?? 0) || (b.deliveredValueCr ?? 0) - (a.deliveredValueCr ?? 0);
    });

    const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    page = Math.min(page, pages);
    const rows = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    results.innerHTML = rows.length ? U.table(
      ['Stock', 'Quality', 'Cash move', 'Turnover / Deliv ₹', 'Rel. turn', 'Delivery %', 'Futures buildup', 'Fut move', 'OI Δ', 'Check'],
      rows.map(row => {
        const capTag = row.cap && row.cap !== 'unclassified' ? ' <small class="muted">(' + row.cap[0].toUpperCase() + (row.rank ? '#' + row.rank : '') + ')</small>' : '';
        const delNote = [
          Number.isFinite(row.deliveryDelta) ? (row.deliveryDelta >= 0 ? '+' : '') + U.num(row.deliveryDelta, 1) + 'pp' : null,
          row.accumulationStreak >= 2 ? row.accumulationStreak + 'd streak' : null,
        ].filter(Boolean).join(' · ');
        const scoreTag = '<span class="bull-score-pill">' + U.num(row.qualityScore ?? 0, 0) + '</span> ';
        return [
          U.raw(U.symLink(row.symbol).html + capTag),
          U.raw(scoreTag + tierBadge(row)),
          U.pctTone(row.priceChange),
          U.raw((row.turnoverCr == null ? '—' : '₹' + U.num(row.turnoverCr) + ' Cr') +
            (Number.isFinite(row.deliveredValueCr) ? '<br><small class="muted">Del ₹' + U.num(row.deliveredValueCr, 1) + ' Cr</small>' : '')),
          row.relativeTurnover == null ? '—' : U.num(row.relativeTurnover) + '×',
          U.raw((row.deliveryPct == null ? '—' : '<b>' + U.num(row.deliveryPct, 1) + '%</b>') + (delNote ? '<br><small class="muted">' + U.esc(delNote) + '</small>' : '')),
          U.raw(futuresBadge(row.future, Boolean(data.derivatives.date)) + (row.future?.expiry ? '<br><small class="muted">' + U.esc(row.future.expiry) + '</small>' : '')),
          U.pctTone(row.future?.priceChange),
          U.pctTone(row.future?.oiChange),
          U.raw('<div class="actions"><a class="chip" href="#fundamentals?symbol=' + encodeURIComponent(row.symbol) + '">Fundamentals</a>' +
            (row.future ? ' <button class="chip" type="button" data-live-future="' + U.esc(row.symbol) + '">Live F&amp;O</button>' : '') + '</div>'),
        ];
      }),
    ) : U.empty(data.derivatives.issue && fo.value !== 'any'
      ? 'The futures report is unavailable for this session. Try Any stock to view the cash screen.'
      : 'No stocks match these quality filters right now. Try lowering Min Turnover or switching to All screened stocks.');

    el('page').hidden = matches.length === 0;
    el('prev').disabled = page <= 1;
    el('next').disabled = page >= pages;
    el('count').textContent = matches.length ? 'Showing ' + ((page - 1) * PAGE_SIZE + 1) + '–' +
      Math.min(page * PAGE_SIZE, matches.length) + ' of ' + matches.length : '';
  }

  function sourceLink(value){
    try{
      const url=new URL(value);
      if(url.protocol==='https:' && /(^|\.)(nseindia|amfiindia)\.com$/i.test(url.hostname))return U.esc(url.href);
    }catch{}
    return 'about:blank';
  }
  function showSources() {
    const {cash: cMeta, derivatives, cap, rules} = data;
    const sourceLabel = derivatives.date
      ? 'NSE stock futures close ' + derivatives.date + ' · ' + derivatives.contracts + ' underlyings'
      : 'NSE stock futures report pending or unavailable';
    meta.innerHTML = '<p class="small muted">' + U.esc('NSE cash close ' + cMeta.date) +
      ' · <a href="' + sourceLink(derivatives.source) + '" target="_blank" rel="noopener noreferrer">' +
      U.esc(sourceLabel) + '</a> · <a href="' + sourceLink(cap.source) + '" target="_blank" rel="noopener noreferrer">' +
      U.esc('AMFI market-cap list ' + cap.date) + '</a></p>' +
      (cMeta.date !== cMeta.expected ? U.note('Waiting for the ' + cMeta.expected + ' NSE cash report. Showing the latest published session.') : '') +
      (cMeta.reports < cMeta.minSessions ? U.note('Too few baseline sessions to confirm relative turnover.', true) : '') +
      '<details><summary>Scoring &amp; confirmation criteria</summary><p class="small muted">' +
      U.esc('Confirmed Breakouts require ≥' + rules.cashMove + '% gain, ₹' + rules.turnoverLakh / 100 + ' Cr+ turnover, ≥' +
        rules.relativeTurnover + '× relative turnover vs ' + cMeta.baselineWindow + ' sessions, and ≥' + rules.deliveryPct +
        '% delivery. Quality Accumulation also captures ≥₹10 Cr positive movers with ≥48% delivery and above-baseline delivery expansion or multi-day accumulation streaks. Quality Score (0–100) weights move steadiness, rupee liquidity, delivery %, relative volume, accumulation streaks, and F&O Long Buildup.') +
      '</p></details>';
  }

  async function refresh() {
    if (refreshing || !ctx.valid()) return;
    refreshing = true;
    const button = el('refresh');
    button.disabled = true;
    if (!data) results.innerHTML = U.loading('Loading NSE cash, delivery streaks and futures reports…');
    try {
      const next = await D.api('bullish-confirmation');
      if (!ctx.valid()) return;
      if(!next?.cash?.date||!next.cap?.scope||!next.derivatives||
         (next.derivatives.date&&next.derivatives.date!==next.cash.date)||
         !['cashMove','relativeTurnover','deliveryPct','turnoverLakh'].every(key=>Number.isFinite(next.rules?.[key]))||
         !Array.isArray(next.rows)||!next.rows.every(row=>typeof row?.symbol==='string'&&row.symbol.trim()))
        throw new Error('Incomplete or mismatched exchange reports. Please refresh.');
      data = next;
      showSources();
      render();
    } catch (error) {
      if (ctx.valid() && !D.cancelled(error)) {
        if (data) {
          showSources();
          meta.insertAdjacentHTML('beforeend', U.note('Refresh failed. Showing the last loaded reports.', true));
        } else results.innerHTML = U.error(error);
      }
    } finally {
      refreshing = false;
      button.disabled = false;
    }
  }

  async function checkCurrent(symbol) {
    const request = ++lookup;
    live.hidden = false;
    live.innerHTML = U.loading('Checking ' + symbol + ' in Upstox…');
    live.scrollIntoView({block: 'nearest'});
    try {
      const q = await D.api('upstox/stock-futures?' + new URLSearchParams({symbol}));
      if (!ctx.valid() || request !== lookup) return;
      const now = Date.now();
      if (!Number.isFinite(q.futureTime) || q.futureTime > now + 60000 || session(q.futureTime) !== session(now)) {
        live.innerHTML = U.note(symbol + ' · Upstox has no current-session futures quote.', true);
        return;
      }
      const move = q.future > 0 && q.previousClose > 0 ? 100 * (q.future / q.previousClose - 1) : null;
      const oi = Number.isFinite(q.oi) && q.oi >= 0 && q.previousOI > 0 ? 100 * (q.oi / q.previousOI - 1) : null;
      const support = move === null || oi === null ? null : move > 0 && oi > 0;
      live.innerHTML = '<p><strong>' + U.esc(symbol) + '</strong> · Upstox ' +
        U.esc(now - q.futureTime <= 120000 ? 'recent quote' : 'session snapshot') + ' · ' +
        U.esc(U.time(new Date(q.futureTime).toISOString())) + ' · Expiry ' + U.esc(q.expiry) + '</p>' +
        '<p>Futures ' + (U.pctTone(move).html || '—') + ' · OI ' + (U.pctTone(oi).html || '—') + ' · ' + tone(support).html + '</p>';
    } catch (error) {
      if (!ctx.valid() || request !== lookup || D.cancelled(error)) return;
      live.innerHTML = error?.status === 401
        ? '<p>Connect <a href="#connections">Upstox under Data</a> to check current-session futures.</p>'
        : U.note('Current futures quote unavailable for ' + symbol + '.', true);
    }
  }

  const reset = () => { page = 1; render(); };
  for (const tab of tabs) tab.onclick = () => {
    group = tab.dataset.cap;
    history.replaceState(history.state, '', '#bullish-confirmation?cap=' + group);
    reset();
  };
  search.oninput = reset;
  cash.onchange = reset;
  turn.onchange = reset;
  deliv.onchange = reset;
  fo.onchange = reset;
  sort.onchange = reset;
  el('prev').onclick = () => { page--; render(); };
  el('next').onclick = () => { page++; render(); };
  el('refresh').onclick = refresh;
  results.onclick = event => {
    const button = event.target.closest('[data-live-future]');
    if (button) void checkCurrent(button.dataset.liveFuture);
  };
  const poll = () => { if (!document.hidden) void refresh(); };
  const timer = setInterval(poll, 120000);
  document.addEventListener('visibilitychange', poll);
  ctx.cleanup(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', poll);
  });
  setTabs();
  void refresh();
}
