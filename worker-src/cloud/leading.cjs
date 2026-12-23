const finite=x=>typeof x==='number'&&Number.isFinite(x);
function enrich(rows){
 const n=rows.length,out=new Array(n);
 const rawPrice=new Array(n),priceKSeries=new Array(n),rawStoch=new Array(n),kSeries=new Array(n),widths=new Array(n);
 let previousLow=null,previousHigh=null,support=null,resistance=null,atr20=null,prevSqueeze=null,trSum20=0;
 const lDq=new Int32Array(n),hDq=new Int32Array(n),rMinDq=new Int32Array(n),rMaxDq=new Int32Array(n);
 let lHead=0,lTail=0,hHead=0,hTail=0,rmHead=0,rmTail=0,rxHead=0,rxTail=0;
 const priceKnownArr=new Uint8Array(n);
 let priceWinValid=0,rsiWinValid=0;
 const mfiPos=new Float64Array(n),mfiNeg=new Float64Array(n);
 const volArr=new Float64Array(n),volValid=new Uint8Array(n),cmfMfv=new Float64Array(n);
 let cmfVolSum=0,cmfMfvSum=0,cmfBadVol=0,mfiBadVol=0,mfiPosSum=0,mfiNegSum=0,mfiVolSum=0;
 for(let i=0;i<n;i++){
  const b=rows[i];
  const pOk=finite(b.h)&&finite(b.l)&&finite(b.c)?1:0;
  priceKnownArr[i]=pOk;
  priceWinValid+=pOk;
  if(i>=14)priceWinValid-=priceKnownArr[i-14];
  while(lHead<lTail&&lDq[lHead]<=i-14)lHead++;
  while(hHead<hTail&&hDq[hHead]<=i-14)hHead++;
  if(pOk){
   while(lTail>lHead&&rows[lDq[lTail-1]].l>=b.l)lTail--;
   lDq[lTail++]=i;
   while(hTail>hHead&&rows[hDq[hTail-1]].h<=b.h)hTail--;
   hDq[hTail++]=i;
  }
  let stochK=null,stochD=null;
  let rp=null;
  if(i>=13&&priceWinValid===14&&lHead<lTail&&hHead<hTail){
   const lo=rows[lDq[lHead]].l,hi=rows[hDq[hHead]].h;
   rp=hi===lo?50:(b.c-lo)/(hi-lo)*100;
  }
  rawPrice[i]=rp;
  if(i>=2&&rawPrice[i]!=null&&rawPrice[i-1]!=null&&rawPrice[i-2]!=null)stochK=(rawPrice[i]+rawPrice[i-1]+rawPrice[i-2])/3;
  priceKSeries[i]=stochK;
  if(i>=2&&stochK!=null&&priceKSeries[i-1]!=null&&priceKSeries[i-2]!=null)stochD=(stochK+priceKSeries[i-1]+priceKSeries[i-2])/3;

  const rOk=finite(b.rsi)?1:0;
  rsiWinValid+=rOk;
  if(i>=14)rsiWinValid-=finite(rows[i-14].rsi)?1:0;
  while(rmHead<rmTail&&rMinDq[rmHead]<=i-14)rmHead++;
  while(rxHead<rxTail&&rMaxDq[rxHead]<=i-14)rxHead++;
  if(rOk){
   while(rmTail>rmHead&&rows[rMinDq[rmTail-1]].rsi>=b.rsi)rmTail--;
   rMinDq[rmTail++]=i;
   while(rxTail>rxHead&&rows[rMaxDq[rxTail-1]].rsi<=b.rsi)rxTail--;
   rMaxDq[rxTail++]=i;
  }
  let stoch=null,stochRsiK=null,stochRsiD=null,mfi=null,cmf=null;
  if(i>=13&&rsiWinValid===14&&rmHead<rmTail&&rxHead<rxTail){
   const lo=rows[rMinDq[rmHead]].rsi,hi=rows[rMaxDq[rxHead]].rsi;
   stoch=hi===lo?50:(b.rsi-lo)/(hi-lo)*100;
  }
  rawStoch[i]=stoch;
  if(i>=2&&stoch!=null&&rawStoch[i-1]!=null&&rawStoch[i-2]!=null)stochRsiK=(stoch+rawStoch[i-1]+rawStoch[i-2])/3;
  kSeries[i]=stochRsiK;
  if(i>=2&&stochRsiK!=null&&kSeries[i-1]!=null&&kSeries[i-2]!=null)stochRsiD=(stochRsiK+kSeries[i-1]+kSeries[i-2])/3;

  const vOk=finite(b.v)&&b.v>=0?1:0;
  volValid[i]=vOk;
  if(vOk){
   const v=b.v;
   volArr[i]=v;
   const mfv=(b.h===b.l?0:((b.c-b.l)-(b.h-b.c))/(b.h-b.l))*v;
   cmfMfv[i]=mfv;
   cmfVolSum+=v;cmfMfvSum+=mfv;
   if(i){
    const p=rows[i-1],tp=(b.h+b.l+b.c)/3,prior=(p.h+p.l+p.c)/3;
    if(tp>prior)mfiPos[i]=tp*v;else if(tp<prior)mfiNeg[i]=tp*v;
    mfiPosSum+=mfiPos[i];mfiNegSum+=mfiNeg[i];mfiVolSum+=v;
   }
  }else{cmfBadVol++;if(i)mfiBadVol++;}
  if(i>=20){
   const old=i-20;
   if(volValid[old]){cmfVolSum-=volArr[old];cmfMfvSum-=cmfMfv[old];}else cmfBadVol--;
  }
  if(i>=15){
   const oldM=i-14;
   if(volValid[oldM]){mfiPosSum-=mfiPos[oldM];mfiNegSum-=mfiNeg[oldM];mfiVolSum-=volArr[oldM];}else mfiBadVol--;
  }
  if(i>=14&&mfiBadVol===0&&mfiVolSum>0){
   mfi=mfiNegSum<=0?(mfiPosSum<=0?50:100):100-100/(1+mfiPosSum/mfiNegSum);
  }
  if(i>=19&&cmfBadVol===0&&cmfVolSum>0){
   cmf=cmfMfvSum/cmfVolSum;
  }

  const tri=i?Math.max(b.h-b.l,Math.abs(b.h-rows[i-1].c),Math.abs(b.l-rows[i-1].c)):b.h-b.l;
  if(i<20){trSum20+=tri;if(i===19)atr20=trSum20/20;}
  else atr20=(atr20*19+tri)/20;
  const squeeze=atr20!=null&&finite(b.bbUpper)&&finite(b.ema20)?b.bbUpper<b.ema20+1.5*atr20&&b.bbLower>b.ema20-1.5*atr20:null;
  const bandwidth=finite(b.bbUpper)&&b.sma20>0?(b.bbUpper-b.bbLower)/b.sma20*100:null;
  widths[i]=bandwidth;
  let compressionPercentile=null;
  if(bandwidth!=null&&i>=59){
   let wLen=0,le=0;
   const startW=i>=119?i-119:0;
   for(let j=startW;j<=i;j++){const wj=widths[j];if(wj!=null){wLen++;if(wj<=bandwidth)le++;}}
   if(wLen>=60)compressionPercentile=le/wLen*100;
  }

  let divergence=null;
  if(i>=6){
   const j=i-3,pivot=rows[j],pl=pivot.l,ph=pivot.h;
   const low=rows[j-3].l>pl&&rows[j-2].l>pl&&rows[j-1].l>pl&&rows[j+1].l>pl&&rows[j+2].l>pl&&rows[j+3].l>pl;
   const high=rows[j-3].h<ph&&rows[j-2].h<ph&&rows[j-1].h<ph&&rows[j+1].h<ph&&rows[j+2].h<ph&&rows[j+3].h<ph;
   if(low&&finite(pivot.rsi)){
    if(previousLow&&j-previousLow.index<=120&&pl<previousLow.price&&pivot.rsi>previousLow.rsi)divergence={type:'Bullish RSI divergence',confirmedAt:b.t,pivotAt:pivot.t,previousPivotAt:previousLow.t};
    previousLow={index:j,price:pl,rsi:pivot.rsi,t:pivot.t};support=pl;
   }
   if(high&&finite(pivot.rsi)){
    if(previousHigh&&j-previousHigh.index<=120&&ph>previousHigh.price&&pivot.rsi<previousHigh.rsi)divergence={type:'Bearish RSI divergence',confirmedAt:b.t,pivotAt:pivot.t,previousPivotAt:previousHigh.t};
    previousHigh={index:j,price:ph,rsi:pivot.rsi,t:pivot.t};resistance=ph;
   }
  }
  const squeezeRelease=squeeze===false&&prevSqueeze===true;
  prevSqueeze=squeeze;
  out[i]={...b,stochK,stochD,stochRsiK,stochRsiD,mfi,cmf,squeeze,squeezeRelease,compressionPercentile,divergence,support,resistance};
 }
 return out;
}
module.exports={enrich};
