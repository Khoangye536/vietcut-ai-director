'use strict'
// Legal, self-updating Creative Commons & custom JSON music catalog helper.
// Sources: Openverse Audio API (Jamendo/Freesound/Wikimedia), Internet Archive CC/PD,
// and optional user-imported GitHub/local JSON catalog (data/music-catalog.json).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net')
const {pipeline}=require('node:stream/promises')
const {root}=require('./engine')

const CATEGORIES=[
 {id:'vietnam',label:'Việt Nam',query:'vietnam',iaQuery:'(vietnam OR vietnamese OR "dan tranh" OR "dan bau")'},
 {id:'cinematic',label:'Điện ảnh',query:'cinematic',iaQuery:'(cinematic OR soundtrack OR orchestral)'},
 {id:'chill',label:'Chill / Lofi',query:'chill',iaQuery:'(chill OR lofi OR ambient)'},
 {id:'upbeat',label:'Sôi động',query:'upbeat',iaQuery:'(upbeat OR pop OR dance)'},
 {id:'piano',label:'Piano',query:'piano',iaQuery:'(piano AND instrumental)'},
 {id:'acoustic',label:'Acoustic',query:'acoustic',iaQuery:'(acoustic OR guitar)'},
 {id:'electronic',label:'EDM / Beat',query:'electronic',iaQuery:'(electronic OR synthwave OR beat)'}
]
const UA='VietCutCoach/0.9 (local video editor; Creative Commons browser)'
const MAX_BYTES=35*1024*1024
const CACHE_TTL=15*60*1000
const searchCache=new Map()
const registry=new Map()

function isSafeHttpsUrl(raw){
 try{
  const u=new URL(String(raw||''))
  if(u.protocol!=='https:')return false
  const h=u.hostname.toLowerCase()
  if(!h||h==='localhost'||h.endsWith('.local')||h.endsWith('.internal'))return false
  if(net.isIP(h)){
   if(h==='::1'||h.startsWith('127.')||h.startsWith('10.')||h.startsWith('192.168.')||h.startsWith('169.254.')||/^172\.(1[6-9]|2\d|3[01])\./.test(h)||h.startsWith('fc')||h.startsWith('fd')||h.startsWith('fe80:'))return false
  }
  return true
 }catch{return false}
}

function trackId(url){
 return crypto.createHash('sha256').update(url).digest('hex').slice(0,16)
}

function registerTrack(item){
 if(!item||!isSafeHttpsUrl(item.url))return null
 const id=trackId(item.url)
 const clean={
  id,
  title:String(item.title||'Không tên').trim().slice(0,120),
  artist:String(item.artist||'Không rõ tác giả').trim().slice(0,80),
  duration:Math.max(0,Math.round(Number(item.duration)||0)),
  license:String(item.license||'CC').toUpperCase().slice(0,24),
  source:String(item.source||'web').slice(0,24),
  category:String(item.category||'').slice(0,24),
  ext:String(item.ext||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,6)||'mp3',
  page:isSafeHttpsUrl(item.page)?item.page:''
 }
 if(registry.size>500)registry.delete(registry.keys().next().value)
 registry.set(id,{...clean,url:item.url})
 return clean
}

