'use strict'
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path')
const {secure,root}=require('./engine')
const tools=path.join(root,'portrait')
const bound=(v,a,b,d)=>Number.isFinite(+v)?Math.max(a,Math.min(b,+v)):d

// Prepare zero-mean template stats for fast single-pass ZNCC.
function prepTemplate(arr,w,h,step=1){
 const n=Math.ceil(w/step)*Math.ceil(h/step)
 const t0=new Float32Array(n)
 let sum=0,k=0
 for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){const v=arr[y*w+x];t0[k++]=v;sum+=v}
 const mean=sum/k
 let sq=0
 for(let i=0;i<k;i++){const d=t0[i]-mean;t0[i]=d;sq+=d*d}
 return {t0,norm:Math.sqrt(sq),w,h,step,n:k}
}
function znccAt(img,W,x0,y0,tpl){
 const {t0,norm,w,h,step,n}=tpl
 if(norm<1e-3)return 0
 let sumP=0,sumPP=0,dot=0,k=0
 for(let y=0;y<h;y+=step){
  let off=(y0+y)*W+x0
  for(let x=0;x<w;x+=step,off+=step){
   const p=img[off]
   sumP+=p;sumPP+=p*p;dot+=p*t0[k++]
  }
 }
 const varP=sumPP-(sumP*sumP)/n
 if(varP<=1e-3)return 0
 return dot/(norm*Math.sqrt(varP))
}
function downsample2(img,W,H){
 const w2=W>>1,h2=H>>1,out=new Uint8Array(w2*h2)
 for(let y=0;y<h2;y++){
  const r0=(y<<1)*W,r1=r0+W,o=y*w2
  for(let x=0;x<w2;x++){
   const x2=x<<1
   out[o+x]=(img[r0+x2]+img[r0+x2+1]+img[r1+x2]+img[r1+x2+1]+2)>>2
  }
 }
 return out
}
// Bilinearly sample a (tw x th) patch centered at (cx, cy) scaled by s.
function samplePatch(img,W,H,cx,cy,tw,th,s,out){
 const hw=(tw-1)*s*.5,hh=(th-1)*s*.5
 const xStart=cx-hw,yStart=cy-hh
 for(let j=0,k=0;j<th;j++){
  const fy=Math.max(0,Math.min(H-1.0001,yStart+j*s))
  const y0=fy|0,wy=fy-y0,r0=y0*W,r1=r0+W
  for(let i=0;i<tw;i++,k++){
   const fx=Math.max(0,Math.min(W-1.0001,xStart+i*s))
   const x0=fx|0,wx=fx-x0
   const a=img[r0+x0]*(1-wx)+img[r0+x0+1]*wx
   const b=img[r1+x0]*(1-wx)+img[r1+x0+1]*wx
   out[k]=a*(1-wy)+b*wy
  }
 }
 return out
}
function resizeTemplate(src,tw,th,nw,nh){
 const out=new Float32Array(nw*nh)
 const sx=tw>1&&nw>1?(tw-1)/(nw-1):0,sy=th>1&&nh>1?(th-1)/(nh-1):0
 for(let j=0,k=0;j<nh;j++){
  const fy=Math.min(th-1.0001,j*sy),y0=fy|0,wy=fy-y0,y1=Math.min(th-1,y0+1)
  for(let i=0;i<nw;i++,k++){
   const fx=Math.min(tw-1.0001,i*sx),x0=fx|0,wx=fx-x0,x1=Math.min(tw-1,x0+1)
   const a=src[y0*tw+x0]*(1-wx)+src[y0*tw+x1]*wx
   const b=src[y1*tw+x0]*(1-wx)+src[y1*tw+x1]*wx
   out[k]=a*(1-wy)+b*wy
  }
 }
 return out
}
function znccBuf(patch,tpl){
 const {t0,norm,n}=tpl
 if(norm<1e-3)return 0
 let sumP=0,sumPP=0,dot=0
 for(let i=0;i<n;i++){const p=patch[i];sumP+=p;sumPP+=p*p;dot+=p*t0[i]}
 const varP=sumPP-(sumP*sumP)/n
 if(varP<=1e-3)return 0
 return dot/(norm*Math.sqrt(varP))
}
function subpixel(sL,sC,sR){
 const d=sL-2*sC+sR
 if(Math.abs(d)<1e-6)return 0
 return Math.max(-.5,Math.min(.5,.5*(sL-sR)/d))
}

