'use strict'
// Pure subtitle parsing, timeline-accurate time mapping, auto-wrapping,
// merge/split, non-overlap normalization, find/replace, and SRT export.
const Captions=(()=>{
 const round3=x=>Math.round(x*1000)/1000
 const clean=s=>String(s||'').replace(/\r/g,'').replace(/<[^>]*>/g,'').replace(/[ \t]+/g,' ').trim()
 const flat=s=>clean(s).replace(/\n+/g,' ').replace(/\s+/g,' ').trim()

 function toSec(t){
  return String(t||'0').trim().replace(',','.').split(':').reduce((n,v)=>n*60+Number(v||0),0)
 }

 function fmtSRT(sec){
  const ms=Math.max(0,Math.round((Number(sec)||0)*1000))
  const h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),r=ms%1000
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+','+String(r).padStart(3,'0')
 }

 function parseSRT(data){
  const out=[]
  for(const block of String(data||'').replace(/^\uFEFF/,'').replace(/\r/g,'').split(/\n\s*\n/)){
   const lines=block.split('\n'),i=lines.findIndex(l=>l.includes('-->'))
   if(i<0)continue
   const m=lines[i].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/)
   if(!m)continue
   const start=toSec(m[1]),end=toSec(m[2])
   const text=clean(lines.slice(i+1).join('\n')).slice(0,320)
   if(Number.isFinite(start)&&Number.isFinite(end)&&end>start&&text)out.push({start,end,text})
  }
  return out
 }

 // Parse FFmpeg whisper format=json (JSONL: one object per line with start/end in ms or s, text, optional words/tokens).
 function parseWhisperJSON(data){
  const raw=String(data||'').trim()
  if(!raw)return {cues:[],wordSource:'estimated'}
  const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  let items=[]
  try{
   if(raw.startsWith('['))items=JSON.parse(raw)
   else items=lines.map(l=>JSON.parse(l))
  }catch{
   return {cues:parseSRT(raw),wordSource:'estimated'}
  }
  const cues=[]
  let hasRealWords=false
  const readTime=v=>{
   if(typeof v==='number'&&Number.isFinite(v))return v
   if(typeof v==='string')return toSec(v)
   return NaN
  }
  // FFmpeg whisper json writes start/end in milliseconds (integers) or seconds; detect via max value or unit.
  // In FFmpeg avfilter af_whisper.c, json outputs {"start": ms, "end": ms, "text": "..."} (in milliseconds).
  for(const it of items){
   if(!it||typeof it!=='object')continue
   let s=readTime(it.start??it.t0??it.offsets?.from),e=readTime(it.end??it.t1??it.offsets?.to)
   if(!Number.isFinite(s)||!Number.isFinite(e))continue
   // FFmpeg whisper json uses milliseconds for integer start/end; seconds if float/string with ':'.
   const isMs=Number.isInteger(it.start)&&Number.isInteger(it.end)&&!String(it.start).includes(':')
   if(isMs){s/=1000;e/=1000}
   const text=flat(it.text||'')
   if(!text||!(e>s))continue
   let words=null
   const wList=Array.isArray(it.words)?it.words:Array.isArray(it.tokens)?it.tokens:null
   if(wList&&wList.length){
    const mapped=[]
    for(const w of wList){
     const wt=flat(w.text??w.word??'')
     let ws=readTime(w.start??w.t0??w.offsets?.from),we=readTime(w.end??w.t1??w.offsets?.to)
     if(isMs&&Number.isInteger(w.start??w.t0??w.offsets?.from)){ws/=1000;we/=1000}
     if(wt&&Number.isFinite(ws)&&Number.isFinite(we)&&we>=ws)mapped.push({text:wt,start:ws,end:we})
    }
    if(mapped.length){words=mapped;hasRealWords=true}
   }
   cues.push(words?{start:s,end:e,text,words}:{start:s,end:e,text})
  }
  return {cues,wordSource:hasRealWords?'whisper':'estimated'}
 }

 function estimateWords(text,start,end){
  const tokens=flat(text).split(/\s+/).filter(Boolean)
  if(!tokens.length)return []
  const dur=Math.max(.02,end-start)
  const weights=tokens.map(tok=>{
   const core=tok.replace(/[^\p{L}\p{N}]/gu,'').length
   const pause=/[.!?…]$/.test(tok)?2:/[,;:]$/.test(tok)?1:0
   return Math.max(1,core)+pause
  })
  const totalW=weights.reduce((a,b)=>a+b,0)||1
  const words=[]
  let cur=start
  for(let i=0;i<tokens.length;i++){
   const next=i===tokens.length-1?end:cur+dur*weights[i]/totalW
   words.push({text:tokens[i],start:round3(cur),end:round3(Math.max(cur+.001,next))})
   cur=next
  }
  return words
 }

 function mapClipCues(rawCues,clip,clipAt,clipLimit,RetimeMod=null){
  const R=RetimeMod||(typeof Retime!=='undefined'?Retime:require('./retime'))
  const mapT=u=>{
   const srcT=Math.max(clip.start,Math.min(clip.end,clip.start+u))
   return Math.max(clipAt,Math.min(clipLimit,clipAt+R.elapsed(clip,srcT)))
  }
  const out=[]
  for(const c of rawCues||[]){
   const start=round3(mapT(c.start)),end=round3(mapT(c.end))
   const text=flat(c.text)
   if(!text||!(end>start+.01))continue
   let words
   if(Array.isArray(c.words)&&c.words.length){
    words=c.words.map(w=>{
     const ws=round3(mapT(w.start)),we=round3(mapT(w.end))
     return {text:flat(w.text),start:Math.max(start,Math.min(end,ws)),end:Math.max(start,Math.min(end,Math.max(ws+.001,we)))}
    }).filter(w=>w.text)
   }else words=estimateWords(text,start,end)
   out.push({start,end,text,words})
  }
  return out
 }

 function wrapLines(text,maxChars=42){
  const s=flat(text)
  const limit=Math.max(12,Math.round(maxChars)||42)
  if(s.length<=limit)return s
  const words=s.split(' ')
  if(words.length<2)return s
  // Find split index that balances both lines and respects maxChars as closely as possible.
  let bestIdx=1,bestScore=Infinity
  for(let i=1;i<words.length;i++){
   const a=words.slice(0,i).join(' '),b=words.slice(i).join(' ')
   const over=Math.max(0,a.length-limit)+Math.max(0,b.length-limit)
   const diff=Math.abs(a.length-b.length)
   const punct=/[,.;:!?…]$/.test(words[i-1])?-4:0
   const score=over*10+diff+punct
   if(score<bestScore){bestScore=score;bestIdx=i}
  }
  return words.slice(0,bestIdx).join(' ')+'\n'+words.slice(bestIdx).join(' ')
 }

 function splitLongCue(cue,maxChars,maxDur){
  const words=cue.words?.length?cue.words:estimateWords(cue.text,cue.start,cue.end)
  const text=words.map(w=>w.text).join(' ')
  if(words.length<2||(cue.end-cue.start<=maxDur&&text.length<=maxChars*2))return [{...cue,text,words}]
  // Pick best split point near the middle, preferring punctuation or inter-word pause.
  const mid=words.length/2
  let best=Math.floor(mid),bestScore=-Infinity
  for(let i=1;i<words.length;i++){
   const leftLen=words.slice(0,i).map(w=>w.text).join(' ').length
   const rightLen=words.slice(i).map(w=>w.text).join(' ').length
   const balance=1-Math.abs(i-mid)/mid
   const punct=/[.!?…]$/.test(words[i-1].text)?2.5:/[,;:]$/.test(words[i-1].text)?1.5:0
   const pause=Math.min(1.5,Math.max(0,(words[i].start-words[i-1].end)*3))
   const fitPenalty=(leftLen>maxChars*2?2:0)+(rightLen>maxChars*2?2:0)
   const score=balance*2+punct+pause-fitPenalty
   if(score>bestScore){bestScore=score;best=i}
  }
  const lw=words.slice(0,best),rw=words.slice(best)
  const cutT=round3(Math.max(cue.start+.05,Math.min(cue.end-.05,(lw.at(-1).end+rw[0].start)/2)))
  const left={start:cue.start,end:cutT,text:lw.map(w=>w.text).join(' '),words:lw}
  const right={start:cutT,end:cue.end,text:rw.map(w=>w.text).join(' '),words:rw}
  return [...splitLongCue(left,maxChars,maxDur),...splitLongCue(right,maxChars,maxDur)]
 }

 function normalize(cues,opts={}){
  const maxChars=Math.max(14,Math.round(opts.maxChars)||42)
  const minDur=Number.isFinite(opts.minDur)?opts.minDur:.7
  const maxDur=Number.isFinite(opts.maxDur)?opts.maxDur:6
  const maxTime=Number.isFinite(opts.maxTime)?opts.maxTime:Infinity
  const style={x:50,y:87,size:4.8,box:true,color:'#ffffff',...(opts.style||{})}

  let list=(cues||[])
   .map(c=>{
    const text=flat(c.text)
    const start=Math.max(0,Number(c.start)||0),end=Math.min(maxTime,Number(c.end)||0)
    if(!text||!(end>start+.01))return null
    const words=Array.isArray(c.words)&&c.words.length?c.words.map(w=>({text:flat(w.text),start:round3(w.start),end:round3(w.end)})).filter(w=>w.text):estimateWords(text,start,end)
    return {start:round3(start),end:round3(end),text,words}
   })
   .filter(Boolean)
   .sort((a,b)=>a.start-b.start||a.end-b.end)

  // 1. Split long cues (> maxDur or > 2*maxChars)
  if(opts.splitLong!==false){
   const split=[]
   for(const c of list)split.push(...splitLongCue(c,maxChars,maxDur))
   list=split
  }

  // 2. Merge very short cues (< minDur) with nearest compatible neighbor
  if(opts.mergeShort!==false&&list.length>1){
   const merged=[]
   for(let i=0;i<list.length;i++){
    const cur=list[i]
    const dur=cur.end-cur.start
    if(dur<minDur){
     const prev=merged.at(-1),next=list[i+1]
     const canPrev=prev&&cur.start-prev.end<=.45&&cur.end-prev.start<=maxDur&&(prev.text.length+1+cur.text.length)<=maxChars*2
     const canNext=next&&next.start-cur.end<=.45&&next.end-cur.start<=maxDur&&(cur.text.length+1+next.text.length)<=maxChars*2
     if(canPrev&&(!canNext||(cur.start-prev.end)<=(next.start-cur.end))){
      prev.end=cur.end;prev.text=(prev.text+' '+cur.text).trim();prev.words=[...prev.words,...cur.words]
      continue
     }
     if(canNext){
      next.start=cur.start;next.text=(cur.text+' '+next.text).trim();next.words=[...cur.words,...next.words]
      continue
     }
    }
    merged.push(cur)
   }
   list=merged
  }

  // 3. Enforce non-overlapping timestamps, clamp words, and wrap to max 2 lines
  const out=[]
  for(const c of list){
   let start=round3(Math.max(0,c.start)),end=round3(Math.min(maxTime,c.end))
   if(out.length&&out.at(-1).end>start){
    const prev=out.at(-1)
    if(start-prev.start>=.08){prev.end=start;prev.words=estimateWords(prev.text,prev.start,prev.end)}
    else start=prev.end
   }
   if(!(end>start+.02))continue
   const rawWords=c.words?.length?c.words:estimateWords(c.text,start,end)
   let words=rawWords.map(w=>{
    const ws=round3(Math.max(start,Math.min(end-.001,w.start)))
    const we=round3(Math.max(ws+.001,Math.min(end,w.end)))
    return {text:w.text,start:ws,end:we}
   })
   if(words.some((w,k)=>!(w.end>w.start)||(k>0&&w.start<words[k-1].start)))words=estimateWords(c.text,start,end)
   out.push({...style,start,end,text:wrapLines(c.text,maxChars),words})
  }
  return out
 }

 function toSRT(titles){
  return (titles||[])
   .slice()
   .sort((a,b)=>a.start-b.start)
   .map((t,i)=>(i+1)+'\n'+fmtSRT(t.start)+' --> '+fmtSRT(t.end)+'\n'+String(t.text||'').trim())
   .join('\n\n')+(titles?.length?'\n':'')
 }

 function splitTitle(t){
  const words=t.words?.length?t.words:estimateWords(t.text,t.start,t.end)
  const lines=String(t.text||'').split('\n').map(s=>s.trim()).filter(Boolean)
  let mid=Math.max(1,Math.floor(words.length/2))
  if(lines.length>=2){
   const firstCount=lines[0].split(/\s+/).filter(Boolean).length
   if(firstCount>0&&firstCount<words.length)mid=firstCount
  }
  if(words.length<2){
   const m=round3((t.start+t.end)/2)
   return [{...structuredClone(t),end:m,words:estimateWords(t.text,t.start,m)},{...structuredClone(t),start:m,words:estimateWords(t.text,m,t.end)}]
  }
  const lw=words.slice(0,mid),rw=words.slice(mid)
  const m=round3(Math.max(t.start+.05,Math.min(t.end-.05,(lw.at(-1).end+rw[0].start)/2)))
  return [
   {...structuredClone(t),end:m,text:lw.map(w=>w.text).join(' '),words:lw},
   {...structuredClone(t),start:m,text:rw.map(w=>w.text).join(' '),words:rw}
  ]
 }

 function mergeTitles(a,b,maxChars=42){
  const start=Math.min(a.start,b.start),end=Math.max(a.end,b.end)
  const wa=a.words?.length?a.words:estimateWords(a.text,a.start,a.end)
  const wb=b.words?.length?b.words:estimateWords(b.text,b.start,b.end)
  const text=wrapLines(flat(a.text)+' '+flat(b.text),maxChars)
  return {...structuredClone(a),start,end,text,words:[...wa,...wb]}
 }

 function replaceAll(titles,find,rep,caseSensitive=false){
  if(!find)return {count:0,titles}
  const escRe=find.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const re=new RegExp(escRe,caseSensitive?'g':'gi')
  let count=0
  const next=titles.map(t=>{
   const matches=String(t.text||'').match(re)
   if(!matches)return t
   count+=matches.length
   const newText=String(t.text||'').replace(re,rep)
   return {...t,text:newText,words:estimateWords(newText,t.start,t.end)}
  })
  return {count,titles:next}
 }

 return {parseSRT,parseWhisperJSON,estimateWords,mapClipCues,wrapLines,normalize,toSRT,splitTitle,mergeTitles,replaceAll,fmtSRT}
})()
if(typeof module!=='undefined')module.exports=Captions
