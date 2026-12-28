// Horbury Ride for Windows: the game in a window of its own, with its own Bluetooth.
//
// Two pages: the game (app://horbury/, the same files as on the web) and, never shown, the radio (app://radio/), which holds the
// connections to trainer and heart-rate strap. The radio's page stays while the game loads another ride, so the sensors stay connected.
// Neither can reach the internet, and neither can touch the computer: they only talk to this file, in the few words listed here.
'use strict';
const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, nativeTheme, powerMonitor, powerSaveBlocker, protocol, screen, session, shell } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { createLog } = require('./log.cjs');

const TEST = !app.isPackaged && process.env.HORBURY_TEST === '1';   // (the tests start it with made-up Bluetooth; an installed app can't be started this way)
if (TEST && process.env.HORBURY_DATA) app.setPath('userData', process.env.HORBURY_DATA);
const who = () => { try { return os.userInfo().username; } catch (e) { return ''; } };
const DATA = app.getPath('userData'), log = createLog(path.join(DATA, 'log.txt'), [os.homedir(), who(), os.hostname()]);

if (!app.requestSingleInstanceLock()) app.exit(0);   // it is running already: that window comes to the front (below)
app.commandLine.appendSwitch('force_high_performance_gpu');            // a laptop with two graphics chips: the good one
app.disableDomainBlockingFor3DAPIs();                                  // after a hiccup of the graphics driver the game may start again
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

