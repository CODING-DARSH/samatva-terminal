import assert from 'node:assert/strict';

const nativeFetch = globalThis.fetch;
const dates=[];
const end=Date.UTC(2025,10,28,10);
for(let i=820;i>=0;i--){
  const time=end-i*86400000;
  if(![0,6].includes(new Date(time).getUTCDay()))dates.push(time/1000);
}
const close=dates.map((_,i)=>100+i*.12+8*Math.sin(i/12)+3*Math.sin(i/3.4));
const yahooPayload={
  chart:{result:[{
    meta:{currency:'INR',exchangeTimezoneName:'Asia/Kolkata',regularMarketTime:dates.at(-1),regularMarketPrice:close.at(-1)},
    timestamp:dates,
    indicators:{
      quote:[{open:close.map((v,i)=>v+1.1*Math.sin(i)),high:close.map(v=>v+2),low:close.map(v=>v-2),close,volume:dates.map((_,i)=>100000+(i*1709)%100000)}],
      adjclose:[{adjclose:close}]
    }
  }],error:null}
};
globalThis.fetch=(input,options)=>{
 const url=new URL(typeof input==='string'?input:input.url??input.href);
 if(url.hostname.endsWith('.finance.yahoo.com'))return Promise.resolve(Response.json(yahooPayload));
 if(url.hostname!=='127.0.0.1')return Promise.reject(new Error('Outside local chart test: '+url.hostname));
 return nativeFetch(input,options);
};

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright');
const workerMod = await import('./dist/worker.js');
const worker = workerMod.default;

const ASSETS_DIR = path.resolve('hosted-assets');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyBuf = Buffer.concat(chunks);

    const env = {
      ASSETS: {
        fetch: async (r) => {
          const u = new URL(typeof r === 'string' ? r : r.url);
          const rel = u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\/+/, '');
          const filePath = path.join(ASSETS_DIR, rel);
          if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            return new Response('Not found', { status: 404 });
          }
          const ext = path.extname(filePath);
          return new Response(fs.readFileSync(filePath), {
            status: 200,
            headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' },
          });
        },
      },
    };

    const webReq = new Request(`http://127.0.0.1:${server.address().port}${reqUrl.pathname}${reqUrl.search}`, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : bodyBuf,
    });
    const wRes = await worker.fetch(webReq, env);
    res.writeHead(wRes.status, Object.fromEntries(wRes.headers.entries()));
    res.end(Buffer.from(await wRes.arrayBuffer()));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(err.stack || String(err));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});



const results=[];
try {
 for (const width of [1440, 1024, 390, 320]) {
  const context=await browser.newContext({viewport:{width,height:width<800?844:900},deviceScaleFactor:width<800?2:1,isMobile:width<800,hasTouch:width<800});
  const page=await context.newPage();
  await page.route('**/*',async route=>{
   const req=route.request();
   const url=new URL(req.url());
   const asset=async request=>{
    const u=new URL(typeof request==='string'?request:request.url);
    const relative=u.pathname==='/'?'index.html':u.pathname.slice(1);
    const file=path.join(ASSETS_DIR,relative);
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return new Response('Missing',{status:404});
    return new Response(fs.readFileSync(file),{headers:{'content-type':MIME[path.extname(file)]||'application/octet-stream'}});
   };
   if(url.origin!==baseUrl)return route.abort();
   const response=url.pathname.startsWith('/api/')?await worker.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()??undefined}),{ASSETS:{fetch:asset}}):await asset(req.url());
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(baseUrl+'/#technicals?symbol=INDHOTEL&frame=daily&range=5y');
  await page.waitForSelector('.quant-canvas');
  const metrics=await page.evaluate(()=>{
   const canvas=document.querySelector('.quant-canvas');
   const host=canvas.closest('.aether-chart-host');
   const tabs=document.querySelector('.pro-navigation');
   const intervals=document.querySelector('.price-chart-toolbar nav');
   const nav=document.querySelector('.terminal-nav');
   return {
    screen:window.innerWidth,page:document.documentElement.scrollWidth,canvas:canvas.clientWidth,plotHeight:canvas.clientHeight,
    bars:Number(host.dataset.visibleBars),tabsWidth:tabs.clientWidth,tabsContent:tabs.scrollWidth,
    tabRows:new Set([...tabs.children].map(tab=>tab.offsetTop)).size,
    intervalRows:new Set([...intervals.children].map(link=>link.offsetTop)).size,
    navRows:new Set([...nav.querySelectorAll('a')].map(link=>link.offsetTop)).size,
    navHeight:nav.clientHeight,
    left:host.dataset.windowStart,right:host.dataset.windowEnd,
    active:getComputedStyle(tabs.querySelector('.active')).color
   };
  });
  assert.ok(metrics.screen>=metrics.page,JSON.stringify(metrics));
  assert.ok(metrics.canvas>230&&metrics.plotHeight>=400,JSON.stringify(metrics));
  assert.ok(metrics.bars>=28&&metrics.bars<=160,JSON.stringify(metrics));
  if(width<800){
   assert.equal(metrics.tabRows,1,JSON.stringify(metrics));
   assert.equal(metrics.intervalRows,1,JSON.stringify(metrics));
   assert.equal(metrics.navRows,1,JSON.stringify(metrics));
   assert.ok(metrics.navHeight<=60,JSON.stringify(metrics));
   assert.ok(metrics.tabsContent>metrics.tabsWidth,JSON.stringify(metrics));
   const last=page.getByRole('button',{name:'Historical research'});
   await last.focus();
   assert.ok(await last.evaluate(el=>el.getBoundingClientRect().right<=el.parentElement.getBoundingClientRect().right+1));
   await last.press('Enter');
   await page.getByRole('button',{name:'Historical research',pressed:true}).waitFor();
   await page.getByRole('button',{name:'Chart terminal'}).click();
   await page.waitForSelector('.quant-canvas');
   await page.goto(baseUrl+'/#connections');
   const dataLink=page.locator('.terminal-nav [data-destination="connections"][aria-current="page"]');
   await dataLink.waitFor();
   assert.ok(await dataLink.evaluate(el=>el.getBoundingClientRect().right<=el.closest('nav').getBoundingClientRect().right+1));
   await page.goto(baseUrl+'/#technicals?symbol=INDHOTEL&frame=daily&range=5y');
   await page.waitForSelector('.quant-canvas');
  } else {
   assert.equal(metrics.tabRows,1,JSON.stringify(metrics));
   const host=page.locator('.aether-chart-host');
   const canvas=page.locator('.quant-canvas');
   await canvas.focus();
   await canvas.press('+');
   await page.waitForFunction(bars=>Number(document.querySelector('.aether-chart-host').dataset.visibleBars)<bars,metrics.bars,{timeout:3000});
   assert.ok(Number(await host.getAttribute('data-visible-bars'))<metrics.bars);
   await canvas.press('Home');
   assert.equal(Number(await host.getAttribute('data-visible-bars')),metrics.bars);
   await page.getByRole('button',{name:'Expand'}).click();
   await page.waitForSelector('.aether-chart-host.chart-expanded');
   await page.keyboard.press('Escape');
   await page.waitForSelector('.aether-chart-host:not(.chart-expanded)');
  }
  assert.deepEqual(errors,[]);
  if(width===1440||width===390)await page.screenshot({path:'../chart-'+width+'.png'});
  results.push({width,...metrics});
  await context.close();
 }
 console.log(JSON.stringify(results,null,2));
} finally {
 await browser.close();
 server.close();
}

