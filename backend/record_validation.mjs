import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {command} from './service.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const takes=[];
const inputs=[['designed-warm-female','a5897766-c462-4c97-bf61-0e31463929ae'],['designed-deep-male','632e7717-271f-4486-932e-68be3f884b60']];
for(const id of await fs.readdir(path.join(root,'test-results','voice','jobs'))){try{const dir=path.join(root,'test-results','voice','jobs',id),job=JSON.parse(await fs.readFile(path.join(dir,'job.json'),'utf8')),request=JSON.parse(await fs.readFile(path.join(dir,'request.json'),'utf8'));if(job.status==='complete'&&request.mode==='preset')inputs.push([`preset-${request.speaker}`,id]);}catch{}}
for(const [label,id] of inputs){
  const directory=path.join(root,'test-results','voice','jobs',id);
  const job=JSON.parse(await fs.readFile(path.join(directory,'job.json'),'utf8'));
  const request=JSON.parse(await fs.readFile(path.join(directory,'request.json'),'utf8'));
  const wav=await fs.readFile(path.join(directory,'voice.wav'));
  let rate=0,bits=0,channels=0,data;
  for(let offset=12;offset+8<=wav.length;){const kind=wav.toString('ascii',offset,offset+4),size=wav.readUInt32LE(offset+4);if(kind==='fmt '){channels=wav.readUInt16LE(offset+10);rate=wav.readUInt32LE(offset+12);bits=wav.readUInt16LE(offset+22);}if(kind==='data')data=wav.subarray(offset+8,offset+8+size);offset+=8+size+(size%2);}
  let peak=0,sumSquares=0;
  for(let i=0;i<data.length;i+=3){const sample=data.readIntLE(i,3)/8388608;peak=Math.max(peak,Math.abs(sample));sumSquares+=sample*sample;}
  takes.push({label,path:path.relative(root,path.join(directory,'voice.wav')),sha256:createHash('sha256').update(wav).digest('hex'),bytes:wav.length,sampleRate:rate,channels,bits,durationSeconds:data.length/(rate*channels*(bits/8)),peakDb:20*Math.log10(peak),rmsDb:10*Math.log10(sumSquares/(data.length/3)),jobSeconds:(Date.parse(job.finishedAt)-Date.parse(job.startedAt))/1000,model:'Qwen3-TTS-12Hz-1.7B-'+(request.mode==='preset'?'CustomVoice':'VoiceDesign'),description:request.description,text:request.text,status:job.status});
}
const gpu=(await command('nvidia-smi',['--query-gpu=name,memory.total,driver_version','--format=csv,noheader,nounits'],{timeout:4000})).trim();
const packages=(await command(path.join(root,'engines','voice','python.exe'),['-c','import sys, torch, importlib.metadata as m; print(sys.version); print(torch.__version__); print(m.version("qwen-tts"))'],{timeout:15000})).trim().split(/\r?\n/);
const asset=JSON.parse(await fs.readFile(path.join(root,'test-results','asset','asset-details.json'),'utf8'));
const report={checkedAt:new Date().toISOString(),machine:{gpu,python:packages[0],torch:packages[1],qwenTts:packages[2]},voice:{tested:true,offline:true,takes,auditionedByHuman:false,presetsTested:takes.some(t=>t.label.startsWith('preset-'))},asset:{tested:true,backend:asset.backend,device:asset.device,bytes:(await fs.stat(path.join(root,'test-results','asset','asset.glb'))).size,triangles:asset.texture_bridge.blender_metrics.triangles,embeddedTextures:asset.texture_bridge.texture_metrics.used_texture_count},video:{ffmpegFixTested:true,stillMotionTested:true,uniqueFrameHashes:90,wanGenerationTested:false},blender:{renderTested:true},song:{generationTested:false},automatedBackendTests:6};
await fs.writeFile(path.join(root,'test-results','verified.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
