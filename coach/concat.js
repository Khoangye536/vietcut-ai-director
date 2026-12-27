'use strict'
// File interchange with Concat 0.2.14, format edition 1. No dependency on a
// running instance. The manifest and the edit must be in the same directory.
const fs=require('fs'),path=require('path'),crypto=require('crypto')
const TICKS=705600000,tick=sec=>Math.round(sec*TICKS)
const gcd=(a,b)=>b?gcd(b,a%b):a
function rate(value){
 let n=Math.round(value*10000),d=10000,g=gcd(n,d)
 return {num:n/g,den:d/g}
}
const clamp=(v,min,max,def)=>Number.isFinite(+v)?Math.max(min,Math.min(max,+v)):def
const locations=()=>[process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'Programs','Concat','concat.exe'),
 process.env.ProgramFiles&&path.join(process.env.ProgramFiles,'Concat','concat.exe'),'D:\\Concat\\concat.exe'].filter(Boolean)
function installed(){return locations().find(f=>fs.existsSync(f))||null}
function projectFiles(p,get,matteIndex=-1){
 if(!Array.isArray(p.clips)||!p.clips.length||p.clips.length>60)throw Error('Hãy chọn từ 1 đến 60 đoạn.')
 const [width,height]=({'9:16':[1080,1920],'1:1':[1080,1080],'4:5':[1080,1350]})[p.ratio]||[1920,1080]
 const name=String(p.name||'VietCut').slice(0,70)
 const manifest={concat:'0.2.14',name,video:{width,height,rateNum:30,rateDen:1}}
 const doc={'concat-project':1,mint:{'0':4},view:{showing:'tl1',tabs:['tl1']},media:{},sequences:{tl1:{name:'VietCut',frame:{width,height,rate:{num:30,den:1}}}},lanes:{t2:{sequence:'tl1',order:'i'},t3:{sequence:'tl1',order:'e'},t4:{sequence:'tl1',order:'p'}},items:{}}
 const known=new Map()
 function id(prefix){return prefix+(++doc.mint['0'])}
 function register(file){
  if(known.has(file.path))return known.get(file.path)
  const key=id('m')
  const obj=doc.media[key]={path:file.path,name:file.name,kind:file.video?'video':'audio',length:tick(file.duration),has_sound:!!file.audio}
  if(file.video){
   obj.size={width:file.width,height:file.height}
   if(file.fps>0)obj.rate=rate(file.fps)
  }
  known.set(file.path,key)
  return key
 }
 let cursor=0
 for(const [i,c] of p.clips.entries()){
  const file=get(c.id),speed=clamp(c.speed,.5,2,1)
  if(!file.video||!(c.start>=0&&c.end>c.start&&c.end<=file.duration+.05))throw Error('Kiểm tra điểm cắt đoạn '+(i+1))
  const media={media:register(file),time:{linear:{src_in:tick(c.start),speed:rate(speed)}}}
  const len=tick((c.end-c.start)/speed)
  const item={lane:'t2',start:cursor,len,content:{media},sound:{volume:clamp(c.volume,0,1,1)}}
  if(c.zoom>1)item.picture={scale:clamp(c.zoom,1,2,1)}
  if(i===matteIndex)item.picture={...item.picture,cutout:{mode:'auto',subject:'person',feather:0,strokes:[]}}
  doc.items[id('c')]=item
  cursor+=len
 }
 if(p.music?.id){
  const f=get(p.music.id),sound=register(f),n=tick(f.duration)
  if(!f.audio||n<1||cursor/n>1500)throw Error('Nhạc nền quá ngắn hoặc không có âm thanh.')
  for(let start=0;start<cursor;start+=n){
   const ref={media:sound};if(f.video)ref.take='sound'
   doc.items[id('c')]={lane:'t3',start,len:Math.min(n,cursor-start),content:{media:ref},sound:{volume:clamp(p.music.volume,0,1,.35)}}
  }
 }
 const ends=[],rows=['t4']
 for(const t of (p.titles||[]).slice(0,400).sort((a,b)=>a.start-b.start)){
  const start=tick(+t.start),end=Math.min(cursor,tick(+t.end))
  if(!(start>=0&&end>start))continue
  let n=ends.findIndex(e=>e<=start)
  if(n<0)n=ends.length
  if(!rows[n]){
   rows[n]=id('t')
   doc.lanes[rows[n]]={sequence:'tl1',order:'p'+'i'.repeat(n)}
  }
  ends[n]=end
  const title={content:String(t.text||'').slice(0,320),color:/^#[a-f0-9]{6}$/i.test(t.color)?t.color:'#ffffff'}
  doc.items[id('c')]={lane:rows[n],start,len:end-start,content:{title},picture:{offset_y:clamp(t.y,5,95,80)/100-.5,offset_x:clamp(t.x,0,100,50)/100-.5}}
 }
 return {manifest,doc}
}
function writeProject(p,get,base,matteIndex){
 const {manifest,doc}=projectFiles(p,get,matteIndex)
 const slug=manifest.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,48).trim()
 const dir=path.join(base,'Concat - '+slug+' - '+crypto.randomUUID().slice(0,8))
 fs.mkdirSync(dir)
 const out=path.join(dir,'project.concat')
 try{
  fs.writeFileSync(out,JSON.stringify(doc,null,2),{flag:'wx'})
  fs.writeFileSync(path.join(dir,'concat.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
  return {dir,file:out,clips:p.clips.length,installed:!!installed()}
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e}
}
module.exports={installed,projectFiles,writeProject}
