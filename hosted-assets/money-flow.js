import {flowReading,ranks} from './flow-evidence.mjs'
import {flowMap} from '/market-visuals.js';
import {flowDate,validFlows} from './desk-quality.js';
import {saveStudy,readStudy} from './study-cache.js';
import {insiders} from '/insider-tape.js';
import {sectorSnapshot,sectorLeadership,participation} from '/flow-research.js';
import {snapshotLabel} from '/market-snapshot-label.js';
import {queueSymbols} from '/screener-queue.js';
import * as U from '/ui.js';
import * as D from '/data.js';

const e=U.esc;
const n=(value,unit='',digits=2)=>Number.isFinite(value)?U.num(value,digits)+unit:'—';
const signed=(value,unit='',digits=2)=>Number.isFinite(value)?(value>0?'+':'')+U.num(value,digits)+unit:'—';
const chart=symbol=>U.raw('<a href="#technicals?'+e(new URLSearchParams({symbol}))+'">'+e(symbol)+'</a> <a class="sym-sublink" title="Company research" href="#fundamentals?'+e(new URLSearchParams({symbol}))+'">Research</a>');

const REGIME_LABELS={
 CONVICTION_BREAKOUT:['Conviction Breakout','pill green'],
 STEALTH_ACCUMULATION:['Stealth Accumulation','pill'],
 SPECULATIVE_CHURN:['Speculative Churn','pill amber'],
 DISTRIBUTION_WARNING:['Distribution Pressure','pill red'],
 NEUTRAL:['Normal Activity','pill']
};
function regimeBadge(code){
 const [label,cls]=REGIME_LABELS[code]||REGIME_LABELS.NEUTRAL;
 return U.raw('<span class="'+cls+'">'+e(label)+'</span>');
}
function streakBadge(r){
 if(!r?.available)return '—';
 if((r.accumulationStreak||0)>=2)return U.raw('<span class="pill green">↑ '+r.accumulationStreak+'D Accum</span>');
 if((r.distributionStreak||0)>=2)return U.raw('<span class="pill red">↓ '+r.distributionStreak+'D Distrib</span>');
 if((r.accumulationStreak||0)===1)return U.raw('<span class="muted">1D Accum</span>');
 return '—';
}
const zFmt=z=>U.signedTone(z,'σ',2);
const STANCE_COPY={
 COORDINATED_INFLOW:['Coordinated Institutional Inflow','good'],
 DII_ABSORBING_FII_SELLING:['DII Fully Absorbing FII Selling','good'],
 FII_OUTFLOW_PARTIALLY_OFFSET:['FII Selling > DII Buying','warn'],
 FII_BUYING_DII_BOOKING:['FII Buying · DII Profit Booking','warn'],
 COORDINATED_OUTFLOW:['Coordinated Institutional Outflow','bad']
};

function activityReading(row){
 if(!row.available||!Number.isFinite(row.relativeTurnover))return 'Insufficient turnover history';
 if(row.flowRegime&&row.flowRegime!=='NEUTRAL')return (REGIME_LABELS[row.flowRegime]?.[0]||row.flowRegime);
 if(row.relativeTurnover<1.4)return 'Turnover near baseline';
 const move=row.change>0?'Price rose':row.change<0?'Price fell':'Price flat';
 const delivery=!Number.isFinite(row.deliveryDelta)?'delivery baseline incomplete':
  row.deliveryDelta>0?'delivery share rose':'delivery share fell';
 return move+' on elevated volume · '+delivery;
}

function renderFiiDii(host,data){
 if(!data?.available){
  host.innerHTML=U.card('FII & DII cash flow',
   U.note((data?.reason||'NSE institutional cash activity is temporarily unavailable.')+' No simulated figures are shown.',true));
  return;
 }
 const {fii,dii,combinedNet,stance,asOf,sourceUrl}=data;
 const [stanceLabel,stanceTone]=STANCE_COPY[stance]||['Institutional Snapshot',''];
 const cls=v=>Number.isFinite(v)?(v>0?'positive':v<0?'negative':''):'';
 const ratioBar=(buy,sell)=>{
  const b=Math.max(0,Number(buy)||0),s=Math.max(0,Number(sell)||0),tot=b+s;
  if(!tot)return '';
  const bp=(100*b/tot).toFixed(1);
  return '<div class="flow-bs-meter" aria-label="Buy vs Sell ratio"><i style="width:'+bp+'%"></i></div><div class="flow-bs-labels"><span>Buy ₹'+n(buy,' Cr',0)+'</span><span>Sell ₹'+n(sell,' Cr',0)+'</span></div>';
 };
 const flows=[['FII / FPI',fii?.netValue],['DII',dii?.netValue]].filter(([,v])=>Number.isFinite(v));
 const limit=Math.max(1,...flows.map(([,v])=>Math.abs(v)));
 const bars=flows.length?'<figure class="flow-plot"><figcaption>Net institutional cash balance · ₹ crore</figcaption>'+flows.map(([label,v])=>'<div><span>'+label+'</span><i><b class="'+(v<0?'outflow':'inflow')+'" style="width:'+50*Math.abs(v)/limit+'%"></b></i><strong class="'+cls(v)+'">'+signed(v,'',0)+'</strong></div>').join('')+'</figure>':'';
 host.innerHTML=U.card('FII & DII cash flow · '+e(asOf||'Latest NSE'),
  '<div class="oracle-kpi-grid pad flow-kpi-pair">'+
  '<div class="kpi"><small>FII / FPI Net Cash</small><strong class="'+cls(fii?.netValue)+'">'+signed(fii?.netValue,' ₹ Cr',2)+'</strong>'+ratioBar(fii?.buyValue,fii?.sellValue)+'</div>'+
  '<div class="kpi"><small>DII Net Cash</small><strong class="'+cls(dii?.netValue)+'">'+signed(dii?.netValue,' ₹ Cr',2)+'</strong>'+ratioBar(dii?.buyValue,dii?.sellValue)+'</div>'+
  '<div class="kpi"><small>Combined Institutional Net</small><strong class="'+cls(combinedNet)+'">'+signed(combinedNet,' ₹ Cr',2)+'</strong><span>Primary + Domestic Institutional Flow</span></div>'+
  '<div class="kpi"><small>Market Flow Stance</small><strong>'+e(data.republished?'Published cash activity':stanceLabel)+'</strong><span>'+(data.republished?'NSE provisional via '+U.link('Pivoq',sourceUrl).html:'NSE official feed · '+(sourceUrl?U.link('NSE Report',sourceUrl).html:''))+'</span></div>'+
  '</div>'+bars,
  stanceTone==='good'?'Net inflow':stanceTone==='bad'?'Net outflow':'Mixed tape');
}

