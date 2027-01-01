import { WATER_LITE } from './litethings.js';
import * as THREE from 'three';
import { U, GRID_GLSL, WET_GLSL, patchMaterial, SKYLINE_GLSL } from './shared.js';
import { GROUND, GROUND_GLSL } from './ground.js';
import { pointInPoly, SegmentIndex } from './heightfield.js';
import { inParts } from '../render/parts.js';
import { RT } from './roads.js';

// =====================================================================================
// Water: the river, the canal, ponds, and the becks that run beside the rides.
//
// Near the ride a beck is more than a line on the map: it wanders, widens and narrows, runs quick over stones and slow through
// pools, and has banks that come up out of the water (built here, painted with the paths: RT.BANK in roads.js). The water
// shows its bed where it is shallow, and otherwise whatever really stands over it: land, trees and houses, found by following
// the mirrored ray through the heights of everything on the map.
// =====================================================================================
const NEAR = 120, STEP = 0.9;   // how close to the ride a beck gets real banks; metres between two readings along it
const lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// soft noise along a line, 0..1. k: which one
const wob = (x, k) => { const h = (n) => { const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; };
const bump = (x, z) => 0.5 + 0.27 * Math.sin(x * 4.1 + z * 2.3) + 0.23 * Math.sin(x * 2.2 - z * 5.3 + 1.7);
const beside = (line, x, z) => { let d = 1e9; for (let i = 0; i < line.length; i += 3) { const p = line[i], e = Math.hypot((p.x ?? p[0]) - x, (p.z ?? p[2]) - z); if (e < d) d = e; } return d; };

// the course of a beck: x, z, height of the water, which way is left, how far it is to the water's edge on either side, how deep,
// and how quick it runs (0 a pool .. 1 a riffle). u: metres downstream
function shapeBeck(w) {
  const P = w.p, n = P.length, raw = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i + 1 < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n - 1, i + 2)], m = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[2] - b[2]) / 0.3));
    for (let k = 0; k < m; k++) { const t = k / m; raw.push([cr(a[0], b[0], c[0], d[0], t), lerp(b[1], c[1], t), cr(a[2], b[2], c[2], d[2], t)]); }
  }
  raw.push([...P[n - 1]]);
  const S = [raw[0]]; for (let i = 1, acc = 0; i < raw.length; i++) { acc += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][2] - raw[i - 1][2]); if (acc >= STEP || i === raw.length - 1) { S.push(raw[i]); acc = 0; } }
  const N = S.length, sum = new Float64Array(N + 1), end = Math.max(1, Math.round(N * 0.05)); for (let i = 0; i < N; i++) sum[i + 1] = sum[i] + S[i][1];
  const mean = (a, b) => (sum[b] - sum[a]) / (b - a), down = mean(0, end) >= mean(N - end, N), hw = Math.max(0.6, (w.w || 1.5) / 2), out = [];
  let low = Infinity, u = 0;
  for (let k = 0; k < N; k++) {
    const i = down ? k : N - 1 - k, p = S[i], q = S[down ? Math.min(N - 1, i + 1) : Math.max(0, i - 1)], o = S[down ? Math.max(0, i - 1) : Math.min(N - 1, i + 1)];
    let tx = q[0] - o[0], tz = q[2] - o[2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const ys = mean(Math.max(0, i - 8), Math.min(N, i + 9)); low = Math.min(low, ys); const y = Math.max(low, ys - 0.15);   // water never runs uphill
    const quick = sstep(0.50, 0.76, wob(u / 14, 9)), base = hw * (0.64 + 0.50 * wob(u / 13, 3)), way = 0.42 * (wob(u / 9, 1) - 0.5) * 2 * Math.min(1, k / 6, (N - 1 - k) / 6);
    out.push({ x: p[0] + tz * way, z: p[2] - tx * way, y, tx, tz, wl: base + 0.42 * (wob(u / 3.3, 5) - 0.5), wr: base + 0.42 * (wob(u / 3.3, 6) - 0.5), deep: lerp(0.34, 0.11, quick) * (0.8 + 0.4 * wob(u / 4, 7)), quick, u });
    u += k + 1 < N ? Math.hypot(S[down ? i + 1 : i - 1][0] - p[0], S[down ? i + 1 : i - 1][2] - p[2]) : 0;
  }
  return out;
}

