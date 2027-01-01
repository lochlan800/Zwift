import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';
import { U } from '../world/shared.js';

// The air itself: mist between the trees, over hollows and along the beck, and the sun coming through gaps in the leaves as beams.
// Along every line of sight, at a half (or third) of the picture's size, some two dozen places are looked at: how thick the air is there
// (thicker near the ground, in woods and hollows, in drifting banks) and whether the sun reaches it, which the sun's own shadow picture
// knows, leaves and all. The places are shifted a little from pixel to pixel; a smoothing pass over one round of that pattern, held back at
// the edges of things, takes the grain out again.

// what the air needs to know about the land, every 16 m: height of the ground, how wooded it is, how much of a hollow it is
export function airMap(hf, trees) {
  const C = 16, nx = Math.ceil(hf.width / C) + 1, nz = Math.ceil(hf.depth / C) + 1, n = nx * nz, g = new Float32Array(n), w = new Float32Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = hf.sample(hf.x0 + i * C, hf.z0 + j * C);
  for (const t of trees) {
    if (t[3] < 5) continue; const i = Math.round((t[0] - hf.x0) / C), j = Math.round((t[2] - hf.z0) / C);
    if (i >= 0 && j >= 0 && i < nx && j < nz) w[j * nx + i] += 3.1416 * t[4] * t[4] / (C * C);
  }
  for (let k = 0; k < n; k++) w[k] = Math.min(w[k], 1.2);
  // the mean over a square of (2 r + 1) cells
  const mean = (a, r) => {
    const b = new Float32Array(n), o = new Float32Array(n);
    for (let j = 0; j < nz; j++) { let s = 0; const at = (i) => a[j * nx + Math.min(nx - 1, Math.max(0, i))]; for (let i = -r; i <= r; i++) s += at(i); for (let i = 0; i < nx; i++) { b[j * nx + i] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); } }
    for (let i = 0; i < nx; i++) { let s = 0; const at = (j) => b[Math.min(nz - 1, Math.max(0, j)) * nx + i]; for (let j = -r; j <= r; j++) s += at(j); for (let j = 0; j < nz; j++) { o[j * nx + i] = s / (2 * r + 1); s += at(j + r + 1) - at(j - r); } }
    return o;
  };
  const wide = mean(mean(g, 5), 7), wood = mean(mean(w, 1), 1), H = THREE.DataUtils.toHalfFloat, d = new Uint16Array(n * 4), base = hf.minH;
  for (let k = 0; k < n; k++) {
    d[k * 4] = H(g[k] - base); d[k * 4 + 1] = H(Math.min(1, wood[k] / 0.42)); d[k * 4 + 2] = H(Math.min(1, Math.max(0, (wide[k] - g[k]) / 5))); d[k * 4 + 3] = H(1);
  }
  const t = new THREE.DataTexture(d, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  // where a place in the world lies in the picture
  t.userData = { at: new THREE.Vector4((0.5 - hf.x0 / C) / nx, (0.5 - hf.z0 / C) / nz, 1 / (C * nx), 1 / (C * nz)), base };
  return t;
}

// Simpler devices, and those that have had to give the mist up for speed, get the same amount of it without its banks and beams: as haze that thickens
// from the camera on (shared.js, uAirFlat), as much as there is of it where the rider is. land: how wooded and how low the ride runs, every 10 m
export function airAlong(map, hf, route) {
  const { data, width: w, height: h } = map.image, M = map.userData.at, from = THREE.DataUtils.fromHalfFloat, n = Math.max(2, Math.ceil(route.length / 10)), a = new Float32Array(n * 2), p = { x: 0, z: 0, set(x, y, z) { this.x = x; this.z = z; return this; } };
  for (let i = 0; i < n; i++) { route.at(i * 10, p); const u = Math.max(0, Math.min(w - 1, Math.round((M.x + p.x * M.z) * w - 0.5))), v = Math.max(0, Math.min(h - 1, Math.round((M.y + p.z * M.w) * h - 0.5))), k = (v * w + u) * 4; a[i * 2] = from(data[k + 1]); a[i * 2 + 1] = from(data[k + 2]); }
  let wood = -1, low = 0;
  return { step(dt, s, share, above) {
    const i = Math.min(n - 1, Math.max(0, Math.floor(route.wrapS(s + 25) / 10))) * 2, e = wood < 0 ? 1 : 1 - Math.exp(-dt / 3); wood = wood < 0 ? a[i] : wood + (a[i] - wood) * e; low += (a[i + 1] - low) * e; const A = U.uAir.value;
    U.uAirFlat.value.set(share * (A.x + A.y * (0.22 + 1.2 * low + 0.7 * wood) * 0.8 + A.w * wood * 0.8), 1 / 13, 0.35, Math.min(6, Math.max(0, above) / 13));
  } };
}

