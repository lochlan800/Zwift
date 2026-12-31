// What a recorded ride (tape.js) adds up to: averages, best efforts, time at each effort, laps, climbs and splits. Plain sums over the
// rows, no guesses about the rider. A stretch is given as rows [a, b), which is also seconds of ride time.
import { MEASURED, FROM_SPEED, NO_CAD } from './tape.js';
import { streetAt } from './places.js';

// the lengths of time that best efforts are kept for (seconds)
export const EFFORTS = [5, 15, 30, 60, 300, 600, 1200, 3600];
const CURVE = [1, 2, 3, 5, 7, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10800, 14400, 21600];

// running totals, made once per ride: any stretch is then one subtraction
function sums(T) {
  if (T._sums) return T._sums; const n = T.n, W = new Float64Array(n + 1), M = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) { W[i + 1] = W[i] + T.w[i]; M[i + 1] = M[i] + (T.src[i] === MEASURED ? 1 : 0); }
  return (T._sums = { W, M });
}
export const measured = (T) => sums(T).M[T.n];                                  // how many seconds were ridden with real watts
export const distAt = (T, t) => { if (!(t > 0)) return 0; const i = Math.min(T.n, t), k = Math.floor(i), a = k ? T.d[k - 1] : 0; return k >= T.n ? T.d[T.n - 1] : a + (T.d[k] - a) * (i - k); };
// the ride clock at which a distance was reached, or null when it was not
export function timeAt(T, d) {
  if (d <= 0) return 0; if (d > T.d[T.n - 1]) return null;
  let lo = 0, hi = T.n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (T.d[m] >= d) hi = m; else lo = m + 1; }
  const p = lo ? T.d[lo - 1] : 0; return lo + (T.d[lo] > p ? (d - p) / (T.d[lo] - p) : 1);
}

// everything about a stretch of the ride
export function part(T, a = 0, b = T.n) {
  a = Math.max(0, Math.min(T.n, Math.round(a))); b = Math.max(a, Math.min(T.n, Math.round(b)));
  const time = b - a, d0 = a ? T.d[a - 1] : 0, dist = time ? T.d[b - 1] - d0 : 0, w = time ? (sums(T).W[b] - sums(T).W[a]) / time : 0;
  let up = 0, down = 0, hr = 0, hrN = 0, hrMax = 0, cad = 0, cadN = 0, cadMax = 0, wMax = 0, vMax = 0, turns = 0, legs = 0, cadKnown = 0, top = -Infinity, low = Infinity;
  for (let i = a; i < b; i++) {
    const e = T.y[i] - (i ? T.y[i - 1] : T.y[0]), v = T.d[i] - (i ? T.d[i - 1] : 0); if (e > 0) up += e; else down -= e;
    if (T.y[i] > top) top = T.y[i]; if (T.y[i] < low) low = T.y[i]; if (T.w[i] > wMax) wMax = T.w[i]; if (v > vMax) vMax = v;
    if (T.hr[i]) { hr += T.hr[i]; hrN++; if (T.hr[i] > hrMax) hrMax = T.hr[i]; }
    const c = T.cad[i]; if (c !== NO_CAD) { cadKnown++; turns += c / 60; if (c > 0) { cad += c; cadN++; if (c > cadMax) cadMax = c; } }
    if (T.w[i] > 10 || (c !== NO_CAD && c > 10)) legs++;
  }
  return { a, b, time, dist, w, work: w * time / 1000, v: time ? dist / time : 0, up, down, g: dist > 0 ? (T.y[b - 1] - T.y[a ? a - 1 : 0]) / dist : 0, top, low, wMax, vMax, turns: cadKnown ? turns : null, legs,
    hr: hrN ? hr / hrN : null, hrMax: hrN ? hrMax : null, cad: cadN ? cad / cadN : null, cadMax: cadN ? cadMax : null, hrN };
}

