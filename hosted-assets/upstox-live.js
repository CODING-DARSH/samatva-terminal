import {decodeTick,subscribeToTrades} from './upstox-wire.js';

const minute=60000,day=86400000,offset=19800000,start=(9*60+15)*minute,close=(15*60+30)*minute;
const sizes={m1:1,m3:3,m5:5,m10:10,m15:15,m20:20,m30:30,h1:60,h4:240};

export function liveBucket(time,frame){
 const date=new Date(time+offset),local=(time+offset)%day,size=sizes[frame]*minute;
 if(!size||local<start||local>=close||[0,6].includes(date.getUTCDay()))return null;
 return time-(local-start)%size;
}

export function liveCandle(prior,tick,frame,now=Date.now()){
 if(!freshTrade(tick,now))return null;
 const t=liveBucket(tick.time,frame);
 if(t===null||t!==liveBucket(now,frame)||prior?.lastTick>tick.time||prior?.t>t)return null;
 const same=prior?.t===t;
 const bar=same?{...prior,h:Math.max(prior.h,tick.price),l:Math.min(prior.l,tick.price),c:tick.price,lastTick:tick.time}:
  {t,o:tick.price,h:tick.price,l:tick.price,c:tick.price,v:null,lastTick:tick.time,partialRange:true};
 if(Number.isSafeInteger(tick.dayVolume)&&tick.dayVolume>=0&&!tick.snapshot){
  const baseline=same&&Number.isSafeInteger(prior.volumeBase)&&tick.dayVolume>=prior.lastDayVolume?prior.volumeBase:tick.dayVolume;
  bar.volumeBase=baseline;bar.lastDayVolume=tick.dayVolume;
  bar.v=tick.dayVolume-baseline;bar.partialVolume=true;
 }
 return bar;
}

export function freshTrade(tick,now=Date.now()){
 return Number.isFinite(tick?.price)&&tick.price>0&&Number.isSafeInteger(tick.time)&&tick.time<=now+5000&&now-tick.time<=60000;
}
export const marketDay=time=>Math.floor((time+offset)/day);
export function validClosingQuote(tick,now,historyTime){
 return Number.isFinite(tick?.price)&&tick.price>0&&Number.isSafeInteger(tick.time)&&
  tick.time>0&&tick.time<=now+5000&&(!Number.isFinite(historyTime)||marketDay(tick.time)>=marketDay(historyTime));
}

const tradeClock=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export const tradeTime=time=>tradeClock.format(time)+' IST';

export function openUpstoxFeed({symbol,onTick,onStatus,onFailure=()=>{}}){
 const url=new URL('/api/v2/upstox/stream',location.origin);
 url.protocol=location.protocol==='https:'?'wss:':'ws:';url.searchParams.set('symbol',symbol);
 let socket,timer,authorization,stopped=false,lastProgress=0,retries=0,direct=true;
 function retry(){
  if(stopped)return;
  direct=!direct;
  onStatus('Upstox stream disconnected · reconnecting');
  timer=setTimeout(connect,Math.min(30000,300*2**Math.min(retries++,7)));
 }
 async function connect(){
  if(stopped)return;
  socket=null;
  const usingDirect=direct;
  let address=url,instrument=null;
  onStatus(usingDirect?'Connecting directly to Upstox…':'Connecting to Upstox…');
  if(usingDirect){
   authorization=new AbortController();
   try{
    const response=await fetch('/api/v2/upstox/stream-ticket?'+new URLSearchParams({symbol}),{
     method:'POST',signal:authorization.signal,cache:'no-store'
    });
    const ticket=await response.json();
    if(!response.ok){
     onFailure(ticket.error||'Upstox stream authorization failed.');
     if(response.status===401||response.status===404)return;
     retry();return;
    }
    address=new URL(ticket.address);instrument=ticket.instrument;
    if(address.protocol!=='wss:'||!address.hostname.endsWith('.upstox.com')||typeof instrument!=='string')throw Error();
   }catch{
    if(!stopped)onFailure('Could not obtain a direct Upstox stream address.');
    retry();return;
   }finally{authorization=null}
  }
  if(stopped)return;
  lastProgress=performance.now();
  let connection;
  try{connection=socket=new WebSocket(address)}catch{retry();return}
  if(usingDirect)connection.binaryType='arraybuffer';
  connection.onopen=()=>{
   if(stopped)return;
   if(usingDirect)connection.send(subscribeToTrades(instrument));
   lastProgress=performance.now();
   onStatus(usingDirect?'Upstox connected directly · waiting for a fresh trade':'Upstox connected · waiting for a fresh trade');
  };
  connection.onmessage=event=>{
   if(stopped)return;
   try{
    const tick=usingDirect?decodeTick(event.data,instrument):JSON.parse(event.data);
    if(!tick)return;
    lastProgress=performance.now();
    if(onTick(tick)&&!tick.snapshot)retries=0;
   }catch{}
  };
  connection.onclose=()=>{
   if(stopped)return;
   if(usingDirect)onFailure('The direct Upstox WebSocket closed before it could sustain the stream.');
   retry();
  };
 }
 connect();
 const watch=setInterval(()=>{
  if(socket&&socket.readyState<WebSocket.CLOSING&&performance.now()-lastProgress>(socket.readyState===WebSocket.CONNECTING?4500:15000))socket.close();
 },1000);
 return ()=>{stopped=true;authorization?.abort();clearTimeout(timer);clearInterval(watch);if(socket&&socket.readyState<WebSocket.CLOSING)socket.close()};
}

