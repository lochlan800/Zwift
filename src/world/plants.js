import * as THREE from 'three';
import { U, AERIAL_GLSL } from './shared.js';
import { FIELD_GLSL, SIDE_CUT, places } from './field.js';
import { LEAFLIGHT } from './treemesh.js';
import { sent } from '../render/diet.js';

// =====================================================================================
// What grows between the grass, and what has fallen on it.
//
//  - under the trees: ferns, some already turning, and brambles with berries; where nobody mows: nettles, docks with their rusty
//    seed stands, white umbels, rosebay willowherb, tall grasses in seed; on lawns a dandelion here and there
//  - fallen leaves that lie on the floor of the wood, on the grass and on the trail, and a few on their way down
//
// Every plant is up to twelve cut-out pictures (public/hd/plants.webp: leaf scans from Poly Haven, CC0, put together and added to by
// hand) that bend like real fronds or stand up like stems. Which plant grows at a place is worked out in the vertex shader from
// the map of what grows (ground.js) and from how thick the trees stand (shadowbake.js), so nothing has to be planted by hand.
// =====================================================================================
const SIZE = { medium: { n: 5, r: 24, lf: 18, lr: 11 }, high: { n: 8, r: 36, lf: 46, lr: 17 } };
const CARDS = 12;

// one plant: twelve cards. position = across (-1..1), along (0..1); aC = which card, two numbers of its own
function plantGeometry(P, total, count, segs, wide) {
  const B = [], V = [], C = [], I = []; let v = 0;
  for (let i = 0; i < count; i++) for (let k = 0; k < CARDS; k++) {
    const a = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453, b = Math.sin(i * 39.346 + k * 11.135) * 24634.6345, q = a - Math.floor(a), q2 = b - Math.floor(b), o = v;
    for (let s = 0; s <= segs; s++) for (let c = 0; c < wide; c++) { B.push(P[i][0], P[i][1], i / total, P[i][3]); V.push(c / (wide - 1) * 2 - 1, s / segs, 0); C.push(k, q, q2); v++; }
    for (let s = 0; s < segs; s++) for (let c = 0; c + 1 < wide; c++) { const e = o + s * wide + c; I.push(e, e + 1, e + wide, e + 1, e + wide + 1, e + wide); }
  }
  return pack(B, V, C, I);
}
// one fallen leaf: two halves folded along the middle
function litterGeometry(P, total, count) {
  const B = [], V = [], C = [], I = []; let v = 0;
  for (let i = 0; i < count; i++) {
    const a = Math.sin(i * 7.919 + 3.1) * 15731.743, b = Math.sin(i * 23.17 + 1.7) * 7893.31, q = a - Math.floor(a), q2 = b - Math.floor(b), o = v;
    for (let s = 0; s < 2; s++) for (let c = 0; c < 3; c++) { B.push(P[i][0], P[i][1], i / total, P[i][3]); V.push(c - 1, s, 0); C.push(i % 8, q, q2); v++; }
    I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4);
  }
  return pack(B, V, C, I);
}
function pack(B, V, C, I) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g; }

