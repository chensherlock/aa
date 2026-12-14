const $=s=>document.querySelector(s)
const icons={external:'M14 4H20V10M20 4L10 14M10 5H4V20H19V14',calendar:'M4 5H20V21H4ZM4 10H20M8 3V7M16 3V7',info:'M12 21A9 9 0 1 1 12 3A9 9 0 0 1 12 21M12 11V16M12 7V7.5',reset:'M4 4V10H10M4 10A8 8 0 1 1 5 17',search:'M17 10A7 7 0 1 1 3 10A7 7 0 0 1 17 10M15 15L21 21',expand:'M4 10V4H10M14 4H20V10M20 14V20H14M10 20H4V14'}
function icon(k){return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[k]}"/></svg>`}
document.querySelectorAll('i').forEach(i=>i.innerHTML=icon(i.dataset.i))
const colors={OpenAI:'#111111',Anthropic:'#ed7037',Google:'#2563eb'},brands=Object.keys(colors)
let spatial=false
const valid=m=>m.score!=null&&m.cost>0&&(!spatial||m.seconds>0)
const minutes=m=>(m.seconds/60).toFixed(1)+' 分' 
const money=m=>m.cost==null?'—':'$'+m.cost.toFixed(m.cost<.1?3:2)
const label=m=>m.name.replace(/ \((max|xhigh|high|medium|low|persistent|non-reasoning)\)$/,'')
let active=new Set(brands),log=true,selected=null,points=[],matches=[]
const effort=$('#effort'),search=$('input[type=search]'),plot=$('#plot'),chart=$('#chart'),tip=$('#tip'),rows=$('#rows'),sort=$('#sort')
let renderer,frame3,hoverSet=null,activeFront=null,halos=false,limitsOpen=false
let panX=0,panY=0,drift=0,priceLimit=Infinity,scoreLimit=0,timeLimit=Infinity
const gpu=$('#gpu'),grid3=$('#grid3')
function initGraphics(){
 if(renderer!==undefined)return
 try{renderer=window.createAtlasRenderer(gpu)}
 catch(error){renderer=null;console.warn('WebGL unavailable, using SVG',error)}
 document.body.classList.toggle('gpu',!!renderer)
}
function passes(m){
 return !spatial||!limitsOpen||(m.cost<=priceLimit&&m.score>=scoreLimit&&m.seconds<=timeLimit)
}
function limitsChanged(){
 const cap=$('#cap'),floor=$('#floor'),time=$('#time')
 const timed=models.filter(m=>m.cost>0&&m.seconds>0&&m.score!=null)
 const maxPrice=Math.max(30,...timed.map(m=>Math.ceil(m.cost)))
 const oldMax=time.max
 const unlimited=time.value===oldMax
 time.max=Math.max(60,...timed.map(m=>Math.ceil(m.seconds/60)))
 if(unlimited)time.value=time.max
 // Give each price decade room while keeping thresholds like $0.10, $1 and $3 reachable.
 const price=.001*(maxPrice/.001)**(cap.valueAsNumber/1000)
 const step=price<.1 ? .001 : price<1 ? .01 : price<10 ? .05 : .25
 priceLimit=cap.value===cap.max?Infinity:Number((Math.round(price/step)*step).toFixed(3))
 scoreLimit=floor.valueAsNumber
 timeLimit=time.value===time.max?Infinity:time.valueAsNumber*60
 $('#capOut').value=isFinite(priceLimit)?'$'+priceLimit:'不限'
 $('#floorOut').value=scoreLimit||'不限'
 $('#timeOut').value=isFinite(timeLimit)?time.value+' 分':'不限'
 for(const id of ['cap','floor','time'])$('#'+id).setAttribute('aria-valuetext',$('#'+id+'Out').value)
}
function clearLimits(){
 $('#cap').value=1000;$('#floor').value=0;$('#time').value=$('#time').max
 limitsChanged()
}
function showLimits(value){
 limitsOpen=value
 $('#limits').setAttribute('aria-expanded',value)
 $('#slices').hidden=!spatial||!value
}
$('#limits').onclick=()=>{showLimits(!limitsOpen);render()}
$('#clearCuts').onclick=()=>{clearLimits();render()}
for(const input of document.querySelectorAll('#slices input'))input.oninput=()=>{limitsChanged();render()}
for(const btn of document.querySelectorAll('[data-face]'))btn.onclick=()=>chooseView(btn.dataset.face)
limitsChanged()
function paint3(){
 if(!spatial||!renderer||!frame3)return
 for(const m of frame3.points){
  m.alpha=hoverSet?(hoverSet.has(m)?1:.105):passes(m)?1:.12
 }
 for(const face of frame3.faces){
  const level=(100-fade.valueAsNumber)/100
  face.alpha=activeFront===null?level:face.reverse===activeFront?Math.min(1,level*1.7):level*.14
 }
 renderer.paint(frame3)
}
function addLayers(project,X,min,max,timeMax){
 const planes=frame3.planes
 function cut(value,color,coordinates){
  if(value<0||value>1||!Number.isFinite(value))return
  const vertices=[[0,0],[1,0],[1,1],[0,1]].map(([a,b])=>project(...coordinates(a,b)))
  planes.push({vertices,color})
 }
 if(limitsOpen){
  cut(X(priceLimit),'#3283de',(a,b)=>[X(priceLimit),a,b])
  if(scoreLimit>0)cut((scoreLimit-min)/(max-min),'#efa22d',(a,b)=>[a,(scoreLimit-min)/(max-min),b])
  cut(timeLimit/60/timeMax,'#8950df',(a,b)=>[a,b,timeLimit/60/timeMax])
 }
 const shadows=['front','side','top'].includes(view)?'':points.filter(passes).map(m=>{
  const p=m.guides[0][0]
  return `<ellipse cx="${p.x}" cy="${p.y}" rx="${m.radius*p.factor}" ry="${Math.max(1.1,Math.sin(pitch)*m.radius*p.factor)}" fill="#233564" opacity=".105"/>`
 }).join('')
 const cuts=planes.map(({vertices,color})=>`<polygon points="${vertices.map(p=>p.x+','+p.y).join(' ')}" stroke="${color}" stroke-opacity=".8" stroke-dasharray="5 3" fill="${color}" fill-opacity="${renderer?0:.12}"/>`).join('')
 return shadows+cuts
}
function stopDrift(){
 cancelAnimationFrame(drift)
 drift=0
}
function startDrift(dx,dy){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 let prev=performance.now()
 function step(now){
  const dt=Math.min(40,now-prev)
  prev=now
  const decay=Math.exp(-dt/125)
  dx*=decay;dy*=decay
  if(Math.hypot(dx,dy)<.00008||!spatial){drift=0;if(spatial&&(selected||pinned.size))draw();return}
  yaw+=dx*dt
  pitch=Math.min(1.48,Math.max(.03,pitch+dy*dt))
  draw()
  drift=requestAnimationFrame(step)
 }
 drift=requestAnimationFrame(step)
}

const effortOrder=['off','minimal','low','medium','high','xhigh','max','persistent']
const trails=$('#trails')
function tracksEnabled(){return spatial&&trails.checked}
function effortTracks(){
 const groups=new Map()
 for(const m of points){
  if(!passes(m)||!effortOrder.includes(m.effort))continue
  const key=keyOf(m)
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(m)
 }
 let svg='<g class="tracks" pointer-events="none">'
 for(const group of groups.values()){
  if(group.length<2)continue
  group.sort((a,b)=>effortOrder.indexOf(a.effort)-effortOrder.indexOf(b.effort))
  const color=colors[group[0].provider]
  svg+=`<g class="track" data-start="${points.indexOf(group[0])}" stroke="${color}" fill="${color}" stroke-linejoin="round">`
  for(let i=1;i<group.length;i++){
   const a=group[i-1],b=group[i]
   const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)
   const ra=a.radius*a.factor+1,rb=b.radius*b.factor+1
   // Bow short segments so the arrow remains visible between overlapping spheres.
   const bend=Math.max(0,ra+rb+14-len)*.95
   const start=Math.min(ra,len*.32),end=len-Math.min(rb,len*.32)
   const mid=(start+end)/2
   const angle=Math.atan2(dy,dx)*180/Math.PI
   const alpha=.64+.36*i/(group.length-1)
   svg+=`<g data-from="${a.effort}" data-to="${b.effort}" opacity="${alpha}" transform="translate(${a.x} ${a.y}) rotate(${angle})">
    <path d="M${start} 0 Q${mid} ${-2*bend} ${end} 0" fill="none"/>
    <path d="M-4 -3.8 L5 0 L-4 3.8 L-2 0 Z" transform="translate(${mid} ${-bend})" stroke-width=".55"/>
   </g>`
  }
  svg+='</g>'
 }
 return svg+'</g>'
}
function focusTrack(m){
 const layer=chart.querySelector('.tracks')
 if(!layer)return
 layer.classList.add('dim')
 for(const track of layer.children){
  const item=points[track.dataset.start]
  if(m&&item.model===m.model&&item.provider===m.provider){
   track.classList.add('emphasis')
   layer.append(track)
   break
  }
 }
}

