// The game as a plain web page: it holds the browser's Bluetooth connections itself (browser.js), so they end when the page does.

import { browserRadio, bluetoothSupport } from './browser.js';
import { makeDevices } from './live.js';

export function webDevices() {
  let api = null; const b = browserRadio({ onData: (d) => api.take(d), onChange: () => api && api.changed(), log: (...a) => console.info('bluetooth', ...a) });
  api = makeDevices({ trainer: b.lines.trainer, hrm: b.lines.hr, support: bluetoothSupport, connect: b.connect, disconnect: b.disconnect, grade: b.grade, more: { story: b.story } });
  return api;
}
