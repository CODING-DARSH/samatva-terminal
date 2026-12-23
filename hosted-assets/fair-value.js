const fin=Number.isFinite;
const positive=x=>fin(x)&&x>0;
const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
function end(period){
 const [month,year]=String(period).split(' ');
 const i=months.indexOf(month);
 return i>=0&&/^\d{4}$/.test(year)?Date.UTC(+year,i+1,0):NaN;
}
export function project(base,growth,rate,terminal){
 if(!positive(base)||![growth,rate,terminal].every(fin)||rate<=terminal||growth<=-1||terminal<=-1||rate<=0)return null;
 const years=[];
 let flow=base,pv=0;
 for(let i=1;i<=5;i++){
  flow*=1+growth;
  const discounted=flow/(1+rate)**i;
  years.push({year:i,flow,discounted});
  pv+=discounted;
 }
 const residual=flow*(1+terminal)/(rate-terminal)/(1+rate)**5;
 return positive(pv+residual)?{years,pv,residual,ev:pv+residual}:null;
}
export function valuation(d,now=Date.now()){
 const m=d.metrics||{},p=d.priceContext||{},rows=d.history||[];
 const financial=d.bank||/^(finance|financial services)$/i.test(p.sector)||/bank|insurance|credit services|lending|financial intermedi|mortgage/i.test(p.industry||'');
 const mode=financial?'Justified P/B':'5-year DCF';
 const unavailable=why=>({mode,why});
 const quote=Date.parse(d.quoteDate);
 if(!positive(p.close)||!fin(quote)||quote>now+86400000||now-quote>7*86400000)return unavailable('A dated closing price from the past seven days is required.');
 if(!p.sector&&!p.industry&&!d.bank)return unavailable('Industry unavailable. The appropriate valuation method cannot be established.');
 const last=rows.at(-1),fy=end(last?.year);
 if(!fin(fy)||fy>quote||quote-fy>550*86400000)return unavailable('Annual statements are missing or over 550 days behind the price date.');
 const price=p.close;
 let details={},valueAt,discount,terminal;
 if(financial){
  if(!positive(m.bookValue)||!positive(m.roe)||m.roe<=5)return unavailable('A positive book value per share and ROE above the highest growth scenario are required.');
  discount=.13;terminal=.04;
  valueAt=(r,g)=>r>g&&m.roe/100>g?m.bookValue*(m.roe/100-g)/(r-g):null;
  details={book:m.bookValue,roe:m.roe};
 }else{
  const sample=rows.slice(-4);
  if(sample.length!==4||sample.some((r,i)=>end(r.year)!==Date.UTC(new Date(fy).getUTCFullYear()-3+i,new Date(fy).getUTCMonth()+1,0)))return unavailable('Four consecutive fiscal years are needed to measure sales growth.');
  const flows=sample.slice(1).map(r=>r.fcf);
  if(!flows.every(fin)||!positive(last.fcf)||flows.filter(positive).length<2)return unavailable('A stable positive base is missing. Latest annual free cash flow and at least two of the last three years must be positive.');
  if(!sample.every(r=>positive(r.sales)))return unavailable('Four years of positive revenue are required.');
  if(!positive(m.marketCap)||![m.totalDebtCr,m.totalCashCr].every(x=>fin(x)&&x>=0))return unavailable('Market value, debt or cash is missing. No zero balances assumed.');
  const shares=m.marketCap/1e7/price,netDebt=m.totalDebtCr-m.totalCashCr;
  const growthRaw=(last.sales/sample[0].sales)**(1/3)-1;
  const growth=Math.min(.12,Math.max(-.10,growthRaw));
  const base=[...flows].sort((a,b)=>a-b)[1];
  discount=.12;terminal=Math.min(.04,Math.max(0,growth));
  const forecast=project(base,growth,discount,terminal);
  if(!forecast||!positive(shares))return unavailable('Invalid forecast or share count.');
  valueAt=(r,g)=>{
   const a=project(base,growth,r,g);
   return a?(a.ev-netDebt)/shares:null;
  };
  details={...forecast,base,flows,netDebt,shares,growth,growthRaw,period:sample[0].year};
 }
 const rates=[discount-.02,discount,discount+.02],terms=[terminal-.01,terminal,terminal+.01];
 const grid=rates.map(r=>terms.map(g=>valueAt(r,g)));
 const fair=grid[1][1];
 if(!positive(fair)||!grid.flat().every(fin))return unavailable('The model does not produce a positive base equity value. Review leverage and cash generation.');
 return {...details,mode,financial,discount,terminal,rates,terms,grid,price,fair,gap:100*(fair/price-1),year:last.year};
}