function effortOptions(){
 const prior=effort.value
 effort.length=1
 const levels=new Set(['minimal','low','medium','high','xhigh','max','persistent','off','—',...models.map(m=>m.effort)])
 for(const v of levels)effort.add(new Option(v==='—'?'未標示':v,v))
 effort.value=levels.has(prior)?prior:''
}
effortOptions()
brands.forEach(k=>{
 const btn=document.createElement('button')
 btn.style.setProperty('--c',colors[k]);btn.textContent=k
 btn.onclick=()=>{if(active.has(k))active.delete(k);else active.add(k);filter()}
 $('#providers').append(btn)
})
function filter(){
 selected=null
 matches=models.filter(m=>active.has(m.provider)&&(!effort.value||effort.value===m.effort)&&m.name.toLowerCase().includes(search.value.trim().toLowerCase()))
 updateMissing()
 Array.from($('#providers').children).forEach(btn=>{
 const on=active.has(btn.textContent)
 btn.setAttribute('aria-pressed',on)
 btn.innerHTML=btn.textContent+(on?iconCheck():'')
 })
 render()
}
function updateMissing(){
 const missing=matches.filter(m=>!valid(m))
 $('#missing').textContent=(spatial?'缺少分數、成本或耗時，未繪入圖表（':'缺少分數或成本，未繪入圖表（')+missing.length+' 個設定）'
 $('#more').innerHTML=missing.map(m=>`<div>${m.name}　${m.score?.toFixed(1)??'—'} / ${money(m)}${spatial?' / '+(m.seconds?minutes(m):'—'):''}</div>`).join('')
}
function iconCheck(){return '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 7L5 10L12 3" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>'}
const pinned=new Map()
const keyOf=m=>m.provider+'/'+m.model
const onlyPinned=$('#onlyPinned')
const pinColors=['#6545d8','#b54179','#087f83','#ac6200','#365dbb','#7b7433']
function togglePin(m){
 const key=keyOf(m)
 if(pinned.has(key))pinned.delete(key)
 else{
  const used=new Set([...pinned.values()].map(p=>p.color))
  let i=0
  let color=pinColors.find(c=>!used.has(c))
  while(!color){
   const candidate='hsl('+(i++*137.508%360)+' 66% 37%)'
   if(!used.has(candidate))color=candidate
  }
  pinned.set(key,{name:m.model,color})
 }
 redrawPins()
}
function redrawPins(){
 if(!pinned.size)onlyPinned.checked=false
 const scroll=rows.scrollTop
 render()
 rows.scrollTop=scroll
}
onlyPinned.onchange=redrawPins
$('#clearPinned').onclick=()=>{pinned.clear();redrawPins()}
function updatePins(eligible){
 const bar=$('#comparison')
 bar.hidden=!!selected||!pinned.size
 if(bar.hidden)return
 const visible=new Set(eligible.map(keyOf))
 const items=$('#pinList')
 const offset=items.scrollLeft
 items.replaceChildren()
 for(const [key,pin] of pinned){
  const button=document.createElement('button')
  button.style.setProperty('--pin',pin.color)
  button.classList.toggle('excluded',!visible.has(key))
  button.title=pin.name+(visible.has(key)?'':'（目前條件下無資料）')+' · 移除'
  button.textContent=pin.name+' ×'
  button.onclick=()=>{pinned.delete(key);redrawPins()}
  items.append(button)
 }
 items.scrollLeft=offset
 $('#pinCount').textContent='比較 '+pinned.size
}
function showComparison(preview=null){
 if(selected||!pinned.size)return false
 const groups=new Map()
 for(const m of points){
  const key=keyOf(m)
  if(!passes(m)||(!pinned.has(key)&&(!preview||keyOf(preview)!==key)))continue
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(m)
 }
 if(!groups.size)return false
 const members=new Set([...groups.values()].flat())
 const colorFor=m=>pinned.get(keyOf(m))?.color||colors[m.provider]
 if(spatial){hoverSet=members;paint3()}
 for(const el of chart.querySelectorAll('[data-id],[data-label]')){
  const own=members.has(points[el.dataset.id??el.dataset.label])
  if(own&&el.hasAttribute('data-id'))continue
  el.setAttribute('data-muted','')
  el.setAttribute('opacity',own?'0':'.11')
 }
 for(const track of chart.querySelectorAll('.track')){
  const m=points[track.dataset.start]
  track.style.opacity=members.has(m)?'1':'.07'
  if(members.has(m))track.style.color=colorFor(m)
 }
 const layer=document.createElementNS(chart.namespaceURI,'g')
 layer.setAttribute('class','hover comparison')
 layer.setAttribute('fill','none')
 layer.setAttribute('pointer-events','none')
 chart.append(layer)
 for(const group of groups.values()){
  group.sort((a,b)=>effortOrder.indexOf(a.effort)-effortOrder.indexOf(b.effort))
  const color=colorFor(group[0])
  const line=tracksEnabled()?'':`<polyline stroke-width="2.4" stroke-linejoin="round" points="${group.map(n=>n.x+','+n.y).join(' ')}"/>`
  const rings=group.map(n=>`<circle cx="${n.x}" cy="${n.y}" r="${(spatial?n.radius*n.factor:6)+(preview===n?5:2.5)}" stroke-width="${preview===n?3:2}"/>`).join('')
  layer.insertAdjacentHTML('beforeend',`<g class="comparison-series" stroke="${color}">${line}${rings}</g>`)
 }
 if(preview&&spatial)addGuides(preview)
 if(!motion&&!drift&&!drag){
  // Keep large comparisons legible and reveal all levels for the hovered model.
  const labeled=members.size>20?[...groups.values()].flatMap(g=>g.includes(preview)?g:[highestScore(g)]):[...members]
  effortLabels(labeled,preview,colorFor)
 }
 return true
}

