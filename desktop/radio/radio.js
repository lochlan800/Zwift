// The page that holds the Bluetooth connections (never shown). What it does is in devices/keeper.js; here it gets its radio, its memory
// and its wire to the game.
import { Keeper } from './devices/keeper.js';

const bridge = window.bridge, KEY = 'hb.devices.v1'; let n = 0, job = null;
const later = (ms) => new Promise((r) => setTimeout(r, ms));
const radio = {
  onList: () => {},
  request: (options) => new Promise((ok, no) => { job = { n: ++n, options, ok, no }; bridge.radio('request', job.n); }),
  pick: (id) => { if (job) bridge.radio('pick', job.n, id); },
  cancel: () => { if (job) bridge.radio('cancel', job.n); },
};
// the app calls this for us, as if a button had been pressed: without that a page may not search
window.__search = (k) => {
  const j = job; if (!j || j.n !== k) return; const end = (f) => (v) => { bridge.radio('over', k); if (job === j) job = null; f(v); };
  try { Promise.race([navigator.bluetooth.requestDevice(j.options), later(100000).then(() => { throw new Error('the search hung'); })]).then(end(j.ok), end(j.no)); } catch (e) { end(j.no)(e); }
};
const store = { get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* next time it has to be picked again */ } } };
const log = (...a) => bridge.tell('log', a.map(String).join(' '));
const keeper = new Keeper({ radio, store, log, send: (what, a, b) => bridge.tell(what, a, b) });

const KIND = (k) => (k === 'hr' ? 'hr' : 'trainer');
const ORDERS = {
  hello: () => bridge.tell('state', keeper.snapshot()), connect: (k) => keeper.connect(KIND(k)), disconnect: (k) => keeper.disconnect(KIND(k)), choose: (k, all) => keeper.choose(KIND(k), !!all), pick: (id) => keeper.pick(String(id)), done: () => keeper.done(),
  forget: (k) => keeper.forget(KIND(k)), grade: (g, crr) => keeper.setGrade(Number(g), Number(crr)), eager: () => keeper.eager(), awake: () => keeper.awake(), close: () => keeper.close().then(() => bridge.tell('closed')),
};
bridge.listen((k, list) => { if (job && job.n === k) radio.onList(list); }, (what, a, b) => { if (Object.hasOwn(ORDERS, what)) ORDERS[what](a, b); });
window.addEventListener('error', (e) => log('error:', e.message)); window.addEventListener('unhandledrejection', (e) => log('error:', e.reason && e.reason.message));
if (!('bluetooth' in navigator)) log('this build has no Bluetooth'); else keeper.start();
