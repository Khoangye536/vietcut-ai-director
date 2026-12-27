'use strict'
const fs=require('node:fs'), path=require('node:path'),assert=require('node:assert/strict')
const {render,probe,ff,analysis,root}=require('../engine')
async function test(){
 const tmp=fs.mkdtempSync(path.join(root,'tests','test-'))
 try{
 const files={}
 for(let i=0;i<3;i++){
  const file=path.join(root,'demo','scene'+i+'.mp4')
  files[i]={...await probe(file),path:file}
 }
 const song=path.join(root,'demo','Twilight.m4a')
 files.song={...await probe(song),path:song}
 const test=path.join(tmp,'input.mp4')
 await ff(['-v','error','-i',files[0].path,'-f','lavfi','-i','sine=frequency=453:duration=6','-af',"volume=enable='between(t,1,3)':volume=0",'-c:v','copy','-c:a','aac','-y',test])
 files.test={...await probe(test),path:test}
 const silent=await analysis(files.test,0,6,'silence',{})
 console.log('remove silence',silent);assert(silent.ranges.length===2)
 const hi=await analysis(files.test,0,6,'high',{});assert(hi.scores.length===6)
 const beat=await analysis(files.song,0,18,'beats',{});console.log('beat',beat);assert(beat.bpm>60&&beat.bpm<200)
 const get=id=>files[id]
 for(const [ratio,height,fps,intel] of [['16:9',1080,30,true],['9:16',720,24,false],['16:9',2160,30,true],['4:5',720,60,false],['1:1',720,30,true]]){
  const p={ratio,clips:[{id:'test',start:.2,end:1.4,fade:.15,light:1.1,sat:1.3,fit:'contain'},{id:1,start:.5,end:1.7,speed:1.5,zoom:1.3},{id:2,start:2,end:2.4,speed:.5}],music:{id:'song',volume:.3},titles:[{start:0,end:2.3,text:"Hoàng hôn · Tiếng Việt\n100% 'Đẹp' · 夢",color:'#ffffff',size:6,box:true}]}
  const file=path.join(tmp,'out'+ratio.replace(':','')+height+'.mp4'),job={}
  const result=await render(p,get,{height,fps,intel},job,tmp,file)
  const check=await probe(file)
  console.log(ratio,check.width,check.height,check.duration,job.stage)
  assert(check.audio&&check.video&&check.width===result.w&&check.height===result.h&&Math.abs(check.duration-result.total)<.1)
  if(process.env.VC_TEST_STILL&&height===1080)await ff(['-v','error','-ss','0.45','-i',file,'-frames:v','1','-vf','scale=768:-2','-y',process.env.VC_TEST_STILL])
 }
 console.log('OK')
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
test().catch(e=>{console.error(e);process.exitCode=1})
