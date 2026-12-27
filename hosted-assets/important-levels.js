import {api,isNseMarketWindow} from '/data.js';
import {esc,num,time,toast} from '/ui.js';
import {isOwnerAccount} from '/google-account.js';
import {technicalPriceZones,derivativePriceZones,precisionBattleLevels} from '/chart-math.js';
export {technicalPriceZones,derivativePriceZones,precisionBattleLevels};

const finite=Number.isFinite;
const BATTLE_KEY='samatva:battle-lines';
const IST_OFFSET_MS=19800000;

const normalSymbol=symbol=>String(symbol||'').trim().toUpperCase().replace(/^(NSE|BSE):/,'');
const validUnderlying=symbol=>/^[A-Z0-9&.-]{1,32}$/.test(normalSymbol(symbol));

export function createImportantLevelsPanel(host,symbol,bars,{liveOnly=false,toolbarMount=null,onUpdate=()=>{}}={}){
 const underlying=normalSymbol(symbol);
 let battleEnabled=false;
 try{battleEnabled=localStorage.getItem(BATTLE_KEY)==='1';}catch{}
 let useFuturesBasis=false;

 // Compact live Battle Map Strip (CE levels & PE levels + Copy + Toggle)
 const battleStrip=document.createElement('div');
 battleStrip.className='battle-map-strip';
 const stripHost=toolbarMount||host;
 let ownerAllowed=isOwnerAccount();
 battleStrip.hidden=!ownerAllowed;
 stripHost.append(battleStrip);

 const panel=document.createElement('details');
 panel.className='chart-reference-list chart-important-levels inspector-card';
 panel.open=true;
 panel.hidden=!ownerAllowed;
 panel.innerHTML='<summary>Battle Levels &amp; Intraday Ladder</summary>'+
  '<div class="important-level-content">'+
   '<section data-technical-ranges></section>'+
   '<details class="rl-adv-details"><summary>Option OI &amp; Upstox Chain</summary>'+
    '<div class="actions" style="margin:6px 0">'+
     '<button type="button" data-load-options>Load Upstox OI</button>'+
     '<label data-expiry-label hidden>Expiry<select data-expiry disabled></select></label>'+
     '<button type="button" data-refresh-options hidden>Refresh</button></div>'+
    '<p class="small muted" data-derivative-status role="status">Loading public NSE option-chain confluence…</p>'+
    '<section data-option-ranges></section></details>'+
   '<p class="small muted" style="margin:6px 0 0;font-size:10.5px">BM touch % = driftless random-walk benchmark, not a win rate. Research only.</p></div>';
 host.append(panel);

 const techOutput=panel.querySelector('[data-technical-ranges]');
 const optionOutput=panel.querySelector('[data-option-ranges]');
 const status=panel.querySelector('[data-derivative-status]');
 const loadButton=panel.querySelector('[data-load-options]');
 const refreshButton=panel.querySelector('[data-refresh-options]');
 const expiryLabel=panel.querySelector('[data-expiry-label]');
 const expirySelect=panel.querySelector('[data-expiry]');

 let technical=[],technicalIndex=-1,battleIndex=-1,chain=null,nseDeriv=null,optionZones=[],expiries=[],selectedExpiry='';
 let lastBattle={spotPrice:null,ce:[],pe:[],all:[]};
 let loading=false,disposed=false,job=0;

 const cardMarkup=(zone,description)=>{
  const heading=zone.side==='support'?(zone.tag?zone.tag+' · Put Zone':'Support area'):(zone.tag?zone.tag+' · Call Zone':'Resistance area');
  const range=zone.low!=null&&zone.high!=null?num(zone.low,1)+'–'+num(zone.high,1):num(zone.price,1);
  const sources=(zone.references||[]).join(' · ')+(zone.touches?' · '+zone.touches+' touches':'');
  return '<article class="important-level-card '+zone.side+'"><div><strong>'+esc(heading)+'</strong><b>'+range+'</b></div>'+
   '<span>'+esc(description||sources)+'</span><small>'+num(zone.distancePct)+'% from '+esc(zone.reference||'chart close')+' · '+esc(sources)+'</small></article>';
 };

 let lastStripMarkup='';
 function renderStrip(){
  const ceHtml=lastBattle.ce.length
   ?lastBattle.ce.map(l=>'<span class="battle-pill battle-pill-ce" title="'+esc(l.references.join(' + '))+' ('+l.touches+' touches)">'+esc(l.tag)+': <b>'+num(l.price,1)+'</b></span>').join('')
   :'<span class="small muted">Building upside zones…</span>';
  const peHtml=lastBattle.pe.length
   ?lastBattle.pe.map(l=>'<span class="battle-pill battle-pill-pe" title="'+esc(l.references.join(' + '))+' ('+l.touches+' touches)">'+esc(l.tag)+': <b>'+num(l.price,1)+'</b></span>').join('')
   :'<span class="small muted">Building downside zones…</span>';
  const metaParts=[];
  const ex=lastBattle.executionState;
  if(finite(lastBattle.dailySigma))metaParts.push('1σ ±'+num(lastBattle.dailySigma,lastBattle.anchor>=1000?0:1)+' ('+(lastBattle.sigmaSource||'σ')+')');
  if(ex?.orbHigh!=null&&ex?.orbLow!=null)metaParts.push('ORB '+num(ex.orbLow,1)+'–'+num(ex.orbHigh,1));
  if(finite(lastBattle.anchor))metaParts.push((lastBattle.ce?.[0]?.reference==='Day Open'?'Open/SL ':'SL ~')+num(lastBattle.anchor,1));
  if(nseDeriv?.available){
   if(finite(nseDeriv.pcr))metaParts.push('PCR '+num(nseDeriv.pcr,2));
   if(finite(nseDeriv.maxPain))metaParts.push('Max Pain '+num(nseDeriv.maxPain,0));
   if(finite(nseDeriv.futuresPrice))metaParts.push('FUT '+num(nseDeriv.futuresPrice,1)+' ('+(nseDeriv.futuresBasis>=0?'+':'')+num(nseDeriv.futuresBasis,1)+')');
  }
  const statusBadge=ex?.label
   ?'<span class="pill '+esc(ex.tone==='neutral'?'':ex.tone)+'" title="'+esc(ex.plan||'')+'" style="font-size:10.5px;padding:2px 7px;white-space:nowrap">'+esc(ex.label)+'</span>'
   :'';
  const futBtn=nseDeriv?.available&&finite(nseDeriv.futuresBasis)
   ?'<button type="button" class="battle-mini-btn" data-toggle-basis title="Shift ladder onto futures price frame">'+(useFuturesBasis?'Fut Offset On':'Spot Base')+'</button>'
   :'';
  const nextStripMarkup=
   '<div class="battle-strip-top">'+
    '<button type="button" class="battle-toggle-btn'+(battleEnabled?' active':'')+'" data-toggle-battle>'+
     (battleEnabled?'Chart levels: ON':'Chart levels: OFF')+'</button>'+
    statusBadge+
    '<span class="battle-meta-pill">'+esc(metaParts.join(' · '))+'</span>'+
    '<div class="battle-strip-actions">'+futBtn+
     '<button type="button" class="battle-mini-btn" data-copy-battle>Copy Levels</button>'+
    '</div>'+
   '</div>'+
   '<div class="battle-lanes">'+
    '<div class="battle-lane"><span class="battle-lane-label ce">CE buyers</span>'+ceHtml+'</div>'+
    '<div class="battle-lane"><span class="battle-lane-label pe">PE buyers</span>'+peHtml+'</div>'+
   '</div>';
  if(nextStripMarkup===lastStripMarkup)return;
  lastStripMarkup=nextStripMarkup;
  battleStrip.innerHTML=nextStripMarkup;

  battleStrip.querySelector('[data-toggle-battle]')?.addEventListener('click',()=>{
   battleEnabled=!battleEnabled;if(battleEnabled&&!nseDeriv)void loadFreeNseDerivatives();
   try{localStorage.setItem(BATTLE_KEY,battleEnabled?'1':'0');}catch{}
   renderStrip();
   onUpdate();
  });
  battleStrip.querySelector('[data-toggle-basis]')?.addEventListener('click',()=>{
   useFuturesBasis=!useFuturesBasis;
   battleIndex=-1;
   computeBattle(technicalIndex>=0?technicalIndex:bars.length-1);
   renderStrip();
   onUpdate();
  });
  battleStrip.querySelector('[data-copy-battle]')?.addEventListener('click',async()=>{
   const fmt=list=>list.map(x=>Math.round(x.price)).join('-');
   const text=[
    underlying+(useFuturesBasis&&finite(nseDeriv?.futuresPrice)?' futures (~'+Math.round(nseDeriv.futuresPrice)+')':''),
    ...(lastBattle.executionState?.label?[lastBattle.executionState.label]:[]),
    '',
    'CE buyers',
    fmt(lastBattle.ce)||'N/A',
    '',
    'PE buyers',
    fmt(lastBattle.pe)||'N/A',
    ...(finite(lastBattle.anchor)?['','SL ~ Anchor '+Math.round(lastBattle.anchor)+(lastBattle.executionState?.orbHigh!=null?' · ORB '+Math.round(lastBattle.executionState.orbLow)+'–'+Math.round(lastBattle.executionState.orbHigh):'')]:[]),
   ].join('\n');
   try{
    await navigator.clipboard.writeText(text);
    toast('Copied CE / PE battle levels');
   }catch{
    toast('Levels: CE '+fmt(lastBattle.ce)+' | PE '+fmt(lastBattle.pe));
   }
  });
 }

 function computeBattle(index){
  const idx=Math.max(0,Math.min(bars.length-1,index));
  const activeDeriv=chain||nseDeriv;
  if(idx===battleIndex&&lastBattle.all.length)return lastBattle;
  battleIndex=idx;
  lastBattle=precisionBattleLevels(bars,idx,activeDeriv,{useFuturesBasis});
  renderStrip();
  return lastBattle;
 }

 let lastTechMarkup='';
 function renderTechnical(index){
  computeBattle(index);
  if(index===technicalIndex)return technical;
  technicalIndex=index;
  technical=technicalPriceZones(bars,index);
  const data=bars[index];
  const ex=lastBattle.executionState;
  const spot=lastBattle.spotPrice??data?.c;
  const anchor=lastBattle.anchor;
  const ce=[...(lastBattle.ce||[])].reverse(); // CE3 -> CE2 -> CE1
  const pe=lastBattle.pe||[]; // PE1 -> PE2 -> PE3
  let html='';
  if(lastBattle.all.length){
   const maxDist=Math.max(0.05,...lastBattle.all.map(z=>Math.abs(z.distancePct||0)));
   const row=(z,cls)=>{
    const wPct=Math.max(10,Math.min(100,(Math.abs(z.distancePct||0)/maxDist)*100));
    const dStr=(z.distancePct>0?'+':'')+num(z.distancePct,2)+'%';
    const bm=finite(z.bmTouchPct)?' · BM '+num(z.bmTouchPct,0)+'%':'';
    const hit=finite(spot)&&(cls==='ce'?spot>=z.price:spot<=z.price);
    const confluences=(z.references||[]).slice(1).join(' · ');
    return '<div class="rl-row '+cls+(hit?' hit':'')+'" title="'+esc((z.references||[]).join(' + '))+'">'+
     '<span class="rl-tag">'+esc(z.tag)+'</span>'+
     '<div class="rl-bar-wrap"><span class="rl-bar" style="width:'+wPct.toFixed(0)+'%"></span>'+(confluences?'<small class="rl-conf">'+esc(confluences)+'</small>':'')+'</div>'+
     '<div class="rl-px"><strong>'+num(z.price,1)+'</strong><small>'+dStr+bm+'</small></div></div>';
   };
   const badge=ex?.label?'<span class="pill '+esc(ex.tone==='neutral'?'':ex.tone)+'">'+esc(ex.label)+'</span>':'';
   const lm=[];
   if(finite(anchor))lm.push(['Open/SL',num(anchor,1)]);
   if(finite(lastBattle.dailySigma))lm.push(['1σ Move','±'+num(lastBattle.dailySigma,anchor>=1000?0:1)]);
   if(ex?.orbLow!=null&&ex?.orbHigh!=null)lm.push(['30m ORB',num(ex.orbLow,0)+'–'+num(ex.orbHigh,0)]);
   if(nseDeriv?.available&&finite(nseDeriv.pcr))lm.push(['PCR',num(nseDeriv.pcr,2)]);
   if(nseDeriv?.available&&finite(nseDeriv.maxPain))lm.push(['Max Pain',num(nseDeriv.maxPain,0)]);
   if(finite(data?.sessionVWAP))lm.push(['VWAP',num(data.sessionVWAP,1)]);

   html='<div class="rl-head">'+badge+'<span class="small muted">'+esc(lastBattle.sigmaSource||'')+'</span></div>'+
    '<div class="rl-ladder">'+
     ce.map(z=>row(z,'ce')).join('')+
     '<div class="rl-sep"><span>Spot <b>'+num(spot,1)+'</b></span><span>Anchor <b>'+num(anchor,1)+'</b></span></div>'+
     pe.map(z=>row(z,'pe')).join('')+
    '</div>'+
    (lm.length?'<div class="rl-landmarks">'+lm.map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>':'');
  }else if(technical.length){
   html='<div class="important-level-grid">'+technical.map(zone=>cardMarkup(zone,zone.references.join(' · '))).join('')+'</div>';
  }else{
   html='<p class="small muted">More completed candles are needed to build price ranges.</p>';
  }
  if(html!==lastTechMarkup){lastTechMarkup=html;techOutput.innerHTML=html;}
  return technical;
 }

 const url=(action,query)=>'upstox/'+action+'?'+new URLSearchParams(query);
 function renderOptions(){
  if(!chain)return;
  optionZones=derivativePriceZones(chain);
  const details=optionZones.map(zone=>{
   const amount=num(zone.oi,0)+' OI'+(finite(zone.changeOI)?' · Δ '+(zone.changeOI>0?'+':'')+num(zone.changeOI,0):'')+(finite(zone.optionPrice)?' · LTP '+num(zone.optionPrice,2):'');
   return cardMarkup(zone,zone.label+' · '+zone.kind+' · '+amount+(finite(zone.premiumChangePct)?' · premium '+(zone.premiumChangePct>0?'+':'')+num(zone.premiumChangePct)+'% since close':''));
  }).join('');
  optionOutput.innerHTML=details?'<div class="important-level-grid">'+details+'</div>':
   '<p class="small muted">No call or put OI is available near spot for this expiry.</p>';
  status.textContent='Upstox option-chain · '+chain.expiry+' · Spot '+num(chain.spot,2)+
   ' · '+chain.coverage.matched+'/'+chain.coverage.total+' paired strikes · '+time(chain.retrievedAt)+
   '. OI alone cannot identify who bought or wrote the contracts.';
  battleIndex=-1;
  computeBattle(technicalIndex>=0?technicalIndex:bars.length-1);
  onUpdate();
 }

 async function loadFreeNseDerivatives(){
  if(disposed||liveOnly||!ownerAllowed||!validUnderlying(underlying))return;
  try{
   const data=await api('derivatives-levels?symbol='+encodeURIComponent(underlying));
   if(disposed)return;
   nseDeriv=data;
   if(data?.available){
    optionZones=derivativePriceZones(data);
    status.textContent='NSE Public OI ('+(data.expiry||'active')+') · Spot '+num(data.spot,2)+
     (finite(data.pcr)?' · PCR '+num(data.pcr,2):'')+
     (finite(data.maxPain)?' · Max Pain '+num(data.maxPain,0):'')+
     (finite(data.straddlePts)?' · Straddle ±'+num(data.straddlePts,1):'')+
     '. OI alone cannot identify buyers vs writers.';
    battleIndex=-1;
    computeBattle(technicalIndex>=0?technicalIndex:bars.length-1);
    onUpdate();
   }else{
    status.textContent=data?.reason||'Using structural CPR, Camarilla, VWAP, POC & swing confluence.';
    renderStrip();
   }
  }catch{
   if(!disposed){
    status.textContent='Public NSE option feed unavailable right now; using structural CPR, Camarilla, VWAP & POC confluence.';
    renderStrip();
   }
  }
 }

 async function getChain(expiry,requestId){
  const next=await api(url('stock-chain',{symbol:underlying,expiry}));
  if(disposed||requestId!==job)return;
  if(next.expiry!==expiry||!finite(next.spot)||!finite(next.coverage?.matched)||!finite(next.coverage?.total)||!Array.isArray(next.rows)||!finite(next.retrievedAt?Date.parse(next.retrievedAt):NaN)){
   throw Error('Upstox returned option data without a matching expiry, spot and snapshot time.');
  }
  chain=next;selectedExpiry=expiry;renderOptions();
 }

 async function loadOptions(expiry=selectedExpiry){
  if(disposed||loading||!validUnderlying(underlying))return;
  if(liveOnly){status.textContent='Load Upstox option levels from a current-session chart so historical and live data are not mixed.';return;}
  loading=true;
  const requestId=++job;
  loadButton.disabled=true;refreshButton.disabled=true;
  status.textContent='Loading current option expiries and open interest…';
  try{
   if(!expiries.length||!expiries.includes(expiry)||expiry<new Date(Date.now()+IST_OFFSET_MS).toISOString().slice(0,10)){
    const response=await api(url('stock-expiries',{symbol:underlying}));
    if(disposed||requestId!==job)return;
    expiries=Array.isArray(response.expiries)?response.expiries.filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date)):[];
    if(!expiries.length)throw Error('Upstox did not return an active option expiry.');
    expiry=expiries.includes(expiry)?expiry:expiries[0];
    expirySelect.innerHTML=expiries.map(date=>'<option value="'+esc(date)+'">'+esc(date)+'</option>').join('');
    expirySelect.value=expiry;expiryLabel.hidden=false;expirySelect.disabled=false;
   }
   await getChain(expiry,requestId);
   refreshButton.hidden=false;
  }catch(error){
   if(disposed||requestId!==job)return;
   const unavailable=error.status===401||error.status===503;
   status.textContent=unavailable?'Connect Upstox under Data for Upstox OI, or rely on automatic public NSE OI & structural battle levels above.':error.message||'Option chain could not be loaded.';
   optionOutput.innerHTML=unavailable?'<p><a href="#connections">Connect Upstox in Data ↗</a></p>':
    '<p class="small muted">'+esc(status.textContent)+'</p>';
   if(!nseDeriv?.available)optionZones=[];
   chain=null;onUpdate();
  }finally{
   if(requestId===job){loading=false;loadButton.disabled=false;refreshButton.disabled=false;}
  }
 }

 loadButton.onclick=()=>loadOptions();
 refreshButton.onclick=()=>loadOptions(selectedExpiry);
 expirySelect.onchange=()=>loadOptions(expirySelect.value);
 renderStrip();
 let lastDerivAt=Date.now();
 if(ownerAllowed&&battleEnabled)void loadFreeNseDerivatives();

 const onAccount=()=>{
  const next=isOwnerAccount();
  if(next===ownerAllowed)return;
  ownerAllowed=next;
  battleStrip.hidden=!ownerAllowed;
  panel.hidden=!ownerAllowed;
  if(ownerAllowed){
   battleIndex=-1;
   computeBattle(technicalIndex>=0?technicalIndex:bars.length-1);
   if(battleEnabled)void loadFreeNseDerivatives();
  }else{
   nseDeriv=null;chain=null;optionZones=[];
   lastBattle={spotPrice:null,ce:[],pe:[],all:[]};
  }
  onUpdate();
 };
 window.addEventListener('equora-account-change',onAccount);

 const poll=setInterval(()=>{
  if(document.hidden||!ownerAllowed||(!isNseMarketWindow()&&nseDeriv))return;
  lastDerivAt=Date.now();
  if(chain&&panel.open)void loadOptions(selectedExpiry);
  else if(battleEnabled)void loadFreeNseDerivatives();
 },180000);
 const onVisibility=()=>{
  if(!document.hidden&&ownerAllowed&&battleEnabled&&(isNseMarketWindow()||!nseDeriv||Date.now()-lastDerivAt>90000)){
   lastDerivAt=Date.now();
   void loadFreeNseDerivatives();
  }
 };
 document.addEventListener('visibilitychange',onVisibility);

 return {
  element:panel,
  strip:battleStrip,
  technical:renderTechnical,
  options:()=>ownerAllowed?optionZones:[],
  battleLevels:index=>{
   if(!ownerAllowed)return [];
   const res=computeBattle(index);
   return battleEnabled?res.all:[];
  },
  battleSummary:()=>ownerAllowed?lastBattle:{spotPrice:null,ce:[],pe:[],all:[]},
  battleEnabled:()=>ownerAllowed&&battleEnabled,
  close(){disposed=true;job++;clearInterval(poll);document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('equora-account-change',onAccount);},
 };
}
