import * as THREE from 'three';
import { hash2 } from './heightfield.js';
import { LITE } from './shared.js';
import { DRESS, VAR_OF, KIND_BASE, buildKinds, treeMaterials, bakeFar, farMaterial, leafAtlas } from './treemesh.js';
import { shades, Watch, Sides, SLACK } from '../render/shades.js';

// =====================================================================================
// Where the trees stand, what kind they are, and which version of each one is drawn in this frame.
//
// Places and heights are the real ones (LiDAR). Everything else is worked out here: the kind that fits the shape, a natural
// width, bare trunks inside a wood and full skirts at its edge, room for the ride, and how far down the sun reaches past the
// neighbours. treegen.js grows the trees, treemesh.js draws them.
// =====================================================================================

// ------------------------------------------------------------------ main
function buildRoadTest(features, margin) {
  const RC = 32, rg = new Map(), segs = [];
  for (const r of features.roads || []) {
    if (r.tu || r.k === 'footway' || r.k === 'path' || r.k === 'stone' || r.k === 'steps' || r.k === 'cycleway' || r.k === 'track') continue;
    const hw = (r.w || 6) / 2 + margin;
    for (let k = 0; k + 1 < r.p.length; k++) {
      const a = r.p[k], b = r.p[k + 1];
      const si = segs.length; segs.push(a[0], a[2], b[0], b[2], hw);
      const x0 = Math.floor((Math.min(a[0], b[0]) - hw) / RC), x1 = Math.floor((Math.max(a[0], b[0]) + hw) / RC);
      const z0 = Math.floor((Math.min(a[2], b[2]) - hw) / RC), z1 = Math.floor((Math.max(a[2], b[2]) + hw) / RC);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) { const key = cx * 100003 + cz; let l = rg.get(key); if (!l) rg.set(key, l = []); l.push(si); }
    }
  }
  return (x, z) => {
    const l = rg.get(Math.floor(x / RC) * 100003 + Math.floor(z / RC));
    if (!l) return false;
    for (let q = 0; q < l.length; q++) {
      const o = l[q], ax = segs[o], az = segs[o + 1], bx = segs[o + 2], bz = segs[o + 3];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < segs[o + 4]) return true;
    }
    return false;
  };
}


