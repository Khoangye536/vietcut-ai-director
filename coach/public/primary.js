'use strict'
// Main-track camera and speed controls. Project edits always use the normal
// undo stack. The curve editor keeps its own draft until the user applies it.
const Primary=(()=>{
 const R=Retime
 const fmt=x=>Number(x.toFixed(2))+'×'
 const gTime=(c,i=selected)=>limit(pos-at(i),0,Math.max(0,duration(c)-.001))
 const src=c=>R.source(c,gTime(c))
 const inside=c=>pos>=at(selected)-1e-7&&pos<at(selected)+duration(c)
 const curveIcon='<svg width="19" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 13C9 13 10 3 19 3"/><circle cx="10" cy="8" r="2" fill="#162633"/></svg>'
 function speedButton(c){
  return '<button class="speedOpen block" data-act="ramp" title="Chỉnh đường cong tốc độ (R)">'+curveIcon+'Speed Ramp<span class="space"></span><span id="clipRate">'+(c.ramp?.length?'Đường cong':fmt(c.speed))+'</span>›</button>'
 }
 function inspector(c){
  const u=gTime(c),view=R.sample(c,u),list=R.camera(c)
  const hasPan=Math.abs(view.panX-.5)>1e-4||Math.abs(view.panY-.5)>1e-4||list.some(k=>Math.abs(k.panX-.5)>1e-4||Math.abs(k.panY-.5)>1e-4)
  const moved=Math.abs(view.ox)>1e-4||Math.abs(view.oy)>1e-4||Math.abs(view.zoom-1)>1e-4||hasPan
  return speedButton(c)+'<section class="mainCamera"><div class="camTop"><b>Máy quay · V1</b><small id="camCount">'+R.visible(c).length+' mốc</small></div>'+
   '<div class="camButtons"><button data-act="camPrev" title="Mốc trước" aria-label="Mốc trước">‹</button>'+btn('camMark','◇ Đặt mốc')+'<button data-act="camNext" title="Mốc tiếp" aria-label="Mốc tiếp">›</button></div>'+
   '<label class="camHead"><input type="range" aria-label="Vị trí trong đoạn V1" id="camScrub" min="0" max="'+Math.max(0,duration(c)-.001)+'" step=".001" value="'+u+'"><output id="camClock">'+stamp(u)+'</output></label>'+
   slider('Phóng to','zoom',view.zoom,20,300)+
   slider('Vị trí ngang','ox',view.ox,-100,100)+
   slider('Vị trí dọc','oy',view.oy,-100,100)+
   (hasPan?slider('Tâm ngang','panX',view.panX,0,100)+slider('Tâm dọc','panY',view.panY,0,100):'')+
   (moved?btn('camCenter','Đặt lại khung hình (100% · giữa)','reset','block flat camClear'):'')+
   (list.length?'<label class="camEase">Nhịp máy<select id="camEase">'+opts([['linear','Đều'],['smooth','Êm hai đầu'],['hold','Giữ rồi đổi']],c.camEase||'linear')+'</select></label>'+btn('camClear','Gỡ mốc · giữ khung này','','block flat camClear'):'<div class="camPresets">'+btn('camZoom','Zoom gần')+btn('camPan','Lướt ngang')+'</div>')+
   '<p class="camHint">Kéo trực tiếp hình trên trình xem để di chuyển, cuộn chuột để phóng to/thu nhỏ, kéo 4 góc để co giãn. Phần lố khỏi khung video hiện mờ kèm viền cảnh báo. Khi đã Đặt mốc (K), chỉnh hình ở thời điểm mới sẽ tự ghi mốc.</p>'+
   (P.ratio!=='16:9'?'<button class="reframeBtn block" data-act="autoReframe" title="Tự nhận diện người và tạo mốc máy quay cho khung '+P.ratio+'">◎ Tự bám người</button>':'')+'</section>'
 }
 function mark(){
  if(layer==='pip')return Tracks.mark()
  if(layer!=='video'||!video())return say('Chọn một đoạn video để đặt mốc.')
  if(current>=0&&(!inside(video())||playing&&current!==selected))focusVideo(current,pos)
  const c=video()
  if(!inside(c))return say('Đặt vạch phát bên trong đoạn cần chỉnh.')
  sub='image'
  const t=src(c)
  if(R.camera(c).length>=R.maxCamera&&!R.camera(c).some(p=>R.near(t,p.t)))return say('Đã đủ 24 mốc. Gỡ một mốc trước khi thêm.')
  update(()=>R.toggle(c,t))
 }
 function setPose(c,delta){
  if(!c.camera?.length){Object.assign(c,delta);return}
  if(!inside(c))seek(at(selected))
  if(!R.set(c,src(c),delta))say('Đã đủ 24 mốc. Gỡ một mốc trước khi thêm.')
 }
 function preset(kind){
  const c=video(),pan=kind==='pan'
  update(()=>{
   c.camera=[];c.camEase='smooth'
   R.set(c,c.start,{zoom:pan?1.4:1,panX:pan?0:.5,panY:.5})
   R.set(c,c.start+.92*(c.end-c.start),{zoom:pan?1.4:1.45,panX:pan?1:.5,panY:.5})
   pos=at(selected)
  })
 }
 const jump=(i,t)=>{sub='image';focusVideo(i,at(i)+R.elapsed(P.clips[i],t));panel('inspector')}
 const move=(d)=>{
  const c=video(),t=src(c),list=R.visible(c)
  const k=d<0?list.filter(p=>p.t<t-.001).at(-1):list.find(p=>p.t>t+.001)
  if(k)jump(selected,k.t)
 }
 let anchors=[]
 const snap=(t,alt)=>alt||$('#snapPip').getAttribute('aria-pressed')!=='true'?t:limit(Cuts.snap(t,[0],anchors,scale),0,total())
 function lines(){
  const track=$('#videoTrack')
  anchors=[0,total(),...(P.beats?.times||[])]
  P.clips.forEach((c,i)=>{
   const s=at(i)
   anchors.push(s)
   if(c.ramp?.length){
    const el=$('[data-clip="'+i+'"] .tag')
    if(el){
     const flag=document.createElement('em')
     flag.className='camFlag';flag.innerHTML=curveIcon;flag.title='Speed Ramp'
     el.prepend(flag)
    }
   }
   R.visible(c).forEach((k,j)=>{
    const t=s+R.elapsed(c,k.t),el=document.createElement('button')
    anchors.push(t)
    el.className='camDot';el.dataset.at=t;el.style.left=(t*scale)+'px'
    el.title='Mốc V1 · '+(j+1)+' · '+round(t)+'s'
    el.setAttribute('aria-label',el.title)
    el.onclick=()=>jump(i,k.t);track.append(el)
   })
  })
 }
 let v1Drag=null,v1LastDrag=0,v1Guides={x:false,y:false},v1Hud=''
 let ghostKey='',wheelBefore=null,wheelZoom=null,wheelTimer=0,wheelHudTimer=0
 const busy=()=>!!v1Drag||Date.now()-v1LastDrag<160
 function v1Bounds(c,v,fw,fh){
  const tr=R.offset(v)
  let baseW=fw,baseH=fh
  const f=c&&typeof F!=='undefined'&&F[c.id]
  const sw=(typeof player!=='undefined'&&player?.videoWidth)||f?.width||0
  const sh=(typeof player!=='undefined'&&player?.videoHeight)||f?.height||0
  if(c?.fit==='contain'&&sw>0&&sh>0){
   const s=Math.min(fw/sw,fh/sh)
   baseW=sw*s;baseH=sh*s
  }
  const cx=fw*(.5+tr.tx),cy=fh*(.5+tr.ty),bw=baseW*tr.zoom,bh=baseH*tr.zoom
  const l=cx-bw/2,r=cx+bw/2,t=cy-bh/2,b=cy+bh/2,eps=1.2
  const over={l:l<-eps,r:r>fw+eps,t:t<-eps,b:b>fh+eps}
  over.any=over.l||over.r||over.t||over.b
  return {tr,cx,cy,bw,bh,l,r,t,b,over}
 }
 function renderGhost(c,b,show){
  const box=$('#v1Ghost'),cv=$('#v1GhostCanvas')
  if(!box||!cv)return
  const visible=show&&b.over.any&&!document.fullscreenElement&&player&&!player.hidden
  box.hidden=!visible
  if(!visible)return
  const frame=$('#frame'),fw=frame?.clientWidth||640,fh=frame?.clientHeight||360
  const cw=Math.min(640,Math.max(180,Math.round(fw))),ch=Math.max(100,Math.round(cw*fh/fw))
  if(cv.width!==cw){cv.width=cw;ghostKey=''}
  if(cv.height!==ch){cv.height=ch;ghostKey=''}
  const sw=player.videoWidth,sh=player.videoHeight
  if(sw&&sh&&player.readyState>=2){
   const key=c.id+'|'+Math.round(player.currentTime*30)+'|'+c.fit+'|'+cw+'x'+ch
   if(key!==ghostKey){
    const ctx=cv.getContext('2d')
    const s=(c.fit==='contain'?Math.min:Math.max)(cw/sw,ch/sh)
    ctx.clearRect(0,0,cw,ch)
    ctx.drawImage(player,(cw-sw*s)/2,(ch-sh*s)/2,sw*s,sh*s)
    ghostKey=key
   }
  }
  cv.style.transform=player.style.transform||''
  const baseF=player.style.filter&&player.style.filter!=='none'?player.style.filter+' ':''
  cv.style.filter=baseF+'blur(.8px) brightness(.82)'
  const op=parseFloat(player.style.opacity)
  cv.style.opacity=String((Number.isFinite(op)?Math.max(.35,op):1)*.34)
 }
 function renderGizmo(c,v){
  const gz=$('#v1Gizmo'),frame=$('#frame'),screen=$('#screen')
  if(!gz||!frame)return
  const show=layer==='video'&&!!c&&!playing&&!$('#trackOverlay')
  frame.classList.toggle('v1Grab',show&&!v1Drag)
  frame.classList.toggle('v1Grabbing',!!v1Drag)
  if(screen){
   screen.classList.toggle('v1Grab',show&&!v1Drag)
   screen.classList.toggle('v1Grabbing',!!v1Drag)
  }
  const fw=frame.clientWidth||640,fh=frame.clientHeight||360
  const b=v1Bounds(c,v,fw,fh)
  renderGhost(c,b,show)
  if(!show){gz.hidden=true;gz.innerHTML='';return}
  const padX=screen?Math.max(0,(screen.clientWidth-fw)/2):0
  const padY=screen?Math.max(0,(screen.clientHeight-fh)/2):0
  const hx1=limit(b.l,-padX+10,fw+padX-10),hx2=limit(b.r,-padX+10,fw+padX-10)
  const hy1=limit(b.t,-padY+10,fh+padY-10),hy2=limit(b.b,-padY+10,fh+padY-10)
  const isModified=!!v1Drag||!!wheelBefore||b.over.any||Math.abs(b.tr.tx)>1e-4||Math.abs(b.tr.ty)>1e-4||Math.abs(b.tr.zoom-1)>1e-4||R.visible(c).length>0
  const edges=b.over.any
   ?(b.over.l?'<div class="v1Edge l"></div>':'')+(b.over.r?'<div class="v1Edge r"></div>':'')+(b.over.t?'<div class="v1Edge t"></div>':'')+(b.over.b?'<div class="v1Edge b"></div>':'')
   :''
  const hudText=v1Hud?(v1Hud+(b.over.any?' · Vượt khung':'')):''
  const overTag=b.over.any&&!hudText
   ?'<div class="v1OverTag'+(padY<24?' in':'')+'">Vượt khung · '+Math.round(b.tr.zoom*100)+'%</div>'
   :''
  gz.hidden=false
  gz.innerHTML=
   (isModified?'<div class="v1FrameBorder"></div>':'')+
   edges+
   (v1Guides.x?'<div class="tfGuideX"></div>':'')+
   (v1Guides.y?'<div class="tfGuideY"></div>':'')+
   (isModified?'<div class="v1Box" style="left:'+b.l.toFixed(1)+'px;top:'+b.t.toFixed(1)+'px;width:'+b.bw.toFixed(1)+'px;height:'+b.bh.toFixed(1)+'px"></div>':'')+
   '<b class="v1Handle" data-v1corner="nw" style="left:'+hx1.toFixed(1)+'px;top:'+hy1.toFixed(1)+'px" title="Kéo góc để phóng to / thu nhỏ hình V1"></b>'+
   '<b class="v1Handle" data-v1corner="ne" style="left:'+hx2.toFixed(1)+'px;top:'+hy1.toFixed(1)+'px" title="Kéo góc để phóng to / thu nhỏ hình V1"></b>'+
   '<b class="v1Handle" data-v1corner="sw" style="left:'+hx1.toFixed(1)+'px;top:'+hy2.toFixed(1)+'px" title="Kéo góc để phóng to / thu nhỏ hình V1"></b>'+
   '<b class="v1Handle" data-v1corner="se" style="left:'+hx2.toFixed(1)+'px;top:'+hy2.toFixed(1)+'px" title="Kéo góc để phóng to / thu nhỏ hình V1"></b>'+
   overTag+
   (hudText?'<div class="v1Hud">'+esc(hudText)+'</div>':'')
 }
 function refresh(){
  const c=P?.clips?.[current]
  let curView=null
  if(c){
   const u=pos-at(current),v=R.sample(c,u),tr=R.offset(v)
   curView=v
   const rate=R.rate(c,R.source(c,u))
   if(Math.abs(player.playbackRate-rate)>.004)player.playbackRate=rate
   player.style.transform='translate('+(tr.tx*100).toFixed(3)+'%,'+(tr.ty*100).toFixed(3)+'%) scale('+tr.zoom.toFixed(4)+')'
  }
  renderGizmo(c,curView||R.pose({}))
  if(layer!=='video'||!video()||!$('#clipRate'))return
  const clip=video(),u=gTime(clip),t=R.source(clip,u)
  $('#clipRate').textContent=(clip.ramp?.length?'∿  ':'')+fmt(R.rate(clip,t))
  const scrub=$('#camScrub')
  if(!scrub)return
  const list=R.visible(clip),key=inside(clip)&&list.some(k=>R.near(k.t,t))
  const b=$('[data-act="camMark"]')
  b.setAttribute('aria-pressed',key)
  const label=key?'◆ Bỏ mốc':'◇ Đặt mốc'
  if(b.textContent!==label)b.textContent=label
  $('[data-act="camPrev"]').disabled=!list.some(k=>k.t<t-.001)
  $('[data-act="camNext"]').disabled=!list.some(k=>k.t>t+.001)
  scrub.value=u;scrub.style.setProperty('--pct',100*u/duration(clip)+'%')
  $('#camClock').textContent=stamp(u)
  if(!rangeBefore)for(const [prop,value] of Object.entries(R.sample(clip,u))){
   const el=$('.mainCamera [data-key="'+prop+'"]')
   if(!el)continue
   el.value=Math.round(value*100)
   const span=Math.max(1,+el.max-+el.min)
   el.style.setProperty('--pct',((+el.value-+el.min)/span*100)+'%')
   el.nextElementSibling.textContent=el.value+'%'
  }
 }
 function flushWheel(clearHud=false){
  if(!wheelBefore)return
  clearTimeout(wheelTimer);wheelTimer=0
  const old=wheelBefore
  wheelBefore=null;wheelZoom=null
  if(clearHud){clearTimeout(wheelHudTimer);v1Hud=''}
  checkpoint(old);save();showInspector();timeline()
 }
 function bindFrame(){
  const frame=$('#frame'),screen=$('#screen')
  if(!frame||!screen)return
  for(const ev of ['seeked','loadeddata','canplay'])player.addEventListener(ev,()=>{ghostKey='';refresh()})
  screen.addEventListener('pointerdown',e=>{
   if(e.button!==0||layer!=='video'||$('#trackOverlay'))return
   if(e.target.closest('[data-tid],#textGizmo,#pipStage,button'))return
   const c=P?.clips?.[current]
   if(!c)return
   flushWheel(true)
   if(selected!==current){selected=current;showInspector();timeline()}
   const corner=e.target.closest('[data-v1corner]')
   const rect=frame.getBoundingClientRect(),fw=Math.max(1,rect.width),fh=Math.max(1,rect.height)
   const u=pos-at(current),origPose=R.sample(c,u),tr=R.offset(origPose)
   const cx=fw*(.5+tr.tx),cy=fh*(.5+tr.ty),px=e.clientX-rect.left,py=e.clientY-rect.top
   if(corner){e.preventDefault();e.stopPropagation();pause()}
   v1Drag={
    mode:corner?'scale':'move',rect,fw,fh,sx:e.clientX,sy:e.clientY,cx,cy,
    d0:Math.max(16,Math.hypot(px-cx,py-cy)),
    origPose,origTr:tr,old:structuredClone(P),moved:false
   }
  })
  screen.addEventListener('wheel',e=>{
   if(layer!=='video'||modal.open||$('#trackOverlay'))return
   if(e.target.closest('button'))return
   const c=P?.clips?.[current]
   if(!c)return
   e.preventDefault()
   if(playing)pause()
   if(selected!==current){selected=current;showInspector();timeline()}
   if(!wheelBefore){
    wheelBefore=structuredClone(P)
    wheelZoom=R.sample(c,pos-at(current)).zoom
   }
   const dy=e.deltaMode===1?e.deltaY*32:e.deltaMode===2?e.deltaY*320:e.deltaY
   if(!dy)return
   const step=limit(-dy/120,-2.5,2.5)
   const base=e.shiftKey?1.025:1.08
   const prev=wheelZoom
   let nz=limit(prev*Math.pow(base,step),.2,3)
   if(!e.altKey&&Math.abs(prev-1)>.005&&(prev-1)*(nz-1)<=0)nz=1
   wheelZoom=nz
   const rz=Math.round(nz*100)/100
   setPose(c,{zoom:rz})
   v1Hud='V1 · Phóng to '+Math.round(rz*100)+'%'+(c.camera?.length?' · ◆ Mốc':'')
   refresh();EffectDesk.refresh()
   clearTimeout(wheelTimer)
   wheelTimer=setTimeout(()=>flushWheel(false),380)
   clearTimeout(wheelHudTimer)
   wheelHudTimer=setTimeout(()=>{if(!v1Drag&&!wheelBefore){v1Hud='';refresh()}},900)
  },{passive:false})
  window.addEventListener('keydown',e=>{
   if(wheelBefore&&(e.ctrlKey||e.metaKey||e.key===' '))flushWheel(true)
  },true)
  window.addEventListener('pointermove',e=>{
   if(!v1Drag)return
   const c=video()
   if(!c){v1Drag=null;return}
   const {mode,rect,fw,fh,sx,sy,cx,cy,d0,origPose,origTr}=v1Drag
   const dx=e.clientX-sx,dy=e.clientY-sy
   if(!v1Drag.moved&&Math.abs(dx)+Math.abs(dy)<3)return
   if(!v1Drag.moved){v1Drag.moved=true;pause()}
   let delta
   if(mode==='move'){
    let nox=limit(origPose.ox+dx/fw,-1,1),noy=limit(origPose.oy+dy/fh,-1,1)
    const panXTerm=(.5-origPose.panX)*Math.max(0,origPose.zoom-1)
    const panYTerm=(.5-origPose.panY)*Math.max(0,origPose.zoom-1)
    v1Guides={x:false,y:false}
    if(!e.altKey){
     if(Math.abs(panXTerm+nox)<.018){nox=-panXTerm;v1Guides.x=true}
     if(Math.abs(panYTerm+noy)<.018){noy=-panYTerm;v1Guides.y=true}
    }
    nox=Math.round(nox*1000)/1000;noy=Math.round(noy*1000)/1000
    delta={ox:nox,oy:noy}
    v1Hud='V1 · '+Math.round(origPose.zoom*100)+'% · Ngang '+(nox>=0?'+':'')+Math.round(nox*100)+'% · Dọc '+(noy>=0?'+':'')+Math.round(noy*100)+'%'+(c.camera?.length?' · ◆ Mốc':'')
   }else{
    const px=e.clientX-rect.left,py=e.clientY-rect.top
    const d1=Math.max(12,Math.hypot(px-cx,py-cy))
    let nz=limit(origPose.zoom*(d1/d0),.2,3)
    if(!e.altKey&&Math.abs(nz-1)<.03)nz=1
    nz=Math.round(nz*100)/100
    delta={zoom:nz}
    v1Hud='V1 · Phóng to '+Math.round(nz*100)+'%'+(c.camera?.length?' · ◆ Mốc':'')
   }
   setPose(c,delta)
   refresh();EffectDesk.refresh()
  })
  function finishV1(cancel){
   if(!v1Drag)return
   const {old,moved}=v1Drag
   v1Drag=null;v1Guides={x:false,y:false};v1Hud=''
   if(cancel){P=old;draw();return}
   if(moved){v1LastDrag=Date.now();checkpoint(old);save();showInspector();timeline();refresh();EffectDesk.refresh()}
   else refresh()
  }
  window.addEventListener('pointerup',()=>finishV1(false))
  window.addEventListener('pointercancel',()=>finishV1(true))
 }
 document.addEventListener('DOMContentLoaded',bindFrame,{once:true})
 $('#inspector').addEventListener('input',e=>{
  if(e.target.id==='camScrub'){pause();seek(at(selected)+e.target.valueAsNumber)}
 })
 $('#inspector').addEventListener('change',e=>{
  if(e.target.id==='camEase')update(()=>video().camEase=e.target.value)
 })
 function ramp(){
  if(layer!=='video'||!video())return say('Chọn đoạn V1 để điều chỉnh tốc độ.')
  pause()
  const clip=video(),a=clip.start,b=clip.end,len=b-a,existing=R.ramp(clip)
  const ends=()=>{
   const inner=existing.filter(k=>k.t>a+.001&&k.t<b-.001)
   // A trim may expose all twelve original points plus two constant tails.
   // Keep every original bend, using implicit constant tails where needed.
   if(inner.length===R.maxRamp)return inner
   if(inner.length===R.maxRamp-1&&existing.length===R.maxRamp){
    if(existing[0].t<=a+.001)return [{t:a,rate:R.rate(clip,a)},...inner]
    return [...inner,{t:b,rate:R.rate(clip,b)}]
   }
   return [{t:a,rate:R.rate(clip,a)},...inner,{t:b,rate:R.rate(clip,b)}].slice(0,R.maxRamp)
  }
  let points=ends(),choice='',active=0,dragging=null,modified=false
  const x=t=>100*(t-a)/len,y=r=>100*(2-r)/1.5
  const poly=list=>list.map(p=>x(p.t)+','+y(p.rate)).join(' ')
  const line=(list)=>'<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline vector-effect="non-scaling-stroke" points="'+poly(list)+'" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
  const menu=Object.entries(R.presets).map(([k,[name]])=>'<button data-curve="'+k+'">'+line(R.preset(clip,k))+name+'</button>').join('')
  popup('Speed Ramp · V1',
   '<div class="tempoMeta"><span class="filename">'+esc(F[clip.id].name)+'</span><span id="tempoDuration"></span></div>'+
   '<div class="tempoMenu">'+menu+'</div>'+
   '<section class="tempoPlot"><div class="tempoAxis"><span>2×</span><span>1,5×</span><span>1×</span><span>0,5×</span></div>'+
   '<div id="tempoChart"><div id="tempoPath"></div><div id="tempoNodes"></div></div>'+
   '<div class="tempoScale"><span>0 s</span><span>Thời gian gốc</span><span>'+round(len)+' s</span></div></section>'+
   '<div class="tempoControls"><label for="tempoRate" id="tempoPoint"></label><input aria-label="Tốc độ tại mốc" type="range" min="0.5" step=".05" max="2" id="tempoRate"><output id="tempoValue"></output><button id="tempoRemove">Gỡ điểm</button></div>'+
   '<p id="tempoHint"></p><p>Thay đổi tốc độ có thể làm ngắn lớp phủ hoặc lệch chữ. Hãy kiểm tra lại sau khi áp dụng.</p>'+
   '<div class="tempoActions"><button class="flat" id="tempoReset">'+I('reset',16)+'Về 1×</button><span class="space"></span>'+btn('close','Hủy','','flat')+'<button id="tempoPlay">'+I('play',15)+'Áp dụng và phát</button><button class="primary" id="tempoApply">Áp dụng</button></div>')
  modal.className='tempoDialog'
  const chart=$('#tempoChart'),nodes=$('#tempoNodes'),input=$('#tempoRate')
  const draft=()=>modified?{...clip,ramp:points,speed:1}:clip
  const nodeLabel=j=>'Điểm '+(j+1)+' · '+round(points[j].t-a)+' s · '+fmt(points[j].rate)
  function drawGraph(){
   const p=points[active]
   $('#tempoPath').innerHTML=line([{...points[0],t:a},...points,{...points.at(-1),t:b}])
   if(nodes.children.length!==points.length)nodes.innerHTML=points.map((_,j)=>'<button data-node="'+j+'"></button>').join('')
   Array.from(nodes.children).forEach((el,j)=>{
    el.style.left=x(points[j].t)+'%';el.style.top=y(points[j].rate)+'%'
    el.setAttribute('aria-pressed',j===active);el.setAttribute('aria-label',nodeLabel(j));el.title=nodeLabel(j)
   })
   for(const el of $$('[data-curve]'))el.setAttribute('aria-pressed',el.dataset.curve===choice)
   $('#tempoDuration').textContent=duration(clip).toFixed(2)+' s  →  '+duration(draft()).toFixed(2)+' s'
   $('#tempoPoint').textContent='Điểm '+(active+1)+' · '+(p.t-a).toFixed(2)+' s'
   input.value=p.rate;input.style.setProperty('--pct',100*(p.rate-.5)/1.5+'%')
   $('#tempoValue').textContent=fmt(p.rate)
   $('#tempoRemove').disabled=!active||active===points.length-1
   $('#tempoHint').textContent=points.length+' / '+R.maxRamp+' điểm. Chọn mẫu hoặc bấm vào đồ thị để thêm điểm. Kéo điểm lên để tăng tốc, xuống để làm chậm.'
  }
  for(const el of $$('[data-curve]'))el.onclick=()=>{
   choice=el.dataset.curve;points=R.preset(clip,choice);active=2;modified=true;drawGraph()
  }
  const change=()=>{choice='';modified=true;drawGraph()}
  $('#tempoRemove').onclick=()=>{if(active&&active<points.length-1){points.splice(active--,1);change()}}
  $('#tempoReset').onclick=()=>{points=[{t:a,rate:1},{t:b,rate:1}];active=0;change()}
  input.oninput=()=>{points[active].rate=input.valueAsNumber;change()}
  const coords=e=>{
   const box=chart.getBoundingClientRect()
   return {t:a+len*limit((e.clientX-box.left)/box.width,0,1),rate:limit(Math.round((2-1.5*(e.clientY-box.top)/box.height)*20)/20,.5,2)}
  }
  nodes.onclick=e=>{if(e.target.dataset.node!=null){active=+e.target.dataset.node;drawGraph()}}
  chart.onpointerdown=e=>{
   if(e.button!==0||dragging)return
   const target=e.target.closest('[data-node]')
   if(target){active=+target.dataset.node;drawGraph()}
   else{
    const p=coords(e)
    if(points.length>=R.maxRamp||points.some(k=>Math.abs(p.t-k.t)<.002))return
    active=points.findIndex(k=>k.t>p.t);if(active<0)active=points.length;points.splice(active,0,p);change()
   }
   dragging={id:e.pointerId,x:e.clientX,y:e.clientY}
   chart.setPointerCapture(e.pointerId)
  }
  chart.onpointermove=e=>{
   if(!dragging||dragging.id!==e.pointerId)return
   if(Math.hypot(e.clientX-dragging.x,e.clientY-dragging.y)<2&&!dragging.moved)return
   dragging.moved=true
   const p=coords(e)
   points[active].rate=p.rate
   if(active&&active<points.length-1)points[active].t=limit(p.t,points[active-1].t+.0011,points[active+1].t-.0011)
   change()
  }
  chart.onlostpointercapture=chart.onpointerup=chart.onpointercancel=()=>{dragging=null}
  const apply=play=>{
   modal.close()
   const t=src(clip)
   if(modified)update(()=>{
    if(points.every(p=>p.rate===points[0].rate)){clip.speed=points[0].rate;delete clip.ramp}
    else {clip.ramp=R.ramp({ramp:points});clip.speed=1}
    pos=at(selected)+R.elapsed(clip,t)
   })
   if(play){panel();seek(at(selected));toggle()}
  }
  $('#tempoApply').onclick=()=>apply(false)
  $('#tempoPlay').onclick=()=>apply(true)
  drawGraph()
 }
 async function autoReframe(){
  if(layer!=='video'||!video())return say('Chọn một đoạn V1 để tự bám người.')
  if(P.ratio==='16:9')return say('Hãy chuyển khung hình sang 9:16, 1:1 hoặc 4:5 trước khi tự bám người.')
  const c=video(),f=F[c.id]
  if(!f?.video)return
  try{
   const res=await monitor(await api('track',{mode:'person',id:c.id,from:c.start,to:c.end,hz:5}))
   const built=Follow.toCameraKeys(res.points,c,{srcRatio:f.width/f.height,frameRatio:P.ratio})
   if(!built.camera.length)throw Error('Không tạo được mốc máy quay từ đoạn này.')
   update(()=>{c.camera=built.camera;c.camEase=built.camEase})
   say('Đã tạo '+built.camera.length+' mốc tự bám người. Bấm Space để xem thử.')
  }catch(err){if(err.message!=='Đã hủy.')problem(err);else say('Đã hủy tự bám người.')}
 }
 Object.assign(commands,{ramp,camMark:mark,camNext:()=>move(1),camPrev:()=>move(-1),
  camZoom:()=>preset('zoom'),camPan:()=>preset('pan'),camCenter:()=>update(()=>setPose(video(),{zoom:1,ox:0,oy:0,panX:.5,panY:.5})),camClear:()=>update(()=>R.clear(video(),gTime(video()))),autoReframe})
 return {inspector,lines,refresh,snap,speedButton,ramp,mark,setPose,busy}
})()
