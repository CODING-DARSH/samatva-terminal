const finite=Number.isFinite;
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
const closes=(bars,index,length)=>bars.slice(index-length+1,index+1).map(bar=>bar.c);
const wma=values=>values.reduce((sum,value,index)=>sum+(index+1)*value,0)/(values.length*(values.length+1)/2);

export const overlayStudies=[
 ['autoAvwap','Anchored VWAP · Swing high / low','Leading','Anchors volume-weighted average price to the latest 60-bar Swing Low (green) and Swing High (red).'],
 ['elderImpulse','Elder Impulse · Momentum/Trend Shift','Leading','Combines 13-EMA and MACD Histogram slopes to detect leading bull/bear ignition before crossovers.'],
 ['supertrend','Supertrend · 10/3','Trend','Wilder ATR 10 × 3 around the bar midpoint, with trailing bands and close-confirmed flips.'],
 ['sma50','SMA 50','Trend','Simple mean of the last 50 closes.'],
 ['sma200','SMA 200','Trend','Simple mean of the last 200 closes.'],
 ['keltner','Keltner channel · 20/2','Volatility','EMA 20 with bands two ATR 14 from the centre.'],
 ['hma55','Hull MA · 55','Trend','Weighted-average trend line using 27-, 55- and 7-bar windows.'],
 ['kama','Kaufman adaptive MA · 10','Trend','Uses 10-bar price efficiency to adapt between fast (2) and slow (30) smoothing.'],
 ['chandelier','Chandelier levels · 22/3','Volatility','Highest high minus three ATR(22) and lowest low plus three ATR(22).']
];
export const paneStudies={
 cvd:{label:'Estimated volume delta · 20 bars',keys:['cvd'],color:'#16a34a',reference:[0]},
 obvStrict:{label:'OBV + 20EMA · Window Flow',keys:['obvStrict','obvEma20'],color:'#16a34a',reference:[0]},
 ttmSqueeze:{label:'Squeeze momentum',keys:['ttmMom'],color:'#16a34a',reference:[0]},
 direction14:{label:'ADX / +DI / −DI 14 · Trend Ignition',keys:['diPlus14','diMinus14','adx'],color:'#16a34a',reference:[25,50],bounds:[0,100]},
 trendQuality:{label:'LinReg Slope & R² · Trend Quality',keys:['linRegSlope','linRegR2'],color:'#16a34a',reference:[0,60]},
 barDelta:{label:'Volume Delta · Single-Bar',keys:['barDelta'],color:'#16a34a',reference:[0]},
 sweepDepth:{label:'Liquidity sweep depth · prior 20 / ATR',keys:['lowSweepATR','highSweepATR'],color:'#58bfa9',reference:[0]},
 chop14:{label:'Choppiness index · 14',keys:['chop14'],color:'#c1a2de',reference:[38.2,61.8],bounds:[0,100]},
 force13:{label:'Force index · EMA 13',keys:['force13'],color:'#78b8dc',reference:[0]},
 atrRank:{label:'ATR% percentile · prior 126 bars',keys:['atrRank'],color:'#d4ac71',reference:[20,50,80],bounds:[0,100]},
 atrPercent:{label:'ATR % · 14',keys:['atrPercent'],color:'#dfa768',reference:[0]},
 adx:{label:'ADX · 14',keys:['adx'],color:'#8da7ff',reference:[0,25,50,100],bounds:[0,100]},
 roc:{label:'Rate of change · 12',keys:['roc'],color:'#bf9bf1',reference:[0]},
 cci:{label:'CCI · 20',keys:['cci'],color:'#f0aa84',reference:[-100,0,100]},
 williams:{label:'Williams %R · 14',keys:['williams'],color:'#8bc9e8',reference:[-80,-20],bounds:[-100,0]},
 bandwidth:{label:'Bollinger bandwidth · %',keys:['bandwidth'],color:'#a795ed',reference:[0]},
 ppo:{label:'Percentage price oscillator · 12/26',keys:['ppo'],color:'#85aaff',reference:[0]},
 efficiency:{label:'Kaufman efficiency ratio · %',keys:['efficiency'],color:'#c9aa76',reference:[20,50,80],bounds:[0,100]},
 aroon:{label:'Aroon up / down · 25',keys:['aroonUp','aroonDown'],color:'#64cbb1',reference:[25,50,75],bounds:[0,100]},
 vortex:{label:'Vortex + / − · 14',keys:['vortexPlus','vortexMinus'],color:'#64cbb1',reference:[1]}
};