function renderSmartMoneyOverview(host,report){
 if(!report?.rows?.length)return;
 const mobile=typeof matchMedia==='function'&&matchMedia('(max-width: 767px)').matches;
 const limit=mobile?6:10;
 const s=report.summary||{};
 const qualified=report.rows.filter(r=>r.available&&Number.isFinite(r.relativeTurnover)&&Number.isFinite(r.turnover)&&r.turnover>=200);
 const stealth=qualified.filter(r=>r.flowRegime==='STEALTH_ACCUMULATION'||r.flowRegime==='CONVICTION_BREAKOUT'||(r.accumulationStreak||0)>=2)
  .sort((a,b)=>(b.stealthScore??0)-(a.stealthScore??0)).slice(0,limit);
 const traps=qualified.filter(r=>r.flowRegime==='SPECULATIVE_CHURN'||r.flowRegime==='DISTRIBUTION_WARNING'||(r.distributionStreak||0)>=2)
  .sort((a,b)=>(b.relativeTurnover??0)-(a.relativeTurnover??0)).slice(0,limit);
 const win=report.baselineWindow||report.reports||7;
 const rowHtml=r=>[chart(r.symbol),regimeBadge(r.flowRegime),streakBadge(r),U.pctTone(r.change),n(r.turnover/100,' Cr'),n(r.relativeTurnover,'×'),n(r.deliveryPct,'%'),zFmt(r.deliveryZScore)];
 host.innerHTML=U.card('Delivery and turnover · '+e(report.date),
  '<div class="oracle-kpi-grid pad flow-4kpi">'+
  '<div class="kpi"><small>Conviction &amp; Stealth</small><strong class="positive">'+U.num((s.convBreakouts||0)+(s.stealthAccumulation||0),0)+'</strong><span>'+U.num(s.convBreakouts||0,0)+' Breakouts · '+U.num(s.stealthAccumulation||0,0)+' Stealth</span></div>'+
  '<div class="kpi"><small>Multi-Day Accum Streaks</small><strong class="positive">'+U.num(s.multiDayStreaks||0,0)+'</strong><span>≥2D @ ≥1.15× delivery absorption</span></div>'+
  '<div class="kpi"><small>Speculative Churn Traps</small><strong class="negative">'+U.num(s.speculativeChurn||0,0)+'</strong><span>Weak delivery (&lt;25% or −6pp)</span></div>'+
  '<div class="kpi"><small>Distribution Warnings</small><strong class="negative">'+U.num(s.distributionWarnings||0,0)+'</strong><span>'+U.num(s.distributionStreaks||0,0)+' stocks in ≥2D selling</span></div>'+
  '</div>'+
  '<div class="flow-tables-split pad">'+
  '<section class="flow-subpanel"><h3>Top Delivery Accumulation &amp; Breakouts (≥ ₹2 Cr)</h3>'+
   (stealth.length?U.table(['Stock','Regime','Streak','Move','Value','RelVol','Del%','Del Z'],stealth.map(rowHtml)):U.empty('No stealth accumulation / conviction breakouts qualified in the latest EOD session.'))+'</section>'+
  '<section class="flow-subpanel"><h3>High-Turnover Speculative Churn &amp; Distribution</h3>'+
   (traps.length?U.table(['Stock','Regime','Streak','Move','Value','RelVol','Del%','Del Z'],traps.map(rowHtml)):U.empty('No elevated churn traps detected above ₹2 Cr turnover.'))+'</section>'+
  '</div>'+
  '<p class="flow-footnote">Computed across '+U.num(report.rows.length,0)+' NSE EQ stocks using '+U.num(report.reports,0)+'/'+U.num(win,0)+' recent EOD delivery reports.</p>');
}

