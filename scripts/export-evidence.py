import csv,json,sys
from pathlib import Path
data=json.loads(Path('hosted-assets/rolling.json').read_text())
with Path(sys.argv[1]).open('w',encoding='utf-8-sig',newline='') as out:
 w=csv.writer(out)
 w.writerow(['Market cap','Rule','Test end','Used','Excluded','Signal months','Mean net %','Median net %','Mean excess pp','10th percentile %','Excluding top 1% %','Double costs %','Missing paths at -100% stress %','Positive %','Above 10% %','Above 20% %','Up n','Up mean %','Mixed n','Mixed mean %','Down n','Down mean %','Clears this window only'])
 for cap,folds in data.items():
  for f in folds:
   for k,r in f['rows'].items():
    n=r['n'];m=r['missing']
    passed=n>=75 and r['months']>=6 and all(r[a]>0 for a in ['median','avg','edge','trim','stress'])
    w.writerow([cap,k,str(f['year'])+'-11-27',n,m]+[r[a] for a in ['months','avg','median','edge','tail','trim','stress']]+[round((r['avg']*n-100*m)/(n+m),3) if n else None]+r['hits']+sum(r['states'],[])+[passed])

