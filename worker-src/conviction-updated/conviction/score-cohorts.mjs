import { parseBhavCsvForResearch, parseIndexCsvForResearch } from '../research/daily-cron.mjs';

import actions from '../lib/action-reconciliation.cjs';

const base = 'https://nsearchives.nseindia.com/';
const sessionOpen = date => date + 'T09:15:00+05:30';

export function compareBands(signals, days, entry, exit, factors = new Map()) {
  const groups = ['Below 0', '0 to <30', '30 to <60', '60 and above'].map(band => ({ band, eligible: 0, n: 0, sum: 0, unresolved: 0 }));
  for (const [symbol, scores] of Object.entries(signals)) {
    const score = scores[days === 42 ? 1 : 0];
    if (!Number.isFinite(score) || !(scores[2] >= 10)) continue;
    const group = groups[score < 0 ? 0 : score < 30 ? 1 : score < 60 ? 2 : 3];
    group.eligible++;
    const open = entry.get(symbol)?.reportedOpen;
    const close = exit.get(symbol)?.close;
    if (!(open > 0 && close > 0)) continue;
    const factor = factors.has(symbol) ? factors.get(symbol) : 1;
    if (!(factor > 0)) { group.unresolved++; continue; }
    group.n++;
    group.sum += 100 * (close * factor / open - 1);
  }
  return groups.map(({ band, eligible, n, sum, unresolved }) => ({ band, eligible, n, unresolved, mean: n ? sum / n : null }));
}

// Shares purchased at the entry open already trade on the entry-date basis.
export function windowFactors(rows, start, end) {
  if (!Array.isArray(rows)) throw new Error('Exchange action history unavailable');
  const factors = new Map(), seen = new Set(), eventKeys = new Set();
  for (const row of rows) {
    if (!row.symbol || typeof row.subject !== 'string') throw new Error('Invalid exchange action');
    const action = actions.classify(row.subject);
    if (!action) continue;
    const date = actions.exchangeDate(row.exDate);
    if (!date) throw new Error('Invalid exchange ex-date');
    if (date <= start || date > end) continue;
    const event = [row.symbol,date,action.kind].join('|');
    const key = event+'|'+row.subject.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const previous = factors.has(row.symbol) ? factors.get(row.symbol) : 1;
    const valid = !eventKeys.has(event) && previous > 0 && Number.isFinite(action.factor) && action.factor > 0;
    factors.set(row.symbol,valid ? previous * action.factor : null);
    eventKeys.add(event);
  }
  return factors;
}

export function independentPeriods(windows) {
  const result = [];
  for (const window of windows) {
    if (!result.length || window.start > result.at(-1).end) result.push(window);
  }
  return result;
}

export function pairedStats(samples, index) {
  const differences = [];
  for (const {bands,indices} of samples) {
    const high = bands[3], lower = bands[2];
    if (!high.n || high.n !== high.eligible) continue;
    if (!index && (!lower.n || lower.n !== lower.eligible)) continue;
    const other = index ? indices['NIFTY 500'] : lower.mean - 0.5;
    if (Number.isFinite(other)) differences.push(high.mean - 0.5 - other);
  }
  differences.sort((a,b)=>a-b);
  const n = differences.length, mid = Math.floor(n/2);
  return { n, wins:differences.filter(x=>x>0).length,
    median:n ? (differences[mid]+differences[Math.floor((n-1)/2)])/2 : null };
}

async function officialPacket(P,day,index) {
    const path = index ? 'content/indices/ind_close_all_' : 'products/content/sec_bhavdata_full_';
    const tag = day.split('-').reverse().join('');
    const {body} = await P.fetchRaw(base+path+tag+'.csv',{timeout:12000});
    const parsed = (index ? parseIndexCsvForResearch : parseBhavCsvForResearch)(body,day);
    if (!parsed) throw new Error('Official prices unavailable');
    return parsed;
}

async function loadWindow(db, P, model, days, window) {
  const { date,start,end } = window;
  const exchangeDate = d=>d.split('-').reverse().join('-');
  const actionUrl = 'https://www.nseindia.com/api/corporates-corporateActions?index=equities&from_date='+exchangeDate(start)+'&to_date='+exchangeDate(end);
  const [raw,entry,idx1,exit,idx2,events] = await Promise.all([
    db.prepare('SELECT signals FROM conviction_score_cohorts WHERE model_key=? AND session_date=?').bind(model,date).first('signals'),
    officialPacket(P,start,false),officialPacket(P,start,true),start===end?null:officialPacket(P,end,false),start===end?null:officialPacket(P,end,true),
    start===end?[]:P.fetchJson(actionUrl,{timeout:12000})
  ]);
  const indices = {};
  for (const [name,row] of idx1) {
    const close = (idx2 || idx1).get(name)?.close;
    if (row.open > 0 && close > 0) indices[name] = 100*(close/row.open-1);
  }
  if (!raw || !Number.isFinite(indices['NIFTY 500'])) throw new Error('Incomplete source packet');
  return { indices, bands:compareBands(JSON.parse(raw),days,entry,exit || entry,windowFactors(events,start,end)) };
}

