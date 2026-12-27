import * as D from '/data.js';
import * as U from '/ui.js';
import {snapshotLabel} from '/market-snapshot-label.js';

const pageSize=30;
const move=value=>U.pctTone(value);
const balance=row=>row.total?U.pctTone(100*(row.up-row.down)/row.total):'—';
const signed=(v,u='',d=2)=>Number.isFinite(v)?(v>0?'+':'')+U.num(v,d)+u:'—';

export async function marketBreadth(ctx){
 const root=ctx.root;
 const selectedIndex=ctx.params?.get('index');
 root.innerHTML=U.head('Market Breadth','Track intraday advances and declines, plus market-wide turnover and delivery after the close.',
  '<a class="button" href="#rotation">Sector rotation</a><a class="button" href="#money-flow">FII / DII &amp; Delivery</a><button type="button" data-breadth-refresh>Refresh data</button>','Market overview')+
  '<div class="workbench-subtabs" role="group" aria-label="Breadth view">'+
  '<button type="button" data-workbench-breadth="live" aria-pressed="true">Index breadth</button>'+
  '<button type="button" data-workbench-breadth="close" aria-pressed="false">Closing report</button></div>'+
  '<div class="breadth-workspace workbench-breadth"><section data-breadth-indices aria-label="Intraday NSE index breadth"></section>'+
  '<section data-breadth-close aria-label="NSE closing breadth" hidden></section></div>';
 const closing=root.querySelector('[data-breadth-close]'),indices=root.querySelector('[data-breadth-indices]');
 const viewButtons=[...root.querySelectorAll('[data-workbench-breadth]')];
 for(const button of viewButtons)button.onclick=()=>{
  const showClosing=button.dataset.workbenchBreadth==='close';
  if(indices.hidden===showClosing)return;
  closing.hidden=!showClosing;
  indices.hidden=showClosing;
  void refreshVisible();
  for(const choice of viewButtons)choice.setAttribute('aria-pressed',String(choice===button));
 };
 const refresh=root.querySelector('[data-breadth-refresh]');
 let close=null,live=null,wormStats=null,loadingClose=false,loadingLive=false,loadingWorm=false;
 let query='',direction='all',sort='change',minDeliv='0',page=0;

 function renderWormCard(stats){
  const w=stats?.worm;
  const pts=Array.isArray(w?.series)?w.series:[];
  if(pts.length<3)return '<div class="dx-worm-card"><p class="small muted">Building the Market Breadth Worm (needs ≥3 completed NSE sessions)…</p></div>';
  const W=640,H=132,padL=42,padR=14,padT=14,padB=22;
  const vals=pts.map(p=>p.cumAd);
  const lo=Math.min(0,...vals),hi=Math.max(0,...vals),span=Math.max(1,hi-lo);
  const xOf=i=>padL+(i/Math.max(1,pts.length-1))*(W-padL-padR);
  const yOf=v=>padT+(hi-v)/span*(H-padT-padB);
  const zeroY=yOf(0);
  const lineD=pts.map((p,i)=>`${i?'L':'M'}${xOf(i).toFixed(1)},${yOf(p.cumAd).toFixed(1)}`).join(' ');
  const areaD=`M${xOf(0).toFixed(1)},${zeroY.toFixed(1)} `+pts.map((p,i)=>`L${xOf(i).toFixed(1)},${yOf(p.cumAd).toFixed(1)}`).join(' ')+` L${xOf(pts.length-1).toFixed(1)},${zeroY.toFixed(1)} Z`;
  const rising=w.trend==='RISING',falling=w.trend==='FALLING';
  const stroke=rising?'var(--ab-bull, #22c55e)':falling?'var(--ab-bear, #ef4444)':'var(--ab-accent, #f59e0b)';
  const pillCls=rising?'good':falling?'bad':'warn';
  const plain=rising?'Broad buying momentum — more stocks joining the rally.':falling?'Broad selling drift — rallies losing participation.':'Sideways / selective tape — stock-picking dominates.';
  const oscTone=(w.latestOsc||0)>0?'positive':(w.latestOsc||0)<0?'negative':'';
  const firstDate=pts[0].date||'',lastDate=pts.at(-1).date||'';
  return `<div class="dx-worm-card">
   <div class="dx-worm-head">
    <div><h3>Market Breadth Worm <span class="pill ${pillCls}">${U.esc(w.trend)}</span></h3><p class="small muted">${U.esc(plain)}</p></div>
    <div class="dx-worm-kpis">
     <div><small>Net Cum A−D</small><strong class="${w.latestCumAd>0?'positive':w.latestCumAd<0?'negative':''}">${w.latestCumAd>0?'+':''}${U.num(w.latestCumAd,0)}</strong></div>
     <div><small>5D Slope</small><strong class="${w.slope5>0?'positive':w.slope5<0?'negative':''}">${w.slope5>0?'+':''}${U.num(w.slope5,0)}</strong></div>
     <div><small>Oscillator (5−10)</small><strong class="${oscTone}">${w.latestOsc>0?'+':''}${U.num(w.latestOsc,0)}</strong></div>
     <div><small>10D Up Ratio</small><strong>${Number.isFinite(stats.advRatio10dPct)?U.num(stats.advRatio10dPct,1)+'%':'—'}</strong></div>
    </div>
   </div>
   <svg class="dx-worm-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Market Breadth Worm cumulative Advance-Decline trend">
    <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W-padR}" y2="${zeroY.toFixed(1)}" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="4 3"/>
    <path d="${areaD}" fill="${stroke}" fill-opacity="0.14"/>
    <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${xOf(pts.length-1).toFixed(1)}" cy="${yOf(vals.at(-1)).toFixed(1)}" r="3.8" fill="${stroke}"/>
    <text x="${padL}" y="${H-5}" font-size="10" fill="currentColor" opacity="0.6">${U.esc(firstDate)}</text>
    <text x="${W-padR}" y="${H-5}" font-size="10" text-anchor="end" fill="currentColor" opacity="0.6">${U.esc(lastDate)}</text>
    <text x="${padL-6}" y="${padT+6}" font-size="10" text-anchor="end" fill="currentColor" opacity="0.6">${hi>0?'+':''}${Math.round(hi)}</text>
    <text x="${padL-6}" y="${H-padB}" font-size="10" text-anchor="end" fill="currentColor" opacity="0.6">${Math.round(lo)}</text>
   </svg>
   <div class="dx-worm-foot">${stats.zweigThrustActive?'<span class="pill good">Breadth Thrust (≥61.5%)</span> ':stats.washoutZone?'<span class="pill bad">Oversold Washout (≤35%)</span> ':''}<span class="small muted">Cumulative (Advances − Declines) across ${pts.length} comparable NSE closes · Oscillator = EMA5 − EMA10 of daily Net A−D · Summation ${w.latestSummation>0?'+':''}${U.num(w.latestSummation,0)}.</span></div>
  </div>`;
 }

 async function loadWorm(){
  if(loadingWorm||wormStats||!ctx.valid())return;
  loadingWorm=true;
  try{
   const s=await D.api('market-breadth?view=statistics');
   if(!ctx.valid())return;
   wormStats=s;
   const slotLive=indices.querySelector('[data-worm-slot]');
   if(slotLive)slotLive.innerHTML=renderWormCard(wormStats);
   const slotClose=closing.querySelector('[data-worm-slot]');
   if(slotClose)slotClose.innerHTML=renderWormCard(wormStats);
  }catch{
   const slotLive=indices.querySelector('[data-worm-slot]');
   if(slotLive)slotLive.innerHTML='';
  }finally{loadingWorm=false;}
 }

 function paintRows(){
  const delFloor=Number(minDeliv)||0;
  const rows=close.rows.filter(row=>
   row.symbol.includes(query)&&
   (direction==='all'||(direction==='up'&&row.change>0)||(direction==='down'&&row.change<0)||(direction==='flat'&&row.change===0))&&
   (delFloor<=0||(Number.isFinite(row.delivery)&&row.delivery>=delFloor))
  );
  rows.sort((a,b)=>{
   if(sort==='symbol')return a.symbol.localeCompare(b.symbol);
   if(sort==='laggards')return a.change-b.change||a.symbol.localeCompare(b.symbol);
   return (b[sort]??-Infinity)-(a[sort]??-Infinity)||a.symbol.localeCompare(b.symbol);
  });
  const start=page*pageSize,end=Math.min(start+pageSize,rows.length);
  closing.querySelector('[data-breadth-rows]').innerHTML=rows.length?U.table(['Symbol','Close','Change','Delivery %','Volume','Turnover (₹ cr)'],
   rows.slice(start,end).map(row=>[U.symLink(row.symbol),U.money(row.close),move(row.change),Number.isFinite(row.delivery)?U.num(row.delivery,1)+'%':'—',U.num(row.volume,0),Number.isFinite(row.turnover)?U.num(row.turnover/100,2):'—'])):
   U.empty('No securities match these filters.');
  closing.querySelector('[data-breadth-count]').textContent=rows.length?`${U.num(start+1,0)}–${U.num(end,0)} of ${U.num(rows.length,0)}`:'0 matching securities';
  closing.querySelector('[data-breadth-prev]').disabled=page===0;
  closing.querySelector('[data-breadth-next]').disabled=end>=rows.length;
 }

function breadthVerdict(up,down,flat=0){
 const tot=(Number(up)||0)+(Number(down)||0)+(Number(flat)||0);
 if(!tot)return {label:'UNAVAILABLE',cls:'',pct:null,ad:null,msg:'No constituent counts reported.'};
 const pct=100*(Number(up)||0)/tot;
 const ad=(Number(down)||0)>0?(Number(up)||0)/(Number(down)||0):null;
 if(pct<32)return {label:'WEAK BREADTH',cls:'bad',pct,ad,msg:'Broad selling pressure — defensive stance on new swing longs.'};
 if(pct<45)return {label:'BELOW AVERAGE',cls:'warn',pct,ad,msg:'Selective market — declining stocks outnumber gainers.'};
 if(pct<55)return {label:'AVERAGE / MIXED',cls:'',pct,ad,msg:'Balanced / choppy tape — stock selection dominates.'};
 if(pct<68)return {label:'GOOD BREADTH',cls:'good',pct,ad,msg:'Healthy participation — majority of stocks advancing.'};
 return {label:'STRONG BREADTH',cls:'good',pct,ad,msg:'Broad risk-on thrust across the market.'};
}
function verdictBannerHtml(up,down,flat){
 const v=breadthVerdict(up,down,flat);
 const adTxt=Number.isFinite(v.ad)?v.ad.toFixed(2)+'×':'—';
 return '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;margin:10px 0;border-radius:8px;background:var(--ab-bg-elevated,var(--ab-bg-floor));border:1px solid var(--ab-hairline,var(--t-rule))"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="pill '+v.cls+'" style="font-weight:700">'+U.esc(v.label)+'</span>'+(Number.isFinite(v.pct)?'<strong>'+U.num(v.pct,1)+'% advancing</strong>':'')+'<span class="small muted">A/D '+adTxt+'</span></div><span class="small muted">'+U.esc(v.msg)+'</span></div>';
}
 function paintClose(){
  const a=close.analytics||{};
  const stats=[['Advancing',close.up,'positive'],['Declining',close.down,'negative'],['Unchanged',close.flat,''],['Covered',close.total,'']];
  const advTone=(a.advTurnoverSharePct??50)>=55?'positive':(a.advTurnoverSharePct??50)<45?'negative':'';
  const eqTone=(a.equalWeightMovePct??0)>0?'positive':(a.equalWeightMovePct??0)<0?'negative':'';
  closing.innerHTML=U.card('All NSE EQ-series securities',
   verdictBannerHtml(close.up,close.down,close.flat)+
   '<div class="close-breadth-plot"><div class="folio-balance" role="img" aria-label="'+U.esc(close.up+' advancing, '+close.down+' declining, '+close.flat+' unchanged')+'">'+[close.up,close.down,close.flat].map(n=>'<i style="flex:'+Math.max(0,Number(n)||0)+'"></i>').join('')+'</div></div>'+
   `<div class="breadth-stats">${stats.map(([label,n,style])=>`<div><span>${label}</span><strong class="${style}">${U.num(n,0)}</strong></div>`).join('')}</div>`+
   '<div class="oracle-kpi-grid" style="margin-top:10px">'+
   `<div class="kpi"><small>A/D Balance &amp; EW Move</small><strong class="${eqTone}">${balance(close).html} · EW ${signed(a.equalWeightMovePct,'%')}</strong><span>Median stock ${signed(a.medianMovePct,'%')}</span></div>`+
   `<div class="kpi"><small>Rupee-Flow Breadth</small><strong class="${advTone}">${Number.isFinite(a.advTurnoverSharePct)?U.num(a.advTurnoverSharePct,1)+'% in gainers':'—'}</strong><span>Cash turnover ₹${Number.isFinite(a.totalTurnoverCr)?U.num(a.totalTurnoverCr,0):'—'} Cr</span></div>`+
   `<div class="kpi"><small>Delivery-Backed Advances</small><strong class="${(a.deliveryConvictionPct??0)>=50?'positive':''}">${Number.isFinite(a.deliveryConvictionPct)?U.num(a.deliveryConvictionPct,1)+'%':'—'}</strong><span>Advancers ≥₹1 Cr w/ Del ≥45% (${a.advLiquidCount||0} liq)</span></div>`+
   `<div class="kpi"><small>Tail Dispersion &amp; Crowding</small><strong><span class="positive">+5%: ${U.num(a.extremeUp5Pct||0,0)}</span> · <span class="negative">−5%: ${U.num(a.extremeDown5Pct||0,0)}</span></strong><span>Top-10 share ${Number.isFinite(a.top10TurnoverSharePct)?U.num(a.top10TurnoverSharePct,1)+'%':'—'} · Med Del ${Number.isFinite(a.medianDeliveryPct)?U.num(a.medianDeliveryPct,1)+'%':'—'}</span></div>`+
   '</div>'+
   '<div data-worm-slot>'+(wormStats?renderWormCard(wormStats):U.loading('Loading Market Breadth Worm…'))+'</div>'+
   '<div data-breadth-regime-bar class="section"></div>'+
   '<details data-breadth-statistics><summary>Historical breadth regime &amp; Zweig thrust statistics</summary><p role="status">Click to verify historical breadth percentile…</p></details>'+
   (close.date<close.expected?U.note(`The closing report for ${close.expected} is unavailable. Showing the last available report.`,true):'')+
   `<p class="small muted">Unique NSE EQ-series symbols with valid prior &amp; current close: ${U.num(close.total,0)} of ${U.num(close.universe,0)} reported. ${U.link('NSE closing report',close.url).html}</p>`+
   `<div class="breadth-filters"><label>Find symbol <input type="search" data-breadth-query placeholder="e.g. INFY"></label>
   <label>Direction <select data-breadth-direction><option value="all">All securities</option><option value="up">Advancing</option><option value="down">Declining</option><option value="flat">Unchanged</option></select></label>
   <label>Delivery filter <select data-breadth-deliv><option value="0">Any delivery %</option><option value="45">Delivery ≥ 45%</option><option value="60">Delivery ≥ 60%</option></select></label>
   <label>Sort by <select data-breadth-sort><option value="change">Top gainers</option><option value="laggards">Top decliners</option><option value="delivery">Delivery %</option><option value="turnover">Turnover</option><option value="volume">Volume</option><option value="symbol">Symbol</option></select></label></div>
   <div data-breadth-rows></div><div class="breadth-pager"><button type="button" data-breadth-prev>Previous</button><span role="status" data-breadth-count></span><button type="button" data-breadth-next>Next</button></div>`,
   'End of day · '+close.date+' · '+U.num(close.total,0)+' of '+U.num(close.universe,0)+' symbols');

  for(const [name,current,update] of [['query',query,v=>{query=v.trim().toUpperCase();}],['direction',direction,v=>{direction=v;}],['deliv',minDeliv,v=>{minDeliv=v;}],['sort',sort,v=>{sort=v;}]]){
   const input=closing.querySelector('[data-breadth-'+name+']');
   input.value=current;
   input.addEventListener(name==='query'?'input':'change',()=>{update(input.value);page=0;paintRows();});
  }
  closing.querySelector('[data-breadth-prev]').onclick=()=>{page--;paintRows();};
  closing.querySelector('[data-breadth-next]').onclick=()=>{page++;paintRows();};
  paintRows();

  const regimeBar=closing.querySelector('[data-breadth-regime-bar]');
  const details=closing.querySelector('[data-breadth-statistics]');
  const loadStats=async()=>{
   const status=details.querySelector('[role=status]');
   status.textContent='Comparing recent NSE sessions…';
   try{
    const stats=await D.api('market-breadth?view=statistics');
    if(!ctx.valid()||!details.isConnected)return;
    if(stats.date!==close.date){status.textContent='Report dates differ. Refresh data and try again.';return;}
    details.dataset.loaded='true';
    const r5=Number.isFinite(stats.advRatio5dPct)?U.num(stats.advRatio5dPct,1)+'%':'—';
    const r10=Number.isFinite(stats.advRatio10dPct)?U.num(stats.advRatio10dPct,1)+'%':'—';
    const pctStr=Number.isFinite(stats.percentile)?U.num(stats.percentile,1)+'th percentile':'Insufficient comparable history';
    const thrustBadge=stats.zweigThrustActive?' <span class="pill green">Zweig Thrust Zone (≥61.5%)</span>':stats.washoutZone?' <span class="pill red">Oversold Washout (≤35%)</span>':'';
    regimeBar.innerHTML=U.note('Regime: '+stats.regimeLabel+' · 5D Up Ratio '+r5+' · 10D Up Ratio '+r10+' · Hist Percentile: '+pctStr)+thrustBadge;
    status.textContent=pctStr+' · '+stats.sample+' comparable sessions (out of '+stats.lookback+' prior sessions). 5-Day Avg Advance Ratio: '+r5+', 10-Day Avg Advance Ratio: '+r10+'.';
   }catch{
    if(ctx.valid()&&details.isConnected)status.textContent='Historical breadth is temporarily unavailable.';
   }
  };
  details.ontoggle=()=>{if(details.open&&!details.dataset.loaded)loadStats();};
 }

 function paintIndices(){
  const tableOpen=indices.querySelector('.breadth-index-table')?.open;
  const names=['NIFTY 500','NIFTY TOTAL MARKET','NIFTY 50','NIFTY NEXT 50','NIFTY 100','NIFTY 200'];
  if(selectedIndex&&!names.includes(selectedIndex))names.unshift(selectedIndex);
  const ordered=[...names.flatMap(name=>live.rows.filter(row=>row.name===name)),...live.rows.filter(row=>!names.includes(row.name)).sort((a,b)=>a.name.localeCompare(b.name))];
  const broad=ordered.find(row=>row.name==='NIFTY 500')||ordered[0];
  indices.innerHTML=U.card('Intraday NSE index breadth',U.note(snapshotLabel(live.at)+' · '+U.num(live.rows.length,0)+' indices reporting')+
   (broad?'<div class="folio-participation"><h3>'+U.esc(broad.name)+'</h3>'+verdictBannerHtml(broad.up,broad.down,broad.flat)+'<div class="folio-balance" aria-hidden="true">'+[broad.up,broad.down,broad.flat].map(n=>'<i style="flex:'+Math.max(0,Number(n)||0)+'"></i>').join('')+'</div><div class="breadth-stats pad">'+[['Advancing',broad.up,'positive'],['Declining',broad.down,'negative'],['Unchanged',broad.flat,'']].map(([label,count,tone])=>'<div><span>'+label+'</span><strong class="'+tone+'">'+U.num(count,0)+'</strong></div>').join('')+'</div><p class="pad muted">'+U.esc(broad.name)+' · '+U.num(broad.total,0)+' constituents reported</p></div>':'')+
   '<figure class="breadth-comparison"><figcaption>Participation across broad indices</figcaption><div class="breadth-key"><span>Advancing</span><span>Declining</span><span>Unchanged</span></div>'+ordered.filter(r=>names.includes(r.name)&&r.total>0).slice(0,6).map(r=>'<div class="breadth-strip"><span>'+U.esc(r.name)+'</span><div class="folio-balance" role="img" aria-label="'+U.esc(r.up+' advancing, '+r.down+' declining, '+r.flat+' unchanged')+'">'+[r.up,r.down,r.flat].map(n=>'<i style="flex:'+Math.max(0,Number(n)||0)+'"></i>').join('')+'</div><b>'+U.num(100*r.up/r.total,0)+'% up</b></div>').join('')+'</figure><div data-worm-slot>'+(wormStats?renderWormCard(wormStats):U.loading('Loading Market Breadth Worm…'))+'</div><details class="breadth-index-table"><summary>All index counts ('+ordered.length+')</summary>'+
   U.table(['Index','Up','Down','Flat','Total','Balance'],ordered.map(row=>[row.name,U.raw('<span class="positive">'+U.num(row.up,0)+'</span>'),U.raw('<span class="negative">'+U.num(row.down,0)+'</span>'),U.num(row.flat,0),U.num(row.total,0),balance(row)]))+
   '</details><p>Index counts can overlap and are reported separately from the market-wide close.</p>');
  if(tableOpen)indices.querySelector('.breadth-index-table').open=true;
 }

 async function loadClose(){
  if(loadingClose||!ctx.valid())return;
  loadingClose=true;
  if(!close)closing.innerHTML=U.loading('Loading the NSE closing report…');
  try{
   const result=await D.api('market-breadth?view=universe');
   if(!ctx.valid())return;
   if(!Array.isArray(result.rows)||!result.rows.length)throw Error('NSE did not return a usable closing report.');
   if(result.date!==close?.date||result.expected!==close?.expected){close=result;page=0;paintClose();}
   closing.querySelector('[data-breadth-error]')?.remove();
  }catch(err){
   if(ctx.valid()&&!D.cancelled(err)){
    if(close){
     closing.querySelector('[data-breadth-error]')?.remove();
     closing.insertAdjacentHTML('afterbegin','<div data-breadth-error>'+U.note('Refresh failed. Showing the previously loaded closing report.',true)+'</div>');
    }else closing.innerHTML=U.card('All NSE EQ-series securities',U.error(err));
   }
  }finally{loadingClose=false;}
 }

 async function loadIndices(){
  if(loadingLive||!ctx.valid())return;
  loadingLive=true;
  if(!live)indices.innerHTML=U.loading('Loading NSE breadth snapshots…');
  try{
   const result=await D.api('market-breadth?view=indices');
   if(!ctx.valid())return;
   if(!result.rows?.length)throw Error('NSE did not publish index breadth counts in this snapshot.');
   live=result;
   paintIndices();
  }catch(err){
   if(ctx.valid()&&!D.cancelled(err)){
    if(live){paintIndices();indices.firstElementChild.insertAdjacentHTML('afterbegin',U.note('Refresh failed. Showing the previously loaded index snapshot.',true));}
    else indices.innerHTML=U.card('NSE index breadth',U.error(err));
   }
  }finally{loadingLive=false;}
 }

 const refreshVisible=()=>{
  if(!ctx.valid()||document.hidden)return;
  if(!wormStats)void loadWorm();
  return closing.hidden?loadIndices():loadClose();
 };
 refresh.onclick=async()=>{
  refresh.disabled=true;
  try{await refreshVisible();}finally{refresh.disabled=false;}
 };
 const closingTimer=setInterval(()=>{if(!closing.hidden)void refreshVisible();},120000);
 const indexTimer=setInterval(()=>{if(!indices.hidden)void refreshVisible();},30000);
 document.addEventListener('visibilitychange',refreshVisible);
 ctx.cleanup(()=>{clearInterval(closingTimer);clearInterval(indexTimer);document.removeEventListener('visibilitychange',refreshVisible);});
 await refreshVisible();
}
