import {watchTraces} from './watch-traces.js'
import {verifiedQuote} from './desk-quality.js';
import * as D from '/data.js';
import * as U from '/ui.js';
import {attachPriceStudy} from '/market-desk.js';
export function quoteDesk(ctx,compare){
 const latest=new Map();
 const params=new URLSearchParams(location.hash.split('?')[1]||'');
 const fromUrl=(params.get('symbols')||'').toUpperCase().split(',').map(x=>x.trim()).filter(s=>/^[A-Z0-9&.-]{1,40}$/.test(s));
 const initial=fromUrl.length?fromUrl:compare?['RELIANCE','HDFCBANK','TCS']:D.workspace?.watchlist||[];
 const title=compare?'Benchmark comparison':'Watchlist';
 const subtitle=compare?'Session returns against Nifty 50. Excess return is shown for quotes observed within two minutes of each other.':'Quotes refresh every 30 seconds. Open Chart beside any stock for the full chart.';
 ctx.root.innerHTML=U.head(title,subtitle)+
  '<div class="folio-quote-layout"><div class="workbench-watchlist"><div class="workbench-watchlist-controls">'+
  '<label>Find in list <input type="search" data-watch-filter placeholder="Filter symbols"></label>'+
  '<button type="button" data-watch-refresh>Refresh quotes</button>'+
  '<a class="button" href="#conviction?view=leading">Basket risk ↗</a>'+
  '<details class="workbench-watchlist-editor"><summary>Edit symbols</summary>'+
  '<form class="actions"><label>NSE symbols, separated by commas<input name="symbols" maxlength="400" required></label>'+
  '<button>Show quotes</button></form></details></div><div data-quotes></div></div><aside class="price-study" aria-label="Selected stock history" hidden></aside></div>';
 const form=ctx.root.querySelector('form'),out=ctx.root.querySelector('[data-quotes]');
 const filter=ctx.root.querySelector('[data-watch-filter]');
 const refresh=ctx.root.querySelector('[data-watch-refresh]');
 let renderedRows=[],benchmarkNote='';
 const study=ctx.root.querySelector('.price-study');
 const mobile=matchMedia('(max-width:899px)');
 let selected='',showStock;
 const resize=()=>{selectStock(names.includes(selected)?selected:names[0]);paint()};
 mobile.addEventListener('change',resize);
 ctx.cleanup(()=>mobile.removeEventListener('change',resize));
 function selectStock(name){
  if(compare||!name||mobile.matches){study.hidden=true;selected='';return;}
  study.hidden=false;
  if(selected===name)return;
  selected=name;
  if(showStock)showStock(name);else showStock=attachPriceStudy(study,ctx,name);
 }
 out.onclick=event=>{
  const button=event.target.closest('[data-inspect-stock]');
  if(button&&mobile.matches){location.hash='technicals?'+new URLSearchParams({symbol:button.dataset.inspectStock});return}
  if(button){selectStock(button.dataset.inspectStock);for(const b of out.querySelectorAll('[data-inspect-stock]'))b.setAttribute('aria-pressed',String(b===button));}
 };
 const trace=watchTraces(ctx,out)
 function paint(){
  const query=filter.value.trim().toUpperCase();
  const rows=renderedRows.filter(row=>row.symbol.includes(query));
  if(!compare){
   out.innerHTML=rows.length?rows.map(({symbol,quote:q})=>'<div class="watch-row"><button type="button" class="quote-pick" data-inspect-stock="'+U.esc(symbol)+'" aria-pressed="'+(selected===symbol)+'"><span><strong>'+U.esc(symbol)+'</strong><span data-trace="'+U.esc(symbol)+'"></span><small>'+U.esc((q?.stale?'Cached':q?.sessionDate?'NSE cash close':U.quoteState(q).label))+'</small></span><span><strong>'+U.money(q?.price)+'</strong><small class="'+U.tone(q?.pct)+'">'+U.pct(q?.pct)+'</small></span><time>'+U.esc(q?.sessionDate||U.time(q?.timestamp))+'</time></button><a class="watch-chart" aria-label="Open '+U.esc(symbol)+' chart" href="#technicals?symbol='+encodeURIComponent(symbol)+'">Chart ↗</a></div>').join(''):U.empty('No symbols match this filter.');
   trace();return;
  }
  out.innerHTML=benchmarkNote+(rows.length?U.table(
   ['Stock','Price','Session change',...(compare?['Excess vs Nifty 50']:[]),'Exchange time','Quote status'],
   rows.map(row=>row.cells)
  ):U.empty('No symbols match this filter.'));
 }
 filter.oninput=()=>{if(renderedRows.length)paint();};
 refresh.onclick=()=>load();
 form.elements.symbols.value=initial.join(', ');
 let names=initial.slice(0,30),revision=0,custom=fromUrl.length>0;
 async function load(){
  const id=++revision;
  selectStock(names.includes(selected)?selected:names[0]);
  if(!names.length){renderedRows=[];refresh.disabled=false;out.textContent='Edit symbols or pin a stock from its chart.';return}
  if(!compare&&(renderedRows.map(r=>r.symbol).join(',')!==names.join(','))){
   renderedRows=names.map(symbol=>({symbol,quote:null}));paint();
  }
  refresh.disabled=true;
  try{
   const list=[...new Set(compare?[...names,'NIFTY']:names)];
   const d=await D.api('quotes?'+new URLSearchParams({symbols:list.join(',')}));
   if(!ctx.valid()||id!==revision)return;
   const read=name=>{const q=verifiedQuote(d?.results?.[name],name,latest.get(name));if(q)latest.set(name,q);return q};
   const b=compare?read('NIFTY'):null,rows=names.map(name=>{
    const q=read(name),t=Date.parse(q?.timestamp),bt=Date.parse(b?.timestamp);
    const match=compare&&!q?.stale&&!b?.stale&&Number.isFinite(t)&&Number.isFinite(bt)&&Math.abs(t-bt)<=120000&&new Date(t+19800000).toISOString().slice(0,10)===new Date(bt+19800000).toISOString().slice(0,10)&&Number.isFinite(q?.pct)&&Number.isFinite(b?.pct);
    return {symbol:name,quote:q,cells:[U.symLink(name),U.money(q?.price),U.pctTone(q?.pct),...(compare?[match?U.signedTone(q.pct-b.pct,' pp',2):'—']:[]),q?.sessionDate||U.time(q?.timestamp),(q?.stale?'Cached':q?.sessionDate?'NSE cash close':U.quoteState(q).label)]};
   });
   renderedRows=rows;
   benchmarkNote=compare?U.note('Nifty 50 · '+U.pct(b?.pct)+' · '+U.time(b?.timestamp)+(b?.stale?' · Cached':'')):'';
   paint();
  }catch(err){if(ctx.valid()&&id===revision){
    if(!compare){renderedRows=names.map(symbol=>({symbol,quote:null}));paint();out.insertAdjacentHTML('afterbegin',U.error(err))}
    else out.innerHTML=U.error(err)
   }}
  finally{if(ctx.valid()&&id===revision)refresh.disabled=false}
 }
 form.onsubmit=e=>{
  e.preventDefault();
  const next=[...new Set(form.elements.symbols.value.toUpperCase().split(',').map(x=>x.trim()).filter(Boolean))];
  if(!next.length||next.length>30||next.some(s=>!/^[A-Z0-9&.-]{1,40}$/.test(s))){
   out.textContent='Enter 1–30 NSE symbols separated by commas.';
   renderedRows=[];revision++;refresh.disabled=false;return;
  }
  names=next;custom=true;filter.value='';
  form.closest('details').open=false;
  form.closest('details').querySelector('summary').focus();
  const route=compare?'benchmark':'watch-quotes';
  history.replaceState(history.state,'','#'+route+'?'+new URLSearchParams({symbols:names.join(',')}));
  load();
 };
 const onWatch=()=>{if(compare||custom)return;names=(D.workspace?.watchlist||[]).slice(0,30);form.elements.symbols.value=names.join(', ');load()};
 window.addEventListener('equora-watchlist',onWatch);
 const resume=()=>{if(ctx.valid()&&!document.hidden&&!refresh.disabled)void load()};
 load();const timer=setInterval(resume,30000);document.addEventListener('visibilitychange',resume);ctx.cleanup(()=>{clearInterval(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('equora-watchlist',onWatch)});
}
