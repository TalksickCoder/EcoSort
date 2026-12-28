import {icon} from './icons.mjs'
import {materials,streams,unknown,sampleItems} from './materials.mjs'
import {pixels,whole,clamp,pad,silhouettes,merge,unverified} from './vision.mjs'

const $=id=>document.getElementById(id)
const photo=$('photo'),ctx=photo.getContext('2d'),modal=$('modal')
document.querySelectorAll('i[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon))
let results=[],selected=-1,example=true,busy=false,worker=null,serial=0,scanId=0
let timeout,stream,toastTimer,history=[],hasStarted=false
let photoRevision=0,segmentCache=null,ready=false,highlighted=-1
const pendingText='First scan downloads about 150–310 MB of models. Keep this tab open while they load.'
function say(text){
  $('toast').textContent=text
  $('toast').hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').hidden=true,4500)
}
function show(title,body,style=''){
  modal.className=style
  $('dialogTitle').textContent=title
  $('body').innerHTML=body
  modal.showModal()
  modal.scrollTop=0
}
$('close').onclick=()=>modal.close()
modal.addEventListener('click',e=>{
  if(e.target!==modal)return
  const b=modal.getBoundingClientRect()
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()
})
function stopCamera(){
  stream?.getTracks().forEach(t=>t.stop())
  stream=null
}
modal.addEventListener('close',stopCamera)
window.addEventListener('pagehide',stopCamera)
$('tips').onclick=()=>show('Photo tips','<ol><li>Spread items out on a plain surface. Leave a little space between them.</li><li>Use even daylight and keep the entire object in frame.</li><li>Take a second photo for small or hidden items. You can also draw a crop with “Add missed item”.</li></ol>')
$('how').onclick=()=>show('How EcoSort works','<p>EcoSort is an environmental science simulation. It shows how sorting at the source can keep food and other contaminants out of dry recycling.</p><h3>Find objects</h3><p>EcoSort separates isolated objects on plain backgrounds and uses a detector for harder scenes. Deep scan checks the full image and four overlapping areas for small objects. Nearby duplicates are merged.</p><h3>Check each crop</h3><p>A second model compares two views of each item with different descriptions. Select a number to see the result, change the material or download the crop.</p><h3>Decide where it goes</h3><p>Suggestions use general sorting rules. A photo may hide coatings, dirt or the type of plastic. Check unclear items and local collection rules.</p><h3>Privacy and downloads</h3><p>Photos are processed in this tab. The app fetches model files from Hugging Face and code from jsDelivr. '+pendingText+' The sample uses preset labels until you scan it.</p>')

function makeCanvas(w,h){
  const c=document.createElement('canvas')
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h))
  return c
}
function crop(box,limit=Infinity){
  const [x,y,w,h]=pixels(box,photo.width,photo.height),scale=Math.min(1,limit/Math.max(w,h))
  const c=makeCanvas(w*scale,h*scale)
  c.getContext('2d').drawImage(photo,x,y,w,h,0,0,c.width,c.height)
  return c
}
function save(blob,name){
  if(!blob){say('Could not prepare that download.');return}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),20000)
}
function download(i){
  const r=results[i]
  crop(r.box).toBlob(blob=>save(blob,'EcoSort-'+(i+1)+'-'+materials[r.id].name.replaceAll(' ','-')+'.png'))
}
function property(m){
  if(m.stream==='review')return 'Material unconfirmed'
  const route={dry:'Recyclable when clean',wet:'Food or garden waste',other:'Outside dry recycling',special:'Check specialist recovery'}
  return (m.bio?'Biodegradable':'Non-biodegradable')+' · '+route[m.stream]
}
const route=m=>'<span class="stream '+m.stream+'">'+icon(streams[m.stream][1])+streams[m.stream][0]+'</span>'
const materialOptions=id=>materials.map(m=>'<option value="'+m.id+'" '+(m.id===id?'selected':'')+'>'+m.name+'</option>').join('')
$('export').onclick=()=>{
  const table=[['Item','Name','Route','Biodegradable','Method','Left px','Top px','Width px','Height px','Guidance','Other possible matches']]
  results.forEach((r,i)=>{
    const m=materials[r.id]
    table.push([i+1,m.name,streams[m.stream][0],m.bio===null?'Unknown':m.bio?'Yes':'No',r.method,...pixels(r.box,photo.width,photo.height),m.tip,r.options.map(id=>materials[id].name).join(' / ')])
  })
  const csv=table.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n')
  save(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}),'EcoSort-'+(example?'sample':'results')+'.csv')
}
function position(el,[l,t,r,b]){
  Object.assign(el.style,{left:l*100+'%',top:t*100+'%',width:(r-l)*100+'%',height:(b-t)*100+'%'})
}
function highlight(i){
  if(highlighted===i)return
  const boxes=$('boxes').children
  boxes[highlighted]?.classList.remove('active')
  boxes[i]?.classList.add('active')
  highlighted=i
}
function describe(r){
  if(busy&&r.pending)return 'Checking item…'
  if(r.id===unknown&&r.options.length)return 'Possible '+materials[r.options[0]].name.toLowerCase()
  return materials[r.id].name
}
function drawBoxes(parent,dialog=false){
  while(parent.children.length>results.length)parent.lastElementChild.remove()
  results.forEach((r,i)=>{
    let box=parent.children[i]
    if(!box){
      box=document.createElement('button')
      box.className='region'
      box.innerHTML='<span>'+(i+1)+'</span>'
      box.onclick=()=>{
        if(dialog)modal.close()
        openRow(i,true)
      }
      parent.append(box)
    }
    const geometry=r.box.join(',')
    if(box.dataset.geometry!==geometry){
      position(box,r.box)
      box.dataset.geometry=geometry
    }
    const label='Item '+(i+1)+', '+describe(r)
    if(box.getAttribute('aria-label')!==label) box.setAttribute('aria-label',label)
    box.classList.toggle('active',!dialog&&selected===i)
  })
  if(!dialog)highlighted=selected
}
function openRow(i,move=false){
  selected=selected===i&&!move?-1:i
  render()
  const btn=$('item'+i)
  btn?.focus({preventScroll:true})
  if(move)btn?.scrollIntoView({block:'nearest'})
}
function relabel(i,id){
  results[i]={...results[i],id,method:'Manually selected',options:[]}
  record()
  render()
  $('material')?.focus({preventScroll:true})
  say('Updated item '+(i+1)+' to '+materials[id].name+'.')
}
function render(){
  drawBoxes($('boxes'))
  $('boxes').hidden=!$('outlines').checked
  $('count').textContent=results.length
  $('export').disabled=!results.length||busy
  $('viewer').hidden=!ready
  $('welcome').hidden=ready
  $('add').hidden=!ready
  $('add').disabled=busy||!ready
  $('expand').disabled=!ready
  $('try').disabled=!ready
  $('rescan').disabled=!ready
  $('demoNote').hidden=!ready||!example
  $('ownNote').hidden=!ready||example||busy
  $('scanBar').hidden=!ready||example||busy
  $('stop').hidden=!busy
  $('progress').hidden=!busy
  const list=$('results')
  if(!results.length){
    const message=busy?'':ready?'No items here yet. Draw a crop or choose a new photo.':'Upload a photo to start sorting.'
    if(list.firstElementChild?.className!=='empty'||list.textContent!==message)
      list.innerHTML=message?'<p class="empty">'+message+'</p>':''
    return
  }
  if(list.firstElementChild?.className==='empty')list.replaceChildren()
  while(list.children.length>results.length)list.lastElementChild.remove()
  results.forEach((r,i)=>{
    const m=materials[r.id]
    let entry=list.children[i]
    if(!entry){
      entry=document.createElement('article')
      entry.className='entry'
      entry.innerHTML='<button class="itemHead" id="item'+i+'" aria-expanded="false" aria-controls="details'+i+'"><span class="thumb"><span class="marker">'+(i+1)+'</span></span><span class="itemText"></span>'+icon('down')+'</button><div class="detail" hidden id="details'+i+'"></div>'
      const head=entry.firstElementChild
      head.onclick=()=>openRow(i)
      head.onmouseenter=()=>highlight(i)
      head.onmouseleave=()=>highlight(selected)
      list.append(entry)
    }
    const head=entry.firstElementChild,detail=entry.lastElementChild
    const geometry=photoRevision+':'+r.box.join(',')
    if(entry.dataset.geometry!==geometry){
      const thumb=crop(pad(r.box,.03),200)
      thumb.setAttribute('aria-hidden','true')
      head.querySelector('.thumb canvas')?.remove()
      head.querySelector('.thumb').prepend(thumb)
      entry.dataset.geometry=geometry
    }
    const title=describe(r)
    if(entry.dataset.material!==title){
      head.querySelector('.itemText').innerHTML='<span class="itemName">'+title+'</span>'+(busy&&r.pending?'<span class="pending">Recognition in progress</span>':route(m))
      entry.dataset.material=title
    }
    const expanded=selected===i
    head.setAttribute('aria-expanded',String(expanded))
    detail.hidden=!expanded
    // Only the open row owns the interactive detail controls.
    if(!expanded){
      if(detail.hasChildNodes())detail.replaceChildren()
      delete detail.dataset.signature
      return
    }
    const signature=JSON.stringify([r.id,r.method,r.options,busy,r.pending])
    if(detail.dataset.signature===signature)return
    detail.dataset.signature=signature
    if(busy&&r.pending){detail.textContent='Waiting for the material check.';return}
    detail.innerHTML='<p class="method">'+r.method+'</p><p>'+m.tip+'</p><div class="properties">'+property(m)+'</div>'
    if(r.options.length){
      const opts=document.createElement('div')
      opts.className='choice'
      opts.textContent='Possible matches'
      for(const id of r.options){
        const b=document.createElement('button')
        b.textContent=materials[id].name
        b.disabled=busy
        b.onclick=()=>relabel(i,id)
        opts.append(b)
      }
      detail.append(opts)
    }
    detail.insertAdjacentHTML('beforeend','<label for="material">Confirm or correct item</label><select id="material">'+materialOptions(r.id)+'</select><div class="rowActions"><button class="plain" id="edit">'+icon('crop')+'Edit crop</button><button class="plain" id="save">'+icon('download')+'Save crop</button><button class="plain danger" id="remove">Remove</button></div>')
    detail.querySelector('#material').disabled=detail.querySelector('#edit').disabled=detail.querySelector('#remove').disabled=busy
    detail.querySelector('#material').onchange=e=>relabel(i,Number(e.target.value))
    detail.querySelector('#edit').onclick=()=>editor(i)
    detail.querySelector('#save').onclick=()=>download(i)
    detail.querySelector('#remove').onclick=()=>{
      const [removed]=results.splice(i,1)
      selected=-1
      record();render()
      ;($('item'+Math.min(i,results.length-1))||$('add')).focus({preventScroll:true})
      say(materials[removed.id].name+' removed.')
    }
  })
}
$('outlines').onchange=()=>$('boxes').hidden=!$('outlines').checked
$('expand').onclick=()=>{
  show('Photo preview','<div class="picture" id="large"><div id="boxesBig"></div></div>','wide')
  $('large').style.maxWidth=72*photo.width/photo.height+'vh'
  $('large').prepend(crop(whole,1600))
  drawBoxes($('boxesBig'),true)
  $('boxesBig').hidden=!$('outlines').checked
}
$('add').onclick=()=>editor(-1)
function editor(i){
  const r=results[i],box=[...(r?.box||[.25,.25,.75,.75])]
  show(r?'Edit item '+(i+1):'Add missed item',
    '<p>Draw around one object or adjust the edges below.</p><div id="drawing"><div></div></div><div id="sliders"></div><label class="editLabel" for="manual">Choose an item or let EcoSort check the crop</label><select id="manual">'+materialOptions(r?.id??unknown)+'</select><div class="foot"><button class="secondary" id="identify">'+icon('scan')+'Scan crop</button><button class="primary" id="apply">Apply crop</button></div>','editor')
  const frame=$('drawing')
  frame.style.maxWidth=40*photo.width/photo.height+'vh'
  frame.prepend(crop(whole,1100))
  const inputs=['Left','Top','Right','Bottom'].map((name,k)=>{
    const label=document.createElement('label')
    label.innerHTML='<span>'+name+'</span><input type="range" min="0" max="1000" step="1">'
    const input=label.lastElementChild
    input.oninput=()=>{
      const v=Number(input.value)/1000
      box[k]=k<2?Math.min(v,box[k+2]-.025):Math.max(v,box[k-2]+.025)
      update()
    }
    $('sliders').append(label)
    return input
  })
  function update(){
    position(frame.lastElementChild,box)
    inputs.forEach((input,k)=>{
      input.value=Math.round(box[k]*1000)
      input.setAttribute('aria-valuetext',Math.round(box[k]*100)+' percent')
    })
  }
  function point(e){
    const rect=frame.getBoundingClientRect()
    return [clamp((e.clientX-rect.left)/rect.width),clamp((e.clientY-rect.top)/rect.height)]
  }
  let start
  frame.onpointerdown=e=>{
    e.preventDefault()
    frame.setPointerCapture(e.pointerId)
    start=point(e)
  }
  frame.onpointermove=e=>{
    if(!start)return
    const [x,y]=point(e),[sx,sy]=start
    if(Math.abs(sx-x)<.025||Math.abs(sy-y)<.025)return
    box.splice(0,4,Math.min(sx,x),Math.min(sy,y),Math.max(sx,x),Math.max(sy,y))
    update()
  }
  frame.onpointerup=frame.onpointercancel=()=>start=null
  update()
  $('apply').onclick=()=>{
    const id=Number($('manual').value)
    const recordIndex=r?i:results.length
    results[recordIndex]={box,id,options:[],method:id===unknown?'Needs review':'Manually selected'}
    modal.close();record();openRow(recordIndex,true)
  }
  $('identify').onclick=()=>{
    modal.close()
    requestScan(box,i)
  }
}