const HEAD = FIELD_GLSL + SIDE_CUT + /* glsl */`
attribute vec3 aC; uniform float uHerbR, uLeafR;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vUp; varying vec4 vK; varying vec3 vTint;   // vK: sun, sky, shine, -
vec2 inCell(vec4 c, float across, float along) { return (c.xy + vec2(across * 0.5 + 0.5, 1.0 - along) * c.zw) / 2048.0; }
// how wooded it is at a place, or r metres to either side of it: a trail between trees has their leaves on it
float woodAt(vec2 p, float r) { float a = texture2D(uShadowBake, gridUV(p)).a; return max(a, 0.30 * (texture2D(uShadowBake, gridUV(p + vec2(r, 0.0))).a + texture2D(uShadowBake, gridUV(p - vec2(r, 0.0))).a + texture2D(uShadowBake, gridUV(p + vec2(0.0, r))).a + texture2D(uShadowBake, gridUV(p - vec2(0.0, r))).a)); }
void none() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0); vW = vN = vUp = vTint = vCol = vec3(0.0); vK = vec4(0.0); }
`;
const PLANT_VERT = HEAD + /* glsl */`
void main() {
  none(); vec4 r; vec2 rz = rootOf(r); vec4 m = turfAt(rz) ; if (m.x < 0.10 || turfHere(rz) < 0.5) return;
  vec3 gn; float y = groundAt(rz, gn); vec3 root = vec3(rz.x, y - 0.015, rz.y); float dist = distance(cameraPosition, root); if (dist > uHerbR) return;
  if ((1.0 - smoothstep(0.62, 0.74, m.w)) * (1.0 - smoothstep(0.04, 0.12, m.z)) > 0.25) return;   // not where people ride
  float wood = woodAt(rz, 5.0); vec4 a = textureLod(uNoise, rz / 31.0, 0.0), b = textureLod(uNoise, rz / 11.3 + 0.4, 0.0), c = textureLod(uNoise, rz / 73.0 + 0.2, 0.0);
  // ---- what grows here
  int kind = -1; bool free = m.x > 0.45;
  if (wood > 0.24 && m.z > 0.20) {
    float f = a.r * 0.55 + b.g * 0.45 + (wood - 0.5) * 0.10, g = b.r * 0.55 + c.g * 0.45, e = 0.34 * r.z;
    if (f > 0.36 + e) kind = r.y < 0.22 ? 9 : 0; else if (free && g > 0.40 + e) kind = 2; else if (free && a.b > 0.50 + e) kind = 3; else if (r.y < 0.25) kind = 6;
  } else if (m.y > 0.34 && m.z > 0.5) {
    float e = 0.36 * r.z; if (r.x > (m.x < 3.2 ? 0.80 : 0.55)) return;
    if (free && b.b > 0.44 + e) kind = 3; else if (free && a.g > 0.42 + e) kind = 4; else if (free && c.r * 0.5 + b.g * 0.5 > 0.43 + e) kind = 5; else if (r.w < 0.34) kind = 6; else if (r.w < 0.72) kind = 7;
  } else if (m.z > 0.25 && m.y > 0.15) { if (r.z < 0.35) kind = 6; else if (r.z < 0.6) kind = 8; }
  else if (r.z > 0.93 && m.w > 0.8) kind = 8;
  if (kind < 0) return;
  float keep = clamp(1.55 - 1.15 * dist / uHerbR, 0.34, 1.0), s = smoothstep(0.0, 0.2, keep - aB.z * 0.999 + 0.02) * (1.0 - smoothstep(uHerbR * 0.74, uHerbR, dist)); if (s <= 0.0) return;

  float k = aC.x, q = aC.y, q2 = aC.z, side = position.x, t = position.y, yaw = k * 2.39996 + r.w * 6.2832, size = r.x, L = 0.0, W = 0.0, spread = 0.0, n = 12.0; vec2 C2 = vec2(0.0), T2 = vec2(0.0); vec4 cell = vec4(0.0); bool stem = false;
  vec3 tint = mix(vec3(0.84, 0.92, 0.94), vec3(1.18, 1.06, 0.90), r.y);
  if (kind == 0) {          // broad fern
    n = 10.0; float in_ = 1.0 - k / 10.0; L = mix(0.52, 1.02, size) * (0.74 + 0.42 * q); W = L * 0.45; C2 = vec2(0.20 - 0.10 * in_, 0.60); T2 = vec2(0.84 - 0.34 * in_, 0.34 + 0.34 * in_ + 0.22 * (q2 - 0.5));
    cell = q2 + 0.55 * smoothstep(0.42, 0.66, c.b) > 1.02 ? vec4(456.0, 8.0, 432.0, 1008.0) : vec4(8.0, 8.0, 432.0, 1008.0);
  } else if (kind == 9) {   // narrow fern
    n = 12.0; L = mix(0.32, 0.60, size) * (0.8 + 0.4 * q); W = L * 0.17; C2 = vec2(0.18, 0.62); T2 = vec2(0.62 + 0.25 * q2, 0.52); cell = vec4(1192.0, 1032.0, 144.0, 1008.0);
  } else if (kind == 2) {   // bramble
    n = 9.0; L = mix(0.70, 1.25, size) * (0.70 + 0.50 * q); W = L * 0.49; C2 = vec2(0.26, 0.74); T2 = vec2(0.96, 0.08 + 0.34 * q2); cell = vec4(8.0, 1032.0, 496.0, 1008.0); tint *= 0.92;
  } else if (kind == 3) {   // nettles
    stem = true; spread = 0.44; L = mix(0.55, 1.00, size) * (0.62 + 0.48 * q2); W = L * 0.365; cell = vec4(904.0, 8.0, 368.0, 1008.0);
  } else if (kind == 4) {   // white umbels
    stem = true; n = 4.0; spread = 0.30; L = mix(0.74, 1.12, size) * (0.74 + 0.36 * q2); W = L * 0.492; cell = vec4(1288.0, 8.0, 496.0, 1008.0);
  } else if (kind == 5) {   // rosebay willowherb
    stem = true; n = 8.0; spread = 0.46; L = mix(0.80, 1.25, size) * (0.68 + 0.42 * q2); W = L * 0.238; cell = vec4(1800.0, 8.0, 240.0, 1008.0);
  } else if (kind == 6) {   // dock
    n = 9.0; if (k > 6.5) { stem = true; spread = 0.07; L = mix(0.55, 0.92, size) * (0.8 + 0.3 * q2) * step(0.35, r.x); W = L * 0.143; cell = vec4(520.0, 1032.0, 144.0, 1008.0); }
    else { L = mix(0.21, 0.35, size) * (0.72 + 0.45 * q); W = L * 0.484; C2 = vec2(0.34, 0.50); T2 = vec2(0.95, 0.20 + 0.36 * q2); cell = q > 0.88 ? vec4(936.0, 1032.0, 240.0, 496.0) : q2 > 0.5 ? vec4(680.0, 1032.0, 240.0, 496.0) : vec4(680.0, 1544.0, 240.0, 496.0); }
  } else if (kind == 7) {   // tall grasses in seed
    stem = true; n = 5.0; spread = 0.38; L = max(m.y * 1.55, 0.62) * (0.80 + 0.35 * q2); W = L * 0.26; cell = vec4(1864.0, 1032.0, 176.0, 1008.0);
  } else {                  // dandelion
    n = 9.0; L = mix(0.10, 0.17, size) * (0.8 + 0.4 * q); W = L * 0.42; C2 = vec2(0.50, 0.26); T2 = vec2(0.98, 0.07); cell = vec4(936.0, 1544.0, 240.0, 496.0);
  }
  if (k > n - 0.5) return;
  float H = stem ? L : L * 0.62, H1 = H * mix(1.0, clearView(root + vec3(0.0, H, 0.0)), step(0.25, H)); H1 = sideCut(root, H1); L *= s * H1 / max(H, 1e-3); W *= s * mix(1.0, H1 / max(H, 1e-3), 0.7);
  vec2 dir = vec2(cos(yaw), sin(yaw)), wind = windAt(rz, r.x + 0.13 * q); vec3 p, N; float up;
  if (stem) {
    vec2 off = dir * spread * sqrt(q); vec3 foot = root + vec3(off.x, -(gn.x * off.x + gn.z * off.y) / max(gn.y, 0.3), off.y), v = normalize(vec3(foot.x - cameraPosition.x, 0.0, foot.z - cameraPosition.z)); float th = (q - 0.5) * 1.3; vec3 E = vec3(-v.z * cos(th) - v.x * sin(th), 0.0, v.x * cos(th) - v.z * sin(th));
    vec2 lean = dir * (0.05 + 0.16 * q2) + wind * 0.30; float bend = t * t; up = t * L; p = foot + E * (side * (fract(q * 7.3) > 0.5 ? 1.0 : -1.0) * W * 0.5) + vec3(lean.x * bend * L, up * (1.0 - 0.3 * dot(lean, lean) * t), lean.y * bend * L);
    N = normalize(-v * 0.8 + vec3(0.0, 0.45, 0.0) + E * side * 0.6 * (fract(q * 7.3) > 0.5 ? 1.0 : -1.0));
  } else {
    vec2 e = 2.0 * (1.0 - t) * t * C2 + t * t * T2, d = 2.0 * (1.0 - 2.0 * t) * C2 + 2.0 * t * T2; vec3 A = vec3(-dir.y, 0.0, dir.x), T = normalize(vec3(dir.x * d.x, d.y, dir.y * d.x) + 1e-4); N = normalize(cross(T, A)); if (N.y < 0.0) N = -N;
    up = e.y * L; p = root + vec3(dir.x * e.x * L, up - (gn.x * dir.x + gn.z * dir.y) / max(gn.y, 0.3) * e.x * L, dir.y * e.x * L) + A * (side * W * 0.5) + N * (abs(side) * W * 0.13);   // the two halves of a leaf rise a little from its middle
    p += vec3(wind.x, -0.25 * length(wind), wind.y) * t * t * L * 0.22 + A * sin(uTime * (2.2 + q) + q2 * 40.0) * 0.012 * t * length(wind); N = normalize(N + A * side * -0.45);
  }
  vUv = inCell(cell, side, t); vW = p; vN = N; vUp = normalize(vec3(p.x - root.x, 0.7 * H + 0.05, p.z - root.z)); vTint = tint;
  float deep = smoothstep(0.0, 0.55, up / max(H, 0.05)); vK = vec4(sunAt(p + vec3(0.0, 0.03, 0.0), rz) * mix(0.35, 1.0, deep), mix(0.34, 1.0, deep) * mix(1.0, 0.72, smoothstep(0.3, 0.8, wood)), kind == 2 || kind == 6 ? 1.0 : 0.45, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const LITTER_VERT = HEAD + /* glsl */`
