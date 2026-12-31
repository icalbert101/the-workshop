// File completeness only. GPU compatibility and successful inference are separate checks.
import fs from 'node:fs/promises';
import path from 'node:path';

async function file(p){const s=await fs.stat(p);if(!s.isFile()||s.size===0)throw new Error(`Missing or empty ${path.basename(p)}`);return s;}
async function present(p){try{await file(p);return true;}catch{return false;}}
async function json(p){await file(p);return JSON.parse(await fs.readFile(p,'utf8'));}
function localFile(root,name){if(typeof name!=='string'||path.isAbsolute(name)||name.includes('\\')||name.split('/').some(x=>x==='..'||x===''))throw new Error('Unsafe model shard path.');const p=path.resolve(root,name);if(!p.startsWith(path.resolve(root)+path.sep))throw new Error('Unsafe model shard path.');return p;}
async function safetensors(p){
  const stat=await file(p),handle=await fs.open(p,'r');
  try{
    const first=Buffer.alloc(8);if((await handle.read(first,0,8,0)).bytesRead!==8)throw new Error('Incomplete weights header.');
    const length=Number(first.readBigUInt64LE());if(!Number.isSafeInteger(length)||length<2||length>16*1024*1024||length+8>=stat.size)throw new Error('Incomplete weights header.');
    const header=Buffer.alloc(length);if((await handle.read(header,0,length,8)).bytesRead!==length)throw new Error('Incomplete weights header.');
    const entries=Object.entries(JSON.parse(header.toString())).filter(([k])=>k!=='__metadata__');
    if(!entries.length)throw new Error('No tensors in weights file.');
    let end=0;for(const [,tensor]of entries){const offsets=tensor.data_offsets;if(!Array.isArray(offsets)||offsets.length!==2||!offsets.every(Number.isSafeInteger)||offsets[0]<0||offsets[1]<offsets[0])throw new Error('Invalid tensor offsets.');end=Math.max(end,offsets[1]);}
    if(end+8+length!==stat.size)throw new Error('Truncated or damaged model weights.');
  }finally{await handle.close();}
}
async function weights(root,base){
  const index=path.join(root,base+'.safetensors.index.json');
  if(await present(index)){
    const data=await json(index),names=[...new Set(Object.values(data.weight_map||{}))];if(!names.length)throw new Error('Empty model shard index.');
    for(const name of names)await safetensors(localFile(root,name));
  }else await safetensors(path.join(root,base+'.safetensors'));
}
export async function checkSongPack(root){
  const engine=path.join(root,'engines/song'),installed=await present(path.join(engine,'runtime/python.exe'));
  if(!installed)return {installed:false,ready:false,detail:'Install the song engine.'};
  try{
    for(const name of ['runtime/python312.dll','runtime/python312._pth','runtime/Lib/site-packages/torch/__init__.py','source/acestep/api_server.py'])await file(path.join(engine,name));
    for(const model of ['acestep-v15-turbo','vae','Qwen3-Embedding-0.6B','acestep-5Hz-lm-0.6B','acestep-5Hz-lm-1.7B']){
      const folder=path.join(engine,'source/checkpoints',model);await json(path.join(folder,'config.json'));
      await weights(folder,model==='vae'?'diffusion_pytorch_model':'model');
      if(model.startsWith('acestep-5Hz')||model.startsWith('Qwen3')){await file(path.join(folder,'tokenizer.json'));await json(path.join(folder,'tokenizer_config.json'));}
      if(model==='acestep-v15-turbo')for(const name of ['silence_latent.pt','configuration_acestep_v15.py','modeling_acestep_v15_turbo.py'])await file(path.join(folder,name));
    }
    return {installed:true,ready:true,detail:'Song pack files checked. Starts automatically when you make a song.'};
  }catch(error){return {installed:true,ready:false,detail:`Song pack incomplete: ${error.message}`};}
}
export async function checkHelperPack(root){
  const installed=await present(path.join(root,'engines/helper/ollama.exe'));
  if(!installed)return {installed:false,ready:false,detail:'Install the project helper engine.'};
  try{
    const models=path.join(root,'models/helper');
    const manifest=await json(path.join(models,'manifests/registry.ollama.ai/library/qwen3.5/4b'));
    if(manifest.schemaVersion!==2||!manifest.config||!Array.isArray(manifest.layers)||!manifest.layers.length)throw new Error('Invalid model manifest.');
    for(const entry of [manifest.config,...manifest.layers]){
      if(!/^sha256:[a-f0-9]{64}$/.test(entry.digest)||!Number.isSafeInteger(entry.size)||entry.size<=0)throw new Error('Invalid blob manifest entry.');
      const stat=await file(path.join(models,'blobs',entry.digest.replace(':','-')));
      if(stat.size!==entry.size)throw new Error(`Incomplete model blob ${entry.digest.slice(0,19)}.`);
    }
    return {installed:true,ready:true,detail:'Helper model files checked. Starts automatically when you ask for an answer.'};
  }catch(error){return {installed:true,ready:false,detail:`Helper pack incomplete: ${error.message}`};}
}
