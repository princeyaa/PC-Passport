const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('passport', {
  inspect: () => ipcRenderer.invoke('inspect'),
  save: () => ipcRenderer.invoke('save'),
  version: process.argv.find(s => s.startsWith('--pc-version='))?.split('=')[1]
})
