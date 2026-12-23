const {csv,sectorKey,trail}=require('./rotation.cjs');
const sectors=require('../cloud/rotation-sectors.json');

const DAY=86400000, INDIA=19800000;
const holidays2026=new Set([
 '01-15','01-26','03-03','03-26','03-31','04-03','04-14','05-01',
 '05-28','06-26','09-14','10-02','10-20','11-10','11-24','12-25'
].map(day=>'2026-'+day));
// Fixed national weekday holidays for 2027+ until NSE publishes official circular.
const fixedHolidays=new Set(['01-26','08-15','10-02','12-25']);
// Official 2027 NSE holiday circular slot — populate dates ('YYYY-MM-DD') and add '2027' to VERIFIED_YEARS once NSE publishes.
const verified2027Holidays=new Set([]);
const tentative2027Holidays=new Set(['2027-03-26']); // Good Friday (fixed astronomical date)
const holidays=new Set([...holidays2026,...(verified2027Holidays.size?verified2027Holidays:tentative2027Holidays)]);
const specials=new Set(['2026-02-01','2026-11-08']);
const VERIFIED_YEARS=new Set(['2026',...(verified2027Holidays.size?['2027']:[])]);
const PROVISIONAL_2027_NOTICE='2027 NSE sessions are provisional (fixed national holidays + Good Friday) until NSE publishes the official 2027 circular.';
const isVerifiedYear=date=>VERIFIED_YEARS.has(String(date||'').slice(0,4));
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const format=ms=>new Date(ms).toISOString().slice(0,10);
const NIFTY=sectorKey('Nifty 50');
const amount=value=>String(value??'').trim()&&Number.isFinite(Number(value))?Number(value):null;
const positive=value=>Number.isFinite(value)&&value>0;
const nonnegative=value=>Number.isFinite(value)&&value>=0;
const ratio=(n,d)=>Number.isFinite(n)&&positive(d)?n/d:null;
const change=(last,first)=>positive(last)&&positive(first)?100*(last/first-1):null;
const mean=values=>values.length&&values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0)/values.length:null;
const offset=(date,days)=>format(Date.parse(date)+days*DAY);

function dateOf(value){
 const match=/^(\d{2})[-/]([A-Za-z]{3}|\d{2})[-/](\d{4})$/.exec(value||'');
 if(!match)return null;
 const month=/^\d/.test(match[2])?Number(match[2]):months.indexOf(match[2].toLowerCase())+1;
 const result=match[3]+'-'+String(month).padStart(2,'0')+'-'+match[1];
 const date=Date.parse(result);
 return Number.isFinite(date)&&format(date)===result?result:null;
}

function isSession(date){
 if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 if(holidays.has(date))return false;
 const mmdd=date.slice(5);
 if(!isVerifiedYear(date)&&fixedHolidays.has(mmdd))return false;
 const weekday=new Date(date+'T00:00:00Z').getUTCDay();
 return specials.has(date)||(weekday>0&&weekday<6);
}

function sessionDates(start,end){
 const dates=[];
 const endMs=Date.parse(end);
 for(let t=Date.parse(start);t<=endMs;t+=DAY){
  const date=format(t);
  if(isSession(date))dates.push(date);
 }
 return dates;
}

function lastExpected(now=Date.now()){
 const india=new Date(now+INDIA);
 const date=format(+india);
 const through=india.getUTCHours()>=(date==='2026-11-08'?21:18)?date:offset(date,-1);
 return sessionDates(offset(through,-21),through).at(-1)||null;
}

function reportDate(rows,column,expected){
 const dates=new Set(rows.map(row=>dateOf(row[column])));
 if(dates.size!==1||!dates.has(expected))throw Error('Report date does not match its filename.');
 if(!isSession(expected))throw Error('Date is not a valid NSE trading session.');
}

function setUnique(map,duplicates,key,value){
 if(duplicates.has(key))return;
 if(map.has(key)){duplicates.add(key);map.delete(key)}
 else map.set(key,value);
}

