'use strict'
const R=require('./public/retime')
const n=v=>Number(v).toFixed(10)
function setup(c,start,end,speed,fps){
 const timing={start,end,speed,ramp:R.ramp(c),camera:R.camera(c),camEase:['smooth','hold'].includes(c.camEase)?c.camEase:'linear',...R.pose(c)}
 const frames=Math.max(1,Math.round(R.duration(timing)*fps))
 return {...timing,frames,dur:frames/fps}
}
function video(c){
 if(!c.ramp.length)return 'setpts=(PTS-STARTPTS)/'+c.speed
 const segments=R.spans(c).map(s=>{
  const x='clip(PTS*TB-'+n(s.x-c.start)+',0,'+n(s.y-s.x)+')'
  return Math.abs(s.v-s.end)<1e-8?x+'/'+n(s.v):'log(1+('+n(s.m/s.v)+')*'+x+')/('+n(s.m)+')'
 })
 return "settb=AVTB,setpts=PTS-STARTPTS,setpts='("+segments.join('+')+")/TB'"
}
// Use source windows with exact output sample budgets, not a single tempo
// filter with repeated asynchronous changes. Extra source at each seam lets
// atempo finish its analysis. Blend the last 8 ms into the next window.
function audio(c,i,filters){
 const head='['+i+':a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
 const end=',volume='+c.volume+',apad'
 if(!c.ramp.length)return head+',atempo='+c.speed+end
 const spans=R.spans(c),factor=48000,points=[c.start],out=[0]
 const weight=s=>Math.sqrt((s.y-s.x)*Math.abs(s.v-s.end))/Math.min(s.v,s.end)
 const sum=spans.reduce((a,s)=>a+weight(s),0)
 for(const s of spans){
  const pieces=Math.max(1,Math.min(Math.ceil(weight(s)*5),Math.max(1,Math.floor(70*weight(s)/(sum||1))),Math.floor(s.length/.12)))
  for(let j=1;j<=pieces;j++){
   const x=s.x+(s.y-s.x)*j/pieces
   const sample=Math.round(R.elapsed(c,x)*factor)
   if(sample-out.at(-1)<2400)continue
   points.push(x);out.push(sample)
  }
 }
 if(points.length<2)return head+',atempo='+n((c.end-c.start)/c.dur)+end
 const count=points.length-1
 points[count]=c.end
 out[count]=Math.round(c.dur*factor)
 const tag='tempo'+i+'_',input=k=>'['+tag+'in'+k+']'
 filters.push(head+',asplit='+count+Array.from({length:count},(_,k)=>input(k)).join(''))
 let prev=''
 for(let k=0;k<count;k++){
  const a=points[k],b=points[k+1],len=out[k+1]-out[k]
  const speed=Math.max(.5,Math.min(2,(b-a)/(R.elapsed(c,b)-R.elapsed(c,a))))
  const chunk='['+tag+'chunk'+k+']',join='['+tag+'join'+k+']'
  filters.push(input(k)+'atrim=start_sample='+Math.round((a-c.start)*factor)+':end_sample='+Math.round((b-c.start+.12)*factor)+',asetpts=PTS-STARTPTS,atempo='+n(speed)+',apad,atrim=end_sample='+(len+(k<count-1?384:0))+',asetpts=N/SR/TB'+chunk)
  if(prev)filters.push(prev+chunk+'acrossfade=ns=384:c1=tri:c2=tri'+join)
  prev=k?join:chunk
 }
 return prev+'anull'+end
}
function keyed(c){return !!c.camera.length||c.panX!==.5||c.panY!==.5||Math.abs(c.ox||0)>1e-6||Math.abs(c.oy||0)>1e-6||c.zoom<1-1e-6||c.zoom>2+1e-6}
const isFree=c=>R.isFree(c)
function curveOf(c,keys,prop,timeVar){
 let result=n(keys[0][prop])
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],b=keys[i],d=b[prop]-a[prop]
  if(Math.abs(d)<1e-9)continue
  const q='clip(('+timeVar+'-('+n(a.t)+'))/'+n(b.t-a.t)+',0,1)'
  const p=c.camEase==='hold'?'gte('+timeVar+'+0.00000001,'+n(b.t)+')':c.camEase==='smooth'?'(0.5-0.5*cos(PI*'+q+'))':q
  result+='+('+n(d)+')*'+p
 }
 return '('+result+')'
}
function camera(c,fps){
 if(!keyed(c)||isFree(c))return ''
 const keys=R.onClock(c)
 if(!keys.length)keys.push({...R.pose(c),t:0})
 const tVar='in/'+fps
 const z=curveOf(c,keys,'zoom',tVar),x=curveOf(c,keys,'panX',tVar),y=curveOf(c,keys,'panY',tVar)
 const corner=(dim,pan,right)=>"'"+dim+'*(('+pan+'*('+z+'-1)'+(right?'+1':'')+')/'+z+")'"
 const l=corner('W',x,false),r=corner('W',x,true),t=corner('H',y,false),b=corner('H',y,true)
 return ',perspective=eval=frame:x0='+l+':x1='+r+':x2='+l+':x3='+r+':y0='+t+':y1='+t+':y2='+b+':y3='+b
}
// Free V1 translation (ox,oy) and zoom (0.2..3.0) composited onto a black w x h export frame.
function freeTransform({c,tag,w,h,fps,filters,srcChain}){
 const keys=R.onClock(c)
 if(!keys.length)keys.push({...R.pose(c),t:0})
 const zChanges=keys.some(k=>Math.abs(k.zoom-keys[0].zoom)>1e-6)
 const even=v=>Math.max(2,Math.round(v/2)*2)
 const z=curveOf(c,keys,'zoom','t'),px=curveOf(c,keys,'panX','t'),py=curveOf(c,keys,'panY','t')
 const ox=curveOf(c,keys,'ox','t'),oy=curveOf(c,keys,'oy','t')
 const tx='((0.5-'+px+')*max(0,'+z+'-1)+'+ox+')'
 const ty='((0.5-'+py+')*max(0,'+z+'-1)+'+oy+')'
 const scaled=zChanges
  ?"scale=w='max(2,2*round("+n(w/2)+'*'+z+"))':h='max(2,2*round("+n(h/2)+'*'+z+"))':eval=frame:flags=bilinear,setsar=1"
  :'scale='+even(w*keys[0].zoom)+':'+even(h*keys[0].zoom)+':flags=lanczos,setsar=1'
 filters.push(srcChain+','+scaled+'['+tag+'fg]')
 filters.push('color=black:s='+w+'x'+h+':r='+fps+':d='+Number(c.dur).toFixed(5)+',trim=end_frame='+c.frames+',setpts=N/('+fps+'*TB),format=yuv420p['+tag+'bg]')
 filters.push('['+tag+'bg]['+tag+'fg]overlay=x=\'round((main_w-overlay_w)/2+main_w*'+tx+')\':y=\'round((main_h-overlay_h)/2+main_h*'+ty+')\':eval=frame:shortest=1:format=yuv420['+tag+'out]')
 return '['+tag+'out]null'
}
module.exports={setup,video,audio,keyed,isFree,camera,freeTransform}
