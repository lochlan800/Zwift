// The other riders as one sees them. field.js knows where each of them is; here they get a body (your own rider's, with fewer corners: field.bin), a bike (bike.js),
// legs that turn and the kit that is theirs (club.js).
// Everybody near by is one drawing (body, bike, turning wheels), everybody further off another, everybody far away a third. How a body bends is worked out once, a row for each
// place of the pedals, and lies in a picture that the corners look things up in; what each rider wears is a row of another one.
import * as THREE from 'three';
import { patchMaterial, U, OCC_GLSL } from '../world/shared.js';
import { b64ToBytes, gunzip } from '../files.js';
import { MOVERS, movedMaterial } from '../render/temporal.js';
import { shades } from '../render/shades.js';
import { figureHooks, EDGE, EDGE_LITE } from './figure.js';
import { bakePose, BONES, BONE } from './rider.js';
import { fieldBike, sketchBike, veilGeo, bikePicture, bikeHooks, SHINE, AXLES, R_WHEEL } from './bike.js';
import { Legs, easyCadence } from './pedalling.js';
import { Wheels } from './wheels.js';
import { turnBy } from './route.js';
import { CLUB, KITS } from './club.js';
import fieldB64 from './field.bin?gz64';

// near: at most this many with every detail; px: how tall (pixels) somebody is drawn to be near, and not to be far; far: nobody is drawn beyond (m); cast: how many throw a shadow; shade: soft shade on the ground up to (m)
const SEE = {
  lite: { near: 8, px: [118, 36], far: 170, cast: 6, shade: 40 }, low: { near: 8, px: [112, 34], far: 190, cast: 6, shade: 45 },
  medium: { near: 12, px: [100, 32], far: 260, cast: 8, shade: 60 }, high: { near: 16, px: [90, 28], far: 320, cast: 10, shade: 70 },
};
const PHASES = 256, LOW = 0.11, TALL = 1.7, TAU = Math.PI * 2;                             // places of the pedals; how much further forward the strong ones lean; how tall somebody on a bike is
const ZONE = { head: 0, limb: 1, jersey: 2, shorts: 3, glove: 4, sock: 5, helmet: 6, shoe: 7, plain: 8, metal: 9, lens: 10, tail: 11, paint: 12 }, COLS = 13 * 3, STILL = BONES;      // STILL: a bone that never moves, for the bike

// ---------------------------------------------------------------- what they wear: three colours for each piece, one row a rider
const SKIN = [[1, 1, 1], [0.86, 0.79, 0.72], [0.62, 0.52, 0.45], [0.42, 0.33, 0.28], [0.25, 0.18, 0.14]];        // what the photographed skin is multiplied by
const HAIR = [0x3a2618, 0x5b3d24, 0xb48f58, 0x15120f, 0x96481f, 0x4a3222], GREY = 0xa3a19c, BLACK = 0x15110f;
export function wardrobe(who = CLUB, kits = KITS) {
  const d = new Uint8Array(COLS * who.length * 4), c = new THREE.Color(), root = (v) => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v)))), lum = (h) => { c.set(h); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  who.forEach((w, row) => {
    const K = kits[w.kit], h = (k) => { const x = Math.sin((w.id + 1) * 91.17 + k * 47.31) * 24634.6345; return x - Math.floor(x); };
    const put = (zone, i, col, a = 0) => { const o = (row * COLS + zone * 3 + i) * 4; if (Array.isArray(col)) d.set(col.map(root), o); else { c.set(col); d.set([root(c.r), root(c.g), root(c.b)], o); } d[o + 3] = a; };
    const old = w.kg > 81 && w.w < 180, hair = w.skin > 1 ? BLACK : old || w.name.startsWith('Maureen') ? GREY : HAIR[Math.floor(h(1) * HAIR.length)], dark = lum(K.c) < 0.1 ? K.c : lum(K.b) < 0.1 ? K.b : 0x191c23, bright = [K.a, K.b, K.c].sort((a, b) => lum(b) - lum(a))[0], skin = SKIN[w.skin], smooth = w.smooth ? 255 : 0;
    put(ZONE.head, 0, skin, smooth); put(ZONE.head, 1, hair); put(ZONE.limb, 0, skin); put(ZONE.tail, 1, hair, w.tail ? 255 : 0);
    put(ZONE.jersey, 0, K.a, K.cut * 20); put(ZONE.jersey, 1, K.b, w.kit * 20); put(ZONE.jersey, 2, K.c);
    put(ZONE.shorts, 0, K.a); put(ZONE.shorts, 1, dark); put(ZONE.shorts, 2, dark);
    put(ZONE.glove, 0, K.a); put(ZONE.glove, 1, 0x4a4e57); put(ZONE.glove, 2, h(2) < 0.7 ? 0x1b1d22 : dark);
    put(ZONE.sock, 0, K.a); put(ZONE.sock, 1, h(3) < 0.62 ? 0xeceeea : h(3) < 0.85 ? 0x191b20 : bright); put(ZONE.sock, 2, K.b);
    put(ZONE.helmet, 0, K.a); put(ZONE.helmet, 1, w.hat); put(ZONE.helmet, 2, h(4) < 0.5 ? w.hat : lum(w.hat) > 0.2 ? 0x1b1d22 : 0xe6e8ea);
    put(ZONE.shoe, 0, K.a); put(ZONE.shoe, 1, h(5) < 0.55 ? 0xf0f1ef : h(5) < 0.85 ? 0x17181c : bright); put(ZONE.shoe, 2, 0x1b1d22);
    w.bike.forEach((b, i) => put(ZONE.paint, i, b));
  });
  return d;
}

