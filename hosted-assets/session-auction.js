export const defaults={model:'triangular-close',area:.7,secondary:.85,separation:3,unstable:2,prominence:.05,lookback:10,atrFraction:.05};
export const quality={tick:'HIGH','1m':'MODERATE','5m':'LOW CONFIDENCE'};
export function session(t){
 const iso=new Date(t+19800000).toISOString(),minute=Number(iso.slice(11,13))*60+Number(iso.slice(14,16));
 return minute>=555&&minute<930?iso.slice(0,10):null;
}
export function allocate(b,step,model=defaults.model){
 if(!(step>0&&Number.isFinite(step)&&Number.isFinite(b.v)&&b.v>=0&&b.l>0&&b.h>=b.c&&b.c>=b.l))throw Error('Invalid auction input');
 const id=p=>Math.floor(Number((p/step).toFixed(9))),first=id(b.l),last=id(b.h);
 if(last-first>100000)throw Error('Bin size too small');
 if(b.h===b.l)return [[first,b.v]];
 const peak=model==='triangular-typical'?(b.h+b.l+b.c)/3:b.c,range=b.h-b.l;
 function cdf(x){
  if(x<=b.l)return 0;if(x>=b.h)return 1;
  if(model==='uniform')return (x-b.l)/range;
  return x<peak?(x-b.l)**2/(range*(peak-b.l)):1-(b.h-x)**2/(range*(b.h-peak));
 }
 const out=[];let used=0;
 for(let i=first;i<=last;i++){const fraction=cdf((i+1)*step)-cdf(i*step);if(fraction<=0)continue;
 const qty=(i+1)*step>=b.h?b.v-used:Math.min(b.v-used,b.v*fraction);out.push([i,qty]);used+=qty}
 return out;
}
export function profile(rows,step,resolution,options={}){
 const cfg={...defaults,...options},bins=new Map(),recent=new Map(),buy=new Map(),sell=new Map();
 let total=0,moment=0,date;
 for(const b of rows){
 const day=session(b.t);if(!day||!options.multiSession&&date&&day!==date||!quality[resolution])throw Error('Invalid session or resolution');date=day;
 for(const [i,v] of allocate(b,step,cfg.model)){if(!v)continue;
 bins.set(i,(bins.get(i)||0)+v);recent.set(i,b.t);if(resolution==='tick'&&['buy','sell'].includes(b.side)){const side=b.side==='buy'?buy:sell;side.set(i,(side.get(i)||0)+v)}
 total+=v;moment+=v*(resolution==='tick'?b.c:(i+.5)*step);}
 }
 if(!total)return null;
 const ids=[...bins.keys()],first=Math.min(...ids),last=Math.max(...ids),center=i=>(i+.5)*step,vol=i=>bins.get(i)||0;
 if(last-first>100000)throw Error("Auction bin span too large");
 const rank=(a,b)=>vol(b)-vol(a)||Math.abs(center(a)-moment/total)-Math.abs(center(b)-moment/total)||recent.get(b)-recent.get(a)||a-b;
 const poc=ids.sort(rank)[0];let low=poc,high=poc,mass=vol(poc);
 while(mass<cfg.area*total&&(low>first||high<last)){
 if(low===first||high<last&&vol(high+1)+vol(high+2)>=vol(low-1)+vol(low-2)){for(let n=0;n<2&&high<last;n++)mass+=vol(++high)}
 else for(let n=0;n<2&&low>first;n++)mass+=vol(--low);
 }
 const max=vol(poc),peaks=[],troughs=[];
 for(let i=first;i<=last;i++){const v=vol(i),left=vol(i-1),right=vol(i+1);
 if(v>left&&v>=right)peaks.push(i);
 if(i>first&&i<last&&Math.min(left,right)-v>=max*cfg.prominence)troughs.push(i);}
 const second=peaks.sort(rank).find(i=>Math.abs(i-poc)>cfg.separation&&vol(i)>=max*cfg.secondary);
 return {resolution,confidence:quality[resolution],date,step,lo:first*step,volumes:Array.from({length:last-first+1},(_,k)=>vol(first+k)),max,total,poc:center(poc),poc2:second===undefined?null:center(second),vah:(high+1)*step,val:low*step,hvn:peaks.filter(i=>vol(i)-Math.max(vol(i-1),vol(i+1))>=max*cfg.prominence).map(center),lvn:troughs.map(center),buy,sell};
}
