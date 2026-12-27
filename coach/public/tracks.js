'use strict'
// Non-destructive transitions, inset pictures and independently timed overlays.
const Tracks=(()=>{
 const all=()=>P?.overlays||[],selectedOverlay=()=>all()[selected]
 const name=type=>Cuts.styles.find(s=>s[0]===type)?.[1]||'Cắt thẳng'
 const point=i=>Cuts.point(P.clips,i),span=i=>point(i).duration
 const stampS=t=>round(t)+' s'
 const title=(c,i)=>'Đoạn '+(i+1)+' · '+F[c.id].name
 const option=(id,label,sel)=>'<option value="'+id+'" '+(id===sel?'selected':'')+'>'+esc(label)+'</option>'
 const make=()=>document.createElement('canvas')
 function blend(canvas,a,b,type,p){
  const W=canvas.width,H=canvas.height,ctx=canvas.getContext('2d')
  const paint=(im,x=0,y=0)=>ctx.drawImage(im,Math.round(x),Math.round(y),W,H)
  ctx.save()
  ctx.fillStyle='#000';ctx.fillRect(0,0,W,H)
  if(type==='fadeblack'||type==='fadewhite'){
   ctx.fillStyle=type==='fadeblack'?'black':'white';ctx.fillRect(0,0,W,H)
   ctx.globalAlpha=Math.abs(1-2*p);paint(p<.5?a:b)
  }else if(type.startsWith('slide')){
   const x=type==='slideleft'?-W:type==='slideright'?W:0
   const y=type==='slideup'?-H:type==='slidedown'?H:0
   paint(a,x*p,y*p);paint(b,x*(p-1),y*(p-1))
  }else{
   paint(a)
   if(type==='fade')ctx.globalAlpha=p
   else if(type!=='none'){
    ctx.beginPath()
    if(type==='circleopen')ctx.arc(W/2,H/2,p*Math.hypot(W,H)/2,0,2*Math.PI)
    else if(type==='wipeleft')ctx.rect(W*(1-p),0,W*p,H)
    else if(type==='wiperight')ctx.rect(0,0,W*p,H)
    else if(type==='wipeup')ctx.rect(0,H*(1-p),W,H*p)
    else ctx.rect(0,0,W,H*p)
    ctx.clip()
   }else ctx.globalAlpha=p>=.5?1:0
   paint(b)
  }
  ctx.restore()
 }
 function transitions(request){
  pause();panel()
  if(P.clips.length<2){
   popup('Chuyển cảnh','<p>Cần hai đoạn đặt cạnh nhau. Bạn có thể tách đoạn đang chọn bằng phím S hoặc thêm một video vào dòng thời gian.</p>'+btn('close','Đã hiểu','','primary block'));return
  }
  let i=limit(Number.isInteger(request)?request:(layer==='video'?selected:current),1,P.clips.length-1)
  let type,secs,loop,last=0
  const choices=P.clips.slice(1).map((c,j)=>option(j+1,(j+1)+' → '+(j+2)+'   '+F[P.clips[j].id].name+'  /  '+F[c.id].name,i)).join('')
  popup('Chuyển cảnh','<div class="cutPick"><div class="joinPane"><label>Điểm nối<select id="joinSelect">'+choices+'</select></label>'+
   '<div class="joinScreen"><canvas id="joinSample" width="640" height="360"></canvas><div id="joinName"></div></div>'+
   '<div class="joinCaption"><span>Minh họa bằng ảnh hai cảnh</span><button id="joinPlay" title="Dừng minh họa" class="flat">'+I('pause',16)+'</button></div>'+
   '<label class="joinTime">Thời lượng<input type="range" min=".1" max="2" value=".5" step=".05" id="joinTime"><output></output></label>'+
   '<label class="keepTime"><input type="checkbox" id="joinKeep">Giữ nguyên thời lượng</label>'+
   '<p id="joinStat" aria-live="polite"></p></div><div class="joinChoices">'+Cuts.styles.map(([id,n],k)=>'<button data-style="'+id+'"><i class="joinSymbol">'+['│','◑','●','○','⇠','⇢','⇡','⇣','←','→','↑','↓','◎'][k]+'</i>'+n+'</button>').join('')+'</div></div>'+
   '<div class="joinBottom"><label><input type="checkbox" id="joinAll"> Tất cả điểm nối</label><span class="space"></span><button id="joinApply" class="sub">Áp dụng</button><button id="joinTest" class="primary">'+I('play',14)+'Áp dụng và phát</button></div>')
  modal.className='joinDialog'
  const a=new Image(),b=new Image(),sample=$('#joinSample'),r=$('#joinTime'),every=$('#joinAll'),keep=$('#joinKeep')
  let paused=false,phase=0,origin=performance.now()
  function demo(ts){
   if(!modal.open||!sample.isConnected)return
   if(a.naturalWidth&&b.naturalWidth&&a.complete&&b.complete&&ts-last>31){
    const len=Math.max(.3,secs)
    if(!paused)phase=limit((((ts-origin)/1000)%(len+.9)-.45)/len,0,1)
    blend(sample,a,b,type,phase);last=ts
   }
   loop=requestAnimationFrame(demo)
  }
  function info(){
   const map=P.clips.map((c,j)=>j>0&&(every.checked||j===i)?{...c,enter:{type,seconds:secs,keep:keep.checked}}:c)
   const d=Cuts.point(map,i).duration,len=Cuts.at(map,map.length)
   keep.disabled=type==='none'
   $('#joinName').textContent=name(type)
   r.disabled=type==='none'
   r.style.setProperty('--pct',100*(secs-.1)/1.9+'%')
   r.nextElementSibling.textContent=type==='none'?'0 s':stampS(secs)
   const note=type==='none'?'Cắt thẳng':!d?'Đoạn quá ngắn, dùng cắt thẳng':keep.checked?'Lặp khung biên, giữ mốc tiếng':'Chồng hình và hòa tiếng'
   $('#joinStat').textContent=note+' · Tổng '+stampS(len)+(d&&d<secs-.001?' · Đã rút còn '+stampS(d):'')
   for(const btn of $$('[data-style]'))btn.setAttribute('aria-pressed',String(btn.dataset.style===type))
  }
  function load(){
   const c=P.clips[i]
   keep.checked=c.enter?c.enter.keep===true:true
   type=c.enter?.type||'fade';secs=c.enter?.seconds||.5;r.value=secs
   a.src=thumb(P.clips[i-1].id);b.src=thumb(c.id);origin=performance.now();info()
  }
  function apply(play){
   modal.close()
   update(()=>{
    for(const [j,c] of P.clips.entries())if(j&&(every.checked||j===i))c.enter={type,seconds:secs,keep:keep.checked}
    const start=at(i)-point(i).before
    layer='video';selected=i;pos=play?Math.max(0,start-.7):start+span(i)*.5
   })
   if(play)toggle()
  }
  $('#joinSelect').onchange=e=>{i=+e.target.value;load()}
  for(const b of $$('[data-style]'))b.onclick=()=>{type=b.dataset.style;origin=performance.now();info()}
  r.oninput=()=>{secs=+r.value;info()};every.onchange=keep.onchange=info
  $('#joinApply').onclick=()=>apply(false);$('#joinTest').onclick=()=>apply(true)
  $('#joinPlay').onclick=e=>{paused=!paused;e.currentTarget.innerHTML=I(paused?'play':'pause',16);e.currentTarget.title=paused?'Phát minh họa':'Dừng minh họa'}
  modal.addEventListener('close',()=>cancelAnimationFrame(loop),{once:true})
  load();demo(performance.now())
 }
 const previous=document.createElement('video'),surface=$('#blendSurface'),aCanvas=make(),bCanvas=make()
 const videoPool=[],rack=$('#pipStage')
 let mouse=null
 const snapToggle=$('#snapPip')
 snapToggle.onclick=()=>{
  const on=snapToggle.getAttribute('aria-pressed')!=='true'
  snapToggle.setAttribute('aria-pressed',String(on))
  say(on?'Đã bật hít mốc. Giữ Alt khi kéo để tạm tắt.':'Đã tắt hít mốc trên dòng thời gian.')
 }
 function blocked(p){
  if(!p?.locked)return false
  say('Lớp phủ đang khóa. Bấm ổ khóa bên cạnh tên lớp để sửa.')
  return true
 }
 function lock(p){
  update(()=>{p.locked=!p.locked})
 }
 const drawRequested=()=>{if(P&&!playing)render()}
 function prepare(v){
  v.playsInline=true;v.preload='auto'
  v.addEventListener('loadeddata',drawRequested);v.addEventListener('seeked',drawRequested)
  return v
 }
 prepare(previous)
 player.addEventListener('seeked',drawRequested)
 player.addEventListener('loadeddata',drawRequested)
 function sync(v,id,t,speed,vol,hold=false){
  const url=source(id)+(F[id]?.proxy?'?proxy=1':'')
  const changed=v.getAttribute('src')!==url
  if(changed)v.src=url
  v.playbackRate=speed;v.volume=limit(vol,0,1);v.muted=muted||vol<=0
  if(changed||(!v.seeking&&Math.abs(v.currentTime-t)>(playing&&!hold ? .105 : .016)))v.currentTime=t
  if(playing&&!hold&&v.paused&&!v.ended)v.play().catch(()=>{})
  if((!playing||hold)&&!v.paused)v.pause()
 }
 function silence(){
  previous.pause()
  videoPool.forEach(v=>v.pause())
 }
 function dim(canvas,c,t){
  const fade=Math.min(c.fade||0,duration(c)/2)
  if(!fade)return
  const opacity=limit(Math.min(t,duration(c)-t)/fade,0,1)
  const g=canvas.getContext('2d');g.fillStyle='rgba(0,0,0,'+(1-opacity)+')';g.fillRect(0,0,canvas.width,canvas.height)
 }
 // Keep the mask raster independent of the current scale keyframe.
 function applyMask(v,p,f){
  const shape=Motion.shapes.includes(p.mask)?p.mask:'none'
  const signature=[shape,p.feather,p.invert,f.width,f.height].join('|')
  if(v.maskSignature===signature)return
  v.maskSignature=signature
  v.style.maskImage='none'
  if(shape==='none')return
  const scale=Math.min(1,640/Math.max(f.width,f.height))
  const w=Math.max(2,Math.round(f.width*scale)),h=Math.max(2,Math.round(f.height*scale))
  const c=make();c.width=w;c.height=h
  const ctx=c.getContext('2d'),data=ctx.createImageData(w,h),alpha=Motion.mask(p,w,h)
  for(let i=0;i<alpha.length;i++)data.data[4*i+3]=alpha[i]
  ctx.putImageData(data,0,0)
  v.style.maskImage='url("'+c.toDataURL()+'")'
  v.style.maskSize='100% 100%'
 }
 const keyTime=p=>Motion.at(p,pos)
 const inRange=p=>!!p&&pos>=p.at-1e-7&&pos<p.at+p.length-1e-7&&pos<total()
 const here=p=>Motion.sample(p,keyTime(p))
 function setPose(p,changes){
  if(!p||p.locked)return false
  if(!Motion.keys(p).length){Object.assign(p,changes);return true}
  if(!inRange(p)){say('Đưa vạch phát vào lớp phủ để chỉnh mốc.');return false}
  if(!Motion.put(p,keyTime(p),changes)){say('Đã đủ '+Motion.limitOf(p)+' mốc. Hãy xóa bớt một mốc.');return false}
  return true
 }
 function mark(){
  const p=selectedOverlay()
  if(layer!=='pip'||!p)return say('Chọn một lớp phủ V2, V3 hoặc V4 để đặt mốc.')
  if(blocked(p))return
  if(!inRange(p))return say('Đưa vạch phát vào lớp phủ để đặt mốc.')
  const t=keyTime(p),removing=Motion.keys(p).some(k=>Motion.near(k.t,t))
  if(!removing&&Motion.keys(p).length>=Motion.limitOf(p))return say('Tối đa '+Motion.limitOf(p)+' mốc trên một lớp.')
  update(()=>Motion.toggle(p,t))
  say(removing?'Đã bỏ mốc.':'Đã đặt mốc. Di chuyển vạch phát rồi kéo hình để tạo mốc tiếp theo.')
 }
 function jumpKey(k,t){
  pause();layer='pip';selected=k;seek(t);showInspector();timeline()
  const el=$('#scroll'),x=t*scale
  if(el&&(x<el.scrollLeft||x>el.scrollLeft+el.clientWidth-8))el.scrollLeft=Math.max(0,x-el.clientWidth/2)
 }
 function neighbor(p,next){
  const list=Motion.visible(p),t=(p.from||0)+pos-p.at
  return next?list.find(k=>k.t>t+Motion.eps):list.findLast(k=>k.t<t-Motion.eps)
 }
 function refreshMotion(){
  const p=selectedOverlay(),button=$('#keyButton')
  if(layer!=='pip'||!p||p.locked||!button)return
  const on=inRange(p),current=on&&Motion.keys(p).some(k=>Motion.near(keyTime(p),k.t))
  const pose=here(p)
  button.disabled=!on
  button.setAttribute('aria-pressed',String(current))
  button.textContent=current?'◆  Bỏ mốc':'◇  Đặt mốc'
  $('#keyPrev').disabled=!neighbor(p,false)
  $('#keyNext').disabled=!neighbor(p,true)
  $('#keyCount').textContent=Motion.visible(p).length+' mốc'
  const bar=$('#keyScrub')
  bar.max=Math.max(.001,p.length-.001)
  bar.value=limit(pos-p.at,0,+bar.max)
  bar.style.setProperty('--pct',(+bar.value/+bar.max*100)+'%')
  $('#keyClock').textContent=on?(+bar.value).toFixed(2)+' s':'Ngoài lớp'
  for(const v of $$('#inspector [data-key]')){
   const k=v.dataset.key
   if(!Motion.properties.includes(k))continue
   v.disabled=Motion.keys(p).length>0&&!on
   if(document.activeElement===v&&typeof rangeBefore!=='undefined'&&rangeBefore)continue
   const val=Math.round(pose[k]*100)
   v.value=val
   v.style.setProperty('--pct',((val-v.min)/(v.max-v.min)*100)+'%')
   v.nextElementSibling.textContent=val+'%'
  }
  for(const el of $$('.keyDot'))el.classList.toggle('lit',Motion.near(Number(el.dataset.at),pos))
 }
 function motionPanel(p){
  const keys=Motion.keys(p)
  const menu=(id,values,current)=>'<select data-motion="'+id+'">'+values.map(([k,n])=>option(k,n,current)).join('')+'</select>'
  const shapes=[['none','Toàn khung'],['circle','Tròn'],['ellipse','Bầu dục'],['round','Bo góc'],['diamond','Hình thoi'],['left','Nửa trái']]
  const ease=[['linear','Đều'],['smooth','Êm hai đầu'],['hold','Nhảy mốc']]
  return '<section class="motionCard"><div class="motionTitle"><strong>Chuyển động</strong><span id="keyCount">'+Motion.visible(p).length+' mốc</span></div>'+
   '<div class="kActions"><button id="keyPrev" data-pipbtn="prevKey" title="Mốc trước">‹</button><button id="keyButton" title="Thêm hoặc bỏ mốc (K)" data-pipbtn="key">◇ Đặt mốc</button><button id="keyNext" data-pipbtn="nextKey" title="Mốc tiếp theo">›</button></div>'+
   '<div class="kSeek"><input id="keyScrub" aria-label="Vị trí trong lớp phủ" type="range" min="0" max="'+p.length+'" step=".001" value="0"><output id="keyClock"></output></div>'+
   '<div class="trackRow"><button id="trackBtn" data-pipbtn="track" title="Kéo khung quanh chủ thể trên V1 để lớp phủ đi theo">◎ Bám theo</button><label class="trackOpt" title="Thay đổi kích thước lớp phủ theo chủ thể"><input type="checkbox" id="trackScale" '+(p.track?.scale?'checked':'')+'>Theo cỡ</label></div>'+
   (keys.length?'<label class="field">Nhịp di chuyển'+menu('ease',ease,p.ease||'linear')+'</label><button class="keyReset" data-pipbtn="clearKeys" title="Giữ hình tại vạch phát và bỏ toàn bộ mốc">Bỏ hết mốc, giữ hình hiện tại</button>':
    '<div class="kPresets"><button data-pipbtn="glide">Lướt ngang</button><button data-pipbtn="breathe">Phóng nhẹ</button><button data-pipbtn="appear">Hiện dần</button></div>')+
   '<p>'+(keys.length?'Đổi thời điểm rồi kéo hình hoặc chỉnh thanh trượt để thêm mốc.':'Bấm K để lưu mốc đầu hoặc chọn mẫu có sẵn.')+'</p></section>'+
   '<label class="field">Hòa trộn'+menu('blend',Motion.blends.map(([k,n])=>[k,n]),p.blend||'normal')+'</label>'+
   '<label class="field">Mặt nạ'+menu('mask',shapes,p.mask||'none')+'</label>'+
   (p.mask&&p.mask!=='none'?'<label class="field">Đảo vùng<input type="checkbox" data-motion="invert" '+(p.invert?'checked':'')+'></label>'+slider('Mềm mép','feather',p.feather||0,0,100):'')
 }
 function configure(v){
  const p=selectedOverlay(),k=v.dataset.motion
  if(!p||p.locked)return
  if(k==='invert')update(()=>p.invert=v.checked)
  else if(k==='blend'&&Motion.blendIds.includes(v.value)||k==='mask'&&Motion.shapes.includes(v.value)||k==='ease'&&Motion.eases.includes(v.value))update(()=>p[k]=v.value)
 }
 function scrub(t){
  const p=selectedOverlay()
  if(p&&Number.isFinite(t)){pause();seek(p.at+limit(t,0,p.length-.001))}
 }
 let roiCleanup=null
 function cancelTrack(){if(roiCleanup){roiCleanup();roiCleanup=null}}
 function pickROI(tip,onPick){
  cancelTrack()
  const frame=$('#frame'),ov=document.createElement('div')
  ov.id='trackOverlay'
  ov.innerHTML='<div class="trackTip"><span>'+esc(tip||'Kéo khung quanh chủ thể trên V1')+'</span><button type="button" id="trackCancel">Hủy</button></div><div class="trackBox" hidden></div>'
  frame.appendChild(ov)
  const boxEl=ov.querySelector('.trackBox')
  let dragBox=null
  const onKey=e=>{if(e.key==='Escape'){cancelTrack();say('Đã hủy chọn chủ thể.')}}
  window.addEventListener('keydown',onKey)
  roiCleanup=()=>{window.removeEventListener('keydown',onKey);ov.remove()}
  ov.querySelector('#trackCancel').onclick=e=>{e.stopPropagation();cancelTrack();say('Đã hủy chọn chủ thể.')}
  ov.onclick=e=>e.stopPropagation()
  ov.onpointerdown=e=>{
   if(e.button!==0||e.target.closest('button'))return
   e.preventDefault();e.stopPropagation()
   const r=ov.getBoundingClientRect()
   dragBox={x0:limit(e.clientX-r.left,0,r.width),y0:limit(e.clientY-r.top,0,r.height),x1:0,y1:0,r}
   dragBox.x1=dragBox.x0;dragBox.y1=dragBox.y0
   ov.setPointerCapture(e.pointerId)
  }
  ov.onpointermove=e=>{
   if(!dragBox)return
   const {r}=dragBox
   dragBox.x1=limit(e.clientX-r.left,0,r.width);dragBox.y1=limit(e.clientY-r.top,0,r.height)
   const l=Math.min(dragBox.x0,dragBox.x1),t=Math.min(dragBox.y0,dragBox.y1)
   const w=Math.abs(dragBox.x1-dragBox.x0),h=Math.abs(dragBox.y1-dragBox.y0)
   boxEl.hidden=w<4||h<4
   Object.assign(boxEl.style,{left:l+'px',top:t+'px',width:w+'px',height:h+'px'})
  }
  ov.onpointerup=e=>{
   if(!dragBox)return
   const {x0,y0,x1,y1,r}=dragBox;dragBox=null
   const l=Math.min(x0,x1),t=Math.min(y0,y1),w=Math.abs(x1-x0),h=Math.abs(y1-y0)
   if(w<12||h<12){boxEl.hidden=true;return say('Khung chọn quá nhỏ. Hãy kéo rộng hơn quanh chủ thể.')}
   cancelTrack()
   onPick({x:l/r.width,y:t/r.height,w:w/r.width,h:h/r.height})
  }
  say('Kéo một khung chữ nhật quanh chủ thể trên trình xem.')
 }
 function startTrack(){
  cancelTrack()
  const p=selectedOverlay()
  if(!p||blocked(p))return
  if(!P.clips.length)return say('Cần có video chính V1 để bám chủ thể.')
  pause()
  if(!inRange(p))seek(p.at)
  const clipIdx=Cuts.index(P.clips,pos),c=P.clips[clipIdx]
  if(!c||!F[c.id]?.video)return say('Không tìm thấy video V1 tại vạch phát.')
  pickROI('Kéo khung quanh chủ thể trên V1',async rect=>{
   const followScale=!!$('#trackScale')?.checked
   const clipAt=at(clipIdx),clipEnd=clipAt+duration(c),u=pos-clipAt
   const f1=F[c.id],srcRatio=f1.width/f1.height,frameRatio=Follow.ratio(P.ratio),cam=Retime.sample(c,u)
   const p1=Follow.frameToSrc(rect.x,rect.y,{srcRatio,frameRatio,fit:c.fit,cam})
   const p2=Follow.frameToSrc(rect.x+rect.w,rect.y+rect.h,{srcRatio,frameRatio,fit:c.fit,cam})
   const sx1=limit(Math.min(p1.x,p2.x),0,1),sy1=limit(Math.min(p1.y,p2.y),0,1)
   const sx2=limit(Math.max(p1.x,p2.x),0,1),sy2=limit(Math.max(p1.y,p2.y),0,1)
   if(sx2-sx1<.02||sy2-sy1<.02)return say('Khung chọn nằm ngoài video gốc hoặc quá nhỏ.')
   const projFrom=Math.max(p.at,clipAt),projTo=Math.min(p.at+p.length,clipEnd)
   const srcFrom=limit(Retime.source(c,projFrom-clipAt),c.start,c.end)
   const srcTo=limit(Retime.source(c,projTo-clipAt),srcFrom,c.end)
   const srcAnchor=limit(Retime.source(c,u),srcFrom,srcTo)
   try{
    const res=await monitor(await api('track',{id:c.id,from:srcFrom,to:srcTo,anchor:srcAnchor,box:{x:sx1,y:sy1,w:sx2-sx1,h:sy2-sy1}}))
    const built=Follow.toOverlayKeys(res.points,p,c,{clipAt,srcRatio,frameRatio:P.ratio,overlayRatio:F[p.id].width/F[p.id].height,anchorTime:pos,followScale})
    if(!built.keys.length)throw Error('Không tạo được mốc bám từ đoạn này.')
    update(()=>{p.keys=built.keys;p.ease=built.ease;p.track={scale:followScale,count:built.keys.length}})
    const lostNote=res.lostAt!=null?' (mất dấu lúc '+stamp(clipAt+Retime.elapsed(c,res.lostAt))+')':''
    say('Đã bám chủ thể với '+built.keys.length+' mốc'+lostNote+'. Bấm Space để xem thử.')
   }catch(err){if(err.message!=='Đã hủy.')problem(err);else say('Đã hủy bám chủ thể.')}
  })
 }
 function keyButtons(action){
  const p=selectedOverlay()
  if(!p||blocked(p))return
  if(action==='key')mark()
  else if(action==='track')startTrack()
  else if(action==='clearKeys')update(()=>Motion.clear(p,keyTime(p)))
  else if(action==='prevKey'||action==='nextKey'){
   const k=neighbor(p,action==='nextKey')
   if(k)jumpKey(selected,Motion.time(p,k))
  }else if(['glide','breathe','appear'].includes(action)){
   update(()=>{Motion.preset(p,action);pos=p.at})
   say('Đã đặt mốc. Bấm Space để xem thử.')
  }
 }
 function render(){
  if(!P)return
  const c=P.clips[current],local=pos-at(current),entry=point(current),exit=point(current+1)
  const frame=$('#frame'),W=frame.clientWidth,H=frame.clientHeight
  let shown=false
  if(c)player.volume=limit(c.volume,0,1)
  // Before a preserved cut the main player still plays A. After the cut it
  // plays B. Only the auxiliary player is frozen and it never contributes audio.
  const outgoing=!!(c&&exit.before&&local>=duration(c)-exit.before)
  const incoming=!!(c&&entry.duration&&local>=-.001&&local<entry.after)
  if(W&&H&&(outgoing||incoming)){
   const i=outgoing?current+1:current,join=outgoing?exit:entry
   const old=P.clips[i-1],next=P.clips[i],hold=!join.overlap
   const q=limit((pos-at(i)+join.before)/join.duration,0,1)
   const last=duration(old),frameTime=1/((F[old.id].fps||30)*Retime.rate(old,old.end))
   const tA=outgoing?local:hold?Math.max(0,last-frameTime*.5):last-join.duration+local
   const tB=outgoing?0:local
   if(outgoing)sync(previous,next.id,next.start,Retime.rate(next,next.start),0,true)
   else sync(previous,old.id,limit(Retime.source(old,tA),old.start,old.end-.001),Retime.rate(old,Retime.source(old,tA)),hold?0:old.volume*(1-q),hold)
   if(!hold)player.volume=limit(c.volume*q,0,1)
   const max=Math.max(400,Math.min(960,Math.max(W,H)))
   if(EffectDesk.paint(aCanvas,outgoing?player:previous,old,tA,at(i-1),W/H,max)&&EffectDesk.paint(bCanvas,outgoing?previous:player,next,tB,at(i),W/H,max)){
    dim(aCanvas,old,tA);dim(bCanvas,next,tB)
    if(surface.width!==aCanvas.width||surface.height!==aCanvas.height){surface.width=aCanvas.width;surface.height=aCanvas.height}
    blend(surface,aCanvas,bCanvas,next.enter.type,q);shown=true
   }
  }else if(!previous.paused)previous.pause()
  surface.hidden=!shown
  refreshMotion()
  const list=all()
  while(videoPool.length>list.length){const v=videoPool.pop();v.pause();v.removeAttribute('src');v.remove()}
  list.forEach((p,k)=>{
   let v=videoPool[k]
   if(!v){
    v=prepare(document.createElement('video'));v.className='pipVideo';v.dataset.pip=String(k)
    v.onpointerdown=e=>pickup(e,k,'picture');v.onclick=e=>e.stopPropagation()
    videoPool.push(v);rack.appendChild(v)
   }
   const f=F[p.id],t=pos-p.at,visible=!!c&&!p.hidden&&f&&t>=-.0001&&t<p.length&&W&&H
   v.hidden=!visible;v.classList.toggle('locked',!!p.locked)
   if(!visible){v.pause();return}
   const box=Cuts.box({...p,...here(p)},f,W,H)
   applyMask(v,p,f)
   v.classList.toggle('picked',layer==='pip'&&selected===k)
   Object.assign(v.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px',opacity:box.alpha,mixBlendMode:Motion.cssBlend(p.blend)})
   sync(v,p.id,limit(p.from+t,p.from,f.duration-.001),1,box.volume)
  })
 }
 function menu(){
  pause();panel()
  if(!P.clips.length)return say('Hãy thêm video chính trước khi đặt lớp phủ.')
  if(all().length>=Cuts.limit)return say('Đã có ba lớp phủ. Chọn một lớp để chỉnh hoặc xóa.')
  const files=Object.values(F).filter(f=>f.video).reverse().sort((a,b)=>Number(a.demo)-Number(b.demo))
  popup('Thêm lớp phủ','<p>Chọn ảnh hoặc video để đặt lên cảnh chính tại '+stamp(pos)+'. Kéo hình trên trình xem để đổi vị trí. Tiếng lớp phủ ban đầu được tắt.</p>'+
   '<button id="importPip" class="tint block">'+I('plus')+'Nhập riêng từ máy</button><div class="pipGrid">'+files.map(f=>'<button data-addpip="'+f.id+'" class="tile"><div class="thumb"><img src="'+thumb(f.id)+'" alt=""><span>'+stamp(f.duration,false)+'</span></div><span class="filename">'+esc(f.name)+'</span></button>').join('')+'</div><p id="pipAlert"></p>')
  for(const b of $$('[data-addpip]'))b.onclick=()=>add(b.dataset.addpip)
  $('#importPip').onclick=async e=>{
   const b=e.currentTarget;b.disabled=true
   try{
    const {added,errors}=await api('pick')
    for(const f of added)F[f.id]=f
    if(!b.isConnected)return
    const vid=added.find(f=>f.video)
    if(vid)add(vid.id)
    else $('#pipAlert').textContent=errors.join(' ')||(added.length?'Chọn tệp ảnh hoặc video.':'')
   }catch(err){if(b.isConnected)$('#pipAlert').textContent=err.message}
   finally{b.disabled=false}
  }
 }
 function add(id,original=null){
  if(!P.clips.length||all().length>=Cuts.limit)return say('Cần có video chính và tối đa ba lớp phủ.')
  modal.close()
  update(()=>{
   const list=P.overlays??=[],start=total()-pos<.12?0:pos
   const p=original?{...structuredClone(original),x:1-original.x,hidden:false,locked:false,keys:Motion.keys(original).map(k=>({...k,x:1-k.x}))}:{id,at:start,from:0,length:Math.min(F[id].duration,total()-start),size:.38,x:.94,y:list.length%2 ? .08 : .9,alpha:1,volume:0}
   list.push(p);selected=list.length-1;layer='pip';pos=p.at
  })
  say('Đã thêm lớp phủ. Kéo hình để đặt vị trí hoặc chọn Chỉnh để đổi kích thước.')
 }
 function focus(k,jump=true){
  const p=all()[k]
  if(!p)return
  pause();layer='pip';selected=k
  if(jump)seek(limit(p.at+Math.min(.2,p.length*.4),0,total()))
  showInspector();timeline()
 }
 function pickup(e,k,mode){
  if(e.button!==0)return
  const p=all()[k];if(!p)return
  e.preventDefault();e.stopPropagation()
  const playhead=pos
  focus(k,mode!=='picture')
  if(p.locked){panel('inspector');return}
  const marks=[playhead,total(),...P.clips.map((c,i)=>at(i)),...(P.beats?.times||[])]
  for(const [i,o] of all().entries())if(k!==i)marks.push(o.at,o.at+o.length)
  const frame=$('#frame'),W=frame.clientWidth,H=frame.clientHeight,box=Cuts.box({...p,...here(p)},F[p.id],W,H)
  mouse={mode,k,marks,sx:e.clientX,sy:e.clientY,old:structuredClone(P),scale,W:Math.max(1,W-box.w),H:Math.max(1,H-box.h)}
 }
 window.addEventListener('pointermove',e=>{
  if(!mouse)return
  const {k,mode,old,sx,sy,W,H,scale:s}=mouse,orig=old.overlays[k],p=all()[k]
  if(!p)return
  const dx=e.clientX-sx,dy=e.clientY-sy
  if(!mouse.moved&&Math.abs(dx)+Math.abs(dy)<3)return
  mouse.moved=true
  const minLen=Math.min(.12,orig.length)
  const edges=mode==='trimIn'?[orig.at]:mode==='trimOut'?[orig.at+orig.length]:[orig.at,orig.at+orig.length]
  const delta=!e.altKey&&snapToggle.getAttribute('aria-pressed')==='true'?Cuts.snap(dx/s,edges,mouse.marks,s):dx/s
  if(mode==='picture'){
   const pose=here(orig)
   setPose(p,{x:limit(pose.x+dx/W,0,1),y:limit(pose.y+dy/H,0,1)})
   render()
  }else{
   if(mode==='trimIn'){
    const diff=limit(delta,-Math.min(orig.at,orig.from),orig.length-minLen)
    p.at=orig.at+diff;p.length=orig.length-diff;p.from=orig.from+diff
   }else if(mode==='trimOut'){
    p.length=limit(orig.length+delta,minLen,Math.min(F[p.id].duration-p.from,total()-p.at))
   }else p.at=limit(orig.at+delta,0,Math.max(0,total()-p.length))
   seek(mode==='trimOut'?p.at+p.length-.05:p.at);timeline()
  }
 })
 function finish(cancel){
  if(!mouse)return
  const {old,moved,mode}=mouse;mouse=null
  if(cancel){P=old;draw();return}
  if(moved){checkpoint(old);draw();save()}
  else if(mode!=='picture')panel('inspector')
 }
 window.addEventListener('pointerup',()=>finish(false))
 window.addEventListener('pointercancel',()=>finish(true))
 function drop(){
  if(!selectedOverlay()||blocked(selectedOverlay()))return
  update(()=>{P.overlays.splice(selected,1);layer='video';selected=Math.max(0,current)})
 }
 function splitPip(){
  const p=selectedOverlay()
  if(!p||blocked(p))return
  const d=pos-p.at
  if(all().length>=Cuts.limit||d<.1||p.length-d<.1)return say('Cần một lớp trống và vạch phát ở giữa lớp phủ.')
  update(()=>{
   const b={...structuredClone(p),at:pos,length:p.length-d,from:p.from+d};p.length=d
   P.overlays.splice(++selected,0,b)
  })
 }
 function reorder(k,step){
  const n=k+step
  if(!all()[n]||blocked(all()[k])||blocked(all()[n]))return
  update(()=>{const a=all();[a[k],a[n]]=[a[n],a[k]];selected=n;layer='pip'})
 }
 const num=(n,key,value)=>'<label class="field">'+n+' (s)<input type="number" min="0" step=".05" data-piptime="'+key+'" value="'+round(value)+'"></label>'
 function inspector(){
  const p=selectedOverlay(),f=F[p.id]
  const pose=here(p)
  const heading=head('Lớp phủ V'+(selected+2))+'<div class="pipName filename">'+esc(f.name)+'</div>'
  if(p.locked)return heading+'<p>Lớp này đã khóa vị trí, thời gian và thứ tự.</p><button class="tint block" data-pipbtn="lock">'+I('unlock',16)+'Mở khóa lớp</button>'
  return heading+
   '<div class="pipBar"><button data-pipbtn="toggle">'+(p.hidden?'Hiện lớp':'Ẩn lớp')+'</button><button data-pipbtn="lock" title="Khóa lớp" aria-label="Khóa lớp">'+I('unlock',15)+'</button><button title="Đưa lớp lên" data-pipbtn="higher" '+(selected===all().length-1?'disabled':'')+'>↑</button><button title="Hạ lớp xuống" data-pipbtn="lower" '+(!selected?'disabled':'')+'>↓</button><button title="Xóa lớp" data-pipbtn="drop">'+I('trash',15)+'</button></div>'+
   motionPanel(p)+slider('Kích thước','size',pose.size,12,100)+slider('Độ hiện','alpha',pose.alpha,0,100)+slider('Vị trí ngang','x',pose.x,0,100)+slider('Vị trí dọc','y',pose.y,0,100)+
   (f.audio?slider('Âm lượng','volume',p.volume,0,100):'')+
   '<div class="part">'+num('Bắt đầu','at',p.at)+num('Thời lượng','length',p.length)+num('Điểm vào','from',p.from)+'</div><p>Kéo hình để đổi vị trí. Kéo hai mép để cắt. Khi Hít mốc bật, giữ Alt để kéo tự do.</p>'
 }
 function adjust(key,val){
  const p=selectedOverlay(),f=F[p.id],min=Math.min(.1,total(),f.duration)
  if(blocked(p)||!Number.isFinite(val))return showInspector()
  update(()=>{
   if(key==='from')p.from=limit(val,0,f.duration-min)
   if(key==='at')p.at=limit(val,0,total()-min)
   if(key==='length')p.length=val
   p.length=limit(p.length,min,Math.min(total()-p.at,f.duration-p.from))
   pos=p.at
  })
 }
 function reconcile(){
  if(!P.overlays?.length)return
  if(!P.clips.length){P.overlays=P.overlays.filter(p=>p.locked);if(layer==='pip'&&!selectedOverlay()){layer='video';selected=0}return}
  const len=total()
  // Keep an off-screen clip editable after the main track is shortened.
  for(const p of P.overlays){
   if(p.locked)continue
   if(p.at>=len)p.at=Math.max(0,len-Math.min(len,p.length))
   p.length=Math.min(p.length,len-p.at)
  }
  if(layer==='pip'&&!selectedOverlay()){layer='video';selected=0}
 }
 function lines(){
  const list=all(),legend=$('#legend'),strip=$('#strip')
  for(const el of $$('[data-extra-row]'))el.remove()
  const count=list.length
  $('#timeline').dataset.depth=count
  const heights='var(--ruleH) minmax(16px,.72fr) '+list.slice().reverse().map(p=>Motion.visible(p).length?'minmax(27px,1fr) ':'minmax(16px,.8fr) ').join('')+'minmax(24px,1.55fr) minmax(18px,1fr)'
  strip.style.gridTemplateRows=legend.style.gridTemplateRows=heights
  for(let k=count-1;k>=0;k--){
   const p=list[k],f=F[p.id]
   const label=document.createElement('div'),row=document.createElement('div')
   label.dataset.extraRow=row.dataset.extraRow=String(k);label.className='pipLabel';row.className='pipRow'
   label.innerHTML='<button title="'+(p.hidden?'Hiện':'Ẩn')+' lớp phủ V'+(k+2)+'">'+I(p.hidden?'eyeOff':'eye',14)+' V'+(k+2)+'</button>'
   label.innerHTML+='<button class="pipLock" title="'+(p.locked?'Mở khóa':'Khóa')+' lớp V'+(k+2)+'" aria-pressed="'+!!p.locked+'">'+I(p.locked?'lock':'unlock',14)+'</button>'
   label.firstChild.onclick=()=>update(()=>p.hidden=!p.hidden)
   label.lastChild.onclick=()=>lock(p)
   row.classList.toggle('locked',!!p.locked)
   legend.insertBefore(label,$('#mainLabel'))
   const active=layer==='pip'&&k===selected
   row.innerHTML='<button title="'+esc(f.name)+'" class="segment '+(active?'active':'')+(p.hidden?' dimmed':'')+'" style="left:'+p.at*scale+'px;width:'+Math.max(4,p.length*scale)+'px"><span>V'+(k+2)+' · '+esc(f.name)+' · '+stampS(p.length)+'</span><b class="handle left" data-edge="trimIn"></b><b class="handle right" data-edge="trimOut"></b></button>'
   row.firstChild.onpointerdown=e=>pickup(e,k,e.target.dataset.edge||'shift')
   row.firstChild.onclick=e=>{if(!e.detail){focus(k);panel('inspector')}}
   const visibleKeys=Motion.visible(p)
   row.classList.toggle('withKeys',visibleKeys.length>0)
   for(const key of visibleKeys){
    const dot=document.createElement('button'),t=Motion.time(p,key)
    dot.className='keyDot';dot.style.left=t*scale+'px'
    dot.dataset.at=String(t)
    dot.title='Mốc V'+(k+2)+' · '+stampS(t)
    dot.onpointerdown=e=>e.stopPropagation()
    dot.onclick=e=>{e.stopPropagation();jumpKey(k,t)}
    row.appendChild(dot)
   }
   strip.insertBefore(row,$('#videoTrack'))
  }
  const main=$('#videoTrack')
  for(let i=1;i<P.clips.length;i++){
   const d=span(i),start=at(i)-point(i).before,transition=P.clips[i].enter,b=document.createElement('button')
   b.className='knot'+(d?' on':'')
   b.title='Chuyển cảnh '+i+' → '+(i+1)+' · '+(d?name(transition.type)+' '+stampS(d):'Cắt thẳng')
   if(d&&transition.keep===true){b.classList.add('kept');b.title+=' · Giữ thời lượng'}
   b.style.left=(start+d/2)*scale+'px';b.dataset.knot=String(i)
   b.innerHTML=I('transition',15)
   b.onclick=()=>transitions(i)
   if(d){
    const line=document.createElement('div');line.className='overlap'+(transition.keep===true?' kept':'');line.style.left=start*scale+'px';line.style.width=d*scale+'px';main.appendChild(line)
   }
   main.appendChild(b)
  }
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-pipbtn]')
  if(!b||layer!=='pip')return
  const action=b.dataset.pipbtn
  if(action==='lock')lock(selectedOverlay())
  else if(action==='drop')drop()
  else if(action==='toggle')update(()=>{const p=selectedOverlay();p.hidden=!p.hidden})
  else if(action==='higher'||action==='lower')reorder(selected,action==='higher'?1:-1)
  else keyButtons(action)
 })
 return {add,mark,scrub,setPose,configure,dragging:()=>!!mouse,transitions,menu,render,silence,lines,inspector,adjust,reconcile,drop,splitPip,selectedOverlay,copy:()=>add(selectedOverlay().id,selectedOverlay()),span,pickROI,cancelTrack}
})()
Object.assign(commands,{transitions:()=>Tracks.transitions(),overlay:Tracks.menu})
