import {swingNames} from '/chart-intelligence.js';
import {esc,num} from '/ui.js';

export function briefHTML(bars,index,{pivot,formatDate}){
 const bar=bars[index],structure=bar?.structure;
 if(!structure)return '';
 const swing=(point,side)=>point?swingNames[point.type]+' · '+num(point.value):'Awaiting swing '+side;
 const setup=bar.context,breakEvent=structure.lastBreak;
 const ranges=setup?'High '+num(setup.high)+' / low '+num(setup.low):'Needs 20 previous bars';
 const width=Number.isFinite(setup?.percentile)?'Bandwidth in '+num(setup.percentile,0)+'th percentile':Number.isFinite(bar.bandwidth)?num(bar.bandwidth,1)+'% Bollinger bandwidth':'More history required';
 const volume=Number.isFinite(bar.rvolStudy)?num(bar.rvolStudy,2)+'× RVOL':'RVOL unavailable';
 const tile=(label,value,detail)=>'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(detail)+'</small></div>';
 const events=bars.slice(Math.max(0,index-79),index+1).flatMap(row=>row.structure.events)
  .filter(event=>!event.type.startsWith('Sweep')).slice(-8).reverse();
 const details=events.length?'<details class="chart-event-tape"><summary>Structure timeline <span>· '+esc(formatDate(bar.t))+'</span></summary><div>'+
  events.map(event=>'<button type="button" data-chart-jump="'+event.known+'"><strong>'+esc(swingNames[event.type]||event.type)+'</strong><span>'+esc(num(event.price))+' · '+(event.pivot==null?'Closed ':'Confirmed ')+esc(formatDate(bars[event.known].t))+'</span></button>').join('')+
  '<p>HH / HL / LH / LL label confirmed pivots. A hollow marker shows when the '+pivot+' right-side bars had closed. BOS is a close through an unbroken swing. CHoCH is the first such break against the preceding direction.</p></div></details>':'';
 return '<div class="chart-brief-grid">'+
  tile('Swing structure',swing(structure.high,'high'),swing(structure.low,'low'))+
  tile('Last structure break',breakEvent?breakEvent.type+' · '+num(breakEvent.price):'No confirmed break',breakEvent?formatDate(bars[breakEvent.known].t):pivot+' bars to confirm a swing')+
  tile('Prior range',setup?.state||'Building range',ranges)+
  tile('Volatility & volume',setup?.compressed?'Range compression':volume,setup?.compressed?width+' · '+volume:width)+
  '</div>'+details;
}