// ---------------------------------------------------------------- the files of the two pages, and nothing else
const ROOTS = { horbury: path.join(__dirname, 'game'), radio: path.join(__dirname, 'radio') };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const files = {};   // host → path in the address → { file, type }
function walk(host, dir, at = '/') { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(host, p, at + e.name + '/'); else files[host].set(at + e.name, { file: p, type: TYPES[path.extname(e.name).toLowerCase()] || 'application/octet-stream' }); } }
// what a page may do: its own files, no addresses outside, and only the scripts that are in its page
function policy(host, html) {
  const own = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/\bsrc\s*=/.test(m[1])).map((m) => `'sha256-${crypto.createHash('sha256').update(m[2], 'utf8').digest('base64')}'`).join(' ');
  return host === 'radio' ? "default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'"
    : `default-src 'none'; script-src 'self' blob: 'wasm-unsafe-eval' ${own}; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}
const pages = {};
async function serve(request) {
  let u; try { u = new URL(request.url); } catch (e) { return new Response('', { status: 400 }); }
  const list = files[u.hostname]; let p; try { p = decodeURIComponent(u.pathname); } catch (e) { p = ''; } if (p === '/') p = '/index.html';
  const f = list && list.get(p); if (!f || (request.method !== 'GET' && request.method !== 'HEAD')) return new Response('Not found', { status: 404 });
  const body = await fs.promises.readFile(f.file), headers = { 'Content-Type': f.type, 'Content-Length': String(body.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' };
  if (f.type.startsWith('text/html')) headers['Content-Security-Policy'] = pages[u.hostname] || (pages[u.hostname] = policy(u.hostname, body.toString('utf8')));
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}

// ---------------------------------------------------------------- small things that are kept between two starts
const read = (name, or) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')); } catch (e) { return or; } };
const write = (name, v) => { try { const f = path.join(DATA, name); fs.writeFileSync(f + '.new', JSON.stringify(v)); fs.renameSync(f + '.new', f); } catch (e) { log('could not keep', name, e.message); } };

// ---------------------------------------------------------------- the game's window
let game = null, radio = null, leaving = false, awake = 0;
function place() {
  const w = read('window.json', null), out = { width: 1280, height: 760, max: true, full: false }; if (!w) return out; out.max = !!w.max; out.full = !!w.full;
  const B = ['x', 'y', 'width', 'height'].map((k) => Math.round(Number(w[k]))); if (!B.every(Number.isFinite) || B[2] < 480 || B[3] < 320) return out;
  // only where it can be seen: the second screen may be gone
  const see = screen.getAllDisplays().some(({ workArea: a }) => Math.min(B[0] + B[2], a.x + a.width) - Math.max(B[0], a.x) > 200 && B[1] >= a.y - 20 && B[1] < a.y + a.height - 60);
  out.width = Math.min(B[2], 7680); out.height = Math.min(B[3], 4320); if (see) { out.x = B[0]; out.y = B[1]; } return out;
}
const keepPlace = () => { if (!game || game.isDestroyed() || game.isMinimized()) return; write('window.json', { ...game.getNormalBounds(), max: game.isMaximized(), full: game.isFullScreen() }); };
function openGame() {
  const p = place();
  game = new BrowserWindow({
    x: p.x, y: p.y, width: p.width, height: p.height, minWidth: 480, minHeight: 320, show: false, title: 'Horbury Ride', backgroundColor: '#0a0f18', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload-game.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: false, devTools: TEST },
  });
  const show = () => { if (game.isVisible()) return; if (p.full) game.setFullScreen(true); else if (p.max) game.maximize(); game.show(); game.focus(); };
  game.once('ready-to-show', show); setTimeout(() => { if (game && !game.isDestroyed()) show(); }, 4000);
  let t = null; for (const k of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) game.on(k, () => { clearTimeout(t); t = setTimeout(keepPlace, 600); });
  game.on('enter-full-screen', tellFull); game.on('leave-full-screen', tellFull); game.on('minimize', rest); game.on('restore', rest); game.on('page-title-updated', (e) => e.preventDefault());
  game.on('close', (e) => { keepPlace(); if (!leaving) { e.preventDefault(); leave(); } });
  const wc = game.webContents;
  wc.on('before-input-event', (e, k) => { if (k.type !== 'keyDown' || k.isAutoRepeat) return; if (k.key === 'F11' || (k.key === 'Enter' && k.alt)) { e.preventDefault(); full(); } });
  wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') log('game', e.level + ':', String(e.message).slice(0, 400)); });
  const again = () => { if (!game.isDestroyed()) wc.loadURL('app://horbury/index.html'); };
  let crashes = 0; wc.on('render-process-gone', async (e, d) => {
    log('the game stopped:', d.reason, d.exitCode); riding(false); if (leaving || d.reason === 'clean-exit') return; if (++crashes < 3) { setTimeout(again, 800); return; }
    const { response } = await dialog.showMessageBox(game, { type: 'warning', title: 'Horbury Ride', message: 'The game stopped again.', detail: 'Close other programs, then start it again. If it keeps happening, copy the report and send it to whoever gave you the app.', buttons: ['Start again', 'Copy the report and start again', 'Close'], cancelId: 2, noLink: true });
    if (response === 1) clipboard.writeText(await report()); if (response === 2) leave(); else again();
  });
  wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) riding(false); });
  wc.setVisualZoomLevelLimits(1, 1).catch(() => {});
  wc.loadURL('app://horbury/index.html' + (TEST && process.env.HORBURY_QUERY ? '?' + process.env.HORBURY_QUERY : ''));
}
function full() { if (game) game.setFullScreen(!game.isFullScreen()); }
const tellFull = () => { if (game && !game.isDestroyed()) game.webContents.send('tell', 'full', game.isFullScreen()); };
// while somebody rides, the screen must not go dark: a rider touches neither mouse nor keys
// (the game also goes on when another window covers it: many watch something else as they ride. Out of sight and not riding, it rests)
const rest = () => { if (game && !game.isDestroyed()) game.webContents.setBackgroundThrottling(game.isMinimized() && !awake); };
function riding(on) { if (on === !!awake) return; if (on) awake = powerSaveBlocker.start('prevent-display-sleep') + 1; else { powerSaveBlocker.stop(awake - 1); awake = 0; } rest(); }

// ---------------------------------------------------------------- the radio's page, and the search it can't start itself
let search = null;   // the one that is running: { n, answer, over }
function openRadio() {
  radio = new BrowserWindow({ show: false, width: 320, height: 200, skipTaskbar: true, focusable: false, title: 'Horbury Ride Bluetooth', webPreferences: { preload: path.join(__dirname, 'preload-radio.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: false, devTools: TEST } });
  const wc = radio.webContents; radio.setMenu(null);
  wc.on('select-bluetooth-device', (e, list, answer) => {
    e.preventDefault(); if (!search || search.over) { answer(''); return; }
    search.answer = answer; wc.send('found', search.n, list.map((d) => ({ id: d.deviceId, name: d.deviceName })));   // (called again and again while devices turn up; the newest answer counts)
  });
  wc.on('console-message', (e) => log('radio', String(e.message).slice(0, 300)));
  wc.on('render-process-gone', (e, d) => { log('the radio stopped:', d.reason, d.exitCode); search = null; if (!leaving) setTimeout(() => { try { radio.destroy(); } catch (x) { /* gone */ } openRadio(); }, 1000); });
  wc.loadURL('app://radio/index.html');
}
const from = (e, w, host) => w && !w.isDestroyed() && e.sender === w.webContents && e.senderFrame && e.senderFrame.url.startsWith(`app://${host}/`);
const answer = (id) => { const a = search && search.answer; if (!a) return false; search.answer = null; try { a(id); } catch (e) { log('answer:', e.message); } return true; };
ipcMain.on('radio', (e, what, n, id) => {
  if (!from(e, radio, 'radio')) return;
  // a page may only ask for Bluetooth devices because somebody pressed a button. Somebody did, in the game or on another day: pass that on
  if (what === 'request') { if (search) answer(''); search = { n, answer: null, over: false }; radio.webContents.executeJavaScript(`__search(${Number(n)})`, true).catch((x) => log('search:', x.message)); return; }
  if (!search || search.n !== n) return;
  if (what === 'pick') answer(String(id)); else if (what === 'cancel') { search.over = true; answer(''); } else if (what === 'over') search = null;
});
ipcMain.on('tell', (e, what, a, b) => { if (!from(e, radio, 'radio')) return; if ((what === 'state' || what === 'data') && game && !game.isDestroyed()) game.webContents.send('tell', what, a, b); else if (what === 'log') log(String(a).slice(0, 400)); else if (what === 'closed' && closed) closed(); });

