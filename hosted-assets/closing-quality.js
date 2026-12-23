// A session label is a calendar date in India, not the time a report was fetched.
export function closedSession(date,now=Date.now()){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 const t=Date.parse(date+'T15:30:00+05:30');
 return Number.isFinite(t)&&t<=now&&new Date(t).toISOString().slice(0,10)===date;
}
function unique(rows){
 const symbols=new Set();
 return rows.every(r=>{
  const key=typeof r?.symbol==='string'?r.symbol.trim().toUpperCase():'';
  if(!key||key!==r.symbol||symbols.has(key))return false;
  symbols.add(key);return true;
 });
}
export function scanIssue(scan,prior=null,now=Date.now()){
 if(scan?.available===false||!closedSession(scan?.date,now)||!closedSession(scan.expectedDate,now)||scan.date>scan.expectedDate||
    !Array.isArray(scan.rows)||!scan.rows.length)return 'Missing or invalid NSE closing session.';
 if(scan.stale||scan.archive)return 'NSE scan is cached or archived.';
 if(scan.qualifiedCount!=null&&scan.qualifiedCount!==scan.rows.length||
    scan.universeTotal!=null&&(!Number.isInteger(scan.universeTotal)||scan.universeTotal<scan.rows.length))return 'NSE coverage totals do not reconcile.';
 if(scan.baselineMinimum!=null&&(!Number.isInteger(scan.baselineMinimum)||!Number.isInteger(scan.baselineSessions)||scan.baselineSessions<scan.baselineMinimum))return 'Insufficient NSE baseline coverage.';
 if(['sectors','fpiSectors'].some(key=>scan[key]!=null&&(!Array.isArray(scan[key])||scan[key].some(x=>!x||typeof x!=='object'))))return 'Invalid sector coverage.';
 if(!unique(scan.rows))return 'Duplicate or missing NSE symbols.';
 if(scan.rows.some(row=>['short','swing'].some(h=>{
  const side=row[h+'Bias'],points=row[h+'Score'];
  return side!=null&&(!['BULLISH','BEARISH','NEUTRAL'].includes(side)||
   side==='BULLISH'&&!(points>0)||side==='BEARISH'&&!(points<0));
 })))return 'NSE direction and signed points disagree.';
 if(scan.rows.some(row=>['shortReasons','swingReasons'].some(k=>row[k]!=null&&!Array.isArray(row[k]))))return 'Invalid score evidence.';
 if(scan.rows.some(row=>[row.shortScore,row.swingScore].some(v=>v!=null&&(!Number.isFinite(v)||Math.abs(v)>100))))return 'Directional scores outside the supported range.';
 if(prior&&(scan.date<prior.date||scan.expectedDate<prior.expectedDate||scan.date===prior.date&&(
   scan.rows.length<prior.rows.length||Date.parse(scan.fetchedAt)<Date.parse(prior.fetchedAt)||
   Number.isFinite(prior.baselineSessions)&&!(scan.baselineSessions>=prior.baselineSessions))))return 'Refresh returned an older or less complete NSE scan.';
 return '';
}
export function listingIssue(d,exchange,prior=null,now=Date.now()){
 if(!closedSession(d?.date,now)||d.exchange&&d.exchange!==exchange||d.stale||d.archive)return 'Invalid exchange session';
 if(!Array.isArray(d.rows)||!d.rows.length||!Number.isInteger(d.total)||d.total<d.rows.length)return 'Incomplete report';
 if(!unique(d.rows))return 'Duplicate or missing listings';
 if(d.rows.some(r=>r.exchange&&r.exchange!==exchange||!Array.isArray(r.risks)||
    ![r.close,r.day,r.week,r.month,r.volume,r.value,r.range].every(Number.isFinite)||
    r.close<=0||r.volume<0||r.value<0||r.range<0||!['Research queue','Risk review','No setup'].includes(r.state)))return 'Invalid listing data';
 if(prior&&(d.date<prior.date||d.date===prior.date&&(d.rows.length<prior.rows.length||d.total<prior.total)))return 'Older or less complete report';
 return '';
}
export function sessionGroup(reports,exchange){
 const all=[...reports.values()];
 const newest=all.map(d=>d.date).sort().at(-1);
 const selected=exchange?all.filter(d=>d.exchange===exchange):all.filter(d=>d.date===newest&&!d.retained);
 return {selected,newest,mixed:all.some(d=>d.date!==newest)};
}
export function directionTotals(rows){
 const counts={shortBullish:0,shortBearish:0,swingBullish:0,swingBearish:0,dualBullish:0,dualBearish:0};
 const gaps={short:false,swing:false};
 for(const row of rows){
  for(const key of ['short','swing']){
   const side=row[key+'Bias'];
   if(!Number.isFinite(row[key+'Score'])||!['BULLISH','BEARISH','NEUTRAL'].includes(side))gaps[key]=true;
   else if(side!=='NEUTRAL')counts[key+(side==='BULLISH'?'Bullish':'Bearish')]++;
  }
  if(row.shortBias===row.swingBias){
   if(row.shortBias==='BULLISH')counts.dualBullish++;
   if(row.shortBias==='BEARISH')counts.dualBearish++;
  }
 }
 for(const key of ['short','swing','dual'])if(key==='dual'?gaps.short||gaps.swing:gaps[key]){
  counts[key+'Bullish']=counts[key+'Bearish']=null;
 }
 return counts;
}