// ---------------------------------------------------------------- for the corners: where they are, and what colours their piece has
// iA iB iC: from the rider's own directions to the world, in rows; iD: row of the pedalling, turn of the wheels, row of the clothes, how much of them one sees;
// iE: turn and tilt of the head, 1 = the wheels turn so fast that their spokes cannot be told apart (+ 2: a smooth face), bigger or smaller build (m)
const NOW = ['iA', 'iB', 'iC', 'iD', 'iE'], THEN = ['jA', 'jB', 'jC', 'jD', 'jE'];
const RIDE = (then) => /* glsl */`
uniform highp sampler2D uPose; uniform vec3 uNeck[2]; attribute float aGrow;
${NOW.map((a) => `attribute vec4 ${a};`).join(' ')} ${then ? THEN.map((a) => `attribute vec4 ${a};`).join(' ') : ''}
vec4 fA, fB, fC, fD, fE; vec3 fP, fN;
void fWho(bool was) { ${then ? 'if (was) { fA = jA; fB = jB; fC = jC; fD = jD; fE = jE; return; }' : ''} fA = iA; fB = iB; fC = iC; fD = iD; fE = iE; }
vec3 fRest;                                                     // the place at rest: those with a smooth face have a narrower jaw and a thinner neck
void fShape(float zone) {
  fRest = position; if (fE.z < 1.5 || zone > 0.5 && (zone < 7.5 || zone > 8.5 || position.y < 1.36)) return;
  float jaw = smoothstep(1.51, 1.41, position.y) * smoothstep(0.17, 0.23, position.z), neck = smoothstep(1.43, 1.38, position.y) * smoothstep(0.25, 0.19, position.z);
  fRest.x *= 1.0 - max(0.10 * jaw, 0.13 * neck); fRest.z += 0.13 * neck * (0.15 - position.z); fRest.yz += vec2(0.005, -0.004) * smoothstep(1.43, 1.39, position.y) * smoothstep(0.24, 0.28, position.z);
}
vec4 fPose(int x) { return texelFetch(uPose, ivec2(x, int(fD.x + 0.5)), 0); }
void fBend(vec4 s0, vec4 s1, vec4 s2, float head) {
  vec4 p = vec4(fRest + normal * (aGrow * fE.w), 1.0); vec3 q = vec3(dot(s0, p), dot(s1, p), dot(s2, p)), n = vec3(dot(s0.xyz, normal), dot(s1.xyz, normal), dot(s2.xyz, normal));
  if (head > 0.0) {                                             // the head turns on the neck, and stays level when the bike leans
    vec3 N = fD.x < ${PHASES}.0 ? uNeck[0] : uNeck[1], d = q - N; float c = cos(fE.x), s = sin(fE.x), k = cos(fE.y), r = sin(fE.y);
    d = vec3(c * d.x + s * d.z, d.y, c * d.z - s * d.x); d = vec3(k * d.x - r * d.y, r * d.x + k * d.y, d.z); q = mix(q, N + d, head);
    d = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x); n = mix(n, vec3(k * d.x - r * d.y, r * d.x + k * d.y, d.z), head);
  }
  vec4 w = vec4(q, 1.0); fP = vec3(dot(fA, w), dot(fB, w), dot(fC, w)); fN = normalize(vec3(dot(fA.xyz, n), dot(fB.xyz, n), dot(fC.xyz, n)));
}
`;
const LOOK = /* glsl */`
uniform sampler2D uLook; varying vec4 vC1; varying vec4 vC2; varying vec4 vC3; varying vec4 vRest; varying float vSee;
vec4 fLook(int x) { vec4 c = texelFetch(uLook, ivec2(x, int(iD.z + 0.5)), 0); return vec4(c.rgb * c.rgb, c.a); }
void fWear(float zone) { int z = int(zone + 0.5) * 3; vC1 = fLook(z); vC2 = fLook(z + 1); vC3 = fLook(z + 2); vRest = vec4(position, zone); vSee = iD.w; }
`;
// near: a body with four bones a corner
const BODY = RIDE(false) + LOOK + /* glsl */`
attribute vec4 aBi; attribute vec4 aBw; attribute vec4 aTint; attribute vec4 aMat; varying vec2 vRUv; varying vec4 vTint; varying vec3 vKind;
void fRide() {
  fWho(false); fShape(aMat.w); vec4 s0 = vec4(0.0), s1 = vec4(0.0), s2 = vec4(0.0); float head = 0.0, all = dot(aBw, vec4(1.0));
  for (int i = 0; i < 4; i++) { float w = aBw[i] / all; if (w > 0.0) { int b = int(aBi[i] + 0.5); s0 += w * fPose(b * 3); s1 += w * fPose(b * 3 + 1); s2 += w * fPose(b * 3 + 2); if (b == ${BONE.HEAD}) head += w; } }
  fBend(s0, s1, s2, head);
}`;
// further off: two bones, body and bike in one. aBi: the bones, the share of the first, the piece
const SIMPLE = (then) => RIDE(then) + /* glsl */`
attribute vec4 aBi;
void fRide(bool was) {
  fWho(was); fShape(aBi.w); int a = int(aBi.x + 0.5) * 3, b = int(aBi.y + 0.5) * 3; float w = aBi.z / 255.0; fBend(mix(fPose(b), fPose(a), w), mix(fPose(b + 1), fPose(a + 1), w), mix(fPose(b + 2), fPose(a + 2), w), a == ${BONE.HEAD * 3} ? w : b == ${BONE.HEAD * 3} ? 1.0 - w : 0.0);
}`;

