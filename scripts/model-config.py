from pathlib import Path
base=Path('hosted-assets')
p=base/'breakout-workspace.js'
s=p.read_text()
a=s.index('    horizon: [5')
b=s.index('  };',a)
opts=s[a:b]
s=s[:a]+'    ...modelSettings(saved),\n'+s[b:]
p.write_text(s.replace('import { evidence, modelPanel }','import {modelSettings} from "/model-check.js";\nimport { evidence, modelPanel }'))
p=base/'model-evidence.js'
s=p.read_text()
a=s.index('export function evidence')
b=s.index('const pct=')
(base/'model-check.js').write_text("""const fin=Number.isFinite;
export function modelSettings(saved){
 if(!saved){
   try{saved=JSON.parse(localStorage.getItem('equora:breakout-engine:v1'))}catch{}
 }
 saved ||= {};
 return {
"""+opts+""" };
}

"""+s[a:b])
p.write_text(s[:a]+"""import {evidence} from '/model-check.js';
export {evidence};
"""+s[b:])
p=base/'conviction-workspace.js'
s=p.read_text()
a=s.index('    let model=null')
b=s.index('    const current=',a)
s=s[:a]+'    let model=null, audit=null;\n'+s[b:]
p.write_text("import {modelSettings} from '/model-check.js';\n"+s.replace('breakoutAnalyzeOffload({symbol:sym,horizon})','breakoutAnalyzeOffload({symbol:sym,...modelSettings()})'))

