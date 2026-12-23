import * as D from '/data.js';
import * as U from '/ui.js';
import {sectorSnapshot} from '/flow-research.js';
import {snapshotLabel} from '/market-snapshot-label.js';

const views={tri:'Daily TRI',sectors:'All sector indices',stocks:'Selected stocks',leaders:'Top stocks by sector'};
const colors={Leading:'#168352',Weakening:'#ad6500',Improving:'#376cba',Lagging:'#be4653',Neutral:'#778390'};
const e=U.esc;
const delta=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?U.signedTone(a-b,'',2):'—';
const signed=(n,unit='')=>U.signedTone(n,unit,2);

function quadPill(q){
 const tone=q==='Leading'?'green':q==='Lagging'?'red':q==='Weakening'?'amber':'';
 return U.raw('<span class="pill '+tone+'">'+e(q||'Neutral')+'</span>');
}

function graph(rows,tail,focus,quadFilter='',allTrails=false){
 const indexed=rows.map((row,index)=>({row,index})).filter(({row})=>row.latest&&(!quadFilter||row.latest.quadrant===quadFilter));
 if(!indexed.length)return U.empty('No aligned rotation points to plot.');
 const activeIdx=focus===''?-1:Number(focus);
 const extent=Math.max(1.2,...indexed.flatMap(({row})=>row.points.slice(-tail).filter(Boolean).flatMap(p=>[Math.abs(p.x-100),Math.abs(p.y-100)])))*1.18;
 const centerX=400,centerY=245,half=185;
 const x=value=>centerX+(value-100)/extent*half;
 const y=value=>centerY-(value-100)/extent*half;
 const chart=[
  '<svg viewBox="118 35 508 452" role="img" aria-label="Relative rotation chart against the selected benchmark" style="display:block;width:100%;max-height:520px;color:var(--text,currentColor)">',
  ...[['Improving',215,60],['Leading',400,60],['Lagging',215,245],['Weakening',400,245]].map(([q,left,top])=>'<rect x="'+left+'" y="'+top+'" width="185" height="185" fill="'+colors[q]+'" fill-opacity=".11"/><text x="'+(left+10)+'" y="'+(top+20)+'" fill="'+colors[q]+'" font-size="12.5" font-weight="700">'+q+'</text>'),
  '<rect x="215" y="60" width="370" height="370" fill="none" stroke="currentColor" opacity=".2"/>',
  '<path d="M215 245H585 M400 60V430" stroke="currentColor" stroke-dasharray="4 4" opacity=".48"/>',
  '<text x="400" y="449" text-anchor="middle" fill="currentColor" opacity=".7" font-size="11.5">100</text>',
  '<text x="206" y="249" text-anchor="end" fill="currentColor" opacity=".7" font-size="11.5">100</text>',
  '<text x="400" y="476" text-anchor="middle" fill="currentColor" opacity=".8" font-size="13" font-weight="600">RS-Ratio (Relative Trend) →</text>',
  '<text x="142" y="245" text-anchor="middle" transform="rotate(-90 142 245)" fill="currentColor" opacity=".8" font-size="13" font-weight="600">RS-Momentum (Velocity) →</text>'
 ];

 const prioritized=[...indexed].sort((a,b)=>{
  if(a.index===activeIdx)return 1;
  if(b.index===activeIdx)return -1;
  const da=Math.hypot(a.row.latest.x-100,a.row.latest.y-100);
  const db=Math.hypot(b.row.latest.x-100,b.row.latest.y-100);
  return da-db;
 });
 for(const {row,index} of prioritized){
  const isFocused=activeIdx===index;
  const hasFocus=activeIdx>=0;
  const color=colors[row.latest.quadrant]||colors.Neutral;
  const points=row.points.slice(isFocused||allTrails||indexed.length<7?-tail:-1).filter(Boolean);
  const path=points.map((p,i)=>(i?'L':'M')+x(p.x).toFixed(2)+' '+y(p.y).toFixed(2)).join(' ');
  if(points.length>1){
   const a=points.at(-2),b=points.at(-1),angle=Math.atan2(y(b.y)-y(a.y),x(b.x)-x(a.x))*180/Math.PI;
   chart.push('<path d="M-11 -4L1 0L-11 4Z" transform="translate('+x(b.x)+' '+y(b.y)+') rotate('+angle+')" fill="'+color+'"/>');
  }
  const lineOp=isFocused?1:hasFocus?0.22:0.78;
  const dotOp=isFocused?1:hasFocus?0.42:0.95;
  chart.push('<g data-svg-focus="'+index+'" style="cursor:pointer">');
  chart.push('<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="'+(isFocused?2.8:1.55)+'" stroke-linecap="round" stroke-linejoin="round" opacity="'+lineOp+'"/>');
  for(let k=0;k<points.length;k++){
   const p=points[k],last=k===points.length-1;
   chart.push('<circle cx="'+x(p.x)+'" cy="'+y(p.y)+'" r="'+(last?(isFocused?6.5:4.4):isFocused?2.8:2)+'" fill="'+color+'" stroke="var(--ab-bg-surface,#fff)" stroke-width="'+(last?1.3:0)+'" opacity="'+(last?dotOp:lineOp*0.65)+'"><title>'+e(row.name+' | '+p.date+' | '+p.quadrant+' | RS Ratio '+U.num(p.x,2)+' / Mom '+U.num(p.y,2))+'</title></circle>');
  }
  chart.push('</g>');
 }

 // Non-overlapping smart labels across quadrants (prioritize focused + farthest from center)
 const placed=[];
 const labelOrder=[...indexed].sort((a,b)=>{
  if(a.index===activeIdx)return -1;
  if(b.index===activeIdx)return 1;
  return Math.hypot(b.row.latest.x-100,b.row.latest.y-100)-Math.hypot(a.row.latest.x-100,a.row.latest.y-100);
 });
 for(const {row,index} of labelOrder){
  const isFocused=activeIdx===index;
  if(!isFocused&&(activeIdx>=0||placed.length>=8))continue;
  const lx=x(row.latest.x),ly=y(row.latest.y),anchor=lx>490?'end':'start',dx=anchor==='end'?-8:8;
  const tx=lx+dx,ty=ly-6;
  const overlaps=!isFocused&&placed.some(p=>Math.abs(p.x-tx)<150&&Math.abs(p.y-ty)<23);
  if(overlaps)continue;
  placed.push({x:tx,y:ty});
  const color=colors[row.latest.quadrant]||colors.Neutral;
  const opacity=isFocused||activeIdx<0?1:0.55;
  chart.push('<text data-svg-focus="'+index+'" x="'+tx+'" y="'+ty+'" text-anchor="'+anchor+'" paint-order="stroke" stroke="var(--ab-bg-surface,#090B0F)" stroke-width="3" stroke-linejoin="round" fill="'+('currentColor')+'" opacity="'+opacity+'" font-size="'+(isFocused?16:13)+'" font-weight="'+(isFocused?700:600)+'" style="cursor:pointer">'+e(row.name.replace(/^Nifty /i,''))+'</text>');
 }
 return chart.join('')+'</svg>';
}

