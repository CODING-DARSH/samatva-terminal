import {volumeProfile} from '/chart-studies.js';
export function explainLevel(bars,index,price,{anchorValues=[],window=160,frame='daily'}={}){
 const row=bars[index];if(!row||!(price>0))return null;const known=bars.slice(Math.max(0,index-window+1),index+1),s=row.structure||{},levels=[];
 const add=(name,value,why,kind='level')=>{if(Number.isFinite(value)&&value>0)levels.push({name,value,why,kind,distancePct:(value/price-1)*100,touches:known.filter(b=>b.l<=value&&b.h>=value).length})};
 add('Confirmed swing high',s.high?.value,'Known only after the swing confirmation bars close.');add('Confirmed swing low',s.low?.value,'Known only after the swing confirmation bars close.');
 add('Prior 20-bar high',row.context?.high,'Highest high of the previous 20 bars. A close above this level marks a range break.');
 add('Prior 20-bar low',row.context?.low,'Lowest low of the previous 20 bars. A close below this level marks a range break.');
 for(const l of (s.levels||[]).filter(l=>frame==='daily'||frame==='intraday'||l.label.startsWith('EQ')))add(l.label,l.value,'Prior completed period or equal confirmed swing level; price crossing it does not establish intent.');
 for(const k of ['ema20','ema50','ema200'])add(k.toUpperCase(),row[k],'Exponential moving average of closes; descriptive trend reference.');add('Anchored VWAP',anchorValues[index],'Typical-price volume-weighted mean since the selected anchor.');add('Range equilibrium',s.equilibrium,'Midpoint of the latest confirmed swing high and low; not a fair-value estimate.');
 for(const z of s.zones||[])add(z.direction===1?'Bullish FVG':'Bearish FVG',Math.max(z.low,Math.min(price,z.high)),'Active three-candle gap '+z.low.toFixed(2)+'–'+z.high.toFixed(2)+'. A later far-edge wick fills it.','zone');
 const profile=volumeProfile(known);if(profile){add('Estimated POC',profile.poc,'Highest-volume bin in the last '+known.length+' bars, estimated by spreading each candle’s volume uniformly across its range.');add('Estimated VAH',profile.vah,'Upper edge of the estimated 70% volume area.');add('Estimated VAL',profile.val,'Lower edge of the estimated 70% volume area.')}
 const nearest=levels.sort((a,b)=>Math.abs(a.distancePct)-Math.abs(b.distancePct)).slice(0,7),near=nearest.filter(x=>Math.abs(x.distancePct)<=.5);
 return{price,asOf:row.t,bars:known.length,nearest,nearCount:near.length,summary:near.length?near.length+' references lie within 0.5% of this price. Several references can describe the same price level.':'No calculated reference is within 0.5% of this price.',participation:row.rvolStudy??null,method:'Uses data through the selected candle. A touch means the level fell inside a candle’s high–low range.'};
}
