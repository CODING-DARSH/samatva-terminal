"""Resample whole signal quarters so clustered ideas are kept together."""
import sys,json,gzip
import pandas as pd,numpy as np
from pathlib import Path
root=Path(sys.argv[1]);dest=root.parent/'outputs'
dates=json.loads(gzip.open(root/'ema-five-year-panel.ndjson.gz').readline())['dates']
all=pd.read_csv(dest/'Confirmation-replay.csv')
rng=np.random.default_rng(1337)
out=[]
for n in [7,30,42]:
 data=all.dropna(subset=['short','swing','radar','net'+str(n)]).sort_values(['date','symbol','model'])
 for mode in ['Matched','Suppress repeats']:
  until={};used=[]
  for i,r in data.iterrows():
   j=dates.index(r.date)
   if mode!='Matched' and j<until.get(r.symbol,0):continue
   used.append(i);until[r.symbol]=j+n
  x=data.loc[used].copy()
  x['period']=pd.to_datetime(x.date).dt.to_period('Q')
  x['net']=x['net'+str(n)]
  groups=x.groupby('period').net.agg(['sum','size'])
  draws=rng.integers(len(groups),size=(10000,len(groups)))
  def calc(g):
   return g['sum'].values[draws].sum(axis=1)/np.maximum(1,g['size'].values[draws].sum(axis=1))
  base=calc(groups)
  for label,mask in [('All',x.short.notna()),('Setup',x.radar==True),('Breakout',x.verdict=='ACTIONABLE_BREAKOUT'),('Pullback',x.verdict=='ACTIONABLE_PULLBACK'),('Both >=25',(x.short>=25)&(x.swing>=25)),('Strict',(x.short>=60)&(x.swing>=60)),('Setup plus >=25',(x.short>=25)&(x.swing>=25)&(x.radar==True))]:
   z=x[mask]
   buckets=z.groupby('period').net.agg(['sum','size']).reindex(groups.index,fill_value=0)
   lifts=(calc(buckets)-base)[buckets['size'].values[draws].sum(axis=1)>0]
   lo,hi=np.percentile(lifts,[2.5,97.5]) if len(lifts) else [None,None]
   out.append(dict(sessions=n,sample=mode,check=label,N=len(z),signal_quarters=z.period.nunique(),mean_net=z.net.mean(),median_net=z.net.median(),win_pct=100*(z.net>0).mean(),increment_pp=z.net.mean()-x.net.mean(),quarter_resample_low_pp=lo,quarter_resample_high_pp=hi))
report=pd.DataFrame(out).round(3)
report.to_csv(dest/'Confirmation-sensitivity.csv',index=False)
print(report[report.sessions.eq(30)&report.check.isin(['All','Setup','Breakout','Pullback'])].to_string(index=False))
