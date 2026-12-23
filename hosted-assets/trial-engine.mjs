// Shared by the release importer and the local browser reader.
// Only market research columns cross this boundary. Do not forward raw export rows.
export const trialFiles=['TRIAL_SCREENER_SUMMARY.json','ALL_STOCKS_AUDIT.csv','POSITIONAL_1_4M_SCREENER.csv','VCP_WATCH.csv','WALK_FORWARD_MODELS.csv','PULLBACK_WATCHLIST.csv']
function readRows(text,keys){
 const columns=keys.split(' '),rows=[]
 let field='',row=[],quoted=false,index
 text=text.replace(/^\uFEFF/,'')+'\n'
 for(let i=0;i<text.length;i++){
  const ch=text[i]
  if(ch==='"'){
   if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted
  }else if(!quoted&&(ch===','||ch==='\n')){
   row.push(field.trim());field=''
   if(ch===',')continue
   if(row.length>1){
    if(!index){
     index=columns.map(k=>row.indexOf(k))
    }else{
     if(index.includes(-1))throw Error('Missing report field '+columns[index.indexOf(-1)])
     const out={}
     for(let j=0;j<index.length;j++){
      const x=row[index[j]]
      if(x===undefined||x.length>1024)throw Error('Incomplete report row')
      out[columns[j]]=x===''?null:x==='True'?true:x==='False'?false:!['symbol','company','industry'].includes(columns[j])&&Number.isFinite(Number(x))?Number(x):x
     }
     rows.push(out)
    }
   }
   row=[]
  }else field+=ch
 }
 if(quoted||rows.length>6000)throw Error('Incomplete or oversized report')
 return rows
}
export function importTrial(files){
 const [summary,audit,positions,watch,history,pullbacks]=trialFiles.map(k=>files[k])
 const meta=JSON.parse(summary.replace(/^\uFEFF/,''))
 const date=meta.as_of
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||meta.positional_meta?.as_of!==date||typeof meta.positional_meta.macro_ok!=='boolean'||date>new Date(Date.now()+19800000).toISOString().slice(0,10))throw Error('Invalid trial session')
 const rows=readRows(audit,'symbol company industry as_of close pct_chg turnover50_cr liquid_10 quality_check fund_quality_score smart_money_score fo_label fo_status rrg_quadrant setup_type swing_priority_score stat_win_prob model_cutoff_prob technical_eligible logistic_signal fresh_setup market_gate target_room_ok failed_checks vcp_stage rvol20 cmf20 ema50 ema200 rs63_tri watch_tier entry_trigger entry_cap stop_loss exit_primary exit_extended earnings_soon')
 const watchlist=readRows(pullbacks,'symbol as_of pullback_zone_low pullback_zone_high')
 const pos=readRows(positions,'symbol as_of p7_rank pos_score pos_composite_score rs63_pp rs126_pp rs252_pp hist_uptaker_pct vol63_pct prox_52w entry_trigger entry_cap stop_loss_ref trail_trigger_ref pos_quality_ok pos_actionable is_stretched rev_shrink')
 const vcp=readRows(watch,'symbol date stage reason mother inside pivot floor dry squeeze rvol delivery_ratio accum dist cmf')
 const results=readRows(history,'window model start_date end_date trades win_rate_pct profit_factor cagr_pct max_drawdown_pct tri_cagr_pct')
 const by=new Map(rows.map(r=>[r.symbol,r]))
 if(!rows.length||watchlist.length!==meta.pullback_watch_count||by.size!==rows.length||rows.some(r=>r.as_of!==date||!/^[-A-Z0-9&.]+$/.test(r.symbol)||!(r.close>0))||
    pos.length!==meta.positional_meta.total_qualifying||results.length<4||results.some(r=>r.end_date>date)||!results.some(r=>r.window==='Full_OOS'&&r.end_date===date))throw Error('Trial files are incomplete or from different sessions')
 for(const [key,list] of [['pos',pos],['vcp',vcp],['pullback',watchlist]])for(const item of list){
  const r=by.get(item.symbol)
  if(!r||r[key]||(item.as_of||item.date)!==date)throw Error('Mismatched trial rows')
  r[key]=item
 }
 if(rows.some(r=>(r.vcp_stage||null)!==(r.vcp?.stage||null)))throw Error('VCP rows do not match the audit')
 const data={date,macro:meta.positional_meta.macro_ok,rows,results}
 const checks=evaluateTrial(data).rows
 for(const [method,key] of [['Risk First','risk'],['Logistic','logistic'],['VCP','confirmed']]){
  if(checks.filter(r=>r[key]).length!==meta.method_counts?.[method])throw Error('Method count mismatch for '+method)
 }
 return data
}
export function evaluateTrial(data){
 const rows=data.rows.map(r=>{
  const p=r.pos
  const eligible=r.liquid_10===true&&r.quality_check==='Pass'&&r.fo_label!=='SHORT_BUILDUP'
  const risk=eligible&&r.technical_eligible===true
  const logistic=eligible&&r.logistic_signal===true
  const confirmed=eligible&&r.vcp?.stage==='Volume confirmed'
  const positional=!!(data.macro&&eligible&&p?.pos_actionable===true&&p.pos_quality_ok===true&&!p.is_stretched&&!r.earnings_soon)
  return {...r,risk,logistic,confirmed,positional,slot:null}
 })
 // Rebuild a research-only basket independently of any account or existing positions.
 const candidates=rows.filter(r=>r.positional).sort((a,b)=>Number(a.pos.rev_shrink)-Number(b.pos.rev_shrink)||b.pos.pos_composite_score-a.pos.pos_composite_score||a.pos.p7_rank-b.pos.p7_rank)
 const sectors=new Map()
 let slot=0
 for(const r of candidates){
  const n=sectors.get(r.industry)||0
  if(n>=2)continue
  sectors.set(r.industry,n+1)
  r.slot=++slot
  if(slot===6)break
 }
 return {...data,rows}
}
