import {deltaSessions} from './volume-delta-core.js';
function mapFlow(parents,children,minutes=5){
 const sessions=deltaSessions(children),byDate=new Map(sessions.map(s=>[s.date,s.rows]));
 let running=0,lastDate='',chain=0,previousComplete=false,lastEnd=null;
 return parents.map(bar=>{
  const m=bar.candle;if(!m?.finalized||!(m.closeAt>m.openAt)){previousComplete=false;return {}}
  const daily=m.timeframe==='daily',rows=(byDate.get(m.sessionDate)||[]).filter(x=>x.at>m.openAt&&x.at<=m.closeAt&&Number.isFinite(x.delta));
  const expected=(m.closeAt-m.openAt)/(minutes*60000),used=rows.length;
  const complete=used>0&&used===expected&&rows.every((x,i)=>x.at===m.openAt+(i+1)*minutes*60000);
  if(!complete||!previousComplete||(!daily&&(lastDate!==m.sessionDate||lastEnd!==m.openAt))){chain++;running=0}
  const delta=used?rows.reduce((n,r)=>n+r.delta,0):null;
  if(complete)running+=delta;
  previousComplete=complete;lastDate=m.sessionDate;lastEnd=m.closeAt;
  return {observedDelta:complete?delta:null,flowCVD:complete?running:null,flowChain:chain,flowCoverage:used+'/'+expected};
 });
}
function paintHeat(ctx,rows,x,y,width,ceiling,height){
 ctx.save();ctx.beginPath();ctx.rect(x(0)-width/2,ceiling,width*rows.length,height);ctx.clip();ctx.fillStyle='#33c0ad';
 rows.forEach((row,i)=>{const p=row.auction;if(!p)return;
 for(let j=0;j<p.volumes.length;j++){const ratio=p.layer==="relative"?(p.relative[j]==null?0:p.relative[j]/(1+p.relative[j])):p.volumes[j]/p.total;if(!(ratio>0))continue;
 const upper=y(p.lo+(j+1)*p.step),lower=y(p.lo+j*p.step);
 ctx.globalAlpha=Math.sqrt(ratio);ctx.fillRect(x(i)-width/2,upper,width+.3,Math.max(.6,lower-upper))}});
 ctx.restore();
}
export {mapFlow,paintHeat};
