import {esc,time,num} from '/ui.js';
const key='equora:terminal-workspaces:v1',presets=[
 ['Technical Research',{route:'technicals',panel:'chart',frame:'daily'}],
 ['Multi-Timeframe',{route:'technicals',panel:'layouts',frame:'daily'}],
 ['Market Rotation',{route:'rotation'}],
 ['Market Breadth',{route:'market-breadth'}],
 ['Signal Research',{route:'technicals',panel:'validation',frame:'daily'}]
];
const valid=x=>x&&typeof x.name==='string'&&x.name.length<=40&&typeof x.hash==='string'&&/^#(?:technicals|watch-quotes|benchmark|market-breadth|trade-planner|scenarios|portfolio-risk|strategy-backtest|strategy-builder|rotation|connections|insider|money-flow|derivatives|compounders|trade-intelligence|singularity)(?:\?|$)/.test(x.hash);
const read=()=>{try{const v=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(v)?v.filter(valid).slice(0,16):[]}catch{return[]}};
export function workspaceMenu(host,symbol){
 if(!host)return;
 const detail=document.createElement('details');
 detail.className='chart-tool-menu terminal-workspaces';
 host.append(detail);
 function render(){
  const saved=read();
  detail.innerHTML='<summary>Workspaces</summary><div>'+presets.map(([label,value])=>'<button type="button" data-preset="'+value.route+':'+(value.panel||'')+'">'+esc(label)+'</button>').join('')+
   (saved.length?'<hr>'+saved.map((x,i)=>'<div class="workspace-saved"><button type="button" data-restore="'+i+'">'+esc(x.name)+'</button><button type="button" data-delete="'+i+'" aria-label="Delete '+esc(x.name)+'">×</button></div>').join(''):'')+
   '<form><label>Save current view<input name="name" maxlength="40" required></label><button>Save layout</button><small role="status"></small></form></div>';
  detail.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{
   const [route,panel]=b.dataset.preset.split(':');detail.open=false;
   location.hash='#'+route+(panel?'?'+new URLSearchParams({symbol,frame:'daily',panel}):'');
  });
  detail.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>{
   const row=saved[Number(b.dataset.restore)];if(!row)return;
   for(const [k,v] of Object.entries(row.indicators||{}))if(/^aether:chart-template(?::(?:daily|weekly|monthly|semiannual|m(?:5|10|15|20|30)|h[14]))?$/.test(k)&&typeof v==='string')try{localStorage.setItem(k,v)}catch{}
   detail.open=false;
   if(location.hash===row.hash)window.dispatchEvent(new Event('hashchange'));else location.hash=row.hash;
  });
  detail.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{
   const row=saved[Number(b.dataset.delete)];
   if(!row)return;
   try{localStorage.setItem(key,JSON.stringify(saved.filter(x=>x!==row)));render()}catch{detail.querySelector('small').textContent='Could not remove this saved view.'}
  });
  detail.querySelector('form').onsubmit=event=>{
   event.preventDefault();const form=event.currentTarget,name=String(new FormData(form).get('name')||'').trim();
   if(!name)return;
   const row={name,hash:location.hash||'#technicals?symbol='+encodeURIComponent(symbol),indicators:{}};
   if(!valid(row)){form.querySelector('small').textContent='This route cannot be saved as a layout.';return}
   try{
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k==='aether:chart-template'||k.startsWith('aether:chart-template:'))row.indicators[k]=localStorage.getItem(k)}
    localStorage.setItem(key,JSON.stringify([row,...saved.filter(x=>x.name!==name)].slice(0,16)));render();detail.querySelector('small').textContent='Saved in this browser.';
   }catch{form.querySelector('small').textContent='Could not save this layout.'}
  };
 }
 render();
 const outside=event=>{if(detail.open&&!detail.contains(event.target))detail.open=false};
 const shortcut=event=>{
  if(event.key==='Escape'&&detail.open){event.preventDefault();detail.open=false;detail.querySelector('summary')?.focus();return}
  if(!event.altKey||event.ctrlKey||event.metaKey||event.key.toLowerCase()!=='w'||event.target.closest?.('input,textarea,select,dialog,[contenteditable]'))return;
  event.preventDefault();detail.open=!detail.open;
  if(detail.open)detail.querySelector('[data-preset]')?.focus();
  else detail.querySelector('summary')?.focus();
 };
 document.addEventListener('pointerdown',outside);
 document.addEventListener('keydown',shortcut);
 return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',shortcut)};
}
export function reportTiming(sample){
 const p=globalThis.equoraTerminalMetrics||=([]);
 p.push(sample);if(p.length>24)p.shift();
}
export function diagnostics(host){
 const p=globalThis.equoraTerminalMetrics||[];
 const last=p.at(-1);
 host.innerHTML='<details class="chart-data-status"><summary>Chart diagnostics</summary>'+
  (last?'<p>'+esc(last.symbol)+' · '+esc(last.frame)+' · '+last.bars+' candles · computation '+num(last.compute,1)+' ms · first paint '+num(last.paint,1)+' ms · '+esc(time(new Date(last.at).toISOString()))+'</p>':'<p>Open a chart to collect a local timing sample.</p>')+
  '<p>Measurements are from this browser session. See each chart’s data status for source, coverage, freshness and validation. This diagnostic does not expose broker credentials.</p></details>';
}
