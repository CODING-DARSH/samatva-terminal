import requests,json,datetime as dt,csv,io,concurrent.futures as cf,pathlib
D=dt.date.today()
sectors=json.load(open("worker-src/cloud/rotation-sectors.json"))
root=pathlib.Path('research-series')
root.mkdir(exist_ok=True)
def load(sec):
 name=sec['name'].upper()
 out={"name":name,"id":sec['id']}
 try:
  res=requests.get("https://www.niftyindices.com/IndexConstituent/"+sec['csv'],timeout=9)
  out['members']=[r['Symbol'] for r in csv.DictReader(io.StringIO(res.text)) if r.get('Symbol')]
 except: pass
 for url in ['BackPage','Backpage.aspx']:
  try:
   fields=dict(name=name,indexName=name,startDate=(D-dt.timedelta(days=230)).strftime('%d %b %Y'),endDate=D.strftime('%d %b %Y'))
   r=requests.post("https://www.niftyindices.com/"+url+"/getTotalReturnIndexString",headers={'Referer':'https://www.niftyindices.com/reports/historical-data','X-Requested-With':'XMLHttpRequest'},json={'cinfo':str(fields)},timeout=10)
   a=r.json()['d']
   if isinstance(a,str):a=json.loads(a)
   if a:
    if name=='NIFTY 500':print(a[0],flush=True)
    out['data']=a
    break
  except Exception as e:
   if name=='NIFTY 500':print(str(e),flush=True)
 print(name,len(out.get('members',[])),len(out.get('data',[])),flush=True)
 (root/(sec['id']+'.json')).write_text(json.dumps(out))
with cf.ThreadPoolExecutor(5) as pool:list(pool.map(load,[dict(id='nifty500',name='Nifty 500',csv='ind_nifty500list.csv')]+sectors))