function activityStudy(host,ctx){
 host.innerHTML=U.card('Stock delivery & flow comparison',
  '<form class="pad actions"><label>NSE symbols <input name="symbols" required maxlength="240" value="RELIANCE,TCS,INFY,HDFCBANK"></label><button class="primary">Compare activity</button></form><div class="pad" role="status"></div>'+
  '<details class="pad"><summary>How delivery &amp; turnover conviction are measured</summary><p>Relative turnover compares latest traded value against its recent trailing sessions (up to '+U.num(20,0)+' sessions locally / '+U.num(7,0)+' at Edge). Delivery delta measures today’s delivery % minus its own trailing baseline mean. Turnover-weighted move weights daily returns by rupee value traded. Classifies Stealth Accumulation, Conviction Breakout, Speculative Churn, and Distribution Pressure objectively from NSE exchange EOD data.</p></details>');
 const form=host.querySelector('form'),out=host.querySelector('[role=status]');
 form.onsubmit=async event=>{
  event.preventDefault();
  const symbols=[...new Set(form.elements.symbols.value.toUpperCase().split(/[\s,]+/).filter(Boolean))];
  if(!symbols.length||symbols.length>12){out.textContent='Enter 1 to 12 NSE symbols.';return;}
  const submit=form.querySelector('button');
  submit.disabled=true;
  out.innerHTML=U.loading('Loading closing delivery reports…');
  try{
   const data=await D.api('money-flow?'+new URLSearchParams({symbols:symbols.join(',')}));
   if(!ctx.valid())return;
   const win=data.baselineWindow||data.reports||7;
   out.innerHTML=U.note('End of day · '+data.date+' · '+data.reports+' of '+win+' baseline reports',data.date!==data.expected)+
    U.table(['Stock','Regime','Streak','Close move','Delivered ₹ Cr','Rel turnover','Delivery %','Del Z','Del Δ','Bias%'],[...data.rows].sort((a,b)=>(b.stealthScore??-Infinity)-(a.stealthScore??-Infinity)).map(row=>[
     chart(row.symbol),row.available?regimeBadge(row.flowRegime):activityReading(row),streakBadge(row),U.pctTone(row.change),n(row.deliveredValueLakh/100),row.available?n(row.relativeTurnover,'×')+' ('+row.turnoverSessions+'/'+win+')':'—',
     n(row.deliveryPct,'%'),zFmt(row.deliveryZScore),row.available?U.signedTone(row.deliveryDelta,' pp'):'—',U.signedTone(row.netDeliveryBiasPct,'%',0)
    ]));
  }catch(error){if(ctx.valid())out.innerHTML=U.error(error);}
  finally{submit.disabled=false;}
 };
}

 function sectorMatch(nsdlSector, perfRows){
 const s=String(nsdlSector||'').toLowerCase();
 const map=[
  [/financial|bank/i,/financial services|bank/i],
  [/information technology/i,/\bit\b/i],
  [/automobile/i,/auto/i],
  [/oil.*gas/i,/oil.*gas|energy/i],
  [/healthcare/i,/healthcare|pharma/i],
  [/fast moving|fmcg/i,/fmcg/i],
  [/capital goods/i,/capital goods/i],
  [/metals/i,/metal/i],
  [/realty/i,/realty/i],
  [/consumer durables/i,/consumer durables/i],
  [/consumer services/i,/consumer services/i],
  [/telecommunication/i,/telecom|media/i],
  [/chemicals/i,/chemical/i],
  [/construction materials/i,/cement/i],
  [/construction/i,/infrastructure|construction/i],
  [/power/i,/energy|utilities|oil/i]
 ];
 for(const [rx,nseRx] of map){
  if(rx.test(s)){
   const hit=(perfRows||[]).find(r=>nseRx.test(r.name));
   if(hit)return hit;
  }
 }
 return null;
}

const lastFpi=new WeakMap();
function retainedNotice(host,message){
 let info=host.querySelector('[data-refresh-warning]');
 if(!info){info=document.createElement('p');info.dataset.refreshWarning='';info.className='small';info.role='status';host.prepend(info)}
 info.textContent=message;
}
async function renderFpiSectorFlows(host,ctx){
 if(!host)return;
 if(!lastFpi.get(host))host.innerHTML=U.loading('Fetching NSDL Fortnightly Sector-wise FPI Buying/Selling & NSE Sector Absorption…');
 try{
  const [fpiRes,secRes]=await Promise.allSettled([
   D.api('fpi-sector-flows'),
   D.api('sector-performance')
  ]);
  if(!ctx.valid())return;
  const d=fpiRes.status==='fulfilled'?fpiRes.value:null;
  const perfRows=secRes.status==='fulfilled'?(secRes.value?.rows||[]):[];
  if(!d?.available||!d.sectors?.length){
   if(lastFpi.get(host)){retainedNotice(host,'NSDL refresh unavailable. Showing the previous report.');return}
   host.innerHTML=U.card('FPI flows by sector · NSDL',
    U.note((d?.reason||'NSDL Fortnightly Sector report temporarily unavailable.')+' Official DII sector-wise daily breakups are not published publicly by exchanges.',true));
   return;
  }
  if(lastFpi.get(host)&&lastFpi.get(host)===JSON.stringify([d,perfRows])){
   host.querySelector('[data-refresh-warning]')?.remove();return;
  }
  const [topBuy,topSell]=ranks(d.sectors)
  const maxAbs=Math.max(1,...d.sectors.map(s=>Math.abs(s.netLatestHalfCr||0)));
  const renderList=(items,isBuy)=>items.length?'<ul class="fpi-sec-bars">'+items.slice(0,6).map(x=>
   '<li><span>'+e(x.sector)+'</span><i><b class="'+(isBuy?'inflow':'outflow')+'" style="width:'+Math.min(100,100*Math.abs(x.netLatestHalfCr||0)/maxAbs)+'%"></b></i>'+
   '<strong class="'+(isBuy?'positive':'negative')+'">'+signed(x.netLatestHalfCr,' Cr',0)+'</strong></li>'
  ).join('')+'</ul>':U.empty(isBuy?'No net FPI buying sectors in latest fortnight.':'No net FPI selling sectors in latest fortnight.');

  const leaderBuy=topBuy[0],leaderSell=topSell[0];
  host.innerHTML=U.card('Sector-Wise Institutional Flows · FPI Buying & Selling ('+e(d.period2Label||'Latest Fortnight')+')',
   '<div class="oracle-kpi-grid pad flow-4kpi">'+
   '<div class="kpi"><small>Fortnight FPI Net (All Sectors)</small><strong class="'+(U.tone(d.totals?.netLatestHalfCr))+'">'+signed(d.totals?.netLatestHalfCr,' ₹ Cr',0)+'</strong><span>Prior: '+signed(d.totals?.netPrevHalfCr,' Cr',0)+'</span></div>'+
   '<div class="kpi"><small>Top FPI Buying Sector</small><strong class="positive">'+(leaderBuy?e(leaderBuy.sector):'—')+'</strong><span>'+(leaderBuy?signed(leaderBuy.netLatestHalfCr,' ₹ Cr',0)+' (Mo: '+signed(leaderBuy.netMonthCr,' Cr',0)+')':'—')+'</span></div>'+
   '<div class="kpi"><small>Top FPI Selling Sector</small><strong class="negative">'+(leaderSell?e(leaderSell.sector):'—')+'</strong><span>'+(leaderSell?signed(leaderSell.netLatestHalfCr,' ₹ Cr',0)+' (Mo: '+signed(leaderSell.netMonthCr,' Cr',0)+')':'—')+'</span></div>'+
   '<div class="kpi"><small>Total FPI Equity AUC</small><strong>₹'+n(d.totals?.aucLatestCr,' Cr',0)+'</strong><span>As on '+e(d.aucDateLabel||d.reportDateIso)+'</span></div>'+
   '</div>'+
   '<div class="flow-tables-split pad">'+
   '<section class="flow-subpanel"><h3 class="positive">Top FPI Buying Sectors ('+e(d.period2Label)+')</h3>'+renderList(topBuy,true)+'</section>'+
   '<section class="flow-subpanel"><h3 class="negative">Top FPI Selling Sectors ('+e(d.period2Label)+')</h3>'+renderList(topSell,false)+'</section>'+
   '</div>'+
   '<div class="pad">'+U.table(
    ['NSDL Sector',e(d.period2Label||'Latest')+' ₹ Cr',e(d.period1Label||'Prior')+' ₹ Cr','Monthly Net ₹ Cr','FPI AUC ₹ Cr','NSE 1W / 1M Return','Flow Reading'],
    d.sectors.map(s=>{
     const m=sectorMatch(s.sector,perfRows);
     const r1w=m?.returns?.['1W'],r1m=m?.returns?.['1M'];
     const fpiPos=(s.netLatestHalfCr||0)>250,fpiNeg=(s.netLatestHalfCr||0)<-250;
     const reading=flowReading(s.netLatestHalfCr,r1m);
     const rTone=fpiPos?'pill green':fpiNeg&&r1m>0?'pill amber':fpiNeg?'pill red':'pill';
     const pctCell=v=>{const t=U.pctTone(v,1);return typeof t==='object'&&'html'in t?t.html:'<span class="muted">'+e(t)+'</span>';};
     const hasReturns=m&&(Number.isFinite(r1w)||Number.isFinite(r1m));
     return [
      s.sector,
      U.signedTone(s.netLatestHalfCr,' Cr',0),
      U.signedTone(s.netPrevHalfCr,' Cr',0),
      U.signedTone(s.netMonthCr,' Cr',0),
      '₹'+n(s.aucLatestCr,'',0),
      hasReturns?U.raw(pctCell(r1w)+' / '+pctCell(r1m)):'—',
      U.raw('<span class="'+rTone+'">'+e(reading)+'</span>')
     ];
    })
   )+'</div>'+
   '<p class="flow-footnote">FPI sector net flows sourced verbatim from '+U.link('NSDL Fortnightly Sector Report',d.sourceUrl).html+' ('+e(d.period2Label)+'). Ribbon widths show the largest absolute sector nets. Monthly index returns are separate observations over a different window. They do not identify the counterparty. ₹250 Cr is a display threshold, not a signal.</p>',
   'Official NSDL FPI + NSE Sectors');
  flowMap(host,d);
  lastFpi.set(host,JSON.stringify([d,perfRows]));
 }catch(err){if(ctx.valid()){
   if(lastFpi.get(host))retainedNotice(host,'Sector refresh failed. Showing the previous report.');
   else host.innerHTML=U.card('Sector-Wise Institutional Flows',U.error(err));
 }}
}