// what the game may ask for
const TO_RADIO = new Set(['hello', 'connect', 'disconnect', 'choose', 'pick', 'done', 'forget', 'grade', 'eager']);
ipcMain.on('do', (e, what, a, b) => {
  if (!from(e, game, 'horbury')) return; if (what === 'hello') tellFull();
  if (TO_RADIO.has(what)) { if (radio && !radio.isDestroyed()) radio.webContents.send('do', what, a, b); return; }
  if (what === 'settings') { if (process.platform === 'win32') shell.openExternal('ms-settings:bluetooth').catch(() => {}); }
  else if (what === 'report') report().then((t) => clipboard.writeText(t)); else if (what === 'riding') riding(!!a); else if (what === 'full') full();
});
// "Paste rides": what lies on the clipboard is only handed over when it is a copy of rides
ipcMain.handle('paste', async (e) => { if (!from(e, game, 'horbury')) return ''; const t = String(await clipboard.readText() || ''); return t.length < 6e6 && t.trimStart().startsWith('HORBURY-RIDES-1:') ? t : ''; });
async function report() {
  let gpu = ''; try { const g = await app.getGPUInfo('basic'); gpu = (g.gpuDevice || []).map((d) => `${d.vendorId.toString(16)}:${d.deviceId.toString(16)}${d.active ? ' in use' : ''}${d.driverVersion ? ' driver ' + d.driverVersion : ''}`).join(', '); } catch (e) { /* no matter */ }
  const f = app.getGPUFeatureStatus();
  return ['Horbury Ride report', `app ${app.getVersion()}, electron ${process.versions.electron}, ${os.type()} ${os.release()} ${os.arch()}, ${Math.round(os.totalmem() / 1073741824)} GB, ${os.cpus().length} threads (${(os.cpus()[0] || {}).model || ''})`, `graphics ${gpu} | webgl2 ${f.webgl2 || '?'}, drawing ${f.gpu_compositing || '?'}`, `screens ${screen.getAllDisplays().map((d) => `${d.size.width}x${d.size.height} at ${d.scaleFactor}, ${d.displayFrequency} Hz`).join('; ')}`, '', ...log.last(220)].join('\r\n');
}

