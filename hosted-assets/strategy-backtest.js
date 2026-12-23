import {monthly} from './research-map.js'
import {rollingReport} from './audit-report.js'
import * as D from '/data.js';
import * as U from '/ui.js';
import {savedStrategy,strategyVersions} from '/strategy-builder.js';

const ENTRY_LABELS={
 pullback:'EMA50 Trend + EMA20 Pullback Bounce',
 breakout:'55-Session High Breakout',
 donchian20:'20-Session High + Volume Breakout',
 golden:'Golden Cross (EMA 20 > EMA 50)',
 ema20:'Close crosses above EMA 20',
 ema50:'Close crosses above EMA 50',
 rsi50:'RSI (14) crosses above 50',
 gap:'Opening Gap > +2%'
};
const EXIT_LABELS={
 atr2:'Chandelier ATR Trail (Peak − 2.2×ATR)',
 trail12:'12% Trailing Stop',
 trail10:'10% Trailing Stop',
 ema50:'Close below EMA 50',
 ema20:'Close below EMA 20',
 stop8:'8% Fixed Stop-Loss',
 target20:'+20% Target Exit',
 target30:'+30% Target / −10% Stop'
};
const PRESETS=[
 {id:'pullback:atr2',label:'Pullback + ATR Trail',entry:'pullback',exit:'atr2'},
 {id:'breakout:atr2',label:'55D Breakout + ATR',entry:'breakout',exit:'atr2'},
 {id:'donchian20:trail12',label:'20D Vol Breakout',entry:'donchian20',exit:'trail12'},
 {id:'golden:ema50',label:'Golden Cross 20/50',entry:'golden',exit:'ema50'},
 {id:'ema20:ema20',label:'EMA 20 Trend',entry:'ema20',exit:'ema20'},
 {id:'rsi50:trail10',label:'RSI 50 Momentum',entry:'rsi50',exit:'trail10'}
];