function results(host,data,excessByKey){
 const rows=data.daily?data.rows:[...data.rows].sort((a,b)=>(b.latest?.x??-Infinity)-(a.latest?.x??-Infinity)||a.name.localeCompare(b.name));
 const prevPt=row=>row.latest?row.points[row.points.findIndex(p=>p?.date===row.latest.date)-1]:null;
 const keyOf=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 if(!rows.some(x=>x.latest)){host.innerHTML='<details class="rotation-data"><summary>Rotation unavailable · See sector quotes below</summary><p>No aligned observations for this period.</p></details>';return}
 const basis=data.daily?(data.archive?'Archived · ':'')+data.asOf+' · '+rows.length+' sectors':data.archive?'Refresh unavailable · Archived NSE weekly rotation through '+data.asOf:data.snapshotAt?snapshotLabel(data.snapshotAt)+' · Provisional rotation · Completed weeks through '+(data.completedThrough||'—'):data.provisional?`Latest close ${data.asOf} (provisional week) · Completed weeks through ${data.completedThrough||'—'}`:
  `Completed weekly readings through ${data.asOf||'—'}`;

 const isStockMode=rows.some(r=>Boolean(r.symbol));
 const headers=data.daily?['Sector','Quadrant','Score','RS Ratio','Momentum','5d pp','21d pp','63d pp','Open']:isStockMode
  ?['Instrument','Quadrant','Previous','RS Ratio','RS Mom','Δ Ratio','Δ Mom','Charts']
  :['Sector','Quadrant','Previous','RS Ratio','RS Mom','5S vs Nifty','20S vs Nifty'];

 const totals=['Leading','Improving','Weakening','Lagging'].map(name=>[name,rows.filter(r=>r.latest?.quadrant===name).length]);
 let quadFilter='';
 host.innerHTML='<div class="rotation-summary"><p>'+e(basis)+' · '+e(data.benchmark)+'</p><div role="group" aria-label="Filter by quadrant">'+totals.map(([name,count])=>'<button type="button" class="rot-quad-chip" data-quad-filter="'+name+'" aria-pressed="false" style="--quadrant:'+colors[name]+'"><strong>'+count+'</strong><span>'+name+'</span></button>').join('')+'</div></div>'+
  '<div class="rotation-dashboard"><section class="card rotation-plot"><header><h2>Relative rotation</h2><div class="actions"><label>Tail<select id="rotation-tail">'+(data.daily?'<option value="5">5 sessions</option>':'<option value="5">5W</option><option value="9">9W</option>')+'</select></label>'+
  '<label>Focus<select id="rotation-focus"><option value="">All series</option>'+rows.map((r,i)=>r.latest?'<option value="'+i+'">'+e(r.sector?r.name+' ('+r.sector+')':r.name)+'</option>':'').join('')+'</select></label></div>'+
  '</header><div class="rotation-help"><label><input type="checkbox" data-trails '+(data.daily?'checked':'')+'> All trails</label> · Select a sector to isolate its trail.</div><div id="rotation-graph"></div></section><section class="card rotation-rank"><header><h2>Sector RS Ranking</h2><span>Ratio · Mom</span></header><div>'+rows.map((r,i)=>r.latest?'<button type="button" data-focus-row="'+i+'" data-row-quad="'+e(r.latest.quadrant)+'" aria-pressed="false"><span>'+e(r.name.replace(/^Nifty /i,''))+'<small style="--quadrant:'+(colors[r.latest.quadrant]||colors.Neutral)+'">'+e(r.latest.quadrant)+'</small></span><b>'+U.num(r.latest.x,2)+'<small>'+U.num(r.latest.y,2)+'</small></b></button>':'').join('')+'</div></section></div>'+
  '<details class="rotation-data" open><summary>Full Rotation Readings Matrix</summary>'+U.card('Rotation Matrix',U.table(headers,rows.map((r,i)=>{
   const p=r.latest,prior=prevPt(r);
   const shifted=prior&&p&&prior.quadrant!==p.quadrant;
   const name=r.name+(r.sector?' · '+r.sector:'');
   const nameCell=p?U.raw('<button class="quiet" data-focus-row="'+i+'">'+e(name)+'</button>'):name;
   const prevCell=prior?(shifted?U.raw('<strong>'+e(prior.quadrant)+' →</strong>'):prior.quadrant):'—';
   if(data.daily)return [nameCell,quadPill(p.quadrant),U.num(r.score,2),U.num(p.x,2),U.num(p.y,2),...r.excess.map(x=>signed(x,' pp')),U.raw('<a href="#exchange-of-hands?sector='+e(r.id)+'">Deals</a>')];
   if(isStockMode){
    return [nameCell,p?quadPill(p.quadrant):(r.issue||'Unavailable'),prevCell,U.num(p?.x,2),U.num(p?.y,2),delta(p?.x,prior?.x),delta(p?.y,prior?.y),
     U.raw('<a href="#technicals?'+e(new URLSearchParams({symbol:r.symbol}))+'">Chart</a> · <a href="#fundamentals?'+e(new URLSearchParams({symbol:r.symbol}))+'">Financials</a>')];
   }
   const ex=excessByKey?.get(keyOf(r.name));
   return [nameCell,p?quadPill(p.quadrant):(r.issue||'Unavailable'),prevCell,U.num(p?.x,2),U.num(p?.y,2),
    ex?signed(ex.short,' pp'):'—',ex?signed(ex.long,' pp'):'—'];
  })))+'</details>'+
  '<details class="pad"><summary>Method &amp; quadrant definitions</summary><p>RS Ratio = 100 × (instrument ÷ benchmark) ÷ trailing 10-'+(data.daily?'session':'week')+' mean. Score averages ratio and momentum. Independent calculation, not official JdK values. RS Momentum = 100 × current RS Ratio ÷ RS Ratio 4 periods ago. Above 100 on both = Leading; Ratio &gt; 100 &amp; Mom &lt; 100 = Weakening; both &lt; 100 = Lagging; Ratio &lt; 100 &amp; Mom &gt; 100 = Improving. '+(data.sourceURL?U.link('NSE Index Close CSV',data.sourceURL).html:'')+'</p></details>';

 const focus=host.querySelector('#rotation-focus'),tail=host.querySelector('#rotation-tail');
 const list=host.querySelectorAll('[data-focus-row]');
 const quadBtns=host.querySelectorAll('[data-quad-filter]');
 const dates=[...new Set(rows.flatMap(r=>r.points.map(p=>p?.date).filter(Boolean)))].sort()
 const rail=document.createElement('div')
 rail.className='rr-replay'
 rail.innerHTML='<button type="button">Play</button><input type="range" aria-label="Rotation history" min="0" max="'+(dates.length-1)+'" value="'+(dates.length-1)+'"><output></output><button type="button">Latest</button>'
 if(dates.length>1)host.querySelector('#rotation-graph').before(rail)
 const life=document.createElement('details')
 life.className='sg-panel'
 life.innerHTML='<summary>Sector lifecycle · transitions</summary><div></div>'
 const chart=host.querySelector('#rotation-graph')
 chart.after(life)
 const range=rail.querySelector('input'),play=rail.firstChild
 let timer,lastDrawKey=''
 function stop(){clearInterval(timer);timer=null;play.textContent='Play'}
 range.oninput=()=>{stop();draw()}
 rail.lastChild.onclick=()=>{stop();range.value=range.max;draw()}
 play.onclick=()=>{
  if(timer)return stop()
  if(range.value===range.max)range.value='0'
  play.textContent='Pause';draw()
  timer=setInterval(()=>{
    if(!rail.isConnected||document.hidden||range.value===range.max)return stop()
    range.stepUp();draw()
    if(range.value===range.max)stop()
  },800)
 }
 const draw=()=>{
  const g=host.querySelector('#rotation-graph');
  const at=dates[Number(range.value)],live=range.value===range.max
  const drawKey=[at,tail.value,focus.value,quadFilter,host.querySelector('[data-trails]').checked].join('|');
  if(drawKey===lastDrawKey)return;
  lastDrawKey=drawKey;
  rail.querySelector('output').textContent=at||''
  const frame=live?rows:rows.map(r=>{
    const points=r.points.filter(p=>p&&p.date<=at)
    return {...r,points,latest:points.at(-1)?.date===at?points.at(-1):null}
  })
  host.querySelector('.rotation-rank h2').textContent=live?'Sector RS Ranking':'Latest ranking · graph in replay'
  host.querySelector('.rotation-summary p').textContent=live?basis+' · '+data.benchmark:'Chart replay · '+at+' · Counts and tables show the latest snapshot'
  life.lastChild.innerHTML='<p>'+e(at||'Latest')+' · Select a transition to isolate its trail</p>'+frame.map(r=>{
   const end=r.latest,q=end?.quadrant
   if(!q)return ''
   let n=0
   for(const p of [...r.points].reverse()){if(p?.quadrant!==q)break;n++}
   const before=r.points.at(-n-1)?.quadrant
   return '<button class="ev-line" style="width:100%;flex-wrap:wrap" data-life="'+e(r.name)+'"><strong>'+e(r.name)+'</strong><span>'+e((before?before+' → ':'')+q)+' · '+n+(data.daily?' sessions':' weeks')+'</span></button>'
  }).join('')
  life.lastChild.onclick=ev=>{const b=ev.target.closest('[data-life]');if(b){const opt=[...focus.options].find(x=>x.value!==''&&rows[+x.value]?.name===b.dataset.life);if(opt){focus.value=opt.value;draw()}}}
  g.innerHTML=graph(frame,Number(tail.value),focus.value,quadFilter,host.querySelector('[data-trails]').checked);
  for(const node of g.querySelectorAll('[data-svg-focus]')){
   node.onclick=()=>{focus.value=focus.value===node.dataset.svgFocus?'':node.dataset.svgFocus;draw();};
  }
  for(const entry of list){
   entry.setAttribute('aria-pressed',String(entry.dataset.focusRow===focus.value));
   if(entry.dataset.rowQuad)entry.hidden=Boolean(quadFilter&&entry.dataset.rowQuad!==quadFilter);
  }
  for(const qb of quadBtns)qb.setAttribute('aria-pressed',String(qb.dataset.quadFilter===quadFilter));
 };
 for(const qb of quadBtns)qb.onclick=()=>{
  quadFilter=quadFilter===qb.dataset.quadFilter?'':qb.dataset.quadFilter;
  focus.value='';
  draw();
 };
 focus.onchange=draw;
 tail.onchange=draw;
 host.querySelector('[data-trails]').onchange=draw;
 for(const button of list)button.onclick=()=>{
  focus.value=focus.value===button.dataset.focusRow?'':button.dataset.focusRow;draw();
  if(matchMedia('(max-width:740px)').matches)host.querySelector('.rotation-plot').scrollIntoView({block:'start'});
 };
 draw();
}

