
import {attachResearch,renderSignalResearch} from '/chart-research-panel.js';
import {showDataStatus} from '/chart-data-status.js';
import {freshTrade,liveBucket,liveCandle,openUpstoxFeed,tradeTime,validClosingQuote,marketDay} from '/upstox-live.js';
import {beforeDailyClose,openPeriod} from '/chart-intelligence.js';
import * as Original from '/original-financials.js';
import * as U from '/ui.js';import * as D from '/data.js';import{mountChart}from'/quant-chart.js';
import {proBuildOffload,intradayDecorateOffload,breakoutAnalyzeOffload} from '/compute-client.js';
const{esc:e,num,pct,money,time,raw,table,card,note,loading,error,toast}=U;
const palette=['#36b5a0','#7199ff','#e6af56','#c184ea','#e6748d','#52b6da','#94bb62','#ce987b'];
const date=t=>new Date(t).toISOString().slice(0,10);
const button=(ctx,id,fn)=>{const el=ctx.root.querySelector(id);if(el)el.onclick=fn};
function heading(title,sub,actions=''){return'<div class="pro-heading"><div><span class="pro-eyebrow">SAMATVA TERMINAL · MARKET INTELLIGENCE</span><h1>'+e(title)+'</h1><p>'+e(sub)+'</p></div><div class="actions">'+actions+'</div></div>'}
function tabs(selected){return'<div class="pro-navigation" role="group" aria-label="Chart workspaces">'+[['chart','Chart'],['layouts','Multi-Chart'],['strength','Rel. Strength'],['season','Seasonality'],['regime','Regime']].map(([key,label])=>'<button type="button" data-pro-panel="'+key+'" class="'+(key===selected?'active':'')+'" aria-pressed="'+(key===selected)+'">'+label+'</button>').join('')+'</div>'}
function multiLine(series,label){const rows=series.filter(s=>s.rows?.length>1);if(!rows.length)return U.empty('No common dated observations available.');const all=rows.flatMap(s=>s.rows.map(x=>x.value)),lo=Math.min(...all),hi=Math.max(...all),pad=(hi-lo)*.08||1,min=lo-pad,max=hi+pad,w=1000,h=310,left=52,top=20,width=928,height=250;const path=points=>points.map((p,i)=>(left+i/(points.length-1)*width)+','+(top+(max-p.value)/(max-min)*height)).join(' ');return'<div class="pro-legend">'+rows.map((s,i)=>'<span><i style="background:'+palette[i%8]+'"></i>'+e(s.symbol)+'</span>').join('')+'</div><svg class="pro-line-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+e(label)+'"><title>'+e(label)+'</title>'+[0,1,2,3,4].map(i=>{const y=top+i*height/4;return'<line x1="52" x2="980" y1="'+y+'" y2="'+y+'" class="pro-gridline"/><text x="42" y="'+(y+4)+'" text-anchor="end">'+num(max-i*(max-min)/4,1)+'</text>'}).join('')+rows.map((s,i)=>'<polyline points="'+path(s.rows)+'" fill="none" stroke="'+palette[i%8]+'" stroke-width="2"/>').join('')+'<text x="52" y="298">'+e(date(rows[0].rows[0].t))+'</text><text x="980" y="298" text-anchor="end">'+e(date(rows[0].rows.at(-1).t))+'</text></svg>'}
function mtf(data){return'<div class="pro-mtf">'+data.map(x=>'<div><strong>'+e(x.frame.toUpperCase())+'</strong><span class="'+(x.above===x.known&&x.known?'positive':'muted')+'">'+x.above+'/'+x.known+' above EMA</span><small>RSI '+num(x.rsi,1)+' · ADX '+num(x.adx,1)+'</small><div class="pro-dots">'+x.checks.map(c=>'<span class="'+(c.pass==null?'unknown':c.pass?'above':'below')+'" title="Close '+(c.pass==null?'insufficient bars':c.pass?'above':'below')+' EMA'+c.period+'">'+c.period+'</span>').join('')+'</div></div>').join('')+'</div>'}
function season(data){const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],years=[...new Set(data.events.map(x=>x.year))].sort((a,b)=>b-a);const cell=v=>v==null?'—':raw('<span class="pro-heat '+(v>=0?'up':'down')+'" style="--heat:'+Math.min(.7,.08+Math.abs(v)/40)+'">'+pct(v)+'</span>');return card('Monthly return calendar',table(['Year',...months],years.map(y=>[y,...months.map((_,i)=>cell(data.events.find(x=>x.year===y&&x.month===i+1)?.return))])),'Completed month-to-month samples')+'<div class="pro-section">'+card('Seasonal distribution',table(['Month','Observations','Mean','Median','Positive months'],data.months.map((x,i)=>[months[i],x.n,U.pctTone(x.mean),U.pctTone(x.median),x.positive==null?'—':num(x.positive,1)+'%'])),'Selected history only')+'</div>'+note(data.method+' Basis: '+data.basis,true)}
function watchlistCard(symbol, frame, range, benchmark) {
 const entries = (D.workspace.watchlist || []).slice(0, 12).map(watched => {
  const href = '#technicals?' + new URLSearchParams({symbol:watched,pane:'chart',frame,range,benchmark});
  const current = watched === symbol ? ' aria-current="true"' : '';
  return '<a href="'+e(href)+'"'+current+'><strong>'+e(watched)+'</strong><span aria-hidden="true">↗</span></a>';
 });
 const content = entries.length ? entries.join('') : '<p class="muted">Star a symbol to add it to your watchlist.</p>';
 return '<section class="desk-module desk-watchlist"><header><h2>Watchlist</h2><a href="#watch-quotes">Open watchlist ↗</a></header>'+
  '<div class="pro-watchlist">'+content+'</div></section>';
}

function chartContextModules(watchlist, studies = '') {
 const panels=[['levels','Levels','<div class="desk-levels-module" data-desk-levels></div><div data-chart-level-details></div><div data-level-evidence></div>'],
  ['structure','Signals','<section class="desk-module desk-structure"><div class="chart-brief-slot" data-desk-brief></div></section><div data-signal-evidence></div>'],
  ['flows','Flows','<div data-flow-evidence></div>'],
  ['futures','Futures','<div data-futures-evidence></div>'],
  ['watch','Watch',watchlist+'<div data-watch-evidence></div>'],
  ['studies','Studies','<div data-study-evidence></div>'+studies]];
 return '<aside class="pro-inspector below-chart desk-context folio-inspector" aria-label="Chart research" tabindex="-1"><header class="chart-research-heading"><h2>Research &amp; Levels</h2><div class="rl-head-actions"><button type="button" data-expand-research aria-pressed="false" aria-label="Expand research panel">Expand ⤢</button><button type="button" data-close-research aria-label="Hide chart research">×</button></div></header>'+
  '<div class="folio-inspector-tools" role="group" aria-label="Inspector view">'+panels.map(([key,label],i)=>'<button type="button" data-inspect="'+key+'" aria-pressed="'+(i===0)+'">'+label+'</button>').join('')+'</div>'+
  '<div class="folio-inspector-body">'+panels.map(([key,,html],i)=>'<div data-inspector-pane="'+key+'" '+(i?'hidden':'')+'>'+html+'</div>').join('')+'</div></aside>';
}

