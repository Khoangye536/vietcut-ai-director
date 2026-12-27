'use strict'
// Pure beat detection, project-timeline beat projection, and beat-aligned cutting.
const Beats=(()=>{
 const round4=x=>Math.round(x*10000)/10000
 const maxBeats=2000

 function detect(energy,lowEnergy=null,fps=100){
  const n=energy?.length||0
  if(n<fps*1.5)throw Error('Đoạn nhạc quá ngắn để dò nhịp.')
  const onsets=new Float32Array(n)
  let sumO=0,maxO=0
  for(let i=1;i<n;i++){
   const d=energy[i]-energy[i-1]
   if(d>0){onsets[i]=d;sumO+=d;if(d>maxO)maxO=d}
  }
  if(maxO<=1e-6)throw Error('Không tìm thấy nhịp rõ ràng.')
  // Autocorrelation over up to first 6 minutes to get initial tempo estimate (60..187.5 BPM).
  const minLag=Math.max(10,Math.round(fps*60/187.5))
  const maxLag=Math.min(Math.floor(n/2)-1,Math.round(fps*60/60))
  const acLen=Math.min(n,fps*360)
  let bestScore=-1,bestLag=0
  for(let lag=minLag;lag<=maxLag;lag++){
   let s=0
   for(let i=lag;i<acLen;i++)s+=onsets[i]*onsets[i-lag]
   const bpm=60*fps/lag
   const prior=Math.exp(-.5*(Math.log2(bpm/115)/1.1)**2)
   const score=s*prior
   if(score>bestScore){bestScore=score;bestLag=lag}
  }
  if(!bestLag||bestScore<=0)throw Error('Không tìm thấy nhịp rõ ràng.')

  // Collect local onset peaks across the whole track for sub-millisecond comb refinement.
  const meanO=sumO/n,thresh=meanO*.45
  const peakT=[],peakV=[]
  for(let i=1;i<n-1;i++){
   const v=onsets[i]
   if(v>thresh&&v>=onsets[i-1]&&v>=onsets[i+1]){
    const denom=onsets[i-1]-2*v+onsets[i+1]
    const shift=denom<-1e-9?Math.max(-.5,Math.min(.5,.5*(onsets[i-1]-onsets[i+1])/denom)):0
    peakT.push((i+shift)/fps)
    peakV.push(v)
   }
  }
  const count=peakT.length
  if(count<2){
   const period=bestLag/fps
   return {bpm:Math.round(60/period),period:Number(period.toFixed(6)),offset:0,downbeat:0}
  }

  const bins=120,hist=new Float64Array(bins)
  function evalPeriod(p){
   hist.fill(0)
   const inv=bins/p
   for(let j=0;j<count;j++){
    let x=(peakT[j]%p)*inv
    if(x<0)x+=bins
    const b0=Math.floor(x)%bins,b1=(b0+1)%bins,f=x-Math.floor(x)
    const v=peakV[j]
    hist[b0]+=v*(1-f);hist[b1]+=v*f
   }
   let best=-1,bestBin=0
   for(let b=0;b<bins;b++){
    const s=hist[b]+.5*(hist[(b+bins-1)%bins]+hist[(b+1)%bins])+.25*(hist[(b+bins-2)%bins]+hist[(b+2)%bins])
    if(s>best){best=s;bestBin=b}
   }
   return {score:best,offset:(bestBin/bins)*p}
  }

  let bestP=bestLag/fps,bestEval=evalPeriod(bestP)
  const search=(lo,hi,steps)=>{
   for(let k=0;k<=steps;k++){
    const p=lo+(hi-lo)*k/steps
    if(p<=0)continue
    const r=evalPeriod(p)
    if(r.score>bestEval.score){bestEval=r;bestP=p}
   }
  }
  search((bestLag-1.5)/fps,(bestLag+1.5)/fps,60)
  search(bestP-.002,bestP+.002,40)
  search(bestP-.0002,bestP+.0002,20)

  // Refine phase offset with circular weighted residual of near-beat peaks.
  let offset=bestEval.offset,wSum=0,dSum=0
  const half=bestP/2,tol=Math.min(.045,bestP*.15)
  for(let j=0;j<count;j++){
   let r=(peakT[j]-offset)%bestP
   if(r<-half)r+=bestP;if(r>half)r-=bestP
   if(Math.abs(r)<=tol){dSum+=r*peakV[j];wSum+=peakV[j]}
  }
  if(wSum>0)offset+=dSum/wSum
  offset=((offset%bestP)+bestP)%bestP

  // Estimate 4/4 downbeat phase (0..3) using energy around each beat.
  const srcE=lowEnergy?.length===n?lowEnergy:energy
  const phaseScore=[0,0,0,0],dur=n/fps
  const win=Math.max(1,Math.round(fps*.025))
  for(let k=0;;k++){
   const t=offset+k*bestP
   if(t>=dur)break
   const idx=Math.round(t*fps)
   let peak=0
   for(let i=Math.max(0,idx-win);i<=Math.min(n-1,idx+win);i++)if(srcE[i]>peak)peak=srcE[i]
   phaseScore[k%4]+=peak
  }
  let downbeat=0
  for(let d=1;d<4;d++)if(phaseScore[d]>phaseScore[downbeat])downbeat=d

  return {bpm:Math.round(60/bestP),period:Number(bestP.toFixed(6)),offset:round4(offset),downbeat}
 }

 function project(info,musicDur,totalDur,musicStart=0,maxCount=maxBeats){
  const period=Number(info?.period)||0,offset=Number(info?.offset)||0,bpm=Number(info?.bpm)||0
  const downbeat=((Math.round(info?.downbeat||0)%4)+4)%4
  const out={source:info?.source||null,bpm,period,offset,downbeat,times:[],strong:[],drops:[]}
  if(info?.mood)out.mood=info.mood
  if(info?.moodLabel)out.moodLabel=info.moodLabel
  if(Number.isFinite(info?.energy))out.energy=info.energy
  if(Number.isFinite(info?.bassRatio))out.bassRatio=info.bassRatio
  if(Array.isArray(info?.sections))out.sections=info.sections
  if(Array.isArray(info?.sourceDrops)||Array.isArray(info?.drops)){
   const rawDrops=Array.isArray(info.sourceDrops)?info.sourceDrops:info.drops
   out.sourceDrops=rawDrops.map(d=>typeof d==='number'?{t:d,strength:1}:d).filter(d=>Number.isFinite(d?.t))
  }
  if(!(period>0&&musicDur>0&&totalDur>0))return out
  const startOff=musicDur>0?((Number(musicStart)||0)%musicDur+musicDur)%musicDur:0
  const cap=Math.max(1,Math.min(maxBeats,maxCount||maxBeats))
  let pass=0,projBase=0
  while(projBase<totalDur-1e-6&&out.times.length<cap&&pass<5000){
   const srcFrom=pass===0?startOff:0
   const srcTo=musicDur
   const passLen=srcTo-srcFrom
   if(passLen<=1e-6){pass++;continue}
   let k=Math.max(0,Math.ceil((srcFrom-offset-1e-6)/period))
   for(;;k++){
    const s=offset+k*period
    if(s>=srcTo-1e-6)break
    const projT=projBase+(s-srcFrom)
    if(projT>totalDur+1e-6)break
    if(projT>=-1e-6){
     const t=round4(Math.max(0,projT))
     if(!out.times.length||t-out.times.at(-1)>.001){
      out.times.push(t)
      if(((k-downbeat)%4+4)%4===0)out.strong.push(t)
      if(out.times.length>=cap)break
     }
    }
   }
   if(out.sourceDrops?.length){
    for(const d of out.sourceDrops){
     if(d.t>=srcFrom&&d.t<srcTo){
      const projT=round4(projBase+(d.t-srcFrom))
      if(projT>=0&&projT<=totalDur&&out.drops.length<64)out.drops.push(projT)
     }
    }
   }
   projBase+=passLen
   pass++
  }
  return out
 }

 function splitClips(clips,beatTimes,step=4,scope='all',selectedIndex=0,RetimeMod=null,CutsMod=null){
  const R=RetimeMod||(typeof Retime!=='undefined'?Retime:require('./retime'))
  const C=CutsMod||(typeof Cuts!=='undefined'?Cuts:require('./cuts'))
  const stride=Math.max(1,Math.round(step)||4)
  const picks=(beatTimes||[]).filter((_,i)=>i%stride===0)
  const arr=[]
  let cutCount=0
  for(let i=0;i<clips.length;i++){
   const a=clips[i]
   if(scope==='selected'&&i!==selectedIndex){arr.push(structuredClone(a));continue}
   const clipStart=C.at(clips,i),clipEnd=C.at(clips,i+1)
   let prev=clipStart,first=true
   for(const t of picks){
    if(t<=prev+.08)continue
    if(t>=clipEnd-.08)break
    if(!C.canSplit(clips,i,t))continue
    arr.push({...R.part(a,R.source(a,prev-clipStart),R.source(a,t-clipStart)),enter:first?a.enter:undefined})
    prev=t;first=false;cutCount++
    if(arr.length>=60)throw Error('Quá nhiều nhịp (vượt 60 đoạn). Chọn 2 hoặc 4 nhịp, hoặc chỉ cắt đoạn đang chọn.')
   }
   arr.push({...R.part(a,R.source(a,prev-clipStart),a.end),enter:first?a.enter:undefined})
   if(arr.length>60)throw Error('Vượt 60 đoạn. Dùng ít video hơn hoặc chọn nhịp thưa hơn.')
  }
  return {clips:arr,cutCount}
 }

 function snapTime(t,beatTimes,scale,alt=false,enabled=true,CutsMod=null){
  if(!enabled||alt||!Array.isArray(beatTimes)||!beatTimes.length)return t
  const C=CutsMod||(typeof Cuts!=='undefined'?Cuts:require('./cuts'))
  return C.snap(t,[0],beatTimes,scale)
 }

 return {detect,project,splitClips,snapTime,maxBeats}
})()
if(typeof module!=='undefined')module.exports=Beats
