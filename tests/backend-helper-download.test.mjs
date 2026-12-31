import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const script=path.resolve('backend/helper-download.ps1');
test('helper archive validates completed bytes without network and rejects tampering',async()=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-helper-check-'));const archive=path.join(folder,'sample.zip');
  try{
    const bytes=Buffer.from('small deterministic archive fixture');await fs.writeFile(archive,bytes);const hash=createHash('sha256').update(bytes).digest('hex');
    const run=(url,digest,size=bytes.length)=>spawnSync('powershell.exe',['-NoProfile','-File',script,'-Url',url,'-Archive',archive,'-Size',String(size),'-Sha256',digest],{encoding:'utf8',windowsHide:true});
    const url='https://github.com/ollama/ollama/releases/download/test/ollama-windows-amd64.zip';
    const valid=run(url,hash);assert.equal(valid.status,0,valid.stderr);assert.match(valid.stdout,/checksum verified/);
    assert.notEqual(run(url,'0'.repeat(64)).status,0);assert.notEqual(run('https://example.com/archive.zip',hash).status,0);assert.notEqual(run(url,hash,1).status,0);assert.deepEqual(await fs.readFile(archive),bytes);
  }finally{await fs.rm(folder,{recursive:true})}
});
