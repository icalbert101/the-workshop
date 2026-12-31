// Real local generation test. Starts and stops only its own ACE-Step child.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=process.cwd(), source=path.join(root,'engines/song/source');
const python=process.argv[2];
if(!python)throw new Error('Pass the isolated song Python executable.');
const vocals=process.argv.includes('--vocals');
const folder=path.join(root,vocals?'test-results/song-vocals':'test-results/song');await fs.mkdir(folder,{recursive:true});
const port=18001, base=`http://127.0.0.1:${port}`;
try{await fetch(`${base}/health`);throw new Error('Test port is already in use.');}catch(e){if(e.message==='Test port is already in use.')throw e;}
const child=spawn(python,['-m','acestep.api_server','--host','127.0.0.1','--port',String(port)],{cwd:source,windowsHide:true,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',PYTHONUNBUFFERED:'1',HF_HUB_OFFLINE:'1',ACESTEP_CHECKPOINTS_DIR:path.join(source,'checkpoints'),ACESTEP_LM_BACKEND:'pt',ACESTEP_INIT_LLM:'true',ACESTEP_LM_MODEL_PATH:'acestep-5Hz-lm-1.7B',ACESTEP_NO_INIT:'false',ACESTEP_OFFLOAD_TO_CPU:'true',ACESTEP_OFFLOAD_DIT_TO_CPU:'true',ACESTEP_LM_OFFLOAD_TO_CPU:'true',ACESTEP_USE_FLASH_ATTENTION:'false'}});
let log='',spawnError;child.on('error',e=>spawnError=e);child.stdout.on('data',b=>{log+=b;process.stdout.write(b)});child.stderr.on('data',b=>{log+=b;process.stderr.write(b)});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const post=async(route,body)=>{const res=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!res.ok)throw new Error(await res.text());return res.json()};
try{
  let ready=false;for(let i=0;i<240;i++){if(spawnError)throw spawnError;if(child.exitCode!==null)throw new Error(`Engine exited ${child.exitCode}`);try{const r=await fetch(base+'/health');if(r.ok){ready=true;break}}catch{}await sleep(2000)}
  if(!ready)throw new Error('Engine did not start in 8 minutes.');
  const request={prompt:vocals?'Cheerful indie pop song, warm male singing voice, clear English lyrics, acoustic guitar, bass and steady drums':'Instrumental upbeat retro funk, warm electric piano, clean bass guitar, lively drums, cheerful home workshop mood, no vocals',lyrics:vocals?'[Verse]\nTurn the dial and let it glow\nBuild a little world we know\n[Chorus]\nMake it sing and make it shine\nYour idea and a little time':'[Instrumental]',audio_duration:15,batch_size:1,audio_format:'wav',thinking:true,inference_steps:8};
  const started=Date.now();const submitted=await post('/release_task',request);const id=submitted.data?.task_id;if(!id)throw new Error(JSON.stringify(submitted));
  let entry;for(let i=0;i<600;i++){const answer=await post('/query_result',{task_id_list:[id]});const item=answer.data?.[0];if(item?.status===2)throw new Error(JSON.stringify(item));if(item?.status===1){const results=typeof item.result==='string'?JSON.parse(item.result):item.result;entry=(Array.isArray(results)?results:[results]).find(x=>x?.file||x?.audio_path);break}await sleep(2000)}
  if(!entry)throw new Error('No generated song returned.');const url=new URL(entry.file||`/v1/audio?path=${encodeURIComponent(entry.audio_path)}`,base);if(url.origin!==base)throw new Error('Engine returned external audio.');const res=await fetch(url);if(!res.ok)throw new Error('Audio fetch failed.');const bytes=Buffer.from(await res.arrayBuffer());if(bytes.subarray(0,4).toString()!=='RIFF')throw new Error('Expected real WAV output.');await fs.writeFile(path.join(folder,'song.wav'),bytes);await fs.writeFile(path.join(folder,'verified.json'),JSON.stringify({testedAt:new Date().toISOString(),request,taskId:id,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),elapsedSeconds:(Date.now()-started)/1000,python,source},null,2));console.log(`SONG VERIFIED: ${bytes.length} bytes`);
}finally{child.kill();await fs.writeFile(path.join(folder,'engine.log'),log);}
