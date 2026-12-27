'use strict'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const FX=window.VietCutFX,CV=window.VietCutCanvas,AUD=window.VietCutAudio
let token=$('meta[name="vietcut"]').content
const player=$('#player'),playerB=$('#playerB'),stage=$('#stage'),bgm=$('#bgm'),modal=$('#modal')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const limit=(v,l,h)=>Math.max(l,Math.min(h,v)),round=t=>Math.round(t*1000)/1000
const pad=n=>String(n).padStart(2,'0')
const stamp=(t,d=true)=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+(d?'.'+Math.floor((t+.00001)*10)%10:'')
const duration=c=>(c.end-c.start)/(c.speed||1)
const layout=()=>FX.computeTimeline(P?.clips||[],30)
const at=i=>{const l=layout();return l.items[i]?l.items[i].start:l.total}
const endAt=i=>{const l=layout();return l.items[i]?l.items[i].end:l.total}
const total=()=>layout().total
const source=id=>'/file/'+encodeURIComponent(id),thumb=id=>'/thumb/'+encodeURIComponent(id)
const neutral={lutId:"",lutMix:1,mask:"none",maskSize:.94,speed:1,volume:1,sat:1,light:1,contrast:1,temp:0,tint:0,zoom:1,fade:0,fit:'cover',fx:'none',fxIntensity:.65,fxSpeed:1,fxStack:[],anim:'none',animDur:.7,trans:'none',transDur:.5,afx:'none'}
const clip=id=>({id,start:0,end:F[id].duration,...structuredClone(neutral)})
let P,F={},info,selected=0,layer='video',tab='media',sub='image',textSub='style',fxCat='all',pos=0,current=-1,playing=false,muted=false
let undo=[],redo=[],saving=Promise.resolve(),notifyTimer,frameReq,scale=1,liveJob,rangeBefore,loaded,loadedB,drag,saveTimer
const waves=new Map()
const makeAudio=(id,atPos=0,loop=false)=>{
 const sfx=FX.SFX_MAP[id],f=F[id]
 const dur=sfx?sfx.duration:(f?.duration||10)
 return {id,name:sfx?sfx.name:(f?.name||'Âm thanh'),at:round(atPos),start:0,end:dur,speed:1,volume:sfx?.85:.45,fadeIn:0,fadeOut:0,afx:'none',loop,lane:0}
}
const fresh=(demo=false)=>({
 name:demo?'Hồ lúc hoàng hôn':'Dự án mới',id:crypto.randomUUID(),demo,ratio:'16:9',
 clips:demo?['demo0','demo1','demo2'].map(clip):[],
 music:demo?{id:'demo3',volume:.45}:null,
 audios:demo?[makeAudio('demo3',0,true)]:[],
 titles:[],overlays:[]
})
const btn=(act,label,icon='',cls='')=>'<button data-act="'+act+'" '+(icon==='x'?'aria-label="Đóng"':'')+' class="'+cls+'">'+(icon?I(icon,17):'')+label+'</button>'
const card=(title,html)=>'<div class="part"><h3>'+title+'</h3>'+html+'</div>'
const head=(title,more='')=>'<div class="heading">'+title+'<div class="row">'+more+btn('collapse','','x','flat compact')+'</div></div>'
function panel(which){document.body.classList.remove('inspector','library');if(which)document.body.classList.add(which)}

