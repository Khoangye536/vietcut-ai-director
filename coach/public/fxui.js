'use strict'
// Work with a temporary draft until Apply. All previews stay on the computer.
const EffectDesk=(()=>{
 const make=()=>document.createElement('canvas')
 function fitCanvas(el,w,h){
  if(el.width!==w)el.width=w
  if(el.height!==h)el.height=h
  return el.getContext('2d',{willReadFrequently:true})
 }
 const raw=make(),small=make(),mbBuf=make(),prevBuf=make(),lamps=new Map()
 let lastClipKey='',emaLuma=0,hasPrev=false
 function lamp(id){
  if(!lamps.has(id)){
   const {width,height,bytes}=FX.atlas(id),canvas=make()
   fitCanvas(canvas,width,height).putImageData(new ImageData(bytes,width,height),0,0)
   lamps.set(id,canvas)
  }
  return lamps.get(id)
 }
 const layers=c=>FX.keys.filter(k=>c?.fx?.[k]?.power>0)
 const active=c=>layers(c).length
 const label=(k,id)=>FX.items[k].find(z=>z[0]===id)?.[1]||''
 const summary=c=>layers(c).map(k=>label(k,c.fx[k].id)).join(' · ')
 function paint(el,src,c,t,start,ratio,max,original=false){
  const sw=src.videoWidth||src.naturalWidth,sh=src.videoHeight||src.naturalHeight
  if(!sw||!sh||src.readyState<2)return false
  const w=Math.round(max*Math.min(1,ratio)),h=Math.round(max/Math.max(1,ratio))
  const out=fitCanvas(el,w,h),ctx=fitCanvas(raw,w,h)
  const {move,image,light}=original?{}:c.fx||{}
  const motion=FX.motion(move,t,duration(c),start)
  const zoom=1/(1-2*motion.edge),rw=w*zoom,rh=h*zoom
  const view=Retime.sample(c,t),scale=(c.fit==='contain'?Math.min:Math.max)(w/sw,h/sh)*view.zoom
  ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)
  ctx.filter=filter(c)
  const tr=Retime.offset(view)
  ctx.drawImage(src,(w-sw*scale)/2+tr.tx*w,(h-sh*scale)/2+tr.ty*h,sw*scale,sh*scale)
  ctx.filter='none'
  const z=FX.specs(image,w,h)
  out.fillStyle='#000';out.fillRect(0,0,w,h)
  if(z.a&&image.id==='blur')out.filter='blur('+z.sigma+'px)'
  out.drawImage(raw,(w-rw)/2-motion.x*rw,(h-rh)/2-motion.y*rh,rw,rh)
  out.filter='none'
  if(z.a){
   switch(image.id){
    case 'mosaic':{
     const tmp=fitCanvas(small,z.cols,z.rows)
     tmp.imageSmoothingQuality='high'
     tmp.drawImage(el,0,0,z.cols,z.rows)
     out.imageSmoothingEnabled=false;out.drawImage(small,0,0,w,h);out.imageSmoothingEnabled=true
     break
    }
    case 'rgb':{
     const frame=out.getImageData(0,0,w,h),p=frame.data,dx=z.shift*4
     for(let y=0;y<h;y++){
      const row=y*w*4,end=row+w*4
      for(let i=end-4;i>=row;i-=4)p[i]=p[Math.max(row,i-dx)]
      for(let i=row;i<end;i+=4)p[i+2]=p[Math.min(end-4,i+dx)+2]
     }
     out.putImageData(frame,0,0);break
    }
    case 'grain':{
     const frame=out.getImageData(0,0,w,h),p=frame.data
     let s=(Math.floor(t*25)+1)*10939
     for(let i=0;i<p.length;i+=4){
      s=(Math.imul(s,1664525)+1013904223)>>>0
      const v=((s>>>24)-128)*.21*z.a
      p[i]+=v;p[i+1]+=v;p[i+2]+=v
     }
     out.putImageData(frame,0,0);break
    }
    case 'sepia':out.filter='sepia('+z.a+')';ctx.drawImage(el,0,0);out.drawImage(raw,0,0);out.filter='none';break
    case 'scan':out.fillStyle='rgba(0,0,0,'+(.83*z.a)+')';for(let y=0;y<h;y+=z.grid)out.fillRect(0,y,w,z.thick);break
    case 'motionblur':{
     const tmp=fitCanvas(mbBuf,w,h)
     tmp.drawImage(el,0,0)
     const rad=z.angle*Math.PI/180,vx=Math.cos(rad),vy=Math.sin(rad)
     const taps=11,half=(taps-1)/2
     let wSum=0
     for(let k=0;k<taps;k++){
      const u=(k-half)/half
      const wt=1.15-Math.abs(u)*.75
      wSum+=wt
      out.globalAlpha=wt/wSum
      out.drawImage(mbBuf,u*vx*z.mbRadius,u*vy*z.mbRadius)
     }
     out.globalAlpha=1
     break
    }
   }
  }
  if(light?.power){
   const L=light.id==='vignette'?w:w*1.5
   out.globalAlpha=light.power/100
   out.drawImage(lamp(light.id),(w-L)*(.5+.46*Math.sin(1.12*t-.6)),0,L,h)
   out.globalAlpha=1
  }
  if(!original&&c.deflicker>0&&el===plane){
   const dAmt=limit(c.deflicker,0,1)
   const clipKey=c.id+':'+current
   if(clipKey!==lastClipKey||!playing){lastClipKey=clipKey;emaLuma=0}
   const frame=out.getImageData(0,0,w,h),p=frame.data
   let sum=0,cnt=0
   for(let i=0;i<p.length;i+=64){sum+=.299*p[i]+.587*p[i+1]+.114*p[i+2];cnt++}
   const mean=cnt?sum/cnt:128
   const alpha=1/(2+dAmt*10)
   emaLuma=emaLuma?emaLuma*(1-alpha)+mean*alpha:mean
   const rawGain=mean>8?limit(emaLuma/mean,.82,1.22):1
   const gain=1+(rawGain-1)*dAmt
   if(Math.abs(gain-1)>.005){
    for(let i=0;i<p.length;i+=4){p[i]*=gain;p[i+1]*=gain;p[i+2]*=gain}
    out.putImageData(frame,0,0)
   }
  }
  if(!original&&c.sharpen>0){
   const k=limit(c.sharpen,0,1)*.95
   const frame=out.getImageData(0,0,w,h),p=frame.data,srcP=new Uint8ClampedArray(p)
   const stride=w*4
   for(let y=1;y<h-1;y++){
    const row=y*stride
    for(let x=1;x<w-1;x++){
     const i=row+x*4
     for(let ch=0;ch<3;ch++){
      const c0=srcP[i+ch]
      const n=srcP[i-stride+ch],s0=srcP[i+stride+ch],w0=srcP[i-4+ch],e0=srcP[i+4+ch]
      const mn=Math.min(c0,n,s0,w0,e0),mx=Math.max(c0,n,s0,w0,e0)
      const amp=Math.sqrt(Math.min(mn,255-mx)/Math.max(1,mx))
      const avg=(n+s0+w0+e0)*.25
      p[i+ch]=c0+(c0-avg)*k*(.45+.9*amp)
     }
    }
   }
   out.putImageData(frame,0,0)
  }
  if(!original&&el===plane&&c.interp&&c.interp!=='off'){
   const clipKey=c.id+':'+current
   if(playing&&hasPrev&&prevBuf.width===w&&prevBuf.height===h&&clipKey===lastClipKey){
    out.globalAlpha=.26
    out.drawImage(prevBuf,0,0)
    out.globalAlpha=1
   }
   fitCanvas(prevBuf,w,h).drawImage(el,0,0)
   lastClipKey=clipKey;hasPrev=playing
  }else if(el===plane){hasPrev=false}
  return true
 }
 const plane=$('#fxPlane')
 const getRatio=()=>{const [a,b]=P.ratio.split(':').map(Number);return a/b}
 const needsCanvas=c=>!!(active(c)||(c?.sharpen>0)||(c?.deflicker>0)||(c?.interp&&c.interp!=='off'))
 function refresh(){
  const c=P?.clips[current]
  const ok=needsCanvas(c)&&paint(plane,player,c,Math.max(0,pos-at(current)),at(current),getRatio(),Math.min(1080,Math.max(400,$('#frame').clientWidth,$('#frame').clientHeight)))
  plane.hidden=!ok
  player.style.visibility=ok?'hidden':''
  if(ok)plane.style.opacity=player.style.opacity
 }
 for(const ev of ['seeked','loadeddata','playing'])player.addEventListener(ev,refresh)
 function inspector(c){
  const text=summary(c)
  return '<div class="fxStrip">'+btn('effects',text?'Sửa hiệu ứng':'Thêm hiệu ứng','fx','fxOpen')+(text?'<button data-act="clearFx" class="flat" title="Bỏ hiệu ứng của đoạn" aria-label="Bỏ hiệu ứng của đoạn">'+I('trash',15)+'</button>':'')+'</div>'+(text?'<div class="fxSummary">'+esc(text)+'</div>':'')
 }
 function remove(){
  if(layer==='video'&&video())update(()=>{delete video().fx})
 }
 const range=(name,id,value,lo,hi,unit)=>'<label class="fxRange"><span>'+name+'</span><input type="range" id="'+id+'" min="'+lo+'" max="'+hi+'" value="'+value+'" style="--pct:'+((value-lo)/(hi-lo)*100)+'%"><output>'+value+unit+'</output></label>'
 const groups={combo:'Mẫu phối',...FX.groups}
 function open(initialGroup='combo'){
  if(!P?.clips?.length)return say('Nhập video hoặc ảnh để thêm hiệu ứng.')
  pause();panel()
  const i=layer==='video'?selected:Math.max(current,0)
  const c=P.clips[i],f=F[c.id],start=at(i),span=duration(c)
  if(!f)return say('Không tìm thấy đoạn gốc.')
  let draft=FX.clean(c.fx),group=initialGroup,preset='',original=false
  const local=limit(pos-start,0,Math.max(0,span-.05)),ratio=getRatio()
  let t=local>=span-.08?0:local,frameId=0,closed=false,auto=true,clock=0
  const title='Hiệu ứng video'
  popup(title,'<div class="fxWorkspace"><section class="fxWatch">'+
   '<div class="fxFile"><span>Đoạn '+(i+1)+'</span><b class="filename">'+esc(f.name)+'</b><button class="flat" id="fxCompare" aria-pressed="false">'+I('compare',15)+'<span>Xem gốc</span></button></div>'+
   '<div class="fxStage"><canvas id="fxScreen" aria-label="Bản xem thử hiệu ứng"></canvas><span id="fxWait">Đang mở video…</span><small id="fxTag" hidden>BẢN GỐC</small></div>'+
   '<div class="fxPlayback"><button class="flat" id="fxPlay" aria-label="Phát hoặc dừng xem thử">'+I('pause')+'</button><input type="range" aria-label="Thời gian xem thử" id="fxSeek" min="0" max="'+span+'" step="0.01" value="'+t+'"><small id="fxClock"></small><button class="flat" id="fxSound" title="Bật tiếng xem thử">'+I('mute',15)+'</button></div>'+
   '<div id="fxLayers"></div></section>'+
   '<section class="fxTools"><div class="fxGroups">'+Object.entries(groups).map(([key,name])=>'<button data-fxgroup="'+key+'">'+name+'</button>').join('')+'</div>'+
   '<div class="fxList"></div><div id="fxSettings"></div></section></div>'+
   '<div class="fxActions"><button class="flat" id="fxClear" title="Xóa hết hiệu ứng">'+I('reset',14)+'<span>Xóa hết hiệu ứng</span></button><div class="space"></div>'+
   (P.clips.length>1?'<label title="Thay hiệu ứng của tất cả các đoạn bằng bộ đang xem"><input type="checkbox" id="fxAll"> Tất cả '+P.clips.length+' đoạn</label>':'')+
   '<button class="sub" id="fxCancel">Hủy</button><button class="primary" id="fxApply">'+I('check',16)+'Áp dụng</button></div>')
  modal.className='fxDialog'
  const screen=$('#fxScreen'),v=document.createElement('video'),song=document.createElement('audio'),poster=new Image()
  const seekbar=$('#fxSeek'),play=$('#fxPlay'),sound=$('#fxSound'),status=$('#fxWait'),clockLabel=$('#fxClock')
  v.preload='auto';v.muted=true;v.playsInline=true;v.volume=limit(c.volume,0,1)
  v.playbackRate=Retime.rate(c,c.start);v.src=source(c.id)+(f.proxy?'?proxy=1':'')
  const musicId=P.music?.id,musicDur=F[musicId]?.duration
  if(musicId){song.src=source(musicId);song.loop=true;song.volume=limit(P.music.volume,0,1);song.muted=true}
  const alive=()=>!closed&&modal.open&&modal.classList.contains('fxDialog')
  const setTime=val=>{
   t=limit(val,0,span)
   v.playbackRate=Retime.rate(c,Retime.source(c,t))
   v.currentTime=limit(Retime.source(c,t),c.start,Math.max(c.start,c.end-.005))
   if(musicDur)song.currentTime=(start+t)%musicDur
  }
  function redraw(){
   if(!alive())return
   const view={...c,fx:draft}
   if(paint(screen,v,view,t,start,ratio,Math.min(960,Math.max(380,screen.parentElement.clientWidth,screen.parentElement.clientHeight)),original))status.hidden=true
   const fade=Math.min(c.fade,span/2)
   screen.style.opacity=fade?limit(Math.min(t,span-t)/fade,0,1):1
   seekbar.value=t
   seekbar.style.setProperty('--pct',100*t/span+'%')
   clockLabel.textContent=stamp(t)+' / '+stamp(span)
  }
  function stop(){
   auto=false;cancelAnimationFrame(frameId);v.pause();song.pause();play.innerHTML=I('play')
  }
  function tick(ts){
   if(!alive()||!auto)return
   if(!v.seeking&&v.readyState>=2&&ts-clock>=30){
    clock=ts;t=Math.max(0,Retime.elapsed(c,v.currentTime))
    const rate=Retime.rate(c,v.currentTime);if(Math.abs(v.playbackRate-rate)>.005)v.playbackRate=rate
    if(t>=span-.012||v.ended){setTime(0);if(v.paused)v.play().catch(()=>stop())}
    if(musicDur&&!song.muted&&Math.abs(song.currentTime-(start+t)%musicDur)>.18)song.currentTime=(start+t)%musicDur
    redraw()
   }
   frameId=requestAnimationFrame(tick)
  }
  function begin(){
   if(!alive())return
   if(t>=span-.02)setTime(0)
   auto=true;play.innerHTML=I('pause')
   v.play().catch(e=>{if(e.name!=='AbortError')stop()})
   if(musicDur&&!song.muted)song.play().catch(()=>{})
   cancelAnimationFrame(frameId);frameId=requestAnimationFrame(tick)
  }
  v.onloadedmetadata=()=>{if(alive()){setTime(t);if(auto)begin()}}
  v.onloadeddata=v.onseeked=redraw
  v.onerror=()=>{if(alive()){stop();status.hidden=false;status.textContent='Chọn Đoạn cắt → Tạo bản xem 720p để xem thử.'}}
  play.onclick=()=>auto?stop():begin()
  sound.onclick=()=>{
   v.muted=!v.muted;song.muted=v.muted
   sound.innerHTML=I(v.muted?'mute':'sound',15);sound.title=v.muted?'Bật tiếng xem thử':'Tắt tiếng xem thử'
   if(musicDur&&!song.muted&&auto){song.currentTime=(start+t)%musicDur;song.play().catch(()=>{})}else song.pause()
  }
  seekbar.oninput=()=>{stop();setTime(+seekbar.value);redraw()}
  function compare(state){
   original=state
   $('#fxCompare').setAttribute('aria-pressed',String(state))
   $('#fxCompare span').textContent=state?'Xem hiệu ứng':'Xem gốc'
   $('#fxTag').hidden=!state
   redraw()
  }
  $('#fxCompare').onclick=()=>compare(!original)
  const entry=key=>group==='combo'?FX.preset(key):{[group]:FX.clean({[group]:{id:key,power:82}})[group]}
  const thumbList=()=>group==='combo'?FX.combos:FX.items[group]
  function tiles(){
   if(!alive()||!poster.naturalWidth)return
   for(const el of $$('.fxList canvas')){
    const key=el.parentNode.dataset.fxitem
    const item={...c,fx:entry(key),zoom:1,fit:'cover'}
    let u=group==='move'&&key==='out' ? .12 : .78
    if(key==='pulse'||key==='night')u=0
    paint(el,poster,item,u*span,start,1.95,256)
   }
  }
  function library(){
   for(const b of $$('[data-fxgroup]'))b.setAttribute('aria-pressed',String(group===b.dataset.fxgroup))
   $('.fxList').innerHTML=thumbList().map(([id,name,hint])=>{
    const nav=group==='move'?({in:'↗',out:'↙',left:'←',right:'→',pulse:'∿',shake:'≈'})[id]:''
    return '<button class="fxTile" data-fxitem="'+id+'" title="'+esc(group==='combo'?summary({fx:entry(id)}):hint)+'"><canvas></canvas>'+(nav?'<b aria-hidden="true">'+nav+'</b>':'')+'<span>'+name+'</span><i>'+I('check',12)+'</i></button>'
   }).join('')
   tiles();settings()
  }
  function settings(){
   const a=draft[group],combo=group==='combo'
   for(const el of $$('[data-fxitem]'))el.setAttribute('aria-pressed',String(el.dataset.fxitem===(combo?preset:a?.id)))
   const used=FX.keys.filter(k=>draft[k])
   $('#fxLayers').innerHTML=used.length?used.map(k=>'<div class="fxChip '+(k===group?'isCurrent':'')+'"><button data-choose="'+k+'">'+label(k,draft[k].id)+' <small>'+draft[k].power+'%</small></button><button aria-label="Bỏ '+label(k,draft[k].id)+'" data-off="'+k+'">'+I('x',13)+'</button></div>').join(''):'<small>Chọn một mẫu hoặc ghép tối đa ba lớp hiệu ứng.</small>'
   $('#fxClear').disabled=!used.length
   for(const button of $$('[data-choose]'))button.onclick=()=>{group=button.dataset.choose;library()}
   for(const button of $$('[data-off]'))button.onclick=()=>{delete draft[button.dataset.off];preset='';compare(false);settings()}
   let note=''
   if(combo){
    const name=FX.combos.find(x=>x[0]===preset)?.[1]
    note=name?'<strong>'+name+'</strong><p>Chọn tên lớp dưới khung xem để chỉnh riêng từng hiệu ứng.</p>':'<p>Mẫu phối thay cả ba lớp của đoạn. Bạn có thể chỉnh từng lớp sau khi chọn.</p>'
   }else if(a){
    const desc=FX.items[group].find(u=>u[0]===a.id)[2]
    note=range('Cường độ','fxPower',a.power,0,100,'%')
    if(a.id==='pulse')note+=range('Nhịp/phút','fxBpm',a.bpm,40,220,'')+'<button class="tint" id="fxDetect" '+(!musicId?'disabled':'')+'>'+I('wave',15)+(a.sync?'Đã khớp nhạc':'Dò nhịp nhạc')+'</button>'
    if(a.id==='motionblur')note+=range('Góc hướng','fxAngle',a.angle||0,0,360,'°')+'<div class="fxAngles">'+[[0,'0° Ngang'],[45,'45° Chéo'],[90,'90° Dọc'],[135,'135°']].map(([deg,lbl])=>'<button type="button" data-fxang="'+deg+'" aria-pressed="'+((a.angle||0)===deg)+'">'+lbl+'</button>').join('')+'</div>'
    note+='<p id="fxHint">'+(a.id==='pulse'&&!musicId?'Thêm nhạc nền để tự dò nhịp. Bạn vẫn có thể chỉnh nhịp bằng tay.':desc)+'</p>'
   }else note='<p>Chọn một hiệu ứng. Những lớp khác sẽ được giữ nguyên.</p>'
   $('#fxSettings').innerHTML=note
   if($('#fxPower'))for(const [id,key,unit] of [['fxPower','power','%'],['fxBpm','bpm',''],['fxAngle','angle','°']]){
    const slider=$('#'+id)
    if(!slider)continue
    slider.oninput=()=>{
     a[key]=+slider.value;slider.style.setProperty('--pct',(a[key]-slider.min)/(slider.max-slider.min)*100+'%')
     slider.nextElementSibling.textContent=a[key]+unit
     if(key==='bpm'){a.offset=0;a.sync=false;$('#fxDetect').innerHTML=I('wave',15)+'Dò nhịp nhạc'}
     if(key==='angle')for(const b of $$('[data-fxang]'))b.setAttribute('aria-pressed',String(+b.dataset.fxang===a.angle))
     const chip=$('[data-choose="'+group+'"] small')
     if(chip)chip.textContent=a.power+'%'
     preset='';compare(false)
    }
   }
   for(const b of $$('[data-fxang]'))b.onclick=()=>{
    a.angle=+b.dataset.fxang
    const sl=$('#fxAngle')
    if(sl){sl.value=a.angle;sl.style.setProperty('--pct',(a.angle/360*100)+'%');sl.nextElementSibling.textContent=a.angle+'°'}
    for(const x of $$('[data-fxang]'))x.setAttribute('aria-pressed',String(+x.dataset.fxang===a.angle))
    preset='';compare(false)
   }
   if($('#fxDetect'))$('#fxDetect').onclick=async e=>{
    const b=e.currentTarget
    b.disabled=true;b.textContent='Đang nghe nhạc…'
    try{
     let j=await api('analyze',{mode:'beats',id:musicId,from:0,to:musicDur})
     while(j.state==='run'){await new Promise(resolve=>setTimeout(resolve,240));j=await api('status',{job:j.id})}
     if(j.state==='error')throw Error(j.error)
     if(!alive()||!b.isConnected)return
     const {bpm,offset}=j.result
     if(bpm<40||bpm>220)throw Error('Nhịp ngoài khoảng 40–220. Thử chỉnh tay.')
     Object.assign(a,{bpm,offset,sync:true});compare(false);settings()
     $('#fxHint').textContent='Đã căn theo nhạc ở '+bpm+' nhịp/phút. Bật loa để nghe thử.'
    }catch(error){if(alive()&&b.isConnected){b.disabled=false;b.textContent='Dò lại';$('#fxHint').textContent=error.message}}
   }
  }
  for(const el of $$('[data-fxgroup]'))el.onclick=()=>{group=el.dataset.fxgroup;library()}
  $('.fxList').onclick=e=>{
   const b=e.target.closest('[data-fxitem]')
   if(!b)return
   const id=b.dataset.fxitem
   if(group==='combo'){draft=FX.preset(id);preset=id}
   else{
    const old=draft[group]
    draft[group]=FX.clean({[group]:{id,power:old?.power||65,...(old?.id===id?old:{})}})[group]
    preset=''
   }
   compare(false);settings()
  }
  $('#fxClear').onclick=()=>{draft={};preset='';compare(false);settings()}
  $('#fxCancel').onclick=()=>modal.close()
  $('#fxApply').onclick=()=>{
   const all=$('#fxAll')?.checked,fx=FX.clean(draft)
   modal.close()
   update(()=>{
    for(const target of all?P.clips:[c]){
     if(Object.keys(fx).length)target.fx=structuredClone(fx)
     else delete target.fx
    }
    layer='video';selected=i;sub='image';pos=start+Math.min(t,Math.max(0,span-.04))
   })
   say((active(c)?'Đã áp dụng hiệu ứng':'Đã bỏ hiệu ứng')+(all?' cho tất cả các đoạn.':' cho đoạn '+(i+1)+'.')+' Ctrl+Z để hoàn tác.')
  }
  const keys=e=>{
   if(!alive()||e.target.matches('input,button,select,textarea'))return
   if(e.key===' '){e.preventDefault();auto?stop():begin()}
  }
  document.addEventListener('keydown',keys)
  modal.addEventListener('close',()=>{
   closed=true;stop();document.removeEventListener('keydown',keys)
   v.onerror=v.onloadedmetadata=v.onseeked=v.onloadeddata=null
   for(const media of [v,song]){media.removeAttribute('src');media.load()}
  },{once:true})
  poster.onload=tiles;poster.src=thumb(c.id)
  library()
 }
 return {open,refresh,paint,inspector,remove,active,summary}
})()
