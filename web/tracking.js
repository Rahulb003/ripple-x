import {todayBoard,summaryActions} from './today.js'
import {decisionLink} from './decision-links.js'
import {setupDraft} from './checkpoint-drafts.js'
import {esc,fmt,icon} from './ui.js'
import {distChart} from './visuals.js'

const compact=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2})
const delta=n=>(n>0?'+':'')+compact(n)
const preferred=new Map()
export function selectDelivery(envId,runId){preferred.set(envId,runId)}
const panel=(title,content,end='')=>'<section class="panel"><header class="panel-head"><h2>'+title+'</h2>'+end+'</header>'+content+'</section>'

function historyChart(original,tracker,deadline){
 const points=[{day:0,...original},...tracker.history]
 const min=Math.max(0,Math.floor(Math.min(deadline,...points.map(p=>p.p10))-1))
 const max=Math.ceil(Math.max(deadline,...points.map(p=>p.p90))+1)
 const x=i=>42+510*i/Math.max(1,points.length-1),y=d=>137-105*(d-min)/(max-min)
 const positions=k=>points.map((p,i)=>[x(i),y(p[k])].join(','))
 const low=positions('p10'),high=positions('p90')
 const guides=[min,(min+max)/2,max].map(d=>'<path d="M42 '+y(d)+'H552" class="plot-grid"/><text x="35" y="'+(y(d)+3)+'" text-anchor="end">'+fmt(d)+'d</text>').join('')
 return '<svg class="delivery-chart" role="img" viewBox="0 0 590 171" aria-label="Forecast P90 and P10 to P90 range by checkpoint, ordered from the original forecast to the latest report">'+guides+'<path d="M42 '+y(deadline)+'H552" class="plot-deadline"/><polygon points="'+high.concat(low.reverse()).join(' ')+'" fill="var(--lime)" opacity=".12"/><polyline points="'+high.join(' ')+'" class="plot-change"/>'+[...new Set([0,points.length-1])].map(i=>'<path d="M'+x(i)+' '+y(points[i].p10)+'V'+y(points[i].p90)+'" stroke="var(--lime)" opacity=".6"/><circle cx="'+x(i)+'" cy="'+y(points[i].p90)+'" r="4" fill="var(--lime)"/>').join('')+'<text x="42" y="160">Original</text>'+(tracker.history.length?'<text x="552" y="160" text-anchor="end">Checkpoint '+tracker.version+' · day '+compact(tracker.day)+'</text>':'')+'</svg>'
}

