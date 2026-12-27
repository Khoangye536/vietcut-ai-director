'use strict'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
let token=$('meta[name="vietcut"]').content
const player=$('#player'),bgm=$('#bgm'),modal=$('#modal')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const limit=(v,l,h)=>Math.max(l,Math.min(h,v)),round=t=>Math.round(t*1000)/1000
const pad=n=>String(n).padStart(2,'0')
const stamp=(t,d=true)=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+(d?'.'+Math.floor((t+.00001)*10)%10:'')
const duration=Cuts.len, at=i=>Cuts.at(P.clips,i), total=()=>at(P.clips.length)
const source=id=>'/file/'+encodeURIComponent(id),thumb=id=>'/thumb/'+encodeURIComponent(id)
const clip=id=>({id,start:0,end:F[id].duration,...neutral})
const neutral={speed:1,volume:1,sat:1,light:1,contrast:1,zoom:1,fade:0,fit:'cover'}
let P,F={},info,selected=0,layer='video',tab='media',sub='image',pos=0,current=-1,playing=false,muted=false
let undo=[],redo=[],saving=Promise.resolve(),notifyTimer,frameReq,scale=1,liveJob,rangeBefore,loaded,drag,saveTimer
const waves=new Map()
const fresh=(demo=false)=>({name:demo?'Hồ lúc hoàng hôn':'Dự án mới',id:crypto.randomUUID(),demo,ratio:'16:9',clips:demo?['demo0','demo1','demo2'].map(clip):[],music:demo?{id:'demo3',volume:.45}:null,titles:[]})
const btn=(act,label,icon='',cls='')=>'<button data-act="'+act+'" '+(icon==='x'?'aria-label="Đóng"':'')+' class="'+cls+'">'+(icon?I(icon,17):'')+label+'</button>'
const card=(title,html)=>'<div class="part"><h3>'+title+'</h3>'+html+'</div>'
const head=(title,more='')=>'<div class="heading">'+title+'<div class="row">'+more+btn('collapse','','x','flat compact')+'</div></div>'
function panel(which){document.body.classList.remove('inspector','library');if(which)document.body.classList.add(which)}

