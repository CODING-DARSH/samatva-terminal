const Q=require('./quant.cjs'),A=require('./analytics.cjs');
const finite=x=>typeof x==='number'&&Number.isFinite(x),mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null,IST=19800000,day=t=>new Date(t+IST).toISOString().slice(0,10);
function priceSeries(bars){const adjusted=bars.length>0&&bars.every(b=>finite(b.ac)&&b.ac>0);return{basis:adjusted?'Provider adjusted close':'Provider close (incomplete adjustment coverage)',rows:bars.map(b=>({t:b.t,c:adjusted?b.ac:b.c}))}}
function cutoff(bars,date){if(!date)return bars;const t=Date.parse(date+'T23:59:59Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!finite(t)||day(t)!==date)throw Object.assign(new Error('Use a valid replay date.'),{status:400});return bars.filter(b=>b.t<=t)}
function regress(bars,n=63){if(bars.length<n)return null;const a=bars.slice(-n).map(b=>({t:b.t,c:b.c})),ys=a.map(b=>Math.log(b.c)),xm=(n-1)/2,ym=mean(ys);let xx=0,xy=0;ys.forEach((y,i)=>{xx+=(i-xm)**2;xy+=(i-xm)*(y-ym)});const slope=xy/xx,intercept=ym-slope*xm,residuals=ys.map((y,i)=>y-(intercept+slope*i)),ss=residuals.reduce((s,x)=>s+x*x,0),total=ys.reduce((s,y)=>s+(y-ym)**2,0),sigma=Math.sqrt(ss/(n-2));return{n,slope,sigma,r2:total>1e-15?1-ss/total:null,sessionGrowth:(Math.exp(slope)-1)*100,points:a.map((b,i)=>({t:b.t,mid:Math.exp(intercept+slope*i),upper:Math.exp(intercept+slope*i+2*sigma),lower:Math.exp(intercept+slope*i-2*sigma)})),description:'63-bar log-price least-squares fit ±2 residual standard deviations; descriptive bands, not forecast intervals.'}}
function rollingRegression(bars,n=63){
 if(!bars.length)return [];
 const base=bars[0].c,values=bars.map(bar=>Math.log(bar.c/base)),middle=(n-1)/2;
 const xx=n*(n*n-1)/12;
 let sum=0,squares=0,weighted=0;
 return values.map((value,i)=>{
  if(i>=n){
   const old=values[i-n];
   weighted-=sum-old;
   sum-=old;squares-=old*old;
  }
  weighted+=Math.min(i,n-1)*value;
  sum+=value;squares+=value*value;
  if(i<n-1)return null;
  const xy=weighted-middle*sum,slope=xy/xx,fit=sum/n+slope*middle;
  const sigma=Math.sqrt(Math.max(0,squares-sum*sum/n-xy*slope)/(n-2));
  return {mid:base*Math.exp(fit),upper:base*Math.exp(fit+2*sigma),lower:base*Math.exp(fit-2*sigma)};
 });
}
function decorate(bars,anchor,preFeatures=null){
 const features=preFeatures||Q.features(bars),reg=regress(bars),rolling=rollingRegression(features);
 const n=features.length,hDq=new Int32Array(n),lDq=new Int32Array(n),out=new Array(n);
 let hHead=0,hTail=0,lHead=0,lTail=0,pv=0,volume=0,volumeKnown=true;
 const start=anchor?Date.parse(anchor+'T00:00:00Z'):bars[0]?.t;
 for(let i=0;i<n;i++){
  const b=features[i];
  if(b.t>=start&&!finite(b.v))volumeKnown=false;
  if(b.t>=start&&finite(b.v)&&b.v>0){pv+=(b.h+b.l+b.c)/3*b.v;volume+=b.v;}
  let donHigh=null,donLow=null;
  if(i>=20){
   while(hHead<hTail&&hDq[hHead]<i-20)hHead++;
   while(lHead<lTail&&lDq[lHead]<i-20)lHead++;
   if(hHead<hTail)donHigh=bars[hDq[hHead]].h;
   if(lHead<lTail)donLow=bars[lDq[lHead]].l;
  }
  const hi=bars[i].h,lo=bars[i].l;
  while(hTail>hHead&&bars[hDq[hTail-1]].h<=hi)hTail--;
  hDq[hTail++]=i;
  while(lTail>lHead&&bars[lDq[lTail-1]].l>=lo)lTail--;
  lDq[lTail++]=i;
  const r=rolling[i];
  out[i]={...b,avwap:volumeKnown&&volume>0&&b.t>=start?pv/volume:null,donHigh,donLow,regMid:r?.mid??null,regUpper:r?.upper??null,regLower:r?.lower??null};
 }
 return{regression:reg,chart:out};
}
function seasonality(bars,preSeries=null){const {rows,basis}=preSeries||priceSeries(bars),groups=new Map();for(const b of rows){const key=day(b.t).slice(0,7);groups.set(key,b)}const keys=[...groups.keys()].sort(),events=[];for(let i=1;i<keys.length-1;i++){const prev=keys[i-1],key=keys[i],serial=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7));if(serial(key)-serial(prev)!==1)continue;events.push({year:Number(key.slice(0,4)),month:Number(key.slice(5,7)),return:(groups.get(key).c/groups.get(prev).c-1)*100})}return{basis,events,months:Array.from({length:12},(_,i)=>{const a=[];for(const x of events)if(x.month===i+1)a.push(x.return);let pos=0;for(const v of a)if(v>0)pos++;return{month:i+1,n:a.length,mean:mean(a),median:Q.quantile(a,.5),positive:a.length?pos/a.length*100:null}}),method:'Month-end to prior month-end returns. The first and final observed months are omitted; gaps are not bridged. Small seasonal samples are descriptive, not predictions.'}}
function relative(bars,benchmark,preSeries=null){const stock=preSeries||priceSeries(bars),bench=priceSeries(benchmark),map=new Map(bench.rows.map(b=>[day(b.t),b.c])),aligned=[];for(const b of stock.rows){const bc=map.get(day(b.t));if(bc!==undefined)aligned.push({...b,benchmark:bc});}if(aligned.length<2)return{rows:[],basis:stock.basis,benchmarkBasis:bench.basis};const first=aligned[0];return{basis:stock.basis,benchmarkBasis:bench.basis,rows:aligned.map(b=>({t:b.t,stock:b.c/first.c*100,benchmark:b.benchmark/first.benchmark*100,ratio:(b.c/b.benchmark)/(first.c/first.benchmark)*100})),momentum:[21,63,126,252].map(n=>{const last=aligned.at(-1),previous=aligned.at(-1-n);return{sessions:n,stock:previous?(last.c/previous.c-1)*100:null,benchmark:previous?(last.benchmark/previous.benchmark-1)*100:null,excess:previous?((last.c/previous.c)-(last.benchmark/previous.benchmark))*100:null}})}}
function correlation(a,b){const am=new Map(priceSeries(a).rows.map(x=>[day(x.t),x.c])),rows=priceSeries(b).rows.filter(x=>am.has(day(x.t))),x=[],y=[];for(let i=1;i<rows.length;i++){x.push(Math.log(am.get(day(rows[i].t))/am.get(day(rows[i-1].t))));y.push(Math.log(rows[i].c/rows[i-1].c))}const mx=mean(x),my=mean(y);let cov=0,vx=0,vy=0;for(let i=0;i<x.length;i++){cov+=(x[i]-mx)*(y[i]-my);vx+=(x[i]-mx)**2;vy+=(y[i]-my)**2}return{n:x.length,value:x.length>=30&&vx>1e-16&&vy>1e-16?Math.max(-1,Math.min(1,cov/Math.sqrt(vx*vy))):null}}
function multiFrame(bars,dailyFeatures=null){return['daily','weekly','monthly'].map(frame=>{const rows=frame==='daily'&&dailyFeatures?dailyFeatures:Q.features(Q.aggregate(bars,frame)),b=rows.at(-1),checks=[20,50,200].map(n=>({period:n,pass:b?.['ema'+n]!=null?b.c>b['ema'+n]:null}));return{frame,bars:rows.length,asOf:b?.t,close:b?.c,rsi:b?.rsi,adx:b?.adx,atrPercent:b?.atrPercent,checks,above:checks.filter(x=>x.pass===true).length,known:checks.filter(x=>x.pass!=null).length,context:'Latest weekly/monthly buckets may be incomplete.'}})}
function regime(bars,preFeatures=null,preSeries=null){
 const f=preFeatures||Q.features(bars),prices=(preSeries||priceSeries(bars)).rows,n=bars.length;
 const returns=new Float64Array(n);
 for(let i=1;i<n;i++)returns[i]=Math.log(prices[i].c/prices[i-1].c);
 const vols=[];
 let rSum=0,rSq=0;
 const ann=Math.sqrt(252)*100;
 for(let i=1;i<n;i++){
  const r=returns[i];
  rSum+=r;rSq+=r*r;
  if(i>=64){const old=returns[i-63];rSum-=old;rSq-=old*old;}
  if(i>=63){
   const m=rSum/63,v=Math.max(0,(rSq-63*m*m)/62);
   const fi=f[i];
   vols.push({t:bars[i].t,vol:Math.sqrt(v)*ann,trend:fi.ema200==null?'Unclassified':fi.c>fi.ema200?'Above EMA200':'Below EMA200'});
  }
 }
 const last=vols.at(-1);
 let rank=null;
 if(last){let le=0;for(let i=0;i<vols.length;i++)if(vols[i].vol<=last.vol)le++;rank=le/vols.length*100;}
 return{rows:vols,current:last||null,percentile:rank,description:'Trailing 63-session annualised volatility; percentile within the selected history. Trend is relative to daily EMA200. Neither is a probability forecast.'};
}
function build(bars,benchmark,{frame='daily',anchor}={}){
 const clean=A.cleanBars(bars);
 const dailyClean=Q.features(clean,{clean:true});
 const grouped=frame==='daily'?dailyClean:Q.aggregate(clean,frame);
 const d=decorate(grouped,anchor,frame==='daily'?dailyClean:null);
 const ps=priceSeries(clean);
 return{...d,multiFrame:multiFrame(clean,dailyClean),seasonality:seasonality(clean,ps),relative:relative(clean,benchmark,ps),regime:regime(clean,dailyClean,ps),asOf:clean.at(-1)?.t,observations:clean.length,basis:ps.basis};
}
module.exports={priceSeries,cutoff,regress,rollingRegression,decorate,seasonality,relative,correlation,multiFrame,regime,build};