// ---------------------------------------------------------------- the colours
// dye: the kit of your own rider was painted in orange, white, navy and black: here each of the four becomes a colour of this rider's. P: the place on the body at rest
const DYE = /* glsl */`
vec3 dye(vec3 t, vec4 a, vec4 b, vec4 c, float zone, vec3 P, vec2 q) {
  if (zone < 1.5) {
    vec3 k = t; float l = dot(t, vec3(0.2126, 0.7152, 0.0722));
    if (zone < 0.5) {
      if (a.a > 0.5) {                                                                                                                                                      // no beard (q: where that is on the picture), and redder lips
        float lip = 1.0 - smoothstep(0.85, 1.2, length((q - vec2(0.7502, 0.1664)) / vec2(0.0098, 0.0200))), beard = smoothstep(0.655, 0.675, q.x) * (1.0 - smoothstep(0.766, 0.777, q.x)) * smoothstep(0.095, 0.115, q.y) * (1.0 - smoothstep(0.222, 0.245, q.y));
        k = mix(mix(k, max(k, vec3(0.60, 0.31, 0.19)), 0.9 * beard), t * vec3(1.02, 0.80, 0.84), lip);
      }
      k = mix(k * a.rgb, b.rgb * clamp(l / 0.045, 0.45, 1.7), smoothstep(0.17, 0.07, l) * smoothstep(1.43, 1.45, P.y) * (1.0 - smoothstep(0.235, 0.265, P.z)));
    } else k *= a.rgb;
    return k;
  }
  float o = clamp((t.r - t.b) / 0.84, 0.0, 1.0), w = clamp((t.b - 0.07) / 0.78, 0.0, 1.0), n = 1.0 - min(1.0, o + w), d = smoothstep(0.02, 0.055, t.b);
  if (zone > 5.5 && zone < 6.5 && P.y + 1.03 * P.z < 1.765 || zone > 2.5 && zone < 3.5) { d = max(d, smoothstep(0.0, 0.3, w)); n += w; w = 0.0; }                                                         // (no lettering on the back of the helmet, nor on the shorts)
  return a.rgb * o + b.rgb * w + mix(vec3(0.006, 0.007, 0.010), c.rgb, d) * n;
}
`;
// The jersey is drawn, not painted: u runs up the back from the hips (0.6 at the neck), x to the rider's left, both in metres. cut: see KITS (club.js)
const JERSEY = (arm, name, kits) => /* glsl */`
float band(float d, float half_, float e) { return 1.0 - smoothstep(half_ - e, half_ + e, abs(d)); }
vec3 jersey(vec3 P, vec4 A, vec4 B, vec3 c) {
  vec3 a = A.rgb, b = B.rgb, D = a, E = a; int cut = int(A.a * 12.75 + 0.5); float x = P.x, u = (P.y - 1.04) * 0.656 + (P.z + 0.312) * 0.755, e = clamp(fwidth(u) + 0.5 * fwidth(x), 0.0012, 0.05), at = 0.235;
  if (cut == 0) E = b;
  else if (cut == 1) D = mix(a, b, smoothstep(0.5 - e * 9.0, 0.5 + e * 9.0, abs(mod((u - 0.18) / 0.11 - 0.5, 2.0) - 1.0)));
  else if (cut == 2) D = mix(mix(a, c, band(u - at, 0.092, e)), b, band(u - at, 0.070, e));
  else if (cut == 3) { D = mix(mix(a, c, band(u - 0.34 + 0.9 * x, 0.082, e * 1.4)), b, band(u - 0.34 + 0.9 * x, 0.060, e * 1.4)); E = c; at = 0.11; }
  else if (cut == 4) { D = mix(b, a, smoothstep(-e, e, x)); E = D; }
  else if (cut == 5) { float k = (u + 0.75 * abs(x) - 0.33) / 0.075; D = mix(a, b, step(0.0, k) * smoothstep(0.5 - e * 14.0, 0.5 + e * 14.0, abs(mod(k - 0.5, 2.0) - 1.0))); E = mix(a, c, 0.0); }
  else { D = mix(a, b, smoothstep(0.385 - e, 0.385 + e, u - 0.10 * abs(x))); D = mix(D, c, band(u - 0.10 * abs(x) - 0.373, 0.010, e)); E = b; }
  vec3 S = vec3(abs(x), P.yz) - ${arm.S}; float t = dot(S, ${arm.d}), sl = smoothstep(-e, e, t - 0.004) * smoothstep(0.10, 0.14, abs(x)); D = mix(D, E, sl);
  D = mix(D, dot(E, vec3(0.3, 0.6, 0.1)) > 0.5 ? c : (cut == 0 || cut == 6 ? a : b), sl * band(t - 0.150, 0.0075, e));                                                                         // the end of the sleeve
  ${name ? `float w = (P.y - 1.04) * 0.755 - (P.z + 0.312) * 0.656; vec2 q = vec2(0.5 - x / 0.27, (u - at) / 0.062 + 0.5);
  float ink = texture(uName, vec2(q.x, (floor(B.a * 12.75 + 0.5) + clamp(1.0 - q.y, 0.02, 0.98)) / ${kits}.0)).r; if (w > 0.03 && abs(q.x - 0.5) < 0.5 && abs(q.y - 0.5) < 0.5) D = mix(D, dot(D, vec3(0.2126, 0.7152, 0.0722)) > 0.30 ? vec3(0.012, 0.013, 0.018) : vec3(0.86), ink * (1.0 - sl));` : ''}
  return D;
}
`;
const PARS = 'varying vec4 vC1; varying vec4 vC2; varying vec4 vC3; varying vec4 vRest; varying float vSee;\n';
const HIDE = 'if (vSee < 0.999 && ign(gl_FragCoord.xy) > vSee) discard;\n';

