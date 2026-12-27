'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {ff,probe}=require('../engine'),FX=require('../public/effects')
const D=require('../public/director-core')
const {scan,picture}=require('../director-scan')
test('Motion peak is classified separately from a hard cut',()=>{
 const frames=Buffer.alloc(480*8)
 frames.fill(14,480*4)
 const events=[]
 picture(frames,(t,kind)=>events.push([t,kind]))
 assert.deepEqual(events,[[.5,'motion']])
})
const clip={id:'private',start:1,end:9,speed:2,trans:'fade',transDur:.5,sat:1.3,fxStack:['shake']}
test('Style contains no names, clip IDs, paths or subtitles, filters invalid settings',()=>{
 const p=D.capture([clip,{...clip,end:5},{...clip,end:7}],0)
 assert.equal(p.pace,3)
 assert.equal(p.look.sat,1.3)
 assert.equal(p.look.fxStack[0].id,'shake')
 assert(!JSON.stringify(p).includes('private'))
 assert.equal(D.profile({look:{fxStack:['constructor']},pace:NaN}).look.fxStack.length,0)
 assert.equal(D.profile(null).pace,3)
 assert.equal(D.capture([clip],0,{pace:4}).pace,4)
 assert.equal(D.profile({pace:99}).pace,12)
 assert.equal(D.profile({look:{fxStack:[{id:'shake',speed:'bad'}]}}).look.fxStack[0].id,'shake')
})
test('Explicit votes change ranking, untouched cuts are neutral',()=>{
 const items=[{t:2,kind:'scene',score:.7},{t:2.1,kind:'sound',score:.71},{t:5,kind:'motion',score:.8}]
 const p=D.learn({},[...Array(5).fill({kind:'sound',yes:false}),{kind:'scene',yes:true}])
 assert.equal(D.choose(items,6,{},4)[0].kind,'sound')
 assert.equal(D.choose(items,6,p,4)[0].kind,'scene')
 assert.equal(p.votes.motion[0],0)
 assert.equal(D.choose(items,6,p,0).length,0)
 assert.equal(D.choose([],6,p,4).length,0)
 assert.equal(D.choose(items,6,p,1).length,1)
 assert.deepEqual(D.profile(JSON.parse(JSON.stringify(p))),p)
})
test('Cut in playback seconds preserves trim, speed, transition, total, independent FX',()=>{
 const parts=D.divide(clip,[2,1,1])
 assert.deepEqual(parts.map(c=>[c.start,c.end]),[[1,3],[3,5],[5,9]])
 assert.deepEqual(parts.map(c=>c.trans),['none','none','fade'])
 parts[0].fxStack.pop()
 assert.equal(parts[1].fxStack.length,1)
 assert.equal(FX.computeTimeline([...parts,clip]).total,FX.computeTimeline([clip,clip]).total)
 for(const bad of [[-1],[4],[0],[NaN],[1,1.01]])assert.throws(()=>D.divide(clip,bad))
})
test('No artificial cuts on flat silent footage, duration guard and cancellation',async()=>{
 for(const args of [[{video:false},0,4],[{video:true,still:true},0,4],[{video:true,duration:3700},0,3700],[{video:true,duration:5},3,2],[{video:true,duration:4},-1,2]]){
  await assert.rejects(scan(...args,{}))
 }
 const tmp=fs.mkdtempSync(path.join(__dirname,'director-'))
 try{
  const file=path.join(tmp,'flat.mp4')
  await ff(['-v','error','-f','lavfi','-i','color=black:s=160x90:d=4','-y',file])
  const f={...await probe(file),path:file}
  assert.deepEqual((await scan(f,0,4,{})).items,[])
  await assert.rejects(scan(f,0,4,{cancelled:true}),/hủy/)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
})
test('Real FFmpeg scan detects known changes, pause and sound after trimming',async()=>{
 const tmp=fs.mkdtempSync(path.join(__dirname,'director-'))
 try{
  const file=path.join(tmp,'đổi cảnh.mp4')
  await ff(['-v','error','-f','lavfi','-i','color=blue:s=160x90:d=9:r=30,drawbox=c=red:t=fill:enable=between(t\\,3\\,5.99)',
    '-f','lavfi','-i','sine=frequency=450:duration=9','-af',"volume=enable='between(t,4,5)':volume=0",'-c:a','aac','-y',file])
  const f={...await probe(file),path:file}
  const {items}=await scan(f,1,8,{})
  for(const t of [2,5])assert(items.some(i=>i.kind==='scene'&&Math.abs(i.t-t)<.16),JSON.stringify(items))
  assert(items.some(i=>i.kind==='pause'&&Math.abs(i.t-3.5)<.2))
  assert(items.some(i=>i.kind==='sound'&&Math.abs(i.t-4)<.2))
  const clips=D.divide({id:'test',start:1,end:8,speed:2},items.filter(i=>i.kind==='scene').map(x=>x.t/2))
  assert.equal(clips.length,3)
  const output=path.join(tmp,'split.mp4')
  await require('../engine').render({ratio:'16:9',clips,titles:[]},()=>f,{height:720,fps:30,intel:false},{},tmp,output)
  const result=await probe(output)
  assert(result.audio&&result.video&&Math.abs(result.duration-3.5)<.06)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
})
