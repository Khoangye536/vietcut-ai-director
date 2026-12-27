'use strict'
// The coach uses the same controls and undo history as manual edits.
const coachPanel=$('#coachTip')
let matte=null,flow=null,coachTarget=null,coachTimer=null
const cutModes=[['blur','Làm mờ'],['color','Nền màu'],['scene','Video / ảnh'],['green','Phông xanh'],['alpha','Trong suốt']]
const lessonList=[
 ['track','Bám chủ thể','Tự bám người khung dọc, cho chữ đi theo và đặt sau người.','person','2 phút'],
 ['captions','Phụ đề tự động','Mở phụ đề Whisper, áp dụng mẫu Karaoke từng từ cho cả bài.','captions','2 phút'],
 ['beatText','Chữ động theo nhịp','Dò nhịp cả bài nhạc rồi cho dòng chữ nhún đúng theo nhịp.','music','2 phút'],
 ['tempo','Speed Ramp và keyframe V1','Làm chậm điểm nhấn rồi zoom vào cảnh chính.','wave','2 phút'],
 ['motion','Keyframe và mặt nạ','Đưa một hình tròn lướt ngang video bằng hai mốc.','layers','2 phút'],
 ['layers','Lớp phủ và chuyển cảnh','Ghép hai cảnh rồi thêm video nhỏ cho khung dọc.','layers','2 phút'],
 ['cut','Xóa nền chân dung','Giữ người, thay nền và kiểm tra đường viền.','person','2 phút'],
 ['trim','Cắt gọn một cảnh','Đặt vạch phát, tách đoạn rồi bỏ phần thừa.','split','1 phút'],
 ['rhythm','Dựng theo nhạc','Tạo nhịp chuyển cảnh và nghe lại điểm cắt.','music','1 phút'],
 ['titles','Chèn tiêu đề','Đặt chữ, chọn vị trí và kiểm tra độ dài.','text','1 phút'],
 ['effects','Phối hiệu ứng','Phối ba lớp và căn nhún hình theo nhạc.','fx','2 phút'],
 ['shorts','Dựng video dọc','Chọn khung 9:16 và giữ chủ thể khi xuất.','ratio','2 phút']
]
const key='vietcut-guide-steps-v2'
let studied=[]
try{studied=JSON.parse(localStorage.getItem(key))||[]}catch{}
window.addEventListener('vietcut-import',()=>{if(flow)stopGuide()})
function lessonMenu(){
 pause();stopGuide();panel()
 const c=video(),isPerson=c?.id==='demo4',long=c&&duration(c)>7
 const tip=isPerson?'Thử nền màu để kiểm tra viền tóc và vai.':long?'Đoạn bạn chọn dài '+duration(c).toFixed(1)+' giây. Hãy thử cắt bỏ thời gian chờ trước khi có hành động.':P.music?'Dự án đã có nhạc. Thử dùng nhịp mạnh để đổi cảnh.':'Thử chèn một tiêu đề ngắn để người xem hiểu cảnh mở đầu.'
 const best=isPerson?'cut':long?'trim':P.music?'rhythm':'titles'
 let content='<div class="learnIntro"><div><small>TIẾN ĐỘ CỦA BẠN</small><strong>'+studied.length+' / '+lessonList.length+' bài</strong></div><progress max="'+lessonList.length+'" value="'+studied.length+'"></progress></div>'
 content+='<div class="coachRec"><div>'+I('magic',20)+'<p>'+tip+'</p></div><button class="tint" data-lesson="'+best+'">Hướng dẫn tôi</button></div>'
 content+='<div class="lessonList">'+lessonList.map(([id,title,desc,icon,time])=>'<button class="lesson" data-lesson="'+id+'"><i>'+I(icon,21)+'</i><span><b>'+title+'</b><small>'+desc+'</small></span><span class="space"></span>'+(studied.includes(id)?'<span class="checked">'+I('check',15)+' Đã học</span>':'<small>'+time+'</small>')+'</button>').join('')+'</div>'
 content+='<div class="lessonBottom"><p>Làm trên một bản thực hành riêng. Dự án bạn đang mở vẫn được giữ lại.</p>'+btn('concatHelp','Học trên Concat','book','sub')+'</div>'
 popup('Học dựng video',content);modal.className='learn'
}
function concatHelp(){
 pause();stopGuide()
 popup('Các bước trên Concat','<p>Hướng dẫn dùng cho ứng dụng Concat trên Windows. Tên nút có thể khác đôi chút theo phiên bản.</p><div class="nativeLessons">'+[
  ['Xóa nền người','Đặt video vào dòng thời gian rồi chọn đoạn cần chỉnh.','Trong Thanh thuộc tính, chọn Video → Cơ bản → Xóa nền.','Chọn Tự động xóa → Đối tượng → Người. Đợi tải mô hình lần đầu.','Đưa hình nền mới vào lớp bên dưới. Xem lại viền tóc ở vài khung hình.'],
  ['Cắt và nối cảnh','Tạo dự án mới. Chọn Nhập phương tiện và kéo hai video xuống cùng một lớp.','Di chuyển vạch phát tới chỗ cần tách, chọn clip rồi dùng công cụ Tách.','Xóa phần thừa, kéo hai đoạn sát nhau và phát lại từ một giây trước điểm cắt.'],
  ['Dựng theo nhạc','Kéo bài nhạc xuống một lớp riêng. Bật hiển thị nhịp cho tệp nhạc nếu có.','Chọn một nhịp mạnh làm điểm đổi cảnh. Đưa đầu clip thứ hai tới vạch đó.','Nghe lại bằng tai. Cắt vào lúc chủ thể đang chuyển động để điểm nối bớt gượng.'],
  ['Tiêu đề và xuất phim','Mở Văn bản trong thư viện. Đưa một tiêu đề lên lớp phía trên video.','Chọn tiêu đề, sửa nội dung, kéo hai mép để chỉnh khoảng hiển thị.','Chọn Xuất ở góc trên. Bắt đầu với MP4, H.264, 1080p và kiểm tra bản xem thử.']
 ].map(([title,...steps],i)=>'<details '+(!i?'open':'')+'><summary>'+title+'</summary><ol>'+steps.map(t=>'<li>'+t+'</li>').join('')+'</ol></details>').join('')+'</div><p>Các bước này là tài liệu đọc ngoại tuyến. Bài tập có mũi tên và kiểm tra thao tác chạy trực tiếp trong VietCut.</p>'+btn('learn','Quay lại bài tập','book','block'))
}
async function toConcat(){
 pause();stopGuide();info=await api('init')
 popup('Chuyển sang Concat','<p>'+(info.concat?'Đã tìm thấy Concat trên máy.':'Chưa thấy Concat ở vị trí cài đặt thông thường. Bạn vẫn có thể lưu dự án trước.')+'</p><div class="card"><b>'+esc(P.name)+'</b><p>'+P.clips.length+' đoạn · '+stamp(total())+' · '+P.ratio+'</p>Giữ các điểm cắt, tốc độ cố định, chữ và nhạc ở từng lớp. Màu, kiểu chữ và hiệu ứng có thể thay đổi. Giữ nguyên vị trí các tệp gốc.</div><div class="card" id="folderInfo">'+folderInfo()+'</div>'+
 (layer==='video'&&video()?'<label class="field">Bật tách người trong Concat cho đoạn chọn<input type="checkbox" id="nativeCut"></label>':'')+'<p>Định dạng thử nghiệm theo Concat 0.2.14. Speed Ramp, mốc V1, chuyển cảnh, lớp phủ và hiệu ứng chỉ được giữ đầy đủ khi xuất MP4. Tạo thư mục mới, không ghi đè dự án cũ. Muốn giữ chính xác hình và tiếng, chọn Xuất video.</p>'+btn('saveConcat','Lưu dự án Concat','download','primary block')+btn('concatHelp','Xem hướng dẫn Concat','book','flat block'))
}
async function saveConcat(){
 const matteIndex=$('#nativeCut')?.checked?selected:-1
 const j=await api('concat',{project:P,matteIndex})
 const r=await monitor(j)
 popup('Đã tạo thư mục dự án','<p>Trong Concat, mở thư mục bên dưới. Cả tệp project.concat và concat.json đều cần được giữ lại.</p><div class="card">'+esc(r.dir)+'</div><p>Đã ghi '+r.clips+' đoạn video. Hãy kiểm tra lại bố cục chữ và khung hình trong Concat.</p><button class="primary block" data-reveal="'+esc(j.id)+'">'+I('media')+'Mở thư mục</button>')
}
function clearPoint(){
 clearTimeout(coachTimer)
 document.querySelectorAll('.learnTarget').forEach(n=>n.classList.remove('learnTarget'))
 coachTarget=null;coachPanel.hidden=true
}
function stopGuide(){clearPoint();flow=null}
function step(target,title,desc,action,condition,prepare,after){return {target,title,desc,action,condition,prepare,after}}
async function startLesson(id){
 if(!P)return
 if(!P.demo)save()
 await saving
 stopGuide();modal.close();pause();panel()
 const base=fresh(true)
 base.practice=true
 base.resumeId=P.practice?P.resumeId:(!P.demo?P.id:null)
 base.name='Thực hành · '+lessonList.find(l=>l[0]===id)[1]
 if(id==='track'){
  const y=TextFX.preset('sub-yellow')
  base.clips=[clip('demo4')];base.music=null;base.ratio='9:16'
  base.titles=[{start:.2,end:4.6,text:'PHI HÀNH GIA',x:50,y:44,size:9,box:false,color:y.color,fx:y.fx}]
 }
 if(id==='captions'){
  base.clips=base.clips.slice(0,2);base.music=null
  const l1='Chào mừng đến với VietCut 0.9',l2='Phụ đề tự động và Karaoke từng từ'
  base.titles=[
   {start:.2,end:2.6,text:l1,x:50,y:84,size:5.4,box:true,color:'#ffffff',words:Captions.estimateWords(l1,.2,2.6)},
   {start:2.8,end:5.4,text:l2,x:50,y:84,size:5.4,box:true,color:'#ffffff',words:Captions.estimateWords(l2,2.8,5.4)}
  ]
 }
 if(id==='beatText'){
  base.clips=base.clips.slice(0,2)
  base.titles=[{start:.2,end:5,text:'ĐÚNG NHỊP NHẠC',x:50,y:50,size:8,box:false,color:'#ffffff'}]
 }
 if(id==='tempo'){base.clips=base.clips.slice(0,1);base.music=null}
 if(id==='motion'){
  base.clips=base.clips.slice(0,1);base.clips[0].end=5
  base.overlays=[{id:'demo1',at:0,from:0,length:4.9,size:.35,x:.06,y:.45,alpha:1,volume:0}]
 }
 if(id==='layers'){base.ratio='9:16';base.clips=base.clips.slice(0,2);base.clips.forEach(c=>c.end=4)}
 if(id==='cut'){base.clips=[clip('demo4')];base.music=null;base.ratio='1:1'}
 if(id==='trim'||id==='titles')base.music=null
 openProject(base)
 const act=a=>'[data-act="'+a+'"]'
 const jump=t=>{pause();seek(t)}
 const playStep=step('#play','Kiểm tra thời gian hiện chữ','Bấm phát. Đọc hết dòng chữ trước khi tiêu đề biến mất. Nếu chưa kịp đọc, hãy kéo dài thời gian hiện chữ.',()=>{if(!playing)toggle()},()=>playing&&pos>(P.titles[0]?.end||3)+.1,()=>jump(0),()=>pause())
 const reviewCut=step('#play','Nghe lại điểm chuyển cảnh','Bấm phát. Nghe nhịp nhạc khi cảnh thứ hai xuất hiện. Nếu thấy gấp, hãy kéo mép cảnh đầu dài thêm một chút.',()=>{if(!playing)toggle()},()=>playing&&pos>at(1)+.55,()=>jump(Math.max(0,at(1)-1.1)),()=>pause())
 const motionFocus=t=>{layer='pip';selected=0;panel('inspector');jump(t);showInspector();timeline()}
 const mainFocus=t=>{sub='image';panel('inspector');focusVideo(0,t)}
 const textFocus=(idx=0,t=null)=>{layer='text';selected=idx;panel('inspector');if(t!=null)jump(t);showInspector();timeline()}
 const musicFocus=()=>{layer='music';selected=0;panel('inspector');showInspector();timeline()}
 const lessons={
  track:[
   step('#inspector [data-act="autoReframe"]','Tự bám người khung dọc','Ở khung 9:16, bấm Tự bám người để VietCut nhận diện người trên V1 và tạo mốc máy quay giữ chủ thể.',()=>commands.autoReframe(),()=>!!P.clips[0]?.camera?.length,()=>mainFocus(.5)),
   step('#inspector [data-act="trackTextPerson"]','Cho chữ đi theo người','Chọn dòng chữ, mở mục Bám chủ thể & Lớp người rồi bấm Bám người để chữ bám theo chủ thể.',()=>commands.trackTextPerson(),()=>TextFX.hasTrack(P.titles[0]),()=>textFocus(0,.5)),
   step('#inspector #tfBehind','Đặt chữ nằm sau người','Bật Chữ nằm sau người để chủ thể đứng phía trước dòng chữ giống hiệu ứng TikTok.',()=>update(()=>P.titles[0].behind=true),()=>!!P.titles[0]?.behind,()=>textFocus(0,.5)),
   step('#play','Xem lại hiệu ứng','Bấm phát để xem chữ bám và nằm sau người. Xuất MP4 để có viền tách mượt theo từng khung.',()=>{if(!playing)toggle()},()=>playing&&pos>=2.2,()=>{panel();jump(0)},()=>pause())
  ],
  captions:[
   step('#nav [data-tab="text"]','Mở mục Văn bản','Chọn Văn bản để thấy nút Tạo phụ đề tự động (Whisper) và Bảng sửa phụ đề.',()=>{tab='text';showLibrary();panel('library')},()=>tab==='text'),
   step('#inspector [data-act="textFx"]','Áp dụng mẫu Karaoke vàng','Mở Hiệu ứng & Mẫu chữ rồi chọn Karaoke vàng để tô màu từng từ theo mốc thời gian phụ đề.',()=>update(()=>{const p=TextFX.preset('karaoke-gold');P.titles[0].color=p.color;P.titles[0].box=false;P.titles[0].fx=p.fx}),()=>!!P.titles[0]?.fx?.karaoke,()=>textFocus(0,.4)),
   step('#inspector [data-act="applyAllText"]','Áp dụng cho mọi dòng','Bấm Áp dụng cho mọi dòng để đồng bộ kiểu Karaoke cho toàn bộ phụ đề.',()=>commands.applyAllText(),()=>P.titles.length>=2&&P.titles.every(t=>t.fx?.karaoke),()=>textFocus(0,.4)),
   step('#play','Xem chữ chạy Karaoke','Bấm phát và quan sát từng từ đổi sang màu vàng đúng nhịp đọc.',()=>{if(!playing)toggle()},()=>playing&&pos>=3.2,()=>{panel();jump(0)},()=>pause())
  ],
  beatText:[
   step('#inspector [data-act="detectBeats"]','Dò nhịp cả bài nhạc','Chọn dải Âm thanh rồi bấm Dò nhịp cả bài để hiện các vạch nhịp đậm/nhạt trên dòng thời gian.',()=>commands.detectBeats(),()=>!!P.beats?.times?.length,()=>musicFocus()),
   step('#inspector [data-tf="loop"]','Bật chữ Nhún theo nhịp','Chọn dòng chữ rồi chọn Lặp → Nhún theo nhịp (hoặc mở Hiệu ứng chữ → Nhảy theo nhịp).',()=>update(()=>{const p=TextFX.preset('beat-pop');P.titles[0].color=p.color;P.titles[0].box=false;P.titles[0].fx=p.fx}),()=>TextFX.isBeatLoop(P.titles[0]?.fx?.loop),()=>textFocus(0,.4)),
   step('#play','Xem chữ nhún theo nhạc','Bấm phát và để ý dòng chữ phóng bật đúng vào các vạch nhịp trên dải nhạc.',()=>{if(!playing)toggle()},()=>playing&&pos>=2.8,()=>{panel();jump(0)},()=>pause())
  ],
  tempo:[
   step('#inspector [data-act="ramp"]','Làm chậm phần giữa','Mở Speed Ramp, thử mẫu Nhấn giữa rồi chọn Áp dụng. Đồ thị đi xuống ở giữa làm khoảnh khắc này kéo dài hơn.',()=>update(()=>P.clips[0].ramp=Retime.preset(P.clips[0],'focus')),()=>!!P.clips[0]?.ramp?.length,()=>mainFocus(0)),
   step('#inspector [data-act="camMark"]','Giữ khung hình đầu','Bấm Đặt mốc hoặc nhấn K để lưu khung hình ban đầu. Hình thoi vàng sẽ xuất hiện trên V1.',Primary.mark,()=>!!P.clips[0]?.camera?.length,()=>mainFocus(.2)),
   step('#inspector [data-key="zoom"]','Đưa cảnh lại gần','Vạch phát đã tới giữa cảnh. Kéo Phóng to lên 130% trở lên. Một mốc mới sẽ lưu khung hình ở đây.',()=>update(()=>Primary.setPose(P.clips[0],{zoom:1.48})),()=>!rangeBefore&&P.clips[0]?.camera?.length>=2&&Retime.sample(P.clips[0],total()/2).zoom>=1.299,()=>mainFocus(total()/2)),
   step('#inspector #camEase','Làm mượt chuyển động','Chọn Êm hai đầu để máy quay bắt đầu và dừng nhẹ nhàng.',()=>update(()=>P.clips[0].camEase='smooth'),()=>P.clips[0]?.camEase==='smooth',()=>mainFocus(total()/2)),
   step('#play','Xem lại cảnh vừa dựng','Bấm phát. Để ý máy quay tiến gần hơn trong lúc cảnh chậm dần.',()=>{if(!playing)toggle()},()=>playing&&pos>total()*.61,()=>{panel();jump(0)},()=>pause())
  ],
  motion:[
   step('#inspector [data-motion="mask"]','Tạo cửa sổ tròn','Ở mục Mặt nạ, chọn Tròn. Bạn sẽ thấy cảnh bình minh trong lớp phủ V2.',()=>update(()=>P.overlays[0].mask='circle'),()=>P.overlays?.[0]?.mask==='circle',()=>motionFocus(.3)),
   step('#inspector #keyButton','Ghim vị trí đầu','Bấm Đặt mốc hoặc phím K. Hình thoi trên V2 lưu vị trí, kích thước và độ hiện ở thời điểm này.',()=>Tracks.mark(),()=>!!P.overlays?.[0]?.keys?.length,()=>motionFocus(.3)),
   step('#inspector [data-key="x"]','Đưa hình sang phải','Vạch phát đã tới giây 4. Kéo Vị trí ngang lên trên 80%. VietCut tự thêm mốc thứ hai.',()=>update(()=>Motion.put(P.overlays[0],4,{x:.94})),()=>!rangeBefore&&!Tracks.dragging()&&P.overlays?.[0]?.keys?.length>=2&&Motion.sample(P.overlays[0],4).x>.8,()=>motionFocus(4)),
   step('#inspector [data-motion="ease"]','Bắt đầu và dừng nhẹ','Đổi Nhịp di chuyển thành Êm hai đầu để hình tăng tốc rồi chậm dần.',()=>update(()=>P.overlays[0].ease='smooth'),()=>P.overlays?.[0]?.ease==='smooth',()=>motionFocus(4)),
   step('#play','Xem chuyển động','Bấm phát. Hình tròn sẽ đi từ trái sang phải qua hai mốc trên V2.',()=>{if(!playing)toggle()},()=>playing&&pos>4.12,()=>{panel();jump(0)},()=>pause())
  ],
  layers:[
   step('[data-knot="1"]','Nối hai cảnh','Bấm vào nút giữa hai đoạn. Chọn Hòa tan, đặt 0,6 giây rồi bấm Áp dụng. Bật Giữ nguyên thời lượng để hình chuyển mượt mà nhạc vẫn đúng nhịp.',()=>update(()=>{P.clips[1].enter={type:'fade',seconds:.6,keep:true};pos=at(1)}),()=>Tracks.span(1)>.01),
   step('#toolbar [data-act="overlay"]','Thêm lớp phủ','Chọn Lớp phủ rồi chọn Chạng vạng. Đoạn mới nằm trên V2, còn cảnh chính vẫn chạy ở V1.',()=>Tracks.add('demo2'),()=>!!P.overlays?.length,()=>jump(.35)),
   step('#pipStage .pipVideo','Chừa chỗ cho phụ đề','Kéo hình nhỏ lên phía trên khung dọc. Bạn có thể chọn Chỉnh và đặt Vị trí dọc dưới 40%.',()=>update(()=>{P.overlays[0].y=.1;P.overlays[0].size=.58}),()=>P.overlays[0]?.y<.4&&!rangeBefore&&!Tracks.dragging(),()=>{panel();jump(P.overlays[0].at+.02)},()=>panel()),
   step('#play','Xem qua điểm nối','Bấm phát. Quan sát hình chính chuyển dần sang cảnh kế tiếp, còn lớp phủ chạy theo thời gian riêng.',()=>{if(!playing)toggle()},()=>playing&&pos>at(1)+Tracks.span(1)+.35,()=>jump(Math.max(0,at(1)-.9)),()=>pause())
  ],
  cut:[
   step('[data-clip="0"]','Chọn ảnh chân dung','Bấm vào giữa dải hình ở lớp Video. Bài này dùng một ảnh tĩnh NASA giữ trong 5 giây để bạn thử mà chưa cần video riêng.',()=>focusVideo(0,1),()=>pos>.03),
   step('#toolbar .cutBtn','Mở công cụ Xóa nền','Bấm Xóa nền. Chọn kiểu nền mới rồi kéo vạch so sánh qua vai. Tăng ngưỡng nếu còn nền, giảm nếu mất tóc.',()=>commands.matte(),()=>!!flow?.cutDone)
  ],
  trim:[
   step('#ruler','Đặt vạch phát','Bấm lên thước thời gian trong khoảng 2–4 giây. Đây là điểm cảnh đầu chuyển sang cảnh kế tiếp.',()=>jump(3),()=>pos>=2&&pos<=4),
   step(act('split'),'Tách tại vạch phát','Bấm Tách hoặc phím S. Hai phần vẫn dùng chung tệp gốc nên bạn có thể hoàn tác.',split,()=>P.clips.length===4),
   step(act('delete'),'Bỏ phần thừa','Đoạn sau điểm tách đã được chọn. Xóa đoạn này để cảnh tiếp theo tự nối vào.',remove,()=>P.clips.length===3&&total()<17),
   step('#play','Xem mối nối','Bấm phát từ ngay trước điểm nối. Bạn muốn hai cảnh liền nhau và không có khung đen.',()=>{if(!playing)toggle()},()=>playing&&pos>at(1)+.15,()=>jump(at(1)-.6),()=>pause())
  ],
  rhythm:[
   step('#toolbar [data-tab="auto"]','Chọn Dựng tự động','Nhạc Twilight đã nằm ở lớp Âm thanh. Mở Dựng tự động để chọn nhịp và cách phối cảnh.',()=>$('#toolbar [data-tab="auto"]').click(),()=>tab==='auto'&&visible($('#styleAuto'))),
   step('#styleAuto','Chọn kiểu Điện ảnh','Chọn Điện ảnh trong danh sách. Các đoạn dài hơn và mờ dần cho người xem thời gian quan sát cảnh.',()=>{$('#styleAuto').value='film'},()=>$('#styleAuto')?.value==='film'),
   step(act('montage'),'Dựng bản nháp','Bấm Dựng bản nháp để VietCut ước tính nhịp, chọn điểm cắt và phối màu. Ctrl+Z khôi phục bản trước.',montage,()=>total()<17.9&&P.clips.some(c=>c.fade>0)),
   reviewCut
  ],
  titles:[
   step('#textTrack [data-act="title"]','Thêm một dòng chữ','Bấm Thêm chữ ở dòng Chữ. Tiêu đề sẽ bắt đầu tại vị trí vạch phát.',commands.title,()=>P.titles.length>0),
   step('#textValue','Viết tiêu đề ngắn','Thay “Tiêu đề” bằng tên cảnh, chẳng hạn “Bình yên bên hồ”. Bấm ra ngoài sau khi gõ để lưu.',()=>{const v=$('#textValue');v.value='Bình yên bên hồ';v.dispatchEvent(new Event('input',{bubbles:true}));v.dispatchEvent(new Event('change',{bubbles:true}))},()=>P.titles[0]?.text&&P.titles[0].text!=='Tiêu đề'&&!rangeBefore,()=>{panel('inspector');$('#textValue')?.select()}),
   step('#inspector [data-key="y"]','Đưa chữ lên cao','Kéo thanh Vị trí dọc về khoảng 60–70. Nhờ vậy chữ tránh vùng nút bấm của video ngắn.',()=>update(()=>P.titles[0].y=66),()=>P.titles[0]?.y<=70&&!rangeBefore,()=>panel('inspector'),()=>panel()),
   playStep
  ],
  effects:[
   step('#toolbar [data-act="effects"]','Phối ba lớp hiệu ứng','Bấm Hiệu ứng hoặc phím E. Chọn Phố đêm rồi bấm Áp dụng. Mẫu phối kết hợp chuyển động, chất ảnh và ánh sáng.',()=>update(()=>{P.clips[0].fx=FX.preset('night');pos=0}),()=>EffectDesk.active(P.clips[0])===3),
   step('#toolbar [data-act="effects"]','Thử nhún hình theo nhạc','Mở lại Hiệu ứng. Chọn Chuyển động → Nhún nhịp → Dò nhịp nhạc rồi Áp dụng. Nút loa giúp bạn nghe nhạc khi xem thử.',async()=>{
    const m=P.music
    if(!m)return say('Hãy chọn nhạc nền trước.')
    const {bpm,offset}=await monitor(await api('analyze',{mode:'beats',id:m.id,from:0,to:F[m.id].duration}))
    update(()=>{const c=P.clips[0];c.fx={...c.fx,move:{id:'pulse',bpm:limit(bpm,40,220),offset,sync:true,power:60}};pos=0})
   },()=>P.clips[0]?.fx?.move?.sync===true),
   step('#play','Nghe và xem lại','Phát thử hai giây đầu. Giảm cường độ Nhún nhịp nếu chủ thể di chuyển quá nhiều.',()=>{if(!playing)toggle()},()=>playing&&pos>=2,()=>jump(0),()=>pause())
  ],
  shorts:[
   step('#ratio','Đặt tỉ lệ 9:16','Chọn 9:16 để tạo video dọc. Hai bên ảnh ngang sẽ bị cắt khi dùng chế độ Lấp đầy.',()=>update(()=>P.ratio='9:16'),()=>P.ratio==='9:16'),
   step('#fit','Giữ lại cả cảnh','Đổi Lấp đầy sang Vừa khung. Bạn sẽ thấy toàn bộ cảnh và dải trống phía trên, dưới.',()=>update(()=>video().fit='contain'),()=>video()?.fit==='contain',()=>{sub='image';showInspector();panel('inspector')}),
   step('#fit','So sánh hai cách đóng khung','Đổi lại Lấp đầy. Lần này khung dọc kín hình, phù hợp khi chủ thể nằm ở giữa.',()=>update(()=>video().fit='cover'),()=>video()?.fit==='cover',()=>panel('inspector'),()=>panel()),
   step('header [data-act="export"]','Kiểm tra trước khi xuất','Bấm Xuất video. Với khung dọc, 1080p là 1080 × 1920. Xem tùy chọn rồi đóng cửa sổ hoặc xuất thật.',exportDialog,()=>!!flow?.exportSeen)
  ]
 }
 flow={id,steps:lessons[id],index:0}
 guideNext()
}
const visible=node=>!!node&&!!node.getClientRects().length
function point(node){
 if(!visible(node))return
 if(coachTarget!==node){
  coachTarget?.classList.remove('learnTarget')
  coachTarget=node;node.classList.add('learnTarget')
  node.scrollIntoView({block:'nearest',inline:'nearest'})
 }
 const r=node.getBoundingClientRect(),el=coachPanel
 const w=el.offsetWidth,h=el.offsetHeight,X=r.x+r.width/2,Y=r.y+r.height/2
 let x=limit(X-w/2,7,innerWidth-w-7),y,side
 if(r.top>h+25){y=r.top-h-14;side='below'}
 else if(innerHeight-r.bottom>h+25){y=r.bottom+14;side='above'}
 else if(r.right+w+20<innerWidth){x=r.right+14;side='left';y=limit(Y-h/2,5,innerHeight-h-5)}
 else{x=r.left-w-14;side='right';y=limit(Y-h/2,5,innerHeight-h-5)}
 el.dataset.arrow=side
 el.style.setProperty('--tx',limit(X-x,17,w-17)+'px');el.style.setProperty('--ty',limit(Y-y,15,h-15)+'px')
 el.style.left=Math.max(5,x)+'px';el.style.top=Math.max(5,y)+'px'
}
function guideNext(){
 clearPoint()
 if(!flow)return
 const lesson=flow,part=lesson.steps[lesson.index]
 if(!part){
  const id=flow.id
  stopGuide();panel();pause()
  if(!studied.includes(id))studied.push(id)
  try{localStorage.setItem(key,JSON.stringify(studied))}catch{}
  const summary={track:'Bạn đã cho máy quay V1 tự bám người, gắn chữ đi theo và đặt chữ phía sau người. Xuất MP4 để giữ mặt nạ mượt theo từng khung.',captions:'Bạn đã đồng bộ kiểu Karaoke từng từ cho phụ đề. Với video có giọng nói riêng, mở Văn bản → Tạo phụ đề tự động và chọn sẵn kiểu Karaoke.',beatText:'Bạn đã dò nhịp cả bài và đồng bộ chữ nhún theo nhịp. Khi Hít mốc bật, bạn cũng có thể nhấn S để tách V1 đúng nhịp nhạc.',tempo:'Bạn đã đổi tốc độ và điều khiển máy quay trên V1. Nhấn R để tinh chỉnh tốc độ hoặc bấm hình thoi vàng để sửa từng mốc.',motion:'Bạn vừa tạo chuyển động bằng hai mốc. Bấm hình thoi để quay lại từng mốc. Hãy thử đổi kích thước hoặc độ hiện ở mốc cuối.',layers:'Bạn đã ghép hai cảnh và thêm một lớp phủ. Dùng phím T để sửa chuyển cảnh và L để thêm lớp khác. Video chính đang dài '+round(total())+' giây.',effects:'Bạn đã ghép ba lớp hiệu ứng. Nhãn FX cho biết đoạn nào đã chỉnh. Tách một đoạn bằng phím S nếu bạn chỉ muốn tạo hiệu ứng trong vài giây.',cut:'Bạn đã tách người khỏi nền. Với video riêng, kiểm tra cả những khung có chuyển động, nhất là tóc và bàn tay.',trim:'Bạn vừa gọt ngắn cảnh đầu mà không làm thay đổi tệp nguồn.',rhythm:'Bạn đã tạo các điểm cắt theo nhạc. Thử đổi sang Sôi động để so sánh tốc độ.',titles:'Tiêu đề đã nằm trên lớp riêng. Kéo vạch thời gian qua giây thứ 3 để kiểm tra lúc chữ biến mất.',shorts:'Bạn đã đóng khung dọc và kiểm tra cài đặt xuất. Không bắt buộc phải lưu video để hoàn thành bài.'}
  popup('Hoàn thành bài tập','<div class="card">'+summary[id]+'</div><p>'+studied.length+' / '+lessonList.length+' bài đã hoàn thành. Dự án của bạn có thể mở lại từ mục Dự án.</p>'+btn('learn','Xem các bài khác','book','primary block')+btn('close','Tiếp tục chỉnh sửa','','flat block')+(P.resumeId?btn('resumeWork','Quay lại dự án của tôi','undo','block') : btn('new','Tạo dự án của tôi','plus','block')))
  return
 }
 part.prepare?.()
 coachPanel.innerHTML='<div class="tipTop"><span>'+I('book',15)+' BƯỚC '+(lesson.index+1)+' / '+lesson.steps.length+'</span><button title="Thoát hướng dẫn" id="exitGuide">'+I('x',15)+'</button></div><h3>'+esc(part.title)+'</h3><p>'+esc(part.desc)+'</p><div class="tipBottom"><button id="backGuide" '+(!lesson.index?'disabled':'')+'>Làm lại bài</button><button id="assist">'+(lesson.id==='cut'&&lesson.index===1?'Mở xóa nền':'Làm giúp tôi')+' '+I('magic',14)+'</button></div>'
 $('#exitGuide').onclick=stopGuide;$('#backGuide').onclick=()=>startLesson(lesson.id)
 $('#assist').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await part.action()}catch(err){problem(err)}finally{if(b.isConnected)b.disabled=false}}
 const watch=()=>{
  if(flow!==lesson)return
  if(modal.open){
   if($('#res'))lesson.exportSeen=true
   coachPanel.hidden=true
  }else if(part.condition()){
   part.after?.();lesson.index++;return guideNext()
  }else{
   const t=$(part.target)
   if(!visible(t)&&part.target.startsWith('#inspector'))panel('inspector')
   if(!visible(t)&&part.target==='#fit')panel('inspector')
   if(!visible(t)&&['#styleAuto','[data-act="montage"]'].includes(part.target)&&tab==='auto')panel('library')
   coachPanel.hidden=false
   point(visible(t)?t:$('header [data-act="learn"]'))
  }
  coachTimer=setTimeout(watch,140)
 }
 watch()
}

