import {gated} from './forward-math.js';
import {horizonCheck} from './review-quality.js';
const num=Number.isFinite;
const up=b=>b==='BULLISH'?1:b==='BEARISH'?-1:0;
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function quarterKey(period){
 const a=/^(\d{4})-(\d{2})-\d{2}$/.exec(period),b=/^([A-Za-z]{3}) (\d{4})$/.exec(period);
 if(!a&&!b)return null;
 const m=a?+a[2]:months.indexOf(b[1])+1;
 return [3,6,9,12].includes(m)?+(a?a[1]:b[2])*4+m/3-1:null;
}
export function financialTrend(rows){
 const map=new Map();
 for(const x of rows||[]){
  const k=quarterKey(x.period);if(k==null)continue;
  map.set(k,map.has(k)?null:x);
 }
 const k=Math.max(...map.keys()),last=map.get(k),prior=map.get(k-1);
 function growth(key,offset){
  const v=map.get(k-offset)?.[key],base=map.get(k-offset-4)?.[key];
  return num(v)&&num(base)&&base>0?100*(v/base-1):null;
 }
 const sales=growth('sales',0),profit=growth('profit',0),previousSales=growth('sales',1),previousProfit=growth('profit',1);
 const ready=[sales,profit,previousSales,previousProfit].every(num);
 return {last,prior,sales,profit,previousSales,previousProfit,ready,
  margin:num(last?.opm)&&num(map.get(k-4)?.opm)?last.opm-map.get(k-4).opm:null,
  accelerating:ready&&sales>0&&profit>0&&sales>previousSales&&profit>previousProfit,
  declining:ready&&sales<0&&profit<0&&sales<previousSales&&profit<previousProfit};
}
export function regime(m){
 if(!num(m?.breadthAd)||typeof m?.niftyAboveEma50!=='boolean')return 'Unknown';
 if(m.niftyAboveEma50&&m.breadthAd>1)return 'Broad advance';
 if(!m.niftyAboveEma50&&m.breadthAd<1)return 'Broad decline';
 return 'Mixed';
}
export function screen(row,macro){
 const s=up(row?.shortBias),l=up(row?.swingBias),dir=s&&s===l?s:0;
 const market=regime(macro),sign=market==='Broad advance'?1:market==='Broad decline'?-1:0;
 const conflict=!!(s*l<0||dir&&(dir*sign<0||dir===1&&row.distributionStreak>=2||dir===-1&&row.accumulationStreak>=2));
 const aligned=!!(dir&&dir===sign&&!conflict&&row.turnoverCr>=10);
 return {dir,market,conflict,aligned};
}
export function classify(text){
 const patterns=[
 ['Governance',/auditor.*resign|fraud|default on|forensic audit|regulatory penalty/i],
 ['Capital change',/preferential|dilution|warrant|rights issue|buy.?back|demerger|amalgamation|stock split/i],
 ['Order or contract',/order win|award.*contract|receipt of order|secur.*order|purchase order|letter of award/i],
 ['Expansion',/capacity|commissioning|commercial production|new plant/i],
 ['Regulatory',/approval|licen[cs]e|USFDA/i],
 ['Credit',/rating|debt repayment|redemption of debt/i],
 ['Results',/financial results|quarterly results|earnings/i],
 ['Management',/transcript|presentation|investor meet|annual report/i]];
 return patterns.find(([,re])=>re.test(text))?.[0]||'Other';
}
export function judge({scan,row,dossier:d,entry,date,trend,events,ownership,insider,records,scanFailed,forward}){
 const {dir,market,conflict,aligned}=screen(row,scan?.macro);
 const veto=[],wait=[];
 const current=!!(!scanFailed&&date&&scan?.date===date&&scan.expectedDate===date&&row&&d?.symbol===row.symbol&&d?.asOfDate===date);
 if(scanFailed)wait.push('Refresh failed. Recheck NSE scores before relying on this review.');
 else if(!current)wait.push('Scan, listing and audit dates are missing or do not match.');
 if(entry?.risks?.length)veto.push(...entry.risks);
 if(num(row?.turnoverCr)&&row.turnoverCr<10)veto.push('Turnover below ₹10 crore.');
 if(!num(row?.turnoverCr))wait.push('Turnover unknown.');
 if(conflict)veto.push('Direction conflicts with the other horizon, market or flow streak.');
 if(entry&&dir<0)veto.push('Long setup conflicts with bearish scan.');
 if(!dir)wait.push('No common direction across both horizons.');
 if(!aligned)wait.push('Market and liquidity alignment unconfirmed.');
 if(!trend.ready)wait.push('Comparable earnings missing.');
 if(trend.declining&&dir>0)wait.push('Sales and profit are declining faster.');
 if(trend.accelerating&&dir<0)wait.push('Sales and profit are accelerating.');
 if(!events?.available||!events.asOf||events.asOf<date||!Array.isArray(events.events))wait.push('Event calendar unavailable.');
 if(events?.events?.some(x=>num(x.daysUntil)&&x.daysUntil>=0&&x.daysUntil<=2&&x.hazardLevel==='HIGH'))veto.push('Material event within two calendar days.');
 if(!ownership?.some(x=>quarterKey(x.period)!=null&&num(x.promoter)))wait.push('Exchange ownership missing.');
 if(!insider?.rows?.length)wait.push('Insider feed unavailable.');
 if(!records?.some(x=>num(x.outcome?.actual)))wait.push('No management target with a verified outcome.');
 if(d?.killSwitches?.length)veto.push(...d.killSwitches);
 const checks=[7,42].map(days=>{
  const check=horizonCheck(scan,row,d,days);
  if(gated(forward,days,check.score))return {...check,verified:false,reason:'Paused by forward review'};
  if(forward!==undefined&&check.verified&&(!forward||forward.latest!==scan?.date||forward.calendarPending))return {...check,verified:false,reason:'Archive verification pending'};
  return check;
 });
 if(!checks.some(c=>c.verified))wait.push('Neither holding period has both a qualifying signal and verified forward support.');
 return {state:veto.length?'RISK VETO':wait.length?'WAIT':'RESEARCH REVIEW',veto,wait,dir,market,current,checks};
}
