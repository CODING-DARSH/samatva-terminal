import * as D from '/data.js';
import * as U from '/ui.js';
import {queueSymbols} from '/screener-queue.js';

const percent=value=>Number.isFinite(value)?U.pctTone(value*100):'—';
const points=value=>Number.isFinite(value)?U.signedTone(value*100,' pp',2):'—';
const pageSize=25;
const limits={history:'Insufficient consecutive history',actions:'Price or action integrity',liquidity:'Below ₹10 cr median traded value'};

export async function alphaScreener(ctx){
 ctx.root.innerHTML=U.head('Alpha Screener · Research preview','Rank NSE cash equities by relative strength and inspect stocks that held up on market down days.')+U.loading();
 try{
  const data=await D.api('alpha-screener');
  if(!ctx.valid())return;
  const {asOf,market,observed,ranked,weakQualified,excluded,rows,validation}=data;
  const weakTest=validation.weakComparison;
  ctx.root.innerHTML=U.head('Alpha Screener · Research preview','Rank NSE cash equities by relative strength and inspect stocks that held up on market down days.')+
   '<div class="grid g4">'+U.metric('NSE close',U.esc(asOf),'Dated archive snapshot')+U.metric('Market regime',U.esc(market))+
   U.metric('Eligible EQ securities',U.num(ranked,0),'Of '+U.num(observed,0)+' observed')+
   U.metric('Weak-market research list',U.num(weakQualified,0))+'</div>'+
   U.card('Stock discovery','<div class="pad actions"><label>View<select data-alpha-lane>'+
   '<option value="market">Market-relative leaders</option><option value="weak">Weak-market leaders</option></select></label>'+
   '<label>Find a symbol<input type="search" data-alpha-symbol maxlength="60" autocomplete="off"></label>'+
   '<label><input type="checkbox" data-alpha-advanced> Positive 21-session return</label>'+
   '<button type="button" data-alpha-queue>Open top 20 in chart queue</button></div>'+
   '<div data-alpha-rows></div><div class="pad actions"><button type="button" data-alpha-prev>Previous</button>'+
   '<span data-alpha-page role="status"></span><button type="button" data-alpha-next>Next</button></div>')+
   '<details class="card pad"><summary>Coverage and validation</summary>'+U.table(['Excluded at','Count'],Object.entries(excluded).map(([key,count])=>[limits[key]||key,U.num(count,0)]))+
   U.note('Market rank blends 21- and 63-session Nifty 500 excess-return percentiles. Industry excess is available where peer coverage supports it.')+
   U.note('Weak-market research ranks stocks with at least 15 paired index down days and positive down-day and 21-session market excess. A negative or flat stock return is shown as a defensive watch.')+
   U.note('Retrospective test · '+validation.from+' to '+validation.through+' · '+U.num(validation.sessions,0)+' exchange sessions. The weak-market ranking averaged '+U.num(weakTest.difference_pp,2)+' pp versus the matched broad shortlist during market weakness. The uncertainty interval spanned zero. Current industry classifications and incomplete historical action coverage limit these comparisons.')+'</details>';
  const lane=ctx.root.querySelector('[data-alpha-lane]');
  const query=ctx.root.querySelector('[data-alpha-symbol]');
  const advanced=ctx.root.querySelector('[data-alpha-advanced]');
  const queue=ctx.root.querySelector('[data-alpha-queue]');
  const previous=ctx.root.querySelector('[data-alpha-prev]'),next=ctx.root.querySelector('[data-alpha-next]');
  let page=0,filtered=[];
  function render(){
   const weak=lane.value==='weak', symbol=query.value.trim().toUpperCase(), start=page*pageSize;
   filtered=rows.filter(r=>(!weak||r.weakRank!==null)&&r.symbol.includes(symbol)&&(!advanced.checked||r.return21>0));
   if(weak)filtered.sort((a,b)=>a.weakRank-b.weakRank);
   const shown=filtered.slice(start,start+pageSize);
   ctx.root.querySelector('[data-alpha-rows]').innerHTML=shown.length?
    U.table(['Rank','Symbol','Industry','21-session return','Market excess','Industry excess','Down-day excess','Price context'],
     shown.map(r=>[weak?r.weakRank:r.rank,U.raw('<a href="#technicals?'+U.esc(new URLSearchParams({symbol:r.symbol}))+'">'+U.esc(r.symbol)+'</a>'),
      r.industry||'Unavailable',percent(r.return21),points(r.marketExcess21),points(r.industryExcess21),points(r.downDayExcess),
      weak?r.status+' · '+r.structure:r.structure])):U.empty('No scored securities match these filters.');
   queue.disabled=!filtered.length;
   previous.disabled=page===0;
   next.disabled=start+pageSize>=filtered.length;
   ctx.root.querySelector('[data-alpha-page]').textContent=shown.length?(start+1)+'–'+(start+shown.length)+' of '+filtered.length:'0 matches';
  }
  queue.onclick=()=>{try{const first=queueSymbols(filtered.slice(0,20).map(r=>r.symbol));if(first)D.go('technicals',first);}
   catch{U.toast('The chart queue could not be saved.');}};
  for(const input of [lane,query,advanced])input.oninput=()=>{page=0;render();};
  previous.onclick=()=>{page--;render();};
  next.onclick=()=>{page++;render();};
  if(market==='Weak')lane.value='weak';
  render();
 }catch(error){
  if(ctx.valid())ctx.root.innerHTML=U.head('Alpha Screener','The research snapshot could not be opened.')+U.error(error);
 }
}
