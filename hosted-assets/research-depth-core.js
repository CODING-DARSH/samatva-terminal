const finite=Number.isFinite,DAY=86400000;
export const metrics={revenue:'Revenue',netProfit:'Net profit',eps:'Diluted EPS',cfo:'Operating cash flow',assets:'Assets',equity:'Equity',cash:'Cash',currentAssets:'Current assets',currentLiabilities:'Current liabilities'};
const date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&finite(Date.parse(s));
export function eligible(rows,scope,frequency){const list=(rows||[]).filter(r=>!r.ambiguous&&r.scope===scope&&r.frequency===frequency&&r.currency==='INR'&&date(r.period));const counts=new Map();for(const r of list)counts.set(r.period,(counts.get(r.period)||0)+1);return list.filter(r=>counts.get(r.period)===1).sort((a,b)=>a.period.localeCompare(b.period));}
export function coverage(rows,scope,frequency,now=Date.now()){
 const list=eligible(rows,scope,frequency),keys=frequency==='annual'?Object.keys(metrics):['revenue','netProfit','eps'],latest=list.at(-1),gaps=[];
 for(let i=1;i<list.length;i++){const previous=list[i-1],days=(Date.parse(list[i].period)-Date.parse(previous.period))/DAY;if(days>(frequency==='annual'?400:120))gaps.push({from:previous.period,to:list[i].period,days});}
 return {frequency,periods:list.length,from:list[0]?.period||null,to:latest?.period||null,ageDays:latest?Math.floor((now-Date.parse(latest.period))/DAY):null,missing:keys.filter(k=>!finite(latest?.[k])),gaps,rows:list.map(r=>({period:r.period,present:keys.filter(k=>finite(r[k])),missing:keys.filter(k=>!finite(r[k])),publishedAt:r.publishedAt,sourceURL:r.sourceURL}))};
}
export function analysis(rows,scope,{sector='unclassified'}={}){
 const list=eligible(rows,scope,'annual'),latest=list.at(-1),previous=latest?list.find(r=>r.period===(Number(latest.period.slice(0,4))-1)+latest.period.slice(4)):null,findings=[];
 if(!latest)return{latest:null,previous:null,findings,sector};
 const add=(label,value,unit,formula,keys,prior=null)=>findings.push({label,value,unit,formula,prior,period:latest.period,previousPeriod:previous?.period||null,sourceURL:latest.sourceURL,previousSourceURL:previous?.sourceURL||null,inputs:keys.map(k=>({field:k,current:finite(latest[k])?latest[k]:null,previous:finite(previous?.[k])?previous[k]:null}))});
 for(const k of ['revenue','netProfit'])if(finite(latest[k])&&finite(previous?.[k])&&previous[k]>0)add(metrics[k]+' growth',(latest[k]/previous[k]-1)*100,'%', '(current / previous − 1) × 100',[k]);
 for(const k of ['netProfit','cfo','cash'])if(finite(latest[k])&&finite(previous?.[k]))add(metrics[k]+' change',latest[k]-previous[k],'INR crore','current − previous',[k]);
 if(sector==='non-financial'){
 if(latest.revenue>0&&finite(latest.netProfit))add('Net margin',latest.netProfit/latest.revenue*100,'%', 'net profit / revenue × 100',['netProfit','revenue'],previous?.revenue>0&&finite(previous.netProfit)?previous.netProfit/previous.revenue*100:null);
 if(latest.netProfit>0&&finite(latest.cfo))add('Cash conversion',latest.cfo/latest.netProfit,'×','operating cash flow / net profit',['cfo','netProfit'],previous?.netProfit>0&&finite(previous.cfo)?previous.cfo/previous.netProfit:null);
 const avgEquity=finite(previous?.equity)&&finite(latest.equity)?(latest.equity+previous.equity)/2:null;
 if(avgEquity>0&&finite(latest.netProfit))add('Return on average equity',latest.netProfit/avgEquity*100,'%', 'net profit / average opening and closing equity × 100',['netProfit','equity']);
 const avgAssets=finite(previous?.assets)&&finite(latest.assets)?(latest.assets+previous.assets)/2:null;
 if(avgAssets>0&&finite(latest.netProfit)&&finite(latest.cfo))add('Accruals / average assets',(latest.netProfit-latest.cfo)/avgAssets*100,'%', '(net profit − operating cash flow) / average assets × 100',['netProfit','cfo','assets']);
 if(finite(latest.currentAssets)&&finite(latest.currentLiabilities))add('Net working capital',latest.currentAssets-latest.currentLiabilities,'INR crore','current assets − current liabilities',['currentAssets','currentLiabilities'],finite(previous?.currentAssets)&&finite(previous?.currentLiabilities)?previous.currentAssets-previous.currentLiabilities:null);
 }
 if(finite(latest.shares)&&previous?.shares>0)add('Reported share-count change',(latest.shares/previous.shares-1)*100,'%', '(current share count / previous share count − 1) × 100',['shares']);
 return{latest,previous,findings,sector};
}
export function snapshot(symbol,rows,scope,now=Date.now()){
 return{version:1,symbol,scope,capturedAt:new Date(now).toISOString(),rows:['annual','quarterly'].flatMap(f=>eligible(rows,scope,f)).map(r=>({period:r.period,frequency:r.frequency,currency:r.currency,sourceURL:r.sourceURL,publishedAt:r.publishedAt,values:Object.fromEntries(Object.keys(metrics).map(k=>[k,finite(r[k])?r[k]:null]))}))};
}
export function changes(before,after){
 if(!before||!Array.isArray(before.rows)||before.version!==1||before.symbol!==after.symbol||before.scope!==after.scope)return{baseline:false,events:[]};
 const key=r=>r.frequency+':'+r.period+':'+r.currency,old=new Map(before.rows.map(r=>[key(r),r])),events=[];
 for(const r of after.rows){const prev=old.get(key(r));if(!prev){events.push({type:'new-period',period:r.period,frequency:r.frequency,sourceURL:r.sourceURL});continue;}
 for(const [field,value]of Object.entries(r.values)){const was=prev.values[field];if(finite(value)&&!finite(was))events.push({type:'field-added',period:r.period,frequency:r.frequency,field,before:null,after:value,sourceURL:r.sourceURL});else if(finite(value)&&finite(was)&&Math.abs(value-was)>Math.max(1e-8,Math.abs(was)*1e-9))events.push({type:'value-changed',period:r.period,frequency:r.frequency,field,before:was,after:value,sourceURL:r.sourceURL});}
 }
 return{baseline:true,events};
}
