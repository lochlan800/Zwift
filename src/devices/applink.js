// The game's end of the wire to what holds the Bluetooth connections around it: the laptop or phone app (keeper.js), or the page around
// the game in a browser (page/shell.js). What it says arrives here, what the rider presses goes there. The sensors stay connected while
// the game loads another ride, because they don't belong to this page.
//
// `app`: send(what, …) and on(fn), given before the game starts. With `browser` (and `support()`) the browser shows the list of devices;
// without it the app searches, remembers and brings back by itself, and the list is in the game's own sheet.

import { makeDevices } from './live.js';

export function appDevices(app) {
  const blank = () => ({ state: 'idle', error: '', note: '', details: '', name: '', profile: '', battery: null, canControl: false, known: '' });
  const trainer = blank(), hrm = blank(), radio = { bt: 'unknown', choosing: null, all: false, searching: false, wanted: null, found: [] };
  const api = makeDevices({
    trainer, hrm, support: app.support || (() => ({ ok: true })), connect: (kind) => app.send('connect', kind), disconnect: (kind) => app.send('disconnect', kind), grade: (g, crr) => app.send('grade', g, crr),
    more: app.browser ? (app.story ? { story: app.story } : {}) : { radio, choose: (kind, all) => app.send('choose', kind, !!all), pick: (id) => app.send('pick', id), done: () => app.send('done'), forget: (kind) => app.send('forget', kind), eager: () => app.send('eager'), settings: () => app.send('settings'), report: () => app.send('report') },
  });
  app.on((what, a, b) => {
    if (what === 'data') { if (b) api.take(b); return; }
    if (what !== 'state' || !a) return;
    Object.assign(trainer, a.trainer); Object.assign(hrm, a.hr); for (const k in radio) if (k in a) radio[k] = a[k]; api.changed();
  });
  app.send('hello');   // how things stand now, please
  return api;
}
