import {eligible} from '/research-depth-core.js';
import * as U from '/ui.js';import * as D from '/data.js';
export function buttons(data){return(data.guidanceCandidates||[]).map((c,i)=>'<button class="section" data-guidance-candidate="'+i+'">Review numeric target · FY'+c.periodEnd.slice(0,4)+' · '+U.num(c.lower)+'–'+U.num(c.upper)+'%</button>').join('')+(data.sourceStatements||[]).map((c,i)=>'<button class="section" data-guidance-candidate="'+i+'" data-guidance-kind="statement">Review qualitative statement · page '+c.page+'</button>').join('')}
export async function paint(root,ctx,symbol,documents=[]){
  const e=U.esc;
  root.innerHTML=U.loading('Opening management track record...');
  try{
    const {records}=await D.api('guidance-records?symbol='+encodeURIComponent(symbol));
    let filings=null;
    if(records.some(r=>r.scope!=='not-stated')){
      try{filings=await D.api('original-financials?symbol='+encodeURIComponent(symbol));}catch(err){if(D.cancelled(err))return;}
    }
    if(!ctx.valid())return;
    const rows=records.map(record=>({...record,outcome:outcome(record,filings)}));
    root.innerHTML=U.card('Management track record',U.note('Save a dated revenue-growth target after checking the original source. Targets are saved in this browser.')+
      (rows.length?U.table(['Target year end','Guidance','Reported growth','Outcome','Evidence'],rows.map(r=>[
        r.periodEnd,U.num(r.lower)+' to '+U.num(r.upper)+'%',r.outcome.actual==null?'Unavailable':U.num(r.outcome.actual)+'%',
        r.outcome.status,U.raw(U.link('Guidance',r.sourceURL).html+(r.outcome.current?' | '+U.link('Result',r.outcome.current).html+' | '+U.link('Prior year',r.outcome.prior).html:''))
      ])):U.empty('No reviewed targets saved.'))+
      rows.map(r=>'<div class="pad"><blockquote>'+e(r.quote)+'</blockquote><p class="small muted">'+e(r.speaker)+' | '+e(r.publishedDate)+' | '+e(r.scope)+'</p></div>').join('')+
      '<details class="research-disclosure"><summary>Add a reviewed target</summary><form id="guidance-add" class="pad form-grid">'+
      (documents.length?'<label>Choose a source document<select id="guidance-source"><option value="">Enter a source manually</option>'+documents.map((doc,i)=>'<option value="'+i+'">'+e(doc.publishedAt+' | '+doc.description)+'</option>').join('')+'</select></label>':'')+
      '<label>Original document URL<input type="url" name="sourceURL" required maxlength="2000"></label>'+
      '<label>Management speaker<input name="speaker" required maxlength="200"></label>'+
      '<label>Exact guidance excerpt<textarea name="quote" required maxlength="2000"></textarea></label>'+
      '<label>Guidance publication date<input type="date" name="publishedDate" required></label>'+
      '<label>Target fiscal year end<input type="date" name="periodEnd" required></label>'+
      '<label>Low growth (%)<input type="number" name="lower" min="-100" max="10000" step="any" required></label>'+
      '<label>High growth (%)<input type="number" name="upper" min="-100" max="10000" step="any" required></label>'+
      '<label>Accounting scope<select name="scope"><option value="not-stated">Not stated</option><option value="consolidated">Consolidated</option><option value="standalone">Standalone</option></select></label>'+
      '<label><input type="checkbox" required> I checked the speaker, dates, range and scope against the source.</label>'+
      '<button type="submit">Save reviewed target</button><p role="status"></p></form></details>');
    const picker=root.querySelector('#guidance-source');
    if(picker)picker.onchange=()=>{
      const doc=picker.value===''?null:documents[Number(picker.value)];
      if(!doc)return;
      const form=root.querySelector('form');
      form.elements.sourceURL.value=doc.url;
      const date=/^([0-9]{2})-([A-Za-z]{3})-([0-9]{4})/.exec(doc.publishedAt||'');
      const month=date?['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(date[2].toLowerCase())+1:0;
      form.elements.publishedDate.value=month?date[3]+'-'+String(month).padStart(2,'0')+'-'+date[1]:'';
    };
    root.querySelector('form').onsubmit=async ev=>{
      ev.preventDefault();
      const form=ev.currentTarget, button=form.querySelector('button'), status=form.querySelector('[role=status]');
      const values=Object.fromEntries(new FormData(form)), lower=Number(values.lower),upper=Number(values.upper);
      button.disabled=true;
      try{
        if(new URL(values.sourceURL).protocol!=='https:')throw Error('Use an HTTPS source URL.');
        if(!values.speaker.trim()||!values.quote.trim())throw Error('Enter the speaker and exact excerpt.');
        if(values.publishedDate>values.periodEnd||values.publishedDate>new Date().toISOString().slice(0,10))throw Error('Check the guidance publication date and fiscal year end.');
        if(lower>upper)throw Error('The low end cannot exceed the high end.');
        const workspace=await D.refreshWorkspace();
        await D.save({guidanceRecords:[...(workspace.guidanceRecords||[]),{...values,lower,upper,symbol,metric:'revenueGrowth'}]});
        if(ctx.valid()){if(ctx.onChange)ctx.onChange();else await paint(root,ctx,symbol,documents);}
      }catch(err){status.textContent=err.message;button.disabled=false;}
    };
    return{symbol,records:rows};
  }catch(err){if(ctx.valid())root.innerHTML=U.error(err);}
}

export function outcome(record,filings){
  if(record.scope==='not-stated')return{status:'Accounting scope unclear'};
  if(!filings)return{status:'Original filings unavailable'};
  const annual=eligible(filings.rows,record.scope,'annual');
  const result=annual.find(r=>r.period===record.periodEnd);
  const prior=annual.find(r=>r.period===(Number(record.periodEnd.slice(0,4))-1)+record.periodEnd.slice(4));
  if(!result||!prior||!Number.isFinite(result.revenue)||!(prior.revenue>0))return{status:'Comparable results unavailable'};
  const actual=(result.revenue/prior.revenue-1)*100;
  const tolerance=1e-9;
  return{actual,status:actual<record.lower-tolerance?'Below range':actual>record.upper+tolerance?'Above range':'Within range',current:result.sourceURL,prior:prior.sourceURL};
}
export function bind(root,ctx,symbol,data,onSaved){root.querySelectorAll('[data-guidance-candidate]').forEach(button=>button.onclick=()=>{const i=Number(button.dataset.guidanceCandidate),kind=button.dataset.guidanceKind||'numeric',c=(kind==='statement'?data.sourceStatements:data.guidanceCandidates)[i],dialog=document.createElement('dialog');dialog.className='guidance-dialog';dialog.innerHTML='<form><div class="folio-kicker">CHECK THE ORIGINAL SOURCE</div><h2>Review a guidance target</h2><blockquote>'+U.esc(c.quote)+'</blockquote><p class="small muted">'+(kind==='statement'?'Qualitative commitment · no automatic outcome match':'Annual revenue growth · '+U.esc(c.periodEnd))+' · page '+c.page+'. The extracted numbers stay tied to this exact excerpt.</p><a href="'+U.safeURL(data.document.url+'#page='+c.page)+'" target="_blank" rel="noopener noreferrer">Open original page ↗</a><label class="section">MANAGEMENT SPEAKER<input name="speaker" required minlength="3" maxlength="200" placeholder="Name and role shown in the source"></label><label class="section">ACCOUNTING SCOPE<select name="scope"><option value="not-stated">Not stated in source</option><option value="consolidated">Consolidated</option><option value="standalone">Standalone</option></select></label><label class="guidance-confirm section"><input type="checkbox" name="confirmed" required>I checked that this is management guidance, the stated period and any numbers match, and the excerpt is not an analyst question.</label><div class="actions section"><button class="primary">Save source review</button><button type="button" data-close>Cancel</button></div><div data-message role="status"></div></form>';document.body.append(dialog);const close=()=>{dialog.close();dialog.remove()};dialog.querySelector('[data-close]').onclick=close;dialog.addEventListener('cancel',()=>dialog.remove(),{once:true});ctx.cleanup(()=>dialog.remove());dialog.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const fields=new FormData(ev.target),save=ev.target.querySelector('button');save.disabled=true;try{await D.api('guidance-records',{method:'POST',body:{symbol,documentId:data.document.id,candidateIndex:i,candidateKind:kind,quote:c.quote,confirmed:fields.get('confirmed')==='on',speaker:fields.get('speaker'),scope:fields.get('scope'),revision:D.workspace.revision}});await D.refreshWorkspace();if(ctx.valid()){U.toast('Source review saved. Outcome comparison remains provisional.');close();onSaved?.()}}catch(err){if(ctx.valid())dialog.querySelector('[data-message]').textContent=err.message;save.disabled=false}};dialog.showModal()})}
