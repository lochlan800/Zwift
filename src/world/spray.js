import * as THREE from 'three';
import { U } from './shared.js';
import * as WHEEL from '../ride/wheels.js';

// What wheels throw up. On wet roads: drops that fly off the bike's tyres (up the back of the wheel, over the rider's back and down behind,
// as they do without mudguards) and clouds of fine spray behind the bike and every moving car. On the cross-country courses flecks of mud, on
// dry stone paths a little dust. Every drop and every puff knows from the clock alone where it is, so nothing is kept from frame to frame.
// It is only to look at: it never slows the rider down.
const REAR = [WHEEL.RADIUS, WHEEL.REAR], FRONT = [WHEEL.RADIUS, WHEEL.FRONT];   // wheel hubs: height, metres ahead of the bike's middle
const CARS = 6;                                        // clouds behind this many cars at once (the bike's own cloud comes first)

const HASH = 'float hs(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }';
const DROP_VS = /* glsl */`
attribute float aId; uniform mat4 uM; uniform float uT, uV, uAmt, uPx; varying float vA; varying vec2 vQ; varying float vMud; uniform float uMud;
${HASH}
// where a drop is that left the tyre t seconds ago (bike's own frame: x left, y up, z ahead)
vec3 fly(vec2 hub, float phi, float k, float side, float tau, float t) {
  float e = tau * (1.0 - exp(-t / tau)), v = uV * k; vec3 p = vec3(side * 0.012 + side * k * 0.55 * e, hub.x - cos(phi) * 0.336, hub.y - sin(phi) * 0.336);
  p.y += v * sin(phi) * e - 9.81 * tau * (t - e); p.z += -uV * t + uV * (1.0 - k * cos(phi)) * e; return p;
}
void main() {
  float a = hs(aId * 1.37 + 3.1), T = 0.30 + 0.42 * hs(aId * 2.11 + 7.7), q = uT / T + a * 9.0, c = floor(q), t = (q - c) * T; vec4 h = vec4(hs(aId + c * 0.731), hs(aId * 3.7 + c * 1.117), hs(aId * 5.3 + c * 0.377), hs(aId * 7.9 + c * 1.931));
  bool back = a < 0.72; float phi = radians(5.0 + (back ? 82.0 : 48.0) * h.x * h.x), k = 0.50 + 0.45 * h.y, tau = 0.09 + 0.24 * h.z, side = (h.w - 0.5) * 2.0; vec2 hub = back ? vec2(${REAR[0]}, ${REAR[1]}) : vec2(${FRONT[0]}, ${FRONT[1]});
  vec3 p0 = fly(hub, phi, k, side, tau, t), p1 = fly(hub, phi, k, side, tau, max(t - 0.011, 0.0)); float on = step(hs(aId * 11.3 + 1.0), uAmt) * step(0.004, p0.y);
  vMud = step(hs(aId * 13.7 + 2.0), uMud); vec3 a0 = (viewMatrix * uM * vec4(p0, 1.0)).xyz, a1 = (viewMatrix * uM * vec4(p1, 1.0)).xyz, m = mix(a0, a1, position.y + 0.5), d = a1 - a0; vec2 dir = d.xy - a0.xy / a0.z * d.z; float l = length(dir); dir = l > 1e-5 ? dir / l : vec2(0.0, 1.0);
  float w = mix(0.0011, 0.0034, h.y * h.y) * mix(1.0, 2.2, vMud), thin = -m.z * uPx, ww = max(w, thin); m.xy += vec2(dir.y, -dir.x) * position.x * ww * 2.0 + dir * position.y * ww * 1.4;
  vA = on * min(1.0, 1.5 * w / thin) * (1.0 - smoothstep(0.55, 1.0, t / T)) * smoothstep(0.35, 0.9, -m.z) * mix(0.62, 0.95, vMud); vQ = position.xy * 2.0; gl_Position = projectionMatrix * vec4(m, 1.0); if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const DROP_FS = /* glsl */`
