import {volumeProfile} from './chart-studies.js';

const finite=Number.isFinite;
const IST_OFFSET_MS=19800000;

const medianStep=values=>{
 const sorted=values.filter(value=>finite(value)&&value>0).sort((a,b)=>a-b);
 const diffs=sorted.slice(1).map((value,index)=>value-sorted[index]).filter(value=>value>0).sort((a,b)=>a-b);
 return diffs.length?diffs[Math.floor(diffs.length/2)]:1;
};

const istDateKey=ms=>new Date(ms+IST_OFFSET_MS).toISOString().slice(0,10);

export function nicePriceStep(lo,hi,targetTicks=9){
 const span=Math.abs(hi-lo);
 if(!(span>0)||!finite(span))return 1;
 const rough=span/Math.max(3,targetTicks);
 const mag=10**Math.floor(Math.log10(rough));
 const norm=rough/mag;
 let stepNorm=10;
 if(norm<=1.2)stepNorm=1;
 else if(norm<=2.45)stepNorm=2;
 else if(norm<=3.2)stepNorm=2.5;
 else if(norm<=5.6)stepNorm=5;
 return stepNorm*mag;
}

export function nicePriceTicks(lo,hi,targetTicks=9){
 if(!finite(lo)||!finite(hi)||hi<=lo)return [];
 const step=nicePriceStep(lo,hi,targetTicks);
 const first=Math.ceil(lo/step)*step;
 const ticks=[];
 for(let v=first;v<=hi+step*1e-6;v+=step){
  ticks.push(Number(v.toFixed(6)));
  if(ticks.length>24)break;
 }
 return ticks;
}

export function technicalPriceZones(bars,index){
 while(index>=0&&bars[index]?.partial)index--;
 const bar=bars[index],price=bar?.c;
 if(!bar||!finite(price)||price<=0)return [];
 const first=Math.max(0,index-119),window=bars.slice(first,index+1);
 const atr=finite(bar.atr)&&bar.atr>0?bar.atr:price*.003;
 const tolerance=Math.max(price*.001,atr*.22),candidates=[];
 const add=(value,side,source)=>{
  if(finite(value)&&value>0&&side&&source)candidates.push({value,side,source});
 };
 for(let i=first;i<=index;i++){
  for(const event of bars[i]?.structure?.events||[]){
   if(!/^(SH|HH|LH|EQH|SL|LL|HL|EQL)$/.test(event.type||''))continue;
   add(event.price,/H/.test(event.type)?'resistance':'support','Confirmed swing');
  }
 }
 add(bar.context?.high,'resistance','Prior 20-bar range');
 add(bar.context?.low,'support','Prior 20-bar range');
 for(const period of [20,50,200]){
  add(bar['ema'+period],bar['ema'+period]<price?'support':'resistance','EMA '+period);
 }
 add(bar.sessionVWAP,bar.sessionVWAP<price?'support':'resistance','Session VWAP');
 const profile=volumeProfile(window.slice(-Math.min(window.length,60)));
 if(profile){
  add(profile.poc,profile.poc<price?'support':'resistance','Estimated volume POC');
  add(profile.vah,profile.vah<price?'support':'resistance','Estimated volume VAH');
  add(profile.val,profile.val<price?'support':'resistance','Estimated volume VAL');
 }
 const clusters=[];
 for(const item of candidates){
  if((item.side==='support'&&item.value>=price)||(item.side==='resistance'&&item.value<=price))continue;
  let cluster=clusters.find(current=>current.side===item.side&&Math.abs(current.center-item.value)<=tolerance);
  if(!cluster){cluster={side:item.side,values:[],sources:new Set(),center:item.value};clusters.push(cluster);}
  cluster.values.push(item.value);
  cluster.sources.add(item.source);
  cluster.center=cluster.values.reduce((sum,value)=>sum+value,0)/cluster.values.length;
 }
 const halfWidth=Math.max(price*.0002,atr*.035);
 const ordered=clusters.map(cluster=>{
  const touches=window.filter(row=>row.l<=cluster.center&&row.h>=cluster.center).length;
  const low=Math.min(...cluster.values)-halfWidth,high=Math.max(...cluster.values)+halfWidth;
  return {...cluster,low:Math.max(Number.EPSILON,low),high,price:cluster.center,
   distancePct:(cluster.center/price-1)*100,reference:'chart close',touches,references:[...cluster.sources].sort()};
 }).sort((a,b)=>b.references.length-a.references.length||b.touches-a.touches||
  Math.abs(a.distancePct)-Math.abs(b.distancePct));
 const sides={support:[],resistance:[]};
 for(const zone of ordered)if(sides[zone.side].length<3)sides[zone.side].push(zone);
 return [...sides.support,...sides.resistance];
}