const RAW = (frag, uniforms, defines = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false,
  vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: `precision highp float; precision highp sampler2D; precision highp sampler2DShadow;\nlayout(location = 0) out vec4 o;\n${frag}` });

const MARCH = /* glsl */`
uniform sampler2D tDepth, tMap, uNoise; uniform sampler2DShadow tSun; uniform mat4 uSunM[2]; uniform vec4 uSunC[2];
uniform vec2 uProj, uFull; uniform float uNear, uFar, uBase, uReach, uK; uniform mat4 uCamW; uniform vec3 uEye, uSunDir, uSunColor, uMistCol; uniform vec4 uMapAt, uAir, uBeam; uniform vec3 uDrift;
const float A[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
// how thick the air is at p (share of the light it takes away on each metre); under: how deep in the wood the place is
float thick(vec3 p, out float under) {
  vec3 m = texture(tMap, uMapAt.xy + p.xz * uMapAt.zw).xyz; float h = max(p.y - uBase - m.x, 0.0); vec2 q = p.xz + h * vec2(1.7, -1.1);
  float b = texture(uNoise, q / 170.0 + uDrift.xy).r * 0.60 + texture(uNoise, q / 52.0 - uDrift.xy * 2.3 + h * 0.006).g * 0.40; b = smoothstep(0.34, 0.66, b);
  under = m.y * exp(-h / 11.0);
  return uAir.x * exp(-h / 40.0) + uAir.y * exp(-h / uAir.z) * (0.22 + 1.2 * m.z + 0.7 * m.y) * mix(0.30, 1.70, b) + uAir.w * m.y * exp(-h / 13.0) * mix(0.50, 1.50, b);
}
float sunAt(vec3 w, float z) {
  if (z >= uSunC[1].y) return 0.75; int i = z < uSunC[0].z ? 0 : 1; vec4 c = uSunM[i] * vec4(w, 1.0); return texture(tSun, vec3(c.xy, c.z - 0.0005));
}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy) * DIV + DIV / 3; vec2 uv = (vec2(t) + 0.5) / uFull; float d = texelFetch(tDepth, min(t, ivec2(uFull) - 1), 0).r;
  vec3 v = vec3((uv * 2.0 - 1.0) / uProj, -1.0); float len = length(v), dist = d > 0.99999 ? 1500.0 : uNear * uFar / (uFar - (uFar - uNear) * d) * len; vec3 rd = mat3(uCamW) * v / len;
  ivec2 c = ivec2(gl_FragCoord.xy) & 3; float j = (A[c.y * 4 + c.x] + 0.5) / 16.0, L = min(dist, uReach), T = 1.0, sun = 0.0, sky = 0.0, a0 = 0.0, under;
  for (int i = 0; i < STEPS; i++) {
    float x = float(i + 1) / float(STEPS), a1 = L * x * sqrt(x), y = (float(i) + j) / float(STEPS), a = L * y * sqrt(y); vec3 p = uEye + rd * a;
    float w = T * (1.0 - exp(-thick(p, under) * uK * (a1 - a0))); T -= w; sky += w * (1.0 - 0.45 * under); if (uBeam.x > 0.0) sun += w * sunAt(p, a / len); a0 = a1;
  }
  if (dist > uReach) { float far = min(dist, 1500.0) - uReach; a0 = 0.0; for (int i = 0; i < 4; i++) { float x = float(i + 1) * 0.25, a1 = far * x * x, y = (float(i) + j) * 0.25; vec3 p = uEye + rd * (uReach + far * y * y);
    float w = T * (1.0 - exp(-thick(p, under) * uK * uBeam.z * (a1 - a0))); T -= w; sky += w * (1.0 - 0.30 * under); sun += w * 0.6 * step(0.001, uBeam.x); a0 = a1; } }
  // light from the sun goes mostly on ahead: the beams shine when one looks towards it
  float m = dot(rd, uSunDir), g = uBeam.y, ph = 0.35 + 0.5 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * m, 1e-3), 1.5);
  o = vec4(uMistCol * sky + uSunColor * uBeam.x * ph * sun, T);
}`;
// one round of the pattern (4 places, five with the outer two counted half) along one direction; a place on another surface counts little
const CALM = /* glsl */`
uniform sampler2D tIn, tDepth; uniform ivec2 uDir; uniform vec2 uFull; uniform float uNear, uFar;
float inv(ivec2 p) { float d = texelFetch(tDepth, min(p * DIV + DIV / 3, ivec2(uFull) - 1), 0).r; return (uFar - (uFar - uNear) * d) / (uNear * uFar); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(tIn, 0) - 1; float c = inv(p), w = 0.0; vec4 s = vec4(0.0);
  for (int i = -2; i <= 2; i++) { ivec2 q = clamp(p + uDir * i, ivec2(0), m); float k = (i == -2 || i == 2 ? 0.5 : 1.0) / (0.03 + abs(inv(q) - c) / max(c, 1e-3)); s += texelFetch(tIn, q, 0) * k; w += k; }
  o = s / w;
}`;

