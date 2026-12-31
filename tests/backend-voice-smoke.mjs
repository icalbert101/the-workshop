// Manual hardware smoke test, intentionally not part of normal unit tests.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {handleApi,shutdown} from '../backend/service.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dataDir=path.join(root,'test-results','voice');
await fs.mkdir(dataDir,{recursive:true});
const server=http.createServer((req,res)=>handleApi(req,res,new URL(req.url,'http://localhost'),{root,dataDir}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
try{
  const modes=[{voiceMode:'design',description:'An adult woman with a warm, rich, slightly smoky voice. Natural conversational American English, calm and friendly.'},{voiceMode:'preset',speaker:'Ryan',description:'Speak warmly, naturally, and confidently.'}];
  if(process.argv.includes('--second-design'))modes[0].description='A mature male narrator with a deep, resonant baritone voice and a slightly gravelly texture. Calm, clear American English with a measured delivery.';
  const selected=process.argv.includes('--design-only')?modes.slice(0,1):process.argv.includes('--preset-only')?modes.slice(1):modes;
  for(const body of selected){
    const response=await fetch(base+'/api/jobs',{method:'POST',body:JSON.stringify({type:'voice',text:"The workshop is ready. Let's make something worth listening to.",language:'English',seed:42,...body})});
    assert.equal(response.status,202);let job=await response.json();let previous='';
    while(['queued','running'].includes(job.status)){await new Promise(r=>setTimeout(r,2000));job=await fetch(base+'/api/jobs/'+job.id).then(r=>r.json());if(job.log!==previous){console.log(job.log.slice(previous.length));previous=job.log;}}
    assert.equal(job.status,'complete',job.error);const wav=await fs.readFile(job.outputs[0].path);assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.toString('ascii',8,12),'WAVE');assert.ok(wav.length>24000);console.log(JSON.stringify({mode:body.voiceMode,path:job.outputs[0].path,bytes:wav.length}));
  }
}finally{shutdown();server.closeAllConnections();await new Promise(r=>server.close(r));}
