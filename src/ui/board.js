// The other riders on the screen while you ride: your place among them with who is just in front and just behind (the board), and the names over those
// who are near (the tags). Both only look at field.js; nothing in here changes where anybody is.
import * as THREE from 'three';
import { KITS } from '../ride/club.js';

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
/** the two main colours of a kit, as the background of a small mark */
export const kitMark = (who) => { const k = KITS[who.kit]; return `linear-gradient(115deg, ${hex(k.a)} 56%, ${hex(k.b)} 57%)`; };
export const ordinal = (n) => { const t = n % 100, u = n % 10; return `${n}${t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`; };
/** a gap in seconds, short enough to read while riding */
export const fmtGap = (s) => { const n = Math.round(Math.abs(s)); return n < 60 ? `${n} s` : n < 3600 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${Math.floor(n / 3600)} h ${Math.floor(n % 3600 / 60)}`; };

/** everybody in the order of the ride, you among them (who: null): [{ who, d, gap }], gap in seconds, + = ahead of you */
export function standing(field) {
  const all = field.riders.map((r) => ({ who: r.who, d: r.d, r })); all.push({ who: null, d: field.dist, r: null });
  return all.sort((a, b) => b.d - a.d || (a.who ? 1 : -1));
}

// ---------------------------------------------------------------- the board
const ROWS = 6, EVERY = 0.5;
export class Board {
  constructor(el) {
    this.el = el; this.t = 0; this.at = 0; el.innerHTML = '<div class="bd-top"><b></b><span></span></div><ol></ol>'; [this.place, this.of] = [el.querySelector('b'), el.querySelector('span')]; const ol = el.querySelector('ol');
    this.rows = Array.from({ length: ROWS }, () => { const li = document.createElement('li'); li.innerHTML = '<i></i><s></s><span></span><em></em>'; ol.append(li); const [n, kit, name, gap] = li.children; return { li, n, kit, name, gap, key: '' }; });
  }
  hide() { this.el.classList.add('hidden'); this.t = 0; }
  /** once a frame while riding; field: or null (nobody else is there) */
  update(dt, field) {
    if (!field) { this.hide(); return; } if ((this.t -= dt) > 0) return; this.t = EVERY;
    const all = standing(field), me = all.findIndex((x) => !x.who), n = me + 1, show = [];
    // the leader, two in front of you, you, two behind you; at either end of the field there are more on the other side
    let a = Math.max(0, me - 2), b = Math.min(all.length - 1, me + 2); if (me < 2) b = Math.min(all.length - 1, a + 4); if (me > all.length - 3) a = Math.max(0, b - 4);
    if (a > 0) show.push(0); for (let i = a; i <= b; i++) show.push(i);
    this.el.classList.remove('hidden'); if (this.at !== n) { if (this.at) { this.el.classList.remove('up', 'down'); void this.el.offsetWidth; this.el.classList.add(n < this.at ? 'up' : 'down'); } this.at = n; this.place.textContent = ordinal(n); this.of.textContent = `of ${all.length}`; }
    this.rows.forEach((row, k) => {
      const i = show[k], x = i == null ? null : all[i]; if (!x) { if (row.key !== '-') { row.key = '-'; row.li.className = 'hidden'; } return; }
      const gap = x.who ? field.gap(x.r) : 0, text = x.who ? fmtGap(gap) : '', cls = `${x.who ? (gap >= 0 ? 'ahead' : 'behind') : 'you'}${Math.abs(i - me) > 1 ? ' far' : ''}${k === 0 && a > 0 ? ' first' : ''}`, key = `${i}|${x.who ? x.who.id : ''}|${text}|${cls}`; if (key === row.key) return; row.key = key;
      row.li.className = cls; row.n.textContent = i + 1; row.kit.style.background = x.who ? kitMark(x.who) : ''; row.name.textContent = x.who ? x.who.name : 'You'; row.gap.textContent = text;
    });
  }
  reset() { this.at = 0; this.t = 0; for (const r of this.rows) r.key = ''; this.el.classList.remove('up', 'down'); }
}

// ---------------------------------------------------------------- the names over the riders
const MOST = 5, NEAR = 3.2, FAR = 36;
export class Tags {
  constructor(parent) { this.parent = parent; this.v = new THREE.Vector3(); this.list = Array.from({ length: MOST }, () => { const el = document.createElement('div'); el.className = 'tag'; el.innerHTML = '<i></i><span></span>'; el.style.opacity = '0'; parent.append(el); return { el, kit: el.firstChild, name: el.lastChild, who: null, o: 0, want: 0, x: 0, y: 0, shown: -1 }; }); }
  clear() { for (const t of this.list) { t.who = null; t.o = 0; if (t.shown !== 0) { t.shown = 0; t.el.style.opacity = '0'; } } }
  /** once a frame, with the camera where it is for this picture. views: those in the picture, the nearest first (fieldview.js); you: where your own rider is */
  update(dt, views, camera, you) {
    const w = innerWidth, h = innerHeight, v = this.v, busy = []; for (const t of this.list) t.want = 0;
    const place = (r) => { v.set(r.x, r.y + 1.86 * r.r.who.size, r.z).project(camera); return v.z < 1 && Math.abs(v.x) < 0.96 && v.y < 0.93 && v.y > -0.9 ? { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h - 9 } : null; };
    // no name where your own rider is: right behind your head it would look like yours
    let mine = null; if (you) { v.set(you.x, you.y + 1.72, you.z).project(camera); if (v.z < 1) { const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h; v.set(you.x, you.y + 0.2, you.z).project(camera); mine = { x, y, h: (0.5 - v.y * 0.5) * h - y }; } }
    const over = (p) => mine && mine.h > 60 && Math.abs(p.x - mine.x) < 40 + mine.h * 0.2 && p.y > mine.y - 14 && p.y < mine.y + mine.h;
    let n = 0; for (const r of views) {
      if (n >= MOST) break; if (r.d < NEAR || r.see < 0.55 || r.r.show < 0.9) continue; if (r.d > FAR) break; const p = place(r); if (!p || over(p)) continue;
      if (busy.some((b) => Math.abs(b.x - p.x) < 78 && Math.abs(b.y - p.y) < 21)) continue; busy.push(p); n++;
      const who = r.r.who, t = this.list.find((q) => q.who === who) || this.list.find((q) => !q.who) || this.list.find((q) => q.want === 0 && q.o < 0.05 && !views.some((z) => z.r.who === q.who && z.d < r.d)); if (!t) continue;
      if (t.who !== who) { t.who = who; t.o = 0; t.name.textContent = who.name; t.kit.style.background = kitMark(who); } t.want = Math.min(1, (FAR - r.d) / 9, (r.d - NEAR) / 1.2 + 0.2); t.x = p.x; t.y = p.y;
    }
    const k = Math.min(1, dt * 8); for (const t of this.list) {
      if (!t.who) continue; t.o += (t.want - t.o) * k; if (t.want === 0 && t.o < 0.04) { t.o = 0; t.who = null; }
      const o = Math.round(t.o * 20) / 20; if (o !== t.shown) { t.shown = o; t.el.style.opacity = String(o); } if (t.want > 0) t.el.style.transform = `translate3d(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}
