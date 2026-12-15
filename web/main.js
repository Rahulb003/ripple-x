import {copyText,decisionLink} from './decision-links.js'
import {mountDataTools,mountAccuracy,deadlineAlerts,mountAllowance} from './operations.js'
import {mountDelivery,selectDelivery} from './tracking.js'
import {recoveryDescription} from './ui.js'
import {exportBrief} from './brief.js'
import {mountWhatIf} from './whatif.js'
import {createLaboratory,laboratoryNames} from './labs.js'
import {esc,icon,button,smallButton,linkButton,status,navs,pageNames,fmt,download} from './ui.js'
import {graphPanel,graphData,radarPanel,metrics,distChart,colors} from './visuals.js'

const main=document.querySelector('#main'), dialog=document.querySelector('#modal')
let pendingRun=null, checking=false
let env, workspace, page='centre', zoom=1,pan=[0,0],draft,compareIds=[],editing=null,selectedRisk,searchResult=null
let readVersion=0, lastFocus=null, playback=null
function stored(k){try{return localStorage.getItem('ripple.'+k)}catch{return null}}
function save(k,v){try{localStorage.setItem('ripple.'+k,v)}catch{}}
document.documentElement.classList.toggle('light',stored('theme')==='light')
document.documentElement.classList.toggle('reduce-motion',stored('motion')==='off')
const modeNames={baseline:'Baseline',capacity:'Intervention',delay:'Disruption',recovery:'Recovery plan'}
const modeIcons={baseline:'layers',capacity:'branch',delay:'bolt',recovery:'pulse'}
const el=id=>document.getElementById(id)
const searchShortcut=/Mac|iPad|iPhone/.test(navigator.platform)?'⌘ K':'Ctrl K'
const envPath=()=>'/api/v1/environments/'+env.id
const getRun=id=>env.runs.find(r=>r.id===id)
const getTask=id=>env.model.tasks.find(t=>t.id===id)
const getTeam=id=>env.model.resources.find(r=>r.id===id)
const runLabel=r=>r.settings.mode==='baseline'?'Baseline model':r.settings.mode==='capacity'?'+'+r.settings.change+' slot'+(r.settings.change>1?'s':'')+' · '+(getTeam(r.settings.target)?.name||r.settings.target):'+'+r.settings.change+'d · '+(getTask(r.settings.target)?.name||r.settings.target)
async function api(path,method='GET',body){
 const res=await fetch(path,{method,headers:{'Content-Type':'application/json','X-Ripple-Client':'workspace'},body:body?JSON.stringify(body):undefined,credentials:'same-origin'})
 if(!res.ok){
  let detail
  try{detail=(await res.json()).detail}catch{}
  const message=Array.isArray(detail)?detail.map(x=>x.msg).join(' · '):detail
  throw Object.assign(new Error(message||'The request failed. Please try again.'),{status:res.status})
 }
 return res.json()
}
function toast(message){
 const host=el('toasts');host.innerHTML='<div class="toast">'+icon('check',15)+esc(message)+'</div>';clearTimeout(toast.timer);toast.timer=setTimeout(()=>host.replaceChildren(),3500)
}
const editorActions=new Set(['simulate','edit-task','edit-model','add-task','fork-revision','stress-run','risk-test','node-stress','apply-search'])
function showAccess(container){
 if(env?.role!=='viewer')return
 for(const control of container.querySelectorAll('button[data-act]')){
  if(editorActions.has(control.dataset.act)){
   control.disabled=true
   control.title='Editor access required'
  }
 }
}
function openModal(title,body,wide=false){
 clearInterval(playback);playback=null
 if(!dialog.open)lastFocus=document.activeElement
 dialog.className=wide?'wide':'';dialog.setAttribute('aria-labelledby','modalTitle')
 dialog.innerHTML='<div class="modal-head"><h2 id="modalTitle">'+esc(title)+'</h2>'+smallButton('close','Close dialog','x')+'</div><div class="modal-body">'+body+'<div class="error" id="modal-error" role="alert" hidden></div></div>'
 showAccess(dialog)
 if(!dialog.open)dialog.showModal()
 const inp=dialog.querySelector('[autofocus]');if(inp)inp.focus()
}
function closeModal(){if(dialog.open)dialog.close()}
dialog.addEventListener('close',()=>{clearInterval(playback);playback=null;lastFocus?.focus?.({preventScroll:true});lastFocus=null})
dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeModal()}})
function errorMessage(e){const msg=e?.message||'Something went wrong.';if(dialog.open && el('modal-error')){el('modal-error').hidden=false;el('modal-error').textContent=msg}else toast(msg)}
const narrowNav=matchMedia('(max-width:760px)')
function setMenu(open,moveFocus=false){
 const expanded=narrowNav.matches&&open
 document.body.classList.toggle('menu-open',expanded)
 el('sidebar').inert=narrowNav.matches&&!expanded
 el('body').inert=expanded
 document.querySelector('.skip').inert=expanded
 const toggle=el('topbar').querySelector('[data-act="menu"]')
 toggle?.setAttribute('aria-expanded',String(expanded))
 if(moveFocus)(expanded?el('sidebar').querySelector('[aria-current="page"]')||el('sidebar').querySelector('a'):toggle)?.focus()
}
narrowNav.addEventListener('change',()=>setMenu(false))
document.querySelector('.skip').addEventListener('click',e=>{e.preventDefault();main.focus()})
el('sidebar').addEventListener('click',e=>{
 const link=e.target.closest('a')
 if(link&&narrowNav.matches&&link.hash===location.hash){setMenu(false);main.focus()}
})
function side(){
 el('sidebar').innerHTML='<a class="brand" href="#centre" aria-label="Ripple X Command Centre"><img src="/mark.svg" alt=""><span class="wordmark">RIPPLE <b>X</b></span></a><nav class="nav-body" aria-label="Workspace">'+navs.map(([group,items])=>'<div class="nav-group"><span class="nav-label">'+group+'</span>'+items.map(([key,label,img])=>'<a class="nav-item '+(page===key?'active':'')+'" aria-label="'+label+'" '+(page===key?'aria-current="page"':'')+' href="#'+key+'" title="'+label+'">'+icon(img)+'<span>'+label+'</span></a>').join('')+'</div>').join('')+'</nav><div class="side-bottom"><button class="nav-item" data-act="docs" aria-label="Documentation" title="Documentation">'+icon('book')+'<span>Documentation</span></button><button class="nav-item" data-act="settings" aria-label="Settings" title="Settings">'+icon('settings')+'<span>Settings</span></button><div class="engine-state"><span class="engine-symbol">'+icon('pulse',18)+'</span><div><strong>Simulation engine</strong><small>Local runtime</small></div><i class="status-dot"></i></div></div>'
 if(!document.querySelector('.menu-veil'))document.body.insertAdjacentHTML('beforeend','<button class="menu-veil" data-act="hide-menu" aria-label="Close navigation"></button>')
}
function topbar(){
 el('topbar').innerHTML='<div class="crumb"><button class="icon-btn mobile-menu" data-act="menu" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="false">'+icon('menus',17)+'</button><span class="desktop-crumb-icon">'+icon('panel',16)+'</span><span>Workspace</span><span class="crumb-slash">/</span><span class="current">'+pageNames[page]+'</span></div><div class="top-actions"><span class="status-line"><i class="status-dot"></i>System online</span><i class="divider"></i><button class="search-trigger" data-act="search" aria-label="Search workspace">'+icon('search',15)+'<kbd>'+searchShortcut+'</kbd></button><button class="icon-btn" data-act="alerts" aria-label="View risk notifications">'+icon('bell',17)+(env.risks.length?'<i class="bell-dot"></i>':'')+'</button><button class="avatar" data-act="profile" aria-label="Operator profile">OP</button></div>'
}
function environmentButton(){return '<button class="btn secondary env-switch" data-act="environments">'+icon('box',15)+esc(env.model.name)+icon('down',13)+'</button>'}
function heading(kicker,title,sub,actions=''){
 return '<div class="page-title"><div><div class="eyebrow">'+esc(kicker)+(env.role==='viewer'?' · View only':'')+'</div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div><div class="title-actions">'+actions+'</div></div>'
}
function table(runs,title='Recent simulations',all=false){
 return '<section class="panel"><div class="panel-head"><div class="panel-title">'+icon('history')+'<h2>'+title+'</h2></div>'+(!all?linkButton('multiverse','View all'): '<span class="neutral-badge">'+runs.length+' runs</span>')+'</div>'+(runs.length?'<div class="table-wrap"><table class="data-table sim-table"><thead><tr>'+['Scenario name','Type','Trials','P90 duration','Status',''].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+runs.map(r=>'<tr class="row-click" data-act="run-detail" data-id="'+r.id+'"><td><span class="run-name"><span class="run-icon '+r.settings.mode+'">'+icon(modeIcons[r.settings.mode],14)+'</span><button data-act="run-detail" data-id="'+r.id+'">'+esc(r.settings.name)+'</button></span></td><td>'+modeNames[r.settings.mode]+'</td><td class="mono">'+r.settings.trials.toLocaleString()+'</td><td><span class="table-number">'+fmt(r.result.p90)+' d</span></td><td>'+status('Completed')+'</td><td class="table-end">'+icon('right',14)+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">Run a simulation to create this environment’s first forecast.</div>')+'</section>'
}
function overview(){
 return heading('Operations overview','Command Centre','Monitor your environment, explore dependencies, and simulate possible futures.',environmentButton()+button('simulate','Run simulation'))+metrics(env)+'<a class="whatif-entry" href="#whatif"><span class="entry-icon">'+icon('pulse',25)+'</span><span><strong>What if a task slips?</strong><small>Adjust the plan and trace the ripple through your schedule.</small></span><span class="entry-cta">Open What-if Studio '+icon('arrow',14)+'</span></a>'+'<div class="overview-grid">'+graphPanel(env)+radarPanel(env)+'</div>'+table(env.runs.slice(0,4))+'<div class="workspace-foot"><span>'+icon('db')+esc(env.model.source)+'</span><span>Model revision '+String(env.revision).padStart(2,'0')+'</span></div>'
}
function studio(){
 return heading('Environment model','Reality Studio','Configure task estimates, team capacity, and release constraints.',environmentButton()+button('edit-model','Edit environment','sliders'))+'<div class="page-stack"><div class="subgrid"><section class="panel padded"><span class="field-label">Environment</span><h2>'+esc(env.model.name)+'</h2><p>'+esc(env.model.source)+' · Revision '+env.revision+'</p><div class="detail-row"><span>Release deadline</span><b>'+fmt(env.model.deadline)+' days</b></div><div class="detail-row"><span>Planning units</span><b>Person-days</b></div><div class="actions">'+button('history','Model history','history','secondary')+'</div></section><section class="panel padded"><span class="field-label">Resource allocation</span><h2>Team capacity</h2>'+env.model.resources.map(r=>'<div class="detail-row"><span>'+esc(r.name)+'</span><b>'+r.capacity+' slot'+(r.capacity>1?'s':'')+'</b></div>').join('')+'</section></div><section class="panel"><div class="panel-head"><h2>Task register</h2><span class="neutral-badge">'+env.model.tasks.length+' tasks</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Task</th><th>Team</th><th>Duration</th><th>Uncertainty</th><th>Predecessors</th><th></th></tr></thead><tbody>'+env.model.tasks.map(t=>'<tr><td><button data-act="node" data-id="'+t.id+'">'+esc(t.name)+'</button></td><td>'+esc(getTeam(t.team).name)+'</td><td>'+fmt(t.days)+' d</td><td>±'+Math.round(t.uncertainty*100)+'%</td><td>'+t.depends.length+'</td><td><button class="icon-btn" data-act="edit-task" data-id="'+t.id+'" aria-label="Edit '+esc(t.name)+'">'+icon('edit',14)+'</button></td></tr>').join('')+'</tbody></table></div></section></div>'
}
function dataHub(){
 return heading('Environment inputs','Data Hub','Import structured project data and inspect the evidence behind your model.',environmentButton())+'<div class="subgrid"><section class="panel"><div class="panel-head"><div class="panel-title">'+icon('upload')+'<h2>Import environment</h2></div></div><div class="padded"><label class="upload-box" id="drop-zone">'+icon('upload',27)+'<strong>Choose or drop a project file</strong><small>Structured JSON · up to 150 KB</small><input id="file-import" type="file" accept="application/json,.json" aria-label="Choose JSON project file"></label><div class="actions"><a class="btn secondary" href="/sample.json" download>'+icon('download',14)+'Sample JSON</a>'+button('paste-json','Paste JSON','file','secondary')+'</div></div></section><section class="panel padded"><span class="field-label">Source record</span><h2>'+esc(env.model.name)+'</h2><p>'+esc(env.model.source)+'</p><div class="detail-row"><span>Validated tasks</span><b>'+env.model.tasks.length+'</b></div><div class="detail-row"><span>Resource pools</span><b>'+env.model.resources.length+'</b></div><div class="detail-row"><span>Authoritative revision</span><b>'+env.revision+'</b></div><div class="actions">'+button('export-model','Export model','download','secondary')+'</div></section></div>'
}
function graphView(){
 return heading('Model exploration','Knowledge Graph','Follow a relationship or select a node to inspect its source and downstream effects.',environmentButton())+'<div class="page-stack">'+graphPanel(env,true)+'<section class="panel padded"><h2>Model relationships</h2><p>Solid links connect task prerequisites and team assignments. Dashed links attach detected risks to their source. Pan the graph by dragging the canvas.</p></section></div>'
}
function chooseCompare(){
 if(!env.runs.length)return
 compareIds=compareIds.filter(id=>getRun(id))
 if(compareIds.length!==2){const baseline=env.runs.find(r=>r.settings.mode==='baseline');compareIds=[(baseline||env.runs.at(-1)).id,(env.runs.find(r=>r.id!==baseline?.id)||env.runs[0]).id]}
}
function stats(r){return '<div class="compare-metrics">'+[['P50 duration',fmt(r.result.p50)+' d'],['P90 duration',fmt(r.result.p90)+' d'],['On time',fmt(r.result.on_time)+'%']].map(([l,n])=>'<div><b>'+n+'</b><small>'+l+'</small></div>').join('')+'</div>'}
function comparison(){
 chooseCompare()
 if(!env.runs.length)return ''
 const pair=compareIds.map(getRun),delta=pair[1].result.p90-pair[0].result.p90
 return '<section class="panel"><div class="panel-head"><div class="panel-title">'+icon('compare')+'<h2>Scenario comparison</h2></div><button class="lab-action" data-act="copy-comparison">Copy comparison link</button></div><div class="padded"><div class="subgrid">'+pair.map((r,i)=>'<div class="run-card"><label class="field">'+(i?'Comparison run':'Reference run')+'<select data-compare="'+i+'">'+env.runs.map(v=>'<option value="'+v.id+'" '+(v.id===r.id?'selected':'')+'>'+esc(v.settings.name)+'</option>').join('')+'</select></label>'+stats(r)+'<span class="field-label">Cumulative completion distribution</span>'+distChart(r.result.quantiles)+'</div>').join('')+'</div><p class="branch-compare">'+(delta===0?'Both displayed runs have the same P90 duration.':'The comparison run’s P90 finish is <strong>'+fmt(Math.abs(delta))+' days '+(delta<0?'earlier':'later')+'</strong> than the reference.')+' '+(pair[0].revision!==pair[1].revision?'These runs use different model revisions.':'Both runs use model revision '+pair[0].revision+'.')+'</p></div></section>'
}
function multiverse(){
 return heading('Scenario engineering','Multiverse Studio','Compare hypothetical schedules against a reproducible baseline.',button('optimize','Find intervention','target','secondary')+button('simulate','Run simulation'))+'<div class="page-stack">'+comparison()+table(env.runs,'Simulation history',true)+'</div>'
}
function stress(){
 return heading('Disruption analysis','Stress Lab','Inspect model risks and test the delivery impact of a deliberate disruption.',button('stress-run','Test disruption','bolt'))+'<div class="page-stack"><div class="subgrid">'+radarPanel(env)+'<section class="panel padded"><span class="field-label">Resilience analysis</span><h2>Stress-test a schedule</h2><p>Apply a fixed delay to one task. The scheduler propagates it through prerequisites and constrained teams across the chosen duration samples.</p><p>Risk levels are screening rules. Radar radius represents relative impact. Angles group capacity, uncertainty, and dependency signals.</p><div class="actions">'+button('optimize','Search capacity interventions','target','secondary')+'</div></section></div>'+table(env.runs.filter(r=>r.settings.mode==='delay'),'Disruption runs',true)+'</div>'
}
function passports(){
 return heading('Evidence & provenance','Decision Passports','Inspect the inputs, assumptions, and reproducible results preserved with each run.',environmentButton())+'<section class="panel"><div class="panel-head"><h2>Passport register</h2><span class="neutral-badge">'+env.runs.length+' records</span></div><ul class="compact-list padded">'+(env.runs.map(r=>'<li><button data-act="run-detail" data-id="'+r.id+'"><span class="run-icon">'+icon('file',15)+'</span><span>'+esc(r.settings.name)+'<br><small class="evidence">Seed '+r.settings.seed+' · Revision '+r.revision+'</small></span><span class="push">'+icon('right',15)+'</span></button></li>').join('')||'<li class="empty">Each completed simulation creates a decision passport.</li>')+'</ul></section>'
}
Object.assign(pageNames,laboratoryNames)
const laboratory=createLaboratory({api,context:()=>({env,workspace}),heading,environmentButton,openModal,closeModal,toast,refresh,load,navigate,simulation,runDetail,errorMessage})
function render(){
 page=location.hash.slice(1)||'centre';if(!Object.hasOwn(pageNames,page))page='centre'
 document.title=pageNames[page]+' · RIPPLE X';document.body.classList.remove('menu-open')
 side();topbar();setConnection(!document.body.classList.contains('offline'));setMenu(false)
 const ctx={api,openModal,closeModal,toast,runDetail,load,navigate,errorMessage,username:workspace.username}
 const params=new URLSearchParams(location.search)
 const plan=params.get('env')===env.id?params.get('plan'):''
 if(page==='today'||page==='delivery'){
  const today=page==='today'
  main.innerHTML=heading('Release operations',today?'Today':'Delivery Tracker',today?'Review handoffs, assign tasks and post one checkpoint for your release.':'Record delivery progress and compare the latest forecast with a saved plan.',environmentButton())+'<div id="delivery"></div>'
  mountDelivery(el('delivery'),env,{...ctx,today,plan,checkpoint:params.get('checkpoint')});return
 }
 if(page==='accuracy'){
  main.innerHTML=heading('Forecast evaluation','Forecast accuracy','Compare original predictions with observed completions in this project.',environmentButton())+'<div id="accuracy" class="page-stack"></div>'
  mountAccuracy(el('accuracy'),env,ctx);return
 }
 if(page==='whatif'){
  main.innerHTML=heading('Scenario engineering','What-if Studio',plan?'Test a pending task against this saved plan and its latest checkpoint.':'Change a planning assumption and trace its effect through the release.',environmentButton())+'<div id="whatif"></div><div class="ops-space" id="allowance"></div>'
  if(!plan)mountWhatIf(el('whatif'),env,{api,runDetail,refresh,toast})
  mountAllowance(el('allowance'),env,ctx,plan||'');return
 }
 if(laboratory.owns(page)){main.innerHTML=laboratory.skeleton(page);laboratory.open(page);return}
 main.innerHTML=({centre:overview,studio,data:dataHub,graph:graphView,multiverse,stress,passports})[page]();
 if(page==='data'){
  const tools=document.createElement('div');tools.className='subgrid ops-space';main.append(tools);mountDataTools(tools,env,ctx)
 }
 showAccess(main);setConnection(!document.body.classList.contains('offline'));zoom=1;pan=[0,0]
}
function navigate(p){closeModal();if(location.hash==='#'+p||(!location.hash&&p==='centre'))render();else location.hash=p}
window.addEventListener('hashchange',()=>{if(new URLSearchParams(location.search).has('env'))history.replaceState(null,'',location.pathname+location.hash);closeModal();if(env){render();main.focus({preventScroll:true})}window.scrollTo(0,0)})
async function load(id,exact=false){
 const revision=++readVersion
 const w=await api('/api/v1/workspace')
 if(id&&!exact&&new URLSearchParams(location.search).has('env'))history.replaceState(null,'',location.pathname+location.hash)
 if(exact&&id&&!w.environments.some(e=>e.id===id))throw Error('Open this link with an account that has access to the project.')
 const chosen=w.environments.find(i=>i.id===(id||stored('environment')))||w.environments[0]
 const e=await api('/api/v1/environments/'+chosen.id)
 if(revision!==readVersion)return
 workspace=w;env=e;save('environment',env.id);render();setConnection(true)
}
async function refresh(){env=await api(envPath());render()}
function nodeDetail(id){
 const {nodes,edges}=graphData(env),n=nodes.find(x=>x.id===id)
 if(!n)return
 if(n.type==='risk')return riskDetail(id)
 const incoming=edges.filter(e=>e.b===id),out=edges.filter(e=>e.a===id)
 const connections=[...incoming.map(e=>[e.a,e.type==='assignment'?'Assigned team':'Predecessor']),...out.map(e=>[e.b,e.type==='signal'?'Detected risk':e.type==='assignment'?'Team task':'Successor'])]
 openModal(n.name,'<div class="inline-icon evidence"><i class="risk-dot" style="background:'+colors[n.type]+'"></i>'+n.type.toUpperCase()+' · MODEL REV '+env.revision+'</div>'+(n.days?'<div><div class="detail-row"><span>Estimated duration</span><b>'+fmt(n.days)+' days</b></div><div class="detail-row"><span>Uncertainty assumption</span><b>±'+Math.round(n.uncertainty*100)+'%</b></div></div>':'<p>'+n.capacity+' concurrent team slots</p>')+'<div><span class="field-label">Connected entities</span><ul class="compact-list">'+connections.map(([i,l])=>'<li><button data-act="node" data-id="'+i+'">'+esc(nodes.find(x=>x.id===i)?.name)+'<small class="evidence push">'+l+'</small>'+icon('right',12)+'</button></li>').join('')+'</ul></div><p class="note">Source · '+esc(env.model.source)+'</p>'+(n.days?'<div class="actions">'+button('node-stress','Test delay','bolt','secondary').replace('data-act="node-stress"','data-act="node-stress" data-id="'+n.id+'"')+'</div>':''))
}
function riskDetail(id){
 const r=env.risks.find(r=>r.id===id);if(!r)return
 selectedRisk=r
 openModal(r.title,'<div><span class="severity '+r.level.toLowerCase()+'">'+r.level+' priority</span></div><p>'+esc(r.reason)+'</p><div class="note">'+esc(r.action)+'</div><div class="actions"><button class="btn secondary" data-act="node" data-id="'+r.target+'">'+icon('graph',15)+'Inspect source</button>'+button('risk-test','Test scenario','play')+'</div>')
}
function environments(){
 openModal('Environments','<div>'+workspace.environments.map(w=>'<button class="env-option" data-act="switch" data-id="'+esc(w.id)+'">'+icon('box',17)+esc(w.id===env.id?env.model.name:w.name)+(w.id===env.id?'<span class="push accent">'+icon('check',15)+'</span>':'')+'</button>').join('')+'</div><div class="actions">'+button('new-project','Create environment','plus','secondary')+button('data','Import data','upload')+'</div>')
}
function createProject(){
 openModal('Create environment','<form id="new-project-form"><div class="form-grid"><label class="field full">Environment name<input name="name" required maxlength="64" placeholder="Release plan" autofocus></label><label class="field">Team name<input name="team" value="Engineering" required maxlength="64"></label><label class="field">Deadline (days)<input type="number" name="deadline" value="20" min="1" max="2000" required></label></div><p class="note" style="margin-top:16px">Start with one planning task. Edit the task register or import a complete dependency model.</p><div class="actions"><button class="btn primary">Create environment</button></div></form>')
}
function taskOptions(selected){return env.model.tasks.map(t=>'<option value="'+t.id+'" '+(selected===t.id?'selected':'')+'>'+esc(t.name)+'</option>').join('')}
function teamOptions(selected){return env.model.resources.map(r=>'<option value="'+r.id+'" '+(selected===r.id?'selected':'')+'>'+esc(r.name)+'</option>').join('')}
function simulation(mode='baseline',target='',initial={}){
 pendingRun=null
 draft={name:initial.name||({baseline:'Baseline projection',capacity:'Capacity rebalance',delay:'Delivery disruption',recovery:'Recovery plan'})[mode],mode,target,staffing:initial.staffing,seed:initial.seed??42,trials:initial.trials??256,change:initial.change??(mode==='delay'?3:1)}
 openModal('Run simulation','<p>Simulate a branch of '+esc(env.model.name)+' using sampled task durations.</p><form id="simulation-form"><div class="form-grid"><label class="field full">Scenario name<input name="name" value="'+esc(draft.name)+'" maxlength="64" required autofocus></label><label class="field full">Scenario type<select name="mode" id="sim-mode">'+Object.entries(modeNames).map(([m,l])=>'<option value="'+m+'" '+(m===mode?'selected':'')+'>'+l+'</option>').join('')+'</select></label><div class="form-grid field full" id="scenario-inputs"></div><label class="field">Monte Carlo trials<select name="trials">'+[64,128,256,512,1024,2048].map(n=>'<option '+(draft.trials===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label class="field">Random seed<input type="number" name="seed" min="0" max="2147483647" value="'+draft.seed+'" required></label></div><div class="actions"><button class="btn secondary" type="button" data-act="close">Cancel</button><button class="btn primary">'+icon('play',15)+'Run simulation</button></div></form>')
 renderScenarioInputs(mode)
}
function renderScenarioInputs(mode){
 const fields=el('scenario-inputs');fields.hidden=mode==='baseline'
 fields.innerHTML=mode==='baseline'?'':'<label class="field">'+(mode==='capacity'?'Resource team':'Delayed task')+'<select name="target">'+(mode==='capacity'?teamOptions(draft.target):taskOptions(draft.target))+'</select></label><label class="field">'+(mode==='capacity'?'Additional slots':'Delay (days)')+'<input name="change" type="number" min="1" max="10" value="'+draft.change+'" required></label>'
 if(mode==='recovery')fields.insertAdjacentHTML('beforeend','<label class="field">Recovery team<select name="recoveryTeam">'+teamOptions(draft.staffing?.team)+'</select></label><label class="field">Recovery slots<input name="slots" type="number" min="1" max="10" required value="'+(draft.staffing?.slots||1)+'"></label>')
}
async function runDetail(id){
 const record=await api(envPath()+'/runs/'+id),s=record.settings,r=record.result,m=record.model
 const target=m.resources.concat(m.tasks).find(x=>x.id===s.target)
 const intervention=s.mode==='recovery'?recoveryDescription(m,s)+' Without extra staffing, the delayed plan’s P90 finish was '+fmt(record.incident.p90)+' days.':s.mode==='baseline'?'Baseline resource capacities and estimates.':s.mode==='delay'?'Add '+s.change+' days to '+target.name+'.':'Add '+s.change+' concurrent slot(s) to '+target.name+'.'
 const max=Math.max(...Object.values(r.schedule).map(v=>v[1]))
 const bars=m.tasks.map(t=>{const v=r.schedule[t.id];return '<div class="timeline-row" data-start="'+v[0]+'" data-end="'+v[1]+'"><span>'+esc(t.name)+'</span><span class="track"><i class="bar" style="left:'+v[0]/max*100+'%;width:'+(v[1]-v[0])/max*100+'%"></i></span><small>'+fmt(v[1])+' d</small></div>'}).join('')
 openModal(s.name,'<div class="split">'+status('Completed')+'<span class="evidence">PASSPORT / '+id.slice(0,8).toUpperCase()+'</span></div><p>'+esc(intervention)+'</p>'+stats(record)+'<div><span class="field-label">Completion distribution</span>'+distChart(r.quantiles)+'</div><div><div class="detail-row"><span>Model & source</span><b>'+esc(m.name)+' · v'+record.revision+'</b></div><div class="detail-row"><span>Seed / trials</span><b>'+s.seed+' / '+s.trials+'</b></div><div class="detail-row"><span>Forecast deadline</span><b>'+fmt(m.deadline)+' days</b></div></div><p class="note">'+esc(m.source)+'. Independent triangular duration ranges and fixed team capacities. On-time percentage is the fraction of sampled schedules meeting the deadline.</p><details><summary>Inspect nominal schedule</summary><div class="playback"><button class="icon-btn" data-act="playback" id="play-timeline" aria-label="Play schedule">'+icon('play',15)+'</button><input id="timeline-day" type="range" aria-label="Schedule day" min="0" max="'+max+'" step="any" value="'+max+'"><output id="timeline-readout">Day '+fmt(max)+'</output></div><div class="timeline">'+bars+'</div></details><div class="actions"><button class="btn secondary" data-act="track-release" data-id="'+id+'">Track delivery</button><button class="btn secondary" data-act="copy-passport" data-id="'+id+'">Copy passport link</button><button class="btn secondary" data-act="decision-brief" data-id="'+id+'">Download brief</button><button class="btn secondary" data-act="export-passport" data-id="'+id+'">'+icon('download',14)+'Export passport</button>'+button('compare-run','Compare run','compare').replace('data-act="compare-run"','data-act="compare-run" data-id="'+id+'"')+'</div>',true)
}
function editModel(){
 openModal('Edit environment','<form id="model-form"><div class="form-grid"><label class="field full">Environment name<input name="name" value="'+esc(env.model.name)+'" maxlength="64" required></label><label class="field full">Release deadline (days)<input name="deadline" type="number" min=".1" max="2000" step=".1" required value="'+env.model.deadline+'"></label>'+env.model.resources.map(r=>'<label class="field">'+esc(r.name)+' slots<input type="number" min="1" max="12" required name="cap-'+r.id+'" value="'+r.capacity+'"></label>').join('')+'</div><div class="actions">'+button('add-task','Add task','plus','secondary').replace('<button','<button type="button"')+'<button class="btn primary">Save model</button></div></form>')
}
function editTask(id){
 editing=id||null
 const t=getTask(id)||{name:'',team:env.model.resources[0].id,days:1,uncertainty:.2,depends:[],kind:'task'}
 openModal(id?'Edit task':'Add task','<form id="task-form"><div class="form-grid"><label class="field full">Task name<input name="name" value="'+esc(t.name)+'" required maxlength="64"></label><label class="field">Assigned team<select name="team">'+teamOptions(t.team)+'</select></label><label class="field">Entity type<select name="kind"><option value="task">Task</option><option value="milestone" '+(t.kind==='milestone'?'selected':'')+'>Milestone</option></select></label><label class="field">Duration (days)<input name="days" type="number" min=".1" max="90" step=".1" value="'+t.days+'" required></label><label class="field">Uncertainty (± %)<input name="uncertainty" type="number" min="0" max="90" value="'+Math.round(t.uncertainty*100)+'" required></label><label class="field full">Predecessors<select name="depends" multiple size="5">'+env.model.tasks.filter(n=>n.id!==id).map(n=>'<option value="'+n.id+'" '+(t.depends.includes(n.id)?'selected':'')+'>'+esc(n.name)+'</option>').join('')+'</select><small>Use Ctrl or ⌘ to select multiple tasks.</small></label></div><div class="actions"><button class="btn primary">Save task</button></div></form>')
}
async function mutate(model){await api(envPath(),'PUT',{revision:env.revision,model});await load(env.id);closeModal();toast('Environment saved')}
function optimize(){
 openModal('Find minimum intervention','<p>Search the baseline and up to three extra slots for one team. Select the least additional capacity that meets your P90 target in 128 paired trials.</p><form id="optimization-form"><label class="field">Target P90 duration (days)<input name="deadline" type="number" min=".1" max="2000" step=".1" value="'+env.model.deadline+'" required></label><div class="actions"><button class="btn primary">'+icon('target',15)+'Search interventions</button></div></form>')
}
function settings(){
 openModal('Workspace settings','<div class="settings-block"><span class="field-label">Appearance</span><div class="theme-options">'+['dark','light'].map(s=>'<button class="btn secondary '+((s==='light')===document.documentElement.classList.contains('light')?'active':'')+'" data-act="theme" data-id="'+s+'">'+s[0].toUpperCase()+s.slice(1)+'</button>').join('')+'</div></div><div class="settings-block split"><div><h3>Animated signals</h3><p>Graph propagation and radar sweep</p></div><button class="btn secondary" data-act="motion">'+(document.documentElement.classList.contains('reduce-motion')?'Off':'On')+'</button></div><div class="settings-block split"><div><h3>Workspace data</h3><p>Remove saved records and account</p></div>'+button('delete-prompt','Delete…','minus','secondary')+'</div>')
}
function authDialog(mode){
 const reg=mode==='register'
 openModal(reg?'Create an account':'Sign in','<p>'+(reg?'Attach your current workspace to a local RIPPLE X account.':'Open your saved environments and simulation history.')+'</p><form id="auth-form" data-mode="'+mode+'"><div class="form-grid"><label class="field full">Username<input name="username" pattern="[a-zA-Z0-9_.\\-]{3,40}" minlength="3" maxlength="40" autocomplete="username" required autofocus></label><label class="field full">Password<input name="password" type="password" minlength="10" maxlength="128" autocomplete="'+(reg?'new-password':'current-password')+'" required><small>10–128 characters</small></label></div><div class="actions"><button class="btn primary">'+(reg?'Save workspace':'Sign in')+'</button></div></form>')
}
function docs(){
 openModal('Workspace guide','<div class="guide-list"><div><h3>Start with a model</h3><p>Reality Studio holds task estimates, prerequisites, team capacity, and a deadline. Import a JSON environment in Data Hub or edit the sample.</p></div><div><h3>Explore a future</h3><p>Run a baseline, adjust team capacity, or delay a task. Compare P50 and P90 durations in Multiverse Studio. An independent random seed controls each reproducible trial set.</p></div><div><h3>Review the evidence</h3><p>Open a decision passport to find its frozen input, seed, assumptions, and nominal schedule. The Atlas environment is synthetic.</p></div></div><div class="guide-actions"><a href="/about.html" class="btn secondary">About RIPPLE X '+icon('external',13)+'</a><a href="/api/docs" target="_blank" rel="noopener" class="btn secondary">API reference '+icon('external',13)+'</a><a href="/source.zip" download class="btn secondary">'+icon('download',13)+'Source & research</a></div>')
}
function alerts(){return deadlineAlerts(env,{api,openModal,toast})}
function searchDialog(){
 openModal('Search workspace','<label class="field">Find a page, task, team, or simulation<input id="workspace-search" autofocus placeholder="Search the workspace…" autocomplete="off"></label><ul class="compact-list search-list" id="search-results"></ul>')
 searchItems('')
}
function searchItems(query){
 const source=[...navs.flatMap(g=>g[1].map(([act,name,i])=>({act,name,i,group:'Page'}))),...graphData(env).nodes.map(n=>({act:'node',id:n.id,name:n.name,i:'graph',group:n.type})),...env.runs.map(r=>({act:'run-detail',id:r.id,name:r.settings.name,i:'branch',group:'Run'}))]
 const found=source.concat(Object.entries(laboratoryNames).filter(([key])=>!source.some(n=>n.act===key)).map(([act,name])=>({act,name,i:'flask',group:'Laboratory'}))).filter(n=>n.name.toLowerCase().includes(query.toLowerCase())).slice(0,14)
 el('search-results').innerHTML=found.map(n=>'<li><button data-act="'+n.act+'" data-id="'+esc(n.id||'')+'">'+icon(n.i,15)+esc(n.name)+'<small class="evidence push">'+esc(n.group)+'</small></button></li>').join('')||'<li class="empty">No matching items.</li>'
}
function importJson(raw){
 try{
  if(new Blob([raw]).size>150000)throw Error('Project files must be smaller than 150 KB.')
  const m=JSON.parse(raw)
  if(!m||!Array.isArray(m.tasks)||!Array.isArray(m.resources)||!m.name)throw Error('Include a project name, resources, and tasks. Download the sample for the full schema.')
  openModal('Import environment','<p><strong>'+esc(m.name)+'</strong> contains '+m.tasks.length+' tasks and '+m.resources.length+' resource pools. Importing creates an independent environment.</p><div class="actions">'+button('close','Cancel','x','secondary')+button('confirm-import','Import environment','upload')+'</div>');draft=m
 }catch(e){errorMessage(e)}
}
function showDay(){
 const day=Number(el('timeline-day').value)
 el('timeline-readout').textContent='Day '+fmt(day)
 dialog.querySelectorAll('.timeline-row').forEach(row=>{const start=Number(row.dataset.start),end=Number(row.dataset.end);row.classList.toggle('pending',start>day);row.classList.toggle('in-progress',start<=day&&day<end)})
}
function togglePlayback(){
 const input=el('timeline-day'),b=el('play-timeline')
 if(playback){clearInterval(playback);playback=null;b.innerHTML=icon('play',15);b.setAttribute('aria-label','Play schedule');return}
 if(Number(input.value)>=Number(input.max))input.value=0
 showDay();b.innerHTML=icon('pause',15);b.setAttribute('aria-label','Pause schedule')
 playback=setInterval(()=>{input.value=Math.min(Number(input.max),Number(input.value)+Number(input.max)/100);showDay();if(Number(input.value)>=Number(input.max))togglePlayback()},80)
}
function transformGraph(){const g=document.querySelector('.topology .viewport');if(g)g.setAttribute('transform','translate('+(360*(1-zoom)+pan[0])+' '+(138*(1-zoom)+pan[1])+') scale('+zoom+')');const z=document.querySelector('.zoom');if(z)z.textContent=Math.round(zoom*100)+'%'}
const actions={
 'copy-passport':id=>copyText(decisionLink(env.id,'passports',{passport:id}),'Passport link',{toast,openModal}),
 'copy-comparison':()=>copyText(decisionLink(env.id,'multiverse',{left:compareIds[0],right:compareIds[1]}),'Comparison link',{toast,openModal}),
 playback:togglePlayback,close:closeModal,menu:()=>setMenu(true,true),'hide-menu':()=>setMenu(false,true),
 simulate:()=>simulation(), 'stress-run':()=>simulation('delay',env.risks.find(r=>r.id==='risk-variance')?.target),risk:riskDetail,node:nodeDetail,
 'node-stress':id=>simulation('delay',id),'risk-test':()=>simulation(selectedRisk.id==='risk-capacity'?'capacity':'delay',selectedRisk.target),
 'run-detail':runDetail,'compare-run':id=>{compareIds=[(env.runs.find(r=>r.settings.mode==='baseline'&&r.id!==id)||env.runs.find(r=>r.id!==id)||getRun(id)).id,id];navigate('multiverse')},
 'delivery-evidence':origin=>{laboratory.setEvidenceOrigin(origin);navigate('evidence')},
 'track-release':id=>{selectDelivery(env.id,id);navigate('delivery')},
 'decision-brief':async id=>exportBrief(await api(envPath()+'/runs/'+id)),
 'export-model':()=>download(env.model,'release-model.json'),'export-passport':async id=>download(await api(envPath()+'/runs/'+id),'passport-'+id.slice(0,8)+'.json'),
 environments,'new-project':createProject,'switch':async id=>{compareIds=[];await load(id);closeModal();toast('Environment switched')},
 'edit-model':editModel,'edit-task':editTask,'add-task':()=>editTask(null),optimize,settings,docs,alerts,search:searchDialog,
 'apply-search':()=>simulation(searchResult.best.settings.mode,searchResult.best.settings.target,{...searchResult.best.settings,name:'Capacity search result'}),
 'paste-json':()=>openModal('Paste project JSON','<form id="paste-form"><label class="field">Project document<textarea name="json" required placeholder="Paste your environment JSON here"></textarea></label><div class="actions"><button class="btn primary">Review import</button></div></form>'),
 'confirm-import':async()=>{const r=await api('/api/v1/environments','POST',draft);closeModal();compareIds=[];await load(r.id);navigate('studio');toast('Environment imported')},
 'zoom-in':()=>{zoom=Math.min(2.5,zoom+.25);transformGraph()},'zoom-out':()=>{zoom=Math.max(.5,zoom-.25);transformGraph()},fit:()=>{zoom=1;pan=[0,0];transformGraph()},
 theme:s=>{document.documentElement.classList.toggle('light',s==='light');save('theme',s);settings()},
 motion:()=>{const off=document.documentElement.classList.toggle('reduce-motion');save('motion',off?'off':'on');settings()},
 profile:()=>openModal('Operator profile','<div class="inline-icon"><span class="avatar">OP</span><div><h3>'+esc(workspace.username||'Workspace operator')+'</h3><span class="evidence">'+(workspace.username?'Authenticated workspace owner':'Private browser session')+'</span></div></div><p>'+(workspace.username?'Your account holds your environments, version history, and simulation passports.':'Create an account to access this workspace from a new session, or sign in to your existing workspace.')+'</p><div class="actions">'+(workspace.username?button('logout','Sign out','external','secondary'):button('login','Sign in','user','secondary')+button('register','Create account','plus'))+'</div>'),
 register:()=>authDialog('register'),login:()=>authDialog('login'),
 logout:async()=>{await api('/api/v1/auth/logout','POST',{});await load();closeModal();toast('Signed out')},
 'delete-prompt':()=>openModal('Delete workspace?','<p>This permanently deletes all of your environments, revisions, runs, and account on this server. Export any records you want to keep first.</p><div class="actions">'+button('close','Cancel','x','secondary')+button('delete-confirmed','Delete workspace','minus','secondary')+'</div>'),
 'delete-confirmed':async()=>{await api('/api/v1/workspace','DELETE',{});await load();closeModal();toast('Workspace deleted')},
 history:async()=>{const records=await api(envPath()+'/history');openModal('Model history','<ul class="compact-list">'+records.map(r=>'<li><button data-act="inspect-revision" data-id="'+r.revision+'"><span class="run-icon">'+icon('history',15)+'</span><span>'+esc(r.model.name)+' · revision '+r.revision+'<br><small class="evidence">'+esc(r.created.slice(0,10))+' · '+r.model.tasks.length+' tasks</small></span>'+icon('right',14)+'</button></li>').join('')+'</ul>')},
 'inspect-revision':async id=>{const r=(await api(envPath()+'/history')).find(v=>v.revision===Number(id));openModal('Model revision '+r.revision,'<p>'+esc(r.model.name)+' · '+r.model.tasks.length+' tasks · '+r.model.resources.length+' teams · Deadline '+fmt(r.model.deadline)+' days</p><p class="note">'+esc(r.model.source)+'</p><div class="actions">'+button('fork-revision','Fork this revision','branch')+'</div>');draft=r.model;editing=r.revision},
 'fork-revision':async()=>{const r=await api(envPath()+'/branches','POST',{version:editing,name:draft.name.slice(0,56)+' · fork'});closeModal();await load(r.id);navigate('studio');toast('Independent branch created')},
 retry:()=>startWorkspace()
}
for(const p of Object.keys(pageNames))actions[p]=()=>navigate(p)
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]');if(!b)return
 e.preventDefault()
 if(b.dataset.busy)return
 b.dataset.busy='1'
 try{await actions[b.dataset.act]?.(b.dataset.id)}catch(err){errorMessage(err)}finally{delete b.dataset.busy}
})
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(env)searchDialog()}
 if(e.key==='Escape'&&!dialog.open&&document.body.classList.contains('menu-open'))setMenu(false,true)
 if((e.key==='Enter'||e.key===' ')&&e.target.matches('g[data-act]')){e.preventDefault();actions[e.target.dataset.act]?.(e.target.dataset.id)}
})
document.addEventListener('input',e=>{if(e.target.id==='workspace-search')searchItems(e.target.value);if(e.target.id==='timeline-day')showDay()})
document.addEventListener('change',async e=>{
 const t=e.target
 if(t.id==='sim-mode')renderScenarioInputs(t.value)
 if(t.dataset.compare!==undefined){compareIds[Number(t.dataset.compare)]=t.value;render()}
 if(t.id==='file-import'&&t.files[0]){try{if(t.files[0].size>150000)throw Error('Maximum input size is 150 KB.');importJson(await t.files[0].text())}catch(err){errorMessage(err)}t.value=''}
})
document.addEventListener('submit',async e=>{
 if(e.target.dataset.labForm)return
 e.preventDefault();const f=e.target,values=new FormData(f),v=Object.fromEntries(values),submit=e.submitter
 if(submit?.disabled)return
 if(submit){submit.disabled=true;submit.setAttribute('aria-busy','true')}
 try{
  if(f.id==='auth-form'){
   await api('/api/v1/auth/'+f.dataset.mode,'POST',{username:v.username,password:v.password});compareIds=[];
   if(new URLSearchParams(location.search).has('env')){closeModal();await startWorkspace()}
   else{await load();closeModal()}
   toast(f.dataset.mode==='register'?'Account created and workspace saved':'Signed in')
  }else if(f.id==='simulation-form'){
   const settings={name:v.name,mode:v.mode,target:v.target||'',change:Number(v.change||1),seed:Number(v.seed),trials:Number(v.trials)}
   if(v.mode==='recovery')settings.staffing={team:v.recoveryTeam,slots:Number(v.slots)}
   const signature=JSON.stringify([env.id,env.revision,settings])
   if(pendingRun?.signature!==signature)pendingRun={signature,id:crypto.randomUUID()}
   const r=await api(envPath()+'/runs','POST',{settings,revision:env.revision,request_id:pendingRun.id})
   await refresh();await runDetail(r.id);toast('Simulation completed')
  }else if(f.id==='model-form'){
   const m=structuredClone(env.model);m.name=v.name;m.deadline=+v.deadline;m.resources.forEach(r=>r.capacity=Number(v['cap-'+r.id]));await mutate(m)
  }else if(f.id==='task-form'){
   const m=structuredClone(env.model),t={id:editing||'task-'+crypto.randomUUID().slice(0,8),name:v.name,team:v.team,days:+v.days,uncertainty:+v.uncertainty/100,depends:values.getAll('depends'),kind:v.kind}
   if(editing)m.tasks[m.tasks.findIndex(x=>x.id===editing)]=t;else m.tasks.push(t)
   await mutate(m)
  }else if(f.id==='optimization-form'){
   searchResult=await api(envPath()+'/search','POST',{deadline:+v.deadline,seed:42});const b=searchResult.best
   openModal('Intervention search',status(searchResult.feasible?'Target reached':'Closest candidate')+'<h2>'+esc(b.slots?'Add '+b.slots+' slot'+(b.slots>1?'s':'')+' to '+b.team:'Keep baseline capacity')+'</h2><p>P90 finish of '+fmt(b.p90)+' days against a '+fmt(+v.deadline)+'-day target. The search evaluated '+searchResult.examined+' candidates using a common seed.</p><p class="note">'+(searchResult.feasible?'Least extra capacity within the tested one-team candidates.':'No candidate in the one-team, three-slot search reached this target.')+'</p><div class="actions">'+button('apply-search','Simulate candidate','play')+'</div>')
  }else if(f.id==='paste-form')importJson(v.json)
  else if(f.id==='new-project-form'){
   const r=await api('/api/v1/environments','POST',{name:v.name,deadline:+v.deadline,resources:[{id:'team',name:v.team,capacity:1}],tasks:[{id:'planning',name:'Project planning',team:'team',days:1,depends:[]}]})
   closeModal();compareIds=[];await load(r.id);navigate('studio');toast('Environment created')
  }
 }catch(err){errorMessage(err)}finally{if(submit){submit.disabled=false;submit.removeAttribute('aria-busy')}}
})
document.addEventListener('dragover',e=>{const z=e.target.closest('#drop-zone');if(z){e.preventDefault();z.classList.add('drag')}})
document.addEventListener('dragleave',e=>e.target.closest('#drop-zone')?.classList.remove('drag'))
document.addEventListener('drop',async e=>{const z=e.target.closest('#drop-zone');if(z){e.preventDefault();z.classList.remove('drag');const f=e.dataTransfer.files[0];if(f){if(f.size>150000)return errorMessage(Error('Maximum input size is 150 KB.'));importJson(await f.text())}}})
let drag=null
document.addEventListener('pointerdown',e=>{const stage=e.target.closest('.graph-stage');if(stage&&!e.target.closest('[data-act],.graph-tools')&&e.button===0){drag={stage,start:[e.clientX,e.clientY],old:pan.slice()};stage.setPointerCapture(e.pointerId);stage.classList.add('dragging')}})
document.addEventListener('pointermove',e=>{if(!drag)return;const scale=Math.min(drag.stage.clientWidth/720,drag.stage.clientHeight/276);pan=[drag.old[0]+(e.clientX-drag.start[0])/scale,drag.old[1]+(e.clientY-drag.start[1])/scale];transformGraph()})
function endDrag(){drag?.stage.classList.remove('dragging');drag=null}
document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag)
function setConnection(online){
 document.body.classList.toggle('offline',!online)
 const line=document.querySelector('.status-line')
 if(line)line.innerHTML='<i class="status-dot"></i>'+(online?'System online':'Offline')
 const graphBadge=document.querySelector('.graph-panel .live-tag')
 if(graphBadge)graphBadge.innerHTML='<i></i>'+(online?'LIVE':'SNAPSHOT')
}
async function syncView(){
 if(!env||checking||document.hidden||document.body.classList.contains('menu-open')||dialog.open||document.activeElement?.matches('input,select,textarea'))return
 const current=env.id
 checking=true
 try{
  const fresh=await api(envPath())
  if(env.id!==current||dialog.open)return
  if(fresh.role!==env.role||fresh.revision!==env.revision||fresh.runs[0]?.id!==env.runs[0]?.id){env=fresh;render();toast('Workspace updated')}
  setConnection(true)
 }catch(e){
  if(env.id!==current)return
  if(e.status===401||e.status===404){
   try{
    await load()
    setConnection(true)
    toast(e.status===401?'Session ended. A new workspace is open.':'Access changed. Your available workspace is open.')
    return
   }catch{}
  }
  setConnection(false)
 }finally{checking=false}
}
setInterval(syncView,45000)
window.addEventListener('offline',()=>setConnection(false))
window.addEventListener('online',syncView)
async function startWorkspace(){
 const params=new URLSearchParams(location.search),id=params.get('env')
 if(id&&params.has('left')&&params.has('right'))compareIds=[params.get('left'),params.get('right')]
 await load(id,Boolean(id))
 if(id){
  const keys=['plan','passport','left','right']
  if(keys.some(k=>params.has(k)&&!getRun(params.get(k))))throw Error('The linked decision is unavailable in this project.')
  if(page==='passports'&&params.has('passport'))await runDetail(params.get('passport'))
 }
}
startWorkspace().then(()=>{const mode=new URLSearchParams(location.search).get('account');if(['login','register'].includes(mode)){history.replaceState(null,'',location.pathname+location.hash);authDialog(mode)}}).catch(e=>{main.innerHTML='<section class="panel padded"><h2>Workspace unavailable</h2><p>'+esc(e.message)+'</p><div class="actions">'+button('retry','Retry connection','pulse')+'<button class="btn secondary" data-act="login">Sign in</button><a class="btn secondary" href="/">My workspace</a>'+'</div></section>'})
