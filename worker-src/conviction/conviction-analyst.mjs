import { officialAuditBars } from './score-cohorts.mjs';
import math from './conviction-math.cjs';

const round = n => Math.round(n * 100) / 100;
const pct = (a,b) => (a/b-1)*100;

export function reviewStock(row, history, market) {
  const bars = [];
  let factor = 1;
  for (const packet of history) {
    const bar = packet[row.symbol];
    if (!bar || !(bar[0]>0 && bar[3]>0 && bar[1]>=Math.max(bar[0],bar[3]) && bar[2]>0 && bar[2]<=Math.min(bar[0],bar[3]))) {
      return { side:'incomplete',reason:'Missing or inconsistent NSE price history' };
    }
    if (bars.length) {
      if (!(bar[4]>0)) return { side:'incomplete',reason:'Unresolved corporate action' };
      factor *= bar[4];
    }
    bars.push({high:bar[1]*factor,low:bar[2]*factor,close:bar[3]*factor});
  }
  const close = bars.at(-1).close;
  const week = pct(close,bars.at(-6).close), month = pct(close,bars[0].close);
  const relative = month - market;
  const mean = bars.slice(1).reduce((sum,b)=>sum+b.close,0)/20;
  const ranges = bars.slice(1).map((b,i)=>100*(Math.max(b.high,bars[i].close)-Math.min(b.low,bars[i].close))/bars[i].close);
  const range = ranges.slice(-14).reduce((sum,n)=>sum+n,0)/14;
  const stats = {week:round(week),month:round(month),relative:round(relative),range:round(range),mean:round(mean/factor)};
  const reject = reason=>({...stats,side:'pass',reason});
  if (row.turnoverCr < 10) return reject('Turnover below ₹10 crore');
  if (row.upcomingEvent?.daysUntil != null && row.upcomingEvent.daysUntil>=0 && row.upcomingEvent.daysUntil<=2) return reject('Corporate event within two days');
  if (range>5) return reject('Average daily true range exceeds 5%');
  if (Math.abs(pct(close,mean))>2.5*range) return reject('Price too far from the 20-session average');
  if (!Number.isFinite(row.deliveryPct) || !Number.isFinite(row.relativeTurnover)) return reject('Participation data unavailable');
  const side = close>mean ? 1 : -1;
  if (week*side<=0 || relative*side<=0 || month*side<=0) return reject('Trend and relative strength disagree');
  const short = side*row.shortScore>=60, swing = side*row.swingScore>=60;
  if (!short && !swing) return reject('No 60-point signal in the trend direction');
  const streak = side>0 ? row.accumulationStreak : row.distributionStreak;
  const futures = row.futuresRegime === (side>0?'Long buildup':'Short buildup');
  const participation = row.relativeTurnover>=1.25 && side*row.change>0 && row.deliveryPct>=40;
  if (!participation && !(streak>=2) && !futures) return reject('Participation lacks confirmation');
  const reason = [participation?'Turnover and delivery':null,streak>=2?(side>0?'Accumulation':'Distribution'):null,futures?'Futures buildup':null].filter(Boolean).join(' + ');
  return {...stats,side:side>0?'bullish':'bearish',short,swing,reason};
}

export async function analystReview(db,P,Public,scan) {
  const cacheKey = 'analyst-v1:'+scan.date+':'+scan.fetchedAt;
  const run = async()=>{
    await db.prepare('CREATE TABLE IF NOT EXISTS conviction_analyst (id TEXT PRIMARY KEY, payload TEXT NOT NULL)').run();
    const saved=await db.prepare('SELECT payload FROM conviction_analyst WHERE id=?').bind(cacheKey).first('payload');
    if(saved)return JSON.parse(saved);
    const index=await Public.history('NIFTY','3mo');
    const bars=math.cleanCompletedDailyBars(index.bars,Date.now(),true).filter(b=>b.d<=scan.date).slice(-21);
    if(bars.length!==21 || bars.at(-1).d!==scan.date) return {date:scan.date,status:'Waiting for matching Nifty 50 history'};
    const dates=bars.map(b=>b.d);
    await officialAuditBars(db,P,'',dates);
    const loaded=(await db.prepare('SELECT date FROM conviction_exchange_days WHERE date BETWEEN ? AND ?').bind(dates[0],scan.date).all()).results;
    const count=dates.filter(d=>loaded.some(r=>r.date===d)).length;
    if(count<21)return {date:scan.date,status:'Loading verified NSE sessions',count};
    const packets=[];
    for (let i=0;i<dates.length;i+=5) {
      const batch=dates.slice(i,i+5);
      const rows=(await db.prepare('SELECT date,prices FROM conviction_exchange_days WHERE date BETWEEN ? AND ? ORDER BY date').bind(batch[0],batch.at(-1)).all()).results;
      for(const date of batch) packets.push(JSON.parse(rows.find(r=>r.date===date).prices));
    }
    const market=pct(bars.at(-1).c,bars[0].c);
    const reviews=Object.fromEntries(scan.rows.map(r=>[r.symbol,reviewStock(r,packets,market)]));
    const report={date:scan.date,fetchedAt:scan.fetchedAt,market:round(market),reviews};
    await db.prepare('INSERT OR IGNORE INTO conviction_analyst VALUES (?,?)').bind(cacheKey,JSON.stringify(report)).run();
    return report;
  };
  return P.cached(cacheKey,run,2000);
}
