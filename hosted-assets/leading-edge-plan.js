const price = value => typeof value==='number'&&Number.isFinite(value)&&value>0 ? value : null;
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;

export function validatePlan(value,symbol){
 if(!value||value.symbol!==symbol||!date(value.asOf))return null;
 const close=price(value.close);
 if(!close)return null;
 if(value.kind==='watch'){
  const trigger=price(value.trigger),stop=price(value.stop);
  if(!trigger||!stop||stop>=trigger)return null;
  return {symbol,asOf:value.asOf,close,kind:'watch',trigger,stop,reason:String(value.reason||'').slice(0,240)};
 }
 const low=price(value.low),cap=price(value.cap),stop=price(value.stop),target=price(value.target);
 if(!stop||!low||!cap||!target||!(stop<low&&low<=cap&&cap<target))return null;
 const cost=value.costPerSide??.005;
 if(cost!==.005&&(cost!==.0035||value.kind!=='conditional'||!price(value.resistance)||
    value.resistance<=target||!date(value.resistanceDate)||value.resistanceDate>value.asOf))return null;
 const risk=cap*(1+cost)-stop*(1-cost),reward=target*(1-cost)-cap*(1+cost);
 const stress=(target*.995-cap*1.005)/(cap*1.005-stop*.995);
 if(reward<risk||stress<(cost===.005?1:.8))return null;
 const priced={symbol,asOf:value.asOf,close,low,cap,stop,target,netR:reward/risk,
  costPerSide:cost,stressNetR:stress,
  reason:String(value.reason||'').slice(0,300),stopBasis:String(value.stopBasis||'').slice(0,150),
  resistance:price(value.resistance),resistanceDate:date(value.resistanceDate)?value.resistanceDate:null};
 if(value.kind==='open'&&date(value.opening)&&value.opening>value.asOf)
  return {...priced,kind:'open',opening:value.opening};
 if(value.kind!=='conditional'||!date(value.nextSession)||value.nextSession<=value.asOf||!(stop<close&&close<target))return null;
 const trigger=price(value.trigger);
 const position=close<low?'NEAR':close<=cap?'IN RANGE':'ABOVE RANGE';
 if(!trigger||trigger>cap||value.position!==position)return null;
 return {...priced,kind:'conditional',trigger,nextSession:value.nextSession,position};
}

export function readLinkedPlan(params,symbol){
 const value=params.get('le');
 if(!value||value.length>1300)return null;
 try{return validatePlan(JSON.parse(value),symbol)}catch{return null}
}

export function planStatus(plan,now=Date.now()){
 if(plan.kind==='watch')return 'Watch from saved close';
 if(plan.kind==='conditional'){
  if(now>=Date.parse(plan.nextSession+'T00:00:00+05:30')+86400000)return 'Dated setup · refresh Leading Edge';
  return plan.position==='ABOVE RANGE'?'Above range · wait for pullback':
    plan.position==='NEAR'?'Near entry · confirmation pending':'In range · confirmation pending';
 }
 return now>=Date.parse(plan.opening+'T09:15:00+05:30')?'Opening review elapsed':'Review at '+plan.opening+' open';
}
