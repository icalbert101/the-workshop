let currentJobs=[], pendingType=null, localError=null, hooks, signature='';
const awaitingJobs=new Map();
const busy=j=>j&&['queued','running','starting'].includes(j.status);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function initActivity(options){hooks=options;mountMeters();pollMeters();setInterval(pollMeters,2500);}
export function startActivity(type){pendingType=type;localError=null;hooks.clearPreview(type);signature='';renderActivity();}
export function acceptActivity(job){pendingType=null;awaitingJobs.set(job.id,job);currentJobs=[job,...currentJobs.filter(j=>j.id!==job.id)];renderActivity();}
export function failActivity(type,message){pendingType=null;localError={type,status:'failed',error:message,id:'request-failed'};renderActivity();}
export function updateActivity(jobs){for(const job of jobs)awaitingJobs.delete(job.id);currentJobs=[...awaitingJobs.values(),...jobs].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));renderActivity();}
export function mountActivity(){signature='';renderActivity();}
function renderActivity(){
 if(!hooks)return;
 const type=hooks.type(), form=document.querySelector('#tool-form');if(!form)return;
 const job=pendingType===type?{id:'starting',type,status:'starting'}:localError?.type===type?localError:currentJobs.find(j=>j.type===type);
 let panel=document.querySelector('#activity-panel');if(!panel){panel=document.createElement('section');panel.id='activity-panel';form.before(panel);}
 const running=busy(job), anyBusy=pendingType||currentJobs.some(busy);
 const button=form.querySelector('button[type="submit"]');if(button){button.dataset.idleLabel ||= button.textContent;button.disabled=!!anyBusy;button.classList.toggle('is-working',!!running);button.textContent=running?'● Working…':anyBusy?'Studio busy…':button.dataset.idleLabel;}
 form.setAttribute('aria-busy',String(!!running));
 if(!job){panel.hidden=true;return;}panel.hidden=false;
 const elapsed=job.startedAt?Math.max(0,Math.floor((Date.now()-new Date(job.startedAt))/1000)):0;
 const state=running?'working':job.status;
 panel.className='activity-panel '+state;
 const labels={working:'WORKING ON IT',complete:'FINISHED · SAVED',failed:'COULD NOT FINISH',cancelled:'STOPPED'};
 const detail=running?`${job.status==='queued'?'Waiting for the engine':'Making your new result'}.` : job.status==='complete'?'Your new result is below. It is also saved in Jobs.':job.status==='cancelled'?'Nothing new was saved. You can try again.':job.error||'Please check the engine and try again.';
 const messageKey=[job.id,state,detail].join(':');
 if(panel.dataset.messageKey!==messageKey){panel.dataset.messageKey=messageKey;panel.innerHTML=`<span class="activity-symbol" aria-hidden="true">${running?'<i></i><i></i><i></i>':job.status==='complete'?'✓':'!'}</span><div><strong role="status">${labels[state]||escape(state)}</strong><p>${escape(detail)} <span class="elapsed" aria-live="off"></span></p></div>`;}
 panel.querySelector('.elapsed').textContent=running&&elapsed?`${Math.floor(elapsed/60)}m ${elapsed%60}s elapsed`:'';
 if(type==='voice'&&!running&&job.status!=='complete'){const caption=document.querySelector('#wave-caption');if(caption)caption.textContent=job.status==='cancelled'?'TAKE STOPPED · READY TO TRY AGAIN':'NO NEW TAKE · CHECK THE MESSAGE ABOVE';}
 const next=[hooks.type(),job.id,job.status].join(':');
 if(next!==signature){signature=next;const output=document.querySelector('#inline-output');if(output){output.innerHTML=job.status==='complete'?`<div class="output-panel"><h3>YOUR FINISHED RESULT</h3>${hooks.outputHTML(job)}</div>`:'';}if(running){hooks.clearPreview(type);if(type==='voice'){const caption=document.querySelector('#wave-caption');if(caption)caption.textContent='MAKING YOUR NEW TAKE…';}}else if(type==='voice'&&job.status==='complete'&&job.outputs?.[0])hooks.attachAudio(job.outputs[0]);}
}
function mountMeters(){
 const bank=document.createElement('section');bank.className='meter-bank';bank.setAttribute('aria-label','Computer usage');
 bank.innerHTML='<div class="meter-bank-title">STUDIO LOAD <small>LIVE</small></div>'+['GPU','CPU','RAM'].map(name=>`<div class="analog-meter" id="meter-${name.toLowerCase()}" role="meter" aria-label="${name} ${name==='RAM'?'memory used':'busy'}" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 160 68" aria-hidden="true"><path class="meter-arc" d="M25 52 A62 62 0 0 1 135 52"/><path class="meter-ticks" d="M25 52l7-4 M40 31l5 6 M60 19l3 8 M80 16v8 M100 19l-3 8 M120 31l-5 6 M135 52l-7-4"/><text x="19" y="65">0</text><text x="74" y="12">50</text><text x="131" y="65">100</text><g class="meter-needle"><path d="M80 62V20"/><circle cx="80" cy="62" r="4"/></g></svg><div class="meter-readout"><b>${name}</b><output>—</output><small>${name==='RAM'?'MEMORY USED':'BUSY'}</small></div></div>`).join('')+'<p id="meter-memory">Waiting for readings…</p>';
 document.querySelector('#gpu-label').before(bank);
}
async function pollMeters(){
 let data;try{const r=await fetch('/api/telemetry');if(!r.ok)throw new Error('Unavailable');data=await r.json();}catch{data={};}
 for(const key of ['gpu','cpu','ram']){const el=document.querySelector('#meter-'+key);const value=data[key+'Percent'];const valid=Number.isFinite(value);el.classList.toggle('unavailable',!valid);el.querySelector('output').textContent=valid?Math.round(value)+'%':'—';el.style.setProperty('--needle-angle',`${valid?-65+value*1.3:-65}deg`);if(valid)el.setAttribute('aria-valuenow',String(value));else el.removeAttribute('aria-valuenow');el.setAttribute('aria-valuetext',valid?`${Math.round(value)} percent`:'Reading unavailable');}
 document.querySelector('#meter-memory').textContent=Number.isFinite(data.gpuMemoryPercent)?`GPU memory: ${Math.round(data.gpuMemoryPercent)}% used`:'GPU memory: unavailable';
}
