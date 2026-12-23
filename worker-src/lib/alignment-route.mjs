import seed from './alignment-seed.json' with {type:'json'};
import calendar from './sector-intelligence.cjs';
import {readIndex,readOI,combine} from './market-alignment.mjs';
const cache=new Map();
async function reports(date){
 const tag=date.split('-').reverse().join('')+'.csv';
 async function report(path){
  for(const host of ['nsearchives','archives']){
   try{
    const response=await fetch('https://'+host+'.nseindia.com/content/'+path+tag,{signal:AbortSignal.timeout(5500),cf:{cacheTtl:3600,cacheEverything:true}});
    if(response.ok){
     const body=await response.text();
     if(body.includes('Future Index Long')||body.includes('Nifty 50,'))return body;
    }
   }catch{}
  }
  throw Error('Report pending');
 }
 const [index,oi]=await Promise.all([report('indices/ind_close_all_'),report('nsccl/fao_participant_oi_')]);
 return {date,...readIndex(index,date),long:readOI(oi,date)};
}
export async function alignment(env,date){
 const now=Date.now();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!(now-Date.parse(date)<14*86400000&&Date.parse(date)<=now+19800000))return null;
 const cached=cache.get(date);
 if(cached?.until>now)return cached.data;
 const data=(async()=>{
  let dates=calendar.sessionDates(new Date(Date.parse(date)-14*86400000).toISOString().slice(0,10),date).slice(-6);
  if(!date.startsWith('2026-')){
   const rows=await env.SAMATVA_DB.prepare("SELECT day FROM emerging_daily WHERE exchange='NSE' AND day<=? ORDER BY day DESC LIMIT 6").bind(date).all();
   dates=rows.results.map(r=>r.day).reverse();
  }
  if(dates.length!==6||dates.at(-1)!==date)return null;
  const get=d=>reports(d).catch(()=>seed[d]?.date===d?seed[d]:null);
  const [before,after]=await Promise.all([get(dates[0]),get(date)]);
  return combine(before,after);
 })().catch(()=>null);
 cache.set(date,{until:now+30000,data});
 if(cache.size>16)cache.delete(cache.keys().next().value);
 const result=await data;
 if(result)cache.set(date,{until:now+3600000,data});
 return result;
}