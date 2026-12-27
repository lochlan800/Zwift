import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL, FINE_GLSL } from './shared.js';
import { VAR_OF, KIND_BASE } from './treemesh.js';
import { nz } from './ground.js';
import { b64ToBytes, gunzip } from '../files.js';
import farB64 from '@data/far.bin?gz64';

// ---------------------------------------------------------------------------------------------
// The land round about. The map of a ride ends a mile or so from it; from there on the real hills of West Yorkshire take over
// (heights: tools/farland.py), all the way to the moors on the horizon: fields and hedges, woods, towns, and the things you know
// your way by: the Emley Moor mast, the towers of Leeds, the cathedral spire, mill chimneys, wind turbines. Each ridge is paler
// than the one in front of it because there is more air in between (AERIAL_GLSL), and the shadows of the clouds move over it.
// Nothing here can be reached: it is a ring round the map, and it is only looked at.
// ---------------------------------------------------------------------------------------------
const FE0 = 398000, FN1 = 456000, FSTEP = 200, FN = 321, UNIT = 2.5;
const FIELD = 185;                                        // how far apart hedges stand (m)
const NEARLY = 7800, SQUEEZE = 8900;                      // what is further off than this is squeezed in before the end of the camera's sight

// built-up places: easting and northing (km), how far they reach (km)
const TOWNS = [[430, 433.5, 6.2], [416.4, 433.1, 5.4], [409.3, 425.2, 2.7], [414.4, 416.7, 4.1], [414.8, 422.9, 1.9], [424.5, 421.7, 2.3], [424.2, 424.2, 1.9], [421.5, 423.5, 1.3], [419, 425.3, 1.4], [420.2, 419.8, 1.6],
  [428, 420.4, 1.7], [429.5, 418.5, 1.1], [433.2, 420.8, 3.4], [426.3, 427.7, 2.2], [434.3, 428.2, 1.3], [433.5, 425.8, 0.8], [434.5, 422.8, 1.1], [432.7, 423.7, 1.4], [438.7, 422.5, 1.6], [442.7, 425.6, 2.4], [442.5, 420.3, 1.3],
  [445.6, 421.9, 2.3], [449.8, 423.8, 1.6], [431.5, 416.2, 1.1], [437.7, 417.9, 0.9], [435.7, 416.8, 0.6], [434.5, 406.5, 4], [435.8, 411.4, 1], [438.5, 408.8, 1.2], [442.6, 413.3, 1.4], [447.5, 411.2, 1.5], [431.2, 410, 0.9],
  [422.5, 408.3, 0.6], [423.2, 410.7, 0.8], [424.3, 414.9, 0.45], [424.5, 413.1, 0.4], [427.7, 416.6, 0.45], [426.7, 417.3, 0.5], [440.6, 433.3, 1.6], [436.5, 428.2, 1.1], [439.5, 426.8, 0.6], [441.7, 430.4, 0.9], [414.2, 408.2, 1.2],
  [424.6, 403.4, 1.1], [439.9, 403.3, 1.6], [420, 441.5, 2.1], [423.5, 438, 1.9], [420.3, 445.5, 1.4]];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t, fract = (v) => v - Math.floor(v);
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// the same patchwork in the picture and here, so that hedgerow trees stand on the hedges
const h22 = (x, y) => { let a = fract(x * 0.1031), b = fract(y * 0.1030), c = fract(x * 0.0973); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return [fract((a + b) * c), fract((a + c) * b)]; };
const LAND_GLSL = /* glsl */`
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 voro(vec2 p) {
  vec2 ip = floor(p), fp = fract(p); float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + h22(ip + g) * 0.8 + 0.1 - fp; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = ip + g; } else if (d < d2) d2 = d; }
  return vec3(id, (sqrt(d2) - sqrt(d1)) * 0.5);
}
`;
const SQUEEZE_GLSL = /* glsl */`
void squeeze(inout vec4 clip) {   // the hills lie further off than the camera can see: only their depth is changed, not where they are in the picture
  float d = clip.w; if (d > ${NEARLY}.0) { float e = ${NEARLY}.0 + ${SQUEEZE - NEARLY}.0 * (1.0 - exp(-(d - ${NEARLY}.0) / 12000.0)); clip.z = (projectionMatrix[2][2] * -e + projectionMatrix[3][2]) / e * d; }
}
`;
const LIGHT_GLSL = /* glsl */`
uniform float uSunI; uniform vec3 uSkyAmb;
// far hills are blue, not white: the air between scatters blue light first. Towards the sun it stays bright
vec3 farAir(vec3 col, vec3 w, float clear) {
  vec3 rd; float dist, t = aerialAmount(w, rd, dist); t = 1.0 - (1.0 - t) * exp(-max(dist - 2500.0, 0.0) / 30000.0); t *= 1.0 - uHaze * mix(0.20, 0.05, smoothstep(2500.0, 15000.0, dist));   /* (in golden haze a trace of every ridge stays) */ t *= clear; vec3 fc = skyLUT(rd); float fl = dot(fc, vec3(0.2126, 0.7152, 0.0722)); fc *= min(1.0, 1.3 / max(fl, 1e-4));
  float at = dot(normalize(rd.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), blue = (1.0 - t) * smoothstep(1500.0, 7000.0, dist) * (1.0 - 0.65 * smoothstep(0.2, 1.0, at)) * (1.0 - uGrey) * (1.0 - 0.7 * uHaze);
  col *= mix(vec3(1.0), mix(vec3(0.80, 0.90, 1.08), vec3(1.0, 0.95, 0.88), uHaze), clamp(t * 1.6, 0.0, 1.0)); return mix(col, fc * mix(vec3(1.0), vec3(0.52, 0.72, 1.05), blue), t);
}
vec3 landLight(vec3 alb, vec3 n, vec3 w, float wrap) {
  float c = dot(n, uSunDir), sun = max(mix(c, (c + 0.5) / 1.5, wrap), 0.0);
  return alb * (uSunColor * uSunI * 0.3183 * sun * cloudSun(w) + uSkyAmb * (0.62 + 0.38 * n.y));
}
`;

