import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2]||'.');
const engine=path.join(root,'engines/helper');
const folder=path.resolve('test-results/helper');await fs.mkdir(path.join(folder,'state'),{recursive:true});
const url='http://127.0.0.1:11436';
try{await fetch(url+'/api/version',{signal:AbortSignal.timeout(1500)});throw new Error('Test port already in use.');}catch(e){if(e.message==='Test port already in use.')throw e;}
const child=spawn(path.join(engine,'ollama.exe'),['serve'],{cwd:engine,windowsHide:true,env:{...process.env,OLLAMA_HOST:'127.0.0.1:11436',OLLAMA_MODELS:path.join(root,'models/helper'),OLLAMA_NO_CLOUD:'1',OLLAMA_NOHISTORY:'1',OLLAMA_CONTEXT_LENGTH:'4096',OLLAMA_NUM_PARALLEL:'1',OLLAMA_MAX_LOADED_MODELS:'1',OLLAMA_KEEP_ALIVE:'0',USERPROFILE:path.join(folder,'state')}});
let log='',error;child.on('error',e=>error=e);child.stdout.on('data',b=>log=(log+b).slice(-100000));child.stderr.on('data',b=>log=(log+b).slice(-100000));
try{
  let version;for(let i=0;i<60;i++){if(error)throw error;if(child.exitCode!==null)throw new Error('Private helper exited.');try{const r=await fetch(url+'/api/version');if(r.ok){version=await r.json();break}}catch{}await new Promise(r=>setTimeout(r,1000))}assert.ok(version,'Private helper startup timed out.');
  const prompt='Use only this project note: The brass lighthouse needs blue paint. Its keeper is Mira. Answer in one short sentence: What color paint does the lighthouse need, and who is its keeper?';
  const started=Date.now();const response=await fetch(url+'/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',prompt,stream:false,think:false,keep_alive:0,options:{num_ctx:4096,num_predict:100,temperature:0}}),signal:AbortSignal.timeout(300000)});
  assert.ok(response.ok,await response.clone().text());const answer=await response.json();assert.match(answer.response,/blue/i);assert.match(answer.response,/Mira/i);assert.ok(answer.done);const record={testedAt:new Date().toISOString(),version,root,prompt,response:answer.response,elapsedSeconds:(Date.now()-started)/1000,evalCount:answer.eval_count,model:answer.model};await fs.writeFile(path.join(folder,'verified.json'),JSON.stringify(record,null,2));console.log(JSON.stringify(record,null,2));
}finally{
  if(child.pid){await new Promise(resolve=>{const killer=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});killer.on('error',resolve);killer.on('exit',resolve)})}
  await fs.writeFile(path.join(folder,'engine.log'),log);
}
