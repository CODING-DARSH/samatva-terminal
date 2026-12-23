export const worker=`
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const r=event.request,url=new URL(r.url);
 if(r.mode!=='navigate'||r.method!=='GET'||url.origin!==self.location.origin||!['/','/index.html','/desk'].includes(url.pathname))return;
 event.respondWith(fetch(r,{cache:'no-store'}).catch(()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Samatva · Offline</title><style>body{margin:0;padding:12vh 8vw;background:#090d11;color:#eee;font:16px/1.6 system-ui}a,small{color:#ffbd55}a{display:inline-block;padding:12px 0}</style><small>SAMATVA TERMINAL</small><h1>Connection unavailable</h1><p>Reconnect to load your workspace and current market data.</p><a href="/">Try again</a></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}})));
});`;
export const install=`(()=>{
 let pending;
 const standalone=matchMedia('(display-mode: standalone)');
 const installed=()=>location.search==='?android=1'||standalone.matches||navigator.standalone===true;
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const android=/Android/.test(navigator.userAgent);
 function update(){document.querySelectorAll('[data-install]').forEach(b=>{b.hidden=installed();if(android)b.textContent='Get Android APK'})}
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();pending=e;update()});
 addEventListener('appinstalled',()=>{pending=null;document.querySelectorAll('[data-install]').forEach(b=>b.hidden=true)});
 standalone.addEventListener?.('change',update);
 const banner=document.createElement('aside');
 banner.setAttribute('role','status');
 banner.style.cssText='position:fixed;z-index:99999;top:env(safe-area-inset-top,0px);left:0;right:0;padding:10px;text-align:center;background:#ffbe54;color:#15181b;font:600 14px system-ui';
 banner.hidden=true;
 document.body.append(banner);
 function offline(){
  banner.hidden=false;
  banner.textContent='Offline · Prices and signals are frozen. ';
  const button=document.createElement('button');button.textContent='Reload';button.onclick=()=>location.reload();banner.append(button)
 }
 addEventListener('offline',offline);
 addEventListener('online',()=>{if(!banner.hidden)banner.firstChild.textContent='Connection restored · Reload for fresh data. '});
 if(!navigator.onLine)offline();
 document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-install]');if(!button)return;
  if(android){location.assign('/android');return}
  if(pending){
   const action=pending;pending=null;
   try{await action.prompt();await action.userChoice;return}catch{}
  }
  const d=document.createElement('dialog');
  d.style.cssText='box-sizing:border-box;width:min(390px,90vw);border:1px solid #374450;background:#111820;color:white;padding:24px;font:15px/1.6 system-ui;border-radius:12px';
  const title=document.createElement('strong');title.textContent='Install Samatva';title.style.color='#ffbf56';
  const copy=document.createElement('p');
  copy.textContent=ios?'Open this page in Safari. Tap Share, choose Add to Home Screen, enable Open as Web App if shown, then tap Add.':android?'Open this site in Chrome. Tap the three-dot menu, select Add to Home screen and choose Install if offered.':'In Chrome or Edge, open the browser menu and choose Install Samatva or Install this site as an app. If unavailable, open this page in a regular browser window.';
  const close=document.createElement('button');close.textContent='Done';close.style.cssText='min-height:44px;padding:0 22px;background:#ffc567;color:#121820;border:0;border-radius:6px;font-weight:bold';close.onclick=()=>d.close();
  d.append(title,copy,close);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
 });
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
 update();addEventListener('load',update);
})();`;
