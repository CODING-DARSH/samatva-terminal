export function breakdown(all,filters={}){
 const {kind,side,party}=filters
 const q=String(party||'').trim().toUpperCase().slice(0,80)
 const rows=all.filter(r=>(!kind||r.kind===kind||r.sources?.includes(kind))&&(!side||r.side===side)&&(!q||[r.client,r.role,r.category].some(x=>x?.toUpperCase().includes(q))))
 const groups=new Map(),days=new Map()
 let missing=0,buys=0,sells=0,pledges=0,pit=0,notices=0,market=0
 for(const r of rows){
  if(r.kind==='SAST'){notices++;continue}
  if(r.side==='PLEDGE'){pledges++;continue}
  const insider=r.kind==='PIT'
  if(insider)pit++
  else{
   if(!['BUY','SELL'].includes(r.side)||!Number.isFinite(r.value)||r.value<0){missing++;continue}
   market++
   if(Number.isFinite(r.value)&&/Mutual|Insurance|FII|AIF/.test(r.category)){
    const item=days.get(r.date)||{date:r.date,net:0,total:0}
    item.net+=r.side==='BUY'?r.value:-r.value
    item.total+=r.value
    days.set(r.date,item)
   }
   if(r.side==='BUY')buys+=r.value
   if(r.side==='SELL')sells+=r.value
  }
  if(!r.client||!r.symbol||!(r.qty>0))continue
  const key=JSON.stringify([r.symbol,r.client.toUpperCase().trim(),insider])
  if(!groups.has(key))groups.set(key,{symbol:r.symbol,name:r.client,category:r.category,insider,buy:0,sell:0,gross:0,days:new Set(),missing:0})
  const g=groups.get(key)
  g.days.add(r.date)
  if(r.side==='BUY')g.buy+=r.qty
  if(r.side==='SELL')g.sell+=r.qty
  if(Number.isFinite(r.value))g.gross+=r.value
  else g.missing++
 }
 const leaders=[...groups.values()].map(x=>({...x,days:x.days.size})).sort((a,b)=>b.gross-a.gross)
 const common=new Map()
 for(const g of leaders){
  const key=g.name.toUpperCase().trim()
  if(!common.has(key))common.set(key,new Set())
  common.get(key).add(g.symbol)
 }
 const overlap=[...common].filter(([,set])=>set.size>1).sort((a,b)=>b[1].size-a[1].size).slice(0,15).map(([name,set])=>({name,symbols:[...set]}))
 return {rows,summary:{missing,overlap,days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),buys,sells,pledges,pit,notices,market,leaders:leaders.slice(0,10),repeat:leaders.filter(x=>x.days>1).slice(0,10)}}
}