const FACING = 0.95;                                      // which way the wind turbines look
const LAND_VERT = /* glsl */`
attribute vec2 aLand; varying vec3 vW; varying vec3 vN; varying vec2 vLand;
${SQUEEZE_GLSL}
void main() { vW = position; vN = normal; vLand = aLand; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); squeeze(gl_Position); }`;
const LAND_FRAG = /* glsl */`
#include <common>
uniform sampler2D uNoise; varying vec3 vW; varying vec3 vN; varying vec2 vLand;
${FINE_GLSL} ${AERIAL_GLSL} ${GRID_GLSL} ${LIGHT_GLSL} ${LAND_GLSL}
void main() {
  vec2 p = vW.xz; vec3 N = normalize(vN); float px = max(length(dFdx(p)), length(dFdy(p))), big = texture2D(uNoise, p / 2900.0).r, mid = texture2D(uNoise, p / 760.0).g, fine = texture2D(uNoise, p / 210.0).b;
  // fields: pasture, hay, corn, now and then a ploughed one, with hedges between them
  vec3 v = voro(p / ${FIELD}.0); float h = h12(v.xy), k = 1.0 - 0.62 * smoothstep(${(FIELD * 0.15).toFixed(1)}, ${(FIELD * 1.2).toFixed(1)}, px);
  vec3 mean = vec3(0.092, 0.112, 0.036), f = h < 0.55 ? mix(vec3(0.070, 0.106, 0.028), vec3(0.094, 0.126, 0.040), h * 1.8) : h < 0.80 ? mix(vec3(0.130, 0.130, 0.050), vec3(0.185, 0.155, 0.068), (h - 0.55) * 4.0) : h < 0.93 ? vec3(0.250, 0.195, 0.090) : vec3(0.112, 0.082, 0.052);
  f *= 0.86 + 0.28 * fine; vec3 alb = mix(mean, f, k);
  float hw = 7.0, e = v.z * ${FIELD}.0, hedge = (1.0 - smoothstep(hw * 0.4, hw * 0.4 + max(px * 0.6, 3.0), e)) * min(1.0, hw * 1.7 / max(px, 1.0)); alb = mix(alb, vec3(0.026, 0.040, 0.012), hedge * 0.86);
  // woods on the steeper ground
  float wood = smoothstep(0.555, 0.60, big * 0.62 + mid * 0.38 + smoothstep(0.985, 0.90, N.y) * 0.16) * (1.0 - vLand.x); vec3 crown = vec3(0.034, 0.054, 0.015) * (0.60 + 0.80 * mix(0.5, texture2D(uNoise, p / 57.0).b, 1.0 - 0.6 * smoothstep(5.0, 40.0, px)));
  alb = mix(alb, crown, wood);
  // the high moors: heather and bleached grass
  vec3 moor = mix(vec3(0.074, 0.062, 0.036), vec3(0.128, 0.108, 0.052), smoothstep(0.35, 0.65, mid)); moor = mix(moor, vec3(0.066, 0.046, 0.044), smoothstep(0.55, 0.70, fine * 0.5 + big * 0.5)); alb = mix(alb, moor, vLand.y);
  // towns: roofs, walls and gardens, no more than a grain
  if (vLand.x > 0.02) {
    vec2 c = floor(p / 13.0); float r = h12(c), g = h12(c + 41.0), t = smoothstep(0.42, 0.58, vLand.x + (mid - 0.5) * 0.7 + (fine - 0.5) * 0.3), sharp = 1.0 - smoothstep(6.0, 60.0, px);
    vec3 roof = r < 0.34 ? vec3(0.066, 0.070, 0.082) : r < 0.50 ? vec3(0.150, 0.066, 0.042) : r < 0.60 ? vec3(0.210, 0.175, 0.120) : r < 0.64 ? vec3(0.42, 0.41, 0.38) : vec3(0.045, 0.068, 0.022);
    float park = smoothstep(0.50, 0.66, mid * 0.5 + texture2D(uNoise, p / 390.0).g * 0.5); alb = mix(alb, mix(mix(vec3(0.096, 0.094, 0.062), vec3(0.052, 0.078, 0.026), park) * (0.7 + 0.6 * fine), mix(roof, vec3(0.045, 0.070, 0.022), park * 0.7) * (0.8 + 0.4 * g), sharp * 0.80 + 0.10), t * 0.92);
  }
  vec3 col = landLight(alb, N, vW, 0.35 + 0.4 * wood);
  // against the light grass and leaves shine a little
  { vec3 rd = normalize(vW - cameraPosition); float t = dot(normalize(rd.xz), normalize(uSunDir.xz)); col += alb * vec3(1.2, 1.1, 0.5) * uSunColor * uSunI * 0.3183 * 0.16 * smoothstep(0.1, 1.0, t) * (1.0 - vLand.x) * cloudSun(vW); }
  gl_FragColor = vec4(farAir(col, vW, 1.0), 0.4);
}`;

