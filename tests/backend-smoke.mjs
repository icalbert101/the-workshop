import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {handleApi,detectTools,command,shutdown} from '../backend/service.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dataDir=path.join(root,'test-results','backend');
await fs.mkdir(dataDir,{recursive:true});
const context={root,dataDir};
const tools=await detectTools(context);
const server=http.createServer((req,res)=>handleApi(req,res,new URL(req.url,'http://localhost'),context));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
async function job(body){const submitted=await fetch(base+'/api/jobs',{method:'POST',body:JSON.stringify(body)});assert.equal(submitted.status,202);let result=await submitted.json();while(['queued','running'].includes(result.status)){await new Promise(r=>setTimeout(r,400));result=await fetch(base+'/api/jobs/'+result.id).then(r=>r.json());}assert.equal(result.status,'complete',JSON.stringify(result));for(const output of result.outputs){const response=await fetch(base+output.url);assert.equal(response.status,200);assert.ok((await response.arrayBuffer()).byteLength>0);}console.log(body.type,result.outputs.map(x=>({name:x.name,bytes:x.bytes})));return result;}
try{
  if(tools.ffmpeg){const input=path.join(dataDir,'input.mp4'),image=path.join(dataDir,'input.png');await command(tools.ffmpeg,['-hide_banner','-nostdin','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=24','-t','0.5','-pix_fmt','yuv420p',input]);await command(tools.ffmpeg,['-hide_banner','-nostdin','-y','-f','lavfi','-i','testsrc2=size=640x360:rate=1','-frames:v','1',image]);await job({type:'video-fix',input});const video=await job({type:'video-create',input:image,duration:3});const hashes=await command(tools.ffmpeg,['-hide_banner','-nostdin','-i',video.outputs[0].path,'-f','framemd5','-']);const frameHashes=hashes.split(/\r?\n/).filter(line=>/^0,/.test(line)).map(line=>line.split(',').at(-1).trim());assert.ok(new Set(frameHashes).size>10,'The still-image video must actually move.');console.log('Verified changing frames:',new Set(frameHashes).size);}
  if(tools.blender){const fixture=path.join(dataDir,'fixture.glb');await command(tools.blender,['--background','--factory-startup','--python-expr',`import bpy; bpy.ops.export_scene.gltf(filepath=${JSON.stringify(fixture)})`]);await job({type:'render',input:fixture,size:256,samples:16});}
  await job({type:'project-search',folder:path.join(root,'backend'),question:'voice'});
}finally{shutdown();await new Promise(r=>server.close(r));}