export async function latestCohorts(db,P,model,dates,sectorName) {
  await P.cached('conviction:adjusted-period-schema',()=>db.prepare(`CREATE TABLE IF NOT EXISTS conviction_adjusted_periods (
    model TEXT, days INTEGER, date TEXT, start TEXT, end TEXT, result TEXT NOT NULL,
    PRIMARY KEY(model,days,date,start,end))`).run(),86400000);
  const rows = (await db.prepare('SELECT session_date,published_at FROM conviction_score_cohorts WHERE model_key=? AND session_date>=? ORDER BY session_date')
    .bind(model,dates[0] || '9999').all()).results;
  const opens = dates.map(d=>Date.parse(sessionOpen(d)));
  const archived = rows.map(r=>({date:r.session_date,i:opens.findIndex(t=>t>Date.parse(r.published_at))}));
  const output = [];
  for (const days of [1,7,42]) {
    const windows = archived.filter(w=>w.i>=0 && w.i+days<=dates.length)
      .map(w=>({date:w.date,start:dates[w.i],end:dates[w.i+days-1]}));
    const latest = windows.at(-1);
    if (!latest) { output.push({days,status:dates.length?'Awaiting a mature archived scan':'Calendar unavailable'}); continue; }
    const periods = independentPeriods(windows);
    const key = w=>[w.date,w.start,w.end].join('/');
    const stored = (await db.prepare(`SELECT date,start,end,CASE WHEN date=? THEN result ELSE
      json_object('bands',json_extract(result,'$.bands'),'indices',json_object('NIFTY 500',json_extract(result,'$.indices."NIFTY 500"'))) END AS result
      FROM conviction_adjusted_periods WHERE model=? AND days=? AND date>=?`)
      .bind(latest.date,model,days,windows[0].date).all()).results;
    const known = new Map(stored.map(r=>[key(r),JSON.parse(r.result)]));
    // Bound upstream requests per audit. Failed or incomplete packets stay retryable.
    const missing = periods.filter(w=>!known.has(key(w)));
    const cursor = missing.length ? Math.floor(Date.now()/300000) % missing.length : 0;
    const queue = [latest,...missing.slice(cursor),...missing.slice(0,cursor)].filter((w,i,a)=>!known.has(key(w)) && a.findIndex(v=>key(v)===key(w))===i);
    for (const w of queue.slice(0,2)) {
      try {
        const data = await P.cached(['conviction:adjusted',model,days,key(w)].join(':'),async()=>{
          const value = await loadWindow(db,P,model,days,w);
          await db.prepare('INSERT OR IGNORE INTO conviction_adjusted_periods VALUES (?,?,?,?,?,?)')
            .bind(model,days,w.date,w.start,w.end,JSON.stringify(value)).run();
          return value;
        },3600000);
        known.set(key(w),data);
      } catch { /* Never substitute unadjusted prices for an unavailable packet. */ }
    }
    const samples = periods.map(w=>known.get(key(w))).filter(Boolean);
    const latestData = known.get(key(latest)), sector = String(sectorName || '').toUpperCase();
    output.push({days,...latest,bands:latestData?.bands,sector,
      nifty:latestData?.indices['NIFTY 500'] ?? null,sectorReturn:latestData?.indices[sector] ?? null,
      status:latestData?null:'Awaiting verified exchange packets',history:{eligible:periods.length,
        processed:samples.length,lower:pairedStats(samples,false),nifty:pairedStats(samples,true)}});
  }
  return output;
}

// Persist one compact packet per completed session. All dossiers reuse that day's
// exchange prices and ex-date factors. Missing packets remain eligible for retry.
export async function officialAuditBars(db,P,symbol,dates) {
  if (!dates.length) return [];
  await P.cached('conviction:official-bar-schema',()=>db.prepare(`CREATE TABLE IF NOT EXISTS conviction_exchange_days (
    date TEXT PRIMARY KEY, prices TEXT NOT NULL)`).run(),86400000);
  const select = db.prepare('SELECT date,json_extract(prices,?) AS bar FROM conviction_exchange_days WHERE date BETWEEN ? AND ? ORDER BY date')
    .bind('$.'+JSON.stringify(symbol),dates[0],dates.at(-1));
  const read = async ()=>(await select.all()).results;
  let stored = await read();
  const present = new Set(stored.map(r=>r.date));
  const missing = dates.filter(d=>!present.has(d));
  const offset = missing.length > 4 ? Math.floor(Date.now()/120000)%missing.length : 0;
  const batch=[...missing.slice(offset),...missing.slice(0,offset)].slice(0,4);
  for(const date of batch) {
    try {
      await P.cached('conviction:official-day:'+date,async()=>{
        const formatted=date.split('-').reverse().join('-');
        const [prices,events]=await Promise.all([officialPacket(P,date,false),
          P.fetchJson('https://www.nseindia.com/api/corporates-corporateActions?index=equities&from_date='+formatted+'&to_date='+formatted,{timeout:12000})]);
        const previous=new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
        const factors=windowFactors(events,previous,date);
        const packet=Object.fromEntries([...prices].map(([sym,b])=>[sym,[b.reportedOpen,b.reportedHigh,b.reportedLow,b.close,factors.has(sym)?factors.get(sym):1]]));
        await db.prepare('INSERT OR IGNORE INTO conviction_exchange_days VALUES (?,?)').bind(date,JSON.stringify(packet)).run();
        return true;
      },86400000);
    } catch { /* Only complete exchange packets can supply evidence. */ }
  }
  if(batch.length) stored=await read();
  return stored.filter(r=>r.bar).map(r=>{const [o,h,l,c,factor]=JSON.parse(r.bar);return {d:r.date,o,h,l,c,factor};});
}