function extFrom(url,ft=''){
 const m=String(url||'').match(/\.(mp3|m4a|ogg|wav|flac|opus)(?:$|[?#])/i)
 if(m)return m[1].toLowerCase()
 const f=String(ft||'').toLowerCase()
 if(f.includes('mp3'))return 'mp3'
 if(f.includes('ogg')||f.includes('oga'))return 'ogg'
 if(f.includes('wav'))return 'wav'
 if(f.includes('flac'))return 'flac'
 if(f.includes('m4a')||f.includes('aac'))return 'm4a'
 return 'mp3'
}

function catalogPath(){return path.join(root,'data','music-catalog.json')}

function loadCustomCatalog(){
 const p=catalogPath()
 if(!fs.existsSync(p))return []
 try{
  const raw=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''))
  const list=Array.isArray(raw)?raw:Array.isArray(raw?.tracks)?raw.tracks:[]
  return list.map(x=>registerTrack({
   title:x.title||x.name,
   artist:x.artist||x.author||x.creator||'Kho riêng',
   duration:x.durationMs?x.durationMs/1000:x.duration,
   license:x.license||'CC',
   source:x.source||'custom',
   category:x.category||(Array.isArray(x.tags)?x.tags.join(' '):''),
   url:x.url||x.mp3_url||x.audio,
   page:x.page||x.source_url||'',
   ext:extFrom(x.url||x.mp3_url||x.audio)
  })).filter(Boolean)
 }catch{return []}
}

async function importCustomCatalog(jsonUrl){
 if(!isSafeHttpsUrl(jsonUrl))throw Error('Chỉ chấp nhận liên kết HTTPS tới tệp JSON công khai (ví dụ raw.githubusercontent.com).')
 const r=await fetch(jsonUrl,{headers:{'User-Agent':UA,'Accept':'application/json'},signal:AbortSignal.timeout(15000)})
 if(!r.ok)throw Error('Không đọc được kho JSON (HTTP '+r.status+').')
 const text=await r.text()
 if(text.length>2*1024*1024)throw Error('Tệp JSON kho nhạc quá lớn (tối đa 2 MB).')
 const data=JSON.parse(text.replace(/^\uFEFF/,''))
 const raw=Array.isArray(data)?data:Array.isArray(data?.tracks)?data.tracks:null
 if(!raw)throw Error('Định dạng JSON phải là mảng các bài nhạc hoặc { tracks: [...] }.')
 const normalized=[]
 for(const x of raw.slice(0,300)){
  const u=x?.url||x?.mp3_url||x?.audio
  if(!isSafeHttpsUrl(u))continue
  normalized.push({
   title:String(x.title||x.name||'Không tên').slice(0,120),
   artist:String(x.artist||x.author||x.creator||'Tác giả').slice(0,80),
   duration:Math.max(0,Math.round(Number(x.durationMs?x.durationMs/1000:x.duration)||0)),
   license:String(x.license||'CC').slice(0,24),
   source:'github-json',
   category:String(x.category||(Array.isArray(x.tags)?x.tags.join(' '):'custom')).slice(0,40),
   url:u,
   page:isSafeHttpsUrl(x.page||x.source_url)?(x.page||x.source_url):''
  })
 }
 if(!normalized.length)throw Error('Không tìm thấy bài nhạc hợp lệ (có trường url/mp3_url HTTPS) trong tệp JSON.')
 fs.mkdirSync(path.dirname(catalogPath()),{recursive:true})
 fs.writeFileSync(catalogPath(),JSON.stringify({source:jsonUrl,updated:new Date().toISOString(),tracks:normalized},null,2),'utf8')
 searchCache.clear()
 return {count:normalized.length,tracks:loadCustomCatalog()}
}

function parseOpenverse(json,category){
 const arr=Array.isArray(json?.results)?json.results:[]
 return arr.map(x=>{
  const dur=Math.round((Number(x.duration)||0)/1000)
  if(dur>0&&dur<12)return null // skip tiny SFX clips
  return registerTrack({
   title:x.title,
   artist:x.creator||'Openverse',
   duration:dur,
   license:x.license==='cc0'?'CC0':'CC-'+String(x.license||'BY').toUpperCase(),
   source:x.source||'openverse',
   category,
   url:x.url,
   page:x.foreign_landing_url||'',
   ext:extFrom(x.url,x.filetype)
  })
 }).filter(Boolean)
}

async function fetchOpenverse(query,commercial,category){
 const params=new URLSearchParams({q:query,page_size:'16'})
 if(category!=='vietnam')params.set('category','music')
 if(commercial)params.set('license_type','commercial')
 const r=await fetch('https://api.openverse.org/v1/audio/?'+params,{
  headers:{'User-Agent':UA,'Accept':'application/json'},
  signal:AbortSignal.timeout(12000)
 })
 if(r.status===429)return {tracks:[],rateLimited:true}
 if(!r.ok)throw Error('Openverse HTTP '+r.status)
 return {tracks:parseOpenverse(await r.json(),category),rateLimited:false}
}

function licenseFromUrl(u){
 const s=String(u||'').toLowerCase()
 if(s.includes('publicdomain/zero')||s.includes('/cc0'))return 'CC0'
 if(s.includes('publicdomain/mark')||s.includes('publicdomain'))return 'PD'
 const m=s.match(/creativecommons\.org\/licenses\/([a-z-]+)\//)
 if(m)return 'CC-'+m[1].toUpperCase()
 return 'CC'
}

async function fetchArchive(query,category,commercial=false){
 const lic=commercial
  ?'(licenseurl:*publicdomain* OR licenseurl:*zero* OR (licenseurl:*creativecommons.org/licenses/by/* AND NOT licenseurl:*-nc*))'
  :'(licenseurl:*creativecommons* OR licenseurl:*publicdomain*)'
 const q='mediatype:audio AND '+query+' AND subject:music AND '+lic
 const url='https://archive.org/advancedsearch.php?q='+encodeURIComponent(q)+'&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=licenseurl&rows=8&output=json'
 const r=await fetch(url,{headers:{'User-Agent':UA,'Accept':'application/json'},signal:AbortSignal.timeout(12000)})
 if(!r.ok)return []
 const docs=(await r.json())?.response?.docs||[]
 const out=[]
 for(const d of docs.slice(0,5)){
  try{
   const mr=await fetch('https://archive.org/metadata/'+encodeURIComponent(d.identifier),{headers:{'User-Agent':UA},signal:AbortSignal.timeout(8000)})
   if(!mr.ok)continue
   const meta=await mr.json()
   const mp3=(meta.files||[]).find(f=>/\.mp3$/i.test(f.name)&&Number(f.size)>120000&&Number(f.size)<MAX_BYTES)
   if(!mp3)continue
   const direct='https://archive.org/download/'+encodeURIComponent(d.identifier)+'/'+encodeURIComponent(mp3.name).replace(/%2F/g,'/')
   const item=registerTrack({
    title:mp3.title||d.title||mp3.name.replace(/\.mp3$/i,''),
    artist:Array.isArray(d.creator)?d.creator[0]:(d.creator||'Internet Archive'),
    duration:Math.round(Number(mp3.length)||0),
    license:licenseFromUrl(d.licenseurl),
    source:'archive.org',
    category,
    url:direct,
    page:'https://archive.org/details/'+d.identifier,
    ext:'mp3'
   })
   if(item)out.push(item)
  }catch{}
 }
 return out
}

async function search({category='vietnam',q='',commercial=false}={}){
 const custom=loadCustomCatalog()
 const qClean=String(q||'').trim().slice(0,80)
 const cacheKey=JSON.stringify([category,qClean.toLowerCase(),!!commercial])
 const hit=searchCache.get(cacheKey)
 if(hit&&Date.now()-hit.at<CACHE_TTL){
  return {tracks:hit.tracks,categories:CATEGORIES,hasCustom:custom.length>0,note:hit.note,cached:true}
 }
 if(category==='custom'){
  const matched=qClean?custom.filter(t=>(t.title+' '+t.artist+' '+t.category).toLowerCase().includes(qClean.toLowerCase())):custom
  return {tracks:matched,categories:CATEGORIES,hasCustom:custom.length>0,note:matched.length?'':'Chưa có bài nào trong kho JSON riêng.'}
 }
 const cat=CATEGORIES.find(c=>c.id===category)||CATEGORIES[0]
 const query=qClean||cat.query
 const tracks=[],seen=new Set()
 const pushUnique=list=>{for(const t of list){if(!seen.has(t.id)){seen.add(t.id);tracks.push(t)}}}
 // Include matching items from custom JSON catalog first
 if(custom.length){
  const term=(qClean||category).toLowerCase()
  pushUnique(custom.filter(t=>(t.title+' '+t.artist+' '+t.category).toLowerCase().includes(term)))
 }
 const cfg=loadConfig()
 let note='',rateLimited=false
 // Query optional official Jamendo / Freesound APIs first when configured (fast, high quota)
 if(cfg.jamendoClientId){
  try{pushUnique(await fetchJamendo(query,commercial,category,cfg.jamendoClientId))}catch{}
 }
 if(cfg.freesoundApiKey){
  try{pushUnique(await fetchFreesound(query,commercial,category,cfg.freesoundApiKey))}catch{}
 }
 try{
  const ov=await fetchOpenverse(query,commercial,category)
  rateLimited=ov.rateLimited
  pushUnique(ov.tracks)
 }catch(e){note='Chưa kết nối được Openverse ('+e.message+'). '}
 // Supplement Vietnam / sparse / rate-limited results with Internet Archive CC/PD music
 if(category==='vietnam'||tracks.length<4){
  try{
   const iaQ=qClean?'"'+qClean.replace(/"/g,'')+'"':(cat.iaQuery||'"'+cat.id+'"')
   pushUnique(await fetchArchive(iaQ,category,commercial))
  }catch{}
 }
 if(rateLimited&&!tracks.length)note='Openverse tạm giới hạn tốc độ (429). Đợi khoảng 1 phút rồi thử lại hoặc nhập kho JSON.'
 else if(rateLimited)note='Openverse đang giới hạn tốc độ; đang hiển thị nguồn bổ trợ.'
 if(tracks.length){
  if(searchCache.size>40)searchCache.delete(searchCache.keys().next().value)
  searchCache.set(cacheKey,{at:Date.now(),tracks,note})
 }
 return {tracks,categories:CATEGORIES,hasCustom:custom.length>0,note}
}

function getTrack(id,fallback=null){
 const hit=registry.get(String(id||''))
 if(hit)return hit
 if(fallback&&isSafeHttpsUrl(fallback.url)){
  registerTrack(fallback)
  return registry.get(trackId(fallback.url))||null
 }
 return null
}

async function download(id,destDir=cacheMusicDir(),job={},fallback=null){
 const entry=getTrack(id,fallback)
 if(!entry||!isSafeHttpsUrl(entry.url))throw Error('Không tìm thấy bài nhạc trong phiên hiện tại. Hãy tải lại danh sách.')
 fs.mkdirSync(destDir,{recursive:true})
 const safeName=entry.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').trim().slice(0,55)||'nhac'
 const out=path.join(destDir,'music-'+entry.id+'.'+entry.ext)
 if(fs.existsSync(out)&&fs.statSync(out).size>1024){
  return {file:out,name:safeName+' ('+entry.license+').'+entry.ext,entry}
 }
 const tmp=out+'.'+crypto.randomUUID().slice(0,8)+'.part'
 const controller=new AbortController()
 if(job)job.proc={kill:()=>controller.abort()}
 try{
  if(job)job.stage='Đang tải nhạc: '+safeName
  const r=await fetch(entry.url,{headers:{'User-Agent':UA},redirect:'follow',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(90000)])})
  if(!r.ok||!r.body)throw Error('Nguồn nhạc trả về lỗi HTTP '+r.status+'.')
  const total=Number(r.headers.get('content-length'))||0
  if(total>MAX_BYTES)throw Error('Tệp nhạc vượt quá giới hạn 35 MB.')
  let got=0
  await pipeline(r.body,async function*(stream){
   for await(const buf of stream){
    got+=buf.length
    if(got>MAX_BYTES)throw Error('Tệp nhạc vượt quá giới hạn 35 MB.')
    if(job&&total)job.progress=Math.min(96,Math.floor(got/total*96))
    yield buf
   }
  },fs.createWriteStream(tmp,{flags:'wx'}))
  if(got<1024)throw Error('Tệp nhạc tải về rỗng hoặc không hợp lệ.')
  fs.renameSync(tmp,out)
  return {file:out,name:safeName+' ('+entry.license+').'+entry.ext,entry}
 }catch(e){
  throw Error(job?.cancelled?'Đã hủy tải nhạc.':'Chưa tải được bài nhạc: '+e.message)
 }finally{
  if(job)delete job.proc
  fs.rmSync(tmp,{force:true})
 }
}

const PROVIDERS=[
 {id:'local',name:'Nhạc trên máy',kind:'local',ready:true,note:'Dùng ngoại tuyến, hỗ trợ kéo thả & Nhập tệp.'},
 {id:'openverse',name:'Openverse (Jamendo · Freesound · Wikimedia)',kind:'api',ready:true,note:'Tìm & phát trực tuyến nhạc mở Creative Commons không cần API key.'},
 {id:'archive',name:'Internet Archive (CC / Public Domain)',kind:'api',ready:true,note:'Bổ sung nhạc Việt Nam truyền thống & nhạc cổ điển CC/PD.'},
 {id:'jamendo',name:'Jamendo API v3',kind:'api-key',ready:false,url:'https://devportal.jamendo.com/',note:'Kho nhạc độc lập CC chất lượng cao; nhập Client ID miễn phí trong Cài đặt nguồn.'},
 {id:'freesound',name:'Freesound API v2 (SFX & Loop)',kind:'api-key',ready:false,url:'https://freesound.org/apiv2/apply/',note:'Kho hiệu ứng âm thanh CC0 / CC-BY; nhập API Key miễn phí trong Cài đặt nguồn.'},
 {id:'youtube',name:'YouTube Connect (IFrame + Data API)',kind:'youtube',ready:true,url:'https://www.youtube.com/audiolibrary',note:'Tìm kiếm & nghe thử trực tuyến qua trình phát YouTube chính thức (không tách MP3 trái điều khoản).'},
 {id:'youtube_library',name:'YouTube Audio Library',kind:'external',ready:true,url:'https://www.youtube.com/audiolibrary',note:'Mở thư viện chính thức của YouTube để tải MP3 hợp lệ rồi nhập vào VietCut.'},
 {id:'pixabay',name:'Pixabay Music',kind:'external',ready:true,url:'https://pixabay.com/music/',note:'Mở Pixabay Music để tải nhạc nền miễn phí hợp lệ.'},
 {id:'custom_json',name:'Kho JSON tùy chỉnh (GitHub)',kind:'json',ready:true,note:'Nạp danh sách nhạc sạch của riêng bạn từ liên kết JSON HTTPS.'},
 {id:'ai_gen',name:'Tạo nhạc AI (MusicGen / AudioCraft)',kind:'future',ready:false,note:'Cần Python/PyTorch và GPU rời hoặc >=16 GB RAM; để ở giai đoạn 1.1.'}
]

const ytCache=new Map()
function configPath(){return path.join(root,'data','music-config.json')}
function cacheMusicDir(){return path.join(root,'data','cache','music')}

function loadConfig(){
 const def={youtubeApiKey:'',jamendoClientId:'',freesoundApiKey:'',cacheLimitMB:300}
 const c=readJsonSafe(configPath(),def)
 return {
  youtubeApiKey:String(c.youtubeApiKey||'').trim().slice(0,120),
  jamendoClientId:String(c.jamendoClientId||'').trim().slice(0,120),
  freesoundApiKey:String(c.freesoundApiKey||'').trim().slice(0,120),
  cacheLimitMB:Math.max(50,Math.min(2000,Math.round(Number(c.cacheLimitMB)||300)))
 }
}
function saveConfig(patch={}){
 const cur=loadConfig()
 const next={...cur}
 for(const k of ['youtubeApiKey','jamendoClientId','freesoundApiKey']){
  if(patch[k]!==undefined)next[k]=String(patch[k]||'').trim().slice(0,120)
 }
 if(patch.cacheLimitMB!==undefined){
  next.cacheLimitMB=Math.max(50,Math.min(2000,Math.round(Number(patch.cacheLimitMB)||300)))
 }
 writeJsonAtomic(configPath(),next)
 searchCache.clear();ytCache.clear()
 return publicConfig(next)
}
function publicConfig(cfg=loadConfig()){
 return {
  hasYoutubeKey:!!cfg.youtubeApiKey,
  hasJamendoKey:!!cfg.jamendoClientId,
  hasFreesoundKey:!!cfg.freesoundApiKey,
  cacheLimitMB:cfg.cacheLimitMB
 }
}
function activeProviders(){
 const cfg=publicConfig()
 return PROVIDERS.map(p=>{
  if(p.id==='jamendo')return {...p,ready:cfg.hasJamendoKey}
  if(p.id==='freesound')return {...p,ready:cfg.hasFreesoundKey}
  return p
 })
}

async function fetchJamendo(query,commercial,category,clientId){
 if(!clientId)return []
 const params=new URLSearchParams({client_id:clientId,format:'json',limit:'12',search:query,audioformat:'mp32',include:'licenses'})
 const r=await fetch('https://api.jamendo.com/v3.0/tracks/?'+params,{headers:{'User-Agent':UA,'Accept':'application/json'},signal:AbortSignal.timeout(12000)})
 if(!r.ok)return []
 const arr=(await r.json())?.results||[]
 return arr.map(x=>{
  const lic=licenseFromUrl(x.license_ccurl)
  if(commercial&&lic.includes('NC'))return null
  return registerTrack({
   title:x.name,artist:x.artist_name||'Jamendo',duration:Math.round(Number(x.duration)||0),
   license:lic,source:'jamendo-api',category,url:x.audio||x.audiodownload,page:x.shareurl||'',ext:'mp3'
  })
 }).filter(Boolean)
}

async function fetchFreesound(query,commercial,category,apiKey){
 if(!apiKey)return []
 const params=new URLSearchParams({query,fields:'id,name,username,duration,license,previews,url',page_size:'12',token:apiKey})
 if(commercial)params.set('filter','license:("Creative Commons 0" OR "Attribution")')
 const r=await fetch('https://freesound.org/apiv2/search/text/?'+params,{headers:{'User-Agent':UA,'Accept':'application/json'},signal:AbortSignal.timeout(12000)})
 if(!r.ok)return []
 const arr=(await r.json())?.results||[]
 return arr.map(x=>{
  const mp3=x.previews?.['preview-hq-mp3']||x.previews?.['preview-lq-mp3']
  if(!mp3)return null
  return registerTrack({
   title:x.name,artist:x.username||'Freesound',duration:Math.round(Number(x.duration)||0),
   license:licenseFromUrl(x.license),source:'freesound-api',category,url:mp3,page:x.url||'',ext:'mp3'
  })
 }).filter(Boolean)
}

function parseYoutubeUrl(raw){
 try{
  const u=new URL(String(raw||'').trim())
  const host=u.hostname.replace(/^www\./,'').toLowerCase()
  if(host==='youtu.be'){
   const id=u.pathname.slice(1).split('/')[0]
   if(/^[a-zA-Z0-9_-]{11}$/.test(id))return {kind:'video',id,embedUrl:'https://www.youtube-nocookie.com/embed/'+id,watchUrl:'https://www.youtube.com/watch?v='+id,thumb:'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'}
  }
  if(host==='youtube.com'||host==='m.youtube.com'||host==='music.youtube.com'||host==='youtube-nocookie.com'){
   const list=u.searchParams.get('list')
   const v=u.searchParams.get('v')
   if(v&&/^[a-zA-Z0-9_-]{11}$/.test(v))return {kind:'video',id:v,embedUrl:'https://www.youtube-nocookie.com/embed/'+v,watchUrl:'https://www.youtube.com/watch?v='+v,thumb:'https://i.ytimg.com/vi/'+v+'/mqdefault.jpg'}
   const m=u.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/)
   if(m)return {kind:'video',id:m[1],embedUrl:'https://www.youtube-nocookie.com/embed/'+m[1],watchUrl:'https://www.youtube.com/watch?v='+m[1],thumb:'https://i.ytimg.com/vi/'+m[1]+'/mqdefault.jpg'}
   if(list&&/^[a-zA-Z0-9_-]{10,64}$/.test(list))return {kind:'playlist',id:list,embedUrl:'https://www.youtube-nocookie.com/embed/videoseries?list='+list,watchUrl:'https://www.youtube.com/playlist?list='+list,thumb:''}
  }
 }catch{}
 return null
}

