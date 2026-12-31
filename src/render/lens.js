import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { U } from '../world/shared.js';

// The camera's lens: a sharp rider in front of a soft background, and a verge that streaks past, as a long lens at a
// film camera's shutter speed sees them. One gather does both: every spot is spread over a disc (out of focus) and along
// a line (its way across the picture while the shutter was open).
//   1. half size: colour (weighted by how blurred it is, so nothing sharp can leak out), motion, circle, distance
//   2. small tiles: the widest spread nearby, so blurred things in front can spill over what is behind them
//   3. half size: the gather
//   4. full size: put together with the sharp picture
// The rider moves with the camera and stays sharp. So does the bike's shadow, but the ground it lies on does not: there the
// streaks run up to the shadow's edge and no further.
// Off (and free) whenever a shot asks for neither.

const VERT = 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv;
uniform vec2 uRes;       // picture size in pixels (all spreads are in full size pixels)
`;
const MATES = 5;
const SPREAD = `#define MATES ${MATES}` + /* glsl */`
uniform sampler2D tDepth; uniform mat4 uInv, uPrev, uPrevR, uRid; uniform vec3 uSunR; uniform vec2 uNF; uniform vec4 uLens; uniform vec3 uShut;
uniform int uMates; uniform vec4 uMate[MATES]; uniform vec2 uMateT[MATES];   // the other riders next to yours: where they are in your rider's frame and how much of the blur they are spared; sine and cosine of how they are turned
// uLens: circle (px) at infinity, focus distance, largest circle in front, how much is let off as sharp; uShut: shutter / frame time, longest streak (px), lean
// how close the way from a place to the sun comes to a round part of the rider or the bike (middle c, half size r; under 1: right through it)
float past(vec3 q, vec3 c, vec3 r) { c.x += c.y * uShut.z; vec3 a = (q - c) / r, s = uSunR / r; a += s * max(-dot(a, s) / dot(s, s), 0.0); return dot(a, a); }
void spread(vec2 uv, float d, out vec2 mv, out float coc, out float z, out float keep) {
  vec4 p = uInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); p /= p.w; z = -p.z;
  vec3 q = (uRid * p).xyz;   // rider's frame: x left, y up, z ahead, from the ground between the wheels
  float body = smoothstep(0.015, 0.06, q.y) * step(q.y, 2.05) * step(abs(q.z), 1.12) * step(abs(q.x - q.y * uShut.z), 0.46);
  float mate = 0.0, spare = 0.0;
  for (int i = 0; i < uMates; i++) { vec3 a = q - uMate[i].xyz; float k = smoothstep(0.02, 0.08, a.y) * step(a.y, 2.0) * step(abs(a.x * uMateT[i].x + a.z * uMateT[i].y), 1.1) * step(abs(a.x * uMateT[i].y - a.z * uMateT[i].x), 0.5); mate = max(mate, k); spare = max(spare, k * uMate[i].w); }
  // keep: in the shadow of the wheels, the legs or the back
  float shade = 0.0;
  if (body < 1.0) { shade = smoothstep(0.7, 3.6, min(min(past(q, vec3(0.0, 0.34, -0.49), vec3(0.10, 0.37, 0.37)), past(q, vec3(0.0, 0.34, 0.50), vec3(0.10, 0.37, 0.37))), min(past(q, vec3(0.0, 0.64, -0.02), vec3(0.18, 0.44, 0.44)), past(q, vec3(0.0, 1.28, 0.16), vec3(0.24, 0.46, 0.50))))); shade = (1.0 - shade * shade * shade) * (1.0 - body); }
  mv = vec2(0.0); keep = shade;
  if (uShut.x > 0.0) {
    vec4 w0 = uPrev * p, w1 = uPrevR * p;
    vec2 m0 = w0.w > 0.0 ? uv - (w0.xy / w0.w * 0.5 + 0.5) : vec2(0.0), m1 = w1.w > 0.0 ? uv - (w1.xy / w1.w * 0.5 + 0.5) : vec2(0.0);
    mv = mix(m0, m1, max(body, mate)) * uRes * uShut.x; float l = length(mv); mv *= l > uShut.y ? uShut.y / l : 1.0;
  }
  coc = uLens.x * (1.0 - uLens.y / max(z, 0.05)); coc = sign(coc) * max(abs(coc) - uLens.w, 0.0); coc = max(coc, -uLens.z) * (1.0 - max(body, spare));
}
float size(vec2 mv, float coc) { return abs(coc) + 0.5 * length(mv); }
`;

const IGN = 'uniform float uNz; float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))) + uNz * 0.1105955); }\n';   // (moves on from frame to frame, by the golden ratio: put together the grain is gone)
const PREP = HEAD + SPREAD + IGN + /* glsl */`
uniform sampler2D tColor; layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oMot;
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * 2, top = ivec2(uRes) - 1; vec4 c = vec4(0.0), best = vec4(0.0, 0.0, 0.0, 1e4); float most = -1.0, own = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 t = min(b + ivec2(i & 1, i >> 1), top); float d = texelFetch(tDepth, t, 0).r, coc, z, keep; vec2 mv; spread((vec2(t) + 0.5) / uRes, d, mv, coc, z, keep);
    float s = size(mv, coc), w = smoothstep(0.2, 0.9, s); vec3 k = texelFetch(tColor, t, 0).rgb; if (!(k.r + k.g + k.b < 1e6)) k = vec3(0.0);
    k = min(k, vec3(8.0)); w *= 1.0 / (1.0 + 0.06 * max(k.r, max(k.g, k.b)));   // one glint must not flicker, nor become a pale patch
    c += vec4(k * w, w); if (s > most) { most = s; best = vec4(mv, coc, min(z, 3e4)); own = keep; }
  }
  if (own > 0.02 + 0.96 * ign(gl_FragCoord.xy)) best.w = -best.w;   // a minus: here lies the rider's shadow
  oCol = c * 0.25; oMot = best;
}`;

// widest movement and widest near circle in each tile of 16 x 16 half size pixels
const TILE = HEAD + /* glsl */`
uniform sampler2D tMot; out vec4 o;
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * 16, top = textureSize(tMot, 0) - 1; vec4 m = vec4(0.0); float l = 0.0;
  for (int y = 0; y < 16; y += 2) for (int x = 0; x < 16; x += 2) { vec4 s = texelFetch(tMot, min(b + ivec2(x + ((y >> 1) & 1), y), top), 0); float q = dot(s.xy, s.xy); if (q > l) { l = q; m.xy = s.xy; m.w = abs(s.w); } m.z = max(m.z, -s.z); }
  o = m;
}`;
const NEAR = HEAD + /* glsl */`
uniform sampler2D tTile; out vec4 o;
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy), top = textureSize(tTile, 0) - 1; vec4 m = vec4(0.0); float l = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 s = texelFetch(tTile, clamp(b + ivec2(x, y), ivec2(0), top), 0); float q = dot(s.xy, s.xy); if (q > l) { l = q; m.xy = s.xy; m.w = s.w; } m.z = max(m.z, s.z); }
  o = m;
}`;

const GATHER = HEAD + /* glsl */`
uniform sampler2D tCol, tMot, tNear; uniform int uN; out vec4 o;
` + IGN + /* glsl */`
float light(vec4 c) { return log2(dot(c.rgb, vec3(0.25, 0.6, 0.15)) / max(c.a, 1e-4) + 1e-3); }
// does the spread of a spot reach a place this far from it?
float reach(vec2 off, vec2 mv, float r) {
  float l = length(mv); vec2 d = l > 0.5 ? mv / l : vec2(1.0, 0.0); r += 1.2; float e = 0.30 * r + 1.0;
  return clamp((0.5 * l + r - abs(dot(off, d))) / e, 0.0, 1.0) * clamp((r + 0.4 - abs(d.x * off.y - d.y * off.x)) / e, 0.0, 1.0);
}
void main() {
  vec4 m0 = texture(tMot, vUv), c0 = texture(tCol, vUv), t = texelFetch(tNear, ivec2(gl_FragCoord.xy) / 16, 0);
  float r0 = abs(m0.z), l0 = length(m0.xy), own = r0 + 0.5 * l0, lt = length(t.xy); vec3 far = vec3(0.0); float cover = 0.0; vec4 nearC = vec4(0.0);
  float jit = ign(gl_FragCoord.xy), turn = ign(gl_FragCoord.xy + 47.0) * 6.2831853, n = float(uN); bool sharp = c0.a < 0.004, keep = m0.w < 0.0; m0.w = abs(m0.w); float L0 = keep ? light(textureLod(tCol, vUv, 1.4)) : 0.0;
  // around a sharp spot: only so that the edge of the blurred part has something to lean on
  float ra = sharp ? 3.0 : max(r0, 0.8); vec2 va = sharp ? vec2(0.0) : m0.xy; vec4 sum = c0 * 0.6;
  if (sharp || own > 0.35) {
    float lod = max(0.0, 0.5 * log2(max((3.1416 * ra * ra + 2.0 * ra * l0) / n * 0.25, 1.0)) - 0.25);
    for (int i = 0; i < uN; i++) {
      float fi = float(i) + 0.5, a = turn + float(i) * 2.399963, h = fract(fi * 0.618034 + jit) - 0.5; vec2 off = vec2(cos(a), sin(a)) * sqrt(fi / n) * ra + va * h, uv = vUv + off / uRes;
      vec4 c = textureLod(tCol, uv, lod), m = textureLod(tMot, uv, 0.0); m.w = abs(m.w); if (keep) c *= 1.0 - smoothstep(0.40, 0.95, abs(light(c) - L0));   // sunlit ground does not run into the shadow, nor the shadow out
      float front = sharp ? 0.0 : clamp((m0.w - m.w) / (0.06 * m0.w + 0.05), 0.0, 1.0); sum += c * mix(1.0, reach(off, m.xy, abs(m.z)), front);
    }
  }
  vec3 A = sum.rgb / max(sum.a, 1e-4);
  // blurred things in front spill over
  bool spill = (t.z > r0 + 1.0) || (lt > l0 * 1.35 + 2.0 && t.w < m0.w * 0.92);
  if (spill) {
    float rb = max(t.z, 0.8); int nb = uN / 2 + 2; float fb = float(nb), lod = max(0.0, 0.5 * log2(max((3.1416 * rb * rb + 2.0 * rb * lt) / fb * 0.25, 1.0)) - 0.25);
    for (int i = 0; i < nb; i++) {
      float fi = float(i) + 0.5, a = turn + 1.3 + float(i) * 2.399963, h = fract(fi * 0.618034 + jit) - 0.5; vec2 off = vec2(cos(a), sin(a)) * sqrt(fi / fb) * rb + t.xy * h, uv = vUv + off / uRes;
      vec4 c = textureLod(tCol, uv, lod), m = textureLod(tMot, uv, 0.0); m.w = abs(m.w);
      nearC += c * clamp((m0.w - m.w) / (0.06 * m0.w + 0.05) - 0.4, 0.0, 1.0) * reach(off, m.xy, abs(m.z));
    }
    cover = clamp(nearC.a / fb * 1.15, 0.0, 1.0);
  }
  vec3 B = nearC.rgb / max(nearC.a, 1e-4);
  o = vec4(sharp && cover > 0.001 ? B : mix(A, B, cover), cover);
}`;

const JOIN = HEAD + SPREAD + /* glsl */`
uniform sampler2D tColor, tBlur; out vec4 o;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tColor, t, 0); float d = texelFetch(tDepth, t, 0).r, coc, z, keep; vec2 mv; spread(vUv, d, mv, coc, z, keep);
  vec2 e = 1.0 / uRes; vec4 b = (texture(tBlur, vUv + vec2(-1.33, -1.33) * e) + texture(tBlur, vUv + vec2(1.33, -1.33) * e) + texture(tBlur, vUv + vec2(-1.33, 1.33) * e) + texture(tBlur, vUv + vec2(1.33, 1.33) * e)) * 0.25;   // even 3 x 3: cancels the pattern of the gather
  float k = smoothstep(0.55, 1.9, size(mv, coc)); o = vec4(mix(c.rgb, b.rgb, max(k, b.a)), c.a);
}`;

const mat = (fragmentShader, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

export class LensPass extends Pass {
  constructor(camera, taps) {
    super('LensPass'); this.needsDepthTexture = true; this.needsSwap = true; this.enabled = false; this.cam = camera;
    const u = this.u = { uNz: U.uNz, uRes: { value: new THREE.Vector2(1, 1) }, tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uPrevR: { value: new THREE.Matrix4() }, uRid: { value: new THREE.Matrix4() },
      uSunR: { value: new THREE.Vector3(0, 1, 0) }, uNF: { value: new THREE.Vector2(0.35, 9000) }, uLens: { value: new THREE.Vector4(0, 5, 0, 0.5) }, uShut: { value: new THREE.Vector3(0, 40, 0) }, tColor: { value: null },
      uMates: { value: 0 }, uMate: { value: Array.from({ length: MATES }, () => new THREE.Vector4()) }, uMateT: { value: Array.from({ length: MATES }, () => new THREE.Vector2()) } };
    const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rA = new THREE.WebGLRenderTarget(4, 4, { ...half, count: 2 }); const [c, m] = this.rA.textures; c.generateMipmaps = true; c.minFilter = THREE.LinearMipmapLinearFilter; m.minFilter = m.magFilter = THREE.NearestFilter;
    this.rT = new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.rN = this.rT.clone(); this.rB = new THREE.WebGLRenderTarget(4, 4, half);
    this.mPrep = mat(PREP, u); this.mTile = mat(TILE, { uRes: u.uRes, tMot: { value: m } }); this.mNear = mat(NEAR, { uRes: u.uRes, tTile: { value: this.rT.texture } });
    this.mGather = mat(GATHER, { uNz: U.uNz, uRes: u.uRes, tCol: { value: c }, tMot: { value: m }, tNear: { value: this.rN.texture }, uN: { value: taps } }); this.mJoin = mat(JOIN, { ...u, tBlur: { value: this.rB.texture } });
    this.fullscreenMaterial = this.mPrep;
    // what the last frame saw
    this.vp0 = new THREE.Matrix4(); this.vp1 = new THREE.Matrix4(); this.r0 = new THREE.Vector3(); this.r1 = new THREE.Vector3(); this.c0 = new THREE.Vector3(); this.c1 = new THREE.Vector3();
    this.shake = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.set = 0; this.want = { coc: 0, near: 0, shutter: 0, k: 1 };
  }
  setDepthTexture(t) { this.u.tDepth.value = t; }
  setSize(w, h) {
    this.u.uRes.value.set(w, h); this.unmade = true;   // (the pictures are only made once a shot asks for them)
  }
  make() {
    this.unmade = false; const { x: w, y: h } = this.u.uRes.value, a = Math.max(1, w >> 1), b = Math.max(1, h >> 1), c = Math.ceil(a / 16), d = Math.ceil(b / 16);
    this.rA.setSize(a, b); this.rB.setSize(a, b); this.rT.setSize(c, d); this.rN.setSize(c, d);
  }
  // once a frame, before drawing. shot: { coc: circle at infinity as a share of the picture's height, near: the same for things in front, shutter: seconds }
  // mates: the other riders in the picture, the nearest first: { x, y, z, hdg }
  track(dt, rider, lean, sunDir, shot, k = 1, mates = null) {
    const cam = this.cam, u = this.u; cam.updateMatrixWorld();
    this.vp0.copy(this.vp1); this.r0.copy(this.r1); this.c0.copy(this.c1); this.vp1.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.r1.copy(rider.position); this.c1.copy(cam.position);
    // a cut, a jump or the first frame: nothing to compare with
    const jump = this.v.copy(this.c1).sub(this.c0).length(); if (this.set < 1 || !(dt > 0) || jump > 1.5 + dt * 45) this.vp0.copy(this.vp1), this.r0.copy(this.r1); this.set++;
    const h = u.uRes.value.y, H = Math.max(360, h); this.want = shot; const coc = shot.coc * k, sh = shot.shutter * k;
    rider.updateMatrixWorld(); const cw = cam.matrixWorld;
    u.uInv.value.copy(cam.projectionMatrixInverse); u.uPrev.value.multiplyMatrices(this.vp0, cw);
    this.shake.makeTranslation(this.r0.x - this.r1.x, this.r0.y - this.r1.y, this.r0.z - this.r1.z); u.uPrevR.value.multiplyMatrices(this.vp0, this.shake).multiply(cw);
    this.shake.copy(rider.matrixWorld).invert(); u.uRid.value.multiplyMatrices(this.shake, cw); u.uSunR.value.copy(sunDir).transformDirection(this.shake);
    let n = 0; if (mates) { const f = rider.matrixWorld.elements, h = Math.atan2(f[8], f[10]); for (const m of mates) { if (n >= MATES) break; this.v.set(m.x, m.y, m.z).applyMatrix4(this.shake); const d = this.v.length(); if (d > 24) continue; u.uMate.value[n].set(this.v.x, this.v.y, this.v.z, 0.82 * Math.min(1, Math.max(0, (16 - d) / 11))); u.uMateT.value[n++].set(Math.sin(m.hdg - h), Math.cos(m.hdg - h)); } } u.uMates.value = n;
    const e = cw.elements; this.v.copy(this.r1); this.v.y += 0.9; this.v.sub(this.c1); const focus = Math.max(0.6, -(this.v.x * e[8] + this.v.y * e[9] + this.v.z * e[10]));
    // focused far away the same lens blurs less behind the subject
    const f = Math.min(1, Math.sqrt(6 / Math.max(6, focus)) * 1.05); u.uLens.value.set(coc * H * f, focus, shot.near * k * H, 0.35);
    u.uShut.value.set(dt > 0 ? sh / dt : 0, H * 0.075, Math.tan(lean || 0)); u.uNF.value.set(cam.near, cam.far);
    this.enabled = coc * H > 0.6 || sh > 5e-4;
  }
  render(renderer, input, output) {
    if (this.unmade && !this.dry) this.make(); const go = (m, rt) => { this.fullscreenMaterial = m; renderer.setRenderTarget(rt); renderer.render(this.scene, this.camera); };
    this.u.tColor.value = input.texture; go(this.mPrep, this.rA); go(this.mTile, this.rT); go(this.mNear, this.rN); go(this.mGather, this.rB); go(this.mJoin, this.renderToScreen ? null : output);
  }
  dispose() { for (const r of [this.rA, this.rT, this.rN, this.rB]) r.dispose(); for (const m of [this.mPrep, this.mTile, this.mNear, this.mGather, this.mJoin]) m.dispose(); super.dispose(); }
}
