import * as U from '/ui.js';
import * as D from '/data.js';
export function aggregatePit(rows){
 const map=new Map();
 for(const r of rows){
  if(!r.symbol)continue;
  if(!map.has(r.symbol))map.set(r.symbol,{names:new Set(),days:new Set(),sale:false,pledge:false,acquire:false,records:[]});
  const g=map.get(r.symbol);
  g.records.push(r);
  if(r.buy>0)g.acquire=true;
  if(r.sell>0)g.sale=true;
  if(r.pledge>0)g.pledge=true;
  if(r.buy>0&&/promoter/i.test(r.role)&&r.person&&r.person!=='-'){
   g.names.add(r.person.toUpperCase().replace(/[^A-Z0-9]/g,''));
   if(r.to&&r.to!=='-')g.days.add(r.to);
  }
 }
 return map;
}
export async function mountWatch(root,ctx,pit,open){
 root.innerHTML='<div class="card pad">Checking NSE announcements and promoter filings…</div>';
 const [board,p]=await Promise.all([D.api('filing-watch').catch(()=>null),pit.catch(()=>null)]);
 if(!ctx.valid()||!root.isConnected)return;
 const groups=aggregatePit(p?.rows||[]);
 const items=board?.items||[];
 const symbols=new Set(items.map(x=>x.symbol));
 const rows=[...items];
 for(const [symbol,g] of groups){
  if(symbols.has(symbol)||!(g.names.size>=2||g.days.size>=2))continue;
  const last=g.records.find(x=>x.buy>0&&/promoter/i.test(x.role));
  rows.push({symbol,company:last.company,category:'Promoter activity',published:last.published,stamp:last.stamp,flags:[]});
 }
 rows.sort((a,b)=>b.stamp-a.stamp);
 root.innerHTML='<section class="card pad pit-desk"><div class="card-head"><h2>Filing watch</h2><a target="_blank" rel="noopener" href="https://www.nseindia.com/companies-listing/corporate-filings-announcements">NSE announcements ↗</a></div>'+
 '<p data-coverage></p><p>Public disclosures only. Look for conditions, cancellations and changes in share ownership. Same-symbol reports can be unrelated. Acquisitions can include transfers or allotments. No rally probability is implied.</p>'+
 '<div class="actions"><label>Issuer or terms<input type="search" placeholder="Symbol, client, project…"></label>'+
 '<label>Focus<select><option value="">All findings</option><option value="cluster">Multiple promoter names or dates</option><option value="both">Announcement + insider report</option><option value="risk">Terms to check</option>'+
 ['Contract','Pledge','Ownership','Warrants','Credit','Agreement'].map(k=>'<option>'+k+'</option>').join('')+
 '</select></label></div><p data-total aria-live="polite"></p><div data-table></div><div class="actions"><button data-prev>Previous</button><button data-next>Next</button></div><div data-note></div></section>';
 const el=s=>root.querySelector(s),search=el('input'),select=el('select');
 search.value=ctx.params.get('issuer')||'';
 const time=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:false});
 el('[data-coverage]').textContent=(board?(board.archive?'Archived NSE snapshot':'NSE announcements')+' · '+board.from+' – '+board.to+' · '+board.total+' records screened · latest '+time(board.latest)+' IST':'NSE announcements unavailable')+' | '+(p?.rows?.length?(p.archive?'Archived insider feed':'Insider feed')+' · latest '+p.rows[0].published+' IST':'Insider feed unavailable');
 let page=0;
 function render(){
  const query=search.value.trim().toLowerCase(),mode=select.value;
  const found=rows.filter(x=>{
   const g=groups.get(x.symbol);
   const matches=!mode||mode===x.category||mode==='cluster'&&(g?.names.size>=2||g?.days.size>=2)||mode==='both'&&g&&x.url||mode==='risk'&&x.flags.length;
   return matches&&[x.symbol,x.company,x.title,x.note,x.summary,...x.flags,...(g?.records||[]).map(r=>r.person)].join(' ').toLowerCase().includes(query);
  });
  const slice=found.slice(page*12,page*12+12);
  el('[data-total]').textContent=found.length+' findings · '+new Set(found.map(x=>x.symbol)).size+' issuers · Page '+(page+1)+' of '+Math.max(1,Math.ceil(found.length/12));
  el('[data-prev]').disabled=!page;el('[data-next]').disabled=page*12+12>=found.length;
  el('[data-table]').innerHTML=slice.length?U.table(['Inspect','Type','Check first','Promoter acquirers','Other activity','Published IST'],slice.map((x,i)=>{
   const g=groups.get(x.symbol);
   return [U.raw('<button data-item="'+i+'">'+U.esc(x.symbol)+'</button>'),x.category,x.flags[0]||'Read filing',g?.names.size||'—',g?[g.acquire?'Acquisition':'',g.sale?'Disposal':'',g.pledge?'Pledge':''].filter(Boolean).join(' · '):'—',x.published];
  })):U.empty('No matching findings in available reports.');
  function show(x){
   const g=groups.get(x.symbol);
   el('[data-note]').innerHTML=x?'<h3>'+U.esc(x.symbol)+' · '+U.esc(x.company)+'</h3>'+
   (x.flags.length?'<p><strong>'+U.esc(x.flags.join(' · '))+'</strong></p>':'')+
   (x.url?'<p>'+U.esc(x.title)+' · '+U.esc(x.note)+'</p>'+(x.summary?'<p class="small muted">NSE feed summary excerpt · '+U.esc(x.summary)+'</p>':'')+
   '<p>Flags use keywords in exchange metadata. Verify the full terms, counterparty, effective date and revisions in the attachment.</p>':'')+
   (g?'<p>Insider window · '+U.esc(p.from)+' – '+U.esc(p.to)+' · '+g.names.size+' distinct promoter acquisition names · '+g.days.size+' reported acquisition end dates · '+g.records.length+' total equity reports. Repeated names or dates may reflect related filings.</p>':'<p>No linked insider record in available data. Coverage may be incomplete.</p>')+
   '<div class="actions">'+(x.url?'<a class="button" href="'+U.esc(x.url)+'" target="_blank" rel="noopener noreferrer">Original NSE filing ↗</a>':'')+
   (g?'<button data-check>Inspect insider records</button>':'')+'<a href="#business?symbol='+encodeURIComponent(x.symbol)+'">Filings</a><a href="#technicals?symbol='+encodeURIComponent(x.symbol)+'">Chart</a></div>':'';
   if(el('[data-check]'))el('[data-check]').onclick=()=>open(x.symbol);
  }
  show(slice[0]);
  el('[data-table]').onclick=e=>{const b=e.target.closest('[data-item]');if(b){show(slice[Number(b.dataset.item)]);el('[data-note]').scrollIntoView({block:'nearest'})}};
 }
 search.oninput=select.onchange=()=>{page=0;render()};
 el('[data-prev]').onclick=()=>{page--;render()};el('[data-next]').onclick=()=>{page++;render()};render();
}