// Keeps the second-by-second records of the rides (ride/tape.js) and the little street maps (ridemap.js) on this device. They are too big
// for the small store the list of rides is in, so they have a database of their own in the browser. Without one (a browser that forbids
// it) they stay until the page is closed. The list of rides does not need them: a ride whose record is gone still has its numbers.
const NAME = 'hb.rides', MOST = 200;       // so many rides keep their seconds (about 80 kB for an hour); after that the oldest make room

const mem = { tapes: new Map(), maps: new Map() };
let base = null;
function open() {
  return base || (base = new Promise((ok) => {
    let r; try { r = indexedDB.open(NAME, 1); } catch (e) { ok(null); return; }
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['tapes', 'maps']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); base = null; }; d.onclose = () => { base = null; }; ok(d); };
    r.onerror = () => ok(null); r.onblocked = () => ok(null);
  }));
}
const answer = (q) => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
async function get(store, key) { const m = mem[store].get(key); if (m) return m; const d = await open(); if (!d) return null; try { return (await answer(d.transaction(store).objectStore(store).get(key))) || null; } catch (e) { return null; } }
async function put(store, key, value) {
  const d = await open(); if (!d) { mem[store].set(key, value); return false; }
  const write = () => new Promise((ok, no) => { const t = d.transaction(store, 'readwrite'); t.objectStore(store).put(value, key); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); if (t.commit) t.commit(); });
  try { await write(); mem[store].delete(key); return true; } catch (e) { try { await thin(20); await write(); return true; } catch (e2) { mem[store].set(key, value); return false; } }   // (no room: the oldest go first)
}
const keys = async () => { const d = await open(); if (!d) return [...mem.tapes.keys()].sort(); try { return await answer(d.transaction('tapes').objectStore('tapes').getAllKeys()); } catch (e) { return []; } };
// ride ids begin with the time they were made, so they sort from old to new
async function thin(more = 0) { const all = await keys(), n = all.length - MOST + more; if (n <= 0) return; const d = await open(); if (!d) return; const s = d.transaction('tapes', 'readwrite').objectStore('tapes'); for (const k of all.slice(0, n)) s.delete(k); }

export const tapes = {
  /** t: what Tape.pack() gives. Called again and again during a ride: the newest copy stays */
  async keep(t) { const ok = await put('tapes', t.id, t); if (ok) thin().catch(() => {}); return ok; },
  get: (id) => get('tapes', id),
  async drop(ids) { for (const id of ids) mem.tapes.delete(id); const d = await open(); if (d) { const s = d.transaction('tapes', 'readwrite').objectStore('tapes'); for (const id of ids) s.delete(id); } },
  keys,
  keepMap: (key, m) => put('maps', key, m),
  map: (key) => get('maps', key),
  /** opened early, so that a page that is being closed can still write */
  ready: () => { open(); },
};
