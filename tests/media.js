'use strict'
// Validate decoded content, not just the existence of MP4 streams.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {probe,render}=require('../engine')
const FX=require('../public/effects')
const run=(...args)=>execFileSync('ffmpeg',['-v','error','-nostdin',...args],{windowsHide:true})
const mono=(...args)=>{
 const bytes=run(...args,'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1')
 const samples=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
 assert(samples.length&&samples.every(Number.isFinite))
 return (start=0,end=samples.length/48000)=>{
  const window=samples.subarray(Math.round(start*48000),Math.round(end*48000))
  assert(window.length>0)
  return Math.sqrt(window.reduce((sum,x)=>sum+x*x,0)/window.length)
 }
}
async function main(){
 for(const {id,duration} of FX.SFX_PRESETS){
  const rms=mono('-f','lavfi','-i',FX.buildFFmpegSfxSource(id),'-t',String(duration))
  assert(rms()>.02,id+' must be audible')
 }
 for(const {id} of FX.AUDIO_FX){
  const rms=mono('-f','lavfi','-i','sine=f=440:r=48000:d=0.55,aformat=channel_layouts=stereo',
   '-af',FX.buildFFmpegAudioFx(id)||'anull')
  assert(rms()>.001,id+' muted the whole track')
 }
 console.log('OK: all SFX and audio filters produce finite, audible samples')
 const tmp=fs.mkdtempSync(path.join(__dirname,'decode-'))
 try{
  const v=path.join(tmp,'black.mp4'),a=path.join(tmp,'pulse.wav'),out=path.join(tmp,'mix.mp4')
  run('-f','lavfi','-i','color=c=black:s=320x180:r=30:d=2','-c:v','libx264','-threads','2',v)
  // Silence on both sides of the tone. Trim to 0.4..0.8, double speed => a pulse every 200 ms.
  run('-f','lavfi','-i',"aevalsrc='0.45*sin(2*PI*530*t)*between(t,0.4,0.55)':s=48000:d=0.8",a)
  const files={v:{...await probe(v),path:v},a:{...await probe(a),path:a}}
  const project={ratio:'16:9',clips:[{id:'v',start:0,end:2,speed:1}],
   titles:[{text:'Việt Nam',shape:'circle',start:.25,end:1.5,x:50,y:26,size:6},
           {text:'Âm thanh',style:'neon',shape:'arcDown',start:.25,end:1.5,x:50,y:74,size:7,lane:1}],
   audios:[{id:'a',at:.6,start:.4,end:.8,loop:true,speed:2,volume:.9},
           {id:'sfx:ding',at:.1,start:0,end:.2,loop:true,volume:.3}]}
  await render(project,id=>files[id],{height:720,fps:30,intel:false},{},tmp,out)
  const pixels=t=>run('-ss',String(t),'-i',out,'-vf','scale=160:90,format=gray','-frames:v','1','-f','rawvideo','pipe:1')
  const lit=bytes=>bytes.reduce((n,x)=>n+(x>40),0)
  assert.equal(lit(pixels(.1)),0)
  const frame=pixels(.75)
  assert.equal(frame.length,160*90)
  const top=lit(frame.subarray(0,7200)),bottom=lit(frame.subarray(7200))
  assert(top>12&&bottom>12,'missing curved ASS text on black')
  assert.equal(lit(pixels(1.8)),0)
  console.log('OK: ASS visible in both halves, hidden outside interval. Lit pixels:',top,bottom)
  const rms=mono('-i',out)
  assert(rms(.01,.075)<.002,'audio starts too early')
  assert(rms(.12,.16)>.04,'missing first chime')
  // The same 200 ms snippet of the chime should repeat at full volume.
  assert(rms(.32,.36)>.8*rms(.12,.16),'SFX loop did not repeat the selection')
  const tone=mono('-i',out,'-af','bandpass=f=530:width_type=h:w=130')
  const checks=[.6,.8,1.2,1.8].map(t=>[tone(t+.023,t+.057),tone(t+.118,t+.155)])
  console.log('RMS pulse/gap:',checks.map(pair=>pair.map(v=>v.toFixed(3)).join('/')).join(' '))
  for(const [pulse,gap] of checks)assert(pulse>.1&&pulse>gap*1.45,'trim, speed or loop phase incorrect')
  console.log('OK: timed, overlapping audio, looped SFX and trimmed 2x file')
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
