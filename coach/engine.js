'use strict'
const fs=require('node:fs'), path=require('node:path'), {spawn}=require('node:child_process')
const layers=require('./layers')
const tempo=require('./tempo')
const effects=require('./effects')
const Beats=require('./public/beats')
const AudioIntel=require('./audiointel')
const TextFX=require('./public/textfx')
const textfx=require('./textfx')
const root=__dirname
const fmt='mov,matroska,webm,avi,mp3,wav,ogg,aac,flac,mov,mp4,m4a,3gp,3g2,mj2'
const secure=['-protocol_whitelist','file','-format_whitelist',fmt]
const run=(bin,args,opt={})=>new Promise((resolve,reject)=>{
 const p=spawn(bin,args,{cwd:opt.cwd||root,windowsHide:true,stdio:['ignore','pipe','pipe'],env:opt.env||process.env})
 const chunks=[];let size=0,err='',over=false
 if(opt.job){opt.job.proc=p;if(opt.job.cancelled)p.kill()}
 p.on('error',reject)
 p.stdout.on('data',d=>{
   if(opt.line)return opt.line(d.toString())
   if(opt.chunk)return opt.chunk(d)
   size+=d.length
   if(size>(opt.limit||16*1024*1024)){over=true;p.kill()}else chunks.push(d)
 })
 p.stderr.on('data',d=>{err=(err+d).slice(-200000)})
 p.once('close',code=>{
  if(opt.job)delete opt.job.proc
  if(opt.job?.cancelled)return reject(Error('Đã hủy.'))
  if(over)return reject(Error('Tệp quá dài để phân tích. Hãy chọn một đoạn ngắn hơn.'))
  if(code!==0)return reject(Error(err.slice(-950)||bin+' dừng trước khi hoàn thành.'))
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
 const [num,den]=String(v?.avg_frame_rate||'0/1').split('/').map(Number)
 return {duration,width,height,video:!!v,audio:!!a,codec:v?.codec_name||a?.codec_name,index:v?.index,ac:a?.codec_name,fps:num/den||0}
}
function dimensions(ratio,h){
 if(![720,1080,2160].includes(h))h=1080
 const w=h*16/9
 return ratio==='9:16'?[h,w]:ratio==='1:1'?[h,h]:ratio==='4:5'?[h,h*5/4]:[w,h]
}
function normalize(project,get,fps=30){
 if(!project||!Array.isArray(project.clips)||!project.clips.length)throw Error('Thêm video vào dòng thời gian trước.')
 if(project.clips.length>60)throw Error('Tối đa 60 đoạn mỗi lần xuất. Hãy chia dự án thành nhiều phần.')
 const clips=project.clips.map(c=>{
  const file=get(c.id)
  if(!file?.video)throw Error('Không tìm thấy video gốc.')
  const start=clamp(c.start,0,file.duration),end=clamp(c.end,start,file.duration,file.duration),speed=clamp(c.speed,.5,2,1)
  if(end-start<.031)throw Error('Đoạn video quá ngắn.')
  const timing=tempo.setup(c,start,end,speed,fps),dur=timing.dur
  return {file,...timing,fx:effects.clean(c.fx),volume:clamp(c.volume,0,2,1),denoise:!!c.denoise,enhance:!!c.enhance,deflicker:clamp(c.deflicker,0,1,0),sharpen:clamp(c.sharpen,0,1,0),interp:['blend','mci'].includes(c.interp)?c.interp:'off',zoom:clamp(c.zoom,.2,3,1),light:clamp(c.light,0.5,1.5,1),contrast:clamp(c.contrast,0.5,1.5,1),sat:clamp(c.sat,0,2,1),fade:clamp(c.fade,0,Math.min(2,dur/2)),fit:c.fit==='contain'}
 })
 return {clips,total:layers.schedule(project,clips,fps)}
}
const validColor=c=>/^#[a-f0-9]{6}$/i.test(c)?'0x'+c.slice(1):'white'
function textFilters(titles,dir,w,h,beats,opts={}){
 if(!Array.isArray(titles)||titles.length>400)throw Error('Chỉ hỗ trợ tối đa 400 dòng chữ.')
 const plain=titles.filter(t=>!TextFX.needsAss(t)),styled=titles.filter(t=>TextFX.needsAss(t))
 const prefix=opts.prefix||'label'
 const out=[]
 if(plain.length){
  const font=process.env.WINDIR&&path.join(process.env.WINDIR,'Fonts','arialbd.ttf')
  if(font&&fs.existsSync(font)&&!fs.existsSync(path.join(dir,'font.ttf')))fs.copyFileSync(font,path.join(dir,'font.ttf'))
  const fontArg=fs.existsSync(path.join(dir,'font.ttf'))?'fontfile=font.ttf':"font='Arial Bold'"
  plain.forEach((t,i)=>{
   const name=prefix+i+'.txt'
   fs.writeFileSync(path.join(dir,name),String(t.text||'').replace(/[\0\r]/g,'').slice(0,320))
   const size=Math.round(Math.min(w,h)*clamp(t.size,2,14,6)/100)
   const y=clamp(t.y,5,95,80)/100, x=clamp(t.x,0,100,50)/100
   const style=t.box?'box=1:boxcolor=black@0.58:boxborderw='+Math.round(size*.23):'shadowx=2:shadowy=2:shadowcolor=black@0.75'
   out.push("drawtext="+fontArg+":textfile="+name+":expansion=none:fontsize="+size+":fontcolor="+validColor(t.color)+":x=(w-tw)*"+x+":y=(h-th)*"+y+":text_align=middle+center:"+style+":enable='gte(t,"+clamp(t.start,0,86400)+")*lt(t,"+clamp(t.end,0,86400)+")'")
  })
 }
 if(styled.length){
  const ass=textfx.prepare(styled,dir,w,h,{beats,filename:opts.filename||'captions.ass',fontsSub:opts.fontsSub||'fonts'})
  if(ass)out.push(ass)
 }
 return out
}
function mergeRanges(titles){
 const spans=titles.map(t=>[clamp(t.start,0,86400),clamp(t.end,0,86400)]).filter(([s,e])=>e>s).sort((a,b)=>a[0]-b[0])
 const out=[]
 for(const sp of spans){
  if(!out.length||sp[0]>out.at(-1)[1]+.02)out.push(sp)
  else out.at(-1)[1]=Math.max(out.at(-1)[1],sp[1])
 }
 return out
}
async function render(project,get,options,job,dir,dest){
 const fps=[24,25,30,60].includes(options.fps)?options.fps:30
 const [w,h]=dimensions(project.ratio,options.height)
 const {clips,total}=normalize(project,get,fps)
 let args=['-v','error','-filter_complex_threads','2'],filters=[],parts=''
 const music=project.music?.id?get(project.music.id):null
 const even=n=>Math.ceil(n/2)*2
 clips.forEach((c,i)=>{
  args.push(...secure,'-threads','1','-ss',''+dec(c.start),'-t',''+dec(c.end-c.start),'-i',c.file.path)
  const dur=dec(c.dur),z=tempo.keyed(c)?1:c.zoom,W=even(w*z),H=even(h*z)
  const fit=c.fit?'decrease':'increase'
  const rescale='scale='+W+':'+H+':force_original_aspect_ratio='+fit+':force_divisible_by=2:flags=lanczos'
  const frame=(c.fit?'pad='+W+':'+H+':(ow-iw)/2:(oh-ih)/2,':'')+'crop='+w+':'+h+',setsar=1'
  const look=c.light===1&&c.contrast===1&&c.sat===1?'':',eq=brightness='+dec((c.light-1)*.52)+':contrast='+c.contrast+':saturation='+c.sat
  const fade=c.fade?',fade=t=in:d='+dec(c.fade)+',fade=t=out:st='+dec(c.dur-c.fade)+':d='+dec(c.fade):''
  const fpsFilter=c.interp==='mci'
   ?'minterpolate=fps='+fps+':mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1'
   :c.interp==='blend'
    ?'minterpolate=fps='+fps+':mi_mode=blend'
    :'fps='+fps
  const deflicker=c.deflicker>0?',deflicker=mode=am:size='+Math.round(3+c.deflicker*12):''
  const sharpAmt=Math.min(1,c.sharpen+(options.superRes?.38:0))
  const sharp=sharpAmt>0?',cas=strength='+dec(sharpAmt)+(sharpAmt>.6?',unsharp=3:3:'+dec((sharpAmt-.6)*.65)+':3:3:0':''):''
  const fitBase='['+i+':'+c.file.index+']'+tempo.video(c)+','+fpsFilter+',tpad=stop_mode=clone:stop_duration=1,trim=end_frame='+c.frames+',setpts=N/('+fps+'*TB),'+rescale+','+frame+sharp+deflicker+',format=yuv420p'
  const base=tempo.isFree(c)?tempo.freeTransform({c,tag:'free'+i+'_',w,h,fps,filters,srcChain:fitBase+look}):fitBase+tempo.camera(c,fps)+look
  effects.chain({clip:c,i,w,h,fps,dir,start:c.at,filters,base,fade})
  let audio=c.file.audio?tempo.audio(c,i,filters):'anullsrc=r=48000:cl=stereo'
  if(c.file.audio){
   if(c.denoise)audio+=',highpass=f=80,afftdn=nf=-25'
   if(c.enhance)audio+=',highpass=f=85,acompressor=threshold=-20dB:ratio=3:attack=15:release=180:makeup=3dB'
  }
  filters.push(audio+',atrim=duration='+dur+',asetpts=N/SR/TB[a'+i+']')
  parts+='[v'+i+'][a'+i+']'
 })
 layers.combine(filters,clips,parts,fps)
 if(music?.audio){
  const mFrom=clamp(project.music.from,0,Math.max(0,music.duration-.05),0)
  args.push(...secure,'-stream_loop','-1',...(mFrom>0?['-ss',''+dec(mFrom)]:[]),'-i',music.path)
  const mFadeIn=clamp(project.music.fadeIn,0,Math.min(8,total/2),0)
  const mFadeOut=clamp(project.music.fadeOut,0,Math.min(8,total/2),0)
  let mChain='['+clips.length+':a:0]aresample=48000,aformat=channel_layouts=stereo,atrim=duration='+dec(total)+',asetpts=N/SR/TB,volume='+clamp(project.music.volume,0,1,.3)
  if(mFadeIn>0)mChain+=',afade=t=in:st=0:d='+dec(mFadeIn)
  if(mFadeOut>0)mChain+=',afade=t=out:st='+dec(Math.max(0,total-mFadeOut))+':d='+dec(mFadeOut)
  const duckProfiles={
   light:'threshold=0.05:ratio=4:attack=35:release=350:makeup=1',
   medium:'threshold=0.03:ratio=8:attack=25:release=450:makeup=1',
   strong:'threshold=0.018:ratio=14:attack=18:release=550:makeup=1'
  }
  const duckSpec=duckProfiles[project.music.duck]
  if(duckSpec){
   filters.push(mChain+'[music]')
   filters.push('[voice]asplit=2[voiceMix][voiceSc]')
   filters.push('[music][voiceSc]sidechaincompress='+duckSpec+'[musicDuck]')
   filters.push('[voiceMix][musicDuck]amix=inputs=2:duration=first:normalize=0:dropout_transition=0[mix]')
  }else{
   filters.push(mChain+'[music]','[voice][music]amix=inputs=2:duration=first:normalize=0:dropout_transition=0[mix]')
  }
 }
 const allTitles=Array.isArray(project.titles)?project.titles:[]
 if(allTitles.length>400)throw Error('Chỉ hỗ trợ tối đa 400 dòng chữ.')
 const behind=allTitles.filter(t=>!!t.behind),front=allTitles.filter(t=>!t.behind)
 let nextIdx=clips.length+(music?.audio?1:0),videoIn='v'
 const behindSpans=mergeRanges(behind)
 if(behind.length&&behindSpans.length){
  const behindFilters=textFilters(behind,dir,w,h,project.beats,{prefix:'bh',filename:'behind.ass',fontsSub:'fonts'})
  if(behindFilters.length){
   const matte=require('./matte')
   for(let i=0;i<clips.length;i++){
    const c=clips[i]
    const overlaps=behindSpans.some(([s,e])=>e>c.at&&s<c.at+c.dur)
    if(overlaps&&c.end-c.start>=.065){
     const maskPath=await matte.mask(c.file,c.start,c.end,{stabilize:50,detail:false},job)
     args.push(...secure,'-threads','1','-i',maskPath)
     const mIdx=nextIdx++
     const z=tempo.keyed(c)?1:c.zoom,W=even(w*z),H=even(h*z)
     const sw=c.file.width||w,sh=c.file.height||h
     const k=c.fit?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh)
     const sW=even(Math.max(2,Math.round(sw*k))),sH=even(Math.max(2,Math.round(sh*k)))
     const mFrame=(c.fit?'pad='+W+':'+H+':(ow-iw)/2:(oh-ih)/2:black,':'')+'crop='+w+':'+h+',setsar=1'
     const mBase='['+mIdx+':v]'+tempo.video(c)+',fps='+fps+',tpad=stop_mode=clone:stop_duration=1,trim=end_frame='+c.frames+',setpts=N/('+fps+'*TB),scale='+sW+':'+sH+':flags=bilinear,'+mFrame+',format=yuv420p'
     if(tempo.isFree(c)){
      const mOut=tempo.freeTransform({c,tag:'mfree'+i+'_',w,h,fps,filters,srcChain:mBase})
      filters.push(mOut+'[m'+i+']')
     }else{
      filters.push(mBase+tempo.camera(c,fps)+'[m'+i+']')
     }
    }else{
     filters.push('color=black:s='+w+'x'+h+':r='+fps+':d='+dec(c.dur)+',trim=end_frame='+c.frames+',setpts=N/('+fps+'*TB),format=yuv420p[m'+i+']')
    }
   }
   layers.combineMasks(filters,clips,fps)
   const r=Math.max(2,Math.min(8,Math.round(Math.min(w,h)/140)))
   const sub=Math.max(2,Math.min(r,w>=1200?4:2))
   const enable=behindSpans.map(([s,e])=>'gte(t,'+dec(s)+')*lt(t,'+dec(e)+')').join('+')
   filters.push('[v]split=3[vBg][vFg][vG0]')
   filters.push('[vBg]'+behindFilters.join(',')+'[vTxt]')
   filters.push('[vG0]format=gray[vGuide]')
   filters.push('[vmask]format=gray[vMask0]')
   filters.push('[vGuide][vMask0]guided=radius='+r+':eps=0.004:mode=fast:sub='+sub+':guidance=on[vMask]')
   filters.push('[vFg][vMask]alphamerge=repeatlast=1[vPerson]')
   filters.push("[vTxt][vPerson]overlay=0:0:format=yuv420:enable='"+enable+"'[vBehind]")
   videoIn='vBehind'
  }
 }
 const picture=layers.overlay({filters,args,dir,project,get,total,fps,w,h,start:nextIdx,secure,videoIn})
 let audioOut=picture.audio
 if(project.music?.norm||project.audioNorm){
  filters.push(audioOut+'loudnorm=I=-14:TP=-1.5:LRA=11[aNorm]')
  audioOut='[aNorm]'
 }
 const captions=textFilters(front,dir,w,h,project.beats)
 if(captions.length)filters.push(picture.video+captions.join(',')+'[out]')
 fs.writeFileSync(path.join(dir,'graph.txt'),filters.join(';\n'))
 args.push('-/filter_complex','graph.txt','-map',captions.length?'[out]':picture.video,'-map',audioOut,'-t',''+dec(total),'-progress','pipe:1','-c:a','aac','-b:a','192k','-movflags','+faststart','-f','mp4')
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
 if(mode==='beats'){
  if(!file.audio)throw Error('Cần nhạc nền để tìm nhịp.')
  // Stream 8 kHz mono PCM into 100 Hz (10 ms) full-band and low-pass energy envelopes.
  // Even a 60-minute song uses < 3 MB RAM.
  const energy=[],lowEnergy=[]
  let tail=Buffer.alloc(0),lp=0,bytes=0
  const expected=Math.max(1,dur*16000)
  await ff([...src,'-vn','-ac','1','-ar','8000','-f','s16le','-'],{job,chunk:d=>{
   bytes+=d.length
   if(job)job.progress=Math.min(95,Math.floor(bytes/expected*95))
   const buf=tail.length?Buffer.concat([tail,d]):d
   const full=buf.length-buf.length%160
   for(let i=0;i<full;i+=160){
    let v=0,lv=0
    for(let j=i;j<i+160;j+=2){
     const s=buf.readInt16LE(j)
     v+=s*s;lp+=.145*(s-lp);lv+=lp*lp
    }
    energy.push(Math.sqrt(v/80));lowEnergy.push(Math.sqrt(lv/80))
   }
   tail=full<buf.length?Buffer.from(buf.subarray(full)):Buffer.alloc(0)
  }})
  const beat=Beats.detect(energy,lowEnergy,100)
  const intel=AudioIntel.analyzeEnvelopes(energy,lowEnergy,100,beat)
  return {...beat,...intel,duration:dur}
 }
 let power=[],motion=[]
 if(file.audio){
   const {data}=await ff([...src,'-vn','-ac','1','-ar','4000','-f','s16le','-'],{job,limit:32*1024*1024})
   for(let i=0;i<data.length;i+=160){
     let v=0;for(let j=i;j<Math.min(data.length-1,i+160);j+=2)v+=data.readInt16LE(j)**2
     power.push(Math.sqrt(v/80))
   }
 }
 const {data}=await ff([...src,'-an','-vf','fps=3,scale=40:24,format=gray','-f','rawvideo','-'],{job})
 for(let i=960;i<data.length;i+=960){
  let diff=0;for(let j=i;j<i+960;j++)diff+=Math.abs(data[j]-data[j-960])
  motion.push(diff/960)
 }
 const scores=[]
 for(let i=0;i<Math.floor(dur);i++){
  const a=power.slice(i*50,i*50+50),v=motion.slice(i*3,i*3+3)
  scores.push(Math.log1p(a.reduce((n,x)=>n+x,0)/5000)*.65+Math.log1p(v.reduce((n,x)=>n+x,0)/3))
 }
 return {scores}
}
module.exports={root,run,ff,probe,render,analysis,normalize,secure}
