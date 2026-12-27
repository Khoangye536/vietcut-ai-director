'use strict'
;(function(root,factory){
 const api=factory()
 if(typeof module==='object'&&module.exports)module.exports=api
 else root.VietCutFX=api
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const clamp=(n,min,max,def=min)=>Number.isFinite(+n)?Math.min(max,Math.max(min,+n)):def
 const dec=n=>+Number(n).toFixed(5)
 const even=n=>Math.max(2,Math.round(n/2)*2)

 const LOOKS=[
  {id:'none',name:'Gốc',light:1,contrast:1,sat:1,temp:0,tint:0},
  {id:'vivid',name:'Rực rỡ',light:1.06,contrast:1.12,sat:1.42,temp:.06,tint:0},
  {id:'cinema',name:'Điện ảnh',light:.94,contrast:1.22,sat:.81,temp:-.08,tint:.04},
  {id:'bw',name:'Đen trắng',light:1,contrast:1.12,sat:0,temp:0,tint:0},
  {id:'dream',name:'Mơ màng',light:1.13,contrast:.86,sat:.87,temp:.12,tint:.08},
  {id:'punch',name:'Tương phản',light:1,contrast:1.32,sat:1.1,temp:0,tint:0},
  {id:'sunset',name:'Hoàng hôn',light:1.04,contrast:1.1,sat:1.24,temp:.36,tint:.06},
  {id:'tealOrange',name:'Xanh cam',light:.98,contrast:1.18,sat:1.18,temp:.18,tint:-.14},
  {id:'vintage',name:'Cổ điển',light:1.03,contrast:.94,sat:.78,temp:.28,tint:.1},
  {id:'cyber',name:'Tím Neon',light:.95,contrast:1.25,sat:1.38,temp:-.28,tint:.34}
 ]

 const EFFECTS=[
  {id:'none',name:'Không có',cat:'basic',capcut:'None',defIntensity:.65,defSpeed:1,hasSpeed:false,badge:''},
  {id:'shake',name:'Rung máy',cat:'trend',capcut:'Camera Shake',defIntensity:.6,defSpeed:1,hasSpeed:true,badge:'Rung'},
  {id:'rgb',name:'Lệch sắc RGB',cat:'trend',capcut:'Chromatic / RGB Split',defIntensity:.6,defSpeed:1,hasSpeed:false,badge:'RGB'},
  {id:'glitch',name:'Nhiễu Glitch',cat:'trend',capcut:'Glitch / TV Distortion',defIntensity:.7,defSpeed:1,hasSpeed:true,badge:'Glitch'},
  {id:'bloom',name:'Hào quang mơ',cat:'light',capcut:'Halo Blur / Dreamy Glow',defIntensity:.65,defSpeed:1,hasSpeed:false,badge:'Bloom'},
  {id:'flash',name:'Chớp sáng',cat:'light',capcut:'White Flash / Strobe',defIntensity:.65,defSpeed:1,hasSpeed:true,badge:'Chớp'},
  {id:'blackflash',name:'Nháy đen',cat:'light',capcut:'Black Flash / Nightclub',defIntensity:.75,defSpeed:1,hasSpeed:true,badge:'Nháy'},
  {id:'vhs',name:'Băng từ VHS',cat:'retro',capcut:'Retro VHS / 90s TV',defIntensity:.7,defSpeed:1,hasSpeed:false,badge:'VHS'},
  {id:'film',name:'Phim 35mm',cat:'retro',capcut:'Old Film / Film Grain',defIntensity:.65,defSpeed:1,hasSpeed:true,badge:'35mm'},
  {id:'neon',name:'Viền Neon',cat:'light',capcut:'Neon / Edge Glow',defIntensity:.75,defSpeed:1,hasSpeed:false,badge:'Neon'},
  {id:'vignette',name:'Viền tối',cat:'retro',capcut:'Vignette',defIntensity:.65,defSpeed:1,hasSpeed:false,badge:'Viền'},
  {id:'mirror',name:'Phản chiếu',cat:'frame',capcut:'Mirror / Symmetry',defIntensity:1,defSpeed:1,hasSpeed:false,badge:'Gương'},
  {id:'split3',name:'Chia 3 khung',cat:'frame',capcut:'3-Screen Split',defIntensity:1,defSpeed:1,hasSpeed:false,badge:'3 Khung'},
  {id:'cinema',name:'Khung 2.35:1',cat:'frame',capcut:'Cinema Scope',defIntensity:.65,defSpeed:1,hasSpeed:false,badge:'2.35:1'},
  {id:'blur',name:'Làm mờ mềm',cat:'light',capcut:'Gaussian Blur',defIntensity:.55,defSpeed:1,hasSpeed:false,badge:'Mờ'}
 ]

 const ANIMATIONS=[
  {id:'none',name:'Không có',capcut:'None',defDur:.7,hasDur:false,badge:''},
  {id:'beatZoom',name:'Đập nhịp Zoom',capcut:'Zoom 1 / Rock',defDur:.55,hasDur:true,badge:'Đập nhịp'},
  {id:'blurIn',name:'Mở đầu lấy nét',capcut:'Halo Blur / Focus Pull',defDur:.85,hasDur:true,badge:'Lấy nét'},
  {id:'zoomIn',name:'Phóng dần vào',capcut:'Zoom In',defDur:1,hasDur:false,badge:'Phóng vào'},
  {id:'zoomOut',name:'Thu dần ra',capcut:'Zoom Out',defDur:1,hasDur:false,badge:'Thu ra'},
  {id:'slideLeft',name:'Trượt từ phải',capcut:'Slide Left',defDur:.55,hasDur:true,badge:'Trượt ←'},
  {id:'slideRight',name:'Trượt từ trái',capcut:'Slide Right',defDur:.55,hasDur:true,badge:'Trượt →'},
  {id:'swing',name:'Lắc nhẹ',capcut:'Pendulum / Swing',defDur:1,hasDur:false,badge:'Lắc'},
  {id:'kenBurns',name:'Lia điện ảnh',capcut:'Ken Burns Pan & Zoom',defDur:1,hasDur:false,badge:'Lia máy'}
 ]

 // Original geometric masks. One grayscale field drives both renderers.
 const MASKS=[{id:'none',name:'Bỏ mặt nạ'},{id:'circle',name:'Hình tròn'},{id:'heart',name:'Trái tim'},{id:'star',name:'Ngôi sao'},{id:'diamond',name:'Kim cương'},{id:'oval',name:'Bầu dục'}]
 function maskAlpha(shape,scale,w,h){
  const a=new Uint8ClampedArray(w*h)
  const size=Math.min(w,h)*clamp(scale,.2,1.6,.94)*.5
  for(let j=0;j<h;j++){
   const y=(j+.5-h/2)/size
   for(let i=0;i<w;i++){
    const x=(i+.5-w/2)/size
    let d
    if(shape==='heart'){
     const u=x*1.18,v=-y*1.15+.1,t=u*u+v*v-1
     d=(t*t*t-u*u*v*v*v)*.42
    }else if(shape==='star'){
     const k=Math.PI/5,theta=Math.atan2(x,-y)
     const off=Math.abs((theta+10*k+k)%(2*k)-k)
     d=Math.hypot(x,y)*(Math.cos(off)+(1/.46-Math.cos(k))/Math.sin(k)*Math.sin(off))-1
    }else if(shape==='diamond')d=Math.abs(x)+Math.abs(y)-1
    else if(shape==='oval')d=Math.sqrt((x*h/Math.max(h,w))**2+(y*w/Math.max(h,w))**2)-1
    else d=Math.sqrt(x*x+y*y)-1
    a[j*w+i]=255*(.5-d*size)
   }
  }
  return a
 }
 const TRANSITIONS=[
  {id:'none',name:'Cắt thẳng',capcut:'None (Cut)',xfade:null,defDur:.5},
  {id:'fade',name:'Hòa tan',capcut:'Mix / Dissolve',xfade:'fade',defDur:.55},
  {id:'fadewhite',name:'Chớp trắng',capcut:'White Flash',xfade:'fadewhite',defDur:.4},
  {id:'fadeblack',name:'Chớp đen',capcut:'Black Fade',xfade:'fadeblack',defDur:.55},
  {id:'zoomin',name:'Phóng gần',capcut:'Pull In / Zoom',xfade:'zoomin',defDur:.45},
  {id:'slideleft',name:'Trượt trái',capcut:'Slide Left',xfade:'slideleft',defDur:.45},
  {id:'slideright',name:'Trượt phải',capcut:'Slide Right',xfade:'slideright',defDur:.45},
  {id:'slideup',name:'Trượt lên',capcut:'Slide Up',xfade:'slideup',defDur:.45},
  {id:'wipeleft',name:'Gạt ngang',capcut:'Wipe Left',xfade:'wipeleft',defDur:.5},
  {id:'wiperight',name:'Gạt sang phải',capcut:'Wipe Right',xfade:'wiperight',defDur:.5},
  {id:'wipeup',name:'Gạt lên',capcut:'Wipe Up',xfade:'wipeup',defDur:.5},
  {id:'wipedown',name:'Gạt xuống',capcut:'Wipe Down',xfade:'wipedown',defDur:.5},
  {id:'slidedown',name:'Trượt xuống',capcut:'Slide Down',xfade:'slidedown',defDur:.45},
  {id:'circleopen',name:'Mở ống kính',capcut:'Iris / Circle Open',xfade:'circleopen',defDur:.55},
  {id:'hblur',name:'Mờ chuyển',capcut:'Motion Blur',xfade:'hblur',defDur:.45},
  {id:'pixelize',name:'Vỡ điểm ảnh',capcut:'Pixelize',xfade:'pixelize',defDur:.5},
  {id:'radial',name:'Quét xoay',capcut:'Clock / Radial',xfade:'radial',defDur:.55}
 ]

 // --- TEXT EFFECTS (CapCut Hoa chữ, Chữ vòng & Hiệu ứng Vào/Ra) ---
 const TEXT_STYLES=[
  {id:'classic',name:'Bóng đổ',capcut:'Clean Shadow',defAccent:'#000000'},
  {id:'box',name:'Nền tối',capcut:'Caption Box',defAccent:'#000000'},
  {id:'stroke',name:'Viền TikTok',capcut:'Bold Outline',defAccent:'#000000'},
  {id:'neon',name:'Phát sáng Neon',capcut:'Neon Glow',defAccent:'#00f5d4'},
  {id:'gold',name:'Ánh kim vàng',capcut:'Metallic Gold',defAccent:'#ff9f1c'},
  {id:'comic',name:'Truyện 3D',capcut:'3D Comic Block',defAccent:'#ff2e63'},
  {id:'highlight',name:'Nhấn màu',capcut:'Sticker Highlight',defAccent:'#5eebc2'},
  {id:'karaoke',name:'Karaoke chạy',capcut:'Karaoke Highlight',defAccent:'#ffe66d'}
 ]

 const TEXT_SHAPES=[
  {id:'flat',name:'Chữ thẳng',capcut:'Straight',hasCurve:false},
  {id:'arcUp',name:'Vòng cung trên',capcut:'Curved Arch Up',hasCurve:true},
  {id:'arcDown',name:'Vòng cung dưới',capcut:'Curved Arch Down',hasCurve:true},
  {id:'circle',name:'Chữ vòng tròn',capcut:'Circle Ring',hasCurve:true},
  {id:'wave',name:'Lượn sóng',capcut:'Wave Text',hasCurve:true}
 ]

 const TEXT_IN=[
  {id:'none',name:'Không có',capcut:'None'},
  {id:'fade',name:'Mờ dần vào',capcut:'Fade In'},
  {id:'pop',name:'Bật nảy Pop',capcut:'Pop Up / Bounce'},
  {id:'slideUp',name:'Trượt lên',capcut:'Slide Up'},
  {id:'slideDown',name:'Trượt xuống',capcut:'Slide Down'},
  {id:'slideLeft',name:'Trượt từ phải',capcut:'Slide Left'},
  {id:'zoomIn',name:'Phóng to vào',capcut:'Zoom In'},
  {id:'typewriter',name:'Gõ máy chữ',capcut:'Typewriter'},
  {id:'spinIn',name:'Xoay vào',capcut:'Spin In'},
  {id:'blurIn',name:'Mờ lấy nét',capcut:'Blur In'}
 ]

 const TEXT_OUT=[
  {id:'none',name:'Không có',capcut:'None'},
  {id:'fade',name:'Mờ dần ra',capcut:'Fade Out'},
  {id:'popOut',name:'Thu bật ra',capcut:'Pop Out'},
  {id:'slideDown',name:'Trượt xuống',capcut:'Slide Down'},
  {id:'slideUp',name:'Trượt lên',capcut:'Slide Up'},
  {id:'slideRight',name:'Trượt sang phải',capcut:'Slide Right'},
  {id:'zoomOut',name:'Thu nhỏ ra',capcut:'Zoom Out'},
  {id:'blurOut',name:'Mờ tan',capcut:'Blur Out'}
 ]

 // --- AUDIO EFFECTS & BUILT-IN CAPCUT SFX ---
 const AUDIO_FX=[
  {id:'none',name:'Âm gốc',capcut:'Original',badge:''},
  {id:'echo',name:'Vang phòng',capcut:'Echo / Reverb',badge:'Vang'},
  {id:'phone',name:'Điện thoại',capcut:'Telephone / Radio',badge:'Phone'},
  {id:'chipmunk',name:'Giọng sóc',capcut:'Chipmunk Pitch',badge:'Sóc'},
  {id:'deep',name:'Giọng trầm',capcut:'Deep / Monster',badge:'Trầm'},
  {id:'robot',name:'Giọng Robot',capcut:'Robot Synth',badge:'Robot'},
  {id:'bass',name:'Tăng Bass',capcut:'Bass Boost',badge:'Bass'},
  {id:'lofi',name:'Lo-Fi cổ điển',capcut:'Warm Lo-Fi',badge:'Lo-Fi'},
  {id:'8d',name:'Âm thanh 8D',capcut:'8D Spatial Pan',badge:'8D'},
  {id:'denoise',name:'Rõ giọng nói',capcut:'Voice Enhance',badge:'Rõ giọng'}
 ]

 const SFX_PRESETS=[
  {id:'sfx:whoosh',name:'Vút chuyển cảnh',capcut:'Whoosh Transition',duration:.45,color:'#38bdf8'},
  {id:'sfx:pop',name:'Bật chữ Pop',capcut:'Text Pop / Bubble',duration:.22,color:'#5eebc2'},
  {id:'sfx:boom',name:'Cú nổ Bass',capcut:'Cinematic Boom',duration:.85,color:'#f43f5e'},
  {id:'sfx:ding',name:'Chuông nhấn',capcut:'Highlight Ding',duration:.75,color:'#fbbf24'},
  {id:'sfx:riser',name:'Tăng cao trào',capcut:'Tension Riser',duration:1.2,color:'#a78bfa'},
  {id:'sfx:zap',name:'Xẹt Glitch',capcut:'Electric Glitch Zap',duration:.35,color:'#22d3ee'}
 ]

 const indexById=list=>Object.assign(Object.create(null),Object.fromEntries(list.map(item=>[item.id,item])))
 // Procedural decorations shared by the player and the ASS export.
 const seasonalFX=[
  ['heartPop','Tim bay','Bear Heart Pop'],['festive','Khung đèn lễ hội','Xmas Frame • Bear Snow Frame'],
  ['postcard','Ảnh lấy liền','Bear Photo Pan'],['flakes','Tuyết rơi','Snowfall']
 ].map(([id,name,capcut])=>({id,name,cat:'season',capcut,defIntensity:.85,defSpeed:1,hasSpeed:id!=='postcard',badge:'Lễ hội'}))
 EFFECTS.push(...seasonalFX)
 const specialTrans=[
  ['stringLights','Đèn lung linh','Tree Lights','fade'],['memory','Ký ức','Past Revisited','fadegrays'],
  ['snowFall','Tuyết bay','Snow Drift','fade'],['blizzard','Bão tuyết','Snow Surge','fadewhite']
 ].map(([id,name,capcut,xfade])=>({id,name,capcut,xfade,defDur:1}))
 TRANSITIONS.push(...specialTrans)
 const special=id=>specialTrans.some(x=>x.id===id)
 function decorations(id,w,h,duration,strength=1,speed=1){
  const list=[],u=Math.min(w,h)
  const add=(x,y,a,b,r,c,shape='dot',s=0,e=duration,alpha=1,sy=r)=>list.push({x,y,a,b,r,c,shape,s,e,alpha:strength*alpha,sy})
  const rand=k=>{const v=Math.sin(k*78.233+2.31)*14358.54;return v-Math.floor(v)}
  if(id==='festive'||id==='stringLights'){
   const n=Math.round(16*w/u)
   const colors=['#ffc05b','#ff566d','#6ce0b3','#fff0c2']
   for(let i=0;i<n;i++){
    const x=w*(i+.5)/n,y=u*(.045+Math.sin(i*.46)*.025)
    for(let j=0;j<(id==='festive'?2:1);j++){
     const v=j?h-y:y,col=colors[(i+j)%4]
     add(x,v,x,v,.041*u,col,'dot',0,duration,.24)
     add(x,v,x,v,.016*u,col)
     add(x,v-.004*u,x,v-.004*u,.007*u,'#fffbee')
    }
   }
  }
  if(id==='postcard'){
   for(const x of [.02,.98])add(w*x,h*.5,w*x,h*.5,w*.02,'#f2aebb','rect',0,duration,1,.5*h)
   for(let i=0;i<28;i++)for(const y of [.023,.977])add(w*(i+.5)/28,y*h,w*(i+.5)/28,y*h,w/55,i%2?'#f0a9b9':'#fff0e8','rect',0,duration,1,.023*h)
   for(const x of [.052,.948])add(w*x,h*.5,w*x,h*.5,w*.015,'#fff6ea','rect',0,duration,1,.458*h)
   for(const y of [.061,.912])add(.5*w,h*y,.5*w,h*y,w*.463,'#fff6ea','rect',0,duration,1,(y<.5?.019:.046)*h)
   add(.5*w,.91*h,.5*w,.91*h,u*.031,'#ec6585','heart')
  }
  if(id==='heartPop'||id==='flakes'||special(id)){
   const heart=id==='heartPop',past=id==='memory',lamp=id==='stringLights',rush=id==='blizzard'
   const n=heart?13:past?25:rush?160:lamp?46:70
   for(let i=0;i<n;i++){
    const a=rand(i*3+1),b=rand(i*3+2),c=rand(i*3+3)
    const life=special(id)?duration:(heart?2.2:3.4)/speed*(1+.6*b)
    const color=heart?['#ff7ca3','#ffe3ec','#ffb5bd'][i%3]:lamp?['#ffdf94','#fff5d8','#ffb793'][i%3]:past?'#ebdbbb':'#ffffff'
    const sz=u*(heart?.016+.024*b:past?.001+.004*b:lamp?.02+.065*b:rush?.008+.035*b:.003+.011*b)
    for(let t=special(id)?0:-a*life;t<duration-.001;t+=life){
     const x=heart?(i%2?.78+.18*c:.04+.18*c):a,y=special(id)?b-.35:heart?1.08:-.08
     const dx=rush?.78:past?.012:lamp?.1:.12*(c-.3),dy=heart?-1.2:rush?.83:lamp?-.24:past?.18:special(id)?.75:1.16
     const s=Math.max(0,t),e=Math.min(duration,t+life),l=(s-t)/life,r=(e-t)/life
     add((x+dx*l-(rush?.36:0))*w,(y+dy*l)*h,(x+dx*r-(rush?.36:0))*w,(y+dy*r)*h,sz,color,heart?'heart':'dot',s,e,lamp?.37:.5+.48*c)
    }
   }
  }
  return list
 }
 const paths={heart:[],dot:[],rect:[[-1,-1],[1,-1],[1,1],[-1,1]]}
 for(let i=0;i<28;i++){
  const t=2*Math.PI*i/28
  paths.heart.push([Math.sin(t)**3,-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/17])
  if(i%2===0)paths.dot.push([Math.cos(t),Math.sin(t)])
 }
 const decorCache=new Map()
 function paintDecor(ctx,id,w,h,dur,time,intensity=1,speed=1){
  const key=[id,w,h,dur,intensity,speed].join(':')
  if(!decorCache.has(key)){
   if(decorCache.size>12)decorCache.clear()
   decorCache.set(key,decorations(id,w,h,Math.min(dur,10),intensity,speed))
  }
  const t=dur>10?time%10:time
  ctx.save()
  for(const m of decorCache.get(key)){
   if(t<m.s||t>=m.e)continue
   const f=(t-m.s)/(m.e-m.s),cx=m.x+(m.a-m.x)*f,cy=m.y+(m.b-m.y)*f
   ctx.globalAlpha=m.alpha;ctx.fillStyle=m.c;ctx.beginPath()
   for(const [x,y] of paths[m.shape])ctx.lineTo(cx+x*m.r,cy+y*m.sy)
   ctx.fill()
  }
  ctx.restore()
 }
 function decorASS(list,w,h){
  const round=Math.round
  const stamp=t=>{const c=round(t*100);return Math.floor(c/360000)+':'+String(Math.floor(c/6000)%60).padStart(2,'0')+':'+String(Math.floor(c/100)%60).padStart(2,'0')+'.'+String(c%100).padStart(2,'0')}
  const head='[Script Info]\nScriptType: v4.00+\nPlayResX: '+w+'\nPlayResY: '+h+'\nScaledBorderAndShadow: yes\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: Default,Arial,20,&H00FFFFFF,&H00FFFFFF,&H0,&H0,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n'
  return head+list.filter(m=>m.e-m.s>.004).map(m=>{
   const color=m.c.slice(5)+m.c.slice(3,5)+m.c.slice(1,3)
   const pts=paths[m.shape].map(([x,y],i)=>(i===0?'m ':i===1?'l ':'')+round((1+x)*m.r)+' '+round((1+y)*m.sy)).join(' ')
   const move=[m.x-m.r,m.y-m.sy,m.a-m.r,m.b-m.sy].map(round).join(',')
   return 'Dialogue: 0,'+stamp(m.s)+','+stamp(m.e)+',Default,,0,0,0,,{\\an7\\bord0\\shad0\\move('+move+')\\1c&H'+color+'&\\alpha&H'+round(255*(1-m.alpha)).toString(16).padStart(2,'0')+'&\\p1}'+pts
  }).join('\n')+'\n'
 }
 const FX_MAP=indexById(EFFECTS)
 const ANIM_MAP=indexById(ANIMATIONS)
 const TRANS_MAP=indexById(TRANSITIONS)
 const TEXT_STYLE_MAP=indexById(TEXT_STYLES)
 const TEXT_SHAPE_MAP=indexById(TEXT_SHAPES)
 const TEXT_IN_MAP=indexById(TEXT_IN)
 const TEXT_OUT_MAP=indexById(TEXT_OUT)
 const AUDIO_FX_MAP=indexById(AUDIO_FX)
 const SFX_MAP=indexById(SFX_PRESETS)

 const validHex=(c,def='#ffffff')=>/^#[a-f0-9]{6}$/i.test(String(c||''))?String(c):def

 function normalizeFxStack(c){
  const out=[],seen=new Set()
  if(Array.isArray(c.fxStack)){
   for(const item of c.fxStack){
    const id=typeof item==='string'?item:item?.id
    if(!id||id==='none'||!FX_MAP[id]||seen.has(id))continue
    seen.add(id)
    out.push({
     id,
     intensity:clamp(item?.intensity,.1,1,FX_MAP[id].defIntensity),
     speed:clamp(item?.speed,.25,2.5,FX_MAP[id].defSpeed)
    })
    if(out.length>=4)break
   }
  }else if(c.fx&&c.fx!=='none'&&FX_MAP[c.fx]){
   out.push({
    id:c.fx,
    intensity:clamp(c.fxIntensity,.1,1,FX_MAP[c.fx].defIntensity),
    speed:clamp(c.fxSpeed,.25,2.5,FX_MAP[c.fx].defSpeed)
   })
  }
  return out
 }

 function normalizeClipFx(c){
  const fxStack=normalizeFxStack(c)
  const primary=fxStack[fxStack.length-1]||null
  const fx=primary?primary.id:'none'
  const anim=ANIM_MAP[c.anim]?c.anim:'none'
  const trans=TRANS_MAP[c.trans]?c.trans:'none'
  const afx=AUDIO_FX_MAP[c.afx]?c.afx:'none'
  return {
   fx,
   fxIntensity:primary?primary.intensity:FX_MAP.none.defIntensity,
   fxSpeed:primary?primary.speed:FX_MAP.none.defSpeed,
   fxStack,
   lutId:typeof c.lutId==='string'?c.lutId:'',
   lutMix:clamp(c.lutMix,0,1,1),
   mask:MASKS.some(m=>m.id===c.mask)?c.mask:'none',
   maskSize:clamp(c.maskSize,.2,1.6,.94),
   anim,
   animDur:clamp(c.animDur,.2,2.5,ANIM_MAP[anim].defDur),
   trans,
   transDur:clamp(c.transDur,.15,1.5,TRANS_MAP[trans].defDur),
   afx,
   temp:clamp(c.temp,-1,1,0),
   tint:clamp(c.tint,-1,1,0)
  }
 }

 function normalizeTitle(t){
  const legacyStyle=t.box?'box':'classic'
  const style=TEXT_STYLE_MAP[t.style]?t.style:legacyStyle
  const shape=TEXT_SHAPE_MAP[t.shape]?t.shape:'flat'
  const inAnim=TEXT_IN_MAP[t.inAnim]?t.inAnim:'none'
  const outAnim=TEXT_OUT_MAP[t.outAnim]?t.outAnim:'none'
  const start=clamp(t.start,0,86400,0)
  const end=Math.max(start+.1,clamp(t.end,0,86400,start+3))
  return {
   text:String(t.text||'').replace(/[\0\r]/g,'').slice(0,320),
   start,end,
   size:clamp(t.size,2,14,6),
   color:validHex(t.color,'#ffffff'),
   accent:validHex(t.accent,TEXT_STYLE_MAP[style].defAccent),
   x:clamp(t.x,0,100,50),
   y:clamp(t.y,5,95,80),
   box:style==='box',
   style,shape,
   curve:clamp(t.curve,15,100,58),
   rot:clamp(t.rot,-45,45,0),
   inAnim,outAnim,
   inDur:clamp(t.inDur,.15,1.5,.45),
   outDur:clamp(t.outDur,.15,1.5,.35),
   lane:Math.max(0,Math.min(5,Math.floor(+t.lane||0)))
  }
 }

 function normalizeAudioItem(a,durMax=3600){
  const sfx=SFX_MAP[a.id]
  const srcDur=sfx?sfx.duration:Math.max(.05,durMax)
  const start=clamp(a.start,0,srcDur-.05,0)
  const end=clamp(a.end,start+.05,srcDur,srcDur)
  const speed=clamp(a.speed,.5,2,1)
  const dur=(end-start)/speed
  return {
   id:String(a.id||''),
   name:a.name||(sfx?sfx.name:'Âm thanh'),
   at:clamp(a.at,0,86400,0),
   start,end,speed,dur,
   volume:clamp(a.volume,0,2,.75),
   fadeIn:clamp(a.fadeIn,0,Math.min(3,dur/2),0),
   fadeOut:clamp(a.fadeOut,0,Math.min(3,dur/2),0),
   afx:AUDIO_FX_MAP[a.afx]?a.afx:'none',
   loop:!!a.loop,
   lane:Math.max(0,Math.min(5,Math.floor(+a.lane||0)))
  }
 }

 // Greedy interval lane packing so overlapping text or audio clips stack cleanly without colliding visually
 function packLanes(items,getStart,getEnd){
  const laneEnds=[],lanes=new Array(items.length).fill(0)
  const order=items.map((it,i)=>({i,s:getStart(it),e:getEnd(it)})).sort((a,b)=>a.s-b.s||a.i-b.i)
  for(const o of order){
   let lane=laneEnds.findIndex(end=>end<=o.s+1e-8)
   if(lane<0){lane=laneEnds.length;laneEnds.push(o.e)}
   else laneEnds[lane]=o.e
   lanes[o.i]=lane
  }
  return {lanes,count:Math.max(1,laneEnds.length)}
 }

 function computeOverlap(durA,durB,trans,transDur,fps=30){
  if(!trans||trans==='none'||!TRANS_MAP[trans]?.xfade)return 0
  const maxAllowed=Math.min(durA,durB)*.42
  if(maxAllowed<2/fps)return 0
  const raw=Math.min(clamp(transDur,.15,1.5,.5),maxAllowed)
  const frames=Math.floor(raw*fps+1e-6)
  return frames>=2?frames/fps:0
 }

 // Timeline row preferences are independent from a clip's visual position.
 function layerRows(items){
  const rows=[],lanes=[]
  const order=items.map((item,i)=>({i,item})).sort((a,b)=>
   Number(b.item.row!=null)-Number(a.item.row!=null)||a.item.at-b.item.at||a.i-b.i)
  for(const {i,item} of order){
   const from=item.at,to=item.loop?Infinity:from+(item.end-item.start)/(item.speed||1)
   let r=Math.floor(clamp(item.row,0,99,0))
   while(rows[r]?.some(t=>from<t.to-1e-6&&to>t.from+1e-6))r++
   ;(rows[r]??=[]).push({i,from,to})
   lanes[i]=r
  }
  return {lanes,rows}
 }
 function layerBox(item,w,h){
  const size=clamp(item.size,.1,1,.34)
  const width=Math.min(w,even(w*size)),height=Math.min(h,even(h*size))
  return {width,height,left:Math.round((w-width)*clamp(item.x,0,1,.94)/2)*2,
   top:Math.round((h-height)*clamp(item.y,0,1,.92)/2)*2,opacity:clamp(item.opacity,0,1,1)}
 }
 function timeScale(len,view,dial){
  const base=Math.max(100,view)/len
  const peak=Math.max(base,Math.min(3600,12000000/len))
  const factor=peak/base
  return {px:base*Math.pow(factor,(clamp(dial,1,101,1)-1)/100),
   seconds:Math.min(1,len),dialFor:px=>factor<=1?1:1+100*clamp(Math.log(px/base)/Math.log(factor),0,1)}
 }

 function computeTimeline(clips,fps=30){
  let cursor=0
  const items=[]
  for(let i=0;i<clips.length;i++){
   const c=clips[i]
   const dur=c.dur!=null?c.dur:(c.end-c.start)/(c.speed||1)
   const next=clips[i+1]
   const nextDur=next?(next.dur!=null?next.dur:(next.end-next.start)/(next.speed||1)):0
   const overlap=next?computeOverlap(dur,nextDur,c.trans,c.transDur,fps):0
   const start=cursor
   const end=start+dur
   items.push({start,end,dur,overlap})
   cursor=end-overlap
  }
  const total=items.length?items[items.length-1].end:0
  return {items,total}
 }

 function evalAnim(anim,animDur,localT,clipDur,w,h){
  const out={scale:1,tx:0,ty:0,rot:0,blurAlpha:0,blurSigma:0}
  if(!anim||anim==='none'||clipDur<=0)return out
  const t=Math.max(0,localT)
  const ad=Math.max(.1,Math.min(animDur||.7,clipDur*.9))
  const u=Math.min(1,t/ad)
  const full=Math.min(1,t/Math.max(.001,clipDur))
  const easeOut3=Math.pow(1-u,3)
  if(anim==='beatZoom')out.scale=1+.28*easeOut3
  else if(anim==='zoomIn')out.scale=1+.18*full
  else if(anim==='zoomOut')out.scale=1.18-.18*full
  else if(anim==='slideLeft')out.tx=w*easeOut3
  else if(anim==='slideRight')out.tx=-w*easeOut3
  else if(anim==='kenBurns'){out.scale=1.12+.08*full;out.tx=(-.035+.07*full)*w}
  else if(anim==='swing'){out.scale=1.16;out.rot=.075*Math.sin(t*3)}
  else if(anim==='blurIn'){out.blurAlpha=Math.max(0,1-u);out.blurSigma=Math.max(4,Math.round(h*.025))}
  return out
 }

 function evalShake(intensity,speed,localT,w,h){
  const ax=Math.max(2,Math.round(w*.028*intensity))
  const ay=Math.max(2,Math.round(h*.028*intensity))
  const f1=18*speed,f2=41*speed,f3=15*speed,f4=37*speed
  const dx=.7*ax*Math.sin(localT*f1)+.3*ax*Math.sin(localT*f2)
  const dy=.7*ay*Math.cos(localT*f3)+.3*ay*Math.cos(localT*f4)
  return {ax,ay,ow:even(w+ax*2+8),oh:even(h+ay*2+8),dx,dy}
 }

 function evalPulse(speed,localT,baseFreq){
  const freq=baseFreq*speed
  const phase=(localT*freq)%1
  return Math.pow(1-(phase<0?phase+1:phase),3)
 }

 // --- SHARED TEXT GRAPHEME, CURVE & IN/OUT ANIMATION MATH ---
 const seg=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter('vi',{granularity:'grapheme'}):null
 function splitGraphemes(str){
  if(!str)return []
  if(seg)return [...seg.segment(str)].map(s=>s.segment)
  return [...str]
 }

 // Approximate grapheme width for Node ASS layout (when Canvas measureText isn't available)
 function approxCharWidth(ch,fontSize){
  if(ch===' ')return fontSize*.32
  if(/[iIl1!|.,;:'`íìỉĩị]/.test(ch))return fontSize*.32
  if(/[fjtfr()\[\]]/.test(ch))return fontSize*.38
  if(/[mwMWĐÔƠƯÂĂÊ]/.test(ch))return fontSize*.76
  if(/[A-ZÀÁẢÃẠÈÉẺẼẸÒÓỎÕỌÙÚỦŨỤỲÝỶỸỴ]/.test(ch))return fontSize*.66
  return fontSize*.56
 }

 function layoutCurvedChars(chars,fontSize,shape,curve,cx,cy,localT,measureFn){
  const widths=chars.map(ch=>measureFn?measureFn(ch):approxCharWidth(ch,fontSize))
  const totalW=widths.reduce((a,b)=>a+b,0)||1
  const out=[]
  if(shape==='wave'){
   let pen=cx-totalW/2
   const amp=fontSize*(.28*(curve/100))
   const phase=localT*5.5
   for(let i=0;i<chars.length;i++){
    const cw=widths[i],mx=pen+cw/2
    const dy=Math.sin(i*.65-phase)*amp
    const ang=Math.cos(i*.65-phase)*.16*(curve/100)
    out.push({ch:chars[i],x:mx,y:cy+dy,angle:ang})
    pen+=cw
   }
   return out
  }
  if(shape==='circle'){
   const factor=Math.max(.35,curve/100)
   const span=Math.min(Math.PI*1.92,Math.PI*1.15+.8*Math.PI*factor)
   const R=Math.max(fontSize*1.35,(totalW*1.08)/Math.max(.4,span))
   const startAng=-Math.PI/2-span/2
   let pen=0
   for(let i=0;i<chars.length;i++){
    const cw=widths[i],u=(pen+cw/2)/totalW
    const a=startAng+u*span
    out.push({ch:chars[i],x:cx+R*Math.cos(a),y:cy+R*Math.sin(a),angle:a+Math.PI/2})
    pen+=cw
   }
   return out
  }
  // arcUp / arcDown
  const span=Math.max(.18,(curve/100)*Math.PI*1.05)
  const R=Math.max(fontSize*1.15,totalW/span)
  const sagitta=R*(1-Math.cos(span/2))
  let pen=0
  if(shape==='arcUp'){
   const arcCy=cy+R-sagitta*.5
   const startAng=-Math.PI/2-span/2
   for(let i=0;i<chars.length;i++){
    const cw=widths[i],u=(pen+cw/2)/totalW
    const a=startAng+u*span
    out.push({ch:chars[i],x:cx+R*Math.cos(a),y:arcCy+R*Math.sin(a),angle:a+Math.PI/2})
    pen+=cw
   }
  }else{
   const arcCy=cy-R+sagitta*.5
   const startAng=Math.PI/2+span/2
   for(let i=0;i<chars.length;i++){
    const cw=widths[i],u=(pen+cw/2)/totalW
    const a=startAng-u*span
    out.push({ch:chars[i],x:cx+R*Math.cos(a),y:arcCy+R*Math.sin(a),angle:a-Math.PI/2})
    pen+=cw
   }
  }
  return out
 }

 function evalTextAnim(t,localT,w,h){
  const dur=Math.max(.05,t.end-t.start)
  const inD=Math.min(t.inDur||.45,dur*.5)
  const outD=Math.min(t.outDur||.35,dur*.5)
  const outStart=Math.max(0,dur-outD)
  const state={alpha:1,scaleX:1,scaleY:1,dx:0,dy:0,rotDeg:t.rot||0,blurPx:0,revealRatio:1,karaoke:clamp(localT/dur,0,1)}

  // Entrance
  if(t.inAnim&&t.inAnim!=='none'&&localT<inD){
   const u=clamp(localT/inD,0,1),e3=1-Math.pow(1-u,3)
   if(t.inAnim==='fade'){state.alpha*=u}
   else if(t.inAnim==='pop'){
    const s=u<.65?(.2+.95*(u/.65)):(1.15-.15*((u-.65)/.35))
    state.scaleX*=s;state.scaleY*=s;state.alpha*=Math.min(1,u*3)
   }else if(t.inAnim==='slideUp'){state.dy+=h*.08*(1-e3);state.alpha*=Math.min(1,u*2.2)}
   else if(t.inAnim==='slideDown'){state.dy-=h*.08*(1-e3);state.alpha*=Math.min(1,u*2.2)}
   else if(t.inAnim==='slideLeft'){state.dx+=w*.12*(1-e3);state.alpha*=Math.min(1,u*2.2)}
   else if(t.inAnim==='zoomIn'){const s=.4+.6*e3;state.scaleX*=s;state.scaleY*=s;state.alpha*=u}
   else if(t.inAnim==='spinIn'){const s=.35+.65*e3;state.scaleX*=s;state.scaleY*=s;state.rotDeg+=-75*(1-e3);state.alpha*=Math.min(1,u*2.5)}
   else if(t.inAnim==='blurIn'){state.blurPx+=14*(1-u);state.alpha*=u}
   else if(t.inAnim==='typewriter'){state.revealRatio=u}
  }
  // Exit
  if(t.outAnim&&t.outAnim!=='none'&&localT>outStart){
   const u=clamp((localT-outStart)/outD,0,1),e2=u*u
   if(t.outAnim==='fade'){state.alpha*=(1-u)}
   else if(t.outAnim==='popOut'){
    const s=u<.35?(1+.14*(u/.35)):(1.14*(1-(u-.35)/.65))
    state.scaleX*=Math.max(.05,s);state.scaleY*=Math.max(.05,s);state.alpha*=(1-u*.95)
   }else if(t.outAnim==='slideDown'){state.dy+=h*.08*e2;state.alpha*=(1-u)}
   else if(t.outAnim==='slideUp'){state.dy-=h*.08*e2;state.alpha*=(1-u)}
   else if(t.outAnim==='slideRight'){state.dx+=w*.12*e2;state.alpha*=(1-u)}
   else if(t.outAnim==='zoomOut'){const s=1-.55*e2;state.scaleX*=s;state.scaleY*=s;state.alpha*=(1-u)}
   else if(t.outAnim==='blurOut'){state.blurPx+=14*u;state.alpha*=(1-u)}
  }
  return state
 }

 // --- ASS SUBTITLE GENERATOR (1:1 FFmpeg export for curved/styled/animated Vietnamese text) ---
 const hexToAssBGR=hex=>{
  const h=validHex(hex,'#ffffff').slice(1)
  return '&H'+h.slice(4,6).toUpperCase()+h.slice(2,4).toUpperCase()+h.slice(0,2).toUpperCase()+'&'
 }
 const assTime=sec=>{
  const s=Math.max(0,sec)
  const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),ss=Math.floor(s%60),cs=Math.floor((s*100)%100)
  return h+':'+String(m).padStart(2,'0')+':'+String(ss).padStart(2,'0')+'.'+String(cs).padStart(2,'0')
 }
 const assEsc=s=>String(s||'').replace(/\\/g,'\\\\').replace(/\{/g,'\\{').replace(/\}/g,'\\}')

 function buildASS(titles,w,h){
  if(!Array.isArray(titles)||!titles.length)return ''
  const header=[
   '[Script Info]',
   'ScriptType: v4.00+',
   'PlayResX: '+w,
   'PlayResY: '+h,
   'ScaledBorderAndShadow: yes',
   '',
   '[V4+ Styles]',
   'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
   'Style: Base,Arial,48,&H00FFFFFF,&H006DE6FF,&H00000000,&H90000000,-1,0,0,0,100,100,0,0,1,2,2,5,10,10,10,1',
   'Style: Box,Arial,48,&H00FFFFFF,&H006DE6FF,&H99000000,&H99000000,-1,0,0,0,100,100,0,0,3,10,0,5,10,10,10,1',
   '',
   '[Events]',
   'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ]
  const events=[]
  const baseUnit=Math.min(w,h)

  for(let idx=0;idx<titles.length;idx++){
   const t=normalizeTitle(titles[idx])
   if(!t.text.trim())continue
   const dur=Math.max(.1,t.end-t.start)
   const durMs=Math.round(dur*1000)
   const inMs=Math.round(Math.min(t.inDur,dur*.5)*1000)
   const outMs=Math.round(Math.min(t.outDur,dur*.5)*1000)
   const outStartMs=Math.max(0,durMs-outMs)
   const fs=Math.round(baseUnit*t.size/100)
   const cx=Math.round(w*t.x/100),cy=Math.round(h*t.y/100)
   const startStr=assTime(t.start),endStr=assTime(t.end)
   const layerBase=2*(t.lane*titles.length+idx)

   const primCol=t.style==='gold'?'&H004FD8FF&':t.style==='highlight'?'&H00121418&':hexToAssBGR(t.color)
   const accCol=hexToAssBGR(t.accent)
   const useBox=t.style==='box'||t.style==='highlight'
   const styleName=useBox?'Box':'Base'

   const buildAnimTags=(px,py,baseAngleDeg)=>{
    let tags='\\an5\\fs'+fs
    // Position / Slide movement
    let sx=px,sy=py,ex=px,ey=py,hasMove=false
    if(t.inAnim==='slideUp'){sy=Math.round(py+h*.08);hasMove=true}
    else if(t.inAnim==='slideDown'){sy=Math.round(py-h*.08);hasMove=true}
    else if(t.inAnim==='slideLeft'){sx=Math.round(px+w*.12);hasMove=true}
    if(hasMove){
     tags+='\\move('+sx+','+sy+','+px+','+py+',0,'+inMs+')'
    }else if(t.outAnim==='slideDown'||t.outAnim==='slideUp'||t.outAnim==='slideRight'){
     if(t.outAnim==='slideDown')ey=Math.round(py+h*.08)
     else if(t.outAnim==='slideUp')ey=Math.round(py-h*.08)
     else if(t.outAnim==='slideRight')ex=Math.round(px+w*.12)
     tags+='\\move('+px+','+py+','+ex+','+ey+','+outStartMs+','+durMs+')'
    }else{
     tags+='\\pos('+px+','+py+')'
    }

    // Fade in / out
    const fadIn=['fade','slideUp','slideDown','slideLeft','zoomIn','blurIn','spinIn'].includes(t.inAnim)?Math.round(inMs*.7):t.inAnim==='pop'?Math.round(inMs*.25):0
    const fadOut=['fade','slideDown','slideUp','slideRight','zoomOut','blurOut','popOut'].includes(t.outAnim)?outMs:0
    if(fadIn||fadOut)tags+='\\fad('+fadIn+','+fadOut+')'

    // Base rotation (ASS frz is CCW)
    const frz=dec(-baseAngleDeg)
    if(t.inAnim==='spinIn'){
     tags+='\\frz'+dec(-baseAngleDeg+75)+'\\fscx35\\fscy35\\t(0,'+inMs+',\\frz'+frz+'\\fscx100\\fscy100)'
    }else{
     if(Math.abs(frz)>.01)tags+='\\frz'+frz
     if(t.inAnim==='pop'){
      const mid=Math.round(inMs*.65)
      tags+='\\fscx20\\fscy20\\t(0,'+mid+',\\fscx115\\fscy115)\\t('+mid+','+inMs+',\\fscx100\\fscy100)'
     }else if(t.inAnim==='zoomIn'){
      tags+='\\fscx40\\fscy40\\t(0,'+inMs+',\\fscx100\\fscy100)'
     }
    }
    if(t.inAnim==='blurIn')tags+='\\blur14\\t(0,'+inMs+',\\blur0)'
    if(t.outAnim==='popOut'){
     const mid=outStartMs+Math.round(outMs*.35)
     tags+='\\t('+outStartMs+','+mid+',\\fscx114\\fscy114)\\t('+mid+','+durMs+',\\fscx10\\fscy10)'
    }else if(t.outAnim==='zoomOut'){
     tags+='\\t('+outStartMs+','+durMs+',\\fscx45\\fscy45)'
    }else if(t.outAnim==='blurOut'){
     tags+='\\t('+outStartMs+','+durMs+',\\blur14)'
    }
    return tags
   }

   const styleTagsForPass=(pass)=>{
    if(t.style==='neon'){
     if(pass==='glow')return '\\1c'+accCol+'\\3c'+accCol+'\\bord'+Math.max(4,Math.round(fs*.14))+'\\blur10\\shad0\\alpha&H55&'
     return '\\1c'+primCol+'\\3c'+accCol+'\\bord'+Math.max(1,Math.round(fs*.035))+'\\shad0'
    }
    if(t.style==='stroke')return '\\1c'+primCol+'\\3c'+accCol+'\\bord'+Math.max(3,Math.round(fs*.11))+'\\shad0'
    if(t.style==='gold')return '\\1c&H0038D4FF&\\3c&H00123A6B&\\bord'+Math.max(2,Math.round(fs*.07))+'\\shad'+Math.max(2,Math.round(fs*.06))+'\\4c&H60000000&'
    if(t.style==='comic')return '\\1c'+primCol+'\\3c&H000000&\\bord'+Math.max(3,Math.round(fs*.08))+'\\xshad'+Math.max(3,Math.round(fs*.09))+'\\yshad'+Math.max(3,Math.round(fs*.09))+'\\4c'+accCol
    if(t.style==='box')return '\\1c'+primCol+'\\3c&H99000000&\\4c&H99000000&\\bord'+Math.max(6,Math.round(fs*.22))+'\\shad0'
    if(t.style==='highlight')return '\\1c&H00121418&\\3c'+accCol+'\\4c'+accCol+'\\bord'+Math.max(6,Math.round(fs*.22))+'\\shad0'
    if(t.style==='karaoke')return '\\1c'+accCol+'\\2c'+primCol+'\\3c&H000000&\\bord'+Math.max(2,Math.round(fs*.08))+'\\shad2'
    return '\\1c'+primCol+'\\3c&H000000&\\bord0\\xshad2\\yshad2\\4c&H50000000&'
   }

   const emitDialogue=(layer,st,en,stName,tags,body)=>{
    events.push('Dialogue: '+layer+','+st+','+en+','+stName+',,0,0,0,,{'+tags+'}'+body)
   }

   const lines=t.text.split('\n')
   if(t.shape==='flat'){
    const animTags=buildAnimTags(cx,cy,t.rot)
    let body=''
    if(t.inAnim==='typewriter'){
     const chars=splitGraphemes(t.text)
     const stepMs=inMs/Math.max(1,chars.length)
     body=chars.map((ch,k)=>ch==='\n'?'\\N':'{\\alpha&HFF&\\t('+Math.floor(k*stepMs)+','+(Math.floor(k*stepMs)+1)+',\\alpha&H00&)}'+assEsc(ch)).join('')
    }else if(t.style==='karaoke'){
     const cs=Math.max(1,Math.round(dur*100))
     body='{\\kf'+cs+'}'+lines.map(assEsc).join('\\N')
    }else{
     body=lines.map(assEsc).join('\\N')
    }
    if(t.style==='neon')emitDialogue(layerBase,startStr,endStr,'Base',animTags+styleTagsForPass('glow'),body)
    emitDialogue(layerBase+1,startStr,endStr,styleName,animTags+styleTagsForPass('main'),body)
   }else{
    // Curved / Arc / Circle / Wave — place each grapheme precisely along the mathematical curve
    const lineH=fs*1.2
    const startY=cy-((lines.length-1)*lineH)/2
    let globalChar=0
    const allCount=Math.max(1,splitGraphemes(t.text.replace(/\n/g,'')).length)
    const stepMs=inMs/allCount
    for(let li=0;li<lines.length;li++){
     const chars=splitGraphemes(lines[li])
     const placed=layoutCurvedChars(chars,fs,t.shape,t.curve,cx,startY+li*lineH,0,null)
     for(let ci=0;ci<placed.length;ci++){
      const p=placed[ci],ch=p.ch
      if(ch===' '){globalChar++;continue}
      const deg=(p.angle*180/Math.PI)+(t.rot||0)
      let tags=buildAnimTags(Math.round(p.x),Math.round(p.y),deg)
      if(t.inAnim==='typewriter'){
       const revealAt=Math.floor(globalChar*stepMs)
       tags+='\\alpha&HFF&\\t('+revealAt+','+(revealAt+1)+',\\alpha&H00&)'
      }
      if(t.style==='karaoke'){
       const kAt=Math.round((globalChar/allCount)*durMs)
       tags+='\\1c'+hexToAssBGR(t.color)+'\\t('+kAt+','+(kAt+80)+',\\1c'+accCol+')'
      }
      const escCh=assEsc(ch)
      if(t.style==='neon')emitDialogue(layerBase,startStr,endStr,'Base',tags+styleTagsForPass('glow'),escCh)
      emitDialogue(layerBase+1,startStr,endStr,useBox?'Box':'Base',tags+styleTagsForPass('main'),escCh)
      globalChar++
     }
    }
   }
  }
  return header.concat(events).join('\n')
 }

 // --- AUDIO FX & SFX FFMPEG GRAPH BUILDERS ---
 function buildFFmpegAudioFx(afxId){
  switch(afxId){
   case 'echo':return 'aecho=0.8:0.88:60|120:0.42|0.28'
   case 'phone':return 'highpass=f=350,lowpass=f=3200,acompressor=threshold=-18dB:ratio=4,acrusher=bits=8:mix=0.25'
   case 'chipmunk':return 'asetrate=48000*1.32,aresample=48000,atempo=0.75758'
   case 'deep':return 'asetrate=48000*0.76,aresample=48000,atempo=1.31579'
   case 'robot':return 'flanger=delay=4:depth=3:regen=45:speed=1.8,tremolo=f=32:d=0.65'
   case 'bass':return 'bass=g=9:f=110:w=0.6,alimiter=limit=0.95'
   case 'lofi':return 'lowpass=f=2400,highpass=f=140,vibrato=f=1.6:d=0.12,aecho=0.8:0.7:45:0.25'
   case '8d':return 'apulsator=mode=sine:hz=0.45:amount=0.85,aecho=0.8:0.8:35:0.2'
   case 'denoise':return 'highpass=f=85,equalizer=f=3000:width_type=o:w=1.5:g=4,acompressor=threshold=-20dB:ratio=3,dynaudnorm=f=150'
   default:return ''
  }
 }

 function buildFFmpegSfxSource(sfxId){
  switch(sfxId){
   case 'sfx:whoosh':return "aevalsrc=exprs='(random(0)*2-1)*sin(PI*t/0.45)*exp(-2*abs(t-0.22))':s=48000:d=0.45:c=stereo,bandpass=f=900:width_type=h:w=700"
   case 'sfx:pop':return "aevalsrc=exprs='sin(2*PI*(180+380*exp(-t*28))*t)*exp(-t*22)':s=48000:d=0.22:c=stereo"
   case 'sfx:boom':return "aevalsrc=exprs='sin(2*PI*(95*exp(-t*4.5)+36)*t)*exp(-t*3.8)':s=48000:d=0.85:c=stereo"
   case 'sfx:ding':return "aevalsrc=exprs='(sin(2*PI*1046.5*t)+0.4*sin(2*PI*2093*t))*exp(-t*5.5)':s=48000:d=0.75:c=stereo"
   case 'sfx:riser':return "aevalsrc=exprs='sin(2*PI*(140+600*t*t)*t)*(t/1.2)*exp(-max(0,t-1.05)*18)':s=48000:d=1.2:c=stereo"
   case 'sfx:zap':return "aevalsrc=exprs='sin(2*PI*(420+260*sin(2*PI*38*t))*t)*exp(-t*10)':s=48000:d=0.35:c=stereo"
   default:return ''
  }
 }

 // --- VIDEO FFMPEG GRAPH BUILDER (supports stacked Video FX `fxStack`!) ---
 function buildFFmpegClipGraph(inLabel,outLabel,c,w,h,fps,i){
  const segments=[]
  let cur=inLabel,step=0
  const nextPad=()=>'[c'+i+'_'+(++step)+']'
  const pushLinear=filters=>{
   const list=filters.filter(Boolean)
   if(!list.length)return
   const dst=nextPad()
   segments.push(cur+list.join(',')+dst)
   cur=dst
  }

  // 1. Color Look + Temperature / Tint
  const colorChain=[]
  if(c.light!==1||c.contrast!==1||c.sat!==1){
   colorChain.push('eq=brightness='+dec((c.light-1)*.52)+':contrast='+dec(c.contrast)+':saturation='+dec(c.sat))
  }
  const temp=clamp(c.temp,-1,1,0),tint=clamp(c.tint,-1,1,0)
  if(Math.abs(temp)>.005||Math.abs(tint)>.005){
   const rs=dec(clamp(temp*.2,-.5,.5)),bs=dec(clamp(-temp*.2,-.5,.5))
   const rm=dec(clamp(temp*.18,-.5,.5)),bm=dec(clamp(-temp*.18,-.5,.5))
   const rh=dec(clamp(temp*.12,-.5,.5)),bh=dec(clamp(-temp*.12,-.5,.5))
   const gs=dec(clamp(-tint*.14,-.5,.5)),gm=dec(clamp(-tint*.16,-.5,.5)),gh=dec(clamp(-tint*.1,-.5,.5))
   colorChain.push('colorbalance=rs='+rs+':gs='+gs+':bs='+bs+':rm='+rm+':gm='+gm+':bm='+bm+':rh='+rh+':gh='+gh+':bh='+bh)
  }
  pushLinear(colorChain)
  if(c.lutFile)pushLinear(['format=gbrp','lut3d=file='+c.lutFile+':interp=trilinear','format=yuv420p'])

  // 2. Clip Animation
  const anim=ANIM_MAP[c.anim]?c.anim:'none'
  const dur=Math.max(.04,c.dur)
  const ad=Math.max(.1,Math.min(clamp(c.animDur,.2,2.5,.7),dur*.9))
  if(anim==='blurIn'){
   const sig=Math.max(4,Math.round(h*.025))
   const pA=nextPad(),pB=nextPad(),pO=nextPad(),dst=nextPad()
   segments.push(cur+'split'+pA+pB)
   segments.push(pB+'gblur=sigma='+sig+',format=yuva420p,fade=t=out:st=0:d='+dec(ad)+':alpha=1'+pO)
   segments.push(pA+pO+'overlay=shortest=1:format=auto,format=yuv420p'+dst)
   cur=dst
  }else if(anim==='swing'){
   const ow=even(w*1.16),oh=even(h*1.16)
   pushLinear(['scale='+ow+':'+oh+':flags=bilinear',"rotate='0.075*sin(t*3)':ow="+ow+':oh='+oh+':c=black','crop='+w+':'+h])
  }else if(['beatZoom','zoomIn','zoomOut','slideLeft','slideRight','kenBurns'].includes(anim)){
   const W=w+8,H=h+8,cx=dec(W/2),cy=dec(H/2)
   const fAd=dec(Math.max(1,fps*ad)),fDur=dec(Math.max(1,fps*dur))
   let S='1',tx='0'
   if(anim==='beatZoom')S='(1+0.28*pow(1-min(1,in/'+fAd+'),3))'
   else if(anim==='zoomIn')S='(1+0.18*min(1,in/'+fDur+'))'
   else if(anim==='zoomOut')S='(1.18-0.18*min(1,in/'+fDur+'))'
   else if(anim==='slideLeft')tx='('+w+'*pow(1-min(1,in/'+fAd+'),3))'
   else if(anim==='slideRight')tx='(-'+w+'*pow(1-min(1,in/'+fAd+'),3))'
   else if(anim==='kenBurns'){S='(1.12+0.08*min(1,in/'+fDur+'))';tx='((-0.035+0.07*min(1,in/'+fDur+'))*'+w+')'}
   const x0=cx+'-'+cx+'/'+S+'-'+tx+'/'+S
   const x1=cx+'+'+cx+'/'+S+'-'+tx+'/'+S
   const y0=cy+'-'+cy+'/'+S
   const y2=cy+'+'+cy+'/'+S
   pushLinear([
    'pad='+W+':'+H+':4:4:black',
    "perspective=x0='"+x0+"':y0='"+y0+"':x1='"+x1+"':y1='"+y0+"':x2='"+x0+"':y2='"+y2+"':x3='"+x1+"':y3='"+y2+"':interpolation=linear:eval=frame",
    'crop='+w+':'+h+':4:4'
   ])
  }

  // 3. Video Effects Stack (supports stacking up to 4 effects in order!)
  const fxStack=normalizeFxStack(c)
  for(const fxItem of fxStack){
   const fx=fxItem.id,inten=fxItem.intensity,spd=fxItem.speed
   if(c.decorFiles?.[fx]){
    if(fx==='postcard'){
     const width=even(w*(1+.18*inten)),height=even(h*(1+.18*inten))
     pushLinear(['scale='+width+':'+height+":flags=bilinear","crop="+w+":"+h+":x='(iw-ow)*(.5-.5*cos(PI*t/"+dec(dur)+"))':y='(ih-oh)/2':exact=1"])
    }
    if(c.dur>10)pushLinear(["setpts='mod(PTS*TB,10)/TB'",'ass='+c.decorFiles[fx],'setpts=N/('+fps+'*TB)'])
    else pushLinear(['ass='+c.decorFiles[fx]])
   }else if(fx==='shake'){
    const ax=Math.max(2,Math.round(w*.028*inten)),ay=Math.max(2,Math.round(h*.028*inten))
    const ow=even(w+ax*2+8),oh=even(h+ay*2+8)
    const f1=dec(18*spd),f2=dec(41*spd),f3=dec(15*spd),f4=dec(37*spd)
    pushLinear([
     'scale='+ow+':'+oh+':flags=bilinear',
     "crop="+w+':'+h+":x='(iw-ow)/2+"+dec(.7*ax)+'*sin(t*'+f1+')+'+dec(.3*ax)+'*sin(t*'+f2+")':y='(ih-oh)/2+"+dec(.7*ay)+'*cos(t*'+f3+')+'+dec(.3*ay)+'*cos(t*'+f4+")':exact=1"
    ])
   }else if(fx==='rgb'){
    const px=Math.max(2,Math.round(w*.012*inten)),py=Math.max(0,Math.round(h*.0025*inten))
    pushLinear(['format=gbrap','rgbashift=rh=-'+px+':bh='+px+':rv=-'+py+':bv='+py+':edge=smear','format=yuv420p'])
   }else if(fx==='glitch'){
    const px=Math.max(4,Math.round(w*.018*inten)),py=Math.max(1,Math.round(h*.004*inten))
    const freq=dec(3.5*spd),sh=Math.max(3,Math.round(h/180)),sa=dec(.24*inten),ns=Math.max(4,Math.round(18*inten))
    pushLinear([
     'format=gbrap',
     "rgbashift=rh=-"+px+':bh='+px+':rv='+py+':bv=-'+py+":edge=smear:enable='lt(mod(t*"+freq+",1),0.36)'",
     'drawgrid=w=iw*2:h='+sh+':x=iw:t=1:c=black@'+sa,
     'format=yuv420p',
     'noise=c0s='+ns+':c0f=t+u'
    ])
   }else if(fx==='vhs'){
    const px=Math.max(2,Math.round(w*.005*inten)),sh=Math.max(3,Math.round(h/180)),sa=dec(.22*inten)
    const ns=Math.max(4,Math.round(16*inten)),va=dec(.35+.45*inten)
    pushLinear([
     'eq=saturation='+dec(1-.25*inten)+':contrast='+dec(1+.08*inten)+':brightness='+dec(.03*inten),
     'colorbalance=rs='+dec(.08*inten)+':bs='+dec(.06*inten)+':gm='+dec(-.04*inten),
     'format=gbrap',
     'rgbashift=rh=-'+px+':bh='+px+':edge=smear',
     'drawgrid=w=iw*2:h='+sh+':x=iw:t=1:c=black@'+sa,
     'format=yuv420p',
     'noise=c0s='+ns+':c0f=t+u',
     'vignette=angle='+va
    ])
   }else if(fx==='bloom'){
    const sig=Math.max(4,Math.round(h*.022*(.4+.6*inten))),op=dec(.18+.52*inten)
    const pA=nextPad(),pB=nextPad(),pG=nextPad(),dst=nextPad()
    segments.push(cur+'split'+pA+pB)
    segments.push(pB+'gblur=sigma='+sig+pG)
    segments.push(pA+pG+'blend=all_mode=screen:all_opacity='+op+dst)
    cur=dst
   }else if(fx==='film'){
    const ns=Math.max(4,Math.round(22*inten)),fl=dec(.055*inten),ffreq=dec(11*spd),va=dec(.3+.45*inten)
    pushLinear([
     'colorbalance=rs='+dec(.09*inten)+':gs='+dec(.03*inten)+':bs='+dec(-.09*inten)+':rh='+dec(.05*inten)+':bh='+dec(-.06*inten),
     "eq=brightness='"+fl+'*sin(t*'+ffreq+')*cos(t*'+dec(ffreq*.37)+")':contrast="+dec(1+.1*inten)+':saturation='+dec(1-.18*inten)+':eval=frame',
     'noise=c0s='+ns+':c0f=t+u',
     'vignette=angle='+va
    ])
   }else if(fx==='flash'){
    const freq=dec(2*spd),amp=dec(.68*inten)
    pushLinear(["eq=brightness='"+amp+'*pow(1-(t*'+freq+'-floor(t*'+freq+")),3)':eval=frame"])
   }else if(fx==='blackflash'){
    const freq=dec(2.5*spd),amp=dec(.88*inten)
    pushLinear(["eq=brightness='-"+amp+'*pow(1-(t*'+freq+'-floor(t*'+freq+")),3)':eval=frame"])
   }else if(fx==='neon'){
    const op=dec(.35+.6*inten),sig=Math.max(1,Math.round(h*.0025))
    const pA=nextPad(),pB=nextPad(),pD=nextPad(),pE=nextPad(),dst=nextPad()
    segments.push(cur+'split'+pA+pB)
    segments.push(pA+'eq=brightness='+dec(-.14*inten)+':contrast='+dec(1+.15*inten)+pD)
    segments.push(pB+'edgedetect=low=0.07:high=0.22:mode=colormix,gblur=sigma='+sig+pE)
    segments.push(pD+pE+'blend=all_mode=screen:all_opacity='+op+dst)
    cur=dst
   }else if(fx==='vignette'){
    pushLinear(['vignette=angle='+dec(.35+.85*inten)])
   }else if(fx==='mirror'){
    const half=even(w/2)
    const pL=nextPad(),pR=nextPad(),pF=nextPad(),dst=nextPad()
    segments.push(cur+'crop='+half+':'+h+':0:0,split'+pL+pR)
    segments.push(pR+'hflip'+pF)
    segments.push(pL+pF+'hstack,scale='+w+':'+h+':flags=fast_bilinear'+dst)
    cur=dst
   }else if(fx==='split3'){
    const bh1=even(Math.floor(h/3)),bh2=h-2*bh1
    const y1=Math.floor((h-bh1)/2),y2=Math.floor((h-bh2)/2)
    const p1=nextPad(),p2=nextPad(),p3=nextPad(),pt=nextPad(),pm=nextPad(),pd=nextPad(),dst=nextPad()
    segments.push(cur+'split=3'+p1+p2+p3)
    segments.push(p1+'crop='+w+':'+bh1+':0:'+y1+',eq=brightness=-0.07:saturation=0.82'+pt)
    segments.push(p2+'crop='+w+':'+bh2+':0:'+y2+pm)
    segments.push(p3+'crop='+w+':'+bh1+':0:'+y1+',eq=brightness=-0.07:saturation=0.82'+pd)
    segments.push(pt+pm+pd+'vstack=inputs=3'+dst)
    cur=dst
   }else if(fx==='cinema'){
    const bar=Math.max(2,Math.round(h*(.06+.09*inten)))
    pushLinear([
     'drawbox=x=0:y=0:w=iw:h='+bar+':color=black:t=fill',
     'drawbox=x=0:y=ih-'+bar+':w=iw:h='+bar+':color=black:t=fill'
    ])
   }else if(fx==='blur'){
    const sig=Math.max(1,Math.round(h*.028*inten))
    pushLinear(['gblur=sigma='+sig])
   }
  }

  if(c.maskFile){
   const mask=nextPad(),cut=nextPad()
   segments.push('movie='+c.maskFile+':dec_threads=1,scale='+w+':'+h+':flags=bilinear,format=gray,setpts=PTS-STARTPTS'+mask)
   if(c.maskOverlay){
    segments.push(cur+mask+'alphamerge'+cut)
    cur=cut
   }else{
    const a=nextPad(),b=nextPad(),base=nextPad(),dst=nextPad()
    segments.push(cur+'split'+a+b)
    segments.push(a+'drawbox=color=black:t=fill'+base)
    segments.push(b+mask+'alphamerge'+cut)
    segments.push(base+cut+'overlay=shortest=1'+dst)
    cur=dst
   }
  }
  // 4. Per-clip Fade In/Out & Final Format/Timebase
  const tail=[]
  if(c.fade>0){
   const fd=dec(c.fade)
   tail.push('fade=t=in:d='+fd,'fade=t=out:st='+dec(Math.max(0,dur-c.fade))+':d='+fd)
  }
  // Zoom and shake may leave a non-square SAR on the cropped frame.
  tail.push(c.maskOverlay?'format=yuva420p':'format=yuv420p','setsar=1','settb=AVTB')
  segments.push(cur+tail.join(',')+outLabel)
  return segments
 }

 return {
  LOOKS,EFFECTS,ANIMATIONS,TRANSITIONS,MASKS,maskAlpha,seasonalFX,special,decorations,paintDecor,decorASS,
  TEXT_STYLES,TEXT_SHAPES,TEXT_IN,TEXT_OUT,
  AUDIO_FX,SFX_PRESETS,
  FX_MAP,ANIM_MAP,TRANS_MAP,
  TEXT_STYLE_MAP,TEXT_SHAPE_MAP,TEXT_IN_MAP,TEXT_OUT_MAP,
  AUDIO_FX_MAP,SFX_MAP,
  clamp,dec,even,validHex,
  normalizeFxStack,normalizeClipFx,normalizeTitle,normalizeAudioItem,
  packLanes,computeOverlap,computeTimeline,layerRows,layerBox,timeScale,
  evalAnim,evalShake,evalPulse,
  splitGraphemes,layoutCurvedChars,evalTextAnim,
  buildASS,buildFFmpegAudioFx,buildFFmpegSfxSource,buildFFmpegClipGraph
 }
})
