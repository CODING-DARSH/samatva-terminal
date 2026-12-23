import reports from './weekly-index-archive.json' with {type:'json'};
import lastWeekly from '../hosted-assets/history/weekly-sector-20261211.json' with {type:'json'};
import P from './cloud/providers.cjs';
import Monitor from './lib/market-monitor.cjs';
import Rotation from './lib/rotation.cjs';
const monitor=Monitor.create(P);
const reader={...P,async fetchRaw(url,options){
 const name=url.split('/').pop(),key=name.match(/^ind_close_all_(\d{2})(\d{2})(\d{4})\.csv$/);
 if(!key)return P.fetchRaw(url,options);
 const day=key.slice(1).join('-');
 if(day==='02-10-2026')throw Error('No Friday close');
 const body=reports[name]||(await P.fetchRaw(url,options)).body;
 if(!body.includes('Nifty 50,'+day+',')&&!body.includes('"Nifty 50",'+day+','))throw Error('Unexpected index report date');
 return {body};
}};
const rotation=Rotation.create(reader,null,null,monitor.indexSnapshot);
export async function weeklyRotation(request){
 const period=new URL(request.url).searchParams.get('period')==='latest'?'latest':'completed';
 try{return await P.cachedJsonResponse('index-rotation-v5-'+period,()=>rotation.run(new URLSearchParams({mode:'public-weekly',period})),period==='latest'?60_000:600_000)}
 catch(e){console.warn(e.message);return Response.json({...lastWeekly,archive:true},{headers:{'Cache-Control':'no-store'}})}
}

