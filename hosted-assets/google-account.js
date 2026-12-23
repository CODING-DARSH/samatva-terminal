let googleScript;
function loadGoogle(){
 if(window.google?.accounts?.id)return Promise.resolve();
 if(!googleScript)googleScript=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://accounts.google.com/gsi/client';
  script.async=true;
  script.onload=resolve;
  script.onerror=()=>{script.remove();googleScript=null;reject(Error('Google sign-in could not load.'));};
  document.head.append(script);
 });
 return googleScript;
}
async function auth(path,body){
 const result=await fetch('/api/v2/auth/'+path,body===undefined?{}:{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
 });
 const data=await result.json();
 if(!result.ok)throw Error(data.error||'Request failed.');
 return data;
}
const autoPrefKey='equora:google-auto-signin';
const getAutoPref=()=>{try{return localStorage.getItem(autoPrefKey);}catch{return null;}};
const setAutoPref=v=>{try{localStorage.setItem(autoPrefKey,v);}catch{}};
let silentAttempted=false,activeUser=null,activeExpiresAt=null,onUserChange=null;
export const isOwnerAccount=()=>Boolean(activeUser?.owner===true);

// Concurrent startup readers share a request. Never retain a completed session.
let sessionRequest;
export function googleSession(){
 if(!sessionRequest)sessionRequest=auth('session').finally(()=>{sessionRequest=null});
 return sessionRequest;
}
export async function trySilentGoogleSignIn(){
 if(silentAttempted)return false;
 silentAttempted=true;
 if(getAutoPref()==='0')return false;
 try{
  const [{clientId,nonce}]=await Promise.all([auth('challenge',{}),loadGoogle()]);
  return await new Promise(resolve=>{
   let settled=false;
   const done=v=>{if(!settled){settled=true;resolve(v);}};
   window.google.accounts.id.initialize({
    client_id:clientId,nonce,auto_select:true,cancel_on_tap_outside:true,use_fedcm_for_prompt:true,
    callback:async({credential})=>{
     try{
      const res=await auth('google',{credential});
      setAutoPref('1');
      onUserChange?.(res.user,res.expiresAt);
      window.dispatchEvent(new CustomEvent('equora-account-change',{detail:{user:res.user}}));
      done(true);
     }catch{done(false);}
    }
   });
   window.google.accounts.id.prompt(notification=>{
    if(notification.isNotDisplayed?.()||notification.isSkippedMoment?.()||notification.isDismissedMoment?.())done(false);
   });
   setTimeout(()=>done(false),5000);
  });
 }catch{return false;}
}
export async function mountGoogleAccount(){
 const button=document.querySelector('#equora-account');
 const dialog=document.querySelector('#equora-account-dialog');
 const status=dialog.querySelector('[role=status]');
 const controls=dialog.querySelector('[data-account-controls]');
 const initial=await googleSession().catch(()=>null);
 if(!initial?.enabled)return;
 activeUser=initial.user;
 activeExpiresAt=initial.expiresAt||null;
 if(activeUser)setAutoPref('1');
 button.hidden=false;
 const firstName=u=>String(u?.name||'').trim().split(/\s+/)[0];
 const label=()=>{
  if(activeUser){
   const fn=firstName(activeUser);
   button.textContent=fn?fn:'Account';
   button.title='Signed in with Google · Automatic 365-day sticky sync active';
  }else{
   button.textContent='Sign in';
   button.title='Sign in once to remember all watchlists & charts';
  }
 };
 onUserChange=(next,exp)=>{activeUser=next;activeExpiresAt=exp||null;label();};
 label();
 if(activeUser)window.dispatchEvent(new CustomEvent('equora-account-change',{detail:{user:activeUser,initial:true}}));
 const refreshSession=()=>{
  if(!activeUser)return;
  googleSession().then(res=>{if(res?.user){activeUser=res.user;activeExpiresAt=res.expiresAt||activeExpiresAt;label();}}).catch(()=>{});
 };
 const keepAlive=setInterval(()=>{if(!document.hidden)refreshSession();},6*3600*1000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshSession();});
 window.addEventListener('beforeunload',()=>clearInterval(keepAlive),{once:true});
 if(!activeUser&&getAutoPref()!=='0')trySilentGoogleSignIn();
 button.onclick=async()=>{
  dialog.showModal();
  status.textContent='';
  controls.replaceChildren();
  if(activeUser){
   const exp=activeExpiresAt?' Sticky auto-renew active through '+new Date(activeExpiresAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})+' · Cloud sync enabled.':'';
   status.textContent=(activeUser.name?'Signed in as '+activeUser.name+'.':'Signed in with Google.')+exp;
   const exit=document.createElement('button');
   exit.textContent='Sign out';
   controls.append(exit);
   exit.onclick=async()=>{
    exit.disabled=true;
    try{setAutoPref('0');await auth('logout',{});window.google?.accounts?.id?.disableAutoSelect();activeUser=null;label();dialog.close();window.dispatchEvent(new CustomEvent('equora-account-change',{detail:{user:null}}));}
    catch(error){status.textContent=error.message;exit.disabled=false;}
   };
   return;
  }
  status.textContent='Loading Google sign-in…';
  try{
   const [{clientId,nonce}]=await Promise.all([auth('challenge',{}),loadGoogle()]);
   if(!dialog.open)return;
   status.textContent='Sign in once to stay logged in (365d auto-renew) and sync watchlists, and charts across devices.';
   window.google.accounts.id.initialize({client_id:clientId,nonce,auto_select:true,use_fedcm_for_prompt:true,callback:async({credential})=>{
    if(!dialog.open)return;
    controls.replaceChildren();
    status.textContent='Verifying your Google account…';
    try{({user:activeUser,expiresAt:activeExpiresAt}=await auth('google',{credential}));setAutoPref('1');label();dialog.close();window.dispatchEvent(new CustomEvent('equora-account-change',{detail:{user:activeUser}}));}
    catch(error){status.textContent=error.message+' Close this panel and try again.';}
   }});
   window.google.accounts.id.renderButton(controls,{type:'standard',theme:'outline',size:'large',text:'continue_with'});
  }catch(error){if(dialog.open)status.textContent=error.message;}
 };
}
