// Rides can go from one place to another (the game on the web, the laptop app, the phone app) by copy and paste, as one line of text:
// all rides, the best lap of every course (its ghost) and the rider's weight. Nothing is taken away where they come from, and what is
// pasted is checked field by field before it is kept (stats.js).
export const MARK = 'HORBURY-RIDES-1:';
const MOST = 6e6;   // no copy of rides comes near this, however many there are

const through = async (bytes, stream, most = Infinity) => {
  const out = []; let n = 0; const r = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > most) { r.cancel().catch(() => {}); throw new Error('too long'); } out.push(value); }
  return new Uint8Array(await new Blob(out).arrayBuffer());
};
const to64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const from64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
// a lap's distances as steps: short, and they pack well
const steps = (pts) => pts.map((p, i) => p - (i ? pts[i - 1] : 0)), sums = (d) => { let n = 0; return d.map((x) => (n += Number(x))); };

export async function packRides({ rides, ghosts, kg }) {
  const j = JSON.stringify({ rides, ghosts: ghosts.map(({ pts, ...g }) => ({ ...g, d: steps(pts) })), kg: kg || null });
  return MARK + to64(await through(new TextEncoder().encode(j), new CompressionStream('deflate')));
}
// what a pasted text holds, or null when it is something else
export async function unpackRides(text) {
  const t = String(text || '').replace(/\s+/g, ''); if (!t.startsWith(MARK) || t.length > MOST) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(await through(from64(t.slice(MARK.length)), new DecompressionStream('deflate'), MOST))); if (!o || !Array.isArray(o.rides) || !Array.isArray(o.ghosts)) return null;
    return { rides: o.rides, ghosts: o.ghosts.filter((g) => g && typeof g === 'object' && Array.isArray(g.d) && g.d.length < 50000).map(({ d, ...g }) => ({ ...g, pts: sums(d) })), kg: Number(o.kg) || null };
  } catch (e) { return null; }
}

// ------------------------------------------------------------------ the part of the stats page
const TOUCH = () => matchMedia('(pointer: coarse)').matches, some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const moveHtml = () => `<section class="st-sec st-move"><h3>Move my rides</h3>
  <p>Copy your rides here, then paste them in the game on another device or in the app. They stay here as well.</p>
  <div class="mv-row"><button class="tbl-btn" id="mvCopy">Copy my rides</button><button class="tbl-btn" id="mvPaste">Paste rides</button></div>
  <textarea id="mvText" class="hidden" rows="2" spellcheck="false" autocomplete="off" aria-label="Paste your rides here"></textarea>
  <p class="mv-say" id="mvSay" role="status"></p></section>`;
// give: () → { rides, ghosts, kg }; take: (what was pasted) → { rides, laps } that were new
export function wireMove(root, { give, take }) {
  const $ = (id) => root.querySelector('#' + id), say = (t, bad = false) => { const e = $('mvSay'); if (e) { e.textContent = t; e.classList.toggle('bad', bad); } };
  const box = (value, hint) => { const e = $('mvText'); e.classList.remove('hidden'); e.value = value; e.placeholder = hint; e.focus({ preventScroll: true }); if (value) e.select(); };
  const taken = async (text) => {
    const got = await unpackRides(text); if (!got) { say('That is not a copy of rides. Press Copy my rides where they are now, then paste here.', true); return; }
    const n = take(got), t = $('mvText'); if (t) { t.value = ''; t.classList.add('hidden'); }   // (the page has been drawn again by now)
    say(n.rides || n.laps ? `Done: ${[n.rides && some(n.rides, 'ride'), n.laps && some(n.laps, 'best lap')].filter(Boolean).join(' and ')} added.` : 'These rides are all here already.');
  };
  $('mvCopy').addEventListener('click', async () => {
    const all = await give(); if (!all.rides.length && !all.ghosts.length) { say('There are no rides to copy yet.', true); return; }
    const text = await packRides(all);
    try { await navigator.clipboard.writeText(text); say(`Copied: ${some(all.rides.length, 'ride')}. Now open the game where you want them, go to My stats and press Paste rides.`); } catch (e) { box(text, ''); say(TOUCH() ? 'Hold your finger on the text, then choose Copy.' : 'Hold Ctrl and press C to copy this text.'); }
  });
  $('mvPaste').addEventListener('click', async () => {
    if (window.horbury && window.horbury.paste) { taken(await window.horbury.paste()); return; }   // (the app can look by itself)
    box('', TOUCH() ? 'Hold your finger here, then choose Paste' : 'Hold Ctrl and press V'); say('');
  });
  $('mvText').addEventListener('paste', (e) => { const t = e.clipboardData && e.clipboardData.getData('text'); if (t) { e.preventDefault(); taken(t); } });
  $('mvText').addEventListener('keydown', (e) => e.stopPropagation());   // (letters are shortcuts in the game)
}
