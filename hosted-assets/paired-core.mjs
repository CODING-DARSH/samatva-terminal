import {summarize,confirmed} from './signal-core.mjs'
export function support(row){
 const {shortScore:a,swingScore:b}=row||{}
 if(![a,b].every(v=>Number.isFinite(v)&&Math.abs(v)<=100))return 'Unknown'
 if(a>=60&&b>=60)return 'Strong agreement'
 if(a>=25&&b>=25)return 'Both bullish'
 if(a<=-25||b<=-25)return 'Opposing evidence'
 if(b>=25)return 'Swing support'
 if(a>=25)return 'Short support'
 return 'Neutral'
}
export function capture(row,setup,status,date,source,horizon,at){
 const dual=support(row)
 const usable=!!row&&dual!=='Unknown'&&Number.isFinite(row.turnoverCr)&&!['Date mismatch','Price mismatch','Unverified'].includes(status)&&setup?.status==='OK'&&setup.symbol===row.symbol&&setup.asOfDate===date&&setup.currency==='INR'&&Array.isArray(setup.gatesFailed)&&!setup.gatesFailed.some(x=>String(x).startsWith('BENCHMARK_UNAVAILABLE'))
 const symbol=setup?.symbol||row?.symbol
 return {method:'Pair',id:['Pair','v1',date,symbol,horizon,usable?'matched':'unverified'].join('|'),date,symbol,source,horizon,at,label:status,usable,short:row?.shortScore,swing:row?.swingScore,radar:confirmed(setup||{}),verdict:setup?.verdict,conviction:dual==='Strong agreement'&&row.turnoverCr>=10,aligned:status.startsWith('Aligned'),inputs:{gates:setup?.gatesFailed,turnover:row?.turnoverCr,deliveryZ:row?.deliveryZScore,change:row?.change,close:row?.close,setupClose:setup?.lastClose,model:setup?.modelVersion,spacedCount:setup?.spacedCount,spacedSkill:setup?.spacedSkillPct,skill:setup?.brierSkillPct,prob:setup?.pLogistic,vcp:setup?.vcpContracting}}
}
export function pairedStats(rows,live=false){
 const pool=rows.filter(r=>Number.isFinite(r.net)&&!r.overlap)
 const metrics={
 'All comparable picks':()=>true,
 'Conviction ≥60 both':r=>r.conviction,
 'Breakout or pullback':r=>r.radar,
 'Both strict checks':r=>r.conviction&&r.radar,
 'Confirmed breakout':r=>r.radar&&r.verdict!=='ACTIONABLE_PULLBACK',
 'Confirmed pullback':r=>r.radar&&r.verdict==='ACTIONABLE_PULLBACK',
 'Setup not confirmed':r=>!r.radar,
 'Both scores ≥25':r=>r.short>=25&&r.swing>=25,
 '≥25 plus setup':r=>r.short>=25&&r.swing>=25&&r.radar,
 'Swing ≥25':r=>r.swing>=25
 }
 if(live)metrics['Final aligned status']=r=>r.aligned
 const base=summarize(pool)
 return Object.entries(metrics).map(([name,fn])=>{
  const picked=pool.filter(fn),other=pool.filter(r=>!fn(r)),stats=summarize(picked)
  return {name,...stats,dates:new Set(picked.map(r=>r.date)).size,lift:stats.n?stats.mean-base.mean:null,missed:other.filter(r=>r.net>0).length,avoided:other.filter(r=>r.net<0).length}
 })
}
