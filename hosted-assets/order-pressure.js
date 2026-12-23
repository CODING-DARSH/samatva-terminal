import {storeDepth} from './forward-math.js';
import {updateStudyTable,readStudy,saveStudy,studyTime} from './study-cache.js';
import {inspectDepth} from '/depth-quality.js';
import * as D from '/data.js';
import * as U from '/ui.js';

const LEVEL_WEIGHTS=[1,Math.exp(-0.45),Math.exp(-0.9),Math.exp(-1.35),Math.exp(-1.8)];
const LEVEL_WEIGHT_SUM=LEVEL_WEIGHTS.reduce((s,w)=>s+w,0);

function computeDynamicOfi(prev,curr){
 const prevBids=prev?.bids||[],prevAsks=prev?.asks||[];
 const currBids=curr?.bids||[],currAsks=curr?.asks||[];
 let raw=0,changed=false;
 for(let k=0;k<5;k++){
  const w=LEVEL_WEIGHTS[k];
  const cb=currBids[k],pb=prevBids[k];
  if(cb||pb){
   const cp=cb?.[0],cq=cb?.[1],pp=pb?.[0],pq=pb?.[1];
   let eBid=0;
   if(Number.isFinite(cp)&&Number.isFinite(cq)&&Number.isFinite(pp)&&Number.isFinite(pq)){
    eBid=cp>pp?cq:cp<pp?-pq:cq-pq;
    if(cp!==pp||cq!==pq)changed=true;
   }else if(Number.isFinite(cq)&&!pb){eBid=cq;changed=true;}
   else if(Number.isFinite(pq)&&!cb){eBid=-pq;changed=true;}
   raw+=w*eBid;
  }
  const ca=currAsks[k],pa=prevAsks[k];
  if(ca||pa){
   const cp=ca?.[0],cq=ca?.[1],pp=pa?.[0],pq=pa?.[1];
   let eAsk=0;
   if(Number.isFinite(cp)&&Number.isFinite(cq)&&Number.isFinite(pp)&&Number.isFinite(pq)){
    eAsk=cp<pp?cq:cp>pp?-pq:cq-pq;
    if(cp!==pp||cq!==pq)changed=true;
   }else if(Number.isFinite(cq)&&!pa){eAsk=cq;changed=true;}
   else if(Number.isFinite(pq)&&!ca){eAsk=-pq;changed=true;}
   raw-=w*eAsk;
  }
 }
 return {ofi:raw/LEVEL_WEIGHT_SUM,changed};
}

const number=value=>Number.isFinite(value)?U.num(value,0):'—';
const ratioPct=value=>Number.isFinite(value)?U.pct(value*100):'—';
const chart=symbol=>U.raw('<a href="#technicals?'+U.esc(new URLSearchParams({symbol}))+'">'+U.esc(symbol)+'</a>');
const bidValue=level=>level.price*level.shares;
const toneFor=tag=>tag==='LIVE'?'good':tag==='INCOMPLETE'?'bad':'warn';
const badge=row=>{
 const tags=(row.qualityIndicators?.length?row.qualityIndicators:[row.quality||'INCOMPLETE'])
  .map(tag=>U.tag(tag,toneFor(tag))).join(' ');
 const tip=(row.qualityReasons||[]).join('; ');
 return U.raw('<span title="'+U.esc(tip)+'">'+tags+'</span>');
};
const sidePair=(a,b)=>(Number.isFinite(a)?U.num(a,0):'—')+' / '+(Number.isFinite(b)?U.num(b,0):'—');

// Use only distinct, time-ordered quotes from one short sampling window.
export function sampleDepth(history,row) {
 const stamp=Date.parse(row.asOf);
 const now={bids:row.l5Bids,asks:row.l5Asks,stamp};
 const near=Number.isFinite(row.weightedImbalance)?row.weightedImbalance:0;
 const side=row.book>0.05 && near>0.05 && row.fiveLevelImbalance>0 ? 1 :
   row.book< -0.05 && near< -0.05 && row.fiveLevelImbalance<0 ? -1 : 0;
 const tight=Number.isFinite(row.spreadBps) && row.spreadBps>0 && row.spreadBps<=20;
 now.side=tight&&row.robust?side:0;
 let samples=history.get(row.symbol)||[];
 const last=samples.at(-1);
 if(last && stamp<last.stamp) {
  history.delete(row.symbol);
  return {...row,rankable:false,quality:'STALE',qualityIndicators:['STALE'],qualityReasons:['Quote timestamp moved backwards']};
 }
 if(!last || stamp>last.stamp) samples=[...samples,now];
 else if(computeDynamicOfi(last,now).changed) samples=[now];
 samples=samples.filter(q=>stamp-q.stamp<=15000).slice(-5);
 history.set(row.symbol,samples);
 const recent=samples.slice(-3);
 const sustained=recent.length===3 && recent.every(q=>q.side===now.side) && (stamp-recent[0].stamp>=2000);
 let flow=0;
 for(let i=1;i<samples.length;i++)flow+=computeDynamicOfi(samples[i-1],samples[i]).ofi;
 return {...row,sampleReady:recent.length===3&&stamp-recent[0].stamp>=2000,pressure:sustained?now.side:0,side,tight,samples:samples.length,ofiUpdates:samples.length-1,cumOfi:samples.length>=2?flow:null};
}

