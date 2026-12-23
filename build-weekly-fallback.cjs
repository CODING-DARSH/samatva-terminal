const fs=require('fs'),R=require('./worker-src/lib/rotation.cjs');
const P={cached:(k,fn)=>fn(),fetchRaw:async url=>({body:fs.readFileSync('weekly-reports/'+url.split('/').pop(),'utf8')})};
(async()=>{const r=await R.create(P).run(new URLSearchParams('mode=public-weekly&period=completed'));console.log(r.asOf,r.rows.filter(x=>x.latest).length,r.rows[0].points.length);fs.writeFileSync('hosted-assets/history/weekly-sector-20261211.json',JSON.stringify(r))})();
