import * as THREE from 'three';
import { U } from './shared.js';
import { hash2, SegmentIndex } from './heightfield.js';
import { STRIP } from './gardens.js';
import { hdStack, flatStack } from '../render/hd.js';

// =====================================================================================
// The ground: what the terrain, the blades of grass and the trodden trail have in common.
//
//  - photographs of mud, limestone path, worn grass, fallen leaves and paving slabs (Poly Haven, CC0) and a square of turf grown blade by
//    blade, each with its height and its slopes (public/hd/ground_*.webp, packed four panels to a picture)
//  - one rule for the colour of grass at a place, so that blades, turf and trail always match
//  - a map of what grows in the 128 m round the camera: how far it is to the nearest edge, how tall, lawn or long grass,
//    how thick. It is worked out here from the real map data and moves along with the ride.
// =====================================================================================

const FILES = ['mud', 'path', 'worn', 'leaves', 'turf', 'flags', 'setts', 'tar', 'road'];
export const TURF_M = 128, TEX = 256;   // the map of what grows: 128 m across, two readings per metre
const HALF = TURF_M / 2;

// the mean colour of each of them
export const GROUND_MEAN = [[0.0942, 0.0739, 0.0486], [0.4683, 0.3781, 0.2670], [0.1593, 0.1198, 0.0498], [0.0722, 0.0472, 0.0189], [0.0817, 0.1070, 0.0338], [0.2125, 0.1998, 0.1669], [0.3030, 0.2762, 0.2320], [0.1138, 0.1138, 0.1138], [0.1338, 0.1338, 0.1338]];
export const GROUND = {
  uGCol: { value: flatStack(THREE.RGBAFormat, 4, FILES.length, GROUND_MEAN) }, uGSlope: { value: flatStack(THREE.RGFormat, 2, FILES.length) }, uGOn: { value: 0 },
  uTurf: { value: null }, uTurfC: { value: new THREE.Vector3(1e7, 1e7, HALF) },
  uBladeR: { value: 40 },   // how far out blades of grass stand on the turf
  uGFar: { value: 0.55 },   // the pictures are gone where one pixel covers more metres of ground than this
  uLandN: { value: null },  // which way the land faces (terrain.js)
};

// false when the pictures cannot be had: the ground is then drawn by code alone
export async function groundTextures(renderer, small) {
  const t = await hdStack(renderer, FILES.map((f) => 'ground_' + f), small); if (!t) return false;
  GROUND.uGCol.value = t.col; GROUND.uGSlope.value = t.slope; GROUND.uGOn.value = 1; return true;
}

// ---- the same soft noise the shaders read, for the map below
let ND = null, NS = 0;
export const nz = (ch, u, v) => {
  if (!ND) { ND = U.uNoise.value.image.data; NS = U.uNoise.value.image.width; }
  u = u * NS - 0.5; v = v * NS - 0.5; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, m = NS - 1, a = (j & m) * NS, b = ((j + 1) & m) * NS, p = i & m, q = (i + 1) & m;
  return ((ND[(a + p) * 4 + ch] * (1 - f) + ND[(a + q) * 4 + ch] * f) * (1 - g) + (ND[(b + p) * 4 + ch] * (1 - f) + ND[(b + q) * 4 + ch] * f) * g) / 255;
};
const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;

// The two rules that exist twice, here and in the shaders. Long grass: patches the mower leaves alone.
const meadow = (x, z, a) => sstep(a, a + 0.06, nz(0, x / 190, z / 190) * 0.55 + nz(1, x / 57, z / 57) * 0.45);
// The racing line on grass: where wheels have cut through to the mud. v: metres to the left of the middle; hw: half the width
const mudLine = (x, z, v, hw) => {
  const line = (nz(0, x / 61, z / 61) - 0.5) * hw * 0.9, w = 0.36 + 0.95 * nz(1, x / 29, z / 29) * (0.45 + 0.55 * nz(2, x / 13, z / 13));
  const q = (v - line) / w; return Math.exp(-q * q) * (0.48 + 0.52 * sstep(0.40, 0.60, nz(1, x / 71 + 0.3, z / 71)));
};

