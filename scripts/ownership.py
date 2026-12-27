from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('../worker-src/lib/exchange-hands.mjs',('export async function hands(s,symbol=\'\',members=null,page=0,limit=100){',"""import {breakdown} from './ownership-breakdown.mjs'
export async function hands(s,symbol='',members=null,page=0,limit=100,filters={}){"""),(' const rows=classify([...packet.rows',' const allRows=classify([...packet.rows'),(' const slice=rows.slice',' const {rows,summary}=breakdown(allRows,filters)\n const slice=rows.slice'),('total:rows.length,rows:slice','total:rows.length,summary,rows:slice'))
edit('../worker-src/lib/research-service.mjs',('await members(s,sector):null,page))',"""await members(s,sector):null,page,100,{kind:p.get('kind'),side:p.get('side'),party:p.get('party')}))"""))

