'use strict'
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{build}=require('../draft'),{render}=require('../draft-render'),{ff,probe}=require('../engine')
;(async()=>{
 const dir=fs.mkdtempSync(path.join(__dirname,'motion-'))
 try{
  const source=path.resolve(__dirname,'../demo/scene0.mp4')
  const motion=(prop,a,b)=>({property_type:'KFType'+prop,keyframe_list:[{time_offset:0,values:[a]},{time_offset:2000000,values:[b]}]})
  const o={duration:2000000,canvas_config:{width:1280,height:720},materials:{videos:[{id:'v',type:'video',path:source}],common_mask:[{id:'m',name:'Circle'}],speeds:[{id:'s',curve_speed:{speed_points:[{x:0,y:.5},{x:1,y:1.5}]}}]},tracks:[{type:'video',segments:[{material_id:'v',target_timerange:{duration:2000000},clip:{scale:{x:.45,y:.45}},extra_material_refs:['m','s'],common_keyframes:[motion('PositionX',-.5,.5),motion('Rotation',0,12),motion('UniformScale',1,1.1)]}]}]}
  const p=build(o,'test')
  assert.equal(p.videos.length,4)
  assert.equal(p.videos[0].mask,'circle')
  const dest=path.join(dir,'out.mp4')
  await render(p,{preview:true},{},dir,dest)
  assert.equal((await probe(dest)).duration,2)
  const center=async t=>{
   const buf=(await ff(['-v','error','-ss',String(t),'-i',dest,'-frames:v','1','-vf','scale=80:46','-pix_fmt','gray','-f','rawvideo','pipe:1'])).data
   return buf.reduce((s,v,i)=>s+v*(i%80),0)/buf.reduce((s,v)=>s+v,0)
  }
  const a=await center(.1),b=await center(1.8)
  console.log('mask + rotation + position + scale + ramp',a,b)
  assert(b>a+10)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})