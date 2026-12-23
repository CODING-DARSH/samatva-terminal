import * as D from '/data.js';
import * as U from '/ui.js';
import {futuresHistory,volatilityHistory} from '/flow-history.js';
import {snapshotLabel} from '/market-snapshot-label.js';

const periods=['1D','1W','1M','3M','6M','1Y'];
const value=(n,digits=2)=>Number.isFinite(n)?U.num(n,digits):'—';
const signed=n=>Number.isFinite(n)?(n>0?'+':'')+value(n)+'%':'—';
const stock=s=>U.raw('<a href="#technicals?'+U.esc(new URLSearchParams({symbol:s}))+'">'+U.esc(s)+'</a>');
const indiaDate=ms=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium'}).format(ms);

export function sectorSnapshot(host,ctx){
 let busy=false,lastSnapshot=null;
 function paint(snapshot,failed=false){
  const {at,rows}=snapshot;
  const status=snapshotLabel(at)+' · '+U.num(rows.length,0)+' sector indices reporting';
  const ranked=rows.filter(row=>Number.isFinite(row.move)).sort((a,b)=>b.move-a.move);
  const sectors=ranked.map(r=>'<div class="sector-cell '+U.tone(r.move)+'" style="--strength:'+Math.min(22,5+Math.abs(r.move)*5)+'%"><span>'+U.esc(r.name.replace(/^Nifty /i,''))+'</span><strong>'+U.pct(r.move)+'</strong></div>').join('');
   host.innerHTML=U.card('Intraday sector performance',
    U.note(status+(failed?' · Refresh failed. Showing the previously loaded snapshot.':''),failed)+
    (sectors?'<div class="sector-grid" aria-label="Ranked by session return">'+sectors+'</div>':'')+
    (rows.length?'<details class="sector-prices"><summary>Index levels and excess returns</summary>'+U.table(['Sector','Index level','Session change','Excess vs Nifty 50'],rows.map(r=>[r.name,value(r.price),U.pctTone(r.move),U.signedTone(r.excess,' pp',2)]))+'</details>':U.empty('No sector index quotes in this NSE snapshot.')));
 }
 async function refresh(){
  if(busy||!ctx.valid()||document.hidden||host.closest('[data-flow-panel][hidden]'))return;
  busy=true;
  try{
   const d=await D.api('sector-snapshot');
   if(!ctx.valid())return;
   if(!Array.isArray(d.rows)||!d.rows.length)throw Error('Sector index quotes unavailable.');
   if(!lastSnapshot||d.at>=lastSnapshot.at)lastSnapshot=d;
   paint(lastSnapshot);
  }catch{
   if(ctx.valid()){
    if(lastSnapshot)paint(lastSnapshot,true);
    else host.innerHTML=U.note('NSE sector snapshot unavailable. Retrying in 30 seconds.',true);
   }
  }
  finally{busy=false}
 }
 host.innerHTML=U.loading('Loading NSE sector quotes…');refresh();
 const timer=setInterval(refresh,30000);
 document.addEventListener('visibilitychange',refresh);
 ctx.cleanup(()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);});
 return refresh;
}

export async function sectorLeadership(host,valid){
 try{
  host.innerHTML=U.loading('Loading NSE sector closes…');
  const data=await D.api('sector-performance');
  if(!valid())return;
  host.innerHTML=U.card('Sector leadership','<div class="pad actions"><label>Timeframe <select data-flow-window>'+periods.map(p=>'<option>'+p+'</option>').join('')+'</select></label><span>NSE closing report · '+U.esc(data.date)+'</span></div><div data-sector-rank aria-live="polite"></div>');
  const select=host.querySelector('select');
  function paint(){
   const period=select.value,source=data.sources?.find(r=>r.window===period);
   const rows=data.rows.filter(r=>Number.isFinite(r.returns?.[period])).sort((a,b)=>b.returns[period]-a.returns[period]||a.name.localeCompare(b.name));
   const basis=period==='1D'?'Change from the previous trading close.':source?.date?'Closing returns from '+source.date+' through '+data.date+'.':'';
   host.querySelector('[data-sector-rank]').innerHTML=rows.length?
    U.note(basis+' '+rows.length+' of '+data.rows.length+' indices have a reported return.')+
    U.table(['Sector index',period+' return'],rows.map(r=>{
     const move=r.returns[period],tone=move>0?'positive':move<0?'negative':'';
     return [r.name,U.raw('<span class="'+tone+'">'+signed(move)+'</span>')];
    }))+(source?.url?'<div class="pad">'+U.link('NSE closing report · '+source.date,source.url).html+'</div>':''):
    U.empty('No verified '+period+' sector returns for the closing report dated '+data.date+'.');
  }
  select.onchange=paint;paint();
 }catch(error){if(valid())host.innerHTML=U.card('Sector leadership',U.error(error))}
}

