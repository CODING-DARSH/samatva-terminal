import * as D from '/data.js';
import * as U from '/ui.js';

export function mount(root,ctx,symbol){
  const panel=document.createElement('details');
  panel.className='research-disclosure section';
  panel.innerHTML='<summary>Bank and lender valuation: price-to-book sensitivity</summary><div class="pad">'+
    U.note('Use reported common book value per share for the same share class as the quote. The steady-state model assumes sustainable ROE and growth, clean-surplus accounting and a cost of equity above growth.')+
    '<p id="book-quote" role="status">Loading price snapshot...</p><form class="form-grid">'+
    '<label>Common book value per share (INR)<input name="book" type="number" min="0.01" step="any" required></label>'+
    '<label>Book value reporting date<input name="period" type="date" required></label>'+
    '<label>Original filing URL<input name="source" type="url" required></label>'+
    '<label>Sustainable ROE (%)<input name="roe" type="number" min="-50" max="100" value="15" step="any" required></label>'+
    '<label>Cost of equity (%)<input name="cost" type="number" min="1" max="50" value="12" step="any" required></label>'+
    '<label>Long-run growth (%)<input name="growth" type="number" min="0" max="30" value="6" step="any" required></label>'+
    '<button class="primary">Calculate scenarios</button></form><div id="book-result"></div></div>';
  root.append(panel);
  let quote=null;
  const status=panel.querySelector('#book-quote'),result=panel.querySelector('#book-result');
  D.api('quotes?symbols='+encodeURIComponent(symbol)).then(data=>{
    if(!ctx.valid()||!panel.isConnected)return;
    const entry=data.results[symbol];
    if(entry?.ok&&entry.data.price>0)quote=entry.data;
    status.textContent=quote?U.money(quote.price)+' | '+U.time(quote.timestamp)+' | '+quote.source+' | '+(quote.status||'Snapshot'):'Price snapshot unavailable. Model scenarios remain available.';
  }).catch(()=>{if(ctx.valid())status.textContent='Price snapshot unavailable. Model scenarios remain available.';});
  panel.querySelector('form').onsubmit=ev=>{
    ev.preventDefault();
    try{
      const f=new FormData(ev.currentTarget),book=Number(f.get('book')),roe=Number(f.get('roe')),cost=Number(f.get('cost')),growth=Number(f.get('growth'));
      const source=new URL(f.get('source'));
      if(source.protocol!=='https:'||source.username||source.password)throw Error('Use an HTTPS filing link without embedded credentials.');
      if(f.get('period')>new Date().toISOString().slice(0,10))throw Error('Choose a reported book value date.');
      if(cost-2<=growth)throw Error('Growth must be below all tested costs of equity, including the low-cost scenario.');
      const values=[roe-2,roe,roe+2].map(r=>[U.pct(r),...[cost-2,cost,cost+2].map(k=>{
        const multiple=(r-growth)/(k-growth);
        return multiple<0?'Outside model assumptions':U.num(multiple,2)+'x | '+U.money(multiple*book);
      })]);
      result.innerHTML=U.table(['Sustainable ROE',...([cost-2,cost,cost+2].map(k=>'Cost '+U.pct(k)))],values)+
        U.note('Cells show justified P/B and model price per share. Formula: (ROE - growth) / (cost of equity - growth). Growth held at '+U.pct(growth)+'.')+
        (quote?U.note('Observed P/B: '+U.num(quote.price/book,2)+'x. Implied steady-state ROE: '+U.pct(growth+(quote.price/book)*(cost-growth))+'.'):'')+
        '<p>Book value date '+U.esc(f.get('period'))+' | '+U.link('Original filing',source.href).html+'</p>';
    }catch(err){result.innerHTML=U.error(err);}
  };
}