// the names of the towns, one under the other
function names(kits) {
  const cv = document.createElement('canvas'), n = kits.length; cv.width = 384; cv.height = 32 * n; const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  kits.forEach((k, i) => { c.save(); c.font = '800 27px "Arial Black", "Segoe UI", Roboto, Arial, sans-serif'; const w = c.measureText(k.name).width, room = 360; c.translate(192, 32 * i + 17); c.scale(Math.min(1.35, room / w), 1); c.fillText(k.name, 0, 0); c.restore(); });
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.flipY = false; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- the shapes
const attr = (a, k, norm = false) => new THREE.BufferAttribute(a, k, norm);
function read(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'FLD2') throw new Error('field.bin'); const n = v.getUint16(4, true), k = v.getUint16(6, true), len = Array.from({ length: k }, (_, i) => v.getUint32(8 + 4 * i, true)); let o = 8 + 4 * k;
  const words = (m) => { const a = new Uint16Array(m); for (let i = 0; i < m; i++, o += 2) a[i] = v.getUint16(o, true); return a; }, small = (m) => bytes.slice(o, (o += m)); const from = words(n), zone = small(n), grow = small(n); return { n, from, zone, grow, lists: len.map(words) };
}
// hair in a tail, hanging out from under the helmet
function tail() {
  const at = [[1.548, 0.098, 0.011], [1.532, 0.066, 0.019], [1.496, 0.042, 0.021], [1.448, 0.026, 0.018], [1.405, 0.014, 0.011], [1.375, 0.004, 0.002]], N = 6, p = [], n = [], ix = [];
  at.forEach(([y, z, r], i) => { const a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ty = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; for (let k = 0; k < N; k++) { const c = Math.cos(k / N * TAU), s = Math.sin(k / N * TAU); p.push(c * r, y - tz * s * r, z + ty * s * r); n.push(c, -tz * s, ty * s); } });
  for (let i = 0; i + 1 < at.length; i++) for (let k = 0; k < N; k++) { const a = i * N + k, b = i * N + (k + 1) % N; ix.push(a, b, a + N, b, b + N, a + N); } return { p, n, ix, count: at.length * N };
}
function bodyShape(F, figure) {
  const G = figure.geometry.attributes, T = tail(), n = F.n, m = n + T.count, pos = new Float32Array(m * 3), nor = new Int8Array(m * 4), uv = new Uint16Array(m * 2), bi = new Uint8Array(m * 4), bw = new Uint8Array(m * 4), tint = new Uint8Array(m * 4), mat = new Uint8Array(m * 4), grow = new Uint8Array(m);
  for (let i = 0; i < n; i++) { const j = F.from[i]; for (let a = 0; a < 3; a++) pos[i * 3 + a] = G.position.array[j * 3 + a]; for (let a = 0; a < 4; a++) { nor[i * 4 + a] = G.normal.array[j * 4 + a]; bi[i * 4 + a] = G.skinIndex.array[j * 4 + a]; bw[i * 4 + a] = G.skinWeight.array[j * 4 + a]; tint[i * 4 + a] = G.aTint.array[j * 4 + a]; } uv[i * 2] = G.uv.array[j * 2]; uv[i * 2 + 1] = G.uv.array[j * 2 + 1]; for (let a = 0; a < 3; a++) mat[i * 4 + a] = G.aMat.array[j * 4 + a]; mat[i * 4 + 3] = F.zone[i]; grow[i] = F.grow[i]; }
  for (let i = 0; i < T.count; i++) { const j = n + i; for (let a = 0; a < 3; a++) { pos[j * 3 + a] = T.p[i * 3 + a]; nor[j * 4 + a] = Math.round(T.n[i * 3 + a] * 127); } bi[j * 4] = BONE.HEAD; bw[j * 4] = 255; tint.fill(255, j * 4, j * 4 + 4); mat.set([2, 1, 150, ZONE.tail], j * 4); }
  return { pos, nor, uv, bi, bw, tint, mat, grow, tail: T.ix.map((i) => i + n), n, m };
}
function nearBody(B, list) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', attr(B.pos, 3)); g.setAttribute('normal', attr(B.nor, 4, true)); g.setAttribute('uv', attr(B.uv, 2, true)); g.setAttribute('aBi', attr(B.bi, 4)); g.setAttribute('aBw', attr(B.bw, 4, true)); g.setAttribute('aTint', attr(B.tint, 4, true)); g.setAttribute('aMat', attr(B.mat, 4)); g.setAttribute('aGrow', attr(B.grow, 1, true));
  g.setIndex(attr(Uint16Array.from([...list, ...B.tail]), 1)); return g;
}
// body and bike in one, with the two strongest bones of each corner
function simple(B, list, bike, hair) {
  const used = new Map(), ix = [], P = [], N = [], uv = [], bi = [], tint = [], grow = []; const S = bike.attributes, nb = S.position.count;
  const point = (i) => {
    let k = used.get(i); if (k !== undefined) return k; k = used.size; used.set(i, k); P.push(B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]); N.push(B.nor[i * 4], B.nor[i * 4 + 1], B.nor[i * 4 + 2], 0); uv.push(B.uv[i * 2], B.uv[i * 2 + 1]); grow.push(B.grow[i]);
    const w = [0, 1, 2, 3].map((a) => [B.bw[i * 4 + a], B.bi[i * 4 + a]]).sort((a, b) => b[0] - a[0]), all = w[0][0] + w[1][0] || 1; bi.push(w[0][1], w[1][0] ? w[1][1] : w[0][1], Math.round(255 * w[0][0] / all), B.mat[i * 4 + 3]);
    const zone = B.mat[i * 4 + 3], plain = B.mat[i * 4 + 1]; tint.push(B.tint[i * 4], B.tint[i * 4 + 1], B.tint[i * 4 + 2], plain ? B.mat[i * 4 + 2] : zone < 2 ? 130 : zone === ZONE.helmet || zone === ZONE.shoe ? 90 : 205); return k;
  };
  for (const i of [...list, ...(hair ? B.tail : [])]) ix.push(point(i)); const base = used.size;
  for (let i = 0; i < nb; i++) { const own = S.aPaint.array[i] < 0.5; for (let a = 0; a < 3; a++) { P.push(S.position.array[i * 3 + a]); N.push(Math.round(S.normal.array[i * 3 + a] * 127)); tint.push(Math.round(255 * Math.sqrt(S.color.array[i * 3 + a]))); } N.push(0); tint.push(own ? 200 : 85); uv.push(0, 0); grow.push(0); bi.push(STILL, STILL, 255, own ? ZONE.plain : ZONE.paint); }
  for (const i of bike.index.array) ix.push(base + i);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', attr(new Float32Array(P), 3)); g.setAttribute('normal', attr(new Int8Array(N), 4, true)); g.setAttribute('uv', attr(new Uint16Array(uv), 2, true)); g.setAttribute('aBi', attr(new Uint8Array(bi), 4)); g.setAttribute('aTint', attr(new Uint8Array(tint), 4, true)); g.setAttribute('aGrow', attr(new Uint8Array(grow), 1, true)); g.setIndex(attr(Uint16Array.from(ix), 1)); return g;
}