async function youtubeSearch({q='',type='video'}={}){
 const qClean=String(q||'').trim().slice(0,100)
 const direct=parseYoutubeUrl(qClean)
 if(direct){
  return {items:[{...direct,title:direct.kind==='playlist'?'Playlist YouTube':'Video YouTube ('+direct.id+')',channel:'Liên kết trực tiếp'}],direct:true,needsKey:false}
 }
 const cfg=loadConfig()
 if(!cfg.youtubeApiKey){
  return {items:[],needsKey:true,note:'Chưa có YouTube Data API key. Bạn có thể dán thẳng link YouTube để nghe thử ngay, hoặc thêm API key miễn phí trong Cài đặt nguồn để tìm kiếm trực tiếp.'}
 }
 if(!qClean)return {items:[],needsKey:false,note:'Nhập từ khóa (VD: gaming music, cinematic, lofi chill) hoặc dán link YouTube.'}
 const kind=type==='playlist'?'playlist':'video'
 const key=kind+'|'+qClean.toLowerCase()
 const hit=ytCache.get(key)
 if(hit&&Date.now()-hit.at<CACHE_TTL)return {items:hit.items,needsKey:false,cached:true}
 const params=new URLSearchParams({part:'snippet',maxResults:'10',type:kind,q:qClean,key:cfg.youtubeApiKey})
 if(kind==='video')params.set('videoEmbeddable','true')
 const r=await fetch('https://www.googleapis.com/youtube/v3/search?'+params,{headers:{'User-Agent':UA,'Accept':'application/json'},signal:AbortSignal.timeout(12000)})
 const data=await r.json().catch(()=>({}))
 if(!r.ok)throw Error(data?.error?.message||('YouTube API lỗi HTTP '+r.status))
 const items=(data.items||[]).map(it=>{
  const id=kind==='playlist'?it.id?.playlistId:it.id?.videoId
  if(!id)return null
  return {
   kind,id,
   title:String(it.snippet?.title||'Không tên').slice(0,120),
   channel:String(it.snippet?.channelTitle||'YouTube').slice(0,80),
   thumb:it.snippet?.thumbnails?.medium?.url||it.snippet?.thumbnails?.default?.url||'',
   embedUrl:kind==='playlist'?'https://www.youtube-nocookie.com/embed/videoseries?list='+id:'https://www.youtube-nocookie.com/embed/'+id,
   watchUrl:kind==='playlist'?'https://www.youtube.com/playlist?list='+id:'https://www.youtube.com/watch?v='+id
  }
 }).filter(Boolean)
 if(ytCache.size>40)ytCache.delete(ytCache.keys().next().value)
 ytCache.set(key,{at:Date.now(),items})
 return {items,needsKey:false}
}

