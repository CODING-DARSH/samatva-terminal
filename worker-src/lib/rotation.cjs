const sectors = require('../cloud/rotation-sectors.json');
const DAY = 86400000;
const NSE = 'https://nsearchives.nseindia.com';
const csvFields = /(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g;
const split = line => [...line.matchAll(csvFields)].map(m => (m[1]?.replace(/""/g, '"') ?? m[2]).trim());
const key = value => value.toUpperCase().replace(/&/g, 'AND').replace(/[^A-Z0-9]/g, '');
const sectorKey = value => key(value).replace(/INDEX$/, '');
const indiaDate = (ms = Date.now()) => new Date(ms + 19800000).toISOString().slice(0, 10);
const stamp = date => date.split('-').reverse().join('');
const positive = value => Number.isFinite(value) && value > 0;

function csv(text, required){
  const [header, ...lines] = text.trim().replace(/^\uFEFF/, '').split(/\r?\n/);
  const columns = split(header).map(x=>x.toUpperCase());
  const colIdx = required.map(name=>columns.indexOf(name));
  if(colIdx.some(i=>i<0))throw Error('Unexpected NSE report format.');
  const rows = [];
  for(let r=0;r<lines.length;r++){
    const line = lines[r];
    if(!line)continue;
    const values = line.indexOf('"')>=0 ? split(line) : line.split(',');
    const obj = {};
    for(let j=0;j<required.length;j++){
      const raw = values[colIdx[j]];
      obj[required[j]] = raw==null ? '' : raw.trim();
    }
    rows.push(obj);
  }
  return rows;
}

function fridayDates(now=Date.now()){
  const local=new Date(now+19800000);
  const midnight=Date.parse(indiaDate(now));
  const days=(local.getUTCDay()+2)%7 || (local.getUTCHours()<18?7:0);
  return Array.from({length:22},(_,i)=>new Date(midnight-(days+7*(21-i))*DAY).toISOString().slice(0,10));
}

function trail(dates, instrument, benchmark){
  const relatives=dates.map(date=>positive(instrument.get(date))&&positive(benchmark.get(date))?instrument.get(date)/benchmark.get(date):null);
  const strength=relatives.map((value,i)=>{
    const window=relatives.slice(Math.max(0,i-9),i+1);
    return window.length===10&&window.every(positive)?100*value/(window.reduce((a,b)=>a+b,0)/10):null;
  });
  return dates.map((date,i)=>{
    const previous=strength[i-4];
    if(!positive(strength[i])||!positive(previous))return null;
    const x=strength[i],y=100*x/previous;
    const rs=Math.abs(x-100)<1e-9?0:Math.sign(x-100);
    const momentum=Math.abs(y-100)<1e-9?0:Math.sign(y-100);
    return {date,x,y,quadrant:!rs||!momentum?'Neutral':rs>0?(momentum>0?'Leading':'Weakening'):(momentum>0?'Improving':'Lagging')};
  });
}

async function batches(items,fn){
  const result=[];
  for(let i=0;i<items.length;i+=6)result.push(...await Promise.all(items.slice(i,i+6).map(fn)));
  return result;
}
function bad(message){throw Object.assign(Error(message),{status:400});}

function create(P,Public,Symbols,indexSnapshot){
  const isEdge=typeof caches!=='undefined'&&Boolean(caches?.default);
  const load=(url,fields)=>P.cached('rotation:'+url,async()=>csv((await P.fetchRaw(url,{timeout:4500})).body,fields),86400000);
  const report=async (friday,allowFallback=true)=>{
    for(const date of (allowFallback?[friday,new Date(Date.parse(friday)-DAY).toISOString().slice(0,10)]:[friday])){
      const url=NSE+'/content/indices/ind_close_all_'+stamp(date)+'.csv';
      try{
        const rows=await load(url,['INDEX NAME','CLOSING INDEX VALUE']);
        return {date,url,values:new Map(rows.map(r=>[sectorKey(r['INDEX NAME']),Number(r['CLOSING INDEX VALUE'])]))};
      }catch{}
    }
    return {date:friday,values:new Map()};
  };
  async function turnover(){
    for(let i=0;i<7;i++){
      const ms=Date.now()-i*DAY,day=new Date(ms+19800000),date=indiaDate(ms);
      if([0,6].includes(day.getUTCDay())||(!i&&day.getUTCHours()<18))continue;
      const url='https://archives.nseindia.com/products/content/sec_bhavdata_full_'+stamp(date)+'.csv';
      try{
        const rows=await load(url,['SYMBOL','SERIES','TURNOVER_LACS']);
        return {date,url,values:new Map(rows.filter(r=>r.SERIES==='EQ').map(r=>[r.SYMBOL,Number(r.TURNOVER_LACS)]))};
      }catch{}
    }
    throw Error('No recent NSE traded-value report is available.');
  }
  const names=value=>[...new Set((value||'').split(',').map(s=>s.trim()).filter(Boolean))];
  const prices=history=>new Map(history.bars.map(bar=>[indiaDate(bar.t),bar.c]));
  function pack(items,dates,benchmark,extra={}){
    const asOf=dates.findLast(d=>positive(benchmark.get(d)))||null;
    return {benchmark:'Nifty 50',asOf,rows:items.map(item=>{
      const points=item.prices?trail(dates,item.prices,benchmark).slice(-9):[];
      const {prices:_, ...metadata}=item;
      const latest=points.find(p=>p?.date===asOf)||null;
      return {...metadata,points,latest,issue:item.issue||(!latest?'Insufficient aligned weekly closes':null)};
    }),...extra};
  }
  const weeklyReports=(weeks,allowFallback=true)=>P.cached('rotation:weeks:'+weeks.length+':'+allowFallback+':'+weeks.at(-1),async()=>{
    const cacheUrl='https://equora-edge-cache.internal/rot-weeks-v6/'+weeks.length+':'+allowFallback+':'+weeks.at(-1);
    if(isEdge){
      try{
        const hit=await caches.default.match(cacheUrl);
        if(hit){
          const raw=await hit.json();
          if(Array.isArray(raw)&&raw.length===weeks.length&&raw.every(r=>Array.isArray(r.entries)&&r.entries.length)){
            return raw.map(r=>({date:r.date,url:r.url,values:new Map(r.entries)}));
          }
        }
      }catch{}
    }
    const res=await batches(weeks,date=>report(date,allowFallback));
    const usable=res.filter(r=>r.values&&r.values.size>0).length;
    if(isEdge&&usable===weeks.length){
      try{
        const ser=res.map(r=>({date:r.date,url:r.url||null,entries:[...r.values.entries()]}));
        await caches.default.put(cacheUrl,new Response(JSON.stringify(ser),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=43200'}}));
      }catch{}
    }
    return res;
  },900000);
  const indexSeries=(reports,name)=>new Map(reports.map(r=>[r.date,r.values.get(sectorKey(name))]));
  async function run(params){
    const mode=params.get('mode')||'sectors';
    if(mode==='catalog')return {sectors};
    const weeks=fridayDates().slice(-18);
    if(mode==='public-weekly'){
      const requestedLatest=params.get('period')==='latest';
      return P.cached('rotation:public-weekly:'+requestedLatest+':'+indiaDate(),async()=>{
        const [completed,snapshot]=await Promise.all([
          weeklyReports(weeks,true),
          requestedLatest&&indexSnapshot?indexSnapshot().catch(()=>null):null,
        ]);
        const lastWeek=completed.findLast(r=>positive(r.values.get(sectorKey('Nifty 50'))));
        const lastScheduled=weeks.at(-1);
        const now=new Date(Date.now()+19800000);
        const cutoff=Date.parse(indiaDate())-(now.getUTCHours()*60+now.getUTCMinutes()<930?DAY:0);
        const currentDates=[];
        for(let day=cutoff;requestedLatest&&day>Date.parse(lastScheduled)&&currentDates.length<5;day-=DAY){
          const weekday=new Date(day).getUTCDay();
          if(weekday>0&&weekday<6)currentDates.push(new Date(day).toISOString().slice(0,10));
        }
        const latest=(await Promise.all(currentDates.map(date=>report(date,false))))
          .find(r=>positive(r.values.get(sectorKey('Nifty 50'))));
        const reported=latest||lastWeek;
        const marketMinute=snapshot?Math.floor((snapshot.at+19800000)/60000)%1440:0;
        const snapshotDate=snapshot?indiaDate(snapshot.at):null;
        const liveValues=new Map((snapshot?.quotes||[]).map(row=>[sectorKey(row.name),row.price]));
        const live=snapshotDate===indiaDate()&&snapshotDate>(reported?.date||'')&&marketMinute>=555&&
          positive(liveValues.get(sectorKey('Nifty 50')))
          ?{date:snapshotDate,values:liveValues,url:'https://www.nseindia.in/market-data/live-market-indices'}:null;
        const current=live||latest;
        const reports=current?[...completed,current]:completed;
        const dates=reports.map(r=>r.date),benchmark=indexSeries(reports,'Nifty 50');
        let result=pack(sectors.map(s=>({name:s.name,prices:indexSeries(reports,s.name)})),dates,benchmark,{
          provisional:Boolean(current),snapshotAt:live?snapshot.at:null,completedThrough:lastWeek?.date||null,requestedLatest,
          source:live?'NSE intraday index snapshot and weekly closing reports':'NSE index closing reports',sourceURL:(current||lastWeek)?.url});
        if(!result.rows.some(r=>r.latest)&&completed.length){
          const compDates=completed.map(r=>r.date),compBench=indexSeries(completed,'Nifty 50');
          result=pack(sectors.map(s=>({name:s.name,prices:indexSeries(completed,s.name)})),compDates,compBench,{
            provisional:false,snapshotAt:null,completedThrough:lastWeek?.date||null,requestedLatest,
            source:'NSE weekly closing reports',sourceURL:lastWeek?.url});
        }
        if(!result.rows.some(r=>r.latest))throw Error('NSE sector rotation data temporarily unavailable.');
        return result;
      },requestedLatest?25000:120000);
    }
    if(mode==='sectors')return {private:true,benchmark:'Nifty 50'};
    let items,ranking=null,omissions=[];
    if(mode==='stocks'){
      const selected=names(params.get('symbols'));
      if(!selected.length||selected.length>15)bad('Enter 1 to 15 NSE stocks.');
      items=[...new Set(selected.map(s=>Symbols.resolve(s)))].map(symbol=>({symbol,name:symbol}));
    }else if(mode==='leaders'){
      const chosen=names(params.get('sectors'));
      const count=Number(params.get('count')||3);
      if(!chosen.length||chosen.length>3||!Number.isInteger(count)||count<1||count>5)bad('Choose 1 to 3 sectors and up to 5 stocks per sector.');
      const selected=chosen.map(id=>sectors.find(s=>s.id===id));
      if(selected.some(s=>!s))bad('Select listed sector indices.');
      const t=await turnover();
      ranking={date:t.date,url:t.url,method:'NSE traded value (INR lakh), latest available session'};
      const groups=await Promise.all(selected.map(async s=>{
        const sourceURL=s.constituentsURL||NSE+'/content/indices/'+s.csv;
        try{
          const members=await load(sourceURL,['SYMBOL']);
          const ranked=[...new Set(members.map(r=>r.SYMBOL))].filter(symbol=>positive(t.values.get(symbol))).sort((a,b)=>t.values.get(b)-t.values.get(a)||a.localeCompare(b)).slice(0,count);
          if(ranked.length<count)omissions.push(s.name+': '+ranked.length+' members have usable traded value.');
          return ranked.map((symbol,i)=>({symbol,name:symbol,sector:s.name,rank:i+1,turnover:t.values.get(symbol),sourceURL}));
        }catch{omissions.push(s.name+': constituent file unavailable.');return [];}
      }));
      items=groups.flat();
    }else bad('Unknown rotation view.');
    const choice=params.get('benchmark')||'nifty50';
    const ownSector=mode==='leaders'&&choice==='own-sector';
    const selectedBenchmark=mode==='stocks'&&sectors.find(s=>s.id===choice);
    if(choice!=='nifty50'&&!ownSector&&!selectedBenchmark)bad('Choose a supported benchmark.');
    if(ownSector||selectedBenchmark){
      const reports=await weeklyReports(weeks.slice(-20),false);
      const gaps=reports.flatMap((entry,index)=>entry.url?[]:[index]).slice(-4);
      const fallbacks=await batches(gaps,index=>report(new Date(Date.parse(reports[index].date)-DAY).toISOString().slice(0,10),false));
      const aligned=reports.map((entry,index)=>{
        const fallback=fallbacks[gaps.indexOf(index)];
        return fallback?.url?fallback:entry;
      });
      const dates=aligned.map(r=>r.date);
      const histories=await stockHistories(items);
      const groups=ownSector?[...new Set(items.map(item=>item.sector))]:[selectedBenchmark.name];
      const output=groups.map(name=>{
        const group=ownSector?items.filter(item=>item.sector===name):items;
        const members=group.map(item=>({...item,...histories.get(item.symbol),benchmark:name}));
        return pack(members,dates,indexSeries(aligned,name));
      });
      return {benchmark:ownSector?'Each stock against its own sector':selectedBenchmark.name,
        asOf:output.map(g=>g.asOf).filter(Boolean).sort().at(-1)||null,
        rows:output.flatMap(g=>g.rows.map(row=>({...row,asOf:g.asOf}))),ranking,omissions,
        source:'NSE index closes and Yahoo Finance stock closes',
        sourceURL:aligned.findLast(r=>r.url)?.url,maxTail:5};
    }
    const benchmark=prices(await Public.history('NIFTY','1y'));
    const dates=weeks.map(week=>[0,1,2,3,4].map(i=>new Date(Date.parse(week)-i*DAY).toISOString().slice(0,10)).find(d=>benchmark.has(d))||week);
    const histories=await stockHistories(items);
    return pack(items.map(item=>({...item,...histories.get(item.symbol)})),dates,benchmark,{ranking,omissions,source:'Yahoo Finance public daily closes'});
  }
  async function stockHistories(items){
    return new Map(await batches([...new Set(items.map(i=>i.symbol))],async symbol=>{
      try{return [symbol,{prices:prices(await Public.history(symbol,'1y'))}];}
      catch{return [symbol,{issue:'Price history unavailable'}];}
    }));
  }
  return {run};
}
module.exports={create,trail,fridayDates,sectorKey,csv};
