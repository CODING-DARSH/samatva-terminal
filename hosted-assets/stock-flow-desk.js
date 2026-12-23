import * as D from '/data.js';
import {proBuildOffload} from '/compute-client.js';
import {esc,num,table,error,signedTone} from '/ui.js';
import {snapshotLabel} from '/market-snapshot-label.js';
import {beforeDailyClose} from '/chart-intelligence.js';
import {buildup,eventLevels,rangeEvent} from '/desk-studies.js';
const session=t=>new Date(t+19800000).toISOString().slice(0,10);
export function stockFlowDesk(host,{symbol,asOf,cleanup},bars){
 host.innerHTML='<details class="chart-data-status inspector-card" open><summary>Desk levels</summary><div data-levels></div></details><details class="chart-data-status inspector-card" data-open-on-select><summary>Institutional delivery, deals &amp; hazards</summary><div data-inst-edge></div></details><details class="chart-data-status inspector-card" data-open-on-select><summary>Futures positioning</summary><p class="small muted">Current-session futures price, open interest &amp; basis vs cash.</p><div data-oi></div></details><details class="chart-data-status inspector-card" open><summary>Watchlist range alerts</summary><p class="small muted">Scan completed daily candles for breaks of the preceding 20-session range.</p><div class="actions"><button data-scan>Scan watchlist</button> <label class="inline-check"><input data-monitor type="checkbox"> Auto-refresh (5m)</label></div><div data-alerts></div></details>';
 const levels=host.querySelector('[data-levels]');
 function update(rows){
  const i=rows.length-1,b=rows[i],a=eventLevels(rows,i),r=rangeEvent(rows,i);
  levels.innerHTML=a&&r?'<p class="inspector-meta"><strong>'+esc(r.label)+'</strong> · '+esc(session(b.t))+' · '+(b.partial||b.candle?.finalized===false?'forming':'last bar')+'</p>'+table(['Reference','Price','Dist.'],[['Prior range high',r.high],['Volume-event high',a.high],['Event-anchored VWAP',a.vwap],['Volume-event low',a.low],['Prior range low',r.low]].map(([name,p])=>[name,num(p,2),num(100*(p/b.c-1),2)+'%']))+'<p class="small muted">Max-volume anchor ('+esc(session(a.anchor))+') on current frame.</p>':'<p class="small muted">Needs 20 preceding candles with volume.</p>';
 }
 update(bars);
 const instEdge=host.querySelector('[data-inst-edge]');
 instEdge.parentElement.ontoggle=async()=>{
  if(!instEdge.parentElement.open||instEdge.dataset.loaded)return;
  instEdge.dataset.loaded='1';
  instEdge.textContent='Loading NSE delivery streak, bulk/block deals & event hazards…';
  try{
   const baseSym=symbol.replace(/^(NSE|BSE):/i,'');
   const [flowRes,dealsRes,evRes]=await Promise.all([
    D.api('money-flow?'+new URLSearchParams({symbols:baseSym})).catch(()=>null),
    D.api('money-flow?'+new URLSearchParams({view:'deals',symbol:baseSym})).catch(()=>null),
    D.api('money-flow?'+new URLSearchParams({view:'events',symbol:baseSym})).catch(()=>null),
   ]);
   if(!host.isConnected)return;
   const row=flowRes?.rows?.find(r=>r.available);
   const evs=evRes?.events||[];
   const deals=dealsRes?.deals||[];
   const dSum=dealsRes?.summary;
   const blocks=[];
   if(row){
    const streak=row.accumulationStreak>=2?`${row.accumulationStreak}D Accum Streak`:row.distributionStreak>=2?`${row.distributionStreak}D Distrib Streak`:'No multi-day streak';
    blocks.push(`<p><strong>Delivery (${esc(flowRes.date)}):</strong> ${esc(row.flowRegime?.replace(/_/g,' ')||'NEUTRAL')} · ${esc(streak)}</p>`+
     table(['Delivery %','Del Z','Rel Turn','Bias'],[[Number.isFinite(row.deliveryPct)?num(row.deliveryPct,1)+'%':'—',Number.isFinite(row.deliveryZScore)?(row.deliveryZScore>0?'+':'')+num(row.deliveryZScore,2)+'σ':'—',Number.isFinite(row.relativeTurnover)?num(row.relativeTurnover,2)+'×':'—',Number.isFinite(row.netDeliveryBiasPct)?(row.netDeliveryBiasPct>0?'+':'')+num(row.netDeliveryBiasPct,0)+'%':'—']]));
   }else{
    blocks.push('<p class="muted">Delivery baseline unavailable in recent NSE closing reports.</p>');
   }
   if(deals.length){
    blocks.push(`<p><strong>Latest Bulk/Block Deals (${deals.length}):</strong> Buy ₹${num(dSum?.buyValueCr||0,2)} Cr vs Sell ₹${num(dSum?.sellValueCr||0,2)} Cr</p>`+
     table(['Type','Side','Client','Value'],deals.slice(0,5).map(d=>[d.dealType,d.side,d.client.slice(0,22),'₹'+num(d.valueCr,2)+'Cr'])));
   }else{
    blocks.push('<p class="muted">No recent NSE Bulk or Block deal reported for this symbol.</p>');
   }
   if(evs.length){
    blocks.push('<p><strong>Upcoming Corporate Events:</strong></p>'+table(['Date','Risk','Purpose'],evs.slice(0,4).map(ev=>[ev.displayDate||ev.date,ev.hazardLevel,ev.purpose||'Board meeting'])));
   }else{
    blocks.push('<p class="muted">Clear of scheduled NSE board-meeting catalysts in the current exchange calendar.</p>');
   }
   instEdge.innerHTML=blocks.join('');
  }catch(err){instEdge.innerHTML=error(err);}
 };
 const oi=host.querySelector('[data-oi]');
 const futuresPanel=oi.parentElement;
 let oiBusy=false,lastOI=null;
 async function getPosition(name){
  const query=new URLSearchParams({symbol:name});
  const [broker,exchange]=await Promise.all([
   D.api('upstox/stock-futures?'+query).catch(()=>null),
   D.api('stock-futures-snapshot?'+query).catch(()=>null),
  ]);
  if(Number.isFinite(broker?.futureTime)&&broker.futureTime<=Date.now()+60000&&session(broker.futureTime)===session(Date.now())&&broker.future>0&&Number.isFinite(broker.oi)){
   const signal=buildup({futuresClose:broker.previousClose,oi:broker.previousOI},{futuresClose:broker.future,oi:broker.oi});
   const change=broker.previousClose>0?broker.future-broker.previousClose:null;
   return {source:'Upstox',name:broker.symbol,expiry:broker.expiry,at:broker.futureTime,price:broker.future,oi:broker.oi,change,signal,basis:broker.basis};
  }
  if(exchange?.quote&&Number.isFinite(exchange.at)&&session(exchange.at)===session(Date.now())){
   const q=exchange.quote;
   return {source:q.source,name:q.contract||q.symbol,expiry:q.expiry,at:exchange.at,price:q.price,oi:q.oi,change:q.change,signal:null,basis:null};
  }
  const history=await D.api('upstox/stock-futures-history?'+query);
  const current=history.rows.at(-1),previous=history.rows.at(-2);
  if(!current)throw Error('No current-session futures quote or completed contract history is available.');
  const signal=buildup(previous,current);
  return {source:'Upstox completed sessions',name:history.symbol,expiry:history.expiry,date:current.date,price:current.futuresClose,oi:current.oi,change:signal?.price,signal,basis:current.basis};
 }
 function showOI(row){
  const when=row.at?snapshotLabel(row.at).replace('exchange snapshot','quote snapshot'):'Last completed session · '+row.date;
  oi.innerHTML='<p>'+esc(row.name)+' · expiry '+esc(row.expiry)+'</p><p>'+esc(when)+' · '+esc(row.source)+'</p>'+
   (row.signal?'<p><strong>'+esc(row.signal.label)+'</strong></p>':'<p>Previous-session OI was unavailable for this contract.</p>')+
   table(['Futures price','Price change','Open interest','OI change','OI change %','Futures − cash'],[
    [num(row.price,2),signedTone(row.change,'',2),num(row.oi,0),signedTone(row.signal?.oi,'',0),signedTone(row.signal?.oiPct,'%',2),signedTone(row.basis,'',2)]
   ]);
 }
 let lastOiAt=0;
 async function loadOI(){
  if(!futuresPanel.open||document.hidden||oiBusy||!host.isConnected)return;
  if(asOf){oi.textContent='Open the current chart to see today’s futures positioning.';return;}
  oiBusy=true;
  lastOiAt=Date.now();
  if(!lastOI)oi.textContent='Loading futures positioning…';
  try{
   const row=await getPosition(symbol);
   if(!host.isConnected)return;
   if(!lastOI?.at||session(lastOI.at)!==session(Date.now())||row.at>=lastOI.at)lastOI=row;
   showOI(lastOI);
  }catch(e){
   if(!host.isConnected)return;
   if(lastOI){
    showOI(lastOI);
    oi.insertAdjacentHTML('afterbegin','<p class="muted">Quote refresh is temporarily unavailable.</p>');
   }else oi.innerHTML=error(e);
  }finally{oiBusy=false;}
 }
 const oiTimer=setInterval(()=>{if(futuresPanel.open&&(!lastOI||D.isNseMarketWindow()))loadOI();},60000);
 const onOiVis=()=>{if(!document.hidden&&futuresPanel.open&&(!lastOI||D.isNseMarketWindow()||Date.now()-lastOiAt>90000))loadOI();};
 document.addEventListener('visibilitychange',onOiVis);
 cleanup?.(()=>{clearInterval(oiTimer);document.removeEventListener('visibilitychange',onOiVis);});
 const basket=document.createElement('button'),basketRows=document.createElement('div');
 basket.textContent='Compare watchlist OI';
 if(!asOf)oi.after(basket,basketRows);
 basket.onclick=async()=>{
  basket.disabled=true;
  const rows=[];
  try{
   for(const name of new Set([symbol,...(D.workspace.watchlist||[])])){
    if(!host.isConnected)return;
    try{
     const row=await getPosition(name);
     rows.push([name,row.signal?.label||'OI baseline unavailable',row.expiry,row.at?session(row.at):row.date,signedTone(row.signal?.oiPct,'%',2)]);
    }catch(e){rows.push([name,e.message,'—','—','—'])}
    basketRows.innerHTML=table(['Stock','OI reading','Expiry','As of','OI change %'],rows);
   }
  }finally{basket.disabled=false}
 };
 oi.parentElement.ontoggle=()=>{if(oi.parentElement.open)loadOI()};
 const results=host.querySelector('[data-alerts]'),button=host.querySelector('[data-scan]'),monitor=host.querySelector('[data-monitor]');
 async function scan(){
  if(button.disabled)return;
  button.disabled=true;results.replaceChildren();
  try{
   const names=[...new Set([symbol,...(D.workspace.watchlist||[])])];
   for(const name of names){
    if(!host.isConnected)return;
    const p=document.createElement('p');results.append(p);p.textContent=name+' · loading…';
    try{
     const d=await proBuildOffload('pro?'+new URLSearchParams({symbol:name,frame:'daily',range:'1y',...(asOf?{asOf}:{})}));
     const series=d.chart.filter(b=>!b.partial&&(b.candle?b.candle.finalized===true:!beforeDailyClose(b.t)));
     const b=series.at(-1),r=rangeEvent(series,series.length-1);
     if(!r){p.textContent=name+' · insufficient history';continue}
     const a=document.createElement('a');a.href='#technicals?'+new URLSearchParams({symbol:name,frame:'daily',asOf:session(b.t)});a.textContent=name+' · '+r.label+' · '+session(b.t);p.replaceChildren(a);
    }catch(e){p.textContent=name+' · '+e.message}
   }
  }finally{button.disabled=false}
 }
 button.onclick=scan;
 let timer;const stop=()=>{clearInterval(timer);timer=null;monitor.checked=false};
 monitor.onchange=()=>{clearInterval(timer);timer=null;if(monitor.checked){scan();timer=setInterval(()=>host.isConnected?scan():stop(),300000)}};
 results.parentElement.ontoggle=()=>{if(!results.parentElement.open)stop()};
 cleanup?.(stop);

 return update;
}