const opts=(values,v)=>values.map(([key,label])=>'<option value="'+key+'" '+(key==v?'selected':'')+'>'+label+'</option>').join('')
const video=()=>P.clips[limit(selected,0,P.clips.length-1)]
function say(msg){
 clearTimeout(notifyTimer);$('#notice').textContent=msg;$('#notice').style.display='block';notifyTimer=setTimeout(()=>$('#notice').style.display='none',4300)
}
function popup(title,content,close=true){
 modal.className=''
 modal.innerHTML='<div class="row"><h2>'+esc(title)+'</h2>'+(close?btn('close','','x','flat'):'')+'</div>'+content
 if(!modal.open)modal.showModal()
}
function problem(e){popup('VietCut', '<p>'+esc(e.message||e)+'</p>'+btn('close','Đã hiểu','','block'))}
async function api(call,body={},file=null){
 const request=()=>fetch('/coach/api/'+call,{method:'POST',headers:{'X-VietCut':token},body:file||JSON.stringify(body)})
 let r=await request()
 if(r.status===403){
  const home=await fetch('/coach/',{cache:'no-store'})
  const fresh=(await home.text()).match(/name="vietcut" content="([a-f0-9]{44})"/)
  if(fresh){token=fresh[1];r=await request()}
 }
 const result=await r.json()
 if(!r.ok)throw Error(result.error||'Không kết nối được với VietCut.')
 return result
}
async function monitor(j){
 pause();liveJob=j.id
 popup(j.stage,'<p id="jobInfo"></p><progress></progress>'+btn('cancel','Hủy tác vụ','','block'),false)
 try{
  for(;;){
   if(j.state==='ok')return j.result
   if(j.state==='error')throw Error(j.error)
   if($('#jobInfo')){if(j.stage==='Intel Quick Sync'||j.stage.startsWith('CPU'))$('#modal h2').textContent='Đang xuất video';$('#jobInfo').textContent=j.stage+(j.progress?' · '+j.progress+'%':'…');if(j.progress)$('progress').value=j.progress/100}
   await new Promise(r=>setTimeout(r,450))
   j=await api('status',{job:j.id})
  }
 }finally{liveJob=null;modal.close()}
}
modal.addEventListener('cancel',e=>{if(liveJob)e.preventDefault()})
function refreshSaved(text='Đã lưu'){ $('#saved').innerHTML=I('save',17)+esc(text) }
function save(){
 if(P.demo){refreshSaved('Dự án mẫu');return}
 clearTimeout(saveTimer)
 refreshSaved('Đang lưu…')
 const item=structuredClone(P)
 saving=saving.then(()=>api('save',{project:item})).then(()=>{if(P.id===item.id)refreshSaved()}).catch(()=>{refreshSaved('Lỗi lưu');say('Không lưu được. Kiểm tra máy chủ hoặc dung lượng ổ đĩa.')})
}
function checkpoint(old=P){
 const copy=structuredClone(old)
 if(P.demo){P.demo=false;copy.demo=false}
 undo.push(copy);if(undo.length>60)undo.shift();redo=[]
}
function update(fn){pause();checkpoint();fn();draw();save()}
function history(back){
 const from=back?undo:redo,to=back?redo:undo
 if(!from.length)return
 pause();to.push(P);P=from.pop();layer='video';selected=Math.max(0,indexAt(pos));draw();save()
}
function openProject(p){
 pause();rangeBefore=null;P=p;pos=0;selected=0;layer='video';tab='media';sub='image';undo=[];redo=[];current=-1;loaded=null
 if(P.music?.stream&&P.music?.streamId&&!F[P.music.id]){
  F[P.music.id]={id:P.music.id,name:P.music.name||'Nhạc trực tuyến',duration:P.music.duration||180,audio:true,video:false,stream:true,streamId:P.music.streamId}
 }
 draw();refreshSaved(P.demo?'Dự án mẫu':'Đã lưu')
}
function addMedia(items){
 if(!items.length)return
 window.dispatchEvent(new Event('vietcut-import'))
 for(const f of items)F[f.id]=f
 if((P.demo||P.practice&&P.name.startsWith('Thực hành · ')||P.name==='Hồ lúc hoàng hôn'&&P.clips.length&&P.clips.every(c=>F[c.id]?.demo))&&items.some(f=>f.video&&!f.demo)){openProject(fresh());P.name=items.find(f=>f.video).name.replace(/\.[^.]*$/,'').slice(0,60)}
 update(()=>{
  let first=P.clips.length
  for(const f of items){
   if(f.video)P.clips.push(clip(f.id))
   else P.music={id:f.id,volume:.4}
  }
  if(P.clips.length>first){selected=first;pos=at(first);layer='video';tab='media'}
  else{layer='music';tab='music'}
 })
}
async function pick(){
 pause();say('Chọn tệp trên máy trong cửa sổ Windows.')
 try{
  const {added,errors}=await api('pick')
  if(added.length){addMedia(added);panel()}
  if(errors.length)throw Error(errors.join('\n'))
 }catch(e){popup('Nhập vào thư mục VietCut','<p>Không mở được tệp bằng hộp thoại Windows. Có thể chọn bản sao để nhập, hoặc kéo thả tệp vào trang.</p><p>'+esc(e.message)+'</p>'+btn('upload','Chọn bản sao','plus','primary block'))}
}
async function upload(files){
 pause();const added=[]
 try{
  for(const file of files){
   say('Đang chép '+file.name)
   added.push(await api('upload?name='+encodeURIComponent(file.name),{},file))
  }
 }finally{addMedia(added)}
}
function editTitle(t){
 if(!P.clips.length)return say('Thêm video trước khi chèn chữ.')
 if(P.titles.length>=400)return say('Đã có 400 dòng chữ.')
 const a=limit(pos,0,Math.max(0,total()-.5))
 update(()=>{P.titles.push({start:a,end:Math.min(a+3,total()),text:t||'Tiêu đề',size:6,color:'#ffffff',x:50,y:80,box:true});layer='text';selected=P.titles.length-1;tab='text'})
 panel('inspector');$('#textValue')?.select()
}
function parseSubs(data,offset=0,speed=1,max=total()){
 const toSec=t=>t.replace(',','.').split(':').reduce((n,v)=>n*60+Number(v),0)
 const arr=[]
 for(const b of data.replace(/\r/g,'').split(/\n\s*\n/)){
  const lines=b.split('\n'),i=lines.findIndex(l=>l.includes('-->'))
  if(i<0)continue
  const m=lines[i].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/)
  if(!m)continue
  const map=t=>typeof speed==='number'?t/speed:Retime.elapsed(speed,speed.start+t)
  const start=offset+map(toSec(m[1])),end=Math.min(max,offset+map(toSec(m[2])))
  const text=lines.slice(i+1).join('\n').replace(/<[^>]*>/g,'').trim().slice(0,320)
  if(start>=0&&start<end&&text)arr.push({start,end,text,x:50,y:87,size:4.8,box:true,color:'#ffffff',words:typeof Captions!=='undefined'?Captions.estimateWords(text,start,end):undefined})
 }
 if(!arr.length)throw Error('Không tìm thấy phụ đề hợp lệ trong khoảng đã chọn.')
 if(arr.length+P.titles.length>400)throw Error('Tối đa 400 dòng chữ mỗi dự án.')
 update(()=>{selected=P.titles.length;layer='text';tab='text';P.titles.push(...arr);pos=arr[0].start})
}
const looks=[['Gốc',1,1,1],['Rực rỡ',1.06,1.12,1.42],['Điện ảnh',.94,1.22,.81],['Đen trắng',1,1.12,0],['Mơ màng',1.13,.86,.87],['Tương phản',1,1.32,1.1]]
const filter=c=>'brightness('+c.light+') contrast('+c.contrast+') saturate('+c.sat+')'
function showLibrary(){
 const categories=[['media','Tư liệu','media'],['music','Âm thanh','music'],['text','Văn bản','text'],['fx','Hiệu ứng','fx'],['color','Bộ lọc','color'],['auto','Tự động','magic']]
 $('#nav').innerHTML=categories.map(([key,name,icon])=>'<button '+(key==='fx'?'data-act="effects"':'data-tab="'+key+'"')+' class="'+(key===tab?'active':'')+'">'+I(icon,21)+name+'</button>').join('')+btn('properties','Chỉnh','adjust','compact')
 const files=Object.values(F),videos=files.filter(f=>f.video).reverse().sort((a,b)=>Number(a.demo)-Number(b.demo)),songs=files.filter(f=>!f.video)
 const pickButton=btn('pick','Nhập tệp','plus','import block')+'<div class="hint">Hoặc kéo thả để chép vào dự án</div>'
 const tiles=vids=>'<div class="mediaGrid">'+vids.map(f=>'<button class="tile" data-add="'+f.id+'" title="Thêm '+esc(f.name)+'"><div class="thumb"><img src="'+thumb(f.id)+'" alt=""><i>'+I('plus',14)+'</i><span>'+stamp(f.duration,false)+'</span></div><span class="filename">'+esc(f.name)+'</span></button>').join('')+'</div>'
 const soundFiles=(tab==='music'?files.filter(f=>f.audio):songs).map(f=>'<button class="song" title="Dùng làm nhạc nền" data-song="'+f.id+'">'+I('music',16)+'<span class="filename">'+esc(f.name)+'</span><span class="space"></span><small>'+stamp(f.duration,false)+'</small>'+I('plus',15)+'</button>').join('')
 let out=''
 if(tab==='media'){
  out=head('Tư liệu', '<span class="dim">'+files.length+' tệp</span>')+pickButton+'<div class="layerShort">'+btn('overlay','Lớp phủ','layers','pipBtn')+btn('transitions','Chuyển cảnh','transition','joinBtn')+'</div>'
  if(videos.some(v=>!v.demo))out+='<div class="libraryHead">Video của bạn</div>'+tiles(videos.filter(v=>!v.demo))
  out+='<div class="libraryHead">Tư liệu mẫu '+I('grid',15)+'</div>'+tiles(['demo0','demo1','demo2','demo4'].map(id=>F[id]))+'<div class="libraryHead">Âm thanh</div>'+soundFiles
 }else if(tab==='music')out=typeof MusicLib!=='undefined'?MusicLib.renderPanel(pickButton+'<p style="margin:12px 0">Chọn một tệp để thay nhạc nền. Nhạc tự lặp theo độ dài video.</p>'+soundFiles):head('Nhạc nền')+pickButton+'<p style="margin:12px 0">Chọn một tệp để thay nhạc nền. Nhạc tự lặp theo độ dài video.</p>'+soundFiles
 else if(tab==='text'){
  const avail=(info.models||[]).filter(m=>m.installed).map(m=>m.id).join(', ')
  out=head('Văn bản')+'<div class="stack">'+btn('title','Thêm chữ','text','tint')+btn('whisper','Tạo phụ đề tự động','wave')+btn('subEditor','Bảng sửa phụ đề','edit')+btn('subs','Nhập SRT / VTT','captions')+'<p>'+(avail?'Whisper sẵn sàng · '+esc(avail):info.model?'Sẵn sàng · '+esc(info.model):'Nhận giọng nói cần mô hình Whisper cục bộ.')+'</p></div><div class="libraryHead">Dòng chữ ('+P.titles.length+')</div>'+P.titles.map((t,i)=>'<button data-title="'+i+'" class="song"><small>'+stamp(t.start,false)+'</small><span class="filename">'+esc(t.text)+'</span></button>').join('')
 }else if(tab==='color'){
  out=head('Bộ lọc')+'<div class="looks">'+looks.map(([name,light,contrast,sat],i)=>'<button class="tile" data-look="'+i+'"><div class="thumb"><img alt="" src="'+thumb(video()?.id||'demo0')+'" style="filter:'+filter({light,contrast,sat})+'"></div><span class="filename">'+name+'</span></button>').join('')+'</div><p style="margin-top:14px">Chọn một đoạn video rồi chọn màu. Có thể tinh chỉnh ở bảng bên phải.</p>'
 }else out=head('Dựng tự động')+'<div class="quick"><h3>'+I('magic',16)+'Dựng một chạm</h3><p>Lấy các đoạn ngắn, phối màu và chuyển cảnh theo nhịp. Có thể hoàn tác.</p><select id="styleAuto"><option value="dynamic">Sôi động</option><option value="film">Điện ảnh</option><option value="calm">Nhẹ nhàng</option></select>'+btn('montage','Dựng bản nháp','play','primary block')+'</div><div class="stack">'+btn('silence','Bỏ khoảng lặng','wave','auto')+btn('high','Chọn đoạn nổi bật','magic','auto')+btn('beats','Cắt theo nhịp nhạc','music','auto')+btn('whisper','Phụ đề tiếng Việt','captions','auto')+'</div><p style="margin:12px 0">Cắt nhịp dùng toàn bộ dòng thời gian và nhạc nền. Các công cụ khác xử lý đoạn video đang chọn.</p>'+card('Lệnh nhanh','<div class="stack"><textarea id="prompt" rows="3" placeholder="Ví dụ: Làm video dọc, tăng tốc 1.5x, màu điện ảnh"></textarea>'+btn('prompt','Áp dụng','magic','tint')+'<p>Lệnh có sẵn cho tỉ lệ, màu, tốc độ, âm lượng và bỏ khoảng lặng.</p></div>')
 $('#library').innerHTML=out
}
function slider(label,key,val,min,max,step=1,suffix='%'){
 let v=round(val*(suffix==='%'?100:1))
 return '<label class="slider"><span>'+label+'</span><input type="range" data-key="'+key+'" data-unit="'+suffix+'" value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'" style="--pct:'+((v-min)/(max-min)*100)+'%"><output>'+v+suffix+'</output></label>'
}
const seconds=(label,key,n)=>'<label class="field">'+label+' (s)<input data-time="'+key+'" type="number" step="0.1" min="0" value="'+round(n)+'"></label>'
function showInspector(){
 if(layer==='pip'&&Tracks.selectedOverlay()){$('#inspector').innerHTML=Tracks.inspector();return}
 const c=video(),t=P.titles[selected],m=P.music
 let out=head('Thuộc tính',c&&layer==='video'?'<button title="Khôi phục thông số đoạn" data-act="reset" class="flat">'+I('reset',16)+'</button>':'')
 if(layer==='music'&&m)out+=card('Nhạc nền','<div class="filename">'+esc(F[m.id]?.name)+'</div>'+slider('Âm lượng','volume',m.volume,0,100))+CapUI.musicInspector(m)+btn('delete','Gỡ nhạc','trash','block')
 else if(layer==='text'&&t){
  out+=TextUI.inspector(t)
 }else if(c){
  layer='video'
  const f=F[c.id]
  out+='<div class="choice">'+[['image','Hình ảnh'],['clip','Đoạn cắt'],['audio','Tiếng']].map(([k,l])=>'<button data-sub="'+k+'" class="'+(sub===k?'active':'')+'">'+l+'</button>').join('')+'</div>'
  if(sub==='image'){
   out+=Primary.inspector(c)+Steady.inspector(c)+EffectDesk.inspector(c)
   out+='<div class="coachTool">'+btn('matte','Xóa nền người','person','cutBtn block')+(c.priorCut?btn('undoCut','Khôi phục nền gốc','undo','block flat'):'')+'</div>'
   out+='<div class="part"><label class="field" style="margin-top:0">Khung hình<select id="fit">'+opts([['cover','Lấp đầy'],['contain','Vừa khung']],c.fit)+'</select></label></div>'+card('Màu sắc',slider('Độ sáng','light',c.light,50,150)+slider('Tương phản','contrast',c.contrast,50,150)+slider('Bão hòa','sat',c.sat,0,200))+card('Nâng cao chất lượng',slider('Tăng độ nét (CAS)','sharpen',c.sharpen||0,0,100)+slider('Chống nhấp nháy','deflicker',c.deflicker||0,0,100)+'<label class="field">Nội suy khung hình<select id="clipInterp">'+opts([['off','Tắt (nhanh)'],['blend','Hòa khung mượt'],['mci','Nội suy chuyển động (chậm hơn)']],c.interp||'off')+'</select></label>'+(c.interp==='mci'?'<p class="camHint">Nội suy chuyển động (MCI) tổng hợp khung hình trung gian cho slow-motion hoặc 60 fps. Tốn CPU hơn khi xuất MP4.</p>':''))+card('Hiệu ứng',slider('Mờ vào / ra','fade',c.fade,0,2,.1,'s'))
  }else if(sub==='clip')out+=card(esc(f.name),'<p>'+f.width+' × '+f.height+' · '+esc(f.codec)+' · '+round(f.duration)+'s</p>'+seconds('Điểm vào','start',c.start)+seconds('Điểm ra','end',c.end)+(c.ramp?.length?'':slider('Tốc độ','speed',c.speed,.5,2,.05,'×'))+Primary.speedButton(c)+'<p>Thời lượng sau cắt · '+round(duration(c))+'s</p>')+btn('proxy',f.proxy?'Tạo lại bản xem 720p':'Tạo bản xem 720p','video','block')+'<p style="margin-top:8px">Bản nhẹ giúp xem mượt hơn. Khi xuất, VietCut vẫn dùng tệp gốc.</p>'
  else out+=f.audio?card('Tiếng gốc',slider('Âm lượng','volume',c.volume,0,100)+'<label class="field">Lọc ồn nền (FFT Denoise)<input type="checkbox" id="clipDenoise" '+(c.denoise?'checked':'')+'></label><label class="field">Làm rõ giọng nói<input type="checkbox" id="clipEnhance" '+(c.enhance?'checked':'')+'></label>'+btn('silence','Bỏ khoảng lặng','wave','block')):'<p style="margin-top:18px">Đoạn này không có tiếng gốc. Bạn có thể thêm nhạc nền trong mục Âm thanh.</p>'
 }else out+='<p>Chọn một đoạn trên dòng thời gian để chỉnh sửa.</p>'
 $('#inspector').innerHTML=out
 if(layer==='video'&&c)Primary.refresh()
}
function frameSize(){
 const [a,b]=P.ratio.split(':').map(Number),r=a/b,el=$('#screen')
 const pad=document.fullscreenElement?0:Math.min(36,Math.floor(Math.min(el.clientWidth,el.clientHeight)*.085))
 const aw=Math.max(120,el.clientWidth-pad*2),ah=Math.max(90,el.clientHeight-pad*2)
 const w=Math.min(aw,ah*r),box={width:w+'px',height:(w/r)+'px'}
 Object.assign($('#frame').style,box)
 if($('#v1Ghost'))Object.assign($('#v1Ghost').style,box)
 if($('#v1Gizmo'))Object.assign($('#v1Gizmo').style,box)
 if(typeof Primary!=='undefined'&&P)Primary.refresh()
}
function captions(){
 TextUI.render()
}
function stylePlayer(){
 const c=P.clips[current];if(!c)return
 player.volume=limit(c.volume,0,1)
 player.style.objectFit=c.fit;player.style.filter=filter(c)
}
function indexAt(t){return Cuts.index(P.clips,t)}
function trackPosition(){
 const c=P.clips[current]
 if(c){
   const local=pos-at(current),fade=Math.min(c.fade,duration(c)/2)
   player.style.opacity=fade?limit(Math.min(local,duration(c)-local)/fade,0,1):1
 }
 Primary.refresh();EffectDesk.refresh();Tracks.render()
 $('#needle').style.left=(scale*pos)+'px';$('#now').textContent=stamp(pos)
 captions()
}
function playError(e){
 if(e.name==='AbortError')return
 pause()
 say('Không xem được định dạng này. Chọn Đoạn cắt → Tạo bản xem 720p.')
}
function syncMusic(force=false){
 if(!P.music||!P.clips.length){bgm.pause();bgm.removeAttribute('src');return}
 const m=P.music,id=m.id,src=m.stream&&m.streamId?'/coach/music-preview/'+encodeURIComponent(m.streamId):source(id),d=F[id]?.duration||(Number.isFinite(bgm.duration)&&bgm.duration>0?bgm.duration:0)
 if(bgm.getAttribute('src')!==src){bgm.src=src;force=true}
 bgm.volume=m.volume;bgm.muted=muted
 const len=total()
 if(m.fadeIn>0&&pos<m.fadeIn)bgm.volume*=limit(pos/m.fadeIn,0,1)
 if(m.fadeOut>0&&len-pos<m.fadeOut)bgm.volume*=limit((len-pos)/m.fadeOut,0,1)
 if(d&&(force||Math.abs(bgm.currentTime-pos%d)>.23))bgm.currentTime=pos%d
 if(playing&&bgm.paused)bgm.play().catch(e=>{if(e.name!=='AbortError'){bgm.pause();say('Trình duyệt không phát được nhạc nền này.')}})
}
function seek(t,resume=false){
 pos=limit(t,0,total());current=indexAt(pos)
 const c=P.clips[current]
 $('#empty').hidden=!!c;player.hidden=!c
 if(c){
  const src=source(c.id)+(F[c.id]?.proxy?'?proxy=1':'')
  if(loaded!==src){loaded=src;player.src=src}
  stylePlayer();player.muted=muted
  player.currentTime=limit(Retime.source(c,pos-at(current)),c.start,Math.max(c.start,c.end-.001))
  if(resume&&player.paused)player.play().catch(playError)
 }else{player.removeAttribute('src');loaded=null}
 syncMusic(true);trackPosition()
}
function pause(){
 const was=playing
 playing=false;cancelAnimationFrame(frameReq);Tracks.silence();player.pause();bgm.pause();$('#play').innerHTML=I('play',23)
 if(was&&P){Primary.refresh();TextUI.render()}
}
function tick(){
 if(!playing)return
 const c=P.clips[current];if(!c)return pause()
 if(!player.seeking&&player.readyState>=2||player.ended){
  pos=limit(at(current)+Retime.elapsed(c,player.currentTime),at(current),at(current+1))
  if(player.ended||player.currentTime>=c.end-.016||pos>=at(current+1)-.008){
   if(current===P.clips.length-1){pause();pos=total();trackPosition();return}
   seek(at(current+1),true)
  }else{trackPosition();if(P.music)syncMusic()}
  const el=$('#scroll'),x=pos*scale
  if(x>el.scrollLeft+el.clientWidth-16||x<el.scrollLeft)el.scrollLeft=Math.max(0,x-32)
 }
 frameReq=requestAnimationFrame(tick)
}
function toggle(){
 if(playing)return pause()
 if(!P.clips.length)return say('Nhập một video để phát.')
 playing=true;$('#play').innerHTML=I('pause',23);seek(pos>=total()-.04?0:pos,true);frameReq=requestAnimationFrame(tick)
}

