// The sea of a made-up world: one net of rings round the camera, out to the horizon. Long waves move it up and down; what it looks like is worked out for every
// point of the picture from how deep the water is there: clear as glass over the sand, turquoise, and blue where the bed falls away, with threads of light on the bottom.
// In the harbour and in the bay it lies as still as a lake and mirrors whatever stands over it (render/flatmirror.js); further out long waves roll, lit through at their
// tops, with the sun glittering on them, and run up the land in lace. All the pictures it needs are made here.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { SQUEEZE_GLSL } from './range.js';
import { COLS, TAU, clamp, dice, ease } from './lay.js';
import { TUBE_GLSL, LOOK_GLSL } from './tube.js';
import { FLAT_GLSL } from '../render/flatmirror.js';

/** the long waves: metres from crest to crest, which way they run (degrees, 0 north, 90 east), how high */
const WAVES = [[63, 348, 0.270], [41, 14, 0.190], [27, 330, 0.130], [17.5, 38, 0.078], [11.3, 303, 0.046], [7.4, 352, 0.026]].map(([l, d, a]) => { const k = TAU / l, r = d * Math.PI / 180; return [k * Math.sin(r), -k * Math.cos(r), Math.sqrt(9.81 * k), a, l]; });
const F = (v) => (+v).toFixed(5);
/** how high the water stands (the same sums on the graphics chip and in the game: boats lie on it, and the walls of the opened sea end in it)
 *  p: place, t: time, d: how deep it is there, g: metres from the land, e: how much of the open sea gets here */
export const SWELL_GLSL = /* glsl */`
float swell(vec2 p, float t, float d, float g, float e) {
  float y = ${WAVES.map(([x, z, w, a]) => `${F(a)} * sin(dot(p, vec2(${F(x)}, ${F(z)})) - ${F(w)} * t)`).join(' + ')};
  float f = 0.4833 * g + 1.05 * t + 1.6 * sin(p.x * 0.031 + p.y * 0.017) + 0.9 * sin(p.x * 0.083 - p.y * 0.061), c = 0.5 + 0.5 * sin(f); return e * (y * smoothstep(0.0, 5.0, d) * 1.15 + 0.20 * (c * c * c - 0.28) * exp(-g / 17.0));
}`;
export const swell = (x, z, t, d, g, e) => { let y = 0; for (const [a, b, w, h] of WAVES) y += h * Math.sin(x * a + z * b - w * t); const f = 0.4833 * g + 1.05 * t + 1.6 * Math.sin(x * 0.031 + z * 0.017) + 0.9 * Math.sin(x * 0.083 - z * 0.061), c = 0.5 + 0.5 * Math.sin(f); return e * (y * ease(0, 5, d) * 1.15 + 0.20 * (c * c * c - 0.28) * Math.exp(-g / 17)); };

