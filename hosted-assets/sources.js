import * as U from '/ui.js';

function statusBadge(p){
 if(p.connected&&p.verified)return U.raw(U.tag('Connected · Verified','good'));
 if(p.status==='auth-error')return U.raw(U.tag('Auth error','bad'));
 if(p.status==='error')return U.raw(U.tag('Unavailable','bad'));
 if(p.status==='not-configured')return U.raw(U.tag('Not configured','warn'));
 return U.raw(U.tag('Not connected',''));
}

function renderKiteCard(ctx,kiteProvider){
 const host=ctx.root.querySelector('#hosted-kite');
 if(!host)return;
 const pill=kiteProvider?statusBadge(kiteProvider):U.raw(U.tag('Unknown','warn'));
 const detail=kiteProvider?.connected&&kiteProvider?.verified
  ?'<p>Zerodha Kite session verified in this browser cookie ('+U.esc(kiteProvider.freshnessLabel||'Active')+'). Your portfolio &amp; holdings remain strictly isolated to this browser.</p>'
  :'<p>'+(kiteProvider?.error?U.esc(kiteProvider.error)+' ':'')+'Connect your own Zerodha Kite session on the Portfolio page for live holdings and trade tickets. Other users cannot see your session.</p>';
 host.innerHTML=U.card('Zerodha Kite (Per-browser session)','<div class="pad"><div class="actions">'+pill.html+'</div>'+detail+'</div>',kiteProvider?.apiStatus||'');
}

 export async function hub(ctx){
  const D=await import('/data.js');
  const target=ctx.root.querySelector('#service-status');
  if(!target)return;
  async function refresh(fresh=false){
   target.innerHTML=U.loading('Running live provider verification checks…');
   try{
    const d=await D.api(fresh?'connections?fresh=1':'connections');
    if(!ctx.valid())return;
    const providers=Array.isArray(d.providers)&&d.providers.length?d.providers:[
     {name:'Public Quotes (RELIANCE probe)',connected:Boolean(d.quotes?.ok),verified:Boolean(d.quotes?.ok),status:d.quotes?.ok?'connected':'error',lastUpdated:d.quotes?.quoteAt||null,freshnessLabel:d.quotes?.status||'Unknown',apiStatus:d.quotes?.ok?'OK':'Error',error:d.quotes?.error||null},
     {name:'Historical Price Series (NIFTY 1mo)',connected:Boolean(d.history?.ok),verified:Boolean(d.history?.ok),status:d.history?.ok?'connected':'error',lastUpdated:d.history?.lastDate||null,freshnessLabel:d.history?.ok?(d.history.bars+' bars'):'Unavailable',apiStatus:d.history?.ok?'OK':'Error',error:d.history?.error||null}
    ];
    const rows=providers.map(p=>[
     U.raw('<strong>'+U.esc(p.name)+'</strong>'+(p.scope?'<span class="sub">'+U.esc(p.scope)+'</span>':'')),
     statusBadge(p),
     p.lastUpdated?U.time(p.lastUpdated):'No successful update',
     p.freshnessLabel||'Unavailable',
     p.apiStatus||'Unknown',
     p.error?U.raw('<span class="negative">'+U.esc(p.error)+'</span>'):'None'
    ]);
    const allPublicOk=providers.filter(p=>p.scope==='Public / Shared').every(p=>p.connected&&p.verified);
    target.innerHTML=U.card(
     'Verified Market Data & Provider Connectivity',
     (allPublicOk?'':U.note('One or more market data providers returned an error during live verification. Inspect the error column below — mock values are never substituted.',true))+
     U.table(['Provider','Connection status','Last successful update','Data freshness','API connectivity','Errors / Auth notes'],rows)+
     '<div class="pad actions"><button type="button" id="source-retry" class="primary">Re-verify all providers</button><span class="small muted">Verified live '+U.esc(U.time(d.checkedAt))+' · Connection badge reflects actual live checks, never assumed connected.</span></div>'
    );
    target.querySelector('#source-retry').onclick=()=>refresh(true);
    renderKiteCard(ctx,providers.find(p=>p.id==='kite'));
   }catch(err){
    if(ctx.valid()){
     target.innerHTML=U.card('Verified Market Data & Provider Connectivity',U.error(err)+'<div class="pad"><button type="button" id="source-retry" class="primary">Retry verification</button></div>');
     const btn=target.querySelector('#source-retry');
     if(btn)btn.onclick=()=>refresh(true);
    }
   }
  }
  await refresh(false);
 }


