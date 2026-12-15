import {esc,icon,smallButton,fmt} from './ui.js'
export const colors={task:'#bcf777',resource:'#b59aef',milestone:'#7dd9df',risk:'#efac69'}
const atlas={
 scope:[72,142],schema:[128,146], 'design-kit':[194,51],infra:[222,109],spec:[149,86],tokens:[270,37],db:[240,164],auth:[140,100],cache:[280,115],shell:[269,216],
 core:[354,139],gateway:[490,65],events:[412,114],reviews:[378,241],routes:[554,102],sync:[460,147],integration:[512,197],
 contract:[569,171],e2e:[592,222],perf:[436,228],fixes:[614,141],staging:[609,75],audit:[657,142],release:[650,191],
 platform:[236,68],design:[137,38],api:[393,49],qa:[251,234],ops:[560,38],
 'risk-capacity':[153,214],'risk-variance':[521,118],'risk-fanout':[62,71]
}
const landmarks=new Set(['core','auth','platform','gateway','risk-capacity','integration','release'])
export function graphData(env){
 const m=env.model,nodes=[...m.tasks.map(n=>({...n,type:n.kind})),...m.resources.map(n=>({...n,type:'resource'})),...env.risks.map(r=>({...r,name:r.title,type:'risk'}))]
 const edges=[]
 for(const t of m.tasks){for(const d of t.depends)edges.push({a:d,b:t.id,type:'dependency'});edges.push({a:t.team,b:t.id,type:'assignment'})}
 for(const r of env.risks)edges.push({a:r.target,b:r.id,type:'signal'})
 const isAtlas=m.tasks.some(t=>t.id==='core') && m.tasks.filter(t=>atlas[t.id]).length>=12
 const positions=new Map()
 if(isAtlas){
  nodes.forEach((n,i)=>positions.set(n.id,(Object.hasOwn(atlas,n.id)?atlas[n.id]:null)||[40+(i%7)*99,40+Math.floor(i/7)*44]))
 }else{
  const layers=new Map(), tasks=new Map(m.tasks.map(t=>[t.id,t]))
  function depth(t){if(!layers.has(t.id))layers.set(t.id,1+Math.max(-1,...t.depends.map(d=>depth(tasks.get(d)))));return layers.get(t.id)}
  m.tasks.forEach(depth)
  const max=Math.max(1,...layers.values()), groups={}
  for(const t of m.tasks)(groups[depth(t)]??=[]).push(t)
  Object.entries(groups).forEach(([d,list])=>list.forEach((t,i)=>positions.set(t.id,[65+570*Number(d)/max,70+150*(i+1)/(list.length+1)])))
  const extras=nodes.filter(n=>!tasks.has(n.id))
  extras.forEach((n,i)=>positions.set(n.id,[50+600*(i+.5)/extras.length,n.type==='risk'?244:32]))
 }
 return {nodes,edges,positions,isAtlas}
}
export function graphSvg(env,full=false){
 const {nodes,edges,positions,isAtlas}=graphData(env), byId=Object.fromEntries(nodes.map(n=>[n.id,n]))
 const curves=edges.map((e,i)=>{
  const [x,y]=positions.get(e.a),[tx,ty]=positions.get(e.b)
  const bend=(i%2?1:-1)*Math.min(37,Math.abs(x-tx)*.13), cx=(x+tx)/2,cy=(y+ty)/2+bend
  const d='M'+x+' '+y+'Q'+cx+' '+cy+' '+tx+' '+ty
  const color=e.type==='assignment'?'#a797d7':e.type==='signal'?'#dfa05f':byId[e.b].type==='milestone'?'#8ddde1':'#a8da7b'
  const prominent=e.a==='core'||e.b==='core'||(landmarks.has(e.a)&&landmarks.has(e.b))
  return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(prominent?1.25:.85)+'" opacity="'+(prominent?.75:e.type==='assignment'?.26:.44)+'" '+(e.type==='signal'?'stroke-dasharray="3 4"':'')+'/>'+(i%6===0?'<circle r="1.7" fill="'+color+'" class="particle"><animateMotion dur="'+(5+i%8)+'s" repeatCount="indefinite" path="'+d+'"/></circle>':'')
 }).join('')
 const labeled=nodes.filter((n,i)=>isAtlas?landmarks.has(n.id):nodes.length<=12||i%Math.ceil(nodes.length/8)===0)
 const nodeEls=nodes.map(n=>{
  const [x,y]=positions.get(n.id),strong=labeled.includes(n),center=n.id==='core',c=colors[n.type],r=center?9:strong?5.7:3.2
  return '<g class="graph-node" data-act="node" data-id="'+esc(n.id)+'" tabindex="0" role="button" aria-label="Inspect '+esc(n.name)+'"><title>'+esc(n.name)+' · '+esc(n.type)+'</title><circle cx="'+x+'" cy="'+y+'" r="13" fill="transparent"/>'+
  (strong?'<circle cx="'+x+'" cy="'+y+'" r="'+(center?50:23)+'" fill="url(#glow-'+n.type+')"/>':'')+
  (center?'<circle cx="'+x+'" cy="'+y+'" r="24" fill="none" stroke="'+c+'" opacity=".21" stroke-dasharray="2 4"/>':'')+
  (strong?'<circle cx="'+x+'" cy="'+y+'" r="'+(center?16:10)+'" fill="none" stroke="'+c+'" opacity=".55"/>':'')+
  '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" stroke="'+c+'" stroke-opacity=".25" stroke-width="'+(strong?6:3)+'"/></g>'
 }).join('')
 const labels=labeled.map(n=>{const [x,y]=positions.get(n.id),above=['gateway','platform','auth'].includes(n.id),text=n.id==='risk-capacity'?'QA capacity':n.name
  const yy=y+(above?-19:n.id==='core'?29:22),w=Math.min(137,text.length*6.9+14),cx=Math.max(w/2+3,Math.min(717-w/2,x)),c=n.id==='core'?colors.task:'var(--graph-text)'
  return '<g data-act="node" data-id="'+esc(n.id)+'" class="graph-name"><rect x="'+(cx-w/2)+'" y="'+(yy-10)+'" width="'+w+'" height="18" rx="3" fill="var(--graph-label)" opacity=".94"/><text x="'+cx+'" y="'+(yy+2)+'" text-anchor="middle" fill="'+c+'">'+esc(text.length>19?text.slice(0,17)+'…':text)+'</text></g>'
 }).join('')
 const defs=Object.entries(colors).map(([k,c])=>'<radialGradient id="glow-'+k+'"><stop stop-color="'+c+'" stop-opacity=".38"/><stop offset="1" stop-color="'+c+'" stop-opacity="0"/></radialGradient>').join('')
 return '<svg class="topology" viewBox="0 0 720 276" role="group" aria-label="Interactive dependency graph"><defs>'+defs+'</defs><g class="viewport">'+curves+nodeEls+labels+'</g></svg>'
}
export function graphPanel(env,full=false){
 const g=graphData(env)
 return '<section class="panel graph-panel '+(full?'large-graph':'')+'"><div class="panel-head"><div class="panel-title">'+icon('graph')+'<h2>Dependency topology</h2></div><div class="head-end"><span class="live-tag"><i></i>LIVE</span>'+smallButton(full?'centre':'graph',full?'Return to overview':'Expand graph','expand')+'</div></div><div class="graph-stage"><div class="graph-scope"><span class="scope-cross">⌖</span> '+esc(env.model.name)+' <span>/ main</span></div>'+graphSvg(env,full)+'<div class="graph-tools">'+smallButton('zoom-out','Zoom out','minus')+'<span class="zoom">100%</span>'+smallButton('zoom-in','Zoom in','plus')+'<i></i>'+smallButton('fit','Fit graph','focus')+'</div></div><div class="graph-foot"><div class="legend">'+Object.entries(colors).map(([k,c])=>'<span><i style="background:'+c+'"></i>'+k[0].toUpperCase()+k.slice(1)+'</span>').join('')+'</div><span class="mono graph-count">'+g.nodes.length+' nodes · '+g.edges.length+' links</span></div></section>'
}
export function radarSvg(risks){
 const cx=155,cy=70,r=61
 const angles=[-.27,-2.32,1.85]
 const dots=risks.map((risk,i)=>{
  const a=angles[i%3],x=cx+Math.cos(a)*r*risk.score*1.24,y=cy+Math.sin(a)*r*risk.score*1.24,c=['#efa17d','#e6c778','#98b8dc'][i%3]
  return '<g data-act="risk" data-id="'+esc(risk.id)+'" class="radar-point"><title>'+esc(risk.title)+'</title><circle cx="'+x+'" cy="'+y+'" r="13" fill="'+c+'" opacity=".08"/><circle cx="'+x+'" cy="'+y+'" r="6.5" fill="none" stroke="'+c+'" opacity=".45"/><circle cx="'+x+'" cy="'+y+'" r="2.8" fill="'+c+'"/></g>'
 }).join('')
 return '<svg viewBox="0 0 310 140" class="radar-chart" role="img" aria-label="Risk radar. Radius represents relative impact under current model assumptions."><defs><radialGradient id="radarfill"><stop stop-color="#a9e36a" stop-opacity=".10"/><stop offset="1" stop-color="#a9e36a" stop-opacity=".025"/></radialGradient><linearGradient id="sweep" x1="0" x2="1" y1="0" y2=".7"><stop stop-color="#9cdb68" stop-opacity="0"/><stop offset="1" stop-color="#9cdb68" stop-opacity=".45"/></linearGradient></defs><g stroke="var(--radar-grid)" fill="none"><circle cx="155" cy="70" r="61" fill="url(#radarfill)"/><circle cx="155" cy="70" r="45"/><circle cx="155" cy="70" r="30"/><circle cx="155" cy="70" r="15"/><path d="M78 70h154M155 3v134M106 21l98 98m-98 0 98-98" stroke-dasharray="2 3"/></g><g class="sweep"><path d="M155 70 155 9A61 61 0 0 1 208 40Z" fill="url(#sweep)"/><path d="m155 70 53-30" stroke="#a9dc67" stroke-opacity=".75"/></g><g fill="var(--muted)" font-size="7" font-family="monospace"><text x="61" y="73">270°</text><text x="232" y="73">90°</text></g><circle cx="155" cy="70" r="2" fill="#c3e6a2"/>'+dots+'</svg>'
}
export function radarPanel(env){return '<section class="panel risk-panel"><div class="panel-head"><div class="panel-title">'+icon('radar')+'<h2>Risk radar</h2></div><span class="neutral-badge">'+env.risks.length+' signals</span></div><div class="radar-area">'+radarSvg(env.risks)+'</div><div class="risk-list">'+(env.risks.map(r=>'<button data-act="risk" data-id="'+esc(r.id)+'"><span class="risk-dot '+r.level.toLowerCase()+'"></span><span>'+esc(r.title)+'</span><small class="severity '+r.level.toLowerCase()+'">'+esc(r.level)+'</small></button>').join('')||'<p class="muted">No thresholds crossed.</p>')+'</div></section>'}
function microChart(values,c,style){
 const v=values.length?values:[0],hi=Math.max(1,...v),n=v.length,w=75
 const points=v.map((d,i)=>[2+i*71/Math.max(1,n-1),29-d*23/hi])
 if(style==='bars')return '<svg viewBox="0 0 78 32" class="mini-chart" aria-hidden="true">'+v.map((d,i)=>'<rect x="'+(2+i*(w/n))+'" y="'+(30-d*25/hi)+'" width="'+Math.max(1,w/n-3)+'" height="'+(d*25/hi)+'" rx="1" fill="'+c+'" opacity="'+(.35+(i+1)/n*.6)+'"/>').join('')+'</svg>'
 const line=points.map(p=>p.join(',')).join(' ')
 return '<svg viewBox="0 0 77 33" class="mini-chart" aria-hidden="true"><polygon points="2,32 '+line+' 73,32" fill="'+c+'" opacity=".065"/><polyline points="'+line+'" stroke="'+c+'" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
}
export function metrics(env){
 const g=graphData(env),m=env.model
 const baseline=env.runs.find(r=>r.revision===env.revision && r.settings.mode==='baseline') || env.runs.find(r=>r.revision===env.revision)
 const finishes=baseline?Object.values(baseline.result.schedule).map(s=>s[1]):[]
 const completion=finishes.length?Array.from({length:14},(_,i)=>finishes.filter(day=>day<=Math.max(...finishes)*(i+1)/14).length):m.tasks.map(t=>t.days)
 const incoming=m.tasks.map(t=>t.depends.length)
 const forecast=baseline?.result.quantiles||[]
 const spread=(forecast.at(-1)||0)-(forecast[0]||0)||1
 const histogram=Array(12).fill(0)
 for(const d of forecast)histogram[Math.min(11,Math.floor((d-forecast[0])/spread*12))]++
 const exposure=m.tasks.map(t=>t.days*t.uncertainty)
 const values=[
 ['Model entities',g.nodes.length,'box','lime',colors.task,'studio',completion,'line','Tasks, teams & signals'],
 ['Dependencies',g.edges.filter(e=>e.type==='dependency').length,'graph','cyan',colors.milestone,'graph',incoming,'line','Task prerequisites'],
 ['Scenario runs',env.runs.length,'branch','violet',colors.resource,'multiverse',histogram,'bars','Simulated futures'],
 ['Risk signals',env.risks.length,'radar','amber',colors.risk,'stress',exposure,'line','Active model flags']
 ]
 return '<div class="metrics">'+values.map(([l,v,i,cls,c,act,data,style,sub])=>'<button class="metric" data-act="'+act+'"><span class="metric-name"><span class="metric-icon '+cls+'">'+icon(i,16)+'</span>'+l+'</span><span class="metric-value">'+String(v).padStart(2,'0')+'</span>'+microChart(data,c,style)+'<span class="metric-sub">'+sub+'</span></button>').join('')+'</div>'
}
export function distChart(quantiles){
 const max=quantiles.at(-1),min=quantiles[0],span=max-min || 1
 const line=quantiles.map((v,i)=>[30+335*(v-min)/span,99-i*78/(quantiles.length-1)].join(',')).join(' ')
 return '<svg viewBox="0 0 400 127" class="dist-chart" role="img" aria-label="Cumulative forecast by duration"><g stroke="var(--border)" stroke-dasharray="3 4"><path d="M24 25h345M24 61h345M24 99h345"/></g><polygon points="30,100 '+line+' 365,100" fill="#a6dc67" opacity=".1"/><polyline points="'+line+'" fill="none" stroke="#a6dc67" stroke-width="2"/><g fill="var(--muted)" font-family="monospace" font-size="9"><text x="24" y="117">'+fmt(min)+'d</text><text x="345" y="117">'+fmt(max)+'d</text><text x="371" y="25">100%</text><text x="371" y="99">5%</text></g></svg>'
}