function pinnedMediaIds(projectsDir){
 const pins=new Set()
 if(projectsDir&&path.basename(projectsDir)==='coach-projects')for(const id of pinnedMediaIds(path.join(path.dirname(projectsDir),'projects')))pins.add(id)
 if(!projectsDir||!fs.existsSync(projectsDir))return pins
 for(const n of fs.readdirSync(projectsDir)){
  if(!n.endsWith('.json'))continue
  try{
   const p=JSON.parse(fs.readFileSync(path.join(projectsDir,n),'utf8'))
   if(p.music?.id)pins.add(p.music.id)
   for(const a of p.audios||[])if(a?.id)pins.add(a.id)
   if(p.music?.streamId)pins.add('stream:'+p.music.streamId)
   for(const c of p.clips||[])if(c?.id)pins.add(c.id)
   for(const o of p.overlays||[])if(o?.id)pins.add(o.id)
  }catch{}
 }
 return pins
}

function pruneCache({projectsDir,media={},onRemove=null,forceFree=false,cacheDir=cacheMusicDir(),limitMB=null}={}){
 const dir=cacheDir,cfg=loadConfig(),capMB=Number.isFinite(limitMB)?limitMB:cfg.cacheLimitMB,limitBytes=capMB*1048576
 const pins=pinnedMediaIds(projectsDir)
 const meta=getAllMeta()
 const byPath=new Map()
 for(const [id,item] of Object.entries(media||{})){
  if(item?.path)byPath.set(path.resolve(item.path),id)
 }
 const list=[]
 if(fs.existsSync(dir)){
  for(const n of fs.readdirSync(dir)){
   if(!n.startsWith('music-')||n.endsWith('.part'))continue
   const fp=path.join(dir,n)
   try{
    const st=fs.statSync(fp)
    if(!st.isFile())continue
    const mid=byPath.get(path.resolve(fp))||''
    const pinned=!!mid&&pins.has(mid)
    const lastUsed=Date.parse(meta[mid]?.lastUsed||meta[mid]?.checkedAt||'')||st.mtimeMs
    list.push({fp,n,size:st.size,mid,pinned,lastUsed})
   }catch{}
  }
 }
 let total=list.reduce((s,x)=>s+x.size,0)
 const removable=list.filter(x=>!x.pinned).sort((a,b)=>a.lastUsed-b.lastUsed)
 let removed=0,freedBytes=0
 for(const item of removable){
  if(!forceFree&&total<=limitBytes)break
  try{
   fs.rmSync(item.fp,{force:true})
   total-=item.size;freedBytes+=item.size;removed++
   if(item.mid&&onRemove)onRemove(item.mid)
  }catch{}
 }
 const remainingFiles=list.length-removed
 const pinnedCount=list.filter(x=>x.pinned).length
 return {removed,freedBytes,freedMB:Number((freedBytes/1048576).toFixed(1)),remainingFiles,remainingMB:Number((total/1048576).toFixed(1)),pinnedCount,limitMB:capMB}
}

