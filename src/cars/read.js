// Reads the car file (tools/cars/build_cars.py) and builds the shapes the graphics card draws.
// Vehicles: CARLA simulator (carla.org), CC-BY 4.0, changed for this game (docs/third-party.md).
import * as THREE from 'three';
import { readPack, unpackLists } from '../people/pack.js';

const unzz = (z) => (z >>> 1) ^ -(z & 1);
export const KIND = { PAINT: 0, PAINT2: 1, SOLID: 2, GLASS: 3, LAMP: 4, HEAD: 5, TAIL: 6, AMBER: 7, CLEAR: 8, TURNF: 9, TURNR: 10, PLATE: 11, RUBBER: 12, DISC: 13, CLOTH: 14 };

function readMesh(pk, c) {
  const n = c.nv, pr = new Int32Array(n * 3).fill(-1), ix = unpackLists(pk.cut(c.ix), c.nc, c.info.map((i) => i[2]), pr);
  const wide = (b, k) => { const o = new Int32Array(n * k), m = n * k; for (let a = 0; a < k; a++) for (let i = 0; i < n; i++) { const j = a * n + i; o[i * k + a] = unzz(b[j] | (b[m + j] << 8)); } return o; };
  const P = wide(pk.cut(c.pos), 3), kb = pk.cut(c.k), K = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {                        // every number is stored as the difference from what its neighbours suggest
    const a = pr[i * 3], b = pr[i * 3 + 1], w = pr[i * 3 + 2], q = i - 1;
    for (let k = 0; k < 3; k++) P[i * 3 + k] += a >= 0 ? P[a * 3 + k] + P[b * 3 + k] - P[w * 3 + k] : i ? P[q * 3 + k] : 0;
    for (let k = 0; k < 3; k++) K[i * 3 + k] = kb[k * n + i] + (a >= 0 ? (k < 2 ? K[a * 3 + k] : (K[a * 3 + 2] + K[b * 3 + 2]) >> 1) : i ? K[q * 3 + k] : 0);
  }
  const lists = []; let o = 0; for (const [l, p, t] of c.info) { (lists[l] || (lists[l] = {}))[c.parts[p]] = ix.subarray(o, o + t * 3); o += t * 3; }
  const at = new Map(), spot = new Int32Array(n); for (let i = 0; i < n; i++) { const k = P[i * 3] + 32768 + (P[i * 3 + 1] + 32768) * 65536 + (P[i * 3 + 2] + 32768) * 4294967296; let q = at.get(k); if (q === undefined) { q = at.size; at.set(k, q); } spot[i] = q; }
  return { n, P, K, lists, spot, spots: at.size };
}
/** light directions for the corners of a list of triangles: big faces decide, so that panels stay flat and only the narrow faces along their edges turn (cos: faces that meet at a sharper angle keep a hard edge; seam: the list is half a car, its mirror image joins on at x = 0) */
function facing(m, ix, cos, seam) {
  const T = ix.length / 3, U = new Float32Array(T * 3), W = new Float32Array(T * 3), out = new Float32Array(T * 9), from = new Int32Array(m.spots + 1), P = m.P;
  for (let t = 0; t < T; t++) {
    const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], wx = P[c] - P[b], wy = P[c + 1] - P[b + 1], wz = P[c + 2] - P[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1, lu = Math.hypot(ux, uy, uz) || 1, lv = Math.hypot(vx, vy, vz) || 1, lw = Math.hypot(wx, wy, wz) || 1, ang = (d) => Math.acos(Math.max(-1, Math.min(1, d)));
    U[t * 3] = x / l; U[t * 3 + 1] = y / l; U[t * 3 + 2] = z / l; W[t * 3] = l * ang((ux * vx + uy * vy + uz * vz) / (lu * lv)); W[t * 3 + 1] = l * ang(-(ux * wx + uy * wy + uz * wz) / (lu * lw)); W[t * 3 + 2] = l * ang((vx * wx + vy * wy + vz * wz) / (lv * lw));
    for (let k = 0; k < 3; k++) from[m.spot[ix[t * 3 + k]] + 1]++;
  }
  for (let i = 0; i < m.spots; i++) from[i + 1] += from[i]; const fill = from.slice(), who = new Int32Array(T * 3); for (let i = 0; i < T * 3; i++) who[fill[m.spot[ix[i]]]++] = i;
  for (let i = 0; i < T * 3; i++) {
    const t = Math.floor(i / 3) * 3, s = m.spot[ix[i]], ux = U[t], uy = U[t + 1], uz = U[t + 2], edge = seam && Math.abs(P[ix[i] * 3]) < 3; let x = 0, y = 0, z = 0;
    for (let q = from[s]; q < from[s + 1]; q++) { const c = who[q], r = Math.floor(c / 3) * 3, a = U[r], b = U[r + 1], d = U[r + 2], w = W[c]; if (a * ux + b * uy + d * uz > cos) { x += a * w; y += b * w; z += d * w; } if (edge && -a * ux + b * uy + d * uz > cos) { x -= a * w; y += b * w; z += d * w; } }
    const l = Math.hypot(x, y, z) || 1; out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  return out;
}

// collects points and triangles; aC = colour (square root, so dark tones keep their steps) + roughness, aD = kind, openness, metal, wheel number
const b255 = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
class Build {
  constructor(cap) { this.p = new Float32Array(cap * 3); this.nr = new Int16Array(cap * 4); this.c = new Uint8Array(cap * 4); this.d = new Uint8Array(cap * 4); this.lists = {}; this.n = 0; }
  list(k) { return this.lists[k] || (this.lists[k] = []); }
  pt(x, y, z, nx, ny, nz, c, d) {
    const n = this.n++, l = 32767 / (Math.hypot(nx, ny, nz) || 1), a = n * 3, b = n * 4; this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.nr[b] = nx * l; this.nr[b + 1] = ny * l; this.nr[b + 2] = nz * l;
    for (let k = 0; k < 4; k++) { this.c[b + k] = c[k]; this.d[b + k] = d[k]; } return n;
  }
  /** adds a stored mesh; flip = its mirror image; s = size; wheel = which wheel it belongs to; used = [[triangles, their light directions, which list], …] */
  mesh(m, step, pal, used, flip, s, wheel, plain, at = [0, 0, 0]) {
    const first = new Int32Array(m.n).fill(-1), next = [], f = flip ? -1 : 1, d = [0, 0, 0, wheel], base = this.n;
    for (const [from, dirs, to] of used) {
      const L = this.list(to); if (!from) continue;
      for (let i = 0; i < from.length; i += 3) for (let k = 0; k < 3; k++) {
        const c = i + (flip ? 2 - k : k), v = from[c], x = dirs[c * 3], y = dirs[c * 3 + 1], z = dirs[c * 3 + 2]; let q = first[v];
        while (q >= 0) { const b = q * 4; if ((this.nr[b] * f * x + this.nr[b + 1] * y + this.nr[b + 2] * z) > 32767 * 0.9995) break; q = next[q - base]; }                        // the same point facing the same way is used again
        if (q < 0 || q === undefined) {
          const pi = m.K[v * 3 + 1], col = pi === 255 ? pal.black : pal[pi]; d[0] = plain ? KIND.DISC : m.K[v * 3]; d[1] = m.K[v * 3 + 2]; d[2] = col[4];
          q = this.pt(m.P[v * 3] * step * s * f + at[0], m.P[v * 3 + 1] * step * s + at[1], m.P[v * 3 + 2] * step * s + at[2], x * f, y, z, col, d); next[q - base] = first[v]; first[v] = q;
        }
        L.push(q);
      }
    }
  }
  /** a shape turned round the x axis: profile = [x, radius, shade 0..1, colour index] */
  turn(profile, seg, to, wheel, flip, cols, kind) {
    const f = flip ? -1 : 1, L = this.list(to), rows = [];
    for (let j = 0; j < profile.length; j++) {
      const [x, r, ao, ci] = profile[j], a = profile[Math.max(0, j - 1)], b = profile[Math.min(profile.length - 1, j + 1)]; let nx = -(b[1] - a[1]), nr = b[0] - a[0]; const row = [];
      for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t); row.push(this.pt(x * f, cs * r, sn * r, nx * f, cs * nr, sn * nr, cols[ci], [kind, Math.round(ao * 255), cols[ci][4], wheel])); }
      rows.push(row);
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < seg; i++) { const a = rows[j][i], b = rows[j + 1][i], c = rows[j + 1][i + 1], d = rows[j][i + 1]; if (flip) L.push(a, b, c, a, c, d); else L.push(a, c, b, a, d, c); }
  }
  quad(P, N, C, d, to) { const q = P.map((p, i) => this.pt(...p, ...N, C[i], d)); this.list(to).push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  done() { const n = this.n; return { position: new THREE.BufferAttribute(this.p.slice(0, n * 3), 3), normal: new THREE.BufferAttribute(this.nr.slice(0, n * 4), 4, true), aC: new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true), aD: new THREE.BufferAttribute(this.d.slice(0, n * 4), 4, false) }; }
}