const rowForPoint=new Map()
function render(){
 rowForPoint.clear()
 points=(selected?models.filter(m=>m.provider===selected.provider&&m.model===selected.model):matches).filter(valid)
 if(!selected&&onlyPinned.checked)points=points.filter(m=>pinned.has(keyOf(m)))
 const eligible=points.filter(passes)
 updatePins(eligible)
 const best=new Map()
 for(const m of eligible){
  const key=keyOf(m)
  const prev=best.get(key)
  if(!prev||m.score>prev.score||(m.score===prev.score&&m.cost<prev.cost))best.set(key,m)
 }
 const ranked=selected?[...eligible]:[...best.values()]
 const order=selected&&!(spatial&&['fast','slow'].includes(sort.value))?'score':sort.value
 const compare={score:(a,b)=>b.score-a.score||a.cost-b.cost,cheap:(a,b)=>a.cost-b.cost,expensive:(a,b)=>b.cost-a.cost,fast:(a,b)=>a.seconds-b.seconds,slow:(a,b)=>b.seconds-a.seconds}
 ranked.sort(compare[order])
 $('#byTime').hidden=!spatial
 $('#byTime').textContent=order==='fast'?'耗時 ↑':order==='slow'?'耗時 ↓':'耗時 (分)'
 $('.cols span').textContent=selected?'模型 / Effort':'模型 / 最高分 Effort'
 $('#heading').textContent=selected?selected.model:'模型排名'
 sort.hidden=!!selected;$('#back').hidden=!selected
 const untimed=(selected?models.filter(m=>m.model===selected.model&&m.provider===selected.provider):matches).filter(m=>m.score!=null&&m.cost>0&&!m.seconds).length
 $('#count').textContent=(spatial&&limitsOpen?eligible.length+' / ':'')+points.length+' 個設定'+(spatial&&untimed?' · '+untimed+' 缺耗時':'')
 $('#hint').textContent=selected?'已顯示此模型所有可比較的 Effort，按 Esc 返回':'勾選排名或 Shift＋點選資料點比較模型'
 $('#expand').hidden=!!selected
 $('#return').hidden=!selected
 rows.classList.toggle('with-pins',!selected)
 rows.innerHTML=ranked.map(m=>{
  const pin=pinned.get(keyOf(m))
  const checkbox=selected?'':`<input type="checkbox" class="pin" aria-label="比較 ${m.model}" title="加入或移除比較" ${pin?'checked':''}>`
  return `<div class="rank-item ${pin&&!selected?'pinned':''}" style="--pin:${pin?.color||'var(--accent)'}">${checkbox}<button class="row ${m===selected?'active':''}" title="${m.name}"><span class="name" style="--c:${colors[m.provider]}"><img src="${logos[m.provider]}" alt="${m.provider}"><span>${m.model}<sub>${m.effort}</sub></span></span><span>${m.score.toFixed(1)}</span><span class="price">${money(m)}</span>${spatial?`<span class="duration">${(m.seconds/60).toFixed(1)}</span>`:''}</button></div>`}).join('')||'<center style="margin-top:45px">沒有符合條件的資料</center>'
 rows.scrollTop=0
 Array.from(rows.children).forEach((r,i)=>{if(ranked[i]){
 const item=ranked[i]
 const pin=r.querySelector('.pin')
 if(pin)pin.onchange=()=>togglePin(item)
 const row=r.querySelector('.row')
 for(const m of points){
  if(selected?m===item:m.provider===item.provider&&m.model===item.model)rowForPoint.set(m,row)
 }
 row.onclick=e=>e.shiftKey&&!selected?togglePin(item):pick(item)
 row.onmouseenter=()=>highlight(item)
 row.onmouseleave=clearHighlight
 }})
 draw()
}
function pick(m){selected=m;$('.layout').classList.remove('big');render()}
function revealRanking(m){
 const row=rowForPoint.get(m)
 if(!row)return
 row.classList.add('chart-focus')
 const box=row.getBoundingClientRect(),view=rows.getBoundingClientRect()
 if(box.top<view.top)rows.scrollTop-=Math.ceil(view.top-box.top)
 else if(box.bottom>view.bottom)rows.scrollTop+=Math.ceil(box.bottom-view.bottom)
}
function clearHighlight(restore=true){
 chart.querySelector('.tracks.dim')?.classList.remove('dim')
 chart.querySelector('.track.emphasis')?.classList.remove('emphasis')
 if(hoverSet){hoverSet=null;activeFront=null;paint3()}
 chart.querySelector('.mesh.focused')?.classList.remove('focused')
 rows.querySelectorAll('.chart-focus').forEach(row=>row.classList.remove('chart-focus'))
 rows.classList.remove('front-focus','reverse-focus')
 tip.hidden=true
 chart.querySelector('.hover')?.remove()
 $('#frontier-key')?.remove()
 chart.querySelectorAll('[data-muted]').forEach(el=>{
  el.removeAttribute('opacity')
  el.removeAttribute('data-muted')
 })
 for(const track of chart.querySelectorAll('.track[style]'))track.removeAttribute('style')
 if(restore!==false)restoreLabels()
}
function highestScore(group){
 return group.reduce((a,b)=>a.score>=b.score?a:b)
}
function restoreLabels(){
 if(!selected)return showComparison()
 if(!points.length||motion||drift||drag)return
 chart.insertAdjacentHTML('beforeend','<g class="hover" pointer-events="none"></g>')
 effortLabels(points,selected,colors[selected.provider])
}
function effortLabels(group,active,color,full=false,numbered=false){
 const layer=chart.querySelector('.hover')
 const named=new Map()
 if(!full&&!numbered){
  for(const n of group){
   const key=keyOf(n),prev=named.get(key)
   if(!prev||n===active||(prev!==active&&n.score>prev.score))named.set(key,n)
  }
 }
 const labels=group.map((n,index)=>{
  const t=document.createElementNS(chart.namespaceURI,'text')
  const level=n.effort==='—'?'未標示':n.effort
  const showName=named.get(keyOf(n))===n
  const detail=showName&&n.effort==='—'?n.model:(showName?n.model+' · ':'')+level
  t.textContent=numbered?String(index+1):full?n.model+' · '+level:detail+(spatial?' · '+minutes(n):'')
  t.setAttribute('font-size',full&&plot.clientWidth<640?'11':'12')
  t.setAttribute('font-weight',n===active?'700':'600')
  t.setAttribute('stroke','none')
  t.setAttribute('fill',typeof color==='function'?color(n):color)
  layer.append(t)
  return {n,t,showName}
 })
 const boxes=group.map(n=>[n.x-12,n.y-12,n.x+12,n.y+12])
 for(const cue of chart.querySelectorAll('.direction-cue')){
  const r=cue.getBBox()
  boxes.push([r.x-6,r.y-5,r.x+r.width+6,r.y+r.height+5])
 }
 if(spatial){
  const cube=$('#gizmo').getBoundingClientRect(),bounds=plot.getBoundingClientRect()
  const goal=frame3.ideal
  boxes.push([goal.x-14,goal.y-14,goal.x+14,goal.y+14])
  boxes.push([cube.left-bounds.left-4,0,plot.clientWidth,cube.bottom-bounds.top+4])
 }
 for(const tag of layer.querySelectorAll('.guide-value rect')){
  const r=tag.getBBox()
  boxes.push([r.x,r.y,r.x+r.width,r.y+r.height])
 }
 const overlaps=(a,b)=>a[0]<b[2]+3&&a[2]+3>b[0]&&a[1]<b[3]+3&&a[3]+3>b[1]
 const right=plot.clientWidth-5,bottom=plot.clientHeight-33
 const old=[...chart.querySelectorAll('[data-label]')].map(el=>[el,el.querySelector('text').getBBox()])
 const links=[]
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
 const intersects=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
 // Place wide labels first, then look for the shortest unobstructed leader.
 for(const entry of labels)entry.width=Math.ceil(entry.t.getComputedTextLength())+14
 for(const {n,t,width} of labels.sort((a,b)=>Number(b.showName)-Number(a.showName)||b.width-a.width)){
  let best,score=Infinity
  for(let y=14;y<=bottom-11;y+=6){
   if(Math.abs(y-n.y)>score+12)continue
   const start=clamp(n.x-width/2,33,right-width)
   for(let dx=0;dx<right;dx+=8){
    if(dx>score+width/2+10)break
    for(const x of dx?[start-dx,start+dx]:[start]){
     if(x<33||x+width>right)continue
     const box=[x,y-10,x+width,y+10]
     if(boxes.some(b=>overlaps(box,b)))continue
     const end={x:clamp(n.x,x+4,x+width-4),y:clamp(n.y,y-9,y+9)}
     let cost=Math.hypot(end.x-n.x,end.y-n.y)+0.24*Math.abs(x+width/2-n.x)
     if(cost>=score)continue
     if(links.some(([a,b])=>intersects(n,end,a,b)))cost+=90
     if(group.some((p,i)=>i&&intersects(n,end,group[i-1],p)))cost+=40
     if(cost<score){score=cost;best={x,y,box,end}}
    }
   }
  }
  if(!best&&full)return false
  if(!best){t.remove();continue}
  const {x,y,box,end}=best
  boxes.push(box)
  links.push([n,end])
  for(const [el,b] of old)if(overlaps(box,[b.x,b.y,b.x+b.width,b.y+b.height]))el.setAttribute('opacity','0')
  const tint=typeof color==='function'?color(n):color
  layer.insertAdjacentHTML('afterbegin',`<path stroke="${tint}" d="M${n.x} ${n.y}L${end.x} ${end.y}" stroke-width="1.3" opacity=".75"/>`)
  t.insertAdjacentHTML('beforebegin',`<rect stroke="${tint}" x="${x}" y="${y-10}" width="${width}" height="20" rx="5" fill="white" stroke-width="1" stroke-opacity="${n===active?1:.35}"/>`)
  t.setAttribute('x',x+7)
  t.setAttribute('y',y+4)
 }
 return true
}
function highlightFrontier(line,group){
 clearHighlight(false)
 if(!line||!group.length)return
 const members=new Set(group)
 if(spatial){focusTrack(null);hoverSet=members;activeFront=line.classList.contains('reverse');paint3()}
 rows.classList.add(line.classList.contains('reverse')?'reverse-focus':'front-focus')
 for(const m of members)rowForPoint.get(m)?.classList.add('chart-focus')
 chart.querySelectorAll('[data-id],[data-label],.frontier').forEach(el=>{
  const own=members.has(points[el.dataset.id??el.dataset.label])
  if(el===line||(own&&el.hasAttribute('data-id')))return
  el.setAttribute('data-muted','')
  el.setAttribute('opacity',own?'0':'0.14')
 })
 const color=line.getAttribute('stroke')
 if(line.classList.contains('mesh'))line.classList.add('focused')
 const dots=group.map(n=>`<circle cx="${n.x}" cy="${n.y}" r="7" fill="${colors[n.provider]}" stroke="white" stroke-width="1.6"/>`).join('')
 chart.insertAdjacentHTML('beforeend',`<g pointer-events="none" class="hover" stroke="${color}" fill="none">${line.matches('.mesh,.halos')?'':`<polyline points="${line.getAttribute('points')}" stroke-dasharray="${line.getAttribute('stroke-dasharray')}" stroke-width="3" stroke-linejoin="round"/>`}${dots}</g>`)
 if(effortLabels(group,null,'#26324a',true))return
 // On narrow plots use a numbered key instead of overlapping names.
 const layer=chart.querySelector('.hover')
 layer.querySelectorAll('text,rect,path').forEach(el=>el.remove())
 effortLabels(group,null,'#26324a',false,true)
 const key=document.createElement('div')
 key.id='frontier-key'
 key.style.cssText='display:flex;flex-wrap:wrap;gap:8px 16px;padding:14px;background:white;font-size:12px'
 group.forEach((m,i)=>{
  const item=document.createElement('span')
  item.textContent=(i+1)+'. '+m.model+' · '+(m.effort==='—'?'未標示':m.effort)
  key.append(item)
 })
 if(window.innerWidth<=1050)$('article').after(key)
 else if(layout.matches(':fullscreen,.window-full'))layout.append(key)
 else layout.after(key)
}
function highlight(m){
 clearHighlight(false)
 if(passes(m)&&showComparison(m))return
 const sameModel=n=>n.provider===m.provider&&n.model===m.model
 const group=points.filter(n=>sameModel(n)&&(passes(n)||n===m)).sort((a,b)=>tracksEnabled()?effortOrder.indexOf(a.effort)-effortOrder.indexOf(b.effort):a.cost-b.cost)
 const color=colors[m.provider]
 if(spatial){focusTrack(m);hoverSet=new Set(group);paint3()}
  chart.querySelectorAll('[data-id],[data-label]').forEach(el=>{
   const n=points[el.dataset.id??el.dataset.label]
   const own=n&&sameModel(n)
   if(own&&el.hasAttribute('data-id'))return
   el.setAttribute('data-muted','')
   el.setAttribute('opacity',own?'0':'0.14')
  })
 const dots=group.map(n=>`<circle cx="${n.x}" cy="${n.y}" r="6.5" fill="${color}" stroke="white" stroke-width="1.6"/>`).join('')
 chart.insertAdjacentHTML('beforeend',`<g pointer-events="none" class="hover" stroke="${color}" fill="none" stroke-width="2">${tracksEnabled()?'':`<polyline stroke-width="3" stroke-linejoin="round" points="${group.map(n=>n.x+','+n.y).join(' ')}"/>`}${dots}<circle cx="${m.x}" cy="${m.y}" r="10"/></g>`)
 // Keep the dashed frontier above the model line and below its markers.
 for(const frontier of chart.querySelectorAll('polyline.frontier')){
  const overlay=frontier.cloneNode(false)
  overlay.removeAttribute('class')
  overlay.setAttribute('stroke-width','2.5')
  if(tracksEnabled())chart.querySelector('.hover').prepend(overlay)
  else chart.querySelector('.hover polyline').after(overlay)
 }
 if(spatial)addGuides(m)
 effortLabels(group,m,color)
}
// Compare raw values before projection. Cost order only determines how the guide lines connect.
function getFrontiers(sorted,includeTime){
 if(includeTime){
  const dominates=(a,b)=>a.cost<=b.cost&&a.seconds<=b.seconds&&a.score>=b.score&&
   (a.cost<b.cost||a.seconds<b.seconds||a.score>b.score)
  const front=sorted.filter(m=>!sorted.some(n=>dominates(n,m)))
  const forwardPoints=new Set(front)
  const reverse=sorted.filter(m=>!forwardPoints.has(m)&&!sorted.some(n=>dominates(m,n)))
  return [front,reverse.reverse()]
 }
 let best=-Infinity,lowest=Infinity
 const front=sorted.filter(m=>{
  if(m.score<=best)return false
  best=m.score
  return true
 })
 const forwardPoints=new Set(front)
 const reverse=sorted.slice().reverse().filter(m=>{
  if(m.score>=lowest)return false
  lowest=m.score
  return !forwardPoints.has(m)
 })
 return [front,reverse]
}
const fade=$('#fade')
function applyFade(){
 const value=fade.valueAsNumber
 $('#fadeValue').value=value+'%'
 fade.setAttribute('aria-valuetext',value+'%')
 chart.style.setProperty('--face-opacity',(100-value)/100)
}
fade.oninput=()=>{applyFade();paint3()}
applyFade()
let surfaces=true
function setSurfaces(value,ring=false){
 halos=ring
 surfaces=value
 $('#halo').setAttribute('aria-pressed',ring)
 $('#fadeControl').hidden=!value
 $('#surface').setAttribute('aria-pressed',value)
 $('#wire').setAttribute('aria-pressed',!value&&!ring)
 draw()
}
$('#surface').onclick=()=>setSurfaces(true)
$('#wire').onclick=()=>setSurfaces(false)
$('#halo').onclick=()=>setSurfaces(false,true)

