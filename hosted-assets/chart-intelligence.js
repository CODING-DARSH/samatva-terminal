const finite=Number.isFinite;

export const swingNames={
 HH:'Higher high',HL:'Higher low',LH:'Lower high',LL:'Lower low',
 SH:'Swing high',SL:'Swing low',EQH:'Equal high',EQL:'Equal low'
};

export function openPeriod(lastTime,frame,cutoff){
 if(!finite(lastTime)||!['weekly','monthly','semiannual'].includes(frame))return false;
 const latest=new Date(lastTime+19800000).toISOString().slice(0,10);
 const reference=/^\d{4}-\d{2}-\d{2}$/.test(cutoff||'')?cutoff:new Date(Date.now()+19800000).toISOString().slice(0,10);
 if(frame==='monthly')return latest.slice(0,7)===reference.slice(0,7);
 if(frame==='semiannual')return latest.slice(0,4)===reference.slice(0,4)&&(Number(latest.slice(5,7))<=6)===(Number(reference.slice(5,7))<=6);
 const monday=day=>{
  const date=new Date(day+'T00:00:00Z');
  return +date-((date.getUTCDay()+6)%7)*86400000;
 };
 return monday(latest)===monday(reference);
}

export function chartContext(bars){
 const widths=[];
 return bars.map((bar,index)=>{
  const middle=bar.sma20,bandwidth=middle>0&&finite(bar.bbUpper)&&finite(bar.bbLower)?100*(bar.bbUpper-bar.bbLower)/middle:null;
  const percentile=finite(bandwidth)&&widths.length>=30?100*widths.filter(width=>width<=bandwidth).length/widths.length:null;
  if(finite(bandwidth)){
   widths.push(bandwidth);
   if(widths.length>80)widths.shift();
  }
  if(index<20)return {...bar,bandwidth,context:null};
  const lookback=bars.slice(index-20,index),high=Math.max(...lookback.map(row=>row.h)),low=Math.min(...lookback.map(row=>row.l));
  const previous=lookback.at(-1),compressed=percentile!==null&&percentile<=20;
  const upperDistance=bar.atr>0?(high-bar.c)/bar.atr:null,lowerDistance=bar.atr>0?(bar.c-low)/bar.atr:null;
  const up=bar.c>high&&previous.c<=high,down=bar.c<low&&previous.c>=low;
  let state='Inside 20-bar range';
  if(up||down)state=up?'Close above prior high':'Close below prior low';
  else if(finite(upperDistance)&&finite(lowerDistance)&&Math.min(upperDistance,lowerDistance)<=.5)state=upperDistance<lowerDistance?'Near prior range high':'Near prior range low';
  return {...bar,bandwidth,context:{high,low,percentile,compressed,upperDistance,lowerDistance,up,down,state}};
 });
}

export function fibonacciLevels(structure){
 const {high,low}=structure||{};
 if(!high||!low||high.index===low.index||high.value<=low.value)return [];
 const up=high.index>low.index,span=high.value-low.value;
 return [.236,.382,.5,.618,.786].map(ratio=>({ratio,value:up?high.value-span*ratio:low.value+span*ratio}));
}

export function swingLevels(bars,end){
 while(end>=0&&bars[end]?.partial)end--;
 const last=bars[end];
 if(!(last?.c>0))return [];
 const threshold=Math.max(last.c*.0015,(last.atr||0)*.25);
 const first=Math.max(0,end-119),groups={support:[],resistance:[]};
 for(let index=first;index<=end;index++){
  for(const event of bars[index].structure?.events||[]){
   if(event.pivot==null||!(event.price>0)||event.price===last.c)continue;
   const side=event.price<last.c?'support':'resistance';
   const levels=groups[side],match=levels.find(level=>Math.abs(event.price-level.price)<=threshold);
   if(match){
    match.price=(match.price*match.touches+event.price)/++match.touches;
    match.known=index;
   }else levels.push({side,price:event.price,touches:1,known:index});
  }
 }
 return [...groups.support.sort((a,b)=>b.price-a.price).slice(0,2),
  ...groups.resistance.sort((a,b)=>a.price-b.price).slice(0,2)];
}

export function beforeDailyClose(time,now=Date.now()){
 const offset=19800000,local=new Date(now+offset);
 return finite(time)&&new Date(time+offset).toISOString().slice(0,10)===local.toISOString().slice(0,10)&&
  local.getUTCHours()*60+local.getUTCMinutes()<15*60+30;
}
