import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {handleApi,within,searchProject,videoFilters,command,shutdown} from '../backend/service.mjs';

test('file containment rejects sibling prefix and parent traversal',()=>{
  const root=path.resolve('safe');
  assert.equal(within(root,path.join(root,'file.wav')),true);
  assert.equal(within(root,path.resolve('safe-other/file.wav')),false);
  assert.equal(within(root,path.join(root,'..','outside.wav')),false);
});
test('project search returns real source lines and skips dependencies',async()=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-search-'));
  try{await fs.mkdir(path.join(folder,'node_modules'));await fs.writeFile(path.join(folder,'notes.md'),'First line\nThe lighthouse needs blue paint.\n');await fs.writeFile(path.join(folder,'node_modules','noise.md'),'lighthouse '.repeat(20));const result=await searchProject(folder,'lighthouse');assert.equal(result.hits.length,1);assert.equal(result.hits[0].file,'notes.md');assert.equal(result.hits[0].line,2);}finally{await fs.rm(folder,{recursive:true});}
});
test('video options select actual filters and do not interpolate user filter text',()=>{
  assert.match(videoFilters({smooth:true,scale:2}),/minterpolate=fps=60/);
  assert.equal(videoFilters({clean:false,sharpen:false,scale:'evil'}),'null');
});
test('API rejects external engines, unknown job types and unsafe output paths',async()=>{
  const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-api-'));
  const server=http.createServer((req,res)=>handleApi(req,res,new URL(req.url,'http://localhost'),{root:path.resolve('work/WorkshopSuite'),dataDir}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
  try{let r=await fetch(base+'/api/settings',{method:'POST',body:JSON.stringify({songUrl:'https://example.com'})});assert.equal(r.status,400);r=await fetch(base+'/api/jobs',{method:'POST',body:JSON.stringify({type:'execute-shell'})});assert.equal(r.status,400);r=await fetch(base+'/api/output/x/..%5Csecret.json');assert.equal(r.status,400);}finally{await new Promise(resolve=>server.close(resolve));await fs.rm(dataDir,{recursive:true});}
});
test('only one concurrent job is accepted and saved outputs support seeking',async()=>{
  const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-jobs-'));
  await fs.writeFile(path.join(dataDir,'note.md'),'A real lighthouse note.');
  const server=http.createServer((req,res)=>handleApi(req,res,new URL(req.url,'http://localhost'),{root:path.resolve('work/WorkshopSuite'),dataDir}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
  try{
    const create=()=>fetch(base+'/api/jobs',{method:'POST',body:JSON.stringify({type:'project-search',folder:dataDir,question:'lighthouse'})});
    const responses=await Promise.all([create(),create()]);assert.deepEqual(responses.map(r=>r.status).sort(),[202,409]);
    let job=await responses.find(r=>r.status===202).json();
    for(let attempt=0;attempt<100&&['queued','running'].includes(job.status);attempt++){await new Promise(r=>setTimeout(r,100));job=await fetch(base+'/api/jobs/'+job.id).then(r=>r.json());}
    assert.equal(job.status,'complete',job.error);assert.equal(job.result.hits[0].file,'note.md');
    const media=await fetch(base+job.outputs[0].url,{headers:{Range:'bytes=0-9'}});assert.equal(media.status,206);assert.equal((await media.arrayBuffer()).byteLength,10);
    assert.ok((await fs.stat(path.join(dataDir,'jobs',job.id,'job.json'))).isFile());
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await fs.rm(dataDir,{recursive:true});}
});
test('shutdown terminates a running tool instead of leaving it behind',async()=>{
  const running=command(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:5000});
  const result=assert.rejects(running,/Tool exited/);
  await new Promise(r=>setTimeout(r,100));shutdown();await result;
});
