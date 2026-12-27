import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SAMATVA_PLAYWRIGHT||'playwright');
const child=spawn(process.execPath,['test-private.mjs','--browser'],{windowsHide:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.SAMATVA_CHROME||undefined});
try{
const page=await browser.newPage({viewport:{width:390,height:844}});
page.on('pageerror',e=>console.log(e.message.slice(0,120)));
const symbol='FIXTURE',date='2026-12-11',now=Date.parse('2026-12-14T05:30Z');
const entry={symbol,series:'EQ',exchange:'NSE',close:104,state:'Research queue',setup:'Breakout',ceiling:100,risks:[],median:1200,value:1300,day:3,week:4,month:12,volume:2,location:90,range:2,trades:1000};
const row={symbol,shortScore:42,swingScore:65,accumulationStreak:2,close:104};
const context={date,start:'2026-12-04',small:1,flow:1,vix:1};
const scan={date,expectedDate:date,rows:[row]};
const pit={rows:[{symbol,stamp:now-2000,role:'Promoter',buy:120}]};
const filing={symbol,stamp:now-1000,category:'Contract',flags:[],url:'https://nsearchives.nseindia.in/corporate/sample.pdf',published:'14-Dec-2026 10:59',note:'Work order'};
const board={items:[filing],latest:now-1000,retrieved:now};
const calendar={upcoming:[],count:0,available:true,asOf:'2026-12-14'};
const data={date,now,context,scan,pit,board,calendar};
const profile={symbol,quarters:['Jun 2025','Sep 2025','Jun 2026','Sep 2026'].map((period,i)=>({period,sales:[100,100,105,125][i],profit:[8,8,9,12][i]}))};

await page.clock.setFixedTime(new Date(now));
let count=0;
for(const [k,v] of Object.entries({'market-alignment':{market:context},'conviction-scan':scan,'filing-watch':board,'pit-equity':pit,'money-flow?view=events':calendar,'company-profile':profile,'original-financials':{symbol,rows:[]}})){
 await page.route('**/api/v2/'+k+'*',r=>{if(k==='company-profile')count++;return r.fulfill({json:v})});
}
const entries=[entry,...Array.from({length:34},(_,i)=>({...entry,symbol:'FIXTURE'+String(i).padStart(2,'0'),value:2900+i}))];
await page.route('**/api/v2/emerging?*',r=>r.fulfill({json:{date,total:35,rows:r.request().url().includes('BSE')?[]:entries}}));
await page.goto('http://127.0.0.1:34672/#emerging');
await page.waitForSelector('[data-title]:has-text("1 research candidate")',{timeout:8500});
const summary=()=>page.locator('.em-page span').innerText();
console.log('initial',await summary(),'listing top',await page.locator('.em-page').evaluate(n=>n.getBoundingClientRect().top));
await page.locator('.em-page [data-next]').click({timeout:3000});
assert.match(await summary(),/2 \/ 2/);
await page.locator('[data-filter]').selectOption('All');
await page.locator('[data-pages] [data-next]').click({timeout:3000});
assert.match(await summary(),/2 \/ 2/);console.log('decision page',await page.locator('[data-pages] span').innerText(),'listing page',await summary());
await page.locator('.em-filters input').fill('FIXTURE');
assert.equal(await page.locator('.em-detail h2').innerText(),'FIXTURE');assert.match(await page.locator('[data-pages] span').innerText(),/2 of 5/);
assert(await page.locator('[data-review-stock]').evaluate(n=>n.getBoundingClientRect().top-document.querySelector('.em-detail').getBoundingClientRect().top<180));
await page.locator('[data-review-stock]').click();
await page.waitForTimeout(1300);
assert.equal(count,1,'Profile should be reused');
console.log('Seven checks shares profile, requests:',count);
await page.route('**/api/v2/conviction-scan*',r=>r.fulfill({json:{available:true,date,expectedDate:date,rows:[{...row,turnoverCr:350,dualScore:30},{...row,symbol:'FIXTURE33',turnoverCr:380,dualScore:90}],summary:{},macro:{}}}));
await page.evaluate(()=>location.hash='conviction');
await page.locator('[data-cf=query]').fill('NSE:FIXTURE',{timeout:6000});
await page.waitForSelector('[data-conv-scan-table] tbody tr',{timeout:6000});
console.log('Top ticker:',(await page.locator('[data-conv-scan-table] tbody tr').first().innerText()).slice(0,80));
assert.equal(await page.locator('[data-conv-scan-table] [data-open-dossier]').first().getAttribute('data-open-dossier'),'FIXTURE');
}catch(e){console.log(e.message.slice(0,300));console.log((await browser.contexts()[0]?.pages()[0]?.locator('body').innerText())?.slice(0,260));process.exitCode=1}finally{await browser.close();child.kill()}