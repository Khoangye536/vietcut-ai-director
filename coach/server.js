'use strict'
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pipeline}=require('node:stream/promises'),{Readable}=require('node:stream')
const {root,run,ff,probe,render,analysis,secure}=require('./engine')
module.exports=function mount({media,register,allowed,serve,thumbnail,waveform,get,folder,cache,imports,defaults,db,dialog,host}){
const concat=require('./concat'),{removeBackground,personFrame}=require('./matte')
const personFrames=new Map()
const secret=crypto.randomBytes(22).toString('hex'),uid=()=>crypto.randomUUID()
const projects=path.join(folder,'coach-projects')
fs.mkdirSync(projects,{recursive:true})
function writeJSON(file,data){
 const tmp=file+'.new'
 fs.writeFileSync(tmp,JSON.stringify(data))
 fs.renameSync(tmp,file)
}
const errText=e=>String(e.message||e).slice(-650)
function json(r,data,status=200){r.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(data))}
function free(d){const s=fs.statfsSync(d);return Math.floor(s.bavail*s.bsize/1048576)}
const WHISPER_MODELS=[
 {id:'tiny',file:'ggml-tiny.bin',label:'Tiny (~78 MB)',size:77691713,maxSize:80000000,sha256:'be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21',url:'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin'},
 {id:'base',file:'ggml-base.bin',label:'Base (~148 MB)',size:147951465,maxSize:152000000,sha256:'60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe',url:'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin'},
 {id:'small',file:'ggml-small.bin',label:'Small (~488 MB)',size:487601967,maxSize:495000000,sha256:'1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b',url:'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin'}
]
const listModels=()=>WHISPER_MODELS.map(({id,file,label,size})=>({id,file,label,size,installed:fs.existsSync(path.join(root,'..','models',file))}))
const getModel=choice=>{
 if(choice){
  const m=WHISPER_MODELS.find(x=>x.id===choice||x.file===choice)
  if(m&&fs.existsSync(path.join(root,'..','models',m.file)))return m.file
 }
 return ['small','base','tiny'].map(n=>'ggml-'+n+'.bin').find(f=>fs.existsSync(path.join(root,'..','models',f)))
}
const tasks=new Map()
let running, exportDir=defaults
function status(job){const {proc,...info}=job;return info}
function task(label,fn){
 if(running)throw Error('Đang xử lý tác vụ khác. Hãy chờ hoặc hủy tác vụ đó.')
 const j={id:uid(),stage:label,progress:0,state:'run'}
 running=j;tasks.set(j.id,j)
 if(tasks.size>24)tasks.delete(tasks.keys().next().value)
 Promise.resolve().then(()=>fn(j)).then(result=>{j.state='ok';j.progress=100;j.result=result}).catch(e=>{
   j.state='error';j.error=errText(e)
 }).finally(()=>{running=null})
 return status(j)
}
const previewRuns=new Map()
const projectPath=id=>{
 if(!/^[a-zA-Z0-9-]{1,60}$/.test(id))throw Error('Mã dự án không hợp lệ.')
 return path.join(projects,id+'.json')
}
function list(){
 return fs.readdirSync(projects).filter(n=>n.endsWith('.json')).map(n=>{
  const f=path.join(projects,n),{id,name}=JSON.parse(fs.readFileSync(f));return {id,name,at:fs.statSync(f).mtimeMs}
 }).sort((a,b)=>b.at-a.at)
}
async function action(api,b){
 switch(api){
 case 'take':{
  const job=tasks.get(b.job),file=job?.result?.file
  if(job?.state!=='ok'||!job.result.w||!file||!file.endsWith('.mp4'))throw Error('Chưa xuất xong đoạn này.')
  return register(file)
 }
 case 'init':return {files:Object.values(media),projects:list(),model:getModel()||null,models:listModels(),job:running?status(running):null,folder:exportDir,free:free(exportDir),concat:!!concat.installed()}
 case 'concat':return task('Tạo dự án Concat',()=>concat.writeProject(b.project,get,exportDir,b.matteIndex))
 case 'steady':return task('Chuẩn bị chống rung',async j=>{
  const original=get(b.id),folder=exportDir
  const file=await require('./steady').stabilize({file:original,from:b.from,to:b.to,level:b.level,border:b.border,ref:b.ref,folder,job:j})
  const item=await register(file,'Chống rung · '+path.parse(original.name).name.slice(0,65)+'.mp4')
  return {file,item}
 })
 case 'previewSteady':return task('Xem trước chống rung',async j=>{
  const original=get(b.id)
  const old=fs.readdirSync(cache).filter(n=>/^steady-[a-f0-9-]+\.mp4$/.test(n)).map(n=>({n,t:fs.statSync(path.join(cache,n)).mtimeMs})).sort((a,b)=>b.t-a.t)
  for(const x of old.slice(2))fs.rmSync(path.join(cache,x.n),{force:true})
  const out=await require('./steady').preview({file:original,from:b.from,to:b.to,time:b.time,level:b.level,border:b.border,ref:b.ref,folder:cache,job:j})
  return {preview:'/coach/steady-preview/'+path.basename(out.file),start:out.start,duration:out.duration,shake:out.shake}
 })
 case 'measureSteady':return task('Đo độ rung',j=>require('./steady').measure({file:get(b.id),from:b.from,to:b.to,folder:cache,job:j}))
 case 'previewCut':case 'cut':return task('Tách người',async j=>{
  const original=get(b.id),preview=api==='previewCut'
  const out=await removeBackground({file:original,b,get,base:preview?cache:exportDir,job:j,preview})
  if(preview||out.alpha)return out
  const result=await register(out.file,'Tách nền · '+original.name.slice(0,50)+'.mp4')
  return {...out,item:result}
 })
 case 'personFrame':{
  const original=get(b.id),time=Math.max(0,Math.min(original.duration,Number(b.time)||0))
  const key=original.id+':'+original.modified+':'+Math.round(time*4)
  if(personFrames.has(key))return {image:personFrames.get(key)}
  const image=await personFrame({file:original,time})
  if(personFrames.size>=20)personFrames.delete(personFrames.keys().next().value)
  personFrames.set(key,image)
  return {image}
 }
 case 'musicState':{
  const ml=require('./musiclib')
  return {providers:ml.activeProviders(),config:ml.publicConfig(),meta:ml.getAllMeta(),memory:ml.loadMemory(),storage:ml.cacheStats({projectsDir:projects,media})}
 }
 case 'musicConfig':return {config:require('./musiclib').saveConfig(b),providers:require('./musiclib').activeProviders()}
 case 'youtubeSearch':return require('./musiclib').youtubeSearch({q:b.q,type:b.type})
 case 'musicPrune':{
  const ml=require('./musiclib')
  const res=ml.pruneCache({projectsDir:projects,media,forceFree:b.force!==false,onRemove:id=>{delete media[id];writeJSON(db,media)}})
  return {...res,storage:ml.cacheStats({projectsDir:projects,media})}
 }
 case 'musicRecommend':{
  const ml=require('./musiclib'),ai=require('./audiointel')
  return ai.recommend({project:b.project,files:media,memory:ml.loadMemory(),prompt:b.prompt||''})
 }
 case 'musicMemory':{
  const ml=require('./musiclib')
  if(b.op==='clear')return {memory:ml.clearMemory()}
  if(b.op==='fav'&&b.id)return {memory:ml.toggleFavorite(b.id)}
  if(b.op==='ytfav'&&b.item)return {memory:ml.toggleYtFavorite(b.item)}
  return {memory:ml.recordChoice(b)}
 }
 case 'musicSearch':return require('./musiclib').search({category:b.category,q:b.q,commercial:!!b.commercial})
 case 'musicCatalog':return require('./musiclib').importCustomCatalog(b.url)
 case 'musicImport':return task('Tải vào Smart Cache',async j=>{
  const ml=require('./musiclib'),dir=ml.cacheMusicDir()
  fs.mkdirSync(dir,{recursive:true})
  if(free(dir)<120)throw Error('Ổ lưu còn dưới 120 MB. Hãy giải phóng dung lượng trước khi tải nhạc.')
  const res=await ml.download(b.id,dir,j,b.fallback||null)
  const item=await register(res.file,res.name)
  const meta=ml.saveMeta(item.id,{...res.entry,lastUsed:new Date().toISOString()})
  const memory=ml.recordChoice({mediaId:item.id,category:res.entry.category})
  ml.pruneCache({projectsDir:projects,media,forceFree:false,onRemove:id=>{if(id!==item.id){delete media[id];writeJSON(db,media)}}})
  return {item,meta,memory,storage:ml.cacheStats({projectsDir:projects,media})}
 })
 case 'track':return task(b.mode==='person'?'Tự bám người':'Bám chủ thể',j=>{
  const tr=require('./track'),file=get(b.id)
  return b.mode==='person'?tr.trackPerson({file,from:b.from,to:b.to,hz:b.hz,job:j}):tr.trackObject({file,from:b.from,to:b.to,anchor:b.anchor,box:b.box,fps:b.fps,job:j})
 })
 case 'open':return JSON.parse(fs.readFileSync(projectPath(b.id)))
 case 'save':{
  if(!b.project?.id||!Array.isArray(b.project.clips)||typeof b.project.name!=='string')throw Error('Dự án không hợp lệ.')
  writeJSON(projectPath(b.project.id),b.project);return {ok:true}
 }
 case 'pick':{
  const files=await dialog('media')
  const added=[],errors=[]
  for(const file of files){try{added.push(await register(file))}catch(e){errors.push(path.basename(file)+' — '+errText(e))}}
  return {added,errors}
 }
 case 'folder':{
  const [d]=await dialog('folder')
  if(d&&fs.statSync(d).isDirectory())exportDir=d
  return {folder:exportDir,free:free(exportDir)}
 }
 case 'wave':return waveform(get(b.id))
 case 'analyze':return task('Phân tích đoạn phim',j=>analysis(get(b.id),b.from,b.to,b.mode,j))
 case 'model':{
   const spec=WHISPER_MODELS.find(x=>x.id===(b?.model||'tiny'))||WHISPER_MODELS[0]
   return task('Tải Whisper '+spec.id[0].toUpperCase()+spec.id.slice(1),async j=>{
    const out=path.join(root,'..','models',spec.file),tmp=out+'.'+j.id+'.part'
    if(fs.existsSync(out))return {model:spec.file,id:spec.id,models:listModels()}
    const needMB=Math.ceil(spec.size/1048576)+320
    if(free(root)<needMB)throw Error('Hãy giải phóng dung lượng (cần ít nhất '+needMB+' MB) hoặc chuyển VietCut sang ổ khác.')
    const controller=new AbortController()
    j.proc={kill:()=>controller.abort()}
    try{
      const response=await fetch(spec.url,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(1200000)])})
      if(!response.ok||!response.body)throw Error('Không thể tải mô hình từ Hugging Face.')
      const hash=crypto.createHash('sha256')
      let size=0
      await pipeline(response.body,async function*(stream){
         for await(const buf of stream){
           size+=buf.length
           if(size>spec.maxSize)throw Error('Kích thước mô hình không hợp lệ.')
           hash.update(buf);j.progress=Math.min(99,Math.floor(size/spec.size*100));yield buf
         }
      },fs.createWriteStream(tmp,{flags:'wx'}))
      if(hash.digest('hex')!==spec.sha256)throw Error('Mã SHA-256 của mô hình không khớp.')
      fs.renameSync(tmp,out);return {model:spec.file,id:spec.id,models:listModels()}
    }catch(e){throw Error(j.cancelled?'Đã hủy tải mô hình.':'Chưa tải được Whisper. Kiểm tra kết nối hoặc đặt '+spec.file+' vào thư mục models. '+e.message)}
    finally{delete j.proc;fs.rmSync(tmp,{force:true})}
   })
 }
 case 'proxy':return task('Tạo bản xem trước 720p',async j=>{
   const f=get(b.id),out=path.join(cache,f.id+'.mp4')
   if(free(cache)<300+f.duration*.40)throw Error('Không đủ chỗ tạo bản xem trước. Hãy chuyển thư mục VietCut sang ổ rộng hơn.')
   try{
    await ff(['-v','error',...secure,'-i',f.path,'-map','0:'+f.index,'-map','0:a:0?','-vf','scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-threads','3','-preset','veryfast','-pix_fmt','yuv420p','-crf','23','-c:a','aac','-progress','pipe:1','-y',out],{job:j,line:s=>{let m=s.match(/out_time_us=(\d+)/);if(m)j.progress=Math.floor(+m[1]/10000/f.duration)}})
    f.proxy=true;writeJSON(db,media);return f
   }catch(e){fs.rmSync(out,{force:true});throw e}
 })
 case 'transcribe':return task('Whisper · Nhận giọng nói',async j=>{
   const model=getModel(b.model),dir=path.join(root,'..','models')
   if(!model)throw Error('Chưa có mô hình Whisper. Hãy tải Tiny, Base hoặc Small trước.')
   const lang=/^[a-z]{2,4}$/.test(String(b.language||''))?String(b.language):'vi'
   const Captions=require('./public/captions'),Cuts=require('./public/cuts'),Retime=require('./public/retime')
   const runOne=async(file,start,len,onProg)=>{
    const name=uid()+'.json',fileName=path.join(dir,name)
    try{
     await ff(['-v','error',...secure,'-ss',''+start,'-t',''+len,'-i',file.path,'-vn','-af','whisper=model='+model+':language='+lang+':queue=8:use_gpu=0:format=json:destination='+name,'-progress','pipe:1','-f','null','-'],{job:j,cwd:dir,line:s=>{let m=s.match(/out_time_us=(\d+)/);if(m)onProg(Math.min(1,+m[1]/1e6/len))}})
     const raw=fs.existsSync(fileName)?fs.readFileSync(fileName,'utf8'):''
     return Captions.parseWhisperJSON(raw)
    }finally{fs.rmSync(fileName,{force:true})}
   }
   if(Array.isArray(b.clips)){
    if(!b.clips.length)throw Error('Chưa có đoạn video nào để tạo phụ đề.')
    const allClips=b.clips
    const onlyIdx=Number.isInteger(b.onlyIndex)?b.onlyIndex:-1
    const jobs=[]
    let totalSrc=0,skipped=0
    for(let i=0;i<allClips.length;i++){
     if(onlyIdx>=0&&i!==onlyIdx)continue
     const c=allClips[i],file=get(c.id)
     const start=Math.max(0,+c.start||0),end=Math.min(file.duration,+c.end||file.duration),len=end-start
     if(!file.audio||!(len>=.05)||(c.volume!=null&&+c.volume<=0)){skipped++;continue}
     if(len>3600)throw Error('Mỗi đoạn tối đa 60 phút.')
     jobs.push({i,c,file,start,len})
     totalSrc+=len
    }
    if(!jobs.length)throw Error('Không có đoạn nào có âm thanh (hoặc âm lượng đang bằng 0).')
    const totalTimeline=Cuts.at(allClips,allClips.length)
    const mapped=[]
    let doneSrc=0,wordSource='estimated'
    for(let k=0;k<jobs.length;k++){
     if(j.cancelled)throw Error('Đã hủy.')
     const {i,c,file,start,len}=jobs[k]
     j.stage='Whisper · Đoạn '+(k+1)+'/'+jobs.length
     const parsed=await runOne(file,start,len,frac=>{
      j.progress=Math.min(99,Math.floor((doneSrc+frac*len)/totalSrc*100))
     })
     if(parsed.wordSource==='whisper')wordSource='whisper'
     const clipAt=Cuts.at(allClips,i),clipLimit=Math.min(totalTimeline,clipAt+Retime.duration(c))
     mapped.push(...Captions.mapClipCues(parsed.cues,c,clipAt,clipLimit,Retime))
     doneSrc+=len
     j.progress=Math.min(99,Math.floor(doneSrc/totalSrc*100))
    }
    const titles=Captions.normalize(mapped,{maxChars:b.maxChars||42,mergeShort:b.mergeShort!==false,splitLong:b.splitLong!==false,maxTime:totalTimeline})
    return {titles,srt:Captions.toSRT(titles),wordSource,processed:jobs.length,skipped,model}
   }
   // Backward-compatible single-clip mode
   const file=get(b.id)
   if(!file.audio)throw Error('Video không có âm thanh.')
   const start=Math.max(0,+b.from),len=+b.to-start
   if(!(len>0&&len<=3600))throw Error('Chọn đoạn dài tối đa 60 phút.')
   const parsed=await runOne(file,start,len,frac=>{j.progress=Math.min(99,Math.floor(frac*100))})
   const titles=Captions.normalize(parsed.cues,{maxChars:b.maxChars||42,mergeShort:b.mergeShort!==false,splitLong:b.splitLong!==false,maxTime:len})
   return {srt:Captions.toSRT(titles),titles,wordSource:parsed.wordSource,model}
 })
 case 'export':return task('Chuẩn bị',async j=>{
  const d=exportDir
  if(free(d)<180)throw Error('Ổ lưu còn dưới 180 MB. Hãy chọn thư mục trên ổ khác.')
  const stem=String(b.project.name).replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,65).trim()||'VietCut'
  const file=path.join(d,stem+' - '+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'-'+j.id.slice(0,5)+'.mp4')
  const tmp=path.join(d,'.vietcut-'+j.id+'.part'),tmpdir=fs.mkdtempSync(path.join(cache,'render-'))
  try{
   const monitor=setInterval(()=>{
    try{if(free(d)<100&&j.proc){j.diskLow=true;j.proc.kill()}}catch{}
   },650)
   let info
   try{
    if(b.project.music?.stream&&b.project.music?.streamId){
     const ml=require('./musiclib'),cdir=ml.cacheMusicDir()
     fs.mkdirSync(cdir,{recursive:true})
     const dl=await ml.download(b.project.music.streamId,cdir,j,b.project.music.streamMeta||null)
     const item=await register(dl.file,dl.name)
     ml.saveMeta(item.id,{...dl.entry,lastUsed:new Date().toISOString()})
     b.project={...b.project,music:{...b.project.music,id:item.id,stream:false}}
    }
    info=await render(b.project,get,b.options,j,tmpdir,tmp)
   }
   catch(e){if(j.diskLow)throw Error('Ổ xuất sắp đầy. Chọn ổ đĩa có nhiều chỗ trống hơn.');throw e}
   finally{clearInterval(monitor)}
   if(j.cancelled)throw Error('Đã hủy.')
   const result=await probe(tmp)
   if(!result.video||result.width!==info.w||result.height!==info.h||Math.abs(result.duration-info.total)>.4)throw Error('Tệp xuất chưa đủ khung hình, kiểm tra lại nguồn.')
   fs.renameSync(tmp,file)
   return {file,bytes:fs.statSync(file).size,...info}
  }finally{fs.rmSync(tmp,{force:true});fs.rmSync(tmpdir,{recursive:true,force:true})}
 })
 case 'status':{const j=tasks.get(b.job);if(!j)throw Error('Không tìm thấy tác vụ.');return status(j)}
 case 'cancel':{if(running&&b.job===running.id){running.cancelled=true;running.proc?.kill()}return {ok:true}}
 case 'reveal':{const f=tasks.get(b.job)?.result?.file;if(f)await dialog('reveal',f);return {ok:true}}
 default:throw Error('Lệnh không hợp lệ.')
 }
}
const types={'.mp4':'video/mp4','.mov':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mkv':'video/x-matroska','.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav','.flac':'audio/flac','.ogg':'audio/ogg','.aac':'audio/aac','.opus':'audio/ogg'}
async function handle(q,r){
 try{
  if(q.headers.host!==host||q.headers.origin&&q.headers.origin!=='http://'+host||q.headers['sec-fetch-site']==='cross-site'&&q.headers['sec-fetch-mode']!=='navigate')return json(r,{},403)
  r.setHeader('Cache-Control','no-store')
  r.setHeader('X-Content-Type-Options','nosniff')
  r.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; frame-src https://www.youtube-nocookie.com https://www.youtube.com; img-src 'self' data: https://i.ytimg.com; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'")
  const url=new URL(q.url,'http://'+host),route=url.pathname
  if(q.method==='GET'||q.method==='HEAD'){
   if(route==='/'){r.setHeader('Content-Type','text/html; charset=utf-8');return r.end(fs.readFileSync(path.join(root,'public/index.html'),'utf8').replace('__TOKEN__',secret))}
   if(route==='/health')return json(r,{app:'VietCut',instance:crypto.createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16)})
   if(['/steady.js','/retime.js','/primary.js','/primary.css','/ui.css','/motion.js','/follow.js','/tracks.css','/tracks.js','/cuts.js','/beats.js','/captions.js','/capui.js','/capui.css','/text.css','/textfx.js','/textui.js','/musiclib.css','/musiclib.js','/fx.css','/fx.js','/fxui.js','/app.js','/icons.js','/mark.svg','/coach.js','/coach.css'].includes(route))return serve(q,r,path.join(root,'public',route.slice(1)),route.endsWith('.css')?'text/css':route.endsWith('svg')?'image/svg+xml':'application/javascript')
   if(route.startsWith('/file/')||route.startsWith('/thumb/')){
    if(!['same-origin','none'].includes(q.headers['sec-fetch-site'])&&q.headers['sec-fetch-site'])return json(r,{},403)
    const f=get(route.split('/')[2])
    if(route.startsWith('/thumb/'))return serve(q,r,await thumbnail(f),'image/jpeg')
    const file=f.proxy&&fs.existsSync(path.join(cache,f.id+'.mp4'))?path.join(cache,f.id+'.mp4'):f.path
    return serve(q,r,file,types[path.extname(file).toLowerCase()]||'application/octet-stream')
   }
   if(route.startsWith('/steady-preview/')){
    if(!['same-origin','none'].includes(q.headers['sec-fetch-site'])&&q.headers['sec-fetch-site'])return json(r,{},403)
    const name=route.split('/')[2]
    if(!/^steady-[a-f0-9-]+\.mp4$/.test(name))return json(r,{},404)
    const file=path.join(cache,name)
    if(!fs.existsSync(file))return json(r,{},404)
    return serve(q,r,file,'video/mp4')
   }
   if(route.startsWith('/music-preview/')){
    if(!['same-origin','none'].includes(q.headers['sec-fetch-site'])&&q.headers['sec-fetch-site'])return json(r,{},403)
    const id=route.split('/')[2]
    if(!/^[a-f0-9]{16}$/.test(id))return json(r,{},404)
    const entry=require('./musiclib').getTrack(id)
    if(!entry)return json(r,{},404)
    const hdr={'User-Agent':'VietCutCoach/0.9'}
    if(q.headers.range)hdr.Range=q.headers.range
    const up=await fetch(entry.url,{headers:hdr,redirect:'follow',signal:AbortSignal.timeout(25000)})
    if(!up.ok||!up.body)return json(r,{error:'Không phát thử được bài nhạc.'},502)
    const outHdr={'Content-Type':up.headers.get('content-type')||'audio/mpeg','Accept-Ranges':'bytes'}
    for(const h of ['content-length','content-range'])if(up.headers.get(h))outHdr[h]=up.headers.get(h)
    r.writeHead(up.status===206?206:200,outHdr)
    if(q.method==='HEAD')return r.end()
    const stream=Readable.fromWeb(up.body);r.on('close',()=>stream.destroy());stream.on('error',()=>r.destroy());stream.pipe(r)
    return
   }
   return json(r,{},404)
  }
  if(q.method!=='POST'||q.headers['x-vietcut']!==secret)return json(r,{},403)
  if(route==='/api/upload'){
   const name=path.basename(url.searchParams.get('name')||''),size=+q.headers['content-length']
   if(!allowed.test(name)||!size)throw Error('Định dạng tệp chưa hỗ trợ.')
   if(size/1048576+(size<4194304?100:320)>free(imports))throw Error('Không đủ chỗ để chép tệp. Dùng nút Nhập tệp để đọc trực tiếp từ ổ đĩa.')
   const dest=path.join(imports,uid()+path.extname(name))
   try{await pipeline(q,fs.createWriteStream(dest,{flags:'wx'}));return json(r,await register(dest,name))}
   catch(e){fs.rmSync(dest,{force:true});throw e}
  }
  let chunks=[],size=0
  for await (const data of q){size+=data.length;if(size>2000000)throw Error('Dự án vượt 2 MB.');chunks.push(data)}
  json(r,await action(route.split('/')[2],JSON.parse(Buffer.concat(chunks))))
 }catch(e){if(!r.headersSent)json(r,{error:errText(e)},400);else r.destroy()}
}
 // Create a separate Coach working copy. Studio's timeline is untouched.
 function prepare(b){
  const f=get(b.id)
  if(!f.video)throw Error('Chọn ảnh hoặc video trước.')
  const start=Math.max(0,+b.start||0),end=Math.min(f.duration,+b.end||f.duration)
  if(!(end>start))throw Error('Đoạn chọn quá ngắn.')
  const c={id:f.id,start,end,speed:1,volume:1,sat:1,light:1,contrast:1,zoom:1,fade:0,fit:'cover'}
  const p={id:uid(),name:'Coach · '+f.name.slice(0,48),ratio:['16:9','9:16','1:1','4:5'].includes(b.ratio)?b.ratio:'16:9',clips:[c],music:null,titles:[],overlays:[]}
  writeJSON(projectPath(p.id),p)
  return {id:p.id}
 }
 return {list,handle,prepare,open:id=>JSON.parse(fs.readFileSync(projectPath(id),'utf8'))}
}
