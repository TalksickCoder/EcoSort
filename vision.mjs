import {classes,materials,unknown,lookup,prompts} from './materials.mjs'

export const whole=[0,0,1,1]
export const clamp=x=>Math.max(0,Math.min(1,x))
export const area=([l,t,r,b])=>Math.max(0,r-l)*Math.max(0,b-t)
export function pixels([l,t,r,b],w,h) {
  const x=Math.max(0,Math.floor(l*w)),y=Math.max(0,Math.floor(t*h))
  return [x,y,Math.max(1,Math.min(w,Math.ceil(r*w))-x),Math.max(1,Math.min(h,Math.ceil(b*h))-y)]
}
export function pad([l,t,r,b],amount=.05){
  const x=(r-l)*amount,y=(b-t)*amount
  return [l-x,t-y,r+x,b+y].map(clamp)
}
export function overlap(a,b){
  const i=area([Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])])
  return {iou:i/(area(a)+area(b)-i||1),cover:i/(Math.min(area(a),area(b))||1)}
}
export function project(pred,w,h,tile=whole){
  const {xmin,ymin,xmax,ymax}=pred.box
  const local=[xmin/w,ymin/h,xmax/w,ymax/h].map(clamp)
  if(!local.every(Number.isFinite)||!Number.isFinite(pred.score)||area(local)<.0018)return null
  if(tile!==whole&&local.some((v,i)=>i<2 ? v<.012&&tile[i]>0 : v>.988&&tile[i]<1))return null
  const box=local.map((v,i)=>tile[i%2]+v*(tile[2+i%2]-tile[i%2]))
  return {box,label:pred.label,score:pred.score}
}
export function merge(detections,segments=[]){
  // Suppress nearby repeated detections, never collapse two objects merely because their labels match.
  const found=[]
  for (const d of detections.filter(Boolean).sort((a,b)=>b.score-a.score)){
    if(d.score<.075||!lookup(d.label).length) continue
    if(found.some(f=>{
      const {iou,cover}=overlap(d.box,f.box)
      return iou>.45||cover>.82&&(iou>.23||d.label===f.label)
    }))continue
    found.push(d)
  }
  const separate=found.filter(f=>!found.some(g=>g!==f&&area(f.box)>area(g.box)*3&&
    found.filter(h=>h!==f&&area(h.box)*2.5<area(f.box)&&overlap(h.box,f.box).cover>.8).length>=2))
  // On a plain background a missed isolated silhouette can still be checked by CLIP.
  for (const box of segments){
    if(!separate.some(d=>{const o=overlap(d.box,box);return o.iou>.24||o.cover>.62}))
      separate.push({box,label:'',score:0})
  }
  const best=separate.slice(0,16)
  if(!best.length)best.push({box:whole,label:'',score:0})
  return best.sort((a,b)=>Math.round((a.box[1]+a.box[3])*2.5)-Math.round((b.box[1]+b.box[3])*2.5)||a.box[0]-b.box[0])
}
function rank(rows,k) {
  return rows.map(r=>({id:prompts[k].indexOf(r.label),score:r.score}))
    .filter(x=>x.id>=0&&Number.isFinite(x.score)).sort((a,b)=>b.score-a.score)
}
export function resolve(region,first=[],second=[]){
  const a=rank(first,0),b=rank(second,1),hint=lookup(region.label)
  const scores=new Map()
  for(const row of [...a,...b])scores.set(row.id,(scores.get(row.id)||0)+row.score/2)
  const ordered=[...scores].sort((x,y)=>y[1]-x[1])
  const [id,weight]=ordered[0]||[unknown,0],next=ordered[1]?.[1]||0
  const eligible=id<classes.length
  const same=a[0]?.id===id&&b[0]?.id===id
  const agrees=hint.includes(id)
  const strong=weight>.25&&weight>next*1.45
  const protectedId=hint.find(i=>[23,24].includes(i))
  const conflict=hint.length&&!agrees&&region.score>=.12
  let pick=unknown,method='Needs review'
  if(protectedId!=null&&region.score>=.1) pick=protectedId
  else if(eligible&&!conflict&&same&&(strong||agrees&&weight>.13&&weight>next*1.22)) {
    pick=id
    method=materials[id].stream==='review'?'Check material':'AI suggestion'
  } else if(eligible&&same&&materials[id].stream==='review'&&weight>.13)pick=id
  // Let an independent detector break a close vote only when both views support the class.
  if(pick===unknown&&eligible&&agrees&&region.score>=.18&&weight>.23&&weight>next*1.3&&
    [a,b].every(rows=>rows.slice(0,2).some(r=>r.id===id&&r.score>=.12))){
    pick=id
    method='AI suggestion'
  }
  if(!eligible&&same)return {id:unknown,method:'Try a clearer crop',options:[],box:region.box}
  const candidates=ordered.filter(([i,s])=>i<classes.length&&s>=.06).map(([i])=>i)
  const options=[...new Set([...candidates,...hint])].filter(i=>i!==pick).slice(0,3)
  return {id:pick,method,options,box:region.box}
}
export function unverified(region) {
  const ids=lookup(region.label)
  const id=ids.length===1&&materials[ids[0]].stream==='review'?ids[0]:unknown
  return {id,method:'Needs review',options:ids.filter(i=>i!==id),box:region.box}
}

