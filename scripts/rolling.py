"""Rebuild the forward research audit from the local archived panel, without network access."""
import sys,gzip,json,numpy as np,pandas as pd
from pathlib import Path
tri=pd.read_csv(sys.argv[2],index_col='date')['tri'].sort_index()
ma=tri.rolling(200).mean()
with gzip.open(sys.argv[1]) as f:
 h=json.loads(next(f)); dates=np.array(h['dates']);t=np.arange(len(dates))
 assert np.all(dates[1:]>dates[:-1])
 cat=np.asarray(h['catalogIndex'])
 assert np.all(np.array(h['catalogSchedule'])[cat[h['start']:]]<=dates[h['start']:])
 assert tri.index.is_unique
 index=tri.reindex(dates)
 macro=(tri.ewm(span=20,adjust=False).mean()>tri.ewm(span=50,adjust=False).mean())&(tri>tri.ewm(span=200,adjust=False).mean())
 track=pd.DataFrame({'close':tri,'ma':ma,'mom':tri.diff(63)}).dropna().loc[:dates[-1]].tail(126)
 Path('hosted-assets/regime-strip.json').write_text(json.dumps([[d,1 if x.close>x.ma and x.mom>0 else -1 if x.close<x.ma and x.mom<0 else 0] for d,x in track.iterrows()]))
 out=[]
 for j,line in enumerate(f):
  isin,sym,ranks,bars=json.loads(line)
  o,hi,lo,c,v,val,flags=map(pd.Series,np.array([b or [np.nan]*7 for b in bars]).T)
  rank=np.array(ranks)[cat]
  clean=(flags.eq(0)&(c>0)&(o>0)&(hi>=np.maximum(o,c))&(lo<=np.minimum(o,c))&(lo>0)&(v>0))
  good=clean.rolling(60).min().eq(1)&(val.rolling(20).mean()>=1e7)&(rank>0)&(t>=h['start'])&(t+30<len(t))
  if not good.any():continue
  def depth(n,lag):return 1-lo.shift(lag).rolling(n).min()/hi.shift(lag).rolling(n).max()
  a,b,d=depth(28,28),depth(17,11),depth(10,1)
  coil=(b<.9*a)&(d<.9*b)&(d<.105)
  dry=v.rolling(5).mean()/v.shift(5).rolling(20).mean()
  rv=v/v.shift().rolling(20).mean()
  X=np.stack([c/c.rolling(50).mean()-1,c/c.shift(20)-1,c/hi.shift().rolling(20).max()-1,rv.clip(0,5),dry.clip(0,4),d,coil,c/c.shift(5)-1],1)
  valid=(hi!=lo).shift(-1,fill_value=False)&(hi!=lo).shift(-30,fill_value=False)&clean.rolling(30).min().shift(-30).eq(1)
  ret=100*(c.shift(-30)*.9985/(o.shift(-1)*1.0015)-1)
  # P7-inspired price and volume subset. Do not impute sector or consistency scores.
  rs=[c/c.shift(k)-pd.Series((index/index.shift(k)).to_numpy()) for k in [63,126,252]]
  vol=c.pct_change(fill_method=None).rolling(63).std()*np.sqrt(252)
  cmf=(((2*c-hi-lo)/(hi-lo).replace(0,np.nan)).fillna(0)*v).rolling(20).sum()/v.rolling(20).sum()
  ema=c.ewm(span=50,adjust=False).mean();slow=c.ewm(span=200,adjust=False).mean()
  gates=(clean.rolling(253).min()==1)&(val.rolling(50).median()>=1e8)&(vol>.05)&(vol<=.55)&(cmf>.03)&(c>ema)&(ema>slow)&(c>=.85*hi.shift().rolling(252).max())&(rs[0]>0)&(rs[1]>0)&(rs[2]>0)&macro.reindex(dates,fill_value=False).to_numpy()
  strength=((rs[1]+rs[2])*.5/vol.clip(lower=.15)).where(gates)
  out.append(np.column_stack([t[good],np.full(good.sum(),j),rank[good],ret.where(valid)[good],X[good],strength[good]]))
