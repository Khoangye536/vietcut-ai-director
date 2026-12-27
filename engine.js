'use strict'
const fs=require('node:fs'), path=require('node:path'), {spawn}=require('node:child_process')
const FX=require('./public/effects')
const root=__dirname
const Cube=require('./public/cube'),luts=require('./lut-store').library(path.join(root,'data'))
const fmt='mov,matroska,webm,avi,mp3,wav,ogg,aac,flac,mov,mp4,m4a,3gp,3g2,mj2'
const secure=['-protocol_whitelist','file','-format_whitelist',fmt]
const run=(bin,args,opt={})=>new Promise((resolve,reject)=>{
 const p=spawn(bin,args,{cwd:opt.cwd||root,windowsHide:true,stdio:['ignore','pipe','pipe'],env:opt.env||process.env})
 const chunks=[];let size=0,err='',over=false
 if(opt.job){opt.job.proc=p;if(opt.job.cancelled)p.kill()}
 p.on('error',reject)
 p.stdout.on('data',d=>{
   if(opt.line)return opt.line(d.toString())
   size+=d.length
   if(size>(opt.limit||16*1024*1024)){over=true;p.kill()}else chunks.push(d)
 })
 p.stderr.on('data',d=>{err=(err+d).slice(-200000)})
 p.once('close',code=>{
  if(opt.job)delete opt.job.proc
  if(opt.job?.cancelled)return reject(Error('Đã hủy.'))
  if(over)return reject(Error('Tệp quá dài để phân tích. Hãy chọn một đoạn ngắn hơn.'))
  if(code!==0)return reject(Error(err.slice(-3800)||bin+' dừng trước khi hoàn thành.'))
  resolve({data:Buffer.concat(chunks),err})
 })
})
const ff=(args,opt)=>run('ffmpeg',['-nostdin','-hide_banner','-nostats',...args],opt)
const clamp=(n,min,max,def=min)=>Number.isFinite(+n)?Math.min(max,Math.max(min,+n)):def
const dec=n=>+n.toFixed(5)
async function probe(file){
 const r=await run('ffprobe',['-v','error',...secure,'-show_format','-show_streams','-of','json',file])
 const {streams,format}=JSON.parse(r.data)
 const v=streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic),a=streams.find(s=>s.codec_type==='audio')
 const duration=Number(v?.duration)||Number(format.duration)||Number(a?.duration)
 if(!(duration>0&&duration<86400)||(!v&&!a))throw Error('Không đọc được thời lượng hoặc tệp không có hình và tiếng.')
 let width=v?.width,height=v?.height
 if(Math.abs(v?.side_data_list?.find(x=>x.rotation)?.rotation)%180===90)[width,height]=[height,width]
 return {duration,width,height,video:!!v,audio:!!a,codec:v?.codec_name||a?.codec_name,index:v?.index,ac:a?.codec_name}
}
function dimensions(ratio,h){
 if(![720,1080,2160].includes(h))h=1080
 const w=h*16/9
 return ratio==='9:16'?[h,w]:ratio==='1:1'?[h,h]:ratio==='4:5'?[h,h*5/4]:[w,h]
}
function normalize(project,get,fps=30){
 if(!project||!Array.isArray(project.clips)||!project.clips.length)throw Error('Thêm video vào dòng thời gian trước.')
 if(project.clips.length>60)throw Error('Tối đa 60 đoạn mỗi lần xuất. Hãy chia dự án thành nhiều phần.')
 const prepare=c=>{
  const file=get(c.id)
  if(!file?.video)throw Error('Không tìm thấy video gốc.')
  const start=clamp(c.start,0,file.duration),end=clamp(c.end,start,file.duration,file.duration),speed=clamp(c.speed,.5,2,1)
  if(end-start<.031)throw Error('Đoạn video quá ngắn.')
  const frames=Math.max(1,Math.round((end-start)/speed*fps))
  const dur=frames/fps
  return {file,start,end,speed,frames,dur,volume:clamp(c.volume,0,2,1),zoom:clamp(c.zoom,1,2,1),light:clamp(c.light,0.5,1.5,1),contrast:clamp(c.contrast,0.5,1.5,1),sat:clamp(c.sat,0,2,1),fade:clamp(c.fade,0,Math.min(2,dur/2)),fit:c.fit==='contain',...FX.normalizeClipFx(c)}
 }
 const clips=project.clips.map(prepare)
 const layout=FX.computeTimeline(clips,fps)
 clips.forEach((c,i)=>{c.overlap=layout.items[i].overlap})
 const raw=Array.isArray(project.overlays)?project.overlays:[]
 const overlays=raw.filter(c=>clamp(c.at,0,86400)<layout.total).map(c=>({
  ...prepare(c),id:c.id,at:clamp(c.at,0,86400),row:c.row,size:c.size,x:c.x,y:c.y,opacity:c.opacity
 }))
 const {lanes}=FX.layerRows(overlays)
 overlays.forEach((c,i)=>{c.row=lanes[i]})
 overlays.sort((a,b)=>a.row-b.row)
 return {clips,total:layout.total,layout,overlays}
}
function writeAssTitles(titles,dir,w,h){
 if(!Array.isArray(titles))return false
 if(titles.length>400)throw Error('Chỉ hỗ trợ tối đa 400 dòng chữ.')
 const ass=FX.buildASS(titles,w,h)
 if(!ass)return false
 fs.writeFileSync(path.join(dir,'titles.ass'),'\uFEFF'+ass,'utf8')
 return true
}
async function render(project,get,options,job,dir,dest){
 const fps=[24,25,30,60].includes(options.fps)?options.fps:30
 const [w,h]=dimensions(project.ratio,options.height)
 const {clips,total,overlays,layout}=normalize(project,get,fps)
 let args=['-v','error','-filter_complex_threads','2'],filters=[],parts=''
 const even=n=>Math.ceil(n/2)*2
 // Keep project inputs out of FFmpeg syntax. Only generated filenames go in the graph.
 const written=new Set()
 function prepare(c,idx,width,height,overlay=false){
  c.decorFiles={}
  for(const item of c.fxStack){
   if(!FX.seasonalFX.some(x=>x.id===item.id))continue
   const file='decor'+idx+item.id+'.ass'
   const loop=Math.min(c.dur,10)
   const pieces=FX.decorations(item.id,width,height,loop,item.intensity,item.speed)
   fs.writeFileSync(path.join(dir,file),FX.decorASS(pieces,width,height))
   c.decorFiles[item.id]=file
  }
  if(c.lutId&&c.lutMix>0){
   const key=c.lutId+'-'+c.lutMix
   const name='color'+idx+'.cube'
   if(!lutFiles.has(key)){
    const cube=Cube.parse(luts.read(c.lutId))
    fs.writeFileSync(path.join(dir,name),Cube.serialize(cube,c.lutMix))
    lutFiles.set(key,name)
   }
   c.lutFile=lutFiles.get(key)
  }
  if(c.mask!=='none'){
   const name='mask'+c.mask+'_'+Math.round(c.maskSize*1000)+'_'+width+'x'+height+'.pgm'
   if(!written.has(name)){
    const w=Math.min(width,1024),h=Math.max(2,Math.round(w*height/width))
    const alpha=FX.maskAlpha(c.mask,c.maskSize,w,h)
    fs.writeFileSync(path.join(dir,name),Buffer.concat([Buffer.from('P5\n'+w+' '+h+'\n255\n'),Buffer.from(alpha)]))
    written.add(name)
   }
   c.maskFile=name;c.maskOverlay=overlay
  }
 }
 function input(c){
  const file=c.file,span=String(dec(c.end-c.start))
  if(file.still&&fs.existsSync(file.still)){
   args.push('-protocol_whitelist','file','-threads','1','-f','image2','-pattern_type','none','-loop','1','-framerate',String(fps),'-t',span,'-i',file.still)
  }else args.push(...secure,'-threads','1','-ss',String(dec(c.start)),'-t',span,'-i',file.path)
 }
 const lutFiles=new Map()
 clips.forEach((c,i)=>{
  input(c)
  const dur=dec(c.dur),W=even(w*c.zoom),H=even(h*c.zoom)
  const fit=c.fit?'decrease':'increase'
  const rescale='scale='+W+':'+H+':force_original_aspect_ratio='+fit+':force_divisible_by=2:flags=lanczos'
  const frame=(c.fit?'pad='+W+':'+H+':(ow-iw)/2:(oh-ih)/2,':'')+'crop='+w+':'+h+',setsar=1'
  filters.push('['+i+':'+c.file.index+']setpts=(PTS-STARTPTS)/'+c.speed+',fps='+fps+',tpad=stop_mode=clone:stop_duration=1,trim=end_frame='+c.frames+',setpts=N/('+fps+'*TB),'+rescale+','+frame+',format=yuv420p[v'+i+'_b]')
  prepare(c,i,w,h)
  filters.push(...FX.buildFFmpegClipGraph('[v'+i+'_b]','[v'+i+']',c,w,h,fps,i))
  const clipAfx=FX.buildFFmpegAudioFx(c.afx)
  let audio=c.file.audio?'['+i+':a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atempo='+c.speed+(clipAfx?','+clipAfx:'')+',volume='+c.volume+',apad':'anullsrc=r=48000:cl=stereo'
  filters.push(audio+',atrim=duration='+dur+',asetpts=N/SR/TB[a'+i+']')
  parts+='[v'+i+'][a'+i+']'
 })
 const hasTrans=clips.some(c=>c.overlap>0)
 if(!hasTrans){
  filters.push(parts+'concat=n='+clips.length+':v=1:a=1[v][voice]')
 }else{
  let curV='[v0]',curA='[a0]',curLen=clips[0].dur
  for(let i=1;i<clips.length;i++){
   const prev=clips[i-1],ov=prev.overlap
   const last=i===clips.length-1
   const outV=last?'[v]':'[vx'+i+']',outA=last?'[voice]':'[ax'+i+']'
   if(ov>0){
    const tr=FX.TRANS_MAP[prev.trans]?.xfade||'fade'
    const off=dec(Math.max(0,curLen-ov))
    filters.push(curV+'[v'+i+']xfade=transition='+tr+':duration='+dec(ov)+':offset='+off+',format=yuv420p,settb=AVTB'+outV)
    filters.push(curA+'[a'+i+']acrossfade=d='+dec(ov)+':c1=tri:c2=tri'+outA)
    curLen+=clips[i].dur-ov
   }else{
    filters.push(curV+curA+'[v'+i+'][a'+i+']concat=n=2:v=1:a=1[vc'+i+']'+outA)
    filters.push('[vc'+i+']settb=AVTB'+outV)
    curLen+=clips[i].dur
   }
   curV=outV;curA=outA
  }
 }
 // Stacked multi-track audio layers (P.audios[]) + backward-compatible P.music
 let rawAudios=[]
 if(Array.isArray(project.audios)&&project.audios.length){
  if(project.audios.length>40)throw Error('Tối đa 40 đoạn âm thanh mỗi lần xuất.')
  rawAudios=project.audios
 }else if(project.music?.id){
  const mFile=get(project.music.id)
  if(mFile?.audio)rawAudios=[{id:project.music.id,at:0,start:0,end:mFile.duration,volume:clamp(project.music.volume,0,1,.3),loop:true,afx:project.music.afx||'none',fadeIn:project.music.fadeIn||0,fadeOut:project.music.fadeOut||0}]
 }
 // Composite secondary videos over the full-length primary, then render titles.
 // Share each input between video and sound. -ss has already cut the stream.
 rawAudios=rawAudios.slice()
 let surface='[v]',inputIdx=clips.length
 const ornaments=[]
 for(let j=0;j<clips.length-1;j++){
  const prev=clips[j]
  if(prev.overlap>0&&FX.special(prev.trans)){
   const start=layout.items[j+1].start
   for(const part of FX.decorations(prev.trans,w,h,prev.overlap))ornaments.push({...part,s:start+part.s,e:start+part.e})
  }
 }
 if(ornaments.length){
  fs.writeFileSync(path.join(dir,'seams.ass'),FX.decorASS(ornaments,w,h))
  filters.push(surface+'ass=seams.ass[seasonal]');surface='[seasonal]'
 }
 const layerStreams=new Map()
 for(const [n,c] of overlays.entries()){
  const ix=inputIdx++,idx=clips.length+n
  const box=FX.layerBox(c,w,h),bw=box.width,bh=box.height
  const W=even(bw*c.zoom),H=even(bh*c.zoom)
  const begin=dec(c.at),end=dec(Math.min(total,c.at+c.dur))
  input(c)
  const scale='scale='+W+':'+H+':force_original_aspect_ratio='+(c.fit?'decrease':'increase')+':force_divisible_by=2:flags=lanczos'
  const pad=c.fit?'pad='+W+':'+H+':(ow-iw)/2:(oh-ih)/2,':''
  filters.push('['+ix+':'+c.file.index+']setpts=(PTS-STARTPTS)/'+c.speed+',fps='+fps+
   ',tpad=stop_mode=clone:stop_duration=1,trim=end_frame='+c.frames+',setpts=N/('+fps+'*TB),'+scale+','+pad+
   'crop='+bw+':'+bh+',setsar=1,format=yuv420p[lay'+n+'base]')
  prepare(c,idx,bw,bh,true)
  filters.push(...FX.buildFFmpegClipGraph('[lay'+n+'base]','[lay'+n+'fx]',c,bw,bh,fps,idx))
  filters.push('[lay'+n+'fx]format=yuva420p,colorchannelmixer=aa='+dec(box.opacity)+',setpts=PTS-STARTPTS+'+begin+'/TB[lay'+n+']') 
  const out='[surface'+n+']'
  filters.push(surface+'[lay'+n+']overlay=x='+box.left+':y='+box.top+
   ":eof_action=pass:repeatlast=0:enable='gte(t,"+begin+")*lt(t,"+end+")',setsar=1"+out)
  surface=out
  if(c.file.audio&&c.volume>0){
   const source={id:c.id,at:c.at,start:0,end:c.end-c.start,speed:c.speed,volume:c.volume,afx:c.afx}
   layerStreams.set(source,ix)
   rawAudios.push(source)
  }
 }
 const mixInputs=['[voice]']
 rawAudios.forEach((raw,k)=>{
  const isSfx=!!FX.SFX_MAP[raw.id]
  const f=isSfx?null:get(raw.id)
  if(!isSfx&&!f?.audio)return
  const a=FX.normalizeAudioItem(raw,isSfx?FX.SFX_MAP[raw.id].duration:f.duration)
  if(a.at>=total)return
  const activeDur=Math.min(total-a.at,a.loop?Infinity:a.dur)
  const afxStr=FX.buildFFmpegAudioFx(a.afx)
  const delayMs=Math.round(a.at*1000)
  const chain=[]
  // A whole file can loop on disk. A selection must repeat only its trimmed samples.
  const span=a.end-a.start
  const repeat=a.loop&&activeDur*a.speed>span
  const streamLoop=repeat&&!isSfx&&a.start===0&&a.end===f.duration
  const sourceTime=activeDur*a.speed+.08
  if(isSfx){
   chain.push(FX.buildFFmpegSfxSource(a.id),'atrim=start='+dec(a.start)+':end='+dec(a.end))
  }else{
   let stream=layerStreams.get(raw)
   if(stream==null){
    stream=inputIdx++
    args.push(...secure,...(streamLoop?['-stream_loop','-1']:[]),'-i',f.path)
   }
   const trim=streamLoop?'duration='+dec(sourceTime):'start='+dec(a.start)+':end='+dec(a.end)
   chain.push('['+stream+':a:0]atrim='+trim)
  }
  chain.push('asetpts=PTS-STARTPTS','aresample=48000','aformat=sample_fmts=fltp:channel_layouts=stereo')
  if(repeat&&!streamLoop){
   chain.push('aloop=loop=-1:size='+Math.round(span*48000),'asetpts=N/SR/TB','atrim=duration='+dec(sourceTime))
  }
  if(Math.abs(a.speed-1)>.005)chain.push('atempo='+dec(a.speed))
  if(afxStr)chain.push(afxStr)
  chain.push('asetpts=N/SR/TB','atrim=end_sample='+Math.max(1,Math.round(activeDur*48000)))
  const fadeOut=Math.min(a.fadeOut,activeDur/2)
  if(a.fadeIn>0)chain.push('afade=t=in:st=0:d='+dec(Math.min(a.fadeIn,activeDur/2)))
  if(fadeOut>0)chain.push('afade=t=out:st='+dec(activeDur-fadeOut)+':d='+dec(fadeOut))
  chain.push('volume='+dec(a.volume))
  if(delayMs>0)chain.push('adelay='+delayMs+'|'+delayMs)
  chain.push('asetpts=N/SR/TB','apad','atrim=end_sample='+Math.round(total*48000),'asetpts=N/SR/TB')
  const pad='[aud'+k+']'
  filters.push(chain.join(',')+pad)
  mixInputs.push(pad)
 })
 const hasMix=mixInputs.length>1
 if(hasMix){
  filters.push(mixInputs.join('')+'amix=inputs='+mixInputs.length+':duration=first:normalize=0:dropout_transition=0,alimiter=limit=0.97[mix]')
 }
 const hasTitles=writeAssTitles(project.titles||[],dir,w,h)
 if(hasTitles)filters.push(surface+'ass=titles.ass[out]')
 return encodeGraph({args,filters,video:hasTitles?'[out]':surface,audio:hasMix?'[mix]':'[voice]',w,h,total},options,job,dir,dest)
}
async function encodeGraph({args,filters,video,audio,w,h,total},options,job,dir,dest){
 fs.writeFileSync(path.join(dir,'graph.txt'),filters.join(';\n'))
 args.push('-/filter_complex','graph.txt','-map',video,'-map',audio,'-t',''+dec(total),'-progress','pipe:1','-c:a','aac','-b:a','192k','-movflags','+faststart','-f','mp4')
 let cpu=['-c:v','libx264','-preset','veryfast','-threads','4','-crf',options.high?'17':'20','-pix_fmt','yuv420p']
 let intel=['-c:v','h264_qsv','-global_quality',options.high?'18':'22','-look_ahead','0']
 const encode=(codec,label)=>{
  job.stage=label
  return ff([...args,...codec,'-y',dest],{cwd:dir,job,line:s=>{
   const m=s.match(/out_time_us=(\d+)/)
   if(m)job.progress=Math.min(99,Math.floor(+m[1]/10000/total))
  }})
 }
 if(options.intel){
  try{await encode(intel,'Intel Quick Sync')}catch(err){
   if(job.diskLow||job.cancelled||/no space|disk full/i.test(err.message))throw err
   job.progress=0;await encode(cpu,'CPU dự phòng')
  }
 }else await encode(cpu,'CPU')
 return {w,h,total}
}
async function analysis(file,from,to,mode,job){
 const start=clamp(from,0,file.duration), end=clamp(to,start,file.duration,file.duration),dur=end-start
 if(!dur||dur>3600)throw Error('Chọn đoạn dài tối đa 60 phút.')
 const src=[...secure,'-ss',''+start,'-t',''+dur,'-i',file.path]
 if(mode==='silence'){
  if(!file.audio)throw Error('Đoạn này không có âm thanh.')
  const {err}=await ff([...src,'-vn','-af','silencedetect=n=-36dB:d=0.55','-f','null','-'],{job})
  let cursor=0,ranges=[]
  for(const m of err.matchAll(/silence_(start|end): ([\d.]+)/g)){
    if(m[1]==='start'&&+m[2]-cursor>.18)ranges.push([start+cursor,start+Math.min(dur,+m[2]+.11)])
    if(m[1]==='end')cursor=Math.max(0,+m[2]-.11)
  }
  if(dur-cursor>.22)ranges.push([start+cursor,end])
  if(!ranges.length)throw Error('Không có âm thanh đủ lớn để giữ lại.')
  return {ranges}
 }
 if(mode==='beats'&&!file.audio)throw Error('Cần nhạc nền để tìm nhịp.')
 const seconds=mode==='beats'?Math.min(dur,120):dur
 let power=[],motion=[]
 if(file.audio){
   const {data}=await ff([...src,'-t',''+seconds,'-vn','-ac','1','-ar','4000','-f','s16le','-'],{job,limit:32*1024*1024})
   for(let i=0;i<data.length;i+=160){
     let v=0;for(let j=i;j<Math.min(data.length-1,i+160);j+=2)v+=data.readInt16LE(j)**2
     power.push(Math.sqrt(v/80))
   }
 }
 if(mode==='beats'){
   let onsets=power.map((v,i)=>Math.max(0,v-(power[i-1]||0)))
   let best=0,lag=0
   for(let n=16;n<=49;n++){
    let sum=0;for(let i=n;i<onsets.length;i++)sum+=onsets[i]*onsets[i-n]
    if(sum>best){best=sum;lag=n}
   }
   if(!lag)throw Error('Không tìm thấy nhịp rõ ràng.')
   let phase=0,score=0
   for(let i=0;i<lag;i++){let sum=0;for(let j=i;j<onsets.length;j+=lag)sum+=onsets[j];if(sum>score){score=sum;phase=i}}
   return {bpm:Math.round(3000/lag),period:lag/50,offset:phase/50}
 }
 const {data}=await ff([...src,'-an','-vf','fps=3,scale=40:24,format=gray','-f','rawvideo','-'],{job})
 let vision='FFmpeg'
 try{
  const moduleCV=require('./models/local-ai/node_modules/@techstark/opencv-js')
  const {cv}=await new Promise((resolve,reject)=>moduleCV.Mat?resolve({cv:moduleCV}):moduleCV.then(c=>resolve({cv:c}),reject))
  const prev=new cv.Mat(24,40,cv.CV_8UC1),cur=new cv.Mat(24,40,cv.CV_8UC1),delta=new cv.Mat()
  try{
   prev.data.set(data.subarray(0,960))
   for(let i=960;i+960<=data.length;i+=960){
    cur.data.set(data.subarray(i,i+960))
    cv.absdiff(cur,prev,delta)
    cv.threshold(delta,delta,10,255,cv.THRESH_TOZERO)
    motion.push(cv.mean(delta)[0])
    prev.data.set(cur.data)
   }
   vision='OpenCV'
  }finally{prev.delete();cur.delete();delta.delete()}
 }catch{motion=[]}
 if(vision==='FFmpeg')for(let i=960;i<data.length;i+=960){
  let diff=0;for(let j=i;j<i+960;j++)diff+=Math.abs(data[j]-data[j-960])
  motion.push(diff/960)
 }
 const scores=[]
 for(let i=0;i<Math.floor(dur);i++){
  const a=power.slice(i*50,i*50+50),v=motion.slice(i*3,i*3+3)
  scores.push(Math.log1p(a.reduce((n,x)=>n+x,0)/5000)*.65+Math.log1p(v.reduce((n,x)=>n+x,0)/3))
 }
 return {scores,vision}
}
async function learnStyle(file,job){
 if(!file.video||file.still||file.duration<.5)throw Error('Chọn video mẫu dài ít nhất nửa giây.')
 const span=Math.min(60,file.duration)
 const {data}=await ff(['-v','error',...secure,'-i',file.path,'-t',String(span),'-map','0:'+file.index,'-vf','fps=8,scale=48:28','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{job})
 const step=48*28*3,n=Math.floor(data.length/step)
 if(n<3)throw Error('Không đọc đủ khung hình.')
 const values=[],diffs=[],cuts=[]
 let brightness=0,power=0,chroma=0,warm=0
 for(let i=0;i<n;i++){
  let l=0,d=0
  for(let k=i*step;k<(i+1)*step;k+=3){
   const r=data[k],g=data[k+1],b=data[k+2],y=.299*r+.587*g+.114*b
   l+=y;power+=y*y;chroma+=Math.max(r,g,b)-Math.min(r,g,b);warm+=r-b
   if(i)for(let j=k;j<k+3;j++)d+=Math.abs(data[j]-data[j-step])
  }
  values.push(l*3/step);brightness+=values[i];diffs.push(d/step)
 }
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)]||0
 const threshold=Math.max(28,median(diffs)*3)
 for(let i=1;i<n;i++){
  if(i-(cuts.at(-1)?.index||0)<3||diffs[i]<threshold)continue
  const window=values.slice(i-1,i+2)
  const trans=Math.max(...window)>238?'fadewhite':Math.min(...window)<12?'fadeblack':diffs[i]>60?'none':'fade'
  cuts.push({index:i,trans})
 }
 let bpm=0
 if(file.audio&&span>=4){
  job.stage='Ước tính nhịp âm thanh'
  try{const beat=await analysis(file,0,span,'beats',job);bpm=beat.bpm}catch(e){if(job.cancelled)throw e}
 }
 const pixels=n*step/3,avg=brightness/n
 const intervals=cuts.map((c,i)=>(c.index-(cuts[i-1]?.index||0))/8)
 const round=v=>Math.round(v*100)/100
 return {seconds:round(span),bpm,cuts:cuts.length,interval:median(intervals),trans:cuts.length?cuts.map(c=>c.trans).sort((a,b)=>cuts.filter(c=>c.trans===b).length-cuts.filter(c=>c.trans===a).length)[0]:'none',
 color:{light:round(clamp(1+(avg-120)/420,.8,1.2)),contrast:round(clamp(1+(Math.sqrt(Math.max(0,power/pixels-avg*avg))-55)/230,.82,1.22)),sat:round(clamp(chroma/pixels/65,0,1.45)),temp:round(clamp(warm/pixels/150,-.45,.45))}}
}
module.exports={learnStyle,root,run,ff,probe,render,analysis,normalize,secure,encodeGraph,writeAssTitles}
