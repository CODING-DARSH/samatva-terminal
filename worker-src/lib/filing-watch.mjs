const ist=t=>new Date(t+19800000).toISOString().slice(0,10);
const day=86400000;
const clean=x=>String(x??'').replace(/\s+/g,' ').trim();
export function terms(r){
 const title=clean(r.desc),note=clean(r.attchmntText);
 const summary=clean(r.voiceSummary);
 const usable=summary&&!/cannot be viewed|cannot access|protected (file|pdf)|provided text|cannot be opened|unable to (read|access)/i.test(summary);
 const text=note+' '+(usable?summary:'');
 const commercial=/Bagging\/Receiving|Awarding of order/i.test(title);
 const pledge=/\b(?:pledge[ds]?|encumbrances?|unpledge[d]?)\b/i.test(text)&&/promoter|shareholding|equity shares/i.test(text)&&!/(?:no shares (?:are |were )?pledged|cannot be transferred|special window|newspaper publication|gold ornaments|security receipts)/i.test(text+' '+title);
 const control=/takeover regulation/i.test(title);
 const warrants=/\bwarrants?\b/i.test(text)&&/allot|preferential|convert|issuance|conversion/i.test(text);
 const rating=/credit rating/i.test(title)&&/downgrad|upgrad|negative watch|positive watch/i.test(text);
 const agreement=/^Agreements$|Memorandum of Understanding/i.test(title);
 const transfer=/inter[\s-]*se transfer|intra[\s-]*group transfer/i.test(text);
 const cancellation=/terminat(?:ed|ion|ing)|cancel(?:led|ed|lation)|rescind|revoked|withdrawn/i.test(text);
 const bid=/lowest (?:responsive )?bidder|\bL[\s-]?1\b|preferred bidder|successful bidder/i.test(text);
 const orderMention=/work order|letter of award|purchase order|award of contract/i.test(text);
 if(!commercial&&!pledge&&!control&&!warrants&&!rating&&!agreement&&!transfer&&!(orderMention&&cancellation))return null;
 const flags=[];
 const flag=(re,name)=>{if(re.test(text))flags.push(name)};
 if(cancellation)flags.push('Check termination or withdrawal');
 if(bid)flags.push('Bid status · verify award');
 if(pledge&&/re[- ]?creat|creation of|created a pledge/i.test(text))flags.push('Creation mentioned');
 if(transfer)flags.push('Transfer between holders');
 if(warrants)flags.push('Potential dilution');
 flag(/subject to|contingent|conditional upon|pending approval|conditions precedent/i,'Conditions or approvals');
 flag(/non[- ]?binding|memorandum of understanding|\bMoU\b/i,'Check binding status');
 flag(/subsidiary|joint venture|consortium|associate company/i,'Check issuer share');
 flag(/amendment|revis(?:ed|ion)|corrigendum|clarification/i,'Check revision');
 flag(/invocation|invoked|enforcement of pledge/i,'Check enforcement');
 flag(/release of (?:the )?(?:pledge|encumbrance)|unpledged|pledge (?:was |has been )?released/i,'Release mentioned');
 const category=pledge?'Pledge':control||transfer?'Ownership':commercial||orderMention&&cancellation?'Contract':warrants?'Warrants':rating?'Credit':'Agreement';
 return {category,flags,title,note:note.slice(0,460),summary:usable?summary.slice(0,750):''};
}
export function screen(raw,now){
 if(!Array.isArray(raw))throw Error('Missing NSE feed');
 const from=ist(now-6*day),to=ist(now),items=[],seen=new Set();
 let latest=0,total=0;
 for(const r of raw){
  const published=clean(r.exchdisstime||r.an_dt);
  const stamp=Date.parse(published+' GMT+0530');
  if(!Number.isFinite(stamp)||stamp>now||ist(stamp)<from||!r.symbol)continue;
  latest=Math.max(latest,stamp);total++;
  const row=terms(r);
  if(!row)continue;
  let url;
  try{url=new URL(r.attchmntFile)}catch{continue}
  if(url.protocol!=='https:'||url.port||url.username||url.password||!/^(nsearchives|archives)\.nseindia\.(com|in)$/.test(url.hostname))continue;
  const id=String(r.seq_id||url.href);
  if(seen.has(id))continue;
  seen.add(id);
  items.push({...row,symbol:clean(r.symbol),company:clean(r.sm_name),url:url.href,published,stamp});
 }
 if(!total)throw Error('No dated announcements');
 return {from,to,total,latest,retrieved:now,items:items.sort((a,b)=>b.stamp-a.stamp)};
}
let pending,until=0;
async function fetchBoard(env,now){
 const tag=t=>ist(t).split('-').reverse().join('-');
 const query='?index=equities&from_date='+tag(now-6*day)+'&to_date='+tag(now);
 for(const domain of ['www.nseindia.com','www.nseindia.in']){
  try{
   const response=await fetch('https://'+domain+'/api/corporate-announcements'+query,{headers:{Accept:'application/json, text/plain, */*','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',Referer:'https://'+domain+'/'},signal:AbortSignal.timeout(8000),cf:{cacheTtl:900,cacheEverything:true}});
   if(!response.ok)continue;
   const board=screen(await response.json(),now);
   if(board.latest>=now-4*day)return {...board,archive:false};
  }catch{}
 }
 const backup=await env.ASSETS.fetch('https://equora-research.equora-public.workers.dev/history/filing-watch.json');
 if(!backup.ok)return null;
 const saved=await backup.json();
 return saved?.items?.length&&saved.retrieved<=now?{...saved,archive:true,stale:now-saved.retrieved>7*day,staleAgeDays:Number(((now-saved.retrieved)/day).toFixed(1))}:null;
}
export async function filingWatch(env){
 const now=Date.now();
 if(!pending||now>=until){
  until=now+900000;
  pending=fetchBoard(env,now).catch(()=>null).then(data=>{if(!data||data.archive)until=now+120000;return data});
 }
 const data=await pending;
 return data?Response.json(data):Response.json({error:'NSE announcements unavailable'},{status:503});
}