// ---------------------------------------------------------------- banks
// How far each place on a bank is from the water's edge (metres), from under the water to the top of the bank
const EDGE = [-0.34, -0.07, 0.10, 0.28, 0.55, 0.95, 1.45];
const rise = (e, steep) => (e <= 0 ? e * 0.45 : steep * 0.40 * (1 - Math.exp(-e / 0.5)));
// row: places along the water's edge { x, z, y (of the water), nx, nz (away from the water), u, steep, top (extra height) }
function bankStrip(B, row, hf, roadIdx, reach, tmp, lc) {
  const m = EDGE.length + 2, first = B.n; let flip = null;
  if (lc) for (const s of row) { const c = lc[Math.round((s.z + s.nz * 5 - hf.z0) / hf.res) * hf.cols + Math.round((s.x + s.nx * 5 - hf.x0) / hf.res)]; s.bare = c === 2 ? 1 : 0; }   // under trees and on waste ground there is no turf
  if (lc) for (let k = 0; k < 3; k++) for (let i = 1; i + 1 < row.length; i++) row[i].bare = (row[i - 1].bare + row[i].bare * 2 + row[i + 1].bare) / 4;
  for (const s of row) {
    const at = (e) => [s.x + s.nx * e, s.z + s.nz * e], put = (e, y) => {
      const [x, z] = at(e), q = e > 0 && roadIdx && roadIdx.query(x, z, 1.5, null, tmp); if (q) y = lerp(y, Math.min(y, hf.sample(x, z) - 0.05), 1 - sstep(0.6, 1.5, q.d - q.seg.hw));   // a path keeps its edge
      B.pos.push(x, y, z); B.road.push(s.u, y - s.y, e, RT.BANK); B.mark.push(s.bare || 0, 1e4, 0, 0); B.n++;
    };
    for (const e of EDGE) { const [x, z] = at(e); put(e, s.y + rise(e, s.steep) + (bump(x, z) - 0.5) * 0.09 * Math.min(1, Math.max(0, e) / 0.25)); }
    // out to where the land comes up through the bank; where it never does, down on to the land
    const last = EDGE[EDGE.length - 1], top = s.y + rise(last, s.steep); let end = -1;
    for (let e = last; e < reach; e += 0.3) { const [x, z] = at(e); if (hf.sample(x, z) > top + 0.03) { end = e + 0.4; break; } }
    if (end < 0) for (let e = last; e < reach; e += 0.3) { const [x, z] = at(e); if (hf.sample(x, z) > s.y + 0.06) { end = e + 0.5; break; } }
    if (end < 0) end = reach; const [ex, ez] = at(end); put((last + end) / 2, top); put(end, Math.max(hf.sample(ex, ez) - 0.08, s.y - 0.3));
  }
  for (let i = 0; i + 1 < row.length; i++) for (let j = 0; j + 1 < m; j++) {
    const a = first + i * m + j, b = a + 1, c = a + m, d = c + 1; if (flip === null) { const P = B.pos, X = (k, o) => P[k * 3 + o] - P[a * 3 + o]; flip = X(b, 2) * X(c, 0) - X(b, 0) * X(c, 2) < 0; }
    if (flip) B.idx.push(a, c, b, b, c, d); else B.idx.push(a, b, c, b, d, c);
  }
}

// the outline of a river or a pond near the ride, walked in steps of a metre and a half
function shoreRows(w, y, line, far) {
  const R = w.p[0], n = R.length, rows = []; let area = 0, row = null, u = 0; for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sg = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = R[i], b = R[(i + 1) % n], z = R[(i + n - 1) % n], c = R[(i + 2) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
    if (L > 260 || beside(line, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) > far + L / 2) { row = null; u += L; continue; }
    const nor = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l * sg, -(q[0] - p[0]) / l * sg]; }, n0 = nor(z, a), n1 = nor(a, b), n2 = nor(b, c), m = Math.max(1, Math.round(L / 1.5));
    if (!row) rows.push(row = []);
    for (let k = 0; k <= m; k++) {
      if (k === m && i + 1 < n) break; const t = k / m; let nx = t < 0.5 ? lerp(n0[0] + n1[0], 2 * n1[0], t * 2) : lerp(2 * n1[0], n1[0] + n2[0], t * 2 - 1), nz = t < 0.5 ? lerp(n0[1] + n1[1], 2 * n1[1], t * 2) : lerp(2 * n1[1], n1[1] + n2[1], t * 2 - 1); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const v = u + t * L, off = 0.2 + 1.0 * wob(v / 9, 21) + 0.4 * wob(v / 2.7, 22), x = lerp(a[0], b[0], t), zz = lerp(a[1], b[1], t);
      row.push({ x: x + nx * off, z: zz + nz * off, y, nx, nz, u: v, steep: 0.7 + 1.9 * wob(v / 12, 23), cx: x, cz: zz });
    }
    u += L;
  }
  return rows.filter((r) => r.length > 1);
}

