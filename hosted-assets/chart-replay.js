import {day,readSetup,sweep} from './chart-review-core.js';
import * as U from '/ui.js';
export function replay(dialog,bars,symbol,frame){
 const min=Math.min(21,bars.length),max=bars.length;
 let cursor=Math.max(min,max-30),timer;
 const time=b=>frame==='intraday'?U.time(new Date(b.t).toISOString()):day(b.t);
 dialog.innerHTML='<header><strong>'+U.esc(symbol)+' · Closed candle replay</strong><button data-exit>Close</button></header>'+
 '<div class="cr-controls"><button data-prev>← Back</button><button data-play>Play</button><button data-next>Next →</button><select aria-label="Replay speed"><option value="1250">1×</option><option value="625">2×</option><option value="2500">½×</option></select><input aria-label="Last visible candle" type="range" min="'+min+'" max="'+max+'"><input aria-label="Replay through date" type="date" min="'+day(bars[min-1].t)+'" max="'+day(bars.at(-1).t)+'"></div><div data-scene></div><p>Arrow keys step one bar. Space plays or pauses. Dashed lines show the previous 20 bars. Prices may include later corporate action adjustments. Live evidence and saved drawings are hidden.</p>';
 const get=s=>dialog.querySelector(s),play=get('[data-play]');
 function pause(){clearInterval(timer);timer=null;play.textContent='Play'}
 function paint(){
  const prefix=bars.slice(0,cursor),data=prefix.slice(-70),b=data.at(-1),setup=readSetup(prefix,frame);
  const maxV=Math.max(1,...data.map(r=>r.v||0)),lo=Math.min(...data.map(r=>r.l)),hi=Math.max(...data.map(r=>r.h));
  const w=Math.max(330,Math.min(1080,dialog.clientWidth-35)),h=Math.min(440,Math.max(230,innerHeight*.49)),step=(w-78)/data.length,y=v=>20+(hi-v)/(hi-lo||1)*(h-105);
  let scene='<svg role="img" aria-label="Price and volume through '+U.esc(time(b))+'" viewBox="0 0 '+w+' '+h+'">';
  for(let i=0;i<=4;i++){
   const v=lo+i*(hi-lo)/4;
   scene+='<path d="M0 '+y(v)+'H'+(w-72)+'" stroke="var(--t-rule)"/><text x="'+(w-68)+'" y="'+(y(v)+4)+'">'+U.num(v,2)+'</text>';
  }
  if(setup)for(const level of [setup.floor,setup.ceiling])scene+='<path d="M'+((data.length-21)*step)+' '+y(level)+'H'+(w-72)+'" stroke="var(--t-accent)" stroke-dasharray="4 4"/>';
  data.forEach((r,i)=>{
   const x=(i+.5)*step,color=r.c>=r.o?'var(--t-up)':'var(--t-down)',v=(r.v||0)/maxV*42,sw=sweep(r,frame);
   scene+='<g fill="'+color+'" stroke="'+color+'"><title>'+U.esc(time(r))+' · '+U.num(r.c,2)+'</title><path d="M'+x+' '+y(r.h)+'V'+y(r.l)+'"/><rect x="'+(x-.3*step)+'" y="'+y(Math.max(r.c,r.o))+'" width="'+(.6*step)+'" height="'+Math.max(1,Math.abs(y(r.o)-y(r.c)))+'"/><rect opacity=".65" x="'+(x-.3*step)+'" width="'+(.6*step)+'" y="'+(h-23-v)+'" height="'+v+'"/></g>';
   if(sw)scene+='<circle cx="'+x+'" cy="'+(sw.side===1?y(r.l)+7:y(r.h)-7)+'" r="2.6" fill="var(--t-accent)"><title>'+U.esc(sw.title+' · '+sw.labels)+'</title></circle>';
  });
  get('[data-scene]').innerHTML='<h3>'+U.esc(time(b))+' · '+cursor+' / '+max+'</h3><p>'+['o','h','l','c'].map(k=>k.toUpperCase()+' '+U.num(b[k],2)).join('　')+'</p>'+scene+'<text x="0" y="'+(h-3)+'">'+U.esc(day(data[0].t))+'</text><text text-anchor="end" x="'+(w-72)+'" y="'+(h-3)+'">'+U.esc(day(b.t))+'</text></svg><b>'+U.esc(setup?.pattern||'Warming up')+' · '+U.esc(setup?.event?.title||'No sweep')+'</b>';
  get('[type=range]').value=cursor;get('[type=date]').value=day(b.t);get('[data-prev]').disabled=cursor===min;get('[data-next]').disabled=cursor===max;
  if(cursor===max)pause();
 }
 function move(n){cursor=Math.min(max,Math.max(min,n));paint()}
 function toggle(){if(timer)return pause();if(cursor===max)move(min);play.textContent='Pause';timer=setInterval(()=>{if(!dialog.open||document.hidden)return pause();move(cursor+1)},+get('select').value)}
 get('[data-prev]').onclick=()=>{pause();move(cursor-1)};get('[data-next]').onclick=()=>{pause();move(cursor+1)};
 get('[type=range]').oninput=e=>{pause();move(+e.target.value)};
 get('[type=date]').onchange=e=>{if(e.target.value){pause();move(bars.findLastIndex(b=>day(b.t)<=e.target.value)+1)}};
 get('select').onchange=()=>{if(timer){pause();toggle()}};
 play.onclick=toggle;get('[data-exit]').onclick=()=>dialog.close();
 dialog.onkeydown=e=>{if(e.target.matches('input,select')||e.altKey||e.ctrlKey)return;if(e.key===' '){e.preventDefault();toggle()}else if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();pause();move(cursor+(e.key==='ArrowLeft'?-1:1))}};
 dialog.addEventListener('close',()=>{pause();dialog.onkeydown=null},{once:true});
 dialog.showModal();paint();
}