A=np.concatenate(out);del out
state=pd.Series(np.select([(tri>ma)&(tri>tri.shift(63)),(tri<ma)&(tri<tri.shift(63))],[1,-1],0),index=tri.index).where(ma.notna()).reindex(dates).values
def models(X,fit):
 # Fit every fifth exchange date, never use outcomes crossing the cutoff.
 B=X[fit];y=(r[fit]>0).astype(float)
 mu=B.mean(0);sd=B.std(0).clip(.001)
 Z=np.c_[np.ones(len(B)),(B-mu)/sd];w=np.zeros(Z.shape[1])
 def sig(x):return 1/(1+np.exp(-np.clip(x,-35,35)))
 R=np.diag([0]+[len(y)*.002]*8)
 for _ in range(8):
  p=sig(Z@w);w-=np.linalg.solve((Z.T*(p*(1-p)))@Z+R,Z.T@(p-y)+R@w)
 logit=sig(w[0]+((X-mu)/sd)@w[1:])
 # Squared-error gradient boosting on binary outcomes, 16 shallow stumps.
 pred=np.full(len(X),y.mean())
 splits=[(i,v,B[:,i]<=v) for i in range(8) for v in np.unique(np.quantile(B[:,i],[.2,.4,.6,.8])) if v<B[:,i].max()]
 for _ in range(16):
  residual=y-pred[fit];best=-1
  for i,v,m in splits:
   n=m.sum();a=residual[m].mean();b=residual[~m].mean()
   gain=n*a*a+(len(B)-n)*b*b
   if gain>best:best=gain;step=(i,v,a,b)
  i,v,a,b=step;pred+=.25*np.where(X[:,i]<=v,a,b)
 return logit,pred
report={}
for cap,low,high in [('large',1,100),('mid',101,250),('small',251,99999)]:
 a=A[(A[:,2]>=low)&(A[:,2]<=high)]
 day=a[:,0].astype(int);idx=a[:,1];r=a[:,3];X=a[:,4:12]
 trend,mom,pivot,rv,dry,depth,vcp,week=X.T
 market=pd.Series(r).groupby(day).transform('mean').values
 rs=mom>pd.Series(mom).groupby(day).transform(lambda x:x.quantile(.8)).values
 up=trend>0
 rank=pd.Series(a[:,12]).groupby(day).rank(method='min',ascending=False)
 base={'RS + macro':(rank<=6).to_numpy(),'Pullback':up&(week<-.03)&(mom>0),'VCP':up&(vcp>0),'Dry volume':up&(dry<.65),'Breakout':(pivot>0)&(rv>=1.5),'RS leaders':rs&up,'Trend + tight':up&rs&(depth<.08)&(dry<.8),'Reversal':(mom<-.12)&(week>0)}
 report[cap]=[]
 for year in [2024,2025,2026]:
  start=str(year-1)+'-11-28';end=str(year)+'-11-28'
  fit=(dates[day+30]<start)&np.isfinite(r)&(day%5==0)
  test=(dates[day]>=start)&(dates[day+30]<end)
  logit,boost=models(X,fit)
  sample=test&np.isfinite(r)&(day%30==0)
  event=(r[sample]>0).astype(float)
  def error(pred):return round(float(np.mean((event-pred)**2)),4)
  calibration=dict(n=len(event),baseline=error((r[fit]>0).mean()),Logistic=error(logit[sample]),Boosted=error(np.clip(boost[sample],0,1)))
  rows={}
  for key,m in dict(base,Logistic=logit>=.55,Boosted=boost>=.55).items():
   ix=[];until={}
   for i in np.flatnonzero(m&test):
    if day[i]<until.get(idx[i],0):continue
    until[idx[i]]=day[i]+30
    ix.append(i)
   use=np.array(ix,dtype=int);use=use[np.isfinite(r[use])]
   x=r[use];ex=x-market[use];n=len(x)
   def mean(z):return round(float(z.mean()),3) if len(z) else None
   rows[key]=dict(n=n,missing=len(ix)-n,months=len(set(d[:7] for d in dates[day[use]])),avg=mean(x),median=round(float(np.median(x)),3) if n else None,edge=mean(ex),trim=mean(np.sort(x)[:int(n*.99)]),stress=mean((100+x)*.997*1.0015/(1.003*.9985)-100),tail=round(float(np.percentile(x,10)),3) if n else None,hits=[mean(100.*(x>z)) for z in (0,10,20)],states=[[len(z),mean(z)] for z in [x[state[day[use]]==s] for s in (1,0,-1)]])
  report[cap].append(dict(year=year,calibration=calibration,train=int(fit.sum()),rows=rows))
 print(cap,flush=True)
Path('hosted-assets/rolling.json').write_text(json.dumps(report,allow_nan=False,separators=(',',':')))

