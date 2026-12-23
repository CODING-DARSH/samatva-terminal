import {journalPrices} from './lib/journal-prices.mjs'
import welcome from './lib/signin-visual.json' with {type:'json'}
import base,{guard,scopeId} from '../dist/private.js'
import {receive} from './lib/trial-sync.mjs'
import {forwardReview} from './lib/forward-review.mjs'
import {research,researchPaths} from './lib/research-service.mjs'
import {signedInUser,isOwner} from './lib/google-auth.mjs'
import {routeByokGemini} from './lib/byok-keys.mjs'
export default {...base,async fetch(request,env,ctx){
 const u=new URL(request.url),path=u.pathname
 if(path==='/api/v2/trial-sync')return receive(request,env).catch(()=>new Response(null,{status:503}))
 if(path==='/api/v2/byok/gemini'){
  try{return await guard(request,env,ctx,{fetch:r=>{const usr=signedInUser(r,env);return routeByokGemini(r,env,scopeId(usr,env),isOwner(usr,env))}})}
  catch{return new Response(null,{status:500,headers:{'Cache-Control':'no-store'}})}
 }
 if(path.startsWith('/api/v2/')&&(path==='/api/v2/journal-prices'||path==='/api/v2/forward-review'||researchPaths.has(path.slice(8)))){
  try{return await guard(request,env,ctx,{fetch:r=>path==='/api/v2/journal-prices'?journalPrices(r,env):path==='/api/v2/forward-review'?forwardReview(r,env,ctx):research(r,env,base,scopeId(signedInUser(r,env),env))})}
  catch{return new Response(null,{status:500,headers:{'Cache-Control':'no-store'}})}
 }
 const result=await base.fetch(request,env,ctx)
 if(['/', '/index.html','/desk','/android','/signin.js'].includes(path)&&u.origin==='https://equora-research.equora-public.workers.dev'){
  const h=new Headers(result.headers)
  h.set('Referrer-Policy','strict-origin-when-cross-origin')
  h.set('Cross-Origin-Opener-Policy','same-origin-allow-popups')
  if(path==='/signin.js'&&request.method==='GET'&&result.status===200&&h.get('Content-Type')?.includes('javascript')){
   h.delete('Content-Length')
   h.delete('ETag')
   return new Response(await result.text()+'\n;'+welcome,{headers:h})
  }
  return new Response(result.body,{status:result.status,headers:h})
 }
 return result
}}