function activityScanner(host,ctx,getSharedScan){
 host.innerHTML=U.card('NSE Delivery & Activity Scanner',
  '<form class="pad actions scan-filter-form">'+
  '<label>Search symbol<input type="text" name="query" placeholder="e.g. TCS" maxlength="20"></label>'+
  '<label>Relative turnover ≥<input type="number" name="relative" value="1.2" min="0" step="0.1" required></label>'+
  '<label>Turnover ≥ ₹ cr<input type="number" name="turnover" value="5" min="0" step="any" required></label>'+
  '<label>Delivery ≥ %<input type="number" name="minDeliv" value="0" min="0" max="100" step="5" required></label>'+
  '<label>Flow Regime<select name="regime"><option value="all">All Regimes</option><option value="STREAK_2D">Multi-Day Accum Streak (≥2D)</option><option value="CONVICTION_BREAKOUT">Conviction Breakouts</option><option value="STEALTH_ACCUMULATION">Stealth Accumulation</option><option value="SPECULATIVE_CHURN">Speculative Churn Traps</option><option value="DISTRIBUTION_WARNING">Distribution Warnings</option></select></label>'+
  '<label>Price move<select name="direction"><option value="all">Any</option><option value="up">Rising</option><option value="down">Falling</option></select></label>'+
  '<label>Delivery change<select name="delivery"><option value="all">Any</option><option value="up">Rising</option><option value="down">Falling</option></select></label>'+
  '<label>Rank by<select name="rank"><option value="stealthScore">Stealth Conviction Score</option><option value="accumulationStreak">Accumulation Streak</option><option value="deliveryZScore">Delivery Z-Score</option><option value="netDeliveryBiasPct">Signed Delivery Bias %</option><option value="relativeTurnover">Relative turnover</option><option value="deliveryDelta">Delivery delta (+pp)</option><option value="deliveryPct">Delivery %</option><option value="turnover">Traded value</option><option value="deliveredValueLakh">Delivered value</option><option value="move">Price move size</option></select></label>'+
  '<button type="submit" class="primary">Apply</button><button type="button" data-refresh-scan>Refresh reports</button></form>'+
  '<div class="pad" data-scan-status role="status"></div><div data-scan-table></div>'+
  '<div class="pad actions" data-scan-actions hidden><button type="button" data-queue-scan>Open top 20 in chart queue</button>'+
  '<button type="button" data-export-scan>Download filtered results</button>'+
  '<button type="button" data-scan-prev>Previous</button><button type="button" data-scan-next>Next</button><span data-scan-page></span></div>');
 const form=host.querySelector('form'),status=host.querySelector('[data-scan-status]'),table=host.querySelector('[data-scan-table]');
 const actions=host.querySelector('[data-scan-actions]'),refresh=host.querySelector('[data-refresh-scan]');
 const previous=host.querySelector('[data-scan-prev]'),next=host.querySelector('[data-scan-next]');
 const pageSize=25;
 let report,filtered=[],filters,page=0,busy=false;
 function render(){
  const start=page*pageSize,stop=Math.min(start+pageSize,filtered.length),win=report?.baselineWindow||report?.reports||7;
  table.innerHTML=filtered.length?U.table(['Stock','Regime','Streak','Close move','Value ₹ cr','Rel turn','Delivery %','Del Z','Del Δ','Bias%','Score'],filtered.slice(start,stop).map(row=>[
   chart(row.symbol),regimeBadge(row.flowRegime),streakBadge(row),U.pctTone(row.change),n(row.turnover/100),n(row.relativeTurnover,'×'),n(row.deliveryPct,'%'),zFmt(row.deliveryZScore),U.signedTone(row.deliveryDelta,' pp'),U.signedTone(row.netDeliveryBiasPct,'%',0),U.num(row.stealthScore||0,0)
  ])):U.empty('No stocks match the current filter combination. Try lowering Relative turnover to 1.0 or Min Delivery to 0%.');
  actions.hidden=!filtered.length;
  previous.disabled=page===0;next.disabled=stop>=filtered.length;
  host.querySelector('[data-scan-page]').textContent=filtered.length?(start+1)+'–'+stop+' of '+filtered.length+' matched':'';
 }
 function apply(){
  if(!report)return;
  filters=Object.fromEntries(new FormData(form));
  const symQ=String(filters.query||'').trim().toUpperCase();
  const direction=(value,choice)=>choice==='all'||Number.isFinite(value)&&(choice==='up'?value>0:value<0);
  const ranking=row=>filters.rank==='move'?Math.abs(row.change):row[filters.rank];
  const minDeliv=Number(filters.minDeliv)||0;
  filtered=report.rows.filter(row=>
   (!symQ||row.symbol.includes(symQ))&&
   Number.isFinite(row.relativeTurnover)&&row.relativeTurnover>=Number(filters.relative)&&
   Number.isFinite(row.turnover)&&row.turnover>=100*Number(filters.turnover)&&
   (minDeliv<=0||(Number.isFinite(row.deliveryPct)&&row.deliveryPct>=minDeliv))&&
   (filters.regime==='all'||(filters.regime==='STREAK_2D'?(row.accumulationStreak||0)>=2:row.flowRegime===filters.regime))&&
   direction(row.change,filters.direction)&&direction(row.deliveryDelta,filters.delivery)
  ).sort((a,b)=>(ranking(b)??-Infinity)-(ranking(a)??-Infinity)||a.symbol.localeCompare(b.symbol));
  page=0;
  const covered=report.rows.filter(row=>Number.isFinite(row.relativeTurnover)).length,win=report.baselineWindow||report.reports||7;
  status.innerHTML=U.note('NSE close '+report.date+' · '+report.reports+'/'+win+' baseline reports · '+covered+' stocks qualify · Showing '+filtered.length+' matches'+
   (report.date!==report.expected?' · Awaiting '+report.expected+' report':''),report.date!==report.expected);
  render();
 }
 async function load(force=false){
  if(busy)return;
  busy=true;refresh.disabled=true;
  status.innerHTML=U.loading('Loading NSE EOD delivery reports…');
  try{
   const nextReport=await getSharedScan(force);
   if(!ctx.valid())return;
   if(!nextReport?.date||!nextReport.rows?.length||report&&nextReport.date<report.date)throw Error('No complete matching delivery session.');
   report=nextReport;
   apply();
  }catch(error){
   if(ctx.valid())status.innerHTML=report?U.note('Refresh failed. Showing loaded '+report.date+' report.',true):U.error(error);
  }finally{busy=false;refresh.disabled=false;}
 }
 form.onsubmit=event=>{event.preventDefault();apply();};
 for(const el of form.querySelectorAll('select'))el.onchange=apply;
 let deb;
 for(const el of form.querySelectorAll('input'))el.oninput=()=>{clearTimeout(deb);deb=setTimeout(apply,160);};
 refresh.onclick=()=>load(true);
 previous.onclick=()=>{page--;render();};
 next.onclick=()=>{page++;render();};
 host.querySelector('[data-queue-scan]').onclick=()=>{
  try{const first=queueSymbols(filtered.slice(0,20).map(row=>row.symbol));if(first)D.go('technicals',first);}
  catch{U.toast('The chart queue could not be saved in this browser.');}
 };
 host.querySelector('[data-export-scan]').onclick=()=>U.download('equora-activity-'+report.date+'.json',
  {date:report.date,expected:report.expected,baselineReports:report.reports,turnoverUnit:'INR lakh',filters,rows:filtered});
 load(false);
}

