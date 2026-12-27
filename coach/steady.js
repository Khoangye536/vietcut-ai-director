'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {ff,probe,secure}=require('./engine')
const profiles={
 light:{shake:3,accuracy:10,smooth:.25,angle:.04},
 normal:{shake:6,accuracy:13,smooth:.5,angle:.08},
 strong:{shake:9,accuracy:15,smooth:.83,angle:.12}
}
const available=d=>{const s=fs.statfsSync(d);return s.bavail*s.bsize/1048576}
const median=arr=>{
 if(!arr.length)return 0
 const s=arr.slice().sort((a,b)=>a-b),m=s.length>>1
 return s.length&1?s[m]:(s[m-1]+s[m])/2
}
function parseMotion(trfPath,height=360){
 const text=fs.readFileSync(trfPath,'utf8'),scale=360/Math.max(1,height)
 const vecs=[]
 for(const line of text.split(/\r?\n/)){
  if(!line.startsWith('Frame '))continue
  const xs=[],ys=[]
  for(const m of line.matchAll(/\(LM\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\b/g)){
   xs.push(+m[1]);ys.push(+m[2])
  }
  if(xs.length)vecs.push([median(xs)*scale,median(ys)*scale])
 }
 if(vecs.length<2)return {score:0,suggested:'light',still:true,frames:vecs.length}
 let sx=0,sy=0
 for(const [x,y] of vecs){sx+=x;sy+=y}
 const mx=sx/vecs.length,my=sy/vecs.length
 let sq=0
 for(const [x,y] of vecs){const dx=x-mx,dy=y-my;sq+=dx*dx+dy*dy}
 const score=Math.sqrt(sq/vecs.length)
 const drift=Math.hypot(sx,sy)
 const suggested=score<1.1?'light':score<3.2?'normal':'strong'
 return {score:+score.toFixed(2),suggested,still:score>=.8&&drift<18,frames:vecs.length}
}
function checkInput(file,from,to){
 if(!file.video||/\.(png|jpe?g|webp)$/i.test(file.name))throw Error('Chọn video thay vì ảnh tĩnh để chống rung.')
 if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to>file.duration+.001||to-from<.5)throw Error('Chọn đoạn video dài ít nhất nửa giây.')
}
async function runPass({file,from,to,level,border,ref,folder,job,preview}){
 checkInput(file,from,to)
 const seconds=to-from,tripod=level==='tripod'
 const settings=Object.hasOwn(profiles,level)?profiles[level]:profiles.normal
 const borderMode=border==='blur'?'blur':'zoom'
 const fps=Math.max(1,Math.min(240,file.fps||30))
 const need=preview?40:225+seconds*Math.max(.35,file.width*file.height*fps/28000000)
 if(available(folder)<need)throw Error('Ổ lưu thiếu chỗ cho bản chống rung. Hãy chọn thư mục trên ổ rộng hơn hoặc tách đoạn ngắn hơn.')
 const dir=fs.mkdtempSync(path.join(folder,'.vietcut-steady-'))
 const tmp=path.join(dir,'smooth.mp4')
 const data=path.join(dir,'motion.trf')
 const dest=path.join(folder,(preview?'steady-':'VietCut-chong-rung-')+crypto.randomUUID()+'.mp4')
 const low=()=>{if(job.proc&&available(folder)<(preview?30:135)){job.diskLow=true;job.proc.kill()}}
 const timer=setInterval(()=>{try{low()}catch{}},500)
 const inArgs=['-v','error','-filter_threads','2',...secure,'-threads','2','-ss',from.toFixed(6),'-t',seconds.toFixed(6),'-i',file.path,'-sn','-dn','-progress','pipe:1']
 const options=(start,weight)=>({cwd:dir,job,env:{...process.env,OMP_NUM_THREADS:'3'},line:s=>{
  const m=s.match(/out_time_us=(\d+)/)
  if(m)job.progress=Math.min(99,Math.floor(start+weight*Number(m[1])/1e6/seconds))
 }})
 // Keep frame order and dimensions identical for both passes, even with rotated inputs.
 const ratio=preview?Math.min(1,854/Math.max(file.width,file.height),480/Math.min(file.width,file.height)):1
 const w=preview?Math.max(2,Math.round(file.width*ratio/2)*2):Math.ceil(file.width/2)*2
 const h=preview?Math.max(2,Math.round(file.height*ratio/2)*2):Math.ceil(file.height/2)*2
 const format=preview?'scale='+w+':'+h+':flags=bilinear,setsar=1,format=yuv420p':'pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p'
 const maxF=Math.max(1,Math.floor(seconds*fps))
 const refFrame=tripod&&Number.isFinite(+ref)&&+ref>from?Math.max(1,Math.min(maxF,Math.round((+ref-from)*fps)+1)):1
 try{
  job.stage=preview?'Xem trước · Phân tích chuyển động':'Lượt 1/2 · Phân tích chuyển động'
  const det=tripod?'shakiness=8:accuracy=15:mincontrast=0.2:tripod='+refFrame:'shakiness='+settings.shake+':accuracy='+settings.accuracy+':mincontrast=0.2'
  await ff([...inArgs,'-map','0:'+file.index,'-an','-vf',format+',vidstabdetect=result=motion.trf:'+det+':fileformat=ascii','-f','null','-'],options(0,42))
  if(!fs.existsSync(data)||!fs.statSync(data).size)throw Error('Chưa đo được chuyển động của đoạn phim.')
  const shake=parseMotion(data,h)
  job.stage=preview?'Xem trước · Tạo đoạn so sánh 480p':'Lượt 2/2 · Làm mượt khung hình'
  const smooth=Math.max(2,Math.min(Math.round(fps*settings.smooth),Math.floor(fps*seconds/2)))
  const txBase=tripod?'vidstabtransform=input=motion.trf:tripod=1':'vidstabtransform=input=motion.trf:optalgo=gauss:smoothing='+smooth+':maxangle='+settings.angle
  const encodeArgs=preview
   ?['-an','-fps_mode','vfr','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-threads','3','-crf','24','-movflags','+faststart','-map_metadata','-1','-n',tmp]
   :['-map','0:a:0?','-fps_mode','vfr','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-threads','3','-crf','17','-c:a','aac','-b:a','192k','-movflags','+faststart','-map_metadata','-1','-n',tmp]
  if(borderMode==='blur'){
   const blurR=Math.max(2,Math.min(28,Math.floor(Math.min(w,h)/6)))
   const fc='[0:'+file.index+']'+format+',split=3[bg0][fg0][m0];'+
    '[fg0]'+txBase+':optzoom=0:zoom=0:crop=black:interpol=bicubic[fg];'+
    '[m0]lutyuv=y=255:u=128:v=128,'+txBase+':optzoom=0:zoom=0:crop=black:interpol=bilinear,format=gray,gblur=sigma=1.2[m];'+
    '[fg][m]alphamerge[fga];'+
    '[bg0]crop=w=\'iw*0.84\':h=\'ih*0.84\',scale='+w+':'+h+':flags=bilinear,boxblur='+blurR+':2[bg];'+
    '[bg][fga]overlay=0:0:shortest=1:format=yuv420[out]'
   await ff([...inArgs,'-filter_complex',fc,'-map','[out]',...encodeArgs],options(42,57))
  }else{
   const filter=format+','+txBase+':optzoom=1:zoom=1:interpol=bicubic'
   await ff([...inArgs,'-map','0:'+file.index,'-vf',filter,...encodeArgs],options(42,57))
  }
  job.stage='Kiểm tra bản chống rung'
  const out=await probe(tmp)
  if(!out.video||(!preview&&file.audio&&!out.audio)||Math.abs(out.duration-seconds)>Math.max(.15,2/fps))throw Error('Thời lượng hình hoặc tiếng chưa khớp. Hãy kiểm tra video nguồn.')
  if(job.cancelled)throw Error('Đã hủy.')
  fs.renameSync(tmp,dest)
  return {file:dest,shake,start:from,duration:out.duration}
 }catch(e){
  if(job.diskLow)throw Error('Ổ lưu sắp đầy. Hãy chọn ổ có nhiều dung lượng hơn.')
  if(/No such filter|Filter not found/.test(e.message))throw Error('Cần bản FFmpeg hỗ trợ vidstabdetect và vidstabtransform để chống rung.')
  throw e
 }finally{
  clearInterval(timer)
  for(const f of [data,tmp])fs.rmSync(f,{force:true,maxRetries:3})
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
 }
}
async function stabilize(opts){
 const r=await runPass({...opts,preview:false})
 return r.file
}
async function preview({file,from,to,time,level,border,ref,folder,job}){
 checkInput(file,from,to)
 const span=Math.min(4,to-from)
 const t=Number.isFinite(+time)?Math.max(from,Math.min(+time,to-span)):from
 const pFrom=Math.max(from,Math.min(t,to-span)),pTo=Math.min(to,pFrom+span)
 return runPass({file,from:pFrom,to:pTo,level,border,ref,folder,job,preview:true})
}
async function measure({file,from,to,folder,job={}}){
 checkInput(file,from,to)
 const span=Math.min(5,to-from)
 const dir=fs.mkdtempSync(path.join(folder,'.vietcut-measure-'))
 const data=path.join(dir,'motion.trf')
 const ratio=Math.min(1,640/Math.max(file.width,file.height),360/Math.min(file.width,file.height))
 const w=Math.max(2,Math.round(file.width*ratio/2)*2),h=Math.max(2,Math.round(file.height*ratio/2)*2)
 try{
  job.stage='Đo độ rung đoạn phim'
  await ff(['-v','error','-filter_threads','2',...secure,'-threads','2','-ss',from.toFixed(6),'-t',span.toFixed(6),'-i',file.path,'-map','0:'+file.index,'-an','-sn','-dn','-vf','scale='+w+':'+h+':flags=bilinear,setsar=1,format=yuv420p,vidstabdetect=result=motion.trf:shakiness=8:accuracy=12:mincontrast=0.2:fileformat=ascii','-f','null','-'],{cwd:dir,job,env:{...process.env,OMP_NUM_THREADS:'3'}})
  if(!fs.existsSync(data)||!fs.statSync(data).size)throw Error('Chưa đo được chuyển động của đoạn phim.')
  return parseMotion(data,h)
 }finally{
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
 }
}
module.exports={stabilize,preview,measure,parseMotion}
