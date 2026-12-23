import capData from '../cloud/amfi-nse-cap-2026-06.json' with {type:'json'};
import Intraday from './intraday.cjs';
import NSECal from './sector-intelligence.cjs';
import {decodeTick,subscribeToTrades} from '../public/upstox-wire.js';
import {optionContext} from './options-context.mjs';
import {alignFuturesHistory} from './futures-history.mjs';

const origin='https://equora-research.equora-public.workers.dev';
const broker='https://api.upstox.com';
const sessionName='__Host-equora-upstox';
const year=365*86400000,offset=19800000,day=86400000;
const encoder=new TextEncoder(),decoder=new TextDecoder();
const allowedIndices={NIFTY:'NSE_INDEX|Nifty 50',BANKNIFTY:'NSE_INDEX|Nifty Bank',INDIA_VIX:'NSE_INDEX|India VIX',SENSEX:'BSE_INDEX|SENSEX'};
const secret=env=>env.EQUORA_UPSTOX_SESSION_SECRET||env.EQUORA_FYERS_APP_SECRET;
const enabled=(env,url)=>url.origin===origin&&Boolean(secret(env));
const base64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const bytes=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),ch=>ch.charCodeAt(0));
const err=(message,status)=>Object.assign(Error(message),{status});

async function key(env){
 const digest=await crypto.subtle.digest('SHA-256',encoder.encode('equora/upstox/browser-session/v1\0'+secret(env)));
 return crypto.subtle.importKey('raw',digest,'AES-GCM',false,['encrypt','decrypt']);
}

export async function upstoxSession(request,env,url){
 if(!enabled(env,url))return null;
 const part=(request.headers.get('Cookie')||'').split(';').map(value=>value.trim()).find(value=>value.startsWith(sessionName+'='));
 if(!part||part.length>3850)return null;
 try{
  const [iv,body]=part.slice(sessionName.length+1).split('.').map(bytes);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},await key(env),body);
  const data=JSON.parse(decoder.decode(plain));
  return data.until>Date.now()&&typeof data.token==='string'?data:null;
 }catch{return null}
}

