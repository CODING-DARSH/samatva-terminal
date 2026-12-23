import * as U from '/ui.js';
import * as D from '/data.js';
const storageKey='equora:trade-planner:v1';
const advancedKey='equora:trade-planner:swing:v1';
function quickSizing(ctx){
 const fields=[['capital','Available capital (₹)'],['risk','Maximum planned loss (₹)'],['entry','Entry price (₹)'],['stop','Stop price (₹)'],['target','Target price (₹)']];
 ctx.root.innerHTML=U.card('Quick position size','<form class="pad actions"><label>Direction<select name="side"><option>Long</option><option>Short</option></select></label>'+fields.map(([key,label])=>'<label>'+label+'<input type="number" required min="0.01" step="any" name="'+key+'"></label>').join('')+'<button class="primary">Calculate</button><button type="button" data-reset>Reset</button></form><div class="pad" role="status"></div>');
 const form=ctx.root.querySelector('form'),out=ctx.root.querySelector('[role=status]');
 const saveDraft=()=>{try{const data={side:form.elements.side.value};for(const [k] of fields)data[k]=form.elements[k].value;localStorage.setItem(storageKey,JSON.stringify(data))}catch{}};
 try{
  const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
  if(saved&&typeof saved==='object'){
   if(['Long','Short'].includes(saved.side))form.elements.side.value=saved.side;
   for(const [k] of fields)if(typeof saved[k]==='string')form.elements[k].value=saved[k];
  }
 }catch{}
 const calculate=()=>{
  const [capital,risk,entry,stop,target]=fields.map(([key])=>form.elements[key].valueAsNumber);
  const sign=form.elements.side.value==='Long'?1:-1,loss=sign*(entry-stop),gain=sign*(target-entry);
  if(!(loss>0&&gain>0)){out.textContent=sign===1?'Place the stop below entry and target above entry.':'Place the stop above entry and target below entry.';return}
  const qty=Math.floor(Math.min(capital/entry,risk/loss)+1e-10);
  if(!qty){out.textContent='Your capital or risk budget allows fewer than one share.';return}
  const gapFill=stop*(1-sign*.02);
  const gapLoss=qty*sign*(entry-gapFill);
  out.innerHTML=U.table(['Shares','Position value','Loss at stop','Gain at target','Reward / risk'],[[qty,U.money(qty*entry),U.money(qty*loss),U.money(qty*gain),U.num(gain/loss,2)+'×']])+
   U.note('Shares = round down the smaller of capital ÷ entry and loss budget ÷ stop distance. If the fill is 2% beyond the stop ('+U.money(gapFill)+'), modeled loss rises to '+U.money(gapLoss)+'. Excludes costs.');
 };
 form.oninput=()=>{saveDraft();out.replaceChildren()};
 form.onsubmit=e=>{e.preventDefault();saveDraft();calculate()};
 form.querySelector('[data-reset]').onclick=()=>{form.reset();out.replaceChildren();try{localStorage.removeItem(storageKey)}catch{}};
 if(fields.every(([k])=>Number.isFinite(form.elements[k].valueAsNumber)&&form.elements[k].valueAsNumber>0))calculate();
}

const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null')||{};}catch{return {};}};
const money=value=>Number.isFinite(value)?U.money(value):'Unavailable';
const prob=value=>Number.isFinite(value)?U.num(100*value,1)+'%':'Unavailable';
const span=(values,format)=>!values?'Unavailable':values[0]===values[1]?format(values[0]):values.map(format).join(' to ');
const multiple=value=>Number.isFinite(value)?U.num(value)+'×':'Unavailable';
const input=(name,label,min,max,value='',required=true,step='0.01')=>
 `<label>${label}<input type="number" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" ${required?'required':''}></label>`;

