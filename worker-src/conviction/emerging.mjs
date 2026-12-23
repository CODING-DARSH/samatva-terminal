import {withEmergingTables} from '../lib/emerging-storage.mjs';
import Public from '../cloud/public-data.cjs';
import P from '../cloud/providers.cjs';

const median = values => {
  const sorted=values.slice().sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return (sorted[mid]+sorted[sorted.length-1-mid])/2;
};
const round = x=>Math.round(x*100)/100;
const pct = (a,b)=>100*(a/b-1);
const ist = t=>new Date(t+19800000).toISOString().slice(0,10);
const model='emerging-2';

export function assess(bars) {
  if(bars.length!==21 || bars.some(b=>!b))return null;
  const [close,high,low,volume,value,trades]=bars[20];
  const prior=bars.slice(0,20);
  const ceiling=Math.max(...prior.map(b=>b[1]));
  const base=Math.min(...prior.map(b=>b[2]));
  const support=Math.min(...bars.slice(-5).map(b=>b[2]));
  const typical=median(prior.map(b=>b[3]));
  const liquidity=median(prior.map(b=>b[4]));
  const activity=volume/typical;
  const day=pct(close,bars[19][0]),week=pct(close,bars[15][0]),month=pct(close,bars[0][0]);
  const range=median(bars.slice(-14).map(b=>100*(b[1]-b[2])/b[0]));
  const location=high>low?(close-low)/(high-low):0;
  const shock=bars.slice(1).some((b,i)=>Math.abs(pct(b[0],bars[i][0]))>8);
  const priorFloor=Math.min(...bars.slice(0,16).map(b=>b[2]));
  const washout=bars.slice(-5).some(b=>b[2]<priorFloor && b[0]>priorFloor && b[3]>=2*typical);
  const quiet=median(bars.slice(-5).map(b=>b[3]))<0.8*median(bars.slice(0,16).map(b=>b[3]));
  let setup='No setup';
  if(close>ceiling && activity>=1.5 && location>=0.65)setup='Breakout';
  else if(washout && close>priorFloor && day>0 && location>=0.6)setup='Reclaimed support';
  else if(month>=10 && Math.abs(week)<=4 && quiet && close>=0.85*ceiling)setup='Quiet pullback';
  else if(activity>=2 && day>=2 && close>=ceiling*0.94 && location>=0.5)setup='Volume expansion';
  const risks=[];
  if(shock)risks.push('Check corporate action or price gap');
  if(value<50 || liquidity<50)risks.push('Thin turnover');
  if(trades<100)risks.push('Few trades');
  if(range>=6)risks.push('Wide daily ranges');
  if(day>=8 || pct(close,support)>15)risks.push('Extended move');
  if(high===low)risks.push('Single-price session');
  const state=risks.length?'Risk review':setup==='No setup'?'No setup':'Research queue';
  return {state,setup,risks,close,day:round(day),week:round(week),month:round(month),volume:round(activity),
    value:round(value),median:round(liquidity),trades,range:round(range),support,ceiling,base,floor:priorFloor,location:round(location*100)};
}

export function parseDay(text,date,exchange) {
  const bse=exchange==='BSE', output={};
  const lines=text.trim().split(/\r?\n/);
  const header=lines.shift().split(',').map(x=>x.trim());
  const columns=(bse?['TradDt','TckrSymb','FinInstrmTp','ClsPric','HghPric','LwPric','TtlTradgVol','TtlTrfVal','TtlNbOfTxsExctd']:
    ['DATE1','SYMBOL','SERIES','CLOSE_PRICE','HIGH_PRICE','LOW_PRICE','TTL_TRD_QNTY','TURNOVER_LACS','NO_OF_TRADES']).map(k=>header.indexOf(k));
  if(columns.includes(-1))throw Error('Exchange format unavailable');
  for(const line of lines){
    const fields=line.includes('"')?line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/):line.split(',');
    const [d,symbol,type,...values]=columns.map(i=>fields[i]?.trim().replace(/^"|"$/g,''));
    if(bse?type!=='STK':!['EQ','SM','BE','ST'].includes(type))continue;
    if(!symbol || (bse?d!==date:Date.parse(d+' 00:00:00 GMT')!==Date.parse(date)))continue;
    const [c,h,l,v,amount,trades]=values.map(Number);
    if(!(c>=l && h>=c && l>0 && v>0 && amount>0 && trades>0))continue;
    output[symbol]=[c,h,l,v,bse?amount/100000:amount,trades,bse?'BSE':type];
  }
  if(Object.keys(output).length<1000)throw Error('Incomplete exchange file');
  return output;
}

