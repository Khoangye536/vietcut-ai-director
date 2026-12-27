import {getLlama,LlamaChatSession} from 'node-llama-cpp'
import {fileURLToPath} from 'node:url'
const {prompt,allowed,large}=JSON.parse(await new Promise(resolve=>{let input='';process.stdin.setEncoding('utf8').on('data',s=>input+=s).on('end',()=>resolve(input))}))
const llama=await getLlama({gpu:false,build:'never',progressLogs:false})
const model=await llama.loadModel({modelPath:fileURLToPath(new URL(large?'./qwen15.gguf':'./qwen05.gguf',import.meta.url))})
const context=await model.createContext({contextSize:1024,threads:3,batchSize:64})
try{
 const grammar=await llama.createGrammarForJsonSchema({type:'object',properties:{edits:{type:'array',items:{enum:allowed},minItems:1,maxItems:3}}})
 const chat=new LlamaChatSession({contextSequence:context.getSequence(),systemPrompt:'Chọn lệnh dựng video phù hợp yêu cầu. Chỉ trả JSON {"edits":["glitch"]}. Danh sách: '+allowed.join(', ')})
 const answer=await chat.prompt(prompt.slice(0,300),{grammar,temperature:0,maxTokens:65})
 const result=JSON.parse(answer)
 const norm=s=>s.toLowerCase().normalize('NFC')
 const requested=allowed.filter(x=>norm(prompt).split(/[,.;!?]/).some(part=>!/(không|đừng|bỏ|tránh)/.test(part)&&(' '+part+' ').includes(' '+x+' ')))
 const edits=[...new Set([...requested,...result.edits])].slice(0,3)
 console.log('VC_RESULT='+JSON.stringify({edits}))
}finally{await context.dispose();await model.dispose();await llama.dispose()}