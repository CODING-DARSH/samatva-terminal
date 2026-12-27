import fs from 'node:fs'
import engine from '../worker-src/breakout/breakout-core.cjs'
import conv from '../worker-src/conviction/conviction-math.cjs'
import {confirmed,stage,flowCheck,agreement,summarize} from '../hosted-assets/signal-core.mjs'
import {evidence} from '../hosted-assets/model-check.js'
const dir=process.argv[2]+'/'
const src=JSON.parse(fs.readFileSync(dir+'nifty-audit.json')),q=src.indicators.quote[0]
const bench=src.timestamp.map((t,i)=>({t:Date.parse(new Date(1000*t+19800000).toISOString().slice(0,10)),o:q.open[i],h:q.high[i],l:q.low[i],c:q.close[i],ac:q.close[i],v:q.volume[i]})).filter(b=>b.c&&b.h&&b.o&&b.l)
const all=fs.readFileSync(dir+'paired-input.ndjson','utf8').trim().split('\n').map(s=>JSON.parse(s)).map(({bars,flows,...p})=>{
 if(!bars)return p
 const symbol=p.symbol
 const hist=bars.map(([d,o,h,l,c,v])=>({t:Date.parse(d),o,h,l,c,v,ac:c}))
 const benchmark=bench.filter(x=>x.t<=hist.at(-1).t).slice(-700)
 const r=engine.formatScanRow(engine.analyzeBreakoutCandidate(hist,benchmark,{symbol,deep:false}))
 p.stage=stage(r);p.verdict=r.verdict;p.gates=r.gatesFailed?.map(x=>x.split(' ')[0]).join('|')
 if(r.status==='OK'&&!p.gates.includes('BENCHMARK_UNAVAILABLE')){
 p.radar=confirmed(r);p.evidence=evidence(r);p.skill=r.brierSkillPct;p.setup=r.setupClass
 }
 const prev=[]
 for(const row of flows){
  if(!row){prev.length=0;continue}
  const score=conv.screenConvictionUniverse({scanRows:[row],week52Map:{[symbol]:{high:row.high}},priorHistoryBySymbol:{[symbol]:prev.slice(-5)}})[0]
  if(!score){prev.length=0;continue}
  prev.push([score.shortScore,score.swingScore])
  if(row===flows.at(-1)&&prev.length>=6){
   p.short=score.shortScore;p.swing=score.swingScore;p.flow=flowCheck(score)
   p.conviction=agreement(score)==='Bullish'&&!['Thin or unknown','Missing flow','Conflicting'].includes(p.flow)
  }
 }
 return p
})
const keys=[...new Set(all.flatMap(Object.keys))]
fs.writeFileSync(dir+'../outputs/Confirmation-replay.csv',[keys,...all.map(r=>keys.map(k=>r[k]??''))].map(x=>x.join(',')).join('\n'))
const counts=k=>Object.fromEntries([...new Set(all.map(x=>x[k]))].map(v=>[v,all.filter(x=>x[k]===v).length]))
console.log(counts('stage'),counts('conviction'),counts('verdict'),Math.max(...all.map(x=>x.swing??-100)))
for(const n of [7,30,42]){
 const closed=all.filter(x=>Number.isFinite(x['net'+n])).map(x=>({...x,net:x['net'+n]}))
 const pair=closed.filter(x=>x.radar!=null&&x.conviction!=null)
 for(const [k,a] of Object.entries({closed,radar:closed.filter(x=>x.radar),pair,conviction:pair.filter(x=>x.conviction),both:pair.filter(x=>x.conviction&&x.radar),single:pair.filter(x=>x.radar),blocked:pair.filter(x=>x.stage==='Blocked')})){
 const s=summarize(a);console.log(n,k,s.n,s.mean?.toFixed(2),s.win?.toFixed(1))
 }
}
import {pairedStats} from '../hosted-assets/paired-core.mjs'
const output={}
for(const n of [7,30,42]){
 const pairs=all.filter(x=>x.radar!=null&&x.conviction!=null&&Number.isFinite(x['net'+n])).map(x=>({...x,net:x['net'+n]}))
 const groups={}
 for(const [key,fn] of Object.entries({'Matched sample':()=>true,'Risk First':x=>x.model==='Risk First','Positional':x=>x.model==='Positional','VCP':x=>x.model==='VCP','Through 2025':x=>x.date<'2026','2026 only':x=>x.date>='2026'}))groups[key]=pairedStats(pairs.filter(fn))
 output[n]={total:all.length,comparable:pairs.length,groups}
}
fs.writeFileSync('hosted-assets/paired-audit.json',JSON.stringify(output,(_,v)=>typeof v==='number'?Math.round(v*1000)/1000:v))
