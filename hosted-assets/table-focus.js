// Keep original controls and row event handlers when bringing a table into the top layer.
const root=document.getElementById('main');
function prepare(wrap){
 if(wrap.dataset.enhanced||!wrap.showPopover)return;
 // Avoid double toolbars inside S2P / Derivatives / Compounders tables that already provide scroll controls
 if(wrap.classList.contains('s2p-table-wrap')||wrap.closest('.s2p-scroll-shell'))return;
 const table=wrap.querySelector(':scope > table');
 const columns=table?.tHead?.rows[0]?.cells;
 if(!columns||columns.length<5)return;
 wrap.dataset.enhanced='true';
 const first=columns[0].textContent.trim();
 if(/^(symbol|stock|company|security|sector|index|client|issuer|instrument|listing|metric|period|name|ticker|date|year(?: end)?|quarter)$/i.test(first))wrap.classList.add('keep-key');
 const bar=document.createElement('div');
 bar.className='table-commands';
 bar.innerHTML='<span></span><button type="button" data-fit>Fit columns</button><button type="button" data-expand aria-expanded="false">Expand ↗</button>';
 const toggle=bar.querySelector('[data-expand]'),fit=bar.querySelector('[data-fit]'),count=bar.querySelector('span');
 const reset=()=>{
  if(wrap.parentElement&&bar.parentElement===wrap)wrap.before(bar);
  wrap.removeAttribute('popover');toggle.textContent='Expand ↗';toggle.setAttribute('aria-expanded','false');
  wrap.scrollLeft=0;
  measure();
 };
 toggle.onclick=e=>{
  e.stopPropagation();
  if(wrap.matches(':popover-open')){wrap.hidePopover();reset();return}
  wrap.prepend(bar);
  wrap.setAttribute('popover','auto');wrap.showPopover();
  measure();
  toggle.textContent='Close · Esc';toggle.setAttribute('aria-expanded','true');
  toggle.focus({preventScroll:true});
 };
 wrap.addEventListener('toggle',()=>{if(!wrap.matches(':popover-open'))reset()});
 fit.onclick=e=>{
  e.stopPropagation();
  const compact=wrap.classList.toggle('fit-columns');
  fit.textContent=compact?'Normal spacing':'Fit columns';
  fit.setAttribute('aria-pressed',String(compact));
 };
 function measure(){
  const wide=table.scrollWidth>wrap.clientWidth+3;
  count.textContent=columns.length+' cols'+(wide?' · Scroll ↔':'');
  const inset=bar.parentElement===wrap?bar.offsetHeight:0;
  wrap.style.setProperty('--bar-height',inset+'px');
 }
 // Mount bar OUTSIDE the horizontal scroll container so controls never clip or scroll away
 if(wrap.parentElement)wrap.before(bar);else wrap.prepend(bar);
 const observer=new ResizeObserver(measure);
 observer.observe(table);observer.observe(wrap);observer.observe(bar);
 measure();
}
function attach(node){
 if(node.nodeType!==1)return;
 if(node.matches('.table-wrap,.rx-table'))prepare(node);
 node.querySelectorAll('.table-wrap,.rx-table').forEach(prepare);
}
if(root){
 attach(root);
 new MutationObserver(changes=>{for(const change of changes)for(const node of change.addedNodes)attach(node)}).observe(root,{childList:true,subtree:true});
}
