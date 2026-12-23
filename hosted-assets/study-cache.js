// Market observations only. Storage is scoped by scope.js, never part of cloud sync.
const day=86400000;
const memory=new Map();
function area(key){return key==='depth'?localStorage:sessionStorage}
function keyOf(key){return 'study-cache:v1:'+key}
export function saveStudy(key,value){
 if(!window.samatvaScope)return false;
 const packet={saved:Date.now(),value};
 memory.set(key,packet);
 try{
  const json=JSON.stringify(packet);
  if(json.length>1750000)return false;
  area(key).setItem(keyOf(key),json);
  return true;
 }catch{return false}
}
export function readStudy(key){
 if(!window.samatvaScope)return null;
 let p=memory.get(key);
 try{
  const saved=JSON.parse(area(key).getItem(keyOf(key))||'null');
  if(saved&&(!p||saved.saved>p.saved))p=saved;
 }catch{}
 if(!Number.isFinite(p?.saved)||p.saved>Date.now()+60000||Date.now()-p.saved>7*day)return null;
 return p.value;
}
export function studyTime(value){
 const t=Date.parse(value);
 return Number.isFinite(t)?new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(t)+' IST':'Time unavailable';
}

// Keep the scroll container and the expanded popover mounted when data changes.
export function updateStudyTable(host,markup){
 const old=host.firstElementChild;
 if(!old?.matches('.table-wrap')||!markup.startsWith('<div class="table-wrap"')){
  host.innerHTML=markup;return;
 }
 const box=document.createElement('template');
 box.innerHTML=markup;
 const next=box.content.firstElementChild;
 const table=old.querySelector('table'),incoming=next.querySelector('table');
 if(!table||!incoming||table.tHead.textContent!==incoming.tHead.textContent){
  host.innerHTML=markup;return;
 }
 const left=old.scrollLeft,top=old.scrollTop;
 if(!table.tBodies[0].isEqualNode(incoming.tBodies[0]))table.tBodies[0].replaceWith(incoming.tBodies[0]);
 for(const [i,th] of [...table.tHead.rows[0].cells].entries())th.className=incoming.tHead.rows[0].cells[i].className;
 while(old.nextSibling)old.nextSibling.remove();
 next.remove();
 host.append(box.content);
 old.scrollLeft=left;old.scrollTop=top;
}
