// Under the sea: the tube of glass that the road runs through, the two great shells it begins and ends in, the light down there, and the place for everything one sees
// through the glass (sealife.js: what swims, reef.js: what stands and grows). All of it drawn for this game.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { Kit } from '../world/kit.js';
import { PAINT, sheet } from './things.js';
import { dice } from './masonry.js';
import { EYE, OVER, GLOWS } from './deep.js';
import { createSealife } from './sealife.js';
import { createReef } from './reef.js';
import { SWELL_GLSL } from './sea.js';
import { LEN, TUBE, TUBE_GLSL, LOOK_GLSL, dip, spot, headAt, inTube, gloom } from './tube.js';

const { R, UP, FLOOR, u0: U0, u1: U1 } = TUBE, SIDE = Math.acos((FLOOR - UP) / R), EDGE = R * Math.sin(SIDE);   // how far round from the top the glass goes, and where it meets the floor
/** for the paints of everything in this world (soil.js): a place under the sea is not seen through air */
export const seaAir = () => ({ uniforms: EYE, glsl: TUBE_GLSL + LOOK_GLSL, call: (col, haze) => `(vAerialWorld.y < 0.02 ? seaLook(${col}, vAerialWorld) : ${haze})` });
/** kinds of paint only the sea has: lamps of the tube (brighter when the deep wakes up), mother of pearl */
export const SEALIGHT = 30, PEARL = 31, PATH = 32;
export const PEARL_C = [0.66, 0.67, 0.645], BRASS = [0.56, 0.40, 0.17], LAMPS = [0.42, 1.00, 0.90];
export const UNDER_PAINT = /* glsl */`
        else if (kK == ${SEALIGHT}.0) { kR = 0.4; por = 0.0; }
        else if (kK == ${PEARL}.0) { float a = abs(fract(kG.x) - 0.5) * 2.0, r = kG.y; vec3 rose = mix(vec3(0.78, 0.44, 0.36), vec3(0.80, 0.66, 0.50), smoothstep(0.0, 0.75, a)), pale = vec3(0.80, 0.76, 0.68); al *= mix(pale, rose, smoothstep(0.10, 0.85, r) * (0.55 + 0.45 * sin(r * 21.0 + 1.5 * n.g))) * (0.90 + 0.16 * n.g); al *= 1.0 + 0.07 * vec3(sin(n.b * 12.0), sin(n.b * 12.0 + 2.1), sin(n.b * 12.0 + 4.2)); al *= 1.0 - 0.30 * smoothstep(0.16, 0.0, a); kR = 0.28; por = 0.0; }
        else if (kK == ${PATH}.0) {   // like the inside of a shell; every line of it runs along the road: nothing that could flicker
          vec4 m_ = texture2D(uNoise, kG * 0.061), g_ = texture2D(uNoise, vec2(kG.x * 0.83, kG.y * 0.021)); float a = abs(kG.x), fu = max(fwidth(kG.x), 0.0015), p = m_.b * 7.0 + kG.x * 0.5; al = mix(vec3(0.168, 0.212, 0.216), vec3(0.262, 0.290, 0.284), smoothstep(0.3, 0.7, m_.g)) * (0.90 + 0.18 * g_.g) * (1.0 + 0.085 * vec3(sin(p), sin(p + 2.1), sin(p + 4.2)));
          float wave = kG.x - 0.17 * sin(kG.y * 0.5236), band = smoothstep(2.02 - fu, 2.02 + fu, a) * (1.0 - smoothstep(2.74 - fu, 2.74 + fu, a)), gold = (1.0 - smoothstep(0.014, 0.014 + fu * 1.5, abs(a - 1.94))) + (1.0 - smoothstep(0.014, 0.014 + fu * 1.5, abs(a - 2.82))), mid = 1.0 - smoothstep(0.055, 0.055 + fu * 1.5, abs(wave)), rim = 1.0 - smoothstep(0.012, 0.012 + fu * 1.5, abs(abs(wave) - 0.085));
          al = mix(al, vec3(0.012, 0.090, 0.118) * (0.70 + 0.6 * g_.g + 0.35 * m_.a), max(band, mid) * 0.92); al = mix(al, vec3(0.520, 0.350, 0.130), min(gold + rim, 1.0) * clamp(0.030 / fu, 0.0, 1.0) * 0.92); kR = 0.30 + 0.20 * g_.g; por = 0.0; }`,
  UNDER_GLOW = /* glsl */`\n { vec3 g_ = vec3(0.0); if (kK == ${SEALIGHT}.0) g_ = kC * (1.5 + 3.2 * smoothstep(0.0, 1.0, awakeAt(vAerialWorld.xz, 12.0)));`, UNDER_GLOW_END = ' if (vAerialWorld.y < 0.02) seaGlow += g_; else totalEmissiveRadiance += g_; }', UNDER_PARS = '\n#define SEA_GLOWS\nvec3 seaGlow = vec3(0.0);\n';