export async function desk(ctx){
 let mode='sectors',catalog=null,request=0,lastAt=null,refreshing=false;
 const state={symbols:'RELIANCE,TCS,INFY,HDFCBANK',sectors:['nifty-it','nifty-bank'],count:'3',stockBenchmark:'nifty50',leaderBenchmark:'nifty50',period:'latest'};
 ctx.root.innerHTML=U.head('Sector Rotation','Compare relative strength and momentum across NSE sectors and stocks.')+
  '<div class="rotation-query"><nav class="report-tabs" aria-label="Rotation views">'+Object.entries(views).map(([id,label])=>'<button data-rotation-view="'+id+'">'+label+'</button>').join('')+'</nav><div id="rotation-controls"></div></div>'+
  '<div id="rotation-results" aria-live="polite"></div><section class="section" data-live-sectors></section>';
 sectorSnapshot(ctx.root.querySelector('[data-live-sectors]'),ctx);
 const controls=ctx.root.querySelector('#rotation-controls'),output=ctx.root.querySelector('#rotation-results');
 const keyOf=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

 function readSettings(form){
  const values=new FormData(form);
  if(mode==='sectors')state.period=values.get('period')==='completed'?'completed':'latest';
  if(mode==='stocks'){state.symbols=String(values.get('symbols'));state.stockBenchmark=String(values.get('benchmark'));}
  if(mode==='leaders'){state.sectors=values.getAll('sectors');state.count=String(values.get('count'));state.leaderBenchmark=String(values.get('benchmark'));}
 }

 async function run(quiet=false){
  const id=++request;
  if(!quiet)output.innerHTML=U.loading('Loading rotation quadrant…');
  const params=new URLSearchParams({mode,symbols:state.symbols,sectors:state.sectors.join(','),count:state.count,benchmark:mode==='stocks'?state.stockBenchmark:mode==='leaders'?state.leaderBenchmark:'nifty50'});
  try{
   if(mode==='tri'){
    const daily=await D.api('rotation-tri');
    if(ctx.valid()&&id===request)results(output,daily,null);
    return;
   }
   if(mode==='sectors'){
    const wantsLatest=state.period!=='completed';
    const [rotRes,rankRes]=await Promise.allSettled([
     D.api('rotation?mode=public-weekly&period='+(wantsLatest?'latest':'completed')).catch(async err=>{
      if(!ctx.valid())throw err;
      const res=await fetch('/history/weekly-sector-20261211.json');
      if(!res.ok)throw err;
      return {...await res.json(),archive:true};
     }),
     D.api('sector-performance?view=ranking')
    ]);
    if(!ctx.valid()||id!==request)return;
    if(rotRes.status!=='fulfilled')throw rotRes.reason;
    const excessByKey=new Map((rotRes.value.archive?[]:rankRes.value?.rows||[]).map(r=>[keyOf(r.name),r]));
    const timestamp=rotRes.value.snapshotAt||rotRes.value.asOf;
    const available=rotRes.value.rows?.some(x=>x.latest)
    if(quiet&&!available&&output.querySelector('#rotation-graph svg'))return
    if(!quiet||timestamp!==lastAt||available&&!output.querySelector('#rotation-graph svg')){
     if(quiet&&lastAt&&typeof lastAt==='number'&&typeof timestamp==='number'&&timestamp<lastAt)return;
     const focus=output.querySelector('#rotation-focus')?.selectedOptions[0]?.textContent;
     const tail=output.querySelector('#rotation-tail')?.value;
     const expanded=output.querySelector('.rotation-data')?.open;
     const trails=output.querySelector('[data-trails]')?.checked;
     results(output,rotRes.value,excessByKey);
     if(trails)output.querySelector('[data-trails]').checked=true;
     if(focus){
      const select=output.querySelector('#rotation-focus');
      const option=[...select.options].find(row=>row.textContent===focus);
      if(option)select.value=option.value;
     }
     if(tail){
      const control=output.querySelector('#rotation-tail');
      control.value=tail;
      control.dispatchEvent(new Event('change'));
     }
     if(expanded)output.querySelector('.rotation-data').open=true;
     lastAt=timestamp;
    }
    return;
   }
   const data=await D.api('rotation?'+params);
   if(!ctx.valid()||id!==request)return;
   results(output,data,null);
  }catch(err){if(ctx.valid()&&id===request&&(!quiet||!output.querySelector('details')))output.innerHTML=U.error(err);}
 }

 async function open(next){
  mode=next;
  const id=++request;
  output.innerHTML='';
  ctx.root.querySelectorAll('[data-rotation-view]').forEach(b=>{b.classList.toggle('active',b.dataset.rotationView===mode);b.setAttribute('aria-pressed',String(b.dataset.rotationView===mode));});
  if(mode==='tri'){controls.innerHTML='';await run();return}
  if(mode!=='sectors'&&!catalog){
   controls.innerHTML=U.loading('Loading NSE sector list…');
   try{const data=await D.api('rotation?mode=catalog');if(!ctx.valid()||id!==request)return;catalog=data.sectors;}
   catch(err){if(ctx.valid()&&id===request)controls.innerHTML=U.error(err);return;}
  }
  const benchmark=mode==='sectors'?'':'<label>Benchmark<select name="benchmark"><option value="nifty50">Nifty 50</option>'+
   (mode==='stocks'?catalog.map(sector=>'<option value="'+e(sector.id)+'" '+(sector.id===state.stockBenchmark?'selected':'')+'>'+e(sector.name)+'</option>').join(''):
    '<option value="own-sector" '+(state.leaderBenchmark==='own-sector'?'selected':'')+'>Each stock’s sector index</option>')+'</select></label>';
  controls.innerHTML='<form class="pad actions" id="rotation-form">'+(mode==='sectors'?'<label>Basis <select name="period"><option value="latest">Intraday / latest session</option><option value="completed" '+(state.period==='completed'?'selected':'')+'>Completed weeks</option></select></label>':mode==='stocks'?'<label>NSE symbols<input name="symbols" required maxlength="500" value="'+e(state.symbols)+'"></label><button type="button" id="rotation-watchlist">Use watchlist</button>':
   mode==='leaders'?'<label>Select up to 3 sectors<select name="sectors" multiple required size="5">'+catalog.map(s=>'<option value="'+e(s.id)+'" '+(state.sectors.includes(s.id)?'selected':'')+'>'+e(s.name)+'</option>').join('')+'</select></label><label>Top per sector<select name="count">'+[1,2,3,4,5].map(n=>'<option '+(String(n)===state.count?'selected':'')+'>'+n+'</option>').join('')+'</select></label>':'')+
   benchmark+(mode==='sectors'?'':'<button class="primary">Update map</button>')+'</form>';
  const form=controls.querySelector('form');
  if(form.elements.period)form.elements.period.onchange=()=>{readSettings(form);run();};
  const watch=controls.querySelector('#rotation-watchlist');
  if(watch)watch.onclick=()=>{form.elements.symbols.value=(D.workspace.watchlist||[]).slice(0,15).join(',');};
  form.onsubmit=ev=>{ev.preventDefault();readSettings(form);run();};
  await run();
 }
 ctx.root.querySelectorAll('[data-rotation-view]').forEach(b=>b.onclick=()=>open(b.dataset.rotationView));
 async function refresh(){
  const cursor=output.querySelector('.rr-replay input')
  if(cursor&&cursor.value!==cursor.max)return
  if(refreshing||!ctx.valid()||document.hidden||mode!=='sectors'||state.period!=='latest'||!output.querySelector('details'))return;
  refreshing=true;
  try{await run(true);}finally{refreshing=false;}
 }
 const timer=setInterval(refresh,30000);
 document.addEventListener('visibilitychange',refresh);
 ctx.cleanup(()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);});
 const requested=ctx.params?.get('view');
 return open(Object.hasOwn(views,requested)?requested:'tri');
}
