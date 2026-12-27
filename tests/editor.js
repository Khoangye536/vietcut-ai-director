'use strict'
// Drive browser-side JS in isolation. This checks drawing commands and state,
// not browser layout, actual font rasterization or a physical audio device.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const FX=require('../public/effects')
const script=name=>fs.readFileSync(require.resolve('../public/'+name),'utf8')
const noop=()=>{}
function verifyModel(){
 assert.deepEqual(FX.normalizeFxStack({fxStack:['constructor','toString','none','shake','shake']}).map(x=>x.id),['shake'])
 assert.equal(FX.normalizeTitle({style:'constructor'}).style,'classic')
 assert(Math.abs(FX.normalizeAudioItem({id:'sfx:pop',start:42,end:0}).end-.22)<1e-8)
 const a=FX.normalizeAudioItem({id:'x',start:8,end:0},8)
 assert(a.end<=8&&a.dur>.049)
 const packed=FX.packLanes([[1,3],[0,1.005],[3,4]],it=>it[0],it=>it[1])
 assert.deepEqual(packed.lanes,[1,0,0])
 for(const shape of ['flat','arcDown']){
  const ass=FX.buildASS([{text:'ễ'.repeat(120),shape,start:0,end:.6,inAnim:'typewriter',inDur:.15}],1280,720)
  const tags=[...ass.matchAll(/\\t\((\d+),(\d+),\\alpha&H00&/g)]
  assert.equal(tags.length,120)
  assert(tags.every(t=>+t[2]<=150),'last grapheme must be visible by end of intro')
 }
 const titles=Array.from({length:15},(_,i)=>({text:'T'+i,start:0,end:1,lane:i===0?1:0,style:'neon'}))
 const layers=[...FX.buildASS(titles,1280,720).matchAll(/^Dialogue: (\d+),/gm)].map(m=>+m[1])
 assert.equal(layers.length,30)
 assert(Math.min(...layers.slice(0,2))>Math.max(...layers.slice(2)),'ASS lane must win over array order')
 console.log('OK: FX validation, audio bounds, lane packing, ASS order and typewriter timing')
}
function verifyCanvas(){
 const window={VietCutFX:FX},drawn=[],rotations=[]
 let depth=0,images=0
 const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
 const gradient=()=>({addColorStop:noop})
 const ctx={createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h),putImageData:noop,
  createLinearGradient:gradient,createRadialGradient:gradient,
  measureText:txt=>({width:Array.from(txt).length*8}),fillText:txt=>drawn.push(txt),
  save(){depth++},restore(){assert(--depth>=0)},drawImage(){images++},rotate(x){assert(Number.isFinite(x));rotations.push(x)}}
 for(const method of ['setTransform','translate','scale','fillRect','clearRect','strokeText','rect','clip','arc','arcTo','moveTo','lineTo','beginPath','closePath','fill']){
  ctx[method]=(...args)=>assert(args.every(x=>typeof x!=='number'||Number.isFinite(x)),method)
 }
 const canvas=()=>({width:160,height:90,getContext:()=>ctx})
 vm.runInNewContext(script('canvas-fx'),{window,document:{createElement:canvas}})
 const video={readyState:4,videoWidth:160,videoHeight:90}
 const frame=(titles,pos=1,more={})=>{
  drawn.length=rotations.length=images=0
  window.VietCutCanvas.renderFrame(canvas(),{clipA:{},vidA:video,localA:.2,durA:2,titles,pos,...more})
  assert.equal(depth,0,'unbalanced canvas state')
  assert(images>0)
 }
 for(const {id:shape} of FX.TEXT_SHAPES)for(const {id:style} of FX.TEXT_STYLES){
  const t={text:'Việt',start:.1,end:1.9,shape,style}
  frame([t])
  assert(drawn.join('').includes('ệ'),shape+' / '+style)
  if(shape==='circle')assert(rotations.some(v=>Math.abs(v)>.05))
  frame([t],1.9)
  assert.equal(drawn.length,0)
 }
 for(const {id:inAnim} of FX.TEXT_IN)frame([{text:'Thử',start:0,end:2,inAnim}],.2)
 for(const {id:outAnim} of FX.TEXT_OUT)frame([{text:'Thử',start:0,end:2,outAnim}],1.8)
 for(const {id:trans} of FX.TRANSITIONS)for(const progress of [.25,.75]){
  frame([],1,{trans,progress,clipB:{},vidB:video,localB:.1,durB:2})
 }
 for(const {id} of FX.EFFECTS)frame([],1,{clipA:{fxStack:[id,'shake','film','vignette']}})
 console.log('OK: Canvas draw calls for 40 shape/style pairs, text animations, transitions and video FX')
}
function verifyTimeline(){
 const events=()=>({handlers:{},addEventListener(type,fn){this.handlers[type]=fn}})
 const window={...events(),VietCutFX:FX}
 const nodes=new Map()
 const get=selector=>{
  if(!nodes.has(selector))nodes.set(selector,{...events(),style:{setProperty:noop},value:1,
   clientWidth:632,paused:true,pause:noop,getBoundingClientRect:()=>({left:0})})
  return nodes.get(selector)
 }
 const document={...events(),querySelector:get,querySelectorAll:()=>[],body:get('body')}
 const fixture={name:'Thử',clips:['a','b'].map(id=>({id,start:0,end:3,speed:1,volume:1})),
  titles:[{text:'Việt',start:1,end:3},{text:'Cut',start:2,end:4}],
  audios:[{id:'sfx:ding',at:.5,start:0,end:.75},{id:'sfx:boom',at:.7,start:0,end:.85}]}
 const box={document,window,fixture,I:String,structuredClone,cancelAnimationFrame:noop}
 const app=script('app').replace(/\ninit\(\)\.catch\(problem\)\s*$/,'')
 vm.runInNewContext(app+'\n'+
  'F={a:{duration:3,name:"A"},b:{duration:3,name:"B"}};P=ensureProject(fixture);'+
  'save=showLibrary=()=>{};draw=timeline;timeline();'+
  'this.editor={history,state:()=>P,undoCount:()=>undo.length,chooseInsertion,addMedia,seek,split,commands,'+
  'toggleRow,scale:()=>scale,snapTime,focusAudio,focusOverlay,timeline,toggleFx,resetAudio:()=>{P.audios=[];waves.set("song",[])}}',box)
 const {state,history,undoCount}=box.editor
 assert.equal(state().titles[1].lane,1)
 assert.match(get('#musicTrack').innerHTML,/data-audio="1"/)
 assert.match(get('#textTrack').innerHTML,/data-title="1"/)
 function drag(which,index,dx,edge={},cancel=false){
  const target={dataset:{[which]:index,...edge},closest:s=>s==='[data-'+which+']'?target:null}
  get('#strip').handlers.pointerdown({target,button:0,clientX:50,preventDefault:noop})
  const e={clientX:50+dx}
  window.handlers.pointermove(e)
  window.handlers[cancel?'pointercancel':'pointerup'](e)
 }
 drag('title',0,2)
 assert.equal(undoCount(),0)
 drag('title',0,100)
 assert.equal(state().titles[0].start,2)
 history(true);assert.equal(state().titles[0].start,1)
 history(false);assert.equal(state().titles[0].start,2)
 drag('title',0,999,{ttrim:'start'})
 assert.equal(state().titles[0].start,3.85)
 drag('audio',0,100)
 assert.equal(state().audios[0].at,1.5)
 const steps=undoCount()
 drag('audio',0,-45,{},true)
 window.handlers.pointerup({})
 assert.equal(undoCount(),steps)
 assert.equal(state().audios[0].at,1.5)
 drag('audio',0,-30,{atrim:'end'})
 assert.equal(state().audios[0].end,.45)
 assert.match(get('#inspector').innerHTML,/id="audioLoop"/)
 get('#inspector').handlers.change({target:{id:'audioLoop',checked:true}})
 assert.equal(state().audios[0].loop,true)
 history(true)
 assert(!state().audios[0].loop)
 drag('clip',0,430)
 assert.equal(state().clips[0].id,'b')
 history(true);assert.equal(state().clips[0].id,'a')
 console.log('OK: pointer drag, trim, clamp, reorder, cancel, undo and redo')
 const ed=box.editor
 const original=JSON.stringify(state().clips)
 get('#videoTrack').getBoundingClientRect=()=>({bottom:90})
 const clip={dataset:{clip:'0'},closest:s=>s==='[data-clip]'?clip:null}
 get('#strip').handlers.pointerdown({target:clip,button:0,clientX:50,clientY:60,preventDefault:noop})
 window.handlers.pointermove({clientX:50,clientY:130})
 window.handlers.pointerup({clientX:50,clientY:130})
 assert.equal(JSON.stringify(state().clips),original)
 assert.equal(state().overlays.length,1)
 assert.equal(state().overlays[0].volume,0)
 history(true);assert.equal(state().overlays.length,0)
 ed.chooseInsertion('below')
 ed.seek(.5)
 ed.addMedia([{video:true,id:'test',duration:2,name:'V2'}])
 assert.equal(state().overlays[0].at,.5)
 assert(get('#overlayTrack').innerHTML.includes('data-overlay="0"'))
 drag('overlay',0,50)
 assert.equal(state().overlays[0].at,1)
 ed.seek(1.5);ed.split()
 assert.equal(state().overlays.length,2)
 assert.equal(state().overlays[1].start,.5)
 assert.equal(state().overlays[1].at,1.5)
 ed.toggleFx('shake')
 assert.equal(state().overlays[1].fxStack[0].id,'shake')
 assert.match(get('#effectTrack').innerHTML,/data-owner="overlay"/)
 const stored=JSON.stringify(state())
 ed.toggleRow('fx0');ed.toggleRow('overlay0')
 assert.match(get('#effectTrack').innerHTML,/folded/)
 assert.match(get('#overlayTrack').innerHTML,/folded/)
 ed.commands.compact()
 assert.match(get('#musicTrack').innerHTML,/folded/)
 assert.match(get('#videoTrack').innerHTML,/class="frames"/)
 assert.equal(JSON.stringify(state()),stored)
 ed.commands.second()
 assert(Math.abs(ed.scale()-600)<.001)
 assert.equal(ed.snapTime(.499,{}),.5)
 assert.equal(ed.snapTime(.499,{altKey:true}),.499)
 ed.commands.plus()
 assert(ed.scale()>600)
 ed.commands.fit()
 assert.equal(ed.scale(),100)
 assert.equal(JSON.stringify(state().clips),original)
 ed.chooseInsertion('append')
 ed.addMedia([{video:true,id:'last',duration:3,name:'V1b'}])
 assert.equal(state().clips.length,3)
 ed.resetAudio()
 const song={audio:true,name:'Audio',id:'song',duration:2}
 ed.addMedia([song,song])
 assert.equal(state().audios[1].at,2)
 assert.equal(state().audios[1].row,0)
 ed.seek(.25);ed.chooseInsertion('below');ed.addMedia([song])
 assert.equal(state().audios[2].at,.25)
 assert.equal(state().audios[2].row,1)
 state().audios[2].loop=true
 ed.focusAudio(2);ed.seek(2.75);ed.split()
 assert(state().audios.some(item=>item.at===2.75))
 assert(!state().audios.some(item=>item.loop))
 assert.equal(state().clips.length,3)
 console.log('OK: overlay copy, append, trim, split, effect owner, zoom, compact rows, audio append and loop cuts')
}
verifyModel()
verifyCanvas()
verifyTimeline()
