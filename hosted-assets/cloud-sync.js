import {isBrowserOnly,hasPrivateFields} from '../worker-src/lib/sync-keys.mjs';
import * as D from '/data.js';

const TRACKED_KEY = /^(?:aether|equora|samatva):[a-zA-Z0-9:._-]{1,120}$|^aetherV8Symbol$/;

const WRITE_TS_KEY = 'samatva:local-write-at';
const REV_KEY = 'samatva:cloud-rev';

let hooked = false;
let suppressSync = false;
let dirty = false, ready=false, writing=false, revision=0, edits=0;
const dirtyKey='samatva:cloud-dirty';
function warn(message){
 let node=document.getElementById('sync-notice');
 if(!node){node=document.createElement('div');node.id='sync-notice';node.setAttribute('role','status');node.style.cssText='position:fixed;bottom:78px;right:12px;max-width:min(90vw,400px);background:#17202a;color:#ffe3ae;padding:12px;z-index:5000;border:1px solid #af854d';document.body.append(node)}
 node.textContent=message+' ';
 const close=document.createElement('button');close.textContent='Dismiss';close.onclick=()=>node.remove();node.append(close)
}
function conflict(){
 ready=false;
 warn('Sync paused. Another device saved changes. Save a private local backup before loading the cloud version.');
 const notice=document.getElementById('sync-notice');
 const backup=document.createElement('button'),restore=document.createElement('button');
 backup.textContent='Export local copy';restore.textContent='Use cloud copy';restore.disabled=true;
 let saved=-1;
 backup.onclick=()=>{
  const a=document.createElement('a');
  a.download='samatva-private-backup.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(captureLocalSnapshot())],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);saved=edits;restore.disabled=false;
 };
 let armed=false;
 restore.onclick=async()=>{
  if(saved!==edits){restore.disabled=true;armed=false;restore.textContent='Use cloud copy';return}
  if(!armed){
   armed=true;
   restore.textContent='Confirm overwrite from cloud';
   return;
  }
  armed=false;
  restore.disabled=true;
  try{
   const r=await fetch('/api/v2/cloud-state');
   if(!r.ok)throw Error();
   const data=await r.json();
   if(!data.state?.kv||!data.revision||edits!==saved)throw Error();
   suppressSync=true;
   const kv=data.state.kv;
   for(const [k,v] of Object.entries(kv))if(isTrackedKey(k))localStorage.setItem(k,v);
   for(const k of Object.keys(captureLocalSnapshot().kv))if(!Object.hasOwn(kv,k))localStorage.removeItem(k);
   localStorage.setItem(REV_KEY,String(data.revision));localStorage.removeItem(dirtyKey);dirty=false;location.reload();
  }catch{warn('Could not load the cloud copy. Keep your backup and reload to retry.')}
  finally{suppressSync=false}
 };
 notice.append(backup,restore);
}
let pushTimer = null;
let lastSignedInUid = null;

function isTrackedKey(k) {
  return typeof k === 'string' && TRACKED_KEY.test(k) && !isBrowserOnly(k);
}

export function captureLocalSnapshot() {
  const kv = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!isTrackedKey(k)) continue;
      const v = localStorage.getItem(k);
      if(typeof v!=='string'||hasPrivateFields(v))throw Error('Incomplete or private workspace data');
      kv[k]=v;
    }
  } catch {throw Error('Unable to read a complete workspace snapshot.')}
  return {
    version: 1,
    kv,
    clientUpdatedAt: readWriteTs() || new Date().toISOString(),
  };
}

function readWriteTs() {
  try { return localStorage.getItem(WRITE_TS_KEY) || ''; } catch { return ''; }
}
function markLocalWrite() {
  try { localStorage.setItem(WRITE_TS_KEY, new Date().toISOString()); } catch {}
}

function applyLivePreferences() {
  try {
    const t = localStorage.getItem('aether:theme');
    if (t && ['black', 'dark', 'aurora', 'light', 'paper'].includes(t)) {
      document.documentElement.dataset.theme = t;
      for (const btn of document.querySelectorAll('[data-ab-theme]')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.abTheme === t));
      }
      window.dispatchEvent(new Event('aether-theme'));
    }
    const f = localStorage.getItem('aether:font');
    if (f && ['inter', 'plex', 'system'].includes(f)) document.documentElement.dataset.font = f;
    const d = localStorage.getItem('equora:density');
    if (d && ['comfortable', 'compact'].includes(d)) document.documentElement.dataset.density = d;
    const rail = localStorage.getItem('equora:rail');
    if (rail && ['collapsed', 'expanded'].includes(rail)) document.documentElement.dataset.rail = rail;
    const cb = localStorage.getItem('equora:cb-palette');
    if (cb) document.documentElement.dataset.cbPalette = cb === 'cb' ? 'cb' : 'standard';
  } catch {}
}

