// Keeps the game's files on this device, so that it opens at once and without internet. stage.mjs writes the list: every file of this
// version with the fingerprint of what is in it, and which ones are needed to open the game at all.
const VERSION = 'c0f0c5e8fbed', FIRST = ["devices/browser.js","devices/line.js","devices/profiles.js","devices/sensor.js","devices/trouble.js","game/index.html","icon-192.png","icon-512.png","icon-full-512.png","index.html","manifest.webmanifest","shell.js"];
const FILES = {
 "devices/browser.js": "73691957b0cb5276",
 "devices/line.js": "4e43fcfa88dd3868",
 "devices/profiles.js": "2017e8aa4f81f064",
 "devices/sensor.js": "a1f9b420a9fe4fda",
 "devices/trouble.js": "b15319ced1cd6394",
 "game/data/cars.9462cdd6e1.json": "9462cdd6e1d4a8bc",
 "game/data/dogs.3ffaad47c0.json": "3ffaad47c0c6e680",
 "game/data/map-middleton.e41ff29efc.json": "e41ff29efcae58b2",
 "game/data/map-rothwell.f6aa07de32.json": "f6aa07de32edf673",
 "game/data/map-wakefield.dc80b386cb.json": "dc80b386cb0cae4c",
 "game/data/people.f464b8c510.json": "f464b8c5108d1dac",
 "game/data/rider.80aaa0e2cc.json": "80aaa0e2cc3b4e5f",
 "game/hd/bark.webp": "24686485b3715bbb",
 "game/hd/ground_flags.webp": "c084e721219f3afc",
 "game/hd/ground_flags_s.webp": "248f7b4c9e813cd1",
 "game/hd/ground_leaves.webp": "bf5a3dd14a4f81e1",
 "game/hd/ground_leaves_s.webp": "7111a5042c65e782",
 "game/hd/ground_mud.webp": "e5306d9724184e56",
 "game/hd/ground_mud_s.webp": "9c92c43ef7119780",
 "game/hd/ground_path.webp": "6a1899ad306e172f",
 "game/hd/ground_path_s.webp": "b581e333f4c4fd73",
 "game/hd/ground_road.webp": "9d5a9fbf3c307e04",
 "game/hd/ground_road_s.webp": "41ca863d26240d17",
 "game/hd/ground_setts.webp": "df4420cc68cc568d",
 "game/hd/ground_setts_s.webp": "2c013b358fbaf599",
 "game/hd/ground_tar.webp": "7dea57fc1f25333f",
 "game/hd/ground_tar_s.webp": "e997a127c519b1c1",
 "game/hd/ground_turf.webp": "da9f05263542e80b",
 "game/hd/ground_turf_s.webp": "71bfad5c91965d35",
 "game/hd/ground_worn.webp": "9398f18018c04539",
 "game/hd/ground_worn_s.webp": "592a6c3958285b44",
 "game/hd/plants.webp": "962dfb6530ebd3bb",
 "game/hd/plants_s.webp": "1f4d5f0e90b19aa3",
 "game/hd/rooms.webp": "40c25dcf8454b051",
 "game/hd/rooms_s.webp": "bfc7dfe09df5ed01",
 "game/hd/shops.webp": "f7933be6876484c3",
 "game/hd/shops_s.webp": "87407abb513c1762",
 "game/hd/sky.webp": "df456426f4fb30ef",
 "game/hd/sky_s.webp": "fc65fb1c1a6b3398",
 "game/hd/wall_ashlar.webp": "d30ad4c03116caee",
 "game/hd/wall_ashlar_s.webp": "f9d0dde74986fa86",
 "game/hd/wall_brick.webp": "4c3b76dc59ec17a3",
 "game/hd/wall_brick_s.webp": "260ba3b9883cc962",
 "game/hd/wall_conc.webp": "a3b335833695d4a4",
 "game/hd/wall_conc_s.webp": "b99527f3af193b64",
 "game/hd/wall_dash.webp": "1bf459a9b3757532",
 "game/hd/wall_dash_s.webp": "724de05aa74c3114",
 "game/hd/wall_hedge.webp": "acf3d80f63fa4e0b",
 "game/hd/wall_hedge_s.webp": "eb2e68cc30ebb917",
 "game/hd/wall_pantile.webp": "0f5550265d861982",
 "game/hd/wall_pantile_s.webp": "b0018b9c1c9266fb",
 "game/hd/wall_pitch.webp": "886803544b43ae07",
 "game/hd/wall_pitch_s.webp": "cc74f6dc51526146",
 "game/hd/wall_plain.webp": "21d694c8bbceb0d0",
 "game/hd/wall_plain_s.webp": "bf832b936ca46859",
 "game/hd/wall_rubble.webp": "5d28bc65359ec66b",
 "game/hd/wall_rubble_s.webp": "ccec0386089b70b9",
 "game/hd/wall_slate.webp": "cae65b71ba427e7b",
 "game/hd/wall_slate_s.webp": "c5c6d8b32cc49bd9",
 "game/hd/wall_sooty.webp": "dc41e3c3d27b2aff",
 "game/hd/wall_sooty_s.webp": "908a7da59a104b39",
 "game/hd/wall_stock.webp": "386b1e133a5c097c",
 "game/hd/wall_stock_s.webp": "51d39b7ac95bd93b",
 "game/index.html": "7e101850bdce8a7c",
 "icon-192.png": "387200c09431b8e3",
 "icon-512.png": "de2d5687f8e0dda5",
 "icon-full-512.png": "a20580b2dac8dcd9",
 "index.html": "9f2710be2f044b2c",
 "manifest.webmanifest": "83bcdcd607a73e6b",
 "shell.js": "45aaefaa22bf3e66"
};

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
