import * as D from '/data.js';
import * as U from '/ui.js';
import {byClient} from '/deal-math.js';
const fmt=(n,d=0)=>n==null?'—':n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const stamp=s=>s.split('-').reverse().join('-');
export async function dealDesk(ctx){
 const root=ctx.root;
 root.innerHTML=U.head('Client deals','NSE · Reported bulk and block transactions','<a class="button" href="#money-flow?issuer=">Insider filings</a>')+
 `<section class="client-desk"><div class="deal-filter">
 <label>Stock<input type="search" list="deal-symbols" data-sym autocomplete="off" placeholder="Symbol or company"></label><datalist id="deal-symbols"></datalist>
 <button data-all>All stocks</button><label>Client<input type="search" data-who placeholder="All clients"></label>
 <label>NSE report<select data-kind><option value="bulk">Bulk deals</option><option value="block">Block deals</option></select></label>
 <label>Period<select data-period><option value="30">30 calendar days</option><option value="7">7 calendar days</option><option value="1">Latest report day</option></select></label>
 <label>Net shares<select data-net><option value="">All clients</option><option value="1">Net buyers</option><option value="-1">Net sellers</option><option value="0">Balanced</option></select></label>
 <label>Sort by<select data-sort><option value="buy">Most bought</option><option value="sell">Most sold</option><option value="net">Highest net</option><option value="lowest">Lowest net</option><option value="last">Most recent</option></select></label></div>
 <div class="deal-dates" role="status"></div>
 <p>Net shares = disclosed buys − sales in this window. Actual holdings are unknown. Average prices are quantity weighted. Select a client to inspect individual records.</p>
 <div data-totals></div><div data-ledger></div>
 <div class="deal-pager"><button data-prev>Previous</button><span></span><button data-next>Next</button></div>
 <div data-detail></div></section>`;
 const el=s=>root.querySelector(s),sym=el('[data-sym]'),who=el('[data-who]'),kind=el('[data-kind]'),period=el('[data-period]'),net=el('[data-net]'),sort=el('[data-sort]');
 let report,page=0,selected='',revision=0;
 sym.value=ctx.params.get('symbol')||'';
 if(ctx.params.get('kind')==='block')kind.value='block';
 const sources=new Map();
 function render(){
  if(!report)return;
  const q=sym.value.trim().toUpperCase(),c=who.value.trim().toUpperCase();
  const end=+period.value===1?report.day:report.to;
  const start=new Date(Date.parse(end)-(+period.value-1)*86400000).toISOString().slice(0,10);
  const exact=report.rows.some(r=>r[1]===q);
  const rows=report.rows.filter(r=>r[0]>=start&&r[0]<=end&&(exact?r[1]===q:r[1].includes(q)||r[2].toUpperCase().includes(q))&&r[3].toUpperCase().includes(c));
  const groups=byClient(rows).filter(g=>!net.value||Math.sign(g.net)===Number(net.value)).sort((a,b)=>(sort.value==='last'?b.last.localeCompare(a.last):sort.value==='lowest'?a.net-b.net:b[sort.value]-a[sort.value])||a.client.localeCompare(b.client));
  const url='https://www.nseindia.com/api/historicalOR/bulk-block-short-deals?optionType='+kind.value+'_deals&from='+stamp(report.from)+'&to='+stamp(report.to)+'&csv=true';
  el('.deal-dates').innerHTML='<b>'+start+' → '+end+'</b> · Latest NSE record '+report.day+(report.to<report.target?' · Archived window · Latest refresh unavailable':'')+' · <a target="_blank" rel="noopener" href="'+url+'">NSE CSV ↗</a>';
  el('[data-totals]').textContent=(exact?rows[0]?.[2]||q:'All matches')+'  /  '+fmt(groups.length)+' client–stock pairs  /  '+fmt(groups.reduce((n,g)=>n+g.trades.length,0))+' reported deals';
  const list=groups.slice(page*25,page*25+25);
  const head=['Client',...exact?[]:['Stock'],'Deals','Bought','Sold','Net shares','Sold % of bought','Avg buy ₹','Avg sell ₹','First deal','Last deal'];
  el('[data-ledger]').innerHTML=list.length?U.table(head,list.map((g,i)=>[
   U.raw('<button data-pair="'+i+'" data-sign="'+Math.sign(g.net)+'" aria-pressed="'+(g.key===selected)+'">'+U.esc(g.client)+'</button>'),...exact?[]:[g.symbol],
   g.trades.length,fmt(g.buy),fmt(g.sell),(g.net>=0?'+':'')+fmt(g.net),fmt(g.ratio,2),fmt(g.buyPrice,2),fmt(g.sellPrice,2),g.first,g.last
  ])):U.empty('No matching reports. Clear the stock or client filter to broaden the search.');
  el('.deal-pager span').textContent=(list.length?page*25+1:0)+'–'+(page*25+list.length)+' of '+groups.length;
  el('[data-prev]').disabled=!page;el('[data-next]').disabled=(page+1)*25>=groups.length;
  const detail=el('[data-detail]');
  detail.innerHTML='';
  function inspect(g){
   selected=g.key;
   for(const b of root.querySelectorAll('[data-pair]'))b.setAttribute('aria-pressed',String(list[+b.dataset.pair]===g));
   detail.innerHTML='<div class="deal-dates"><b>'+U.esc(g.client)+'</b> · '+U.esc(g.symbol)+' · <a href="#technicals?symbol='+encodeURIComponent(g.symbol)+'">Chart ↗</a> · <a href="#money-flow?issuer='+encodeURIComponent(g.symbol)+'">Insider filings ↗</a></div>'+U.table(['Date','Side','Shares','Reported price ₹','Approx. value ₹'],g.trades.map(r=>[r[0],r[4],fmt(r[5]),fmt(r[6],2),fmt(r[5]*r[6],2)]));
  }
  el('[data-ledger]').onclick=e=>{const b=e.target.closest('tr')?.querySelector('[data-pair]');if(b)inspect(list[+b.dataset.pair])};
  const current=list.find(g=>g.key===selected);if(current)inspect(current);
 }
 async function load(){
  const id=++revision,k=kind.value;page=0;report=null;selected='';
  for(const s of ['[data-ledger]','[data-totals]','[data-detail]','.deal-pager span','#deal-symbols'])el(s).innerHTML='';
  el('[data-prev]').disabled=el('[data-next]').disabled=true;
  el('.deal-dates').textContent='Loading NSE '+k+' records…';
  try{
   const data=sources.get(k)||await D.api('client-deals?kind='+k);
   if(!ctx.valid()||id!==revision)return;
   sources.set(k,data);report=data;
   el('#deal-symbols').innerHTML=[...new Map(data.rows.map(r=>[r[1],r[2]]))].sort().map(([s,name])=>'<option value="'+U.esc(s)+'">'+U.esc(name)+'</option>').join('');
   render();
  }catch(e){if(ctx.valid()&&id===revision)el('.deal-dates').innerHTML=U.error(e)}
 }
 for(const input of [sym,who,period,net,sort])input.oninput=()=>{page=0;render()};
 el('[data-all]').onclick=()=>{sym.value='';page=0;render()};
 kind.onchange=()=>{if(!ctx.params.has('symbol'))sym.value='';void load()};
 el('[data-prev]').onclick=()=>{page--;render()};el('[data-next]').onclick=()=>{page++;render()};
 await load();
}
