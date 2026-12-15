import {esc,fmt} from './ui.js'
import {decisionLink} from './decision-links.js'

const btn=(name,text,primary=false)=>'<button type="button" class="btn '+(primary?'primary':'secondary')+'" data-op="'+name+'">'+text+'</button>'
const panel=(title,content)=>'<section class="panel"><header class="panel-head"><h2>'+title+'</h2></header><div class="padded">'+content+'</div></section>'
const message=e=>'<p class="delivery-error" role="alert">'+esc(e.message)+'</p>'
const option=(v,label)=>'<option value="'+esc(v)+'">'+esc(label)+'</option>'
function bind(form,submit){
 form.addEventListener('submit',async e=>{
  e.preventDefault();e.stopPropagation()
  const b=e.submitter||form.querySelector('[type=submit]')
  if(b.disabled)return
  b.disabled=true
  const error=form.querySelector('[role=alert]')
  error.textContent=''
  const controls=[...form.elements].filter(el=>el!==b&&!el.disabled)
  try{
   const request=submit(form)
   controls.forEach(el=>el.disabled=true)
   await request
  }catch(err){error.textContent=err.message}
  finally{controls.forEach(el=>el.disabled=false);b.disabled=false}
 })
}
const failure='<p class="delivery-error" role="alert"></p>'
const submit=text=>'<button type="submit" class="btn primary">'+text+'</button>'

export function mountDataTools(host,env,ctx){
 const path='/api/v1/environments/'+env.id
 const {api,openModal,load,navigate,toast}=ctx
 async function launch(model){
  const created=await api('/api/v1/environments','POST',model)
  await load(created.id);navigate('studio');toast('Release created')
 }
 async function templates(){
  const data=await api(path+'/operations')
  if(!host.isConnected)return
  host.innerHTML=panel('Spreadsheet import','<p>Paste task rows from Excel, Sheets or CSV. Review column assignments, teams and dependencies before creating a project.</p>'+btn('sheet','Import spreadsheet'))+
   panel('Release templates','<p>Start a fresh project from a saved model revision.</p><div class="ops-list">'+data.templates.map(t=>'<div class="ops-item"><span><strong>'+esc(t.name)+'</strong><small>'+t.tasks+' tasks · Revision '+t.revision+'</small></span><button type="button" class="btn secondary" data-template="'+esc(t.id)+'">Use template</button></div>').join('')+'</div>'+(env.role==='viewer'?'':btn('save-template','Save current model as template')))
 }
 function saveTemplate(){
  openModal('Save release template','<form id="template-form"><label class="field">Template name<input name="name" required maxlength="64" value="'+esc(env.model.name)+'"></label>'+failure+submit('Save template')+'</form>')
  bind(document.querySelector('#template-form'),async f=>{
   await api(path+'/templates','POST',{name:f.elements.name.value,revision:env.revision})
   ctx.closeModal();await templates();toast('Release template saved')
  })
 }
 async function useTemplate(id){
  const t=await api(path+'/templates/'+id)
  openModal('Start from template','<form id="launch-template"><p>'+esc(t.name)+' · '+t.model.tasks.length+' tasks and '+t.model.resources.length+' teams</p><label class="field">New project name<input name="name" required maxlength="64" value="'+esc(t.name)+'"></label>'+failure+submit('Create project')+'</form>')
  bind(document.querySelector('#launch-template'),f=>launch({...t.model,name:f.elements.name.value}))
 }
 function sheet(){
  openModal('Import spreadsheet','<form id="sheet-form"><div class="form-grid"><label class="field">Project name<input name="name" required maxlength="64"></label><label class="field">Deadline (days)<input type="number" min=".01" max="2000" step="any" name="deadline" required value="30"></label></div><label class="field">Spreadsheet rows<textarea name="text" required maxlength="80000" rows="6" placeholder="Task,Team,Days,Predecessors"></textarea></label><div id="column-map"></div>'+failure+submit('Preview rows')+'<div id="sheet-result" aria-live="polite"></div></form>',true)
  const f=document.querySelector('#sheet-form'),map=f.querySelector('#column-map'),result=f.querySelector('#sheet-result')
  let reviewed=null,headerText=null,sequence=0
  f.addEventListener('input',e=>{sequence++;reviewed=null;result.replaceChildren();if(e.target.name==='text'){map.replaceChildren();headerText=null}})
  bind(f,async()=>{
   const serial=++sequence,raw=f.elements.text.value
   const mapping=headerText===raw?Object.fromEntries([...map.querySelectorAll('select')].map(s=>[s.dataset.column,+s.value])):null
   const payload={name:f.elements.name.value,deadline:+f.elements.deadline.value,text:raw,mapping}
   const data=await api(path+'/spreadsheet/preview','POST',payload)
   if(serial!==sequence)return
   headerText=raw
   map.innerHTML='<h3>Column mapping</h3><div class="form-grid">'+Object.entries({name:'Task name',days:'Duration (days)',team:'Team',id:'Task ID (optional)',depends:'Predecessors (optional)'}).map(([k,label])=>'<label class="field">'+label+'<select name="'+k+'-mapping" data-column="'+k+'">'+option(-1,'Choose column')+data.headers.map((h,i)=>option(i,h||'Column '+(i+1))).join('')+'</select></label>').join('')+'</div>'
   for(const select of map.querySelectorAll('select'))select.value=String(data.mapping[select.dataset.column]??-1)
   if(data.errors.length){result.innerHTML='<ul class="delivery-error">'+data.errors.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';return}
   reviewed=data.model
   result.innerHTML='<h3>'+data.count+' tasks ready</h3><p>'+reviewed.resources.length+' teams, each starting with one slot.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Task</th><th>Team</th><th>Days</th><th>Predecessors</th></tr></thead><tbody>'+reviewed.tasks.map(t=>'<tr><td>'+esc(t.name)+'</td><td>'+esc(reviewed.resources.find(r=>r.id===t.team).name)+'</td><td>'+t.days+'</td><td>'+esc(t.depends.map(id=>reviewed.tasks.find(task=>task.id===id).name).join(', ')||'—')+'</td></tr>').join('')+'</tbody></table></div>'+btn('create-sheet','Create imported project',true)
   result.querySelector('button').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await launch(reviewed)}catch(err){f.querySelector('[role=alert]').textContent=err.message;b.disabled=false}}
  })
 }
 host.onclick=async e=>{
  try{const b=e.target.closest('button');if(b?.dataset.template)await useTemplate(b.dataset.template);if(b?.dataset.op==='sheet')sheet();if(b?.dataset.op==='save-template')saveTemplate()}catch(err){ctx.errorMessage(err)}
 }
 templates().catch(e=>host.innerHTML=message(e))
}

