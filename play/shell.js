// The page around the game, when the game is opened as a page of its own in Edge or Chrome, and in the app these browsers make of it
// ("Put it on this computer"). Here lives what must not end when the game loads another ride: the Bluetooth connections and the full
// screen. It also keeps the game's files, so that it opens without internet (sw.js). The game asks for all this through
// `window.horbury`, the same way as in the laptop app; stage.mjs puts the line that fetches it at the top of the game's page.
import { browserRadio, bluetoothSupport } from './devices/browser.js';

const frame = document.getElementById('game'), quiet = () => {}, media = (q) => matchMedia(q).matches;
let ears = [];                                          // who listens in the game that is open now
const tell = (...m) => { for (const f of ears) { try { f(...m); } catch (e) { console.error(e); } } };

// ---------------------------------------------------------------- Bluetooth
const KEY = 'hb.devices.v1', store = { get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* only the name of last time is lost */ } } };
const radio = browserRadio({ store, onData: (d) => tell('data', '', d), onChange: () => soon(), log: (...a) => console.info('bluetooth', ...a) });
const view = (kind) => { const l = radio.lines[kind]; return { state: l.state, error: l.error, note: l.note, details: l.details, name: l.name, profile: l.profile, battery: l.battery, canControl: l.canControl, known: radio.known(kind) }; };
const state = () => tell('state', { trainer: view('trainer'), hr: view('hr') });
let due = false; const soon = () => { if (due) return; due = true; Promise.resolve().then(() => { due = false; state(); }); };

// ---------------------------------------------------------------- the whole screen
const canFull = document.fullscreenEnabled && !media('(display-mode: fullscreen)');
const isFull = () => !!document.fullscreenElement;
const full = () => { (isFull() ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(quiet); };
document.addEventListener('fullscreenchange', () => { tell('full', isFull()); frame.focus(); });

// ---------------------------------------------------------------- an icon and a window of its own: the browser says when it can be offered
const asApp = () => media('(display-mode: standalone)') || media('(display-mode: minimal-ui)') || (media('(display-mode: fullscreen)') && !isFull());
let offer = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; tell('install', true); });
addEventListener('appinstalled', () => { offer = null; tell('install', false); keepAll(); });
function install() { const o = offer; if (!o) return; offer = null; tell('install', false); o.prompt().catch(quiet); }   // (said no: the browser offers it again another time)

// ---------------------------------------------------------------- the game
const KIND = (k) => (k === 'hr' ? 'hr' : 'trainer');
const ORDERS = {
  hello() { state(); tell('full', isFull()); tell('install', !!offer); },
  connect: (k) => radio.connect(KIND(k)), disconnect: (k) => radio.disconnect(KIND(k)), grade: (g, crr) => radio.grade(Number(g), Number(crr)),
};
// a page inside a page is not told where a phone's notch and round corners are
const EDGES = [['--sat', 'paddingTop'], ['--sar', 'paddingRight'], ['--sab', 'paddingBottom'], ['--sal', 'paddingLeft']];
function edges(doc = frame.contentDocument) { const s = getComputedStyle(document.getElementById('edges')); if (doc && doc.documentElement) for (const [name, side] of EDGES) doc.documentElement.style.setProperty(name, s[side]); }
addEventListener('resize', () => edges());
/** the game's page calls this before anything else in it runs, each time it loads */
window.horburyPage = (win) => {
  ears = []; edges(win.document);
  return {
    radio: { browser: true, support: bluetoothSupport, send(what, a, b) { if (Object.hasOwn(ORDERS, what)) ORDERS[what](a, b); }, on(fn) { ears.push(fn); } },
    install, ...(canFull ? { full } : {}),
  };
};
frame.addEventListener('load', () => frame.contentWindow.focus());
frame.src = 'game/index.html' + location.search;
radio.start();

// ---------------------------------------------------------------- the copy of the files, for opening without internet; and a newer version of the game
const box = navigator.serviceWorker, order = (w, what) => { if (w) w.postMessage(what); };
const choosing = () => { try { return !!frame.contentDocument.querySelector('#title.nopick:not(.hidden)') && !sessionStorage.getItem('hb.go'); } catch (e) { return false; } };   // nothing has been picked yet
let changing = false;
async function keep() {
  const reg = await box.register('sw.js'), old = !!box.controller;
  // a newer version is there: change over at once while no ride has been picked, otherwise it is used the next time
  const ready = (w) => { if (old && !changing && choosing()) { changing = true; order(w, 'go'); } };
  box.addEventListener('controllerchange', () => { if (changing) { changing = false; location.reload(); } });
  if (reg.waiting) ready(reg.waiting);
  reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') ready(w); }); });
  if (asApp()) { await box.ready; setTimeout(keepAll, 20000); }
}
// every file, also those of rides not ridden yet (about 35 MB): only for somebody who has made it an app, and not over a phone's paid data
async function keepAll() {
  const net = navigator.connection; if (!box || (net && (net.saveData || net.type === 'cellular'))) return;
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); order((await box.ready).active, 'all'); } catch (e) { /* the files that were used are kept anyway */ }
}
if (box) frame.addEventListener('load', () => keep().catch((e) => console.info('no copy for riding without internet:', e.message)), { once: true });
