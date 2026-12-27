'use strict'
const crypto=require('node:crypto'),{spawn}=require('node:child_process')
const identity=crypto.createHash('sha256').update(__dirname.toLowerCase()).digest('hex').slice(0,16)
const base='http://127.0.0.1:'
const check=async port=>{
 try{return await (await fetch(base+port+'/health',{signal:AbortSignal.timeout(1400)})).json()}catch(e){return e?.cause?.code==='ECONNREFUSED'?null:{}}
}
function launch(port){
 const url=base+port+(process.argv.includes('--draft')?'/?draft=1':'/')
 console.log('VietCut Studio   '+url)
 if(process.argv.includes('--no-browser'))return
 const proc=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'})
 proc.on('error',()=>console.log('Mo dia chi tren bang trinh duyet.'))
 proc.unref()
}
async function start(){
 for(let port=4178;port<4189;port++){
  const status=await check(port)
  if(status?.app==='VietCut'&&status.instance===identity)return launch(port)
  if(status)continue
  process.env.VIETCUT_PORT=String(port)
  require('./server')
  for(let i=0;i<50;i++){
    await new Promise(resolve=>setTimeout(resolve,220))
    if((await check(port))?.instance===identity)return launch(port)
  }
  throw Error('Khoi dong qua lau. Kiem tra FFmpeg va FFprobe.')
 }
 throw Error('Cong 4178-4188 dang ban.')
}
start().catch(e=>{console.error(e);process.exit(1)})
