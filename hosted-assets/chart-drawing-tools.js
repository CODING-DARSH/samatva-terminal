import {drawingColor,drawingTypes,readDrawings,singlePointDrawing,visibleDrawings,writeDrawings} from '/chart-drawings.js';
import {esc,num,toast} from '/ui.js';

const palette=[['Amber','#e6ae54'],['Blue','#4f95e8'],['Teal','#28b49d'],['Red','#e06376'],['Purple','#a683e4'],['Slate','#8998ad']];
const options='<option value="">Theme default</option>'+palette.map(([label,color])=>'<option value="'+color+'">'+label+'</option>').join('');
const defaultKey='equora:drawing-color';
const defaultInk='#c29f63';

export const drawingMarkup='<details class="chart-tool-menu chart-draw-menu"><summary>Draw <span data-drawing-count></span></summary><div>'+
 '<button type="button" data-drawing-type="trend" aria-pressed="false" title="Draw a trend line. Hold Shift to bypass snapping.">Trend line</button>'+
 '<button type="button" data-drawing-type="level" aria-pressed="false">Price level</button>'+
 ['ray','zone','fib'].map(type=>'<button type="button" data-drawing-type="'+type+'" aria-pressed="false">'+drawingTypes[type]+'</button>').join('')+
 '<button type="button" data-undo-drawing>Undo last drawing</button><button type="button" data-redo-drawing disabled>Redo drawing</button><button type="button" data-drawing-list>Manage drawings</button></div></details>';
export const drawingPanel='<div class="chart-drawing-prompt" hidden><span role="status" data-drawing-instructions></span>'+
 '<div class="drawing-color-controls"><label>Line color <select data-drawing-palette>'+options+'<option value="custom">Custom</option></select></label>'+
 '<input type="color" data-drawing-custom aria-label="Custom drawing color"><button type="button" data-cancel-drawing>Cancel</button></div></div>'+
 '<dialog class="chart-drawings-dialog" aria-label="Chart drawings"><div class="chart-library-head"><h2>Chart drawings</h2><button type="button" data-close-drawings aria-label="Close chart drawings">×</button></div>'+
 '<p>Saved in this browser for this symbol and interval. The list shows drawings whose anchors are in the loaded history.</p>'+
 '<div class="chart-drawing-list"></div><button type="button" data-hide-drawings aria-pressed="false">Hide drawings</button></dialog>';

