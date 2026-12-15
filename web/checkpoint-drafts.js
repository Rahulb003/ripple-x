import {esc} from './ui.js'

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const fields=row=>Object.fromEntries(['state','start','end'].map(k=>[k,row.querySelector('[name='+k+']').value]))
const rows=form=>Object.fromEntries([...form.querySelectorAll('[data-task]')].map(row=>[row.dataset.task,fields(row)]))
const describe=v=>v.state==='Pending'?'Pending':v.state+' · start '+(v.start||'…')+' · '+(v.state==='Completed'?'finish ':'remaining ')+(v.end||'…')
export function setupDraft(form,{envId,username,passport,tracker}){
 const key='ripple.checkpoint.'+envId+'.'+passport.id+'.'+(username||'guest')
 const base=rows(form),version=tracker.version
 const banner=document.createElement('div');banner.className='draft-tools';form.prepend(banner)
 const save=form.querySelector('button.primary')
 let draft=null,waiting=false
 try{draft=JSON.parse(localStorage.getItem(key))}catch{}
 function clear(){try{localStorage.removeItem(key)}catch{}}
 function remember(){
  if(waiting)return
  const values=rows(form)
  const changes=Object.fromEntries(Object.keys(values).filter(k=>!equal(values[k],base[k])).map(k=>[k,{base:base[k],value:values[k]}]))
  const data={changes,version,day:form.elements.day.value,note:form.elements.note.value}
  try{localStorage.setItem(key,JSON.stringify(data));banner.textContent='Draft saved on this browser.'}
  catch{banner.textContent='Browser storage is unavailable. Keep this form open until you save.'}
 }
 form.addEventListener('input',remember);form.addEventListener('change',remember)
 function restore(){
  for(const row of form.querySelectorAll('[data-task]')){
   const id=row.dataset.task,item=Object.hasOwn(draft.changes,id)?draft.changes[id]:null
   if(!item||banner.querySelector('[data-conflict="'+id+'"]')?.value==='current')continue
   const state=row.querySelector('select');state.value=item.value.state;state.onchange()
   row.querySelector('[name=start]').value=item.value.start;row.querySelector('[name=end]').value=item.value.end
  }
  form.elements.day.value=Math.max(tracker.day,+draft.day||0);form.elements.note.value=draft.note||''
 }
 if(draft?.changes&&draft.version<=version){
  waiting=true;save.disabled=true
  const conflicts=Object.entries(draft.changes).filter(([id,x])=>base[id]&&!equal(x.base,base[id])&&!equal(x.value,base[id]))
  const newer=version!==draft.version
  const history=newer?tracker.history.filter(h=>h.version>draft.version).flatMap(h=>(h.changes||[]).map(c=>passport.model.tasks.find(task=>task.id===c.task)?.name||c.task)):[]
  banner.innerHTML='<strong>'+ (newer?'Review your draft against checkpoint '+version:'Unfinished checkpoint found')+'</strong>'+
   (newer?'<p>Draft from checkpoint '+draft.version+'. Updated tasks since then: '+esc([...new Set(history)].join(', ')||'None')+'. Changes you did not edit will use the current record.</p>':'')+
   conflicts.map(([id,x])=>'<label class="field">'+esc(passport.model.tasks.find(t=>t.id===id)?.name||id)+'<select data-conflict="'+esc(id)+'"><option value="current">Current · '+esc(describe(base[id]))+'</option><option value="draft">Draft · '+esc(describe(x.value))+'</option></select></label>').join('')+
   '<div class="actions"><button type="button" class="btn secondary" data-draft="resume">'+(newer?'Apply reviewed draft':'Resume draft')+'</button><button type="button" class="btn secondary" data-draft="discard">Discard draft</button></div>'
  for(const el of form.querySelectorAll('.checkpoint-register,.form-grid'))el.inert=true
  banner.onclick=e=>{
   const action=e.target.closest('[data-draft]')?.dataset.draft;if(!action)return
   if(action==='resume')restore()
   waiting=false;save.disabled=false
   for(const el of form.querySelectorAll('.checkpoint-register,.form-grid'))el.inert=false
   banner.replaceChildren();banner.onclick=null
   if(action==='resume')remember();else clear()
  }
 }
 return {clear}
}
