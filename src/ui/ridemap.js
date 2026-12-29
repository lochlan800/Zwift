// The street map behind a ride on the page after it (ui/report.js): roads, water, woods and parks round the course, from the game's own
// map data. A light copy (some 100 kB) is made while a ride's world is built and kept on this device (ui/tapes.js), so that the page
// can also show rides of a course that is not loaded.
const VERSION = 1, UP = -32768, PAD = 0.1;      // UP: lift the pen
const ROAD = { motorway: 'a', trunk: 'a', primary: 'a', secondary: 'a', tertiary: 'b', residential: 'c', unclassified: 'c', service: 'd', footway: 'p', path: 'p', track: 'p', cycleway: 'p', steps: 'p' };
const GREEN = [1, 1, 3, 0, 4, 0, 2, 1, 1, 2, 0];   // land cover class -> 0 built-up, 1 open land, 2 mown grass, 3 wood, 4 water

/** route: the ride's line; features, landcover, hf: the world's data (data.js) */
export function mapData({ route, features, landcover, hf }) {
  const N = Math.max(40, Math.round(route.length / 8)), line = new Float32Array((N + 1) * 2), prof = new Float32Array(N + 1), p = { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k <= N; k++) { const s = Math.min(route.length - 1e-3, (k / N) * route.length); route.at(s, p); line[k * 2] = p.x; line[k * 2 + 1] = p.z; prof[k] = route.smoothY(s); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  // what a box from nearly square to twice as wide as high can show of it
  const w = x1 - x0, h = z1 - z0, k = 1 / (1 - 2 * PAD), W = Math.max(w * k, h * k * 2) / 2 + 30, H = Math.max(h * k, w * k / 1.1) / 2 + 30, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const box = [cx - W, cz - H, cx + W, cz + H], near = Math.max(w, h) < 1600, scale = Math.max(1, Math.max(W, H) / 16000);
  const into = (x, z) => [Math.max(-32000, Math.min(32000, Math.round((x - cx) * 2 / scale))), Math.max(-32000, Math.min(32000, Math.round((z - cz) * 2 / scale)))];
  const seen = (P, X, Z) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const q of P) { a = Math.min(a, q[X]); b = Math.max(b, q[X]); c = Math.min(c, q[Z]); d = Math.max(d, q[Z]); } return b >= box[0] && a <= box[2] && d >= box[1] && c <= box[3]; };
  const out = {}, add = (kind, P, X, Z, least) => { const o = out[kind] || (out[kind] = []); let lx = 1e9, lz = 1e9; P.forEach((q, i) => { if (i && i < P.length - 1 && Math.hypot(q[X] - lx, q[Z] - lz) < least) return; lx = q[X]; lz = q[Z]; o.push(...into(lx, lz)); }); o.push(UP, UP); };
  const fine = near ? 1.5 : 5;
  for (const r of features.roads) { const c = ROAD[r.k]; if (c && r.p && r.p.length > 1 && !(c === 'd' && !near) && seen(r.p, 0, 2)) add(c, r.p, 0, 2, fine); }
  for (const r of features.rail) if (r.p && r.p.length > 1 && seen(r.p, 0, 2)) add('rail', r.p, 0, 2, fine);
  for (const r of features.waterways) if (r.p && r.p.length > 1 && seen(r.p, 0, 2)) add(r.w > 6 ? 'river' : 'stream', r.p, 0, 2, fine);
  for (const r of features.water) if (r.p && r.p[0] && seen(r.p[0], 0, 1)) for (const ring of r.p) add('water', ring, 0, 1, fine);
  if (near) for (const b of features.buildings) if (b.p && b.p.length > 2 && b.b > 25 && seen(b.p, 0, 1)) add('house', b.p, 0, 1, 0);
  const lines = {}; for (const key in out) lines[key] = Int16Array.from(out[key]);
  // the ground, in cells
  const cell = near ? hf.res : hf.res * 3, a = Math.max(hf.x0, box[0]), b = Math.max(hf.z0, box[1]), cols = Math.max(1, Math.floor((Math.min(hf.x0 + hf.width, box[2]) - a) / cell)), rows = Math.max(1, Math.floor((Math.min(hf.z0 + hf.depth, box[3]) - b) / cell)), cells = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const u = Math.floor((a + (i + 0.5) * cell - hf.x0) / hf.res), v = Math.floor((b + (j + 0.5) * cell - hf.z0) / hf.res); cells[j * cols + i] = GREEN[landcover[v * hf.cols + u]] || 0; }
  return { v: VERSION, cx, cz, scale, near, line, prof, length: route.length, lead: route.lead, closed: route.closed, box: [x0, z0, x1, z1], lines, ground: { x: a, z: b, cell, cols, rows, cells } };
}
export const mapOk = (m) => !!m && typeof m === 'object' && m.v === VERSION && m.line instanceof Float32Array && m.line.length > 4 && m.prof instanceof Float32Array && Array.isArray(m.box) && m.box.length === 4 && m.box.every(Number.isFinite) && !!m.lines && !!m.ground && m.ground.cells instanceof Uint8Array && m.ground.cells.length === m.ground.cols * m.ground.rows;

