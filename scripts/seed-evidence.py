"""Prepare dated observations from the local, exchange-only, adjusted NSE panel."""
import json,gzip,sys,csv,datetime as dt,numpy as np,pathlib
base=pathlib.Path(sys.argv[1])
tri={r['date']:float(r['tri']) for r in csv.DictReader(open(sys.argv[2]))}
sectors=json.load(open(base/'nse-sector-tri-raw.json'))
data={s:{dt.datetime.strptime(r['Date'],'%d %b %Y').date().isoformat():float(r['TotalReturnsIndex']) for r in rows if r['Index Name'].upper()==s} for s,rows in sectors.items()}
data['NIFTY 500']=tri
out=pathlib.Path('hosted-assets/history')
json.dump({k:sorted(v.items())[-200:] for k,v in data.items()},open(out/'rotation-tri.json','w'),separators=(',',':'))
with gzip.open(base/'ema-five-year-panel.ndjson.gz','rt') as f:
 h=json.loads(next(f));dates=h['dates']; b=np.array([tri[d] for d in dates]); rows={}
 for line in f:
  isin,sym,_,bars=json.loads(line)
  if not bars[-1]:continue
  a=np.array([r or [np.nan]*7 for r in bars]);c=a[:,3];v=a[:,4];bad=np.flatnonzero(a[:,6]>=2)
  start=int(bad[-1]) if bad.size else 0
  c[:start]=np.nan
  years=[]
  for offset in range(0,1260,252):
   i=len(c)-1-offset
   if i>=252 and np.isfinite(c[i-252]) and np.isfinite(c[i]):years.append(round(100*(c[i]/c[i-252]-b[i]/b[i-252]),3))
   else:break
  risk=None
  if np.isfinite(c[-253:]).all():
   rel=np.diff(np.log(c[-253:]/b[-253:]))
   if rel.std()>0:risk=round(float(rel.mean()/rel.std()*np.sqrt(252)),3)
  # Non-overlapping 10-session positive outcomes after a 20-session high on 1.5x volume.
  av=np.convolve(v,np.ones(20)/20,'valid')[:-1]
  hi=np.max(np.lib.stride_tricks.sliding_window_view(c,20)[:-1],axis=1)
  idx=np.where((c[20:]>hi)&(v[20:]>1.5*av))[0]+20
  end=-1;wins=0;n=0
  for i in idx:
   if i<=end or i+10>=len(c) or not np.isfinite(c[i+1:i+11]).all():continue
   n+=1;wins+=int(c[i+10]>c[i]);end=i+10
  rows[sym]=[isin,years,risk,wins,n]
 print(dates[0],dates[-1],len(rows))
 json.dump(dict(start=dates[0],date=dates[-1],rows=rows),open(out/'stock-evidence.json','w'),separators=(',',':'),allow_nan=False)
