'use strict'
const {start:launchTestServer,fetch}=require('./local-transport')
// Runs in an isolated temporary project so that user media is never touched.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{once}=require('node:events'),{root,probe}=require('../engine')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function test(){
 const tmp=fs.mkdtempSync(path.join(root,'tests','server-')),port=String(23000+Math.floor(Math.random()*15000)),base='http://127.0.0.1:'+port
 let proc
 try{
  for(const file of ['public','coach','media-tools.js','transfer.js','director-scan.js','server.js','engine.js','lut-store.js','draft.js','draft-render.js','demo'])fs.cpSync(path.join(root,file),path.join(tmp,file),{recursive:true})
  fs.mkdirSync(path.join(tmp,'models'))
  proc=launchTestServer({cwd:tmp,env:{...process.env,VIETCUT_PORT:port},windowsHide:true})
  proc.stderr.on('data',d=>process.stderr.write(d))
  let page=''
  for(let i=0;i<75&&!page;i++){
    try{page=await (await fetch(base)).text()}catch{await sleep(150)}
  }
  assert(page.includes('VietCut Studio'))
  let order=-1
  for(const script of ['effects.js','cube.js','canvas-fx.js','audio-fx.js','fx-plan.js','fx-manager.js','app.js']){
   const index=page.indexOf('src="/'+script+'"')
   assert(index>order,'missing or misordered script '+script)
   order=index
   const asset=await fetch(base+'/'+script)
   assert.equal(asset.status,200)
   assert.equal(await asset.text(),fs.readFileSync(path.join(tmp,'public',script),'utf8'))
  }
  const token=page.match(/name="vietcut" content="([^"]+)/)[1]
  const call=async(url,body={},file)=>{
   const r=await fetch(base+'/api/'+url,{method:'POST',body:file||JSON.stringify(body),headers:{'X-VietCut':token}})
   const result=await r.json(); if(!r.ok)throw Error(result.error);return result
  }
  const wait=async j=>{
   for(let i=0;i<600;i++){
     const status=await call('status',{job:j.id})
     if(status.state==='ok')return status.result
     if(status.state==='error')throw Error(status.error)
     await sleep(150)
   }
   throw Error('Render timed out')
  }
  assert.equal((await fetch(base+'/api/init',{method:'POST',body:'{}'})).status,403)
  assert.equal((await fetch(base+'/api/init',{method:'POST',headers:{'X-VietCut':token,'Origin':'http://example.invalid'},body:'{}'})).status,403)
  assert.equal((await call('init')).files.length,5)
  for(const asset of ['director-core.js','director-ui.js','director.css'])assert.equal((await fetch(base+'/'+asset)).status,200)
  const profile={pace:5,remember:true,look:{fxStack:['shake'],id:'sensitive'},extra:'sensitive'}
  await call('directorMemory',{action:'save',profile})
  const stored=await call('directorMemory')
  assert.equal(stored.pace,5)
  assert(!JSON.stringify(stored).includes('sensitive'))
  await call('directorMemory',{action:'clear'})
  assert.equal((await call('directorMemory')).look,null)
  assert(!fs.existsSync(path.join(tmp,'data','director-style.json')))
  const scan=await wait(await call('directorScan',{id:'demo0',from:0,to:3}))
  assert(Array.isArray(scan.items))
  await assert.rejects(wait(await call('directorScan',{id:'demo4',from:0,to:3})))
  const bytes=Buffer.from('LUT_3D_SIZE 2\n1 1 1\n0 1 1\n1 0 1\n0 0 1\n1 1 0\n0 1 0\n1 0 0\n0 0 0\n')
  const lut=await call('lutImport?name=test.cube',{},bytes)
  assert.equal(lut.duplicate,false)
  assert.equal((await call('lutImport?name=second.cube',{},bytes)).duplicate,true)
  assert.equal((await call('lutRead',{id:lut.item.id})).text,bytes.toString())
  assert.equal((await call('init')).luts.length,1)
  await assert.rejects(call('lutRead',{id:'../server.js'}))
  await assert.rejects(call('lutImport?name=test.cube',{},Buffer.from('not a cube')))
  await assert.rejects(call('lutImport?name=test.js',{},bytes))
  const ctx=await call('init')
  const photo=ctx.files.find(f=>f.id==='demo4')
  assert(photo.still&&photo.duration===5)
  const sheet=await call('sheet',{id:photo.id,from:0,span:1})
  assert(sheet.n===1&&sheet.jpeg.startsWith('data:image/jpeg;base64,'))
  const projectId=await call('coachClip',{id:photo.id,ratio:'16:9',start:.5,end:2})
  const x=await call('convert',projectId)
  assert.equal(x.project.clips[0].start,.5)
  assert.equal(x.project.clips[0].end,2)
  assert.notEqual(x.project.id,projectId.id)
  const pageCoach=await (await fetch(base+'/coach/')).text()
  assert(pageCoach.includes('src="/coach/app.js"'))
  const ctoken=pageCoach.match(/name="vietcut" content="([^"]+)/)[1]
  const cc=await (await fetch(base+'/coach/api/init',{method:'POST',headers:{'X-VietCut':ctoken},body:'{}'})).json()
  assert.equal(cc.projects[0].id,projectId.id)
  assert.equal(cc.files.length,ctx.files.length)
  const upload=()=>call('upload?name='+encodeURIComponent('Một cảnh.mp4'),{},fs.readFileSync(path.join(tmp,'demo','scene0.mp4')))
  let media
  try{
   media=await upload()
   assert.equal(media.name,'Một cảnh.mp4')
  }catch(error){
   if(!error.message.includes('Không đủ chỗ'))throw error
   console.warn('LOW SPACE: verified upload refusal, continuing with built-in fixture')
   media=ctx.files.find(f=>f.id==='demo0')
  }
  assert.equal(media.duration,6)
  const r=await fetch(base+'/file/'+media.id,{headers:{Range:'bytes=0-255'}})
  assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,256)
  assert.equal((await fetch(base+'/thumb/'+media.id)).status,200)
  const project={id:'check',name:'Bản thử',ratio:'16:9',clips:[{id:media.id,start:1.24,end:2.24,speed:1}],titles:[]}
  await call('save',{project})
  assert.deepEqual(await call('open',{id:project.id}),project)
  assert.equal((await call('init')).layerVideo,true)
  const layered={...project,id:'layered',
   overlays:[{id:media.id,at:.15,start:.25,end:.75,row:0,size:.4,x:.2,y:.7,opacity:.81}],
   clips:[{...project.clips[0],fxStack:[{id:'shake',intensity:.55},{id:'film'}],afx:'bass'}],
   titles:[{text:'Tiếng Việt',start:0,end:1,shape:'circle',style:'neon',inAnim:'pop',lane:1}],
   audios:[{id:'sfx:pop',at:.2,afx:'echo'},{id:'sfx:ding',at:.3,fadeIn:.05,lane:1}]}
  await call('save',{project:layered})
  assert.deepEqual(await call('open',{id:layered.id}),layered)
  console.log('OK: browser assets and layered project round trip')
  const jobHD=await call('export',{project,options:{height:720,intel:false,fps:30}})
  if((await call('init')).free<180){
   await assert.rejects(wait(jobHD),/Ổ lưu còn dưới 180 MB/)
   console.warn('LOW SPACE: verified export guard. MP4 API export/cancel not exercised. Run on a larger volume for these cases.')
   return
  }
  const result=await wait(jobHD)
  let file=await probe(result.file)
  assert(file.width===1280&&file.height===720&&file.audio&&file.duration===1)
  console.log('OK: local import, range, thumbnail, project, access controls, silent export')
  const styled={...layered,clips:[{...project.clips[0],lutId:lut.item.id,lutMix:1,mask:'heart',fxStack:['postcard']}],
   overlays:[{...layered.overlays[0],mask:'star'}],titles:[],audios:[]}
  const styledResult=await wait(await call('export',{project:styled,options:{height:720,intel:false,fps:30}}))
  const rgb=f=>require('node:child_process').execFileSync('ffmpeg',['-v','error','-ss','0.4','-i',f,'-frames:v','1','-vf','scale=80:45','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{windowsHide:true})
  const first=rgb(result.file),second=rgb(styledResult.file)
  assert(second[0]<15&&second[1]<15&&second[2]<15)
  const mid=3*(22*80+40)
  for(let j=mid;j<mid+3;j++)assert(Math.abs(first[j]+second[j]-255)<28)
  console.log('OK: imported LUT, inverse colors and masked output in MP4')
  const job=await call('export',{project,options:{height:2160,intel:false,fps:60}})
  await call('cancel',{job:job.id});await assert.rejects(wait(job),/Đã hủy/)
  assert(fs.readdirSync(path.join(tmp,'exports')).every(n=>n.endsWith('.mp4')))
  console.log('OK: cancellation, cleanup')
 }finally{
  if(proc&&proc.exitCode===null){const exit=once(proc,'exit');proc.kill();await exit}
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})
