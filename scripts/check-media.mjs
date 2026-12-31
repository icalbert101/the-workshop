import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve('test-results/main-release');
const ffmpeg=process.env.WORKSHOP_FFMPEG || (process.env.WORKSHOP_RESOURCES ? path.join(process.env.WORKSHOP_RESOURCES,'tools','ffmpeg.exe') : 'ffmpeg');
const extra=process.argv.slice(2);
for(const name of extra.length?extra:['video-fix','video-create','render','voice']){
 const report=JSON.parse(await fs.readFile(path.join(root,name,'verification.json'),'utf8'));
 if(report.status!=='complete'||!report.outputs.length)throw new Error(name+' has no finished output.');
 for(const out of report.outputs){
  const result=spawnSync(ffmpeg,['-v','error','-i',out.path,'-f','null','-'],{encoding:'utf8',windowsHide:true,timeout:60000});
  if(result.status!==0)throw new Error(name+': '+(result.error?.message||result.stderr));
  console.log(name+': actual media decoded successfully ('+out.bytes+' bytes)');
 }
}
