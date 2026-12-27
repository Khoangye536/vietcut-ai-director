'use strict'
// Text effects inspector, live preview renderer, and preset/motion dialog.
const TextUI=(()=>{
 const hasBeats=()=>Array.isArray(P?.beats?.times)&&P.beats.times.length>0
 function hexRgba(hex,a){
  const h=/^#[0-9a-f]{6}$/i.test(hex||'')?hex:'#000000'
  const r=parseInt(h.slice(1,3),16),g=parseInt(h.slice(3,5),16),b=parseInt(h.slice(5,7),16)
  return 'rgba('+r+','+g+','+b+','+limit(a,0,1)+')'
 }
 function ensureFx(t){
  if(!TextFX.active(t))t.fx=TextFX.defaults(t)
  else t.fx=TextFX.clean(t.fx,t)
  return t.fx
 }
 function buildStyledHtml(t,tPos,fw,fh,beats,trackPose,idx=-1){
  const fx=TextFX.active(t)?TextFX.clean(t.fx,t):TextFX.defaults(t)
  const s=TextFX.sample(t,tPos,{w:fw,h:fh},beats,trackPose)
  if(!s.visible)return ''
  const st=fx.style,font=TextFX.fontOf(st.font)
  const scale=Math.min(fw,fh)/1080
  const ax=st.align==='left'?'0%':st.align==='right'?'-100%':'-50%'
  const origin=(st.align==='left'?'left':st.align==='right'?'right':'center')+' center'
  const transform='translate('+ax+',-50%) translate('+s.dx.toFixed(1)+'px,'+s.dy.toFixed(1)+'px) scale('+s.scaleX.toFixed(3)+','+s.scaleY.toFixed(3)+') rotate('+(-s.rot).toFixed(2)+'deg)'
  const css=[
   'left:'+(s.x/fw*100).toFixed(3)+'%',
   'top:'+(s.y/fh*100).toFixed(3)+'%',
   'transform-origin:'+origin,
   'transform:'+transform,
   'opacity:'+s.alpha.toFixed(3),
   'font-family:'+font.css,
   'font-size:'+t.size+'cqmin',
   'font-weight:'+(st.bold?700:400),
   'font-style:'+(st.italic?'italic':'normal'),
   'text-align:'+st.align,
   'color:'+(t.color||'#ffffff')
  ]
  if(s.blur>.1)css.push('filter:blur('+s.blur.toFixed(1)+'px)')
  if(st.box){
   css.push('background:'+hexRgba(st.boxColor,st.boxAlpha),'padding:.16em .28em','text-shadow:none')
  }else{
   if(st.outline>0){
    const w=Math.max(1,st.outline*scale*2)
    css.push('-webkit-text-stroke:'+w.toFixed(2)+'px '+st.outlineColor)
   }
   const shadows=[]
   if(st.glow){
    const g1=Math.max(4,10*scale),g2=Math.max(8,22*scale)
    shadows.push('0 0 '+g1.toFixed(1)+'px '+st.outlineColor,'0 0 '+g2.toFixed(1)+'px '+st.outlineColor)
   }
   if(st.shadow>0){
    const sh=Math.max(1,st.shadow*scale)
    shadows.push(sh.toFixed(1)+'px '+sh.toFixed(1)+'px '+(sh*.7).toFixed(1)+'px '+hexRgba(st.shadowColor,.75))
   }
   css.push('text-shadow:'+(shadows.length?shadows.join(','):'none'))
  }
  let inner=''
  if(s.karaoke){
   inner=s.karaoke.map(w=>'<b style="color:'+(w.done?st.karaokeColor:(t.color||'#ffffff'))+'">'+esc(w.text)+'</b>'+(w.newline?'\n':'')).join('')
  }else if(s.chars>=0){
   const chars=[...String(t.text||'').replace(/[\0\r]/g,'')]
   let vis='',hid='',shown=0
   for(const ch of chars){
    if(ch==='\n'){if(shown<s.chars)vis+='\n';else hid+='\n';continue}
    if(shown<s.chars)vis+=ch;else hid+=ch
    shown++
   }
   inner=esc(vis)+(hid?'<span class="tfHide">'+esc(hid)+'</span>':'')
  }else{
   inner=esc(t.text)
  }
  const attr=idx>=0?' data-tid="'+idx+'"':''
  return '<span class="tfItem"'+attr+' style="'+css.join(';')+'">'+inner+'</span>'
 }
 const personCache=new Map()
 let personReq=null,personTimer=0
 function updatePersonLayer(hasBehind){
  const img=$('#personLayer')
  if(!img)return
  const c=hasBehind&&P?.clips?.[current]
  if(!c||!F?.[c.id]?.video){img.hidden=true;return}
  img.style.objectFit=player.style.objectFit||c.fit||'cover'
  img.style.transform=player.style.transform||''
  img.style.filter=player.style.filter||''
  img.style.opacity=player.style.opacity||'1'
  const srcT=limit(Retime.source(c,pos-at(current)),c.start,Math.max(c.start,c.end-.001))
  const key=c.id+':'+Math.round(srcT*4)
  if(personCache.has(key)){
   const url=personCache.get(key)
   if(img.src!==url)img.src=url
   img.hidden=false
   return
  }
  if(playing||personReq===key)return
  clearTimeout(personTimer)
  personTimer=setTimeout(async()=>{
   if(personReq||playing)return
   personReq=key
   try{
    const {image}=await api('personFrame',{id:c.id,time:srcT})
    if(image){
     if(personCache.size>=20)personCache.delete(personCache.keys().next().value)
     personCache.set(key,image)
     render()
    }
   }catch{}finally{personReq=null}
  },80)
 }
 let drag=null,lastDragAt=0,snapGuides={x:false,y:false},rotLabel=null
 const busy=()=>!!drag||Date.now()-lastDragAt<140
 function itemHtml(t,idx,fw,fh){
  const trackPose=typeof Follow!=='undefined'&&t.track?Follow.sampleTrack(t.track,pos):null
  if(!TextFX.needsAss(t)){
   return '<span data-tid="'+idx+'" style="left:'+t.x+'%;top:'+t.y+'%;transform:translate(-'+t.x+'%,-'+t.y+'%);font-size:'+t.size+'cqmin;color:'+t.color+';'+(t.box?'background:#0009;box-shadow:0 0 0 .23em #0009;text-shadow:none':'')+'">'+esc(t.text)+'</span>'
  }
  return buildStyledHtml(t,pos,fw,fh,P.beats,trackPose,idx)
 }
 function syncInspectorSliders(t){
  for(const [k,val,unit] of [['x',round(t.x),''],['y',round(t.y),''],['size',round(t.size),''],['rot',TextFX.rotationOf(t),'°']]){
   const inp=$('#inspector input[data-key="'+k+'"]')
   if(!inp)continue
   inp.value=val
   inp.style.setProperty('--pct',((val-+inp.min)/(+inp.max-+inp.min)*100)+'%')
   if(inp.nextElementSibling)inp.nextElementSibling.textContent=val+unit
  }
 }
 function titleCenter(t,spanEl,fw,fh){
  const w=Math.max(24,spanEl.offsetWidth||40),h=Math.max(18,spanEl.offsetHeight||24)
  if(!TextFX.needsAss(t)){
   const x=t.x/100,y=t.y/100
   return {cx:x*fw+(0.5-x)*w,cy:y*fh+(0.5-y)*h,w,h,deg:0}
  }
  const fx=TextFX.active(t)?TextFX.clean(t.fx,t):TextFX.defaults(t)
  const trackPose=typeof Follow!=='undefined'&&t.track?Follow.sampleTrack(t.track,pos):null
  const s=TextFX.sample(t,pos,{w:fw,h:fh},P.beats,trackPose)
  const align=fx.style.align,deg=-s.rot,rad=deg*Math.PI/180
  const localDx=align==='left'?w/2:align==='right'?-w/2:0
  const sx=localDx*s.scaleX,cx=s.x+s.dx+sx*Math.cos(rad),cy=s.y+s.dy+sx*Math.sin(rad)
  return {cx,cy,w:w*s.scaleX,h:h*s.scaleY,deg}
 }
 function renderGizmo(fw,fh){
  const gz=$('#textGizmo')
  if(!gz)return
  const t=layer==='text'?P?.titles?.[selected]:null
  if(!t||playing||t.start>pos||t.end<=pos||$('#trackOverlay')){gz.hidden=true;gz.innerHTML='';return}
  const spanEl=$('#captions [data-tid="'+selected+'"]')||$('#captionsBehind [data-tid="'+selected+'"]')
  if(!spanEl){gz.hidden=true;gz.innerHTML='';return}
  const {cx,cy,w,h,deg}=titleCenter(t,spanEl,fw,fh)
  const padW=w+12,padH=h+8,flipTop=cy+padH/2+44>fh
  const stemStyle=flipTop?'top:auto;bottom:100%':''
  const rotStyle=flipTop?'top:auto;bottom:calc(100% + 22px);transform:translate(-50%,50%)':''
  const tipStyle=flipTop?'top:auto;bottom:calc(100% + 40px)':''
  gz.hidden=false
  gz.innerHTML=
   (snapGuides.x?'<div class="tfGuideX"></div>':'')+
   (snapGuides.y?'<div class="tfGuideY"></div>':'')+
   '<div class="tfGizmoBox" style="left:'+cx.toFixed(1)+'px;top:'+cy.toFixed(1)+'px;width:'+padW.toFixed(1)+'px;height:'+padH.toFixed(1)+'px;transform:translate(-50%,-50%) rotate('+deg.toFixed(2)+'deg)">'+
   '<b class="tfHandle" data-tcorner="nw" style="left:0;top:0" title="Kéo góc để đổi cỡ chữ"></b>'+
   '<b class="tfHandle" data-tcorner="ne" style="left:100%;top:0" title="Kéo góc để đổi cỡ chữ"></b>'+
   '<b class="tfHandle" data-tcorner="sw" style="left:0;top:100%" title="Kéo góc để đổi cỡ chữ"></b>'+
   '<b class="tfHandle" data-tcorner="se" style="left:100%;top:100%" title="Kéo góc để đổi cỡ chữ"></b>'+
   '<div class="tfRotStem" style="'+stemStyle+'"></div>'+
   '<div class="tfRotHandle" data-trot="1" style="'+rotStyle+'" title="Kéo để xoay chữ (giữ Shift hít mỗi 15°)">↻</div>'+
   (rotLabel!==null?'<div class="tfRotTip" style="'+tipStyle+'">'+esc(rotLabel)+'</div>':'')+
   '</div>'
 }
 function render(){
  const el=$('#captions'),behindEl=$('#captionsBehind'),frame=$('#frame')
  if(!el||!P)return
  const fw=frame?.clientWidth||640,fh=frame?.clientHeight||360
  const active=[]
  P.titles.forEach((t,i)=>{if(t.start<=pos&&t.end>pos)active.push([t,i])})
  const behind=active.filter(([t])=>t.behind),front=active.filter(([t])=>!t.behind)
  el.innerHTML=front.map(([t,i])=>itemHtml(t,i,fw,fh)).join('')
  if(behindEl)behindEl.innerHTML=behind.map(([t,i])=>itemHtml(t,i,fw,fh)).join('')
  updatePersonLayer(behind.length>0)
  renderGizmo(fw,fh)
 }
 const SWATCHES=[
  ['#ffffff','Trắng'],['#ffe436','Vàng'],['#ff4b4b','Đỏ'],['#ff9138','Cam'],['#5eebc2','Xanh ngọc'],
  ['#4da6ff','Xanh dương'],['#a78bfa','Tím'],['#ff5ca8','Hồng'],['#76e068','Xanh lá'],['#111318','Đen']
 ]
 function inspector(t){
  const fx=TextFX.active(t)?TextFX.clean(t.fx,t):TextFX.defaults(t)
  const st=fx.style,sum=TextFX.summary(t),beatsOk=hasBeats()
  const col=String(t.color||'#ffffff').toLowerCase()
  const loopOpts=TextFX.LOOP_FX.map(([id,label])=>{
   const dis=TextFX.isBeatLoop(id)&&!beatsOk
   return '<option value="'+id+'" '+(fx.loop===id?'selected':'')+(dis?' disabled':'')+'>'+label+(dis?' (cần Dò nhịp)':'')+'</option>'
  }).join('')
  const fontOpts=TextFX.FONTS.map(f=>'<option value="'+f.id+'" '+(st.font===f.id?'selected':'')+'>'+esc(f.label)+'</option>').join('')
  let out='<textarea id="textValue" rows="3" maxlength="320" placeholder="Nhập chữ…">'+esc(t.text)+'</textarea>'
  out+='<div class="tfStrip">'+btn('textFx',sum?'Sửa hiệu ứng chữ':'Hiệu ứng & Mẫu chữ','fx','tfOpen')+(sum?'<button data-act="clearTextFx" class="flat" title="Bỏ hiệu ứng chữ" aria-label="Bỏ hiệu ứng chữ">'+I('trash',15)+'</button>':'')+'</div>'
  if(sum)out+='<div class="tfSummary">'+esc(sum)+'</div>'
  out+='<div class="tfColorCard"><div class="tfColorHead"><b>Màu chữ</b><span class="tfColorPick"><code id="tfColorHex">'+esc(col.toUpperCase())+'</code><input id="color" type="color" value="'+esc(col)+'" aria-label="Chọn màu chữ"></span></div>'
   +'<div class="tfSwatches">'+SWATCHES.map(([hx,name])=>'<button type="button" class="tfSwatch" data-tfswatch="'+hx+'" title="'+name+' ('+hx+')" aria-label="Màu '+name+'" aria-pressed="'+(col===hx)+'" style="background:'+hx+'"></button>').join('')+'</div>'
   +'<div class="tfQuickColors"><label title="Màu viền chữ">Viền<input type="color" data-tf="style.outlineColor" value="'+st.outlineColor+'"></label><label title="Màu hộp nền">Hộp<input type="color" data-tf="style.boxColor" value="'+st.boxColor+'"></label>'+(fx.karaoke?'<label title="Màu từ đang hát">Hát<input type="color" data-tf="style.karaokeColor" value="'+st.karaokeColor+'"></label>':'')+'</div></div>'
  out+='<label class="field">Phông chữ<select data-tf="style.font">'+fontOpts+'</select></label>'
  out+='<div class="tfToggleRow">'
   +'<button type="button" data-tfbtn="bold" aria-pressed="'+st.bold+'" title="In đậm"><b>B</b></button>'
   +'<button type="button" data-tfbtn="italic" aria-pressed="'+st.italic+'" title="In nghiêng"><i>I</i></button>'
   +TextFX.ALIGNS.map(([id,lbl])=>'<button type="button" data-tfalign="'+id+'" aria-pressed="'+(st.align===id)+'" title="Căn '+lbl.toLowerCase()+'">'+lbl+'</button>').join('')
   +'</div>'
  out+=slider('Cỡ chữ','size',t.size,2,14,.2,'')
  out+=slider('Vị trí ngang','x',t.x,0,100,1,'')
  out+=slider('Vị trí dọc','y',t.y,5,95,1,'')
  out+=slider('Góc xoay','rot',TextFX.rotationOf(t),-180,180,1,'°')
  out+='<div class="tfNote">Mẹo: kéo trực tiếp chữ trên màn hình để di chuyển, kéo 4 góc để đổi cỡ, kéo nút ↻ để xoay.</div>'
  out+='<details class="tfFold" '+(st.outline||st.box||st.glow?'open':'')+'><summary>Viền · Bóng · Hộp nền</summary>'
   +'<label class="field">Viền chữ<input type="color" data-tf="style.outlineColor" value="'+st.outlineColor+'"></label>'
   +'<label class="slider"><span>Độ dày viền</span><input type="range" data-tfrange="style.outline" min="0" max="12" step="0.5" value="'+st.outline+'" style="--pct:'+(st.outline/12*100)+'%"><output>'+st.outline+'</output></label>'
   +'<label class="field">Bóng chữ<input type="color" data-tf="style.shadowColor" value="'+st.shadowColor+'"></label>'
   +'<label class="slider"><span>Độ bóng</span><input type="range" data-tfrange="style.shadow" min="0" max="10" step="0.5" value="'+st.shadow+'" style="--pct:'+(st.shadow/10*100)+'%"><output>'+st.shadow+'</output></label>'
   +'<label class="field">Hộp nền<input type="checkbox" id="box" '+(st.box?'checked':'')+'></label>'
   +(st.box?'<label class="field">Màu hộp nền<input type="color" data-tf="style.boxColor" value="'+st.boxColor+'"></label>'
    +'<label class="slider"><span>Độ mờ hộp</span><input type="range" data-tfrange="style.boxAlpha" min="0" max="100" step="1" value="'+Math.round(st.boxAlpha*100)+'" style="--pct:'+(st.boxAlpha*100)+'%"><output>'+Math.round(st.boxAlpha*100)+'%</output></label>':'')
   +'</details>'
  out+='<details class="tfFold" '+(fx.in!=='none'||fx.out!=='none'||fx.loop!=='none'||fx.karaoke?'open':'')+'><summary>Chuyển động & Karaoke</summary>'
   +'<label class="field">Vào<select data-tf="in">'+opts(TextFX.IN_FX.map(([id,l])=>[id,l]),fx.in)+'</select></label>'
   +(fx.in!=='none'?'<label class="slider"><span>Thời lượng vào</span><input type="range" data-tfrange="dur.in" min="0.1" max="2" step="0.05" value="'+fx.dur.in+'" style="--pct:'+((fx.dur.in-.1)/1.9*100)+'%"><output>'+fx.dur.in+'s</output></label>':'')
   +'<label class="field">Ra<select data-tf="out">'+opts(TextFX.OUT_FX.map(([id,l])=>[id,l]),fx.out)+'</select></label>'
   +(fx.out!=='none'?'<label class="slider"><span>Thời lượng ra</span><input type="range" data-tfrange="dur.out" min="0.1" max="2" step="0.05" value="'+fx.dur.out+'" style="--pct:'+((fx.dur.out-.1)/1.9*100)+'%"><output>'+fx.dur.out+'s</output></label>':'')
   +'<label class="field">Lặp<select data-tf="loop">'+loopOpts+'</select></label>'
   +(!beatsOk?'<div class="tfNote">Thêm nhạc và Dò nhịp để bật Nhún / Bật theo nhịp.</div>':'')
   +'<label class="field">Karaoke từng từ<input type="checkbox" data-tf="karaoke" '+(fx.karaoke?'checked':'')+'></label>'
   +(fx.karaoke?'<label class="field">Màu từ đang hát<input type="color" data-tf="style.karaokeColor" value="'+st.karaokeColor+'"></label>':'')
   +'</details>'
  const tracked=TextFX.hasTrack(t)
  out+='<details class="tfFold" '+(tracked||t.behind?'open':'')+'><summary>Bám chủ thể &amp; Lớp người</summary>'
   +'<div class="tfTrackRow"><button type="button" data-act="trackText" title="Kéo khung quanh chủ thể trên V1 để chữ đi theo">◎ Bám khung</button><button type="button" data-act="trackTextPerson" title="Tự nhận diện người trên V1 để chữ đi theo">◎ Bám người</button></div>'
   +(tracked?'<div class="tfTrackBadge"><span>Đang bám · '+t.track.points.length+' mốc</span><button type="button" class="flat" data-act="clearTextTrack">Bỏ bám</button></div>':'')
   +'<label class="field">Theo cỡ chủ thể<input type="checkbox" id="tfTrackScale" '+(t.track?.scale?'checked':'')+'></label>'
   +'<label class="field">Chữ nằm sau người<input type="checkbox" id="tfBehind" '+(t.behind?'checked':'')+'></label>'
   +'<div class="tfNote">Đặt chữ phía sau người trên V1 bằng tách nền CPU. Xuất MP4 để ghép mượt theo từng khung.</div>'
   +'</details>'
  out+=seconds('Bắt đầu','start',t.start)+seconds('Kết thúc','end',t.end)
  if(P.titles.length>1)out+=btn('applyAllText','Áp dụng cho mọi dòng ('+P.titles.length+')','copy','tint block tfApplyAll')
  out+=btn('delete','Xóa chữ','trash','block')
  return out
 }
 function setDeep(obj,path,val){
  const parts=path.split('.')
  let cur=obj
  for(let i=0;i<parts.length-1;i++){cur=cur[parts[i]]=cur[parts[i]]||{}}
  cur[parts[parts.length-1]]=val
 }
 function onInput(e){
  const v=e.target,t=layer==='text'?P.titles[selected]:null
  if(!t)return false
  if(v.id==='color'){
   const hexEl=$('#tfColorHex')
   if(hexEl)hexEl.textContent=String(v.value||'').toUpperCase()
   for(const sw of $$('.tfSwatch'))sw.setAttribute('aria-pressed',String(sw.dataset.tfswatch===v.value.toLowerCase()))
   return false
  }
  const rangePath=v.dataset.tfrange,tfPath=v.dataset.tf
  if(!rangePath&&!(tfPath&&v.type==='color'))return false
  if(!rangeBefore){rangeBefore=structuredClone(P);pause()}
  const fx=ensureFx(t)
  delete fx.preset
  if(rangePath){
   let val=+v.value
   const isPct=rangePath==='style.boxAlpha',isSec=rangePath.startsWith('dur.')
   setDeep(fx,rangePath,isPct?round(val/100):val)
   v.style.setProperty('--pct',((val-+v.min)/(+v.max-+v.min)*100)+'%')
   v.nextElementSibling.textContent=val+(isPct?'%':isSec?'s':'')
  }else{
   setDeep(fx,tfPath,v.value)
   if(tfPath==='style.outlineColor'&&!fx.style.outline)fx.style.outline=3
   if(tfPath==='style.boxColor'&&!fx.style.box){fx.style.box=true;t.box=true}
  }
  t.fx=TextFX.clean(fx,t)
  render()
  return true
 }
 function onChange(e){
  const v=e.target,t=layer==='text'?P.titles[selected]:null
  if(!t)return false
  if(v.id==='tfBehind'){update(()=>{t.behind=v.checked});return true}
  if(v.id==='tfTrackScale'){
   if(TextFX.hasTrack(t))update(()=>{t.track.scale=v.checked})
   return true
  }
  if(v.id==='box'&&TextFX.active(t)){
   update(()=>{t.box=v.checked;const fx=ensureFx(t);fx.style.box=v.checked;delete fx.preset;t.fx=TextFX.clean(fx,t)})
   return true
  }
  const tfPath=v.dataset.tf
  if(!tfPath)return false
  update(()=>{
   const fx=ensureFx(t)
   delete fx.preset
   setDeep(fx,tfPath,v.type==='checkbox'?v.checked:v.value)
   t.fx=TextFX.clean(fx,t)
  })
  return true
 }
 function onClick(e){
  if(layer!=='text')return
  const t=P.titles[selected]
  if(!t)return
  const sw=e.target.closest('[data-tfswatch]')
  if(sw){
   update(()=>{t.color=sw.dataset.tfswatch})
   return
  }
  const b=e.target.closest('[data-tfbtn],[data-tfalign]')
  if(!b)return
  update(()=>{
   const fx=ensureFx(t)
   delete fx.preset
   if(b.dataset.tfbtn)fx.style[b.dataset.tfbtn]=!fx.style[b.dataset.tfbtn]
   if(b.dataset.tfalign)fx.style.align=b.dataset.tfalign
   t.fx=TextFX.clean(fx,t)
  })
 }
 function clear(){
  const t=layer==='text'?P.titles[selected]:null
  if(!t||!TextFX.active(t))return
  update(()=>{delete t.fx})
  say('Đã bỏ hiệu ứng chữ. Ctrl+Z để hoàn tác.')
 }
 function clearTrack(){
  const t=layer==='text'?P.titles[selected]:null
  if(!t||!TextFX.hasTrack(t))return
  update(()=>{delete t.track})
  say('Đã bỏ bám chủ thể cho dòng chữ. Ctrl+Z để hoàn tác.')
 }
 function clipWindowForTitle(t){
  if(!P.clips.length)return null
  if(pos<t.start||pos>=t.end)seek(limit(t.start+.01,0,total()))
  const clipIdx=Cuts.index(P.clips,pos),c=P.clips[clipIdx]
  if(!c||!F[c.id]?.video)return null
  const clipAt=at(clipIdx),clipEnd=clipAt+duration(c)
  const projFrom=Math.max(t.start,clipAt),projTo=Math.min(t.end,clipEnd)
  if(projTo-projFrom<.06)return null
  const srcFrom=limit(Retime.source(c,projFrom-clipAt),c.start,c.end)
  const srcTo=limit(Retime.source(c,projTo-clipAt),srcFrom,c.end)
  const srcAnchor=limit(Retime.source(c,pos-clipAt),srcFrom,srcTo)
  return {clipIdx,c,clipAt,srcFrom,srcTo,srcAnchor,srcRatio:F[c.id].width/F[c.id].height}
 }
 function trackBox(){
  const t=layer==='text'?P.titles[selected]:null
  if(!t)return say('Chọn một dòng chữ trước khi bám chủ thể.')
  pause()
  const win=clipWindowForTitle(t)
  if(!win)return say('Cần có đoạn video V1 nằm dưới dòng chữ để bám.')
  Tracks.pickROI('Kéo khung quanh chủ thể trên V1 để chữ đi theo',async rect=>{
   const followScale=!!$('#tfTrackScale')?.checked
   const {c,clipAt,srcFrom,srcTo,srcAnchor,srcRatio}=win
   const frameRatio=Follow.ratio(P.ratio),cam=Retime.sample(c,pos-clipAt)
   const p1=Follow.frameToSrc(rect.x,rect.y,{srcRatio,frameRatio,fit:c.fit,cam})
   const p2=Follow.frameToSrc(rect.x+rect.w,rect.y+rect.h,{srcRatio,frameRatio,fit:c.fit,cam})
   const sx1=limit(Math.min(p1.x,p2.x),0,1),sy1=limit(Math.min(p1.y,p2.y),0,1)
   const sx2=limit(Math.max(p1.x,p2.x),0,1),sy2=limit(Math.max(p1.y,p2.y),0,1)
   if(sx2-sx1<.02||sy2-sy1<.02)return say('Khung chọn nằm ngoài video gốc hoặc quá nhỏ.')
   try{
    const res=await monitor(await api('track',{id:c.id,from:srcFrom,to:srcTo,anchor:srcAnchor,box:{x:sx1,y:sy1,w:sx2-sx1,h:sy2-sy1}}))
    const points=Follow.toTextTrack(res.points,c,{clipAt,srcRatio,frameRatio:P.ratio,anchorTime:pos,baseX:t.x/100,baseY:t.y/100,followScale})
    if(points.length<2)throw Error('Không tạo được đường bám cho dòng chữ.')
    update(()=>{t.track={points,scale:followScale}})
    const lostNote=res.lostAt!=null?' (mất dấu lúc '+stamp(clipAt+Retime.elapsed(c,res.lostAt))+')':''
    say('Chữ đã bám chủ thể với '+points.length+' mốc'+lostNote+'. Bấm Space để xem thử.')
   }catch(err){if(err.message!=='Đã hủy.')problem(err);else say('Đã hủy bám chủ thể.')}
  })
 }
 async function trackPerson(){
  const t=layer==='text'?P.titles[selected]:null
  if(!t)return say('Chọn một dòng chữ trước khi bám người.')
  pause()
  const win=clipWindowForTitle(t)
  if(!win)return say('Cần có đoạn video V1 nằm dưới dòng chữ để bám người.')
  const followScale=!!$('#tfTrackScale')?.checked
  const {c,clipAt,srcFrom,srcTo,srcRatio}=win
  try{
   const res=await monitor(await api('track',{mode:'person',id:c.id,from:srcFrom,to:srcTo,hz:6}))
   if(!res.detectedFrames)throw Error('Không nhận diện thấy người trong khoảng hiển thị của chữ.')
   const points=Follow.toTextTrack(res.points,c,{clipAt,srcRatio,frameRatio:P.ratio,anchorTime:pos,baseX:t.x/100,baseY:t.y/100,followScale,smooth:{minCutoff:.8,beta:.04}})
   if(points.length<2)throw Error('Chưa đủ điểm để chữ bám theo người.')
   update(()=>{t.track={points,scale:followScale}})
   say('Chữ đã tự bám người với '+points.length+' mốc. Ctrl+Z để hoàn tác.')
  }catch(err){if(err.message!=='Đã hủy.')problem(err);else say('Đã hủy bám người.')}
 }
 function applyAll(){
  const t=layer==='text'?P.titles[selected]:null
  if(!t||P.titles.length<2)return
  update(()=>{
   const fx=TextFX.active(t)?TextFX.clean(t.fx,t):null
   for(const item of P.titles){
    if(item===t)continue
    item.color=t.color;item.size=t.size;item.x=t.x;item.y=t.y;item.box=t.box;item.rot=TextFX.rotationOf(t)
    if(fx)item.fx=structuredClone(fx);else delete item.fx
   }
  })
  say('Đã áp dụng kiểu và hiệu ứng cho tất cả '+P.titles.length+' dòng chữ.')
 }
 function presetPreviewStyle(p){
  const st=p.fx.style,font=TextFX.fontOf(st.font)
  const css=['font-family:'+font.css,'font-weight:'+(st.bold?700:400),'font-style:'+(st.italic?'italic':'normal'),'color:'+(p.fx.karaoke?st.karaokeColor:p.color)]
  if(st.box)css.push('background:'+hexRgba(st.boxColor,st.boxAlpha),'padding:2px 7px','border-radius:3px')
  else{
   if(st.outline>0)css.push('-webkit-text-stroke:'+Math.min(2.5,st.outline*.5)+'px '+st.outlineColor)
   if(st.glow)css.push('text-shadow:0 0 8px '+st.outlineColor+',0 0 14px '+st.outlineColor)
   else if(st.shadow>0)css.push('text-shadow:1px 1px 2px #000c')
  }
  return css.join(';')
 }
 function open(){
  const t=layer==='text'?P.titles[selected]:P.titles[0]
  if(!t)return say('Thêm một dòng chữ trước khi chọn hiệu ứng.')
  pause();panel()
  let draft=TextFX.active(t)?TextFX.clean(t.fx,t):TextFX.defaults(t)
  let color=t.color||'#ffffff',tabMode='presets',playingDemo=true,frameId=0,closed=false
  const span=Math.max(.5,(t.end-t.start)||2.5)
  let localT=0,lastTs=0
  const posterId=P.clips[Math.max(0,current)]?.id||P.clips[0]?.id
  const beatsOk=hasBeats()
  popup('Hiệu ứng chữ','<div class="tfWorkspace">'
   +'<section class="tfPreviewCol">'
   +'<div class="tfStage" id="tfStage">'+(posterId?'<img src="'+thumb(posterId)+'" alt="">':'')+'<div class="tfStageLayer" id="tfStageLayer"></div></div>'
   +'<div class="tfPlayRow"><button class="flat" id="tfPlay" aria-label="Phát hoặc dừng xem thử">'+I('pause',16)+'</button>'
   +'<input type="range" id="tfSeek" min="0" max="'+span+'" step="0.01" value="0">'
   +'<small id="tfClock">0.0s / '+round(span)+'s</small></div>'
   +'</section>'
   +'<section class="tfToolsCol">'
   +'<div class="tfTabs"><button data-tftab="presets" aria-pressed="true">Mẫu dựng sẵn</button><button data-tftab="motion" aria-pressed="false">Chuyển động</button><button data-tftab="style" aria-pressed="false">Kiểu chữ</button></div>'
   +'<div class="tfPanel" id="tfPanel"></div>'
   +'</section></div>'
   +'<div class="tfActions"><button class="flat" id="tfReset">'+I('reset',14)+'Bỏ hiệu ứng</button><div class="space"></div>'
   +(P.titles.length>1?'<label><input type="checkbox" id="tfAll"> Áp dụng cho mọi dòng ('+P.titles.length+')</label>':'')
   +'<button class="sub" id="tfCancel">Hủy</button><button class="primary" id="tfApply">'+I('check',16)+'Áp dụng</button></div>')
  modal.className='tfDialog'
  const stage=$('#tfStage'),layerEl=$('#tfStageLayer'),seekEl=$('#tfSeek'),playEl=$('#tfPlay'),clockEl=$('#tfClock'),panelEl=$('#tfPanel')
  const alive=()=>!closed&&modal.open&&modal.classList.contains('tfDialog')
  function drawDemo(){
   if(!alive())return
   const fw=stage.clientWidth||480,fh=stage.clientHeight||270
   const fake={...t,color,box:draft.style.box,fx:draft}
   layerEl.innerHTML=buildStyledHtml(fake,t.start+localT,fw,fh,P.beats)
   seekEl.value=localT
   seekEl.style.setProperty('--pct',(localT/span*100)+'%')
   clockEl.textContent=localT.toFixed(1)+'s / '+span.toFixed(1)+'s'
  }
  function tick(ts){
   if(!alive()||!playingDemo)return
   if(lastTs){localT+=Math.min(.1,(ts-lastTs)/1000);if(localT>=span)localT=0}
   lastTs=ts
   drawDemo()
   frameId=requestAnimationFrame(tick)
  }
  function startDemo(){playingDemo=true;lastTs=0;playEl.innerHTML=I('pause',16);cancelAnimationFrame(frameId);frameId=requestAnimationFrame(tick)}
  function stopDemo(){playingDemo=false;cancelAnimationFrame(frameId);playEl.innerHTML=I('play',16)}
  playEl.onclick=()=>playingDemo?stopDemo():startDemo()
  seekEl.oninput=()=>{stopDemo();localT=+seekEl.value;drawDemo()}
  function renderPanel(){
   for(const b of $$('[data-tftab]'))b.setAttribute('aria-pressed',String(b.dataset.tftab===tabMode))
   if(tabMode==='presets'){
    panelEl.innerHTML='<div class="tfPresetGrid">'+TextFX.PRESETS.map(p=>'<button class="tfPresetCard" data-tfpreset="'+p.id+'" aria-pressed="'+(draft.preset===p.id)+'"><span class="sample" style="'+presetPreviewStyle(p)+'">Việt Nam</span><small>'+esc(p.name)+'</small></button>').join('')+'</div>'
   }else if(tabMode==='motion'){
    panelEl.innerHTML='<div class="tfSubHead">Kiểu vào</div><div class="tfMotionGrid">'+TextFX.IN_FX.map(([id,l,h])=>'<button data-tfin="'+id+'" title="'+esc(h)+'" aria-pressed="'+(draft.in===id)+'">'+l+'</button>').join('')+'</div>'
     +(draft.in!=='none'?'<label class="slider"><span>Thời lượng vào</span><input type="range" id="tfDlgInDur" min="0.1" max="2" step="0.05" value="'+draft.dur.in+'" style="--pct:'+((draft.dur.in-.1)/1.9*100)+'%"><output>'+draft.dur.in+'s</output></label>':'')
     +'<div class="tfSubHead">Kiểu ra</div><div class="tfMotionGrid">'+TextFX.OUT_FX.map(([id,l,h])=>'<button data-tfout="'+id+'" title="'+esc(h)+'" aria-pressed="'+(draft.out===id)+'">'+l+'</button>').join('')+'</div>'
     +(draft.out!=='none'?'<label class="slider"><span>Thời lượng ra</span><input type="range" id="tfDlgOutDur" min="0.1" max="2" step="0.05" value="'+draft.dur.out+'" style="--pct:'+((draft.dur.out-.1)/1.9*100)+'%"><output>'+draft.dur.out+'s</output></label>':'')
     +'<div class="tfSubHead">Lặp & Nhịp</div><div class="tfMotionGrid">'+TextFX.LOOP_FX.map(([id,l,h])=>{
      const dis=TextFX.isBeatLoop(id)&&!beatsOk
      return '<button data-tfloop="'+id+'" title="'+esc(dis?'Thêm nhạc và Dò nhịp để dùng hiệu ứng này':h)+'" aria-pressed="'+(draft.loop===id)+'" '+(dis?'disabled':'')+'>'+l+'</button>'
     }).join('')+'</div>'
     +(!beatsOk?'<div class="tfNote">Thêm nhạc và Dò nhịp để bật Nhún theo nhịp / Bật theo nhịp.</div>':'')
     +'<label class="field">Karaoke từng từ<input type="checkbox" id="tfDlgKaraoke" '+(draft.karaoke?'checked':'')+'></label>'
     +(draft.karaoke?'<label class="field">Màu từ đang hát<input type="color" id="tfDlgKarColor" value="'+draft.style.karaokeColor+'"></label>':'')
   }else{
    const st=draft.style
    panelEl.innerHTML='<label class="field">Phông chữ<select id="tfDlgFont">'+TextFX.FONTS.map(f=>'<option value="'+f.id+'" '+(st.font===f.id?'selected':'')+'>'+esc(f.label)+'</option>').join('')+'</select></label>'
     +'<label class="field">Màu chữ<input type="color" id="tfDlgColor" value="'+color+'"></label>'
     +'<div class="tfToggleRow"><button data-tfdlg="bold" aria-pressed="'+st.bold+'"><b>Đậm</b></button><button data-tfdlg="italic" aria-pressed="'+st.italic+'"><i>Nghiêng</i></button>'
     +TextFX.ALIGNS.map(([id,l])=>'<button data-tfdlgalign="'+id+'" aria-pressed="'+(st.align===id)+'">'+l+'</button>').join('')+'</div>'
     +'<label class="field">Màu viền<input type="color" id="tfDlgOutCol" value="'+st.outlineColor+'"></label>'
     +'<label class="slider"><span>Độ dày viền</span><input type="range" id="tfDlgOutW" min="0" max="12" step="0.5" value="'+st.outline+'" style="--pct:'+(st.outline/12*100)+'%"><output>'+st.outline+'</output></label>'
     +'<label class="field">Phát sáng Neon<input type="checkbox" id="tfDlgGlow" '+(st.glow?'checked':'')+'></label>'
     +'<label class="field">Màu bóng<input type="color" id="tfDlgShadCol" value="'+st.shadowColor+'"></label>'
     +'<label class="slider"><span>Độ bóng</span><input type="range" id="tfDlgShad" min="0" max="10" step="0.5" value="'+st.shadow+'" style="--pct:'+(st.shadow/10*100)+'%"><output>'+st.shadow+'</output></label>'
     +'<label class="field">Hộp nền<input type="checkbox" id="tfDlgBox" '+(st.box?'checked':'')+'></label>'
     +(st.box?'<label class="field">Màu hộp nền<input type="color" id="tfDlgBoxCol" value="'+st.boxColor+'"></label>'
      +'<label class="slider"><span>Độ mờ hộp</span><input type="range" id="tfDlgBoxA" min="0" max="100" step="1" value="'+Math.round(st.boxAlpha*100)+'" style="--pct:'+(st.boxAlpha*100)+'%"><output>'+Math.round(st.boxAlpha*100)+'%</output></label>':'')
   }
  }
  for(const b of $$('[data-tftab]'))b.onclick=()=>{tabMode=b.dataset.tftab;renderPanel()}
  panelEl.onclick=e=>{
   const b=e.target.closest('button')
   if(!b)return
   if(b.dataset.tfpreset){
    const p=TextFX.preset(b.dataset.tfpreset)
    if(p){draft=p.fx;color=p.color;if(TextFX.isBeatLoop(draft.loop)&&!beatsOk)draft.loop='none';localT=0;renderPanel();drawDemo()}
   }else if(b.dataset.tfin){draft.in=b.dataset.tfin;delete draft.preset;localT=0;renderPanel();drawDemo()}
   else if(b.dataset.tfout){draft.out=b.dataset.tfout;delete draft.preset;localT=Math.max(0,span-draft.dur.out-.1);renderPanel();drawDemo()}
   else if(b.dataset.tfloop){draft.loop=b.dataset.tfloop;delete draft.preset;renderPanel();drawDemo()}
   else if(b.dataset.tfdlg){draft.style[b.dataset.tfdlg]=!draft.style[b.dataset.tfdlg];delete draft.preset;renderPanel();drawDemo()}
   else if(b.dataset.tfdlgalign){draft.style.align=b.dataset.tfdlgalign;delete draft.preset;renderPanel();drawDemo()}
  }
  panelEl.oninput=e=>{
   const v=e.target,val=+v.value
   if(v.id==='tfDlgInDur'){draft.dur.in=val;v.style.setProperty('--pct',((val-.1)/1.9*100)+'%');v.nextElementSibling.textContent=val+'s';localT=0}
   else if(v.id==='tfDlgOutDur'){draft.dur.out=val;v.style.setProperty('--pct',((val-.1)/1.9*100)+'%');v.nextElementSibling.textContent=val+'s'}
   else if(v.id==='tfDlgColor')color=v.value
   else if(v.id==='tfDlgKarColor')draft.style.karaokeColor=v.value
   else if(v.id==='tfDlgOutCol')draft.style.outlineColor=v.value
   else if(v.id==='tfDlgOutW'){draft.style.outline=val;v.style.setProperty('--pct',(val/12*100)+'%');v.nextElementSibling.textContent=val}
   else if(v.id==='tfDlgShadCol')draft.style.shadowColor=v.value
   else if(v.id==='tfDlgShad'){draft.style.shadow=val;v.style.setProperty('--pct',(val/10*100)+'%');v.nextElementSibling.textContent=val}
   else if(v.id==='tfDlgBoxCol')draft.style.boxColor=v.value
   else if(v.id==='tfDlgBoxA'){draft.style.boxAlpha=round(val/100);v.style.setProperty('--pct',val+'%');v.nextElementSibling.textContent=val+'%'}
   else return
   delete draft.preset;drawDemo()
  }
  panelEl.onchange=e=>{
   const v=e.target
   if(v.id==='tfDlgKaraoke'){draft.karaoke=v.checked;delete draft.preset;renderPanel();drawDemo()}
   else if(v.id==='tfDlgFont'){draft.style.font=v.value;delete draft.preset;drawDemo()}
   else if(v.id==='tfDlgGlow'){draft.style.glow=v.checked;delete draft.preset;drawDemo()}
   else if(v.id==='tfDlgBox'){draft.style.box=v.checked;delete draft.preset;renderPanel();drawDemo()}
  }
  $('#tfReset').onclick=()=>{
   const all=$('#tfAll')?.checked
   modal.close()
   update(()=>{for(const item of all?P.titles:[t])delete item.fx})
   say(all?'Đã bỏ hiệu ứng cho mọi dòng chữ.':'Đã bỏ hiệu ứng chữ.')
  }
  $('#tfCancel').onclick=()=>modal.close()
  $('#tfApply').onclick=()=>{
   const all=$('#tfAll')?.checked,cleanFx=TextFX.clean(draft,t)
   modal.close()
   update(()=>{
    for(const item of all?P.titles:[t]){
     item.color=color;item.box=!!cleanFx.style.box;item.fx=structuredClone(cleanFx)
    }
   })
   say(all?'Đã áp dụng hiệu ứng cho tất cả '+P.titles.length+' dòng chữ.':'Đã áp dụng hiệu ứng chữ. Ctrl+Z để hoàn tác.')
  }
  modal.addEventListener('close',()=>{closed=true;stopDemo()},{once:true})
  renderPanel();startDemo()
 }
 function bindFrame(){
  const frame=$('#frame')
  if(!frame)return
  frame.addEventListener('pointerdown',e=>{
   if(e.button!==0||$('#trackOverlay'))return
   const rotEl=e.target.closest('[data-trot]')
   const cornerEl=e.target.closest('[data-tcorner]')
   const tidEl=e.target.closest('[data-tid]')
   if(!rotEl&&!cornerEl&&!tidEl)return
   e.preventDefault();e.stopPropagation()
   pause()
   let idx=selected
   if(tidEl)idx=+tidEl.dataset.tid
   const t=P?.titles?.[idx]
   if(!t)return
   if(layer!=='text'||selected!==idx){
    layer='text';selected=idx;showInspector();timeline()
   }
   const rect=frame.getBoundingClientRect(),fw=Math.max(1,rect.width),fh=Math.max(1,rect.height)
   const spanEl=$('#captions [data-tid="'+idx+'"]')||$('#captionsBehind [data-tid="'+idx+'"]')
   const geom=spanEl?titleCenter(t,spanEl,fw,fh):{cx:t.x/100*fw,cy:t.y/100*fh,w:40,h:24,deg:TextFX.rotationOf(t)}
   const px=e.clientX-rect.left,py=e.clientY-rect.top
   const mode=rotEl?'rotate':cornerEl?'scale':'move'
   drag={
    mode,idx,rect,fw,fh,sx:e.clientX,sy:e.clientY,cx:geom.cx,cy:geom.cy,
    d0:Math.max(12,Math.hypot(px-geom.cx,py-geom.cy)),
    a0:Math.atan2(py-geom.cy,px-geom.cx)*180/Math.PI,
    rot0:TextFX.rotationOf(t),
    old:structuredClone(P),
    orig:structuredClone(t),
    moved:false
   }
   if(mode==='rotate')rotLabel=drag.rot0+'°'
   renderGizmo(fw,fh)
  })
  window.addEventListener('pointermove',e=>{
   if(!drag)return
   const {mode,idx,rect,fw,fh,sx,sy,cx,cy,d0,a0,rot0,orig}=drag
   const t=P?.titles?.[idx]
   if(!t)return
   const dx=e.clientX-sx,dy=e.clientY-sy
   if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<2)return
   drag.moved=true
   if(mode==='move'){
    let nx=limit(orig.x+dx/fw*100,0,100),ny=limit(orig.y+dy/fh*100,5,95)
    snapGuides={x:false,y:false}
    if(!e.altKey){
     if(Math.abs(nx-50)<1.8){nx=50;snapGuides.x=true}
     if(Math.abs(ny-50)<1.8){ny=50;snapGuides.y=true}
    }
    t.x=round(nx);t.y=round(ny)
    if(orig.track?.points?.length){
     const dxf=(t.x-orig.x)/100,dyf=(t.y-orig.y)/100
     t.track.points=orig.track.points.map(pt=>({...pt,x:limit(pt.x+dxf,0,1),y:limit(pt.y+dyf,.02,.98)}))
    }
   }else if(mode==='scale'){
    const px=e.clientX-rect.left,py=e.clientY-rect.top
    const d1=Math.max(8,Math.hypot(px-cx,py-cy))
    t.size=Math.round(limit(orig.size*(d1/d0),2,14)*10)/10
   }else if(mode==='rotate'){
    const px=e.clientX-rect.left,py=e.clientY-rect.top
    const a1=Math.atan2(py-cy,px-cx)*180/Math.PI
    let deg=rot0+(a1-a0)
    while(deg>180)deg-=360
    while(deg<-180)deg+=360
    if(e.shiftKey)deg=Math.round(deg/15)*15
    else if(!e.altKey){
     for(const snap of [-180,-135,-90,-45,0,45,90,135,180]){
      if(Math.abs(deg-snap)<3){deg=snap;break}
     }
    }
    deg=Math.round(deg*10)/10
    if(deg===-180)deg=180
    t.rot=deg
    rotLabel=(deg>0?'+':'')+deg+'°'
   }
   syncInspectorSliders(t)
   render()
  })
  function finishDrag(cancel){
   if(!drag)return
   const {old,moved}=drag
   drag=null;snapGuides={x:false,y:false};rotLabel=null
   lastDragAt=Date.now()
   if(cancel){P=old;draw();return}
   if(moved){checkpoint(old);save();showInspector();timeline();render()}
   else render()
  }
  window.addEventListener('pointerup',()=>finishDrag(false))
  window.addEventListener('pointercancel',()=>finishDrag(true))
 }
 document.addEventListener('DOMContentLoaded',()=>{
  $('#inspector')?.addEventListener('click',onClick)
  bindFrame()
 },{once:true})
 return {render,inspector,onInput,onChange,open,clear,applyAll,trackBox,trackPerson,clearTrack,busy}
})()
