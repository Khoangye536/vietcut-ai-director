'use strict'
const crypto=require('node:crypto')
const FX=require('./public/effects')
function toStudio(p,media){
 // Never reinterpret a Coach file in place. Curves, tracking and blends that
 // have no native Studio equivalent remain editable in the original project.
 const warnings=new Set()
 const base={volume:1,sat:1,light:1,contrast:1,temp:0,tint:0,zoom:1,fade:0,fit:'cover',
  fx:'none',fxIntensity:.65,fxSpeed:1,anim:'none',animDur:.7,trans:'none',transDur:.5,
  afx:'none',mask:'none',maskSize:.94,lutId:'',lutMix:1}
 const clamp=(v,min,max,d)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):d
 const convert=(c,side=false)=>{
  const f=media[c.id]
  if(!f?.video)throw Error('Thiếu nguồn trong dự án Coach.')
  const start=clamp(side?c.from:c.start,0,f.duration,0)
  const end=clamp(side?start+c.length:c.end,start,f.duration,f.duration)
  if(end-start<.031)throw Error('Đoạn quá ngắn để chuyển. Hãy kết xuất từ Coach.')
  const clip={...base,id:c.id,start,end,speed:clamp(c.speed,.5,2,1),fxStack:[]}
  for(const k of ['volume','sat','light','contrast','zoom','fade'])if(Number.isFinite(c[k]))clip[k]=c[k]
  if(c.fit==='contain')clip.fit='contain'
  if(c.camera||c.ramp||c.keys?.length||c.track||c.speed>2||c.speed<.5)warnings.add('Mốc chuyển động, tốc độ đặc biệt hoặc bám chủ thể')
  if(c.fx||c.mask||c.blend||c.enhance||c.denoise)warnings.add('Hiệu ứng riêng và hòa trộn')
  return clip
 }
 const clips=p.clips.map(c=>convert(c))
 for(let i=1;i<clips.length;i++){
  const t=p.clips[i].enter
  if(t?.type&&t.type!=='none'&&Object.hasOwn(FX.TRANS_MAP,t.type)){
   clips[i-1].trans=t.type;clips[i-1].transDur=clamp(t.seconds,.15,1.5,.5)
   if(t.keep)warnings.add('Chế độ giữ mốc tiếng')
  }
 }
 const overlays=(p.overlays||[]).filter(c=>!c.hidden).map((c,row)=>({
  ...convert(c,true),row,at:c.at,size:c.size,opacity:c.alpha??1,x:c.x??.95,y:c.y??.92
 }))
 const titles=(p.titles||[]).map(t=>{
  if(t.fx||t.track||t.words)warnings.add('Chữ động hoặc karaoke')
  return FX.normalizeTitle(t)
 })
 const music=p.music&&media[p.music.id]?.audio?{id:p.music.id,volume:p.music.volume??.45}:null
 if(p.music&&!music)warnings.add('Nhạc trực tuyến')
 return {project:{id:crypto.randomUUID(),name:('Studio · '+p.name).slice(0,60),ratio:p.ratio,clips,overlays,titles,music,coachSource:p.id},warnings:[...warnings]}
}
module.exports={toStudio}
