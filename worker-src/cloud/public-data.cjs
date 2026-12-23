const {inspectHistory}=require('../lib/data-health.cjs');
const P=require('./providers.cjs');
const Intraday=require('../lib/intraday.cjs');
const ranges={max:Infinity,'1mo':31,'3mo':93,'6mo':186,'1y':366,'2y':732,'3y':1098,'5y':1830,'10y':3660};
function symbol(input){const s=String(input||'').trim().toUpperCase();if(!/^[A-Z0-9&.\-^_:=]{1,60}$/.test(s))throw new Error('Invalid symbol');return s}
function yahoo(s){s=symbol(s);const map={NIFTY:'^NSEI',NIFTY50:'^NSEI',NIFTY500:'^CRSLDX',BANKNIFTY:'^NSEBANK',SENSEX:'^BSESN',INDIA_VIX:'^INDIAVIX',SP500:'^GSPC'};if(map[s])return map[s];if(s.startsWith('BSE:')){const b=s.slice(4);return b.includes('.')?b:b+'.BO'}if(s.startsWith('NSE:')){const n=s.slice(4);return map[n]||(n.includes('.')?n:n+'.NS')}if(s.startsWith('US:'))return s.slice(3);if(/^\d{5,6}$/.test(s))return s+'.BO';return s.endsWith('.US')?s.slice(0,-3):(s.startsWith('^')||s.includes('.')||s.includes('=')?s:s+'.NS')}
function local(){return null;}
async function chart(s,range){return P.cached('public:chart:'+s+':'+range,async()=>{const d=await P.fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(yahoo(s))+'?range='+range+'&interval=1d&events=splits%2Cdiv',{timeout:10000});const r=d.chart?.result?.[0];if(!r?.timestamp?.length)throw new Error('Public price history unavailable for this symbol. Upload CSV data in Data & methods.');return {...r,_fetchedAt:new Date().toISOString()}},range==='5d'?45000:21600000)}
async function intraday(s,frame,range){
 const {size,days,providerSize}=Intraday.intradayRequest(frame,range),code=yahoo(s);
 const sourceSize=providerSize;
 const window=sourceSize===1?(days>=7?'7d':'5d'):sourceSize===60?(days>=365?'1y':days>=180?'6mo':'60d'):(days>30?'60d':days>5?'1mo':'5d');
 const interval=sourceSize+'m';
 const data=await P.cached('public:intraday:'+code+':'+window+':'+interval,()=>P.fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(code)+'?'+new URLSearchParams({range:window,interval,includePrePost:'false'}),{timeout:8500}),45000);
 const candles=Intraday.publicCandles(data.chart?.result?.[0],size,days,Date.now(),sourceSize);
 if(candles.bars.length<2)throw Error('The public feed has too few complete intraday candles for this symbol and window.');
 return candles;
}
async function history(s,range='5y',{forChart=false}={}){s=symbol(s);if(!ranges[range])throw Object.assign(new Error('Select a supported history range.'),{status:400});let result=local(s);if(result){const min=Date.now()-ranges[range]*86400000;return{...result,bars:result.bars.filter(b=>b.t>=min),range,fetchedAt:result.importedAt,adjustment:result.adjustment,source:'Local CSV · '+result.label}}const r=await chart(s,range==='3y'?'5y':range),q=r.indicators?.quote?.[0]||{},adj=r.indicators?.adjclose?.[0]?.adjclose||[];const bars=r.timestamp.map((t,i)=>({t:t*1000,o:q.open?.[i],h:q.high?.[i],l:q.low?.[i],c:q.close?.[i],v:q.volume?.[i]??null,ac:adj[i]??null})).filter(b=>(forChart||([b.t,b.o,b.h,b.l,b.c].every(Number.isFinite)&&b.c>0))&&(range!=='3y'||b.t>=Date.now()-1098*86400000));const health=inspectHistory({bars},Date.now());if(!forChart&&(health.invalid||health.duplicates||health.unordered||bars.some(bar=>bar.t>Date.now()+60000)))throw Object.assign(Error('Daily history failed integrity checks. Retry the source before calculating research metrics.'),{status:502,code:'HISTORY_INTEGRITY'});if(!bars.length)throw Object.assign(Error('No usable daily candles returned.'),{status:502});return{symbol:s,range,source:'Yahoo Finance public chart',bars,fetchedAt:r._fetchedAt||new Date().toISOString(),adjustment:adj.length?'Provider OHLC retained; separate provider adjusted-close series available.':'No adjusted-close series; statistical returns use provider close.',corporateActions:{splits:Object.keys(r.events?.splits||{}).length,splitDates:Object.values(r.events?.splits||{}).filter(x=>Number.isFinite(x.date)).map(x=>new Date(x.date*1000+19800000).toISOString().slice(0,10)),dividends:Object.keys(r.events?.dividends||{}).length},currency:r.meta?.currency||'INR'}}
async function quote(s,{allowImported=true}={}){s=symbol(s);const imported=allowImported?local(s):null;if(imported){const today=new Date(Date.now()+19800000).toISOString().slice(0,10),bars=imported.bars.filter(b=>new Date(b.t+19800000).toISOString().slice(0,10)<today),b=bars.at(-1),prior=bars.at(-2);if(!b)throw new Error('No completed historical rows in this CSV');return{symbol:s,price:b.c,change:prior?b.c-prior.c:null,pct:prior?(b.c/prior.c-1)*100:null,timestamp:new Date(b.t).toISOString(),source:'Local CSV · historical close',currency:'INR',dataMode:'historical',_fetchedAt:imported.importedAt}}
return parseSnapshot(await chart(s,'5d'),s)}
const dayFormatters=new Map();
function marketDayFor(tz,tSec){
 if(!tz||tz==='Asia/Kolkata'||tz==='IST')return new Date(tSec*1000+19800000).toISOString().slice(0,10);
 let fmt=dayFormatters.get(tz);
 if(!fmt){fmt=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});dayFormatters.set(tz,fmt);}
 return fmt.format(new Date(tSec*1000));
}
function parseSnapshot(r,s){const m=r.meta||{},price=m.regularMarketPrice;if(!(price>0))throw new Error('No public quote returned');const stamp=Number.isFinite(m.regularMarketTime)&&m.regularMarketTime>0?m.regularMarketTime:null;const tz=m.exchangeTimezoneName||'Asia/Kolkata';const stampDay=stamp?marketDayFor(tz,stamp):'';const closes=r.indicators?.quote?.[0]?.close||[];let prev=null,prevT=-Infinity;if(stamp&&Array.isArray(r.timestamp)){for(let i=0;i<r.timestamp.length;i++){const t=r.timestamp[i],c=closes[i];if(c>0&&marketDayFor(tz,t)<stampDay&&t>=prevT){prevT=t;prev=c;}}}return{symbol:s,price,change:prev>0?price-prev:null,pct:prev>0?(price/prev-1)*100:null,timestamp:stamp?new Date(stamp*1000).toISOString():null,source:'Yahoo Finance public snapshot',currency:m.currency||'INR',open:m.regularMarketOpen,high:m.regularMarketDayHigh,low:m.regularMarketDayLow,volume:m.regularMarketVolume,dataMode:'public snapshot',stale:!!r.stale,_fetchedAt:r._fetchedAt}}