export async function createTrees(features, hf, opts) {
  const { renderer, sunDir, dsm, line, bIdx, roadIdx = null } = opts, low = opts.tier === 'low';
  const noise2 = (x, z, s) => {
    const gx = Math.floor(x / s), gz = Math.floor(z / s);
    let fx = x / s - gx, fz = z / s - gz; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash2(gx, gz), b = hash2(gx + 1, gz), c = hash2(gx, gz + 1), d = hash2(gx + 1, gz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const nearRoad = buildRoadTest(features, 7);
  // how far a place is from the ride (metres, up to 60) and how high the ride is there
  const RC = 24, rg = new Map();
  for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1], k0 = Math.floor(Math.min(a[0], b[0]) / RC), k1 = Math.floor(Math.max(a[0], b[0]) / RC), l0 = Math.floor(Math.min(a[2], b[2]) / RC), l1 = Math.floor(Math.max(a[2], b[2]) / RC); for (let k = k0; k <= k1; k++) for (let l = l0; l <= l1; l++) { const q = k * 100003 + l; let g = rg.get(q); if (!g) rg.set(q, g = []); g.push(i); } }
  const ride = { d: 0, y: 0 }, toRide = (x, z, far) => {
    let best = far * far, y = 0; const k0 = Math.floor((x - far) / RC), k1 = Math.floor((x + far) / RC), l0 = Math.floor((z - far) / RC), l1 = Math.floor((z + far) / RC);
    for (let k = k0; k <= k1; k++) for (let l = l0; l <= l1; l++) { const g = rg.get(k * 100003 + l); if (g) for (const i of g) { const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], L = dx * dx + dz * dz; let t = L > 0 ? ((x - a[0]) * dx + (z - a[2]) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = a[0] + dx * t - x, ez = a[2] + dz * t - z, d = ex * ex + ez * ez; if (d < best) { best = d; y = a[1] + (b[1] - a[1]) * t; } } }
    ride.d = Math.sqrt(best); ride.y = y; return ride;
  };
  // the world is big and only the land by the ride is seen close up: broad-brush trees elsewhere
  const NC = 64, near = new Set(); for (const p of line) { const cx = Math.floor(p[0] / NC), cz = Math.floor(p[2] / NC); for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) near.add((cx + i) * 100003 + cz + j); }
  const byRide = (x, z) => near.has(Math.floor(x / NC) * 100003 + Math.floor(z / NC));

  // denser woodland: understorey / filler trees tucked between existing trees in woodland patches
  // (a made-up world says of every tree what it is, and has no more of them than it planted: t[6] kind, t[7] tint)
  const trees = features.trees.slice(), planted = trees.some((t) => t[6]);
  if (!planted) {
    const baseN = trees.length;
    for (let i = 0; i < baseN; i++) {
      const [x, , z, h, r] = trees[i];
      if (h < 6) continue;
      const patch = noise2(x, z, 150);
      const pr = patch > 0.6 ? 0.9 : patch > 0.5 ? 0.45 : 0.1;
      if (hash2(x * 2.1, z * 1.3) >= pr) continue;
      const cnt = patch > 0.6 ? 2 : 1;
      for (let q = 0; q < cnt; q++) {
        const ang = hash2(x * 3.3 + q, z * 1.7) * Math.PI * 2, dd = Math.max(r, 1.5) * (0.8 + 0.9 * hash2(z * 0.7, x * 1.9 + q));
        const ex = x + Math.cos(ang) * dd, ez = z + Math.sin(ang) * dd;
        if (nearRoad(ex, ez) || toRide(ex, ez, 6).d < 4.5 || (bIdx && bIdx.near(ex, ez, 1.8))) continue;
        const f = 0.42 + 0.3 * hash2(ex * 1.1, ez * 0.9);
        trees.push([ex, hf.sample(ex, ez), ez, h * f, Math.max(1.4, r * (0.7 + 0.5 * f))]);
      }
    }
    // a "tree" much wider than it is tall is really a group whose crowns touch: plant the group
    const n1 = trees.length;
    for (let i = 0; i < n1; i++) {
      const t = trees[i], [x, , z, h, r] = t, wide = r * 1.12 + 0.45, own = 0.50 * h + 0.2; if (h < 3.5 || wide < own * 1.2 || !byRide(x, z)) continue;
      const more = Math.min(3, Math.round((wide / own) ** 2 * 0.9 - 0.6)), a0 = hash2(x * 1.7, z * 2.3) * 6.283;
      for (let q = 0; q < more; q++) { const an = a0 + q / more * 6.283 + (hash2(x + q, z) - 0.5) * 0.9, dd = wide * (0.62 + 0.25 * hash2(z, x + q)), ex = x + Math.cos(an) * dd, ez = z + Math.sin(an) * dd; if (nearRoad(ex, ez) || toRide(ex, ez, 6).d < 4.0 || (bIdx && bIdx.near(ex, ez, 1.8))) continue; const hh = h * (0.68 + 0.36 * hash2(ex, ez)); trees.push([ex, hf.sample(ex, ez), ez, hh, 0.40 * hh]); }
    }
  }
  // bridges: a riverbank tree is rooted metres below the deck, so its crown would poke up through the parapet and
  // over the carriageway. Drop any tree whose crown reaches the deck footprint (road + pavements) above deck level.
  {
    const decks = [];
    for (const r of features.roads || []) {
      if (!r.br || r.tu || r.p.length < 2 || r.k === 'footway' || r.k === 'path' || r.k === 'stone' || r.k === 'steps') continue;
      const hw = (r.w || 6) / 2 + 2.5;
      for (let k = 0; k + 1 < r.p.length; k++) { const a = r.p[k], b = r.p[k + 1]; decks.push({ a, b, hw, x0: Math.min(a[0], b[0]) - hw, x1: Math.max(a[0], b[0]) + hw, z0: Math.min(a[2], b[2]) - hw, z1: Math.max(a[2], b[2]) + hw }); }
    }
    if (decks.length) {
      const keep = [];
      for (const t of trees) {
        const [x, y, z, h, r] = t;
        const crown = Math.min(h * 0.75, Math.max(1.3, r * 1.12 + 0.45)) + 1.0;
        let hit = false;
        for (const q of decks) {
          if (x < q.x0 - crown || x > q.x1 + crown || z < q.z0 - crown || z > q.z1 + crown) continue;
          const a = q.a, b = q.b;
          const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz;
          let u = L2 > 0 ? ((x - a[0]) * dx + (z - a[2]) * dz) / L2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
          if (Math.hypot(a[0] + dx * u - x, a[2] + dz * u - z) > q.hw + crown) continue;
          const deckY = a[1] + (b[1] - a[1]) * u;
          if (y + h > deckY - 0.5) { hit = true; break; }
        }
        if (!hit) keep.push(t);
      }
      trees.length = 0; trees.push(...keep);
    }
  }
  // houses: no tree grows in one or right up against it, and beside one the crown stops at the wall
  if (bIdx) {
    const q = { d: 0, ref: null }; let n = 0;
    for (const t of trees) {
      if (byRide(t[0], t[2]) && bIdx.near(t[0], t[2], 9, q)) { if (q.d < Math.max(0.8, 0.13 * t[3])) continue; if (t[4] * 1.12 > q.d) { trees[n++] = [t[0], t[1], t[2], t[3], q.d / 1.12, ...t.slice(5)]; continue; } }
      trees[n++] = t;
    }
    trees.length = n;
  }
  // roads and paths: the survey sees crowns, so a trunk can come out in the middle of a footpath. It steps aside, off the path or off the back of the
  // pavement; where there is no room beside it no tree stands there (the crown may still hang over the way)
  if (roadIdx) {
    const q = { seg: null, d: 0, t: 0, y: 0 }, q2 = { seg: null, d: 0, t: 0, y: 0 }; let n = 0, moved = 0, gone = 0;
    for (const t of trees) {
      const [x, , z, h] = t, foot = 0.35 + 0.03 * h; if (!byRide(x, z) || !roadIdx.query(x, z, foot, null, q)) { trees[n++] = t; continue; }
      const g = q.seg, dx = g.bx - g.ax, dz = g.bz - g.az, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L, cx = g.ax + dx * q.t, cz = g.az + dz * q.t, sd = (x - cx) * nx + (z - cz) * nz >= 0 ? 1 : -1; let to = null;
      for (const s of [sd, -sd]) { for (const m of [0.15, 0.7, 1.5]) { const o = g.hw + foot + m, X = cx + nx * s * o, Z = cz + nz * s * o; if (roadIdx.query(X, Z, foot, null, q2) || toRide(X, Z, 6).d < 3.4 || (bIdx && bIdx.near(X, Z, 1.8))) continue; to = [X, Z]; break; } if (to || q.d > g.hw * 0.5) break; }
      if (!to) { gone++; continue; } moved++; trees[n++] = [to[0], hf.sample(to[0], to[1]), to[1], h, t[4], ...t.slice(5)];
    }
    trees.length = n; console.info('trees off the paths: moved', moved, 'left out', gone);
  }
  const N = trees.length, rough = new Float32Array(N * 16), rx = new Float32Array(N), ry_ = new Float32Array(N), rz = new Float32Array(N), rh = new Float32Array(N), rr = new Float32Array(N), rv = new Uint8Array(N);
  // how crowded: number of grown trees around each place
  const DC = 11, dens = new Map(); for (const t of trees) if (t[3] > 7) { const k = Math.floor(t[0] / DC) * 100003 + Math.floor(t[2] / DC); dens.set(k, (dens.get(k) || 0) + 1); }
  const crowd = (x, z) => { let n = 0; const cx = Math.floor(x / DC), cz = Math.floor(z / DC); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += dens.get((cx + i) * 100003 + cz + j) || 0; return n; };
  const tanEl = sunDir.y / Math.hypot(sunDir.x, sunDir.z), sl = Math.hypot(sunDir.x, sunDir.z), sx = sunDir.x / sl, sz = sunDir.z / sl;
  for (let i = 0; i < N; i++) {
    const [x, y, z, h0, r0, bush, own, paint] = trees[i], h = bush || own ? h0 : Math.max(2.4, h0), close = byRide(x, z);
    let r = bush || own ? r0 : Math.min(h * (close ? 0.54 : 0.75), Math.max(1.1, r0 * 1.12 + 0.45));
    const R = close ? toRide(x, z, 14) : ride; const rd = close ? R.d : 99, ry = R.y;
    const patch = noise2(x, z, 150), hu = hash2(z * 1.9 + 3, x * 0.7), hs = hash2(x, z), a = r / h; let kind;
    // the kind that has this shape: hawthorn and hazel when small, birch, ash and conifers when slim, oak and beech when broad
    if (own) kind = own; else if (bush) kind = 'thorn'; else if (h < 7.2 && a > 0.33) kind = hu < 0.80 ? 'thorn' : hu < 0.90 ? 'birch' : 'sycamore';
    else if (hs < (patch > 0.64 ? 0.13 : patch > 0.54 ? 0.06 : 0.02) || (a < 0.24 && hs < 0.25)) kind = 'conifer';
    else if (a < 0.30) kind = hu < 0.45 ? 'birch' : hu < 0.85 ? 'ash' : 'sycamore';
    else if (a < 0.42) kind = hu < 0.26 ? 'ash' : hu < 0.52 ? 'sycamore' : hu < 0.72 ? 'beech' : hu < 0.84 ? 'birch' : 'oak';
    else kind = hu < 0.42 ? 'oak' : hu < 0.68 ? 'sycamore' : hu < 0.90 ? 'beech' : 'ash';
    if (kind === 'conifer') r = Math.min(r, h * 0.27); if (!own && kind === 'birch') r = Math.min(r, h * 0.36);
    const vs = VAR_OF[kind], v = vs[Math.floor(hash2(x * 5.1, z * 3.7) * vs.length)], K = KIND_BASE[v];
    // bare stems: street trees (clear of lorries), trees inside a wood (no light down there), and above the ride
    let lift = 0; const b = K.base / K.H, n = crowd(x, z);
    if (kind !== 'conifer' && !bush) {
      if (nearRoad(x, z)) lift = Math.max(0, (4.2 - b * h) / h);
      if (h > 7) lift = Math.max(lift, Math.min(0.30, Math.max(0, n - 5) * 0.028) * (0.7 + 0.6 * hu));
      if (rd < r + 2.2 && h > 5) lift = Math.max(lift, (3.7 - b * h + Math.max(0, ry - y)) / h);
    }
    if (rd < r + 1.6 && (h <= 5 || kind === 'conifer')) r = Math.max(0.9, rd - 1.6);
    lift = Math.min(kind === 'thorn' ? 0.25 : 0.42, lift);
    // the sun comes in low: neighbours and houses towards it shade everything below this height
    let shade = -1e3; if (dsm) for (let d = Math.max(5, r + 1.5); d < 60; d += 4) { const ii = Math.round((x + sx * d - hf.x0) / hf.res), jj = Math.round((z + sz * d - hf.z0) / hf.res); if (ii < 0 || jj < 0 || ii >= hf.cols || jj >= hf.rows) break; const q = dsm[jj * hf.cols + ii] - 1.2 - d * tanEl; if (q > shade) shade = q; }
    // tint: healthy greens, now and then a tree touched by early autumn
    const ta = hash2(x * 0.37, z * 0.71), tb = hash2(x * 1.3 + 9, z * 0.2), tc = hash2(z * 0.9, x * 1.1 + 5); const dk = 0.80 + 0.36 * hash2(x * 0.51, z * 1.7); let cr = (0.90 + 0.15 * tb) * dk, cg = (0.94 + 0.12 * tc) * dk, cb = (0.88 + 0.24 * ta) * dk;
    if (kind !== 'conifer') { const au = kind === 'birch' ? 0.92 : 0.975; if (ta > au) { const k = 0.22 + 0.30 * tb; cr += (1.75 - cr) * k; cg += (1.02 - cg) * k; cb += (0.60 - cb) * k; } }
    if (paint) { const k = 0.94 + 0.12 * tb; cr = paint[0] * k; cg = paint[1] * k; cb = paint[2] * k; }
    const q = Math.floor(hs * 3.999), yaw = q * Math.PI / 2 + (hash2(x * 0.77, z * 1.9) - 0.5) * 0.9, sr = r / K.R, sh = h / K.H;
    rough.set([x, y - 0.12, z, yaw, sr, sh, Math.min(1.7, Math.max(0.42, Math.cbrt(sr * sr * sh))), lift, cr, cg, cb, q, shade, hash2(x * 2.9, z * 0.31), v, DRESS.on && DRESS.petals[kind] ? 1 : 0], i * 16);
    rx[i] = x; ry_[i] = y; rz[i] = z; rh[i] = h; rr[i] = r; rv[i] = v;
  }
  // spatial grid
  const CELLW = 64, gx = Math.ceil(hf.width / CELLW) + 1, gz = Math.ceil(hf.depth / CELLW) + 1, cellStart = new Int32Array(gx * gz + 1), cellOf = new Int32Array(N);
  for (let i = 0; i < N; i++) { const cx = Math.min(gx - 1, Math.max(0, Math.floor((rx[i] - hf.x0) / CELLW))), cz = Math.min(gz - 1, Math.max(0, Math.floor((rz[i] - hf.z0) / CELLW))); cellOf[i] = cz * gx + cx; cellStart[cellOf[i] + 1]++; }
  for (let c = 0; c < gx * gz; c++) cellStart[c + 1] += cellStart[c];
  // the trees in the order of the squares they stand in; all that is known of them goes to the graphics chip as one picture, four points a tree
  const WIDE = 1024, base = new Float32Array(WIDE * 4 * Math.ceil(N * 4 / WIDE)), tx = new Float32Array(N), ty = new Float32Array(N), tz = new Float32Array(N), th = new Float32Array(N), tr = new Float32Array(N), tv = new Uint8Array(N), tl = new Float32Array(N);   // (tl: how long the shadow is, 0 = not asked yet)
  { const fill = cellStart.slice(0, gx * gz); for (let i = 0; i < N; i++) { const k = fill[cellOf[i]]++; base.set(rough.subarray(i * 16, i * 16 + 16), k * 16); tx[k] = rx[i]; ty[k] = ry_[i]; tz[k] = rz[i]; th[k] = rh[i]; tr[k] = rr[i]; tv[k] = rv[i]; } }
  const facts = new THREE.DataTexture(base, WIDE, base.length / WIDE / 4, THREE.RGBAFormat, THREE.FloatType); facts.needsUpdate = true;
  const squares = []; for (let cz = 0; cz < gz; cz++) for (let cx = 0; cx < gx; cx++) { const c = cz * gx + cx, a = cellStart[c], b = cellStart[c + 1]; if (a === b) continue; let lo = 1e9, hi = -1e9, w = 0; for (let k = a; k < b; k++) { lo = Math.min(lo, ty[k]); hi = Math.max(hi, ty[k] + th[k]); w = Math.max(w, Math.max(tr[k], th[k] * 0.6)); } squares.push({ a, b, x: hf.x0 + (cx + 0.5) * CELLW, y: (lo + hi) / 2, z: hf.z0 + (cz + 0.5) * CELLW, r: Math.hypot(CELLW * 0.7072 + w, (hi - lo) / 2 + 1), d: 0 }); }

  // ---- the drawings
  const group = new THREE.Group(); group.name = 'trees';
  const atlas = await leafAtlas(renderer), kinds = buildKinds(sunDir.toArray(), low), far = await bakeFar(renderer, kinds, atlas, opts.bark, low || opts.mobile ? 128 : 192), lod = { uLod: { value: new THREE.Vector4(19, 48, 120, 0) }, uEye: { value: new THREE.Vector3(0, 1e5, 0) } };
  const STR = 16, names = ['iA', 'iB', 'iC', 'iD'];
  const wire = (geos, cap) => { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STR), STR); b.setUsage(THREE.DynamicDrawUsage); for (const g of geos) names.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); return b; };
  // one list of trees and the leaf and wood drawings that use it
  const sets = [], mkSet = (v, leaf, wood, mats, cast) => {   // cast: 1 shadows close to the camera, 2 those further off
    const K = kinds[v], geos = [K.leaf[leaf], K.wood[wood]], S = { geos, cap: 48, n: 0, buf: null, on: true }; S.buf = wire(geos, S.cap); S.mesh = geos.map((g, i) => { const m = new THREE.Mesh(g, cast ? HID : i ? mats.wood : mats.leaf); m.frustumCulled = false; g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7); if (!cast && !i) LITE.soft(m); (cast === 1 ? shades.near : cast ? shades.far : group).add(m); return m; });
    if (cast) S.mesh.forEach((m, i) => { m.castShadow = true; m.customDepthMaterial = i ? mats.shadeWood : mats.shadeLeaf[cast - 1]; }); sets.push(S); return S;
  };
  const HID = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const all = kinds.map((K, v) => { const m = treeMaterials(K, atlas, opts.bark, lod, !low); return { l0: mkSet(v, 0, 0, m, 0), l1: mkSet(v, 1, 1, m, 0), s0: mkSet(v, 2, 2, m, 1), s1: mkSet(v, 3, 3, m, 2) }; });
  const put = (S, i) => { if (S.n >= S.cap) { const old = S.buf.array; S.cap *= 2; S.buf = wire(S.geos, S.cap); S.buf.array.set(old); } S.buf.array.set(base.subarray(i * STR, i * STR + STR), S.n++ * STR); };

  const farGeo = new THREE.InstancedBufferGeometry(); farGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0], 3)); farGeo.setAttribute('aRow', new THREE.Float32BufferAttribute([0, 0, 1, 1, 2, 2], 1)); farGeo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
  // of the far trees only those in view are drawn: a list of their numbers, nearest squares first (what stands behind them is then soon left out)
  const seenFar = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); seenFar.setUsage(THREE.DynamicDrawUsage); farGeo.setAttribute('aTree', seenFar); farGeo.instanceCount = 0; farGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const farMat = farMaterial(kinds, far, lod), farMesh = new THREE.Mesh(farGeo, farMat); farMat.uniforms.uTrees = { value: facts }; farMat.defines.PICKED = WIDE; farMesh.frustumCulled = false; LITE.soft(farMesh); group.add(farMesh);

  // ---- which trees are drawn how: decided anew whenever the camera has moved a few metres or turned a little (render/shades.js)
  const watch = new Watch(), sides = new Sides(), shown = [], cand = []; let D1 = 120, D0 = 48, shadowFar = 260;
  function gather(cam) {
    cand.length = 0; const R = Math.max(D1 * 1.7 + 16, shadowFar + 25), cx0 = Math.max(0, Math.floor((cam.x - R - hf.x0) / CELLW)), cx1 = Math.min(gx - 1, Math.floor((cam.x + R - hf.x0) / CELLW)), cz0 = Math.max(0, Math.floor((cam.z - R - hf.z0) / CELLW)), cz1 = Math.min(gz - 1, Math.floor((cam.z + R - hf.z0) / CELLW));
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) for (let c = cz * gx + cx, i = cellStart[c]; i < cellStart[c + 1]; i++) { const dx = tx[i] - cam.x, dz = tz[i] - cam.z; if (dx * dx + dz * dz < R * R) cand.push(i); }
  }
  function update(cam, camera) {
    lod.uEye.value.copy(cam); if (!watch.stale(camera)) return; gather(cam); sides.set(camera); for (const S of sets) S.n = 0;
    const cs = shadowFar + 10, slip = SLACK.move, more = shades.more;
    for (let q = 0; q < cand.length; q++) {
      const i = cand[q], h = th[i], r = Math.max(tr[i], h * 0.5) * 1.12 + 0.8, x = tx[i], y = ty[i] + h * 0.5, z = tz[i], dx = x - cam.x, dy = y - cam.y, dz = z - cam.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz), size = h / 12 < 0.55 ? 0.55 : h / 12 > 1.7 ? 1.7 : h / 12, A = all[tv[i]];
      if (dist - slip < (D1 + 7) * size && sides.sees(x, y, z, r, dist)) put(dist - slip < D0 * size ? A.l0 : A.l1, i);   // (the finer one a little early: at that distance both look the same)
      if (dist < cs + r) { const L = tl[i] || (tl[i] = shades.fall(x, z, y + h * 0.5)); if (shades.ball(0, x, y, z, r, L, more[0])) put(A.s0, i); if (shades.ball(1, x, y, z, r, L, more[1])) put(A.s1, i); }
    }
    for (const S of sets) { for (const m of S.mesh) { m.visible = S.n > 0; m.geometry.instanceCount = S.n; } if (S.n) { S.buf.clearUpdateRanges(); S.buf.addUpdateRange(0, S.n * STR); S.buf.needsUpdate = true; } }
    // the pictures of trees further off
    shown.length = 0; for (const c of squares) { const dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z; c.d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (sides.sees(c.x, c.y, c.z, c.r, c.d)) shown.push(c); } shown.sort((a, b) => a.d - b.d);
    const F = seenFar.array, mixed = (D1 + 7) * 1.7 + 60; let n = 0;
    for (const c of shown) { if (c.d > mixed) for (let i = c.a; i < c.b; i++) F[n++] = i; else for (let i = c.a; i < c.b; i++) { const h = th[i], size = h / 12 < 0.55 ? 0.55 : h / 12 > 1.7 ? 1.7 : h / 12, dx = tx[i] - cam.x, dy = ty[i] + h * 0.5 - cam.y, dz = tz[i] - cam.z; if (Math.sqrt(dx * dx + dy * dy + dz * dz) + slip > (D1 - 15) * size) F[n++] = i; } }
    farGeo.instanceCount = n; farMesh.visible = n > 0; seenFar.clearUpdateRanges(); seenFar.addUpdateRange(0, n); seenFar.needsUpdate = true;
  }
  const setNearRadius = (r, sf) => { D1 = Math.min(150, Math.max(46, r * 0.40)); D0 = D1 * 0.40; lod.uLod.value.set(D1 * 0.16, D0, D1, 0); if (sf) shadowFar = sf; watch.reset(); };
  setNearRadius(opts.nearRadius || 200, opts.shadowFar || 180);
  const stats = () => ({ trees: N, near: all.reduce((s, a) => s + a.l0.n, 0), mid: all.reduce((s, a) => s + a.l1.n, 0), cast: all.reduce((s, a) => s + a.s0.n + a.s1.n, 0), far: farGeo.instanceCount });
  return {
    each(x0, z0, x1, z1, cb) { const c0 = Math.max(0, Math.floor((x0 - hf.x0) / CELLW)), c1 = Math.min(gx - 1, Math.floor((x1 - hf.x0) / CELLW)), d0 = Math.max(0, Math.floor((z0 - hf.z0) / CELLW)), d1 = Math.min(gz - 1, Math.floor((z1 - hf.z0) / CELLW)); for (let cz = d0; cz <= d1; cz++) for (let cx = c0; cx <= c1; cx++) for (let c = cz * gx + cx, i = cellStart[c]; i < cellStart[c + 1]; i++) { if (tx[i] >= x0 && tx[i] <= x1 && tz[i] >= z0 && tz[i] <= z1) cb(tx[i], tz[i], th[i], tr[i], KIND_BASE[tv[i]].foot * base[i * 16 + 6], KIND_BASE[tv[i]].bark); } },   // (…, how wide its foot is, which bark)
    group, count: N, farMaterial: farMat, stats, update, setNearRadius,   // big trees stay solid further out than small ones (see treeSize in the shaders)
  };
}
