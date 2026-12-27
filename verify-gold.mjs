import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SAMATVA_PLAYWRIGHT||'playwright');

import fs from 'node:fs';
import path from 'node:path';
import esbuild from './builder/node_modules/esbuild/lib/main.js';
const assetsDir=path.resolve('hosted-assets'),workerSrc=path.resolve('worker-src');
const src=fs.readFileSync('build_all.mjs','utf8');
const rootPlugin=eval('(()=>{'+src.slice(src.indexOf('const rootPlugin'),src.indexOf('const bundlePath'))+'return rootPlugin})()');
const bundle=await esbuild.build({stdin:{contents:"import {mountChart} from './quant-chart.js';window.mountChart=mountChart;",resolveDir:assetsDir},plugins:[rootPlugin],bundle:true,write:false});
const fixture=fs.readFileSync('test-gold-candle.mjs','utf8').split("test('gold requires")[0].split('function series()')[1];
const bars=eval('(()=>'+fixture+')()');
const browser=await chromium.launch({headless:true,executablePath:process.env.SAMATVA_CHROME||undefined});
try{
 const page=await browser.newPage();

 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('http://fixture.local/**',route=>route.fulfill({contentType:'text/html',body:'<html><head><style>canvas{width:100%;height:460px}</style></head><body><div id="host"></div></body></html>'}));
 for(const width of [1300,390]){
  await page.setViewportSize({width,height:880});
  await page.goto('http://fixture.local/');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(bars=>{window.cleanup=window.mountChart(document.querySelector('#host'),bars,{symbol:'DEMO',frame:'daily'})},bars);
  await page.waitForTimeout(200);
  const check=()=>page.evaluate(()=>{
    const host=document.querySelector('#host'),canvas=host.querySelector('canvas.quant-canvas')||host.querySelector('canvas');
    const {width:w,height:h}=canvas;
    const d=canvas.getContext('2d').getImageData(0,0,w,h).data;
    let pixels=0;
    for(let y=75;y<h;y++)for(let x=0;x<w;x++){
     const i=(y*w+x)*4;
     if((d[i]===255&&d[i+1]===208&&d[i+2]===74)||(d[i]===183&&d[i+1]===121&&d[i+2]===0))pixels++;
    }
    return {count:host.dataset.goldCount,pixels,caption:host.querySelector('.q-chart-caption')?.textContent?.slice(0,90),w,h}
  });
  const first=await check();console.log(width,first,errors);
  assert.equal(first.count,'1');
  assert.match(first.caption,/Gold breakout/);
  assert.ok(first.pixels>20);
  await page.evaluate(bars=>{window.cleanup();bars.at(-1).partial=true;window.mountChart(document.querySelector('#host'),bars,{symbol:'DEMO',frame:'daily'})},bars);
  await page.waitForTimeout(175);
  const live=await check();console.log('partial',live);
  assert.equal(live.count,'0');assert.doesNotMatch(live.caption,/Gold breakout/);
  assert.ok(live.pixels<first.pixels);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
