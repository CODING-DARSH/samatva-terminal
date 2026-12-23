const BROWSER_UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const cache=new Map(),inFlight=new Map(),jsonCache=new Map(),jsonInFlight=new Map();
const hasEdgeCache=()=>typeof caches!=='undefined'&&Boolean(caches?.default);
const jsonHeaders=(headers={})=>({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});
async function cached(key,fn,ttl=60000){
 const now=Date.now(),item=cache.get(key);
 if(item&&item.until>now){cache.delete(key);cache.set(key,item);return item.data;}
 const pending=inFlight.get(key);
 if(pending)return pending;
 const p=(async()=>{
  const data=await fn();
  if(cache.size>=500)cache.delete(cache.keys().next().value);
  cache.set(key,{data,until:Date.now()+ttl});
  return data;
 })();
 inFlight.set(key,p);
 try{return await p;}finally{if(inFlight.get(key)===p)inFlight.delete(key);}
}
async function cachedJsonResponse(key,fn,ttl=60000,headers={}){
 const now=Date.now(),hit=jsonCache.get(key);
 if(hit&&hit.until>now){
  jsonCache.delete(key);jsonCache.set(key,hit);
  return new Response(hit.body,{status:200,headers:jsonHeaders(headers)});
 }
 const pending=jsonInFlight.get(key);
 if(pending)return new Response(await pending,{status:200,headers:jsonHeaders(headers)});
 const work=(async()=>{
  const useEdge=hasEdgeCache()&&ttl>=15000;
  const edgeUrl=useEdge?'https://equora-edge-cache.internal/json-v2/'+encodeURIComponent(key):null;
  if(edgeUrl){
   try{
    const edgeHit=await caches.default.match(edgeUrl);
    if(edgeHit){
     const body=await edgeHit.text();
     if(body){
      if(jsonCache.size>=80)jsonCache.delete(jsonCache.keys().next().value);
      jsonCache.set(key,{body,until:Date.now()+Math.min(ttl,60000)});
      return body;
     }
    }
   }catch{}
  }
  const data=await cached(key,fn,ttl);
  const body=JSON.stringify(data);
  if(jsonCache.size>=80)jsonCache.delete(jsonCache.keys().next().value);
  jsonCache.set(key,{body,until:Date.now()+ttl});
  if(edgeUrl){
   try{
    await caches.default.put(edgeUrl,new Response(body,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age='+Math.max(15,Math.floor(ttl/1000))}}));
   }catch{}
  }
  return body;
 })();
 jsonInFlight.set(key,work);
 try{
  const body=await work;
  return new Response(body,{status:200,headers:jsonHeaders(headers)});
 }finally{if(jsonInFlight.get(key)===work)jsonInFlight.delete(key);}
}
async function fetchRaw(url,opts={}){const u=new URL(url),allowed=['query1.finance.yahoo.com','query2.finance.yahoo.com','www.nseindia.com','www.nseindia.in','nsearchives.nseindia.com','archives.nseindia.com','nsearchives.nseindia.in'];if(!allowed.includes(u.hostname)||u.protocol!=='https:')throw new Error('Unsupported public data source.');const isNse=u.hostname.endsWith('nseindia.com')||u.hostname.endsWith('nseindia.in');const headers={Accept:'application/json,text/plain,text/xml,*/*;q=0.8','Accept-Language':'en-US,en;q=0.9','User-Agent':BROWSER_UA,...(isNse?{Referer:'https://www.nseindia.com/'}:{})};let r;try{r=await fetch(u,{headers,signal:AbortSignal.timeout(Math.min(opts.timeout||10000,12000))})}catch(err){const msg=err?.name==='TimeoutError'?'Provider timed out connecting to '+u.hostname+'.':'Network error contacting '+u.hostname+': '+(err?.message||'request failed');throw Object.assign(new Error(msg),{status:504,sourceHost:u.hostname})}const body=await r.text();if(!r.ok)throw Object.assign(new Error(r.status===404?'No price series was found for this exchange symbol. Search by company name and choose a listed symbol.':'Upstream provider ('+u.hostname+') returned HTTP '+r.status+'. Please retry shortly.'),{status:r.status===404?404:502,httpStatus:r.status,sourceHost:u.hostname});return{status:r.status,body}}
async function fetchJson(url,opts={}){let r;const firstTimeout=url.includes('query1.finance.yahoo.com')?Math.min(opts.timeout||7000,7000):opts.timeout;try{r=await fetchRaw(url,{...opts,timeout:firstTimeout});return JSON.parse(r.body)}catch(e){if(url.includes('query1.finance.yahoo.com')){r=await fetchRaw(url.replace('query1.finance.yahoo.com','query2.finance.yahoo.com'),{...opts,timeout:Math.min(opts.timeout||5500,5500)});return JSON.parse(r.body)}throw e}}
const unavailable=async()=>{throw new Error('Verified company fundamentals are not supplied by this feed. Add source-linked annual records in Financial history.')};
module.exports={cached,cachedJsonResponse,fetchJson,fetchRaw,getFundamentals:unavailable,getFinancials:unavailable,getEarningsPack:unavailable,ISIN:{},setBrokerConfig:()=>{}};