function showMatte(){
 pause();panel()
 const c=video()
 if(!c||layer!=='video')return say('Chọn đoạn video hoặc ảnh có người trên dòng thời gian.')
 const f=F[c.id]
 if(!f)return say('Không tìm thấy tư liệu.')
 if(f.demo&&f.id!=='demo4'){
  popup('Thử xóa nền người','<p>Cảnh phong cảnh này không có người. Bạn có thể thử trên ảnh chân dung mẫu trong bài thực hành hoặc nhập ảnh, video của mình.</p><button data-lesson="cut" class="portraitCard"><img src="/thumb/demo4" alt=""><span>Thử với ảnh chân dung<small>Ảnh NASA · Dự án thực hành riêng</small></span>'+I('play',20)+'</button>'+btn('importFace','Nhập ảnh hoặc video','plus','primary block'))
  return
 }
 const possible=Object.values(F).filter(v=>v.video&&v.id!==c.id&&v.id!=='demo4')
 const local=limit(Retime.source(c,pos-at(selected)),c.start,Math.max(c.start,c.end-.12))
 const s=matte={id:c.id,i:selected,from:c.start,to:c.end,time:local,mode:'blur',color:'#418ab5',threshold:51,soft:37,stabilize:50,refine:true,hair:40,despill:'auto',detail:false,background:possible[0]?.id,brush:'',strokes:[],pct:48}
 popup('Xóa nền người','<div class="cutGrid"><div class="cutLeft"><div id="compare">'+
 '<img id="orig" alt="Gốc"><img id="result" alt="Đã xử lý"><canvas id="fixCanvas" width="256" height="144"></canvas><div id="divider"><b>‹  ›</b></div><span class="origLabel">Trước</span><span class="afterLabel">Sau</span><div id="loading">Đang lấy khung hình…</div></div>'+
 '<div class="compbar"><small id="compText">Kéo vạch trắng để so sánh</small><button class="flat" id="resetSplit">Chia đôi</button></div>'+
 '<label class="frameSeek">Khung xem <input id="previewTime" type="range" min="'+c.start+'" max="'+Math.max(c.start,c.end-.1)+'" step=".05" value="'+local+'"><output id="previewClock">'+stamp(local)+'</output></label>'+
 '<div id="matteNote" class="miniNote">Mô hình chạy trên CPU, không cần Internet.</div></div>'+
 '<div class="cutRight"><h3>Nền mới</h3><div class="modes">'+cutModes.map(([k,n])=>'<button data-mode="'+k+'" '+(k==='scene'&&!possible.length?'disabled':'')+'>'+n+'</button>').join('')+'</div>'+
 '<div id="scenePick" hidden><select aria-label="Tệp làm nền" id="sceneSelect" class="block">'+opts(possible.map(v=>[v.id,esc(v.name)]),s.background)+'</select></div><label class="field" id="colorPick" hidden>Chọn màu<input type="color" id="replacement" value="'+s.color+'"></label>'+
 '<div class="miniNote" id="modeNote"></div>'+
 '<div class="part"><h3>Chỉnh viền</h3>'+slider('Ngưỡng tách','threshold',51,12,88,1,'')+slider('Mềm mép','soft',37,2,50,1,'')+slider('Ổn định viền','stabilize',50,0,100,1,'')+slider('Tinh chỉnh viền tóc','hair',40,0,100,1,'')+
 '<label class="field">Khử ám màu nền ở viền<select id="matteDespill">'+opts([['none','Tắt'],['auto','Tự động (mọi nền)'],['green','Phông xanh lá'],['blue','Phông xanh dương']],s.despill)+'</select></label>'+
 '<label class="field">Làm sắc viền theo ảnh gốc<input id="refineEdge" type="checkbox" checked></label>'+
 '<label class="field">Chuyển động nhanh · 24 mẫu/giây<input id="fine" type="checkbox"></label></div>'+
 '<div class="part"><h3>Sửa vùng cố định</h3><div class="brushTools"><button data-brush="1">Xóa</button><button data-brush="2">Giữ</button><button id="undoStroke" title="Hoàn tác nét vẽ">'+I('undo',15)+'</button></div><div class="miniNote">Vẽ lên hình để sửa một vùng. Nét vẽ giữ nguyên vị trí suốt đoạn, thích hợp với máy quay đứng yên.</div></div></div></div>'+
 '<div class="cutFooter"><div><div class="filename" id="outPath">'+esc(info.folder)+'</div><button id="pickCutDir" class="flat">Đổi thư mục</button></div><button id="applyCut" class="primary" disabled>Áp dụng cho đoạn</button></div>')
 modal.className='matte'
 const box=$('#compare'),canvas=$('#fixCanvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
 const isCurrent=()=>modal.open&&matte===s&&modal.className==='matte'
 let timer,busy=false,rev=0,latest=0,dragging=false
 function position(pct){
  s.pct=limit(pct,0,100);box.style.setProperty('--split',s.pct+'%')
 }
 function size(){
  if(!isCurrent())return
  const w=$('.cutLeft').clientWidth,h=Math.min(415,Math.max(190,innerHeight*.49))
  const available=Math.min(w,h*f.width/f.height)
  box.style.width=available+'px';box.style.height=(available*f.height/f.width)+'px'
 }
 size();const resize=new ResizeObserver(size);resize.observe($('.cutLeft'))
 modal.addEventListener('close',()=>{resize.disconnect();clearTimeout(timer)},{once:true})
 function paint(){
  ctx.clearRect(0,0,256,144);ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round'
  for(const stroke of s.strokes){
   ctx.strokeStyle=stroke.mode==='1'?'#ef2956':'#31eebb'
   ctx.beginPath()
   for(const [i,p] of stroke.pts.entries()){
    if(!i){ctx.moveTo(p[0],p[1]);ctx.lineTo(p[0]+.01,p[1])}
    else ctx.lineTo(p[0],p[1])
   }
   ctx.stroke()
  }
  $('#undoStroke').disabled=!s.strokes.length
 }
 function corrections(){
  if(!s.strokes.length)return undefined
  const pix=ctx.getImageData(0,0,256,144).data,buf=new Uint8Array(256*144)
  for(let i=0;i<buf.length;i++)buf[i]=pix[4*i+3]<110?0:(pix[4*i]>pix[4*i+1]?1:2)
  return btoa(String.fromCharCode(...buf))
 }
 function data(){const {id,from,to,time,mode,background,color,soft,threshold,stabilize,refine,hair,despill,detail}=s;return {id,from,to,time,mode,background,color,soft,threshold,stabilize,refine,hair,despill,detail,fix:corrections()}}
 function queue(ms=130){
  rev++;clearTimeout(timer)
  $('#applyCut').disabled=true;$('#loading').hidden=false
  $('#loading').textContent='Đang xem thử…'
  timer=setTimeout(preview,ms)
 }
 async function preview(){
  if(!isCurrent()||busy||rev===latest)return
  const version=rev;busy=true
  try{
   let j=await api('previewCut',data())
   while(j.state==='run'){await new Promise(r=>setTimeout(r,170));j=await api('status',{job:j.id})}
   if(!isCurrent()||rev!==version)return
   if(j.state==='error')throw Error(j.error)
   $('#orig').src=j.result.before;$('#result').src=j.result.after
   $('#loading').hidden=true;$('#applyCut').disabled=false;latest=version
   const coverage=j.result.coverage
   $('#matteNote').textContent=coverage<.012?'Chưa thấy người rõ trong khung này. Thử khung khác hoặc giảm ngưỡng.':coverage>.96?'Gần hết ảnh đang được giữ. Tăng ngưỡng hoặc đổi khung để kiểm tra.':'Tăng ngưỡng nếu dính nền. Giảm nếu mất tóc hoặc viền áo.'
   canvas.style.opacity=s.brush?.35:0
  }catch(e){
   if(isCurrent()&&version===rev){
    latest=version;$('#loading').hidden=true;$('#matteNote').textContent=e.message
    $('#compText').textContent='Đổi khung để thử lại'
   }
  }finally{busy=false;if(isCurrent()&&version!==rev)timer=setTimeout(preview,40)}
 }
 function controls(){
  for(const b of $$('[data-mode]'))b.classList.toggle('chosen',b.dataset.mode===s.mode)
  $('#colorPick').hidden=s.mode!=='color';$('#scenePick').hidden=s.mode!=='scene'
  $('#modeNote').textContent=({blur:'Giữ nét khuôn mặt, làm mờ cảnh phía sau.',scene:'Nền tự lặp. Giữ âm thanh của đoạn chính.',color:'Màu đối lập giúp bạn nhìn rõ đường viền.',green:'Dùng để ghép phông xanh ở trình dựng khác.',alpha:'Xuất riêng WebM VP9 có lớp alpha. Vùng xám chỉ để xem thử. Không thay đoạn trên timeline.'})[s.mode]
  $('#applyCut').textContent=s.mode==='alpha'?'Xuất WebM trong suốt':'Áp dụng cho đoạn'
 }
 function brush(mode){
  s.brush=mode
  $$('[data-brush]').forEach(b=>b.classList.toggle('chosen',b.dataset.brush===mode))
  canvas.style.opacity=mode?.35:0
  box.classList.toggle('painting',!!mode)
  $('#compText').textContent=mode?'Tô vùng cần '+(mode==='1'?'xóa':'giữ')+' trên hình':'Kéo vạch trắng để so sánh'
  if(mode)position(0)
 }
 function move(e){
  if(!dragging)return
  const r=box.getBoundingClientRect(),x=limit((e.clientX-r.left)/r.width,0,1),y=limit((e.clientY-r.top)/r.height,0,1)
  if(!s.brush)return position(x*100)
  const pts=s.strokes.at(-1).pts
  if(pts.length<800)pts.push([x*256,y*144])
  paint()
 }
 box.onpointerdown=e=>{
  if(e.button!==0)return
  e.preventDefault();box.setPointerCapture(e.pointerId);dragging=true
  if(s.brush){s.strokes.push({mode:s.brush,pts:[]});$('#applyCut').disabled=true}
  move(e)
 }
 box.onpointermove=move
 box.onlostpointercapture=()=>{if(dragging&&s.brush)queue();dragging=false}
 $('#resetSplit').onclick=()=>{brush('');position(50)}
 $('#undoStroke').onclick=()=>{s.strokes.pop();paint();queue()}
 for(const b of $$('[data-brush]'))b.onclick=()=>brush(s.brush===b.dataset.brush?'':b.dataset.brush)
 for(const b of $$('[data-mode]'))b.onclick=()=>{s.mode=b.dataset.mode;controls();queue()}
 $('#sceneSelect').onchange=e=>{s.background=e.target.value;queue()}
 $('#replacement').onchange=e=>{s.color=e.target.value;queue()}
 $('#previewTime').oninput=e=>{s.time=+e.target.value;$('#previewClock').textContent=stamp(s.time);queue(320)}
 for(const v of $$('.cutRight [data-key]'))v.oninput=()=>{
  s[v.dataset.key]=+v.value;v.nextElementSibling.textContent=v.value;v.style.setProperty('--pct',(v.value-v.min)/(v.max-v.min)*100+'%');if(v.dataset.key!=='stabilize')queue(290)
 }
 $('#refineEdge').onchange=e=>{s.refine=e.target.checked;queue(40)}
 $('#matteDespill').onchange=e=>{s.despill=e.target.value;queue(40)}
 $('#fine').onchange=e=>s.detail=e.target.checked
 $('#pickCutDir').onclick=async()=>{try{Object.assign(info,await api('folder'));if(isCurrent())$('#outPath').textContent=info.folder}catch(e){if(isCurrent())$('#matteNote').textContent=e.message}}
 $('#applyCut').onclick=async e=>{
  e.currentTarget.disabled=true
  try{
   clearTimeout(timer);resize.disconnect()
   const job=await api('cut',data()),result=await monitor(job)
   if(result.alpha){
    popup('Đã xuất nền trong suốt','<div class="card">'+esc(result.file)+'</div><p>Tệp WebM giữ lớp alpha. Một số trình phát có thể hiển thị phần trong suốt thành màu đen.</p><button class="primary block" data-reveal="'+job.id+'">Mở thư mục</button>')
   }else{
    const item=result.item
    F[item.id]=item
    update(()=>{
     const clip=P.clips[s.i]
     clip.priorCut={id:clip.priorCut?.id||clip.id,start:(clip.priorCut?.start||0)+clip.start,end:Math.min(clip.priorCut?.end??Infinity,(clip.priorCut?.start||0)+clip.end)}
     Retime.shift(clip,-clip.start);clip.id=item.id;clip.start=0;clip.end=Math.min(item.duration,s.to-s.from)
     layer='video';selected=s.i;pos=at(s.i)+Math.min(duration(clip)-.02,Retime.elapsed(clip,s.time-s.from))
    })
    say('Đã thay nền trên bản sao. Bấm Ctrl+Z để hoàn tác.')
   }
   if(flow?.id==='cut')flow.cutDone=true
  }catch(e){problem(e)}
 }
 controls();paint();position(48);queue(10)
}
Object.assign(commands,{learn:lessonMenu,matte:showMatte,sendConcat:toConcat,saveConcat,concatHelp,
 resumeWork:async()=>{await saving;const project=await api('open',{id:P.resumeId});modal.close();openProject(project)},
 importFace:()=>{stopGuide();modal.close();return pick()},
 undoCut:()=>{const c=video();if(c?.priorCut)update(()=>{const original=c.priorCut;c.id=original.id;c.end=Math.min(original.end,original.start+c.end);Retime.shift(c,original.start);c.start+=original.start;delete c.priorCut;pos=at(selected)})}
})
document.addEventListener('click',e=>{
 const n=e.target.closest('[data-lesson]')
 if(n)startLesson(n.dataset.lesson).catch(problem)
 if(flow&&e.target.closest('[data-act="projects"],[data-act="new"],[data-act="demo"]'))stopGuide()
})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open&&flow)stopGuide()})