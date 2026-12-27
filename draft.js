'use strict'
// Read-only adapter for ordinary, local, user-authored CapCut JSON drafts.
// The browser gets opaque IDs only. Source choices come from the system picker.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const FX=require('./public/effects')
const catalogs={trans:FX.TRANSITIONS,fx:FX.EFFECTS,look:FX.LOOKS}
const key=s=>String(s||'').toLowerCase().normalize('NFD').replace(/đ/g,'d').replace(/[^a-z0-9]/g,'')
const label=s=>String(s||'').replace(/[\x00-\x1f]/g,' ').trim().slice(0,100)
const num=(v,def=0)=>Number.isFinite(v)?v:def
const clamp=(v,min,max,def=0)=>Math.min(max,Math.max(min,num(v,def)))
const seconds=us=>num(us)/1e6
const array=a=>Array.isArray(a)?a:[]
const hash=data=>crypto.createHash('sha256').update(data).digest('hex')
const kinds={photo:/\.(png|jpe?g|webp)$/i,video:/\.(mov|mp4|m4v|avi|webm|mkv)$/i,audio:/\.(mp3|m4a|aac|opus|ogg|flac|wav|mp4|mkv|mov|webm)$/i}
function suggest(kind,name){
 const n=key(name)
 if(!n)return 'none'
 const found=catalogs[kind].find(e=>[e.id,e.name,...String(e.capcut||'').split(/[•/]/)].some(x=>key(x)===n))
 if(found)return found.id
 const aliases=kind==='trans'?{snowstorm:'blizzard',spin:'radial',flashwhite:'fadewhite',blurzoom:'hblur',pushleft:'slideleft',pushright:'slideright',crossfade:'fade',fadein:'fade',blur:'hblur',zoom:'zoomin',flash:'fadewhite'}:
 kind==='fx'?{softfocus:'blur',dreamglow:'bloom',shakecamera:'shake',rainbowglitch:'rgb',oldmovie:'film',christmasframe:'festive',heartburst:'heartPop',snow:'flakes',bearsnowframe:'festive',bearschristmasframe:'festive',xmasbearframe:'festive',retro:'vhs',blackandwhitefilm:'film',glow:'bloom',camerashake:'shake'}:{blackwhite:'bw',blackandwhite:'bw',retro:'vintage',cinematic:'cinema'}
 return Object.hasOwn(aliases,n)?aliases[n]:'none'
}
function local(file){
 if(typeof file!=='string'||!file||file.length>2048||/[\0\r\n]/.test(file)||!path.isAbsolute(file))return false
 if(process.platform==='win32'&&(!/^[a-z]:[\\/]/i.test(file)||file.slice(2).includes(':')))return false
 return !/^[\\/]{2}/.test(file)
}
function plainFile(file){
 if(!local(file))return false
 try{return fs.lstatSync(file).isFile()&&local(fs.realpathSync.native(file))}catch{return false}
}
function sourceOK(file,kind){
 if(!local(file)||!kinds[kind].test(file))return false
 if(/[/\\]CapCut[/\\](Apps|User Data[/\\](Cache|Resources?|Material|Effect|Download|Commerce))[/\\]/i.test(path.normalize(file)))return false
 return plainFile(file)
}
function read(file){
 if(!plainFile(file)||path.basename(file).toLowerCase()!=='draft_content.json')throw Error('Không tìm thấy draft_content.json trên máy.')
 if(fs.statSync(file).size>24*1048576)throw Error('Dự án vượt 24 MB dữ liệu dựng.')
 const raw=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')
 try{
  const o=JSON.parse(raw)
  if(!Array.isArray(o.tracks)||!o.materials)throw Error()
  return {o,revision:hash(raw)}
 }catch{throw Error('Chỉ hỗ trợ bản dựng JSON đọc được, có tracks và materials.')}
}
function titleOf(m,s,at,end,warn){
 let body
 try{body=JSON.parse(m.content)}catch{body={text:m.content||m.text}}
 const text=String(body?.text||m.text||'').trim()
 if(!text){warn('Một lớp chữ không có nội dung đọc được.');return}
 if(text.length>320)warn('Có dòng chữ bị rút xuống 320 ký tự.')
 const pos=s.clip?.transform||{},style=body.styles?.[0],rgb=style?.fill?.content?.solid?.color
 const color=Array.isArray(rgb)&&rgb.length===3?'#'+rgb.map(n=>Math.round(clamp(n,0,1)*255).toString(16).padStart(2,'0')).join(''):'#ffffff'
 return FX.normalizeTitle({text,start:at,end,x:50+50*num(pos.x),y:50-50*num(pos.y),style:'stroke',color,size:clamp(num(style?.size,8)*.75*num(s.clip?.scale?.x,1),2,14),rot:num(s.clip?.rotation)})
}
function build(o,name,links=new Map(),choices={}){
 const notes=new Set(),warn=s=>notes.add(s),choicesList=[],files=[],videos=[],audios=[],titles=[],effects=[]
 const map=new Map(),slots=new Map()
 for(const [type,rows] of Object.entries(o.materials))for(const m of array(rows))if(m?.id)map.set(m.id,{type,m})
 const canvas=o.canvas_config||{},rw=num(canvas.width),rh=num(canvas.height)
 const ratio=rw>0&&rh>0&&rw/rh>=.25&&rw/rh<=4?rw/rh:16/9
 if(!rw||!rh)warn('Thiếu kích thước khung hình. Dùng tỉ lệ 16:9.')
 const tracks=array(o.tracks)
 if(tracks.reduce((n,t)=>n+array(t?.segments).length,0)>1000)throw Error('Hãy chia bản dựng thành các phần dưới 1.000 đoạn.')
 let duration=seconds(o.duration),row=0
 function slot(m,kind){
  const id=kind+':'+m.id
  if(slots.has(id))return slots.get(id)
  const index=files.length,original=typeof m.path==='string'?m.path:''
  const owned=!m.resource_id&&!m.effect_id&&!m.commercial_id&&!m.is_pay&&!m.is_pro&&(!m.category_name||/^(local|import(ed)?|本地|cục bộ)$/i.test(m.category_name))
  const file=links.get(id)||(owned?original:'')
  const ok=sourceOK(file,kind)
  const title=label(path.basename(original)||m.material_name||m.name)||'Nguồn '+(index+1)
  files.push({id,kind,title,path:ok?file:null,relinked:links.has(id),restricted:!owned})
  slots.set(id,index)
  return index
 }
 function choice(kind,m,at,end){
  if(choicesList.length>=100)throw Error('Tối đa 100 hiệu ứng hoặc chuyển cảnh mỗi lần xuất.')
  const index=choicesList.length
  const title=label(m.name||m.effect_name||m.material_name||m.resource_name)||'Chưa rõ tên'
  const suggested=suggest(kind,title),id=Object.hasOwn(choices||{},index)?choices[index]:suggested
  if(!catalogs[kind].some(x=>x.id===id))throw Error('Lựa chọn hiệu ứng không hợp lệ.')
  const item={index,kind,title,id,suggested,at,end}
  choicesList.push(item)
  return item
 }
 for(const t of tracks){
  if(!t||t.visible===false||(t.attribute&2))continue
  const isVideo=t.type==='video',lane=isVideo?row++:-1
  for(const s of array(t.segments)){
   if(!s||s.visible===false)continue
   const at=seconds(s.target_timerange?.start),span=seconds(s.target_timerange?.duration),end=at+span
   if(!(at>=0&&span>0&&end<=21600))throw Error('Mốc thời gian không hợp lệ hoặc bản dựng dài hơn 6 giờ.')
   duration=Math.max(duration,end)
   const ref=map.get(s.material_id)
   if(!ref){
    if(isVideo||t.type==='audio')throw Error('Thiếu thông tin nguồn ở giây '+at.toFixed(2)+'. Hãy kiểm tra lại dự án.')
    warn('Bỏ qua lớp không nhận diện được.');continue
   }
   const {m,type}=ref
   if(t.type==='text'||type==='texts'){
    const title=titleOf(m,s,at,end,warn)
    if(title)titles.push(title)
    warn('Chữ dùng phông và viền của VietCut, có thể khác kiểu gốc.');continue
   }
   if(['effect','filter','adjust'].includes(t.type)||['video_effects','effects','filters'].includes(type)){
    effects.push(choice(type==='video_effects'||t.type==='effect'?'fx':'look',m,at,end));continue
   }
   if(!['videos','audios'].includes(type)||(!isVideo&&t.type!=='audio')){
    warn('Chưa dựng được lớp '+label(t.type)+' ('+label(type)+').');continue
   }
   const kind=isVideo?(m.type==='photo'||kinds.photo.test(m.path)?'photo':'video'):'audio'
   const input=slot(m,kind),start=kind==='photo'?0:seconds(s.source_timerange?.start)
   let speed=kind==='photo'?1:(seconds(s.source_timerange?.duration)/span||num(s.speed,1))
   if(Math.abs(speed-1)<.0001)speed=1
   if(start<0||speed<.0625||speed>16)throw Error('Tốc độ hoặc điểm cắt nằm ngoài phạm vi hỗ trợ.')
   const part={input,at,end,start,speed,volume:t.attribute&1||s.muted?0:clamp(s.volume,0,4,1),lane,fx:[]}
   if(s.reverse||s.is_loop)warn('Đoạn đảo chiều hoặc lặp sẽ được đọc theo chiều gốc.')
   part.motion={}
   for(const k of array(s.common_keyframes)){
    const prop=new Map([['KFTypePositionX','x'],['KFTypePositionY','y'],['KFTypeRotation','rotation'],['KFTypeScaleX','scaleX'],['KFTypeScaleY','scaleY'],['KFTypeUniformScale','both']]).get(k.property_type)
    const pts=array(k.keyframe_list).filter(q=>Number.isFinite(q.time_offset)&&Number.isFinite(q.values?.[0])).map(q=>[seconds(q.time_offset),q.values[0]]).sort((a,b)=>a[0]-b[0])
    if(!isVideo||!prop||!pts.length||pts.length>64){warn('Có mốc chuyển động chưa hỗ trợ.');continue}
    warn('Vị trí, góc và tỉ lệ được nội suy tuyến tính.')
    for(const field of prop==='both'?['scaleX','scaleY']:[prop]){
     const bounds=field==='rotation'?[-360,360]:field.startsWith('scale')?[.02,4]:[-4,4]
     part.motion[field]=pts.map(([t,y])=>[t,clamp(y,...bounds)])
    }
   }
   if(array(s.keyframe_refs).length)warn('Chưa hỗ trợ mốc chuyển động tham chiếu ngoài.')
   if(!isVideo){audios.push(part);continue}
   const c=s.clip||{},tr=c.transform||{},scale=c.scale||{}
   Object.assign(part,{x:clamp(tr.x,-4,4),y:clamp(tr.y,-4,4),scaleX:clamp(scale.x,.02,4,1),scaleY:clamp(scale.y,.02,4,1),
    alpha:clamp(c.alpha,0,1,1),flipX:!!c.flip?.horizontal,flipY:!!c.flip?.vertical,rotation:clamp(c.rotation,-360,360),
    z:num(s.render_index,lane)})
   if(m.crop&&(m.crop.upper_left_x||m.crop.upper_left_y||m.crop.lower_right_x!==1||m.crop.lower_right_y!==1))warn('Vùng cắt tùy chỉnh được thay bằng khung ảnh gốc.')
   if(m.matting?.flag||s.enable_video_mask===true&&m.mask)warn('Chưa dựng được tách nền hoặc mặt nạ riêng của CapCut.')
   for(const id of array(s.extra_material_refs)){
    const r=map.get(id)
    if(!r)continue
    const a=r.m
    if(r.type==='transitions'){
     part.transition={m:a,seconds:clamp(seconds(a.duration)||.45,.08,3)}
    }else if(['effects','video_effects','filters'].includes(r.type)){
     part.fx.push(choice(r.type==='video_effects'?'fx':'look',a,at,end))
    }else if(r.type==='material_animations'&&array(a.animations).length)warn('Chuyển động mẫu của CapCut chưa được dựng lại.')
    else if(r.type==='speeds'&&a.curve_speed){
     const pts=array(a.curve_speed.speed_points||a.curve_speed.points).filter(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.y>0).sort((a,b)=>a.x-b.x)
     if(kind!=='photo'&&pts.length>=2&&pts.length<=12&&pts[0].x===0&&pts.at(-1).x===1&&pts.every((q,i)=>!i||q.x>pts[i-1].x)){
      part.ramp=pts
      warn('Tốc độ được xấp xỉ theo từng khoảng giữa các mốc.')
     }else warn('Đường tốc độ chưa hỗ trợ được quy về tốc độ trung bình.')
    }else if(['common_mask','common_masks','masks'].includes(r.type)){
     const shape=key(a.name||a.type)
     part.mask=FX.MASKS.find(x=>x.id!=='none'&&[key(x.id),key(x.name)].includes(shape))?.id
     warn(part.mask?'Mặt nạ dùng hình chuẩn ở giữa lớp.':'Hình mặt nạ chưa được hỗ trợ.')
    }
    else if(r.type==='canvases'&&a.type&&a.type!=='canvas_color'&&a.type!=='canvas')warn('Nền tùy chỉnh được thay bằng màu đen.')
    else if(!['speeds','canvases','placeholder_infos','sound_channel_mappings','material_colors','vocal_separations','material_animations'].includes(r.type))warn('Chưa hỗ trợ thuộc tính '+label(r.type)+'.')
   }
   if(part.ramp){
    const pts=part.ramp,bins=[]
    for(let j=1;j<pts.length;j++){
     const a=pts[j-1],b=pts[j],n=Math.min(4,Math.max(1,Math.floor((b.x-a.x)*span*5)))
     for(let i=0;i<n;i++)bins.push({dx:(b.x-a.x)/n,y:a.y+(b.y-a.y)*(i+.5)/n})
    }
    const avg=bins.reduce((s,u)=>s+u.dx*u.y,0)
    let t=at,src=start
    if(bins.every(u=>u.dx*span>=.08&&u.y*speed/avg>=.0625&&u.y*speed/avg<=16)&&!part.transition){
     for(const u of bins){
      const len=u.dx*span,rate=u.y*speed/avg
      videos.push({...part,at:t,end:t+len,start:src,speed:rate,origin:at})
      t+=len;src+=rate*len
     }
     continue
    }
    warn('Đoạn quá ngắn hoặc có chuyển cảnh dùng tốc độ trung bình.')
   }
   videos.push(part)
  }
 }
 if(videos.length+audios.length>60||titles.length>400||effects.length>24)throw Error('Tối đa 60 đoạn hình/âm thanh, 400 dòng chữ và 24 lớp hiệu ứng.')
 if(duration>21600)throw Error('Bản dựng dài hơn 6 giờ.')
 videos.sort((a,b)=>a.lane-b.lane||a.at-b.at)
 const base=videos.filter(v=>v.lane===videos[0]?.lane)
 if(videos.some(v=>v.lane!==videos[0]?.lane&&v.fx.length))warn('Hiệu ứng gắn vào lớp phụ tác động đến cả hình phía dưới trong cùng khoảng thời gian.')
 for(const v of videos){
  if(!v.transition)continue
  const i=base.indexOf(v),a=i===base.length-1?base[i-1]:v,b=i===base.length-1?v:base[i+1]
  if(i<0||!a||!b||a.out||b.at-a.end>.05||b.end<=a.end||b.at<=a.at){
   warn('Chỉ thay được chuyển cảnh tại điểm nối liên tục trên lớp hình chính.');continue
  }
  const d=Math.max(0,Math.min(b.end-b.at,a.end-a.at,v.transition.seconds))
  a.out=choice('trans',v.transition.m,b.at,b.at+d)
 }
 if(choicesList.some(e=>e.kind==='trans'))warn('Chuyển cảnh dùng khung hình cuối khi hai đoạn nối sát nhau. Thời lượng gốc được giữ nguyên.')
 const fps=[24,25,30,50,60].includes(Math.round(o.fps))?Math.round(o.fps):30
 return {name,files,videos,audios,titles,effects,choices:choicesList,warnings:[...notes],duration,ratio,fps}
}
// A self-contained draft to try the same pipeline even when all originals
// have moved. The included clips are VietCut's own demonstration files.
function example(){
 const asset=(id,name,type)=>({id,path:path.join(__dirname,'demo',name),type})
 const seg=(material_id,start,duration,extra={})=>({material_id,target_timerange:{start:start*1000000,duration:duration*1000000},...extra})
 const o={fps:30,duration:5000000,canvas_config:{width:1920,height:1080},materials:{
  videos:[asset('a','scene0.mp4','video'),asset('b','scene1.mp4','video')],
  audios:[asset('music','Twilight.m4a','audio')],
  transitions:[{id:'snow',name:'Snow Drift',duration:650000}],
  video_effects:[{id:'light',name:'Xmas Frame'}]
 },tracks:[
  {type:'video',segments:[seg('a',0,2.3,{extra_material_refs:['snow']}),seg('b',2.3,2.7)]},
  {type:'audio',segments:[seg('music',0,5,{volume:.5})]},
  {type:'effect',segments:[seg('light',0,2.3)]}
 ]}
 return {o,revision:hash(JSON.stringify(o))}
}
function service(dialog,base=process.env.VIETCUT_DRAFTS||path.join(process.env.LOCALAPPDATA||'','CapCut','User Data','Projects','com.lveditor.draft')){
 const entries=new Map(),sample={name:'Hoàng hôn · Mẫu VietCut',links:new Map()}
 function add(file){
  const id=hash(file).slice(0,32)
  if(!entries.has(id))entries.set(id,{file,name:path.basename(path.dirname(file)),links:new Map()})
  return id
 }
 function list(){
  if(local(base)&&fs.existsSync(base)){
   for(const dir of fs.readdirSync(base,{withFileTypes:true})){
    if(dir.isDirectory()&&!dir.name.startsWith('.')){
     const file=path.join(base,dir.name,'draft_content.json')
     if(plainFile(file))add(file)
    }
   }
  }
  return [...entries].flatMap(([id,{file,name}])=>{
   if(!plainFile(file))return []
   return [{id,name,modified:fs.statSync(file).mtimeMs}]
  }).sort((a,b)=>b.modified-a.modified)
 }
 function load(b){
  const entry=b.id==='example'?sample:entries.get(b.id)
  if(!entry)throw Error('Hãy quét lại danh sách dự án CapCut.')
  const {o,revision}=entry===sample?example():read(entry.file)
  if(b.revision&&b.revision!==revision)throw Error('Dự án đã thay đổi trong CapCut. Hãy tải lại trước khi xuất.')
  if(entry.revision!==revision){entry.links.clear();entry.revision=revision}
  return {...build(o,entry.name,entry.links,b.choices),revision}
 }
 function inspect(b){
  const p=load(b)
  return {name:p.name,revision:p.revision,duration:p.duration,fps:p.fps,ratio:p.ratio,video:p.videos.length,audio:p.audios.length,text:p.titles.length,
   choices:p.choices,warnings:p.warnings,files:p.files.map(f=>({title:f.title,kind:f.kind,available:!!f.path,relinked:f.relinked,restricted:f.restricted,using:f.path?path.basename(f.path):''}))}
 }
 return {list,inspect,
  async find(b){
   const pending=load(b).files.filter(f=>!f.path&&!f.restricted&&f.title.length<100)
   if(!pending.length)return {...inspect(b),notice:'Không có tệp cục bộ cần tìm.'}
   const home=process.env.USERPROFILE
   const roots=b.pick?await dialog('search'):[...['Videos','Pictures','Downloads','Desktop','OneDrive/Pictures'].map(n=>path.join(home,n)),...['Ảnh','Pictures','Videos','Downloads','VietCut','chứa phim vừa tạo','video-studio'].map(n=>'D:/'+n)]
   const wanted=new Set(pending.map(f=>f.title.toLowerCase())),hits=new Map(),seen=new Set()
   let n=0,limited=false
   for(const root of roots){
    if(!local(root))continue
    const stack=[root]
    while(stack.length){
     const dir=stack.pop()
     if(seen.has(dir))continue
     seen.add(dir)
     if(seen.size>5000||n>100000){limited=true;break}
     try{
      if(!fs.lstatSync(dir).isDirectory())continue
      for await(const e of await fs.promises.opendir(dir)){
       if(++n>100000){limited=true;break}
       const file=path.join(dir,e.name),k=e.name.toLowerCase()
       if(e.isDirectory()&&!e.name.startsWith('.')&&!['node_modules','appdata','windows'].includes(k))stack.push(file)
       if(e.isFile()&&wanted.has(k))hits.set(k,hits.has(k)?null:file)
      }
     }catch{}
    }
   }
   load(b)
   let count=0
   if(!limited)for(const f of pending){
    const file=hits.get(f.title.toLowerCase())
    if(file&&sourceOK(file,f.kind)){entries.get(b.id).links.set(f.id,file);count++}
   }
   return {...inspect(b),notice:limited?'Thư mục quá lớn. Chọn thư mục nhỏ hơn.':'Nối lại '+count+' / '+pending.length+' tệp theo tên duy nhất. Kiểm tra bản xem thử trước khi xuất.'}
  },
  async select(){const [file]=await dialog('draft');if(!file)return null;read(file);return {id:add(file)}},
  async link(b){
   if(b.id==='example')throw Error('Bản mẫu sử dụng tệp đi kèm VietCut.')
   const f=load(b).files[b.index]
   if(!Number.isInteger(b.index)||!f)throw Error('Nguồn không hợp lệ.')
   const [file]=await dialog('source')
   if(file){
    if(!sourceOK(file,f.kind))throw Error('Hãy chọn đúng loại tệp gốc trên ổ đĩa của bạn.')
    load(b)
    entries.get(b.id).links.set(f.id,file)
   }
   return inspect(b)
  },
  exportPlan(b){
   if(!b.revision)throw Error('Hãy xem lại thông tin dự án.')
   const p=load(b)
   if(!p.videos.length)throw Error('Dự án chưa có ảnh hoặc video trên dòng thời gian.')
   if(p.files.some(f=>!f.path))throw Error('Hãy chọn lại các tệp còn thiếu trước khi xuất.')
   return p
  }
 }
}
module.exports={service,build,suggest}
