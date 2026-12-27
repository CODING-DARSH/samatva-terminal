import worker from './dist/worker.js';
import fs from 'node:fs';
function makeDailyYahoo(count = 340, startPrice = 1200, seedShift = 0.002) {
  const startSec = Math.floor(Date.UTC(2025, 0, 2, 3, 45) / 1000);
  const ts = [], open = [], high = [], low = [], close = [], volume = [], adj = [];
  let px = startPrice, sec = startSec;
  while (ts.length < count) {
    const d = new Date(sec * 1000).getUTCDay();
    if (d !== 0 && d !== 6) {
      const i = ts.length;
      const drift = seedShift + Math.sin(i * 0.17) * 0.014;
      const o = px;
      const c = Number((o * (1 + drift)).toFixed(2));
      const h = Number((Math.max(o, c) * 1.012).toFixed(2));
      const l = Number((Math.min(o, c) * 0.989).toFixed(2));
      ts.push(sec);
      open.push(o); high.push(h); low.push(l); close.push(c); adj.push(c);
      volume.push(1_200_000 + (i % 15) * 90_000);
      px = c;
    }
    sec += 86400;
  }
  return {
    chart: {
      result: [{
        meta: { currency: 'INR', exchangeName: 'NSI', dataGranularity: '5m', exchangeTimezoneName: 'Asia/Kolkata', regularMarketPrice: close.at(-1), regularMarketTime: ts.at(-1) },
        timestamp: ts,
        indicators: { quote: [{ open, high, low, close, volume }], adjclose: [{ adjclose: adj }] },
      }],
    },
  };
}


const daily=makeDailyYahoo(480);
globalThis.fetch=async()=>Response.json(daily);
for(const raw of [0,1]){
 const r=await worker.fetch(new Request('https://fixture.invalid/api/v2/pro?symbol=TCS&frame=daily&range=1y&preview=1&raw='+raw),{});
 if(!r.ok)throw Error(await r.text());
 fs.writeFileSync('beta-fixture'+raw+'.json',await r.text());
}
