import {esc,icon,fmt,download} from './ui.js'

const tools = {
 causal:['Causal Lab','graph','Trace a modeled intervention and review historical dependency hypotheses.','counterfactual'],
 adversarial:['Adversarial Arena','bolt','Find which task delay produces the largest tail impact.','adversarial'],
 swan:['Black Swan Laboratory','radar','Combine resource outages and task delays to test a defensive plan.','disruptions'],
 algorithms:['Algorithm Arena','branch','Compare baseline, greedy, nominal, and tail-sensitive capacity policies.','policies'],
 experiment:['Experiment Studio','flask','Estimate the value of a task measurement and record its result.','experiment'],
 reverse:['Reverse Engineering Lab','target','Find the least extra capacity that meets a target completion time.','search']
}
export const laboratoryNames={labs:'Research laboratory',evidence:'Evidence library',models:'Model Intelligence',timeline:'Timeline Explorer',team:'Collaboration',admin:'Developer portal',...Object.fromEntries(Object.entries(tools).map(([k,r])=>[k,r[0]]))}
const table=(headers,rows,empty='No records yet.')=>rows.length?'<div class="table-wrap"><table class="data-table research-table"><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">'+esc(empty)+'</p>'
const tag=(v)=>'<span class="pill">'+esc(v)+'</span>'
const btn=(action,text,id='',primary=false,glyph='')=>'<button type="button" class="btn '+(primary?'primary':'secondary')+'" data-lab="'+action+'" data-key="'+esc(id)+'">'+(glyph?icon(glyph,14):'')+esc(text)+'</button>'
const action=(act,text,id)=>'<button class="lab-action" data-lab="'+act+'" data-key="'+esc(id)+'">'+esc(text)+'</button>'
const field=(label,name,control,full=false)=>'<label class="field '+(full?'full':'')+'">'+esc(label)+control.replace('NAME','name="'+name+'"')+'</label>'
const num=(l,n,v,min=0,max=90,step='.1')=>field(l,n,'<input NAME type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'" required>')
const textField=(l,n,placeholder='',value='',max=64)=>field(l,n,'<input NAME required maxlength="'+max+'" placeholder="'+esc(placeholder)+'" value="'+esc(value)+'">')
const area=(l,n,placeholder,required=true)=>field(l,n,'<textarea NAME '+(required?'required':'')+' placeholder="'+esc(placeholder)+'"></textarea>',true)
const select=(l,n,list,value='')=>field(l,n,'<select NAME>'+list.map(([id,label])=>'<option value="'+esc(id)+'" '+(value===id?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>')
const panel=(title,body,action='')=>'<section class="panel"><div class="panel-head"><h2>'+esc(title)+'</h2>'+action+'</div>'+body+'</section>'
const padded=body=>'<div class="padded">'+body+'</div>'
const cards=items=>'<div class="study-metrics">'+items.map(([label,value])=>'<div><span class="field-label">'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div>'
const form=(mode,fields,label)=>'<form data-lab-form="'+mode+'"><div class="form-grid">'+fields+'</div><div class="actions"><button class="btn primary">'+esc(label)+'</button></div></form>'
const navLink=(key,label)=>'<a href="#'+key+'" class="lab-action">'+esc(label)+' '+icon('arrow',12)+'</a>'
const longDate=v=>v?String(v).slice(0,10):'—'
const pointName=(e,id)=>e.model.tasks.find(t=>t.id===id)?.name||id
const kindName=k=>Object.values(tools).find(t=>t[3]===k)?.[0]||k
const notice=text=>'<p class="note">'+esc(text)+'</p>'
export function createLaboratory({api,context,heading,environmentButton,openModal,closeModal,toast,refresh,load,navigate,simulation,runDetail,errorMessage}){
 let state=null,page='',origin='observed',seq=0,selected='',studyTimer=0
 const E=()=>context().env,base=()=>'/api/v1/environments/'+E().id
 const edit=()=>E().role!=='viewer',isOwner=()=>E().role==='owner'
 const tasks=()=>E().model.tasks.map(t=>[t.id,t.name]),teams=()=>E().model.resources.map(t=>[t.id,t.name])
 const post=(suffix,data={})=>api(base()+suffix,'POST',data)
 const canEdit=(html)=>edit()?html:''
 function sourceSwitch(){return '<label class="source-select">Evidence <select id="evidence-origin"><option value="observed" '+(origin==='observed'?'selected':'')+'>Observed</option><option value="synthetic" '+(origin==='synthetic'?'selected':'')+'>Synthetic</option></select></label>'}
 function appbar(){return '<div class="lab-context">'+navLink('labs','All laboratories')+'<span>'+esc(E().model.name)+' / rev '+E().revision+'</span></div>'}
 function cohort(){return state.executions.filter(e=>e.origin===origin)}
 function jobList(kind){
  const jobs=state.jobs.filter(j=>!kind||j.settings.kind===kind)
  return panel('Study history',table(['Study','State','Revision','Created',''],jobs.slice(0,16).map(j=>[esc(kindName(j.settings.kind)),tag(j.status),esc(j.revision),longDate(j.created),action('study','Open',j.id)]),'Completed and in-progress studies will appear here.'))
 }
 function home(){
  return cards([['Available laboratories',6],['Saved studies',state.jobs.length],['Execution records',state.executions.length],['Model revision',E().revision]])+'<div class="lab-directory">'+Object.entries(tools).map(([k,[label,glyph,sub,kind]],i)=>'<a class="lab-directory-card tint-'+(i%4)+'" href="#'+k+'"><span class="lab-glyph">'+icon(glyph,22)+'</span>'+icon('external',14)+'<h2>'+label+'</h2><p>'+sub+'</p><small>'+ (kind==='search'?'Target-based search':state.jobs.filter(j=>j.settings.kind===kind).length+' saved studies')+'</small></a>').join('')+'</div>'+jobList()
 }
 function studyFields(kind){
  const task=E().risks.find(r=>r.id==='risk-variance')?.target||tasks()[0][0],team=E().risks.find(r=>r.id==='risk-capacity')?.target||teams()[0][0]
  let f=select('Task','task',tasks(),task)+select('Resource pool','team',teams(),team)
  if(kind!=='experiment')f+=num('Task delay (days)','delay',3)
  if(['disruptions','policies'].includes(kind))f+=num('Full team outage (days)','outage',2)
  if(['disruptions','experiment'].includes(kind))f+=num('Additional slots','slots',1,1,3,1)
  if(['policies','experiment'].includes(kind))f+=num('Cost per slot (units)','slot_cost',1,.1,1000)+num('Late-day loss (units)','delay_cost',2,.1,1000)
  if(kind==='policies')f+=num('Rollback effort per slot (days)','rollback',.5)+num('Delivery stakeholder weight','delivery_weight',.5,0,1,.05)
  if(kind==='experiment')f+=num('Measurement cost (units)','measure_cost',.15,0,1000,'.01')
  f+=num('Random seed','seed',42,0,2147483647,1)
  return f
 }
 function reportView(r){
  return '<div class="report-top"><h3>'+esc(r.title)+'</h3><p>'+esc(r.summary)+'</p></div>'+cards(r.metrics)+table(r.columns,r.rows.map(row=>row.map(esc)))+'<p class="lab-method">'+esc(r.method)+'</p>'
 }
 function reviewList(){
  return panel('Dependency hypotheses',table(['Candidate prerequisite','Evidence','Shared cause to check',''],state.candidates.map((c,i)=>[esc(pointName(E(),c.before))+' → '+esc(pointName(E(),c.after)),c.correlation===null?esc(c.source):esc(c.count+' executions · r '+c.correlation),esc(c.confounder),canEdit(action('review','Review',i))]),'No unreviewed candidates in this evidence set. Import timings or a planning note.'),page==='evidence'?'':sourceSwitch())
 }
 function experimentList(){
  return panel('Measurement plans',table(['Task','Information value','Status','Measured duration',''],state.experiments.map(e=>[esc(pointName(E(),e.task)),esc(e.value+' units'),tag(e.status),e.duration?esc(e.duration+' d'):'—',canEdit(e.status==='planned'?action('measure','Record result',e.id):'')]),'Run a measurement study and save its plan.'))
 }
 function lab(k){
  const [label,glyph,desc,kind]=tools[k]
  const fields=kind==='search'?num('Target P90 completion (days)','deadline',E().model.deadline,.1,2000)+num('Random seed','seed',42,0,2147483647,1):studyFields(kind)
  const input=edit()?form(kind==='search'?'optimize':'study',fields,kind==='search'?'Search interventions':'Run study'):notice('Viewer access allows inspection of saved studies.')
  const recent=state.jobs.find(j=>j.settings.kind===kind&&j.status==='completed')
  const info={
   counterfactual:['Structural intervention','Change one task while holding every sampled duration and capacity fixed. Trace the difference through the schedule.'],
   disruptions:['Conditional tail risk','Inspect the reference, isolated shocks, and compound event. Read the slowest tenth of trials alongside the defended plan.'],
   adversarial:['Equal shock budget','Give each task an identical delay and rank the consequences under paired duration draws.'],
   policies:['Scheduling, cost and recovery','Evaluate two-slot capacity actions under nominal and disrupted conditions. Compare the delivery and budget preferences of fictional stakeholders.'],
   experiment:['Value of information','Compare two duration states and two staffing decisions. The result bounds what a measurement could save under the specified costs.'],
   search:['Bounded optimization','Search zero to three slots on one team. The first feasible slot count minimizes additional capacity within this catalogue.']
  }[kind]
  return appbar()+'<div class="study-layout">'+panel('Study parameters',padded(input))+'<div class="study-explain"><span class="lab-glyph">'+icon(glyph,24)+'</span><h2>'+info[0]+'</h2><p>'+info[1]+'</p>'+ (recent?btn('study','Open latest result',recent.id,false,'file'):'')+'</div></div>'+(kind==='counterfactual'?reviewList():kind==='experiment'?experimentList():'')+(kind!=='search'?jobList(kind):'')
 }
 function evidence(){
  const rows=cohort(),issues=state.confidence.filter(x=>x.status==='Contradictory timing'||x.status==='No timing evidence'||x.status==='Outdated evidence')
  return '<div class="lab-toolbar">'+sourceSwitch()+'<div class="tools-row">'+canEdit(btn('document','Import note','','', 'file')+btn('import-observations','Import executions','','','upload')+btn('example','Load example history','','', 'db')+btn('record','Record outcome','',true,'plus'))+'</div></div>'+
   cards([['Executions',rows.length],['Tasks with timings',state.confidence.filter(r=>r.count).length],['Evidence gaps & flags',issues.length],['Reviewed hypotheses',state.reviews.length]])+
   panel('Reality confidence map',padded('<p class="explain">Select a task to inspect its evidence. Evidence classes summarize provenance and consistency.</p><div class="evidence-grid">'+state.confidence.map((c,i)=>'<button data-lab="confidence" data-key="'+i+'" class="evidence-cell '+(c.status.includes('Contradictory')?'warning':c.count?'measured':'missing')+'" title="'+esc(c.status)+'"><i></i>'+esc(c.name)+'</button>').join('')+'</div>'))+
   panel('Prediction autopsy',table(['Execution','Date','Actual finish','P50 error','P10–P90','Source'],rows.map(r=>[esc(r.label),longDate(r.date),esc(r.finish+' d'),r.autopsy?esc(r.autopsy.error+' d'):'—',r.autopsy?tag(r.autopsy.inside?'Inside':'Outside'):'—',esc(r.source)]),'Record a completed execution and select a passport to measure its forecast error.'))+
   reviewList()+panel('Source documents',table(['Note','Recognized statements','Revision'],state.documents.map(d=>[esc(d.title),esc(d.edges.length),esc(d.revision)]),'Import a planning note to review explicit dependency statements.'))+
   panel('Decision expiry',table(['Passport','Original revision','Changed fields',''],state.expiry.map(r=>[esc(r.name),esc(r.revision),esc(r.changed),action('expiry','Inspect changes',r.id)]),'All saved forecasts use current model assumptions.'))+
   panel('Decision fingerprints',table(['Saved decision','Policy','Structural distance','P90 days',''],state.fingerprints.slice(0,12).map(r=>[esc(r.name),esc(r.mode),esc(r.distance),esc(r.p90),action('fingerprint','Compare',r.id)]),'Run a scenario to compare its model structure.'))
 }
 function ciChart(b){
  const v=b.runs.map(r=>r.elapsed_seconds),max=Math.max(...v,b.forecast)*1.12||1
  const x=i=>34+i*586/Math.max(v.length-1,1),y=n=>126-n/max*102
  return '<svg class="history-chart" viewBox="0 0 650 157" role="img" aria-label="Observed CI duration in seconds across time, with a training and holdout split"><rect x="'+x(b.train-.5)+'" y="14" width="'+(625-x(b.train-.5))+'" height="113" fill="#b399eb12"/><g stroke="var(--border)" stroke-dasharray="3 5"><path d="M34 24h588M34 76h588M34 126h588"/></g><path d="M34 '+y(b.forecast)+'H622" stroke="#b69de3" stroke-dasharray="4 4"/><polyline points="'+v.map((val,i)=>x(i)+','+y(val)).join(' ')+'" stroke="var(--lime)" stroke-width="2" fill="none"/>'+v.map((val,i)=>'<circle cx="'+x(i)+'" cy="'+y(val)+'" r="3" fill="var(--lime)"><title>'+esc(longDate(b.runs[i].start)+' · '+val+' s')+'</title></circle>').join('')+'<g font-size="10" fill="var(--muted)" font-family="monospace"><text x="0" y="28">'+Math.round(max)+'s</text><text x="5" y="126">0s</text><text x="34" y="148">'+longDate(b.runs[0].start)+'</text><text x="548" y="148">'+longDate(b.runs.at(-1).start)+'</text></g></svg>'
 }
 function models(){
  const b=state.benchmark,trainable=new Set(cohort().filter(r=>r.timed_tasks).map(r=>r.date)).size>=8
  const collection=state.models.filter(r=>r.origin===origin)
  return '<div class="lab-toolbar">'+sourceSwitch()+'<div class="tools-row">'+canEdit(btn('example','Load example history','','','db')+btn('train','Train duration model','',true,'play'))+'</div></div>'+
   panel('Duration model registry',padded('<p class="explain">'+(trainable?'Training fits team-specific duration ratios and evaluates later execution dates.':'Training requires task timings on eight distinct execution dates. Import observations in the evidence library or load the synthetic history.')+'</p>')+
   table(['Version','Training / test','Model MAE','Baseline MAE','Gate',''],collection.map(m=>[esc('v'+m.version)+' '+(m.active?tag('Active'):''),esc(m.train+' / '+m.test),esc(m.model_mae+' d'),esc(m.baseline_mae+' d'),tag(m.passed?'Passed':'Held back'),action('model-card','Inspect',m.id)]),'No model has been trained on this evidence set.'))+
   panel('Observed CI benchmark',padded('<div class="split"><div><span class="field-label">Public workflow history</span><h2>Flask test execution time</h2></div><a href="'+esc(b.source)+'" target="_blank" rel="noopener" class="lab-action">Source ↗</a></div>'+ciChart(b)+cards([['Completed runs',b.runs.length],['Held-out runs',b.test],['Held-out median-baseline MAE',b.mae+' s']])+'<p class="explain">'+esc(b.metric)+' The first '+b.train+' runs fit the median. The last '+b.test+' are the chronological holdout. This benchmark measures CI duration in seconds.</p>'))
 }
 function timeline(){
  return '<div class="lab-toolbar"><span class="explain">'+esc(E().model.name)+' · '+state.versions.length+' immutable versions</span>'+canEdit(btn('fork','Fork current revision',E().revision,true,'branch'))+'</div>'+
   panel('Revision history',table(['Revision','Recorded','Actions'],state.versions.map(r=>[tag('v'+r.revision),esc(r.created.replace('T',' ').slice(0,19)),action('revision','Inspect',r.revision)+' '+canEdit(action('fork','Fork',r.revision)+(r.revision!==E().revision?' '+action('restore','Restore',r.revision):''))])))+
   panel('Child branches',table(['Branch','Base revision','Current revision',''],state.branches.map(b=>[esc(b.name),esc(b.base),esc(b.revision),action('switch','Open',b.id)+' '+canEdit(action('merge','Compare & merge',b.id))]),'Fork a revision to develop a separate model and compare changes here.'))
 }
 function team(){
  return cards([['Your role',state.role],['Shared accounts',state.members.length],['Decision notes',state.notes.length]])+
   '<div class="subgrid">'+panel('Environment access',padded('<p class="explain">Share this environment with a registered account on this server. Editors can change the model. Viewers can inspect its records.</p>')+table(['Username','Role',''],state.members.map(m=>[esc(m.username),tag(m.role),isOwner()?action('revoke-member','Revoke',m.username):'']),'Access is currently limited to the owner.'),isOwner()?btn('member','Grant access','','','plus'):'')+
   panel('Decision notes',padded(canEdit(form('note',area('Note','text','Record the reasoning behind a proposed change…'),'Add note'))+state.notes.map(n=>'<article class="decision-note"><strong>'+esc(n.author)+'</strong><small>Revision '+n.revision+' · '+longDate(n.created)+'</small><p>'+esc(n.text)+'</p></article>').join('')) )+'</div>'
 }
 function admin(){
  return cards([['Runtime','Online'],['Model revision',state.revision],['Saved studies',state.jobs.length],['Your access',state.role]])+
   panel('Developer integrations',padded('<div class="tools-row"><a class="btn secondary" href="/api/docs">API reference ↗</a><a class="btn secondary" href="/api/v1/openapi.json" download>OpenAPI contract ↓</a><a class="btn secondary" href="/source.zip" download>Source package ↓</a></div>'))+
   (isOwner()?panel('Read-only integration keys',table(['Label','Expires',''],state.tokens.map(t=>[esc(t.label),esc(new Date(t.expires*1000).toISOString().slice(0,10)),action('revoke-token','Revoke',t.id)]),'Create a scoped key to read this model through the integration API.'),btn('token','Create key','','','plus')):'')+
   panel('Environment audit log',table(['Event','Actor','Timestamp (UTC)'],state.journal.map(j=>[esc(j.action),esc(j.actor),esc(j.created.slice(0,19).replace('T',' '))]),'Environment changes will be recorded here.'))
 }
 const descriptions={labs:'Investigate causes, stress-test interventions, and collect evidence before changing a release plan.',evidence:'Inspect timing evidence, hidden dependencies, prediction errors, and changing assumptions.',models:'Train, evaluate, activate, and monitor interpretable duration adjustments.',timeline:'Inspect immutable revisions, fork a model, and merge compatible changes.',team:'Manage environment permissions and discuss decisions with your team.',admin:'Manage integrations, inspect the API contract, and review environment activity.'}
 function skeleton(key){
  return heading(tools[key]?'Decision engineering':'Workspace',laboratoryNames[key],descriptions[key]||tools[key][2],environmentButton())+'<div id="lab-content" class="page-stack" aria-live="polite"><p class="empty">Loading environment records…</p></div>'
 }
 async function open(key){
  page=key;const ticket=++seq,environment=E().id
  try{const result=await api(base()+'/research?origin='+origin)
   const target=document.getElementById('lab-content')
   if(ticket!==seq||!target||environment!==E().id||location.hash!=='#'+key)return
   state=result
   target.innerHTML=tools[key]?lab(key):({labs:home,evidence,models,timeline,team,admin})[key]()
  }catch(e){const target=document.getElementById('lab-content');if(ticket===seq&&target)target.innerHTML=notice(e.message)+btn('reload','Retry')}
 }
 async function reload(){await open(page)}
 async function changed(message){closeModal();await refresh();toast(message)}
 function modal(title,body,wide=false){openModal(title,body,wide)}
 async function showStudy(id){
  clearTimeout(studyTimer)
  const path=base(),r=await api(path+'/studies/'+id)
  if(path!==base())return
  selected=id
  if(r.status==='queued'||r.status==='running'){
   modal('Study in progress','<div id="pending-study" data-id="'+id+'"><span class="field-label">'+esc(kindName(r.settings.kind))+'</span><progress value="'+r.progress+'" max="100"></progress><p>'+esc(r.status)+' · '+r.progress+'%</p></div><div class="actions">'+canEdit(btn('cancel','Cancel study',id))+'</div>')
   studyTimer=setTimeout(()=>{if(document.querySelector('dialog[open] #pending-study')?.dataset.id===id&&path===base())showStudy(id).catch(errorMessage)},450);return
  }
  if(r.status!=='completed'){modal('Study '+r.status,notice(r.error||'The study stopped before completion.')+'<div class="actions">'+canEdit(btn('retry-study','Retry study',id,true))+'</div>');await reload();return}
  const apply=r.result.experiment?btn('plan','Save measurement plan',id,true,'plus'):r.result.chosen?btn('test-policy','Simulate selected action',id,true,'play'):''
  modal(r.result.title,reportView(r.result)+'<div class="evidence">Revision '+r.revision+' · Seed '+r.settings.seed+' · '+esc(r.engine_version)+'</div><div class="actions">'+btn('export-study','Export study',id,false,'download')+canEdit(apply)+'</div>',true)
  await reload()
 }
 const handlers={
  reload,
  study:showStudy,
  example:async()=>{await post('/executions/example',{revision:E().revision});origin='synthetic';await reload();toast('24 synthetic execution records loaded')},
  record:()=>modal('Record completed execution',form('record',textField('Execution label','label','Release 12')+field('Completion date','date','<input type="date" NAME required value="'+new Date().toISOString().slice(0,10)+'">')+num('Observed finish (days)','finish',E().model.deadline,.01,20000,.01)+select('Evidence type','origin',[['observed','Observed'],['synthetic','Synthetic']],origin)+select('Compare to passport','run_id',[['','No passport'],...E().runs.map(r=>[r.id,r.settings.name])])+textField('Source','source','Release log or evidence reference','',180)+area('Optional task timings (JSON)','timings','{"task_id":{"start":0,"finish":2}}',false),'Save execution')),
  'import-observations':()=>modal('Import execution history',notice('Supply a JSON array. Each execution has a unique label, date, origin, source, finish in days, and optional task timings.')+form('import',area('Execution array','json','[{"label":"Release 1","date":"2026-01-01","origin":"observed","source":"Release log","finish":12,"timings":{}}]'),'Import executions')),
  document:()=>modal('Import planning note',notice('Use task names or IDs. Recognized forms include “Task A → Task B” and “Task B depends on Task A”. Each statement becomes a reviewable hypothesis.')+form('document',textField('Document title','title','Release handoff')+area('Plain text','text','Task A → Task B'),'Import note')),
  confidence:id=>{const c=state.confidence[id];modal(c.name,cards([['Evidence class',c.status],['Timed executions',c.count],['Nominal estimate',c.assumed+' d']])+notice(c.count?'Median recorded duration is '+c.observed+' days. The latest evidence is dated '+c.latest+'.':'The current estimate is an assumption without task-level timings in this cohort.'))},
  review:i=>{const r=state.candidates[i];selected=String(i);modal('Review dependency hypothesis',notice(r.excerpt||('Timing support across '+r.count+' '+origin+' executions. Ordering fraction '+r.order+'; correlation '+r.correlation+'.'))+form('review',select('Predecessor','before',tasks(),r.before)+select('Successor','after',tasks(),r.after)+select('Review decision','decision',[['accept','Accept prerequisite'],['reject','Reject hypothesis']])+textField('Evidence or review rationale','evidence','Basis for your decision',r.source,400),'Save review')+'<p class="footnote">'+esc(r.confounder)+'. Accepting updates the scheduling model.</p>')},
  expiry:id=>{const r=state.expiry.find(e=>e.id===id);modal('Changed assumptions',table(['Field','At simulation','Current value'],r.fields.map(v=>[esc(v.field),esc(JSON.stringify(v.before)),esc(JSON.stringify(v.after))]))+'<div class="actions">'+canEdit(btn('rerun','Recalculate with current model',id,true))+'</div>',true)},
  rerun:id=>{const r=state.expiry.find(e=>e.id===id);simulation(r.settings.mode,r.settings.target,{...r.settings,name:r.name.slice(0,45)+' · refreshed'})},
  fingerprint:id=>{const r=state.fingerprints.find(s=>s.id===id);modal('Decision fingerprint',table(['Model feature','Relative difference'],['Task count','Mean indegree','Resource pools','Largest workload share','Work-to-deadline ratio'].map((s,i)=>[s,esc(fmt(r.components[i]*100)+'%')]))+notice('Equal-weight distance compares the current model to the model frozen with this decision. Similarity is descriptive.')+'<div class="actions">'+btn('passport','Open passport',id)+'</div>')},
  passport:async id=>{const match=state.fingerprints.find(r=>r.id===id);if(match&&match.environment!==E().id)await load(match.environment);await runDetail(id)},
  train:async()=>{const r=await post('/models/train',{revision:E().revision,origin});await reload();handlers['model-card'](r.id)},
  'model-card':id=>{const m=state.models.find(x=>x.id===id);modal('Duration model v'+m.version,cards([['Held-out MAE',m.model_mae+' d'],['Baseline MAE',m.baseline_mae+' d'],['Interval coverage',fmt(m.coverage*100)+'%']])+notice(m.method+' Training uses dates before '+m.cutoff+'. Evaluation includes '+m.count+' held-out task timings from '+m.test+' later executions. Origin: '+m.origin+'.')+notice(m.monitor_count?'Monitoring covers '+m.monitor_count+' subsequently recorded timings. MAE is '+m.monitor_mae+' days. '+(m.drift_alert?'Retraining review is due.':'No drift threshold crossed.'):'Monitoring starts when new timed executions arrive after training.')+table(['Team','Duration multiplier'],Object.entries(m.factors).map(([t,f])=>[esc(t),esc(f)]))+'<div class="actions">'+btn('export-model-card','Export card',id)+canEdit(m.active?btn('forecast','Create forecast branch',id,true):m.passed?btn('activate','Activate this version',id,true):'')+'</div>')},
  'export-model-card':id=>download(state.models.find(m=>m.id===id),'duration-model-'+id.slice(0,8)+'.json'),
  activate:async id=>{await post('/models/'+id+'/activate');closeModal();await reload();toast('Model activated')},
  forecast:async id=>{const r=await post('/models/'+id+'/forecast',{revision:E().revision});await load(r.id);navigate('studio');toast('Forecast branch created')},
  plan:async id=>{await post('/studies/'+id+'/plan');closeModal();await reload();toast('Measurement plan saved')},
  measure:id=>{selected=id;const e=state.experiments.find(v=>v.id===id);modal('Record measurement',form('measure',num('Measured duration (days)','duration',E().model.tasks.find(t=>t.id===e.task)?.days||1,.1,90,.1)+textField('Evidence source','source','Time study or observation','',180)+select('Model update','apply',[['no','Record evidence only'],['yes','Apply estimate to the model']]),'Save measurement'))},
  'export-study':async id=>download(await api(base()+'/studies/'+id),'study-'+id.slice(0,8)+'.json'),
  'retry-study':async id=>{const r=await api(base()+'/studies/'+id);const x=await post('/studies',{revision:E().revision,study:r.settings,request_id:crypto.randomUUID()});await showStudy(x.id)},
  'test-policy':async id=>{const r=await api(base()+'/studies/'+id),a=r.result.chosen;simulation(a.slots?'capacity':'baseline',a.team,{name:'RIFT candidate · nominal',change:a.slots||1,seed:r.settings.seed,trials:128})},
  cancel:async id=>{await post('/studies/'+id+'/cancel');closeModal();await reload();toast('Study cancelled')},
  fork:version=>{selected=String(version);modal('Fork model revision '+version,form('fork',textField('Branch name','name','Release branch',E().model.name.slice(0,50)+' · fork'),'Create branch'))},
  switch:async id=>{await load(id);navigate('timeline')},
  revision:async id=>{const versions=await api(base()+'/history'),r=versions.find(v=>v.revision===+id);modal('Model revision '+id,cards([['Tasks',r.model.tasks.length],['Resource pools',r.model.resources.length],['Deadline',r.model.deadline+' d']])+table(['Task','Team','Estimate (d)'],r.model.tasks.map(t=>[esc(t.name),esc(t.team),esc(t.days)]))+'<div class="actions">'+canEdit(btn('fork','Fork revision',id))+'</div>',true)},
  restore:id=>{selected=id;modal('Restore revision '+id,notice('Restoring appends a new revision. All earlier snapshots and decision passports stay available.')+'<div class="actions">'+btn('confirm-restore','Restore as new revision',id,true)+'</div>')},
  'confirm-restore':async id=>{await post('/restore',{revision:E().revision,version:+id});await changed('Historical model restored as a new revision')},
  merge:async id=>{const b=state.branches.find(x=>x.id===id);const r=await post('/branches/'+id+'/merge',{revision:E().revision,child_revision:b.revision,apply:false});modal('Compare branch changes',r.conflicts.length?notice('Conflicting fields: '+r.conflicts.join(', ')):table(['Field','Current','Incoming'],r.changes.map(c=>[esc(c.field),esc(JSON.stringify(c.before)),esc(JSON.stringify(c.after))]),'The branch has no new model changes.')+'<div class="actions">'+(r.changes.length?btn('commit-merge','Merge changes',id,true):'')+'</div>',true)},
  'commit-merge':async id=>{const b=state.branches.find(x=>x.id===id);await post('/branches/'+id+'/merge',{revision:E().revision,child_revision:b.revision,apply:true});await changed('Branch changes merged')},
  member:()=>modal('Grant environment access',form('member',textField('Registered username','username','Username')+select('Role','role',[['viewer','Viewer'],['editor','Editor']]),'Grant access')),
  'revoke-member':id=>modal('Revoke access',notice('Remove environment access for '+id+'?')+'<div class="actions">'+btn('confirm-revoke','Revoke access',id,true)+'</div>'),
  'confirm-revoke':async id=>{await api(base()+'/members/'+encodeURIComponent(id),'DELETE',{});closeModal();await reload();toast('Access revoked')},
  token:()=>modal('Create integration key',form('token',textField('Integration label','label','Reporting service')+num('Valid for (days)','days',7,1,90,1),'Create read-only key')),
  'revoke-token':id=>modal('Revoke integration key',notice('Clients using this key will lose access immediately.')+'<div class="actions">'+btn('confirm-revoke-token','Revoke key',id,true)+'</div>'),
  'confirm-revoke-token':async id=>{await api(base()+'/tokens/'+id,'DELETE',{});closeModal();await reload();toast('Integration key revoked')},
 }
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-lab]');if(!b||b.disabled)return;e.preventDefault();b.disabled=true;try{await handlers[b.dataset.lab]?.(b.dataset.key)}catch(err){errorMessage(err)}finally{b.disabled=false}})
 document.addEventListener('change',e=>{if(e.target.id==='evidence-origin'){origin=e.target.value;reload()}})
 document.addEventListener('submit',async e=>{
  const f=e.target;if(!f.dataset.labForm)return
  e.preventDefault();const submit=e.submitter;if(submit.disabled)return;submit.disabled=true
  const v=Object.fromEntries(new FormData(f));const rev=E().revision
  try{
   switch(f.dataset.labForm){
    case 'study':{const payload={kind:tools[page][3]};for(const [k,x] of Object.entries(v))payload[k]=['task','team'].includes(k)?x:+x
     const r=await post('/studies',{study:payload,revision:rev,request_id:crypto.randomUUID()});await showStudy(r.id);break}
    case 'optimize':{const r=await post('/search',{deadline:+v.deadline,seed:+v.seed});const b=r.best
     modal('Intervention search',cards([['Target',v.deadline+' d'],['Closest P90',b.p90+' d'],['Added slots',b.slots]])+notice((r.feasible?'Target reached. ':'Target unmet. ')+b.team+' · '+r.examined+' candidates tested.')+'<div class="actions"><button class="btn primary" id="lab-baseline-run">Simulate candidate</button></div>');document.getElementById('lab-baseline-run').onclick=()=>simulation(b.settings.mode,b.settings.target,b.settings);break}
    case 'document':{const r=await post('/documents',{...v,revision:rev});closeModal();await reload();toast(r.candidates+' reviewable statements found');break}
    case 'record':case 'import':{const rows=f.dataset.labForm==='import'?JSON.parse(v.json):[{...v,finish:+v.finish,timings:v.timings.trim()?JSON.parse(v.timings):{}}];await post('/executions',{revision:rev,executions:rows});origin=rows[0].origin||'observed';closeModal();await reload();toast('Execution history saved');break}
    case 'review':await post('/reviews',{...v,revision:rev});await changed('Dependency review saved');break
    case 'measure':await post('/experiments/'+selected+'/measure',{revision:rev,duration:+v.duration,source:v.source,apply:v.apply==='yes'});await changed('Measurement recorded');break
    case 'fork':{const r=await post('/branches',{name:v.name,version:+selected});await load(r.id);closeModal();navigate('timeline');toast('Independent branch created');break}
    case 'member':await post('/members',v);closeModal();await reload();toast('Environment access updated');break
    case 'note':await post('/notes',v);await reload();toast('Decision note saved');break
    case 'token':{const r=await post('/tokens',{label:v.label,days:+v.days});await reload();modal('Integration credential',notice('Copy this credential now. Use it as a Bearer token with GET /api/v1/integration/model.')+'<label class="field">Read-only key<input readonly value="'+esc(r.token)+'"></label>');break}
   }
  }catch(err){errorMessage(err)}finally{submit.disabled=false}
 })
 return {setEvidenceOrigin:v=>{origin=v==='synthetic'?'synthetic':'observed'},owns:key=>Object.hasOwn(laboratoryNames,key),skeleton,open}
}
