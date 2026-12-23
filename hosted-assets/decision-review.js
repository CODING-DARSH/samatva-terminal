import {loadReview} from './forward-review.js';
import {scanIssue} from './closing-quality.js';
import {closeReader,priceCheck,dataIssue,calendarFor} from './review-quality.js';
import * as U from '/ui.js';
import * as D from '/data.js';
import {outcome,paint as targets} from './guidance-ledger.js';
import {eligible} from './research-depth-core.js';
import {financialTrend,judge,screen,regime,classify,quarterKey} from './decision-core.js';
import {convictionDossierOffload} from './compute-client.js';
const e=U.esc,finite=Number.isFinite;
const fmt=(x,s='')=>finite(x)?U.num(x,2)+s:'—';
const pct=x=>fmt(x,'%'),diff=(a,b)=>finite(a)&&finite(b)?fmt(a-b,' pp'):'—';
const money=x=>finite(x)?'₹'+x.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
const path=s=>encodeURIComponent(s);
const tile=(label,value)=>'<div><small>'+e(label)+'</small><strong>'+e(value)+'</strong></div>';
const grid=(...a)=>'<div class="dr-facts">'+a.map(([k,v])=>tile(k,v)).join('')+'</div>';
const part=(n,title,summary,body)=>'<details class="dr-section"><summary><span>'+n+' · '+e(title)+'</span><b>'+e(summary)+'</b></summary><section>'+body+'</section></details>';
const link=(url,text)=>/^https:\/\//.test(url||'')?'<a href="'+e(url)+'" target="_blank" rel="noopener noreferrer">'+e(text)+' ↗</a>':e(text);
export const readCloses=closeReader(url=>D.api(url));
const cache=new Map();
async function request(key,fn){
 const found=cache.get(key);
 if(found&&found.until>Date.now())return found.p;
 const p=Promise.resolve().then(fn).catch(err=>{
  if(cache.get(key)?.p===p)cache.delete(key);
  return {available:false,reason:err?.message||'Request failed'};
 });
 cache.set(key,{p,until:Date.now()+180000});
 if(cache.size>70)cache.delete(cache.keys().next().value);
 return p;
}
function trendData(p,f){
 const candidates=['consolidated','standalone'].map(scope=>{
  const rows=eligible(f?.rows,scope,'quarterly').map(x=>({period:x.period,sales:x.revenue,profit:x.netProfit,sourceURL:x.sourceURL}));
  return {rows,source:'NSE · '+scope,trend:financialTrend(rows)};
 });
 const q=p?.quarters||[];
 candidates.push({rows:q,source:'Company profile · '+(p?.scope||'scope unavailable'),trend:financialTrend(q)});
 return candidates.sort((a,b)=>(quarterKey(b.trend.last?.period)??0)-(quarterKey(a.trend.last?.period)??0)||Number(b.trend.ready)-Number(a.trend.ready))[0];
}
function catalystRows(d,feed){
 const items=feed?.items?.length?feed.items:d?.webAndFilings?.filings||[];
 return items.map(x=>({...x,kind:classify([x.title,x.description,x.summary].join(' '))})).filter(x=>x.kind!=='Other');
}
function ownReport(ownership,p,insider,symbol){
 const hist=(p?.shareholding||[]).slice(-8).reverse(),curr=hist[0],prev=hist[1];
 const filings=(insider?.rows||[]).filter(x=>x.symbol===symbol);
 const total=k=>filings.length&&filings.every(x=>finite(x[k]))?filings.reduce((n,x)=>n+x[k],0):null;
 const periods=[...new Set([...(ownership||[]).map(r=>quarterKey(r.period)),...hist.map(r=>quarterKey(r.period))])].filter(finite).sort((a,b)=>b-a).slice(0,8);
 const table=periods.map(k=>{
  const a=ownership?.find(r=>quarterKey(r.period)===k),b=hist.find(r=>quarterKey(r.period)===k);
  return [a?.sourceURL?U.raw(link(a.sourceURL,a.period)):a?.period||b?.period,pct(a?.promoter??b?.promoters),pct(b?.fii),pct(b?.dii),fmt(b?.shareholders),finite(a?.promoter)?'NSE':'Profile'];
 });
 return grid(['Float · profile',pct(p?.metrics?.float)],['FII change · '+(curr?.period||'—'),curr&&prev&&quarterKey(curr.period)-quarterKey(prev.period)===1?diff(curr.fii,prev.fii):'—'],['DII change',curr&&prev&&quarterKey(curr.period)-quarterKey(prev.period)===1?diff(curr.dii,prev.dii):'—'],['Insider shares acquired',fmt(total('buy'))],['Disposed',fmt(total('sell'))],['Pledged in filings',fmt(total('pledge'))])+
 (table.length?U.table(['Period','Promoters','FII','DII','Holders','Promoter source'],table):'<p>No dated ownership history.</p>')+
 '<p>FII and DII figures come from the profile. DII includes more than mutual funds. Insider window '+e(insider?.from||'—')+' to '+e(insider?.to||'—')+' · latest feed publication '+e(insider?.rows?.[0]?.published||'—')+'. Pledges are reported transactions, not outstanding encumbrances. A missing report does not establish inactivity.</p><a href="#money-flow?issuer='+path(symbol)+'">Insider filings ↗</a> · <a href="#client-deals?symbol='+path(symbol)+'">Bulk and block deals ↗</a>';
}
function draw(host,ctx,v){
 const {symbol,scan,row,dossier:d,profile:p,filings:f,events,ownership,insider,records,entry,date,feed,source,trend:t,rows,exchange}=v;
 const own=ownership?.rows||[],ann=catalystRows(d,feed),cal=events?.events||[];
 const m=p?.metrics||{},i=d?.indicators||{},a=p?.history?.at(-1),b=p?.history?.at(-2);
 const result=judge({...v,ownership:own});
 const gaps=result.wait;
 const archiveUsed=!feed?.items?.length&&d?.webAndFilings?.filings?.length>0;
 const problems=Object.entries(v.issues).filter(([key])=>!archiveUsed||key!==names.feed);
 const fallback=exchange!=='NSE'||(entry&&entry.series!=='EQ');
 if(fallback){
  const risk=entry?.risks||[];
  host.innerHTML='<section class="dr-review" data-state="'+(risk.length?'RISK VETO':'WAIT')+'"><header><div><small>'+e(exchange)+' · '+e(entry?.series||'')+' · '+e(date)+'</small><h2>'+e(symbol)+' · Listing only</h2></div><span>'+e(entry?.setup)+'</span></header>'+
   grid(['Close ₹',fmt(entry?.close)],['Turnover ₹ cr',fmt(entry?.value/100)],['Volume vs median',fmt(entry?.volume,'×')],['20 sessions',pct(entry?.month)])+
   '<p class="dr-reason">'+e(risk.join(' · ')||'No listing screen flags.')+'</p><footer>Seven company checks require an NSE EQ listing. No other security was substituted.</footer></section>';
  return;
 }
 const price=priceCheck(v),reference=price.price;
 if(price.conflict)gaps.unshift('Closing prices disagree. '+price.values.map(([source,x])=>source+' '+money(x)).join(' · '));
 if(!(reference>0))gaps.push('Reference close unavailable.');
 if(!feed?.items?.length&&!d?.webAndFilings?.filings?.length)gaps.push('NSE announcements unavailable.');
 if(entry?.setup==='No setup')gaps.push('No qualifying price and volume setup.');
 if(!finite(m.float))gaps.push('Free float missing.');

 if(!finite(d?.sectorContext?.ret1m))gaps.push('Sector trend unavailable.');
 if(!t.last||quarterKey(date.slice(0,4)+'-'+String(Math.ceil(+date.slice(5,7)/3)*3).padStart(2,'0')+'-01')-quarterKey(t.last.period)>2)gaps.push('Quarterly figures missing or older than two quarters.');
 if(ann.some(x=>x.kind==='Governance'))gaps.push('Review governance disclosure before proceeding.');
 const state=result.veto.length?'RISK VETO':gaps.length?'WAIT':'RESEARCH REVIEW';
 const considered=records.filter(r=>finite(r.outcome.actual));
 const growth=t.accelerating?'Sales and profit accelerating':t.declining?'Sales and profit deteriorating':t.ready?'Mixed growth':'Comparison incomplete';
 const history=[...(d?.forwardEvidence||[]),...(d?.bearishEvidence||[])];
 const actual=history.filter(x=>x.n>0);
 const direction=!result.current?'Session unverified':result.dir>0?'Bullish':result.dir<0?'Bearish':'Mixed or neutral';
 const reasons=[...new Set([...result.veto,...gaps])];
 const watchlink='#conviction?symbol='+path(symbol);
 const valid=()=>ctx.valid()&&host.isConnected&&host.dataset.security===exchange+':'+symbol;
 host.innerHTML='<section class="dr-review" data-state="'+state+'"><header><div><small>RESEARCH REVIEW · '+e(exchange)+' · '+e(date||'Date unknown')+'</small><h2>'+e(symbol)+' · '+e(state)+'</h2></div><span>'+e(direction)+' · '+e(result.market)+'</span></header>'+
 '<div class="dr-health"><span>'+e(reference?money(reference)+' · '+price.source+' close':'Close unverified')+'</span><span>'+e(events?.market?'NSE market calendar · '+events.asOf:'')+'</span>'+
 (archiveUsed?'<span>Using audit filings</span>':'')+
 (problems.length?'<button type="button" data-retry>Retry '+problems.length+' missing '+(problems.length===1?'source':'sources')+'</button>':'<span>Sources loaded</span>')+'</div>'+
 (problems.length?'<details data-issues><summary>Source gaps · '+problems.length+'</summary><ul>'+problems.map(([key,why])=>'<li>'+e(key)+' · '+e(why)+'</li>').join('')+'</ul></details>':'')+
 '<p class="dr-reason">'+e(reasons[0]?.replace(/ — inspect the News & Filings ledger below\./,' · review the source in Deep Audit.')||'Review the evidence and execution conditions. No automatic entry.')+'</p>'+
 grid(
  ['1 · What is happening', (entry?.setup || direction) + (finite(row?.change) ? ' (' + pct(row.change) + ')' : '')],
  ['2 · Why', d?.sectorContext?.sectorName ? d.sectorContext.sectorName + ' · ' + growth : growth],
  ['3 · Supporting', result.checks.filter(c=>c.h?.supported).map(c=>c.days+'s').join(', ') || (result.dir>0?'Trend aligned':'None verified')],
  ['4 · Contradicting', reasons.length ? reasons.length + ' risk/evidence flag(s)' : 'None flagged'],
  ['5 · Reliability', Object.keys(v.issues).length ? Object.keys(v.issues).length + ' source gap(s)' : 'All sources loaded'],
  ['6 · Invalidation', entry?.support ? money(entry.support) : finite(i.atr14) && finite(reference) ? money(Math.max(0, reference - 2*i.atr14)) + ' (2×ATR ref)' : 'Unavailable'],
  ['7 · Similar history', actual.length ? actual[0].n + ' obs · PF ' + fmt(actual[0].profitFactor) : 'Insufficient evidence']
 )+
 (reasons.length>1?'<details><summary>'+reasons.length+' risk flags and evidence gaps</summary><ul>'+reasons.map(r=>'<li>'+e(r)+'</li>').join('')+'</ul></details>':'')+
 part('01','Business & earnings',growth,
 '<p>'+e(source)+' · '+e(t.last?.period||'No dated quarter')+'. Each growth rate compares the same quarter a year earlier. Acceleration requires both rates to be positive and higher than last quarter.</p>'+
 U.table(['Growth','Previous YoY','Latest YoY'],[['Sales',pct(t.previousSales),pct(t.sales)],['Profit',pct(t.previousProfit),pct(t.profit)]])+
 grid(['Operating margin YoY',fmt(t.margin,' pp')],['ROCE · profile',pct(m.roce)],['P/E',fmt(m.pe)],['Debt / equity',fmt(m.de)],['Operating cash / profit · '+(a?.year||'—'),a?.profit>0&&finite(a.cfo)?fmt(a.cfo/a.profit,'×'):'—'],['Annual debt change',b?.debt>0&&finite(a?.debt)?pct(100*(a.debt/b.debt-1)):'—'])+
 (t.last?.sourceURL?link(t.last.sourceURL,'NSE result'):'')+(fallback?'':' <a href="#fundamentals?symbol='+path(symbol)+'">Company fundamentals ↗</a>'))+
 part('02','Catalysts',events?.available?cal.length+' calendar items':'Calendar unavailable',
 (archiveUsed?'<p>NSE filings from Deep Audit · '+e(d.webAndFilings.fetchedAt||'Retrieval date unavailable')+'</p>':'')+
 (events?.reason?'<p>'+e(events.reason)+'</p>':'')+'<p>Exchange calendar · '+e(events?.asOf||'Date unavailable')+' · '+ann.length+' classified announcements. Categories use filing titles and descriptions. Verify the underlying document and financial impact.</p>'+
 (cal.length?U.table(['Date','Purpose','Event risk'],cal.map(x=>[x.date,x.purpose,x.hazardLevel])):'')+
 (ann.length?U.table(['Published','Category','Source'],ann.slice(0,12).map(x=>[x.publishedAt||x.sortDate,x.kind,U.raw(link(x.url,x.title))])):'<p>No classified filings available.</p>')+
 '<div data-order-impact></div>')+
 part('03','Management record',considered.length+' verified outcomes · '+considered.filter(x=>x.outcome.status==='Below range').length+' below range',
 '<p>Only reviewed revenue-growth promises with comparable annual results are counted. Unverified promises remain open.</p>'+(fallback?'':'<button data-targets>Review targets and sources</button><div data-guidance></div>'))+
 part('04','Ownership & supply',own.length?own[0].period+' · NSE':'NSE history unavailable',ownReport(own,p,insider,symbol))+
 part('05','Price & participation',entry?.setup||direction,
 U.table(['Horizon','Previous pts','Now pts','Completed','Net PF','Evidence'],result.checks.map(c=>[c.days+' sessions',fmt(c.prior),fmt(c.score),c.h?.n??'—',fmt(c.h?.profitFactor),result.current?c.reason:'Session unverified']))+
 '<p>Previous points use the preceding published NSE session. Forward results are matched by direction and exact horizon. Intraday evidence is separate.</p>'+
 grid(['Short score',fmt(row?.shortScore,' pts')],['Positional score',fmt(row?.swingScore,' pts')],['Relative volume',fmt(entry?.volume??i.rvol20,'×')],['Delivery',pct(row?.deliveryPct)],['Accumulation streak',fmt(row?.accumulationStreak)],['Distribution streak',fmt(row?.distributionStreak)],[entry?'20-session move':'21-session move',pct(entry?entry.month:d?.returns?.d21)],['ATR / price',pct(i.atrPct)],['Distance to 52W high',pct(row?.from52wHighPct)])+
 (fallback?'':'<a href="#technicals?symbol='+path(symbol)+'">Inspect sweeps and price levels ↗</a>'))+
 part('06','Market & sector',regime(scan?.macro),grid(['Nifty vs EMA 50',typeof scan?.macro?.niftyAboveEma50==='boolean'?scan.macro.niftyAboveEma50?'Above':'Below':'—'],['Advances / declines',fmt(scan?.macro?.breadthAd)],['India VIX',fmt(scan?.macro?.indiaVix)],['Sector',d?.sectorContext?.sectorName||row?.sector||'Unmapped'],['Sector · 1 month',pct(d?.sectorContext?.ret1m)],['Sector FPI ₹ cr',fmt(d?.sectorContext?.fpiNetCr)])+'<p>Broad advance requires Nifty above EMA 50 and more advances than declines. Broad decline requires the reverse. Mixed markets stay on hold.</p>')+
 part('07','Risk, execution & outcomes',actual.length+' measured direction / horizon pairs',
 grid(['Daily turnover ₹ cr',fmt(row?.turnoverCr??(finite(entry?.value)?entry.value/100:null))],['Reference close ₹',fmt(reference)],[entry?'Review level ₹':'14-session ATR ₹',fmt(!entry?i.atr14:entry?.setup==='Breakout'?entry.ceiling:entry?.setup==='Reclaimed support'?entry.floor:entry?.support)])+
 '<p>Illustrative review limits flag turnover below ₹10 crore, conflicting signals and high-risk calendar events within two days. These rules have not been forward validated.</p>'+
 (row?.capRank>=1&&row.capRank<=500?'<a href="#money-flow?book='+path(symbol)+'">Check live spread and depth ↗</a>':'<p>Live depth not verified for this listing.</p>')+
 (history.length?U.table(['Published cohort','Sessions','Completed','Pending','Wins','Net PF','Mean net','Worst adverse','Supported'],history.map(h=>[h.direction<0?'Bearish':'Bullish',h.days,h.n,h.pending,pct(h.winRate),fmt(h.profitFactor),pct(h.meanNetPct),pct(h.worstAdversePct),h.supported?'Yes':'No'])):'<p>No forward cohort history returned.</p>')+
 '<p>Forward results cover published score cohorts across stocks. They do not measure this company or the new review rules. Blank values are unavailable.</p><div data-stress></div>')+
 '<footer>Scan '+e(scan?.date||'—')+' · Audit '+e(d?.asOfDate||'—')+' · Current research only. Original scores unchanged. '+(entry&&!fallback?'<a href="'+watchlink+'">Deep Audit ↗</a>':'')+'</footer></section>';
 const button=host.querySelector('[data-targets]');
 if(button)button.onclick=async()=>{
  const root=host.querySelector('[data-guidance]');
  button.disabled=true;
  await targets(root,{valid,onChange:()=>host.querySelector('[data-refresh-review]')?.click()},symbol,(feed?.items||[]).filter(x=>x.url));
  if(valid()){button.disabled=false;button.textContent='Refresh target history'}
 };
 if(!fallback)calculators(host,m,reference);
}
function calculators(host,m,price){
 const impact=host.querySelector('[data-order-impact]'),stress=host.querySelector('[data-stress]');
 impact.innerHTML='<label>Disclosed order value · ₹ crore <input type="number" min="0" step="any" placeholder="Enter verified amount"></label><output></output>';
 impact.oninput=()=>{const v=impact.querySelector('input').valueAsNumber;impact.querySelector('output').textContent=v>0&&m.revenueTtmCr>0?pct(100*v/m.revenueTtmCr)+' of profile trailing revenue. Contract duration and margins affect recognition.':'Amount and trailing revenue required.'};

 stress.innerHTML='<div class="dr-inputs"><label>Shares<input type="number" min="1" step="1"></label><label>Invalidation price ₹<input type="number" min="0.01" step="any"></label><label>Scenario entry ₹<input type="number" min="0.01" step="any" value="'+(finite(price)&&price>0?price:'')+'"></label></div><output></output>';
 stress.oninput=()=>{const [n,v,price]=[...stress.querySelectorAll('input')].map(el=>el.valueAsNumber);stress.querySelector('output').textContent=price>0&&Number.isSafeInteger(n)&&n>0&&v>0&&v!==price?(v<price?'Long':'Short')+' · ₹'+fmt(n*Math.abs(price-v))+' price risk from the scenario entry, before costs, slippage or gaps.':'Enter shares and two distinct positive prices.'};
}

