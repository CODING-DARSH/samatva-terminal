function normalise(value){return String(value||'').normalize('NFKD').toUpperCase().replace(/&/g,' AND ').replace(/\([^)]*\)/g,' ').replace(/\b(LIMITED|LTD|PRIVATE|PVT)\b/g,' ').replace(/[^A-Z0-9]/g,' ').replace(/\s+/g,' ').trim()}
function createSearch(rows){
 let bySymbol=null,nseBySymbol=null,aliases=null,indexed=null,normExact=null,resolvedRows=null;
 const ensureRows=()=>{if(!resolvedRows)resolvedRows=typeof rows==='function'?rows():rows;};
 const ensureMaps=()=>{
  if(bySymbol)return;
  ensureRows();
  bySymbol=new Map();
  nseBySymbol=new Map();
  for(let i=0;i<resolvedRows.length;i++){
   const r=resolvedRows[i];
   if(!bySymbol.has(r.symbol))bySymbol.set(r.symbol,r);
   if(r.exchange==='NSE'&&!nseBySymbol.has(r.symbol))nseBySymbol.set(r.symbol,r);
  }
  aliases={NIFTY:'NIFTY',NIFTY50:'NIFTY','NIFTY 50':'NIFTY','NIFTY 500':'NIFTY500','NIFTY BANK':'BANKNIFTY',BANKNIFTY:'BANKNIFTY',SENSEX:'SENSEX','INDIA VIX':'INDIA_VIX',INDIA_VIX:'INDIA_VIX',...(bySymbol.has('ETERNAL')&&!bySymbol.has('ZOMATO')?{ZOMATO:'ETERNAL'}:{}),...(bySymbol.has('TMPV')&&!bySymbol.has('TATAMOTORS')?{TATAMOTORS:'TMPV'}:{})};
 };
 const ensureIndex=()=>{
  if(indexed)return;
  ensureMaps();
  normExact=new Map();
  indexed=new Array(resolvedRows.length);
  for(let i=0;i<resolvedRows.length;i++){
   const r=resolvedRows[i];
   const n=normalise(r.name),s=normalise(r.symbol);
   const list=normExact.get(n);if(list)list.push(r);else normExact.set(n,[r]);
   indexed[i]={row:r,n,s,ns:n+' '+s};
  }
 };
 const fastAliases={NIFTY:'NIFTY',NIFTY50:'NIFTY','NIFTY 50':'NIFTY','NIFTY 500':'NIFTY500','NIFTY BANK':'BANKNIFTY',BANKNIFTY:'BANKNIFTY',SENSEX:'SENSEX','INDIA VIX':'INDIA_VIX',INDIA_VIX:'INDIA_VIX'};
 const exchangeCode=raw=>{
  if(/^BSE:[A-Z0-9&.\-_]{1,50}$/.test(raw))return raw.slice(4).replace(/(?:\.BO)?$/,'.BO');
  const us=/^(?:US|NASDAQ|NYSE|GLOBAL):([A-Z0-9.\-]{1,25})$/.exec(raw);
  if(us)return us[1].replace(/\.US$/,'')+'.US';
  return null;
 };
 function list(query=''){
  ensureRows();
  const raw=String(query).trim().toUpperCase(),q=normalise(raw);
  if(!q)return resolvedRows;
  ensureIndex();
  const out=[];
  for(let i=0;i<indexed.length;i++){
   const item=indexed[i],r=item.row;
   let rank=99;
   if(r.symbol===raw)rank=0;
   else if(item.n===q)rank=1;
   else if(item.s.startsWith(q))rank=2;
   else if(item.n.startsWith(q))rank=3;
   else if(item.ns.includes(q))rank=4;
   if(rank<99)out.push({row:r,rank});
  }
  out.sort((a,b)=>a.rank-b.rank||(a.row.symbol<b.row.symbol?-1:a.row.symbol>b.row.symbol?1:0));
  return out.map(x=>x.row);
 }
 function resolve(input){
  const raw=String(input||'').trim().toUpperCase();
  if(!raw||raw.length>150)throw Object.assign(new Error('Enter a company name or exchange symbol.'),{status:400});
  if(fastAliases[raw])return fastAliases[raw];
  const ex=exchangeCode(raw);
  if(ex)return ex;
  ensureMaps();
  if(aliases[raw])return aliases[raw];
  const bare=raw.replace(/^NSE:/,'').replace(/-EQ$/,'').replace(/\.NS$/,'');
  if(bySymbol.has(bare))return bare;
  ensureIndex();
  const q=normalise(raw),exact=normExact.get(q)||[];
  if(exact.length===1)return exact[0].symbol;
  const names=[];
  if(q.length>=3){
   for(let i=0;i<indexed.length;i++){
    if(indexed[i].n.startsWith(q+' ')){
     names.push(indexed[i].row);
     if(names.length>5)break;
    }
   }
  }
  if(names.length===1)return names[0].symbol;
  if(/\s/.test(raw)||names.length>1)throw Object.assign(new Error('Choose an exact stock from the search suggestions'+(names.length?' ('+names.slice(0,4).map(x=>x.symbol).join(', ')+')':'')+'.'),{status:400});
  if(!/^[A-Z0-9&.\-^:=_]{1,60}$/.test(bare))throw Object.assign(new Error('Enter a valid exchange symbol.'),{status:400});
  return bare;
 }
 function findNse(symbol){ensureMaps();return nseBySymbol.get(symbol)||null;}
 function findBySymbol(symbol){ensureMaps();return bySymbol.get(symbol)||null;}
 return{list,resolve,findNse,findBySymbol};
}
module.exports={createSearch,normalise};
