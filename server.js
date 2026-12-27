'use strict'
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pipeline}=require('node:stream/promises')
const {root,run,ff,probe,render,analysis,secure}=require('./engine')
const port=Number(process.env.VIETCUT_PORT||4178), host='127.0.0.1:'+port
const secret=crypto.randomBytes(22).toString('hex'),uid=()=>crypto.randomUUID()
const folder=path.join(root,'data'), cache=path.join(folder,'cache'), imports=path.join(folder,'imports'),projects=path.join(folder,'projects')
const defaults=path.join(root,'exports')
const luts=require('./lut-store').library(folder)
const Cube=require('./public/cube')
let scanning=null,aiBusy=false
for(const dir of [cache,imports,projects,defaults,path.join(root,'models')])fs.mkdirSync(dir,{recursive:true})
function writeJSON(file,data){
 const tmp=file+'.new'
 fs.writeFileSync(tmp,JSON.stringify(data))
 fs.renameSync(tmp,file)
}
const db=path.join(folder,'media.json'),media=fs.existsSync(db)?JSON.parse(fs.readFileSync(db)):Object.create(null)
function get(id){
 const f=Object.hasOwn(media,id)&&media[id]
 if(!f||!fs.existsSync(f.path))throw Error('Tệp gốc đã di chuyển hoặc không còn trên máy.')
 return f
}
const mediaTools=require('./media-tools')
const allowed=/\.(mp4|mov|m4v|mkv|webm|avi|mp3|m4a|aac|ogg|wav|flac|opus|jpe?g|png|webp)$/i
async function register(file,name=path.basename(file),id=uid(),demo=false){
 if(!allowed.test(file))throw Error('Định dạng chưa được hỗ trợ.')
 const still=mediaTools.isStill(file)?file:null
 if(still)file=await mediaTools.photo(still,imports)
 const stat=fs.statSync(file)
 const existing=Object.values(media).find(f=>f.path===file&&f.modified===stat.mtimeMs&&(!demo||f.id===id))
 if(existing)return existing
 const meta=await probe(file)
 const item={id,path:file,name,modified:stat.mtimeMs,demo,...meta,...(still?{still}:{})}
 media[id]=item;writeJSON(db,media)
 return item
}