const portableKey=key=>['equora:rotation-watchlists:v1','equora:review-queue:v1'].includes(key)||/^equora:(?:research-baselines|filing-history):v1:[A-Z0-9&_.^=-]{1,60}$/.test(key);
const collections=['watchlist','positions','notes','studies','theses','alerts','alertHistory','guidanceRecords','migrationIds'];
function validPortable(key,value){
  if(!portableKey(key))return false;
  if(key==='equora:rotation-watchlists:v1')return Array.isArray(value)&&value.length<=20&&value.every(item=>typeof item?.name==='string'&&['sectors','stocks','leaders'].includes(item.mode)&&typeof item.state?.symbols==='string'&&Array.isArray(item.state.sectors));
  if(key.startsWith('equora:filing-history:v1:'))return Array.isArray(value)&&value.length<=180&&value.every(row=>typeof row?.period==='string'&&typeof row.publishedAt==='string'&&typeof row.sha256==='string'&&row.values&&typeof row.values==='object');
  const baseline=value=>value?.version===1&&Array.isArray(value.rows)&&value.rows.length<=100&&value.rows.every(row=>typeof row?.period==='string'&&row.values&&typeof row.values==='object');
  if(key==='equora:review-queue:v1')return Array.isArray(value?.events)&&value.events.length<=200&&value.events.every(item=>typeof item?.key==='string'&&typeof item.message==='string')&&value.baselines&&Object.values(value.baselines).every(baseline);
  return value&&typeof value==='object'&&!Array.isArray(value)&&Object.values(value).every(baseline);
}
export async function dataMethods(ctx){
  const D=await import('/data.js');
  if(!ctx.valid())return;
  ctx.root.innerHTML=U.head('Data & browser backups','Move your research to another browser with a workspace export.')+
    U.card('Keep a copy','<div class="pad"><p>Includes cases, guidance reviews, rotation lists, review queue, filing history and financial baselines.</p><div class="actions"><button id="browser-export" class="primary">Export workspace</button><label class="button">Restore workspace<input id="browser-import" type="file" accept="application/json,.json" hidden></label></div><div id="browser-result" class="section" role="status"></div></div>');
  const result=ctx.root.querySelector('#browser-result');
  ctx.root.querySelector('#browser-export').onclick=async()=>{
    try{
      const workspace=await D.refreshWorkspace(),portable={};
      for(const key of Object.keys(localStorage).filter(portableKey)){
        const value=JSON.parse(localStorage.getItem(key));
        if(validPortable(key,value))portable[key]=value;
      }
      U.download('equora-browser-workspace.json',{...workspace,portable});
    }catch(err){result.innerHTML=U.error(err);}
  };
  ctx.root.querySelector('#browser-import').onchange=async ev=>{
    const file=ev.target.files[0];
    if(!file)return;
    const previous=new Map();
    try{
      if(file.size>5000000)throw Error('Use a workspace file smaller than 5 MB.');
      const data=JSON.parse(await file.text());
      if(!Array.isArray(data.watchlist)||!Array.isArray(data.positions))throw Error('This is not a Samatva Terminal workspace export.');
      const extras=Object.entries(data.portable||{});
      if(extras.some(([key,value])=>!validPortable(key,value)))throw Error('Invalid rotation, review or baseline data.');
      if(!await U.confirmChange('Restore browser workspace?','This replaces the collections in the export and restores included rotation lists and baselines. Export a current copy first if needed.'))return;
      if(!ctx.valid())return;
      await D.refreshWorkspace();
      for(const [key,value]of extras){
        previous.set(key,localStorage.getItem(key));
        localStorage.setItem(key,JSON.stringify(value));
      }
      await D.save(Object.fromEntries(collections.filter(key=>Array.isArray(data[key])).map(key=>[key,data[key]])));
      result.innerHTML=U.note('Workspace and included research settings restored.');
    }catch(err){
      for(const [key,value]of previous){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}
      result.innerHTML=U.error(err);
    }finally{ev.target.value='';}
  };
}

