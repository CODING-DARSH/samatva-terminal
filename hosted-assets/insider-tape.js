import {mountWatch} from './filing-watch.js';
import * as U from '/ui.js';
import * as D from '/data.js';
export async function insiders(root,ctx){
 root.innerHTML='<div data-watch></div><div data-pit></div>';
 const host=root.querySelector('[data-pit]');
 const pit=D.api('pit-equity');
 void mountWatch(root.querySelector('[data-watch]'),ctx,pit,issuer=>{
  const search=host.querySelector('input');
  if(!search)return;
  search.value=issuer;
  for(const sel of host.querySelectorAll('select'))sel.selectedIndex=0;
  search.dispatchEvent(new Event('input',{bubbles:true}));
  host.scrollIntoView({block:'start'});
 });
 host.innerHTML=U.loading('Reading public NSE disclosures…');
 try{
  const d=await pit;
  if(!ctx.valid())return;
  const source='https://www.nseindia.com/api/corporate-IT-PIT-Annual?from_date='+d.from.split('-').reverse().join('-')+'&to_date='+d.to.split('-').reverse().join('-');
  host.innerHTML=`<div class="card pad pit-desk"><div class="card-head"><h2>Insider disclosures · NSE equity</h2><a target="_blank" rel="noopener" href="${source}">NSE records ↗</a></div>
  <p role="status"><b>${d.archive?'Archived snapshot':'Exchange report'} · Latest publication ${U.esc(d.rows[0].published)} IST</b> · Requested ${d.from} – ${d.to}</p>
  <p>Published filings can lag transactions. The feed does not identify open-market trades. Pledges are separate from sales. Missing reports do not establish inactivity.</p>
  <div class="actions"><label>Company, symbol or person<input type="search" placeholder="Search reports"></label>
  <label>Activity<select data-act><option value="">All activity</option><option value="buy">Acquisitions</option><option value="sell">Disposals</option><option value="pledge">Pledges</option></select></label>
  <label>Reported role<select data-role><option value="">All roles</option>${[...new Set(d.rows.map(x=>x.role).filter(Boolean))].sort().map(x=>'<option>'+U.esc(x)+'</option>').join('')}</select></label>
  <label>Order<select data-rank><option value="stamp">Latest publication</option><option value="bValue">Acquired value</option><option value="sValue">Disposed value</option><option value="pledge">Pledged shares</option></select></label></div>
  <p data-count aria-live="polite"></p><div data-results></div><div class="actions"><button data-back>Previous</button><button data-more>Next</button></div></div>`;
  const get=s=>host.querySelector(s),search=get('input');
  search.value=ctx.params.get('issuer')||'';
  let page=0;
  const qty=(v,t)=>v?U.raw('<span class="'+t+'">'+U.num(v,0)+'</span>'):v===0?'0':'—';
  const val=v=>v==null?'—':U.num(v/100000,2);
  function render(){
   const query=search.value.trim().toLowerCase(),act=get('[data-act]').value,role=get('[data-role]').value,key=get('[data-rank]').value;
   const rows=d.rows.filter(r=>(!act||r[act]>0)&&(!role||role===r.role)&&[r.company,r.symbol,r.person].some(x=>x.toLowerCase().includes(query))).sort((a,b)=>b[key]-a[key]);
   const from=page*25;
   get('[data-count]').textContent=(rows.length?from+1:0)+'–'+Math.min(rows.length,from+25)+' of '+rows.length+' reports · '+new Set(rows.map(x=>x.company)).size+' companies · '+d.repeats+' identical repeats suppressed';
   get('[data-results]').innerHTML=rows.length?U.table(['Issuer','Published IST','Person','Role','Acquired','Disposed','Pledged','Buy ₹ lakh','Sell ₹ lakh','Transaction dates'],rows.slice(from,from+25).map(r=>[
    r.symbol?U.raw('<a href="#technicals?symbol='+encodeURIComponent(r.symbol)+'" title="'+U.esc(r.company)+'">'+U.esc(r.symbol)+'</a>'):r.company,r.published,r.person,r.role,qty(r.buy,'positive'),qty(r.sell,'negative'),qty(r.pledge,''),val(r.bValue),val(r.sValue),r.from===r.to?r.from:[r.from,r.to].join(' – ')
   ])):U.empty('No matching disclosure in this report window.');
   get('[data-back]').disabled=!page;get('[data-more]').disabled=from+25>=rows.length;
  }
  host.oninput=()=>{page=0;render()};
  get('[data-back]').onclick=()=>{page--;render()};get('[data-more]').onclick=()=>{page++;render()};render();
 }catch(e){host.innerHTML=U.error(e)}
}
