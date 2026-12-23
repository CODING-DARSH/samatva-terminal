import * as D from '/data.js';
import * as U from '/ui.js';
import {liveBucket} from '/upstox-live.js';

const fmt=(n,d=2)=>Number.isFinite(n)?U.num(n,d):'—';
const observed=(a,b)=>Number.isFinite(a)&&Number.isFinite(b);
const chartLink=s=>U.raw('<a href="#technicals?'+U.esc(new URLSearchParams({symbol:s}))+'">'+U.esc(s)+'</a>');
const signed=n=>Number.isFinite(n)?(n>0?'+':'')+fmt(n):'—';

export function futuresReading(rows){
 const current=rows.at(-1),prior=rows.at(-2);
 if(!current||!prior||!observed(current.basis,prior.basis)||!observed(current.oi,prior.oi))return 'Two matched closes with open interest are needed to compare positioning. Check the dates and spot coverage.';
 const basis=current.basis-prior.basis,oi=current.oi-prior.oi;
 const premium=current.basis>0?'a premium to spot':current.basis<0?'a discount to spot':'the same price as spot';
 const move=basis>0?'rose':basis<0?'fell':'held steady';
 const exposure=oi>0?'increased':oi<0?'decreased':'held steady';
 return 'The future closed at '+premium+'. Basis '+move+' by '+fmt(Math.abs(basis))+' points and OI '+exposure+
  ' ('+signed(oi)+') since '+prior.date+'. Compare another expiry: a move isolated to the front month near expiry may reflect rollover. OI measures outstanding positions and cannot tell which side initiated them.';
}
export function futuresHistory(host,valid){
 host.innerHTML='<details class="card pad"><summary>Nifty futures basis &amp; OI history</summary>'+
  '<div class="actions"><label>Expiry<select data-futures-history-expiry disabled><option>Nearest active</option></select></label><button type="button">Load history</button></div><div data-history-output></div></details>';
 const select=host.querySelector('select'),button=host.querySelector('button'),output=host.querySelector('[data-history-output]');
 button.onclick=async()=>{
  const expiry=select.disabled?'':select.value;
  button.disabled=select.disabled=true;output.innerHTML=U.loading('Matching Upstox futures and Nifty spot closes…');
  try{
   const d=await D.api('upstox/nifty-futures-history?'+new URLSearchParams(expiry?{expiry}:{}));
   if(!valid())return;
   select.replaceChildren(...d.expiries.map(x=>new Option(x,x)));
   select.value=d.expiry;
   output.innerHTML=U.note(futuresReading(d.rows))+
    (d.rows.length?U.table(['Session','Futures close','Spot close','Basis · points','Open interest'],[...d.rows].reverse().map(r=>[r.date,fmt(r.futuresClose),fmt(r.spotClose),signed(r.basis),fmt(r.oi,0)])):U.empty('Upstox returned no completed candles for this contract.'))+
    U.note(d.symbol+' · Upstox daily candles · up to 90 calendar days, through '+d.to+'. Spot and futures are matched by IST session date. Coverage is limited to active contracts; missing matches stay blank.');
  }catch(error){if(valid())output.innerHTML=U.error(error)+(error.status===401?'<a href="#connections">Connect Upstox</a>':'')}
  finally{button.disabled=false;select.disabled=!select.options[0]?.value.match(/^\d{4}-/)}
 };
 select.onchange=()=>button.click();
}

