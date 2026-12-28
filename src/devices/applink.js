// The game's end of the wire to the laptop or phone app, which has its own Bluetooth (keeper.js): what it says arrives here, what the
// rider presses goes there. The sensors stay connected while the game loads another ride, because they don't belong to this page.
//
// `app`: send(what, …) and on(fn), given by the app before the page starts.

import { makeDevices } from './live.js';

export function appDevices(app) {
  const blank = () => ({ state: 'idle', error: '', name: '', profile: '', battery: null, canControl: false, known: '' });
  const trainer = blank(), hrm = blank(), radio = { bt: 'unknown', choosing: null, all: false, searching: false, wanted: null, found: [] };
  const api = makeDevices({
    trainer, hrm, support: () => ({ ok: true }), connect: (kind) => app.send('connect', kind), disconnect: (kind) => app.send('disconnect', kind), grade: (g, crr) => app.send('grade', g, crr),
    more: { radio, choose: (kind, all) => app.send('choose', kind, !!all), pick: (id) => app.send('pick', id), done: () => app.send('done'), forget: (kind) => app.send('forget', kind), eager: () => app.send('eager'), settings: () => app.send('settings'), report: () => app.send('report') },
  });
  app.on((what, a, b) => {
    if (what === 'data') { if (b) api.take(b); return; }
    if (what !== 'state' || !a) return;
    Object.assign(trainer, a.trainer); Object.assign(hrm, a.hr); for (const k in radio) if (k in a) radio[k] = a[k]; api.changed();
  });
  app.send('hello');   // how things stand now, please
  return api;
}
