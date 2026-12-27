import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {trialFiles,importTrial,evaluateTrial} from '../hosted-assets/trial-engine.mjs'
const dir=process.argv[2]
if(!dir)throw Error('Supply the trial output directory')
const data=importTrial(Object.fromEntries(trialFiles.map(k=>[k,readFileSync(join(dir,k),'utf8')])))
const clean=JSON.stringify(data)
if(/held_in_dhan|held_sector|broker_id|access_token|pnl_rupees/i.test(clean))throw Error('Private field detected')
const {rows}=evaluateTrial(data)
console.log(data.date,rows.length,rows.filter(r=>r.slot).length,rows.filter(r=>r.vcp).length)
writeFileSync(new URL('../worker-src/lib/trial-market.json',import.meta.url),clean)
