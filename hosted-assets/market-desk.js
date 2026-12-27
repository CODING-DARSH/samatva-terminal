import {sectorMap,regimes} from './research-map.js'
import {validFlows,verifiedQuote,validBreadth,sectorExtremes,dailyCloses} from './desk-quality.js';
import * as D from '/data.js';
import * as U from '/ui.js';

function transitionPanel(node){
 if(document.documentElement.dataset.motion!=='reduced'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  node.animate([{opacity:.3,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:330,easing:'cubic-bezier(.2,.8,.2,1)'})
 }
}

const indices = [['NIFTY', 'Nifty 50'], ['BANKNIFTY', 'Nifty Bank'], ['SENSEX', 'Sensex'], ['INDIA_VIX', 'India VIX']];
const ranges = [['1mo', '1M'], ['3mo', '3M'], ['1y', '1Y']];
const day = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function attachPriceStudy(host, ctx, initial, choices = []) {
  const indexTabs = choices.length
    ? '<div class="study-index-tabs" role="tablist" aria-label="Market indices">' +
      choices.map(([key, name]) => '<button type="button" role="tab" data-study-symbol="' + U.esc(key) + '" aria-selected="' + (key === initial) + '">' + U.esc(name) + '</button>').join('') +
      '</div>'
    : '';
  host.innerHTML =
    '<div class="study-top">' + (indexTabs || '<div class="study-source">Daily closes</div>') +
    '<div class="study-ranges" role="group" aria-label="Chart period">' +
    ranges.map(([key, label]) => '<button type="button" data-period="' + key + '">' + label + '</button>').join('') +
    '</div></div>' +
    '<div class="study-heading"><h2 data-instrument></h2><div data-index-choices></div></div>' +
    '<div class="study-price"><strong data-close>—</strong><span data-return></span></div>' +
    '<div class="study-plot"><canvas role="img"></canvas><span data-plot-message role="status"></span></div>' +
    '<div class="study-dates"><span></span><span></span></div>' +
    '<footer><span data-study-quote></span>' + (choices.length ? '' : '<a data-fund-link>Fundamentals ↗</a>') + '<a data-chart-link>Open full chart ↗</a></footer>';

  const get = sel => host.querySelector(sel);
  const canvas = get('canvas'), message = get('[data-plot-message]'), dates = get('.study-dates');
  let symbol = initial, range = '3mo', revision = 0, rows = [], observed = null;

  function dotPlot() {
    if (rows.length < 2) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 1 || h < 1) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const g = canvas.getContext('2d');
    if (!g) return;
    g.scale(ratio, ratio);

    const csStyle = getComputedStyle(document.documentElement);
    const muted = csStyle.getPropertyValue('--ab-ink-muted').trim() || '#64748B';
    const grid = csStyle.getPropertyValue('--ab-hairline').trim() || '#E2E8F0';
    const bull = csStyle.getPropertyValue('--ab-bull').trim() || '#15803D';
    const bear = csStyle.getPropertyValue('--ab-bear').trim() || '#DC2626';

    const cs = rows.map(r => r.c), min = Math.min(...cs), max = Math.max(...cs);
    const left = 4, right = w - 58, top = 12, bottom = h - 10, spread = max - min || 1;
    const x = i => left + (right - left) * i / (rows.length - 1);
    const y = v => bottom - (bottom - top) * (max === min ? 0.5 : (v - min) / spread);

    g.font = '10.5px ui-monospace, monospace';
    g.fillStyle = muted;
    g.strokeStyle = grid;
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const yy = Math.round(top + i * (bottom - top) / 3) + 0.5;
      g.beginPath();
      g.setLineDash([2, 4]);
      g.moveTo(left, yy);
      g.lineTo(right + 4, yy);
      g.stroke();
      g.fillText(U.num(max - i * (max - min) / 3, max < 100 ? 1 : 0), right + 8, yy + 3);
    }
    const stroke = cs.at(-1) >= cs[0] ? bull : bear;
    const fill = g.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, stroke + '38');
    fill.addColorStop(1, stroke + '02');
    g.setLineDash([]);
    g.beginPath();
    cs.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
    g.strokeStyle = stroke;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.stroke();
    g.lineTo(right, bottom + 2);
    g.lineTo(left, bottom + 2);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.beginPath();
    g.arc(right, y(cs.at(-1)), 3.5, 0, 2 * Math.PI);
    g.fillStyle = stroke;
    g.fill();
  }

  function readout(index) {
    const row = rows[index], change = 100 * (row.c / rows[0].c - 1);
    get('[data-close]').textContent = U.num(row.c);
    const move = get('[data-return]');
    move.className = U.tone(change);
    move.textContent = U.pct(change) + ' (' + day(rows[0].t) + ')';
    get('[data-study-quote]').textContent = 'Close · ' + day(row.t);
  }

  const scrubAt = ev => {
    if (rows.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const i = Math.max(0, Math.min(rows.length - 1, Math.round((ev.clientX - rect.left - 4) / Math.max(1, canvas.clientWidth - 62) * (rows.length - 1))));
    if (i !== observed) { observed = i; readout(i); }
  };
  canvas.onpointerdown = scrubAt;
  canvas.onpointermove = scrubAt;
  canvas.onpointerleave = () => { observed = null; if (rows.length) readout(rows.length - 1); };
  canvas.onpointercancel = () => { observed = null; if (rows.length) readout(rows.length - 1); };

  async function update(next = symbol) {
    symbol = next;
    const id = ++revision;
    rows = [];
    observed = null;
    const name = choices.find(([key]) => key === symbol)?.[1] || symbol;
    get('[data-instrument]').textContent = name;
    for (const tab of host.querySelectorAll('[data-study-symbol]')) {
      tab.setAttribute('aria-selected', String(tab.dataset.studySymbol === symbol));
    }
    const sel = host.querySelector('[data-index-choices] select');
    if (sel) sel.value = symbol;
    if (get('[data-fund-link]')) get('[data-fund-link]').href = '#fundamentals?' + new URLSearchParams({ symbol });
    get('[data-chart-link]').href = '#technicals?' + new URLSearchParams({ symbol, frame: 'daily', range });
    canvas.setAttribute('aria-label', name + ' daily closing price history');
    canvas.style.visibility = 'hidden';
    get('[data-close]').textContent = '—';
    get('[data-return]').textContent = '';
    get('[data-study-quote]').textContent = '';
    for (const el of dates.children) el.textContent = '';
    for (const b of host.querySelectorAll('[data-period]')) b.setAttribute('aria-pressed', String(b.dataset.period === range));
    message.textContent = 'Loading daily prices…';
    try {
      const data = await D.api('history?' + new URLSearchParams({ symbol, range }));
      if (!ctx.valid() || id !== revision) return;
      if(data.symbol&&data.symbol!==symbol)throw Error('History symbol mismatch.');
      rows = dailyCloses(data.bars);
      if (rows.length < 2) throw Error('Too few closing prices for this period.');
      dates.firstElementChild.textContent = day(rows[0].t);
      dates.lastElementChild.textContent = day(rows.at(-1).t);
      readout(rows.length - 1);
      message.textContent = '';
      canvas.style.visibility = 'visible';
      dotPlot();
      transitionPanel(canvas);
    } catch (err) {
      if(!ctx.valid()||id!==revision)return
      message.innerHTML='Daily history unavailable. <button type="button">Retry</button>'
      message.querySelector('button').onclick=()=>update()
      if(choices.length){
        const packet=await D.api('index-research-quotes').catch(()=>null)
        const q=packet?.results?.[symbol]?.data
        if(ctx.valid()&&id===revision&&q?.price>0&&Number.isFinite(Date.parse(q.timestamp))){
          get('[data-close]').textContent=U.num(q.price,2)
          get('[data-return]').textContent=U.pct(q.pct)
          get('[data-study-quote]').textContent='Snapshot · '+new Date(q.timestamp).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'
        }
      }
    }
  }

  for (const b of host.querySelectorAll('[data-period]')) b.onclick = () => { range = b.dataset.period; update(); };
  for (const b of host.querySelectorAll('[data-study-symbol]')) b.onclick = () => update(b.dataset.studySymbol);
  if (choices.length) {
    host.classList.add('has-index-picker');
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Select index');
    for (const [key, name] of choices) sel.add(new Option(name, key));
    sel.value = initial;
    sel.onchange = () => update(sel.value);
    get('[data-index-choices]').append(sel);
  }
  const onTheme = () => dotPlot();
  window.addEventListener('aether-theme', onTheme);
  const observer = new ResizeObserver(dotPlot);
  observer.observe(canvas);
  ctx.cleanup(() => { revision++; observer.disconnect(); window.removeEventListener('aether-theme', onTheme); });
  update();
  return update;
}

