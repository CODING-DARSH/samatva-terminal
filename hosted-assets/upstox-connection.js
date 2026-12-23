import * as D from '/data.js';
import * as U from '/ui.js';
import {freshTrade,liveBucket,openUpstoxFeed,tradeTime} from '/upstox-live.js';

export async function renderUpstox(ctx){
 const host=ctx.root.querySelector('#hosted-upstox');
 try{
  const status=await D.api('upstox/status?verify=1');
  const link=await D.api('upstox-account').catch(()=>null);
  if(!ctx.valid())return;
  if(!status.enabled){host.innerHTML=U.card('Upstox live data',U.note(status.error||'Connect Upstox from the main Samatva Terminal website.',true));return}
  host.innerHTML=U.card('Upstox live data','<div class="pad">'+(status.error?U.note(status.error,true):'')+(status.connected&&status.verified?
   '<p><span class="pill good">Verified · '+(link?.linked?'Synced to this Google account':'This browser')+'</span>'+(status.expiresAt?' · Expires '+U.esc(U.time(status.expiresAt)):'')+'</p><div class="actions"><a class="button primary" href="#technicals?symbol=RELIANCE&amp;frame=m5">Open live chart</a><button type="button" id="upstox-test">Test RELIANCE quote</button><button type="button" id="upstox-test-stream">Test live stream</button><button type="button" id="upstox-disconnect">Disconnect on all devices</button></div>':
   '<p><span class="pill">'+(status.expired?'Session expired':'Optional live feed')+'</span> Public research and supported charts work without a broker. For personal Upstox data, authorize once using your own Analytics Token.</p><form id="upstox-form" class="actions"><label>Analytics Token<input name="token" type="password" autocomplete="off" spellcheck="false" maxlength="2600" required></label><button type="submit" class="primary">Verify &amp; save to my account</button></form><p>'+U.link('Upstox token instructions','https://upstox.com/developer/api-documentation/analytics-token/').html+'</p>')+
   (link?.local&&status.verified?'<button id="upstox-sync">Use this connection on my other devices</button>':'')+
   (link?.linked&&!status.verified?'<button id="upstox-disconnect">Disconnect on all devices</button>':'')+
   '<p class="small muted">Account connections are encrypted on the server and automatically available on devices signed into the same Google account. Disconnect removes the saved connection across devices. An expired or revoked token requires fresh authorization.</p><div id="upstox-result" role="status"></div></div>');
  const output=host.querySelector('#upstox-result'),form=host.querySelector('form');
  const sync=host.querySelector('#upstox-sync');
  if(sync)sync.onclick=async()=>{
   sync.disabled=true;
   try{
    const r=await D.api('upstox-account',{method:'POST',body:{}});
    if(!r.linked)throw Error('Your connection could not be restored.');
    if(ctx.valid())await renderUpstox(ctx);
   }catch(err){output.innerHTML=U.error(err);sync.disabled=false}
  };
  const test=host.querySelector('#upstox-test');
  if(test)test.onclick=async()=>{
   test.disabled=true;
   output.innerHTML=U.loading('Requesting a timestamped Upstox quote…');
   try{
    const tick=await D.api('upstox/quote?symbol=RELIANCE');
    if(!ctx.valid())return;
    const age=Math.max(0,Math.floor((tick.observedAt-tick.time)/1000));
    output.innerHTML=U.note('Upstox quote · '+U.money(tick.price)+' · Last trade '+tradeTime(tick.time)+' · '+age+'s old',!freshTrade(tick,tick.observedAt));
   }catch(err){if(ctx.valid())output.innerHTML=U.error(err)}
   finally{test.disabled=false}
  };
  if(form)form.onsubmit=async event=>{
   event.preventDefault();
   const button=form.querySelector('button'),token=form.elements.token.value;
   form.elements.token.value='';button.disabled=true;
   output.innerHTML=U.loading('Verifying Upstox access…');
   try{
    await D.api('upstox/connect',{method:'POST',body:{token}});
    if(ctx.valid())await renderUpstox(ctx);
   }catch(err){if(ctx.valid())output.innerHTML=U.error(err)}
   finally{button.disabled=false}
  };
  const disconnect=host.querySelector('#upstox-disconnect');
  const testStream=host.querySelector('#upstox-test-stream');
  let cancelStreamTest;
  if(testStream)testStream.onclick=()=>{
   if(liveBucket(Date.now(),'m5')===null){
    output.innerHTML=U.note('Run this test during regular NSE hours.',true);
    return;
   }
   testStream.disabled=true;
   test.disabled=true;
   output.innerHTML=U.loading('Waiting for two RELIANCE trades on the WebSocket…');
   let opened=false,first=null,timeout=null,failure='';
   function finish(message,warning=false){
    cancelStreamTest();
    if(ctx.valid())output.innerHTML=U.note(message,warning);
   }
   const stop=openUpstoxFeed({symbol:'RELIANCE',onFailure:reason=>{failure=reason},onStatus:label=>{
    if(label.startsWith('Upstox connected'))opened=true;
   },onTick:tick=>{
    if(tick.snapshot||!freshTrade(tick))return false;
    if(!first)first=tick;
    else if(tick.time>first.time)finish('Upstox stream verified · RELIANCE advanced from '+tradeTime(first.time)+' to '+tradeTime(tick.time)+'.');
    return true;
   }});
   cancelStreamTest=()=>{stop();clearTimeout(timeout);testStream.disabled=false;test.disabled=false;cancelStreamTest=null};
   timeout=setTimeout(()=>finish(opened?
    'The Upstox WebSocket opened, but two fresh RELIANCE trades did not arrive in 18 seconds.':
    failure||'Neither Upstox WebSocket route opened. The chart can still use quote snapshots.',true),18000);
  };
  if(testStream)ctx.cleanup(()=>cancelStreamTest?.());
  if(disconnect)disconnect.onclick=async()=>{
   cancelStreamTest?.();
   disconnect.disabled=true;
   try{await D.api('upstox/disconnect',{method:'POST'});if(ctx.valid())await renderUpstox(ctx)}
   catch(err){if(ctx.valid()){output.innerHTML=U.error(err);disconnect.disabled=false}}
  };
 }catch(err){if(ctx.valid()&&!D.cancelled(err))host.innerHTML=U.error(err)}
}