/** the slopes of small waves, two sets that fit together at their edges (rg, ba), and lace: foam (r), threads of light on the bottom (g, b), patches (a) */
function pictures() {
  const N = 256, D = dice(77), { rnd, pick } = D, A = new Uint8Array(N * N * 4), sum = [0, 1].map(() => [new Float32Array(N * N), new Float32Array(N * N)]), sin = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) sin[i] = Math.sin(i / N * TAU);
  for (const [s, [sx, sz]] of sum.entries()) for (let w = 0; w < 46; w++) {
    const k = s ? pick(5, 30) : pick(2, 15), a = (s ? 0.5 : -0.3) + (rnd() + rnd() - 1) * 1.35, kx = Math.round(k * Math.cos(a)), kz = Math.round(k * Math.sin(a)), l = Math.hypot(kx, kz); if (!l) continue; const h = Math.pow(l, -0.55) * pick(0.5, 1), ph = Math.floor(rnd() * N);
    for (let j = 0, q = 0; j < N; j++) { let p = ((kz * j + ph) % N + N) % N; for (let i = 0; i < N; i++, q++) { const v = sin[p] * h; sx[q] += v * kx / l; sz[q] += v * kz / l; p += kx; p = ((p % N) + N) % N; } }
  }
  for (const [s, [sx, sz]] of sum.entries()) { let m = 0; for (let i = 0; i < N * N; i++) m += sx[i] * sx[i] + sz[i] * sz[i]; m = Math.sqrt(m / (2 * N * N)); for (let i = 0; i < N * N; i++) { A[i * 4 + s * 2] = clamp(128 + sx[i] / m * 38, 0, 255); A[i * 4 + s * 2 + 1] = clamp(128 + sz[i] / m * 38, 0, 255); } }   // (one step of 38 is as steep as they are on average)
  const B = new Uint8Array(N * N * 4), cells = (n, x, y, seed) => { const gx = x / N * n, gy = y / N * n, i = Math.floor(gx), j = Math.floor(gy); let a = 9, b = 9; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const p = ((i + u) % n + n) % n, q = ((j + v) % n + n) % n, h = Math.sin(p * 127.1 + q * 311.7 + seed) * 43758.5453, g = Math.sin(p * 269.5 + q * 183.3 + seed * 1.7) * 43758.5453, d = Math.hypot(i + u + 0.1 + 0.8 * (h - Math.floor(h)) - gx, j + v + 0.1 + 0.8 * (g - Math.floor(g)) - gy); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; };
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) {
    const wx = 5 * Math.sin(j / N * TAU * 2 + 1) + 3 * Math.sin(j / N * TAU * 5), wy = 5 * Math.sin(i / N * TAU * 2) + 3 * Math.sin(i / N * TAU * 3 + 2), x = i + wx, y = j + wy; const a = cells(9, x, y, 3), b = cells(19, x, y, 8), c = cells(37, x, y, 5), line = (v, w) => Math.pow(clamp(1 - v / w, 0, 1), 2);
    B[q * 4] = 255 * clamp(0.62 * line(a, 0.42) + 0.60 * line(b, 0.50) + 0.45 * line(c, 0.60), 0, 1); B[q * 4 + 1] = 255 * Math.pow(clamp(1 - cells(8, x, y, 21) / 0.62, 0, 1), 3); B[q * 4 + 2] = 255 * Math.pow(clamp(1 - cells(11, i - wy, j + wx, 33) / 0.62, 0, 1), 3); B[q * 4 + 3] = 255 * clamp(0.5 + 0.9 * D.fbm(Math.sin(i / N * TAU) * 1.3 + 7, Math.cos(i / N * TAU) * 1.3 + Math.sin(j / N * TAU) * 1.7 + 3 * Math.cos(j / N * TAU), 3), 0, 1);
  }
  return [A, B].map((d) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; });
}
/** for every point of the land: how deep (r, as a root), how far from the land (g, 0..102 m), sea grass and dark stones on the bottom (b), how much of the open sea's waves get here (a) */
function chart(G) {
  const { h, D, coast: C, mask, islets, S } = G, map = new Uint8Array(COLS * COLS * 4), surf = new Float32Array(COLS * COLS), { fbm, n } = D; for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = -1900 + i * 4, z = -1900 + j * 4, d = Math.max(0, -h[k]); let g = mask[k] ? 0 : Math.min(C.dm.D[k], C.dr.D[k], C.di.D[k]), e = 1; for (const [ax, az, r] of islets) g = Math.min(g, Math.max(0, Math.hypot(x - ax, z - az) - r)); let rk = 99; for (const [ax, az, r] of G.stacks || []) rk = Math.min(rk, Math.max(0, Math.hypot(x - ax, z - az) - r));
    e = G.calmAt ? 1 - G.calmAt(x, z, k) : 1;   // (the world says where its water lies still)
    const q = fbm(x / 64 + 5, z / 64, 4) + 0.20 * n(x / 15, z / 15), grass = ease(0.06, 0.20, q) * ease(2.2, 4.5, d) * ease(26, 14, d), stones = mask[k] ? 0 : ease(26, 8, g) * (1 - (C.sandy[C.dm.I[k]] || 0) * ease(300, 200, C.dm.D[k])) * (C.di.D[k] < 200 ? 0 : 1) * ease(-0.10, 0.10, fbm(x / 22, z / 22 + 9, 3) + 0.05);
    surf[k] = e; map[k * 4] = 255 * Math.sqrt(Math.min(1, d / 30)); map[k * 4 + 1] = 255 * Math.min(1, g / 102); map[k * 4 + 2] = 255 * Math.max(grass * 0.85, stones * 0.85, ease(8, 1, rk)); map[k * 4 + 3] = 255 * e;
  }
  const t = new THREE.DataTexture(map, COLS, COLS, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return { texture: t, map };
}