// the hardest stretch of so many seconds: { w, a, b }, or null when no stretch that long was ridden with real watts throughout
export function best(T, secs, all = false) {
  const { W, M } = sums(T); let w = -1, at = 0;
  for (let i = 0; i + secs <= T.n; i++) if (all || M[i + secs] - M[i] === secs) { const s = W[i + secs] - W[i]; if (s > w) { w = s; at = i; } }
  return w < 0 ? null : { secs, w: w / secs, a: at, b: at + secs };
}
export const efforts = (T) => EFFORTS.map((s) => best(T, s)).filter(Boolean);
// the power curve: the best for every length from a second to the whole ride
export function curve(T) { const M = measured(T); return CURVE.filter((s) => s <= M).concat(M > 1 && !CURVE.includes(M) ? [M] : []).sort((a, b) => a - b).map((s) => best(T, s)).filter(Boolean); }

// Weighted average power: what the ride would have felt like at one steady effort. Hard stretches count for more than easy ones: averages
// over half a minute, each to the fourth power, their mean, and the fourth root of that
export function weighted(T, a = 0, b = T.n) {
  const { W } = sums(T); if (b - a < 120) return null; let s = 0, n = 0;
  for (let i = a + 30; i <= b; i++) { const m = (W[i] - W[i - 30]) / 30; s += m ** 4; n++; }
  return Math.pow(s / n, 0.25);
}
// against the most you can hold for an hour (your own number, never guessed): how hard, 1 = all of it; and how much, 100 = an hour of all of it
export const strain = (T, ftp) => { const w = ftp > 0 ? weighted(T) : null; return w ? { hard: w / ftp, load: T.n / 3600 * (w / ftp) ** 2 * 100 } : null; };

// time spent at each value: [{ from, to, secs }] in steps of `by`, without the empty ones at both ends. of: 'w' or 'hr'. Not pedalling (0 watts) stands by itself
export function bands(T, of, by) {
  const m = new Map(); let rest = 0;
  for (let i = 0; i < T.n; i++) { const v = T[of][i]; if (of === 'cad' && v === NO_CAD) continue; if (v < 1) { if (of !== 'hr') rest++; continue; } const k = Math.floor(v / by); m.set(k, (m.get(k) || 0) + 1); }
  const ks = [...m.keys()]; if (!ks.length) return { rest, list: [] }; const lo = Math.min(...ks), hi = Math.max(...ks), list = [];
  for (let k = lo; k <= hi; k++) list.push({ from: k * by, to: (k + 1) * by, secs: m.get(k) || 0 });
  return { rest, list };
}
// training zones in parts of the number that is yours: for watts the most you can hold for an hour, for the heart its highest beat
export const POWER_ZONES = [['Easy', 0, 0.55], ['Steady', 0.55, 0.75], ['Brisk', 0.75, 0.9], ['Hard', 0.9, 1.05], ['Very hard', 1.05, 1.2], ['Flat out', 1.2, Infinity]];
export const HEART_ZONES = [['Very light', 0, 0.6], ['Light', 0.6, 0.7], ['Moderate', 0.7, 0.8], ['Hard', 0.8, 0.9], ['Maximum', 0.9, Infinity]];
export function zones(T, of, most, list) {
  const out = list.map(([name, a, b]) => ({ name, from: Math.round(a * most), to: b === Infinity ? null : Math.round(b * most), secs: 0 }));
  for (let i = 0; i < T.n; i++) { const v = T[of][i]; if (of === 'hr' && !v) continue; let k = out.length - 1; while (k && v < out[k].from) k--; out[k].secs++; }
  return out;
}

// The ways of a ride that was turned round: { from, to: metres ridden, u: metres after the lap line at `from` (below 0 on a start section), way: 0 there, 1 back }
export function waysOf(T) {
  const end = T.d[T.n - 1], L = [[0, 0, -T.lead, 0], ...(T.turns || [])].map(([, d, u, way]) => ({ from: d, to: end, u, way })); L.forEach((p, i) => { if (L[i + 1]) p.to = Math.min(end, L[i + 1].from); });
  return L.filter((p, i) => p.to > p.from || i === L.length - 1);
}
const wayAt = (W, d) => { let i = W.length - 1; while (i && W[i].from > d) i--; return W[i]; };

