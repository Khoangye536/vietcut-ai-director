'use strict'
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Transform}=require('node:stream')
const {ff,probe,secure,root}=require('./engine')
const tools=path.join(root,'portrait')
const bound=(v,a,b,d)=>Number.isFinite(+v)?Math.max(a,Math.min(b,+v)):d
const even=x=>Math.max(2,Math.round(x/2)*2)
const disk=dir=>{const st=fs.statfsSync(dir);return st.bsize*st.bavail/1048576}
const fail=text=>{throw Error(text)}
const encoded=buf=>'data:image/jpeg;base64,'+buf.toString('base64')
const input=(file,start,len)=>[...secure,'-threads','2','-ss',String(start),'-t',String(len),'-i',file.path]
function parseFix(fix){
 if(Buffer.isBuffer(fix)&&fix.length===36864)return fix
 if(typeof fix==='string'&&fix.length===49152){
  const correction=Buffer.from(fix,'base64')
  if(correction.length===36864)return correction
 }
 return null
}
function options(file,b,get){
 if(!file.video)fail('Hãy chọn đoạn có hình người.')
 const from=bound(b.from,0,file.duration,0),to=bound(b.to,from,file.duration,file.duration)
 const time=bound(b.time,from,Math.max(from,to-.09),from)
 const mode=['blur','color','green','scene','alpha'].includes(b.mode)?b.mode:'blur'
 const bg=mode==='scene'&&get?get(b.background):null
 if(bg&&!bg.video)fail('Hãy chọn một video làm nền.')
 return {
  from,to,time,mode,bg,
  color:mode==='green'?'00ff00':/^#[a-f0-9]{6}$/i.test(b.color)?b.color.slice(1):'274d68',
  soft:bound(b.soft,2,50,37)/100,
  threshold:bound(b.threshold,12,88,51)/100,
  hz:b.detail?24:12,
  stabilize:bound(b.stabilize,0,100,50),
  refine:b.refine!==false,
  hair:bound(b.hair,0,100,0),
  despill:['auto','green','blue'].includes(b.despill)?b.despill:'none',
  fix:parseFix(b.fix)
 }
}
function smoothStream(o,onFrame){
 const N=256*144,s=(o.stabilize||0)/100
 const low=18+30*s,high=85+55*s,span=Math.max(1,high-low)
 const prev=new Float32Array(N)
 let carry=Buffer.alloc(0),frames=0
 return new Transform({
  transform(chunk,_,cb){
   const buf=carry.length?Buffer.concat([carry,chunk]):chunk
   let off=0
   while(off+N<=buf.length){
    const out=Buffer.allocUnsafe(N)
    if(frames===0||s<=0){
     for(let i=0;i<N;i++){
      const fx=o.fix?o.fix[i]:0
      const v=fx===1?0:fx===2?255:buf[off+i]
      prev[i]=v;out[i]=v
     }
    }else{
     for(let i=0;i<N;i++){
      const fx=o.fix?o.fix[i]:0
      if(fx===1){prev[i]=0;out[i]=0;continue}
      if(fx===2){prev[i]=255;out[i]=255;continue}
      const cur=buf[off+i],p=prev[i],d=Math.abs(cur-p)
      let v
      if(d<6*s)v=p
      else{
       const m=Math.max(0,Math.min(1,(d-low)/span))
       const w=.82*s*(1-m)
       v=p*w+cur*(1-w)
      }
      prev[i]=v;out[i]=Math.round(v)
     }
    }
    frames++;onFrame(frames)
    this.push(out)
    off+=N
   }
   carry=off<buf.length?Buffer.from(buf.subarray(off)):Buffer.alloc(0)
   cb()
  }
 })
}
// Decode and infer in a bounded pipeline. Only a compressed one-channel
// matte goes to the temporary directory, never uncompressed source frames.
async function findMask(file,o,dir,j,still,outName='matte.mkv'){
 const span=still ? .6 : o.to-o.from
 const len=Math.max(span,.1)
 const children=[]
 let err='',firstError,frames=0
 function stop(){for(const p of children)if(p.exitCode===null)p.kill()}
 if(j)j.proc={kill:stop}
 const exits=[]
 function child(bin,args,cwd){
  const p=spawn(bin,args,{cwd,windowsHide:true,stdio:['pipe','pipe','pipe']})
  children.push(p)
  p.stderr.on('data',b=>err=(err+b.toString()).slice(-900))
  p.stdin.on('error',()=>{});p.stdout.on('error',()=>{})
  exits.push(new Promise(resolve=>{
   p.on('error',e=>{firstError??=e.message;stop();resolve()})
   p.on('close',code=>{if(code!==0){firstError??=err||'Lỗi xử lý hình người ('+code+').';stop()}resolve()})
  }))
  return p
 }
 if(j?.cancelled)fail('Đã hủy.')
 const raw=child('ffmpeg',['-nostdin','-v','error',...input(file,still?o.time:o.from,len),'-map','0:'+file.index,'-an','-vf',(still?'':'fps='+o.hz+':round=up,')+'scale=256:144:flags=bilinear,format=rgb24',...(still?['-frames:v','1']:[]),'-f','rawvideo','pipe:1'],dir)
 const ai=child(path.join(tools,'portrait.exe'),[String(o.soft),String(o.threshold),...(o.fix?['fix.bin']:[])],tools)
 const encode=child('ffmpeg',['-v','error','-f','rawvideo','-pix_fmt','gray','-s','256x144','-framerate',String(o.hz),'-i','pipe:0','-c:v','ffv1','-threads','1','-y',outName],dir)
 if(o.fix)ai.stdin.write(o.fix)
 raw.stdout.pipe(ai.stdin)
 const smoother=smoothStream(still?{...o,stabilize:0}:o,n=>{
  frames=n
  if(j)j.progress=Math.min(64,Math.round(64*frames/(len*o.hz)))
 })
 smoother.on('error',()=>{})
 ai.stdout.pipe(smoother).pipe(encode.stdin)
 await Promise.all(exits)
 if(j?.cancelled)fail('Đã hủy.')
 if(firstError||!frames)fail(firstError||'Không đọc được khung hình. Hãy thử một thời điểm khác.')
}
// Reusable cached grayscale mask generator for downstream features (e.g. text behind person).
async function mask(file,from,to,opts={},job={}){
 if(!file?.video)fail('Hãy chọn đoạn có hình người.')
 const o=options(file,{...opts,from,to},null)
 if(o.to-o.from<.065)fail('Chọn đoạn dài hơn một khung hình.')
 const cacheDir=opts.cacheDir||path.join(root,'data','cache')
 fs.mkdirSync(cacheDir,{recursive:true})
 const mtime=file.modified??fs.statSync(file.path).mtimeMs
 const fixHash=o.fix?crypto.createHash('sha256').update(o.fix).digest('hex').slice(0,16):''
 const key=crypto.createHash('sha256').update(JSON.stringify([
  path.resolve(file.path),mtime,+o.from.toFixed(4),+o.to.toFixed(4),
  o.soft,o.threshold,o.hz,o.stabilize,fixHash
 ])).digest('hex').slice(0,24)
 const dest=path.join(cacheDir,'mask-'+key+'.mkv')
 if(fs.statSync(dest,{throwIfNoEntry:false})?.size>0){
  if(job)job.progress=64
  return dest
 }
 if(disk(cacheDir)<60)fail('Thiếu dung lượng lưu bộ đệm mặt nạ.')
 const tmpName='.mask-'+key+'-'+crypto.randomUUID().slice(0,8)+'.mkv'
 const tmpPath=path.join(cacheDir,tmpName)
 try{
  if(job)job.stage='Tách mặt nạ người'
  await findMask(file,o,cacheDir,job,false,tmpName)
  if(job?.cancelled)fail('Đã hủy.')
  fs.renameSync(tmpPath,dest)
  return dest
 }finally{
  fs.rmSync(tmpPath,{force:true})
 }
}
function graph(file,o,preview){
 const max=preview?900:3840
 const ratio=Math.min(1,max/Math.max(file.width,file.height))
 const w=even(file.width*ratio),h=even(file.height*ratio)
 const scale='scale='+w+':'+h+',setsar=1'
 const filters=['[0:'+file.index+']setpts=PTS-STARTPTS,'+scale+',format=yuv420p[vid]']
 if(o.refine){
  const hAmt=(o.hair||0)/100
  const rBase=Math.max(2,Math.min(8,Math.round(Math.min(w,h)/140)))
  const r=hAmt>0?Math.max(2,Math.round(rBase*(1-.45*hAmt))):rBase
  const sub=Math.max(2,Math.min(r,w>=1200&&hAmt<.5?4:2))
  const eps=hAmt>0?Number((.004*(1-.75*hAmt)).toFixed(5)):.004
  if(o.mode==='blur'){
   const radius=Math.max(1,Math.min(38,Math.round(Math.min(w,h)*.028)))
   filters.push('[vid]split=3[front0][back][g0]','[g0]format=gray[guide]','[back]boxblur='+radius+':2[bg]')
  }else{
   filters.push('[vid]split=2[front0][g0]','[g0]format=gray[guide]')
   if(o.mode==='scene')filters.push('[2:'+o.bg.index+']setpts=PTS-STARTPTS,scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1,format=yuv420p[bg]')
   else if(o.mode!=='alpha'||preview)filters.push('color=0x'+(o.mode==='alpha'?'272b3b':o.color)+':s='+w+'x'+h+':r=30[bg]')
  }
  const hairLut=hAmt>0?",lut=y='clip((val-"+Math.round(14*hAmt)+")*255/"+Math.max(1,255-Math.round(24*hAmt))+",0,255)'":''
  filters.push('[1:v]setpts=PTS-STARTPTS,scale='+w+':'+h+':flags=bilinear,format=gray[m0]','[guide][m0]guided=radius='+r+':eps='+eps+':mode=fast:sub='+sub+':guidance=on'+hairLut+'[mask0]')
 }else{
  filters.push('[1:v]setpts=PTS-STARTPTS,scale='+w+':'+h+':flags=bilinear,format=gray,gblur=sigma=1.4[mask0]')
  if(o.mode==='blur'){
   const radius=Math.max(1,Math.min(38,Math.round(Math.min(w,h)*.028)))
   filters.push('[vid]split=2[front0][back]','[back]boxblur='+radius+':2[bg]')
  }else{
   filters.push('[vid]null[front0]')
   if(o.mode==='scene')filters.push('[2:'+o.bg.index+']setpts=PTS-STARTPTS,scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1,format=yuv420p[bg]')
   else if(o.mode!=='alpha'||preview)filters.push('color=0x'+(o.mode==='alpha'?'272b3b':o.color)+':s='+w+'x'+h+':r=30[bg]')
  }
 }
 let frontTag='[front0]',maskTag='[mask0]'
 if(o.despill==='green'||o.despill==='blue'){
  filters.push('[front0]format=gbrp,despill=type='+o.despill+':mix=0.55:expand=0.22,format=yuv420p[frontClean]')
  frontTag='[frontClean]'
 }else if(o.despill==='auto'){
  // Universal edge color decontamination: pull semi-transparent hair fringe RGB toward interior foreground color.
  filters.push('[mask0]split=2[maskUse][maskEdge]')
  filters.push("[maskEdge]lut=y='if(lt(val,8),0,if(gt(val,242),0,min(255,4*min(val,255-val))))',gblur=sigma=1,format=gbrp[edgeBand]")
  filters.push('[front0]format=gbrp,split=2[fgRaw][fgForMed]')
  filters.push('[fgForMed]median=radius=3[fgMed]')
  filters.push('[fgRaw][fgMed][edgeBand]maskedmerge,format=yuv420p[frontClean]')
  frontTag='[frontClean]';maskTag='[maskUse]'
 }
 filters.push(frontTag+maskTag+'alphamerge=repeatlast=1[fg]')
 if(o.mode==='alpha'&&!preview)filters.push('[fg]format=yuva420p[out]')
 else filters.push('[bg][fg]overlay=shortest=1:format=yuv420[out]')
 return filters.join(';')
}
async function removeBackground({file,b,get,base,job,preview}){
 const o=options(file,b,get),len=o.to-o.from
 if(len<.065)fail('Chọn đoạn dài hơn một khung hình.')
 if(disk(base)<(preview?50:190+len*.58))fail('Thiếu dung lượng. Bấm Đổi thư mục, chọn ổ đĩa rộng hơn hoặc tách một đoạn ngắn.')
 const dir=fs.mkdtempSync(path.join(base,'.nen-'))
 const dest=path.join(base,'VietCut-'+(o.mode==='alpha'?'trong-suot':'doi-nen')+'-'+job.id.slice(0,10)+(o.mode==='alpha'?'.webm':'.mp4'))
 let ok=false
 const timer=setInterval(()=>{try{if(!preview&&disk(base)<130){job.diskLow=true;job.proc?.kill()}}catch{}},700)
 try{
  job.stage='Tách người trên máy'
  await findMask(file,o,dir,job,preview)
  if(job.cancelled)fail('Đã hủy.')
  const args=['-v','error','-filter_complex_threads','2',...input(file,preview?o.time:o.from,preview ? .6 : len),'-i','matte.mkv']
  if(o.bg)args.push(...secure,'-threads','2','-stream_loop','-1','-i',o.bg.path)
  args.push('-filter_complex',graph(file,o,preview),'-map','[out]')
  if(preview){
   const image=await ff([...args,'-frames:v','1','-c:v','mjpeg','-q:v','3','-f','image2pipe','-'],{cwd:dir,job})
   const orig=await ff(['-v','error',...input(file,o.time,.6),'-map','0:'+file.index,'-frames:v','1','-vf','scale=900:900:force_original_aspect_ratio=decrease:force_divisible_by=2','-q:v','3','-c:v','mjpeg','-f','image2pipe','-'],{cwd:dir,job})
   const mRaw=await ff(['-v','error','-i','matte.mkv','-frames:v','1','-f','rawvideo','-pix_fmt','gray','-'],{cwd:dir,job})
   if(!image.data.length||!orig.data.length)fail('Không lấy được ảnh xem thử. Hãy chọn thời điểm khác.')
   const coverage=mRaw.data.reduce((s,x)=>s+x,0)/(255*mRaw.data.length)
   return {before:encoded(orig.data),after:encoded(image.data),coverage}
  }
  job.stage='Ghép nền và giữ âm thanh'
  const alpha=o.mode==='alpha'
  await ff([...args,'-map','0:a:0?','-t',String(len),'-progress','pipe:1','-threads','3',
   ...(alpha?['-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-deadline','realtime','-cpu-used','5','-crf','28','-b:v','0','-c:a','libopus']:
   ['-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart','-c:a','aac']),'-b:a','160k','-n',dest],
   {cwd:dir,job,line:s=>{const v=s.match(/out_time_us=(\d+)/);if(v)job.progress=65+Math.min(34,Math.round(34*Number(v[1])/1e6/len))}})
  if(job.cancelled)fail('Đã hủy.')
  const check=await probe(dest)
  if(!check.video||Math.abs(check.duration-len)>.26||file.audio&&!check.audio)fail('Độ dài hoặc âm thanh không khớp. Chưa thay clip gốc.')
  ok=true
  return {file:dest,alpha}
 }catch(e){if(job.diskLow)fail('Ổ đĩa sắp đầy, đã dừng để bảo vệ dữ liệu.');throw e}
 finally{
  clearInterval(timer)
  if(!ok&&!preview)fs.rmSync(dest,{force:true})
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
 }
}
// Fast single-frame PNG foreground cutout for browser preview of behind-person text.
async function personFrame({file,time=0,max=640}){
 if(!file?.video)fail('Hãy chọn đoạn có hình người.')
 const o=options(file,{from:0,to:file.duration,time,mode:'alpha',refine:true,stabilize:0},null)
 const cacheDir=path.join(root,'data','cache')
 fs.mkdirSync(cacheDir,{recursive:true})
 const dir=fs.mkdtempSync(path.join(cacheDir,'.pf-'))
 try{
  await findMask(file,o,dir,null,true)
  const ratio=Math.min(1,max/Math.max(file.width,file.height))
  const w=even(file.width*ratio),h=even(file.height*ratio)
  const r=Math.max(2,Math.min(6,Math.round(Math.min(w,h)/140)))
  const sub=Math.max(2,Math.min(r,2))
  const fg=[
   '[0:'+file.index+']setpts=PTS-STARTPTS,scale='+w+':'+h+',setsar=1,format=rgba,split=2[front][g0]',
   '[g0]format=gray[guide]',
   '[1:v]setpts=PTS-STARTPTS,scale='+w+':'+h+':flags=bilinear,format=gray[m0]',
   '[guide][m0]guided=radius='+r+':eps=0.004:mode=fast:sub='+sub+':guidance=on[mask]',
   '[front][mask]alphamerge=repeatlast=1[out]'
  ].join(';')
  const {data}=await ff(['-v','error','-filter_complex_threads','2',...input(file,o.time,.6),'-i','matte.mkv','-filter_complex',fg,'-map','[out]','-frames:v','1','-c:v','png','-f','image2pipe','-'],{cwd:dir})
  if(!data.length)fail('Không tạo được lớp người xem trước.')
  return 'data:image/png;base64,'+data.toString('base64')
 }finally{
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
 }
}
module.exports={removeBackground,mask,personFrame}
