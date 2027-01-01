// Hot-air balloons. Those on the meadow lie there as limp cloth until somebody lights their fires: the envelope fills, sits up over its basket and floats away. Others
// have been in the sky for a while. All of them are one shape drawn many times; the graphics chip does the folding.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { Kit, IRON } from '../world/kit.js';
import { awakeNow } from './wake.js';
import { material, WOOD, THATCH, GLOW } from './things.js';

const TAU = Math.PI * 2, TALL = 19, WIDE = 8.3, FOOT = 4.6;   // the envelope: how high, its radius, its mouth above the floor of the basket
const CREAM = [0.82, 0.74, 0.58], DYES = [
  [[0.25, 0.095, 0.52], CREAM, 0], [[0.84, 0.42, 0.045], [0.62, 0.050, 0.035], 1], [[0.050, 0.34, 0.42], CREAM, 2], [[0.66, 0.045, 0.040], CREAM, 0], [[0.56, 0.20, 0.50], [0.88, 0.56, 0.20], 3], [[0.055, 0.105, 0.38], [0.90, 0.60, 0.12], 4], [[0.86, 0.60, 0.10], [0.25, 0.095, 0.52], 2], [[0.16, 0.36, 0.16], CREAM, 1], [[0.80, 0.26, 0.14], [0.90, 0.66, 0.20], 4], [[0.36, 0.22, 0.66], [0.72, 0.50, 0.74], 3],
];
const AHEAD = 150;   // so many metres before you reach it a balloon begins to fill: it has to be in the sky when you get there
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function envelope(seg, ring) {
  const P = [], I = [], r = (t) => { const a = Math.min(1, t / 0.60), b = Math.max(0, (t - 0.60) / 0.40); return b > 0 ? WIDE * Math.sqrt(Math.max(0, 1 - b * b)) : 1.15 + (WIDE - 1.15) * Math.pow(Math.sin(a * Math.PI / 2), 1.12); };
  for (let j = 0; j <= ring; j++) { const t = Math.pow(j / ring, 0.92), q = j === ring ? 0 : r(t); for (let i = 0; i <= seg; i++) { const a = i / seg * TAU; P.push(Math.cos(a) * q, t * TALL, Math.sin(a) * q, i / seg, t); } }
  for (let j = 0; j < ring; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.InstancedBufferGeometry(), n = P.length / 5, p = new Float32Array(n * 3), u = new Float32Array(n * 2); for (let i = 0; i < n; i++) { p.set(P.slice(i * 5, i * 5 + 3), i * 3); u.set(P.slice(i * 5 + 3, i * 5 + 5), i * 2); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** the basket, its frame and its ropes; the floor at y = 0 */
function basket() {
  const K = new Kit(), W = [0.34, 0.20, 0.095]; for (const s of [-1, 1]) { K.box(1.5, 1.1, 0.07, 0, 0.55, s * 0.62, W, THATCH); K.box(0.07, 1.1, 1.24, s * 0.72, 0.55, 0, W, THATCH); K.rod([-0.78, 1.12, s * 0.62], [0.78, 1.12, s * 0.62], 0.065, [0.20, 0.10, 0.05], WOOD, 6, { caps: true }); K.rod([s * 0.72, 1.12, -0.62], [s * 0.72, 1.12, 0.62], 0.065, [0.20, 0.10, 0.05], WOOD, 6, { caps: true }); } K.box(1.5, 0.10, 1.24, 0, 0.05, 0, W, WOOD);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { K.rod([x * 0.68, 1.1, z * 0.58], [x * 0.42, 2.75, z * 0.36], 0.022, [0.10, 0.09, 0.08], IRON, 5); K.rod([x * 0.42, 2.75, z * 0.36], [x * 0.80, FOOT + 0.05, z * 0.80], 0.011, [0.10, 0.09, 0.08], IRON, 3); } K.box(0.90, 0.05, 0.78, 0, 2.74, 0, [0.12, 0.11, 0.10], IRON); for (const x of [-0.18, 0.18]) K.cyl(0.10, 0.13, 0.30, x, 2.78, 0, [0.30, 0.28, 0.26], IRON, 9); return K;
}
const flame = () => { const K = new Kit(); for (const x of [-0.18, 0.18]) { K.lathe([[0.02, 0], [0.13, 0.30], [0.11, 0.85], [0.01, 1.9]], x, 0, 0, [1.0, 0.46, 0.12], GLOW, 8); K.lathe([[0.02, 0], [0.07, 0.22], [0.01, 1.0]], x, 0, 0.02, [0.5, 0.7, 1.0], GLOW, 6); } return K; };

const VS = /* glsl */`
#include <common>
attribute vec4 iA; attribute vec4 iB; attribute vec3 iC; attribute vec3 iD; uniform float uWxTime; varying vec3 vW, vN, vC, vD; varying vec2 vU; varying vec4 vB;
void main() {
  // iA: where the mouth is, and how it is turned; iB: how full it is, its fire, its pattern, a number of its own
  float f = iB.x, full = smoothstep(0.02, 0.62, f), up = smoothstep(0.46, 0.94, f); vec3 p = position, n = normal; float t = uv.y, a = uv.x * 6.28319, wob = iB.w * 6.28;
  // limp: the cloth lies in long folds beside the basket; half full it is a whale on its side; then it sits up
  float fold = (sin(a * 7.0 + t * 9.0 + wob) * 0.5 + sin(a * 3.0 - t * 14.0) * 0.5) * (1.0 - full); p.xz *= mix(0.55, 1.0, full) * (1.0 + 0.10 * fold); p.xz *= 1.0 + 0.016 * sin(uWxTime * 1.3 + t * 5.0 + a * 2.0 + wob) * (1.0 - 0.6 * up);
  float lean = (1.0 - up) * 1.52; float c = cos(lean), s = sin(lean); vec3 q = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c), m = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);
  float flat_ = mix(0.055, 1.0, full), lift = mix(0.0, 1.0, full); q.y = (q.y + (1.0 - up) * 8.3 * lift * smoothstep(0.0, 0.25, t)) * mix(flat_, 1.0, up) - (1.0 - up) * ${(FOOT - 0.35).toFixed(2)} * smoothstep(0.0, 0.10, t); q.y += (1.0 - full) * (0.20 + 0.28 * fold) * smoothstep(0.0, 0.1, t); m.y /= max(flat_, 0.2); m = normalize(m + 0.6 * (1.0 - full) * vec3(sin(a * 7.0), 0.6, cos(t * 17.0)));
  float k = cos(iA.w), z = sin(iA.w); q = vec3(q.x * k + q.z * z, q.y, -q.x * z + q.z * k); m = vec3(m.x * k + m.z * z, m.y, -m.x * z + m.z * k); vW = iA.xyz + q; vN = m; vC = iC; vD = iD; vU = uv; vB = iB; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const FS = /* glsl */`
#include <common>
uniform sampler2D uNoise; uniform float uSunI; uniform vec3 uSkyAmb; varying vec3 vW, vN, vC, vD; varying vec2 vU; varying vec4 vB;
${AERIAL_GLSL}
${GRID_GLSL}
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN); float G = 24.0, g = vU.x * G, i = floor(g), f = fract(g), v = vU.y, own = vB.z, which; float w = fwidth(g), in_ = gl_FrontFacing ? 0.0 : 1.0; if (dot(N, V) < 0.0) N = -N;
  if (own < 0.5) which = mod(i, 2.0); else if (own < 1.5) which = step(0.5, fract(v * 3.5 + 0.15)); else if (own < 2.5) which = mod(i + floor(v * 9.0), 2.0); else if (own < 3.5) which = step(0.5, fract(vU.x * 6.0 + v * 2.2)); else which = step(abs(v - 0.56 + 0.10 * abs(fract(vU.x * 12.0) * 2.0 - 1.0)), 0.13) + step(v, 0.16);
  vec3 al = mix(vC, vD, clamp(which, 0.0, 1.0)); if (v > 0.945) al = vD; if (v < 0.035) al = vec3(0.05, 0.045, 0.05); al *= 0.92 + 0.14 * texture2D(uNoise, vec2(g * 0.13, v * 1.3)).g;
  float seam = min(f, 1.0 - f); N = normalize(N + 0.34 * (f - 0.5) * normalize(vec3(-N.z, 0.0, N.x) + 1e-4)); al *= 1.0 - 0.30 * (1.0 - smoothstep(0.02, 0.02 + w * 1.2 + 0.015, seam)) * (1.0 - smoothstep(0.2, 0.7, w)); float band = abs(fract(v * 12.0) - 0.5); al *= 1.0 - 0.13 * smoothstep(0.47, 0.49, band) * (1.0 - smoothstep(0.02, 0.06, fwidth(v) * 12.0));
  float d = dot(N, uSunDir); vec4 bk = texture2D(uShadowBake, gridUV(vW.xz)); float sun = mix(bk.r, 1.0, smoothstep(2.0, 14.0, vW.y - bk.b * 51.0 - 52.0)), hemi = 0.5 + 0.5 * N.y; vec3 L = uSunColor * uSunI * RECIPROCAL_PI;
  vec3 col = al * (L * sun * (max(d, 0.0) * 0.85 + 0.30 * max(-d, 0.0) + 0.10) + uSkyAmb * mix(0.55, 1.05, hemi)); col += al * al * L * 0.35 * sun * pow(max(dot(-V, uSunDir), 0.0), 2.0);
  // its own fire shines through the cloth, brightest low down
  float fire = vB.y; col += (al * 0.9 + 0.1 * vec3(1.0, 0.5, 0.2)) * vec3(1.35, 0.84, 0.46) * fire * (0.30 + 1.5 * pow(1.0 - v, 1.6)) * (1.0 + in_ * 0.8); col *= mix(1.0, 0.75, in_); gl_FragColor = vec4(applyAerial(col, vW), 0.4);
}`;

/** G.things.balloons: where they lie; lit: how bright lamps are. -> step(dt), draw(camera) */
export function createBalloons({ scene, G, cfg, at }) {
  const lite = cfg.lite || cfg.tier === 'low', meadow = G.things.balloons, { S, way } = G, list = [], rnd = (i, k) => (Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
  for (const q of meadow) { const w = way.at(Math.max(S.balloons - 100, q.s - AHEAD)); list.push({ wx: w.x, wz: w.z, x: q.x, z: q.z, y0: at(q.x, q.z), yaw: q.yaw + Math.PI / 2 + (rnd(q.i, 1) - 0.5) * 1.1, full: 0, h: 0, goal: q.o < 60 ? 9 + 0.30 * q.o + 9 * rnd(q.i, 2) : 34 + 52 * rnd(q.i, 2), dye: q.i % DYES.length, n: q.i, free: false, t: rnd(q.i, 3) * 9, fire: 0, v: 0 }); }
  const sky = lite ? 5 : 8, hill = G.HILL; for (let i = 0; i < sky; i++) { const a = -0.4 - 2.3 * (i + 0.5) / sky, r = 620 + 760 * rnd(i, 7), x = hill[0] + Math.cos(a) * r * 1.15, z = hill[1] + 260 + Math.sin(a) * r * (i % 2 ? -0.9 : 0.9); list.push({ x, z, y0: at(Math.max(-1800, Math.min(1800, x)), Math.max(-1800, Math.min(1800, z))), yaw: rnd(i, 4) * TAU, full: 1, h: 90 + 170 * rnd(i, 5), goal: 0, dye: (i * 3 + 1) % DYES.length, n: 20 + i, free: true, t: rnd(i, 6) * 9, fire: 0, v: 0 }); }
  const N = list.length, g = envelope(lite ? 24 : 48, lite ? 11 : 18), A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), C = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), D = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage); list.forEach((b, i) => { const [c, d, p] = DYES[b.dye]; C.setXYZ(i, ...c); D.setXYZ(i, ...d); B.setXYZW(i, 0, 0, p, rnd(b.n, 9)); }); g.setAttribute('iA', A); g.setAttribute('iB', B); g.setAttribute('iC', C); g.setAttribute('iD', D); g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const skin = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'Balloons', uniforms: { ...U }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide })); skin.frustumCulled = false; skin.name = 'balloons'; const box = new THREE.InstancedMesh(basket().done(), material(), N), fire = new THREE.InstancedMesh(flame().done(), material(), N); box.frustumCulled = fire.frustumCulled = false; box.castShadow = true; box.name = 'baskets'; fire.name = 'flames'; scene.add(skin, box, fire);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), E = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0); let time = 0, on = 0;
  return {
    list, group: skin, get burning() { return on; },
    step(dt) {
      time += dt; on = 0; list.forEach((b, i) => {
        b.t -= dt; if (!b.free) {   // those on the meadow: awake, they fill and go up; put to sleep again they lie where they were
          const awake = awakeNow(b.wx, b.wz, 8) > 0.5; if (!awake) { b.full = 0; b.h = 0; b.v = 0; b.fire = 0; b.seen = true; } else { if (!b.seen) { b.full = 1; b.h = b.goal; } b.seen = true; b.full = Math.min(1, b.full + dt / (3.5 + 1.7 * rnd(b.n, 8))); const go = b.full < 0.9 ? 0 : b.h < b.goal ? Math.min(4.2, 0.7 + (b.goal - b.h) * 0.25) : 0.32; b.v += (go - b.v) * Math.min(1, dt * 1.1); b.h = Math.min(b.goal + 46, b.h + Math.max(0, b.v) * dt); }   // (up at once, and then slowly higher, so that one still has them at one's side on the hill)
          const wants = awake && (b.full < 1 || b.h < b.goal * 0.9) ? 1 : 0; if (wants) b.t = Math.max(b.t, 0.2);
        }
        if (b.t < -1.6) b.t = 4 + 6 * rnd(b.n, Math.floor(time)); const burn = (b.t < 0 || (!b.free && b.seen && b.full > 0 && (b.full < 1 || b.v > 0.6) && Math.sin(time * 1.9 + b.n * 2.1) > -0.35)) && (b.free || b.full > 0) ? 1 : 0; b.fire += (burn - b.fire) * Math.min(1, dt * (burn ? 9 : 2.6)); on = Math.max(on, b.free ? 0 : b.fire);
        const s = ease(4, 40, b.h), x = b.x + s * 7 * Math.sin(time * 0.043 + b.n), z = b.z + s * 7 * Math.cos(time * 0.037 + b.n * 1.7), y = b.y0 + b.h + s * 1.6 * Math.sin(time * 0.11 + b.n * 2.3), yaw = b.yaw + s * 0.25 * Math.sin(time * 0.05 + b.n); b.px = x; b.py = y; b.pz = z;
        A.setXYZW(i, x, y + FOOT, z, yaw); B.setX(i, b.full); B.setY(i, b.fire * (0.86 + 0.14 * Math.sin(time * 23 + b.n * 5)) + (b.full > 0.5 ? 0.06 : 0)); Q.setFromAxisAngle(Y, yaw); box.setMatrixAt(i, M.compose(P.set(x, y, z), Q, E.set(1, 1, 1))); const k = b.fire * (0.85 + 0.3 * Math.sin(time * 31 + b.n)); fire.setMatrixAt(i, M.compose(P.set(x, y + 3.05, z), Q, E.set(Math.max(0.001, k), Math.max(0.001, k * 1.15), Math.max(0.001, k))));
      }); A.needsUpdate = B.needsUpdate = true; box.instanceMatrix.needsUpdate = fire.instanceMatrix.needsUpdate = true;
    },
    draw() {},
  };
}