function stressCell(row){
 return U.raw('<span class="'+(row.robust?'':'muted')+'">'+ratioPct(row.residual)+'</span><br><small>Largest '+ratioPct(row.share)+'</small>');
}
function depthLadder(r){
 const max=Math.max(...r.l5Bids.concat(r.l5Asks).map(v=>v[1]));
 const bar=(qty,side)=>U.raw('<span class="depth-bar '+side+'" style="--depth:'+Math.round(100*qty/max)+'%">'+number(qty)+'</span>');
 return '<div class="depth-preview">'+U.table(['Level','Bid qty','Bid ₹','Ask ₹','Ask qty'],r.l5Bids.map(([p,q],i)=>[
 i+1,bar(q,'positive'),U.num(p,2),U.num(r.l5Asks[i][0],2),bar(r.l5Asks[i][1],'negative')]))+'</div>';
}
function dynOfiCell(row){
 if(!row.ofiUpdates)return row.recorded?'—':'Awaiting update';
 const v=row.cumOfi;
 const state=Math.abs(v)<0.5?'Flat':v>0?'Bids gaining':'Offers gaining';
 if(row.recorded)return U.raw('<span>Recorded '+number(v)+'</span><br><small>'+row.ofiUpdates+' intervals</small>');
 return U.raw(U.tag(state,Math.abs(v)<0.5?'warn':v>0?'good':'bad')+'<br><small>'+number(v)+' · '+row.ofiUpdates+' intervals</small>');
}

function pressureCell(row){
 const label=!row.tight?'Spread caution':row.side&&!row.robust?'Concentrated':row.pressure>0?'Persistent bids':row.pressure<0?'Persistent offers':
   row.side>0?'Bid tilt':row.side<0?'Offer tilt':'Mixed / balanced';
 const tone=row.pressure>0?'good':row.pressure<0?'bad':'warn';
 const flowConflict=row.pressure && row.cumOfi*row.pressure<0;
 return U.raw(U.tag(label,tone)+'<br><small>'+row.samples+' snapshots · '+(Number.isFinite(row.spreadBps)?U.num(row.spreadBps,1)+' bps':'spread unavailable')+(flowConflict?' · OFI diverges':'')+'</small>');
}

function imbalanceCell(row){
 const v=row.book*100;
 const bidPct=Math.max(0,Math.min(100,50+v/2));
 const label=v>0?'Bid-dom':v<0?'Ask-dom':'Balanced';
 const cls=v>5?'good':v<-5?'bad':'warn';
 const wallTag=row.wallRisk==='WALL_RISK'?' <span class="pill amber" title="Single L1–L5 level holds '+row.wallRiskPct+'% of side qty — spoof/cancel caution">Wall '+row.wallRiskPct+'%</span>':'';
 const sweep=Number.isFinite(row.sweepBps10L)?' · ₹10L '+U.num(row.sweepBps10L,1)+' bps':'';
 return U.raw(U.tag((v>0?'+':'')+U.num(v,1)+'% · '+label,cls)+wallTag+
  '<div class="op-ba-bar" aria-hidden="true"><i style="width:'+bidPct.toFixed(1)+'%"></i></div>'+
  '<small>Top5 '+ratioPct(row.fiveLevelImbalance)+sweep+'</small>');
}

function stockCell(row){
 const qTag=(row.qualityIndicators?.length?row.qualityIndicators:[row.quality||'INCOMPLETE'])
  .map(tag=>U.tag(tag,toneFor(tag))).join(' ');
 const tip=(row.qualityReasons||[]).join('; ');
 let priceLine='';
 if(Number.isFinite(row.lastPrice)){
  const chg=Number.isFinite(row.dayChangePct)?' ('+(row.dayChangePct>0?'+':'')+U.num(row.dayChangePct,2)+'%)':'';
  const chgCls=Number.isFinite(row.dayChangePct)?(row.dayChangePct>0?'positive':row.dayChangePct<0?'negative':'muted'):'muted';
  priceLine='<br><small>'+U.esc(U.money(row.lastPrice))+' <span class="'+chgCls+'">'+U.esc(chg)+'</span></small>';
 }
 return U.raw('<span title="'+U.esc(tip)+'">'+chart(row.symbol).html+' '+qTag+'<br><small>'+(row.capRank<=100?'Large':row.capRank<=250?'Mid':'Small')+' · #'+row.capRank+'</small>'+priceLine+'</span>');
}

function vwapRangeCell(row){
 const hasV=Number.isFinite(row.vwapDistPct),hasR=Number.isFinite(row.rangePosPct);
 if(!hasV&&!hasR)return '—';
 const vTag=hasV?U.tag((row.vwapDistPct>0?'+':'')+U.num(row.vwapDistPct,2)+'% VWAP',row.vwapDistPct>0.15?'good':row.vwapDistPct<-0.15?'bad':'warn'):'<span class="muted">—</span>';
 const rStr=hasR?'<br><small class="muted">Day range '+U.num(row.rangePosPct,0)+'% (0=Lo · 100=Hi)</small>':'';
 const tip=(Number.isFinite(row.vwap)?'Session VWAP '+U.money(row.vwap):'VWAP unavailable')+(hasR?' · Day range position '+U.num(row.rangePosPct,0)+'%':'');
 return U.raw('<span title="'+U.esc(tip)+'">'+vTag+rStr+'</span>');
}

function bookLayersCell(row){
 const l5=Number.isFinite(row.weightedImbalance)?row.weightedImbalance:row.fiveLevelImbalance;
 const deep=row.deepImbalance;
 if(!Number.isFinite(l5)&&!Number.isFinite(deep))return '—';
 const p=Number.isFinite(l5)?l5*100:null;
 const cls=p===null?'warn':p>5?'good':p<-5?'bad':'warn';
 const l5Html=p!==null?U.tag((p>0?'+':'')+U.num(p,1)+'% L5',cls):'—';
 const deepCls=Number.isFinite(deep)?(deep>0.15?'positive':deep<-0.15?'negative':'muted'):'muted';
 const deepHtml=Number.isFinite(deep)?'<br><small class="'+deepCls+'">Deep '+(deep>0?'+':'')+U.num(deep*100,0)+'%</small>':'';
 return U.raw('<span title="Top line: distance-weighted L1–L5 near LTP. Bottom line: deeper resting book imbalance beyond L5 across full NSE book.">'+
  l5Html+deepHtml+'</span>');
}

