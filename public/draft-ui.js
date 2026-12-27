'use strict'
window.VietCutDraft=async function({api,monitor,done,modal,popup,esc,pause,FX,stamp}){
 pause()
 const catalog={trans:FX.TRANSITIONS,fx:FX.EFFECTS,look:FX.LOOKS}
 const type={video:'Video',photo:'Ảnh',audio:'Âm thanh',fx:'Hiệu ứng',trans:'Chuyển cảnh',look:'Bộ lọc'}
 let folder,free,items=[],id='',p,choices={},height=1080,intel=true,preview,error='',busy=false
 let from=null
 const form=()=>modal.querySelector('#draftPanel')
 const request=()=>({id,revision:p?.revision,choices})
 const option=(val,text,current)=>'<option value="'+esc(val)+'"'+(val===current?' selected':'')+'>'+esc(text)+'</option>'
 const action=(cmd,text,cls='',off=false)=>'<button type="button" data-cc="'+cmd+'" class="'+cls+'" '+(off?'disabled':'')+'>'+text+'</button>'
 const inputRow=(f,i)=>'<div class="dcLine"><div><small>'+type[f.kind]+(f.relinked?' · Đã chọn lại':!f.available?(f.restricted?' · Cần nguồn của bạn':' · Thiếu tệp'):'')+'</small><span dir="auto">'+esc(f.using||f.title)+'</span></div>'+action('link'+i,'Chọn lại tệp','sub')+'</div>'
 function fxRow(c){
  const selected=choices[c.index]??c.id
  const options=catalog[c.kind].map(x=>option(x.id,x.id==='none'?(c.kind==='trans'?'Cắt thẳng':'Bỏ qua'):x.name,selected)).join('')
  return '<label class="dcLine"><span><small>'+type[c.kind]+' · '+stamp(c.at)+'</small>'+esc(c.title)+'</span><select aria-label="Thay '+esc(c.title)+'" data-choice="'+c.index+'">'+options+'</select></label>'
 }
 function body(){
  if(!p)return '<p>Chọn tệp <b>draft_content.json</b> trong thư mục dự án CapCut trên máy.</p>'
  if(!p.video)return action('sample','Thử với mẫu VietCut','tint')+'<section class="dcSection">Dự án chưa có hình trên dòng thời gian. Hãy lưu bản dựng bên CapCut rồi bấm Quét lại.</section>'
  const missing=p.files.filter(f=>!f.available).length
  const size=[[720,'720p'],[1080,'1080p'],[2160,'4K']].map(([v,t])=>option(v,t,height)).join('')
  const linked=id==='example'?'':p.files.map((f,i)=>f.available?inputRow(f,i):'').join('')
  const skipped=p.choices.filter(c=>(choices[c.index]??c.id)==='none').length
  return '<div class="dcMeta"><b>'+stamp(p.duration)+'</b><span>'+p.video+' đoạn hình</span><span>'+p.audio+' đoạn âm thanh</span><span>'+p.text+' dòng chữ</span></div>'+
   (p.notice?'<p role="status">'+esc(p.notice)+'</p>':'')+
   (missing?'<section class="dcMissing"><div class="dcLine"><b>Cần nối lại '+missing+' tệp</b>'+action('sample','Thử với mẫu VietCut','tint')+'</div><div class="row">'+action('find','Tìm tự động','tint')+action('search','Tìm trong thư mục…','sub')+'</div>'+p.files.map((f,i)=>!f.available?inputRow(f,i):'').join('')+'</section>':'')+
   (linked?'<details class="dcSection"><summary>Đã liên kết '+(p.files.length-missing)+' / '+p.files.length+' tệp gốc</summary>'+linked+'</details>':'')+
   (p.choices.length?'<section class="dcSection"><b>Thay bằng hiệu ứng VietCut</b><p>Chọn bản gần giống cho từng mục. Các mục bỏ qua sẽ không có trong MP4.</p>'+p.choices.map(fxRow).join('')+(skipped?'<p class="dcWarn">'+skipped+' mục sẽ bị bỏ qua hoặc cắt thẳng.</p>':'')+'</section>':'')+
   (p.warnings.length?'<div class="dcNotes">'+p.warnings.map(s=>'<p>'+esc(s)+'</p>').join('')+'</div>':'')+
   (preview?'<section class="dcSection"><video controls muted autoplay playsinline loop src="'+esc(preview.preview)+'"></video><small>Bản xem thử · '+stamp(preview.offset)+' – '+stamp(preview.offset+preview.total)+' · Bật tiếng trên trình phát để nghe</small></section>':'')+
   (p.duration>5?'<label class="dcLine">Bắt đầu xem thử<select id="dcFrom">'+option('auto','Theo hiệu ứng',from===null?'auto':'')+[...new Set([...Array.from({length:Math.min(80,Math.ceil(p.duration/5))},(_,i)=>Math.floor(i*Math.max(5,p.duration/80))),...p.choices.map(c=>Math.max(0,Math.floor(c.at-1))),p.duration-5])].filter(n=>n<=p.duration-5).sort((a,b)=>a-b).map(n=>option(n,stamp(n),from)).join('')+'</select></label>':'')+
   '<div class="dcLine dcOutput"><div><small>MP4 · H.264 / AAC · '+p.fps+' fps</small><b>Độ phân giải</b></div><select aria-label="Độ phân giải" id="dcSize">'+size+'</select></div>'+
   '<div class="dcLine"><div><small>Thư mục xuất · Còn '+(free/1024).toFixed(1)+' GB</small><span>'+esc(folder)+'</span></div>'+action('folder','Đổi thư mục','sub')+'</div>'+
   '<label class="field">Intel Quick Sync · tự chuyển sang CPU nếu cần<input type="checkbox" id="dcGpu" '+(intel?'checked':'')+'></label>'+
   '<footer>'+action('preview',preview?'Xem lại':'Xem thử '+Math.min(p.duration,5).toLocaleString('vi')+' giây','sub',!!missing)+action('export','Xuất MP4','primary',!!missing)+'</footer>'
 }
 function paint(){
  const names=items.map(x=>option(x.id,x.name+'   ·   '+new Date(x.modified).toLocaleString('vi',{dateStyle:'short',timeStyle:'short'}),id)).join('')+option('example','Hoàng hôn · Mẫu VietCut',id)
  const html='<div id="draftPanel"><p>Dựng trên máy từ tệp gốc. Hiệu ứng Pro được thay bằng mẫu VietCut khi có lựa chọn phù hợp. Dự án gốc được giữ nguyên.</p>'+
    '<div class="dcPick"><select id="dcProject" aria-label="Dự án CapCut">'+names+'</select>'+action('reload','Quét lại','sub')+action('select','Mở tệp…','sub')+'</div>'+
    (error?'<div role="alert" class="dcMissing">'+esc(error)+'</div>':'')+body()+'</div>'
  popup('Xuất dự án CapCut',html)
  const root=form()
  root.onclick=e=>{
   const target=e.target.closest('button[data-cc]')
   if(target&&!target.disabled)run(target.dataset.cc)
  }
  root.onchange=e=>{
   const el=e.target
   if(el.id==='dcProject')return run('choose',el.value)
   if(el.id==='dcFrom'){from=el.value==='auto'?null:Number(el.value);preview=null;paint();return}
   if(el.id==='dcGpu')intel=el.checked
   if(el.id==='dcSize')height=Number(el.value)
   if(el.dataset.choice!=null){
    choices[el.dataset.choice]=el.value
    preview=null;paint()
    form().querySelector('[data-choice="'+el.dataset.choice+'"]')?.focus({preventScroll:true})
   }
  }
  const video=root.querySelector('video')
  if(video)video.onerror=()=>{video.replaceWith(document.createTextNode('Bản xem thử không còn khả dụng. Bấm Xem thử để tạo lại.'))}
 }
 async function choose(next){
  p=null;from=null;preview=null;choices={};id=next
  if(id){
   p=await api('draftInfo',{id})
   if(p.files.some(f=>!f.available&&!f.restricted)){
    const target=form()
    if(target)target.innerHTML='<p>Đang tìm tệp bị di chuyển…</p>'
    try{p=await api('draftFind',request())}catch(e){error=e.message}
   }
  }
 }
 async function scan(next){
  const list=await api('draftList')
  ;({folder,free,items}=list)
  if(next==='example'||items.some(x=>x.id===next))return choose(next)
  for(const item of items.slice(0,12)){
   try{await choose(item.id);if(p.video)return}catch{}
  }
  await choose(items[0]?.id||'example')
 }
 async function run(cmd,arg){
  if(busy)return
  busy=true;error=''
  const root=form()
  if(root)root.inert=true
  let rendering=false
  try{
   if(cmd==='reload')await scan(id)
   if(cmd==='sample')await choose('example')
   if(cmd==='choose')await choose(arg)
   if(cmd==='folder')({folder,free}=await api('folder'))
   if(cmd==='select'){
    const picked=await api('draftSelect')
    if(picked)await scan(picked.id)
   }
   if(cmd==='find'||cmd==='search'){
    root.querySelector('[data-cc="'+cmd+'"]').textContent='Đang tìm…'
    p=await api('draftFind',{...request(),pick:cmd==='search'});preview=null
   }
   if(cmd.startsWith('link')){
    p=await api('draftLink',{...request(),index:Number(cmd.slice(4))})
    preview=null
   }
   if(cmd==='preview'||cmd==='export'){
    const current=root.querySelector('video')
    if(cmd==='preview'&&current&&!current.error){
     current.currentTime=0;await current.play();current.scrollIntoView({block:'center'});return
    }
    const j=await api('draftExport',{...request(),height,intel,from,preview:cmd==='preview'})
    rendering=true
    const result=await monitor(j)
    if(cmd==='export'){done(result,j.id);return}
    preview=result
   }
  }catch(e){error=e.message||String(e)}
  finally{busy=false;if(root)root.inert=false}
  if(!rendering&&(!modal.open||form()!==root))return
  paint()
  if(error)modal.scrollTop=0
  else if(cmd==='preview')form().querySelector('video')?.scrollIntoView({block:'center'})
  else if(cmd==='choose'||cmd==='reload'||cmd==='sample')modal.scrollTop=0
 }
 popup('Xuất dự án CapCut','<div id="draftPanel"><p>Đang tìm dự án trên máy…</p></div>')
 await run('reload')
}