void main() {
  none(); vec4 r; vec2 rz = rootOf(r); float wood = woodAt(rz, 7.0); if (wood < 0.03) return;
  vec4 m = turfAt(rz); vec3 gn; float y = groundAt(rz, gn), dist = distance(cameraPosition, vec3(rz.x, y, rz.y)); if (dist > uLeafR || turfHere(rz) < 0.5) return;
  float air = step(0.978, r.w) * step(0.22, wood), patch_ = textureLod(uNoise, rz / 6.1, 0.0).g; if (r.z > smoothstep(0.0, 0.55, wood + (patch_ - 0.5) * 0.55) * 1.05 || (m.x < 0.03 && air < 0.5)) return;
  float s = (1.0 - smoothstep(uLeafR * 0.65, uLeafR, dist)) * smoothstep(0.0, 0.2, clamp(1.7 - 1.4 * dist / uLeafR, 0.3, 1.0) - aB.z); if (s <= 0.0) return;
  float trail = (1.0 - smoothstep(0.62, 0.74, m.w)) * (1.0 - smoothstep(0.04, 0.12, m.z)); y += max(m.y - 0.046, 0.0) * trail + mix(min(m.y * 0.55, 0.05) * m.w, 0.004, trail);
  float q = aC.y, q2 = aC.z, L = mix(0.052, 0.105, r.x * r.x) * s, yaw = (q + r.y) * 6.2832, roll = (q2 - 0.5) * 0.9, curl = 0.25 + 0.5 * q; vec3 p = vec3(rz.x, y + 0.006, rz.y), N = gn;
  if (air > 0.5) {   // on its way down, swinging from side to side
    float f = fract(uTime * (0.10 + 0.05 * q) + r.y * 7.0), h = (1.0 - f) * 7.5, ph = uTime * (1.7 + q) + r.y * 40.0; p.y += h; p.xz += uWind * (f * 5.0) + vec2(sin(ph), cos(ph * 0.8)) * 0.32; N = normalize(vec3(sin(ph) * 0.8, 0.8, cos(ph * 1.3) * 0.8)); yaw += ph * 0.7; L *= 1.15;
  }
  vec3 X = normalize(cross(N, vec3(cos(yaw), 0.02, sin(yaw)))), Z = cross(X, N); N = normalize(N + X * roll * 0.6); X = normalize(cross(N, Z)); float side = position.x, t = position.y;
  p += Z * (t - 0.5) * L + X * side * L * 0.5 * (1.0 - 0.18 * curl) + N * (abs(side) * L * 0.20 * curl + (t - 0.3) * (t - 0.3) * L * 0.35 * q2);
  float id = floor(fract(q * 5.7 + r.y * 3.1) * 8.0); vUv = inCell(vec4(1352.0 + 256.0 * mod(id, 2.0), 1032.0 + 256.0 * floor(id / 2.0), 240.0, 240.0), side, t); vW = p; vN = normalize(N - X * side * 0.5 * curl); vUp = gn;
  vTint = mix(vec3(0.40, 0.36, 0.34), vec3(1.05, 1.0, 0.95), r.x * 0.75 + 0.25 * q2); vK = vec4(sunAt(p + vec3(0.0, 0.03, 0.0), rz), mix(0.85, 0.62, smoothstep(0.3, 0.8, wood)), 0.6, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const PLANT_FRAG = /* glsl */`
#include <common>
uniform sampler2D uPlants; uniform float uWet, uPx;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vUp; varying vec4 vK; varying vec3 vTint; varying vec3 vCol;
${AERIAL_GLSL}
${LEAFLIGHT}
void main() {
  vec2 lx = dFdx(vUv) * uPx, ly = dFdy(vUv) * uPx; float lod = max(0.0, 0.5 * log2(max(dot(lx, lx), dot(ly, ly)))); vec4 a = texture2D(uPlants, vUv, -0.4);
  if (a.a * (1.0 + 0.20 * lod) < 0.5) discard;
  vec3 V = normalize(cameraPosition - vW), n = normalize(vN); float dist = distance(vW, cameraPosition), fine = 1.0 - smoothstep(3.0, 14.0, dist);
  if (fine > 0.01) { float l = dot(a.rgb, vec3(0.3, 0.6, 0.1)); vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1); n = normalize(abs(det) * n + sign(det) * (dFdx(l) * r1 + dFdy(l) * r2) * 0.030 * fine + n * 1e-9); }   // the veins stand out a little
  if (dot(n, V) < 0.0) n = -n;
  vec3 alb = a.rgb * vTint * (1.0 - 0.24 * uWet); float leafy = clamp((a.g - max(a.r, a.b)) * 14.0 + 0.15, 0.0, 1.0);
  vec3 col = leafLight(alb, n, normalize(vUp), vK.x, vK.y, V, 1.0, vK.z * (1.0 + 3.0 * uWet), leafy);
  col += uSkyAmb * vK.y * uWet * 0.09 * pow(1.0 - max(dot(n, V), 0.0), 3.0);
  gl_FragColor = vec4(applyAerial(col, vW), 0.4);   // 0.4: like leaves (render/post.js)
}`;

// add: makes one set of squares (grass.js); own: its uniforms; pic: the picture, or a promise of it
export function createPlants({ cfg, add, own, pic }) {
  const Q = SIZE[cfg.tier]; if (!Q) return { put() {}, setRadius() {}, count: () => 0 };
  const n = cfg.mobile ? Math.ceil(Q.n * 0.6) : Q.n, nl = cfg.mobile ? Math.ceil(Q.lf * 0.6) : Q.lf, uni = { uPlants: { value: null }, uPx: { value: 2048 }, uHerbR: { value: Q.r }, uLeafR: { value: Q.lr } };
  const mat = (vs) => new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...U, ...own, ...uni }, lights: true, side: THREE.DoubleSide, vertexShader: vs, fragmentShader: PLANT_FRAG });
  const P = places(n, 53), PL = places(nl, 71), M1 = mat(PLANT_VERT), M2 = mat(LITTER_VERT);
  const near = add(plantGeometry(P, n, n, 4, 3), M1, 220), mid = add(plantGeometry(P, n, n, 2, 2), M1, 900), leaves = add(litterGeometry(PL, nl, nl), M2, 420); let ready = false, R = Q.r, RL = Q.lr;
  Promise.resolve(pic).then((im) => {
    if (!im) return; const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = cfg.mobile ? 1 : 4; t.needsUpdate = true;
    uni.uPlants.value = t; uni.uPx.value = im.width; for (const m of [M1, M2]) { m.uniforms.uPlants.value = t; m.uniforms.uPx.value = im.width; } sent(t); ready = true;
  });
  return {
    put(put, x, z, d, dz) { if (!ready) return; if (d < R) put(dz < 8 ? near : mid, x, z); if (d < RL) put(leaves, x, z); },
    setRadius(k) { R = Q.r * k; RL = Q.lr * k; for (const m of [M1, M2]) { m.uniforms.uHerbR.value = R; m.uniforms.uLeafR.value = RL; } },
    count: () => near.n + mid.n,
  };
}