// A conservative fallback for spaced objects on a plain surface. No material is inferred from colour.
export function silhouettes({data,width:w,height:h}){
  if(w<24||h<24)return []
  const border=[[],[],[]],median=a=>a.sort((a,b)=>a-b)[a.length>>1]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(x>2&&x<w-3&&y>2&&y<h-3)continue
    const i=(y*w+x)*4
    for(let c=0;c<3;c++) border[c].push(data[i+c])
  }
  const bg=border.map(median)
  function distance(r,g,b){
    r-=bg[0];g-=bg[1];b-=bg[2]
    const delta=(r+g+b)/3
    return Math.max(Math.abs(delta)*.68,Math.max(r,g,b)-Math.min(r,g,b))
  }
  let misses=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(x>2&&x<w-3&&y>2&&y<h-3)continue
    const i=(y*w+x)*4
    if(distance(data[i],data[i+1],data[i+2])>23)misses++
  }
  if(misses>border[0].length*.22)return []
  const mask=new Uint8Array(w*h),mark=new Uint8Array(w*h)
  for(let k=0;k<mask.length;k++)mask[k]=+(distance(data[k*4],data[k*4+1],data[k*4+2])>27)
  for(let i=w+1;i<mask.length-w-1;i++){
    if(i%w===0||i%w===w-1)continue
    let n=0
    for(let j=-w;j<=w;j+=w)n+=mask[i+j-1]+mask[i+j]+mask[i+j+1]
    mark[i]=+(n>=4)
  }
  const stack=new Int32Array(w*h),boxes=[],neighbors=[-1,1,-w,w,-w-1,-w+1,w-1,w+1]
  for(let start=0;start<mark.length;start++){
    if(!mark[start])continue
    let l=w,r=0,t=h,b=0,n=0,count=1
    mark[start]=0;stack[0]=start
    while(count){
      const i=stack[--count],x=i%w,y=(i/w)|0
      n++;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
      for(let k=0;k<neighbors.length;k++){
        const j=i+neighbors[k]
        if(mark[j]){mark[j]=0;stack[count++]=j}
      }
    }
    const box=[l/w,t/h,(r+1)/w,(b+1)/h]
    if(n<w*h*.006||area(box)<.014||area(box)>.83||n/((r-l+1)*(b-t+1))<.13)continue
    boxes.push(pad(box,.045))
  }
  return boxes.sort((a,b)=>area(b)-area(a)).slice(0,12)
}