// ---------------------------------------------------------------- the water itself
const WATER_FRAG = /* glsl */`
varying vec4 vB; varying vec3 vFl;   // place in the stream (metres downstream, metres left of the middle), half its width, how deep (< 0: a river, no beck); which way it runs, how quick
uniform sampler2D uNoise; uniform highp sampler2D uHeight; uniform float uTime, uSunI; uniform vec3 uSkyAmb;
${GRID_GLSL}
${SKYLINE_GLSL}
${GROUND_GLSL}
${WET_GLSL}
float hbSun; vec3 hbSunC = vec3(0.0);
float landY(vec2 p) {
  vec2 g = clamp((p - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001); ivec2 i = ivec2(g); vec2 f = g - vec2(i);
  return mix(mix(texelFetch(uHeight, i, 0).r, texelFetch(uHeight, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHeight, i + ivec2(0, 1), 0).r, texelFetch(uHeight, i + ivec2(1, 1), 0).r, f.x), f.y);
}
// how the surface leans: the slopes of two sizes of ripple at once
vec4 lean(vec2 uv) { const float e = 1.6 / 256.0; vec2 c = texture2D(uNoise, uv).ba, x = texture2D(uNoise, uv + vec2(e, 0.0)).ba, y = texture2D(uNoise, uv + vec2(0.0, e)).ba; return vec4(x.x - c.x, y.x - c.x, x.y - c.y, y.y - c.y); }
// the stones a beck runs over: larger ones among smaller ones, on gravel. size: metres from one to the next; some: how many of the places are taken
void stones(vec2 p, float size, float some, inout vec3 c) {
  vec2 q = p / size, ip = floor(q), f = q - ip, id = vec2(0.0), dir = vec2(0.0); float best = 9.0; q += (texture2D(uNoise, p / (size * 9.0)).rg - 0.5) * 0.5;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 h = ip + vec2(float(i), float(j)); if (hbHash(h + 31.7) > some) continue; vec2 r = f - vec2(float(i), float(j)) - (vec2(hbHash(h), hbHash(h + 17.3)) * 0.6 + 0.2);
    float a = hbHash(h + 5.1) * 3.14, k = cos(a), l = sin(a); r = vec2(k * r.x - l * r.y, l * r.x + k * r.y) * vec2(1.0, 1.25 + 0.5 * hbHash(h + 2.9)); float d = length(r) / (0.34 + 0.24 * hbHash(h + 11.3)); if (d < best) { best = d; id = h; dir = r; }
  }
  best += (texture2D(uNoise, p / (size * 2.3)).g - 0.5) * 0.35; float tone = hbHash(id + 3.7), in_ = 1.0 - smoothstep(0.86, 1.0, best);
  vec3 s = mix(vec3(0.052, 0.045, 0.033), vec3(0.185, 0.160, 0.118), tone * tone); s = mix(s, vec3(0.062, 0.072, 0.028), step(0.66, hbHash(id + 9.1)) * 0.6);
  c = mix(c * (1.0 - 0.55 * (1.0 - smoothstep(0.9, 1.45, best)) * (1.0 - in_)), s * (1.12 - 0.55 * best * best), in_);   // dark underneath, rounded on top
}
vec3 stoneBed(vec2 p) { vec3 c = vec3(0.080, 0.069, 0.049) * (0.7 + 0.6 * texture2D(uNoise, p / 0.9).a); stones(p, 0.095, 0.80, c); stones(p + 3.1, 0.24, 0.42, c); return c; }
vec3 waterCol(vec3 w) {
  vec3 V = w - cameraPosition; float dist = length(V), t = uTime, fw = length(dFdx(w.xz)) + length(dFdy(w.xz)); V /= max(dist, 1e-3); bool beck = vB.w > 0.0;
  vec2 T = normalize(vFl.xy + 1e-6), A = vec2(T.y, -T.x), s, q = vB.xy; float r = vFl.z, deep;
  if (beck) {
    vec4 g1 = lean(vec2(q.x - t * 0.62, q.y * 1.3) / 3.6), g2 = lean(vec2(q.x - t * 0.24, q.y * 0.9) / 5.3 + 0.41), g3 = lean(q / 2.1 + vec2(t * 0.012, 0.0));
    vec2 g = (g1.xy + 0.5 * g1.zw) * 0.7 + (g2.xy + 0.6 * g2.zw) * 0.55 + g3.xy * (0.5 + 0.5 * sin(t * 2.7 + texture2D(uNoise, q / 7.0).g * 12.0)) * 0.7;
    s = (T * g.x + A * g.y) * mix(0.26, 1.75, r); float e = abs(q.y) / max(vB.z, 0.2); deep = vB.w * (1.0 - e * e) + (texture2D(uNoise, w.xz / 1.1).g - 0.5) * 0.07;
  } else {
    vec4 g1 = lean(w.xz / 23.0 + t * vec2(0.010, 0.006)), g2 = lean(vec2(w.x * 0.8 + w.z * 0.6, w.z * 0.8 - w.x * 0.6) / 37.0 - t * vec2(0.004, 0.009)), g3 = lean(w.xz / 6.1 + t * vec2(-0.021, 0.034));
    s = ((g1.xy + g1.zw * 0.8) * 0.55 + (g2.xy + g2.zw) * 0.45 + g3.xy * 0.35) * mix(0.10, 0.50, smoothstep(0.40, 0.68, texture2D(uNoise, w.xz / 130.0 + t * 0.002).r));   // the wind ruffles some parts and leaves others smooth
    deep = clamp(w.y - landY(w.xz), 0.0, 3.0);
  }
  float near = 1.0 - smoothstep(10.0, 90.0, dist); s *= 1.0 - smoothstep(25.0, 260.0, dist) * 0.75;
  if (uRain > 0.01) s += (hbRingLayer(w.xz, 0.45, 1.0) + hbRingLayer(w.xz + 7.7, 0.8, 5.0)) * near * 0.7 + (texture2D(uNoise, w.xz / 0.9 + t * 0.7).ba - 0.5) * 0.10 * uRain;
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y));

  // through the surface: the bed, browner and darker the deeper it lies
  vec3 sunIn = hbSunC * RECIPROCAL_PI * (uSunDir.y + 0.12), skyIn = uSkyAmb * 0.8, B = refract(V, N, 0.75), bed; float d = max(deep, 0.0), down = max(-B.y, 0.35);
  vec2 bp = w.xz + B.xz / down * min(d, 0.6) + s * 0.09 * smoothstep(0.0, 0.1, d), gx = dFdx(w.xz), gy = dFdy(w.xz), sl; float ph = gFade(fw);
  if (beck) {
    bed = vec3(0.083, 0.072, 0.050); if (fw < 0.10) bed = mix(stoneBed(bp), bed, smoothstep(0.03, 0.10, fw));
    if (ph > 0.0) bed *= mix(vec3(1.0), gPhoto(bp, 1.0, 1.6, gx, gy, sl).rgb / G_PATH, 0.7 * ph);
    // sunlight gathered into bright threads by the ripples
    if (fw < 0.06) { float c1 = texture2D(uNoise, bp / 1.7 + t * 0.021).b, c2 = texture2D(uNoise, bp / 1.3 - t * 0.026 + 0.3).b, ca = max(1.0 - abs(c1 + c2 - 1.0) * 6.0, 0.0); sunIn *= 0.82 + 0.9 * ca * ca * smoothstep(0.02, 0.12, d); }
  } else { bed = vec3(0.088, 0.070, 0.046); if (ph > 0.0) bed *= mix(vec3(1.0), gPhoto(bp, 0.0, 1.3, gx, gy, sl).rgb / G_MUD, ph); }
  vec3 ext = exp(-d * (1.0 / down + 1.4) * (beck ? vec3(1.7, 2.0, 3.5) : vec3(2.2, 2.3, 3.6)));
  vec3 col = bed * (sunIn + skyIn) * ext + (beck ? vec3(0.034, 0.030, 0.016) : vec3(0.032, 0.031, 0.016)) * (sunIn + skyIn) * (1.0 - ext);

  // off the surface
  vec3 R = reflect(V, N); R.y = abs(R.y) + 0.015; R = normalize(R); float c = clamp(dot(-V, N), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - c, 5.0), open = openSky(w, R);
  if (beck) { float ra = dot(R.xz, A), to = (ra > 0.0 ? vB.z - q.y : vB.z + q.y) / max(abs(ra), 0.02); open *= mix(0.15, 1.0, smoothstep(0.22, 0.95, R.y * max(to, 0.0) + (texture2D(uNoise, vec2(q.x / 1.9, 0.3)).b - 0.5) * 0.5)); }   // its own banks and the grass on them
  vec3 sky = skyLUT(R); sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), sky, 0.45);
  float lit = max(-dot(normalize(R.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0); vec3 leaf = vec3(0.034, 0.050, 0.017) * (uSunColor * uSunI * RECIPROCAL_PI * (0.22 + 0.45 * lit) + uSkyAmb * 0.8) * (0.55 + 0.9 * texture2D(uNoise, vec2(atan(R.z, R.x) * 1.1, R.y * 1.7) + w.xz / 90.0).g);
  col = mix(col, mix(leaf, sky, open), F);
  // the sun on the ripples
  vec3 H = normalize(uSunDir - V); float sp = mix(1500.0, 110.0, smoothstep(4.0, 130.0, dist)), hv = clamp(dot(H, -V), 0.0, 1.0);
  col += min(hbSunC * RECIPROCAL_PI * pow(max(dot(N, H), 0.0), sp) * (sp + 2.0) * 0.125 * (0.02 + 0.98 * pow(1.0 - hv, 5.0)), vec3(9.0));
  if (beck) {
    // white water where it runs quick, and a wet edge without any shine
    float f = smoothstep(0.60, 0.84, texture2D(uNoise, vec2(q.x * 0.55 - t * 0.5, q.y * 2.6) / 2.1).g * 0.5 + texture2D(uNoise, vec2(q.x * 0.6 - t * 0.6, q.y * 1.9) / 2.7).a * 0.5) * smoothstep(0.35, 1.0, r) * near; col = mix(col, vec3(0.42, 0.43, 0.42) * (sunIn + skyIn), f * 0.34);
    col = mix(bed * 0.55 * (sunIn + skyIn), col, smoothstep(0.0, 0.04, deep));
  }
  return col;
}
`;

