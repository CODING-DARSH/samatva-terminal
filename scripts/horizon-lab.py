"""Fixed screens, no future inputs. Run on the local archived panel."""
from pathlib import Path
import gzip,sys,json
import numpy as np,pandas as pd
tri=pd.read_csv(sys.argv[2],index_col='date')['tri'].sort_index()
horizons=[5,10,20,30,60,90]
f=gzip.open(sys.argv[1]);head=json.loads(next(f));dates=np.array(head['dates']);t=np.arange(len(dates));cat=np.array(head['catalogIndex'])
assert np.all(dates[1:]>dates[:-1]) and np.all(np.array(head['catalogSchedule'])[cat[head['start']:]]<=dates[head['start']:])
index=tri.reindex(dates)
macro=((tri.ewm(span=20,adjust=False).mean()>tri.ewm(span=50,adjust=False).mean())&(tri>tri.ewm(span=200,adjust=False).mean())).reindex(dates,fill_value=False).to_numpy()
chunks=[];twins=[]
for j,line in enumerate(f):
 isin,sym,ranks,bars=json.loads(line)
 o,hi,lo,c,v,val,flags=map(pd.Series,np.array([b or [np.nan]*7 for b in bars]).T)
 rank=np.array(ranks)[cat]
 clean=flags.eq(0)&(c>0)&(o>0)&(hi>=np.maximum(o,c))&(lo<=np.minimum(o,c))&(lo>0)&(v>0)
 good=clean.rolling(61).min().eq(1)&(val.rolling(20).mean()>=1e7)&(rank>0)&(t>=head['start'])
 if not good.any():continue
 def depth(n,lag):return 1-lo.shift(lag).rolling(n).min()/hi.shift(lag).rolling(n).max()
 a,b,d=depth(28,28),depth(17,11),depth(10,1)
 coil=(b<.9*a)&(d<.9*b)&(d<.105)
 dry=v.rolling(5).mean()/v.shift(5).rolling(20).mean()
 rv=v/v.shift().rolling(20).mean()
 rs=[c/c.shift(k)-pd.Series((index/index.shift(k)).to_numpy()) for k in [63,126,252]]
 vol=c.pct_change(fill_method=None).rolling(63).std()*np.sqrt(252)
 cmf=(((2*c-hi-lo)/(hi-lo).replace(0,np.nan)).fillna(0)*v).rolling(20).sum()/v.rolling(20).sum()
 ema=c.ewm(span=50,adjust=False).mean();slow=c.ewm(span=200,adjust=False).mean()
 gates=(clean.rolling(253).min()==1)&(val.rolling(50).median()>=1e8)&(vol>.05)&(vol<=.55)&(cmf>.03)&(c>ema)&(ema>slow)&(c>=.85*hi.shift().rolling(252).max())&(rs[0]>0)&(rs[1]>0)&(rs[2]>0)&macro
 strength=((rs[1]+rs[2])*.5/vol.clip(lower=.15)).where(gates)
 up=c>c.rolling(50).mean()
 bo=(c>hi.shift(1).rolling(20).max())&(rv>=1.5)
 pb=up&(c<c.shift(5)*.97)&(c>c.shift(20))
 filters=[bo,pb,coil&up&(dry<.65),bo&coil&(cmf>0),pb&(cmf>0)&(dry<.8),up&(cmf>.05)&(rv>1.5)&(c>c.shift())]
 ret=[]
 for n in horizons:
  valid=(hi!=lo).shift(-1,fill_value=False)&(hi!=lo).shift(-n,fill_value=False)&clean.rolling(n).min().shift(-n).eq(1)
  ret.append((100*(c.shift(-n)*.9985/(o.shift(-1)*1.0015)-1)).where(valid))
 chunks.append(np.column_stack([t[good],np.full(good.sum(),j),rank[good],strength[good]]+[x[good] for x in filters+ret]))
 for i in np.flatnonzero(good&(t%126==j%126)&(t+90<len(t))&(rank<=500)):
  x=c.iloc[i-60:i+1].to_numpy()
  z=[x[-1]/x[-1-k]-1 for k in (5,20,60)]+[x[-1]/max(x[-20:])-1,np.mean((x[-20:]/x[-21:-1]-1)**2)**.5]
  twins.append([sym,dates[i],dates[i+90],int(rank[i]),*[round(y,5) for y in z],*[round(y.iloc[i],2) if np.isfinite(y.iloc[i]) else None for y in ret]])
A=np.concatenate(chunks);del chunks
result={}
for cap,low,high in [('Large',1,100),('Mid',101,250),('Small',251,99999)]:
 a=A[(A[:,2]>=low)&(A[:,2]<=high)]
 day=a[:,0].astype(int);idx=a[:,1]
 rules=dict(zip(['Breakout','Pullback','VCP + dry','Breakout + VCP + flow','Pullback + flow + dry','Price-volume accumulation'],a[:,4:10].T.astype(bool)))
 rules['RS + macro']=(pd.Series(a[:,3]).groupby(day).rank(method='min',ascending=False)<=6).to_numpy()
 result[cap]={k:[] for k in rules}
 for col,n in enumerate(horizons):
  r=a[:,10+col];market=pd.Series(r).groupby(day).transform('mean').values
  for name,mask in rules.items():
   use=[];until={}
   for i in np.flatnonzero(mask&(day+n<len(t))):
    if day[i]<until.get(idx[i],0):continue
    until[idx[i]]=day[i]+n;use.append(i)
   ix=np.asarray(use,dtype=int);ix=ix[np.isfinite(r[ix])];x=r[ix]
   row={'n':len(x),'lost':len(use)-len(ix)}
   if len(x):
    row.update({k:round(float(v),3) for k,v in dict(mean=x.mean(),median=np.median(x),win=100*(x>0).mean(),excess=(x-market[ix]).mean(),tail=np.percentile(x,10),trim=np.sort(x)[:max(1,int(len(x)*.99))].mean()).items()})
    row['pf']=round(float(x[x>0].sum()/-x[x<0].sum()),2) if (x<0).any() else None
   result[cap][name].append(row)
for key,value in [('horizons',result),('neighbors',twins)]:
 Path('hosted-assets/'+key+'.json').write_text(json.dumps(value,separators=(',',':'),allow_nan=False))
print(len(twins),result['Small']['RS + macro'])
