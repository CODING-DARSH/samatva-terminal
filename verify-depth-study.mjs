import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SAMATVA_PLAYWRIGHT||'playwright');
const child=spawn(process.execPath,['test-private.mjs','--browser'],{windowsHide:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.SAMATVA_CHROME||undefined});
try{
 const page=await browser.newPage();
 page.setDefaultTimeout(5500);
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,100))});
 const origin='http://127.0.0.1:34672/';
 const now=Date.parse('2026-12-15T06:01:00Z'),iso=x=>new Date(x).toISOString();
 await page.clock.setFixedTime(now);
 const levels=(side,qty)=>Array.from({length:5},(_,i)=>[100+side*(i+1)*.05,qty]);
 const row={symbol:'RELIANCE',capRank:1,asOf:iso(now),rankable:true,quality:'LIVE',qualityIndicators:['LIVE'],lastPrice:100,
 l5Bids:levels(-1,200),l5Asks:levels(1,100),book:0.25,fiveLevelImbalance:1/3,weightedImbalance:0.33,
 bids:[{price:99.95,shares:200,orders:2}],spreadBps:10};
 let state='live',calls=0;
 await page.route('**/api/v2/upstox/order-pressure*',r=>{
  calls++;
  if(state==='failed')return r.fulfill({status:502,json:{error:'test'}});
  const live=state==='live';
  return r.fulfill({json:{marketOpen:live,requested:2,received:2,retrievedAt:iso(live?now:now+18000000),
    rows:[{...row,rankable:live,quality:live?'LIVE':'STALE',qualityIndicators:[live?'LIVE':'STALE']},{...row,capRank:800,symbol:'MICRO'}]}});
 });
 await page.goto(origin+'#money-flow?book=RELIANCE');
 const status=page.locator('[data-book-status]'),list=page.locator('[data-book-rows]'),note=page.locator('[data-book-note]');
 const scan=page.locator('[data-scan-order-book]');
 await page.waitForSelector('[data-book-rows] tbody');
 assert.match(await status.innerText(),/1 live two-sided/);
 await page.click('[data-pressure-filter=positive]');
 await page.click('[data-book-rows] [data-fit]');
 await page.click('[data-book-rows] [data-expand]');
 await page.clock.setFixedTime(now+46000);
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 assert.match(await status.innerText(),/Recorded/);
 assert.match(await list.innerText(),/\+25%/);
 assert.equal(await page.locator('[data-book-rows] .fit-columns:popover-open').count(),1);
 await page.click('[data-book-rows] [data-expand]');
 assert.doesNotMatch(await list.innerText(),/LIVE|MICRO/);
 assert.equal(await page.locator('[data-pressure-filter=positive]').getAttribute('aria-pressed'),'true');
 state='failed';await scan.click();await page.waitForSelector('[data-scan-order-book]:enabled');
 assert.match(await note.innerText(),/failed/);assert.match(await list.innerText(),/RELIANCE/);
 state='closed';await page.clock.setFixedTime(now+18000000);await page.reload();
 await page.waitForSelector('[data-book-note]:has-text("Market closed")');
 assert.match(await status.innerText(),/Recorded/);
 assert.match(await list.innerText(),/\+25%/);
 await page.click('[data-book-mode=pending]');
 assert.match(await list.innerText(),/99.95/);
 await page.locator('[data-book-table] input').fill('MICRO');
 assert.equal(await list.locator('tbody tr').count(),0);
 await page.evaluate(()=>localStorage.removeItem('study-cache:v1:depth'));
 await page.reload();await page.waitForSelector('[data-book-rows] tbody');
 assert.match(await status.innerText(),/Market closed/);assert.match(await list.innerText(),/STALE/);
 assert.doesNotMatch(await list.innerText(),/LIVE/);
 assert.deepEqual(errors,[]);console.log('PASS expiry, filters, failed refresh, after-hours restore, cap exclusions, closed-only response',calls);
}finally{await browser.close();child.kill()}