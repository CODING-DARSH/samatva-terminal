import {api} from './data.js'
import {history} from './evidence-core.js'
export function watchTraces(ctx,out){
 const cache=new Map(),queue=new Set()
 let running=0
 const observer=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(isIntersecting)queue.add(target)
   else queue.delete(target)
  }
  pump()
 })
 function pump(){
  while(running<2&&queue.size&&ctx.valid()){
   const el=queue.values().next().value
   queue.delete(el);observer.unobserve(el)
   if(!el.isConnected)continue
   const symbol=el.dataset.trace
   const key=symbol+'-'+new Date().toISOString().slice(0,10)
   if(!cache.has(key))cache.set(key,api('history?'+new URLSearchParams({symbol,range:'1mo'})).then(d=>{
    if(d.symbol&&d.symbol!==symbol)return []
    return history(d.bars).slice(-20)
   }).catch(()=>[]))
   running++
   cache.get(key).then(b=>{
    if(!ctx.valid()||!el.isConnected||b.length<3)return
    const vals=b.map(r=>r.c),lo=Math.min(...vals),range=Math.max(...vals)-lo
    const points=vals.map((v,i)=>[i*69/(b.length-1),range?19-(v-lo)/range*17:10]).join(' ')
    el.innerHTML='<svg width="70" height="21" viewBox="0 0 70 21" role="img"><title>'+b.length+' closes · '+b[0].date+' to '+b.at(-1).date+'</title><polyline points="'+points+'" stroke="var('+(vals.at(-1)>vals[0]?'--ab-bull':vals.at(-1)<vals[0]?'--ab-bear':'--t-soft')+')" stroke-width="1.6" fill="none"/></svg>'
   }).finally(()=>{running--;pump()})
  }
 }
 ctx.cleanup(()=>{observer.disconnect();queue.clear()})
 return ()=>{observer.disconnect();queue.clear();out.querySelectorAll('[data-trace]').forEach(el=>observer.observe(el))}
}