const names={scan:'Closing scan',dossier:'Deep Audit',profile:'Company profile',events:'Event calendar',feed:'Announcements',ownership:'NSE ownership',insider:'Insider disclosures',filings:'NSE results',guidance:'Saved guidance',cash:'NSE cash close'};
export async function researchReview(host,ctx,options){
 const {symbol,entry=null,date='',scan=null,dossier=null,scanFailed=false}=options;
 const token=String((+host.dataset.version||0)+1);
 host.dataset.version=token;
 const exchange=entry?.exchange||'NSE',key=exchange+':'+symbol;
 host.dataset.security=key;
 const current=()=>ctx.valid()&&host.isConnected&&host.dataset.version===token&&host.dataset.security===key;
 const eligibleNse=exchange==='NSE'&&(!entry||entry.series==='EQ');
 const packet={symbol,entry,date,exchange,scan,dossier,scanFailed,records:[],issues:{}};
 const q='?symbol='+path(symbol);
 const tasks=[];
 const add=(id,url,load=()=>D.api(url))=>tasks.push({id,url,load});
 if(eligibleNse){
  if(!scan)add('scan','conviction-scan');
  if(!dossier)add('dossier','audit:'+symbol,()=>convictionDossierOffload({symbol}));
  if(dossier?.companyProfile?.quarters?.length)packet.profile=dossier.companyProfile;
  else add('profile','company-profile'+q);
  add('events','money-flow?view=events&symbol='+path(symbol));
  add('feed','disclosures'+q);
  add('ownership','ownership-index'+q);
  add('insider','pit-equity');
  add('filings','original-financials'+q);
  add('guidance','guidance-records'+q);
 }
 host.innerHTML='<div class="card pad" role="status"></div>';
 async function run(mode){
  const retry=mode==='retry',forced=mode==='refresh';
  const jobs=tasks.filter(t=>!retry||packet.issues[names[t.id]]&&!(t.id==='feed'&&packet.dossier?.webAndFilings?.filings?.length));
  const status=host.querySelector('[role=status]')||document.createElement('p');
  if(!status.isConnected)host.prepend(status);
  status.setAttribute('role','status');
  status.textContent='Checking '+symbol+'…';
  host.querySelectorAll('[data-retry],[data-refresh-review]').forEach(b=>b.disabled=true);
  let done=0;
  async function worker(){
   while(jobs.length&&current()){
    const {id,url,load}=jobs.shift();
    if(forced||retry||id==='guidance')cache.delete(url);
    const shared=options.readShared&&['scan','profile','events','insider','filings'].includes(id);
    const x=shared?await options.readShared(url,forced||retry).catch(err=>({available:false,reason:err?.message||'Request failed'})):await request(url,load);
    if(!current())return;
    const wrong=x?.symbol&&x.symbol!==symbol;
    const issue=wrong?'Symbol mismatch':dataIssue(id,x);
    if(issue){
     cache.delete(url);
     packet.issues[names[id]]=issue;
    }else delete packet.issues[names[id]];
    packet[id]=wrong||x?.available===false?null:x;
    status.textContent=symbol+' · '+(++done)+' sources checked';
   }
  }
  await Promise.all([worker(),worker(),worker()]);
  if(!current())return;
  if(eligibleNse&&packet.scan){
   const issue=scanIssue(packet.scan);
   if(issue){packet.issues[names.scan]=issue;packet.scan=null;cache.delete('conviction-scan')}
  }
  const row=packet.scan?.rows?.find(x=>x.symbol===symbol);
  packet.date=date||packet.scan?.date||packet.dossier?.asOfDate||'';
  if(eligibleNse){
   if(packet.events?.asOf<packet.date)packet.issues[names.events]='Older than closing session';
   const recover=async()=>{
    if(!packet.issues[names.events])return;
    const url='money-flow?view=events';
    if(retry||forced)cache.delete(url);
    const all=options.readShared?await options.readShared(url,forced||retry).catch(()=>null):await request(url,()=>D.api(url));
    const x=calendarFor(all,symbol,packet.date);
    if(!x?.available)cache.delete(url);
    if(x)packet.events=x;
    if(x?.available)delete packet.issues[names.events];
   };
   if(packet.cashDate!==packet.date){packet.cash=null;packet.cashDate=packet.date;}
   const close=async()=>{
    if(!packet.date||entry||row?.close>0||packet.cash>0)return;
    packet.cash=(await readCloses([symbol],packet.date)).get(symbol);
    if(packet.cash>0)delete packet.issues[names.cash];
    else packet.issues[names.cash]='No matching session price';
   };
   const [, ,report]=await Promise.all([recover(),close(),loadReview()]);
   packet.forward=report;
   if(!current())return;
   packet.records=(packet.guidance?.records||[]).filter(x=>finite(x.lower)&&finite(x.upper)&&x.periodEnd).map(x=>({...x,outcome:outcome(x,packet.filings)}));
  }
  const profile=packet.profile?.quarters?.length?packet.profile:packet.dossier?.companyProfile||packet.profile;
  const v={...packet,profile,...trendData(profile,packet.filings),row};
  const open=[...host.querySelectorAll('.dr-section')].map(node=>node.open);
  const inputs=[...host.querySelectorAll('[data-stress] input,[data-order-impact] input')].map(el=>el.value!==el.defaultValue?el.value:null);
  const guidance=host.querySelector('[data-guidance]');
  draw(host,{valid:current},v);
  if(!eligibleNse)return;
  host.querySelectorAll('.dr-section').forEach((node,i)=>node.open=!!open[i]);
  host.querySelectorAll('[data-stress] input,[data-order-impact] input').forEach((el,i)=>{
   if(inputs[i]!=null){el.value=inputs[i];el.dispatchEvent(new Event('input',{bubbles:true}));}
  });
  if(guidance?.childElementCount&&retry)host.querySelector('[data-guidance]').replaceWith(guidance);
  const foot=host.querySelector('.dr-review>footer');
  const refresh=document.createElement('button');
  refresh.dataset.refreshReview='';refresh.textContent='Refresh sources';
  refresh.onclick=()=>void start('refresh');
  foot.append(refresh);
  const button=host.querySelector('[data-retry]');
  if(button)button.onclick=()=>void start('retry');
 }
 async function start(mode){
  try{await run(mode)}catch(err){
   if(current())host.innerHTML=U.card('Review unavailable',U.error(err));
  }
 }
 await start('initial');
}

export function marketFilter(row,scan,mode){
 const s=screen(row,scan?.macro);
 return mode==='aligned'?!!scan?.date&&scan.expectedDate===scan.date&&s.aligned:mode==='conflict'?s.conflict:mode==='event'?!!row.upcomingEvent:mode==='flow'?row.accumulationStreak>=2||row.distributionStreak>=2:true;
}
export function overview(scan){
 const rows=scan?.rows||[];
 return grid(['Market regime',regime(scan?.macro)],['Aligned · ₹10 cr+',fmt(rows.filter(r=>marketFilter(r,scan,'aligned')).length)],['Conflicting signals',fmt(rows.filter(r=>marketFilter(r,scan,'conflict')).length)],['Calendar flags',fmt(rows.filter(r=>r.upcomingEvent).length)]);
}
