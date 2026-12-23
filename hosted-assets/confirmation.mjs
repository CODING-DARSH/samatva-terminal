import {support} from './paired-core.mjs'
import {agreement,confirmed,stage,flowCheck,gateName} from './signal-core.mjs'
import {evidence} from './model-check.js'
import {gated} from './forward-math.js'
import {closedSession,scanIssue} from './closing-quality.js'

export function tickers(text){
 return [...new Set(text.toUpperCase().split(/[\s,;]+/).filter(Boolean).map(x=>x.replace(/^NSE:/,'').replace(/\.NS$/,'').replace(/-EQ$/,'')))]
}
export const validSymbol=s=>/^[-A-Z0-9&.]{1,30}$/.test(s)&&!s.endsWith('.BO')&&!s.endsWith('.US')
export function compareStock(symbol,report,scan,setup,audit,now=Date.now()){
 const row=scan?.rows?.find(x=>x.symbol===symbol)
 const reason=(status,note)=>({status,note})
 if(!row||scanIssue(scan,null,now)||scan.date!==scan.expectedDate||!closedSession(scan.date,now))return reason('Unverified','Current NSE conviction close unavailable.')
 if(!setup||setup.symbol!==symbol||setup.status!=='OK'||setup.currency!=='INR')return reason('Unverified',setup?.error||'No matching NSE setup analysis.')
 if(setup.asOfDate!==scan.date||report&&report.date!==scan.date)return reason('Date mismatch','Run both checks for the same close. Use latest close to recheck an older idea.')
 const prices=[row.close,setup.lastClose,...(report?[report.close]:[])]
 if(prices.some(x=>!Number.isFinite(x)||x<=0))return reason('Unverified','Missing closing price.')
 if(Math.max(...prices)/Math.min(...prices)>1.001)return reason('Price mismatch','Closes differ by more than 0.1%. Check the data and corporate actions.')
 if(!Array.isArray(setup.gatesFailed)||!setup.verdict||setup.gatesFailed.some(x=>String(x).startsWith('BENCHMARK_UNAVAILABLE')))return reason('Unverified','Missing setup checks or matching benchmark close.')
 const direction=agreement(row)
 if(direction==='Unknown')return reason('Unverified','Directional scores unavailable.')
 if(direction==='Split')return reason('Conflict','The short and swing scores point in opposite directions.')
 if(support(row)==='Opposing evidence')return reason('Conflict','At least one conviction horizon is bearish (−25 or lower).')
 if(gated(audit,7,row.shortScore)||gated(audit,42,row.swingScore))return reason('Paused','Forward results triggered a research pause.')
 if(stage(setup)==='Blocked')return reason('Blocked',setup.gatesFailed?.map(gateName).join(' · ')||'Setup gates failed.')
 if(direction!=='Bullish'){
  const grade=support(row)
  if(confirmed(setup)&&grade==='Both bullish')return reason('Support only','Both horizons are bullish and the setup passed. Below the strict +60 threshold. The +25 filter has no demonstrated return advantage.')
  if(confirmed(setup)&&grade==='Swing support')return reason('Watch','Swing support with a confirmed setup. Short-term momentum is unconfirmed.')
  return reason('Wait',grade+' · '+stage(setup)+'. Both scores must reach +60 for strict agreement.')
 }
 const flow=flowCheck(row)
 if(flow==='Thin or unknown')return reason('Wait','Turnover below ₹10 Cr or unavailable.')
 if(flow==='Conflicting')return reason('Conflict','Price or disclosed deal direction opposes the scores.')
 if(!confirmed(setup))return reason('Wait',stage(setup)+' · no confirmed breakout or pullback.')
 if(!audit||audit.calendarPending||audit.end!==scan.date||![7,42].every(days=>audit.groups?.some(g=>g.days===days&&g.side===1&&g.gate?.ready)))return reason('Review','Both engines agree. Forward review is incomplete or from a different session.')
 if(flow==='Missing flow')return reason('Review','Engines agree. Price or delivery evidence is incomplete.')
 if(evidence(setup)==='Aligned'&&setup.spacedCount>=10&&setup.spacedSkillPct>0)return reason('Aligned + VCP','Both engines agree. Contraction and the holdout skill check also passed.')
 return reason('Aligned','Both engines agree. VCP and logistic evidence are shown separately.')
}
