// The browser's own Bluetooth (Web Bluetooth): Chrome and Edge on Windows, macOS, ChromeOS and Android. The browser shows its list of
// devices, and only when a button has been pressed; a device that was picked is then kept connected by line.js for as long as the page is open.

import { FILTERS, SERVICES } from './sensor.js';
import { Line } from './line.js';
import { makeDevices } from './live.js';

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

export function webDevices() {
  let api = null; const line = (kind) => new Line(kind, { onData: (d) => api.take(d), onChange: () => api && api.changed(), log: (...a) => console.info('bluetooth', ...a) });
  const lines = { trainer: line('trainer'), hr: line('hr') };
  async function connect(kind) {
    const l = lines[kind], sup = bluetoothSupport(); if (!sup.ok) { l.fail(SUPPORT_TEXT[sup.reason]); return; }
    let device; try { device = await navigator.bluetooth.requestDevice({ filters: FILTERS[kind], optionalServices: SERVICES[kind] }); }
    catch (e) {
      const name = e && e.name, closed = name === 'NotFoundError' && /cancel/i.test(e.message || '');   // (the list was closed: nothing to say)
      l.fail(closed ? '' : name === 'SecurityError' ? SUPPORT_TEXT.policy : name === 'NotFoundError' ? 'No device chosen. Make sure the trainer is awake (pedal a few strokes) and not connected to another app.' : (e && e.message) || 'Could not connect'); return;
    }
    await l.take(device);
  }
  api = makeDevices({ trainer: lines.trainer, hrm: lines.hr, support: bluetoothSupport, connect, disconnect: (kind) => lines[kind].stop(), grade: (g, crr) => lines.trainer.sensor.setGrade(g, crr) });
  // a laptop that slept: don't sit out a long pause between two tries
  let last = Date.now(); setInterval(() => { const t = Date.now(); if (t - last > 15000) for (const k in lines) lines[k].nudge(); last = t; }, 4000);
  return api;
}
