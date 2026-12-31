const {app,BrowserWindow,dialog,ipcMain,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
let service;
const selfTest=process.argv.includes('--self-test');
const portable=fs.existsSync(path.join(path.dirname(process.execPath),'portable.flag'));
if(portable)app.setPath('userData',path.join(path.dirname(process.execPath),'WorkshopData','settings'));
app.whenReady().then(async()=>{
  const root=path.resolve(__dirname,'..');
  const dataDir=portable?path.join(path.dirname(process.execPath),'WorkshopData'):path.join(app.getPath('userData'),'WorkshopData');
  fs.mkdirSync(dataDir,{recursive:true});
  const {startServer}=await import(pathToFileURL(path.join(root,'server.mjs')).href);
  const resourceDir=app.isPackaged?process.resourcesPath:root;
  service=await startServer({dataDir,engineRoot:resourceDir,resourceDir});
  ipcMain.handle('choose-file',async(_event,kind)=>{
    const filters=kind==='image'?[{name:'Images',extensions:['png','jpg','jpeg','webp']}]:kind==='video'?[{name:'Videos',extensions:['mp4','mov','mkv','webm','avi']}]:kind==='blend'?[{name:'Blender scene',extensions:['blend']}]:[{name:'All files',extensions:['*']}];
    const result=await dialog.showOpenDialog({properties:['openFile'],filters});return result.canceled?null:result.filePaths[0];
  });
  ipcMain.handle('choose-folder',async()=>{const result=await dialog.showOpenDialog({properties:['openDirectory']});return result.canceled?null:result.filePaths[0];});
  ipcMain.handle('open-data',()=>shell.openPath(dataDir));
  ipcMain.handle('show-item',(_event,file)=>{if(typeof file!=='string')return false;const target=path.resolve(file),jobsDir=path.join(dataDir,'jobs');const rel=path.relative(jobsDir,target);if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||!fs.existsSync(target))return false;shell.showItemInFolder(target);return true;});
  const win=new BrowserWindow({width:1536,height:1000,minWidth:1080,minHeight:730,show:!selfTest,icon:path.join(__dirname,'workshop.ico'),backgroundColor:'#171713',title:'The Workshop',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(service.url+'/'))event.preventDefault();});
  await win.loadURL(service.url);
  if(selfTest){
    const [page,session]=await Promise.all([fetch(service.url).then(r=>r.text()),fetch(service.url+'/api/session').then(r=>r.json())]);
    const okay=page.includes('The Workshop creative suite')&&!!session.token&&!win.webContents.isCrashed();
    fs.writeFileSync(path.join(dataDir,'startup-check.json'),JSON.stringify({okay,url:service.url,packaged:app.isPackaged,portable,electron:process.versions.electron,checkedAt:new Date().toISOString()},null,2));
    service.shutdown();service.server.close();app.exit(okay?0:1);
  }
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{service?.shutdown();service?.server.close();});
