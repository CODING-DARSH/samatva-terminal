import csv,gzip,json,sys,statistics as st
from pathlib import Path
root=Path.home()/'OneDrive/Desktop'
trial=root/'leading_edge_trial_screener'
app=root/'Leading Edge v15.1 Data/APP'
work=Path(sys.argv[1])
f=gzip.open(work/'ema-five-year-panel.ndjson.gz')
h=json.loads(next(f));dates=h['dates']
picks=[]
for file,model in [('RISK_FIRST_TRADES','Risk First'),('POSITIONAL_1_4M_TRADES','Positional'),('VCP_REPLAY','VCP')]:
 for r in csv.DictReader(open(trial/'output'/(file+'.csv'),encoding='utf-8-sig')):
  date=r.get('signal_date') or r.get('date') or dates[dates.index(r['entry_date'])-1]
  picks.append(dict(date=date,symbol=r['symbol'],model=model))
names=set(p['symbol'] for p in picks)
bars={}
for l in f:
 _,s,_,b=json.loads(l)
 if s in names:bars[s]=b if s not in bars else None
tri={r['date']:float(r['tri']) for r in csv.DictReader(open(app/'official_data/nifty500_tri.csv'))}
delivery={}
for i,date in enumerate(dates):
 path=trial/'cache/vcp_delivery'/(date+'.csv.gz')
 paths=list((app/'delivery_cache').glob(date.replace('-','')+'*.csv'))
 if not paths and not path.exists():continue
 with (open(paths[-1],'rt',encoding='utf-8-sig') if paths else gzip.open(path,'rt')) as src:
  reader=csv.reader(src,skipinitialspace=True)
  headers=[s.strip() for s in next(reader)]
  if 'DELIV_QTY' not in headers:continue
  j=headers.index('DELIV_QTY');k=headers.index('TTL_TRD_QNTY')
  for r in reader:
   if not r or r[0] not in names or 'SERIES' in headers and r[1].strip()!='EQ':continue
   try:
    q=float(r[j]);v=float(r[k])
    if 0<=q<=v and v>0:delivery[i,r[0]]=(q,100*q/v)
   except:pass
def valid(b):return b and b[6]==0 and min(b[:5])>0 and b[1]>=max(b[0],b[3]) and b[2]<=min(b[0],b[3])
def flow(b,s,i):
 if i<252 or not all(valid(x) for x in b[i-251:i+1]) or not all((j,s) in delivery for j in range(i-7,i+1)):return
 seq=list(range(i,i-8,-1))
 q,d=zip(*(delivery[j,s] for j in seq))
 t=[b[j][5]/1e5 for j in seq]
 c=[100*(b[j][3]/b[j-1][3]-1) for j in seq]
 mean=st.mean(d[1:]);sd=st.stdev(d[1:]);qty=st.mean(q[1:]);rel=t[0]/st.mean(t[1:])
 def streak(sign):
  for j in range(8):
   if (q[j]<qty*1.15 and d[j]<max(45,mean+4)) or c[j]*sign<(-.75 if sign==1 else .75):return j
  return 8
 values=[a*x for a,x in zip(t,d)]
 if not sum(values):return
 bias=100*sum(x*((y>0)-(y<0)) for x,y in zip(values,c))/sum(values)
 return dict(symbol=s,available=True,close=b[i][3],change=c[0],turnover=t[0],relativeTurnover=rel,deliveryPct=d[0],deliveryZScore=(d[0]-mean)/sd if sd>1 else None,netDeliveryBiasPct=bias,accumulationStreak=streak(1),distributionStreak=streak(-1),flowRegime='DISTRIBUTION_WARNING' if c[0]<=-1.5 and rel>=1.5 and d[0]>=45 else 'NEUTRAL',high=max(x[1] for x in b[i-251:i+1]))
with open(work/'paired-input.ndjson','w') as out:
 for p in sorted(picks,key=lambda x:x['date']):
  s=p['symbol'];b=bars.get(s)
  if not b or p['date'] not in dates: print(json.dumps(p),file=out);continue
  i=dates.index(p['date']);a=i
  while a>=0 and valid(b[a]) and dates[a] in tri:a-=1
  start=max(a+1,i-699)
  if i-start>=79:
   p['bars']=[[dates[j],*b[j][:5],tri[dates[j]]] for j in range(start,i+1)]
   p['flows']=[flow(b,s,j) for j in range(i-20,i+1)]
   for n in [7,30,42]:
    path=b[i+1:i+n+1]
    if len(path)==n and all(valid(x) for x in path) and all(x[1]>x[2] for x in [path[0],path[-1]]):
     p['net'+str(n)]=round(100*(path[-1][3]/path[0][0]-1)-.5,4)
  print(json.dumps(p),file=out)
print('cases',len(picks),'delivery rows',len(delivery))