/** what every drawing of this water needs: the sun and the sky, and what light becomes on its way through it */
export const WATER_GLSL = /* glsl */`
uniform sampler2D uChart, uRipple, uLace; uniform float uSunI, uWxTime; uniform vec3 uSkyAmb;
const vec3 CLEAR = vec3(0.420, 0.106, 0.076), BODY = vec3(0.0034, 0.0450, 0.0700);   // how much of red, green and blue each metre takes away; the colour of the water itself
vec4 chartAt(vec2 p) { vec4 c = textureLod(uChart, gridUV(p), 0.0); c.x = c.x * c.x * 30.0; c.y *= 102.0; return c; }
vec3 through(vec3 bed, vec3 light, float way, float down) { return bed * light * exp(-CLEAR * (way + down)) + BODY * light * (1.0 - exp(-(CLEAR + vec3(0.06, 0.05, 0.05)) * way)); }
float threads(vec2 p, float t) { float a = texture2D(uLace, p / 5.1 + vec2(0.021, 0.013) * t).g, b = texture2D(uLace, p / 4.3 - vec2(0.016, 0.022) * t).b; return min(a, b) * 2.6 + a * b * 3.0; }   // light gathered by the waves
`;
/** the same surface from underneath: straight up one sees the sky through it, gathered into a bright round window that the waves tug at; further out it is a mirror of the deep */
const BELOW = /* glsl */`
vec3 below(vec3 w, vec3 V, float dist, vec2 s) {
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y)), T = refract(V, -N, 1.333), deep = seaVeil(0.5, -abs(V.y) - 0.15, 70.0, mix(uEye.y, 1.0, 0.3)) * 1.15, c = deep; float way = seaWay(V, dist, false);
  float k0 = dot(V, N), open_ = smoothstep(0.0, 0.34, 1.0 - 1.777 * (1.0 - k0 * k0)); if (dot(T, T) > 0.5) { float ct = max(dot(T, N), 0.0), Fr = 1.0 - open_ * (1.0 - (0.02 + 0.98 * pow(1.0 - ct, 4.0))), g = max(dot(T, uSunDir), 0.0); vec3 sky = skyLUT(normalize(vec3(T.x, max(T.y, 0.03), T.z))) * 1.12 + vec3(0.02, 0.10, 0.11) + uSunColor * uSunI * (0.060 * pow(g, 26.0) + 1.3 * pow(g, 700.0)); c = mix(sky, deep, Fr); }
  return c * exp(-SEA_EX * way * 0.92) + seaVeil(-cameraPosition.y, V.y, way, uEye.y);
}`;
/** how the long waves lean at a place (the slopes of SWELL_GLSL's sums): each fades where a point of the picture gets as wide as the wave is long */
const SLOPE_GLSL = /* glsl */`
vec2 swellSlope(vec2 p, float t, float px) { vec2 s = vec2(0.0); ${WAVES.map(([x, z, w, a, l]) => `s += vec2(${F(x * a)}, ${F(z * a)}) * cos(dot(p, vec2(${F(x)}, ${F(z)})) - ${F(w)} * t) * (1.0 - smoothstep(${F(l * 0.16)}, ${F(l * 0.5)}, px));`).join(' ')} return s * 1.15; }`;
const VS = (near) => /* glsl */`
attribute vec2 aR; varying vec3 vW; varying float vUp; ${GRID_GLSL} uniform sampler2D uChart; uniform float uWxTime;
${SQUEEZE_GLSL} ${SWELL_GLSL} ${near || ''}
void main() {
  float r = aR.y; vec2 p = cameraPosition.xz + vec2(sin(aR.x), cos(aR.x)) * r; vec4 c = textureLod(uChart, gridUV(p), 0.0); float y = swell(p, uWxTime, c.x * c.x * 30.0, c.y * 102.0, c.a) * (1.0 - smoothstep(90.0, 300.0, r)); ${near ? 'y += seaEdge(p, y);' : ''}
  vW = vec3(p.x, y, p.y); vUp = y; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); squeeze(gl_Position);
}`;
const FS = (near, lite, under, flat) => /* glsl */`
#include <common>
varying vec3 vW; varying float vUp; uniform sampler2D uNoise; ${AERIAL_GLSL} ${GRID_GLSL} ${WATER_GLSL} ${SLOPE_GLSL} ${flat ? FLAT_GLSL() : ''} ${near || ''} ${under ? TUBE_GLSL + LOOK_GLSL + BELOW : ''}
void main() {
  vec3 w = vW, V = w - cameraPosition; float dist = length(V), t = uWxTime; V /= max(dist, 1e-3); ${near ? 'if (seaGap(w.xz)) discard;' : ''} ${under ? 'if (tbIn(tbAt(w), TB_R)) discard;   // (no water inside the tube)' : ''}
  vec4 c = chartAt(w.xz); if (any(lessThan(gridUV(w.xz), vec2(0.0))) || any(greaterThan(gridUV(w.xz), vec2(1.0)))) c = vec4(30.0, 102.0, 0.0, 1.0);
  float deep = c.x + w.y * step(0.001, c.x), g = c.y, e = c.a, px = length(fwidth(w.xz)); vec4 big = texture2D(uNoise, w.xz / 410.0 + t * 0.0016);
  // how the surface leans. Close to the land it is nearly still: the wind ruffles some parts and leaves others as smooth as glass; further out there is always a breeze, and the long waves
  float gust = smoothstep(0.46, 0.70, texture2D(uNoise, w.xz / 137.0 + t * vec2(0.0024, -0.0015)).r * 0.72 + big.g * 0.28), k = mix(mix(0.050, 0.200, gust), mix(0.33, 0.50, gust), e), sig = k * 0.130;
  vec2 s1 = texture2D(uRipple, w.xz / 31.0 + t * vec2(0.012, -0.019)).rg - 0.502, s2 = texture2D(uRipple, mat2(0.80, 0.60, -0.60, 0.80) * w.xz / 11.0 + t * vec2(-0.034, -0.041)).ba - 0.502;
  ${lite ? 'vec2 s = (s1 * 0.70 + s2 * 0.62) * k;' : 'vec2 s3 = texture2D(uRipple, mat2(0.28, 0.96, -0.96, 0.28) * w.xz / 3.7 + t * vec2(0.090, -0.074)).rg - 0.502; vec2 s = (s1 * 0.62 + s2 * 0.54 + s3 * 0.42 * (1.0 - smoothstep(20.0, 110.0, dist))) * k;'}
  ${under ? 'if (cameraPosition.y < w.y) { s = (s1 * 0.55 + s2 * 0.42) * 0.9; gl_FragColor = vec4(below(w, V, dist, s * (2.1 + 2.2 * smoothstep(6.0, 40.0, dist)) * (1.0 - 0.45 * smoothstep(60.0, 190.0, dist))), 1.0); return; }' : ''}
  float far = smoothstep(25.0, 320.0, dist); s *= 1.0 - 0.70 * far; vec2 roll = e > 0.03 ? swellSlope(w.xz, t, px) * e * smoothstep(0.0, 5.0, deep) : vec2(0.0); s += roll;
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y)); float cosv = clamp(dot(-V, N), 0.015, 1.0), sun = bakedSun(w); vec3 L = uSunColor * uSunI * RECIPROCAL_PI * sun, light = L * (uSunDir.y + 0.10) * 0.96 + uSkyAmb * 0.85;
  // through the surface: the bed, with threads of light on it, and the water between
  vec3 B = refract(V, N, 0.75); float d = max(deep, 0.0), dn = max(-B.y, 0.30), way = d / dn; vec2 bp = w.xz + B.xz / dn * min(d, 9.0) + (s1 + s2) * 0.16 * min(d, 1.5); vec4 m1 = texture2D(uNoise, bp / 7.3), m2 = texture2D(uNoise, bp / 1.9);
  float dark = smoothstep(0.30, 0.62, c.z + 0.34 * (m1.g - 0.5)), rip = sin(dot(bp, vec2(7.1, 3.9)) + 6.0 * m1.g + 2.0 * m2.r) * (1.0 - smoothstep(0.03, 0.16, px)) * exp(-d * 0.35);
  vec3 sand = mix(vec3(0.420, 0.355, 0.255), vec3(0.560, 0.500, 0.390), m1.r * 0.6 + m2.a * 0.4) * (0.90 + 0.30 * (m2.g - 0.5) + 0.34 * (m1.b - 0.5)) * (1.0 + 0.10 * rip), bed = mix(sand, mix(vec3(0.060, 0.085, 0.040), vec3(0.130, 0.120, 0.070), m2.g), dark * 0.88), bl = light;
  float cl = (1.0 - smoothstep(40.0, 190.0, dist)) * smoothstep(0.05, 0.5, d) * exp(-d * 0.16); if (cl > 0.01) bl += L * uSunDir.y * (threads(bp + uSunDir.xz * d * 0.5, t) - 0.42) * 0.50 * cl;
  vec3 col = through(bed, bl, way, d * 1.12);
  // a wave with the sun behind it lets the light through its top
  float back = max(dot(V.xz, normalize(uSunDir.xz)), 0.0); col += L * vec3(0.012, 0.150, 0.130) * (0.25 + 0.95 * back * back) * clamp(0.10 + vUp * 1.3 + 3.2 * max(dot(roll, normalize(V.xz)), 0.0), 0.0, 1.2) * smoothstep(0.3, 2.5, d) * e * 0.62;
  // off the surface: what stands over it, and the sky. The further off, the more ripples lie in one point of the picture: the image is drawn out downwards, as on a real harbour
  float Fr = 0.02 + 0.98 * pow(1.0 - cosv, 5.0), rest = sig * (0.45 + 0.85 * far); Fr *= mix(mix(1.0, 0.90, gust), 0.62, e * smoothstep(20.0, 500.0, dist)); vec3 R = reflect(V, N); R.y = abs(R.y) + 0.006 + 0.07 * far * e; R = normalize(R); vec3 sky = skyLUT(R);
  ${flat ? `float D = mix(4.0 + g * 1.7, 420.0, smoothstep(70.0, 102.0, g)), lod = clamp(log2(1.0 + rest * 190.0), 0.0, 4.5);
  ${lite ? 'sky = flatAt(w, R, D, lod + 0.35, sky);' : 'vec3 up_ = vec3(0.0, rest * 1.5, 0.0), R1 = normalize(R + up_), R2 = R - up_ * 0.8; R2.y = abs(R2.y) + 0.004; R2 = normalize(R2); sky = (flatAt(w, R, D, lod, sky) * 1.2 + flatAt(w, R1, D, lod, skyLUT(R1)) + flatAt(w, R2, D, lod, skyLUT(R2))) / 3.2;'}` : ''}
  { float top_ = max(sky.r, max(sky.g, sky.b)), pale = 1.0 - smoothstep(0.14, 0.52, (top_ - min(sky.r, min(sky.g, sky.b))) / max(top_, 1e-3)); Fr *= 1.0 - 0.44 * pale; }   // (white walls, white clouds and haze are mirrored more weakly than what has a colour, as through a photographer's filter: so the water keeps its own)
  // the sun: how likely it is that a little piece of the surface leans just so (close by one sees the single pieces, far off only how many there are)
  vec3 H = normalize(uSunDir - V); vec2 hs = -H.xz / max(H.y, 0.05) + N.xz / N.y; float v2 = mix(mix(0.00022, 0.0016, e), mix(0.0042, 0.0240, e), smoothstep(6.0, 380.0, dist)) * mix(0.6, 1.5, gust), p_ = exp(-dot(hs, hs) / (2.0 * v2)) / (6.2832 * v2), glint = p_ * (0.02 + 0.98 * pow(1.0 - max(dot(-V, H), 0.0), 5.0)) / (4.0 * max(cosv, 0.10) * pow(max(H.y, 0.2), 4.0));
  ${lite ? '' : 'glint *= 0.35 + 1.9 * smoothstep(0.50, 0.78, texture2D(uNoise, w.xz / 2.7 + t * vec2(0.19, -0.13)).a) * (1.0 - far) + 0.75 * far;'}
  col = mix(col, sky, Fr) + uSunColor * uSunI * sun * min(glint, ${lite ? '3.0' : '11.0'});
  // foam: on the waves that break on the land, left lying behind them, round the rocks, and here and there on a crest out at sea
  float f = 0.4833 * g + 1.05 * t + 1.6 * sin(w.x * 0.031 + w.z * 0.017) + 0.9 * sin(w.x * 0.083 - w.z * 0.061), ph = fract(f * 0.15915 - 0.25 + 0.05 * (m1.b - 0.5)), lace = texture2D(uLace, w.xz / 6.3 + 0.6 * s).r, fine = texture2D(uLace, w.xz / 2.3 - 0.4 * s).r, near_ = exp(-g / 15.0) * e;
  float crest = (smoothstep(0.90, 0.99, ph) + smoothstep(0.10, 0.0, ph)) * smoothstep(0.34, 0.62, texture2D(uNoise, w.xz / 29.0 + t * 0.008).r + 0.35 * near_), foam = near_ * (crest * (0.55 + 0.75 * lace) + exp(-ph * 4.2) * (0.20 + 0.95 * lace) * 0.85), line = smoothstep(0.10, 0.015, deep) * smoothstep(-0.02, 0.02, deep) * (0.25 + 0.75 * fine) * step(g, 40.0);
  float rocky = smoothstep(0.35, 0.75, c.z) * smoothstep(9.0, 1.0, g) * e; foam += rocky * (0.25 + 0.95 * fine) * (0.5 + 0.5 * sin(t * 1.7 + w.x * 0.33 + w.z * 0.27)); { float pil = smoothstep(0.86, 1.0, c.z) * e; foam += pil * pil * (0.16 + 1.25 * fine * (0.35 + 0.9 * lace)) * (0.62 + 0.38 * sin(t * 1.5 + w.x * 0.41 - w.z * 0.37)); }   // (pil: round the pillars of rock)
  foam = max(foam * smoothstep(0.02, 0.12, deep), line * (0.16 + 0.64 * e)); float cap = smoothstep(0.70, 0.86, texture2D(uNoise, w.xz / 23.0 + t * vec2(0.012, -0.020)).g * 0.7 + 0.42 * big.g) * smoothstep(0.05, 0.50, vUp + 0.34 * far) * e * (1.0 - smoothstep(500.0, 1800.0, dist)) * smoothstep(4.0, 12.0, d); foam += cap * (0.25 + 0.9 * lace) * 0.9;
  foam = smoothstep(0.16, 0.78, foam) * (0.72 + 0.28 * fine); col = mix(col, vec3(0.80, 0.84, 0.84) * (L * (uSunDir.y * 0.85 + 0.22) + uSkyAmb * 0.9), clamp(foam, 0.0, 0.94));
  ${near ? 'col = seaBrim(w, col, L, light);' : ''}
  gl_FragColor = vec4(applyAerial(col, w), smoothstep(0.0, 0.085, deep + 0.05 * foam));
}`;

