'use strict';
const {csv,sectorKey}=require('./rotation.cjs');
const {isSession}=require('./sector-intelligence.cjs');
const sectors=require('../cloud/rotation-sectors.json');
const base='https://nsearchives.nseindia.com',DAY=86400000;
const fmt=ms=>new Date(ms).toISOString().slice(0,10);
const stamp=date=>date.split('-').reverse().join('');
const value=v=>v==null||!String(v).trim()||!Number.isFinite(Number(v))?null:Number(v);
const valid=v=>Number.isFinite(v)&&v>0;
const sessionDay=ms=>isSession(fmt(ms));
const equityFields=['SYMBOL','SERIES','PREV_CLOSE','CLOSE_PRICE','TTL_TRD_QNTY','TURNOVER_LACS','DELIV_PER','DELIV_QTY'];
const equityURL=date=>base+'/products/content/sec_bhavdata_full_'+stamp(date)+'.csv';
const bulkDealsURL=base+'/content/equities/bulk.csv';
const blockDealsURL=base+'/content/equities/block.csv';
const eventCalendarURL='https://www.nseindia.com/api/event-calendar?index=equities';
const indexSnapshotURL='https://www.nseindia.in/api/allIndices';
const nseApi='https://www.nseindia.in/api/';
const today=()=>fmt(Date.now()+19800000);
const fiiDiiURL='https://www.nseindia.com/api/fiidiiTradeReact';
const isEdgeRuntime=()=>typeof caches!=='undefined'&&Boolean(caches?.default);

