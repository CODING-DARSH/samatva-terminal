'use strict';

const indicators=require('../../hosted-assets/strategy-indicators.json');
const operators={
 above:(a,b)=>a>b,
 below:(a,b)=>a<b,
 crossesAbove:(a,b,previous)=>Number.isFinite(previous)&&previous<=b&&a>b,
 crossesBelow:(a,b,previous)=>Number.isFinite(previous)&&previous>=b&&a<b
};

function compile(strategy,bars,{ema,rsi,mean,sd}){
 const bad=()=>{throw Object.assign(Error('Choose 1–6 valid conditions per rule group, with supported operators and thresholds.'),{status:400});};
 if(!strategy||typeof strategy!=='object')bad();
 const close=bars.map(bar=>bar.c),volume=bars.map(bar=>Number.isFinite(bar.v)&&bar.v>=0?bar.v:null);
 const logReturns=close.map((price,i)=>i?Math.log(price/close[i-1]):null);
 const ranges=bars.map((bar,i)=>i?Math.max(bar.h-bar.l,Math.abs(bar.h-close[i-1]),Math.abs(bar.l-close[i-1])):null);
 const cache=new Map();
 const window=(values,end,n)=>end>=n?values.slice(end-n,end):[];
 const validWindow=(values,n)=>values.length===n&&values.every(Number.isFinite);
 function series(field,n){
  const key=field+':'+n;
  if(cache.has(key))return cache.get(key);
  const average=field==='emaGap'?ema(close,n):null;
  const values=field==='rsi'?rsi(close,n):bars.map((bar,i)=>{
   if(field==='emaGap')return average[i]>0?100*(bar.c/average[i]-1):null;
   if(field==='return20')return i>=n?100*(bar.c/close[i-n]-1):null;
   if(field==='breakout')return i>=n?100*(bar.c/Math.max(...bars.slice(i-n,i).map(row=>row.h))-1):null;
   if(field==='cmf'){
    const rows=window(bars,i+1,n);
    if(rows.length!==n||!rows.every(row=>Number.isFinite(row.v)&&row.v>=0))return null;
    const total=rows.reduce((sum,row)=>sum+row.v,0);
    return total>0?rows.reduce((sum,row)=>sum+(row.h>row.l?row.v*(2*row.c-row.h-row.l)/(row.h-row.l):0),0)/total:null;
   }
   const source=field==='volatility'?logReturns:field==='atr'?ranges:['rvol','volumeZ'].includes(field)?volume:close;
   const prior=['rvol','volumeZ','priceZ'].includes(field);
   const sample=window(source,i+(prior?0:1),n);
   if(!validWindow(sample,n))return null;
   const center=mean(sample),current=source[i];
   if(field==='volatility')return 100*Math.sqrt(252)*sd(sample);
   if(field==='atr')return 100*center/bar.c;
   if(field==='smaGap')return 100*(bar.c/center-1);
   if(field==='rvol')return Number.isFinite(current)&&center>0?current/center:null;
   const spread=sd(sample);
   return Number.isFinite(current)&&spread>0?(current-center)/spread:null;
  });
  cache.set(key,values);
  return values;
 }
 function group(spec,allowPosition){
  const {mode,conditions}=spec||{};
  if(!['all','any'].includes(mode)||!Array.isArray(conditions)||conditions.length<1||conditions.length>6)bad();
  const checks=conditions.map(condition=>{
   const {field,operator,value,period}=condition||{};
   if(!Object.hasOwn(indicators,field)||!Object.hasOwn(operators,operator)||!Number.isFinite(value))bad();
   const spec=indicators[field],{min,max}=spec,isPosition=spec.group==='Position';
   if(value<min||value>max||(isPosition&&(!allowPosition||operator.startsWith('crosses'))))bad();
   const length=period??spec.period;
   if(isPosition?period!=null:!Number.isInteger(length)||length<2||length>252)bad();
   const readings=isPosition?null:series(field,length);
   return (index,position)=>{
    const current=isPosition?position?.[field]:readings[index];
    const previous=readings?.[index-1];
    const known=Number.isFinite(current)&&(!operator.startsWith('crosses')||Number.isFinite(previous));
    return {field,operator,value,period:length,current:current??null,previous:previous??null,matched:known?operators[operator](current,value,previous):null};
   };
  });
  const explain=(index,position)=>{
   const conditions=checks.map(check=>check(index,position));
   const matched=mode==='all'?conditions.every(rule=>rule.matched===true):conditions.some(rule=>rule.matched===true);
   return {mode,matched,conditions};
  };
  const evaluate=(index,position)=>explain(index,position).matched;
  evaluate.explain=explain;
  return evaluate;
 }
 return {entry:group(strategy.entry,false),exit:group(strategy.exit,true)};
}

module.exports={compile};
