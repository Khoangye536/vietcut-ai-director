'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {render,probe}=require('../engine')
const FX=require('../public/effects')
const ff=(...args)=>execFileSync('ffmpeg',['-v','error','-nostdin',...args],{windowsHide:true,maxBuffer:4e6})
async function test(){
 const tmp=fs.mkdtempSync(path.join(__dirname,'layers-'))
 try{
  const files={}
  for(const id of ['black','red','blue']){
   const file=path.join(tmp,id+'.mp4')
   ff('-f','lavfi','-i','color=c='+id+':s=320x180:r=30:d=2',...(id==='red'?['-f','lavfi','-i','sine=f=440:r=48000:d=2']:[]),'-c:v','libx264','-threads','2',file)
   files[id]={...await probe(file),path:file}
  }
  const project={clips:[{id:'black',start:0,end:2}],ratio:'16:9',
   overlays:[{id:'blue',at:.75,start:0,end:.5,size:.25,x:0,y:0,row:1},
    {id:'red',at:.5,start:.25,end:1.75,speed:1.5,size:.5,x:0,y:0,row:0,fxStack:['vignette']}],
   audios:[{id:'sfx:pop',at:1.75,volume:.6}],titles:[{start:.8,end:1,text:'Test',x:80,y:75}]}
  const dest=path.join(tmp,'layers.mp4')
  await render(project,id=>files[id],{height:720,fps:30,intel:false},{},tmp,dest)
  const result=await probe(dest)
  assert(result.audio&&result.width===1280&&Math.abs(result.duration-2)<.06)
  const frame=t=>ff('-ss',String(t),'-i',dest,'-vf','scale=160:90','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1')
  function sample(buf,x,y){
   const idx=(y*160+x)*3
   const [r,g,b]=buf.subarray(idx,idx+3)
   return r>100&&r>b*2?'red':b>100&&b>r*2?'blue':r+g+b<20?'black':'other'
  }
  assert.equal(sample(frame(.2),25,14),'black')
  assert.equal(sample(frame(.65),25,14),'red')
  const mid=frame(.9)
  assert.equal(sample(mid,25,14),'blue')
  assert.equal(sample(mid,55,24),'red')
  assert.equal(sample(mid,120,25),'black')
  assert.equal(sample(frame(1.35),25,14),'red')
  assert.equal(sample(frame(1.66),25,14),'black')
  const bytes=ff('-i',dest,'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1')
  const samples=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
  const rms=t=>Math.sqrt(samples.slice(t*48000,t*48000+2400).reduce((v,x)=>v+x*x,0)/2400)
  assert(rms(.3)<.001&&rms(.7)>.01&&rms(1.6)<.001&&rms(1.77)>.01,'secondary sound or SFX timed incorrectly')
  console.log('OK: three video layers in MP4, row order, in/out, main preserved, source sound and SFX')
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
}
test().catch(e=>{console.error(e);process.exitCode=1})
