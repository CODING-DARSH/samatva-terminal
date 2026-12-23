const P=require('./providers.cjs'),A=require('./analytics.cjs'),W=require('./workspace.cjs'),S=require('./symbols.cjs'),crypto=require('./crypto.cjs');
const Public=require('./public-data.cjs'),Q=require('./quant.cjs'),Pro=require('./advanced.cjs');
const MarketData=require('../lib/market-data.cjs');
let _Radar,_Basis,_Research,_Filings,_Archive;
const getRadar=()=>_Radar||(_Radar=require('./radar.cjs'));
const getBasis=()=>_Basis||(_Basis=require('./basis.cjs'));
const getResearch=()=>_Research||(_Research=require('./research.cjs'));
const getFilings=()=>_Filings||(_Filings=require('./filings.cjs'));
const getArchive=()=>_Archive||(_Archive=require('./archive.cjs'));
const getStrategyRules=()=>require('./strategy-rules.cjs');
const getStrategyValidation=()=>require('./strategy-validation.cjs');
const C=require('./connections.cjs').createConnections({fetchJson:P.fetchJson,fetchRaw:P.fetchRaw,isin:P.ISIN,lookupISIN:s=>(S.findBySymbol?S.findBySymbol(s):S.list(s).find(x=>x.symbol===s))?.isin,startLogin:P.brokerLogin,completeLogin:P.brokerCallback,configureBroker:P.setBrokerConfig});
const csrf='public-stateless-research',jobs=new Map();
const now=()=>new Date().toISOString();
function fail(message,status=400){throw Object.assign(new Error(message),{status})}
function symbol(input){return S.resolve(input)}
async function quote(sym,supplied){const fetchedAt=now(),q=supplied||await budget(()=>marketQuote(symbol(sym)),9000);if(!q||!(q.price>0))fail('Quote unavailable',502);const parsed=Date.parse(q.timestamp),t=parsed<=Date.now()+60000?parsed:NaN;const age=Number.isFinite(t)?Math.max(0,(Date.now()-t)/1000):null;const broker=/FYERS|Upstox/.test(q.source);return{...q,symbol:sym,source:q.source||'Unknown provider',timestamp:Number.isFinite(t)?new Date(t).toISOString():null,fetchedAt:q._fetchedAt||fetchedAt,servedAt:fetchedAt,observedAt:Date.now(),ageSeconds:age,status:q.stale?'cached':age==null?'time-unknown':age>900?'last-session':broker?'recent-snapshot':'delayed-snapshot',mode:'snapshot',currency:q.currency||'INR'}}
async function marketQuote(sym){const candidates=C.preferred('quotes'),errors=[];if(['fyers','upstox','kite'].includes(C.preferences().quoteProvider)&&!candidates.length)fail('Selected quote source is not connected. Open Sources.',401);for(const p of candidates)try{return await budget(()=>P.cached('connected-quote:'+p+':'+sym,()=>C.quote(p,sym),12000),2500)}catch(e){errors.push(C.redact(e))}if(C.preferences().quoteProvider!=='auto'&&candidates.length)throw new Error(errors.join('; '));const q=await Public.quote(sym);return{...q,fallbackReason:errors.length?'Connected source unavailable; public fallback used.':null}}
async function marketHistory(sym,range,options){const candidates=C.preferred('history');if(['fyers','upstox','kite'].includes(C.preferences().historyProvider)&&!candidates.length)fail('Selected history source is not connected. Open Sources.',401);for(const p of candidates)try{return await P.cached('connected-history:'+p+':'+sym+':'+range,()=>C.history(p,sym,{range}),21600000)}catch(e){if(C.preferences().historyProvider!=='auto')throw new Error(C.redact(e))}return Public.history(sym,range,options)}
function statement(data){if(!data)return null;const units=String(data.units||'unknown').toLowerCase(),factor=units==='absolute'?1e-7:units.includes('crore')?1:units.includes('million')?.1:units.includes('lakh')?.01:null;const rows=key=>{const d=data[key]||{},periods=d.periods||[];return periods.map((period,i)=>({period,revenue:A.finite(d.revenue?.[i])&&factor!=null?d.revenue[i]*factor:null,operatingProfit:A.finite(d.operatingProfit?.[i])&&factor!=null?d.operatingProfit[i]*factor:null,netProfit:A.finite(d.netProfit?.[i])&&factor!=null?d.netProfit[i]*factor:null}))};return{source:data.source,units:factor==null?'unknown':'INR crore',originalUnits:data.units,scope:data.scope==='consolidated'?'Consolidated statement (provider-declared)':'Provider statement scope; verify consolidated/standalone in filings',fetchedAt:now(),yearly:rows('yearly'),quarterly:rows('quarterly'),error:factor==null?'Provider units could not be verified; amounts hidden.':null}}
async function budget(fn,ms){let timer;try{return await Promise.race([fn(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Provider response timed out; retry this symbol.')),ms)})])}finally{clearTimeout(timer)}}
async function settled(fn){try{return{ok:true,data:await fn()}}catch(e){return{ok:false,error:e.message}}}
async function company(sym){const tasks=[['quote',()=>quote(sym)],['fundamentals',()=>P.getFundamentals(sym,true)],['financials',()=>P.getFinancials(sym,true)],['earnings',()=>P.getEarningsPack(sym)],['ownership',async()=>{throw new Error('Ownership history is not covered by the public feed; verify exchange filings.')}],['history',()=>history(sym,'1y')]];const result={symbol:sym,fetchedAt:now(),sections:{}};await Promise.all(tasks.map(async([key,fn])=>{const r=await settled(fn);if(r.ok&&key==='financials')r.data=statement(r.data);if(r.ok&&key==='fundamentals'){r.data={...r.data,fetchedAt:now(),reportingPeriod:null,coverage:'Mixed provider snapshot; verify periods and consolidated basis in filings.'};delete r.data._ratios;for(const k of Object.keys(r.data))if(k.startsWith('_'))delete r.data[k]}if(r.ok&&r.data?.error){r.ok=false;r.error=r.data.error}result.sections[key]=r}));return result}
async function history(sym,range='1y'){const h=await marketHistory(symbol(sym),range);const todayIST=new Date(Date.now()+19800000).toISOString().slice(0,10);h.bars=A.cleanBars(h.bars).filter(b=>new Date(b.t+19800000).toISOString().slice(0,10)<todayIST);if(h.bars.length<2)fail('At least two completed daily candles are required for research.',422);return{...h,fetchedAt:h._fetchedAt||now(),servedAt:now(),firstDate:h.bars[0]?new Date(h.bars[0].t).toISOString():null,lastDate:h.bars.at(-1)?new Date(h.bars.at(-1).t).toISOString():null,adjustment:h.adjustment||'Provider OHLC; adjustment policy not verified',interval:'1d',completion:'Current IST date excluded to avoid partial daily candles'}}
async function mapLimit(items,limit,fn){let index=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(index<items.length){const i=index++;await fn(items[i],i)}}))}
async function startScan(body){let names=body.symbols;if(!Array.isArray(names)||!names.length||names.length>200)fail('Choose 1–200 symbols per scan');names=[...new Set(names.map(symbol))];const id=crypto.randomUUID(),job={id,status:'running',total:names.length,completed:0,rows:[],errors:[],createdAt:now(),cancelled:false,qualityLimits:Q.normaliseLimits(body.qualityLimits),range:body.range||'5y',includeFundamentals:!!body.fundamentals||body.preset==='compounder',preset:Q.PRESETS[body.preset]?body.preset:'trend',horizon:Number(body.horizon)||21};jobs.set(id,job);for(const[k,j]of jobs)if(Date.now()-Date.parse(j.createdAt)>3600000)jobs.delete(k);await(async()=>{await mapLimit(names,3,async sym=>{if(job.cancelled)return;const[q,h,f]=await Promise.all([settled(()=>quote(sym)),settled(()=>history(sym,job.range)),job.includeFundamentals?settled(()=>P.getFundamentals(sym,true)):Promise.resolve(null)]);if(job.includeFundamentals){const annual=getFilings().factors(sym,new Date().toISOString().slice(0,10));if(annual&&f){if(f.ok)f.data={...f.data,fieldSources:{...f.data.fieldSources}};if(!f.ok){f.ok=true;f.data={source:'Imported annual filings'}}for(const [key,value]of Object.entries({revenueGrowth:annual.growth,roe:annual.roe,debtToEquityRatio:annual.debt})){f.data[key]=value;f.data.fieldSources={...f.data.fieldSources,[key]:{source:'Imported annual filing · '+annual.periodEnd+' · published '+annual.availableDate}}}}}if(q.ok){const last=h.ok?Q.features(h.data.bars).at(-1):null;const evidence=Q.checks(last,job.preset);job.rows.push({research:{preset:job.preset,horizon:job.horizon,checks:evidence,matches:evidence.length>0&&evidence.every(x=>x.pass===true),features:last?{rvol:last.rvol,z20:last.z20,adx:last.adx,atrPercent:last.atrPercent,stoch:last.stochK,mfi:last.mfi,cmf:last.cmf,squeeze:last.squeeze==null?null:Number(last.squeeze)}:{}},quality:f?.ok?Q.quality(f.data,{},job.qualityLimits):null,symbol:sym,quote:q.data,metrics:h.ok?A.metrics(h.data.bars):{},historySource:h.ok?h.data.source:null,historyDate:h.ok?h.data.lastDate:null,fundamentals:f?.ok?f.data:null,missing:[!h.ok?'history':null,f&&!f.ok?'fundamentals':null].filter(Boolean)})}else job.errors.push({symbol:sym,error:q.error});job.completed++});job.status=job.cancelled?'cancelled':'complete';job.finishedAt=now()})().catch(e=>{job.status='failed';job.error=e.message});return job}
let alertBusy=false;
async function checkAlerts(){if(alertBusy)return;alertBusy=true;try{const state=W.get(),alerts=state.alerts.filter(a=>!a.triggeredAt&&!a.paused);if(!alerts.length)return;const data=new Map();await mapLimit([...new Set(alerts.map(a=>a.s))],3,async s=>data.set(s,await settled(()=>quote(s))));const latest=W.get();let changed=false;for(const a of latest.alerts){if(a.triggeredAt||a.paused)continue;const q=data.get(a.s);if(!q?.ok)continue;a.lastCheckedAt=now();a.lastPrice=q.data.price;a.lastQuoteAt=q.data.timestamp;a.dataStatus=q.data.status;changed=true;if(q.data.status==='cached'||q.data.ageSeconds==null||q.data.ageSeconds>900)continue;const p=q.data.price;if((a.r==='Price above'&&p>=a.v)||(a.r==='Price below'&&p<=a.v)){a.triggeredAt=now();latest.alertHistory.unshift({id:crypto.randomUUID(),alertId:a.id,symbol:a.s,rule:a.r,threshold:a.v,price:p,quoteAt:q.data.timestamp,triggeredAt:a.triggeredAt,source:q.data.source})}}if(changed)W.save({alerts:latest.alerts,alertHistory:latest.alertHistory.slice(0,1000)},latest.revision)}finally{alertBusy=false}}
let timer=null;function start(){S.refresh(P.fetchRaw).catch(()=>{});timer=setInterval(()=>checkAlerts().catch(()=>{}),60000);timer.unref();checkAlerts().catch(()=>{})}
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>2*1024*1024)fail('Request too large',413)}try{return JSON.parse(raw||'{}')}catch{fail('Invalid JSON')}}
async function route(req,url){const path=url.pathname,method=req.method,args=req.args||{};
if(path==='/api/v2/session')return{csrf,version:'14.0',mode:'read-only-research',time:now()};
if(path==='/api/v2/sources'){return{providers:['fyers','upstox','kite'].map(p=>C.status(p)),preferences:C.preferences(),mode:'read-only-research',capabilities:{orders:false,quotes:true,brokerIntraday:true,publicHistory:true}}}
if(path==='/api/v2/source-preferences'&&method==='POST'){const p=C.preferences(args);return p}
if(path.startsWith('/api/v2/sources/')&&method==='POST'){const[,provider,action]=path.slice('/api/v2/sources'.length).split('/');if(!['fyers','upstox','kite'].includes(provider))fail('Unsupported provider.');if(action==='configure')return C.configure(provider,args);if(action==='connect')return C.begin(provider);if(action==='verify')return C.verify(provider);if(action==='disconnect'){const r=C.disconnect(provider);return r}fail('Unknown source action.')}
if(path==='/api/v2/market-chart'){const sym=symbol(url.searchParams.get('symbol')),interval=url.searchParams.get('interval')||'m15',provider=url.searchParams.get('provider')||C.preferred('history')[0]||C.preferred('quotes')[0];if(!['fyers','upstox','kite'].includes(provider)||!C.status(provider).enabled)fail('Connect FYERS, Upstox or Kite in Sources to use intraday research.',401);const h=await P.cached('intraday:'+provider+':'+sym+':'+interval,()=>C.history(provider,sym,{interval,days:30}),30000),minutes={m1:1,m5:5,m15:15,m30:30,h1:60}[interval];if(!minutes)fail('Unsupported intraday timeframe.');const complete=A.cleanBars(h.bars).filter(b=>b.t+minutes*60000<=Date.now());return{...h,chart:Q.features(complete),completion:'Only time-completed provider candles; latest candle may arrive with a provider delay.',asOf:complete.at(-1)?.t}}

if(path==='/api/v2/workspace'){if(method==='GET')return W.get();if(method==='PUT'){if(!Number.isInteger(args.revision))fail('Workspace revision required');return W.save(args.patch,args.revision);}fail('Method not allowed',405)}
if(path==='/api/v2/migrate'&&method==='POST')return W.migrate(args.data,args.id);
if(path==='/api/v2/resolve'){const resolved=symbol(url.searchParams.get('symbol'));return{symbol:resolved,...((S.findBySymbol?S.findBySymbol(resolved):S.list(resolved).find(x=>x.symbol===resolved))||{})}}
if(path==='/api/v2/symbols'){if(method==='POST')return S.refresh(P.fetchRaw);const list=S.list(url.searchParams.get('q')||'');return{...S.info(),total:list.length,symbols:list.slice(Math.max(0,Number(url.searchParams.get('offset'))||0),Math.max(0,Number(url.searchParams.get('offset'))||0)+Math.min(200,Number(url.searchParams.get('limit'))||30)),core:S.CORE}}
if(path==='/api/v2/connections'){const[q,h]=await Promise.all([settled(()=>quote('RELIANCE')),settled(()=>history('NIFTY','1mo'))]);return{mode:'read-only-research',brokerRequired:false,quotes:q.ok?{ok:true,source:q.data.source,status:q.data.status,quoteAt:q.data.timestamp}:q,history:h.ok?{ok:true,source:h.data.source,bars:h.data.bars.length,lastDate:h.data.lastDate}:h,symbols:S.info(),datasets:Public.datasets(),checkedAt:now()}}
if(path==='/api/v2/disconnect')fail('Broker integrations are disabled in research mode.',410);
if(path==='/api/v2/quotes'){const names=[...new Set((url.searchParams.get('symbols')||'').split(',').filter(Boolean).map(symbol))];if(names.length>50)fail('At most 50 symbols per batch');const results={};await mapLimit(names,4,async s=>results[s]=await settled(()=>quote(s)));return{results,fetchedAt:now(),mode:'read-only-research'}}
if(path==='/api/v2/history')return history(symbol(url.searchParams.get('symbol')),url.searchParams.get('range')||'1y');
if(path==='/api/v2/company')return company(symbol(url.searchParams.get('symbol')));
if(path==='/api/v2/analytics'){const sym=symbol(url.searchParams.get('symbol'));const range=url.searchParams.get('range')||'5y';const[h,b]=await Promise.all([history(sym,range),history('NIFTY',range)]);return{symbol:sym,source:h.source,benchmarkSource:b.source,...A.metrics(h.bars,b.bars),history:h}}
if(path==='/api/v2/scan'&&method==='POST')return startScan(args);
if(path.startsWith('/api/v2/scan/')){const j=jobs.get(path.split('/').at(-1));if(!j)fail('Scan expired; start again.',404);if(method==='POST')j.cancelled=true;return j}
if(path==='/api/v2/strategy-scan'&&method==='POST'){
 if(!Array.isArray(args.symbols)||!args.symbols.length||args.symbols.length>8)fail('Choose 1–8 NSE symbols.');
 const symbols=[...new Set(args.symbols.map(symbol))];
 const rules=getStrategyRules();
 rules.compile(args.strategy,[],A);
 const results=[];
 for(let i=0;i<symbols.length;i+=3)results.push(...await Promise.all(symbols.slice(i,i+3).map(async sym=>{
  try{
   const h=await history(sym,args.range||'5y'),adjusted=getBasis().adjusted(h.bars),bars=adjusted.bars;
   return {symbol:sym,date:h.lastDate,basis:adjusted.basis,...rules.compile(args.strategy,bars,A).entry.explain(bars.length-1)};
  }catch(error){return {symbol:sym,error:error.message};}
 })));
 return {results};
}
if(path==='/api/v2/strategy-validation'&&method==='POST'){
 const Research=getStrategyValidation();
 const {mode,range='5y',rules,symbols}=Research.request(args);
 const names=[...new Set(symbols.map(symbol))];
 if(mode==='basket'&&names.length<2)fail('Choose at least two distinct NSE symbols.');
 const loaded=new Map();
 await mapLimit(names,3,async sym=>{
  const packet=await settled(async()=>{
   const h=await history(sym,range),adjusted=getBasis().adjusted(h.bars);
   return {...adjusted,source:h.source};
  });
  loaded.set(sym,{symbol:sym,...packet});
 });
 return Research.run(mode,names.map(sym=>loaded.get(sym)),rules,range);
}
if(path==='/api/v2/backtest'&&method==='POST'){
 const comparison=args.comparison;
 if(comparison!==undefined&&(!comparison||typeof comparison!=='object'||Array.isArray(comparison)))fail('Choose a valid saved strategy to compare.');
 const h=await history(symbol(args.symbol),args.range||'5y'),adjusted=getBasis().adjusted(h.bars);
 const run=rules=>{
  const baseline=A.backtest(adjusted.bars,rules);
  if(args.stress!==true)return baseline;
  const {costBps,slippageBps}=baseline.assumptions;
  const stress=[
   ['Base case',costBps,slippageBps],
   ['Higher fees',costBps+10,slippageBps],
   ['Worse fills',costBps,slippageBps+20],
   ['Combined stress',costBps+10,slippageBps+20]
  ].map(([label,fees,slippage],i)=>{
   if(fees+slippage>=1000)return {label,fees,slippage,unavailable:true};
   const {returnPct,maxDrawdown,closedTrades}=i?A.backtest(adjusted.bars,{...rules,costBps:fees,slippageBps:slippage}):baseline;
   return {label,fees,slippage,returnPct,maxDrawdown,closedTrades};
  });
  return {...baseline,stress};
 };
 const baseline=run(args);
 let suite=undefined;
 if(args.suite===true){
  const presets=[
   ['pullback','atr2','EMA50 Trend + EMA20 Pullback / Chandelier 2.2×ATR'],
   ['breakout','atr2','55D High Breakout / Chandelier 2.2×ATR'],
   ['donchian20','trail12','20D Volume Breakout / 12% Trail'],
   ['golden','ema50','Golden Cross (20/50 EMA) / EMA 50 Exit'],
   ['ema20','ema20','EMA 20 Trend / EMA 20 Exit'],
   ['rsi50','trail10','RSI 50 Momentum / 10% Trail']
  ];
  suite=presets.map(([entry,exit,label])=>{
   try{
    const res=A.backtest(adjusted.bars,{...args,strategy:null,entry,exit});
    return{id:entry+':'+exit,entry,exit,label,returnPct:res.returnPct,annualized:res.annualized,maxDrawdown:res.maxDrawdown,sharpe:res.sharpe,sortino:res.sortino,calmar:res.calmar,profitFactor:res.profitFactor,winRate:res.winRate,closedTrades:res.closedTrades,expectancyPct:res.expectancyPct,exposurePct:res.exposurePct};
   }catch{return null;}
  }).filter(Boolean).sort((a,b)=>(b.sharpe??-99)-(a.sharpe??-99)||(b.returnPct??-999)-(a.returnPct??-999));
 }
 return {symbol:args.symbol,source:h.source,lastDate:h.lastDate,range:h.range,returnBasis:adjusted.basis,
  executionBasis:'Synthetic adjusted OHLC when complete; dividends are not separately credited. This is a research simulation.',
  adjustment:h.adjustment,...baseline,...(comparison?{comparison:run({...args,strategy:comparison})}:{}),...(suite?{suite}:{})};
}
if(path==='/api/v2/dcf'&&method==='POST')return A.dcf(args);
if(path==='/api/v2/options'||path==='/api/v2/depth'){if(!C.status('fyers').enabled)fail('Connect FYERS in Sources for option-chain and market-depth research.',401);const sym=symbol(url.searchParams.get('symbol'));return{source:'FYERS',status:'snapshot',fetchedAt:now(),data:path.endsWith('/options')?await P.options(sym,url.searchParams.get('expiry')):await P.depth(sym)}}
if(path==='/api/v2/check-alerts'&&method==='POST'){await checkAlerts();return W.get()}

if(path==='/api/v2/thesis-check'){const t=W.get().theses.find(t=>t.id===url.searchParams.get('id'));if(!t)fail('Thesis unavailable.',404);const[h,b]=await Promise.all([history(t.symbol,'5y'),history('NIFTY','5y')]),r=getRadar().describe(t.symbol,h.bars,b.bars,t.horizon),old=[...(t.evidence||[])].reverse().find(x=>x.horizon===t.horizon),monitor=t.monitor,value=monitor?r[monitor.metric]:null,known=Number.isFinite(value),triggered=monitor&&known?(monitor.op==='lte'?value<=monitor.value:value>=monitor.value):null;return{symbol:t.symbol,asOf:r.asOf,monitorStatus:!monitor?'No structured condition saved.':!known?'Required condition data is unavailable.':triggered?'Saved review criterion is currently met. Review the thesis.':'Saved review criterion is not currently met.',changes:['price','excess','trend','volatility','rsi','relativeVolume'].map(metric=>({metric,before:old?.[metric]??null,now:r[metric]??null,delta:Number.isFinite(old?.[metric])&&Number.isFinite(r[metric])?r[metric]-old[metric]:null}))}}
if(path==='/api/v2/filings'){const sym=symbol(method==='POST'?args.symbol:url.searchParams.get('symbol')),F=getFilings();if(method==='POST')return F.summary(F.importData({...args,symbol:sym,records:args.text?F.parseCSV(args.text):args.records}));return F.summary(F.load(sym));}
if(path==='/api/v2/rule-study'&&method==='POST'){const sym=symbol(args.symbol),range=args.range||'5y',[h,b]=await Promise.all([history(sym,range),history('NIFTY',range)]);return{source:h.source,range,...getResearch().ruleStudy(sym,h.bars,b.bars,args)}}
if(path==='/api/v2/rank-validation'&&method==='POST'){const names=[...new Set((args.symbols||[]).map(symbol))];if(names.length<2||names.length>12)fail('Choose 2–12 symbols.');const range=args.range||'5y',series=[];await mapLimit(names,3,async sym=>{const h=await history(sym,range);series.push({symbol:sym,bars:h.bars,source:h.source})});const bench=await history('NIFTY',range);return{range,sources:series.map(x=>({symbol:x.symbol,source:x.source})),...getResearch().validateRank(series,bench.bars,args)}}
if(path==='/api/v2/reverse-dcf'&&method==='POST')return getResearch().reverseDCF(args);
if(path==='/api/v2/evidence-bundle'&&method==='POST'){const sym=symbol(args.symbol),range=args.range||'5y',[h,b]=await Promise.all([history(sym,range),history('NIFTY',range)]);return getArchive().save({symbol:sym,range,history:h,benchmark:b,filings:getFilings().load(sym),design:args.design||{},method:'Immutable local evidence bundle: source history, publication-dated filings, chosen design and copies/hashes of calculation modules. Public data may be revised before capture; this preserves only what was captured.'})}
if(path.startsWith('/api/v2/evidence-bundle/'))return getArchive().read(path.split('/').at(-1));

if(path==='/api/v2/radar'){
 const names=[...new Set((url.searchParams.get('symbols')||'RELIANCE,TCS,INFY,HDFCBANK,ICICIBANK,ITC,LT,SUNPHARMA').split(',').filter(Boolean).map(symbol))];if(!names.length||names.length>20)fail('Choose 1–20 radar symbols.');
 const range=url.searchParams.get('range')||'5y',horizon=Number(url.searchParams.get('horizon')||63);if(![1,5,10,21,63,126,252,504,756,1260].includes(horizon))fail('Unsupported radar horizon.');
 const weights=Object.fromEntries(['momentum','trend','stability'].map(k=>[k,Number(url.searchParams.get(k)??({momentum:50,trend:25,stability:25}[k]))]));getRadar().rank([],weights);
 const bench=await settled(()=>history('NIFTY',range)),rows=[],errors=[];
 const histories=[];await mapLimit(names,3,async sym=>{const h=await settled(()=>history(sym,range));if(!h.ok)errors.push({symbol:sym,error:h.error});else histories.push({sym,h:h.data})});
 const dateSets=histories.map(x=>new Set(x.h.bars.map(b=>new Date(b.t).toISOString().slice(0,10))));if(bench.ok)dateSets.push(new Set(bench.data.bars.map(b=>new Date(b.t).toISOString().slice(0,10))));const common=dateSets.length?[...dateSets[0]].filter(d=>dateSets.every(s=>s.has(d))).sort():[],comparisonDate=common.at(-1);if(!comparisonDate&&histories.length)fail('No common comparison date across this basket.',422);
 for(const {sym,h}of histories){const eligible=h.bars.filter(b=>new Date(b.t).toISOString().slice(0,10)<=comparisonDate),bb=bench.ok?bench.data.bars.filter(b=>new Date(b.t).toISOString().slice(0,10)<=comparisonDate):[],row=getRadar().describe(sym,eligible,bb,horizon);row.source=h.source;row.fetchedAt=h.fetchedAt;row.benchmarkAsOf=bb.at(-1)?.t;row.originalAsOf=h.lastDate;rows.push(row)}

 return{...getRadar().rank(rows,weights),comparisonDate,horizon,range,requested:names,errors,benchmark:bench.ok?{source:bench.data.source,asOf:bench.data.lastDate}:bench,generatedAt:now(),mode:'read-only-research'};
}

if(path==='/api/v2/pro'){
 const sym=symbol(url.searchParams.get('symbol')),range=url.searchParams.get('range')||'5y',frame=url.searchParams.get('frame')||'daily',asOf=url.searchParams.get('asOf'),anchor=url.searchParams.get('anchor'),benchmarkSymbol=symbol(url.searchParams.get('benchmark')||'NIFTY');
 if(!['daily','weekly','monthly','semiannual'].includes(frame))fail('Unsupported chart timeframe');
 const preview=!asOf&&url.searchParams.get('preview')==='1';
 const rawOnly=url.searchParams.get('raw')==='1';
 const computePro=async()=>{
  const clock=Date.now(),today=MarketData.date(clock);
  const validTime=t=>Number.isFinite(t)&&Number.isFinite(new Date(t+19800000).getTime())&&t<=clock+60000;
  const chartHistory=async s=>{
   const [base,recent]=await Promise.all([marketHistory(s,range,{forChart:true}),
    preview?settled(()=>Public.chartTail(s)):null]);
   if(!recent?.ok||recent.data.source!==base.source)return base;
   const tail=MarketData.validate(recent.data.bars,{symbol:s,frame:'daily',source:base.source,now:clock}).bars;
   const min=base.bars.find(row=>validTime(row.t))?.t??-Infinity;
   const updates=new Map(tail.filter(row=>row.t>=min).map(({candle,partial,...row})=>[MarketData.date(row.t),row]));
   if(!updates.size)return base;
   const rows=base.bars.filter(row=>!validTime(row.t)||!updates.has(MarketData.date(row.t)));
   rows.push(...updates.values());
   rows.sort((a,b)=>a.t-b.t);
   return {...base,bars:rows,fetchedAt:recent.data.fetchedAt};
  };
  const[h,b]=await Promise.all([chartHistory(sym),sym===benchmarkSymbol?null:settled(()=>chartHistory(benchmarkSymbol))]);
  const metadata=(data,s2,f2)=>({symbol:s2,frame:f2,source:data.source,adjustment:data.adjustment,retrievedAt:data.fetchedAt||data._fetchedAt,cutoff:asOf,now:clock,providerFinalized:f2==='daily'});
  const completed=(data,s2)=>Pro.cutoff(data.bars,asOf).filter(row=>!validTime(row.t)||
   (preview?MarketData.dailyCompleted(row.t,s2,clock,data.fetchedAt):MarketData.date(row.t)<today));
  const primary=MarketData.validate(completed(h,sym),metadata(h,sym,'daily'));
  const bars=primary.bars,bench=sym===benchmarkSymbol?bars:b?.ok?MarketData.validate(completed(b.data,benchmarkSymbol),metadata(b.data,benchmarkSymbol,'daily')).bars:[];
  if(asOf&&bars.length<30)fail('Choose a replay date with at least 30 earlier observations.',422);
  if(bars.length<2)fail('This provider did not return two completed daily candles for the requested symbol and history. Try a supported listing or a wider window.',422);
  if(Q.aggregate(bars,frame).length<2)fail('Choose a longer history window for this candle interval.',422);
  if(anchor){Pro.cutoff([],anchor);if(anchor<new Date(bars[0].t).toISOString().slice(0,10))fail('VWAP anchor precedes the loaded history. Load a longer history first.');if(Date.parse(anchor)>bars.at(-1).t)fail('VWAP anchor must be on or before the last visible bar.');}
  let forming=null;
  if(preview&&bars.at(-1).candle.sessionDate!==today&&MarketData.session(today,MarketData.exchangeFor(sym)).type!=='closed'){
   const candidates=h.bars.filter(row=>validTime(row.t)&&MarketData.date(row.t)===today)
    .map(row=>({...row,partial:true}));
   const current=MarketData.validate(candidates,metadata(h,sym,'daily')).bars.at(-1);
   if(current){
    const updated=Q.aggregate([...bars,current],frame);
    const latest=updated.at(-1);
    forming={t:latest.t,o:latest.o,h:latest.h,l:latest.l,c:latest.c,v:latest.v,
     replacesLast:updated.length===Q.aggregate(bars,frame).length,
     candle:{...current.candle,timeframe:frame}};
   }
  }
  const freshness=preview?{expectedSession:MarketData.expectedDaily(sym,clock),confirmedSession:bars.at(-1).candle.sessionDate}:null;
  const resolvedAnchor=anchor||new Date(bars[0].t).toISOString().slice(0,10);
  const calendar=bars.map(x=>new Date(x.t).toISOString().slice(0,10));
  if(rawOnly){
   return{mode:'raw',symbol:sym,source:h.source,benchmarkSymbol,benchmarkSource:sym===benchmarkSymbol?h.source:b?.ok?b.data.source:null,forming,freshness,range,frame,anchor:resolvedAnchor,replay:!!asOf,calendar,rawBars:bars,benchmarkRawBars:bench,quality:primary.quality,basis:Pro.priceSeries(bars).basis,adjustment:h.adjustment,corporateActions:h.corporateActions||null};
  }
  const built=Pro.build(bars,bench,{frame,anchor});
  const decorated=frame==='daily'?{bars:built.chart,quality:primary.quality}:MarketData.validate(built.chart,metadata(h,sym,frame));
  const quality=frame==='daily'?primary.quality:{...decorated.quality,input:primary.quality};
  return{symbol:sym,source:h.source,benchmarkSymbol,benchmarkSource:sym===benchmarkSymbol?h.source:b?.ok?b.data.source:null,forming,freshness,range,frame,anchor:resolvedAnchor,replay:!!asOf,calendar,...built,chart:decorated.bars,quality,benchmarkChart:Q.aggregate(bench,frame).map(x=>({t:x.t,c:x.c})),adjustment:h.adjustment,corporateActions:h.corporateActions||null};
 };
 const isPublicFeed=C.preferences().historyProvider==='public'||!C.preferred('history').length;
 if(isPublicFeed){
  const pKey=`api:pro:${sym}:${range}:${frame}:${benchmarkSymbol}:${asOf||''}:${anchor||''}:${preview?'1':'0'}:${rawOnly?'r':'f'}`;
  return P.cached(pKey,computePro,preview?45000:300000);
 }
 return computePro();
}
if(path==='/api/v2/peers'){
 const names=[...new Set((url.searchParams.get('symbols')||'RELIANCE,TCS,INFY,HDFCBANK,ITC').split(',').filter(Boolean).map(symbol))];
 if(names.length<2||names.length>8)fail('Choose between 2 and 8 comparison symbols.');
 const range=url.searchParams.get('range')||'2y',results=[],errors=[];
 await mapLimit(names,3,async sym=>{const h=await settled(()=>history(sym,range));if(h.ok)results.push({symbol:sym,source:h.data.source,bars:h.data.bars});else errors.push({symbol:sym,error:h.error});});
 results.sort((a,b)=>names.indexOf(a.symbol)-names.indexOf(b.symbol));
 const sets=results.map(r=>new Set(r.bars.map(b=>new Date(b.t).toISOString().slice(0,10))));const common=results.length?[...sets[0]].filter(t=>sets.every(set=>set.has(t))):[];
 const series=results.map(r=>{const map=new Map(Pro.priceSeries(r.bars).rows.map(x=>[new Date(x.t).toISOString().slice(0,10),x.c])),first=map.get(common[0]);return{symbol:r.symbol,source:r.source,basis:Pro.priceSeries(r.bars).basis,rows:common.map(t=>({t:Date.parse(t),value:map.get(t)/first*100})),metrics:A.metrics(Pro.priceSeries(r.bars).rows.map(b=>({...b,o:b.c,h:b.c,l:b.c})))};});
 return{series,correlations:results.map(a=>({symbol:a.symbol,values:results.map(b=>({symbol:b.symbol,...Pro.correlation(a.bars,b.bars)}))})),errors,commonObservations:common.length,method:'Comparison curves use common dated closes rebased to 100. Pairwise correlations use aligned log returns (minimum 30) on each pair’s own common dates; coverage can differ. Risk and momentum describe each symbol’s own available history.'};
}

if(path==='/api/v2/research-meta')return{presets:Q.PRESETS,horizons:[1,5,10,21,63,126,252,504,756,1260],ranges:Object.keys(Public.ranges),mode:'read-only-research'};
if(path==='/api/v2/import-data'&&method==='POST')return Public.importCSV(args);
if(path==='/api/v2/quant'){
 const sym=symbol(url.searchParams.get('symbol')),range=url.searchParams.get('range')||'5y',preset=url.searchParams.get('preset')||'trend',horizon=Number(url.searchParams.get('horizon')||21),frame=url.searchParams.get('frame')||'daily';
 if(!Q.PRESETS[preset]||!['daily','weekly','monthly'].includes(frame)||![1,5,10,21,63,126,252,504,756,1260].includes(horizon))fail('Unsupported research parameters');
 const[h,bench,f,fin]=await Promise.all([history(sym,range),settled(()=>history('NIFTY',range)),settled(()=>P.getFundamentals(sym,true)),settled(()=>P.getFinancials(sym,true))]);
 const bb=bench.ok?bench.data.bars:[],features=Q.features(Q.aggregate(h.bars,frame));
 return{symbol:sym,source:h.source,asOf:h.lastDate,fetchedAt:h.fetchedAt,range,frame,historyCount:h.bars.length,chart:features,benchmarkChart:Q.aggregate(bb,frame).map(b=>({t:b.t,c:b.c})),adjustment:h.adjustment,corporateActions:h.corporateActions||null,coverage:{fundamentals:f.ok,statements:fin.ok,benchmark:bench.ok},fundamentals:f.ok?f.data:null,quality:Q.quality(f.ok?f.data:{},fin.ok?fin.data:{},Object.fromEntries(['minGrowth','minROE','maxDebt','maxPE'].filter(k=>url.searchParams.has(k)).map(k=>[k,Number(url.searchParams.get(k))]))),study:Q.study(h.bars,bb,preset,horizon),risk:Q.risk(h.bars,bb),horizons:[1,5,10,21,63,126,252,504,756,1260].map(n=>({sessions:n,...Q.study(h.bars,bb,preset,n).test})),benchmark:bench.ok?{source:bench.data.source,asOf:bench.data.lastDate}:null,mode:'read-only-research'};
}

fail('Unknown endpoint',404)}
module.exports={connections:C,route,start,quote,history,company,statement};
