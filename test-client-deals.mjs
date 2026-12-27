import assert from 'node:assert/strict';
import fs from 'node:fs';
import {byClient} from './hosted-assets/deal-math.js';
import {parseDeals} from './worker-src/nse-ledger.mjs';
const {rows}=JSON.parse(fs.readFileSync('hosted-assets/history/nse-bulk-archive.json'));
const groups=byClient(rows.filter(x=>x[1]==='FAZE3Q'));
const get=k=>groups.find(g=>g.client.includes(k));
assert.equal(groups.length,8);
assert.equal(get('JUNOMONETA').net,1705);
assert.equal(get('ALPHAGREP').buy,288511);
assert.equal(get('ALPHAGREP').buyPrice.toFixed(2),'646.08');
assert.equal(get('KACHOLIA').ratio,null);
assert.equal(get('KACHOLIA').net,-133477);
assert.equal(get('MICROCURVES').net,0);
assert.equal(get('HRTI').net,-8286);
assert.equal(byClient(rows.slice(0,1).concat([[rows[0][0],'XYZ','x',rows[0][3],'BUY',200,2]])).length,2);
assert.throws(()=>parseDeals('bad','2026-11-12','2026-12-11'));
console.log(groups.map(x=>[x.client,x.net,x.buyPrice?.toFixed(2),x.sellPrice?.toFixed(2)]));

