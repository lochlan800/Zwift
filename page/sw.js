// Keeps the game's files on this device, so that it opens at once and without internet. stage.mjs writes the list: every file of this
// version with the fingerprint of what is in it, and which ones are needed to open the game at all.
const FILES = {}, FIRST = [], VERSION = '';   // (written by stage.mjs)

const NAME = 'horbury-' + VERSION, LIST = 'files.list', HERE = new URL('./', self.location).pathname;
const print = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');

// a file is kept only when it is exactly the one of this version
async function put(box, path, answer) {
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`); const bytes = await answer.arrayBuffer();
  if (await print(bytes) !== FILES[path]) throw new Error(`${path} is of another version`);
  await box.put(path, new Response(bytes, { headers: { 'Content-Type': answer.headers.get('Content-Type') || '', 'Content-Length': String(bytes.byteLength) } }));
}
async function get(box, path) { try { await put(box, path, await fetch(path)); } catch (e) { await put(box, path, await fetch(path, { cache: 'reload' })); } }   // (first what the browser has just loaded, then fresh from the site)

async function begin() {
  const box = await caches.open(NAME);
  for (const name of await caches.keys()) {              // what has not changed since the last version is taken over
    if (name === NAME || !name.startsWith('horbury-')) continue; const old = await caches.open(name), l = await old.match(LIST), had = l ? await l.json() : {};
    for (const path in FILES) if (had[path] === FILES[path] && !(await box.match(path))) { const r = await old.match(path); if (r) await box.put(path, r); }
  }
  for (const path of FIRST) if (!(await box.match(path))) await get(box, path);
  await box.put(LIST, new Response(JSON.stringify(FILES), { headers: { 'Content-Type': 'application/json' } }));
}
async function clean() { for (const name of await caches.keys()) if (name.startsWith('horbury-') && name !== NAME) await caches.delete(name); await self.clients.claim(); }
async function all() { const box = await caches.open(NAME); for (const path in FILES) if (!(await box.match(path))) { try { await get(box, path); } catch (e) { return; } } }   // (no internet: goes on the next time)

self.addEventListener('install', (e) => e.waitUntil(begin()));
self.addEventListener('activate', (e) => e.waitUntil(clean()));
self.addEventListener('message', (e) => { if (e.data === 'go') self.skipWaiting(); if (e.data === 'all') e.waitUntil(all()); if (e.data === 'who' && e.ports[0]) e.ports[0].postMessage(VERSION); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(HERE)) return;
  let path = decodeURIComponent(u.pathname.slice(HERE.length)); if (!path || path.endsWith('/')) path += 'index.html';
  if (Object.hasOwn(FILES, path)) e.respondWith(give(e, path));
});
async function give(e, path) {
  const box = await caches.open(NAME), kept = await box.match(path); if (kept) return kept;
  const r = await fetch(e.request); if (r.ok) e.waitUntil(put(box, path, r.clone()).catch(() => {})); return r;      // (goes on to the game while it arrives, and is kept)
}
