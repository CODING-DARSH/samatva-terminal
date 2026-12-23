const Leading=require('./leading.cjs');
const A=require('./analytics.cjs');
const valid=A.finite,mean=A.mean,sd=A.sd;
const PRESETS={trend:{label:'Trend persistence',group:'Trend / momentum',description:'Close > EMA50; EMA20 > EMA50; RSI 50–70.'},pullback:{label:'Long-trend pullback',group:'Trend / pullback',description:'Close > EMA200; close < EMA20; RSI 35–50.'},breakout:{label:'Volume-backed breakout',group:'Price / participation',description:'Close exceeds the previous 55-session high; relative volume ≥ 1.5.'},reversion:{label:'Statistical mean reversion',group:'Distribution / momentum',description:'20-session price z-score < −2; RSI < 35.'},compounder:{label:'Long-horizon compounder research',group:'Long-term trend + separate company quality',description:'Historical price condition: close > EMA200 and 252-session price return > 0. Current fundamentals are checked separately and never backfilled into historical tests.'}};
function sma(a,n){const out=Array(a.length).fill(null);let sum=0;for(let i=0;i<a.length;i++){sum+=a[i];if(i>=n)sum-=a[i-n];if(i>=n-1)out[i]=sum/n}return out}
function rollingSD(a,n){
 const m=sma(a,n),out=Array(a.length).fill(null);
 for(let i=n-1;i<a.length;i++){
  const mi=m[i];let s=0;
  for(let j=i-n+1;j<=i;j++){const d=a[j]-mi;s+=d*d;}
  out[i]=Math.sqrt(s/n);
 }
 return out;
}
function smooth(a,n){const out=Array(a.length).fill(null);if(a.length<n)return out;let v=mean(a.slice(0,n));out[n-1]=v;for(let i=n;i<a.length;i++){v=(v*(n-1)+a[i])/n;out[i]=v}return out}
function slidingPrevMax(bars,w){
 const n=bars.length,out=Array(n).fill(null),dq=new Int32Array(n);
 let head=0,tail=0;
 for(let i=0;i<n;i++){
  if(i>=w){
   while(head<tail&&dq[head]<i-w)head++;
   out[i]=head<tail?bars[dq[head]].h:null;
  }
  const hi=bars[i].h;
  while(tail>head&&bars[dq[tail-1]].h<=hi)tail--;
  dq[tail++]=i;
 }
 return out;
}
function features(bars,opts){
 if(!opts?.clean)bars=A.cleanBars(bars);
 const n=bars.length,c=new Array(n);
 for(let i=0;i<n;i++)c[i]=bars[i].c;
 const em20=A.ema(c,20),em50=A.ema(c,50),em200=A.ema(c,200),m20=sma(c,20),s20=rollingSD(c,20),rsi=A.rsi(c),fast=A.ema(c,12),slow=A.ema(c,26);
 const macd=new Array(n);let start=-1;
 for(let i=0;i<n;i++){const v=fast[i]!=null&&slow[i]!=null?fast[i]-slow[i]:null;macd[i]=v;if(start<0&&v!=null)start=i;}
 const sig=Array(n).fill(null);
 if(start>=0){const v=A.ema(macd.slice(start),9);for(let i=0;i<v.length;i++)sig[start+i]=v[i];}
 const tr=new Array(n),plus=new Array(n),minus=new Array(n);
 for(let i=0;i<n;i++){
  const b=bars[i];
  if(!i){tr[i]=b.h-b.l;plus[i]=0;minus[i]=0;}
  else{
   const pc=c[i-1];
   tr[i]=Math.max(b.h-b.l,Math.abs(b.h-pc),Math.abs(b.l-pc));
   const up=b.h-bars[i-1].h,down=bars[i-1].l-b.l;
   plus[i]=up>down&&up>0?up:0;
   minus[i]=down>up&&down>0?down:0;
  }
 }
 const atr=smooth(tr,14),p=smooth(plus,14),m=smooth(minus,14),dx=new Array(n);
 for(let i=0;i<n;i++)dx[i]=atr[i]>0?(p[i]+m[i]>0?100*Math.abs(p[i]-m[i])/(p[i]+m[i]):0):null;
 const adx=Array(n).fill(null);
 if(n>=27){const dxIn=new Array(n-13);for(let i=13;i<n;i++)dxIn[i-13]=dx[i]??0;const vals=smooth(dxIn,14);for(let i=0;i<vals.length;i++)adx[i+13]=vals[i];}
 const high55Arr=slidingPrevMax(bars,55);
 const outRows=new Array(n);
 let obv=0,prevVolSum=0,prevVolCount=0;
 for(let i=0;i<n;i++){
  const b=bars[i];
  if(i){
   const pb=bars[i-1];
   if(valid(pb.v)){prevVolSum+=pb.v;prevVolCount++;}
   if(i>20){const old=bars[i-21];if(valid(old.v)){prevVolSum-=old.v;prevVolCount--;}}
  }
  const hasVol=valid(b.v);
  if(i&&hasVol)obv+=Math.sign(c[i]-c[i-1])*b.v;
  const av=prevVolCount===20?prevVolSum/20:null;
  const s20i=s20[i],m20i=m20[i],atri=atr[i],macdi=macd[i],sigi=sig[i];
  outRows[i]={...b,ema20:em20[i],ema50:em50[i],ema200:em200[i],sma20:m20i,bbUpper:m20i!=null?m20i+2*s20i:null,bbLower:m20i!=null?m20i-2*s20i:null,z20:s20i>0?(b.c-m20i)/s20i:null,rsi:rsi[i],macd:macdi,macdSignal:sigi,macdHist:macdi!=null&&sigi!=null?macdi-sigi:null,atr:atri,atrPercent:atri!=null?atri/b.c*100:null,adx:adx[i],rvol:av>0&&hasVol?b.v/av:null,obv:hasVol?obv:null,priorHigh55:high55Arr[i],roc252:i>=252?(b.c/c[i-252]-1)*100:null};
 }
 return Leading.enrich(outRows);
}
function checks(b,preset){if(!b)return[];const check=(label,value,known)=>({label,pass:known?!!value:null});switch(preset){case'trend':return[check('Close above EMA50',b.c>b.ema50,b.ema50!=null),check('EMA20 above EMA50',b.ema20>b.ema50,b.ema20!=null&&b.ema50!=null),check('RSI between 50 and 70',b.rsi>=50&&b.rsi<=70,b.rsi!=null)];case'pullback':return[check('Close above EMA200',b.c>b.ema200,b.ema200!=null),check('Close below EMA20',b.c<b.ema20,b.ema20!=null),check('RSI between 35 and 50',b.rsi>=35&&b.rsi<=50,b.rsi!=null)];case'breakout':return[check('Close above previous 55-session high',b.c>b.priorHigh55,b.priorHigh55!=null),check('Relative volume at least 1.5×',b.rvol>=1.5,b.rvol!=null)];case'reversion':return[check('20-session z-score below −2',b.z20< -2,b.z20!=null),check('RSI below 35',b.rsi<35,b.rsi!=null)];case'compounder':return[check('Close above EMA200',b.c>b.ema200,b.ema200!=null),check('Positive 252-session return',b.roc252>0,b.roc252!=null)];default:throw new Error('Unknown research hypothesis')}}
function match(b,preset){const c=checks(b,preset);return c.length>0&&c.every(x=>x.pass===true)}
function seedRandom(seed=161803){let x=seed>>>0;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296}}
function quantile(values,p){if(!values.length)return null;const a=[...values].sort((a,b)=>a-b),i=(a.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return a[lo]+(a[hi]-a[lo])*(i-lo)}
function blockCI(values,iterations=600){if(values.length<10)return null;const random=seedRandom(123456+values.length),n=values.length,len=Math.max(2,Math.min(10,Math.round(Math.sqrt(n)))),means=[];for(let b=0;b<iterations;b++){const sample=[];while(sample.length<n){const start=Math.floor(random()*(n-len+1));for(let k=0;k<len&&sample.length<n;k++)sample.push(values[start+k])}means.push(mean(sample))}return{low:quantile(means,.025),high:quantile(means,.975),method:'95% percentile moving-block bootstrap',iterations,blockLength:len}}
function wilson(k,n){if(!n)return null;const z=1.96,p=k/n,den=1+z*z/n,center=(p+z*z/(2*n))/den,half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;return{low:Math.max(0,center-half)*100,high:Math.min(1,center+half)*100}}
function summary(events){const values=events.map(x=>x.returnPct),excess=events.map(x=>x.excessPct).filter(valid),n=values.length;return{n,mean:mean(values),median:quantile(values,.5),positiveRate:n?values.filter(x=>x>0).length/n*100:null,positiveRateCI:wilson(values.filter(x=>x>0).length,n),meanCI:blockCI(values),meanExcess:mean(excess),excessCI:blockCI(excess),benchmarkN:excess.length,p10:quantile(values,.1),p90:quantile(values,.9),doubleCount:values.filter(x=>x>=100).length,doubleRate:n?values.filter(x=>x>=100).length/n*100:null,doubleRateCI:wilson(values.filter(x=>x>=100).length,n),sampleStatus:n>=30?'Adequate count for exploration':n>=10?'Small sample':'Insufficient sample'}}
function day(t){return new Date(t+19800000).toISOString().slice(0,10)}
function study(bars,benchmark,preset='trend',horizon=21){if(!PRESETS[preset])throw new Error('Unknown hypothesis');if(![1,5,10,21,63,126,252,504,756,1260].includes(horizon))throw new Error('Unsupported horizon');const useAdj=bars.length>0&&bars.every(b=>valid(b.ac)&&b.ac>0),benchAdj=benchmark.length>0&&benchmark.every(b=>valid(b.ac)&&b.ac>0);const f=features(bars),bench=new Map(benchmark.map(b=>[day(b.t),benchAdj?b.ac:b.c])),split=Math.floor(f.length*.7),outcomes=[],baseline=[];for(const part of [{name:'train',start:200,end:split},{name:'test',start:Math.max(200,split),end:f.length}]){let next=part.start;for(let i=part.start;i+horizon<part.end;i++){const finish=i+horizon,from=useAdj?f[i].ac:f[i].c,to=useAdj?f[finish].ac:f[finish].c,b0=bench.get(day(f[i].t)),b1=bench.get(day(f[finish].t));const event={t:f[i].t,end:f[finish].t,partition:part.name,returnPct:(to/from-1)*100,excessPct:b0>0&&b1>0?((to/from-1)-(b1/b0-1))*100:null};if((i-part.start)%horizon===0)baseline.push(event);if(i>=next&&match(f[i],preset)){outcomes.push(event);next=i+horizon}}}const train=summary(outcomes.filter(x=>x.partition==='train')),test=summary(outcomes.filter(x=>x.partition==='test')),all=summary(outcomes);return{preset,horizon,splitDate:f[split]?day(f[split].t):null,train,test,all,baseline:summary(baseline.filter(x=>x.partition==='test')),outcomes,current:checks(f.at(-1),preset),returnBasis:useAdj?'Complete provider adjusted-close series':'Provider close series; adjusted closes incomplete or absent',conclusion:test.n<30||test.benchmarkN<30?'Insufficient holdout evidence':test.excessCI?.low>0?'Positive historical excess-return association in this holdout':test.excessCI?.high<0?'Negative historical excess-return association in this holdout':'Holdout uncertainty includes zero excess return',method:'Fixed rule; first 70% of observations for development, final 30% for holdout. Events are greedily spaced by the forward horizon within each partition. Forward windows do not cross the split. Benchmark excess uses the same start and end dates. No transaction model, causal claim or future-return probability is implied. Trying multiple rules or horizons introduces selection bias.'}}
function aggregate(bars,frame='daily'){if(frame==='daily')return bars;const map=new Map();for(const b of bars){const date=new Date(day(b.t)+'T00:00:00Z');let key;if(frame==='weekly'){date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);key=date.toISOString().slice(0,10)}else if(frame==='monthly')key=day(b.t).slice(0,7);else if(frame==='semiannual')key=date.getUTCFullYear()+'-'+Math.floor(date.getUTCMonth()/6);else throw new Error('Unknown chart frame');const prev=map.get(key);if(!prev)map.set(key,{...b,...(b.candle?{firstTime:b.t}:{}),v:valid(b.v)?b.v:null});else{prev.h=Math.max(prev.h,b.h);prev.l=Math.min(prev.l,b.l);prev.c=b.c;prev.ac=b.ac;prev.t=b.t;prev.v=valid(prev.v)&&valid(b.v)?prev.v+b.v:null}}return[...map.values()]}
function risk(bars,benchmark){const useAdj=bars.length>0&&bars.every(b=>valid(b.ac)&&b.ac>0);const prices=bars.map(b=>useAdj?b.ac:b.c),r=prices.slice(1).map((x,i)=>x/prices[i]-1),s=sd(r),m=mean(r),sorted=[...r].sort((a,b)=>a-b);const drawdowns=[];let peak=prices[0],worst=0;for(let i=0;i<prices.length;i++){peak=Math.max(peak,prices[i]);const value=(prices[i]/peak-1)*100;worst=Math.min(worst,value);drawdowns.push({t:bars[i].t,value})}const skew=s>0?mean(r.map(x=>((x-m)/s)**3)):null,kurt=s>0?mean(r.map(x=>((x-m)/s)**4))-3:null;const acf=r.length>2&&s>0?r.slice(1).reduce((v,x,i)=>v+(x-m)*(r[i]-m),0)/r.reduce((v,x)=>v+(x-m)**2,0):null;const tail=sorted.slice(0,Math.max(1,Math.ceil(sorted.length*.05)));const converted=bars.map(b=>{const ratio=useAdj&&b.ac&&b.c?b.ac/b.c:1;return{...b,c:useAdj?b.ac:b.c,o:b.o*ratio,h:b.h*ratio,l:b.l*ratio}}),benchConverted=benchmark.map(b=>{const adjusted=benchmark.every(x=>valid(x.ac)&&x.ac>0);const ratio=adjusted?b.ac/b.c:1;return{...b,c:adjusted?b.ac:b.c,o:b.o*ratio,h:b.h*ratio,l:b.l*ratio}}),basic=A.metrics(converted,benchConverted);return{...basic,dailyMean:m==null?null:m*100,skew,excessKurtosis:kurt,acf1:acf,historicalVaR95:quantile(r,.05)*100,expectedShortfall95:mean(tail)*100,maxDrawdown:worst,drawdowns,returns:r.map(x=>x*100),returnBasis:useAdj?'Complete provider adjusted-close return series':'Provider close returns'}}
function quality(f={},fin={},limits={}){limits=normaliseLimits(limits);const minGrowth=limits.minGrowth??15,minROE=limits.minROE??15,maxDebt=limits.maxDebt??1,maxPE=limits.maxPE??50;const financial=/bank|financ|insurance|capital.?market|nbfc|asset.?management|credit/i.test([f.sector,f.industry].filter(Boolean).join(' '));const rules=[];function add(key,label,value,pass,basis,applicable=true){rules.push({key,label,value:valid(value)?value:null,pass:!applicable?null:valid(value)?!!pass:null,applicable,basis,source:f.fieldSources?.[key]?.source||f.source||null})}add('revenueGrowth','Latest provider revenue growth %',f.revenueGrowth,f.revenueGrowth>=minGrowth,'Threshold ≥ '+minGrowth+'%; latest reported YoY snapshot, not a multi-year CAGR');add('earningsGrowth','Latest provider earnings growth %',f.earningsGrowth,f.earningsGrowth>=minGrowth,'Threshold ≥ '+minGrowth+'%; latest reported YoY snapshot');add('roe','Return on equity %',f.roe,f.roe>=minROE,'Threshold ≥ '+minROE+'%; reporting basis may vary');add('profitMargins','Profit margin %',f.profitMargins,f.profitMargins>0,'Positive reported margin');add('freeCashflow','Free cash flow · ₹',f.freeCashflow,f.freeCashflow>0,'Positive latest reported free cash flow',!financial);add('operatingCashflow','Operating cash flow · ₹',f.operatingCashflow,f.operatingCashflow>0,'Positive latest reported operating cash flow',!financial);add('debtToEquityRatio','Debt / equity · ratio',f.debtToEquityRatio,f.debtToEquityRatio<=maxDebt,'Threshold ≤ '+maxDebt+'×; not applied to financial companies',!financial);add('pe','P/E · valuation guard',f.pe,f.pe>0&&f.pe<=maxPE,'Positive P/E ≤ '+maxPE+'×; sector context still required');let revenueCAGR=null,profitCAGR=null,period=null;const yearly=fin?.yearly;const entries=(yearly?.periods||[]).map((p,i)=>({year:Number(String(p).match(/\d{4}/)?.[0]),revenue:yearly.revenue?.[i],profit:yearly.netProfit?.[i]})).filter(x=>x.year>1990).sort((a,b)=>a.year-b.year);if(entries.length>=3){const first=entries[0],last=entries.at(-1),years=last.year-first.year;if(years>=2&&first.revenue>0&&last.revenue>0)revenueCAGR=((last.revenue/first.revenue)**(1/years)-1)*100;if(years>=2&&first.profit>0&&last.profit>0)profitCAGR=((last.profit/first.profit)**(1/years)-1)*100;period=first.year+'–'+last.year}const applicable=rules.filter(r=>r.applicable),known=applicable.filter(r=>r.value!=null);return{rules,passed:known.filter(r=>r.pass).length,known:known.length,total:applicable.length,complete:known.length===applicable.length,allPass:known.length===applicable.length&&known.every(r=>r.pass),financialSector:financial,revenueCAGR,profitCAGR,period,statementSource:fin.source||null,limits:{minGrowth,minROE,maxDebt,maxPE},warning:'These are editable research assumptions, not a multibagger probability model. Current fundamentals are not point-in-time history and are not used in historical condition tests. Verify accounting scope, dilution, governance, capital allocation, competitive position and valuation in filings.'}}
function normaliseLimits(input={}){const d={minGrowth:15,minROE:15,maxDebt:1,maxPE:50};for(const k of Object.keys(d))if(input[k]!=null)d[k]=Number(input[k]);if(!Object.values(d).every(Number.isFinite)||d.minGrowth< -100||d.minGrowth>1000||d.minROE< -100||d.minROE>1000||d.maxDebt<0||d.maxDebt>100||d.maxPE<=0||d.maxPE>1000)throw Object.assign(new Error('Quality thresholds are outside the supported research range.'),{status:400});return d}
module.exports={normaliseLimits,PRESETS,sma,features,checks,match,seedRandom,quantile,blockCI,wilson,summary,study,aggregate,risk,quality};
