import {esc,time} from '/ui.js';
const descriptions={
 'invalid-ohlcv':'Invalid prices or volume', 'duplicate-time':'Duplicate candle timestamp',
 'unordered-time':'Out-of-order candle', 'closed-session':'Candle outside the published session calendar',
 'off-session-grid':'Off-grid intraday candle', 'missing-session':'Missing scheduled session',
 'intraday-gap':'Missing intraday interval', 'calendar-or-completion-unknown':'Calendar or completion could not be confirmed',
 'calendar-coverage-limited':'Some session hours could not be checked against an exchange calendar',
 'zero-volume-price-range':'Zero reported volume with a price range'
};
export function showDataStatus(host,quality,{forming=false,refreshError=false}={}){
 if(!host||!quality)return;
 const key=JSON.stringify([quality.fetchedAt,forming,refreshError,quality.accepted]);
 if(host.dataset.qualityKey===key)return;
 const open=Boolean(host.querySelector('details')?.open);
 host.dataset.qualityKey=key;
 const issues=[...new Set([...(quality.input?.issues||[]),...quality.issues].map(x=>descriptions[x.code]||x.code))];
 const last=quality.lastCandle;
 host.innerHTML='<details class="chart-data-status"><summary><strong>'+esc(quality.exchange)+' · '+esc(quality.mode)+'</strong><span>'+
  (forming||last?.finalized===false?'Incomplete candle':last?.finalized===true?'Last candle completed':'Completion unknown')+
  '</span><span>'+ (refreshError?'Refresh failed · last history retained':issues.length?'Data warnings':'Schema checked')+'</span></summary>'+
  '<dl><dt>Source</dt><dd>'+esc(quality.source)+'</dd><dt>Last retrieval</dt><dd>'+esc(quality.fetchedAt?time(quality.fetchedAt):'Unknown')+
  '</dd><dt>Coverage</dt><dd>'+quality.accepted+' of '+quality.rawCount+' chart inputs accepted'+(quality.input?' · '+quality.input.accepted+' of '+quality.input.rawCount+' daily inputs accepted':'')+
  '</dd><dt>Adjustment</dt><dd>'+esc(quality.adjustment)+'</dd><dt>Independent check</dt><dd>'+
  esc(quality.reconciliation.reason||quality.reconciliation.status)+'</dd><dt>Warnings</dt><dd>'+esc(issues.join(' · ')||'No issues found in this validation layer')+'</dd></dl></details>';
 if(open)host.firstElementChild.open=true;
}
