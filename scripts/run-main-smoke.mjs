import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from '../server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const resources=process.env.WORKSHOP_RESOURCES||path.join(root,'release','win-unpacked','resources');
const type=process.argv[2];
const label=process.env.WORKSHOP_TEST_LABEL||'';
const folder=path.join(root,'test-results','main-release',(type||'unknown')+(label?'-'+label:''));
await fs.mkdir(folder,{recursive:true});
const app=await startServer({engineRoot:resources,resourceDir:resources,dataDir:folder});
const cases={
 'voice':{type:'voice',text:'This is your Workshop. Let us make something worth keeping.',voiceMode:'preset',speaker:'Ryan',language:'English'},
 'video-create':{type:'video-create',input:path.join(root,'test-results/backend/input.png'),duration:3},
 'video-fix':{type:'video-fix',input:path.join(root,'test-results/backend/input.mp4'),clean:true,sharpen:true,scale:2,smooth:true},
 'render':{type:'render',input:path.join(root,'test-results/backend/fixture.glb'),size:256,samples:16,angle:'high',background:'light',turntable:true},
 'project-search':{type:'project-search',folder:path.join(root,'tests'),question:'How does telemetry handle missing GPU readings?',answer:true},
 'video-generate':{type:'video-generate',prompt:'A little wooden sailboat floating slowly across a calm blue pond, sunny daylight, gentle water ripples, fixed camera.',width:512,height:288,frames:33,seed:2026},
 'song':{type:'song',prompt:'Instrumental warm acoustic guitar with soft drums, no vocals, upbeat and gentle.',lyrics:'[Instrumental]',duration:15},
 'asset':{type:'asset',input:path.join(root,'test-results/portable-asset-input.png'),description:'A small standalone game prop'},
};
if(cases[type]&&process.env.WORKSHOP_TEST_FRAMES)cases[type].frames=Number(process.env.WORKSHOP_TEST_FRAMES);
try{
 if(!cases[type])throw new Error('Choose one tool: '+Object.keys(cases).join(', '));
 const response=await fetch(app.url+'/api/jobs',{method:'POST',headers:{'Content-Type':'application/json','X-Workshop-Token':app.token},body:JSON.stringify(cases[type])});
 let job=await response.json();if(!response.ok)throw new Error(JSON.stringify(job));
 const id=job.id;let tick=0;
 while(['queued','running'].includes(job.status)){
  await new Promise(r=>setTimeout(r,2000));job=await fetch(app.url+'/api/jobs/'+id).then(r=>r.json());
  if(tick++%10===0)console.log(JSON.stringify({type,status:job.status,elapsedSeconds:job.startedAt?Math.round((Date.now()-Date.parse(job.startedAt))/1000):0,log:job.log?.slice(-450)}));
 }
 const result={type,label,frames:cases[type].frames,gpuMemoryLimitMB:Number(process.env.WORKSHOP_GPU_MEMORY_LIMIT_MB||0),status:job.status,error:job.error,seconds:Math.round((Date.parse(job.finishedAt)-Date.parse(job.startedAt))/1000),outputs:job.outputs,checkedAt:new Date().toISOString()};
 await fs.writeFile(path.join(folder,'verification.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 if(job.status!=='complete')process.exitCode=1;
}finally{app.shutdown();await new Promise(r=>app.server.close(r));}