// line: the ride, as points; roadIdx: roads and paths; bankMat: the material of the roads; Near: the class that draws many small things near the camera
export function createWater(features, hf, { line = [], roadIdx = null, bankMat = null, heightTex = null, Near = null, tier = 'high', lc = null, mirror = null } = {}) {
  const W = { pos: [], b: [], f: [], idx: [], n: 0 }, B = { pos: [], road: [], mark: [], idx: [], n: 0 }, tmp = { seg: null, d: 0, t: 0, y: 0 }, stones = [];
  const vert = (x, y, z, u, a, hw, deep, tx, tz, quick) => { W.pos.push(x, y, z); W.b.push(u, a, hw, deep); W.f.push(tx, tz, quick); return W.n++; };
  const idx = new SegmentIndex(16);   // where the water's edge is, for the grass that grows along it
  for (const w of features.water) {
    if (!w.p || !w.p.length || w.p[0].length < 3) continue;
    const y = w.y ?? hf.sample(w.p[0][0][0], w.p[0][0][1]), contour = w.p[0].map((q) => new THREE.Vector2(q[0], q[1])), holes = w.p.slice(1).filter((h) => h.length >= 3).map((h) => h.map((q) => new THREE.Vector2(q[0], q[1])));
    let tris; try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { continue; }
    const all = contour.concat(...holes), n = W.n; for (const p of all) vert(p.x, y, p.y, 0, 0, 0, -1, 1, 0, 0);
    for (const t of tris) { const a = all[t[0]], b = all[t[1]], c = all[t[2]], ny = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y); if (ny > 0) W.idx.push(n + t[0], n + t[1], n + t[2]); else W.idx.push(n + t[0], n + t[2], n + t[1]); }
    if (!line.length || w.k === 'canal') continue;
    for (const row of shoreRows(w, y, line, 200)) {
      if (bankMat) bankStrip(B, row, hf, roadIdx, 8, tmp, lc);
      let p0 = -1, p1 = -1; for (const s of row) { const a = vert(s.cx, y, s.cz, 0, 0, 0, -1, 1, 0, 0), b = vert(s.x + s.nx * 0.5, y, s.z + s.nz * 0.5, 0, 0, 0, -1, 1, 0, 0); if (p0 >= 0) W.idx.push(p0, a, p1, p1, a, b, p0, p1, a, p1, b, a); p0 = a; p1 = b; }
      for (let i = 0; i + 1 < row.length; i++) { const a = row[i], b = row[i + 1]; idx.add(a.x, y, a.z, b.x, y, b.z, 5, a); }
    }
  }
  for (const w of features.waterways) {
    if (!w.p || w.p.length < 2) continue;
    if (!w.beck) {
      const hw = Math.max(0.6, (w.w || (w.k === 'river' ? 8 : w.k === 'canal' ? 6 : 1.5)) / 2), p = w.p, big = w.k === 'river' || w.k === 'canal'; let u = 0;
      for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1, y = p[i][1] + 0.02, dp = big ? -1 : 0.2; dx /= l; dz /= l;
        if (i) u += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        const k = vert(p[i][0] + dz * hw, y, p[i][2] - dx * hw, u, hw, hw, dp, dx, dz, 0.4); vert(p[i][0], y, p[i][2], u, 0, hw, dp, dx, dz, 0.4); vert(p[i][0] - dz * hw, y, p[i][2] + dx * hw, u, -hw, hw, dp, dx, dz, 0.4);
        if (i) for (const o of [0, 1]) W.idx.push(k - 3 + o, k - 2 + o, k + o, k - 2 + o, k + 1 + o, k + o);
      }
      continue;
    }
    const S = w.beck, rowL = [], rowR = []; let pk = -1;
    for (const s of S) {
      const lx = s.tz, lz = -s.tx, k = W.n; for (const a of [s.wl + 0.5, s.wl * 0.55, 0, -s.wr * 0.55, -s.wr - 0.5]) vert(s.x + lx * a, s.y, s.z + lz * a, s.u, a, a > 0 ? s.wl : a < 0 ? s.wr : (s.wl + s.wr) / 2, s.deep, s.tx, s.tz, s.quick);
      if (pk >= 0) for (let o = 0; o < 4; o++) W.idx.push(pk + o, pk + 1 + o, k + o, pk + 1 + o, k + 1 + o, k + o); pk = k;
      rowL.push({ x: s.x + lx * s.wl, z: s.z + lz * s.wl, y: s.y, nx: lx, nz: lz, u: s.u, steep: 0.45 + 1.5 * wob(s.u / 11, 31) }); rowR.push({ x: s.x - lx * s.wr, z: s.z - lz * s.wr, y: s.y, nx: -lx, nz: -lz, u: s.u, steep: 0.45 + 1.5 * wob(s.u / 11, 32) });
    }
    if (bankMat) { bankStrip(B, rowL, hf, roadIdx, 5.5, tmp, lc); bankStrip(B, rowR, hf, roadIdx, 5.5, tmp, lc); }
    for (const row of [rowL, rowR]) for (let i = 0; i + 1 < row.length; i++) { const a = row[i], b = row[i + 1]; idx.add(a.x, a.y, a.z, b.x, b.y, b.z, 5, a); }
    // stones: many in the quick places, a few along the edges of the pools
    for (let i = 1; i + 1 < S.length; i++) {
      const s = S[i], rnd = (k) => wob(Math.floor(s.u * 10), 40 + k); if (beside(line, s.x, s.z) > 46) continue;
      for (let j = 0, m = Math.floor(0.55 + 2.4 * s.quick + rnd(0)); j < m; j++) {
        const o = j * 9, left = rnd(1 + o) > 0.5, hw = left ? s.wl : s.wr, r = rnd(2 + o), mid = s.quick * rnd(3 + o) > 0.45, e = mid ? -hw * (0.1 + 0.8 * r) : lerp(-0.30, 0.42, r * r), size = 0.055 + 0.10 * rnd(4 + o) + 0.13 * Math.pow(rnd(5 + o), 6);
        const a = (left ? 1 : -1) * (hw + e), al = (rnd(6 + o) - 0.5) * STEP, dy = e > 0 ? rise(e, (left ? rowL : rowR)[i].steep) : 0;
        stones.push(s.x + s.tz * a + s.tx * al, s.y + dy + size * lerp(-0.12, 0.26, rnd(7 + o)), s.z - s.tx * a + s.tz * al, rnd(8 + o) * 6.28, size * (0.8 + 0.7 * rnd(9 + o)), size * (0.55 + 0.45 * rnd(6 + o)), size * (0.8 + 0.5 * rnd(3 + o)), rnd(2 + o), rnd(4 + o), s.y);
      }
    }
  }
  const group = new THREE.Group(); group.name = 'water'; if (!W.n) return null;
  const g = new THREE.BufferGeometry(), up = new Float32Array(W.n * 3); for (let i = 0; i < W.n; i++) up[i * 3 + 1] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(W.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(W.b, 4)); g.setAttribute('aFl', new THREE.Float32BufferAttribute(W.f, 3));
  g.setIndex(W.n > 65535 ? new THREE.Uint32BufferAttribute(W.idx, 1) : new THREE.Uint16BufferAttribute(W.idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
  const mat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  patchMaterial(mat, {
    key: mirror ? mirror.key : 'water', uniforms: { ...GROUND, uHeight: { value: heightTex }, ...(mirror && mirror.uniforms) }, lite: mirror ? mirror.lite(WATER_LITE) : WATER_LITE,   // mirror: the still lake of a made-up world (worlds/mirror.js)
    vertexPars: 'attribute vec4 aB; attribute vec3 aFl; varying vec4 vB; varying vec3 vFl;', vertex: { begin_vertex: '$\n vB = aB; vFl = aFl;' },
    fragmentPars: mirror ? mirror.text(WATER_FRAG) : WATER_FRAG,
    fragment: {
      map_fragment: 'hbSun = bakedSun(vAerialWorld);',
      lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;').replace(/(getSunShadow\([^;]*;\s*#endif)/, '$1\n hbSunC += directLight.color;'),
      aomap_fragment: 'reflectedLight.directDiffuse = reflectedLight.indirectDiffuse = reflectedLight.directSpecular = reflectedLight.indirectSpecular = vec3(0.0); totalEmissiveRadiance = waterCol(vAerialWorld);',
    },
  });
  { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(inParts(m, { cell: 350 })); }
  if (B.n) {
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); b.setAttribute('aRoad', new THREE.Float32BufferAttribute(B.road, 4)); b.setAttribute('aMark', new THREE.Float32BufferAttribute(B.mark, 4));
    b.setIndex(B.n > 65535 ? new THREE.Uint32BufferAttribute(B.idx, 1) : new THREE.Uint16BufferAttribute(B.idx, 1)); b.computeVertexNormals(); b.computeBoundingSphere(); b.computeBoundingBox();
    const m = new THREE.Mesh(b, bankMat); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; group.add(inParts(m, { cell: 250 }));
  }
  let near = null;
  if (stones.length && Near) { near = new Near(stoneGeometry(tier === 'high' ? 2 : 1), stoneMaterial(), new Float32Array(stones), tier === 'high' ? 420 : tier === 'medium' ? 220 : 90, tier === 'low' ? 26 : 44, hf, false); group.add(near.mesh); }
  console.info('water', W.n, 'points, banks', B.n, 'points, stones', stones.length / 10);
  return { mesh: group, idx, rise, update(camera) { if (near) near.update(camera); } };
}

