import * as THREE from 'three';
import { patchMaterial, GRID_GLSL, OCC_GLSL } from './shared.js';
import { splitByCell } from './heightfield.js';
import { foliageTexture, FOLIAGE_GLSL } from './leaves.js';
import { leafMaterial } from './vegbush.js';

// Hedges, dry-stone walls and fences as extruded profiles along polylines.
const SPEC = { hedge: { w: 1.0, h: 1.45, t: 0 }, wall: { w: 0.5, h: 1.15, t: 1 }, fence: { w: 0.08, h: 1.1, t: 2 },
  sandstone: { w: 0.46, h: 1.34, t: 3 }, oldfence: { w: 0.12, h: 1.12, t: 4 } };

// 1D value noise for hedge silhouettes
function vn(x, seed) {
  const h = (k) => { let t = Math.imul((k | 0) ^ seed, 2654435761) >>> 0; t ^= t >>> 15; t = Math.imul(t, 2246822519) >>> 0; t ^= t >>> 13; return (t >>> 0) / 4294967296; };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

// resample polyline (x,y,z) at ~step metres
function resample(p, step) {
  const out = [p[0]];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(1, Math.round(L / step));
    for (let k = 1; k <= n; k++) { const t = k / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

export async function createWalls(features, slicer, castShadow = true, roadIdx = null, tier = 'high') {
  const list = features.walls || [];
  if (!list.length) return null;
  const pos = [], at = [], idx = [];
  let v = 0;
  // leaf cards on hedge surfaces (medium/high): ragged leafy silhouette like the scrub
  const cpos = [], cnor = [], cuv = [], ccol = [], cidx = [];
  const dpos = [], dnor = [], duv = [], dcol = [], didx = []; // set B: extra density for the nearest ~60 m
  let cv = 0, dv = 0, ringN = 0, cardN = 0;
  const cardsPerRing = tier === 'low' ? 0 : tier === 'medium' ? 3 : 4;
  const cardRnd = (() => { let a = 12345; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
  const addCard = (cx, cy, cz, nx, ny, nz, tx, tz, hs, shade) => {
    // card plane: spanned by the hedge direction and the (outward-ish) surface tangent, randomly rolled
    const bx = ny * tz * 0 + (-nx * 0), by = 1, bz = 0; void bx; void by; void bz;
    let ux = tx, uy = 0, uz = tz;                       // along the hedge
    let vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; // normal x u
    const l = Math.hypot(vx, vy, vz) || 1; vx /= l; vy /= l; vz /= l;
    const r = cardRnd() * 6.283, c = Math.cos(r), sn = Math.sin(r);
    const ax = ux * c + vx * sn, ay = uy * c + vy * sn, az = uz * c + vz * sn;
    const bx2 = -ux * sn + vx * c, by2 = -uy * sn + vy * c, bz2 = -uz * sn + vz * c;
    const cell = cardRnd() < 0.5 ? 12 : 13;                // hawthorn twigs (leaves.js)
    const u0 = (cell % 4) * 0.25 + 0.002, v0 = Math.floor(cell / 4) * 0.25 + 0.002, v1 = v0 + 0.246, u1 = u0 + 0.246;
    const ci = [-1, 1, 1, -1], cj = [-1, -1, 1, 1];
    const Bset = (cardN++ & 1) === 1;
    const P = Bset ? dpos : cpos, N = Bset ? dnor : cnor, UV = Bset ? duv : cuv, C = Bset ? dcol : ccol, I = Bset ? didx : cidx, base = Bset ? dv : cv;
    for (let q = 0; q < 4; q++) {
      const i = ci[q], j = cj[q];
      P.push(cx + (ax * i + bx2 * j) * hs, cy + (ay * i + by2 * j) * hs, cz + (az * i + bz2 * j) * hs);
      N.push(nx, ny, nz);
      UV.push(u0 + (i * 0.5 + 0.5) * (u1 - u0), v0 + (j * 0.5 + 0.5) * (v1 - v0));
      C.push(0.5 * shade, 0.56 * shade, 0.36 * shade);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    if (Bset) dv += 4; else cv += 4;
  };
  const tmp = { seg: null, d: 0, t: 0, y: 0 };
  const vert = (x, y, z, u, hh, t, run) => { pos.push(x, y, z); at.push(u, hh, t, run); return v++; };
  const hstep = tier === 'low' ? 1.6 : 1.1;
  let seedN = 1;
  // oriented box: centre line P0->P1, half-extent vectors U and V (perpendicular to it); every face gets its own vertices (hard edges)
  const box = (P0, P1, U, V, u0, u1, part, t, run) => {
    const c = [];
    for (const P of [P0, P1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.push([P[0] + U[0] * i + V[0] * j, P[1] + U[1] * i + V[1] * j, P[2] + U[2] * i + V[2] * j]);
    const quad = (a, b, cc, d, ua, ub) => {
      const q = [a, b, cc, d].map((k, n) => vert(c[k][0], c[k][1], c[k][2], (n === 0 || n === 3) ? ua : ub, part, t, run));
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    };
    quad(0, 4, 5, 1, u0, u1); quad(1, 5, 6, 2, u0, u1); quad(2, 6, 7, 3, u0, u1); quad(3, 7, 4, 0, u0, u1);
    quad(3, 2, 1, 0, u0, u0); quad(4, 5, 6, 7, u1, u1);
  };
  // old three-rail post-and-rail fence: leaning posts, a few sagging or missing rails
  const oldFence = (pts, seed, run) => {
    const p = resample(pts, 2.6);
    let L = 0, prevTop = null;
    for (let i = 0; i < p.length; i++) {
      if (i > 0) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const [x, y, z] = p[i];
      if (roadIdx && roadIdx.query(x, z, 0.15, null, tmp)) { prevTop = null; continue; }
      const r1 = vn(i * 1.7 + 0.3, seed), r2 = vn(i * 2.3 + 0.6, seed + 7), r3 = vn(i * 0.9 + 0.1, seed + 3);
      const lean = (r1 - 0.5) * 0.12 + (r3 > 0.85 ? (r3 - 0.85) * 0.9 : 0);          // radians, mostly sideways along the line
      const lx = dx * lean + dz * (r2 - 0.5) * 0.06, lz = dz * lean - dx * (r2 - 0.5) * 0.06;
      const H = 1.08 + (r2 - 0.5) * 0.12, hw = 0.06 + (r1 - 0.5) * 0.012;
      const top = [x + lx * H, y + H, z + lz * H];
      const nx = dz, nz = -dx;
      box([x, y - 0.35, z], top, [dx * hw, 0, dz * hw], [nx * hw, 0, nz * hw], L, L + 0.1, 1, 4, run);
      if (prevTop) {
        const q = prevTop, segL = Math.hypot(x - q.x, z - q.z);
        for (let k = 0; k < 3; k++) {
          const rr = vn(i * 3.1 + k * 7.7, seed + 11);
          if (rr > 0.93) continue;                                                    // rail long gone
          const f = 0.32 + k * 0.33, sag = rr > 0.86 ? (rr - 0.86) * 2.4 : 0;           // one end dropped off its nail
          const off = 0.085;
          const A = [q.x + q.lx * q.H * f + q.nx * off, q.y + q.H * f, q.z + q.lz * q.H * f + q.nz * off];
          const B2 = [x + lx * H * f + nx * off, y + H * f - sag, z + lz * H * f + nz * off];
          const ex = B2[0] - A[0], ez = B2[2] - A[2], el = Math.hypot(ex, ez) || 1;
          A[0] -= ex / el * 0.08; A[2] -= ez / el * 0.08; B2[0] += ex / el * 0.08; B2[2] += ez / el * 0.08;
          box(A, B2, [0, 0.045, 0], [nx * 0.019, 0, nz * 0.019], L - segL, L, 0, 4, run);
        }
      }
      prevTop = { x, y, z, lx, lz, H, nx, nz };
    }
  };
  for (const w of list) {
    const S = SPEC[w.k] || SPEC.fence;
    if (!w.p || w.p.length < 2) continue;
    if (S.t === 4) { const sd = (seedN++ * 7919) | 0; oldFence(w.p, sd, vn(sd * 0.37, 11)); await slicer.tick(); continue; }
    const isHedge = S.t === 0;
    const seed = (seedN++ * 7919) | 0;
    const run = vn(seed * 0.37, 11);
    const hBase = isHedge ? 1.3 + run * 0.6 : S.h;
    const p = resample(w.p, isHedge ? hstep : 3);
    let L = 0, prev = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i > 0) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      // never on a carriageway / pavement; hedges get occasional gaps
      let blocked = roadIdx && roadIdx.query(p[i][0], p[i][2], isHedge ? 0.6 : 0.1, null, tmp);
      if (isHedge && !blocked && p.length > 12 && vn(L / 2.2, seed + 5) > 0.9) blocked = true;
      if (blocked) { prev = null; continue; }
      const nx = dz, nz = -dx; // left
      const x = p[i][0], y = p[i][1], z = p[i][2];
      let ids, prof0 = null;
      if (isHedge) {
        const n1 = vn(L / 2.6, seed), n2 = vn(L / 0.8, seed + 1), n3 = vn(L / 6.0, seed + 2);
        let bump = Math.max(0, vn(L / 4.5, seed + 3) - 0.72) * 2.6; // hawthorn-like crowns
        const top = y + hBase * (0.82 + 0.3 * n3) + (n1 - 0.5) * 0.4 + (n2 - 0.5) * 0.24 + (vn(L / 0.37, seed + 9) - 0.5) * 0.12 + bump * 0.6;
        const hw = 0.42 + n1 * 0.17 + bump * 0.15 + (vn(L / 0.5, seed + 4) - 0.5) * 0.12, bl = 0.16 + n2 * 0.18;
        const h = top - y;
        const prof = [[hw * 0.8, -0.35, 0], [hw + bl, h * 0.45, 0.45], [hw * 0.75 + bl * 0.5, h * 0.85, 0.85], [0.05 * (n2 - 0.5), h, 1],
          [-(hw * 0.75 + bl * 0.4), h * 0.86, 0.85], [-(hw + bl * 0.9), h * 0.42, 0.45], [-hw * 0.8, -0.35, 0]];
        prof0 = prof;
        ids = prof.map(([o, yy, rel]) => vert(x + nx * o, y + yy, z + nz * o, L, rel, 0, run));
      } else if (S.t === 3) {
        // coursed sandstone with a rounded (half-round) coping that overhangs slightly; duplicated points give hard edges
        const hw = S.w / 2, cw = hw + 0.045, b = S.h - 0.16;
        const prof = [[hw, -0.4], [hw, b], [hw, b], [cw, b], [cw, b], [cw, b + 0.06], [cw * 0.62, S.h - 0.025], [0, S.h], [-cw * 0.62, S.h - 0.025], [-cw, b + 0.06], [-cw, b], [-cw, b], [-hw, b], [-hw, b], [-hw, -0.4]];
        ids = prof.map(([o, yy]) => vert(x + nx * o, y + yy, z + nz * o, L, yy, 3, run));
      } else {
        const hw = S.w / 2, y0 = y - 0.4, y1 = y + S.h;
        ids = [vert(x + nx * hw, y0, z + nz * hw, L, 0, S.t, run), vert(x + nx * hw, y1, z + nz * hw, L, 0.9, S.t, run),
          vert(x, y1 + 0.05, z, L, 1, S.t, run), vert(x - nx * hw, y1, z - nz * hw, L, 0.9, S.t, run), vert(x - nx * hw, y0, z - nz * hw, L, 0, S.t, run)];
      }
      if (prev && prev.length === ids.length) for (let k = 0; k + 1 < ids.length; k++) { const a0 = prev[k], a1 = prev[k + 1], b0 = ids[k], b1 = ids[k + 1]; idx.push(a0, a1, b0, b0, a1, b1); }
      if (isHedge && cardsPerRing && (ringN++ % 3) === 0) {
        const nOut = prof0.length;
        for (let k = 0; k < cardsPerRing; k++) {
          const f = cardRnd() * (nOut - 2) + 0.5, i0 = Math.min(nOut - 2, Math.floor(f)), t = f - i0;
          const A = prof0[i0], Bp = prof0[i0 + 1];
          const off = A[0] + (Bp[0] - A[0]) * t, yy = A[1] + (Bp[1] - A[1]) * t;
          if (yy < 0.15) continue;
          const side = off >= 0 ? 1 : -1, topness = Math.max(0, Math.min(1, (yy - 0.55 * (prof0[3][1])) / (0.45 * prof0[3][1] + 1e-3)));
          const nrm = [nx * side * (1 - topness) * 0.9, 0.35 + 0.65 * topness, nz * side * (1 - topness) * 0.9];
          const ln = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
          const ob = 0.04 + cardRnd() * 0.1;
          addCard(x + nx * off + nrm[0] / ln * ob, y + yy + nrm[1] / ln * ob, z + nz * off + nrm[2] / ln * ob, nrm[0] / ln, nrm[1] / ln, nrm[2] / ln, dx, dz, 0.26 + cardRnd() * 0.16, 0.55 + 0.5 * cardRnd() * (0.5 + 0.5 * Math.min(1, yy / 1.2)));
        }
      }
      prev = ids;
    }
    await slicer.tick();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWl', new THREE.Float32BufferAttribute(at, 4));
  g.setIndex(v > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  patchMaterial(mat, {
    key: 'walls', uniforms: { uFoliage: { value: foliageTexture() } },
    vertexPars: 'attribute vec4 aWl; varying vec4 vWl;',
    vertex: { begin_vertex: '$\n vWl = aWl;' },
    fragmentPars: `${GRID_GLSL} ${OCC_GLSL} ${FOLIAGE_GLSL} varying vec4 vWl; uniform sampler2D uNoise; float hbSun; float wBump;
      vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }`,
    fragment: {
      map_fragment: `{
        vec4 n = texture2D(uNoise, vAerialWorld.xz / 1.3 + vAerialWorld.y * 0.4);
        vec4 m = texture2D(uNoise, vAerialWorld.xz / 0.35 + vAerialWorld.y * 0.9);
        int t = int(vWl.z + 0.5);
        vec3 c;
        wBump = 0.0;
        if (t == 0) {
          vec3 w = vAerialWorld;
          // hawthorn / blackthorn / privet: small painted leaves on twiggy dark interior
          float l3 = texture2D(uNoise, w.xz / 3.5 + w.y * 0.2).g;
          vec3 tint = mix(vec3(0.80, 0.84, 0.70), vec3(1.15, 1.08, 0.82), mix(l3, vWl.w, 0.5));
          vec4 fs = foliageSurface(w, 14.0, 0.70, tint * vec3(1.0, 0.98, 0.9));
          float cav = fs.a;
          if (fs.a < mix(0.12, 0.6, smoothstep(0.4, 0.95, vWl.y))) discard; // ragged, leafy top/side silhouette: gaps show the inside of the hedge
          c = fs.rgb * mix(0.35, 1.05, smoothstep(0.0, 0.75, vWl.y)) * mix(0.8, 1.15, smoothstep(0.3, 0.7, vWl.y * l3 + vWl.y * 0.3));
          wBump = cav;
        }
        else if (t == 1) { vec2 st = vec2(vWl.x / 0.35, vAerialWorld.y / 0.18); vec2 f = fract(st + vec2(fract(floor(st.y) * 0.37), 0.0));
          float j = smoothstep(0.0, 0.12, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
          c = lin3(vec3(0.42, 0.39, 0.33)) * (0.6 + 0.4 * j) * (0.75 + 0.35 * m.b); }
        else if (t == 3) {
          // Yorkshire sandstone: honey/ochre blocks, irregular course heights, sooty weathering low down and on the coping
          float hh = vWl.y;
          float cope = step(1.17, hh);
          float course = mix(0.2 + 0.07 * texture2D(uNoise, vec2(floor(hh / 0.21) * 0.137, 0.3)).r, 0.9, cope);
          float row0 = floor((hh + 0.4) / course);
          float bw = mix(0.38 + 0.3 * texture2D(uNoise, vec2(row0 * 0.21, 0.9)).b, 0.92, cope);
          vec2 st = vec2(vWl.x / bw, (hh + 0.4) / course);
          float row = floor(st.y);
          st.x += fract(row * 0.618) + 0.2 * texture2D(uNoise, vec2(row * 0.31, 0.7)).g;
          vec2 cell = floor(st), f = fract(st);
          vec4 h = texture2D(uNoise, cell * vec2(0.173, 0.291) + vWl.w);
          float jw = mix(0.045, 0.02, cope);
          float j = smoothstep(0.0, jw, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y) * course / 0.2));
          vec3 honey = mix(vec3(0.52, 0.43, 0.31), vec3(0.64, 0.54, 0.40), h.r);
          honey = mix(honey, vec3(0.44, 0.40, 0.35), smoothstep(0.3, 0.9, h.g) * 0.7);                 // grey-brown blocks
          float soot = smoothstep(0.45, 0.85, n.g * 0.7 + h.b * 0.4 + 0.2 * (1.0 - smoothstep(-0.4, 0.6, hh)) + 0.25 * cope);
          honey = mix(honey, vec3(0.22, 0.20, 0.17), soot * 0.8);               // blackened weathering
          float moss = smoothstep(0.62, 0.9, m.r) * (1.0 - smoothstep(0.0, 0.5, hh)) + cope * smoothstep(0.7, 0.95, n.b) * 0.6;
          honey = mix(honey, vec3(0.30, 0.34, 0.17), clamp(moss, 0.0, 1.0) * 0.7);
          float face = 0.85 + 0.3 * m.b * m.g;                                    // pitched/tooled face texture
          c = lin3(honey) * face * mix(0.55, 1.0, j) * 0.85;
          wBump = j * 0.9 + m.b * 0.25;
        }
        else if (t == 4) {
          // weathered, silvered timber: grain along the rail (vWl.x) or up the post (world y)
          float g = vWl.y > 0.5 ? vAerialWorld.y * 1.7 + vAerialWorld.x * 0.05 : vWl.x * 0.5;
          vec2 gu = vWl.y > 0.5 ? vec2(dot(vAerialWorld.xz, vec2(0.7, 0.7)) * 9.0, g) : vec2(g, vAerialWorld.y * 14.0);
          float grain = texture2D(uNoise, vec2(gu.x * 0.07, gu.y * 2.6)).r;
          float streak = smoothstep(0.35, 0.75, texture2D(uNoise, vec2(gu.x * 0.21, gu.y * 0.4)).g);
          vec3 wood = mix(vec3(0.50, 0.48, 0.43), vec3(0.34, 0.29, 0.22), streak);      // silver-grey to old brown
          wood = mix(wood, vec3(0.22, 0.24, 0.13), smoothstep(0.7, 0.95, n.r) * 0.6);      // lichen / algae
          c = lin3(wood) * (0.7 + 0.45 * grain) * (0.85 + 0.25 * vWl.w);
          wBump = grain * 0.8;
        }
        else { float post = step(fract(vWl.x / 2.4), 0.05); c = lin3(vec3(0.33, 0.26, 0.18)) * (0.7 + 0.3 * n.r) * (1.0 - 0.3 * post); }
        diffuseColor.rgb = c;
        hbSun = bakedSun(vAerialWorld);
        if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;
      }`,
      normal_fragment_begin: `$
        {
          vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 dpdx = dFdx(vAerialWorld), dpdy = dFdy(vAerialWorld);
          float bx = dFdx(wBump), by = dFdy(wBump);
          vec3 r1 = cross(dpdy, Nw), r2 = cross(Nw, dpdx);
          float det = dot(dpdx, r1);
          float fade = 1.0 - smoothstep(10.0, 50.0, distance(vAerialWorld, cameraPosition));
          vec3 Nb = abs(det) * Nw - sign(det) * (bx * r1 + by * r2) * 0.06 * fade; if (dot(Nb, Nb) > 1e-24) Nw = normalize(Nb);
          normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);
        }`,
      lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;'),
    },
  });
  const mesh = new THREE.Group();
  mesh.name = 'walls';
  for (const sg of splitByCell(g, 400)) {
    const m = new THREE.Mesh(sg, mat);
    m.castShadow = castShadow; m.receiveShadow = true; m.matrixAutoUpdate = false;
    mesh.add(m);
  }
  g.dispose();
  // leaf-card chunks: set A (half the cards) out to ~150 m, set B (the other half) only inside ~60 m
  const lm = (cv || dv) ? leafMaterial('wleaf') : null;
  const mkCards = (pp, nn, uu, cc, ii, vn, tag) => {
    if (!vn) return;
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
    cg.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(uu, 2));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    cg.setIndex(vn > 65535 ? new THREE.Uint32BufferAttribute(ii, 1) : new THREE.Uint16BufferAttribute(ii, 1));
    for (const sg of splitByCell(cg, 200)) {
      const m = new THREE.Mesh(sg, lm);
      m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.card = tag;
      mesh.add(m);
    }
    cg.dispose();
  };
  mkCards(cpos, cnor, cuv, ccol, cidx, cv, 'A');
  mkCards(dpos, dnor, duv, dcol, didx, dv, 'B');
  if (cv) console.info('hedge leaf cards', (cv + dv) / 4, 'rings', ringN);
  const distA = tier === 'high' ? 150 : 130, distB = 60;
  return { mesh, update(cam) {
    for (const m of mesh.children) {
      if (!m.userData.card) continue;
      const sph = m.geometry.boundingSphere;
      m.visible = Math.hypot(sph.center.x - cam.x, sph.center.z - cam.z) - sph.radius < (m.userData.card === 'A' ? distA : distB);
    }
  } };
}
