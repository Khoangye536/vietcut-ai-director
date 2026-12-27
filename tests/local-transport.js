'use strict'
// In-memory transport for isolated tests on hosts where TCP loopback is unavailable.
// No service changes. Each test process loads one disposable server copy.
const {Writable,Readable,PassThrough}=require('node:stream')
const {EventEmitter}=require('node:events'),path=require('node:path'),http=require('node:http')
let handler,host
function start(options){
 const proc=new EventEmitter()
 proc.stdout=new PassThrough();proc.stderr=new PassThrough()
 proc.exitCode=null;proc.kill=()=>{proc.exitCode=0;proc.emit('exit',0)}
 process.env.VIETCUT_PORT=options.env.VIETCUT_PORT
 if(options.env.VIETCUT_DRAFTS)process.env.VIETCUT_DRAFTS=options.env.VIETCUT_DRAFTS
 const original=http.createServer
 http.createServer=listener=>{
  const server=new EventEmitter()
  server.listen=(port,ip)=>{
   handler=listener;host=ip+':'+port;proc.stdout.write('In-memory server ready')
  }
  return server
 }
 try{require(path.resolve(options.cwd,'server.js'))}finally{http.createServer=original}
 return proc
}
async function request(url,options={}){
 const target=new URL(url)
 if(!handler||target.host!==host)throw Error('No test server for this host')
 const body=Buffer.from(options.body||'')
 const req=Readable.from([body])
 req.headers={...Object.fromEntries(new Headers(options.headers)),host}
 if(body.length)req.headers['content-length']=String(body.length)
 req.url=target.pathname+target.search;req.method=options.method||'GET'
 const headers=new Headers(),bytes=[]
 return new Promise((resolve,reject)=>{
  const res=new Writable({write(chunk,encoding,next){bytes.push(Buffer.from(chunk));next()}})
  res.setHeader=(k,v)=>headers.set(k,v)
  res.writeHead=(status,extra)=>{res.statusCode=status;res.headersSent=true;for(const [k,v] of Object.entries(extra))headers.set(k,v)}
  res.on('error',reject)
  res.on('finish',()=>resolve(new Response(Buffer.concat(bytes),{status:res.statusCode||200,headers})))
  Promise.resolve(handler(req,res)).catch(reject)
 })
}
async function connect(page,base){
 if(!process.env.VD_OFFLINE)return
 await page.route('**/*',async route=>{
  const req=route.request()
  if(new URL(req.url()).origin!==base)return route.abort()
  const resp=await request(req.url(),{method:req.method(),headers:req.headers(),body:req.postDataBuffer()})
  await route.fulfill({status:resp.status,headers:Object.fromEntries(resp.headers),body:Buffer.from(await resp.arrayBuffer())})
 })
}
module.exports={start:options=>process.env.VD_OFFLINE?start(options):require('node:child_process').spawn(process.execPath,['server.js'],options),
 fetch:process.env.VD_OFFLINE?request:global.fetch,connect}