// ---- things that stand on it: a plain box with a roof, one drawing for every house and tower
const HOUSE_VERT = /* glsl */`
attribute vec4 iH; attribute vec4 iS; attribute vec4 iC; attribute float aRoof; uniform float uPix;
varying vec3 vW; varying vec3 vN; varying vec4 vC; varying vec3 vP; varying float vRoof; varying vec3 vS;
${SQUEEZE_GLSL}
void main() {
  float c = cos(iH.w), s = sin(iH.w); vec3 q = vec3(position.x * iS.x, position.y > 1.5 ? iS.y + iS.w : position.y * iS.y, position.z * iS.z), n = normal; if (aRoof > 0.5 && abs(n.z) > 0.1) n = normalize(vec3(0.0, iS.z * 0.5, sign(n.z) * iS.w + 1e-4 * sign(n.z)));
  vP = q; vS = iS.xyz; vRoof = aRoof; vC = iC; vW = iH.xyz + vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s); vN = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); squeeze(gl_Position);
}`;
const HOUSE_FRAG = /* glsl */`
#include <common>
varying vec3 vW; varying vec3 vN; varying vec4 vC; varying vec3 vP; varying float vRoof; varying vec3 vS;
${FINE_GLSL} ${AERIAL_GLSL} ${GRID_GLSL} ${LIGHT_GLSL} ${LAND_GLSL}
void main() {
  vec3 n = normalize(vN), alb = vC.rgb; bool side = abs(n.y) < 0.3;
  if (vRoof > 0.5) alb = vC.w > 1.5 ? vec3(0.12, 0.12, 0.125) : fract(vC.w * 7.3) < 0.64 ? vec3(0.062, 0.066, 0.078) : vec3(0.135, 0.062, 0.042);
  else if (side) {   // windows, as long as they can be made out
    float u = abs(vP.x) > vS.x * 0.499 ? vP.z : vP.x; vec2 g = vec2(u, vP.y) / (vC.w > 1.5 ? vec2(3.4, 3.5) : vec2(3.1, 2.75)), f = fract(g), w = fwidth(g); float l = max(w.x, w.y), m = smoothstep(0.24, 0.24 + w.x + 0.02, f.x) * smoothstep(0.76, 0.76 - w.x - 0.02, f.x) * smoothstep(0.30, 0.30 + w.y + 0.02, f.y) * smoothstep(0.80, 0.80 - w.y - 0.02, f.y);
    float r = h12(floor(g) + floor(vC.w * 91.0)); vec3 glass = mix(vec3(0.030, 0.036, 0.046), vec3(0.20, 0.24, 0.30), vC.w > 1.5 ? 0.25 + 0.5 * r : 0.2 * r); alb = mix(alb, glass, mix(m, 0.26, smoothstep(0.35, 0.9, l)) * 0.9);
  }
  gl_FragColor = vec4(farAir(landLight(alb, n, vW, 0.0), vW, 0.94), 1.0);
}`;
// towers, masts and sails: never thinner than the finest line the picture can show, so they do not flicker
const MARK_VERT = /* glsl */`
attribute vec4 aAxis; attribute vec4 aSpin; attribute vec3 color; uniform float uPix; uniform float uTime; varying vec3 vW; varying vec3 vN; varying vec4 vC;
${SQUEEZE_GLSL}
void main() {
  vec3 p = position, n = normal, ax = aAxis.xyz;
  if (aSpin.w > 0.0) {   // the sails of a wind turbine turn about its hub, all of them facing the same wind
    float a = uTime * aSpin.w, c = cos(a), s = sin(a); vec3 r = vec3(${Math.cos(FACING).toFixed(5)}, 0.0, ${(-Math.sin(FACING)).toFixed(5)}), d = p - aSpin.xyz, e = ax - aSpin.xyz; vec2 q = vec2(dot(d, r), d.y), k = vec2(dot(e, r), e.y);
    p = aSpin.xyz + r * (q.x * c - q.y * s) + vec3(0.0, q.x * s + q.y * c, 0.0); ax = aSpin.xyz + r * (k.x * c - k.y * s) + vec3(0.0, k.x * s + k.y * c, 0.0);
  }
  vec3 o = p - ax; float l = length(o), least = distance(p, cameraPosition) * uPix * 0.62, thin = 1.0;
  if (l > 1e-3 && l < least) { p = ax + o / l * least; thin = clamp(l / least * 1.6 + 0.12, 0.0, 1.0); }
  vW = p; vN = n; vC = vec4(color, thin); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); squeeze(gl_Position);
}`;
const MARK_FRAG = /* glsl */`
#include <common>
varying vec3 vW; varying vec3 vN; varying vec4 vC;
${AERIAL_GLSL} ${GRID_GLSL} ${LIGHT_GLSL}
void main() { gl_FragColor = vec4(farAir(landLight(vC.rgb, normalize(vN), vW, 0.2), vW, 0.80), vC.a); }`;

