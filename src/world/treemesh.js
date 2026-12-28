import * as THREE from 'three';
import { U, LITE, AERIAL_GLSL, GRID_GLSL, OCC_GLSL, GRAIN_GLSL, FINE_GLSL } from './shared.js';
import { lightly } from '../render/lite.js';
import { leafVert, woodVert, farVert, LEAF_LITE, WOOD_LITE, FAR_LITE } from './litetree.js';
import { mulberry32 } from './heightfield.js';
import { growTree, KINDS } from './treegen.js';
import { leafAtlas, CELL_OF, coverMips, tidyCells, mipTexture, sizedPicture, stripSheet } from './leaves.js';

// =====================================================================================
// Turns grown trees (treegen.js) into things the graphics card can draw: leaf cards, bark-covered tubes, a flat picture of every
// tree for the distance, and the light on all of them.
//
// Every version of a tree comes from the same list of leafy twigs. With distance, twigs drop out one at a time while the
// ones that stay grow to fill the gap, so nothing jumps: the close model at 45 m is exactly the middle model at 45 m, and the
// far picture was taken of the same tree under the same rules of light.
// =====================================================================================

export const VARIANTS = [['oak', 1], ['oak', 4], ['sycamore', 2], ['sycamore', 5], ['ash', 1], ['birch', 3], ['beech', 2], ['conifer', 1], ['thorn', 1], ['thorn', 6]];
export const VAR_OF = { oak: [0, 1], sycamore: [2, 3], ash: [4], birch: [5], beech: [6], conifer: [7], thorn: [8, 9] };
const BARK_OF = { oak: 0, sycamore: 1, ash: 2, birch: 3, beech: 4, conifer: 5, thorn: 0 };
export const KIND_BASE = VARIANTS.map(([k]) => ({ kind: k, H: KINDS[k].H, R: KINDS[k].R, base: KINDS[k].base * KINDS[k].H, foot: KINDS[k].trunk * 1.66, bark: BARK_OF[k] }));   // foot: how wide the trunk is where it enters the ground
export const S1 = 0.38, S2 = 0.21, SHADOW_FAR_SHARE = 0.05, GROW = 0.46;   // shares of the twigs: middle model starts / ends with, far shadows
const VIEWS = 8, COLS = VIEWS + 1, thin = () => (LITE.on ? 0.55 : 1);   // the light way of drawing: only so many of the twigs, each a little larger
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const i8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127))), u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