export function derivativePriceZones(snapshot){
 const spot=snapshot?.spot;
 if(!finite(spot)||spot<=0||!Array.isArray(snapshot.rows))return [];
 const spacing=medianStep(snapshot.rows.map(row=>row.strike)),half=spacing/2,candidates=[];
 for(const [key,side,label] of [['put','support','Put'],['call','resistance','Call']]){
  const rows=snapshot.rows.filter(row=>finite(row.strike)&&row.strike>0&&
   (side==='support'?row.strike<=spot:row.strike>=spot)&&finite(row[key]?.oi)&&row[key].oi>0);
  if(!rows.length)continue;
  const peak=[...rows].sort((a,b)=>b[key].oi-a[key].oi)[0];
  candidates.push({strike:peak.strike,side,label,kind:'Highest '+label+' OI',oi:peak[key].oi,changeOI:peak[key].changeOI,optionPrice:peak[key].price,premiumChangePct:peak[key].premiumChangePct});
  const addition=[...rows].filter(row=>finite(row[key]?.changeOI)&&row[key].changeOI>0&&
    Math.abs(row.strike-peak.strike)>=spacing)
   .sort((a,b)=>b[key].changeOI-a[key].changeOI)[0];
  if(addition)candidates.push({strike:addition.strike,side,label,kind:'Largest '+label+' OI increase',
   oi:addition[key].oi,changeOI:addition[key].changeOI,optionPrice:addition[key].price,premiumChangePct:addition[key].premiumChangePct});
 }
 return candidates.map(zone=>({
  ...zone,price:zone.strike,low:Math.max(Number.EPSILON,zone.strike-half),high:zone.strike+half,
  distancePct:(zone.strike/spot-1)*100,reference:'option spot',references:[snapshot.source||'Option-chain OI'],
 })).sort((a,b)=>a.side.localeCompare(b.side)||Math.abs(a.distancePct)-Math.abs(b.distancePct));
}

