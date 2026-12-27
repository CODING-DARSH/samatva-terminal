from pathlib import Path
import re
def change(path,func):
 p=Path(path);p.write_text(func(p.read_text(encoding='utf8')),encoding='utf8')
change('hosted-assets/app.js',lambda s:s.replace('||memberRoutes.has(document.body.dataset.route)','').replace("if(!selected.has('symbol')&&symbolField.value.trim()&&route!=='technicals')selected.set('symbol',symbolField.value.trim())","if(!selected.has('symbol')&&sessionStorage.getItem('research-company'))selected.set('symbol',sessionStorage.getItem('research-company'))").replace("if(selected.get('symbol'))symbolField.value=selected.get('symbol')","if(selected.get('symbol')){symbolField.value=selected.get('symbol');if(route!=='technicals')sessionStorage.setItem('research-company',symbolField.value)}").replace("if(Object.hasOwn","if(Object.hasOwn"))
def service(s):
 s=s.replace("import {screen,qualify,breadth,technical}","import {screen,qualify,breadth}").replace('decoded,t,rr','decoded,rr').replace('maybe(()=>technical(s,sym)),','')
 s=re.sub("  if\\(t\\)add\\('entry'.*\n","",s)
 s=s.replace("+' · '+r.impact","+' · '+(r.role||r.category)").replace("x.qty,x.impact","x.qty,x.role||x.category")
 s=s.replace("/zone|stretched|entry|stop|target/i.test(text)?/entry/i:","")
 s=s.replace("const evidence=[]","""if(/\\b(buy|sell|entry|target price|stop loss|stretched|trade signal|position size)\\b/i.test(question))return response({mode:'Research only',symbols,rows:[],message:'Ask about financial results, ownership changes, valuation or market activity.'})
 const evidence=[]""")
 s=s.replace("'research-peers'", "'research-peers'")
 s=s.replace("'research-wire','rotation-tri'", "'research-wire','index-research-quotes','rotation-tri'")
 s=s.replace("import {hands}", "import {security} from './company-profile.mjs'\nimport {hands}")
 s=s.replace("if(path==='market-overview')", """if(path==='index-research-quotes'){
   const results={}
   await Promise.all([['NIFTY','NSE:NIFTY'],['BANKNIFTY','NSE:BANKNIFTY'],['SENSEX','BSE:SENSEX'],['INDIA_VIX','NSE:INDIAVIX']].map(async ([symbol,id])=>{
    const data=await maybe(()=>s.cache('ticker:'+symbol,60,async()=>{
     const q=await security(id,['name','exchange','type','close','change','last_bar_update_time'])
     if(q.type!=='index'||q.exchange+':'+q.name!==id||!(q.close>0&&q.last_bar_update_time>0)||q.last_bar_update_time*1000>Date.now()+60000)return null
     return {symbol,price:q.close,pct:q.change,timestamp:new Date(q.last_bar_update_time*1000).toISOString(),source:'TradingView '+id}
    }))
    if(data)results[symbol]={ok:true,data}
   }))
   return response({results})
  }
  if(path==='market-overview')""")
 return s
change('worker-src/lib/research-service.mjs',service)
def ticker(s):
 s=s.replace("status.textContent = errMsg.length > 34 ? errMsg.slice(0, 32) + '…' : errMsg;","status.textContent = 'Unavailable';")
 return s.replace("      pending = false;", """      if(retryRows.length){
        try{
          const extra=await fetchWithTimeout('/api/v2/index-research-quotes',9000)
          if(extra.ok){
            const {results}=await extra.json()
            retryRows=retryRows.filter(row=>{
              const symbol=row.dataset.marketIndex,q=results?.[symbol]?.data
              if(quoteTime(q)==null||quoteTime(q)<(quoteTime(quotes.get(symbol))||0))return true
              quotes.set(symbol,q);paint(row,q,false);return false
            })
            localStorage.setItem(CACHE_KEY,JSON.stringify(Object.fromEntries(quotes)))
          }
        }catch{}
      }
      pending = false;""")
change('hosted-assets/market-ticker.js',ticker)
def research(s):
 s=re.sub(" const pf=JSON.parse.*\n","",s)
 s=re.sub(" const key=ticker.*\n"," const key=ticker||'Market'\n",s)
 s=s.replace("key+pf.join('|')","key")
 s=re.sub("feed.innerHTML=\\(pf.length.*?\\)\\+note\\('Answers","feed.innerHTML=note('Answers",s)
 s=re.sub("  const select=feed.querySelector\\('\\[data-holding\\]'.*\n","",s)
 s=s.replace("const ticker=params.get('symbol')", "const ticker=params.get('symbol')||(['fundamentals','business'].includes(route)?sessionStorage.getItem('research-company'):'')")
 s=s.replace(" · '+(chat?'Source-linked research'"," · '+(chat?'Source-linked research'")
 s=s.replace("if(host.innerHTML&&!force)return","if(host.innerHTML&&!force&&!host.querySelector('.error'))return")
 return s
change('hosted-assets/research-lab.js',research)