export class AirEffect extends Effect {
  constructor(camera, sun, map, { steps, div }) {
    super('AirEffect', /* glsl */`
      uniform sampler2D tAir; uniform float uOn;
      float airZ(vec2 p) { return -perspectiveDepthToViewZ(readDepth(p), cameraNear, cameraFar); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        outputColor = inputColor; if (uOn < 0.5) return;
        float z = 1.0 / max(-perspectiveDepthToViewZ(depth, cameraNear, cameraFar), 0.01);
        vec2 size = vec2(textureSize(tAir, 0)), q = uv * resolution / float(${div}) - ${div === 2 ? '0.25' : '0.5'}, b = floor(q), f = q - b; vec4 s = vec4(0.0); float w = 0.0;
        for (int i = 0; i < 4; i++) { vec2 k = vec2(float(i & 1), float(i >> 1)), at = min(b + k, size - 1.0); at = max(at, vec2(0.0)); float a = 1.0 / max(airZ((at * float(${div}) + ${div === 2 ? '0.5' : '1.5'}) / resolution), 0.01);
          float g = ((k.x > 0.5 ? f.x : 1.0 - f.x) * (k.y > 0.5 ? f.y : 1.0 - f.y) + 0.003) / (0.006 + abs(a - z) / z); s += texelFetch(tAir, ivec2(at), 0) * g; w += g; }
        s /= w; outputColor.rgb = inputColor.rgb * s.a + s.rgb;
      }`, { attributes: EffectAttribute.DEPTH, uniforms: new Map([['tAir', new THREE.Uniform(null)], ['uOn', new THREE.Uniform(0)]]) });
    this.eye = camera; this.sun = sun; this.k = 1; this.div = div; const M = map.userData;
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.a = new THREE.WebGLRenderTarget(4, 4, o); this.b = new THREE.WebGLRenderTarget(4, 4, o); this.uniforms.get('tAir').value = this.a.texture;
    const u = this.u = { tDepth: { value: null }, uFull: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 1000 } };
    this.march = RAW(MARCH, { ...u, tMap: { value: map }, uMapAt: { value: M.at }, uBase: { value: M.base }, tSun: { value: null }, uSunM: { value: [new THREE.Matrix4(), new THREE.Matrix4()] }, uSunC: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uProj: { value: new THREE.Vector2(1, 1) }, uCamW: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uReach: { value: 120 }, uK: { value: 1 }, uDrift: { value: new THREE.Vector3() },
      uNoise: U.uNoise, uSunDir: U.uSunDir, uSunColor: U.uSunColor, uAir: U.uAir, uBeam: U.uBeam, uMistCol: U.uMistCol }, { STEPS: steps, DIV: div });
    this.calm = RAW(CALM, { ...u, tIn: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } }, { DIV: div });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad = new THREE.Mesh(g, this.march); this.quad.frustumCulled = false; this.stage = new THREE.Scene(); this.stage.add(this.quad); this.flat = new THREE.Camera();
  }
  setDepthTexture(t) { this.u.tDepth.value = t; }
  setSize(w, h) { this.u.uFull.value.set(w, h); const a = Math.max(1, Math.ceil(w / this.div)), b = Math.max(1, Math.ceil(h / this.div)); this.a.setSize(a, b); this.b.setSize(a, b); }
  update(renderer) {
    const s = this.sun.shadow, on = !this.off && this.k > 0.01 && s && s.map && s.map.depthTexture && U.uAir.value.x + U.uAir.value.y + U.uAir.value.w > 1e-5; this.uniforms.get('uOn').value = on ? 1 : 0; if (!on) return;
    const c = this.eye, m = this.march.uniforms, e = c.projectionMatrix.elements; m.uProj.value.set(e[0], e[5]); this.u.uNear.value = c.near; this.u.uFar.value = c.far; m.uCamW.value.copy(c.matrixWorld); m.uEye.value.setFromMatrixPosition(c.matrixWorld);
    m.uK.value = this.k; m.tSun.value = s.map.depthTexture; for (let i = 0; i < 2; i++) { m.uSunM.value[i].copy(s.getMatrix(i)); m.uSunC.value[i].copy(s._cascadeData[i]); } m.uReach.value = Math.min(130, s._cascadeData[1].y * 0.98);
    const w = U.uWxTime.value; m.uDrift.value.set(w * 0.0021, w * 0.0013, 0);
    const go = (mat, rt) => { this.quad.material = mat; renderer.setRenderTarget(rt); renderer.render(this.stage, this.flat); }; go(this.march, this.a);
    const k = this.calm.uniforms; k.tIn.value = this.a.texture; k.uDir.value.set(1, 0); go(this.calm, this.b); k.tIn.value = this.b.texture; k.uDir.value.set(0, 1); go(this.calm, this.a);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.march.dispose(); this.calm.dispose(); super.dispose(); }
}
