'use strict'
const Cuts=require('./public/cuts')
const Motion=require('./public/motion')
const fs=require('node:fs'),path=require('node:path')
const sec=x=>Number(x.toFixed(7))
function schedule(project,clips,fps){
 let frames=0
 for(const [i,c] of clips.entries()){
  const choice=project.clips[i].enter
  const join=Cuts.timing(clips[i-1]?.dur,c.dur,choice,fps)
  c.overlap=join.overlap
  c.blend=join.duration
  c.before=join.before
  c.padEnd=join.after-join.overlap
  c.transition=c.blend?choice.type:'none'
  frames-=Math.round(c.overlap*fps)
  c.at=frames/fps
  frames+=c.frames
 }
 return frames/fps
}
function combine(filters,clips,parts,fps){
 if(!clips.some(c=>c.blend)){
  filters.push(parts+'concat=n='+clips.length+':v=1:a=1[v][voice]')
  return
 }
 // concat uses AV_TIME_BASE and xfade requires identical constant frame rates.
 // Reset to the output clock at every node, including after a hard cut.
 const stamp='fps='+fps+',settb=1/'+fps+',setpts=N,setsar=1,format=yuv444p'
 filters.push('[v0]'+stamp+'[base0]')
 let sound='a0'
 for(let i=1;i<clips.length;i++){
  const c=clips[i],prev='[base'+(i-1)+']',next='[next'+i+']'
  const pad=c.before?'tpad=start_mode=clone:start='+Math.round(c.before*fps)+',':''
  filters.push('[v'+i+']'+pad+stamp+next)
  let left=prev
  if(c.padEnd){
   left='[padded'+i+']'
   filters.push(prev+'tpad=stop_mode=clone:stop='+Math.round(c.padEnd*fps)+','+stamp+left)
  }
  const video=c.blend?'xfade=transition='+c.transition+':duration='+sec(c.blend)+':offset='+sec(c.at-c.before):'concat=n=2:v=1:a=0'
  const audio=c.overlap?'acrossfade=ns='+Math.round(c.overlap*48000)+':c1=tri:c2=tri':'concat=n=2:v=0:a=1'
  const until=Math.round((c.at+c.dur)*fps)
  const tail=i===clips.length-1?'format=yuv420p[v]':'null[base'+i+']'
  filters.push(left+next+video+','+stamp+',tpad=stop_mode=clone:stop=2,trim=end_frame='+until+','+tail)
  filters.push('['+sound+'][a'+i+']'+audio+',asetpts=N/SR/TB[ax'+i+']')
  sound='ax'+i
 }
 filters.push('['+sound+']anull[voice]')
}
function combineMasks(filters,clips,fps){
 if(!clips.some(c=>c.blend)){
  if(clips.length===1)filters.push('[m0]null[vmask]')
  else filters.push(clips.map((_,i)=>'[m'+i+']').join('')+'concat=n='+clips.length+':v=1:a=0[vmask]')
  return
 }
 const stamp='fps='+fps+',settb=1/'+fps+',setpts=N,setsar=1,format=yuv444p'
 filters.push('[m0]'+stamp+'[mbase0]')
 for(let i=1;i<clips.length;i++){
  const c=clips[i],prev='[mbase'+(i-1)+']',next='[mnext'+i+']'
  const pad=c.before?'tpad=start_mode=clone:start='+Math.round(c.before*fps)+',':''
  filters.push('[m'+i+']'+pad+stamp+next)
  let left=prev
  if(c.padEnd){
   left='[mpadded'+i+']'
   filters.push(prev+'tpad=stop_mode=clone:stop='+Math.round(c.padEnd*fps)+','+stamp+left)
  }
  const video=c.blend?'xfade=transition='+c.transition+':duration='+sec(c.blend)+':offset='+sec(c.at-c.before):'concat=n=2:v=1:a=0'
  const until=Math.round((c.at+c.dur)*fps)
  const tail=i===clips.length-1?'format=yuv420p[vmask]':'null[mbase'+i+']'
  filters.push(left+next+video+','+stamp+',tpad=stop_mode=clone:stop=2,trim=end_frame='+until+','+tail)
 }
}
// Write FFmpeg expressions from finite, bounded values only. A sum of clamped
// segments avoids deeply nested if() expressions on longer curves.
const fixed=x=>Number(x).toFixed(8)
function expression(keys,prop,ease,t){
 const num=keys.length>32?x=>String(Number(Number(x).toFixed(6))):fixed
 let out=num(keys[0][prop])
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],b=keys[i],delta=b[prop]-a[prop]
  if(Math.abs(delta)<1e-8)continue
  const progress='clip((('+t+')-'+num(a.t)+')/'+num(b.t-a.t)+',0,1)'
  const factor=ease==='hold'?'gte(('+t+')+0.00000001,'+num(b.t)+')':ease==='smooth'?'(0.5-0.5*cos(PI*'+progress+'))':progress
  out+='+('+num(delta)+')*'+factor
 }
 return '('+out+')'
}
function animate({p,f,from,offset,frames,fps,w,h,dir,args,filters,index,video,tag}){
 const raw=Motion.clean(p),keys=raw.length?raw:[Motion.pose(p)]
 const changes=k=>keys.some(a=>a[k]!==keys[0][k])
 const maxSize=Math.max(...keys.map(a=>a.size))
 const {w:W,h:H}=Cuts.box({size:maxSize},f,w,h)
 const clock=fixed(from)+'+t',global=fixed(from)+'+t-'+fixed(offset)
 const expr=(k,t)=>expression(keys,k,p.ease,t)
 const base='['+index+':'+f.index+']setpts=PTS-STARTPTS,fps='+fps+',tpad=stop_mode=clone:stop_duration=1,trim=end_frame='+frames+',setpts=N/('+fps+'*TB),scale='+W+':'+H+':flags=lanczos,setsar=1,format=yuva420p'
 let line=base,extra=0
 const shape=Motion.mask(p,W,H)
 if(shape||changes('alpha')){
  filters.push(base+'['+tag+'src]')
  let matte='['+tag+'matte]'
  if(shape){
   const filename=tag+'.gray'
   fs.writeFileSync(path.join(dir,filename),shape)
   args.push('-f','rawvideo','-pixel_format','gray','-video_size',W+'x'+H,'-framerate',String(fps),'-i',filename)
   matte='['+(index+1)+':v]'
   extra++
  }
  if(changes('alpha')){
   const opacity='['+tag+'opacity]'
   filters.push("nullsrc=s=2x2:r="+fps+",trim=end_frame="+frames+",format=gray,geq=lum='255*"+expr('alpha',fixed(from)+'+T')+"',scale="+W+":"+H+":flags=neighbor,format=gray"+opacity)
   if(shape){
    filters.push(opacity+matte+'blend=all_mode=multiply:eof_action=repeat['+tag+'mask]')
    matte='['+tag+'mask]'
   }else matte=opacity
  }
  line='['+tag+'src]'+matte+'alphamerge=eof_action=repeat:repeatlast=1'
 }
 if(!changes('alpha')&&keys[0].alpha<1)line+=',colorchannelmixer=aa='+fixed(keys[0].alpha)
 if(changes('size')){
  const fit=Math.min(w/f.width,h/f.height),size=expr('size',clock)
  const scale=n=>'max(2,2*round('+fixed(n*fit/2)+'*'+size+'))'
  line+=",scale=w='"+scale(f.width)+"':h='"+scale(f.height)+"':eval=frame:flags=bilinear,setsar=1"
 }
 filters.push(line+',format=yuva420p,setpts=PTS+'+sec(offset)+'/TB['+tag+']')
 const x=expr('x',global),y=expr('y',global)
 const spanEn="gte(t,"+sec(offset-1e-7)+")*lt(t,"+sec(offset+frames/fps-1e-7)+")"
 const blendMode=Motion.blendIds.includes(p.blend)&&p.blend!=='normal'?p.blend:''
 if(!blendMode){
  filters.push('['+video+']['+tag+"]overlay=x='round((main_w-overlay_w)*"+x+")':y='round((main_h-overlay_h)*"+y+")':eval=frame:eof_action=pass:repeatlast=0:enable='"+spanEn+"'["+tag+'out]')
 }else{
  // Full-canvas RGB blend preserving animated x/y/size, mask feather, alpha & active window.
  const swap=blendMode==='dodge'||blendMode==='burn'
  const pair=swap?'['+tag+'topRgb]['+tag+'bgRgb]':'['+tag+'bgRgb]['+tag+'topRgb]'
  filters.push('['+video+']split=3['+tag+'bg0]['+tag+'bg1]['+tag+'bg2]')
  filters.push('['+tag+'bg0]format=rgba,colorchannelmixer=rr=0:gg=0:bb=0:aa=0['+tag+'zero]')
  filters.push('['+tag+'zero]['+tag+"]overlay=x='round((main_w-overlay_w)*"+x+")':y='round((main_h-overlay_h)*"+y+")':eval=frame:eof_action=pass:repeatlast=0:format=rgb:enable='"+spanEn+"',split=2["+tag+'fgA]['+tag+'fgB]')
  filters.push('['+tag+'fgA]format=gbrp['+tag+'topRgb]')
  filters.push('['+tag+'fgB]alphaextract,format=gray['+tag+'topA]')
  filters.push('['+tag+'bg1]format=gbrp['+tag+'bgRgb]')
  filters.push(pair+'blend=all_mode='+blendMode+':shortest=1['+tag+'bldRgb]')
  filters.push('['+tag+'bldRgb]['+tag+'topA]alphamerge['+tag+'bldRgba]')
  filters.push('['+tag+'bg2]['+tag+"bldRgba]overlay=0:0:eof_action=pass:format=yuv420:enable='"+spanEn+"'["+tag+'out]')
 }
 return extra
}
function overlay({filters,args,project,get,total,fps,w,h,start,secure,dir,videoIn='v'}){
 const list=project.overlays||[]
 if(!Array.isArray(list)||list.length>Cuts.limit)throw Error('Tối đa '+Cuts.limit+' lớp phủ.')
 let video=videoIn,audio=project.music?.id&&get(project.music.id).audio?'mix':'voice',used=0,extra=0
 for(const p of list){
  if(p.hidden||p.at>=total)continue
  const f=get(p.id)
  if(!f.video)throw Error('Lớp phủ cần ảnh hoặc video.')
  const offset=Math.round(Cuts.bound(p.at,0,total,0)*fps)/fps
  const from=Cuts.bound(p.from,0,f.duration,0)
  const d=Math.min(total-offset,f.duration-from,Cuts.bound(p.length,0,total,total))
  const frames=Math.round(d*fps)
  if(frames<1)continue
  const {volume}=Cuts.box(p,f,w,h)
  const index=start+used+extra,tag='pip'+used
  args.push(...secure,'-threads','1','-ss',''+sec(from),'-t',''+sec(d),'-i',f.path)
  extra+=animate({p,f,from,offset,frames,fps,w,h,dir,args,filters,index,video,tag})
  video=tag+'out'
  if(volume>0&&f.audio){
   filters.push('['+index+':a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume='+volume+',atrim=duration='+sec(frames/fps)+',adelay='+Math.round(offset*48000)+'S:all=1['+tag+'sound]')
   filters.push('['+audio+']['+tag+'sound]amix=inputs=2:duration=first:normalize=0:dropout_transition=0['+tag+'mix]')
   audio=tag+'mix'
  }
  used++
 }
 return {video:'['+video+']',audio:'['+audio+']'}
}
module.exports={combine,combineMasks,schedule,overlay}
