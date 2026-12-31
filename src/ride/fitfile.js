// A ride as a FIT file: the kind bike computers and riding apps make, and Strava, Garmin Connect and the others take. Everything is worked
// out on this device and nothing is sent anywhere: the rider saves the file and uploads it, or does not.
//
// Only what the rider pedalled goes in. Seconds that the game's own rider rode (no trainer connected) are left out, with their metres.
// It says that it is a virtual ride (sub-sport 58) and that it comes from this game: maker 255, the number for makers without one of their own.
// A ride through a made-up land is no place on earth: its file has no places in it, and says that it is an indoor ride (sub-sport 6).
import { GAME, NO_CAD } from './tape.js';
import { measured, weighted } from './sums.js';

// where the maps' own metres begin (east, north on the British survey grid): the same numbers as in each area's meta.json
export const GRID = { wakefield: [429500, 418400], middleton: [429700, 428700], rothwell: [435000, 428200] };

// ---- where on earth: metres on the British survey grid to latitude and longitude as every map on the internet uses them (degrees).
// The Ordnance Survey's own formulas: back from the flat grid to its ellipsoid (Airy 1830), then seven numbers to WGS84. These are a little out,
// by the same amount in one part of the country; around Wakefield and Leeds by 1.82 m north and 0.21 m west (measured against the exact grid, OSTN15).
export function earth(E, N) {
  const { sin, cos, tan, sqrt, atan2, hypot, PI } = Math, r = PI / 180, A = 6377563.396, B = 6356256.909, F = 0.9996012717, la0 = 49 * r, dE = E - 0.21 - 400000, dN = N + 1.82 + 100000, e2 = 1 - B * B / A / A, n = (A - B) / (A + B);
  let la = la0, M = 0;
  for (let k = 0; k < 20; k++) {
    la += (dN - M) / (A * F); const d = la - la0, s = la + la0;
    M = B * F * ((1 + n + 1.25 * n * n + 1.25 * n ** 3) * d - (3 * n + 3 * n * n + 2.625 * n ** 3) * sin(d) * cos(s) + 1.875 * (n * n + n ** 3) * sin(2 * d) * cos(2 * s) - 35 / 24 * n ** 3 * sin(3 * d) * cos(3 * s));
    if (Math.abs(dN - M) < 1e-5) break;
  }
  const q = 1 - e2 * sin(la) ** 2, nu = A * F / sqrt(q), rho = A * F * (1 - e2) / q ** 1.5, et = nu / rho - 1, t = tan(la), t2 = t * t, c = cos(la), u = dE / nu;
  const la1 = la - t * nu / rho * (u ** 2 / 2 - (5 + 3 * t2 + et - 9 * t2 * et) * u ** 4 / 24 + (61 + 90 * t2 + 45 * t2 * t2) * u ** 6 / 720);
  const lo1 = -2 * r + (u - (nu / rho + 2 * t2) * u ** 3 / 6 + (5 + 28 * t2 + 24 * t2 * t2) * u ** 5 / 120) / c;
  const v = A / sqrt(1 - e2 * sin(la1) ** 2), x = v * cos(la1) * cos(lo1), y = v * cos(la1) * sin(lo1), z = v * (1 - e2) * sin(la1), w = r / 3600, rx = 0.1502 * w, ry = 0.2470 * w, rz = 0.8421 * w, m = 1 - 20.4894e-6;
  const X = 446.448 + m * x - rz * y + ry * z, Y = -125.157 + rz * x + m * y - rx * z, Z = 542.06 - ry * x + rx * y + m * z, a = 6378137, f2 = 0.00669437999014, p = hypot(X, Y);
  let g = atan2(Z, p * (1 - f2)); for (let k = 0; k < 5; k++) g = atan2(Z + f2 * a / sqrt(1 - f2 * sin(g) ** 2) * sin(g), p);
  return [g / r, atan2(Y, X) / r];
}

