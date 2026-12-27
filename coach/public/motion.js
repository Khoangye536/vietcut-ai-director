'use strict'
// Overlay keys are anchored to the overlay's source time in seconds. A trim
// changes the visible window, not the curve or the positions of its keys.
const Motion=(()=>{
 const maxKeys=32,maxTrackKeys=120,eps=.001,near=(a,b)=>Math.abs(a-b)<eps
 const limitOf=p=>p?.track?maxTrackKeys:maxKeys
 const properties=['x','y','size','alpha']
 const shapes=['none','circle','ellipse','round','diamond','left']
 const eases=['linear','smooth','hold']
 const blends=[
  ['normal','Bình thường','normal'],
  ['multiply','Nhân tối (Multiply)','multiply'],
  ['screen','Màn sáng (Screen)','screen'],
  ['overlay','Phủ tương phản (Overlay)','overlay'],
  ['softlight','Ánh sáng dịu (Soft Light)','soft-light'],
  ['hardlight','Ánh sáng gắt (Hard Light)','hard-light'],
  ['darken','Tối hơn (Darken)','darken'],
  ['lighten','Sáng hơn (Lighten)','lighten'],
  ['dodge','Cháy sáng (Color Dodge)','color-dodge'],
  ['burn','Cháy tối (Color Burn)','color-burn'],
  ['difference','Hiệu màu (Difference)','difference']
 ]
 const blendIds=blends.map(b=>b[0])
 const cssBlend=id=>(blends.find(b=>b[0]===id)||blends[0])[2]
 const bound=(v,lo,hi,fallback)=>Number.isFinite(v)?Math.max(lo,Math.min(v,hi)):fallback
 const pose=p=>({x:bound(p.x,0,1,.94),y:bound(p.y,0,1,.93),size:bound(p.size,.12,1,.38),alpha:bound(p.alpha,0,1,1)})
 const at=(p,t)=>Math.max(0,(p.from||0)+t-p.at)
 const time=(p,k)=>p.at+k.t-(p.from||0)
 const keys=p=>Array.isArray(p.keys)?p.keys:[]
 function clean(p){
  const sorted=keys(p).slice(0,limitOf(p)).filter(k=>k&&Number.isFinite(k.t)&&k.t>=0&&k.t<1e8)
   .map(k=>({t:k.t,...pose(k)})).sort((a,b)=>a.t-b.t)
  const result=[]
  for(const k of sorted){
   if(result.length&&near(result.at(-1).t,k.t))result.pop()
   result.push(k)
  }
  return result
 }
 function visible(p){
  const start=p.from||0
  return keys(p).filter(k=>k.t>=start-1e-7&&k.t<start+p.length-1e-7)
 }
 function sample(p,t){
  const list=keys(p)
  if(!list.length)return pose(p)
  const i=list.findIndex(k=>k.t>t+1e-8)
  if(i<1)return pose(i<0?list.at(-1):list[0])
  const a=list[i-1],b=list[i],q=bound((t-a.t)/(b.t-a.t),0,1,0)
  const u=p.ease==='hold'?0:p.ease==='smooth'?(1-Math.cos(Math.PI*q))/2:q
  const v={}
  for(const prop of properties)v[prop]=a[prop]+(b[prop]-a[prop])*u
  return pose(v)
 }
 function put(p,t,changes={}){
  if(p.locked||!Number.isFinite(t)||t<0)return false
  const list=clean(p),i=list.findIndex(k=>near(k.t,t))
  if(i<0&&list.length>=limitOf(p))return false
  const prev=i<0?sample({...p,keys:list},t):list[i]
  const next={t:i<0?t:list[i].t,...pose({...prev,...changes})}
  if(i<0)list.push(next);else list[i]=next
  p.keys=list.sort((a,b)=>a.t-b.t)
  return true
 }
 function clear(p,t){
  if(p.locked)return
  Object.assign(p,sample(p,t));delete p.keys;delete p.track
 }
 function toggle(p,t){
  if(p.locked)return false
  const old=keys(p).find(k=>near(t,k.t))
  if(!old)return put(p,t)
  if(p.keys.length===1)clear(p,t)
  else p.keys=p.keys.filter(k=>k!==old)
  return true
 }
 function preset(p,id){
  if(p.locked||!['glide','breathe','appear'].includes(id))return
  const a=pose(p),start=p.from||0,end=start+Math.max(.005,p.length-Math.min(1/30,p.length*.06))
  const key=(u,data)=>({...a,...data,t:start+(end-start)*u})
  p.ease='smooth'
  p.keys=id==='glide'?[key(0,{x:.04}),key(1,{x:.96})]:
   id==='breathe'?[key(0,{}),key(.5,{size:a.size>.85?a.size*.7:Math.min(1,a.size*1.5)}),key(1,{})]:
   [key(0,{size:Math.max(.12,a.size*.65),alpha:0}),key(.24,{}),key(.76,{}),key(1,{alpha:0})]
 }
 // Eight-bit mask shared by the browser preview and the FFmpeg input.
 function mask(p,w,h){
  if(!shapes.includes(p.mask)||p.mask==='none')return null
  const data=new Uint8Array(w*h),half=Math.min(w,h)/2,r=half*.32
  const feather=Math.max(1,half*bound(p.feather,0,1,0))
  for(let j=0,k=0;j<h;j++){
   const y=j+.5-h/2,ay=Math.abs(y)
   for(let i=0;i<w;i++,k++){
    const x=i+.5-w/2,ax=Math.abs(x)
    let d
    switch(p.mask){
     case 'circle':d=half-Math.sqrt(x*x+y*y);break
     case 'ellipse':d=half*(1-2*Math.sqrt(x*x/(w*w)+y*y/(h*h)));break
     case 'diamond':d=half*(1-2*ax/w-2*ay/h);break
     case 'left':d=-x;break
     case 'round':{
      const u=ax-w/2+r,v=ay-h/2+r
      d=r-Math.sqrt(Math.max(u,0)**2+Math.max(v,0)**2)-Math.min(Math.max(u,v),0)
      break
     }
    }
    const a=Math.max(0,Math.min(1,(d+.5)/feather))
    data[k]=Math.round(255*(p.invert?1-a:a))
   }
  }
  return data
 }
 return {eps,properties,shapes,eases,blends,blendIds,cssBlend,maxKeys,maxTrackKeys,limitOf,pose,at,time,keys,near,clean,visible,sample,put,toggle,clear,preset,mask}
})()
if(typeof module!=='undefined')module.exports=Motion
