(()=>{
'use strict';
const id=document.querySelector('meta[name=account-scope]')?.content;
if(!/^[0-9a-f]{32}$/.test(id))throw Error('Account unavailable');
const prefix='private:'+id+':';
for(const type of ['localStorage','sessionStorage']){
 const store=window[type];
 const keys=()=>Object.keys(store).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length));
 const change=k=>{if(type==='localStorage')window.dispatchEvent(new CustomEvent('scoped-storage',{detail:k}))};
 const view={get length(){return keys().length},key:i=>keys()[i]??null,getItem:k=>store.getItem(prefix+k),
  setItem(k,v){
   const value=String(v);
   if(store.getItem(prefix+k)===value)return;
   store.setItem(prefix+k,value);change(k);
  },
  removeItem(k){
   if(store.getItem(prefix+k)===null)return;
   store.removeItem(prefix+k);change(k);
  },
  clear(){for(const k of keys())view.removeItem(k)}};
 Object.defineProperty(window,type,{value:new Proxy(view,{ownKeys:keys,getOwnPropertyDescriptor(_,k){if(store.getItem(prefix+k)!=null)return {enumerable:true,configurable:true}},get(t,k){return k in t?t[k]:store.getItem(prefix+k)},set(t,k,v){t.setItem(k,v);return true}})});
}
addEventListener('storage',e=>{
 if(!e.key?.startsWith(prefix)){e.stopImmediatePropagation();return}
 Object.defineProperty(e,'key',{value:e.key.slice(prefix.length)});
 Object.defineProperty(e,'storageArea',{value:window.localStorage});
},true);
let leaving=false;
function exit(){if(leaving)return;leaving=true;document.documentElement.style.visibility='hidden';location.replace('/')}
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('samatva-account'):null;
if(channel)channel.onmessage=exit;
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
const send=window.fetch.bind(window);
window.fetch=async(input,options={})=>{
 const url=new URL(input instanceof Request?input.url:input,location.href);
 if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return send(input,options);
 const headers=new Headers(options.headers||input.headers);headers.set('X-Samatva-Account',id);
 const r=await send(input,{...options,headers});
 if(r.headers.get('X-Account-Changed')==='1'||(url.pathname==='/api/v2/auth/logout'&&r.ok)){
  channel?.postMessage('changed');exit();
 }
 return r;
};
window.samatvaScope=id;
})();