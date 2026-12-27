'use strict'
const Steady=(()=>{
 const levelNames={light:'Nhẹ',normal:'Vừa',strong:'Mạnh',tripod:'Giữ cố định'}
 function inspector(c){
  if(c.priorStable)return c.priorCut?'<p>Đã chống rung trước khi tách nền. Khôi phục nền để gỡ chống rung.</p>':btn('restoreStable','Gỡ chống rung','undo','block steadyBtn')
  return /\.(png|jpe?g|webp)$/i.test(F[c.id]?.name)?'':btn('steady','Chống rung','video','block steadyBtn')
 }
 async function open(){
  const clip=video(),i=selected
  if(layer!=='video'||!clip)return say('Chọn đoạn video trên V1 trước.')
  if(clip.end-clip.start<.5)return say('Chọn đoạn dài ít nhất nửa giây.')
  pause()
  const infoNow=await api('init')
  if(P.clips[i]!==clip||layer!=='video'||selected!==i)return
  Object.assign(info,{folder:infoNow.folder,free:infoNow.free})
  const f=F[clip.id],playheadSrc=limit(Retime.source(clip,pos-at(i)),clip.start,clip.end)
  const previewDur=round(Math.min(4,clip.end-clip.start))
  popup('Chống rung · V1','<div class="card"><b>'+esc(f.name)+'</b><br>'+round(clip.end-clip.start)+' giây video gốc · '+f.width+' × '+f.height+'</div>'+
   '<label class="field">Mức ổn định<select id="steadyLevel">'+opts([['light','Nhẹ · lia máy'],['normal','Vừa · cầm tay'],['strong','Mạnh · đi bộ'],['tripod','Giữ cố định · máy đứng yên']],'normal')+'</select></label>'+
   '<label class="field" id="steadyRefField" hidden>Khung tham chiếu<select id="steadyRef">'+opts([['first','Khung đầu đoạn'],['playhead','Tại vạch phát ('+stamp(playheadSrc)+')']],'first')+'</select></label>'+
   '<label class="field">Xử lý viền<select id="steadyBorder">'+opts([['zoom','Tự phóng · cắt mép'],['blur','Giữ viền · lấp mờ']],'zoom')+'</select></label>'+
   '<div class="steadyTools"><button id="steadyPreviewBtn">Xem trước '+previewDur+'s & Đo rung</button><span id="steadyHint"></span></div>'+
   '<div id="steadyPreviewBox" hidden>'+
    '<div class="steadySplit" id="steadySplit">'+
     '<video id="steadyPrevBefore" muted playsinline preload="auto"></video>'+
     '<video id="steadyPrevAfter" muted playsinline preload="auto"></video>'+
     '<div class="steadyDiv" id="steadyDiv"><b>‹ ›</b></div>'+
     '<span class="steadyTag before">Gốc</span><span class="steadyTag after">Sau chống rung</span>'+
    '</div>'+
    '<div class="steadyPlayer"><button id="steadyPrevPlay">Phát</button><input id="steadyPrevSeek" aria-label="Vị trí xem trước" type="range" step=".01" min="0" max="4" value="0"><output id="steadyPrevClock"></output><button id="steadyPrevMode" class="flat">Xem gốc</button></div>'+
   '</div>'+
   '<div id="folderInfo" class="card">'+folderInfo()+'</div><p>Bản sao sẽ được thêm vào Tư liệu. Chỉ thay đoạn trên V1 khi bạn chọn dùng.</p>'+
   '<button class="primary block" id="steadyStart">Tạo bản chống rung</button>')
  modal.className='tempoDialog'
  const levelEl=$('#steadyLevel'),refField=$('#steadyRefField'),refEl=$('#steadyRef'),borderEl=$('#steadyBorder')
  const prevBtn=$('#steadyPreviewBtn'),hintEl=$('#steadyHint'),prevBox=$('#steadyPreviewBox')
  const splitBox=$('#steadySplit'),vBefore=$('#steadyPrevBefore'),vAfter=$('#steadyPrevAfter')
  const playBtn=$('#steadyPrevPlay'),seekEl=$('#steadyPrevSeek'),clockEl=$('#steadyPrevClock'),modeBtn=$('#steadyPrevMode')
  let req=0,live=false,closed=false,pStart=clip.start,pLen=previewDur,splitPct=50,showOrig=false,dragging=false
  const syncRef=()=>{refField.hidden=levelEl.value!=='tripod'}
  levelEl.onchange=syncRef;syncRef()
  const refValue=()=>levelEl.value==='tripod'&&refEl.value==='playhead'?playheadSrc:clip.start
  function setSplit(pct){
   splitPct=limit(pct,0,100)
   splitBox.style.setProperty('--split',splitPct+'%')
   splitBox.classList.toggle('origOnly',showOrig)
   modeBtn.textContent=showOrig?'Chia đôi':'Xem gốc'
  }
  const put=t=>{seekEl.value=t;seekEl.style.setProperty('--pct',100*t/Math.max(.01,pLen)+'%');clockEl.textContent=stamp(t)+' / '+stamp(pLen)}
  function stopPrev(){live=false;cancelAnimationFrame(req);vBefore.pause();vAfter.pause();playBtn.textContent='Phát'}
  function movePrev(t){vBefore.currentTime=pStart+t;vAfter.currentTime=t;put(t)}
  function stepPrev(){
   if(!live||closed)return
   const t=vAfter.currentTime
   if(t>=pLen-.02||vAfter.ended){stopPrev();movePrev(0);return}
   if(!vBefore.seeking&&Math.abs(vBefore.currentTime-pStart-t)>.08)vBefore.currentTime=pStart+t
   put(t);req=requestAnimationFrame(stepPrev)
  }
  async function playPrev(){
   if(live)return stopPrev()
   try{
    if(vAfter.currentTime>=pLen-.04)movePrev(0)
    live=true;playBtn.textContent='Dừng'
    await Promise.all([vBefore.play(),vAfter.play()])
    if(live&&!closed)stepPrev()
   }catch{if(!closed&&live)stopPrev()}
  }
  playBtn.onclick=playPrev
  seekEl.oninput=()=>{stopPrev();movePrev(seekEl.valueAsNumber)}
  modeBtn.onclick=()=>{showOrig=!showOrig;setSplit(splitPct)}
  splitBox.onpointerdown=e=>{
   if(e.button!==0)return
   showOrig=false;dragging=true;splitBox.setPointerCapture(e.pointerId)
   const r=splitBox.getBoundingClientRect();setSplit((e.clientX-r.left)/r.width*100)
  }
  splitBox.onpointermove=e=>{
   if(!dragging)return
   const r=splitBox.getBoundingClientRect();setSplit((e.clientX-r.left)/r.width*100)
  }
  splitBox.onlostpointercapture=()=>{dragging=false}
  function releasePrev(){
   if(modal.open&&vAfter.isConnected)return
   modal.removeEventListener('close',releasePrev)
   closed=true;stopPrev()
   for(const v of [vBefore,vAfter]){v.removeAttribute('src');v.load()}
  }
  modal.addEventListener('close',releasePrev)
  prevBtn.onclick=async()=>{
   prevBtn.disabled=true;stopPrev()
   hintEl.textContent='Đang đo rung và tạo bản xem 480p…'
   try{
    let j=await api('previewSteady',{id:clip.id,from:clip.start,to:clip.end,time:playheadSrc,level:levelEl.value,border:borderEl.value,ref:refValue()})
    while(j.state==='run'){
     if(closed)return
     hintEl.textContent=j.stage+' ('+j.progress+'%)'
     await new Promise(r=>setTimeout(r,180))
     j=await api('status',{job:j.id})
    }
    if(closed)return
    if(j.state==='error')throw Error(j.error)
    const r=j.result
    pStart=r.start;pLen=r.duration;seekEl.max=pLen
    const sk=r.shake
    hintEl.innerHTML='Độ rung '+sk.score+' · Gợi ý <b>'+levelNames[sk.suggested]+'</b>'+(sk.still?' (máy đứng yên: thử Giữ cố định)':'')+(sk.suggested!==levelEl.value?' <button class="flat" id="steadyUseRec">Chọn '+levelNames[sk.suggested]+'</button>':'')
    const recBtn=$('#steadyUseRec')
    if(recBtn)recBtn.onclick=()=>{levelEl.value=sk.suggested;syncRef()}
    prevBox.hidden=false;showOrig=false;setSplit(50)
    vBefore.muted=vAfter.muted=true
    vBefore.src=source(clip.id)+(f.proxy?'?proxy=1':'')
    vAfter.src=r.preview
    movePrev(0);playPrev()
   }catch(err){if(!closed)hintEl.textContent=err.message}
   finally{if(!closed&&prevBtn.isConnected)prevBtn.disabled=false}
  }
  $('#steadyStart').onclick=async e=>{
   e.currentTarget.disabled=true;stopPrev()
   try{
    const job=await api('steady',{id:clip.id,from:clip.start,to:clip.end,level:levelEl.value,border:borderEl.value,ref:refValue()})
    const result=await monitor(job)
    F[result.item.id]=result.item;showLibrary()
    if(P.clips[i]!==clip)return say('Bản chống rung đã có trong Tư liệu.')
    compare(clip,i,result.item)
   }catch(err){problem(err)}
  }
 }
 function compare(c,i,item){
  const f=F[c.id],len=Math.min(c.end-c.start,item.duration)
  popup('So sánh chống rung','<div class="steadyCompare">'+
   '<div><video id="steadyBefore" muted playsinline preload="auto"></video><b>Gốc</b></div>'+
   '<div><video id="steadyAfter" muted playsinline preload="auto"></video><b>Đã chống rung</b></div></div>'+
   '<div class="steadyPlayer"><button id="steadyToggle">Phát</button><input id="steadySeek" aria-label="Vị trí so sánh" type="range" step=".01" min="0" max="'+len+'" value="0"><output id="steadyClock"></output></div>'+
   '<p id="steadyNote">So sánh ở tốc độ gốc, trước khi áp dụng màu, zoom và hiệu ứng. Bản sao đã lưu trong thư mục xuất.</p>'+
   '<div class="tempoActions">'+btn('close','Giữ đoạn gốc','','flat')+'<span class="space"></span><button class="primary" id="useStable">Dùng bản chống rung</button></div>')
  modal.className='tempoDialog'
  const before=$('#steadyBefore'),after=$('#steadyAfter'),toggle=$('#steadyToggle'),bar=$('#steadySeek'),clock=$('#steadyClock')
  let req=0,live=false,closed=false
  const put=t=>{bar.value=t;bar.style.setProperty('--pct',100*t/len+'%');clock.textContent=stamp(t)+' / '+stamp(len)}
  function stop(){live=false;cancelAnimationFrame(req);before.pause();after.pause();toggle.textContent='Phát'}
  function move(t){before.currentTime=c.start+t;after.currentTime=t;put(t)}
  function step(){
   if(!live||closed)return
   const t=after.currentTime
   if(t>=len-.02||after.ended){stop();move(0);return}
   if(!before.seeking&&Math.abs(before.currentTime-c.start-t)>.08)before.currentTime=c.start+t
   put(t);req=requestAnimationFrame(step)
  }
  async function play(){
   if(live)return stop()
   try{
    if(after.currentTime>=len-.04)move(0)
    live=true;toggle.textContent='Dừng'
    await Promise.all([before.play(),after.play()])
    if(live&&!closed)step()
   }catch{
    if(!closed&&live){
     stop();$('#steadyNote').textContent='Trình duyệt chưa phát được cả hai bản. Bạn có thể giữ video gốc và xem bản mới trong Tư liệu.'
    }
   }
  }
  toggle.onclick=play
  bar.oninput=()=>{stop();move(bar.valueAsNumber)}
  // A queued close event from the progress view can arrive after this
  // dialog is shown. Only release the players when their own view closes.
  function release(){
   if(modal.open&&after.isConnected)return
   modal.removeEventListener('close',release)
   closed=true;stop()
   for(const v of [before,after]){v.removeAttribute('src');v.load()}
  }
  modal.addEventListener('close',release)
  $('#useStable').onclick=()=>{
   stop();modal.close()
   if(P.clips[i]!==c)return
   const u=limit(pos-at(i),0,duration(c))
   update(()=>{
    c.priorStable={id:c.id,start:c.start,end:c.end,priorCut:c.priorCut}
    delete c.priorCut
    Retime.shift(c,-c.start);c.id=item.id;c.start=0;c.end=len
    layer='video';selected=i;sub='image';pos=at(i)+Math.min(u,duration(c)-.001)
   })
   say('Đã dùng bản chống rung. Chọn Gỡ chống rung để trở về bản trước.')
  }
  before.muted=after.muted=true
  before.src=source(c.id)+(f.proxy?'?proxy=1':'');after.src=source(item.id)
  move(0);play()
 }
 function restore(){
  const c=video(),prior=c?.priorStable
  if(!prior||c.priorCut||!F[prior.id])return
  update(()=>{
   Retime.shift(c,prior.start);c.id=prior.id;c.start+=prior.start;c.end=Math.min(prior.end,c.end+prior.start)
   if(prior.priorCut)c.priorCut=prior.priorCut
   delete c.priorStable
   pos=at(selected)
  })
 }
 Object.assign(commands,{steady:open,restoreStable:restore})
 return {inspector}
})()