async function dealsAndCatalystsPanel(host,ctx){
 host.innerHTML=U.loading('Fetching NSE official Bulk/Block deals & corporate event calendar…');
 try{
  const [dealsData,eventsData]=await Promise.all([
   D.api('money-flow?view=deals').catch(err=>({available:false,reason:err.message})),
   D.api('money-flow?view=events').catch(err=>({available:false,reason:err.message})),
  ]);
  if(!ctx.valid())return;
  const bySym=dealsData?.bySymbol||[],deals=dealsData?.deals||[],upcoming=eventsData?.upcoming||[];
  const sideBadge=s=>U.raw('<span class="pill '+(s==='BUY'?'green':'red')+'">'+e(s)+'</span>');
  const hazardBadge=h=>U.raw('<span class="pill '+(h==='HIGH'?'red':h==='ELEVATED'?'amber':'')+'">'+e(h)+'</span>');
  const dealsCard=U.card('Official NSE Block & Bulk Deals'+(dealsData?.date?' · '+e(dealsData.date):''),
    (dealsData?.available
     ?'<div class="oracle-kpi-grid pad">'+
       '<div class="kpi"><small>Block Deals</small><strong>'+U.num(dealsData.blockCount||0,0)+'</strong><span>Institutional block window trades</span></div>'+
       '<div class="kpi"><small>Bulk Deals</small><strong>'+U.num(dealsData.bulkCount||0,0)+'</strong><span>&gt;0.5% listed equity prints</span></div>'+
       '<div class="kpi"><small>Active Deal Stocks</small><strong>'+U.num(bySym.length,0)+'</strong><span>Aggregated net institutional imbalance</span></div>'+
       '<div class="kpi"><small>Upcoming Catalysts</small><strong>'+U.num(upcoming.length,0)+'</strong><span>NSE corporate board meetings (45d)</span></div>'+
      '</div>'+
      (bySym.length?'<div class="pad">'+U.table(['Stock','Net Flow ₹ Cr','Buy ₹ Cr','Sell ₹ Cr','Buy VWAP','Deals & Types','Key Institutional Prints'],bySym.slice(0,25).map(s=>[
       chart(s.symbol),
       U.raw('<b class="'+(s.netValueCr>=0?'positive':'negative')+'">'+signed(s.netValueCr,' Cr',2)+'</b>'),
       n(s.buyValueCr,' Cr',2),
       n(s.sellValueCr,' Cr',2),
       n(s.vwapBuy||s.vwapSell,''),
       s.dealCount+' ('+s.dealTypes.join('+')+')',
       s.topClients?.length?U.raw('<details class="flow-client-prints"><summary>View prints</summary><div>'+e(s.topClients.join(' · '))+'</div></details>'):'—'
      ]))+'</div>':U.empty('No NSE Bulk or Block deals reported for the latest session.'))+
      (deals.length?'<details class="pad"><summary>Individual Executed Deals ('+deals.length+' shown)</summary>'+U.table(['Type','Stock','Client','Side','Qty','Price ₹','Value ₹ Cr'],deals.slice(0,50).map(d=>[d.dealType,chart(d.symbol),d.client,sideBadge(d.side),U.num(d.qty,0),n(d.price,''),n(d.valueCr,' Cr',2)]))+'</details>':'')
     :U.note((dealsData?.reason||'NSE Bulk/Block deal feed temporarily unavailable.')+' No simulated deals are shown.',true)));
  const eventsCard=U.card('Upcoming NSE Corporate Events & Hazard Calendar',
    eventsData?.available
     ?(upcoming.length
       ?U.table(['Date','In','Risk','Stock','Company','Purpose'],upcoming.slice(0,50).map(ev=>[ev.displayDate||ev.date,ev.daysUntil<=0?'Today':ev.daysUntil+'d',hazardBadge(ev.hazardLevel),chart(ev.symbol),ev.company,ev.purpose||'Board meeting']))
       :U.empty('No upcoming NSE corporate events reported in the current 45-day window.'))
     :U.note((eventsData?.reason||'NSE Event Calendar temporarily unavailable.'),true));
  host.innerHTML=flowSections('Deals sections',[
   ['trades','Block & bulk deals',dealsCard],['events','Corporate events',eventsCard]
  ]);
  bindFlowSections(host);
  openFlowSection(host,new URLSearchParams(location.hash.split('?')[1]).get('section'));
 }catch(err){if(ctx.valid())host.innerHTML=U.error(err);}
}

