// The browser's own Bluetooth (Web Bluetooth): Chrome and Edge on Windows, macOS, ChromeOS and Android. The browser shows its list of
// devices, and only when a button has been pressed; a device that was picked is then kept connected by line.js for as long as the page is open.
//
// Two use it: the game itself (web.js), and the page around the game (page/shell.js), where the devices stay connected while the game
// loads another ride.

import { FILTERS, SERVICES, realClock } from './sensor.js';
import { Line } from './line.js';
import { Diary } from './trouble.js';

const KINDS = ['trainer', 'hr'];

export function bluetoothSupport() {
  if (!('bluetooth' in navigator)) {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return { ok: false, reason: ios ? 'ios' : 'browser' };
  }
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  // an embedding page may still block it (permissions policy): requestDevice then rejects with SecurityError
  return { ok: true };
}
export const SUPPORT_TEXT = {
  ios: 'iPhone and iPad browsers don’t support Bluetooth for web pages. Use Chrome or Edge on a laptop, desktop or Android phone.',
  browser: 'This browser doesn’t support Bluetooth for web pages. Use Chrome or Edge on Windows, macOS, ChromeOS or Android.',
  insecure: 'Bluetooth only works on a secure (https) page.',
  policy: 'Bluetooth is blocked inside this embedded view. Open the game in its own browser tab in Chrome or Edge to connect a trainer.',
};

const NONE = {
  trainer: 'No device chosen. Make sure the trainer is awake (pedal a few strokes) and not connected to another app.',
  hr: 'No device chosen. A strap has to be worn, and a watch has to broadcast its heart rate.',
};

/** onData(values) · onChange(): a state changed · store { get, set }: remembers which devices were used last
 *  → { lines: { trainer, hr }, known(kind), connect(kind), disconnect(kind), grade(slope, crr), start(), story() } */
export function browserRadio({ onData, onChange = () => {}, log: out = () => {}, store = null, clock = realClock, bt = globalThis.navigator && navigator.bluetooth, support = bluetoothSupport }) {
  const mem = (store && store.get()) || {}, lines = {}, diary = new Diary(clock), log = (...a) => { diary.add(a.join(' ')); out(...a); };
  // A browser that may remember devices hands them out again by itself, and tells when one is about. (Edge and Chrome: only once their
  // switch "web-bluetooth-new-permissions-backend" is on. Without it a device has to be picked again each time the page is opened)
  const again = !!(bt && bt.getDevices);
  for (const kind of KINDS) lines[kind] = new Line(kind, { onData, onChange: () => { note(kind); onChange(); }, log, clock, seek: again ? look : null });
  function note(kind) {
    const l = lines[kind]; if (!l || l.state !== 'connected' || !l.device) return; const m = mem[kind];
    if (m && m.id === l.device.id && m.name === l.name && !m.off) return; mem[kind] = { id: l.device.id, name: l.name }; if (store) store.set(mem);
  }

  async function connect(kind) {
    const l = lines[kind], sup = support(); if (!sup.ok) { l.fail(SUPPORT_TEXT[sup.reason]); return; }
    let device; log(kind + ':', 'the list of devices is open'); try { device = await bt.requestDevice({ filters: FILTERS[kind], optionalServices: SERVICES[kind] }); }
    catch (e) {
      log(kind + ':', 'nothing picked:', e && e.name, e && e.message); const name = e && e.name, closed = name === 'NotFoundError' && /cancel/i.test(e.message || '');   // (the list was closed: nothing to say)
      l.fail(closed ? '' : name === 'SecurityError' ? SUPPORT_TEXT.policy : /adapter/i.test((e && e.message) || '') ? 'Bluetooth is switched off, or there is none in this device. Switch it on and press Connect again.' : name === 'NotFoundError' ? NONE[kind] : (e && e.message) || 'Could not connect'); return;
    }
    await l.take(device);
  }
  function disconnect(kind) { lines[kind].stop(); if (mem[kind]) { mem[kind].off = true; if (store) store.set(mem); } }   // (its name stays; it is not looked for by itself next time)

  // until the device of this line has been heard, or nobody waits for it any more
  async function look(line) {
    const d = line.device, wanted = () => line.state === 'looking' && line.device === d; let heard = false; const on = () => { heard = true; };
    d.addEventListener('advertisementreceived', on);
    while (!heard && wanted()) {
      const stop = new AbortController();
      try { await d.watchAdvertisements({ signal: stop.signal }); for (let n = 0; n < 60 && !heard && wanted(); n++) await clock.wait(500); }
      catch (e) { log(line.kind + ':', 'can not listen', e && e.message); await clock.wait(3000); }
      stop.abort();
    }
    d.removeEventListener('advertisementreceived', on); return heard ? d : null;
  }
  /** the devices of another day, where the browser hands them out again: wait for them and connect */
  async function start() {
    if (!again || !support().ok) return; let list = []; try { list = await bt.getDevices(); } catch (e) { log('no devices from before:', e && e.message); }
    for (const kind of KINDS) { const m = mem[kind], l = lines[kind], d = m && !m.off && list.find((x) => x.id === m.id); if (d && !l.active) { l.device = d; l.wake(m.name); } }
  }

  // a laptop that slept: don't sit out a long pause between two tries
  let last = Date.now(); const t = setInterval(() => { const now = Date.now(); if (now - last > 15000) for (const k in lines) lines[k].nudge(); last = now; }, 4000); if (t.unref) t.unref();
  return { lines, known: (kind) => (mem[kind] ? mem[kind].name : ''), connect, disconnect, grade: (g, crr) => lines.trainer.sensor.setGrade(g, crr), start, story: () => diary.text() };
}