async function getDay(date,exchange){
  const url=exchange==='BSE'
    ?'https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_'+date.replaceAll('-','')+'_F_0000.CSV'
    :'https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+date.split('-').reverse().join('')+'.csv';
  const options={headers:{'User-Agent':'Mozilla/5.0',Referer:exchange==='BSE'?'https://www.bseindia.com/':'https://www.nseindia.com/'},signal:AbortSignal.timeout(9000)};
  for(const endpoint of exchange==='NSE'?[url,url.replace('nsearchives.','archives.')]:[url]){
    try{
      const response=await fetch(endpoint,options);
      if(response.ok)return parseDay(await response.text(),date,exchange);
    }catch{}
  }
  throw Error('Exchange report pending');
}

async function build(db,exchange,dates,env) {
  const date=dates.at(-1);
  const saved=await db.prepare('SELECT payload FROM emerging_reviews WHERE model=? AND exchange=? AND day=?').bind(model,exchange,date).first('payload');
  if(saved)return JSON.parse(saved);
  const stored=(await db.prepare('SELECT day FROM emerging_daily WHERE exchange=? AND day>=? AND day<=?').bind(exchange,dates[0],date).all()).results;
  const have=new Set(stored.map(r=>r.day));
  const missing=dates.filter(d=>!have.has(d));
  const offset=missing.length ? Math.floor(Date.now()/5000)%missing.length : 0;
  const batch=[...missing.slice(offset),...missing.slice(0,offset)].slice(0,3);
  await Promise.allSettled(batch.map(async d=>{
    let packet;
    if(exchange==='NSE' && d>='2026-11-12' && d<='2026-12-11' && env.ASSETS){
      const seed=await env.ASSETS.fetch('https://equora-research.equora-public.workers.dev/history/nse-'+d+'.json');
      if(seed.ok && seed.headers.get('Content-Type')?.includes('json'))packet=await seed.json();
    }
    if(!packet)packet=await getDay(d,exchange);
    await db.prepare('INSERT OR IGNORE INTO emerging_daily VALUES (?,?,?)').bind(exchange,d,JSON.stringify(packet)).run();
    have.add(d);
  }));
  const remaining=missing.filter(d=>!have.has(d));
  if(remaining.length)return {exchange,date,loaded:21-remaining.length,pending:remaining.slice(-3)};
  const histories=new Map();
  for(let i=0;i<dates.length;i+=4){
    const days=dates.slice(i,i+4);
    const records=(await db.prepare('SELECT day, payload FROM emerging_daily WHERE exchange=? AND day BETWEEN ? AND ? ORDER BY day').bind(exchange,days[0],days.at(-1)).all()).results;
    for(const record of records){
      const idx=dates.indexOf(record.day);
      if(idx<0)continue;
      for(const [symbol,bar] of Object.entries(JSON.parse(record.payload))){
        if(!histories.has(symbol))histories.set(symbol,Array(21).fill(null));
        histories.get(symbol)[idx]=bar;
      }
    }
  }
  const rows=[];
  let total=0;
  for(const [symbol,bars] of histories){
    if(!bars[20])continue;
    total++;
    const review=assess(bars);
    if(review)rows.push({symbol,series:bars[20][6],...review});
  }
  const result={exchange,date,start:dates[0],total,rows,created:new Date().toISOString()};
  await db.prepare('INSERT OR IGNORE INTO emerging_reviews VALUES (?,?,?,?)').bind(model,exchange,date,JSON.stringify(result)).run();
  return result;
}

export async function emerging(env,exchange) {
  const db=env.SAMATVA_DB;
  return P.cached('emerging:'+exchange,async()=>{
    const india=new Date(Date.now()+19800000);
    const closed=india.getUTCHours()*60+india.getUTCMinutes()>=930;
    const index=await Public.history('NIFTY','3mo');
    const dates=[...new Set(index.bars.map(b=>ist(b.t)))].sort().filter(d=>d<ist(Date.now()) || (closed && d===ist(Date.now()))).slice(-21);
    if(dates.length!==21)throw Error('Calendar unavailable');
    return withEmergingTables(db,()=>build(db,exchange,dates,env));
  },2000);
}

export async function serveEmerging(request,env) {
  const exchange=new URL(request.url).searchParams.get('exchange');
  if(!['NSE','BSE'].includes(exchange))return Response.json({error:'Choose NSE or BSE'},{status:400});
  try{return Response.json(await emerging(env,exchange),{headers:{'Cache-Control':'no-store'}});}
  catch{return Response.json({error:'Exchange review unavailable. Retry the scan.'},{status:503});}
}