function notice(text=''){
  $('notice').hidden=!text
  $('status').textContent=text
}
function abort(){
  serial++
  clearTimeout(timeout)
  if(busy){worker?.terminate();worker=null}
  busy=false
}
function requestScan(box=null,index=-1){
  if(busy||!ready)return
  if(!hasStarted){
    show('Start image recognition?','<p>'+pendingText+'</p><p>Your photo stays on this device. To skip model downloads, you can skip AI and label the crops yourself.</p><div class="foot"><button class="secondary" id="noAI">Sort manually</button><button class="primary" id="runAI">'+icon('scan')+'Start scan</button></div>')
    $('noAI').onclick=()=>{
      modal.close()
      if(box){
        selected=index<0?results.length:index
        results[selected]=unverified({box,label:''})
        record();render()
      }else if(!example){
        notice('Select each region to add a material. Use “Scan again” to try AI.')
      }
    }
    $('runAI').onclick=()=>{modal.close();hasStarted=true;runScan(box,index)}
  }else runScan(box,index)
}
function findSegments(){
  if(segmentCache)return segmentCache
  const reduced=crop(whole,480)
  return segmentCache=silhouettes(reduced.getContext('2d').getImageData(0,0,reduced.width,reduced.height))
}
async function runScan(manualBox,index){
  const job=++serial
  const old={results,example,selected,id:scanId}
  const segments=manualBox?[]:findSegments()
  let fallback=manualBox?[unverified({box:manualBox,label:''})]:merge([],segments).map(unverified)
  if(!manualBox){
    if(example)scanId++
    example=false
    results=fallback.map(r=>({...r,pending:true}))
    selected=-1
  }
  busy=true
  notice('Starting recognition…')
  render()
  function finish(items,message){
    if(job!==serial)return
    clearTimeout(timeout)
    busy=false
    if(manualBox){
      selected=index<0?results.length:index
      results[selected]=items[0]
    }else results=items
    notice(message)
    record();render()
  }
  function failed(){
    if(job!==serial)return
    worker?.terminate();worker=null
    finish(fallback,'Recognition stopped. Choose materials manually or try again in a recent browser with internet access.')
  }
  function watchdog(){clearTimeout(timeout);timeout=setTimeout(failed,300000)}
  $('stop').onclick=()=>{
    abort()
    results=old.results;example=old.example;selected=old.selected;scanId=old.id
    notice(example?'':'Scan cancelled. Choose materials by hand or try again.')
    render()
  }
  watchdog()
  try{
    worker??=new Worker(new URL('./scanner.mjs',import.meta.url),{type:'module'})
    worker.onerror=failed
    worker.onmessage=({data})=>{
      if(job!==serial||!busy)return
      watchdog()
      if(data.type==='progress')notice(data.text)
      else if(data.type==='regions'&&!manualBox){
        results=data.results;fallback=results.map(({pending,...r})=>r)
        if(selected>=results.length)selected=-1
        render()
      }else if(data.type==='done'){
        finish(data.results,data.warnings.join(' ')||(data.results.some(r=>materials[r.id].stream==='review')?'Open items marked “Check material” to confirm them.':''))
      }else if(data.type==='failed')failed()
    }
    // Copy asynchronously when supported. Keep the main canvas GPU-friendly.
    let bitmap
    try{if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(photo)}catch{}
    if(job!==serial||!busy){bitmap?.close();return}
    if(bitmap)worker.postMessage({bitmap,manualBox,deep:$('deep').checked,segments},[bitmap])
    else{
      const image=ctx.getImageData(0,0,photo.width,photo.height)
      worker.postMessage({image,manualBox,deep:$('deep').checked,segments},[image.data.buffer])
    }
  }catch(e){failed()}
}
function changeImage(source,w,h,name,sample=false){
  abort()
  scanId++
  photoRevision++
  segmentCache=null
  ready=true
  const ratio=Math.min(1,2560/Math.max(w,h))
  photo.width=Math.max(1,Math.round(w*ratio));photo.height=Math.max(1,Math.round(h*ratio))
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,photo.width,photo.height)
  ctx.drawImage(source,0,0,photo.width,photo.height)
  $('picture').style.maxWidth='min(100%,'+(68*w/h)+'vh)'
  $('filename').textContent=name
  photo.setAttribute('aria-label',sample?'Bottle, can, peel and cardboard on a tabletop':'Selected photo')
  example=sample
  selected=-1
  results=sample?sampleItems():merge([],findSegments()).map(unverified)
  $('outlines').checked=true
  notice()
  render()
  if(!sample)requestScan()
}
async function loadSample(){
  abort()
  const current=serial,img=new Image()
  img.src='./assets/sample.webp'
  try{
    await img.decode()
    if(current===serial)changeImage(img,img.naturalWidth,img.naturalHeight,'Sample photo',true)
  }catch(e){if(current===serial){notice('Sample unavailable. Upload a photo to begin.');$('demoNote').hidden=true}}
}
async function loadFile(file){
  if(!file)return
  if(!file.type.startsWith('image/'))return say('Choose a photo such as a JPEG, PNG or WebP.')
  if(file.size>25*1024*1024)return say('Choose a photo smaller than 25 MB.')
  const img=new Image(),url=URL.createObjectURL(file)
  const current=++fileId
  try{
    img.src=url
    await img.decode()
    if(current!==fileId)return
    if(!img.naturalWidth||!img.naturalHeight)throw Error('Invalid image')
    changeImage(img,img.naturalWidth,img.naturalHeight,file.name)
  }catch(e){say('This photo could not be opened. Try a JPEG, PNG or WebP.')}
  finally{URL.revokeObjectURL(url)}
}
let fileId=0
$('try').onclick=$('rescan').onclick=()=>requestScan()
$('restore').onclick=()=>{fileId++;loadSample()}
$('upload').onclick=()=>$('file').click()
for(const id of ['file','capture'])$(id).onchange=e=>{
  const file=e.target.files[0]
  e.target.value=''
  loadFile(file)
}
const drop=$('drop')
drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')}
drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('drag')}
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');loadFile(e.dataTransfer.files[0])}
document.addEventListener('paste',e=>{
  if(modal.open||$('scanner').hidden)return
  const file=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'))
  if(file)loadFile(file)
})
$('camera').onclick=async()=>{
  if(!navigator.mediaDevices?.getUserMedia){$('capture').click();return}
  show('Take photo','<video playsinline muted autoplay id="video"></video><p id="camStatus">Allow camera access to take a photo.</p><div class="foot"><button id="other" class="secondary">Choose photo</button><button id="snap" disabled class="primary">'+icon('camera')+'Capture</button></div>')
  const video=$('video')
  $('other').onclick=()=>{modal.close();$('capture').click()}
  try{
    const device=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}})
    if(!modal.open||video!==$('video')){device.getTracks().forEach(t=>t.stop());return}
    stream=device
    video.srcObject=stream
    await video.play()
    if(video!==$('video'))return
    $('camStatus').textContent='Keep the objects apart and hold the camera steady.'
    $('snap').disabled=false
    $('snap').onclick=()=>{
      const w=video.videoWidth,h=video.videoHeight
      if(!w||!h)return
      const frame=makeCanvas(w,h)
      frame.getContext('2d').drawImage(video,0,0)
      stopCamera();modal.close()
      changeImage(frame,w,h,'Camera photo')
    }
  }catch(e){
    if(video!==$('video'))return
    stopCamera()
    video.hidden=true
    $('snap').hidden=true
    $('camStatus').textContent='Camera unavailable. Allow access in your browser or choose a saved photo.'
  }
}
function record(){
  if(example)return
  history=history.filter(h=>h.id!==scanId)
  if(results.length)history.unshift({id:scanId,title:'Photo scan',rows:results.map(r=>({id:r.id,method:r.method}))})
  renderHistory()
}
function renderHistory(){
  const rows=history.flatMap(h=>h.rows).map(row=>materials[row.id])
  const sorted=rows.filter(m=>m.stream!=='review')
  const stats=[['Items sorted',sorted.length],['Biodegradable',sorted.filter(m=>m.bio).length],['Dry recycling',sorted.filter(m=>m.stream==='dry').length],['Residual or special',sorted.filter(m=>['other','special'].includes(m.stream)).length],['To review',rows.length-sorted.length]]
  $('historyCount').textContent=rows.length+' items · '+(rows.length-sorted.length)+' to review'
  $('stats').innerHTML=stats.slice(0,4).map(([name,n])=>'<div><span>'+name+'</span><strong>'+n+'</strong></div>').join('')
  $('log').innerHTML=history.map((h,i)=>'<section class="group"><h3>'+h.title+' '+(history.length-i)+'</h3>'+h.rows.map(r=>{
    const m=materials[r.id]
    return '<div class="logrow"><strong>'+m.name+'</strong>'+route(m)+'<span>'+r.method+'</span></div>'
  }).join('')+'</section>').join('')||'<div class="group empty">No scans in this session. Sample labels are excluded.<br><a class="plain" href="#scanner">Open scanner</a></div>'
}
$('reset').onclick=()=>{
  show('Reset this session?','<p>This clears the current photo and all items recorded in this tab.</p><div class="foot"><button class="secondary" id="cancelReset">Cancel</button><button class="primary" id="doReset">Reset session</button></div>')
  $('cancelReset').onclick=()=>modal.close()
  $('doReset').onclick=()=>{modal.close();fileId++;abort();history=[];results=[];ready=false;example=true;selected=-1;photo.width=1;segmentCache=null;notice();renderHistory();render();location.hash='lab'}
}
let nextManual=-1
function renderGuide(){
  const q=$('search').value.trim().toLowerCase()
  const list=materials.filter(m=>m.id!==unknown&&[m.name,m.query,m.check,streams[m.stream][0]].join(' ').toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name))
  $('guideList').innerHTML=list.length?'<div class="group">'+list.map(m=>
    '<details><summary class="guideHead"><strong>'+m.name+'</strong>'+route(m)+icon('down')+'</summary><div class="detail"><p>'+m.tip+'</p><div class="properties">'+property(m)+'</div>'+(m.stream!=='review'?'<button class="plain" data-record="'+m.id+'">'+icon('plus')+'Log this item</button>':'')+'</div></details>').join('')+'</div>':'<p class="empty">No match. Try a material such as paper or glass.</p>'
}
$('guideList').onclick=e=>{
  const btn=e.target.closest('[data-record]')
  if(!btn)return
  const id=Number(btn.dataset.record)
  history.unshift({id:nextManual--,title:'Manual entry',rows:[{id,method:'Manual'}]})
  renderHistory();say(materials[id].name+' added to history.')
}
$('search').oninput=renderGuide
$('guide').ontoggle=()=>{if($('guide').open)renderGuide()}
$('sample').onclick=()=>{fileId++;loadSample()}
renderHistory()
render()
