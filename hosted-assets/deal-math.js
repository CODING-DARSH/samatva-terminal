export function byClient(rows){
 const groups=new Map();
 for(const row of rows){
  const [date,symbol,,client,side,qty,price]=row;
  const key=symbol+'|'+client.toUpperCase().trim().replace(/\s+/g,' ');
  if(!groups.has(key))groups.set(key,{key,client,symbol,first:date,last:date,buy:0,sell:0,buyValue:0,sellValue:0,trades:[]});
  const g=groups.get(key),leg=side==='BUY'?'buy':'sell';
  g.trades.push(row);g[leg]+=qty;g[leg+'Value']+=qty*price;
  if(date<g.first)g.first=date;
  if(date>g.last)g.last=date;
 }
 return [...groups.values()].map(g=>({...g,net:g.buy-g.sell,ratio:g.buy?100*g.sell/g.buy:null,buyPrice:g.buy?g.buyValue/g.buy:null,sellPrice:g.sell?g.sellValue/g.sell:null}));
}
