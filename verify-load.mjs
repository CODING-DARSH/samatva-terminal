import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SAMATVA_PLAYWRIGHT||'playwright');
const child=spawn(process.execPath,['test-private.mjs','--browser'],{windowsHide:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.SAMATVA_CHROME||undefined});
try{
 const page=await browser.newPage();
 const errors=[],calls=[],ticker=[],assets=[];
 page.on('request',r=>assets.push(new URL(r.url()).pathname));
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const interval=window.setInterval;
  window.polls=new Map();
  window.setInterval=(cb,ms,...args)=>{
    if(![30000,60000,120000].includes(ms))return interval(cb,ms,...args);
    const id=interval(()=>{},1e8);window.polls.set(id,{cb,ms});return id;
  };
  const clear=window.clearInterval;
  window.clearInterval=id=>{window.polls.delete(id);clear(id)};
  window.mutations=[];
  window.addEventListener('scoped-storage',ev=>window.mutations.push(ev.detail));
 });
 await page.route('**/api/v2/**',r=>{
  const u=new URL(r.request().url()),k=u.pathname.split('/').pop();
  calls.push(k+u.search);
  if(k==='emerging')return r.fulfill({json:{loaded:1,date:'2026-12-11'}});
  if(k==='quotes'){
   const syms=u.searchParams.get('symbols').split(',');
   if(syms.includes('INDIA_VIX'))ticker.push(syms);
   return r.fulfill({json:{results:Object.fromEntries(syms.map(symbol=>[symbol,symbol==='INDIA_VIX'&&ticker.length===1?{ok:false}:{ok:true,data:{price:100,symbol,timestamp:new Date().toISOString()}}]))}});
  }
  if(k==='market-breadth')return r.fulfill({json:{rows:[{name:'NIFTY 500',total:500,up:300,down:200,flat:0}]}});
  if(k==='money-flow'&&u.searchParams.get('view')==='scan')return r.fulfill({status:503,json:{error:'fixture'}});
  return r.continue();
 });
 const wait=ms=>page.waitForTimeout(ms);
 const poll=async()=>{await page.evaluate(()=>{for(const {cb} of window.polls.values())cb()});await wait(180)};
 const count=k=>calls.filter(x=>x.startsWith(k)).length;
 const live='market-breadth?view=indices',close='market-breadth?view=universe';
 await page.goto('http://127.0.0.1:34672/#market-breadth');
 await page.waitForSelector('[data-workbench-breadth=close]');await wait(200);
 assert.equal(count(close),0);assert.equal(count(live),1);
 await page.click('[data-workbench-breadth=close]');await wait(200);await poll();
 assert.equal(count(live),1);assert.equal(count(close),2);
 await page.click('[data-workbench-breadth=live]');await wait(180);await poll();
 assert.equal(count(close),2);assert.equal(count(live),3);
 await page.click('[data-breadth-refresh]');await wait(160);assert.equal(count(live),4);
 await page.evaluate(()=>location.hash='money-flow');
 await page.waitForSelector('[data-flow-panel=overview]');
 await wait(1400);assert.equal(count('money-flow?view=scan'),2);
 const choose=async key=>{await page.evaluate(k=>document.querySelector('[data-flow-view='+k+']').click(),key);await wait(220)};
 await choose('sector');
 const stocks='quotes?symbols=HDFCBANK,RELIANCE',sector='sector-snapshot';
 assert.equal(count(sector),1);assert.equal(count(stocks),1);
 await choose('scanner');await poll();
 assert.equal(count(sector),1);assert.equal(count(stocks),1);
 await choose('sector');assert.equal(count(sector),2);assert.equal(count(stocks),2);
 await poll();assert.equal(count(sector),3);assert.equal(count(stocks),3);
 assert.deepEqual(ticker.map(a=>a.length),[4,1]);
 const edits=await page.evaluate(()=>{
  const k='samatva:ticker-cache:test';localStorage.setItem(k,'one');localStorage.setItem(k,'one');localStorage.removeItem(k);localStorage.removeItem(k);
  return mutations.filter(x=>x===k).length;
 });
 assert.equal(edits,2);
 assert.equal(count('session'),1);
 assert.deepEqual(assets.filter(p=>p.endsWith('.css')),['/market.bundle.css']);
 assert.equal(assets.includes('/compute-worker.bundle.js'),false);
 const hide=async hidden=>page.evaluate(v=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:v});document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await hide(true);await poll();assert.equal(count(sector),3);assert.equal(count(stocks),3);
 await page.evaluate(()=>location.hash='emerging');await wait(400);assert.equal(count('emerging?'),0);
 await hide(false);await wait(450);assert.equal(count('emerging?'),2);
 await hide(true);await wait(2650);assert.equal(count('emerging?'),2);
 await page.evaluate(()=>location.hash='desk');await wait(300);await hide(false);await wait(350);assert.equal(count('emerging?'),2);
 assert.deepEqual(errors,[]);
 console.log('PASS active breadth, manual refresh, scan retry limit, sector pause/resume, ticker recovery no-op storage, single session, stylesheet and background scan cancellation');
}finally{await browser.close();child.kill()}