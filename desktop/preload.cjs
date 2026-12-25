/* What the game may ask of the app: the full screen, and to stop. */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  full: () => ipcRenderer.send('full'),
  quit: () => ipcRenderer.send('quit'),
  onFull(tell) {
    ipcRenderer.on('full', (_, on) => tell(on))
    ipcRenderer.invoke('is-full').then(tell)
  },
})
