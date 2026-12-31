import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {configuration,handleApi} from '../backend/service.mjs';

test('blank saved engine addresses auto-detect, preserving custom addresses and settings',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-defaults-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const context={root,dataDir:root};await fs.writeFile(path.join(root,'settings.json'),JSON.stringify({songUrl:' ',ollamaUrl:'',ffmpeg:'keep-this-path'}));
  let result=await configuration(context);assert.equal(result.songUrl,'http://127.0.0.1:8001');assert.equal(result.ollamaUrl,'http://127.0.0.1:11434');assert.equal(result.ffmpeg,'keep-this-path');
  await fs.mkdir(path.join(root,'engines/helper'),{recursive:true});await fs.writeFile(path.join(root,'engines/helper/ollama.exe'),'fixture');
  result=await configuration(context);assert.equal(result.ollamaUrl,'http://127.0.0.1:11435');
  await fs.writeFile(path.join(root,'settings.json'),JSON.stringify({songUrl:'http://localhost:18001',ollamaUrl:'http://127.0.0.1:19000'}));
  result=await configuration(context);assert.equal(result.songUrl,'http://localhost:18001');assert.equal(result.ollamaUrl,'http://127.0.0.1:19000');
});

test('saving blank addresses persists defaults without allowing remote endpoints',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-save-defaults-'));
  await fs.mkdir(path.join(root,'engines/helper'),{recursive:true});await fs.writeFile(path.join(root,'engines/helper/ollama.exe'),'fixture');
  const server=http.createServer((req,res)=>handleApi(req,res,new URL(req.url,'http://localhost'),{root,dataDir:root}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await fs.rm(root,{recursive:true,force:true});});
  const post=body=>fetch(`http://127.0.0.1:${server.address().port}/api/settings`,{method:'POST',body:JSON.stringify(body)});
  let response=await post({songUrl:'',ollamaUrl:'   '});assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.songUrl,'http://127.0.0.1:8001');assert.equal(result.ollamaUrl,'http://127.0.0.1:11435');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root,'settings.json'),'utf8')),result);
  response=await post({songUrl:'https://example.com'});assert.equal(response.status,400);
  assert.equal((await configuration({root,dataDir:root})).songUrl,'http://127.0.0.1:8001');
});