const cookie=(value,age)=>sessionName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
function json(body,status=200,session){
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(session)headers['Set-Cookie']=session;
 return Response.json(body,{status,headers});
}
async function requestBroker(path,token,timeout=9000){
 let response;
 try{
  response=await fetch(broker+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json','User-Agent':'Equora/1.0'},redirect:'manual',signal:AbortSignal.timeout(timeout)});
 }catch(error){
  throw err(error?.name==='TimeoutError'?'Upstox timed out from Equora’s server. Try again shortly.':'Equora could not reach Upstox. Try again shortly.',502);
 }
 if(response.status>=300&&response.status<400)throw err('Upstox redirected the API request. The token was kept on the official Upstox API host.',502);
 if(response.status===401||response.status===403)throw err('Upstox rejected the token. Check the Analytics Token in Upstox Developer Apps.',401);
 if(response.status===429)throw err('Upstox is limiting requests. Try again shortly.',429);
 if(!response.ok)throw err('Upstox could not complete this request.',502);
 const body=await response.json().catch(()=>null);
 if(body?.status!=='success')throw err('Upstox returned an unexpected response.',502);
 return body.data;
}

// Additional active equities verified against the Upstox NSE instrument master.
const extraBookKeys={HFCL:'NSE_EQ|INE548A01028',TVSHLTD:'NSE_EQ|INE105A01035',STLTECH:'NSE_EQ|INE089C01029'};
export function orderBookUniverse(Symbols){
 const bySymbol=new Map();
 for(const row of Symbols.list()){
  const rank=capData.ranks[row.symbol];
  if(row.exchange==='NSE' && Number.isInteger(rank) && rank>=1 && rank<=500 && /^IN[A-Z0-9]{10}$/.test(row.isin||'')){
   bySymbol.set(row.symbol,'NSE_EQ|'+row.isin);
  }
 }
 for(const [symbol,key] of Object.entries(extraBookKeys)){
  if(capData.ranks[symbol]<=500 && !bySymbol.has(symbol))bySymbol.set(symbol,key);
 }
 return [...bySymbol].map(([symbol,key])=>({symbol,key,capRank:capData.ranks[symbol]})).sort((a,b)=>a.capRank-b.capRank);
}
let bookUniverse;
let _nseKeyMap=null,_nseUniverse=null;
const _opRespCache=new Map(),_opInFlight=new Map();
function ensureNseUniverse(Symbols){
 if(_nseUniverse)return;
 _nseUniverse=[];_nseKeyMap=new Map();
 const rows=Symbols.list();
 for(let i=0;i<rows.length;i++){
  const row=rows[i];
  if(row.exchange==='NSE'&&/^IN[A-Z0-9]{10}$/.test(row.isin||'')){
   const k='NSE_EQ|'+row.isin;
   _nseKeyMap.set(row.symbol,k);
   _nseUniverse.push({symbol:row.symbol,key:k});
  }
 }
}
export function upstoxKey(symbol,Symbols){
 if(Object.hasOwn(allowedIndices,symbol))return allowedIndices[symbol];
 if(typeof Symbols.findNse==='function'){
  const row=Symbols.findNse(symbol);
  return /^IN[A-Z0-9]{10}$/.test(row?.isin||'')?'NSE_EQ|'+row.isin:null;
 }
 ensureNseUniverse(Symbols);
 return _nseKeyMap.get(symbol)||null;
}

export async function upstoxCashQuotes(instruments, session, Symbols){
 if(!session)return new Map();
 const idsByKey=new Map();
 for(const row of instruments){
  const key=/^IN[A-Z0-9]{10}$/.test(row.isin||'')&&['NSE','BSE'].includes(row.exchange)?row.exchange+'_EQ|'+row.isin:
    row.exchange==='NSE'?upstoxKey(row.symbol,Symbols):null;
  if(!key?.startsWith('NSE_EQ|')&&!key?.startsWith('BSE_EQ|'))continue;
  const ids=idsByKey.get(key)||new Set();
  ids.add(row.exchange+':'+row.symbol);
  idsByKey.set(key,ids);
 }
 const keys=[...idsByKey.keys()];
 const batches=[];
 for(let i=0;i<keys.length;i+=200)batches.push(keys.slice(i,i+200));
 const results=await Promise.allSettled(batches.map(batch=>requestBroker(
  '/v3/market-quote/quotes?'+new URLSearchParams({instrument_key:batch.join(',')}),session.token,4500)));
 const quotes=new Map();
 const now=Date.now();
 for(const item of results){
  if(item.status!=='fulfilled')continue;
  for(const quote of Object.values(item.value||{})){
   const time=Number(quote?.last_trade_time), price=quote?.last_price;
   if(!(Number.isFinite(price)&&price>0&&Number.isSafeInteger(time)&&time>0&&time<=now+60000))continue;
   const previousClose=quote.prev_close_price>0?quote.prev_close_price:Number.isFinite(quote.net_change)?price-quote.net_change:null;
   for(const id of idsByKey.get(quote.instrument_token)||[]){
    quotes.set(id,{price,previousClose,timestamp:new Date(time).toISOString(),source:'Upstox',providerType:'broker'});
   }
  }
 }
 return quotes;
}

function candleRows(response){
 return (response?.candles||[]).flatMap(row=>{
  if(!Array.isArray(row))return [];
  const [date,o,h,l,c,v]=row,t=Date.parse(date);
  if(![t,o,h,l,c].every(Number.isFinite)||l<=0||l>Math.min(o,c)||h<Math.max(o,c))return [];
  return [{t,o,h,l,c,v:Number.isFinite(v)&&v>=0?v:null}];
 });
}

function istDateStr(ms){return new Date(ms+offset).toISOString().slice(0,10);}

function buildDateChunks(fromDayMs,toDayMs,chunkDays){
 const slices=[];
 let cursor=toDayMs;
 while(cursor>=fromDayMs&&slices.length<6){
  const start=Math.max(fromDayMs,cursor-(chunkDays-1)*day);
  slices.push([istDateStr(start),istDateStr(cursor)]);
  cursor=start-day;
 }
 return slices;
}

export async function upstoxHistory(instrument,frame,range,token,now=Date.now()){
 const {size}=Intraday.intradayRequest(frame,range);
 const {days}=Intraday.intradayRequest(frame,range);
 if(!instrument)return {bars:[],forming:null};
 const isHour=frame==='h1'||frame==='h4';
 const apiInterval=isHour?1:frame==='m1'||frame==='m3'?1:frame==='m15'?15:frame==='m30'?30:5;
 const unit=isHour?'hours':'minutes';
 const chunkDays=isHour?80:apiInterval>=30?55:25;
 const sourceSize=isHour?60:apiInterval;
 const todayStartIst=Math.floor((now+offset)/day)*day-offset;
 const fromDay=todayStartIst-(days-1)*day;
 const yesterday=todayStartIst-day;
 const basePath=encodeURIComponent(instrument)+'/'+unit+'/'+apiInterval;
 const slices=yesterday>=fromDay?buildDateChunks(fromDay,yesterday,chunkDays):[];
 const requests=[
  ...slices.map(([from,to])=>requestBroker('/v3/historical-candle/'+basePath+'/'+to+'/'+from,token)),
  requestBroker('/v3/historical-candle/intraday/'+basePath,token)
 ];
 const settled=await Promise.allSettled(requests);
 let authError=null,lastErr=null,histOk=0;
 const rows=new Map();
 for(let idx=0;idx<settled.length;idx++){
  const item=settled[idx];
  if(item.status==='rejected'){
   if(item.reason?.status===401||item.reason?.status===403)authError=item.reason;
   lastErr=item.reason;
   continue;
  }
  if(idx<slices.length)histOk++;
  for(const row of candleRows(item.value)){
   if(row.t>=fromDay&&row.t<=now){
    const prev=rows.get(row.t);
    if(prev&&['o','h','l','c','v'].some(k=>prev[k]!==row[k]))throw Error('Conflicting intraday bars');
    rows.set(row.t,row);
   }
  }
 }
 if(authError)throw authError;
 if((slices.length>0&&histOk===0&&lastErr)||(!rows.size&&lastErr))throw lastErr;
 const sorted=[...rows.values()].sort((a,b)=>a.t-b.t);
 if(['m3','m10','m20','h4'].includes(frame)){
  return Intraday.sessionBars(sorted,size,sourceSize,days,now,{
   shortClose:frame==='h4',includeForming:true,includePartialBase:true,allowSparse:frame==='m3'&&sourceSize===1
  });
 }
 const end=row=>Math.min(row.t+size*60000,Math.floor((row.t+offset)/day)*day-offset+(15*60+30)*60000);
 return {bars:sorted.filter(row=>end(row)<=now),forming:sorted.findLast(row=>end(row)>now)||null};
}

export async function upstoxDailyHistory(instrument,range='5y',token,now=Date.now()){
 if(!instrument)return null;
 const rangeDays={max:9200,'10y':3660,'5y':1830,'3y':1098,'2y':732,'1y':366,'6mo':186,'3mo':93,'1mo':35};
 const spanDays=rangeDays[range]||1830;
 const todayStartIst=Math.floor((now+offset)/day)*day-offset;
 const minTs=Math.max(Date.parse('2000-01-01T00:00:00Z'),todayStartIst-spanDays*day);
 const yesterday=todayStartIst-day;
 const basePath=encodeURIComponent(instrument)+'/days/1';
 const slices=yesterday>=minTs?buildDateChunks(minTs,yesterday,3500):[];
 const settled=await Promise.allSettled([
  ...slices.map(([from,to])=>requestBroker('/v3/historical-candle/'+basePath+'/'+to+'/'+from,token)),
  requestBroker('/v3/historical-candle/intraday/'+basePath,token)
 ]);
 let authError=null,lastErr=null,histOk=0;
 const byDate=new Map();
 for(let idx=0;idx<settled.length;idx++){
  const item=settled[idx];
  if(item.status==='rejected'){
   if(item.reason?.status===401||item.reason?.status===403)authError=item.reason;
   lastErr=item.reason;
   continue;
  }
  if(idx<slices.length)histOk++;
  for(const row of candleRows(item.value)){
   if(row.t>=minTs-day&&row.t<=now+60000){
    const date=istDateStr(row.t),prev=byDate.get(date);
    if(prev&&['o','h','l','c','v'].some(k=>prev[k]!==row[k]))throw Error('Conflicting daily bars');
    byDate.set(date,row);
   }
  }
 }
 if(authError)throw authError;
 if((slices.length>0&&histOk===0&&lastErr)||(!byDate.size&&lastErr))throw lastErr;
 const bars=[...byDate.values()].sort((a,b)=>a.t-b.t);
 return {
  range,
  source:'Upstox NSE daily history',
  adjustment:'Exchange OHLCV via Upstox V3 (provider-reported OHLCV).',
  bars,
  fetchedAt:new Date(now).toISOString(),
  currency:'INR'
 };
}

async function authorizedURL(token){
 const data=await requestBroker('/v3/feed/market-data-feed/authorize',token);
 const url=new URL(data?.authorized_redirect_uri||'https://invalid');
 if(url.protocol!=='wss:'||!url.hostname.endsWith('.upstox.com')||url.port||url.username||url.password||
    !url.pathname.startsWith('/market-data-feeder/'))throw err('Upstox returned an unexpected stream address.',502);
 return url;
}

const count=n=>n!==null&&n!==undefined&&n!==''&&typeof n!=='boolean'&&Number.isFinite(Number(n))&&Number(n)>=0?Number(n):null;
const posNum=n=>n!==null&&n!==undefined&&n!==''&&typeof n!=='boolean'&&Number.isFinite(Number(n))&&Number(n)>0?Number(n):null;
const istDate=ms=>new Date(ms+offset).toISOString().slice(0,10);

export function isNseMarketOpen(nowMs=Date.now(),holidays=[]){
 const d=new Date(nowMs+offset);
 const w=d.getUTCDay();
 const minutes=d.getUTCHours()*60+d.getUTCMinutes();
 return w>=1&&w<=5&&!holidays.includes(istDate(nowMs))&&minutes>=555&&minutes<930;
}

function parseEpochMs(value,nowMs){
 if(value===null||value===undefined||value==='')return null;
 let ms=null;
 if(typeof value==='number'){
  if(Number.isFinite(value)&&value>0)ms=value>1e12?value:value*1000;
 }else{
  const s=String(value).trim();
  if(/^\d+(?:\.\d+)?$/.test(s)){
   const n=Number(s);
   if(Number.isFinite(n)&&n>0)ms=n>1e12?n:n*1000;
  }else{
   const p=Date.parse(s);
   if(Number.isFinite(p)&&p>0)ms=p;
  }
 }
 return ms===null||ms>nowMs+60000?null:ms;
}

function parseDepthLadder(rawLevels,descending){
 if(!Array.isArray(rawLevels))return {present:false,incomplete:true,levels:[],reason:'Depth level array missing'};
 const levels=[];
 let incomplete=false,reason=null;
 for(let i=0;i<rawLevels.length;i++){
  const level=rawLevels[i];
  if(!level||typeof level!=='object'){incomplete=true;reason='Malformed depth level entry';continue}
  const price=level.price!==null&&level.price!==undefined&&level.price!==''&&typeof level.price!=='boolean'&&Number.isFinite(Number(level.price))?Number(level.price):null;
  const qty=level.quantity!==null&&level.quantity!==undefined&&level.quantity!==''&&typeof level.quantity!=='boolean'&&Number.isFinite(Number(level.quantity))?Number(level.quantity):null;
  const ord=level.orders!==null&&level.orders!==undefined&&level.orders!==''&&typeof level.orders!=='boolean'&&Number.isFinite(Number(level.orders))?Number(level.orders):null;
  if((price===null||price===0)&&(qty===null||qty===0)&&(ord===null||ord===0))continue;
  if(price===null||price<=0){incomplete=true;reason='Depth level missing valid positive price';continue}
  if(qty===null||qty<0){incomplete=true;reason='Depth level missing non-null quantity';continue}
  levels.push({price,shares:qty,orders:ord!==null&&ord>=0?ord:null});
 }
 if(levels.length>1)levels.sort((a,b)=>descending?b.price-a.price:a.price-b.price);
 return {present:true,incomplete,levels:levels.length>5?levels.slice(0,5):levels,reason};
}

const LEVEL_WEIGHTS=[1,Math.exp(-0.45),Math.exp(-0.9),Math.exp(-1.35),Math.exp(-1.8)];
const LEVEL_WEIGHT_SUM=LEVEL_WEIGHTS.reduce((s,w)=>s+w,0);

export function computeMultiLevelOfi(prevLevels,currLevels){
 const prevBids=Array.isArray(prevLevels?.bids)?prevLevels.bids:[],prevAsks=Array.isArray(prevLevels?.asks)?prevLevels.asks:[];
 const currBids=Array.isArray(currLevels?.bids)?currLevels.bids:[],currAsks=Array.isArray(currLevels?.asks)?currLevels.asks:[];
 let rawOfi=0,changed=false;
 for(let k=0;k<5;k++){
  const w=LEVEL_WEIGHTS[k];
  const cb=currBids[k],pb=prevBids[k];
  if(cb||pb){
   const cp=Array.isArray(cb)?cb[0]:cb?.price,cq=Array.isArray(cb)?cb[1]:cb?.shares;
   const pp=Array.isArray(pb)?pb[0]:pb?.price,pq=Array.isArray(pb)?pb[1]:pb?.shares;
   let eBid=0;
   if(Number.isFinite(cp)&&Number.isFinite(cq)&&Number.isFinite(pp)&&Number.isFinite(pq)){
    if(cp>pp)eBid=cq;
    else if(cp<pp)eBid=-pq;
    else eBid=cq-pq;
    if(cp!==pp||cq!==pq)changed=true;
   }else if(Number.isFinite(cq)&&!pb){eBid=cq;changed=true;}
   else if(Number.isFinite(pq)&&!cb){eBid=-pq;changed=true;}
   rawOfi+=w*eBid;
  }
  const ca=currAsks[k],pa=prevAsks[k];
  if(ca||pa){
   const cp=Array.isArray(ca)?ca[0]:ca?.price,cq=Array.isArray(ca)?ca[1]:ca?.shares;
   const pp=Array.isArray(pa)?pa[0]:pa?.price,pq=Array.isArray(pa)?pa[1]:pa?.shares;
   let eAsk=0;
   if(Number.isFinite(cp)&&Number.isFinite(cq)&&Number.isFinite(pp)&&Number.isFinite(pq)){
    if(cp<pp)eAsk=cq;
    else if(cp>pp)eAsk=-pq;
    else eAsk=cq-pq;
    if(cp!==pp||cq!==pq)changed=true;
   }else if(Number.isFinite(cq)&&!pa){eAsk=cq;changed=true;}
   else if(Number.isFinite(pq)&&!ca){eAsk=-pq;changed=true;}
   rawOfi-=w*eAsk;
  }
 }
 return {ofi:rawOfi/LEVEL_WEIGHT_SUM,changed};
}

export function analyzeOrderPressure(instruments,byKey,{nowMs=Date.now(),maxAgeSeconds=90,holidays=[],failedBatches=0,requestedCount=instruments.length,compact=false}={}){
 const marketOpen=isNseMarketOpen(nowMs,holidays);
 const retrievedAt=new Date(nowMs).toISOString();
 const todayIst=istDate(nowMs);
 const rows=new Array(instruments.length);
 const liveRows=[],bullish=[],bearish=[],oneSidedRows=[],excluded=[];
 let staleCount=0,incompleteCount=0;
 const symCmp=(a,b)=>a.symbol<b.symbol?-1:a.symbol>b.symbol?1:0;
 const closedNote=marketOpen?null:'Market closed (NSE session 09:15–15:30 IST)';
 for(let i=0;i<instruments.length;i++){
  const {symbol,key,capRank}=instruments[i],q=byKey.get(key);
  if(!q){
   staleCount+=(marketOpen?0:1);incompleteCount++;
   const r={
    symbol,capRank,quality:'INCOMPLETE',qualityIndicators:marketOpen?['INCOMPLETE']:['INCOMPLETE','STALE'],
    rankable:false,marketOpen,oneSided:false,oneSidedSide:null,
    qualityReasons:marketOpen?['Quote missing from Upstox response']:['Quote missing from Upstox response',closedNote],
    bid:null,ask:null,book:null,fiveLevelBid:null,fiveLevelAsk:null,fiveLevelImbalance:null,
    weightedImbalance:null,deepImbalance:null,microPrice:null,microPriceBiasBps:null,l5Bids:[],l5Asks:[],
    vwap:null,vwapDistPct:null,rangePosPct:null,dayChangePct:null,volume:null,lotBias:null,lotRatio:null,
    lastPrice:null,spread:null,spreadBps:null,bids:[],asks:[],
    asOf:null,lastTradeTime:null,ageSeconds:null,retrievedAt,
    indicativePrice:null,indicativeQuantity:null
   };
   rows[i]=r;excluded.push(r);continue;
  }
  const bidsParsed=parseDepthLadder(q.depth?.buy,true);
  const asksParsed=parseDepthLadder(q.depth?.sell,false);
  const bids=bidsParsed.levels,asks=asksParsed.levels;
  const bid=count(q.total_buy_quantity),ask=count(q.total_sell_quantity);
  const fiveValid=bidsParsed.present&&asksParsed.present&&!bidsParsed.incomplete&&!asksParsed.incomplete&&(bids.length>0||asks.length>0);
  let fiveLevelBid=null,fiveLevelAsk=null;
  if(fiveValid){
   fiveLevelBid=0;for(let j=0;j<bids.length;j++)fiveLevelBid+=bids[j].shares;
   fiveLevelAsk=0;for(let j=0;j<asks.length;j++)fiveLevelAsk+=asks[j].shares;
  }
  const rawFive=fiveLevelBid!==null&&fiveLevelAsk!==null&&fiveLevelBid+fiveLevelAsk>0?(fiveLevelBid-fiveLevelAsk)/(fiveLevelBid+fiveLevelAsk):null;
  const rawBook=bid!==null&&ask!==null&&bid+ask>0?(bid-ask)/(bid+ask):null;

  const incompleteReasons=[];
  if(!bidsParsed.present||!asksParsed.present)incompleteReasons.push('Missing bid or ask depth ladder');
  if(bidsParsed.incomplete)incompleteReasons.push(bidsParsed.reason||'Bid ladder contains missing or invalid quantities');
  if(asksParsed.incomplete)incompleteReasons.push(asksParsed.reason||'Ask ladder contains missing or invalid quantities');
  if(bidsParsed.present&&asksParsed.present&&!bidsParsed.incomplete&&!asksParsed.incomplete&&bids.length===0&&asks.length===0)incompleteReasons.push('Both five-level bid and ask ladders are empty');
  if(fiveLevelBid!==null&&fiveLevelAsk!==null&&fiveLevelBid+fiveLevelAsk===0&&bids.length+asks.length>0)incompleteReasons.push('All displayed depth levels have zero quantity');
  if(bids[0] && asks[0] && bids[0].price>=asks[0].price)incompleteReasons.push('Locked or crossed quotes');
  if(bid===null)incompleteReasons.push('Total buy quantity missing or invalid');
  if(ask===null)incompleteReasons.push('Total sell quantity missing or invalid');
  if(bid!==null&&ask!==null&&bid+ask===0)incompleteReasons.push('Total resting buy and sell quantities are both zero');
  if(fiveLevelBid!==null&&bid!==null&&fiveLevelBid>bid)incompleteReasons.push('Five-level buy quantity exceeds total buy quantity');
  if(fiveLevelAsk!==null&&ask!==null&&fiveLevelAsk>ask)incompleteReasons.push('Five-level sell quantity exceeds total sell quantity');

  const incomplete=incompleteReasons.length>0;
  const safeFive=bidsParsed.incomplete||asksParsed.incomplete||(fiveLevelBid!==null&&bid!==null&&fiveLevelBid>bid)||(fiveLevelAsk!==null&&ask!==null&&fiveLevelAsk>ask)?null:rawFive;
  const safeBook=bid===null||ask===null||(fiveLevelBid!==null&&bid<fiveLevelBid)||(fiveLevelAsk!==null&&ask<fiveLevelAsk)?null:rawBook;

  const fiveComplete=fiveValid&&fiveLevelBid!==null&&fiveLevelAsk!==null&&fiveLevelBid+fiveLevelAsk>0;
  const totalComplete=bid!==null&&ask!==null&&bid+ask>0;
  let oneSidedSide=null;
  if((totalComplete&&ask===0&&bid>0)||(fiveComplete&&fiveLevelAsk===0&&fiveLevelBid>0))oneSidedSide='BID_ONLY';
  else if((totalComplete&&bid===0&&ask>0)||(fiveComplete&&fiveLevelBid===0&&fiveLevelAsk>0))oneSidedSide='ASK_ONLY';
  const oneSided=!incomplete&&oneSidedSide!==null;

  const asOfMs=parseEpochMs(q.timestamp,nowMs);
  const tradeMs=parseEpochMs(q.last_trade_time,nowMs);
  const asOf=asOfMs!==null?new Date(asOfMs).toISOString():null;
  const lastTradeTime=tradeMs!==null?new Date(tradeMs).toISOString():null;
  const effectiveMs=asOfMs!==null?asOfMs:tradeMs;
  const effectiveTime=asOf||lastTradeTime;
  const ageSeconds=effectiveMs!==null?Math.max(0,(nowMs-effectiveMs)/1000):null;
  const staleReasons=[];
  if(!marketOpen)staleReasons.push(closedNote);
  if(effectiveMs===null||ageSeconds===null)staleReasons.push('Market timestamp unavailable');
  else{
   if(istDate(effectiveMs)!==todayIst)staleReasons.push('Snapshot timestamp is from a prior trading session');
   if(marketOpen&&ageSeconds>maxAgeSeconds)staleReasons.push('Snapshot age '+Math.round(ageSeconds)+'s exceeds '+maxAgeSeconds+'s limit');
  }
  const stale=staleReasons.length>0;
  const qualityIndicators=[];
  if(incomplete){qualityIndicators.push('INCOMPLETE');incompleteCount++;}
  if(stale){qualityIndicators.push('STALE');staleCount++;}
  if(oneSided)qualityIndicators.push('ONE-SIDED');
  if(!incomplete&&!stale&&!oneSided)qualityIndicators.push('LIVE');

  const quality=incomplete?'INCOMPLETE':stale?'STALE':oneSided?'ONE-SIDED':'LIVE';
  const rankable=quality==='LIVE'&&safeFive!==null&&safeBook!==null;
  const bestBid=bids[0]||null,bestAsk=asks[0]||null;
  const spread=bestBid&&bestAsk&&bestAsk.price>=bestBid.price?bestAsk.price-bestBid.price:null;
  const midPrice=bestBid&&bestAsk&&bestAsk.price>=bestBid.price?(bestBid.price+bestAsk.price)/2:null;
  const spreadBps=spread!==null&&midPrice>0?(spread/midPrice)*10000:null;
  const lastPrice=posNum(q.last_price);
  const vwap=posNum(q.average_price);
  const vwapDistPct=lastPrice&&vwap?((lastPrice-vwap)/vwap)*100:null;
  const dayHigh=posNum(q.ohlc?.high),dayLow=posNum(q.ohlc?.low);
  const rangePosPct=dayHigh!==null&&dayLow!==null&&dayHigh>dayLow&&lastPrice?Math.max(0,Math.min(1,(lastPrice-dayLow)/(dayHigh-dayLow)))*100:null;
  const rawPrev=posNum(q.prev_close_price)??posNum(q.ohlc?.close)??(lastPrice&&Number.isFinite(Number(q.net_change))&&lastPrice-Number(q.net_change)>0?lastPrice-Number(q.net_change):null);
  const dayChangePct=lastPrice&&rawPrev?((lastPrice-rawPrev)/rawPrev)*100:null;
  const volume=count(q.volume??q.ohlc?.volume);
  const beyondBid=bid!==null&&fiveLevelBid!==null?Math.max(0,bid-fiveLevelBid):null;
  const beyondAsk=ask!==null&&fiveLevelAsk!==null?Math.max(0,ask-fiveLevelAsk):null;
  const deepImbalance=(beyondBid!==null&&beyondAsk!==null&&beyondBid+beyondAsk>0)?(beyondBid-beyondAsk)/(beyondBid+beyondAsk):null;
  let bidOrdSum=0,bidQtyOrd=0,askOrdSum=0,askQtyOrd=0;
  for(let k=0;k<bids.length;k++){const o=bids[k]?.orders;if(Number.isFinite(o)&&o>0){bidOrdSum+=o;bidQtyOrd+=bids[k].shares;}}
  for(let k=0;k<asks.length;k++){const o=asks[k]?.orders;if(Number.isFinite(o)&&o>0){askOrdSum+=o;askQtyOrd+=asks[k].shares;}}
  const bidAvgLot=bidOrdSum>0?bidQtyOrd/bidOrdSum:null,askAvgLot=askOrdSum>0?askQtyOrd/askOrdSum:null;
  const lotBias=(bidAvgLot!==null&&askAvgLot!==null&&bidAvgLot+askAvgLot>0)?(bidAvgLot-askAvgLot)/(bidAvgLot+askAvgLot):null;
  const lotRatio=(bidAvgLot!==null&&askAvgLot!==null&&askAvgLot>0)?bidAvgLot/askAvgLot:null;
  let weightedImbalance=null;
  if(safeFive!==null){
   let wNum=0,wDen=0;
   for(let k=0;k<5;k++){
    const w=LEVEL_WEIGHTS[k],bq=bids[k]?.shares||0,aq=asks[k]?.shares||0;
    wNum+=w*(bq-aq);
    wDen+=w*(bq+aq);
   }
   if(wDen>0)weightedImbalance=wNum/wDen;
  }
  let microPrice=null,microPriceBiasBps=null;
  if(safeFive!==null&&!oneSided&&bestBid&&bestAsk&&midPrice>0&&(bestBid.shares+bestAsk.shares)>0){
   microPrice=(bestBid.price*bestAsk.shares+bestAsk.price*bestBid.shares)/(bestBid.shares+bestAsk.shares);
   microPriceBiasBps=((microPrice-midPrice)/midPrice)*10000;
  }
  const l5Bids=rankable?bids.slice(0,5).map(b=>[b.price,b.shares]):[];
  const l5Asks=rankable?asks.slice(0,5).map(a=>[a.price,a.shares]):[];
  const iep=posNum(q.indicative_equilibrium_price);
  let rowBids=bids,rowAsks=asks;
  if(compact){
   rowAsks=[];
   if(!rankable||!bestBid)rowBids=[];
   else{
    let largest=bestBid,maxVal=bestBid.price*bestBid.shares;
    for(let k=1;k<bids.length;k++){
     const b=bids[k],v=b.price*b.shares;
     if(v>maxVal){maxVal=v;largest=b;}
    }
    rowBids=largest===bestBid?[bestBid]:[bestBid,largest];
   }
  }
  const row={
   symbol,capRank,quality,qualityIndicators,rankable,marketOpen,oneSided,oneSidedSide,
   qualityReasons:[...incompleteReasons,...staleReasons,...(oneSided?['Genuine one-sided order book ('+oneSidedSide+')']:[])],
   bid,ask,book:safeBook,fiveLevelBid,fiveLevelAsk,fiveLevelImbalance:safeFive,
   weightedImbalance,deepImbalance,microPrice,microPriceBiasBps,l5Bids,l5Asks,
   vwap,vwapDistPct,rangePosPct,dayChangePct,volume,lotBias,lotRatio,
   lastPrice,spread,spreadBps,bids:rowBids,asks:rowAsks,
   asOf:effectiveTime,lastTradeTime,ageSeconds,retrievedAt,
   indicativePrice:iep,indicativeQuantity:iep!==null?count(q.indicative_equilibrium_quantity):null
  };
  rows[i]=row;
  if(oneSided)oneSidedRows.push(row);
  if(rankable){
   liveRows.push(row);
   if(safeFive>0)bullish.push(row);
   else if(safeFive<0)bearish.push(row);
  }else excluded.push(row);
 }
 if(compact){
  return {
   rows,
   summary:{
    requested:requestedCount,received:byKey.size,liveCount:liveRows.length,
    bullishCount:bullish.length,bearishCount:bearish.length,
    staleCount,incompleteCount,
    oneSidedCount:oneSidedRows.length,excludedCount:excluded.length
   },
   marketOpen,requested:requestedCount,received:byKey.size,failedBatches,retrievedAt
  };
 }
 bullish.sort((a,b)=>(b.fiveLevelImbalance-a.fiveLevelImbalance)||((b.book??0)-(a.book??0))||symCmp(a,b));
 bearish.sort((a,b)=>(a.fiveLevelImbalance-b.fiveLevelImbalance)||((a.book??0)-(b.book??0))||symCmp(a,b));
 return {
  rows,bullish,bearish,oneSided:oneSidedRows,excluded,
  summary:{
   requested:requestedCount,received:byKey.size,liveCount:liveRows.length,
   bullishCount:bullish.length,bearishCount:bearish.length,
   staleCount,incompleteCount,
   oneSidedCount:oneSidedRows.length,excludedCount:excluded.length
  },
  marketOpen,requested:requestedCount,received:byKey.size,failedBatches,retrievedAt
 };
}

export async function verifyUpstoxSession(request,env,url){
 const isEnabled=enabled(env,url);
 if(!isEnabled)return {enabled:false,connected:false,verified:false,apiStatus:'Origin/secret unavailable',error:'Upstox browser sessions are enabled only on the primary Samatva Terminal origin.'};
 const session=await upstoxSession(request,env,url);
 if(!session)return {enabled:true,connected:false,verified:false,apiStatus:'Not signed in',error:null};
 const started=Date.now();
 try{
  const quote=await requestBroker('/v3/market-quote/ltp?instrument_key=NSE_EQ%7CINE002A01018',session.token,4500);
  const hasPrice=Object.values(quote||{}).some(item=>Number.isFinite(item?.last_price)&&item.last_price>0);
  if(!hasPrice)return {enabled:true,connected:false,verified:false,apiStatus:'HTTP 502 · empty quote',latencyMs:Date.now()-started,error:'Upstox returned no price during live session verification.'};
  return {enabled:true,connected:true,verified:true,expiresAt:new Date(session.until).toISOString(),lastUpdated:new Date().toISOString(),apiStatus:'HTTP 200 · Verified',latencyMs:Date.now()-started,error:null};
 }catch(error){
  return {enabled:true,connected:false,verified:false,expired:error?.status===401,apiStatus:error?.status?'HTTP '+error.status:'Error',latencyMs:Date.now()-started,error:error?.message||'Upstox session verification failed.'};
 }
}

export async function routeUpstox(request,env,url,Symbols){
 const action=url.pathname.split('/').at(-1);
 if(action==='status'&&request.method==='GET'){
  if(url.searchParams.get('verify')==='1')return json(await verifyUpstoxSession(request,env,url));
  const session=await upstoxSession(request,env,url);
  return json({enabled:enabled(env,url),connected:Boolean(session),expiresAt:session?new Date(session.until).toISOString():null});
 }
 if(!enabled(env,url))return json({error:'Upstox setup is available on the main Equora website.'},503);
 if(request.method==='GET'&&['nifty-expiries','nifty-chain','stock-expiries','stock-chain','stock-futures-history','stock-futures','nifty-futures','nifty-futures-history','institutional','order-pressure'].includes(action)){
  const session=await upstoxSession(request,env,url);
  if(!session)return json({error:'Connect Upstox in Data to load this private report.'},401);
  try{
   if(action==='order-pressure'){
    const all=url.searchParams.get('scope')==='nse';
    const compact=url.searchParams.get('compact')==='1';
    const fresh=url.searchParams.get('fresh')==='1';
    const tokenTag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(session.token)))).slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join('');
    const cacheKey=(compact?'c:':'f:')+tokenTag;
    const raw=(url.searchParams.get('symbols')||'').split(',').filter(Boolean);
    if(!all&&(!raw.length||raw.length>20))return json({error:'Choose 1–20 NSE stocks or scan the NSE universe.'},400);
    if(all){
     if(!fresh){
      const cache=_opRespCache.get(cacheKey);
      if(cache&&Date.now()-(cache.at||0)<10000){
       return new Response(cache.body,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
      }
     }
     const pending=_opInFlight.get(cacheKey);
     if(pending){
      const bodyStr=await pending;
      return new Response(bodyStr,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
     }
    }
    const work=(async()=>{
     bookUniverse ??= orderBookUniverse(Symbols);
     const selected=new Set(raw.map(x=>x.trim().toUpperCase()));
     for(const x of raw){try{selected.add(Symbols.resolve(x))}catch{}}
     const instruments=all?bookUniverse:bookUniverse.filter(row=>selected.has(row.symbol));
     if(!instruments.length)throw err('Outside the eligible NSE equity list. Order Book covers AMFI ranks 1–500.',404);
     const keys=all?instruments.map(x=>x.key):[...new Set(instruments.map(x=>x.key).filter(x=>x?.startsWith('NSE_EQ|')))];
     if(!keys.length)throw err('No supported NSE stocks were matched.',404);
     const batches=[];
     for(let i=0;i<keys.length;i+=200)batches.push(keys.slice(i,i+200));
     const byKey=new Map();
     let failed=0,lastError=null;
     for(let i=0;i<batches.length;i+=4){
      const group=await Promise.allSettled(batches.slice(i,i+4).map(batch=>requestBroker(
       '/v3/market-quote/quotes?'+new URLSearchParams({instrument_key:batch.join(',')}),session.token)));
      for(const item of group){
       if(item.status==='rejected'){failed++;lastError=item.reason;continue}
       for(const quote of Object.values(item.value||{}))if(quote?.instrument_token)byKey.set(quote.instrument_token,quote);
      }
      if(lastError?.status===401)throw lastError;
     }
     if(!byKey.size&&lastError)throw lastError;
     const payload=analyzeOrderPressure(instruments,byKey,{failedBatches:failed,requestedCount:keys.length,compact,maxAgeSeconds:45,holidays:[...(NSECal.holidays||[])]});
     payload.capDate=capData.date;
     return JSON.stringify(payload);
    })();
    if(all){
     _opInFlight.set(cacheKey,work);
     try{
      const bodyStr=await work;
      if(_opRespCache.size>=8)_opRespCache.delete(_opRespCache.keys().next().value);
      _opRespCache.set(cacheKey,{body:bodyStr,at:Date.now()});
      return new Response(bodyStr,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
     }finally{if(_opInFlight.get(cacheKey)===work)_opInFlight.delete(cacheKey);}
    }
    const bodyStr=await work;
    return new Response(bodyStr,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
   }
   const stockHistory=action==='stock-futures-history';
   const stockLive=action==='stock-futures';
   const stockUnderlying=stockLive||stockHistory||action==='stock-expiries'||action==='stock-chain';
   const underlying=stockUnderlying?Symbols.resolve(url.searchParams.get('symbol')||''):'NIFTY';
   const instrument_key=stockUnderlying?upstoxKey(underlying,Symbols):allowedIndices.NIFTY;
   if(!instrument_key)return json({error:'No matched underlying instrument.'},404);
   const today=new Date(Date.now()+offset).toISOString().slice(0,10);
   if(stockLive||stockHistory||action==='nifty-futures'||action==='nifty-futures-history'){
    const contracts=await requestBroker('/v2/instruments/search?'+new URLSearchParams({query:underlying,exchanges:'NSE',segments:'FO',instrument_types:'FUT',records:'30'}),session.token);
    const expiry=row=>Number.isFinite(row.expiry)&&row.expiry>0?new Date(row.expiry+offset).toISOString().slice(0,10):row.expiry;
    const active=(Array.isArray(contracts)?contracts:[]).filter(row=>row.instrument_type==='FUT'&&
     (row.underlying_key===instrument_key||(!row.underlying_key&&row.underlying_symbol===underlying))&&
     /^NSE_FO\|\d+$/.test(row.instrument_key||'')&&/^\d{4}-\d{2}-\d{2}$/.test(expiry(row)||'')&&expiry(row)>=today).sort((a,b)=>expiry(a).localeCompare(expiry(b)));
    if(stockHistory||action==='nifty-futures-history'){
     const selection=url.searchParams.get('expiry');
     const selected=selection?active.find(contract=>expiry(contract)===selection):active[0];
     if(!selected)return json({error:'No matching active futures expiry returned by Upstox.'},404);
     const to=new Date(Date.parse(today)-day).toISOString().slice(0,10);
     const from=new Date(Date.parse(today)-90*day).toISOString().slice(0,10);
     const history=key=>requestBroker('/v3/historical-candle/'+encodeURIComponent(key)+'/days/1/'+to+'/'+from,session.token);
     const [futures,spot]=await Promise.allSettled([history(selected.instrument_key),history(instrument_key)]);
     if(futures.status==='rejected')throw futures.reason;
     const rows=alignFuturesHistory(futures.value,spot.value,{from,to,expiry:expiry(selected)});
     return json({expiry:expiry(selected),symbol:selected.trading_symbol,expiries:[...new Set(active.map(expiry))],rows,from,to,spotAvailable:spot.status==='fulfilled'&&rows.some(row=>row.spotClose!==null)});
    }
    const front=active[0];
    if(!front)return json({error:'Upstox did not return an active futures contract.'},404);
    const data=await requestBroker('/v3/market-quote/quotes?'+new URLSearchParams({instrument_key:[instrument_key,front.instrument_key].join(',')}),session.token);
    const find=key=>Object.values(data||{}).find(quote=>quote.instrument_token===key);
    const future=find(front.instrument_key),spot=find(instrument_key);
    const valid=n=>typeof n==='number'&&Number.isFinite(n)?n:null;
    const futureTime=Number(future?.last_trade_time),spotTime=Number(spot?.last_trade_time),f=valid(future?.last_price),s=valid(spot?.last_price);
    const aligned=futureTime>0&&spotTime>0&&Math.abs(futureTime-spotTime)<=60000;
    const previousClose=valid(future?.prev_close_price)??(f>0&&valid(future?.net_change)!==null?f-future.net_change:null);
    return json({symbol:front.trading_symbol,expiry:expiry(front),future:f,spot:s,previousClose,
     futureTime:Number.isSafeInteger(futureTime)&&futureTime>0?futureTime:null,
     spotTime:Number.isSafeInteger(spotTime)&&spotTime>0?spotTime:null,
     basis:aligned&&f>0&&s>0?f-s:null,oi:valid(future?.oi),previousOI:valid(future?.previous_oi),
     retrievedAt:new Date().toISOString()});
   }
   if(action==='nifty-expiries'||action==='stock-expiries'){
    const contracts=await requestBroker('/v2/option/contract?'+new URLSearchParams({instrument_key}),session.token);
    const expiries=[...new Set((Array.isArray(contracts)?contracts:[]).map(row=>row.expiry).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&d>=today))].sort().slice(0,12);
    return json({expiries});
   }
   if(action==='nifty-chain'||action==='stock-chain'){
    const expiry_date=url.searchParams.get('expiry')||'';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(expiry_date)||expiry_date<today||!Number.isFinite(Date.parse(expiry_date))||new Date(expiry_date).toISOString().slice(0,10)!==expiry_date)return json({error:'Choose an available Nifty expiry.'},400);
    const rows=await requestBroker('/v2/option/chain?'+new URLSearchParams({instrument_key,expiry_date}),session.token);
    return json({...optionContext(rows,expiry_date),retrievedAt:new Date().toISOString()});
   }
   const results=await Promise.allSettled([
    requestBroker('/v2/market/fii?'+new URLSearchParams({data_type:'NSE_EQ|CASH,NSE_FO|INDEX_FUTURES',interval:'1D'}),session.token),
    requestBroker('/v2/market/dii?'+new URLSearchParams({data_type:'NSE_EQ|CASH',interval:'1D'}),session.token)
   ]);
   return json({fii:results[0].value??null,dii:results[1].value??null,retrievedAt:new Date().toISOString()});
  }catch(error){return json({error:error.status?error.message:'Upstox research data is currently unavailable.'},error.status||502)}
 }
 if(action==='quote'&&request.method==='GET'){
  const session=await upstoxSession(request,env,url);
  if(!session)return json({error:'Connect Upstox in Data.'},401);
  try{
   const instrument=upstoxKey(Symbols.resolve(url.searchParams.get('symbol')||''),Symbols);
   if(!instrument)return json({error:'This instrument could not be matched to Upstox.'},404);
   const data=await requestBroker('/v3/market-quote/quotes?'+new URLSearchParams({instrument_key:instrument}),session.token);
   const quote=Object.values(data||{}).find(row=>row.instrument_token===instrument);
   const price=quote?.last_price,time=Number(quote?.last_trade_time);
   if(!Number.isFinite(price)||price<=0||!Number.isSafeInteger(time)||time<=0)return json({error:'Upstox returned no timestamped trade.'},502);
   const previous=Number.isFinite(quote.prev_close_price)&&quote.prev_close_price>0
    ?quote.prev_close_price:Number.isFinite(quote.net_change)?price-quote.net_change:null;
   return json({price,time,pct:previous>0?100*(price/previous-1):null,observedAt:Date.now()});
  }catch(error){return json({error:error.status?error.message:'Upstox is currently unavailable.'},error.status||502)}
 }
 if(request.headers.get('Origin')!==origin)return json({error:'Open Equora to manage your private connection.'},403);
 try{
  if(action==='disconnect'&&request.method==='POST')return json({connected:false},200,cookie('',0));
  if(action==='connect'&&request.method==='POST'){
   if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Expected a token form.'},415);
   const reader=request.body?.getReader(),chunks=[];
   if(!reader)return json({error:'Enter your Analytics Token.'},400);
   let total=0;
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>3400){await reader.cancel();return json({error:'The token is too long.'},413)}
    chunks.push(value);
   }
   let token;
   try{
    const rawTok=String(JSON.parse(decoder.decode(Uint8Array.from(chunks.flatMap(chunk=>Array.from(chunk))))).token??'').trim();
    token=rawTok.replace(/^Bearer\s+/i,'').replace(/^["']|["']$/g,'').replace(/\s+/g,'');
   }catch{}
   if(typeof token!=='string'||token.length>2600||!/^[A-Za-z0-9._-]{30,}$/.test(token))return json({error:'Enter a valid Upstox Analytics Token (without spaces).'},400);
   const quote=await requestBroker('/v3/market-quote/ltp?instrument_key=NSE_EQ%7CINE002A01018',token);
   if(!Object.values(quote||{}).some(item=>Number.isFinite(item?.last_price)&&item.last_price>0))throw err('Upstox returned no price for the connection check.',502);
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),encoder.encode(JSON.stringify({token,until:Date.now()+year})));
   const value=base64(iv)+'.'+base64(new Uint8Array(sealed));
   return json({connected:true},200,cookie(value,year/1000));
  }
  const ticket=action==='stream-ticket'&&request.method==='POST';
  if(ticket||(action==='stream'&&request.method==='GET')){
   if(!ticket&&request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'A WebSocket connection is required.'},426);
   const session=await upstoxSession(request,env,url);
   if(!session)return json({error:'Connect Upstox in Data.'},401);
   const instrument=upstoxKey(Symbols.resolve(url.searchParams.get('symbol')||''),Symbols);
   if(!instrument)return json({error:'This instrument could not be matched to Upstox.'},404);
   const address=await authorizedURL(session.token);
   if(ticket)return json({address:address.href,instrument});
   address.protocol='https:';
   const response=await fetch(address.href,{headers:{Upgrade:'websocket'},redirect:'error'});
   const upstream=response.webSocket;
   if(!upstream)throw err('Upstox could not open the live stream.',502);
   const [client,server]=Object.values(new WebSocketPair());
   upstream.binaryType='arraybuffer';
   server.accept();upstream.accept();
   const close=socket=>{try{if(socket.readyState===1)socket.close(1000,'Closed')}catch{}};
   let last=null;
   upstream.addEventListener('message',async event=>{
    try{
     const frame=event.data instanceof Blob?await event.data.arrayBuffer():event.data;
     if(!(frame instanceof ArrayBuffer)&&!(frame instanceof Uint8Array))return;
     const tick=decodeTick(frame,instrument);
     if(!tick||tick.time<(last?.time||0)||server.readyState!==1)return;
     if(tick.time===last?.time&&tick.price===last.price&&tick.snapshot===last.snapshot&&tick.dayVolume===last.dayVolume)return;
     last=tick;server.send(JSON.stringify(tick));
    }catch{}
   });
   for(const event of ['close','error']){
    server.addEventListener(event,()=>close(upstream));
    upstream.addEventListener(event,()=>close(server));
   }
   upstream.send(subscribeToTrades(instrument));
   return new Response(null,{status:101,webSocket:client});
  }
  return json({error:'Unknown Upstox action.'},404);
 }catch(error){return json({error:error.status?error.message:'Upstox is currently unavailable.'},error.status||502)}
}