const errText=e=>String(e.message||e).slice(-650)
function json(r,data,status=200){r.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(data))}
function serve(q,r,file,type){
 const size=fs.statSync(file).size
 const range=q.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
 let start=range?+range[1]:0,end=range?.[2]?Math.min(size-1,+range[2]):size-1
 if(q.headers.range&&/^bytes=-[0-9]+$/.test(q.headers.range))start=Math.max(0,size-Number(q.headers.range.slice(7)))
 if(start>end){r.writeHead(416,{'Content-Range':'bytes */'+size});return r.end()}
 const headers={'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes'}
 if(range||start)headers['Content-Range']='bytes '+start+'-'+end+'/'+size
 r.writeHead(headers['Content-Range']?206:200,headers)
 if(q.method==='HEAD')return r.end()
 const stream=fs.createReadStream(file,{start,end});r.on('close',()=>stream.destroy());stream.on('error',()=>r.destroy());stream.pipe(r)
}
function free(d){const s=fs.statfsSync(d);return Math.floor(s.bavail*s.bsize/1048576)}
const dialog=async(mode,file='')=>{
 if(process.platform!=='win32')throw Error('Hãy kéo thả tệp vào trang.')
 const script=fs.readFileSync(path.join(root,'dialog.ps1'),'utf8')
 const {data}=await run('powershell.exe',['-NoProfile','-STA','-NonInteractive','-Command','& {\n'+script+'\n} '+mode],{env:{...process.env,VC_OUTPUT:file}})
 return data.toString('utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean)
}
const drafts=require('./draft').service(dialog)
const previewFiles=new Map()
function keepPreview(job,file){
 previewFiles.set(job.id,file)
 function drop(id){
  const f=previewFiles.get(id)
  if(f){previewFiles.delete(id);fs.rm(f,{force:true},()=>{})}
 }
 setTimeout(()=>drop(job.id),900000).unref()
 if(previewFiles.size>4)drop(previewFiles.keys().next().value)
}
for(const n of fs.readdirSync(cache)){
 if(/^draft-preview-[a-f0-9-]{36}\.mp4$/.test(n)){
  const f=path.join(cache,n)
  try{if(fs.statSync(f).mtimeMs<Date.now()-900000)fs.rmSync(f,{force:true})}catch{}
 }
}
const getModel=()=>['small','base','tiny'].map(n=>'ggml-'+n+'.bin').find(f=>fs.existsSync(path.join(root,'models',f)))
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
async function thumbnail(f){
 let dest=path.join(cache,f.id+'.jpg')
 if(!fs.existsSync(dest)){
   if(!previewRuns.has(dest))previewRuns.set(dest,ff(['-v','error',...secure,'-ss',''+Math.min(f.duration/5,1),'-i',f.path,'-map','0:'+f.index,'-frames:v','1','-vf','scale=320:180:force_original_aspect_ratio=increase,crop=320:180','-y',dest]).finally(()=>previewRuns.delete(dest)))
   await previewRuns.get(dest)
 }
 return dest
}
async function waveform(f){
 const out=path.join(cache,f.id+'.json')
 if(fs.existsSync(out))return JSON.parse(fs.readFileSync(out))
 const {data}=await ff(['-v','error',...secure,'-i',f.path,'-t','1800','-vn','-ac','1','-ar','2000','-f','s16le','-'])
 let peaks=[],top=1
 for(let j=0;j<600;j++){
  let v=0
  for(let i=Math.floor(data.length/2*j/600)*2;i+1<data.length*(j+1)/600;i+=2)v=Math.max(v,Math.abs(data.readInt16LE(i)))
  peaks.push(v);top=Math.max(top,v)
 }
 peaks=peaks.map(v=>Math.round(v/top*100))
 writeJSON(out,peaks);return peaks
}
const projectPath=id=>{
 if(!/^[a-zA-Z0-9-]{1,60}$/.test(id))throw Error('Mã dự án không hợp lệ.')
 return path.join(projects,id+'.json')
}
function list(){
 return fs.readdirSync(projects).filter(n=>n.endsWith('.json')).map(n=>{
  const f=path.join(projects,n),{id,name}=JSON.parse(fs.readFileSync(f));return {id,name,at:fs.statSync(f).mtimeMs}
 }).sort((a,b)=>b.at-a.at)
}
const coach=require('./coach/server')({media,register,allowed,serve,thumbnail,waveform,get,folder,cache,imports,defaults,db,dialog,host})
async function action(api,b){
 switch(api){
 case 'sheet':return mediaTools.sheet(get(b.id),b)
 case 'convert':return require('./transfer').toStudio(coach.open(b.id),media)
 case 'coachClip':return coach.prepare(b)
 case 'init':return {coach:coach.list(),layerVideo:true,luts:luts.list(),files:Object.values(media),projects:list(),model:getModel()||null,job:running?status(running):null,folder:exportDir,free:free(exportDir)}
  case 'lutRead':return {text:luts.read(b.id)}
  case 'lutScan':{
   if(!scanning)scanning=luts.scan().finally(()=>{scanning=null})
   const result=await scanning
   return {...result,luts:luts.list()}
  }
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
 case 'directorScan':return task('Phân tích video trên máy',j=>require('./director-scan').scan(get(b.id),b.from,b.to,j))
 case 'directorMemory':{
  const D=require('./public/director-core'),file=path.join(folder,'director-style.json')
  if(b.action==='clear'){fs.rmSync(file,{force:true});return D.profile()}
  if(b.action==='save'){
   const p=D.profile(b.profile)
   writeJSON(file,p)
   return p
  }
  if(!fs.existsSync(file))return D.profile()
  try{return D.profile(JSON.parse(fs.readFileSync(file,'utf8')))}
  catch{throw Error('Không đọc được bộ nhớ phong cách. Hãy kiểm tra data/director-style.json.')}
 }
 case 'learnStyle':return task('Đọc màu và điểm cắt',j=>require('./engine').learnStyle(get(b.id),j))
 case 'analyze':return task('Phân tích đoạn phim',j=>analysis(get(b.id),b.from,b.to,b.mode,j))
 case 'model':return task('Tải Whisper Tiny',async j=>{
   const name='ggml-tiny.bin',out=path.join(root,'models',name),tmp=out+'.'+j.id+'.part'
   if(getModel())return {model:getModel()}
   if(free(root)<400)throw Error('Hãy giải phóng dung lượng hoặc chuyển VietCut sang ổ khác.')
   const controller=new AbortController()
   j.proc={kill:()=>controller.abort()}
   try{
     const response=await fetch('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)])})
     if(!response.ok||!response.body)throw Error('Không thể tải mô hình từ Hugging Face.')
     const hash=crypto.createHash('sha256')
     let size=0
     await pipeline(response.body,async function*(stream){
        for await(const buf of stream){
          size+=buf.length
          if(size>80000000)throw Error('Kích thước mô hình không hợp lệ.')
          hash.update(buf);j.progress=Math.min(99,Math.floor(size/777000));yield buf
        }
     },fs.createWriteStream(tmp,{flags:'wx'}))
     if(hash.digest('hex')!=='be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21')throw Error('Mã SHA-256 của mô hình không khớp.')
     fs.renameSync(tmp,out);return {model:name}
   }catch(e){throw Error(j.cancelled?'Đã hủy tải mô hình.':'Chưa tải được Whisper. Kiểm tra kết nối hoặc đặt ggml-tiny.bin vào thư mục models. '+e.message)}
   finally{delete j.proc;fs.rmSync(tmp,{force:true})}
 })
 case 'proxy':return task('Tạo bản xem trước 720p',async j=>{
   const f=get(b.id),out=path.join(cache,f.id+'.mp4')
   if(free(cache)<300+f.duration*.40)throw Error('Không đủ chỗ tạo bản xem trước. Hãy chuyển thư mục VietCut sang ổ rộng hơn.')
   try{
    await ff(['-v','error',...secure,'-i',f.path,'-map','0:'+f.index,'-map','0:a:0?','-vf','scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-threads','3','-preset','veryfast','-pix_fmt','yuv420p','-crf','23','-c:a','aac','-progress','pipe:1','-y',out],{job:j,line:s=>{let m=s.match(/out_time_us=(\d+)/);if(m)j.progress=Math.floor(+m[1]/10000/f.duration)}})
    f.proxy=true;writeJSON(db,media);return f
   }catch(e){fs.rmSync(out,{force:true});throw e}
 })
 case 'transcribe':return task('Whisper • Tiếng Việt',async j=>{
   const model=getModel(),file=get(b.id)
   if(!model)throw Error('Chưa có mô hình Whisper.')
   if(!file.audio)throw Error('Video không có âm thanh.')
   const name=uid()+'.srt',dir=path.join(root,'models'),fileName=path.join(dir,name)
   const start=Math.max(0,+b.from),len=+b.to-start
   if(!(len>0&&len<=3600))throw Error('Chọn đoạn dài tối đa 60 phút.')
   try{
    await ff(['-v','error',...secure,'-ss',''+start,'-t',''+len,'-i',file.path,'-vn','-af','whisper=model='+model+':language=vi:queue=8:use_gpu=0:format=srt:destination='+name,'-progress','pipe:1','-f','null','-'],{job:j,cwd:dir,line:s=>{let m=s.match(/out_time_us=(\d+)/);if(m)j.progress=Math.floor(+m[1]/10000/len)}})
    return {srt:fs.readFileSync(fileName,'utf8')}
   }finally{fs.rmSync(fileName,{force:true})}
 })
 case 'localPrompt':{
  const call=async(route,body)=>{
   try{
    const res=await fetch('http://127.0.0.1:11434/api/'+route,{redirect:'error',signal:AbortSignal.timeout(body?60000:2000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
    if(res.ok)return await res.json()
   }catch{}
   throw Error('Ollama chưa phản hồi. Bạn vẫn có thể dùng Lệnh nhanh.')
  }
  const local='Qwen2.5 0.5B · CPU',runner=path.join(root,'models','local-ai','suggest.mjs')
  const installed=fs.existsSync(runner)&&fs.existsSync(path.join(root,'models','local-ai','qwen05.gguf'))
  const models=(await call('tags').catch(()=>({models:[]}))).models.filter(m=>!m.remote_host&&!m.remote_model&&!/cloud/i.test(m.name)&&m.size>0).map(m=>m.name)
  const big='Qwen2.5 1.5B · CPU'
  const hasBig=installed&&fs.existsSync(path.join(root,'models','local-ai','qwen15.gguf'))
  if(installed)models.unshift(local)
  if(hasBig)models.splice(1,0,big)
  if(!b.model)return {models}
  if(!models.includes(b.model))throw Error('Chọn mô hình cục bộ.')
  const allowed=['glitch','vhs','rung','rgb','bloom','phim nhựa','neon','phản chiếu','chia 3','đập nhịp','lấy nét','lia','chớp trắng','chớp đen','hòa tan','giọng trầm','robot','bass','lofi','rõ giọng']
  if(b.model===local&&installed||b.model===big&&hasBig){
   if(aiBusy)throw Error('AI đang xử lý lệnh trước.')
   aiBusy=true
   try{
    const answer=await new Promise((resolve,reject)=>{
     const p=require('node:child_process').execFile(process.execPath,[runner],{windowsHide:true,timeout:90000,maxBuffer:1048576},(err,stdout)=>{
      if(err)return reject(Error('Chưa chạy được Qwen. Kiểm tra RAM hoặc thử lại sau.'))
      resolve(stdout.split('VC_RESULT=').at(-1))
     })
     p.stdin.on('error',()=>{})
     p.stdin.end(JSON.stringify({large:b.model===big,prompt:String(b.prompt||'').slice(0,300),allowed}))
    })
    const edits=JSON.parse(answer).edits
    const suggestion=[...new Set(edits.filter(x=>allowed.includes(x)))].slice(0,3).join(', ')
    if(!suggestion)throw Error('Chưa có gợi ý.')
    return {suggestion}
   }finally{aiBusy=false}
  }
  const r=await call('chat',{model:b.model,stream:false,format:'json',options:{temperature:0,num_predict:80},messages:[{role:'system',content:'Trả JSON {"edits":[]} chọn tối đa 4 lệnh dựng video từ danh sách sau. Không phù hợp thì để rỗng. '+allowed.join(', ')},{role:'user',content:String(b.prompt||'').slice(0,500)}]})
  let edits
  try{edits=JSON.parse(r.message.content).edits}catch{}
  const suggestion=Array.isArray(edits)?[...new Set(edits.filter(x=>allowed.includes(x)))].slice(0,4).join(', '):''
  if(!suggestion)throw Error('Chưa có gợi ý phù hợp.')
  return {suggestion}
 }
 case 'draftList':return {items:drafts.list(),folder:exportDir,free:free(exportDir)}
 case 'draftSelect':return drafts.select()
 case 'draftInfo':return drafts.inspect(b)
 case 'draftFind':return drafts.find(b)
 case 'draftLink':return drafts.link(b)
 case 'stylePreview':
 case 'draftExport':
 case 'export':{
  const draft=api==='draftExport'?drafts.exportPlan(b):null
  const preview=api==='stylePreview'||!!draft&&b.preview===true
  if(api==='stylePreview'){
   if(!b.project?.clips?.length||b.project.clips.length>12)throw Error('Chọn tối đa 12 đoạn xem trước.')
   b.project={name:'Xem mẫu',ratio:b.project.ratio,clips:b.project.clips}
   if(require('./engine').normalize(b.project,get).total>10)throw Error('Bản thử quá dài.')
   b.options={height:720,fps:30}
  }
  const d=preview?cache:exportDir
  return task(preview?'Tạo bản xem thử':'Chuẩn bị',async j=>{
  if(free(d)<180)throw Error('Ổ lưu còn dưới 180 MB. Hãy chọn thư mục trên ổ khác.')
  const stem=String(draft?'VietCut - '+draft.name:b.project.name).replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,65).trim()||'VietCut'
  const file=preview?path.join(cache,'draft-preview-'+j.id+'.mp4'):path.join(d,stem+' - '+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'-'+j.id.slice(0,5)+'.mp4')
  const tmp=path.join(d,'.vietcut-'+j.id+'.part'),tmpdir=fs.mkdtempSync(path.join(cache,'render-'))
  try{
   const monitor=setInterval(()=>{
    try{if(free(d)<100&&j.proc){j.diskLow=true;j.proc.kill()}}catch{}
   },650)
   let info
   try{
    info=draft?await require('./draft-render').render(draft,{height:b.height,preview,from:b.from,intel:b.intel===true},j,tmpdir,tmp):await render(b.project,get,b.options,j,tmpdir,tmp)
   }
   catch(e){if(j.diskLow)throw Error('Ổ xuất sắp đầy. Chọn ổ đĩa có nhiều chỗ trống hơn.');throw e}
   finally{clearInterval(monitor)}
   if(j.cancelled)throw Error('Đã hủy.')
   const result=await probe(tmp)
   if(!result.video||result.width!==info.w||result.height!==info.h||Math.abs(result.duration-info.total)>.4)throw Error('Tệp xuất chưa đủ khung hình, kiểm tra lại nguồn.')
   if(j.cancelled)throw Error('Đã hủy.')
   fs.renameSync(tmp,file)
   if(preview){keepPreview(j,file);return {preview:'/draft-preview/'+j.id,...info}}
   return {file,bytes:fs.statSync(file).size,...info}
  }finally{fs.rmSync(tmp,{force:true});fs.rmSync(tmpdir,{recursive:true,force:true})}
  })
 }
 case 'status':{const j=tasks.get(b.job);if(!j)throw Error('Không tìm thấy tác vụ.');return status(j)}
 case 'cancel':{if(running&&b.job===running.id){running.cancelled=true;running.proc?.kill()}return {ok:true}}
 case 'reveal':{const f=tasks.get(b.job)?.result?.file;if(f)await dialog('reveal',f);return {ok:true}}
 default:throw Error('Lệnh không hợp lệ.')
 }
}
const types={'.mp4':'video/mp4','.mov':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mkv':'video/x-matroska','.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav','.flac':'audio/flac','.ogg':'audio/ogg','.aac':'audio/aac','.opus':'audio/ogg'}
const server=http.createServer(async(q,r)=>{
 try{
  if(q.headers.host!==host||q.headers.origin&&q.headers.origin!=='http://'+host||q.headers['sec-fetch-site']==='cross-site'&&q.headers['sec-fetch-mode']!=='navigate')return json(r,{},403)
  r.setHeader('Cache-Control','no-store')
  r.setHeader('X-Content-Type-Options','nosniff')
  r.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'")
  const url=new URL(q.url,'http://'+host),route=url.pathname
  if(route.startsWith('/coach/')){q.url=q.url.slice(6);return coach.handle(q,r)}
  if(q.method==='GET'||q.method==='HEAD'){
   if(route==='/'){r.setHeader('Content-Type','text/html; charset=utf-8');return r.end(fs.readFileSync(path.join(root,'public/index.html'),'utf8').replace('__TOKEN__',secret))}
   if(route==='/health')return json(r,{app:'VietCut',instance:crypto.createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16)})
   if(route.startsWith('/draft-preview/')){
    if(!['same-origin','none'].includes(q.headers['sec-fetch-site'])&&q.headers['sec-fetch-site'])return json(r,{},403)
    const file=previewFiles.get(route.slice('/draft-preview/'.length))
    return file&&fs.existsSync(file)?serve(q,r,file,'video/mp4'):json(r,{},404)
   }
   if(['/director.css','/director-core.js','/director-ui.js','/ui.css','/draft-ui.js','/fx-manager.css','/fx-manager.js','/fx-plan.js','/cube.js','/app.js','/icons.js','/effects.js','/canvas-fx.js','/audio-fx.js','/mark.svg'].includes(route))return serve(q,r,path.join(root,'public',route.slice(1)),route.endsWith('.css')?'text/css':route.endsWith('svg')?'image/svg+xml':'application/javascript')
   if(route.startsWith('/file/')||route.startsWith('/thumb/')){
    if(!['same-origin','none'].includes(q.headers['sec-fetch-site'])&&q.headers['sec-fetch-site'])return json(r,{},403)
    const f=get(route.split('/')[2])
    if(route.startsWith('/thumb/'))return serve(q,r,await thumbnail(f),'image/jpeg')
    const file=f.proxy&&fs.existsSync(path.join(cache,f.id+'.mp4'))?path.join(cache,f.id+'.mp4'):f.path
    return serve(q,r,file,types[path.extname(file).toLowerCase()]||'application/octet-stream')
   }
   return json(r,{},404)
  }
  if(q.method!=='POST'||q.headers['x-vietcut']!==secret)return json(r,{},403)
  if(route==='/api/lutImport'){
   const name=url.searchParams.get('name')||''
   if(!/\.cube$/i.test(name)||!+q.headers['content-length']||+q.headers['content-length']>Cube.maxBytes)throw Error('Chọn tệp .cube 3D tối đa 12 MB.')
   const chunks=[];let bytes=0
   for await(const block of q){
    bytes+=block.length
    if(bytes>Cube.maxBytes)throw Error('LUT vượt quá 12 MB.')
    chunks.push(block)
   }
   return json(r,luts.add(name,Buffer.concat(chunks).toString('utf8')))
  }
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
})
server.on('error',e=>{console.error(e.message);process.exit(1)})
async function main(){
 const names=['Hoàng hôn','Bình minh','Chạng vạng']
 for(let i=0;i<3;i++)await register(path.join(root,'demo','scene'+i+'.mp4'),names[i]+'.mp4','demo'+i,true)
 await register(path.join(root,'demo','Twilight.m4a'),'Twilight.m4a','demo3',true)
 await register(path.join(root,'demo','portrait.jpg'),'Chân dung NASA.jpg','demo4',true)
 server.listen(port,'127.0.0.1',()=>console.log('VietCut Studio   http://'+host+'   |   Ctrl+C de dung'))
}
main().catch(e=>{console.error(errText(e));process.exit(1)})
