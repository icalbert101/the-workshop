import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {createTelemetry} from './backend/telemetry.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav','.mp4':'video/mp4','.json':'application/json'};
export async function startServer(options={}) {
  const dataDir=options.dataDir || path.join(root,'data');
  fs.mkdirSync(dataDir,{recursive:true});
  const token=randomBytes(24).toString('hex');
  const telemetry=createTelemetry();
  let handleApi, shutdown=()=>{};
  try { ({handleApi,shutdown}=await import('./backend/api.mjs')); } catch(e) { console.error('Backend load:',e.message); }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    try {
      const expected=`127.0.0.1:${server.address().port}`;
      if(req.headers.host!==expected) {res.writeHead(403).end('Invalid host');return;}
      if(req.headers.origin && req.headers.origin!==`http://${expected}`) {res.writeHead(403).end('Invalid origin');return;}
      const url=new URL(req.url,`http://${expected}`);
      if(url.pathname==='/api/session' && req.method==='GET') {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({token}));return;}
      if(url.pathname.startsWith('/api/')) {
        if(url.pathname==='/api/telemetry' && req.method==='GET'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(await telemetry.sample()));return;}
        if(req.method!=='GET' && req.headers['x-workshop-token']!==token) {res.writeHead(403).end('Session required');return;}
        if(url.pathname==='/api/drafts') {
          const file=path.join(dataDir,'drafts.json');
          if(req.method==='GET'){res.setHeader('Content-Type','application/json');res.end(fs.existsSync(file)?fs.readFileSync(file):'{}');return;}
          if(req.method==='POST'){let body='';for await(const chunk of req){body+=chunk;if(body.length>200000)throw new Error('Draft too large');}const value=JSON.parse(body);if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid draft');fs.writeFileSync(file,JSON.stringify(value));res.setHeader('Content-Type','application/json');res.end('{"saved":true}');return;}
        }
        if(handleApi && await handleApi(req,res,url,{root:options.engineRoot||root,dataDir,appRoot:root,resourceDir:options.resourceDir||root})) return;
        res.writeHead(404,{'Content-Type':'application/json'}).end(JSON.stringify({error:'This engine is not available.'}));return;
      }
      const pathname=decodeURIComponent(url.pathname);
      const base=pathname.startsWith('/game/')?path.join(root,'game'):path.join(root,'ui');
      const relative=pathname.startsWith('/game/')?pathname.slice(6):pathname==='/'?'index.html':pathname.slice(1);
      const target=path.resolve(base,relative);
      if(!target.startsWith(base+path.sep)|| !fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404).end('Not found');return;}
      res.setHeader('Content-Type',MIME[path.extname(target)]||'application/octet-stream');
      fs.createReadStream(target).pipe(res);
    } catch(e) {if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
  });
  await new Promise(resolve=>server.listen(options.port||0,'127.0.0.1',resolve));
  return {server,url:`http://127.0.0.1:${server.address().port}`,token,shutdown};
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const app=await startServer({port:Number(process.env.PORT)||4173});
  console.log(app.url);
}
