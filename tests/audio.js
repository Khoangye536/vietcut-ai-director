'use strict'
// Exercise the real Web Audio controller against a recording AudioContext.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const FX=require('../public/effects')
const elements=[],sources=[],oscillators=[],media=new Set()
const param=()=>({value:1,setTargetAtTime(v){this.value=v}})
function node(){
 return {targets:[],connect(to){this.targets.push(to);return to},disconnect(){this.targets=[]},
  start(...args){this.started=args},stop(){this.stopped=true},
  gain:param(),frequency:param(),Q:param(),delayTime:param(),pan:param(),
  threshold:param(),ratio:param(),playbackRate:param()}
}
class AudioContext {
 constructor(){this.destination=node();this.sampleRate=48000;this.currentTime=0}
 createBuffer(n,len,sr){
  const data=Array.from({length:n},()=>new Float32Array(len))
  return {duration:len/sr,getChannelData:i=>data[i]}
 }
 createBufferSource(){const s=node();sources.push(s);return s}
 createOscillator(){const o=node();oscillators.push(o);return o}
 createMediaElementSource(el){assert(!media.has(el));media.add(el);return node()}
}
for(const kind of ['Gain','BiquadFilter','Delay','WaveShaper','StereoPanner','DynamicsCompressor']){
 AudioContext.prototype['create'+kind]=node
}
const document={createElement(){
 const el={paused:true,currentTime:0,playbackRate:1,volume:1,async play(){this.paused=false},pause(){this.paused=true}}
 elements.push(el)
 return el
}}
function load(AC){
 const window={VietCutFX:FX,AudioContext:AC}
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/audio-fx'),'utf8'),{window,document})
 return window.VietCutAudio
}
const audio=load(AudioContext)
const el={volume:.4}
for(const fx of FX.AUDIO_FX)audio.setMediaFx(el,fx.id,.5)
audio.setMediaFx(el,'none')
assert.equal(media.size,1)
assert(oscillators.length>=2&&oscillators.every(o=>o.stopped))
for(const sfx of FX.SFX_PRESETS){
 audio.previewSfx(sfx.id,'none',.8)
 const src=sources.at(-1),samples=src.buffer.getChannelData(0)
 assert(samples.every(Number.isFinite)&&samples.some(x=>Math.abs(x)>.02),sfx.id)
 assert(Math.abs(src.buffer.duration-sfx.duration)<.0001)
 assert.equal(audio.getSfxWave(sfx.id).length,80)
 src.onended()
}
console.log('OK: 10 Web Audio paths, oscillator cleanup and 6 stereo synthesizers')
const tracks=[{id:'sfx:ding',at:.5,start:.1,end:.5,volume:.8,loop:true,fadeIn:.1,fadeOut:.1},
 {id:'music',at:.5,start:1,end:1.2,volume:.5,speed:2,loop:true}]
const sync=(pos,mute=false)=>audio.syncTracks(tracks,pos,true,mute,id=>id,()=>4,3)
sync(.25)
assert.equal(elements.length,0)
sync(.5)
const first=sources.at(-1),gain=first.targets[0].targets[0].targets[0].gain
assert.equal(gain.value,0)
sync(.65)
assert.equal(gain.value,.8,'SFX fade-in must not leave a silent gain')
assert(first.loop&&first.loopStart===.1&&first.loopEnd===.5)
sync(.66,true)
assert.equal(gain.value,0)
assert(elements[0].muted)
elements[0].currentTime=1.24
sync(.701)
assert(Math.abs(elements[0].currentTime-1.002)<.001,'seek back to trimmed file loop')
audio.stopAll()
assert(first.stopped&&elements[0].paused)
sync(1.45)
const resumed=sources.at(-1)
assert.notEqual(resumed,first)
assert(Math.abs(resumed.started[1]-.25)<.001,'SFX seek must wrap into trimmed region')
first.onended()
sync(1.5)
assert.equal(sources.at(-1),resumed,'old onended must not remove resumed sound')
sync(2.95)
assert(Math.abs(resumed.targets[0].targets[0].targets[0].gain.value-.4)<.001)
sync(3)
assert(resumed.stopped&&elements[0].paused)
assert.equal(el.volume,1,'volume should only be applied once')
load(null).setMediaFx(el,'none',.4)
assert.equal(el.volume,.4,'HTML audio fallback')
console.log('OK: fade, mute, trimmed loops, seek, pause/resume, stale callback, fallback')
