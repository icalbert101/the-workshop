const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('workshopDesktop',{
  chooseFile:(kind)=>ipcRenderer.invoke('choose-file',kind),
  chooseFolder:()=>ipcRenderer.invoke('choose-folder'),
  openData:()=>ipcRenderer.invoke('open-data'),
  showItem:(file)=>ipcRenderer.invoke('show-item',file)
});