/** how a stretch of land [x0, z0, x1, z1] fits into a box of W x H dots: { x(x), y(z), k: dots a metre } */
export function fit(box, W, H, pad = Math.max(16, Math.min(W, H) * PAD)) {
  const w = Math.max(60, box[2] - box[0]), h = Math.max(60, box[3] - box[1]), k = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h), ox = W / 2 - (box[0] + box[2]) / 2 * k, oy = H / 2 - (box[1] + box[3]) / 2 * k;
  return { k, x: (x) => ox + x * k, y: (z) => oy + z * k };
}

const LAND = [null, [27, 40, 38], [31, 52, 42], [24, 53, 40], [32, 64, 96]];
const PENS = [['stream', '#264c70', 1], ['river', '#264c70', 7], ['p', 'rgba(190,205,230,.17)', 1], ['d', 'rgba(190,205,230,.13)', 2], ['c', 'rgba(190,205,230,.21)', 5], ['rail', 'rgba(190,205,230,.28)', 1], ['b', 'rgba(205,218,240,.33)', 7], ['a', 'rgba(222,230,246,.44)', 9]];   // the last number: how wide in metres
/** draws the map into a canvas of W x H css dots, seen as in `view` (fit) */
export function drawMap(canvas, m, view, W, H) {
  const dpr = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#161d2b'; g.fillRect(0, 0, W, H); if (!m) return;
  { const { x, z, cell, cols, rows, cells } = m.ground, t = document.createElement('canvas'); t.width = cols; t.height = rows; const c = t.getContext('2d'), img = c.createImageData(cols, rows);
    for (let i = 0; i < cells.length; i++) { const q = LAND[cells[i]]; if (q) { img.data[i * 4] = q[0]; img.data[i * 4 + 1] = q[1]; img.data[i * 4 + 2] = q[2]; img.data[i * 4 + 3] = 255; } }
    c.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t, view.x(x), view.y(z), cols * cell * view.k, rows * cell * view.k); }
  const path = (a, close) => { g.beginPath(); let up = true; for (let i = 0; i < a.length; i += 2) { if (a[i] === UP) { if (close && !up) g.closePath(); up = true; continue; } const u = view.x(m.cx + a[i] * m.scale / 2), v = view.y(m.cz + a[i + 1] * m.scale / 2); if (up) g.moveTo(u, v); else g.lineTo(u, v); up = false; } };
  if (m.lines.water) { path(m.lines.water, true); g.fillStyle = '#264c70'; g.fill('evenodd'); }
  if (m.lines.house) { path(m.lines.house, true); g.fillStyle = 'rgba(205,218,240,.13)'; g.fill(); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [kind, colour, metres] of PENS) if (m.lines[kind]) { path(m.lines[kind]); g.strokeStyle = colour; g.lineWidth = Math.max(kind === 'a' ? 1.6 : kind === 'b' ? 1.2 : 0.7, Math.min(9, metres * view.k)); g.stroke(); }
}