function drawdownSvg(series){
 if(!Array.isArray(series)||series.length<2)return U.empty('No drawdown curve available.');
 const w=900,h=175,left=66,right=16,top=16,bottom=28;
 const lo=Math.min(-1,...series.map(p=>p.value)),hi=0;
 const x=i=>left+i*(w-left-right)/(series.length-1),y=v=>top+(hi-v)/(hi-lo||1)*(h-top-bottom);
 const pts=series.map((p,i)=>x(i).toFixed(1)+','+y(p.value).toFixed(1)).join(' ');
 const area=left+','+y(0).toFixed(1)+' '+pts+' '+x(series.length-1).toFixed(1)+','+y(0).toFixed(1);
 const ticks=[0,lo/2,lo].map(v=>'<line x1="'+left+'" x2="'+(w-right)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#253742"/><text x="'+(left-8)+'" y="'+(y(v)+4)+'" text-anchor="end" fill="#91a3af" font-size="11">'+U.esc(v.toFixed(1))+'%</text>').join('');
 return '<svg class="chart bt-dd-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Underwater Drawdown Curve"><title>Strategy Drawdown from Peak (%)</title>'+ticks+'<polygon points="'+area+'" fill="var(--ab-bear)" fill-opacity="0.18"/><polyline points="'+pts+'" fill="none" stroke="var(--ab-bear)" stroke-width="2"/><text x="'+left+'" y="'+(h-6)+'" fill="#91a3af" font-size="11">Peak equity = 0%</text><text x="'+(w-right)+'" y="'+(h-6)+'" text-anchor="end" fill="#91a3af" font-size="11">Worst DD: '+U.esc(lo.toFixed(2))+'%</text></svg>';
}

export function strategyBacktest(ctx){
 const q=new URLSearchParams(location.hash.split('?')[1]||'');
 const symInit=q.get('symbol')||D.symbolValue();
 const customInit=q.get('strategy')==='custom'&&Boolean(savedStrategy(q.get('version')));
 const versions=strategyVersions();
 const opts=(obj,sel)=>Object.entries(obj).map(([k,l])=>'<option value="'+U.esc(k)+'"'+(k===sel?' selected':'')+'>'+U.esc(l)+'</option>').join('');
 const versionOpts=versions.map(v=>'<option value="'+U.esc(v.id)+'"'+(v.id===q.get('version')?' selected':'')+'>'+U.esc(v.name)+' · v'+U.esc(v.version)+'</option>').join('');

 ctx.root.innerHTML=U.head('Strategy & Backtest','Institutional daily strategy simulation, multi-rule benchmark ranking, drawdown curve & execution cost stress.',
  '<a class="button" href="#breakout-radar?'+new URLSearchParams({symbol:symInit})+'">Breakout radar</a><a class="button" href="#fundamentals?'+new URLSearchParams({symbol:symInit})+'">Fundamentals</a>')+
 '<section class="card bt-form-card"><div class="card-head"><h2>Backtest engine</h2><span class="muted">Signal at close · Fill at next open</span></div>'+
 '<form class="pad bt-form" id="bt-form">'+
 '<div class="bt-preset-bar" role="group" aria-label="Quick strategy presets"><span class="muted">Quick presets:</span>'+PRESETS.map(p=>'<button type="button" class="pill-btn" data-bt-preset="'+U.esc(p.id)+'">'+U.esc(p.label)+'</button>').join('')+'</div>'+
 '<div class="bt-fields">'+
 '<label>NSE Symbol<input name="symbol" value="'+U.esc(symInit)+'" required maxlength="24"></label>'+
 '<label>History<select name="range"><option value="2y">2Y</option><option value="5y" selected>5Y</option><option value="10y">10Y</option><option value="max">Max</option></select></label>'+
 '<label>Sample Split<select name="holdout"><option value="false" selected>All sessions</option><option value="true">70/30 Out-of-sample (last 30%)</option></select></label>'+
 '<label>Strategy Source<select name="mode"><option value="preset"'+(customInit?'':' selected')+'>Preset technical rules</option>'+(versions.length||customInit?'<option value="custom"'+(customInit?' selected':'')+'>Saved Strategy Builder</option>':'')+'</select></label>'+
 '<label data-rule-wrap>Entry Rule<select name="entry">'+opts(ENTRY_LABELS,'pullback')+'</select></label>'+
 '<label data-rule-wrap>Exit Rule<select name="exit">'+opts(EXIT_LABELS,'atr2')+'</select></label>'+
 (versions.length?'<label data-custom-wrap'+(customInit?'':' hidden')+'>Saved Version<select name="version">'+versionOpts+'</select></label>':'')+
 '<label>Compare Version<select name="compare"><option value="">Buy &amp; Hold benchmark only</option>'+versionOpts+'</select></label>'+
 '</div>'+
 '<details class="bt-exec-details"><summary>Execution &amp; cost settings (Costs, Slippage, Sizing, Suite Benchmark)</summary>'+
 '<div class="bt-fields">'+
 '<label>Transaction Cost (bps/side)<input name="costBps" type="number" min="0" max="500" step="1" value="25"></label>'+
 '<label>Slippage (bps/side)<input name="slippageBps" type="number" min="0" max="500" step="1" value="5"></label>'+
 '<label>Capital Allocation (%)<input name="allocation" type="number" min="10" max="100" step="5" value="100"></label>'+
 '<label class="inline-check"><input type="checkbox" name="stress" checked> Run Cost Stress Table</label>'+
 '<label class="inline-check"><input type="checkbox" name="suite" checked> Compare All 6 Presets</label>'+
 '</div></details>'+
 '<div class="actions"><button type="submit" class="primary">Run backtest</button><button type="button" data-bt-export hidden>Export Trade Log CSV</button></div>'+
 '</form></section>'+rollingReport()+'<div id="bt-output"></div>';

 const form=ctx.root.querySelector('#bt-form');
 const output=ctx.root.querySelector('#bt-output');
 const exportBtn=ctx.root.querySelector('[data-bt-export]');

 const syncMode=()=>{
  const isCustom=form.elements.mode?.value==='custom';
  for(const el of form.querySelectorAll('[data-rule-wrap]'))el.hidden=isCustom;
  for(const el of form.querySelectorAll('[data-custom-wrap]'))el.hidden=!isCustom;
 };
 form.elements.mode?.addEventListener('change',syncMode);
 syncMode();

 let lastResult=null,btSequence=0;
 exportBtn.onclick=()=>{if(lastResult)U.exportTable((form.elements.symbol.value||'strategy')+'-backtest-trades.csv',output.querySelector('[data-trades-wrap]')||output);};

 const runBacktest=async()=>{
  const sym=form.elements.symbol.value.trim().toUpperCase();
  if(!sym)return;
  const reqId=++btSequence;
  localStorage.setItem('aetherV8Symbol',sym);
  sessionStorage.setItem('samatva:active-symbol',sym);
  sessionStorage.setItem('research-company',sym);
  const mode=form.elements.mode?.value||'preset';
  const versionId=form.elements.version?.value||q.get('version')||'';
  const compareId=form.elements.compare?.value||'';
  const customStrat=mode==='custom'?(savedStrategy(versionId)||savedStrategy()):null;
  const compareStrat=compareId?savedStrategy(compareId):null;
  output.innerHTML=U.loading('Running institutional backtest for '+sym+'…');
  exportBtn.hidden=true;
  try{
   const body={
    symbol:sym,
    range:form.elements.range.value,
    holdout:form.elements.holdout.value==='true',
    entry:form.elements.entry.value,
    exit:form.elements.exit.value,
    costBps:Number(form.elements.costBps.value)||0,
    slippageBps:Number(form.elements.slippageBps.value)||0,
    allocation:Number(form.elements.allocation.value)||100,
    stress:Boolean(form.elements.stress?.checked),
    suite:Boolean(form.elements.suite?.checked),
    ...(customStrat?{strategy:customStrat}:{}),
    ...(compareStrat?{comparison:compareStrat}:{})
   };
   const d=await D.api('backtest',{method:'POST',body});
   if(!ctx.valid()||reqId!==btSequence)return;
   lastResult=d;
   exportBtn.hidden=!(d.trades?.length);
   const alpha=(Number.isFinite(d.returnPct)&&Number.isFinite(d.benchmarkReturnPct))?(d.returnPct-d.benchmarkReturnPct):null;
   const ruleTitle=d.assumptions?.strategy?'Custom Strategy':((ENTRY_LABELS[d.assumptions?.entry]||d.assumptions?.entry)+' → '+(EXIT_LABELS[d.assumptions?.exit]||d.assumptions?.exit));
   const kpis=[
    ['Total Return',U.pct(d.returnPct),(alpha!=null?U.pctTone(alpha).html:'—')+' vs Buy & Hold ('+U.pct(d.benchmarkReturnPct)+')',U.tone(d.returnPct)],
    ['CAGR / Exposure',U.pct(d.annualized),U.num(d.exposurePct,1)+'% time in market · '+escHoldout(d.assumptions?.holdout),''],
    ['Risk Ratios',d.sharpe!=null?U.num(d.sharpe,2)+' Sharpe':'—','Sortino '+(d.sortino!=null?U.num(d.sortino,2):'—')+' · Calmar '+(d.calmar!=null?U.num(d.calmar,2):'—'),d.sharpe>=1?'positive':d.sharpe<0?'negative':''],
    ['Max Drawdown',U.pct(d.maxDrawdown),'Worst streak: '+(d.maxConsecLosses??0)+' losses',d.maxDrawdown<-25?'negative':''],
    ['Profit Factor',d.profitFactor!=null?U.num(d.profitFactor,2)+'×':'—','Expectancy '+U.pct(d.expectancyPct)+' / trade',d.profitFactor>=1.5?'positive':d.profitFactor<1?'negative':''],
    ['Win Rate',d.winRate!=null?U.num(d.winRate,1)+'%':'—',(d.winsCount??0)+'W / '+(d.lossesCount??0)+'L ('+d.closedTrades+' closed)',d.winRate>=50?'positive':''],
    ['Avg Win / Loss',(d.avgWinPct!=null?U.pct(d.avgWinPct):'—')+' / '+(d.avgLossPct!=null?U.pct(d.avgLossPct):'—'),'Avg hold '+(d.avgHoldDays!=null?U.num(d.avgHoldDays,1)+'d':'—'), ''],
    ['Ending Capital',U.money(d.final),'From ₹1,00,000 · '+(d.openPosition?'Open position active':'Flat in cash'),U.tone(d.final-d.initial)]
   ];

   const suiteHtml=Array.isArray(d.suite)&&d.suite.length?U.card('Strategy benchmark suite (all 6 rules on '+sym+')',
    '<div class="bt-suite-wrap">'+U.table(
     ['Strategy Rule','Return','CAGR','Max DD','Sharpe','Profit Factor','Win %','Expectancy','Exposure','Trades','Use'],
     d.suite.map(row=>[
      row.label,
      U.pctTone(row.returnPct),
      U.pctTone(row.annualized),
      U.pctTone(row.maxDrawdown),
      row.sharpe!=null?U.num(row.sharpe,2):'—',
      row.profitFactor!=null?U.num(row.profitFactor,2)+'×':'—',
      row.winRate!=null?U.num(row.winRate,1)+'%':'—',
      U.pctTone(row.expectancyPct),
      row.exposurePct!=null?U.num(row.exposurePct,0)+'%':'—',
      String(row.closedTrades),
      U.raw('<button type="button" class="pill-btn" data-bt-preset="'+U.esc(row.id)+'">Load</button>')
     ])
    )+'</div>',
    'Ranked by Sharpe ratio · '+d.range.toUpperCase()):'';

   const stressHtml=Array.isArray(d.stress)&&d.stress.length?U.card('Execution & slippage stress test',
    U.table(['Scenario','Fees (bps)','Slippage (bps)','Net Return','Max DD','Trades'],
     d.stress.map(s=>[s.label,String(s.fees),String(s.slippage),s.unavailable?'—':U.pctTone(s.returnPct),s.unavailable?'—':U.pctTone(s.maxDrawdown),s.unavailable?'—':String(s.closedTrades)])),
    'Tests edge durability under higher brokerage & impact costs'):'';

   const cmpHtml=d.comparison?U.card('Side-by-side saved strategy comparison',
    U.table(['Metric','Primary ('+ruleTitle.split('→')[0].trim()+')','Comparison Saved Strategy'],
     [
      ['Total Return',U.pctTone(d.returnPct),U.pctTone(d.comparison.returnPct)],
      ['CAGR',U.pctTone(d.annualized),U.pctTone(d.comparison.annualized)],
      ['Max Drawdown',U.pctTone(d.maxDrawdown),U.pctTone(d.comparison.maxDrawdown)],
      ['Sharpe Ratio',U.num(d.sharpe,2),U.num(d.comparison.sharpe,2)],
      ['Profit Factor',d.profitFactor!=null?U.num(d.profitFactor,2)+'×':'—',d.comparison.profitFactor!=null?U.num(d.comparison.profitFactor,2)+'×':'—'],
      ['Win Rate',d.winRate!=null?U.num(d.winRate,1)+'%':'—',d.comparison.winRate!=null?U.num(d.comparison.winRate,1)+'%':'—'],
      ['Closed Trades',String(d.closedTrades),String(d.comparison.closedTrades)]
     ]),
    d.assumptions.holdout?'Out-of-sample 30%':'Full history'):'';

   const tradeRows=[...(d.trades||[])].reverse().slice(0,60).map(t=>[
    new Date(t.entryDate).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}),
    new Date(t.exitDate).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}),
    t.holdDays!=null?String(t.holdDays)+'d':'—',
    U.money(t.entryPrice),
    U.money(t.exitPrice),
    U.signedTone(t.pnl,' ₹',0),
    U.pctTone(t.returnPct)
   ]);

   output.innerHTML=
    '<div class="bt-kpi-grid">'+kpis.map(([l,v,sub,cls])=>'<div class="card pad"><div class="metric-label">'+U.esc(l)+'</div><div class="metric-value '+U.esc(cls)+'">'+v+'</div><div class="metric-detail">'+sub+'</div></div>').join('')+'</div>'+
    '<div class="grid g2 bt-charts">'+
     U.card(d.comparison?'Equity curve vs saved strategy':'Equity curve vs Buy & Hold',U.chart(d.equity,{label:sym+' Equity Curve',reference:d.comparison?d.comparison.equity:d.benchmarkEquity}),d.comparison?'Strategy (green/red) vs Comparison (dashed)':'Strategy vs Buy & Hold (dashed) · '+d.source)+
     U.card('Underwater drawdown (%)',drawdownSvg(d.drawdownSeries),'Peak-to-trough capital decline over '+d.range.toUpperCase())+
    '</div>'+
    monthly(d.equity)+suiteHtml+
    cmpHtml+
    stressHtml+
    '<div data-trades-wrap>'+U.card('Closed trade log'+(d.trades?.length>60?' (latest 60 of '+d.trades.length+')':''),tradeRows.length?U.table(['Entry','Exit','Held','Entry ₹','Exit ₹','P&L','Return %'],tradeRows):U.empty('No closed trades in this evaluation window.'),ruleTitle)+'</div>'+
    U.note((d.executionBasis||'')+' '+(d.assumptions?.limitations||''));

   for(const btn of output.querySelectorAll('[data-bt-preset]')){
    btn.onclick=()=>{
     const [e,x]=btn.dataset.btPreset.split(':');
     if(form.elements.mode)form.elements.mode.value='preset';
     syncMode();
     form.elements.entry.value=e;
     form.elements.exit.value=x;
     runBacktest();
    };
   }
  }catch(e){
   if(!ctx.valid()||reqId!==btSequence)return;
   output.innerHTML=U.error(e);
  }
 };

 for(const btn of form.querySelectorAll('[data-bt-preset]')){
  btn.onclick=()=>{
   const [e,x]=btn.dataset.btPreset.split(':');
   if(form.elements.mode)form.elements.mode.value='preset';
   syncMode();
   form.elements.entry.value=e;
   form.elements.exit.value=x;
   runBacktest();
  };
 }
 form.onsubmit=e=>{e.preventDefault();runBacktest();};
 runBacktest();
}

function escHoldout(h){return h?'Out-of-sample (last 30%)':'Full sample';}
