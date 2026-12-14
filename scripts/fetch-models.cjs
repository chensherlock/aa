const {chromium}=require('playwright-core')
async function fetchModels(){
 const browser=await chromium.launch({channel:'chrome',timeout:12000})
 try{
  const page=await browser.newPage()
  await page.goto('https://artificialanalysis.ai/models#price-cost',{waitUntil:'domcontentloaded',timeout:30000})
  // The chart initially renders only the default selection. Wait for its full model list.
  const handle=await page.waitForFunction(()=>{
   const el=document.querySelector('#price-cost')
   if(!el)return
   const count=document.body.innerText.match(/of ([\d,]+) models/i)
   if(!count)return
   const total=Number(count[1].replaceAll(',',''))
   let node=el[Object.keys(el).find(k=>k.startsWith('__reactFiber'))]
   while(node){
    const all=node.memoizedProps?.value?.allPageModels
    if(Array.isArray(all)&&all.length===total&&total>30)return all
    node=node.return
   }
  },null,{timeout:30000,polling:500})
  return await handle.evaluate(all=>all.filter(m=>['openai','anthropic','google'].includes(m.creator?.slug)).map(m=>({
   name:m.shortName,model:m.release?.name||m.shortName,provider:m.creator.name,
   effort:m.effort?.label||(/non-reasoning/i.test(m.shortName)?'off':'—'),
   seconds:m.intelligenceIndexTimePerTask??null,score:m.intelligenceIndex??null,cost:m.intelligenceIndexCostPerTask?.cost?.total??null
  })))
 }finally{await browser.close()}
}
fetchModels().then(models=>process.stdout.write(JSON.stringify(models))).catch(error=>{
 console.error(error)
 process.exitCode=1
})