uniform vec3 uWater, uSoil; varying float vA; varying vec2 vQ; varying float vMud;
void main() { float y2 = vQ.y * vQ.y, a = (1.0 - vQ.x * vQ.x) * (1.0 - y2 * y2) * vA; if (a < 0.004) discard; gl_FragColor = vec4(mix(uWater, uSoil, vMud), a); }`;

const PUFF_VS = /* glsl */`
attribute vec2 aId; uniform vec4 uE[${CARS + 1}], uF[${CARS + 1}]; uniform float uP[${CARS + 1}]; uniform float uT; varying vec2 vQ; varying float vA, vY, vDust, vSeed;
${HASH}
void main() {
  int i = int(aId.x + 0.5); vec4 E = uE[i], F = uF[i]; float n = aId.y + aId.x * 71.0, T = (i == 0 ? 0.62 : 0.95) * (0.75 + 0.6 * hs(n * 1.7)), q = uT / T + hs(n * 2.9) * 9.0, c = floor(q), p = q - c, t = p * T; vec4 h = vec4(hs(n + c * 0.73), hs(n * 3.1 + c * 1.12), hs(n * 5.7 + c * 0.38), hs(n * 7.3 + c * 1.93));
  // F: speed, half width of the vehicle, how much, share of dust
  float side = h.x < 0.5 ? -1.0 : 1.0, slow = exp(-t * 2.2), back = F.x * (t - 0.32 * (1.0 - slow)); bool bike = i == 0;
  vec3 o = bike ? vec3((h.y - 0.5) * 0.10 * (1.0 + 4.0 * p), 0.05 + 0.34 * h.z * sqrt(p) * min(F.x / 9.0, 1.3), -0.62 - back) : vec3(side * F.y * (0.78 + 0.35 * p * h.y), 0.16 + (0.35 + 0.75 * h.z) * p, -uP[i] * (h.w < 0.35 ? -0.55 : 0.72) - back);
  float r = bike ? 0.05 + (0.16 + 0.22 * h.y) * p : 0.24 + (0.75 + 0.7 * h.y) * p, s = sin(E.w), k = cos(E.w); vec3 w = E.xyz + vec3(k * o.x + s * o.z, o.y, -s * o.x + k * o.z);
  vec4 v = viewMatrix * vec4(w, 1.0); float a = hs(n * 9.1 + c) * 6.283; vec2 d = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * 2.0; v.xy += d * r; vQ = position.xy * 2.0; vY = o.y + dot((vec4(d * r, 0.0, 0.0) * viewMatrix).xyz, vec3(0.0, 1.0, 0.0)); vSeed = h.w; vDust = F.w;
  vA = F.z * (1.0 - p) * sqrt(1.0 - p) * smoothstep(0.0, 0.08, p) * smoothstep(0.6, 2.2, -v.z); gl_Position = projectionMatrix * v; if (vA < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const PUFF_FS = /* glsl */`
uniform vec3 uFog, uDustC; uniform sampler2D uNoise; varying vec2 vQ; varying float vA, vY, vDust, vSeed;
void main() {
  float r = dot(vQ, vQ); if (r > 1.0) discard; float n = texture2D(uNoise, vQ * 0.21 + vSeed * 7.0).g; float a = (1.0 - r) * (1.0 - r) * smoothstep(0.12, 0.62, n + 0.35 * (1.0 - r)) * vA * smoothstep(-0.02, 0.16, vY); if (a < 0.003) discard; gl_FragColor = vec4(mix(uFog, uDustC, vDust), a);
}`;

export function createSpray({ scene, cfg, rider, fleet, roadIdx }) {
  const N = { low: 140, medium: 380, high: 950 }[cfg.tier], K = { low: 8, medium: 16, high: 26 }[cfg.tier], KB = Math.round(K * 2.2), group = new THREE.Group(); group.name = 'spray'; scene.add(group);
  const quad = (count, size, fill) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(count * size); for (let i = 0; i < count; i++) fill(a, i); g.setAttribute('aId', new THREE.InstancedBufferAttribute(a, size)); g.instanceCount = count; return g; };
  const mat = (vertexShader, fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const uD = { uM: { value: rider.root.matrixWorld }, uT: U.uWxTime, uV: { value: 0 }, uAmt: { value: 0 }, uMud: { value: 0 }, uPx: { value: 0.001 }, uWater: { value: new THREE.Color() }, uSoil: { value: new THREE.Color() } };
  const uP = { uE: { value: Array.from({ length: CARS + 1 }, () => new THREE.Vector4()) }, uF: { value: Array.from({ length: CARS + 1 }, () => new THREE.Vector4()) }, uP: { value: new Float32Array(CARS + 1) }, uT: U.uWxTime, uFog: { value: new THREE.Color() }, uDustC: { value: new THREE.Color() }, uNoise: U.uNoise };
  const drops = new THREE.Mesh(quad(N, 1, (a, i) => { a[i] = i + 1; }), mat(DROP_VS, DROP_FS, uD)), puffs = new THREE.Mesh(quad(KB + CARS * K, 2, (a, i) => { const c = i < KB ? 0 : 1 + Math.floor((i - KB) / K); a[i * 2] = c; a[i * 2 + 1] = (c ? (i - KB) % K : i) + 1; }), mat(PUFF_VS, PUFF_FS, uP));
  for (const [m, o] of [[puffs, 1008], [drops, 1009]]) { m.frustumCulled = false; m.renderOrder = o; m.visible = false; group.add(m); }
  const step = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, tmp = { seg: null, d: 0, t: 0, y: 0 }, near = []; let under = 'road', look = 0, mud = 0, dust = 0, amt = 0;
  function update(dt, camera, height, speed, yaw, riding) {
    const R = rider.root.position, wet = U.uWet.value;
    if ((look++ & 7) === 0) { const q = roadIdx.query(R.x, R.z, 0.3, null, tmp), k = q ? q.seg.ref.k : ''; under = k === 'xc' ? 'mud' : k === 'stone' || k === 'track' || k === 'path' ? 'dust' : 'road'; }
    const e = Math.min(1, dt * 2.5), go = riding ? step(2.2, 8.5, speed) : 0; mud += ((under === 'mud' ? 1 : under === 'dust' ? 0.35 * wet : 0) - mud) * e; dust += ((under === 'dust' ? (1 - step(0.02, 0.25, wet)) : 0) - dust) * e;
    const water = step(0.12, 0.6, wet) * (1 - 0.45 * mud); amt = go * Math.max(water, mud * (0.10 + 0.35 * wet));
    // how light falls on them
    const s = U.uSunColor.value, g = 1 - U.uGrey.value, L = U.uSunI.value * 0.115 * g, F = U.uMistCol.value, A = U.uSkyAmb.value; uD.uWater.value.setRGB(F.r * 1.55 + s.r * L * 0.9, F.g * 1.55 + s.g * L * 0.9, F.b * 1.55 + s.b * L * 0.9); uD.uSoil.value.setRGB(0.046 * (A.r + s.r * L * 1.2), 0.035 * (A.g + s.g * L * 1.2), 0.024 * (A.b + s.b * L * 1.2));
    uP.uFog.value.setRGB(F.r * 1.22 + s.r * L * 0.5, F.g * 1.22 + s.g * L * 0.5, F.b * 1.22 + s.b * L * 0.5); uP.uDustC.value.setRGB(0.30 * (A.r * 0.8 + s.r * L * 3.2), 0.245 * (A.g * 0.8 + s.g * L * 3.2), 0.185 * (A.b * 0.8 + s.b * L * 3.2));
    drops.visible = amt > 0.01; uD.uAmt.value = amt; uD.uV.value = speed; uD.uMud.value = amt > 0 ? Math.min(1, mud * (0.10 + 0.35 * wet) / Math.max(1e-3, Math.max(water, mud * (0.10 + 0.35 * wet)))) : 0; uD.uPx.value = 1.1 / (camera.projectionMatrix.elements[5] * height);
    const pb = go * Math.max(water * 0.34 * (1 - mud), dust * 0.30); uP.uE.value[0].set(R.x, R.y, R.z, yaw); uP.uF.value[0].set(speed, 0, pb, water > dust ? 0 : 1);
    // the cars that are closest, moving, and on a wet road
    near.length = 0; if (water > 0.02 && fleet) for (const v of fleet.moving) if (v.on && v.v > 3) { const d = Math.hypot(v.x - camera.position.x, v.z - camera.position.z); if (d < 95) near.push([d, v]); }
    near.sort((a, b) => a[0] - b[0]); let any = pb;
    for (let i = 0; i < CARS; i++) { const c = near[i], f = uP.uF.value[i + 1]; if (!c) { f.set(0, 0, 0, 0); continue; } const v = c[1], a = step(2, 10, v.v) * step(0.12, 0.7, wet) * 0.34 * (1 - step(70, 95, c[0])); any = Math.max(any, a); uP.uE.value[i + 1].set(v.x, v.y, v.z, v.yaw); f.set(v.v, v.half, a, 0); uP.uP.value[i + 1] = v.len / 2; }
    puffs.visible = any > 0.003;
  }
  return { group, drops, puffs, update, rough: () => (under === 'mud' ? 1 : under === 'dust' ? 0.55 : 0.10) };   // rough: how much what lies under the wheels shakes a rider
}
