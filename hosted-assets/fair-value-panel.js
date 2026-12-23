import {valuation} from './fair-value.js';
import * as U from '/ui.js';
const e=U.esc,n=(x,d=2)=>Number.isFinite(x)?x.toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const price=x=>'₹'+n(x);
const rate=x=>n(x*100,1)+'%';
const fact=(title,value,sub='',cls='')=>'<div><small>'+e(title)+'</small><strong class="'+cls+'">'+e(value)+'</strong><span>'+e(sub)+'</span></div>';
export function estimate(d){
 const v=valuation(d);
 const stamp=d.quoteDate?.slice(0,10)||'Date unavailable';
 if(v.why)return '<section class="fv-box fv-empty"><h3>'+e(v.mode)+' · Fair value unavailable</h3><p>'+e(v.why)+'</p></section>';
 const {fair,financial,grid,gap,rates,terms}=v;
 const low=Math.min(...grid.flat()),high=Math.max(...grid.flat());
 const matrix='<table class="fv-grid"><thead><tr><th>'+(financial?'Equity cost':'WACC')+' / g</th>'+terms.map(t=>'<th>'+rate(t)+'</th>').join('')+'</tr></thead><tbody>'+grid.map((row,i)=>'<tr><th>'+rate(rates[i])+'</th>'+row.map((x,j)=>'<td class="'+(i===1&&j===1?'fv-mid':'')+'">'+(x>0?price(x):'≤ ₹0')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 const inputs=financial?[
  ['Book value per share',price(v.book)],['ROE used as sustainable return',n(v.roe)+'%'],['Cost of equity assumption',rate(v.discount)],['Stable growth assumption',rate(v.terminal)],['Implied P/B',n(fair/v.book)+'×']
 ]:[
  ['Annual FCF · last 3 years',v.flows.map(x=>n(x,0)).join(' / ')],['Starting FCF · median',n(v.base,0)],['3-year revenue CAGR',rate(v.growthRaw)],['Annual FCF growth used',rate(v.growth)],['Discount rate · WACC assumption',rate(v.discount)],['Terminal growth',rate(v.terminal)],['PV of years 1–5',n(v.pv,0)],['PV of terminal value',n(v.residual,0)],['Enterprise value',n(v.ev,0)],['Debt less cash and short-term investments',n(v.netDebt,0)],['Equity value',n(v.ev-v.netDebt,0)],['Implied shares · crore',n(v.shares,3)]
 ];
 const note=financial?'Book value per share × (ROE − growth) ÷ (cost of equity − growth). This steady-state model uses reported ROE as a proxy for future ROE. Financial companies use this model because their debt is part of operations.':'The model uses reported free cash flow as an approximation of cash available to the firm. Interest classification, minority interests and non-operating assets can affect the result. Five years of growth follow sales CAGR capped between −10% and 12%. Terminal growth is bounded between 0% and 4%. Discounted cash flows plus discounted terminal value, less net debt, are divided by shares inferred from market cap and price. The share count is approximate and may differ from diluted shares.';
 return '<section class="fv-box"><header><h3>Fair value · '+v.mode+'</h3><small>Automatic scenario · '+e(v.year)+' financials · '+e(stamp)+' price</small></header>'+
 '<div class="fv-facts">'+fact('Base estimate',price(fair),'Per share')+fact('Gap to close',(gap>0?'+':'')+n(gap,1)+'%',price(v.price)+' close',gap>0?'positive':gap<0?'negative':'')+fact('Sensitivity range',(low>0?price(low):'≤ ₹0')+' – '+price(high),'Nine scenarios')+fact(financial?'Cost of equity / growth':'WACC / terminal growth',rate(v.discount)+' / '+rate(v.terminal),financial?'Illustrative assumptions':'Terminal share of EV '+rate(v.residual/v.ev))+'</div>'+
 '<details><summary>Assumptions, sensitivity and calculation</summary><div class="fv-split"><div><h4>Model inputs '+(financial?'':'· ₹ crore unless stated')+'</h4><dl>'+inputs.map(([k,x])=>'<div><dt>'+e(k)+'</dt><dd>'+e(x)+'</dd></div>').join('')+'</dl></div>'+
 '<div><h4>Value per share · growth across columns</h4><div class="fv-scroll">'+matrix+'</div><p>'+note+'</p>'+
 (!financial?'<details><summary>Five-year projection · ₹ crore</summary>'+U.table(['Year','Cash flow','Present value'],v.years.map(x=>[x.year,n(x.flow,0),n(x.discounted,0)]))+'</details>':'')+
 '</div></div></details><p class="fv-caption">Illustrative rates. The gap compares estimated value with the closing price. It is neither a return forecast nor a trading signal.</p></section>';
}
export function cashSummary(d){
 const rows=d.history||[],a=rows.at(-1),b=rows.at(-2);
 const ratio=(x,y)=>Number.isFinite(x)&&y>0?n(x/y,2)+'×':'—';
 const change=k=>Number.isFinite(a?.[k])&&b?.[k]>0?n(100*(a[k]/b[k]-1),1)+'%':'—';
 const bank=d.bank||d.priceContext?.sector==='Finance';
 if(!a)return '';
 const values=[['Sales growth',change('sales')],['Profit growth',change('profit')],['EPS growth',change('eps')],...(bank?[['Annual EPS',n(a.eps)],['Equity · ₹ cr',n(a.equity,0)]]:[['Operating cash / profit',ratio(a.cfo,a.profit)],['Free cash flow · ₹ cr',n(a.fcf,0)],['Debt / equity',ratio(a.debt,a.equity)]])];
 return '<section class="fv-box fv-annual"><h3>Annual comparison · '+e(a.year)+'</h3><p>Growth versus '+e(b?.year||'unavailable')+'</p><dl>'+values.map(([k,x])=>'<div><dt>'+k+'</dt><dd>'+x+'</dd></div>').join('')+'</dl></section>';
}