const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('projectsDesktop', {
  openOnline: (address) => ipcRenderer.invoke('projects:open-online', address),
});
