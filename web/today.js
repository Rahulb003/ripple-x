import {esc,fmt} from './ui.js'
import {copyText,decisionLink} from './decision-links.js'

const own=(map,key)=>Object.hasOwn(map||{},key)?map[key]:null
const state=(t,id)=>own(t.completed,id)?'Completed':own(t.active,id)?'In progress':'Pending'
function classify(task,states){
 if(states[task.id]!=='Pending')return states[task.id]
 return task.depends.every(id=>states[id]==='Completed')?'Ready to start':'Blocked'
}
export function checkpointSummary(passport,tracker,version){
 const index=tracker.history.findIndex(h=>h.version===version)
 if(index<0)return ''
 const h=tracker.history[index],prior=tracker.history[index-1]||passport.result
 const tasks=passport.model.tasks
 const states=Object.fromEntries(tasks.map(task=>[task.id,state(tracker,task.id)]))
 function rewind(change){states[change.task]=({completed:'Completed',active:'In progress',pending:'Pending'})[change.before.state]}
 tracker.history.slice(index+1).reverse().forEach(entry=>(entry.changes||[]).forEach(rewind))
 const after=Object.fromEntries(tasks.map(t=>[t.id,classify(t,states)]))
 ;(h.changes||[]).forEach(rewind)
 const lines=[passport.settings.name+' · Checkpoint '+version+' · Day '+fmt(h.day)]
 for(const status of ['Completed','In progress','Ready to start','Blocked']){
  const names=tasks.filter(task=>after[task.id]===status&&classify(task,states)!==status).map(task=>task.name)
  if(names.length)lines.push(status+' — '+names.join(', '))
 }
 lines.push('P90 finish moved from day '+fmt(prior.p90)+' to day '+fmt(h.p90)+'. On-time trials '+fmt(prior.on_time)+'% → '+fmt(h.on_time)+'%.')
 if(h.note)lines.push(h.note)
 return lines.join('\n')
}

