'use strict'
// VietCut Music Studio: Streaming + Smart Cache (project-pinned LRU), Creative Commons providers
// (Openverse, Archive.org, Jamendo API v3, Freesound API v2, GitHub JSON), YouTube Connect
// (Data API v3 + official IFrame Player), AI Recommendation, License Manager & Memory.
const MusicLib=(()=>{
 const CATS=[
  ['vietnam','Việt Nam'],['cinematic','Điện ảnh'],['chill','Chill / Lofi'],
  ['upbeat','Sôi động'],['piano','Piano'],['acoustic','Acoustic'],['electronic','EDM']
 ]
 const YT_CHIPS=[['Cinematic Music','Điện ảnh'],['Gaming Music','Gaming'],['Lofi Chill','Chill'],['Nhạc nền Việt Nam','Việt Nam']]
 let mode='local',category='vietnam',query='',commercial=false
 let loading=false,tracks=[],note='',hasCustom=false,loadedKey='',playingId=''
 let state={providers:[],config:{cacheLimitMB:300},meta:{},memory:{favorites:[],ytFavorites:[],preferredMood:''},storage:{files:0,mb:0,pinned:0,limitMB:300}},stateLoaded=false
 let recPrompt='',recResult=null,recLoading=false
 let ytQuery='',ytType='video',ytLoading=false,ytItems=[],ytNote='',ytNeedsKey=false,ytActive=null
 const previewAudio=new Audio()
 previewAudio.onended=()=>{playingId='';if(tab==='music')showLibrary()}
 previewAudio.onerror=()=>{if(playingId){playingId='';say('Trình duyệt không phát thử được định dạng bài này, vẫn có thể bấm Lưu cache.');if(tab==='music')showLibrary()}}

 async function syncState(force=false){
  if(stateLoaded&&!force)return
  try{state=await api('musicState');stateLoaded=true;if(tab==='music')showLibrary();if(layer==='music')showInspector()}catch{}
 }
 function stopPreview(){
  if(playingId){previewAudio.pause();previewAudio.removeAttribute('src');playingId=''}
 }
 function togglePreview(id){
  if(playingId===id){stopPreview();if(tab==='music')showLibrary();return}
  pause()
  playingId=id
  previewAudio.src='/coach/music-preview/'+encodeURIComponent(id)
  previewAudio.play().catch(()=>{})
  if(tab==='music')showLibrary()
 }
 async function load(force=false){
  const key=category+'|'+query.trim()+'|'+commercial
  if(!force&&loadedKey===key&&tracks.length)return
  loading=true;note='';if(tab==='music')showLibrary()
  try{
   const res=await api('musicSearch',{category,q:query.trim(),commercial})
   tracks=res.tracks||[];note=res.note||'';hasCustom=!!res.hasCustom;loadedKey=key
  }catch(e){tracks=[];note=e.message}
  finally{loading=false;if(tab==='music')showLibrary()}
 }
 // Streaming-first: attach track directly to timeline with zero disk write until beat analysis or MP4 export.
 function useStream(id){
  const t=tracks.find(x=>x.id===id)
  if(!t)return useTrack(id)
  stopPreview()
  const key='stream:'+t.id
  F[key]={id:key,name:t.title+' ('+t.license+')',duration:t.duration||180,audio:true,video:false,stream:true,streamId:t.id}
  update(()=>{
   P.music={id:key,stream:true,streamId:t.id,name:F[key].name,duration:F[key].duration,license:t.license,artist:t.artist,source:t.source,volume:.4}
   layer='music'
  })
  say('Đang phát trực tuyến trên dòng thời gian: '+t.title+'. Sẽ tự tải vào Smart Cache khi Phân tích nhịp hoặc Xuất MP4.')
 }
 // Materialize active streaming music into Smart Cache (called automatically before beat analysis / export).
 async function ensureCached(){
  if(!P?.music?.stream||!P.music.streamId)return P?.music?.id||null
  const prev=P.music
  const {item,meta,memory,storage}=await monitor(await api('musicImport',{id:prev.streamId}))
  if(!item)throw Error('Không tải được nhạc trực tuyến vào Smart Cache.')
  F[item.id]=item
  if(meta)state.meta[item.id]=meta
  if(memory)state.memory=memory
  if(storage)state.storage=storage
  const upgraded={...prev,id:item.id,stream:false}
  delete upgraded.streamId;delete upgraded.name;delete upgraded.duration;delete upgraded.license;delete upgraded.artist;delete upgraded.source
  P.music=upgraded
  if(P.beats&&P.beats.source===prev.id)P.beats.source=item.id
  timeline();if(layer==='music')showInspector();save()
  return item.id
 }
 async function useTrack(id){
  stopPreview()
  try{
   const {item,meta,memory,storage}=await monitor(await api('musicImport',{id}))
   if(!item)throw Error('Không nhập được bài nhạc.')
   F[item.id]=item
   if(meta)state.meta[item.id]=meta
   if(memory)state.memory=memory
   if(storage)state.storage=storage
   update(()=>{P.music={id:item.id,volume:.4};layer='music'})
   say('Đã lưu vào Smart Cache và chèn nhạc: '+item.name+'.')
  }catch(e){if(e.message!=='Đã hủy tải nhạc.')problem(e);else say('Đã hủy tải nhạc.')}
 }
 async function pruneNow(){
  try{
   const res=await api('musicPrune',{force:true})
   if(res.storage)state.storage=res.storage
   say(res.removed?'Đã dọn '+res.removed+' tệp cache không dùng (giải phóng '+res.freedMB+' MB). Các bài trong dự án đã lưu vẫn được giữ.':'Không có tệp cache thừa nào để dọn (đang ghim '+res.pinnedCount+' bài trong dự án).')
   if(tab==='music')showLibrary()
  }catch(e){problem(e)}
 }
 async function runRecommend(){
  recLoading=true;if(tab==='music')showLibrary()
  try{recResult=await api('musicRecommend',{project:P,prompt:recPrompt})}
  catch(e){problem(e)}
  finally{recLoading=false;if(tab==='music')showLibrary()}
 }
 async function runYoutube(customQ){
  if(customQ!=null)ytQuery=customQ
  ytLoading=true;ytNote='';if(tab==='music')showLibrary()
  try{
   const res=await api('youtubeSearch',{q:ytQuery.trim(),type:ytType})
   ytItems=res.items||[];ytNeedsKey=!!res.needsKey;ytNote=res.note||''
   if(res.direct&&ytItems[0])ytActive=ytItems[0]
  }catch(e){ytItems=[];ytNote=e.message}
  finally{ytLoading=false;if(tab==='music')showLibrary()}
 }
 async function toggleFav(id){
  try{const {memory}=await api('musicMemory',{op:'fav',id});state.memory=memory;if(tab==='music')showLibrary()}
  catch(e){problem(e)}
 }
 async function toggleYtFav(item){
  try{const {memory}=await api('musicMemory',{op:'ytfav',item});state.memory=memory;if(tab==='music')showLibrary()}
  catch(e){problem(e)}
 }
 async function clearMem(){
  try{const {memory}=await api('musicMemory',{op:'clear'});state.memory=memory;recResult=null;say('Đã xóa bộ nhớ sở thích âm nhạc.');if(tab==='music')showLibrary()}
  catch(e){problem(e)}
 }
 function copyCredits(id){
  const m=state.meta?.[id]
  if(!m?.credits)return say('Bài nhạc này chưa có thông tin ghi công tự động.')
  navigator.clipboard?.writeText(m.credits).then(()=>say('Đã sao chép nội dung ghi công tác giả.')).catch(()=>popup('Nội dung ghi công','<textarea rows="4" style="width:100%">'+esc(m.credits)+'</textarea>'))
 }
 function configDialog(){
  pause()
  const cfg=state.config||{}
  popup('Cài đặt nguồn nhạc & Smart Cache',
   '<p>Các khóa API được lưu cục bộ trên máy tại <code>data/music-config.json</code> (tùy chọn, không bắt buộc). Chưa cần khóa vẫn dùng được Openverse, Archive.org và dán link YouTube trực tiếp.</p>'+
   '<label class="field">Giới hạn Smart Cache (MB)<input id="cfgLimit" type="number" min="50" max="2000" step="50" value="'+(cfg.cacheLimitMB||300)+'"></label>'+
   '<label class="field">YouTube Data API v3 Key '+(cfg.hasYoutubeKey?'<small style="color:var(--mint)">(đã lưu)</small>':'')+'<input id="cfgYt" type="password" placeholder="Để trống nếu giữ nguyên hoặc nhập khóa mới"></label>'+
   '<label class="field">Jamendo Client ID '+(cfg.hasJamendoKey?'<small style="color:var(--mint)">(đã lưu)</small>':'')+'<input id="cfgJam" type="password" placeholder="Client ID miễn phí từ devportal.jamendo.com"></label>'+
   '<label class="field">Freesound API Key '+(cfg.hasFreesoundKey?'<small style="color:var(--mint)">(đã lưu)</small>':'')+'<input id="cfgFs" type="password" placeholder="API Key miễn phí từ freesound.org"></label>'+
   '<div class="row" style="margin-top:14px"><span class="space"></span>'+btn('close','Hủy','','flat')+'<button id="cfgSave" class="primary">Lưu cài đặt</button></div>')
  $('#cfgSave').onclick=async()=>{
   const patch={cacheLimitMB:+$('#cfgLimit').value||300}
   if($('#cfgYt').value.trim())patch.youtubeApiKey=$('#cfgYt').value.trim()
   if($('#cfgJam').value.trim())patch.jamendoClientId=$('#cfgJam').value.trim()
   if($('#cfgFs').value.trim())patch.freesoundApiKey=$('#cfgFs').value.trim()
   modal.close()
   try{
    const res=await api('musicConfig',patch)
    state.config=res.config;state.providers=res.providers;loadedKey=''
    say('Đã lưu cài đặt nguồn nhạc & Smart Cache ('+res.config.cacheLimitMB+' MB).')
    if(tab==='music')showLibrary()
   }catch(e){problem(e)}
  }
 }
 function importJsonDialog(){
  pause()
  popup('Nhập kho nhạc JSON (GitHub)',
   '<p>Dán liên kết HTTPS tới tệp JSON công khai (ví dụ từ <code>raw.githubusercontent.com</code> hoặc Gist) chứa danh sách nhạc nền sạch dạng <code>[{"title","artist","url","license","category"}]</code>.</p>'+
   '<label class="field">Liên kết JSON<input id="mlJsonUrl" type="url" placeholder="https://raw.githubusercontent.com/.../music.json"></label>'+
   '<p>Danh sách sẽ lưu cục bộ tại <code>data/music-catalog.json</code> và gộp vào Kho nhạc.</p>'+
   '<div class="row" style="margin-top:12px"><span class="space"></span>'+btn('close','Hủy','','flat')+'<button id="mlJsonGo" class="primary">Tải kho JSON</button></div>')
  $('#mlJsonGo').onclick=async()=>{
   const url=$('#mlJsonUrl').value.trim()
   if(!url)return say('Hãy nhập liên kết HTTPS tới tệp JSON.')
   modal.close()
   try{
    const res=await api('musicCatalog',{url})
    hasCustom=true;category='custom';mode='online';loadedKey=''
    say('Đã nhập '+res.count+' bài vào kho JSON riêng.')
    await load(true)
   }catch(e){problem(e)}
  }
 }
 const fmtDur=s=>s>0?Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'--:--'

 function licenseCard(mediaId){
  if(!stateLoaded)syncState()
  if(P?.music?.stream&&P.music.id===mediaId){
   return '<div class="mlLicCard"><b>Streaming + Smart Cache</b> <span class="mlLic cc0">'+esc(P.music.license||'CC')+'</span>'+
    '<div>'+esc(P.music.name||'Nhạc trực tuyến')+' · '+esc(P.music.artist||'')+' ('+esc(P.music.source||'')+')</div>'+
    '<div class="mlNote" style="margin:4px 0">Đang phát trực tuyến (chưa tốn ổ đĩa). VietCut sẽ tự lưu tạm vào Smart Cache khi Phân tích nhịp hoặc Xuất MP4.</div>'+
    '<button type="button" class="tint" data-mlcachecur="1">↓ Lưu ngay vào Smart Cache</button></div>'
  }
  const m=state.meta?.[mediaId]
  if(!m){
   return '<div class="mlLicCard"><b>Bản quyền &amp; Ghi công</b><div>Tệp cá nhân / chưa xác định giấy phép tự động. Hãy chắc chắn bạn có quyền sử dụng trước khi xuất bản.</div></div>'
  }
  const badgeCls=m.license==='CC0'||m.license==='PD'?' cc0':m.commercialAllowed===false?' nc':''
  return '<div class="mlLicCard"><b>Bản quyền &amp; Ghi công</b> <span class="mlLic'+badgeCls+'">'+esc(m.license)+'</span>'+
   '<div>'+esc(m.title)+' · '+esc(m.artist)+' ('+esc(m.source)+')</div>'+
   '<div class="warn">'+esc(m.warning)+'</div>'+
   (m.credits?'<button type="button" class="sub" data-mlcredit="'+esc(mediaId)+'">📋 Sao chép ghi công tác giả</button>':'')+'</div>'
 }

 function cacheBarHtml(){
  const st=state.storage||{files:0,mb:0,pinned:0,limitMB:300}
  return '<div class="mlCacheBar"><span>Smart Cache: <b>'+st.mb+'</b> / '+st.limitMB+' MB ('+st.files+' tệp · '+st.pinned+' ghim)</span><button class="flat" data-mlprune="1" title="Xóa tệp nhạc tạm không còn dùng trong dự án nào">Dọn</button></div>'
 }

 function enhanceLocalHtml(){
  const favs=new Set(state.memory?.favorites||[])
  const favItems=Object.values(F).filter(f=>f?.audio&&!f.stream&&favs.has(f.id))
  const favBlock=favItems.length?'<div class="libraryHead">Yêu thích ★</div>'+favItems.map(f=>'<div class="mlFavRow"><button data-song="'+f.id+'" class="song">'+I('music',14)+'<span class="filename">'+esc(f.name)+'</span><small>'+stamp(f.duration,false)+'</small></button><button class="mlFavBtn" data-mlfav="'+f.id+'" aria-pressed="true" title="Bỏ yêu thích">★</button></div>').join(''):''
  const allAudio=Object.values(F).filter(f=>f?.audio&&!f.stream)
  const list=allAudio.length?'<div class="libraryHead">Âm thanh trên máy &amp; Cache ('+allAudio.length+')</div>'+allAudio.map(f=>{
   const isFav=favs.has(f.id),lic=state.meta?.[f.id]?.license
   return '<div class="mlFavRow"><button data-song="'+f.id+'" class="song">'+I('music',14)+'<span class="filename">'+esc(f.name)+(lic?' ['+esc(lic)+']':'')+'</span><small>'+stamp(f.duration,false)+'</small></button><button class="mlFavBtn" data-mlfav="'+f.id+'" aria-pressed="'+isFav+'" title="'+(isFav?'Bỏ yêu thích':'Yêu thích')+'">'+(isFav?'★':'☆')+'</button></div>'
  }).join(''):''
  return btn('pick','Nhập tệp nhạc từ máy','plus','tint block')+
   '<p class="mlNote">Chọn bài để chèn làm nhạc nền, hoặc kéo thả bài từ tab <b>Kho nhạc</b> thẳng xuống dòng Âm thanh.</p>'+
   favBlock+list+cacheBarHtml()
 }

 function renderYoutubeTab(){
  const ytFavs=state.memory?.ytFavorites||[]
  const favSet=new Set(ytFavs.map(x=>x.kind+':'+x.id))
  const chips='<div class="mlCats">'+YT_CHIPS.map(([q,lbl])=>'<button data-ytchip="'+esc(q)+'">'+lbl+'</button>').join('')+'</div>'
  const typeRow='<div class="ytTypeRow"><button data-yttype="video" aria-pressed="'+(ytType==='video')+'">Video nhạc</button><button data-yttype="playlist" aria-pressed="'+(ytType==='playlist')+'">Playlist</button></div>'
  const search='<div class="mlSearch"><input id="ytInput" value="'+esc(ytQuery)+'" placeholder="Tìm nhạc hoặc dán link YouTube…"><button data-ytgo="1" class="tint">'+(ytLoading?'…':'Tìm')+'</button></div>'
  const playerHtml=ytActive?'<div class="ytFrameWrap"><iframe src="'+esc(ytActive.embedUrl)+'" title="'+esc(ytActive.title)+'" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div><div class="row" style="margin-bottom:8px;font-size:11.5px"><span class="filename" style="flex:1">'+esc(ytActive.title)+'</span><a href="'+esc(ytActive.watchUrl)+'" target="_blank" rel="noopener noreferrer" style="color:var(--mint)">Mở YouTube ↗</a></div>':''
  const banner='<div class="ytBanner"><b>Trình phát YouTube chính thức:</b> dùng để tìm kiếm, nghe thử và lưu danh sách tham khảo. Theo điều khoản YouTube, không tách MP3 trực tiếp; hãy mở <b>YouTube Audio Library</b> để tải nhạc hợp lệ hoặc chọn tab <b>Kho nhạc</b> để ghép ngay vào MP4.</div>'
  const listHtml=ytItems.length?'<div class="mlList">'+ytItems.map((it,idx)=>{
   const fav=favSet.has(it.kind+':'+it.id)
   return '<div class="ytCard">'+(it.thumb?'<img src="'+esc(it.thumb)+'" alt="">':'')+
    '<div class="mlInfo" data-ytplay="'+idx+'"><div class="mlTitle" title="'+esc(it.title)+'">'+esc(it.title)+'</div><div class="mlSub">'+esc(it.channel)+' · '+(it.kind==='playlist'?'Playlist':'Video')+'</div></div>'+
    '<button class="mlFavBtn" data-ytfav="'+idx+'" aria-pressed="'+fav+'" title="Lưu tham khảo">'+(fav?'★':'☆')+'</button></div>'
  }).join('')+'</div>':(ytNote?'<p class="mlNote">'+esc(ytNote)+'</p>':'')
  const favHtml=ytFavs.length?'<div class="libraryHead">YouTube đã lưu ('+ytFavs.length+')</div><div class="mlList">'+ytFavs.map((it,idx)=>'<div class="ytCard"><div class="mlInfo" data-ytplayfav="'+idx+'"><div class="mlTitle">'+esc(it.title)+'</div><div class="mlSub">'+esc(it.channel)+'</div></div><button class="mlFavBtn" data-ytunfav="'+idx+'" aria-pressed="true" title="Bỏ lưu">★</button></div>').join('')+'</div>':''
  const actions='<div class="row" style="margin-top:8px;gap:6px"><a class="sub" href="https://www.youtube.com/audiolibrary" target="_blank" rel="noopener noreferrer" style="flex:1;height:30px;display:inline-flex;align-items:center;justify-content:center;border-radius:7px;text-decoration:none;font-size:11.5px;background:#262b38;color:#e5ebf8">Audio Library ↗</a><button class="sub" data-mlcfg="1" style="height:30px;font-size:11.5px">⚙ Khóa API</button></div>'
  return head('YouTube Connect')+banner+typeRow+search+chips+playerHtml+listHtml+favHtml+actions
 }

 function renderStudioTab(){
  const mem=state.memory||{}
  const recHtml=recResult?
   '<div class="mlRecResult"><div><b>Đề xuất: '+esc(recResult.targetMoodLabel)+'</b> · '+recResult.targetBpm[0]+'–'+recResult.targetBpm[1]+' BPM</div>'+
   '<div>'+esc(recResult.reason)+'</div>'+
   '<div class="row" style="margin-top:6px;gap:6px"><button class="tint" data-mljumpcat="'+esc(recResult.suggestedCategory)+'" style="height:26px;font-size:11.5px">Tìm nhạc '+esc(recResult.targetMoodLabel)+'</button></div></div>':''
  const provHtml=(state.providers||[]).map(p=>{
   const action=p.id==='youtube'?'<button data-mlmode="youtube">Mở tab</button>':p.kind==='api-key'?'<button data-mlcfg="1">'+(p.ready?'Đã kết nối':'Nhập Key')+'</button>':p.url?'<a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer">Mở ↗</a>':p.id==='custom_json'?'<button data-mljson="1">JSON</button>':p.ready?'<span class="mlLic cc0">Sẵn sàng</span>':'<span class="mlLic">Bản 1.1</span>'
   return '<div class="mlProvRow"><div style="min-width:0;flex:1"><b>'+esc(p.name)+'</b><div class="mlSub" style="white-space:normal">'+esc(p.note)+'</div></div>'+action+'</div>'
  }).join('')
  const memInfo=mem.preferredMood?'Thể loại hay dùng: <b>'+esc(mem.preferredMood)+'</b> · '+(mem.favorites?.length||0)+' bài yêu thích':'Chưa ghi nhận sở thích (bấm ★ hoặc chọn nhạc để học dần).'
  return '<div class="mlBox"><h4>AI Gợi ý nhạc theo video</h4>'+
   '<div class="mlSearch"><input id="mlRecInput" value="'+esc(recPrompt)+'" placeholder="VD: gaming cuốn, du lịch Việt Nam, vlog nhẹ…"><button data-mlrec="1" class="tint">'+(recLoading?'…':'Gợi ý')+'</button></div>'+
   '<div class="mlNote">Để trống để tự đọc nhịp cắt và giọng nói trên dòng thời gian hiện tại.</div>'+recHtml+'</div>'+
   '<div class="mlBox"><h4>Nguồn âm nhạc <button class="flat" data-mlcfg="1" style="height:24px;font-size:11px;padding:0 7px">⚙ Cài đặt</button></h4>'+provHtml+
   '<div class="row" style="margin-top:8px">'+btn('pick','Nhập MP3 vừa tải từ YouTube / Pixabay','plus','tint block')+'</div></div>'+
   '<div class="mlBox"><h4>Bộ nhớ sở thích &amp; Smart Cache</h4><div class="mlNote">'+memInfo+'</div>'+
   cacheBarHtml()+
   '<button class="flat" data-mlclearmem="1" style="height:26px;font-size:11.5px;margin-top:6px">Xóa lịch sử sở thích</button></div>'
 }

 function renderPanel(localHtml){
  if(!stateLoaded)syncState()
  const tabs='<div class="mlTabs"><button data-mlmode="local" aria-pressed="'+(mode==='local')+'">Trên máy</button><button data-mlmode="online" aria-pressed="'+(mode==='online')+'">Kho nhạc</button><button data-mlmode="youtube" aria-pressed="'+(mode==='youtube')+'">YouTube</button><button data-mlmode="studio" aria-pressed="'+(mode==='studio')+'">Gợi ý</button></div>'
  if(mode==='local')return head('Music Studio')+tabs+enhanceLocalHtml(localHtml)
  if(mode==='youtube')return tabs+renderYoutubeTab()
  if(mode==='studio')return head('Music Studio')+tabs+renderStudioTab()
  const cats=[...CATS,...(hasCustom?[['custom','Kho riêng']]:[])]
  const chips='<div class="mlCats">'+cats.map(([id,lbl])=>'<button data-mlcat="'+id+'" aria-pressed="'+(category===id)+'">'+lbl+'</button>').join('')+'</div>'
  const search='<div class="mlSearch"><input id="mlQuery" value="'+esc(query)+'" placeholder="Tìm tên bài, nhạc cụ, tâm trạng…"><button data-mlgo="1" class="tint">Tìm</button></div>'
  const filter='<div class="mlFilter"><label><input type="checkbox" id="mlComm" '+(commercial?'checked':'')+'>Chỉ CC0 / CC-BY thương mại</label><button class="flat" data-mlrefresh="1" title="Cập nhật danh sách" style="height:24px;font-size:11px;padding:0 6px">↻</button></div>'
  let body=''
  if(loading)body='<p class="mlNote">Đang tải danh sách nhạc Creative Commons…</p>'
  else if(!tracks.length)body='<p class="mlNote">'+(note?esc(note):'Không thấy bài nào khớp. Thử từ khóa khác hoặc nhập khóa Jamendo / Freesound trong Cài đặt.')+'</p>'
  else{
   body=(note?'<p class="mlNote">'+esc(note)+'</p>':'')+'<div class="mlList">'+tracks.map(t=>{
    const licCls=t.license==='CC0'||t.license==='PD'?' cc0':t.license.includes('NC')?' nc':''
    return '<div class="mlCard" draggable="true" data-mldrag="'+esc(t.id)+'"><div class="mlCardTop">'+
     '<button class="mlPlay" data-mlplay="'+esc(t.id)+'" aria-pressed="'+(playingId===t.id)+'" title="Nghe thử trực tuyến">'+(playingId===t.id?'■':'▶')+'</button>'+
     '<div class="mlInfo"><div class="mlTitle" title="'+esc(t.title)+'">'+esc(t.title)+'</div><div class="mlSub">'+esc(t.artist)+' · '+fmtDur(t.duration)+' · '+esc(t.source)+'</div></div></div>'+
     '<div class="mlFoot"><span class="mlLic'+licCls+'">'+esc(t.license)+'</span>'+
     '<button class="tint mlUse" data-mlstream="'+esc(t.id)+'" title="Phát trực tuyến lên timeline; tự lưu vào Smart Cache khi Dò nhịp hoặc Xuất MP4">⚡ Dùng ngay</button>'+
     '<button class="sub mlCacheBtn" data-mluse="'+esc(t.id)+'" title="Tải sẵn vào Smart Cache ngay">↓</button></div></div>'
   }).join('')+'</div>'
  }
  const foot=cacheBarHtml()+'<div class="row" style="gap:6px;margin-top:8px"><button class="sub" data-mljson="1" style="flex:1;height:29px;font-size:11.5px">+ Kho JSON</button><button class="sub" data-mlcfg="1" style="height:29px;font-size:11.5px">⚙ Nguồn API</button></div><p class="mlNote">Kéo thả bài xuống dải Âm thanh hoặc bấm <b>⚡ Dùng ngay</b> để phát trực tuyến mà không cần quản lý tệp MP3.</p>'
  return head('Music Studio')+tabs+chips+search+filter+body+foot
 }

 // Drag-and-drop track card from Music Studio directly onto #musicTrack
 document.addEventListener('dragstart',e=>{
  const card=e.target.closest?.('[data-mldrag]')
  if(!card)return
  e.dataTransfer.setData('text/vietcut-track',card.dataset.mldrag)
  e.dataTransfer.effectAllowed='copy'
 })
 document.addEventListener('DOMContentLoaded',()=>{
  const mt=$('#musicTrack')
  if(!mt)return
  mt.addEventListener('dragover',e=>{
   if(e.dataTransfer?.types?.includes('text/vietcut-track')){e.preventDefault();mt.classList.add('mlDropHot')}
  })
  mt.addEventListener('dragleave',()=>mt.classList.remove('mlDropHot'))
  mt.addEventListener('drop',e=>{
   mt.classList.remove('mlDropHot')
   const id=e.dataTransfer?.getData('text/vietcut-track')
   if(id){e.preventDefault();e.stopPropagation();useStream(id)}
  })
 },{once:true})

 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-mlmode],[data-mlcat],[data-mlgo],[data-mlrefresh],[data-mlplay],[data-mlstream],[data-mluse],[data-mlcachecur],[data-mlprune],[data-mlcfg],[data-mljson],[data-mlfav],[data-mlrec],[data-mljumpcat],[data-mlclearmem],[data-mlcredit],[data-yttype],[data-ytgo],[data-ytchip],[data-ytplay],[data-ytfav],[data-ytplayfav],[data-ytunfav]')
  if(!b)return
  if(b.dataset.mlmode){
   mode=b.dataset.mlmode;if(mode!=='online')stopPreview()
   showLibrary()
   if(mode==='online'&&!loadedKey)load()
   if(mode==='studio'&&!recResult)runRecommend()
  }else if(b.dataset.mlcat){category=b.dataset.mlcat;query='';stopPreview();load()}
  else if(b.dataset.mlgo){query=$('#mlQuery')?.value||'';stopPreview();load(true)}
  else if(b.dataset.mlrefresh){stopPreview();load(true)}
  else if(b.dataset.mlplay){togglePreview(b.dataset.mlplay)}
  else if(b.dataset.mlstream){useStream(b.dataset.mlstream)}
  else if(b.dataset.mluse){useTrack(b.dataset.mluse)}
  else if(b.dataset.mlcachecur){ensureCached().then(()=>say('Đã lưu nhạc trực tuyến vào Smart Cache.')).catch(problem)}
  else if(b.dataset.mlprune){pruneNow()}
  else if(b.dataset.mlcfg){configDialog()}
  else if(b.dataset.mljson){importJsonDialog()}
  else if(b.dataset.mlfav){toggleFav(b.dataset.mlfav)}
  else if(b.dataset.mlrec){recPrompt=$('#mlRecInput')?.value||'';runRecommend()}
  else if(b.dataset.mljumpcat){category=b.dataset.mljumpcat;query='';mode='online';stopPreview();showLibrary();load(true)}
  else if(b.dataset.mlclearmem){clearMem()}
  else if(b.dataset.mlcredit){copyCredits(b.dataset.mlcredit)}
  else if(b.dataset.yttype){ytType=b.dataset.yttype;showLibrary();if(ytQuery.trim())runYoutube()}
  else if(b.dataset.ytgo){ytQuery=$('#ytInput')?.value||'';runYoutube()}
  else if(b.dataset.ytchip){ytQuery=b.dataset.ytchip;runYoutube()}
  else if(b.dataset.ytplay!=null){ytActive=ytItems[+b.dataset.ytplay]||null;showLibrary()}
  else if(b.dataset.ytfav!=null){const it=ytItems[+b.dataset.ytfav];if(it)toggleYtFav(it)}
  else if(b.dataset.ytplayfav!=null){ytActive=(state.memory?.ytFavorites||[])[+b.dataset.ytplayfav]||null;showLibrary()}
  else if(b.dataset.ytunfav!=null){const it=(state.memory?.ytFavorites||[])[+b.dataset.ytunfav];if(it)toggleYtFav(it)}
 })
 document.addEventListener('change',e=>{
  if(e.target.id==='mlComm'){commercial=e.target.checked;stopPreview();load(true)}
 })
 document.addEventListener('keydown',e=>{
  if(e.target.id==='mlQuery'&&e.key==='Enter'){query=e.target.value;stopPreview();load(true)}
  if(e.target.id==='mlRecInput'&&e.key==='Enter'){recPrompt=e.target.value;runRecommend()}
  if(e.target.id==='ytInput'&&e.key==='Enter'){ytQuery=e.target.value;runYoutube()}
 })
 return {renderPanel,stopPreview,licenseCard,ensureCached,useStream}
})()
