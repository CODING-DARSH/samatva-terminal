// Keep the production research bundle pinned until the full source is reconciled.
// Apply chart corrections and import the same Emerging storage helper used by source.
import {schema} from './worker-src/lib/emerging-storage.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import esbuild from './builder/node_modules/esbuild/lib/main.js';
const fixes={name:'pinned-chart-corrections',setup(build){
 build.onLoad({filter:/[\\/]dist[\\/]worker\.js$/},({path})=>{
  let contents=fs.readFileSync(path,'utf8');
  if(crypto.createHash('sha256').update(contents).digest('hex')!=='9ae5d94e276693c59e152b28ea3ca18c9e07db251f6a509b591bf62c0398bc97')throw Error('Core changed. Verify native chart fixes before rebuilding.');
  function fix(before,after,n=1){
    if(contents.split(before).length!==n+1)throw Error('Unexpected chart code '+before);
    contents=contents.replaceAll(before,()=>after);
  }
  fix('!e&&o+d>r','!e&&o+Math.min(d,k-H)>r',2);
  fix('O=b||!e?Math.floor(f/d):1+Math.floor(f/d)','O=b?Math.ceil(f/d):Math.floor(f/d)+(e?1:0)',2);
  fix('if(!n&&a)throw a;let i=[...e.values()]','if(a)throw a;let i=[...e.values()]');
  fix('if(!T&&x)throw x;let I=[...u.values()]','if(x)throw x;let I=[...u.values()]');
  fix('h.t>=T&&h.t<=t&&e.set(h.t,h)',"if(h.t>=T&&h.t<=t){const prev=e.get(h.t);if(prev&&['o','h','l','c','v'].some(key=>prev[key]!==h[key]))throw Error('Conflicting intraday bars');e.set(h.t,h)}");
  fix('S.t>=D-$n&&S.t<=A+6e4&&u.set(ja(S.t),S)',"if(S.t>=D-$n&&S.t<=A+6e4){const date=ja(S.t),prev=u.get(date);if(prev&&['o','h','l','c','v'].some(key=>prev[key]!==S[key]))throw Error('Conflicting daily bars');u.set(date,S)}");
  const setup=schema.map(sql=>'await m.prepare('+JSON.stringify(sql)+').run(),').join('');
  fix(setup+'nm(m,L,D,l)','withEmergingTables(m,()=>nm(m,L,D,l))');
  contents="import {withEmergingTables} from '../worker-src/lib/emerging-storage.mjs';\n"+contents;
  return {contents,loader:'js'};
 });
}};
const worker=await esbuild.build({entryPoints:['worker-src/private-entry.mjs'],plugins:[fixes],bundle:true,format:'esm',platform:'node',minify:true,write:false});
const result=worker.outputFiles[0];
for(const key of ['private_broker_link','filing-watch','Conflicting daily bars','Conflicting intraday bars'])if(!result.text.includes(key))throw Error(key);
fs.writeFileSync('dist/private.js',result.contents);