// rubber, side wall, black, brake disc; alloy: bright face, painted grey, dark inside
const RUB = [[34, 34, 35, 225, 0], [42, 42, 43, 215, 0], [18, 18, 18, 255, 0], [120, 118, 116, 95, 200]], ALLOY = [[205, 206, 208, 70, 235], [128, 130, 133, 90, 190], [52, 52, 54, 120, 120]];
// alloy wheels drawn here for the cars whose own wheels are only a picture in the library: how many spokes, how many bars each, half widths at the hub and at the rim, how far round a bar leans, colour of the sides
const STYLE = { micra: { n: 7, bars: 1, a: 0.030, b: 0.021, lean: 0, side: 1, gap: 0 }, c3: { n: 9, bars: 1, a: 0.022, b: 0.017, lean: 0.16, side: 1, gap: 0 }, leon: { n: 5, bars: 2, a: 0.017, b: 0.013, lean: 0, side: 2, gap: 0.30 }, tesla: { n: 10, bars: 1, a: 0.017, b: 0.026, lean: -0.22, side: 2, gap: 0 } };
/** an alloy wheel, seen from outside (its outside is -x before mirroring): bars from the hub to the rim with bright faces and darker sides */
function alloy(B, st, R, r, hw, level, w, left) {
  const f = left ? -1 : 1, L = B.list('solid'), hub = r * 0.20, end = r * 0.955, steps = level ? 1 : 3, out = -hw * 0.80;
  const X = (q) => out * (0.72 + 0.28 * Math.min(1, q * 1.6)) + (1 - q) * 0.004;                                        // the middle sits a little deeper
  const face = (p, n, col, ao) => { const q = p.map((v) => B.pt(v[0] * f, v[1], v[2], n[0] * f, n[1], n[2], ALLOY[col], [KIND.DISC, ao, ALLOY[col][4], w])); if (left) L.push(q[0], q[2], q[1], q[0], q[3], q[2]); else L.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
  for (let i = 0; i < st.n; i++) for (let b = 0; b < st.bars; b++) {
    const mid = (i / st.n) * Math.PI * 2, off = st.bars > 1 ? (b - 0.5) * st.gap : 0;
    const pt = (q, side, x) => { const rad = hub + (end - hub) * q, a = mid + off * (0.35 + 0.65 * q) + st.lean * q * q, h = st.a + (st.b - st.a) * q, cs = Math.cos(a), sn = Math.sin(a); return [x, cs * rad - sn * h * side, sn * rad + cs * h * side]; };
    for (let k = 0; k < steps; k++) {
      const q0 = k / steps, q1 = (k + 1) / steps, x0 = X(q0), x1 = X(q1), a = mid + off * 0.7 + st.lean * (q0 + q1) * 0.5, sl = (x1 - x0) / ((end - hub) * (q1 - q0)), n = [-1, Math.cos(a) * sl, Math.sin(a) * sl];
      face([pt(q0, -1, x0), pt(q0, 1, x0), pt(q1, 1, x1), pt(q1, -1, x1)], n, 0, 235);
      if (!level) for (const sd of [-1, 1]) { const t = [-0.25, -Math.sin(a) * sd, Math.cos(a) * sd], A = pt(q0, sd, x0), C = pt(q1, sd, x1), D = pt(q1, sd * 1.35, x1 + 0.034), E = pt(q0, sd * 1.35, x0 + 0.034); face(sd > 0 ? [A, E, D, C] : [A, C, D, E], t, st.side, 120); }
    }
  }
  const cap = (...v) => v; B.turn([cap(X(0) - 0.006, 0.001, 0.95, 0), cap(X(0) - 0.004, r * 0.115, 0.95, 0), cap(X(0) + 0.001, r * 0.13, 0.7, 1), cap(X(0) - 0.001, hub * 1.12, 0.9, 0), cap(X(0) + 0.030, hub * 1.16, 0.3, 2)], level ? 8 : 20, 'solid', w, left, ALLOY, KIND.DISC);
  B.turn([cap(hw * 0.1, r * 0.915, 0.12, 2), cap(-hw * 0.82, r * 0.945, 0.75, 0), cap(-hw * 0.90, r * 0.985, 0.95, 0), cap(-hw * 0.86, r * 1.005, 0.8, 1)], level ? 14 : 32, 'solid', w, left, ALLOY, KIND.DISC);
}
function wheels(B, car, rim, level, step, pal) {
  const [, , , R, hw] = car.wheel, own = STYLE[car.name], s = R / rim.R, r = own ? R * 0.70 : rim.r * s, seg = [32, 14, 8][level], to = 'solid';
  for (let w = 1; w <= 4; w++) {
    const left = w === 2 || w === 4;
    B.turn(level < 2 ? [[-hw * 0.80, r * 0.985, 0.45, 1], [-hw * 0.99, r + (R - r) * 0.42, 0.85, 1], [-hw * 0.95, R - 0.022, 0.8, 1], [-hw * 0.74, R - 0.002, 0.6, 0], [0, R, 0.55, 0], [hw * 0.74, R - 0.002, 0.45, 0], [hw * 0.95, R - 0.03, 0.2, 0], [hw * 0.9, r, 0.05, 2]] : [[-hw * 0.95, r, 0.6, 1], [-hw * 0.95, R - 0.02, 0.7, 1], [-hw * 0.7, R, 0.6, 0], [hw * 0.9, R - 0.02, 0.2, 0]], seg, to, w, left, RUB, KIND.RUBBER);
    B.turn([[hw * 0.25, 0.001, 0.02, 2], [hw * 0.25, r, 0.02, 2]], seg, to, w, left, RUB, KIND.RUBBER);                         // nobody looks through a wheel
    if (level === 2) { B.turn([[-hw * 0.7, 0.001, 0.8, 1], [-hw * 0.62, r, 0.6, 1]], seg, to, w, left, ALLOY, KIND.DISC); continue; }
    if (level === 0) B.turn([[hw * 0.02, r * 0.30, 0.5, 3], [hw * 0.02, r * 0.76, 0.55, 3], [hw * 0.10, r * 0.77, 0.3, 3]], 24, to, w, left, RUB, KIND.DISC);
    if (own) alloy(B, own, R, r, hw, level, w, left); else B.mesh(rim, step, pal, [[rim.lists[level].rim, rim.dirs[level], to]], left, s, w, true);
  }
}
function plates(B, car, to) {
  car.plates.forEach(([y, z, ny, nz]) => {
    const l = Math.hypot(ny, nz), n = [0, ny / l, nz / l], a = [Math.sign(nz), 0, 0], b = [0, Math.abs(nz) / l, -ny / l * Math.sign(nz)], at = (u, v, o) => [a[0] * u, y + b[1] * v + n[1] * o, z + b[2] * v + n[2] * o], rear = nz < 0 ? 255 : 0;
    B.quad([at(-0.26, -0.0555, 0), at(0.26, -0.0555, 0), at(0.26, 0.0555, 0), at(-0.26, 0.0555, 0)], n, [[0, 0, rear, 60], [255, 0, rear, 60], [255, 255, rear, 60], [0, 255, rear, 60]], [KIND.PLATE, 235, 0, 0], to);
    const e = [[-0.264, -0.0595], [0.264, -0.0595], [0.264, 0.0595], [-0.264, 0.0595]], dk = [40, 40, 41, 160];                              // its thin black holder closes the gap to a curved bumper
    B.quad(e.map(([u, v]) => at(u, v, -0.002)), n, [dk, dk, dk, dk], [KIND.SOLID, 200, 0, 0], to);
    for (let i = 0; i < 4; i++) { const p = e[i], q = e[(i + 1) % 4], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], N = at(m[0] * 4, m[1] * 18, 0).map((x, k) => x - at(0, 0, 0)[k]); B.quad([at(...p, -0.03), at(...q, -0.03), at(...q, -0.002), at(...p, -0.002)], N, [dk, dk, dk, dk], [KIND.SOLID, 130, 0, 0], to); }
  });
}

