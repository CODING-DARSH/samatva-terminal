import calendar from './sector-intelligence.cjs';

const model='nse-full-v2';
const open=d=>Date.parse(d+'T09:15:00+05:30');
const close=d=>Date.parse(d+'T15:30:00+05:30');
const round=x=>Math.round(x*10000)/10000;
const validScore=x=>Number.isFinite(x)&&Math.abs(x)<=100;
const ticker=/^[A-Z0-9][A-Z0-9&.-]{0,29}$/;
function parse(s){
 try{const o=JSON.parse(s);return o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length?o:null}catch{return null}
}

// Roll forward one exchange session at a time, retaining only open positions.
// A data gap never moves the entry or exit onto a more convenient session.
export function ledger(dates,now){
 const rows=[],issues={missingPrices:[],missingScores:[],badPublications:[],invalidRows:0};
 let active=[],lastAt=0,latest=null,regime=null;
 const until=new Map();
 function daily(i,packet){
  const date=dates[i],prices=parse(packet?.prices);
  let scores=parse(packet?.signals);
  const at=Date.parse(packet?.published_at);
  if(!prices)issues.missingPrices.push(date);
  if(!scores)issues.missingScores.push(date);
  else if(!Number.isFinite(at)||at<close(date)||at>now||at<=lastAt||dates[i+1]&&at>=open(dates[i+1])){
   issues.badPublications.push(date);scores=null;
  }
  if(scores)lastAt=at;
  for(const t of active){
   const {r,side,col,start}=t;
   const bar=prices?.[r.symbol],score=scores?.[r.symbol]?.[col];
   if(!validScore(score))r.incomplete=true;
   else if(!r.flip&&score*side<0){r.flip=date;r.to=score}
   if(!Array.isArray(bar)||bar.length!==5||!bar.every(Number.isFinite))t.bad=true;
   else if(!t.bad){
    const [o,h,l,c,f]=bar;
    if(!(o>0&&c>0&&l>0&&h>l&&h>=Math.max(o,c)&&l<=Math.min(o,c)&&f>0))t.bad=true;
    else{
     if(i===start)t.entry=o;
     else t.factor*=f;
     if(i===start+1)t.second=o*t.factor;
     t.mae=Math.max(t.mae,-side*(t.factor*(side>0?l:h)/t.entry-1)*100);
     t.close=t.factor*c;
    }
   }
   if(i===start+r.days-1){
    r.exit=date;
    if(t.bad||![t.close,t.mae,t.second].every(Number.isFinite))r.state='Missing';
    else{
     r.state='Closed';
     r.net=round(side*(t.close/t.entry-1)*100-0.5);
     r.adverse=round(t.mae);
     r.later=round(side*(t.close/t.second-1)*100-0.5);
    }
   }else if(t.bad)r.gap=true;
  }
  active=active.filter(t=>!t.r.exit);
  if(!scores)return;
  let balance=0;
  const entries=[];
  for(const [sym,v] of Object.entries(scores)){
   if(!ticker.test(sym)||!Array.isArray(v)||!Number.isFinite(v[2])||v[2]<0){
    issues.invalidRows++;continue;
   }
   if(!validScore(v[0])||!validScore(v[1]))issues.invalidRows++;
   if(v[2]<10)continue;
   entries.push([sym,v]);
   if(validScore(v[1]))balance+=Math.sign(v[1]);
  }
  latest=date;regime=balance>0?'Positive':balance<0?'Negative':'Even';
  for(const [symbol,v] of entries)for(const col of [0,1]){
   const score=v[col];
   if(!validScore(score)||Math.abs(score)<60)continue;
   const days=col?42:7,side=Math.sign(score),start=i+1;
   const key=[days,symbol,side].join('/');
   const overlap=(until.get(key)??-1)>=start;
   if(!overlap)until.set(key,start+days-1);
   const r={symbol,date,at,score,other:validScore(v[1-col])?v[1-col]:null,days,regime,entry:dates[start]||null,state:'Pending',overlap};
   rows.push(r);
   active.push({r,start,side,col,mae:0,factor:1});
  }
 }
 return {daily,finish:()=>({model,latest,regime,rows,issues})};
}