export function mountDelivery(host,env,ctx){
 const {api,openModal,closeModal,toast,runDetail,today,username}=ctx
 let checkpointToOpen=ctx.checkpoint
 const path='/api/v1/environments/'+env.id
 let activeId=ctx.plan||preferred.get(env.id),response=null,ticket=0,filter='all',summaries=[]
 const canEdit=env.role!=='viewer'
 const control=(action,text,primary=false)=>'<button type="button" data-delivery="'+action+'" class="btn '+(primary?'primary':'secondary')+'">'+esc(text)+'</button>'
 const defaultRun=()=>env.runs.find(r=>r.settings.mode==='baseline')?.id||env.runs[0]?.id
 function error(e){if(host.isConnected)host.querySelector('.delivery-error').textContent=e.message}
 function notice(msg){return '<p class="delivery-note">'+esc(msg)+'</p>'}
 if(!env.runs.length){
  const prompt=canEdit?'<p>Save a simulation to start recording delivery progress.</p><div class="actions"><button class="btn primary" data-act="simulate">Run simulation</button></div>':'<p>Delivery tracking becomes available when an editor saves a simulation.</p>'
  host.innerHTML=panel('Choose a saved plan','<div class="padded">'+prompt+'</div>')
  return
 }
 host.innerHTML='<div class="delivery-error" role="alert"></div><div class="tracker-view"><p class="empty">Loading release tracker…</p></div>'
 const view=host.querySelector('.tracker-view')
 async function read(){
  const serial=++ticket
  const list=await api(path+'/trackers')
  if(!host.isConnected||serial!==ticket)return
  summaries=list
  if(!env.runs.some(r=>r.id===activeId))activeId=list.find(s=>!s.closed)?.run_id||list[0]?.run_id||defaultRun()
  const data=await api(path+'/runs/'+activeId+'/tracking')
  if(!host.isConnected||serial!==ticket)return
  response=data;preferred.set(env.id,activeId);draw()
  if(checkpointToOpen){
   const version=Number(checkpointToOpen);checkpointToOpen=null
   if(data.tracker.history.some(h=>h.version===version))inspectCheckpoint(version)
   else error(new Error('This checkpoint is unavailable in the selected plan.'))
  }
 }
 function stateOf(id){return Object.hasOwn(response.tracker.completed,id)?'Completed':Object.hasOwn(response.tracker.active,id)?'In progress':'Pending'}
 function tableRows(){
  const {passport:p,tracker:t}=response,f=t.forecast||p.result,day=t.day
  const scale=Math.max(1,day,...Object.values(f.schedule).map(s=>s[1]),...Object.values(p.result.schedule).map(s=>s[1]))
  const tasks=p.model.tasks.filter(task=>filter==='all'||stateOf(task.id)===filter)
  return tasks.map(task=>{
   const saved=p.result.schedule[task.id],current=f.schedule[task.id],state=stateOf(task.id),shift=current[1]-saved[1]
   const rect=(arr,c)=>'<i class="'+c+'" style="left:'+100*arr[0]/scale+'%;width:'+100*(arr[1]-arr[0])/scale+'%"></i>'
   return '<tr><td>'+esc(task.name)+'</td><td><span class="delivery-state '+(state==='Completed'?'done':state==='Pending'?'pending':'working')+'">'+state+'</span></td><td><div class="delivery-track" aria-label="Original days '+saved.join(' to ')+', updated days '+current.join(' to ')+'">'+rect(saved,'original')+rect(current,'updated')+'<i class="today" style="left:'+day/scale*100+'%"></i></div></td><td>'+compact(current[1])+' d</td><td>'+delta(shift)+' d</td></tr>'
  }).join('')||'<tr><td colspan="5">No tasks in this state.</td></tr>'
 }
 function draw(){
  const {passport:p,tracker:t}=response,base=p.result,f=t.forecast||base,model=p.model
  const count=model.tasks.length,done=Object.keys(t.completed).length,wip=Object.keys(t.active).length
  const label=t.evidence_id?'Outcome recorded':t.version?'Tracking':'Awaiting first checkpoint'
  const chooser='<label class="field">Saved scenario<select id="delivery-plan">'+env.runs.map(r=>{const info=summaries.find(v=>v.run_id===r.id);return '<option value="'+r.id+'" '+(r.id===activeId?'selected':'')+'>'+esc(r.settings.name)+(info?(info.closed?' · closed':' · tracking'):'')+'</option>'}).join('')+'</select></label>'
  const stats=[['P90 finish',compact(f.p90)+' d','Original '+compact(base.p90)+' d'],['On-time trials',compact(f.on_time)+'%','Original '+compact(base.on_time)+'% · Deadline '+compact(model.deadline)+' d'],['Completed tasks',done+' / '+count,wip+' in progress']]
  const action=t.evidence_id?'<a class="btn secondary" href="#evidence" data-act="delivery-evidence" data-id="'+esc(t.close_request.origin)+'">Open evidence library</a>':canEdit?control('edit',t.version?'Update checkpoint':'Record first checkpoint',true)+(done===count?control('close','Record final outcome'):''):''
  if(today){
   view.innerHTML='<div class="delivery-toolbar">'+chooser+'<div>'+control('passport','View passport')+action+'</div></div><div class="page-stack" id="today-board"></div>'
   const board=view.querySelector('#today-board')
   todayBoard(board,env,response,{...ctx,refreshTracker:read,editTask:(id)=>editCheckpoint(id)})
   api(path+'/operations').then(data=>{
    if(!board.isConnected)return
    const flag=data.alerts.find(a=>a.run_id===p.id)
    if(flag){
     const warning=document.createElement('section');warning.className='panel padded deadline-warning'
     warning.innerHTML='<div class="ops-header"><div><h2>Deadline at risk</h2><p>'+compact(flag.on_time)+'% of trials met the deadline. '+esc(flag.scope)+' threshold '+flag.threshold+'%.</p></div><a class="btn secondary" href="'+esc(decisionLink(env.id,'whatif',{plan:p.id}))+'">Inspect in What-if Studio</a></div>'
     board.prepend(warning)
    }
   }).catch(error)
   view.querySelector('#delivery-plan').onchange=e=>switchPlan(e.target.value)
   return
  }
  const chart=t.version?historyChart(base,t,model.deadline)+'<div class="delivery-key"><span>P90 finish</span><span>P10–P90 range</span><span>Deadline</span></div>':'<div class="padded"><span class="field-label">Cumulative completion distribution</span>'+distChart(base.quantiles)+'<p class="footnote">In the original simulation, the middle 80% of finishes fell between days '+compact(base.p10)+' and '+compact(base.p90)+'.</p></div>'
  view.innerHTML='<div class="delivery-toolbar">'+chooser+'<div>'+control('passport','View passport')+action+'</div></div><div class="delivery-stats">'+stats.map(([a,b,c])=>'<div class="panel"><span class="field-label">'+a+'</span><strong>'+b+'</strong><small>'+c+'</small></div>').join('')+'</div><div class="delivery-summary">'+panel(t.version?'Forecast history':'Original forecast',chart,'<span class="neutral-badge">'+(t.version?'Checkpoint '+t.version:'Original forecast')+'</span>')+
  panel('Checkpoint status','<div class="padded"><span class="live-tag">'+label+'</span><h3 class="delivery-day">Day '+compact(t.day)+'</h3><div class="progress-strip" role="img" aria-label="'+done+' completed, '+wip+' in progress"><i style="width:'+100*done/count+'%"></i><b style="width:'+100*wip/count+'%"></b></div><p class="explain">'+(t.evidence_id?'Actual finish on day '+compact(f.p50)+'. Difference from the original median forecast: '+delta(f.p50-base.p50)+' days.':t.version?done+' completed, '+wip+' in progress, '+(count-done-wip)+' pending. Pending work is scheduled from day '+compact(t.day)+'.':'Record actual timings and remaining work to update this forecast.')+'</p></div>')+'</div>'+
  panel('Task schedule','<div class="table-wrap"><table class="data-table delivery-table"><thead><tr><th>Task</th><th>Status</th><th>Original / updated</th><th>Finish day</th><th>Shift</th></tr></thead><tbody id="delivery-rows">'+tableRows()+'</tbody></table></div><p class="pulse-caption">Gray bars show the saved plan. Green bars show recorded timings or updated nominal estimates.</p>', '<select class="delivery-select" id="delivery-filter" aria-label="Filter task state">'+['all','Pending','In progress','Completed'].map(v=>'<option '+(filter===v?'selected':'')+' value="'+v+'">'+(v==='all'?'All tasks':v)+'</option>').join('')+'</select>')+
  (t.history.length?panel('Checkpoint log','<div class="table-wrap"><table class="data-table"><thead><tr><th>Checkpoint</th><th>Elapsed days</th><th>Completed</th><th>P90 finish</th><th>Note</th></tr></thead><tbody>'+t.history.slice().reverse().map(h=>'<tr><td><button class="lab-action" data-history="'+h.version+'">Checkpoint '+h.version+'</button></td><td>'+compact(h.day)+'</td><td>'+h.completed+'</td><td>'+compact(h.p90)+' d</td><td class="delivery-notes">'+esc(h.note||'—')+'</td></tr>').join('')+'</tbody></table></div>'):'')
  view.querySelector('#delivery-plan').onchange=e=>switchPlan(e.target.value)
  view.querySelector('#delivery-filter').onchange=e=>{filter=e.target.value;view.querySelector('#delivery-rows').innerHTML=tableRows()}
 }
 function switchPlan(id){
  activeId=id;filter='all';view.innerHTML='<p class="empty">Loading release…</p>'
  if(location.search)history.replaceState(null,'',location.pathname+location.hash)
  read().catch(error)
 }
 function bindForm(id,submit){
  const f=document.getElementById(id)
  f.addEventListener('submit',async e=>{
   e.preventDefault();e.stopPropagation()
   const button=e.submitter||f.querySelector('button.primary');if(button.disabled)return;button.disabled=true
   try{await submit(f);closeModal();await read();toast(id==='checkpoint-form'?'Checkpoint saved':'Outcome added to the evidence library')}
   catch(err){
    const box=f.querySelector('[role=alert]');box.textContent=err.message
    if(id==='checkpoint-form'&&err.status===409){
     const review=document.createElement('button');review.type='button';review.className='btn secondary';review.textContent='Review latest checkpoint'
     review.onclick=async()=>{try{await read();if(response.tracker.evidence_id){closeModal();toast('This plan is closed')}else editCheckpoint()}catch(e){error(e)}}
     box.append(' ',review)
    }
   }
   finally{button.disabled=false}
  })
  return f
 }
 function editCheckpoint(focusId){
  const {passport:p,tracker:t}=response
  const rowUI=task=>{
   const id=task.id,state=stateOf(id),complete=t.completed[id],ongoing=t.active[id]
   const val=complete||ongoing
   return '<fieldset class="checkpoint-task" data-task="'+esc(id)+'"><legend>'+esc(task.name)+'</legend><label class="field">State<select name="state">'+['Pending','In progress','Completed'].map(v=>'<option '+(v===state?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label class="field timing-field">Actual start day<input name="start" type="number" step="any" min="0" max="20000" value="'+(val?.start??'')+'"></label><label class="field timing-field"><span class="end-label"></span><input name="end" type="number" step="any" min=".000001" max="20000" value="'+(complete?.finish??ongoing?.remaining??'')+'"></label></fieldset>'
  }
  openModal('Record delivery checkpoint','<form id="checkpoint-form">'+notice('Use elapsed days from the start of the release. For active tasks, enter the work still needed at this checkpoint, including any expected delay.')+'<div class="form-grid"><label class="field">Checkpoint day<input type="number" name="day" step="any" min="'+t.day+'" max="20000" value="'+t.day+'" required></label><label class="field">Checkpoint note<input name="note" maxlength="240" placeholder="Optional"></label></div><div class="checkpoint-register">'+p.model.tasks.map(rowUI).join('')+'</div><div role="alert" class="delivery-error"></div><div class="actions"><button type="button" data-act="close" class="btn secondary">Cancel</button><button class="btn primary">Save checkpoint</button></div></form>',true)
  const requestId=crypto.randomUUID(),url=path+'/runs/'+p.id+'/tracking'
  let localDraft
  const form=bindForm('checkpoint-form',async f=>{
   const completed=Object.create(null),active=Object.create(null)
   for(const row of f.querySelectorAll('[data-task]')){
    const state=row.querySelector('[name=state]').value
    if(state==='Pending')continue
    const start=Number(row.querySelector('[name=start]').value),end=Number(row.querySelector('[name=end]').value)
    if(state==='Completed')completed[row.dataset.task]={start,finish:end};else active[row.dataset.task]={start,remaining:end}
   }
   await api(url,'PUT',{version:t.version,request_id:requestId,day:Number(f.elements.day.value),note:f.elements.note.value,completed,active})
   localDraft.clear()
  })
  for(const row of form.querySelectorAll('[data-task]')){
   const state=row.querySelector('select')
   function setState(){
    const pending=state.value==='Pending'
    for(const label of row.querySelectorAll('.timing-field')){
     label.hidden=pending
     const input=label.querySelector('input');input.required=!pending;input.disabled=pending
    }
    row.querySelector('.end-label').textContent=state.value==='Completed'?'Actual finish day':'Days remaining'
   }
   state.onchange=()=>{row.querySelector('[name=end]').value='';setState()};setState()
  }
  localDraft=setupDraft(form,{envId:env.id,username,passport:p,tracker:t})
  if(focusId)form.querySelector('[data-task="'+CSS.escape(focusId)+'"] select')?.focus()
 }
 function closeRelease(){
  const {tracker:t,passport:p}=response
  openModal('Record final outcome','<form id="delivery-close-form">'+notice('This closes the tracker and adds the recorded task timings to the evidence library. Choose the evidence type and source for this execution.')+'<div class="form-grid"><label class="field full">Execution label<input name="label" maxlength="64" required value="'+esc(p.settings.name)+'"></label><label class="field">Evidence type<select name="origin" required><option value="">Choose type</option><option value="observed">Observed</option><option value="synthetic">Synthetic</option></select></label><label class="field">Completion date<input type="date" name="date" required max="'+new Date().toISOString().slice(0,10)+'"></label><label class="field full">Evidence source<input name="source" required minlength="2" maxlength="180" placeholder="Release log, time study, or fixture name"></label></div><div role="alert" class="delivery-error"></div><div class="actions"><button type="button" data-act="close" class="btn secondary">Cancel</button><button class="btn primary">Close and record outcome</button></div></form>')
  bindForm('delivery-close-form',async f=>api(path+'/runs/'+p.id+'/tracking/close','POST',{...Object.fromEntries(new FormData(f)),version:t.version}))
 }
 function inspectCheckpoint(version){
  const {tracker:t,passport:p}=response
  const h=t.history.find(c=>c.version===Number(version));if(!h)return
  const prior=t.history.find(c=>c.version===h.version-1)||p.result
  const describe=v=>v.state==='pending'?'Pending':v.state==='completed'?'Completed · days '+compact(v.start)+'–'+compact(v.finish):'In progress · started day '+compact(v.start)+' · '+compact(v.remaining)+' d remaining'
  const rows=(h.changes||[]).map(c=>'<tr><td>'+esc(p.model.tasks.find(task=>task.id===c.task)?.name||c.task)+'</td><td>'+esc(describe(c.before))+'</td><td>'+esc(describe(c.after))+'</td></tr>').join('')
  openModal('Checkpoint '+h.version,notice('Reported on release day '+compact(h.day)+'. The P90 finish moved from day '+compact(prior.p90)+' to day '+compact(h.p90)+'.')+
    (h.note?'<p class="note">'+esc(h.note)+'</p>':'')+(rows?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Task</th><th>Previous report</th><th>This checkpoint</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="muted">No task changes were recorded in this checkpoint.</p>')+'<div id="checkpoint-sharing"></div>',true)
  summaryActions(h,p,t,env,ctx)
 }
 host.addEventListener('click',e=>{const history=e.target.closest('[data-history]');if(history){inspectCheckpoint(history.dataset.history);return}const action=e.target.closest('[data-delivery]')?.dataset.delivery;if(action==='edit')editCheckpoint();else if(action==='close')closeRelease();else if(action==='passport')runDetail(activeId).catch(error)})
 read().catch(error)
}
