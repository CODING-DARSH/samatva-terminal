import {packReview} from './worker-src/lib/forward-review.mjs';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SAMATVA_PLAYWRIGHT||'playwright');
const child=spawn(process.execPath,['test-private.mjs','--browser'],{windowsHide:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.SAMATVA_CHROME||undefined});
try{
 const page=await browser.newPage();
 const errors=[];
 page.setDefaultTimeout(7500);
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date('2026-12-15T13:00:00Z'));
 const date='2026-12-11';
 const row={symbol:'ALPHA',series:'EQ',close:104,turnoverCr:13,shortScore:43,swingScore:62,shortBias:'BULLISH',swingBias:'BULLISH',dualAligned:true,dualScore:52};
 const rows=Array.from({length:31},(_,i)=>({symbol:i?'ALPHA'+i:'BETA',at:Date.parse('2026-09-01')+86400000*i,date:new Date(Date.parse('2026-09-01')+86400000*i).toISOString().slice(0,10),score:65,days:42,other:-4,regime:'Positive',entry:new Date(Date.parse('2026-09-02')+86400000*i).toISOString().slice(0,10),state:'Closed',net:-2,adverse:4,flip:date,to:-20,later:-1,exit:date}));
 let hits=0;
 await page.route('**/api/v2/conviction-scan*',r=>r.fulfill({json:{available:true,date,expectedDate:date,rows:[row],qualifiedCount:1,universeTotal:2}}));
 await page.route('**/api/v2/forward-review',r=>{hits++;return r.fulfill({json:packReview({rows,start:rows[0].date,end:date,sessions:68,latest:date,regime:'Positive',model:'nse-full-v2',generated:Date.parse('2026-12-15T12:58:00Z'),issues:{badPublications:[],missingPrices:['2026-11-05'],missingScores:[],invalidRows:0},stats:{queries:6,reads:43,ms:10.3}})})});
 await page.goto('http://127.0.0.1:34672/#conviction');
 const view=page.locator('[data-forward]');
 await view.locator('summary').first().click();
 await view.getByText('31 closed',{exact:false}).first().waitFor();
 assert.match(await view.innerText(),/Paused 42D bullish/);
 assert.match(await view.innerText(),/1 missing price/);
 await view.locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
 assert.match(await view.innerText(),/43 rows read/);
 assert.match(await view.innerText(),/Unobserved/);
 await view.locator('[data-ahead]').click();
 await view.locator('input').fill('BETA');
 assert.equal(await view.locator('[data-forward-rows] tbody tr').count(),1);
 assert.match(await view.locator('[data-forward-rows]').innerText(),/BETA.*65/s);
 for(const width of [1366,768,390,320]){
  await page.setViewportSize({width,height:850});
  await page.waitForTimeout(100);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+4),'overflow '+width);
 }
 await page.locator('[data-conv-refresh-scan]').click();
 await page.waitForTimeout(180);
 assert.equal(hits,1);
 assert.equal(await view.locator('input').inputValue(),'BETA');
 assert.deepEqual(errors,[]);
 console.log('PASS forward details, archive warning, pause, depth, search, retained reading, D1 and mobile widths');
}finally{await browser.close();child.kill()}