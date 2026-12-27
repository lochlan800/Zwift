import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from './shared.js';
import { mulberry32 } from './heightfield.js';
import { GROUND, GROUND_GLSL, createTurfMap } from './ground.js';

// =====================================================================================
// Grass, blade by blade, and the flowers in it.
//
// Squares of 2 m hold a fixed set of blades. Close by all of them are drawn with a real curve; further off the first third of
// the same set, then the first dozenth, each blade a little wider, so nothing pops when a square changes its version. Where a
// blade stands, how tall it is and whether it grows at all comes from the map of what grows (ground.js), read in the vertex
// shader: lawn, meadow, verge, the uncut strip along the tape, the trodden trail. Light is worked out per corner, so the
// drawing itself costs next to nothing.
// =====================================================================================
const TILE = 2, MID = 0.37, FAR = 0.080, D0 = 9.2, D1 = 28;
const SIZE = { low: { n: 260, r: 26, fl: 12, fr: 14 }, medium: { n: 700, r: 44, fl: 28, fr: 22 }, high: { n: 1700, r: 60, fl: 56, fr: 32 } };

// n places spread evenly over a square however many of them are used (the R2 sequence), with a little disorder
function places(n, seed) { const r = mulberry32(seed), out = []; for (let i = 0; i < n; i++) out.push([(0.5 + i * 0.7548776662 + (r() - 0.5) * 0.05) % 1, (0.5 + i * 0.5698402910 + (r() - 0.5) * 0.05) % 1, i, r()]); return out; }