export function buildBuyerLadder({anchor,dailySigma,confluences=[],side='spot',futuresBasis=0,reference='anchor',sigmaSource='ATR'}={}){
 if(!finite(anchor)||anchor<=0||!finite(dailySigma)||dailySigma<=0){
  return {anchor:null,dailySigma:null,sigmaSource,neutralZone:null,ce:[],pe:[],all:[]};
 }
 const ceMults=[0.10,0.30,0.55];
 const peMults=[0.10,0.30,0.52];
 const snapRadius=dailySigma*0.065;
 const minStep=dailySigma*0.14;
 const dec=anchor>=1000?1:2;
 const roundPx=v=>Number(v.toFixed(dec));
 const halfBand=Math.max(anchor*0.0002,dailySigma*0.025);

 const snapTier=(rawTarget,mult,dir,prevPrice)=>{
  const nearby=confluences
   .filter(c=>finite(c.value)&&Math.abs(c.value-rawTarget)<=snapRadius)
   .filter(c=>prevPrice==null?true:(dir>0?c.value-prevPrice>=minStep:prevPrice-c.value>=minStep))
   .sort((a,b)=>(b.weight-a.weight)||(Math.abs(a.value-rawTarget)-Math.abs(b.value-rawTarget)));
  const snapped=nearby[0]||null;
  const chosen=snapped?snapped.value:rawTarget;
  const safeVal=prevPrice!=null&&(dir>0?chosen-prevPrice<minStep:prevPrice-chosen<minStep)?rawTarget:chosen;
  const refs=[`${dir>0?'+':'−'}${mult.toFixed(2)}σ expected move (${sigmaSource})`];
  if(snapped){
   const uniq=[...new Set(nearby.filter(n=>Math.abs(n.value-safeVal)<=snapRadius*0.6).map(n=>n.source))];
   refs.push(...uniq.slice(0,3));
  }
  const distPct=(safeVal/anchor-1)*100;
  return {
   price:roundPx(safeVal),
   rawTarget:roundPx(rawTarget),
   low:roundPx(Math.max(Number.EPSILON,safeVal-halfBand)),
   high:roundPx(safeVal+halfBand),
   distancePct:distPct,
   sigmaMult:Number((dir*mult).toFixed(2)),
   touches:snapped?.touches||0,
   score:snapped?snapped.weight+1:1,
   oiTagged:nearby.some(n=>n.kind==='oi'),
   references:refs,
   reference:side==='futures'&&futuresBasis?'futures basis':reference,
   side:dir>0?'resistance':'support',
  };
 };

 const ce=[],pe=[];
 let prevCe=null;
 ceMults.forEach((m,i)=>{
  const item=snapTier(anchor+m*dailySigma,m,1,prevCe);
  prevCe=item.price;
  ce.push({...item,tag:'CE'+(i+1)});
 });
 let prevPe=null;
 peMults.forEach((m,i)=>{
  const item=snapTier(anchor-m*dailySigma,m,-1,prevPe);
  prevPe=item.price;
  pe.push({...item,tag:'PE'+(i+1)});
 });
 return {
  anchor:roundPx(anchor),
  dailySigma:roundPx(dailySigma),
  sigmaSource,
  neutralZone:[pe[0].price,ce[0].price],
  ce,
  pe,
  all:[...ce,...pe],
 };
}