function parseEqBhav(body){
 const rows=[];
 if(!body)return rows;
 const nl=body.indexOf('\n');
 if(nl<0)return rows;
 const header=body.slice(0,nl).trim().split(',');
 const col={};
 for(let i=0;i<header.length;i++)col[header[i].replace(/"/g,'').trim().toUpperCase()]=i;
 const iSym=col.SYMBOL,iSer=col.SERIES,iPrev=col.PREV_CLOSE,iClose=col.CLOSE_PRICE,
  iQty=col.TTL_TRD_QNTY,iTurn=col.TURNOVER_LACS,iDelPct=col.DELIV_PER,iDelQty=col.DELIV_QTY;
 if(iSym==null||iSer==null)return rows;
 const maxCol=Math.max(iSym,iSer,iPrev??-1,iClose??-1,iQty??-1,iTurn??-1,iDelPct??-1,iDelQty??-1);
 const colStart=new Int32Array(maxCol+1),colEnd=new Int32Array(maxCol+1);
 const len=body.length;
 let pos=nl+1;
 const hasQuotes=body.indexOf('"')>=0;
 const cleanSlice=(a,b)=>{
  while(a<b&&body.charCodeAt(a)<=32)a++;
  while(b>a&&body.charCodeAt(b-1)<=32)b--;
  if(!hasQuotes)return a<b?body.slice(a,b):'';
  if(b-a>=2&&body.charCodeAt(a)===34&&body.charCodeAt(b-1)===34){
   a++;b--;
   while(a<b&&body.charCodeAt(a)<=32)a++;
   while(b>a&&body.charCodeAt(b-1)<=32)b--;
  }
  const s=a<b?body.slice(a,b):'';
  return s.indexOf('"')>=0?s.replace(/"/g,''):s;
 };
 const isEqSpan=(a,b)=>{
  while(a<b&&body.charCodeAt(a)<=32)a++;
  while(b>a&&body.charCodeAt(b-1)<=32)b--;
  if(hasQuotes&&b-a>=2&&body.charCodeAt(a)===34&&body.charCodeAt(b-1)===34){
   a++;b--;
   while(a<b&&body.charCodeAt(a)<=32)a++;
   while(b>a&&body.charCodeAt(b-1)<=32)b--;
  }
  return b-a===2&&body.charCodeAt(a)===69&&body.charCodeAt(a+1)===81;
 };
 while(pos<len){
  let end=body.indexOf('\n',pos);
  if(end<0)end=len;
  let lineEnd=end;
  if(lineEnd>pos&&body.charCodeAt(lineEnd-1)===13)lineEnd--;
  if(lineEnd>pos){
   const eqAt=body.indexOf('EQ',pos);
   if(eqAt>=0&&eqAt<lineEnd){
    let colIdx=0,s=pos;
    while(s<=lineEnd&&colIdx<=maxCol){
     let comma=body.indexOf(',',s);
     if(comma<0||comma>lineEnd)comma=lineEnd;
     colStart[colIdx]=s;colEnd[colIdx]=comma;colIdx++;
     if(comma===lineEnd)break;
     s=comma+1;
    }
    if(colIdx>iSer&&isEqSpan(colStart[iSer],colEnd[iSer])&&colIdx>iSym){
     const symbol=cleanSlice(colStart[iSym],colEnd[iSym]);
     if(symbol){
      const raw=i=>i!=null&&i<colIdx?body.slice(colStart[i],colEnd[i]):undefined;
      rows.push({
       SYMBOL:symbol,
       SERIES:'EQ',
       PREV_CLOSE:raw(iPrev),
       CLOSE_PRICE:raw(iClose),
       TTL_TRD_QNTY:raw(iQty),
       TURNOVER_LACS:raw(iTurn),
       DELIV_PER:raw(iDelPct),
       DELIV_QTY:raw(iDelQty)
      });
     }
    }
   }
  }
  pos=end+1;
 }
 return rows;
}
function snapshotTime(timestamp){
 const match=/^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2})(?::(\d{2}))?$/.exec(timestamp||'');
 const month=match&&'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(match[2].toLowerCase())+1;
 return month?Date.parse(`${match[3]}-${String(month).padStart(2,'0')}-${match[1]}T${match[4]}:${match[5]||'00'}+05:30`):NaN;
}
function equityBreadth(report,withAnalytics=true){
 const counts=new Map(),rows=[];
 for(let i=0;i<report.length;i++){
  const row=report[i];
  if(row.SERIES!=='EQ'||!row.SYMBOL)continue;
  counts.set(row.SYMBOL,(counts.get(row.SYMBOL)||0)+1);
 }
 let up=0,down=0,flat=0,changeSum=0,totalTurnover=0,advTurnover=0;
 let advLiquid=0,advHighDeliv=0,extremeUp=0,extremeDown=0;
 const analyticsOn=withAnalytics===true,withRows=withAnalytics!=='counts';
 const changes=analyticsOn?[]:null,delivs=analyticsOn?[]:null,turnovers=analyticsOn?[]:null;
 for(let i=0;i<report.length;i++){
  const r=report[i];
  if(r.SERIES!=='EQ'||counts.get(r.SYMBOL)!==1)continue;
  const prev=value(r.PREV_CLOSE),close=value(r.CLOSE_PRICE);
  if(!valid(prev)||!valid(close))continue;
  const change=(close/prev-1)*100;
  if(change>0)up++;else if(change<0)down++;else flat++;
  if(withRows){
   const volume=value(r.TTL_TRD_QNTY),turnover=value(r.TURNOVER_LACS),delivery=value(r.DELIV_PER),deliveryQty=value(r.DELIV_QTY);
   rows.push({symbol:r.SYMBOL,close,change,volume,turnover,delivery,deliveryQty});
   if(analyticsOn){
    changes.push(change);
    changeSum+=change;
    if(change>=5)extremeUp++;else if(change<=-5)extremeDown++;
    if(Number.isFinite(turnover)&&turnover>=0){
     totalTurnover+=turnover;
     turnovers.push(turnover);
     if(change>0)advTurnover+=turnover;
    }
    if(Number.isFinite(delivery)&&delivery>=0&&delivery<=100){
     delivs.push(delivery);
     if(change>0&&Number.isFinite(turnover)&&turnover>=100){
      advLiquid++;
      if(delivery>=45)advHighDeliv++;
     }
    }
   }
  }
 }
 if(!analyticsOn)return {rows,universe:counts.size,total:up+down+flat,up,down,flat,analytics:null};
 changes.sort((a,b)=>a-b);
 delivs.sort((a,b)=>a-b);
 turnovers.sort((a,b)=>b-a);
 const mid=arr=>!arr.length?null:(arr.length%2?arr[(arr.length-1)/2]:(arr[arr.length/2-1]+arr[arr.length/2])/2);
 const top10=turnovers.slice(0,10).reduce((s,v)=>s+v,0);
 const analytics={
  equalWeightMovePct:rows.length?changeSum/rows.length:null,
  medianMovePct:mid(changes),
  totalTurnoverCr:totalTurnover>0?totalTurnover/100:null,
  advTurnoverSharePct:totalTurnover>0?100*advTurnover/totalTurnover:null,
  deliveryConvictionPct:advLiquid>0?100*advHighDeliv/advLiquid:null,
  advLiquidCount:advLiquid,
  medianDeliveryPct:mid(delivs),
  top10TurnoverSharePct:totalTurnover>0?100*top10/totalTurnover:null,
  extremeUp5Pct:extremeUp,
  extremeDown5Pct:extremeDown
 };
 return {rows,universe:counts.size,total:rows.length,up,down,flat,analytics};
}
function participationRows(reports,symbols){
 const matching=reports.map(report=>{
  const rows=new Map(),dups=new Set();
  for(const row of report.rows){
   if(row.SERIES!=='EQ'||!symbols.includes(row.SYMBOL))continue;
   if(rows.has(row.SYMBOL))dups.add(row.SYMBOL);
   rows.set(row.SYMBOL,row);
  }
  for(const symbol of dups)rows.delete(symbol);
  return rows;
 });
 const ratio=(current,prior)=>{
  const known=prior.filter(v=>v!==null&&v>=0);
  const mean=known.length?known.reduce((sum,v)=>sum+v,0)/known.length:0;
  return {ratio:current!==null&&current>=0&&known.length>=3&&mean>0?current/mean:null,count:known.length};
 };
 return symbols.map(symbol=>{
  const [today,...previous]=matching.map(report=>report.get(symbol));
  const turnover=value(today?.TURNOVER_LACS),deliveryQty=value(today?.DELIV_QTY);
  return {symbol,turnover,deliveryQty,deliveryPct:value(today?.DELIV_PER),
   relativeTurnover:ratio(turnover,previous.map(row=>value(row?.TURNOVER_LACS))),
   relativeDelivery:ratio(deliveryQty,previous.map(row=>value(row?.DELIV_QTY))),available:Boolean(today)};
 });
}
function classifyFlowRegime({change,relativeTurnover,deliveryPct,deliveryDelta}){
 if(!Number.isFinite(relativeTurnover)||!Number.isFinite(deliveryPct))return 'NEUTRAL';
 if(change>=1.5&&relativeTurnover>=1.5&&deliveryPct>=45&&(deliveryDelta==null||deliveryDelta>=0))return 'CONVICTION_BREAKOUT';
 if(change>=-1&&change<=2.5&&relativeTurnover>=1.4&&deliveryPct>=50&&Number.isFinite(deliveryDelta)&&deliveryDelta>=5)return 'STEALTH_ACCUMULATION';
 if(change>=2&&relativeTurnover>=1.8&&(deliveryPct<25||(Number.isFinite(deliveryDelta)&&deliveryDelta<=-6)))return 'SPECULATIVE_CHURN';
 if(change<=-1.5&&relativeTurnover>=1.5&&deliveryPct>=45)return 'DISTRIBUTION_WARNING';
 return 'NEUTRAL';
}
function create(P){
  const report=(url,fields)=>P.cached('monitor:'+url,async()=>{
    const edge=isEdgeRuntime();
    const cacheUrl='https://equora-edge-cache.internal/nse-csv-v1/'+encodeURIComponent(url);
    if(edge){
      try{const hit=await caches.default.match(cacheUrl);if(hit)return await hit.json();}catch{}
    }
    const body=(await P.fetchRaw(url,{timeout:4500})).body;
    const parsed=fields===equityFields?parseEqBhav(body):csv(body,fields);
    if(edge&&Array.isArray(parsed)&&parsed.length){
      try{await caches.default.put(cacheUrl,new Response(JSON.stringify(parsed),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=21600'}}));}catch{}
    }
    return parsed;
  },3600000);
  async function latest(anchor,makeURL,fields,attempts=4){
    let tried=0;
    for(let i=0;i<10&&tried<attempts;i++){
      const day=anchor-i*DAY;
      if(!sessionDay(day))continue;
      tried++;
      const date=fmt(day),url=makeURL(date);
      try{const rows=await report(url,fields);if(rows.length)return{date,url,rows};}catch{}
    }
    return null;
  }
  const anchor=()=>{
    const now=new Date(Date.now()+19800000);
    let day=Date.parse(fmt(+now))-(now.getUTCHours()*60+now.getUTCMinutes()<930?DAY:0);
    while(!sessionDay(day))day-=DAY;
    return day;
  };
  const indexURL=date=>base+'/content/indices/ind_close_all_'+stamp(date)+'.csv';
  const indexFields=['INDEX NAME','CLOSING INDEX VALUE','CHANGE(%)'];
  async function breadth(view){
    const expected=fmt(anchor());
    const result=await latest(anchor(),equityURL,equityFields);
    if(!result)throw Error('No recent NSE equity closing report returned.');
    const {rows,...coverage}=equityBreadth(result.rows);
    const top=(field,filter=()=>true)=>rows.filter(row=>Number.isFinite(row[field])&&filter(row)).sort((a,b)=>b[field]-a[field]).slice(0,15);
    let ranges=null;
    const rangeURL=base+'/content/equities/CM_52_wk_High_low_'+stamp(result.date)+'.csv';
    if(view==='full')try{
      const raw=await P.fetchRaw(rangeURL,{timeout:4500});
      const header=raw.body.split(/\r?\n/)[0].split(',').map(s=>s.replace(/"/g,'').trim().toUpperCase());
      const high=header.find(s=>/52.*HIGH/.test(s)&&!/DATE/.test(s)),low=header.find(s=>/52.*LOW/.test(s)&&!/DATE/.test(s));
      if(high&&low&&header.includes('SYMBOL')){
        const rangeRows=csv(raw.body,['SYMBOL',high,low]),map=new Map(rangeRows.map(r=>[r.SYMBOL,r]));
        const joined=rows.flatMap(r=>{const source=map.get(r.symbol),hi=value(source?.[high]),lo=value(source?.[low]);return valid(hi)&&valid(lo)?[{...r,high:hi,low:lo,fromHigh:(r.close/hi-1)*100,fromLow:(r.close/lo-1)*100}]:[]});
        ranges={url:rangeURL,covered:joined.length,nearHigh:[...joined].sort((a,b)=>Math.abs(a.fromHigh)-Math.abs(b.fromHigh)).slice(0,15),nearLow:[...joined].sort((a,b)=>Math.abs(a.fromLow)-Math.abs(b.fromLow)).slice(0,15)};
      }
    }catch{}
    return{date:result.date,url:result.url,expected,...coverage,
      ...(view==='universe'?{rows}:{}),
      gainers:top('change',r=>r.change>0),losers:rows.filter(r=>r.change<0).sort((a,b)=>a.change-b.change).slice(0,15),
      volume:top('volume'),delivery:top('deliveryQty'),ranges};
  }
  const priorSessions=(date,count)=>{
   const dates=[];
   for(let ms=Date.parse(date)-DAY;dates.length<count;ms-=DAY)if(sessionDay(ms))dates.push(fmt(ms));
   return dates;
  };
  async function equityHistory(date,count){
   const dates=priorSessions(date,count),result=[];
   for(let i=0;i<dates.length;i+=6){
    result.push(...await Promise.all(dates.slice(i,i+6).map(async date=>{
     const url=equityURL(date);
     try{const rows=await report(url,equityFields);return rows.length?{date,url,rows}:null;}catch{return null;}
    })));
   }
   return result.filter(Boolean);
  }
  async function equityCountFor(url){
   return P.cached('monitor:cnt:'+url,async()=>{
    const edge=isEdgeRuntime();
    if(edge){
     try{
      const cUrl='https://equora-edge-cache.internal/mm-cnt-v1/'+encodeURIComponent(url);
      const hit=await caches.default.match(cUrl);
      if(hit)return await hit.json();
     }catch{}
    }
    try{
     const rows=await report(url,equityFields);
     if(!rows.length)return null;
     const br=equityBreadth(rows,'counts');
     const summary={date:url.match(/(\d{8})/)?.[1]?url.match(/(\d{8})/)[1].replace(/^(\d{2})(\d{2})(\d{4})$/,'$3-$2-$1'):null,universe:br.universe,total:br.total,up:br.up,down:br.down,flat:br.flat};
     if(edge&&summary.total>0){
      try{
       const cUrl='https://equora-edge-cache.internal/mm-cnt-v2/'+encodeURIComponent(url);
       await caches.default.put(cUrl,new Response(JSON.stringify(summary),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=3600'}}));
      }catch{}
     }
     return summary;
    }catch{return null;}
   },3600000);
  }
  async function equityCountHistory(date,count){
   const dates=priorSessions(date,count),result=[];
   for(let i=0;i<dates.length;i+=6){
    result.push(...await Promise.all(dates.slice(i,i+6).map(d=>equityCountFor(equityURL(d)))));
   }
   return result.filter(Boolean);
  }
  async function breadthStatistics(){
   const close=await breadth('universe');
   const edge=isEdgeRuntime();
   const lookback=edge?12:25,minComparable=edge?10:20;
   const comparable=row=>row.universe>0&&row.total/row.universe>=.95&&Math.abs(row.universe/close.universe-1)<=.10;
   const balance=row=>(row.up-row.down)/row.total;
   const ratio=row=>(row.up+row.down)>0?100*row.up/(row.up+row.down):null;
   const rawSample=comparable(close)?(await equityCountHistory(close.date,lookback)).filter(comparable):[];
   const reading=close.total?balance(close):null;
   const percentile=rawSample.length>=minComparable?100*rawSample.reduce((sum,row)=>sum+(balance(row)<reading?1:balance(row)===reading?0.5:0),0)/rawSample.length:null;
   const series=[close,...rawSample];
   const avgRatio=n=>{
    const vals=series.slice(0,n).map(ratio).filter(Number.isFinite);
    return vals.length?vals.reduce((s,v)=>s+v,0)/vals.length:null;
   };
   const advRatioLatestPct=ratio(close),advRatio5dPct=avgRatio(5),advRatio10dPct=avgRatio(10);
   const netBalance10dMeanPct=series.slice(0,10).length?100*series.slice(0,10).reduce((s,r)=>s+(r.total?balance(r):0),0)/series.slice(0,10).length:null;
   const zweigThrustActive=Boolean((advRatio10dPct>=61.5)||(advRatio5dPct>=63));
   const washoutZone=Boolean(advRatio10dPct!==null&&advRatio10dPct<=35);
   // Build chronological Breadth "Worm" (Cumulative Net A-D Line + EMA5-EMA10 adapted McClellan Oscillator)
   const chrono=series.filter(r=>r&&r.total>0).map((r,idx)=>({
    date:r.date||(`S-${idx}`),
    up:r.up,down:r.down,flat:r.flat,total:r.total,
    netAd:(r.up||0)-(r.down||0),
    advPct:(r.up+r.down)>0?Number((100*r.up/(r.up+r.down)).toFixed(1)):null,
   })).reverse();
   let cum=0,emaFast=null,emaSlow=null,summation=0;
   const kFast=2/(5+1),kSlow=2/(10+1);
   const wormSeries=chrono.map(pt=>{
    cum+=pt.netAd;
    emaFast=emaFast==null?pt.netAd:pt.netAd*kFast+emaFast*(1-kFast);
    emaSlow=emaSlow==null?pt.netAd:pt.netAd*kSlow+emaSlow*(1-kSlow);
    const osc=Number((emaFast-emaSlow).toFixed(0));
    summation+=osc;
    return {...pt,cumAd:cum,oscillator:osc,summation:Math.round(summation)};
   });
   const lastWorm=wormSeries.at(-1)||null;
   const wormSlope5=wormSeries.length>=2?lastWorm.cumAd-wormSeries[Math.max(0,wormSeries.length-6)].cumAd:0;
   const wormTrend=wormSlope5>400?'RISING':wormSlope5<-400?'FALLING':'FLAT';
   const regimeLabel=zweigThrustActive?'Broad Breadth Thrust Zone':washoutZone?'Oversold Breadth Washout Zone':
    (advRatio5dPct>=55&&close.analytics?.advTurnoverSharePct>=55)?'Healthy Risk-On Expansion':
    (advRatio5dPct>=50&&close.analytics?.advTurnoverSharePct<45)?'Divergent / Narrow Buying':'Balanced / Selective Participation';
   return {date:close.date,percentile,sample:rawSample.length,lookback,minComparable,advRatioLatestPct,advRatio5dPct,advRatio10dPct,netBalance10dMeanPct,zweigThrustActive,washoutZone,regimeLabel,
    worm:{trend:wormTrend,slope5:wormSlope5,latestCumAd:lastWorm?.cumAd??0,latestOsc:lastWorm?.oscillator??0,latestSummation:lastWorm?.summation??0,series:wormSeries}};
  }
  async function fiiDiiSnapshot(){
   try{
    const rows=await P.fetchJson(fiiDiiURL,{timeout:6000});
    if(!Array.isArray(rows)||!rows.length)return {available:false,reason:'NSE FII/DII report returned no rows.'};
    const pick=rx=>rows.find(r=>rx.test(String(r?.category||'')));
    const norm=r=>r?{category:r.category,date:r.date||null,buyValue:value(r.buyValue),sellValue:value(r.sellValue),netValue:value(r.netValue)}:null;
    const fii=norm(pick(/FII|FPI/i)),dii=norm(pick(/DII/i));
    if(!fii&&!dii)return {available:false,reason:'FII/DII categories unavailable in response.'};
    const combinedNet=(Number.isFinite(fii?.netValue)&&Number.isFinite(dii?.netValue))?fii.netValue+dii.netValue:null;
    const stance=Number.isFinite(fii?.netValue)&&Number.isFinite(dii?.netValue)?(
     fii.netValue>0&&dii.netValue>0?'COORDINATED_INFLOW':
     fii.netValue<0&&dii.netValue<0?'COORDINATED_OUTFLOW':
     fii.netValue<0&&dii.netValue>0?(dii.netValue>=Math.abs(fii.netValue)?'DII_ABSORBING_FII_SELLING':'FII_OUTFLOW_PARTIALLY_OFFSET'):
     'FII_BUYING_DII_BOOKING'
    ):'UNCLASSIFIED';
    return {available:true,asOf:fii?.date||dii?.date||null,fii,dii,combinedNet,stance,source:'NSE India Daily Institutional Cash Activity',sourceUrl:'https://www.nseindia.com/reports/fii-dii'};
   }catch(e){
    return {available:false,reason:e?.message||'NSE FII/DII feed temporarily unavailable.'};
   }
  }
  const eqMapCache=new WeakMap();
  function eqMapFor(packet){
   const hit=eqMapCache.get(packet.rows);
   if(hit)return hit;
   const br=equityBreadth(packet.rows,false).rows,map=new Map();
   for(let i=0;i<br.length;i++){const row=br[i];map.set(row.symbol,row);}
   eqMapCache.set(packet.rows,map);
   return map;
  }
  async function flowStudy(symbols){
   const latestReport=await latest(anchor(),equityURL,equityFields);
   if(!latestReport)throw Error('No recent NSE equity closing report returned.');
   const baselineWindow=20,minSessions=15;
   const earlier=await equityHistory(latestReport.date,baselineWindow);
   const selected=symbols?.length?new Set(symbols):null;
   const cacheKey=selected?'monitor:flowStudy:'+latestReport.date+':'+symbols.join(','):'monitor:flowStudy:'+latestReport.date+':'+baselineWindow+':'+minSessions;
   const compute=()=>{
    const packets=[latestReport,...earlier];
    const history=packets.map(eqMapFor);
    const universe=symbols||[...history[0].keys()];
    const hLen=history.length;
    const rows=new Array(universe.length);
    let convBreakouts=0,stealthAccumulation=0,speculativeChurn=0,distributionWarnings=0,multiDayStreaks=0,distributionStreaks=0;
    for(let idx=0;idx<universe.length;idx++){
     const symbol=universe[idx];
     const today=history[0].get(symbol);
     if(!today){rows[idx]={symbol,available:false};continue;}
     const todayDPct=Number.isFinite(today.deliveryQty)&&today.deliveryQty>=0&&today.volume>0&&today.deliveryQty<=today.volume?100*today.deliveryQty/today.volume:null;
     let turnSum=0,turnCnt=0,delivSum=0,delivSqSum=0,delivCnt=0,qtySum=0,qtyCnt=0;
     for(let i=1;i<hLen;i++){
      const r=history[i].get(symbol);
      if(!r)continue;
      if(Number.isFinite(r.turnover)&&r.turnover>=0){turnSum+=r.turnover;turnCnt++;}
      if(Number.isFinite(r.deliveryQty)&&r.deliveryQty>=0){
       qtySum+=r.deliveryQty;qtyCnt++;
       if(r.volume>0&&r.deliveryQty<=r.volume){
        const dp=100*r.deliveryQty/r.volume;
        delivSum+=dp;delivSqSum+=dp*dp;delivCnt++;
       }
      }
     }
     const meanTurn=turnCnt?turnSum/turnCnt:null;
     const relTurnover=Number.isFinite(today.turnover)&&today.turnover>=0&&turnCnt>=minSessions&&meanTurn>0?today.turnover/meanTurn:null;
     const meanDeliv=delivCnt?delivSum/delivCnt:null;
     const delivRatioOk=todayDPct!==null&&delivCnt>=minSessions&&meanDeliv>0;
     const deliveryDelta=delivRatioOk?todayDPct-meanDeliv:null;
     const meanQty=qtyCnt?qtySum/qtyCnt:null;
     let deliveryZScore=null;
     if(delivCnt>=minSessions&&todayDPct!==null&&delivCnt>1){
      const variance=Math.max(0,(delivSqSum-delivCnt*meanDeliv*meanDeliv)/(delivCnt-1));
      const sd=Math.sqrt(variance);
      if(sd>1.0)deliveryZScore=(todayDPct-meanDeliv)/sd;
     }
     let obsCount=0,turnoverTotal=0,weightedChangeSum=0;
     let totalDeliveredLakh=0,signedDeliveredLakh=0;
     let accumulationStreak=0,distributionStreak=0,accOpen=true,distOpen=true;
     for(let i=0;i<hLen;i++){
      const r=history[i].get(symbol);
      const dPct=r&&Number.isFinite(r.deliveryQty)&&r.deliveryQty>=0&&r.volume>0&&r.deliveryQty<=r.volume?100*r.deliveryQty/r.volume:null;
      if(r&&Number.isFinite(r.turnover)&&r.turnover>=0){
       obsCount++;
       turnoverTotal+=r.turnover;
       weightedChangeSum+=r.change*r.turnover;
       if(dPct!==null){
        const dl=r.turnover*(dPct/100);
        totalDeliveredLakh+=dl;
        signedDeliveredLakh+=(r.change>0?dl:r.change<0?-dl:0);
       }
      }
      if(accOpen||distOpen){
       const qtyHigh=meanQty>0&&Number.isFinite(r?.deliveryQty)&&r.deliveryQty>=1.15*meanQty;
       const pctHigh=meanDeliv>0&&dPct!==null&&dPct>=Math.max(45,meanDeliv+4);
       const elevated=r&&(qtyHigh||pctHigh);
       if(accOpen&&elevated&&r.change>=-0.75)accumulationStreak++;
       else accOpen=false;
       if(distOpen&&elevated&&r.change<=-0.75)distributionStreak++;
       else distOpen=false;
      }
     }
     const netDeliveryBiasPct=totalDeliveredLakh>0?(100*signedDeliveredLakh)/totalDeliveredLakh:null;
     const flowRegime=classifyFlowRegime({change:today.change,relativeTurnover:relTurnover,deliveryPct:todayDPct,deliveryDelta});
     const deliveredValueLakh=Number.isFinite(today.turnover)&&today.turnover>=0&&todayDPct!==null?today.turnover*(todayDPct/100):null;
     const stealthScore=Math.max(-100,Math.min(100,Math.round(
      (deliveryDelta??0)*1.5+
      (deliveryZScore??0)*10+
      accumulationStreak*11-
      distributionStreak*12+
      ((netDeliveryBiasPct??0)*0.22)+
      ((relTurnover??1)-1)*8
     )));
     if(!symbols){
      if(flowRegime==='CONVICTION_BREAKOUT')convBreakouts++;
      else if(flowRegime==='STEALTH_ACCUMULATION')stealthAccumulation++;
      else if(flowRegime==='SPECULATIVE_CHURN')speculativeChurn++;
      else if(flowRegime==='DISTRIBUTION_WARNING')distributionWarnings++;
      if(accumulationStreak>=2)multiDayStreaks++;
      if(distributionStreak>=2)distributionStreaks++;
     }
     rows[idx]={symbol,available:true,change:today.change,turnover:today.turnover,deliveredValueLakh,
      deliveredValueCr:deliveredValueLakh!==null?deliveredValueLakh/100:null,
      relativeTurnover:relTurnover,turnoverSessions:turnCnt,
      deliveryPct:todayDPct,deliveryDelta,deliveryZScore,deliverySessions:delivCnt,
      accumulationStreak,distributionStreak,netDeliveryBiasPct,stealthScore,flowRegime,
      turnoverWeightedMove:obsCount>=minSessions+1&&turnoverTotal>0?weightedChangeSum/turnoverTotal:null};
    }
    const summary=symbols?null:{convBreakouts,stealthAccumulation,speculativeChurn,distributionWarnings,multiDayStreaks,distributionStreaks};
    return {date:latestReport.date,expected:fmt(anchor()),reports:earlier.length,baselineWindow,minSessions,summary,rows};
   };
   return cacheKey?P.cached(cacheKey,async()=>compute(),120000):compute();
  }
  async function sectorRanks(){
   const current=await latest(anchor(),indexURL,indexFields);
   if(!current)throw Error('No recent NSE index closing report returned.');
   const dates=priorSessions(current.date,40);
   const checkpoints=await Promise.all([5,10,20,40].map(async n=>{
    try{return await report(indexURL(dates[n-1]),indexFields);}catch{return [];}
   }));
   const closes=[current.rows,...checkpoints].map(rows=>new Map(rows.map(row=>[sectorKey(row['INDEX NAME']),value(row['CLOSING INDEX VALUE'])])));
   const excess=(name,start,end)=>{
    const before=closes[start],after=closes[end],key=sectorKey(name),market=sectorKey('Nifty 50');
    const prices=[before.get(key),after.get(key),before.get(market),after.get(market)];
    return prices.every(valid)?100*(prices[1]/prices[0]-prices[3]/prices[2]):null;
   };
   const rows=sectors.map(({name})=>({name,short:excess(name,1,0),long:excess(name,3,0),priorShort:excess(name,2,1),priorLong:excess(name,4,3)}));
   for(const [now,prior,field] of [['short','priorShort','shortRankChange'],['long','priorLong','longRankChange']]){
    const comparable=rows.filter(row=>Number.isFinite(row[now])&&Number.isFinite(row[prior]));
    for(const row of comparable)row[field]=comparable.filter(other=>other[prior]>row[prior]).length-comparable.filter(other=>other[now]>row[now]).length;
   }
   return {date:current.date,expected:fmt(anchor()),rows};
  }
  async function indexSnapshot(){
    const snapshot=await P.fetchJson(indexSnapshotURL,{timeout:8000});
    const at=snapshotTime(snapshot.timestamp);
    if(!Number.isFinite(at)||at>Date.now()+60000||!Array.isArray(snapshot.data))throw Error('NSE index snapshot unavailable.');
    const counts=row=>{
      const values=[row.advances,row.declines,row.unchanged].map(value);
      return values.every(n=>Number.isSafeInteger(n)&&n>=0)&&values.some(n=>n>0)?values:null;
    };
    const change=row=>valid(row?.last)&&valid(row.previousClose)?100*(row.last/row.previousClose-1):null;
    const benchmark=change(snapshot.data.find(r=>r.index==='NIFTY 50'));
    const categories=new Set(['BROAD MARKET INDICES','SECTORAL INDICES','INDICES ELIGIBLE IN DERIVATIVES']);
    const seen=new Set(),indices=[];
    for(const row of snapshot.data){
      const numbers=counts(row);
      if(!categories.has(row.key)||typeof row.index!=='string'||seen.has(row.index)||!numbers)continue;
      seen.add(row.index);
      const [up,down,flat]=numbers;
      indices.push({name:row.index,up,down,flat,total:up+down+flat});
    }
    const rows=snapshot.data.filter(r=>r.key==='SECTORAL INDICES'&&change(r)!==null).map(r=>({name:r.index,price:r.last,move:change(r),excess:benchmark===null?null:change(r)-benchmark})).sort((a,b)=>b.move-a.move);
    const quotes=new Map();
    for(const row of snapshot.data){
      if((!categories.has(row.key)&&row.index!=='INDIA VIX')|| !valid(row.last)||quotes.has(row.index))continue;
      quotes.set(row.index,{name:row.index,price:row.last,pct:change(row)??value(row.percentChange)});
    }
    return {at,rows,indices,quotes:[...quotes.values()]};
  }
  async function intradayMovers(){
    const snapshots=await Promise.allSettled(['gainers','loosers'].map(index=>P.fetchJson(nseApi+'live-analysis-variations?index='+index,{timeout:7500})));
    const groups=snapshots.map((result,index)=>{
      const data=result.value?.allSec;
      const at=snapshotTime(data?.timestamp);
      const rows=(Array.isArray(data?.data)?data.data:[]).flatMap(row=>{
        const change=value(row.perChange),price=value(row.ltp);
        if(row.series!=='EQ'||typeof row.symbol!=='string'||!valid(price)||!Number.isFinite(change)||change*(index?-1:1)<=0)return [];
        return [{symbol:row.symbol,price,change,turnover:/^[\d,.]+ (?:K|L|Cr|C)$/i.test(row.turnover||'')?row.turnover:null}];
      });
      return Number.isFinite(at)&&at<=Date.now()+60000?{at,rows}:null;
    });
    if(groups.every(group=>!group))throw Error('NSE intraday movers are temporarily unavailable.');
    return {gainers:groups[0],decliners:groups[1],source:'NSE intraday equity movers'};
  }
  async function activeFutures(){
    const data=await P.fetchJson(nseApi+'liveEquity-derivatives?index=stock_fut',{timeout:7500});
    const at=snapshotTime(data?.timestamp);
    if(!Number.isFinite(at)||at>Date.now()+60000||fmt(at+19800000)!==today()||Math.floor((at+19800000)/60000)%1440<555)return {at:null,rows:[]};
    const rows=(Array.isArray(data?.data)?data.data:[]).flatMap(row=>{
      const expiryTime=snapshotTime(row.expiryDate+' 12:00');
      const expiry=Number.isFinite(expiryTime)?fmt(expiryTime):null;
      const price=value(row.lastPrice),oi=value(row.openInterest);
      if(row.instrumentType!=='FUTSTK'||typeof row.underlying!=='string'||!valid(price)||!Number.isFinite(oi)||oi<0||!expiry||expiry<today())return [];
      return [{symbol:row.underlying,contract:row.contract,expiry,price,oi,change:value(row.change),source:'NSE active stock futures'}];
    });
    return {at,rows};
  }
  async function sectorPerformance(dailyOnly=false){
    const current=await latest(anchor(),indexURL,indexFields);
    if(!current)throw Error('No recent NSE sector closing report returned.');
    const reference=Date.parse(current.date);
    const windows=[['1W',7],['1M',30],['3M',91],['6M',182],['1Y',365]];
    const sources=dailyOnly?[]:await Promise.all(windows.map(async ([name,days])=>[name,await latest(reference-days*DAY,indexURL,indexFields)]));
    const map=result=>new Map((result?.rows||[]).map(r=>[sectorKey(r['INDEX NAME']),r]));
    const active=map(current),comparisons=sources.map(([name,source])=>[name,map(source)]);
    const rows=sectors.map(s=>{
      const key=sectorKey(s.name),latest=active.get(key),close=value(latest?.['CLOSING INDEX VALUE']);
      const values=Object.fromEntries(comparisons.map(([name,earlier])=>{const prior=value(earlier.get(key)?.['CLOSING INDEX VALUE']);return[name,valid(prior)&&valid(close)?(close/prior-1)*100:null]}));
      return{name:s.name,returns:{'1D':value(latest?.['CHANGE(%)']),...values}};
    });
    return{date:current.date,rows,sources:[{window:'1D',date:current.date,url:current.url},...sources.map(([window,source])=>({window,date:source?.date,url:source?.url}))]};
  }
  async function participation(symbols){
   const current=await latest(anchor(),equityURL,equityFields);
   if(!current)throw Error('No recent NSE equity closing report returned.');
   const reference=Date.parse(current.date);
   const candidates=Array.from({length:14},(_,i)=>reference-(i+1)*DAY)
    .filter(ms=>isSession(fmt(ms))).slice(0,8).map(fmt);
   const baseline=await Promise.all(candidates.map(async date=>{
    const url=equityURL(date);
    try{const rows=await report(url,equityFields);return rows.length?{date,rows,url}:null}catch{return null}
   }));
   const reports=[current,...baseline.filter(Boolean).slice(0,5)];
   return {date:current.date,sources:reports.map(({date,url})=>({date,url})),rows:participationRows(reports,symbols)};
  }
  const parseNseDate=str=>{
   const m=/^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(String(str||'').trim());
   if(!m)return null;
   const idx=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase());
   return idx<0?null:`${m[3]}-${String(idx+1).padStart(2,'0')}-${m[1]}`;
  };
  async function fetchDealsAll(){
   const reqFields=['DATE','SYMBOL','SECURITY NAME','CLIENT NAME','BUY/SELL','QUANTITY TRADED','TRADE PRICE / WGHT. AVG. PRICE'];
   const parseFeed=(res,dealType)=>{
    if(res.status!=='fulfilled'||!res.value?.body)return {ok:false,rows:[]};
    const txt=String(res.value.body).trimStart();
    if(!txt||txt.startsWith('<'))return {ok:false,rows:[]};
    try{
     const hdrLine=txt.split(/\r?\n/,1)[0].toUpperCase();
     if(!hdrLine.includes('SYMBOL')||!hdrLine.includes('CLIENT'))return {ok:false,rows:[]};
     const rows=csv(res.value.body,reqFields).flatMap(r=>{
      const sym=String(r.SYMBOL||'').trim().toUpperCase();
      const side=String(r['BUY/SELL']||'').trim().toUpperCase();
      const qty=value(String(r['QUANTITY TRADED']||'').replace(/,/g,''));
      const price=value(String(r['TRADE PRICE / WGHT. AVG. PRICE']||'').replace(/,/g,''));
      if(!sym||!['BUY','SELL'].includes(side)||!valid(qty)||!valid(price))return [];
      return [{
       date:parseNseDate(r.DATE)||String(r.DATE||'').trim(),
       symbol:sym,
       securityName:String(r['SECURITY NAME']||'').trim(),
       client:String(r['CLIENT NAME']||'').trim(),
       side,
       qty,
       price,
       valueCr:(qty*price)/1e7,
       dealType
      }];
     });
     return {ok:true,rows};
    }catch{return {ok:false,rows:[]};}
   };
   const [bulkRes,blockRes]=await Promise.allSettled([
    P.fetchRaw(bulkDealsURL,{timeout:5500}),
    P.fetchRaw(blockDealsURL,{timeout:5500})
   ]);
   const pBulk=parseFeed(bulkRes,'BULK');
   const pBlock=parseFeed(blockRes,'BLOCK');
   let bulkDeals=pBulk.rows,blockDeals=pBlock.rows;
   if(!pBulk.ok&&!pBlock.ok){
    try{
     const apiData=await P.fetchJson(nseApi+'snapshot-capital-market-largedeal',{timeout:5500});
     const parseApiArr=(arr,dealType)=>(Array.isArray(arr)?arr:[]).flatMap(r=>{
      const sym=String(r.symbol||'').trim().toUpperCase();
      const rawSide=String(r.buySell||r.side||'').trim().toUpperCase();
      const side=rawSide==='BUY'||rawSide==='B'?'BUY':rawSide==='SELL'||rawSide==='S'?'SELL':'';
      const qty=value(String(r.qty||r.quantityTraded||'').replace(/,/g,''));
      const price=value(String(r.watp||r.tradePrice||'').replace(/,/g,''));
      if(!sym||!side||!valid(qty)||!valid(price))return [];
      return [{
       date:parseNseDate(r.date)||String(r.date||fmt(anchor())).trim(),
       symbol:sym,
       securityName:String(r.name||r.securityName||sym).trim(),
       client:String(r.clientName||'Institutional Client').trim(),
       side,qty,price,valueCr:(qty*price)/1e7,dealType
      }];
     });
     bulkDeals=parseApiArr(apiData?.BULK_DEALS_DATA,'BULK');
     blockDeals=parseApiArr(apiData?.BLOCK_DEALS_DATA,'BLOCK');
     if(!bulkDeals.length&&!blockDeals.length&&(!apiData||(!Array.isArray(apiData.BULK_DEALS_DATA)&&!Array.isArray(apiData.BLOCK_DEALS_DATA)))){
      return {available:false,reason:'NSE Bulk & Block deal archives temporarily unavailable.',deals:[],bySymbol:[],sources:[bulkDealsURL,blockDealsURL]};
     }
    }catch{
     return {available:false,reason:'NSE Bulk & Block deal archives temporarily unavailable.',deals:[],bySymbol:[],sources:[bulkDealsURL,blockDealsURL]};
    }
   }
   const allDeals=[...blockDeals,...bulkDeals].sort((a,b)=>b.valueCr-a.valueCr);
   const symMap=new Map();
   for(const d of allDeals){
    let cur=symMap.get(d.symbol);
    if(!cur){
     cur={symbol:d.symbol,securityName:d.securityName,buyQty:0,sellQty:0,buyValQty:0,sellValQty:0,buyValueCr:0,sellValueCr:0,dealCount:0,types:new Set(),clients:[]};
     symMap.set(d.symbol,cur);
    }
    cur.dealCount++;
    cur.types.add(d.dealType);
    if(d.side==='BUY'){cur.buyQty+=d.qty;cur.buyValueCr+=d.valueCr;cur.buyValQty+=d.qty*d.price;}
    else{cur.sellQty+=d.qty;cur.sellValueCr+=d.valueCr;cur.sellValQty+=d.qty*d.price;}
    if(cur.clients.length<4)cur.clients.push(`${d.side} ${d.client} (₹${d.valueCr.toFixed(1)}Cr)`);
   }
   const bySymbol=[...symMap.values()].map(s=>({
    symbol:s.symbol,
    securityName:s.securityName,
    buyQty:s.buyQty,
    sellQty:s.sellQty,
    netQty:s.buyQty-s.sellQty,
    buyValueCr:s.buyValueCr,
    sellValueCr:s.sellValueCr,
    netValueCr:s.buyValueCr-s.sellValueCr,
    totalValueCr:s.buyValueCr+s.sellValueCr,
    vwapBuy:s.buyQty>0?s.buyValQty/s.buyQty:null,
    vwapSell:s.sellQty>0?s.sellValQty/s.sellQty:null,
    dealCount:s.dealCount,
    dealTypes:[...s.types],
    topClients:s.clients
   })).sort((a,b)=>b.totalValueCr-a.totalValueCr);
   return {
    available:true,
    date:allDeals[0]?.date||fmt(anchor()),
    bulkCount:bulkDeals.length,
    blockCount:blockDeals.length,
    deals:allDeals.slice(0,80),
    bySymbol:bySymbol.slice(0,60),
    sources:[
     {label:'NSE Bulk Deals CSV',url:bulkDealsURL},
     {label:'NSE Block Deals CSV',url:blockDealsURL}
    ]
   };
  }
  async function bulkBlockDeals(filterSymbol=null){
   const packet=await P.cached('market-monitor:deals:'+fmt(anchor()),fetchDealsAll,900000);
   if(!filterSymbol)return packet;
   const sym=String(filterSymbol).trim().toUpperCase();
   const deals=(packet.deals||[]).filter(d=>d.symbol===sym);
   const summary=(packet.bySymbol||[]).find(s=>s.symbol===sym)||null;
   return {...packet,symbol:sym,deals,summary};
  }
  async function fetchEventCalendar(){
   try{
    const rows=await P.fetchJson(eventCalendarURL,{timeout:5500});
    if(!Array.isArray(rows))return {available:false,reason:'Unexpected NSE event calendar payload.',upcoming:[],bySymbol:{}};
    const todayIso=new Date(Date.now()+19800000).toISOString().slice(0,10);
    const todayMs=Date.parse(todayIso);
    const bySymbol={};
    const upcoming=[];
    for(const r of rows){
     const sym=String(r?.symbol||'').trim().toUpperCase();
     const iso=parseNseDate(r?.date);
     if(!sym||!iso)continue;
     const daysUntil=Math.round((Date.parse(iso)-todayMs)/DAY);
     if(daysUntil<-1||daysUntil>45)continue;
     const purpose=String(r?.purpose||'').trim();
     const desc=String(r?.bm_desc||'').trim();
     const combined=`${purpose} ${desc}`;
     const hazardLevel=/result|financial|audited|unaudited|buyback|bonus|split/i.test(combined)?'HIGH':
      /fund\s*rais|dividend|right|merger|demerg|amalgam/i.test(combined)?'ELEVATED':'INFO';
     const ev={symbol:sym,company:String(r?.company||'').trim(),date:iso,displayDate:String(r?.date||'').trim(),daysUntil,purpose,description:desc.slice(0,260),hazardLevel};
     upcoming.push(ev);
     if(!bySymbol[sym])bySymbol[sym]=[];
     bySymbol[sym].push(ev);
    }
    upcoming.sort((a,b)=>a.daysUntil-b.daysUntil||(a.hazardLevel==='HIGH'?-1:1));
    return {available:true,asOf:todayIso,count:upcoming.length,upcoming:upcoming.slice(0,100),bySymbol,sourceUrl:'https://www.nseindia.com/companies-listing/corporate-filings-event-calendar'};
   }catch(e){
    return {available:false,reason:e?.message||'NSE event calendar temporarily unavailable.',upcoming:[],bySymbol:{}};
   }
  }
  async function eventCalendar(filterSymbol=null){
   const packet=await P.cached('market-monitor:events:'+fmt(anchor()),fetchEventCalendar,1800000);
   if(!filterSymbol)return packet;
   const sym=String(filterSymbol).trim().toUpperCase();
   const events=packet.bySymbol?.[sym]||[];
   return {available:packet.available,asOf:packet.asOf||null,symbol:sym,events,reason:packet.reason||null,sourceUrl:packet.sourceUrl||null};
  }
  return {participation,flowStudy,bulkBlockDeals,eventCalendar,expectedEquityDate:()=>fmt(anchor()),
    intradayMovers:()=>P.cached('nse:intraday-movers',intradayMovers,25000),
    activeFutures:()=>P.cached('nse:active-futures',activeFutures,20000),
      fiiDiiSnapshot:()=>P.cached('market-monitor:fii-dii:'+fmt(anchor()),fiiDiiSnapshot,120000),
      flowScan:()=>P.cached('market-monitor:flow-scan:'+fmt(anchor()),async()=>{
        const edge=isEdgeRuntime();
        const key='https://equora-edge-cache.internal/flow-scan-v1/'+fmt(anchor());
        if(edge){try{const hit=await caches.default.match(key);if(hit)return await hit.json();}catch{}}
        const res=await flowStudy();
        if(edge&&res?.rows?.length){try{await caches.default.put(key,new Response(JSON.stringify(res),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=600'}}));}catch{}}
        return res;
      },300000),
    sectorRanks:()=>P.cached('market-monitor:sector-ranks:'+fmt(anchor()),sectorRanks,120000),
    breadthStatistics:()=>P.cached('market-monitor:breadth-stats:'+fmt(anchor()),breadthStatistics,300000),
    breadth:view=>P.cached('market-monitor:breadth:'+fmt(anchor())+':'+view,()=>breadth(view),120000),
    indexSnapshot:()=>P.cached('nse:index-snapshot',indexSnapshot,20000),
    sectorPerformance:dailyOnly=>P.cached('market-monitor:sectors:'+fmt(anchor())+':'+Boolean(dailyOnly),()=>sectorPerformance(dailyOnly),120000)};
}
module.exports={create,participationRows};
