import * as U from '/ui.js';

export function mountComparison(host,initial) {
  const input=host.querySelector('input');
  const results=host.querySelector('[data-results]');
  const selector=host.querySelector('select');
  const percent=v=>(v>0?'+':'')+v.toFixed(2)+'%';
  let data;
  function render(){
    if(!data)return;
    const symbols=new Set(input.value.toUpperCase().split(/[,\s]+/).filter(Boolean));
    const match=([symbol,exchange,close,day,week,month,volume,value,median])=>{
      if(symbols.size && !symbols.has(symbol) && !symbols.has(exchange.split(' ')[0]+':'+symbol))return false;
      if(selector.value==='thin')return day>=2 && value<50 && median<100;
      if(selector.value==='volume')return day>0 && volume>=2;
      if(selector.value==='pause')return month>=10 && Math.abs(week)<=3 && volume<1;
      return true;
    };
    const hits=data.rows.filter(match).sort((a,b)=>b[7]-a[7]);
    const text=hits.length+' matching listings · '+data.rows.length+' with 21 traded sessions · '+data.start+' to '+data.date;
    results.innerHTML='<p>'+U.esc(text)+'</p>'+ (hits.length?U.table(
      ['Listing','Close ₹','1 day','5 sessions','20 sessions','Volume vs median','Traded ₹ lakh','20-day median ₹ lakh','Trades','20-day range ₹','Delivery'],
      hits.slice(0,100).map(([symbol,exchange,close,day,week,month,volume,value,median,trades,high,low,delivery])=>
       [symbol+' · '+exchange,close.toFixed(2),percent(day),percent(week),percent(month),volume.toFixed(2)+'×',value,median,trades,low+' – '+high,delivery && delivery!=='-'?delivery+'%':'—']))
      :U.empty('No matching listings. Check the symbol, exchange and filter.'))+
      (hits.length>100?'<p>Showing the first 100 by traded value. Enter symbols to narrow the comparison.</p>':'');
  }
  async function load(){
    if(data)return render();
    results.textContent='Loading exchange reports…';
    try{
      const response=await fetch('/swing-research-20261211.json');
      if(!response.ok)throw new Error();
      data=await response.json();
      render();
    } catch {results.textContent='Research snapshot unavailable. Reopen to retry.';}
  }
  input.value=initial;
  host.ontoggle=()=>{if(host.open)void load()};
  input.oninput=selector.onchange=render;
  if(initial)host.open=true;
}