// Delaunay triangulation in the plane perpendicular to the direction of
// worsening cost, score and time. Camera movement never changes connectivity.
function triangulate(group){
 if(group.length<3)return []
 const vertices=group.map(m=>m.uv)
 const count=vertices.length
 vertices.push([-100,-100],[100,-100],[0,100])
 const orient=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x)
 let faces=[[count,count+1,count+2]]
 for(let i=0;i<count;i++){
  const p=vertices[i],boundary=new Map()
  const keep=[]
  for(const face of faces){
   const [a,b,c]=face.map(j=>[vertices[j][0]-p[0],vertices[j][1]-p[1]])
   const term=([x,y],[u,v],[w,z])=>(x*x+y*y)*(u*z-v*w)
   if(term(a,b,c)+term(b,c,a)+term(c,a,b)<0){keep.push(face);continue}
   for(let k=0;k<3;k++){
    const j=face[k],l=face[(k+1)%3],key=Math.min(j,l)+':'+Math.max(j,l)
    if(boundary.has(key))boundary.delete(key)
    else boundary.set(key,[j,l])
   }
  }
  for(const [j,l] of boundary.values()){
   const area=orient(vertices[j],vertices[l],p)
   if(Math.abs(area)>1e-12)keep.push(area>0?[j,l,i]:[l,j,i])
  }
  faces=keep
 }
 return faces.filter(face=>face.every(i=>i<count))
}
function renderFrontier(group,reverse){
 const color=reverse?'#d64072':'#009966'
 const cls=reverse?'frontier reverse':'frontier'
 const coords=m=>m.x+','+m.y
 if(spatial&&halos){
  return `<g class="${cls} halos" stroke="${color}" fill="none">${group.map(m=>`<circle cx="${m.x}" cy="${m.y}" r="${m.radius*m.factor+4}" stroke-width="6" opacity=".18"/><circle cx="${m.x}" cy="${m.y}" r="${m.radius*m.factor+4}" stroke-width="2"/>`).join('')}</g>`
 }
 const faces=spatial&&surfaces?triangulate(group):[]
 if(!faces.length){
  return `<polyline class="${cls}" fill="none" stroke="${color}" stroke-dasharray="${reverse?'9 4 2 4':'5 4'}" stroke-width="${reverse?2:1.8}" points="${group.map(coords).join(' ')}"/>`
 }
 frame3.faces.push({reverse,color,vertices:faces.flatMap(f=>f.map(i=>group[i]))})
 const edges=new Map()
 const id=reverse?'rose':'jade'
 const hue=reverse?340:158
 const gradient=`<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 80% 60%)"/><stop offset="1" stop-color="hsl(${hue} 92% 28%)"/></linearGradient></defs>`
 const depth=face=>face.reduce((sum,i)=>sum+group[i].depth,0)
 const triangles=faces.sort((a,b)=>depth(b)-depth(a)).map(face=>{
  face.forEach((a,k)=>{
   const b=face[(k+1)%3],key=Math.min(a,b)+':'+Math.max(a,b)
   if(edges.has(key))edges.get(key).outer=false
   else edges.set(key,{a,b,outer:true})
  })
  const light=faceLight(face.map(i=>group[i]))
  return `<polygon fill="url(#${id})" fill-opacity="${.46+.54*light}" points="${face.map(i=>coords(group[i])).join(' ')}"/>`
 }).join('')
 const path=outer=>[...edges.values()].filter(e=>e.outer===outer).map(e=>'M'+coords(group[e.a])+'L'+coords(group[e.b])).join('')
 return `<g class="${cls} mesh" stroke="${color}" stroke-linejoin="round">
  ${gradient}<g fill="${color}" class="faces" stroke="none">${triangles}</g>
  <path d="${path(false)}" stroke-opacity=".37" fill="none"/>
  <path class="outline" d="${path(true)}" stroke-width="1.7" fill="none"/>
 </g>`
}

