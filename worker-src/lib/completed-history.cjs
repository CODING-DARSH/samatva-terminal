'use strict';

const MarketData=require('./market-data.cjs');
const IST=19800000;
const sessionDate=t=>new Date(t+IST).toISOString().slice(0,10);
const _histCache=new Map();

function completedHistory(history,symbol,now=Date.now()){
 const bars=history?.bars||[];
 const today=sessionDate(now);
 const lastT=bars.length?bars[bars.length-1]?.t:0;
 const src=history?.source||'Public research';
 const key=`${symbol}|${today}|${bars.length}|${lastT}|${src}|${history?.adjustment||''}`;
 const hit=_histCache.get(key);
 if(hit&&Math.abs(now-hit.now)<120000&&hit.firstT===bars[0]?.t)return hit.res;
 const throughPriorDay=[];
 for(let i=0;i<bars.length;i++){
  const bar=bars[i];
  if(bar?.partial!==true&&(!Number.isFinite(bar?.t)||Math.abs(bar.t)>8.64e15-IST||bar.t>now+60000||sessionDate(bar.t)<today)){
   throughPriorDay.push(bar);
  }
 }
 const res=MarketData.validate(throughPriorDay,{symbol,frame:'daily',source:src,
  retrievedAt:history?.fetchedAt||null,adjustment:history?.adjustment,providerFinalized:true,now});
 if(_histCache.size>=48)_histCache.delete(_histCache.keys().next().value);
 _histCache.set(key,{now,firstT:bars[0]?.t,res});
 return res;
}

module.exports={completedHistory,sessionDate};
