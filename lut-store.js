'use strict'
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto')
const Cube=require('./public/cube')
function library(folder){
 const dir=p.join(folder,'luts'),index=p.join(dir,'library.json')
 const list=()=>fs.existsSync(index)?JSON.parse(fs.readFileSync(index,'utf8')):[]
 function add(name,text,source='Nhập từ máy'){
  if(!/\.cube$/i.test(name))throw Error('Hãy chọn tệp .cube 3D.')
  const {size,values}=Cube.parse(text)
  const id=crypto.createHash('sha256').update(values).digest('hex')
  const items=list(),old=items.find(t=>t.id===id)
  const item=old||{id,size,name:p.basename(name).slice(0,-5).trim().slice(0,86)||'LUT '+size,source}
  fs.mkdirSync(dir,{recursive:true})
  const file=p.join(dir,id+'.cube')
  if(!old||!fs.existsSync(file)){
   fs.writeFileSync(file+'.new',text)
   fs.renameSync(file+'.new',file)
  }
  if(!old){
   fs.writeFileSync(index+'.new',JSON.stringify([item,...items]))
   fs.renameSync(index+'.new',index)
  }
  return {item,duplicate:!!old}
 }
 function read(id){
  if(!Cube.valid(id))throw Error('Mã LUT không hợp lệ.')
  const file=p.join(dir,id+'.cube')
  if(!fs.existsSync(file))throw Error('Thiếu LUT của dự án. Nhập lại đúng tệp .cube hoặc gỡ LUT trước khi xuất.')
  if(fs.statSync(file).size>Cube.maxBytes)throw Error('Tệp LUT quá lớn.')
  return fs.readFileSync(file,'utf8')
 }
 // Scan only known resource trees. Never import scripts, media or project files.
 async function scan(base=process.env.LOCALAPPDATA&&p.join(process.env.LOCALAPPDATA,'CapCut')){
  const found={files:0,added:0,skipped:0,ids:[],limited:false}
  if(!base)return found
  const entries=async dir=>{
   try{
    if((await fs.promises.lstat(dir)).isSymbolicLink())return []
    return await fs.promises.readdir(dir,{withFileTypes:true})
   }catch{return []}
  }
  let budget=5000,bytes=0
  async function visit(dir,depth){
   if(--budget<0||found.files>=128||bytes>64*1024*1024){found.limited=true;return}
   const sub=[]
   for(const e of await entries(dir)){
    if(e.isSymbolicLink())continue
    const path=p.join(dir,e.name)
    if(e.isDirectory()&&depth>0)sub.push(path)
    if(!e.isFile()||!e.name.toLowerCase().endsWith('.cube'))continue
    if(found.files>=128||bytes>64*1024*1024){found.limited=true;return}
    found.files++
    try{
     const stat=await fs.promises.lstat(path)
     if(!stat.isFile()||stat.size>Cube.maxBytes)throw Error()
     bytes+=stat.size
     const {item,duplicate}=add(e.name,await fs.promises.readFile(path,'utf8'),'CapCut trên máy')
     if(!duplicate)found.added++
     if(!found.ids.includes(item.id))found.ids.push(item.id)
    }catch{found.skipped++}
   }
   // Small batches keep metadata reads responsive on HDDs.
   for(let i=0;i<sub.length&&!found.limited;i+=8)await Promise.all(sub.slice(i,i+8).map(d=>visit(d,depth-1)))
  }
  const apps=p.join(base,'Apps')
  const versions=(await entries(apps)).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&/^\d+(\.\d+)+$/.test(e.name))
  for(const e of versions.reverse())await visit(p.join(apps,e.name,'Resources'),4)
  await visit(p.join(base,'User Data','Resources'),4)
  // Effect packages are stored under ID/version, with LUTs in a resource subfolder.
  await visit(p.join(base,'User Data','Cache','effect'),3)
  return found
 }
 return {add,read,list,scan}
}
module.exports={library}
