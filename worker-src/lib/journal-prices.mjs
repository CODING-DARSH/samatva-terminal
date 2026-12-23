import calendar from './sector-intelligence.cjs'
export async function journalPrices(req,env){
 const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}})
 if(req.method!=='GET')return reply({},405)
 const params=new URL(req.url).searchParams
 const symbols=[...new Set((params.get('symbols')||'').split(','))]
 if(!symbols.length||symbols.length>60||symbols.some(s=>!/^[-A-Z0-9&.]{1,30}$/.test(s)))return reply({},400)
 const now=Date.now(),end=calendar.lastExpected(now)
 if(!end)return reply({error:'Exchange calendar needs verification'},503)
 const provisional=!calendar.isVerifiedYear(end)
 const start=new Date(Date.parse(end)-220*86400000).toISOString().slice(0,10)
 const dates=calendar.sessionDates(start,end).slice(-126),prices={}
 if(!dates.length)return reply({dates,prices,calendarProvisional:provisional})
 const sql='SELECT date,'+symbols.map((_,i)=>'json_extract(prices,?) AS a'+i).join(',')+' FROM conviction_exchange_days WHERE date BETWEEN ? AND ?'
 const {results}=await env.SAMATVA_DB.prepare(sql).bind(...symbols.map(s=>'$."'+s+'"'),dates[0],end).all()
 for(const r of results){
  prices[r.date]={}
  symbols.forEach((s,i)=>{if(r['a'+i])prices[r.date][s]=JSON.parse(r['a'+i])})
 }
 return reply({dates,prices,calendarProvisional:provisional})
}
