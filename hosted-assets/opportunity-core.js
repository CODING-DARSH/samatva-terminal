import {scanIssue} from './closing-quality.js';
import {financialTrend,quarterKey} from './decision-core.js';
import {eligible} from './research-depth-core.js';
import {priceCheck,calendarFor} from './review-quality.js';
const finite=Number.isFinite;
const day=86400000;
const age=(date,now)=>(now-Date.parse(date))/day;
export const percent=n=>finite(n)?(n>0?'+':'')+n.toFixed(1)+'%':'—';
export function earnings(symbol,f,p,now){
 const options=[];
 if(f?.symbol===symbol)for(const scope of ['consolidated','standalone']){
  const rows=eligible(f.rows,scope,'quarterly').map(x=>({period:x.period,sales:x.revenue,profit:x.netProfit}));
  options.push({source:'NSE '+scope,...financialTrend(rows)});
 }
 if(p?.symbol===symbol&&Array.isArray(p.quarters))options.push({source:'Company profile',...financialTrend(p.quarters)});
 const best=options.filter(o=>o.last).sort((a,b)=>quarterKey(b.last.period)-quarterKey(a.last.period)||Number(b.ready)-Number(a.ready))[0];
 if(!best)return null;
 const k=quarterKey(best.last.period),end=Date.UTC(Math.floor(k/4),(k%4+1)*3,0);
 return {...best,current:end<=now&&now-end<=165*day};
}
export function prepare({date,scan,context,board,pit,calendar,now}){
 const issues=[];
 const problem=scanIssue(scan,null,now);
 if(problem)issues.push(problem);
 const current=stamp=>finite(stamp)&&stamp<=now&&now-stamp<=4*day;
 if(!date||!finite(age(date,now))||age(date,now)>5||age(date,now)<0||scan?.date!==date||scan?.expectedDate!==date||!scan?.rows?.length)issues.push('Closing scan missing, stale or out of sync');
 if(!context||context.date!==date||!finite(context.small))issues.push('Benchmark unavailable for this close');
 if(!board?.items||board.archive||!current(board.latest)||!current(board.retrieved))issues.push('Announcements missing or archived');
 if(!pit?.rows?.length||pit.archive||!current(pit.rows[0]?.stamp))issues.push('Insider feed missing or archived');
 const map=new Map();
 if(!problem)for(const r of scan.rows)map.set(r.symbol,r);
 const index=(rows,n)=>{
  const m=new Map();
  for(const x of Array.isArray(rows)?rows:[])if(x?.symbol&&finite(x.stamp)&&x.stamp<=now&&now-x.stamp<=n*day){
   if(!m.has(x.symbol))m.set(x.symbol,[]);
   m.get(x.symbol).push(x);
  }
  return m;
 };
 return {date,now,scan,context,issues,map,calendar,filings:index(board?.items,7),insiders:index(pit?.rows,12)};
}
function ownership(p,now){
 const by=new Map();
 for(const x of p?.shareholding||[]){
  const k=quarterKey(x.period);
  if(k!=null)by.set(k,by.has(k)?null:x);
 }
 const k=Math.max(...by.keys()),a=by.get(k),b=by.get(k-1);
 if(!a||!b||![a.fii,a.dii,b.fii,b.dii].every(x=>finite(x)&&x>=0&&x<=100))return null;
 const end=Date.UTC(Math.floor(k/4),(k%4+1)*3,0);
 if(end>now||now-end>165*day)return null;
 return {period:a.period,change:a.fii+a.dii-b.fii-b.dii};
}
export function evaluate(r,data,extra){
 const {symbol}=r,{date,context,now}=data;
 const row=data.map.get(symbol),filings=data.filings.get(symbol)||[],insiders=data.insiders.get(symbol)||[];
 const risk=[...(r.risks||[])],wait=[...data.issues],facts=[];
 const level=r.setup==='Breakout'?r.ceiling:r.setup==='Reclaimed support'?r.floor:r.support;
 const distance=finite(r.close)&&finite(level)&&level>0&&r.close>level?100*(1-level/r.close):null;
 const lead=finite(context?.small)&&context.date===date&&finite(r.week)?r.week-context.small:null;
 if(!finite(row?.shortScore)||!finite(row?.swingScore))wait.push('Incomplete directional scores');
 if(!row||!(row.close>0))wait.push('Missing or ambiguous closing price');
 if(priceCheck({date,scan:data.scan,entry:r,row}).conflict)risk.push('Closing prices conflict');
 if(r.state!=='Research queue'||r.setup==='No setup')wait.push('No eligible long setup');
 if(!finite(distance)||distance>6)risk.push('Invalidation level missing or over 6% away');
 if(!(r.median>=1000&&r.value>=1000))risk.push('Turnover below ₹10 cr today or at the 20-session median');
 if(row?.distributionStreak>=2||row?.swingScore<=-25||row?.shortScore<=-25)risk.push('Distribution or bearish conviction');
 const accumulation=row?.accumulationStreak>=2||(row?.deliveryPct>=40&&row?.relativeTurnover>=1.25&&r.day>0);
 if(!accumulation)wait.push('Accumulation unconfirmed');
 if(!(lead>0))wait.push('No verified five-session lead');
 const events=extra?.events??calendarFor(data.calendar,symbol,date);
 if([row?.upcomingEvent,...(events?.events||[])].some(e=>finite(e?.daysUntil)&&e.daysUntil>=0&&e.daysUntil<=2&&e.hazardLevel==='HIGH'))risk.push('Material event within two days');
 const buys=insiders.filter(x=>/promoter/i.test(x.role)&&x.buy>0);
 const sells=insiders.some(x=>/promoter/i.test(x.role)&&x.sell>0);
 if(sells||insiders.some(x=>x.pledge>0))risk.push('Promoter disposal or reported pledge');
 const flag=filings.find(x=>['Pledge','Warrants'].includes(x.category)||x.flags?.some(t=>/termination|withdrawal|dilution|enforcement|transfer between/i.test(t)));
 if(flag)risk.push('Review '+flag.category.toLowerCase()+' filing and terms');
 const candidate=filings.find(x=>['Contract','Agreement','Credit'].includes(x.category)&&Array.isArray(x.flags)&&!x.flags.length&&x.url&&x.published&&!/downgrad|negative watch|cancel|terminat|lowest bidder|non.binding/i.test([x.note,x.summary].join(' ')));
 if(!candidate)wait.push('No clear recent catalyst for review');
 const filing=flag||candidate||filings[0];
 const profile=extra?.profile?.symbol===symbol?extra.profile:null;
 const inst=ownership(profile,now);
 const t=earnings(symbol,extra?.financials,profile,now);
 const precheck=!risk.length&&!wait.length;
 if(extra){
  if(!events?.available||events.asOf<date||!events.asOf||!Array.isArray(events.events)||events.symbol!==symbol)wait.push('Event calendar incomplete');
  if(!t?.current||!t.ready)wait.push('Comparable current earnings missing');
  else if(!t.accelerating)wait.push('Revenue and profit growth are not both accelerating');
  if(!buys.length&&!(inst?.change>0))wait.push('No promoter acquisition or verified institutional increase');
 }
 facts.push(['Business growth',t?.ready?t.last.period+' · YoY sales '+percent(t.sales)+' · profit '+percent(t.profit)+' · '+t.source:extra?'Insufficient quarterly comparisons':'Pending financial review']);
 facts.push(['Ownership',buys.length+' promoter acquisition reports · '+(inst?inst.period+' combined FII/DII change '+inst.change.toFixed(2)+' pp':'Institutional change unavailable')]);
 facts.push(['Filing',filing?[filing.category,filing.published,...(filing.flags||[])].join(' · '):'No matching filing in the feed']);
 facts.push(['Participation',(finite(lead)?lead.toFixed(2)+' pp vs Smallcap 250':'Benchmark unavailable')+' · '+(row?.accumulationStreak??'—')+' accumulation sessions · '+(finite(row?.deliveryPct)?row.deliveryPct+'% delivered':'Delivery missing')]);
 facts.push(['Risk',finite(distance)?'Close below ₹'+level.toFixed(2)+' invalidates this setup · '+distance.toFixed(2)+'% below reference close':'No usable price level']);
 return {symbol,setup:r.setup,level,distance,lead,filing,facts,risk,wait,precheck,checked:!!extra,state:risk.length?'Risk':wait.length?'Wait':!extra?'Pending':'Review'};
}
export function settle(record,days){
 if(!days?.length)return {state:'Pending'};
 let entry,last,exit,adverse=0;
 for(const b of days.slice(0,5)){
  if(!b||![b.o,b.h,b.l,b.c].every(Number.isFinite)||!(b.o>0&&b.l>0&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c)&&b.h>b.l&&b.factor===1))return {state:'Unresolved'};
  entry??=b.o;
  if(entry<=record.level)return {state:'Skipped gap'};
  last=b.c;
  if(exit)return {state:'Invalidated',net:100*(b.o/entry-1)-0.5,adverse:Math.max(adverse,100*(1-b.o/entry)),exit:b.d};
  adverse=Math.max(adverse,100*(1-b.l/entry));
  if(last<record.level)exit=true;
 }
 if(days.length<5)return {state:exit?'Exit next open':'Pending'};
 return {state:exit?'Invalidated':'Completed',net:100*(last/entry-1)-0.5,adverse,exit:days[4].d};
}