export function participation(host,valid,cleanup){
 const symbols=['HDFCBANK','RELIANCE','ICICIBANK','TCS','INFY','ITC','LT','SBIN'];
 const day=t=>new Date(t+19800000).toISOString().slice(0,10);
 const clock=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false});
 let busy=false;
 async function refresh(){
  if(busy||!valid()||document.hidden||host.closest('[data-flow-panel][hidden]'))return;
  busy=true;
  if(!host.dataset.session)host.innerHTML=U.loading('Checking the latest reported quotes…');
  try{
   const {results}=await D.api('quotes?symbols='+symbols.join(','));
   if(!valid())return;
   const now=Date.now(),today=day(now),open=D.isNseMarketWindow(now),candidates=[];
   for(const symbol of symbols){
    const result=results?.[symbol],q=result?.data,t=Date.parse(q?.timestamp);
    if(!result?.ok||!q||q.stale||!Number.isFinite(t)||t>now||now-t>7*86400000||
       !Number.isFinite(q.price)||!(q.price>0)||!Number.isFinite(q.change))continue;
    const prev=q.price-q.change;
    if(!(prev>0))continue;
    const minute=Math.floor((t+19800000)/60000)%1440;
    if(minute<555||(open&&day(t)===today&&minute<930&&now-t>1200000))continue;
    candidates.push({symbol,price:q.price,prev,move:100*q.change/prev,t,source:q.source});
   }
   const date=candidates.map(x=>day(x.t)).sort().at(-1);
   if(!date||date<host.dataset.session)throw Error('No current report');
   const rows=candidates.filter(x=>day(x.t)===date);
   const render=(title,list)=>list.length?'<h3>'+title+'</h3>'+U.table(['Stock','Price','Previous close','Change','Quote time · IST','Source'],list.map(r=>[stock(r.symbol),value(r.price),value(r.prev),U.pctTone(r.move),clock.format(r.t),r.source])):'';
   rows.sort((a,b)=>b.move-a.move);
   host.dataset.session=date;
   host.innerHTML=U.card('Stock moves · '+date,U.note(rows.length+' of 8 quotes · '+(open&&date===today?'Trading session. Prices may be delayed.':'Last reported prices. Market time shown per stock.'))+
    render('Rising stocks',rows.filter(r=>r.move>0))+render('Falling stocks',rows.filter(r=>r.move<0).reverse())+render('Unchanged',rows.filter(r=>r.move===0)));
  }catch{if(valid()){
   if(!host.dataset.session)host.textContent='No recent timestamped quotes available.';
   else if(!host.querySelector('[data-retained]'))host.insertAdjacentHTML('afterbegin','<p data-retained>Refresh failed. Showing the last reported prices.</p>');
  }}
  finally{busy=false}
 }
 const timer=setInterval(refresh,60000);
 document.addEventListener('visibilitychange',refresh);
 cleanup(()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)});
 void refresh();
 return refresh;
}

