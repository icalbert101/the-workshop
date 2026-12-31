import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {startServer} from '../server.mjs';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate,message,timeout=8000){const end=Date.now()+timeout;while(Date.now()<end){const value=await predicate();if(value)return value;await sleep(25);}throw new Error(message);}
async function fixture(t,mode){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-helper-cancel-'));
  const project=path.join(root,'project');await fs.mkdir(project);await fs.writeFile(path.join(project,'notes.md'),'The lighthouse needs blue paint.\n');
  const state={generates:0,tags:0,aborted:false,tagsResponse:null};
  const helper=http.createServer(async(req,res)=>{
    if(req.url==='/api/tags'){
      state.tags++;if(mode==='hold-tags'){state.tagsResponse=res;return;}
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({models:[{name:'fixture:1'}]}));return;
    }
    if(req.url==='/api/generate'){
      for await(const chunk of req){}state.generates++;
      res.on('close',()=>{if(!res.writableEnded)state.aborted=true;});
      if(mode==='empty'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({response:'  '}));}
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise(resolve=>helper.listen(0,'127.0.0.1',resolve));
  const app=await startServer({engineRoot:root,resourceDir:root,dataDir:path.join(root,'data')});
  t.after(async()=>{app.shutdown();app.server.closeAllConnections();helper.closeAllConnections();await Promise.all([new Promise(r=>app.server.close(r)),new Promise(r=>helper.close(r))]);await fs.rm(root,{recursive:true,force:true});});
  const api=async(route,body)=>{
    const response=await fetch(app.url+route,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-Workshop-Token':app.token},body:body===undefined?undefined:JSON.stringify(body)});
    const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;
  };
  await api('/api/settings',{ollamaUrl:`http://127.0.0.1:${helper.address().port}`,ollamaModel:'fixture:1'});
  const submit=answer=>api('/api/jobs',{type:'project-search',folder:project,question:'lighthouse',answer});
  const terminal=id=>until(async()=>{const job=await api('/api/jobs/'+id);return ['cancelled','complete','failed'].includes(job.status)?job:null;},'Job did not reach a terminal state promptly.');
  return {state,api,submit,terminal};
}

test('active helper answer cancellation aborts HTTP and permits the next plain search',{timeout:15000},async t=>{
  const {state,api,submit,terminal}=await fixture(t,'hold-generation');
  const job=await submit(true);await until(()=>state.generates===1,'Helper generation was not requested.');
  const started=Date.now();await api(`/api/jobs/${job.id}/cancel`,{});
  const cancelled=await terminal(job.id);assert.equal(cancelled.status,'cancelled');assert.ok(Date.now()-started<3000,'Cancel must not wait for the ten-minute inference timeout.');
  await until(()=>state.aborted,'Helper HTTP connection was not aborted.',3000);
  assert.deepEqual(cancelled.outputs,[]);
  const next=await submit(false),done=await terminal(next.id);assert.equal(done.status,'complete',done.error);assert.equal(done.result.hits[0].file,'notes.md');assert.equal(state.generates,1);
});

test('cancellation while helper readiness is pending never starts generation',{timeout:15000},async t=>{
  const {state,api,submit,terminal}=await fixture(t,'hold-tags');
  const job=await submit(true);await until(()=>state.tagsResponse,'Helper readiness probe did not arrive.');
  await api(`/api/jobs/${job.id}/cancel`,{});
  state.tagsResponse.setHeader('Content-Type','application/json');state.tagsResponse.end(JSON.stringify({models:[{name:'fixture:1'}]}));
  assert.equal((await terminal(job.id)).status,'cancelled');assert.equal(state.generates,0);
});

test('empty helper responses fail instead of producing a false completed answer',{timeout:15000},async t=>{
  const {state,submit,terminal}=await fixture(t,'empty');
  const job=await submit(true),done=await terminal(job.id);
  assert.equal(done.status,'failed');assert.match(done.error,/no answer/i);assert.deepEqual(done.outputs,[]);assert.equal(state.generates,1);
});
