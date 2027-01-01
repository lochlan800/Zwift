// The levels: a ladder of ten made-up worlds (src/worlds/). Each of them is a race against nineteen riders. Whoever comes in among the first ten of the
// twenty has passed and may go on to the next one, where the road is longer, the hills are higher and the riders are better.
// What you have reached is kept on this device only.
import { MEASURED } from '../ride/tape.js';

export const GOES = 10, OF = 20;
/** the ten worlds. when: the time of day there; who: what kind of riders you meet; km, up: about how long and how much uphill; tint: the colours of its card; line: one sentence about it */
export const WORLDS = [
  { id: 'level-1', name: 'Blossom Valley', when: 'Spring morning', who: 'Village riders', km: 4.3, up: 34, tint: ['#f4a9c0', '#4f79b8'], line: 'Cherry trees in flower, a still lake and a snow mountain.' },
  { id: 'level-2', name: 'Lavender Evening', when: 'Warm evening', who: 'Club riders', km: 4.6, up: 56, tint: ['#9a7bd1', '#f0a45c'], line: 'Purple fields, a village of pale stone and balloons in the sky.' },
  { id: 'level-3', name: 'Turquoise Coast', when: 'Bright noon', who: 'Strong club riders', km: 5.1, up: 80, tint: ['#2fb6c4', '#f3e3c0'], line: 'A road high above the sea, a white village and a lighthouse.' },
  { id: 'level-4', name: 'Giant Forest', when: 'Misty dawn', who: 'County racers', km: 5.5, up: 110, tint: ['#3f7d54', '#e2c98a'], line: 'Trees as tall as towers, light through the mist and a deep gorge.' },
  { id: 'level-5', name: 'Red Canyon', when: 'Sunset', who: 'National racers', km: 6, up: 140, tint: ['#d1603a', '#5a3a78'], line: 'Towers of red rock, hairpin bends and a steam train to race.' },
  { id: 'level-6', name: 'Waterfall Fjord', when: 'After the rain', who: 'Semi-professionals', km: 6.5, up: 180, tint: ['#4f93b0', '#8fb86a'], line: 'A hundred waterfalls come down the walls of a deep blue fjord.' },
  { id: 'level-7', name: 'Volcano Island', when: 'Dusk', who: 'Professionals', km: 7, up: 220, tint: ['#e0522c', '#2a2340'], line: 'Black sand, palm trees and a mountain that glows in the dark.' },
  { id: 'level-8', name: 'Snow Pass', when: 'Clear winter day', who: 'Stage winners', km: 7.5, up: 280, tint: ['#a9cfe8', '#3a6ea8'], line: 'A frozen lake, a tunnel of blue ice and a pass above the clouds.' },
  { id: 'level-9', name: 'Northern Lights', when: 'Night', who: 'Champions', km: 8, up: 320, tint: ['#3fc79a', '#3a2f7a'], line: 'Green light dances over the snow, lanterns show the way.' },
  { id: 'level-10', name: 'Road in the Sky', when: 'Sunrise', who: 'The best in the world', km: 9, up: 450, tint: ['#f5b46a', '#8fa8d8'], line: 'Islands that float above the clouds, and a castle at the end.' },
];
export const world = (id) => WORLDS.find((w) => w.id === id) || null, numberOf = (id) => WORLDS.findIndex((w) => w.id === id) + 1;

// ---------------------------------------------------------------- how strong the riders are
// The tenth of them rides at a share of what you can hold for twenty minutes, a bigger one on every level. That is said openly on the card of the level, and it is
// settled when you begin with a level: they do not get faster because you do.
export const SHARE = { legs: [0.62, 0.69, 0.75, 0.80, 0.84, 0.88, 0.91, 0.94, 0.97, 1.0], hand: [0.72, 0.76, 0.80, 0.83, 0.86, 0.89, 0.915, 0.94, 0.96, 0.98] };
/** without a trainer (push.js): what somebody who always pushes at the right moment gets out of it */
export const HAND = 195;
const FRONT = [1.32, 1.29, 1.26, 1.24, 1.22, 1.20, 1.18, 1.16, 1.14, 1.12], BACK = [0.62, 0.65, 0.68, 0.70, 0.73, 0.75, 0.77, 0.79, 0.81, 0.83], clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** the watts of the k-th best of the nineteen (1 the best), as a share of the tenth's */
export const ratio = (n, k) => { const i = clamp(n, 1, 10) - 1; return k <= GOES ? 1 + (FRONT[i] - 1) * ((GOES - k) / (GOES - 1)) ** 1.15 : 1 - (1 - BACK[i]) * ((k - GOES) / (OF - 1 - GOES)) ** 1.1; };

