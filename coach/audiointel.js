'use strict'
// VietCut Music Intelligence Engine (pure Node DSP on 100 Hz FFmpeg envelopes).
// Provides energy/bass analysis, drop/climax detection, music structure sections,
// mood classification, and video/prompt-aware music recommendation.

const MOODS={
 gaming:{id:'gaming',label:'Sôi động / Gaming',bpm:[128,175],category:'electronic',query:'electronic'},
 upbeat:{id:'upbeat',label:'Vlog / Năng lượng',bpm:[112,136],category:'upbeat',query:'upbeat'},
 cinematic:{id:'cinematic',label:'Điện ảnh / Cao trào',bpm:[75,125],category:'cinematic',query:'cinematic'},
 chill:{id:'chill',label:'Chill / Nhẹ nhàng',bpm:[72,108],category:'chill',query:'chill'},
 emotional:{id:'emotional',label:'Cảm xúc / Sâu lắng',bpm:[60,94],category:'piano',query:'piano'},
 vietnam:{id:'vietnam',label:'Việt Nam / Á Đông',bpm:[70,125],category:'vietnam',query:'vietnam'}
}

function percentile(sorted,p){
 if(!sorted.length)return 0
 const idx=Math.min(sorted.length-1,Math.max(0,Math.floor(sorted.length*p)))
 return sorted[idx]
}

function analyzeEnvelopes(energy,lowEnergy=null,fps=100,beatInfo=null){
 const n=energy?.length||0
 if(n<fps)return {energy:0,bassRatio:0,dynamicRange:1,mood:'chill',moodLabel:MOODS.chill.label,drops:[],sections:[]}
 const low=lowEnergy?.length===n?lowEnergy:energy
 let sumE=0,sumL=0,maxE=1e-6
 const vals=new Float32Array(n)
 for(let i=0;i<n;i++){
  const e=Math.max(0,energy[i]||0),l=Math.max(0,low[i]||0)
  vals[i]=e;sumE+=e;sumL+=l;if(e>maxE)maxE=e
 }
 const sorted=Float32Array.from(vals).sort()
 const meanE=sumE/n,p20=percentile(sorted,.2),p75=percentile(sorted,.75),p90=percentile(sorted,.9),p95=percentile(sorted,.95)
 const bassRatio=Number(Math.min(1,sumL/(sumE+1e-6)).toFixed(3))
 const dynamicRange=Number(Math.min(12,p90/(p20+meanE*.08+1e-6)).toFixed(2))
 // Absolute loudness scaled to 0..100 for 16-bit PCM RMS (typical mastered track meanE ~ 2500..9000)
 const energyLevel=Math.round(Math.max(0,Math.min(100,Math.log1p(meanE/240)/Math.log1p(9000/240)*100)))

 // Prefix sums of bass-weighted energy for O(1) pre/post window comparison (drop detection)
 const pref=new Float64Array(n+1)
 for(let i=0;i<n;i++)pref[i+1]=pref[i]+vals[i]*.55+Math.max(0,low[i]||0)*.45
 const win=Math.round(fps*1.5),step=Math.max(1,Math.round(fps*.1))
 const avg=(a,b)=>{
  const lo=Math.max(0,a),hi=Math.min(n,b)
  return hi>lo?(pref[hi]-pref[lo])/(hi-lo):0
 }
 const globalMix=pref[n]/n
 const candidates=[]
 const scanStart=Math.round(fps*2),scanEnd=n-Math.round(fps*1.5)
 for(let i=scanStart;i<scanEnd;i+=step){
  const pre=avg(i-win,i),post=avg(i,i+win)
  if(post>pre*1.28&&post>globalMix*.95&&post>p75*.55){
   const strength=(post-pre)/(globalMix+1e-6)
   candidates.push({i,t:i/fps,strength})
  }
 }
 // Pick non-overlapping local maxima (min 4s apart), top 8 strongest
 const drops=[]
 for(const c of candidates.slice().sort((a,b)=>b.strength-a.strength)){
  if(drops.some(d=>Math.abs(d.t-c.t)<4))continue
  let t=c.t
  if(beatInfo?.period>0){
   const k=Math.round((t-(beatInfo.offset||0))/beatInfo.period)
   const snapped=(beatInfo.offset||0)+k*beatInfo.period
   if(Math.abs(snapped-t)<=.15&&snapped>=0&&snapped<=n/fps)t=snapped
  }
  drops.push({t:Math.round(t*100)/100,strength:Number(Math.min(1,c.strength/1.8).toFixed(2))})
  if(drops.length>=8)break
 }
 drops.sort((a,b)=>a.t-b.t)

 // Structure sections (~4s..8s blocks)
 const dur=n/fps,blockSec=dur>60?8:4,sections=[]
 for(let s=0;s<dur-.5;s+=blockSec){
  const e=Math.min(dur,s+blockSec)
  const bAvg=avg(Math.round(s*fps),Math.round(e*fps))
  const nextAvg=e<dur?avg(Math.round(e*fps),Math.round(Math.min(dur,e+blockSec)*fps)):bAvg
  let label='groove'
  if(s===0&&bAvg<globalMix*.85)label='intro'
  else if(e>=dur-.5&&bAvg<globalMix*.85)label='outro'
  else if(drops.some(d=>d.t>=s&&d.t<e))label='drop'
  else if(bAvg>=p95*.55&&bAvg>globalMix*1.12)label='drop'
  else if(nextAvg>bAvg*1.22&&drops.some(d=>d.t>=e&&d.t<e+blockSec))label='build'
  else if(bAvg<globalMix*.78)label='calm'
  if(sections.length&&sections.at(-1).label===label)sections.at(-1).end=Math.round(e*10)/10
  else sections.push({start:Math.round(s*10)/10,end:Math.round(e*10)/10,label})
 }

 // Mood classification from BPM + energy + bass + dynamics
 const bpm=Number(beatInfo?.bpm)||110
 let mood='chill'
 if(bpm>=132||(bpm>=122&&bassRatio>=.4&&energyLevel>=58))mood='gaming'
 else if(bpm>=112&&energyLevel>=50)mood='upbeat'
 else if(dynamicRange>=2.2&&bpm>=74&&bpm<=126)mood='cinematic'
 else if(bpm<=92&&energyLevel<52)mood='emotional'
 else mood='chill'

 return {
  energy:energyLevel,bassRatio,dynamicRange,
  mood,moodLabel:MOODS[mood].label,
  drops,sections
 }
}