export function mountAccuracy(host,env,{api}){
 api('/api/v1/environments/'+env.id+'/operations').then(({accuracy:a})=>{
  const rate=(v,n)=>n?fmt(100*v/n)+'%':'—'
  const t=a.total
  host.innerHTML='<div class="delivery-stats">'+[['Observed releases',t.count],['Finished by forecast P90',rate(t.within_p90,t.count)],['Inside P10–P90',rate(t.inside,t.count)]].map(([l,v])=>'<div class="panel"><span class="field-label">'+l+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
   panel('Monthly forecast accuracy',t.count?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Month</th><th>Releases</th><th>By P90</th><th>Inside interval</th><th>Mean absolute P50 error</th></tr></thead><tbody>'+a.months.map(m=>'<tr><td>'+m.month+'</td><td>'+m.count+'</td><td>'+rate(m.within_p90,m.count)+'</td><td>'+rate(m.inside,m.count)+'</td><td>'+fmt(m.median_forecast_mae)+' days</td></tr>').join('')+'</tbody></table></div>':'<p>Record an observed completion and link it to a decision passport to see your first result.</p><a class="btn secondary" href="#evidence">Open evidence library</a>')+
   (t.count?panel('Observed outcomes','<div class="ops-list">'+a.releases.map(r=>'<div class="ops-item"><span><strong>'+esc(r.label)+'</strong><small>'+esc(r.date)+' · Actual day '+fmt(r.actual)+' · Predicted P90 day '+fmt(r.p90)+'</small></span><a class="lab-action" href="'+esc(decisionLink(env.id,'passports',{passport:r.run_id}))+'">Passport</a></div>').join('')+'</div>'):'')
 }).catch(e=>host.innerHTML=message(e))
}

export async function deadlineAlerts(env,ctx,scope=''){
 const path='/api/v1/environments/'+env.id
 const data=await ctx.api(path+'/operations')
 const editable=env.role!=='viewer'
 ctx.openModal('Risk notifications','<h3>Deadline alerts</h3><p>Workspace rules cover all open plans. Team rules flag plans with unfinished work for that team.</p>'+
  (editable?'<form id="deadline-rule"><label class="field">Alert scope<select name="scope">'+option('','Workspace')+env.model.resources.map(r=>option(r.id,r.name)).join('')+'</select></label><label class="field">Minimum on-time trials (%)<input type="number" name="threshold" min="0" max="100" value="'+(data.threshold??'')+'" placeholder="Off"></label><small>Leave blank to turn off this rule.</small>'+failure+submit('Save alert rule')+'</form>':'<p>Threshold '+(data.threshold??'off')+'</p>')+
  '<div class="ops-list">'+(data.alerts.map(a=>'<div class="ops-item"><span><strong>'+esc(a.name)+'</strong><small>'+fmt(a.on_time)+'% on time · '+esc(a.scope)+' threshold '+a.threshold+'% · Checkpoint '+a.version+'</small></span><a class="lab-action" href="'+esc(decisionLink(env.id,'whatif',{plan:a.run_id}))+'">Inspect plan</a></div>').join('')||'<p class="muted">No open tracked plans are flagged.</p>')+'</div><h3>Model risk signals</h3><ul class="compact-list">'+env.risks.map(r=>'<li><button data-act="risk" data-id="'+esc(r.id)+'">'+esc(r.title)+'</button></li>').join('')+'</ul>')
 if(editable){
  const f=document.querySelector('#deadline-rule')
  const previous=()=>f.elements.scope.value?(data.team_thresholds[f.elements.scope.value]??null):data.threshold
  f.elements.scope.value=scope
  const sync=()=>{f.elements.threshold.value=previous()??''}
  f.elements.scope.onchange=sync;sync()
  bind(f,async()=>{
   const v=f.elements.threshold.value,selected=f.elements.scope.value
   await ctx.api(path+'/deadline-alert','PUT',{team:selected||null,threshold:v===''?null:+v,previous:previous()})
   await deadlineAlerts(env,ctx,selected);ctx.toast('Alert rule saved')
  })
 }
}

export async function mountAllowance(host,env,ctx,planId=''){
 try{
  const path='/api/v1/environments/'+env.id
  const linked=planId?await ctx.api(path+'/runs/'+planId+'/tracking'):null
  const model=linked?.passport.model||env.model,t=linked?.tracker
  const remaining=model.tasks.filter(x=>!t||(!Object.hasOwn(t.completed,x.id)&&!Object.hasOwn(t.active,x.id)))
  const context=linked?esc(linked.passport.settings.name)+' · Checkpoint '+t.version+' · '+fmt((t.forecast||linked.passport.result).on_time)+'% on time':'Current model · Revision '+env.revision
  host.innerHTML=panel('How long can a task wait?','<p>'+context+'</p>'+(remaining.length?'<form id="allowance-form"><div class="form-grid"><label class="field">Pending task<select name="task">'+remaining.map(t=>option(t.id,t.name)).join('')+'</select></label><label class="field">Required on-time trials (%)<input name="target" type="number" required min="1" max="100" value="80"></label><label class="field">Test up to (whole days)<input type="number" name="maximum" required min="1" max="10" value="10"></label></div><p class="footnote">The task starts later in each trial. Its team slot stays reserved during the wait, and task priorities stay fixed.</p>'+failure+submit('Test start delays')+'</form><div class="allowance-result" aria-live="polite"></div>':'<p>All tasks have started or finished.</p>'))
  if(!remaining.length)return
  const f=host.querySelector('form'),result=host.querySelector('.allowance-result')
  let sequence=0
  f.addEventListener('input',()=>{sequence++;result.replaceChildren()})
  bind(f,async()=>{
   const serial=++sequence
   const p={task:f.elements.task.value,target:+f.elements.target.value,maximum:+f.elements.maximum.value,revision:linked?.passport.revision||env.revision,run_id:planId,checkpoint:t?.version||0}
   const data=await ctx.api(path+'/delay-allowance','POST',p)
   if(serial!==sequence)return
   result.innerHTML='<h3>'+(data.largest===null?'No tested delay meets the target':data.largest===0?'Only an immediate start meets the target':data.largest+' days of start delay meet the target')+'</h3><p>'+data.trials+' paired trials per delay · Deadline day '+fmt(data.deadline)+'</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Start delay</th><th>On time</th><th>P90 finish</th><th>Target</th></tr></thead><tbody>'+data.rows.map(r=>'<tr><td>'+r.days+' d</td><td>'+fmt(r.on_time)+'%</td><td>Day '+fmt(r.p90)+'</td><td>'+(r.meets?'Met':'Missed')+'</td></tr>').join('')+'</tbody></table></div>'
  })
 }catch(e){host.innerHTML=message(e)}
}