export async function renderFyers(ctx,D){
 const target=ctx.root.querySelector('#hosted-fyers');
 const params=new URLSearchParams(location.hash.split('?')[1]||'');
 const state=params.get('fyers'),http=params.get('http'),code=params.get('code');
 const notices={
  connected:'FYERS authorized this browser session.',
  expired:'This sign-in expired or belongs to another browser. Start again here and finish in the same browser.',
  declined:'FYERS returned without an authorization code. Start again and approve the app.',
  credentials:'FYERS rejected the app credentials. In Cloudflare, check that both secrets come from the same FYERS app and deploy them together.',
  redirect:'FYERS rejected the callback. Compare the registered URL in FYERS My Apps with the one shown below.',
  'invalid-code':'FYERS rejected the authorization code. Start a fresh sign-in from this page.',
  'rate-limit':'FYERS is limiting requests. Wait before starting a new sign-in.',
  'provider-block':'FYERS refused the server request. Use the error code below when checking this with support.',
  'provider-response':'FYERS returned an unexpected response. Start a fresh sign-in after the provider is available.',
  timeout:'The FYERS token request timed out. Start a fresh sign-in to retry.',
  'session-size':'FYERS authorized the app, but its token was too large to save in this browser session.',
  'exchange-unavailable':'Samatva could not complete the request to FYERS. Start a fresh sign-in to retry.',
  failed:'FYERS rejected the token exchange. The error code below identifies the response.'
 };
 const diagnostic=[/^\d{3}$/.test(http||'')?'HTTP '+http:'',/^-?\d{1,4}$/.test(code||'')?'FYERS code '+code:''].filter(Boolean).join(' · ');
 try{
  const status=await D.api('fyers/status?verify=1');
  if(!ctx.valid())return;
  const callback=U.esc(status.callback);
  target.innerHTML=U.card('FYERS market data','<div class="pad">'+
   (Object.hasOwn(notices,state)&&(state!=='connected'||status.connected)?U.note(notices[state]+(diagnostic?' ('+diagnostic+')':''),state!=='connected'):'')+
   (status.error?U.note(status.error,true):'')+
   (status.connected&&status.verified?'<p><span class="pill good">Connected &amp; Verified in this browser</span> · Expires '+U.esc(U.time(status.expiresAt))+'</p><div class="actions"><button type="button" class="primary" id="verify-fyers-quote">Test FYERS quote</button><button type="button" id="verify-fyers-intraday">Test FYERS intraday</button><button type="button" data-fyers="disconnect">Disconnect FYERS</button></div><div id="fyers-quote-result" role="status"></div>':
    status.enabled?'<p><span class="pill">Not connected in this browser</span> Authorize your personal FYERS app for broker quotes and intraday candles in this browser.</p><button type="button" class="primary" data-fyers="connect">Connect FYERS</button>':
    '<p><span class="pill warn">Not configured</span> Server-side FYERS OAuth is not configured yet. Live public NSE &amp; Yahoo Finance market feeds remain active on all devices.</p>')+
   '<details class="source-callback-box"><summary>Registered callback</summary><code>'+callback+'</code></details>'+
   '<p class="small muted">Public snapshots remain available. FYERS authorization applies only to this browser.</p></div>');
  const verify=target.querySelector('#verify-fyers-quote');
  if(verify)verify.onclick=async()=>{
   verify.disabled=true;
   const output=target.querySelector('#fyers-quote-result');
   output.innerHTML=U.loading('Requesting a Nifty quote…');
   try{
    const result=await D.api('quotes?symbols=NIFTY');
    if(!ctx.valid())return;
    const quote=result.results?.NIFTY?.data;
    const brokerQuote=quote?.providerType==='broker'&&quote.source?.startsWith('FYERS');
    output.innerHTML=brokerQuote?U.note('FYERS returned a Nifty quote at '+U.time(quote.timestamp)+'. '+U.quoteState(quote).label+'.'):
     U.note('FYERS did not return a quote. '+(quote?.source?'Samatva used '+quote.source+'.':'No fallback quote was returned.'),true);
   }catch(error){if(ctx.valid()&&!D.cancelled(error))output.innerHTML=U.error(error)}
   finally{if(verify.isConnected)verify.disabled=false}
  };
  const intraday=target.querySelector('#verify-fyers-intraday');
  if(intraday)intraday.onclick=async()=>{
   intraday.disabled=true;
   const output=target.querySelector('#fyers-quote-result');
   output.innerHTML=U.loading('Checking 5-minute Reliance candles…');
   try{
    const data=await D.api('intraday-history?symbol=RELIANCE&frame=m5&range=5d');
    if(!ctx.valid())return;
    output.innerHTML=data.provider==='fyers'?U.note('FYERS returned '+data.chart.length+' completed candles. Last candle started '+U.time(new Date(data.asOf).toISOString())+'.'):
     U.note(data.brokerStatus==='expired'?'The FYERS session was rejected. Reconnect FYERS in Data. The public chart is available.':'The broker candle test used the public fallback.',true);
   }catch(error){if(ctx.valid()&&!D.cancelled(error))output.innerHTML=U.error(error)}
   finally{if(intraday.isConnected)intraday.disabled=false}
  };
  const button=target.querySelector('[data-fyers]');
  if(button)button.onclick=async()=>{
   button.disabled=true;
   try{
    const data=await D.api('fyers/'+button.dataset.fyers,{method:'POST'});
    if(data.url){
     const url=new URL(data.url);
     if(url.origin!=='https://api-t1.fyers.in')throw Error('Unexpected FYERS sign-in address.');
     location.assign(url.href);
    }else if(ctx.valid()){
     history.replaceState(null,'',location.pathname+'#connections');
     await renderFyers(ctx,D);
     window.dispatchEvent(new Event('equora-watchlist'));
    }
   }catch(error){U.toast(error.message)}
   finally{if(button.isConnected)button.disabled=false}
  };
 }catch(error){if(ctx.valid()&&!D.cancelled(error))target.innerHTML=U.error(error)}
}
