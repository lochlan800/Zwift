// Reads the car file (tools/cars/build_cars.py) and builds the shapes the graphics card draws.
// Vehicles: CARLA simulator (carla.org), CC-BY 4.0, changed for this game (docs/third-party.md).
import * as THREE from 'three';
import { readPack, unpackLists } from '../people/pack.js';

const unzz = (z) => (z >>> 1) ^ -(z & 1);
export const KIND = { PAINT: 0, PAINT2: 1, SOLID: 2, GLASS: 3, LAMP: 4, HEAD: 5, TAIL: 6, AMBER: 7, CLEAR: 8, TURNF: 9, TURNR: 10, PLATE: 11, RUBBER: 12, DISC: 13 };

function readMesh(pk, c) {
  const n = c.nv, pr = new Int32Array(n * 3).fill(-1), ix = unpackLists(pk.cut(c.ix), c.nc, c.info.map((i) => i[2]), pr);
  const wide = (b, k) => { const o = new Int32Array(n * k), m = n * k; for (let a = 0; a < k; a++) for (let i = 0; i < n; i++) { const j = a * n + i; o[i * k + a] = unzz(b[j] | (b[m + j] << 8)); } return o; };
  const P = wide(pk.cut(c.pos), 3), N = wide(pk.cut(c.nor), 2), kb = pk.cut(c.k), K = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {                        // every number is stored as the difference from what its neighbours suggest
    const a = pr[i * 3], b = pr[i * 3 + 1], w = pr[i * 3 + 2], q = i - 1;
    for (let k = 0; k < 3; k++) P[i * 3 + k] += a >= 0 ? P[a * 3 + k] + P[b * 3 + k] - P[w * 3 + k] : i ? P[q * 3 + k] : 0;
    for (let k = 0; k < 2; k++) N[i * 2 + k] += a >= 0 ? (N[a * 2 + k] + N[b * 2 + k]) >> 1 : i ? N[q * 2 + k] : 0;
    for (let k = 0; k < 3; k++) K[i * 3 + k] = kb[k * n + i] + (a >= 0 ? (k < 2 ? K[a * 3 + k] : (K[a * 3 + 2] + K[b * 3 + 2]) >> 1) : i ? K[q * 3 + k] : 0);
  }
  const lists = []; let o = 0; for (const [l, p, t] of c.info) { (lists[l] || (lists[l] = {}))[c.parts[p]] = ix.subarray(o, o + t * 3); o += t * 3; }
  return { n, P, N, K, lists };
}
function dir(x, y, o, i) { let z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const q = x; x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(q)) * (y >= 0 ? 1 : -1); } const l = 32767 / (Math.hypot(x, y, z) || 1); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; }