/** near: more words for both programs { glsl, uniforms }; under: there is a way down into it (tube.js, under.js); mirror: what stands over it (render/flatmirror.js) */
export function createSea({ G, scene, renderer, cfg, near = null, under = false, mirror = null }) {
  const t0 = performance.now(), [ripple, lace] = pictures(), C = chart(G), lite = !!cfg.lite, na = lite ? 96 : cfg.tier === 'low' ? 112 : 160, nr = lite ? 46 : cfg.tier === 'low' ? 56 : 76, P = new Float32Array((na + 1) * (nr + 1) * 2), I = [];
  const far = [0]; for (let j = 1; j <= nr; j++) far.push(0.9 * (Math.exp(j / nr * 7.2) - 1) / (Math.exp(1 / nr * 7.2) - 1) * (1 / (1 + 0))); const last = far[nr], k0 = Math.log(62000 / last) / nr; for (let j = 1; j <= nr; j++) far[j] *= Math.exp(k0 * j);
  for (let j = 0, k = 0; j <= nr; j++) for (let i = 0; i <= na; i++, k++) { P[k * 2] = (i + (j % 2) * 0.5) / na * TAU; P[k * 2 + 1] = far[j]; if (i < na && j < nr) { const a = k, b = k + 1, c = k + na + 1, d = c + 1; if (j) I.push(a, c, b); I.push(b, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('aR', new THREE.BufferAttribute(P, 2)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((na + 1) * (nr + 1) * 3), 3)); g.setIndex(I);
  const own = { uChart: { value: C.texture }, uRipple: { value: ripple }, uLace: { value: lace } }, mat = new THREE.ShaderMaterial({ name: 'Sea', uniforms: { ...U, ...own, ...(near && near.uniforms), ...(mirror && mirror.uniforms) }, vertexShader: VS(near && near.glsl), fragmentShader: FS(near && near.glsl, lite, under, !!mirror), transparent: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'sea'; mesh.frustumCulled = false; mesh.renderOrder = -5; mesh.castShadow = false; scene.add(mesh); console.info('sea', (performance.now() - t0).toFixed(0), 'ms', na, 'x', nr);
  const at = (x, z) => { const i = clamp(Math.round((x + 1900) / 4), 0, COLS - 1), j = clamp(Math.round((z + 1900) / 4), 0, COLS - 1), k = (j * COLS + i) * 4, m = C.map; return swell(x, z, U.uWxTime.value, (m[k] / 255) ** 2 * 30, m[k + 1] / 255 * 102, m[k + 3] / 255); };
  return { mesh, mat, uniforms: own, at, chart: C };
}