function leafGeo(tree, share, rows) {
  const cell = CELL_OF[tree.kind], n = Math.min(tree.sprays.length, Math.ceil(tree.sprays.length * share)), V = n * rows * 2;
  const pos = new Float32Array(V * 3), off = new Float32Array(V * 3), nor = new Int8Array(V * 4), fac = new Int8Array(V * 4), tan = new Int8Array(V * 4), uv = new Uint16Array(V * 2), sun = new Uint8Array(V * 4), mis = new Uint8Array(V * 4), idx = [];
  let v = 0;
  for (let i = 0; i < n; i++) {
    const s = tree.sprays[i], r = unit(cross(s.d, s.f)), c = cell + s.cell, cx = c % 4, cy = Math.floor(c / 4), e = 0.004, flip = s.hue > 0.5 ? 1 : -1, bend = rows > 2 ? 0.16 : 0;
    for (let q = 0; q < rows; q++) for (let k = 0; k < 2; k++, v++) {
      const t = q / (rows - 1), x = (k - 0.5) * s.s, y = t * s.s, b = bend * s.s * t * t;
      pos.set(s.p, v * 3);
      off[v * 3] = r[0] * x + s.d[0] * y - s.f[0] * b; off[v * 3 + 1] = r[1] * x + s.d[1] * y - s.f[1] * b - b * 0.5; off[v * 3 + 2] = r[2] * x + s.d[2] * y - s.f[2] * b;
      nor.set([i8(s.n[0]), i8(s.n[1]), i8(s.n[2]), 0], v * 4);
      const f = unit([s.f[0] + s.d[0] * t * bend * 2, s.f[1] + s.d[1] * t * bend * 2, s.f[2] + s.d[2] * t * bend * 2]); fac.set([i8(f[0]), i8(f[1]), i8(f[2]), i8(t)], v * 4); tan.set([i8(s.d[0]), i8(s.d[1]), i8(s.d[2]), i8(flip)], v * 4);
      const uu = flip > 0 ? k : 1 - k; uv[v * 2] = (cx + e + uu * (1 - 2 * e)) / 4 * 65535; uv[v * 2 + 1] = (cy + e + t * (1 - 2 * e)) / 4 * 65535;
      for (let y4 = 0; y4 < 4; y4++) sun[v * 4 + y4] = u8(s.sun[0][y4] + (s.sun[1][y4] - s.sun[0][y4]) * t);
      mis.set([u8(s.ao[0] + (s.ao[1] - s.ao[0]) * t), u8((i + 0.5) / tree.sprays.length), u8(s.hue), u8(s.h)], v * 4);
    }
    const b = v - rows * 2; for (let q = 0; q + 1 < rows; q++) { const a = b + q * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aO', new THREE.BufferAttribute(off, 3)); g.setAttribute('aN', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aF', new THREE.BufferAttribute(fac, 4, true)); g.setAttribute('aT', new THREE.BufferAttribute(tan, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true)); g.setAttribute('aL', new THREE.BufferAttribute(sun, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(mis, 4, true)); g.setIndex(idx); return g;
}

// trunk and branches as tubes; sides: how many flat faces for the trunk, the limbs, the branches (0: leave them out)
function woodGeo(tree, sides, step = 1) {
  const pos = [], nor = [], uv = [], sun = [], mis = [], idx = []; let v = 0;
  for (const t of tree.tubes) {
    const S = sides[t.order]; if (!S) continue; const keep = []; for (let i = 0; i < t.pts.length; i++) if (i % step === 0 || i === t.pts.length - 1 || (t.order === 0 && i < 3)) keep.push(i);
    let up = Math.abs(unit([t.pts[1][0] - t.pts[0][0], t.pts[1][1] - t.pts[0][1], t.pts[1][2] - t.pts[0][2]])[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const turns = Math.max(1, Math.round(Math.PI * 2 * t.r[Math.min(3, t.r.length - 1)] / 0.9)); let len = 0;
    keep.forEach((i, w) => {
      const p = t.pts[i], a = t.pts[Math.max(0, i - 1)], b = t.pts[Math.min(t.pts.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), x = unit(cross(up, d)), y = cross(d, x); up = y; if (w) { const o = t.pts[keep[w - 1]]; len += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]); }
      for (let k = 0; k <= S; k++) {
        const an = k / S * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s];
        // roots: the foot of the trunk is ribbed, not round
        const r = t.r[i] * (t.order === 0 ? 1 + 0.16 * Math.exp(-Math.max(0, p[1]) / 0.55) * Math.cos(an * 5 + tree.R) + 0.03 * Math.sin(an * 3 + i) : 1);
        pos.push(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r); nor.push(i8(n[0]), i8(n[1]), i8(n[2]), 0); uv.push(k / S * turns, len / 0.9);
        for (let q = 0; q < 4; q++) sun.push(u8(t.sun[i][q])); mis.push(u8(Math.max(t.order ? 0 : 0.34, t.ao[i]) * (t.order === 0 ? 0.6 + 0.4 * Math.min(1, Math.max(0, p[1]) / 0.6) : 1)), u8(t.order / 3), 0, u8(Math.min(1, t.r[i] / 0.12)));
        if (w && k) idx.push(v - S - 2, v - S - 1, v - 1, v - S - 1, v, v - 1); v++;
      }
    });
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aN', new THREE.BufferAttribute(new Int8Array(nor), 4, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aL', new THREE.BufferAttribute(new Uint8Array(sun), 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(new Uint8Array(mis), 4, true)); g.setIndex(idx); return g;
}

export function buildKinds(sunDir, low = false) {
  return VARIANTS.map(([kind, seed]) => {
    const t = growTree(kind, seed, sunDir), rnd = mulberry32(seed + 77);
    // twigs in random order: the first part of the list is a fair, thinner sample of the whole crown
    for (let i = t.sprays.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), a = t.sprays[i]; t.sprays[i] = t.sprays[j]; t.sprays[j] = a; }
    return { kind, H: t.H, R: t.R, base: t.base, half: t.R + 1.3, top: t.H + 1.1, bark: BARK_OF[kind],
      leaf: [leafGeo(t, thin(), low ? 2 : 3), leafGeo(t, S1 * 1.1 * thin(), 2), leafGeo(t, S1 * 0.9 * (LITE.on ? 0.7 : 1), 2), leafGeo(t, SHADOW_FAR_SHARE, 2)], whole: LITE.on ? leafGeo(t, 1, 2) : null,
      wood: [woodGeo(t, low ? [8, 4, 0] : [12, 6, 3], 1), woodGeo(t, [6, 4, 0], 2), woodGeo(t, [5, 3, 0], 3), woodGeo(t, [3, 0, 0], 4)] };
  });
}

// ------------------------------------------------------------------ shader pieces
const PLACE = /* glsl */`
attribute vec4 iA;   // foot of the tree, turn
attribute vec4 iB;   // stretch sideways, stretch up, size of the twigs, bare stem (share of the height)
attribute vec4 iC;   // tint, quarter turn 0-3
attribute vec4 iD;   // height the sun reaches down to (neighbours shade everything below), own random number, kind, -
uniform vec4 uKind;  // start of the crown, height, radius, bark
uniform float uTime; uniform vec2 uWind; uniform sampler2D uNoise;
vec3 turnY(vec3 v) { float c = cos(iA.w), s = sin(iA.w); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
float liftY(float y) { float b = uKind.x, L = iB.w * uKind.y; return y < b ? y * (b + L) / b : b + L + (y - b) * (uKind.y - b - L) / (uKind.y - b); }
vec3 sway(float hh, float ph) {   // slow bending of the whole tree, gusts roll over the land
  float g = textureLod(uNoise, (iA.xz - uWind * uTime * 4.5) / 170.0, 0.0).r, p = dot(iA.xz, vec2(0.13, 0.17));
  float a = (0.25 + 1.3 * g) * (0.55 + 0.5 * sin(uTime * 1.05 + p) + 0.22 * sin(uTime * 2.2 + p * 1.7 + ph));
  float k = min(hh, 24.0) / 14.0; return vec3(uWind.x, 0.0, uWind.y) * a * 0.17 * k * k;
}
float treeSize() { return clamp(iB.y * uKind.y / 12.0, 0.55, 1.7); }
`;
// how light falls on leaves, the same for a card a metre away and for a tree on the horizon
export const LEAFLIGHT = /* glsl */`
uniform float uSunI; uniform vec3 uSkyAmb;
vec3 leafLight(vec3 alb, vec3 nl, vec3 nc, float vis, float ao, vec3 toEye, float detail, float gloss, float leafy) {
  vec3 thr = alb * mix(vec3(0.5), vec3(1.14, 1.12, 0.46), leafy);                                         // light that has come through a leaf is yellower
  float c = dot(nl, uSunDir), cc = dot(nc, uSunDir), into = pow(clamp(dot(-toEye, uSunDir), 0.0, 1.0), 3.0);
  vec3 near = alb * max(c, 0.0) + thr * max(-c, 0.0) * (0.72 + 0.65 * into), avg = alb * (0.27 + 0.25 * cc) + thr * (0.20 - 0.17 * cc) * (0.8 + 0.8 * into);
  vec3 sun = uSunColor * uSunI * 0.3183 * vis;
  vec3 h = normalize(uSunDir + toEye); float sp = pow(max(dot(nl, h), 0.0), 34.0) * 0.07 * gloss * detail;
  vec3 col = sun * (mix(avg, near * 0.72 + avg * 0.36, detail) + sp);
  col += alb * uSkyAmb * ao * (0.62 + 0.38 * nc.y);                                 // blue-ish light of the open sky
  col += leafy * alb * alb * vec3(3.0, 5.2, 1.6) * uSunColor * uSunI * 0.3183 * ao * (0.30 + 0.25 * vis);   // green glow: sun scattered from leaf to leaf
  col += alb * uSunColor * uSunI * vec3(0.016, 0.018, 0.008) * clamp(0.5 - nc.y * 0.5, 0.0, 1.0) * ao;   // sunlight coming back up off the grass
  return col;
}
float neighbourShade(float y, float line) { return mix(0.10, 1.0, smoothstep(line - 1.6, line + 1.8, y)); }
`;
const LEAF_VERT = /* glsl */`
attribute vec3 aO; attribute vec4 aN; attribute vec4 aF; attribute vec4 aT; attribute vec4 aL; attribute vec4 aM;
uniform vec4 uLod;   // full detail up to, middle model from, far pictures from, share for shadows (0: not a shadow)
uniform vec3 uEye; uniform vec3 uRiderPos;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vF; varying vec3 vT; varying vec4 vTint; varying vec3 vK; varying float vFade; varying float vFlip; varying float vFine;
${PLACE}
void main() {
  float d = distance(iA.xyz + vec3(0.0, iB.y * uKind.y * 0.5, 0.0), uEye) / treeSize();
  vFine = smoothstep(mix(uLod.x, uLod.y, 0.2), uLod.y, d);
  float share = uLod.w > 0.0 ? uLod.w : d < uLod.y ? mix(1.0, ${S1.toFixed(3)}, smoothstep(uLod.x, uLod.y, d)) : mix(${S1.toFixed(3)}, ${S2.toFixed(3)}, smoothstep(uLod.y, uLod.z, d));
  #ifdef THIN
    share *= THIN;
  #endif
  float top = share * 1.08, keep = 1.0 - smoothstep(top - 0.08 * share - 0.01, top, aM.y), grow = pow(share, -${GROW.toFixed(3)}) * keep * iB.z;
  vec3 p = position; p.y = liftY(p.y); p *= iB.xyx; float hh = p.y; p = turnY(p) + iA.xyz + sway(hh, aM.w * 3.0);
  float len = length(aO) * iB.z;
  #ifndef SHADOW
    // twigs draw back from the camera and from the line between camera and rider, so the view is never blocked and the rest of the tree stays
    { vec3 r = uRiderPos + vec3(0.0, 1.0, 0.0) - uEye, q = p - uEye; float t = clamp(dot(q, r) / max(dot(r, r), 1e-3), 0.0, 1.0);
      float a = distance(q, r * t); grow *= min(smoothstep(1.7, 3.6, a), smoothstep(2.4, 5.2, length(q))); }
  #endif
  vec3 o = turnY(aO) * grow, f = turnY(aF.xyz), dd = turnY(aT.xyz);
  float ph = aM.w * 40.0 + dot(p.xz, vec2(0.6, 0.8)), fl = aF.w * grow * (0.5 + length(uWind));
  o += (f * (sin(uTime * 2.7 + ph) * 0.045 + sin(uTime * 6.3 + ph * 1.9) * 0.018) + cross(dd, f) * sin(uTime * 3.4 + ph * 1.3) * 0.022) * fl;
  vec3 w = p + o;
  vUv = uv; vW = w; vN = turnY(aN.xyz); vF = f; vT = dd; vFlip = aT.w;
  float vis = dot(aL, vec4(lessThan(abs(iC.www - vec3(0.0, 1.0, 2.0)), vec3(0.5)), abs(iC.w - 3.0) < 0.5));
  vK = vec3(vis, aM.x, iD.x); vTint = vec4(iC.rgb * mix(vec3(0.90, 0.95, 1.06), vec3(1.09, 1.04, 0.92), aM.z), 1.0);
  vFade = smoothstep(uLod.z - 9.0, uLod.z, d + (iD.y - 0.5) * 12.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const LEAF_FRAG = /* glsl */`
#include <common>
uniform sampler2D uLeafA; uniform sampler2D uLeafB; uniform sampler2D uNoise;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vF; varying vec3 vT; varying vec4 vTint; varying vec3 vK; varying float vFade; varying float vFlip; varying float vFine;
${FINE_GLSL} ${AERIAL_GLSL} ${GRID_GLSL} ${OCC_GLSL} ${LEAFLIGHT}
// spots as big as a leaf (g counts leaves), but never smaller than about three pixels: a crown keeps its fine grain at any distance
vec2 leafSpots(vec2 g, vec2 dx, vec2 dy) {
  float l = max(0.0, log2(max(length(dx), length(dy)) * 2.6)), k = exp2(-floor(l)) / 64.0;
  return mix(textureGrad(uNoise, g * k, dx * k, dy * k).ab, textureGrad(uNoise, g * k * 0.5 + 0.37, dx * k * 0.5, dy * k * 0.5).ab, fract(l));
}
void main() {
  // further off a card stands for more twigs: it wears its picture four times, so leaves stay as small as they are close by
  vec2 c4 = vUv * 4.0, cell = floor(c4), l = c4 - cell, gx = dFdx(vUv), gy = dFdy(vUv), uv = vUv; float turn = 1.0, dith;
  #ifdef RICH
    float across = mix(10.0, 19.0, vFine); vec2 sp = leafSpots((l + vTint.xy * 7.0) * across, dFdx(c4) * across, dFdy(c4) * across); dith = clamp((sp.y - 0.2) * 1.7, 0.01, 0.99); gx *= 0.62; gy *= 0.62;
  #else
    vec2 sp = vec2(0.5); dith = 0.5;
  #endif
  if (dith < vFine) { vec2 m = l * 2.0, id = floor(m); m -= id; if (abs(id.x + id.y - 1.0) < 0.5) { m.x = 1.0 - m.x; turn = -1.0; } uv = (cell + 0.004 + 0.992 * m) * 0.25; gx *= 2.0; gy *= 2.0; }
  vec4 a = textureGrad(uLeafA, uv, gx, gy);
  if (a.a + (sp.x - 0.5) * 0.8 < 0.5) discard;
  if (vFade > 0.0 && ign(gl_FragCoord.xy) < vFade) discard;
  vec4 b = textureGrad(uLeafB, uv, gx, gy); vec3 V = normalize(cameraPosition - vW), F = normalize(vF), T = normalize(vT - F * dot(F, vT)), R = cross(T, F) * vFlip * turn;
  float dist = distance(vW, cameraPosition), detail = 1.0 - 0.6 * smoothstep(40.0, 130.0, dist), vis = vK.x;
  vec2 q = b.xy * 2.0 - 1.0;
  #ifdef RICH
    // every leaf hangs its own way; light that gets through a crown falls as spots, some leaves bright and their neighbours in shade
    q += (sp.yx - 0.5) * (0.5 + 0.9 * smoothstep(8.0, 40.0, dist)); q /= max(1.0, length(q) * 1.05);
    float want = mix(0.80, 0.16, vis); vis = mix(vis, smoothstep(want - 0.11, want + 0.11, sp.x), 0.80); a.rgb *= 0.72 + 0.56 * sp.y;
  #endif
  vec3 nl = R * q.x + T * q.y + F * sqrt(max(0.0, 1.0 - dot(q, q))); if (dot(F, V) < 0.0) nl = -nl;
  vec3 alb = a.rgb * mix(vec3(1.0), vTint.rgb, b.a), nc = normalize(vN);
  vis *= neighbourShade(vW.y, vK.z) * texture2D(uShadowBake, gridUV(vW.xz)).r * cloudSun(vW);
  vec3 col = leafLight(alb, nl, nc, vis, vK.y * mix(1.0, b.z, 0.75), V, detail, b.a, b.a);
  gl_FragColor = vec4(applyAerial(col, vW), 0.4);   // 0.4 marks leaves for the contact shading (render/post.js)
}`;
const WOOD_VERT = /* glsl */`
attribute vec4 aN; attribute vec4 aL; attribute vec4 aM; uniform vec4 uLod; uniform vec3 uEye;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec4 vK; varying float vFade; varying float vThin;
${PLACE}
void main() {
  float d = distance(iA.xyz + vec3(0.0, iB.y * uKind.y * 0.5, 0.0), uEye) / treeSize();
  // branches keep their thickness when a tree is stretched: only the middle line is moved, the skin follows
  vec3 p = position; p.y = liftY(p.y); p *= iB.xyx; float hh = p.y; vec3 w = turnY(p) + iA.xyz + sway(hh, 0.0);
  vUv = uv * vec2(1.0, iB.y); vW = w; vN = turnY(aN.xyz);
  float vis = dot(aL, vec4(lessThan(abs(iC.www - vec3(0.0, 1.0, 2.0)), vec3(0.5)), abs(iC.w - 3.0) < 0.5));
  vK = vec4(vis, aM.x, iD.x, hh); vThin = aM.w; vFade = smoothstep(uLod.z - 9.0, uLod.z, d + (iD.y - 0.5) * 12.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const WOOD_FRAG = /* glsl */`
#include <common>
uniform sampler2DArray uBark; uniform vec4 uKind; uniform sampler2D uNoise;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec4 vK; varying float vFade; varying float vThin;
${FINE_GLSL} ${AERIAL_GLSL} ${GRID_GLSL} ${OCC_GLSL}
uniform float uSunI; uniform vec3 uSkyAmb;
void main() {
  if (vFade > 0.0 && ign(gl_FragCoord.xy) < vFade) discard;
  if (ign(gl_FragCoord.xy) > occFade(vW)) discard;
  vec4 t = texture(uBark, vec3(vUv, uKind.w), uFine.y); vec3 V = normalize(cameraPosition - vW), n = normalize(vN); float dist = distance(vW, cameraPosition);
  // cracks in the bark: tilt the surface by how the depth picture changes
  { vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1), hx = dFdx(t.a), hy = dFdy(t.a); n = normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2) * 0.028 * (1.0 - smoothstep(8.0, 40.0, dist))); }
  vec3 alb = t.rgb * mix(0.36, 1.0, smoothstep(0.05, 0.60, t.a)) * (uKind.w > 4.5 ? vec3(0.62, 0.72, 0.80) : vec3(0.82));
  // broad stains running down the trunk
  { float g1 = texture2D(uNoise, vec2(vUv.x * 0.21 + uKind.w * 0.3, vUv.y * 0.045)).g, g2 = texture2D(uNoise, vec2(vUv.x * 0.55, vUv.y * 0.11 + 0.4)).b; alb *= 0.62 + 0.55 * g1 + 0.30 * g2; }
  alb = mix(vec3(dot(alb, vec3(0.33))) * vec3(0.86, 0.80, 0.70) * (uKind.w > 2.5 && uKind.w < 3.5 ? 0.45 : 0.9), alb, smoothstep(0.1, 0.55, vThin));        // twigs are plain brown
  // moss and green dust on the shady side and round the foot
  float ms = smoothstep(0.35, 0.8, texture2D(uNoise, vW.xz * 0.31 + vW.y * 0.17).g + 0.30 * dot(n.xz, -uSunDir.xz) + 0.45 * exp(-max(vK.w, 0.0) * 0.9) - 0.12); alb = mix(alb, vec3(0.050, 0.068, 0.018) * (0.6 + 0.8 * t.a), ms * 0.55 * vThin);
  float vis = vK.x * mix(0.10, 1.0, smoothstep(vK.z - 1.6, vK.z + 1.8, vW.y)) * texture2D(uShadowBake, gridUV(vW.xz)).r * cloudSun(vW), ao = vK.y * mix(0.45, 1.0, t.a);
  vec3 col = alb * (uSunColor * uSunI * 0.3183 * max(dot(n, uSunDir), 0.0) * vis + uSkyAmb * ao * (0.55 + 0.45 * n.y) + uSunColor * uSunI * vec3(0.022, 0.024, 0.010) * (0.55 - 0.45 * n.y) * ao);
  gl_FragColor = vec4(applyAerial(col, vW), 1.0);
}`;
const FAR_VERT = /* glsl */`
attribute float aRow; uniform vec4 uBox[${VARIANTS.length}]; uniform vec4 uLod; uniform vec3 uEye;
varying vec2 vUv; varying vec3 vW; varying vec3 vR; varying vec3 vUp; varying vec3 vB; varying vec3 vTint; varying vec3 vK; varying vec4 vYaw; varying float vFade;
#ifdef PICKED   // (a tree is given by its number in the picture of all trees, trees.js)
uniform highp sampler2D uTrees; attribute float aTree; vec4 iA, iB, iC, iD;
#else
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
#endif
uniform float uTime; uniform vec2 uWind; uniform sampler2D uNoise;
${GRID_GLSL}
void main() {
  #ifdef PICKED
  { int k = int(aTree + 0.5) * 4; ivec2 t = ivec2(k % PICKED, k / PICKED); iA = texelFetch(uTrees, t, 0); iB = texelFetch(uTrees, t + ivec2(1, 0), 0); iC = texelFetch(uTrees, t + ivec2(2, 0), 0); iD = texelFetch(uTrees, t + ivec2(3, 0), 0); }
  #endif
  vec4 K = uBox[int(iD.z + 0.5)]; float H = K.w, h = iB.y * H; vec3 mid = iA.xyz + vec3(0.0, h * 0.5, 0.0);
  float d = distance(mid, uEye) / clamp(h / 12.0, 0.55, 1.7); vFade = smoothstep(uLod.z - 9.0, uLod.z, d + (iD.y - 0.5) * 12.0);
  vec3 dir = normalize(cameraPosition - mid), hd = normalize(vec3(dir.x, 0.0, dir.z) + 1e-5), right = vec3(hd.z, 0.0, -hd.x);
  float az = atan(hd.x, hd.z) - iA.w, view = mod(floor(az / 6.2831853 * ${VIEWS}.0 + 0.5), ${VIEWS}.0), col = position.x;
  bool above = dir.y > 0.74;
  float ym = aRow < 0.5 ? -0.35 : aRow < 1.5 ? K.z : K.y, L = iB.w * H, yy = ym <= K.z ? ym * (K.z + L) / K.z : K.z + L + (ym - K.z) * (H - K.z - L) / (H - K.z);
  vec3 w; vec2 t;
  if (above) {   // seen from high up: a flat picture from above, turned the way the tree is turned
    float c = cos(iA.w), s = sin(iA.w), y = aRow - 1.0; vec2 q = vec2(col, -y) * K.x * iB.x; vec3 e = vec3(q.x * c + q.y * s, 0.0, q.y * c - q.x * s);
    w = iA.xyz + e + vec3(0.0, h * 0.62, 0.0); t = vec2(col * 0.5 + 0.5, y * 0.5 + 0.5); view = ${VIEWS}.0; vR = vec3(c, 0.0, -s); vUp = vec3(-s, 0.0, -c); vB = vec3(0.0, 1.0, 0.0);
  } else {
    float g = textureLod(uNoise, (iA.xz - uWind * uTime * 4.5) / 170.0, 0.0).r, p = dot(iA.xz, vec2(0.13, 0.17)), k = min(yy * iB.y, 24.0) / 14.0;
    vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(dir, right), 0.4 * smoothstep(0.25, 0.7, dir.y)));
    w = iA.xyz + right * col * K.x * iB.x + up * yy * iB.y; w.xz += uWind * (0.25 + 1.3 * g) * (0.55 + 0.5 * sin(uTime * 1.05 + p)) * 0.17 * k * k;
    t = vec2(col * 0.5 + 0.5, (ym + 0.35) / (K.y + 0.35)); vR = right; vUp = up; vB = normalize(cross(right, up));
  }
  vUv = (vec2(view, floor(iD.z + 0.5)) + mix(vec2(0.006), vec2(0.994), t)) / vec2(${COLS}.0, ${VARIANTS.length}.0);
  vW = w; vTint = iC.rgb; vK = vec3(texture2D(uShadowBake, gridUV(iA.xz)).r * cloudSun(iA.xyz), iD.x, 0.0); vYaw = vec4(lessThan(abs(iC.www - vec3(0.0, 1.0, 2.0)), vec3(0.5)), abs(iC.w - 3.0) < 0.5);
  gl_Position = vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FAR_FRAG = /* glsl */`
#include <common>
uniform sampler2D uFarA; uniform sampler2D uFarB; uniform sampler2D uFarC;
varying vec2 vUv; varying vec3 vW; varying vec3 vR; varying vec3 vUp; varying vec3 vB; varying vec3 vTint; varying vec3 vK; varying vec4 vYaw; varying float vFade;
${FINE_GLSL} ${AERIAL_GLSL} ${LEAFLIGHT}
${GRAIN_GLSL}
float ign(vec2 p) { p += uNz; return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 a = texture2D(uFarA, vUv); if (a.a < 0.5) discard; if (vFade < 1.0 && ign(gl_FragCoord.xy) >= vFade) discard;
  vec4 b = texture2D(uFarB, vUv); float vis = dot(texture2D(uFarC, vUv), vYaw) * vK.x * neighbourShade(vW.y, vK.y);
  vec2 q = b.xy * 2.0 - 1.0; vec3 n = normalize(vR * q.x + vUp * q.y + vB * sqrt(max(0.0, 1.0 - dot(q, q)))), V = normalize(cameraPosition - vW);
  vec3 col = leafLight(a.rgb * mix(vec3(1.0), vTint, b.a), n, n, vis, b.z, V, 0.0, 0.0, b.a);
  gl_FragColor = vec4(applyAerial(col, vW), 0.4);
}`;
const SHADOW_FRAG_LEAF = /* glsl */`uniform sampler2D uLeafA; varying vec2 vUv; void main() { if (texture2D(uLeafA, vUv).a < 0.5) discard; gl_FragColor = vec4(1.0); }`;

export function treeMaterials(kind, atlas, bark, lod, rich = true) {
  const uKind = { value: new THREE.Vector4(kind.base, kind.H, kind.R, kind.bark) }, uni = { ...U, uKind, uLod: lod.uLod, uEye: lod.uEye, uLeafA: { value: atlas.color }, uLeafB: { value: atlas.facing }, uBark: { value: bark } };
  const leaf = new THREE.ShaderMaterial({ uniforms: uni, defines: rich ? { RICH: 1 } : {}, vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, side: THREE.DoubleSide }), wood = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: WOOD_VERT, fragmentShader: WOOD_FRAG });
  if (LITE.on) { lightly(leaf, leafVert(LEAF_VERT), LEAF_LITE, true); leaf.defines.THIN = thin(); lightly(wood, woodVert(WOOD_VERT), WOOD_LITE); }
  const shade = (share, w) => new THREE.ShaderMaterial({ uniforms: { ...uni, uLod: { value: new THREE.Vector4(0, 0, 1e9, share) } }, defines: { SHADOW: 1 }, vertexShader: w ? WOOD_VERT : LEAF_VERT, fragmentShader: w ? 'void main() { gl_FragColor = vec4(1.0); }' : SHADOW_FRAG_LEAF, side: THREE.DoubleSide });
  return { leaf, wood, shadeLeaf: [shade(S1 * 0.83 * (LITE.on ? 0.7 : 1), false), shade(SHADOW_FAR_SHARE / 1.08, false)], shadeWood: shade(0, true) };
}

// ------------------------------------------------------------------ pictures of whole trees for the distance
const BAKE_LEAF_V = `precision highp float; in vec3 position; in vec3 aO; in vec4 aN; in vec2 uv; in vec4 aL; in vec4 aM; uniform mat4 uVP; uniform mat3 uR; out vec2 vUv; out vec3 vN; out vec4 vL; out vec2 vM;
void main() { vUv = uv; vN = uR * aN.xyz; vL = aL; vM = aM.xz; gl_Position = uVP * vec4(position + aO, 1.0); }`;
const BAKE_LEAF_F = `precision highp float; uniform sampler2D uLeafA; uniform sampler2D uLeafB; in vec2 vUv; in vec3 vN; in vec4 vL; in vec2 vM; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() { vec4 a = texture(uLeafA, vUv); if (a.a < 0.5) discard; vec4 b = texture(uLeafB, vUv); vec3 n = normalize(vN);
  o0 = vec4(enc(a.rgb * mix(vec3(1.0), mix(vec3(0.86, 0.95, 1.10), vec3(1.16, 1.05, 0.88), vM.y), b.a)), 1.0); o1 = vec4(n.xy * 0.5 + 0.5, vM.x * mix(1.0, b.z, 0.75), b.a); o2 = vL; }`;
const BAKE_WOOD_V = `precision highp float; in vec3 position; in vec4 aN; in vec2 uv; in vec4 aL; in vec4 aM; uniform mat4 uVP; uniform mat3 uR; out vec2 vUv; out vec3 vN; out vec4 vL; out vec2 vM;
void main() { vUv = uv; vN = uR * aN.xyz; vL = aL; vM = aM.xw; gl_Position = uVP * vec4(position, 1.0); }`;
const BAKE_WOOD_F = `precision highp float; precision highp sampler2DArray; uniform sampler2DArray uBark; uniform float uLayer; in vec2 vUv; in vec3 vN; in vec4 vL; in vec2 vM; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() { vec4 t = texture(uBark, vec3(vUv, uLayer)); vec3 n = normalize(vN), a = t.rgb * mix(0.5, 1.0, t.a) * 0.8; a = mix(vec3(dot(a, vec3(0.33))) * vec3(0.86, 0.80, 0.70) * 0.7, a, smoothstep(0.1, 0.55, vM.y));
  o0 = vec4(enc(a), 1.0); o1 = vec4(n.xy * 0.5 + 0.5, vM.x, 0.0); o2 = vL; }`;

export async function bakeFar(renderer, kinds, atlas, bark, tile) {
  const W = tile * COLS, H = tile * kinds.length, uni = { uVP: { value: new THREE.Matrix4() }, uR: { value: new THREE.Matrix3() }, uLeafA: { value: atlas.color }, uLeafB: { value: atlas.facing }, uBark: { value: bark }, uLayer: { value: 0 } };
  const ml = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: uni, vertexShader: BAKE_LEAF_V, fragmentShader: BAKE_LEAF_F, side: THREE.DoubleSide }), mw = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: uni, vertexShader: BAKE_WOOD_V, fragmentShader: BAKE_WOOD_F });
  const cam = new THREE.OrthographicCamera(), a = new THREE.Vector3(), c = new THREE.Vector3(), plain = (g) => { const o = new THREE.BufferGeometry(); for (const k in g.attributes) if (!/^i[ABCD]$/.test(k)) o.setAttribute(k, g.attributes[k]); o.setIndex(g.index); return o; };
  const px = await stripSheet(renderer, COLS, kinds.length, tile, tile, 3, (row, put) => {
    const K = kinds[row], l = plain(K.whole || K.leaf[0]), w = plain(K.wood[0]);
    for (let v = 0; v < COLS; v++) {
      const set = () => {
        const top = v === VIEWS, an = v / VIEWS * Math.PI * 2; cam.left = -K.half; cam.right = K.half; cam.near = 0.1; cam.far = 80;
        if (top) { cam.top = K.half; cam.bottom = -K.half; cam.up.set(0, 0, -1); cam.position.set(0, 40, 0); cam.lookAt(0, 0, 0); } else { const hh = (K.top + 0.35) / 2; cam.top = hh; cam.bottom = -hh; cam.up.set(0, 1, 0); c.set(0, hh - 0.35, 0); a.set(Math.sin(an), 0, Math.cos(an)); cam.position.copy(c).addScaledVector(a, 40); cam.lookAt(c); }
        cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); uni.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); uni.uR.value.setFromMatrix4(cam.matrixWorldInverse); uni.uLayer.value = K.bark;
      };
      put(new THREE.Mesh(w, mw), v, set); put(new THREE.Mesh(l, ml), v, set);
    }
  });
  ml.dispose(); mw.dispose();
  tidyCells(px[0], [px[1], px[2]], W, H, COLS, kinds.length); const m = coverMips(px[0], px[1], W, COLS, kinds.length, H, 0.5, [px[2]]);
  const f = { a: sizedPicture(renderer, m[0], 4), b: mipTexture(tile > 128 ? m[1].slice(1) : m[1], 2), c: mipTexture(tile > 128 ? m[2].slice(1) : m[2], 2) }; renderer.initTexture(f.b); renderer.initTexture(f.c); return f;   // (directions and light of a far tree are fine at half the size)
}
export function farMaterial(kinds, far, lod) {
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uLod: lod.uLod, uEye: lod.uEye, uFarA: { value: far.a }, uFarB: { value: far.b }, uFarC: { value: far.c }, uBox: { value: kinds.map((k) => new THREE.Vector4(k.half, k.top, k.base, k.H)) } }, vertexShader: FAR_VERT, fragmentShader: FAR_FRAG, side: THREE.DoubleSide }); return LITE.on ? lightly(m, farVert(FAR_VERT), FAR_LITE, true) : m;
}
export { leafAtlas };