// Only the direction is meaningful. The tint is continuous, with no score threshold.
function chartCorners(L,T,R,B,boxes){
 const compact=R-L<460
 const size=compact?18:24
 const dx=compact?10:17,dy=compact?10:15
 function corner(worst){
  const id=worst?'worst-wash':'ideal-wash'
  const colors=worst?['#ff9b9b','#ffcaca','#ffe0e0']:['#95e7c1','#bdf3da','#cdf6e4']
  const center=worst?1:0
  const wash=`<defs><radialGradient id="${id}" cx="${center}" cy="${center}" r=".67">
   <stop stop-color="${colors[0]}" stop-opacity=".58"/>
   <stop offset=".5" stop-color="${colors[1]}" stop-opacity=".32"/>
   <stop offset="1" stop-color="${colors[2]}" stop-opacity="0"/>
  </radialGradient></defs>
  <rect x="${L}" y="${T}" width="${R-L}" height="${B-T}" fill="url(#${id})" pointer-events="none"/>`
  const width=size+10+(worst?42:34)
  const x=worst?R-dx-width:L+dx,y=worst?B-dy-size:T+dy
  if(boxes.some(([x1,y1,x2,y2])=>x1<x+width+6&&x2>x-6&&y1<y+size+6&&y2>y-6))return wash
  boxes.push([x-6,y-6,x+width+6,y+size+6])
  const tipX=worst?x+width:x,tipY=worst?y+size:y
  const d=worst?-size:size
  return wash+`<g class="direction-cue" pointer-events="none" fill="${worst?'#a12329':'#076848'}">
   <path d="M${tipX+d} ${tipY+d}L${tipX} ${tipY}h${d*.7}M${tipX} ${tipY}v${d*.7}" fill="none" stroke="${worst?'#cf333a':'#09865c'}" stroke-width="${compact?2.4:3}" stroke-linecap="round" stroke-linejoin="round"/>
   <text x="${tipX+d+(worst?-10:10)}" text-anchor="${worst?'end':'start'}" y="${y+size/2+5}" font-size="${compact?12:14}" font-weight="bold">${worst?'Worst':'Best'}</text>
  </g>`
 }
 return corner(false)+corner(true)
}
function draw(){
 clearHighlight(false)
 const w=plot.clientWidth,h=plot.clientHeight,L=w<550?35:53,R=w-30,T=w>750?46:23,B=h-40
 if(w<100||h<100)return
 let out=''
 const text=(x,y,str,anchor='middle',extra='')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" ${extra}>${str}</text>`
 const line=(x,y,u,v,props='stroke="#dfe4ed" stroke-dasharray="3 4"')=>`<path d="M${x},${y}L${u},${v}" ${props}/>`
 let min=0,max=70,lo=Math.log10(.005),hi=Math.log10(40),end=30
 if(points.length>=60){
  const costs=points.map(m=>m.cost)
  lo=Math.min(lo,Math.log10(Math.min(...costs))-.04)
  hi=Math.max(hi,Math.log10(Math.max(...costs))+.04)
  max=Math.max(max,Math.ceil((Math.max(...points.map(m=>m.score))+2)/10)*10)
  end=Math.max(end,Math.ceil(Math.max(...costs)*1.05))
 }
 if(points.length&&points.length<60){
 const scores=points.map(m=>m.score),costs=points.map(m=>m.cost)
 min=Math.max(0,Math.floor((Math.min(...scores)-3)/5)*5);max=Math.ceil((Math.max(...scores)+3)/5)*5
 lo=Math.log10(Math.min(...costs))-.16;hi=Math.log10(Math.max(...costs))+.16
 end=Math.ceil(Math.max(...costs)*12)/10
 }
 const X=c=>L+(R-L)*(log?(Math.log10(c)-lo)/(hi-lo):c/end),Y=s=>B-(B-T)*(s-min)/(max-min)
 for(let s=min;s<=max;s+=max-min>40?10:5)out+=line(L,Y(s),R,Y(s))+text(L-13,Y(s)+4,s,'end')
 let last=-100
 const ticks=log?(hi-lo<1?Array.from({length:5},(_,i)=>10**(lo+(hi-lo)*i/4)):Array.from({length:Math.ceil(hi)-Math.floor(lo)+1},(_,i)=>[1,2,5].map(k=>k*10**(Math.floor(lo)+i))).flat().concat(hi===Math.log10(40)?[40]:[])):Array.from({length:w<550?5:7},(_,i)=>end*i/(w<550?4:6))
 for(const c of ticks){
 const x=X(c)
 if(x<L-.1||x>R+.1||x-last<48)continue
 out+=line(x,T,x,B)+text(x,B+23,'$'+Number(c.toPrecision(3)));last=x
 }
 const sorted=[...points].sort((a,b)=>a.cost-b.cost||b.score-a.score)
 const [frontier,reverseFrontier]=getFrontiers(sorted.filter(passes),spatial)
 if(!spatial)for(const m of sorted){m.x=X(m.cost);m.y=Y(m.score)}
 if(spatial){
  grid3.innerHTML=scene(w,h,min,max,lo,hi,end,ticks)
  out=''
  sorted.sort((a,b)=>b.depth-a.depth)
 }
 if($('#reverse').checked&&reverseFrontier.length)out+=renderFrontier(reverseFrontier,true)
 if($('#front').checked)out+=renderFrontier(frontier,false)
 if(spatial)paint3()
 if(tracksEnabled())out+=effortTracks()
 for(const m of sorted){
 const color=colors[m.provider]
 if(spatial){
  const r=m.radius*m.factor
  out+=`<g data-id="${points.indexOf(m)}" style="cursor:pointer;opacity:${passes(m)?1:.14}"><circle cx="${m.x}" cy="${m.y}" r="${r+1}" fill="white"/><circle cx="${m.x}" cy="${m.y}" r="${r}" fill="${color}"/></g>`
  continue
 }
 out+=`<g data-id="${points.indexOf(m)}" style="cursor:pointer"><circle cx="${m.x}" cy="${m.y}" r="${m===selected?12:8}" fill="${color}" opacity=".14"/><circle cx="${m.x}" cy="${m.y}" r="5.6" fill="${color}" stroke="white" stroke-width="1.4"/></g>`
 }
 const boxes=points.map(m=>[m.x-9,m.y-9,m.x+9,m.y+9])
 if(!spatial&&points.length)out=chartCorners(L,T,R,B,boxes)+out
 const priority=[...new Set([...brands.map(k=>points.filter(m=>m.provider===k).sort((a,b)=>b.score-a.score)[0]),...frontier.slice().reverse(),...points])].filter(Boolean)
 let num=0
 for(const m of spatial||selected?[]:priority){
 if(num>=Math.max(3,Math.floor(w/96))&&points.length>8)break
 const str=label(m)+(m.effort==='—'?'':' · '+m.effort)
 const width=str.length*6.3+6
 for(const [dx,dy] of [[12,-12],[-width-12,-12],[12,19],[-width-12,19],[-width/2,-18],[-width/2,27],[23,-31],[-width-23,-31],[23,38],[-width-23,38],[-width/2,-55],[-width+30,-64],[-width-15,-55],[-width/2,15-m.y],[-width,15-m.y]]){
 let x=m.x+dx,y=m.y+dy
 if(Math.abs(dy)>105||x<L||x+width>w-4||y<13||y>B||boxes.some(([a,b,c,d])=>x<c&&x+width>a&&y-13<d&&y+5>b))continue
 boxes.push([x-5,y-16,x+width+5,y+9])
 out+=`<g data-label="${points.indexOf(m)}">`+line(m.x,m.y,Math.max(x,Math.min(x+width,m.x)),y-4,'stroke="#a6b0c4" pointer-events="none"')+text(x,y,str,'start','font-weight="600" fill="#35415a" stroke="white" stroke-width="3" paint-order="stroke" pointer-events="none"')
 out+='</g>'
 num++;break
 }
 }
 if(!points.length)out+=text(w/2,h/2,'沒有符合條件的完整資料')
 chart.innerHTML='<g font-size="12" fill="#78849a">'+out+'</g>'
 for(const [id,group,selector] of [['front',frontier,'.frontier:not(.reverse)'],['reverse',reverseFrontier,'.frontier.reverse']]){
  const line=chart.querySelector(selector)
  const legend=$('#'+id).closest('label')
  const show=()=>{if(!drag&&!motion&&!drift)highlightFrontier(line,group)}
  legend.onmouseenter=line?show:null
  legend.onmouseleave=clearHighlight
  if(!line)continue
  if(line.matches('.mesh,.halos')){
   line.onmouseenter=show
   line.onmouseleave=clearHighlight
   continue
  }
  // Cover gaps in the dashed stroke without blocking individual point hover.
  const hit=line.cloneNode(false)
  hit.setAttribute('class','frontier-hit')
  hit.removeAttribute('stroke-dasharray')
  hit.setAttribute('stroke','transparent')
  hit.setAttribute('stroke-width','13')
  hit.style.cursor='pointer'
  line.after(hit)
  hit.onmouseenter=line.onmouseenter=show
  hit.onmouseleave=line.onmouseleave=clearHighlight
 }
 chart.querySelectorAll('[data-id]').forEach(g=>{
 const m=points[g.dataset.id]
 g.onmouseenter=()=>{if(!drag&&!motion&&!drift){highlight(m);revealRanking(m)}}
 g.onmouseleave=clearHighlight
 g.onclick=e=>{
  if(moved)return
  if(e.shiftKey&&!selected)togglePin(m)
  else pick(m)
 }
 })
 restoreLabels()
}
trails.onchange=draw
$('#front').onchange=$('#reverse').onchange=draw
const layout=$('.layout'),fullButton=$('#fullscreen')
icons.fullscreen='M3 9V4H9M15 4H21V9M21 15V20H15M9 20H3V15'
icons.exitFullscreen='M9 3V9H3M21 9H15V3M15 21V15H21M3 15H9V21'
icons.chartOnly='M3 4H21V20H3ZM15 4V20M10 9L7 12L10 15'
icons.showRank='M3 4H21V20H3ZM15 4V20M7 9L10 12L7 15'
function syncViewButtons(){
 const full=document.fullscreenElement===layout||layout.classList.contains('window-full')
 const big=layout.classList.contains('big')
 const expand=$('#expand')
 fullButton.innerHTML=icon(full?'exitFullscreen':'fullscreen')
 fullButton.setAttribute('aria-pressed',full)
 fullButton.setAttribute('aria-label',fullButton.title=full?'退出全螢幕 (Esc)':'全螢幕')
 expand.innerHTML=icon(big?'showRank':'chartOnly')
 expand.setAttribute('aria-label',expand.title=big?'顯示模型排名':'隱藏模型排名')
}
function windowFull(enabled){
 layout.classList.toggle('window-full',enabled)
 document.body.classList.toggle('no-scroll',enabled)
 syncViewButtons()
}
fullButton.onclick=async()=>{
 if(document.fullscreenElement===layout){await document.exitFullscreen();return}
 if(layout.classList.contains('window-full')){windowFull(false);return}
 try{await layout.requestFullscreen()}catch{windowFull(true)}
}
document.addEventListener('fullscreenchange',syncViewButtons)
new MutationObserver(syncViewButtons).observe(layout,{attributes:true,attributeFilter:['class']})
$('#expand').onclick=()=>layout.classList.toggle('big')
syncViewButtons()
function scale(v){log=v;$('#log').classList.toggle('on',v);$('#linear').classList.toggle('on',!v);draw()}
$('#log').onclick=()=>scale(true);$('#linear').onclick=()=>scale(false)
$('#return').onclick=$('#back').onclick=filter;effort.onchange=filter;search.oninput=filter;sort.onchange=render
$('#reset').onclick=()=>{pinned.clear();onlyPinned.checked=false;trails.checked=false;clearLimits();showLimits(false);resetCamera();fade.value=fade.defaultValue;applyFade();if(!surfaces)setSurfaces(true);active=new Set(brands);effort.value=search.value='';sort.value='score';$('#front').checked=$('#reverse').checked=true;$('.layout').classList.remove('big');scale(true);filter()}
$('#help').onclick=$('#explain').onclick=()=>$('dialog').showModal()
$('#close').onclick=()=>$('dialog').close()
document.onkeydown=e=>{
 if(e.key!=='Escape'||$('dialog').open)return
 if(document.fullscreenElement===layout){document.exitFullscreen();return}
 if(layout.classList.contains('window-full')){windowFull(false);return}
 layout.classList.remove('big')
 filter()
}
let yaw,pitch,zoom,drag=null,moved=false
const presets={
 orbit:[.61,.30,'成本 × 智能 × 耗時'],
 front:[0,0,'成本 × 智能'],
 side:[Math.PI/2,0,'耗時 × 智能'],
 top:[0,Math.PI/2,'成本 × 耗時']
}
let view='orbit',motion=0,lens=.105
function markView(name){
 view=name
 for(const btn of document.querySelectorAll('[data-view]'))btn.setAttribute('aria-pressed',btn.dataset.view===name)
 $('#viewHint').textContent=presets[name]?.[2]||'自由視角'
}
function stopMotion(){
 stopDrift()
 cancelAnimationFrame(motion)
 motion=0
}
function chooseView(name){
 stopMotion()
 const [target,angle]=presets[name]
 const px=panX,py=panY,oldLens=lens
 const start=performance.now(),from=yaw,elevation=pitch,initialZoom=zoom
 const turn=Math.atan2(Math.sin(target-from),Math.cos(target-from))
 const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:360
 markView(name)
 function frame(now){
  const t=duration?Math.min(1,Math.max(0,(now-start)/duration)):1
  const f=t*t*(3-2*t)
  yaw=from+turn*f
  pitch=elevation+(angle-elevation)*f
  zoom=initialZoom+(1-initialZoom)*f
  panX=px*(1-f);panY=py*(1-f)
  lens=oldLens*(1-f)+(name==='orbit' ? .105 : 0)*f
  if(t===1){yaw=target;pitch=angle;motion=0}
  else motion=requestAnimationFrame(frame)
  draw()
 }
 frame(start)
}
for(const btn of document.querySelectorAll('[data-view]'))btn.onclick=()=>chooseView(btn.dataset.view)
function timeSort(){
 sort.value=sort.value==='fast'?'slow':'fast'
 render()
}
$('#byTime').onclick=timeSort

