import {recordFeed} from '/feed-status.js';
import{toast}from'/ui.js';
export let workspace=null;let csrf='';let readController=new AbortController();const inFlightGet=new Map();
export function isNseMarketWindow(nowMs=Date.now()){const d=new Date(nowMs+19800000),day=d.getUTCDay();if(day===0||day===6)return false;const mins=d.getUTCHours()*60+d.getUTCMinutes();return mins>=540&&mins<=945}
export function requestSignal(){return readController.signal}
// Pause between research batches without losing the current session or batch number.
export function waitUntilVisible(){
 const signal=requestSignal();
 if(!document.hidden||signal.aborted)return Promise.resolve(!signal.aborted);
 return new Promise(resolve=>{
  function resume(){
   if(document.hidden&&!signal.aborted)return;
   document.removeEventListener('visibilitychange',resume);
   signal.removeEventListener('abort',resume);
   resolve(!signal.aborted);
  }
  document.addEventListener('visibilitychange',resume);
  signal.addEventListener('abort',resume,{once:true});
 });
}
export function resetRequests(){readController.abort();readController=new AbortController();inFlightGet.clear()}
async function remoteAPI(path,options={}){const method=options.method||'GET';const hasBody=method!=='GET'&&method!=='DELETE'&&method!=='HEAD';if(method==='GET'&&!options.noDedup&&inFlightGet.has(path))return inFlightGet.get(path);const controller=new AbortController();const parent=method==='GET'?readController.signal:null;const cancel=()=>controller.abort();parent?.addEventListener('abort',cancel,{once:true});const timeoutMs=path.startsWith('concall-dossier')?155000:path.startsWith('research-')||path.startsWith('market-overview')?80000:path.includes('view=scan')||path.includes('breakout')||path.includes('fpi')||path.includes('rotation')?38000:25000;let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;cancel()},timeoutMs);let promise=null;const exec=async()=>{try{const doFetch=()=>fetch('/api/v2/'+path,{method,signal:controller.signal,headers:{Accept:'application/json',...(method!=='GET'?{'X-Equora-Session':csrf}:{}),...(hasBody?{'Content-Type':'application/json'}:{})},body:hasBody?JSON.stringify(options.body||{}):undefined});let r;
 for(let attempt=0;attempt<2;attempt++){
  try{
   r=await doFetch();
   if(method!=='GET'||attempt||path.startsWith('history?')&&r.status===503||!(r.status===502||r.status===503||r.status===504)||r.headers?.get?.('Retry-After'))break;
  }catch(err){
   if(method!=='GET'||attempt||err?.name==='AbortError'||timedOut||controller.signal.aborted)throw err;
  }
  await new Promise(res=>setTimeout(res,350));
  if(controller.signal.aborted)throw new DOMException('Request cancelled','AbortError');
 }
 let d;try{d=await r.json()}catch{const e=new Error('Unexpected response from Samatva Terminal (HTTP '+r.status+').');e.status=r.status;throw e}
if(!r.ok){const e=new Error(d?.error||'Request failed (HTTP '+r.status+').');e.status=r.status;throw e}recordFeed(path,d);return d}catch(err){if(!controller.signal.aborted||timedOut)recordFeed(path,null);if(timedOut){const e=new Error('The data request timed out.');e.status=408;throw e}throw err}finally{clearTimeout(timeout);parent?.removeEventListener('abort',cancel);if(method==='GET'&&promise&&inFlightGet.get(path)===promise)inFlightGet.delete(path)}};promise=exec();if(method==='GET'&&!options.noDedup)inFlightGet.set(path,promise);return promise}
let storageBound=false;
export async function boot(){csrf='public-stateless-research';workspace=await api('workspace');if(!storageBound){storageBound=true;window.addEventListener('storage',ev=>{if(ev.key===browserKey){workspace=readPrivate();window.dispatchEvent(new Event('equora-watchlist'))}})}return workspace}
export async function refreshWorkspace(){workspace=await api('workspace');return workspace}
export async function save(patch){try{workspace=await api('workspace',{method:'PUT',body:{patch,revision:workspace.revision}});if(Object.hasOwn(patch,'watchlist'))window.dispatchEvent(new Event('equora-watchlist'));return workspace}catch(e){if(e.status===409){workspace=await api('workspace');toast('Your workspace changed in another tab. Your form is still here; try saving again.')}throw e}}
async function migrateLegacy(){const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};const data={};const mapping={aetherWatchlist:'watchlist',aetherPositions:'positions',aetherNotes:'notes',aetherAlerts:'alerts'};for(const[k,v]of Object.entries(mapping)){const value=read(k);if(Array.isArray(value)&&value.length)data[v]=value}if(!Object.keys(data).length)return;let id=localStorage.getItem('aetherV8MigrationId');if(!id){id=crypto.randomUUID();localStorage.setItem('aetherV8MigrationId',id)}if(workspace.migrationIds.includes(id))return;try{workspace=await api('migrate',{method:'POST',body:{data,id}});toast('Your existing watchlist, positions, notes and alerts were copied into the saved workspace.')}catch(e){toast('Existing browser data is preserved, but could not be imported: '+e.message)}}
export function symbolValue(defaultValue='RELIANCE'){return new URLSearchParams(location.hash.split('?')[1]||'').get('symbol')||localStorage.getItem('aetherV8Symbol')||defaultValue}
export function go(route,symbol){if(symbol)localStorage.setItem('aetherV8Symbol',symbol);location.hash=route+(symbol?'?symbol='+encodeURIComponent(symbol):'')}
export async function pin(sym){await refreshWorkspace();const on=workspace.watchlist.includes(sym);await save({watchlist:on?workspace.watchlist.filter(s=>s!==sym):[...workspace.watchlist,sym]});toast(on?'Removed from watchlist.':'Added to watchlist.')}
export function cancelled(e){return e?.name==='AbortError'}