function wave(id){
 if(F[id]?.stream)return '<div class="mlStreamWave">⚡ Phát trực tuyến · tự lưu Smart Cache khi Dò nhịp / Xuất MP4</div>'
 if(!waves.has(id)){
  waves.set(id,[])
  api('wave',{id}).then(data=>{waves.set(id,data);if(P.music?.id===id)timeline()}).catch(()=>{})
 }
 const samples=waves.get(id),n=Math.min(1700,Math.ceil(scale*total()/3))
 if(!samples.length)return ''
 let path=''
 for(let i=0;i<n;i++){
  const h=Math.max(1,samples[Math.floor((i/n*total()/F[id].duration%1)*samples.length)]*.48)
  path+='M'+(i+.5)+' '+(50-h)+'v'+2*h
 }
 return '<svg class="wave" viewBox="0 0 '+n+' 100" preserveAspectRatio="none"><path d="'+path+'" fill="none" stroke="#54c8ab" stroke-width=".64"/></svg>'
}
function timeline(){
 $('#zoom').style.setProperty('--pct',(+$('#zoom').value-1)*100/9+'%')
 const len=total()||15,width=Math.max(100,$('#scroll').clientWidth-32)*+$('#zoom').value
 scale=width/len;$('#strip').style.width=width+'px'
 const step=[.1,.2,.5,1,2,5,10,15,30,60,120,300,600,1200,3600,7200,14400].find(v=>v*scale>=68)||86400
 let ticks=''
 for(let t=0;t<len-.25*step;t+=step)ticks+='<span style="left:'+t*scale+'px">'+stamp(round(t),step<1)+'</span>'
 $('#ruler').style.setProperty('--step',(step*scale/5)+'px');$('#ruler').innerHTML=ticks
 $('#duration').textContent=stamp(total())
 $('#videoTrack').innerHTML=P.clips.map((c,i)=>{
  const active=layer==='video'&&i===selected, f=F[c.id]
  return '<button data-clip="'+i+'" class="segment '+(active?'active':'')+'" style="left:'+at(i)*scale+'px;width:'+(at(i+1)-at(i))*scale+'px" title="'+esc(f.name)+' · '+round(duration(c))+'s"><div class="tag">'+(EffectDesk.active(c)?'<em class="fxBadge" title="'+esc(EffectDesk.summary(c))+'">FX</em>':I('video',13))+esc(f.name)+' · '+round(duration(c))+'s</div><div class="frames" style="background-image:url('+thumb(c.id)+');filter:'+filter(c)+'"></div>'+(active?'<b class="handle left" data-trim="start"></b><b class="handle right" data-trim="end"></b>':'')+'</button>'
 }).join('')||btn('pick','Thêm video','plus','addLayer')
 CapUI.syncBeats()
 const m=P.music
 $('#musicTrack').innerHTML=m?'<button class="segment '+(layer==='music'?'active':'')+'" data-act="selectMusic"><div class="tag">'+I('music',12)+esc(F[m.id]?.name||m.name||'Nhạc nền')+(m.stream?' · Stream':'')+(P.beats?.source===m.id&&P.beats.bpm?' · '+P.beats.bpm+' BPM':'')+'</div>'+wave(m.id)+CapUI.beatMarks()+'</button>':'<button data-tab="music" class="addLayer">'+I('plus',15)+'Thêm nhạc nền</button>'
 $('#textTrack').innerHTML=P.titles.map((t,i)=>t.start>=len?'':'<button data-title="'+i+'" title="'+esc(t.text)+' · '+stamp(t.start)+' – '+stamp(t.end)+'" class="segment '+(layer==='text'&&selected===i?'active':'')+'" style="left:'+t.start*scale+'px;width:'+Math.max(8,Math.min(len-t.start,t.end-t.start)*scale)+'px"><span>'+esc(t.text)+'</span>'+(layer==='text'&&selected===i?'<b class="handle left" data-ttrim="start"></b><b class="handle right" data-ttrim="end"></b>':'')+'</button>').join('')||btn('title','Thêm chữ','plus','addLayer')
 Tracks.lines();Primary.lines();trackPosition()
}
function draw(){
 Tracks.reconcile()
 selected=limit(selected,0,Math.max(0,(layer==='pip'?P.overlays.length:layer==='text'?P.titles.length:P.clips.length)-1))
 if(layer==='text'&&!P.titles.length||layer==='music'&&!P.music)layer='video'
 $('#name').value=P.name;$('#name').style.width=limit(P.name.length*7.8+22,98,270)+'px'
 $('#ratio').value=P.ratio;$('#mute').innerHTML=I(muted?'mute':'sound')
 $('button[data-act="undo"]').disabled=!undo.length;$('button[data-act="redo"]').disabled=!redo.length
 $('button[data-act="export"]').disabled=!P.clips.length
 showLibrary();showInspector();frameSize();seek(pos);timeline()
}
function focusVideo(i,t=at(i)){
 pause();selected=i;layer='video';seek(t);timeline();showInspector();if(tab==='color')showLibrary()
}
function positionOf(e){return limit((e.clientX-$('#strip').getBoundingClientRect().left)/scale,0,total())}
$('#strip').addEventListener('pointerdown',e=>{
 if(e.button!==0)return
 const tb=e.target.closest('#textTrack [data-title]')
 if(tb){
  e.preventDefault();const i=+tb.dataset.title, edge=e.target.dataset.ttrim||''
  const marks=[0,pos,total(),...P.clips.map((_,k)=>at(k)),...(P.beats?.times||[])]
  P.titles.forEach((o,k)=>{if(k!==i)marks.push(o.start,o.end)})
  pause();layer='text';selected=i;showInspector();timeline()
  drag={text:true,i,x:e.clientX,edge,before:structuredClone(P),scale,marks}
  return
 }
 const b=e.target.closest('[data-clip]')
 if(b){
  e.preventDefault();const i=+b.dataset.clip, edge=e.target.dataset.trim
  drag={i,x:e.clientX,edge,before:structuredClone(P),scale}
  focusVideo(i,limit(positionOf(e),at(i),Math.max(at(i),at(i+1)-.001)))
 }else if(!e.target.closest('button')){
  pause();drag={scrub:true};seek(Primary.snap(positionOf(e),e.altKey))
 }
})
window.addEventListener('pointermove',e=>{
 if(!drag)return
 if(drag.scrub){seek(Primary.snap(positionOf(e),e.altKey));return}
 const dx=e.clientX-drag.x
 if(Math.abs(dx)<4&&!drag.moved)return
 drag.moved=true
 const {i,edge,before}=drag
 if(drag.text){
  const t=P.titles[i],orig=before.titles[i]
  if(!t||!orig)return
  const snapOn=!e.altKey&&$('#snapPip')?.getAttribute('aria-pressed')==='true'
  const next=TextFX.retimeTitle(orig,edge||'shift',dx/drag.scale,total(),drag.marks,drag.scale,snapOn)
  t.start=next.start;t.end=next.end
  if(next.words)t.words=next.words
  if(next.track)t.track=next.track
  seek(edge==='end'?Math.max(t.start,t.end-.04):t.start);timeline()
  return
 }
 if(edge){
  const c=P.clips[i],orig=before.clips[i],v=Retime.source(orig,(edge==='start'?0:duration(orig))+dx/drag.scale)
  c[edge]=edge==='start'?limit(v,0,c.end-.1):limit(v,c.start+.1,F[c.id].duration)
  seek(edge==='start'?at(i):at(i+1)-.04);timeline()
 }else{
  const node=$('[data-clip="'+i+'"]')
  if(node){node.style.transform='translateX('+dx+'px)';node.style.opacity=.76}
 }
})
window.addEventListener('pointerup',e=>{
 if(!drag)return
 const {i,before,moved,edge,text}=drag;drag=null
 if(text){
  if(moved){checkpoint(before);draw();save()}
  else{
   const t=P.titles[i]
   if(t){panel('inspector');if(pos<t.start||pos>=t.end)seek(t.start);timeline();showInspector()}
  }
  return
 }
 if(!moved)return
 checkpoint(before)
 if(!edge){
   const to=indexAt(positionOf(e));P.clips.splice(to,0,...P.clips.splice(i,1));selected=to;pos=at(to)
 }
 draw();save()
})
function split(alt=false){
 if(layer==='pip')return Tracks.splitPip()
 const cutPos=typeof Beats!=='undefined'?Beats.snapTime(pos,P.beats?.times,scale,alt,$('#snapPip')?.getAttribute('aria-pressed')==='true'):pos
 const i=indexAt(cutPos),c=P.clips[i],t=c?Retime.source(c,cutPos-at(i)):0
 if(!c||t<c.start+.07||t>c.end-.07)return say('Đặt vạch phát vào giữa đoạn muốn tách.')
 if(!Cuts.canSplit(P.clips,i,cutPos))return say('Đặt vạch phát ngoài phần chuyển cảnh để tách.')
 update(()=>{P.clips.splice(i,1,Retime.part(c,c.start,t),{...Retime.part(c,t,c.end),enter:undefined});layer='video';selected=i+1;pos=at(i+1)})
}
function remove(){
 if(layer==='pip')return Tracks.drop()
 if(layer==='music'){update(()=>{P.music=null;layer='video'});return}
 if(layer==='text'){update(()=>{P.titles.splice(selected,1);layer='video';selected=0});return}
 if(!video())return
 update(()=>{P.clips.splice(selected,1);pos=at(selected);if(!P.clips.length)P.titles=[]})
}
function copy(){
 if(layer==='pip')return Tracks.copy()
 if(layer==='text'){const t=structuredClone(P.titles[selected]);update(()=>{selected=P.titles.length;P.titles.push({...t,y:Math.max(5,t.y-12)})});return}
 if(!video()||layer!=='video')return
 update(()=>{P.clips.splice(selected+1,0,structuredClone(P.clips[selected]));selected++;pos=at(selected)})
}
function applyLook(n){
 if(!video()||layer!=='video')return say('Chọn một đoạn video trước.')
 const [,light,contrast,sat]=looks[n]
 update(()=>Object.assign(video(),{light,contrast,sat}))
}
async function automate(mode){
 if(mode==='whisper')return CapUI.whisperDialog()
 if(mode==='beats')return CapUI.beatCutDialog()
 const c=video()
 if(!c||layer!=='video')return say('Chọn một đoạn video trên dòng thời gian.')
 const data=await monitor(await api('analyze',{mode,id:c.id,from:c.start,to:c.end}))
 let ranges=data.ranges
 if(mode==='high'){
  if(data.scores.length<4)throw Error('Chọn video dài ít nhất 4 giây.')
  const secs=Math.min(5,Math.max(2,Math.floor(data.scores.length/6))),pieces=Math.min(6,Math.max(1,Math.floor(data.scores.length/(secs*2))))
  const windows=data.scores.slice(0,-secs+1).map((_,i)=>({i,v:data.scores.slice(i,i+secs).reduce((a,b)=>a+b,0)})).sort((a,b)=>b.v-a.v)
  const picks=[]
  for(const w of windows){if(picks.every(s=>Math.abs(s-w.i)>secs))picks.push(w.i);if(picks.length>=pieces)break}
  ranges=picks.sort((a,b)=>a-b).map(i=>[c.start+i,c.start+i+secs])
 }
 if(ranges.length+P.clips.length-1>60)throw Error('Sau khi cắt sẽ có hơn 60 đoạn. Hãy chọn video ngắn hơn.')
 if(ranges.length===1&&Math.abs(ranges[0][1]-ranges[0][0]-c.end+c.start)<.06)return say('Không có khoảng lặng dài hơn 0,55 giây.')
 update(()=>{pos=at(selected);P.clips.splice(selected,1,...ranges.map(([start,end],k)=>({...Retime.part(c,start,end),enter:k?undefined:c.enter})))})
 say('Đã giữ '+ranges.length+' đoạn. Có thể hoàn tác bằng Ctrl+Z.'+(P.titles.length?' Kiểm tra lại thời gian chữ.':''))
}
async function promptEdit(){
 const s=$('#prompt').value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('đ','d')
 if(s.includes('lang'))return automate('silence')
 if(s.includes('nhip'))return automate('beats')
 if(s.includes('noi bat'))return automate('high')
 if(!video()||layer!=='video')return say('Chọn video trước.')
 const speed=s.match(/(\d+(?:[.,]\d+)?)\s*x/),vol=s.match(/(\d+)\s*%/)
 if(!speed&&!vol&&!/doc|ngang|vuong|dien anh|den trang|tat tieng|ruc ro/.test(s))return say('Thử lệnh “Video dọc, màu điện ảnh, tốc độ 1.5x”.')
 update(()=>{
  if(/doc/.test(s))P.ratio='9:16';else if(/ngang/.test(s))P.ratio='16:9';else if(s.includes('vuong'))P.ratio='1:1'
  const c=video(),idx=s.includes('dien anh')?2:s.includes('den trang')?3:s.includes('ruc ro')?1:0
  if(idx){const [,light,contrast,sat]=looks[idx];Object.assign(c,{light,contrast,sat})}
  if(speed){c.speed=limit(Number(speed[1].replace(',','.')),.5,2);delete c.ramp}
  if(vol)c.volume=limit(+vol[1]/100,0,1)
  if(s.includes('tat tieng'))c.volume=0
 })
 say('Đã áp dụng lệnh có sẵn cho đoạn chọn.')
}
async function projects(){
 pause();clearTimeout(saveTimer);if(!P.demo)save();await saving
 const list=(await api('init')).projects
 popup('Dự án trên máy','<div class="stack">'+btn('new','Dự án mới','plus','tint')+btn('demo','Mở dự án mẫu','film')+list.map(p=>'<button data-open="'+esc(p.id)+'" class="song">'+I('media',17)+'<span class="filename">'+esc(p.name)+'</span><span class="space"></span><small>'+new Date(p.at).toLocaleDateString('vi-VN')+'</small></button>').join('')+'</div>')
}
const folderInfo=()=>'<div class="row"><b>Thư mục xuất</b><div class="space"></div>'+btn('folder','Đổi thư mục','media','sub')+'</div>'+esc(info.folder)+'<p style="margin-bottom:0">Còn '+(info.free/1024).toFixed(2)+' GB'+(info.free<1500?' · Nên chọn ổ còn nhiều chỗ hơn.':'')+'</p>'
async function exportDialog(){
 pause();if(!P.clips.length)return say('Thêm video trước khi xuất.')
 info=await api('init')
 popup('Xuất video','<p>'+esc(P.name)+' · '+P.ratio+' · '+stamp(total())+'</p><label class="field">Độ phân giải<select id="res">'+opts([[720,'HD · 720p'],[1080,'Full HD · 1080p'],[2160,'4K · 2160p']],1080)+'</select></label><label class="field">Tốc độ khung hình<select id="fps">'+opts([24,25,30,60].map(n=>[n,n+' fps']),30)+'</select></label><label class="field">Chất lượng<select id="quality"><option value="normal">Tiêu chuẩn</option><option value="high">Cao</option></select></label><label class="field">Tăng độ nét khi nâng phân giải (CAS)<input id="superRes" type="checkbox"></label><label class="field">Tăng tốc Intel Quick Sync<input id="intel" type="checkbox" checked></label><div class="card" id="folderInfo">'+folderInfo()+'</div><p>MP4 · H.264 + AAC · Không watermark. Phóng hình bằng Lanczos (có thể bật thêm làm nét CAS thích ứng tương phản).</p>'+btn('render','Xuất MP4','export','primary block'))
}
function done(result,jid){
 popup('Đã xuất video', '<div class="card">'+esc(result.file)+'</div><p>'+result.w+' × '+result.h+' · '+round(result.total)+'s · '+(result.bytes/1048576).toFixed(1)+' MB</p><button class="primary block" data-reveal="'+jid+'">'+I('media')+'Mở thư mục</button>')
}
async function render(){
 const options={height:+$('#res').value,fps:+$('#fps').value,high:$('#quality').value==='high',superRes:!!$('#superRes')?.checked,intel:$('#intel').checked}
 if(P.music?.stream&&typeof MusicLib!=='undefined')await MusicLib.ensureCached()
 const j=await api('export',{project:P,options})
 done(await monitor(j),j.id)
}