// ---- the file: messages of numbered fields, each first described and then filled in
const KIND = { enum: [0x00, 1], u8: [0x02, 1], i16: [0x83, 2], u16: [0x84, 2], i32: [0x85, 4], u32: [0x86, 4], id: [0x8c, 4], text: [0x07, 16] }, NONE = { enum: 0xff, u8: 0xff, i16: 0x7fff, u16: 0xffff, i32: 0x7fffffff, u32: 0xffffffff, id: 0 };
const CRC = [0, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function crc(bytes, a = 0, b = bytes.length) { let c = 0; for (let i = a; i < b; i++) for (const h of [bytes[i] & 15, bytes[i] >> 4]) c = ((c >> 4) & 0xfff) ^ CRC[c & 15] ^ CRC[h]; return c; }
class Fit {
  constructor() { this.b = new Uint8Array(65536); this.v = new DataView(this.b.buffer); this.n = 14; this.kinds = 0; }
  _room(k) { if (this.n + k <= this.b.length) return; const b = new Uint8Array(this.b.length * 2); b.set(this.b); this.b = b; this.v = new DataView(b.buffer); }
  // a kind of message: its number and its fields [number, kind, times] (a value is kept as value x times). The answer writes one of them
  message(no, fields) {
    const id = this.kinds++; this._room(6 + fields.length * 3); const { v } = this; v.setUint8(this.n++, 0x40 | id); v.setUint8(this.n++, 0); v.setUint8(this.n++, 0); v.setUint16(this.n, no, true); this.n += 2; v.setUint8(this.n++, fields.length);
    let size = 1; for (const [f, k] of fields) { const [base, len] = KIND[k]; v.setUint8(this.n++, f); v.setUint8(this.n++, len); v.setUint8(this.n++, base); size += len; }
    return (...values) => { this._room(size); const w = this.v; w.setUint8(this.n++, id); fields.forEach(([, k, times = 1], i) => this._put(w, k, values[i], times)); };
  }
  _put(w, k, x, times) {
    const len = KIND[k][1], at = this.n; this.n += len;
    if (k === 'text') { const s = String(x); for (let i = 0; i < len; i++) w.setUint8(at + i, i < s.length && i < len - 1 ? s.charCodeAt(i) & 127 : 0); return; }
    const none = NONE[k], y = x == null || !Number.isFinite(x) ? none : Math.min(k[0] === 'i' && k !== 'id' ? 2 ** (len * 8 - 1) - 2 : 2 ** (len * 8) - 2, Math.max(k[0] === 'i' && k !== 'id' ? -(2 ** (len * 8 - 1)) : 0, Math.round(x * times)));
    if (len === 1) w.setUint8(at, y); else if (len === 2) w.setUint16(at, y & 0xffff, true); else w.setUint32(at, y >>> 0, true);
  }
  done() {
    this._room(2); const { v, b } = this, n = this.n; v.setUint8(0, 14); v.setUint8(1, 0x10); v.setUint16(2, 2140, true); v.setUint32(4, n - 14, true); [46, 70, 73, 84].forEach((c, i) => v.setUint8(8 + i, c)); v.setUint16(12, crc(b, 0, 12), true);
    v.setUint16(n, crc(b, 0, n), true); return b.slice(0, n + 2);
  }
}

const EPOCH = 631065600, HALF = 2 ** 31 / 180;   // FIT counts seconds from the last day of 1989, and half a turn of the earth as 2^31
// how many seconds of a ride the rider pedalled
export const own = (T) => { let n = 0; for (let i = 0; i < T.n; i++) if (T.src[i] !== GAME) n++; return n; };
// T: the ride as tape.js reads it; grid: where the map's metres begin (null: a made-up land); kcal: what it burnt (or null); zone: minutes from UTC, east is more
export function fitFile(T, { grid, kcal = null, zone = -new Date(T.start).getTimezoneOffset() }) {
  const mine = (i) => T.src[i] !== GAME, F = new Fit(), step = (i) => Math.max(0, T.d[i] - (i ? T.d[i - 1] : 0));
  if (!own(T)) throw new Error('nobody pedalled on this ride');
  // the time of day at the end of every second ridden: the ride's clock stands still during a break, the day's does not
  const day = new Uint32Array(T.n), start = Math.round(T.start / 1000) - EPOCH; for (let i = 0, k = 0, more = 0; i < T.n; i++) { while (k < T.stops.length && T.stops[k][0] < i + 1) more += T.stops[k++][1]; day[i] = start + i + 1 + more; }
  // sums over the rows from a to b that the rider pedalled
  const sum = (a, b) => {
    const s = { time: 0, dist: 0, work: 0, w: 0, v: 0, up: 0, down: 0, hr: 0, hrN: 0, hrTop: 0, cad: 0, cadN: 0, cadTop: 0, first: -1, last: -1 };
    for (let i = a; i < b; i++) {
      if (!mine(i)) continue; if (s.first < 0) s.first = i; s.last = i; const d = step(i), e = i ? T.y[i] - T.y[i - 1] : 0, c = T.cad[i];
      s.time++; s.dist += d; s.work += T.w[i]; if (T.w[i] > s.w) s.w = T.w[i]; if (d > s.v) s.v = d; if (e > 0) s.up += e; else s.down -= e;
      if (T.hr[i]) { s.hr += T.hr[i]; s.hrN++; if (T.hr[i] > s.hrTop) s.hrTop = T.hr[i]; } if (c !== NO_CAD && c > 0) { s.cad += c; s.cadN++; if (c > s.cadTop) s.cadTop = c; }
    }
    return s;
  };
  const kind = grid ? 58 : 6, place = (i) => { if (!grid) return [null, null]; const [la, lo] = earth(grid[0] + T.x[i], grid[1] - T.z[i]); return [la * HALF, lo * HALF]; }, S = sum(0, T.n), from = day[S.first] - 1, end = day[S.last];
  F.message(0, [[0, 'enum'], [1, 'u16'], [2, 'u16'], [3, 'id'], [4, 'u32'], [8, 'text']])(4, 255, 1, 1, from, 'Horbury Ride');
  F.message(23, [[253, 'u32'], [0, 'u8'], [2, 'u16'], [4, 'u16'], [27, 'text']])(from, 0, 255, 1, 'Horbury Ride');
  const event = F.message(21, [[253, 'u32'], [0, 'enum'], [1, 'enum']]);
  const row = F.message(20, [[253, 'u32'], ...(grid ? [[0, 'i32'], [1, 'i32']] : []), [2, 'u16', 5], [5, 'u32', 100], [6, 'u16', 1000], [7, 'u16'], ...(S.hrN ? [[3, 'u8']] : []), ...(S.cadN ? [[4, 'u8']] : [])]);
  const lap = F.message(19, [[254, 'u16'], [253, 'u32'], [0, 'enum'], [1, 'enum'], [2, 'u32'], [3, 'i32'], [4, 'i32'], [5, 'i32'], [6, 'i32'], [7, 'u32', 1000], [8, 'u32', 1000], [9, 'u32', 100], [13, 'u16', 1000], [14, 'u16', 1000],
    [15, 'u8'], [16, 'u8'], [17, 'u8'], [18, 'u8'], [19, 'u16'], [20, 'u16'], [21, 'u16'], [22, 'u16'], [24, 'enum'], [25, 'enum'], [39, 'enum'], [41, 'u32']]);
  const mean = (a, n) => (n ? a / n : null), top = (a, n) => (n ? a : null);
  // laps: from line to line, with the piece before the first line and what is left after the last
  const cuts = [0, ...[...(T.from ? [T.from[0]] : []), ...T.laps.map((l) => l[0])].map(Math.round).filter((c) => c > 5 && c < T.n - 5).sort((a, b) => a - b).filter((c, i, L) => !i || c - L[i - 1] > 5), T.n]; let laps = 0, began = from;
  const closeLap = (a, b) => {
    const s = sum(a, b); if (!s.time) return; const p = place(s.first), q = place(s.last), t = day[s.last];
    lap(laps++, t, 9, 1, began, p[0], p[1], q[0], q[1], t - began, s.time, s.dist, s.dist / s.time, s.v, mean(s.hr, s.hrN), top(s.hrTop, s.hrN), mean(s.cad, s.cadN), top(s.cadTop, s.cadN), s.work / s.time, s.w, s.up, s.down, b < T.n ? 4 : 7, 2, kind, s.work); began = t;
  };
  let dist = 0, running = false, c = 1;
  for (let i = 0; i < T.n; i++) {
    if (mine(i)) {
      const gap = running && day[i] - day[i - 1] > 1; if (gap) event(day[i - 1], 0, 4); if (!running || gap) event(day[i] - 1, 0, 0);
      const at = grid ? place(i) : [], rest = [step(i), T.w[i], ...(S.hrN ? [T.hr[i] || null] : []), ...(S.cadN ? [T.cad[i] === NO_CAD ? null : T.cad[i]] : [])];
      if (!running && !dist) row(day[i] - 1, ...at, T.y[i] + 500, 0, ...rest);
      dist += step(i); row(day[i], ...at, T.y[i] + 500, dist, ...rest); running = true;
    } else if (running) { event(day[i - 1], 0, 4); running = false; }
    if (i + 1 === cuts[c]) { closeLap(cuts[c - 1], cuts[c]); c++; }
  }
  if (running) event(end, 0, 4);
  const p = place(S.first), np = measured(T) > 0.98 * T.n ? weighted(T) : null;
  F.message(18, [[254, 'u16'], [253, 'u32'], [0, 'enum'], [1, 'enum'], [2, 'u32'], [3, 'i32'], [4, 'i32'], [5, 'enum'], [6, 'enum'], [7, 'u32', 1000], [8, 'u32', 1000], [9, 'u32', 100], [11, 'u16'], [14, 'u16', 1000], [15, 'u16', 1000],
    [16, 'u8'], [17, 'u8'], [18, 'u8'], [19, 'u8'], [20, 'u16'], [21, 'u16'], [22, 'u16'], [23, 'u16'], [25, 'u16'], [26, 'u16'], [28, 'enum'], [34, 'u16'], [48, 'u32']])(0, end, 8, 1, from, p[0], p[1], 2, kind, end - from, S.time, S.dist, kcal,
    S.dist / S.time, S.v, mean(S.hr, S.hrN), top(S.hrTop, S.hrN), mean(S.cad, S.cadN), top(S.cadTop, S.cadN), S.work / S.time, S.w, S.up, S.down, 0, laps, 0, np, S.work);
  F.message(34, [[253, 'u32'], [0, 'u32', 1000], [1, 'u16'], [2, 'enum'], [3, 'enum'], [4, 'enum'], [5, 'u32']])(end, S.time, 1, 0, 26, 1, end + zone * 60);
  return F.done();
}
// a name to find it by: Horbury-Loop-2026-12-31-1830.fit
export function fitName(name, start) { const d = new Date(start), p = (n) => String(n).padStart(2, '0'); return `${String(name).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Ride'}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.fit`; }
