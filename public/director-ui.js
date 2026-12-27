'use strict'
window.DirectorUI=(()=>{
 const D=window.VietCutDirector
 const getProfile=()=>api('directorMemory')
 const storeProfile=profile=>api('directorMemory',{action:'save',profile})
 const valid=()=>layer==='video'&&P.clips[selected]&&F[P.clips[selected].id]?.video&&!F[P.clips[selected].id].still
 const clock=t=>{const cs=Math.round(t*100);return pad(Math.floor(cs/6000))+':'+pad(Math.floor(cs/100)%60)+'.'+pad(cs%100)}
 function on(id,fn){
  const el=$('#'+id)
  el.onclick=async()=>{
   el.disabled=true
   try{await fn()}catch(err){problem(err)}finally{el.disabled=false}
  }
 }
 function open(title,html){
  popup(title,'<div class="vd">'+html+'</div>')
  modal.scrollTop=0
 }
 const stats=p=>Object.entries(p.votes).filter(([,v])=>v[0]+v[1]).map(([k,v])=>
  '<div class="vd-line"><span>'+D.labels[k]+'</span><b>'+v[0]+' chọn · '+v[1]+' bỏ</b></div>').join('')
 async function memory(){
  pause()
  let p=await getProfile()
  function drawProfile(){
   const look=p.look
   const summary=look?'Sáng '+Math.round(look.light*100)+'% · Tương phản '+Math.round(look.contrast*100)+
    '% · Bão hòa '+Math.round(look.sat*100)+'%<br>'+ (look.fxStack.map(x=>esc(FX.FX_MAP[x.id].name)).join(' + ')||'Không có hiệu ứng'):'Chưa lưu màu và hiệu ứng.'
   open('Bộ nhớ phong cách',
    '<div class="vd-grid"><section><h3>Phong cách của tôi</h3><p>Lưu màu và tối đa 4 hiệu ứng từ đoạn V1 đang chọn. Từ 2 đoạn trở lên, dùng độ dài trung vị trên V1 làm nhịp dựng.</p>'+
    '<div class="vd-panel">'+summary+'</div><div class="vd-line"><button id="vdLearn" '+(!valid()?'disabled':'')+'>Lấy từ V1</button>'+
    '<button class="tint" id="vdLook" '+(!look||!valid()?'disabled':'')+'>Áp dụng cho đoạn</button></div>'+
    '<p>Áp dụng sẽ thay màu và hiệu ứng hiện tại của đoạn. Bạn có thể hoàn tác bằng Ctrl+Z.</p></section>'+
    '<section><h3>Nhịp dựng và phản hồi</h3><label class="vd-line">Độ dài mục tiêu (giây)<input id="vdPace" required type="number" min="1" max="12" step="0.1" value="'+p.pace+'"></label>'+
    '<label class="vd-check"><input type="checkbox" id="vdRemember" '+(p.remember?'checked':'')+'>Học từ việc chọn và bỏ điểm cắt</label>'+
    '<div class="vd-panel">'+(stats(p)||'Chưa có phản hồi.')+'</div><p>Tắt tùy chọn để ngừng ghi thêm. Phong cách dùng chung cho các dự án trong bản VietCut này.</p></section></div>'+
    '<div class="vd-foot"><button id="vdClear" class="flat">Xóa bộ nhớ</button><span id="vdMsg" role="status">Chỉ lưu thông số trên máy.</span><button id="vdSave" class="primary">Lưu phong cách</button></div>')
   on('vdLearn',()=>{
    p=D.capture(P.clips,selected,{...p,remember:$('#vdRemember').checked,pace:+$('#vdPace').value})
    drawProfile()
    $('#vdMsg').textContent='Đã lấy thông số. Bấm Lưu để ghi nhớ.'
   })
   on('vdSave',async()=>{
    if(!$('#vdPace').reportValidity())return
    await storeProfile({...p,pace:+$('#vdPace').value,remember:$('#vdRemember').checked})
    modal.close();say('Đã lưu phong cách trên máy.')
   })
   on('vdLook',()=>{
    modal.close()
    update(()=>Object.assign(P.clips[selected],structuredClone(p.look)))
    say('Đã áp dụng màu và hiệu ứng cho đoạn V1.')
   })
   on('vdClear',async()=>{
    if(!confirm('Xóa màu, hiệu ứng, nhịp và phản hồi đã lưu? Các dự án vẫn được giữ nguyên.'))return
    p=await api('directorMemory',{action:'clear'})
    drawProfile()
    $('#vdMsg').textContent='Đã xóa bộ nhớ.'
   })
  }
  drawProfile()
 }
 async function analyze(){
  if(!valid())return say('Chọn một đoạn video trên hàng V1 trước khi phân tích.')
  if(P.clips.length>=60)return say('V1 đã đạt giới hạn xuất 60 đoạn.')
  pause()
  const project=P,index=selected,c=project.clips[index],speed=c.speed||1,len=duration(c),start=at(index)
  const unchanged=()=>project===P&&P.clips[index]===c
  const p=await getProfile()
  const r=await monitor(await api('directorScan',{id:c.id,from:c.start,to:c.end}))
  if(!unchanged())return say('Đoạn đã thay đổi. Hãy phân tích lại.')
  // Protect existing transition overlaps at both ends, including frame rounding.
  const timeline=layout(),left=timeline.items[index-1]?.overlap||0,right=timeline.items[index].overlap
  const safe=t=>t>=Math.max(.12,left/.42+.04)&&len-t>=Math.max(.12,right/.42+.04)
  const snap=t=>Math.round(t*30)/30
  const items=r.items.map(x=>({...x,t:snap(x.t/speed)})).filter(x=>safe(x.t))
  open('Director · Điểm cắt',
   '<div class="vd-line"><strong class="vd-name">'+esc(F[c.id].name)+'</strong><span>V1 · '+clock(len)+' · '+speed+'×</span></div>'+
   '<div class="vd-grid vd-review"><section><video id="vdVideo" controls playsinline preload="metadata" src="'+esc(source(c.id))+'"></video>'+
   '<div class="vd-strip" id="vdStrip"></div><div class="vd-line"><b id="vdStamp">Xem đoạn gốc</b><button id="vdReplay">Phát quanh mốc</button></div>'+
   '<p id="vdDetail">Xem nguồn trước hiệu ứng và lớp phủ. Mốc hiển thị theo thời gian trên V1.</p>'+
   '<div class="vd-line"><label for="vdRhythm">Nhịp mục tiêu</label><select id="vdRhythm">'+
   opts([['saved','Của tôi · '+p.pace+' giây'],['1.5','Nhanh · 1,5 giây'],['3','Vừa · 3 giây'],['6','Chậm · 6 giây']],'saved')+'</select></div>'+
   '<label class="vd-check"><input id="vdVote" type="checkbox" '+(p.remember?'checked':'')+'>Ghi nhớ lựa chọn trên máy</label>'+
   '<p>Chỉ ghi phản hồi khi xác nhận. Ctrl+Z hoàn tác tách đoạn. Có thể xóa phản hồi trong Bộ nhớ phong cách.</p></section>'+
   '<section><div class="vd-line"><select aria-label="Loại tín hiệu" id="vdFilter">'+opts([['all','Mọi tín hiệu'],['picture','Chỉ hình ảnh'],...(r.audio?[['audio','Chỉ âm thanh']]:[]),['pace','Chia đều theo nhịp']],'all')+'</select>'+
   '<button class="flat" id="vdToggle">Bỏ chọn</button></div><div class="vd-list" id="vdList"></div>'+
   '<p id="vdSummary" role="status"></p></section></div>'+
   '<div class="vd-foot"><span id="vdStatus">Chỉ tách đoạn, giữ toàn bộ nội dung.</span><button class="primary" id="vdApply">Tách đoạn</button></div>')
  const v=$('#vdVideo'),list=$('#vdList'),apply=$('#vdApply'),vote=$('#vdVote'),status=$('#vdStatus')
  let cuts=[],active=-1,until=c.end
  v.playbackRate=speed
  v.ontimeupdate=()=>{if(v.currentTime>=until&&!v.paused){v.pause();until=c.end}}
  v.onerror=()=>{$('#vdDetail')&&($('#vdDetail').textContent='Không phát được nguồn. Hãy tạo bản xem trước 720p rồi thử lại.')}
  function release(){
   if(modal.open&&v.isConnected)return
   modal.removeEventListener('close',release)
   v.onerror=null;v.pause();v.removeAttribute('src');v.load()
  }
  modal.addEventListener('close',release)
  function inspect(i,play=false){
   const x=cuts[i]
   if(!x)return
   active=i
   for(const b of modal.querySelectorAll('[data-point]'))b.classList.toggle('vd-focus',+b.dataset.point===i)
   $('#vdStamp').textContent='V1 · '+clock(start+x.t)
   $('#vdDetail').textContent=D.labels[x.kind]+' tại '+clock(c.start+x.t*speed)+' trong tệp gốc. Xem nguồn trước hiệu ứng.'
   v.pause()
   v.currentTime=c.start+Math.max(0,x.t-(play?1.25:0))*speed
   until=play?Math.min(c.end,c.start+(x.t+1.25)*speed):c.end
   if(play)v.play().catch(()=>{})
  }
  function refresh(){
   const n=cuts.filter(x=>x.checked).length
   $('#vdSummary').textContent=n+' / '+cuts.length+' điểm được chọn · Sau khi tách có '+(P.clips.length+n)+' / 60 đoạn trên V1.'
   $('#vdToggle').textContent=n?'Bỏ chọn':'Chọn hết'
   $('#vdToggle').disabled=!cuts.length
   vote.disabled=cuts.every(x=>x.kind==='pace')
   apply.textContent=n?'Tách tại '+n+' điểm':'Lưu phản hồi'
   apply.disabled=!n&&!(vote.checked&&cuts.some(x=>x.touched&&x.kind!=='pace'))
   for(const b of modal.querySelectorAll('#vdStrip button'))b.classList.toggle('vd-skip',!cuts[b.dataset.point].checked)
  }
  function rebuild(){
   const filter=$('#vdFilter').value,pace=+$('#vdRhythm').value||p.pace,cap=60-P.clips.length
   const candidates=items.filter(x=>filter==='all'||(filter==='picture'?['motion','scene']:['sound','pause']).includes(x.kind))
   if(filter==='pace'){
    const count=Math.min(cap+1,Math.max(1,Math.round(len/pace)))
    cuts=Array.from({length:count-1},(_,i)=>({t:snap((i+1)*len/count),kind:'pace'})).filter(x=>safe(x.t))
   }else cuts=D.choose(candidates,len,{...p,pace},cap)
   cuts=cuts.map(x=>({...x,checked:true,touched:false}))
   active=-1;v.pause()
   $('#vdReplay').disabled=!cuts.length
   list.innerHTML=cuts.map((x,i)=>'<div class="vd-item"><input type="checkbox" checked aria-label="Tách tại '+clock(start+x.t)+'" data-cut="'+i+'">'+
    '<button data-point="'+i+'"><b>'+clock(start+x.t)+'</b><span>'+D.labels[x.kind]+'</span></button></div>').join('')||
    '<p>Không có điểm phù hợp với nhịp này. Thử nhịp nhanh hơn hoặc chọn “Chia đều theo nhịp” để đặt mốc thủ công.</p>'
   $('#vdStrip').innerHTML=cuts.map((x,i)=>'<button aria-label="Xem '+clock(start+x.t)+'" data-point="'+i+'" style="left:'+100*x.t/len+'%"></button>').join('')
   for(const b of modal.querySelectorAll('[data-point]'))b.onclick=()=>inspect(+b.dataset.point,true)
   for(const check of list.querySelectorAll('[data-cut]'))check.onchange=()=>{
    const x=cuts[check.dataset.cut];x.checked=check.checked;x.touched=true;refresh()
   }
   list.scrollTop=0
   if(cuts.length)inspect(0)
   else{until=c.end;v.currentTime=c.start;$('#vdStamp').textContent='Xem đoạn gốc';$('#vdDetail').textContent='Không có mốc đã chọn.'}
   refresh()
  }
  $('#vdFilter').onchange=$('#vdRhythm').onchange=rebuild
  $('#vdReplay').onclick=()=>inspect(active,true)
  vote.onchange=refresh
  $('#vdToggle').onclick=()=>{
   const checkAll=!cuts.some(x=>x.checked)
   for(const el of list.querySelectorAll('input')){el.checked=checkAll;el.onchange()}
  }
  on('vdApply',async()=>{
   const times=cuts.filter(x=>x.checked).map(x=>x.t)
   const parts=D.divide(c,times)
   if(!unchanged()||P.clips.length+times.length>60)throw Error('Dự án đã thay đổi. Hãy phân tích lại.')
   const all=P.clips.slice();all.splice(index,1,...parts)
   if(Math.abs(FX.computeTimeline(all).total-timeline.total)>.0001)throw Error('Điểm cắt làm lệch chuyển cảnh. Hãy bỏ điểm sát mép đoạn.')
   const decisions=cuts.filter(x=>x.kind!=='pace'&&(x.checked||x.touched)).map(x=>({kind:x.kind,yes:x.checked}))
   if(!vote.disabled&&(vote.checked||p.remember)){
    const next=vote.checked?D.learn(p,decisions):p
    await storeProfile({...next,remember:vote.checked})
   }
   if(!modal.open||!unchanged())return
   modal.close()
   if(times.length)update(()=>{P.clips=all;selected=index;layer='video';pos=start+times[0]})
   say((times.length?'Đã tách tại '+times.length+' điểm. ':'')+(vote.checked&&decisions.length?'Đã ghi nhận phản hồi.':''))
  })
  status.textContent='Giữ toàn bộ nội dung. Đổi bộ lọc hoặc nhịp để chọn lại từ đầu.'
  rebuild()
 }
 return {memory,analyze}
})()