/** street names beside the ride's line, as many as fit without touching each other or the line. names: [{ text, x, z, dx, dz }] (a place on the line and which way it runs there), most important first */
export function labels(names, view, W, H, line, size = 11) {
  const c = document.createElement('canvas').getContext('2d'); c.font = `600 ${size}px system-ui, sans-serif`;
  const dots = []; for (let i = 0; i < line.length; i += 2) dots.push([view.x(line[i]), view.y(line[i + 1])]);
  const put = [], hit = (r) => r[0] < 4 || r[1] < 4 || r[2] > W - 4 || r[3] > H - 4 || put.some((q) => r[0] < q.r[2] + 8 && r[2] > q.r[0] - 8 && r[1] < q.r[3] + 4 && r[3] > q.r[1] - 4) || dots.some(([x, y]) => x > r[0] - 5 && x < r[2] + 5 && y > r[1] - 4 && y < r[3] + 4);
  for (const n of names) {
    const w = c.measureText(n.text).width, x = view.x(n.x), y = view.y(n.z), l = Math.hypot(n.dx, n.dz) || 1; let nx = -n.dz / l, ny = n.dx / l; if (nx * (x - W / 2) + ny * (y - H / 2) < 0) { nx = -nx; ny = -ny; }   // (first on the outside of the loop)
    for (const side of [1, -1]) { let done = false; for (const far of [9, 14, 20]) { const px = x + nx * side * (far + w / 2 * Math.abs(nx)), py = y + ny * side * (far + size * 0.45), r = [px - w / 2, py - size * 0.6, px + w / 2, py + size * 0.6]; if (hit(r)) continue; put.push({ text: n.text, x: px, y: py, r }); done = true; break; } if (done) break; }
  }
  return put;
}

const NS = 'http://www.w3.org/2000/svg', put = (name, at = {}) => { const e = document.createElementNS(NS, name); for (const k in at) e.setAttribute(k, at[k]); return e; };
/**
 * The map on the page: the streets, the way that was ridden and a dot that goes along with the graph.
 * box: an empty element; T: the ride (tape.js read); map: mapData() of its course, or null (then the line stands alone); on.move(t): a place on the line was touched
 */