function renderIntraday(host,data){
 const groups=[['Advancing leaders',data.gainers],['Declining leaders',data.decliners]];
 host.innerHTML=U.card('Intraday turnover leaders',
  '<div class="flow-movers">'+groups.map(([label,group])=>{
   const turnoverValue=(raw)=>{
    const [n,unit]=String(raw||'').replace(/,/g,'').split(' ');
    return Number(n)*({K:1,L:100,C:10000,CR:10000}[unit?.toUpperCase()]||0);
   };
   const rows=[...(group?.rows||[])].sort((a,b)=>turnoverValue(b.turnover)-turnoverValue(a.turnover)).slice(0,6);
   const max=Math.max(1,...rows.map(row=>Math.abs(Number(row.change)||0)));
   const content=rows.length?'<small class="flow-snap-time">'+e(snapshotLabel(group.at))+'</small><ul>'+rows.map(row=>'<li><a href="#technicals?'+new URLSearchParams({symbol:row.symbol})+'">'+e(row.symbol)+'</a><span aria-hidden="true"><i class="'+(row.change<0?'fall':'rise')+'" style="width:'+100*Math.abs(Number(row.change)||0)/max+'%"></i></span><b class="'+U.tone(row.change)+'">'+U.pct(row.change)+'</b><small>'+U.money(row.price)+' · '+e(row.turnover?'₹'+row.turnover:'—')+'</small></li>').join('')+'</ul>':
    U.empty('No reported stocks in this snapshot.');
   return '<section><h3>'+U.esc(label)+'</h3>'+content+'</section>';
  }).join('')+'</div>',
  'Ranked by reported ₹ turnover');
}

function flowSections(label, sections){
 return '<nav class="mf-subtabs" aria-label="'+e(label)+'">'+sections.map(([id,title],i)=>
  '<button type="button" data-flow-section="'+id+'" aria-pressed="'+(i===0)+'">'+e(title)+'</button>'
 ).join('')+'</nav>'+sections.map(([id,,content],i)=>
  '<div class="mf-subpanel" data-flow-section-panel="'+id+'"'+(i?' hidden':'')+'>'+content+'</div>'
 ).join('');
}

function openFlowSection(root,section){
 if(section)[...root.querySelectorAll('[data-flow-section]')].find(button=>button.dataset.flowSection===section)?.click();
}

function bindFlowSections(root){
 for(const tabs of root.querySelectorAll('.mf-subtabs')){
  const buttons=[...tabs.children];
  const panels=[...tabs.parentElement.children].filter(el=>el.hasAttribute('data-flow-section-panel'));
  for(const button of buttons)button.onclick=()=>{
   for(const other of buttons)other.setAttribute('aria-pressed',String(other===button));
   for(const panel of panels)panel.hidden=panel.dataset.flowSectionPanel!==button.dataset.flowSection;
  };
 }
}

