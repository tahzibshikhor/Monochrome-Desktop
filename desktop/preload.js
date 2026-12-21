const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mono', {
  call: (method, params = {}) => ipcRenderer.invoke('mono:call', method, params),
  onEvent: (callback) => {
    const listener = (_event, msg) => callback(msg);
    ipcRenderer.on('mono:event', listener);
    return () => ipcRenderer.removeListener('mono:event', listener);
  },
});
