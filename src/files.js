// The heavy parts of the game (each ride area's map, the people, the rider, the cars, the dogs) are files of their own beside the page:
// data/<name>.<fingerprint>.json = { about, <part>: gzip in base64, … }, written by vite.config.js. The page only knows their names and
// sizes ({ url, bytes }), so it stays small and a visitor fetches only the map of the ride they pick.
// A file that doesn't come, comes cut short or isn't the right one is asked for again by itself a few times; after that the player is
// asked (askAgain) and pressing the button carries on where the loading stopped.

export function b64ToBytes(b64) {
  const bin = atob(b64), n = bin.length, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function gunzip(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser lacks DecompressionStream (needs Chrome 80+/Safari 16.4+).');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const WAITS = [600, 2500], QUIET = 25000;           // tries after the first; how long nothing at all may arrive before a try is given up

// one try: the whole file as text, counting what has arrived
async function fetchOnce(file, at, seen, fresh) {
  const stop = new AbortController(); let timer = 0; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), QUIET); }; alive();
  try {
    const r = await fetch(new URL(file.url, at), { signal: stop.signal, ...(fresh ? { cache: 'reload' } : {}) }); if (!r.ok) throw new Error('answer ' + r.status);
    let text = '', n = 0;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader(), dec = new TextDecoder(), parts = [];
      for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); n += value.length; parts.push(dec.decode(value, { stream: true })); seen(n); }
      parts.push(dec.decode()); text = parts.join('');
    } else { text = await r.text(); n = text.length; seen(n); }
    let o = null; try { o = JSON.parse(text); } catch (e) { throw new Error(`not whole: ${n} bytes, should be ${file.bytes}`); }      // (half a file, or a "not found" page, cannot be read as JSON)
    if (!o || typeof o.about !== 'string') throw new Error('something else came'); return o;
  } finally { clearTimeout(timer); }
}

export function createFiles({ base = () => document.baseURI, askAgain = null, waits = WAITS } = {}) {
  const jobs = new Map(); let asking = null;
  const ask = (e) => asking || (asking = Promise.resolve(askAgain(e)).finally(() => { asking = null; }));   // several files may fail together: one question
  // a file on its way (asked for once, whoever wants it)
  function job(file) {
    let j = jobs.get(file); if (j) return j;
    j = { got: 0, wanted: false, tell: null }; jobs.set(file, j); const seen = (n) => { j.got = Math.min(n, file.bytes); if (j.tell) j.tell(); };
    j.done = (async () => {
      if (file.parts) { seen(file.bytes); return file.parts; }      // `vite dev` hands the data over with the page
      for (let t = 0; ; t++) {
        try { return await fetchOnce(file, base(), seen, t > 0); } catch (e) {
          seen(0); console.info('file: no', file.url, String(e && e.message || e));
          const k = t % (waits.length + 1); if (k < waits.length) { await rest(waits[k]); continue; }
          if (!j.wanted) { await new Promise((r) => { j.poke = r; }); continue; }      // fetched ahead of time: nobody is waiting yet, so nobody is bothered; tried afresh when it is needed
          if (!askAgain) throw e; await ask(e);
        }
      }
    })();
    j.done.catch(() => {}); return j;
  }
  return {
    /** starts fetching without anybody waiting for it */
    ahead(files) { for (const f of files) job(f); },
    /** all of them, in order: each a function that unpacks one part: await parts.height(). onShare(0..1) while they arrive */
    async get(files, onShare = () => {}) {
      const js = files.map(job), all = files.reduce((s, f) => s + f.bytes, 0) || 1, tell = () => onShare(js.reduce((s, j) => s + j.got, 0) / all);
      for (const j of js) { j.wanted = true; j.tell = tell; if (j.poke) j.poke(); } tell();
      const got = await Promise.all(js.map((j) => j.done)); for (const j of js) j.tell = null; files.forEach((f) => jobs.delete(f));   // the text can go once it is unpacked
      return got.map((g) => { const o = {}; for (const k in g) if (k !== 'about') o[k] = () => { const t = g[k]; g[k] = null; if (t == null) throw new Error('already unpacked: ' + k); return gunzip(b64ToBytes(t)); }; return o; });
    },
  };
}