export function todayBoard(host,env,response,ctx){
 const {passport:p,tracker:t}=response,owners=t.owners||{},tasks=p.model.tasks
 const states=Object.fromEntries(tasks.map(task=>[task.id,state(t,task.id)]))
 const taskOwners=[...new Set(Object.values(owners))].sort()
 const groups=['Ready to start','In progress','Blocked','Completed']
 const opt=(v,l)=>'<option value="'+esc(v)+'">'+esc(l)+'</option>'
 host.innerHTML='<section class="panel padded"><div class="ops-header"><h2>Task board</h2><span class="neutral-badge">Checkpoint '+t.version+'</span></div><div class="ops-controls"><label class="field">Release day<input type="number" step="any" min="'+t.day+'" max="20000" value="'+t.day+'" id="board-day"></label><label class="field">Owner<select id="board-owner">'+opt('all','All owners')+(ctx.username?opt('mine','Assigned to me'):'')+opt('none','Unassigned')+taskOwners.map(v=>opt('person:'+v,v)).join('')+'</select></label><label class="field">Show<select id="board-filter">'+['All open tasks','Past planned finish',...groups].map(v=>opt(v,v)).join('')+'</select></label></div><p class="footnote">Ready tasks have completed prerequisites. Check team availability before starting.</p><div class="today-tasks"></div></section>'+
  (t.version?'<section class="panel padded"><div class="ops-header"><h2>Latest checkpoint update</h2><button class="btn secondary" data-copy-summary>Copy update</button></div><p class="standup">'+esc(checkpointSummary(p,t,t.version))+'</p></section>':'')
 const render=()=>{
  const day=Math.max(t.day,Number(host.querySelector('#board-day').value)),filter=host.querySelector('#board-filter').value,who=host.querySelector('#board-owner').value
  const items=tasks.map(task=>{
   const status=classify(task,states),owner=own(owners,task.id)||''
   const overdue=status!=='Completed'&&p.result.schedule[task.id][1]<day
   return {task,status,owner,overdue}
  }).filter(r=>(who==='all'||(who==='none'?!r.owner:who==='mine'?r.owner.toLowerCase()===ctx.username.toLowerCase():who==='person:'+r.owner))&&
   (filter==='All open tasks'?r.status!=='Completed':filter==='Past planned finish'?r.overdue:r.status===filter))
  host.querySelector('.today-tasks').innerHTML=groups.map(group=>{
   const matching=items.filter(r=>r.status===group)
   if(!matching.length)return ''
   return '<h3>'+group+' <small>'+matching.length+'</small></h3>'+matching.map(({task,owner,overdue})=>{
    const deps=task.depends.filter(id=>states[id]!=='Completed').map(id=>tasks.find(t=>t.id===id).name)
    return '<div class="ops-item"><span><strong>'+esc(task.name)+'</strong><small>'+esc(p.model.resources.find(r=>r.id===task.team).name)+' · '+esc(owner||'Unassigned')+(overdue?' · Past planned finish':'')+(deps.length?' · Waiting on '+esc(deps.join(', ')):'')+'</small></span>'+
     (env.role!=='viewer'&&!t.evidence_id?'<button type="button" class="lab-action" data-owner-task="'+esc(task.id)+'">'+(owner?'Change owner':'Assign owner')+'</button><button type="button" class="btn secondary" data-update-task="'+esc(task.id)+'">Update</button>':'')+'</div>'
   }).join('')
  }).join('')||'<p class="empty">No tasks match these filters.</p>'
 }
 const updatePanel=host.querySelector('.standup')?.closest('section')
 if(updatePanel)host.prepend(updatePanel)
 host.oninput=render
 host.onclick=e=>{
  if(e.target.closest('[data-copy-summary]'))copyText(checkpointSummary(p,t,t.version),'Checkpoint update',ctx)
  const update=e.target.closest('[data-update-task]')?.dataset.updateTask
  if(update){ctx.editTask(update);return}
  const id=e.target.closest('[data-owner-task]')?.dataset.ownerTask
  if(!id)return
  const task=tasks.find(t=>t.id===id),previous=own(owners,id)||''
  ctx.openModal('Assign '+task.name,'<form id="owner-form"><label class="field">Task owner<input name="owner" maxlength="64" list="known-owners" value="'+esc(previous)+'" placeholder="Name or workspace username"></label><datalist id="known-owners">'+[...new Set([...taskOwners,...(response.people||[]),ctx.username].filter(Boolean))].map(v=>opt(v,v)).join('')+'</datalist><p class="footnote">Use a teammate’s workspace username for their Assigned to me view. Leave blank to unassign.</p><p role="alert" class="delivery-error"></p><button class="btn primary">Save owner</button></form>')
  const f=document.querySelector('#owner-form')
  f.onsubmit=async event=>{
   event.preventDefault();event.stopPropagation()
   const b=f.querySelector('button');if(b.disabled)return;b.disabled=true
   try{await ctx.api('/api/v1/environments/'+env.id+'/runs/'+p.id+'/owner','PUT',{task:id,owner:f.elements.owner.value,previous})
    ctx.closeModal();await ctx.refreshTracker();ctx.toast('Task owner saved')
   }catch(err){f.querySelector('[role=alert]').textContent=err.message}finally{b.disabled=false}
  }
 }
 render()
}

export function summaryActions(h,p,t,env,ctx){
 const summary=checkpointSummary(p,t,h.version)
 const box=document.querySelector('#checkpoint-sharing')
 box.innerHTML='<p class="standup">'+esc(summary)+'</p><div class="actions"><button type="button" class="btn secondary" data-share="summary">Copy update</button><button type="button" class="btn secondary" data-share="link">Copy checkpoint link</button></div>'
 box.onclick=e=>{
  const type=e.target.closest('[data-share]')?.dataset.share
  if(type==='summary')copyText(summary,'Checkpoint update',ctx)
  if(type==='link')copyText(decisionLink(env.id,'delivery',{plan:p.id,checkpoint:h.version}),'Checkpoint link',ctx)
 }
}
