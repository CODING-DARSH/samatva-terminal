// Runs only under the desktop Windows user. Reads exactly the six trial exports.
import {readFileSync,writeFileSync,statSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {generateKeyPairSync,createHash,sign} from 'node:crypto'
import {trialFiles,importTrial} from '../hosted-assets/trial-engine.mjs'
const home=join(process.env.LOCALAPPDATA,'SamatvaResearch'),key=join(home,'signing.dpapi'),state=join(home,'status.json')
const dir=join(process.env.USERPROFILE,'OneDrive/Desktop/leading_edge_trial_screener/output')
const seal=(x,op)=>execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
 'Add-Type -AssemblyName System.Security; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::'+op+'($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))'],
 {input:x,encoding:'utf8',windowsHide:true}).trim()
if(process.argv.includes('--init')){
 if(existsSync(key))throw Error('Signing identity already exists')
 const pair=generateKeyPairSync('ed25519')
 writeFileSync(key,seal(pair.privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),'Protect'),{flag:'wx'})
 writeFileSync(new URL('../worker-src/lib/sync-public.json',import.meta.url),JSON.stringify(pair.publicKey.export({format:'jwk'})))
 process.exit()
}
const old=existsSync(state)?JSON.parse(readFileSync(state)):{}
try{
 const stats=()=>trialFiles.map(k=>{const s=statSync(join(dir,k));if(s.size>12000000)throw Error('Oversized report');return s.mtimeMs}).join(',')
 const stamp=stats()
 if(old.stamp===stamp&&old.ok&&!process.argv.includes('--force'))process.exit()
 const trial=importTrial(Object.fromEntries(trialFiles.map(k=>[k,readFileSync(join(dir,k),'utf8')])))
 if(stats()!==stamp||!trial.rows.length)throw Error('Inconsistent report')
 const body=JSON.stringify({sent:Date.now(),trial})
 const privateKey=Buffer.from(seal(readFileSync(key,'utf8'),'Unprotect'),'base64')
 const signature=sign(null,Buffer.from(body),{key:privateKey,format:'der',type:'pkcs8'}).toString('base64')
 const res=await fetch('https://equora-research.equora-public.workers.dev/api/v2/trial-sync',{method:'POST',headers:{'content-type':'application/json','x-trial-signature':signature},body,redirect:'error',signal:AbortSignal.timeout(30000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 const receipt=await res.json()
 if(receipt.date!==trial.date||receipt.count!==trial.rows.length)throw Error('Receipt mismatch')
 const status={ok:true,date:trial.date,count:trial.rows.length,stamp,received:receipt.received}
 writeFileSync(state,JSON.stringify(status))
 console.log(status.date,status.count,status.received)
}catch(e){
 writeFileSync(state,JSON.stringify({...old,ok:false,attempt:new Date().toISOString(),reason:String(e.message).slice(0,90)}))
 console.error('Trial sync failed:',e.message.slice(0,90));process.exitCode=1
}
