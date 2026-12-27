import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require('C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright');
const origin=new URL(process.argv[2]).origin;
const mode=process.argv[3]||'all';
const local=await readFile(new URL('./hosted-assets/index.html',import.meta.url),'utf8');
const fingerprint=/workspace\.bundle\.js\?v=([a-z0-9]+)/.exec(local)[1];
const root=await fetch(origin,{cache:'no-store',signal:AbortSignal.timeout(15000)});
assert.equal(root.status,200);
assert.ok((await root.text()).includes(`workspace.bundle.js?v=${fingerprint}`));

async function read(path){
 const response=await fetch(origin+'/api/v2/'+path,{cache:'no-store',signal:AbortSignal.timeout(24000)});
 const data=await response.json();
 assert.equal(response.status,200,path+' '+JSON.stringify(data.error));
 return data;
}
const [universe,indices,rotation,weeks,leadership]=await Promise.all([
 read('market-breadth?view=universe'),read('market-breadth?view=indices'),read('rotation?mode=public-weekly&period=latest'),
 read('rotation?mode=public-weekly&period=completed'),read('sector-performance?period=1D')
]);
assert.ok(universe.total>2000);
assert.equal(universe.rows.length,universe.up+universe.down+universe.flat);
assert.equal(new Set(universe.rows.map(row=>row.symbol)).size,universe.total);
assert.ok(indices.rows.find(row=>row.name==='NIFTY 50')?.total>=50);
assert.ok(indices.rows.find(row=>row.name==='NIFTY 500')?.total>=495);
assert.ok(rotation.asOf>=weeks.asOf);
assert.equal(rotation.asOf,leadership.date);
assert.ok(rotation.rows.filter(row=>row.latest?.date===rotation.asOf).length>=25);

const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const output=name=>`../../outputs/EQUORA-${name}.jpg`;
const findings=[];
try {
 for(const width of [1440,390]){
  const mobile=width<500;
  const context=await browser.newContext({viewport:{width,height:mobile?844:920},colorScheme:'light',deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
  await context.addInitScript(()=>{
   localStorage.setItem('aether:theme','light');
   localStorage.setItem('equora:density','compact');
   localStorage.setItem('aether:chart-appearance',JSON.stringify({paletteVersion:1,candlePalette:'bloomberg',up:'#ffffff',theme:'workspace',customColors:{up:true}}));
   localStorage.setItem('aether:chart-template:daily',JSON.stringify({volume:true,rvol:true,ema20:true,ema50:true,customvwap:true}));
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/#technicals?symbol=NIFTY&frame=daily&range=5y',{waitUntil:'domcontentloaded'});
  const canvas=page.locator('#pro-canvas canvas.quant-canvas');
  await canvas.waitFor({timeout:26000});
  await page.locator('#pro-canvas[data-visible-bars]').waitFor();
  const pixels=await canvas.evaluate(el=>{
   const colors=[[73,88,109],[34,99,153],[8,116,90],[181,43,67]];
   const ctx=el.getContext('2d');
   const price=ctx.getImageData(53,25,el.width-120,el.height-135).data;
   const volume=ctx.getImageData(56,el.height-93,el.width-120,48).data;
   return colors.map((color,i)=>{
    const values=i<2?price:volume;
    let matches=0;
    for(let j=0;j<values.length;j+=4)if(values[j]===color[0]&&values[j+1]===color[1]&&values[j+2]===color[2])matches++;
    return matches;
   });
  });
  assert.ok(pixels.every(n=>n>20),`Bullish and bearish candles and volume at ${width}: ${pixels}`);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  const tools=page.locator('#pro-canvas .chart-commandbar');
  for(const [kind,text] of [['draw','Draw'],['inspect','Inspect'],['options','More'],['view','View']]){
   const detail=tools.locator('.chart-'+kind+'-menu');
   await detail.locator('summary').click();
   const bounds=await detail.locator(':scope > div').boundingBox();
   assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width+1,`Toolbar ${text} at ${width}: ${JSON.stringify(bounds)}`);
   await detail.locator('summary').click();
  }
  await tools.getByRole('button',{name:'Appearance'}).click();
  const dialog=page.locator('dialog[aria-label="Chart appearance"]');
  await dialog.waitFor();
  await dialog.locator('[data-chart-theme]').selectOption('dark');
  assert.deepEqual(await canvas.evaluate(el=>[...el.getContext('2d').getImageData(0,0,1,1).data]),[16,21,30,255]);
  await dialog.locator('[data-chart-theme]').selectOption('workspace');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  if(mode==='capture')await page.screenshot({path:output(mobile?'canvas-mobile-fixed':'canvas-fixed'),type:'jpeg',quality:92});

  await page.goto(origin+'/#benchmark',{waitUntil:'domcontentloaded'});
  await page.waitForURL('**/#market-breadth');
  await page.locator('[data-breadth-rows] tbody tr').first().waitFor({timeout:26000});
  await page.locator('[data-breadth-indices] tbody tr').first().waitFor({timeout:26000});
  assert.ok(await page.locator('[data-breadth-indices] .table-wrap').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.getByRole('button',{name:'Next',exact:true}).click();
  assert.match(await page.locator('[data-breadth-count]').textContent(),/^31–60 of /);
  await page.getByRole('searchbox',{name:'Find symbol'}).fill('INFY');
  assert.ok(await page.locator('[data-breadth-rows]').getByRole('link',{name:'INFY',exact:true}).count());
  await page.getByRole('searchbox',{name:'Find symbol'}).clear();
  await page.getByLabel('Direction').selectOption('down');
  assert.ok((await page.locator('[data-breadth-rows] .negative').count())>0);
  if(mode==='capture'&&!mobile){
   await page.getByLabel('Direction').selectOption('all');
   await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});
   await page.screenshot({path:output('market-breadth'),type:'jpeg',quality:92});
  }

  await page.goto(origin+'/#rotation',{waitUntil:'domcontentloaded'});
  await page.locator('#rotation-graph svg').waitFor({timeout:26000});
  assert.ok((await page.locator('#rotation-results > .note').first().textContent()).includes(rotation.asOf));
  await page.getByLabel('Rotation basis').selectOption('completed');
  await page.locator('#rotation-graph svg').waitFor({timeout:26000});
  assert.ok((await page.locator('#rotation-results > .note').first().textContent()).includes(weeks.asOf));
  if(!mobile&&mode==='all'){
   const routes={
    'watch-quotes':'#main table',
    'trade-planner':'#main form',
    'trade-intelligence?symbol=NIFTY':'.oracle-kpi-grid',
    'singularity?symbol=INDHOTEL':'#sing-3d-canvas',
    scenarios:'#main form',
    'money-flow':'#main .card',
    connections:'#equora-theme'
   };
   for(const [route,selector] of Object.entries(routes)){
    await page.goto(origin+'/#'+route,{waitUntil:'domcontentloaded'});
    await page.locator(selector).first().waitFor({timeout:30000});
    assert.ok(!(await page.locator('#main h1').first().textContent()).startsWith('Could not open'));
   }
  }
  assert.deepEqual(errors,[]);
  findings.push({width,canvasPixels:pixels,ui:'pass'});
  await context.close();
 }
} finally {await browser.close();}
console.log(JSON.stringify({origin,fingerprint,breadth:{date:universe.date,total:universe.total,up:universe.up,down:universe.down,flat:universe.flat},
 indexSnapshot:{at:new Date(indices.at).toISOString(),rows:indices.rows.length},rotation:{latest:rotation.asOf,completed:weeks.asOf,provisional:rotation.provisional},findings},null,2));
