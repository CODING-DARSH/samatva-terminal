const num=Number.isFinite;
export function cashPrice(report,date,symbol){
 const pair=report?.rows?.[symbol];
 if(!date||report?.day!==date||report.target!==date||!Array.isArray(pair))return null;
 return num(pair[0])&&pair[0]>0?pair[0]:null;
}
// Cache only completed, dated NSE closes. Coalesce a visible page and any pending audit.
export function closeReader(api){
 const pending=new Map();
 return async function prices(symbols,date){
  const keys=[...new Set(symbols)].slice(0,50);
  const fresh=keys.filter(s=>!pending.has(date+':'+s));
  if(fresh.length){
   const packet=api('client-deals?kind=close&symbols='+encodeURIComponent(fresh.join(','))).catch(()=>null);
   for(const s of fresh){
    const k=date+':'+s;
    const p=packet.then(report=>{
     const price=cashPrice(report,date,s);
     if(price==null&&pending.get(k)===p)pending.delete(k);
     return price;
    });
    pending.set(k,p);
   }
   while(pending.size>320)pending.delete(pending.keys().next().value);
  }
  return new Map(await Promise.all(keys.map(async s=>[s,await pending.get(date+':'+s)])));
 };
}
export function priceCheck({date,scan,row,entry,dossier:d,cash}){
 const values=[['NSE cash',date?cash:null],['Listing',date?entry?.close:null],['Scan',date&&scan?.date===date?row?.close:null],['Audit',date&&d?.asOfDate===date?d.lastPrice:null]]
  .filter(([,price])=>num(price)&&price>0);
 const conflict=values.some(([,price])=>Math.abs(price-values[0][1])>0.010001);
 return {price:conflict?null:values[0]?.[1]??null,source:values[0]?.[0],conflict,values};
}
export function horizonCheck(scan,row,d,days){
 const idx=days===42?1:0,score=idx?row?.swingScore:row?.shortScore;
 const side=Math.sign(score);
 const sessions=d?.completedSessions||[],date=scan?.date;
 const prior=sessions.length>=2?d.publishedHistory?.find(r=>r.session_date===sessions.at(-2))?.scores:null;
 const history=(side>0?d?.forwardEvidence:d?.bearishEvidence)||[];
 const h=history.find(x=>x.days===days&&x.direction===side);
 const result={days,score,prior:sessions.at(-1)===date?prior?.[idx]:null,h,verified:false};
 let reason='';
 if(!date||!row||!num(score)||d?.symbol!==row.symbol||d?.asOfDate!==date||date!==scan.expectedDate)reason='Session unverified';
 else if(Math.abs(score)>=60&&(idx?row.swingBias:row.shortBias)!==(side>0?'BULLISH':'BEARISH'))reason='Score and direction disagree';
 else if(!num(row.turnoverCr)||row.turnoverCr<10)reason='Turnover below threshold or missing';
 else if(Math.abs(score)<60)reason='Below 60 points in magnitude';
 else if(sessions.at(-1)!==date||!num(prior?.[idx])||!num(prior?.[2]))reason='Previous close unverified';
 else if(prior[idx]*side<60||prior[2]<10)reason='Awaiting second qualifying close';
 else if(!(h?.supported===true&&num(h.n)&&h.n>=30&&num(h.profitFactor)&&h.profitFactor>=1.5&&num(h.meanNetPct)&&h.meanNetPct>0&&h.missing===0))reason='Forward edge unconfirmed';
 else result.verified=true;
 return {...result,reason:reason||'Historical cohort supported'};
}
export function trackedChange(saved,row,date){
 const col=Number(saved.days)===42?'swingScore':'shortScore',score=row?.[col];
 if(!saved.origin||saved.origin>date||!num(saved.score)||Math.abs(saved.score)<25||!num(score))return 'Unavailable';
 const aligned=score*Math.sign(saved.score);
 if(aligned<=-25)return 'Reversed';
 if(aligned<25)return 'Lost direction';
 if(Math.abs(saved.score)>=60&&aligned<60)return 'Below 60';
 if(aligned<Math.abs(saved.score))return 'Weaker';
 return 'Same direction';
}
export function dataIssue(key,x){
 if(!x||x.available===false)return x?.reason||'Source unavailable';
 if(key==='events'&&(!x.available||!x.asOf||!Array.isArray(x.events)))return 'Calendar incomplete';
 if(['ownership','insider','filings','scan'].includes(key)&&!x.rows?.length)return 'No rows returned';
 if(key==='feed'&&!x.items?.length)return 'No announcements returned';
 if(key==='profile'&&!x.quarters?.length)return 'Quarterly history missing';
 if(key==='dossier'&&!x.asOfDate)return 'Undated audit';
 return '';
}

export function calendarFor(all,symbol,date){
 if(!date||!all?.available||!all.asOf||all.asOf<date||!Array.isArray(all.upcoming))return null;
 const complete=all.count===all.upcoming.length&&all.upcoming.every(x=>x.symbol&&x.date&&num(x.daysUntil));
 const events=all.upcoming.filter(x=>x.symbol===symbol);
 if(!complete&&!events.length)return null;
 return {symbol,asOf:all.asOf,events,available:complete,market:true,reason:complete?'':'Partial market calendar'};
}

export function forwardStatus(r){
 if(!r||!Number.isInteger(r.n)||r.n<0)return 'No forward data';
 if(r.missing>0)return 'Incomplete prices';
 if(r.n<30)return r.n+' of 30 completed';
 if(!num(r.profitFactor))return 'PF unavailable';
 if(r.profitFactor<1.5)return 'PF below 1.5';
 if(!(r.recentN>=10&&r.recentPass===true))return 'Recent cost test unconfirmed';
 if(!(r.supported===true&&r.missing===0&&num(r.meanNetPct)&&r.meanNetPct>0))return 'Evidence insufficient';
 return 'Forward criteria met';
}