export const GROUND_GLSL = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uGCol; uniform sampler2DArray uGSlope; uniform float uGOn; uniform sampler2D uTurf; uniform vec3 uTurfC; uniform float uBladeR; uniform float uGFar;
const vec3 G_MUD = vec3(0.0942, 0.0739, 0.0486), G_PATH = vec3(0.4683, 0.3781, 0.2670), G_WORN = vec3(0.1593, 0.1198, 0.0498), G_LEAF = vec3(0.0722, 0.0472, 0.0189), G_FLAG = vec3(0.2125, 0.1998, 0.1669), G_TURF = vec3(0.0817, 0.1070, 0.0338), G_SETT = vec3(0.3030, 0.2762, 0.2320);
// colour and height (.a) of ground number l, one picture spanning s metres; slope: which way it faces
vec4 gPhoto(vec2 p, float l, float s, vec2 gx, vec2 gy, out vec2 slope) {
  slope = textureGrad(uGSlope, vec3(p / s, l), gx / s, gy / s).rg * 2.0 - 1.0039;
  return textureGrad(uGCol, vec3(p / s, l), gx / s, gy / s);
}
// how much of a ground picture shows: all of it near by, fading to its average colour where a pixel covers more ground. fw: metres to a pixel
float gFade(float fw) { return uGOn > 0.5 ? 1.0 - smoothstep(uGFar * 0.4, uGFar, fw) : 0.0; }
// the same laid twice, the second time turned and larger, so that it never shows as a pattern. k: which of the two, 0..1
vec4 gPhoto2(vec2 p, float l, float s, float k, vec2 gx, vec2 gy, out vec2 slope) {
  mat2 R = mat2(0.788, 0.616, -0.616, 0.788) * 0.77; vec2 s1, s2;
  vec4 a = gPhoto(p, l, s, gx, gy, s1), b = gPhoto(R * p + 3.7, l, s, R * gx, R * gy, s2);
  float m = smoothstep(0.36, 0.64, k + (b.a - a.a) * 0.3); slope = mix(s1, s2 * mat2(0.788, 0.616, -0.616, 0.788), m); return mix(a, b, m);
}
// Further off, and on a small screen, a pixel covers more ground than such a picture can show: it turns into one even colour. There the lumps and hollows of the mud
// picture, laid larger, take over, first a stride or two across and then many, so that grass, earth and fallen leaves never become a smooth sheet. A factor round 1; slope: as above
float gFar(vec2 p, float fw, vec2 gx, vec2 gy, out vec2 slope) {
  slope = vec2(0.0); float m = 1.0; if (uGOn < 0.5) return m; const mat2 T = mat2(0.602, 0.799, -0.799, 0.602), A = T * 0.137, B = mat2(-0.342, 0.940, -0.940, -0.342) * 0.031;
  float a = smoothstep(0.006, 0.040, fw) * (1.0 - smoothstep(1.0, 4.0, fw)), b = smoothstep(0.05, 0.30, fw) * (1.0 - smoothstep(6.0, 20.0, fw));
  if (a > 0.0) { vec2 q = A * p, qx = A * gx, qy = A * gy; m = mix(1.0, textureGrad(uGCol, vec3(q, 0.0), qx, qy).g / G_MUD.g, a * 0.50); slope = (textureGrad(uGSlope, vec3(q, 0.0), qx, qy).rg * 2.0 - 1.0039) * T * a * 0.55; }
  if (b > 0.0) m *= mix(1.0, textureGrad(uGCol, vec3(B * p, 0.0), B * gx, B * gy).g / G_MUD.g, b * 0.42);
  return m;
}
// what grows here: x metres to the nearest path, road or house; y height of the grass in metres; z 0 lawn .. 1 long grass; w how thick
vec4 turfAt(vec2 xz) { vec4 m = textureLod(uTurf, xz / ${TURF_M.toFixed(1)}, 0.0); return vec4(m.x * 5.0 - 1.0, m.y * m.y, m.z, m.w); }
float turfHere(vec2 xz) { vec2 d = abs(xz - uTurfC.xy); return 1.0 - smoothstep(uTurfC.z - 9.0, uTurfC.z - 3.0, max(d.x, d.y)); }
float meadow(vec2 xz, float a) { return smoothstep(a, a + 0.06, texture2D(uNoise, xz / 190.0).r * 0.55 + texture2D(uNoise, xz / 57.0).g * 0.45); }
float mudLine(vec2 xz, float v, float hw, out float line) {
  line = (texture2D(uNoise, xz / 61.0).r - 0.5) * hw * 0.9; float w = 0.36 + 0.95 * texture2D(uNoise, xz / 29.0).g * (0.45 + 0.55 * texture2D(uNoise, xz / 13.0).b);
  float q = (v - line) / w; return exp(-q * q) * (0.48 + 0.52 * smoothstep(0.40, 0.60, texture2D(uNoise, xz / 71.0 + vec2(0.3, 0.0)).g));
}
// The colour of the grass at a place: one rule for the ground, the blades and the trodden trail.
// a: noise at 260 m, b: at 41 m, c: at 7.3 m; rough: 0 lawn .. 1 long grass with straw in it
vec3 grassTone(vec4 a, vec4 b, vec4 c, float rough) {
  vec3 g = mix(vec3(0.047, 0.083, 0.0165), vec3(0.082, 0.116, 0.0260), b.g);
  g = mix(g, vec3(0.118, 0.124, 0.0350), smoothstep(0.50, 0.88, a.r) * 0.50);
  g = mix(g, vec3(0.036, 0.070, 0.0180), smoothstep(0.56, 0.84, c.b) * 0.45);
  g = mix(g, vec3(0.140, 0.126, 0.0520), smoothstep(0.64, 0.90, c.r) * 0.30);
  return mix(g, vec3(0.152, 0.140, 0.0680), rough * (0.20 + 0.32 * b.b));
}
// The turf at a place: colour, which way it faces, how high it stands (0..1). n1..n4: noise at 260, 41, 7.3 and 1.7 m;
// rough: 0 lawn .. 1 long grass; mown: how much of it is kept short by a mower; gx, gy: how the place changes from pixel to pixel
vec3 turfGround(vec2 p, vec4 n1, vec4 n2, vec4 n3, vec4 n4, float rough, float mown, vec2 gx, vec2 gy, out vec2 slope, out float hgt) {
  float fw = length(gx) + length(gy); vec3 g = grassTone(n1, n2, n3, rough);
  // the faint stripes a mower leaves, and a little greener
  float st = smoothstep(-0.35, 0.35, sin(dot(p, vec2(0.62, 0.785)) * 1.30 + n1.g * 2.0)); g *= mix(vec3(1.0), vec3(0.93, 1.0, 0.95) * (0.955 + 0.085 * st), mown * (1.0 - rough));
  slope = vec2(0.0); hgt = 0.5; float ph = gFade(fw); vec3 m = vec3(1.0);
  if (ph < 1.0) { float t1 = texture2D(uNoise, p / 1.93).a, t3 = texture2D(uNoise, p / 0.85 + 0.37).b, k = 1.0 - smoothstep(0.03, 0.4, fw); m = vec3(mix(1.0, 0.72 + 0.56 * t1, k) * mix(1.0, 0.86 + 0.28 * t3, k)); }
  if (ph > 0.0) { vec2 s; vec4 t = gPhoto2(p, 4.0, 2.0, n4.r * 0.6 + n3.a * 0.4, gx, gy, s); m = mix(m, t.rgb / G_TURF, ph); slope = s * 0.85 * ph; hgt = mix(0.5, t.a, ph); }
  vec2 far; g *= m * gFar(p, fw, gx, gy, far); slope += far;
  // clumps a stride or two across: what is left of the blades further off
  return g * mix(0.86 + 0.28 * n4.b, 1.0, smoothstep(0.10, 0.5, fw)) * (0.90 + 0.20 * n3.g);
}
// tarmac under and between the painted streets: marked by "long grass" where there is no room for any
float tarHere(vec4 here, float hk) { return hk * smoothstep(0.10, 0.32, here.z) * (1.0 - smoothstep(-0.08, 0.03, here.x)); }
// what the laid ground at a place is made of: the nearest of the four readings round it that is laid ground (halfway to a lawn a yard of setts must not look like concrete)
float laidCode(vec2 xz, float own) {
  vec2 p = xz * ${(TEX / TURF_M).toFixed(1)} - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)); float best = 0.0, c = own;
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); vec4 t = texelFetch(uTurf, (i + o) & ivec2(${TEX - 1}), 0); float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y); if (t.z > 0.9 && t.w < 0.03 && t.x < 0.204 && w > best) { best = w; c = t.y * t.y; } }
  return c;
}
// what the hard ground is made of: tarmac, or (in gardens) worn concrete or gravel, or (in the yards of the town) stone setts
vec3 hardHere(vec4 here, vec2 xz, vec4 n4, vec4 n3, float ph, vec2 gx, vec2 gy, out vec2 slope, out float rough) {
  slope = vec2(0.0); rough = 0.80; vec3 c = vec3(0.0562, 0.0553, 0.0525) * (0.92 + 0.16 * n4.a); if (here.y < 0.15) return c;
  if (here.y < 0.36) { rough = 0.9; return vec3(0.262, 0.250, 0.222) * (0.74 + 0.36 * n3.g + 0.18 * n4.a) * (1.0 - 0.35 * smoothstep(0.55, 0.8, n4.r * 0.5 + n3.b * 0.5)); }
  if (here.y > 0.62) {   // setts: rounded blocks of sandstone in rows, dark joints with a little moss in them
    float h = 0.55; c = vec3(1.0); rough = 0.90; if (ph > 0.0) { vec4 t = gPhoto(xz, 6.0, 2.0, gx, gy, slope); c = mix(c, t.rgb / G_SETT, ph); h = mix(h, t.a, ph); slope *= 1.1 * ph; }
    c *= vec3(0.150, 0.136, 0.114) * (0.80 + 0.40 * n3.g) * mix(0.50, 1.0, smoothstep(0.10, 0.45, h)); return mix(c, vec3(0.052, 0.070, 0.022), (1.0 - smoothstep(0.20, 0.42, h)) * smoothstep(0.42, 0.62, n3.b) * 0.7 * ph);
  }
  rough = 0.95; c = vec3(0.300, 0.268, 0.215); if (ph > 0.0) { vec4 t = gPhoto(xz, 1.0, 1.05, gx, gy, slope); c *= mix(vec3(1.0), t.rgb / G_PATH, ph); slope *= ph; } return c * (0.80 + 0.36 * n3.g);
}
// how much the blades that stand on the turf shade it (they end at uBladeR)
float bladeShade(vec4 here, float hk, float dist) { return hk * here.w * smoothstep(0.0, 0.10, here.y) * smoothstep(0.0, 0.10, here.x) * (1.0 - smoothstep(uBladeR * 0.35, uBladeR * 0.92, dist)) * mix(0.44, 0.80, here.z); }
// light on a stretch of standing grass seen as one surface: upright blades catch a low sun better than flat ground does, and
// against the light it shines through them
vec3 grassFar(vec3 alb, vec3 N, vec3 rd, vec3 sunDir) {
  float t = dot(normalize(rd.xz + 1e-5), normalize(sunDir.xz + 1e-5));
  vec3 thru = mix(vec3(1.55, 1.34, 0.62), vec3(1.34, 1.26, 0.92), smoothstep(0.92, 1.12, alb.r / max(alb.g, 1e-4)));   // (dry grass: paler)
  return mix(alb * (1.0 + 0.10 * max(-t, 0.0)), alb * thru, smoothstep(-0.3, 1.0, t) * 0.62) * (0.24 + 0.66 * max(dot(N, sunDir), 0.0));
}
`;

// ---------------------------------------------------------------- what grows round the camera
// land class -> height (m), 0 lawn .. 1 long grass, how thick, where meadow starts (0 = never)
const LAND = {
  0: [0.125, 0.12, 1.0, 0.56], 1: [0.14, 0.15, 1.0, 0.56], 2: [0.20, 0.60, 0.30, 0], 3: [0.088, 0.0, 0.95, 0], 6: [0.096, 0.0, 1.0, 0.605],
  7: [0.50, 1.0, 1.0, 0], 8: [0.14, 0.2, 0.7, 0], 9: [0.080, 0.0, 1.0, 0],
};
const XC_UP = 0.034, XC_H = 0.046;   // the painted trail lies this much above its own line (roads.js); how tall trodden grass stands on it
const BL = 8, NB = TEX / BL, BM = BL * TURF_M / TEX;   // filled in blocks of 8 x 8 readings (4 m)

// the land as it is drawn: two triangles to a square of the map (the same rule as groundAt in field.js)
export const landOf = (hf) => (x, z) => {
  const gx = Math.min(hf.cols - 1.001, Math.max(0, (x - hf.x0) / hf.res)), gz = Math.min(hf.rows - 1.001, Math.max(0, (z - hf.z0) / hf.res)), i = Math.floor(gx), j = Math.floor(gz), f = gx - i, g = gz - j, o = j * hf.cols + i;
  const a = hf.h[o], b = hf.h[o + 1], d = hf.h[o + hf.cols], e = hf.h[o + hf.cols + 1]; return f + g < 1 ? a + (b - a) * f + (d - a) * g : e + (d - e) * (1 - f) + (b - e) * (1 - g);
};

export function createTurfMap({ hf, lc, roadIdx, bIdx, features, trees, gardens, shore, feet, yard, corners }) {
  const data = new Uint8Array(TEX * TEX * 4), tex = new THREE.DataTexture(data, TEX, TEX, THREE.RGBAFormat, THREE.UnsignedByteType), R = TURF_M / TEX;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; GROUND.uTurf.value = tex;
  const slot = new Int32Array(NB * NB * 2).fill(-1e9), grows = new Uint8Array(NB * NB), wallIdx = new SegmentIndex(16);
  for (const w of features.walls || []) for (let i = 0; i + 1 < w.p.length; i++) { const a = w.p[i], b = w.p[i + 1]; if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 200) wallIdx.add(a[0], a[1], a[2], b[0], b[1], b[2], 0.3, w); }
  const q1 = { seg: null, d: 0, t: 0, y: 0 }, q2 = { ...q1 }, q3 = { ...q1 }, yo = { sd: 99 }, bn = { d: 0, ref: null }, cn = { d: 0, ref: null }, hard = (s) => s.ref.k !== 'xc', trail = (s) => s.ref.k === 'xc';
  const RURAL = (c) => c !== 4 && c !== 10 && c !== 5 && c !== 3 && c !== 6 && c !== 9;
  const land = landOf(hf);
  function fill(bx, bz) {
    const sx = ((bx % NB) + NB) % NB, sz = ((bz % NB) + NB) % NB, sl = sz * NB + sx; slot[sl * 2] = bx; slot[sl * 2 + 1] = bz; let any = 0;
    const near = []; if (trees) trees.each(bx * BM - 4, bz * BM - 4, (bx + 1) * BM + 4, (bz + 1) * BM + 4, (x, z, h, r, foot) => near.push([x, z, foot, h > 9]));
    const tall = []; if (trees) trees.each(bx * BM - 9, bz * BM - 9, (bx + 1) * BM + 9, (bz + 1) * BM + 9, (x, z, h) => { if (h > 5) tall.push(x, z); });   // how thick the wood stands round a place
    for (let j = 0; j < BL; j++) for (let i = 0; i < BL; i++) {
      const x = (bx * BL + i + 0.5) * R, z = (bz * BL + j + 0.5) * R, o = ((sz * BL + j) * TEX + sx * BL + i) * 4;
      // land class, read with a wobble so that no edge follows the 4 m squares of the map
      const ci = Math.round((x + (nz(2, x / 9.1, z / 9.1) - 0.5) * 5 - hf.x0) / hf.res), cj = Math.round((z + (nz(2, x / 9.1 + 0.37, z / 9.1 + 0.11) - 0.5) * 5 - hf.z0) / hf.res);
      const cls = ci >= 0 && cj >= 0 && ci < hf.cols && cj < hf.rows ? lc[cj * hf.cols + ci] : -1, C = LAND[cls]; let sd = C ? 4 : -1, h = C ? C[0] : 0.1, kind = C ? C[1] : 0, cover = C ? C[2] : 0, laid = false, kerbed = false, way = 0, shade = 0;   // way: 1 tarmac, 2 stone, 3 earth; laid: tarmac, concrete or gravel (hardHere)
      if (cls === 2 || (C && cls !== 9 && cls !== 3 && tall.length)) { let sum = 0; for (let k = 0; k < tall.length; k += 2) { const q = 1 - ((x - tall[k]) ** 2 + (z - tall[k + 1]) ** 2) / 81; if (q > 0) sum += q * q; } const own = cls === 2, drift = sstep(0.21, 1.2, sum + (nz(1, x / 7.3, z / 7.3) - 0.5) * 0.6) * sstep(0.44, 0.60, nz(2, x / 7.3, z / 7.3) * 0.35 + nz(1, x / 1.7, z / 1.7) * 0.45 + nz(1, x / 41, z / 41) * 0.20), dense = sstep(own ? 0.85 : 1.25, own ? 2.2 : 2.7, sum + (nz(1, x / 6.1, z / 6.1) - 0.5) * 0.9), f = own ? 1 : dense; h = lerp(h, lerp(0.12, 0.20, dense), f); kind = lerp(kind, lerp(0.2, 0.6, dense), f); cover = lerp(cover, lerp(0.97, 0.26, dense), f) * (1 - 0.62 * drift); h *= 1 - 0.25 * drift; }   // single trees in a park stand on grass, only a real wood has a floor of leaves
      const nA = nz(3, x / 5.3, z / 5.3), nB = nz(1, x / 11.7, z / 11.7); h *= 0.80 + 0.45 * nB;
      if (C && C[3]) { const m = meadow(x, z, C[3]); if (m > 0) { h = lerp(h, 0.40 + 0.26 * nB, m); kind = lerp(kind, 0.95, m); } }
      if (sd > 0 || C) {
        const q = roadIdx.query(x, z, 4, hard, q1);
        if (q) {
          const r = q.seg.ref, s = q.seg; sd = q.d - s.hw * (r.k === 'path' ? 0.55 : 1); way = r.k === 'stone' ? 2 : r.k === 'path' || r.k === 'track' ? 3 : 1;
          if (r._pave) {
            // pavement on one side only: on the other side grass starts at the kerb. A verge between kerb and pavement is grass too;
            // its edges lie a little way in under the kerb and the slabs, where nobody sees them
            const v = (x - s.ax) * (s.bz - s.az) - (z - s.az) * (s.bx - s.ax), e = q.d - r._w / 2, bare = r._paveSide && Math.sign(v) !== r._paveSide, H = !bare && r._hole ? r._hole(Math.sign(v) || 1, s.i, q.t) : null, vg = bare ? 0 : H ? H[0] : r._verge || 0; let verge = false;   // (H: how far from the kerb the pavement begins and ends)
            if (bare) sd = e; else if (vg) { const g = 0.2 + Math.min(e, vg - e); if (g > sd) { sd = g; verge = true; h = 0.062 + 0.03 * nB; kind = 0; cover = 1; } } if (H && e - H[1] + 0.05 > sd) sd = e - H[1] + 0.05;
            // a side road cuts the verge; the corner between two paved streets is tarmac, like all ground under paved streets (tarHere)
            const c = corners && corners.near(x, z, 3.4, cn); if (c && !verge) sd = Math.min(sd, c.d > 0 ? c.d : -1);   // the pavement that goes round a corner (pavements.js)
            const o = sd > 0 && !bare && roadIdx.query(x, z, 3.6, (g) => g.ref !== r && hard(g), q3);
            if (o) { const g = o.seg, d = o.d - g.hw; if (verge) { if (!((g.ref.k === 'footway' || g.ref.k === 'path') && Math.abs((g.bx - g.ax) * (s.bz - s.az) - (g.bz - g.az) * (s.bx - s.ax)) < 0.5 * Math.hypot(s.bx - s.ax, s.bz - s.az) * Math.hypot(g.bx - g.ax, g.bz - g.az))) sd = Math.min(sd, o.d - g.ref._w / 2 - 0.1); /* (the pavement itself is sometimes on the map as a path of its own) */ } else if (!vg && !c && g.ref._pave > 0 && !g.ref._verge && Math.abs((g.bx - g.ax) * (s.bz - s.az) - (g.bz - g.az) * (s.bx - s.ax)) > 0.5 * Math.hypot(s.bx - s.ax, s.bz - s.az) * Math.hypot(g.bx - g.ax, g.bz - g.az)) sd = Math.min(sd, Math.max(sd, d) - 2.4); }
            if (sd <= 0) { kind = 1; cover = 0; h = 0; laid = true; } else kerbed = sd < 0.8;
          }
          if (sd > 0 && !r._pave && RURAL(cls)) { const k = 1 - Math.max(0, sd - 0.3) / 3.6; if (k > 0) { h = Math.max(h, 0.55 * (0.45 + 0.55 * k) * (0.75 + 0.5 * nA)); kind = Math.max(kind, 0.55 + 0.45 * k); cover = 1; } }
          else if (sd > 0 && sd < 0.6) h = Math.max(h, 0.13 * (1 - sd / 0.6) + h * sd / 0.6);
        }
        // drives and the paved strip round a house: ground without grass, h says of what (0 tarmac, 0.25 concrete, 0.5 gravel; see hardHere)
        let paved = -1;
        if (sd > -0.5) {
          const g = gardens && gardens.idx.query(x, z, 1.2, null, q3); if (g && g.d - g.seg.hw < sd) { sd = Math.max(-1, g.d - g.seg.hw); paved = g.seg.ref.kind; kerbed = true; }
          const n = bIdx.near(x, z, 2.2, bn), w = n ? STRIP(n.ref) : 0; if (n && n.d - w < sd) { sd = n.d <= 0 ? -1 : Math.max(-1, n.d - w); kerbed = w > 0; if (w === 0) paved = -1; else if (paved < 0) paved = w < 1.2 ? 1 : 0; }
          if (yard && sd > -0.4) { const y = yard(x, z, yo); if (y >= 0) { sd = Math.min(sd, Math.max(-1, Math.min(-0.02, yo.sd))); paved = y; } else if (yo.sd < sd) { sd = Math.max(0.02, yo.sd); kerbed = true; } }
          if (sd <= 0 && paved >= 0) { kind = 1; cover = 0; h = paved * 0.25; laid = true; } else if (kerbed && sd > 0 && sd < 0.8) kind = Math.max(kind, 0.36);   // (so that the edge between two readings lies where sd says)
        }
        const t = sd > -0.5 ? roadIdx.query(x, z, 1.4, trail, q2) : null;
        if (t) {
          const s = t.seg, w = s.hw, L = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1, v = ((x - s.ax) * (s.bz - s.az) - (z - s.az) * (s.bx - s.ax)) / L;
          const trod = 1 - sstep(0.66, 1.06, t.d / w + (nz(1, x / 5.3, z / 5.3) - 0.5) * 0.44), mud = t.d < w ? mudLine(x, z, v, w) : 0; { const k = s.ref._wood; if (k) shade = sstep(0.25, 0.75, lerp(k[s.i], k[Math.min(s.i + 1, k.length - 1)], t.t) + (nz(1, x / 7.3, z / 7.3) - 0.5) * 0.5); }
          // the strip along the tape that no mower and no wheel reaches
          const tape = 1 - sstep(0.16, 0.42, Math.abs(t.d - w - 0.55)); if (tape > 0) { h = Math.max(h, (0.13 + 0.13 * nA) * tape); kind = Math.max(kind, 0.4 * tape); }
          h = lerp(h, XC_H, trod) + Math.max(0, t.y + XC_UP - land(x, z)) * sstep(0.0, 0.25, trod);   // (blades grow from the land, so what lies on it is added; grass.js takes it off again)
          kind = lerp(kind, 0, trod); cover = lerp(cover, lerp(0.60, 0.05, shade), trod) * (1 - sstep(0.14, 0.50, mud));
        }
        // along a beck or a river the grass grows long, in tufts, down to the water's edge (water.js)
        const b = shore && shore.idx.query(x, z, 0, null, q3);
        if (b) {
          const s = b.seg, e = ((x - s.ax) * s.ref.nx + (z - s.az) * s.ref.nz) > 0 ? b.d : -b.d;
          if (e < 0.14) { sd = Math.min(sd, Math.max(-1, e - 0.14)); cover = 0; h = 0.05; kind = 0; }
          else {
            const k = 1 - sstep(0.5, 2.7, e), tuft = sstep(0.36, 0.62, nA * 0.6 + nB * 0.4), wild = lerp(1, 0.6, s.ref.bare || 0); sd = Math.min(sd, e - 0.06);
            h = Math.max(h, lerp(0.13, 0.50, tuft) * k * (0.5 + 0.5 * sstep(0.1, 0.5, e)) * wild); kind = Math.max(kind, k * lerp(0.25, 0.62, tuft)); cover = lerp(cover, 1, k);
            // the bank stands higher than the land it is built on, and blades grow from the land
            h += Math.min(0.55, Math.max(0, s.ref.y + shore.rise(e, s.ref.steep) - hf.sample(x, z)));
          }
        }
        if (wallIdx.query(x, z, 0.35, null, q3)) { h = Math.max(h, 0.26 + 0.12 * nA); kind = Math.max(kind, 0.65); }
        const f = feet && feet(), foot = f && f.query(x, z, 0, null, q3); if (foot) { const k = 1 - sstep(0.22, 0.72, foot.d); h = Math.max(h, (0.20 + 0.22 * nA) * k); kind = Math.max(kind, 0.75 * k); }   // nobody mows close to a stone post
        for (const t of near) { const d = Math.hypot(x - t[0], z - t[1]) - t[2]; if (t[3] && C) { const k = 1 - sstep(t[2] * 0.6 + 0.1, t[2] * 1.5 + 0.8, d + (nA - 0.5) * 0.7); if (k > 0) { cover *= 1 - 0.93 * k; h = lerp(h, 0.075, k); } if (d < -0.12) cover = 0; } else if (d < 0.75) { if (d < -0.12) cover = 0; else { const k = 1 - sstep(0.25, 0.75, d); h = Math.max(h, (0.15 + 0.15 * nA) * k); kind = Math.max(kind, 0.5 * k); } } }
      }
      if (sd < 0.06 && !laid) { kind = Math.min(kind, 0.08); if (sd < 0 && q1.seg && way) h = way === 1 ? 0 : way === 2 ? 0.0225 : 0.04; }   // under a park path there is only earth; h: 0 tarmac, 0.0225 rolled stone, 0.04 trodden earth
      data[o] = Math.min(255, Math.max(0, (sd + 1) * 51)); data[o + 1] = Math.min(255, Math.sqrt(h) * 255); data[o + 2] = kind * 255; data[o + 3] = cover * 255; if (sd > -0.3 && cover > 0.02) any = 1;
    }
    grows[sl] = any;
  }
  const todo = [];
  return {
    texture: tex,
    // does anything grow in the 4 m square that holds this place
    grows: (x, z) => grows[(((Math.floor(z / BM) % NB) + NB) % NB) * NB + ((Math.floor(x / BM) % NB) + NB) % NB] === 1,
    // most: how many squares may be worked out in this frame (all of them after a jump)
    update(x, z, most = 10) {
      const cx = Math.round(x / BM), cz = Math.round(z / BM); todo.length = 0; GROUND.uTurfC.value.set(cx * BM, cz * BM, HALF);
      for (let j = -NB / 2; j < NB / 2; j++) for (let i = -NB / 2; i < NB / 2; i++) { const bx = cx + i, bz = cz + j, sl = (((bz % NB) + NB) % NB) * NB + ((bx % NB) + NB) % NB; if (slot[sl * 2] !== bx || slot[sl * 2 + 1] !== bz) todo.push([bx, bz, Math.max(Math.abs(i + 0.5), Math.abs(j + 0.5))]); }
      if (!todo.length) return 0;
      const jump = todo.length > NB * 5, urgent = todo.some((t) => t[2] < NB / 2 - 2.5), n = jump || urgent ? todo.length : Math.min(most, todo.length);
      if (!jump) todo.sort((a, b) => a[2] - b[2]);
      for (let k = 0; k < n; k++) fill(todo[k][0], todo[k][1]);
      tex.needsUpdate = true; return n;
    },
  };
}
void hash2;