// collects points and triangles; aC = colour (square root, so dark tones keep their steps) + roughness, aD = kind, openness, metal, wheel number
class Build {
  constructor() { this.p = []; this.nr = []; this.c = []; this.d = []; this.lists = {}; this.n = 0; }
  list(k) { return this.lists[k] || (this.lists[k] = []); }
  pt(x, y, z, nx, ny, nz, c, d) { this.p.push(x, y, z); const l = 32767 / (Math.hypot(nx, ny, nz) || 1); this.nr.push(nx * l, ny * l, nz * l, 0); this.c.push(...c); this.d.push(...d); return this.n++; }
  /** adds a stored mesh; flip = its mirror image; s = size; wheel = which wheel it belongs to */
  mesh(m, step, qn, pal, used, flip, s, wheel, plain) {
    const at = new Map(), t = new Float32Array(3), f = flip ? -1 : 1;
    for (const [from, to] of used) {
      const L = this.list(to); if (!from) continue;
      for (let i = 0; i < from.length; i += 3) for (let k = 0; k < 3; k++) {
        const v = from[i + (flip ? 2 - k : k)]; let q = at.get(v);
        if (q === undefined) {
          dir(m.N[v * 2] / qn, m.N[v * 2 + 1] / qn, t, 0); const kd = m.K[v * 3], pi = m.K[v * 3 + 1], c = pi === 255 ? [0, 0, 0, 1, 0] : pal[pi], b = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
          q = this.pt(m.P[v * 3] * step * s * f, m.P[v * 3 + 1] * step * s, m.P[v * 3 + 2] * step * s, t[0] * f, t[1], t[2], [b(Math.sqrt(c[0])), b(Math.sqrt(c[1])), b(Math.sqrt(c[2])), b(c[3])], [plain ? KIND.DISC : kd, m.K[v * 3 + 2], b(c[4]), wheel]); at.set(v, q);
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
      for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t); row.push(this.pt(x * f, cs * r, sn * r, nx * f, cs * nr, sn * nr, cols[ci].slice(0, 4), [kind, Math.round(ao * 255), cols[ci][4], wheel])); }
      rows.push(row);
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < seg; i++) { const a = rows[j][i], b = rows[j + 1][i], c = rows[j + 1][i + 1], d = rows[j][i + 1]; if (flip) L.push(a, b, c, a, c, d); else L.push(a, c, b, a, d, c); }
  }
  quad(P, N, C, d, to) { const q = P.map((p, i) => this.pt(...p, ...N, C[i], d)); this.list(to).push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  done() { return { position: new THREE.BufferAttribute(new Float32Array(this.p), 3), normal: new THREE.BufferAttribute(new Int16Array(this.nr), 4, true), aC: new THREE.BufferAttribute(new Uint8Array(this.c), 4, true), aD: new THREE.BufferAttribute(new Uint8Array(this.d), 4, false) }; }
}

const RUB = [[34, 34, 35, 225, 0], [42, 42, 43, 215, 0], [18, 18, 18, 255, 0], [120, 118, 116, 95, 200], [205, 203, 196, 150, 0]];       // rubber, side wall, black, brake disc, white wall
function wheels(B, car, rim, level, step, qn, pal) {
  const [, , , R, hw] = car.wheel, s = R / rim.R, r = rim.r * s, seg = [30, 14, 8][level], white = car.name === 't2' && r > R * 0.7 ? 4 : 1;
  for (let w = 1; w <= 4; w++) {
    const left = w === 2 || w === 4, to = 'solid';
    B.turn(level < 2 ? [[-hw * 0.80, r * 0.985, 0.45, 1], [-hw * 0.99, r + (R - r) * 0.42, 0.85, white === 4 ? 1 : 1], [-hw * 0.95, R - 0.022, 0.8, 1], [-hw * 0.74, R - 0.002, 0.6, 0], [0, R, 0.55, 0], [hw * 0.74, R - 0.002, 0.45, 0], [hw * 0.95, R - 0.03, 0.2, 0], [hw * 0.9, r, 0.05, 2]] : [[-hw * 0.95, r, 0.6, 1], [-hw * 0.95, R - 0.02, 0.7, 1], [-hw * 0.7, R, 0.6, 0], [hw * 0.9, R - 0.02, 0.2, 0]], seg, to, w, left, RUB, KIND.RUBBER);
    B.turn([[hw * 0.25, r, 0.02, 2], [hw * 0.25, 0.001, 0.02, 2]].reverse(), seg, to, w, left, RUB, KIND.RUBBER);                         // nobody looks through a wheel
    if (level === 2) { B.turn([[-hw * 0.7, 0.001, 0.8, 3], [-hw * 0.62, r, 0.6, 3]], seg, to, w, left, RUB, KIND.DISC); continue; }
    if (level === 0) B.turn([[hw * 0.02, r * 0.30, 0.5, 3], [hw * 0.02, r * 0.76, 0.55, 3], [hw * 0.10, r * 0.77, 0.3, 3]], 22, to, w, left, RUB, KIND.DISC);
    B.mesh(rim, step, qn, pal, [[rim.lists[level].rim, to]], left, s, w, true);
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

/** -> [{ name, L, W, H, wheel, geo: [near, middle, far] }]; near has two lists: solid, and glass (windows and lamp covers) */
export function readCars(bytes) {
  const pk = readPack(bytes, 'CAR1'), rims = pk.rims.map((r) => ({ ...readMesh(pk, r), R: r.R, r: r.r }));
  return pk.cars.map((c) => {
    const m = readMesh(pk, c), sides = c.full ? [false] : [false, true];
    const geo = [0, 1, 2].map((level) => {
      const B = new Build(), L = m.lists[level], glass = level ? 'solid' : 'glass';
      for (const f of sides) B.mesh(m, pk.step, pk.qn, pk.pal, [[L.ext, 'solid'], [L.inn, 'inside'], [L.core, 'solid'], [L.win, level ? 'solid' : 'glass'], [level ? null : L.lamp, 'glass']], f, 1, 0);
      if (!c.full) B.mesh(m, pk.step, pk.qn, pk.pal, [[L['ext*'], 'solid'], [L['inn*'], 'inside'], [L['win*'], glass], [level ? null : L['lamp*'], 'glass']], false, 1, 0);
      wheels(B, c, rims[c.rim], level, pk.step, pk.qn, pk.pal); if (level < 2) plates(B, c, 'solid');
      return { attrs: B.done(), solid: B.list('solid'), inside: B.list('inside'), glass: B.list('glass'), n: B.n };
    });
    return { name: c.name, W: c.size[0], H: c.size[1], L: c.size[2], wheel: c.wheel, geo };
  });
}