export function brokerResearch(host,{valid,cleanup}){
 host.innerHTML='<div class="info-grid"><section class="card pad"><h2>Reported FII / DII activity</h2><button type="button" data-load-institutional>Load from Upstox</button><div data-institutional-result></div></section>'+
  '<section class="card pad"><h2>Nifty derivatives</h2><div class="actions"><button type="button" data-load-expiry>Load Nifty expiries</button><button type="button" data-load-future>Load front future</button></div><div data-future-result></div><div data-expiry-controls></div><div data-chain-result></div></section></div>'+
  '<div class="flow-layout section"><div data-futures-history></div><div data-volatility-history></div></div>';
 futuresHistory(host.querySelector('[data-futures-history]'),valid);
 const setCaptureExpiry=volatilityHistory(host.querySelector('[data-volatility-history]'),{valid,cleanup});
 const button=host.querySelector('[data-load-institutional]'),institutional=host.querySelector('[data-institutional-result]');
 const get=async(button,target,request,paint)=>{
  button.disabled=true;target.innerHTML=U.loading();
  try{const data=await D.api(request);if(valid())paint(data)}catch(error){if(valid())target.innerHTML=U.error(error)+(error.status===401?'<a href="#connections">Manage Upstox in Data</a>':'')}
  finally{button.disabled=false}
 };
 button.onclick=()=>get(button,institutional,'upstox/institutional',d=>{
  const newest=(data,k)=>[...(Array.isArray(data?.[k])?data[k]:[])].filter(row=>Number.isFinite(row.time_stamp)&&row.time_stamp>0&&row.time_stamp<=Date.now()+86400000).sort((a,b)=>b.time_stamp-a.time_stamp)[0];
  const rows=[['FII cash',newest(d.fii,'NSE_EQ|CASH')],['DII cash',newest(d.dii,'NSE_EQ|CASH')],['FII index futures',newest(d.fii,'NSE_FO|INDEX_FUTURES')]];
  const crore=n=>value(Number.isFinite(n)?n/1e7:null);
  institutional.innerHTML=U.table(['Segment','Report date','Buy ₹ cr','Sell ₹ cr','Net ₹ cr','Long contracts','Short contracts'],rows.map(([label,r])=>[label,r?indiaDate(r.time_stamp):'Unavailable',
   crore(r?.buy_amount),crore(r?.sell_amount),crore(Number.isFinite(r?.buy_amount)&&Number.isFinite(r?.sell_amount)?r.buy_amount-r.sell_amount:null),value(label.includes('futures')?r?.total_long_contracts:null,0),value(label.includes('futures')?r?.total_short_contracts:null,0)]))+
   U.note('Upstox market-wide reports. Index futures cover the reported segment, including instruments other than Nifty. Stock and sector investor identities are unavailable from these totals.');
 });
 const expiryButton=host.querySelector('[data-load-expiry]'),controls=host.querySelector('[data-expiry-controls]'),chain=host.querySelector('[data-chain-result]');
 const futureButton=host.querySelector('[data-load-future]'),future=host.querySelector('[data-future-result]');
 futureButton.onclick=()=>get(futureButton,future,'upstox/nifty-futures',d=>{
  const change=Number.isFinite(d.oi)&&Number.isFinite(d.previousOI)?d.oi-d.previousOI:null;
  const time=t=>t?U.time(new Date(t).toISOString()):'Unknown';
  future.innerHTML=U.table(['Front future','Expiry','Futures price','Nifty spot','Basis · points','OI','Δ OI'],[
   [d.symbol,d.expiry,value(d.future),value(d.spot),value(d.basis),value(d.oi,0),value(change,0)]
  ])+U.note('Upstox snapshot · Futures trade '+time(d.futureTime)+' · Spot update '+time(d.spotTime)+'. Basis is shown when the two timestamps are within 60 seconds.');
 });
 expiryButton.onclick=()=>get(expiryButton,controls,'upstox/nifty-expiries',d=>{
  if(!d.expiries?.length){controls.innerHTML=U.empty('Upstox returned no available Nifty expiries.');return}
  controls.innerHTML='<div class="actions"><label>Expiry<select>'+d.expiries.map(x=>'<option>'+U.esc(x)+'</option>').join('')+'</select></label><button type="button">Refresh snapshot</button></div>';
  const select=controls.querySelector('select'),refresh=controls.querySelector('button');
  setCaptureExpiry(select.value);
  refresh.onclick=()=>get(refresh,chain,'upstox/nifty-chain?'+new URLSearchParams({expiry:select.value}),data=>{
   if(!data.coverage.total){chain.innerHTML=U.empty('No strikes returned for this expiry.');return}
   const levels=items=>items.map(x=>value(x.strike,0)+' ('+value(x.oi,0)+')').join(' · ')||'Unavailable';
   chain.innerHTML=U.note('Upstox snapshot retrieved '+U.time(data.retrievedAt)+' · Nifty spot '+value(data.spot)+' · Expiry '+data.expiry)+
    U.table(['OI coverage','Put/call OI','ATM strike','ATM call + put premium'],[[data.coverage.matched+'/'+data.coverage.total,value(data.pcr),value(data.atmStrike,0),value(data.atmStraddle)]])+
    U.note('Largest call OI: '+levels(data.callOI)+' · Largest put OI: '+levels(data.putOI))+
    (data.rows.length?U.table(['Strike','Side','OI','Δ OI vs prior','Volume','IV','Delta','Gamma','Theta'],data.rows.flatMap(r=>[['Call',r.call],['Put',r.put]].map(([label,x])=>[value(r.strike,0),label,value(x.oi,0),value(x.changeOI,0),value(x.volume,0),value(x.iv),value(x.delta,3),value(x.gamma,6),value(x.theta,3)]))):'')+
    U.note('OI concentration and premium describe the selected expiry. The ATM premium is the observed sum of two option prices. It does not specify a direction or a probability.');
  });
  select.onchange=()=>{chain.innerHTML='';setCaptureExpiry(select.value)};
 });
}
