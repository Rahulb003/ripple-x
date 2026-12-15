import {esc} from './ui.js'

const list=document.querySelector('#endpoints')
const tools=document.querySelector('.api-tools')
const search=document.querySelector('#api-search')
const method=document.querySelector('#api-method')
const count=document.querySelector('#api-count')
let spec

function operation(verb,entry){
 const ref=entry.requestBody?.content?.['application/json']?.schema?.$ref
 const body=ref?spec.components.schemas[ref.split('/').at(-1)]:entry.requestBody?.content
 const auth=entry.security?.[0]
 const access=auth?.integrationKey?'Bearer integration key':auth?.workspaceSession?'Workspace session cookie':'Available without a session'
 const details={parameters:entry.parameters,request:body,responses:entry.responses}
 return '<details><summary><span class="pill">'+esc(verb.toUpperCase())+'</span> '+esc(entry.summary)+'</summary><p class="footnote">'+esc(access)+'</p><pre>'+esc(JSON.stringify(details,null,2))+'</pre></details>'
}
function filter(){
 const query=search.value.trim().toLowerCase()
 let total=0
 const groups=[]
 for(const [path,methods] of Object.entries(spec.paths)){
  const matches=Object.entries(methods).filter(([verb,entry])=>(!method.value||verb===method.value)&&
    [path,verb,entry.summary].join(' ').toLowerCase().includes(query))
  if(!matches.length)continue
  total+=matches.length
  groups.push('<section class="panel padded"><h2>'+esc(path)+'</h2>'+matches.map(([verb,entry])=>operation(verb,entry)).join('')+'</section>')
 }
 list.innerHTML=groups.join('')||'<div class="panel padded">No endpoints match your filters. <button type="button" class="lab-action" id="api-reset">Clear filters</button></div>'
 count.textContent=total+' operation'+(total===1?'':'s')
}
async function load(){
 try{
  const response=await fetch('/api/v1/openapi.json')
  if(!response.ok)throw Error()
  spec=await response.json()
  document.querySelector('#api-version').textContent='Version '+spec.info.version+' · Projects, forecasts, delivery records and collaboration.'
  for(const verb of [...new Set(Object.values(spec.paths).flatMap(Object.keys))].sort())method.add(new Option(verb.toUpperCase(),verb))
  tools.hidden=false
  filter()
 }catch{list.innerHTML='<div class="panel padded">The API contract could not be loaded. <button class="lab-action" id="api-retry">Retry</button></div>'}
}
search.addEventListener('input',filter)
method.addEventListener('change',filter)
list.addEventListener('click',e=>{
 if(e.target.id==='api-retry'){load();return}
 if(e.target.id==='api-reset'){search.value='';method.value='';filter();search.focus()}
})
load()
