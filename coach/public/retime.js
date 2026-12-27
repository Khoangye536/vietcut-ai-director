'use strict'
// Source timestamps (seconds) are the permanent anchors for both curves.
// At a cut the two clips retain the same anchors and differ only in window.
const Retime=(()=>{
 const bound=(x,a,b,d)=>Number.isFinite(x)?Math.max(a,Math.min(b,x)):d
 const cap=x=>bound(x,.5,2,1),near=(a,b)=>Math.abs(a-b)<.001
 const maxRamp=12,maxCamera=24
 const presets={
  rush:['Tăng dần',[.55,.75,1,1.5,2]],
  brake:['Chậm dần',[2,1.5,1,.75,.55]],
  focus:['Nhấn giữa',[1.8,1,.5,1,1.8]],
  dash:['Bứt tốc',[.8,1,2,1,.8]],
  wave:['Hai nhịp',[1.6,.55,1.6,.55,1.6]]
 }
 function tidy(list,max,read){
  if(!Array.isArray(list))return []
  const out=[]
  for(const k of list.slice(0,max).filter(v=>v&&Number.isFinite(v.t)&&Math.abs(v.t)<1e8).sort((a,b)=>a.t-b.t)){
   if(out.length&&near(out.at(-1).t,k.t))out.pop()
   out.push({t:k.t,...read(k)})
  }
  return out
 }
 const ramp=c=>tidy(c.ramp,maxRamp,k=>({rate:cap(k.rate)}))
 function preset(c,name){
  if(!Object.hasOwn(presets,name))return []
  return presets[name][1].map((rate,i)=>({t:c.start+(c.end-c.start)*i/4,rate}))
 }
 function rate(c,t,list=ramp(c)){
  if(!list.length)return cap(c.speed)
  const i=list.findIndex(p=>p.t>t)
  if(i<1)return (i<0?list.at(-1):list[0]).rate
  const a=list[i-1],b=list[i]
  return a.rate+(b.rate-a.rate)*(t-a.t)/(b.t-a.t)
 }
 // For linearly changing source speed, integrate 1/speed over source time.
 function spans(c,a=c.start,b=c.end,list=ramp(c)){
  const points=[a,...list.filter(k=>k.t>a&&k.t<b).map(k=>k.t),b]
  const result=[]
  let elapsed=0
  for(let i=1;i<points.length;i++){
   const x=points[i-1],y=points[i],dx=y-x
   if(dx<=0)continue
   const v=rate(c,x,list),end=rate(c,y,list),m=(end-v)/dx
   const length=Math.abs(end-v)<1e-8?dx/v:Math.log1p((end-v)/v)/m
   result.push({x,y,v,end,m,length,elapsed})
   elapsed+=length
  }
  return result
 }
 function elapsed(c,t){
  if(!c.ramp?.length)return (t-c.start)/cap(c.speed)
  const a=Math.min(c.start,t),b=Math.max(c.start,t)
  return (t<c.start?-1:1)*spans(c,a,b).reduce((s,r)=>s+r.length,0)
 }
 const duration=c=>elapsed(c,c.end)
 function source(c,u){
  if(!c.ramp?.length)return c.start+u*cap(c.speed)
  // Extrapolate in the same clock when a user drags a trim handle outward.
  const a=u<0?c.start+u*2-.01:c.start
  const b=Math.max(c.end,c.start+u*2+.01)
  const list=spans(c,a,b)
  if(u<0)u-=elapsed(c,a)
  for(const s of list)if(u<=s.elapsed+s.length+1e-9){
   const delta=u-s.elapsed
   return s.x+(Math.abs(s.end-s.v)<1e-8?delta*s.v:s.v*Math.expm1(s.m*delta)/s.m)
  }
  return b
 }
 const pose=p=>({zoom:bound(p.zoom,.2,3,1),panX:bound(p.panX,0,1,.5),panY:bound(p.panY,0,1,.5),ox:bound(p.ox,-1,1,0),oy:bound(p.oy,-1,1,0)})
 function offset(v){
  const p=pose(v),z=Math.max(0,p.zoom-1)
  return {tx:(.5-p.panX)*z+p.ox,ty:(.5-p.panY)*z+p.oy,zoom:p.zoom}
 }
 function isFree(c){
  const list=camera(c),arr=list.length?list:[pose(c)]
  return arr.some(k=>Math.abs(k.ox)>1e-6||Math.abs(k.oy)>1e-6||k.zoom<1-1e-6||k.zoom>2+1e-6)
 }
 const camera=c=>tidy(c.camera,maxCamera,pose)
 const visible=c=>camera(c).filter(k=>k.t>=c.start-1e-7&&k.t<c.end-1e-7)
 const onClock=c=>camera(c).map(k=>({...k,t:elapsed(c,k.t)}))
 function sample(c,u){
  if(!c.camera?.length)return pose(c)
  const list=onClock(c)
  if(!list.length)return pose(c)
  const i=list.findIndex(k=>k.t>u+1e-8)
  if(i<1)return pose(i<0?list.at(-1):list[0])
  const a=list[i-1],b=list[i],q=bound((u-a.t)/(b.t-a.t),0,1,0)
  const f=c.camEase==='hold'?0:c.camEase==='smooth'?.5-.5*Math.cos(Math.PI*q):q
  const v={}
  for(const prop of ['zoom','panX','panY','ox','oy'])v[prop]=a[prop]+(b[prop]-a[prop])*f
  return pose(v)
 }
 function set(c,t,delta={}){
  if(!Number.isFinite(t)||t<c.start-1e-7||t>=c.end-1e-7)return false
  const list=camera(c),i=list.findIndex(k=>near(k.t,t))
  if(i<0&&list.length>=maxCamera)return false
  const v=i<0?sample(c,elapsed(c,t)):list[i]
  const pt={...pose({...v,...delta}),t:i<0?t:list[i].t}
  if(i<0)list.push(pt);else list[i]=pt
  c.camera=list.sort((a,b)=>a.t-b.t)
  return true
 }
 function clear(c,u){
  Object.assign(c,sample(c,u));delete c.camera
 }
 function toggle(c,t){
  const list=camera(c),idx=list.findIndex(k=>near(k.t,t))
  if(idx<0)return set(c,t)
  if(list.length===1)clear(c,elapsed(c,t))
  else {list.splice(idx,1);c.camera=list}
  return true
 }
 function shift(c,amount){
  if(c.ramp?.length)c.ramp=ramp(c).map(k=>({...k,t:k.t+amount}))
  if(c.camera?.length)c.camera=camera(c).map(k=>({...k,t:k.t+amount}))
 }
 const part=(c,start,end)=>({...structuredClone(c),start,end})
 return {maxRamp,maxCamera,near,presets,ramp,preset,rate,spans,elapsed,duration,source,pose,offset,isFree,camera,visible,onClock,sample,set,clear,toggle,shift,part}
})()
if(typeof module!=='undefined')module.exports=Retime
