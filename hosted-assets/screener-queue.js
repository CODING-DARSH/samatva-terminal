import * as U from '/ui.js';
import * as D from '/data.js';
import {planStatus,readLinkedPlan,validatePlan} from './leading-edge-plan.js';

const key='equora:chart-queue:v1',limit=100;
const planKey='equora:leading-edge-plans:v1';
const e=U.esc;
function splitLine(line,delimiter){
 const cells=[];let cell='',quoted=false;
 for(let i=0;i<line.length;i++){
  const char=line[i];
  if(char==='"'){
   if(quoted&&line[i+1]==='"'){cell+='"';i++}
   else quoted=!quoted;
  }else if(char===delimiter&&!quoted){cells.push(cell.trim());cell=''}
  else cell+=char;
 }
 cells.push(cell.trim());
 return cells;
}
const normalize=value=>value.trim().toUpperCase().replace(/^NSE\s*:\s*/,'').replace(/(?:-EQ|\.NS)$/,'');
const valid=value=>/^[A-Z0-9][A-Z0-9&._-]{0,59}$/.test(value);
export function readQueue(){
 try{const list=JSON.parse(localStorage.getItem(key));return Array.isArray(list)?list.filter(value=>typeof value==='string'&&valid(value)).slice(0,limit):[]}
 catch{return []}
}
export function queueSymbols(symbols){
 const additions=[...new Set(symbols.filter(symbol=>typeof symbol==='string'&&valid(symbol)))];
 if(!additions.length)return null;
 localStorage.setItem(key,JSON.stringify([...new Set([...additions,...readQueue()])].slice(0,limit)));
 return additions[0];
}
export function parseQueue(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(line=>line.trim());
 const labels=['symbol','stocksymbol','ticker','tickersymbol','nsesymbol','tradingsymbol','nseticker','nsecode'];
 const columns=[',','\t',';'].map(delimiter=>({delimiter,index:splitLine(lines[0]||'',delimiter).findIndex(cell=>labels.includes(cell.toLowerCase().replace(/[^a-z]/g,'')))}));
 const header=columns.find(column=>column.index>=0);
 const cells=header?lines.slice(1).map(line=>splitLine(line,header.delimiter)[header.index]||''):lines.flatMap(line=>line.split(/[,;\t\s]+/));
 const entries=cells.map(normalize).filter(Boolean),symbols=[...new Set(entries.filter(valid))];
 const plans={};
 if(header){
  const names=splitLine(lines[0],header.delimiter);
  if(names.includes('LeadingEdgeAsOf')&&names.includes('LeadingEdgeKind')){
   for(const line of lines.slice(1)){
    const fields=splitLine(line,header.delimiter);
    const row=Object.fromEntries(names.map((name,i)=>[name,fields[i]]));
    const symbol=normalize(fields[header.index]||'');
    if(!valid(symbol)||Object.hasOwn(plans,symbol))continue;
    const plan=validatePlan({symbol,asOf:row.LeadingEdgeAsOf,kind:row.LeadingEdgeKind,close:Number(row.Close),
      opening:row.Opening,low:Number(row.EntryLow),cap:Number(row.EntryCap),stop:Number(row.Stop),
      target:Number(row.Target),reason:row.Reason},symbol);
    if(plan)plans[symbol]=plan;
   }
  }
 }
 return {symbols:symbols.slice(0,limit),plans,invalid:entries.filter(value=>!valid(value)).length,overflow:Math.max(0,symbols.length-limit)};
}

function savedPlan(symbol){
 try{
  const plans=JSON.parse(localStorage.getItem(planKey)||'{}');
  return Object.hasOwn(plans,symbol)?validatePlan(plans[symbol],symbol):null;
 }catch{return null}
}

function showPlan(plan){
 const inr=value=>'₹'+value.toLocaleString('en-IN',{maximumFractionDigits:2});
 const levels=plan.kind==='watch'?[
  ['Breakout trigger',inr(plan.trigger)],['Base floor',inr(plan.stop)]
 ]:[[plan.position==='ABOVE RANGE'?'Future pullback range':'Entry range',inr(plan.low)+'–'+inr(plan.cap)],['Stop',inr(plan.stop)],
    ['Target',inr(plan.target)],['Net reward / risk',plan.netR.toFixed(2)+'R']];
 if(plan.kind==='conditional')levels.push(['Trigger',inr(plan.trigger)],['Review session',plan.nextSession]);
 if(plan.costPerSide===.0035)levels.push(['Cost limit','0.35% per side'],['At 0.50% per side',plan.stressNetR.toFixed(2)+'R']);
 if(plan.resistance)levels.push(['Observed resistance',inr(plan.resistance)+(plan.resistanceDate?' · '+plan.resistanceDate:'')]);
 return '<section class="leading-edge-plan" aria-label="Leading Edge plan"><h2>Leading Edge · '+e(planStatus(plan))+'</h2>'+
  '<p>NSE close '+e(plan.asOf)+' · '+e(inr(plan.close))+'</p><dl>'+
  levels.map(([label,value])=>'<div><dt>'+e(label)+'</dt><dd>'+e(value)+'</dd></div>').join('')+
  '</dl><p>'+e(plan.reason)+'</p>'+(plan.stopBasis?'<p>'+e(plan.stopBasis)+'</p>':'')+'</section>';
}