function showPlan(result){
 const data=result.provenance;
 const source=U.note([result.symbol,data.source,data.lastDate?'Through '+data.lastDate+' IST':null,data.basis,
  Number.isFinite(data.lastRawClose)?'Provider close '+money(data.lastRawClose):null].filter(Boolean).join(' · '));
 if(result.status!=='OK')return source+U.note(result.reason,true);
 const {position:p,constraints:c,evidence:e}=result;
 const warning=p.shares===0?'No whole shares meet the current limits.':p.targetProfit<=0?'At this size the target does not cover modeled fees and slippage.':null;
 const metrics=[['Maximum shares',U.num(p.shares,0)],['Net loss at stop',money(p.stopLoss)],['Net P&L at target',money(p.targetProfit)],['Net reward / risk',multiple(p.rewardRisk)]];
 const rows=[['Entry incl. slippage',money(p.effectiveEntry)],['Stop incl. slippage',money(p.effectiveStop)],['Target incl. slippage',money(p.effectiveTarget)],
  ['Cash required',money(p.capital)],['Modeled fees at stop / target',money(p.stopFees)+' / '+money(p.targetFees)],
  ['Break-even win rate if only stop or target occurs',prob(p.breakEven)],['Binding limit',c.binding],
  ['20-session average daily volume',U.num(c.advShares,0)+' shares'],['Liquidity cap',U.num(c.liquidityCap,0)+' shares'],
  ['Concentration cap for additional shares',U.num(c.concentrationCap,0)+' shares']];
 const outcomes=e.status==='HISTORICAL_SAMPLE'?U.table(['Historical measure','Observed result'],[
  ['Target reached first',span(e.targetFirstRange,prob)],['Stop reached first',span(e.stopFirstRange,prob)],
  ['Time exit',prob(e.timeExit/e.sample)],['Same-day order unknown',U.num(e.ambiguous,0)],['Open gapped through stop',U.num(e.gaps,0)],
  ['Mean net P&L across paths',span(e.meanNetPnlRange,money)],['Mean P&L in worst 5% (stop-first where ambiguous)',money(e.tailMean)]])+
  (e.tailMean==null?U.note('The tail average requires a position and at least five paths in the lower tail.'):''):
  U.note('At least 25 non-overlapping paths are required for historical outcome rates.',true);
 const maxLoss=Math.max(1,...result.stress.map(row=>row.loss));
 return source+(warning?U.note(warning,true):'')+
  '<div class="planner-metrics">'+metrics.map(([label,value])=>U.metric(label,value)).join('')+'</div>'+
  '<div class="planner-results-grid">'+U.card('Sizing and trade economics',U.table(['Measure','Scenario value'],rows),U.esc(result.tariff))+
  U.card('Gap stress',U.table(['Gap below stop','Modeled fill','Net loss'],result.stress.map(row=>[
   (c.stressCapPct===row.pct?'Sized to ':'')+row.pct+'%',money(row.fill),U.raw('<span class="'+(row.loss>c.lossBudget?'negative':'')+'">'+money(row.loss)+'</span> <meter aria-label="Relative modeled gap loss" min="0" max="'+maxLoss+'" value="'+Math.max(0,row.loss)+'"></meter>')]))+
   U.note('The loss budget is a sizing input. A larger gap or failed fill can produce a larger loss.'))+'</div>'+
  U.card('Historical paths',outcomes+U.note('Stop distance '+U.pct(100*Math.abs(p.entry-p.stop)/p.entry)+' · Yang–Zhang 21-session volatility: '+(e.annualizedVolPct==null?'Unavailable':U.num(e.annualizedVolPct)+'% annualized')+
   ' · '+result.horizon+'-session volatility scale: '+(e.scaledMovePct==null?'Unavailable':U.num(e.scaledMovePct)+'%')+'.'),e.sample+' non-overlapping paths')+
  '<details class="card"><summary>Calculation and data assumptions</summary><p>Size is the largest whole number of shares satisfying cash, the post-cost stop budget, the portfolio exposure limit, the volume cap, and the chosen gap budget if enabled. Portfolio value defaults to available cash plus this existing holding when omitted. Trading fees follow the identified NSE delivery model and entered broker assumptions. Entered prices are scenario levels. The plan assumes execution and does not validate venue ticks, price bands or order availability.</p><p>Each historical path starts at an earlier close and tests the entered percentage distances using the next '+result.horizon+' sessions. Gaps at the open are checked first. If both barriers appear inside one daily candle, both sequences are evaluated. This produces ordering bounds rather than confidence intervals. Paths use current scenario costs and the reported OHLC return basis. Historical results do not estimate the likelihood of an entry fill or predict future returns.</p></details>';
}