// ---------------------------------------------------------------- start and end
let closed = null;
async function leave() {
  if (leaving) return; leaving = true; log('closing'); riding(false);
  if (game && !game.isDestroyed()) { game.hide(); game.webContents.send('tell', 'leaving'); }                                 // (the ride so far is saved)
  // take the hill off the trainer and let go of it, but don't wait long
  if (radio && !radio.isDestroyed()) { await new Promise((r) => { closed = r; setTimeout(r, 2500); radio.webContents.send('do', 'close'); }); }
  try { await Promise.race([game && !game.isDestroyed() ? game.webContents.loadURL('about:blank').catch(() => {}) : null, new Promise((r) => setTimeout(r, 1500))]); session.defaultSession.flushStorageData(); await new Promise((r) => setTimeout(r, 150)); } catch (e) { /* closing anyway */ }
  log.flush(); app.exit(0);
}
app.on('second-instance', () => { if (game && !game.isDestroyed()) { if (game.isMinimized()) game.restore(); game.show(); game.focus(); } });
app.on('window-all-closed', () => {});
app.on('before-quit', (e) => { if (!leaving) { e.preventDefault(); leave(); } });
app.on('child-process-gone', (e, d) => log('a helper stopped:', d.type, d.reason, d.exitCode));
app.on('web-contents-created', (e, wc) => {
  const stay = (ev) => { if (!leaving && !/^app:\/\/(horbury|radio)\//.test(ev.url || '')) ev.preventDefault(); };
  wc.on('will-navigate', stay); wc.on('will-redirect', stay); wc.on('will-attach-webview', (ev) => ev.preventDefault());
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url).catch(() => {}); return { action: 'deny' }; });   // (the links of the credits open in the browser)
});
app.whenReady().then(() => {
  log('start', app.getVersion(), 'electron', process.versions.electron, os.type(), os.release());
  nativeTheme.themeSource = 'dark'; Menu.setApplicationMenu(null);
  for (const h in ROOTS) { files[h] = new Map(); walk(h, ROOTS[h]); }
  const s = session.defaultSession; s.setSpellCheckerEnabled(false); s.setSpellCheckerDictionaryDownloadURL('app://none/'); s.setSpellCheckerLanguages([]);   // (or it asks the internet for a dictionary)
  s.protocol.handle('app', serve);
  s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (d, cb) => cb({ cancel: true }));   // nothing goes in or out
  const MAY = new Set(['fullscreen', 'clipboard-sanitized-write']); s.setPermissionRequestHandler((wc, what, cb) => cb(MAY.has(what))); s.setPermissionCheckHandler((wc, what) => MAY.has(what));
  // a strap or trainer that wants to be paired: yes to those that only want a nod; one that shows a number to type in is not for us
  if (process.platform !== 'darwin') s.setBluetoothPairingHandler((d, cb) => { log('pairing asked:', d.pairingKind); cb({ confirmed: d.pairingKind === 'confirm' || d.pairingKind === 'confirmPin' }); });
  s.on('will-download', (e) => e.preventDefault());
  openRadio(); openGame();
  powerMonitor.on('resume', () => { log('the computer woke up'); if (radio && !radio.isDestroyed()) radio.webContents.send('do', 'awake'); });
  powerMonitor.on('suspend', () => log('the computer goes to sleep'));
}).catch((e) => { log('start failed:', e.stack || e); log.flush(); app.exit(1); });
process.on('uncaughtException', (e) => log('error:', e.stack || e)); process.on('unhandledRejection', (e) => log('error:', (e && e.stack) || e));
