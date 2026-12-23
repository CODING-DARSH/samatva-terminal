import * as U from '/ui.js';
import * as D from '/data.js';
import indicators from '/strategy-indicators.json';

const storageKey='equora:custom-strategy:v1';
const libraryKey='equora:strategy-library:v1';
export function strategyVersions(){
 try{const entries=JSON.parse(localStorage.getItem(libraryKey)||'[]');return Array.isArray(entries)?entries:[];}catch{return [];}
}
const operators={above:'Above',below:'Below',crossesAbove:'Crosses above',crossesBelow:'Crosses below'};
const group=(mode,...conditions)=>({mode,conditions:conditions.map(([field,operator,value])=>({field,operator,value}))});
const templates={
 trend:{entry:group('all',['emaGap','crossesAbove',0]),exit:group('any',['emaGap','below',0],['positionReturn','below',-8])},
 momentum:{entry:group('all',['rsi','crossesAbove',55],['rvol','above',1.2]),exit:group('any',['rsi','below',45],['drawdown','above',8])},
 reversion:{entry:group('all',['priceZ','crossesBelow',-2],['volatility','below',50]),exit:group('any',['priceZ','above',0],['heldSessions','above',15])},
 breakout:{entry:group('all',['breakout','above',0],['volumeZ','above',1.5],['cmf','above',0]),exit:group('any',['drawdown','above',8],['smaGap','below',0])}
};
export function savedStrategy(id=new URLSearchParams(location.hash.split('?')[1]).get('version')){
 try{
  if(id)return strategyVersions().find(entry=>entry.id===id)?.strategy??null;
  const saved=strategyVersions()[0]?.strategy??JSON.parse(localStorage.getItem(storageKey)||'null');
  return ['entry','exit'].every(side=>Array.isArray(saved?.[side]?.conditions)&&saved[side].conditions.length>0)?saved:null;
 }catch{return null;}
}
const options=items=>items.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('');

