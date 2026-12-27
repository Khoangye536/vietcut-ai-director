'use strict'
window.VietCutManager=(function(){
 const FX=window.VietCutFX,Plan=window.VietCutPlan,Cube=window.VietCutCube,AUD=window.VietCutAudio
 const pending=new Map()
 function loadCube(api,id){
  if(!id||Cube.cache.has(id))return Promise.resolve()
  if(!pending.has(id))pending.set(id,api('lutRead',{id}).then(({text})=>Cube.cache.set(id,Cube.parse(text))).finally(()=>pending.delete(id)))
  return pending.get(id)
 }
 function preload(api,p){
  return Promise.all([...new Set([...p.clips,...p.overlays].map(c=>c.lutId).filter(Boolean))].map(id=>loadCube(api,id)))
 }
 const fold=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('đ','d')
 const read=k=>{try{return JSON.parse(localStorage.getItem('vcfx.'+k))||[]}catch{return []}}
 const write=(k,v)=>{try{localStorage.setItem('vcfx.'+k,JSON.stringify(v))}catch{}}
 function open(o){
  const {root,api,base,target,esc,icon,info,source,thumb,files}=o
  let items=Plan.catalog(info.luts),favorites=new Set(read('favorites')),recent=read('recent')
  let kind=o.kind||'fx',choice,trial,options={},ready=false,valid=false,original=false,stopped=false
  let anim,t=0,time=0,last=0,playing=true,version=0,loaded=false,busy=false,stopSfx
  const media=new Map(),$=s=>root.querySelector(s)
  const start=FX.computeTimeline(base.clips),idx=target.layer==='video'?target.index:Math.max(0,start.items.findLastIndex(x=>x.start<=target.pos))
  const clip=target.layer==='overlay'?base.overlays[target.index]:base.clips[idx]
  const stack=clip?FX.normalizeFxStack(clip):[]
  const owner=clip?.id||'demo0',available=!!base.clips.length
  root.innerHTML=`
   <div class="fmHead"><strong>${icon('fx',21)} Kho hiệu ứng</strong><span class="fmSub">VietCut Studio</span><div class="space"></div>
   <button class="sub" id="fmImport">${icon('plus',15)} Nhập .cube</button><button class="tint" id="fmScan">Quét CapCut</button>
   <button class="flat" id="fmClose" aria-label="Đóng kho hiệu ứng">${icon('x',19)}</button><input type="file" id="fmFiles" accept=".cube" multiple hidden></div>
   <div class="fmBody"><div class="fmBrowser">
    <input id="fmSearch" type="search" aria-label="Tìm hiệu ứng" placeholder="Tìm hiệu ứng, Snow Drift, trái tim…" autocomplete="off">
    <div id="fmKinds"></div>
    <div class="fmShelf"><b id="fmCount"></b><button id="fmFav" class="flat">☆ Yêu thích</button><button id="fmRecent" class="flat">Gần đây</button></div>
    <div id="fmCards"></div></div>
   <div class="fmViewer">
    <div class="fmTop"><div><h2 id="fmName">Chọn hiệu ứng</h2><small id="fmTarget"></small></div>
    <div class="fmActions"><button id="fmRetry" hidden>Thử lại</button><button id="fmLight" aria-pressed="false" title="Dùng FFmpeg để xem khi trình duyệt không phát được clip">Xem nhẹ</button><button id="fmCompare" title="Bật hoặc tắt bản xem trước" aria-pressed="false">Xem bản gốc</button></div></div>
    <div class="fmScreen"><canvas id="fmCanvas"></canvas><b id="fmMode">XEM THỬ</b><span id="fmStatus" role="status"></span></div>
    <div class="fmControls"><button id="fmPlay" class="flat"></button><input id="fmScrub" aria-label="Tua đoạn xem thử" type="range" min="0" max="1000" value="0"><small id="fmTime"></small></div>
    <div id="fmOptions"></div><div class="fmFoot"><small id="fmDetail"></small><div class="space"></div><button id="fmCancel">Hủy</button><button id="fmApply" class="primary" disabled>Áp dụng</button></div>
   </div></div><div id="fmNote" role="status"></div>`
  const canvas=$('#fmCanvas'),note=s=>$('#fmNote').textContent=s,status=s=>{$('#fmStatus').textContent=s}
  const [w,h]=base.ratio.split(':').map(Number)
  canvas.width=Math.round(640*w/Math.max(w,h));canvas.height=Math.round(640*h/Math.max(w,h))
  const tabs=()=>{$('#fmKinds').innerHTML=Object.entries({...Plan.groups,season:'Lễ hội'}).map(([k,n])=>'<button data-kind="'+k+'" aria-pressed="'+(k===kind)+'">'+n+'</button>').join('')}
  function cards(reset=false){
   tabs()
   const q=fold($('#fmSearch').value.trim())
   const isPack=e=>e.cat==="season"||FX.special(e.id)
   let view=items.filter(e=>q?fold([e.name,e.capcut,Plan.groups[e.kind],e.id,e.source,e.cat==='season'?'butterbear new year lễ hội':FX.special(e.id)?'new year lễ hội':''].join(' ')).includes(q):kind==='season'?isPack(e):kind==='fav'?favorites.has(e.key):kind==='recent'?recent.includes(e.key):e.kind===kind)
   if(kind==='recent'&&!q)view.sort((a,b)=>recent.indexOf(a.key)-recent.indexOf(b.key))
   $('#fmFav').classList.toggle('tint',kind==='fav');$('#fmRecent').classList.toggle('tint',kind==='recent')
   $('#fmCount').textContent=view.length+' mục'
   $('#fmCards').innerHTML=view.map(e=>{
    const active=choice?.key===e.key,fav=favorites.has(e.key)
    const named=isPack(e)?esc(e.capcut):e.kind==='lut'&&e.size?e.size+'³ · '+esc(e.source):e.kind==='fx'&&stack.some(x=>x.id===e.id)?'Đang dùng':Plan.groups[e.kind]
    const swatch=e.kind==='look'?'filter:'+o.filter(e):o.styles[e.id]||''
    const symbol=e.kind==='mask'?({heart:'♥',circle:'●',star:'★',diamond:'◆',oval:'⬭'}[e.id]||''):e.kind==='style'||e.kind==='shape'?'Aa':e.kind==='sfx'||e.kind==='afx'?'♫':({heartPop:'♥',stringLights:'✦',snowFall:'❄',blizzard:'❄',flakes:'❄',festive:'✧',memory:'◷',postcard:'▣'}[e.id]||'')
    return '<div class="fmTile"><button data-entry="'+e.key+'" title="'+esc(e.name+(e.capcut?' · '+e.capcut:''))+'" aria-pressed="'+active+'"><div class="fmPic '+e.kind+'"><img alt="" loading="lazy" src="'+thumb(owner)+'" style="'+esc(swatch)+'">'+(e.kind==='trans'&&base.clips.length>1?'<img class="fmNext" alt="" loading="lazy" src="'+thumb(base.clips[Math.min(idx+1,base.clips.length-1)].id)+'">':'')+'<b>'+symbol+'</b></div><strong>'+esc(e.name)+'</strong><small>'+named+'</small></button><button class="fmStar" data-star="'+e.key+'" aria-pressed="'+fav+'" title="Yêu thích" aria-label="Yêu thích '+esc(e.name)+'">'+(fav?'★':'☆')+'</button></div>'
   }).join('')||'<p class="fmNone">'+(q?'Không có kết quả phù hợp.':kind==='fav'?'Bấm ☆ để lưu hiệu ứng yêu thích.':'Chưa có mục nào.')+'</p>'
   if(reset)$('#fmCards').scrollTop=0
   return view
  }
  let light=false
  const memo=new Map()
  const current=(key,v)=>!stopped&&media.get(key)===v
  function failure(key,v,message){
   if(!current(key,v))return
   v.fault=message
   if(!v.used)return
   valid=false;loaded=false;playing=false;playback()
   status(message);applyState();$('#fmRetry').hidden=false
  }
  function decoded(data){
   return new Promise((resolve,reject)=>{
    const img=new Image()
    img.onload=()=>resolve({...data,img})
    img.onerror=()=>reject(Error('Không giải mã được khung xem.'))
    img.src=data.jpeg
   })
  }
  function lightFrames(key,v,c){
   if(!current(key,v)||v.light||!trial)return
   if(key==='audio'||choice.kind==='afx')return failure(key,v,'Không phát được tiếng. Thử lại hoặc tạo bản xem 720p ở mục Đoạn.')
   const speed=c.speed||1
   const i=Number(key.slice(1)),grid=original?start:trial.layout
   const begin=key[0]==='o'?c.at:grid.items[i].start
   let shift=0
   if(original&&choice.kind==='trans'){
    const mid=g=>g.items[trial.idx+1].start+g.items[trial.idx].overlap/2
    shift=mid(start)-mid(trial.layout)
   }
   const from=Math.max(c.start,Math.min(c.end-.025,c.start+(trial.from+shift-begin)*speed))
   const span=Math.min(c.end-from,(trial.to-trial.from)*speed+.09)
   const request={id:c.id,from,span},cacheKey=JSON.stringify(request)
   v.light=true;v.onerror=null;v.pause();v.removeAttribute('src');v.load()
   if(v.used){loaded=false;status('Đang lấy khung hình từ máy…');applyState()}
   if(!memo.has(cacheKey)){
    if(memo.size>=6)memo.delete(memo.keys().next().value)
    memo.set(cacheKey,api('sheet',request).then(decoded).catch(err=>{memo.delete(cacheKey);throw err}))
   }
   memo.get(cacheKey).then(s=>{
    if(!current(key,v))return
    const frame=document.createElement('canvas')
    frame.width=s.w;frame.height=s.h;frame.videoWidth=s.w;frame.videoHeight=s.h
    v.light={frame,s,last:-1};dirty=true
    $('#fmLight').setAttribute('aria-pressed','true')
    note('Xem nhẹ · Khung hình thật từ FFmpeg, tối đa 12 hình/giây. Khi xuất vẫn dùng nguồn gốc.')
   }).catch(async err=>{
    if(!current(key,v))return
    let connected=false
    try{connected=(await fetch('/health',{cache:'no-store',signal:AbortSignal.timeout(2300)})).ok}catch{}
    if(!current(key,v))return
    const name=files[c.id]?.name||'tệp nguồn'
    const msg=connected?'Không lấy được hình từ '+name+'. '+err.message:'Mất kết nối máy chủ. Mở Mo-VietCut.cmd, giữ cửa sổ chạy rồi bấm Thử lại.'
    failure(key,v,msg)
   })
  }
  function mediaFor(key,c,local,hear=false){
   let v=media.get(key)
   if(!v){
    v=document.createElement('video');v.playsInline=true;v.preload='auto';v.muted=!hear
    media.set(key,v);v.used=true
    v.onerror=()=>{if(current(key,v)){v.broken=true;if(v.used)lightFrames(key,v,c)}}
    if(light&&key!=='audio'&&choice.kind!=='afx')lightFrames(key,v,c)
    else v.src=source(c.id)
   }
   v.used=true
   const aim=Math.max(0,Math.min(c.end-.001,c.start+local*(c.speed||1)))
   if(v.fault){failure(key,v,v.fault);return v}
   if(v.broken&&!v.light)lightFrames(key,v,c)
   if(v.light){
    if(!v.light.frame)return v
    const {frame,s}=v.light
    const ix=Math.min(s.n-1,Math.max(0,Math.floor((aim-s.from)*s.fps)))
    if(ix!==v.light.last){
     frame.getContext('2d').drawImage(s.img,(ix%s.columns)*s.w,Math.floor(ix/s.columns)*s.h,s.w,s.h,0,0,s.w,s.h)
     v.light.last=ix
    }
    return frame
   }
   v.playbackRate=c.speed||1
   if(v.readyState>=1&&!v.seeking&&Math.abs(v.currentTime-aim)>(playing?.095:.012))v.currentTime=aim
   if(hear){v.muted=false;AUD?.setMediaFx(v,c.afx,c.volume??1)}
   else v.muted=true
   if(playing&&v.paused&&v.readyState>=2&&!v.seeking)v.play().catch(()=>{})
   if(!playing&&!v.paused)v.pause()
   if(v.readyState<2||v.seeking){
    v.waitSince??=performance.now()
    if(performance.now()-v.waitSince>4000)lightFrames(key,v,c)
   }else v.waitSince=null
   return v
  }
  const applyState=()=>{$('#fmApply').disabled=!ready||!valid||!loaded||busy||original}
  function settle(){
   for(const v of media.values()){v.onerror=null;v.pause();v.removeAttribute('src');v.load()}
   media.clear()
   stopSfx?.();stopSfx=null
  }
  function audition(){
   stopSfx?.();stopSfx=null
   if(!trial||!playing)return
   if(choice.kind==='sfx'&&original)return
   const a=(original?base:trial.proj).audios[trial.pick]
   if(trial.dest==='audio'&&a&&FX.SFX_MAP[a.id])stopSfx=AUD?.previewSfx(a.id,a.afx,a.volume)
  }
  function playback(){
   $('#fmPlay').innerHTML=icon(playing?'pause':'play',18)
   $('#fmPlay').setAttribute('aria-label',playing?'Tạm dừng xem thử':'Phát xem thử')
  }
  function tick(now){
   if(stopped)return
   anim=requestAnimationFrame(tick)
   if(!trial||!ready||!valid||now-last<33)return
   last=now
   const {proj,layout,from,to,idx}=trial,p=original?base:proj
   if(playing&&loaded){
    t+=Math.min(.12,Math.max(0,(now-time)/1000))
    if(t>=to){t=from;audition()}
   }
   time=now
   let at=t
   if(original&&choice.kind==='trans'){
    const mid=tl=>tl.items[idx+1].start+tl.items[idx].overlap/2
    at=Math.max(0,Math.min(start.total-.001,t+mid(start)-mid(layout)))
   }
   const sc=o.sceneAt(at,p,original?start:layout)
   if(!sc)return
   for(const v of media.values())v.used=false
   const get=(i,c,l)=>mediaFor('v'+i,c,l,choice.kind==='afx'&&trial.dest==='video'&&i===trial.pick)
   const vidA=get(sc.idx,sc.clipA,sc.localA),vidB=sc.clipB?get(sc.idxB,sc.clipB,sc.localB):null
   const layers=[],lanes=FX.layerRows(p.overlays).lanes
   p.overlays.forEach((c,i)=>{
    const local=at-c.at,dur=(c.end-c.start)/(c.speed||1)
    if(local>=0&&local<dur)layers.push({clip:c,vid:mediaFor('o'+i,c,local,choice.kind==='afx'&&trial.dest==='overlay'&&i===trial.pick),local,dur,row:lanes[i]})
   })
   if(choice.kind==='afx'&&trial.dest==='audio'){
    const a=p.audios[trial.pick]
    if(!FX.SFX_MAP[a.id])mediaFor('audio',a,at-a.at,true)
   }
   let ok=true
   for(const v of media.values()){
    if(!v.used){if(!v.paused)v.pause()}
    else if(v.light?!v.light.frame:v.readyState<2||v.seeking)ok=false
   }
   if(!ok||!valid){loaded=false;applyState();return}
   if(!playing&&loaded&&!dirty)return
   dirty=false
   window.VietCutCanvas.renderFrame(canvas,{...sc,vidA,vidB,overlays:layers.sort((a,b)=>a.row-b.row),pos:at,titles:p.titles})
   if(!loaded){loaded=true;canvas.style.opacity='1';status('');applyState()}
   const f=(t-from)/(to-from),bar=$('#fmScrub')
   bar.value=1000*f;bar.style.setProperty('--pct',100*f+'%')
   $('#fmTime').textContent=(t-from).toFixed(1)+' / '+(to-from).toFixed(1)+' s'
  }
  let dirty=true
  function controls(){
   let html=''
   const inp=(key,title,min,max,step,val,unit)=>{
    const convert=unit==='%'?100:1
    options[key]=val
    const n=+(convert*val).toFixed(2)
    return '<label>'+title+'<input type="range" aria-label="'+title+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+n+'" data-param="'+key+'" data-by="'+convert+'" data-unit="'+unit+'" style="--pct:'+100*(n-min)/(max-min)+'%"><output>'+n+unit+'</output></label>'
   }
   const {kind:k,id}=choice,old=stack.find(x=>x.id===id)
   const box=(key,label)=>'<label class="fmCheck"><input type="checkbox" data-check="'+key+'" '+(options[key]?'checked':'')+'>'+label+'</label>'
   if(k==='fx'&&id!=='none'){
    if(!['mirror','split3'].includes(id))html+=inp('intensity','Cường độ',10,100,1,old?.intensity??choice.defIntensity,'%')
    if(choice.hasSpeed)html+=inp('speed','Tốc độ',.25,2.5,.05,old?.speed??1,'×')
    if(old)html+=box('remove','Gỡ hiệu ứng này khỏi đoạn')
   }
   if(k==='trans'){
    const c=base.clips[Math.min(idx,base.clips.length-2)]
    if(id!=='none')html+=inp('dur','Thời lượng',.15,1.5,.05,c?.trans===id?c.transDur??choice.defDur:choice.defDur,' s')
    html+=box('all','Áp dụng cho mọi điểm nối trên V1')
   }
   if(k==='anim'&&choice.hasDur)html+=inp('dur','Thời lượng',.2,2.5,.05,clip?.anim===id?clip.animDur:choice.defDur,' s')
   if(k==='mask'&&id!=='none')html+=inp('size','Kích thước',20,160,1,clip?.maskSize??.94,'%')
   if(k==='lut'&&id!=='none')html+=inp('mix','Cường độ LUT',0,100,1,clip?.lutId===id?clip.lutMix??1:1,'%')
   $('#fmOptions').innerHTML=html
  }
  async function rebuild(reset=false){
   const seq=++version
   ready=valid=false;dirty=true;trial=null;applyState()
   if(reset){$('#fmLight').setAttribute('aria-pressed',String(light));$('#fmRetry').hidden=true;loaded=false;playing=true;settle();canvas.style.opacity='0';playback();status('Đang tải bản xem…')}
   try{
    const next=Plan.plan(base,target,choice,options)
    if(choice.kind==='afx'&&next.dest!=='audio'&&!files[next.clip.id]?.audio)throw Error('Đoạn này không có tiếng gốc. Hãy chọn clip có âm thanh.')
    await preload(api,next.proj)
    if(stopped||seq!==version)return
    trial=next
    if(reset||t<trial.from||t>=trial.to)t=trial.from
    time=performance.now()
    $('#fmTarget').textContent=trial.label
    $('#fmDetail').textContent=trial.detail||'Chỉ lưu khi áp dụng'
    $('#fmApply').textContent=trial.action
    ready=valid=true
    if(reset)audition()
    else status('')
   }catch(err){if(seq===version){status(err.message);$('#fmTarget').textContent='';$('#fmDetail').textContent='Chưa áp dụng'}}
   applyState()
  }
  function compare(on){
   if(on!==original&&[...media.values()].some(v=>v.light)){settle();loaded=false}
   original=on;dirty=true
   $('#fmMode').textContent=on?'BẢN GỐC':'XEM THỬ'
   $('#fmCompare').textContent=on?'Xem hiệu ứng':'Xem bản gốc'
   $('#fmCompare').setAttribute('aria-pressed',on)
   applyState()
  }
  function select(e,defaults={}){
   if(!e)return
   $('#fmLight').hidden=e.kind==='afx';choice=e;options={...defaults};compare(false)
   $('#fmName').textContent=e.name
   $('#fmApply').disabled=true
   const msg=e.kind==='lut'?(e.id==='none'?'Nhập .cube 3D hoặc quét thư mục tài nguyên CapCut trên máy.':e.source+' · '+e.size+'³'+(/logc/i.test(e.name)?' · Dùng cho nguồn LogC. Giảm cường độ nếu màu quá gắt.':'')):
    FX.special(e.id)||e.cat==='season'?'Phiên bản VietCut · '+e.capcut:
    e.kind==='trans'?'Đang lặp đoạn trước và sau điểm nối. Hủy để giữ nguyên dự án.':
    e.kind==='mask'?'Mặt nạ ở giữa hình. Ngoài viền sẽ trong suốt trên lớp phụ và đen trên V1.':''
   note(msg)
   for(const el of root.querySelectorAll('[data-entry]'))el.setAttribute('aria-pressed',el.dataset.entry===e.key)
   controls();rebuild(true)
  }
  function browse(k,selectFirst=true){
   kind=k;$('#fmSearch').value=''
   const list=cards(true)
   if(selectFirst&&list.length&&!list.includes(choice))select(list.find(x=>x.id!=='none')||list[0])
  }
  function close(){
   stopped=true;version++;cancelAnimationFrame(anim);settle()
   root.onclick=root.oninput=root.onchange=root.oncancel=root.onkeydown=null
   root.ondrop=root.ondragover=null
   root.close();root.replaceChildren()
  }
  async function importLuts(entries){
   if(busy)return
   busy=true;applyState();$('#fmScan').disabled=$('#fmImport').disabled=true
   note(entries?'Đang nhập LUT…':'Đang tìm LUT trong Apps, Resources và Cache\\effect…')
   let msg='',first
   try{
    if(!entries){
     const r=await api('lutScan')
     info.luts=r.luts;first=r.ids[0]
     msg=r.files?'Quét được '+r.files+' tệp · '+r.ids.length+' LUT khác nhau · Thêm '+r.added+' · Lỗi '+r.skipped+(r.limited?' · Đã chạm giới hạn quét.':''):'Không tìm thấy LUT .cube trong các thư mục CapCut.'
    }else{
     let added=0,old=0,errors=[]
     for(const file of entries){
      try{
       if(!/\.cube$/i.test(file.name)||!file.size||file.size>Cube.maxBytes)throw Error('Cần tệp .cube 3D tối đa 12 MB.')
       const r=await api('lutImport?name='+encodeURIComponent(file.name),{},file)
       if(!info.luts.some(x=>x.id===r.item.id))info.luts.unshift(r.item)
       if(!first)first=r.item.id
       if(r.duplicate)old++;else added++
      }catch(e){errors.push(file.name+' · '+e.message)}
     }
     msg='Thêm '+added+' LUT · Đã có '+old+(errors.length?' · Lỗi '+errors.length+' · '+errors[0]:'')
    }
    if(stopped)return
    items=Plan.catalog(info.luts);browse('lut',false)
    if(first)select(items.find(e=>e.key==='lut/'+first))
   }catch(e){msg=e.message}
   finally{
    if(!stopped){note(msg);busy=false;$('#fmScan').disabled=$('#fmImport').disabled=false;applyState()}
   }
  }
  root.onclick=e=>{
   e.stopPropagation()
   const b=e.target.closest('button')
   if(!b)return
   const d=b.dataset
   if(d.kind)browse(d.kind)
   else if(d.entry)select(items.find(x=>x.key===d.entry))
   else if(d.star){
    if(favorites.has(d.star))favorites.delete(d.star);else favorites.add(d.star)
    write('favorites',[...favorites]);cards()
   }else switch(b.id){
    case 'fmClose':case 'fmCancel':close();break
    case 'fmRecent':browse('recent');break
    case 'fmFav':browse('fav');break
    case 'fmRetry':memo.clear();rebuild(true);break
    case 'fmLight':light=!(light||[...media.values()].some(v=>v.light));$('#fmLight').setAttribute('aria-pressed',String(light));rebuild(true);break
    case 'fmCompare':compare(!original);audition();break
    case 'fmPlay':if(!valid&&!$('#fmRetry').hidden){rebuild(true);break}playing=!playing;time=performance.now();playback();audition();break
    case 'fmApply':
     if(valid&&loaded&&ready&&trial&&!busy&&!original){
      write('recent',[choice.key,...recent.filter(id=>id!==choice.key)].slice(0,20))
      close();o.commit(trial,choice)
     }
     break
    case 'fmScan':importLuts();break
    case 'fmImport':$('#fmFiles').click();break
   }
  }
  root.oninput=e=>{
   const v=e.target,d=v.dataset
   if(v.id==='fmSearch')cards(true)
   else if(v.id==='fmScrub'&&trial){
    t=trial.from+(trial.to-trial.from)*Math.min(.999,+v.value/1000)
    playing=false;dirty=true;playback();audition()
   }else if(d.param){
    options[d.param]=+v.value/+d.by
    v.style.setProperty('--pct',100*(v.value-v.min)/(v.max-v.min)+'%')
    v.nextElementSibling.textContent=v.value+d.unit
    compare(false);rebuild([...media.values()].some(v=>v.light))
   }else if(d.check){options[d.check]=v.checked;compare(false);rebuild([...media.values()].some(v=>v.light))}
  }
  root.onchange=e=>{if(e.target.id==='fmFiles'){const files=[...e.target.files];e.target.value='';if(files.length)importLuts(files)}}
  root.onkeydown=e=>{
   e.stopPropagation()
   if(e.code==='Space'&&!e.target.matches('input,button,select')){e.preventDefault();$('#fmPlay').click()}
  }
  root.oncancel=e=>{e.preventDefault();close()}
  root.ondragover=e=>{e.stopPropagation();e.preventDefault()}
  root.ondrop=e=>{e.stopPropagation();e.preventDefault();if(e.dataTransfer.files.length)importLuts([...e.dataTransfer.files])}
  cards()
  root.showModal()
  const first=items.find(x=>x.kind===kind&&x.id===o.id)||items.find(x=>x.kind===kind&&x.id!=='none')||items.find(x=>x.kind===kind)
  select(first,o.defaults)
  if(!available)note('Bạn có thể chuẩn bị LUT trước. Thêm clip vào V1 để xem thử và áp dụng.')
  playback();anim=requestAnimationFrame(tick)
 }
 return {open,preload}
})()