export function volatilityReading(rows){
 const current=rows.at(-1),prior=rows.at(-2);
 if(!current)return 'Start capture during regular market hours to build this expiry’s history.';
 const skew=current.skew>0?'Downside puts carry higher IV than upside calls':current.skew<0?'Upside calls carry higher IV than downside puts':current.skew===0?'The two option wings have equal IV':'Skew is unavailable because the chain did not contain both qualifying option wings';
 const change=prior&&observed(current.atmIV,prior.atmIV)?' ATM IV moved '+signed(current.atmIV-prior.atmIV)+' percentage points from the last capture.':' Compare another capture from this expiry to see how ATM IV changed.';
 return skew+'.'+change+' If the ATM strike or wing strikes changed, part of the move may come from comparing different contracts. Higher IV means more expensive implied volatility, with direction still open.';
}
const ivKey='equora:nifty-iv-history:v1';
function readIV(){
 try{const result=JSON.parse(localStorage.getItem(ivKey)||'[]');return Array.isArray(result)?result:[]}catch{return []}
}
export function volatilityHistory(host,{valid,cleanup}){
 host.innerHTML='<details class="card pad"><summary>Intraday IV &amp; skew history</summary><div class="actions">'+
  '<button type="button">Start 1-minute capture</button><label>View expiry<select data-iv-expiry></select></label><label>Captured session<select aria-label="Captured IV session"></select></label></div><div role="status" data-iv-status></div><div data-iv-history></div></details>';
 const output=host.querySelector('[data-iv-history]'),status=host.querySelector('[data-iv-status]'),button=host.querySelector('button');
 const session=host.querySelector('[aria-label="Captured IV session"]'),expirySelect=host.querySelector('[data-iv-expiry]');
 let expiry=null,viewExpiry=null,timer=null,busy=false,generation=0;
 const day=t=>new Date(t+19800000).toISOString().slice(0,10);
 function paint(){
  const saved=readIV().filter(r=>Number.isFinite(r?.t)&&/^\d{4}-\d{2}-\d{2}$/.test(r.expiry));
  const expiries=[...new Set([expiry,...saved.map(r=>r.expiry)].filter(Boolean))].sort().reverse();
  if(!expiries.includes(viewExpiry))viewExpiry=expiry||expiries[0];
  expirySelect.replaceChildren(...(expiries.length?expiries.map(x=>new Option(x,x)):[new Option('No expiries','')]));
  if(viewExpiry)expirySelect.value=viewExpiry;
  const rows=saved.filter(r=>r.expiry===viewExpiry).sort((a,b)=>a.t-b.t);
  const dates=[...new Set(rows.map(r=>day(r.t)))].reverse(),selected=session.value;
  session.replaceChildren(...(dates.length?dates.map(x=>new Option(x,x)):[new Option('No captures','')]));
  if(dates.includes(selected))session.value=selected;
  const visible=rows.filter(r=>day(r.t)===session.value);
  output.innerHTML=U.note(volatilityReading(visible))+(visible.length?U.table(['Retrieved · IST','ATM strike','ATM IV %','Put − call IV · pp','Put strike / delta','Call strike / delta'],[...visible].reverse().map(r=>[U.time(new Date(r.t).toISOString()),fmt(r.atmStrike,0),fmt(r.atmIV),signed(r.skew),fmt(r.putStrike,0)+' / '+fmt(r.putDelta,3),fmt(r.callStrike,0)+' / '+fmt(r.callDelta,3)])):'')+
   U.note('Private to this browser. Captures run while this view is open and visible. The clock marks retrieval time. There is no backfill for past snapshots. Skew uses quoted out-of-the-money options nearest ±0.25 delta within ±0.075.');
 }
 function stop(){generation++;clearInterval(timer);timer=null;button.textContent='Start 1-minute capture'}
 async function sample(){
  if(!valid()||!expiry||!timer||busy||document.hidden)return;
  if(liveBucket(Date.now(),'m5')===null){status.textContent='Waiting for regular NSE market hours.';return}
  busy=true;const choice=expiry,id=generation;
  try{
   const d=await D.api('upstox/nifty-chain?'+new URLSearchParams({expiry:choice}));
   if(!valid()||id!==generation)return;
   const t=Date.parse(d.retrievedAt),v=d.volatility;
   if(!Number.isFinite(t)||liveBucket(t,'m5')===null||(!Number.isFinite(v?.atmIV)&&!Number.isFinite(v?.skew))){status.textContent='No usable IV in this snapshot.';return}
   const bucket=Math.floor(t/60000);
   const rows=readIV().filter(r=>r&&Number.isFinite(r.t)&&t-r.t<14*86400000&&(r.expiry!==choice||Math.floor(r.t/60000)!==bucket));
   rows.push({t,expiry:choice,atmStrike:d.atmStrike,...v});
   try{
    localStorage.setItem(ivKey,JSON.stringify(rows.slice(-3000)));
    status.textContent='Last saved '+U.time(d.retrievedAt);
   }catch{
    try{
     localStorage.setItem(ivKey,JSON.stringify(rows.slice(-500)));
     status.textContent='Saved recent 500 IV samples (browser storage tight) · '+U.time(d.retrievedAt);
    }catch{status.textContent='Browser storage full; pause capture or export workspace.'}
   }
   paint();
  }catch(error){if(valid()&&id===generation){status.textContent=error.message;if(error.status===401)stop()}}
  finally{busy=false}
 }
 button.onclick=()=>{
  if(timer){stop();status.textContent='Capture stopped.';return}
  if(!expiry){status.textContent='Load Nifty expiries and choose an expiry first.';return}
  viewExpiry=expiry;paint();
  status.textContent='Capturing '+expiry;
  timer=setInterval(sample,60000);button.textContent='Stop capture';sample();
 };
 session.onchange=paint;
 expirySelect.onchange=()=>{viewExpiry=expirySelect.value;session.selectedIndex=-1;paint()};
 cleanup(stop);paint();
 return next=>{if(expiry===next)return;stop();expiry=viewExpiry=next;status.textContent='';session.value='';paint()};
}

