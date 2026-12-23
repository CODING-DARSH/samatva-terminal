export function flowReading(net,month){
 if(!Number.isFinite(net))return 'Flow unavailable'
 const flow=net>250?'Net buy > ₹250 Cr':net< -250?'Net sell > ₹250 Cr':net>0?'Net buy':net<0?'Net sell':'Flat flow'
 return flow+' · '+(!Number.isFinite(month)?'1M unavailable':month>0?'1M up':month<0?'1M down':'1M flat')
}
export function ranks(rows){
 const valid=rows.filter(r=>Number.isFinite(r.netLatestHalfCr))
 return [valid.filter(r=>r.netLatestHalfCr>0).sort((a,b)=>b.netLatestHalfCr-a.netLatestHalfCr),valid.filter(r=>r.netLatestHalfCr<0).sort((a,b)=>a.netLatestHalfCr-b.netLatestHalfCr)]
}
