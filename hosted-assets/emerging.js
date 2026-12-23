import {updateStudyTable,readStudy,saveStudy} from './study-cache.js';
import {listingIssue,sessionGroup,closedSession} from './closing-quality.js';
import {mountOpportunities} from './opportunity-panel.js';
import {contextFor,marketLine} from './market-context.js';
import {researchReview} from '/decision-review.js';
import replay from './emerging-replay.json';
import * as U from '/ui.js';
import * as D from '/data.js';

const money=value=>'₹'+U.num(value,2);
const pct=value=>(value>0?'+':'')+U.num(value,2)+'%';
const signed=value=>U.raw('<span class="'+(value>0?'positive':value<0?'negative':'muted')+'">'+pct(value)+'</span>');
const methods={
 'Breakout':'Close above the prior 20-session high, volume at least 1.5× its median, close in the top 35% of the day.',
 'Reclaimed support':'A session in the past five broke the preceding 16-session low and closed above it on at least twice typical volume. The latest close held that level and finished in the top 40% on a positive day.',
 'Quiet pullback':'A 20-session rise of at least 10%, a five-session move within ±4%, shrinking median volume and a close within 15% of the prior high.',
 'Volume expansion':'At least twice typical volume, a gain of 2% or more and a close in the upper half of the session within 6% of the prior high.',
 'No setup':'No defined price and volume pattern qualified.'
};
export function riskExplanation(r){
  const price=x=>Number.isFinite(x)?'₹'+x.toFixed(2)+' lakh':'unavailable';
  const flags=r.risks.map(flag=>{
    if(flag==='Thin turnover')return 'Turnover must reach ₹50 lakh both today and at the prior 20-session median. Today '+price(r.value)+', median '+price(r.median)+'.';
    if(flag==='Few trades')return 'Only '+r.trades+' trades against a minimum of 100.';
    if(flag==='Wide daily ranges')return 'Median daily range '+r.range+'% over 14 sessions. The limit is below 6%.';
    if(flag==='Extended move')return 'Daily move '+r.day+'% and distance above the five-session low '+(r.support>0?(100*(r.close/r.support-1)).toFixed(2)+'%':'unavailable')+'. Flagged at a daily gain of 8% or a distance over 15%.';
    if(flag==='Check corporate action or price gap')return 'A one-day move exceeded 23% in magnitude. Check for a corporate action or gap.';
    return flag;
  });
  return flags.length?flags.map(reason=>'<p>'+U.esc(reason)+'</p>').join(''):
    r.state==='No setup'?'<p>No qualifying setup in this session.</p>':'<p>Initial risk checks passed. The five checks apply a separate ₹10 crore turnover minimum for NSE EQ.</p>';
}
const identity=r=>r.exchange+':'+r.symbol;