export function participationWatch(host,valid){
 host.innerHTML='<details class="card pad"><summary>Participation watchlist</summary><div class="actions"><button type="button">Load watched stocks</button></div><div data-watchout></div><div data-watchownership></div></details>';
 const load=host.querySelector('button'),output=host.querySelector('[data-watchout]'),ownership=host.querySelector('[data-watchownership]');
 let request=0;
 load.onclick=async()=>{
  const list=(D.workspace?.watchlist||[]).slice(0,20);
  if(!list.length){output.innerHTML=U.empty('Add stocks to your watchlist from Charts first.');return}
  load.disabled=true;output.innerHTML=U.loading('Comparing NSE delivery and turnover reports…');
  try{
   const d=await D.api('participation-watch?'+new URLSearchParams({symbols:list.join(',')}));
   if(!valid())return;
   const sorted=[...d.rows].sort((a,b)=>(b.relativeTurnover.ratio??-1)-(a.relativeTurnover.ratio??-1));
   const ratio=x=>Number.isFinite(x.ratio)?fmt(x.ratio)+'× ('+x.count+')':'— ('+x.count+')';
   output.innerHTML=U.note('NSE close '+d.date+' · First '+list.length+' watchlist symbols. Ratios compare with up to five prior available reports and need at least three matching observations. Parentheses show sample size.')+
    U.table(['Stock','Turnover · ₹ cr','Delivery %','Relative turnover','Relative delivered shares','Readout','Ownership filing'],sorted.map((r,i)=>[
     chartLink(r.symbol),fmt(Number.isFinite(r.turnover)?r.turnover/100:null),fmt(r.deliveryPct),ratio(r.relativeTurnover),ratio(r.relativeDelivery),
     participationReading(r),U.raw('<button type="button" data-ownership="'+i+'">View filings</button>')
    ]))+U.note('A 1.5× readout is an exploratory flag for unusual participation. Delivery volume does not identify buyers. Compare the chart and the filing separately.')+
    '<details><summary>Source reports</summary>'+d.sources.map(x=>'<div>'+U.link(x.date,x.url).html+'</div>').join('')+'</details>';
   output.querySelectorAll('[data-ownership]').forEach(button=>button.onclick=async()=>{
    const symbol=sorted[Number(button.dataset.ownership)].symbol,id=++request;
    ownership.innerHTML=U.loading('Loading ownership filings for '+symbol+'…');
    try{
     const d=await D.api('ownership-index?'+new URLSearchParams({symbol}));
     if(!valid()||id!==request)return;
     const rows=d.rows.slice(0,4);
     ownership.innerHTML='<h3>'+U.esc(symbol)+' ownership disclosures</h3>'+
      (rows.length?U.table(['Period','File published','Promoter %','Public %','Original filing'],rows.map(r=>[r.period,r.published||'—',fmt(r.promoter),fmt(r.public),r.sourceURL?U.link('NSE filing',r.sourceURL):'—'])):U.empty('No matching shareholding filing returned.'))+
      U.note('The public category combines different types of holders. Filing dates and ownership percentages are periodic disclosures and cannot identify buyers in the latest session.');
    }catch(error){if(valid()&&id===request)ownership.innerHTML=U.error(error)}
   });
  }catch(error){if(valid())output.innerHTML=U.error(error)}
  finally{load.disabled=false}
 };
}
export function participationReading(row){
 const t=row.relativeTurnover.ratio,d=row.relativeDelivery.ratio;
 if(!observed(t,d))return 'Baseline incomplete';
 if(t>=1.5&&d>=1.5)return 'Turnover and delivery elevated';
 if(t>=1.5)return 'Turnover elevated; delivery less pronounced';
 if(d>=1.5)return 'Delivery elevated; turnover less pronounced';
 return 'Below the unusual-activity threshold';
}