// ---------------------------------------------------------------- the tube
/** a line of points [to the left, above the road] pulled along the road from a to b; seen from above its front is up when the points go from right to left */
function sweep(K, a, b, step, shape, col, kind, flip = false) { const n = Math.max(1, Math.round((b - a) / step)); sheet(K, shape.map(([o, y]) => Array.from({ length: n + 1 }, (_, i) => spot(a + (b - a) * i / n, o, y))), col, kind, (i, j) => [a + (b - a) * i / n, j * 0.3], { flip, smooth: false }); return K; }
const round = (o, y, r, n = 6) => Array.from({ length: n + 1 }, (_, i) => [o + r * Math.cos(i / n * Math.PI * 2), y + r * Math.sin(i / n * Math.PI * 2)]);
/** the floor one rides on, kerbs with a line of light in them, the keel under it, the rail the glass stands on */
function floorPiece(a, b) {
  const K = new Kit(), st = 6, dark = [0.15, 0.19, 0.20]; { const n = Math.round((b - a) / 3), P = [], I = [], uv = [], at = (i) => a + (b - a) * i / n; for (let i = 0; i <= n; i++) for (const o of [3.172, 0, -3.172]) P.push(...spot(at(i), o, 0)); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const q = i * 3 + j; I.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); } for (const q of I) uv.push([3.172, 0, -3.172][q % 3], at(Math.floor(q / 3))); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); K.add(g, [1, 1, 1], PATH, { uv }); } for (const s of [1, -1]) { const m = (L) => L.map(([o, y]) => [o * s, y]), f = s < 0; sweep(K, a, b, st, m([[3.17, 0.0], [3.17, 0.075]]), PEARL_C, PAINT, f); sweep(K, a, b, st, m([[3.168, 0.075], [3.182, 0.125]]), LAMPS, SEALIGHT, f); sweep(K, a, b, st, m([[3.17, 0.125], [3.20, 0.18], [3.40, 0.18], [3.44, 0.14], [3.44, FLOOR]]), PEARL_C, PAINT, f); sweep(K, a, b, st, m(round(EDGE, FLOOR, 0.085)), PEARL_C, PAINT, f); }
  sweep(K, a, b, st, [[3.44, FLOOR + 0.02], [3.0, -0.72], [1.2, -0.95], [-1.2, -0.95], [-3.0, -0.72], [-3.44, FLOOR + 0.02]], dark, PAINT, true); return K;
}
const ribShape = (r, t, n, m) => { const g = new THREE.TorusGeometry(r, t, n, m, SIDE * 2); g.rotateZ(Math.PI / 2 - SIDE); g.translate(0, UP, 0); return g; };
const rib = (lite) => { const K = new Kit(); K.add(ribShape(R + 0.03, 0.075, lite ? 4 : 7, lite ? 18 : 52), PEARL_C, PAINT); return K; };
const ribBig = (lite) => { const K = new Kit(); K.add(ribShape(R + 0.03, 0.15, lite ? 5 : 9, lite ? 20 : 60), PEARL_C, PAINT); K.add(ribShape(R - 0.125, 0.030, 4, lite ? 20 : 60), LAMPS, SEALIGHT); return K; };

