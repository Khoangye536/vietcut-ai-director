'use strict'
// All edit points and durations are in timeline seconds. A transition belongs
// to the incoming clip. The same overlap policy is used in preview and export.
const Cuts=(()=>{
 const styles=[
  ['none','Cắt thẳng'],['fade','Hòa tan'],['fadeblack','Qua đen'],['fadewhite','Qua trắng'],
  ['wipeleft','Quét trái'],['wiperight','Quét phải'],['wipeup','Quét lên'],['wipedown','Quét xuống'],
  ['slideleft','Trượt trái'],['slideright','Trượt phải'],['slideup','Trượt lên'],['slidedown','Trượt xuống'],
  ['circleopen','Mở tròn']
 ]
 const bound=(v,lo,hi,def)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):def
 const len=(typeof module!=='undefined'?require('./retime'):Retime).duration
 // Times within the transition refer to the beginning of the incoming clip.
 // Quantize once per side in export, never independently round a start and end.
 const empty=Object.freeze({duration:0,before:0,after:0,overlap:0})
 const types=new Set(styles.slice(1).map(s=>s[0]))
 function timing(a,b,choice,fps=0){
  if(!(a>0&&b>0&&types.has(choice?.type)))return empty
  const wanted=bound(choice.seconds,.1,2,.5)
  const cap=s=>fps?Math.floor(s*.45*fps+1e-6):s*.45
  const desired=fps?Math.round(wanted*fps):wanted,unit=fps||1
  if(choice.keep===true){
   // Supply handles on either side by holding the adjacent edge frame.
   const left=cap(a),right=cap(b),n=Math.min(desired,left+right)
   if(!left||!right||n<(fps?2:.08))return empty
   const before=Math.min(left,Math.max(n-right,fps?Math.floor(n/2):n/2))
   return {duration:n/unit,overlap:0,before:before/unit,after:(n-before)/unit}
  }
  if(Math.min(a,b)*.45<.08)return empty
  const duration=Math.min(desired,cap(Math.min(a,b)))/unit
  return {duration,before:0,after:duration,overlap:duration}
 }
 const join=(a,b,choice,fps=0)=>timing(a,b,choice,fps).overlap
 const point=(clips,i)=>i>0&&i<clips.length?timing(len(clips[i-1]),len(clips[i]),clips[i].enter):empty
 const overlap=(clips,i)=>point(clips,i).overlap
 function canSplit(clips,i,t){
  return t-at(clips,i)>=point(clips,i).after+.07&&at(clips,i+1)-t>=point(clips,i+1).before+.07
 }
 function snap(delta,edges,marks,pixelsPerSecond){
  let best=delta,distance=8/Math.max(.001,pixelsPerSecond)
  for(const edge of edges)for(const mark of marks){
   const diff=mark-edge,error=Math.abs(diff-delta)
   if(error<distance){distance=error;best=diff}
  }
  return best
 }
 function at(clips,i){
  let s=0
  for(let k=0;k<Math.min(i,clips.length);k++)s+=len(clips[k])-overlap(clips,k+1)
  return s
 }
 function index(clips,t){
  let s=0
  return clips.findIndex((c,k)=>(s+=len(c)-overlap(clips,k+1))>t+.00001||k===clips.length-1)
 }
 function box(p,f,W,H){
  const z=bound(p.size,.12,1,.36),s=z*Math.min(W/f.width,H/f.height)
  const even=(v,max)=>Math.min(max,Math.max(2,2*Math.round(v/2)))
  const w=even(f.width*s,W),h=even(f.height*s,H)
  const x=bound(p.x,0,1,.94),y=bound(p.y,0,1,.93)
  return {w,h,x:x*(W-w),y:y*(H-h),alpha:bound(p.alpha,0,1,1),volume:bound(p.volume,0,1,0)}
 }
 const limit=3
 return {styles,bound,len,join,timing,point,canSplit,snap,overlap,at,index,box,limit}
})()
if(typeof module!=='undefined')module.exports=Cuts