// a list of riders for one drawing (or several that show the same ones): five fours each, ten where one also asks how it was a picture ago
class Rows {
  constructor(cap, then = false) { this.cap = cap; this.n = 0; this.names = then ? [...NOW, ...THEN] : NOW; this.at = this.names.map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; }); this.meshes = []; }
  give(geometry) { this.names.forEach((k, i) => geometry.setAttribute(k, this.at[i])); geometry.instanceCount = 0; return geometry; }
  put(row, was) { if (this.n >= this.cap) return false; const o = this.n++ * 4; for (let i = 0; i < this.at.length; i++) { const from = i < 5 ? row : was, k = (i % 5) * 4, a = this.at[i].array; a[o] = from[k]; a[o + 1] = from[k + 1]; a[o + 2] = from[k + 2]; a[o + 3] = from[k + 3]; } return true; }
  send() { if (this.n) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } for (const m of this.meshes) { m.geometry.instanceCount = this.n; m.visible = this.n > 0; } }
}

/** field: the Field (field.js); figure: the loaded body of your own rider, after createRider has been through it; surface(line) -> (s, off): how high the ground is there;
 *  leanFor(v, bend): how far one leans; who, kits: other people than the club, in other clothes (the levels): each has a `row`, their place in the list */
export async function createFieldView({ scene, cfg, field, figure, surface, leanFor, who = CLUB, kits = KITS }) {
  const HINT = cfg.taa ? 0.18 : 0;   // (a few dots of somebody look like glass only where the temporal step smooths them, see render/temporal.js)
  const Q = SEE[cfg.lite ? 'lite' : cfg.tier] || SEE.medium, F = read(await gunzip(b64ToBytes(fieldB64))), B = bodyShape(F, figure), bumps = cfg.tier !== 'low';
  // ---- the pictures: how they pedal, what they wear, the names on their backs
  const wide = (BONES + 1) * 3, poses = new Float32Array(wide * PHASES * 2 * 4), baked = [0, LOW].map((low, k) => {
    const rows = new Float32Array(PHASES * BONES * 12), at = bakePose(PHASES, low, rows); for (let i = 0; i < PHASES; i++) { const o = (k * PHASES + i) * wide * 4; poses.set(rows.subarray(i * BONES * 12, (i + 1) * BONES * 12), o); poses.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], o + BONES * 12); } return at; });
  const data = (d, w, h, type) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  const own = { uPose: { value: data(poses, wide, PHASES * 2, THREE.FloatType) }, uLook: { value: data(wardrobe(who, kits), COLS, who.length, THREE.UnsignedByteType) }, uNeck: { value: baked.map((b) => b.neck) }, uName: { value: names(kits) }, ...figure.pics };
  const vec = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(', ')})`, ARM = { S: vec(baked[0].shoulder), d: vec(baked[0].arm) }, lod = (Math.log2(figure.wide / 768) + 3).toFixed(1);

  // ---- how they are drawn
  const hooks = figureHooks(`diffuseColor.rgb = fColour(plain);`), body = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }); if (bumps) body.defines = { ...body.defines, RD_BUMPS: 1 };
  patchMaterial(body, { key: 'fieldBody' + (bumps ? 'B' : ''), uniforms: own, vertexPars: BODY, vertex: { beginnormal_vertex: 'fRide(); vec3 objectNormal = fN;', begin_vertex: 'vRUv = uv; vTint = aTint; vKind = aMat.xyz; fWear(aMat.w); vec3 transformed = fP; if (aMat.w > 10.5 && vC2.a < 0.5) transformed = vec3(iA.w, iB.w, iC.w);' },
    fragmentPars: OCC_GLSL + PARS + hooks.fragmentPars.replace('flat varying', 'varying') + 'uniform sampler2D uName;\n' + DYE + JERSEY(ARM, true, kits.length) + /* glsl */`
      vec3 fColour(bool plain) { vec3 t = texture(uCol, vRUv, uFine.y).rgb, J = jersey(vRest.xyz, vC1, vC2, vC3.rgb); float z = floor(vRest.w + 0.5); return z > 10.5 ? vC2.rgb * 1.2 : plain ? vTint.rgb * vTint.rgb : z == 2.0 ? J : dye(t, vC1, vC2, vC3, z, vRest.xyz, vRUv); }`,
    fragment: { ...hooks.fragment, map_fragment: HIDE + hooks.fragment.map_fragment }, lite: hooks.lite });
  const PART = /* glsl */`