let grid = null;
async function heights() {
  if (grid) return grid; const d = await gunzip(b64ToBytes(farB64)), g = new Uint8Array(FN * FN);
  for (let r = 0; r < FN; r++) for (let c = 0; c < FN; c++) { const k = r * FN + c; g[k] = (c ? g[k - 1] : r ? g[k - FN] : 0) + d[k]; }
  return (grid = g);
}

export async function createFarLand({ hf, meta, scene, cfg, trees, sunDir, slicer }) {
  const t0 = performance.now(), g = await heights(), low = cfg.tier === 'low', high = cfg.tier === 'high' && !cfg.mobile, E0 = meta.E0, N0 = meta.N0, cx = hf.x0 + hf.width / 2, cz = hf.z0 + hf.depth / 2, hx = hf.width / 2, hz = hf.depth / 2, group = new THREE.Group(); group.name = 'far land';
  // smooth height between the readings (metres above the sea, less what the curve of the earth hides)
  const wv = [0, 0, 0, 0], wu = [0, 0, 0, 0], cub = (t, w) => { const t2 = t * t, t3 = t2 * t; w[0] = -0.5 * t + t2 - 0.5 * t3; w[1] = 1 - 2.5 * t2 + 1.5 * t3; w[2] = 0.5 * t + 2 * t2 - 1.5 * t3; w[3] = -0.5 * t2 + 0.5 * t3; };
  const land = (x, z) => {
    const fx = clamp((E0 + x - FE0) / FSTEP, 1, FN - 3), fy = clamp((FN1 - N0 + z) / FSTEP, 1, FN - 3), i = Math.floor(fx), j = Math.floor(fy); cub(fx - i, wu); cub(fy - j, wv); let s = 0;
    for (let b = 0; b < 4; b++) { const q = (j - 1 + b) * FN + i - 1; s += wv[b] * (wu[0] * g[q] + wu[1] * g[q + 1] + wu[2] * g[q + 2] + wu[3] * g[q + 3]); }
    const d2 = (x - cx) ** 2 + (z - cz) ** 2; s *= UNIT; return s + (s - 70) * 0.5 * sstep(3500, 11000, Math.sqrt(d2)) - d2 / 1.487e7;   // (far relief is raised a little: through a lens it looks flatter than to the eye)
  };
  // how far outside the map a place is, in metres, and the height there: it starts at the height of the map's edge
  const edge = (dx, dz) => Math.min(hx / Math.max(Math.abs(dx), 1e-6), hz / Math.max(Math.abs(dz), 1e-6)), seam = new Map();
  const step = (a) => { const k = Math.round(a / 6.2831853 * 2048), q = seam.get(k); if (q !== undefined) return q; const t = k / 2048 * 6.2831853, dx = Math.cos(t), dz = Math.sin(t), r = edge(dx, dz) * 0.9995, x = cx + dx * r, z = cz + dz * r, v = hf.sample(x, z) - land(x, z); seam.set(k, v); return v; };
  const H = (x, z) => {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1, out = d - edge(dx / d, dz / d), b = 1 - sstep(0, 1300, out); let h = land(x, z);
    if (b > 0) { let a = Math.atan2(dz, dx); if (a < 0) a += 6.2831853; const f = a / 6.2831853 * 2048, i = Math.floor(f); h += lerp(step(i / 2048 * 6.2831853), step((i + 1) / 2048 * 6.2831853), f - i) * b; }
    const e = sstep(150, 900, out); if (e > 0) h += e * ((nz(1, x / 640, z / 640) - 0.5) * 11 + (nz(2, x / 300, z / 300) - 0.5) * 7);
    return h;
  };
  const town = (x, z) => { const e = (E0 + x) / 1000, n = (N0 - z) / 1000; let t = 0; for (const [a, b, r] of TOWNS) { const d2 = (e - a) ** 2 + (n - b) ** 2; if (d2 < r * r * 1.7) t = Math.max(t, 1.12 - Math.sqrt(d2) / r * 0.62); } return clamp(t, 0, 1); };
  const wooded = (x, z, ny) => sstep(0.555, 0.60, nz(0, x / 2900, z / 2900) * 0.62 + nz(1, x / 760, z / 760) * 0.38 + sstep(0.985, 0.90, ny) * 0.16);

  // ---- the ground: a ring that starts at the edge of the map and grows coarser as it goes out
  const around = low ? 360 : high ? 1080 : 720, rings = low ? 46 : high ? 104 : 74, sectors = 12, rMax = 31000 / Math.min(hx, hz), ang = Array.from({ length: around }, (_, i) => i / around * Math.PI * 2);
  for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { let t = Math.atan2(b * hz, a * hx); if (t < 0) t += Math.PI * 2; let bi = 0; for (let i = 1; i < around; i++) if (Math.abs(ang[i] - t) < Math.abs(ang[bi] - t)) bi = i; ang[bi] = t; }
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: LAND_VERT, fragmentShader: LAND_FRAG }), per = around / sectors, V = (rings + 1), meshes = [];
  for (let s = 0; s < sectors; s++) {
    const n = (per + 1) * V, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), lnd = new Float32Array(n * 2), idx = [];
    for (let i = 0; i <= per; i++) {
      const a = ang[(s * per + i) % around], dx = Math.cos(a), dz = Math.sin(a), r0 = edge(dx, dz);
      for (let j = 0; j < V; j++) {
        const t = j === 0 ? 0.992 : Math.pow(rMax, (j - 1) / (rings - 1)), x = cx + dx * r0 * t, z = cz + dz * r0 * t, k = i * V + j, y = H(x, z), q = Math.max(45, r0 * t * 0.018), nx = H(x - q, z) - H(x + q, z), nzz = H(x, z - q) - H(x, z + q), l = Math.hypot(nx, 2 * q, nzz);
        pos[k * 3] = x; pos[k * 3 + 1] = j === 0 ? hf.sample(x, z) - 5 : j === 1 ? y - 0.25 : y; pos[k * 3 + 2] = z; nor[k * 3] = nx / l; nor[k * 3 + 1] = 2 * q / l; nor[k * 3 + 2] = nzz / l; lnd[k * 2] = town(x, z); lnd[k * 2 + 1] = sstep(330, 430, y + (nz(1, x / 1900, z / 1900) - 0.5) * 160);
        if (i < per && j < rings) idx.push(k, k + V, k + 1, k + 1, k + V, k + V + 1);
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('aLand', new THREE.BufferAttribute(lnd, 2)); geo.setIndex(idx); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 3; m.matrixAutoUpdate = false; m.name = 'hills'; meshes.push(m); group.add(m); if (slicer) await slicer.tick();
  }

  // ---- trees: along the hedges, in the woods and in the gardens of the towns, thinning out with the distance
  const R = rng(4711), nTrees = low ? 2600 : high ? 15000 : 8000, rows = new Float32Array(nTrees * 16); let nt = 0;
  const spot = (reach, bend) => { const a = R() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), r = edge(dx, dz) + 6 + reach * Math.pow(R(), bend); return [cx + dx * r, cz + dz * r, r]; }, L = Math.hypot(sunDir.x, sunDir.z);
  const plant = (x, z, h, wide, group2) => {
    const hu = R(), kind = h < 7 ? (hu < 0.8 ? 'thorn' : 'sycamore') : hu < 0.05 + 0.08 * group2 ? 'conifer' : hu < 0.38 ? 'oak' : hu < 0.60 ? 'sycamore' : hu < 0.80 ? 'ash' : hu < 0.92 ? 'beech' : 'birch', vs = VAR_OF[kind], v = vs[Math.floor(R() * vs.length)], K = KIND_BASE[v], r = Math.min(h * (kind === 'conifer' ? 0.27 : kind === 'birch' ? 0.36 : wide), h * 0.8);
    const dk = 0.78 + 0.34 * R(), q = Math.floor(R() * 3.999), sr = r / K.R, sh = h / K.H; rows.set([x, H(x, z) - 0.4, z, q * Math.PI / 2 + (R() - 0.5) * 0.9, sr, sh, 1, 0, (0.90 + 0.15 * R()) * dk, (0.94 + 0.12 * R()) * dk, (0.88 + 0.24 * R()) * dk, q, group2 ? H(x, z) + h * 0.35 : -1e3, R(), v, 0], nt++ * 16);
  };
  for (let tries = 0; nt < nTrees && tries < nTrees * 9; tries++) {
    const [x, z, r] = spot(4000, 1.65); if ((tries & 1023) === 0 && slicer) await slicer.tick(); if (r > NEARLY - 300) continue; const t = town(x, z), q = 40, ny = 2 * q / Math.hypot(H(x - q, z) - H(x + q, z), 2 * q, H(x, z - q) - H(x, z + q)), far = sstep(1200, 3800, r - Math.min(hx, hz)), w = wooded(x, z, ny) * (1 - t);
    if (w > 0.5) { plant(x, z, (12 + 9 * R()) * (1 + 0.35 * far), 0.44 + 0.10 * R(), 1); continue; }
    if (t > 0.45) { if (R() < 0.42) plant(x, z, 6 + 8 * R(), 0.42 + 0.08 * R(), 0); continue; }
    // the nearest hedge: halfway between the two nearest middles of fields
    const px = x / FIELD, pz = z / FIELD, ix = Math.floor(px), iz = Math.floor(pz); let d1 = 9, d2 = 9, a = null, b = null; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const o = h22(ix + i, iz + j), sx = ix + i + o[0] * 0.8 + 0.1, sz = iz + j + o[1] * 0.8 + 0.1, d = (sx - px) ** 2 + (sz - pz) ** 2; if (d < d1) { d2 = d1; b = a; d1 = d; a = [sx, sz]; } else if (d < d2) { d2 = d; b = [sx, sz]; } }
    if (!a || !b) continue; const ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1, off = ((px - (a[0] + b[0]) / 2) * ex + (pz - (a[1] + b[1]) / 2) * ez) / el, bare = fract(Math.sin(a[0] * 12.9 + b[0] * 78.2 + (a[1] + b[1]) * 37.7) * 4375.5); if (bare < 0.25 && R() < 0.8) continue;
    const tx = (px - ex / el * off) * FIELD, tz = (pz - ez / el * off) * FIELD; plant(tx + (R() - 0.5) * 4, tz + (R() - 0.5) * 4, R() < 0.45 ? 3.5 + 3.5 * R() : (8 + 8 * R()) * (1 + 0.25 * far), 0.42 + 0.10 * R(), 0);
  }
  {
    const geo = new THREE.InstancedBufferGeometry(), src = trees.farMaterial, b = new THREE.InstancedInterleavedBuffer(rows.subarray(0, nt * 16), 16); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0], 3)); geo.setAttribute('aRow', new THREE.Float32BufferAttribute([0, 0, 1, 1, 2, 2], 1)); geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); geo.instanceCount = nt; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: src.uniforms, vertexShader: src.vertexShader.replace('texture2D(uShadowBake, gridUV(iA.xz)).r', '1.0'), fragmentShader: src.fragmentShader, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 2; m.name = 'far hedges and woods'; group.add(m);
  }

  // ---- houses at the edge of the map and towers further off
  const uPix = { value: 0.002 }, box = houseShape(), H4 = [], S4 = [], C4 = [], WALLS = [[0.185, 0.080, 0.052], [0.165, 0.072, 0.048], [0.205, 0.160, 0.100], [0.150, 0.118, 0.078], [0.42, 0.39, 0.33], [0.30, 0.27, 0.22]];
  const house = (x, z, yaw, l, eave, deep, rise, c, kind) => { H4.push(x, H(x, z) - 0.6, z, yaw); S4.push(l, eave, deep, rise); C4.push(c[0], c[1], c[2], kind); };
  const nRows = low ? 0 : high ? 1100 : 420; for (let i = 0, made = 0; i < nRows * 8 && made < nRows; i++) {
    const [x, z] = spot(1700, 1.5), t = town(x, z); if (t < 0.5 || R() > t) continue; made++; const c = h22(Math.floor(x / 420), Math.floor(z / 420)), yaw = c[0] * Math.PI + (R() < 0.35 ? Math.PI / 2 : 0), n = R() < 0.5 ? 3 + Math.floor(R() * 7) : 1 + Math.floor(R() * 2), l = 5 + 2.5 * R(), w = WALLS[Math.floor((c[1] * 0.7 + R() * 0.3) * 6)], roof = R() * 0.9;
    for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * (n > 2 ? l : l + 6); house(x + Math.cos(yaw) * o, z - Math.sin(yaw) * o, yaw, n > 2 ? l : l + 3, 5.4, 7.6 + R(), 2.7, w, roof); }
  }
  const at = (e, n) => [e - E0, N0 - n], shown = (x, z) => { const d = Math.hypot(x - cx, z - cz); return Math.abs(x - cx) > hx + 8 || Math.abs(z - cz) > hz + 8 ? d : 0; };
  {   // the middle of Leeds: a few dozen towers standing over the roofs
    const T = [[429.55, 433.05, 112, 26], [429.90, 434.35, 116, 24], [429.75, 434.45, 103, 22], [429.35, 433.55, 82, 30], [430.35, 433.20, 74, 28], [430.85, 433.30, 60, 26], [429.10, 433.30, 68, 24], [430.20, 432.80, 58, 34], [430.05, 434.00, 77, 20], [429.62, 433.72, 64, 30], [430.60, 434.10, 52, 34], [431.10, 433.05, 47, 28], [428.85, 433.75, 50, 30], [429.30, 434.60, 55, 40]], r = rng(99);
    for (let i = 0; i < 46; i++) T.push([430 + (r() - 0.5) * 2.7, 433.6 + (r() - 0.5) * 2.0, 20 + 30 * r() * r(), 22 + 26 * r()]);
    for (const [e, n, h, w] of T) { const [x, z] = at(e * 1000, n * 1000); if (!shown(x, z)) continue; const k = r(), c = k < 0.34 ? [0.42, 0.42, 0.40] : k < 0.56 ? [0.20, 0.25, 0.30] : k < 0.78 ? [0.24, 0.12, 0.08] : [0.30, 0.27, 0.22]; house(x, z, 0.35 + r() * 0.2 + (r() < 0.5 ? Math.PI / 2 : 0), w * (1 + 0.6 * r()), h, w, 0, c, 2 + r()); if (h > 58) house(x, z, 0.35, w * 0.5, h + 5, w * 0.45, 0, c, 2 + r()); }
  }
  const count = H4.length / 4; if (count) {
    const geo = new THREE.InstancedBufferGeometry(); for (const k in box.attributes) geo.setAttribute(k, box.attributes[k]); geo.setIndex(box.index); geo.setAttribute('iH', new THREE.InstancedBufferAttribute(new Float32Array(H4), 4)); geo.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(S4), 4)); geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C4), 4)); geo.instanceCount = count;
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...U, uPix }, vertexShader: HOUSE_VERT, fragmentShader: HOUSE_FRAG })); m.frustumCulled = false; m.renderOrder = 2; m.name = 'far houses'; group.add(m);
  }

  // ---- what you know your way by
  const M = new Marks(), stone = [0.17, 0.135, 0.088], white = [0.62, 0.62, 0.60], put = (e, n, fn) => { const [x, z] = at(e, n); if (shown(x, z) > 0) fn(x, H(x, z), z); };
  put(422245, 412910, (x, y, z) => {   // the Emley Moor mast: a tall, finely tapering concrete tower with a steel mast on top (drawn a little larger than it is, as one remembers it)
    const q = 1.3, P = [[0, 12.2], [8, 11.5], [25, 10.3], [50, 8.8], [80, 7.4], [115, 6.2], [155, 5.2], [200, 4.3], [245, 3.6], [262, 3.4], [263, 4.2], [270, 4.2], [271, 3.3], [274, 3.2]].map((v) => [v[0] * q, v[1] * q]), dark = [0.17, 0.165, 0.155]; M.turned(x, y - 2, z, P, 14, dark); M.turned(x, y + 272 * q, z, [[0, 2.1], [38, 1.9], [39, 1.1], [57, 0.8], [58, 0]].map((v) => [v[0] * q, v[1] * q]), 6, dark);
  });
  put(433335, 420840, (x, y, z) => { M.block(x, y - 1, z, 13, 32, 13, stone, 0.3); M.turned(x, y + 30, z, [[0, 6.6], [2, 5.7], [44, 0.35], [46, 0]], 8, stone); M.block(x + 26, y - 1, z - 6, 44, 17, 22, stone, 0.3); });   // the cathedral at Wakefield
  put(433100, 420900, (x, y, z) => { M.block(x, y - 1, z, 9, 46, 9, stone, 0.2); M.turned(x, y + 45, z, [[0, 5], [3, 4.6], [8, 1.6], [13, 0.2]], 8, [0.12, 0.13, 0.13]); });                                                       // and the clock tower of its town hall
  for (const [e, n, h] of [[424300, 421400, 46], [425050, 422150, 38], [423500, 423900, 42], [424800, 424500, 35], [422100, 420500, 40], [426700, 421200, 34], [415100, 416100, 52], [413900, 417300, 44], [417900, 424600, 38], [434300, 419600, 32], [436900, 428900, 40], [438000, 425300, 45]]) put(e, n, (x, y, z) => { M.turned(x, y - 1, z, [[0, 2.7], [h * 0.92, 1.75], [h * 0.93, 2.1], [h, 2.05]], 8, [0.17, 0.080, 0.055]); M.block(x + 24, y - 1, z + 8, 58, 17, 20, stone, e * 0.37); });
  for (const [e, n] of [[426100, 416300], [424450, 413050], [428050, 420600], [431100, 415300], [430900, 425300], [437200, 427600], [434850, 430300], [427100, 429400], [438900, 421300], [422900, 418100]]) put(e, n, (x, y, z) => { M.block(x, y - 1, z, 7, 19, 7, stone, 0.4); M.turned(x, y + 17, z, [[0, 3.5], [1, 3], [17, 0.2]], 8, stone); M.block(x + 14, y - 1, z, 24, 9, 10, stone, 0.4); });
  // wind turbines: five near Garforth, a row on the moor edge in the south
  { const r = rng(5), T = [[443600, 435300, 80, 46], [444050, 435650, 80, 46], [444500, 435250, 80, 46], [444150, 434850, 80, 46], [444850, 435800, 80, 46]]; for (let i = 0; i < 9; i++) T.push([421700 + i * 210, 402300 + (i % 2) * 260 - i * 40, 36, 19]);
    for (const [e, n, h, b] of T) put(e, n, (x, y, z) => { M.turned(x, y - 1, z, [[0, b * 0.045], [h, b * 0.025]], 6, white); M.sails(x, y + h, z, b, (b > 30 ? 1.15 : 2.0) * (0.92 + 0.16 * r()), r() * 6.28, white); }); }
  const marks = new THREE.Mesh(M.done(), new THREE.ShaderMaterial({ uniforms: { ...U, uPix }, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, transparent: true, depthWrite: true })); marks.frustumCulled = false; marks.renderOrder = 4; marks.name = 'landmarks'; group.add(marks);
  scene.add(group); console.info('far land', Math.round(performance.now() - t0), 'ms', nt, 'trees', count, 'houses');
  return { group, trees: nt, houses: count, height: H, land, update(camera, tall) { uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(200, tall); } };
}