// Lambert shading in camera coordinates, with a two-sided light for translucent faces.
function faceLight([p,q,r]){
 const edge=m=>[m.x-p.x,p.y-m.y,(m.depth-p.depth)*p.cameraScale]
 const [a,b,c]=edge(q),[d,e,f]=edge(r)
 const x=b*f-c*e,y=c*d-a*f,z=a*e-b*d
 return Math.min(1,Math.abs(-.42*x+.72*y-.55*z)/(Math.hypot(x,y,z)||1))
}
function addGuides(m){
 const layer=chart.querySelector('.hover')
 const labels=[],used=[]
 const width=plot.clientWidth,height=plot.clientHeight
 const ink=['#2454a8','#324259','#6441ac']
 const values=['X '+money(m),'Y '+m.score.toFixed(1),'Z '+minutes(m)]
 const paths=m.guides.map(([plane,axis],i)=>{
  const color=ink[i]
  const w=values[i].length*7+15
  const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
  const vertical=!axis.hiddenAxis&&(i===1||view==='top'&&i===2)
  const x=clamp(axis.x+(vertical?-w/2-6:i===2&&view!=='side'?w/2:0),w/2+2,width-w/2-2)
  let y=clamp(axis.y+(vertical?0:17),12,height-12)
  for(const dy of [0,-25,25,-50,50,-75,75]){
   const candidate=y+dy
   if(candidate>=11&&candidate<=height-11&&!used.some(b=>Math.abs(x-b.x)<(w+b.w)/2+3&&Math.abs(candidate-b.y)<23)){
    y=candidate;break
   }
  }
  used.push({x,y,w})
  labels.push(`<g class="guide-value" stroke="none"><rect x="${x-w/2}" y="${y-10}" width="${w}" height="20" rx="5" fill="${color}"/><text x="${x}" y="${y+4}" fill="white" text-anchor="middle" font-size="11" font-weight="bold">${values[i]}</text></g>`)
  if(axis.hiddenAxis)return ''
  return `<path class="projection" d="M${m.x} ${m.y}L${plane.x} ${plane.y}L${axis.x} ${axis.y}L${x} ${y}" stroke="${color}" stroke-dasharray="4 3" stroke-width="1.5"/><ellipse cx="${plane.x}" cy="${plane.y}" rx="3" ry="3" fill="white" stroke="${color}"/>`
 })
 layer.insertAdjacentHTML('afterbegin',paths.join(''))
 layer.insertAdjacentHTML('beforeend',labels.join(''))
 // Only suppress ticks obscured by the value badges. clearHighlight restores them.
 for(const tick of grid3.querySelectorAll('.scene-axes text')){
  const r=tick.getBBox()
  if(used.some(b=>r.x<b.x+b.w/2+3&&r.x+r.width>b.x-b.w/2-3&&r.y<b.y+12&&r.y+r.height>b.y-12)){
   tick.setAttribute('data-muted','')
   tick.setAttribute('opacity','0')
  }
 }
}

