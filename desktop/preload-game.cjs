// The game's page gets these few words to talk to the app, nothing else of it.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const ears = [];
ipcRenderer.on('tell', (e, what, a, b) => { for (const f of ears) f(what, a, b); });
contextBridge.exposeInMainWorld('horbury', {
  radio: { send: (what, a, b) => ipcRenderer.send('do', String(what), a, b), on: (fn) => { ears.push(fn); } },
  riding: (on) => ipcRenderer.send('do', 'riding', !!on),
  full: () => ipcRenderer.send('do', 'full'),
  paste: () => ipcRenderer.invoke('paste'),
});
