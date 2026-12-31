import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {createEngineManager} from '../backend/service.mjs';

async function freePort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}
async function until(check,limit=5000){const end=Date.now()+limit;while(Date.now()<end){if(await check())return;await new Promise(resolve=>setTimeout(resolve,25));}throw new Error('Timed out waiting for lifecycle transition');}
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-engine-test-'));

test('owned mock engine starts, serves, logs and stops; repeated start is idempotent',async()=>{
  const manager=createEngineManager({pollMs:25,terminate:child=>child.kill()});const port=await freePort();
  const options={exe:process.execPath,args:['-e',`require('http').createServer((q,s)=>s.end('ok')).listen(${port},'127.0.0.1');console.log('mock engine online')`],endpoint:`http://127.0.0.1:${port}`,logFile:path.join(temp,'helper.log')};
  try{const started=await manager.start('helper',options);assert.equal(started.status,'starting');assert.equal(started.owned,true);assert.equal((await manager.start('helper',options)).pid,started.pid);await until(()=>manager.snapshot('helper').ready);assert.match(manager.snapshot('helper').log,/mock engine online/);assert.equal(manager.stop('helper').status,'stopping');await until(()=>manager.snapshot('helper').status==='stopped');assert.equal(manager.snapshot('helper').owned,false);}finally{manager.shutdown();}
});

test('occupied port is not adopted or killed',async()=>{
  const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const manager=createEngineManager();
  try{await assert.rejects(manager.start('song',{exe:process.execPath,args:[],endpoint:`http://127.0.0.1:${server.address().port}`,logFile:path.join(temp,'collision.log')}),/already in use/);assert.equal(manager.stop('song').owned,false);assert.equal(server.listening,true);}finally{manager.shutdown();await new Promise(resolve=>server.close(resolve));}
});

test('startup failure reports stderr and shutdown stops owned children',async()=>{
  const manager=createEngineManager({pollMs:25,terminate:child=>child.kill()});const port=await freePort();
  await manager.start('song',{exe:process.execPath,args:['-e',`console.error('missing test model');process.exit(7)`],endpoint:`http://127.0.0.1:${port}`,logFile:path.join(temp,'failed.log')});
  await until(()=>manager.snapshot('song').status==='failed');assert.match(manager.snapshot('song').error,/missing test model/);assert.equal(manager.snapshot('song').owned,false);
  await manager.start('helper',{exe:process.execPath,args:['-e','setInterval(()=>{},1000)'],endpoint:`http://127.0.0.1:${await freePort()}`,logFile:path.join(temp,'shutdown.log')});manager.shutdown();await until(()=>manager.snapshot('helper').status==='stopped');
});

test('connection failures still enforce startup deadline',async()=>{
  const manager=createEngineManager({pollMs:20,terminate:child=>child.kill(),probe:async()=>{throw new Error('not listening');}});
  try{await manager.start('helper',{exe:process.execPath,args:['-e','setInterval(()=>{},1000)'],endpoint:`http://127.0.0.1:${await freePort()}`,logFile:path.join(temp,'timeout.log'),startupTimeoutMs:50});await until(()=>manager.snapshot('helper').status==='failed'&&!manager.snapshot('helper').owned);assert.match(manager.snapshot('helper').error,/did not become ready/);}finally{manager.shutdown();}
});
