'use strict'
// Pure smoothing, RDP simplification, coordinate mapping and keyframe conversion
// for motion tracking (overlays, text tracks and V1 auto-reframe).
const Follow=(()=>{
 const R=typeof module!=='undefined'?require('./retime'):Retime
 const M=typeof module!=='undefined'?require('./motion'):Motion
 const bound=(v,a,b,d)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):d
 const ratio=r=>{
  if(typeof r==='number'&&r>0)return r
  const p=String(r||'16:9').split(':').map(Number)
  return p[0]>0&&p[1]>0?p[0]/p[1]:16/9
 }
 // One-Euro adaptive low-pass filter on (x, y, s). Zero-phase (forward-backward)
 // by default so offline tracked overlays never lag behind moving subjects.
 function oneEuroPass(points,minCut,beta,dCut){
  const alpha=(cut,dt)=>{const tau=1/(2*Math.PI*Math.max(1e-4,cut));return 1/(1+tau/dt)}
  const out=[{...points[0]}]
  const state={x:points[0].x,y:points[0].y,s:points[0].s??1,dx:0,dy:0,ds:0}
  for(let i=1;i<points.length;i++){
   const p=points[i],dt=Math.max(1/120,Math.abs(p.t-points[i-1].t)),ad=alpha(dCut,dt)
   const next={t:p.t,c:p.c??1}
   for(const [k,dk] of [['x','dx'],['y','dy'],['s','ds']]){
    const val=k==='s'?(p.s??1):p[k]
    const deriv=(val-state[k])/dt
    state[dk]+=ad*(deriv-state[dk])
    const cut=minCut+beta*Math.abs(state[dk])
    state[k]+=alpha(cut,dt)*(val-state[k])
    next[k]=state[k]
   }
   out.push(next)
  }
  return out
 }
 function smooth(points,opts={}){
  if(!Array.isArray(points)||points.length<2)return Array.isArray(points)?points.map(p=>({...p})):[]
  const minCut=opts.minCutoff??1.5,beta=opts.beta??.1,dCut=opts.dCutoff??1
  const fwd=oneEuroPass(points,minCut,beta,dCut)
  if(opts.zeroPhase===false)return fwd
  return oneEuroPass(fwd.slice().reverse(),minCut,beta,dCut).reverse()
 }
 // Time-parameterized Ramer-Douglas-Peucker simplification matching linear keyframe interpolation.
 function rdp(pts,eps,sw){
  const n=pts.length
  if(n<=2)return pts.slice()
  const keep=new Uint8Array(n)
  keep[0]=keep[n-1]=1
  const stack=[[0,n-1]]
  while(stack.length){
   const [i,j]=stack.pop()
   if(j-i<2)continue
   const a=pts[i],b=pts[j],dt=b.t-a.t
   let best=0,idx=-1
   for(let k=i+1;k<j;k++){
    const p=pts[k],u=dt>1e-9?(p.t-a.t)/dt:0
    const ix=a.x+(b.x-a.x)*u,iy=a.y+(b.y-a.y)*u
    const is=(a.s??1)+((b.s??1)-(a.s??1))*u
    const d=Math.hypot(p.x-ix,p.y-iy,((p.s??1)-is)*sw)
    if(d>best){best=d;idx=k}
   }
   if(best>eps&&idx>0){keep[idx]=1;stack.push([i,idx],[idx,j])}
  }
  const out=[]
  for(let i=0;i<n;i++)if(keep[i])out.push(pts[i])
  return out
 }
 function simplify(points,opts={}){
  if(!Array.isArray(points)||points.length<=2)return Array.isArray(points)?points.slice():[]
  const eps=opts.epsilon??.004,max=opts.maxPoints??120,sw=opts.scaleWeight??.5
  let res=rdp(points,eps,sw)
  if(res.length<=max)return res
  let lo=eps,hi=1
  for(let iter=0;iter<16;iter++){
   const mid=(lo+hi)/2,cand=rdp(points,mid,sw)
   if(cand.length<=max){res=cand;hi=mid}else lo=mid
  }
  if(res.length<=max)return res
  const out=[points[0]]
  for(let i=1;i<max-1;i++)out.push(points[Math.round(i*(points.length-1)/(max-1))])
  out.push(points.at(-1))
  return out
 }
 function srcToFrame(sx,sy,opts={}){
  const k=ratio(opts.srcRatio)/ratio(opts.frameRatio),contain=opts.fit==='contain'
  let px=sx,py=sy
  if(contain){
   if(k>=1)py=.5+(sy-.5)/k;else px=.5+(sx-.5)*k
  }else{
   if(k>=1)px=.5+(sx-.5)*k;else py=.5+(sy-.5)/k
  }
  const c=opts.cam
  if(c&&(c.zoom!==1||c.ox||c.oy)){
   const z=c.zoom||1,zm=Math.max(0,z-1),tx=(.5-(c.panX??.5))*zm+(c.ox||0),ty=(.5-(c.panY??.5))*zm+(c.oy||0)
   return {x:.5+(px-.5)*z+tx,y:.5+(py-.5)*z+ty}
  }
  return {x:px,y:py}
 }
 function frameToSrc(fx,fy,opts={}){
  const k=ratio(opts.srcRatio)/ratio(opts.frameRatio),contain=opts.fit==='contain',c=opts.cam
  let px=fx,py=fy
  if(c&&(c.zoom!==1||c.ox||c.oy)){
   const z=c.zoom||1,zm=Math.max(0,z-1),tx=(.5-(c.panX??.5))*zm+(c.ox||0),ty=(.5-(c.panY??.5))*zm+(c.oy||0)
   px=.5+(fx-.5-tx)/z;py=.5+(fy-.5-ty)/z
  }
  if(contain){
   if(k>=1)return {x:px,y:.5+(py-.5)*k}
   return {x:.5+(px-.5)/k,y:py}
  }
  if(k>=1)return {x:.5+(px-.5)/k,y:py}
  return {x:px,y:.5+(py-.5)*k}
 }
 // Linearly interpolate a project-time track [{t,x,y,s}] or {points:[...],scale} at time t.
 function sampleTrack(track,t){
  const pts=Array.isArray(track)?track:Array.isArray(track?.points)?track.points:null
  if(!pts||pts.length<2)return null
  const useScale=Array.isArray(track)?true:!!track.scale
  if(t<=pts[0].t)return {x:pts[0].x,y:pts[0].y,s:useScale?(pts[0].s??1):1}
  const last=pts[pts.length-1]
  if(t>=last.t)return {x:last.x,y:last.y,s:useScale?(last.s??1):1}
  let lo=0,hi=pts.length-1
  while(lo+1<hi){
   const mid=(lo+hi)>>1
   if(pts[mid].t<=t)lo=mid;else hi=mid
  }
  const a=pts[lo],b=pts[hi],dt=b.t-a.t,u=dt>1e-9?(t-a.t)/dt:0
  return {
   x:a.x+(b.x-a.x)*u,
   y:a.y+(b.y-a.y)*u,
   s:useScale?((a.s??1)+((b.s??1)-(a.s??1))*u):1
  }
 }
 // Convert source-space track [{t,x,y,s,c}] into project-time frame-space track.
 function toTextTrack(points,clip,opts={}){
  if(!Array.isArray(points)||!points.length)return []
  const clipAt=opts.clipAt||0,srcRatio=opts.srcRatio||16/9,frameRatio=ratio(opts.frameRatio)
  const sm=opts.smooth===false?points:smooth(points,opts.smooth)
  let mapped=sm.map(pt=>{
   const u=R.elapsed(clip,pt.t),proj=clipAt+u
   const cam=opts.useCamera===false?null:R.sample(clip,u)
   const f=srcToFrame(pt.x,pt.y,{srcRatio,frameRatio,fit:clip.fit,cam})
   return {t:proj,x:f.x,y:f.y,s:pt.s??1,c:pt.c??1}
  })
  if(Number.isFinite(opts.baseX)&&Number.isFinite(opts.baseY)){
   const anchorProj=Number.isFinite(opts.anchorTime)?opts.anchorTime:mapped[0].t
   let anchorPt=mapped[0],bestDt=Math.abs(mapped[0].t-anchorProj)
   for(const pt of mapped){const d=Math.abs(pt.t-anchorProj);if(d<bestDt){bestDt=d;anchorPt=pt}}
   const dx0=opts.baseX-anchorPt.x,dy0=opts.baseY-anchorPt.y,s0=anchorPt.s||1,followScale=!!opts.followScale
   mapped=mapped.map(pt=>{
    const rel=followScale?bound(pt.s/s0,.35,2.5,1):1
    return {
     t:Number(pt.t.toFixed(4)),
     x:Number(bound(pt.x+dx0*rel,0,1,.5).toFixed(5)),
     y:Number(bound(pt.y+dy0*rel,.02,.98,.8).toFixed(5)),
     s:Number(rel.toFixed(4)),
     c:pt.c
    }
   })
  }
  const scaleWeight=opts.scaleWeight??(opts.followScale?.35:0)
  return opts.simplify===false?mapped:simplify(mapped,{epsilon:opts.epsilon??.004,maxPoints:opts.maxPoints??120,scaleWeight})
 }
 // Convert source-space track [{t,x,y,s,c}] into Motion-compatible overlay keyframes.
 function toOverlayKeys(points,overlay,clip,opts={}){
  if(!Array.isArray(points)||!points.length)return {keys:[],ease:'linear'}
  const clipAt=opts.clipAt||0,frameRatio=ratio(opts.frameRatio),ovRatio=ratio(opts.overlayRatio||frameRatio)
  const followScale=!!opts.followScale,maxKeys=opts.maxKeys??(M.maxTrackKeys||120)
  const sm=opts.smooth===false?points:smooth(points,opts.smooth||{minCutoff:1.4,beta:.1})
  const framePts=sm.map(pt=>{
   const u=R.elapsed(clip,pt.t),proj=clipAt+u
   const cam=opts.useCamera===false?null:R.sample(clip,u)
   const f=srcToFrame(pt.x,pt.y,{srcRatio:opts.srcRatio||frameRatio,frameRatio,fit:clip.fit,cam})
   return {t:proj,x:f.x,y:f.y,s:pt.s??1,c:pt.c??1}
  })
  // Anchor offset at opts.anchorTime (project seconds) or first point.
  const anchorProj=Number.isFinite(opts.anchorTime)?opts.anchorTime:framePts[0].t
  let anchorPt=framePts[0],bestDt=Math.abs(framePts[0].t-anchorProj)
  for(const pt of framePts){const d=Math.abs(pt.t-anchorProj);if(d<bestDt){bestDt=d;anchorPt=pt}}
  const basePose=M.sample(overlay,M.at(overlay,anchorProj))
  const normBox=sz=>{
   const nw=Math.min(1,sz*Math.min(1,ovRatio/frameRatio))
   const nh=Math.min(1,sz*Math.min(1,frameRatio/ovRatio))
   return {nw,nh}
  }
  const b0=normBox(basePose.size)
  const cx0=basePose.x*(1-b0.nw)+b0.nw/2,cy0=basePose.y*(1-b0.nh)+b0.nh/2
  const dx0=cx0-anchorPt.x,dy0=cy0-anchorPt.y,s0=anchorPt.s||1
  const raw=framePts.map(pt=>{
   const rel=followScale?(pt.s/s0):1
   const size=bound(basePose.size*rel,.12,1,basePose.size)
   const {nw,nh}=normBox(size)
   const cx=pt.x+dx0*rel,cy=pt.y+dy0*rel
   const x=1-nw>1e-6?bound((cx-nw/2)/(1-nw),0,1,.5):.5
   const y=1-nh>1e-6?bound((cy-nh/2)/(1-nh),0,1,.5):.5
   return {t:M.at(overlay,pt.t),x,y,s:size,alpha:basePose.alpha}
  })
  const simp=simplify(raw,{epsilon:opts.epsilon??.004,maxPoints:maxKeys,scaleWeight:followScale?.6:0})
  const keys=simp.map(k=>({t:Math.max(0,Number(k.t.toFixed(4))),x:Number(k.x.toFixed(5)),y:Number(k.y.toFixed(5)),size:Number(k.s.toFixed(5)),alpha:basePose.alpha}))
  return {keys,ease:'linear'}
 }
 // Convert person track [{t,x,y,s,c}] into V1 camera keyframes (max 24, source time).
 function toCameraKeys(points,clip,opts={}){
  if(!Array.isArray(points)||!points.length)return {camera:[],camEase:'smooth'}
  const srcRatio=ratio(opts.srcRatio||16/9),frameRatio=ratio(opts.frameRatio||9/16)
  // Fill low-confidence gaps by holding nearest confident point.
  const valid=points.filter(p=>(p.c??1)>=.1)
  if(!valid.length)return {camera:[],camEase:'smooth'}
  let last=valid[0]
  const filled=points.map(p=>{
   if((p.c??1)>=.1){last=p;return {...p}}
   return {...p,x:last.x,y:last.y,s:last.s??1}
  })
  const sm=smooth(filled,opts.smooth||{minCutoff:.4,beta:.015,dCutoff:1})
  const framePts=sm.map(p=>{
   const f=srcToFrame(p.x,p.y,{srcRatio,frameRatio,fit:clip.fit,cam:null})
   return {t:p.t,x:bound(f.x,0,1,.5),y:bound(f.y,0,1,.5),s:p.s??1}
  })
  let maxDev=0
  for(const p of framePts)maxDev=Math.max(maxDev,Math.abs(p.x-.5))
  const zoom=bound(opts.zoom??Math.min(1.5,Math.max(1.25,1.22+maxDev*.7)),1.15,1.65,1.3)
  const zm=zoom-1
  const camRaw=framePts.map(p=>({
   t:p.t,
   x:bound((p.x*zoom-.5)/zm,0,1,.5),
   y:bound(((p.y-.04)*zoom-.5)/zm,.2,.8,.5),
   s:zoom
  }))
  const simp=simplify(camRaw,{epsilon:opts.epsilon??.012,maxPoints:opts.maxKeys??R.maxCamera,scaleWeight:0})
  const camera=simp.map(k=>({
   t:bound(Number(k.t.toFixed(4)),clip.start,Math.max(clip.start,clip.end-.001),clip.start),
   zoom:Number(zoom.toFixed(3)),
   panX:Number(k.x.toFixed(4)),
   panY:Number(k.y.toFixed(4))
  }))
  return {camera,camEase:'smooth'}
 }
 return {ratio,smooth,simplify,srcToFrame,frameToSrc,sampleTrack,toTextTrack,toOverlayKeys,toCameraKeys}
})()
if(typeof module!=='undefined')module.exports=Follow
