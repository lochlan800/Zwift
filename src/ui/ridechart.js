// The whole ride as a graph (ui/report.js): height, power, speed, heart rate and cadence one under the other over the same time or
// distance, each on its own scale, with one line that moves along all of them (mouse, finger or arrow keys) and a strip underneath that
// shows the whole ride and lets you look at a part of it more closely.
import { thin, distAt, timeAt } from '../ride/sums.js';
import { NO_CAD } from '../ride/tape.js';

// the lanes, from top to bottom. The colours stay with what they stand for on the whole page
export const LANES = [
  { id: 'y', name: 'Height', unit: 'm', colour: '#94a1b8', tall: 76, small: 66, fill: 0.16, floor: null },
  { id: 'w', name: 'Power', unit: 'W', colour: '#e07a1c', tall: 136, small: 122, fill: 0.14, floor: 0, least: 3 },
  { id: 'v', name: 'Speed', unit: 'km/h', colour: '#338ced', tall: 70, small: 62, fill: 0.1, floor: 0, by: 3.6, least: 2 },
  { id: 'hr', name: 'Heart rate', unit: 'bpm', colour: '#e24d8b', tall: 70, small: 62, fill: 0, floor: null, least: 2 },
  { id: 'cad', name: 'RPM', unit: 'leg turns a minute', colour: '#9887ef', tall: 58, small: 54, fill: 0, floor: 0, least: 4 },
];
export const colourOf = (id) => LANES.find((l) => l.id === id).colour;
const NS = 'http://www.w3.org/2000/svg', PAD = 36, RIGHT = 10, GAP = 24, AXIS = 24, TOP = 20, f1 = (v) => v.toFixed(1);
export const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
// whole steps for an axis: about `n` of them from a to b
export function steps(a, b, n, list = [1, 2, 5, 10]) { const raw = (b - a) / n, p = 10 ** Math.floor(Math.log10(raw)), by = list.map((m) => m * p).find((s) => raw <= s * 1.25) || 10 * p, out = []; for (let v = Math.ceil(a / by - 1e-6) * by; v <= b + by * 1e-6; v += by) out.push(Math.round(v * 1e6) / 1e6); return out; }
const TIMES = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1200, 1800, 3600, 7200];
const timeSteps = (a, b, n) => { const by = TIMES.find((s) => (b - a) / s <= n) || 14400, out = []; for (let v = Math.ceil(a / by - 1e-6) * by; v <= b + 1e-6; v += by) out.push(v); return out; };
const el = (name, at = {}, kids = []) => { const e = document.createElementNS(NS, name); for (const k in at) e.setAttribute(k, at[k]); for (const c of kids) e.appendChild(c); return e; };
const word = (x, y, s, at = {}) => { const t = el('text', { x: f1(x), y: f1(y), ...at }); t.textContent = s; return t; };

/**
 * box: an empty element; T: the ride (tape.js read); marks: [{ t, name }] lap lines and breaks
 * aim: { at, near } the heart rate that was asked for: a band in the heart's lane
 * on.move(t | null): the line was moved (null: it left), on.pick(a, b | null): a part was picked with the mouse, on.zoom()
 */
