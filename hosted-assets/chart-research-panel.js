import {stockFlowDesk} from '/stock-flow-desk.js';
import * as D from '/data.js';
import {proBuildOffload,intradayDecorateOffload} from '/compute-client.js';
import {esc,num,loading,error,table} from '/ui.js';
import {structureEvidence,eventStudy,simulate,version} from '/technical-research.js';
import {listEvidence,saveEvidence,deleteEvidence} from '/signal-evidence-store.js';
const date=t=>Number.isFinite(t)?new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(t):'Unknown';
const intervals=[['weekly','Weekly'],['daily','Daily'],['h4','4 hours'],['h1','1 hour'],['m30','30 minutes']];
const types=['BOS ↑','CHoCH ↑','HL','Sweep PDL','Sweep PWL','Sweep EQL','FVG retest ↑','BOS ↑ with RVOL ≥ 2'];
function pivotWidth(){try{const p=Number(localStorage.getItem('equora:swing-width'));return [2,3,5].includes(p)?p:3}catch{return 3}}
export function attachResearch(host,data,{symbol,frame,benchmark,jump,asOf='',valid=()=>host.isConnected,cleanup=null}){
 if(!host)return;
 host.innerHTML='<details class="chart-data-status chart-research-context inspector-card" open><summary>Selected candle &amp; evidence</summary><div data-inspected></div><div data-setup-evidence></div></details>'+
  '<details class="chart-data-status inspector-card" data-open-on-select><summary>Timeframe structure</summary><div data-timeframes></div></details>'+
  '<details class="chart-data-status inspector-card" open><summary>Technical event timeline</summary><div data-events></div></details>';
 const desk=document.createElement('div');host.prepend(desk);
 const updateDesk=stockFlowDesk(desk,{symbol,asOf,cleanup},data.chart);
 const setup=host.querySelector('[data-setup-evidence]'),eventsHost=host.querySelector('[data-events]'),inspect=host.querySelector('[data-inspected]');
 const inspector=host.closest('.desk-grid')?.querySelector('.folio-inspector');
 if(inspector){
  const place=(control,destination)=>inspector.querySelector(destination).append(host.querySelector(control).closest('details'));
  place('[data-levels]','[data-level-evidence]');
  place('[data-inst-edge]','[data-flow-evidence]');
  place('[data-oi]','[data-futures-evidence]');
  place('[data-alerts]','[data-watch-evidence]');
  for(const selector of ['[data-inspected]','[data-timeframes]','[data-events]'])place(selector,'[data-signal-evidence]');
  inspector.querySelector('[data-flow-evidence] details').dataset.openOnSelect='';
  inspector.querySelector('[data-futures-evidence] details').dataset.openOnSelect='';
 }
 let evidence=structureEvidence(data.chart,{symbol,frame,pivot:pivotWidth()});
 function render(){
  evidence=structureEvidence(data.chart,{symbol,frame,pivot:pivotWidth()});
  const {rvol,trend,levels,zones,forming,unknown,bars}=evidence;
  const latest=bars.at(-1),intraday=/^[mh]\d/.test(frame);
  const trendLabel=trend===1?'BULLISH':trend===-1?'BEARISH':trend===0?'NEUTRAL':'—';
  const trendCls=trend===1?'good':trend===-1?'bad':'';
  const rvolTone=Number.isFinite(rvol)&&rvol>=1.5?'positive':'';
  const stateTag=forming?'Forming candle':unknown?'Status unknown':'Confirmed close';
  setup.innerHTML='<div class="rl-kpis">'+
   '<div><small>Structure</small><strong><span class="pill '+trendCls+'">'+trendLabel+'</span></strong></div>'+
   '<div><small>RVOL (20)</small><strong class="'+rvolTone+'">'+(Number.isFinite(rvol)?num(rvol,2)+'×':'—')+'</strong></div>'+
   '<div><small>Active Gaps</small><strong>'+zones.length+'</strong></div></div>'+
   '<p class="small muted" style="margin:6px 0 0">'+esc(stateTag)+(intraday?' · bar-vs-20-bar':'')+
   (levels.length?' · '+esc(levels.slice(0,3).map(l=>l.side[0].toUpperCase()+' '+num(l.price,1)).join(' · ')):'')+
   (latest?' · '+esc(latest.candle.source):'')+'</p>';
  const allRecent=evidence.events.slice(-45).reverse();
  const topEvents=allRecent.slice(0,12),olderEvents=allRecent.slice(12);
  const evHtml=(ev,i)=>{
   const up=/↑|\b(HL|HH|EQL)\b/i.test(ev.type||'');
   const dn=/↓|\b(LH|LL|EQH)\b/i.test(ev.type||'');
   const cls=up?'good':dn?'bad':'warn';
   return '<li><button type="button" class="rl-ev-btn" data-event="'+i+'"><span class="pill '+cls+'">'+esc(ev.type)+'</span><b>'+num(ev.price,1)+'</b></button><small>'+esc(date(ev.eventTime))+'</small></li>';
  };
  eventsHost.innerHTML=allRecent.length
   ?'<ol class="chart-event-list rl-events">'+topEvents.map((ev,i)=>evHtml(ev,i)).join('')+'</ol>'+
    (olderEvents.length?'<details class="rl-adv-details" style="margin-top:6px"><summary>Older events ('+olderEvents.length+')</summary><ol class="chart-event-list rl-events" style="margin-top:4px">'+olderEvents.map((ev,i)=>evHtml(ev,i+topEvents.length)).join('')+'</ol></details>':'')
   :'<p class="small muted">No confirmed structure events yet.</p>';
  eventsHost.querySelectorAll('[data-event]').forEach(b=>b.onclick=()=>jump?.(allRecent[Number(b.dataset.event)].eventTime));
 }
 render();
 host.addEventListener('equora-pivot',render);
 const tf=(inspector||host).querySelector('[data-timeframes]');
 tf.parentElement.addEventListener('toggle',async()=>{
  if(!tf.parentElement.open||tf.dataset.loaded)return;
  tf.dataset.loaded='yes';tf.innerHTML=loading('Loading comparable timeframes…');
  const rows=[];
  // Sequential requests keep concurrent subscriptions and cold upstream work bounded.
  for(const [key,label] of intervals){
   if(!valid())return;
   if(asOf&&key!=='daily'&&key!=='weekly'){rows.push([label,'Unavailable in historical replay','—','—']);continue}
   try{
    const intra=/^[mh]\d/.test(key);
    const q=(intra?'intraday-history':'pro')+'?'+new URLSearchParams({symbol,frame:key,benchmark,range:intra?'10d':'1y',...(asOf?{asOf}:{})});
    const packet=key===frame?data:await (intra?intradayDecorateOffload(q):proBuildOffload(q));
    const d=structureEvidence(packet.chart,{symbol,frame:key,pivot:pivotWidth()});
    rows.push([label,d.trend===1?'Bullish':d.trend===-1?'Bearish':d.trend===0?'No break':'Unavailable',packet.forming||d.forming?'Confirmed history · incomplete latest':d.unknown?'Latest completion unknown':d.bars.length?'Completed bars':'Unavailable',
     d.levels.map(l=>l.side+' '+num(l.price,2)).join(' · ')||'—']);
   }catch{rows.push([label,'Data unavailable','—','—'])}
  }
  if(valid())tf.innerHTML=table(['Interval','Structure','Status','Levels'],rows)+'<p>Each row uses its own candle series. Alignment does not predict the next move.</p>';
 });
 return {inspect(bar){
  if(!bar||!inspect.parentElement.open)return;
  const text=date(bar.t)+' · '+frame+' · '+(bar.partial?'Incomplete':bar.candle?.finalized===true?'Completed':'Completion unknown')+' · O '+num(bar.o)+' H '+num(bar.h)+' L '+num(bar.l)+' C '+num(bar.c)+' · Volume '+num(bar.v,0)+' · RVOL '+num(bar.rvolStudy,2)+'×';
  if(inspect.textContent!==text)inspect.textContent=text;
 },refresh:render,update(packet){data=packet;updateDesk(packet.chart);render()}};
}
export async function renderSignalResearch(host,{symbol,benchmark,asOf,valid}){
 host.innerHTML=loading('Loading daily signal research…');
 try{
  const data=await proBuildOffload('pro?'+new URLSearchParams({symbol,benchmark,frame:'daily',range:'5y',...(asOf?{asOf}:{})}));
  if(!valid())return;
  const pivot=pivotWidth(),{bars,events}=structureEvidence(data.chart,{symbol,frame:'daily',pivot});
  const split=bars[Math.floor(bars.length*.7)]?.t||0;
  host.innerHTML='<section class="card pad"><h2>Historical signal research</h2><p>'+esc(symbol)+' · '+bars.length+' completed daily observations · '+esc(data.source)+' · '+esc(version)+'</p>'+
   '<form class="chart-study-controls"><label>Signal<select name="signal">'+types.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></label>'+
   '<label>Sample<select name="sample"><option value="holdout">Last 30% holdout</option><option value="all">Full history · exploratory</option></select></label>'+
   '<label>Maximum hold<input name="hold" type="number" min="1" max="60" value="10" required></label><label>Stop %<input name="stop" type="number" min="0.1" max="95" step="0.1" value="5" required></label>'+
   '<label>Costs per side (bps)<input name="fee" type="number" min="0" max="1000" value="10" required></label><label>Slippage per side (bps)<input name="slip" type="number" min="0" max="1000" value="10" required></label><button>Run research</button> <button type="button" data-export-signal>Export evidence</button> <button type="button" data-save-signal>Save evidence privately</button></form>'+
   '<details class="chart-data-status"><summary>Saved evidence in this browser</summary><div data-saved-evidence></div></details><div role="status" data-research-status></div>'+
   '<div data-study-results></div><p>Results use provider OHLC and observed rows; gaps can change elapsed time. No dividends, verified point-in-time adjustments, order book, delisted universe or portfolio overlap. Holdout is a fixed chronological split; tuning against it invalidates the comparison.</p></section>';
  let last;
  const form=host.querySelector('form'),result=host.querySelector('[data-study-results]');
  const run=()=>{
   const f=new FormData(form),type=f.get('signal'),from=f.get('sample')==='holdout'?split:0;
   const options={type,from,holding:Number(f.get('hold')),stopPct:Number(f.get('stop')),feeBps:Number(f.get('fee')),slippageBps:Number(f.get('slip'))};
   const selected=events.filter(e=>e.candleTime>=from);
   const study=eventStudy(bars,selected,{type,benchmark:data.benchmarkChart,splitDates:data.corporateActions?.splitDates||[]});
   const splitRisk=data.corporateActions?.splits>0;
   const strategy=splitRisk?null:simulate(bars,selected,options);last={symbol,benchmark,source:data.source,adjustment:data.adjustment,quality:data.quality,corporateActions:data.corporateActions,version,pivot,options,events:selected.filter(e=>e.type===type),study,strategy,
    inputs:{chart:data.chart.map(({t,o,h,l,c,v,ac,candle})=>({t,o,h,l,c,v,ac,candle})),benchmark:data.benchmarkChart}};
   result.innerHTML='<h3>Forward observations</h3>'+table(['Observed sessions','n','Mean %','Median %','Positive %','P10 / P90 %','MFE / MAE %','Close excess pp'],study.map(r=>[r.horizon,r.count,num(r.mean,2),num(r.median,2),num(r.winRate,1),num(r.p10,2)+' / '+num(r.p90,2),num(r.mfe,2)+' / '+num(r.mae,2),num(r.excess,2)]))+
    '<p>Signal-close benchmark comparison uses matching dates. Event returns start at the next observed open. Repeated signals are dependent; no confidence interval is asserted.</p><h3>Long-only execution simulation</h3>'+
    (strategy?'<p>'+strategy.trades.length+' trades · return '+num(strategy.returnPct,2)+'% · max drawdown '+num(strategy.maxDrawdown,2)+'% · profit factor '+num(strategy.profitFactor,2)+' · expectancy ₹'+num(strategy.expectancy,2)+'</p>':'<p>Simulation withheld: split-adjusted executable prices are not independently established for this window.</p>')+
    (study.some(r=>r.count<30)||(strategy&&strategy.trades.length<30)?'<p><strong>Small sample:</strong> treat estimates as descriptive.</p>':'')+
    (data.corporateActions?.splits?'<p><strong>Corporate-action warning:</strong> the provider reports '+data.corporateActions.splits+' split event(s) in the loaded window. Event windows crossing reported split dates are excluded. Other provider adjustments remain unverified.</p>':'')+
    '<p>₹100,000 starting capital; up to 25% per position; one position at a time. Entry at next open; a gap below the stop exits at the opening price before slippage.</p>';
  };
  form.onsubmit=ev=>{ev.preventDefault();try{run()}catch(err){result.innerHTML=error(err)}};
  const exportRun=run=>{if(run){
   const file=new Blob([JSON.stringify(run,null,2)],{type:'application/json'}),href=URL.createObjectURL(file),a=document.createElement('a');a.href=href;a.download='samatva-signal-evidence.json';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
  }};
  const saved=host.querySelector('[data-saved-evidence]'),status=host.querySelector('[data-research-status]');
  async function refreshArchive(){
   try{
    const rows=(await listEvidence()).sort((a,b)=>b.savedAt-a.savedAt);
    if(!valid())return;
    saved.innerHTML=rows.length?rows.map((r,i)=>'<p>'+esc(r.symbol+' · '+r.options.type+' · '+date(r.savedAt))+' <button data-archive-export="'+i+'">Export</button> <button data-archive-delete="'+i+'">Remove</button></p>').join(''):'<p>No saved research runs.</p>';
    saved.querySelectorAll('[data-archive-export]').forEach(b=>b.onclick=()=>exportRun(rows[b.dataset.archiveExport]));
    saved.querySelectorAll('[data-archive-delete]').forEach(b=>b.onclick=async()=>{try{await deleteEvidence(rows[b.dataset.archiveDelete].id);await refreshArchive()}catch(err){status.textContent=err.message}});
   }catch{saved.textContent='Private evidence storage is unavailable. You can still export a file.'}
  }
  host.querySelector('[data-export-signal]').onclick=()=>exportRun(last);
  host.querySelector('[data-save-signal]').onclick=async()=>{
   if(!last)return;
   try{
    if((await listEvidence()).length>=12){status.textContent='Archive is full. Export or remove an older run first.';return}
    await saveEvidence({...last,id:crypto.randomUUID(),savedAt:Date.now()});status.textContent='Saved in this browser.';await refreshArchive();
   }catch{status.textContent='Could not save in this browser. Export the run instead.'}
  };
  run();
  refreshArchive();
 }catch(err){if(valid())host.innerHTML=error(err)}
}
