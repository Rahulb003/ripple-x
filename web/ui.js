export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paths = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',
  box:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
  db:'<ellipse cx="12" cy="5.5" rx="8" ry="3.5"/><path d="M4 5v13c0 4.7 16 4.7 16 0V5M4 12c0 4.7 16 4.7 16 0"/>',
  graph:'<circle cx="5" cy="12" r="2.7"/><circle cx="17" cy="5" r="2.7"/><circle cx="18" cy="19" r="2.7"/><path d="m7.5 10.5 7-4m-7 7 8 4.5"/>',
  branch:'<circle cx="6" cy="5" r="2.4"/><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M6 7.5v9C6 10 18 15 18 8.5"/>',
  radar:'<circle cx="12" cy="12" r="9"/><path d="M18.8 5.2 12 12M13 6.2a6 6 0 1 0 4.8 4.5"/><circle cx="12" cy="12" r="1"/>',
  file:'<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6"/>',
  book:'<path d="M3 4c4-1 6.5 0 9 2 2.5-2 5-3 9-2v15c-3.8-1-6.8 0-9 2-2.2-2-5.2-3-9-2zM12 6v15"/>',
  settings:'<path d="m9 4 1-2h4l1 2 2 1 2 .3 2 3-1.2 2v3L21 15l-2 3.5-2-.2-2 1.2-1 2h-4l-1-2-2-1.2-2 .2L3 15l1-1.7v-3L3 8l2-3 2 .1z"/><circle cx="12" cy="12" r="3"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',bell:'<path d="M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20h4"/>',
  down:'<path d="m7 10 5 5 5-5"/>', right:'<path d="m9 6 6 6-6 6"/>', arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external:'<path d="M6 18 18 6M6 6h12v12"/>', play:'<path d="m7 4 13 8-13 8z"/>',pulse:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  layers:'<path d="m12 3 10 5-10 5L2 8zM3 12l9 5 9-5m-18 4 9 5 9-5"/>',
  link:'<path d="m10 14 4-4m-2-2 2-2a4 4 0 0 1 6 6l-3 3a4 4 0 0 1-5 0m0 1-2 2a4 4 0 0 1-6-6l3-3a4 4 0 0 1 5 0"/>',
  alert:'<path d="m12 3 10 17H2zM12 9v4m0 3v.3"/>',
  expand:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6M3 15v6h6"/>',focus:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><circle cx="12" cy="12" r="3"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  menus:'<path d="M3 6h18M3 12h18M3 18h18"/>',x:'<path d="m6 6 12 12m0-12L6 18"/>',check:'<path d="m4 12 5 5L20 6"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',download:'<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  edit:'<path d="m4 16 13-13 4 4L8 20l-5 1zM14 6l4 4"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sliders:'<path d="M4 6h5m4 0h7M4 18h9m4 0h3M9 3v6m6 6v6"/>',terminal:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3m6 0h6"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M20 4l-2 2M6 18l-2 2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.3"/>',flag:'<path d="M4 22V3c5-4 10 4 16 0v11c-6 4-11-4-16 0"/>',
  stack:'<path d="M4 7h14m-2-4 4 4-4 4m4 6H6m2-4-4 4 4 4"/>',back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  flask:'<path d="M9 3h6m-5 0v6l-6 10c-.5 1 0 2 1 2h14c1 0 1.5-1 1-2L14 9V3M7 15h10"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  command:'<path d="M8 8H5a3 3 0 1 1 3-3v14a3 3 0 1 1-3-3h14a3 3 0 1 1-3 3V5a3 3 0 1 1 3 3z"/>',
  pause:'<path d="M8 4v16m8-16v16"/>',bolt:'<path d="m14 2-11 13h8l-1 7L21 9h-8z"/>',
  history:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6m3-3v5l3 2"/>',
  compare:'<path d="M3 4h7v16H3zm11 0h7v16h-7z"/>',drop:'<path d="M4 8h5l3 3 3-3h5v10H4zM12 2v6m-3-3 3 3 3-3"/>'
}
export function icon(name,size=18){return '<svg class="icon" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.box)+'</svg>'}
export const linkButton=(action,label,glyph='arrow')=>'<button class="text-btn" data-act="'+action+'">'+esc(label)+icon(glyph,14)+'</button>'
export function smallButton(action,title,glyph){return '<button class="icon-btn" data-act="'+action+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+icon(glyph,16)+'</button>'}
export const button=(action,label,glyph='play',kind='primary')=>'<button class="btn '+kind+'" data-act="'+action+'">'+icon(glyph,16)+esc(label)+'</button>'
export const status=(txt,cls='green')=>'<span class="tag '+cls+'"><i></i>'+esc(txt)+'</span>'
export const navs=[
 ['Workspace',[['centre','Command Centre','grid'],['today','Today','flag'],['whatif','What-if Studio','pulse'],['delivery','Delivery Tracker','flag'],['studio','Reality Studio','box'],['data','Data Hub','db']]],
 ['Intelligence',[['graph','Knowledge Graph','graph'],['multiverse','Multiverse Studio','branch'],['stress','Stress Lab','radar'],['passports','Decision Passports','file']]],
 ['Research',[['labs','Research laboratory','flask'],['evidence','Evidence library','layers'],['models','Model Intelligence','pulse'],['accuracy','Forecast accuracy','pulse'],['timeline','Timeline Explorer','history']]],
 ['Management',[['team','Collaboration','user'],['admin','Developer portal','terminal']]]
]
export const pageNames=Object.fromEntries(navs.flatMap(g=>g[1].map(n=>[n[0],n[1]])))
export const fmt=(v)=>Number(v.toFixed(1)).toLocaleString('en-US',{maximumFractionDigits:1})
export function download(content,name,type='application/json'){
 const url=URL.createObjectURL(new Blob([typeof content==='string'?content:JSON.stringify(content,null,2)],{type}))
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}

export function recoveryDescription(model,settings){
 const task=model.tasks.find(t=>t.id===settings.target)
 const team=model.resources.find(r=>r.id===settings.staffing.team)
 return 'Delay '+task.name+' by '+settings.change+' days and add '+settings.staffing.slots+' concurrent slots to '+team.name+'.'
}
