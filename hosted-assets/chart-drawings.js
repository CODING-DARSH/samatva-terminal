const finite=Number.isFinite;
export const drawingTypes={level:'Price level',ray:'Price ray',trend:'Trend line',zone:'Price zone',fib:'Fibonacci retracement'};
export const singlePointDrawing=type=>type==='level'||type==='ray';
const levels=[0,.236,.382,.5,.618,.786,1];
const limit=40;
export const drawingColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():null;

export function validDrawings(rows){
 if(!Array.isArray(rows))return [];
 return rows.filter(row=>row&&Object.hasOwn(drawingTypes,row.type)&&typeof row.id==='string'&&
  Array.isArray(row.points)&&row.points.length===(singlePointDrawing(row.type)?1:2)&&
  row.points.every(point=>point&&finite(point.time)&&finite(point.price)&&point.price>0)).slice(-limit).map(({color,...row})=>{
   const paint=drawingColor(color);
   return paint?{...row,color:paint}:row;
  });
}

export function visibleDrawings(rows,times){
 return rows.filter(row=>row.points.every(point=>times.has(point.time)));
}

export function readDrawings(key){
 try{return validDrawings(JSON.parse(localStorage.getItem(key)||'[]'))}catch{return []}
}

export function writeDrawings(key,rows){
 localStorage.setItem(key,JSON.stringify(validDrawings(rows)));
}

export function drawAnnotations(ctx,rows,{times,x,y,start,left,right,top,height,ink,preview,labels}){
 if(!rows.length&&!preview)return;
 const coords=point=>({x:x(times.get(point.time)-start),y:y(point.price),price:point.price});
 const line=(a,b,color)=>{
  ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
 };
 ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,height);ctx.clip();ctx.lineWidth=1.4;
 ctx.textAlign='right';ctx.font='10px system-ui,sans-serif';
 for(const row of preview?[...rows,preview]:rows){
  const [a,b]=row.points.map(coords);
  if(!a||!finite(a.x)||!finite(a.y))continue;
  const drafting=row===preview;
  const color=drawingColor(row.color)||ink;
  ctx.setLineDash(drafting?[4,4]:[]);
  if(!b&&!singlePointDrawing(row.type)){
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(a.x,a.y,4,0,2*Math.PI);ctx.fill();continue;
  }
  if(singlePointDrawing(row.type)){
   line(row.type==='level'?{x:left,y:a.y}:a,{x:right,y:a.y},color);
   if(row.type==='level'||a.x<right){
    const text='Level '+a.price.toLocaleString('en-IN',{maximumFractionDigits:2});
    labels.push({y:a.y,text,color});
   }
  }else if(row.type==='trend'){
   line(a,b,color);
   if(drafting){
    ctx.fillStyle=color;
    for(const point of [a,b]){ctx.beginPath();ctx.arc(point.x,point.y,4,0,2*Math.PI);ctx.fill();}
   }
  }
  else if(row.type==='zone'){
   const x0=Math.min(a.x,b.x),y0=Math.min(a.y,b.y),w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y);
   ctx.save();ctx.globalAlpha*=.16;
   ctx.fillStyle=color;ctx.fillRect(x0,y0,w,h);ctx.restore();
   ctx.strokeStyle=color;ctx.strokeRect(x0,y0,w,h);
  }else{
   const from=Math.max(a.x,b.x);
   for(const ratio of levels){
    const price=b.price+(a.price-b.price)*ratio,yy=y(price);
    line({x:from,y:yy},{x:right,y:yy},color);
    if(right-from>70){
     labels.push({y:yy,text:(ratio*100).toFixed(1)+'% · '+price.toLocaleString('en-IN',{maximumFractionDigits:2}),color});
    }
   }
  }
 }
 ctx.restore();
}

export const axisBadgeCenter=(yy,top,height)=>Math.min(top+height-9,Math.max(top+9,yy));

export function drawAxisBadge(ctx,{left,top,height,y,color,ink,value,right,width,line=false,subtext=''}){
 const yy=y(value);
 if(!finite(yy)||(!line&&(yy<top||yy>top+height)))return;
 const hasSub=Boolean(line&&subtext);
 const boxH=hasSub?32:18;
 const half=boxH/2;
 const center=Math.min(top+height-half,Math.max(top+half,yy));
 const toRight=finite(right)&&finite(width);
 const size=toRight?Math.min(width,80):left-4,x=toRight?right+2:2;
 ctx.save();
 if(line&&yy>=top&&yy<=top+height){
  ctx.strokeStyle=color;ctx.lineWidth=1;ctx.setLineDash([2,3]);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.setLineDash([]);
 }
 ctx.fillStyle=color;ctx.fillRect(x,center-half,size,boxH);
 ctx.strokeStyle=ink;ctx.globalAlpha=.45;ctx.strokeRect(x+.5,center-half+.5,size-1,boxH-1);ctx.globalAlpha=1;
 ctx.font='600 11px system-ui,sans-serif';ctx.textAlign=toRight?'left':'right';ctx.fillStyle=ink;
 const direction=yy<top?'↑ ':yy>top+height?'↓ ':'';
 const label=direction+value.toLocaleString('en-IN',{minimumFractionDigits:1,maximumFractionDigits:2});
 if(hasSub){
  ctx.fillText(label,toRight?x+5:x+size-4,center-3,size-8);
  ctx.font='600 10px system-ui,sans-serif';ctx.globalAlpha=.88;
  ctx.fillText(subtext,toRight?x+5:x+size-4,center+10,size-8);
 }else{
  ctx.fillText(label,toRight?x+5:x+size-4,center+3.5,size-8);
 }
 ctx.restore();
}
