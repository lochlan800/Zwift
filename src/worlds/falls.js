// Water that falls: sheets of it that follow the rock, and the spray where they land.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';

const HEAD = `#include <common>\nuniform sampler2D uNoise; uniform float uDT, uSunI; uniform vec3 uSkyAmb;\n${AERIAL_GLSL}\n${GRID_GLSL}\n`;
/** lines: for every fall a list of rows from its lip to its foot, each row a list of points across it ([x, y, z]); foot: { x, y, z, r } of the spray */
export function createFalls({ scene, falls, cfg }) {
  const group = new THREE.Group(), uni = { uDT: { value: 0 } }; group.name = 'falls';
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U, ...uni }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute vec4 aF; varying vec4 vF; varying vec3 vW; void main() { vF = aF; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: HEAD + /* glsl */`
varying vec4 vF; varying vec3 vW;   // across (metres), down (metres), how far from its edge (0..1), how far down (0..1)
void main() {
  float t = uDT, fall = vF.y - t * (5.0 + 5.0 * vF.w); vec4 a = texture2D(uNoise, vec2(vF.x * 0.16, fall * 0.020)), b = texture2D(uNoise, vec2(vF.x * 0.47 + 0.3, fall * 0.045 - t * 0.02)), c = texture2D(uNoise, vec2(vF.x * 1.3, fall * 0.11));
  float s = a.g * 0.50 + b.g * 0.34 + c.b * 0.28, veil = smoothstep(0.36, 0.66, s + 0.20 * vF.z), edge = smoothstep(0.0, 0.34, vF.z + (b.r - 0.5) * 0.30), foam = smoothstep(0.80, 1.0, vF.w), lip = 1.0 - smoothstep(0.0, 0.05, vF.w);
  float alpha = clamp(max(veil, foam * 0.9) * edge + lip * 0.5 * edge, 0.0, 1.0) * 0.96, sun = texture2D(uShadowBake, gridUV(vW.xz)).r; vec3 col = mix(vec3(0.40, 0.56, 0.62), vec3(0.95, 0.97, 1.0), clamp(veil + foam, 0.0, 1.0)) * (0.70 + 0.55 * s);
  col *= uSunColor * uSunI * 0.3183 * (0.30 + 0.55 * mix(0.3, 1.0, sun)) * 0.62 + uSkyAmb * 1.05; gl_FragColor = vec4(applyAerial(col, vW), alpha);
}` });
  for (const F of falls) {
    const m = F.lines.length, n = F.lines[0].length, P = [], A = [], I = []; let down = 0; F.lines.forEach((r, j) => { const q = r[n >> 1], o = j ? F.lines[j - 1][n >> 1] : q; down += Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); r.forEach((p, i) => { P.push(...p); A.push(Math.hypot(p[0] - r[0][0], p[2] - r[0][2]), down, 1 - Math.abs(i / (n - 1) * 2 - 1), j / (m - 1)); if (j && i) { const k = j * n + i; I.push(k - n - 1, k - 1, k - n, k - n, k - 1, k); } }); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 4; group.add(mesh);
  }
  // spray: soft pale clouds that rise and spread and are gone
  const feet = falls.filter((f) => f.foot), per = cfg.lite ? 8 : 18, N = feet.length * per; if (N) {
    const g = new THREE.InstancedBufferGeometry(), A = new Float32Array(N * 4), R = new Float32Array(N * 4); feet.forEach((f, k) => { for (let i = 0; i < per; i++) { const q = (k * per + i) * 4; A.set([f.foot.x, f.foot.y, f.foot.z, f.foot.r], q); for (let e = 0; e < 4; e++) R[q + e] = Math.abs(Math.sin((q + e) * 12.9898 + 9.1) * 43758.5453) % 1; } });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aR', new THREE.InstancedBufferAttribute(R, 4)); g.instanceCount = N;
    const s = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...uni }, transparent: true, depthWrite: false, blending: mat.blending, blendSrc: mat.blendSrc, blendDst: mat.blendDst, blendSrcAlpha: mat.blendSrcAlpha, blendDstAlpha: mat.blendDstAlpha,
      vertexShader: 'attribute vec4 aA, aR; uniform float uDT; varying vec3 vQ; varying vec3 vW; varying float vI; void main() { float l = fract(aR.w + uDT * 0.10 * (0.7 + 0.6 * aR.x)), a = aR.y * 6.2832, r = aA.w * (0.25 + 0.75 * aR.z) * (0.35 + 0.8 * l); vec3 c = aA.xyz + vec3(cos(a) * r, aA.w * (0.10 + 0.75 * l * (0.5 + aR.x)), sin(a) * r); vec4 v = viewMatrix * vec4(c, 1.0); v.xy += position.xy * aA.w * (0.30 + 0.55 * l); vQ = vec3(position.xy, sin(3.1416 * l)); vW = c; vI = aR.x * 7.0; gl_Position = projectionMatrix * v; }',
      fragmentShader: HEAD + 'varying vec3 vQ; varying vec3 vW; varying float vI; void main() { float d = length(vQ.xy); if (d > 1.0) discard; float n = texture2D(uNoise, vQ.xy * 0.13 + vI + uDT * 0.01).g; float a = (1.0 - d) * (1.0 - d * 0.5) * smoothstep(0.25, 0.75, n) * vQ.z * 0.42; vec3 col = vec3(0.92, 0.95, 1.0) * (uSunColor * uSunI * 0.3183 * 0.42 + uSkyAmb); gl_FragColor = vec4(applyAerial(col, vW), a); }' })); s.frustumCulled = false; s.renderOrder = 5; group.add(s);
  }
  scene.add(group); return { group, step(dt) { uni.uDT.value = (uni.uDT.value + dt) % 3600; } };
}
