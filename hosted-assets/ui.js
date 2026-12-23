export const $=(s,root=document)=>root.querySelector(s);
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const num=(v,d=2)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:d}):'—';
export const pct=v=>typeof v==='number'&&Number.isFinite(v)?(v>0?'+':'')+num(v)+'%':'—';
export const money=v=>v==null?'—':'₹'+num(v);
export const time=t=>{if(!t||!Number.isFinite(Date.parse(t)))return'Time not supplied';return new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' IST'};
export const tone=v=>v==null?'muted':v>0?'positive':v<0?'negative':'muted';
export function signedTone(v,unit='',d=2){if(typeof v!=='number'||!Number.isFinite(v))return'—';const cls=v>0?'positive':v<0?'negative':'muted';return raw('<span class="'+cls+'">'+(v>0?'+':'')+num(v,d)+esc(unit)+'</span>');}
export const pctTone=(v,d=2)=>signedTone(v,'%',d);
export function quoteState(q,now=Date.now()){
 if(!Number.isFinite(q?.price)||q.price<=0)return {label:'Unavailable',tone:'warn'};
 if(q.status==='historical-close')return {label:'Historical close',tone:''};
 const age=now-Date.parse(q.timestamp);
 if(q.status==='cached')return {label:'Cached quote',tone:'warn'};
 if(!Number.isFinite(age)||age< -60000||q.status==='time-unknown')return {label:'Time unavailable',tone:'warn'};
 if(q.status==='stale-snapshot'||age>90000)return {label:'Stale snapshot',tone:'warn'};
 if(q.providerType==='broker'&&q.status==='recent-snapshot')return {label:q.mode==='stream'?'Recent stream tick':'Recent broker snapshot',tone:'good'};
 return {label:'Public snapshot',tone:''};
}
export function quoteBadge(q){
 const state=quoteState(q);
 return '<span class="quote-evidence '+state.tone+'" title="'+esc([q?.source,q?.timestamp?time(q.timestamp):null,q?.fallbackReason].filter(Boolean).join(' / '))+'">'+esc(state.label)+'</span>';
}
export const raw=html=>({html});
export function safeURL(input){try{const u=new URL(input,location.origin);return['http:','https:'].includes(u.protocol)?esc(u.href):'#'}catch{return'#'}}
export function link(label,url){return raw('<a href="'+safeURL(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>')}
export function symLink(s){return raw('<a class="symbol" href="#technicals?symbol='+encodeURIComponent(s)+'">'+esc(s)+'</a>')}
export function tag(label,type=''){return '<span class="pill '+esc(type)+'">'+esc(label)+'</span>'}
export function table(heads,rows){const plain=v=>v&&typeof v==='object'&&'html'in v?String(v.html).replace(/<[^>]*>/g,'').replace(/(\d)\s*[▲▼–]$/,'$1').trim():String(v??'').trim();const isNum=s=>/^[+\-\u2212₹$]*\d[\d,.]*(?:\s*(?:%|%ile|pp|×|x|σ|Cr|L|K|M|B|bps|pts|d|β|✓|⚠))?(?:\s*\([^)]+\))?$/i.test(s);const numCols=heads.map((_,ci)=>{let seen=0;for(const row of rows){const s=plain(row[ci]);if(!s||s==='—')continue;if(!isNum(s))return false;seen++;}return seen>0;});return '<div class="table-wrap" tabindex="0" role="region" aria-label="'+esc(heads.slice(0,3).join(', '))+'"><table><thead><tr>'+heads.map((x,ci)=>'<th scope="col"'+(numCols[ci]?' class="num"':'')+'>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,ci)=>{const s=plain(v);const cls=(numCols[ci]?['num']:[]).concat(s==='—'?['muted']:[]).join(' ');return'<td'+(cls?' class="'+cls+'"':'')+'>'+(v&&typeof v==='object'&&'html'in v?v.html:esc(v??'—'))+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div>'}
export function card(title,body,detail=''){return '<section class="card"><div class="card-head"><h2>'+esc(title)+'</h2><span class="muted">'+esc(detail)+'</span></div>'+body+'</section>'}
export function metric(label,value,detail='',cls=''){return '<div class="card pad"><div class="metric-label">'+esc(label)+'</div><div class="metric-value '+esc(cls)+'">'+esc(value)+'</div><div class="metric-detail">'+esc(detail)+'</div></div>'}
export function note(text,warning=false){return '<div class="note '+(warning?'warning':'')+'">'+esc(text)+'</div>'}
export function empty(text){return'<div class="empty">'+esc(text)+'</div>'}
export function loading(text='Fetching provider data…'){return'<div class="loading">'+esc(text)+'</div>'}
export function error(e){return'<div class="error">'+esc(e?.message||e)+'</div>'}
export function head(title,sub,actions='',eyebrow='Research workspace'){return '<div class="page-head"><div><div class="eyebrow">'+esc(eyebrow)+'</div><h1>'+esc(title)+'</h1><div class="subtitle">'+esc(sub)+'</div></div><div class="actions">'+actions+'</div></div>'}
export function provenance(q){if(!q)return'Unavailable';return esc(q.source)+' · '+esc(q.status||'snapshot')+'<br><span class="sub">Quote: '+esc(time(q.timestamp))+'</span>'}
export function quoteRows(results){return Object.entries(results).map(([s,r])=>r.ok?[symLink(s),money(r.data.price),raw('<span class="'+tone(r.data.pct)+'">'+pct(r.data.pct)+'</span>'),raw(provenance(r.data))]:[symLink(s),'—','—',raw('<span class="amber">'+esc(r.error)+'</span>')])}
export function chart(bars,options={}){const points=(bars||[]).map(b=>({t:b.t,c:b.c??b.value})).filter(b=>Number.isFinite(b.t)&&Number.isFinite(b.c));if(points.length<2)return empty('Not enough data to draw a chart.');const references=new Map((options.reference||[]).filter(b=>Number.isFinite(b.value)).map(b=>[b.t,b.value]));const overlay=points.map(b=>references.get(b.t));const comparable=overlay.length>1&&overlay.every(Number.isFinite);const w=900,h=275,left=66,right=16,top=22,bottom=35;const values=points.map(b=>b.c).concat(comparable?overlay:[]);let lo=Math.min(...values),hi=Math.max(...values);const pad=(hi-lo)*.12||1;lo-=pad;hi+=pad;const x=i=>left+i*(w-left-right)/(points.length-1),y=v=>top+(hi-v)/(hi-lo)*(h-top-bottom);const line=points.map((p,i)=>x(i).toFixed(2)+','+y(p.c).toFixed(2)).join(' ');const green=points.at(-1).c>=points[0].c,color=comparable?'var(--ab-accent)':green?'var(--ab-bull)':'var(--ab-bear)';const ticks=Array.from({length:4},(_,i)=>{const v=lo+(hi-lo)*i/3;return'<line x1="'+left+'" x2="'+(w-right)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#253742"/><text x="'+(left-9)+'" y="'+(y(v)+4)+'" text-anchor="end" fill="#91a3af" font-size="11">'+esc(num(v,0))+'</text>'}).join('');return'<svg class="chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(options.label||'Historical price chart')+'"><title>'+esc(options.label||'Daily closing prices')+'</title>'+ticks+(comparable?'<polyline points="'+overlay.map((value,i)=>x(i).toFixed(2)+','+y(value).toFixed(2)).join(' ')+'" fill="none" stroke="var(--ab-bull)" stroke-width="2.4" stroke-dasharray="6 3"/>':'')+'<polyline points="'+line+'" fill="none" stroke="'+color+'" stroke-width="2.4"/><circle cx="'+x(points.length-1)+'" cy="'+y(points.at(-1).c)+'" r="3.5" fill="'+color+'"/><text x="'+left+'" y="'+(h-10)+'" fill="#91a3af" font-size="11">'+esc(new Date(points[0].t).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}))+'</text><text x="'+(w-right)+'" y="'+(h-10)+'" text-anchor="end" fill="#91a3af" font-size="11">'+esc(new Date(points.at(-1).t).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}))+'</text></svg>'}
let toastTimer;export function toast(text){const el=$('#toast');el.textContent=text;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,6500)}
export async function confirmChange(title,body){const d=$('#confirm-dialog');$('#confirm-title').textContent=title;$('#confirm-body').textContent=body;d.showModal();return new Promise(resolve=>{const done=v=>{d.close();resolve(v)};$('#confirm-ok').onclick=()=>done(true);$('#confirm-cancel').onclick=()=>done(false);d.oncancel=e=>{e.preventDefault();done(false)}})}
export function download(name,data,type='application/json'){const url=URL.createObjectURL(new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function exportTable(name,root=document){const t=$('table',root);if(!t)return toast('No table available to export.');const csv=[...t.rows].map(r=>[...r.cells].map(c=>'"'+c.textContent.replace(/"/g,'""')+'"').join(',')).join('\r\n');download(name,csv,'text/csv;charset=utf-8')}
