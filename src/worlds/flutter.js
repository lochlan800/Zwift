// Small butterflies over the flowers: two wings that open and close, a flight that goes up and down and never straight. They live in a box that moves with the camera, as
// everything in the air does (drift.js), and only where the ground is a field or a meadow in flower.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { GROUND } from '../world/ground.js';
import { WAKE, WAKE_GLSL } from './wake.js';

export function createFlutter({ scene, cfg, heightTex, n = 90, box = 26, c = [[0.95, 0.90, 0.78], [0.98, 0.62, 0.10], [0.34, 0.44, 0.95]] }) {
  const N = Math.round(n * (cfg.lite ? 0.3 : cfg.tier === 'low' ? 0.45 : cfg.mobile ? 0.6 : 1)), g = new THREE.InstancedBufferGeometry(), A = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) A[i] = Math.abs(Math.sin(i * 45.233 + 2.1) * 43758.5453) % 1;
  // each wing: a fan of five corners; x: how far out, y: along the body, z: which side
  const W = [[0, 0.30], [0.55, 0.95], [1, 0.72], [0.80, 0.10], [0.62, -0.60], [0, -0.42]], P = [], I = []; for (const s of [-1, 1]) { const k = P.length / 3; W.forEach(([x, y]) => P.push(x, y, s)); for (let i = 1; i + 1 < W.length; i++) I.push(k, k + i, k + i + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const v3 = (q) => `vec3(${q.map((x) => x.toFixed(3)).join(', ')})`, own = { uHeight: { value: heightTex }, uSoil: GROUND.uSoil, uT: { value: 0 }, uMany: { value: 1 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'Butterflies', uniforms: { ...U, ...WAKE, ...own }, side: THREE.DoubleSide, vertexShader: /* glsl */`
#include <common>
attribute vec4 aP; uniform highp sampler2D uHeight; uniform sampler2D uSoil; uniform float uT, uMany; varying vec3 vW; varying vec2 vQ; flat varying float vKind;
${GRID_GLSL}
${WAKE_GLSL}
float landAt(vec2 p) { vec2 g = clamp((p - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001), i = floor(g), f = g - i; ivec2 c = ivec2(i); return mix(mix(texelFetch(uHeight, c, 0).r, texelFetch(uHeight, c + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHeight, c + ivec2(0, 1), 0).r, texelFetch(uHeight, c + ivec2(1, 1), 0).r, f.x), f.y); }
void main() {
  float t = uT * (0.55 + 0.5 * aP.w) + aP.z * 90.0; const float B = ${box.toFixed(1)}; vec2 way = vec2(sin(t * 0.31) + 0.6 * sin(t * 0.83 + 2.0), cos(t * 0.27) + 0.6 * sin(t * 0.71)) * 2.2, p = aP.xy * B + way; p = cameraPosition.xz + mod(p - cameraPosition.xz + 0.5 * B, B) - 0.5 * B;
  vec2 d = vec2(cos(t * 0.31) * 0.31 + 0.5 * cos(t * 0.83 + 2.0), -sin(t * 0.27) * 0.27 + 0.43 * cos(t * 0.71)); d = normalize(d + 1e-3); vec4 so = textureLod(uSoil, gridUV(p), 0.0); float here = step(0.16 + 0.5 * aP.w, max(so.r, so.g)) * smoothstep(B * 0.5, B * 0.36, distance(p, cameraPosition.xz)) * smoothstep(0.3, 0.7, awakeAt(p, 4.0));
  float y = landAt(p) + 0.75 + 0.75 * aP.w + 0.22 * sin(t * 2.3) + 0.10 * sin(t * 7.0), beat = sin(uT * (17.0 + 6.0 * aP.w) + aP.z * 50.0) * (0.55 + 0.45 * sin(t * 0.9)), a = 0.30 + 0.95 * beat, s = 0.034 * (0.8 + 0.6 * aP.x) * here; vec3 f = vec3(d.x, 0.0, d.y), r = vec3(-d.y, 0.0, d.x), q = (r * position.z * position.x * cos(a) + vec3(0.0, 1.0, 0.0) * position.x * sin(a) + f * position.y) * s;
  vW = vec3(p.x, y, p.y) + q; vQ = position.xy; vKind = floor(aP.z * 2.999); gl_Position = here < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`, fragmentShader: /* glsl */`
#include <common>
uniform sampler2D uNoise; uniform float uSunI; uniform vec3 uSkyAmb; varying vec3 vW; varying vec2 vQ; flat varying float vKind;
${AERIAL_GLSL}
void main() { vec3 c = vKind < 0.5 ? ${v3(c[0])} : vKind < 1.5 ? ${v3(c[1])} : ${v3(c[2])}; c = mix(c, vec3(0.03, 0.02, 0.02), smoothstep(0.78, 0.92, length(vQ * vec2(0.9, 0.8)))); gl_FragColor = vec4(applyAerial(c * (uSunColor * uSunI * RECIPROCAL_PI * 0.75 + uSkyAmb), vW), 0.4); }` })); m.frustumCulled = false; m.name = 'butterflies'; scene.add(m);
  return { mesh: m, step(dt) { own.uT.value = (own.uT.value + dt) % 7200; }, draw(camera, tall) { m.visible = !tall || camera.position.y < 400; } };
}