// laps: { no, a, b, time, way, …part }. The last one may not be finished. The time of a lap is the one the game measured at the line
export function lapsOf(T) {
  const W = waysOf(T), out = T.laps.map(([end, time, d], i) => ({ no: i + 1, done: true, ...part(T, Math.max(0, end - time), end), time, way: wayAt(W, d - 1).way })), l = T.laps[T.laps.length - 1], p = W[W.length - 1];
  // the lap begun last: where the ride last came over the line, going the way it went then
  if (!T.lap || !out.length) return out; const first = p.from + (p.u <= 0 ? -p.u : T.lap - p.u), k = Math.floor((T.d[T.n - 1] - first) / T.lap), line = k >= 0 ? first + k * T.lap : null, t = line == null ? null : l && Math.abs(l[2] - line) < 1 ? l[0] : timeAt(T, line);
  if (t != null && T.n - t > 20 && T.d[T.n - 1] - distAt(T, t) > 50) out.push({ no: out.length + 1, done: false, ...part(T, t, T.n), way: p.way });
  return out;
}
// every time a climb was ridden from bottom to top: { climb, lap, t0, t1, time, …part }
export function passes(T, climbs = T.climbs) {
  const out = [], loop = T.closed && T.lap > 0;
  climbs.forEach((c, i) => {
    let n = 0; for (const p of waysOf(T)) {
      if (p.way !== (c.way || 0)) continue; const at = p.from - p.u;   // where the lap line of the first lap is, in metres ridden
      for (let k = loop ? Math.max(0, Math.ceil((p.u - c.a) / T.lap)) : 0; ; k++) {
        const a = at + (loop ? k * T.lap : 0) + c.a, b = a + c.b - c.a; if (b > p.to) break; const t0 = timeAt(T, a), t1 = timeAt(T, b); if (t0 == null || t1 == null) break;
        out.push({ climb: i, lap: ++n, t0, t1, ...part(T, t0, t1), time: t1 - t0 }); if (!loop) break;
      }
    }
  });
  return out;
}
// the ride in equal pieces of so many metres, or of so many seconds; the last piece is what is left (nothing shorter than a tenth)
export function splits(T, by, metres = true) {
  const out = [], end = metres ? T.d[T.n - 1] : T.n; let t = 0;
  for (let k = 1; t < T.n - 0.5; k++) {
    const x = Math.min(end, k * by), u = metres ? (x >= end ? T.n : timeAt(T, x)) : x, last = x >= end, whole = !last || Math.abs(x - k * by) < (metres ? 1 : 0.5);
    if (last && !whole && out.length && x - (k - 1) * by < by * 0.1) break;
    out.push({ no: k, from: (k - 1) * by, to: x, whole, ...part(T, t, u), time: u - t }); t = u; if (last) break;
  }
  return out;
}
// the name of the street at a moment, or ''
export const streetOf = (T, t) => {
  if (!T.streets.length) return ''; const d = distAt(T, t), p = wayAt(waysOf(T), d), u = p.u + d - p.from, on = T.closed && T.lap > 0 && u >= 0 ? u % T.lap : u;
  return streetAt(T.streets, p.way ? T.lead + T.lap - on : T.lead + on);
};

// the legs of a ride, or of one that is still being ridden: turns a minute while they turned, the most, and all turns; null when nobody counted
export function legsOf(T) {
  let s = 0, n = 0, top = 0, all = 0, known = 0; for (let i = 0; i < T.n; i++) { const c = T.cad[i]; if (c === NO_CAD) continue; known++; all += c / 60; if (c > 0) { s += c; n++; if (c > top) top = c; } }
  return known ? { avg: n ? s / n : 0, top, turns: all } : null;
}