export function enrichIndicators(bars){
 let atrSeed=0,atr10=null,atr22=0,upper=null,lower=null,wasUp=false,obv=0,obvEma20=null,started=false,heikin=null;
 let kama=null,ema12=0,ema26=0,ema13=null,prevEma13=null,macdSig=0,prevMacdHist=null;
 const hull=[],vortex=[],cvdWin=[],momRaw=[];
 let range14=0,plus14=0,minus14=0,force=null,forceSeed=0,forceCount=0;
 let pvLow=0,vLow=0,pvHigh=0,vHigh=0;
 const recentTR=[];

 return bars.map((bar,i)=>{
  const previous=bars[i-1],tr=previous?Math.max(bar.h-bar.l,Math.abs(bar.h-previous.c),Math.abs(bar.l-previous.c)):bar.h-bar.l;
  let barDelta=null,cvd=null;
  if(finite(bar.v)&&bar.v>0){
   const barRange=bar.h-bar.l;
   const pressure=barRange>0?(2*bar.c-bar.h-bar.l)/barRange:(previous?Math.sign(bar.c-previous.c):Math.sign(bar.c-bar.o));
   barDelta=bar.v*pressure;
   cvdWin.push(barDelta);
   if(cvdWin.length>20)cvdWin.shift();
   cvd=cvdWin.reduce((s,v)=>s+v,0);
  }else if(!finite(bar.v)||bar.v<0){
   cvdWin.length=0;
  }
  let diPlus14=null,diMinus14=null,chop14=null,atrRank=null;
  if(previous){
   const up=bar.h-previous.h,down=previous.l-bar.l;
   const gain=up>down&&up>0?up:0,loss=down>up&&down>0?down:0;
   const decay=i<=14?1:13/14;
   range14=range14*decay+tr;plus14=plus14*decay+gain;minus14=minus14*decay+loss;
   if(i>=14){diPlus14=range14?100*plus14/range14:0;diMinus14=range14?100*minus14/range14:0}
   if(finite(bar.v)&&bar.v>=0){
    const impulse=(bar.c-previous.c)*bar.v;
    if(forceCount<13){forceSeed+=impulse;if(++forceCount===13)force=forceSeed/13}
    else force+=(impulse-force)/7;
   }else{force=null;forceSeed=0;forceCount=0}
  }
  recentTR.push(tr);if(recentTR.length>14)recentTR.shift();
  if(i>=14){
   const window=bars.slice(i-13,i+1);
   const width=Math.max(...window.map(b=>b.h))-Math.min(...window.map(b=>b.l));
   if(width>0)chop14=100*Math.log10(recentTR.reduce((a,b)=>a+b,0)/width)/Math.log10(14);
  }
  if(i>=126&&finite(bar.atrPercent)){
   const prior=bars.slice(i-126,i);
   if(prior.every(b=>finite(b.atrPercent)))atrRank=100*prior.filter(b=>b.atrPercent<=bar.atrPercent).length/126;
  }
  let supertrend=null;
  if(i<10)atrSeed+=tr;
  if(i===9)atr10=atrSeed/10;
  if(i>=10)atr10=(9*atr10+tr)/10;
  atr22=i<22?atr22+tr/22:(21*atr22+tr)/22;
  const diff=i>=54?2*wma(closes(bars,i,27))-wma(closes(bars,i,55)):null;
  if(diff!=null){hull.push(diff);if(hull.length>7)hull.shift()}
  const hma55=hull.length===7?wma(hull):null;
  if(atr10!=null){
   const midpoint=(bar.h+bar.l)/2,high=midpoint+3*atr10,low=midpoint-3*atr10;
   const priorUpper=upper,priorLower=lower;
   upper=priorUpper==null||high<priorUpper||previous.c>priorUpper?high:priorUpper;
   lower=priorLower==null||low>priorLower||previous.c<priorLower?low:priorLower;
   wasUp=wasUp?bar.c>=lower:bar.c>upper;
   supertrend=wasUp?lower:upper;
  }
  if(!finite(bar.v)||bar.v<0){obv=0;obvEma20=null;started=false}
  else if(started){obv+=Math.sign(bar.c-previous.c)*bar.v;obvEma20=obvEma20==null?obv:obvEma20+(obv-obvEma20)*2/21;}
  else if(previous){started=true;obv=Math.sign(bar.c-previous.c)*bar.v;obvEma20=obv;}
  else{started=true;obv=0;obvEma20=0;}
  let cci=null,williams=null;
  if(i>=19){
   const typical=bars.slice(i-19,i+1).map(row=>(row.h+row.l+row.c)/3),average=mean(typical),deviation=mean(typical.map(value=>Math.abs(value-average)));
   cci=deviation>0?(typical.at(-1)-average)/(.015*deviation):null;
  }
  if(i>=13){
   const window=bars.slice(i-13,i+1),high=Math.max(...window.map(row=>row.h)),low=Math.min(...window.map(row=>row.l));
   williams=high>low?-100*(high-bar.c)/(high-low):null;
  }
  const ten=i>=10?closes(bars,i,11):[];
  const path=ten.slice(1).reduce((sum,value,index)=>sum+Math.abs(value-ten[index]),0);
  const efficiency=ten.length?(path>0?Math.abs(bar.c-ten[0])/path:0):null;
  if(efficiency!==null){
   const smoothing=(efficiency*(2/3-2/31)+2/31)**2;
   kama=(kama??previous.c)+smoothing*(bar.c-(kama??previous.c));
  }
  ema12=i<12?ema12+bar.c/12:ema12+(bar.c-ema12)*2/13;
  ema26=i<26?ema26+bar.c/26:ema26+(bar.c-ema26)*2/27;
  prevEma13=ema13;
  ema13=ema13==null?bar.c:ema13+(bar.c-ema13)*2/14;
  const ppo=i>=25&&ema26>0?100*(ema12-ema26)/ema26:null;
  const macdVal=i>=25?ema12-ema26:null;
  let elderRegime=null;
  if(macdVal!=null){
   macdSig=i===25?macdVal:macdSig+(macdVal-macdSig)*2/10;
   const hist=macdVal-macdSig;
   if(i>=26&&prevEma13!=null&&prevMacdHist!=null){
    const eUp=ema13>prevEma13,hUp=hist>prevMacdHist;
    const eDn=ema13<prevEma13,hDn=hist<prevMacdHist;
    elderRegime=(eUp&&hUp)?1:(eDn&&hDn)?-1:0;
   }
   prevMacdHist=hist;
  }
  let avwapLow=null,avwapHigh=null;
  if(finite(bar.v)&&bar.v>0){
   const winStart=Math.max(0,i-59);
   let wMin=Infinity,wMax=-Infinity;
   for(let k=winStart;k<i;k++){
    if(bars[k].l<wMin)wMin=bars[k].l;
    if(bars[k].h>wMax)wMax=bars[k].h;
   }
   if(bar.l<=wMin){pvLow=0;vLow=0;}
   if(bar.h>=wMax){pvHigh=0;vHigh=0;}
   const tp=(bar.h+bar.l+bar.c)/3;
   pvLow+=tp*bar.v;vLow+=bar.v;
   pvHigh+=tp*bar.v;vHigh+=bar.v;
   if(vLow>0)avwapLow=pvLow/vLow;
   if(vHigh>0)avwapHigh=pvHigh/vHigh;
  }
  let ttmMom=null,ttmSqueezeOn=null;
  if(i>=19){
   const w20=bars.slice(i-19,i+1);
   const hi20=Math.max(...w20.map(r=>r.h)),lo20=Math.min(...w20.map(r=>r.l));
   const avgC=mean(w20.map(r=>r.c)),mid=((hi20+lo20)/2+avgC)/2;
   const devPct=bar.c>0?(bar.c-mid)/bar.c*100:null;
   if(devPct!=null){
    momRaw.push(devPct);if(momRaw.length>20)momRaw.shift();
    if(momRaw.length>=10){
     const n=momRaw.length,mx=(n-1)/2,my=mean(momRaw);
     let num=0,den=0;
     for(let j=0;j<n;j++){num+=(j-mx)*(momRaw[j]-my);den+=(j-mx)*(j-mx);}
     const slope=den>0?num/den:0;
     ttmMom=my+slope*(n-1-mx);
    }
   }
   if(finite(bar.bbUpper)&&finite(bar.atr)){
    const kU=(bar.ema20??avgC)+1.5*bar.atr,kL=(bar.ema20??avgC)-1.5*bar.atr;
    ttmSqueezeOn=bar.bbUpper<kU&&bar.bbLower>kL;
   }
  }
  let linRegSlope=null,linRegR2=null;
  if(i>=19){
   const yVals=bars.slice(i-19,i+1).map(r=>r.c);
   const n=yVals.length,mx=9.5,my=mean(yVals);
   let sxy=0,sxx=0,syy=0;
   for(let j=0;j<n;j++){const dx=j-mx,dy=yVals[j]-my;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy;}
   if(sxx>0&&my>0){
    const sl=sxy/sxx;
    linRegSlope=(sl/my)*252*100/20;
    linRegR2=syy>0?(sxy*sxy)/(sxx*syy)*100:0;
   }
  }
  let aroonUp=null,aroonDown=null,chandelier=null,chandelierShort=null;
  if(i>=21){
   const window=bars.slice(i-21,i+1);
   chandelier=Math.max(...window.map(row=>row.h))-3*atr22;
   chandelierShort=Math.min(...window.map(row=>row.l))+3*atr22;
  }
  if(i>=25){
   const window=bars.slice(i-25,i+1);
   const extreme=(key,better)=>window.reduce((best,row,index)=>better(row[key],window[best][key])?index:best,0)/25*100;
   aroonUp=extreme('h',(a,b)=>a>=b);aroonDown=extreme('l',(a,b)=>a<=b);
  }
  if(previous){
   vortex.push({tr,plus:Math.abs(bar.h-previous.l),minus:Math.abs(bar.l-previous.h)});
   if(vortex.length>14)vortex.shift();
  }
  const denominator=vortex.length===14?mean(vortex.map(row=>row.tr)):0;
  const syntheticClose=(bar.o+bar.h+bar.l+bar.c)/4;
  const syntheticOpen=heikin?(heikin.o+heikin.c)/2:(bar.o+bar.c)/2;
  heikin={o:syntheticOpen,c:syntheticClose,h:Math.max(bar.h,syntheticOpen,syntheticClose),l:Math.min(bar.l,syntheticOpen,syntheticClose)};
  let lowSweepATR=null,highSweepATR=null;
  if(i>=20&&finite(previous.atr)&&previous.atr>0){
   const prior=bars.slice(i-20,i);
   const low=Math.min(...prior.map(b=>b.l)),high=Math.max(...prior.map(b=>b.h));
   lowSweepATR=bar.l<low&&bar.c>low?(low-bar.l)/previous.atr:0;
   highSweepATR=bar.h>high&&bar.c<high?-(bar.h-high)/previous.atr:0;
  }
  return {...bar,barDelta,cvd,lowSweepATR,highSweepATR,diPlus14,diMinus14,chop14,force13:force,atrRank,sma50:i>=49?mean(closes(bars,i,50)):null,sma200:i>=199?mean(closes(bars,i,200)):null,
   supertrend,superUp:wasUp,heikin,hma55,kama,chandelier:chandelier>0?chandelier:null,chandelierShort,
   aroonUp,aroonDown,efficiency:efficiency==null?null:100*efficiency,ppo,
   avwapLow,avwapHigh,elderRegime,ttmMom,ttmSqueezeOn,linRegSlope,linRegR2,
   vortexPlus:denominator>0?mean(vortex.map(row=>row.plus))/denominator:null,
   vortexMinus:denominator>0?mean(vortex.map(row=>row.minus))/denominator:null,
   keltnerHigh:finite(bar.ema20)&&finite(bar.atr)?bar.ema20+2*bar.atr:null,
   keltnerLow:finite(bar.ema20)&&finite(bar.atr)?bar.ema20-2*bar.atr:null,
   roc:i>=12?(bar.c/bars[i-12].c-1)*100:null,cci,williams,obvStrict:started?obv:null,obvEma20:started?obvEma20:null};
 });
}
