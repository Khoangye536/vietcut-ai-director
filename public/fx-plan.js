'use strict'
;(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./effects'))
 else root.VietCutPlan=make(root.VietCutFX)
})(typeof globalThis!=='undefined'?globalThis:this,function(FX){
 const seconds=c=>(c.end-c.start)/(c.speed||1)
 const groups={fx:'Hiệu ứng',trans:'Chuyển cảnh',anim:'Chuyển động',mask:'Mặt nạ',look:'Bộ lọc',lut:'LUT màu',style:'Kiểu chữ',shape:'Dáng chữ',sfx:'Âm thanh',afx:'Giọng nói'}
 function catalog(luts=[]){
  const entries={fx:FX.EFFECTS,trans:FX.TRANSITIONS,anim:FX.ANIMATIONS,mask:FX.MASKS,look:FX.LOOKS,
   lut:[{id:'none',name:'Gỡ LUT'},...luts],style:FX.TEXT_STYLES,shape:FX.TEXT_SHAPES,sfx:FX.SFX_PRESETS,afx:FX.AUDIO_FX}
  return Object.entries(entries).flatMap(([kind,rows])=>rows.map(x=>({...x,kind,key:kind+'/'+x.id})))
 }
 function plan(base,target,entry,opt={}){
  const {kind,id}=entry,{layer,index,pos}=target
  const primary=layer==='overlay'?false:true
  const proj=structuredClone(base),main=proj.clips,side=proj.overlays
  if(!main.length)throw Error('Thêm video vào V1 trước khi thử hiệu ứng.')
  const start=FX.computeTimeline(main).items
  const active=Math.max(0,start.findLastIndex(x=>x.start<=pos))
  let idx=layer==='video'||layer==='overlay'?index:active
  const change=kind==='trans',text=kind==='style'||kind==='shape'
  const audio=kind==='afx'&&layer==='audio'
  if(change){
   if(!primary||main.length<2)throw Error('Hãy chọn điểm nối giữa hai video trên V1.')
   idx=Math.min(idx,main.length-2)
  }
  const clip=primary?main[idx]:side[idx]
  if(!clip)throw Error('Hãy chọn lại đoạn video.')
  let dest=primary?'video':'overlay',pick=idx
  let label=primary?'V1 · Đoạn '+(idx+1):'Video phụ · '+(idx+1)
  let action='Áp dụng',detail='',begin=primary?start[idx].start:clip.at,span=seconds(clip)
  if(kind==='fx'){
   let stack=FX.normalizeFxStack(clip)
   const prev=stack.find(x=>x.id===id)
   if(id==='none')stack=[]
   else if(opt.remove){stack=stack.filter(x=>x.id!==id);action='Gỡ hiệu ứng'}
   else{
    if(!prev&&stack.length>=4)throw Error('Đã đủ 4 hiệu ứng. Gỡ bớt một lớp trước khi thêm.')
    const item={id,intensity:opt.intensity??prev?.intensity??entry.defIntensity,speed:opt.speed??prev?.speed??entry.defSpeed}
    if(prev)Object.assign(prev,item)
    else stack.push(item)
   }
   const last=stack.at(-1)
   Object.assign(clip,{fxStack:stack,fx:last?.id||'none',fxIntensity:last?.intensity??.65,fxSpeed:last?.speed??1})
   detail=stack.length+'/4 hiệu ứng'
  }else if(kind==='look'){
   for(const k of ['light','contrast','sat','temp','tint'])clip[k]=entry[k]
  }else if(kind==='anim')Object.assign(clip,{anim:id,animDur:opt.dur??entry.defDur})
  else if(kind==='mask')Object.assign(clip,{mask:id,maskSize:opt.size??.94})
  else if(kind==='lut')Object.assign(clip,{lutId:id==='none'?'':id,lutMix:opt.mix??1})
  else if(change){
   for(let i=0;i<main.length-1;i++)if(i===idx||opt.all)Object.assign(main[i],{trans:id,transDur:opt.dur??entry.defDur})
   label=opt.all?'Tất cả '+(main.length-1)+' điểm nối':'V1 · Đoạn '+(idx+1)+' → '+(idx+2)
  }else if(text){
   dest='text';pick=layer==='text'?index:proj.titles.length
   if(!proj.titles[pick]){
    if(pick>=400)throw Error('Đã đạt 400 dòng chữ.')
    const a=Math.max(0,Math.min(pos,FX.computeTimeline(main).total-.4))
    proj.titles.push(FX.normalizeTitle({text:'Tiêu đề nổi bật',start:a,end:Math.min(a+3,FX.computeTimeline(main).total),style:'stroke',size:7,x:50,y:72,inAnim:'pop',outAnim:'fade'}))
   }
   const t=proj.titles[pick]
   if(kind==='style')Object.assign(t,{style:id,box:id==='box',accent:entry.defAccent})
   else{t.shape=id;t.curve=t.curve||60;if(id==='circle')t.y=50;else if(id==='arcUp'&&layer!=='text')t.y=30}
   begin=t.start;span=t.end-t.start;label='Chữ · '+t.text.slice(0,32)
  }else if(kind==='sfx'){
   if(proj.audios.length>=40)throw Error('Đã đủ 40 đoạn âm thanh.')
   begin=Math.max(0,Math.min(pos,FX.computeTimeline(main).total-.05));span=entry.duration
   dest='audio';pick=proj.audios.length;label='Chèn tại '+begin.toFixed(2)+' s';action='Chèn âm thanh'
   proj.audios.push({id,name:entry.name,at:begin,start:0,end:span,speed:1,volume:.85,afx:'none',loop:false,fadeIn:0,fadeOut:0})
  }else if(kind==='afx'){
   if(audio){
    const a=proj.audios[index];a.afx=id;dest='audio';pick=index
    begin=a.at;span=seconds(a);label='Âm thanh · '+a.name
   }else{clip.afx=id;label+=' · Tiếng gốc'}
  }
  const layout=FX.computeTimeline(main),item=layout.items[idx]
  let from=begin,to=Math.min(layout.total,begin+span)
  if(change){
   const seam=layout.items[idx+1].start
   from=Math.max(item.start,seam-.95)
   to=Math.min(layout.items[idx+1].end,item.end+.95)
   detail=(item.overlap?item.overlap.toFixed(2)+' s chồng cảnh':'Cắt thẳng')+' · Tổng '+layout.total.toFixed(2)+' s'
  }else{
   if(!text&&!['anim','afx','sfx'].includes(kind))from=Math.max(begin,Math.min(pos-.35,to-2.8))
   to=Math.min(to,from+3.5)
  }
  if(!(to>from))throw Error('Đoạn chọn nằm ngoài thời lượng của V1.')
  return {proj,dest,pick,idx,from,to,label,action,detail,layout,clip}
 }
 return {catalog,groups,plan}
})
