import * as THREE from 'three';
import { shades } from './shades.js';

// Big shapes drawn in parts.
// A stretch of streets is one shape: three.js draws all of it when a corner of it is in view, for the picture and again for each half of the
// shadow picture. Here the triangles of such a shape are put in order by squares, each square knows the box it fills, and only the
// squares that can be seen are drawn - many of them with one call where the browser can do that (WEBGL_multi_draw).
// Each square's list has three pieces one after the other: what is only drawn from close by (kerbs, the holes in the walls of houses), what
// is always drawn, and what takes the place of the first piece beyond `far` metres (walls without holes). So near is the first two, far the last two.
let gl = null, multi = null, info = null; const eye = new THREE.Vector3(), TYPE = { 2: 5123, 4: 5125 };
export function partsFor(renderer) { gl = renderer.getContext(); multi = gl.getExtension('WEBGL_multi_draw'); info = renderer.info; }
/** once a frame, before anything is drawn: where it is looked at from */
export function partsFrom(camera) { eye.setFromMatrixPosition(camera.matrixWorld); }

/** what the triangles of a shape under construction are for: 0 always there, 1 only from close by, 2 only from afar */
export class Kinds {
  constructor(kind = 0) { this.now = kind; this.at = [0]; this.is = [kind]; }
  set(kind, corners) { if (kind === this.now) return; this.now = kind; const k = this.at.length - 1; if (this.at[k] === corners / 3) this.is[k] = kind; else { this.at.push(corners / 3); this.is.push(kind); } }
  list(n) { const l = new Uint8Array(n); this.is.forEach((k, i) => { if (k) l.fill(k, this.at[i], this.at[i + 1] === undefined ? n : this.at[i + 1]); }); return l; }
}

const CAP = 512;
export class Draws {   // the runs of triangles for one picture (counted in corners)
  constructor() { this.first = new Int32Array(CAP); this.count = new Int32Array(CAP); this.n = 0; }
  add(first, count) {
    if (!count) return; const k = this.n - 1; if (k >= 0 && this.first[k] + this.count[k] === first) this.count[k] += count;
    else if (this.n < CAP) { this.first[this.n] = first; this.count[this.n++] = count; } else this.count[k] = first + count - this.first[k];
  }
}

// 0 … 1023 in each direction to one number that keeps neighbours together
const spread = (v) => { v = (v | (v << 8)) & 0x00ff00ff; v = (v | (v << 4)) & 0x0f0f0f0f; v = (v | (v << 2)) & 0x33333333; return (v | (v << 1)) & 0x55555555; };

/** puts the triangles in order by squares: { n, at, box }: square i has its three pieces at at[3i] … at[3i + 3]; box: six numbers each. kind(triangle, corner): 0, 1 or 2 */
const PLACE = [1, 0, 2];
function bySquare(g, cell, kind) {
  const idx = g.index.array, pos = g.attributes.position.array, nt = idx.length / 3; let x0 = 1e9, z0 = 1e9; for (let i = 0; i < pos.length; i += 3) { if (pos[i] < x0) x0 = pos[i]; if (pos[i + 2] < z0) z0 = pos[i + 2]; }
  const of = new Uint32Array(nt), ids = new Map(), keys = [];
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, k = (spread(Math.floor(((pos[a] + pos[b] + pos[c]) / 3 - x0) / cell) & 1023) | (spread(Math.floor(((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - z0) / cell) & 1023) << 1)) >>> 0;
    let n = ids.get(k); if (n === undefined) { n = keys.length; ids.set(k, n); keys.push(k); } of[t] = n;
  }
  const N = keys.length, rank = new Uint32Array(N); keys.map((_, i) => i).sort((a, b) => keys[a] - keys[b]).forEach((q, i) => { rank[q] = i; });
  const at = new Uint32Array(N * 3 + 1); for (let t = 0; t < nt; t++) { const s = of[t] = rank[of[t]] * 3 + PLACE[kind ? kind(t, idx[t * 3]) : 0]; at[s + 1]++; } for (let i = 0; i < N * 3; i++) at[i + 1] += at[i];
  const next = at.slice(), out = new idx.constructor(idx.length), box = new Float64Array(N * 6); for (let i = 0; i < N * 6; i++) box[i] = i % 6 < 3 ? 1e9 : -1e9;
  for (let t = 0; t < nt; t++) {
    const q = next[of[t]]++ * 3, b = Math.floor(of[t] / 3) * 6; for (let k = 0; k < 3; k++) { const v = out[q + k] = idx[t * 3 + k]; for (let j = 0; j < 3; j++) { const p = pos[v * 3 + j]; if (p < box[b + j]) box[b + j] = p; if (p > box[b + j + 3]) box[b + j + 3] = p; } }
  }
  g.setIndex(new THREE.BufferAttribute(out, 1)); if (!g.boundingBox) g.computeBoundingBox(); for (let i = 0; i < at.length; i++) at[i] *= 3; return { n: N, at, box, size: out.BYTES_PER_ELEMENT };
}

