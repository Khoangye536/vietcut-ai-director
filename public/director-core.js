'use strict'
;(function(factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./effects'))
 else window.VietCutDirector=factory(window.VietCutFX)
})(function(FX){
 const labels={scene:'Đổi cảnh',motion:'Chuyển động tăng',sound:'Âm thanh bật lên',pause:'Khoảng lặng',pace:'Theo nhịp đặt trước'}
 const bound=(x,min,max,fallback)=>Number.isFinite(x)?Math.min(max,Math.max(min,x)):fallback
 const duration=c=>(c.end-c.start)/(c.speed||1)
 function lookOf(c){
  const fxStack=FX.normalizeFxStack(c).filter(x=>typeof x.id==='string'&&Object.hasOwn(FX.FX_MAP,x.id))
  return {light:bound(c.light,.5,1.5,1),contrast:bound(c.contrast,.5,1.5,1),sat:bound(c.sat,0,2,1),
   temp:bound(c.temp,-1,1,0),tint:bound(c.tint,-1,1,0),fxStack,fx:fxStack.at(-1)?.id||'none'}
 }
 // Persist only numeric preferences and known effect identifiers.
 function profile(raw){
  const votes={}
  for(const k of Object.keys(labels)){
   votes[k]=[0,1].map(i=>Math.floor(bound(raw?.votes?.[k]?.[i],0,10000,0)))
  }
  return {pace:bound(raw?.pace,1,12,3),remember:raw?.remember===true,votes,
   look:raw?.look&&typeof raw.look==='object'?lookOf(raw.look):null}
 }
 function capture(clips,index,previous){
  const p=profile(previous),lengths=clips.map(duration).sort((a,b)=>a-b)
  const mid=Math.floor(lengths.length/2)
  if(lengths.length>1)p.pace=Math.round(5*(lengths[mid]+lengths[Math.floor((lengths.length-1)/2)]))/10
  p.look=lookOf(clips[index])
  return profile(p)
 }
 function learn(previous,decisions){
  const p=profile(previous)
  for(const {kind,yes} of decisions){
   if(Object.hasOwn(labels,kind)&&typeof yes==='boolean')p.votes[kind][yes?0:1]++
  }
  return profile(p)
 }
 // Times are relative to the selected clip in playback seconds.
 function choose(items,length,previous,limit){
  if(limit<=0)return []
  const p=profile(previous),gap=Math.max(.45,p.pace*.55)
  const ranked=items.filter(x=>x.t>=gap&&length-x.t>=gap&&Object.hasOwn(labels,x.kind)).map(x=>{
   const [yes,no]=p.votes[x.kind]
   const score=x.score*(1+.7*(yes-no)/(yes+no+3))
   return {...x,rank:score}
  }).filter(x=>x.rank>=.28).sort((a,b)=>b.rank-a.rank||a.t-b.t)
  const result=[],cap=Math.min(limit,Math.max(1,Math.round(length/p.pace)-1))
  for(const x of ranked){
   if(result.every(y=>Math.abs(y.t-x.t)>=gap))result.push(x)
   if(result.length>=cap)break
  }
  return result.sort((a,b)=>a.t-b.t)
 }
 function divide(c,times){
  const points=[0,...new Set([...times].sort((a,b)=>a-b)),duration(c)]
  const parts=[]
  for(let i=1;i<points.length;i++){
   if(!(points[i]-points[i-1]>=.1))throw Error('Điểm cắt ngoài đoạn hoặc quá gần nhau.')
   const part=structuredClone(c)
   part.start=c.start+points[i-1]*(c.speed||1)
   if(i<points.length-1){
    part.end=c.start+points[i]*(c.speed||1)
    part.trans='none'
   }
   delete part.dur
   parts.push(part)
  }
  return parts
 }
 return {profile,learn,choose,divide,capture,labels}
})
