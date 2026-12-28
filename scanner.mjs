import {queries,prompts,unknown} from './materials.mjs'
import {project,merge,whole,pixels,pad,resolve,unverified,overlap,area} from './vision.mjs'

const modelNames={detector:'Xenova/owlvit-base-patch32',classifier:'Xenova/clip-vit-base-patch16'}
const tasks={detector:'zero-shot-object-detection',classifier:'zero-shot-image-classification'}
const cache={}
let runtime
async function load(name,notify){
  if(cache[name])return cache[name]
  if(!runtime){
    runtime=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js')
    runtime.env.allowLocalModels=false
    runtime.env.backends.onnx.wasm.numThreads=1
  }
  let last=-1
  const options={dtype:'q8',device:'wasm',
    progress_callback:p=>{
      if(p.status==='progress'&&p.file.endsWith('.onnx')&&Number.isFinite(p.progress)){
        let percent=Math.floor(p.progress)
        if(percent!==last)notify('Loading '+(name==='detector'?'object detector':p.file.includes('text')?'material descriptions':'material classifier')+' · '+percent+'%')
        last=percent
      }
    }
  }
  if(name==='classifier')return cache[name]=await prepareClassifier(options,notify)
  return cache[name]=await runtime.pipeline(tasks[name],modelNames[name],options)
}
// Reuse the two sets of label vectors for every crop in this session.
async function prepareClassifier(options,notify){
  const name=modelNames.classifier
  const tokenizer=await runtime.AutoTokenizer.from_pretrained(name)
  const text=await runtime.CLIPTextModelWithProjection.from_pretrained(name,options)
  const vectors=new Map()
  try{
    for(const [pass,labels] of prompts.entries()){
      notify('Preparing material descriptions · '+(pass+1)+' of 2')
      const strings=labels.map(label=>'a photo of '+label+'.')
      const tokenized=tokenizer(strings,{padding:true,truncation:true})
      const {text_embeds}=await text(tokenized)
      const matrix=text_embeds.normalize(2,-1)
      vectors.set(labels,Float32Array.from(matrix.data))
    }
  }finally{await text.dispose()}
  const processor=await runtime.AutoProcessor.from_pretrained(name)
  const vision=await runtime.CLIPVisionModelWithProjection.from_pretrained(name,options)
  let previous,vector
  return async (img,labels)=>{
    if(previous!==img){
    const {image_embeds}=await vision(await processor(img))
      vector=image_embeds.normalize(2,-1).data
      previous=img
    }
    const base=vectors.get(labels)
    if(vector.length*labels.length!==base.length)throw Error('Incompatible model output')
    const logits=labels.map((_,i)=>{
      let sum=0
      for(let j=0;j<vector.length;j++)sum+=vector[j]*base[i*vector.length+j]
      return sum*100
    })
    const max=Math.max(...logits),weights=logits.map(v=>Math.exp(v-max))
    const total=weights.reduce((a,b)=>a+b,0)
    return labels.map((label,i)=>({label,score:weights[i]/total}))
  }
}
function separated(segments){
  return segments.length>=1&&segments.length<=10&&segments.every((box,i)=>
    area(box)>.014&&(segments.length>1||area(box)>.08&&area(box)<.78)&&segments.every((other,j)=>i===j||overlap(box,other).cover<.32))
}
function input(source,box,square){
  const [x,y,w,h]=pixels(box,source.width,source.height)
  const ratio=Math.min(1,(square?448:1200)/Math.max(w,h))
  const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio))
  const side=Math.max(width,height)
  const frame=new OffscreenCanvas(square?side:width,square?side:height)
  const ctx=frame.getContext('2d')
  ctx.fillStyle='#dfdfdf'
  ctx.fillRect(0,0,frame.width,frame.height)
  ctx.drawImage(source,x,y,w,h,(frame.width-width)/2,(frame.height-height)/2,width,height)
  const img=ctx.getImageData(0,0,frame.width,frame.height)
  return new runtime.RawImage(img.data,img.width,img.height,4).rgb()
}
const pending=r=>({...unverified(r),pending:true})
export async function scan({source,segments=[],deep=false,manualBox},post,loader=load,prepare=input){
  const notify=text=>post({type:'progress',text})
  const warnings=[]
  let regions
  if(manualBox)regions=[{box:manualBox,label:'',score:0}]
  else if(!deep&&separated(segments))regions=merge([],segments)
  else{
    const detections=[]
    try{
      notify('Loading the object detector…')
      const detector=await loader('detector',notify)
      const views=[whole]
      if(deep)for(const top of [0,.37])for(const left of [0,.37])views.push([left,top,left+.63,top+.63])
      for(const [i,tile] of views.entries()){
        notify(i?'Checking smaller items · '+i+' of 4':'Locating items…')
        const img=prepare(source,tile,false)
        const predictions=await detector(img,queries,{threshold:.075,top_k:80})
        detections.push(...predictions.map(d=>project(d,img.width,img.height,tile)).filter(Boolean))
        if(deep)post({type:'regions',results:merge(detections,segments).map(pending)})
      }
    }catch(e){
      console.warn('Object detector unavailable',e)
      warnings.push('Object detection was limited. Check the crop boundaries.')
    }
    regions=merge(detections,segments)
    if(regions.length===16)warnings.push('Showing up to 16 regions. Add any missed items.')
  }
  let results=regions.map(pending)
  post({type:'regions',results})
  try{
    notify('Loading the material classifier…')
    const classifier=await loader('classifier',notify)
    for(let i=0;i<regions.length;i++){
      const region=regions[i]
      notify('Checking item '+(i+1)+' of '+regions.length+'…')
      // A tight view and a wider view use independently worded prompt sets.
      const tight=pad(region.box,.015),wide=pad(region.box,.115)
      const first=prepare(source,tight,true)
      const a=await classifier(first,prompts[0])
      const b=await classifier(tight.every((n,j)=>n===wide[j])?first:prepare(source,wide,true),prompts[1])
      results[i]=resolve(region,a,b)
      post({type:'regions',results})
    }
  }catch(e){
    console.warn('Classifier unavailable',e)
    warnings.push('Some items could not be checked. Select a material or retry with internet access.')
  }
  if(warnings.length===2&&results.every(r=>r.id===unknown)&&!manualBox){
    warnings.splice(0,warnings.length,'AI unavailable. Check your connection and retry, or label the regions manually.')
  }
  post({type:'done',results:results.map(({pending,...r})=>r),warnings})
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=async({data})=>{
    try{
      const image=data.bitmap||data.image
      const source=new OffscreenCanvas(image.width,image.height)
      const ctx=source.getContext('2d')
      if(data.bitmap){
        try{ctx.drawImage(data.bitmap,0,0)}finally{data.bitmap.close()}
      }else ctx.putImageData(image,0,0)
      await scan({...data,source},message=>postMessage(message))
    }catch(e){postMessage({type:'failed'})}
  }
}