const browserKey='aether:shared-workspace:v14',scanJobs=new Map();
const blank=()=>({version:14,revision:0,watchlist:['RELIANCE','TCS','INFY','HDFCBANK','ITC'],positions:[],notes:[],alerts:[],alertHistory:[],studies:[],theses:[],guidanceRecords:[],migrationIds:[],updatedAt:new Date().toISOString()});
function readPrivate(){try{const d=JSON.parse(localStorage.getItem(browserKey));return d&&Array.isArray(d.watchlist)?d:blank()}catch{return blank()}}
// Use final exchange cash closes outside trading hours. Live charts have their own freshness rules.
async function closingQuotes(path,options){
 const query=new URLSearchParams(path.split('?')[1]);
 if(query.get('usage')==='chart')return null;
 const now=new Date(Date.now()+19800000),minutes=now.getUTCHours()*60+now.getUTCMinutes();
 if(![0,6].includes(now.getUTCDay())&&minutes>=540&&minutes<960)return null;
 const names=[...new Set((query.get('symbols')||'').split(',').filter(Boolean))];
 if(!names.length||names.length>50)return null;
 const d=await remoteAPI('client-deals?kind=close&symbols='+encodeURIComponent(names.join(',')),options);
 if(d.day!==d.target)return null;
 const results={},remaining=[];
 for(const name of names){
  const pair=d.rows[name];
  if(!Array.isArray(pair)){remaining.push(name);continue}
  const [price,prev]=pair;
  results[name]={ok:true,data:{symbol:name,price,change:price-prev,pct:100*(price/prev-1),source:'NSE cash close',status:'last-session',currency:'INR',timestamp:d.day+'T15:30:00+05:30',mode:'close',sessionDate:d.day}};
 }
 if(!Object.keys(results).length)return null;
 if(remaining.length){
  query.set('symbols',remaining.join(','));
  try{Object.assign(results,(await remoteAPI('quotes?'+query,options)).results)}catch(e){if(e.name==='AbortError')throw e}
 }
 return {results,mode:'snapshot',observedAt:Date.now()};
}
export async function api(path,options={}){const method=options.method||'GET';
 if(path.startsWith('guidance-records?')){const symbol=new URLSearchParams(path.split('?')[1]).get('symbol');return{symbol,records:(readPrivate().guidanceRecords||[]).filter(r=>r.symbol===symbol)}}
 if(path.startsWith('thesis-check?')){const id=new URLSearchParams(path.split('?')[1]).get('id'),t=readPrivate().theses.find(x=>x.id===id);if(!t)throw new Error('Research file unavailable.');const d=await remoteAPI('radar?'+new URLSearchParams({symbols:t.symbol,range:'5y',horizon:t.horizon})),r=d.rows.find(x=>x.symbol===t.symbol);if(!r)throw new Error(d.errors?.[0]?.error||'Current price context is unavailable.');const old=[...(t.evidence||[])].reverse().find(x=>x.horizon===t.horizon),monitor=t.monitor,value=monitor?r[monitor.metric]:null,known=Number.isFinite(value),triggered=monitor&&known?(monitor.op==='lte'?value<=monitor.value:value>=monitor.value):null;return{symbol:t.symbol,asOf:r.asOf,monitorStatus:!monitor?'No structured condition saved.':!known?'Required condition data is unavailable.':triggered?'Saved review criterion is currently met. Review the thesis.':'Saved review criterion is not currently met.',changes:['price','excess','trend','volatility','rsi','relativeVolume'].map(metric=>({metric,before:old?.[metric]??null,now:r[metric]??null,delta:Number.isFinite(old?.[metric])&&Number.isFinite(r[metric])?r[metric]-old[metric]:null}))}}
 if(path==='filings'||path.startsWith('filings?')){const F=await import('/financial-core.js'),sym=String(options.body?.symbol||new URLSearchParams(path.split('?')[1]||'').get('symbol')||'').trim().toUpperCase();if(!/^[A-Z0-9&.\-^_:=]{1,60}$/.test(sym))throw new Error('Choose a listed instrument first.');const key='aether:financials:v1:'+sym;if(method==='POST'){const data=F.importData({...options.body,symbol:sym,records:options.body?.text?F.parseCSV(options.body.text):options.body?.records}),raw=JSON.stringify(data);if(raw.length>500000)throw new Error('Financial dataset is too large.');const previous=localStorage.getItem(key);if(previous)localStorage.setItem(key+':previous',previous);localStorage.setItem(key,raw);return F.summary(data)}let data=null;try{const raw=localStorage.getItem(key);if(raw){const stored=JSON.parse(raw);data={...F.importData(stored),importedAt:stored.importedAt}}}catch{throw new Error('Saved financial records could not be read. Restore a financial export.')}return F.summary(data)}
 if(path==='workspace'){let state=readPrivate();if(method==='PUT'){if(options.body?.revision!==state.revision)throw Object.assign(new Error('Another tab changed your browser workspace. Reload and try again.'),{status:409});const prevRaw=JSON.stringify(state);const patch=options.body.patch||{};for(const k of ['watchlist','positions','notes','alerts','alertHistory','studies','theses','guidanceRecords','migrationIds'])if(k in patch){if(!Array.isArray(patch[k])||patch[k].length>2000)throw new Error('Workspace collection is too large.');state[k]=patch[k]}if('allocation' in patch){
  const plan=patch.allocation;
  if(!Number.isFinite(plan?.cash)||plan.cash<0||plan.cash>1e15||!Array.isArray(plan.targets)||plan.targets.length>2000||
   plan.targets.some(row=>!row||!/^[-A-Z0-9&.^_:=]{1,60}$/.test(row.symbol)||!Number.isFinite(row.weight)||row.weight<=0||row.weight>100)||
   new Set(plan.targets.map(row=>row.symbol)).size!==plan.targets.length||plan.targets.reduce((sum,row)=>sum+row.weight,0)>100+1e-9)throw Error('Cash must be positive or zero and target weights must total 100% or less.');
  state.allocation=plan;
 }state.revision++;state.updatedAt=new Date().toISOString();const body=JSON.stringify(state);if(body.length>2000000)throw new Error('Export your notes before adding more browser data.');try{localStorage.setItem(browserKey+':previous',prevRaw)}catch{try{localStorage.removeItem(browserKey+':previous')}catch{}}localStorage.setItem(browserKey,body)}return structuredClone(state)}
 if(path==='migrate')return readPrivate();
 if(path==='backup')return{workspace:readPrivate(),exportedAt:new Date().toISOString(),storage:'This browser only'};
 if(path==='check-alerts')return checkAlerts();
 if(path.startsWith('thesis-check')||path.startsWith('evidence-bundle')||path==='import-data')throw new Error('This feature is available in the private laptop edition. Your browser notes remain saved.');
 if(path.startsWith('scan/')){const id=path.split('/')[1];if(!scanJobs.has(id))throw new Error('Scan expired. Start another scan.');return scanJobs.get(id)}
 if(method==='GET'&&/^(pro|intraday-history)\?/.test(path)){
  const routeSignal=readController.signal;
  for(let attempt=0;;attempt++){
   try{return await remoteAPI(path,options)}catch(err){
    if(routeSignal.aborted)throw new DOMException('Navigation cancelled','AbortError');
    const transient=err instanceof TypeError||[408,500,502,503,504].includes(err.status);
    if(!transient||attempt){const q=new URLSearchParams(path.split('?')[1]);throw new Error((q.get('symbol')||'Chart')+' · '+(q.get('frame')||'daily')+' · '+(q.get('range')||'history')+' — '+err.message+(err.status?' [HTTP '+err.status+']':''))}
    await new Promise(resolve=>setTimeout(resolve,700));
    if(routeSignal.aborted)throw new DOMException('Navigation cancelled','AbortError');
   }
  }
 }
 if(method==='GET'&&path.startsWith('quotes?')){
  try{const snapshot=await closingQuotes(path,options);if(snapshot)return snapshot}catch(e){if(e.name==='AbortError')throw e}
 }
 const result=await remoteAPI(path,options);if(path==='scan'&&result.id)scanJobs.set(result.id,result);return result;
}

