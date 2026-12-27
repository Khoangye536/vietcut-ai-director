'use strict'
// Shared text effect definitions, validation, presets, and deterministic time curves
// used identically by browser preview and server-side ASS generation.
const TextFX=(()=>{
 const FONTS=[
  {id:'Arial',label:'Arial',css:'Arial,sans-serif',files:{r:'arial.ttf',b:'arialbd.ttf',i:'ariali.ttf',bi:'arialbi.ttf'}},
  {id:'Segoe UI',label:'Segoe UI',css:'"Segoe UI",Arial,sans-serif',files:{r:'segoeui.ttf',b:'segoeuib.ttf',i:'segoeuii.ttf',bi:'segoeuiz.ttf'}},
  {id:'Tahoma',label:'Tahoma',css:'Tahoma,Arial,sans-serif',files:{r:'tahoma.ttf',b:'tahomabd.ttf'}},
  {id:'Times New Roman',label:'Times New Roman',css:'"Times New Roman",serif',files:{r:'times.ttf',b:'timesbd.ttf',i:'timesi.ttf',bi:'timesbi.ttf'}},
  {id:'Bahnschrift',label:'Bahnschrift',css:'Bahnschrift,"Segoe UI",sans-serif',files:{r:'bahnschrift.ttf'}},
  {id:'Calibri',label:'Calibri',css:'Calibri,"Segoe UI",sans-serif',files:{r:'calibri.ttf',b:'calibrib.ttf',i:'calibrii.ttf',bi:'calibriz.ttf'}},
  {id:'Georgia',label:'Georgia',css:'Georgia,serif',files:{r:'georgia.ttf',b:'georgiab.ttf',i:'georgiai.ttf',bi:'georgiaz.ttf'}},
  {id:'Verdana',label:'Verdana',css:'Verdana,sans-serif',files:{r:'verdana.ttf',b:'verdanab.ttf',i:'verdanai.ttf',bi:'verdanaz.ttf'}},
  {id:'Trebuchet MS',label:'Trebuchet MS',css:'"Trebuchet MS",sans-serif',files:{r:'trebuc.ttf',b:'trebucbd.ttf',i:'trebucit.ttf',bi:'trebucbi.ttf'}},
  {id:'Consolas',label:'Consolas',css:'Consolas,monospace',files:{r:'consola.ttf',b:'consolab.ttf',i:'consolai.ttf',bi:'consolaz.ttf'}}
 ]
 const IN_FX=[
  ['none','Không','Hiện ngay khi tới thời điểm bắt đầu.'],
  ['fade','Hiện dần','Tăng độ hiện mượt mà từ trong suốt.'],
  ['slideUp','Trượt lên','Trượt từ dưới lên vị trí chữ.'],
  ['slideDown','Trượt xuống','Trượt từ trên xuống vị trí chữ.'],
  ['slideLeft','Trượt trái','Trượt từ bên phải sang trái.'],
  ['slideRight','Trượt phải','Trượt từ bên trái sang phải.'],
  ['pop','Bật nảy','Phóng bật quá nhẹ rồi thu về kích cỡ chuẩn.'],
  ['zoomIn','Phóng to','Phóng từ nhỏ lên đúng kích cỡ chữ.'],
  ['zoomOut','Thu nhỏ','Thu từ lớn về đúng kích cỡ chữ.'],
  ['typewriter','Gõ chữ','Lần lượt hiện từng ký tự như máy đánh chữ.'],
  ['blurIn','Mờ nét→rõ','Rõ dần từ trạng thái mờ nhòe.'],
  ['spinIn','Xoay nhẹ','Xoay nhẹ và hiện vào khung hình.']
 ]
 const OUT_FX=[
  ['none','Không','Ẩn ngay khi hết thời lượng chữ.'],
  ['fade','Mờ dần','Giảm độ hiện mượt mà về trong suốt.'],
  ['slideUp','Trượt lên','Trượt lên trên rồi ẩn đi.'],
  ['slideDown','Trượt xuống','Trượt xuống dưới rồi ẩn đi.'],
  ['slideLeft','Trượt trái','Trượt sang trái rồi ẩn đi.'],
  ['slideRight','Trượt phải','Trượt sang phải rồi ẩn đi.'],
  ['pop','Thu nảy','Bật nhẹ rồi thu nhỏ biến mất.'],
  ['zoomIn','Phóng to','Phóng lớn ra ngoài rồi mờ dần.'],
  ['zoomOut','Thu nhỏ','Thu nhỏ vào tâm rồi mờ dần.'],
  ['blurOut','Rõ→mờ nét','Mờ nhòe dần trước khi biến mất.'],
  ['spinOut','Xoay nhẹ','Xoay nhẹ rồi mờ dần.']
 ]
 const LOOP_FX=[
  ['none','Không','Giữ chữ đứng yên sau khi vào.'],
  ['beatBounce','Nhún theo nhịp','Phóng nhẹ theo từng nhịp nhạc (cần Dò nhịp).'],
  ['beatPop','Bật theo nhịp','Bật mạnh và nghiêng nhẹ theo từng nhịp nhạc.'],
  ['wiggle','Lắc nhẹ','Nghiêng qua lại nhẹ nhàng suốt đoạn chữ.'],
  ['breathe','Thở','Phập phồng chậm rãi tạo điểm nhấn.']
 ]
 const ALIGNS=[['left','Trái'],['center','Giữa'],['right','Phải']]
 const PRESETS=[
  {id:'sub-white',name:'Phụ đề trắng',color:'#ffffff',fx:{in:'fade',out:'fade',loop:'none',karaoke:false,dur:{in:.18,out:.15},style:{font:'Arial',bold:true,italic:false,align:'center',outline:4,outlineColor:'#000000',shadow:2,shadowColor:'#000000',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#ffe040',glow:false}}},
  {id:'sub-yellow',name:'Vàng nổi bật',color:'#ffe436',fx:{in:'pop',out:'fade',loop:'none',karaoke:false,dur:{in:.3,out:.18},style:{font:'Arial',bold:true,italic:false,align:'center',outline:5,outlineColor:'#000000',shadow:3,shadowColor:'#000000',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#ffffff',glow:false}}},
  {id:'box-dark',name:'Hộp đen',color:'#ffffff',fx:{in:'slideUp',out:'fade',loop:'none',karaoke:false,dur:{in:.3,out:.2},style:{font:'Segoe UI',bold:true,italic:false,align:'center',outline:0,outlineColor:'#000000',shadow:0,shadowColor:'#000000',box:true,boxColor:'#000000',boxAlpha:.72,karaokeColor:'#ffe040',glow:false}}},
  {id:'box-mint',name:'Hộp xanh ngọc',color:'#08241e',fx:{in:'pop',out:'pop',loop:'none',karaoke:false,dur:{in:.28,out:.22},style:{font:'Segoe UI',bold:true,italic:false,align:'center',outline:0,outlineColor:'#000000',shadow:0,shadowColor:'#000000',box:true,boxColor:'#5eebc2',boxAlpha:.92,karaokeColor:'#ffffff',glow:false}}},
  {id:'neon',name:'Neon',color:'#ffffff',fx:{in:'blurIn',out:'blurOut',loop:'breathe',karaoke:false,dur:{in:.4,out:.3},style:{font:'Bahnschrift',bold:true,italic:false,align:'center',outline:3,outlineColor:'#ff2bd6',shadow:0,shadowColor:'#ff2bd6',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#5ef2ff',glow:true}}},
  {id:'karaoke-gold',name:'Karaoke vàng',color:'#ffffff',fx:{in:'none',out:'fade',loop:'none',karaoke:true,dur:{in:.15,out:.15},style:{font:'Arial',bold:true,italic:false,align:'center',outline:4,outlineColor:'#000000',shadow:2,shadowColor:'#000000',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#ffe040',glow:false}}},
  {id:'karaoke-mint',name:'Karaoke xanh',color:'#ffffff',fx:{in:'none',out:'fade',loop:'none',karaoke:true,dur:{in:.15,out:.15},style:{font:'Segoe UI',bold:true,italic:false,align:'center',outline:4,outlineColor:'#000000',shadow:2,shadowColor:'#000000',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#5eebc2',glow:false}}},
  {id:'cinema',name:'Tiêu đề điện ảnh',color:'#f7f4eb',fx:{in:'blurIn',out:'fade',loop:'none',karaoke:false,dur:{in:.6,out:.5},style:{font:'Georgia',bold:false,italic:false,align:'center',outline:0,outlineColor:'#000000',shadow:3,shadowColor:'#000000',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#ffe040',glow:false}}},
  {id:'beat-pop',name:'Nhảy theo nhịp',color:'#ffffff',fx:{in:'zoomIn',out:'zoomOut',loop:'beatBounce',karaoke:false,dur:{in:.28,out:.22},style:{font:'Bahnschrift',bold:true,italic:false,align:'center',outline:4,outlineColor:'#101420',shadow:3,shadowColor:'#000000',box:false,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#ffe040',glow:false}}},
  {id:'type-code',name:'Gõ máy chữ',color:'#a8ffcb',fx:{in:'typewriter',out:'fade',loop:'none',karaoke:false,dur:{in:.9,out:.2},style:{font:'Consolas',bold:true,italic:false,align:'left',outline:0,outlineColor:'#000000',shadow:0,shadowColor:'#000000',box:true,boxColor:'#0c1116',boxAlpha:.78,karaokeColor:'#ffffff',glow:false}}}
 ]
 const clamp=(v,lo,hi,def)=>Number.isFinite(+v)?Math.min(hi,Math.max(lo,+v)):def
 const hex=(c,def='#000000')=>/^#[0-9a-f]{6}$/i.test(String(c||''))?String(c).toLowerCase():def
 const has=(list,id)=>list.some(x=>x[0]===id)
 const fontOf=id=>FONTS.find(f=>f.id===id)||FONTS[0]
 const isBeatLoop=id=>id==='beatBounce'||id==='beatPop'
 const isSlide=id=>id==='slideUp'||id==='slideDown'||id==='slideLeft'||id==='slideRight'
 function defaults(title){
  return {
   in:'none',out:'none',loop:'none',karaoke:false,
   dur:{in:.35,out:.3},
   style:{
    font:'Arial',bold:true,italic:false,align:'center',
    outline:0,outlineColor:'#000000',shadow:title?.box?0:2,shadowColor:'#000000',
    box:!!title?.box,boxColor:'#000000',boxAlpha:.58,karaokeColor:'#ffe040',glow:false
   }
  }
 }
 function clean(raw,title){
  if(!raw||typeof raw!=='object')return null
  const d=defaults(title),s=raw.style&&typeof raw.style==='object'?raw.style:{}
  const out={
   in:has(IN_FX,raw.in)?raw.in:d.in,
   out:has(OUT_FX,raw.out)?raw.out:d.out,
   loop:has(LOOP_FX,raw.loop)?raw.loop:d.loop,
   karaoke:!!raw.karaoke,
   dur:{
    in:Math.round(clamp(raw.dur?.in,.05,2,d.dur.in)*100)/100,
    out:Math.round(clamp(raw.dur?.out,.05,2,d.dur.out)*100)/100
   },
   style:{
    font:fontOf(s.font).id,
    bold:s.bold===undefined?d.style.bold:!!s.bold,
    italic:!!s.italic,
    align:has(ALIGNS,s.align)?s.align:d.style.align,
    outline:Math.round(clamp(s.outline,0,12,d.style.outline)*10)/10,
    outlineColor:hex(s.outlineColor,d.style.outlineColor),
    shadow:Math.round(clamp(s.shadow,0,10,d.style.shadow)*10)/10,
    shadowColor:hex(s.shadowColor,d.style.shadowColor),
    box:s.box===undefined?d.style.box:!!s.box,
    boxColor:hex(s.boxColor,d.style.boxColor),
    boxAlpha:Math.round(clamp(s.boxAlpha,0,1,d.style.boxAlpha)*100)/100,
    karaokeColor:hex(s.karaokeColor,d.style.karaokeColor),
    glow:!!s.glow
   }
  }
  if(raw.preset&&PRESETS.some(p=>p.id===raw.preset))out.preset=raw.preset
  return out
 }
 function active(title){
  return !!(title&&title.fx&&typeof title.fx==='object')
 }
 function rotationOf(title){
  return Math.round(clamp(title?.rot,-180,180,0)*10)/10
 }
 function hasTrack(title){
  return Array.isArray(title?.track?.points)&&title.track.points.length>=2
 }
 function needsAss(title){
  return active(title)||hasTrack(title)||Math.abs(rotationOf(title))>.01
 }
 function preset(id){
  const p=PRESETS.find(x=>x.id===id)
  if(!p)return null
  return {color:p.color,fx:clean({...p.fx,preset:p.id})}
 }
 // Normalize title.words or evenly split title.text by character length.
 function words(title){
  const start=Number(title?.start)||0,end=Math.max(start+.05,Number(title?.end)||start+1)
  if(Array.isArray(title?.words)&&title.words.length){
   const arr=[]
   for(const w of title.words){
    const text=String(w?.text??'').replace(/[\0\r]/g,'')
    if(!text)continue
    const s=clamp(w.start,start,end,start),e=clamp(w.end,s,end,s)
    arr.push({text,start:s,end:Math.max(s+.01,e)})
   }
   if(arr.length)return arr
  }
  const raw=String(title?.text||'').replace(/[\0\r]/g,'').slice(0,320)
  const lines=raw.split('\n'),tokens=[]
  lines.forEach((line,li)=>{
   const parts=line.split(/(\s+)/).filter(Boolean)
   for(const p of parts){
    if(/^\s+$/.test(p)){
     if(tokens.length)tokens[tokens.length-1].trail+=p
    }else tokens.push({text:p,trail:'',newline:false})
   }
   if(li<lines.length-1){
    if(tokens.length)tokens[tokens.length-1].newline=true
    else tokens.push({text:'',trail:'',newline:true})
   }
  })
  if(!tokens.length)return []
  const totalWeight=tokens.reduce((n,tk)=>n+Math.max(1,tk.text.length),0)
  let cur=start
  return tokens.map((tk,i)=>{
   const dur=(end-start)*(Math.max(1,tk.text.length)/totalWeight)
   const s=cur,e=i===tokens.length-1?end:cur+dur
   cur=e
   return {text:tk.text+tk.trail,start:s,end:Math.max(s+.01,e),newline:tk.newline}
  })
 }
 function beatsInRange(beats,start,end){
  const times=Array.isArray(beats?.times)?beats.times:[]
  if(!times.length||end<=start)return []
  const out=[];let last=-1e9
  for(const t of times){
   if(t<start||t>end)continue
   if(t-last<.12)continue
   out.push(t);last=t
   if(out.length>=60)break
  }
  return out
 }
 function timing(title,fx){
  const start=Number(title?.start)||0,end=Math.max(start+.05,Number(title?.end)||start+1),span=end-start
  const inDur=fx.in==='none'?0:fx.in==='typewriter'?Math.min(Math.max(fx.dur.in,.2),span*.85):Math.min(fx.dur.in,span*.5)
  const outDur=fx.out==='none'?0:Math.min(fx.dur.out,span*.5)
  return {start,end,span,inDur,outDur}
 }
 function slideVec(id,dist){
  if(id==='slideUp')return [0,dist]
  if(id==='slideDown')return [0,-dist]
  if(id==='slideLeft')return [dist,0]
  if(id==='slideRight')return [-dist,0]
  return [0,0]
 }
 function lerp(a,b,u){return a+(b-a)*u}
 // Evaluate exact visual state at project time t (seconds).
 // Optional trackPose={x,y,s} supports future title.track integration.
 function sample(title,t,dims={w:1920,h:1080},beats=null,trackPose=null){
  const start=Number(title?.start)||0,end=Number(title?.end)||0
  const w=dims?.w||1920,h=dims?.h||1080
  if(t<start||t>=end)return {visible:false,x:0,y:0,dx:0,dy:0,scaleX:1,scaleY:1,rot:0,alpha:0,blur:0,chars:-1,karaoke:null}
  const fx=clean(title.fx,title)||defaults(title)
  const {span,inDur,outDur}=timing(title,fx)
  const lt=t-start,rem=end-t
  const baseX=(trackPose&&Number.isFinite(trackPose.x)?trackPose.x:clamp(title.x,0,100,50)/100)*w
  const baseY=(trackPose&&Number.isFinite(trackPose.y)?trackPose.y:clamp(title.y,5,95,80)/100)*h
  const trackScale=trackPose&&Number.isFinite(trackPose.s)?clamp(trackPose.s,.2,4,1):1
  const dist=Math.round(Math.min(w,h)*.14)
  let dx=0,dy=0,scaleX=1,scaleY=1,rot=-rotationOf(title),alpha=1,blur=0,chars=-1
  // Enter phase
  if(inDur>0&&lt<inDur){
   const u=clamp(lt/inDur,0,1,0)
   if(fx.in==='fade'){alpha*=u}
   else if(isSlide(fx.in)){
    const [vx,vy]=slideVec(fx.in,dist)
    dx+=vx*(1-u);dy+=vy*(1-u);alpha*=u
   }else if(fx.in==='pop'){
    if(u<.65){const k=u/.65;scaleX=scaleY=lerp(.4,1.14,k);alpha*=k}
    else{const k=(u-.65)/.35;scaleX=scaleY=lerp(1.14,1,k)}
   }else if(fx.in==='zoomIn'){scaleX=scaleY=lerp(.55,1,u);alpha*=u}
   else if(fx.in==='zoomOut'){scaleX=scaleY=lerp(1.55,1,u);alpha*=u}
   else if(fx.in==='blurIn'){blur=lerp(14,0,u);alpha*=u}
   else if(fx.in==='spinIn'){rot+=lerp(-14,0,u);scaleX=scaleY=lerp(.85,1,u);alpha*=u}
   else if(fx.in==='typewriter'){
    const raw=String(title.text||'').replace(/[\0\r]/g,'')
    const totalChars=[...raw].filter(ch=>ch!=='\n').length
    chars=totalChars?Math.min(totalChars,Math.floor(u*totalChars)+1):0
   }
  }
  // Loop phase (between enter and exit)
  if(fx.loop!=='none'&&lt>=inDur&&rem>outDur){
   const loopT=lt-inDur
   if(fx.loop==='wiggle'){
    const half=.4,phase=(loopT%(half*2))/half
    rot+=phase<1?lerp(-3,3,phase):lerp(3,-3,phase-1)
   }else if(fx.loop==='breathe'){
    const half=.8,phase=(loopT%(half*2))/half
    const sc=phase<1?lerp(1,1.07,phase):lerp(1.07,1,phase-1)
    scaleX*=sc;scaleY*=sc
   }else if(isBeatLoop(fx.loop)){
    const bts=beatsInRange(beats,start+inDur,end-outDur)
    for(let i=bts.length-1;i>=0;i--){
     const dt=t-bts[i]
     if(dt<0)continue
     if(fx.loop==='beatBounce'){
      if(dt<.06){const sc=lerp(1,1.18,dt/.06);scaleX*=sc;scaleY*=sc}
      else if(dt<.22){const sc=lerp(1.18,1,(dt-.06)/.16);scaleX*=sc;scaleY*=sc}
     }else if(fx.loop==='beatPop'){
      const dir=i%2?-4:4
      if(dt<.05){const k=dt/.05;const sc=lerp(1,1.25,k);scaleX*=sc;scaleY*=sc;rot+=lerp(0,dir,k)}
      else if(dt<.2){const k=(dt-.05)/.15;const sc=lerp(1.25,1,k);scaleX*=sc;scaleY*=sc;rot+=lerp(dir,0,k)}
     }
     break
    }
   }
  }
  // Exit phase
  if(outDur>0&&rem<outDur){
   const u=clamp(1-rem/outDur,0,1,0)
   if(fx.out==='fade'){alpha*=1-u}
   else if(isSlide(fx.out)){
    const [vx,vy]=slideVec(fx.out,dist)
    dx-=vx*u;dy-=vy*u;alpha*=1-u
   }else if(fx.out==='pop'){
    if(u<.35){const k=u/.35;scaleX*=lerp(1,1.12,k);scaleY*=lerp(1,1.12,k)}
    else{const k=(u-.35)/.65;scaleX*=lerp(1.12,.4,k);scaleY*=lerp(1.12,.4,k);alpha*=1-k}
   }else if(fx.out==='zoomIn'){scaleX*=lerp(1,1.5,u);scaleY*=lerp(1,1.5,u);alpha*=1-u}
   else if(fx.out==='zoomOut'){scaleX*=lerp(1,.5,u);scaleY*=lerp(1,.5,u);alpha*=1-u}
   else if(fx.out==='blurOut'){blur=Math.max(blur,lerp(0,14,u));alpha*=1-u}
   else if(fx.out==='spinOut'){rot+=lerp(0,14,u);scaleX*=lerp(1,.85,u);scaleY*=lerp(1,.85,u);alpha*=1-u}
  }
  scaleX*=trackScale;scaleY*=trackScale
  let karaoke=null
  if(fx.karaoke){
   const ws=words(title)
   karaoke=ws.map(item=>({
    text:item.text,newline:!!item.newline,
    done:t>=item.start,
    active:t>=item.start&&t<item.end,
    progress:item.end>item.start?clamp((t-item.start)/(item.end-item.start),0,1,0):(t>=item.start?1:0)
   }))
  }
  return {
   visible:true,x:baseX,y:baseY,dx,dy,scaleX,scaleY,rot,
   alpha:clamp(alpha,0,1,1),blur:blur*(Math.min(w,h)/1080),chars,karaoke
  }
 }
 function summary(title){
  const parts=[]
  if(active(title)){
   const fx=clean(title.fx,title)
   if(fx.preset){const p=PRESETS.find(x=>x.id===fx.preset);if(p)parts.push(p.name)}
   const inName=IN_FX.find(x=>x[0]===fx.in)?.[1]
   const outName=OUT_FX.find(x=>x[0]===fx.out)?.[1]
   const loopName=LOOP_FX.find(x=>x[0]===fx.loop)?.[1]
   if(fx.in!=='none'&&inName)parts.push('Vào: '+inName)
   if(fx.out!=='none'&&outName)parts.push('Ra: '+outName)
   if(fx.loop!=='none'&&loopName)parts.push(loopName)
   if(fx.karaoke)parts.push('Karaoke')
   if(!parts.length)parts.push(fx.style.font)
  }
  if(hasTrack(title))parts.push('Bám chủ thể')
  if(title?.behind)parts.push('Sau người')
  return parts.join(' · ')
 }
 // Shift or trim a title's timeline range [start,end], keeping words & track points aligned.
 function retimeTitle(orig,mode,deltaSec,totalLen,marks=[],pxPerSec=50,snapOn=true){
  const maxT=Math.max(.15,Number(totalLen)||0)
  const os=clamp(orig.start,0,maxT,0),oe=clamp(orig.end,os+.05,maxT,Math.min(maxT,os+3)),len=Math.max(.12,oe-os)
  const snapDelta=(d,edges)=>{
   if(!snapOn||!Array.isArray(marks)||!marks.length||!(pxPerSec>0))return d
   const limitSec=8/pxPerSec
   let best=d,bestDist=limitSec
   for(const edge of edges){
    const moved=edge+d
    for(const m of marks){
     const dist=Math.abs(moved-m)
     if(dist<bestDist){bestDist=dist;best=m-edge}
    }
   }
   return best
  }
  let ns=os,ne=oe
  if(mode==='start'){
   const d=snapDelta(deltaSec,[os])
   ns=clamp(os+d,0,oe-.12,os)
  }else if(mode==='end'){
   const d=snapDelta(deltaSec,[oe])
   ne=clamp(oe+d,os+.12,maxT,oe)
  }else{
   const d=snapDelta(deltaSec,[os,oe])
   ns=clamp(os+d,0,Math.max(0,maxT-len),os)
   ne=Math.min(maxT,ns+len)
  }
  ns=Math.round(ns*1000)/1000;ne=Math.round(ne*1000)/1000
  const out={start:ns,end:ne}
  const dt=ns-os
  if(Array.isArray(orig.words)&&orig.words.length){
   if(mode==='shift'||!mode){
    out.words=orig.words.map(w=>({...w,start:Math.round((w.start+dt)*1000)/1000,end:Math.round((w.end+dt)*1000)/1000}))
   }else{
    const oSpan=Math.max(.01,oe-os),nSpan=Math.max(.01,ne-ns)
    out.words=orig.words.map(w=>{
     const ws=ns+((w.start-os)/oSpan)*nSpan,we=ns+((w.end-os)/oSpan)*nSpan
     return {...w,start:Math.round(clamp(ws,ns,ne,ns)*1000)/1000,end:Math.round(clamp(we,ws,ne,ne)*1000)/1000}
    })
   }
  }
  if(Array.isArray(orig.track?.points)&&orig.track.points.length&&(mode==='shift'||!mode)){
   out.track={...orig.track,points:orig.track.points.map(pt=>({...pt,t:Math.round((pt.t+dt)*10000)/10000}))}
  }
  return out
 }
 return {FONTS,IN_FX,OUT_FX,LOOP_FX,ALIGNS,PRESETS,defaults,clean,active,rotationOf,hasTrack,needsAss,preset,fontOf,isBeatLoop,isSlide,words,beatsInRange,timing,slideVec,sample,summary,retimeTitle}
})()
if(typeof module!=='undefined')module.exports=TextFX
