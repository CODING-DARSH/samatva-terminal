const NSE=require('./sector-intelligence.cjs');
const DAY=86400000, IST=19800000, MINUTE=60000;
const MINUTES={m1:1,m3:3,m5:5,m10:10,m15:15,m20:20,m30:30,h1:60,h4:240};
const dateCache=new Map();
const date=t=>{
 const dayNum=Math.floor((t+IST)/DAY);
 let d=dateCache.get(dayNum);
 if(d!==undefined)return d;
 d=new Date(dayNum*DAY).toISOString().slice(0,10);
 if(dateCache.size>4000)dateCache.clear();
 dateCache.set(dayNum,d);
 return d;
};
const clock=(d,h,m)=>Date.parse(d+'T00:00:00Z')-IST+(h*60+m)*MINUTE;
const exchangeFor=symbol=>/(?:\.US$|^US:)/i.test(symbol)?'US':/(?:\.BO$|^SENSEX$|^\^BSESN$)/i.test(symbol)?'BSE':/^(\^|.*=)/.test(symbol)&&symbol!=='^NSEI'?'Unknown':'NSE';
const sessionCache=new Map();
let nseIndexCache=null;
function getNseIndex(){
 if(nseIndexCache)return nseIndexCache;
 const all=NSE.sessionDates('2026-01-01','2028-12-31');
 nseIndexCache=new Map(all.map((d,idx)=>[d,idx]));
 return nseIndexCache;
}
function session(d,exchange){
 if(exchange!=='NSE'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return {type:'unknown'};
 const key=d;
 let hit=sessionCache.get(key);
 if(hit!==undefined)return hit;
 const verified=NSE.isVerifiedYear(d);
 if(!NSE.isSession(d))hit={type:'closed',provisional:!verified};
 else if(NSE.specials?.has(d))hit={type:'special',provisional:!verified};
 else hit={type:'regular',open:clock(d,9,15),close:clock(d,15,30),provisional:!verified};
 if(sessionCache.size>800)sessionCache.clear();
 sessionCache.set(key,hit);
 return hit;
}
const settlementDelay=10*MINUTE;
function dailyCompleted(t,symbol,now,retrievedAt){
 const d=date(t),today=date(now);
 if(d!==today)return d<today;
 const s=session(d,exchangeFor(symbol));
 return s.type==='regular'&&Math.min(now,Date.parse(retrievedAt))>=s.close+settlementDelay;
}
function expectedDaily(symbol,now){
 const today=date(now);
 if(exchangeFor(symbol)!=='NSE')return null;
 const s=session(today,'NSE');
 if(s.type==='regular'&&now>=s.close+settlementDelay)return today;
 return NSE.sessionDates(date(now-14*DAY),date(now-DAY)).at(-1)||null;
}
function interval(t,frame,exchange,first=t,dHint=null,sHint=null){
 const d=dHint||date(t),s=sHint||session(d,exchange);
 if(MINUTES[frame]){
  const end=t+MINUTES[frame]*MINUTE;
  return {open:t,close:s.type==='regular'?Math.min(end,s.close):null};
 }
 const startDate=first===t?d:date(first),start=s.type==='regular'&&startDate===d?s.open:clock(startDate,9,15);
 if(frame==='daily')return {open:s.type==='regular'?s.open:null,close:s.type==='regular'?s.close:null};
 const utc=new Date(d+'T00:00:00Z'),year=utc.getUTCFullYear(),month=utc.getUTCMonth();
 const end=frame==='weekly'?+utc+(6-((utc.getUTCDay()+6)%7))*DAY:
  frame==='monthly'?Date.UTC(year,month+1,0):Date.UTC(year,month<6?6:12,0);
 const endDate=new Date(end).toISOString().slice(0,10);
 const periodEnd=exchange==='NSE'?NSE.sessionDates(startDate,endDate).at(-1):null;
 const last=periodEnd?session(periodEnd,exchange):null;
 const startSess=startDate===d?s:session(startDate,exchange);
 return {open:startSess.type==='regular'?start:null,close:last?.type==='regular'?last.close:null};
}
function validate(raw,{symbol,frame,source,retrievedAt,now=Date.now(),adjustment='Unknown',providerFinalized=false,cutoff,mode='historical',severity={}}){
 const exchange=exchangeFor(symbol),issues=[],bars=[],seen=new Set();
 const counts={warning:0,quarantine:0,rejection:0};
 const issue=(code,level,t)=>{level=Object.hasOwn(counts,severity[code])?severity[code]:level;counts[level]++;if(issues.length<100)issues.push({code,level,t});return level};
 const frequency=new Map();
 for(let i=0;i<raw.length;i++){const t=raw[i]?.t;frequency.set(t,(frequency.get(t)||0)+1);}
 const evaluation=cutoff?Math.min(now,clock(cutoff,23,59)+MINUTE):now;
 const evalDate=date(evaluation),evalYm=evalDate.slice(0,7),evalY=evalDate.slice(0,4),evalM=Number(evalDate.slice(5,7));
 const frameMinMs=(MINUTES[frame]||0)*MINUTE;
 const isMinuteFrame=frameMinMs>0;
 const nseIdx=exchange==='NSE'&&frame==='daily'?getNseIndex():null;
 const instrument=(exchange==='Unknown'?'':exchange+':')+symbol;
 const rAt=retrievedAt||null;
 let previous=null,prevDate=null,prevNseIdx=undefined,latest=null,unknown=0,unknownSchedule=0,zero=0;
 for(let i=0;i<raw.length;i++){
  const b=raw[i],t=b?.t;
  if(!Number.isFinite(t)||t>now+60000||![b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c)||(b.v!=null&&(!Number.isFinite(b.v)||b.v<0))||!Number.isFinite(new Date(t).getTime())){
   issue('invalid-ohlcv','rejection',Number.isFinite(t)?t:null);continue;
  }
  if(frequency.get(t)>1){if(!seen.has(t))issue('duplicate-time','quarantine',t);seen.add(t);continue}
  if(previous!==null&&t<previous){issue('unordered-time','quarantine',t);continue}
  const d=date(t),s=session(d,exchange);
  if(exchange==='NSE'&&s.type==='closed'){
   if(issue('closed-session','warning',t)!=='warning')continue;
  }
  const bounds=isMinuteFrame?{open:t,close:s.type==='regular'?Math.min(t+frameMinMs,s.close):null}:frame==='daily'?{open:s.type==='regular'?s.open:null,close:s.type==='regular'?s.close:null}:interval(t,frame,exchange,b.firstTime,d,s);
  if(s.type==='unknown'||s.type==='special')unknownSchedule++;
  if(isMinuteFrame&&s.type==='regular'&&(t<s.open||t>=s.close||(t-s.open)%frameMinMs!==0)){
   if(issue('off-session-grid','quarantine',t)!=='warning')continue;
  }
  if(nseIdx&&previous!==null){
   const curIdx=nseIdx.get(d);
   if(prevNseIdx!==undefined&&curIdx!==undefined){
    if(curIdx-prevNseIdx>1)issue('missing-session','warning',t);
   }else if(prevDate.startsWith('2026-')&&d.startsWith('2026-')){
    const missing=NSE.sessionDates(prevDate,d).filter(x=>x!==prevDate&&x!==d);
    if(missing.length)issue('missing-session','warning',t);
   }
  }
  if(previous!==null&&isMinuteFrame&&d===prevDate&&t-previous>frameMinMs&&s.type==='regular')issue('intraday-gap','warning',t);
  const incomplete=b.partial===true||(bounds.close!==null&&bounds.close>evaluation);
  const periodElapsed=!isMinuteFrame&&frame!=='daily'&&bounds.close===null&&(
   frame==='weekly'?evaluation>=clock(d,23,59)+(7-((new Date(d+'T00:00:00Z').getUTCDay()+6)%7))*DAY+MINUTE:
   frame==='monthly'?d.slice(0,7)<evalYm:
   d.slice(0,4)<evalY||(d.slice(0,4)===evalY&&Number(d.slice(5,7))<=6&&evalM>6));
  const unknownCompletion=!incomplete&&bounds.close===null&&!providerFinalized&&!periodElapsed;
  if(unknownCompletion)unknown++;
  if(b.v===0&&b.h>b.l)zero++;
  const finalized=incomplete?false:unknownCompletion?null:true;
  bars.push({...b,...(finalized===false?{partial:true}:{}),candle:{exchange,instrument,symbol,sessionDate:d,timeframe:frame,openAt:bounds.open,closeAt:bounds.close,source,retrievedAt:rAt,finalized,adjustment,validation:'schema-checked'}});
  previous=t;prevDate=d;if(nseIdx)prevNseIdx=nseIdx.get(d);latest=t;
 }
 if(unknown)issue('calendar-or-completion-unknown','warning',latest);
 if(unknownSchedule&&!unknown)issue('calendar-coverage-limited','warning',latest);
 if(zero)issue('zero-volume-price-range','warning',latest);
 return {bars,quality:{exchange,source,fetchedAt:rAt,mode,adjustment,counts,issues,rawCount:raw.length,accepted:bars.length,lastCandle:bars.at(-1)?.candle||null,status:!bars.length?'unavailable':Object.values(counts).some(Boolean)?'warnings':'schema-checked',reconciliation:{status:'unavailable',reason:'No independent comparable series was checked.'}}};
}
function reconcile(primary,secondary,{priceTolerance=.001,volumeTolerance=.05}={}){
 if(!primary?.length||!secondary?.length)return {status:'unavailable',reason:'Two comparable series were unavailable.'};
 const a=primary[0].candle,b=secondary[0].candle;
 if(!a||!b||a.source===b.source||a.instrument!==b.instrument||a.timeframe!==b.timeframe||a.adjustment==='Unknown'||a.adjustment!==b.adjustment)return {status:'unavailable',reason:'Sources or candle definitions are not independently comparable.'};
 const reference=new Map(secondary.filter(x=>x.candle.finalized===true).map(x=>[x.t,x]));
 let compared=0,volumeCompared=0;const discrepancies=[];
 for(const row of primary){
  const other=reference.get(row.t);if(!other||row.candle.finalized!==true)continue;
  compared++;const fields=['o','h','l','c'].filter(k=>Math.abs(row[k]/other[k]-1)>priceTolerance);
  if(Number.isFinite(row.v)&&Number.isFinite(other.v)){volumeCompared++;if(Math.abs(row.v-other.v)>Math.max(row.v,other.v)*volumeTolerance)fields.push('v')}
  if(fields.length)discrepancies.push({t:row.t,fields});
 }
 return {status:!compared?'unavailable':discrepancies.length?'discrepancies':'reconciled',compared,volumeCompared,discrepancies,priceTolerance,volumeTolerance};
}
module.exports={validate,reconcile,exchangeFor,session,interval,date,dailyCompleted,expectedDaily};