const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
/** the watts you can hold for about twenty minutes: out of your rides with a trainer, your own hour's best, or what you have said yourself. null: nobody knows yet.
 *  (a shorter best counts for a little less; pw: see digest in ride/sums.js) */
export function strength(rides, ftp, told = null) {
  let w = 0; for (const r of rides) if (r.by === MEASURED && Array.isArray(r.pw) && r.pw.length === 8) w = Math.max(w, r.pw[6] || 0, 0.93 * (r.pw[5] || 0), 0.85 * (r.pw[4] || 0), 1.05 * (r.pw[7] || 0));
  const f = num(ftp, 60, 500); w = Math.max(w, f ? f * 1.05 : 0, num(told, 40, 600) || 0); return w >= 40 ? Math.round(w) : null;
}
/** the watts that bring you in tenth */
export const lineFor = (n, how, legs) => { const s = SHARE[how][clamp(n, 1, 10) - 1]; return Math.round(how === 'hand' ? HAND * s : Math.max(45, legs * s)); };

// ---------------------------------------------------------------- what has been reached
const KEY = 'hb.levels.v1', HOW = ['legs', 'hand'];
const bestOf = (b) => { if (!b || typeof b !== 'object') return null; const place = num(b.place, 1, OF), time = num(b.time, 30, 36000); return place && time ? { place: Math.round(place), time, stars: starsFor(Math.round(place)), at: num(b.at, 0, 1e14) || 0, woke: Math.round(num(b.woke, 0, 9) || 0) } : null; };
export const starsFor = (place) => (place === 1 ? 3 : place <= 3 ? 2 : place <= GOES ? 1 : 0);
/** whatever lies in the browser's store is not to be trusted: only what makes sense is taken */
export function readLevels(text) {
  let o = null; try { o = JSON.parse(text ?? localStorage.getItem(KEY) ?? 'null'); } catch (e) { /* nothing there, or not ours */ }
  const out = { told: o && num(o.told, 40, 600), done: {} }; if (!o || typeof o !== 'object' || !o.done || typeof o.done !== 'object') return out;
  for (const w of WORLDS) { const d = Object.prototype.hasOwnProperty.call(o.done, w.id) ? o.done[w.id] : null; if (!d || typeof d !== 'object') continue;
    const q = { tries: Math.round(num(d.tries, 0, 1e6) || 0), line: {} }; for (const how of HOW) { const b = bestOf(d[how]); if (b) q[how] = b; const l = d.line && num(d.line[how], 20, 900); if (l) q.line[how] = l; } out.done[w.id] = q; }
  return out;
}
export function saveLevels(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage blocked: for this visit only */ } return p; }
const slot = (p, id) => p.done[id] || (p.done[id] = { tries: 0, line: {} });
export const passed = (p, id) => { const d = p.done[id]; return !!d && HOW.some((h) => d[h] && d[h].stars > 0); };
/** the first level is open to everybody, each of the others to whoever has passed the one before */
export const isOpen = (p, n) => n <= 1 || (n <= WORLDS.length && passed(p, WORLDS[n - 2].id));
/** the stars of a level: those you have ridden for, and those won without a trainer */
export const starsOf = (p, id) => { const d = p.done[id] || {}; return { legs: d.legs ? d.legs.stars : 0, hand: d.hand ? d.hand.stars : 0, woke: Math.max(d.legs ? d.legs.woke : 0, d.hand ? d.hand.woke : 0) }; };
/** the watts of the tenth rider of a level, settled the first time you ride it. fresh: you have said anew how strong you are */
export function settle(p, n, how, legs, fresh = false) { const q = slot(p, WORLDS[n - 1].id); if (fresh || !q.line[how]) { q.line[how] = lineFor(n, how, legs); } return q.line[how]; }
/** a race is over. -> { passed, first: for the first time, better: your best so far, opened: the world that is open now, or null } */
export function record(p, id, how, { place, time, woke = 0, at = Date.now() }) {
  const q = slot(p, id), before = passed(p, id), old = q[how], now = bestOf({ place, time, at, woke }), better = !old || now.place < old.place || (now.place === old.place && now.time < old.time), n = numberOf(id); q.tries++;
  if (better) q[how] = { ...now, woke: Math.max(now.woke, old ? old.woke : 0) }; else old.woke = Math.max(old.woke, now.woke);
  const ok = now.stars > 0; return { passed: ok, stars: now.stars, first: ok && !before, better, opened: ok && !before && n < WORLDS.length ? WORLDS[n] : null, before: old ? { ...old } : null };
}