import {attachStatus} from '/feed-status.js'
const toolsList = [
  ['compounders','Compounders (&gt;1Y)','Risk-adjusted 2×/3× odds, crash risk & real cash'],
  ['breakout-radar','Breakout &amp; pullback','Build positions — entries, quantity &amp; stop-loss'],
  ['market-breadth','Market breadth &amp; Worm','Check if most stocks are rising or falling'],
  ['fundamentals','Company research','Read profits, debt, margins &amp; yearly growth'],
  ['business','Filings &amp; peers','Download full company PDF &amp; compare rivals'],
  ['exchange-of-hands','Ownership deals','Track big bulk deals &amp; promoter buying'],
  ['money-flow','Money flow','See FII/DII buying, selling &amp; delivery'],
];

export function marketDesk(ctx) {
  const date = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());
  ctx.root.innerHTML =
    '<div class="folio-home">' +
    '<header class="folio-title"><div><div class="folio-kicker">Indian equity research · Zero noise</div><h1>Market <em>Desk</em></h1><time>' + U.esc(date) + ' · IST</time>' +
    '<nav class="sv-journey" aria-label="3-step research workflow">' +
    '<a class="sv-step" href="#market-breadth"><span class="sv-step-num">01</span><span><strong>Market mood</strong><small>Breadth Worm &amp; thrust</small></span></a>' +
    '<a class="sv-step" href="#compounders"><span class="sv-step-num">02</span><span><strong>Multibagger odds</strong><small>Risk-adjusted 2×/3× check</small></span></a>' +
    '<a class="sv-step" href="#technicals"><span class="sv-step-num">03</span><span><strong>Chart &amp; levels</strong><small>Clean entries &amp; stops</small></span></a>' +
    '</nav></div></header>' +
    '<div class="folio-board">' +
    '<section class="price-study" aria-label="Index history"></section>' +
    '<section class="folio-watch desk-rail-panel">' +
    '<header><div class="desk-panel-tabs" role="tablist" aria-label="Market lists">' +
    '<button type="button" role="tab" data-desk-list="watch" aria-selected="true">Watchlist</button>' +
    '<button type="button" role="tab" data-desk-list="gainers" aria-selected="false">Gainers</button>' +
    '<button type="button" role="tab" data-desk-list="losers" aria-selected="false">Losers</button>' +
    '</div><a href="#watch-quotes" aria-label="Open full watchlist">All ↗</a></header>' +
    '<div data-shortlist></div>' +
    '</section>' +
    '</div>' +
    '<section class="desk-pulse-grid" aria-label="Market pulse">' +
    '<article class="card desk-pulse-card" data-desk-breadth><header><h3>Market Breadth</h3><a href="#market-breadth">Explore ↗</a></header><div class="desk-pulse-body">' + U.loading('Loading breadth…') + '</div></article>' +
    '<article class="card desk-pulse-card" data-desk-flows><header><h3>FII / DII Cash Flow</h3><a href="#money-flow">Explore ↗</a></header><div class="desk-pulse-body">' + U.loading('Loading flows…') + '</div></article>' +
    '<article class="card desk-pulse-card" data-desk-sectors><header><h3>Sector Leaders</h3><a href="#rotation">Rotation map ↗</a></header><div class="desk-pulse-body">' + U.loading('Loading sectors…') + '</div></article>' +
    '</section>' +
    regimes()+
    '<details class="ev-desk" data-ev-map hidden></details>'+
    '<section class="folio-tools"><h2>Research Workspaces</h2><div>' +
    toolsList.map(([route, name, desc]) => '<a href="#' + route + '"><span><strong>' + name + '</strong><small>' + desc + '</small></span><em aria-hidden="true">↗</em></a>').join('') +
    '</div></section></div>';

  attachPriceStudy(ctx.root.querySelector('.price-study'), ctx, 'NIFTY', indices);

  const out = ctx.root.querySelector('[data-shortlist]');
  const listTabs = [...ctx.root.querySelectorAll('[data-desk-list]')];
  let activeList = 'watch', seq = 0, tapeData = null;
  const quotes = new Map();
  let tapeBusy=false,tapeChecked=0,tapeFailed=false;
  const timeLabel = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

  function paintList(pending = false, failed = false) {
    if (activeList !== 'watch') {
      const group=activeList==='gainers'?tapeData?.gainers:tapeData?.decliners;
      const rows=Array.isArray(group?.rows)&&Number.isFinite(group.at)&&group.at<=Date.now()+60000?group.rows.filter(x=>typeof x?.symbol==='string'&&Number.isFinite(x.price)&&x.price>0&&Number.isFinite(x.change)&&x.change*(activeList==='gainers'?1:-1)>0):[];
      const stamp=rows.length?(tapeFailed||group.stale?'Cached · ':'')+timeLabel.format(group.at)+' IST':'';
      out.innerHTML = rows.slice(0, 6).map((row, i) =>
        '<a class="folio-stock" href="#technicals?symbol=' + encodeURIComponent(row.symbol) + '">' +
        '<i aria-hidden="true">' + U.esc(row.symbol.slice(0, 2)) + '</i>' +
        '<span><strong>' + U.esc(row.symbol) + '</strong><small>' + U.esc(stamp) + '</small></span>' +
        '<span><strong>' + U.money(row.price) + '</strong><small class="' + U.tone(row.change) + '">' + U.pct(row.change) + '</small></span></a>'
      ).join('') || (tapeBusy?U.loading('Loading intraday movers…'):U.empty('NSE movers unavailable. Select again to retry.'));
      return;
    }
    const symbols = (D.workspace?.watchlist || []).slice(0, 6);
    out.innerHTML = symbols.map((s, i) => {
      const q = quotes.get(s), stamp = Date.parse(q?.timestamp);
      const cached=failed||q?.stale||q?.status==='cached'||q?.status==='stale-snapshot';
      const status = q?.sessionDate ? (cached?'Cached · ':'')+'NSE close · '+q.sessionDate : Number.isFinite(stamp) ? (cached ? 'Cached · ' : '') + timeLabel.format(stamp) + ' IST' : pending ? 'Loading…' : 'Unavailable';
      return '<a class="folio-stock" href="#technicals?symbol=' + encodeURIComponent(s) + '">' +
        '<i aria-hidden="true" data-shade="' + i + '">' + U.esc(s.slice(0, 2)) + '</i>' +
        '<span><strong>' + U.esc(s) + '</strong><small>' + U.esc(status) + '</small></span>' +
        '<span><strong>' + U.money(q?.price) + '</strong><small class="' + U.tone(q?.pct) + '">' + U.pct(q?.pct) + '</small></span></a>';
    }).join('') || '<p class="small muted">Star a stock from its chart to watch it here.</p>';
  }

  async function refreshMovers(){
    if(tapeBusy||document.hidden||!ctx.valid())return;
    tapeBusy=true;paintList();
    try{
      const d=await D.api('money-flow?view=intraday');
      if(!ctx.valid())return;
      if(!d?.gainers&&!d?.decliners)throw Error();
      const next={};
      for(const name of ['gainers','decliners']){
        const x=d[name],old=tapeData?.[name];
        if(Number.isFinite(x?.at)&&x.at<=Date.now()+60000&&(!old||x.at>=old.at))next[name]=x;
        else if(old)next[name]={...old,stale:true};
      }
      tapeData=next;tapeChecked=Date.now();tapeFailed=false;
    }catch{tapeFailed=true}
    finally{tapeBusy=false;if(ctx.valid()&&activeList!=='watch')paintList()}
  }
  for(const tab of listTabs)tab.onclick=()=>{
    transitionPanel(out)
    activeList=tab.dataset.deskList;
    for(const t of listTabs)t.setAttribute('aria-selected',String(t===tab));
    if(activeList==='watch')void refreshWatchlist();
    else if(!tapeData?.[activeList==='gainers'?'gainers':'decliners']?.rows?.length||Date.now()-tapeChecked>45000||tapeFailed)void refreshMovers();
    paintList();
  };

  async function refreshWatchlist() {
    if (document.hidden || activeList!=='watch' || !ctx.valid()) return;
    const id = ++seq, symbols = (D.workspace?.watchlist || []).slice(0, 6);
    if (activeList === 'watch') paintList(true);
    if (!symbols.length) return;
    try {
      const data = await D.api('quotes?' + new URLSearchParams({ symbols: symbols.join(',') }));
      if (!ctx.valid() || id !== seq) return;
      for(const s of symbols)quotes.set(s,verifiedQuote(data?.results?.[s],s,quotes.get(s)));
      if (activeList === 'watch') paintList();
    } catch {
      if (ctx.valid() && id === seq && activeList === 'watch') paintList(false, true);
    }
  }

  async function loadPulseCards() {
    const breadthBox = ctx.root.querySelector('[data-desk-breadth] .desk-pulse-body');
    const flowBox = ctx.root.querySelector('[data-desk-flows] .desk-pulse-body');
    const secBox = ctx.root.querySelector('[data-desk-sectors] .desk-pulse-body');

    D.api('market-breadth?view=indices').then(res => {
      if (!ctx.valid()) return;
      const broad = res.rows?.find(r => r.name === 'NIFTY 500') || res.rows?.find(r => r.name === 'NIFTY 50') || res.rows?.[0];
      if (!validBreadth(broad)) { breadthBox.innerHTML = U.empty('Breadth snapshot unavailable.'); return; }
      const upPct = 100*broad.up/broad.total;
      breadthBox.innerHTML =
        '<div class="pulse-head-row"><strong>' + U.esc(broad.name) + '</strong><span class="' + (upPct >= 50 ? 'positive' : 'negative') + '">' + U.num(upPct, 0) + '% advancing</span></div>' +
        '<div class="folio-balance" role="img" aria-label="Advancers vs decliners">' + [broad.up, broad.down, broad.flat].map(n => '<i style="flex:' + Math.max(0, Number(n) || 0) + '"></i>').join('') + '</div>' +
        '<div class="pulse-stat-row"><span>Adv <b class="positive">' + U.num(broad.up, 0) + '</b></span><span>Dec <b class="negative">' + U.num(broad.down, 0) + '</b></span><span>Total <b>' + U.num(broad.total, 0) + '</b></span></div>';
    }).catch(() => { if (ctx.valid()) breadthBox.innerHTML = U.empty('Breadth snapshot unavailable.'); });

    D.api('money-flow?view=fii-dii').catch(() => null).then(async r => {
      let d = r;
      if (!validFlows(d)) d = await D.api('published-cash-flow').catch(() => null);
      if (!ctx.valid()) return;
      if (!validFlows(d)) { flowBox.innerHTML = U.empty('FII / DII snapshot unavailable.'); return; }
      const fii = d.fii?.netValue, dii = d.dii?.netValue, net = d.combinedNet;
      if(![fii,dii,net].every(Number.isFinite)||Math.abs(fii+dii-net)>0.05){flowBox.innerHTML=U.empty('Incomplete or inconsistent cash flow totals.');return}
      const limit = Math.max(1, Math.abs(fii), Math.abs(dii));
      const row = (label, v) => '<div class="pulse-bar-row"><span>' + label + '</span><i><b class="' + (v < 0 ? 'outflow' : 'inflow') + '" style="width:' + (50 * Math.abs(v || 0) / limit) + '%"></b></i><strong class="' + U.tone(v) + '">' + (v > 0 ? '+' : '') + U.num(v, 0) + '</strong></div>';
      flowBox.innerHTML =
        '<div class="pulse-head-row"><span>' + U.esc(d.asOf || 'Latest NSE') + ' · ₹ Cr</span><strong class="' + U.tone(net) + '">Net ' + (net > 0 ? '+' : '') + U.num(net, 0) + '</strong></div>' +
        '<div class="flow-plot pulse-flow-mini">' + row('FII / FPI', fii) + row('DII', dii) + '</div>';
    });

    D.api('sector-snapshot').then(d => {
      if (!ctx.valid()) return;
      sectorMap(ctx.root.querySelector('[data-ev-map]'),d)
      const ranked=sectorExtremes(d.rows);
      if (!ranked.length) { secBox.innerHTML = U.empty('Sector snapshot unavailable.'); return; }
      const picks=ranked;
      secBox.innerHTML = '<ul class="pulse-sector-list">' + picks.map(r =>
        '<li><span>' + U.esc(r.name.replace(/^Nifty /i, '')) + '</span><b class="' + U.tone(r.move) + '">' + U.pct(r.move) + '</b></li>'
      ).join('') + '</ul>';
    }).catch(() => { if (ctx.valid()){ctx.root.querySelector('[data-ev-map]').hidden=true;secBox.innerHTML = U.empty('Sector snapshot unavailable.')} });
  }

  refreshWatchlist();
  loadPulseCards();
  const resume=()=>{if(document.hidden||!ctx.valid())return; if(activeList==='watch')void refreshWatchlist();else void refreshMovers()};
  attachStatus(ctx.root.querySelector('.folio-title'),ctx,()=>{resume();loadPulseCards()})
  const pulseTimer=setInterval(()=>{if(!document.hidden&&ctx.valid()&&D.isNseMarketWindow())loadPulseCards()},180000)
  ctx.cleanup(()=>clearInterval(pulseTimer))
  const timer=setInterval(()=>{if(D.isNseMarketWindow())resume()},45000);
  window.addEventListener('equora-watchlist', refreshWatchlist);
  document.addEventListener('visibilitychange', resume);
  ctx.cleanup(() => { clearInterval(timer); window.removeEventListener('equora-watchlist', refreshWatchlist); document.removeEventListener('visibilitychange', resume); });
}
