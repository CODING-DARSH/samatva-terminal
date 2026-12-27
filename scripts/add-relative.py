from pathlib import Path
p=Path('scripts/rolling.py')
s=p.read_text()
i=s.index("tri=pd.read_csv")
j=s.index("def models")
s=s[:s.index('with gzip.open')]+s[i:s.index('state=pd.Series')]+s[s.index('with gzip.open'):i]+s[s.index('state=pd.Series'):j]+s[j:]
s=s.replace(' out=[]', ''' assert tri.index.is_unique
 index=tri.reindex(dates)
 macro=(tri.ewm(span=20,adjust=False).mean()>tri.ewm(span=50,adjust=False).mean())&(tri>tri.ewm(span=200,adjust=False).mean())
 track=pd.DataFrame({'close':tri,'ma':ma,'mom':tri.diff(63)}).dropna().loc[:dates[-1]].tail(126)
 Path('hosted-assets/regime-strip.json').write_text(json.dumps([[d,1 if x.close>x.ma and x.mom>0 else -1 if x.close<x.ma and x.mom<0 else 0] for d,x in track.iterrows()]))
 out=[]''').replace('  out.append(','''  # P7-inspired price and volume subset. Do not impute sector or consistency scores.
  rs=[c/c.shift(k)-pd.Series((index/index.shift(k)).to_numpy()) for k in [63,126,252]]
  vol=c.pct_change(fill_method=None).rolling(63).std()*np.sqrt(252)
  cmf=(((2*c-hi-lo)/(hi-lo).replace(0,np.nan)).fillna(0)*v).rolling(20).sum()/v.rolling(20).sum()
  ema=c.ewm(span=50,adjust=False).mean();slow=c.ewm(span=200,adjust=False).mean()
  gates=(clean.rolling(253).min()==1)&(val.rolling(50).median()>=1e8)&(vol>.05)&(vol<=.55)&(cmf>.03)&(c>ema)&(ema>slow)&(c>=.85*hi.shift().rolling(252).max())&(rs[0]>0)&(rs[1]>0)&(rs[2]>0)&macro.reindex(dates,fill_value=False).to_numpy()
  strength=((rs[1]+rs[2])*.5/vol.clip(lower=.15)).where(gates)
  out.append(''').replace('X[good]]','X[good],strength[good]]').replace('X=a[:,4:]','X=a[:,4:12]').replace(" base={'Pullback'", """ rank=pd.Series(a[:,12]).groupby(day).rank(method='min',ascending=False)
 base={'RS + macro':(rank<=6).to_numpy(),'Pullback'""")
s=s.replace("  rows={}","""  sample=test&np.isfinite(r)&(day%30==0)
  event=(r[sample]>0).astype(float)
  def error(pred):return round(float(np.mean((event-pred)**2)),4)
  calibration=dict(n=len(event),baseline=error((r[fit]>0).mean()),Logistic=error(logit[sample]),Boosted=error(np.clip(boost[sample],0,1)))
  rows={}""").replace("dict(year=year,train=","dict(year=year,calibration=calibration,train=")
p.write_text(s)

