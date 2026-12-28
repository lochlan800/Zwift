// The radio's page: how it asks for a search (only the app can start one without a button being pressed) and how it talks to the game.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
let found = () => {}, order = () => {};
ipcRenderer.on('found', (e, n, list) => found(n, list)); ipcRenderer.on('do', (e, what, a, b) => order(what, a, b));
contextBridge.exposeInMainWorld('bridge', {
  radio: (what, n, id) => ipcRenderer.send('radio', String(what), n, id),
  tell: (what, a, b) => ipcRenderer.send('tell', String(what), a, b),
  listen: (onFound, onOrder) => { found = onFound; order = onOrder; ipcRenderer.send('tell', 'log', 'radio ready'); },
});
