const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')

const validateSnapshot = require('../src/validate.cjs')
const snapshotFilename = require('../src/filename.cjs')
const root = path.resolve(__dirname, '..')
const source = file => path.join(root, 'src', file)
const read = file => fs.readFileSync(source(file), 'utf8')
const inline = value => JSON.stringify(value).replaceAll('<', '\\u003c')
const script = text => text.replace(/<\/script/gi, '<\\/script')
const defaultFile = path.join(root, 'data/snapshot.json')

function loadSnapshot(file=defaultFile) {
  return validateSnapshot(JSON.parse(fs.readFileSync(file,'utf8')))
}
async function render({dev=false, snapshot=loadSnapshot()}={}) {
  const logos = Object.fromEntries(['OpenAI','Anthropic','Google'].map(name => [
    name, 'data:image/svg+xml;base64,' + fs.readFileSync(source(name.toLowerCase()+'.svg')).toString('base64')
  ]))
  const graphics = await esbuild.build({
    entryPoints: [source('graphics.js')], bundle:true, minify:true,
    legalComments:'inline', write:false, platform:'browser'
  })
  const fields = {
    STYLE: read('style.css'),
    DATA: inline(snapshot),
    GRAPHICS: script(graphics.outputFiles[0].text),
    LOGOS: inline(logos),
    APP: script(read('validate.cjs')+'\n'+read('app.js')),
    DEVELOPMENT: dev ? '<script>'+script(read('filename.cjs')+'\n'+read('dev-tools.js'))+'</script>' : '',
    TOOLS: dev ? '<button id="refresh">更新快照</button><button id="exportHtml">匯出 HTML</button>' : ''
  }
  return read('template.html').replace(/<!--([A-Z]+)-->|\/\*(LOGOS)\*\//g, (_,a,b)=>fields[a||b])
}

async function build(snapshotFile, dated=false) {
  const snapshot = loadSnapshot(snapshotFile)
  const html = await render({snapshot})
  const target = path.join(root,'dist',dated ? snapshotFilename(snapshot.at) : 'index.html')
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.writeFileSync(target,html)
  console.log('Built '+target+' ('+Buffer.byteLength(html)+' bytes)')
}
if(require.main === module) build(process.argv.slice(2).find(arg=>arg!=='--dated'), process.argv.includes('--dated')).catch(error=>{console.error(error);process.exitCode=1})
module.exports = {render,build}