export function createRideMap({ box, T, map, on = {} }) {
  if (!mapOk(map)) map = null; box.classList.add('rmap'); box.textContent = '';
  const canvas = document.createElement('canvas'), svg = put('svg', { role: 'img', 'aria-label': 'Map of the ride' }), course = put('path', { class: 'rl-course' }), under = put('path', { class: 'rl-under' }), way = put('path', { class: 'rl-way' }), part = put('path', { class: 'rl-part' }), names = put('g', { class: 'rl-names' }), ends = put('g'), dot = put('g', { class: 'rl-dot', visibility: 'hidden' });
  dot.append(put('circle', { r: 13, class: 'halo' }), put('circle', { r: 7 })); svg.append(course, under, way, names, part, ends, dot); box.append(canvas, svg);
  if (map) { const c = document.createElement('small'); c.className = 'rmap-c'; c.textContent = '© OpenStreetMap contributors'; box.append(c); }
  let line = map ? map.line : null, bounds = map ? map.box : null, view = null, W = 0, H = 0, now = null, lit = null;
  if (!map) { const p = []; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < T.n; i += 2) { p.push(T.x[i], T.z[i]); x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); } line = Float32Array.from(p); bounds = [x0, z0, x1, z1]; }
  const f = (v) => v.toFixed(1), rows = (a, b) => { let d = '', lx = 1e9, ly = 1e9; a = Math.max(0, Math.floor(a)); b = Math.min(T.n - 1, Math.ceil(b)); for (let i = a; i <= b; i++) { const x = view.x(T.x[i]), y = view.y(T.z[i]); if (i !== b && Math.hypot(x - lx, y - ly) < 1.2) continue; d += `${d ? 'L' : 'M'}${f(x)},${f(y)}`; lx = x; ly = y; } return d; };
  // a place on the ride's line, some metres from the lap line, and which way it runs there
  const place = (s) => { if (!map) return null; const n = line.length / 2 - 1, k = Math.max(1, Math.min(n - 1, Math.round(s / map.length * n))); return { x: line[k * 2], z: line[k * 2 + 1], dx: line[k * 2 + 2] - line[k * 2 - 2], dz: line[k * 2 + 3] - line[k * 2 - 1] }; };
  function draw() {
    W = Math.round(box.clientWidth) || 400; H = Math.round(box.clientHeight) || 280; view = fit(bounds, W, H); drawMap(canvas, map, view, W, H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    let d = ''; for (let i = 0; i < line.length; i += 2) d += `${i ? 'L' : 'M'}${f(view.x(line[i]))},${f(view.y(line[i + 1]))}`; course.setAttribute('d', d);
    const once = T.closed && T.lap > 0 && !(T.turns && T.turns.some((q) => q[1] > 0)) ? T.lead + T.lap * 1.002 : Infinity; let last = T.n - 1; if (T.d[last] > once) { last = 0; while (T.d[last] < once) last++; } const w = rows(0, last); under.setAttribute('d', w); way.setAttribute('d', w);
    ends.textContent = ''; const a = [view.x(line[0]), view.y(line[1])]; ends.append(put('circle', { cx: f(a[0]), cy: f(a[1]), r: 5.5, class: 'rl-start' })); if (!T.closed) ends.append(put('rect', { x: f(view.x(line[line.length - 2]) - 5), y: f(view.y(line[line.length - 1]) - 5), width: 10, height: 10, rx: 2, class: 'rl-start' }));
    names.textContent = ''; if (map && T.streets.length > 1) {
      const by = new Map(); T.streets.forEach(([s, name], i) => { if (!name) return; const b = i + 1 < T.streets.length ? T.streets[i + 1][0] : map.length, o = by.get(name); if (!o || b - s > o.len) by.set(name, { len: b - s, mid: (s + b) / 2 }); });
      const want = [...by].sort((p, q) => q[1].len - p[1].len).slice(0, W < 420 ? 7 : 12).map(([text, o]) => ({ text, ...place(o.mid) })); for (const n of labels(want, view, W, H, line)) { const t = put('text', { x: f(n.x), y: f(n.y + 3.8), 'text-anchor': 'middle' }); t.textContent = n.text; names.append(t); } }
    show(); light(...(lit || []));
  }
  function show() { if (now == null || !view) { dot.setAttribute('visibility', 'hidden'); return; } const k = Math.max(0, Math.min(T.n - 1, now - 1)), i = Math.floor(k), j = Math.min(T.n - 1, i + 1), m = k - i; dot.setAttribute('visibility', 'visible'); dot.setAttribute('transform', `translate(${f(view.x(T.x[i] + (T.x[j] - T.x[i]) * m))},${f(view.y(T.z[i] + (T.z[j] - T.z[i]) * m))})`); }
  function light(a, b) { lit = a == null ? null : [a, b]; if (view) part.setAttribute('d', lit ? rows(a, b) : ''); }
  // the nearest place on the line, on the lap the dot is on
  const near = (e) => { const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = 32 * 32, at = null; const ref = now ?? 0; for (let i = 0; i < T.n; i += 2) { const dx = view.x(T.x[i]) - x, dy = view.y(T.z[i]) - y, c = dx * dx + dy * dy + Math.abs(i - ref) / T.n * 40; if (c < best) { best = c; at = i + 1; } } return at; };
  let down = false; svg.addEventListener('pointerdown', (e) => { down = true; const t = near(e); if (t != null && on.move) on.move(t); }); svg.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' && !down) return; const t = near(e); if (on.move) on.move(t); });
  for (const ev of ['pointerup', 'pointercancel']) svg.addEventListener(ev, () => { down = false; }); svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && on.move) on.move(null); });
  return { draw, light, mark(t) { now = t; show(); }, dataset: map };
}