import capData from '../worker-src/cloud/amfi-nse-cap-2026-06.json';
export function orderPressure(host,valid,focus='',getScan=()=>D.api('money-flow?view=scan'),cleanup=()=>{}){
 const history=new Map();
 const target=focus.trim().toUpperCase();
 host.innerHTML='<section class="card flow-book"><div class="card-head"><div><h2>NSE order book</h2>'+
  '<span class="muted">Upstox · AMFI ranks 1–500 · Large, mid and established small caps</span></div>'+
  '<div class="actions"><button type="button" data-scan-order-book>Scan NSE order book</button>'+
  '<button type="button" data-study-book disabled>Freeze for study</button>'+ 
  '<button type="button" data-live-ofi-poll aria-pressed="false" title="Poll every 3s when NSE is open to accumulate real-time sampled depth changes">Live 3s: Off</button></div></div>'+
  '<div class="pad"><div class="op-toolbar" aria-label="Order book controls">'+
  '<div class="actions" aria-label="Order book view"><button type="button" data-book-mode="pressure" aria-pressed="true">Imbalance &amp; persistence</button>'+
  '<button type="button" data-book-mode="pending" aria-pressed="false">Largest displayed bids</button></div>'+
  '<div class="actions" data-pressure-filters><button type="button" data-pressure-filter="live" aria-pressed="true">Live ranked</button>'+
  '<button type="button" data-pressure-filter="positive" aria-pressed="false">Bid-dominant</button><button type="button" data-pressure-filter="negative" aria-pressed="false">Ask-dominant</button>'+
  '<button type="button" data-pressure-filter="bullish" aria-pressed="false">Persistent bids</button>'+
  '<button type="button" data-pressure-filter="bearish" aria-pressed="false">Persistent offers</button>'+
  '<button type="button" data-pressure-filter="excluded" aria-pressed="false">Excluded</button></div></div>'+
  '<div data-book-hud class="op-hud-grid" hidden></div>'+
  '<details><summary>How depth, wall risk &amp; sweep impact are measured</summary><p data-book-description></p></details><div role="status" data-book-status></div>'+
  '<p class="small"><a href="#conviction?review=depth">Compare live pressure with later Conviction returns</a> · First eligible reading per stock and session on this browser.</p>'+
  '<p class="small" data-book-note role="status"></p><div data-book-table hidden><div class="op-filter-bar"><label>Find a stock <input type="search" placeholder="NSE symbol"></label><label>Capitalisation <select data-book-cap><option value="all">All eligible</option><option value="large">Large · 1–100</option><option value="mid">Mid · 101–250</option><option value="small">Small · 251–500</option></select></label><label>Sort by <select data-book-sort><option value="persistence">Persistent strength</option><option value="imbalance">Strongest imbalance</option><option value="spread">Tightest spread (bps)</option><option value="ofi">Highest Dynamic OFI</option><option value="sweep">Lowest ₹10L sweep cost</option><option value="wall">Lowest spoof / wall risk</option></select></label></div><div data-book-focus></div><div data-book-rows></div></div></div></section>';
 const scan=host.querySelector('[data-scan-order-book]'),livePollBtn=host.querySelector('[data-live-ofi-poll]');
 const status=host.querySelector('[data-book-status]'),panel=host.querySelector('[data-book-table]');
 const list=host.querySelector('[data-book-rows]'),search=panel.querySelector('input');
 const freezeBtn=host.querySelector('[data-study-book]'),note=host.querySelector('[data-book-note]');
 let generation=0,lastWrite=0,lastDepthStore=0;
 const archivedLabel='Recorded · not live';
 const modes=[...host.querySelectorAll('[data-book-mode]')];
 const filterBar=host.querySelector('[data-pressure-filters]');
 const filterButtons=[...host.querySelectorAll('[data-pressure-filter]')];
 const descriptions={
  pressure:'Imbalance is total bid minus ask quantity divided by their sum. Persistent pressure needs three fresh snapshots spanning at least two seconds, a spread of 20 bps or less, and matching total and weighted five-level imbalances beyond ±5% with the top five on the same side. The stronger side must still lead after removing its largest displayed top-five level in all three snapshots. The stress column shows the remaining imbalance. Sampled OFI shows changes in depth across up to five quotes. It has no ranking weight. Displayed orders can be cancelled.',
  pending:'Ranks LIVE open-market stocks by the value of their largest displayed bid level. Each level can include several orders. Orders can change or be cancelled.'
 };
 let mode='pressure',filter='live',page=0,result=null,pollTimer=null,autoSampleTimer=null,livePolling=false,inFlight=false,autoSampling=false;
 const cap=host.querySelector('[data-book-cap]');
 const sortSel=host.querySelector('[data-book-sort]');
 const hudEl=host.querySelector('[data-book-hud]');
 const focusLine=host.querySelector('[data-book-focus]');
 function computeMicrostructure(row){
  const bids=row.l5Bids||[],asks=row.l5Asks||[];
  const bidSum=bids.reduce((s,x)=>s+(Number.isFinite(x?.[1])?x[1]:0),0);
  const askSum=asks.reduce((s,x)=>s+(Number.isFinite(x?.[1])?x[1]:0),0);
  const maxBid=bids.reduce((m,x)=>Math.max(m,Number.isFinite(x?.[1])?x[1]:0),0);
  const maxAsk=asks.reduce((m,x)=>Math.max(m,Number.isFinite(x?.[1])?x[1]:0),0);
  const maxSideShare=Math.max(bidSum>0?maxBid/bidSum:0,askSum>0?maxAsk/askSum:0);
  const wallRiskPct=Math.round(maxSideShare*100);
  const wallRisk=wallRiskPct>=60?'WALL_RISK':wallRiskPct>=40?'MODERATE':'DISTRIBUTED';
  let sweepBps10L=null;
  const bestBid=bids[0]?.[0],bestAsk=asks[0]?.[0];
  if(Number.isFinite(bestBid)&&Number.isFinite(bestAsk)&&bestBid>0&&bestAsk>=bestBid){
   const mid=(bestBid+bestAsk)/2;
   let rem=1000000,cost=0,qty=0;
   for(const [p,q] of asks){
    if(!(p>0&&q>0))continue;
    const take=Math.min(q,rem/p);
    cost+=take*p;qty+=take;rem-=take*p;
    if(rem<=1)break;
   }
   if(rem<=100&&qty>0)sweepBps10L=Number((((cost/qty)/mid-1)*10000).toFixed(1));
  }
  return {wallRiskPct,wallRisk,sweepBps10L};
 }
 let expiryTimer=null,conviction=null;
 function convictionContext(row){
  if(!conviction || conviction.symbol!==row.symbol)return '';
  const match=(score,bias)=>{
   if(!Number.isFinite(score)||!bias)return "unavailable";
   const sign=bias==='BULLISH'?1:bias==='BEARISH'?-1:0;
   const verdict=!sign?'neutral':!row.pressure?'unconfirmed':sign===row.pressure?'agrees':'opposes';
   return (score>0?'+':'')+score+' pts · '+verdict;
  };
  return '<br><small>Conviction '+U.esc(conviction.date)+' · Short '+U.esc(match(conviction.shortScore,conviction.shortBias))+' · Positional '+U.esc(match(conviction.swingScore,conviction.swingBias))+'</small>';
 }
 search.value=target;
 const headers={
  pressure:['#','Stock','Total imbalance','Pressure · spread','L5 stress','Weighted L5 / deep','Market time','VWAP · Range','Sampled OFI'],
  excluded:['#','Stock','Quality','5-level imb.','Book imb.','Reason','Market time'],
  pending:['#','Stock','Quality','Best bid','Largest bid level','Shares waiting','Orders at level','Displayed value · ₹ lakh','Market time']
 };
 function clearTimers(){
  if(pollTimer){clearTimeout(pollTimer);pollTimer=null;}
  if(autoSampleTimer){clearTimeout(autoSampleTimer);autoSampleTimer=null;}
 }
 function stopLivePoll(note){
  clearTimers();
  livePolling=false;
  autoSampling=false;
  if(livePollBtn){
   livePollBtn.setAttribute('aria-pressed','false');
   livePollBtn.textContent='Live 3s: Off';
  }
  if(note&&valid()&&result)status.textContent=note;
 }
 function enrichRows(data){
  const serverRefMs=Date.parse(data?.retrievedAt);
  if(!Number.isFinite(serverRefMs)||serverRefMs>Date.now()+60000||!Array.isArray(data.rows)||!data.rows.length)throw Error('No usable depth returned.');
  const seen=new Set();
  for(const row of data.rows){
   if(!row?.symbol||typeof row.symbol!=='string'||seen.has(row.symbol))throw Error('Incomplete or duplicate order book.');
   seen.add(row.symbol);
  }
  const rows=(data.rows||[]).filter(r=>Number.isInteger(r.capRank)&&r.capRank>=1&&r.capRank<=500).map(row=>{
   const quoteMs=Date.parse(row.asOf);
   if (row.rankable && Number.isFinite(quoteMs) && Math.max(Date.now(),serverRefMs)-quoteMs>=45000) {
    history.delete(row.symbol);
    return {...row,rankable:false,quality:'STALE',qualityIndicators:['STALE'],qualityReasons:['Quote older than 45 seconds. Scan again.']};
   }
   if(!row.rankable || !data.marketOpen || !Number.isFinite(quoteMs) ||
      !row.l5Bids?.length || !row.l5Asks?.length || !Number.isFinite(row.book) || !Number.isFinite(row.fiveLevelImbalance)){
    history.delete(row.symbol);
    return {...row,rankable:false,...(row.quality==='LIVE'?{quality:'STALE',qualityIndicators:['STALE'],qualityReasons:['Live depth cannot be confirmed.']}:{} )};
   }
   const check=inspectDepth(row);
   if(check.error||quoteMs>serverRefMs+5000){
    history.delete(row.symbol);
    return {...row,rankable:false,quality:'INCOMPLETE',qualityIndicators:['INCOMPLETE'],qualityReasons:[check.error||'Quote timestamp is ahead of server time.']};
   }
   const sampled=sampleDepth(history,{...row,...check});
   return {...sampled,...computeMicrostructure(sampled)};
  });
  if(!rows.length)throw Error('No eligible order book rows returned.');
  return {...data,rows,serverRefMs,clockOffsetMs:Math.min(0,Date.now()-serverRefMs),trackedUpdates:rows.filter(r=>r.ofiUpdates>0).length};
 }
 function edgeScore(r){
   return Math.abs(r.pressure)*2+Math.abs(r.book);
 }
 function rememberBook(force=false){
  if(!result||result.archived||!result.rows.live.length||(!force&&Date.now()-lastWrite<60000))return;
  const {retrievedAt,capDate,requested,received,failedBatches}=result.data;
  const keys='symbol capRank asOf lastTradeTime lastPrice dayChangePct book fiveLevelImbalance weightedImbalance deepImbalance bid ask bids l5Bids l5Asks spreadBps side samples cumOfi ofiUpdates pressure tight residual share robust rangePosPct vwapDistPct vwap'.split(' ');
  const rows=result.rows.live.map(row=>Object.fromEntries(keys.map(k=>[k,row[k]])));
  if(saveStudy('depth',{retrievedAt,capDate,requested,received,failedBatches,rows}))lastWrite=Date.now();
 }
 function freeze(message){
  if(!result)return;
  clearTimeout(expiryTimer);
  history.clear();
  autoSampling=false;
  if(!result.archived){
   rememberBook(true);
   for(const row of result.data.rows){
    row.recorded=row.rankable===true;
    row.rankable=false;
    if(row.recorded||row.quality==='LIVE'){
     row.quality='RECORDED';row.qualityIndicators=['RECORDED'];row.qualityReasons=['Historical observation only'];
    }
   }
   for(const row of result.rows.pending){row.rankable=false;row.qualityIndicators=['RECORDED']}
   result.archived=true;
  }
  note.textContent=message;
  paint();
 }
 function restore(){
  try{
   const saved=readStudy('depth'),stamp=Date.parse(saved?.retrievedAt);
   if(!Number.isFinite(stamp)||stamp>Date.now()+60000||Date.now()-stamp>7*86400000)return;
   const rows=saved.rows.filter(r=>Number.isInteger(r.capRank)&&r.capRank>=1&&r.capRank<=500&&
    typeof r.symbol==='string'&&Number.isFinite(r.book)&&Math.abs(r.book)<=1&&
    Math.abs(Date.parse(r.asOf)-stamp)<=45000&&!inspectDepth(r).error)
    .map(r=>({...r,recorded:true,rankable:false,quality:'RECORDED',qualityIndicators:['RECORDED'],qualityReasons:['Saved observation']}));
   if(!rows.length)return;
   const data={...saved,rows,marketOpen:false};
   result={data,rows:rank(data,true),archived:true};
   freeze('Last recorded depth on this device. Checking availability…');
  }catch{result=null}
 }
 function rank(data,recorded=false){
  const rows=Array.isArray(data.rows)?data.rows:[];
  const included=r=>recorded?r.recorded:r.rankable;
  const live=rows.filter(r=>included(r)&&Number.isFinite(r.fiveLevelImbalance)&&Number.isFinite(r.book))
   .sort((a,b)=>(edgeScore(b)-edgeScore(a))||(Math.abs(b.fiveLevelImbalance)-Math.abs(a.fiveLevelImbalance))||a.symbol.localeCompare(b.symbol));
  const bullish=live.filter(r=>r.pressure===1);
  const bearish=live.filter(r=>r.pressure===-1);
  const positive=live.filter(r=>r.book>0).sort((a,b)=>b.book-a.book);
  const negative=live.filter(r=>r.book<0).sort((a,b)=>a.book-b.book);
  const excluded=rows.filter(r=>!included(r));
  const pending=rows.flatMap(row=>{
   if(!included(row)||!row.bids?.length)return [];
   const largest=row.bids.reduce((a,b)=>bidValue(b)>bidValue(a)?b:a);
   return [{...row,largest,best:row.bids[0],value:bidValue(largest)}];
  }).sort((a,b)=>b.value-a.value);
  return {live,bullish,bearish,positive,negative,excluded,pending};
 }
 function marketTimeCell(row){
  const m=row.asOf?U.time(row.asOf):'Unavailable';
  const trade=row.lastTradeTime&&row.lastTradeTime!==row.asOf?' · trade '+U.time(row.lastTradeTime):'';
  return U.raw('<span title="Quote: '+U.esc(m)+U.esc(trade)+'">'+U.esc(m)+'</span>');
 }
 function cells(row,index){
  const common=[index+1,chart(row.symbol),badge(row)];
  if(mode==='pending'){
   return [...common,U.money(row.best.price),U.money(row.largest.price),number(row.largest.shares),number(row.largest.orders),U.num(row.value/1e5,2),marketTimeCell(row)];
  }
  if(filter==='excluded'){
   return [...common,ratioPct(row.fiveLevelImbalance),ratioPct(row.book),(row.qualityReasons||[]).slice(0,2).join('; ')||'Excluded',marketTimeCell(row)];
  }
  return [index+1,stockCell(row),imbalanceCell(row),pressureCell(row),stressCell(row),bookLayersCell(row),marketTimeCell(row),vwapRangeCell(row),dynOfiCell(row)];
 }
 function currentList(){
  if(!result)return [];
  if(mode==='pending')return result.rows.pending;
  return result.rows[filter]||[];
 }
 function currentHeaders(){
  if(mode==='pending')return headers.pending;
  return filter==='excluded'?headers.excluded:headers.pressure;
 }
 function paint(){
  host.querySelector('[data-book-description]').textContent=descriptions[mode];
  modes.forEach(control=>control.setAttribute('aria-pressed',String(control.dataset.bookMode===mode)));
  filterBar.hidden=mode!=='pressure';
  filterButtons.forEach(control=>control.setAttribute('aria-pressed',String(control.dataset.pressureFilter===filter)));
  if(!result)return;
  const {received,requested,failedBatches,retrievedAt,marketOpen,summary,trackedUpdates}=result.data;
  const frozen=result.archived;
  if(frozen){
   host.querySelector('[data-book-description]').textContent='Recorded depth at the time shown. Pressure, order sizes and OFI are historical observations only. Scan again for a current reading.';
  }
  freezeBtn.disabled=!!frozen||!result.rows.live.length;
  freezeBtn.textContent=frozen?'Recorded view':'Freeze for study';
  const sessionLabel=frozen?archivedLabel:marketOpen===false?'Market closed (09:15–15:30 IST)':marketOpen===true?'NSE session open':'Session status unverified';
  const liveCount=result.rows.live.length;
  if(hudEl){
   hudEl.hidden=!liveCount;
   if(liveCount){
    const spreads=result.rows.live.map(r=>r.spreadBps).filter(Number.isFinite);
    const avgSpread=spreads.length?spreads.reduce((s,x)=>s+x,0)/spreads.length:null;
    const tightCount=result.rows.live.filter(r=>Number.isFinite(r.spreadBps)&&r.spreadBps<=10).length;
    const netSkew=(result.rows.live.reduce((s,r)=>s+(Number.isFinite(r.book)?r.book:0),0)/liveCount)*100;
    const bidBarW=Math.max(0,Math.min(100,50+netSkew/2));
    const wallCnt=result.rows.live.filter(r=>r.wallRisk==='WALL_RISK').length;
    hudEl.innerHTML=
     '<div class="kpi"><small>Live Two-Sided</small><strong>'+liveCount+' / '+number(requested)+'</strong><span>'+number(summary?.oneSidedCount??0)+' one-sided</span></div>'+
     '<div class="kpi"><small>Bid vs Ask Dominant</small><strong><span class="positive">'+result.rows.positive.length+'</span> / <span class="negative">'+result.rows.negative.length+'</span></strong><span>Persistent: <span class="positive">'+result.rows.bullish.length+'</span> / <span class="negative">'+result.rows.bearish.length+'</span></span></div>'+
     '<div class="kpi"><small>Tight Liquidity (≤10 bps)</small><strong>'+tightCount+'</strong><span>Avg spread '+(avgSpread!=null?U.num(avgSpread,1)+' bps':'—')+'</span></div>'+
     '<div class="kpi"><small>Spoof / Wall Risk (≥60%)</small><strong class="'+(wallCnt?'amber':'positive')+'">'+wallCnt+'</strong><span>Single L1–L5 level concentrated</span></div>'+
     '<div class="kpi"><small>Net Market Book Skew</small><strong class="'+(netSkew>2?'positive':netSkew<-2?'negative':'')+'">'+(netSkew>0?'+':'')+U.num(netSkew,1)+'%</strong><div class="op-ba-bar" aria-hidden="true"><i style="width:'+bidBarW.toFixed(1)+'%"></i></div></div>';
   }
  }
  const oneSidedCount=summary?.oneSidedCount??result.rows.excluded.filter(r=>r.oneSided).length;
  const excludedCount=result.rows.excluded.length;
  filterButtons.find(b=>b.dataset.pressureFilter==='live').textContent=(frozen?'Recorded (':'Live ranked (')+liveCount+')';
  filterButtons.find(b=>b.dataset.pressureFilter==='bullish').textContent='Persistent bids ('+result.rows.bullish.length+')';
  filterButtons.find(b=>b.dataset.pressureFilter==='bearish').textContent='Persistent offers ('+result.rows.bearish.length+')';
  filterButtons.find(b=>b.dataset.pressureFilter==='excluded').textContent='One-sided & excluded ('+excludedCount+')';
  filterButtons.find(b=>b.dataset.pressureFilter==='positive').textContent='Positive imbalance ('+result.rows.positive.length+')';
  filterButtons.find(b=>b.dataset.pressureFilter==='negative').textContent='Negative imbalance ('+result.rows.negative.length+')';
  const ofiNote=frozen?'':autoSampling?' · Sampling three snapshots…':trackedUpdates>0?' · '+number(trackedUpdates)+' with sampled OFI':liveCount>0?' · Waiting for distinct quote timestamps':'';
  status.textContent=sessionLabel+' · AMFI '+(result.data.capDate||'date unavailable')+' · '+number(received)+' of '+number(requested)+' NSE quotes returned · '+
   number(liveCount)+(frozen?' recorded two-sided · ':' live two-sided · ')+number(oneSidedCount)+' one-sided · '+number(excludedCount)+' excluded from rankings'+
   ofiNote+(failedBatches?' · '+failedBatches+' batches unavailable':'')+' · Captured '+studyTime(retrievedAt);
  panel.hidden=false;
  const query=search.value.trim().toUpperCase();
  const exact=query && result.data.rows.find(r=>r.symbol===query);
  const matched=currentList().filter(row=>{
   const group=row.capRank<=100?'large':row.capRank<=250?'mid':'small';
   return (cap.value==='all'||cap.value===group) && (exact ? row.symbol===query : row.symbol.includes(query));
  });
  const sortMode=sortSel?.value||'persistence';
  if(mode==='pressure'&&filter!=='excluded'){
   matched.sort((a,b)=>{
    if(sortMode==='imbalance')return Math.abs(b.book||0)-Math.abs(a.book||0);
    if(sortMode==='spread')return (a.spreadBps??9999)-(b.spreadBps??9999);
    if(sortMode==='ofi')return Math.abs(b.cumOfi||0)-Math.abs(a.cumOfi||0);
    if(sortMode==='sweep')return (a.sweepBps10L??9999)-(b.sweepBps10L??9999);
    if(sortMode==='wall')return (a.wallRiskPct??999)-(b.wallRiskPct??999);
    return edgeScore(b)-edgeScore(a);
   });
  }
  page=Math.min(page,Math.max(0,Math.ceil(matched.length/25)-1));
  const from=page*25;
  focusLine.textContent='';
  if(exact && mode==='pressure' && cap.value==='all'){
   if(exact.rankable||exact.recorded)focusLine.innerHTML='<strong>'+U.esc(query)+'</strong> · '+imbalanceCell(exact).html+' · '+pressureCell(exact).html+(frozen?'':convictionContext(exact))+depthLadder(exact);
   else focusLine.textContent=query+' · '+(exact.qualityReasons||[]).join(' · ');
  }
  const closedBanner=!query&&marketOpen===false&&!liveCount&&excludedCount>0&&filter!=='excluded'
   ?'<div class="s2p-inline-box" style="margin:10px 0"><strong>NSE Market Closed (09:15–15:30 IST) — Showing Honest Status</strong><p class="small muted" style="margin:4px 0 8px">Upstox returned <b>'+number(received)+'</b> quotes ('+number(oneSidedCount)+' one-sided closing/AMO orders, 0 live two-sided). Live imbalance rankings are disabled after hours so stale bids cannot mislead you.</p><button type="button" data-show-afterhours>Inspect Returned Closing / One-Sided Quotes ('+number(excludedCount)+')</button></div>'
   :'';
  const emptyMsg=query?(exact?'No match under the current filters.':'No matching eligible stock. Coverage is limited to mapped NSE shares in ranks 1–500.'):marketOpen===false&&filter!=='excluded'?
   'Live two-sided imbalance resumes automatically at 09:15 IST.':
   filter!=='excluded'?'No LIVE two-sided order books qualified. Check "One-sided & excluded" for STALE, INCOMPLETE, or ONE-SIDED reasons.':'No excluded snapshots in this scan.';
  const oldScroll=list.querySelector('.table-wrap')?.scrollLeft||0;
  updateStudyTable(list,matched.length?U.table(currentHeaders(),matched.slice(from,from+25).map((row,i)=>cells(row,from+i)))+
   '<div class="actions flow-book-pages"><button type="button" data-prev '+(page===0?'disabled':'')+'>Previous</button><span>'+
   (from+1)+'–'+Math.min(from+25,matched.length)+' of '+matched.length+'</span><button type="button" data-next '+(from+25>=matched.length?'disabled':'')+'>Next</button></div>':
   (closedBanner||U.empty(emptyMsg)));
  const ahBtn=list.querySelector('[data-show-afterhours]');
  if(ahBtn)ahBtn.onclick=()=>{filter='excluded';page=0;paint()};
  const table=list.querySelector('.table-wrap');if(table)table.scrollLeft=oldScroll;
  const prev=list.querySelector('[data-prev]'),next=list.querySelector('[data-next]');
  if(prev)prev.onclick=()=>{page--;paint()};
  if(next)next.onclick=()=>{page++;paint()};
 }
 function scheduleNextPoll(){
  if(!livePolling||!valid())return;
  pollTimer=setTimeout(()=>{
   pollTimer=null;
   if(!livePolling||!valid()){stopLivePoll();return;}
   runScan({fresh:true,keepTable:true});
  },2800);
 }
 function expireIfDue(){
  if(!valid()||!result||result.archived||!result.rows.live.length)return;
  const now=Date.now()-(result.data.clockOffsetMs||0);
  const dayStart=Math.floor((result.data.serverRefMs+19800000)/86400000)*86400000-19800000;
  const until=Math.min(dayStart+930*60000,...result.rows.live.map(r=>Date.parse(r.asOf)+45000));
  clearTimeout(expiryTimer);
  if(now>=until){freeze('Freshness window ended. Scan again for current depth.');return}
  expiryTimer=setTimeout(expireIfDue,until-now+10);
 }
 function hold(){
  generation++;
  stopLivePoll();
  freeze('Study view paused. Use Scan to obtain a fresh snapshot.');
 }
 freezeBtn.onclick=hold;
 function resume(){if(!document.hidden&&valid()&&!host.closest('[data-flow-panel]')?.hidden){
  expireIfDue();
  if(!result&&!inFlight)void runScan();
 }}
 document.addEventListener('visibilitychange',resume);
 host.addEventListener('book-visible',resume);
 cleanup(()=>{generation++;clearTimers();clearTimeout(expiryTimer);document.removeEventListener('visibilitychange',resume);host.removeEventListener('book-visible',resume)});
 async function runScan({fresh=true,keepTable=false,autoSample=0}={}){
  if(document.hidden||!valid()||host.closest('[data-flow-panel]')?.hidden){stopLivePoll();return;}
  if(inFlight)return;
  if(autoSampleTimer){clearTimeout(autoSampleTimer);autoSampleTimer=null;}
  if(pollTimer){clearTimeout(pollTimer);pollTimer=null;}
  const ticket=++generation;
  inFlight=true;
  if(!autoSample)autoSampling=false;
  scan.disabled=true;
  if(!result)status.textContent='Scanning NSE quotes in batches…';
  else if(!keepTable)note.textContent='Refreshing depth…';
  let shouldAutoSample=false,restoredRetry=false;
  try{
   const rawData=await D.api('upstox/order-pressure?scope=nse&compact=1'+(fresh?'&fresh=1':''));
   if(document.hidden||!valid()||host.closest('[data-flow-panel]')?.hidden){stopLivePoll();return;}
   if(ticket!==generation)return;
   const enriched=enrichRows(rawData);
   const grouped=rank(enriched);
   const selected=search.value.trim().toUpperCase();
   if(result?.rows.live.length&&rawData.failedBatches&&selected&&result.rows.live.some(r=>r.symbol===selected)&&!grouped.live.some(r=>r.symbol===selected)){
    stopLivePoll();freeze('Selected stock missing in a partial refresh. Keeping the previous scan.');return;
   }
   if(result?.rows.live.length&&(!grouped.live.length||enriched.serverRefMs<Date.parse(result.data.retrievedAt))){
    stopLivePoll();
    freeze(rawData.marketOpen===false?'Market closed. Last observed depth, not a closing auction.':'Fresh two-sided depth unavailable. Keeping the previous scan.');
    return;
   }
   const first=!result;
   result={data:enriched,rows:grouped};
   note.textContent='';
   if(!grouped.live.length){
    filter='excluded';mode='pressure';
    note.textContent='No live two-sided depth. Only returned observations are shown.';
   }else if(first||filter==='excluded'&&!grouped.excluded.length){filter='live'}
   expireIfDue();
   const liveCount=result.rows.live.length;
   shouldAutoSample=!result.archived&&autoSample<2 && !livePolling && rawData.marketOpen===true && liveCount>0;
   autoSampling=shouldAutoSample;
   paint();
   rememberBook(autoSample===2);
   if(!result.archived&&rawData.marketOpen===true&&liveCount&&(!livePolling||Date.now()-lastDepthStore>=60000)){
    try{storeDepth(localStorage,result.rows.live,Date.now());lastDepthStore=Date.now();}
    catch{note.textContent='Live readings available. Unable to save depth for forward review.'}
   }
   if(livePolling&&(rawData.marketOpen!==true||result.archived))stopLivePoll();
  }catch(error){
   if(!valid()||ticket!==generation)return;
   stopLivePoll();
   if(result){
    freeze(error.status===401?'Broker session unavailable. Recorded data only. Check Data settings.':'Refresh failed. Previous observations retained.');
    if(error.status!==401)return;
   }
   if(valid()&&error.status!==401&&!result){
    status.textContent='Depth unavailable. Checking NSE delivery data…';
    try{
     const report=await getScan();
     if(!valid()||ticket!==generation)return;
     const items=report.rows.filter(x=>x.available&&Number.isFinite(x.deliveryPct)&&capData.ranks[x.symbol]>=1&&capData.ranks[x.symbol]<=500&&(!target||x.symbol===target)).sort((a,b)=>b.turnover-a.turnover).slice(0,20);
     if(!items.length)throw Error();
     status.innerHTML='<h3>NSE delivery · '+U.esc(report.date)+'</h3><p>Order book unavailable. Delivery figures cannot establish bid or ask imbalance.</p>'+U.table(['Stock','Turnover ₹ cr','Delivery %'],items.map(x=>[x.symbol,U.num(x.turnover/100,2),U.num(x.deliveryPct,2)]));
    }catch{if(valid()&&ticket===generation)status.innerHTML=U.error(error)}
    return;
   }
   if(valid()&&error.status===401){
    if(!keepTable){
     try{
      const acc=await D.api('upstox-account').catch(()=>null);
      if(acc?.linked){
       const restored=await D.api('upstox-account',{method:'POST',body:{}}).catch(()=>null);
       if(restored?.linked&&valid()){restoredRetry=true;return;}
      }
     }catch{}
    }
    if(!valid())return;
    if(result)return;
    status.textContent='Live depth unavailable. Checking the latest NSE delivery report…';
    try{
     const report=await getScan();
     if(!valid())return;
     const rows=report.rows.filter(x=>x.available&&Number.isFinite(x.deliveryPct)&&Number.isInteger(capData.ranks[x.symbol])&&capData.ranks[x.symbol]>=1&&capData.ranks[x.symbol]<=500&&(!target||x.symbol===target)).sort((a,b)=>b.turnover-a.turnover).slice(0,20);
     status.innerHTML='<div class="card pad" style="margin-bottom:12px">'+
      '<h3>Activate Live NSE L1–L5 Order Book &amp; Dynamic OFI</h3>'+
      '<p class="muted">Real-time NSE bids, offers, and imbalance require an active Upstox Analytics session (no public unauthenticated exchange feed provides 500-stock L2 depth). Paste your Upstox Analytics Token below to stream live bids &amp; offers immediately:</p>'+
      '<form data-op-connect class="actions" style="flex-wrap:wrap;gap:8px;margin-top:8px">'+
       '<input name="token" type="password" autocomplete="off" spellcheck="false" maxlength="2600" placeholder="Paste Upstox Analytics Token…" required style="min-width:260px;flex:1 1 260px">'+
       '<button type="submit" class="primary">Verify &amp; Scan Live Order Book</button>'+
       '<a class="button" href="https://upstox.com/developer/api-documentation/analytics-token/" target="_blank" rel="noopener noreferrer">Get Token ↗</a>'+
       '<a class="button" href="#connections">Data Settings</a>'+
      '</form><div data-op-connect-msg role="status" class="small" style="margin-top:6px"></div></div>'+
      '<h3>NSE delivery · '+U.esc(report.date)+'</h3><p>End-of-day trading activity only. Live bids, offers and imbalance are unavailable. '+(target?'Selected stock.':'Top 20 by turnover in AMFI ranks 1–500.')+'</p>'+
      (rows.length?U.table(['Stock','Change','Turnover ₹ cr','Delivery %'],rows.map(x=>[x.symbol,U.pctTone(x.change),U.num(x.turnover/100,2),U.num(x.deliveryPct,2)])):U.empty('No eligible NSE delivery record.'));
     const connectForm=status.querySelector('[data-op-connect]');
     const connectMsg=status.querySelector('[data-op-connect-msg]');
     if(connectForm)connectForm.onsubmit=async ev=>{
      ev.preventDefault();
      const btn=connectForm.querySelector('button');
      const token=connectForm.elements.token.value;
      btn.disabled=true;
      connectMsg.innerHTML=U.loading('Verifying Upstox Analytics Token…');
      try{
       await D.api('upstox/connect',{method:'POST',body:{token}});
       connectForm.elements.token.value='';
       if(valid())void runScan({fresh:true,keepTable:false});
      }catch(e){
       if(valid())connectMsg.innerHTML=U.error(e);
      }finally{if(valid())btn.disabled=false;}
     };
    }catch{if(valid())status.textContent='Live depth and the NSE delivery report are currently unavailable.'}
   }else if(valid())status.innerHTML=U.error(error);
  }finally{
   inFlight=false;
   scan.disabled=false;
   if(ticket!==generation)return;
   if(restoredRetry&&valid()){
    void runScan({fresh:true,keepTable:true,autoSample});
   }else if(shouldAutoSample&&valid()&&!livePolling){
    autoSampleTimer=setTimeout(()=>{
     autoSampleTimer=null;
     if(!valid()||livePolling||inFlight)return;
     runScan({fresh:true,keepTable:true,autoSample:autoSample+1});
    },1600);
   }else if(livePolling&&valid()){
    scheduleNextPoll();
   }
  }
 }
 for(const control of modes)control.onclick=()=>{mode=control.dataset.bookMode;page=0;paint()};
 for(const control of filterButtons)control.onclick=()=>{filter=control.dataset.pressureFilter;page=0;paint()};
 cap.onchange=()=>{page=0;paint()};
 if(sortSel)sortSel.onchange=()=>{page=0;paint()};
 search.oninput=()=>{page=0;paint()};
 scan.onclick=()=>runScan({fresh:true,keepTable:false});
 livePollBtn.onclick=()=>{
  if(livePolling){stopLivePoll();return;}
  if(autoSampleTimer){clearTimeout(autoSampleTimer);autoSampleTimer=null;}
  autoSampling=false;
  livePolling=true;
  livePollBtn.setAttribute('aria-pressed','true');
  livePollBtn.textContent='Live 3s: On';
  runScan({fresh:true,keepTable:Boolean(result)});
 };
 restore();
 paint();
 if(target){
  void runScan();
  D.api('conviction-scan').then(data=>{
   const row=data.rows?.find(r=>r.symbol===target);
   if(!valid() || !row)return;
   conviction={...row,date:data.date};
   paint();
  }).catch(()=>{});
 }else{
  setTimeout(()=>{if(valid()&&!inFlight&&!host.closest('[data-flow-panel]')?.hidden)void runScan({fresh:true});},250);
 }
}
