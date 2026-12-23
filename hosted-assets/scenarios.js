import * as U from '/ui.js';
const storageKey='equora:scenarios:v1';
export function scenarios(ctx){
 ctx.root.innerHTML=U.head('Scenario planner','Stress-test a group of equity positions at hypothetical prices.')+U.card('Portfolio stress test','<form class="pad"><label>Account equity (₹)<input name="account" type="number" min="0.01" step="any" required></label><div data-positions></div><div class="actions"><button type="button" data-add>Add position</button><button class="primary">Calculate impact</button><button type="button" data-clear>Reset</button></div></form><div class="pad" role="status"></div>');
 const form=ctx.root.querySelector('form'),list=form.querySelector('[data-positions]'),out=ctx.root.querySelector('[role=status]');
 list.insertAdjacentHTML('beforebegin','<details><summary>Market and sector shocks</summary><div class="actions"><label>Market shock (%)<input type="number" name="marketShock" min="-100" step="any" placeholder="0"></label><label>Sector to shock<input name="shockSector" maxlength="40" placeholder="e.g. Banks"></label><label>Extra sector shock (%)<input type="number" name="sectorShock" min="-100" step="any" placeholder="0"></label></div></details>');
 const shockFields=['marketShock','shockSector','sectorShock'];
 const rowFields=['stock','sector','side','qty','price','move'];
 const saveDraft=()=>{try{
  const rows=[...list.children].map(row=>Object.fromEntries(rowFields.map(key=>[key,row.querySelector('[name="'+key+'"]').value])));
  const shocks=Object.fromEntries(shockFields.map(key=>[key,form.elements[key].value]));
  localStorage.setItem(storageKey,JSON.stringify({account:form.elements.account.value,rows,...shocks}));
 }catch{}};
 function syncRemove(){const first=list.firstChild?.querySelector('button');if(first)first.disabled=list.children.length===1}
 function add(preset=null){
  const row=document.createElement('fieldset');row.className='scenario-row';
  row.innerHTML='<legend>Position</legend><label>Stock<input name="stock" maxlength="40" required></label><label>Side<select name="side"><option>Long</option><option>Short</option></select></label><label>Shares<input name="qty" type="number" min="1" step="1" required></label><label>Reference price (₹)<input name="price" type="number" min="0.01" step="any" required></label><label>Scenario move (%)<input name="move" type="number" min="-100" step="any" placeholder="0"></label><button type="button">Remove</button>';
  row.querySelector('[name="stock"]').closest('label').insertAdjacentHTML('afterend','<label>Sector<input name="sector" maxlength="40"></label>');
  if(preset){
   for(const k of rowFields)if(typeof preset[k]==='string')row.querySelector('[name="'+k+'"]').value=preset[k];
  }
  list.append(row);out.replaceChildren();
  row.querySelector('button').onclick=()=>{if(list.children.length>1){row.remove();out.replaceChildren();syncRemove();saveDraft()}};
  syncRemove();
 }
 let restored=false;
 try{
  const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
  if(saved&&typeof saved==='object'){
   if(typeof saved.account==='string')form.elements.account.value=saved.account;
   for(const key of shockFields)if(typeof saved[key]==='string')form.elements[key].value=saved[key];
   if(Array.isArray(saved.rows)&&saved.rows.length){saved.rows.slice(0,50).forEach(r=>add(r));restored=true}
  }
 }catch{}
 if(!restored)add();
 form.querySelector('[data-add]').onclick=()=>{add();saveDraft()};
 form.querySelector('[data-clear]').onclick=()=>{list.replaceChildren();form.reset();add();out.replaceChildren();try{localStorage.removeItem(storageKey)}catch{}};
 form.oninput=()=>{saveDraft();out.replaceChildren()};
 form.onsubmit=event=>{
  event.preventDefault();saveDraft();
  const account=form.elements.account.valueAsNumber;
  const market=form.elements.marketShock.valueAsNumber||0,sectorShock=form.elements.sectorShock.valueAsNumber||0;
  const selected=form.elements.shockSector.value.trim().toLowerCase();
  if(sectorShock&&!selected){out.textContent='Enter the sector the additional shock applies to.';return;}
  const rows=[...list.children].map(row=>{
   const input=k=>row.querySelector('[name="'+k+'"]'),price=input('price').valueAsNumber;
   const sector=input('sector').value.trim().toLowerCase()||'Unclassified';
   const move=(input('move').valueAsNumber||0)+market+(sector===selected?sectorShock:0);
   const exposure=price*input('qty').valueAsNumber*(input('side').value==='Short'?-1:1);
   return {symbol:input('stock').value,sector,move,price,exposure,pnl:exposure*move/100};
  });
  if(rows.some(row=>row.move< -100||!Number.isFinite(row.pnl))){out.textContent='Check the inputs. Combined shocks must keep every scenario price at or above zero.';return;}
  const gross=rows.reduce((sum,row)=>sum+Math.abs(row.exposure),0);
  const net=rows.reduce((sum,row)=>sum+row.pnl,0);
  const losses=rows.reduce((sum,row)=>sum+Math.max(0,-row.pnl),0);
  const sectors=new Map(),positions=new Map();
  for(const row of rows){
   const totals=sectors.get(row.sector)||{gross:0,net:0,pnl:0};
   totals.gross+=Math.abs(row.exposure);totals.net+=row.exposure;totals.pnl+=row.pnl;
   sectors.set(row.sector,totals);
   const symbol=row.symbol.trim().toUpperCase();
   positions.set(symbol,(positions.get(symbol)||0)+Math.abs(row.exposure));
  }
  const largest=Math.max(...positions.values());
  out.innerHTML='<h3>Combined impact · '+U.money(net)+' ('+U.pct(100*net/account)+')</h3>'+
   U.note('Gross exposure '+U.money(gross)+' · Largest stock '+U.pct(100*largest/gross)+' of gross exposure')+
   U.table(['Stock','Scenario price','Change in value','Share of gross losses'],rows.map(row=>[row.symbol,U.money(row.price*(1+row.move/100)),U.money(row.pnl),losses?U.pct(100*Math.max(0,-row.pnl)/losses):'—']))+
   U.card('Sector exposure',U.table(['Sector','Gross exposure','Share of gross','Net exposure','Scenario P&L'],[...sectors].map(([sector,totals])=>[sector,U.money(totals.gross),U.pct(100*totals.gross/gross),U.money(totals.net),U.money(totals.pnl)])))+
   U.note('Shocks add in percentage points. Sector names match your position labels. Gross loss shares exclude gains. Fees, dividends and financing are excluded.');
 };
}
