const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mono', {
  call: (method, params = {}) => ipcRenderer.invoke('mono:call', method, params),
  onEvent: (callback) => {
    const listener = (_event, msg) => callback(msg);
    ipcRenderer.on('mono:event', listener);
    return () => ipcRenderer.removeListener('mono:event', listener);
  },
  getVersion: () => ipcRenderer.invoke('mono:get-version'),
  getPlatform: () => process.platform,
  openExternal: (url) => ipcRenderer.invoke('mono:open-external', url),
  checkForUpdates: () => ipcRenderer.invoke('mono:check-updates'),
  setCloseBehavior: (mode) => ipcRenderer.send('mono:set-close-behavior', mode),
  updateTrayState: (state) => ipcRenderer.send('mono:update-tray-state', state),
});
