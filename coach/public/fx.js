'use strict'
// Shared definitions for interactive playback and the local FFmpeg renderer.
// Projects store only validated names and numeric settings, never expressions.
const FX = (() => {
 const groups={move:'Chuyển động',image:'Chất ảnh',light:'Ánh sáng'}
 const items={
  move:[
   ['in','Tiến gần','Phóng dần từ đầu tới cuối đoạn, làm nổi bật chủ thể.'],
   ['out','Lùi xa','Mở từ cận cảnh rồi dần để lộ không gian xung quanh.'],
   ['left','Lướt trái','Di chuyển khung hình sang trái, phù hợp với phong cảnh.'],
   ['right','Lướt phải','Di chuyển khung hình sang phải để hé lộ cảnh bên cạnh.'],
   ['pulse','Nhún nhịp','Phóng theo nhịp. Chọn Dò nhịp để khớp với nhạc nền.'],
   ['shake','Rung máy','Rung nhẹ theo hai trục. Dùng mức thấp để tạo cảm giác cầm tay.']
  ],
  image:[
   ['grain','Hạt phim','Phủ hạt chuyển động kiểu phim nhựa.'],
   ['rgb','Tách RGB','Tách viền đỏ và xanh theo chiều ngang.'],
   ['scan','TV cũ','Sọc ngang gợi màn hình ti vi đèn hình.'],
   ['sepia','Ảnh nâu','Nhuộm sắc nâu ấm kiểu ảnh xưa.'],
   ['mosaic','Ô vuông','Chia hình thành các ô lớn kiểu pixel art.'],
   ['blur','Mờ mềm','Làm mờ hình, giữ tiêu đề và phụ đề rõ nét.'],
   ['motionblur','Mờ chuyển động','Làm mờ kéo vệt theo góc chuyển động (0°–360°).']
  ],
  light:[
   ['sun','Nắng xiên','Tia sáng ấm xuyên từ góc trên khung hình.'],
   ['burn','Cháy phim','Quầng cam đỏ trượt qua mép khung hình.'],
   ['neon','Neon','Sắc hồng và xanh di chuyển ở hai phía.'],
   ['bokeh','Bokeh','Những đốm sáng mờ trôi ngang nền.'],
   ['prism','Lăng kính','Vệt cầu vồng nhẹ như ánh sáng khúc xạ.'],
   ['vignette','Tối góc','Hạ sáng mép ngoài để hướng mắt về giữa khung hình.']
  ]
 }
 const combos=[
  ['sunset','Giờ vàng',['in',56],['grain',28],['sun',72]],
  ['tape','Băng VHS',['shake',23],['scan',73],['burn',49]],
  ['night','Phố đêm',['pulse',60],['rgb',57],['neon',75]],
  ['dream','Mơ màng',['out',45],['sepia',32],['bokeh',80]],
  ['action','Hành động',['in',62],['motionblur',55],['vignette',52]]
 ]
 const keys=Object.keys(groups)
 const unit=x=>Math.min(1,Math.max(0,x))
 const clamp=(v,min,max,def)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):def
 function clean(o){
  const fx={}
  for(const group of keys){
   const v=o?.[group]
   if(!v||!items[group].some(([id])=>id===v.id))continue
   fx[group]={id:v.id,power:Math.round(clamp(v.power,0,100,60))}
   if(v.id==='pulse')Object.assign(fx[group],{bpm:Math.round(clamp(v.bpm,40,220,120)),offset:clamp(v.offset,0,2,0),sync:!!v.sync})
   if(v.id==='motionblur')fx[group].angle=Math.round(((clamp(v.angle,-360,720,0)%360)+360)%360)
  }
  return fx
 }
 const preset=name=>{
  const p=combos.find(c=>c[0]===name)
  return p?clean(Object.fromEntries(keys.map((k,i)=>[k,{id:p[i+2][0],power:p[i+2][1]}]))):{}
 }
 const short=n=>Number(n.toFixed(7))
 // Return source insets and offsets either as numbers or as FFmpeg expressions.
 function motion(m,t,dur,start=0,fps=0){
  const a=m?.power/100
  if(!a)return {edge:0,x:0,y:0}
  const e=short(.145*a),span=Math.max(.01,dur)
  const p=fps?'(in/'+Math.max(1,Math.round(span*fps)-1)+')':unit(t/span)
  const clock=fps?'(in/'+fps+')':t
  const ease=fps?'(0.5-0.5*cos(PI*'+p+'))':.5-.5*Math.cos(Math.PI*p)
  let edge=0,x=0,y=0
  if(m.id==='in'||m.id==='out'){
   const into=m.id==='in'
   edge=fps?e+'*'+(into?ease:'(1-'+ease+')'):e*(into?ease:1-ease)
  }else if(m.id==='left'||m.id==='right'){
   const side=m.id==='left'?-1:1
   edge=e;x=fps?short(side*e)+'*(2*'+ease+'-1)':side*e*(2*ease-1)
  }else if(m.id==='pulse'){
   const phase=short((m.sync?start:0)-m.offset),rate=short(Math.PI*2*m.bpm/60),max=short(.092*a)
   edge=fps?max+'*pow(0.5+0.5*cos(('+clock+'+('+phase+'))*'+rate+'),3)':max*(.5+.5*Math.cos((clock+phase)*rate))**3
  }else if(m.id==='shake'){
   edge=short(.052*a)
   const wave=(u,v)=>fps?edge+'*(0.6*sin('+u+'*'+clock+')+0.38*sin('+v+'*'+clock+'))':edge*(.6*Math.sin(u*clock)+.38*Math.sin(v*clock))
   x=wave(19,43);y=wave(25,37)
  }
  return {edge,x,y}
 }
 const sepia=[.393,.769,.189,.349,.686,.168,.272,.534,.131]
 function specs(z,w,h){
  const a=z?.power/100||0,s=Math.min(w,h),cells=Math.round(12+110*(1-a)**2)
  return {a,shift:Math.max(1,Math.round(w*.021*a)),sigma:Math.max(.3,s*.019*a),
   mbRadius:Math.max(2,Math.round(s*.055*a)),angle:Number.isFinite(z?.angle)?z.angle:0,
   grid:Math.max(3,Math.round(s/110)),thick:Math.max(1,Math.round(s/380)),
   cols:Math.max(4,Math.round(w/s*cells)),rows:Math.max(4,Math.round(h/s*cells))}
 }
 // Procedural overlay atlas. Identical bytes are used by Canvas and FFmpeg.
 const cache=new Map()
 function atlas(id){
  if(cache.has(id))return cache.get(id)
  const width=384,height=192,bytes=new Uint8ClampedArray(width*height*4)
  let seed=531
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const orbs=Array.from({length:30},()=>[rnd(),rnd(),.019+.088*rnd(),.22+.47*rnd(),rnd()>.45])
  const gauss=(v,r)=>Math.exp(-v*v/(r*r))
  for(let j=0,i=0;j<height;j++)for(let k=0;k<width;k++,i+=4){
   const x=k/(width-1),y=j/(height-1)
   let r=255,g=196,b=115,a=0
   if(id==='vignette'){
    r=g=b=0;a=.94*unit((Math.hypot(x-.5,y-.5)-.21)/.5)**1.75
   }else if(id==='sun'){
    const d=x-.38*y
    r=255;g=224;b=149
    a=(.88*gauss(d-.15,.21)+.41*gauss(d-.47,.055)+.36*gauss(d-.56,.023)+.14*gauss(d-.64,.008))*(1-.7*y)+.11*(1-y)
   }else if(id==='burn'){
    const d=x-.07*Math.sin(3*y)
    r=255;g=55+148*gauss(d-.163,.088);b=22+65*gauss(d-.17,.035)
    a=.9*gauss(d-.143,.17)+.41*gauss(d-.21,.034)+.42*gauss(x-.86,.08)*y
   }else if(id==='neon'){
    const p=gauss(x-.13,.22)*(.56+.43*Math.cos(3*y)),q=gauss(x-.86,.24)*(.46+.5*Math.sin(2.3*y))
    const m=p/(p+q+.00001);r=48+207*m;g=196-164*m;b=255-52*m;a=p+q
   }else if(id==='bokeh'){
    for(const [cx,cy,rad,intensity,cool] of orbs){
     const d=((cx-x)*1.8)**2+(cy-y)**2
     if(d>rad*rad*3)continue
     const u=Math.sqrt(d)/rad
     const v=intensity*(.67*unit((1.1-u)*4)+.42*gauss(u-.83,.16)+.12*gauss(u,.96))
     if(v>a){r=cool?142:255;g=cool?220:206;b=cool?255:142}
     a+=v
    }
   }else if(id==='prism'){
    const d=x+.43*y-.92
    r=42+210*gauss(d-.09,.066);g=65+190*gauss(d,.062);b=70+182*gauss(d+.089,.07)
    a=.68*gauss(d,.115)+.38*gauss(d-.205,.028)
   }
   bytes[i]=r;bytes[i+1]=g;bytes[i+2]=b;bytes[i+3]=255*unit(a)
  }
  const val={width,height,bytes};cache.set(id,val);return val
 }
 return {keys,items,groups,combos,preset,clean,motion,specs,sepia,atlas,short}
})()
if(typeof module!=='undefined')module.exports=FX
