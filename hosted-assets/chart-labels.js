export function drawPriceLabels(ctx, labels, {left, right, top, height, bg, ink, gutter=0, reserveY}) {
 const rowHeight=19, gap=3, inset=3;
 const minY=top+inset+rowHeight/2, maxY=top+height-inset-rowHeight/2;
 const placed=Array.isArray(reserveY)?reserveY.filter(Number.isFinite):(gutter&&Number.isFinite(reserveY)?[reserveY]:[]);
 const boxes=[],labelRows=[];
 ctx.save();
 ctx.font='600 12px system-ui,sans-serif';
 ctx.textBaseline='middle';
 ctx.textAlign='left';
 for(const label of labels){
  if(!Number.isFinite(label.y)||label.y<top||label.y>top+height)continue;
  if(labelRows.some(row=>row.text===label.text||(!label.priority&&Math.abs(row.y-label.y)<3)))continue;
  const solid=Boolean(label.solid);
  ctx.font=solid?'700 11px system-ui,sans-serif':'600 12px system-ui,sans-serif';
  const width=Math.ceil(ctx.measureText(label.text).width)+(solid?14:19);
  const inGutter=width+inset*2<=gutter;
  const x=inGutter?right+inset:right-width-inset;
  if(!inGutter&&x<(label.priority?inset:left+inset))continue;
  const preferred=Math.max(minY,Math.min(maxY,label.y));
  const candidates=[preferred];
  for(const row of placed)candidates.push(row-rowHeight-gap,row+rowHeight+gap);
  candidates.sort((a,b)=>Math.abs(a-preferred)-Math.abs(b-preferred));
  const center=candidates.find(row=>row>=minY&&row<=maxY&&
   (label.priority||Math.abs(row-preferred)<=44)&&placed.every(other=>Math.abs(other-row)>=rowHeight+gap-.01));
  if(center===undefined)continue;
  placed.push(center);
  labelRows.push(label);
  if(inGutter||Math.abs(center-label.y)>2){
   ctx.strokeStyle=label.color;
   ctx.lineWidth=1;
   ctx.beginPath();
   ctx.moveTo(right,label.y);
   ctx.lineTo(inGutter?x:right-inset,center);
   ctx.stroke();
  }
  const y=center-rowHeight/2;
  if(solid){
   ctx.fillStyle=label.color;
   ctx.fillRect(x,y,width,rowHeight);
   ctx.fillStyle=label.textColor||'#ffffff';
   ctx.fillText(label.text,x+7,center+.5);
  }else{
   ctx.fillStyle=bg;
   ctx.fillRect(x,y,width,rowHeight);
   ctx.strokeStyle=label.color;
   ctx.lineWidth=1;
   ctx.strokeRect(x+.5,center-rowHeight/2+.5,width-1,rowHeight-1);
   ctx.fillStyle=label.color;
   ctx.fillRect(x+1,center-rowHeight/2+1,3,rowHeight-2);
   ctx.fillStyle=ink;
   ctx.fillText(label.text,x+10,center);
  }
  boxes.push({x,y,width,height:rowHeight});
 }
 ctx.restore();
 return boxes;
}

export function drawStructureLabels(ctx,labels,boxes,bg){
 ctx.save();
 ctx.font='600 11px system-ui,sans-serif';
 ctx.textAlign='left';
 ctx.textBaseline='alphabetic';
 ctx.lineWidth=3;
 ctx.lineJoin='round';
 ctx.strokeStyle=bg;
 for(const label of labels){
  const {text,x,y,width,color,alpha}=label;
  if(boxes.some(box=>x-2<box.x+box.width&&x+width+2>box.x&&y-12<box.y+box.height&&y+3>box.y))continue;
  ctx.globalAlpha=alpha;
  ctx.fillStyle=color;
  ctx.strokeText(text,x,y);
  ctx.fillText(text,x,y);
 }
 ctx.restore();
}
