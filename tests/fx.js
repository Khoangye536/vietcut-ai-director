'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {render,probe,root}=require('../engine')
const FX=require('../public/effects')
const {execFileSync}=require('node:child_process')
function squarePixels(file){
 const sar=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=sample_aspect_ratio',
  '-of','default=nk=1:nw=1',file],{encoding:'utf8',windowsHide:true})
 assert.equal(sar.trim(),'1:1','FX changed pixel aspect ratio')
}

async function test(){
 // 1. Unit tests for shared math, stacking, text curves, audio FX
 assert.equal(FX.EFFECTS.length,19)
 assert.equal(FX.ANIMATIONS.length,9)
 assert.equal(FX.TRANSITIONS.length,21)
 assert.equal(FX.LOOKS.length,10)
 assert.equal(FX.TEXT_STYLES.length,8)
 assert.equal(FX.TEXT_SHAPES.length,5)
 assert.equal(FX.TEXT_IN.length,10)
 assert.equal(FX.TEXT_OUT.length,8)
 assert.equal(FX.AUDIO_FX.length,10)
 assert.equal(FX.SFX_PRESETS.length,6)

 // Grapheme clustering preserves Vietnamese diacritics
 const gr=FX.splitGraphemes('Tiếng Việt')
 assert.equal(gr.length,10);assert.equal(gr[2],'ế');assert.equal(gr[8],'ệ')

 // Lane packing stacks overlapping items cleanly
 const pk=FX.packLanes([{s:0,e:3},{s:1,e:4},{s:3.2,e:5}],x=>x.s,x=>x.e)
 assert.equal(pk.count,2);assert.equal(pk.lanes[0],0);assert.equal(pk.lanes[1],1);assert.equal(pk.lanes[2],0)

 // Video FX stack normalization (dedup + cap 4)
 const st=FX.normalizeFxStack({fxStack:[{id:'bloom',intensity:.5},{id:'film'},{id:'cinema'},{id:'shake'},{id:'neon'}]})
 assert.equal(st.length,4)

 // Curve layout & ASS generation
 const arc=FX.layoutCurvedChars(gr,48,'arcUp',65,640,360,0,null)
 assert.equal(arc.length,10)
 assert(arc[0].angle<0&&arc[9].angle>0)
 const ass=FX.buildASS([
  {start:0,end:2,text:'VIETCUT CHỮ VÒNG',style:'neon',shape:'arcUp',curve:65,inAnim:'pop',outAnim:'fade'},
  {start:.3,end:2.2,text:'• VÒNG TRÒN •',style:'gold',shape:'circle',curve:85,inAnim:'spinIn',outAnim:'zoomOut',lane:1},
  {start:.5,end:2.5,text:'Karaoke Tiếng Việt',style:'karaoke',shape:'flat',inAnim:'typewriter',outAnim:'blurOut',lane:2}
 ],1280,720)
 assert(ass.includes('\\frz')&&ass.includes('\\fscx20')&&ass.includes('\\blur14'))

 // Overlap clamping & timeline calculation
 const tl=FX.computeTimeline([
  {start:0,end:2,speed:1,trans:'fadewhite',transDur:.5},
  {start:0,end:2,speed:1,trans:'zoomin',transDur:1.5},
  {start:0,end:2,speed:1,trans:'none',transDur:.5}
 ],30)
 assert.equal(tl.items.length,3)
 assert(Math.abs(tl.items[0].overlap-.5)<1e-4)
 assert(tl.items[1].overlap<=.85&&tl.items[1].overlap>=.8)

 // 2. End-to-end FFmpeg renders covering stacked Video FX, Curved/Styled ASS Text, Multi-track Audio FX & SFX
 const tmp=fs.mkdtempSync(path.join(root,'tests','fx-'))
 try{
  const files={}
  for(let i=0;i<3;i++){
   const f=path.join(root,'demo','scene'+i+'.mp4')
   files[i]={...await probe(f),path:f}
  }
  const song=path.join(root,'demo','Twilight.m4a')
  files.song={...await probe(song),path:song}
  const get=id=>files[id]

  // A. Stacked FX + Curved/Styled/Animated Vietnamese Titles + Stacked Audio FX + all 6 SFX
  const clipsStack=[
   {id:0,start:.2,end:2.0,speed:1,fxStack:[{id:'bloom',intensity:.55},{id:'film',intensity:.5},{id:'cinema',intensity:.6}],anim:'beatZoom',animDur:.45,trans:'fadewhite',transDur:.35,afx:'denoise'},
   {id:1,start:.2,end:2.0,speed:1,fxStack:[{id:'shake',intensity:.5,speed:1.2},{id:'rgb',intensity:.6}],anim:'blurIn',animDur:.5,trans:'circleopen',transDur:.4,afx:'bass'},
   {id:2,start:.2,end:2.0,speed:1,fxStack:[{id:'neon',intensity:.7},{id:'vignette',intensity:.6}],anim:'kenBurns',trans:'none',afx:'echo'}
  ]
  const titlesStack=[
   {start:.1,end:2.4,text:'VIETCUT CHỮ VÒNG',size:7,color:'#ffffff',accent:'#00f5d4',x:50,y:25,style:'neon',shape:'arcUp',curve:65,inAnim:'pop',outAnim:'fade',lane:0},
   {start:.4,end:3.2,text:'• STUDIO 2026 • ',size:6.5,color:'#ffffff',accent:'#ff9f1c',x:50,y:52,style:'gold',shape:'circle',curve:85,inAnim:'spinIn',outAnim:'zoomOut',lane:1},
   {start:1.2,end:4.2,text:'Lượn sóng truyện 3D',size:6,color:'#ffffff',accent:'#ff2e63',x:50,y:78,style:'comic',shape:'wave',curve:60,inAnim:'slideUp',outAnim:'slideDown',lane:2},
   {start:2.5,end:4.5,text:'Karaoke Tiếng Việt 100%',size:5.5,color:'#ffffff',accent:'#ffe66d',x:50,y:86,style:'karaoke',shape:'flat',inAnim:'typewriter',outAnim:'blurOut',lane:0},
   {start:3.0,end:4.6,text:'Nhấn màu Sticker',size:5.5,color:'#ffffff',accent:'#5eebc2',x:50,y:16,style:'highlight',shape:'flat',inAnim:'slideLeft',outAnim:'popOut',lane:1}
  ]
  const audiosStack=[
   {id:'song',at:0,start:0,end:18,volume:.35,fadeIn:.4,fadeOut:.5,afx:'lofi',loop:true,lane:0},
   {id:'song',at:1.0,start:2,end:3.5,volume:.25,speed:1.1,fadeIn:.2,fadeOut:.2,afx:'8d',loop:false,lane:1},
   {id:'sfx:whoosh',at:1.4,volume:.7,afx:'echo',lane:2},
   {id:'sfx:pop',at:.15,volume:.75,afx:'none',lane:2},
   {id:'sfx:boom',at:2.8,volume:.65,afx:'bass',lane:2},
   {id:'sfx:ding',at:3.2,volume:.6,afx:'phone',lane:3},
   {id:'sfx:riser',at:2.0,volume:.5,afx:'robot',lane:3},
   {id:'sfx:zap',at:3.6,volume:.65,afx:'chipmunk',lane:2}
  ]
  const outStack=path.join(tmp,'stacked_all.mp4')
  const resStack=await render({ratio:'16:9',clips:clipsStack,audios:audiosStack,titles:titlesStack},get,{height:720,fps:30,intel:false},{},tmp,outStack)
  squarePixels(outStack)
  const pStack=await probe(outStack)
  console.log('STACKED 16:9',pStack.width+'x'+pStack.height,'dur='+pStack.duration.toFixed(3),'expected='+resStack.total.toFixed(3))
  assert(pStack.video&&pStack.audio&&pStack.width===1280&&pStack.height===720&&Math.abs(pStack.duration-resStack.total)<.15)

  // B. All remaining Audio FX (deep, phone, robot, chipmunk, denoise) + remaining Video FX in 9:16
  const fxList=FX.EFFECTS.filter(e=>e.id!=='none').map(e=>e.id)
  const transList=FX.TRANSITIONS.filter(t=>t.id!=='none').map(t=>t.id)
  const afxList=FX.AUDIO_FX.filter(a=>a.id!=='none').map(a=>a.id)
  // Include every transition plus one hard cut between filtered fragments.
  const cuts=[...transList]
  cuts.splice(2,0,'none')
  while(fxList.length<=cuts.length)fxList.push('none')
  assert(new Set(cuts).size===FX.TRANSITIONS.length)
  const clipsB=fxList.map((fx,i)=>({
   id:i%3,start:.3,end:1.3,speed:1,
   fx,fxIntensity:.7,fxSpeed:1.1,
   trans:cuts[i]||'none',transDur:.3,
   afx:afxList[i%afxList.length]
  }))
  const outB=path.join(tmp,'all_fx_916.mp4')
  const resB=await render({ratio:'9:16',clips:clipsB,audios:[{id:'song',at:0,start:0,end:10,volume:.3,afx:'deep',loop:true}],titles:[]},get,{height:720,fps:24,intel:false},{},tmp,outB)
  squarePixels(outB)
  const pB=await probe(outB)
  console.log('ALL_FX 9:16',pB.width+'x'+pB.height,'dur='+pB.duration.toFixed(3),'expected='+resB.total.toFixed(3))
  assert(pB.video&&pB.audio&&pB.width===720&&pB.height===1280&&Math.abs(pB.duration-resB.total)<.15)

  console.log('OK: stacked video FX, curved/styled/animated ASS titles, multi-track audio FX & 6 SFX verified')
 }finally{
  fs.rmSync(tmp,{recursive:true,force:true})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})
