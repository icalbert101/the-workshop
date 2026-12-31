import fs from 'node:fs/promises';
import path from 'node:path';
import {startServer} from '../server.mjs';
const root=path.resolve('.'), resources=process.env.WORKSHOP_RESOURCES||path.join(root,'release','win-unpacked','resources');
const app=await startServer({engineRoot:resources,resourceDir:resources,dataDir:path.join(root,'test-results/handoff')});
const reports=[];
async function api(route,body){const response=await fetch(app.url+route,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-Workshop-Token':app.token},body:body===undefined?undefined:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(JSON.stringify(result));return result;}
async function run(request,cancel=false){
 let job=await api('/api/jobs',request),tick=0;
 if(cancel)await api('/api/jobs/'+job.id+'/cancel',{});
 while(['queued','running'].includes(job.status)){await new Promise(r=>setTimeout(r,2000));job=await api('/api/jobs/'+job.id);if(tick++%15===0)console.log(request.type+': '+job.status+' '+(job.log||'').slice(-180));}
 if(job.status!==(cancel?'cancelled':'complete'))throw new Error(JSON.stringify(job));
 if(request.answer&&!cancel&&(!job.result?.answer?.trim()||!job.result?.hits?.length))throw new Error('Helper did not return an answer based on passages.');
 reports.push({type:request.type,status:job.status,outputs:job.outputs,answer:job.result?.answer,seconds:Math.round((Date.parse(job.finishedAt)-Date.parse(job.startedAt))/1000)});
 return job;
}
try{
 await run({type:'song',prompt:'Instrumental warm guitar, relaxed drums, no vocals.',lyrics:'[Instrumental]',duration:15});
 await run({type:'project-search',folder:path.join(root,'tests'),question:'How does telemetry handle missing GPU readings?',answer:true});
 if((await api('/api/engines/song')).owned)throw new Error('Song process remained owned after switching to helper.');
 await run({type:'voice',text:'The Workshop is ready for our next idea.',voiceMode:'preset',speaker:'Ryan',language:'English'});
 if((await api('/api/engines/helper')).owned)throw new Error('Helper process remained owned after switching to voice.');
 await run({type:'project-search',folder:path.join(root,'tests'),question:'Explain telemetry tests.',answer:true},true);
 await run({type:'song',prompt:'Bright instrumental guitar.',duration:15},true);
 await run({type:'project-search',folder:path.join(root,'tests'),question:'How are missing GPU readings handled?',answer:true});
 await fs.writeFile(path.join(root,'test-results/handoff/verified.json'),JSON.stringify({passed:true,checkedAt:new Date().toISOString(),reports},null,2));
 console.log('PASS: same-app song → helper → voice, cancellation, and retry.');
}finally{app.shutdown();await new Promise(r=>app.server.close(r));}