const opts=(values,v)=>values.map(([key,label])=>'<option value="'+key+'" '+(key==v?'selected':'')+'>'+label+'</option>').join('')
const isVideo=()=>layer==='video'||layer==='overlay'
const video=()=>layer==='overlay'?P.overlays[selected]:P.clips[limit(selected,0,P.clips.length-1)]
const audioClip=()=>P.audios?.[limit(selected,0,(P.audios?.length||1)-1)]
const srcDuration=id=>FX.SFX_MAP[id]?FX.SFX_MAP[id].duration:(F[id]?.duration||10)
function ensureProject(p){
 if(!Array.isArray(p.overlays))p.overlays=[]
 if(!Array.isArray(p.titles))p.titles=[]
 if(!Array.isArray(p.audios)){
  p.audios=[]
  if(p.music?.id&&F[p.music.id])p.audios.push({...makeAudio(p.music.id,0,true),volume:p.music.volume??.45,afx:p.music.afx||'none'})
 }
 for(const c of p.clips||[]){
  if(!Array.isArray(c.fxStack))c.fxStack=FX.normalizeFxStack(c)
 }
 return p
}
function syncLegacyMusic(){
 const bg=P.audios.find(a=>!FX.SFX_MAP[a.id])
 P.music=bg?{id:bg.id,volume:bg.volume,afx:bg.afx}:null
}
function say(msg){
 clearTimeout(notifyTimer);$('#notice').textContent=msg;$('#notice').style.display='block';notifyTimer=setTimeout(()=>$('#notice').style.display='none',4300)
}
function popup(title,content,close=true){
 modal.innerHTML='<div class="row"><h2>'+esc(title)+'</h2>'+(close?btn('close','','x','flat'):'')+'</div>'+content
 if(!modal.open)modal.showModal()
}
function problem(e){popup('VietCut', '<p>'+esc(e.message||e)+'</p>'+btn('close','Đã hiểu','','block'))}
async function api(call,body={},file=null){
 const request=()=>fetch('/api/'+call,{method:'POST',headers:{'X-VietCut':token},body:file||JSON.stringify(body)})
 let r
 try{r=await request()}catch{throw Error('Mất kết nối VietCut. Mở Mo-VietCut.cmd từ đúng thư mục, giữ cửa sổ máy chủ đang chạy rồi thử lại.')}
 if(r.status===403){
  const home=await fetch('/',{cache:'no-store'})
  const fr=(await home.text()).match(/name="vietcut" content="([a-f0-9]{44})"/)
  if(fr){token=fr[1];r=await request()}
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
 syncLegacyMusic()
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
function update(fn){pause();checkpoint();fn();syncLegacyMusic();draw();save()}
function history(back){
 const from=back?undo:redo,to=back?redo:undo
 if(!from.length)return
 pause();to.push(P);P=ensureProject(from.pop());layer='video';selected=0;draw();save()
}
function openProject(p){
 pause();folded.clear();compactRows=false;$('#zoom').value=1;$('#scroll').scrollTop=0;$('#scroll').scrollLeft=0;
 P=ensureProject(p);pos=0;selected=0;layer='video';tab='media';sub='image';undo=[];redo=[];current=-1;loaded=null;loadedB=null
 draw();refreshSaved(P.demo?'Dự án mẫu':'Đã lưu')
 window.VietCutManager?.preload(api,P).then(()=>{if(P===p)renderStage()}).catch(e=>say(e.message))
}
let insertion='append'
function chooseInsertion(mode){
 insertion=mode
 for(const b of $$('[data-insert]')){
  b.classList.toggle('chosen',b.dataset.insert===mode)
  b.setAttribute('aria-pressed',String(b.dataset.insert===mode))
 }
}
function newRow(items){
 const used=FX.layerRows(items).lanes
 return used.length?Math.max(...used)+1:0
}
function insertOverlay(original,time,row=newRow(P.overlays),duplicate=false){
 const c=structuredClone(original)
 const start=round(limit(time,0,Math.max(0,total()-.05)))
 const occupied=FX.layerRows(P.overlays).rows
 while(occupied[row]?.some(t=>start<t.to&&start+duration(c)>t.from))row++
 const corner=[[.95,.92],[.05,.92],[.95,.08],[.05,.08]][row%4]
 Object.assign(c,{at:start,row,trans:'none',
  size:c.size??.34,x:corner[0],y:corner[1],opacity:c.opacity??1})
 if(duplicate)c.volume=0
 P.overlays.push(c)
 selected=P.overlays.length-1;layer='overlay';pos=c.at;sub='image'
}
function cloneBelow(){
 if(!video()||!isVideo())return
 const start=layer==='video'?at(selected):video().at
 update(()=>insertOverlay(video(),start,undefined,true))
 revealSelection()
}
function addMedia(items,drop={}){
 if(!items.length)return
 for(const f of items)F[f.id]=f
 const mode=drop.mode||insertion,anchor=drop.time??pos
 let audioRow=drop.kind==='audio'?drop.row:layer==='audio'?FX.layerRows(P.audios).lanes[selected]:0
 let notice='',videoRow=drop.kind==='overlay'?drop.row:undefined
 const prepared=items.map(f=>({f,asVideo:f.video&&!drop.sound}))
 if(!P.clips.length)prepared.sort((a,b)=>Number(b.asVideo)-Number(a.asVideo))
 update(()=>{
  for(const {f,asVideo} of prepared){
   if(asVideo){
    if(!P.clips.length||mode==='append'){
     selected=P.clips.length;P.clips.push(clip(f.id));pos=at(selected);layer='video'
    }else{
     insertOverlay(clip(f.id),anchor,videoRow)
     if(videoRow!=null)videoRow++
    }
    tab='media'
   }else{
    if(P.audios.length>=40){notice='Tối đa 40 đoạn âm thanh.';break}
    let t=anchor,row=audioRow??0
    if(mode==='append'){
     const line=FX.layerRows(P.audios).rows[row]||[]
     t=Math.max(0,...line.map(item=>item.to))
     if(!Number.isFinite(t)||total()&&t>=total()-.02){
      row=newRow(P.audios);t=anchor
      notice='Hàng âm thanh đã đầy hoặc đang lặp. Đã đặt vào hàng mới tại vạch phát.'
     }
    }else if(drop.row==null){row=newRow(P.audios)}
    const a=makeAudio(f.id,total()?limit(t,0,Math.max(0,total()-.05)):t,false)
    a.row=row;P.audios.push(a);audioRow=row
    layer='audio';selected=P.audios.length-1;tab='music';pos=a.at
   }
  }
 })
 revealSelection()
 if(notice)say(notice)
}
async function pick(){
 pause();say('Chọn tệp trên máy trong cửa sổ Windows.')
 try{
  const {added,errors}=await api('pick')
  if(added.length){addMedia(added);panel()}
  if(errors.length)throw Error(errors.join('\n'))
 }catch(e){popup('Nhập vào thư mục VietCut','<p>Không mở được tệp bằng hộp thoại Windows. Có thể chọn bản sao để nhập, hoặc kéo thả tệp vào trang.</p><p>'+esc(e.message)+'</p>'+btn('upload','Chọn bản sao','plus','primary block'))}
}
async function upload(files,drop={}){
 pause();const added=[]
 try{
  for(const file of files){
   say('Đang chép '+file.name)
   added.push(await api('upload?name='+encodeURIComponent(file.name),{},file))
  }
 }finally{addMedia(added,drop)}
}
function addTitlePreset(optsObj={}){
 if(!P.clips.length)return say('Thêm video trước khi chèn chữ.')
 if(P.titles.length>=400)return say('Đã có 400 dòng chữ.')
 const a=limit(pos,0,Math.max(0,total()-.4))
 const end=Math.min(a+3,total())
 const style=optsObj.style||'stroke'
 const defAcc=FX.TEXT_STYLE_MAP[style]?.defAccent||'#000000'
 const item=FX.normalizeTitle({
  start:a,end,text:optsObj.text||'Tiêu đề nổi bật',size:optsObj.size||7,color:optsObj.color||'#ffffff',
  accent:optsObj.accent||defAcc,x:50,y:optsObj.y??(optsObj.shape==='circle'?48:optsObj.shape==='arcUp'?26:78),
  style,shape:optsObj.shape||'flat',curve:optsObj.curve||62,inAnim:optsObj.inAnim||'pop',outAnim:optsObj.outAnim||'fade',inDur:.45,outDur:.35,rot:0
 })
 update(()=>{P.titles.push(item);layer='text';selected=P.titles.length-1;tab='text';textSub='style'})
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
  const start=offset+toSec(m[1])/speed,end=Math.min(max,offset+toSec(m[2])/speed)
  const text=lines.slice(i+1).join('\n').replace(/<[^>]*>/g,'').trim().slice(0,320)
  if(start>=0&&start<end&&text)arr.push(FX.normalizeTitle({start,end,text,x:50,y:87,size:4.8,style:'box',color:'#ffffff'}))
 }
 if(!arr.length)throw Error('Không tìm thấy phụ đề hợp lệ trong khoảng đã chọn.')
 if(arr.length+P.titles.length>400)throw Error('Tối đa 400 dòng chữ mỗi dự án.')
 update(()=>{selected=P.titles.length;layer='text';tab='text';P.titles.push(...arr);pos=arr[0].start})
}
const filter=c=>'brightness('+(c.light??1)+') contrast('+(c.contrast??1)+') saturate('+(c.sat??1)+')'
const fxThumbStyle={
 none:'',shake:'transform:scale(1.1) rotate(-1.5deg)',rgb:'filter:contrast(1.15) saturate(1.45)',
 glitch:'filter:contrast(1.3) hue-rotate(-14deg) saturate(1.4)',bloom:'filter:brightness(1.22) contrast(.92) blur(1px)',
 flash:'filter:brightness(1.45) contrast(1.08)',blackflash:'filter:brightness(.55) contrast(1.3)',
 vhs:'filter:sepia(.32) contrast(1.1) saturate(.78)',film:'filter:sepia(.28) contrast(1.12) brightness(.95)',
 neon:'filter:contrast(1.6) saturate(2.1) hue-rotate(18deg) brightness(.85)',vignette:'filter:brightness(.82) contrast(1.2)',
 mirror:'transform:scaleX(-1)',split3:'filter:contrast(1.12)',cinema:'border-top:7px solid #000;border-bottom:7px solid #000',
 blur:'filter:blur(2.5px)'
}
const textStyleCss={
 classic:'color:#fff;text-shadow:2px 2px 3px #000',
 box:'color:#fff;background:#000b;padding:2px 8px;border-radius:5px',
 stroke:'color:#fff;-webkit-text-stroke:1.5px #000;text-shadow:0 0 2px #000',
 neon:'color:#fff;text-shadow:0 0 8px #00f5d4,0 0 16px #00f5d4',
 gold:'background:linear-gradient(#fff3b0,#f4a261,#b5651d);-webkit-background-clip:text;color:transparent',
 comic:'color:#fff;text-shadow:3px 3px 0 #ff2e63,-1px -1px 0 #000',
 highlight:'color:#101318;background:#5eebc2;padding:2px 8px;border-radius:5px',
 karaoke:'background:linear-gradient(90deg,#ffe66d 55%,#fff 55%);-webkit-background-clip:text;color:transparent'
}
function showLibrary(){
 const categories=[['media','Tư liệu','media'],['music','Âm thanh','music'],['text','Văn bản','text'],['fx','Hiệu ứng','fx'],['trans','Chuyển cảnh','trans'],['color','Bộ lọc','color'],['auto','Tự động','magic']]
 $('#nav').innerHTML=categories.map(([key,name,icon])=>'<button data-tab="'+key+'" class="'+(key===tab?'active':'')+'">'+I(icon,20)+name+'</button>').join('')+btn('properties','Chỉnh','adjust','compact')
 const files=Object.values(F),videos=files.filter(f=>f.video).reverse().sort((a,b)=>Number(a.demo)-Number(b.demo)),songs=files.filter(f=>!f.video)
 const pickButton=btn('pick','Nhập tệp','plus','import block')+'<div class="hint">Kéo ảnh hoặc video vào V1 để nối đuôi, thả bên dưới để xếp lớp.</div>'
 const tiles=vids=>'<div class="mediaGrid">'+vids.map(f=>'<button class="tile" draggable="false" data-add="'+f.id+'" title="Thêm '+esc(f.name)+'"><div class="thumb"><img draggable="false" src="'+thumb(f.id)+'" alt=""><i>'+I('plus',14)+'</i><span>'+stamp(f.duration,false)+'</span></div><span class="filename">'+esc(f.name)+'</span></button>').join('')+'</div>'
 const soundFiles=(tab==='music'?files.filter(f=>f.audio):songs).map(f=>'<button class="song" draggable="true" title="Thêm âm thanh theo chế độ đã chọn" data-song="'+f.id+'">'+I('music',16)+'<span class="filename">'+esc(f.name)+'</span><span class="space"></span><small>'+stamp(f.duration,false)+'</small>'+I('plus',15)+'</button>').join('')
 const curClip=video(),curThumb=thumb(curClip?.id||'demo0')
 let out=''
 if(tab==='media'){
  out=head('Tư liệu', '<span class="dim">'+files.length+' tệp</span>')+pickButton
  if(videos.some(v=>!v.demo))out+='<div class="libraryHead">Ảnh và video của bạn</div>'+tiles(videos.filter(v=>!v.demo))
  out+='<div class="libraryHead">Ảnh và video mẫu '+I('grid',15)+'</div>'+tiles(['demo0','demo1','demo2','demo4'].map(id=>F[id]).filter(Boolean))+'<div class="libraryHead">Âm thanh</div>'+soundFiles
 }else if(tab==='music'){
  const activeAfx=layer==='audio'?(audioClip()?.afx||'none'):(curClip?.afx||'none')
  out=head('Âm thanh & SFX','<span class="dim">'+P.audios.length+' lớp</span>')+pickButton+
   '<div class="libraryHead">Âm thanh · Bấm để nghe thử</div>'+
   FX.SFX_PRESETS.map(s=>'<button class="sfxBtn" draggable="true" data-sfx="'+s.id+'" title="Nghe thử '+esc(s.name)+'"><span class="sfxDot" style="background:'+s.color+'"></span><span class="filename">'+s.name+'</span><span class="space"></span><small>'+s.duration+'s</small>'+I('plus',14)+'</button>').join('')+
   '<div class="libraryHead">Hiệu ứng âm thanh (Audio FX)</div>'+
   '<div class="fxGrid">'+FX.AUDIO_FX.map(a=>'<button class="fxCard '+(activeAfx===a.id?'active':'')+'" data-afx="'+a.id+'"><span class="fxName">'+a.name+'</span><span class="fxSub">'+esc(a.capcut)+'</span></button>').join('')+'</div>'+
   '<div class="libraryHead">Nhạc & tệp âm thanh (xếp chồng)</div>'+soundFiles
 }else if(tab==='text'){
  const curT=layer==='text'&&P.titles[selected]?FX.normalizeTitle(P.titles[selected]):null
  out=head('Văn bản & Chữ vòng','<span class="dim">'+P.titles.length+' lớp</span>')+
   '<div class="stack">'+btn('title','Thêm chữ thẳng','text','tint')+
   '<div class="row" style="gap:6px">'+btn('titleArc','Chữ vòng cung','','sub block')+btn('titleCircle','Chữ vòng tròn','','sub block')+'</div>'+
   '<div class="row" style="gap:6px">'+btn('subs','SRT / VTT','captions','block')+btn('whisper','Phụ đề AI','wave','block')+'</div></div>'+
   '<div class="libraryHead">Phong cách Hoa chữ (WordArt)</div>'+
   '<div class="fxGrid">'+FX.TEXT_STYLES.map(s=>'<button class="fxCard '+(curT?.style===s.id?'active':'')+'" data-tstyle="'+s.id+'"><div class="tPrev"><span style="'+(textStyleCss[s.id]||'')+'">Aa</span></div><span class="fxName">'+s.name+'</span><span class="fxSub">'+esc(s.capcut)+'</span></button>').join('')+'</div>'+
   '<div class="libraryHead">Dáng chữ & Chữ vòng</div>'+
   '<div class="chips">'+FX.TEXT_SHAPES.map(sh=>'<button data-tshape="'+sh.id+'" class="'+(curT?.shape===sh.id?'active':'')+'">'+sh.name+'</button>').join('')+'</div>'+
   '<div class="libraryHead">Các lớp chữ xếp chồng ('+P.titles.length+')</div>'+
   P.titles.map((t,i)=>'<button data-title-pick="'+i+'" class="song"><small>'+stamp(t.start,false)+'</small><span class="filename">'+esc(t.text)+'</span>'+(t.shape&&t.shape!=='flat'?'<span class="fxBadge">'+(FX.TEXT_SHAPE_MAP[t.shape]?.name||'')+'</span>':'')+'</button>').join('')
 }else if(tab==='fx'){
  const cats=[['all','Tất cả'],['season','Lễ hội'],['trend','Xu hướng'],['light','Ánh sáng'],['retro','Cổ điển'],['frame','Khung']]
  const stack=curClip?FX.normalizeFxStack(curClip):[]
  const activeAnim=curClip?.anim||'none'
  const list=FX.EFFECTS.filter(e=>fxCat==='all'||e.id==='none'||e.cat===fxCat)
  out=head('Hiệu ứng','<span class="dim">Xếp chồng '+stack.length+'/4</span>')+
   btn('manager','Mở kho hiệu ứng','fx','tint block')+
   '<div class="chips">'+cats.map(([k,l])=>'<button data-fxcat="'+k+'" class="'+(fxCat===k?'active':'')+'">'+l+'</button>').join('')+'</div>'+
   '<div class="fxGrid">'+list.map(e=>{
    const idx=stack.findIndex(x=>x.id===e.id),on=e.id==='none'?!stack.length:idx>=0
    return '<button class="fxCard '+(on?'active':'')+'" data-fx="'+e.id+'"><div class="fxPrev"><img alt="" src="'+curThumb+'" style="'+(fxThumbStyle[e.id]||'')+'">'+(idx>=0?'<span class="stackNum">'+(idx+1)+'</span>':'')+(e.badge?'<b>'+e.badge+'</b>':'')+'</div><span class="fxName">'+e.name+'</span><span class="fxSub">'+esc(e.capcut)+'</span></button>'
   }).join('')+'</div>'+
   '<p style="margin-top:8px">Bấm thẻ để xem thử. Chọn Áp dụng để lưu vào đoạn đang chọn.</p>'+
   '<div class="libraryHead">Hiệu ứng động (Vào / Chuyển động)</div>'+
   '<div class="fxGrid">'+FX.ANIMATIONS.map(a=>'<button class="fxCard '+(activeAnim===a.id?'active':'')+'" data-anim="'+a.id+'"><span class="fxName">'+a.name+'</span><span class="fxSub">'+esc(a.capcut)+'</span></button>').join('')+'</div>'
 }else if(tab==='trans'){
  const idx=Math.min(selected,Math.max(0,P.clips.length-2))
  const c=P.clips[idx],hasPair=P.clips.length>=2
  const activeTr=c?.trans||'none'
  out=head('Chuyển cảnh',hasPair?'<span class="dim">Đoạn '+(idx+1)+' → '+(idx+2)+'</span>':'')+
   (hasPair?
    '<div class="fxGrid">'+FX.TRANSITIONS.map(t=>'<button class="fxCard '+(activeTr===t.id?'active':'')+'" data-trans="'+t.id+'"><span class="fxName">'+t.name+'</span><span class="fxSub">'+esc(t.capcut)+'</span></button>').join('')+'</div>'+
    '<div class="part" style="margin-top:14px">'+btn('applyAllTrans','Thử trên mọi điểm nối','trans','tint block')+'<p style="margin-top:9px">Nhấn biểu tượng giữa hai đoạn trên dòng thời gian để chọn nhanh điểm nối.</p></div>'
    :'<p style="margin-top:12px">Cần ít nhất 2 đoạn video trên dòng thời gian để thêm chuyển cảnh.</p>')
 }else if(tab==='color'){
  out=head('Bộ lọc')+btn('lut','LUT màu · Nhập & xem thử','color','tint block')+'<div class="looks">'+FX.LOOKS.map((lk,i)=>'<button class="tile" data-look="'+i+'"><div class="thumb"><img alt="" src="'+curThumb+'" style="filter:'+filter(lk)+'"></div><span class="filename">'+lk.name+'</span></button>').join('')+'</div><p style="margin-top:14px">Chọn một đoạn video rồi chọn màu. Tinh chỉnh nhiệt độ màu và sắc thái ở bảng bên phải.</p>'
 }else out=head('Dựng tự động')+'<div class="quick"><h3>'+I('magic',16)+'VietCut Director</h3><p>Xem điểm cắt theo hình ảnh, âm thanh và phong cách của bạn.</p>'+btn('director','Phân tích điểm cắt','split','primary block')+btn('memory','Bộ nhớ phong cách','','flat block')+'</div>'+ '<div class="quick"><h3>'+I('magic',16)+'Dựng một chạm</h3><p>Lấy các đoạn ngắn, phối màu, hiệu ứng động và chuyển cảnh theo nhịp. Có thể hoàn tác.</p><select id="styleAuto"><option value="dynamic">Sôi động</option><option value="film">Điện ảnh</option><option value="calm">Nhẹ nhàng</option></select>'+btn('montage','Dựng bản nháp','play','primary block')+'</div><div class="stack">'+btn('silence','Bỏ khoảng lặng','wave','auto')+btn('high','Chọn đoạn nổi bật','magic','auto')+btn('beats','Cắt theo nhịp nhạc','music','auto')+btn('whisper','Phụ đề tiếng Việt','captions','auto')+'</div><p style="margin:12px 0">Cắt nhịp dùng toàn bộ dòng thời gian và nhạc nền. Các công cụ khác xử lý đoạn video đang chọn.</p>'+card('Lệnh nhanh','<div class="stack"><textarea id="prompt" rows="3" placeholder="Ví dụ: Video dọc, glitch, chớp trắng, chữ vòng neon, giọng vang"></textarea>'+btn('prompt','Áp dụng','magic','tint')+btn('suggestAI','Gợi ý AI trên máy','magic','sub')+'<p>Hỗ trợ video (glitch, vhs, rung, neon, bloom...), chữ (chữ vòng, vòng tròn, karaoke, neon), âm thanh (vang, robot, điện thoại, bass, lofi, 8d).</p></div>')
 $('#library').innerHTML=out
}
function slider(label,key,val,min,max,step=1,suffix='%',extra=''){
 let v=round(val*(suffix==='%'?100:1))
 return '<label class="slider"><span>'+label+'</span><input type="range" data-key="'+key+'" data-unit="'+suffix+'" '+extra+' value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'" style="--pct:'+((v-min)/(max-min)*100)+'%"><output>'+v+suffix+'</output></label>'
}
const seconds=(label,key,n)=>'<label class="field">'+label+' (s)<input data-time="'+key+'" type="number" step="0.001" min="0" value="'+round(n)+'"></label>'
function showInspector(){
 const c=video(),tRaw=P.titles[selected],aRaw=audioClip()
 let out=head('Thuộc tính',c&&isVideo()?'<button title="Khôi phục thông số đoạn" data-act="reset" class="flat">'+I('reset',16)+'</button>':'')
 if(layer==='audio'&&aRaw){
  const a=FX.normalizeAudioItem(aRaw,srcDuration(aRaw.id)),isSfx=!!FX.SFX_MAP[a.id]
  out+=card(isSfx?'Hiệu ứng SFX':'Đoạn âm thanh','<div class="filename" style="margin-bottom:8px">'+esc(a.name)+' · '+round(a.dur)+'s</div>'+
   '<label class="field">Hiệu ứng âm<select id="afxSelect">'+opts(FX.AUDIO_FX.map(x=>[x.id,x.name]),a.afx)+'</select></label>'+
   slider('Âm lượng','volume',a.volume,0,200)+
   slider('Tốc độ','speed',a.speed,.5,2,.05,'×')+
   slider('Mờ vào','fadeIn',a.fadeIn,0,3,.1,'s')+
   slider('Mờ ra','fadeOut',a.fadeOut,0,3,.1,'s')+
   '<label class="field">Lặp đến hết video<input type="checkbox" id="audioLoop" '+(a.loop?'checked':'')+'></label>'+
   (isSfx?btn('testSfx','Nghe thử SFX','sound','tint block'):''))+
   card('Vị trí & Cắt đoạn',seconds('Đặt tại','at',a.at)+(!a.loop?seconds('Cắt đầu','start',a.start)+seconds('Cắt cuối','end',a.end):''))+
   '<div class="row" style="margin-top:12px">'+btn('copy','Nhân đôi','copy','sub block')+btn('delete','Xóa','trash','block')+'</div>'
 }else if(layer==='text'&&tRaw){
  const t=FX.normalizeTitle(tRaw),shDef=FX.TEXT_SHAPE_MAP[t.shape]
  out+='<div class="choice">'+[['style','Kiểu chữ'],['anim','Vào / Ra'],['time','Thời gian']].map(([k,l])=>'<button data-tsub="'+k+'" class="'+(textSub===k?'active':'')+'">'+l+'</button>').join('')+'</div>'
  if(textSub==='style'){
   out+='<div class="part" style="border:none"><textarea id="textValue" rows="2" maxlength="320" placeholder="Nhập chữ…">'+esc(t.text)+'</textarea>'+
    '<label class="field">Hoa chữ<select id="tStyle">'+opts(FX.TEXT_STYLES.map(s=>[s.id,s.name]),t.style)+'</select></label>'+
    '<label class="field">Dáng chữ<select id="tShape">'+opts(FX.TEXT_SHAPES.map(s=>[s.id,s.name]),t.shape)+'</select></label>'+
    (shDef?.hasCurve?slider('Độ cong / sóng','curve',t.curve,15,100,1,''):'')+
    slider('Cỡ chữ','size',t.size,2,14,.2,'')+
    slider('Vị trí ngang','x',t.x,0,100,1,'')+
    slider('Vị trí dọc','y',t.y,5,95,1,'')+
    slider('Góc xoay','rot',t.rot,-45,45,1,'°')+
    '<label class="field">Màu chữ<input id="color" type="color" value="'+t.color+'"></label>'+
    '<label class="field">Màu nhấn / viền<input id="accent" type="color" value="'+t.accent+'"></label></div>'
  }else if(textSub==='anim'){
   out+=card('Hiệu ứng VÀO','<label class="field" style="margin-top:0">Kiểu vào<select id="tInAnim">'+opts(FX.TEXT_IN.map(a=>[a.id,a.name]),t.inAnim)+'</select></label>'+(t.inAnim!=='none'?slider('Thời lượng vào','inDur',t.inDur,.15,1.5,.05,'s'):''))+
    card('Hiệu ứng RA','<label class="field" style="margin-top:0">Kiểu ra<select id="tOutAnim">'+opts(FX.TEXT_OUT.map(a=>[a.id,a.name]),t.outAnim)+'</select></label>'+(t.outAnim!=='none'?slider('Thời lượng ra','outDur',t.outDur,.15,1.5,.05,'s'):''))+
    btn('previewTitle','Xem hiệu ứng chữ','play','tint block')
  }else{
   out+=card('Thời gian & Lớp',seconds('Bắt đầu','start',t.start)+seconds('Kết thúc','end',t.end)+'<p>Kéo trực tiếp đoạn chữ hoặc mép xanh trên dòng thời gian để xếp chồng nhiều lớp.</p>')+
    '<div class="row" style="margin-top:12px">'+btn('copy','Nhân đôi lớp','copy','sub block')+btn('delete','Xóa chữ','trash','block')+'</div>'
  }
 }else if(c){
  if(layer!=='overlay')layer='video'
  const f=F[c.id],nf=FX.normalizeClipFx(c)
  out+='<div class="choice">'+[['image','Hình'],['fx','Hiệu ứng'],['clip','Đoạn'],['audio','Tiếng']].map(([k,l])=>'<button data-sub="'+k+'" class="'+(sub===k?'active':'')+'">'+l+'</button>').join('')+'</div>'
  if(sub==='image'){
   if(layer==='overlay'){
    out+=card('Video phụ',seconds('Đặt tại','at',c.at)+slider('Kích thước','size',c.size,10,100)+
     slider('Ngang','x',c.x,0,100)+slider('Dọc','y',c.y,0,100)+slider('Độ đậm','opacity',c.opacity,0,100))
   }else out+='<div style="margin-top:10px">'+btn('cloneBelow','Chép xuống lớp dưới','copy','tint block')+'</div>'
   out+='<div class="part"><label class="field" style="margin-top:0">Khung hình<select id="fit">'+opts([['cover','Lấp đầy'],['contain','Vừa khung']],c.fit)+'</select></label>'+slider('Phóng to','zoom',c.zoom,100,200)+'</div>'+card('Màu sắc',slider('Độ sáng','light',c.light,50,150)+slider('Tương phản','contrast',c.contrast,50,150)+slider('Bão hòa','sat',c.sat,0,200)+slider('Ấm / Lạnh','temp',nf.temp,-100,100)+slider('Sắc thái','tint',nf.tint,-100,100))+card('Mờ đầu / cuối',slider('Mờ vào / ra','fade',c.fade,0,2,.1,'s'))
  }else if(sub==='fx'){
   const animDef=FX.ANIM_MAP[nf.anim],hasNext=layer==='video'&&selected<P.clips.length-1
   const stackHtml=nf.fxStack.length?nf.fxStack.map((item,idx)=>{
    const def=FX.FX_MAP[item.id]
    return '<div class="stackItem"><div class="row"><span>'+(idx+1)+'. '+def.name+'</span><button class="flat" data-rmfx="'+idx+'" title="Gỡ hiệu ứng">'+I('x',14)+'</button></div>'+
     (!['mirror','split3'].includes(item.id)?slider('Cường độ','stackInt',item.intensity,10,100,1,'%','data-fxi="'+idx+'"'):'')+
     (def.hasSpeed?slider('Tốc độ','stackSpd',item.speed,.25,2.5,.05,'×','data-fxi="'+idx+'"'):'')+'</div>'
   }).join(''):'<p style="margin-bottom:8px">Chưa gắn hiệu ứng. Chọn ở mục Hiệu ứng bên trái để xếp chồng tối đa 4 lớp.</p>'
   out+=btn('manager','Kho hiệu ứng','fx','tint block')+
    '<div class="part">'+btn('lut',nf.lutId?'LUT · '+esc(info.luts?.find(x=>x.id===nf.lutId)?.name||'Thiếu tệp'):'Thêm LUT màu','color','sub block')+
    (nf.lutId?slider('Cường độ LUT','lutMix',nf.lutMix,0,100):'')+
    btn('mask','Mặt nạ · '+(nf.mask==='none'?'Chọn hình':FX.MASKS.find(m=>m.id===nf.mask).name),'fx','sub block')+
    (nf.mask!=='none'?slider('Kích thước','maskSize',nf.maskSize,20,160):'')+'</div>'+
    card('Xếp chồng hiệu ứng ('+nf.fxStack.length+'/4)',stackHtml+'<label class="field">Xem thử<select id="fxAdd"><option value="">+ Chọn hiệu ứng…</option>'+opts(FX.EFFECTS.filter(e=>e.id!=='none').map(e=>[e.id,e.name]),'')+'</select></label>')+
    card('Hiệu ứng động','<label class="field" style="margin-top:0">Chuyển động<select id="animSelect">'+opts(FX.ANIMATIONS.map(a=>[a.id,a.name]),nf.anim)+'</select></label>'+(animDef.hasDur?slider('Thời lượng','animDur',nf.animDur,.2,2.5,.05,'s'):''))+
    (hasNext?card('Chuyển cảnh (→ đoạn '+(selected+2)+')','<label class="field" style="margin-top:0">Kiểu chuyển<select id="transSelect">'+opts(FX.TRANSITIONS.map(x=>[x.id,x.name]),nf.trans)+'</select></label>'+(nf.trans!=='none'?slider('Thời lượng','transDur',nf.transDur,.15,1.5,.05,'s')+btn('previewSeam','Xem điểm chuyển','trans','tint block'):'')):'')
  }else if(sub==='clip')out+=card(esc(f.name),'<p>'+f.width+' × '+f.height+' · '+esc(f.codec)+' · '+round(f.duration)+'s</p>'+seconds('Điểm vào','start',c.start)+seconds('Điểm ra','end',c.end)+slider('Tốc độ','speed',c.speed,.5,2,.05,'×')+'<p>Thời lượng sau cắt · '+round(duration(c))+'s</p>')+btn('proxy',f.proxy?'Tạo lại bản xem 720p':'Tạo bản xem 720p','video','block')+'<p style="margin-top:8px">Bản nhẹ giúp xem mượt hơn. Khi xuất, VietCut vẫn dùng tệp gốc.</p>'
  else out+=f.audio?card('Tiếng gốc & Hiệu ứng giọng','<label class="field" style="margin-top:0">Hiệu ứng âm<select id="clipAfx">'+opts(FX.AUDIO_FX.map(x=>[x.id,x.name]),nf.afx)+'</select></label>'+slider('Âm lượng','volume',c.volume,0,100)+btn('silence','Bỏ khoảng lặng','wave','block')):'<p style="margin-top:18px">Đoạn này không có tiếng gốc. Bạn có thể thêm nhạc nền hoặc SFX trong mục Âm thanh.</p>'
 }else out+='<p>Chọn một đoạn trên dòng thời gian để chỉnh sửa.</p>'
 $('#inspector').innerHTML=out
}
function frameSize(){
 const [a,b]=P.ratio.split(':').map(Number),r=a/b,el=$('#screen'),w=Math.min(el.clientWidth,el.clientHeight*r),h=w/r
 Object.assign($('#frame').style,{width:w+'px',height:h+'px'})
 const dpr=Math.min(window.devicePixelRatio||1,2),maxEdge=960
 let cw=Math.max(2,Math.round(w*dpr)),ch=Math.max(2,Math.round(h*dpr))
 if(Math.max(cw,ch)>maxEdge){const k=maxEdge/Math.max(cw,ch);cw=Math.max(2,Math.round(cw*k));ch=Math.max(2,Math.round(ch*k))}
 if(stage.width!==cw||stage.height!==ch){stage.width=cw;stage.height=ch}
 renderStage()
}
function sceneAt(t,project=P,tl=layout()){
 const l=tl,items=l.items
 if(!items.length)return null
 for(let i=0;i<items.length-1;i++){
  const ov=items[i].overlap
  if(ov>0){
   const ovStart=items[i+1].start,ovEnd=items[i].end
   if(t>=ovStart&&t<ovEnd-.00001){
    return {overlap:ov,idx:i,clipA:project.clips[i],localA:t-items[i].start,durA:items[i].dur,idxB:i+1,clipB:project.clips[i+1],localB:t-items[i+1].start,durB:items[i+1].dur,trans:project.clips[i].trans,progress:limit((t-ovStart)/ov,0,1)}
   }
  }
 }
 let idx=items.findIndex((it,i)=>t<it.end-.00001||i===items.length-1)
 if(idx<0)idx=items.length-1
 return {idx,clipA:project.clips[idx],localA:Math.max(0,t-items[idx].start),durA:items[idx].dur,idxB:-1,clipB:null,localB:0,durB:0,trans:'none',progress:0}
}
function indexAt(t){return sceneAt(t)?.idx??-1}
// Separate muted decoders keep the main monitor and the transition player intact.
const layerPlayers=new Map()
function syncLayerPlayers(){
 const active=[],live=new Set()
 const {lanes}=FX.layerRows(P.overlays)
 P.overlays.forEach((clip,i)=>{
  const local=pos-clip.at,dur=duration(clip)
  if(local<0||local>=dur||pos>=total())return
  live.add(clip)
  let vid=layerPlayers.get(clip)
  if(!vid){
   vid=document.createElement('video')
   vid.muted=true;vid.playsInline=true;vid.preload='auto'
   vid.src=source(clip.id)+(F[clip.id]?.proxy?'?proxy=1':'')
   vid.onloadeddata=vid.onseeked=()=>{if(!playing&&layerPlayers.has(clip))renderStage()}
   layerPlayers.set(clip,vid)
  }
  const time=clip.start+local*clip.speed
  vid.playbackRate=clip.speed
  if(Math.abs(vid.currentTime-time)>(playing?.12:.002)&&!vid.seeking)vid.currentTime=time
  if(playing&&vid.paused&&!vid.ended)vid.play().catch(()=>{})
  if(!playing&&!vid.paused)vid.pause()
  active.push({vid,clip,local,dur,row:lanes[i]})
 })
 for(const [clip,el] of layerPlayers)if(!live.has(clip)){
  el.pause();el.onloadeddata=el.onseeked=null;el.removeAttribute('src');el.load();layerPlayers.delete(clip)
 }
 return active.sort((a,b)=>a.row-b.row)
}
function renderStage(sc=sceneAt(pos)){
 if(!stage||!CV)return
 const overlays=syncLayerPlayers()
 if(!sc||!sc.clipA){CV.renderFrame(stage,null);return}
 CV.renderFrame(stage,{...sc,vidA:player,vidB:playerB,titles:P.titles,pos,overlays})
}
function stylePlayer(){
 const c=P.clips[current];if(!c)return
 player.playbackRate=c.speed
 if(AUD&&playing)AUD.setMediaFx(player,c.afx,muted?0:limit(c.volume,0,2))
 else player.volume=limit(c.volume,0,1)
 renderStage()
}
function trackPosition(){
 $('#needle').style.left=$('#pointer').style.left=(scale*pos)+'px';$('#now').textContent=precise(pos)
}
function playError(e){
 if(e.name==='AbortError')return
 pause()
 say('Hãy kiểm tra cửa sổ máy chủ. Trong Kho hiệu ứng, bấm Xem nhẹ hoặc vào Đoạn để tạo bản xem 720p.')
}
function syncAudio(){
 if(bgm&&!bgm.paused)bgm.pause()
 if(AUD){
  const voices=P.overlays.filter(c=>F[c.id]?.audio&&c.volume>0)
  AUD.syncTracks(P.audios.concat(voices),pos,playing,muted,source,srcDuration,total())
 }
}
function loadSecondary(c,localT,resume){
 if(!c){playerB.pause();return}
 const src=source(c.id)+(F[c.id]?.proxy?'?proxy=1':'')
 if(loadedB!==src){loadedB=src;playerB.src=src}
 playerB.playbackRate=c.speed
 const targetT=limit(c.start+localT*c.speed,c.start,Math.max(c.start,c.end-.001))
 if(!resume||Math.abs(playerB.currentTime-targetT)>.22)playerB.currentTime=targetT
 if(resume){if(playerB.paused)playerB.play().catch(()=>{})}
 else playerB.pause()
}
function seek(t,resume=false){
 pos=limit(t,0,total())
 const sc=sceneAt(pos)
 current=sc?sc.idx:-1
 const c=sc?.clipA
 $('#empty').hidden=!!c;stage.hidden=!c
 if(c){
  const src=source(c.id)+(F[c.id]?.proxy?'?proxy=1':'')
  if(loaded!==src){loaded=src;player.src=src}
  player.playbackRate=c.speed;player.muted=muted
  const volA=sc.clipB?limit(c.volume*(1-sc.progress),0,1):limit(c.volume,0,1)
  if(AUD&&resume)AUD.setMediaFx(player,c.afx,muted?0:volA)
  else player.volume=volA
  player.currentTime=limit(c.start+sc.localA*c.speed,c.start,Math.max(c.start,c.end-.001))
  if(sc.clipB){
   playerB.muted=muted
   const volB=sc.clipB.volume*sc.progress
   if(AUD&&resume)AUD.setMediaFx(playerB,sc.clipB.afx,muted?0:volB)
   else playerB.volume=limit(volB,0,1)
   loadSecondary(sc.clipB,sc.localB,resume)
  }else{
   playerB.pause();playerB.muted=true
   const next=P.clips[current+1]
   if(next&&c.trans&&c.trans!=='none')loadSecondary(next,0,false)
  }
  if(resume&&player.paused)player.play().catch(playError)
 }else{player.removeAttribute('src');playerB.removeAttribute('src');loaded=null;loadedB=null}
 syncAudio();trackPosition();renderStage(sc)
}
function pause(){
 for(const el of layerPlayers.values())el.pause()
 playing=false;cancelAnimationFrame(frameReq);player.pause();playerB.pause();bgm.pause();AUD?.stopAll();$('#play').innerHTML=I('play',23)
}
function tick(){
 if(!playing)return
 const c=P.clips[current];if(!c)return pause()
 if(!player.seeking&&player.readyState>=2||player.ended){
  pos=limit(at(current)+(player.currentTime-c.start)/c.speed,at(current),endAt(current))
  if(player.ended||player.currentTime>=c.end-.016){
   if(current===P.clips.length-1){pause();pos=total();trackPosition();renderStage();return}
   seek(endAt(current),true)
  }else{
   const sc=sceneAt(pos)
   if(sc?.clipB){
    const volA=limit(c.volume*(1-sc.progress),0,1)
    if(AUD)AUD.setMediaFx(player,c.afx,muted?0:volA)
    else player.volume=volA
    playerB.muted=muted
    const volB=sc.clipB.volume*sc.progress
    if(AUD)AUD.setMediaFx(playerB,sc.clipB.afx,muted?0:volB)
    else playerB.volume=limit(volB,0,1)
    loadSecondary(sc.clipB,sc.localB,true)
   }else{
    if(!playerB.paused)playerB.pause()
    if(AUD)AUD.setMediaFx(player,c.afx,muted?0:limit(c.volume,0,2))
    else player.volume=limit(c.volume,0,1)
    const next=P.clips[current+1]
    if(next&&c.trans&&c.trans!=='none'&&endAt(current)-pos<.9){
     const srcB=source(next.id)+(F[next.id]?.proxy?'?proxy=1':'')
     if(loadedB!==srcB)loadSecondary(next,0,false)
    }
   }
   trackPosition();renderStage(sc);syncAudio()
  }
  const el=$('#scroll'),x=pos*scale
  if(x>el.scrollLeft+el.clientWidth-16||x<el.scrollLeft)el.scrollLeft=Math.max(0,x-32)
 }
 frameReq=requestAnimationFrame(tick)
}
function toggle(){
 if(playing)return pause()
 if(!P.clips.length)return say('Nhập một video để phát.')
 AUD?.ensureCtx()
 playing=true;$('#play').innerHTML=I('pause',23);seek(pos>=total()-.04?0:pos,true);frameReq=requestAnimationFrame(tick)
}

player.addEventListener('loadeddata',()=>renderStage())
player.addEventListener('seeked',()=>renderStage())
playerB.addEventListener('loadeddata',()=>renderStage())
playerB.addEventListener('seeked',()=>renderStage())

function wave(id,spanDur,color='#54c8ab',item){
 let samples
 if(FX.SFX_MAP[id])samples=AUD?AUD.getSfxWave(id):[]
 else{
  if(!waves.has(id)){
   waves.set(id,[])
   api('wave',{id}).then(data=>{waves.set(id,data);timeline()}).catch(()=>{})
  }
  samples=waves.get(id)
 }
 const n=Math.min(1200,Math.max(16,Math.ceil(scale*spanDur/3)))
 if(!samples.length)return ''
 const d=srcDuration(id)
 let path=''
 for(let i=0;i<n;i++){
  const t=i/n*spanDur*(item?.speed||1)
  const sample=item?item.start+(item.loop?t%(item.end-item.start):t):t
  const h=Math.max(1,samples[limit(Math.floor(sample/d*samples.length),0,samples.length-1)]*.46)
  path+='M'+(i+.5)+' '+(50-h)+'v'+2*h
 }
 return '<svg class="wave" viewBox="0 0 '+n+' 100" preserveAspectRatio="none"><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width=".68"/></svg>'
}
// Zoom changes the view only. Preserve the frame at the playhead or mouse.
const folded=new Set()
let compactRows=false,rulerRange=null
const precise=t=>{
 const ms=Math.round(Math.max(0,t)*1000)
 return stamp(ms/1000,false)+'.'+String(ms%1000).padStart(3,'0')
}
const viewWidth=()=>Math.max(100,$('#scroll').clientWidth-32)
function dialFor(px){return FX.timeScale(total()||15,viewWidth(),1).dialFor(px)}
function setZoom(value,mouseX){
 const sc=$('#scroll'),offset=sc.scrollLeft||0
 const x=mouseX==null?null:limit(mouseX-$('#strip').getBoundingClientRect().left-offset,0,viewWidth())
 const cursor=pos*scale-offset
 const target=x==null?pos:(x+offset)/scale
 const anchor=x??(cursor>=0&&cursor<=viewWidth()?cursor:viewWidth()/2)
 $('#zoom').value=limit(value,1,101)
 timeline()
 sc.scrollLeft=value<=1?0:Math.max(0,target*scale-anchor)
 paintRuler(true)
}
function zoomBy(direction,mouseX){
 setZoom(dialFor(scale*Math.pow(1.6,direction)),mouseX)
}
function paintRuler(force=false){
 if(!P)return
 const len=total()||15,el=$('#scroll'),left=el.scrollLeft||0,view=viewWidth()
 if(!force&&rulerRange&&left>=rulerRange[0]&&left<=rulerRange[1])return
 rulerRange=[left-view/2,left+view/2]
 const step=[1/30,2/30,.1,.2,.5,1,2,5,10,15,30,60,120,300,600,1200,3600,7200,14400].find(v=>v*scale>=80)||86400
 const minor=step<=.2?1/30:step/5
 const start=Math.max(0,Math.floor((left-view)/scale/step))
 const end=Math.min(Math.floor(len/step+1e-6),Math.ceil((left+view*2)/scale/step))
 let ticks=''
 for(let i=start;i<=end;i++){
  const t=i*step
  if(i&&t*scale>len*scale-36)break
  ticks+='<span style="left:'+t*scale+'px">'+(step<1?precise(t):stamp(t,false))+'</span>'
 }
 $('#ruler').style.setProperty('--step',minor*scale+'px')
 $('#ruler').innerHTML=ticks
}
$('#scroll').addEventListener('scroll',()=>{
 $('#legend').scrollTop=$('#scroll').scrollTop
 paintRuler()
},{passive:true})
$('#scroll').addEventListener('wheel',e=>{
 if(!P||(!e.ctrlKey&&!e.metaKey))return
 e.preventDefault();if(!drag)zoomBy(e.deltaY<0?1:-1,e.clientX)
},{passive:false})
$('#legend').addEventListener('wheel',e=>{
 if(e.ctrlKey||e.metaKey)return
 e.preventDefault();$('#scroll').scrollTop+=e.deltaY
},{passive:false})
function toggleRow(key){
 if(folded.has(key))folded.delete(key);else folded.add(key)
 timeline()
}
function revealSelection(){
 const sc=$('#scroll')
 if(!sc.querySelector)return
 const el=sc.querySelector('.segment.active')
 if(!el)return
 const body=sc.getBoundingClientRect(),rect=el.getBoundingClientRect()
 if(layer!=='video'){
  const top=$('#fixed').getBoundingClientRect().bottom
  if(rect.top<top)sc.scrollTop-=top-rect.top
  if(rect.bottom>body.top+sc.clientHeight)sc.scrollTop+=rect.bottom-body.top-sc.clientHeight+2
 }
 if(rect.left<body.left||rect.left>body.right-24)sc.scrollLeft=Math.max(0,pos*scale-viewWidth()*.22)
}
function handles(key,active){
 return active?'<b class="handle left" data-'+key+'="start"></b><b class="handle right" data-'+key+'="end"></b>':''
}
function filmSegment(c,i,from,dur,secondary){
 const active=layer===(secondary?'overlay':'video')&&i===selected
 const label=esc(F[c.id]?.name||'Video')+' · '+round(dur)+'s'
 const fx=FX.normalizeClipFx(c)
 const count=fx.fxStack.length+(fx.anim!=='none'?1:0)+(fx.lutId?1:0)+(fx.mask!=='none'?1:0)
 return '<button data-'+(secondary?'overlay':'clip')+'="'+i+'" class="segment '+(active?'active':'')+
  '" style="left:'+from*scale+'px;width:'+Math.max(2,dur*scale)+'px" title="'+label+'"><div class="tag">'+I('video',13)+
  '<span class="filename">'+label+'</span>'+(count?'<span class="fxBadge">'+count+' FX</span>':'')+
  '</div><div class="frames" style="background-image:url('+thumb(c.id)+');filter:'+filter(c)+'"></div>'+handles('trim',active)+'</button>'
}
function timeline(){
 if(!P)return
 const dial=+$('#zoom').value,l=layout(),len=l.total||15
 scale=FX.timeScale(len,viewWidth(),dial).px
 $('#strip').style.width=len*scale+'px'
 $('#zoom').style.setProperty('--pct',(dial-1)+'%')
 $('#zoom').title='Khung nhìn '+round(viewWidth()/scale)+' giây · Ctrl + lăn chuột'
 $('#oneSecond').className='flat'+(Math.abs(viewWidth()/scale-1)<.01?' near':'')
 $('#duration').textContent=stamp(l.total)
 $('#compactRows').innerHTML=I('down',15)+'<span>'+(compactRows?'Mở rộng':'Thu gọn')+'</span>'
 $('#compactRows').title=compactRows?'Mở rộng hàng phụ':'Thu gọn hàng phụ'
 paintRuler(true)
 let legend='<div class="fixedLabels"><div class="scaleRead">'+(viewWidth()/scale<.999?Math.round(1000*viewWidth()/scale)+' ms':round(viewWidth()/scale)+' s')+'</div>'+
  '<div class="mainName"><strong>V1</strong><span>Video chính</span></div></div>'
 function row(kind,index,name,height,content){
  const key=kind+index,small=compactRows!==folded.has(key)
  const h=small?23:height
  const attrs=' data-kind="'+kind+'" data-row="'+index+'" style="height:'+h+'px"'
  const title=(small?'Mở rộng ':'Thu gọn ')+name
  legend+='<button class="rowLabel '+kind+(small?' folded':'')+'" data-fold="'+key+'" aria-expanded="'+(!small)+'" title="'+title+'"'+attrs+'>'+
   I('down',13)+'<strong>'+({audio:'A',overlay:'V',text:'T',fx:'FX'}[kind])+(index+(kind==='overlay'?2:1))+'</strong><span>'+name+'</span></button>'
  return '<div class="trackRow '+(small?'folded':'')+'"'+attrs+'>'+content(small)+'</div>'
 }
 let primary=P.clips.map((c,i)=>filmSegment(c,i,l.items[i].start,l.items[i].dur,false)).join('')
 for(let i=0;i<P.clips.length-1;i++){
  const it=l.items[i],next=l.items[i+1],on=it.overlap>0
  const name=on?FX.TRANS_MAP[P.clips[i].trans]?.name+' · '+round(it.overlap)+'s':'Thêm chuyển cảnh'
  primary+='<button class="seam '+(on?'on':'')+'" data-seam="'+i+'" style="left:'+(next.start+it.overlap/2)*scale+'px" title="'+esc(name)+'">'+I('trans',13)+'</button>'
 }
 $('#videoTrack').innerHTML=primary||btn('pick','Thêm ảnh hoặc video','plus','addLayer')
 const vo=FX.layerRows(P.overlays)
 if(!vo.rows.length&&P.clips.length)vo.rows.push([])
 $('#overlayTrack').innerHTML=vo.rows.map((items,k)=>row('overlay',k,'Lớp hình',items.length?52:32,()=>items.length?items.map(({i,from,to})=>
  from<len?filmSegment(P.overlays[i],i,from,Math.min(to,len)-from,true):'').join(''):'<button class="addLayer" data-act="pickBelow">＋ Thả ảnh hoặc video vào V2</button>')).join('')
 const audios=P.audios.map(a=>({...FX.normalizeAudioItem(a,srcDuration(a.id)),row:a.row}))
 const audioRows=FX.layerRows(audios).rows
 if(!audioRows.length)audioRows.push([])
 $('#musicTrack').innerHTML=audioRows.map((items,k)=>row('audio',k,items.length&&items.every(it=>FX.SFX_MAP[audios[it.i].id])?'SFX':'Âm thanh',48,small=>{
  if(!items.length)return '<button data-tab="music" class="addLayer">'+I('plus',13)+'Thêm âm thanh</button>'
  return items.map(({i,from,to})=>{
   const a=audios[i],span=Math.min(len,to)-from
   if(span<=0)return ''
   const active=layer==='audio'&&selected===i,isSfx=!!FX.SFX_MAP[a.id]
   const label=esc(a.name)+(a.loop?' · Lặp':'')
   return '<button data-audio="'+i+'" class="segment '+(isSfx?'sfx ':'')+(active?'active':'')+
    '" style="left:'+from*scale+'px;width:'+Math.max(2,span*scale)+'px" title="'+label+' · '+round(span)+'s">'+
    '<div class="tag">'+I('music',12)+'<span class="filename">'+label+'</span></div>'+
    (small?'':wave(a.id,span,isSfx?'#c4b5fd':'#54c8ab',a))+handles('atrim',active)+'</button>'
  }).join('')
 })).join('')
 const textRows=[]
 FX.packLanes(P.titles,t=>t.start,t=>t.end).lanes.forEach((lane,i)=>{
  P.titles[i].lane=lane
  ;(textRows[lane]??=[]).push(i)
 })
 if(!textRows.length)textRows.push([])
 $('#textTrack').innerHTML=textRows.map((items,k)=>row('text',k,'Chữ',32,()=>items.length?items.map(i=>{
  const t=P.titles[i],active=layer==='text'&&selected===i
  if(t.start>=len)return ''
  return '<button data-title="'+i+'" title="'+esc(t.text)+'" class="segment '+(active?'active':'')+'" style="left:'+t.start*scale+
   'px;width:'+Math.max(2,(Math.min(len,t.end)-t.start)*scale)+'px"><span class="filename">'+esc(t.text)+'</span>'+handles('ttrim',active)+'</button>'
 }).join(''):btn('title','Thêm chữ','plus','addLayer'))).join('')
 // Effect strips are links to the owner. Collapsing them never changes FX data.
 const effects=new Map()
 function collect(c,i,owner,track,start,dur){
  const nf=FX.normalizeClipFx(c)
  const names=nf.fxStack.map(x=>FX.FX_MAP[x.id].name)
  if(nf.lutId)names.push('LUT · '+(info?.luts?.find(x=>x.id===nf.lutId)?.name||'Màu'))
  if(nf.mask!=='none')names.push(FX.MASKS.find(m=>m.id===nf.mask).name)
  if(nf.anim!=='none')names.push(FX.ANIM_MAP[nf.anim].name)
  if(nf.afx!=='none')names.push(FX.AUDIO_FX_MAP[nf.afx].name)
  if(start>=len)return
  names.forEach((name,k)=>{
   const key=track+'-'+k
   if(!effects.has(key))effects.set(key,{track,html:''})
   effects.get(key).html+='<button class="segment effectBar" data-fxclip="'+i+'" data-owner="'+owner+
    '" title="'+esc(name)+' · V'+track+'" style="left:'+start*scale+'px;width:'+Math.max(2,Math.min(dur,len-start)*scale)+'px">'+esc(name)+'</button>'
  })
 }
 P.clips.forEach((c,i)=>collect(c,i,'video',1,l.items[i].start,l.items[i].dur))
 P.overlays.forEach((c,i)=>collect(c,i,'overlay',vo.lanes[i]+2,c.at,duration(c)))
 $('#effectTrack').innerHTML=[...effects.values()].map((o,k)=>row('fx',k,'V'+o.track,32,()=>o.html)).join('')
 $('#legend').innerHTML=legend
 $('#legend').scrollTop=$('#scroll').scrollTop
 trackPosition()
}
function draw(){
 const maxIdx=layer==='overlay'?P.overlays.length:layer==='text'?P.titles.length:layer==='audio'?P.audios.length:P.clips.length
 selected=limit(selected,0,Math.max(0,maxIdx-1))
 if(layer==='overlay'&&!P.overlays.length||layer==='text'&&!P.titles.length||layer==='audio'&&!P.audios.length)layer='video'
 $('#name').value=P.name;$('#name').style.width=limit(P.name.length*7.8+22,98,270)+'px'
 $('#ratio').value=P.ratio;$('#mute').innerHTML=I(muted?'mute':'sound')
 $('button[data-act="undo"]').disabled=!undo.length;$('button[data-act="redo"]').disabled=!redo.length
 $('button[data-act="export"]').disabled=!P.clips.length
 showLibrary();showInspector();frameSize();seek(pos);timeline()
}
function focusVideo(i,t=at(i)){
 pause();selected=i;layer='video';seek(t);timeline();showInspector();if(['color','fx','trans','music'].includes(tab))showLibrary()
}
function focusText(i){
 pause();selected=i;layer='text';seek(limit(P.titles[i].start+.15,0,total()));timeline();showInspector();if(tab==='text')showLibrary()
}
function focusOverlay(i,t=P.overlays[i].at){
 pause();selected=i;layer='overlay';seek(t);timeline();showInspector()
 if(['color','fx','music'].includes(tab))showLibrary()
}
function focusAudio(i){
 pause();selected=i;layer='audio';seek(limit(P.audios[i].at,0,total()));timeline();showInspector();if(tab==='music')showLibrary()
}
function snapTime(t,e){
 if(e.altKey)return t
 const frame=Math.round(t*30)/30
 return Math.abs(frame-t)<=Math.min(.005,6/scale)?frame:t
}
function positionOf(e){
 const t=(e.clientX-$('#strip').getBoundingClientRect().left)/scale
 return limit(snapTime(t,e),0,total())
}
function dropPoint(e){
 const row=document.elementFromPoint?.(e.clientX,e.clientY)?.closest('#strip [data-kind]')
 return row?.dataset
}
function showDrop(x,tip){
 const mark=$('#dropMark')
 mark.hidden=!tip
 if(tip){mark.style.left=x*scale+'px';mark.textContent=tip}
}
$('#strip').addEventListener('pointerdown',e=>{
 if(e.button!==0)return
 if(e.target.closest('[data-seam]'))return
 const bLayer=e.target.closest('[data-overlay]')
 const bClip=e.target.closest('[data-clip]')
 const bTitle=e.target.closest('[data-title]')
 const bAudio=e.target.closest('[data-audio]')
 if(bLayer){
  e.preventDefault();const i=+bLayer.dataset.overlay,edge=e.target.dataset.trim
  drag={kind:'overlay',i,x:e.clientX,edge,before:structuredClone(P),scale}
  focusOverlay(i,positionOf(e))
 }else if(bClip){
  e.preventDefault();const i=+bClip.dataset.clip,edge=e.target.dataset.trim
  drag={kind:'video',i,x:e.clientX,edge,before:structuredClone(P),scale}
  focusVideo(i,limit(positionOf(e),at(i),Math.max(at(i),endAt(i)-.001)))
 }else if(bTitle){
  e.preventDefault();const i=+bTitle.dataset.title,edge=e.target.dataset.ttrim
  drag={kind:'text',i,x:e.clientX,edge,before:structuredClone(P),scale}
  focusText(i);seek(positionOf(e))
 }else if(bAudio){
  e.preventDefault();const i=+bAudio.dataset.audio,edge=e.target.dataset.atrim
  drag={kind:'audio',i,x:e.clientX,edge,before:structuredClone(P),scale}
  focusAudio(i);seek(positionOf(e))
 }else if(!e.target.closest('button')){
  pause();drag={kind:'scrub'};seek(positionOf(e))
 }
 if(drag)drag.y=e.clientY
})
window.addEventListener('pointermove',e=>{
 if(!drag)return
 if(drag.kind==='scrub'){seek(positionOf(e));return}
 const dx=e.clientX-drag.x
 const dy=(e.clientY-drag.y)||0
 if(Math.abs(dx)<4&&Math.abs(dy)<6&&!drag.moved)return
 drag.moved=true
 const {kind,i,edge,before}=drag
 const item=kind==='video'?before.clips[i]:kind==='text'?before.titles[i]:kind==='audio'?before.audios[i]:before.overlays[i]
 const anchor=kind==='video'?FX.computeTimeline(before.clips).items[i][edge==='end'?'end':'start']:
  kind==='text'?item[edge||'start']:edge==='end'?(item.loop?total():Math.min(total(),item.at+duration(item))):item.at
 const dt=dx===0?0:snapTime(anchor+dx/drag.scale,e)-anchor
 if(kind==='video'){
  if(edge){
   const c=P.clips[i],orig=before.clips[i],v=orig[edge]+dt*c.speed
   c[edge]=edge==='start'?limit(v,0,c.end-.1):limit(v,c.start+.1,F[c.id].duration)
   seek(edge==='start'?at(i):endAt(i)-.04);timeline()
  }else{
   const node=$('[data-clip="'+i+'"]')
   const hit=dropPoint(e)
   drag.below=dy>6&&e.clientY>$('#videoTrack').getBoundingClientRect().bottom
   drag.row=hit?.kind==='overlay'?+hit.row:undefined
   drag.when=limit(at(i)+dt,0,Math.max(0,total()-.05))
   showDrop(drag.when,drag.below?'Chép xuống · '+precise(drag.when):'')
   if(node){node.style.transform='translateX('+dx+'px)';node.style.opacity=.76}
  }
 }else if(kind==='text'){
  const t=P.titles[i],orig=before.titles[i],dur=orig.end-orig.start,tot=total()
  if(edge==='start')t.start=round(limit(orig.start+dt,0,orig.end-.15))
  else if(edge==='end')t.end=round(limit(orig.end+dt,orig.start+.15,tot))
  else{
   const ns=round(limit(orig.start+dt,0,Math.max(0,tot-dur)))
   t.start=ns;t.end=round(Math.min(tot,ns+dur))
  }
  seek(limit(t.start+.12,0,tot));timeline()
 }else if(kind==='audio'||kind==='overlay'){
  const key=kind==='audio'?'audios':'overlays'
  const a=P[key][i],orig=before[key][i],maxD=srcDuration(a.id),tot=total()
  if(edge==='start'){
   const shift=limit(dt,-Math.min(orig.at,orig.loop?orig.at:orig.start/(orig.speed||1)),Math.max(0,(orig.end-orig.start)/(orig.speed||1)-.08))
   a.at=round(Math.max(0,orig.at+shift))
   if(!orig.loop)a.start=round(limit(orig.start+shift*(orig.speed||1),0,orig.end-.08))
  }else if(edge==='end'){
   if(kind==='audio')a.loop=false
   const shownEnd=orig.loop?tot-orig.at:Math.min(duration(orig),tot-orig.at)
   a.end=round(limit(orig.start+(shownEnd+dt)*(orig.speed||1),orig.start+.08,maxD))
  }else{
   a.at=round(limit(orig.at+dt,0,Math.max(0,tot-.05)))
   drag.promote=false
   if(Math.abs(dy)>6){
    const hit=dropPoint(e)
    if(kind==='overlay'&&hit?.kind==='main'&&dy<0){
     drag.promote=true;drag.row=undefined
     drag.insert=layout().items.filter(it=>it.start+it.dur/2<positionOf(e)).length
     showDrop(at(drag.insert),'Chèn lên V1')
    }else{
    drag.row=hit?.kind===kind?+hit.row:dy>0&&hit?newRow(before[key]):undefined
    showDrop(a.at,kind==='overlay'?'Chuyển lớp · '+precise(a.at):'')
    }
   }else{drag.row=undefined;showDrop()}
  }
  seek(edge==='end'?Math.min(tot,a.at+duration(a))-.03:a.at)
  timeline()
 }
})
window.addEventListener('pointerup',e=>{
 if(!drag)return
 const {kind,i,before,moved,edge,below,when,row,promote,insert}=drag;drag=null;showDrop()
 if(!moved)return
 checkpoint(before)
 if(kind==='video'&&!edge){
  if(below)insertOverlay(before.clips[i],when,row,true)
  else{
   const to=indexAt(positionOf(e));P.clips.splice(to,0,...P.clips.splice(i,1));selected=to;pos=at(to)
  }
 }else if(kind==='overlay'&&promote&&!edge){
  const c=P.overlays.splice(i,1)[0]
  for(const key of ['at','size','row','x','y','opacity'])delete c[key]
  P.clips.splice(insert,0,c);layer='video';selected=insert;pos=at(insert)
 }else if((kind==='overlay'||kind==='audio')&&!edge&&row!=null){
  const arr=kind==='overlay'?P.overlays:P.audios
  const active=arr[i]
  if(kind==='overlay'){
   const old=FX.layerRows(before.overlays).lanes
   // Swap overlapping items when two populated lanes are exchanged.
   for(const [j,c] of arr.entries())if(i!==j){
    c.row=old[j]
    if(old[j]===row&&active.at<c.at+duration(c)&&active.at+duration(active)>c.at)c.row=old[i]
   }
  }
  active.row=row
 }
 syncLegacyMusic();draw();save()
 if(promote||below||row!=null)revealSelection()
})
window.addEventListener('pointercancel',()=>{
 if(!drag)return
 const {before,moved}=drag
 drag=null;showDrop()
 if(before&&moved){P=before;draw()}
})
function split(){
 if(layer==='overlay'){
  const c=video(),cut=c.start+(pos-c.at)*c.speed
  if(cut<c.start+.04||cut>c.end-.04)return say('Đặt vạch phát vào giữa video phụ.')
  update(()=>{
   const row=FX.layerRows(P.overlays).lanes[selected]
   P.overlays.splice(selected,1,{...c,row,end:cut},{...structuredClone(c),row,at:pos,start:cut})
   selected++
  })
  return
 }
 if(layer==='text'&&P.titles[selected]){
  const t=P.titles[selected]
  if(pos<t.start+.12||pos>t.end-.12)return say('Đặt vạch phát vào giữa đoạn chữ muốn tách.')
  update(()=>{P.titles.splice(selected,1,{...t,end:round(pos)},{...t,start:round(pos)});selected++})
  return
 }
 if(layer==='audio'&&P.audios[selected]){
  const a=P.audios[selected],dur=(a.end-a.start)/(a.speed||1)
  const stop=a.loop?total():Math.min(a.at+dur,total())
  if(pos<a.at+.05||pos>stop-.05)return say('Đặt vạch phát vào giữa đoạn âm thanh muốn tách.')
  if(a.loop){
   // A loop can cross its own source boundary. Preserve each repeat and both cut edges.
   if(!(dur>0)||Math.ceil((stop-a.at)/dur)>41-P.audios.length)return say('Quá nhiều vòng lặp để tách. Tắt Lặp hoặc cắt ngắn dự án trước.')
   const row=FX.layerRows(P.audios).lanes[selected],parts=[]
   for(let start=a.at;start<stop-.00001;start+=dur){
    const end=Math.min(start+dur,stop),cuts=[start]
    if(pos>start+.00001&&pos<end-.00001)cuts.push(pos)
    cuts.push(end)
    for(let i=1;i<cuts.length;i++){
     const lo=cuts[i-1],hi=cuts[i]
     if((hi-lo)*(a.speed||1)<.0499)return say('Điểm cắt quá sát mép vòng lặp. Dịch vạch phát một chút.')
     parts.push({...a,at:lo,row,loop:false,start:a.start+(lo-start)*(a.speed||1),
      end:a.start+(hi-start)*(a.speed||1),fadeIn:lo===a.at?a.fadeIn:0,fadeOut:hi===stop?a.fadeOut:0})
    }
   }
   if(P.audios.length+parts.length-1>40)return say('Tách đoạn này sẽ vượt quá 40 đoạn âm thanh.')
   update(()=>{P.audios.splice(selected,1,...parts);selected+=Math.max(0,parts.findIndex(p=>p.at>=pos-.00001))})
   return
  }
  const cut=round(a.start+(pos-a.at)*(a.speed||1))
  if(cut-a.start<.05||a.end-cut<.05)return say('Điểm cắt quá sát mép đoạn âm thanh.')
  update(()=>{P.audios.splice(selected,1,{...a,end:cut,fadeOut:0},{...a,at:round(pos),start:cut,fadeIn:0});selected++})
  return
 }
 const i=indexAt(pos),c=P.clips[i],t=c?c.start+(pos-at(i))*c.speed:0
 if(!c||t<c.start+.07||t>c.end-.07)return say('Đặt vạch phát vào giữa đoạn muốn tách.')
 update(()=>{P.clips.splice(i,1,{...c,end:t,trans:'none'},{...c,start:t});layer='video';selected=i+1})
}
function remove(){
 if(layer==='overlay'){update(()=>{P.overlays.splice(selected,1);if(!P.overlays.length){layer='video';selected=0}});return}
 if(layer==='audio'){update(()=>{P.audios.splice(selected,1);if(!P.audios.length)layer='video'});return}
 if(layer==='text'){update(()=>{P.titles.splice(selected,1);if(!P.titles.length)layer='video';selected=0});return}
 if(!video())return
 update(()=>{P.clips.splice(selected,1);pos=at(selected);if(!P.clips.length)P.titles=[]})
}
function copy(){
 if(layer==='overlay'){cloneBelow();return}
 if(layer==='text'&&P.titles[selected]){const t=P.titles[selected];update(()=>{selected=P.titles.length;P.titles.push({...structuredClone(t),y:Math.max(10,t.y-12)})});return}
 if(layer==='audio'&&P.audios[selected]){const a=P.audios[selected];update(()=>{selected=P.audios.length;P.audios.push({...structuredClone(a),at:round(Math.min(Math.max(0,total()-.2),a.at+.5)),loop:false})});return}
 if(!video()||layer!=='video')return
 update(()=>{P.clips.splice(selected+1,0,{...structuredClone(P.clips[selected]),trans:'none'});selected++;pos=at(selected)})
}
function manager(kind='fx',id='',defaults={}){
 pause()
 const ref=P
 window.VietCutManager.open({
  root:$('#fxStudio'),base:P,kind,id,defaults,info,api,files:F,esc,icon:I,filter,styles:fxThumbStyle,source,thumb,sceneAt,
  target:{layer,index:selected,pos},
  commit(trial,entry){
   if(ref!==P)return say('Dự án đã thay đổi. Hãy xem lại hiệu ứng.')
   update(()=>{
    P=trial.proj;P.demo=false;layer=trial.dest;selected=trial.pick
    if(layer==='video'||layer==='overlay')sub=entry.kind==='afx'?'audio':'fx'
    if(layer==='text')textSub='style'
    if(entry.kind==='trans'){
     const a=trial.layout.items[trial.idx]
     pos=trial.layout.items[trial.idx+1].start+a.overlap/2
    }else pos=limit(pos,trial.from,Math.max(trial.from,trial.to-.04))
   })
   revealSelection();say('Đã cập nhật '+entry.name+' · Ctrl+Z để hoàn tác.')
  }
 })
}
function toggleFx(id){
 if(!video()||!isVideo())return say('Chọn một đoạn video trước.')
 const def=FX.FX_MAP[id];if(!def)return
 update(()=>{
  const c=video(),stack=FX.normalizeFxStack(c)
  if(id==='none'){c.fxStack=[];c.fx='none'}
  else{
   const idx=stack.findIndex(x=>x.id===id)
   if(idx>=0)stack.splice(idx,1)
   else{
    if(stack.length>=4){say('Đã đạt tối đa 4 hiệu ứng xếp chồng trên một đoạn.');return}
    stack.push({id,intensity:def.defIntensity,speed:def.defSpeed})
   }
   c.fxStack=stack
   const last=stack[stack.length-1]
   c.fx=last?last.id:'none';c.fxIntensity=last?last.intensity:.65;c.fxSpeed=last?last.speed:1
  }
  sub='fx'
 })
}
function previewSeam(i){
 const l=layout(),it=l.items[i],next=l.items[i+1]
 if(!it||!next)return
 seek(it.overlap>0?next.start+it.overlap*.5:Math.max(0,next.start-.1),false)
}
async function automate(mode){
 const c=video()
 if(!c||layer!=='video')return say('Chọn một đoạn video trên dòng thời gian.')
 if(mode==='whisper'&&!info.model){
  return popup('Phụ đề tiếng Việt','<p>Tải một lần từ Hugging Face để nhận giọng nói bằng CPU. Video được xử lý trên máy. Cần kiểm tra lại dấu câu và tên riêng.</p>'+btn('installModel','Tải Whisper Tiny · 78 MB','download','block primary')+'<p>Hoặc đặt ggml-base.bin hay ggml-tiny.bin đa ngôn ngữ vào thư mục models rồi tải lại trang.</p>'+btn('subs','Nhập tệp SRT / VTT','captions','block'))
 }
 if(mode==='beats'){
  syncLegacyMusic()
  if(!P.music)throw Error('Chọn nhạc nền trước khi cắt theo nhịp.')
  const {period,bpm,offset}=await monitor(await api('analyze',{mode,id:P.music.id,from:0,to:F[P.music.id].duration}))
  const step=period*4
  let t=offset,arr=[],cutCount=0
  if(t<.4)t+=step
  const l=layout()
  for(let i=0;i<P.clips.length;i++){
   const a=P.clips[i];let prev=l.items[i].start,clipEnd=l.items[i].end
   while(t<=prev+.08)t+=step
   while(t<clipEnd-.08){
    arr.push({...structuredClone(a),start:a.start+(prev-l.items[i].start)*a.speed,end:a.start+(t-l.items[i].start)*a.speed,trans:'none'})
    prev=t;t+=step;cutCount++
    if(arr.length>=60)throw Error('Quá nhiều nhịp. Chọn dự án ngắn hơn để cắt theo nhạc.')
   }
   arr.push({...structuredClone(a),start:a.start+(prev-l.items[i].start)*a.speed})
  }
  if(arr.length>60)throw Error('Vượt 60 đoạn. Dùng ít video hơn.')
  update(()=>{P.clips=arr;pos=0;selected=0})
  return say('Khoảng '+bpm+' BPM · '+cutCount+' điểm tách theo nhịp. Kéo để đổi thứ tự các đoạn.')
 }
 if(mode==='whisper'){
  const {srt}=await monitor(await api('transcribe',{id:c.id,from:c.start,to:c.end}))
  return parseSubs(srt,at(selected),c.speed,endAt(selected))
 }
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
 update(()=>{pos=at(selected);P.clips.splice(selected,1,...ranges.map(([start,end])=>({...structuredClone(c),start,end,trans:'none'})))})
 say('Đã giữ '+ranges.length+' đoạn. Có thể hoàn tác bằng Ctrl+Z.'+(P.titles.length?' Kiểm tra lại chữ.':''))
}
async function promptEdit(){
 const s=$('#prompt').value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('đ','d')
 if(s.includes('lang'))return automate('silence')
 if(s.includes('nhip')&&!s.includes('dap nhip'))return automate('beats')
 if(s.includes('noi bat'))return automate('high')
 if(!video())return say('Chọn video trước.')
 const speed=s.match(/(\d+(?:[.,]\d+)?)\s*x/),vol=s.match(/(\d+)\s*%/)
 const fxHits=[]
 if(s.includes('glitch')||s.includes('nhieu'))fxHits.push('glitch')
 if(s.includes('vhs')||s.includes('bang tu'))fxHits.push('vhs')
 if(s.includes('rung'))fxHits.push('shake')
 if(s.includes('rgb')||s.includes('lech sac'))fxHits.push('rgb')
 if(s.includes('hao quang')||s.includes('bloom'))fxHits.push('bloom')
 if(s.includes('phim nhua')||s.includes('35mm'))fxHits.push('film')
 if(s.includes('neon')&&!s.includes('chu'))fxHits.push('neon')
 if(s.includes('guong')||s.includes('phan chieu'))fxHits.push('mirror')
 if(s.includes('chia 3'))fxHits.push('split3')
 if(s.includes('khung'))fxHits.push('cinema')
 const animHit=s.includes('dap nhip')||s.includes('beat')?'beatZoom':s.includes('lay net')?'blurIn':s.includes('lia')?'kenBurns':s.includes('lac')?'swing':s.includes('phong')?'zoomIn':''
 const transHit=s.includes('chop trang')?'fadewhite':s.includes('chop den')?'fadeblack':s.includes('hoa tan')?'fade':s.includes('phong gan')?'zoomin':s.includes('ong kinh')?'circleopen':''
 const afxHit=s.includes('vang')?'echo':s.includes('dien thoai')?'phone':s.includes('giong soc')?'chipmunk':s.includes('giong tram')?'deep':s.includes('robot')?'robot':s.includes('bass')?'bass':s.includes('lofi')||s.includes('lo-fi')?'lofi':s.includes('8d')?'8d':s.includes('ro giong')?'denoise':''
 const textShape=s.includes('vong tron')?'circle':s.includes('chu vong')||s.includes('vong cung')?'arcUp':s.includes('luon song')?'wave':''
 if(!speed&&!vol&&!fxHits.length&&!animHit&&!transHit&&!afxHit&&!textShape&&!/doc|ngang|vuong|dien anh|den trang|tat tieng|ruc ro|hoang hon|xanh cam|co dien/.test(s))return say('Thử lệnh “Video dọc, glitch, chớp trắng, chữ vòng neon, giọng vang”.')
 update(()=>{
  if(/doc/.test(s))P.ratio='9:16';else if(/ngang/.test(s))P.ratio='16:9';else if(s.includes('vuong'))P.ratio='1:1'
  const c=video(),idx=s.includes('dien anh')?2:s.includes('den trang')?3:s.includes('ruc ro')?1:s.includes('hoang hon')?6:s.includes('xanh cam')?7:s.includes('co dien')?8:0
  if(idx){const {light,contrast,sat,temp,tint}=FX.LOOKS[idx];Object.assign(c,{light,contrast,sat,temp,tint})}
  if(fxHits.length){
   const st=FX.normalizeFxStack(c)
   for(const id of fxHits){if(st.length<4&&!st.some(x=>x.id===id))st.push({id,intensity:FX.FX_MAP[id].defIntensity,speed:FX.FX_MAP[id].defSpeed})}
   c.fxStack=st;c.fx=st[st.length-1].id
  }
  if(animHit){c.anim=animHit;c.animDur=FX.ANIM_MAP[animHit].defDur}
  if(transHit){c.trans=transHit;c.transDur=FX.TRANS_MAP[transHit].defDur}
  if(afxHit){
   if(layer==='audio'&&P.audios[selected])P.audios[selected].afx=afxHit
   else c.afx=afxHit
  }
  if(textShape){
   const t=FX.normalizeTitle({start:pos,end:Math.min(pos+3,total()),text:textShape==='circle'?'• VIETCUT STUDIO •':'CHỮ VÒNG NỔI BẬT',size:7,style:s.includes('neon')?'neon':s.includes('karaoke')?'karaoke':'stroke',shape:textShape,inAnim:'pop',outAnim:'fade',y:textShape==='circle'?48:28})
   P.titles.push(t);layer='text';selected=P.titles.length-1
  }
  if(speed)c.speed=limit(Number(speed[1].replace(',','.')),.5,2)
  if(vol)c.volume=limit(+vol[1]/100,0,1)
  if(s.includes('tat tieng'))c.volume=0
 })
 say('Đã áp dụng lệnh nhanh.')
}
async function coachProject(id,label){
 commands.openAdvanced=()=>goCoach(id)
 let x
 try{x=await api('convert',{id})}catch(e){return popup(esc(label),'<p>'+esc(e.message)+'</p>'+btn('openAdvanced','Mở nguyên bản trong Coach','edit','block'))}
 const note=x.warnings.length?'<p>Chỉ giữ đầy đủ trong Coach · '+esc(x.warnings.join(' · '))+'. Để giữ nguyên hình và tiếng, có thể kết xuất từ Coach sang Studio.</p>':''
 commands.editCopy=async()=>{
  const p=ensureProject(x.project)
  await api('save',{project:p})
  modal.close();openProject(p);say('Đã tạo bản sao. Dự án Coach vẫn được giữ nguyên.')
 }
 popup(esc(label),'<div class="stack"><p>'+x.project.clips.length+' đoạn chính · '+x.project.overlays.length+' lớp phủ · '+x.project.titles.length+' đoạn chữ</p>'+
  btn('editCopy','Dựng bản sao trong Studio','copy','primary block')+
  btn('openAdvanced','Mở nguyên bản trong Coach','edit','block')+note+'</div>')
}
async function referenceProject(){
 const storage='vietcut-style-v1'
 let presets=[]
 try{presets=JSON.parse(localStorage.getItem(storage)||'[]');if(!Array.isArray(presets))presets=[]}catch{}
 const files=()=>Object.values(F).filter(f=>f.video)
 let sample=files().find(f=>!f.still&&!f.demo)?.id||'demo0',targets=[],recipe,preview,error='',name='',color=true,pace='keep',transition=true,working=false
 function make(short){
  const p=fresh(false)
  p.name=(name.trim()||'Phong cách mới')+' · Bản dựng'
  const first=F[targets[0]]
  p.ratio=first.width===first.height?'1:1':first.height>first.width?'9:16':'16:9'
  const limit=pace==='cuts'?recipe.interval:pace==='music'?240/recipe.bpm:Infinity
  const max=short?8:Infinity
  let used=0
  for(const id of targets){
   if(used>=max-.08||short&&p.clips.length>=12)break
   const c=clip(id)
   c.end=Math.min(c.end,limit,max-used,short&&targets.length>1?4:Infinity)
   if(c.end<.04)continue
   if(color)Object.assign(c,recipe.color)
   if(transition){c.trans=recipe.trans;c.transDur=.4}
   p.clips.push(c);used+=c.end
  }
  if(!p.clips.length)throw Error('Chọn ít nhất một tệp đủ dài.')
  p.clips.at(-1).trans='none'
  return p
 }
 function show(){
  const selected=(v,x)=>v===x?' selected':''
  const list=files()
  const options=list.filter(f=>!f.still).map(f=>'<option value="'+esc(f.id)+'"'+selected(sample,f.id)+'>'+esc(f.name)+'</option>').join('')
  const t=recipe,transName=t?FX.TRANS_MAP[t.trans]?.name:''
  const pick=(a,label)=>'<button class="sub" data-ref="'+a+'">'+label+'</button>'
  const html='<div id="refStudio"><p>Đọc tối đa 60 giây đầu trên máy. Chỉ dùng hình và tiếng từ tư liệu bạn chọn ở bước 2.</p>'+
   '<h3>1 · Video mẫu</h3><div class="row"><select aria-label="Video mẫu" id="refSource" style="flex:1">'+(!sample?'<option value="">Chọn video khác…</option>':'')+options+'</select>'+pick('source','Nhập mẫu')+'</div>'+
   '<button class="tint block" data-ref="learn" style="margin:10px 0">Phân tích mẫu</button>'+
   (presets.length?'<select class="block" id="refPreset" aria-label="Phong cách đã lưu"><option value="">Dùng phong cách đã lưu…</option>'+presets.map((v,i)=>'<option value="'+i+'">'+esc(v.name)+'</option>').join('')+'</select>':'')+
   (t?'<div class="card"><b>'+t.seconds+' giây · '+t.cuts+' điểm cắt ước tính'+(t.bpm?' · ~'+t.bpm+' BPM':'')+'</b>'+
   '<p>Độ sáng ×'+t.color.light+' · Bão hòa ×'+t.color.sat+' · '+(t.color.temp>.05?'Tông ấm':t.color.temp<-.05?'Tông lạnh':'Trung tính')+'</p>'+
   '<label class="field">Áp dụng màu gần giống<input id="refColor" type="checkbox" '+(color?'checked':'')+'></label>'+
   '<label class="field">Chuyển cảnh ước tính · '+esc(transName)+'<input id="refTransition" type="checkbox" '+(transition?'checked':'')+'></label>'+
   '<label class="field">Độ dài mỗi đoạn<select id="refPace"><option value="keep">Giữ nguyên</option>'+(t.interval?'<option value="cuts"'+selected('cuts',pace)+'>Tối đa '+t.interval+' giây</option>':'')+(t.bpm?'<option value="music"'+selected('music',pace)+'>4 nhịp · '+(240/t.bpm).toFixed(2)+' giây</option>':'')+'</select></label>'+
   '<small>Khi rút ngắn, chỉ lấy phần đầu mỗi tệp. Chọn ít nhất 2 tệp để có điểm nối.</small></div>'+
   '<div class="row"><h3 style="margin:0;flex:1">2 · Tư liệu của bạn</h3>'+pick('target','Thêm tệp')+'</div>'+
   '<div style="max-height:135px;overflow:auto">'+list.filter(f=>f.id!==sample).map(f=>'<label class="field"><span>'+esc(f.name)+' · '+stamp(f.duration)+'</span><input type="checkbox" data-source="'+esc(f.id)+'" '+(targets.includes(f.id)?'checked':'')+'></label>').join('')+'</div>'+
   '<p>Thứ tự ghép · '+(targets.map(id=>esc(F[id].name)).join(' → ')||'Chưa chọn')+'</p>'+
   '<div class="row"><input id="refName" placeholder="Tên phong cách" maxlength="46" value="'+esc(name)+'">'+pick('save','Lưu mẫu')+'</div>'+
   (preview?'<video style="width:100%;max-height:32vh;background:black;margin-top:10px" src="'+esc(preview)+'" autoplay muted controls loop></video>':'')+
   '<div class="row" style="margin-top:14px"><button data-ref="preview" class="sub" '+(!targets.length?'disabled':'')+'>Xem thử ≤ 8 giây</button><button class="primary" style="flex:1;margin:0" data-ref="create" '+(!targets.length?'disabled':'')+'>Tạo dự án mới</button></div>':'')+
   '<p role="status">'+esc(error)+'</p></div>'
  popup('Học từ video mẫu',html)
  const root=$('#refStudio')
  root.oninput=e=>{if(e.target.id==='refName')name=e.target.value}
  root.onchange=e=>{
   const el=e.target
   if(el.id==='refName')return
   preview=null;error=''
   if(el.id==='refSource'){sample=el.value;recipe=null;targets=targets.filter(id=>id!==sample)}
   if(el.id==='refPreset'&&el.value!==''){const v=presets[+el.value];recipe=v.recipe;name=v.name;sample='';pace=v.pace;color=v.color;transition=v.transition}
   if(el.id==='refColor')color=el.checked
   if(el.id==='refTransition')transition=el.checked
   if(el.id==='refPace')pace=el.value
   if(el.dataset.source){const id=el.dataset.source;targets=targets.filter(x=>x!==id);if(el.checked)targets.push(id)}
   show()
  }
  root.onclick=async e=>{
   const cmd=e.target.dataset.ref
   if(!cmd||working)return
   working=true;root.inert=true;error=''
   try{
    if(cmd==='source'||cmd==='target'){
     const result=await api('pick')
     for(const f of result.added)F[f.id]=f
     const added=result.added.filter(f=>f.video)
     if(cmd==='source'&&result.added.length){
      const src=added.find(f=>!f.still)
      if(!src)throw Error('Chọn video thay vì ảnh hoặc nhạc.')
      sample=src.id;recipe=null;targets=targets.filter(id=>id!==sample)
     }else targets=[...new Set([...targets,...added.map(f=>f.id)])].filter(id=>id!==sample)
     preview=null;error=result.errors.join(' · ')
     if(!modal.open)return
    }
    if(cmd==='learn'){
     if(!sample)throw Error('Chọn video mẫu.')
     recipe=await monitor(await api('learnStyle',{id:sample}))
     preview=null;name=F[sample].name.slice(0,40);pace='keep';transition=true;color=true
    }
    if(cmd==='save'){
     if(!name.trim())throw Error('Đặt tên cho mẫu.')
     presets=[{name,recipe,pace,color,transition},...presets.filter(v=>v.name!==name)].slice(0,40)
     localStorage.setItem(storage,JSON.stringify(presets));error='Đã lưu phong cách trong trình duyệt này.'
    }
    if(cmd==='preview')preview=(await monitor(await api('stylePreview',{project:make(true)}))).preview
    if(cmd==='create'){
     if(targets.length>60)throw Error('Chọn tối đa 60 tệp.')
     const project=make(false)
     await api('save',{project});modal.close();openProject(project);return
    }
   }catch(e){error=e.message}finally{working=false;root.inert=false}
   show()
   if(preview||error)modal.scrollTop=modal.scrollHeight
  }
 }
 show()
}
async function projects(){
 pause();clearTimeout(saveTimer);if(!P.demo)save();await saving
 const {projects:list,coach:advanced=[]}=await api('init')
 const more=advanced.map(p=>'<button data-coach="'+esc(p.id)+'" class="song"><b>Coach</b> <span class="filename">'+esc(p.name)+'</span></button>').join('')
 popup('Dự án trên máy','<div class="stack">'+btn('new','Dự án mới','plus','tint')+btn('reference','Học từ video mẫu','magic','sub')+btn('demo','Mở dự án mẫu','film')+list.map(p=>'<button data-open="'+esc(p.id)+'" class="song">'+I('media',17)+'<span class="filename">'+esc(p.name)+'</span><span class="space"></span><small>'+new Date(p.at).toLocaleDateString('vi-VN')+'</small></button>').join('')+more+'</div>')
}
const folderInfo=()=>'<div class="row"><b>Thư mục xuất</b><div class="space"></div>'+btn('folder','Đổi thư mục','media','sub')+'</div>'+esc(info.folder)+'<p style="margin-bottom:0">Còn '+(info.free/1024).toFixed(2)+' GB'+(info.free<1500?' · Nên chọn ổ còn nhiều chỗ hơn.':'')+'</p>'
async function exportDialog(){
 pause();if(!P.clips.length)return say('Thêm video trước khi xuất.')
 info=await api('init')
 popup('Xuất video','<p>'+esc(P.name)+' · '+P.ratio+' · '+stamp(total())+'</p><label class="field">Độ phân giải<select id="res">'+opts([[720,'HD · 720p'],[1080,'Full HD · 1080p'],[2160,'4K · 2160p']],1080)+'</select></label><label class="field">Tốc độ khung hình<select id="fps">'+opts([24,25,30,60].map(n=>[n,n+' fps']),30)+'</select></label><label class="field">Chất lượng<select id="quality"><option value="normal">Tiêu chuẩn</option><option value="high">Cao</option></select></label><label class="field">Tăng tốc Intel Quick Sync<input id="intel" type="checkbox" checked></label><div class="card" id="folderInfo">'+folderInfo()+'</div><p>MP4 · H.264 + AAC · Không watermark. Xuất đồng bộ hiệu ứng xếp chồng, chữ vòng/hoa chữ ASS và đa lớp âm thanh SFX bằng FFmpeg.</p>'+btn('render','Xuất MP4','export','primary block'))
}
function done(result,jid){
 popup('Đã xuất video', '<div class="card">'+esc(result.file)+'</div><p>'+result.w+' × '+result.h+' · '+round(result.total)+'s · '+(result.bytes/1048576).toFixed(1)+' MB</p><button class="primary block" data-reveal="'+jid+'">'+I('media')+'Mở thư mục</button>')
}
async function render(){
 syncLegacyMusic()
 const options={height:+$('#res').value,fps:+$('#fps').value,high:$('#quality').value==='high',intel:$('#intel').checked}
 if(P.overlays.length&&!info.layerVideo)throw Error('Hãy khởi động lại máy chủ VietCut Studio để xuất đủ các lớp video. Dự án vẫn được giữ nguyên.')
 const j=await api('export',{project:P,options})
 done(await monitor(j),j.id)
}

async function montage(){
 if(!P.clips.length)throw Error('Hãy thêm video vào dự án.')
 const style=$('#styleAuto').value
 syncLegacyMusic()
 const musicId=P.music?.id||'demo3'
 const {period,bpm,offset}=await monitor(await api('analyze',{mode:'beats',id:musicId,from:0,to:F[musicId].duration}))
 const recipe={
  dynamic:{beats:[4,2,2,4],secs:24,look:1,fade:0,zoom:.08,fxStack:[],anim:'beatZoom',animDur:.42,trans:'fadewhite',transDur:.28,sfx:'sfx:whoosh'},
  film:{beats:[8,6,6,4],secs:32,look:2,fade:.15,zoom:.04,fxStack:[{id:'cinema',intensity:.55,speed:1}],anim:'kenBurns',animDur:1,trans:'fade',transDur:.5,sfx:null},
  calm:{beats:[8,8,12,8],secs:40,look:4,fade:.25,zoom:0,fxStack:[{id:'bloom',intensity:.45,speed:1}],anim:'zoomIn',animDur:1,trans:'fade',transDur:.6,sfx:null}
 }[style]
 const lk=FX.LOOKS[recipe.look],arr=[],sourceClips=P.clips
 let time=0
 const budget=Math.min(recipe.secs,total()*.86)
 if(budget<1)throw Error('Dùng ít nhất 2 giây video để dựng.')
 const used=sourceClips.map(()=>0)
 for(let j=0;j<60&&time<budget-.25;j++){
  const i=j%sourceClips.length,c=sourceClips[i]
  const desired=period*recipe.beats[arr.length%4]+(arr.length?0:offset)
  const remaining=duration(c)-used[i]
  if(remaining<.45)continue
  const d=Math.min(desired,remaining,budget-time)
  const skip=Math.max(0,Math.min((remaining-d)*.58,d*.62))
  const start=c.start+(used[i]+skip)*c.speed
  used[i]+=skip+d
  arr.push({...structuredClone(neutral),...c,start,end:Math.min(c.end,start+d*c.speed),light:lk.light,contrast:lk.contrast,sat:lk.sat,temp:lk.temp,tint:lk.tint,zoom:arr.length%2?1+recipe.zoom:1,fade:Math.min(recipe.fade,d*.18),volume:Math.min(c.volume,.64),fxStack:structuredClone(recipe.fxStack),fx:recipe.fxStack[0]?.id||'none',anim:arr.length===0&&style==='film'?'blurIn':recipe.anim,animDur:recipe.animDur,trans:recipe.trans,transDur:recipe.transDur})
  time+=d
 }
 if(!arr.length)throw Error('Các đoạn đều quá ngắn để ghép.')
 arr[arr.length-1].trans='none'
 const audios=[makeAudio(musicId,0,true)]
 audios[0].volume=.35
 if(recipe.sfx){
  const tl=FX.computeTimeline(arr,30)
  for(let i=0;i<Math.min(6,tl.items.length-1);i++){
   audios.push({...makeAudio(recipe.sfx,Math.max(0,tl.items[i+1].start-.08),false),volume:.55})
  }
 }
 update(()=>{P.clips=arr;P.audios=audios;selected=0;layer='video';pos=0})
 panel();say(arr.length+' đoạn · '+round(total())+' giây · nhịp ước tính '+bpm+' BPM. Ctrl+Z để hoàn tác.'+(P.titles.length?' Kiểm tra lại chữ.':''))
}
// Studio and Coach use one library and local server. Native project formats
// remain separate, so tempo curves and tracking data survive a round trip.
async function saveForSwitch(){
 pause();clearTimeout(saveTimer);await saving
 if(P.demo)P.demo=false
 syncLegacyMusic()
 await api('save',{project:P})
 refreshSaved()
}
async function coachHome(){
 pause()
 const clipName=isVideo()&&video()?F[video().id]?.name:null
 popup('Công cụ Coach','<div class="stack"><p>Chỉnh nguồn bằng mốc chuyển động, xóa nền, bám chủ thể hoặc chống rung. Ảnh, video và thư mục xuất dùng chung với Studio.</p>'+
  (clipName?btn('coachClip','Chỉnh đoạn đang chọn','edit','primary block')+'<small>'+esc(clipName)+' · Giữ bản gốc ở Studio</small>':'')+
  btn('coachBrowse','Học dựng và dự án Coach','media','block')+'<p>Dùng nút ↗ Studio trong Coach để đưa kết quả về timeline.</p></div>')
}
async function goCoach(id,send=false){
 await saveForSwitch()
 const q=new URLSearchParams({back:P.id})
 if(send){
  const c=video()
  if(!isVideo()||!c)throw Error('Chọn một đoạn hình trước.')
  const r=await api('coachClip',{id:c.id,start:c.start,end:c.end,ratio:P.ratio})
  id=r.id;q.set('src',c.id);q.set('index',selected);q.set('layer',layer);q.set('at',pos)
 }
 if(id)q.set('project',id)
 location.assign('/coach/?'+q)
}
function receiveClip(q){
 const id=q.get('take')
 if(!id||!F[id]?.video)return
 const i=Number(q.get('index')),dest=q.get('layer'),side=dest==='overlay'
 const old=(side?P.overlays:P.clips)[i]
 const match=!!old&&old.id===q.get('src')&&['video','overlay'].includes(dest)
 pos=limit(+q.get('at')||0,0,total());seek(pos)
 window.history.replaceState(null,'','/?project='+encodeURIComponent(P.id))
 const add=(how)=>{
  modal.close()
  if(how==='replace'&&match){
   layer=dest;selected=i
   update(()=>{old.id=id;old.start=0;old.end=F[id].duration;pos=side?old.at:at(i)})
   revealSelection()
  }else addMedia([F[id]],{mode:how,time:pos})
 }
 commands.takeReplace=()=>add('replace')
 commands.takeAppend=()=>add('append')
 commands.takeOverlay=()=>add('place')
 popup('Nhận bản dựng Coach','<div class="stack"><p>'+esc(F[id].name)+' · '+round(F[id].duration)+' s</p>'+
  (match?btn('takeReplace','Thay nguồn đoạn đã chọn','edit','primary block'):'')+
  btn('takeAppend','Nối đuôi V1','plus','block')+(P.clips.length?btn('takeOverlay','Thêm lớp tại vạch phát','plus','block'):'')+
  '<p>Bản dựng đã có trong Tư liệu. Bạn có thể hoàn tác thao tác chèn bằng Ctrl+Z.</p></div>')
}
const commands={
 director:()=>window.DirectorUI.analyze(),
 memory:()=>window.DirectorUI.memory(),
 reference:referenceProject,
 suggestAI:async()=>{
  const input=$('#prompt'),query=input.value.trim()
  if(!query)return say('Nhập ý tưởng dựng trước.')
  const {models}=await api('localPrompt')
  if(!models.length)return say('Chưa có mô hình cục bộ. Bạn vẫn có thể dùng Lệnh nhanh.')
  popup('Gợi ý AI trên máy','<p>0.5B nhẹ hơn. Chọn 1.5B khi cần hiểu lệnh dài. Kiểm tra gợi ý trước khi áp dụng.</p><select class="block" id="aiModel">'+models.map(m=>'<option>'+esc(m)+'</option>').join('')+'</select><label class="field">Ghi nhớ mô hình và phong cách trên máy<input id="aiKeep" type="checkbox"></label><input class="block" id="aiStyle" maxlength="80" placeholder="Phong cách ưa thích, ví dụ phim nhựa"><label class="field">Dùng chữ và phụ đề trên timeline<input id="aiSubs" type="checkbox"></label><p id="aiResult" role="status"></p><button class="primary block" id="aiAsk">Tạo gợi ý</button>')
  const ask=$('#aiAsk'),out=$('#aiResult'),model=$('#aiModel'),style=$('#aiStyle'),keep=$('#aiKeep'),subs=$('#aiSubs')
  const key='vc-ai-pref-v1'
  try{
   const pref=JSON.parse(localStorage.getItem(key))
   if(pref){keep.checked=true;style.value=pref.style||'';if(models.includes(pref.model))model.value=pref.model}
  }catch{}
  keep.onchange=()=>{if(!keep.checked)localStorage.removeItem(key)}
  subs.disabled=!P.titles?.length
  ask.onclick=async()=>{
   ask.disabled=true;out.textContent='Đang tạo gợi ý…'
   try{
    if(keep.checked)localStorage.setItem(key,JSON.stringify({model:model.value,style:style.value}))
    const titles=subs.checked?P.titles.slice().sort((a,b)=>a.start-b.start).map(t=>t.text).join(' ').slice(0,120):''
    const prompt=[query.slice(0,200),style.value,titles&&'Phụ đề minh họa: '+titles].filter(Boolean).join(', ')
    const r=await api('localPrompt',{prompt,model:model.value})
    out.textContent=r.suggestion
    ask.textContent='Đưa vào Lệnh nhanh'
    ask.onclick=()=>{input.value=r.suggestion;modal.close();input.focus()}
   }catch(e){out.textContent=e.message}finally{ask.disabled=false}
  }
 },
 draft:()=>window.VietCutDraft({api,monitor,done,modal,popup,esc,pause,btn,FX,stamp}),
 coach:coachHome,coachClip:()=>goCoach('',true),coachBrowse:()=>goCoach(''),
  manager:()=>manager(),lut:()=>manager('lut',video()?.lutId),mask:()=>manager('mask',video()?.mask),montage,
  applyAllTrans:()=>manager('trans',P.clips[Math.min(selected,P.clips.length-2)]?.trans||'fade',{all:true}),
  previewSeam:()=>manager('trans',P.clips[Math.min(selected,P.clips.length-2)]?.trans||'none'),
 previewTitle:()=>{const t=P.titles[selected];if(!t)return;seek(t.start,false);toggle()},
 testSfx:()=>{const a=audioClip();if(a&&FX.SFX_MAP[a.id])AUD?.previewSfx(a.id,a.afx,a.volume)},
 title:()=>addTitlePreset({text:'Tiêu đề nổi bật',style:'stroke',shape:'flat',inAnim:'pop',outAnim:'fade'}),
 titleArc:()=>addTitlePreset({text:'VIETCUT CHỮ VÒNG',style:'neon',shape:'arcUp',curve:62,inAnim:'pop',outAnim:'fade',y:28}),
 titleCircle:()=>addTitlePreset({text:'• VIETCUT STUDIO • ',style:'gold',shape:'circle',curve:85,inAnim:'spinIn',outAnim:'fade',y:50}),
 installModel:async()=>{
  const {model}=await monitor(await api('model'))
  info.model=model;showLibrary()
  say('Đã cài Whisper. Chọn đoạn có giọng nói rồi bấm tạo phụ đề.')
 },collapse:()=>panel(),properties:()=>panel(document.body.classList.contains('inspector')?'':'inspector'),
 play:toggle,undo:()=>history(true),redo:()=>history(false),split,copy,delete:remove,pick,projects,export:exportDialog,render,
 reset:()=>update(()=>Object.assign(video(),structuredClone(neutral))),
 prev:()=>focusVideo(Math.max(0,current-1)),next:()=>focusVideo(Math.max(0,Math.min(P.clips.length-1,current+1))),
 mute:()=>{muted=!muted;player.muted=muted;playerB.muted=muted;bgm.muted=muted;$('#mute').innerHTML=I(muted?'mute':'sound');syncAudio()},
 full:()=>document.fullscreenElement?document.exitFullscreen():$('#monitor').requestFullscreen(),
 close:()=>modal.close(),cancel:()=>api('cancel',{job:liveJob}),
 demo:()=>{modal.close();openProject(fresh(true))},new:()=>{modal.close();openProject(fresh());$('#name').select()},
 subs:()=>{modal.close();if(!P.clips.length)return say('Hãy thêm video trước.');$('#srt').click()},
 upload:()=>{modal.close();$('#upload').click()},
 pickBelow:()=>{chooseInsertion('below');return pick()},cloneBelow,plus:()=>zoomBy(1),minus:()=>zoomBy(-1),fit:()=>setZoom(1),
 second:()=>setZoom(dialFor(viewWidth())),compact:()=>{compactRows=!compactRows;folded.clear();timeline()},
 folder:async()=>{const result=await api('folder');Object.assign(info,result);if($('#folderInfo'))$('#folderInfo').innerHTML=folderInfo()},
 proxy:async()=>{const id=video().id;F[id]=await monitor(await api('proxy',{id}));loaded=null;loadedB=null;draw()},
 help:()=>popup('Dựng trên dòng thời gian','<p><b>Nối đuôi</b> thêm video vào cuối V1 hoặc thêm âm thanh sau đoạn cuối của hàng đã chọn. <b>Lớp dưới</b> đặt tệp tại vạch phát. Kéo một đoạn V1 xuống để chép thành video phụ, mặc định tắt tiếng bản sao.</p><p>Chọn video phụ → Hình để đổi kích thước, vị trí và độ đậm. V1 quyết định độ dài xuất. Nhấn mũi tên ở đầu hàng để thu gọn mà vẫn giữ nội dung.</p><p>Ctrl + lăn chuột để zoom quanh con trỏ. Giữ Alt để bỏ căn theo khung hình. Nhấn 1 giây để nhìn gần, 0 để vừa khung. ← → đi một khung ở 30 fps. S để tách. Ctrl+Z để hoàn tác.</p>'+btn('close','Đã hiểu','','block')),
 silence:()=>automate('silence'),high:()=>automate('high'),beats:()=>automate('beats'),whisper:()=>automate('whisper'),prompt:promptEdit
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button')
 if(!b)return
 const a=b.dataset
 try{
  if(a.coach)await coachProject(a.coach,b.querySelector('.filename').textContent)
  else if(a.insert)chooseInsertion(a.insert)
  else if(a.fold){toggleRow(a.fold)}
  else if(a.fxclip!=null){sub='fx';a.owner==='overlay'?focusOverlay(+a.fxclip):focusVideo(+a.fxclip)}
  else if(a.act)await commands[a.act]?.()
  else if(a.tab){panel(document.body.classList.contains('library')&&tab===a.tab?'':'library');tab=a.tab;showLibrary();$('#library').scrollTop=0}
  else if(a.sub){sub=a.sub;showInspector()}
  else if(a.tsub){textSub=a.tsub;showInspector()}
  else if(a.fxcat){fxCat=a.fxcat;showLibrary()}
  else if(a.fx)manager('fx',a.fx)
  else if(a.rmfx!=null){
   const idx=+a.rmfx
   update(()=>{
    const c=video(),st=FX.normalizeFxStack(c);st.splice(idx,1);c.fxStack=st
    const last=st[st.length-1];c.fx=last?last.id:'none';c.fxIntensity=last?last.intensity:.65;c.fxSpeed=last?last.speed:1
   })
  }
  else if(a.anim)manager('anim',a.anim)
  else if(a.trans)manager('trans',a.trans)
  else if(a.tstyle)manager('style',a.tstyle)
  else if(a.tshape)manager('shape',a.tshape)
  else if(a.afx)manager('afx',a.afx)
  else if(a.sfx)manager('sfx',a.sfx)
  else if(a.seam!=null){pause();layer='video';selected=+a.seam;tab='trans';sub='fx';panel('library');showLibrary();showInspector();timeline();previewSeam(+a.seam)}
  else if(a.add){addMedia([F[a.add]]);panel()}
  else if(a.song){addMedia([F[a.song]],{sound:true});panel()}
  else if(a.titlePick!=null){panel('inspector');focusText(+a.titlePick)}
  else if(a.look!=null)manager('look',FX.LOOKS[+a.look].id)
  else if(a.overlay!=null&&e.detail===0)focusOverlay(+a.overlay)
  else if(a.audio!=null&&e.detail===0)focusAudio(+a.audio)
  else if(a.title!=null&&e.detail===0)focusText(+a.title)
  else if(a.clip!=null&&e.detail===0)focusVideo(+a.clip)
  else if(a.open){const p=await api('open',{id:a.open});modal.close();openProject(p)}
  else if(a.reveal)await api('reveal',{job:a.reveal})
 }catch(err){problem(err)}
})
$('#screen').addEventListener('click',e=>{if(!e.target.closest('button')){if(document.body.matches('.library,.inspector'))panel();else toggle()}})
$('#name').onchange=e=>{const n=e.target.value.trim()||'Dự án mới';if(n!==P.name)update(()=>P.name=n)}
$('#name').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('#ratio').onchange=e=>update(()=>P.ratio=e.target.value)
$('#zoom').oninput=e=>setZoom(+e.target.value)
function target(){return layer==='audio'?audioClip():layer==='text'?P.titles[selected]:video()}
$('#inspector').addEventListener('input',e=>{
 const v=e.target,k=v.dataset.key,t=target()
 if(!t||!k&&!['textValue','color','accent'].includes(v.id))return
 if(!rangeBefore){rangeBefore=structuredClone(P);pause()}
 if(k==='stackInt'||k==='stackSpd'){
  const idx=+v.dataset.fxi,st=FX.normalizeFxStack(t),unit=v.dataset.unit
  if(st[idx]){
   st[idx][k==='stackInt'?'intensity':'speed']=round(+v.value/(unit==='%'?100:1))
   t.fxStack=st
   const last=st[st.length-1];t.fx=last.id;t.fxIntensity=last.intensity;t.fxSpeed=last.speed
   v.style.setProperty('--pct',((+v.value-v.min)/(v.max-v.min)*100)+'%');v.nextElementSibling.textContent=v.value+unit
  }
 }else if(k){
  const unit=v.dataset.unit;t[k]=round(+v.value/(unit==='%'?100:1))
  v.style.setProperty('--pct',((+v.value-v.min)/(v.max-v.min)*100)+'%');v.nextElementSibling.textContent=v.value+unit
 }else if(v.id==='textValue')t.text=v.value
 else if(v.id==='color')t.color=v.value
 else if(v.id==='accent')t.accent=v.value
 if(k==='transDur'){timeline();previewSeam(selected)}
 stylePlayer();trackPosition()
})
$('#inspector').addEventListener('change',e=>{
 const v=e.target,t=target()
 if(!t)return
 if(rangeBefore){
  checkpoint(rangeBefore);rangeBefore=null
  if(['textValue','color','accent'].includes(v.id)){timeline();if(tab==='text')showLibrary();$('button[data-act="undo"]').disabled=false;save();return}
  syncLegacyMusic();draw();save();return
 }
 if(v.id==='fit')update(()=>t.fit=v.value)
  else if(v.id==='fxAdd'&&v.value){manager('fx',v.value);v.value=''}
  else if(['animSelect','transSelect','clipAfx','afxSelect','tStyle','tShape'].includes(v.id)){
   const type={animSelect:'anim',transSelect:'trans',clipAfx:'afx',afxSelect:'afx',tStyle:'style',tShape:'shape'}[v.id]
   const value=v.value;showInspector();manager(type,value)
  }
  else if(v.id==='audioLoop')update(()=>t.loop=v.checked)
 else if(v.id==='tInAnim')update(()=>t.inAnim=v.value)
 else if(v.id==='tOutAnim')update(()=>t.outAnim=v.value)
 else if(v.dataset.time){
  const key=v.dataset.time
  if(layer==='text'){
   const max=total()
   update(()=>{t[key]=key==='start'?limit(+v.value,0,t.end-.08):limit(+v.value,t.start+.08,max);pos=t.start})
  }else if(layer==='audio'||layer==='overlay'){
   const maxD=srcDuration(t.id)
   update(()=>{
    if(key==='at')t.at=round(limit(+v.value,0,Math.max(0,total()-.05)))
    else if(key==='start')t.start=round(limit(+v.value,0,t.end-.08))
    else t.end=round(limit(+v.value,t.start+.08,maxD))
   })
  }else{
   const max=F[t.id].duration
   update(()=>{t[key]=key==='start'?limit(+v.value,0,t.end-.08):limit(+v.value,t.start+.08,max);pos=at(selected)})
  }
 }
})
$('#srt').onchange=async e=>{try{if(e.target.files[0])parseSubs(await e.target.files[0].text())}catch(err){problem(err)}e.target.value=''}
$('#upload').onchange=e=>upload([...e.target.files]).catch(problem).finally(()=>e.target.value='')
// Internal photo/video tiles use pointer events. Native file drops stay
// separate so an image drag never turns into a browser URL or text drop.
let imageDrag=null
function stopImageDrag(){
 if(!imageDrag)return
 imageDrag.badge?.remove()
 imageDrag=null;showDrop()
}
document.addEventListener('pointerdown',e=>{
 const tile=e.target.closest?.('.tile[data-add]')
 if(!tile||!P||e.button!==0||modal.open||$('#fxStudio')?.open)return
 imageDrag={id:tile.dataset.add,tile,pointer:e.pointerId,x:e.clientX,y:e.clientY}
})
document.addEventListener('pointermove',e=>{
 const d=imageDrag
 if(!d||d.pointer!==e.pointerId)return
 if(!d.badge){
  if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return
  if(!d.tile.isConnected)return stopImageDrag()
  d.tile.setPointerCapture?.(d.pointer)
  const b=d.badge=document.createElement('div')
  b.className='tileDrag';b.textContent=F[d.id]?.name;document.body.appendChild(b)
 }
 d.badge.style.left=(e.clientX+12)+'px';d.badge.style.top=(e.clientY-28)+'px'
 const dest=document.elementFromPoint(e.clientX,e.clientY)
 if(!dest?.closest('#strip'))return showDrop()
 const main=!P.clips.length||dropPoint(e)?.kind==='main'
 showDrop(main?total():positionOf(e),main?'Nối đuôi V1':'Thêm lớp · '+precise(positionOf(e)))
})
document.addEventListener('pointerup',e=>{
 const d=imageDrag
 if(!d||d.pointer!==e.pointerId)return
 stopImageDrag()
 if(!d.badge)return
 const block=ev=>{ev.preventDefault();ev.stopImmediatePropagation()}
 document.addEventListener('click',block,{capture:true,once:true})
 setTimeout(()=>document.removeEventListener('click',block,true),0)
 if(!document.elementFromPoint(e.clientX,e.clientY)?.closest('#strip'))return
 const hit=dropPoint(e)
 addMedia([F[d.id]],{time:positionOf(e),kind:hit?.kind,row:hit?.row==null?undefined:+hit.row,mode:hit?.kind==='main'?'append':'place'})
})
document.addEventListener('pointercancel',stopImageDrag)
window.addEventListener('blur',stopImageDrag)
let libraryDrag=null
document.addEventListener('dragstart',e=>{
 if(e.target.closest('[data-add]')){e.preventDefault();return}
 const tile=e.target.closest('[data-song],[data-sfx]')
 if(!tile||!e.dataTransfer)return
 const d=tile.dataset
 libraryDrag={id:d.add||d.song||d.sfx,sound:!!(d.song||d.sfx),sfx:!!d.sfx}
 e.dataTransfer.setData('text/plain',libraryDrag.id)
 e.dataTransfer.effectAllowed='copy'
})
function endFileDrag(){
 libraryDrag=null;document.body.classList.remove('drop');showDrop()
}
document.addEventListener('dragend',endFileDrag)
document.addEventListener('dragover',e=>{
 e.preventDefault()
 if(!P)return
 const over=e.target.closest('#strip')
 document.body.classList.toggle('drop',!over&&e.dataTransfer.types.includes('Files'))
 if(!over)return showDrop()
 const primary=dropPoint(e)?.kind==='main'&&!libraryDrag?.sound
 showDrop(primary?total():positionOf(e),primary?'Nối đuôi V1':precise(positionOf(e)))
})
document.addEventListener('dragleave',e=>{
 if(!e.relatedTarget){document.body.classList.remove('drop');showDrop()}
})
document.addEventListener('drop',e=>{
 e.preventDefault()
 const tile=libraryDrag,hit=dropPoint(e),onStrip=!!e.target.closest('#strip')
 endFileDrag()
 if(modal.open||!P)return
 const d=onStrip?{kind:hit?.kind,row:hit?.row==null?undefined:+hit.row,
  time:positionOf(e),mode:hit?.kind==='main'&&!tile?.sound?'append':'place'}:{}
 if(tile&&onStrip){
  if(tile.sfx){
   if(!P.clips.length||P.audios.length>=40)return say('Cần video chính và dưới 40 đoạn tiếng.')
   update(()=>{
    const a=makeAudio(tile.id,Math.min(d.time,Math.max(0,total()-.05)))
    if(d.kind==='audio')a.row=d.row
    P.audios.push(a);selected=P.audios.length-1;layer='audio';pos=a.at
   })
   revealSelection()
  }else addMedia([F[tile.id]],{...d,sound:tile.sound})
 }else if(e.dataTransfer.files.length)upload([...e.dataTransfer.files],d).catch(problem)
})
document.addEventListener('keydown',e=>{
 if($('#fxStudio')?.open||modal.open||!P||e.target.matches('input:not([type=range]),textarea,select'))return
 const k=e.key.toLowerCase()
 let fn
 if(e.ctrlKey||e.metaKey)fn={z:e.shiftKey?commands.redo:commands.undo,y:commands.redo,d:copy,s:save}[k]
 else fn={'=':commands.plus,'+':commands.plus,'-':commands.minus,'0':commands.fit,' ':toggle,s:split,delete:remove,arrowleft:()=>{pause();seek(pos-1/30)},arrowright:()=>{pause();seek(pos+1/30)}}[k]
 if(fn){e.preventDefault();fn()}
})
async function init(){
 $$('[data-i]').forEach(el=>el.innerHTML=I(el.dataset.i,el.dataset.i==='down'||el.dataset.i==='edit'?14:18))
 $('#play').innerHTML=I('play',23)
 info=await api('init')
 for(const f of info.files)F[f.id]=f
 const q=new URLSearchParams(location.search)
 const last=info.projects.find(p=>p.id===q.get('project'))||info.projects[0]
 openProject(last?await api('open',{id:last.id}):fresh(true))
 receiveClip(q)
 const resize=new ResizeObserver(()=>{frameSize();timeline()})
 resize.observe($('#screen'));resize.observe($('#scroll'))
 if(info.job){const r=await monitor(info.job);if(r?.file)done(r,info.job.id)}
 else if(q.get('draft')==='1')await commands.draft()
}
init().catch(problem)