export function drawingTools(host,{symbol,frame,times,formatDate,redraw,beforePick}){
 const key='equora:chart-drawings:v1:'+symbol+':'+frame;
 const menu=host.querySelector('.chart-draw-menu'),dialog=host.querySelector('.chart-drawings-dialog');
 const prompt=host.querySelector('.chart-drawing-prompt'),list=dialog.querySelector('.chart-drawing-list');
 const instructions=prompt.querySelector('[data-drawing-instructions]');
 const buttons=host.querySelectorAll('[data-drawing-type]');
 const redo=menu.querySelector('[data-redo-drawing]'),undone=[];
 const undo=menu.querySelector('[data-undo-drawing]');
 const hide=dialog.querySelector('[data-hide-drawings]');
 let rows=readDrawings(key),type=null,first=null,hidden=false;
 let color=null;
 try{color=drawingColor(localStorage.getItem(defaultKey))}catch{}
 const paletteSelect=prompt.querySelector('[data-drawing-palette]');
 const custom=prompt.querySelector('[data-drawing-custom]');
 function syncColor(){
  paletteSelect.value=!color?'':palette.some(([,value])=>value===color)?color:'custom';
  custom.value=color||defaultInk;
 }
 function chooseColor(next){
  color=drawingColor(next);
  try{if(color)localStorage.setItem(defaultKey,color);else localStorage.removeItem(defaultKey)}catch{}
  syncColor();redraw();
 }
 syncColor();
 paletteSelect.onchange=()=>{
  if(paletteSelect.value==='custom'){custom.focus();return;}
  chooseColor(paletteSelect.value);
 };
 custom.oninput=()=>chooseColor(custom.value);
 const current=()=>visibleDrawings(rows,times);
 function show(){
  const shown=current();
  menu.querySelector('[data-drawing-count]').textContent=shown.length||'';
  undo.disabled=!shown.length;
  list.innerHTML=shown.length?shown.slice().reverse().map(row=>'<div><span><strong>'+esc(drawingTypes[row.type])+'</strong><small>'+
   row.points.map(point=>esc(formatDate(point.time)+' · '+num(point.price))).join(' → ')+'</small></span>'+
   '<div class="drawing-color-controls"><input type="color" value="'+(row.color||defaultInk)+'" data-recolor-drawing="'+esc(row.id)+'" aria-label="Change '+esc(drawingTypes[row.type])+' color">'+
   '<button type="button" data-remove-drawing="'+esc(row.id)+'" aria-label="Remove '+esc(drawingTypes[row.type])+'">Remove</button></div></div>').join(''):'<p>No drawings in this history window.</p>';
 }
 function save(next,history=false){
  if(!history){undone.length=0;redo.disabled=true}
  try{writeDrawings(key,next);rows=readDrawings(key);show();return true;}
  catch{toast('Drawings could not be saved in this browser.');return false;}
 }
 function syncSelection(){
  buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.drawingType===type)));
  prompt.hidden=!type;
  host.classList.toggle('is-drawing',Boolean(type));
 }
 function cancel(){
  if(!type)return false;
  type=null;first=null;syncSelection();redraw();
  return true;
 }
 buttons.forEach(button=>button.onclick=()=>{
  if(type===button.dataset.drawingType){cancel();return;}
  beforePick();type=button.dataset.drawingType;first=null;hidden=false;menu.open=false;
  hide.setAttribute('aria-pressed','false');hide.textContent='Hide drawings';
  syncSelection();
  instructions.textContent=singlePointDrawing(type)?drawingTypes[type]+' · Click or tap a price on the chart.':
   drawingTypes[type]+' · Drag between two candles, or tap the start and end.';
  redraw();
 });
 prompt.querySelector('[data-cancel-drawing]').onclick=cancel;
 undo.onclick=()=>{
  const last=current().at(-1);
  if(last&&save(rows.filter(row=>row.id!==last.id),true)){undone.push(last);redo.disabled=false;menu.open=false;redraw();}
 };
 redo.onclick=()=>{
  const item=undone.at(-1)
  if(item&&!rows.some(r=>r.id===item.id)&&save([...rows,item],true)){undone.pop();redo.disabled=!undone.length;menu.open=false;redraw()}
 };
 menu.querySelector('[data-drawing-list]').onclick=()=>{show();menu.open=false;dialog.showModal()};
 dialog.querySelector('[data-close-drawings]').onclick=()=>dialog.close();
 list.onclick=event=>{
  const button=event.target.closest('[data-remove-drawing]');
  if(button){save(rows.filter(row=>row.id!==button.dataset.removeDrawing));redraw();hide.focus()}
 };
 list.onchange=event=>{
  const picker=event.target.closest('[data-recolor-drawing]');
  if(!picker)return;
  const next=drawingColor(picker.value);
  if(next&&save(rows.map(row=>row.id===picker.dataset.recolorDrawing?{...row,color:next}:row))){
   [...list.querySelectorAll('[data-recolor-drawing]')].find(x=>x.dataset.recolorDrawing===picker.dataset.recolorDrawing)?.focus();
   redraw();
  }
 };
 hide.onclick=()=>{
  hidden=!hidden;hide.setAttribute('aria-pressed',String(hidden));hide.textContent=hidden?'Show drawings':'Hide drawings';redraw();
 };
 show();
 return {
  active:()=>type,
  cancel,
  items:()=>hidden?[]:current(),
  preview(point,dragStart){
   if(!type)return null;
   const points=(singlePointDrawing(type)?[point]:[first||dragStart,point]).filter(Boolean);
   return points.length?{type,points,color}:null;
  },
  pick(point,dragStart){
   if(!type||!(point?.price>0))return;
   if(!singlePointDrawing(type)&&!first){
    first=dragStart||point;
    if(!dragStart){
     instructions.textContent=drawingTypes[type]+' · Choose the end point.';
     redraw();
     return;
    }
   }
   if(first&&type!=='fib'&&first.time===point.time){instructions.textContent='Choose an end point on a different candle.';redraw();return;}
   if(first&&(type==='zone'||type==='fib')&&first.price===point.price){instructions.textContent='Choose a different price for the end point.';redraw();return;}
   if(save([...rows,{id:crypto.randomUUID(),type,points:first?[first,point]:[point],color}]))cancel();
  }
 };
}