function cacheStats({projectsDir,media={}}={}){
 const dir=cacheMusicDir(),cfg=loadConfig(),pins=pinnedMediaIds(projectsDir)
 const byPath=new Map()
 for(const [id,item] of Object.entries(media||{}))if(item?.path)byPath.set(path.resolve(item.path),id)
 let files=0,bytes=0,pinned=0
 for(const base of [dir,path.join(root,'data','imports')]){
  if(!fs.existsSync(base))continue
  for(const n of fs.readdirSync(base)){
   if(!n.startsWith('music-')||n.endsWith('.part'))continue
   const fp=path.join(base,n)
   try{
    const st=fs.statSync(fp);if(!st.isFile())continue
    files++;bytes+=st.size
    const mid=byPath.get(path.resolve(fp))
    if(mid&&pins.has(mid))pinned++
   }catch{}
  }
 }
 return {files,bytes,mb:Number((bytes/1048576).toFixed(1)),pinned,limitMB:cfg.cacheLimitMB}
}

function toggleYtFavorite(item){
 const mem=loadMemory()
 const list=Array.isArray(mem.ytFavorites)?mem.ytFavorites:[]
 const idx=list.findIndex(x=>x.kind===item.kind&&x.id===item.id)
 if(idx>=0)list.splice(idx,1)
 else list.unshift({kind:item.kind,id:item.id,title:String(item.title||'').slice(0,120),channel:String(item.channel||'').slice(0,80),thumb:item.thumb||'',embedUrl:item.embedUrl||'',watchUrl:item.watchUrl||''})
 mem.ytFavorites=list.slice(0,50)
 writeJsonAtomic(memoryPath(),mem)
 return mem
}