function parseFile(name,text){
 const indexMatch=/^ind_close_all_(\d{2})(\d{2})(\d{4})\.csv$/i.exec(name);
 const equityMatch=/^sec_bhavdata_full_(\d{2})(\d{2})(\d{4})\.csv$/i.exec(name);
 const match=indexMatch||equityMatch;
 if(!match){
  const targets=sectors.filter(s=>[s.csv,s.constituentsURL?.split('/').at(-1)].some(file=>file?.toLowerCase()===name.toLowerCase()));
  if(!targets.length)throw Error('Unsupported NSE report filename.');
  const members=csv(text,['SYMBOL']).map(row=>row.SYMBOL?.toUpperCase());
  if(!members.length||members.some(symbol=>!symbol)||new Set(members).size!==members.length)throw Error('Missing or duplicate constituent symbols.');
  return targets.map(s=>({kind:'members',key:s.id,name,rows:members}));
 }
 const date=match[3]+'-'+match[2]+'-'+match[1],duplicates=new Set(),rows=new Map();
 if(indexMatch){
  const data=csv(text,['INDEX NAME','INDEX DATE','CLOSING INDEX VALUE']);
  reportDate(data,'INDEX DATE',date);
  for(const row of data){
   const index=sectorKey(row['INDEX NAME']||''),close=amount(row['CLOSING INDEX VALUE']);
   if(index&&positive(close))setUnique(rows,duplicates,index,close);
  }
  if(!rows.has(NIFTY))throw Error('A unique, positive Nifty 50 close is required.');
 }else{
  const data=csv(text,['SYMBOL','SERIES','DATE1','PREV_CLOSE','HIGH_PRICE','LOW_PRICE','CLOSE_PRICE','TTL_TRD_QNTY','TURNOVER_LACS','DELIV_QTY']);
  reportDate(data,'DATE1',date);
  for(const row of data){
   if(!['EQ','RR'].includes(row.SERIES)||!row.SYMBOL)continue;
   const symbol=row.SYMBOL.toUpperCase(),close=amount(row.CLOSE_PRICE),high=amount(row.HIGH_PRICE),low=amount(row.LOW_PRICE);
   const prior=amount(row.PREV_CLOSE),volume=amount(row.TTL_TRD_QNTY),lakh=amount(row.TURNOVER_LACS),delivery=amount(row.DELIV_QTY);
   if(!positive(close))continue;
   setUnique(rows,duplicates,symbol,{
    close,return:change(close,prior),turnover:nonnegative(lakh)?lakh/100:null,
    volume:nonnegative(volume)?volume:null,
    delivery:nonnegative(delivery)&&nonnegative(volume)&&delivery<=volume?delivery:null,
    location:positive(low)&&high>=low&&close>=low&&close<=high?(high===low?0:(2*close-high-low)/(high-low)):null
   });
  }
  if(!rows.size)throw Error('No eligible EQ/RR close observations.');
 }
 return [{kind:indexMatch?'index':'equity',key:date,name,rows,rejected:duplicates.size}];
}

function series(records,kind){
 return new Map(records.filter(row=>row.kind===kind).map(row=>[row.key,row]));
}

function weeklyDates(sessions){
 const weeks=new Map();
 for(const date of sessions){
  const daysToSunday=(7-new Date(date).getUTCDay())%7;
  const sunday=offset(date,daysToSunday);
  const monday=offset(sunday,-6);
  if(sessionDates(monday,sunday).at(-1)===date)weeks.set(sunday,date);
 }
 return [...weeks.values()];
}

function periodReturn(dates,position,count,close){
 const window=dates.slice(Math.max(0,position-count),position+1);
 return window.length===count+1&&window.every(date=>positive(close(date)))?change(close(window.at(-1)),close(window[0])):null;
}

function totals(rows,field){
 return rows.length&&rows.every(row=>Number.isFinite(row?.[field]))?rows.reduce((sum,row)=>sum+row[field],0):null;
}

function pressure(rows){
 if(!rows.every(row=>Number.isFinite(row?.location)))return null;
 const turnover=totals(rows,'turnover');
 return positive(turnover)?100*rows.reduce((sum,row)=>sum+row.turnover*row.location,0)/turnover:null;
}

function activity(members,equity,dates,sectorReturn){
 const days=dates.slice(-21).map(date=>members.map(symbol=>equity.get(date)?.rows.get(symbol)));
 const latest=days.at(-1)||[],recent=days.slice(-5);
 const turnover=totals(latest,'turnover'),volume=totals(latest,'volume');
 const earlier=days.slice(0,-1);
 const baseline=field=>earlier.length===20?mean(earlier.map(day=>totals(day,field))):null;
 const trades=latest.filter(row=>Number.isFinite(row?.return)),up=trades.filter(row=>row.return>0).length,down=trades.filter(row=>row.return<0).length;
 const deliverable=latest.filter(row=>Number.isFinite(row?.delivery));
 const alignedHighLow=members.flatMap((_,i)=>{
  const closes=days.slice(-20).map(day=>day[i]?.close);
  return closes.length===20&&closes.every(positive)?[{high:closes.at(-1)===Math.max(...closes),low:closes.at(-1)===Math.min(...closes)}]:[];
 });
 const equityReturn=mean(trades.map(row=>row.return));
 return {turnover,fiveTurnover:recent.length===5?totals(recent.flat(),'turnover'):null,
  relativeTurnover:ratio(turnover,baseline('turnover')),relativeVolume:ratio(volume,baseline('volume')),
  delivery:ratio(totals(deliverable,'delivery'),totals(deliverable,'volume')),deliveryCoverage:deliverable.length,
  score:recent.length===5?pressure(recent.flat()):null,latestCoverage:latest.filter(Boolean).length,
  up,down,flat:trades.length-up-down,observed:trades.length,
  high:alignedHighLow.filter(row=>row.high).length,low:alignedHighLow.filter(row=>row.low).length,rangeCoverage:alignedHighLow.length,
  outperforming:Number.isFinite(sectorReturn)?trades.filter(row=>row.return>sectorReturn).length:null,
  equalWeighted:equityReturn,
  stocks:members.map((symbol,i)=>({symbol,turnover:latest[i]?.turnover??null,return:latest[i]?.return??null,
   score:recent.length===5?pressure(recent.map(day=>day[i])):null})).filter(row=>Number.isFinite(row.turnover))
 };
}

