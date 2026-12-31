import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {handleApi,detectTools,shutdown} from '../backend/service.mjs';
import {suggestName,uniqueName,cleanAssetName} from '../ui/naming.js';

const appRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

test('names come from the input, stay readable and are safe as Windows file names',()=>{
  assert.equal(suggestName('voice',{text:'Welcome to the Workshop. Let’s make something yours.'}),'Welcome Workshop Something Yours');
  assert.equal(suggestName('song',{prompt:'[Verse] A warm indie folk song, fingerpicked guitar'}),'Warm Indie Folk Song Fingerpicked');
  assert.equal(suggestName('asset',{input:'C:\\pics\\treasure_chest-v2.png'}),'Treasure Chest V2');
  assert.equal(suggestName('render',{input:'C:/models/Goat Anthem.glb'}),'Goat Anthem Render');
  assert.equal(suggestName('game',{hero:'a fox',world:'a moon forest',treasure:'fallen stars'}),'Fox Moon Forest Fallen Stars');
  assert.equal(suggestName('video-generate',{prompt:''}),'AI Video Scene');
  assert.equal(cleanAssetName('bad:name?/\\*.. '),'bad name');
  assert.equal(cleanAssetName('CON'),'CON Asset');
  assert.ok(cleanAssetName('x'.repeat(200)).length<=60);
  assert.equal(uniqueName('Song',['song','Song 2']),'Song 3');
});

async function withApi(run){
  const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-names-'));
  const server=http.createServer((req,res)=>handleApi(req,res,new URL(req.url,'http://localhost'),{root:appRoot,dataDir}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=(route,body)=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(async r=>({status:r.status,body:await r.json()}));
  try{await run({base,post,dataDir});}finally{shutdown();await new Promise(r=>server.close(r));await fs.rm(dataDir,{recursive:true,force:true});}
}

test('saved games get unique names and a file named after them',async()=>{
  await withApi(async({base,post})=>{
    const cartridge={version:1,seed:1234,words:['a fox','a moon forest','grumpy robots','fallen stars','bright']};
    const first=await post('/api/games',{cartridge,name:'Fox Quest'});
    const second=await post('/api/games',{cartridge,name:'fox quest'});
    assert.equal(first.status,201);assert.equal(first.body.name,'Fox Quest');assert.equal(second.body.name,'fox quest 2');
    assert.equal(first.body.type,'game');assert.equal(first.body.outputs[0].name,'Fox Quest.json');
    const saved=await fetch(base+first.body.outputs[0].url).then(r=>r.json());assert.deepEqual(saved,cartridge);
    const bad=await post('/api/games',{cartridge:{...cartridge,words:['only one']}});assert.equal(bad.status,400);
    const runGame=await post('/api/jobs',{type:'game'});assert.equal(runGame.status,400,'games are saved, not run as jobs');
  });
});

test('finished files take the chosen name, and only one job runs at a time',async t=>{
  const tools=await detectTools({root:appRoot,dataDir:os.tmpdir()});
  if(!tools.ffmpeg){t.skip('FFmpeg is not available here.');return;}
  await withApi(async({base,post,dataDir})=>{
    const input=path.join(dataDir,'clip.mp4');
    const made=spawnSync(tools.ffmpeg,['-v','error','-f','lavfi','-i','testsrc=size=160x120:rate=10','-t','2','-pix_fmt','yuv420p','-y',input]);
    assert.equal(made.status,0);
    const started=await post('/api/jobs',{type:'video-fix',input,clean:true,sharpen:false,name:'Beach Day: Take/1'});
    assert.equal(started.status,202);assert.equal(started.body.name,'Beach Day Take 1');
    const blocked=await post('/api/jobs',{type:'video-fix',input});
    assert.equal(blocked.status,409,'a second job must be refused while one runs');
    let job=started.body;for(let i=0;i<120&&['queued','running'].includes(job.status);i++){await new Promise(r=>setTimeout(r,250));job=await fetch(`${base}/api/jobs/${job.id}`).then(r=>r.json());}
    assert.equal(job.status,'complete',job.error);
    assert.equal(job.outputs[0].name,'Beach Day Take 1.mp4');
    await fs.access(path.join(dataDir,'jobs',job.id,'Beach Day Take 1.mp4'));
    const served=await fetch(base+job.outputs[0].url);assert.equal(served.status,200);
    const next=await post('/api/jobs',{type:'video-fix',input,clean:true,sharpen:false});
    assert.equal(next.status,202);assert.equal(next.body.name,'Clip Cleaned');
  });
});
