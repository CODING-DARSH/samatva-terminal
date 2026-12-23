export function readOI(text,date){
 const raw=text.match(/as on ([A-Za-z]+ \d{1,2}, \d{4})/i)?.[1];
 if(!raw||Date.parse(raw+' 00:00 GMT')!==Date.parse(date))throw Error('Wrong participant date');
 const lines=text.trim().split(/\r?\n/);
 if(!/^Client Type,Future Index Long,Future Index Short/i.test(lines[1]))throw Error('Unknown contract columns');
 const f=lines.find(l=>/^FII,/i.test(l))?.split(',');
 const long=Number(f?.[1]?.trim()||NaN),short=Number(f?.[2]?.trim()||NaN);
 if(![long,short].every(n=>Number.isSafeInteger(n)&&n>=0)||long+short===0)throw Error('Missing FII data');
 return 100*long/(long+short);
}
export function readIndex(text,date){
 const rows=text.split('\n');
 function close(key){
  const row=rows.find(l=>l.toLowerCase().startsWith(key+','))?.split(',');
  if(!row||row[1].trim().split('-').reverse().join('-')!==date||!(Number(row[5])>0&&Number.isFinite(Number(row[5]))))throw Error('Index unavailable');
  return +row[5];
 }
 return {small:close('nifty smallcap 250'),vix:close('india vix')};
}
export function combine(a,b){
 if(!a||!b||!(a.date<b.date)||![a.small,b.small,a.vix,b.vix,a.long,b.long].every(Number.isFinite)||Math.min(a.small,b.small,a.vix,b.vix)<=0)return null;
 return {date:b.date,start:a.date,small:100*(b.small/a.small-1),vix:100*(b.vix/a.vix-1),flow:b.long-a.long};
}
export function factors(m,r,side=1){
 if(!m||![m.small,m.vix,m.flow,r.week,r.median,r.value].every(Number.isFinite))return null;
 const trend=m.small*side>0,vol=m.vix*side<0,oi=m.flow*side>0;
 const breadth=Number(trend)+Number(vol)+Number(oi);
 const liquid=r.median>=1000&&r.value>=1000;
 const relative=(r.week-m.small)*side>0;
 return {trend,vol,oi,breadth,relative,liquid,aligned:breadth>=2&&liquid&&relative};
}
