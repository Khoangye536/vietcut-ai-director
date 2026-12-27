'use strict'
const {ff,secure}=require('./engine')
const rate=8,frame=16*10*3
const mean=values=>values.reduce((a,b)=>a+b,0)/Math.max(1,values.length)
function picture(data,add){
 const deltas=[0]
 for(let offset=frame;offset+frame<=data.length;offset+=frame){
  let sum=0
  for(let i=offset;i<offset+frame;i++)sum+=Math.abs(data[i]-data[i-frame])
  deltas.push(sum/(frame*255))
 }
 for(let i=1;i<deltas.length;i++){
  const v=deltas[i]
  if(v<.027||v<deltas[i-1]||v<=(deltas[i+1]||0))continue
  const baseline=mean(deltas.slice(Math.max(0,i-6),i))
  const after=mean(deltas.slice(i+1,i+4))
  if(v>.085&&v>2.1*Math.max(baseline,after))add(i/rate,'scene',.7+v)
  else if(v>baseline*1.65+.012)add(i/rate,'motion',.35+2.5*(v-baseline))
 }
}
function sound(data,add){
 // RMS over 50 ms at 2000 Hz. An adaptive noise floor suppresses quiet background noise.
 const levels=[]
 for(let i=0;i+200<=data.length;i+=200){
  let energy=0
  for(let j=i;j<i+200;j+=2)energy+=data.readInt16LE(j)**2
  levels.push(Math.sqrt(energy/100)/32768)
 }
 const floor=Math.max(.005,mean(levels)*.14)
 let quiet=0
 for(let i=0;i<levels.length;i++){
  const v=levels[i]
  if(v<floor){quiet++;continue}
  if(quiet>=8&&quiet<i)add((i-quiet/2)/20,'pause',.58+Math.min(.25,quiet/100))
  quiet=0
  const baseline=mean(levels.slice(Math.max(0,i-8),i))
  if(i>=4&&v>Math.max(.018,baseline*2.25)&&v>levels[i-1]*1.35)add(i/20,'sound',Math.min(.76,.4+1.35*(v-baseline)))
 }
}
async function scan(file,from,to,job){
 if(!file.video||file.still)throw Error('Chọn video có chuyển động trên V1.')
 if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to>file.duration+.001||to-from<.5||to-from>3600)
  throw Error('Chọn đoạn từ 0,5 giây đến 60 phút trong tệp gốc.')
 const span=to-from,items=[]
 const add=(t,kind,score)=>{
  if(t>.1&&t<span-.1)items.push({t,kind,score:Math.min(1,Math.round(score*1000)/1000)})
 }
 const src=['-v','error',...secure,'-threads','2','-ss',String(from),'-t',String(span),'-i',file.path]
 job.stage='Tìm điểm đổi cảnh và chuyển động'
 const video=await ff([...src,'-map','0:'+file.index,'-an','-vf','fps=8,scale=16:10:flags=area,format=rgb24','-f','rawvideo','pipe:1'],{job})
 if(video.data.length<frame)throw Error('Không đọc được khung hình.')
 picture(video.data,add)
 job.progress=70
 if(file.audio){
  job.stage='Đo âm lượng và khoảng lặng'
  const audio=await ff([...src,'-map','0:a:0','-vn','-ac','1','-ar','2000','-f','s16le','pipe:1'],{job})
  sound(audio.data,add)
 }
 // Keep at most one peak per 250 ms and signal type, prioritising distinct peaks.
 const peaks=new Map()
 for(const x of items){
  const key=x.kind+Math.floor(x.t*4)
  if(!peaks.has(key)||peaks.get(key).score<x.score)peaks.set(key,x)
 }
 return {items:[...peaks.values()].sort((a,b)=>b.score-a.score).slice(0,4000).sort((a,b)=>a.t-b.t),audio:!!file.audio}
}
module.exports={scan,picture,sound}
