// The gate at the end of every level: a great ring over the road. It is dark while you are not among those who pass; it lights up when you are, and then the next
// world can be seen through it. Each world dresses the ring in its own way.
import * as THREE from 'three';
import { Kit } from '../world/kit.js';
import { U, AERIAL_GLSL } from '../world/shared.js';
import { PAINT, METAL, GLOW, LACQUER, STONE, MARBLE, SLATE, LIME } from './things.js';

const TAU = Math.PI * 2, GOLD = [0.78, 0.48, 0.12];
export const RING = 6.4;   // from the middle to the middle of the ring's tube; the road goes through its lower part
/** the ring, its middle at (0, 0, 0), to be ridden through along z. o: { body, band, trim: colours, kind, bands, flower: [petals, colour, heart] } */
export function ring({ body = [0.42, 0.05, 0.016], band = [0.05, 0.045, 0.05], trim = GOLD, kind = LACQUER, bands = 14, flower = null, foot = [0.285, 0.272, 0.245] } = {}) {
  const K = new Kit(), R = RING, base = kind === LIME ? LIME : STONE, tube = new THREE.TorusGeometry(R, 0.42, 12, 96).toNonIndexed(), U2 = tube.attributes.uv, blocks = []; if (kind === LIME) for (let i = 0; i < U2.count; i++) blocks.push(U2.getY(i) * 1.5, U2.getX(i) * TAU * R * 0.42);   // (blocks of stone, one on top of the other all round the ring)
  K.add(tube, body, kind, kind === LIME ? { uv: blocks } : {}); K.add(new THREE.TorusGeometry(R - 0.43, 0.065, 8, 96), trim, METAL); K.add(new THREE.TorusGeometry(R + 0.43, 0.065, 8, 96), trim, METAL); for (const z of [-1, 1]) K.add(new THREE.TorusGeometry(R, 0.05, 6, 96), trim, METAL, { z: z * 0.42 });
  for (let i = 0; i < bands; i++) { const a = (i + 0.5) / bands * TAU, g = new THREE.TorusGeometry(R, 0.50, 10, 5, 0.11); g.rotateZ(a - 0.055); K.add(g, band, METAL); for (const d of [-0.062, 0.062]) { const q = new THREE.TorusGeometry(R, 0.53, 10, 2, 0.014); q.rotateZ(a + d - 0.007); K.add(q, trim, METAL); } }
  if (flower) {   // a flower on the brow of the ring and smaller ones down its sides
    const [n, col, heart] = flower, bloom = (x, y, s, turn) => { for (const z of [-1, 1]) { for (let i = 0; i < n; i++) { const a = turn + i / n * TAU, g = new THREE.SphereGeometry(1, 10, 6); g.scale(0.34 * s, 0.50 * s, 0.10 * s); g.translate(0, 0.52 * s, 0); g.rotateX(z * 0.22); g.rotateZ(a); g.translate(x, y, z * (0.50 + 0.04 * s)); K.add(g, col, LACQUER); } const h = new THREE.SphereGeometry(0.19 * s, 10, 6); h.scale(1, 1, 0.6); h.translate(x, y, z * (0.56 + 0.05 * s)); K.add(h, heart, METAL); } };
    bloom(0, R + 0.25, 1.75, 0); for (const s of [-1, 1]) { bloom(Math.sin(0.42) * R * s, Math.cos(0.42) * R, 0.95, 0.3 * s); bloom(Math.sin(0.78) * R * s, Math.cos(0.78) * R, 0.66, -0.2 * s); bloom(Math.sin(1.42) * R * s, Math.cos(1.42) * R, 0.80, 0.1 * s); }
  }
  for (const s of [-1, 1]) { const x = s * (R - 0.55), y = -3.45; K.box(3.0, 0.5, 3.6, x + s * 0.7, y - 1.05, 0, foot, base); K.box(2.4, 0.6, 2.8, x + s * 0.7, y - 0.55, 0, foot, base); K.box(1.7, 1.5, 1.9, x + s * 0.62, y + 0.35, 0, foot, base); K.box(1.95, 0.18, 2.15, x + s * 0.62, y + 1.15, 0, trim, METAL); for (const z of [-1, 1]) { K.cyl(0.24, 0.20, 1.1, x + s * 1.35, y - 0.3, z * 1.55, foot, base, 8); K.ball(0.25, x + s * 1.35, y + 0.98, z * 1.55, [1.0, 0.66, 0.30], GLOW, 12, 8); } }
  return K;
}
/** what one sees through it. Each world may paint its own: GLSL vec3 glimpse(vec3 d, float t), d the direction one looks in */
const GLIMPSE = /* glsl */`
vec3 glimpse(vec3 d, float t) {   // rows of lavender under an evening sky
  vec3 sky = mix(vec3(1.10, 0.56, 0.28), vec3(0.20, 0.16, 0.42), smoothstep(0.0, 0.55, d.y)); vec3 s = normalize(vec3(0.25, 0.10, -1.0)); sky += vec3(1.3, 0.7, 0.3) * pow(max(dot(d, s), 0.0), 60.0) + vec3(2.5, 1.8, 0.9) * smoothstep(0.9992, 0.9996, dot(d, s));
  float h = 0.030 + 0.035 * texture2D(uNoise, vec2(atan(d.x, -d.z) * 0.35, 0.3)).r + 0.05 * texture2D(uNoise, vec2(atan(d.x, -d.z) * 0.12, 0.7)).g; vec3 c = mix(vec3(0.13, 0.09, 0.24), sky, smoothstep(h - 0.004, h + 0.004, d.y));
  if (d.y < 0.0) { vec2 p = d.xz / max(-d.y, 0.01) * 3.0 + vec2(0.0, -t * 1.5); float r = 0.5 + 0.5 * sin(p.x * 2.6), f = smoothstep(0.30, 0.02, -d.y); c = mix(mix(vec3(0.05, 0.075, 0.03), vec3(0.30, 0.13, 0.52), smoothstep(0.25, 0.65, r)) * (0.7 + 0.6 * texture2D(uNoise, p * 0.3).g), vec3(0.42, 0.22, 0.44), f); }
  return c;
}`;
/** at: { x, y, z, yaw } of the ring's middle. -> set(on 0..1), step, burst() */
export function createGate({ scene, at, glimpse = GLIMPSE, glow = [1.0, 0.62, 0.78], calm = 0, cfg }) {
  const group = new THREE.Group(), R = RING - 0.44, uni = { uOn: { value: 0 }, uFlash: { value: 0 }, uT: { value: 0 }, uGlow: { value: new THREE.Color(...glow) } }; group.position.set(at.x, at.y, at.z); group.rotation.y = at.yaw; group.name = 'gate'; scene.add(group); group.updateMatrixWorld(true);
  const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 72), new THREE.ShaderMaterial({ uniforms: { ...U, ...uni }, ...blend,
    vertexShader: 'varying vec3 vW; varying vec2 vP; void main() { vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
#include <common>
uniform sampler2D uNoise; uniform float uOn, uFlash, uT; uniform vec3 uGlow; varying vec3 vW; varying vec2 vP;
${AERIAL_GLSL}
${glimpse}
void main() {
  float r = length(vP) / ${R.toFixed(2)}, a = atan(vP.y, vP.x); vec2 q = vP * 0.11; vec4 n = texture2D(uNoise, q + vec2(uT * 0.021, -uT * 0.017)), m = texture2D(uNoise, q * 2.3 - vec2(uT * 0.05, uT * 0.03)); float swirl = texture2D(uNoise, vec2(a / 6.2832 * 2.0 + r * 0.55 - uT * 0.05, r * 0.7 - uT * 0.06)).g;
  vec3 d = normalize(vW - cameraPosition); d = normalize(d + ${calm ? `(vec3(n.r, m.r, n.r) - 0.5) * ${calm.toFixed(3)} * (0.25 + r * r)` : '(n.rgb - 0.5) * 0.09 + (m.rgb - 0.5) * 0.05'}); float rim = smoothstep(0.66, 1.0, r + (swirl - 0.5) * 0.34), edge = smoothstep(0.93, 1.0, r);
  float open = smoothstep(0.0, 1.0, uOn * 1.35 - r * 0.35 + (swirl - 0.5) * 0.3 * (1.0 - uOn)); vec3 seen = glimpse(d, uT), dark = mix(vec3(0.020, 0.022, 0.034), vec3(0.075, 0.080, 0.110), swirl) + uGlow * 0.10 * smoothstep(0.62, 0.80, swirl);
  vec3 col = mix(dark, seen, open) + uGlow * (rim * rim * 1.9 + edge * 1.6) * (0.10 + 0.90 * uOn) + uGlow * smoothstep(0.55, 0.80, m.g) * 0.35 * uOn + vec3(1.0, 0.95, 0.9) * uFlash * 5.0;
  float alpha = mix(0.34 + 0.34 * swirl, 0.93, open); alpha = max(alpha, rim * (0.25 + 0.75 * uOn)); gl_FragColor = vec4(applyAerial(col, vW), clamp(alpha + uFlash, 0.0, 1.0));
}` })); disc.renderOrder = 5; group.add(disc);
  // the light that runs round the inside of the ring, and sparks that turn with it
  const line = new THREE.Mesh(new THREE.TorusGeometry(R - 0.02, 0.055, 8, 120), new THREE.ShaderMaterial({ uniforms: { ...U, ...uni }, vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `#include <common>\nuniform float uOn, uT, uFlash; uniform vec3 uGlow; varying vec2 vUv; varying vec3 vW; ${AERIAL_GLSL.includes('uniform sampler2D uNoise') ? '' : 'uniform sampler2D uNoise;'}\n${AERIAL_GLSL}\nvoid main() { float run = 0.5 + 0.5 * sin(vUv.x * 37.7 - uT * 3.0); gl_FragColor = vec4(applyAerial(uGlow * (0.10 + uOn * (2.2 + 3.0 * run * run) + uFlash * 6.0), vW), 0.4); }` })); group.add(line);
  const N = cfg.lite ? 90 : 240, g = new THREE.InstancedBufferGeometry(), A = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) A[i] = Math.abs(Math.sin(i * 78.233 + 1.3) * 43758.5453) % 1; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = N;
  const sparks = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...uni }, ...blend, blendDst: THREE.OneFactor, vertexShader: `attribute vec4 aP; uniform float uT, uOn, uFlash; varying vec2 vQ; varying float vA; void main() { float a = aP.x * 6.2832 + uT * (0.25 + 0.5 * aP.y) * (aP.w > 0.5 ? 1.0 : -0.6), life = fract(aP.z + uT * 0.16 * (0.5 + aP.w)), r = ${RING.toFixed(2)} * (0.97 + (aP.y - 0.5) * 0.16 + life * 0.34 * (aP.w - 0.35) + uFlash * life * 1.6); vec3 c = vec3(cos(a) * r, sin(a) * r, (aP.w - 0.5) * 1.2 * (0.4 + life)); vec4 m = modelMatrix * vec4(c, 1.0), v = viewMatrix * m; float s = (0.030 + 0.05 * aP.w) * uOn * sin(3.1416 * life); v.xy += position.xy * s; vQ = position.xy; vA = uOn * sin(3.1416 * life); gl_Position = projectionMatrix * v; }`, fragmentShader: 'uniform vec3 uGlow; varying vec2 vQ; varying float vA; void main() { float d = length(vQ); if (d > 1.0) discard; gl_FragColor = vec4(mix(uGlow, vec3(1.0), 0.45) * 4.0, vA * pow(1.0 - d, 1.5)); }' })); sparks.frustumCulled = false; sparks.renderOrder = 6; group.add(sparks);
  let want = 0; return { group, uni, set(on) { want = on; }, burst() { uni.uFlash.value = 1; }, get on() { return uni.uOn.value; }, step(dt) { uni.uT.value = (uni.uT.value + dt) % 3600; const o = uni.uOn; o.value += Math.sign(want - o.value) * Math.min(Math.abs(want - o.value), dt * 0.55); uni.uFlash.value = Math.max(0, uni.uFlash.value - dt * 1.1); } };
}