function evaluateLicense(licRaw){
 const lic=String(licRaw||'UNKNOWN').toUpperCase().trim()
 if(lic==='CC0'||lic==='PD'||lic==='PD/CC0'){
  return {license:lic,commercialAllowed:true,attributionRequired:false,syncAllowed:true,warning:'Không cam kết tránh tuyệt đối Content ID; luôn kiểm tra lại khi đăng nền tảng lớn.'}
 }
 if(/^CC-BY(-SA)?$/.test(lic)){
  return {license:lic,commercialAllowed:true,attributionRequired:true,syncAllowed:true,warning:'Được phép dùng thương mại nhưng BẮT BUỘC ghi công tác giả trong mô tả video.'}
 }
 if(lic.includes('NC')){
  return {license:lic,commercialAllowed:false,attributionRequired:true,syncAllowed:!lic.includes('ND'),warning:'Giấy phép Phi thương mại (NC) — không dùng cho video bật kiếm tiền hoặc quảng cáo.'}
 }
 if(lic.includes('ND')){
  return {license:lic,commercialAllowed:false,attributionRequired:true,syncAllowed:false,warning:'Giấy phép Không phái sinh (ND) — thận trọng khi đồng bộ hoặc cắt ghép vào video.'}
 }
 return {license:lic,commercialAllowed:null,attributionRequired:true,syncAllowed:null,warning:'Chưa xác định rõ giấy phép sử dụng. Hãy tự kiểm tra quyền bản quyền trước khi xuất bản.'}
}