export function emergingDesk(ctx){
  const root=ctx.root;
  const reports=new Map(), messages=new Map();
  let pinned=[];
  try{const saved=JSON.parse(localStorage.getItem('samatva:emerging:pins')||'[]');if(Array.isArray(saved))pinned=saved;}catch{}
  let page=0,focus='',revision=0,context;
  root.innerHTML=U.head('Emerging Opportunities','NSE and BSE closing reports · 21 sessions · Listing lookup and five-check research',
    '<button data-refresh>Refresh reports</button><a class="button" href="#conviction">Conviction Engine</a>')+
    `<section class="em-desk">
      <div class="em-coverage" role="status"></div>
      <div class="card pad">
        <strong>Five-session market context</strong><p class="small" data-context aria-live="polite"></p>

      </div>
      <div data-opportunities></div>
      <div class="em-tabs"   aria-label="Research lists"></div>
      <div class="em-filters" style="grid-template-columns:repeat(2,minmax(0,1fr))">
       <label>Find a listing<input type="search" placeholder="Symbol or BSE:SYMBOL" autocomplete="off"></label>
       <label>Market<select data-market><option>All markets</option><option>NSE</option><option>NSE SME</option><option>BSE</option></select></label>
      </div>
      <div data-decision hidden></div><div class="em-layout"><div class="em-grid"><div data-grid></div>
        <div class="em-page"><button data-prev>Previous</button><span></span><button data-next>Next</button></div>
      </div><aside class="em-detail" aria-label="Selected listing"></aside></div>
      <details class="card pad" data-replay><summary>Research only · All four setups lost money on average in the NSE replay · View results</summary>
      <p>22 Sep – 11 Dec 2026 · 11 non-overlapping five-session windows. Entry at the next open, exit at the fifth close, deducting 0.50 percentage points per trade. Equal amounts per observation. Profit factor divides total gains by absolute losses after costs.</p>
      ${U.table(['Setup','Samples','Excluded','Win %','Profit factor','Mean','Worst'],replay.table.slice().sort((a,b)=>b.pf-a.pf).map(x=>[x.setup,x.n,x.missing,x.win,x.pf,signed(x.mean),signed(x.worst)]))}
      <p>Fixed exploratory sample of NSE listings passing the risk filters. No setup is the comparison group. Exclusions cover missing prices or unresolved actions. Names can recur. This is a historical comparison with assumed fills, without dividends or portfolio limits. It does not test BSE, flagged listings or future performance.</p></details>
      <details class="card pad"><summary>Selection rules, limitations and sources</summary>
      ${Object.entries(methods).slice(0,4).map(([k,v])=>'<p><b>'+k+'</b> · '+v+'</p>').join('')}
      <p>Risk review flags turnover below ₹50 lakh today or at the prior 20-session median, fewer than 100 trades, a median daily range of at least 6%, a gain of at least 8%, a close over 15% above the five-day low, a single-price day or a one-day move above 23% in magnitude. No setup includes the remaining complete histories without a qualifying pattern.</p>
      <p>Exchange listings are counted separately. Sessions follow Nifty 50 dates. Calculations use raw cash prices and the preceding 20-session median share volume. Corporate actions can distort returns. These rules have no verified forward profit factor. Check financial results, filings and execution costs before interpreting a pattern.</p>
      <a href="https://www.nseindia.com/all-reports" target="_blank" rel="noopener">NSE reports ↗</a> · <a href="https://www.bseindia.com/markets/MarketInfo/BhavCopy.aspx" target="_blank" rel="noopener">BSE reports ↗</a></details>
    </section>`;
  const el=s=>root.querySelector(s);
  const input=el('.em-filters input'),market=el('[data-market]');
  input.value=ctx.params.get('symbol')||'';
  let tab='All listings';
  const detail=el('.em-detail');
  const review=el('[data-decision]');
  let restoreFocus=false;
  let selected,rows=[],totals={},dateNotice='';
  function indexRows(){
    const pins=new Set(pinned);
    const exchange=market.selectedIndex===0?'':market.value==='BSE'?'BSE':'NSE';
    const group=sessionGroup(reports,exchange);
    rows=group.selected.flatMap(d=>d.rows).filter(r=>market.value!=='NSE SME'||['SM','ST'].includes(r.series));
    dateNotice=group.mixed?' · Different dates. Combined view uses '+group.newest+' only. Select a market for its own report.':'';
    totals={'All listings':rows.length,Pinned:0};
    for(const r of rows){
      if(pins.has(identity(r)))totals.Pinned++;
    }
  }
  function redraw(){
    const panel=detail.querySelector('[data-five-checks]');
    if(panel&&selected&&!reports.get(selected.exchange)?.retained&&reports.get(selected.exchange)?.date===sessionGroup(reports).newest)opportunities.inspect(selected,panel);
  }
  const opportunities=mountOpportunities(el('[data-opportunities]'),ctx,symbol=>{
    const row=reports.get('NSE')?.rows?.find(r=>r.symbol===symbol);
    if(!row)return;
    tab='All listings';market.selectedIndex=0;input.value='NSE:'+symbol;
    page=0;focus=identity(row);
    render();detail.scrollIntoView({block:'start'});
  },redraw);
  function display(r){
    if(!selected||!r||identity(selected)!==identity(r))detail.scrollTop=0;
    selected=r;
    if(!r||review.dataset.security!==identity(r)){review.hidden=true;review.dataset.security='';review.replaceChildren()}
    if(!r){detail.innerHTML='<h3>Listing review</h3><p>Choose a listing to inspect its evidence and risks.</p>';return;}
    const key=identity(r),isPinned=pinned.includes(key);
    const liquidity=r.value>=100?money(r.value/100)+' cr':money(r.value)+' lakh';
    const ref=r.setup==='Breakout'?r.ceiling:r.setup==='Reclaimed support'?r.floor:r.support;
    const reviewLabel=r.setup==='No setup'?'Five-session low':'Review a close below';
    const next=r.exchange==='NSE' && r.series==='EQ'?`<a href="#conviction?symbol=${encodeURIComponent(r.symbol)}">Deep Audit →</a>`:'';
    const report=reports.get(r.exchange),date=report.date;
    const historical=report.retained||date<sessionGroup(reports).newest;
    const study=r.exchange==='NSE' && !r.risks.length && replay.table.find(x=>x.setup===r.setup);
    const source=r.exchange==='NSE'?'https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+date.split('-').reverse().join('')+'.csv':'https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_'+date.replaceAll('-','')+'_F_0000.CSV';
    detail.innerHTML=`<div class="em-overline">${U.esc(r.exchange)} · ${U.esc(date)}</div>
      <h2>${U.esc(r.symbol)}</h2><strong>${money(r.close)}</strong> <span class="${r.day>0?'positive':'negative'}">${pct(r.day)}</span>
      <div class="actions"><button data-review-stock>Seven checks</button><button data-pin>${isPinned?'Unpin':'Pin locally'}</button>${next}${r.exchange==='NSE'?'<a href="#money-flow?issuer='+encodeURIComponent(r.symbol)+'">Insider filings →</a>':''}<a href="${source}" target="_blank" rel="noopener">Report ↗</a></div>
      <h3>${U.esc(r.setup)}</h3><p>${U.esc(methods[r.setup])}</p>
      <dl>${[['Prior high',money(r.ceiling)],[reviewLabel,money(ref??r.support)],['Median daily range',r.range+'%'],['Close in day range',r.location+'%'],['Traded value',liquidity],['Median value',money(r.median)+' lakh'],['Trades',U.num(r.trades,0)]].map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('')}</dl>
      <div data-five-checks></div>
      <h3>Risk review</h3>${riskExplanation(r)}
      <p>${study?'Historical NSE group · '+study.n+' samples · '+study.win+'% wins · '+study.pf+' profit factor.':'Outside the NSE replay population.'} Forward performance remains unverified. Past results cannot guarantee future profits.</p>
`;
    if(historical){
      detail.querySelector('[data-review-stock]').hidden=true;
      detail.querySelector('[data-five-checks]').textContent='Historical listing only. Fresh evidence checks paused.';
      review.hidden=true;review.replaceChildren();review.dataset.security='';
    }else redraw();
    detail.querySelector('[data-review-stock]').onclick=()=>{
      review.hidden=false;
      review.innerHTML='<button data-dismiss>Back to listings</button><div data-report></div>';
      review.dataset.security=identity(r);
      review.querySelector('[data-dismiss]').onclick=()=>{review.hidden=true;review.replaceChildren();detail.scrollIntoView({block:'nearest'})};
      void researchReview(review.querySelector('[data-report]'),ctx,{symbol:r.symbol,entry:r,date,readShared:opportunities.readShared});
      review.scrollIntoView({block:'start'});
    };
    detail.querySelector('[data-pin]').onclick=()=>{
      const next=isPinned?pinned.filter(x=>x!==key):[...pinned,key];
      try{localStorage.setItem('samatva:emerging:pins',JSON.stringify(next));pinned=next;render();}
      catch{detail.querySelector('[data-pin]').textContent='Storage unavailable';}
    };
  }
  function render(){

    indexRows();
    el('.em-coverage').textContent=['NSE','BSE'].map(x=>messages.get(x)||x+' · Loading').join('   /   ')+dateNotice;
    el('[data-context]').textContent=marketLine(context);
    const tabs=['All listings','Pinned'];
    const tabScroll=el('.em-tabs').scrollLeft;
    el('.em-tabs').innerHTML=tabs.map(t=>`<button aria-pressed="${t===tab}" data-list="${t}">${t} <b>${reports.size?(totals[t]||0):'—'}</b></button>`).join('');
    el('.em-tabs').scrollLeft=tabScroll;
    const query=input.value.toUpperCase().trim();
    const exact=r=>r.symbol===query||identity(r)===query;
    const matched=rows.filter(r=>(tab==='All listings'||pinned.includes(identity(r)))&&(!query||identity(r).includes(query)));
    matched.sort((a,b)=>(query?Number(exact(b))-Number(exact(a)):0)||a.symbol.localeCompare(b.symbol)||a.exchange.localeCompare(b.exchange));
    const pages=Math.max(1,Math.ceil(matched.length/25));
    if(restoreFocus&&focus){
      const at=matched.findIndex(r=>identity(r)===focus);
      if(at>=0)page=Math.floor(at/25);
    }
    restoreFocus=false;
    page=Math.max(0,Math.min(page,pages-1));
    const slice=matched.slice(page*25,page*25+25);
    const previous=slice.find(r=>identity(r)===focus);
    const hit=query&&slice.find(exact);
    const active=hit&&!(previous&&exact(previous))?hit:previous||slice[0];
    focus=active?identity(active):'';
    updateStudyTable(el('[data-grid]'),slice.length?U.table(['Listing','Close ₹','Day','5D','20D','Vol ×','₹ lakh','Risk'],slice.map((r,i)=>[
      U.raw(`<button class="em-symbol" aria-pressed="${r===active}" data-stock="${i}">${U.esc(r.symbol)} <small>${r.exchange==='BSE'?'BSE':U.esc(r.series)}</small></button>`),
      r.close.toFixed(2),signed(r.day),signed(r.week),signed(r.month),r.volume.toFixed(2),r.value.toFixed(2),r.risks[0]||'—'
    ])):U.empty(!market.selectedIndex&&reports.size&&[...reports.values()].every(d=>d.retained)?'No verified refresh. Select an exchange to inspect its saved report.':reports.size?'No matching listings. Search All listings or change the filters.':el('[data-refresh]').disabled?'Waiting for exchange reports.':'No exchange report loaded.'));
    el('.em-page span').textContent=!reports.size?'Awaiting data':matched.length+' matches · '+(page+1)+' / '+pages;
    el('.em-page [data-prev]').disabled=!page;el('.em-page [data-next]').disabled=page+1>=pages;
    el('[data-grid]').onclick=e=>{
      const item=e.target.closest('[data-stock]')||e.target.closest('tbody tr')?.querySelector('[data-stock]');
      if(!item)return;
      const r=slice[Number(item.dataset.stock)];
      focus=identity(r);
      for(const b of root.querySelectorAll('[data-stock]'))b.setAttribute('aria-pressed',String(b===item));
      display(r);
      if(innerWidth<=1000)detail.scrollIntoView({block:'start'});
    };
    display(active);
  }
  el('.em-tabs').onclick=e=>{const btn=e.target.closest('[data-list]');if(btn){tab=btn.dataset.list;page=0;render();}};
  input.oninput=()=>{tab='All listings';focus='';page=0;render();};
  input.onkeydown=event=>{
    if(event.key==='Enter'&&selected){
      event.preventDefault();input.blur();detail.scrollIntoView({block:'start'});
    }
  };
  market.onchange=()=>{page=0;render();};
  el('.em-page [data-prev]').onclick=()=>{page--;render();};
  el('.em-page [data-next]').onclick=()=>{page++;render();};
  async function refresh(){
    const id=++revision;el('[data-refresh]').disabled=true;
    // Stage both exchanges before changing the displayed listing or study.
    const previous=new Map(reports),staged=new Map(),updates=new Map();
    const progress=el('.em-coverage');
    progress.textContent=previous.size?'Refreshing exchange reports · Showing the previous selection…':'Loading NSE and BSE closing reports…';
    function retain(exchange,reason){
      const last=previous.get(exchange);
      if(last)staged.set(exchange,{...last,retained:true});
      updates.set(exchange,exchange+' · '+reason+(last?' · '+last.date+' saved view only. Select '+exchange+' to inspect.':' · Retry refresh'));
    }
    await Promise.all(['NSE','BSE'].map(async exchange=>{
      for(let i=0;i<10 && ctx.valid() && id===revision;i++){
        if(document.hidden&&!await D.waitUntilVisible())return;
        if(!ctx.valid()||id!==revision)return;
        try{
          const d=await D.api('emerging?exchange='+exchange+'&batch='+i);
          if(!ctx.valid()||id!==revision)return;
          if(d?.rows!==undefined){
            const issue=listingIssue(d,exchange,previous.get(exchange));
            if(issue){retain(exchange,issue);return}
            d.exchange=exchange;
            for(const r of d.rows)r.exchange=exchange;
            staged.set(exchange,d);
            updates.set(exchange,exchange+' · '+d.date+' · '+d.rows.length+' of '+d.total+' complete'+(d.total>d.rows.length?' · '+(d.total-d.rows.length)+' lack 21 sessions':''));
            return;
          }
          if(!closedSession(d?.date)||d.exchange&&d.exchange!==exchange||!Number.isInteger(d.loaded)||d.loaded<0||d.loaded>=21||i===9){
            retain(exchange,'Incomplete session history');return;
          }
          progress.textContent=exchange+' · '+d.loaded+'/21 reports · '+d.date+(previous.size?' · Previous listings remain visible':'');
          await new Promise(resolve=>setTimeout(resolve,2500));
        }catch{
          if(ctx.valid()&&id===revision)retain(exchange,'Refresh failed');
          return;
        }
      }
    }));
    if(ctx.valid()&&id===revision){
      const active=selected&&staged.get(selected.exchange);
      const priorKey=selected&&identity(selected);
      const kept=active&&active.rows.some(r=>identity(r)===priorKey);
      if(kept&&market.selectedIndex===0&&(active.retained||active.date<sessionGroup(staged).newest)){
        market.value=selected.exchange;
      }
      reports.clear();messages.clear();
      for(const [exchange,report] of staged){
        reports.set(exchange,report);
        if(!report.retained)saveStudy('listings-'+exchange,report);
      }
      for(const [exchange,msg] of updates)messages.set(exchange,msg);
      context=undefined;
      if(selected&&(!kept||previous.get(selected.exchange)?.date!==active?.date)){
        review.hidden=true;review.dataset.security='';review.replaceChildren();
      }
      const nse=reports.get('NSE');
      if(!nse||nse.retained||nse.date!==sessionGroup(reports).newest){
        context=null;
        opportunities.retain(nse&&!nse.retained?'NSE close is older than BSE':'NSE report unavailable · Refresh to retry');
      }else{
        opportunities.reset();
        void contextFor(nse.date).then(m=>{
          if(!ctx.valid()||id!==revision)return;
          context=m;render();
          void opportunities.load(nse,m).catch(()=>{if(ctx.valid()&&id===revision)opportunities.unavailable()});
        });
      }
      restoreFocus=!!kept;
      el('[data-refresh]').disabled=false;
      render();
    }
  }
  for(const exchange of ['NSE','BSE']){
    const saved=readStudy('listings-'+exchange);
    if(saved&&!listingIssue(saved,exchange)&&Date.now()-Date.parse(saved.date+'T15:30:00+05:30')<7*86400000){
      reports.set(exchange,{...saved,retained:true});
      messages.set(exchange,exchange+' · '+saved.date+' · saved view');
    }
  }
  if(reports.size){
    const key=input.value.toUpperCase();
    const hit=[...reports.values()].find(d=>key&&d.rows.some(r=>identity(r)===key||r.symbol===key));
    const newest=sessionGroup(reports).newest;
    market.value=hit?.exchange||[...reports.values()].find(d=>d.date===newest).exchange;
    render();
    if(!hit)market.selectedIndex=0;
  }
  el('[data-refresh]').onclick=refresh;
  void refresh();
}
