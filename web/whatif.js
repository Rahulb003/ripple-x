import {esc,icon,fmt} from './ui.js'

const signed=value=>(value>0?'+':'')+fmt(value)
const ticks=(start,end,count)=>Array.from({length:count},(_,i)=>start+(end-start)*i/(count-1))
function forecastChart(base,change,deadline,incident){
 const profiles=incident?[base,change,incident]:[base,change]
 const xMin=Math.floor(Math.min(...profiles.map(r=>r.quantiles[0]),deadline))
 const xMax=Math.max(xMin+1,Math.ceil(Math.max(...profiles.map(r=>r.quantiles.at(-1)),deadline)))
 const x=d=>46+(d-xMin)/(xMax-xMin)*548,y=p=>174-p*1.45
 const coords=r=>r.quantiles.map((v,i)=>[x(v),y((i+1)*5)].join(',')).join(' ')
 return '<svg class="whatif-chart" viewBox="0 0 630 212" role="img" aria-label="Cumulative completion forecasts. Horizontal axis is release duration in days; vertical axis is fraction of simulated releases completed.">'+
 [0,25,50,75,100].map(p=>'<path d="M46 '+y(p)+'H594" class="plot-grid"/><text x="37" y="'+(y(p)+4)+'" text-anchor="end">'+p+'%</text>').join('')+
 ticks(xMin,xMax,5).map(d=>'<text x="'+x(d)+'" y="199" text-anchor="middle">'+fmt(d)+'d</text>').join('')+
 '<path d="M'+x(deadline)+' 22V174" class="plot-deadline"/><text x="'+Math.min(556,Math.max(76,x(deadline)))+'" y="15" text-anchor="middle">Deadline</text>'+
 '<polygon points="'+x(change.quantiles[0])+',174 '+coords(change)+' '+x(change.quantiles.at(-1))+',174" fill="var(--lime)" opacity=".075"/>'+
 '<polyline points="'+coords(base)+'" class="plot-base"/>'+(incident?'<polyline points="'+coords(incident)+'" class="plot-incident"/>':'')+'<polyline points="'+coords(change)+'" class="plot-change"/><circle cx="'+x(change.p90)+'" cy="'+y(90)+'" r="4" fill="var(--lime)"/></svg>'
}
function metric(label,previous,next,unit,reference='Baseline'){
 const diff=next-previous
 return '<div class="pulse-stat"><small>'+label+'</small><strong>'+fmt(next)+'<em>'+unit+'</em></strong><span>'+reference+' '+fmt(previous)+unit+' · '+signed(diff)+(unit==='%'?' pp':unit)+'</span></div>'
}
const selections=new Map()
export function mountWhatIf(host,env,{api,runDetail,refresh,toast}){
 let mode='delay',target='',change=3,serial=0,timer,saved=null,saving=false,requestId='',sort='impact'
 let ranked=null
 const rankKey=()=>JSON.stringify([mode,target,change,slots])
 let recovery=false,team=env.risks.find(r=>r.id==='risk-capacity')?.target||env.model.resources[0].id,slots=1
 const withRecovery=()=>mode==='delay'&&recovery
 const base='/api/v1/environments/'+env.id
 const canSave=env.role!=='viewer'
 const collection=()=>mode==='delay'?env.model.tasks:env.model.resources
 function choose(){target=(mode==='delay'?env.risks.find(r=>r.id==='risk-variance'):env.risks.find(r=>r.id==='risk-capacity'))?.target||collection()[0].id}
 choose()
 const key=env.id+":"+env.revision,previous=selections.get(key)
 if(previous){mode=previous.mode;target=previous.target;change=previous.change;recovery=previous.recovery||false;team=previous.team||team;slots=previous.slots||1}
 host.innerHTML='<div class="pulse-layout"><section class="panel pulse-controls"><div class="panel-head"><div class="panel-title">'+icon('sliders')+'<h2>Change an assumption</h2></div></div><div class="padded"><div class="pulse-segments"><button data-mode="delay">Task delay</button><button data-mode="capacity">Team capacity</button></div><label class="field"><span id="target-label"></span><select id="pulse-target"></select></label><label class="dial-label" for="pulse-slider"><span id="delta-label"></span><output id="delta-value"></output></label><input type="range" id="pulse-slider" min="1" max="10" step="1" value="3"><div class="scale-ends"><span>1</span><span>10</span></div><div id="response-controls"><label class="response-switch"><input type="checkbox" id="response-toggle">Test a staffing response</label><div id="staffing-fields" hidden><label class="field">Recovery team<select id="response-team" aria-label="Recovery team"></select></label><label class="dial-label" for="response-slots">Additional slots<output id="slots-readout"></output></label><input id="response-slots" type="range" min="1" max="10" step="1"></div></div><div class="pulse-meta"><span>Release deadline</span><b>'+fmt(env.model.deadline)+' days</b><span>Simulation</span><b>256 trials · seed 42</b><span>Model revision</span><b>'+env.revision+'</b></div>'+(canSave?'<button id="pulse-save" class="btn primary" disabled>'+icon('branch',15)+'Save scenario</button>':'<p class="note">Viewer access · preview only</p>')+'</div></section><section class="panel"><div class="panel-head"><div class="panel-title">'+icon('pulse')+'<h2>Release forecast</h2></div><span id="pulse-status" class="neutral-badge" role="status"></span></div><div id="pulse-plot" class="padded"></div></section></div><section class="panel recovery-comparison" id="recovery-options" hidden><div class="panel-head"><h2>Staffing alternatives</h2><button class="btn secondary" id="rank-teams">Compare teams</button></div><div id="team-ranks" aria-live="polite"></div></section><section class="panel pulse-impact"><div class="panel-head"><div class="panel-title">'+icon('graph')+'<h2>Task impact</h2></div><select id="pulse-sort" aria-label="Task impact order"><option value="impact">Largest shift</option><option value="time">Schedule order</option></select></div><div id="pulse-rows"></div></section><div role="alert" id="pulse-error"></div>'
 const el=id=>host.querySelector('#'+id)
 const here=()=>host.isConnected
 function controls(){
  el('response-controls').hidden=mode!=='delay'
  el('staffing-fields').hidden=!withRecovery();el('response-toggle').checked=recovery
  el('response-team').innerHTML=env.model.resources.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>').join('')
  el('response-team').value=team;el('response-slots').value=slots;el('slots-readout').textContent='+'+slots
  el('recovery-options').hidden=!withRecovery()
  host.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
  el('target-label').textContent=mode==='delay'?'Delayed task':'Resource team'
  el('pulse-target').innerHTML=collection().map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');el('pulse-target').value=target
  el('delta-label').textContent=mode==='delay'?'Additional duration':'Additional capacity'
  el('pulse-slider').value=change
  el('delta-value').textContent='+'+change+(mode==='delay'?' days':' slots')
 }
 function rows(){
  if(!saved)return
  const {baseline,changed,incident}=saved.data
  const reference=incident||baseline
  const data=env.model.tasks.map(t=>{const before=reference.schedule[t.id][1],after=changed.schedule[t.id][1];return {...t,before,after,delta:after-before}}).filter(t=>Math.abs(t.delta)>.0005)
  data.sort((a,b)=>sort==='time'?a.after-b.after:Math.abs(b.delta)-Math.abs(a.delta)||a.after-b.after)
  el('pulse-rows').innerHTML=data.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Task</th><th>'+(incident?'Delay only':'Baseline finish')+'</th><th>Scenario finish</th><th>Shift</th></tr></thead><tbody>'+data.map(t=>'<tr><td><button data-act="node" data-id="'+esc(t.id)+'">'+esc(t.name)+'</button></td><td>'+fmt(t.before)+' d</td><td>'+fmt(t.after)+' d</td><td><span class="pulse-shift '+(t.delta>0?'later':'earlier')+'">'+signed(t.delta)+' d</span></td></tr>').join('')+'</tbody></table></div><p class="pulse-caption">Finish days use nominal task estimates. The forecast above samples duration uncertainty.</p>':'<p class="empty">No task finish changes in the nominal schedule at this setting.</p>'
 }
 function queue(){
  selections.set(key,{mode,target,change,recovery,team,slots})
  el('team-ranks').innerHTML='';el('rank-teams').disabled=true
  const ticket=++serial;clearTimeout(timer);saved=null;requestId=crypto.randomUUID()
  const save=el('pulse-save');if(save)save.disabled=true
  el('pulse-status').textContent='Calculating…';el('pulse-plot').setAttribute('aria-busy','true');el('pulse-rows').innerHTML='';el('pulse-error').textContent=''
  const item=collection().find(x=>x.id===target)
  const settings={name:(item.name.slice(0,45)+' +'+change+(mode==='delay'?'d delay':' slots')),mode,target,change,trials:256,seed:42}
  if(withRecovery()){
   settings.mode='recovery';settings.staffing={team,slots};settings.name=item.name.slice(0,22)+' +'+change+'d / '+env.model.resources.find(r=>r.id===team).name.slice(0,22)+' +'+slots
  }
  timer=setTimeout(async()=>{
   if(!here()||ticket!==serial)return
   try{
    const data=await api(base+'/preview','POST',{revision:env.revision,settings})
    if(!here()||ticket!==serial)return
    const a=data.baseline,b=data.changed,incident=data.incident,comparison=incident||a
    el('pulse-plot').innerHTML='<div class="pulse-legend"><span>Baseline</span>'+(incident?'<span class="incident-key">Delay only</span>':'')+'<span>'+(incident?'Recovery plan':'Changed plan')+'</span></div>'+forecastChart(a,b,env.model.deadline,incident)+'<div class="pulse-stats">'+metric('Median finish',comparison.p50,b.p50,'d',incident?'Delay only':'Baseline')+metric('P90 finish',comparison.p90,b.p90,'d',incident?'Delay only':'Baseline')+metric('On-time trials',comparison.on_time,b.on_time,'%',incident?'Delay only':'Baseline')+'</div>'
    if(incident){
     const gain=incident.p90-b.p90
     el('pulse-plot').insertAdjacentHTML('beforeend','<p class="recovery-verdict">'+(gain>0?'Additional staffing brings the P90 finish forward by <strong>'+fmt(gain)+' days</strong>.':gain<0?'The P90 finish moves later by <strong>'+fmt(-gain)+' days</strong>.':'Additional staffing leaves the modeled P90 finish unchanged.')+' Deadline: '+fmt(env.model.deadline)+' days.</p>')
     if(ranked?.key===rankKey())displayRanks(ranked.options)
     el('rank-teams').disabled=false
    }
    el('pulse-status').textContent='Preview ready';saved={settings,data};rows();if(save)save.disabled=saving
   }catch(e){if(here()&&ticket===serial){el('pulse-plot').innerHTML='';el('pulse-status').textContent='Unavailable';el('pulse-error').textContent=e.message}}
   finally{if(here()&&ticket===serial)el('pulse-plot').removeAttribute('aria-busy')}
  },120)
 }
 host.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(saving||b.dataset.mode===mode)return;mode=b.dataset.mode;change=mode==='delay'?3:1;choose();controls();queue()})
 el('pulse-target').onchange=e=>{target=e.target.value;queue()}
 el('pulse-slider').oninput=e=>{change=Number(e.target.value);el('delta-value').textContent='+'+change+(mode==='delay'?' days':' slots');queue()}
 el('response-toggle').onchange=e=>{recovery=e.target.checked;controls();queue()}
 el('response-team').onchange=e=>{team=e.target.value;queue()}
 el('response-slots').oninput=e=>{slots=Number(e.target.value);el('slots-readout').textContent='+'+slots;queue()}
 function displayRanks(options){
  el('team-ranks').innerHTML='<div class="table-wrap"><table class="data-table"><thead><tr><th>Resource team</th><th>P90 finish</th><th>Days saved vs delay</th><th>On time</th><th></th></tr></thead><tbody>'+options.map(o=>'<tr><td>'+esc(o.name)+'</td><td>'+fmt(o.p90)+' d</td><td>'+fmt(o.days_saved)+'</td><td>'+fmt(o.on_time)+'%</td><td>'+(o.team===team?'Selected':'<button class="lab-action" data-pick="'+esc(o.team)+'" aria-label="Use '+esc(o.name)+'">Use team</button>')+'</td></tr>').join('')+'</tbody></table></div>'
 }
 el('rank-teams').onclick=async()=>{
  if(!saved||!withRecovery())return
  const ticket=serial;el('rank-teams').disabled=true;el('team-ranks').textContent='Comparing resource teams…'
  try{
   const result=await api(base+'/recovery-options','POST',{revision:env.revision,settings:saved.settings})
   if(!here()||ticket!==serial)return
   ranked={key:rankKey(),options:result.options};displayRanks(result.options)
  }catch(e){if(here()&&ticket===serial)el('team-ranks').textContent=e.message}
  finally{if(here()&&ticket===serial)el('rank-teams').disabled=false}
 }
 el('team-ranks').onclick=e=>{const pick=e.target.closest('[data-pick]');if(pick){team=pick.dataset.pick;controls();queue()}}
 el('pulse-sort').onchange=e=>{sort=e.target.value;rows()}
 if(canSave)el('pulse-save').onclick=async()=>{
  if(!saved||saving)return
  saving=true;host.querySelectorAll('button,input,select').forEach(c=>c.disabled=true)
  try{
   const result=await api(base+'/runs','POST',{revision:env.revision,settings:saved.settings,request_id:requestId})
   if(!here())return
   await refresh();await runDetail(result.id);toast('Scenario saved with its decision passport')
  }catch(e){if(here())el('pulse-error').textContent=e.message}
  finally{saving=false;if(here())host.querySelectorAll('button,input,select').forEach(c=>c.disabled=false)}
 }
 controls();queue()
}
