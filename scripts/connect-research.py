from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('signal-board.js',(" query.placeholder='Search stocks'\n query.type='search'",""),('placeholder="Find symbol"','type="search" placeholder="Search stocks"'))
