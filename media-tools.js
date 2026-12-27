'use strict'
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const {ff,secure,probe}=require('./engine')
const isStill=file=>/\.(jpe?g|png|webp)$/i.test(file)
const imageInput=file=>['-protocol_whitelist','file','-f','image2','-pattern_type','none','-loop','1','-framerate','24','-i',file]
const inflight=new Map()
function once(key,fn){
 if(!inflight.has(key))inflight.set(key,fn().finally(()=>inflight.delete(key)))
 return inflight.get(key)
}
// H.264 is a lightweight seekable copy for browsers and for Coach. The Studio
// renderer opens the source photo directly, including at 4K.
async function photo(file,imports){
 const s=fs.statSync(file)
 const digest=crypto.createHash('sha256').update(file+':'+s.size+':'+s.mtimeMs).digest('hex').slice(0,24)
 const dest=path.join(imports,'still-'+digest+'.mp4')
 return once(dest,async()=>{
  if(!fs.existsSync(dest)){
   const tmp=dest+'.'+crypto.randomUUID()+'.mp4'
   try{
    await ff(['-v','error','-max_alloc','268435456',...imageInput(file),'-t','5','-vf',
     "scale=w='min(iw,1280)':h='min(ih,1280)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic,setsar=1",
     '-an','-c:v','libx264','-threads','2','-tune','stillimage','-pix_fmt','yuv420p','-crf','17','-preset','veryfast','-movflags','faststart','-y',tmp])
    await probe(tmp);fs.renameSync(tmp,dest)
   }finally{fs.rmSync(tmp,{force:true})}
  }
  return dest
 })
}
// Small in-memory contact sheets decode even when the browser lacks a video
// codec. No disk-backed proxy, frame files or external service required.
let running=0
const queue=[]
async function sheet(f,b){
 if(!f.video)throw Error('Cần nguồn hình để xem chuyển cảnh.')
 const fps=12,from=Math.max(0,Math.min(+b.from||0,Math.max(0,f.duration-.05)))
 const span=Math.min(7.2,Math.max(.09,+b.span||.09),f.duration-from)
 const n=f.still?1:Math.max(1,Math.ceil(fps*span)),columns=Math.min(n,6),rows=Math.ceil(n/columns)
 const fac=384/Math.max(f.width,f.height)
 const w=Math.max(2,2*Math.round(f.width*fac/2)),h=Math.max(2,2*Math.round(f.height*fac/2))
 const key=JSON.stringify([f.path,f.modified,from,n])
 return once(key,async()=>{
  if(running>=2){
   if(queue.length>=14)throw Error('Đang chuẩn bị nhiều lớp, hãy thử lại.')
   await new Promise(resolve=>queue.push(resolve))
  }
  running++
  const job={}
  const timeout=setTimeout(()=>{job.cancelled=true;job.proc?.kill()},15000)
  try{
   const {data}=await ff(['-v','error',...secure,'-ss',String(from),'-threads','2','-i',f.path,
    '-map','0:'+f.index,'-an','-vf','scale='+w+':'+h+',setsar=1,tpad=stop_mode=clone:stop_duration=0.3,fps='+fps+':start_time=0,trim=end_frame='+n+',tile='+columns+'x'+rows+':nb_frames='+n,
    '-frames:v','1','-q:v','4','-threads','2','-c:v','mjpeg','-f','image2pipe','pipe:1'],{job,limit:7*1024*1024})
   if(data.length<100)throw Error('Không lấy được khung hình.')
   return {from,fps,columns,n,w,h,jpeg:'data:image/jpeg;base64,'+data.toString('base64')}
  }finally{clearTimeout(timeout);running--;queue.shift()?.()}
 })
}
module.exports={photo,isStill,sheet}
