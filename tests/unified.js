'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const media=require('../media-tools'),engine=require('../engine'),coach=require('../coach/engine')
async function run(){
 const tmp=fs.mkdtempSync(path.join(__dirname,'photo-check-'))
 try{
  const list=[]
  for(const [ext,color] of [['jpg','red'],['png','blue'],['webp','green']]){
   const still=path.join(tmp,'Ảnh '+ext+'.'+ext)
   await engine.ff(['-v','error','-f','lavfi','-i','color='+color+':size=320x180','-frames:v','1','-threads','1','-y',still])
   assert(media.isStill(still))
   const file=await media.photo(still,tmp)
   const item={...await engine.probe(file),path:file,still}
   assert(item.video&&item.duration===5)
   const s=await media.sheet(item,{from:1.2,span:1.9})
   assert(s.jpeg.startsWith('data:image/jpeg;base64,/9j/')&&s.n===1)
   list.push(item)
  }
  const file=path.join(engine.root,'demo','scene0.mp4')
  const frames=await media.sheet({path:file,...await engine.probe(file)},{from:1.24,span:1.677})
  assert(frames.n===21&&frames.fps===12)
  const grid=path.join(tmp,'frames.jpg')
  fs.writeFileSync(grid,Buffer.from(frames.jpeg.split(',')[1],'base64'))
  const dims=await engine.run('ffprobe',['-v','error','-show_entries','stream=width,height','-of','csv=p=0',grid])
  assert.equal(dims.data.toString().trim(),frames.w*frames.columns+','+frames.h*Math.ceil(frames.n/frames.columns))
  const p={ratio:'16:9',titles:[],audios:[],clips:[{id:'0',start:0,end:1,speed:1,trans:'slidedown',transDur:.45},{id:'1',start:.2,end:1.2,speed:1}],
   overlays:[{id:'2',at:.05,row:0,start:0,end:1.4,size:.2,x:.9,y:.1,opacity:1,speed:1}]}
  const dest=path.join(tmp,'slides.mp4')
  await engine.render(p,id=>list[+id],{height:720,intel:false,fps:30},{},tmp,dest)
  const out=await engine.probe(dest)
  assert(out.duration>1.4&&out.duration<1.8&&out.height===720)
  const read=async t=>(await engine.ff(['-v','error','-ss',String(t),'-i',dest,'-frames:v','1','-vf','scale=80:45','-pix_fmt','rgb24','-f','rawvideo','pipe:1'])).data
  const mid=await read(out.duration/2)
  const rgb=(x,y)=>Array.from(mid.subarray(3*(y*80+x),3*(y*80+x+1)))
  assert(rgb(40,7)[2]>190&&rgb(40,39)[0]>190,'Slide Down should show both photos')
  assert(rgb(65,7)[1]>70,'V2 photo should be visible')
  const converted=require('../transfer').toStudio({id:'abc',name:'Test',ratio:'16:9',clips:[{id:'0',start:0,end:1,camera:{}},{id:'1',start:0,end:1,enter:{type:'fade',seconds:.4}}],overlays:[{id:'2',at:.5,from:.1,length:1,alpha:.8}],titles:[]},list)
  assert(converted.project.id!=='abc'&&converted.warnings.length>0)
  assert.equal(converted.project.clips[0].trans,'fade')
  assert.equal(converted.project.overlays[0].end,1.1)
  const result=path.join(tmp,'coach.mp4')
  await coach.render({ratio:'16:9',titles:[],clips:[{id:'0',start:.1,end:.9,speed:1,volume:1,zoom:1,sat:1,light:1,contrast:1}]},id=>list[+id],{height:720,intel:false,fps:30},{},tmp,result)
  assert((await engine.probe(result)).height===720)
  console.log('OK: JPEG, PNG, WebP, light preview, Slide Down between photos, V2 pixels, Studio and Coach exports')
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
}
run().catch(e=>{console.error(e);process.exitCode=1})