async function chartTail(s){
 const r=await chart(s,'5d'),q=r.indicators?.quote?.[0]||{},adj=r.indicators?.adjclose?.[0]?.adjclose||[];
 return {source:'Yahoo Finance public chart',fetchedAt:r._fetchedAt,
  bars:r.timestamp.map((t,i)=>({t:t*1000,o:q.open?.[i],h:q.high?.[i],l:q.low?.[i],c:q.close?.[i],v:q.volume?.[i]??null,ac:adj[i]??null}))};
}

async function corporateActions(s,range='5y'){s=symbol(s);if(!ranges[range])throw new Error('Unsupported action window');const r=await chart(s,range),events=[];for(const [type,items]of Object.entries(r.events||{}))for(const row of Object.values(items||{})){if(!Number.isFinite(row.date))continue;const date=new Date(row.date*1000+19800000).toISOString().slice(0,10);if(type==='splits')events.push({type:'split',date,numerator:row.numerator??null,denominator:row.denominator??null,ratio:row.splitRatio||null});if(type==='dividends')events.push({type:'dividend',date,amount:Number.isFinite(row.amount)?row.amount:null,currency:r.meta?.currency||null})}return{symbol:s,range,source:'Yahoo Finance chart action metadata',fetchedAt:r._fetchedAt||new Date().toISOString(),events:events.sort((a,b)=>b.date.localeCompare(a.date)),coverage:'Provider-reported splits and dividends in the requested window; rights, demergers and other actions may be missing.'}}
function csvLine(line){const out=[];let str='',quoted=false;for(let i=0;i<line.length;i++){if(line[i]==='"'){if(quoted&&line[i+1]==='"'){str+='"';i++}else quoted=!quoted}else if(line[i]===','&&!quoted){out.push(str.trim());str=''}else str+=line[i]}out.push(str.trim());return out}
function importCSV(){throw Error('Price imports are available in the personal edition.')}
function datasets(){return[]}
module.exports={history,chartTail,intraday,quote,parseSnapshot,corporateActions,importCSV,datasets,ranges};