/** the shell one rides into: a scallop that stands open, fluted, with a pearl of light between every two of its rays. Its front looks to -z */
function shell() {
  const K = new Kit(), N = 17, TO = 2.16, nj = N * 6, ni = 9, at = (t, ph) => { const f = Math.pow(Math.abs(Math.cos(ph / TO * N * Math.PI / 2)), 0.8), r = R - 0.16 + t * (2.25 + 0.62 * f * t), z = -(0.10 + 1.75 * Math.sin(t * 1.30)) - 0.24 * f * Math.sin(t * Math.PI * 0.72); return [r * Math.sin(ph), UP + r * Math.cos(ph), z]; };
  const rows = [], back = []; for (let i = 0; i <= ni; i++) rows.push(Array.from({ length: nj + 1 }, (_, j) => at(i / ni, TO * (1 - 2 * j / nj)))); for (const [t, z] of [[1, 0], [0.96, 0.42], [0.5, 0.85], [0, 0.5]]) back.push(Array.from({ length: nj + 1 }, (_, j) => { const p = at(t, TO * (1 - 2 * j / nj)); return [p[0], p[1], t === 1 ? p[2] : p[2] * (t > 0.9 ? 1 : 0.4) + z]; }));
  const uv = (g) => g.flatMap((q) => q), flat = (L, v) => { const o = []; for (let i = 0; i + 1 < L.length; i++) for (let j = 0; j < nj; j++) { const a = [j / 6 + 0.5, v(i)], b = [(j + 1) / 6 + 0.5, v(i)], c = [j / 6 + 0.5, v(i + 1)], d = [(j + 1) / 6 + 0.5, v(i + 1)]; o.push(...uv([a, b, c, b, d, c])); } return o; };
  const lay = (L, v) => { const P = new Float32Array(L.length * (nj + 1) * 3), I = []; L.forEach((r, i) => r.forEach((p, j) => P.set(p, (i * (nj + 1) + j) * 3))); for (let i = 0; i + 1 < L.length; i++) for (let j = 0; j < nj; j++) { const a = i * (nj + 1) + j, b = a + 1, c = a + nj + 1, d = c + 1; I.push(a, b, c, b, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); K.add(g, [1, 1, 1], PEARL, { uv: flat(L, v) }); };
  lay(rows, (i) => i / ni); lay(back, () => 0.12);
  for (let j = 0; j < N; j++) { const ph = TO * (1 - 2 * (j + 0.5) / N) * 1.0; if (Math.abs(ph) > 1.95) continue; const p = at(1.0, ph); K.ball(0.17, p[0] * 1.015, UP + (p[1] - UP) * 1.015, p[2] - 0.02, [0.85, 1.0, 0.92], SEALIGHT, 10, 8); }
  const ring = new THREE.TorusGeometry(R - 0.05, 0.20, 8, 64, TO * 2); ring.rotateZ(Math.PI / 2 - TO); ring.translate(0, UP, 0.05); K.add(ring, BRASS, PAINT); return K;
}

/** the glass itself: nearly nothing where one looks straight through it, a little of the light round about where one looks along it, and a bright line where the sea touches it */
function glass(sea, lite) {
  const nu = lite ? 92 : 184, na = lite ? 18 : 34, P = [], N = [], T = [], I = [], row = (list) => { const o = P.length / 3, n = list.length; for (let i = 0; i <= nu; i++) { const u = U0 + (U1 - U0) * i / nu; for (const [q, y, a, m] of list) { P.push(...spot(u, q, y)); const h = headAt(u); N.push(Math.cos(h) * m, a === 9 ? 1 : Math.cos(a), -Math.sin(h) * m); T.push(u, a); } } for (let i = 0; i < nu; i++) for (let j = 0; j + 1 < n; j++) { const a = o + i * n + j, b = a + 1, c = a + n, d = c + 1; I.push(a, c, b, b, c, d); } };
  row(Array.from({ length: na + 1 }, (_, j) => { const a = SIDE * (1 - 2 * j / na); return [R * Math.sin(a), UP + R * Math.cos(a), a, Math.sin(a)]; })); for (const s of [1, -1]) row([[3.44 * s, FLOOR, 9, 0], [EDGE * s, FLOOR, 9, 0]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({ name: 'Glass', ...OVER, side: THREE.DoubleSide, uniforms: { ...U, ...EYE, uChart: sea.uniforms.uChart }, vertexShader: 'attribute vec2 aT; varying vec3 vW, vN; varying vec2 vT; void main() { vW = position; vN = normal; vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
#include <common>
varying vec3 vW, vN; varying vec2 vT; uniform sampler2D uNoise, uChart; uniform float uWxTime; ${AERIAL_GLSL} ${GRID_GLSL} ${SWELL_GLSL} ${TUBE_GLSL} ${LOOK_GLSL}
void main() {
  vec3 V = vW - cameraPosition; float d = length(V); V /= max(d, 1e-3); vec3 N = normalize(vN), R = reflect(V, N); float flat_ = step(8.0, vT.y), Fr = 0.03 + 0.97 * pow(1.0 - abs(dot(V, N)), 5.0), deep = max(-vW.y, 0.0), dark = tbGloom(vT.x), in_ = uEye.x;
  vec3 m = mix(vec3(0.004, 0.060, 0.085), vec3(0.200, 0.620, 0.720), smoothstep(-0.45, 0.95, R.y)) * mix(dark, 1.0, 0.25) * exp(-deep * vec3(0.060, 0.024, 0.016)); if (vW.y > 0.0) m = mix(m, skyLUT(normalize(vec3(R.x, abs(R.y) + 0.05, R.z))) * 0.75, 0.85);
  float a = clamp(Fr * 0.62 + 0.012, 0.0, 0.50), smear = texture2D(uNoise, vec2(vT.x * 0.11, vT.y * 1.7)).g; a *= 0.80 + 0.45 * smear;
  float s = (1.0 - flat_) * (exp(-pow((abs(vT.y) - 1.36) / 0.045, 2.0)) + 0.5 * exp(-pow((abs(vT.y) - 1.05) / 0.075, 2.0))); m += vec3(0.42, 1.00, 0.90) * s * (0.35 + 0.65 * (1.0 - dark)); a = max(a, s * 0.16 * (0.4 + 0.6 * smear));   // the lines of light along the floor, mirrored in the glass
  vec4 c = textureLod(uChart, gridUV(vW.xz), 0.0); float y = swell(vW.xz, uWxTime, c.x * c.x * 30.0, c.y * 102.0, c.a), e = vW.y - y, px = max(fwidth(vW.y), 0.004), l = (1.0 - flat_) * (smoothstep(0.028 + px, 0.0, abs(e)) + 0.45 * smoothstep(0.16, 0.0, e) * step(0.0, e) * smear); m = mix(m, vec3(0.80, 0.96, 0.96), clamp(l, 0.0, 1.0)); a = max(a, clamp(l, 0.0, 1.0) * 0.62);
  if (in_ < 0.5 && cameraPosition.y < 0.0) { m *= exp(-SEA_EX * d); a *= exp(-0.02 * d); } gl_FragColor = vec4(m, a);
}` });
  const q = new THREE.Mesh(g, mat); q.name = 'glass'; q.renderOrder = 4; q.frustumCulled = false; return q;
}

// ---------------------------------------------------------------- the light down there
/** what the sky is above the water: the water itself, all round the camera (everything further away than this has long gone into the blue) */
function backdrop(sea) { const m = new THREE.Mesh(new THREE.SphereGeometry(236, 24, 16), new THREE.ShaderMaterial({ name: 'Blue', side: THREE.BackSide, uniforms: { ...U, ...EYE, uChart: sea.uniforms.uChart }, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }', fragmentShader: `#include <common>\nvarying vec3 vD; uniform sampler2D uNoise, uChart; uniform float uWxTime; uniform vec3 uSunDir; ${GRID_GLSL} ${SWELL_GLSL} ${TUBE_GLSL} ${LOOK_GLSL} void main() { vec3 d = normalize(vD);
 if (uEye.x > 0.5) { vec3 o = cameraPosition - uEyeC, p = o - uEyeT * dot(o, uEyeT), q = d - uEyeT * dot(d, uEyeT); float a = max(dot(q, q), 1e-4), b = dot(p, q), c = dot(p, p) - TB_R * TB_R, t = min((-b + sqrt(max(b * b - a * c, 0.0))) / a, 160.0); if (cameraPosition.y + d.y * t > -1.6) { for (int i = 0; i < 3; i++) { vec3 k = tbAt(cameraPosition + d * t); t = clamp(t + (TB_R - length(k.yz)) / max(sqrt(a), 0.06), 0.1, 200.0); } vec3 e = cameraPosition + d * t; vec4 k = textureLod(uChart, gridUV(e.xz), 0.0); if (e.y > swell(e.xz, uWxTime, k.x * k.x * 30.0, k.y * 102.0, k.a)) discard; } }   // (up there one sees the sky)
 gl_FragColor = vec4(seaVeil(-cameraPosition.y, d.y, 420.0, uEye.y), 1.0); }` })); m.name = 'blue'; m.frustumCulled = false; m.renderOrder = -2; m.visible = false; return m; }
/** beams of light that stand slanting in the water, as the waves above let them through */
function beams(n) {
  const g = new THREE.InstancedBufferGeometry(), A = [], B = [], r = dice(515), sun = U.uSunDir.value, k = Math.sin(Math.acos(Math.max(0.1, sun.y))) / 1.333, h = Math.hypot(sun.x, sun.z) || 1, D = new THREE.Vector3(-sun.x / h * k, -Math.sqrt(1 - k * k), -sun.z / h * k);
  for (let i = 0; i < n; i++) { const left = i % 2 === 0, u = i % 5 < 3 ? 70 + 250 * r() : 490 + 210 * r(), L = 17 + 9 * r(), o = left ? 7.5 + 20 * r() : -(7.5 + L * Math.abs(D.z) + 17 * r()), p = spot(u, o, 0); A.push(p[0], -0.1, p[2], L); B.push(1.5 + 3.4 * r() * r(), r() * 40, 0.5 + 0.5 * r(), u); }
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'Beams', ...GLOWS, side: THREE.DoubleSide, uniforms: { ...U, ...EYE, uD: { value: D } }, vertexShader: /* glsl */`
attribute vec4 aA, aB; uniform vec3 uD; varying vec3 vW; varying vec4 vQ; uniform float uWxTime;
void main() { vec3 m = aA.xyz + uD * aA.w * 0.5, s = normalize(cross(uD, m - cameraPosition)); float w = aB.x * (0.8 + 0.5 * position.y), sway = 0.5 * sin(uWxTime * 0.23 + aB.y); vW = aA.xyz + uD * aA.w * position.y + s * (position.x * w + sway); vQ = vec4(position.x, position.y, aB.y, aB.z); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`, fragmentShader: /* glsl */`
#include <common>
varying vec3 vW; varying vec4 vQ; uniform sampler2D uNoise; uniform float uWxTime; uniform vec3 uSunDir; ${TUBE_GLSL} ${LOOK_GLSL}
void main() { vec3 v = vW - cameraPosition; float d = length(v), way = seaWay(v / d, d, false), x = 1.0 - vQ.x * vQ.x; x *= x; float n = texture2D(uNoise, vec2(vQ.x * 0.19 + vQ.z, uWxTime * 0.011 + vQ.z * 0.3)).g, b = 0.45 + 0.55 * sin(uWxTime * (0.31 + 0.2 * vQ.w) + vQ.z * 3.0);
  float a = x * pow(1.0 - vQ.y, 1.4) * smoothstep(0.0, 0.06, vQ.y) * smoothstep(0.34, 0.66, n) * max(b, 0.0) * smoothstep(3.0, 11.0, way) * tbGloom(tbAt(vW).x); gl_FragColor = vec4(vec3(0.30, 0.86, 0.90) * exp(-SEA_EX * way * 0.9) * uEye.z, a * 0.66); }` })); m.name = 'beams'; m.frustumCulled = false; m.renderOrder = 2; m.visible = false; return m;
}
/** bubbles that rise in strings out of the sand */
function bubbles(list, per) {
  const g = new THREE.InstancedBufferGeometry(), A = [], B = [], r = dice(919); for (const q of list) for (let i = 0; i < per; i++) { A.push(q.x, q.y, q.z, q.h); B.push(i / per + 0.02 * r(), 0.020 + 0.055 * r() * r(), r() * 6.3, 0.75 + 0.5 * r()); }
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.instanceCount = A.length / 4;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'Bubbles', ...OVER, uniforms: { ...U, ...EYE }, vertexShader: /* glsl */`
attribute vec4 aA, aB; varying vec3 vW; varying vec3 vQ; uniform float uWxTime;
void main() { float t = fract(aB.x + uWxTime * 0.95 * aB.w / aA.w), y = t * aA.w, s = aB.y * (0.55 + 0.9 * t); vec3 c = aA.xyz + vec3(sin(y * 1.9 + aB.z) * 0.10 * sqrt(y), y, cos(y * 2.3 + aB.z * 1.7) * 0.10 * sqrt(y)); vec4 v = viewMatrix * vec4(c, 1.0); v.xy += position.xy * s * vec2(1.0 + 0.16 * sin(y * 7.0), 1.0 - 0.16 * sin(y * 7.0)); vW = c; vQ = vec3(position.xy, smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.97, t)); gl_Position = projectionMatrix * v; }`, fragmentShader: /* glsl */`
#include <common>
varying vec3 vW; varying vec3 vQ; uniform sampler2D uNoise; uniform float uWxTime; uniform vec3 uSunDir; ${TUBE_GLSL} ${LOOK_GLSL}
void main() { float r = length(vQ.xy); if (r > 1.0) discard; vec3 v = vW - cameraPosition; float d = length(v), way = seaWay(v / d, d, false), rim = smoothstep(0.55, 0.97, r), spot_ = smoothstep(0.34, 0.10, length(vQ.xy - vec2(-0.34, 0.42))); vec3 c = mix(vec3(0.30, 0.78, 0.86), vec3(0.85, 1.0, 1.0), spot_) * uEye.z * (0.35 + 0.65 * tbGloom(tbAt(vW).x)); gl_FragColor = vec4(c * exp(-SEA_EX * way) + seaVeil(-cameraPosition.y, v.y / d, way, uEye.y), (0.07 + 0.62 * rim * (0.6 + 0.4 * vQ.y) + 0.8 * spot_) * vQ.z); }` })); m.name = 'bubbles'; m.frustumCulled = false; m.renderOrder = 3; m.visible = false; return m;
}

/** what nobody can see from down there */
const DRY = new Set(['roads', 'buildings', 'fleet', 'furniture', 'streetlife', 'trees', 'range', 'grass', 'dinghies', 'fishing boats', 'yachts', 'regatta', 'three-master', 'gate', 'drift', 'humans', 'dogs', 'birds', 'signs']);

/** -> step(dt), draw(camera), hall(p, at): keeps a camera inside; deep: everything above the water may be left out of the picture */
export async function createUnder({ G, scene, cfg, Y, sea, hf, rest = async () => {} }) {
  const lite = !!cfg.lite || cfg.tier === 'low', group = new THREE.Group(); group.name = 'under'; scene.add(group); const near = 300;
  for (let a = U0, n = 8, i = 0; i < n; i++) { const w = (U1 - U0) / n; Y.put(floorPiece(a + w * i, a + w * (i + 1)), { near, shadow: false, name: 'tube floor' }); } await rest();
  const small = [], big = [], NR = 92; for (let i = 0; i <= NR; i++) { const u = U0 + 0.4 + (U1 - U0 - 0.8) * i / NR, p = spot(u), g = (dip(u + 1) - dip(u - 1)) / 2; (i % 4 === 2 ? big : small).push({ x: p[0], y: p[1], z: p[2], yaw: headAt(u), tilt: -Math.atan(g) }); } Y.many(rib(lite), small, { near: 190, shadow: false, name: 'ribs', part: 6 }); Y.many(ribBig(lite), big, { near: 230, shadow: false, name: 'big ribs', part: 4 });
  { const S = shell(), a = spot(U0), b = spot(U1); Y.many(S, [{ x: a[0], y: a[1], z: a[2], yaw: headAt(U0) }, { x: b[0], y: b[1], z: b[2], yaw: headAt(U1) + Math.PI }], { near: 1500, name: 'shells', part: 1 }); } await rest();
  const pane = glass(sea, lite), blue = backdrop(sea), light = beams(lite ? 30 : 84), vents = []; { const r = dice(77); for (let i = 0; i < (lite ? 8 : 18); i++) { const u = 60 + 640 * (i + r()) / (lite ? 8 : 18), p = spot(u, (i % 2 ? 1 : -1) * (6.6 + 5 * r())), y = hf.sample(p[0], p[2]); if (y < -3 && y > -30) vents.push({ x: p[0], y: y + 0.05, z: p[2], h: -y - 0.1 }); } } const air = bubbles(vents, lite ? 9 : 16); group.add(pane, blue, light, air);
  const reef = await createReef({ G, scene, cfg, hf, Y, rest }); await rest(); const life = createSealife({ G, scene, cfg, hf }); scene.add(life.group, life.outer); await rest();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), self = { group, deep: false, inside: false, wet: false, u: -1, dry: null, parts: { pane, blue, light, air }, life, reef,
    step(dt) { life.step(dt); },
    /** at: where the rider is */
    draw(camera, at) {
      const p = camera.position, [u, o, y] = inTube(p.x, p.y, p.z), in_ = u > U0 - 0.2 && u < U1 + 0.2 && o * o + y * y < R * R, by = u > -40 && u < LEN + 40 && Math.abs(o) < 260, wet = p.y < 0 && by; EYE.uEye.value.set(in_ ? 1 : 0, by ? gloom(u) : 1, 1, 0); A.set(...spot(u, 0, UP)); EYE.uEyeC.value.copy(A); B.set(...spot(u + 1, 0, UP)).sub(A).normalize(); EYE.uEyeT.value.copy(B);
      self.inside = in_; self.wet = in_ && p.y < 1.0 || wet; self.u = u; const deep = wet && dip(u) + UP + R < -0.7 && p.y < -1.2; blue.visible = wet && p.y < -0.4; light.visible = air.visible = by && Math.abs(o) < 60; pane.visible = by || p.y > 0; reef.draw(Math.abs(o) < 110 && p.y < 16 ? u : -999); { const q = at ? inTube(at.x, at.y, at.z) : [u, 0]; life.draw(Math.abs(q[1]) < 30 ? { u: q[0] } : null); }
      if (deep && !self.dry) self.dry = scene.children.filter((o) => DRY.has(o.name)).map((o) => ({ o, was: true }));
      if (deep !== self.deep) { self.deep = deep; for (const q of self.dry) if (deep) { q.was = q.o.visible; q.o.visible = false; } else q.o.visible = q.was; } else if (deep) for (const q of self.dry) if (q.o.visible) { q.was = true; q.o.visible = false; }
    },
    /** a camera that would be outside the glass is brought in; before the tube begins and after it the way in is as wide as a funnel. at: where the rider is */
    hall(p, at) { const [v] = inTube(at.x, at.y, at.z); if (v < U0 - 26 || v > U1 + 26) return; const [u, o, y] = inTube(p.x, p.y, p.z), out = Math.max(0, U0 - u, u - U1); if (out > 24 || Math.abs(o) > 60) return; const lim = R - 0.9 + out * 1.1, q = Math.hypot(o, y), k = q > lim ? lim / q : 1, no = o * k, ny = Math.max(y * k, 0.5 - UP); const s = spot(u, no, UP + ny); p.set(s[0], s[1], s[2]); },
  };
  return self;
}
