const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('islandAPI', {
  // Window & interaction
  setIgnoreMouse: (ignore) => ipcRenderer.send('island:ignore-mouse', ignore),
  setExpandedState: (isExp) => ipcRenderer.send('island:expanded-state', Boolean(isExp)),
  focusWindow: () => ipcRenderer.send('island:focus'),
  openSettings: (tab) => ipcRenderer.send('app:open-settings', tab),
  expandIsland: (tab) => ipcRenderer.send('island:expand', tab),
  closeSettings: () => ipcRenderer.send('settings:close'),
  minimizeSettings: () => ipcRenderer.send('settings:minimize'),
  quitApp: () => ipcRenderer.send('app:quit'),

  // Config & sync
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateConfig: (patch) => ipcRenderer.invoke('config:update', patch),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  onConfigChanged: (cb) => ipcRenderer.on('config:changed', (_, cfg) => cb(cfg)),

  // Native Windows bridge commands & streams
  sendNative: (action, value) => ipcRenderer.send('native:cmd', { action, value }),
  onTelemetry: (cb) => ipcRenderer.on('native:telemetry', (_, data) => cb(data)),
  onClipboard: (cb) => ipcRenderer.on('native:clipboard', (_, data) => cb(data)),
  onApps: (cb) => ipcRenderer.on('native:apps', (_, data) => cb(data)),
  getCachedApps: () => ipcRenderer.invoke('native:get-apps'),

  // Quick Sites & Files
  openSite: (site) => ipcRenderer.send('site:open', site),
  searchBrave: (query) => ipcRenderer.send('site:search-brave', query),
  openPath: (filePath) => ipcRenderer.invoke('file:open', filePath),
  showInFolder: (filePath) => ipcRenderer.send('file:reveal', filePath),
  startFileDrag: (filePath) => ipcRenderer.send('file:start-drag', filePath),
  cacheFileIcons: (paths) => ipcRenderer.send('file:cache-icons', paths),
  pickFiles: () => ipcRenderer.invoke('file:pick'),
  pasteClipboardFiles: () => ipcRenderer.invoke('file:paste-clipboard'),
  pickAudioFiles: () => ipcRenderer.invoke('file:pick-audio'),
  getFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file.path || '';
    }
  },

  // Weather & Updates
  getWeather: (city) => ipcRenderer.invoke('weather:get', city),
  checkForUpdate: () => ipcRenderer.invoke('app:check-update'),
  onUpdateStatus: (cb) => ipcRenderer.on('app:update-status', (_, st) => cb(st)),

  // Cross-window music & notification sync (Island <-> Settings live preview)
  syncMusicState: (state) => ipcRenderer.send('music:sync', state),
  onMusicState: (cb) => ipcRenderer.on('music:state', (_, state) => cb(state)),
  sendMusicAction: (action, payload) => ipcRenderer.send('music:action', { action, payload }),
  onMusicAction: (cb) => ipcRenderer.on('music:action', (_, msg) => cb(msg)),

  pushNotification: (notif) => ipcRenderer.send('notif:push', notif),
  onNotification: (cb) => ipcRenderer.on('notif:new', (_, notif) => cb(notif)),
  onNotifSync: (cb) => ipcRenderer.on('notif:sync', (_, items) => cb(items)),
  onExpandRequest: (cb) => ipcRenderer.on('island:expand-req', (_, tab) => cb(tab)),

  // Software night-light overlay (fallback/extra warmth)
  setDisplayWarmth: (on) => ipcRenderer.send('display:warmth', on),
});
