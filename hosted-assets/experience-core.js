export const TOOLS = [
 ['overview','Workspace','Market, shortlist and research queue','01'],
 ['research','Instrument desk','Charts, fundamentals, news and evidence','02'],
 ['watchlist','Watchlist','Track your research universe','03'],
 ['screener','Screener','Build and test screening conditions','04'],
 ['intake','Screener inbox','Connect a separate screener','05'],
 ['assurance','Research assurance','Run and export data quality checks','Audit'],
 ['reviews','Review queue','Filing, guidance and rotation changes','Review'],
 ['presets','Research screen library','Prebuilt evidence-based screens','Screens'],
 ['smart-money','Smart money','Filed promoter and institutional holdings','Ownership'],
 ['rotation','Relative rotation','Sector and stock rotation','RRG'],
 ['compare','Comparison lab','Performance, risk and correlations','06'],
 ['theses','Research notebook','Theses, evidence and review dates','07'],
 ['validation','Validation lab','Chronological holdouts and uncertainty','08'],
 ['news','News & brief','Publisher coverage and research briefs','09'],
 ['strategy','Strategy test','Test price rules and assumptions','11'],
 ['notes','Research notes','Your source-linked observations','14'],
 ['radar','Attention radar','Weighted percentile comparison within your basket','15'],
 ['settings','Settings','Appearance, installation and data coverage','15'],
 ['data','Data & backups','Export and restore your workspace','16'],
];
export function matchTools(query){const q=String(query||'').trim().toLowerCase();return TOOLS.filter(t=>!q||t.slice(0,3).join(' ').toLowerCase().includes(q))}
export const dateKey=t=>new Date(t).toISOString().slice(0,10);
export function riskContext(bars){
 const sorted=[...(bars||[])].filter(b=>Number.isFinite(b.t)&&Number.isFinite(b.c)&&b.c>0).sort((a,b)=>a.t-b.t);
 const adjusted=sorted.length>0&&sorted.every(b=>Number.isFinite(b.ac)&&b.ac>0);
 const rows=sorted.map(b=>({t:b.t,c:adjusted?b.ac:b.c}));
 let peak=-Infinity,peakAt=null,maxDrawdown=0,underwater=0,longest=0;
 const drawdowns=rows.map(b=>{if(b.c>=peak){peak=b.c;peakAt=b.t;underwater=0}else{underwater++;longest=Math.max(longest,underwater)}const value=(b.c/peak-1)*100;maxDrawdown=Math.min(maxDrawdown,value);return{t:b.t,value}});
 const returns=rows.slice(1).map((b,i)=>Math.log(b.c/rows[i].c));
 const recent=returns.slice(-63),mean=recent.length?recent.reduce((a,b)=>a+b,0)/recent.length:null;
 const volatility=recent.length===63?Math.sqrt(recent.reduce((a,b)=>a+(b-mean)**2,0)/(recent.length-1))*Math.sqrt(252)*100:null;
 const n=rows.length,elapsed=n>1?(rows.at(-1).t-rows[0].t)/86400000/365.25:0;
 return{rows,drawdowns,maxDrawdown:n>=2?maxDrawdown:null,currentDrawdown:drawdowns.at(-1)?.value??null,peakAt,longestUnderwater:longest,volatility,cagr:elapsed>=1?(Math.pow(rows.at(-1).c/rows[0].c,1/elapsed)-1)*100:null,basis:adjusted?'Provider adjusted-close series':'Provider close; complete adjusted series unavailable',observations:n};
}
export function reviewQueue(theses,today){return(theses||[]).filter(t=>t.stage!=='archived').map(t=>({...t,due:!!t.reviewDate&&t.reviewDate<=today})).sort((a,b)=>Number(b.due)-Number(a.due)||(a.reviewDate||'9999').localeCompare(b.reviewDate||'9999'))}
