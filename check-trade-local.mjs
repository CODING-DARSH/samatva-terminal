import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import worker from './dist/worker.js';
import Public from './worker-src/cloud/public-data.cjs';
import ML from './worker-src/singularity/singularity-ml.cjs';
import {completedHistory,sessionDate} from './worker-src/lib/completed-history.cjs';

const require=createRequire(import.meta.url);
const {chromium}=require('C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright');
const url='https://equora-local.invalid';
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'};
const asset=async request=>{
 const {pathname}=new URL(typeof request==='string'?request:request.url);
 const file=path.resolve('hosted-assets',pathname==='/'?'index.html':pathname.slice(1));
 try{return new Response(await readFile(file),{headers:{'content-type':MIME[path.extname(file)]||'application/octet-stream'}});}
 catch{return new Response('Missing',{status:404});}
};
const env={ASSETS:{fetch:asset}};
async function read(route,config){
 const req=new Request(url+'/api/v2/'+route,config?{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(config)}:{});
 const response=await worker.fetch(req,env);
 const data=await response.json();
 assert.equal(response.status,200,JSON.stringify(data));
 return data;
}

const symbol='INDHOTEL';
const chart=await read('pro?symbol='+symbol+'&frame=daily&range=1mo');
const close=chart.chart.at(-1).c;
const price={entry:Number(close.toFixed(2)),stop:Number((close*.96).toFixed(2)),target:Number((close*1.07).toFixed(2))};
const config={symbol,capital:500000,maxMonetaryLoss:10000,stressCapPct:5,...price};
const [plans,lab,stock,benchmark]=await Promise.all([
 Promise.all([5,10,20].map(horizon=>read('trade-plan',{...config,horizon}))),
 read('singularity',{symbol,horizon:10}),
 Public.history('RELIANCE','5y'),Public.history('NIFTY','5y')
]);
assert.equal(lab.provenance.reference.rawClose,close);
assert.equal(lab.provenance.reference.sessionDate,sessionDate(chart.chart.at(-1).t));
const summaries=plans.map(result=>{
 assert.equal(result.status,'OK');
 assert.equal(result.provenance.lastRawClose,close);
 assert.ok(result.evidence.sample>=25);
 assert.ok(result.position.shares>0&&result.stress.find(x=>x.pct===5).loss<=config.maxMonetaryLoss);
 assert.ok(result.evidence.targetFirstRange[0]<=result.evidence.targetFirstRange[1]);
 return {horizon:result.horizon,sample:result.evidence.sample,shares:result.position.shares,
  targetFirstRange:result.evidence.targetFirstRange,gap5:result.stress.find(x=>x.pct===5).loss,tailMean:result.evidence.tailMean};
});
const returns=completedHistory(stock,'RELIANCE').bars,bench=completedHistory(benchmark,'NIFTY').bars;
const oos=[5,10,20].map(horizon=>{
 const model=ML.runPurgedMLResearch(returns,bench,{horizon});
 assert.equal(model.status,'OK');assert.equal(model.actionableSignalAllowed,false);
 return {horizon,rows:model.labeledObservations,base:model.models.climatologyBaseline.brierScore,
  trials:model.models.ridgeLogistic.nOosTrials,logi:model.models.ridgeLogistic.brierSkillScore,logiStatus:model.models.ridgeLogistic.status,
  gbdt:model.models.gbdtStumps.brierSkillScore,gbdtStatus:model.models.gbdtStumps.status};
});

const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:width<500?844:1050},colorScheme:width<500?'light':'dark',isMobile:width<500,hasTouch:width<500});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const req=route.request();
   const target=new URL(req.url());
   if(target.origin!==url)return route.abort();
   const response=target.pathname.startsWith('/api/')?await worker.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()??undefined}),env):await asset(req.url());
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await page.goto(url+'/#trade-planner?symbol='+symbol);
  await page.getByRole('heading',{name:'Trade Planner',exact:true}).waitFor();
  const form=page.locator('.planner-form');
  const columns=await form.locator('.planner-fields').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(columns,width<500?2:4);
  for(const name of ['capital','maxMonetaryLoss','entry','stop','target'])await form.locator(`[name="${name}"]`).fill(String(config[name]));
  await form.locator('summary').click();
  await form.locator('[name="stressCapPct"]').selectOption('5');
  await form.locator('summary').click();
  await page.getByRole('button',{name:'Evaluate plan'}).click();
  await page.getByRole('heading',{name:'Historical paths',exact:true}).waitFor({timeout:24000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  assert.equal(await page.getByText('Plan evaluated.',{exact:true}).count(),1);
  if(width===1440){
   await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});
   await page.screenshot({path:'../../outputs/EQUORA-advanced-trade-planner.jpg',type:'jpeg',quality:90});
  }
  await page.getByRole('button',{name:'Quick sizing'}).click();
  await page.getByRole('heading',{name:'Quick position size',exact:true}).waitFor();
  await page.getByLabel('Direction').selectOption('Short');
  await page.getByRole('button',{name:'NSE swing plan'}).click();
  assert.equal(await form.locator('[name="entry"]').inputValue(),String(price.entry));
  if(width===1440){
   await page.goto(url+'/#singularity?symbol='+symbol);
   const paper=page.locator('#sing-paper-order');
   await paper.waitFor({timeout:24000});
   await page.locator('#sing-kill-btn').click();
   await page.getByRole('button',{name:'Reset Kill Switch',exact:true}).waitFor();
   await page.locator('#sing-kill-btn').click();
   await page.getByRole('button',{name:'Activate Emergency Kill Switch',exact:true}).waitFor();
   await paper.locator('[name="shares"]').fill('1');
   await paper.locator('[name="stop"]').fill(String(price.stop));
   await paper.locator('[name="target"]').fill(String(price.target));
   await paper.locator('[name="trailing"]').fill('3');
   await paper.locator('#sing-buy-sim').click();
   await page.getByText('Simulated order filled.',{exact:true}).waitFor();
   await page.getByText('Open Paper Positions (1)',{exact:true}).waitFor();
  }
  assert.deepEqual(errors,[]);
  await context.close();
 }
}finally{await browser.close();}
console.log(JSON.stringify({symbol,session:lab.provenance.reference.sessionDate,rawClose:close,
 researchClose:lab.provenance.reference.researchClose,planner:summaries,oos,verifiedWidths:[1440,390]},null,2));