function bindChartLayout(root, grid) {
 const inspector=grid.querySelector('.folio-inspector');
 const openPane=key=>{
  for(const choice of inspector.querySelectorAll('[data-inspect]'))choice.setAttribute('aria-pressed',String(choice.dataset.inspect===key));
  for(const pane of inspector.querySelectorAll('[data-inspector-pane]')){
   const active=pane.dataset.inspectorPane===key;
   pane.hidden=!active;
   if(active)for(const detail of pane.querySelectorAll('[data-open-on-select], details'))detail.open=true;
  }
 };
 for(const tab of inspector.querySelectorAll('[data-inspect]'))tab.onclick=()=>openPane(tab.dataset.inspect);
 const main=root.closest('.pro-terminal-page');
 const toggle=main.querySelector('[data-chart-research-toggle]');
 grid.addEventListener('chart-research',event=>{
  select('grid');
  openPane(event.detail);
  if(matchMedia('(max-width:1059px)').matches)inspector.scrollIntoView({block:'start'});
 });
 const apply = layout => {
  if(layout==='focus'&&grid.classList.contains('room-research-focus')){
   grid.classList.remove('room-research-focus');
   const eb=inspector.querySelector('[data-expand-research]');
   if(eb){eb.setAttribute('aria-pressed','false');eb.textContent='Expand ⤢';eb.setAttribute('aria-label','Expand research panel');}
  }
  grid.classList.toggle('room-chart-focus', layout === 'focus');
  inspector.hidden=layout==='focus';
  if(!inspector.hidden){
   const cur=inspector.querySelector('[data-inspect][aria-pressed="true"]')?.dataset.inspect||'levels';
   openPane(cur);
  }
  toggle.setAttribute('aria-expanded',String(layout==='grid'));
  const view = grid.querySelector('#pro-toggle-context');
  if(view) {
   view.textContent = layout === 'focus' ? 'Show research' : 'Hide research';
  }
 };
 let selected = matchMedia('(max-width:1059px)').matches?'focus':'grid';
 try { if(!matchMedia('(max-width:1059px)').matches&&localStorage.getItem('samatva:workbench-chart')==='focus')selected='focus'; } catch {}
 const select = layout => {
  apply(layout);
  try { localStorage.setItem('samatva:workbench-chart',layout); } catch {}
 };
 toggle.hidden=false;
 toggle.onclick=()=>{select(inspector.hidden?'grid':'focus');if(!inspector.hidden&&matchMedia('(max-width:1059px)').matches)inspector.scrollIntoView({block:'start'});};
 const expandBtn=inspector.querySelector('[data-expand-research]');
 let expandedResearch=false;
 const setResearchExpanded=on=>{
  expandedResearch=Boolean(on);
  grid.classList.toggle('room-research-focus',expandedResearch);
  if(expandBtn){
   expandBtn.setAttribute('aria-pressed',String(expandedResearch));
   expandBtn.textContent=expandedResearch?'Restore ⤡':'Expand ⤢';
   expandBtn.setAttribute('aria-label',expandedResearch?'Restore chart and research split view':'Expand research panel');
  }
  if(!expandedResearch)window.dispatchEvent(new Event('resize'));
 };
 if(expandBtn)expandBtn.onclick=()=>{
  if(inspector.hidden)select('grid');
  setResearchExpanded(!expandedResearch);
 };
 inspector.addEventListener('keydown',ev=>{
  if(ev.key==='Escape'&&expandedResearch){setResearchExpanded(false);expandBtn?.focus({preventScroll:true});}
 });
 inspector.querySelector('[data-close-research]').onclick=()=>{if(expandedResearch)setResearchExpanded(false);select('focus');toggle.focus({preventScroll:true});};
 apply(selected);
 return select;
}

const intradayIntervals=[['m1','1m'],['m3','3m'],['m5','5m'],['m10','10m'],['m15','15m'],['m20','20m'],['m30','30m'],['h1','1h'],['h4','4h']];
const historicalIntervals=[['daily','1D'],['weekly','1W'],['monthly','1M'],['semiannual','6M']];
const chartIntervals=[...intradayIntervals,...historicalIntervals];
const historicalRanges=[['1mo','1 month'],['3mo','3 months'],['6mo','6 months'],['1y','1 year'],['2y','2 years'],['3y','3 years'],['5y','5 years'],['10y','10 years'],['max','All available']];
const intradayRanges=[['5d','5 days'],['7d','7 days'],['10d','10 days'],['30d','30 days'],['60d','60 days'],['6mo','6 months'],['1y','1 year']];
const isIntraday=frame=>intradayIntervals.some(([key])=>key===frame);
const rangesFor=frame=>['m1','m3'].includes(frame)?[['5d','5 days'],['7d','7 days']]:
 (frame==='h1'||frame==='h4')?[['30d','30 days'],['60d','60 days'],['6mo','6 months'],['1y','1 year']]:
 isIntraday(frame)?[['5d','5 days'],['10d','10 days'],['30d','30 days'],['60d','60 days']]:
 frame==='weekly'?historicalRanges.slice(1):
 frame==='monthly'?historicalRanges.slice(3):
 frame==='semiannual'?historicalRanges.slice(4):historicalRanges;
function defaultRange(frame){
 if(frame==='h1'||frame==='h4')return '6mo';
 if(frame==='m1'||frame==='m3')return '7d';
 if(isIntraday(frame))return '30d';
 if(frame==='weekly')return '2y';
 if(frame==='monthly')return '5y';
 return frame==='semiannual'?'10y':'5y';
}

function rangeForIntervalChange(frame,nextFrame,range){
 if(nextFrame===frame)return range;
 if(nextFrame==='h1'||nextFrame==='h4')return defaultRange(nextFrame);
 if(nextFrame==='semiannual'&&!['5y','10y','max'].includes(range))return defaultRange(nextFrame);
 if(rangesFor(nextFrame).some(([key])=>key===range))return range;
 return defaultRange(nextFrame);
}

function chartControls(params,symbol,frame,range){
 const intraday=isIntraday(frame),ranges=rangesFor(frame);
 const quickFrames=[['m5','5m'],['m15','15m'],['h1','1h'],['daily','1D'],['weekly','1W'],['monthly','1M']];
 const option=([value,label])=>{
  const p=new URLSearchParams(params);
  p.set('symbol',symbol);p.set('pane','chart');p.set('frame',value);p.delete('interval');
  if(isIntraday(value)!==intraday){p.delete('asOf');p.delete('anchor');p.delete('panel');}
  p.set('range',rangeForIntervalChange(frame,value,range));
  const title=value==='h4'?' title="4-hour candles · final NSE candle ends at 15:30 IST"':value==='semiannual'?' title="Six-month candles · January–June and July–December"':'';
  return '<option data-url="#technicals?'+e(p)+'" value="'+value+'"'+title+(value===frame?' selected':'')+'>'+label+'</option>';
 };
 const quickPills=quickFrames.map(([value,label])=>{
  const p=new URLSearchParams(params);
  p.set('symbol',symbol);p.set('pane','chart');p.set('frame',value);p.delete('interval');
  if(isIntraday(value)!==intraday){p.delete('asOf');p.delete('anchor');p.delete('panel');}
  p.set('range',rangeForIntervalChange(frame,value,range));
  return '<a href="#technicals?'+e(p)+'"'+(value===frame?' aria-current="true"':'')+'>'+label+'</a>';
 }).join('');
 return '<div class="price-chart-toolbar"><div class="chart-quick-frames" aria-label="Quick timeframes">'+quickPills+'</div><label class="chart-interval"><span>Interval</span><select id="studio-interval" aria-label="Candle interval">'+chartIntervals.map(option).join('')+'</select></label><label><span class="chart-history-label">History</span><select id="chart-range-select" aria-label="History range">'+ranges.map(([value,label])=>'<option value="'+value+'" '+(value===range?'selected':'')+'>'+label+'</option>').join('')+'</select></label><div class="toolbar-right-slot"><button type="button" data-chart-research-toggle hidden aria-expanded="false">Research</button></div></div>';
}