function houseShape() {
  const p = [], n = [], r = [], ix = []; const quad = (a, b, c, d, N, roof) => { const k = p.length / 3; for (const v of [a, b, c, d]) { p.push(...v); n.push(...N); r.push(roof); } ix.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], [0, 0, 1], 0); quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5], [0, 0, -1], 0); quad([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5], [1, 0, 0], 0); quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.5], [-0.5, 1, -0.5], [-1, 0, 0], 0);
  for (const s of [1, -1]) { const k = p.length / 3; for (const v of [[0.5 * s, 1, 0.5], [0.5 * s, 1, -0.5], [0.5 * s, 2, 0]]) { p.push(...v); n.push(s, 0, 0); r.push(0); } ix.push(...(s > 0 ? [k, k + 1, k + 2] : [k, k + 2, k + 1])); }
  quad([-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 2, 0], [-0.5, 2, 0], [0, 0.5, 1], 1); quad([0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 2, 0], [0.5, 2, 0], [0, 0.5, -1], 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aRoof', new THREE.Float32BufferAttribute(r, 1)); g.setIndex(ix); return g;
}

class Marks {
  constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.s = []; this.i = []; }
  v(x, y, z, nx, ny, nz2, c, ax, ay, az, sp = [0, 0, 0, 0]) { this.p.push(x, y, z); this.n.push(nx, ny, nz2); this.c.push(...c); this.a.push(ax, ay, az, 0); this.s.push(...sp); return this.p.length / 3 - 1; }
  turned(x, y, z, prof, sides, c) { let last = null; for (let k = 0; k < prof.length; k++) { const [h, r] = prof[k], q = prof[Math.min(k + 1, prof.length - 1)], o = prof[Math.max(k - 1, 0)], sl = -(q[1] - o[1]) / Math.max(q[0] - o[0], 1e-3), l = Math.hypot(1, sl), row = []; for (let i = 0; i <= sides; i++) { const a = i / sides * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a); row.push(this.v(x + cs * r, y + h, z + sn * r, cs / l, sl / l, sn / l, c, x, y + h, z)); } if (last) for (let i = 0; i < sides; i++) this.i.push(last[i], row[i], last[i + 1], last[i + 1], row[i], row[i + 1]); last = row; } }
  block(x, y, z, w, h, d, c, yaw) { const cs = Math.cos(yaw), sn = Math.sin(yaw), P = (a, b, e) => [x + (a * cs + e * sn), y + b, z + (e * cs - a * sn)], F = (q, nx, ny, nz2) => { const N = [nx * cs + nz2 * sn, ny, nz2 * cs - nx * sn], k = q.map((v) => { const g = P(...v); return this.v(...g, ...N, c, ...g); }); this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); }; const X = w / 2, Z = d / 2;
    F([[-X, 0, Z], [X, 0, Z], [X, h, Z], [-X, h, Z]], 0, 0, 1); F([[X, 0, -Z], [-X, 0, -Z], [-X, h, -Z], [X, h, -Z]], 0, 0, -1); F([[X, 0, Z], [X, 0, -Z], [X, h, -Z], [X, h, Z]], 1, 0, 0); F([[-X, 0, -Z], [-X, 0, Z], [-X, h, Z], [-X, h, -Z]], -1, 0, 0); F([[-X, h, Z], [X, h, Z], [X, h, -Z], [-X, h, -Z]], 0, 1, 0); }
  // three sails turning about a hub; the middle line of each is kept, so that it can be drawn wide enough
  sails(x, y, z, len, speed, turn, c) { const rx = Math.cos(FACING), rz = -Math.sin(FACING), sp = [x, y, z, speed]; for (let k = 0; k < 3; k++) { const a = turn + k * 2.0944, ux = Math.cos(a), uy = Math.sin(a), q = []; for (const [t, w] of [[0.02, 0.027], [0.22, 0.045], [1, 0.012]]) for (const s of [-1, 1]) { const mu = ux * len * t, mv = uy * len * t, u = mu - uy * w * len * s, v = mv + ux * w * len * s; q.push(this.v(x + rx * u, y + v, z + rz * u, Math.sin(FACING), 0.25, Math.cos(FACING), c, x + rx * mu, y + mv, z + rz * mu, sp)); } this.i.push(q[0], q[1], q[2], q[2], q[1], q[3], q[2], q[3], q[4], q[4], q[3], q[5], q[0], q[2], q[1], q[2], q[3], q[1], q[2], q[4], q[3], q[4], q[5], q[3]); } }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aAxis', new THREE.Float32BufferAttribute(this.a, 4)); g.setAttribute('aSpin', new THREE.Float32BufferAttribute(this.s, 4)); g.setIndex(this.i); return g; }
}