export async function resolveSymbol(input){const d=await api('resolve?symbol='+encodeURIComponent(String(input).trim()));return d.symbol}

export function allocationPlan(state=workspace){
 const plan=state?.allocation;
 return {cash:Number.isFinite(plan?.cash)&&plan.cash>=0?plan.cash:0,
  targets:Array.isArray(plan?.targets)?plan.targets.filter(row=>typeof row?.symbol==='string'&&Number.isFinite(row.weight)&&row.weight>0&&row.weight<=100):[]};
}

let alertCheck=null,alertOffset=0;
function checkAlerts(){
  if(alertCheck)return alertCheck;
  alertCheck=evaluateAlerts().finally(()=>{alertCheck=null;});
  return alertCheck;
}
async function evaluateAlerts(){
  const start=readPrivate();
  const active=start.alerts.filter(a=>!a.paused&&!a.triggeredAt);
  if(!active.length)return start;
  const universe=[...new Set(active.map(a=>a.s))];
  if(alertOffset>=universe.length)alertOffset=0;
  const symbols=universe.slice(alertOffset,alertOffset+20);
  alertOffset+=symbols.length;
  const {results}=await remoteAPI('quotes?symbols='+encodeURIComponent(symbols.join(',')));
  const current=readPrivate(),now=Date.now(),checkedAt=new Date(now).toISOString(),triggered=[];
  const checked=new Set(active.map(a=>a.id));
  const alerts=current.alerts.map(a=>{
    if(a.paused||a.triggeredAt||!checked.has(a.id)||!symbols.includes(a.s))return a;
    const response=results[a.s],q=response?.ok?response.data:null;
    const age=now-Date.parse(q?.timestamp);
    const fresh=q&&Number.isFinite(q.price)&&q.price>0&&Number.isFinite(age)&&age>=0&&age<900000&&!q.stale&&['delayed-snapshot','recent-snapshot'].includes(q.status);
    const hit=fresh&&(a.r==='Price above'?q.price>a.v:a.r==='Price below'&&q.price<a.v);
    if(hit)triggered.push({id:crypto.randomUUID(),symbol:a.s,rule:a.r,threshold:a.v,price:q.price,triggeredAt:checkedAt,quoteAt:q.timestamp,source:q.source});
    return {...a,lastCheckedAt:checkedAt,lastQuoteAt:q?.timestamp||null,dataStatus:fresh?'Watching':'Waiting for a fresh quote',...(hit?{triggeredAt:checkedAt}:{})};
  });
  workspace=await api('workspace',{method:'PUT',body:{revision:current.revision,patch:{alerts,alertHistory:[...triggered,...current.alertHistory].slice(0,100)}}});
  return workspace;
}
