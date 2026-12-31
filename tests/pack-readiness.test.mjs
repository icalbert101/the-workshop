import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {checkSongPack,checkHelperPack} from '../backend/pack-readiness.mjs';
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'workshop-pack-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}
async function put(root,name,data='x'){const p=path.join(root,name);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,data);return p;}
function tensor(){const header=Buffer.from(JSON.stringify({weight:{dtype:'F32',shape:[1],data_offsets:[0,4]}}));const first=Buffer.alloc(8);first.writeBigUInt64LE(BigInt(header.length));return Buffer.concat([first,header,Buffer.alloc(4)]);}
async function song(root){
  const prefix='engines/song/';
  for(const name of ['runtime/python.exe','runtime/python312.dll','runtime/python312._pth','runtime/Lib/site-packages/torch/__init__.py','source/acestep/api_server.py'])await put(root,prefix+name);
  for(const name of ['acestep-v15-turbo','vae','Qwen3-Embedding-0.6B','acestep-5Hz-lm-0.6B','acestep-5Hz-lm-1.7B']){
    const folder=prefix+'source/checkpoints/'+name+'/';await put(root,folder+'config.json','{}');await put(root,folder+(name==='vae'?'diffusion_pytorch_model':'model')+'.safetensors',tensor());
    if(name.startsWith('acestep-5Hz')||name.startsWith('Qwen3')){await put(root,folder+'tokenizer.json','{}');await put(root,folder+'tokenizer_config.json','{}');}
    if(name==='acestep-v15-turbo')for(const file of ['silence_latent.pt','configuration_acestep_v15.py','modeling_acestep_v15_turbo.py'])await put(root,folder+file);
  }
}
test('missing runtimes never report ready',async t=>{const root=await fixture(t);assert.equal((await checkSongPack(root)).installed,false);assert.equal((await checkHelperPack(root)).ready,false);});
test('song requires both planners and rejects nonempty truncated weights',async t=>{
  const root=await fixture(t);await song(root);assert.equal((await checkSongPack(root)).ready,true);
  await put(root,'engines/song/source/checkpoints/acestep-5Hz-lm-0.6B/model.safetensors',tensor().subarray(0,-1));assert.equal((await checkSongPack(root)).ready,false);
});
test('song shard index checks all shards and rejects traversal',async t=>{
  const root=await fixture(t);await song(root);const folder='engines/song/source/checkpoints/acestep-v15-turbo/';
  await put(root,folder+'model.safetensors.index.json',JSON.stringify({weight_map:{a:'shard-1.safetensors',b:'shard-2.safetensors'}}));
  await put(root,folder+'shard-1.safetensors',tensor());assert.equal((await checkSongPack(root)).ready,false);
  await put(root,folder+'shard-2.safetensors',tensor());assert.equal((await checkSongPack(root)).ready,true);
  await put(root,folder+'model.safetensors.index.json',JSON.stringify({weight_map:{a:'../model.safetensors'}}));assert.equal((await checkSongPack(root)).ready,false);
});
test('helper requires every manifest blob with its exact expected size',async t=>{
  const root=await fixture(t);await put(root,'engines/helper/ollama.exe');
  const digest='sha256:'+ 'a'.repeat(64), configDigest='sha256:'+'b'.repeat(64);
  const manifest={schemaVersion:2,config:{digest:configDigest,size:2},layers:[{digest,size:3}]};
  await put(root,'models/helper/manifests/registry.ollama.ai/library/qwen3.5/4b',JSON.stringify(manifest));
  await put(root,'models/helper/blobs/'+configDigest.replace(':','-'),'{}');assert.equal((await checkHelperPack(root)).ready,false);
  await put(root,'models/helper/blobs/'+digest.replace(':','-'),'xx');assert.equal((await checkHelperPack(root)).ready,false);
  await put(root,'models/helper/blobs/'+digest.replace(':','-'),'xxx');assert.equal((await checkHelperPack(root)).ready,true);
});