function watchChartPrice(ctx,symbol,apply,setStatus,historyTime,{intraday=true}={}){
 const query=new URLSearchParams({symbol});
 let stop=null,clock=null,disposed=false,connected=false,checking=false,latest=null,lastStream=-Infinity,transportMs=null,nextQuote=0,quoteError='',serverClock=null;
 const now=()=>serverClock?serverClock.time+performance.now()-serverClock.received:Date.now();
 function update(tick,stream,closed=false){
  const time=now();
  if(disposed||!ctx.valid()||!(closed?validClosingQuote(tick,time,historyTime):freshTrade(tick,time))||tick.time<(latest?.time||0))return false;
  const changed=!latest||tick.time!==latest.time||tick.price!==latest.price||(tick.dayVolume!=null&&tick.dayVolume!==latest.dayVolume);
  if(changed&&!apply(tick,time))return false;
  latest={...tick,stream};quoteError='';
  if(stream){
   lastStream=performance.now();
   if(tick.packetTime&&time>=tick.packetTime)transportMs=time-tick.packetTime;
  }
  showStatus();
  return true;
 }
 function showStatus(){
  if(disposed||!ctx.valid())return;
  const time=now(),session=liveBucket(time,'m5')!==null;
  if(latest){
   const fresh=session&&freshTrade(latest,time);
   const provider=latest.source||(fresh?(latest.stream?'Upstox live':'Upstox'):'Last Upstox');
   setStatus(provider+(session&&!fresh?' · Delayed':'')+' · '+(session?tradeTime(latest.time)+' ('+Math.max(0,Math.floor((time-latest.time)/1000))+'s)':'Market closed'),fresh&&latest.stream);
  }else if(quoteError)setStatus(quoteError);
  else if(!session)setStatus('Market closed');
 }
 async function poll(){
  showStatus();
  if(disposed||!ctx.valid()||document.hidden){stop?.();stop=null;return}
  const closed=liveBucket(now(),'m5')===null;
  if(closed){stop?.();stop=null;}
  if(connected&&!closed&&!stop)stop=openUpstoxFeed({symbol,onTick:tick=>update(tick,!tick.snapshot),onStatus:label=>{
   if(!disposed&&ctx.valid()&&!latest&&!quoteError)setStatus(label);
  }});
  const elapsed=performance.now();
  const pollMs=intraday?3000:5000;
  if(checking||elapsed+50<nextQuote||(!closed&&elapsed-lastStream<3000))return;
  nextQuote=elapsed+(closed?(latest?300000:60000):connected?pollMs:30000);
  checking=true;
  try{
   let tick;
   if(connected)tick=await D.api('upstox/quote?'+query);
   else{
    const resp=await D.api('quotes?'+new URLSearchParams({symbols:symbol,usage:'chart'}));
    const results=resp?.results||{};
    const normKey=String(symbol||'').trim().toUpperCase().replace(/^(?:NSE|BSE):/,'');
    const entry=results[symbol]||results[normKey]||Object.values(results)[0];
    const quote=entry?.data;
    if(!quote)throw Error(entry?.error||'Latest public quote unavailable');
    const observedAt=Number.isSafeInteger(resp?.observedAt)?resp.observedAt:Number.isSafeInteger(quote.observedAt)?quote.observedAt:Date.parse(resp?.serverTime||resp?.fetchedAt);
    const parsedTime=Date.parse(quote.timestamp);
    tick={
     price:quote.price,
     time:parsedTime,
     ...(Number.isSafeInteger(observedAt)?{observedAt}:{}),
     source:quote.source||'Public quote snapshot',
     publicSnapshot:true
    };
   }
   if(disposed||!ctx.valid())return;
   if(Number.isSafeInteger(tick.observedAt))serverClock={time:tick.observedAt,received:performance.now()};

   if((closed||performance.now()-lastStream>=3000)&&!update(tick,false,closed)&&!latest){
    quoteError=closed||!connected?'Quote delayed or unavailable · showing historical candles':'Upstox quote is stale · Last trade '+tradeTime(tick.time);
    showStatus();
   }
  }catch(err){
   nextQuote=performance.now()+(closed||!connected?(err.status===429?45000:25000):err.status===401||err.status===404?30000:err.status===429?15000:5000);
   if(err.status===401&&connected)connected=false;
   quoteError=!connected?(err?.message||'Public quote unavailable · showing historical close'):err.status===401?'Upstox session needs reconnecting in Data':err.status===404?'Upstox does not cover this symbol':(err?.message||'Upstox quote unavailable · retrying');
   showStatus();
  }finally{checking=false}
 }
 const onVisible=()=>{if(!document.hidden)poll();};
 D.api('upstox/status').then(status=>{connected=Boolean(status?.connected);}).catch(()=>{}).then(()=>{
  if(disposed||!ctx.valid())return;
  poll();
  clock=setInterval(poll,connected?2000:5000);
  document.addEventListener('visibilitychange',onVisible);
 });
 return ()=>{disposed=true;stop?.();clearInterval(clock);document.removeEventListener('visibilitychange',onVisible)};
}

