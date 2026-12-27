'use strict'
// Developer build only. Turn the verified MediaPipe landscape graph into fixed
// NHWC kernels. No executable model code is read from video files.
const fs=require('fs'),crypto=require('crypto'),cp=require('child_process')
process.chdir(__dirname)
const graph=fs.readFileSync('landscape.onnx')
if(crypto.createHash('sha1').update('blob '+graph.length+'\0').update(graph).digest('hex')!=='1fdedb18c754c882c0b310b7d8e8f952a811d9a5')throw Error('Expected MediaPipe landscape model')
const read=(function (bin) {
 function parse(b){
  let at=0, data={}
  function vari(){let i=0,n=0;while(at<b.length){let c=b[at++];n+=(c&127)*2**i;if(!(c&128))break;i+=7}return n}
  while(at<b.length){
   let id=vari(),key=id>>3,t=id&7,v
   if(t===0)v=vari()
   else if(t===2){let n=vari();v=b.subarray(at,at+n);at+=n}
   else if(t===5){v=new DataView(b.buffer,b.byteOffset+at,4).getFloat32(0,true);at+=4}
   else if(t===1){at+=8}
   else throw Error('bad type '+t)
   ;(data[key]??=[]).push(v)
  }
  return data
 }
 const asc=b=>b?String.fromCharCode(...b):'',graph=parse(parse(bin)[7][0])
 const tensors={}
 for(let b of graph[5]){let d=parse(b);tensors[asc(d[8][0])]={shape:d[1]||[],raw:d[9]?.[0],data:d[4]||d[5],type:d[2]?.[0]}}
 const nodes=graph[1].map(b=>{let d=parse(b),attrs={};for(let a of d[5]||[]){let f=parse(a);attrs[asc(f[1]?.[0])]=f[2]?.[0]??f[3]?.[0]??f[8]??asc(f[4]?.[0])}
 return {op:asc(d[4][0]),in:d[1].map(asc),out:asc(d[2][0]),attrs}})
 return {nodes,tensors}
})
const {nodes,tensors}=read(graph)
const names={'input_1':'input'},steps=[],weights=[]
let n=0
function add(v){
 const a=new Float32Array(v)
 const at=n;n+=a.length;weights.push(Buffer.from(a.buffer));return 'W+'+at
}
for(const [id,node] of nodes.entries()){
 const [src,kernel,bias]=node.in
 const x=names[src],y=names[kernel],name='f'+id
 const {op,attrs}=node
 names[node.out]=name
 const arg=(s)=>steps.push('auto& '+name+' = layers['+id+']; '+s+';')
 if(op==='Transpose'||op==='Reshape'){
   // All layout changes just swap channels first/last; reshapes are 1x1.
   names[node.out]=x;continue
 }
 if(op==='Conv'||op==='ConvTranspose'){
   const [O,C,H,B]=tensors[kernel].shape
   const old=Float32Array.from(new Float32Array(Uint8Array.from(tensors[kernel].raw).buffer))
   const bt=new Float32Array(Uint8Array.from(tensors[bias].raw).buffer)
   const reordered=[]
   for(let q=0;q<H*B;q++)for(let c=0;c<C;c++)for(let o=0;o<O;o++)reordered.push(old[(o*C+c)*H*B+q])
   const args=[name,x,add(reordered),add(bt),O,H,attrs.strides[0],attrs.pads?.[0]||0,attrs.group>1?1:0]
   if(op==='Conv')arg('conv('+args.join(',')+')')
   else arg('decode('+args.slice(0,4).join(',')+')')
 }else if(['GlobalAveragePool','ReduceMean'].includes(op))arg('avg('+name+','+x+')')
 else if(['HardSwish','Relu','Sigmoid'].includes(op))arg('unary('+name+','+x+','+op+')')
 else if(['Add','Mul'].includes(op))arg('combine('+name+','+x+','+y+','+(op==='Mul')+')')
 else if(op==='Resize')arg('up('+name+','+x+')')
 else throw Error(op)
}
fs.writeFileSync('network.inc','constexpr int N='+n+';\nfloat W[N];\nImage layers['+nodes.length+'];\nImage &run(Image &input){\n'+steps.join('\n')+'\nreturn '+names[nodes.at(-1).out]+';\n}\n')
fs.writeFileSync('portrait.bin',Buffer.concat(weights))
cp.execFileSync('g++',['-std=c++17','-O3','-ffast-math','-static','-s','portrait.cpp','-o','portrait.exe'],{stdio:'inherit'})