// Stateful single-direction NCC pyramid tracker.
function createTracker(initImg,W,H,box,opts={}){
 const minConf=bound(opts.minConf,.15,.95,.45)
 const maxLost=Math.max(2,Math.round(opts.maxLost??6))
 const tw=Math.max(8,Math.min(Math.floor(W*.75),Math.round(bound(box.w,.02,.9,.15)*W)))
 const th=Math.max(8,Math.min(Math.floor(H*.75),Math.round(bound(box.h,.02,.9,.15)*H)))
 let cx=bound((box.x+box.w/2)*W,tw/2,W-tw/2,W/2)
 let cy=bound((box.y+box.h/2)*H,th/2,H-th/2,H/2)
 const tInit=samplePatch(initImg,W,H,cx,cy,tw,th,1,new Float32Array(tw*th))
 const tCur=new Float32Array(tInit)
 const patchBuf=new Float32Array(tw*th)
 let tplCanon=prepTemplate(tCur,tw,th,1)
 if(tplCanon.norm<1e-2)throw Error('Vùng chọn quá đồng nhất, hãy chọn chủ thể có chi tiết rõ hơn.')
 let scale=1,vx=0,vy=0,lost=0
 const W2=W>>1,H2=H>>1
 let tplFine,tplCoarse
 function rebuild(){
  const nw=Math.max(8,Math.min(W-2,Math.round(tw*scale)))
  const nh=Math.max(8,Math.min(H-2,Math.round(th*scale)))
  const fineArr=nw===tw&&nh===th?tCur:resizeTemplate(tCur,tw,th,nw,nh)
  const fineStep=nw*nh>3200?2:1
  tplFine=prepTemplate(fineArr,nw,nh,fineStep)
  const cw=Math.max(4,nw>>1),ch=Math.max(4,nh>>1)
  const coarseArr=resizeTemplate(fineArr,nw,nh,cw,ch)
  tplCoarse=prepTemplate(coarseArr,cw,ch,1)
 }
 rebuild()
 return {
  anchor:()=>({x:cx/W,y:cy/H,s:1,c:1}),
  step(img){
   const img2=downsample2(img,W,H)
   const predX=Math.max(tplFine.w/2,Math.min(W-tplFine.w/2,cx+vx*.65))
   const predY=Math.max(tplFine.h/2,Math.min(H-tplFine.h/2,cy+vy*.65))
   // 1. Coarse search on half-res image (stride 2 then refine +-1).
   const cw=tplCoarse.w,ch=tplCoarse.h
   const r2=Math.max(12,Math.min(28,Math.round(Math.max(cw,ch)*.9)))
   const maxX2=W2-cw,maxY2=H2-ch
   const pcx2=Math.round(predX/2-cw/2),pcy2=Math.round(predY/2-ch/2)
   const xLo2=Math.max(0,pcx2-r2),xHi2=Math.min(maxX2,pcx2+r2)
   const yLo2=Math.max(0,pcy2-r2),yHi2=Math.min(maxY2,pcy2+r2)
   let bScore=-2,bx2=Math.max(0,Math.min(maxX2,pcx2)),by2=Math.max(0,Math.min(maxY2,pcy2))
   for(let y=yLo2;y<=yHi2;y+=2){
    for(let x=xLo2;x<=xHi2;x+=2){
     const s=znccAt(img2,W2,x,y,tplCoarse)
     if(s>bScore){bScore=s;bx2=x;by2=y}
    }
   }
   let rbx2=bx2,rby2=by2
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    if(!dx&&!dy)continue
    const x=bx2+dx,y=by2+dy
    if(x<0||y<0||x>maxX2||y>maxY2)continue
    const s=znccAt(img2,W2,x,y,tplCoarse)
    if(s>bScore){bScore=s;rbx2=x;rby2=y}
   }
   // 2. Fine search on full-res image (+-3px around 2x coarse peak).
   const fw=tplFine.w,fh=tplFine.h,maxX=W-fw,maxY=H-fh
   const fx0=Math.max(0,Math.min(maxX,rbx2*2)),fy0=Math.max(0,Math.min(maxY,rby2*2))
   let best=-2,bx=fx0,by=fy0
   const fxLo=Math.max(0,fx0-3),fxHi=Math.min(maxX,fx0+3)
   const fyLo=Math.max(0,fy0-3),fyHi=Math.min(maxY,fy0+3)
   for(let y=fyLo;y<=fyHi;y++){
    for(let x=fxLo;x<=fxHi;x++){
     const s=znccAt(img,W,x,y,tplFine)
     if(s>best){best=s;bx=x;by=y}
    }
   }
   // 3. Sub-pixel parabolic refinement.
   const sL=bx>0?znccAt(img,W,bx-1,by,tplFine):best
   const sR=bx<maxX?znccAt(img,W,bx+1,by,tplFine):best
   const sU=by>0?znccAt(img,W,bx,by-1,tplFine):best
   const sD=by<maxY?znccAt(img,W,bx,by+1,tplFine):best
   const ncx=bx+fw/2+subpixel(sL,best,sR)
   const ncy=by+fh/2+subpixel(sU,best,sD)
   const conf=Math.max(0,Math.min(1,best))
   if(conf<minConf){
    lost++
    return {x:ncx/W,y:ncy/H,s:scale,c:conf,lost:lost>=maxLost,lostCount:lost}
   }
   lost=0
   vx=vx*.5+(ncx-cx)*.5;vy=vy*.5+(ncy-cy)*.5
   cx=ncx;cy=ncy
   // 4. Lightweight scale estimation around current scale.
   samplePatch(img,W,H,cx,cy,tw,th,scale,patchBuf)
   const sCurr=znccBuf(patchBuf,tplCanon)
   let bestScale=scale,bestS=sCurr
   for(const f of [.955,1.045]){
    const cs=bound(scale*f,.4,2.5,scale)
    if(Math.abs(cs-scale)<.005)continue
    samplePatch(img,W,H,cx,cy,tw,th,cs,patchBuf)
    const sc=znccBuf(patchBuf,tplCanon)
    if(sc>bestS+.008){bestS=sc;bestScale=cs}
   }
   let dirty=false
   if(bestScale!==scale){
    scale=scale*.55+bestScale*.45
    dirty=true
   }
   // 5. Gradual template blend on high confidence (anchored lightly to initial template).
   if(conf>=.68){
    samplePatch(img,W,H,cx,cy,tw,th,scale,patchBuf)
    for(let i=0;i<tCur.length;i++)tCur[i]=tCur[i]*.95+patchBuf[i]*.04+tInit[i]*.01
    tplCanon=prepTemplate(tCur,tw,th,1)
    dirty=true
   }
   if(dirty)rebuild()
   return {x:cx/W,y:cy/H,s:scale,c:conf,lost:false,lostCount:0}
  }
 }
}

