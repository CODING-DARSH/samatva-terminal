import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SAMATVA_PLAYWRIGHT||'playwright');
const child=spawn(process.execPath,['test-private.mjs','--browser'],{windowsHide:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.SAMATVA_CHROME||undefined});
try{
 const page=await browser.newPage();
const fs=require('node:fs'),{assess}=await import('./worker-src/conviction/emerging.mjs'),{listingIssue}=await import('./hosted-assets/closing-quality.js');
const dir='hosted-assets/history/',files=fs.readdirSync(dir).filter(f=>/^nse-2026-/.test(f)).sort(),days=files.map(f=>JSON.parse(fs.readFileSync(dir+f)));
const last=days.at(-1),rows=Object.entries(last).flatMap(([symbol,b])=>{const r=assess(days.map(d=>d[symbol]));return r?[{...r,symbol,series:b[6]}]:[]});
const report={rows,total:Object.keys(last).length,date:files.at(-1).slice(4,14),exchange:'NSE'};
console.log(days.length,report.total,rows.length,listingIssue(report,'NSE')||'OK',Object.fromEntries(['No setup','Risk review','Research queue'].map(k=>[k,rows.filter(r=>r.state===k).length])));
 const bse=JSON.parse(fs.readFileSync('.wrangler/bse-check.json','utf8'));
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/v2/emerging?*',r=>r.fulfill({json:r.request().url().includes('BSE')?bse:report}));
 await page.goto('http://127.0.0.1:34672/#emerging');
 await page.waitForSelector('[data-refresh]:enabled',{timeout:5500});
 const info=await page.locator('.em-coverage').innerText();console.log(info);
 assert.match(info,/3110 of 3424/);assert.match(info,/3750 of 5084/);
 for(const width of [1366,390,320]){
  await page.setViewportSize({width,height:850});
  for(const [sym,setup,n] of [['GEEKAYWIRE','Volume expansion','39.50'],['KRMAYURVED','Reclaimed support','43.08'],['CORALAB','Quiet pullback','2.80']]){
   await page.locator('.em-filters input').fill(sym);
   const details=await page.locator('.em-detail').innerText();
   assert.ok(details.includes(sym)&&details.includes(setup)&&details.includes(n),details.slice(0,400));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  }
 }
 assert.deepEqual(errors,[]);console.log('All nine searches passed');
}finally{await browser.close();child.kill()}