'use strict'
window.VietCutCanvas=(function(){
 const make=(w=2,h=2)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}
 const bufA=make(),ctxA=bufA.getContext('2d',{willReadFrequently:true})
 const bufB=make(),ctxB=bufB.getContext('2d',{willReadFrequently:true})
 const scratch=make(),ctxS=scratch.getContext('2d',{willReadFrequently:true})
 const edgeCanv=make(320,180),ctxE=edgeCanv.getContext('2d',{willReadFrequently:true})
 const pixCanv=make(64,36),ctxP=pixCanv.getContext('2d')

 // Pre-baked 256x256 tileable film grain canvas (zero per-frame allocation)
 const grainCanv=make(256,256),ctxG=grainCanv.getContext('2d')
 ;(function buildGrain(){
  const img=ctxG.createImageData(256,256),d=img.data
  let seed=1337
  const rnd=()=>(seed=(seed*1664525+1013904223)>>>0)/4294967296
  for(let i=0;i<d.length;i+=4){
   const v=(rnd()*255)|0
   d[i]=d[i+1]=d[i+2]=v;d[i+3]=255
  }
  ctxG.putImageData(img,0,0)
 })()

 function syncSize(c,w,h){if(c.width!==w||c.height!==h){c.width=w;c.height=h}}

 function drawVideoFit(ctx,vid,c,w,h,extraScale=1,dx=0,dy=0,rot=0){
  const vw=vid.videoWidth||vid.naturalWidth||w,vh=vid.videoHeight||vid.naturalHeight||h
  const zoom=(c.zoom||1)*extraScale
  const W=w*zoom,H=h*zoom
  const s=c.fit==='contain'?Math.min(W/vw,H/vh):Math.max(W/vw,H/vh)
  const dw=vw*s,dh=vh*s
  ctx.save()
  ctx.translate(w/2+dx,h/2+dy)
  if(rot)ctx.rotate(rot)
  ctx.drawImage(vid,-dw/2,-dh/2,dw,dh)
  ctx.restore()
 }

 function applyColorTint(ctx,temp,tint,w,h){
  if(Math.abs(temp)<=.005&&Math.abs(tint)<=.005)return
  ctx.save()
  ctx.globalCompositeOperation='soft-light'
  if(temp>.005){
   ctx.fillStyle='rgba(255,142,40,'+(Math.min(.5,temp*.38))+')'
   ctx.fillRect(0,0,w,h)
  }else if(temp<-.005){
   ctx.fillStyle='rgba(36,134,255,'+(Math.min(.5,-temp*.38))+')'
   ctx.fillRect(0,0,w,h)
  }
  if(tint>.005){
   ctx.fillStyle='rgba(232,54,210,'+(Math.min(.45,tint*.32))+')'
   ctx.fillRect(0,0,w,h)
  }else if(tint<-.005){
   ctx.fillStyle='rgba(44,218,118,'+(Math.min(.45,-tint*.3))+')'
   ctx.fillRect(0,0,w,h)
  }
  ctx.restore()
 }

 function applyGrain(ctx,w,h,alpha,t){
  if(alpha<=.005)return
  const f=Math.floor(t*24)
  const ox=-((f*73)%256),oy=-((f*137)%256)
  ctx.save()
  ctx.globalCompositeOperation='overlay'
  ctx.globalAlpha=Math.min(.55,alpha)
  for(let y=oy;y<h;y+=256){
   for(let x=ox;x<w;x+=256)ctx.drawImage(grainCanv,x,y)
  }
  ctx.restore()
 }

 function applyScanlines(ctx,w,h,spacing,alpha){
  ctx.save()
  ctx.fillStyle='rgba(0,0,0,'+alpha+')'
  for(let y=0;y<h;y+=spacing)ctx.fillRect(0,y,w,1)
  ctx.restore()
 }

 function applyVignette(ctx,w,h,inten){
  const cx=w/2,cy=h/2,r=Math.hypot(cx,cy)
  const g=ctx.createRadialGradient(cx,cy,r*(.36-.12*inten),cx,cy,r*1.02)
  g.addColorStop(0,'rgba(0,0,0,0)')
  g.addColorStop(1,'rgba(0,0,0,'+(Math.min(.92,.35+.52*inten))+')')
  ctx.fillStyle=g
  ctx.fillRect(0,0,w,h)
 }

 function applyRgbShift(ctx,w,h,px,py){
  if(px===0&&py===0)return
  const img=ctx.getImageData(0,0,w,h),src=img.data
  const out=ctx.createImageData(w,h),dst=out.data
  const w4=w*4
  for(let y=0;y<h;y++){
   const yr=Math.min(h-1,Math.max(0,y+py))*w4
   const yg=y*w4
   const yb=Math.min(h-1,Math.max(0,y-py))*w4
   for(let x=0;x<w;x++){
    const o=yg+x*4
    const xr=Math.min(w-1,Math.max(0,x+px))*4
    const xb=Math.min(w-1,Math.max(0,x-px))*4
    dst[o]=src[yr+xr]
    dst[o+1]=src[yg+x*4+1]
    dst[o+2]=src[yb+xb+2]
    dst[o+3]=255
   }
  }
  ctx.putImageData(out,0,0)
 }

 function applyNeonEdge(ctx,srcCanv,w,h,inten){
  const ew=Math.min(320,w),eh=Math.max(2,Math.round(ew*h/w))
  syncSize(edgeCanv,ew,eh)
  ctxE.drawImage(srcCanv,0,0,ew,eh)
  const img=ctxE.getImageData(0,0,ew,eh),d=img.data
  const out=ctxE.createImageData(ew,eh),o=out.data
  const gray=new Uint8Array(ew*eh)
  for(let i=0,p=0;i<gray.length;i++,p+=4)gray[i]=(d[p]*77+d[p+1]*150+d[p+2]*29)>>8
  for(let y=1;y<eh-1;y++){
   const row=y*ew
   for(let x=1;x<ew-1;x++){
    const idx=row+x
    const gx=-gray[idx-ew-1]+gray[idx-ew+1]-2*gray[idx-1]+2*gray[idx+1]-gray[idx+ew-1]+gray[idx+ew+1]
    const gy=-gray[idx-ew-1]-2*gray[idx-ew]-gray[idx-ew+1]+gray[idx+ew-1]+2*gray[idx+ew]+gray[idx+ew+1]
    const mag=Math.min(255,(Math.abs(gx)+Math.abs(gy))>>1)
    const p=idx*4
    if(mag>36){
     const boost=Math.min(2.2,mag/90)
     o[p]=Math.min(255,d[p]*boost+45)
     o[p+1]=Math.min(255,d[p+1]*boost+25)
     o[p+2]=Math.min(255,d[p+2]*boost+65)
     o[p+3]=255
    }else{
     o[p]=o[p+1]=o[p+2]=0;o[p+3]=255
    }
   }
  }
  ctxE.putImageData(out,0,0)
  ctx.save()
  ctx.fillStyle='rgba(0,0,0,'+(.18*inten)+')'
  ctx.fillRect(0,0,w,h)
  ctx.globalCompositeOperation='screen'
  ctx.globalAlpha=Math.min(.95,.35+.6*inten)
  ctx.filter='blur('+Math.max(1,h*.0025)+'px)'
  ctx.drawImage(edgeCanv,0,0,w,h)
  ctx.restore()
 }

 function applySingleFx(targetCanv,ctx,fxItem,localT,w,h){
  const FX=window.VietCutFX
  const fx=fxItem.id,inten=fxItem.intensity,spd=fxItem.speed
  if(FX.seasonalFX.some(x=>x.id===fx)){
   if(fx==='postcard'){
    const k=.18*inten
    syncSize(scratch,w,h);ctxS.setTransform(1,0,0,1,0,0);ctxS.filter='none';ctxS.globalAlpha=1
    ctxS.drawImage(targetCanv,0,0)
    ctx.drawImage(scratch,-w*k*(.5-.5*Math.cos(Math.PI*localT/fxItem.duration)),-h*k/2,w*(1+k),h*(1+k))
   }
   FX.paintDecor(ctx,fx,w,h,fxItem.duration,localT,inten,spd)
  }else if(fx==='shake'){
   const sh=FX.evalShake(inten,spd,localT,w,h)
   syncSize(scratch,w,h);ctxS.setTransform(1,0,0,1,0,0);ctxS.drawImage(targetCanv,0,0)
   ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)
   const sc=Math.max(sh.ow/w,sh.oh/h)
   ctx.save();ctx.translate(w/2-sh.dx,h/2-sh.dy);ctx.scale(sc,sc);ctx.drawImage(scratch,-w/2,-h/2);ctx.restore()
  }else if(fx==='rgb'){
   const px=Math.max(1,Math.round(w*.012*inten)),py=Math.round(h*.0025*inten)
   applyRgbShift(ctx,w,h,px,py)
  }else if(fx==='glitch'){
   const freq=3.5*spd,phase=((localT*freq)%1+1)%1
   if(phase<.36){
    const px=Math.max(2,Math.round(w*.018*inten)),py=Math.max(1,Math.round(h*.004*inten))
    applyRgbShift(ctx,w,h,px,py)
    const f=Math.floor(localT*24)
    syncSize(scratch,w,h);ctxS.drawImage(targetCanv,0,0)
    for(let k=0;k<3;k++){
     const sy=Math.floor(((Math.sin(f*12.989+k*78.233)*.5+.5))*h*.85)
     const sh=Math.max(4,Math.floor(h*(.03+.04*((k+1)%2))))
     const shift=Math.round(Math.sin(f*31.7+k*19)*w*.035*inten)
     ctx.drawImage(scratch,0,sy,w,sh,shift,sy,w,sh)
    }
   }
   applyScanlines(ctx,w,h,Math.max(3,Math.round(h/180)),.24*inten)
   applyGrain(ctx,w,h,.26*inten,localT)
  }else if(fx==='vhs'){
   ctx.save()
   ctx.fillStyle='rgba(195,95,145,'+(.09*inten)+')'
   ctx.globalCompositeOperation='soft-light'
   ctx.fillRect(0,0,w,h)
   ctx.restore()
   const px=Math.max(1,Math.round(w*.005*inten))
   applyRgbShift(ctx,w,h,px,0)
   applyScanlines(ctx,w,h,Math.max(3,Math.round(h/180)),.22*inten)
   applyGrain(ctx,w,h,.28*inten,localT)
   applyVignette(ctx,w,h,inten*.85)
  }else if(fx==='bloom'){
   const sig=Math.max(3,Math.round(h*.02*(.4+.6*inten)))
   syncSize(scratch,w,h)
   ctxS.setTransform(1,0,0,1,0,0);ctxS.filter='blur('+sig+'px)';ctxS.drawImage(targetCanv,0,0);ctxS.filter='none'
   ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=Math.min(.85,.18+.52*inten);ctx.drawImage(scratch,0,0);ctx.restore()
  }else if(fx==='film'){
   applyColorTint(ctx,.42*inten,.08*inten,w,h)
   const fl=.055*inten*Math.sin(localT*11*spd)*Math.cos(localT*11*spd*.37)
   if(Math.abs(fl)>.003){
    ctx.fillStyle=fl>0?'rgba(255,245,225,'+fl+')':'rgba(0,0,0,'+(-fl)+')'
    ctx.fillRect(0,0,w,h)
   }
   applyGrain(ctx,w,h,.34*inten,localT)
   applyVignette(ctx,w,h,inten*.8)
  }else if(fx==='flash'){
   const a=.68*inten*FX.evalPulse(spd,localT,2)
   if(a>.005){ctx.fillStyle='rgba(255,255,255,'+Math.min(.95,a)+')';ctx.fillRect(0,0,w,h)}
  }else if(fx==='blackflash'){
   const a=.88*inten*FX.evalPulse(spd,localT,2.5)
   if(a>.005){ctx.fillStyle='rgba(0,0,0,'+Math.min(.96,a)+')';ctx.fillRect(0,0,w,h)}
  }else if(fx==='neon'){
   applyNeonEdge(ctx,targetCanv,w,h,inten)
  }else if(fx==='vignette'){
   applyVignette(ctx,w,h,inten)
  }else if(fx==='mirror'){
   const half=Math.floor(w/2)
   syncSize(scratch,w,h);ctxS.drawImage(targetCanv,0,0)
   ctx.save();ctx.translate(w,0);ctx.scale(-1,1);ctx.drawImage(scratch,0,0,half,h,0,0,w-half,h);ctx.restore()
  }else if(fx==='split3'){
   const bh1=Math.floor(h/3),bh2=h-2*bh1
   const y1=Math.floor((h-bh1)/2),y2=Math.floor((h-bh2)/2)
   syncSize(scratch,w,h);ctxS.drawImage(targetCanv,0,0)
   ctx.drawImage(scratch,0,y1,w,bh1,0,0,w,bh1)
   ctx.drawImage(scratch,0,y2,w,bh2,0,bh1,w,bh2)
   ctx.drawImage(scratch,0,y1,w,bh1,0,bh1+bh2,w,bh1)
   ctx.fillStyle='rgba(0,0,0,0.18)';ctx.fillRect(0,0,w,bh1);ctx.fillRect(0,bh1+bh2,w,bh1)
  }else if(fx==='cinema'){
   const bar=Math.max(2,Math.round(h*(.06+.09*inten)))
   ctx.fillStyle='#000';ctx.fillRect(0,0,w,bar);ctx.fillRect(0,h-bar,w,bar)
  }else if(fx==='blur'){
   const sig=Math.max(1,Math.round(h*.024*inten))
   syncSize(scratch,w,h)
   ctxS.setTransform(1,0,0,1,0,0);ctxS.filter='blur('+sig+'px)';ctxS.drawImage(targetCanv,0,0);ctxS.filter='none'
   ctx.drawImage(scratch,0,0)
  }
 }

 const masks=new Map()
 function drawMask(ctx,c,w,h,overlay){
  const key=[c.mask,c.maskSize,w,h].join('/')
  let image=masks.get(key)
  if(!image){
   image=document.createElement('canvas');image.width=w;image.height=h
   const g=image.getContext('2d'),rgba=g.createImageData(w,h)
   const alpha=window.VietCutFX.maskAlpha(c.mask,c.maskSize,w,h)
   for(let i=0;i<alpha.length;i++)rgba.data[i*4+3]=255-alpha[i]
   g.putImageData(rgba,0,0)
   if(masks.size>=6)masks.delete(masks.keys().next().value)
   masks.set(key,image)
  }
  ctx.save();ctx.globalCompositeOperation=overlay?'destination-out':'source-over'
  ctx.drawImage(image,0,0);ctx.restore()
 }
 function renderClipToBuffer(targetCanv,ctx,vid,c,localT,clipDur,w,h,overlay=false){
  const FX=window.VietCutFX
  syncSize(targetCanv,w,h)
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none'
  ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)
  if(!vid||vid.readyState<2)return

  const norm=FX.normalizeClipFx(c)
  const anim=FX.evalAnim(norm.anim,norm.animDur,localT,clipDur,w,h)

  // 1. Base video + Look filter + Animation transform
  const cssFilter='brightness('+(c.light??1)+') contrast('+(c.contrast??1)+') saturate('+(c.sat??1)+')'
  ctx.save()
  ctx.filter=cssFilter
  drawVideoFit(ctx,vid,c,w,h,anim.scale,anim.tx,anim.ty,anim.rot)
  ctx.restore()

  // 2. Color Temperature & Tint
  applyColorTint(ctx,norm.temp,norm.tint,w,h)
  if(norm.lutId)window.VietCutCube?.paint(ctx,norm.lutId,norm.lutMix,w,h)

  // 3. Opening Blur Animation
  if(anim.blurAlpha>.01){
   syncSize(scratch,w,h)
   ctxS.setTransform(1,0,0,1,0,0);ctxS.globalAlpha=1;ctxS.filter='blur('+Math.max(2,anim.blurSigma*.75)+'px)'
   ctxS.drawImage(targetCanv,0,0);ctxS.filter='none'
   ctx.save();ctx.globalAlpha=anim.blurAlpha;ctx.drawImage(scratch,0,0);ctx.restore()
  }

  // 4. Stacked Video Effects (up to 4 stacked CapCut FX!)
  for(const fxItem of norm.fxStack)applySingleFx(targetCanv,ctx,{...fxItem,duration:clipDur},localT,w,h)

  // 5. Per-clip Fade In/Out
  const fd=Math.min(c.fade||0,clipDur/2)
  if(fd>0){
   const alpha=FX.clamp(Math.min(localT,clipDur-localT)/fd,0,1)
   if(alpha<1){ctx.fillStyle='rgba(0,0,0,'+(1-alpha)+')';ctx.fillRect(0,0,w,h)}
  }
 if(norm.mask!=='none')drawMask(ctx,norm,w,h,overlay)
 }

 function composeTransition(ctx,a,b,trans,p,w,h){
  p=Math.max(0,Math.min(1,p))
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none'
  ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)

  if(trans==='fade'){ctx.drawImage(a,0,0);ctx.globalAlpha=p;ctx.drawImage(b,0,0)}
  else if(trans==='fadewhite'){
   if(p<.5){ctx.drawImage(a,0,0);ctx.fillStyle='rgba(255,255,255,'+(p*2)+')';ctx.fillRect(0,0,w,h)}
   else{ctx.drawImage(b,0,0);ctx.fillStyle='rgba(255,255,255,'+((1-p)*2)+')';ctx.fillRect(0,0,w,h)}
  }else if(trans==='fadeblack'){
   if(p<.5){ctx.drawImage(a,0,0);ctx.fillStyle='rgba(0,0,0,'+(p*2)+')';ctx.fillRect(0,0,w,h)}
   else{ctx.drawImage(b,0,0);ctx.fillStyle='rgba(0,0,0,'+((1-p)*2)+')';ctx.fillRect(0,0,w,h)}
  }else if(trans==='zoomin'){
   const sA=1+1.25*p,sB=.86+.14*p
   ctx.save();ctx.globalAlpha=1-p;ctx.translate(w/2,h/2);ctx.scale(sA,sA);ctx.drawImage(a,-w/2,-h/2);ctx.restore()
   ctx.save();ctx.globalAlpha=p;ctx.translate(w/2,h/2);ctx.scale(sB,sB);ctx.drawImage(b,-w/2,-h/2);ctx.restore()
  }else if(trans==='slideleft'){ctx.drawImage(a,-p*w,0);ctx.drawImage(b,(1-p)*w,0)}
  else if(trans==='slideright'){ctx.drawImage(a,p*w,0);ctx.drawImage(b,-(1-p)*w,0)}
  else if(trans==='slideup'){ctx.drawImage(a,0,-p*h);ctx.drawImage(b,0,(1-p)*h)}
  else if(trans==='slidedown'){ctx.drawImage(a,0,p*h);ctx.drawImage(b,0,(p-1)*h)}
  else if(['wiperight','wipeup','wipedown'].includes(trans)){
   ctx.drawImage(a,0,0);ctx.save();ctx.beginPath()
   if(trans==='wiperight')ctx.rect(0,0,p*w,h)
   else ctx.rect(0,trans==='wipeup'?(1-p)*h:0,w,p*h)
   ctx.clip();ctx.drawImage(b,0,0);ctx.restore()
  }
  else if(trans==='wipeleft'){ctx.drawImage(a,0,0);ctx.save();ctx.beginPath();ctx.rect(w*(1-p),0,w*p,h);ctx.clip();ctx.drawImage(b,0,0);ctx.restore()}
  else if(trans==='circleopen'){ctx.drawImage(a,0,0);ctx.save();ctx.beginPath();ctx.arc(w/2,h/2,p*Math.hypot(w/2,h/2),0,Math.PI*2);ctx.clip();ctx.drawImage(b,0,0);ctx.restore()}
  else if(trans==='hblur'){
   const blur=Math.sin(p*Math.PI)*Math.max(4,w*.022)
   ctx.save();ctx.filter='blur('+blur+'px)';ctx.drawImage(a,0,0);ctx.globalAlpha=p;ctx.drawImage(b,0,0);ctx.restore()
  }else if(trans==='pixelize'){
   const bs=Math.max(1,Math.round(Math.sin(p*Math.PI)*Math.min(w,h)*.06))
   if(bs<=1){ctx.drawImage(a,0,0);ctx.globalAlpha=p;ctx.drawImage(b,0,0)}
   else{
    const pw=Math.max(4,Math.round(w/bs)),ph=Math.max(4,Math.round(h/bs))
    syncSize(pixCanv,pw,ph);ctxP.clearRect(0,0,pw,ph)
    ctxP.globalAlpha=1;ctxP.drawImage(a,0,0,pw,ph);ctxP.globalAlpha=p;ctxP.drawImage(b,0,0,pw,ph)
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(pixCanv,0,0,w,h);ctx.restore()
   }
  }else if(trans==='radial'){
   ctx.drawImage(a,0,0);const r=Math.hypot(w,h)
   ctx.save();ctx.beginPath();ctx.moveTo(w/2,h/2);ctx.arc(w/2,h/2,r,-Math.PI/2,-Math.PI/2+p*Math.PI*2);ctx.closePath();ctx.clip();ctx.drawImage(b,0,0);ctx.restore()
  }else ctx.drawImage(p<.5?a:b,0,0)
  ctx.globalAlpha=1
 }

 // --- CAPCUT TEXT RENDERER ON CANVAS (Curved / Circular / Wave / Hoa chữ / In-Out) ---
 function roundRectPath(ctx,x,y,rw,rh,r){
  r=Math.min(r,rw/2,rh/2)
  ctx.beginPath()
  ctx.moveTo(x+r,y);ctx.arcTo(x+rw,y,x+rw,y+rh,r);ctx.arcTo(x+rw,y+rh,x,y+rh,r)
  ctx.arcTo(x,y+rh,x,y,r);ctx.arcTo(x,y,x+rw,y,r);ctx.closePath()
 }

 function drawGlyphStyled(ctx,text,x,y,fs,t,karaokeFill){
  ctx.lineJoin='round';ctx.lineCap='round'
  if(t.style==='neon'){
   ctx.save()
   ctx.shadowColor=t.accent;ctx.shadowBlur=fs*.38
   ctx.strokeStyle=t.accent;ctx.lineWidth=Math.max(2,fs*.1)
   ctx.strokeText(text,x,y)
   ctx.shadowBlur=fs*.18;ctx.fillStyle=t.color;ctx.fillText(text,x,y)
   ctx.restore()
  }else if(t.style==='stroke'){
   ctx.strokeStyle=t.accent;ctx.lineWidth=Math.max(3,fs*.16)
   ctx.strokeText(text,x,y)
   ctx.fillStyle=t.color;ctx.fillText(text,x,y)
  }else if(t.style==='gold'){
   const g=ctx.createLinearGradient(x,y-fs*.55,x,y+fs*.55)
   g.addColorStop(0,'#fff3b0');g.addColorStop(.45,'#ffd166');g.addColorStop(.8,'#f4a261');g.addColorStop(1,'#b5651d')
   ctx.strokeStyle='#3d1e05';ctx.lineWidth=Math.max(2,fs*.11)
   ctx.strokeText(text,x,y)
   ctx.save();ctx.shadowColor='rgba(0,0,0,0.65)';ctx.shadowOffsetX=2;ctx.shadowOffsetY=3;ctx.shadowBlur=4
   ctx.fillStyle=g;ctx.fillText(text,x,y);ctx.restore()
  }else if(t.style==='comic'){
   const off=Math.max(2,fs*.09)
   ctx.fillStyle=t.accent;ctx.fillText(text,x+off,y+off)
   ctx.strokeStyle='#000';ctx.lineWidth=Math.max(3,fs*.12);ctx.strokeText(text,x,y)
   ctx.fillStyle=t.color;ctx.fillText(text,x,y)
  }else if(t.style==='highlight'){
   ctx.fillStyle='#101318';ctx.fillText(text,x,y)
  }else if(t.style==='karaoke'){
   ctx.strokeStyle='#000';ctx.lineWidth=Math.max(2,fs*.12);ctx.strokeText(text,x,y)
   ctx.fillStyle=karaokeFill?t.accent:t.color;ctx.fillText(text,x,y)
  }else if(t.style==='box'){
   ctx.fillStyle=t.color;ctx.fillText(text,x,y)
  }else{
   ctx.save();ctx.shadowColor='rgba(0,0,0,0.78)';ctx.shadowOffsetX=2;ctx.shadowOffsetY=2;ctx.shadowBlur=3
   ctx.fillStyle=t.color;ctx.fillText(text,x,y);ctx.restore()
  }
 }

 function renderTitles(ctx,titles,pos,w,h){
  const FX=window.VietCutFX
  if(!Array.isArray(titles)||!titles.length)return
  const active=titles.map((raw,i)=>({t:FX.normalizeTitle(raw),i})).filter(o=>o.t.text.trim()&&pos>=o.t.start&&pos<o.t.end)
  if(!active.length)return
  active.sort((a,b)=>a.t.lane-b.t.lane||a.i-b.i)

  const baseUnit=Math.min(w,h)
  for(const {t} of active){
   const localT=pos-t.start
   const an=FX.evalTextAnim(t,localT,w,h)
   if(an.alpha<=.005)continue
   const fs=Math.max(10,Math.round(baseUnit*t.size/100))
   const cx=w*t.x/100+an.dx,cy=h*t.y/100+an.dy

   ctx.save()
   ctx.globalAlpha=FX.clamp(an.alpha,0,1)
   if(an.blurPx>.4)ctx.filter='blur('+Math.min(18,an.blurPx)+'px)'
   ctx.font='700 '+fs+'px "Segoe UI", Arial, sans-serif'
   ctx.textAlign='center';ctx.textBaseline='middle'

   ctx.translate(cx,cy)
   if(an.rotDeg)ctx.rotate(an.rotDeg*Math.PI/180)
   ctx.scale(an.scaleX,an.scaleY)

   const lines=t.text.split('\n')
   const lineH=fs*1.18
   const startY=-((lines.length-1)*lineH)/2
   const allChars=FX.splitGraphemes(t.text.replace(/\n/g,''))
   const maxChars=t.inAnim==='typewriter'?Math.ceil(allChars.length*an.revealRatio):allChars.length

   if(t.shape==='flat'){
    // Optional background pill for box & highlight styles
    if(t.style==='box'||t.style==='highlight'){
     let maxW=0
     for(const ln of lines)maxW=Math.max(maxW,ctx.measureText(ln).width)
     const padX=fs*.36,padY=fs*.22
     const bw=maxW+padX*2,bh=lines.length*lineH+padY*2-fs*.18
     ctx.fillStyle=t.style==='highlight'?t.accent:'rgba(0,0,0,0.62)'
     roundRectPath(ctx,-bw/2,-bh/2,bw,bh,fs*.22)
     ctx.fill()
    }
    let consumed=0
    for(let li=0;li<lines.length;li++){
     const chars=FX.splitGraphemes(lines[li])
     const shown=Math.max(0,Math.min(chars.length,maxChars-consumed))
     consumed+=chars.length
     const txt=chars.slice(0,shown).join('')
     if(!txt)continue
     const ly=startY+li*lineH
     if(t.style==='karaoke'){
      const fullW=ctx.measureText(txt).width
      drawGlyphStyled(ctx,txt,0,ly,fs,t,false)
      ctx.save()
      ctx.beginPath()
      ctx.rect(-fullW/2-fs,ly-lineH,fullW*an.karaoke+fs,lineH*2)
      ctx.clip()
      drawGlyphStyled(ctx,txt,0,ly,fs,t,true)
      ctx.restore()
     }else{
      drawGlyphStyled(ctx,txt,0,ly,fs,t,false)
     }
    }
   }else{
    // Curved / Arc Up / Arc Down / Circle Ring / Wave
    let globalIdx=0
    const totalCount=Math.max(1,allChars.length)
    for(let li=0;li<lines.length;li++){
     const chars=FX.splitGraphemes(lines[li])
     const placed=FX.layoutCurvedChars(chars,fs,t.shape,t.curve,0,startY+li*lineH,localT,ch=>ctx.measureText(ch).width)
     for(let ci=0;ci<placed.length;ci++){
      const p=placed[ci]
      if(globalIdx>=maxChars)break
      const isLit=t.style==='karaoke'&&(globalIdx/totalCount)<=an.karaoke
      if(p.ch!==' '){
       ctx.save()
       ctx.translate(p.x,p.y)
       ctx.rotate(p.angle)
       if(t.style==='box'||t.style==='highlight'){
        const cw=ctx.measureText(p.ch).width+fs*.24
        ctx.fillStyle=t.style==='highlight'?t.accent:'rgba(0,0,0,0.62)'
        roundRectPath(ctx,-cw/2,-fs*.6,cw,fs*1.2,fs*.18);ctx.fill()
       }
       drawGlyphStyled(ctx,p.ch,0,0,fs,t,isLit)
       ctx.restore()
      }
      globalIdx++
     }
    }
   }
   ctx.restore()
  }
 }

 function renderFrame(stage,state){
  const w=stage.width,h=stage.height
  if(!w||!h)return
  const ctx=stage.getContext('2d')
  if(!state||!state.clipA){
   ctx.fillStyle='#060709';ctx.fillRect(0,0,w,h);return
  }
  renderClipToBuffer(bufA,ctxA,state.vidA,state.clipA,state.localA,state.durA,w,h)
  if(state.clipB&&state.trans&&state.trans!=='none'&&state.progress>0){
   renderClipToBuffer(bufB,ctxB,state.vidB,state.clipB,state.localB,state.durB,w,h)
   if(window.VietCutFX.special(state.trans)){
    if(state.trans==='memory'){
     ctx.save();ctx.filter='grayscale('+Math.sin(Math.PI*state.progress)+')'
     ctx.drawImage(bufA,0,0);ctx.globalAlpha=state.progress;ctx.drawImage(bufB,0,0)
     ctx.restore()
    }else composeTransition(ctx,bufA,bufB,state.trans==='blizzard'?'fadewhite':'fade',state.progress,w,h)
    const dur=state.overlap||state.clipA.transDur||1
    window.VietCutFX.paintDecor(ctx,state.trans,w,h,dur,dur*state.progress)
   }else composeTransition(ctx,bufA,bufB,state.trans,state.progress,w,h)
  }else{
   ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none'
   ctx.drawImage(bufA,0,0)
  }
  for(const layer of state.overlays||[]){
   if(layer.vid.readyState<2)continue
   const box=window.VietCutFX.layerBox(layer.clip,w,h)
   renderClipToBuffer(bufB,ctxB,layer.vid,layer.clip,layer.local,layer.dur,box.width,box.height,true)
   ctx.save()
   ctx.setTransform(1,0,0,1,0,0);ctx.filter='none';ctx.globalAlpha=box.opacity
   ctx.globalCompositeOperation='source-over'
   ctx.drawImage(bufB,box.left,box.top,box.width,box.height)
   ctx.restore()
  }
  if(state.titles)renderTitles(ctx,state.titles,state.pos||0,w,h)
 }

 return {renderFrame}
})()
