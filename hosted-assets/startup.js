(function(){
  try{
    var savedTheme=localStorage.getItem('aether:theme');
    var validTheme={black:1,dark:1,aurora:1,light:1,paper:1};
    var initialTheme=validTheme[savedTheme]?savedTheme:'dark';
    document.documentElement.dataset.theme=initialTheme;
    var bgColor={black:'#000000',dark:'#090B0F',aurora:'#060A14',light:'#F4F2EC',paper:'#EFECE4'}[initialTheme];
    var tc=document.querySelector('meta[name="theme-color"]');
    if(tc&&bgColor)tc.setAttribute('content',bgColor);
  }catch{}

  if(typeof Object.hasOwn!=='function'){
    Object.hasOwn=function(obj,prop){return obj!=null&&Object.prototype.hasOwnProperty.call(obj,prop);};
  }
  if(!Array.prototype.at){
    Array.prototype.at=function(n){var len=this.length;n=Math.trunc(n)||0;if(n<0)n+=len;return (n<0||n>=len)?undefined:this[n];};
  }
  if(!Array.prototype.findLast){
    Array.prototype.findLast=function(fn,thisArg){for(var i=this.length-1;i>=0;i--)if(fn.call(thisArg,this[i],i,this))return this[i];return undefined;};
  }
  if(!String.prototype.replaceAll){
    String.prototype.replaceAll=function(search,rep){return search instanceof RegExp?this.replace(search,rep):this.split(search).join(rep);};
  }
  if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout!=='function'){
    AbortSignal.timeout=function(ms){var c=new AbortController();setTimeout(function(){c.abort();},ms);return c.signal;};
  }
  if(typeof crypto!=='undefined'&&typeof crypto.randomUUID!=='function'){
    crypto.randomUUID=function(){return'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(ch){var r=Math.random()*16|0;return(ch==='x'?r:(r&0x3|0x8)).toString(16);});};
  }

  function recover(reason){
    if(document.documentElement.dataset.equoraReady==='true')return;
    var main=document.getElementById('main');
    if(!main||!main.querySelector('.loading'))return;
    var note=reason?(' ('+String(reason).slice(0,120)+')'):'';
    main.innerHTML='<section class="card pad"><h1>Samatva Terminal could not finish opening'+note+'</h1><p>Reload the workspace to fetch the latest app version. Your saved research stays in this browser.</p><p><a class="button primary" id="workspace-retry">Reload Samatva</a> <a class="button" href="https://equora-research.equora-public.workers.dev/" target="_blank" rel="noopener">Open in another tab</a></p></section>';
    document.getElementById('workspace-retry').href=location.pathname+'?retry='+Date.now()+location.hash;
  }
  window.addEventListener('error',function(event){
    var target=event.target;
    if(target&&target.tagName==='SCRIPT'||event.error)recover(event.message||(event.error&&event.error.message));
  },true);
  window.addEventListener('unhandledrejection',function(event){
    if(document.documentElement.dataset.equoraReady!=='true')recover(event.reason&&event.reason.message);
  });
  setTimeout(recover,12000);
})();