async function montage(){
 if(!P.clips.length)throw Error('Hãy thêm video vào dự án.')
 const style=$('#styleAuto').value
 if(P.music?.stream&&typeof MusicLib!=='undefined')await MusicLib.ensureCached()
 const music=P.music||{id:'demo3',volume:.32}
 const beatRes=await monitor(await api('analyze',{mode:'beats',id:music.id,from:0,to:F[music.id].duration}))
 const {period,bpm,offset}=beatRes
 const recipe={
  dynamic:{beats:[4,2,2,4],secs:24,look:1,fade:0,zoom:.12},
  film:{beats:[8,6,6,4],secs:32,look:2,fade:.22,zoom:.055},
  calm:{beats:[8,8,12,8],secs:40,look:4,fade:.42,zoom:0}
 }[style]
 const [,light,contrast,sat]=looks[recipe.look],arr=[],sourceClips=P.clips
 let time=0
 const budget=Math.min(recipe.secs,total()*.86)
 if(budget<1)throw Error('Dùng ít nhất 2 giây video để dựng.')
 const used=sourceClips.map(()=>0)
 for(let j=0;j<60&&time<budget-.25;j++){
  const i=j%sourceClips.length,c=sourceClips[i]
  const desired=period*recipe.beats[arr.length%4]+(arr.length?0:offset)
  const remaining=duration(c)-used[i]
  if(remaining<.35)continue
  const d=Math.min(desired,remaining,budget-time)
  const skip=Math.max(0,Math.min((remaining-d)*.58,d*.62))
  const start=Retime.source(c,used[i]+skip)
  used[i]+=skip+d
  arr.push({...Retime.part(c,start,Math.min(c.end,Retime.source(c,used[i]))),enter:undefined,light,contrast,sat,zoom:arr.length%2?1+recipe.zoom:1,fade:Math.min(recipe.fade,d*.22),volume:Math.min(c.volume,.64)})
  time+=d
 }
 if(!arr.length)throw Error('Các đoạn đều quá ngắn để ghép.')
 update(()=>{P.clips=arr;P.music=music;P.beats=Beats.project({source:music.id,...beatRes},F[music.id].duration,Cuts.at(arr,arr.length),music.from||0);selected=0;layer='video';pos=0})
 panel();say('Bản dựng mới dùng điểm cắt thẳng. '+arr.length+' đoạn · '+round(total())+' giây · nhịp ước tính '+bpm+' BPM. Ctrl+Z để hoàn tác.'+(P.titles.length?' Kiểm tra lại chữ.':''))
}
async function backToStudio(send=false){
 pause();clearTimeout(saveTimer);await saving
 if(!P.demo)await api('save',{project:P})
 const q=new URLSearchParams(location.search),out=new URLSearchParams()
 if(q.has('back'))out.set('project',q.get('back'))
 if(send){
  if(!P.clips.length)throw Error('Cần ít nhất một đoạn trên V1.')
  if(P.music?.stream&&typeof MusicLib!=='undefined')await MusicLib.ensureCached()
  const job=await api('export',{project:P,options:{height:+$('#takeSize').value,fps:30,high:true,intel:false}})
  await monitor(job)
  const f=await api('take',{job:job.id})
  out.set('take',f.id)
  if(q.get('project')===P.id)for(const key of ['src','layer','index','at'])if(q.has(key))out.set(key,q.get(key))
 }
 location.assign('/?'+out)
}
function studioOptions(){
 pause()
 popup('Về Studio','<div class="stack"><p>Gửi kết quả có đầy đủ mốc, lớp phủ và hiệu ứng dưới dạng một đoạn MP4. Dự án Coach vẫn giữ các lớp riêng để bạn sửa sau.</p>'+
  '<label class="field">Độ phân giải<select id="takeSize"><option value="720">720p</option><option selected value="1080">1080p</option><option value="2160">4K</option></select></label>'+
  btn('takeStudio','Kết xuất và gửi sang Studio','export','primary block')+
  btn('returnStudio','Về Studio và giữ dự án Coach','media','block')+'</div>')
}
const commands={
 toStudio:studioOptions,takeStudio:()=>backToStudio(true),returnStudio:()=>backToStudio(false),
 effects:()=>EffectDesk.open(),clearFx:()=>EffectDesk.remove(),
 textFx:()=>TextUI.open(),clearTextFx:()=>TextUI.clear(),applyAllText:()=>TextUI.applyAll(),
 trackText:()=>TextUI.trackBox(),trackTextPerson:()=>TextUI.trackPerson(),clearTextTrack:()=>TextUI.clearTrack(),
 detectBeats:()=>CapUI.detectBeats(),subEditor:()=>CapUI.subEditor(),exportSRT:()=>CapUI.exportSRT(),
 montage,installModel:async()=>{
  const {model}=await monitor(await api('model'))
  info.model=model;showLibrary()
  say('Đã cài Whisper. Chọn đoạn có giọng nói rồi bấm tạo phụ đề.')
 },collapse:()=>panel(),properties:()=>panel(document.body.classList.contains('inspector')?'':'inspector'),
 play:toggle,undo:()=>history(true),redo:()=>history(false),split,copy,delete:remove,pick,projects,export:exportDialog,render,
 reset:()=>update(()=>{Object.assign(video(),neutral);for(const key of ['fx','camera','panX','panY','ox','oy','camEase','ramp','deflicker','sharpen','interp'])delete video()[key]}),
 prev:()=>focusVideo(Math.max(0,current-1)),next:()=>focusVideo(Math.max(0,Math.min(P.clips.length-1,current+1))),
 mute:()=>{muted=!muted;player.muted=muted;bgm.muted=muted;Tracks.render();$('#mute').innerHTML=I(muted?'mute':'sound')},
 full:()=>document.fullscreenElement?document.exitFullscreen():$('#monitor').requestFullscreen(),
 close:()=>modal.close(),cancel:()=>api('cancel',{job:liveJob}),title:()=>editTitle('Tiêu đề'),
 selectMusic:()=>{layer='music';showInspector();timeline()},
 demo:()=>{modal.close();openProject(fresh(true))},new:()=>{modal.close();openProject(fresh());$('#name').select()},
 subs:()=>{modal.close();if(!P.clips.length)return say('Hãy thêm video trước.');$('#srt').click()},
 upload:()=>{modal.close();$('#upload').click()},
 plus:()=>{$('#zoom').value=Number($('#zoom').value)+.5;timeline()},minus:()=>{$('#zoom').value=Number($('#zoom').value)-.5;timeline()},fit:()=>{$('#zoom').value=1;timeline()},
 folder:async()=>{const result=await api('folder');Object.assign(info,result);if($('#folderInfo'))$('#folderInfo').innerHTML=folderInfo()},
 proxy:async()=>{const id=video().id;F[id]=await monitor(await api('proxy',{id}));loaded=null;draw()},
 help:()=>popup('Cách sử dụng',btn('learn','Học dựng từng bước','book','block tint')+'<p>Để tách người, chọn đoạn trên dòng thời gian rồi bấm biểu tượng chân dung màu tím. Kéo vạch trắng để so sánh. Nút Khôi phục nền gốc nằm trong Hình ảnh.</p><p><b>Nhập tệp</b> đọc video trực tiếp từ ổ đĩa. Kéo thả sẽ lưu một bản sao trong thư mục data. Đừng di chuyển tệp gốc khi đang dựng.</p><p>Nhập video mới trong dự án mẫu sẽ mở dự án riêng. Nhấn vào hình thu nhỏ để thêm một đoạn. Kéo đoạn để sắp xếp, kéo mép xanh để cắt. Nếu hình không hiện, chọn Đoạn cắt → Tạo bản xem 720p.</p><p>Chữ gắn với thời gian của dự án. Kiểm tra lại chữ sau khi rút ngắn hoặc đổi thứ tự video.</p><div class="card">T · Chuyển cảnh giữa hai đoạn<br>L · Thêm ảnh hoặc video lên lớp phủ<br>K · Đặt hoặc bỏ mốc trên V1 hay lớp phủ<br>Cuộn chuột · Phóng to / thu nhỏ hình V1 trên trình xem<br>R · Vẽ đường cong tốc độ cho V1<br>E · Hiệu ứng video<br>Space · Phát hoặc tạm dừng<br>S · Tách tại vạch phát<br>← / → · Lùi hoặc tiến 1/30 giây<br>Delete · Xóa mục chọn<br>Ctrl+Z / Y · Hoàn tác hoặc làm lại<br>Ctrl+D · Nhân đôi đoạn</div><p>Video xuất được kiểm tra và lưu trên máy. Giữ cửa sổ máy chủ mở cho tới khi xong.</p>'),
 silence:()=>automate('silence'),high:()=>automate('high'),beats:()=>automate('beats'),whisper:()=>automate('whisper'),prompt:promptEdit
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button')
 if(!b)return
 const a=b.dataset
 try{
  if(a.act)await commands[a.act]?.()
  else if(a.tab){panel(document.body.classList.contains('library')&&tab===a.tab?'':'library');tab=a.tab;showLibrary();$('#library').scrollTop=0}
  else if(a.sub){sub=a.sub;showInspector()}
  else if(a.add){addMedia([F[a.add]]);panel()}
  else if(a.song)update(()=>{P.music={id:a.song,volume:.4};layer='music'})
  else if(a.title!=null&&(!b.closest('#textTrack')||e.detail===0)){panel('inspector');pause();selected=+a.title;layer='text';seek(P.titles[selected].start);timeline();showInspector()}
  else if(a.look!=null)applyLook(+a.look)
  else if(a.clip!=null&&e.detail===0)focusVideo(+a.clip)
  else if(a.open){const p=await api('open',{id:a.open});modal.close();openProject(p)}
  else if(a.reveal)await api('reveal',{job:a.reveal})
 }catch(err){problem(err)}
})
$('#screen').addEventListener('click',e=>{if(!e.target.closest('button,[data-tid],#textGizmo,#v1Gizmo')&&!(typeof TextUI!=='undefined'&&TextUI.busy())&&!(typeof Primary!=='undefined'&&Primary.busy())){if(document.body.matches('.library,.inspector'))panel();else toggle()}})
$('#name').onchange=e=>{const n=e.target.value.trim()||'Dự án mới';if(n!==P.name)update(()=>P.name=n)}
$('#name').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('#ratio').onchange=e=>update(()=>P.ratio=e.target.value)
$('#zoom').oninput=e=>{e.target.style.setProperty('--pct',(e.target.value-1)*100/9+'%');timeline()}
function target(){return layer==='pip'?Tracks.selectedOverlay():layer==='music'?P.music:layer==='text'?P.titles[selected]:video()}
$('#inspector').addEventListener('input',e=>{
 const v=e.target,k=v.dataset.key,t=target()
 if(layer==='pip'&&v.id==='keyScrub')return Tracks.scrub(v.valueAsNumber)
 if(layer==='pip'&&t?.locked)return
 if(layer==='text'&&TextUI.onInput(e))return
 if(!t||!k&&!['textValue','color'].includes(v.id))return
 if(!rangeBefore){rangeBefore=structuredClone(P);pause()}
 if(k){
  const unit=v.dataset.unit,val=round(+v.value/(unit==='%'?100:1))
  if(layer==='pip'&&Motion.properties.includes(k))Tracks.setPose(t,{[k]:val})
  else if(layer==='video'&&['zoom','panX','panY','ox','oy'].includes(k))Primary.setPose(t,{[k]:val})
  else t[k]=val
  v.style.setProperty('--pct',((+v.value-v.min)/(v.max-v.min)*100)+'%');v.nextElementSibling.textContent=v.value+unit
 }else if(v.id==='textValue')t.text=v.value
 else if(v.id==='color')t.color=v.value
 stylePlayer();if(P.music)bgm.volume=P.music.volume
 trackPosition()
})
$('#inspector').addEventListener('change',e=>{
 const v=e.target,t=target()
 if(!t||layer==='pip'&&t.locked)return
 if(rangeBefore){
  checkpoint(rangeBefore);rangeBefore=null
  if(v.id==='textValue'||v.id==='color'){timeline();if(tab==='text')showLibrary();$('button[data-act="undo"]').disabled=false;save();return}
  draw();save();return
 }
 if(layer==='pip'&&v.dataset.motion)return Tracks.configure(v)
 if(layer==='pip'&&v.dataset.piptime)return Tracks.adjust(v.dataset.piptime,v.valueAsNumber)
 if(layer==='text'&&TextUI.onChange(e))return
 if(v.id==='toggleBeats')return CapUI.toggleBeats(v.checked)
 if(v.id==='musicDuck'&&P.music)return update(()=>{P.music.duck=v.value})
 if(v.id==='musicNorm'&&P.music)return update(()=>{P.music.norm=v.checked})
 if(v.id==='clipDenoise'&&layer==='video'&&video())return update(()=>{video().denoise=v.checked})
 if(v.id==='clipEnhance'&&layer==='video'&&video())return update(()=>{video().enhance=v.checked})
 if(v.id==='clipInterp'&&layer==='video'&&video())return update(()=>{video().interp=v.value})
 if(v.id==='fit')update(()=>t.fit=v.value)
 else if(v.id==='box')update(()=>t.box=v.checked)
 else if(v.dataset.time){
  const max=layer==='text'?total():F[t.id].duration,key=v.dataset.time
  update(()=>{
   t[key]=key==='start'?limit(+v.value,0,t.end-.08):limit(+v.value,t.start+.08,max)
   pos=layer==='text'?t.start:at(selected)
  })
 }
})
$('#srt').onchange=async e=>{try{if(e.target.files[0])parseSubs(await e.target.files[0].text())}catch(err){problem(err)}e.target.value=''}
$('#upload').onchange=e=>upload([...e.target.files]).catch(problem).finally(()=>e.target.value='')
document.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))document.body.classList.add('drop')})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drop')})
document.addEventListener('drop',e=>{
 e.preventDefault();document.body.classList.remove('drop')
 if(!modal.open&&e.dataTransfer.files.length)upload([...e.dataTransfer.files]).catch(problem)
})
document.addEventListener('keydown',e=>{
 if(modal.open||!P||e.target.matches('input:not([type=range]),textarea,select'))return
 const k=e.key.toLowerCase()
 let fn
 if(e.ctrlKey||e.metaKey)fn={z:e.shiftKey?commands.redo:commands.undo,y:commands.redo,d:copy,s:save}[k]
 else fn={k:Primary.mark,r:Primary.ramp,t:commands.transitions,l:commands.overlay,e:commands.effects,' ':toggle,s:()=>split(e.altKey),delete:remove,arrowleft:()=>{pause();seek(pos-1/30)},arrowright:()=>{pause();seek(pos+1/30)}}[k]
 if(fn){e.preventDefault();fn()}
})
async function init(){
 $$('[data-i]').forEach(el=>el.innerHTML=I(el.dataset.i,el.dataset.i==='down'||el.dataset.i==='edit'?14:18))
 $('#play').innerHTML=I('play',23)
 info=await api('init')
 for(const f of info.files)F[f.id]=f
 const requested=new URLSearchParams(location.search).get("project")
 const last=info.projects.find(p=>p.id===requested)||info.projects.find(p=>!p.name.startsWith('Thực hành · '))||info.projects[0]
 openProject(last?await api('open',{id:last.id}):fresh(true))
 const resize=new ResizeObserver(()=>{frameSize();timeline()})
 resize.observe($('#screen'));resize.observe($('#scroll'))
 document.addEventListener('fullscreenchange',frameSize)
 if(info.job){const r=await monitor(info.job);if(r?.w&&r?.file)done(r,info.job.id);else if(r?.file)say('Đã xử lý xong. Kiểm tra thư mục xuất.')}
 window.dispatchEvent(new Event('vietcut-ready'))
}
window.addEventListener('DOMContentLoaded',()=>init().catch(problem),{once:true})