function resetCamera(){lens=.105;panX=panY=0;stopMotion();markView('orbit');yaw=.61;pitch=.30;zoom=1}
resetCamera()
function setMode(value){
 if(!value&&motion)resetCamera()
 spatial=value
 if(value)initGraphics()
 else stopDrift()
 $('#gizmo').hidden=!value
 directionBar.hidden=!value
 showLimits(limitsOpen)
 $('#views').hidden=!value
 if(value&&!sort.querySelector('[value=fast]')){
  sort.add(new Option('耗時 (分) ↑','fast'))
  sort.add(new Option('耗時 (分) ↓','slow'))
 }else if(!value){
  if(['fast','slow'].includes(sort.value))sort.value='score'
  while(sort.options.length>3)sort.remove(3)
 }
 document.body.classList.toggle('spatial',value)
 for(const id of ['flat','space']){
  const on=(id==='space')===value
  $('#'+id).classList.toggle('on',on)
  $('#'+id).setAttribute('aria-pressed',on)
 }
 $('#camera').hidden=!value
 $('.intro p').textContent=value?'X 任務成本（USD） · Y 智能指數 · Z 任務耗時（分鐘）':'越靠左上角，代表模型的智能指數越高、每次任務成本越低。'
 chart.setAttribute('aria-label',value?'模型成本、智能指數與任務耗時立體圖':'各模型的智能指數與任務成本')
 moved=false
 if(selected&&!valid(selected))selected=models.find(m=>m.model===selected.model&&m.provider===selected.provider&&valid(m))||null
 updateMissing()
 render()
}
$('#flat').onclick=()=>setMode(false)
$('#space').onclick=()=>setMode(true)
$('#home').onclick=()=>{resetCamera();draw()}
function magnify(factor){stopDrift();zoom=Math.min(3,Math.max(.65,zoom*factor));draw()}
$('#plus').onclick=()=>magnify(1.15)
$('#minus').onclick=()=>magnify(1/1.15)
chart.addEventListener('wheel',e=>{
 if(!spatial)return
 e.preventDefault()
 magnify(Math.exp(-e.deltaY*.001))
},{passive:false})
chart.oncontextmenu=e=>{if(spatial)e.preventDefault()}
chart.onpointerdown=e=>{
 moved=false
 if(spatial&&[0,2].includes(e.button)&&e.isPrimary){
  stopDrift()
  drag={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId,pan:e.shiftKey||e.button===2,panX,panY,at:e.timeStamp,dx:0,dy:0}
 }
}
chart.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(!moved&&Math.hypot(dx,dy)<4)return
 if(!moved)chart.setPointerCapture(e.pointerId)
 if(!moved){stopMotion();if(!drag.pan){markView('free');lens=.105}}
 moved=true
 if(drag.pan){
  panX=drag.panX+dx;panY=drag.panY+dy;draw();return
 }
 const dt=Math.max(12,e.timeStamp-drag.at)
 drag.vx=Math.max(-.004,Math.min(.004,-(dx-drag.dx)*.009/dt))
 drag.vy=Math.max(-.004,Math.min(.004,(dy-drag.dy)*.006/dt))
 Object.assign(drag,{dx,dy,at:e.timeStamp})
 yaw=drag.yaw-dx*.009
 pitch=Math.max(.08,Math.min(1.26,drag.pitch+dy*.006))
 draw()
}
function endDrag(e){
 if(drag?.id!==e.pointerId)return
 if(moved&&!drag.pan&&e.type==='pointerup'&&e.timeStamp-drag.at<85)startDrift(drag.vx,drag.vy)
 drag=null
 if(moved&&!drift&&(selected||pinned.size))draw()
}
window.addEventListener('pointerup',endDrag)
window.addEventListener('pointercancel',endDrag)

const directionBar=$('#idealDirections')
const idealStar='M0 -10 L2.95 -3.5 10 -3 4.5 1.8 6.1 9 0 5.3 -6.1 9 -4.5 1.8 -10 -3 -2.95 -3.5Z'
const axisArrow='<path d="M-7 0H7M1 -6L7 0L1 6" stroke-width="2.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/>'

// Project the ideal corner and its incoming edges with the same camera as the data.
function idealDirections(project,w,h){
 const goal=project(0,1,0)
 const axes=[
  {name:'成本更低',from:project(1,1,0)},
  {name:'智能更高',from:project(0,0,0)},
  {name:'耗時更短',from:project(0,1,1)}
 ]
 const arrow=angle=>`<svg viewBox="-11 -11 22 22" aria-hidden="true"><g transform="rotate(${angle})">${axisArrow}</g></svg>`
 const badge=`<svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="${idealStar}" fill="currentColor"/></svg>`
 const outside=goal.x<16||goal.y<16||goal.x>w-16||goal.y>h-16
 const dx=goal.x-w/2,dy=goal.y-h/2
 const angle=Math.atan2(dy,dx)*180/Math.PI
 let legend=`<span>${outside?arrow(angle):badge}${outside?'理想角落在畫面外':'理想方向'}</span>`
 let rays=''
 for(const {name,from} of axes){
  const vx=goal.x-from.x,vy=goal.y-from.y
  const len=Math.hypot(vx,vy)
  if(len<1)continue
  const deg=Math.atan2(vy,vx)*180/Math.PI
  legend+=`<span>${arrow(deg)}${name}</span>`
  if(len<45||outside)continue
  const size=Math.min(82,len*.64)
  rays+=`<g transform="rotate(${deg})"><path d="M${-size} 0H-18M-24 -5L-18 0L-24 5" stroke="white" stroke-width="5"/><path d="M${-size} 0H-18M-24 -5L-18 0L-24 5" stroke="#079564" stroke-width="2.4"/></g>`
 }
 directionBar.innerHTML=legend
 let x=goal.x,y=goal.y
 // Keep the marker clear of model spheres and the orientation cube.
 const underCube=(x,y)=>x>w-85&&y<83
 if(outside){
  const t=Math.min((w/2-17)/Math.abs(dx),(h/2-17)/Math.abs(dy))
  x=w/2+t*dx;y=h/2+t*dy
  if(underCube(x,y)){
   if(x>w-18)y=87
   else x=w-90
  }
 }else{
  const crowded=(px,py)=>underCube(px,py)||points.some(m=>Math.hypot(px-m.x,py-m.y)<18+m.radius*m.factor)
  if(crowded(x,y)){
   const offsets=[[-30,-26],[30,-26],[-30,26],[30,26],[0,-40],[0,40],[-50,0],[50,0]]
   for(const [tx,ty] of offsets){
    const px=x+tx,py=y+ty
    if(px>15&&py>15&&px<w-15&&py<h-15&&!crowded(px,py)){
     x=px;y=py;break
    }
   }
  }
 }
 frame3.ideal={x,y,outside}
 const edgeAngle=Math.atan2(goal.y-y,goal.x-x)*180/Math.PI
 const leader=!outside&&(x!==goal.x||y!==goal.y)?`<path d="M${goal.x} ${goal.y}L${x} ${y}" stroke="#087959" stroke-width="1.5" stroke-dasharray="3 2"/>`:''
 const marker=outside?`<g transform="rotate(${edgeAngle})">${axisArrow}</g>`:`<path d="${idealStar}" stroke="white" stroke-width="1.6" fill="#058454"/>`
 return `<g class="ideal-marker" pointer-events="none" color="#057450" stroke-linejoin="round" stroke-linecap="round" fill="none">
  <g transform="translate(${goal.x} ${goal.y})">${rays}</g>${leader}
  <g transform="translate(${x} ${y})"><circle r="15" fill="#23c78c" fill-opacity=".18"/>
  <circle r="11" fill="#e1fff0" stroke="#17a775" stroke-width="1.2"/>${marker}</g></g>`
}