export function strategyBuilder(ctx){
 const draft=savedStrategy()||templates.trend;
 ctx.root.innerHTML=U.head('Strategy Builder','Combine entry and exit conditions for a long-only daily strategy.')+
  U.card('Build a strategy','<form class="pad"><div class="actions"><label>Strategy name<input name="strategyName" maxlength="60" required value="My strategy"></label><label>Saved version<select data-version><option value="">Choose a version</option>'+strategyVersions().map(entry=>'<option value="'+U.esc(entry.id)+'">'+U.esc(entry.name)+' · v'+U.esc(entry.version)+'</option>').join('')+'</select></label><button type="button" data-load-version>Load version</button></div><div class="actions"><label>Starting template<select name="template"><option value="trend">Trend following</option><option value="momentum">Volume-backed momentum</option><option value="reversion">Z-score mean reversion</option><option value="breakout">Volume-confirmed breakout</option></select></label><button type="button" data-template>Load template</button></div>'+
   '<div class="grid g2">'+['entry','exit'].map(side=>'<fieldset data-group="'+side+'"><legend>'+side[0].toUpperCase()+side.slice(1)+' rules</legend><label>Match<select name="'+side+'"><option value="all">All conditions</option><option value="any">Any condition</option></select></label><div data-rules></div><button type="button" data-add>Add condition</button></fieldset>').join('')+'</div>'+
   '<div class="actions"><button class="primary">Save and open Backtest</button></div><p role="status"></p></form>')+
  U.card('Daily watchlist scan','<form class="pad actions" data-scan><label>Saved strategy version<select name="version" required><option value="">Choose a version</option>'+strategyVersions().map(entry=>'<option value="'+U.esc(entry.id)+'">'+U.esc(entry.name)+' · v'+U.esc(entry.version)+'</option>').join('')+'</select></label><label>Symbols (up to 8)<input name="symbols" maxlength="180" required value="'+U.esc((D.workspace.watchlist||[]).slice(0,8).join(',')||'RELIANCE,TCS,INFY')+'"></label><label>History<select name="range"><option>2y</option><option selected>5y</option><option>10y</option><option>max</option></select></label><button type="submit">Scan completed candles</button></form><div class="pad" data-scan-results role="status"></div>')+
  '<details class="card pad"><summary>Indicator definitions and execution</summary><p>Periods are completed trading bars. Breakouts, RVOL and z-score baselines exclude the signal bar. Z-scores use sample standard deviation. Annualized volatility is the standard deviation of daily log returns × √252. Mean true range uses a simple average. Chaikin Money Flow weights each bar’s close location by volume.</p><p>Crosses compare consecutive readings. Missing values cannot satisfy a condition. Position return and drawdown use closing prices after entry. The entry session counts as one held session. Rules are evaluated at the close and fill at the next available open.</p></details>';
 const form=ctx.root.querySelector('form');
 function add(section,rule){
  const list=section.querySelector('[data-rules]'),addButton=section.querySelector('[data-add]');
  if(list.children.length>=6)return;
  const row=document.createElement('div');
  row.className='actions section';
  const groups=['Trend','Momentum','Statistics','Participation',...(section.dataset.group==='exit'?['Position']:[])];
  const indicatorOptions=groups.map(category=>'<optgroup label="'+category+'">'+options(Object.entries(indicators).filter(([,spec])=>spec.group===category).map(([key,spec])=>[key,spec.label]))+'</optgroup>').join('');
  row.innerHTML='<label>Indicator<select data-field>'+indicatorOptions+'</select></label>'+
   '<label>Comparison<select data-operator>'+options(Object.entries(operators))+'</select></label>'+
   '<label data-period-label>Lookback (sessions)<input type="number" min="2" max="252" step="1" data-period></label>'+
   '<label>Threshold<input type="number" step="any" required data-threshold></label><button type="button" aria-label="Remove condition">Remove</button>';
  const field=row.querySelector('[data-field]'),operator=row.querySelector('[data-operator]');
  const period=row.querySelector('[data-period]'),threshold=row.querySelector('[data-threshold]');
  if(Object.hasOwn(indicators,rule.field))field.value=rule.field;
  if(Object.hasOwn(operators,rule.operator))operator.value=rule.operator;
  threshold.value=rule.value;
  field.onchange=()=>{
   const spec=indicators[field.value],position=spec.group==='Position';
   period.disabled=position;
   period.required=!position;
   period.closest('label').hidden=position;
   period.value=spec.period??'';
   threshold.min=spec.min;
   threshold.max=spec.max;
   for(const option of operator.options)option.disabled=position&&option.value.startsWith('crosses');
   if(operator.selectedOptions[0]?.disabled)operator.value='above';
  };
  field.onchange();
  if(!period.disabled&&rule.period!=null)period.value=rule.period;
  row.querySelector('button').onclick=()=>{if(list.children.length>1){row.remove();addButton.disabled=false;}};
  list.append(row);
  addButton.disabled=list.children.length>=6;
 }
 function load(strategy){
  for(const section of form.querySelectorAll('[data-group]')){
   const side=section.dataset.group;
   form.elements[side].value=strategy[side].mode;
   section.querySelector('[data-rules]').replaceChildren();
   strategy[side].conditions.forEach(rule=>add(section,rule));
   section.querySelector('[data-add]').onclick=()=>add(section,{field:'emaGap',operator:'above',value:0});
  }
 }
 load(draft);
 form.querySelector('[data-load-version]').onclick=()=>{
  const version=strategyVersions().find(entry=>entry.id===form.querySelector('[data-version]').value);
  if(version){form.elements.strategyName.value=version.name;load(version.strategy);}
 };
 form.querySelector('[data-template]').onclick=()=>load(templates[form.elements.template.value]);
 form.onsubmit=event=>{
  event.preventDefault();
  const strategy=Object.fromEntries([...form.querySelectorAll('[data-group]')].map(section=>[
   section.dataset.group,{mode:section.querySelector('select').value,conditions:[...section.querySelector('[data-rules]').children].map(row=>({
    field:row.querySelector('[data-field]').value,operator:row.querySelector('[data-operator]').value,value:row.querySelector('[data-threshold]').valueAsNumber,
    ...(row.querySelector('[data-period]').disabled?{}:{period:row.querySelector('[data-period]').valueAsNumber})
   }))}]));
  const name=form.elements.strategyName.value.trim();
  if(!name){form.querySelector('[role=status]').textContent='Enter a strategy name.';return;}
  try{
   const entries=strategyVersions();
   if(entries.length>=100){form.querySelector('[role=status]').textContent='This browser has reached the 100-version limit.';return;}
   const id=crypto.randomUUID();
   const version=1+Math.max(0,...entries.filter(entry=>entry.name.toLowerCase()===name.toLowerCase()).map(entry=>entry.version));
   localStorage.setItem(libraryKey,JSON.stringify([{id,name,version,strategy},...entries]));

   location.hash='#strategy-backtest?'+new URLSearchParams({strategy:'custom',version:id,symbol:D.symbolValue()});
  }
  catch{form.querySelector('[role=status]').textContent='This browser could not save the strategy.';}
 };
 const scan=ctx.root.querySelector('[data-scan]'),scanResults=ctx.root.querySelector('[data-scan-results]');
 scan.onsubmit=async event=>{
  event.preventDefault();
  const version=strategyVersions().find(entry=>entry.id===scan.elements.version.value);
  const symbols=[...new Set(scan.elements.symbols.value.toUpperCase().split(/[\s,]+/).filter(Boolean))];
  if(!version||!symbols.length||symbols.length>8){scanResults.textContent='Choose a saved version and enter 1–8 symbols.';return;}
  const button=scan.querySelector('button');
  button.disabled=true;
  scanResults.textContent='Checking completed daily candles…';
  try{
   const {results}=await D.api('strategy-scan',{method:'POST',body:{strategy:version.strategy,symbols,range:scan.elements.range.value}});
   if(!ctx.valid())return;
   scanResults.innerHTML=results.map(row=>row.error?U.note(row.symbol+' · '+row.error,true):
    U.card(row.symbol+' · '+(row.matched?'Entry rules matched':'Entry rules did not match'),
     U.table(['Condition','Latest','Threshold','Result'],row.conditions.map(rule=>[
      indicators[rule.field].label+' '+operators[rule.operator],
      U.num(rule.current)+(rule.operator.startsWith('crosses')?' (prior '+U.num(rule.previous)+')':''),U.num(rule.value),
      rule.matched===null?'Unavailable':rule.matched?'Matched':'No match'
     ])),row.date.slice(0,10)+' · '+row.basis)).join('');
  }catch(error){if(ctx.valid())scanResults.innerHTML=U.error(error);}
  finally{button.disabled=false;}
 };
}
