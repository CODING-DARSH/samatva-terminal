import calendar from './sector-intelligence.cjs';
export async function paperWindow(env,url,now=Date.now()){
 const symbol=url.searchParams.get('symbol')||'',at=Number(url.searchParams.get('at'));
 if(!/^[A-Z0-9][A-Z0-9&.-]{0,28}$/.test(symbol)||!Number.isSafeInteger(at)||at>now||at< Date.parse('2026-12-13'))return Response.json({error:'Invalid observation'},{status:400});
 const date=t=>new Date(t+19800000).toISOString().slice(0,10);
 const through=date(Math.min(now,at+15*86400000));
 const dates=calendar.sessionDates(date(at),through).filter(d=>Date.parse(d+'T09:15:00+05:30')>at&&Date.parse(d+'T15:30:00+05:30')<=now).slice(0,5);
 const packet={symbol,at,dates,days:[],calendarPending:!calendar.isVerifiedYear(through)&&dates.length<5};
 if(dates.length){
  const query=env.SAMATVA_DB.prepare('SELECT date,json_extract(prices,?) AS bar FROM conviction_exchange_days WHERE date BETWEEN ? AND ? ORDER BY date');
  const {results}=await query.bind('$.'+JSON.stringify(symbol),dates[0],dates.at(-1)).all();
  packet.days=dates.map(d=>{
   const raw=results.find(x=>x.date===d)?.bar;
   if(!raw)return null;
   const [o,h,l,c,factor]=JSON.parse(raw);
   return {d,o,h,l,c,factor};
  });
 }
 return Response.json(packet);
}