function transitions(points,dates,sectorClose,benchmarkClose){
 let sample=0,agreed=0;
 for(let i=1;i<points.length-1;i++){
  const before=points[i-1],current=points[i];
  if(!before||!current||[before.quadrant,current.quadrant].includes('Neutral')||before.quadrant===current.quadrant)continue;
  const next=change(sectorClose(dates[i+1]),sectorClose(dates[i]));
  const benchmark=change(benchmarkClose(dates[i+1]),benchmarkClose(dates[i]));
  if(!Number.isFinite(next)||!Number.isFinite(benchmark))continue;
  sample++;
  if(Math.sign(current.y-100)===Math.sign(next-benchmark))agreed++;
 }
 return {sample,agreed};
}

function build(records,now=Date.now()){
 const indices=series(records,'index'),equity=series(records,'equity'),membership=series(records,'members');
 const expected=lastExpected(now),calendar=expected?sessionDates('2026-01-01',expected):[];
 const latestDate=kind=>calendar.findLast(date=>kind.has(date))||null;
 const asOf=latestDate(indices),equityDate=latestDate(equity);
 const indexDates=calendar.filter(date=>date<=asOf),equityDates=calendar.filter(date=>date<=equityDate);
 const benchmarkClose=date=>indices.get(date)?.rows.get(NIFTY);
 const completedWeeks=weeklyDates(calendar),expectedWeek=completedWeeks.at(-1)||null;
 const lastWeek=completedWeeks.findLastIndex(date=>positive(benchmarkClose(date)));
 const weekly=completedWeeks.slice(0,lastWeek+1);
 const benchmark=new Map(weekly.map(date=>[date,benchmarkClose(date)]));
 const groups=sectors.map(sector=>{
  const key=sectorKey(sector.name),close=date=>indices.get(date)?.rows.get(key);
  const daily=(n,ago=0)=>periodReturn(indexDates,indexDates.length-1-ago,n,close);
  const excess=(n,ago=0)=>{
   const s=daily(n,ago),b=periodReturn(indexDates,indexDates.length-1-ago,n,benchmarkClose);
   return Number.isFinite(s)&&Number.isFinite(b)?s-b:null;
  };
  const members=membership.get(sector.id),sectorDaily=periodReturn(equityDates,equityDates.length-1,1,close);
  const participation=members&&equityDate?activity(members.rows,equity,equityDates,sectorDaily):null;
  const points=trail(weekly,new Map(weekly.map(date=>[date,close(date)])),benchmark);
  return {id:sector.id,name:sector.name,indexClose:close(asOf)??null,members:members?.rows.length??null,memberImportedAt:members?.importedAt??null,
   returns:Object.fromEntries([5,10,20,60].map(n=>[n,daily(n)])),relative:Object.fromEntries([5,10,20,60].map(n=>[n,excess(n)])),
   prior:{5:excess(5,5),20:excess(20,20)},sectorDaily,
   flowReturn:periodReturn(equityDates,equityDates.length-1,5,close),participation,
   points:points.slice(-9),latest:points.at(-1)||null,previous:points.at(-2)||null,transition:transitions(points,weekly,close,benchmarkClose),
   issue:points.at(-1)?null:'Missing aligned weekly closes or insufficient history'};
 });
 const metadata=(kind,observation,dates,reports,horizon)=>({
  kind,observation,expected:dates.at(-1)||null,
  coverage:dates.slice(-horizon).filter(date=>reports.has(date)).length,required:dates.slice(-horizon).length,
  missing:dates.slice(-horizon).filter(date=>!reports.has(date)),
  updatedAt:[...reports.values()].map(row=>row.importedAt).filter(Boolean).sort().at(-1)||null,
  duplicates:[...reports.values()].reduce((sum,row)=>sum+(row.rejected||0),0)
 });
 return {asOf,equityDate,expected,weeklyAsOf:weekly.at(-1)||null,expectedWeek,fiveDates:equityDates.slice(-5),groups,
  calendarSupported:isVerifiedYear(format(now+INDIA)),calendarProvisional:!isVerifiedYear(format(now+INDIA)),metadata:[
   metadata('Index closes',asOf,calendar,indices,61),metadata('Completed weekly index closes',weekly.at(-1)||null,completedWeeks,indices,22),
   metadata('Cash market and delivery',equityDate,calendar,equity,21)],
  benchmarkReturns:Object.fromEntries([5,10,20,60].map(n=>[n,periodReturn(indexDates,indexDates.length-1,n,benchmarkClose)])),
  memberCoverage:membership.size,membershipUpdatedAt:[...membership.values()].map(row=>row.importedAt).filter(Boolean).sort().at(-1)||null
 };
}

module.exports={activity,build,dateOf,holidays,isSession,isVerifiedYear,lastExpected,parseFile,periodReturn,PROVISIONAL_2027_NOTICE,sessionDates,specials,verified2027Holidays,weeklyDates};
