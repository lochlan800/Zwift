// Lighter versions of the rider's body for the other riders on the course (src/ride/fieldview.js): only lists, over the points that rider.bin has anyway.
//   node tools/rider/field_levels.mjs <path to the meshoptimizer package>      reads src/ride/rider.bin, writes src/ride/field.bin
// field.bin: 'FLD2', how many points it uses (u16), how many versions (u16), how many corners each has (u32 each); then for every point which one of rider.bin it is (u16), which piece
// of clothing (u8, see ZONE) and how much of a bigger build it takes on (u8); then the lists of corners (u16 each). The points of the lighter versions come first.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPack, cols16, cols8, dirTo, unpackLists } from '../../src/people/pack.js';

const [, , pkg, out = 'src/ride/field.bin'] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(path.join(pkg, 'meshopt_simplifier.js')).href); await S.ready;
const pk = readPack(fs.readFileSync('src/ride/rider.bin'), 'RDR1'), at = (k) => pk.cut(pk.blobs[k]), all = pk.nv, n = pk.upto[pk.lods.length - 1], [QP, QU, QN] = pk.q, s8 = (v) => (v > 127 ? v - 256 : v);
const P = cols16(at('pos'), all, 3), T = cols16(at('uv'), all, 2), O = cols8(at('nor'), all, 2), code = cols8(at('code'), all, 1), pos = new Float32Array(n * 3), attr = new Float32Array(n * 5), N = new Int8Array(n * 4);
for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) pos[i * 3 + a] = pk.lo[a] + P[i * 3 + a] * pk.span / QP; dirTo(N, i * 4, s8(O[i * 2]) / QN, s8(O[i * 2 + 1]) / QN); for (let a = 0; a < 3; a++) attr[i * 5 + a] = N[i * 4 + a] / 127; attr[i * 5 + 3] = T[i * 2] / QU * 1.536; attr[i * 5 + 4] = T[i * 2 + 1] / QU * 2.304; }
const low = unpackLists(at('ix'), pk.nc, pk.lods.map((l) => l[1] / 3)).slice(0, pk.lods[0][1]);

// ---- which piece of clothing a point belongs to: painted parts by what they hang together with, plain ones by what they are made of
const ZONE = { head: 0, limb: 1, jersey: 2, shorts: 3, glove: 4, sock: 5, helmet: 6, shoe: 7, plain: 8, metal: 9, lens: 10 };
const zone = new Uint8Array(n).fill(ZONE.plain), key = (i) => `${code[i]},${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`, up = new Map(), find = (k) => { while (up.get(k) !== k) { up.set(k, up.get(up.get(k))); k = up.get(k); } return k; };
for (const i of low) if (code[i] < 3 && !up.has(key(i))) up.set(key(i), key(i)); for (let i = 0; i < low.length; i += 3) if (code[low[i]] < 3) for (const j of [1, 2]) up.set(find(key(low[i + j])), find(key(low[i])));
const box = new Map(); for (const i of low) { if (code[i] > 2) continue; const k = find(key(i)); let b = box.get(k); if (!b) box.set(k, b = [9, -9, 9, -9]); b[0] = Math.min(b[0], pos[i * 3 + 1]); b[1] = Math.max(b[1], pos[i * 3 + 1]); b[2] = Math.min(b[2], pos[i * 3 + 2]); b[3] = Math.max(b[3], pos[i * 3 + 2]); }
for (const i of low) {
  const c = code[i]; if (c > 2) { const p = pk.plain[c - 3]; zone[i] = p[4] === 3 ? ZONE.metal : p[4] === 4 ? ZONE.lens : ZONE.plain; continue; }
  const [y0, y1, z0] = box.get(find(key(i))); zone[i] = c === 0 ? (y0 > 1.2 ? ZONE.head : ZONE.limb) : c === 2 ? (y0 > 1 ? ZONE.helmet : ZONE.shoe) : y1 < 0.7 ? ZONE.sock : z0 > 0.4 ? ZONE.glove : y1 > 1.3 ? ZONE.jersey : ZONE.shorts;
}
// ---- a bigger build: most at the belly, less at the chest, the arms and the thighs, nothing at the head, the hands and the feet. (up the back from the hips, and out from it)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const build = new Uint8Array(n); for (let i = 0; i < n; i++) {
  const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], u = (y - 1.04) * 0.656 + (z + 0.312) * 0.755, w = (y - 1.04) * 0.755 - (z + 0.312) * 0.656, c = zone[i]; let b = 0;
  if (c === ZONE.jersey) b = Math.abs(x) > 0.17 && u > 0.33 ? 0.45 : (0.42 + 0.58 * (1 - smooth(0.10, 0.34, u)) * smooth(0.03, -0.06, w)) * (1 - smooth(0.46, 0.54, u)); else if (c === ZONE.shorts) b = 0.45 + 0.35 * smooth(0.02, 0.12, u); else if (c === ZONE.limb) b = y > 0.93 ? 0.35 * smooth(0.45, 0.30, z) : 0.45 * smooth(0.55, 0.70, y);
  build[i] = Math.round(255 * b);
}

