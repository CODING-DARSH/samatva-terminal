'use strict';
const {inspectHistory}=require('./data-health.cjs');
const minimumBars=60;
const maxAgeDays=10;
const maxClockSkewMs=60000;

function assess({symbol,history,historyError,quote,original,now=Date.now()}){
  const controls=[];
  const add=(id,state,detail)=>controls.push({id,state,detail});
  const bars=history?.bars||[];
  const h=inspectHistory(history,now);
  const future=bars.filter(bar=>bar.t>now+maxClockSkewMs).length;
  if(historyError==='HISTORY_INTEGRITY')add('Daily price integrity','Fail','The provider series was rejected by the price pipeline.');
  else if(!bars.length)add('Daily price integrity','Unverified','No daily price series returned.');
  else if(h.invalid||h.duplicates||h.unordered||future)add('Daily price integrity','Fail',h.invalid+' invalid OHLC, '+h.duplicates+' duplicate, '+h.unordered+' unordered, '+future+' future observations.');
  else add('Daily price integrity','Pass',bars.length+' valid ordered candles in the returned sample.');
  const last=bars.at(-1);
  if(!last)add('History depth and freshness','Unverified','No last candle available.');
  else {
    const age=(now-last.t)/86400000;
    const ok=bars.length>=minimumBars&&age>=0&&age<=maxAgeDays;
    add('History depth and freshness',ok?'Pass':'Review',bars.length+' bars, last observation '+(h.lastDate||'unknown')+'. Threshold: '+minimumBars+' bars and '+maxAgeDays+' calendar days.');
  }
  const ts=Date.parse(quote?.timestamp),valid=Number.isFinite(ts)&&ts<=now+maxClockSkewMs&&Number.isFinite(quote?.price)&&quote.price>0;
  add('Quote timestamp and price',!quote?'Unverified':valid?'Pass':'Fail',valid?(quote.source||'Source unavailable')+' | '+new Date(ts).toISOString()+' | '+(quote.status||'Snapshot'):'A valid positive quote and observation timestamp are required.');
  add('Broker live data','Unverified','Public quotes are snapshots. Broker tick verification requires an authenticated personal session.');
  const rows=original?.rows||[];
  const sourced=rows.filter(row=>/^https:\/\/(?:(?:nsearchives|archives)\.nseindia\.com|nsearchives\.nseindia\.in)\//i.test(row.sourceURL||''));
  const eligible=sourced.filter(row=>!row.ambiguous&&['standalone','consolidated'].includes(row.scope)&&row.currency==='INR'&&['annual','quarterly'].includes(row.frequency));
  add('Original filing provenance',!rows.length?'Unverified':sourced.length===rows.length?'Pass':'Fail',
    sourced.length+' of '+rows.length+' returned rows link to the NSE archive.');
  add('Original filing usability',!rows.length?'Unverified':!eligible.length?'Fail':eligible.length===rows.length&&!original.failures?.length?'Pass':'Review',
    eligible.length+' of '+rows.length+' rows have usable scope, currency and frequency. '+(original?.failures?.length||0)+' source failures reported.');
  add('Independent financial reconciliation','Unverified','Scope, publication date and definitions must match before secondary data can corroborate a filing.');
  add('Corporate-action reconciliation','Unverified','Provider action metadata requires independent reconciliation against exchange records.');
  return {symbol,capturedAt:new Date(now).toISOString(),controls,source:{history:history?.source||null,quote:quote?.source||null,filings:original?.source||null},
    latestFilingPeriod:eligible.map(row=>row.period).sort().at(-1)||null,
    hardFailures:controls.filter(control=>control.state==='Fail').length};
}
module.exports={assess};
