'use strict'
// Run from any working directory with node tests/run.js. No package install.
const {spawnSync}=require('node:child_process')
const path=require('node:path')
const suites=['director','manager','unified','editor','audio','media','layers','api','draft','motion','fx','check']
const failed=[],begin=Date.now()
for(const name of suites){
 console.log('\n=== '+name+'.js ===')
 const result=spawnSync(process.execPath,[path.join(__dirname,name+'.js')],{
  cwd:path.dirname(__dirname),windowsHide:true,stdio:'inherit'
 })
 if(result.error)console.error(result.error.message)
 if(result.status!==0)failed.push(name)
}
console.log('\n'+(suites.length-failed.length)+'/'+suites.length+' suites passed in '+((Date.now()-begin)/1000).toFixed(1)+' s')
if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1}