function formatCredits(meta){
 if(!meta)return ''
 const parts=['Nhạc: '+(meta.title||'Không tên')]
 if(meta.artist)parts.push('Tác giả: '+meta.artist)
 if(meta.license)parts.push('Giấy phép: '+meta.license)
 if(meta.page||meta.url)parts.push('Nguồn: '+(meta.page||meta.url))
 return parts.join(' | ')
}

function metaPath(){return path.join(root,'data','music-meta.json')}
function memoryPath(){return path.join(root,'data','music-memory.json')}

function readJsonSafe(p,fallback){
 try{return fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):fallback}catch{return fallback}
}
function writeJsonAtomic(p,data){
 fs.mkdirSync(path.dirname(p),{recursive:true})
 const tmp=p+'.tmp'
 fs.writeFileSync(tmp,JSON.stringify(data,null,2),'utf8')
 fs.renameSync(tmp,p)
}

function getAllMeta(){return readJsonSafe(metaPath(),{})}
function saveMeta(mediaId,entry){
 if(!mediaId||!entry)return null
 const all=getAllMeta()
 const lic=evaluateLicense(entry.license)
 const rec={
  title:entry.title||'Không tên',
  artist:entry.artist||'Không rõ tác giả',
  source:entry.source||'web',
  url:entry.url||'',
  page:entry.page||'',
  ...lic,
  checkedAt:new Date().toISOString()
 }
 rec.credits=formatCredits(rec)
 all[mediaId]=rec
 writeJsonAtomic(metaPath(),all)
 return rec
}

