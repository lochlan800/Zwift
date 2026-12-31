// DOM HUD + mini elevation profile (updates throttled; no per-frame layout work)
// Places are given in metres of the way there, also when the course is ridden the other way round (way 1, ride/wayback.js): the map stays as it is, the strip is read in the direction of riding
import { bars, chocolate, fmtBars, fmtKcal, squaresLeft } from './burn.js';

const GHOST = '#5cb8ff';   // the ghost's dot on the map and on the hill profile

export class Hud {
  constructor(route, name) {
    this.route = route; this.way = 0; this._from = null;   // _from: where this lap began, when it was not at its line (the ride was turned round there)
    this.el = {
      speed: document.getElementById('hSpeed'), power: document.getElementById('hPower'), dist: document.getElementById('hDist'),
      grad: document.getElementById('hGrad'), elev: document.getElementById('hElev'), time: document.getElementById('hTime'),
      kcal: document.getElementById('hKcal'), bars: document.getElementById('hBars'), cad: document.getElementById('hCad'),
    };
    { const e = document.getElementById('burnBar'); e.innerHTML = chocolate(); this.squares = [...e.querySelectorAll('.sq')]; this.pop = document.getElementById('burnPop'); this.whole = 0; this.onBar = null; }
    document.getElementById('routeName').textContent = name;
    this.canvas = document.getElementById('profile');
    this.ctx = this.canvas.getContext('2d');
    this.bg = null;
    this.acc = 0;
    this.last = {};
    this.map = new MiniMap(route); this.strip = null;   // strip: something else is drawn at the bottom, and there is no map
    this._resize = () => this.resize();
    window.addEventListener('resize', this._resize);
  }
  resize() {
    if (this.strip) { this.strip.resize(); return; }   // (the road that makes itself: made/coach.js)
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(10, c.clientWidth), h = Math.max(10, c.clientHeight);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    this.bg = document.createElement('canvas'); this.bg.width = c.width; this.bg.height = c.height;
    const g = this.bg.getContext('2d');
    const r = this.route, W = c.width, H = c.height, pad = 6 * dpr, top = 18 * dpr;
    const mn = r.minY - 2, mx = r.maxY + 2;
    // the stretch the strip shows: the whole line, or just the lap once a start section (lead-in) has been ridden
    const from = this._loopOnly ? r.lead : 0, span = r.length - from, way = this.way, along = (k) => (way ? r.length - k * span : from + k * span);
    this._map = (s, y) => [pad + ((way ? r.length - s : s - from) / span) * (W - 2 * pad), H - pad - ((y - mn) / (mx - mn)) * (H - pad - top)];
    const grd = g.createLinearGradient(0, top, 0, H);
    grd.addColorStop(0, 'rgba(255,190,90,0.85)'); grd.addColorStop(1, 'rgba(255,140,40,0.12)');
    g.beginPath();
    const N = 300;
    for (let k = 0; k <= N; k++) { const s = along(k / N); const [x, y] = this._map(s, r.smoothY(s)); k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.lineTo(W - pad, H); g.lineTo(pad, H); g.closePath();
    g.fillStyle = grd; g.fill();
    g.beginPath();
    for (let k = 0; k <= N; k++) { const s = along(k / N); const [x, y] = this._map(s, r.smoothY(s)); k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = 'rgba(255,220,160,0.95)'; g.lineWidth = 1.5 * dpr; g.stroke();
    g.fillStyle = 'rgba(220,230,245,0.7)'; g.font = `${9 * dpr}px system-ui, sans-serif`; g.textAlign = 'right';
    g.fillText(`${Math.round(r.maxY)} m`, W - pad, top - 4 * dpr);
    if (r.lead && !this._loopOnly) {   // a tick where the start section ends and the repeating lap begins
      const [x] = this._map(r.lead, mn); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(x - 0.5 * dpr, top - 2 * dpr, 1 * dpr, H - top);
      g.textAlign = 'left'; g.fillStyle = 'rgba(220,230,245,0.7)'; g.fillText('lap', x + 3 * dpr, top + 6 * dpr);
    }
    this.dpr = dpr;
    this.drawMarker(this._lastS || 0, null, this._from);
    this.map.resize();
  }
  // a place on the lap: on the way back its first metre is the line at the far end of the strip, not the near one
  _on(s) { return this.way ? s : this.route.wrapS(s); }
  drawMarker(s, ghost = null, from = null) {
    this._lastS = s; this._from = from;
    if (!this.bg) return;
    const loopOnly = this.route.lead > 0 && (this.way > 0 || s >= this.route.length);
    if (loopOnly !== !!this._loopOnly) { this._loopOnly = loopOnly; this.resize(); return; }
    if (ghost != null) ghost = this._on(ghost);
    s = this._on(s);
    const g = this.ctx, c = this.canvas;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(this.bg, 0, 0);
    const [x, y] = this._map(s, this.route.smoothY(s));
    const x0 = from == null || (this.way && from >= this.route.length) ? 0 : this._map(from, 0)[0]; g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x0, 0, x - x0, c.height);
    if (ghost != null) { const [a, b] = this._map(ghost, this.route.smoothY(ghost)); g.beginPath(); g.arc(a, b, 4 * this.dpr, 0, Math.PI * 2); g.fillStyle = GHOST; g.fill(); }
    g.beginPath(); g.arc(x, y, 5 * this.dpr, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    g.lineWidth = 2 * this.dpr; g.strokeStyle = '#ff8f2e'; g.stroke();
  }
  _set(k, v) { if (this.last[k] !== v) { this.last[k] = v; this.el[k].textContent = v; } }
  // a new ride starts with a clean map and profile (nothing left over from the last ride's lap)
  // way: 1 the other way round
  reset(way = 0) {
    this.whole = 0; this.pop.classList.add('hidden'); this.way = this.map.way = way; this._lastS = this._prevS = way ? this.route.length : 0; this._from = null; this.acc = 1; this._loopOnly = way > 0 && this.route.lead > 0;
    this.map.reset(); if (this.bg) this.resize();
  }
  // calories, chocolate bars, and the bar whose squares go one after the other (each in ten small steps)
  burn(kcal) {
    this._set('kcal', fmtKcal(kcal)); this._set('bars', fmtBars(kcal));
    const left = squaresLeft(kcal).map((v) => Math.ceil(v * 10 - 1e-6) / 10), key = left.join();
    if (key !== this._left) { this._left = key; this.squares.forEach((g, i) => { g.style.transform = left[i] < 1 ? `scaleX(${left[i]})` : ''; }); }
    const n = Math.floor(bars(kcal) + 1e-9); if (n > this.whole) { this.whole = n; this.barGone(n); }
  }
  // a whole bar is burnt: a message for a few seconds, in which its squares go
  barGone(n) {
    const e = this.pop; e.classList.add('hidden'); void e.offsetWidth;   // (starts the little show again)
    e.innerHTML = `${chocolate('going')}<div><b>Chocolate bar burnt!</b><span>${n === 1 ? 'Your first on this ride' : `That makes ${n} on this ride`}</span></div>`; e.classList.remove('hidden');
    clearTimeout(this._popT); this._popT = setTimeout(() => e.classList.add('hidden'), 6000);
    if (this.onBar) this.onBar(n);
  }
  update(dt, st) {
    // crossing the line clears the ridden trail on this very frame rather than at the next HUD tick
    if (st.way !== this.way) { this.way = this.map.way = st.way; this._lastS = st.s; this._from = st.from; this._prevS = null; this.map._from = st.from; if (this.bg) this.resize(); }   // turned round
    const ps = this._on(st.s), wrapped = this._prevS != null && Math.abs(ps - this._prevS) > this.route.lap / 2;
    this._prevS = ps;
    if (this.strip) this.strip.draw(dt); this.acc += dt;
    if (this.acc < 0.12 && !wrapped) return;
    this.acc = 0;
    // the speed in big figures, its tenths small beside them
    const v = (st.speed * 3.6).toFixed(1); if (this.last.speed !== v) { this.last.speed = v; const [a, b] = v.split('.'); this.el.speed.firstElementChild.textContent = a; this.el.speed.lastElementChild.textContent = `.${b}`; }
    this._set('power', String(Math.round(st.power))); this._set('cad', st.rpm == null ? '–' : String(Math.round(st.rpm)));
    this._set('dist', (st.dist / 1000).toFixed(2));
    const gp = st.grade * 100;
    { const g = Math.abs(gp).toFixed(1); this._set('grad', `${gp < 0 && g !== '0.0' ? '−' : ''}${g}%`); }   // never "−0.0%"
    this._set('elev', String(Math.round(st.elev)));
    this._set('time', fmtTime(st.time)); if (st.time >= 3600 !== !!this._long) { this._long = !this._long; this.el.time.closest('.hud-top').classList.toggle('long', this._long); }   // (an hour more needs room, on a phone)
    this.burn(st.kcal); if (this.strip) return;
    this.drawMarker(st.s, st.ghost, st.from);
    this.map.draw(st.s, false, st.ghost, st.from);
  }
}

// Corner map of the loop (north up). Route coloured by gradient, the part already ridden brighter, start/finish flag,
// and the rider as a dot with a heading arrow. The route is pre-rendered once per resize; only the marker redraws.
class MiniMap {
  constructor(route) {
    this.route = route; this.way = 0; this._from = null;
    this.canvas = document.getElementById('minimap');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    const p = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this._p = p;
    // sample the loop every ~12 m
    const N = Math.max(200, Math.round(route.length / 12));
    this.pts = [];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k <= N; k++) {
      const s = (k / N) * route.length; route.at(s, p);
      this.pts.push([p.x, p.z, s]);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    this.bounds = [x0, x1, z0, z1];
  }
  resize() {
    const c = this.canvas; if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(10, c.clientWidth), h = Math.max(10, c.clientHeight);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const W = c.width, H = c.height, pad = 12 * dpr;
    const [x0, x1, z0, z1] = this.bounds;
    const sc = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (z1 - z0));
    const ox = (W - (x1 - x0) * sc) / 2, oz = (H - (z1 - z0) * sc) / 2;
    this._m = (x, z) => [ox + (x - x0) * sc, oz + (z - z0) * sc];
    this.dpr = dpr;
    // route layer: dark casing, then gradient-coloured line
    const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
    const g = bg.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round';
    const path = (ctx) => { ctx.beginPath(); this.pts.forEach(([x, z], i) => { const [u, v] = this._m(x, z); i ? ctx.lineTo(u, v) : ctx.moveTo(u, v); }); };
    path(g); g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 6 * dpr; g.stroke();
    for (let i = 1; i < this.pts.length; i++) {
      const [xa, za, sa] = this.pts[i - 1], [xb, zb] = this.pts[i];
      const gr = this.route.gradient(sa) * (this.way ? -100 : 100);
      // (no orange here: orange on this map only ever means the part of this lap already ridden)
      g.strokeStyle = gr > 6 ? '#ff4a63' : gr > 3 ? '#ffe15a' : gr < -3 ? '#7fd4ff' : '#e9f1ff';
      g.lineWidth = 3 * dpr; g.beginPath();
      const [ua, va] = this._m(xa, za), [ub, vb] = this._m(xb, zb); g.moveTo(ua, va); g.lineTo(ub, vb); g.stroke();
    }
    // chequered flag at the start/finish of a loop, or at the finish of a point-to-point (with a dot at its start)
    const q = 3 * dpr, flag = ([fx, fz]) => { const [fu, fv] = this._m(fx, fz);
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { g.fillStyle = (a + b) % 2 ? '#111' : '#fff'; g.fillRect(fu - q + a * q, fv - q + b * q, q, q); }
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1 * dpr; g.strokeRect(fu - q, fv - q, 2 * q, 2 * q); };
    const dot = ([x, z]) => { const [u0, v0] = this._m(x, z); g.beginPath(); g.arc(u0, v0, 3.2 * dpr, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); };
    if (this.route.lead) { dot(this.pts[0]); flag(this.pts.reduce((a, b) => (Math.abs(b[2] - this.route.lead) < Math.abs(a[2] - this.route.lead) ? b : a))); }
    else if (this.route.closed) flag(this.pts[0]);
    else { dot(this.pts[0]); flag(this.pts[this.pts.length - 1]); }
    // north arrow
    g.fillStyle = 'rgba(220,230,245,0.75)'; g.font = `700 ${9 * dpr}px system-ui, sans-serif`; g.textAlign = 'center';
    g.fillText('N', W - 10 * dpr, 13 * dpr);
    g.beginPath(); g.moveTo(W - 10 * dpr, 15 * dpr); g.lineTo(W - 13 * dpr, 21 * dpr); g.lineTo(W - 7 * dpr, 21 * dpr); g.closePath(); g.fill();
    this.bg = bg;
    this.draw(this._lastS || 0, true, null, this._from);
  }
  reset() { this._lastS = this.way ? this.route.length : 0; this._from = null; this.draw(this._lastS, true); }
  draw(s, force, ghost = null, start = null) {
    if (!this.ctx || !this.bg) return;
    if (!force && Math.abs(s - (this._lastS ?? -1e9)) < 2 && Math.abs((ghost ?? -1e6) - (this._lastG ?? -1e6)) < 2) return;
    this._lastS = s; this._lastG = ghost; this._from = start;
    const g = this.ctx, c = this.canvas, dpr = this.dpr, L = this.route.length, way = this.way;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(this.bg, 0, 0);
    // ridden part, brighter overlay
    const sw = way ? s : this.route.closed ? this.route.wrapS(s) : ((s % L) + L) % L, from = start ?? (way ? L : this.route.lead && s >= L ? this.route.lead : 0), a0 = Math.min(from, sw), a1 = Math.max(from, sw);   // (on later laps the trail starts at the lap line)
    g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath();
    let started = false;
    if (a0) { this.route.at(a0, this._p); const [u, v] = this._m(this._p.x, this._p.z); g.moveTo(u, v); started = true; }
    for (const [x, z, ps] of this.pts) { if (ps < a0) continue; if (ps > a1) break; const [u, v] = this._m(x, z); started ? g.lineTo(u, v) : (g.moveTo(u, v), started = true); }
    if (way && started) { this.route.at(a1, this._p); const [u, v] = this._m(this._p.x, this._p.z); g.lineTo(u, v); }
    const p = this._p; this.route.at(sw, p); const [ru, rv] = this._m(p.x, p.z);
    if (started) { if (!way) g.lineTo(ru, rv); g.strokeStyle = 'rgba(255,143,46,0.95)'; g.lineWidth = 3.6 * dpr; g.stroke(); }
    if (ghost != null) { this.route.at(ghost, p); const [gu, gv] = this._m(p.x, p.z); g.beginPath(); g.arc(gu, gv, 4.6 * dpr, 0, Math.PI * 2); g.fillStyle = GHOST; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = 'rgba(8,16,34,0.85)'; g.stroke(); }
    // heading (near the end of a point-to-point, look back along the line instead of past its end)
    const back = !this.route.closed && sw + 15 > L, to = back ? sw - 15 : !way ? sw + 15 : sw - 15 < this.route.lead ? sw - 15 + this.route.lap : sw - 15;
    this.route.at(to, p); const [hu, hv] = this._m(p.x, p.z);
    const a = back ? Math.atan2(rv - hv, ru - hu) : Math.atan2(hv - rv, hu - ru);
    g.save(); g.translate(ru, rv); g.rotate(a);
    g.beginPath(); g.moveTo(11 * dpr, 0); g.lineTo(3 * dpr, -4.5 * dpr); g.lineTo(3 * dpr, 4.5 * dpr); g.closePath();
    g.fillStyle = '#fff'; g.fill();
    g.restore();
    g.beginPath(); g.arc(ru, rv, 5.5 * dpr, 0, Math.PI * 2); g.fillStyle = '#ff8f2e'; g.fill();
    g.lineWidth = 2 * dpr; g.strokeStyle = '#fff'; g.stroke();
  }
}

// (to the nearest second, as in My stats and on the ride's page: the same ride must not read 7:07 here and 7:08 there)
export function fmtTime(t) {
  t = Math.round(t);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
