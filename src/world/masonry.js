import * as THREE from 'three';
import { hdStack, flatStack } from '../render/hd.js';

// Photographs of brick, stone, render, slates and tiles (Poly Haven, CC0: public/hd/wall_*.webp), each with its
// height and its slopes. The pictures bring the texture, the colour is asked for by whoever paints with them (no two streets
// are the same red), so a dozen pictures do for every house and garden wall.
// name, metres one picture spans (across, up), its mean colour, size of one brick / stone / slate for the version drawn by code
const L = [
  ['brick', 1.42, 1.50, 0.2766, 0.1379, 0.0858, 0.225, 0.075], ['stock', 1.05, 1.05, 0.1549, 0.0999, 0.0832, 0.225, 0.075], ['sooty', 0.98, 1.09, 0.3148, 0.1729, 0.0955, 0.225, 0.075],
  ['pitch', 1.62, 1.62, 0.4500, 0.3498, 0.2475, 0.36, 0.23], ['rubble', 2.9, 2.9, 0.2307, 0.1924, 0.1310, 0.30, 0.18], ['ashlar', 1.62, 1.50, 0.3774, 0.2892, 0.1766, 0.55, 0.30],
  ['dash', 1.7, 1.7, 0.2731, 0.2515, 0.1885, 0.02, 0.02], ['slate', 2.4, 2.4, 0.1928, 0.1994, 0.1979, 0.26, 0.218], ['plain', 3.0, 2.69, 0.1622, 0.1559, 0.1372, 0.165, 0.103],
  ['pantile', 2.75, 2.05, 0.2537, 0.1848, 0.1286, 0.25, 0.34], ['conc', 7.6, 9.0, 0.1096, 0.1063, 0.0975, 0.33, 0.33],
  ['hedge', 1.6, 1.6, 0.0655, 0.0985, 0.0278, 0.03, 0.03],   // the face of a clipped hedge: not a photograph, grown leaf by leaf for this game
];
export const MAS = Object.fromEntries(L.map((l, i) => [l[0], i]));
export const MASON = { uMCol: { value: flatStack(THREE.RGBAFormat, 4, L.length, L.map((l) => l.slice(3, 6))) }, uMSlope: { value: flatStack(THREE.RGFormat, 2, L.length) }, uMOn: { value: 0 } };

// false when the pictures cannot be had: bricks, stones and slates are then drawn by code
export async function masonryTextures(renderer, small) {
  const t = await hdStack(renderer, L.map((l) => 'wall_' + l[0]), small); if (!t) return false;
  MASON.uMCol.value = t.col; MASON.uMSlope.value = t.slope; MASON.uMOn.value = 1; return true;
}

