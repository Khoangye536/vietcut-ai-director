'use strict'
const {start:launchTestServer,fetch}=require('./local-transport')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {ff,probe,root}=require('../engine')
const {service,suggest}=require('../draft')
const {once}=require('node:events')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function fixture(tmp){
 const folder=path.join(tmp,'Bản dựng thử')
 fs.mkdirSync(folder,{recursive:true})
 const file=path.join(folder,'draft_content.json')
 const media=(id,name,type)=>({id,path:path.join(tmp,name),type,category_name:'local'})
 const red=media('red','Ảnh đỏ.png','photo'),blue=media('blue','Ảnh xanh.jpg','photo')
 for(const [v,c] of [[red,'red'],[blue,'blue']]){
  await ff(['-v','error','-f','lavfi','-i','color='+c+':s=320x180','-frames:v','1','-threads','1','-y',v.path])
 }
 const clip=media('movie','scene0.mp4','video'),song=media('song','Twilight.m4a','audio')
 for(const m of [clip,song])fs.copyFileSync(path.join(root,'demo',path.basename(m.path)),m.path)
 const seg=(material_id,start,duration,extra={})=>({material_id,target_timerange:{start:start*1e6,duration:duration*1e6},...extra})
 const o={fps:30,duration:3000000,canvas_config:{width:1920,height:1080},materials:{
  videos:[red,blue,clip],audios:[song],texts:[{id:'word',content:JSON.stringify({text:'Tiếng Việt  •  VietCut'})}],
  transitions:[{id:'t',name:'Slide Down',duration:400000,is_pro:true}],
  video_effects:[{id:'e',name:'Bear Heart Pop',is_pro:true},{id:'u',name:'Chưa nhận diện'}]},
  tracks:[
   {type:'video',segments:[seg('red',0,1.5,{extra_material_refs:['t']}),seg('blue',1.5,1.5)]},
   {type:'video',segments:[seg('movie',.15,.85,{source_timerange:{start:500000,duration:1700000},clip:{scale:{x:.4,y:.4},transform:{x:.52,y:.46}}})]},
   {type:'audio',segments:[seg('song',.2,2.4,{volume:.5})]},
   {type:'text',segments:[seg('word',0,1,{clip:{transform:{x:0,y:-.5}}})]},
   {type:'effect',segments:[seg('e',.3,.7),seg('u',2.3,.5)]}
  ]}
 fs.writeFileSync(file,JSON.stringify(o))
 return {file,o,red,blue,clip}
}
async function run(){
 const tmp=fs.mkdtempSync(path.join(__dirname,'cc-'))
 let proc
 try{
  const {file,o,red,blue}=await fixture(tmp)
  const write=()=>fs.writeFileSync(file,JSON.stringify(o))
  const originalPhoto=red.path
  const lib=service(async()=>[originalPhoto],tmp)
  const [{id}]=lib.list()
  const demoInfo=lib.inspect({id:'example'})
  assert(demoInfo.files.every(f=>f.available)&&demoInfo.duration===5)
  assert.deepEqual(demoInfo.choices.map(c=>c.id),['festive','snowFall'])
  const summary=lib.inspect({id})
  assert.equal(summary.video,3)
  assert.equal(summary.audio,1)
  assert.equal(summary.text,1)
  assert.equal(summary.files.length,4)
  assert(!JSON.stringify(summary).includes('User Data'))
  assert(summary.files.every(f=>f.available&&!f.path))
  assert.deepEqual(summary.choices.map(c=>c.id),['heartPop','none','slidedown'])
  for(const [name,target] of [['Tree Lights','stringLights'],['Past Revisited','memory'],['Snow Drift','snowFall'],['Snow Surge','blizzard']])assert.equal(suggest('trans',name),target)
  const b={id,revision:summary.revision}
  assert.throws(()=>lib.inspect({id:'../../bad'}))
  assert.throws(()=>lib.exportPlan({...b,choices:{0:'movie=secret'}}))
  o.materials.videos[0].path='https://example.invalid/f.mp4'
  write()
  assert.throws(()=>lib.exportPlan(b),/thay đổi/)
  const missing=lib.inspect({id})
  assert(!missing.files[0].available)
  assert.throws(()=>lib.exportPlan({id,revision:missing.revision}),/thiếu/)
  const replacement=await lib.link({id,revision:missing.revision,index:0})
  assert(replacement.files[0].available&&replacement.files[0].relinked)
  assert.equal(JSON.parse(fs.readFileSync(file)).materials.videos[0].path,o.materials.videos[0].path)
  o.materials.videos[0].path=originalPhoto
  o.materials.videos[0].is_pro=true;write()
  assert(!lib.inspect({id}).files[0].available)
  delete o.materials.videos[0].is_pro;write()
  fs.writeFileSync(file,'not JSON')
  assert.throws(()=>lib.inspect({id}),/JSON/)
  write()
  console.log('OK: local only, mappings, stale revision, relink, unsupported draft, media and FX validation')
  const old=fs.readFileSync(file)
  const server=path.join(tmp,'server')
  for(const f of ['server.js','public','coach','demo','media-tools.js','transfer.js','lut-store.js','engine.js','draft.js','draft-render.js'])fs.cpSync(path.join(root,f),path.join(server,f),{recursive:true})
  const port=String(29000+Math.floor(Math.random()*9000)),base='http://127.0.0.1:'+port
  proc=launchTestServer({cwd:server,windowsHide:true,env:{...process.env,VIETCUT_PORT:port,VIETCUT_DRAFTS:tmp}})
  proc.stderr.on('data',d=>process.stderr.write(d))
  let page=''
  for(let i=0;i<90&&!page;i++){try{page=await (await fetch(base)).text()}catch{await sleep(150)}}
  assert(page.includes('data-act="draft"')&&page.includes('/draft-ui.js'))
  const token=page.match(/name="vietcut" content="([^"]+)/)[1]
  const api=async(name,data={})=>{
   const res=await fetch(base+'/api/'+name,{method:'POST',headers:{'X-VietCut':token},body:JSON.stringify(data)})
   const out=await res.json()
   if(!res.ok)throw Error(out.error)
   return out
  }
  const wait=async j=>{
   for(let i=0;i<600;i++){
    const v=await api('status',{job:j.id})
    if(v.state==='ok')return v.result
    if(v.state==='error')throw Error(v.error)
    await sleep(150)
   }
   throw Error('Timed out')
  }
  assert.equal((await api('draftList')).items[0].id,id)
  assert.deepEqual(await api('draftInfo',{id}),summary)
  assert.equal((await fetch(base+'/draft-ui.js')).status,200)
  await assert.rejects(api('draftExport',{id}),/xem lại/)
  const demo=await wait(await api('draftExport',{...b,preview:true,choices:{1:'film'}}))
  const movie=await fetch(base+demo.preview,{headers:{Range:'bytes=0-1023'}})
  assert.equal(movie.status,206);assert.equal((await movie.arrayBuffer()).byteLength,1024)
  assert.equal(fs.readdirSync(path.join(server,'exports')).length,0)
  const out=await wait(await api('draftExport',{...b,height:720,choices:{1:'vhs'}}))
  const info=await probe(out.file)
  assert(info.video&&info.audio&&info.height===720&&info.width===1280&&Math.abs(info.duration-3)<.05)
  const frame=async at=>(await ff(['-v','error','-ss',String(at),'-i',out.file,'-frames:v','1','-vf','scale=80:46','-pix_fmt','rgb24','-f','rawvideo','pipe:1'])).data
  const pixel=(rgb,x,y)=>Array.from(rgb.subarray(3*(y*80+x),3*(y*80+x+1)))
  const start=await frame(.25),mid=await frame(1.7),end=await frame(2.1)
  assert(pixel(start,10,8)[0]>210,'red base frame')
  assert(pixel(start,60,12)[1]>10||pixel(start,60,12)[2]>10,'second track visible')
  assert(pixel(mid,39,8)[2]>190&&pixel(mid,39,39)[0]>190,'transition includes blue and red')
  assert(pixel(end,10,8)[2]>200,'blue end frame')
  assert(pixel(await frame(2.96),10,8)[2]>180,'no black frame at the end')
  const sound=(await ff(['-v','error','-ss','1.2','-t','0.3','-i',out.file,'-vn','-ac','1','-ar','8000','-f','s16le','-'])).data
  assert(sound.some(v=>v!==0))
  assert.deepEqual(fs.readFileSync(file),old)
  assert.equal((await api('init')).projects.length,0)
  console.log('OK: HTTP MP4, local preview, two video tracks, title, audio, timed effect, Slide Down pixels, source unchanged')
  const cancel=await api('draftExport',{...b,height:2160})
  await api('cancel',{job:cancel.id})
  await assert.rejects(wait(cancel),/hủy/)
  assert.equal(fs.readdirSync(path.join(server,'exports')).length,1)
  o.materials.transitions[0].name='Snow Drift'
  o.canvas_config={width:1080,height:1920}
  o.materials.videos[0].path=blue.path
  o.tracks[0].segments[0].extra_material_refs.push('e')
  o.tracks[1].segments[0].clip.rotation=15
  write()
  const vertical=await api('draftInfo',{id})
  const portrait=await wait(await api('draftExport',{id,revision:vertical.revision,preview:true}))
  assert.equal(portrait.h,640);assert.equal(portrait.w,360)
  console.log('OK: portrait preview, Snow Drift, rotation and cancellation')
 }finally{
  if(proc&&proc.exitCode===null){const exited=once(proc,'exit');proc.kill();await exited}
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})
 }
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1})
module.exports={fixture}