// What each part may cost (triangles) in the three versions: near, middle, far. 0 skin, 1 cloth, 2 helmet and shoes, then the plain parts: 3 straps, 4 cleats, 5 soles and
// helmet inside, 6 buckles, 8 lenses, 9 their frame, 10 and 11 pedals, 12 and 13 chainrings, 14 cranks, 15 brake hoods and levers
const WANT = { 0: [1500, 430, 90], 1: [1620, 480, 120], 2: [900, 250, 70], 3: [70, 0, 0], 4: [44, 0, 0], 5: [150, 40, 12], 6: [50, 0, 0], 8: [36, 12, 4], 9: [90, 16, 0], 10: [40, 12, 0], 11: [16, 0, 0], 12: [90, 30, 10], 13: [150, 40, 12], 14: [90, 28, 8], 15: [240, 60, 14] };
const FREE = [0.0035, 0.010, 0.035];                       // how far a surface may move (metres)
const lists = [[], [], []], says = [];
for (const [c, want] of Object.entries(WANT)) {
  let src = []; for (let i = 0; i < low.length; i += 3) if (code[low[i]] === +c) src.push(low[i], low[i + 1], low[i + 2]); src = Uint32Array.from(src); const full = src.length / 3, line = [];
  want.forEach((t, k) => {
    if (!t) { line.push(0); return; } let r = src, e = 0; const go = (err, flags, w) => { const q = S.simplifyWithAttributes(src, pos, 3, attr, 5, w, null, t * 3, err, ['ErrorAbsolute', 'Prune', ...flags]); if (q[0].length && q[0].length < r.length) [r, e] = q; };
    // near: the picture on it stays where it is; further off each corner has one colour of its own, and may be joined with its twin across a seam of the picture
    const w = k ? [0.012, 0.012, 0.012, 0.02, 0.02] : [0.010, 0.010, 0.010, 0.10, 0.10]; if (t * 3 < src.length) { go(FREE[k], k ? ['Permissive'] : [], w); if (r.length > t * 3 * 1.2) go(FREE[k] * 3, k ? ['Permissive'] : [], w); if (r.length > t * 3 * 1.3) go(FREE[k] * 3, ['Permissive'], w); if (k === 2 && r.length > t * 3 * 1.5) { const q = S.simplifySloppy(src, pos, 3, null, t * 3, 1); if (q[0].length && q[0].length < r.length) [r, e] = q; } }
    lists[k].push(r); line.push(`${r.length / 3} (${(e * 1000).toFixed(1)} mm)`); src = r;
  });
  says.push(`${c.padStart(3)} ${full} -> ${line.join(', ')}`);
}
console.log(says.join('\n'));
// the far version's points first, then what the middle one adds, then the near one
const order = [], place = new Map(); for (const l of [...lists].reverse()) for (const x of l) for (const i of x) if (!place.has(i)) { place.set(i, order.length); order.push(i); }
const flat = lists.map((l) => Uint16Array.from(l.flatMap((x) => [...x].map((i) => place.get(i))))), mixed = flat.reduce((s, l) => { for (let i = 0; i < l.length; i += 3) if (new Set([0, 1, 2].map((j) => zone[order[l[i + j]]])).size > 1) s++; return s; }, 0);
const head = Buffer.alloc(8 + 4 * flat.length); head.write('FLD2', 0, 'latin1'); head.writeUInt16LE(order.length, 4); head.writeUInt16LE(flat.length, 6); flat.forEach((l, i) => head.writeUInt32LE(l.length, 8 + 4 * i));
fs.writeFileSync(out, Buffer.concat([head, Buffer.from(Uint16Array.from(order).buffer), Buffer.from(Uint8Array.from(order, (i) => zone[i])), Buffer.from(Uint8Array.from(order, (i) => build[i])), ...flat.map((l) => Buffer.from(l.buffer, l.byteOffset, l.byteLength))]));
const count = new Array(11).fill(0); for (const i of order) count[zone[i]]++;
console.log('triangles', flat.map((l) => l.length / 3).join(' / '), 'points', order.length, 'by piece', Object.entries(ZONE).map(([k, v]) => `${k} ${count[v]}`).join(', '), 'triangles across two pieces', mixed, 'bytes', fs.statSync(out).size);
