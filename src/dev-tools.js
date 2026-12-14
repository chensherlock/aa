// Only included in the development page. Export a clean app, never the live rendered DOM.
document.addEventListener('DOMContentLoaded',()=>{
 function connect(){
  const socket=new WebSocket('ws://'+location.host+'/live')
  socket.onmessage=event=>{
   const update=JSON.parse(event.data)
   if(update.reload)location.reload()
   else document.querySelector('style').textContent=update.css
  }
  socket.onclose=()=>setTimeout(connect,1500)
 }
 connect()
 const refresh=document.getElementById('refresh')
 const save=document.getElementById('exportHtml')
 refresh.onclick=async()=>{
  refresh.disabled=save.disabled=document.getElementById('loadSnapshot').disabled=true
  refresh.textContent='更新中…'
  showStatus('正在取得 Artificial Analysis 最新資料…')
  try{
   const result=await fetch('/refresh',{method:'POST',headers:{'X-Atlas-Refresh':'local'},signal:AbortSignal.timeout(85000)})
   if(!result.ok)throw Error('Refresh failed')
   applySnapshot(await result.json())
   showStatus('已更新 '+models.length+' 個設定。若要保留本次資料，請匯出 HTML 或另存快照。')
  }catch{
   showStatus('無法更新快照，已保留原資料。請確認網路及 Chrome 是否可用。')
  }finally{
   refresh.disabled=save.disabled=document.getElementById('loadSnapshot').disabled=false
   refresh.textContent='更新快照'
  }
 }
 save.onclick=async()=>{
  save.disabled=true
  try{
   const filename=snapshotFilename(currentStamp)
   const data=JSON.stringify({at:currentStamp,models}).replaceAll('<','\\u003c')
   const response=await fetch('/static')
   if(!response.ok)throw Error('Build failed')
   const source=await response.text()
   const pattern=/(<script type="application\/json" id="snapshot">)[\s\S]*?(<\/script>)/
   if(!pattern.test(source))throw Error('Missing data')
   const html=source.replace(pattern,(_,open,close)=>open+data+close)
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
   a.download=filename
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   showStatus('已產生單檔 HTML，包含目前快照的全部模型。打開時預設顯示 2D。')
  }catch{
   showStatus('匯出失敗，請確認開發伺服器仍在執行。')
  }finally{save.disabled=false}
 }
})