async function intradayPanel(ctx,symbol,frame,range,benchmark){
 const target=ctx.root.querySelector('#pro-content');
 const query='intraday-history?'+new URLSearchParams({symbol,frame,range,benchmark});
 let dispose=null,stop=null,data=null,forming=null,rollover=null,historyClock=null,refreshing=false,referencePrice=null,request=0,research=null;
 const pending=new Map(),providerGaps=new Set();
 const release=()=>{dispose?.();dispose=null;stop?.();stop=null;clearTimeout(rollover);clearInterval(historyClock)};
 ctx.cleanup(release);
 function setStatus(label,live=false){
  const status=target.querySelector('#upstox-live-status');
  if(status&&status.textContent!==label){status.textContent=label;status.dataset.live=String(live);}
 }
 function renderChart(current,view){
  dispose?.();
  dispose=mountChart(target.querySelector('#pro-canvas'),current.chart,{symbol,frame,intraday:true,advanced:true,
   benchmark:current.benchmarkChart,benchmarkName:current.benchmarkSymbol,initialView:view,briefSlot:target.querySelector('[data-desk-brief]'),
   levelSlot:target.querySelector('[data-desk-levels]'),onInspect:bar=>research?.inspect(bar)});
  const evidence=target.querySelector('[data-research-context]');
  if(evidence){
   if(research&&view)research.update(current);
   else research=attachResearch(evidence,current,{symbol,frame,benchmark,jump:t=>dispose?.jump(t),valid:ctx.valid,cleanup:ctx.cleanup});
  }
  target.querySelector('#pro-canvas').addEventListener('equora-pivot',()=>research?.refresh());
  paintPending();
  dispose.setReferencePrice(referencePrice);
 }
 function paintPending(){
  dispose.setPendingBars([...pending.values()]);
  showDataStatus(target.querySelector('[data-history-status]'),data.quality,{forming:[...pending.values()].some(row=>!row.awaitingConfirmation)});
  const waiting=[...pending.values()].filter(row=>row.awaitingConfirmation).length;
  const volume=data.chart.at(-1)?.v;
  const quality=target.querySelector('[data-candle-quality]');
  const message=[
   num(data.chart.length,0)+' confirmed candles loaded',
   waiting?waiting+(waiting===1?' candle awaiting confirmation':' candles awaiting confirmation'):'',
   providerGaps.size?providerGaps.size+(providerGaps.size===1?' gap in provider history':' gaps in provider history'):'',
   Number.isFinite(volume)?'Confirmed candle volume: '+num(volume,0):'Confirmed candle volume unavailable',
   forming?.partialVolume&&Number.isFinite(forming.v)?'Forming volume: '+num(forming.v,0)+(forming.lastTick?' shares observed since first feed update':' shares reported so far'):'Forming volume unavailable',
   frame==='h4'?'Final session candle: 13:15–15:30 IST':frame==='h1'?'Final session candle: 15:15–15:30 IST':''
  ].filter(Boolean).join(' · ');
  if(quality.textContent!==message)quality.textContent=message;
 }
 function refreshClosed(manual=false){
  clearTimeout(rollover);
  const revision=request;
  rollover=setTimeout(async()=>{
   if(refreshing)return;
   refreshing=true;
   const button=manual?target.querySelector('#intraday-refresh'):null;
   if(button){button.disabled=true;button.textContent='Refreshing…'}
   try{
    const updated=await intradayDecorateOffload(query);
    if(!ctx.valid()||revision!==request)return;
    if(updated.asOf<data.asOf){paintPending();return;}
    const historyChanged=updated.asOf>data.asOf||updated.chart.length!==data.chart.length||
     ['o','h','l','c','v'].some(k=>updated.chart.at(-1)[k]!==data.chart.at(-1)[k]);
    const view=dispose.view();data=updated;
    target.querySelector('#intraday-asof').textContent=U.time(new Date(data.asOf).toISOString());
    const confirmed=new Set(data.chart.map(bar=>bar.t));
    for(const time of confirmed)providerGaps.delete(time);
    for(const [time] of pending){
     if(time>data.asOf)continue;
     if(!confirmed.has(time))providerGaps.add(time);
     pending.delete(time);
    }
    if(forming?.t<=data.asOf)forming=null;
    if(updated.forming&&updated.forming.t>data.asOf&&liveBucket(Date.now(),frame)===updated.forming.t){
     const row=updated.forming;
     forming=forming?.t===row.t&&forming.lastTick?
      {...forming,o:row.o,h:Math.max(row.h,forming.h),l:Math.min(row.l,forming.l),partialRange:false}:row;
     pending.set(forming.t,forming);
    }
    if(historyChanged)renderChart(data,view);else paintPending();
   }catch{showDataStatus(target.querySelector('[data-history-status]'),data?.quality,{refreshError:true})}finally{
    refreshing=false;
    if(button){button.disabled=false;button.textContent='Refresh candles'}
   }
  },manual?0:3500);
 }
 function applyTick(tick,time){
  if(!ctx.valid())return false;
  const staleGap=time-data.asOf>4*86400000;
  const lastDone=(data.chart||[]).findLast(b=>!b.partial&&Number.isFinite(b.c))||(data.chart||[]).at(-1);
  const priceDiverged=lastDone?.c>0&&Math.abs(tick.price/lastDone.c-1)>0.18;
  const tapeStrong=target.parentElement?.querySelector('#pro-tape-slot strong');
  const tapeSmall=target.parentElement?.querySelector('#pro-tape-slot small');
  if(tapeStrong)tapeStrong.textContent=num(tick.price,2);
  if(tapeSmall&&lastDone?.c>0&&!staleGap){
   const pctChg=(tick.price/lastDone.c-1)*100;
   tapeSmall.className=pctChg>=0?'positive':'negative';
   tapeSmall.textContent=(pctChg>=0?'+':'')+num(pctChg,2)+'% vs prev bar · '+frame;
  }
  if(staleGap||priceDiverged){
   setStatus('Intraday history ends '+U.time(new Date(data.asOf).toISOString())+' · live quote '+num(tick.price,2)+' (reconnect Upstox in Data or switch to 1D)',false);
   return true;
  }
  const next=tick.publicSnapshot?null:liveCandle(forming,tick,frame,time);
  if(next&&next.t>data.asOf){
   if(forming&&next.t>forming.t){
    pending.set(forming.t,{...forming,awaitingConfirmation:true});
    refreshClosed();
   }
   forming=next;pending.set(next.t,next);
   if(pending.size>96)pending.delete(pending.keys().next().value);
   paintPending();
  }
  referencePrice=tick.price;
  dispose.setReferencePrice(referencePrice);
  return true;
 }
 async function refresh(){
  const revision=++request;
  release();data=null;forming=null;referencePrice=null;research=null;pending.clear();providerGaps.clear();
  target.innerHTML=loading('Loading completed intraday candles…');
  try{
   const d=await intradayDecorateOffload(query);
   if(!ctx.valid()||revision!==request)return;
   data=d;
   const tapeSlot=target.parentElement?.querySelector('#pro-tape-slot');
   if(tapeSlot){
    const done=(d.chart||[]).filter(b=>!b.partial&&Number.isFinite(b.c));
    const lastBar=done.at(-1)||(d.chart||[]).at(-1),prevBar=done.at(-2);
    const chg=lastBar&&prevBar&&prevBar.c>0?((lastBar.c/prevBar.c)-1)*100:null;
    tapeSlot.innerHTML='<div class="pro-tape"><div><span class="pro-symbol">'+e(symbol)+'</span><strong>'+(lastBar?num(lastBar.c,2):'—')+'</strong>'+(Number.isFinite(chg)?'<small class="'+(chg>=0?'positive':'negative')+'">'+(chg>=0?'+':'')+num(chg,2)+'% vs prev bar · '+e(frame)+'</small>':'<small>'+e(frame)+' intraday</small>')+'</div><div class="quote-status"><small>Latest '+e(frame)+' candle · '+e(U.time(new Date(d.asOf).toISOString()))+'</small></div></div>';
   }
   target.innerHTML='<div class="pro-terminal-grid desk-grid"><section class="card pro-chart-card desk-chart" aria-label="Price chart">'+
    '<div id="pro-canvas"></div><div class="chart-candle-source intraday-source"><div>'+
    '<span>Last confirmed candle started <span id="intraday-asof">'+e(U.time(new Date(d.asOf).toISOString()))+'</span></span>'+
    '<small class="chart-feed-note"><span id="upstox-live-status">Checking live feed…</span></small><small data-candle-quality></small>'+
    '</div><button type="button" id="intraday-refresh">Refresh candles</button></div><div data-history-status></div></section>'+
    chartContextModules(watchlistCard(symbol,frame,range,benchmark))+
    '<div class="desk-evidence" data-research-context aria-hidden="true"></div></div>';
   bindChartLayout(target,target.querySelector('.desk-grid'));
   forming=d.forming&&liveBucket(Date.now(),frame)===d.forming.t?d.forming:null;
   if(forming)pending.set(forming.t,forming);
   renderChart(d);
   
   const refreshButton=target.querySelector('#intraday-refresh');
   refreshButton.onclick=()=>refreshClosed(true);
   stop=watchChartPrice(ctx,symbol,applyTick,setStatus,data.asOf);
   historyClock=setInterval(()=>{
    if(document.hidden)return;
    const bucket=liveBucket(Date.now(),frame);
    if(forming&&bucket!==forming.t&&!pending.get(forming.t)?.awaitingConfirmation){
     pending.set(forming.t,{...forming,awaitingConfirmation:true});paintPending();
    }
    if(!refreshing&&(D.isNseMarketWindow()||pending.size)&&(bucket!==null||pending.size))refreshClosed();
   },60000);
  }catch(err){
   if(!ctx.valid()||revision!==request||D.cancelled(err))return;
   target.innerHTML=error(err)+'<div class="actions"><button id="intraday-retry">Retry candles</button><a class="button" href="#connections">Open Data</a></div>';
   target.querySelector('#intraday-retry').onclick=refresh;
  }
 }
 await refresh();
}
export async function terminal(ctx){ctx.root.classList.add('pro-terminal-page');ctx.cleanup(()=>ctx.root.classList.remove('pro-terminal-page'));const params=new URLSearchParams(location.hash.split('?')[1]||''),symbol=params.get('symbol')||'RELIANCE',benchmarkSymbol=params.get('benchmark')||'NIFTY',frame=params.get('frame')||params.get('interval')||'daily',intraday=isIntraday(frame),choices=rangesFor(frame),range=choices.some(([key])=>key===params.get('range'))?params.get('range'):defaultRange(frame),asOf=params.get('asOf')||'',anchor=params.get('anchor')||'';let active=['chart','layouts','strength','season','regime'].includes(params.get('panel'))?params.get('panel'):'chart',data,chartDisposals=[],panelRevision=0;
ctx.root.innerHTML='<div class="desk-market-head"><div id="pro-tape-slot"><div class="pro-tape is-loading"><div><span class="pro-symbol">'+e(symbol)+'</span><strong>—</strong></div><div class="quote-status"><small>Loading latest bars…</small></div></div></div></div>'+chartControls(params,symbol,frame,range)+(intraday?'':'<details class="chart-replay-settings"><summary>Replay & anchor</summary><form id="pro-design" class="pro-design"><label>SYMBOL<input name="symbol" value="'+e(symbol)+'" maxlength="60" required></label><label>TIMEFRAME<select name="frame">'+historicalIntervals.map(([key,label])=>'<option value="'+key+'" '+(key===frame?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label>BENCHMARK<input name="benchmark" list="equora-benchmarks" maxlength="60" value="'+e(benchmarkSymbol)+'" required><datalist id="equora-benchmarks"><option value="NIFTY">Nifty 50</option><option value="NIFTY500">Nifty 500</option><option value="BANKNIFTY">Nifty Bank</option><option value="SENSEX">Sensex</option></datalist></label><label>HISTORY<select name="range">'+['1mo','3mo','6mo','1y','2y','3y','5y','10y','max'].map(x=>'<option '+(x===range?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>VWAP ANCHOR<input type="date" name="anchor" value="'+e(anchor)+'"></label><label>REPLAY THROUGH<input type="date" name="asOf" value="'+e(asOf)+'"></label><button class="primary">Apply</button><button type="button" id="pro-latest">Latest</button></form></details>')+'<div id="pro-content">'+loading(intraday?'Loading intraday candles…':'Loading research history…')+'</div>';
const instrument = ctx.root.querySelector('.desk-market-head');
if(ctx.chartHeading)instrument.prepend(ctx.chartHeading);
instrument.append(ctx.root.querySelector('.price-chart-toolbar'));
ctx.root.querySelector('#studio-interval').onchange=event=>{location.hash=event.target.selectedOptions[0].dataset.url;};
ctx.root.querySelector('#chart-range-select').onchange=event=>{
 const next=new URLSearchParams(params);
 next.set('symbol',symbol);next.set('pane','chart');next.set('frame',frame);next.set('range',event.target.value);
 location.hash='technicals?'+next;
};
const cycleWatch=e=>{
 if(!e.altKey||e.ctrlKey||e.metaKey||!['ArrowUp','ArrowDown'].includes(e.key)||e.target.closest('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return;
 const list=D.workspace.watchlist||[];
 if(!list.length)return;
 e.preventDefault();
 const i=list.indexOf(symbol),j=e.key==='ArrowDown'?i+1:i<0?list.length-1:i-1;
 const q=new URLSearchParams(params);q.set('symbol',list[(j+list.length)%list.length]);
 for(const k of ['anchor','eventAt','blueprint'])q.delete(k);
 location.hash='technicals?'+q;
};
 window.addEventListener('keydown',cycleWatch);ctx.cleanup(()=>window.removeEventListener('keydown',cycleWatch));
 if(intraday)return intradayPanel(ctx,symbol,frame,range,benchmarkSymbol);
const replaySettings=ctx.root.querySelector('.chart-replay-settings');
(ctx.root.querySelector('.instrument-action-popover')||ctx.root.querySelector('.price-chart-toolbar')).append(replaySettings);
ctx.root.querySelector('#pro-design').onsubmit=ev=>{ev.preventDefault();const p=new URLSearchParams(new FormData(ev.target));for(const k of [...p.keys()])if(!p.get(k))p.delete(k);p.set('panel',active);location.hash='technicals?'+p};button(ctx,'#pro-latest',()=>{params.delete('asOf');params.delete('anchor');params.set('symbol',symbol);params.set('frame',frame);params.set('range',range);location.hash='technicals?'+params});
ctx.cleanup(()=>chartDisposals.forEach(fn=>fn()));
const chartQuery=f=>'pro?'+new URLSearchParams({symbol,frame:f,range,benchmark:benchmarkSymbol,...(asOf?{asOf}:{preview:'1'}),...(anchor?{anchor}:{})});
try{
 data=await proBuildOffload(chartQuery(frame),anchor||null);
 if(!ctx.valid())return;
 let last,previous,reg,partial,lastConfirmed,mountedChart=null,refreshing=false;
 function readLatest(){
  last=data.chart.at(-1);previous=data.chart.at(-2);reg=data.regime;
  partial=last.candle?last.candle.finalized!==true:openPeriod(last.t,frame,asOf)||(frame==='daily'&&beforeDailyClose(last.t));
  lastConfirmed=partial?previous:last;
 }
 readLatest();
 const candleStatus=()=>{
  const shown=data.forming||last;
  const stale=data.freshness?.expectedSession>data.freshness?.confirmedSession;
  const label=(data.replay?'Replay through ':data.forming||partial?'Forming candle · ':'Last candle · ')+date(shown.t);
  return stale?label+' · '+data.freshness.expectedSession+' close pending':label;
 };
 function mountHistory(host,packet,options){
  const confirmed=packet.forming?.replacesLast?packet.chart.slice(0,-1):packet.chart;
  const chart=mountChart(host,confirmed,options);
  chart.setPendingBars(packet.forming?[packet.forming]:[]);
  return chart;
 }
ctx.root.querySelector('#pro-content').innerHTML='<div id="pro-panel"></div>';
const toolbarRight=ctx.root.querySelector('.price-chart-toolbar .toolbar-right-slot')||ctx.root.querySelector('.price-chart-toolbar');
toolbarRight.insertAdjacentHTML('afterbegin','<details class="desk-research-picker"><summary>Views</summary>'+tabs(active)+'</details>');
ctx.root.querySelector('.desk-market-head').after(Object.assign(document.createElement('nav'),{className:'studio-subnav-bar',innerHTML:tabs(active)}));
const methodology=document.createElement('p');
methodology.className='pro-source';
methodology.textContent=data.source+' · '+data.basis+' · '+data.adjustment+' Chart overlays use provider OHLC. Anchored VWAP is a typical-price × volume approximation at the selected frame, not tick VWAP; missing volume invalidates the cumulative result. Weekly/monthly last buckets may be incomplete.'+(data.replay?' Replay truncates chart diagnostics only; other app pages use latest available data. Provider history can contain later corporate-action revisions.':'');
const tape=document.createElement('div');
tape.className='pro-tape';
tape.innerHTML='<div><span class="pro-symbol">'+e(symbol)+'</span><strong>'+money(last.c)+'</strong><span class="'+U.tone(previous?last.c-previous.c:null)+'">'+pct(previous?(last.c/previous.c-1)*100:null)+' <small class="tape-frame-note">vs prior '+e(frame==='semiannual'?'6m':frame)+'</small></span></div><span>'+'<strong>'+e(data.source)+'</strong> <small data-current-quote>Checking live status…</small> <small>· through '+e(date(data.asOf))+' · '+(partial?(last.candle?.finalized===null?'Latest candle completion unknown':'Forming '+e(frame==='semiannual'?'6-month':frame)+' candle'):'Historical bars')+'</small><small data-candle-quality>Last confirmed candle: '+e(lastConfirmed?date(lastConfirmed.t):'Unavailable')+' · '+(Number.isFinite(lastConfirmed?.v)?'Confirmed candle volume: '+e(num(lastConfirmed.v,0)):'Confirmed candle volume unavailable')+(data.replay?'':' · Forming candles are provisional')+''+'</small>'+(data.replay?' <b class="pro-replay-badge">REPLAY</b>':'')+'</span><button id="pro-export" class="quiet">Export dataset</button>';
const audit=document.createElement('details');
audit.className='quote-audit';
audit.innerHTML='<summary>Data info</summary><div class="quote-audit-body"></div>';
const auditBody=audit.lastElementChild;
const [, source, exportButton]=tape.children;
auditBody.append(source,exportButton);
const dataStatus=document.createElement('div');
auditBody.append(dataStatus,methodology);
showDataStatus(dataStatus,data.quality,{forming:Boolean(data.forming)});
const latest=document.createElement('span');
latest.className='quote-asof';
latest.textContent=candleStatus();
const quoteStatus=document.createElement('div');
quoteStatus.className='quote-status';
quoteStatus.append(latest,auditBody.querySelector('[data-current-quote]'));
const refreshControl=document.createElement('button'),refreshStatus=document.createElement('small');
refreshControl.type='button';refreshControl.className='quiet pro-refresh-btn';refreshControl.innerHTML='↻ <span class="qa-lbl-wide">Refresh</span>';refreshControl.setAttribute('aria-label','Refresh candles');refreshControl.title='Refresh candles';
refreshStatus.setAttribute('role','status');
if(!data.replay)quoteStatus.append(refreshControl,refreshStatus);
tape.append(quoteStatus,audit);
const tapeSlot=ctx.root.querySelector('#pro-tape-slot');
if(tapeSlot)tapeSlot.replaceWith(tape);else ctx.root.prepend(tape);

button(ctx,'#pro-export',()=>U.download(symbol+'-research-'+date(data.asOf)+'.json',data));
const panel=ctx.root.querySelector('#pro-panel');async function paint(view){const viewRevision=++panelRevision;mountedChart=null;chartDisposals.forEach(fn=>fn());chartDisposals=[];ctx.root.querySelectorAll('[data-pro-panel]').forEach(el=>{el.classList.toggle('active',el.dataset.proPanel===active);el.setAttribute('aria-pressed',String(el.dataset.proPanel===active))});
const researchView=ctx.root.querySelector('.desk-research-picker summary');
researchView.textContent=active==='chart'?'Views':ctx.root.querySelector('[data-pro-panel].active').textContent;
ctx.root.querySelector('[data-chart-research-toggle]').hidden=active!=='chart';
if(active==='chart'){
 const viewMenu = '<details class="chart-tool-menu chart-view-menu"><summary>View</summary><div>'+
  '<button id="pro-toggle-context">Move context beside chart</button>'+
  '<button id="replay-back">Replay previous session</button><button id="replay-next">Replay next session</button>'+
  '<button id="pro-save-layout">Save indicators</button>'+
  '<a href="#compounders?'+new URLSearchParams({view:'dossier',symbol})+'">Compounders (&gt;1Y)</a>'+
  '<a href="#breakout-radar?'+new URLSearchParams({symbol})+'">Breakout &amp; pullback</a>'+
  '<a href="#fundamentals?'+new URLSearchParams({symbol})+'">Company fundamentals</a>'+
  '<a href="#business?'+new URLSearchParams({symbol})+'">Filings &amp; peers</a>'+
  '</div></details>';
 const studies = '<div class="desk-module pro-study-disclosure">'+
  '<section class="inspector-section"><h3>Timeframe alignment</h3>'+mtf(data.multiFrame)+'</section>'+
  '<section class="inspector-section"><h3>Volatility regime</h3><div class="inspector-kpi-row"><div><small>Percentile</small><strong>'+num(reg.percentile,0)+'/100</strong></div><div><small>Annualised Vol</small><strong>'+num(reg.current?.vol,1)+'%</strong></div><div><small>Trend</small><span class="pill">'+e(reg.current?.trend||'Unclassified')+'</span></div></div></section>'+
  '<section class="inspector-section"><h3>Regression context</h3><div class="pro-mini-pair"><span>63-bar fit R²</span><strong>'+
  num(data.regression?.r2,3)+'</strong></div><div class="pro-mini-pair"><span>Session slope</span><strong>'+
  pct(data.regression?.sessionGrowth)+'</strong></div><p class="small muted">Residual bands describe the fitted window. They do not forecast the next price.</p></section></div>';
 panel.innerHTML='<div class="pro-terminal-grid desk-grid"><section class="card pro-chart-card desk-chart" aria-label="Price chart">'+
  viewMenu+'<div id="pro-canvas"></div></section>'+
  chartContextModules(watchlistCard(symbol,frame,range,benchmarkSymbol),studies)+
  '<div class="desk-evidence" data-research-context aria-hidden="true"></div></div>';
 const grid=panel.querySelector('.desk-grid');
 const selectLayout=bindChartLayout(ctx.root,grid);


 button(ctx,'#pro-toggle-context',()=>{
  selectLayout(grid.classList.contains('room-chart-focus')?'grid':'focus');
  panel.querySelector('.chart-view-menu').open=false;
 });
 let research;
 const mounted=mountHistory(panel.querySelector('#pro-canvas'),data,{
  symbol,benchmark:data.benchmarkChart,advanced:true,frame,benchmarkName:benchmarkSymbol,
  briefSlot:panel.querySelector('[data-desk-brief]'),levelSlot:panel.querySelector('[data-desk-levels]'),
  chartActions:panel.querySelector('.chart-view-menu'),initialView:view,onInspect:bar=>research?.inspect(bar)
 });
mountedChart=mounted;
research=attachResearch(panel.querySelector('[data-research-context]'),data,{symbol,frame,benchmark:benchmarkSymbol,asOf,jump:t=>mounted.jump(t),valid:()=>ctx.valid()&&active==='chart'&&viewRevision===panelRevision,cleanup:ctx.cleanup});
panel.querySelector('#pro-canvas').addEventListener('equora-pivot',()=>research?.refresh());
chartDisposals.push(mounted);
if(!data.replay){
 const label=ctx.root.querySelector('[data-current-quote]');
 const tapePrice=ctx.root.querySelector('.pro-tape > div > strong');
 const tapeReturn=tapePrice.nextElementSibling;
 const stop=watchChartPrice(ctx,symbol,tick=>{
  mounted.setReferencePrice(tick.price);
  tapePrice.textContent=money(tick.price);
  const baseline=frame==='daily'&&marketDay(tick.time)>marketDay(last.t)?last:previous;
  if(baseline?.c>0){
   const change=(tick.price/baseline.c-1)*100;
   tapeReturn.className=U.tone(change);
   tapeReturn.firstChild.textContent=pct(change)+' ';
  }
  return true;
 },(status,live)=>{
  label.textContent=status;label.dataset.live=String(live);
 },last.t,{intraday:false});
 chartDisposals.push(()=>{stop();label.textContent='';tapePrice.textContent=money(last.c);
  tapeReturn.className=U.tone(previous?last.c-previous.c:null);
  tapeReturn.firstChild.textContent=pct(previous?(last.c/previous.c-1)*100:null)+' ';
 });
}
const step=delta=>{const current=date(data.asOf),i=data.calendar.indexOf(current),next=data.calendar[Math.max(0,Math.min(data.calendar.length-1,i+delta))];const p=new URLSearchParams(params);p.set('symbol',symbol);p.set('range',range);p.set('frame',frame);p.set('asOf',next);if(anchor&&anchor>next)p.delete('anchor');location.hash='technicals?'+p};button(ctx,'#replay-back',()=>step(-1));button(ctx,'#replay-next',()=>step(1));button(ctx,'#pro-save-layout',()=>{const choices={_structureVersion:2};panel.querySelectorAll('[data-overlay]').forEach(x=>choices[x.dataset.overlay]=x.checked);const sec=panel.querySelector('[data-secondary-levels]');if(sec)choices._secondarySwingLevels=sec.checked;const lowers=[...panel.querySelectorAll('[data-oscillator]')].map(x=>x.value||'none');choices._oscillator=lowers[0]||'rsi';choices._oscillator2=lowers[1]||'none';choices._oscillator3=lowers[2]||'none';choices._oscillator4=lowers[3]||'none';try{const raw=JSON.stringify(choices);localStorage.setItem('aether:chart-template:'+frame,raw);localStorage.setItem('aether:chart-template',raw);toast('Indicator template saved for future '+frame+' charts.');}catch{toast('Could not save indicator template in this browser.')}});
}else if(active==='layouts'){const linkGroup=new Set();panel.innerHTML='<div class="actions mc-view"><button data-layout="grid" aria-pressed="true">Grid</button><button data-layout="stack" aria-pressed="false">Stack</button><button data-layout="focus" aria-pressed="false">Large daily</button></div><div class="pro-multichart" data-layout-mode="grid">'+['daily','weekly','monthly'].map(f=>card(f.toUpperCase()+' · '+symbol,'<div id="multi-'+f+'">'+loading()+'</div>')).join('')+'</div>'+note('Daily, weekly and monthly charts share the same symbol, history and replay cutoff. Hover to link dates across visible bars. Pan and zoom remain independent. Final weekly/monthly buckets may be partial.');const multi=panel.querySelector('.pro-multichart')
  for(const btn of panel.querySelectorAll('[data-layout]'))btn.onclick=()=>{
    multi.dataset.layoutMode=btn.dataset.layout
    for(const b of panel.querySelectorAll('[data-layout]'))b.setAttribute('aria-pressed',String(b===btn))
    window.dispatchEvent(new Event('resize'))
  }
  await Promise.all(['daily','weekly','monthly'].map(async f=>{try{const d=f===frame?data:await proBuildOffload(chartQuery(f),anchor||null);if(!ctx.valid()||active!=='layouts'||viewRevision!==panelRevision)return;chartDisposals.push(mountHistory(panel.querySelector('#multi-'+f),d,{linkGroup,symbol:symbol+' '+f,benchmark:d.benchmarkChart,advanced:true,frame:f,benchmarkName:benchmarkSymbol}));}catch(err){if(ctx.valid()&&active==='layouts'&&viewRevision===panelRevision)panel.querySelector('#multi-'+f).innerHTML=error(err)}}));
}else if(active==='signals'){
 const {enrichIndicators}=await import('/indicator-library.js');
 const rows=enrichIndicators(data.chart);
 const b=rows.at(-1)||{},prev=rows.at(-2)||{};
 const atr=Number.isFinite(b.atr)?b.atr:(b.c||100)*0.018;
 const close=b.c||0;
 const mtfDaily=data.multiFrame?.find(x=>x.frame==='daily'||x.frame==='1D')||data.multiFrame?.[0];
 const mtfWeekly=data.multiFrame?.find(x=>x.frame==='weekly'||x.frame==='1W');
 // 4 Quantitative Confluence Pillars (0-25 pts each -> 0-100 Total Edge Score)
 const trendPts=(b.ema20>b.ema50?8:0)+(b.c>b.ema200?6:0)+(b.linRegSlope>0?6:0)+(b.linRegR2>=50?5:b.linRegR2>=25?2:0);
 const leadPts=(b.elderRegime===1?8:b.elderRegime===0?4:0)+(b.ttmMom>0?7:0)+(b.diPlus14>b.diMinus14&&b.adx>=20?5:b.diPlus14>b.diMinus14?3:0)+(b.rsi>=50&&b.rsi<=72?5:b.rsi>=42&&b.rsi<50?2:0);
 const flowPts=(b.cvd>0?10:0)+(b.obvStrict>b.obvEma20?9:0)+(b.cmf>0.05?6:b.cmf>0?3:0);
 const rsRow=(data.relative?.momentum||[]).find(x=>x.sessions===63||x.sessions===60)||data.relative?.momentum?.at(-1);
 const rsExcess=rsRow?.excess??null;
 const rsPts=(rsExcess>5?15:rsExcess>0?10:rsExcess>-3?5:0)+(b.rvolStudy>=1.3&&b.c>prev.c?10:b.rvolStudy>=1.0?5:2);
 const edgeScore=Math.max(0,Math.min(100,Math.round(trendPts+leadPts+flowPts+rsPts)));
 const edgeVerdict=edgeScore>=72?'High-Conviction Institutional Tailwind':edgeScore>=52?'Constructive / Selective Long Bias':edgeScore>=36?'Neutral / Range-Bound Consolidation':'Weak / Defensive Regime';
 const edgeTone=edgeScore>=72?'positive':edgeScore>=52?'':edgeScore>=36?'muted':'negative';
 const events=rows.filter(x=>x.divergence).slice(-12).reverse();
 const mtfHtml=(data.multiFrame||[]).map(x=>[x.frame.toUpperCase(),money(x.close),num(x.rsi,1),num(x.adx,1),num(x.atrPercent,1)+'%',x.above+'/'+x.known+' EMA']);
 const slPx=close>0?close-1.6*atr:null,t1Px=close>0?close+2.4*atr:null,t2Px=close>0?close+3.8*atr:null;

 panel.innerHTML=
  '<div class="pro-metrics">'+
   U.metric('Quant Edge Score',edgeScore+' / 100',edgeVerdict,edgeTone)+
   U.metric('Trend Quality (20D R²)',(Number.isFinite(b.linRegR2)?num(b.linRegR2,0)+'%':'—'),(Number.isFinite(b.linRegSlope)?(b.linRegSlope>=0?'+':'')+num(b.linRegSlope,1)+'% slope · ':'')+(b.ema20>b.ema50?'EMA20 > EMA50':'EMA20 < EMA50'),b.linRegSlope>=0&&b.linRegR2>=50?'positive':'muted')+
   U.metric('Orderflow & OBV Bias',b.cvd>=0&&b.obvStrict>=b.obvEma20?'Net Accumulation':b.cvd<0&&b.obvStrict<b.obvEma20?'Net Distribution':'Mixed Rotation','20D CVD '+(b.cvd>=0?'+':'−')+' · OBV '+(b.obvStrict>=b.obvEma20?'> 20EMA':'< 20EMA'),b.cvd>=0&&b.obvStrict>=b.obvEma20?'positive':b.cvd<0?'negative':'muted')+
   U.metric('Leading Timing (TTM / Elder)',b.elderRegime===1?'Bull Ignition':b.elderRegime===-1?'Bear Impulse':'Transition',(b.ttmSqueezeOn?'COILING SQUEEZE · ':'Squeeze Free · ')+'TTM Mom '+(b.ttmMom>=0?'+':'')+num(b.ttmMom,2)+'%',b.elderRegime===1?'positive':b.elderRegime===-1?'negative':'muted')+
  '</div>'+
  '<div class="actions section" style="gap:8px;flex-wrap:wrap"><a class="button primary" href="#business?'+new URLSearchParams({symbol})+'">Company filings ↗</a><a class="button" href="#fundamentals?'+new URLSearchParams({symbol})+'">Institutional Fundamentals ↗</a></div>'+
  '<div class="pro-two pro-section">'+
   card('4-PILLAR CONFLUENCE MATRIX',table(['Pillar','Signal State','Measured Reading','Points'],[
    ['Trend & Reg Slope',b.ema20>b.ema50&&b.c>b.ema200?'Stage-2 Ordered':'Transition / Mixed','R² '+num(b.linRegR2,0)+'% · Slope '+pct(b.linRegSlope),trendPts+' / 25'],
    ['Leading Momentum',b.elderRegime===1?'Elder Bull Impulse':b.elderRegime===-1?'Elder Bear':'Neutral','TTM '+num(b.ttmMom,2)+'% · ADX '+num(b.adx,1)+' (+DI '+num(b.diPlus14,0)+'/−DI '+num(b.diMinus14,0)+')',leadPts+' / 25'],
    ['Volume Absorption',b.obvStrict>b.obvEma20?'OBV Above 20EMA':'OBV Below 20EMA','20D CVD '+(b.cvd>=0?'Positive':'Negative')+' · CMF '+num(b.cmf,2),flowPts+' / 25'],
    ['Relative Strength',rsExcess>0?'Outperforming '+benchmarkSymbol:'Lagging '+benchmarkSymbol,'Excess '+(rsExcess!=null?pct(rsExcess):'—')+' · RVOL '+num(b.rvolStudy,2)+'×',rsPts+' / 25']
   ]),'Causal bar confluence through latest session')+
   card('ATR RISK & MTF ALIGNMENT',
    '<div class="table-wrap" style="margin-bottom:10px"><table><tbody>'+
    '<tr><td>Reference Price (Last Close)</td><td class="num"><b>'+money(close)+'</b></td><td class="small muted">14D ATR: '+money(atr)+' ('+num(b.atrPercent,2)+'%)</td></tr>'+
    '<tr><td>Swing Low AVWAP / Swing High AVWAP</td><td class="num">'+money(b.avwapLow)+' / '+money(b.avwapHigh)+'</td><td class="small muted">Auto-anchored institutional VWAP bounds</td></tr>'+
    '<tr><td>Structural Stop Zone (−1.6×ATR)</td><td class="num negative"><b>'+money(slPx)+'</b></td><td class="small muted">−'+num(1.6*b.atrPercent,2)+'% volatility cushion</td></tr>'+
    '<tr><td>Reward Levels (+2.4× / +3.8×ATR)</td><td class="num positive"><b>'+money(t1Px)+' / '+money(t2Px)+'</b></td><td class="small positive">1.5×R / 2.4×R asymmetric targets</td></tr>'+
    '</tbody></table></div>'+
    table(['Frame','Close','RSI 14','ADX 14','ATR %','EMA Stack'],mtfHtml),'Auto-computed volatility levels & MTF state')+
  '</div>'+
  '<div class="section">'+card('CONFIRMED PIVOT DIVERGENCES & SQUEEZE LOG',events.length?table(['Confirmed On','Pivot Date','Divergence Pattern'],events.map(x=>[date(x.t),date(x.divergence.pivotAt),x.divergence.type])):U.empty('No confirmed 3-bar pivot RSI divergences in this window.'),'Zero look-ahead · confirmed after 3 right-hand bars')+'</div>';
}else if(active==='validation'){await renderSignalResearch(panel,{symbol,benchmark:benchmarkSymbol,asOf,valid:()=>ctx.valid()&&active==='validation'&&viewRevision===panelRevision});
}else if(active==='strength'){const r=data.relative;panel.innerHTML=card('PERFORMANCE VS '+benchmarkSymbol,multiLine([{symbol,rows:r.rows.map(x=>({t:x.t,value:x.stock}))},{symbol:benchmarkSymbol,rows:r.rows.map(x=>({t:x.t,value:x.benchmark}))}],'Date-aligned performance rebased to 100'),'Common observations')+'<div class="pro-two pro-section">'+card('RELATIVE-STRENGTH RATIO',multiLine([{symbol:symbol+' / '+benchmarkSymbol,rows:r.rows.map(x=>({t:x.t,value:x.ratio}))}],'Stock to '+benchmarkSymbol+' relative strength rebased to 100'),'Rising means relative outperformance')+card('HORIZON COMPARISON',table(['Sessions',symbol,benchmarkSymbol,'Excess · pp'],(r.momentum||[]).map(x=>[x.sessions,pct(x.stock),pct(x.benchmark),pct(x.excess)])),'Arithmetic return difference')+'</div>'+note('Relative strength measures historical outperformance; it does not imply lower risk or future excess returns. Stock basis: '+r.basis+'; benchmark: '+r.benchmarkBasis+'.');
}else if(active==='season'){panel.innerHTML=season(data.seasonality);
}else{panel.innerHTML='<div class="pro-metrics">'+U.metric('Trailing volatility',num(reg.current?.vol,1)+'%','63-session log-return estimate')+U.metric('History percentile',num(reg.percentile,0)+'%','Relative to this selected history')+U.metric('Daily trend',reg.current?.trend||'Unclassified','Close relative to daily EMA200')+'</div>'+card('VOLATILITY HISTORY',multiLine([{symbol:'Annualised volatility %',rows:reg.rows.map(x=>({t:x.t,value:x.vol}))}],'Trailing volatility history'),'252-session annualisation assumption')+'<div class="pro-section">'+card('MULTI-TIMEFRAME DIAGNOSTICS',table(['Frame','Bars','Close','RSI14','ADX14','ATR %','Above EMA / known'],data.multiFrame.map(x=>[x.frame,x.bars,money(x.close),num(x.rsi,1),num(x.adx,1),num(x.atrPercent,1),x.above+'/'+x.known])))+'</div>'+note(reg.description+' Weekly/monthly final buckets may be incomplete; related trend indicators are not independent votes.',true)}
}
ctx.root.querySelectorAll('[data-pro-panel]').forEach(el=>el.onclick=()=>{const det=el.closest('details');if(det)det.open=false;active=el.dataset.proPanel;const view=new URLSearchParams(location.hash.split('?')[1]||'');view.set('panel',active);history.replaceState(history.state,'','#technicals?'+view);paint().catch(err=>{if(ctx.valid())panel.innerHTML=error(err)})});await paint();
async function refreshHistory(manual=false){
 if(refreshing||!ctx.valid()||(!manual&&(document.hidden||active!=='chart')))return;
 if(!manual&&!D.isNseMarketWindow()&&data.freshness?.confirmedSession&&data.freshness?.expectedSession&&data.freshness.confirmedSession>=data.freshness.expectedSession)return;
 refreshing=true;refreshControl.disabled=true;
 if(manual)refreshStatus.textContent='Refreshing…';
 try{
  const updated=await proBuildOffload(chartQuery(frame),anchor||null);
  if(!ctx.valid())return;
  if(updated.asOf<data.asOf){
   refreshStatus.textContent='Latest check returned older candles. Chart retained.';
   return;
  }
  const old=data.chart.at(-1),next=updated.chart.at(-1);
  const historyChanged=updated.asOf!==data.asOf||data.chart.length!==updated.chart.length||
   Boolean(data.forming?.replacesLast)!==Boolean(updated.forming?.replacesLast)||
   ['o','h','l','c','v'].some(k=>old[k]!==next[k])||old.candle?.finalized!==next.candle?.finalized;
  const view=mountedChart?.view();
  data=updated;readLatest();
  latest.textContent=candleStatus();
  showDataStatus(dataStatus,data.quality,{forming:Boolean(data.forming)});
  auditBody.querySelector('[data-candle-quality]').textContent='Last confirmed candle: '+(lastConfirmed?date(lastConfirmed.t):'Unavailable')+
   (Number.isFinite(lastConfirmed?.v)?' · Volume '+num(lastConfirmed.v,0):' · Volume unavailable');
  if(historyChanged||manual&&active!=='chart'){
   tape.querySelector('div > strong').textContent=money(last.c);
   await paint(view);
  }else mountedChart?.setPendingBars(data.forming?[data.forming]:[]);
  refreshStatus.textContent=manual?'Checked just now.':'';
 }catch(err){
  if(ctx.valid()&&!D.cancelled(err))refreshStatus.textContent='Refresh unavailable. Showing last loaded candles.';
 }finally{refreshing=false;refreshControl.disabled=false;}
}
if(!data.replay){
 refreshControl.onclick=()=>refreshHistory(true);
 const timer=setInterval(()=>refreshHistory(),90000);
 let lastVis=0;
 const onVisible=()=>{if(!document.hidden&&Date.now()-lastVis>=60000){lastVis=Date.now();refreshHistory();}};
 document.addEventListener('visibilitychange',onVisible);
 ctx.cleanup(()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);});
}
}catch(err){if(ctx.valid()&&!D.cancelled(err)){const box=ctx.root.querySelector('#pro-content');box.innerHTML=error(err)+'<button type="button">Retry chart</button>';box.querySelector('button').onclick=()=>{if(ctx.valid())terminal(ctx)}}}}
export async function compare(ctx){const p=new URLSearchParams(location.hash.split('?')[1]||''),symbols=p.get('symbols')||'RELIANCE,TCS,INFY,HDFCBANK,ITC',range=p.get('range')||'2y';ctx.root.innerHTML=heading('Comparison lab','Date-aligned performance, risk and co-movement across your research shortlist.','<a class="button" href="#screener">Discover candidates ↗</a>')+'<form id="peer-form" class="pro-peer-form"><label>SYMBOLS · 2 TO 8<input name="symbols" value="'+e(symbols)+'" required></label><label>HISTORY<select name="range">'+['1y','2y','5y','10y'].map(x=>'<option '+(x===range?'selected':'')+'>'+x+'</option>').join('')+'</select></label><button class="primary">Compare</button><button type="button" id="peer-export" disabled>Export</button></form><div id="peer-results">'+loading('Aligning prices and calculating pairwise returns…')+'</div>';const fundamentals=document.createElement('section');fundamentals.className='section';ctx.root.append(fundamentals);Original.peerBoard({...ctx,root:fundamentals});ctx.root.querySelector('#peer-form').onsubmit=ev=>{ev.preventDefault();location.hash='compare?'+new URLSearchParams(new FormData(ev.target))};try{const d=await D.api('peers?'+new URLSearchParams({symbols,range}));if(!ctx.valid())return;ctx.root.querySelector('#peer-results').innerHTML=card('NORMALISED PERFORMANCE',multiLine(d.series,'Peer performance rebased to 100'),d.commonObservations+' common observations')+'<div class="pro-two pro-section">'+card('RETURN CORRELATION',table(['Pair',...d.series.map(x=>x.symbol)],d.correlations.map(row=>[row.symbol,...row.values.map(x=>raw('<span class="pro-correlation '+(x.value==null?'':x.value>=0?'up':'down')+'" style="--heat:'+Math.min(.8,.08+Math.abs(x.value||0)*.6)+'" title="'+x.n+' paired intervals">'+num(x.value,2)+'<small>n='+x.n+'</small></span>'))])),'Pearson correlation of aligned log returns')+card('RISK / MOMENTUM SNAPSHOT',table(['Symbol','3M return','Volatility','Max drawdown'],d.series.map(x=>[U.symLink(x.symbol),pct(x.metrics.return3m),pct(x.metrics.volatility),pct(x.metrics.maxDrawdown)])),'Own available histories')+'</div>'+note(d.method,true)+(d.errors.length?note('Unavailable symbols: '+d.errors.map(x=>x.symbol+' — '+x.error).join('; '),true):'')+'<div class="pro-source">'+d.series.map(x=>e(x.symbol+': '+x.source+' · '+x.basis)).join('<br>')+'</div>';const ex=ctx.root.querySelector('#peer-export');ex.disabled=false;ex.onclick=()=>U.download('aether-peer-comparison.json',d)}catch(err){if(ctx.valid())ctx.root.querySelector('#peer-results').innerHTML=error(err)}}
export async function market(ctx){const names=['RELIANCE','TCS','INFY','HDFCBANK','ICICIBANK','ITC','LT','SUNPHARMA'];ctx.root.innerHTML=heading('Market workspace','Eight selected NSE stocks at a glance. Open a symbol to inspect the evidence.','<a class="button" href="#compare">Comparison lab</a><a class="button primary" href="#screener?preset=compounder">Find compounders ↗</a>')+'<div id="market-tape" class="pro-index-tape">'+loading()+'</div><div class="pro-home-grid"><section><div id="market-map">'+loading('Calculating basket momentum…')+'</div><div class="pro-section" id="market-performance"></div></section><aside><section class="card pad"><div class="pro-eyebrow">RESEARCH WORKFLOW</div><h2>Start with a question.</h2><div class="pro-workflow"><a href="#research"><b>01 / CHART</b><span>Trend, participation & timeframes ↗</span></a><a href="#compare"><b>02 / COMPARE</b><span>Relative strength & diversification ↗</span></a><a href="#screener"><b>03 / DISCOVER</b><span>Condition-led screening ↗</span></a><a href="#study"><b>04 / VALIDATE</b><span>Holdout evidence & uncertainty ↗</span></a></div></section><section class="card pad pro-section"><div class="metric-label">YOUR WORKSPACE</div><div class="pro-mini-pair"><span>Watchlist symbols</span><strong>'+D.workspace.watchlist.length+'</strong></div><div class="pro-mini-pair"><span>Research records</span><strong>'+(D.workspace.studies?.length||0)+'</strong></div><a class="pro-inline" href="#journal">Open saved research ↗</a></section>'+note('This is an eight-stock research basket, not an exchange-wide heatmap. Data is public snapshots; no broker account is required.')+'</aside></div>';
const tape=D.api('quotes?symbols=NIFTY,SENSEX,BANKNIFTY,INDIA_VIX').then(d=>{if(!ctx.valid())return;ctx.root.querySelector('#market-tape').innerHTML=Object.entries(d.results).map(([s,r])=>'<a href="#technicals?symbol='+encodeURIComponent(s)+'"><span>'+e(s)+'</span><strong>'+num(r.data?.price)+'</strong><small class="'+U.tone(r.data?.pct)+'">'+pct(r.data?.pct)+'</small><em>'+e(r.ok?time(r.data.timestamp):r.error)+'</em></a>').join('')}).catch(err=>{if(ctx.valid())ctx.root.querySelector('#market-tape').innerHTML=error(err)});
try{const d=await D.api('peers?symbols='+names.join(',')+'&range=1y');if(!ctx.valid())return;ctx.root.querySelector('#market-map').innerHTML=card('BASKET MOMENTUM','<div class="pro-market-map">'+d.series.filter(x=>Number.isFinite(x.metrics?.return3m)).map(x=>'<a class="'+(x.metrics.return3m>=0?'up':'down')+'" href="#technicals?symbol='+encodeURIComponent(x.symbol)+'" style="--heat:'+Math.min(.7,.08+Math.abs(x.metrics.return3m||0)/70)+'"><span>'+e(x.symbol)+'</span><strong>'+pct(x.metrics.return3m)+'</strong><small>3-month return</small></a>').join('')+'</div>','8-stock sample · click to research');ctx.root.querySelector('#market-performance').innerHTML=card('RELATIVE PERFORMANCE',multiLine(d.series,'Research basket normalised performance'),'Common observed closes rebased to 100')}catch(err){if(ctx.valid())ctx.root.querySelector('#market-map').innerHTML=error(err)}await tape;}