// the big moments: { of, v, t } where t is the ride clock
export function moments(T) {
  const at = (f, ok = () => true) => { let b = -1; for (let i = 0; i < T.n; i++) if (ok(i) && (b < 0 || f(i) > f(b))) b = i; return b; }, out = [];
  const put = (of, i, v) => { if (i >= 0) out.push({ of, t: i + 0.5, v }); }, speed = (i) => T.d[i] - (i ? T.d[i - 1] : 0);
  if (measured(T) >= 10) { const i = at((k) => T.w[k], (k) => T.src[k] === MEASURED); put('watts', i, T.w[i]); }
  { const i = at(speed); put('speed', i, speed(i)); }
  { const i = at((k) => T.hr[k], (k) => T.hr[k] > 0); put('heart', i, i < 0 ? 0 : T.hr[i]); }
  { const i = at((k) => T.cad[k], (k) => T.cad[k] !== NO_CAD && T.cad[k] > 0); put('legs', i, i < 0 ? 0 : T.cad[i]); }
  { const i = at((k) => T.g[k]); if (i >= 0 && T.g[i] > 10) put('steep', i, T.g[i] / 1000); }
  { const i = at((k) => T.y[k]); put('top', i, T.y[i]); }
  return out;
}

// whose watts they were, over most of the ride
export function whose(T) { let m = 0, s = 0; for (let i = 0; i < T.n; i++) if (T.src[i] === MEASURED) m++; else if (T.src[i] === FROM_SPEED) s++; return m * 2 >= T.n ? MEASURED : s * 2 >= T.n ? FROM_SPEED : m > 30 ? MEASURED : s > 30 ? FROM_SPEED : 0; }

// the few numbers that stay with the ride in the list of rides (ui/stats.js), also when its rows are gone
export function digest(T) {
  const p = part(T), real = measured(T) > 0, w = real ? weighted(T) : null, r = Math.round;
  return { by: whose(T), all: r(Math.max(T.n, (T.end - T.start) / 1000)), ...(real ? { pw: EFFORTS.map((s) => { const b = best(T, s); return b ? r(b.w) : 0; }), wmax: best(T, 1) ? r(best(T, 1).w) : 0 } : {}), ...(w ? { wavg: r(w) } : {}),
    ...(p.hrN > 10 ? { hr: [r(p.hr), p.hrMax] } : {}), ...(p.cad ? { cad: [r(p.cad), p.cadMax] } : {}) };
}

// for drawing: the average of a column round each of the moments `at` (ride clock, rising), over the time between them and at least `least`
// seconds. of: a column of the tape, or 'v' for metres a second. Where there is nothing to show (no strap) it is NaN
export function thin(T, of, at, least = 1) {
  const pre = T._pre || (T._pre = {}), n = T.n;
  if (!pre[of]) {
    const S = new Float64Array(n + 1), N = new Uint32Array(n + 1), get = of === 'v' ? (i) => T.d[i] - (i ? T.d[i - 1] : 0) : (i) => T[of][i], none = of === 'hr' ? (x) => !x : of === 'cad' ? (x) => x === NO_CAD : () => false;
    for (let i = 0; i < n; i++) { const x = get(i), no = none(x); S[i + 1] = S[i] + (no ? 0 : x); N[i + 1] = N[i] + (no ? 0 : 1); } pre[of] = { S, N };
  }
  const { S, N } = pre[of], out = new Float64Array(at.length);
  for (let k = 0; k < at.length; k++) {
    const wide = Math.max(least, ((at[k + 1] ?? at[k]) - (at[k - 1] ?? at[k])) / 2) / 2, a = Math.max(0, Math.min(n - 1, Math.floor(at[k] - wide + 1e-6))), b = Math.max(a + 1, Math.min(n, Math.ceil(at[k] + wide - 1e-6)));
    out[k] = N[b] > N[a] ? (S[b] - S[a]) / (N[b] - N[a]) : NaN;
  }
  return out;
}