export function chartQueue(host,symbol){
 const list=readQueue(),index=list.indexOf(symbol);
 const params=new URLSearchParams(location.hash.split('?')[1]||'');
 const plan=readLinkedPlan(params,symbol)||savedPlan(symbol);
 function link(value){
  const next=new URLSearchParams(params);
  next.set('symbol',value);next.delete('anchor');next.delete('asOf');next.delete('le');
  return '#technicals?'+next;
 }
 host.innerHTML='<div class="queue-controls"><button id="queue-import"><span class="queue-lbl-wide">Screener </span>Queue'+(list.length?' · '+list.length:'')+'</button>'+
  (list.length?'<a class="button" href="'+e(link(index>0?list[index-1]:list[0]))+'" '+(index===0?'hidden':'')+' aria-label="Previous queued chart">←</a>'+
   '<label class="queue-select"><span>'+String(index>=0?index+1:0)+' / '+list.length+'</span><select aria-label="Queued symbol"><option value="">Choose stock</option>'+list.map(value=>'<option '+(value===symbol?'selected':'')+'>'+e(value)+'</option>').join('')+'</select></label>'+
   (index<list.length-1?'<a class="button" href="'+e(link(list[index+1]))+'" aria-label="Next queued chart">→</a>':''):'')+
  '<button type="button" id="chart-pin"></button></div>'+(plan?showPlan(plan):'')+
  '<dialog class="queue-dialog" aria-labelledby="queue-title"><div class="queue-dialog-heading"><h2 id="queue-title">Screener queue</h2><button type="button" id="queue-close" aria-label="Close screener queue">×</button></div>'+
   '<p>Paste NSE symbols or upload a screener CSV. Leading Edge exports preserve the selection order and include the saved plan for each symbol.</p>'+
   '<form id="queue-form" class="queue-form"><label>Symbols or CSV<textarea name="symbols" rows="6" maxlength="100000" placeholder="RELIANCE, TCS, GLAND"></textarea></label>'+
   '<label>Upload CSV<input type="file" name="upload" accept=".csv,.tsv,.txt,text/csv"></label><div class="actions"><button class="primary">Save & open first chart</button><button id="queue-clear" type="button">Clear queue</button></div></form><p id="queue-status" role="status"></p></dialog>';
 const dialog=host.querySelector('dialog'),form=host.querySelector('#queue-form'),status=host.querySelector('#queue-status'),pin=host.querySelector('#chart-pin');
 function mark(){
  const saved=D.workspace.watchlist.includes(symbol);
  pin.textContent=saved?'★ Watching':'☆ Watch';
  pin.setAttribute('aria-pressed',String(saved));
 }
 mark();
 pin.onclick=async()=>{pin.disabled=true;try{await D.refreshWorkspace();await D.pin(symbol);mark()}catch(err){U.toast(err.message)}finally{pin.disabled=false}};
 host.querySelector('#queue-import').onclick=()=>{form.elements.symbols.value=readQueue().join('\n');dialog.showModal()};
 host.querySelector('#queue-close').onclick=()=>dialog.close();
 const select=host.querySelector('select');
 if(select)select.onchange=()=>{if(select.value)location.hash=link(select.value)};
 form.elements.upload.onchange=async()=>{
  const file=form.elements.upload.files[0];
  if(!file)return;
  if(file.size>100000){status.textContent='Use a file up to 100 KB.';return}
  try{form.elements.symbols.value=await file.text();status.textContent='Ready to import '+file.name+'.'}catch{status.textContent='The file could not be read.'}
 };
 host.querySelector('#queue-clear').onclick=async()=>{
  dialog.close();
  if(!await U.confirmChange('Clear the screener queue?','This removes the imported symbols from the queue.')){dialog.showModal();return}
  try{localStorage.removeItem(key);localStorage.removeItem(planKey);chartQueue(host,symbol);host.querySelector('#queue-import').focus()}catch(err){U.toast(err.message)}
 };
 form.onsubmit=event=>{
  event.preventDefault();
  const result=parseQueue(form.elements.symbols.value);
  if(!result.symbols.length){status.textContent='No recognizable NSE symbols found.';return}
  try{
   localStorage.setItem(planKey,JSON.stringify(Object.fromEntries(result.symbols.filter(s=>Object.hasOwn(result.plans,s)).map(s=>[s,result.plans[s]]))));
   localStorage.setItem(key,JSON.stringify(result.symbols));dialog.close();
   U.toast(result.symbols.length+' symbols queued.'+(result.invalid||result.overflow?' '+(result.invalid+result.overflow)+' entries skipped.':''));
   const next=link(result.symbols[0]);
   if(location.hash===next){chartQueue(host,symbol);host.querySelector('#queue-import').focus()}else location.hash=next;
  }catch(err){status.textContent=err.message}
 };
}
