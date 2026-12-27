'use strict'
const fs=require('node:fs'),path=require('node:path')
const FX=require('./public/fx')
const {short}=FX
function camera(m,dur,start,fps){
 const {edge,x,y}=FX.motion(m,0,dur,start,fps)
 const corner=(dim,delta,invert)=>"'"+dim+'*('+(invert?'1-':'')+'('+edge+')+('+delta+"))'"
 const L=corner('W',x,false),R=corner('W',x,true),T=corner('H',y,false),B=corner('H',y,true)
 return 'perspective=eval=frame:x0='+L+':y0='+T+':x1='+R+':y1='+T+':x2='+L+':y2='+B+':x3='+R+':y3='+B
}
function imageFilter(z,w,h){
 const {a,shift,grid,thick,sigma,cols,rows}=FX.specs(z,w,h)
 switch(z.id){
 case 'grain':return 'noise=alls='+Math.round(54*a)+':allf=t+u'
 case 'rgb':return 'format=gbrp,rgbashift=rh='+shift+':bh=-'+shift+',format=yuv420p'
 case 'sepia':{
  const keys=['rr','rg','rb','gr','gg','gb','br','bg','bb']
  return 'format=gbrp,colorchannelmixer='+keys.map((key,i)=>key+'='+short(FX.sepia[i]*a+(i%4?0:1-a))).join(':')+',format=yuv420p'
 }
 case 'blur':return 'gblur=sigma='+short(sigma)+':steps=2'
 case 'mosaic':return 'scale='+cols+':'+rows+':flags=area,scale='+w+':'+h+':flags=neighbor,setsar=1'
 case 'scan':return 'drawgrid=w=iw+2:h='+grid+':x=-1:t='+thick+':c=black@'+short(.83*a)
 default:throw Error('Hiệu ứng hình ảnh không hợp lệ.')
 }
}
function motionBlurGraph(inTag,outTag,z,w,h,i){
 const {mbRadius,angle}=FX.specs(z,w,h)
 const rad=angle*Math.PI/180,vx=Math.cos(rad),vy=Math.sin(rad)
 const taps=9,half=(taps-1)/2
 const padX=Math.ceil(Math.abs(vx)*mbRadius/2)*2
 const padY=Math.ceil(Math.abs(vy)*mbRadius/2)*2
 const pW=w+2*padX,pH=h+2*padY,pfx='mb'+i+'_'
 const out=[]
 const padChain=(padX||padY)
  ?'pad='+pW+':'+pH+':'+padX+':'+padY+':black,fillborders=left='+padX+':right='+padX+':top='+padY+':bottom='+padY+':mode=smear,'
  :''
 const splits=Array.from({length:taps},(_,k)=>'['+pfx+'s'+k+']').join('')
 out.push(inTag+padChain+'split='+taps+splits)
 const crops=[]
 for(let k=0;k<taps;k++){
  const u=(k-half)/half
  const cx=Math.max(0,Math.min(2*padX,Math.round(padX+u*vx*mbRadius)))
  const cy=Math.max(0,Math.min(2*padY,Math.round(padY+u*vy*mbRadius)))
  const tag='['+pfx+'c'+k+']'
  out.push('['+pfx+'s'+k+']crop='+w+':'+h+':'+cx+':'+cy+tag)
  crops.push(tag)
 }
 out.push(crops.join('')+'mix=inputs='+taps+":weights='1 2 3 4 4 4 3 2 1'"+outTag)
 return out
}
function chain({clip,i,w,h,fps,dir,start,filters,base,fade}){
 const f=clip.fx,pre=base+(f.move?.power?','+camera(f.move,clip.dur,start,fps):'')
 let head
 if(f.image?.power&&f.image.id==='motionblur'){
  filters.push(pre+'[mb'+i+'_in]')
  filters.push(...motionBlurGraph('[mb'+i+'_in]','[mb'+i+'_out]',f.image,w,h,i))
  head='[mb'+i+'_out]null'
 }else{
  head=pre+(f.image?.power?','+imageFilter(f.image,w,h):'')
 }
 const end=fade+'[v'+i+']'
 if(!f.light?.power){filters.push(head+end);return}
 const {width,height,bytes}=FX.atlas(f.light.id)
 const name='light'+i+'.pam',data=Buffer.from(bytes)
 for(let k=3;k<data.length;k+=4)data[k]=Math.round(data[k]*f.light.power/100)
 const header='P7\nWIDTH '+width+'\nHEIGHT '+height+'\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n'
 fs.writeFileSync(path.join(dir,name),Buffer.concat([Buffer.from(header),data]))
 const fixed=f.light.id==='vignette'
 const pixelWidth=fixed?w:Math.round(w*.75)*2
 const shift=fixed?'0':"'(W-w)*(0.5+0.46*sin(1.12*t-0.6))'"
 filters.push(head+'[raw'+i+']',
  'movie='+name+':dec_threads=1,scale='+pixelWidth+':'+h+':flags=bilinear,setsar=1,format=yuva420p[glow'+i+']',
  '[raw'+i+'][glow'+i+']overlay=x='+shift+':y=0:eof_action=repeat:repeatlast=1:format=yuv420,setsar=1'+end)
}
module.exports={chain,clean:FX.clean}
