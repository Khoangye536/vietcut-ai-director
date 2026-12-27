'use strict'
window.VietCutAudio=(function(){
 let ctx=null
 const sfxBuffers=new Map()
 const sfxWaves=new Map()
 const mediaNodes=new WeakMap()
 const trackPool=[]
 const activeSfx=new Map()

 function ensureCtx(){
  if(!ctx){
   const AC=window.AudioContext||window.webkitAudioContext
   if(!AC)return null
   ctx=new AC()
  }
  if(ctx.state==='suspended')ctx.resume().catch(()=>{})
  return ctx
 }

 function synthesizeBuffer(sfxId){
  const ac=ensureCtx()
  if(!ac)return null
  if(sfxBuffers.has(sfxId))return sfxBuffers.get(sfxId)
  const sr=ac.sampleRate||48000
  const def=window.VietCutFX?.SFX_MAP?.[sfxId]
  const dur=def?def.duration:.5
  const len=Math.max(1,Math.floor(sr*dur))
  const buf=ac.createBuffer(2,len,sr)
  const chL=buf.getChannelData(0),chR=buf.getChannelData(1)
  let seed=4242,lp=0
  const rnd=()=>(seed=(seed*1664525+1013904223)>>>0)/4294967296
  for(let n=0;n<len;n++){
   const t=n/sr
   let v=0
   if(sfxId==='sfx:whoosh'){
    const raw=(rnd()*2-1)*Math.sin(Math.PI*t/.45)*Math.exp(-2*Math.abs(t-.22))
    lp=lp*.82+raw*.18
    v=lp*2.2
   }else if(sfxId==='sfx:pop'){
    v=Math.sin(2*Math.PI*(180+380*Math.exp(-t*28))*t)*Math.exp(-t*22)
   }else if(sfxId==='sfx:boom'){
    v=Math.sin(2*Math.PI*(95*Math.exp(-t*4.5)+36)*t)*Math.exp(-t*3.8)
   }else if(sfxId==='sfx:ding'){
    v=(Math.sin(2*Math.PI*1046.5*t)+.4*Math.sin(2*Math.PI*2093*t))*Math.exp(-t*5.5)*.65
   }else if(sfxId==='sfx:riser'){
    v=Math.sin(2*Math.PI*(140+600*t*t)*t)*(t/1.2)*Math.exp(-Math.max(0,t-1.05)*18)*.75
   }else if(sfxId==='sfx:zap'){
    v=Math.sin(2*Math.PI*(420+260*Math.sin(2*Math.PI*38*t))*t)*Math.exp(-t*10)*.75
   }
   chL[n]=v;chR[n]=v
  }
  sfxBuffers.set(sfxId,buf)
  return buf
 }

 function getSfxWave(sfxId){
  if(sfxWaves.has(sfxId))return sfxWaves.get(sfxId)
  const pts=[]
  const def=window.VietCutFX?.SFX_MAP?.[sfxId]
  const dur=def?def.duration:.5
  for(let i=0;i<80;i++){
   const t=(i/80)*dur
   let env=0
   if(sfxId==='sfx:whoosh')env=Math.sin(Math.PI*t/.45)*Math.exp(-1.5*Math.abs(t-.22))
   else if(sfxId==='sfx:pop')env=Math.exp(-t*18)
   else if(sfxId==='sfx:boom')env=Math.exp(-t*3.5)
   else if(sfxId==='sfx:ding')env=Math.exp(-t*5)
   else if(sfxId==='sfx:riser')env=(t/1.2)*Math.exp(-Math.max(0,t-1.05)*16)
   else if(sfxId==='sfx:zap')env=Math.exp(-t*8)*(.65+.35*Math.abs(Math.sin(i*1.7)))
   pts.push(Math.round(Math.min(1,Math.max(.04,env))*100))
  }
  sfxWaves.set(sfxId,pts)
  return pts
 }

 function makeCrusherCurve(){
  const curve=new Float32Array(256)
  for(let i=0;i<256;i++){
   const x=(i*2)/256-1
   curve[i]=Math.round(x*10)/10
  }
  return curve
 }

 function buildChain(ac,afxId){
  const input=ac.createGain(),output=ac.createGain()
  const cleanup=[]
  if(!afxId||afxId==='none'){
   input.connect(output)
   return {input,output,destroy:()=>{input.disconnect();output.disconnect()}}
  }
  if(afxId==='echo'){
   const d1=ac.createDelay(.5),g1=ac.createGain(),d2=ac.createDelay(.5),g2=ac.createGain()
   d1.delayTime.value=.06;g1.gain.value=.42
   d2.delayTime.value=.12;g2.gain.value=.28
   input.connect(output)
   input.connect(d1);d1.connect(g1);g1.connect(output)
   input.connect(d2);d2.connect(g2);g2.connect(output)
  }else if(afxId==='phone'){
   const hp=ac.createBiquadFilter(),lp=ac.createBiquadFilter(),ws=ac.createWaveShaper()
   hp.type='highpass';hp.frequency.value=350
   lp.type='lowpass';lp.frequency.value=3200
   ws.curve=makeCrusherCurve()
   input.connect(hp);hp.connect(lp);lp.connect(ws);ws.connect(output)
  }else if(afxId==='chipmunk'){
   const hs=ac.createBiquadFilter(),pk=ac.createBiquadFilter()
   hs.type='highshelf';hs.frequency.value=1200;hs.gain.value=8
   pk.type='peaking';pk.frequency.value=2600;pk.gain.value=6
   input.connect(hs);hs.connect(pk);pk.connect(output)
  }else if(afxId==='deep'){
   const ls=ac.createBiquadFilter(),lp=ac.createBiquadFilter()
   ls.type='lowshelf';ls.frequency.value=220;ls.gain.value=9
   lp.type='lowpass';lp.frequency.value=2200
   input.connect(ls);ls.connect(lp);lp.connect(output)
  }else if(afxId==='robot'){
   const modGain=ac.createGain(),osc=ac.createOscillator(),oscDepth=ac.createGain()
   const dly=ac.createDelay(.05),fb=ac.createGain()
   modGain.gain.value=.55;osc.frequency.value=32;oscDepth.gain.value=.45
   dly.delayTime.value=.006;fb.gain.value=.45
   osc.connect(oscDepth);oscDepth.connect(modGain.gain);osc.start()
   input.connect(modGain);modGain.connect(dly);dly.connect(fb);fb.connect(dly)
   modGain.connect(output);dly.connect(output)
   cleanup.push(()=>{try{osc.stop()}catch{}})
  }else if(afxId==='bass'){
   const ls=ac.createBiquadFilter(),comp=ac.createDynamicsCompressor()
   ls.type='lowshelf';ls.frequency.value=110;ls.gain.value=9
   input.connect(ls);ls.connect(comp);comp.connect(output)
  }else if(afxId==='lofi'){
   const hp=ac.createBiquadFilter(),lp=ac.createBiquadFilter(),d=ac.createDelay(.2),g=ac.createGain()
   hp.type='highpass';hp.frequency.value=140
   lp.type='lowpass';lp.frequency.value=2400
   d.delayTime.value=.045;g.gain.value=.25
   input.connect(hp);hp.connect(lp);lp.connect(output)
   lp.connect(d);d.connect(g);g.connect(output)
  }else if(afxId==='8d'){
   const pan=ac.createStereoPanner?ac.createStereoPanner():null
   if(pan){
    const lfo=ac.createOscillator(),depth=ac.createGain()
    lfo.frequency.value=.45;depth.gain.value=.85
    lfo.connect(depth);depth.connect(pan.pan);lfo.start()
    const d=ac.createDelay(.2),g=ac.createGain()
    d.delayTime.value=.035;g.gain.value=.2
    input.connect(pan);pan.connect(output);pan.connect(d);d.connect(g);g.connect(output)
    cleanup.push(()=>{try{lfo.stop()}catch{}})
   }else input.connect(output)
  }else if(afxId==='denoise'){
   const hp=ac.createBiquadFilter(),pk=ac.createBiquadFilter(),comp=ac.createDynamicsCompressor()
   hp.type='highpass';hp.frequency.value=85
   pk.type='peaking';pk.frequency.value=3000;pk.Q.value=1.2;pk.gain.value=4.5
   comp.threshold.value=-20;comp.ratio.value=3
   input.connect(hp);hp.connect(pk);pk.connect(comp);comp.connect(output)
  }else{
   input.connect(output)
  }
  return {input,output,destroy:()=>{cleanup.forEach(fn=>fn());try{input.disconnect();output.disconnect()}catch{}}}
 }

 function attachMedia(el){
  const ac=ensureCtx()
  if(!ac||!el)return null
  let rec=mediaNodes.get(el)
  if(!rec){
   const src=ac.createMediaElementSource(el)
   const gain=ac.createGain()
   const chain=buildChain(ac,'none')
   src.connect(chain.input);chain.output.connect(gain);gain.connect(ac.destination)
   rec={src,gain,chain,afx:'none'}
   mediaNodes.set(el,rec)
  }
  return rec
 }

 function setMediaFx(el,afxId,gainVal=1){
  const rec=attachMedia(el)
  if(!rec){
   if(el)el.volume=Math.max(0,Math.min(1,gainVal))
   return
  }
  if(el.volume!==1)el.volume=1
  const afx=afxId||'none'
  if(rec.afx!==afx){
   rec.src.disconnect()
   rec.chain.destroy()
   rec.chain=buildChain(ctx,afx)
   rec.src.connect(rec.chain.input)
   rec.chain.output.connect(rec.gain)
   rec.afx=afx
  }
  rec.gain.gain.setTargetAtTime(Math.max(0,Math.min(2,gainVal)),ctx.currentTime,.015)
 }

 function getPoolSlot(index){
  while(trackPool.length<=index){
   const el=document.createElement('audio')
   el.preload='auto'
   el.crossOrigin='anonymous'
   trackPool.push({el,src:''})
  }
  return trackPool[index]
 }

 function stopAll(){
  for(const slot of trackPool){if(!slot.el.paused)slot.el.pause()}
  for(const {src:node} of activeSfx.values()){try{node.stop()}catch{}}
  activeSfx.clear()
 }

 function previewSfx(sfxId,afxId='none',vol=.8){
  const ac=ensureCtx()
  if(!ac)return
  const buf=synthesizeBuffer(sfxId)
  if(!buf)return
  const src=ac.createBufferSource()
  src.buffer=buf
  if(afxId==='chipmunk')src.playbackRate.value=1.32
  else if(afxId==='deep')src.playbackRate.value=.76
  const chain=buildChain(ac,afxId)
  const g=ac.createGain()
  g.gain.value=Math.max(0,Math.min(2,vol))
  src.connect(chain.input);chain.output.connect(g);g.connect(ac.destination)
  src.onended=()=>chain.destroy()
  src.start()
  return ()=>{try{src.stop()}catch{}}
 }

 function fadeGain(a,localT,dur){
  let g=1
  if(a.fadeIn>0&&localT<a.fadeIn)g*=Math.max(0,localT/a.fadeIn)
  if(a.fadeOut>0&&localT>dur-a.fadeOut)g*=Math.max(0,(dur-localT)/a.fadeOut)
  return g
 }

 function syncTracks(audios,pos,playing,muted,resolveUrl,getDur,totalDur){
  if(!playing){stopAll();return}
  const ac=ensureCtx()
  const usedSlots=new Set()
  const activeSfxKeys=new Set()
  let slotCursor=0

  for(let i=0;i<audios.length;i++){
   const raw=audios[i]
   const srcDur=window.VietCutFX.SFX_MAP[raw.id]?window.VietCutFX.SFX_MAP[raw.id].duration:(getDur(raw.id)||10)
   const a=window.VietCutFX.normalizeAudioItem(raw,srcDur)
   const clipEnd=a.loop?totalDur:Math.min(totalDur,a.at+a.dur)
   if(pos<a.at||pos>=clipEnd)continue
   const localT=pos-a.at
   const env=fadeGain(a,localT,clipEnd-a.at)
   const vol=muted?0:Math.max(0,Math.min(2,a.volume*env))

   if(window.VietCutFX.SFX_MAP[a.id]){
    const key=[i,a.id,a.at,a.start,a.end,a.loop,a.speed,a.afx].join('@')
    activeSfxKeys.add(key)
    const current=activeSfx.get(key)
    if(current){
     current.gain.gain.setTargetAtTime(vol,ac.currentTime,.01)
    }else if(ac){
     const buf=synthesizeBuffer(a.id)
     if(buf){
      const src=ac.createBufferSource()
      src.buffer=buf
      const rate=(a.speed||1)*(a.afx==='chipmunk'?1.32:a.afx==='deep'?.76:1)
      src.playbackRate.value=rate
      const chain=buildChain(ac,a.afx)
      const g=ac.createGain();g.gain.value=vol
      src.connect(chain.input);chain.output.connect(g);g.connect(ac.destination)
      const record={src,gain:g}
      src.onended=()=>{
       // A delayed callback from a paused sound must not remove its replacement.
       if(activeSfx.get(key)===record)activeSfx.delete(key)
       chain.destroy();src.disconnect();g.disconnect()
      }
      const span=a.end-a.start,elapsed=localT*a.speed
      src.loop=a.loop
      src.loopStart=a.start
      src.loopEnd=a.end
      const offset=a.start+(a.loop?elapsed%span:elapsed)
      src.start(0,Math.min(buf.duration,offset))
      activeSfx.set(key,record)
     }
    }
   }else{
    const slot=getPoolSlot(slotCursor++)
    usedSlots.add(slot)
    const url=resolveUrl(a.id)
    if(slot.src!==url){slot.src=url;slot.el.src=url}
    slot.el.loop=a.loop
    slot.el.muted=muted
    const spd=a.speed||1
    if(Math.abs(slot.el.playbackRate-spd)>.01)slot.el.playbackRate=spd
    const span=Math.max(.05,a.end-a.start)
    const targetT=a.loop?(a.start+((localT*spd)%span)):(a.start+localT*spd)
    const outside=a.loop&&(slot.el.currentTime>=a.end||slot.el.currentTime<a.start-.02)
    if(slot.el.paused||outside||Math.abs(slot.el.currentTime-targetT)>.25){
     try{slot.el.currentTime=Math.max(0,Math.min(srcDur-.01,targetT))}catch{}
    }
    setMediaFx(slot.el,a.afx,vol)
    if(slot.el.paused)slot.el.play().catch(()=>{})
   }
  }

  for(const slot of trackPool){
   if(!usedSlots.has(slot)&&!slot.el.paused)slot.el.pause()
  }
  for(const [k,{src:node}] of activeSfx){
   if(!activeSfxKeys.has(k)){try{node.stop()}catch{};activeSfx.delete(k)}
  }
 }

 return {ensureCtx,setMediaFx,syncTracks,stopAll,previewSfx,getSfxWave}
})()
