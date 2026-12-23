const minutes=new Map([['m1',1],['m3',3],['m5',5],['m10',10],['m15',15],['m20',20],['m30',30],['h1',60],['h4',240]]);
const windows=new Map([['5d',5],['7d',7],['10d',10],['30d',30],['60d',60],['6mo',180],['1y',365]]);
const minute=60000,day=86400000,offset=19800000,open=(9*60+15)*minute,close=(15*60+30)*minute;
const valid=Number.isFinite;

function intradayRequest(frame,range){
 const size=minutes.get(frame),days=windows.get(range);
 if(!size||!days)throw Object.assign(Error('Choose a supported intraday interval and history window.'),{status:400});
 const providerSize=size===60||size===240?60:(size===10||size===20)?5:frame==='m3'?1:size;
 return {size,days,providerSize};
}

const hasShortHourlyClose=size=>size===60||size===240;

function sessionBars(rows,size,sourceSize,days,now=Date.now(),{shortClose=false,includeForming=shortClose,includePartialBase=false,allowSparse=false}={}){
 const groups=new Map(),base=sourceSize*minute,interval=size*minute;
 const startDate=Math.floor((now+offset)/day)*day-offset-(days-1)*day;
 for(const {t,o,h,l,c,v} of rows){
  const local=(t+offset)%day,sinceOpen=local-open;
  if(!valid(t)||t<startDate||t>now||(!includePartialBase&&t+Math.min(base,close-local)>now)||sinceOpen<0||sinceOpen%base!==0||local>=close)continue;
  if(![o,h,l,c].every(valid)||l<=0||l>Math.min(o,c)||h<Math.max(o,c))continue;
  const at=t-sinceOpen%interval;
  const remaining=close-(at+offset)%day;
  if(!shortClose&&remaining<interval)continue;
  if(!groups.has(at))groups.set(at,new Map());
  const group=groups.get(at),row={o,h,l,c,v:valid(v)&&v>=0?v:null};
  const previous=group.get(t);
  if(group.has(t)&&(!previous||Object.keys(row).some(k=>row[k]!==previous[k])))group.set(t,null);
  else group.set(t,row);
 }
 const bars=[];
 let forming=null;
 for(const [t,group] of [...groups].sort(([a],[b])=>a-b)){
  const end=t+Math.min(interval,close-(t+offset)%day),complete=end<=now;
  const elapsed=Math.min(end,now)-t;
  const count=complete?Math.ceil(elapsed/base):Math.floor(elapsed/base)+(includePartialBase?1:0);
  if(!count||(!complete&&!includeForming))continue;
  const rawParts=Array.from({length:count},(_,index)=>group.get(t+index*base));
  if(!complete&&includePartialBase&&rawParts.length>1&&!rawParts.at(-1))rawParts.pop();
  if(!allowSparse&&!rawParts.every(Boolean))continue;
  const parts=allowSparse?rawParts.filter(Boolean):rawParts;
  if(!parts.length)continue;
  const bar={t,o:parts[0].o,h:Math.max(...parts.map(row=>row.h)),l:Math.min(...parts.map(row=>row.l)),c:parts.at(-1).c,
   v:parts.every(row=>row.v!==null)?parts.reduce((sum,row)=>sum+row.v,0):null};
  if(complete)bars.push(bar);else forming={...bar,v:includePartialBase?bar.v:null,partialVolume:includePartialBase};
 }
 return {bars,forming};
}

function publicCandles(result,size,days,now=Date.now(),sourceSize=5){
 const granularity=result?.meta?.dataGranularity;
 const expected=sourceSize===60?['60m','1h']:[sourceSize+'m'];
 if(!expected.includes(granularity)||result.meta.exchangeTimezoneName!=='Asia/Kolkata')throw Error('The public feed returned a different interval or exchange timezone.');
 const q=result.indicators?.quote?.[0]||{};
 const rows=(result.timestamp||[]).map((seconds,i)=>({t:seconds*1000,o:q.open?.[i],h:q.high?.[i],l:q.low?.[i],c:q.close?.[i],v:q.volume?.[i]}));
 return sessionBars(rows,size,sourceSize,days,now,{shortClose:hasShortHourlyClose(size),includeForming:true,includePartialBase:true,allowSparse:size===3&&sourceSize===1});
}
module.exports={intradayRequest,publicCandles,sessionBars,hasShortHourlyClose};