const n4 = (x) => x.toFixed(4), list = (type, f) => `${type}[${L.length}](${L.map(f).join(', ')})`;
export const MASON_GLSL = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uMCol; uniform sampler2DArray uMSlope; uniform float uMOn;
const vec2 M_SIZE[${L.length}] = ${list('vec2', (l) => `vec2(${n4(l[1])}, ${n4(l[2])})`)};
const vec3 M_MEAN[${L.length}] = ${list('vec3', (l) => `vec3(${n4(l[3])}, ${n4(l[4])}, ${n4(l[5])})`)};
const vec2 M_UNIT[${L.length}] = ${list('vec2', (l) => `vec2(${n4(l[6])}, ${n4(l[7])})`)};
float mHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
// no pictures: courses and joints drawn by code
vec4 mDraw(int l, vec2 p, float seed, vec2 fw) {
  vec2 k = M_UNIT[l], q = p / k, w = fw / k; float row = floor(q.y); q.x += 0.5 * mod(row, 2.0) + (l == 3 || l == 4 || l == 5 ? mHash(row + seed) : 0.0);
  vec2 f = fract(q); float h = mHash(floor(q.x) * 1.37 + row * 31.7 + seed), far = smoothstep(0.3, 0.9, max(w.x, w.y));
  vec2 e = min(f, 1.0 - f) * k; float j = min(smoothstep(0.002, 0.010 + fw.x, e.x), smoothstep(0.002, 0.010 + fw.y, e.y));
  return vec4(vec3(mix((0.82 + 0.36 * h) * mix(l >= 7 ? 0.5 : 1.25, 1.0, j), 1.0, far)), mix(j, 1.0, far));
}
// picture l at p (metres across, metres up). rgb: tone, 1 = the picture's mean (multiply by the colour wanted), a: height 0..1; slope: across, up
vec4 mPhoto(int l, vec2 p, float seed, vec2 gx, vec2 gy, out vec2 slope) {
  if (uMOn < 0.5) { slope = vec2(0.0); return mDraw(l, p, seed, abs(gx) + abs(gy)); }
  vec2 S = M_SIZE[l]; float t = -p.y / S.y, row = floor(t), f = t - row;
  if (l == 6) {   // render has no courses to hide a join in: two layers of it at different sizes, their stains cancel out
    vec2 a = vec2(gx.x, -gx.y) / S, b = vec2(gy.x, -gy.y) / S, u = vec2(p.x, -p.y) / S; vec3 q = vec3(u + seed * 0.131, 6.0), r = vec3(u.yx * vec2(0.61, -0.61) + seed * 0.077 + 0.4, 6.0);
    slope = textureGrad(uMSlope, q, a, b).rg * 2.0 - 1.0039; vec4 c = mix(textureGrad(uMCol, q, a, b), textureGrad(uMCol, r, a.yx * vec2(0.61, -0.61), b.yx * vec2(0.61, -0.61)), 0.55); vec3 k = c.rgb / M_MEAN[l]; return vec4(mix(vec3(1.0), k, 0.62), c.a);
  }
  // every repeat is pushed sideways, in the two pictures with straight courses even every course: no stone stands above its twin
  if (l == 3) row = row * 7.0 + step(0.1519, f) + step(0.3057, f) + step(0.4609, f) + step(0.6152, f) + step(0.7324, f) + step(0.8467, f);
  else if (l == 5) row = row * 5.0 + step(0.2017, f) + step(0.4058, f) + step(0.6016, f) + step(0.8003, f);
  vec3 q = vec3(p.x / S.x + mHash(row * 1.7 + seed * 0.131 + 4.0), t, float(l)); vec2 a = vec2(gx.x, -gx.y) / S, b = vec2(gy.x, -gy.y) / S;
  slope = textureGrad(uMSlope, q, a, b).rg * 2.0 - 1.0039; vec4 c = textureGrad(uMCol, q, a, b); return vec4(c.rgb / M_MEAN[l], c.a);
}
// turns a normal by the slope of a picture laid over any shape (p: place on the picture; dx, dy, gx, gy: steps from pixel to pixel)
vec3 mTilt(vec3 N, vec3 dx, vec3 dy, vec2 gx, vec2 gy, vec2 sl) {
  vec3 a = cross(dy, N), b = cross(N, dx), T = a * gx.x + b * gy.x, B = a * gx.y + b * gy.y; float d = max(dot(T, T), dot(B, B));
  return d < 1e-20 ? N : normalize(N * sqrt(max(0.06, 1.0 - dot(sl, sl))) + (T * sl.x + B * sl.y) * inversesqrt(d));
}
// the face of a hedge or a bush: the picture laid twice, and of the two the leaf that stands further out is seen. rgb: tone, a: 0 deep inside .. 1
vec4 hedgePhoto(vec2 p, vec2 gx, vec2 gy, out vec2 sl) {
  sl = vec2(0.0); if (uMOn < 0.5) { vec2 q = p / 0.035; float h = mHash(floor(q.x + 0.5 * mod(floor(q.y), 2.0)) * 1.3 + floor(q.y) * 71.7); h = mix(h, 0.6, smoothstep(0.3, 1.0, (abs(gx.x) + abs(gy.y)) / 0.035)); return vec4(vec3(0.62 + 0.62 * h), 0.25 + 0.7 * h); }
  const float K = 1.0 / 1.6, K2 = 0.83 / 1.6; vec2 a = vec2(gx.x, -gx.y), b = vec2(gy.x, -gy.y), q = vec2(p.x, -p.y); vec3 u = vec3(q * K, ${MAS.hedge}.0), v = vec3(q * K2 + vec2(0.37, 0.61), ${MAS.hedge}.0);
  vec4 A = textureGrad(uMCol, u, a * K, b * K), B = textureGrad(uMCol, v, a * K2, b * K2); float m = smoothstep(-0.12, 0.12, B.a - A.a);
  sl = mix(textureGrad(uMSlope, u, a * K, b * K).rg, textureGrad(uMSlope, v, a * K2, b * K2).rg, m) * 2.0 - 1.0039; vec4 c = mix(A, B, m); return vec4(c.rgb / M_MEAN[${MAS.hedge}], c.a);
}
// garden, field and churchyard walls. kind: 0 dry stone, 1 coursed sandstone, 2 brick, 3 render; cope: one of the stones along the top
// p: metres along and up, up: metres above the ground, id: a number for each wall, bg and bf: large and small blotches
vec3 wallPaint(int kind, bool cope, vec2 p, float up, float id, vec2 gx, vec2 gy, vec4 bg, vec4 bf, out vec2 sl, out float ao) {
  vec3 t = kind == 0 ? vec3(0.170, 0.152, 0.120) : kind == 1 ? vec3(0.262, 0.222, 0.155) : kind == 2 ? vec3(0.205, 0.108, 0.076) : vec3(0.38, 0.365, 0.325), c; float h = mHash(id + 1.0), fw = abs(gx.x) + abs(gy.x);
  t *= (0.80 + 0.36 * h) * mix(vec3(1.05, 1.0, 0.93), vec3(0.95, 1.0, 1.06), mHash(id * 1.7 + 2.0));
  if (cope) {
    float L = kind == 0 ? 0.34 : 0.62 + 0.2 * h, k = p.x / L + id * 0.37, f = fract(k) * L; vec4 d = mPhoto(${MAS.dash}, p * 0.8, 3.0, gx * 0.8, gy * 0.8, sl); vec3 w = kind == 2 ? mix(vec3(0.29, 0.265, 0.215), t * 1.05, step(0.55, h)) : t * 1.08;
    c = w * mix(vec3(1.0), d.rgb, 0.9) * (0.80 + 0.40 * mHash(floor(k) + id)) * mix(1.0, mix(0.42, 1.0, smoothstep(0.003, 0.012 + fw, min(f, L - f))), clamp(0.02 / max(fw, 1e-4), 0.0, 1.0)); sl *= 0.7; ao = 1.0;
  } else { int l = kind == 0 ? ${MAS.rubble} : kind == 1 ? ${MAS.pitch} : kind == 2 ? ${MAS.brick} : ${MAS.dash}; vec4 d = mPhoto(l, p, id, gx, gy, sl); c = t * d.rgb; ao = mix(0.5, 1.0, smoothstep(0.05, 0.6, d.a)); sl *= 1.1; }
  // soot and age in drifts, a damp green foot, moss along the top
  c *= 1.0 - (kind == 2 ? 0.30 : kind == 3 ? 0.18 : 0.46) * smoothstep(0.38, 0.72, bg.g * 0.6 + bf.r * 0.4) - (cope ? 0.10 : 0.0);
  float foot = 1.0 - smoothstep(0.0, 0.14 + 0.40 * bf.g, up); c *= mix(vec3(1.0), vec3(0.50, 0.60, 0.42), foot * 0.85); ao *= 0.55 + 0.45 * smoothstep(-0.05, 0.40, up);
  float moss = smoothstep(0.50, 0.68, bf.g * 0.65 + bg.r * 0.35) * (cope ? 0.75 : 0.22); return mix(c, vec3(0.066, 0.082, 0.024) * (0.7 + 0.6 * bf.b), moss);
}
`;
