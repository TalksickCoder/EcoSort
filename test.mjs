import test from 'node:test'
import assert from 'node:assert/strict'
import {merge,resolve,whole,pixels,project,silhouettes,pad} from './vision.mjs'
import {materials,unknown,prompts,classes,queries} from './materials.mjs'
import {scan} from './scanner.mjs'
const prediction=(label,xmin,ymin,xmax,ymax,score=.31)=>({label,box:{xmin,ymin,xmax,ymax},score})
const item=(i,k,score=.72)=>({label:prompts[k][i],score})
test('two bottles survive while duplicate labels and clipped boxes are suppressed',()=>{
  const d=[prediction('bottle',-5,1,28,72),prediction('plastic water bottle',0,2,29,72),prediction('bottle',62,3,99,60)]
  const regions=merge(d.map(p=>project(p,100,100)))
  assert.equal(regions.length,2)
  assert.equal(regions[0].box[0],0)
  assert.equal(project(d[0],100,100,[.37,0,1,.63]),null)
})
test('tile coordinates map back to original photo, small offscreen boxes rejected',()=>{
  const b=project(prediction('can',10,10,60,80),100,100,[.5,.5,1,1]).box
  assert.deepEqual(b,[.55,.55,.8,.9])
  assert.equal(project(prediction('can',-5,1,0,80),100,100),null)
  assert.deepEqual(pixels(pad(whole),640,480),[0,0,640,480])
})
test('chair and ambiguous labels are never automatically recycled as cans',()=>{
  const a=resolve({box:whole,label:'chair',score:.18},[item(1,0)],[item(1,1)])
  assert.equal(materials[a.id].name,'Chair')
  assert.equal(materials[a.id].stream,'review')
  const b=resolve({box:whole,label:'can',score:.3},[item(23,0)],[item(23,1)])
  assert.equal(materials[b.id].stream,'review')
})
test('disagreement requests review with alternatives',()=>{
  const r=resolve({box:whole,label:'bottle',score:.33},[item(0,0)],[item(4,1)])
  assert.equal(r.id,unknown)
  assert.deepEqual(r.options,[0,4])
  assert.equal(resolve({box:whole,label:'',score:0},[item(classes.length,0)],[item(classes.length,1)]).id,unknown)
})
test('separate regions even when offline, and no regions from a blank photo',()=>{
  const data=new Uint8ClampedArray(120*100*4).fill(255)
  const image={data,width:120,height:100}
  assert.equal(silhouettes(image).length,0)
  for(const x of [10,45,80])for(let y=10;y<80;y++)for(let i=x;i<x+24;i++)data[(y*120+i)*4]=33
  assert.equal(silhouettes(image).length,3)
})
test('whole scene plus four tiles, two checks and one answer per object',async()=>{
  let counter=0,checks=0,end
  const load=async name=>name==='detector'?async(img,labels)=>{
    assert.deepEqual(queries,labels)
    if(counter++!==0)return []
    return [prediction('bottle',0,1,25,80),prediction('can',30,2,67,80),prediction('banana peel',70,0,98,82)]
  }:async(img,labels)=>{const k=checks++%2;assert.equal(labels,prompts[k]);return [item(Math.floor((checks-1)/2),k)]}
  await scan({source:{},deep:true},e=>end=e,load,()=>({width:100,height:100}))
  assert.equal(counter,5);assert.equal(checks,6)
  assert.deepEqual(end.results.map(r=>r.id),[0,1,2])
  assert.equal(end.warnings.length,0)
})
test('manual crop uses the selected box without re-detecting the full photo',async()=>{
  let output
  const box=[.05,.1,.35,.46]
  await scan({manualBox:box},e=>output=e,async name=>{assert.equal(name,'classifier');return (_,labels)=>[item(3,prompts.indexOf(labels))]},()=>null)
  assert.equal(output.results[0].id,3)
  assert.deepEqual(output.results[0].box,box)
})
test('failed model downloads leave regions available without invented labels',async()=>{
  const log=console.warn;console.warn=()=>{}
  let output
  const segments=[[.05,.1,.4,.46],[.55,.1,.95,.5]]
  await scan({segments},e=>output=e,async()=>{throw Error('simulated offline')})
  console.warn=log
  assert.ok(output.warnings.length)
  assert.deepEqual(output.results.map(r=>r.id),[unknown,unknown])
})
test('separated objects use the quick path without the heavy detector',async()=>{
  const segments=[[.1,.1,.4,.42],[.51,.52,.95,.96]]
  const models=[]
  let result
  await scan({segments},e=>result=e,async name=>{models.push(name);return (_,labels)=>[item(1,prompts.indexOf(labels))]},()=>null)
  assert.deepEqual(models,['classifier'])
  assert.deepEqual(result.results.map(r=>r.id),[1,1])
})
test('all category names have a route and the two prompt sets line up',()=>{
  const seen=new Set()
  for(const m of classes){
    assert.ok(m.tip&&m.stream&&m.name)
    assert.ok(queries.includes(m.query))
    assert.equal(prompts[1][m.id],m.check)
    assert.ok(!seen.has(m.name))
    seen.add(m.name)
  }
})
test('one isolated object skips detector and loading state clears',async()=>{
  const stages=[]
  await scan({segments:[[.2,.2,.75,.8]]},e=>stages.push(structuredClone(e)),async name=>{
    assert.equal(name,'classifier')
    return (_,labels)=>[item(2,prompts.indexOf(labels))]
  },()=>null)
  assert.equal(stages[0].results[0].pending,true)
  assert.equal(stages.at(-1).results[0].id,2)
  assert.ok(!stages.at(-1).results[0].pending)
})
test('detector can support close second view but rejected images have no suggestions',()=>{
  const r=resolve({box:whole,label:'bottle',score:.3},[item(0,0,.78)],[item(4,1,.33),item(0,1,.27)])
  assert.equal(r.id,0)
  const n=classes.length
  const a=resolve({box:whole,label:'bottle',score:.3},[item(n,0),item(0,0,.17)],[item(n,1),item(0,1,.14)])
  assert.deepEqual(a.options,[])
  assert.equal(a.id,unknown)
})
