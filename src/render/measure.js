// What takes the time when the ride is drawn on this device: the numbers behind the speed check (ui/speedcheck.js). Some twenty seconds; nothing of it leaves the device.
const now = () => performance.now(), mid = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0), r1 = (x) => Math.round(x * 10) / 10;
const beat = () => new Promise((go) => { const t = setTimeout(() => go(now()), 400); requestAnimationFrame(() => { clearTimeout(t); go(now()); }); });   // (a window out of sight gets no beats at all)

// what hangs in the world, in the words of the sheet
export const PARTS = [
  ['ground', /^(terrain|roads|far land|water|chalk)$/], ['buildings', /^(buildings|bar-biccari|walls|streetlife|furniture|cafes|bunting|buntingline|startbanner|signs|barriers|stoneposts)$/],
  ['trees', /^(trees|trailside)$/], ['grass', /^grass$/], ['people', /^(humans|dogs|leads|animals|birds|climbfest|crowd)$/], ['cars', /^(fleet|traffic.*)$/], ['rider', /^(rider|ghost|spray)$/],
];
/** takes the drawings of a part out of the picture, and out of the shadows; what it gives back puts them in again */
function without(scene, rx) { const was = []; for (const c of scene.children) if (rx.test(c.name)) c.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) { was.push(o, o.layers.mask); o.layers.mask = 0; } }); return () => { for (let i = 0; i < was.length; i += 2) was[i].layers.mask = was[i + 1]; }; }

/**
 * draw(): one picture, logic and all · logic(): the same without drawing · at(share of the ride) · ride(m/s) · dots(k): k times the dots in each direction
 * tell(share, words) · gone(): the drawing was taken away, or the window is out of sight
 */
export async function measure({ renderer, scene, draw, logic, at, ride, dots, tell, gone, places = [0, 0.22, 0.4, 0.55, 0.8] }) {
  const gl = renderer.getContext(), px = new Uint8Array(4), out = { at: Date.now() }, wait = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const pace = (n) => { const t0 = now(); for (let i = 0; i < n; i++) draw(); wait(); return (now() - t0) / n; };
  // the best of a few goes: whatever else the computer is doing only ever makes it slower
  const time = async (ms = 260) => { let t = pace(1), best = 1e9; await beat(); for (let i = 0, t0 = now(); (i < 3 || now() - t0 < ms) && i < 12; i++) { t = pace(t > 45 ? 1 : t > 18 ? 2 : 4); best = Math.min(best, t); await beat(); if (gone()) throw new Error('stopped'); } return best; };
  const steps = 1 + places.length + 1 + 2 + PARTS.length + 1; let done = 0; const next = (words) => tell(done++ / steps, words);

  next('Counting the beats of your screen'); { const a = []; let t = await beat(); for (let i = 0; i < 40; i++) { const u = await beat(); a.push(u - t); t = u; if (gone()) throw new Error('stopped'); } out.beat = r1(1000 / mid(a.slice(4))); }
  out.places = []; let worst = 0, where = places[0];
  for (const p of places) { next('Drawing the ride in five places'); at(p); draw(); await beat(); const t = await time(200); out.places.push(r1(t)); if (t > worst) { worst = t; where = p; } }
  next('Finding out what takes the time'); at(where); draw(); await time(120); out.now = r1(await time(400));
  { const a = [], b = [], n = 12; for (let i = 0; i < n; i++) { let t = now(); logic(); a.push(now() - t); wait(); t = now(); draw(); b.push(now() - t); wait(); if (i % 3 === 2) await beat(); } out.logic = r1(mid(a)); out.send = r1(Math.max(0, mid(b) - mid(a))); }
  next(); dots(0.5); draw(); out.quarter = r1(await time()); dots(1); draw();
  next(); renderer.shadowMap.autoUpdate = false; out.shadows = r1(out.now - await time()); renderer.shadowMap.autoUpdate = true;
  out.parts = {}; const all = [];
  for (const [name, rx] of PARTS) { next(); const back = without(scene, rx); try { draw(); out.parts[name] = r1(out.now - await time()); } finally { back(); } }
  { for (const [, rx] of PARTS) all.push(without(scene, rx)); try { draw(); out.empty = r1(await time()); } finally { for (const b of all.reverse()) b(); } }
  // and as it is when riding: the pictures that really come in four seconds
  next('Riding for a few seconds'); at(where); draw(); await beat(); ride(8); { const a = []; let t = await beat(); const t0 = t; while (t - t0 < 4000) { draw(); const u = await beat(); a.push(u - t); t = u; if (gone()) throw new Error('stopped'); } ride(0); out.shown = r1(a.length / ((t - t0) / 1000)); out.longest = Math.round(Math.max(...a.slice(2))); const m = mid(a); out.late = Math.round(100 * a.filter((x) => x > m * 1.6).length / a.length); }
  tell(1); return out;
}
