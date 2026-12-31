// Shared by the page and the local server: suggests a readable, unique name for a new asset.
const STOP=new Set(['a','an','the','of','with','and','or','in','on','at','to','for','is','are','it','its','my','your','our','this','that','from','by','into','onto','as','be','some','very','just','then','than','there','their','they','we','you','i','me','so','but','up','out','over','under','while','like','about','which','who','what','where','how','please','make','made','using','use','no','not','only','also','gentle','soft','slowly','slow',"let's",'lets','let',"it's","i'm","we're","you're","don't"]);
const LABELS={voice:'Voice Recording',song:'Song',asset:'3D Model','video-generate':'AI Video Scene','video-create':'Photo Animation','video-fix':'Cleaned Video',render:'Render','project-search':'Project Answer',game:'Game'};
const RESERVED=/^(con|prn|aux|nul|com\d|lpt\d)$/i;

const title=word=>word.charAt(0).toUpperCase()+word.slice(1);
function keyWords(text,limit=5){
 const words=String(text??'').replace(/\[[^\]]*\]/g,' ').replace(/[\u2018\u2019\u02bc]/g,"'").toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}']+/u).map(w=>w.replace(/^'+|'+$/g,'')).filter(w=>w&&!STOP.has(w)&&!/^\d+$/.test(w));
 const seen=new Set(),out=[];for(const w of words){if(seen.has(w))continue;seen.add(w);out.push(title(w));if(out.length>=limit)break;}
 return out.join(' ');
}
function fileStem(value){const base=String(value??'').split(/[\\/]/).pop()||'';return base.replace(/\.[^.]+$/,'').replace(/[_\-.]+/g,' ').replace(/\s+/g,' ').trim().split(' ').map(title).join(' ').slice(0,40).trim();}

export function cleanAssetName(value){
 let s=String(value??'').normalize('NFKC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,60).replace(/[. ]+$/,'').trim();
 if(RESERVED.test(s))s+=' Asset';
 return s;
}

export function suggestName(type,p={}){
 let name='';
 if(type==='voice')name=keyWords(p.text,5);
 else if(type==='song'||type==='video-generate')name=keyWords(p.prompt,5);
 else if(type==='project-search')name=keyWords(p.question,5);
 else if(type==='asset')name=keyWords(p.description,4)||fileStem(p.input);
 else if(type==='video-create')name=fileStem(p.input)&&fileStem(p.input)+' Motion';
 else if(type==='video-fix')name=fileStem(p.input)&&fileStem(p.input)+' Cleaned';
 else if(type==='render')name=fileStem(p.input)&&fileStem(p.input)+' Render';
 else if(type==='game')name=keyWords([p.hero,p.world,p.treasure].join(' '),5);
 return cleanAssetName(name)||LABELS[type]||'Untitled';
}

export function uniqueName(name,takenNames){
 const base=cleanAssetName(name)||'Untitled',taken=new Set([...takenNames].filter(Boolean).map(n=>String(n).toLowerCase()));
 let candidate=base,n=2;
 while(taken.has(candidate.toLowerCase())){const suffix=' '+n++;candidate=base.slice(0,60-suffix.length).trimEnd()+suffix;}
 return candidate;
}