const stripDiacritics=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase()

function recommend({project,files={},memory=null,prompt=''}={}){
 const q=stripDiacritics(prompt).trim()
 let targetMood='',reason='',explicit=false
 const matchAny=words=>words.some(w=>q.includes(w))
 if(q){
  explicit=true
  if(matchAny(['viet nam','vietnam','dan tranh','dan bau','co truyen','truyen thong','saigon','sai gon','ha noi','du lich viet','que huong'])){
   targetMood='vietnam';reason='Khớp yêu cầu phong cách Việt Nam / Á Đông.'
  }else if(matchAny(['gaming','game','cuon','edm','bass','nhanh','highlight','action','hanh dong','pha bong','the thao','drop','manh'])){
   targetMood='gaming';reason='Khớp yêu cầu nhịp nhanh, mạnh (Gaming / Action).'
  }else if(matchAny(['dien anh','cinematic','hoi hop','bi an','epic','trailer','hung trang','phim'])){
   targetMood='cinematic';reason='Khớp yêu cầu không khí điện ảnh, có cao trào.'
  }else if(matchAny(['buon','cam xuc','lang man','tam trang','piano','sau lang','ky niem','emotional'])){
   targetMood='emotional';reason='Khớp yêu cầu giai điệu chậm, giàu cảm xúc.'
  }else if(matchAny(['vlog','vui','tuoi','nang luong','du lich','mua he','energy','upbeat','tiktok'])){
   targetMood='upbeat';reason='Khớp yêu cầu nhịp vui tươi, phù hợp vlog / video ngắn.'
  }else if(matchAny(['chill','lofi','nhe nhang','ca phe','hoc bai','thu gian','ambient','yen binh'])){
   targetMood='chill';reason='Khớp yêu cầu nền nhạc nhẹ nhàng, thư giãn.'
  }
 }
 if(!targetMood){
  const clips=Array.isArray(project?.clips)?project.clips:[]
  let totalDur=0,hasSpeech=false
  for(const c of clips){
   const d=Math.max(.1,(Number(c.end)||0)-(Number(c.start)||0))/(Number(c.speed)||1)
   totalDur+=d
   if(files[c.id]?.audio&&(c.volume==null||c.volume>0))hasSpeech=true
  }
  const avgClip=clips.length?totalDur/clips.length:4
  if(clips.length>=4&&avgClip<2.2){
   targetMood='gaming';reason='Dòng thời gian có nhiều đoạn cắt nhanh (trung bình '+avgClip.toFixed(1)+'s/cảnh) → hợp nhạc nhịp nhanh.'
  }else if(project?.ratio==='9:16'&&avgClip<4.5){
   targetMood='upbeat';reason='Khung dọc 9:16 nhịp gọn ('+avgClip.toFixed(1)+'s/cảnh) → hợp nhạc năng lượng / vlog.'
  }else if(hasSpeech&&avgClip>=4){
   targetMood='chill';reason='Video có giọng nói và nhịp cảnh chậm → hợp nhạc Chill / Piano nhẹ (nên bật Tự hạ nhạc khi nói).'
  }else if(avgClip>=5){
   targetMood='cinematic';reason='Các cảnh dài ('+avgClip.toFixed(1)+'s/cảnh) → hợp nhạc Điện ảnh giàu độ động.'
  }else{
   targetMood='chill';reason='Đề xuất nhạc nhẹ cân bằng cho cấu trúc dự án hiện tại.'
  }
  // Softly bias toward preferred mood from Adaptive Music Memory ONLY when no explicit prompt and mood is generic
  if(!explicit&&memory?.preferredMood&&MOODS[memory.preferredMood]&&targetMood==='chill'&&!hasSpeech){
   targetMood=memory.preferredMood
   reason+=' (Có tham khảo nhẹ sở thích trước đây: '+MOODS[targetMood].label+'.)'
  }
 }
 const spec=MOODS[targetMood]||MOODS.chill
 const localMatches=Object.values(files).filter(f=>f?.audio&&!f.video).map(f=>{
  let score=50
  const name=stripDiacritics(f.name)
  if(q&&q.split(/\s+/).some(w=>w.length>2&&name.includes(w)))score+=35
  if(memory?.favorites?.includes(f.id))score+=15
  return {id:f.id,name:f.name,duration:Math.round(f.duration||0),score}
 }).sort((a,b)=>b.score-a.score)

 return {
  targetMood:spec.id,
  targetMoodLabel:spec.label,
  targetBpm:spec.bpm,
  suggestedCategory:spec.category,
  suggestedQuery:q&&!explicit?spec.query:(q&&spec.id==='chill'?prompt.trim():spec.query),
  reason,
  localMatches
 }
}

module.exports={MOODS,analyzeEnvelopes,recommend}