/** -> [{ name, L, W, H, wheel, half (body, without mirrors), geo: [near, middle, far] }]; near has separate lists for the bodywork, what is inside, and glass (windows and lamp covers) */
export async function readCars(bytes, pause = null) {
  const pk = readPack(bytes, 'CAR1'), pal = pk.pal.map((c) => [b255(Math.sqrt(c[0])), b255(Math.sqrt(c[1])), b255(Math.sqrt(c[2])), b255(c[3]), b255(c[4])]), rims = pk.rims.map((r) => { const m = readMesh(pk, r); return { ...m, R: r.R, r: r.r, dirs: m.lists.map((l) => l.rim && facing(m, l.rim, 0.8, false)) }; }), folk = pk.folk.map((r) => { const m = readMesh(pk, r); return { ...m, dirs: facing(m, m.lists[0].who, 0.2, false) }; }), out = []; pal.black = [0, 0, 0, 255, 0];
  for (const c of pk.cars) {
    const m = readMesh(pk, c), sides = c.full ? [false] : [false, true];
    const geo = [0, 1, 2].map((level) => {
      const L = m.lists[level], cos = [0.78, 0.68, 0.4][level], F = {}; let most = 0; for (const k in L) { F[k] = facing(m, L[k], k.startsWith('win') || k.startsWith('lamp') ? 0.4 : cos, !c.full && !k.endsWith('*')); most += L[k].length; }
      const B = new Build(Math.min(most, m.n * 3) * sides.length + (level < 2 ? rims[c.rim].n * 8 + 2600 : 900) + (level ? 0 : folk.reduce((a, f) => a + f.n * 2, 0))), G = level ? 'solid' : 'glass', add = (l, f) => B.mesh(m, pk.step, pal, l.map(([k, to]) => [k && L[k], F[k], to]), f, 1, 0);
      for (const f of sides) add([['ext', 'solid'], ['inn', 'inside'], ['core', 'solid'], ['win', G], [level ? null : 'lamp', 'cover']], f);
      if (!c.full) add([['ext*', 'solid'], ['inn*', 'inside'], ['win*', G], [level ? null : 'lamp*', 'cover']], false);
      if (!level) folk.forEach((m, i) => B.mesh(m, pk.step, pal, [[m.lists[0].who, m.dirs, 'inside']], false, 1, 5 + i, false, c.seat));                          // a man and a woman at the wheel; the shader shows one of them, or nobody
      wheels(B, c, rims[c.rim], level, pk.step, pal); if (level < 2) plates(B, c, 'solid');
      return { attrs: B.done(), solid: B.list('solid'), inside: B.list('inside'), glass: B.list('glass'), cover: B.list('cover'), n: B.n };
    });
    out.push({ name: c.name, W: c.size[0], H: c.size[1], L: c.size[2], wheel: c.wheel, half: Math.abs(c.wheel[0]) + c.wheel[4] + 0.05, geo }); if (pause) await pause();
  }
  return out;
}
