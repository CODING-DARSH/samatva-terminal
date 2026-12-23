const finite=Number.isFinite;
export function metrics(rows){
 let gain=0,loss=0,stressGain=0,stressLoss=0,n=0,wins=0,adverse=null;
 for(const r of rows){
  if(!finite(r.net))continue;
  n++;
  if(r.net>0){gain+=r.net;wins++}else loss-=r.net;
  if(r.net>0.5)stressGain+=r.net-0.5;else stressLoss+=0.5-r.net;
  if(finite(r.adverse))adverse=Math.max(adverse??0,r.adverse);
 }
 return {n,wins,pf:loss?gain/loss:null,stress:stressLoss?stressGain/stressLoss:null,mean:n?(gain-loss)/n:null,adverse};
}

// Compare equal-weight entry dates as well as individual observations.
// A crowded date cannot trigger a pause by itself. Never treat missing returns as zeros.
export function policy(rows){
 const dates=new Map();
 for(const r of rows){
  if(!r.entry||r.overlap||!finite(r.net)&&r.state!=='Missing')continue;
  if(!dates.has(r.entry))dates.set(r.entry,[]);
  dates.get(r.entry).push(r);
 }
 const ordered=[...dates.keys()].sort().map(k=>dates.get(k));
 let latest;
 for(let end=ordered.length;end>=Math.min(30,ordered.length);end--){
  const sample=ordered.slice(Math.max(0,end-30),end);
  const all=sample.flat(),totals=metrics(all),coverage=all.length?totals.n/all.length:0;
  const means=sample.map(group=>metrics(group).mean);
  const ready=means.length===30&&coverage>=0.9&&means.every(finite);
  latest??={paused:false,ready,dates:sample.length,coverage,pf:totals.pf};
  if(!ready)continue;
  const losing=list=>list.reduce((v,a)=>v+a,0)<0;
  latest.paused=finite(totals.pf)&&totals.pf<1&&losing(means.slice(0,15))&&losing(means.slice(15));
  break;
 }
 return latest;
}

export function groups(rows){
 const result=[];
 for(const days of [7,42])for(const side of [1,-1]){
  const all=rows.filter(r=>r.days===days&&Math.sign(r.score)===side);
  const used=all.filter(r=>!r.overlap);
  const conditions=['Positive','Negative','Even'].map(name=>{
   const slice=used.filter(x=>x.regime===name);
   return {name,gate:policy(slice),stats:metrics(slice)};
  });
  result.push({days,side,label:days+'D '+(side===1?'bullish':'bearish'),used,conditions,
   excluded:all.length-used.length,gate:policy(used),stats:metrics(used)});
 }
 return result;
}
export function gated(report,days,score){
 if(!finite(score)||Math.abs(score)<60)return false;
 const g=report?.groups.find(x=>x.days===days&&x.side===Math.sign(score));
 return !!(g?.gate.paused||g?.conditions.some(c=>c.name===report.regime&&c.gate.paused));
}

export const depthKey='forward-audit:v1:depth:';
export const indiaDay=ms=>new Date(ms+19800000).toISOString().slice(0,10);
export function storeDepth(store,rows,now){
 const day=indiaDay(now),key=depthKey+day;
 const start=Date.parse(day+'T09:15:00+05:30'),end=Date.parse(day+'T15:30:00+05:30');
 if(now<start||now>=end)return;
 const packet=JSON.parse(store.getItem(key)||'{}');
 let changed=false;
 for(const r of rows){
  const ms=Date.parse(r.asOf);
  if(!r.rankable||!r.tight||r.samples<3||!Number.isInteger(r.samples)||!r.sampleReady||
    !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(r.symbol)||![1,0,-1].includes(r.pressure)||
    !finite(ms)||ms<start||ms>now+5000||ms>=end||now-ms>=45000||packet[r.symbol])continue;
  packet[r.symbol]=[ms,r.pressure];changed=true;
 }
 if(changed){
  store.setItem(key,JSON.stringify(packet));
  const cutoff=indiaDay(now-210*86400000);
  for(let i=store.length-1;i>=0;i--){
   const k=store.key(i);
   if(k?.startsWith(depthKey)&&k.slice(depthKey.length)<cutoff)store.removeItem(k);
  }
 }
}
export function depthGroups(rows,store){
 const cache=new Map(),out={Aligned:[],Opposed:[],Neutral:[],Unobserved:[]};
 for(const r of rows){
  if(r.overlap||!finite(r.later)||!r.entry)continue;
  if(!cache.has(r.entry))cache.set(r.entry,JSON.parse(store.getItem(depthKey+r.entry)||'{}'));
  const sample=cache.get(r.entry)?.[r.symbol];
  const [ms,dir]=Array.isArray(sample)?sample:[];
  const observed=finite(ms)&&ms>r.at&&ms>=Date.parse(r.entry+'T09:15:00+05:30')&&ms<Date.parse(r.entry+'T15:30:00+05:30')&&[1,0,-1].includes(dir);
  const name=!observed?'Unobserved':!dir?'Neutral':r.score*dir>0?'Aligned':'Opposed';
  out[name].push({net:r.later});
 }
 return out;
}

export function unpackReview(p){
 if(!Array.isArray(p?.blocks))throw Error('Missing published observations');
 const rows=[];
 for(const [date,at,entry,regime,calls] of p.blocks){
  if(!Number.isFinite(at)||!Array.isArray(calls))throw Error('Invalid publication');
  for(const [symbol,days,score,other,flags,exit,net,adverse,later,flip,to] of calls){
   if(typeof symbol!=='string'||![7,42].includes(days)||!finite(score)||Math.abs(score)<60||Math.abs(score)>100||
      (finite(net)&&(!exit||!entry||!finite(adverse)||!finite(later))))throw Error('Invalid outcome');
   rows.push({date,at,entry,regime,symbol,days,score,other,overlap:!!(flags&1),incomplete:!!(flags&2),gap:!!(flags&4),
    exit,net,adverse,later,flip,to,state:!exit?'Pending':finite(net)?'Closed':'Missing'});
  }
 }
 return {...p,blocks:undefined,rows};
}
