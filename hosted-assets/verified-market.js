import Market from '../lib/sector-intelligence.cjs';
import * as U from '/ui.js';

const store='reports';
const indexSource='https://www.niftyindices.com/reports/historical-data';
const reportsSource='https://www.nseindia.com/all-reports';
const catalogSource='https://www.niftyindices.com/indices/equity/sectoral-indices';
const link=(label,url)=>U.link(label,url);
let connection;
let cached;
const changes=typeof BroadcastChannel==='function'?new BroadcastChannel('equora:market-report-updates'):null;
if(changes)changes.onmessage=()=>{cached=null};

function missingReports(entry){
 const equities=entry.kind==='Cash market and delivery';
 const folder=equities?'products/content/sec_bhavdata_full_':'content/indices/ind_close_all_';
 return entry.missing.map(date=>link(date,'https://nsearchives.nseindia.com/'+folder+date.split('-').reverse().join('')+'.csv').html).join(' · ');
}

function database(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const request=indexedDB.open('equora:verified-market:'+window.samatvaScope,1);
  request.onupgradeneeded=()=>request.result.createObjectStore(store,{keyPath:['kind','key']});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(Error('This browser could not open private report storage.'));
 }).catch(error=>{connection=null;throw error});
 return connection;
}

async function transact(mode,apply){
 const db=await database();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(store,mode);
  const request=apply(tx.objectStore(store));
  tx.oncomplete=()=>resolve(request?.result);
  tx.onabort=tx.onerror=()=>reject(Error('This browser could not read or save private market reports.'));
 });
}

export async function verifiedMarket(){
 const now=Date.now(),expected=Market.lastExpected(now);
 if(cached?.expected===expected)return cached;
 const reports=await transact('readonly',bucket=>bucket.getAll());
 cached=Market.build(reports,now);
 return cached;
}

export function importPrompt(){
 return U.note('Add NSE reports in Data to see the verified sector calculations. Reports stay in this browser.')+
  '<div class="pad"><a class="button primary" href="#connections">Open Data</a></div>';
}

export function freshness(date,expected){
 return date?(date<expected?U.note('Stale data · Last verified observation '+date+'. Expected through '+expected+'.',true):''):'';
}

export async function renderVerification(ctx){
 const host=ctx.root.querySelector('#verified-market-data');
 const e=U.esc;
 host.innerHTML=U.card('Verified market data','<div class="pad"><form id="nse-report-form" class="actions"><label>NSE CSV reports<input type="file" name="reports" multiple accept=".csv,text/csv" required></label><button class="primary">Import reports</button></form>'+
  '<div id="nse-import-result" role="status"></div>'+
  '<details><summary>Which reports to import</summary><p>Use the downloadable daily index snapshots, Full Bhavcopy and Security Deliverable CSVs, and official index constituent CSVs. Keep the original filenames. Import files in batches or add sessions over time.</p>'+
  '<p>For five-session turnover, import five consecutive cash-market files. For a 20-session activity baseline, import the latest cash-market file and the preceding 20. For 60-session index returns, import 61 consecutive index closes. A weekly rotation point needs 14 completed weeks of index closes.</p>'+
  '<p>Imported files are processed and stored in this browser. The published NSE 2026 equities calendar includes Budget Day and Muhurat Trading. The status table uses the import time because source retrieval time is unavailable in a CSV.</p></details></div><div id="nse-verification"></div>');
 const output=host.querySelector('#nse-import-result'),summary=host.querySelector('#nse-verification');
 async function paint(){
  const data=await verifiedMarket();
  if(!ctx.valid())return;
  const sources=[link('NSE Indices historical data',indexSource),link('NSE daily index snapshots',reportsSource),link('NSE daily reports',reportsSource)];
  const rows=data.metadata.map((entry,i)=>[entry.kind,sources[i],entry.observation||'—',U.time(entry.updatedAt),
   entry.coverage+' / '+entry.required+' sessions',entry.missing.length?U.raw('<details><summary>'+entry.missing.length+' missing · download reports</summary>'+missingReports(entry)+'</details>'):'—',
   entry.observation?(entry.observation<entry.expected?'Stale · expected '+entry.expected:entry.missing.length?'Date validated · gaps present':'Report date and schema validated'):'Awaiting reports',
   i===0?'Aligned daily closes, including Nifty 50':i===1?'Last scheduled NSE session of each completed week':'EQ/RR activity, turnover in ₹ crore and quantity-weighted delivery',
   entry.duplicates]);
  rows.push(['Current index membership',link('Official sector indices',catalogSource),'Current file · effective date unspecified',U.time(data.membershipUpdatedAt),
   data.memberCoverage+' / '+data.groups.length+' sectors','—',data.memberCoverage?'Symbols validated':'Awaiting reports','Current membership snapshot for breadth and constituent aggregation','—']);
  rows.push(['Sector institutional transactions',link('NSE aggregate FII/DII reports','https://www.nseindia.com/reports/fii-dii'),'—','—','Sector-level records unavailable','—','Unavailable','Exchange-wide figures cannot be attributed to sectors','—']);
  summary.innerHTML=(data.calendarSupported?'':U.note('The verified NSE session calendar currently covers 2026.',true))+
   U.table(['Dataset','Original source','Observation','Last successful import','Coverage','Missing sessions','Verification','Method','Duplicate keys excluded'],rows)+
   '<details class="pad"><summary>Verification by sector</summary>'+U.table(['Sector','Index close · '+(data.asOf||'Unavailable'),'Cash-market members · '+(data.equityDate||'Unavailable'),'Member file imported','Weekly observation'],data.groups.map(row=>[
    row.name,U.num(row.indexClose),row.participation?row.participation.latestCoverage+' / '+row.members:'—',
    U.time(row.memberImportedAt),row.latest?.date||row.issue]))+'</details>';
 }
 const form=host.querySelector('form'),button=form.querySelector('button');
 form.onsubmit=async event=>{
  event.preventDefault();button.disabled=true;
  output.innerHTML=U.loading('Validating NSE files…');
  const rejected=[],ready=new Map(),ambiguous=new Set();
  try{
   const importedAt=new Date().toISOString(),expected=Market.lastExpected();
   for(const file of form.elements.reports.files){
    try{
     if(file.size>4_000_000)throw Error('File exceeds 4 MB.');
     for(const report of Market.parseFile(file.name,await file.text())){
      if(report.kind!=='members'&&(!expected||report.key>expected))throw Error('Session is not yet complete.');
      const key=report.kind+':'+report.key;
      if(ready.has(key)||ambiguous.has(key)){
       ambiguous.add(key);ready.delete(key);
       throw Error('Multiple selected files represent the same dataset and date.');
      }
      ready.set(key,{...report,importedAt});
     }
    }catch(error){rejected.push(file.name+' · '+error.message)}
   }
   if(ready.size){
    await transact('readwrite',bucket=>{for(const report of ready.values())bucket.put(report)});
    cached=null;
    changes?.postMessage('updated');
   }
   if(!ctx.valid())return;
   output.innerHTML=U.note(ready.size+' report records imported. '+rejected.length+' files skipped.',rejected.length>0)+
    (rejected.length?'<details><summary>Import details</summary><ul>'+rejected.map(message=>'<li>'+e(message)+'</li>').join('')+'</ul></details>':'');
   form.reset();await paint();
  }catch(error){if(ctx.valid())output.innerHTML=U.error(error)}
  finally{button.disabled=false}
 };
 try{await paint()}catch(error){if(ctx.valid())summary.innerHTML=U.error(error)}
}
