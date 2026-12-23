// Level 5 stress check, independent of order-flow estimates.
export function inspectDepth(row){
 const b=row.l5Bids,a=row.l5Asks;
 const valid=(levels,dir)=>Array.isArray(levels)&&levels.length===5&&levels.every((v,i)=>
  Array.isArray(v)&&Number.isFinite(v[0])&&v[0]>0&&Number.isFinite(v[1])&&v[1]>0&&(!i||dir*(v[0]-levels[i-1][0])>0));
 if(!valid(b,-1)||!valid(a,1)||b[0][0]>=a[0][0])return {error:'Need five distinct ordered levels on both sides and a positive spread.'};
 const sum=x=>x.reduce((n,v)=>n+v[1],0);
 const bid=sum(b),ask=sum(a),tilt=(bid-ask)/(bid+ask);
 if(!Number.isFinite(row.fiveLevelImbalance)||Math.abs(tilt-row.fiveLevelImbalance)>0.005)return {error:'Depth disagrees with reported imbalance.'};
 const bp=b[0][0],ap=a[0][0],spreadBps=20000*(ap-bp)/(ap+bp);
 const side=Math.sign(tilt),largest=Math.max(...(side>0?b:a).map(v=>v[1]));
 const residual=(bid-ask-side*largest)/(bid+ask-(side?largest:0));
 return {spreadBps,residual,robust:side!==0&&residual*side>0,share:largest/Math.max(bid,ask)};
}
