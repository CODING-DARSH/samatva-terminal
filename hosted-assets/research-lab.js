import {timeline,statementCharts,peerCharts,bars} from '/market-visuals.js'
import * as U from '/ui.js'
import * as D from '/data.js'
const e=x=>U.esc(String(x??'—')),sym=encodeURIComponent,ok=Number.isFinite
const num=(n,u='')=>ok(n)?U.num(n,2)+u:'—'
const tone=(v,u='%')=>'<span class="'+(v>0?'rx-up':v<0?'rx-down':'')+'">'+(v>0?'+':'')+num(v,u)+'</span>'
const source=(url,title)=>/^https:\/\/(?:nsearchives|archives|www)\.nseindia\.(?:com|in)\//.test(url||'')?'<a target="_blank" rel="noopener" href="'+e(url)+'">'+e(title)+' ↗</a>':e(title)
const note=t=>'<p class="rx-note">'+e(t)+'</p>'
const box=(title,content)=>'<section class="rx-box"><h2>'+e(title)+'</h2>'+content+'</section>'
const table=(cols,rows)=>rows.length?'<div class="rx-table" tabindex="0"><table><thead><tr>'+cols.map(x=>'<th>'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+(x??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':note('No records returned for this selection.')
const metrics=rows=>'<div class="rx-metrics">'+rows.map(([name,v])=>'<div><small>'+e(name)+'</small><strong>'+v+'</strong></div>').join('')+'</div>'
const link=(id,s,t)=>'<a class="rx-link" href="#'+id+'?symbol='+sym(s)+'">'+e(t)+'</a>'
const picker=(symbol,id,blank=false)=>'<form class="rx-controls" data-picker><input maxlength="29" aria-label="NSE symbol" placeholder="'+(blank?'All companies':'NSE symbol')+'" value="'+e(symbol)+'" '+(blank?'':'required')+'><button>Open</button>'+(symbol?link('technicals',symbol,'Chart')+link('fundamentals',symbol,'Fundamentals'):'')+'</form>'
function wrap(ctx,title,info,html){
 ctx.root.innerHTML='<div class="rx"><header class="rx-top"><div><h1>'+e(title)+'</h1>'+note(info)+'</div>'+html+'</header><div data-preview></div></div>'
 const f=ctx.root.querySelector('[data-picker]')
 if(f)f.onsubmit=ev=>{ev.preventDefault();location.hash=document.body.dataset.route+'?symbol='+sym(f.querySelector('input').value.toUpperCase().trim())}
 return ctx.root.querySelector('[data-preview]')
}
async function load(host,path,render,body){
 host.innerHTML=U.loading('Checking source data…')
 try{
  const d=await D.api(path,body?{method:'POST',body}:undefined)
  if(host.isConnected)host.innerHTML=render(d)
  return d
 }catch(err){if(host.isConnected)host.innerHTML=U.error(err)}
}
const sectorTag=id=>id?'<a href="#'+document.body.dataset.route+'">'+e(id)+' ×</a>':''
function nav(page,total,size=100){
 return '<div class="rx-controls"><button data-page="-1" '+(!page?'disabled':'')+'>Previous</button><span>'+e(total)+' records · Page '+(page+1)+'</span><button data-page="1" '+(total<=(page+1)*size?'disabled':'')+'>Next</button></div>'
}
function shareholding(rows){
 if(!rows?.length)return ''
 const quarters=[...new Map(rows.map(r=>[r.period,r])).values()].sort((a,b)=>b.period.localeCompare(a.period))
 const change=(r,prior,key,days,gap)=>{
  const delta=(Date.parse(r.period)-Date.parse(prior?.period))/86400000
  return Math.abs(delta-days)<gap&&ok(r[key])&&ok(prior?.[key])?tone(r[key]-prior[key],' pp'):'—'
 }
 return box('Quarterly shareholding',note('Bars show the promoter stake as a share of outstanding equity. Changes are in percentage points.')+
  table(['Period','Promoter','Quarter Δ','Year Δ','Public','Quarter Δ','Employee trust','Filed','Notes'],quarters.map((r,i)=>{
   const prior=quarters[i+1],year=quarters.find(x=>Math.abs((Date.parse(r.period)-Date.parse(x.period))/86400000-365)<15)
   const bar=ok(r.promoter)&&r.promoter>=0&&r.promoter<=100?'<meter min="0" max="100" value="'+r.promoter+'" aria-label="Promoter stake"></meter> ':''
   return [source(r.sourceURL,r.period),bar+num(r.promoter,'%'),change(r,prior,'promoter',91,15),change(r,year,'promoter',365,15),num(r.public,'%'),change(r,prior,'public',91,15),num(r.employeeTrust,'%'),e(r.published),e(r.notes)]
  })))
}
function ledger(d,compact=false){
 const rows=d.rows
 const coverage=d.coverage
 return note('NSE · Bulk through '+(coverage.bulk||'—')+' · Block through '+(coverage.block||'—')+' · PIT '+coverage.pit+' · SAST '+coverage.sast)+
 shareholding(d.ownership)+
 '<div class="rx-feed">'+rows.map(r=>'<article><div>'+ (r.symbol?link(compact?'business':'exchange-of-hands',r.symbol,r.symbol):e(r.company))+'<small>'+source(r.url,r.kind)+' · '+e(r.date)+'</small></div><div><strong>'+e(r.client||'Not disclosed in filings')+'</strong><small>'+e(r.category)+' · inferred</small>'+(r.mode?note(r.mode):'')+'</div><div><b class="'+(r.side==='BUY'?'rx-up':r.side==='SELL'?'rx-down':'')+'">'+e(r.side)+'</b> '+(r.qty?e(r.qty.toLocaleString('en-IN')):'')+'<small>'+(r.value!=null?'₹'+num(r.value)+' Cr':'')+(r.price?' · ₹'+num(r.price)+(r.kind==='PIT'?' implied':''):'')+'</small></div><div>'+e(r.role||r.kind)+(ok(r.churn)?'<small>Two-way '+num(r.churn,'%')+' · net '+e(r.netShares)+'</small>':'')+'<small>'+(r.published?'Filed '+e(r.published)+' IST':r.time?e(r.time)+' IST':'Date only')+'</small>'+(r.ltp?'<small>₹'+num(r.ltp)+' · '+tone(r.spread)+' · '+e(r.at)+'</small>':'')+'</div></article>').join('')+'</div>'+
 (!rows.length?note('No matching disclosed events in the returned reports.'):'')+
 note('Same-day two-way volume is twice the smaller side divided by gross shares. It does not establish intent or a wash trade. Missing trade times stay blank. Quotes are sampled for up to 12 symbols per page.')+(compact?'':'')
}
function linksGraph(groups){
 const nodes=groups.slice(0,6),symbols=[...new Set(nodes.flatMap(x=>x.symbols))].slice(0,10)
 if(!symbols.length)return ''
 const edges=nodes.map((x,i)=>symbols.map((s,j)=>x.symbols.includes(s)?'<path d="M270 '+(20+34*i)+' C330 '+(20+34*i)+' 330 '+(20+34*j)+' 390 '+(20+34*j)+'" fill="none" stroke="var(--sv-mint)" opacity=".6" stroke-width="2"/>':'').join('')).join('')
 return '<div style="overflow:auto"><svg role="img" aria-label="Shared disclosure names across up to ten stocks" style="min-width:550px;width:100%;max-width:780px" viewBox="0 0 560 '+(34*Math.max(nodes.length,symbols.length)+12)+'" font-size="12" fill="currentColor">'+edges+nodes.map((x,i)=>'<text x="4" y="'+(24+i*34)+'">'+e(x.name.slice(0,32))+'</text>').join('')+symbols.map((s,j)=>'<a href="#exchange-of-hands?symbol='+encodeURIComponent(s)+'"><text x="399" y="'+(24+j*34)+'">'+e(s)+'</text></a>').join('')+'</svg></div>'
}
function activityRadar(list){
 if(!list?.length)return ''
 const names=list.filter(x=>Number.isFinite(x.buy)&&Number.isFinite(x.sell)&&x.buy+x.sell>0).sort((a,b)=>b.days-a.days).slice(0,6)
 if(!names.length)return ''
 return box('Repeat activity radar',note('Reported share mix on multiple dates. Bars compare buys and sells within each disclosure group. Activity alone does not establish intent.')+names.map(x=>'<div class="ev-line"><strong>'+link('exchange-of-hands',x.symbol,x.symbol)+' · '+e(x.name)+'</strong><span>'+x.days+' days</span></div><div class="own-ratio"><i style="width:'+100*x.buy/(x.buy+x.sell)+'%"></i></div>'+note(U.num(x.buy,0)+' bought · '+U.num(x.sell,0)+' sold')).join(''))
}
function ownershipView(d){
 const s=d.summary
 if(!s)return ''
 const board=list=>table(['Company','Participant','Source','Days','Bought','Sold','Net shares','Gross ₹ Cr'],list.map(r=>[
 link('exchange-of-hands',r.symbol,r.symbol),'<a href="#exchange-of-hands?'+e(new URLSearchParams({party:r.name}))+'">'+e(r.name)+'</a>',r.insider?'Insider':'Bulk / block',r.days,U.num(r.buy,0),U.num(r.sell,0),tone(r.buy-r.sell,''),r.missing?'—':num(r.gross)]))
 const gross=s.buys+s.sells
 return metrics([['Reported buys',s.market?'₹'+num(s.buys)+' Cr':'—'],['Reported sells',s.market?'₹'+num(s.sells)+' Cr':'—'],['Insider buys / sales',s.pit],['Pledges',s.pledges],['SAST notices',s.notices]])+
 (gross?'<div class="own-ratio"><i style="width:'+100*s.buys/gross+'%"></i></div>':'')+
 note('Amounts cover matching bulk and block disclosures across all pages. Both sides may be reported. Insider filings and pledges are counted separately.')+
 (s.missing?note(s.missing+' records with unknown direction or value excluded from totals.'):'')+
 (s.overlap?.length?'<details class="ev-desk"><summary>Participants across companies · matching disclosures</summary>'+linksGraph(s.overlap)+note('Names matched exactly after case normalization. This identifies shared activity, not beneficial ownership.')+s.overlap.map(x=>'<p><b>'+e(x.name)+'</b> · '+x.symbols.map(k=>link('exchange-of-hands',k,k)).join(' · ')+'</p>').join('')+'</details>':'')+
 timeline(s.days)+activityRadar(s.repeat)+
 (s.leaders.length?box('Largest disclosed activity',board(s.leaders)+note('Top ten by reported gross value. Net shares reflect the filters above. Select a participant to trace their other disclosures.')+
 (s.repeat.length?'<details><summary>Repeat participants · multiple dates in the same stock</summary>'+board(s.repeat)+'</details>':'')):'')
}
export async function exchange(ctx){
 const symbol=ctx.params.get('symbol')||'',id=ctx.params.get('sector')||''
 const out=wrap(ctx,'Ownership changes','Bulk & block · 30 days   /   PIT · 90 days   /   SAST · 180 days',picker(symbol,'exchange-of-hands',true)+sectorTag(id))
 const filters=Object.fromEntries(['kind','side','party'].map(k=>[k,ctx.params.get(k)||'']))
 const options=(k,label,values)=>'<select name="'+k+'" aria-label="'+label+'"><option value="">'+label+'</option>'+values.map(v=>'<option '+(filters[k]===v?'selected':'')+'>'+v+'</option>').join('')+'</select>'
 out.insertAdjacentHTML('beforebegin','<form class="own-filters">'+options('kind','All reports',['Bulk','Block','PIT','SAST'])+options('side','All actions',['BUY','SELL','PLEDGE','Notice'])+'<input name="party" aria-label="Participant, role or category" maxlength="80" placeholder="Participant, role or category" value="'+e(filters.party)+'"><button>Apply</button><a href="#exchange-of-hands">Reset</a></form>')
 const form=ctx.root.querySelector('.own-filters')
 form.onsubmit=ev=>{
  ev.preventDefault()
  const p=new URLSearchParams(new FormData(form))
  if(symbol)p.set('symbol',symbol)
  if(id)p.set('sector',id)
  location.hash='exchange-of-hands?'+p
 }
 let page=0,busy=false
 async function show(quiet=false){
  if(busy||!ctx.valid())return
  busy=true
  if(!quiet)out.innerHTML=U.loading()
  try{
   const d=await D.api('exchange-of-hands?'+new URLSearchParams({symbol,sector:id,page,...filters}))
   if(!ctx.valid())return
   const html=ownershipView(d)+nav(page,d.total)+ledger(d)+nav(page,d.total)
   if(quiet&&(out.dataset.at===d.retrieved||out.querySelector('details[open]')||out.contains(document.activeElement)))return
   out.dataset.at=d.retrieved;out.innerHTML=html
   for(const b of out.querySelectorAll('[data-page]'))b.onclick=()=>{page+=Number(b.dataset.page);show();window.scrollTo(0,0)}
  }catch(err){if(!quiet)out.innerHTML=U.error(err)}
  finally{busy=false}
 }
 const timer=setInterval(()=>{if(!document.hidden)show(true)},90000)
 ctx.cleanup(()=>clearInterval(timer))
 await show()
}
async function loadFo(host,s){
 const raw=await load(host,'research-fo?symbol='+sym(s),fo)
 if(!raw||!host.isConnected||['NIFTY500','INDIAVIX'].includes(s))return
 const q='?symbol='+sym(s),prefix='upstox/'+(s==='NIFTY'?'nifty':'stock')+'-'
 const live=await D.api(prefix+'futures'+q).catch(()=>null)
 if(!host.isConnected||!live)return
 if(live.futureTime&&live.future>0&&live.previousClose>0&&live.previousOI>0&&ok(live.oi)){
  const p=100*(live.future/live.previousClose-1),oi=100*(live.oi/live.previousOI-1)
  const state=!oi||!p?'Neutral':p>0?(oi>0?'Long Buildup':'Short Covering'):(oi>0?'Short Buildup':'Long Unwinding')
  host.insertAdjacentHTML('afterbegin',box('Upstox · '+state,metrics([['Future',num(live.future)],['Change',tone(p)],['OI',tone(oi)]])+note('Expiry '+live.expiry+' · '+new Date(live.futureTime).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST')))
 }
 if(!raw.options){
  const expiry=(await D.api(prefix+'expiries'+q).catch(()=>null))?.expiries?.[0]
  if(!expiry)return
  const c=await D.api(prefix+'chain'+q+'&expiry='+sym(expiry)).catch(()=>null)
  if(!c||!host.isConnected)return
  host.insertAdjacentHTML('beforeend',box('Upstox options · '+expiry,metrics([['PCR',num(c.pcr)],['Call OI strikes',c.callOI.map(x=>num(x.strike)).join(' / ')],['Put OI strikes',c.putOI.map(x=>num(x.strike)).join(' / ')]])+note(c.retrievedAt)))
 }
}
function fo(d){
 const f=d.future,o=d.options
 return box(d.symbol+' · '+(f?.regime||d.reason||'Futures unavailable'),note('NSE futures · '+(f?.date||'—')+' · expiry '+(f?.expiry||'—')+(f?.roll?' · Rollover detected. Cross-expiry changes withheld.':''))+
 metrics([['Futures close',num(f?.close)],['Price · 1d',tone(f?.price)],['OI · 1d',tone(f?.oi)],['OI · 3d',tone(f?.oi3)],['Ban list',d.ban?e(d.ban.date)+' · '+(d.ban.listed?'Yes':'No'):'—'],['Delivery · '+(d.deliveryDate||'—'),num(d.delivery,'%')]])+note(d.divergence||'No comparable cash delivery signal.')+
 (o?note('NSE option chain · expiry '+o.expiry+' · '+(o.timestamp||'retrieved '+o.retrievedAt))+metrics([['PCR · OI',num(o.pcr)],['Call OI',tone(o.callChangePct)],['Put OI',tone(o.putChangePct)],['Max pain',num(o.maxPain)],['Call walls',o.ceWalls.map(x=>num(x.strike)).join(' / ')||'—'],['Put walls',o.peWalls.map(x=>num(x.strike)).join(' / ')||'—']]):note('Current option chain unavailable.')))
}
const missing='Not disclosed in filings'
const rptLink=(url,label)=>{
 const s=String(url||'');
 if(!/^https:\/\//i.test(s))return e(label);
 return '<a target="_blank" rel="noopener noreferrer" href="'+e(s)+'">'+e(label)+' ↗</a>';
};
const rptArrow=(curr,prev)=>{
 if(!ok(curr)||!ok(prev))return '';
 const d=curr-prev;
 if(Math.abs(d)<1e-6)return ' <span class="rpt-flat">–</span>';
 return d>0?' <span class="rx-up">▲</span>':' <span class="rx-down">▼</span>';
};
const fmtCr=(v,d=0)=>ok(v)?'₹'+U.num(v,d)+' Cr':'—';
const fmtRawCr=(v,d=0)=>ok(v)?'₹'+U.num(v/1e7,d)+' Cr':'—';
const fmtPct=(v,d=2,sign=false)=>ok(v)?(sign&&v>0?'+':'')+U.num(v,d)+'%':'—';
const fmtX=(v,d=2)=>ok(v)?U.num(v,d)+'×':'—';
const rptTable=(cols,rows,opts={})=>{
 if(!rows?.length)return '';
 if(cols.length>7&&!opts.noSplit){
  const chunks=[];
  for(let start=1;start<cols.length;start+=6){
   const idxs=[0,...Array.from({length:Math.min(6,cols.length-start)},(_,i)=>start+i)];
   chunks.push('<div class="rpt-tbl-wrap"><table><caption>'+e(idxs.slice(1).map(i=>cols[i]).join(' · '))+'</caption><thead><tr>'+idxs.map(i=>'<th>'+e(cols[i])+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+idxs.map(i=>'<td>'+(r[i]??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>');
  }
  return chunks.join('');
 }
 return '<div class="rpt-tbl-wrap"><table><thead><tr>'+cols.map(c=>'<th>'+e(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+(x??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
};
const rptKpi=items=>{
 const valid=items.filter(([,v])=>v!=null&&v!==''&&v!=='—');
 if(!valid.length)return '';
 return '<div class="rx-metrics">'+valid.map(([k,v,sub])=>'<div><small>'+e(k)+'</small><strong>'+v+'</strong>'+(sub?'<em>'+e(sub)+'</em>':'')+'</div>').join('')+'</div>';
};
const rptSection=(title,sub,body)=>body?'<section class="rx-box"><h2>'+e(title)+(sub?'<span class="rpt-sub">'+e(sub)+'</span>':'')+'</h2>'+body+'</section>':'';

const rptScheduleTable=(sched,showInr=false)=>{
 if(!sched?.periods?.length||!sched?.rows?.length)return '';
 const cols=['Line Item',...sched.periods];
 return rptTable(cols,sched.rows.map(r=>[
  e(r.label),
  ...r.values.map(v=>{
   if(!v||v.raw==null||String(v.raw).trim()==='')return '—';
   if(showInr&&v.inr)return e(String(v.raw))+'<br><span class="rpt-mini">'+e(v.inr)+'</span>';
   return e(String(v.raw));
  })
 ]));
};

const rptPackTable=(pack)=>{
 if(!pack?.periods?.length||!pack?.rows?.length)return '';
 const cols=['Line Item',...pack.periods];
 return rptTable(cols,pack.rows.map(r=>[
  e(r.label),
  ...r.values.map((v,i)=>{
   if(!ok(v))return '—';
   const prev=i>0?r.values[i-1]:null;
   const isPct=/%|Ratio/i.test(r.label);
   const isDec=/EPS|D\/E/i.test(r.label);
   return U.num(v,isPct?1:isDec?2:0)+(isPct?'%':'')+rptArrow(v,prev);
  })
 ]));
};

const rptHoldersTable=(list,title)=>{
 if(!list?.length)return '';
 return '<h3>'+e(title)+' ('+list.length+')</h3>'+rptTable(
  ['Entity / Institution','Latest %','QoQ Δ (pp)','YoY Δ (pp)','Latest Qtr'],
  list.map(h=>[
   e(h.name),
   fmtPct(h.latestPct,2),
   ok(h.qoqDelta)?tone(h.qoqDelta,' pp'):'—',
   ok(h.yoyDelta)?tone(h.yoyDelta,' pp'):'—',
   e(h.latestPeriod||'—')
  ])
 );
};

function buildFullReportHtml(symbol,bundle){
 const {dossier:dos,profile:prof,deep,hands,foData,upstoxFut,qual,peers,fallbackFilings}=bundle;
 const stamp=new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
 const m=prof?.metrics||{};
 const bm=prof?.bankMetrics||{};
 const vm={...m,...bm};
 const px=prof?.priceContext||{};
 const dm=dos?.market||{};
 const ns=prof?.nicheSignals||{};
 const dp=deep?.profile||{};
 const dmeta=deep?.meta||{};
 const sched=deep?.schedules||{};
 const inv=deep?.investors||{};
 const closePrice=ok(px.close)?px.close:ok(dm.price)?dm.price:null;
 const mcapCr=ok(vm.marketCap)?vm.marketCap/1e7:ok(dm.cap)?dm.cap:null;
 const companyName=prof?.name||symbol;
 const capLabel=prof?.cap?prof.cap.type+' (AMFI #'+prof.cap.rank+')':'';
 const sectorLine=[px.sector||dmeta.sector,px.industry||dmeta.industry,capLabel].filter(Boolean).join(' · ');
 const idLine=[
  dmeta.isin?'ISIN: '+dmeta.isin:'',
  dp.links?.bseCode?'BSE: '+dp.links.bseCode:'',
  dmeta.listingDate?'IPO / Listed: '+dmeta.listingDate:'',
  deep?.scope||prof?.scope||''
 ].filter(Boolean).join(' · ');
 const range52=(ok(closePrice)&&ok(px.low52w)&&ok(px.high52w)&&px.high52w>px.low52w)?(()=>{
  const pos=Math.max(0,Math.min(100,((closePrice-px.low52w)/(px.high52w-px.low52w))*100));
  const offHigh=(closePrice/px.high52w-1)*100;
  return '<div class="rpt-52w"><div class="rpt-52w-meta"><span>52-Week Range: ₹'+U.num(px.low52w,2)+' – ₹'+U.num(px.high52w,2)+'</span><span>'+fmtPct(offHigh,1,true)+' from 52W High</span></div><div class="rpt-52w-track"><i style="left:'+pos.toFixed(1)+'%"></i></div></div>';
 })():'';

 // 1. Business Overview — What the company does & Owner's Manual Checklist
 let bizBody='';
 const linksHtml=[
  dp.links?.website?rptLink(dp.links.website,'Official Website'):'',
  dp.links?.bseUrl?rptLink(dp.links.bseUrl,'BSE '+dp.links.bseCode):'',
  dp.links?.nseUrl?rptLink(dp.links.nseUrl,'NSE '+symbol):''
 ].filter(Boolean).join(' &nbsp;·&nbsp; ');
 if(dp.about)bizBody+='<p class="rpt-lead"><strong>Business Overview:</strong> '+e(dp.about)+'</p>';
 if(dp.keyPoints)bizBody+='<p class="rpt-lead" style="margin-top:4pt"><strong>Key Business Architecture &amp; Segment Notes:</strong> '+e(dp.keyPoints)+'</p>';
 if(linksHtml)bizBody+='<p class="rx-note" style="margin-top:4pt">'+linksHtml+'</p>';
 const seas=dp.seasonality;
 const seasText=seas
  ?(seas.isSeasonal?'Seasonal pattern observed (peak '+seas.peakQuarter+' vs trough '+seas.troughQuarter+', '+U.num(seas.spreadPct,0)+'% spread)':'Relatively steady across quarters (peak '+seas.peakQuarter+' vs trough '+seas.troughQuarter+', '+U.num(seas.spreadPct,0)+'% spread)')
  :'Insufficient quarterly history';
 const matRow=sched.expenses?.rows?.find(r=>/material/i.test(r.label));
 const matLatest=matRow?.values?.at(-1);
 const checklist=[
  ['Corporate Identity',idLine||'NSE: '+symbol],
  ['Headquarters / Regd. Office','Verify exact registered office in latest Annual Report (linked in Section 13)'],
  ['Business Segments / Revenue Mix',dos?.financial?.segments?.length?dos.financial.segments.length+' XBRL segment rows (Section 4)':(dp.keyPoints?'See Key Business Architecture above + Annual Report':'Not structured in public feed — open Annual Report / PPT')],
  ['Raw Material Intensity',matLatest?.raw?'Material Cost '+String(matLatest.raw)+(matLatest.inr?' ('+matLatest.inr+')':''):'See Section 4 Expense Breakdown'],
  ['Named Suppliers / Buyers','Not disclosed in structured exchange APIs — check RPT & Concentration notes in Annual Report / Concall PDFs'],
  ['Import / Export & FX Split','Check Forex Earnings/Outgo table in Annual Report (Section 13 links)'],
  ['Govt / Policy / Subsidy Reliance',dp.creditRatings?.length?'Check ICRA/CRISIL/CARE Credit Rating Rationales (Section 13)':'Check Annual Report MD&A / Concall PDFs'],
  ['Seasonality (Computed)',seasText]
 ];
 bizBody+='<h3>Owner’s Business Research Checklist (Verified vs PDF-Only)</h3>'+rptTable(['Dimension','Finding / Where to Verify'],checklist.map(([k,v])=>[e(k),e(v)]));
 const bizSection=rptSection('1. Business Overview — What the Company Does','Company identity, operations, architecture & diligence checklist',bizBody);

 // 2. Executive Valuation & Quality Snapshot
 const coreKpis=prof?.bank?[
  ['Reported Price',ok(closePrice)?'₹'+U.num(closePrice,2):'—'],
  ['Market Cap',fmtCr(mcapCr,0)],
  ['P/B Ratio',fmtX(vm.pb)],
  ['P/E (TTM)',fmtX(vm.pe)],
  ['ROE',fmtPct(vm.roe)],
  ['ROA',fmtPct(vm.roa)],
  ['NIM',fmtPct(vm.nim)],
  ['GNPA / NNPA',ok(vm.gnpa)||ok(vm.nnpa)?fmtPct(vm.gnpa)+' / '+fmtPct(vm.nnpa):'—'],
  ['Provision Coverage',fmtPct(vm.coverage)],
  ['CASA Ratio',fmtPct(vm.casa)],
  ['CRAR / CAR',fmtPct(vm.crar)],
  ['Promoter / FII / DII',ok(vm.promoters)||ok(vm.fii)||ok(vm.dii)?[vm.promoters,vm.fii,vm.dii].map(v=>ok(v)?U.num(v,1)+'%':'—').join(' / '):'—']
 ]:[
  ['Reported Price',ok(closePrice)?'₹'+U.num(closePrice,2):'—'],
  ['Market Cap',fmtCr(mcapCr,0)],
  ['Enterprise Value',fmtRawCr(vm.ev,0)],
  ['P/E (TTM)',fmtX(vm.pe??dm.pe)],
  ['Forward P/E',fmtX(dm.forward)],
  ['P/B Ratio',fmtX(vm.pb)],
  ['P/S Ratio',fmtX(vm.ps)],
  ['EV / EBITDA',fmtX(vm.evEbitda??dm.ev)],
  ['PEG Ratio',fmtX(vm.peg)],
  ['Dividend Yield',fmtPct(vm.dividend)],
  ['ROCE / ROE',ok(vm.roce)||ok(vm.roe??dm.roe)?fmtPct(vm.roce)+' / '+fmtPct(vm.roe??dm.roe):'—'],
  ['ROIC',fmtPct(vm.roic)],
  ['Operating Margin',fmtPct(vm.operatingMargin??dm.opm)],
  ['Net Margin',fmtPct(vm.netMargin)],
  ['Gross Profit (TTM)',fmtCr(dmeta.grossProfitTtmCr,0)],
  ['Goodwill (Latest)',fmtCr(dmeta.goodwillCr,0)],
  ['Debt / Equity',fmtX(vm.de)],
  ['FCF Yield',fmtPct(vm.fcfy)],
  ['Revenue YoY (TTM)',ok(vm.revenueGrowth??dm.growth)?tone(vm.revenueGrowth??dm.growth):'—'],
  ['EPS YoY (TTM)',ok(vm.epsGrowth)?tone(vm.epsGrowth):'—'],
  ['Free Float',fmtPct(vm.float,1)],
  ['Beta (1Y)',fmtX(vm.beta)],
  ['Total Assets (TV)',fmtCr(dmeta.totalAssetsCr,0)],
  ['Total Liabilities (TV)',fmtCr(dmeta.totalLiabilitiesCr,0)]
 ];
 const snapExtra=(ok(dm.target)&&dm.target>0)?'<p class="rx-note">Street analyst mean target: '+e(dm.targetCurrency||'INR')+' '+U.num(dm.target,2)+(dm.fx>1?' (≈ ₹'+U.num(dm.target*dm.fx,2)+' at USD/INR '+U.num(dm.fx,2)+')':'')+' · Source: TradingView NSE API.</p>':'';
 const execSection=rptSection('2. Executive Valuation & Quality Snapshot',prof?.scope?prof.scope+' · '+(prof.moneyBasis||'₹ Cr'):'Latest available market data',range52+rptKpi(coreKpis)+snapExtra);

 // 3. Multi-Year Compounded Growth & Forensic Accounting Signals
 const grEntries=Object.entries(prof?.growthRanges||{}).filter(([,map])=>Object.keys(map||{}).length>0);
 const grCols=grEntries.length?[...new Set(grEntries.flatMap(([,map])=>Object.keys(map)))]:[];
 const grHtml=grEntries.length?rptTable(['Compounded Metric',...grCols],grEntries.map(([title,map])=>[e(title),...grCols.map(c=>ok(map[c])?tone(map[c]):e(map[c]??'—'))])):'';
 const pnlRows=dp.fullPnl?.rows||[];
 const getLatestPnl=re=>pnlRows.find(r=>re.test(r.label))?.values?.at(-1);
 const otherIncLatest=getLatestPnl(/^Other Income/i);
 const pbtLatest=getLatestPnl(/^Profit before Tax/i);
 const otherIncPctPbt=(ok(otherIncLatest)&&ok(pbtLatest)&&pbtLatest>0)?(100*otherIncLatest/pbtLatest):null;
 const taxLatest=getLatestPnl(/^Tax %/i);
 const divLatest=getLatestPnl(/^Dividend Payout/i);
 const latestEq=(prof?.history||[]).at(-1)?.equity;
 const goodwillPctEq=(ok(dmeta.goodwillCr)&&ok(latestEq)&&latestEq>0)?(100*dmeta.goodwillCr/latestEq):null;
 const nicheKpis=[
  ['CFO / PAT (Latest)',ok(ns.cfoToPatLatest)?fmtX(ns.cfoToPatLatest):'—'],
  ['CFO / PAT (3Y Cum.)',ok(ns.cfoToPat3Y)?fmtX(ns.cfoToPat3Y):'—'],
  ['Other Income / PBT',ok(otherIncPctPbt)?fmtPct(otherIncPctPbt,1):'—'],
  ['Effective Tax %',ok(taxLatest)?fmtPct(taxLatest,1):'—'],
  ['Dividend Payout %',ok(divLatest)?fmtPct(divLatest,1):'—'],
  ['Goodwill / Equity',ok(goodwillPctEq)?fmtPct(goodwillPctEq,1):'—'],
  ['CWIP / Fixed Assets',fmtPct(ns.cwipToFixedPct,1)],
  ['OPM Change (3Y)',ok(ns.opmExpansion3Y)?tone(ns.opmExpansion3Y,' pp'):'—'],
  ['Interest Coverage',fmtX(ns.interestCoverage,1)],
  ['Equity Dilution (3Y)',ok(ns.equityDilution3Y)?tone(ns.equityDilution3Y,'%'):'—'],
  ['Promoter Pledged',fmtPct(ns.pledgedPct)],
  ['Promoter QoQ Δ',ok(ns.promoterQoqDelta)?tone(ns.promoterQoqDelta,' pp'):'—'],
  ['FII+DII QoQ Δ',ok(ns.fiiDiiQoqDelta)?tone(ns.fiiDiiQoqDelta,' pp'):'—'],
  ['Shareholders YoY Δ',ok(ns.shareholderDeltaPct)?tone(ns.shareholderDeltaPct,'%'):'—']
 ];
 const notesPros=(prof?.screenerNotes?.pros||[]).map(x=>'<li class="rpt-pro">'+e(x)+'</li>').join('');
 const notesCons=(prof?.screenerNotes?.cons||[]).map(x=>'<li class="rpt-con">'+e(x)+'</li>').join('');
 const notesHtml=(notesPros||notesCons)?'<div class="rpt-twocol">'+(notesPros?'<div><h3>Strengths (Rule-Based Screener Notes)</h3><ul>'+notesPros+'</ul></div>':'')+(notesCons?'<div><h3>Risks &amp; Watchpoints (Rule-Based Screener Notes)</h3><ul>'+notesCons+'</ul></div>':'')+'</div>':'';
 const growthSection=rptSection('3. Multi-Year Growth, Strengths, Risks & Accounting Signals','Compounded trends & cash-vs-profit integrity checks',grHtml+rptKpi(nicheKpis)+notesHtml);

 // 4. Complete Expense Chain & Unit Economics (From Raw Material to Net Profit!)
 let costBody='';
 if(sched.expenses){
  const latestIdx=sched.expenses.periods.length-1;
  const latestPeriod=sched.expenses.periods[latestIdx];
  const findPct=re=>sched.expenses.rows.find(r=>re.test(r.label))?.values?.[latestIdx]?.num;
  const matP=findPct(/material/i)||0;
  const mfgP=findPct(/manufactur/i)||0;
  const empP=findPct(/employee/i)||0;
  const othP=findPct(/other/i)||0;
  const totalCostP=matP+mfgP+empP+othP;
  const ebitdaP=Math.max(0,100-totalCostP);
  if(totalCostP>0&&totalCostP<=130){
   const segs=[
    ['Raw Material',matP,'#b45309'],
    ['Manufacturing',mfgP,'#7c3aed'],
    ['Employee Cost',empP,'#0284c7'],
    ['Other / SG&A / Logistics',othP,'#64748b'],
    ['Operating Profit (EBITDA)',ebitdaP,'#15803d']
   ].filter(([,v])=>v>0.2);
   costBody+='<h3>Where Every ₹100 of Revenue Goes ('+e(latestPeriod)+')</h3>'+
    '<div class="rpt-shp-bar" style="height:11pt">'+segs.map(([l,v,col])=>'<i style="width:'+Math.min(100,v).toFixed(1)+'%;background:'+col+'" title="'+e(l)+': '+v.toFixed(1)+'%"></i>').join('')+'</div>'+
    '<div class="rpt-shp-legend">'+segs.map(([l,v,col])=>'<span><b style="background:'+col+'"></b>'+e(l)+': <strong>₹'+v.toFixed(1)+'</strong> ('+v.toFixed(1)+'%)</span>').join('')+'</div>';
  }
  costBody+='<h3>Detailed Operating Expense Breakdown (% of Sales &amp; ₹ Cr)</h3>'+rptScheduleTable(sched.expenses,true);
 }
 if(dp.fullPnl){
  costBody+='<h3>Full Income Statement Bridge (Sales → EBITDA → PBT → Tax → PAT)</h3>'+rptPackTable(dp.fullPnl);
 }else if(prof?.history?.length){
  const hist=prof.history,revHist=[...hist].reverse();
  const cols=[['Sales','sales',0],['Op. Profit','operatingProfit',0],['OPM %','opm',1],['Net Profit','profit',0],['EPS ₹','eps',2],['CFO','cfo',0],['FCF','fcf',0],['ROCE %','roce',1]].filter(([,k])=>revHist.some(r=>ok(r[k])));
  costBody+=rptTable(['Fiscal Year',...cols.map(([lbl])=>lbl)],revHist.map((r,i)=>{
   const prev=revHist[i+1];
   return [e(r.year),...cols.map(([,k,dec])=>ok(r[k])?U.num(r[k],dec)+rptArrow(r[k],prev?.[k]):'—')];
  }));
 }
 if(prof?.history?.length){
  const hist=prof.history;
  costBody+='<div class="sv-comparisons">'+[
   ['sales','Annual sales · ₹ Cr'],
   ['profit','Annual net profit · ₹ Cr'],
   ['cfo','Operating cash flow · ₹ Cr']
  ].map(([k,t])=>bars(hist.map(r=>[r.year,r[k]]),t)).filter(Boolean).join('')+'</div>';
 }
 if(sched.otherIncome){
  costBody+='<h3>Other Income Split (Normal vs Exceptional One-Off Items · ₹ Cr)</h3>'+rptScheduleTable(sched.otherIncome,false);
 }
 if(dos?.financial?.annual?.length){
  const f=dos.financial;
  const xcols={audit:'Audit',revenue:'Sales',growth:'YoY %',ebitda:'EBITDA',opm:'OPM %',pat:'PAT',patGrowth:'PAT YoY %',ocf:'OCF',fcf:'FCF',conversion:'OCF/PAT %'};
  costBody+='<h3>NSE XBRL Verified Annual Filings ('+e(f.scope)+')</h3>'+rptTable(['Period',...Object.values(xcols)],f.annual.map(r=>[rptLink(r.source,r.period),...Object.keys(xcols).map(k=>k==='audit'?e(r.audit):num(r[k]))]));
  if(f.segments?.length){
   costBody+='<h3>Segment Revenue Breakdown (NSE XBRL · ₹ Cr)</h3>'+rptTable(['Period','Segment','Basis','Revenue'],f.segments.slice(0,20).map(r=>[rptLink(r.sourceURL,r.period),e(r.name),e(r.basis),num(r.revenue)]));
  }
 }
 const annualSection=rptSection('4. Complete Expense Chain, P&L Bridge & Segments','From raw materials & employee cost to operating profit, tax & net profit',costBody);

 // 5. Quarterly Performance & Seasonality Matrix
 let qBody='';
 const qtrs=[...(prof?.quarters||[])];
 if(qtrs.length){
  const revQ=[...qtrs].reverse();
  qBody+='<div class="sv-comparisons">'+[
   ['sales','Quarterly sales · ₹ Cr'],
   ['profit','Quarterly net profit · ₹ Cr'],
   ['opm','Operating margin · %']
  ].map(([k,t])=>bars(qtrs.slice(-8).map(r=>[r.period,r[k]]),t)).filter(Boolean).join('')+'</div>';
  qBody+=rptTable(['Quarter','Sales','YoY %','Op. Profit','OPM %','Net Profit','EPS ₹'],revQ.map((q,i)=>{
   const pq=revQ[i+1];
   return [e(q.period),ok(q.sales)?U.num(q.sales,0)+rptArrow(q.sales,pq?.sales):'—',ok(q.salesGrowth)?tone(q.salesGrowth):'—',ok(q.operatingProfit)?U.num(q.operatingProfit,0)+rptArrow(q.operatingProfit,pq?.operatingProfit):'—',ok(q.opm)?U.num(q.opm,1)+'%'+rptArrow(q.opm,pq?.opm):'—',ok(q.profit)?U.num(q.profit,0)+rptArrow(q.profit,pq?.profit):'—',ok(q.eps)?'₹'+U.num(q.eps,2)+rptArrow(q.eps,pq?.eps):'—'];
  }));
 }else if(dos?.financial?.quarters?.length){
  const f=dos.financial;
  const xcols={revenue:'Sales',growth:'YoY %',ebitda:'EBITDA',opm:'OPM %',pat:'PAT',patGrowth:'PAT YoY %',ocf:'OCF'};
  qBody+=statementCharts(f)+rptTable(['Period',...Object.values(xcols)],f.quarters.map(r=>[rptLink(r.source,r.period),...Object.keys(xcols).map(k=>num(r[k]))]));
 }
 if(seas?.quarters?.length){
  qBody+='<h3>Calendar-Quarter Seasonality Profile ('+(seas.isSeasonal?'Seasonal — '+U.num(seas.spreadPct,0)+'% Peak-to-Trough Spread':'Low Seasonality — '+U.num(seas.spreadPct,0)+'% Spread')+')</h3>'+
   rptTable(['Calendar Qtr','Samples','Avg Sales (₹ Cr)','Avg OPM %'],seas.quarters.map(q=>[
    e(q.quarter+(q.quarter===seas.peakQuarter?' (Peak)':q.quarter===seas.troughQuarter?' (Trough)':'')),
    String(q.count),
    U.num(q.avgSales,0),
    ok(q.avgOpm)?U.num(q.avgOpm,1)+'%':'—'
   ]));
 }
 const quarterSection=rptSection('5. Quarterly Performance & Seasonality','Sequential earnings trajectory & recurring seasonal patterns',qBody);

 // 6. Balance Sheet, Fixed Assets / Gross Block & Debt Structure
 let bsBody='';
 const wcKpis=[
  ['Total Debt',fmtCr(vm.totalDebtCr,0)],
  ['Cash & Equivalents',fmtCr(vm.totalCashCr,0)],
  ['Net Debt / EBITDA',fmtX(vm.netDebt)],
  ['Current Ratio',fmtX(vm.currentRatio)],
  ['Quick Ratio',fmtX(vm.quickRatio)],
  ['Debtor Days',ok(vm.debtorDays)?U.num(vm.debtorDays,0)+' d':'—'],
  ['Inventory Days',ok(vm.inventoryDays)?U.num(vm.inventoryDays,0)+' d':'—'],
  ['Payable Days',ok(vm.payableDays)?U.num(vm.payableDays,0)+' d':'—'],
  ['Cash Conversion Cycle',ok(vm.ccc)?U.num(vm.ccc,0)+' d':'—',prof?.cccPeriod||''],
  ['Working Capital Days',ok(vm.wcDays)?U.num(vm.wcDays,0)+' d':'—']
 ];
 bsBody+=rptKpi(wcKpis);
 if(dp.fullBalanceSheet)bsBody+='<h3>Full Balance Sheet (₹ Cr)</h3>'+rptPackTable(dp.fullBalanceSheet);
 if(sched.borrowings)bsBody+='<h3>Borrowings &amp; Lease Liabilities Breakdown (₹ Cr)</h3>'+rptScheduleTable(sched.borrowings,false);
 if(sched.fixedAssets)bsBody+='<h3>Fixed Assets, Plant &amp; Machinery &amp; Gross Block (₹ Cr)</h3>'+rptScheduleTable(sched.fixedAssets,false);
 if(dp.fullRatios)bsBody+='<h3>Historical Working Capital &amp; Efficiency Ratios</h3>'+rptPackTable(dp.fullRatios);
 const bsSection=rptSection('6. Balance Sheet, Fixed Assets & Debt Architecture','Asset quality, debt structure, capex block & operating cycle',bsBody);

 // 7. Complete Cash Flow Waterfall (PBT → Operations → Capex → FCF)
 let cfBody='';
 if(dp.fullCashFlow)cfBody+='<h3>Annual Cash Flow Summary (₹ Cr)</h3>'+rptPackTable(dp.fullCashFlow);
 if(sched.cfoBridge)cfBody+='<h3>Operating Cash Flow Waterfall (PBT → Working Capital → Tax · ₹ Cr)</h3>'+rptScheduleTable(sched.cfoBridge,false);
 if(sched.cfiBridge)cfBody+='<h3>Investing &amp; Capex Cash Flow Breakdown (₹ Cr)</h3>'+rptScheduleTable(sched.cfiBridge,false);
 const cfSection=rptSection('7. Cash Flow Waterfall & Capex Deployment','Profit-to-cash bridge, working capital drain & capital expenditure',cfBody);

 // 8. Ownership Architecture — Promoters, Family Trusts, LLPs, Top FIIs & DIIs
 let ownBody='';
 const shp=[...(prof?.shareholding||[])];
 if(shp.length){
  const latest=shp.at(-1);
  const slices=[['Promoters',latest.promoters,'#0f766e'],['FIIs',latest.fii,'#0284c7'],['DIIs',latest.dii,'#15803d'],['Govt',latest.government,'#b45309'],['Public',latest.public,'#64748b']].filter(([,v])=>ok(v)&&v>0);
  if(slices.length){
   ownBody+='<div class="rpt-shp-bar">'+slices.map(([,v,col])=>'<i style="width:'+v+'%;background:'+col+'"></i>').join('')+'</div><div class="rpt-shp-legend">'+slices.map(([l,v,col])=>'<span><b style="background:'+col+'"></b>'+e(l)+' '+U.num(v,2)+'%</span>').join('')+'</div>';
  }
  const revS=[...shp].reverse();
  ownBody+=rptTable(['Quarter','Promoters %','FIIs %','DIIs %','Govt %','Public %','Shareholders'],revS.map((r,i)=>{
   const p=revS[i+1];
   return [e(r.period),fmtPct(r.promoters)+rptArrow(r.promoters,p?.promoters),fmtPct(r.fii)+rptArrow(r.fii,p?.fii),fmtPct(r.dii)+rptArrow(r.dii,p?.dii),fmtPct(r.government)+rptArrow(r.government,p?.government),fmtPct(r.public)+rptArrow(r.public,p?.public),ok(r.shareholders)?U.num(r.shareholders,0)+rptArrow(r.shareholders,p?.shareholders):'—'];
  }));
 }
 ownBody+=rptHoldersTable(inv.promoters,'Named Promoters, Family Trusts, LLPs & Promoter Group');
 ownBody+=rptHoldersTable(inv.foreign_institutions,'Named Foreign Institutional Holders (FIIs / FPIs)');
 ownBody+=rptHoldersTable(inv.domestic_institutions,'Named Domestic Institutions, Mutual Funds & Insurers (DIIs)');
 ownBody+=rptHoldersTable(inv.government,'Government Holders');
 ownBody+=rptHoldersTable(inv.public,'Major Public Shareholders (>1%)');
 if(hands?.ownership?.length){
  const qs=[...new Map(hands.ownership.map(r=>[r.period,r])).values()].sort((a,b)=>b.period.localeCompare(a.period)).slice(0,8);
  ownBody+='<h3>NSE Shareholding Filing History</h3>'+rptTable(['Period','Promoter %','Public %','Emp. Trust %','Filed'],qs.map(r=>[rptLink(r.sourceURL,r.period),fmtPct(r.promoter),fmtPct(r.public),fmtPct(r.employeeTrust),e(r.published||'—')]));
 }
 const ownSection=rptSection('8. Ownership Architecture — Promoters, Trusts, FIIs & DIIs','Who actually owns this business entity-by-entity & stake shifts',ownBody);

 // 9. Disclosed Bulk, Block, Insider (PIT), Pledges & SAST Transactions
 let dealsBody='';
 if(hands?.summary){
  const hs=hands.summary;
  dealsBody+=rptKpi([
   ['Disclosed Buys',hs.market?fmtCr(hs.buys,2):'—'],
   ['Disclosed Sells',hs.market?fmtCr(hs.sells,2):'—'],
   ['Insider Filings (90D)',String(hs.pit??0)],
   ['Pledges / Encumbrances',String(hs.pledges??0)],
   ['SAST Notices (180D)',String(hs.notices??0)]
  ]);
  dealsBody+='<p class="rx-note">NSE Coverage · Bulk through '+e(hands.coverage?.bulk||'—')+' · Block through '+e(hands.coverage?.block||'—')+' · PIT '+e(hands.coverage?.pit||'—')+' · SAST '+e(hands.coverage?.sast||'—')+'.</p>';
 }
 if(hands?.rows?.length){
  dealsBody+=rptTable(['Date','Type','Participant','Action','Qty','Value (₹ Cr)','Price / Role'],hands.rows.slice(0,25).map(r=>[
   e(r.date||'—'),
   rptLink(r.url,r.kind||'—'),
   e(r.client||'Not disclosed'),
   '<span class="'+(r.side==='BUY'?'rx-up':r.side==='SELL'?'rx-down':'')+'">'+e(r.side||'—')+'</span>',
   r.qty?e(r.qty.toLocaleString('en-IN')):'—',
   r.value!=null?U.num(r.value,2):'—',
   e([ok(r.price)?'₹'+U.num(r.price,2):'',r.role||''].filter(Boolean).join(' · ')||'—')
  ]));
 }
 const dealsSection=rptSection('9. Institutional, Bulk, Block & Insider Disclosures','Recent exchange-reported transactions & pledges',dealsBody);

 // 10. Management Quality & "Walk the Talk" Quantitative Proof
 const insiderSells=(hands?.rows||[]).filter(r=>/insider|promoter/i.test(r.category||'')&&r.side==='SELL').length;
 const pledgesCount=hands?.summary?.pledges??0;
 const mgtChecks=[
  ['Guidance vs Actuals (Decoded PDFs)',dos?.review?.tests?.length?dos.review.grade+' ('+dos.review.tests.filter(t=>t.met===true).length+'/'+dos.review.tests.length+' met)':'Pending — requires decoded transcript guidance (see Section 13 concall links)'],
  ['Earnings-to-Cash Conversion (CFO/PAT 3Y)',ok(ns.cfoToPat3Y)?fmtX(ns.cfoToPat3Y)+' — '+(ns.cfoToPat3Y>=0.85?'Strong cash backing':ns.cfoToPat3Y>=0.6?'Moderate conversion':'Weak — watch receivables/inventory'):'Unavailable'],
  ['Non-Operating Profit Reliance (Other Inc./PBT)',ok(otherIncPctPbt)?fmtPct(otherIncPctPbt,1)+' — '+(otherIncPctPbt<=15?'Core-driven earnings':otherIncPctPbt<=30?'Moderate treasury share':'Elevated — verify recurring nature'):'Unavailable'],
  ['Promoter Pledge Exposure',ok(ns.pledgedPct)?fmtPct(ns.pledgedPct,2)+' — '+(ns.pledgedPct===0?'Clean (0% pledged)':ns.pledgedPct<10?'Low pledge':'Elevated — risk flag'):'Not disclosed / 0%'],
  ['Promoter Insider Sells / Pledges (Window)',insiderSells+' insider sells · '+pledgesCount+' pledge filings in window'],
  ['Equity Dilution Discipline (3Y Equity Cap Δ)',ok(ns.equityDilution3Y)?tone(ns.equityDilution3Y,'%')+' — '+(ns.equityDilution3Y<=2?'Low/no dilution':ns.equityDilution3Y<=15?'Moderate issuance':'Significant dilution — check ROCE impact'):'Unavailable'],
  ['Effective Tax Rate (Latest FY)',ok(taxLatest)?fmtPct(taxLatest,1)+' — '+(taxLatest>=18&&taxLatest<=32?'Normal Indian corporate range':'Review tax note / subsidies / deferred tax'):'Unavailable'],
  ['Capital Return (Dividend Payout %)',ok(divLatest)?fmtPct(divLatest,1):'Unavailable']
 ];
 let mgtBody=rptTable(['Governance / Quality Proof Check','Observed Evidence (Causal, Verified)'],mgtChecks.map(([k,v])=>[e(k),e(v)]));
 if(dos?.review?.tests?.length){
  mgtBody+='<h3>Explicit Guidance Tests vs Reported Results</h3>'+dos.review.tests.map(t=>'<p class="rx-note"><strong>'+e(t.period+' · '+t.metric)+'</strong> · min ₹'+num(t.minimumCr)+' Cr vs actual ₹'+num(t.actual)+' Cr · <b>'+e(t.met==null?'Pending':t.met?'Met':'Missed')+'</b></p>').join('');
 }
 const mgtSection=rptSection('10. Management Quality & "Walk the Talk" Proof','Evidence-based scorecard — cash backing, dilution, pledges & guidance',mgtBody);

 // 11. Derivatives & Delivery Activity
 let foBody='';
 const f=foData?.future,o=foData?.options;
 if(upstoxFut?.futureTime&&upstoxFut.future>0&&upstoxFut.previousClose>0&&upstoxFut.previousOI>0&&ok(upstoxFut.oi)){
  const chg=100*(upstoxFut.future/upstoxFut.previousClose-1),oiChg=100*(upstoxFut.oi/upstoxFut.previousOI-1);
  const st=!oiChg||!chg?'Neutral':chg>0?(oiChg>0?'Long Buildup':'Short Covering'):(oiChg>0?'Short Buildup':'Long Unwinding');
  foBody+='<h3>Live / Latest Upstox Futures ('+e(st)+')</h3>'+rptKpi([['Future Price','₹'+U.num(upstoxFut.future,2)],['Price Change',tone(chg)],['OI Change',tone(oiChg)],['Expiry',e(upstoxFut.expiry||'—')]]);
 }
 if(f||ok(foData?.delivery)||o){
  foBody+=rptKpi([
   ['Futures Regime',e(f?.regime||foData?.reason||'—')],
   ['Futures Close',ok(f?.close)?'₹'+U.num(f.close,2):'—'],
   ['Price 1D / OI 1D',ok(f?.price)||ok(f?.oi)?tone(f.price)+' / '+tone(f.oi):'—'],
   ['OI 3D',ok(f?.oi3)?tone(f.oi3):'—'],
   ['Delivery %',fmtPct(foData?.delivery,2),foData?.deliveryDate||''],
   ['F&O Ban',foData?.ban?(foData.ban.listed?'YES ('+foData.ban.date+')':'No ('+foData.ban.date+')'):'—'],
   ['PCR (OI)',ok(o?.pcr)?U.num(o.pcr,2):'—'],
   ['Max Pain',ok(o?.maxPain)?'₹'+U.num(o.maxPain,0):'—'],
   ['Call Walls',o?.ceWalls?.length?o.ceWalls.map(x=>U.num(x.strike,0)).join(' / '):'—'],
   ['Put Walls',o?.peWalls?.length?o.peWalls.map(x=>U.num(x.strike,0)).join(' / '):'—']
  ]);
  if(foData?.divergence)foBody+='<p class="rx-note">'+e(foData.divergence)+'</p>';
 }
 const foSection=rptSection('11. Derivatives Positioning & Cash Delivery','NSE F&O positioning, Upstox futures & delivery participation',foBody);

 // 12. Relative Strength & Peer Comparison
 let peerBody='';
 if(qual?.rs&&ok(qual.rs.risk)){
  peerBody+=rptKpi([['Relative Strength (IR)',U.num(qual.rs.risk,2),qual.rs.date||''],['XBRL Period',e(qual.a?.period||'—')],['Sales YoY (XBRL)',ok(qual.a?.growth)?tone(qual.a.growth):'—'],['PAT YoY (XBRL)',ok(qual.a?.patGrowth)?tone(qual.a.patGrowth):'—']]);
 }
 if(peers?.length>1){
  peerBody+=peerCharts(peers)+rptTable(['Company','CMP ₹','Sales YoY','PAT YoY','OPM %','ROE %','EV/EBITDA','P/E','RS (IR)'],peers.map(({symbol:ps,market:pm,a,rs})=>[e(ps),num(pm?.price),tone(a?.growth),tone(a?.patGrowth),num(pm?.opm,'%'),num(pm?.roe,'%'),num(pm?.ev),num(pm?.pe),num(rs?.risk)]));
 }
 const peerSection=rptSection('12. Relative Strength & Peer Benchmarking','Quantitative cross-section vs compared peers',peerBody);

 // 13. Concall Transcripts, PPTs, Credit Ratings, Annual Reports & Announcements
 let docBody='';
 if(dos?.facts?.length){
  docBody+='<h3>Verified PDF Extracts</h3>'+dos.facts.map(x=>'<blockquote><strong>'+e(x.field)+':</strong> '+e(x.quote)+(x.candor?' <em>('+e(x.candor)+')</em>':'')+' — '+rptLink(dos.docs?.[x.doc]?.url+'#page='+x.page,(dos.docs?.[x.doc]?.publishedAt||'PDF')+' · p. '+x.page)+'</blockquote>').join('');
 }
 if(dp.concalls?.length){
  docBody+='<h3>Earnings Concall Archive — Transcripts, PPTs &amp; Recordings ('+dp.concalls.length+')</h3>'+rptTable(
   ['Quarter','Transcript PDF','Investor PPT','Recording'],
   dp.concalls.map(c=>[
    e(c.period),
    c.transcriptUrl?rptLink(c.transcriptUrl,'Transcript PDF'):'—',
    c.pptUrl?rptLink(c.pptUrl,'Presentation'):'—',
    c.recUrl?rptLink(c.recUrl,'Audio / Video'):'—'
   ])
  );
 }
 if(dp.creditRatings?.length){
  docBody+='<h3>Credit Rating Rationales (ICRA / CRISIL / CARE)</h3><ul class="rpt-docs">'+dp.creditRatings.map(r=>'<li><span class="rpt-tag">RATING</span> '+rptLink(r.url,r.title)+'</li>').join('')+'</ul>';
 }
 const allDocs=[];
 const seenUrls=new Set();
 for(const d of (dos?.docs||[])){if(d.url&&!seenUrls.has(d.url)){seenUrls.add(d.url);allDocs.push({title:[d.category,d.publishedAt,d.title].filter(Boolean).join(' · '),url:d.url,src:'NSE PDF'})}}
 for(const d of (dp.annualReports||[])){if(d.url&&!seenUrls.has(d.url)){seenUrls.add(d.url);allDocs.push({title:d.title,url:d.url,src:'Annual Report'})}}
 for(const d of (prof?.documents||[])){if(d.url&&!seenUrls.has(d.url)){seenUrls.add(d.url);allDocs.push({title:d.title,url:d.url,src:'Screener'})}}
 if(allDocs.length){
  docBody+='<h3>Annual Reports &amp; Official Documents ('+allDocs.length+')</h3><ul class="rpt-docs">'+allDocs.slice(0,22).map(d=>'<li><span class="rpt-tag">'+e(d.src)+'</span> '+rptLink(d.url,d.title)+'</li>').join('')+'</ul>';
 }
 const annList=(dos?.filings?.length?dos.filings:fallbackFilings?.items||[]).slice(0,18);
 if(annList.length){
  docBody+='<h3>Recent Exchange Announcements ('+annList.length+')</h3>'+rptTable(['Published','Category','Headline'],annList.map(r=>[e(r.publishedAt||r.date||'—'),e(r.category||'Filing'),rptLink(r.url,r.title||r.description||'Announcement')]));
 }else if(dp.announcements?.length){
  docBody+='<h3>Recent Corporate Announcements (Screener · '+dp.announcements.length+')</h3><ul class="rpt-docs">'+dp.announcements.map(a=>'<li><span class="rpt-tag">FILING</span> '+rptLink(a.url,a.title)+'</li>').join('')+'</ul>';
 }
 const docSection=rptSection('13. Concalls, Credit Ratings, Annual Reports & Filings','Direct links to every transcript, presentation, rating rationale & exchange filing',docBody);

 // 14. Transparent Data Coverage Audit
 const covRows=[
  ['Company Deep Pack (Screener Schedules + Named Holders + TV)',deep?.available?'Loaded · '+Object.keys(sched).length+' schedules · '+(inv.promoters?.length||0)+' promoters':'Unavailable',deep?.scope||'—'],
  ['Company Profile (Screener + TradingView + AMFI)',prof?.available?'Loaded · '+((prof.history?.length||0)+' FY / '+(prof.quarters?.length||0)+' Q / '+(prof.shareholding?.length||0)+' SHP'):'Unavailable',prof?.quoteDate?U.time(prof.quoteDate):'—'],
  ['Concalls / Ratings / Annual Reports',(dp.concalls?.length||0)+' concalls · '+(dp.creditRatings?.length||0)+' ratings · '+allDocs.length+' docs',stamp+' IST'],
  ['NSE XBRL Financial Statements',dos?.financial?'Loaded · '+(dos.financial.scope||'—'):'Unavailable for this request',dos?.financial?.annual?.[0]?.period||'—'],
  ['Ownership / Deals / Insider / SAST',(hands?.rows?.length||hands?.ownership?.length)?((hands?.rows?.length||0)+' events · '+(hands?.ownership?.length||0)+' Q SHP'):'None returned',hands?.coverage?.bulk||'—'],
  ['Derivatives & Delivery (NSE + Upstox)',(f||o||upstoxFut?.future)?'Loaded':'Unavailable / Non-F&O',f?.date||foData?.deliveryDate||'—'],
  ['Verbatim PDF Quote Extraction',dos?.facts?.length?dos.facts.length+' verified quote(s)':(dos?.status==='Gemini key unavailable'?'Disabled (no API key) — transcript PDFs linked above':'Not decoded'),dos?.status||'—']
 ];
 const covSection=rptSection('14. Data Coverage & Source Provenance','Honest summary of every feed included or unavailable at export time',rptTable(['Data Feed','Status','Latest Date / Scope'],covRows));

 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(symbol)} · Samatva Institutional Equity Report</title>
<style>
@page{size:A4 portrait;margin:10mm 10mm 11mm}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:#0f172a;font:8.3pt/1.4 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.print-bar{display:flex;gap:8px;justify-content:flex-end;align-items:center;position:sticky;top:0;z-index:10;background:#f8fafc;border-bottom:1px solid #cbd5e1;padding:10px 14px}
.print-bar span{margin-right:auto;font-size:12px;color:#334155;font-weight:600}
.print-bar button{padding:8px 14px;border:1px solid #0f766e;background:#0f766e;color:#fff;border-radius:6px;font-weight:600;cursor:pointer;min-height:40px;font-size:13px}
.print-bar button.ghost{background:#fff;color:#0f172a;border-color:#cbd5e1}
.rpt-wrap{max-width:210mm;margin:0 auto;padding:12px 14px 20px}
.rpt-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:2.5pt solid #0f766e;padding-bottom:8pt;margin-bottom:10pt}
.rpt-brand{font-size:7pt;letter-spacing:.12em;text-transform:uppercase;color:#0f766e;font-weight:700}
.rpt-head h1{margin:2pt 0 2pt;font-size:16.5pt;letter-spacing:-0.03em;color:#0f172a;line-height:1.15}
.rpt-meta{font-size:7.6pt;color:#475569;margin-top:2pt}
.rpt-ids{font-size:7pt;color:#0f766e;font-weight:600;margin-top:2pt}
.rpt-price-box{text-align:right;flex:0 0 auto}
.rpt-price-box strong{display:block;font-size:15pt;color:#0f172a;line-height:1.1}
.rpt-price-box small{display:block;font-size:7pt;color:#64748b;margin-top:2pt}
.rpt-lead{font-size:7.9pt;line-height:1.48;color:#1e293b;margin:0}
.rpt-mini{font-size:6.1pt;color:#64748b;font-weight:400}
.rx-box{border:0.65pt solid #cbd5e1;border-radius:4pt;padding:7pt 9pt;margin:0 0 8pt;page-break-inside:auto}
.rx-box h2{margin:0 0 6pt;font-size:9.3pt;color:#0f766e;border-bottom:0.5pt solid #e2e8f0;padding-bottom:3pt;display:flex;justify-content:space-between;align-items:baseline;gap:8pt;break-after:avoid}
.rx-box h2 .rpt-sub{font-size:6.6pt;color:#64748b;font-weight:500}
.rx-box h3{margin:7pt 0 3.5pt;font-size:8pt;color:#0f172a;break-after:avoid}
.rx-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4pt;margin:4pt 0 6pt}
.rx-metrics>div{border:0.5pt solid #e2e8f0;padding:3.8pt 5.5pt;border-radius:3pt;background:#f8fafc;break-inside:avoid}
.rx-metrics small{display:block;font-size:6pt;color:#64748b;text-transform:uppercase;letter-spacing:.03em;line-height:1.25}
.rx-metrics strong{display:block;font-size:8.6pt;color:#0f172a;margin-top:1pt}
.rx-metrics em{display:block;font-style:normal;font-size:6pt;color:#64748b}
.rpt-52w{margin:2pt 0 7pt;padding:4pt 6pt;border:0.5pt solid #e2e8f0;border-radius:3pt;background:#f8fafc}
.rpt-52w-meta{display:flex;justify-content:space-between;font-size:6.9pt;color:#334155;margin-bottom:3pt}
.rpt-52w-track{position:relative;height:5pt;border-radius:3pt;background:linear-gradient(90deg,#fecaca,#e2e8f0,#bbf7d0)}
.rpt-52w-track i{position:absolute;top:-2pt;width:3pt;height:9pt;background:#0f172a;border-radius:2pt;transform:translateX(-50%)}
.rpt-tbl-wrap{margin:3pt 0;overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:7.2pt;margin:0 0 5pt;table-layout:fixed}
caption{font-size:6.6pt;text-align:left;color:#64748b;margin:2pt 0;caption-side:top}
th,td{border:0.5pt solid #cbd5e1;padding:2.6pt 3.5pt;text-align:right;overflow-wrap:anywhere;vertical-align:top}
th{background:#f1f5f9;color:#0f172a;font-weight:600;font-size:6.6pt}
th:first-child,td:first-child{text-align:left;width:24%}
thead{display:table-header-group}
tr,figure,blockquote,.rpt-twocol{break-inside:avoid}
.rx-note{font-size:6.8pt;color:#475569;margin:3pt 0;line-height:1.35}
.rpt-twocol{display:grid;grid-template-columns:1fr 1fr;gap:8pt;margin:5pt 0 0}
.rpt-twocol ul{margin:2pt 0 0;padding-left:13pt;font-size:7.2pt}
.rpt-twocol li{margin:2pt 0}
.rpt-pro{color:#14532d}.rpt-con{color:#7f1d1d}
.rpt-shp-bar{display:flex;height:8pt;border-radius:3pt;overflow:hidden;margin:3pt 0 4pt;background:#e2e8f0}
.rpt-shp-bar i{display:block;height:100%}
.rpt-shp-legend{display:flex;flex-wrap:wrap;gap:6pt 10pt;font-size:6.8pt;margin-bottom:5pt;color:#334155}
.rpt-shp-legend b{display:inline-block;width:6pt;height:6pt;border-radius:2pt;margin-right:3pt;vertical-align:middle}
.rpt-docs{margin:2pt 0 4pt;padding:0;list-style:none}
.rpt-docs li{padding:2.4pt 0;border-bottom:0.4pt solid #e2e8f0;font-size:7.4pt}
.rpt-tag{display:inline-block;padding:0.5pt 4pt;border-radius:3pt;background:#e6f4f1;color:#0f766e;font-size:6pt;font-weight:700;margin-right:4pt;text-transform:uppercase}
.sv-comparisons{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6pt;margin:4pt 0 6pt;--ab-bull:#15803d;--ab-bear:#dc2626}
.sv-bars{border:0.5pt solid #e2e8f0;border-radius:3pt;padding:4pt 6pt;break-inside:avoid}
.sv-bars h4{margin:0 0 3pt;font-size:6.9pt;color:#0f766e}
.sv-bars>div{display:grid;grid-template-columns:minmax(42px,1fr) 1.3fr minmax(36px,auto);align-items:center;gap:3pt;font-size:6.2pt;margin:1.5pt 0}
.sv-bars b{text-align:right;white-space:nowrap}
.sv-axis{position:relative;display:block;height:5pt;background:#eef2f7;border-radius:2pt}
.sv-axis i{display:block;position:absolute;inset-block:0;border-radius:2pt}
.rx-up,.positive{color:#15803d;font-weight:700}.rx-down,.negative{color:#dc2626;font-weight:700}.rpt-flat{color:#94a3b8}
blockquote{margin:4pt 0;padding:4pt 7pt;border-left:2pt solid #0f766e;background:#f8fafc;font-size:7.4pt}
a{color:#0f766e;text-decoration:none}
.rpt-foot{margin-top:10pt;padding-top:6pt;border-top:0.5pt solid #cbd5e1;font-size:6.7pt;color:#64748b;text-align:center}
@media screen and (max-width:600px){
 .rpt-wrap{padding:10px}
 .rpt-head{flex-direction:column;align-items:flex-start}
 .rpt-price-box{text-align:left}
 .rx-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
 .sv-comparisons,.rpt-twocol{grid-template-columns:1fr}
 table{table-layout:auto;font-size:10px}
 .print-bar span{font-size:11px}
}
@media print{.print-bar{display:none!important}.rpt-wrap{padding:0;max-width:none}}
</style></head><body>
<div class="print-bar"><span>${e(symbol)} · Institutional A4 Research Report</span><button id="samatva-do-print">Save / Print A4 PDF</button><button class="ghost" id="samatva-close-print">Close</button></div>
<div class="rpt-wrap">
<header class="rpt-head">
 <div>
  <div class="rpt-brand">Samatva Terminal · Owner’s-Manual Equity Research Report</div>
  <h1>${e(companyName)} (${e(symbol)})</h1>
  <div class="rpt-meta">${e(sectorLine||'NSE Listed Equity')} · Generated ${e(stamp)} IST</div>
  ${idLine?'<div class="rpt-ids">'+e(idLine)+'</div>':''}
 </div>
 <div class="rpt-price-box"><strong>${ok(closePrice)?'₹'+U.num(closePrice,2):'—'}</strong><small>${ok(mcapCr)?'MCap ₹'+U.num(mcapCr,0)+' Cr':'NSE Equity'} · Non-Advisory</small></div>
</header>
${bizSection}${execSection}${growthSection}${annualSection}${quarterSection}${bsSection}${cfSection}${ownSection}${dealsSection}${mgtSection}${foSection}${peerSection}${docSection}${covSection}
<footer class="rpt-foot">Samatva Terminal · Educational &amp; Quantitative Research Only · Not SEBI-registered investment advice. Data sourced from Screener.in (statements, schedules, named holders, concalls, ratings), TradingView NSE API, AMFI, NSE India, and Upstox where available. Missing items are never fabricated.</footer>
</div></body></html>`;
}

function presentReportHtml(html,existingWin){
 if(existingWin&&!existingWin.closed){
  existingWin.document.open();existingWin.document.write(html);existingWin.document.close();
  existingWin.document.getElementById('samatva-do-print')?.addEventListener('click',()=>existingWin.print());
  existingWin.document.getElementById('samatva-close-print')?.addEventListener('click',()=>existingWin.close());
  return;
 }
 const dialog=document.createElement('dialog');
 dialog.className='rpt-preview-dialog';
 dialog.setAttribute('aria-label','Equity research report preview');
 const frame=document.createElement('iframe');
 frame.title='Equity research report preview';
 frame.srcdoc=html;
 frame.addEventListener('load',()=>{
  const preview=frame.contentWindow;
  preview.document.getElementById('samatva-do-print')?.addEventListener('click',()=>preview.print());
  preview.document.getElementById('samatva-close-print')?.addEventListener('click',()=>dialog.close());
 },{once:true});
 dialog.append(frame);
 document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.showModal();
}

async function openCleanPrintReport(symbol,state,btn){
 const origLabel=btn?.textContent;
 if(btn){btn.disabled=true;btn.textContent='Building full report…';}
 // Open synchronously inside the click gesture so mobile browsers allow the tab.
 const win=window.open('','_blank');
 if(win&&!win.closed){
  win.document.open();
  win.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(symbol)+' · Preparing Report…</title><style>body{font:15px/1.5 Inter,system-ui,sans-serif;display:grid;place-items:center;min-height:100dvh;margin:0;color:#0f172a;background:#f8fafc;text-align:center;padding:24px}strong{display:block;font-size:18px;color:#0f766e;margin-bottom:6px}</style></head><body><div><strong>Preparing '+e(symbol)+' Equity Research Report…</strong>Gathering statements, ratios, shareholding, deals, F&amp;O, delivery &amp; filings.</div></body></html>');
  win.document.close();
 }
 try{
  const q='?symbol='+sym(symbol);
  const [dosR,profR,deepR,handsR,foR,futR,qualR]=await Promise.allSettled([
   state.dossier?Promise.resolve(state.dossier):D.api('concall-dossier'+q),
   D.api('company-profile'+q),
   D.api('company-deep'+q),
   D.api('exchange-of-hands'+q+'&page=0'),
   D.api('research-fo'+q),
   !['NIFTY500','INDIAVIX'].includes(symbol)?D.api('upstox/'+(symbol==='NIFTY'?'nifty':'stock')+'-futures'+q):Promise.resolve(null),
   D.api('qualify'+q)
  ]);
  const val=r=>r.status==='fulfilled'?r.value:null;
  const dos=val(dosR);
  let fallbackFilings=null;
  if(!(dos?.filings?.length)){
   fallbackFilings=await D.api('disclosures'+q).catch(()=>null);
  }
  const html=buildFullReportHtml(symbol,{
   dossier:dos,
   profile:val(profR),
   deep:val(deepR),
   hands:val(handsR),
   foData:val(foR),
   upstoxFut:val(futR),
   qual:val(qualR),
   peers:state.peers||null,
   fallbackFilings
  });
  presentReportHtml(html,win);
 }catch(err){
  if(win&&!win.closed)win.close();
  U.toast('Report failed: '+(err?.message||'Try again.'));
 }finally{
  if(btn){btn.disabled=false;btn.textContent=origLabel||'Open full A4 report (PDF)';}
 }
}
function dossier(d){
 const f=d.financial,m=d.market
 const reports=(rows,fields)=>table(['Period',...Object.values(fields)],(rows||[]).map(r=>[source(r.source,r.period),...Object.keys(fields).map(k=>k==='audit'?e(r.audit):num(r[k]))]))
 const cols={revenue:'Sales',growth:'YoY %',cogs:'COGS %',gm:'Gross %',ebitda:'EBITDA',opm:'OPM %',pat:'PAT',patGrowth:'PAT YoY %',ocf:'OCF',fcf:'FCF',conversion:'OCF/PAT %'}
 const cite=x=>source(d.docs[x.doc]?.url+'#page='+x.page,(d.docs[x.doc]?.publishedAt||'PDF')+' · p. '+x.page)
 const groups=d.fields.map(field=>{
  const matches=d.facts.filter(x=>x.field===field)
  if(!matches.length)return ''
  return box(field,matches.map(x=>'<blockquote>'+e(x.quote)+'<br>'+e(x.candor||'')+' '+cite(x)+'</blockquote>').join(''))
 }).join('')
 const absent=d.fields.filter(field=>!d.facts.some(x=>x.field===field))
 return '<div class="rx-controls rx-print-hide"><button type="button" data-print>Export full A4 report (PDF)</button>'+(d.status==='Decode available'?'<button data-decode>Decode official PDFs</button>':'')+'</div>'+
 (d.status==='Gemini key unavailable'?note('PDF summaries unavailable · Full financial statements, ratios, shareholding, deals & F&O are included in the A4 report above.'):note(d.status))+'<div class="rx-columns">'+box('Valuation · '+d.symbol,metrics([['Price ₹',num(m?.price)],['Market cap ₹ Cr',num(m?.cap)],['P/E',num(m?.pe)],['EV / EBITDA',num(m?.ev)],['ROE',num(m?.roe,'%')],['Operating margin',num(m?.opm,'%')],['Forward P/E',num(m?.forward)],['Street mean · '+(m?.targetCurrency||'—'),num(m?.target)]])+note(m?m.source+' · '+m.timestamp+(m.fx>1?' · USD/INR '+num(m.fx):''):'API unavailable'))+
 (d.review.tests.length?box('Guidance vs results', '<strong class="rx-grade">'+e(d.review.grade)+'</strong>'+note('Two distinct periods with explicit numerical guidance are needed for a directional grade. Sales and pledge invocations are reviewed alongside reported results.')+
 d.review.tests.map(t=>'<p>'+e(t.period+' · '+t.metric)+' · minimum ₹'+num(t.minimumCr)+' Cr / actual ₹'+num(t.actual)+' Cr · '+e(t.met==null?'Pending':t.met?'Met':'Missed')+'</p>'+note(t.risks.length+' insider cautions · '+t.institutions.length+' institutional records in the available window')+t.risks.map(r=>'<div class="rx-down">'+e(r.date+' '+r.client+' '+r.side+' '+r.qty)+'</div>') .join('')).join('')):'')+'</div>'+
 box('Official documents',d.docs.length?d.docs.map(x=>'<p>'+source(x.url,x.category+' · '+x.publishedAt)+'</p>').join(''):note('No eligible official NSE PDFs returned. Use Export full A4 report (PDF) for Screener annual reports, statements, ownership & F&O.'))+
 (groups?'<div class="rx-columns">'+groups+'</div>':'')+
 (d.facts.some(x=>x.project)?box('Capex project ledger',table(['Facility','Outlay ₹ Cr','Timeline','Impact','Source'],d.facts.filter(x=>x.project).map(x=>[...[0,1,2,3].map(i=>e(x.project[i]||missing)),cite(x)]))):'')+
 (d.facts.length&&absent.length?'<details><summary>'+e(missing+' ('+absent.length+')')+'</summary>'+note(absent.join(' · '))+'</details>':'')+
 (f?statementCharts(f)+box('Annual filings · ₹ Cr · '+f.scope,reports(f.annual,{audit:'Audit',...cols})+note('Only periods explicitly marked audited have verified audit status. Missing cells — '+missing+'.'))+
 box('Sequential quarters · ₹ Cr',reports(f.quarters,cols))+
 box('Balance sheet & working capital',reports(f.annual,{debt:'Debt',cash:'Cash',netDebt:'Net debt',equity:'Equity',de:'D/E',roe:'ROE %',inventory:'Stock days',debtor:'Debtor days',payable:'Payable days'})+note('Days use closing balances and 365 days. ROE uses average annual equity.'))+
 (f.segments.length?box('Segment revenue · ₹ Cr',table(['Period','Business','Basis','Sales'],f.segments.map(r=>[source(r.sourceURL,r.period),e(r.name),e(r.basis),num(r.revenue)]))):''):box('Financial statements',note('NSE XBRL unavailable for this request · Open Fundamentals or tap Export full A4 report (PDF) to pull complete Screener annual & quarterly statements.')))+
 box('NSE disclosures',(d.filings||[]).map(r=>'<p>'+source(r.url,r.publishedAt+' · '+r.title)+'<small>'+e(r.description||'')+'</small></p>').join('')||note('No NSE disclosure returned for this request.'))
}
export async function business(ctx){
 const s=(ctx.params.get('symbol')||D.workspace?.watchlist?.[0]||'RELIANCE').toUpperCase()
 const out=wrap(ctx,'Filings & peers',s+' · Company research',picker(s,'business'))
 const tabs={'overview':'Filings',deals:'Ownership',fo:'F&O & delivery',peers:'Peers'}
 const reportState={dossier:null,peers:null}
 out.innerHTML='<div class="rx-tabs business-tabs" role="group" aria-label="Company research sections">'+Object.entries(tabs).map(([k,v])=>'<button data-view="'+k+'">'+v+'</button>').join('')+'<button type="button" data-full-report class="rx-print-hide" style="margin-left:auto;color:var(--gold);font-weight:600">Full PDF Report</button></div>'+Object.keys(tabs).map(k=>'<div data-slot="'+k+'" hidden></div>').join('')
 const topReportBtn=out.querySelector('[data-full-report]')
 if(topReportBtn)topReportBtn.onclick=()=>openCleanPrintReport(s,reportState,topReportBtn)
 async function show(k,force=false){
  out.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===k))
  out.querySelectorAll('[data-slot]').forEach(b=>b.hidden=b.dataset.slot!==k)
  const host=out.querySelector('[data-slot="'+k+'"]')
  if(host.innerHTML&&!force&&!host.querySelector('.error'))return
  const q='?symbol='+sym(s)
  if(k==='overview'){
   reportState.dossier=await load(host,'concall-dossier'+q,dossier,force?{}:null)||reportState.dossier
   const print=host.querySelector('[data-print]'),decode=host.querySelector('[data-decode]')
   if(print)print.onclick=()=>openCleanPrintReport(s,reportState,print)
   if(decode)decode.onclick=()=>show(k,true)
  }
  if(k==='deals')await load(host,'exchange-of-hands'+q,d=>link('exchange-of-hands',s,'Open full ledger')+ledger(d,true))
  if(k==='fo')await loadFo(host,s)
  if(k==='peers'){
   host.innerHTML='<form class="rx-controls"><input required aria-label="Comparison symbol" maxlength="29" placeholder="Peer symbol"><button>Compare</button></form><div></div>'
   host.querySelector('form').onsubmit=async ev=>{
    ev.preventDefault();const dest=host.lastChild
    dest.innerHTML=U.loading()
    try{
     const rows=await Promise.all([s,host.querySelector('input').value.toUpperCase().trim()].map(x=>D.api('qualify?symbol='+sym(x))))
     reportState.peers=rows
     dest.innerHTML=peerCharts(rows)+table(['Company','CMP ₹','Sales YoY','PAT YoY','OPM','ROE','EV/EBITDA','P/E','Relative strength'],rows.map(({symbol,market:m,a,gate,rs})=>[e(symbol),num(m?.price),tone(a?.growth),tone(a?.patGrowth),num(m?.opm,'%'),num(m?.roe,'%'),num(m?.ev),num(m?.pe),num(rs?.risk)]))+rows.map(x=>note(x.symbol+' · TradingView '+(x.market?.timestamp||'—')+' · NSE XBRL '+(x.a?.period||'—')+' · information ratio through '+(x.rs?.date||'—'))).join('')
    }catch(err){dest.innerHTML=U.error(err)}
   }
  }
 }
 for(const b of out.querySelectorAll('[data-view]'))b.onclick=()=>show(b.dataset.view)
 await show(Object.hasOwn(tabs,ctx.params.get('view'))?ctx.params.get('view'):'overview')
}
export function drawer(){
 const el=document.querySelector('#rx-drawer')
 const route=document.body.dataset.route,params=new URLSearchParams(location.hash.split('?')[1]||'')
 const ticker=params.get('symbol')||(['fundamentals','business'].includes(route)?sessionStorage.getItem('research-company'):'')||document.querySelector('.chart-heading h1,.fund-find input')?.value||document.querySelector('.chart-heading h1')?.textContent||(route==='business'?D.workspace?.watchlist?.[0]||'RELIANCE':'')
 const key=ticker||'Market'
 el.innerHTML='<header class="rx-top"><div><h2 id="rx-title">Activity &amp; flow wire</h2><small>'+e(key)+' · NSE · checks every minute</small></div><form method="dialog"><button aria-label="Close drawer">×</button></form></header><section class="rx-stream" aria-live="polite"></section>'
 el.showModal()
 const feed=el.querySelector('.rx-stream')
 el.onclick=ev=>{if(ev.target===el||ev.target.closest('a[href^="#"]'))el.close()}
 let busy=false
 async function refresh(){
  if(document.hidden||busy||!el.open)return
  busy=true
  try{
   const d=await D.api('research-wire?symbol='+sym(ticker))
   const markup=d.events.map(r=>{
     const kind=/pledge/i.test(r.text)?'ev-pledge':/\bbuy\b/i.test(r.text)?'ev-buy':/\bsell\b/i.test(r.text)?'ev-sell':'';
     const pillCls=kind==='ev-buy'?'good':kind==='ev-sell'?'bad':kind==='ev-pledge'?'warn':'';
     const pillTxt=kind==='ev-buy'?'BUY':kind==='ev-sell'?'SELL':kind==='ev-pledge'?'PLEDGE':(r.tag||'EVENT');
     return '<article class="'+kind+'"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px"><span>'+link('business',r.sym,r.sym)+'</span><span class="pill '+pillCls+'" style="font-size:10px;padding:1px 6px">'+e(pillTxt)+'</span></div><small>'+e([r.date,r.time?r.time+' IST':'',r.tag].filter(Boolean).join(' · '))+'</small><div style="margin-top:3px">'+source(r.url,r.text)+'</div></article>';
   }).join('')||note('No verified events returned.')
   if(feed.dataset.markup!==markup){feed.innerHTML=markup;feed.dataset.markup=markup}
  }catch(err){if(!feed.children.length||feed.querySelector('.loading'))feed.innerHTML=U.error(err)}
  finally{busy=false}
 }
 feed.innerHTML=U.loading()
 const timer=setInterval(refresh,60000);el.addEventListener('close',()=>clearInterval(timer),{once:true});refresh()
}