function swingPlan(host,ctx,valid){
 host.innerHTML=U.card('Long-only equity setup',`<form class="planner-form">
  <div class="planner-fields"><label>NSE symbol<input name="symbol" required maxlength="60" autocomplete="off"></label>
  <label>Holding period<select name="horizon"><option value="5">5 sessions</option><option value="10" selected>10 sessions</option><option value="20">20 sessions</option></select></label>
  ${input('capital','Available cash (₹)',.01,1e12)}${input('maxMonetaryLoss','Loss budget (₹)',.01,1e12)}
  ${input('entry','Entry (₹)',.01,1e8,'',true,'any')}${input('stop','Stop (₹)',.01,1e8,'',true,'any')}${input('target','Target (₹)',.01,1e8,'',true,'any')}</div>
  <details class="planner-assumptions"><summary>Portfolio limits, fees and gap budget</summary><div class="planner-fields">
  ${input('portfolioValue','Total portfolio value (₹)',.01,1e12,'',false)}${input('existingExposure','Existing holding value (₹)',0,1e12,0)}
  ${input('maxConcentrationPct','Maximum single-stock weight (%)',.01,100,25)}${input('maxAdvPct','Maximum share of daily volume (%)',.0001,100,1,true,'any')}
  ${input('slippageBps','One-way slippage (bps)',0,200,5)}${input('brokerageBps','One-way brokerage (bps)',0,200,0)}${input('dpCharge','Delivery debit fee (₹)',0,10000,15.34)}
  <label>Apply loss budget to a gap<select name="stressCapPct"><option value="0">Stop only</option><option value="2">2% below stop</option><option value="5">5% below stop</option><option value="10">10% below stop</option><option value="20">20% below stop</option></select></label></div></details>
  <div class="actions"><button class="primary">Evaluate plan</button><button type="button" data-reset>Reset</button></div></form><div data-plan-status role="status" aria-live="polite"></div>`)+
  '<div class="planner-results" data-plan-results></div>';
 const form=host.querySelector('form'),status=host.querySelector('[data-plan-status]'),output=host.querySelector('[data-plan-results]');
 const submit=form.querySelector('[type="submit"],button.primary');
 const saved=read(advancedKey),legacy=read(storageKey);
 const initial=Object.keys(saved).length?saved:legacy.side==='Long'?{capital:legacy.capital,maxMonetaryLoss:legacy.risk,entry:legacy.entry,stop:legacy.stop,target:legacy.target}:{};
 form.elements.symbol.value=new URLSearchParams(location.hash.split('?')[1]||'').get('symbol')||initial.symbol||D.symbolValue();
 for(const control of form.elements)if(control.name&&control.name!=='symbol'&&typeof initial[control.name]==='string')control.value=initial[control.name];
 const values=()=>Object.fromEntries(new FormData(form));
 let revision=0;
 function changed(){revision++;submit.disabled=false;status.replaceChildren();output.replaceChildren();}
 form.oninput=()=>{changed();try{localStorage.setItem(advancedKey,JSON.stringify(values()));}catch{}};
 form.querySelector('[data-reset]').onclick=()=>{form.reset();form.elements.symbol.value=D.symbolValue();changed();try{localStorage.removeItem(advancedKey);}catch{}};
 form.onsubmit=async event=>{
  event.preventDefault();changed();
  const id=revision,config=values();
  submit.disabled=true;status.textContent='Evaluating costs and historical paths…';
  try{
   localStorage.setItem(advancedKey,JSON.stringify(config));
  }catch{}
  try{
   const response=await D.api('trade-plan',{method:'POST',body:config});
   if(!ctx.valid()||!valid()||id!==revision)return;
   output.innerHTML=showPlan(response);
   status.textContent=response.status==='OK'?'Plan evaluated.':'Evaluation data unavailable.';
  }catch(err){if(ctx.valid()&&valid()&&id===revision)status.textContent=err.message;}
  finally{if(id===revision)submit.disabled=false;}
 };
}

export function tradePlanner(ctx){
 ctx.root.innerHTML=U.head('Trade Planner','Evaluate an NSE swing setup using costs, exposure limits, gap stress and historical price paths.')+
  '<nav class="gov-tabs" aria-label="Trade Planner views"><button type="button" data-plan-view="swing">NSE swing plan</button><button type="button" data-plan-view="quick">Quick sizing</button></nav><div data-plan-body></div>';
 const host=ctx.root.querySelector('[data-plan-body]');
 const buttons=[...ctx.root.querySelectorAll('[data-plan-view]')];
 let revision=0;
 function select(view){
  const id=++revision;
  for(const button of buttons){const active=button.dataset.planView===view;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}
  if(view==='quick')quickSizing({...ctx,root:host});
  else swingPlan(host,ctx,()=>id===revision);
 }
 for(const button of buttons)button.onclick=()=>select(button.dataset.planView);
 select('swing');
}
