const {watch,readFileSync}=require('node:fs')
const path=require('node:path')
const {spawn}=require('node:child_process')
const {render}=require('./build.cjs')
const host='127.0.0.1'
const port=Number(process.env.PORT || 5173)
if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT 必須是 1 到 65535 之間的整數。')
let updating

async function refresh(){
  // Playwright's Chrome pipe requires Node on Windows with Bun 1.3.5.
  const child=Bun.spawn(['node',path.join(__dirname,'fetch-models.cjs')],{stdout:'pipe',stderr:'inherit'})
  const json=await new Response(child.stdout).text()
  if(await child.exited!==0)throw Error('Refresh failed')
  const models=JSON.parse(json)
  if(!['OpenAI','Anthropic','Google'].every(provider =>
    models.some(m=>m.provider===provider && m.score!=null && m.cost>0 && m.seconds>0))) {
    throw Error('Incomplete snapshot')
  }
  return {models,at:new Date().toISOString()}
}

async function handle(req,server){
  const authority=req.headers.get('host')
  if(![host+':'+server.port,'localhost:'+server.port].includes(authority))return new Response(null,{status:403})
  const local=req.headers.get('origin')==='http://'+authority
  const route=new URL(req.url).pathname
  const headers={'Cache-Control':'no-store'}
  try{
    if(req.method==='GET' && ['/', '/index.html','/static'].includes(route)){
      return new Response(await render({dev:route!=='/static'}),{
        headers:{...headers,'Content-Type':'text/html;charset=utf-8'}
      })
    }
    if(route==='/favicon.ico')return new Response(null,{status:204})
    if(route==='/live' && local && server.upgrade(req))return
    if(route==='/refresh' && req.method==='POST'){
      if(!local || req.headers.get('x-atlas-refresh')!=='local')return new Response(null,{status:403})
      updating ??= refresh().finally(()=>{updating=null})
      return Response.json(await updating,{headers})
    }
    return new Response(null,{status:404})
  }catch(error){
    console.error(error)
    return new Response('Unable to complete request',{status:500})
  }
}
function listen(port){
  return Bun.serve({hostname:host,port,fetch:handle,idleTimeout:100,websocket:{
    open(ws){ws.subscribe('live')},
    message(){}
  }})
}
let server
try{server=listen(port)}catch(error){
  if(error.code!=='EADDRINUSE')throw error
  console.warn('連接埠 '+port+' 已被占用，改由系統分配可用的連接埠。')
  server=listen(0)
}
const src=path.resolve(__dirname,'../src')
let timer,reload=false
function changed(cssOnly){
  reload ||= !cssOnly
  clearTimeout(timer)
  timer=setTimeout(()=>{
    try{
      server.publish('live',JSON.stringify(reload?{reload:true}:{css:readFileSync(path.join(src,'style.css'),'utf8')}))
    }catch(error){console.error(error)}
    reload=false
  },100)
}
watch(src,(_,name)=>{
  if(!name || /\.(css|html|c?js|svg)$/.test(name))changed(name==='style.css')
})
watch(path.resolve(__dirname,'../data'),(_,name)=>{
  if(!name || name==='snapshot.json')changed(false)
})
const url=server.url.href
console.log('Model Atlas  '+url)
if(process.argv.includes('--open') && !process.argv.includes('--no-open')){
  const command={win32:'explorer.exe',darwin:'open'}[process.platform] || 'xdg-open'
  const browser=spawn(command,[url],{stdio:'ignore',windowsHide:true})
  browser.once('error',()=>console.warn('無法自動開啟瀏覽器，請手動開啟 '+url))
  browser.unref()
}
