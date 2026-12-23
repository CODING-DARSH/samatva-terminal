const Search=require('./symbol-search.cjs');let _data=null;function load(){return _data||(_data=require('./nse-equities.json'));}
const search=Search.createSearch(()=>load().symbols);
const CORE=['RELIANCE','TCS','INFY','HDFCBANK','ICICIBANK','ITC','LT','SUNPHARMA'];
module.exports={CORE,list:search.list,resolve:search.resolve,findNse:search.findNse,findBySymbol:search.findBySymbol,info:()=>{const d=load();return{source:d.source,sourceURL:d.sourceURL,count:d.symbols.length,total:d.symbols.length,error:null};}};