function bladeGeometry(P, total, count, seg) {
  const per = seg * 2 + 1, B = new Float32Array(count * per * 4), V = new Float32Array(count * per * 3), I = []; let v = 0;
  for (let i = 0; i < count; i++) {
    const b = v; for (let s = 0; s <= seg; s++) for (const sd of s === seg ? [0] : [-1, 1]) { B.set([P[i][0], P[i][1], i / total, P[i][3]], v * 4); V.set([sd, s / seg, 0], v * 3); v++; }
    for (let s = 0; s < seg; s++) { const a = b + s * 2; if (s === seg - 1) I.push(a, a + 1, a + 2); else I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('aB', new THREE.BufferAttribute(B, 4)); g.setAttribute('position', new THREE.BufferAttribute(V, 3)); g.setIndex(I); return g;
}
// a flower: a stem and a head of eight petals round a middle. position = across, along, part (0 stem, 1 middle, 2 petal, 3 between petals)
function flowerGeometry(P, total, count) {
  const B = [], V = [], I = []; let v = 0; const put = (p, a, b, c) => { B.push(p[0], p[1], p[2] / total, p[3]); V.push(a, b, c); return v++; };
  for (let i = 0; i < count; i++) {
    const p = P[i], a = put(p, -1, 0, 0), b = put(p, 1, 0, 0), c = put(p, 0, 1, 0); I.push(a, b, c);
    const m = put(p, 0, 0, 1), ring = []; for (let k = 0; k < 12; k++) { const f = k / 12 * Math.PI * 2; ring.push(put(p, Math.cos(f), Math.sin(f), k & 1 ? 3 : 2)); }
    for (let k = 0; k < 12; k++) I.push(m, ring[k], ring[(k + 1) % 12]);
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); return g;
}

const COMMON = /* glsl */`
#include <common>
attribute vec4 aB; attribute vec2 aT;
uniform highp sampler2D uHeight; uniform sampler2D uNoise; uniform float uTime, uPix, uWide, uSunI, uZoom; uniform vec2 uWind; uniform vec3 uSkyAmb, uRiderPos;
varying vec3 vCol;
${AERIAL_GLSL}
${GRID_GLSL}
${GROUND_GLSL}
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
  uniform mat4 sunShadowMatrix[ 2 ]; uniform vec4 sunShadowCascade[ 2 ]; uniform highp sampler2DShadow sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ];
#endif
float groundAt(vec2 xz, out vec3 n) {
  vec2 g = clamp((xz - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001), i = floor(g), f = g - i; ivec2 c = ivec2(i);
  float a = texelFetch(uHeight, c, 0).r, b = texelFetch(uHeight, c + ivec2(1, 0), 0).r, d = texelFetch(uHeight, c + ivec2(0, 1), 0).r, e = texelFetch(uHeight, c + ivec2(1, 1), 0).r;
  bool lo = f.x + f.y < 1.0; n = normalize(lo ? vec3(a - b, uGridRes, a - d) : vec3(d - e, uGridRes, b - e));
  return lo ? a + (b - a) * f.x + (d - a) * f.y : e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y);
}
float sunAt(vec3 w, vec2 foot) {
  vec2 k = texture2D(uShadowBake, gridUV(foot)).rg;
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
    float vz = -(viewMatrix * vec4(w, 1.0)).z;
    if (vz < sunShadowCascade[1].z) { vec4 s = (vz < sunShadowCascade[0].z ? sunShadowMatrix[0] : sunShadowMatrix[1]) * vec4(w, 1.0); return k.r * texture(sunShadowMap[0], vec3(s.xy / s.w, s.z / s.w - 0.0006)); }
  #endif
  return k.r * smoothstep(0.25, 0.95, k.g);
}
// the square's own turn, so that no two neighbours are alike; r: four random numbers of this blade
vec2 rootOf(out vec4 r) {
  float th = fract(sin(dot(aT, vec2(0.1271, 0.3117))) * 43758.5453); vec2 q = aB.xy;
  q = th < 0.25 ? q : th < 0.5 ? vec2(1.0 - q.y, q.x) : th < 0.75 ? 1.0 - q : vec2(q.y, 1.0 - q.x);
  r = fract(aB.wwww * vec4(1.0, 17.13, 43.71, 91.97) + th * vec4(1.0, 7.7, 3.3, 5.1)); return aT + q * ${TILE.toFixed(1)};
}
// wind: broad gusts that travel over the field and a flutter inside them
vec2 windAt(vec2 xz, float own) {
  float s = length(uWind); vec2 d = uWind / max(s, 1e-3);
  float gust = textureLod(uNoise, (xz - d * uTime * 5.2) / 47.0, 0.0).r, flut = textureLod(uNoise, (xz - d * uTime * 2.4) / 8.3, 0.0).g;
  return d * s * (0.05 + 1.25 * smoothstep(0.30, 0.78, gust) * (0.55 + 0.9 * flut) + 0.10 * sin(uTime * (3.0 + own * 2.5) + own * 40.0));
}
// nothing tall right in front of the camera or between it and the rider
float clearView(vec3 p) {
  vec3 v = p - cameraPosition, c = uRiderPos + vec3(0.0, 0.7, 0.0) - cameraPosition; float L = length(c); vec3 d = c / max(L, 1e-3); float t = dot(v, d);
  float a = smoothstep(0.5, 1.6, length(v)); if (t > 0.0 && t < L) a = min(a, mix(0.25, 1.0, smoothstep(0.25, 0.9, length(v - d * t)))); return a;
}
`;

// the side camera looks across the verge: nothing on this side of the rider may stand higher than the line from the camera to the wheels
const SIDE_CUT = /* glsl */`
uniform vec4 uCut;
float sideCut(vec3 root, float h) {
  if (uCut.x < 0.01) return h;
  float t = -(viewMatrix * vec4(root, 1.0)).z; if (t > uCut.y - 0.25) return h;
  return mix(h, min(h, max(mix(cameraPosition.y, uCut.z, clamp(t / uCut.y, 0.0, 1.0)) - root.y, 0.05)), uCut.x);
}
`;

const BLADE_VERT = COMMON + SIDE_CUT + /* glsl */`
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0);
  vec4 r; vec2 rz = rootOf(r); vec4 m = turfAt(rz);
  if (m.x + (r.y - 0.5) * 0.22 < 0.05 || r.z > m.w * turfHere(rz)) return;
  vec3 gn; float y = groundAt(rz, gn); vec3 root = vec3(rz.x, y - 0.012, rz.y); float dist = distance(cameraPosition, root);
  float keep = min(1.0, pow(4.3 / (dist * uZoom), 1.38)), s = smoothstep(0.0, 0.25, 1.0 - aB.z / keep) * (1.0 - smoothstep(uBladeR * 0.70, uBladeR, dist));
  if (s <= 0.0) return;
  float t = position.y, long_ = smoothstep(0.15, 0.7, m.z), stalk = step(0.90, r.w) * step(0.35, long_);
  float trail = (1.0 - smoothstep(0.62, 0.74, m.w)) * (1.0 - smoothstep(0.04, 0.12, m.z)); root.y += max(m.y - 0.046, 0.0) * trail; m.y = mix(m.y, min(m.y, 0.046), trail);   // short trodden grass on the course, which lies a little above the land
  float clump = smoothstep(0.30, 0.72, textureLod(uNoise, rz / 4.9, 0.0).g * 0.62 + textureLod(uNoise, rz / 1.9 + 0.3, 0.0).r * 0.38);   // tufts, half a metre to a stride across
  float h = m.y * mix((0.55 + 0.80 * r.x) * mix(0.66, 1.62, clump), 0.80 + 0.45 * r.x, long_) * s * mix(1.0, 1.30, stalk); h *= mix(1.0, clearView(root + vec3(0.0, h, 0.0)), smoothstep(0.08, 0.3, h)); h = sideCut(root, h);
  // how it hangs: its own lean, and the wind
  float a1 = r.y * 6.2832, a2 = r.w * 40.0; vec2 lean = vec2(cos(a1), sin(a1)) * mix(0.30 + 0.60 * r.z, 0.22 + 0.42 * r.z, long_) + windAt(rz, r.x) * mix(0.14, 0.62, smoothstep(0.08, 0.5, h));
  lean *= 1.0 + 1.1 * trail; lean *= min(1.0, 1.05 / max(length(lean), 1e-3)); float b2 = dot(lean, lean);
  vec3 p = root + vec3(lean.x * h * t * t, h * (t - 0.40 * b2 * t * t), lean.y * h * t * t), T = normalize(vec3(2.0 * lean.x * t, 1.0 - 0.80 * b2 * t, 2.0 * lean.y * t)), W = vec3(cos(a2), 0.0, sin(a2));
  float hw = 0.5 * mix(0.0076, 0.0096, long_) * (0.70 + 0.60 * r.x) * uWide * pow(keep, mix(-0.62, -0.50, long_)) * (1.0 - 0.35 * t);
  if (stalk > 0.5) hw *= t > 0.6 ? 1.9 : 0.42;
  hw = max(hw, 0.46 * dist * uPix); vec3 E = normalize(vec3(p.z - cameraPosition.z, 0.0, cameraPosition.x - p.x)); E *= dot(E, W) < 0.0 ? -1.0 : 1.0;
  p += normalize(mix(W, E, 0.80 * smoothstep(2.5, 9.0, dist))) * (position.x * hw);
  vec3 N = normalize(cross(W, T)); N = normalize(N + W * position.x * 0.45);

  // colour: the ground's own rule, varied from blade to blade
  vec4 na = textureLod(uNoise, rz / 260.0, 0.0), nb = textureLod(uNoise, rz / 41.0, 0.0), nc = textureLod(uNoise, rz / 7.3, 0.0);
  vec3 alb = grassTone(na, nb, nc, m.z) * (0.70 + 0.62 * r.z) * mix(vec3(0.94, 1.0, 0.98), vec3(1.20, 1.04, 0.78), r.x * r.x);
  float dry = step(1.0 - (0.035 + 0.17 * m.z + 0.16 * smoothstep(0.55, 0.85, nc.r)), r.y); alb = mix(alb, vec3(0.212, 0.184, 0.118) * (0.65 + 0.6 * r.x), max(dry * 0.85, stalk * smoothstep(0.35, 0.8, t)));
  alb = mix(alb, mix(alb * vec3(0.70, 0.98, 0.72), alb, smoothstep(0.05, 0.60, t)), long_);   // long grass is still green at the foot
  alb *= mix(0.84, 1.14, clump * (1.0 - long_) + long_ * r.z);
  alb *= mix(0.62, 1.12, smoothstep(0.0, 0.85, t)); alb = mix(alb, alb * vec3(1.22, 1.08, 0.84), t * t * 0.45); alb = mix(alb, vec3(0.128, 0.110, 0.048) * (0.7 + 0.6 * r.z), trail * 0.50);

  // light: sun on the side we see or shining through from behind, less of it deep down between the blades; sky from above
  vec3 V = normalize(cameraPosition - p); float sg = dot(N, V) < 0.0 ? -1.0 : 1.0, nl = dot(N, uSunDir) * sg, far = smoothstep(8.0, 34.0, dist);
  float deep = mix(0.24, 1.0, smoothstep(0.0, 0.80, t)); deep = mix(deep, 0.82, far * 0.8);
  float straw = smoothstep(0.92, 1.12, alb.r / max(alb.g, 1e-4)); vec3 thru = mix(vec3(1.62, 1.38, 0.56), vec3(1.36, 1.28, 0.90), straw);   // light through a green blade is yellow, through a dry one pale
  vec3 lit = alb * (0.14 + 0.86 * max(nl, 0.0)) + alb * thru * max(-nl, 0.0) * 0.86; lit = mix(lit, grassFar(alb, normalize(gn + vec3(0.0, 0.6, 0.0)), -V, uSunDir) * 1.12, 0.30 + 0.62 * far);
  float gloss = pow(max(dot(N * sg, normalize(uSunDir + V)), 0.0), 22.0) * 0.085 * t * (1.0 - 0.6 * far);
  vec3 col = uSunColor * uSunI * RECIPROCAL_PI * sunAt(root + vec3(0.0, max(0.04, h * 0.6), 0.0), rz) * deep * (lit + gloss);
  col += uSkyAmb * alb * mix(0.42, 1.0, mix(smoothstep(0.0, 0.8, t), 0.8, far * 0.8)) * (0.80 + 0.2 * N.y * sg);
  vCol = applyAerial(col, p); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FLOWER_VERT = COMMON + SIDE_CUT + /* glsl */`
uniform float uFlowerR;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0);
  vec4 r; vec2 rz = rootOf(r); vec4 m = turfAt(rz);
  if (m.x < 0.12 || r.z > m.w * turfHere(rz) || m.y < 0.06) return;
  vec3 gn; float y = groundAt(rz, gn); vec3 root = vec3(rz.x, y, rz.y); float dist = distance(cameraPosition, root), s = (1.0 - smoothstep(uFlowerR * 0.6, uFlowerR, dist)) * smoothstep(0.0, 0.3, 1.0 - aB.z * smoothstep(3.0, uFlowerR, dist) * 1.3);
  if (s <= 0.0) return;
  // which flower: each has its own drifts
  float f1 = textureLod(uNoise, rz / 8.3, 0.0).g, f2 = textureLod(uNoise, rz / 13.7 + 0.5, 0.0).b, f3 = textureLod(uNoise, rz / 27.0 + 0.2, 0.0).r, f4 = textureLod(uNoise, rz / 39.0 + 0.7, 0.0).g;
  bool wild = m.z > 0.5; float R, H, notch = 0.62, cup = 0.08; vec3 petal, mid;   // cup: how far the petals turn up
  if (wild) {
    H = m.y * (0.85 + 0.45 * r.x);
    if (f1 > 0.50 + 0.30 * r.y) { R = 0.024; petal = vec3(0.80, 0.80, 0.74); mid = vec3(0.72, 0.42, 0.02); }           // oxeye daisy
    else if (f3 > 0.48 + 0.30 * r.w) { R = 0.018; petal = vec3(0.34, 0.085, 0.34); mid = vec3(0.22, 0.05, 0.22); notch = 0.8; cup = 0.85; }  // knapweed
    else if (f2 > 0.46 + 0.30 * r.y) { R = 0.014; petal = vec3(0.86, 0.58, 0.012); mid = vec3(0.70, 0.48, 0.02); notch = 0.9; cup = 0.6; }  // buttercup
    else if (f4 > 0.66 + 0.20 * r.w) { R = 0.034; petal = vec3(0.62, 0.030, 0.012); mid = vec3(0.03, 0.015, 0.02); notch = 0.90; cup = 0.75; } // poppy
    else return;
  } else {
    H = m.y * 0.95 + 0.014;
    if (f1 > 0.50 + 0.26 * r.y) { R = 0.0125; petal = vec3(0.82, 0.81, 0.77); mid = vec3(0.78, 0.50, 0.02); }          // daisy
    else if (f3 > 0.60 + 0.24 * r.w) { R = 0.0115; petal = vec3(0.70, 0.60, 0.56); mid = vec3(0.62, 0.50, 0.44); notch = 0.95; cup = -0.5; }  // white clover
    else if (f2 > 0.60 + 0.24 * r.y) { R = 0.0120; petal = vec3(0.86, 0.60, 0.012); mid = vec3(0.70, 0.48, 0.02); H *= 1.25; notch = 0.9; cup = 0.5; }  // buttercup
    else if (r.w > 0.972) { R = 0.0190; petal = vec3(0.86, 0.50, 0.010); mid = vec3(0.80, 0.42, 0.008); notch = 0.86; }  // dandelion
    else return;
  }
  R *= (0.80 + 0.45 * r.x) * s; R = max(R, 0.9 * dist * uPix * s); H *= mix(1.0, clearView(root + vec3(0.0, H, 0.0)), step(0.2, H)); H = sideCut(root, H);
  float a1 = r.y * 6.2832; vec2 lean = vec2(cos(a1), sin(a1)) * 0.16 + windAt(rz, r.x) * mix(0.10, 0.42, smoothstep(0.08, 0.5, H)); vec3 top = root + vec3(lean.x * H, H * (1.0 - 0.3 * dot(lean, lean)), lean.y * H), p, N, alb;
  vec3 V0 = normalize(cameraPosition - top);
  if (position.z < 0.5) { vec3 side = normalize(cross(V0, vec3(0.0, 1.0, 0.0))); p = mix(root, top, position.y) + side * position.x * max(0.0012, 0.35 * dist * uPix); N = V0; alb = vec3(0.055, 0.095, 0.024); }
  else {
    // the head looks up, a little to the sun and a little its own way
    vec3 F = normalize(vec3(cos(a1 * 3.0) * 0.35, 1.0, sin(a1 * 3.0) * 0.35) + uSunDir * 0.35), A = normalize(cross(F, vec3(0.31, 0.12, 0.94))), B = cross(F, A);
    float q = position.z < 1.5 ? 0.0 : position.z < 2.5 ? 1.0 : notch; vec3 O = A * position.x + B * position.y; p = top + O * R * q * (1.0 - 0.22 * abs(cup)) + F * R * (position.z < 1.5 ? 0.10 : cup * (position.z < 2.5 ? 1.0 : 0.78)); N = normalize(F + O * (0.25 - cup) * q); alb = position.z < 1.5 ? mid : petal * (0.82 + 0.18 * q);
  }
  float nl = dot(N, uSunDir); vec3 col = uSunColor * uSunI * RECIPROCAL_PI * sunAt(root + vec3(0.0, H, 0.0), rz) * alb * (max(nl, 0.0) * 0.8 + 0.22) + uSkyAmb * alb * 0.85;
  vCol = applyAerial(col, p); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = 'varying vec3 vCol; void main() { gl_FragColor = vec4(vCol, 0.4); }';   // 0.4: like leaves, no contact shading between blades (render/post.js)

export function createGrass({ hf, lc, roadIdx, bIdx, features, trees, cfg, renderer, heightTex, gardens, shore, feet, yard, corners }) {
  const Q = SIZE[cfg.tier] || SIZE.medium, turf = createTurfMap({ hf, lc, roadIdx, bIdx, features, trees, gardens, shore, feet, yard, corners }), group = new THREE.Group(); group.name = 'grass';
  const n = cfg.mobile ? Math.round(Q.n * 0.7) : Q.n, own = { uHeight: { value: heightTex }, uPix: { value: 0.001 }, uWide: { value: Math.pow(1350 / n, 0.42) }, uZoom: { value: 1 }, uFlowerR: { value: Q.fr }, ...GROUND };
  GROUND.uBladeR.value = Q.r;
  const mat = (vs) => new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...U, ...own }, lights: true, side: THREE.DoubleSide, vertexShader: vs, fragmentShader: FRAG });   // lights: for the sun's shadow map
  const P = places(n, 11), PF = places(Q.fl, 29), M1 = mat(BLADE_VERT), M2 = mat(FLOWER_VERT), sets = [];
  const add = (g, m, cap) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aT', a); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; group.add(mesh); const S = { g, a, cap, n: 0, mesh }; sets.push(S); return S; };
  const near = add(bladeGeometry(P, n, n, 4), M1, 260), mid = add(bladeGeometry(P, n, Math.ceil(n * MID), 2), M1, 900), far = add(bladeGeometry(P, n, Math.ceil(n * FAR), 1), M1, 3200), fl = add(flowerGeometry(PF, Q.fl, Q.fl), M2, 1200);
  const put = (S, x, z) => { if (S.n < S.cap) { S.a.array[S.n * 2] = x; S.a.array[S.n * 2 + 1] = z; S.n++; } };
  const M = new THREE.Matrix4(), F = new THREE.Frustum(), pl = new Float32Array(24); let R = Q.r;
  return {
    mesh: group, turf,
    stats: () => ({ near: near.n, mid: mid.n, far: far.n, flowers: fl.n, ktris: Math.round(sets.reduce((s, S) => s + S.n * S.g.index.count / 3, 0) / 1000) }),
    setRadius(k) { R = Q.r * k; GROUND.uBladeR.value = R; },
    update(cam) {
      const p = cam.position; if (p.y - hf.sample(p.x, p.z) > 55) { group.visible = false; return; }
      group.visible = true; turf.update(p.x, p.z); const tf = Math.tan(cam.fov * Math.PI / 360), zoom = Math.min(1, Math.max(0.28, tf / 0.52)); own.uZoom.value = zoom; own.uPix.value = 2 * tf / Math.max(320, renderer.domElement.height);
      M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(M); F.planes.forEach((q, i) => { pl[i * 4] = q.normal.x; pl[i * 4 + 1] = q.normal.y; pl[i * 4 + 2] = q.normal.z; pl[i * 4 + 3] = q.constant; });
      for (const S of sets) S.n = 0;
      const c = Math.ceil(R / TILE) + 1, cx = Math.floor(p.x / TILE), cz = Math.floor(p.z / TILE), rr = (R + 1.4) ** 2, fr = own.uFlowerR.value;
      for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) {
        const x = (cx + i + 0.5) * TILE, z = (cz + j + 0.5) * TILE, dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz; if (d2 > rr || !turf.grows(x, z)) continue;
        const y = hf.sample(x, z) + 0.2; let out = false; for (let k = 0; k < 20; k += 4) if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -2.1) { out = true; break; } if (out) continue;
        const d = Math.sqrt(d2 + (p.y - y) ** 2) - 1.5; put(d * zoom < D0 ? near : d * zoom < D1 ? mid : far, x - 1, z - 1); if (d < fr) put(fl, x - 1, z - 1);
      }
      for (const S of sets) { S.g.instanceCount = S.n; S.mesh.visible = S.n > 0; if (S.n) { S.a.clearUpdateRanges(); S.a.addUpdateRange(0, S.n * 2); S.a.needsUpdate = true; } }
    },
  };
}