/** may anything in the box (six numbers from o on) be seen */
export function sees(p, B, o) {
  for (let k = 0; k < 6; k++) { const n = p[k].normal; if (n.x * B[n.x > 0 ? o + 3 : o] + n.y * B[n.y > 0 ? o + 4 : o + 1] + n.z * B[n.z > 0 ? o + 5 : o + 2] + p[k].constant < 0) return false; } return true;
}
/** how far off a box is (on the map), squared */
export const away2 = (B, o) => { const dx = Math.max(B[o] - eye.x, 0, eye.x - B[o + 3]), dz = Math.max(B[o + 2] - eye.z, 0, eye.z - B[o + 5]); return dx * dx + dz * dz; };

/** lets a mesh draw several runs of its triangles: pick(frustum, draws) fills them in, for the picture and for each half of the shadows; false: nothing to be seen */
export function drawRuns(mesh, size, pick) {
  const g = mesh.geometry, main = new Draws(), shade = new Draws();   // (a shadow is drawn right after it was asked for)
  mesh.intersectsFrustum = (f) => { const D = f.half === undefined ? main : shade; D.n = 0; pick(f, D); return D.n > 0; };
  // three.js draws the first run, the others follow while everything is still in place for it
  let calls = 0; const before = (D) => { calls = info.render.calls; g.drawRange.start = D.first[0]; g.drawRange.count = D.count[0]; }, after = (D) => {
    g.drawRange.start = 0; g.drawRange.count = Infinity; const n = D.n - 1; if (n < 1 || info.render.calls === calls) return; let sum = 0;   // (while loading, warmup.js only notes what would be drawn)
    for (let k = 1; k <= n; k++) { sum += D.count[k]; D.first[k] *= size; }
    if (multi) multi.multiDrawElementsWEBGL(4, D.count, 1, TYPE[size], D.first, 1, n); else for (let k = 1; k <= n; k++) gl.drawElements(4, D.count[k], TYPE[size], D.first[k]);
    for (let k = 1; k <= n; k++) D.first[k] /= size; info.update(sum, 4, 1);
  };
  mesh.onBeforeRender = () => before(main); mesh.onAfterRender = () => after(main); mesh.onBeforeShadow = () => before(shade); mesh.onAfterShadow = () => after(shade); mesh.userData.runs = { main, shade }; return mesh;
}

/** mesh: with an index, standing where it was built. cell: size of a square (metres). kinds: a list made by Kinds, or kind(triangle, corner).
 *  far: from how many metres on a square is drawn the light way; gone: from when on not at all; soft: the light way will do for shadows more than 45 m off;
 *  solid: shadows get both ways, so that no sun falls through a house by its windows */
export function inParts(mesh, { cell = 140, kinds = null, far = 300, gone = Infinity, soft = false, solid = false } = {}) {
  if (mesh.geometry.index.count < 300 && !kinds) return mesh;
  let kind = kinds; if (kinds && kinds.list) { const l = kinds.list(mesh.geometry.index.count / 3); kind = (t) => l[t]; }
  const { n, at, box, size } = bySquare(mesh.geometry, cell, kind), fall = new Float32Array(n).fill(-1), far2 = kinds ? far * far : Infinity, gone2 = gone * gone; kinds = kind = null;   // (they hold on to big lists)
  return drawRuns(mesh, size, (f, D) => {
    const h = f.half, p = f.planes; for (let i = 0, b = 0; i < n; i++, b += 6) {
      let light = soft && h === 1;
      if (h === undefined) { const d = away2(box, b); if (d > gone2 || (p && !sees(p, box, b))) continue; light = d > far2; } else { if (fall[i] < 0) fall[i] = shades.boxFall(box, b); if (!shades.box(h, box, b, fall[i])) continue; }
      const a = i * 3 + (light ? 1 : 0); D.add(at[a], at[solid && h !== undefined ? i * 3 + 3 : a + 2] - at[a]);
    }
  });
}