// Track an object across a source time range [from, to], anchored at `anchor` (source sec).
async function trackObject({file,from,to,anchor,box,fps,maxSide=320,minConf=.45,maxLost=6,job={}}){
 if(!file?.video)throw Error('Hãy chọn đoạn video hợp lệ để bám chủ thể.')
 const tFrom=bound(from,0,file.duration,0)
 const tTo=bound(to,tFrom,file.duration,file.duration)
 const dur=tTo-tFrom
 if(dur<.05)throw Error('Đoạn cần bám quá ngắn.')
 if(dur>600)throw Error('Chỉ hỗ trợ bám tối đa 10 phút mỗi lần.')
 const tAnchor=bound(anchor,tFrom,tTo,tFrom)
 if(!box||!(box.w>.01&&box.h>.01))throw Error('Hãy kéo một khung quanh chủ thể trước khi bám.')
 const ratio=Math.min(1,maxSide/Math.max(file.width,file.height))
 const W=Math.max(16,Math.round(file.width*ratio/2)*2)
 const H=Math.max(16,Math.round(file.height*ratio/2)*2)
 const rate=bound(fps,5,30,Math.min(30,Math.max(12,Math.round(file.fps||24))))
 const frameBytes=W*H
 const totalEst=Math.max(1,Math.ceil(dur*rate))
 const anchorIdx=Math.max(0,Math.min(totalEst-1,Math.round((tAnchor-tFrom)*rate)))
 const needBack=anchorIdx>0
 const t0=Date.now()
 let err='',frameIdx=0,tracker=null,lostAt=null,lostBackAt=null,stopped=false,initError=null
 const preFrames=[],forwardPts=[]
 const args=['-nostdin','-v','error',...secure,'-threads','2','-ss',String(tFrom),'-t',String(dur),'-i',file.path,
  '-map','0:'+file.index,'-an','-vf','fps='+rate+',scale='+W+':'+H+':flags=area,format=gray','-f','rawvideo','pipe:1']
 const proc=spawn('ffmpeg',args,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']})
 job.proc=proc
 if(job.cancelled)proc.kill()
 proc.stderr.on('data',d=>{err=(err+d).slice(-900)})
 let carry=Buffer.alloc(0)
 function onFrame(frame){
  const t=tFrom+frameIdx/rate
  if(needBack&&frameIdx<anchorIdx){
   preFrames.push(new Uint8Array(frame))
  }else if(frameIdx===anchorIdx){
   try{
    tracker=createTracker(frame,W,H,box,{minConf,maxLost})
   }catch(e){initError=e;stopped=true;proc.kill();return}
   const a=tracker.anchor()
   forwardPts.push({t,x:a.x,y:a.y,s:a.s,c:a.c})
   if(needBack)preFrames.push(new Uint8Array(frame))
  }else if(tracker&&!stopped){
   const r=tracker.step(frame)
   if(r.lost){
    const trim=r.lostCount-1
    if(trim>0)forwardPts.splice(Math.max(1,forwardPts.length-trim))
    lostAt=t-(r.lostCount-1)/rate
    stopped=true
    proc.kill()
    return
   }
   forwardPts.push({t,x:r.x,y:r.y,s:r.s,c:r.c})
  }
  frameIdx++
  job.progress=Math.min(98,Math.round(98*frameIdx/totalEst))
 }
 proc.stdout.on('data',chunk=>{
  if(stopped||job.cancelled)return
  let buf=carry.length?Buffer.concat([carry,chunk]):chunk
  let off=0
  while(off+frameBytes<=buf.length){
   onFrame(buf.subarray(off,off+frameBytes))
   off+=frameBytes
   if(stopped||job.cancelled)break
  }
  carry=off<buf.length?Buffer.from(buf.subarray(off)):Buffer.alloc(0)
 })
 await new Promise((resolve,reject)=>{
  proc.on('error',reject)
  proc.on('close',code=>{
   delete job.proc
   if(job.cancelled)return reject(Error('Đã hủy.'))
   if(initError)return reject(initError)
   if(code!==0&&!stopped)return reject(Error(err||'Không giải mã được video để bám chủ thể.'))
   resolve()
  })
 })
 if(!tracker){
  if(!preFrames.length)throw Error('Không đọc được khung hình tại thời điểm chọn.')
  const last=preFrames.at(-1),idx=preFrames.length-1
  tracker=createTracker(last,W,H,box,{minConf,maxLost})
  const a=tracker.anchor()
  forwardPts.push({t:tFrom+idx/rate,x:a.x,y:a.y,s:a.s,c:a.c})
 }
 // Backward pass if anchor was after start.
 const backPts=[]
 if(preFrames.length>1){
  const backTracker=createTracker(preFrames.at(-1),W,H,box,{minConf,maxLost})
  for(let i=preFrames.length-2;i>=0;i--){
   if(job.cancelled)throw Error('Đã hủy.')
   const t=tFrom+i/rate
   const r=backTracker.step(preFrames[i])
   if(r.lost){
    const trim=r.lostCount-1
    if(trim>0)backPts.splice(Math.max(0,backPts.length-trim))
    lostBackAt=t+(r.lostCount-1)/rate
    break
   }
   backPts.push({t,x:r.x,y:r.y,s:r.s,c:r.c})
  }
  backPts.reverse()
 }
 const points=[...backPts,...forwardPts]
 return {points,lostAt,lostBackAt,fps:rate,width:W,height:H,analyzedFrames:frameIdx,elapsedMs:Date.now()-t0}
}

// Track person centroid via bundled portrait.exe segmentation model (read-only reuse).
async function trackPerson({file,from,to,hz=5,job={}}){
 if(!file?.video)throw Error('Hãy chọn đoạn video có hình người.')
 const exe=path.join(tools,'portrait.exe')
 if(!fs.existsSync(exe))throw Error('Không tìm thấy mô hình tách người portrait.exe.')
 const tFrom=bound(from,0,file.duration,0)
 const tTo=bound(to,tFrom,file.duration,file.duration)
 const dur=tTo-tFrom
 if(dur<.05)throw Error('Đoạn video quá ngắn.')
 if(dur>600)throw Error('Chỉ hỗ trợ tự bám người tối đa 10 phút mỗi lần.')
 const rate=bound(hz,2,12,5)
 const totalEst=Math.max(1,Math.ceil(dur*rate))
 const frameBytes=256*144
 const children=[]
 let err='',firstError=null,frames=0,detected=0,covSum=0
 const points=[]
 function stop(){for(const p of children)if(p.exitCode===null)p.kill()}
 job.proc={kill:stop}
 const exits=[]
 function child(bin,args,cwd){
  const p=spawn(bin,args,{cwd,windowsHide:true,stdio:['pipe','pipe','pipe']})
  children.push(p)
  p.stderr.on('data',b=>{err=(err+b.toString()).slice(-900)})
  p.stdin.on('error',()=>{});p.stdout.on('error',()=>{})
  exits.push(new Promise(resolve=>{
   p.on('error',e=>{firstError??=e.message;stop();resolve()})
   p.on('close',code=>{if(code!==0){firstError??=err||'Lỗi nhận diện người ('+code+').';stop()}resolve()})
  }))
  return p
 }
 if(job.cancelled)throw Error('Đã hủy.')
 const raw=child('ffmpeg',['-nostdin','-v','error',...secure,'-threads','2','-ss',String(tFrom),'-t',String(dur),'-i',file.path,'-map','0:'+file.index,'-an','-vf','fps='+rate+':round=up,scale=256:144:flags=bilinear,format=rgb24','-f','rawvideo','pipe:1'],root)
 const ai=child(exe,['0.37','0.51'],tools)
 raw.stdout.pipe(ai.stdin)
 let carry=Buffer.alloc(0)
 ai.stdout.on('data',chunk=>{
  let buf=carry.length?Buffer.concat([carry,chunk]):chunk
  let off=0
  while(off+frameBytes<=buf.length){
   const m=buf.subarray(off,off+frameBytes)
   let sumW=0,sumX=0,sumY=0
   for(let y=0,k=0;y<144;y++){
    for(let x=0;x<256;x++,k++){
     const v=m[k]
     if(v>64){sumW+=v;sumX+=v*(x+.5);sumY+=v*(y+.5)}
    }
   }
   const cov=sumW/(255*frameBytes)
   covSum+=cov
   const conf=cov<.012?0:Math.min(1,cov/.06)
   if(conf>0)detected++
   points.push({
    t:tFrom+frames/rate,
    x:sumW>0?(sumX/sumW)/256:.5,
    y:sumW>0?(sumY/sumW)/144:.5,
    s:1,
    c:conf
   })
   frames++
   job.progress=Math.min(98,Math.round(98*frames/totalEst))
   off+=frameBytes
  }
  carry=off<buf.length?Buffer.from(buf.subarray(off)):Buffer.alloc(0)
 })
 await Promise.all(exits)
 delete job.proc
 if(job.cancelled)throw Error('Đã hủy.')
 if(firstError||!frames)throw Error(firstError||'Không đọc được khung hình để nhận diện người.')
 if(!detected)throw Error('Không nhận diện được người rõ ràng trong đoạn này.')
 return {points,fps:rate,detectedFrames:detected,totalFrames:frames,coverage:covSum/frames}
}

module.exports={trackObject,trackPerson,createTracker}