// a stone worn round by water: a ball with a few flat sides
export function stoneGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.82 + 0.15 * Math.sin(v.x * 2.7 + 1.3) * Math.cos(v.y * 2.1 + v.z * 1.9) + 0.10 * Math.sin(v.z * 3.9 + v.x * 1.7) + 0.05 * Math.sin(v.y * 6.1 + v.x * 5.3); v.multiplyScalar(k); for (const [x, y, z, d] of [[0.9, 0.2, 0.4, 0.70], [-0.5, 0.3, 0.8, 0.72], [0.1, 0.95, -0.2, 0.60], [-0.8, 0.5, -0.35, 0.68], [0.3, 0.35, -0.9, 0.74]]) { const o = v.x * x + v.y * y + v.z * z - d; if (o > 0) { v.x -= x * o * 0.85; v.y -= y * o * 0.85; v.z -= z * o * 0.85; } } p.setXYZ(i, v.x, v.y, v.z); }
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  // points that lie in the same place share one normal, so that it looks round, not cut
  const at = new Map(), idx = [], pos = []; for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 1e3)},${Math.round(p.getY(i) * 1e3)},${Math.round(p.getZ(i) * 1e3)}`; if (!at.has(k)) { at.set(k, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(at.get(k)); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); o.computeVertexNormals(); return o;
}
// each stone's "colour" is what it is: how pale, how mossy, and how high the water stands
export function stoneMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 0.8 });
  return patchMaterial(mat, {
    key: 'beckstone', uniforms: { ...GROUND },
    vertexPars: 'varying vec3 vWhat;', vertex: { color_vertex: 'vWhat = instanceColor.rgb;' },
    fragmentPars: 'varying vec3 vWhat; uniform sampler2D uNoise; uniform float uWet; float sWet, sB = 0.0;\n' + GRID_GLSL + '\nfloat hbSun;',
    fragment: {
      color_fragment: `{ vec3 w = vAerialWorld; vec4 a = texture2D(uNoise, w.xz / 1.3 + w.y * 0.7), b = texture2D(uNoise, w.zy / 0.45 + w.x), c = texture2D(uNoise, w.xz / 0.21 + w.yy); hbSun = bakedSun(w);
        vec3 s = mix(vec3(0.075, 0.064, 0.048), vec3(0.195, 0.172, 0.134), vWhat.x) * (0.62 + 0.50 * a.g + 0.55 * (b.b - 0.5) + 0.60 * (c.a - 0.5)); sB = a.g * 0.6 + b.g * 0.5 + b.b * 0.10;
        float up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz).y, h = w.y - vWhat.z + (a.b - 0.5) * 0.03; s = mix(s, vec3(0.045, 0.062, 0.018) * (0.6 + 0.9 * c.b), smoothstep(0.45, 0.8, up * 0.6 + a.r * 0.5) * smoothstep(0.35, 0.7, vWhat.y) * smoothstep(0.03, 0.09, h) * 0.85);
        sWet = max(1.0 - smoothstep(0.012, 0.05, h), uWet * 0.7); diffuseColor.rgb = s * mix(1.0, 0.42, sWet); }`,
      roughnessmap_fragment: 'float roughnessFactor = mix(0.94, 0.34, sWet);',
      normal_fragment_begin: `$
 { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(sB) * r1 + dFdy(sB) * r2) * 0.045); }`,
      lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;'),
    },
  });
}

// Lower terrain under water so the (flat) water surface never z-fights the LiDAR water returns.
// line: the ride; becks near it are given their course here (createWater draws them)
export function carveWater(hf, features, line = [], roadIdx = null) {
  const { cols, rows, res } = hf;
  for (const w of features.water) {
    if (!w.p || !w.p.length || w.p[0].length < 3) continue;
    const outer = w.p[0];
    const y = w.y ?? hf.sample(outer[0][0], outer[0][1]);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const q of outer) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    const i0 = Math.max(0, Math.floor((x0 - hf.x0) / res)), i1 = Math.min(cols - 1, Math.ceil((x1 - hf.x0) / res));
    const j0 = Math.max(0, Math.floor((z0 - hf.z0) / res)), j1 = Math.min(rows - 1, Math.ceil((z1 - hf.z0) / res));
    const depth = w.k === 'river' ? 1.6 : w.k === 'canal' ? 1.4 : 0.8;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = hf.x0 + i * res, z = hf.z0 + j * res;
      if (!pointInPoly(x, z, outer)) continue;
      let inHole = false;
      for (let hI = 1; hI < w.p.length; hI++) if (w.p[hI].length >= 3 && pointInPoly(x, z, w.p[hI])) { inHole = true; break; }
      if (inHole) continue;
      const k = j * cols + i;
      hf.h[k] = Math.min(hf.h[k], y - depth);
    }
  }
  for (const w of features.waterways) {
    if (!w.p || w.p.length < 2) continue;
    if (line.length && w.k !== 'river' && w.k !== 'canal' && w.p.some((p, i) => (i % 4 === 0 || i === w.p.length - 1) && beside(line, p[0], p[2]) < NEAR)) w.beck = shapeBeck(w);
    const P = w.beck ? w.beck.map((s) => [s.x, s.y, s.z, Math.min(1.7, Math.max(s.wl, s.wr) + 0.2)]) : w.p, half = Math.max(0.6, (w.w || 1.5) / 2);
    for (let s = 0; s + 1 < P.length; s++) {
      const a = P[s], b = P[s + 1], hw = w.beck ? a[3] : half, R = w.beck ? 2.5 : hw + 1;
      const ia = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R - hf.x0) / res)), ib = Math.min(cols - 1, Math.ceil((Math.max(a[0], b[0]) + R - hf.x0) / res));
      const ja = Math.max(0, Math.floor((Math.min(a[2], b[2]) - R - hf.z0) / res)), jb = Math.min(rows - 1, Math.ceil((Math.max(a[2], b[2]) + R - hf.z0) / res));
      const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1;
      for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
        const x = hf.x0 + i * res, z = hf.z0 + j * res;
        let t = ((x - a[0]) * dx + (z - a[2]) * dz) / L2; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
        if (d > R) continue;
        const y = a[1] + (b[1] - a[1]) * t;
        const k = j * cols + i;
        hf.h[k] = Math.min(hf.h[k], y - (d < hw ? 0.6 : 0.25));
      }
    }
  }
  // the land is a net of 4 m squares: where a slope of it still stands above a beck, its corners go down until it does not
  const tmp = {}, { x0, z0 } = hf;
  for (const w of features.waterways) if (w.beck) for (let pass = 0; pass < 3; pass++) for (const s of w.beck) for (let a = -s.wr - 0.15; a <= s.wl + 0.15; a += 0.45) {
    const x = s.x + s.tz * a, z = s.z - s.tx * a, over = hf.sample(x, z) - (s.y - 0.12); if (over <= 0 || (roadIdx && roadIdx.query(x, z, 0.9, null, tmp))) continue;
    const u = (x - x0) / res, v = (z - z0) / res, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * cols + i; if (i < 0 || j < 0 || i + 1 >= cols || j + 1 >= rows) continue;
    const C = fx + fz < 1 ? [[k, 1 - fx - fz], [k + 1, fx], [k + cols, fz]] : [[k + cols + 1, fx + fz - 1], [k + 1, 1 - fz], [k + cols, 1 - fx]], q = C.reduce((t, c) => t + c[1] * c[1], 0);
    for (const [n, t] of C) hf.h[n] -= over * t / q;
  }
}
void U;
