'use strict';
function describe(q,now=Date.now()){
 const parsed=Date.parse(q.timestamp),valid=Number.isFinite(parsed)&&parsed<=now+60000,age=valid?Math.max(0,(now-parsed)/1000):null,broker=/FYERS|Upstox|Kite|Zerodha/i.test(q.source||''),historical=q.dataMode==='historical'||/Local CSV/i.test(q.source||'');
 return{timestamp:valid?new Date(parsed).toISOString():null,ageSeconds:age,status:historical?'historical-close':q.stale?'cached':age===null?'time-unknown':age>90?'stale-snapshot':broker?'recent-snapshot':'delayed-snapshot',mode:q.transport==='stream'?'stream':'snapshot',providerType:historical?'historical':broker?'broker':'public',qualityNote:historical?'Imported historical close; not a live quote.':!valid?'Source timestamp unavailable or invalid.':q.stale?'Cached value; refresh failed.':age>90?'Older observation; inspect the source timestamp.':broker?q.transport==='stream'?'Broker data-socket observation; inspect trade time and receipt time.':'Recent broker snapshot; polled, not a tick stream.':'Public snapshot; provider delay may apply.'};
}
async function route({selected,candidates,broker,publicQuote,timeout}){
 let cached=null,failed=false;
 for(const p of candidates){try{const q=await timeout(()=>broker(p),3000);if(q?.stale){cached=q;failed=true;continue}if(!(q?.price>0))throw Error('Invalid broker quote');return q}catch(e){failed=true;if(selected!=='auto')throw e}}
 if(selected!=='auto'&&selected!=='public'&&!candidates.length)throw Object.assign(Error('Selected quote source is not connected. Open Data connections.'),{status:401});
 if(selected!=='auto'&&selected!=='public'&&cached)return cached;
 try{const q=await timeout(publicQuote,8000);if(!(q?.price>0))throw Error('Invalid public quote');return{...q,fallbackReason:selected==='auto'?(failed?'Broker unavailable; public fallback.':!candidates.length?'No connected broker; public fallback.':null):null}}catch(e){if(cached)return{...cached,fallbackReason:'Public fallback also unavailable; cached broker observation.'};throw e}
}
function createBackoff(clock=Date.now){const state=new Map();return{clear:p=>state.delete(p),run:async(p,fn)=>{const until=state.get(p);if(until&&clock()<until)throw Error('Provider temporarily paused after a failed request; public fallback remains available.');try{const q=await fn();state.delete(p);return q}catch(e){const delay=/429|401|403|token|authenticate/i.test(String(e.message))?60000:10000;state.set(p,clock()+delay);throw e}}}}
module.exports={describe,route,createBackoff};
