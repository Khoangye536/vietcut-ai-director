'use strict'
// Whisper timeline transcription UI, subtitle editor table, and beat visualization/cutting.
const CapUI=(()=>{
 const beatCache=new Map()
 let showBeats=true

 function syncBeats(){
  if(!P)return
  if(!P.music){if(P.beats)delete P.beats;return}
  const id=P.music.id,dur=F[id]?.duration||0,len=total(),from=P.music.from||0
  if(P.beats&&P.beats.source===id&&P.beats.period>0){
   beatCache.set(id,{bpm:P.beats.bpm,period:P.beats.period,offset:P.beats.offset,downbeat:P.beats.downbeat||0,mood:P.beats.mood,moodLabel:P.beats.moodLabel,energy:P.beats.energy,bassRatio:P.beats.bassRatio,sections:P.beats.sections,sourceDrops:P.beats.sourceDrops})
   const projected=Beats.project({source:id,...beatCache.get(id)},dur,len,from)
   P.beats=projected
   return
  }
  if(beatCache.has(id)){
   P.beats=Beats.project({source:id,...beatCache.get(id)},dur,len,from)
  }else if(P.beats&&P.beats.source!==id){
   delete P.beats
  }
 }

 function beatMarks(){
  if(!showBeats||!P?.beats?.times?.length||P.beats.source!==P.music?.id)return ''
  const len=total()
  const strongSet=new Set(P.beats.strong||[])
  let html='<div class="beatGrid" aria-hidden="true">'
  for(const t of P.beats.times){
   if(t>len)break
   html+='<i class="beatTick'+(strongSet.has(t)?' strong':'')+'" style="left:'+(t*scale)+'px"></i>'
  }
  for(const t of P.beats.drops||[]){
   if(t>len)break
   html+='<i class="beatTick drop" title="Cao trào (Drop) · '+stamp(t)+'" style="left:'+(t*scale)+'px"></i>'
  }
  return html+'</div>'
 }

 async function detectBeats(silent=false){
  if(!P?.music)throw Error('Chọn nhạc nền trước khi dò nhịp.')
  if(P.music.stream&&typeof MusicLib!=='undefined')await MusicLib.ensureCached()
  const id=P.music.id,dur=F[id]?.duration
  if(!(dur>0))throw Error('Không đọc được thời lượng nhạc nền.')
  const res=await monitor(await api('analyze',{mode:'beats',id,from:0,to:dur}))
  beatCache.set(id,{bpm:res.bpm,period:res.period,offset:res.offset,downbeat:res.downbeat||0,mood:res.mood,moodLabel:res.moodLabel,energy:res.energy,bassRatio:res.bassRatio,sections:res.sections,sourceDrops:res.drops})
  const projected=Beats.project({source:id,...beatCache.get(id)},dur,total(),P.music.from||0)
  update(()=>{P.beats=projected})
  if(!silent)say('Đã phân tích: '+projected.bpm+' BPM'+(projected.moodLabel?' · '+projected.moodLabel:'')+(projected.drops?.length?' · '+projected.drops.length+' điểm Drop':'')+'.')
  return projected
 }

 function toggleBeats(on){
  showBeats=on!=null?!!on:!showBeats
  timeline()
  if(layer==='music')showInspector()
 }

 function musicInspector(m){
  const b=P.beats&&P.beats.source===m.id?P.beats:null
  const meta=b?(b.bpm+' BPM · '+b.times.length+' nhịp'+(b.moodLabel?' · '+b.moodLabel:'')+(Number.isFinite(b.energy)?' · Năng lượng '+b.energy+'%':'')):'Chưa phân tích nhịp & cảm xúc cho bài này.'
  const dropLine=b?.drops?.length?'<div class="beatDrops"><span>Cao trào (Drop):</span>'+b.drops.slice(0,5).map((t,i)=>'<button class="flat" data-jumpdrop="'+t+'">#'+(i+1)+' '+stamp(t,false)+'</button>').join('')+'</div>':''
  const licCard=typeof MusicLib!=='undefined'?MusicLib.licenseCard(m.id):''
  return '<div class="part"><h3>Music Intelligence · Nhịp &amp; Cao trào</h3><div class="beatMeta">'+esc(meta)+'</div>'+dropLine+
   '<label class="field">Hiện vạch nhịp &amp; Drop<input type="checkbox" id="toggleBeats" '+(showBeats?'checked':'')+'></label>'+
   '<div class="beatBar">'+btn('detectBeats',b?'Phân tích lại':'Phân tích nhịp & Drop','wave','tint')+btn('beats','Cắt V1 theo nhịp','split','')+'</div></div>'+
   '<div class="part"><h3>Xử lý âm thanh thông minh</h3>'+
   '<label class="field">Hạ nhạc khi nói (Ducking)<select id="musicDuck">'+opts([['off','Tắt'],['light','Nhẹ'],['medium','Vừa (Khuyên dùng)'],['strong','Mạnh']],m.duck||'off')+'</select></label>'+
   slider('Vào êm (Fade In)','fadeIn',m.fadeIn||0,0,5,.2,'s')+
   slider('Ra êm (Fade Out)','fadeOut',m.fadeOut||0,0,5,.2,'s')+
   '<label class="field">Chuẩn hóa âm lượng (-14 LUFS)<input type="checkbox" id="musicNorm" '+(m.norm?'checked':'')+'></label>'+
   '</div>'+licCard
 }

 function beatCutDialog(){
  if(!P?.clips?.length)return say('Thêm video vào V1 trước khi cắt theo nhịp.')
  if(!P.music)return say('Chọn nhạc nền trước khi cắt theo nhịp.')
  pause()
  const hasSel=layer==='video'&&!!video()
  const b=P.beats&&P.beats.source===P.music.id?P.beats:null
  popup('Cắt V1 theo nhịp',
   '<p>'+(b?'Đã có lưới nhịp '+b.bpm+' BPM ('+b.times.length+' nhịp).':'VietCut sẽ tự dò nhịp cả bài nhạc rồi tách V1 theo nhịp.')+' Có thể hoàn tác bằng Ctrl+Z.</p>'+
   '<label class="field">Tách mỗi<select id="beatStep"><option value="1">1 nhịp (nhanh)</option><option value="2">2 nhịp (vừa)</option><option value="4" selected>4 nhịp (1 ô nhịp)</option></select></label>'+
   '<label class="field">Phạm vi<select id="beatScope"><option value="all">Cả dòng thời gian ('+P.clips.length+' đoạn)</option>'+(hasSel?'<option value="selected">Chỉ đoạn đang chọn (#'+(selected+1)+')</option>':'')+'</select></label>'+
   '<div class="row" style="margin-top:14px"><span class="space"></span>'+btn('close','Hủy','','flat')+'<button id="runBeatCut" class="primary">'+I('split',15)+'Cắt theo nhịp</button></div>')
  $('#runBeatCut').onclick=async()=>{
   const step=+$('#beatStep').value||4,scope=$('#beatScope').value||'all'
   modal.close()
   try{
    let beats=P.beats&&P.beats.source===P.music.id?P.beats:null
    if(!beats)beats=await detectBeats(true)
    const targetClips=scope==='selected'?[selected]:P.clips.map((_,i)=>i)
    if(targetClips.some(i=>Tracks.span(i)||Tracks.span(i+1)))return say('Đoạn cần cắt đang có chuyển cảnh. Hãy bỏ chuyển cảnh trước khi cắt theo nhịp.')
    const {clips,cutCount}=Beats.splitClips(P.clips,beats.times,step,scope,selected,Retime,Cuts)
    if(!cutCount)return say('Không có điểm nhịp nào phù hợp để tách.')
    update(()=>{P.clips=clips;if(scope==='all'){pos=0;selected=0}})
    say('Khoảng '+beats.bpm+' BPM · Đã tách '+cutCount+' điểm theo mỗi '+step+' nhịp. Ctrl+Z để hoàn tác.')
   }catch(e){problem(e)}
  }
 }

 async function downloadModel(id){
  const r=await monitor(await api('model',{model:id}))
  info.model=r.model
  if(r.models)info.models=r.models
  showLibrary()
  say('Đã tải mô hình '+r.model+'.')
 }

 function whisperDialog(){
  if(!P?.clips?.length)return say('Thêm video trước khi tạo phụ đề.')
  pause()
  const models=info.models||[
   {id:'tiny',file:'ggml-tiny.bin',label:'Tiny (~78 MB)',installed:info.model==='ggml-tiny.bin'},
   {id:'base',file:'ggml-base.bin',label:'Base (~148 MB)',installed:info.model==='ggml-base.bin'},
   {id:'small',file:'ggml-small.bin',label:'Small (~488 MB)',installed:info.model==='ggml-small.bin'}
  ]
  const installed=models.filter(m=>m.installed)
  const defModel=installed.find(m=>m.file===info.model)?.id||installed[0]?.id||''
  const defChars=P.ratio==='9:16'?28:42
  const hasSel=layer==='video'&&!!video()
  const rows=models.map(m=>'<div class="modelRow"><input type="radio" name="wModel" value="'+m.id+'" '+(m.id===defModel?'checked':'')+' '+(m.installed?'':'disabled')+'><b>'+esc(m.label)+'</b><span class="space"></span><span class="badge '+(m.installed?'':'off')+'">'+(m.installed?'Đã tải':'Chưa tải')+'</span>'+(!m.installed?'<button data-dlmodel="'+m.id+'" class="tint" style="height:28px;font-size:12px">Tải</button>':'')+'</div>').join('')
  popup('Phụ đề tự động (Whisper)',
   '<p>Chạy cục bộ bằng CPU (FFmpeg whisper), tự khớp cắt, tốc độ và Speed Ramp. Mô hình chỉ tải một lần vào thư mục models có kiểm SHA-256.</p>'+
   '<div class="modelList">'+rows+'</div>'+
   '<label class="field">Phạm vi<select id="wScope"><option value="all">Cả dòng thời gian ('+P.clips.length+' đoạn)</option>'+(hasSel?'<option value="selected">Chỉ đoạn đang chọn (#'+(selected+1)+')</option>':'')+'</select></label>'+
   '<label class="field">Ngôn ngữ<select id="wLang"><option value="vi">Tiếng Việt</option><option value="auto">Tự nhận diện</option><option value="en">Tiếng Anh</option></select></label>'+
   '<label class="field">Ngắt dòng tối đa<select id="wChars"><option value="42" '+(defChars===42?'selected':'')+'>42 ký tự/dòng (khung ngang)</option><option value="28" '+(defChars===28?'selected':'')+'>28 ký tự/dòng (khung dọc 9:16)</option></select></label>'+
   '<label class="field">Kiểu chữ / Karaoke<select id="wStyle"><option value="">Mặc định (hộp đen)</option><option value="karaoke-gold">Karaoke vàng (tô từng từ)</option><option value="karaoke-mint">Karaoke xanh ngọc (tô từng từ)</option><option value="sub-white">Phụ đề trắng viền đen</option><option value="sub-yellow">Vàng nổi bật</option><option value="box-dark">Hộp đen trượt lên</option></select></label>'+
   '<label class="field">Gộp câu ngắn (&lt;0,7 s) &amp; tách câu dài (&gt;6 s)<input type="checkbox" id="wNorm" checked></label>'+
   (P.titles.length?'<label class="field">Thay thế phụ đề hiện có<input type="checkbox" id="wReplace" checked></label>':'')+
   '<div class="row" style="margin-top:14px">'+btn('subs','Nhập SRT / VTT','','flat')+'<span class="space"></span>'+btn('close','Hủy','','flat')+'<button id="runWhisper" class="primary" '+(installed.length?'':'disabled')+'>'+I('wave',15)+'Tạo phụ đề</button></div>')
  for(const b of $$('[data-dlmodel]'))b.onclick=async()=>{
   const id=b.dataset.dlmodel
   modal.close()
   try{await downloadModel(id);whisperDialog()}catch(e){problem(e)}
  }
  $('#runWhisper').onclick=async()=>{
   const chosen=$('input[name="wModel"]:checked')?.value||defModel
   const scope=$('#wScope').value,language=$('#wLang').value,maxChars=+$('#wChars').value||42
   const styleId=$('#wStyle')?.value||'',norm=$('#wNorm').checked,replace=!!$('#wReplace')?.checked
   modal.close()
   try{
    const res=await monitor(await api('transcribe',{
     clips:P.clips,onlyIndex:scope==='selected'?selected:-1,
     model:chosen,language,maxChars,mergeShort:norm,splitLong:norm
    }))
    if(!res.titles?.length)throw Error('Không nhận được câu thoại nào trong các đoạn đã chọn.')
    const stylePreset=styleId&&typeof TextFX!=='undefined'?TextFX.preset(styleId):null
    if(stylePreset){
     for(const item of res.titles){
      item.color=stylePreset.color
      item.box=!!stylePreset.fx.style.box
      item.fx=structuredClone(stylePreset.fx)
     }
    }
    const base=replace?[]:P.titles
    if(base.length+res.titles.length>400)throw Error('Vượt giới hạn 400 dòng chữ mỗi dự án.')
    update(()=>{
     P.titles=[...base,...res.titles].sort((a,b)=>a.start-b.start)
     layer='text';tab='text';selected=replace?0:base.length;pos=res.titles[0].start
    })
    say('Đã tạo '+res.titles.length+' câu phụ đề ('+res.model+(res.skipped?', bỏ qua '+res.skipped+' đoạn tắt tiếng':'')+').')
   }catch(e){problem(e)}
  }
 }

 function exportSRT(){
  if(!P?.titles?.length)return say('Chưa có phụ đề để xuất.')
  const srt=Captions.toSRT(P.titles)
  const blob=new Blob([srt],{type:'text/plain;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=(String(P.name||'VietCut').replace(/[<>:"/\\|?*]/g,'').trim()||'VietCut')+'.srt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1500)
  say('Đã xuất tệp SRT ('+P.titles.length+' câu).')
 }

 function subEditor(){
  pause()
  const maxChars=P.ratio==='9:16'?28:42
  function renderModal(){
   const rows=P.titles.map((t,i)=>
    '<div class="capRow" data-cap="'+i+'">'+
    '<button class="capJump flat" data-capact="jump" title="Nhảy tới '+stamp(t.start)+'">▶ '+(i+1)+'</button>'+
    '<input type="number" step="0.05" min="0" data-capfield="start" value="'+round(t.start)+'" aria-label="Bắt đầu câu '+(i+1)+'">'+
    '<input type="number" step="0.05" min="0" data-capfield="end" value="'+round(t.end)+'" aria-label="Kết thúc câu '+(i+1)+'">'+
    '<textarea rows="2" maxlength="320" data-capfield="text" aria-label="Nội dung câu '+(i+1)+'">'+esc(t.text)+'</textarea>'+
    '<div class="capOps"><button data-capact="split" title="Tách làm hai">Tách</button>'+
    '<button data-capact="merge" title="Gộp với câu dưới" '+(i>=P.titles.length-1?'disabled':'')+'>Gộp</button>'+
    '<button data-capact="del" title="Xóa câu">'+I('trash',13)+'</button></div></div>'
   ).join('')||'<p>Chưa có phụ đề nào. Bấm Tạo phụ đề tự động hoặc Thêm chữ.</p>'
   popup('Bảng sửa phụ đề ('+P.titles.length+' câu)',
    '<div class="capTools"><input id="capFind" placeholder="Tìm chữ…"><input id="capRep" placeholder="Thay bằng…"><button id="capReplaceAll" class="tint">Thay tất cả</button><button id="capWrap" class="sub" title="Tự ngắt tối đa 2 dòng ('+maxChars+' ký tự)">Ngắt dòng</button><button id="capExport" class="sub">Xuất SRT</button></div>'+
    '<div class="capList" id="capList">'+rows+'</div>')
   modal.className='capDialog'
   $('#capExport').onclick=exportSRT
   $('#capWrap').onclick=()=>{
    if(!P.titles.length)return
    update(()=>{P.titles.forEach(t=>{t.text=Captions.wrapLines(t.text,maxChars)})})
    renderModal();say('Đã tự ngắt dòng ('+maxChars+' ký tự/dòng).')
   }
   $('#capReplaceAll').onclick=()=>{
    const f=$('#capFind').value,r=$('#capRep').value
    if(!f)return say('Nhập chuỗi cần tìm.')
    const res=Captions.replaceAll(P.titles,f,r)
    if(!res.count)return say('Không tìm thấy “'+f+'”.')
    update(()=>{P.titles=res.titles})
    renderModal();say('Đã thay '+res.count+' vị trí.')
   }
   $('#capList').onclick=e=>{
    const b=e.target.closest('[data-capact]')
    if(!b)return
    const i=+b.closest('[data-cap]').dataset.cap,act=b.dataset.capact
    if(act==='jump'){
     layer='text';selected=i;seek(P.titles[i].start);timeline();showInspector()
    }else if(act==='del'){
     update(()=>{P.titles.splice(i,1)});renderModal()
    }else if(act==='split'){
     if(P.titles.length>=400)return say('Đã đạt tối đa 400 dòng chữ.')
     update(()=>{const [a,c]=Captions.splitTitle(P.titles[i]);P.titles.splice(i,1,a,c)});renderModal()
    }else if(act==='merge'&&i<P.titles.length-1){
     update(()=>{const m=Captions.mergeTitles(P.titles[i],P.titles[i+1],maxChars);P.titles.splice(i,2,m)});renderModal()
    }
   }
   $('#capList').onchange=e=>{
    const el=e.target,field=el.dataset.capfield
    if(!field)return
    const i=+el.closest('[data-cap]').dataset.cap,t=P.titles[i]
    if(!t)return
    update(()=>{
     if(field==='text'){
      t.text=el.value.slice(0,320)
      t.words=Captions.estimateWords(t.text,t.start,t.end)
     }else if(field==='start'){
      t.start=limit(+el.value,0,Math.max(0,t.end-.05))
      t.words=Captions.estimateWords(t.text,t.start,t.end)
     }else if(field==='end'){
      t.end=limit(+el.value,t.start+.05,total()||3600)
      t.words=Captions.estimateWords(t.text,t.start,t.end)
     }
    })
   }
  }
  renderModal()
 }

 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-jumpdrop]')
  if(!b)return
  const t=Number(b.dataset.jumpdrop)
  if(Number.isFinite(t)){pause();seek(t);timeline()}
 })

 return {syncBeats,beatMarks,detectBeats,toggleBeats,musicInspector,beatCutDialog,downloadModel,whisperDialog,subEditor,exportSRT}
})()