export async function moneyFlow(ctx){
 const requestedSection=new URLSearchParams(location.hash.split('?')[1]).get('section');
 const views=[
  ['overview','Overview','Institutional cash flows and intraday turnover'],
  ['sector','Sectors','Sector leadership and foreign investment'],
  ['scanner','Delivery','Delivery volume and participation'],
  ['compare','Compare','Stock activity side by side'],
  ['deals','Deals','Bulk trades and company events'],
  ['insiders','Insiders','Reported insider transactions'],
  ['orders','Order book','Bid and ask imbalance']
 ];
 ctx.root.innerHTML='<div class="mf-desk"><header class="mf-head"><h1>Money flow</h1><a href="#exchange-of-hands">Ownership ↗</a><button type="button" data-flow-refresh>Refresh</button></header>'+
  '<nav class="mf-switch" aria-label="Money flow reports">'+views.map(([key,label,desc])=>'<button type="button" data-flow-view="'+key+'" title="'+desc+'" aria-pressed="false">'+label+'</button>').join('')+'</nav>'+
  '<div class="mf-caption"></div><div class="mf-content">'+
  '<section data-flow-panel="overview">'+flowSections('Overview sections',[
   ['cash','Cash flows','<div data-fii-dii></div><div data-fpi-overview></div>'],
   ['live','Intraday','<div data-flow-intraday></div>'],
   ['delivery','Delivery','<div data-smart-money-scan></div>']
  ])+'</section>'+
  '<section data-flow-panel="compare" hidden><div data-stock-activity></div></section>'+
  '<section data-flow-panel="sector" hidden>'+flowSections('Sector sections',[
   ['leadership','Leadership','<div data-sector-leadership></div>'],
   ['intraday','Intraday','<div data-live-sectors></div>'],
   ['fpi','Foreign flows','<div data-fpi-sectors></div>'],
   ['stocks','Participation','<div data-stock-participation></div>']
  ])+'</section>'+
  '<section data-flow-panel="scanner" hidden></section>'+
  '<section data-flow-panel="deals" hidden></section>'+
  '<section data-flow-panel="insiders" hidden></section>'+
  '<section data-flow-panel="orders" hidden><div data-order-pressure></div></section></div></div>';
 bindFlowSections(ctx.root);

 // The API client already retries transient failures. Share only a current scan.
 let scanPromise=null,scanAt=0,scanning=false;
 const getSharedScan=(force=false)=>{
  if(!scanPromise||(!scanning&&(force||Date.now()-scanAt>=120000))){
   scanning=true;
   scanPromise=D.api('money-flow?view=scan').then(data=>{
    scanAt=Date.now();
    return data;
   }).catch(err=>{scanPromise=null;throw err}).finally(()=>{scanning=false});
  }
  return scanPromise;
 };

 const fiiHost=ctx.root.querySelector('[data-fii-dii]');
 const scanHost=ctx.root.querySelector('[data-smart-money-scan]');
 const intradayHost=ctx.root.querySelector('[data-flow-intraday]');
 const refreshButton=ctx.root.querySelector('[data-flow-refresh]');
 let tapeBusy=false,reportsBusy=false,lastTape=null,lastFii=null,lastScan=null;
 fiiHost.innerHTML=U.loading('Loading published FII / DII flows…');
 scanHost.innerHTML=U.loading('Loading closing delivery reports…');
 intradayHost.innerHTML=U.loading('Loading the intraday NSE tape…');

 const priorCash=readStudy('institutional');
 if(validFlows(priorCash)&&Date.now()-flowDate(priorCash.asOf)<7*86400000){
  lastFii=priorCash;renderFiiDii(fiiHost,priorCash);
  retainedNotice(fiiHost,'Saved figures. Checking for the latest report…');
 }
 async function refreshTape(){
  if(activeView!=="overview"||tapeBusy||!ctx.valid()||document.hidden)return;
  tapeBusy=true;
  try{
   const data=await D.api('money-flow?view=intraday');
   if(!ctx.valid())return;
   const latest=(old,next)=>next?.rows?.length&&Number.isFinite(next.at)&&next.at<=Date.now()+60000&&(!old||next.at>=old.at)?next:old;
   lastTape={gainers:latest(lastTape?.gainers,data.gainers),decliners:latest(lastTape?.decliners,data.decliners)};
   if(!lastTape.gainers&&!lastTape.decliners){lastTape=null;throw Error('NSE intraday snapshots unavailable.')}
   renderIntraday(intradayHost,lastTape);
   if(!data.gainers?.rows?.length||!data.decliners?.rows?.length||lastTape.gainers!==data.gainers||lastTape.decliners!==data.decliners)
    retainedNotice(intradayHost,'Partial refresh. Check each exchange timestamp.');
  }catch(err){
   if(!ctx.valid())return;
   if(lastTape){
    renderIntraday(intradayHost,lastTape);
    intradayHost.insertAdjacentHTML('afterbegin',U.note('Latest NSE refresh failed. Showing the last loaded tape.',true));
   }else intradayHost.innerHTML=U.card('Intraday traded-value leaders',U.error(err));
  }finally{tapeBusy=false;}
 }
 async function refreshInstitutional(){
  let report=await D.api('money-flow?view=fii-dii').catch(()=>null);
  if(!ctx.valid())return;
  if(!validFlows(report))report=await D.api('published-cash-flow').catch(()=>null);
  if(!ctx.valid())return;
  if(validFlows(report)&&(!lastFii||flowDate(report.asOf)>=flowDate(lastFii.asOf))){
    lastFii=report;renderFiiDii(fiiHost,report);
    saveStudy('institutional',report);
  }
  else if(lastFii)retainedNotice(fiiHost,'Refresh unavailable. Last published institutional flows retained.');
  else if(!lastFii)renderFiiDii(fiiHost,{available:false});
 }
 async function refreshReports(){
  if(activeView!=="overview"||reportsBusy||!ctx.valid()||document.hidden)return;
  reportsBusy=true;
  try{
   const [,fpiRes,scan]=await Promise.allSettled([refreshInstitutional(),renderFpiSectorFlows(ctx.root.querySelector('[data-fpi-overview]'),ctx),getSharedScan(true)]);
   if(!ctx.valid())return;
   if(scan.status==='fulfilled'&&scan.value?.date&&scan.value.rows?.length&&(!lastScan||scan.value.date>=lastScan.date)){
    if(lastScan?.date!==scan.value.date){lastScan=scan.value;renderSmartMoneyOverview(scanHost,scan.value);}
    scanHost.querySelector('[data-refresh-warning]')?.remove();
   }else if(lastScan)retainedNotice(scanHost,'Delivery refresh unavailable. Showing '+lastScan.date+'.');
   else scanHost.innerHTML=U.card('Delivery and turnover',U.error(scan.reason||Error('No complete NSE report returned.')));
  }finally{reportsBusy=false;}
 }
 let sectorRefresh=()=>{},participationRefresh=()=>{};
 const visible=()=>{if(!document.hidden){void refreshTape();void refreshReports();}};
 const tapeTimer=setInterval(refreshTape,30000),reportTimer=setInterval(refreshReports,120000);
 document.addEventListener('visibilitychange',visible);
 ctx.cleanup(()=>{clearInterval(tapeTimer);clearInterval(reportTimer);document.removeEventListener('visibilitychange',visible);});
 let activeView="";


 const controls=[...ctx.root.querySelectorAll('[data-flow-view]')],panels=[...ctx.root.querySelectorAll('[data-flow-panel]')];
 const opened=new Set();
 function openPanel(view){
  if(opened.has(view))return;
  opened.add(view);
  if(view==='compare')activityStudy(ctx.root.querySelector('[data-stock-activity]'),ctx);
  if(view==='sector'){
   renderFpiSectorFlows(ctx.root.querySelector('[data-fpi-sectors]'),ctx);
   sectorRefresh=sectorSnapshot(ctx.root.querySelector('[data-live-sectors]'),ctx);
   sectorLeadership(ctx.root.querySelector('[data-sector-leadership]'),ctx.valid);
   participationRefresh=participation(ctx.root.querySelector('[data-stock-participation]'),ctx.valid,ctx.cleanup);
  }
  if(view==='scanner')activityScanner(ctx.root.querySelector('[data-flow-panel="scanner"]'),ctx,getSharedScan);
  if(view==='deals')dealsAndCatalystsPanel(ctx.root.querySelector('[data-flow-panel="deals"]'),ctx);
  if(view==='insiders')void insiders(ctx.root.querySelector('[data-flow-panel=insiders]'),ctx);
  if(view==='orders'){
   const host=ctx.root.querySelector('[data-order-pressure]');
   host.innerHTML=U.loading('Loading live order-book analyzer…');
   import('/order-pressure.js').then(({orderPressure})=>{
    if(ctx.valid())orderPressure(host,ctx.valid,new URLSearchParams(location.hash.split('?')[1]).get('book')||'',getSharedScan,ctx.cleanup);
   }).catch(err=>{if(ctx.valid())host.innerHTML=U.error(err);});
  }

 }

 function selectReport(view){
  const returning=view!==activeView&&opened.has(view);
  activeView=view;
  if(location.hash.split('?')[0]==='#money-flow'){
   const params=new URLSearchParams(location.hash.split('?')[1]||'');
   if(activeView!==params.get('view')&&!(activeView==='overview'&&!params.has('view')))params.delete('section');
   if(view!=='orders')params.delete('book');
   if(view!=='insiders')params.delete('issuer');
   if(view==='overview')params.delete('view');else params.set('view',view);
   history.replaceState(history.state,'','#money-flow'+(params.size?'?'+params:''));
  }
  refreshButton.hidden=!['overview','sector'].includes(view);
  refreshButton.onclick=async()=>{refreshButton.disabled=true;try{await (view==='overview'?Promise.all([refreshTape(),refreshReports()]):sectorRefresh());}finally{refreshButton.disabled=false;}};
  if(view==='overview')visible();
  ctx.root.querySelector('.mf-caption').textContent=views.find(x=>x[0]===view)[2];
  for(const other of controls)other.setAttribute('aria-pressed',String(other.dataset.flowView===view));
  for(const panel of panels)panel.hidden=panel.dataset.flowPanel!==view;
  openPanel(view);
  if(returning&&view==='orders')ctx.root.querySelector('[data-order-pressure]').dispatchEvent(new Event('book-visible'));
  if(returning&&view==='sector'){void sectorRefresh();void participationRefresh();}
 }
 for(const control of controls)control.onclick=()=>selectReport(control.dataset.flowView);

 const dealsJumpBtn=ctx.root.querySelector('[data-open-deals]');
 if(dealsJumpBtn)dealsJumpBtn.onclick=()=>selectReport('deals');
 let requestedView='';
 try{requestedView=sessionStorage.getItem('samatva:flow-view')||'';if(requestedView)sessionStorage.removeItem('samatva:flow-view');}catch{}
 const flowParams=new URLSearchParams(location.hash.split('?')[1]);
 if(!requestedView&&flowParams.has('view'))requestedView=flowParams.get('view');
 if(location.hash.startsWith('#client-deals')||flowParams.get('view')==='deals')requestedView='deals';
 if(flowParams.has('book'))requestedView='orders';
 if(flowParams.has('issuer'))requestedView='insiders';
 if(!controls.some(c=>c.dataset.flowView===requestedView))requestedView='overview';
 if(requestedView){
  const targetBtn=controls.find(c=>c.dataset.flowView===requestedView);
  if(targetBtn){
   targetBtn.click();
   openFlowSection(ctx.root.querySelector('[data-flow-panel="'+requestedView+'"]'),requestedSection);
  }
 }
}
