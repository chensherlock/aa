function validateSnapshot(data){
 if(!data||typeof data.at!=='string'||!Number.isFinite(Date.parse(data.at))||
    !Array.isArray(data.models)||!data.models.length||data.models.length>5000)throw Error('Invalid snapshot')
 const clean=data.models.map(({name,model,provider,effort,score,cost,seconds})=>{
  if(!['OpenAI','Anthropic','Google'].includes(provider)||![name,model,effort].every(s=>typeof s==='string'&&s.length>0&&s.length<200&&!/[<>"&]/.test(s))||
     ![score,cost,seconds].every(x=>x===null||Number.isFinite(x))||
     (score!==null&&(score<0||score>100))||cost<0||cost>1e6||seconds<0||seconds>1e8)throw Error('Invalid model')
  return {name,model,provider,effort,score,cost,seconds}
 })
 if(!clean.some(m=>m.score!=null&&m.cost>0))throw Error('No scores')
 return {at:new Date(data.at).toISOString(),models:clean}
}
if(typeof module!=='undefined')module.exports=validateSnapshot
