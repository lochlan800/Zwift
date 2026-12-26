import * as THREE from 'three';
import { hdStack, flatStack } from '../render/hd.js';

// Photographs of brick, stone, render, slates and tiles (Poly Haven, CC0: public/hd/wall_*.webp), each with its
// height and its slopes. The pictures bring the texture, the colour is asked for by whoever paints with them (no two streets
// are the same red), so a dozen pictures do for every house and garden wall.
// name, metres one picture spans (across, up), its mean colour, size of one brick / stone / slate for the version drawn by code
const L = [
  ['brick', 2.93, 2.93, 0.4348, 0.1938, 0.1025, 0.225, 0.075], ['stock', 1.05, 1.05, 0.1549, 0.0999, 0.0832, 0.225, 0.075], ['sooty', 2.55, 2.55, 0.1917, 0.0901, 0.0458, 0.225, 0.075],
  ['pitch', 1.62, 1.62, 0.4500, 0.3498, 0.2475, 0.36, 0.23], ['rubble', 2.9, 2.9, 0.2307, 0.1924, 0.1310, 0.30, 0.18], ['ashlar', 1.75, 1.75, 0.1901, 0.1499, 0.1017, 0.55, 0.35],
  ['dash', 1.7, 1.7, 0.2731, 0.2515, 0.1885, 0.02, 0.02], ['slate', 2.4, 2.4, 0.1928, 0.1994, 0.1979, 0.26, 0.218], ['plain', 3.0, 2.69, 0.1622, 0.1559, 0.1372, 0.165, 0.103],
  ['pantile', 2.75, 2.05, 0.2537, 0.1848, 0.1286, 0.25, 0.34], ['conc', 7.6, 9.0, 0.1096, 0.1063, 0.0975, 0.33, 0.33],
];
export const MAS = Object.fromEntries(L.map((l, i) => [l[0], i]));
export const MASON = { uMCol: { value: flatStack(THREE.RGBAFormat, 4, L.length) }, uMSlope: { value: flatStack(THREE.RGFormat, 2, L.length) }, uMOn: { value: 0 } };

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
  // every repeat is pushed sideways, in the two pictures with straight courses even every course: no stone stands above its twin
  if (l == 3) row = row * 7.0 + step(0.1519, f) + step(0.3057, f) + step(0.4609, f) + step(0.6152, f) + step(0.7324, f) + step(0.8467, f);
  else if (l == 5) row = row * 5.0 + step(0.206, f) + step(0.406, f) + step(0.613, f) + step(0.814, f);
  vec3 q = vec3(p.x / S.x + mHash(row * 1.7 + seed * 0.131 + 4.0), t, float(l)); vec2 a = vec2(gx.x, -gx.y) / S, b = vec2(gy.x, -gy.y) / S;
  slope = textureGrad(uMSlope, q, a, b).rg * 2.0 - 1.0039; vec4 c = textureGrad(uMCol, q, a, b); return vec4(c.rgb / M_MEAN[l], c.a);
}
`;