// Shared perspective projection, orthographic for the three axis-aligned views. Recompute the visible axes as the camera orbits.
function scene(w,h,min,max,lo,hi,end,ticks){
 const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.sin(pitch),v=Math.cos(pitch)
 const a=2.15,b=1.05,d=1.2
 const scale=zoom*Math.min((w-94)/(a*Math.abs(c)+d*Math.abs(s)),(h-84)/(b*v+u*(a*Math.abs(s)+d*Math.abs(c))))
 const perspective=lens
 const ox=panX,oy=panY-9
 frame3={w,h,scale,perspective,ox,oy,points,colors,planes:[],faces:[]}
 $('#cube').style.transform=`rotateX(${-pitch}rad) rotateY(${-yaw}rad)`
 function project(x,y,z){
  const X=a*(x-.5),Y=b*(y-.5),Z=d*(z-.5),back=Z*c-X*s
  const depth=back*v-Y*u,factor=1/(1+depth*perspective)
  const eye=[X*c+Z*s,Y*v+back*u,-depth]
  return {x:w/2+ox+scale*eye[0]*factor,y:h/2+oy-scale*eye[1]*factor,depth,factor,eye}
 }
 const fx=s>0?1:0,fz=c>0?0:1,lx=fz,lz=1-fx
 const timeMax=Math.max(5,Math.ceil(Math.max(0,...points.map(m=>m.seconds/60))/10)*10)
 const X=cost=>log?(Math.log10(cost)-lo)/(hi-lo):cost/end
 for(const m of points){
  const x=X(m.cost),y=(m.score-min)/(max-min),z=m.seconds/60/timeMax
  Object.assign(m,project(x,y,z))
  m.uv=[(x+y)/Math.sqrt(2),(x-y-2*z)/Math.sqrt(6)]
  m.cameraScale=scale
  m.radius=(w<500?5:7)*Math.sqrt(zoom)
  m.guides=[
   [project(x,0,z),project(x,0,fz)],
   [project(x,y,lz),project(lx,y,lz)],
   [project(fx,y,z),project(fx,0,z)]
  ]
 }
 const layers=addLayers(project,X,min,max,timeMax)+idealDirections(project,w,h)
 const xy=p=>p.x+','+p.y
 const path=(arr,fill='none',stroke='#d6dfed')=>`<polyline points="${arr.map(xy).join(' ')}" stroke="${stroke}" fill="${fill}"/>`
 const label=(p,str,dx,dy,color='#68738a',bold=false)=>{
  const target=frame3.ideal
  if(Math.abs(p.x+dx-target.x)<(bold?45:27)&&Math.abs(p.y+dy-target.y)<21){
   if(bold)dy-=11
   else if(dx<0)dx-=13
   else dy+=10
  }
  return `<text x="${p.x+dx}" y="${p.y+dy}" fill="${color}" font-weight="${bold?700:400}" font-size="${w<520?10:12}" text-anchor="middle" paint-order="stroke" stroke="white" stroke-width="3">${str}</text>`
 }
 // At an axis-aligned view, draw just the two visible axes.
 if(['front','side','top'].includes(view)&&Math.abs(pitch-presets[view][1])<.035&&Math.cos(yaw-presets[view][0])>.999){
  const side=view==='side',overhead=view==='top'
  const plane=(x,y)=>side?project(0,y,x):overhead?project(x,0,y):project(x,y,0)
  let grid=path([plane(0,0),plane(1,0),plane(1,1),plane(0,1),plane(0,0)],'#f8faff')
  let lastX=-Infinity
  for(const val of side?Array.from({length:6},(_,i)=>timeMax*i/5):ticks){
   const x=side?val/timeMax:X(val),p=plane(x,0)
   if(x<-.001||x>1.001||p.x-lastX<46)continue
   lastX=p.x
   grid+=path([p,plane(x,1)])+label(p,(side?'':'$')+Number(val.toPrecision(3)),0,16)
  }
  let lastY=Infinity
  const step=overhead?timeMax/5:max-min>40?10:5
  for(let n=overhead?0:min;n<=(overhead?timeMax:max);n+=step){
   const y=overhead?n/timeMax:(n-min)/(max-min),p=plane(0,y)
   if(lastY-p.y<16)continue
   lastY=p.y
   grid+=path([p,plane(1,y)])+label(p,n,-15,4)
  }
  grid+=label(plane(0,1),overhead?'Z 耗時 (分)':'Y 智能指數',0,-12,'#35415a',true)
  grid+=label(plane(.5,0),side?'Z 耗時 (分)':'X 成本 ($)',0,36,'#35415a',true)
  for(const m of points){
   const hor=plane(side?m.seconds/60/timeMax:X(m.cost),0)
   const vert=plane(0,overhead?m.seconds/60/timeMax:(m.score-min)/(max-min))
   const readout={x:w-43,y:0,hiddenAxis:true}
   m.guides=(side?[readout,vert,hor]:overhead?[hor,readout,vert]:[hor,vert,readout]).map(q=>[q,q])
  }
  return '<g class="scene-axes" pointer-events="none">'+grid+layers+'</g>'
 }
 const origin=project(fx,0,fz),left=project(lx,0,lz),top=project(lx,1,lz)
 const far=project(1-fx,0,1-fz),right=project(1-lx,0,1-lz)
 let out=path([left,origin,right,far,left],'#edf2fb')+path([left,top,project(1-fx,1,1-fz),project(1-lx,1,1-lz),right,far,left],'#f8faff')
 const yStep=max-min>40?10:5
 let lastScore=Infinity
 for(let score=min;score<=max;score+=yStep){
  const y=(score-min)/(max-min),p=project(lx,y,lz)
  out+=path([p,project(1-fx,y,1-fz),project(1-lx,y,1-lz)])
  if(lastScore-p.y>15){out+=label(p,score,-15,4);lastScore=p.y}
 }
 out+=label(top,'Y 智能指數',0,-12,'#35415a',true)
 const occupied=[]
 function tick(p,str,dir){
  const x=p.x+dir*9,y=p.y+16
  if(occupied.some(q=>Math.abs(x-q.x)<42&&Math.abs(y-q.y)<16))return
  occupied.push({x,y})
  out+=label(p,str,dir*9,16)
 }
 const dir=fx!==fz?-1:1
 let last=-Infinity
 for(const cost of ticks){
  const x=X(cost)
  if(x<-.001||x>1.001||x-last<.12)continue
  last=x
  const p=project(x,0,fz)
  out+=path([p,project(x,0,1-fz),project(x,1,1-fz)])
  if(Math.abs(x-fx)>.08)tick(p,'$'+Number(cost.toPrecision(3)),dir)
 }
 for(let i=0;i<=5;i++){
  const z=i/5,p=project(fx,0,z)
  out+=path([p,project(1-fx,0,z),project(1-fx,1,z)])
  if(z!==fz)tick(p,timeMax*z,-dir)
 }
 out+=path([left,origin,right],'none','#8798bf')
 out+=label(project(.5,0,fz),'X 成本 ($)',dir*19,36,'#35415a',true)
 out+=label(project(fx,0,.5),'Z 耗時 (分)',-dir*19,36,'#5654df',true)
 return '<g class="scene-axes" pointer-events="none">'+out+layers+'</g>'
}

filter();new ResizeObserver(draw).observe(plot)
const statusBox=$('#status')
function stamp(at){
 $('#stamp').textContent=at.includes('T')?new Date(at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):at
}
let currentStamp=snapshotAt
stamp(currentStamp)
const snapshotFile=$('#snapshotFile')
function showStatus(message){
 statusBox.hidden=false
 statusBox.textContent=message
}
function applySnapshot(data){
 const clean=validateSnapshot(data).models
 models.splice(0,models.length,...clean)
 const available=new Set(models.map(keyOf))
 for(const key of pinned.keys())if(!available.has(key))pinned.delete(key)
 if(!pinned.size)onlyPinned.checked=false
 limitsChanged()
 effortOptions()
 filter()
 currentStamp=new Date(data.at).toISOString()
 stamp(currentStamp)
}
$('#saveSnapshot').onclick=()=>{
 const blob=new Blob([JSON.stringify({at:currentStamp,models},null,2)],{type:'application/json'})
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob)
 link.download='Model-Atlas-'+currentStamp.slice(0,19).replaceAll(':','-')+'.json'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('#loadSnapshot').onclick=()=>snapshotFile.click()
snapshotFile.onchange=async()=>{
 const file=snapshotFile.files[0]
 if(!file)return
 try{
  if(file.size>5000000)throw Error('File too large')
  applySnapshot(JSON.parse(await file.text()))
  showStatus('已載入 '+models.length+' 個設定。這次匯入只套用在目前的分頁，不會覆寫原始快照。')
 }catch{showStatus('無法讀取此檔案。請選擇由 Model Atlas 另存的 JSON 快照。')}
 finally{snapshotFile.value=''}
}
