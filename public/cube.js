'use strict'
;(function(root,make){
 const lib=make()
 if(typeof module==='object'&&module.exports)module.exports=lib
 else root.VietCutCube=lib
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const maxBytes=12*1024*1024,cache=new Map()
 const number=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i
 const valid=id=>typeof id==='string'&&/^[0-9a-f]{64}$/.test(id)
 function parse(text){
  if(typeof text!=='string'||text.length>maxBytes)throw Error('LUT quá lớn, tối đa 12 MB.')
  let size=0,values,i=0
  for(const [,raw] of text.matchAll(/([^\r\n]+)[\r\n]*/g)){
   const line=raw.split('#',1)[0].trim()
   if(!line||/^TITLE\s/i.test(line))continue
   const a=line.split(/\s+/),key=a[0].toUpperCase()
   if(key==='LUT_3D_SIZE'){
    if(size||a.length!==2||!/^\d{1,2}$/.test(a[1])||+a[1]<2||+a[1]>65)throw Error('Cần LUT 3D kích thước từ 2 đến 65.')
    size=+a[1];values=new Float32Array(size**3*3);continue
   }
   if(key==='DOMAIN_MIN'||key==='DOMAIN_MAX'){
    if(i||a.length!==4||a.slice(1).some(x=>+x!==(key==='DOMAIN_MAX'?1:0)))throw Error('VietCut chỉ nhận LUT với miền đầu vào 0 đến 1.')
    continue
   }
   if(key==='LUT_3D_INPUT_RANGE'&&a.length===3&&+a[1]===0&&+a[2]===1&&!i)continue
   if(!size||a.length!==3||i+3>values.length)throw Error('Tệp .cube 3D không hợp lệ hoặc sai số dòng.')
   for(const x of a){
    if(!number.test(x)||Math.abs(+x)>32)throw Error('Giá trị màu không hợp lệ.')
    values[i++]=+x||0
   }
  }
  if(!size||i!==values.length)throw Error('LUT thiếu dữ liệu màu.')
  return {size,values}
 }
 // Blend with the identity grid. FFmpeg and Canvas use trilinear interpolation.
 function serialize({size,values},mix=1){
  const n=size-1,rows=['LUT_3D_SIZE '+size]
  let i=0
  for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){
   rows.push([r,g,b].map(x=>String(values[i++]*mix+x/n*(1-mix))).join(' '))
  }
  return rows.join('\n')+'\n'
 }
 function apply(data,cube,mix){
  const n=cube.size,s=n*3,z=s*n,v=cube.values
  if(!cube.lattice){
   cube.lattice=Array.from({length:256},(_,i)=>{const t=i*(n-1)/255,k=Math.min(n-2,Math.floor(t));return {k,f:t-k}})
  }
  const grid=cube.lattice
  for(let i=0;i<data.length;i+=4){
   const r=grid[data[i]],g=grid[data[i+1]],b=grid[data[i+2]]
   const x=r.f,y=g.f,t=b.f,xy=(1-x)*(1-y),xY=(1-x)*y,Xy=x*(1-y),XY=x*y
   let a=3*r.k+s*g.k+z*b.k
   for(let j=0;j<3;j++,a++){
    const h=a+z
    const lo=v[a]*xy+v[a+3]*Xy+v[a+s]*xY+v[a+s+3]*XY
    const hi=v[h]*xy+v[h+3]*Xy+v[h+s]*xY+v[h+s+3]*XY
    data[i+j]=data[i+j]*(1-mix)+255*mix*(lo+(hi-lo)*t)
   }
  }
 }
 function paint(ctx,id,mix,w,h){
  const cube=cache.get(id)
  if(!cube||!mix)return
  const img=ctx.getImageData(0,0,w,h)
  apply(img.data,cube,mix)
  ctx.putImageData(img,0,0)
 }
 return {maxBytes,parse,valid,serialize,apply,cache,paint}
})