function loadMemory(){
 const def={favorites:[],ytFavorites:[],moodCounts:{},volumes:[],recent:[],preferredMood:''}
 const m=readJsonSafe(memoryPath(),def)
 return {...def,...m,favorites:Array.isArray(m.favorites)?m.favorites:[],ytFavorites:Array.isArray(m.ytFavorites)?m.ytFavorites:[],moodCounts:m.moodCounts||{}}
}
function recordChoice({mediaId,mood,volume,category}={}){
 const mem=loadMemory()
 if(mood){mem.moodCounts[mood]=(mem.moodCounts[mood]||0)+1}
 else if(category){
  const map={electronic:'gaming',upbeat:'upbeat',cinematic:'cinematic',chill:'chill',piano:'emotional',vietnam:'vietnam'}
  const mk=map[category]
  if(mk)mem.moodCounts[mk]=(mem.moodCounts[mk]||0)+1
 }
 if(Number.isFinite(volume))mem.volumes=[...mem.volumes.slice(-19),Number(volume.toFixed(2))]
 if(mediaId)mem.recent=[mediaId,...mem.recent.filter(x=>x!==mediaId)].slice(0,25)
 const top=Object.entries(mem.moodCounts).sort((a,b)=>b[1]-a[1])[0]
 mem.preferredMood=top&&top[1]>=2?top[0]:''
 writeJsonAtomic(memoryPath(),mem)
 return mem
}
function toggleFavorite(mediaId){
 const mem=loadMemory()
 const idx=mem.favorites.indexOf(mediaId)
 if(idx>=0)mem.favorites.splice(idx,1);else mem.favorites.unshift(mediaId)
 mem.favorites=mem.favorites.slice(0,100)
 writeJsonAtomic(memoryPath(),mem)
 return mem
}
function clearMemory(){
 const mem={favorites:[],ytFavorites:[],moodCounts:{},volumes:[],recent:[],preferredMood:''}
 writeJsonAtomic(memoryPath(),mem)
 return mem
}
function storageStats(importsDir){
 let files=0,bytes=0
 if(fs.existsSync(importsDir)){
  for(const n of fs.readdirSync(importsDir)){
   if(!n.startsWith('music-'))continue
   try{const st=fs.statSync(path.join(importsDir,n));if(st.isFile()){files++;bytes+=st.size}}catch{}
  }
 }
 return {files,bytes,mb:Number((bytes/1048576).toFixed(1))}
}

module.exports={CATEGORIES,PROVIDERS,activeProviders,cacheMusicDir,loadConfig,saveConfig,publicConfig,isSafeHttpsUrl,registerTrack,parseOpenverse,parseYoutubeUrl,youtubeSearch,loadCustomCatalog,importCustomCatalog,search,getTrack,download,evaluateLicense,formatCredits,getAllMeta,saveMeta,loadMemory,recordChoice,toggleFavorite,toggleYtFavorite,clearMemory,storageStats,cacheStats,pruneCache,pinnedMediaIds}