export function createRideChart({ box, T, aim = null, on = {} }) {
  const lanes = LANES.filter((l) => (l.id === 'hr' ? T.hr.some((v) => v > 0) : l.id === 'cad' ? T.cad.some((v) => v !== NO_CAD && v > 0) : true));
  let by = 'time', view = [0, T.n], lit = null, at = null, W = 0, PW = 0, small = false, drawn = [], raf = 0, drag = null;
  box.classList.add('rc'); box.textContent = '';
  const svg = el('svg', { class: 'rc-main', role: 'slider', tabindex: '0', 'aria-label': 'Move along the ride', 'aria-valuemin': 0, 'aria-valuemax': T.n, 'aria-valuenow': 0 }), over = el('g', { class: 'rc-over' }), still = el('g'), strip = el('svg', { class: 'rc-strip', 'aria-hidden': 'true' });
  svg.append(still, over); box.append(svg, strip);
  const end = T.d[T.n - 1], X = (t) => { const [a, b] = view; if (by === 'time') return PAD + (t - a) / (b - a) * PW; const da = distAt(T, a), db = distAt(T, b); return PAD + (distAt(T, t) - da) / Math.max(1, db - da) * PW; };
  const back = (x) => { const k = Math.max(0, Math.min(1, (x - PAD) / PW)), [a, b] = view; if (by === 'time') return a + k * (b - a); const da = distAt(T, a), db = distAt(T, b); return Math.max(a, Math.min(b, timeAt(T, da + k * (db - da)) ?? b)); };

  function draw() {
    W = Math.round(box.clientWidth) || W || 600; PW = W - PAD - RIGHT; small = W < 560; still.textContent = ''; drawn = [];
    const [a, b] = view, N = Math.max(2, Math.min(Math.round(PW / (small ? 1.5 : 1.6)), Math.ceil((b - a) * 2))), ts = new Float64Array(N + 1);
    if (by === 'time') for (let k = 0; k <= N; k++) ts[k] = a + (b - a) * k / N; else { const da = distAt(T, a), db = distAt(T, b); for (let k = 0; k <= N; k++) ts[k] = Math.max(a, Math.min(b, timeAt(T, da + (db - da) * k / N) ?? b)); }
    let y = TOP + 18;
    for (const l of lanes) {
      const H = small ? l.small : l.tall, m = l.by || 1, v = thin(T, l.id, ts, Math.max(l.least || 1, l.id === 'w' ? (b - a) / 420 : 0)); let lo = Infinity, hi = -Infinity;
      for (let k = 0; k <= N; k++) { v[k] *= m; if (v[k] < lo) lo = v[k]; if (v[k] > hi) hi = v[k]; }
      if (!(hi >= lo)) { lo = 0; hi = 1; }
      const keep = l.id === 'hr' && aim; if (keep) { lo = Math.min(lo, aim.at - aim.near - 3); hi = Math.max(hi, aim.at + aim.near + 3); }
      if (l.floor != null) lo = l.floor; if (hi - lo < (l.id === 'y' ? 12 : 10)) { const c = (hi + lo) / 2; if (l.floor == null) lo = c - (l.id === 'y' ? 6 : 10); hi = Math.max(hi, lo + (l.id === 'y' ? 12 : 20)); }
      const tick = steps(lo, hi, H > 100 ? 4 : 3, l.id === 'cad' ? [1, 3, 5, 10] : l.id === 'hr' ? [1, 2, 3, 5, 10] : undefined); hi += (hi - lo) * 0.08; if (l.floor == null) lo -= (hi - lo) * 0.08;
      const top = y, bottom = y + H, Y = (q) => bottom - (q - lo) / (hi - lo) * H, g = el('g');
      for (const q of tick) { const yy = Math.round(Y(q)) + 0.5; g.append(el('line', { x1: PAD, x2: PAD + PW, y1: yy, y2: yy, class: 'gl' + (q === l.floor ? ' base' : '') }), word(PAD - 6, yy + 3.5, String(q), { class: 'ax', 'text-anchor': 'end' })); }
      if (l.floor == null) g.append(el('line', { x1: PAD, x2: PAD + PW, y1: bottom + 0.5, y2: bottom + 0.5, class: 'gl base' }));
      if (keep) g.append(el('rect', { x: PAD, y: f1(Y(aim.at + aim.near)), width: PW, height: f1(Y(aim.at - aim.near) - Y(aim.at + aim.near)), class: 'keep' }), word(PAD + PW, top - 6, `“Perfect”: ${aim.at - aim.near} to ${aim.at + aim.near}`, { class: 'avg-t', 'text-anchor': 'end' }));
      let d = '', area = '', open = -1; const close = (k) => { if (open >= 0 && l.fill) area += `L${f1(X(ts[k]))},${f1(bottom)}L${f1(X(ts[open]))},${f1(bottom)}Z`; open = -1; };
      for (let k = 0; k <= N; k++) { if (Number.isNaN(v[k])) { if (k) close(k - 1); continue; } const p = `${f1(PAD + k / N * PW)},${f1(Y(v[k]))}`; if (open < 0) { open = k; d += 'M' + p; area += 'M' + p; } else { d += 'L' + p; area += 'L' + p; } }
      close(N); if (l.fill) g.append(el('path', { d: area, fill: l.colour, 'fill-opacity': l.fill })); g.append(el('path', { d, class: 'ln', stroke: l.colour, 'stroke-width': l.id === 'w' && !small ? 1.6 : 1.8 }));
      g.append(word(PAD, top - 6, l.name, { class: 'nm' }), word(PAD, top - 6, l.unit, { class: 'un' }));
      still.append(g); drawn.push({ l, top, bottom, Y, v, ts }); y = bottom + GAP;
    }
    // (the unit stands behind the name, wherever that ends)
    for (const g of still.children) { const n = g.querySelector('.nm'), u = g.querySelector('.un'); if (n && u) u.setAttribute('x', f1(PAD + (n.getComputedTextLength ? n.getComputedTextLength() : 40) + 6)); }
    const foot = y - GAP;
    // average power
    { const p = drawn.find((q) => q.l.id === 'w'), [ra, rb] = [Math.round(a), Math.round(b)]; let s = 0; for (let i = ra; i < rb; i++) s += T.w[i]; const w = s / Math.max(1, rb - ra), yy = p.Y(w), tx = word(PAD + PW, p.top - 6, `average ${Math.round(w)} W`, { class: 'avg-t', 'text-anchor': 'end' }); still.append(el('line', { x1: PAD, x2: PAD + PW, y1: f1(yy), y2: f1(yy), class: 'avg' }), tx);
      const tw = tx.getComputedTextLength ? tx.getComputedTextLength() : 80; still.append(el('line', { x1: PAD + PW - tw - 24, x2: PAD + PW - tw - 6, y1: p.top - 9.5, y2: p.top - 9.5, class: 'avg' })); }
    // laps and breaks, in a row of their own at the top
    const g = el('g'), turned = (T.turns || []).filter((q) => q[0] > 1), line = turned.length ? [...turned.map(([t]) => [t, 'Turned round']), ...T.laps.map(([t, , d], i) => [t, `Lap ${i + 2}`])].sort((p, q) => p[0] - q[0]) : [...(T.from ? [[T.from[0], 'Lap 1']] : T.laps.length ? [[0, 'Lap 1']] : []), ...T.laps.map(([t], i) => [t, `Lap ${i + 2}`])]; let last = -99;
    line.forEach(([t, name], i) => {
      if (t > b - 0.5) return; const x = Math.round(X(Math.max(a, t))) + 0.5, next = i + 1 < line.length ? X(Math.min(b, line[i + 1][0])) : PAD + PW; if (next < PAD + 1) return;
      if (t > a + 0.5) g.append(el('line', { x1: x, x2: x, y1: 6, y2: foot, class: 'lap' })); if (t >= T.n - 3) return;
      const wide = next - x, full = wide > (name.length > 8 ? 78 : 44); if (wide > 16 && x - last > (full ? 40 : 15)) { g.append(word(x + 5, 15, full ? name : name.length > 8 ? '↺' : name.slice(4), { class: 'lap-t' })); last = x; }
    });
    for (const [t, secs] of T.stops) if (t >= a && t <= b) { const x = Math.min(PAD + PW - 7, Math.max(PAD + 7, X(t))), c = el('g', { class: 'stop', transform: `translate(${f1(x)},11)` }, [el('line', { x1: 0, x2: 0, y1: 8, y2: foot - 11, class: 'stop-l' }), el('rect', { x: -8, y: -8, width: 16, height: 16, rx: 8 }), el('path', { d: 'M-2.2,-3.2V3.2M2.2,-3.2V3.2' })]), tt = el('title'); tt.textContent = `A break of ${clock(secs)}`; c.append(tt); g.append(c); }
    still.append(g);
    // the axis
    const da = distAt(T, a), db = distAt(T, b), list = by === 'time' ? timeSteps(a, b, small ? 5 : 10) : steps(da / 1000, db / 1000, small ? 4 : 9);
    for (const q of list) { const x = by === 'time' ? X(q) : PAD + (q * 1000 - da) / Math.max(1, db - da) * PW; if (x > PAD + PW - 4 && x < PAD + PW + 1 && list.length > 3) { still.append(word(PAD + PW, foot + 17, by === 'time' ? clock(q) : `${q} km`, { class: 'ax', 'text-anchor': 'end' })); continue; } still.append(word(x, foot + 17, by === 'time' ? clock(q) : `${q}${q === list[list.length - 1] || small ? ' km' : ''}`, { class: 'ax', 'text-anchor': x < PAD + 12 ? 'start' : 'middle' })); }
    svg.setAttribute('viewBox', `0 0 ${W} ${foot + AXIS}`); svg.setAttribute('height', foot + AXIS); svg.dataset.foot = foot;
    drawOver(); drawStrip();
  }
  // what moves: the picked part, the line and its dots
  function drawOver() {
    over.textContent = ''; const foot = +svg.dataset.foot, [a, b] = view;
    if (lit && lit[1] > a && lit[0] < b) { const x0 = X(Math.max(a, lit[0])), x1 = Math.max(x0 + 3, X(Math.min(b, lit[1]))); over.append(el('rect', { x: f1(x0), y: TOP, width: f1(x1 - x0), height: foot - TOP, class: 'part' }), el('line', { x1: f1(x0), x2: f1(x0), y1: TOP, y2: foot, class: 'part-e' }), el('line', { x1: f1(x1), x2: f1(x1), y1: TOP, y2: foot, class: 'part-e' })); }
    if (at == null || at < a || at > b) return;
    const x = X(at); over.append(el('line', { x1: f1(x), x2: f1(x), y1: TOP, y2: foot, class: 'here' }));
    for (const q of drawn) { const v = pick(q, at); if (!Number.isNaN(v)) over.append(el('circle', { cx: f1(x), cy: f1(q.Y(v)), r: 4.5, fill: q.l.colour, class: 'dot' })); }
  }
  const pick = (q, t) => { const { ts, v } = q, n = ts.length - 1; let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] >= t) hi = m; else lo = m + 1; } if (lo && t - ts[lo - 1] < ts[lo] - t) lo--; return v[lo]; };

  // ---- the strip: the whole ride, small, with a window on it
  const SH = 40, sx = (t) => PAD + (by === 'time' ? t / T.n : distAt(T, t) / end) * PW, sback = (x) => { const k = Math.max(0, Math.min(1, (x - PAD) / PW)); return by === 'time' ? k * T.n : timeAt(T, k * end) ?? T.n; };
  function drawStrip() {
    strip.textContent = ''; strip.setAttribute('viewBox', `0 0 ${W} ${SH}`); strip.setAttribute('height', SH); const N = Math.round(PW / 3), ts = Float64Array.from({ length: N + 1 }, (_, k) => sback(PAD + k / N * PW)), v = thin(T, 'y', ts, 1); let lo = Infinity, hi = -Infinity; for (const q of v) { lo = Math.min(lo, q); hi = Math.max(hi, q); } hi = Math.max(hi, lo + 8);
    let d = `M${PAD},${SH - 4}`; for (let k = 0; k <= N; k++) d += `L${f1(PAD + k / N * PW)},${f1(SH - 8 - (v[k] - lo) / (hi - lo) * (SH - 16))}`; d += `L${PAD + PW},${SH - 4}Z`;
    const [a, b] = view, x0 = sx(a), x1 = sx(b); strip.append(el('rect', { x: PAD, y: 2, width: PW, height: SH - 4, rx: 6, class: 'st-bg' }), el('path', { d, class: 'st-hill' }), el('rect', { x: PAD, y: 2, width: f1(Math.max(0, x0 - PAD)), height: SH - 4, class: 'st-off' }), el('rect', { x: f1(x1), y: 2, width: f1(Math.max(0, PAD + PW - x1)), height: SH - 4, class: 'st-off' }), el('rect', { x: f1(x0), y: 2.5, width: f1(Math.max(4, x1 - x0)), height: SH - 5, rx: 6, class: 'st-win' }));
    for (const x of [x0, x1]) strip.append(el('rect', { x: f1(x - 4), y: 10, width: 8, height: SH - 20, rx: 4, class: 'st-grip' }));
  }
  const least = Math.min(20, T.n), set = (a, b) => { if (b - a < least) { const c = (a + b) / 2; a = c - least / 2; b = c + least / 2; } if (a < 0) { b -= a; a = 0; } if (b > T.n) { a -= b - T.n; b = T.n; } view = [Math.max(0, a), Math.min(T.n, b)]; if (T.n - (view[1] - view[0]) < 1) view = [0, T.n]; };
  const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); on.zoom && on.zoom(view); }); };
  strip.addEventListener('pointerdown', (e) => {
    const r = strip.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, x0 = sx(view[0]), x1 = sx(view[1]); strip.setPointerCapture(e.pointerId); e.preventDefault();
    const whole = view[1] - view[0] >= T.n - 0.5, near = (q) => Math.abs(x - q) < 18; let how = near(x0) && !(near(x1) && x > (x0 + x1) / 2) ? 'a' : near(x1) ? 'b' : 'move'; if (how === 'move' && whole) how = 'new'; if (how === 'move' && (x < x0 || x > x1)) { const c = sback(x), h = (view[1] - view[0]) / 2; set(c - h, c + h); soon(); }
    drag = { how, x, from: [...view], t: sback(x) };
  });
  strip.addEventListener('pointermove', (e) => {
    if (!drag) return; const r = strip.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, t = sback(x);
    if (drag.how === 'a') set(Math.min(t, drag.from[1] - least), drag.from[1]); else if (drag.how === 'b') set(drag.from[0], Math.max(t, drag.from[0] + least)); else if (drag.how === 'new') { if (Math.abs(x - drag.x) > 8) set(Math.min(t, drag.t), Math.max(t, drag.t)); else return; } else { const m = t - drag.t; set(drag.from[0] + m, drag.from[1] + m); }
    soon();
  });
  for (const ev of ['pointerup', 'pointercancel']) strip.addEventListener(ev, () => { drag = null; });

  // ---- moving along the graph
  let sweep = null, touch = false;
  const where = (e) => { const r = svg.getBoundingClientRect(); return (e.clientX - r.left) * W / r.width; };
  function moveTo(t, quiet = false) { at = t == null ? null : Math.max(0, Math.min(T.n, t)); if (at != null) { svg.setAttribute('aria-valuenow', Math.round(at)); } drawOver(); if (!quiet && on.move) on.move(at); }
  svg.addEventListener('pointerdown', (e) => { if (e.button) return; touch = e.pointerType !== 'mouse'; sweep = { x: where(e), t: back(where(e)), on: false }; try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } moveTo(sweep.t); });
  svg.addEventListener('pointermove', (e) => {
    const x = where(e), t = back(x); if (sweep && !touch) { if (Math.abs(x - sweep.x) > 6) sweep.on = true; if (sweep.on) { lit = [Math.min(t, sweep.t), Math.max(t, sweep.t)]; } }
    if (touch && !sweep) return; moveTo(t);
  });
  const done = () => { if (sweep && sweep.on && lit && lit[1] - lit[0] >= 2 && on.pick) on.pick(lit[0], lit[1]); sweep = null; };
  svg.addEventListener('pointerup', done); svg.addEventListener('pointercancel', () => { sweep = null; });
  svg.addEventListener('pointerleave', () => { if (!touch && !sweep) moveTo(null); });
  svg.addEventListener('keydown', (e) => {
    const px = (view[1] - view[0]) / 100, far = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key], one = e.shiftKey ? px * 5 : Math.max(1, px);
    if (far) moveTo((at ?? (view[0] + view[1]) / 2) + far * one); else if (e.key === 'Home') moveTo(view[0]); else if (e.key === 'End') moveTo(view[1]); else if (e.key === 'Escape' && at != null) { moveTo(null); e.stopPropagation(); } else return; e.preventDefault();
  });

  return {
    lanes, draw, moveTo,
    /** what the lines show at a moment: { y, w, v, hr, cad }, NaN where nothing was measured */
    values(t) { const o = {}; for (const q of drawn) o[q.l.id] = pick(q, t); return o; },
    get view() { return view; }, get whole() { return view[1] - view[0] >= T.n - 0.5; },
    /** marks a part of the ride (ride clock), or none */
    light(a, b) { lit = a == null ? null : [a, b]; drawOver(); },
    /** 'time' or 'dist' along the bottom */
    along(k) { by = k; draw(); },
    /** shows only a part; without numbers the whole ride */
    zoom(a = 0, b = T.n) { set(a, b); draw(); on.zoom && on.zoom(view); },
    say(text) { svg.setAttribute('aria-valuetext', text); },
  };
}
