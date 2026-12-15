const slider=document.getElementById('demo-slots'),output=document.getElementById('demo-value'),label=document.getElementById('demo-label')
const forecasts=await fetch('/demo-forecasts.json').then(r=>r.json())
function draw(){const f=forecasts[Number(slider.value)];output.textContent=f.p90.toFixed(1)+' days';label.textContent=f.slots+' QA slot'+(f.slots===1?'':'s')+' · seed 42 · 128 trials'}
slider.addEventListener('input',draw);draw()
const surface=document.getElementById('surface')
function drawProfiles(){
 const min=Math.floor(Math.min(...forecasts.flatMap(f=>f.quantiles)))-1,max=Math.ceil(Math.max(...forecasts.flatMap(f=>f.quantiles)))+1
 const x=(d)=>34+306*(d-min)/(max-min)
 const rows=forecasts.map((f,i)=>{const base=104+i*42,shift=44-i*12,selected=i===Number(slider.value)
  const points=f.quantiles.map((d,k)=>[x(d)+shift,base-57*(k+1)/20].join(',')).join(' ')
  return '<polygon points="'+(x(min)+shift)+','+base+' '+points+' '+(x(max)+shift)+','+(base-57)+' '+(x(max)+shift)+','+base+'" fill="'+(selected?'#4c693a':'#27372a')+'" stroke="'+(selected?'#cbfc94':'#83a971')+'" stroke-width="1.3"/><text x="8" y="'+base+'" fill="#a3b995" font-size="10">'+f.slots+' QA</text>'})
 surface.innerHTML='<svg viewBox="0 0 410 266" role="img" aria-label="Layered cumulative completion forecasts at four QA capacities"><g stroke="#334235" stroke-width=".7">'+Array.from({length:12},(_,i)=>'<path d="M'+(35+i*27)+' 233l44-129"/>').join('')+'</g>'+rows.join('')+'<g fill="#a3b995" font-family="monospace" font-size="10"><text x="38" y="252">'+min+'d</text><text x="327" y="252">'+max+'d</text></g></svg>'
}
slider.addEventListener('input',drawProfiles);drawProfiles()
