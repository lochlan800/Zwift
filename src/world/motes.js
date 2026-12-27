import * as THREE from 'three';
import { U } from './shared.js';
import { FIELD_GLSL } from './field.js';

// Dust, pollen and a few small flies in the air round the camera. They are lit by the sun alone, through the real shadows of the trees:
// in the shade nobody sees them, in a beam of light they glitter, most of all against the sun. Ridden past fast they become short streaks.
const BOX = [17, 6.5, 17], COUNT = { medium: 420, high: 1300 };

const VERT = FIELD_GLSL + /* glsl */`
attribute float aId; uniform vec3 uDrift, uCamV, uMid; uniform float uPx, uMuch; varying vec2 vQ;
float hs(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  float own = hs(aId * 3.17 + 0.7), fly = step(0.955, own), size = hs(aId * 9.31 + 4.1); vec3 B = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')}), h = vec3(hs(aId * 1.13 + 1.9), hs(aId * 5.71 + 2.3), hs(aId * 7.93 + 8.7));
  vec3 p = h * B + uDrift * (0.6 + 0.8 * size) + 0.20 * sin(uTime * (0.25 + 0.5 * own) * vec3(1.0, 1.3, 0.8) + own * vec3(40.0, 70.0, 20.0)) + fly * 0.16 * sin(uTime * vec3(5.1, 7.3, 6.1) * (0.7 + size) + own * 90.0);
  vec3 q = mod(p - uMid, B) / B - 0.5; p = uMid + q * B; vec3 e = smoothstep(0.5, 0.40, abs(q)); vec3 rd = p - cameraPosition; float d = length(rd);
  vec3 gn; float over = p.y - groundAt(p.xz, gn), light = sunAt(p, p.xz), c = dot(rd / d, uSunDir), ph = 0.10 + 1.9 * pow(max(0.5 + 0.5 * c, 0.0), 7.0);
  float a = uMuch * e.x * e.y * e.z * smoothstep(0.7, 1.8, d) * (1.0 - smoothstep(6.5, 9.5, d)) * smoothstep(0.02, 0.25, over);
  a *= mix(0.10, 1.0, smoothstep(0.04, 0.35, texture2D(uShadowBake, gridUV(p.xz)).a));   // (among trees; over an open street there is hardly any)
  vCol = vec3(0.0); vQ = vec2(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (a * light < 0.01) return;
  vec3 m0 = (viewMatrix * vec4(p, 1.0)).xyz, m1 = (viewMatrix * vec4(p + uCamV * 0.0085, 1.0)).xyz, m = mix(m0, m1, position.y + 0.5), dl = m1 - m0; vec2 dir = dl.xy - m0.xy / m0.z * dl.z; float l = length(dir); dir = l > 1e-5 ? dir / l : vec2(0.0, 1.0);
  float w = mix(0.0011, 0.0034, size * size) * (1.0 + 0.8 * fly), thin = -m.z * uPx, ww = max(w, thin); m.xy += vec2(dir.y, -dir.x) * position.x * ww * 2.0 + dir * position.y * ww * 2.0;
  float glint = 0.55 + 0.45 * sin(uTime * (2.0 + 6.0 * own) + own * 60.0), len = 2.0 * ww / (l + 2.0 * ww);   // (a streak is as much light as a dot, only longer)
  vCol = uSunColor * uSunI * light * ph * glint * a * min(1.0, 1.6 * w / thin) * mix(len, 1.0, 0.45) * mix(1.0, 0.45, fly) * 0.80; vQ = position.xy * 2.0; gl_Position = projectionMatrix * vec4(m, 1.0);
}`;
const FRAG = /* glsl */`
varying vec2 vQ; varying vec3 vCol;
void main() { float r = vQ.x * vQ.x, s = vQ.y * vQ.y, a = max(0.0, 1.0 - r) * max(0.0, 1.0 - s * s); gl_FragColor = vec4(vCol * a * a, 0.0); }`;

// own: the uniforms of what grows by the square (grass.js)
export function createMotes({ scene, cfg, own }) {
  const N = COUNT[cfg.tier]; if (!N) return null; const n = cfg.mobile ? Math.round(N * 0.6) : N;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const id = new Float32Array(n); for (let i = 0; i < n; i++) id[i] = i + 1; g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 1)); g.instanceCount = n;
  const my = { uDrift: { value: new THREE.Vector3() }, uCamV: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uPx: { value: 0.001 }, uMuch: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...U, ...own, ...my }, lights: true, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const mesh = new THREE.Mesh(g, mat), last = new THREE.Vector3(), f = new THREE.Vector3(), v = new THREE.Vector3(); mesh.frustumCulled = false; mesh.renderOrder = 1007; mesh.name = 'motes'; mesh.visible = false; scene.add(mesh); let much = 0, fresh = true;
  return { mesh, setAmount(k) { g.instanceCount = Math.max(1, Math.round(n * k)); }, update(dt, camera, height) {
    if (!(dt > 0)) return; const want = Math.max(0, 1 - U.uGrey.value * 1.4) * Math.max(0, 1 - U.uWet.value * 1.6) * (U.uRain.value > 0.02 ? 0 : 1); much += (want - much) * Math.min(1, dt * 0.8); if (fresh) much = want; mesh.visible = much > 0.02; my.uMuch.value = much;
    v.subVectors(camera.position, last).divideScalar(dt); last.copy(camera.position); if (fresh || v.lengthSq() > 900) v.set(0, 0, 0); my.uCamV.value.lerp(v, fresh ? 1 : Math.min(1, dt * 12)); fresh = false;
    const D = my.uDrift.value, W = U.uWind.value; D.x += (W.x * 0.22 + 0.05) * dt; D.z += W.y * 0.22 * dt; D.y += 0.018 * dt; if (Math.abs(D.x) > 1e4) D.x = 0; if (Math.abs(D.z) > 1e4) D.z = 0;
    camera.getWorldDirection(f); my.uMid.value.copy(camera.position).addScaledVector(f, 5.2); my.uMid.value.y = Math.max(camera.position.y - 0.4, my.uMid.value.y); my.uPx.value = 1.15 / (camera.projectionMatrix.elements[5] * height);
  } };
}
