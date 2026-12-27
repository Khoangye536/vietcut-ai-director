'use strict'
const fs=require('node:fs'),path=require('node:path')
const TextFX=require('./public/textfx')
const Follow=require('./public/follow')
const clamp=(n,lo,hi,def=lo)=>Number.isFinite(+n)?Math.min(hi,Math.max(lo,+n)):def
function assTime(sec){
 const cs=Math.max(0,Math.round(+(clamp(sec,0,86400,0)*100).toFixed(4)))
 const h=Math.floor(cs/360000),m=Math.floor(cs/6000)%60,s=Math.floor(cs/100)%60,c=cs%100
 return h+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(c).padStart(2,'0')
}
function assColor(hex,alpha=1){
 const h=/^#[0-9a-f]{6}$/i.test(String(hex||''))?String(hex).slice(1):'ffffff'
 const r=h.slice(0,2),g=h.slice(2,4),b=h.slice(4,6)
 const a=Math.round((1-clamp(alpha,0,1,1))*255).toString(16).padStart(2,'0')
 return ('&H'+a+b+g+r).toUpperCase()
}
function escText(s){
 return String(s||'')
  .replace(/[\0\r]/g,'')
  .replace(/\\/g,'\\\u2060')
  .replace(/\{/g,'\\{')
  .replace(/\}/g,'\\}')
  .replace(/\n/g,'\\N')
}
function escFilterPath(p){
 return String(p||'').replace(/\\/g,'/').replace(/:/g,'\\:').replace(/'/g,"\\'")
}
function alignCode(align){
 return align==='left'?4:align==='right'?6:5
}
function resolveFont(id){
 const info=TextFX.fontOf(id)
 const dir=process.env.WINDIR?path.join(process.env.WINDIR,'Fonts'):''
 if(dir&&info.files){
  const found=Object.values(info.files).filter(f=>fs.existsSync(path.join(dir,f)))
  if(found.length)return {name:info.id,files:found}
 }
 const fallback=TextFX.fontOf('Arial')
 const found=dir?Object.values(fallback.files).filter(f=>fs.existsSync(path.join(dir,f))):[]
 return {name:'Arial',files:found}
}
const frzNum=n=>Number(Number(n||0).toFixed(2))
function loopTags(fx,segStart,segEnd,inEnd,outStart,beats,baseFrz=0){
 const lo=Math.max(segStart,inEnd),hi=Math.min(segEnd,outStart)
 if(fx.loop==='none'||hi-lo<.08)return ''
 const ms=t=>Math.max(0,Math.round((t-segStart)*1000))
 let tags=''
 if(fx.loop==='wiggle'){
  const half=.4
  let t=lo,step=0
  tags+='\\frz'+frzNum(baseFrz-3)
  while(t<hi&&step<120){
   const next=Math.min(hi,t+half),ang=frzNum(baseFrz+(step%2===0?3:-3))
   tags+='\\t('+ms(t)+','+ms(next)+',\\frz'+ang+')'
   t=next;step++
  }
 }else if(fx.loop==='breathe'){
  const half=.8
  let t=lo,step=0
  while(t<hi&&step<100){
   const next=Math.min(hi,t+half),sc=step%2===0?107:100
   tags+='\\t('+ms(t)+','+ms(next)+',\\fscx'+sc+'\\fscy'+sc+')'
   t=next;step++
  }
 }else if(TextFX.isBeatLoop(fx.loop)){
  const bts=TextFX.beatsInRange(beats,lo,hi)
  bts.forEach((bt,idx)=>{
   const t0=ms(bt)
   if(fx.loop==='beatBounce'){
    const t1=Math.min(ms(hi),t0+60),t2=Math.min(ms(hi),t0+220)
    if(t1>t0)tags+='\\t('+t0+','+t1+',\\fscx118\\fscy118)'
    if(t2>t1)tags+='\\t('+t1+','+t2+',\\fscx100\\fscy100)'
   }else{
    const dir=idx%2?-4:4
    const t1=Math.min(ms(hi),t0+50),t2=Math.min(ms(hi),t0+200)
    if(t1>t0)tags+='\\t('+t0+','+t1+',\\fscx125\\fscy125\\frz'+frzNum(baseFrz+dir)+')'
    if(t2>t1)tags+='\\t('+t1+','+t2+',\\fscx100\\fscy100\\frz'+frzNum(baseFrz)+')'
   }
  })
 }
 return tags
}
function bodyFor(title,fx,segStart,segEnd,inDur,outDur){
 const raw=String(title.text||'').replace(/[\0\r]/g,'').slice(0,320)
 if(fx.karaoke){
  const ws=TextFX.words(title)
  if(!ws.length)return escText(raw)
  let out='',cursor=segStart,future=false
  for(const w of ws){
   const nl=w.newline?'\\N':''
   if(w.end<=segStart){
    out+='{\\k0}'+escText(w.text)+nl
    continue
   }
   if(w.start>=segEnd){
    if(!future){
     const rem=Math.max(1,Math.round((segEnd-cursor)*100)+9999)
     out+='{\\k'+rem+'}'
     future=true
    }
    out+=escText(w.text)+nl
    continue
   }
   const wsStart=Math.max(segStart,w.start),wsEnd=Math.min(segEnd,w.end)
   const gap=Math.round((wsStart-cursor)*100)
   if(gap>0)out+='{\\k'+gap+'}'
   const dur=Math.max(1,Math.round((wsEnd-wsStart)*100))
   out+='{\\k'+dur+'}'+escText(w.text)+nl
   cursor=wsEnd
  }
  return out
 }
 if(fx.in==='typewriter'&&inDur>0){
  const chars=[...raw]
  const total=chars.filter(c=>c!=='\n').length
  if(!total)return ''
  const titleStart=Number(title.start)||0
  const inMs=Math.round(inDur*1000),segOff=Math.round((segStart-titleStart)*1000)
  let out='',idx=0
  for(const ch of chars){
   if(ch==='\n'){out+='\\N';continue}
   const at=Math.round((idx/total)*inMs)-segOff
   const safe=escText(ch)
   out+=at>0?'{\\alpha&HFF&\\t('+at+','+at+',\\alpha&H00&)}'+safe:safe
   idx++
  }
  return out
 }
 return escText(raw)
}
function trackSegments(track,start,end){
 const pts=track.points
 const times=[start]
 for(const p of pts){
  if(p.t>start+.005&&p.t<end-.005)times.push(p.t)
 }
 times.push(end)
 const segs=[]
 for(let i=0;i<times.length-1;i++){
  const s0=times[i],s1=times[i+1]
  if(s1-s0<.004)continue
  segs.push([s0,s1,Follow.sampleTrack(track,s0),Follow.sampleTrack(track,s1)])
 }
 return segs
}
function trackedTags(fx,p0,p1,w,h,segStart,segEnd,titleStart,titleEnd,inDur,outDur,useScale,beats,isGlow,baseFrz=0){
 const spanMs=Math.max(10,Math.round((segEnd-segStart)*1000))
 const x0=Math.round(p0.x*w),y0=Math.round(p0.y*h)
 const x1=Math.round(p1.x*w),y1=Math.round(p1.y*h)
 let t='\\an'+alignCode(fx.style.align)
 if(Math.abs(baseFrz)>.01)t+='\\frz'+frzNum(baseFrz)
 if(x0!==x1||y0!==y1)t+='\\move('+x0+','+y0+','+x1+','+y1+')'
 else t+='\\pos('+x0+','+y0+')'
 if(useScale){
  const s0=Math.round(clamp(p0.s,.2,4,1)*100),s1=Math.round(clamp(p1.s,.2,4,1)*100)
  t+='\\fscx'+s0+'\\fscy'+s0
  if(s0!==s1)t+='\\t(0,'+spanMs+',\\fscx'+s1+'\\fscy'+s1+')'
 }
 // Piecewise fade/alpha for tracked titles overlapping enter/exit windows
 const inEnd=titleStart+inDur,outStart=titleEnd-outDur
 const alphaHex=a=>Math.round((1-clamp(a,0,1,1))*255).toString(16).padStart(2,'0').toUpperCase()
 const hasFadeIn=inDur>0&&fx.in!=='none'&&fx.in!=='typewriter'&&segStart<inEnd
 const hasFadeOut=outDur>0&&fx.out!=='none'&&segEnd>outStart
 if(hasFadeIn&&!hasFadeOut){
  const a0=clamp((segStart-titleStart)/inDur,0,1,0),a1=clamp((segEnd-titleStart)/inDur,0,1,1)
  const t1=Math.min(spanMs,Math.max(1,Math.round((Math.min(segEnd,inEnd)-segStart)*1000)))
  t+='\\alpha&H'+alphaHex(a0)+'&\\t(0,'+t1+',\\alpha&H'+alphaHex(a1)+'&)'
 }else if(hasFadeOut&&!hasFadeIn){
  const a0=clamp((titleEnd-segStart)/outDur,0,1,1),a1=clamp((titleEnd-segEnd)/outDur,0,1,0)
  const t0=Math.max(0,Math.round((Math.max(segStart,outStart)-segStart)*1000))
  if(a0<1)t+='\\alpha&H'+alphaHex(a0)+'&'
  t+='\\t('+t0+','+spanMs+',\\alpha&H'+alphaHex(a1)+'&)'
 }else if(hasFadeIn&&hasFadeOut){
  t+='\\fad('+Math.min(spanMs,Math.round(inDur*1000))+','+Math.min(spanMs,Math.round(outDur*1000))+')'
 }
 t+=loopTags(fx,segStart,segEnd,inEnd,outStart,beats,baseFrz)
 if(isGlow)t+='\\blur7\\1a&HFF&\\3a&H66&\\4a&HFF&'
 return '{'+t+'}'
}
function segmentTags(fx,px,py,dist,segStart,segEnd,useIn,useOut,inDur,outDur,beats,isGlow,baseFrz=0){
 const spanMs=Math.max(10,Math.round((segEnd-segStart)*1000))
 const inMs=useIn?Math.round(inDur*1000):0
 const outMs=useOut?Math.round(outDur*1000):0
 const outStartMs=Math.max(0,spanMs-outMs)
 let t='\\an'+alignCode(fx.style.align)
 if(Math.abs(baseFrz)>.01&&!(useIn&&inMs>0&&fx.in==='spinIn'))t+='\\frz'+frzNum(baseFrz)
 // Position or slide move
 if(useIn&&TextFX.isSlide(fx.in)&&inMs>0){
  const [vx,vy]=TextFX.slideVec(fx.in,dist)
  t+='\\move('+(px+vx)+','+(py+vy)+','+px+','+py+',0,'+inMs+')'
 }else if(useOut&&TextFX.isSlide(fx.out)&&outMs>0){
  const [vx,vy]=TextFX.slideVec(fx.out,dist)
  t+='\\move('+px+','+py+','+(px-vx)+','+(py-vy)+','+outStartMs+','+spanMs+')'
 }else{
  t+='\\pos('+px+','+py+')'
 }
 // Fade (applies cleanly on top of slide/fade/typewriter/etc.)
 let fadIn=0,fadOut=0
 if(useIn&&inMs>0&&(fx.in==='fade'||TextFX.isSlide(fx.in)))fadIn=inMs
 if(useOut&&outMs>0&&(fx.out==='fade'||TextFX.isSlide(fx.out)))fadOut=outMs
 if(fadIn||fadOut)t+='\\fad('+fadIn+','+fadOut+')'
 // Enter transforms
 if(useIn&&inMs>0){
  if(fx.in==='pop'){
   const t1=Math.max(1,Math.round(inMs*.65))
   t+='\\fscx40\\fscy40\\alpha&HFF&\\t(0,'+t1+',\\fscx114\\fscy114\\alpha&H00&)\\t('+t1+','+inMs+',\\fscx100\\fscy100)'
  }else if(fx.in==='zoomIn'){
   t+='\\fscx55\\fscy55\\alpha&HFF&\\t(0,'+inMs+',\\fscx100\\fscy100\\alpha&H00&)'
  }else if(fx.in==='zoomOut'){
   t+='\\fscx155\\fscy155\\alpha&HFF&\\t(0,'+inMs+',\\fscx100\\fscy100\\alpha&H00&)'
  }else if(fx.in==='blurIn'){
   t+='\\blur14\\alpha&HFF&\\t(0,'+inMs+',\\blur0\\alpha&H00&)'
  }else if(fx.in==='spinIn'){
   t+='\\frz'+frzNum(baseFrz-14)+'\\fscx85\\fscy85\\alpha&HFF&\\t(0,'+inMs+',\\frz'+frzNum(baseFrz)+'\\fscx100\\fscy100\\alpha&H00&)'
  }
 }
 // Loop transforms
 t+=loopTags(fx,segStart,segEnd,segStart+(useIn?inDur:0),segEnd-(useOut?outDur:0),beats,baseFrz)
 // Exit transforms
 if(useOut&&outMs>0){
  if(fx.out==='pop'){
   const t1=outStartMs+Math.max(1,Math.round(outMs*.35))
   t+='\\t('+outStartMs+','+t1+',\\fscx112\\fscy112)\\t('+t1+','+spanMs+',\\fscx40\\fscy40\\alpha&HFF&)'
  }else if(fx.out==='zoomIn'){
   t+='\\t('+outStartMs+','+spanMs+',\\fscx150\\fscy150\\alpha&HFF&)'
  }else if(fx.out==='zoomOut'){
   t+='\\t('+outStartMs+','+spanMs+',\\fscx50\\fscy50\\alpha&HFF&)'
  }else if(fx.out==='blurOut'){
   t+='\\t('+outStartMs+','+spanMs+',\\blur14\\alpha&HFF&)'
  }else if(fx.out==='spinOut'){
   t+='\\t('+outStartMs+','+spanMs+',\\frz'+frzNum(baseFrz+14)+'\\fscx85\\fscy85\\alpha&HFF&)'
  }
 }
 if(isGlow){
  t+='\\blur7\\1a&HFF&\\3a&H66&\\4a&HFF&'
 }
 return '{'+t+'}'
}
function buildAss(titles,opts={}){
 const w=Math.round(opts.w||1920),h=Math.round(opts.h||1080)
 const beats=opts.beats||null
 const scale=Math.min(w,h)/1080
 const dist=Math.round(Math.min(w,h)*.14)
 const styles=[],events=[],fontSet=new Set()
 titles.forEach((t,i)=>{
  const start=clamp(t.start,0,86400,0),end=clamp(t.end,0,86400,0)
  if(end<=start)return
  const tracked=TextFX.hasTrack(t)
  const fx=TextFX.active(t)?TextFX.clean(t.fx,t):TextFX.needsAss(t)?TextFX.defaults(t):null
  if(!fx)return
  const baseFrz=-TextFX.rotationOf(t)
  const font=resolveFont(fx.style.font)
  for(const f of font.files)fontSet.add(f)
  const size=Math.max(8,Math.round(Math.min(w,h)*clamp(t.size,2,14,6)/100))
  const styleName='T'+i
  const primary=fx.karaoke?assColor(fx.style.karaokeColor,1):assColor(t.color||'#ffffff',1)
  const secondary=assColor(t.color||'#ffffff',1)
  const useBox=!!fx.style.box
  const outlineCol=useBox?assColor(fx.style.boxColor,fx.style.boxAlpha):assColor(fx.style.outlineColor,1)
  const backCol=useBox?assColor(fx.style.boxColor,fx.style.boxAlpha):assColor(fx.style.shadowColor,.75)
  const borderStyle=useBox?3:1
  const outline=useBox?Math.max(4,Math.round(size*.22)):Math.round(fx.style.outline*scale*10)/10
  const shadow=useBox?0:Math.round(fx.style.shadow*scale*10)/10
  const bold=fx.style.bold?-1:0,italic=fx.style.italic?-1:0
  const align=alignCode(fx.style.align)
  styles.push('Style: '+styleName+','+font.name+','+size+','+primary+','+secondary+','+outlineCol+','+backCol+','+bold+','+italic+',0,0,100,100,0,0,'+borderStyle+','+outline+','+shadow+','+align+',20,20,20,1')
  const {span,inDur,outDur}=TextFX.timing(t,fx)
  if(tracked){
   const segs=trackSegments(t.track,start,end)
   for(const [s0,s1,p0,p1] of segs){
    const body=bodyFor(t,fx,s0,s1,inDur,outDur)
    if(fx.style.glow&&!useBox){
     const gTags=trackedTags(fx,p0,p1,w,h,s0,s1,start,end,inDur,outDur,!!t.track.scale,beats,true,baseFrz)
     events.push('Dialogue: 0,'+assTime(s0)+','+assTime(s1)+','+styleName+',,0,0,0,,'+gTags+body)
    }
    const tags=trackedTags(fx,p0,p1,w,h,s0,s1,start,end,inDur,outDur,!!t.track.scale,beats,false,baseFrz)
    events.push('Dialogue: 1,'+assTime(s0)+','+assTime(s1)+','+styleName+',,0,0,0,,'+tags+body)
   }
   return
  }
  const px=Math.round(w*clamp(t.x,0,100,50)/100)
  const py=Math.round(h*clamp(t.y,5,95,80)/100)
  const bothSlide=TextFX.isSlide(fx.in)&&TextFX.isSlide(fx.out)&&inDur>0&&outDur>0
  const segments=bothSlide
   ?[[start,start+span/2,true,false],[start+span/2,end,false,true]]
   :[[start,end,true,true]]
  for(const [s0,s1,useIn,useOut] of segments){
   const body=bodyFor(t,fx,s0,s1,useIn?inDur:0,useOut?outDur:0)
   if(fx.style.glow&&!useBox){
    const gTags=segmentTags(fx,px,py,dist,s0,s1,useIn,useOut,inDur,outDur,beats,true,baseFrz)
    events.push('Dialogue: 0,'+assTime(s0)+','+assTime(s1)+','+styleName+',,0,0,0,,'+gTags+body)
   }
   const tags=segmentTags(fx,px,py,dist,s0,s1,useIn,useOut,inDur,outDur,beats,false,baseFrz)
   events.push('Dialogue: 1,'+assTime(s0)+','+assTime(s1)+','+styleName+',,0,0,0,,'+tags+body)
  }
 })
 const ass=[
  '[Script Info]',
  'ScriptType: v4.00+',
  'WrapStyle: 2',
  'ScaledBorderAndShadow: yes',
  'PlayResX: '+w,
  'PlayResY: '+h,
  '',
  '[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  ...styles,
  '',
  '[Events]',
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ...events,
  ''
 ].join('\n')
 return {ass,fonts:[...fontSet],count:events.length}
}
function copyFonts(fonts,fontsDir){
 fs.mkdirSync(fontsDir,{recursive:true})
 const winFonts=process.env.WINDIR?path.join(process.env.WINDIR,'Fonts'):''
 if(!winFonts)return
 for(const file of fonts){
  const src=path.join(winFonts,file),dst=path.join(fontsDir,file)
  if(fs.existsSync(src)&&!fs.existsSync(dst))fs.copyFileSync(src,dst)
 }
}
// Write ASS file and copy needed fonts inside job temp dir; return FFmpeg filter string.
function prepare(titles,dir,w,h,opts={}){
 const name=opts.filename||'captions.ass'
 const fontSub=opts.fontsSub||'fonts'
 const {ass,fonts,count}=buildAss(titles,{w,h,beats:opts.beats||null})
 if(!count)return ''
 const assPath=path.join(dir,name)
 const fontsDir=path.join(dir,fontSub)
 fs.writeFileSync(assPath,'\uFEFF'+ass,'utf8')
 copyFonts(fonts,fontsDir)
 if(opts.absolute){
  return "ass=filename='"+escFilterPath(assPath)+"':fontsdir='"+escFilterPath(fontsDir)+"'"
 }
 return 'ass=filename='+name+':fontsdir='+fontSub
}
module.exports={assTime,assColor,escText,escFilterPath,buildAss,prepare,resolveFont}
