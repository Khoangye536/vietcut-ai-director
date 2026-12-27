'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const FX=require('../public/effects'),Cube=require('../public/cube'),Plan=require('../public/fx-plan')
const lift='LUT_3D_SIZE 2\n1 1 1\n0 1 1\n1 0 1\n0 0 1\n1 1 0\n0 1 0\n1 0 0\n0 0 0\n'
async function lutTests(){
 const cube=Cube.parse(lift),px=new Uint8ClampedArray([24,68,128,110])
 Cube.apply(px,cube,1);assert.deepEqual([...px],[231,187,127,110])
 Cube.apply(px,Cube.parse(Cube.serialize(cube,.5)),1);assert(px.slice(0,3).every(x=>Math.abs(x-128)<=1))
 for(const txt of [lift+'0 0 0\n',lift.replace('SIZE 2','SIZE 66'),lift.replace('0 0 0','NaN -1 1'),'LUT_1D_SIZE 2',lift.replace('1 1 1','DOMAIN_MIN 1 1 1')])assert.throws(()=>Cube.parse(txt))
 const folder=fs.mkdtempSync(path.join(__dirname,'lut-test-'))
 try{
  const luts=require('../lut-store').library(folder)
  const cache=path.join(folder,'User Data','Cache','effect','001','version','LUT')
  fs.mkdirSync(cache,{recursive:true})
  fs.writeFileSync(path.join(cache,'demo.cube'),lift)
  fs.writeFileSync(path.join(cache,'again.CUBE'),'# duplicated\n'+lift)
  fs.writeFileSync(path.join(cache,'malformed.cube'),'bad')
  fs.writeFileSync(path.join(cache,'empty.lua'),'ignored')
  const r=await luts.scan(folder)
  assert.equal(r.files,3);assert.equal(r.added,1);assert.equal(r.skipped,1)
  assert.equal((await luts.scan(folder)).added,0)
  assert.equal(luts.list().length,1)
  assert.deepEqual(Cube.parse(luts.read(r.ids[0])).values,cube.values)
  assert.throws(()=>luts.read('../server.js'))
 }finally{fs.rmSync(folder,{recursive:true,force:true})}
 console.log('OK: 3D LUT import, interpolation, strength, validation, scan and deduplication')
}
function trialTests(){
 const base={clips:[0,1,2].map(i=>({id:String(i),start:0,end:4,speed:1})),overlays:[{id:'1',at:2,start:0,end:2,speed:1}],titles:[],audios:[{id:'sfx:ding',start:0,end:.75,at:.5}]}
 const target={layer:'video',index:1,pos:5}
 const snapshot=JSON.stringify(base)
 const entries=Plan.catalog([{id:'a'.repeat(64),name:'A',size:2}])
 for(const item of entries){
  const x=Plan.plan(base,target,item)
  assert(x.to>x.from&&x.from>=0&&x.to<=x.layout.total)
  assert.equal(JSON.stringify(base),snapshot)
  assert.notEqual(x.proj,base)
  if(item.kind==='trans')assert.equal(x.proj.clips[1].trans,item.id)
 }
 const get=key=>entries.find(e=>e.key===key)
 const all=Plan.plan(base,target,get('trans/snowFall'),{all:true})
 assert.equal(all.proj.clips[0].trans,'snowFall')
 const ov=Plan.plan(base,{...target,index:0,layer:'overlay'},get('mask/star'))
 assert.equal(ov.proj.overlays[0].mask,'star');assert.deepEqual(ov.proj.clips,base.clips)
 assert.throws(()=>Plan.plan(base,{...target,index:0,layer:'overlay'},get('trans/fade')))
 for(const m of FX.MASKS.slice(1)){
  const a=FX.maskAlpha(m.id,.94,100,100);assert(a[0]===0&&a[5050]===255)
 }
 console.log('OK: '+entries.length+' choices leave the original unchanged, correct overlays and seam targets')
}
async function dialogTests(){
 // Run editor and manager together with a mock document, deterministic clock and video frames.
 const videos=[],calls=[]
 const nodes=new Map(),noop=()=>{},saved=[],frames=[],storage=new Map()
 let clock=0,tick
 const node=key=>{
  if(!nodes.has(key))nodes.set(key,{value:'',style:{setProperty:noop},dataset:{},classList:{remove:noop,add:noop,toggle:noop,contains:()=>false},
   setAttribute:noop,addEventListener:noop,pause:noop,play:async()=>{},removeAttribute:noop,load:noop,
   querySelectorAll:()=>[],open:false,replaceChildren:noop,showModal(){this.open=true},close(){this.open=false}})
  return nodes.get(key)
 }
 const dialog=node('#fxStudio');dialog.querySelector=node
 const document={addEventListener:noop,querySelector:node,querySelectorAll:()=>[],body:node('body'),
  createElement:type=>{const v={...node('fake'),paused:true,readyState:4,currentTime:0,getContext:()=>({drawImage:noop})};if(type==='video')videos.push(v);return v}}
 const window={addEventListener:noop,VietCutFX:FX,VietCutPlan:Plan,VietCutCube:Cube,VietCutCanvas:{renderFrame:(s,r)=>frames.push(r)}}
 const box={document,window,saved,Image:class{set src(v){this.onload()}},fetch:async(url,opt)=>{calls.push(url);return {ok:true,json:async()=>({w:32,h:18,n:1,columns:1,fps:12,from:0,jpeg:'ok'})}},structuredClone,I:String,requestAnimationFrame:f=>{tick=f;return 1},cancelAnimationFrame:noop,
  performance:{now:()=>clock},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}}
 const read=f=>fs.readFileSync(path.join(__dirname,'../public',f+'.js'),'utf8')
 vm.runInNewContext(read('fx-manager'),box)
 vm.runInNewContext(read('app').replace(/\ninit\(\)\.catch\(problem\)\s*$/,'')+
  '\nF={a:{name:"A",duration:3},b:{name:"B",duration:4}};P={demo:true,ratio:"16:9",clips:[clip("a"),clip("b")],overlays:[],titles:[],audios:[]};info={luts:[]};'+
  'draw=say=revealSelection=()=>{};save=()=>saved.push(structuredClone(P));this.ed={manager,history,state:()=>P,steps:()=>undo.length}',box)
 const ed=box.ed,snap=JSON.stringify(ed.state())
 const step=async()=>{await new Promise(r=>setImmediate(r));clock+=42;tick(clock)}
 const click=(id,dataset={})=>dialog.onclick({stopPropagation:noop,target:{closest:()=>({id,dataset})}})
 ed.manager('trans','snowFall');await step()
 assert(dialog.open);assert.equal(node('#fmApply').disabled,false)
 for(let i=0;i<36;i++)await step()
 assert(frames.some(r=>r.clipB&&r.trans==='snowFall'&&r.progress>0))
 click('fmCompare');await step();assert(node('#fmApply').disabled);assert.equal(frames.at(-1).clipA.trans,'none')
 click('fmCompare');click('x',{entry:'fx/heartPop'});await step()
 assert.equal(frames.at(-1).clipA.fxStack[0].id,'heartPop')
 dialog.oncancel({preventDefault:noop});assert(!dialog.open)
 assert.equal(saved.length,0);assert.equal(ed.steps(),0);assert.equal(JSON.stringify(ed.state()),snap)
 ed.manager('trans','blizzard');await step();click('fmApply')
 assert.equal(ed.state().clips[0].trans,'blizzard');assert(!ed.state().demo);assert.equal(saved.length,1);assert.equal(ed.steps(),1)
 ed.history(true);assert.equal(ed.state().clips[0].trans,'none')
 ed.manager('fx','postcard');await step()
 node('#fmSearch').value='Bear Photo Pan';dialog.oninput({target:node('#fmSearch')})
 assert.match(node('#fmCards').innerHTML,/Ảnh lấy liền/)
 click('x',{star:'fx/postcard'});assert(storage.get('vcfx.favorites').includes('postcard'))
 click('fmCancel');assert.equal(ed.steps(),0)
 ed.manager('trans','slidedown');await step()
 videos.at(-1).onerror()
 assert(node('#fmApply').disabled)
 await step();await step()
 assert(calls.includes('/api/sheet'))
 assert.equal(frames.at(-1).vidA.width,32)
 assert(!node('#fmApply').disabled)
 click('fmCancel')
 console.log('OK: automatic FFmpeg fallback after browser decoder error')
 console.log('OK: looping preview, A/B, switch, cancel, apply, undo, search and favorites (mock DOM)')
}
async function main(){await lutTests();trialTests();await dialogTests()}
main().catch(e=>{console.error(e);process.exitCode=1})