export async function pushCloudState(keepalive = false) {
  if (!lastSignedInUid||!ready||writing)return false;
  clearTimeout(pushTimer);
  writing=true;
  const start=edits;
  const expected=revision;
  try {
    const payloadStr=JSON.stringify({state:captureLocalSnapshot(),revision});
    const res=await fetch('/api/v2/cloud-state',{method:'PUT',keepalive,headers:{'Content-Type':'application/json',Accept:'application/json'},body:payloadStr});
    if(res.status===409){conflict();return false}
    if(res.status===413){warn('Cloud save exceeds 512 KB. Your latest changes are local only.');return false}
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!data.saved||data.revision!==expected+1)throw Error('Unconfirmed revision');
    if(!data.saved||data.revision!==revision+1)throw Error();
    revision=data.revision;
    localStorage.setItem(REV_KEY,String(revision));
    if(start===edits){dirty=false;localStorage.removeItem(dirtyKey)}
    return true;
  }catch{
    warn('Could not sync. Your latest edits are only on this device.');
    return false;
  }finally{
    writing=false;
    if(start!==edits&&ready)schedulePush();
  }
}
function schedulePush(){
 if(!lastSignedInUid||!ready)return;
 clearTimeout(pushTimer);
 pushTimer=setTimeout(()=>pushCloudState(),1100);
}
export async function syncCloudWithGoogleUser(user){
  clearTimeout(pushTimer);
  ready=false;
  lastSignedInUid=user?window.samatvaScope:null;
  if(!lastSignedInUid)return;
  try {
    const r=await fetch('/api/v2/cloud-state',{headers:{Accept:'application/json'}});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(!data.enabled||!lastSignedInUid)return;
    if(!Number.isSafeInteger(data.revision)||data.revision<0||(!data.empty&&(!data.state?.kv||Array.isArray(data.state.kv)||typeof data.state.kv!=='object')))throw Error('Incomplete server snapshot');
    revision=data.revision;
    const localRev=Number(localStorage.getItem(REV_KEY)||0);
    const localSnap=captureLocalSnapshot();
    const localCount=Object.keys(localSnap.kv).length;
    dirty=dirty||localStorage.getItem(dirtyKey)==='1';
    if(revision<localRev||(dirty&&revision!==localRev)){conflict();return}
    if(data.empty||dirty){
      ready=true;
      if(localCount||dirty)await pushCloudState(false);
      return;
    }
    const remoteKv=data.state.kv;
    const remoteTs=data.state.clientUpdatedAt;
    // Apply the server snapshot only after checking for pending local edits.
    suppressSync = true;
    try {
      for (const [k, v] of Object.entries(remoteKv)) {
        if (!isTrackedKey(k) || typeof v !== 'string') continue;
        localStorage.setItem(k,v);
      }
      if(localRev&&revision>localRev){
       for(const k of Object.keys(localSnap.kv))if(!Object.hasOwn(remoteKv,k))localStorage.removeItem(k);
      }
      ready=true;
      if (data.revision) localStorage.setItem(REV_KEY, String(data.revision));
      if (remoteTs) localStorage.setItem(WRITE_TS_KEY, remoteTs);
    } finally {
      suppressSync = false;
    }

    applyLivePreferences();
    await D.refreshWorkspace();
    window.dispatchEvent(new Event('equora-watchlist'));
    window.dispatchEvent(new CustomEvent('samatva-cloud-synced', { detail: { revision: data.revision } }));

  } catch {warn('Cloud profile unavailable. This device will not overwrite it.')}
}

export function initCloudSync() {
  if (hooked) return;
  hooked = true;
  window.addEventListener('scoped-storage',ev=>{
    if(!suppressSync&&isTrackedKey(ev.detail)){
      if(!lastSignedInUid&&ev.detail!=='aether:shared-workspace:v14')return;
      dirty=true;edits++;localStorage.setItem(dirtyKey,'1');markLocalWrite();schedulePush();
    }
  });
  window.addEventListener('pagehide', () => {
    if (dirty && lastSignedInUid) pushCloudState(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && dirty && lastSignedInUid) pushCloudState(true);
  });
}