attribute float aPart; uniform vec3 uAxle[2]; varying vec3 vTeamA; varying vec3 vTeamB; varying vec3 vTeamC; varying float vSee;
uniform sampler2D uLook; vec3 fTeam(int i) { vec4 c = texelFetch(uLook, ivec2(${ZONE.paint * 3} + i, int(iD.z + 0.5)), 0); return c.rgb * c.rgb; }
void fRide(bool veil) {
  fWho(false); vec3 p = position, n = normal; int k = int(aPart + 0.5);
  if (k > 0) { vec3 a = uAxle[(k - 1) % 2]; float s = sin(iD.y), c = cos(iD.y); p -= a; p = a + vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z); }
  bool fast = mod(iE.z, 2.0) > 0.5; if (veil ? !fast : k > 2 && fast) p = vec3(0.0);                                                                // spokes, or the veil that they turn into
  vec4 w = vec4(p, 1.0); fP = vec3(dot(fA, w), dot(fB, w), dot(fC, w)); fN = normalize(vec3(dot(fA.xyz, n), dot(fB.xyz, n), dot(fC.xyz, n)));
}`, axles = { uAxle: { value: AXLES.map((a) => new THREE.Vector3(...a)) } };
  const bikeV = RIDE(false).replace('attribute float aGrow;', 'const float aGrow = 0.0;') + PART, team = 'varying vec3 vTeamA; varying vec3 vTeamB; varying vec3 vTeamC; varying float vSee;\n';
  const paint = { ...bikeHooks.fragment, map_fragment: HIDE + bikeHooks.fragment.map_fragment, color_fragment: bikeHooks.fragment.color_fragment.replace(/uTeam/g, 'vTeam') };
  const bike = patchMaterial(new THREE.MeshPhysicalMaterial({ vertexColors: true, map: bikePicture({ name: 'CALDRO', scale: 0.5 }), roughness: 0.4, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }), { key: 'fieldBike', uniforms: { ...own, ...axles }, vertexPars: bikeV, vertex: { beginnormal_vertex: 'fRide(false); vec3 objectNormal = fN;', begin_vertex: 'vTeamA = fTeam(0); vTeamB = fTeam(1); vTeamC = fTeam(2); vSee = iD.w; vec3 transformed = fP;' },
    fragmentPars: OCC_GLSL + team + 'float bkSel;', fragment: paint, lite: { finish: SHINE } });
  const veil = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.75, metalness: 0 }), { key: 'fieldVeil', uniforms: { ...own, ...axles }, vertexPars: bikeV, vertex: { beginnormal_vertex: 'fRide(true); vec3 objectNormal = fN;', begin_vertex: 'vSee = iD.w; vTeamA = vTeamB = vTeamC = vec3(0.0); vec3 transformed = fP;' }, fragmentPars: 'varying float vSee;', fragment: { map_fragment: 'diffuseColor.a *= vSee;' }, lite: { matt: true } });
  const small = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }), { key: 'fieldFar', uniforms: own, vertexPars: SIMPLE(false) + LOOK + DYE + 'attribute vec4 aTint; varying vec4 vPaint; varying float vRough; uniform sampler2D uCol;\n',
    vertex: { beginnormal_vertex: 'fRide(false); vec3 objectNormal = fN;', begin_vertex: /* glsl */`fWear(aBi.w); vec3 t2 = aTint.rgb * aTint.rgb; vRough = aTint.a; vec3 transformed = fP; int z = int(aBi.w + 0.5);
      vPaint = z == ${ZONE.jersey} ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(z == ${ZONE.paint} ? vC1.rgb * t2.r + vC2.rgb * t2.g + vC3.rgb * t2.b : z == ${ZONE.tail} ? vC2.rgb : z > 7 ? t2 : dye(textureLod(uCol, uv, ${lod}).rgb, vC1, vC2, vC3, aBi.w, position, uv) * (z < 2 ? vec3(0.76, 0.65, 0.74) : vec3(1.0)), 0.0);
      if (z == ${ZONE.tail} && vC2.a < 0.5) transformed = vec3(iA.w, iB.w, iC.w);` },
    fragmentPars: OCC_GLSL + PARS + 'varying vec4 vPaint; varying float vRough; uniform float uEdge;\n' + JERSEY(ARM, false, kits.length), fragment: { map_fragment: HIDE + 'vec3 fJ = jersey(vRest.xyz, vC1, vC2, vC3.rgb); diffuseColor.rgb = vPaint.a > 0.5 ? fJ : vPaint.rgb;', roughnessmap_fragment: 'float roughnessFactor = vRough;', metalnessmap_fragment: 'float metalnessFactor = 0.0;', aomap_fragment: EDGE(), opaque_fragment: '$\n gl_FragColor.a = 0.6;' }, lite: { matt: true, finish: EDGE_LITE() } });

  // ---- the drawings
  const group = new THREE.Group(); group.name = 'field'; scene.add(group); const MAX = field.riders.length;
  const near = new Rows(Q.near), mid = new Rows(MAX), far = new Rows(MAX), cast = new Rows(Q.cast), add = (rows, geometry, material, name) => { const m = new THREE.Mesh(rows.give(geometry), material); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false; group.add(m); rows.meshes.push(m); return m; };
  const wheels2 = () => { const g = new THREE.InstancedBufferGeometry(), v = veilGeo('field'), n = v.attributes.position.count, p = new Float32Array(n * 6), nn = new Float32Array(n * 6), c = new Float32Array(n * 8), k = new Uint8Array(n * 2); for (let w = 0; w < 2; w++) for (let i = 0; i < n; i++) { const o = w * n + i; for (let a = 0; a < 3; a++) { p[o * 3 + a] = v.attributes.position.array[i * 3 + a] + AXLES[w][a]; nn[o * 3 + a] = v.attributes.normal.array[i * 3 + a]; } for (let a = 0; a < 4; a++) c[o * 4 + a] = v.attributes.color.array[i * 4 + a]; k[o] = w + 1; } g.setAttribute('position', attr(p, 3)); g.setAttribute('normal', attr(nn, 3)); g.setAttribute('color', attr(c, 4)); g.setAttribute('aPart', attr(k, 1)); return g; };
  const wrap = (g) => { const o = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) o.setAttribute(k, a); o.setIndex(g.index); return o; };
  const midShape = simple(B, F.lists[1], sketchBike(false), true), again = (g) => wrap(g);
  add(near, nearBody(B, F.lists[0]), body, 'field-body'); add(near, wrap(fieldBike()), bike, 'field-bike'); add(near, wheels2(), veil, 'field-wheels').renderOrder = 2; add(mid, midShape, small, 'field-mid'); add(far, simple(B, F.lists[2], sketchBike(true), false), small, 'field-far');

  // the sun's shadow of the nearest: drawn with the simpler shape, only while the shadows are
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, own); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SIMPLE(false)).replace('#include <begin_vertex>', 'fRide(false); vec3 transformed = fP;'); }; depth.customProgramCacheKey = () => 'field-depth';
  { const m = new THREE.Mesh(cast.give(again(midShape)), new THREE.MeshBasicMaterial()); m.customDepthMaterial = depth; m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.name = 'field-shadow'; shades.near.add(m); cast.meshes.push(m); }

  // soft shade on the ground: as under your own bike (rider.js), dark where the tyres touch. sP: place and strength; sQ: directions
  const shade = (() => {
    const g = new THREE.InstancedBufferGeometry(), cap = MAX; g.setAttribute('position', attr(new Float32Array([-0.55, 0, -1.15, 0.55, 0, -1.15, 0.55, 0, 1.15, -0.55, 0, 1.15]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const at = ['sP', 'sQ'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      vertexShader: 'attribute vec4 sP; attribute vec4 sQ; varying vec2 vP; varying float vK; void main() { vP = position.xz; vK = sP.w; vec3 f = vec3(sQ.y * sQ.w, sQ.z, sQ.x * sQ.w), l = vec3(sQ.x, 0.0, -sQ.y); gl_Position = projectionMatrix * viewMatrix * vec4(sP.xyz + l * position.x + f * position.z + vec3(0.0, 0.012, 0.0), 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vP; varying float vK; float tyre(float z) { float c = 0.015 + z * z * ${(0.5 / R_WHEEL).toFixed(3)}; return 0.017 * c / (vP.x * vP.x + c * c); }
        void main() { float a = min(max(tyre(vP.y - ${AXLES[1][2].toFixed(3)}), tyre(vP.y - (${AXLES[0][2].toFixed(3)}))), 1.0) * 0.85, b = 0.26 * exp(-vP.x * vP.x * 14.0 - vP.y * vP.y * 1.9); vec2 e = smoothstep(vec2(0.55, 1.15), vec2(0.30, 0.80), abs(vP)); gl_FragColor = vec4(0.0, 0.0, 0.0, vK * (1.0 - (1.0 - a) * (1.0 - b)) * e.x * e.y); }` });
    const mesh = new THREE.Mesh(g, m); mesh.name = 'field-shade'; mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; group.add(mesh); return { mesh, g, at, n: 0 };
  })();

  // how each of them has moved since the last picture (render/temporal.js)
  const moved = !cfg.taa ? null : (() => {
    const rows = new Rows(MAX, true), m = movedMaterial(SIMPLE(true) + 'void main() { fRide(false); vec4 v = viewMatrix * vec4(fP + fN * 0.012, 1.0); fRide(true); vB = uThen * vec4(fP + fN * 0.012, 1.0); vA = uNow * v; vZ = -v.z; gl_Position = projectionMatrix * v; }', own, { side: THREE.DoubleSide }), mesh = new THREE.Mesh(rows.give(again(midShape)), m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'field-moved';
    rows.meshes.push(mesh); MOVERS.push({ mesh, before: () => rows.n > 0, after() { for (const v of views) { v.was.set(v.row); v.had = v.seen; } } }); return rows;
  })();

  // ---- everybody, once a picture
  const views = field.riders.map((r) => ({ r, seg: 0, line: null, x: 0, y: 0, z: 0, s: 0, on: false, how: 2, soft: 0, gap: 0, lift: 0, hdg: 0, steer: 0, tilt: 0, lean: 0, leanA: 0, look: 0, turn: r.who.id * 1.7 % TAU, idle: 0, fast: false, seen: false, had: false, d: 1e9, px: 0, level: 3, see: 1, shut: false, veil: false, legs: new Legs(), wheels: null, under: null, low: r.who.w >= 236 ? 1 : 0, row: new Float32Array(20), was: new Float32Array(20) }));
  for (const v of views) v.legs.a = v.r.who.id * 2.399 % TAU;
  const P = new THREE.Vector3(), cam = new THREE.Vector3(), M = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 1.25), order = [], close = [], cl = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let on = true; const stats = { shown: 0, near: 0, mid: 0, far: 0, cast: 0 };

  /** dt: seconds since the last picture (0: put them down where they are); you: { x, y, z }: where you are; still: a pause, nobody moves */
  function update(dt, camera, you, still = false) {
    near.n = mid.n = far.n = cast.n = shade.n = 0; if (moved) moved.n = 0; order.length = close.length = 0; for (const v of views) v.seen = false;
    if (on) {
      const lane = field.lane, line = lane.line, kept = line._seg; camera.getWorldPosition(cam); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const pxK = Math.min(U.uDrawn.value.y, 1.5 * innerHeight) * TALL / (2 * Math.tan(camera.fov * Math.PI / 360));
      for (const v of views) {
        const r = v.r; if (r.off || r.show <= 0) { v.on = false; continue; }
        if (v.line !== line) { v.line = line; v.under = surface(line); v.on = false; v.seg = 0; if (v.wheels) v.wheels.reset(); } const s = r.s, now = !v.on || !(dt > 0); line._seg = v.seg;   // now: put down where they are, without any easing
        line.at(s, P, true);
        const h = line.heading(s), o = r.o, lx = Math.cos(h), lz = -Math.sin(h), x = P.x + lx * o, z = P.z + lz * o, gy = line.groundY(s), d = Math.hypot(x - cam.x, gy + 0.9 - cam.y, z - cam.z); v.seg = line._seg; v.x = x; v.z = z; v.d = d; v.s = s;
        ball.center.set(x, gy + 0.9, z); const inView = d < Q.far && frustum.intersectsSphere(ball), beside = d < 32; if (!inView && !beside) { v.on = false; continue; }
        // ---- the ground: near by each wheel stands on what is drawn there, further off the middle of the bike does
        const grade = line.tilt(s), how = beside ? 0 : d < 90 ? 1 : 2; let up, tilt = grade;
        if (beside) { if (!v.wheels) v.wheels = new Wheels(); v.wheels.place(s, o, v.under, grade); up = v.wheels.settle(now || v.how ? 0 : dt, gy, grade) - gy; tilt = v.wheels.tilt; } else { up = how === 1 ? v.under(s, o) - gy : 0.06; up = v.soft = now || !v.how ? up : v.soft + (up - v.soft) * Math.min(1, dt * 9); }
        v.gap = now ? 0 : !how !== !v.how ? v.lift - up : v.gap * Math.exp(-dt * 6); v.lift = up + v.gap; v.how = how; v.y = gy + v.lift; v.on = true;
        // ---- which way the bike points and how far it leans
        const vel = r.body.v, steer = vel > 0.5 ? Math.atan(r.ov / Math.max(1.2, vel)) : 0; if (now) v.hdg = h; else v.hdg += turnBy(h - v.hdg) * Math.min(1, dt * 12); v.steer += (steer - v.steer) * (now ? 1 : Math.min(1, dt * 14));
        const ahead = lane.i(s + vel * 0.55), lean = leanFor(vel, lane.k[ahead]) + 0.5 * v.steer * Math.min(1, vel / 5); if (now) v.lean = v.leanA = lean; else { v.lean += (lean - v.lean) * Math.min(1, dt * 5); v.leanA += (v.lean - v.leanA) * Math.min(1, dt * 5); }
        v.tilt += (tilt - v.tilt) * (now || beside ? 1 : Math.min(1, dt * 6));
        // ---- legs, wheels, head
        if (dt > 0 && !still) {
          const push = r.body.P > 25 && vel > 0.6 && !(r.cap < vel + 0.05); v.idle = push ? 0 : v.idle + dt; v.legs.step(dt, v.idle > 0.4 ? 0 : easyCadence(vel, lane.g[r.i]) * r.who.legs, lane.g[r.i]); v.turn = (v.turn + vel * dt / R_WHEEL) % TAU; v.fast = v.fast ? vel > 2.3 : vel > 2.7;
          const k = lane.i(s + 9 + vel * 1.2), want = cl(turnBy(line.heading(line.wrapS(k * 2)) - h) * 0.55, -0.42, 0.42); v.look += (want - v.look) * Math.min(1, dt * 2.2);
        }
        // ---- how much of them there is to see: nothing of whoever the camera is about to go through, a hint (or nothing) of whoever is between the camera and you.
        // Either the one or the other, never half of somebody for long: that would be a figure made of dots
        let see = r.show * (1 - 0.6 * r.thin), veil = false; const fx = Math.sin(h), fz = Math.cos(h), t = cl((cam.x - x) * fx + (cam.z - z) * fz, -0.8, 0.8), by = Math.hypot(cam.x - x - fx * t, Math.max(0, Math.abs(cam.y - v.y - 0.85) - 0.75), cam.z - z - fz * t);
        if (now || by < 0.7 || by > 0.92) v.shut = by < 0.8; if (v.shut) see = 0;
        if (you) { const ax = you.x - cam.x, ay = you.y + 0.9 - cam.y, az = you.z - cam.z, L = Math.hypot(ax, ay, az); if (L > 1.6) { const bx = x + fx * cl(-(x - you.x) * fx - (z - you.z) * fz, -0.7, 0.7) - cam.x, by = v.y + 0.9 - cam.y, bz = z + fz * cl(-(x - you.x) * fx - (z - you.z) * fz, -0.7, 0.7) - cam.z, k = (bx * ax + by * ay + bz * az) / L; if (k > 0 && k < L - 0.55) { const w = Math.hypot(bx - ax / L * k, (by - ay / L * k) * 0.7, bz - az / L * k); veil = w < (now ? 0.72 : v.veil ? 0.86 : 0.6); } } }
        v.veil = veil; if (veil) see *= HINT;
        v.see = now ? see : v.see + (see - v.see) * Math.min(1, dt * 9); if (v.see > 0.96) v.see = 1; if (v.see < 0.02) continue;
        // ---- the five fours
        const w = r.who, R = v.row, size = w.size, a = -Math.atan(v.tilt), b = -v.leanA, c = Math.cos(v.hdg + v.steer), n = Math.sin(v.hdg + v.steer), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        R[0] = (c * cb + n * sa * sb) * size; R[1] = (-c * sb + n * sa * cb) * size; R[2] = n * ca * size; R[3] = x; R[4] = ca * sb * size; R[5] = ca * cb * size; R[6] = -sa * size; R[7] = v.y; R[8] = (-n * cb + c * sa * sb) * size; R[9] = (n * sb + c * sa * cb) * size; R[10] = c * ca * size; R[11] = z;
        R[12] = v.low * PHASES + (Math.round(((v.legs.a % TAU) + TAU) % TAU / TAU * PHASES) & (PHASES - 1)); R[13] = v.turn; R[14] = w.row ?? w.id; R[15] = v.see; R[16] = v.look; R[17] = v.leanA * 0.6; R[18] = (v.fast ? 1 : 0) + (w.smooth ? 2 : 0); R[19] = w.build > 0 ? w.build * 0.017 : w.build * 0.009;
        if (inView) { order.push(v); v.seen = true; } if (d < 46) close.push(v);
        if (inView && d < Q.shade && shade.n < MAX) { const k = shade.n++ * 4, f = v.see * smooth(Q.shade, Q.shade * 0.7, d); shade.at[0].array.set([x, v.y, z, f], k); shade.at[1].array.set([c, n, -sa, ca], k); }
      }
      line._seg = kept; order.sort((a, b) => a.d - b.d);
      for (const v of order) {
        const px = v.px = pxK / Math.max(0.5, v.d), was = v.level, up = (i) => Q.px[i] * (was <= i ? 0.92 : 1.05); const level = v.level = px > up(0) && near.n < Q.near ? 0 : px > up(1) ? 1 : 2; (level === 0 ? near : level === 1 ? mid : far).put(v.row);
        if (moved && px > 20) moved.put(v.row, v.had ? v.was : v.row);
      }
      if (close.length > 1) close.sort((a, b) => a.d - b.d); for (const v of close) if (v.see > 0.5 && cast.n < Q.cast && shades.ball(0, v.x, v.y + 0.9, v.z, 1.3, 6, 0)) cast.put(v.row);
    }
    for (const l of [near, mid, far, cast]) l.send(); if (moved) moved.send();
    shade.g.instanceCount = shade.n; shade.mesh.visible = shade.n > 0; if (shade.n) for (const a of shade.at) { a.clearUpdateRanges(); a.addUpdateRange(0, shade.n * 4); a.needsUpdate = true; }
    Object.assign(stats, { shown: order.length, near: near.n, mid: mid.n, far: far.n, cast: cast.n });
  }
  return { group, update, stats, views, fresh() { for (const v of views) v.on = false; }, get on() { return on; }, set on(v) { on = v; }, order, lists: { near, mid, far, cast } };
}
