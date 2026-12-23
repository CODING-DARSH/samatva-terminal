'use strict';
const {XMLParser,XMLValidator}=require('fast-xml-parser');
const parser=new XMLParser({ignoreAttributes:false,removeNSPrefix:true,parseTagValue:false,processEntities:false});
const list=value=>value==null?[]:Array.isArray(value)?value:[value];
const text=value=>String(typeof value==='object'?value?.['#text']??'':value??'');
const members={
  promoters:['ShareholdingOfPromoterAndPromoterGroupMember'],
  fpi:['InstitutionsForeignPortfolioInvestorCategoryOneMember','InstitutionsForeignPortfolioInvestorCategoryTwoMember'],
  dii:['InstitutionsDomesticMember'],
  foreignInstitutions:['InstitutionsForeignMember'],
  mutualFunds:['MutualFundsOrUTIMember'],
  insurers:['InsuranceCompaniesMember'],
  pensions:['ProvidentFundsOrPensionFundsMember'],
  government:['GovernmentsMember'],
  governmentPromoter:['CentralGovernmentOrStateGovernmentSMember']
};
const namedAxes={
  MutualFundsOrUTI:'Domestic mutual funds / UTI',
  InstitutionsForeignPortfolioInvestorOne:'FPI category I',
  InstitutionsForeignPortfolioInvestorTwo:'FPI category II',
  OtherInstitutionsForeign:'Other foreign institutions',
  InsuranceCompanies:'Insurance companies',
  ProvidentFundsOrPensionFunds:'Provident / pension funds',
  CentralGovernmentOrStateGovernments:'Government promoter',
  CentralGovernmentOrPresidentOfIndia:'Central government',
  StateGovernmentsOrGovernors:'State government'
};
const local=value=>text(value).split(':').at(-1);
const normalizeName=name=>name.toUpperCase().replace(/\s+/g,' ').trim();
function setFact(map,key,value){
  if(map.has(key)&&map.get(key)!==value)map.set(key,null);
  else map.set(key,value);
}
function aggregate(map){
  return Object.fromEntries(Object.entries(members).map(([key,names])=>{
    const values=names.map(name=>map.get(name));
    return[key,values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null];
  }));
}
function parse(xml,period){
  if(XMLValidator.validate(xml)!==true)throw Error('Shareholding source is not valid XBRL.');
  const doc=parser.parse(xml).xbrl;
  if(!doc)throw Error('Shareholding source did not contain an XBRL instance.');
  const units=new Map(list(doc.unit).map(unit=>[unit['@_id'],local(unit.measure)]));
  const categories=new Map(),instant=new Map(),duration=new Map();
  for(const ctx of list(doc.context)){
    const id=ctx['@_id'],tags=list(ctx.scenario?.explicitMember),typed=list(ctx.scenario?.typedMember);
    if(ctx.period?.instant===period&&tags.length===1&&typed.length===0&&local(tags[0]['@_dimension'])==='CategoryOfShareholdersAxis'){
      categories.set(id,local(tags[0]));
    }
    if(tags.length||typed.length!==1)continue;
    const member=typed[0],axis=local(member['@_dimension']),category=namedAxes[axis.replace(/^DetailsOfSharesHeldBy/,'').replace(/Axis$/,'')];
    if(!category)continue;
    const domain=Object.entries(member).find(([key])=>key.endsWith('Domain'))?.[1];
    const label=text(domain).trim();
    if(!label)continue;
    const value={key:axis+'|'+label,category};
    if(ctx.period?.instant===period)instant.set(id,value);
    if(ctx.period?.endDate===period)duration.set(id,value);
  }
  const percentages=new Map(),shares=new Map(),namedShares=new Map(),namedPct=new Map(),names=new Map();
  function readFacts(facts,unit,validate,totals,named,multiplier){
    for(const fact of list(facts)){
      const id=fact['@_contextRef'],member=categories.get(id),holder=instant.get(id),raw=text(fact).trim(),value=Number(raw);
      if((!member&&!holder)||units.get(fact['@_unitRef'])!==unit||!raw||!validate(value))continue;
      if(member)setFact(totals,member,value*multiplier);
      if(holder)setFact(named,holder.key,value*multiplier);
    }
  }
  readFacts(doc.ShareholdingAsAPercentageOfTotalNumberOfShares,'pure',v=>Number.isFinite(v)&&v>=0&&v<=1,percentages,namedPct,100);
  readFacts(doc.NumberOfFullyPaidUpEquityShares,'shares',v=>Number.isSafeInteger(v)&&v>=0,shares,namedShares,1);
  for(const fact of list(doc.NameOfTheShareholder)){
    const context=duration.get(fact['@_contextRef'])||instant.get(fact['@_contextRef']);
    const name=text(fact).trim();
    if(context&&name&&name.length<=300)setFact(names,context.key,name);
  }
  const named=[];
  for(const context of instant.values()){
    const name=names.get(context.key),count=namedShares.get(context.key);
    if(name&&Number.isSafeInteger(count))named.push({name,category:context.category,shares:count,percent:namedPct.get(context.key)??null});
  }
  return {values:aggregate(percentages),shares:aggregate(shares),named};
}
function namedChanges(periods,comparable){
  const [now,prior]=periods;
  const identity=row=>row.category+'|'+normalizeName(row.name);
  const index=rows=>{
    const result=new Map();
    for(const row of rows||[]){
      const key=identity(row),old=result.get(key);
      if(!result.has(key))result.set(key,row);
      else if(!old||old.shares!==row.shares)result.set(key,null);
    }
    return result;
  };
  const a=index(now?.named),b=index(prior?.named);
  return [...new Set([...a.keys(),...b.keys()])].flatMap(key=>{
    const latest=a.get(key),previous=b.get(key),row=latest||previous;
    if(!row)return [];
    return [{name:row.name,category:row.category,current:latest?.shares??null,prior:previous?.shares??null,percent:latest?.percent??null,
      change:comparable&&latest&&previous?latest.shares-previous.shares:null,
      coverage:latest&&previous?'Both filings':latest?'Latest filing only':'Prior filing only'}];
  }).sort((a,b)=>(b.change??-Infinity)-(a.change??-Infinity)||(b.current??-Infinity)-(a.current??-Infinity));
}
function create(P){
  return async function get(symbol,governance,actions,history=false){
    const records=governance.sections?.ownership?.data||[];
    const unique=[...new Map([...records].reverse().map(row=>[row.period,row])).values()].sort((a,b)=>b.period.localeCompare(a.period)).slice(0,history?6:2);
    const periods=await Promise.all(unique.map(async row=>{
      let values={promoters:row.promoter},shares={},named=[],filedPromoter=null;
      let warning=null;
      try{
        const url=new URL(row.sourceURL);
        if(url.protocol!=='https:'||!['nsearchives.nseindia.com','nsearchives.nseindia.in'].includes(url.hostname)||!url.pathname.endsWith('.xml'))throw Error('XBRL link unavailable');
        const parsed=await P.cached('ownership-categories:v2:'+url.href,async()=>parse((await P.fetchRaw(url.href,{timeout:9000})).body,row.period),86400000);
        values={...parsed.values,promoters:parsed.values.promoters??row.promoter};
        shares=parsed.shares;named=parsed.named;filedPromoter=parsed.values.promoters;
      }catch{warning='Detailed shareholder categories unavailable.';}
      const promoterCheck=Number.isFinite(row.promoter)&&Number.isFinite(filedPromoter)&&!warning?
        {summary:row.promoter,xbrl:filedPromoter,state:Math.abs(row.promoter-filedPromoter)<=.02?'Agrees within rounding':'Difference'}:null;
      return {period:row.period,published:row.published,url:row.sourceURL,values,shares,named,warning,promoterCheck};
    }));
    const [latest,prior]=periods;
    const basisEvents=latest&&prior?(actions?.events||[]).filter(event=>event.date>prior.period&&event.date<=latest.period):[];
    const comparable=Boolean(latest&&prior&&actions?.exchangeAvailable&&actions?.providerAvailable&&!basisEvents.length);
    const basis=!latest||!prior?'Two filed periods are needed.':!actions?.exchangeAvailable||!actions?.providerAvailable?'Share change withheld: corporate-action coverage is incomplete.':basisEvents.length?'Share change withheld: a capital action falls between the filings.':'Share change uses comparable reported share counts.';
    return {symbol,periods:periods.map(({named,...row})=>row),comparable,basis,basisEvents,namedChanges:namedChanges(periods,comparable),transactions:governance.sections?.insiders?.data?.rows?.filter(row=>/promoter/i.test(row.category||'')).slice(0,12)||[],
      transactionSource:governance.sections?.insiders?.data?.sourceURL||null};
  };
}
module.exports={create,parse};