export function precisionBattleLevels(bars,index,derivativesData=null,{useFuturesBasis=false}={}){
 while(index>=0&&bars[index]?.partial)index--;
 const bar=bars[index],price=bar?.c;
 if(!bar||!finite(price)||price<=0)return {spotPrice:null,anchor:null,dailySigma:null,sigmaSource:null,neutralZone:null,ce:[],pe:[],all:[],oiWalls:[]};

 const start=Math.max(0,index-239),window=bars.slice(start,index+1);
 const atr=finite(bar.atr)&&bar.atr>0?bar.atr:price*.003;
 const raw=[];

 // Group intraday bars by IST date to compute daily H-L range and session landmarks
 const dayMap=new Map();
 for(const row of window){
  if(!finite(row.t))continue;
  const k=istDateKey(row.t);
  let bucket=dayMap.get(k);
  if(!bucket){bucket=[];dayMap.set(k,bucket);}
  bucket.push(row);
 }
 const dayKeys=[...dayMap.keys()].sort();
 const isIntraday=window.length>=2&&((window.at(-1).t-window[0].t)/Math.max(1,window.length-1))<12*3600000;

 // Compute 1σ daily expected move: prefer option-implied ATM IV, fallback to daily ATR * 0.75
 let dailySigma=null,sigmaSource='Daily ATR';
 const atmIv=derivativesData?.summary?.atmIV??derivativesData?.atmIV;
 if(finite(atmIv)&&atmIv>2&&atmIv<150){
  dailySigma=price*(atmIv/100)/Math.sqrt(252);
  sigmaSource=`ATM IV ${atmIv.toFixed(1)}%`;
 }else if(isIntraday){
  const fullDays=dayKeys.slice(0,-1).map(k=>{
   const b=dayMap.get(k);
   return b.length>=5?Math.max(...b.map(r=>r.h))-Math.min(...b.map(r=>r.l)):null;
  }).filter(v=>finite(v)&&v>0);
  if(fullDays.length>=2){
   const sorted=[...fullDays].sort((a,b)=>a-b);
   const med=sorted[Math.floor(sorted.length/2)];
   dailySigma=med*0.75;
   sigmaSource=`${fullDays.length}d median range`;
  }else{
   const avgStepMs=Math.max(60000,(window.at(-1).t-window[0].t)/Math.max(1,window.length-1));
   const barsPerDay=Math.max(1,Math.min(75,(6.25*3600000)/avgStepMs));
   dailySigma=atr*Math.sqrt(barsPerDay)*0.55;
   sigmaSource='Scaled intraday ATR';
  }
 }else{
  dailySigma=atr*0.75;
  sigmaSource='Daily ATR (14)';
 }
 dailySigma=Math.max(price*0.004,Math.min(price*0.055,dailySigma));

 const basis=(useFuturesBasis&&finite(derivativesData?.futuresBasis))?derivativesData.futuresBasis:0;
 const push=(value,weight,source,kind='tech')=>{
  if(!finite(value)||value<=0)return;
  if(Math.abs(value-price)/price>0.03)return;
  raw.push({value:value+basis,weight,source,kind});
 };

 if(dayKeys.length>=2){
  const prevBars=dayMap.get(dayKeys[dayKeys.length-2]);
  const pdh=Math.max(...prevBars.map(r=>r.h));
  const pdl=Math.min(...prevBars.map(r=>r.l));
  const pdc=prevBars[prevBars.length-1].c;
  const range=pdh-pdl;
  if(finite(pdh)&&finite(pdl)&&finite(pdc)&&range>=0){
   push(pdh,2.2,'PDH','session');
   push(pdl,2.2,'PDL','session');
   push(pdc,1.8,'PDC','session');
   const pp=(pdh+pdl+pdc)/3,bc=(pdh+pdl)/2,tc=2*pp-bc;
   push(pp,2.0,'Pivot PP','pivot');
   push(tc,1.5,'CPR TC','pivot');
   push(bc,1.5,'CPR BC','pivot');
   push(pdc+range*1.1/12,1.3,'Camarilla H1','camarilla');
   push(pdc+range*1.1/6,1.5,'Camarilla H2','camarilla');
   push(pdc+range*1.1/4,2.0,'Camarilla H3','camarilla');
   push(pdc+range*1.1/2,1.9,'Camarilla H4','camarilla');
   push(pdc-range*1.1/12,1.3,'Camarilla L1','camarilla');
   push(pdc-range*1.1/6,1.5,'Camarilla L2','camarilla');
   push(pdc-range*1.1/4,2.0,'Camarilla L3','camarilla');
   push(pdc-range*1.1/2,1.9,'Camarilla L4','camarilla');
  }
 }else if(index>=1){
  const prev=bars[index-1],pp=(prev.h+prev.l+prev.c)/3,range=prev.h-prev.l;
  push(prev.h,2.0,'Prev High','session');
  push(prev.l,2.0,'Prev Low','session');
  push(pp,1.8,'Pivot PP','pivot');
  push(prev.c+range*1.1/4,1.9,'Camarilla H3','camarilla');
  push(prev.c-range*1.1/4,1.9,'Camarilla L3','camarilla');
 }

 const todayBars=dayKeys.length?dayMap.get(dayKeys[dayKeys.length-1]):[];
 if(todayBars.length>1){
  push(todayBars[0].o,1.5,'Session Open','session');
  const firstTime=todayBars[0].t;
  const ibBars=todayBars.filter(r=>r.t<=firstTime+45*60000);
  if(ibBars.length){
   push(Math.max(...ibBars.map(r=>r.h)),1.8,'IB High','session');
   push(Math.min(...ibBars.map(r=>r.l)),1.8,'IB Low','session');
  }
  push(Math.max(...todayBars.map(r=>r.h)),1.4,'Day High','session');
  push(Math.min(...todayBars.map(r=>r.l)),1.4,'Day Low','session');
 }
 if(finite(bar.sessionVWAP))push(bar.sessionVWAP,1.9,'Session VWAP','vwap');

 const vpSlice=window.slice(-Math.min(window.length,120));
 const profile=volumeProfile(vpSlice);
 if(profile){
  push(profile.poc,1.9,'Volume POC','vp');
  push(profile.vah,1.4,'Value Area High','vp');
  push(profile.val,1.4,'Value Area Low','vp');
 }

 for(let i=Math.max(0,index-120);i<=index;i++){
  for(const ev of bars[i]?.structure?.events||[]){
   if(!/^(SH|HH|LH|EQH|SL|LL|HL|EQL)$/.test(ev.type||''))continue;
   push(ev.price,1.7,/H/.test(ev.type)?'Swing High':'Swing Low','swing');
  }
 }
 for(const p of [20,50,200])if(finite(bar['ema'+p]))push(bar['ema'+p],1.0,'EMA '+p,'ema');

 const oiWalls=[];
 if(derivativesData?.available){
  (derivativesData.ceWalls||[]).forEach((w,idx)=>{
   push(w.strike,idx===0?2.6:2.0,'Call OI Wall ('+Math.round(w.strike)+')','oi');
   oiWalls.push({tag:'R'+(idx+1),side:'resistance',strike:w.strike,oi:w.oi});
  });
  (derivativesData.peWalls||[]).forEach((w,idx)=>{
   push(w.strike,idx===0?2.6:2.0,'Put OI Wall ('+Math.round(w.strike)+')','oi');
   oiWalls.push({tag:'S'+(idx+1),side:'support',strike:w.strike,oi:w.oi});
  });
  if(finite(derivativesData.maxPain))push(derivativesData.maxPain,1.8,'Max Pain','oi');
 }

 // Choose equilibrium anchor tightly around live action (never distant monthly pivots)
 let anchorSpot=price,refLabel='chart close';
 if(isIntraday&&finite(bar.sessionVWAP)&&Math.abs(bar.sessionVWAP-price)<=dailySigma*0.6){
  anchorSpot=bar.sessionVWAP;
  refLabel='Session VWAP';
 }
 const ladder=buildBuyerLadder({
  anchor:anchorSpot+basis,
  dailySigma,
  confluences:raw,
  side:basis?'futures':'spot',
  futuresBasis:basis,
  reference:refLabel,
  sigmaSource,
 });

 // Compute 30m Opening Range Breakout (ORB) confirmation state — causal (cuts morning whipsaws ~50% in IS/OOS test)
 let orbHigh=null,orbLow=null,orbReady=false;
 if(isIntraday&&todayBars.length){
  const t0=todayBars[0].t;
  const orbBars=todayBars.filter(r=>r.t<t0+30*60000);
  if(orbBars.length){
   orbHigh=Number((Math.max(...orbBars.map(r=>r.h))+basis).toFixed(anchorSpot>=1000?1:2));
   orbLow=Number((Math.min(...orbBars.map(r=>r.l))+basis).toFixed(anchorSpot>=1000?1:2));
   orbReady=(bar.t-t0)>=30*60000||todayBars.length>=3;
  }
 }
 const liveRef=price+basis;
 const ce1=ladder.ce[0]?.price,ce2=ladder.ce[1]?.price,pe1=ladder.pe[0]?.price,pe2=ladder.pe[1]?.price;
 let status='CHOP_ZONE',label='CHOP — STAY OUT',tone='neutral';
 if(isIntraday&&todayBars.length&&!orbReady){
  status='WAIT_ORB';label='WAIT 30m ORB';tone='warn';
 }else if(finite(ce2)&&liveRef>=ce2){
  status='EXTENDED_CE';label='EXTENDED CE — NO CHASE';tone='warn';
 }else if(finite(pe2)&&liveRef<=pe2){
  status='EXTENDED_PE';label='EXTENDED PE — NO CHASE';tone='warn';
 }else if(finite(ce1)&&liveRef>ce1){
  if(!orbReady||!finite(orbHigh)||liveRef>orbHigh){status='CE_CONFIRMED';label='CE CONFIRMED';tone='good';}
  else{status='UNCONFIRMED_CE';label='CE · INSIDE ORB';tone='warn';}
 }else if(finite(pe1)&&liveRef<pe1){
  if(!orbReady||!finite(orbLow)||liveRef<orbLow){status='PE_CONFIRMED';label='PE CONFIRMED';tone='bad';}
  else{status='UNCONFIRMED_PE';label='PE · INSIDE ORB';tone='warn';}
 }
 const executionState={
  status,label,tone,orbReady,orbHigh,orbLow,
  stopLoss:ladder.anchor,
  plan:'SL ~ Anchor · 50% @ T1 (level 2) → move SL to entry → trail 50% to level 3',
 };
 return {spotPrice:liveRef,...ladder,oiWalls,executionState};
}