export async function buildReview(db,now=Date.now()){
 const end=calendar.lastExpected(now);
 if(!end)throw Error('Calendar unavailable');
 const stats={queries:0,reads:0,ms:0};
 async function read(sql,...args){
  const {results,meta}=await db.prepare(sql).bind(...args).all();
  stats.queries++;
  stats.reads=stats.reads==null||!Number.isFinite(meta?.rows_read)?null:stats.reads+meta.rows_read;
  stats.ms=stats.ms==null||!Number.isFinite(meta?.duration)?null:stats.ms+meta.duration;
  return results;
 }
 const [first]=await read('SELECT session_date FROM conviction_score_cohorts WHERE model_key=? AND session_date<=? ORDER BY session_date LIMIT 1',model,end);
 const startSearch=new Date(Date.parse(end)-220*86400000).toISOString().slice(0,10);
 const dates=calendar.sessionDates(startSearch,end).filter(d=>d>=first?.session_date).slice(-126);
 const book=ledger(dates,now);
 for(let i=0;i<dates.length;i+=5){
  const part=dates.slice(i,i+5);
  const data=await read('SELECT c.session_date,c.published_at,c.signals,p.prices FROM conviction_score_cohorts c LEFT JOIN conviction_exchange_days p ON p.date=c.session_date WHERE c.model_key=? AND c.session_date BETWEEN ? AND ?',model,part[0],part.at(-1));
  const byDate=new Map(data.map(x=>[x.session_date,x]));
  // Prices still count on days when a publication was missed.
  if(part.some(d=>!byDate.has(d))){
   const extra=await read('SELECT date,prices FROM conviction_exchange_days WHERE date BETWEEN ? AND ?',part[0],part.at(-1));
   for(const p of extra)if(!byDate.has(p.date))byDate.set(p.date,p);
  }
  part.forEach((d,j)=>book.daily(i+j,byDate.get(d)));
 }
 return {...book.finish(),stats,end,start:dates[0]||null,sessions:dates.length,generated:now,
  calendarPending:!calendar.isVerifiedYear(end)};
}

// Group invariant fields once per publication and send only market data.
// The inner cache has no user cookies, auth headers, account IDs or private observations.
export function packReview(report){
 const {rows,...meta}=report,blocks=[];
 for(const r of rows){
  if(blocks.at(-1)?.[0]!==r.date)blocks.push([r.date,r.at,r.entry,r.regime,[]]);
  const flags=(r.overlap?1:0)|(r.incomplete?2:0)|(r.gap?4:0);
  blocks.at(-1)[4].push([r.symbol,r.days,r.score,r.other,flags,r.exit,r.net,r.adverse,r.later,r.flip,r.to]);
 }
 return {...meta,blocks};
}
let memo;
async function readMarket(req,db,ctx,slot){
 const cache=globalThis.caches?.default;
 const key=new URL('/_internal/market/forward-v1/'+slot,req.url).href;
 if(cache){
  try{
   const found=await cache.match(key);
   if(found)return {body:await found.text(),source:'edge'};
  }catch{}
 }
 const packet=packReview(await buildReview(db));
 const body=JSON.stringify(packet);
 if(cache&&ctx?.waitUntil){
  const response=new Response(body,{headers:{'Cache-Control':'public, max-age=900','Content-Type':'application/json'}});
  ctx.waitUntil(cache.put(key,response).catch(()=>{}));
 }
 console.log(JSON.stringify({event:'forward_review_build',sessions:packet.sessions,bytes:body.length,...packet.stats}));
 return {body,source:'build'};
}
export async function forwardReview(req,env,ctx){
 if(req.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
 const db=env.SAMATVA_DB,slot=Math.floor(Date.now()/900000);
 const hit=memo?.db===db&&memo.slot===slot;
 if(!hit)memo={db,slot,task:readMarket(req,db,ctx,slot)};
 const current=memo;
 try{
  const {body,source}=await current.task;
  return new Response(body,{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Forward-Cache':hit?'hit':source}});
 }catch{
  if(current===memo)memo=null;
  return Response.json({error:'Forward observations unavailable'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
 }
}
