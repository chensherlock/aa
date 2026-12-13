const http = require('node:http')
const {spawn} = require('node:child_process')
const {render} = require('./build.cjs')
const fetchModels = require('./fetch-models.cjs')
const startPort = Number(process.env.PORT || 5173)
if (!Number.isInteger(startPort) || startPort < 1 || startPort > 65535) {
  console.error('PORT 必須是 1 到 65535 之間的整數。')
  process.exit(1)
}
let retrying = false
const host = '127.0.0.1'
let updating

async function refresh() {
  const models = await fetchModels()
  if (!['OpenAI','Anthropic','Google'].every(provider =>
    models.some(m=>m.provider===provider && m.score!=null && m.cost>0 && m.seconds>0))) {
    throw new Error('Incomplete snapshot')
  }
  return {models,at:new Date().toISOString()}
}

const server = http.createServer(async (req,res) => {
  function reply(code,body='',type='text/plain') {
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
    res.end(body)
  }
  const port=server.address().port
  const authority=req.headers.host
  if(![host+':'+port,'localhost:'+port].includes(authority))return reply(403)
  const route = req.url.split('?')[0]
  try {
    if(req.method==='GET' && ['/', '/index.html','/static'].includes(route)){
      return reply(200,await render({dev:route!=='/static'}),'text/html')
    }
    if(route==='/favicon.ico')return reply(204)
    if(route==='/refresh' && req.method==='POST'){
      if(req.headers.origin!=='http://'+authority || req.headers['x-atlas-refresh']!=='local')return reply(403)
      updating ??= refresh().finally(()=>{updating=null})
      return reply(200,JSON.stringify(await updating),'application/json')
    }
    reply(404)
  }catch(error){
    console.error(error)
    reply(500,'Unable to complete request')
  }
})
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && !retrying) {
    retrying = true
    console.warn('連接埠 ' + startPort + ' 已被占用，改由系統分配可用連接埠。')
    server.listen(0, host)
    return
  }
  console.error('無法啟動 Model Atlas，請檢查 PORT 設定。' + error.message)
  process.exitCode = 1
})
server.once('listening', () => {
  const url = 'http://' + host + ':' + server.address().port + '/'
  console.log('Model Atlas  ' + url)
  process.send?.({url})
  if (process.argv.includes('--open') && !process.argv.includes('--no-open')) {
    const command = {win32:'explorer.exe', darwin:'open'}[process.platform] || 'xdg-open'
    const browser = spawn(command, [url], {stdio:'ignore', windowsHide:true})
    browser.once('error', () => console.warn('無法自動開啟瀏覽器，請手動開啟 ' + url))
    browser.unref()
  }
})
server.listen(startPort, host)
