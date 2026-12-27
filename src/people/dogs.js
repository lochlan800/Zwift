import * as THREE from 'three';
import { patchMaterial } from '../world/shared.js';
import { sent } from '../render/diet.js';
import { readPack, cols16, cols8, dirTo, unpackLists } from './pack.js';

// =============================================================================================
// DOGS out for a walk: four breeds, each in a few coats, one skinned mesh per breed and level of detail.
//   Built by tools/dogs from the hound of dm_control (Copyright 2020 The dm_control Authors, Apache License 2.0), reshaped, repainted
//   and given eyes, coats and collars. All breeds share triangles, picture places and bones, so one hair picture serves them all.
//   * the walk is worked out, not recorded: every paw stands still on the ground while it carries weight, then swings forward; shoulder,
//     elbow, wrist, hip, knee and hock follow from where the paw is. Big dogs walk (hind foot, then the front foot on the same side),
//     a terrier has to trot to keep up with its owner.
//   * bones, colours and paw places of every dog sit in one row of a small float picture, as for people (humans.js).
// =============================================================================================

const NB = 31, T_MAIN = NB * 3, T_LIGHT = T_MAIN + 1, T_DARK = T_MAIN + 2, T_RING = T_MAIN + 3, T_PF = T_MAIN + 4, T_PH = T_MAIN + 5, T_LIFT = T_MAIN + 6, T_MID = T_MAIN + 7, T_SLOPE = T_MAIN + 8, TEXELS = T_MAIN + 9, ROW = TEXELS * 4;
const CHEST = 0, LOIN = 1, HIPS = 2, NECK1 = 3, NECK2 = 4, HEAD = 5, JAW = 6, EARS = [7, 8], TAIL = [9, 10, 11, 12];
const LEGS = [{ hind: false, b: [13, 14, 15, 16, 17], s: 1 }, { hind: false, b: [18, 19, 20, 21, 22], s: -1 }, { hind: true, b: [23, 24, 25, 26], s: 1 }, { hind: true, b: [27, 28, 29, 30], s: -1 }];   // front left, front right, hind left, hind right
// how each breed carries itself. step: length of a full stride (m) at 1.3 m/s, mid: where a paw is half way through its step (front: from where it stands, hind: from under the hip), down: part of the stride a paw is on the ground, at: when each paw lands; neck, head, tail: lean (radians); wag: how far the tail swings; hair: how much its strokes show (short, smooth coat or thick one)
const WALK = [0.25, 0.75, 0, 0.5], TROT = [0.5, 0, 0, 0.5];
const HABIT = {
  labrador: { hair: 0.45, step: 0.86, mid: [-0.070, 0.050], down: 0.62, at: WALK, lift: [0.050, 0.040], drop: 0.020, neck: 0.27, head: -0.17, tail: [0.42, 0.10, 0.02, -0.02], wag: 0.30, flop: 0.10, pant: 0.6 },
  lurcher: { hair: 0.42, step: 0.90, mid: [-0.070, 0.050], down: 0.61, at: WALK, lift: [0.050, 0.042], drop: 0.022, neck: 0.42, head: -0.30, tail: [-0.22, -0.05, 0.12, 0.20], wag: 0.10, flop: 0.05, pant: 0.25 },
  shepherd: { hair: 1.0, step: 0.95, mid: [-0.070, 0.050], down: 0.62, at: WALK, lift: [0.055, 0.045], drop: 0.026, neck: 0.36, head: -0.24, tail: [-0.30, -0.08, 0.10, 0.16], wag: 0.13, flop: 0.02, pant: 0.6 },
  terrier: { hair: 0.8, step: 0.46, mid: [-0.070, 0.050], down: 0.50, at: TROT, lift: [0.034, 0.028], drop: 0.010, neck: 0.12, head: -0.08, tail: [1.15, 0.12, 0.10, 0.10], wag: 0.24, flop: 0.10, pant: 0.45 },
};
const COLLARS = ['#8c1f22', '#1c1b1d', '#2f4d8c', '#5a3a22', '#2e6b46', '#b4552a'];

// ---------------------------------------------------------------------------------------------- small matrices: 12 numbers, three rows of four
const mul = (o, i, a, j, b, k) => { for (let r = 0; r < 3; r++) { const x = a[j + r * 4], y = a[j + r * 4 + 1], z = a[j + r * 4 + 2], w = a[j + r * 4 + 3], q = i + r * 4; o[q] = x * b[k] + y * b[k + 4] + z * b[k + 8]; o[q + 1] = x * b[k + 1] + y * b[k + 5] + z * b[k + 9]; o[q + 2] = x * b[k + 2] + y * b[k + 6] + z * b[k + 10]; o[q + 3] = x * b[k + 3] + y * b[k + 7] + z * b[k + 11] + w; } };
const L = new Float64Array(12);
// turn about a joint at (jx, jy, jz) that has moved to (px, py, pz): first across (z), then nod (x, + = forwards and down), then sideways (y)
function turn(jx, jy, jz, px, py, pz, x, y, z) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  L[0] = c * e + d * b * f; L[1] = -c * f + d * b * e; L[2] = d * a; L[4] = a * f; L[5] = a * e; L[6] = -b; L[8] = -d * e + c * b * f; L[9] = d * f + c * b * e; L[10] = c * a;
  L[3] = px - (L[0] * jx + L[1] * jy + L[2] * jz); L[7] = py - (L[4] * jx + L[5] * jy + L[6] * jz); L[11] = pz - (L[8] * jx + L[9] * jy + L[10] * jz); return L;
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------------------------- one leg's cycle, 0 = the paw lands
// a smooth closed curve through [time, value] points
function curve(pts, n = 64) {
  const k = pts.length, out = new Float32Array(n), P = (i) => { const w = Math.floor(i / k), p = pts[i - w * k]; return [p[0] + w, p[1]]; }, slope = (i) => { const a = P(i - 1), b = P(i), c = P(i + 1), u = (b[1] - a[1]) / (b[0] - a[0]), v = (c[1] - b[1]) / (c[0] - b[0]); return u * v <= 0 ? 0 : 2 * u * v / (u + v); };   // (never overshoots)
  for (let s = 0; s < n; s++) { let t = s / n, i = 0; if (t < pts[0][0]) t += 1; while (P(i + 1)[0] <= t) i++; const a = P(i), b = P(i + 1), h = b[0] - a[0], u = (t - a[0]) / h, m0 = slope(i) * h, m1 = slope(i + 1) * h; out[s] = (1 + 2 * u) * (1 - u) ** 2 * a[1] + u * (1 - u) ** 2 * m0 + u * u * (3 - 2 * u) * b[1] + u * u * (u - 1) * m1; }
  return out;
}
const read = (c, t) => { const x = (t - Math.floor(t)) * c.length, i = x | 0, f = x - i; return c[i % c.length] * (1 - f) + c[(i + 1) % c.length] * f; };
function cycle(down) {                              // [front, hind]: lean of the pastern, lean of the toes, height of the toe tips
  const up = (s) => down + (1 - down) * s, on = (s) => down * s;
  return [
    { p: curve([[0, -0.20], [on(0.22), 0.02], [on(0.62), 0.16], [on(0.86), 0.50], [on(1), 0.92], [up(0.32), 1.45], [up(0.70), 0.55], [up(0.92), -0.16]]), t: curve([[0, -0.06], [on(0.12), 0], [on(0.74), 0], [on(1), 0.55], [up(0.30), 1.25], [up(0.70), 0.45], [up(0.94), -0.10]]), y: curve([[0, 0], [on(0.5), 0], [on(1), 0], [up(0.40), 1], [up(0.80), 0.42]]) },
    { p: curve([[0, -0.10], [on(0.30), 0.02], [on(0.62), 0.20], [on(1), 0.78], [up(0.30), 0.98], [up(0.72), 0.30], [up(0.94), -0.10]]), t: curve([[0, -0.05], [on(0.12), 0], [on(0.74), 0], [on(1), 0.60], [up(0.28), 0.95], [up(0.70), 0.30], [up(0.94), -0.08]]), y: curve([[0, 0], [on(0.5), 0], [on(1), 0], [up(0.45), 1], [up(0.82), 0.45]]) },
  ];
}

class Breed {
  constructor(h) {
    this.h = h; this.J = h.J; const H = this.habit = HABIT[h.name], J = h.J, y = (i) => J[i * 3 + 1], z = (i) => J[i * 3 + 2]; this.size = h.tall / 0.675; this.cyc = cycle(H.down); this.len = (a, b) => Math.hypot(y(a) - y(b), z(a) - z(b)); this.ang = (a, b) => Math.atan2(z(b) - z(a), y(b) - y(a));
    this.legs = LEGS.map((l) => {
      const q = l.b, f = l.hind ? q : q.slice(1), top = q[0], tip = h.tip[l.hind ? 1 : 0], small = this.size;                       // f: upper bone, lower bone, pastern, toes
      return { ...l, top, f, tip, l1: this.len(f[0], f[1]), l2: this.len(f[1], f[2]), a1: this.ang(f[0], f[1]), a2: this.ang(f[1], f[2]), ty: y(f[3]), tz: z(f[3]) - tip, py: y(f[2]) - y(f[3]), pz: z(f[2]) - z(f[3]), sy: l.hind ? 0 : y(f[0]) - y(top), sz: l.hind ? 0 : z(f[0]) - z(top),
        mid: l.hind ? z(top) + H.mid[1] * small : tip + H.mid[0] * small, stand: l.hind ? z(top) - 0.004 * small : tip - 0.012 * small, x: J[f[3] * 3], in: (l.hind ? 0.030 : 0.012) * small * l.s };                         // where the toe tips are half way through a step, and standing; paws come in a little under the body
    });
  }
}

export async function createDogs({ scene, renderer, cfg, bytes, cap, rnd = Math.random }) {
  const pk = readPack(bytes, 'DOG1'), at = (k) => pk.cut(pk.blobs[k]), n = pk.nv, [QP, QU, QN, QW] = pk.q, s8 = (v) => (v > 127 ? v - 256 : v), low = cfg.tier === 'low', high = cfg.tier === 'high';
  const breeds = pk.breeds.map((b) => new Breed(b)), byName = Object.fromEntries(breeds.map((b, i) => [b.h.name, i]));

  // ---- pictures: hair (grey, dark skin, bare skin) and the coat patterns (white, dark, shade), a layer each
  const px = async (b, w, h) => { const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' })), cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); if (bmp.close) bmp.close(); return g.getImageData(0, 0, w, h).data; };
  const FS = high ? 768 : low ? 384 : 512, [fur, coat] = await Promise.all([px(at('fur'), FS, FS), px(at('coats'), 1024, 512)]), layers = new Uint8Array(256 * 256 * 4 * 8);
  for (let l = 0; l < 8; l++) for (let y = 0; y < 256; y++) { const o = ((l & 1) * 256 + y) * 1024 * 4 + (l >> 1) * 1024; layers.set(coat.subarray(o, o + 1024), (l * 256 + y) * 1024); }                   // layer = breed * 2 + pattern
  const set = (t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = low ? 1 : 4; t.needsUpdate = true; return sent(t, renderer); };
  const uFur = { value: set(new THREE.DataTexture(new Uint8Array(fur.buffer), FS, FS, THREE.RGBAFormat, THREE.UnsignedByteType)) }, uCoat = { value: set(Object.assign(new THREE.DataArrayTexture(layers, 256, 256, 8), { format: THREE.RGBAFormat, type: THREE.UnsignedByteType })) };

  // ---- shapes
  const T = cols16(at('uv'), n, 2), bi = cols8(at('bi'), n, 4), W3 = cols8(at('bw'), n, 3), part = cols8(at('part'), n, 1), uv = new Uint16Array(n * 2), bw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { for (let a = 0; a < 2; a++) uv[i * 2 + a] = Math.round(T[i * 2 + a] / QU * 65535); let rest = QW; for (let a = 0; a < 3; a++) { bw[i * 4 + a + 1] = W3[i * 3 + a]; rest -= W3[i * 3 + a]; } bw[i * 4] = Math.max(0, rest); }
  const all = unpackLists(at('ix'), pk.nc, pk.lods.map((l) => l[1] / 3)), ix = []; { let o = 0; for (const [lod, c] of pk.lods) { ix[lod] = new THREE.BufferAttribute(all.slice(o, o + c), 1); o += c; } }
  const same = { uv: new THREE.BufferAttribute(uv, 2, true), aBi: new THREE.BufferAttribute(bi, 4), aBw: new THREE.BufferAttribute(bw, 4, true), aPart: new THREE.BufferAttribute(part, 1) };

  // ---- one row of texels per dog
  const pal = new Float32Array(cap * ROW), palTex = new THREE.DataTexture(pal, TEXELS, cap, THREE.RGBAFormat, THREE.FloatType); palTex.minFilter = palTex.magFilter = THREE.NearestFilter; palTex.generateMipmaps = false; palTex.needsUpdate = true;
  const uPal = { value: palTex }, PAL = 'uniform highp sampler2D uPal; attribute float aRow; vec4 dg(int x) { return texelFetch(uPal, ivec2(x, int(aRow + 0.5)), 0); }\n';
  const SKIN = PAL + /* glsl */`
attribute vec4 aBi; attribute vec4 aBw; vec4 ds0, ds1, ds2;
void dogLoad() { ds0 = vec4(0.0); ds1 = vec4(0.0); ds2 = vec4(0.0); for (int i = 0; i < 4; i++) { float w = aBw[i]; if (w > 0.0) { int k = int(aBi[i] + 0.5) * 3; ds0 += w * dg(k); ds1 += w * dg(k + 1); ds2 += w * dg(k + 2); } } }
`, PLACE = 'vec4 dp = vec4(position, 1.0); vec3 transformed = vec3(dot(ds0, dp), dot(ds1, dp), dot(ds2, dp));';
  const VARY = 'flat varying vec4 vMain; flat varying vec4 vLight; flat varying vec4 vDark; flat varying vec4 vRing; flat varying float vPart; varying vec2 vTUv;\n';
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  patchMaterial(mat, {
    key: 'dogs2' + (low ? 'L' : ''), uniforms: { uPal, uFur, uCoat }, vertexPars: SKIN + VARY + 'attribute float aPart;',
    vertex: { beginnormal_vertex: 'dogLoad(); vec3 objectNormal = normalize(vec3(dot(ds0.xyz, normal), dot(ds1.xyz, normal), dot(ds2.xyz, normal)));', begin_vertex: `${PLACE} vMain = dg(${T_MAIN}); vLight = dg(${T_LIGHT}); vDark = dg(${T_DARK}); vRing = dg(${T_RING}); vPart = aPart; vTUv = uv;` },
    fragmentPars: VARY + 'uniform sampler2D uFur; uniform mediump sampler2DArray uCoat; uniform float uWet; float dgGloss, dgFur, dgHair;',
    fragment: {
      map_fragment: /* glsl */`
      {
        vec3 t = texture2D(uFur, vTUv).rgb, m = texture(uCoat, vec3(vTUv, vLight.a)).rgb, c; float g = max(t.r, 0.05), dk = clamp((1.0 - t.g / g) * 1.25, 0.0, 1.0), pk = clamp((1.0 - t.b / g) * 1.25, 0.0, 1.0), s = vMain.a, r; if (vPart < 0.5) { float l = texture2D(uFur, vTUv, 3.5).r; g = l + (g - l) * vRing.a; } r = (g - 0.72) * 0.6; dgFur = 1.0 - max(dk, pk); dgHair = g;
        if (vPart < 0.5) {                                                              // coat: colours meet along the hair, then dark and bare skin
          c = mix(vMain.rgb, vLight.rgb, smoothstep(0.5 - s, 0.5 + s, m.r + r)); c = mix(c, vDark.rgb, smoothstep(0.5 - s, 0.5 + s, m.g + r)); c *= (0.5 + m.b) * pow(g / 0.72, 1.35) * (1.0 - 0.35 * uWet);
          c = mix(c, vec3(0.020, 0.017, 0.016) * (g / 0.72), dk); c = mix(c, vec3(0.42, 0.22, 0.18) * g, pk); dgGloss = mix(0.74, 0.42, dk);
        } else if (vPart < 1.5) { c = vec3(0.32, 0.15, 0.06) * pow(g, 1.5) * vDark.a; dgGloss = 0.10; dgFur = 0.0; }      // eyes
        else if (vPart < 2.5) { c = vec3(0.30, 0.085, 0.085); dgGloss = 0.40; dgFur = 0.0; }                          // mouth and tongue
        else { c = vRing.rgb; dgGloss = 0.62; dgFur = 0.0; }
        diffuseColor.rgb = c;
      }`,
      roughnessmap_fragment: 'float roughnessFactor = mix(dgGloss, 0.45, uWet * 0.5 * dgFur);',
      ...(low ? {} : { normal_fragment_maps: /* glsl */`
      {
        float k = 0.0009 * dgFur * clamp(1.4 - 0.12 * length(vViewPosition), 0.0, 1.0);                                 // hair stands out a little, up close
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec3 gr = sign(det) * (dFdx(dgHair) * r1 + dFdy(dgHair) * r2) * k * 4.0; normal = normalize(abs(det) * normal - gr);
      }` }),
      emissivemap_fragment: /* glsl */`
      {
        vec3 V = normalize(vViewPosition); float e = pow(1.0 - clamp(dot(normal, V), 0.0, 1.0), 3.0); diffuseColor.rgb *= 1.0 + 0.45 * e * dgFur;               // soft edge: light catches the tips of the hair
        if (vPart > 0.5 && vPart < 1.5) { vec3 q = reflect(-V, normal); q = (vec4(q, 0.0) * viewMatrix).xyz; totalEmissiveRadiance += vec3(0.30, 0.36, 0.42) * smoothstep(0.35, 0.95, q.y) * 0.5; }      // the sky in its eyes
      }`,
      opaque_fragment: '$\n gl_FragColor.a = 0.6;   // the painted shading does most of the contact shading\'s work (render/post.js)',
    },
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (sh) => { sh.uniforms.uPal = uPal; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN).replace('#include <begin_vertex>', 'dogLoad(); ' + PLACE); }; depth.customProgramCacheKey = () => 'dogs-depth';

  const group = new THREE.Group(); group.name = 'dogs'; scene.add(group);
  const rowsAttr = () => { const r = new THREE.InstancedBufferAttribute(new Uint16Array(cap), 1); r.setUsage(THREE.DynamicDrawUsage); return r; };
  const show = (geo, m, name) => { const rows = rowsAttr(); geo.setAttribute('aRow', rows); geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.name = name; group.add(mesh); return { mesh, geo, rows, n: 0 }; };
  const lists = pk.breeds.map((b) => {
    const Q = cols16(at('p_' + b.name), n, 3), O = cols8(at('n_' + b.name), n, 2), p = new Float32Array(n * 3), nor = new Int8Array(n * 4), k = b.span / QP; for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) p[i * 3 + a] = b.lo[a] + Q[i * 3 + a] * k; dirTo(nor, i * 4, s8(O[i * 2]) / QN, s8(O[i * 2 + 1]) / QN); }
    const own = { position: new THREE.BufferAttribute(p, 3), normal: new THREE.BufferAttribute(nor, 4, true) };
    return ix.map((list, lod) => { const geo = new THREE.InstancedBufferGeometry(); for (const a in own) geo.setAttribute(a, own[a]); for (const a in same) geo.setAttribute(a, same[a]); geo.setIndex(list); const l = show(geo, mat, `dog-${b.name}-${lod}`); l.mesh.customDepthMaterial = depth; l.mesh.receiveShadow = true; l.mesh.castShadow = !low && lod < 2; return l; });
  });

  // ---- soft shade under the paws and the belly
  const shade = (() => {
    const g = new THREE.InstancedBufferGeometry(), p = [], id = []; for (let q = 0; q < 5; q++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(x, y, q); id.push(q * 4, q * 4 + 2, q * 4 + 1, q * 4, q * 4 + 3, q * 4 + 2); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, uniforms: { uPal, uK: { value: low ? 0.60 : 0.48 } }, vertexShader: PAL + /* glsl */`
      varying vec2 vQ; varying float vA;
      void main() {
        int q = int(position.z + 0.5); vec4 a = dg(${T_PF}), b = dg(${T_PH}), l = dg(${T_LIFT}), m = dg(${T_MID}), s = dg(${T_SLOPE}); vec2 c = q == 0 ? a.xy : q == 1 ? a.zw : q == 2 ? b.xy : q == 3 ? b.zw : m.xz, e = position.xy; float r = q < 4 ? 0.075 * m.w : 1.0;
        vQ = e; if (q == 4) e = vec2(e.x * 0.17 * s.w, e.y * 0.42 * m.w); if (q == 4) e = vec2(e.x * s.y + e.y * s.x, -e.x * s.x + e.y * s.y);                     // the long patch lies along the dog
        vA = q == 4 ? 0.55 : clamp(1.0 - (q == 0 ? l.x : q == 1 ? l.y : q == 2 ? l.z : l.w) * 14.0, 0.0, 1.0); vec2 p = c + e * r, d = p - m.xz; vec4 mv = viewMatrix * vec4(p.x, m.y + (d.x * s.x + d.y * s.y) * s.z + 0.012, p.y, 1.0); vA *= clamp((40.0 + mv.z) / 12.0, 0.0, 1.0); gl_Position = projectionMatrix * mv;
      }`, fragmentShader: 'uniform float uK; varying vec2 vQ; varying float vA; void main() { float d = clamp(1.0 - dot(vQ, vQ), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * vA * uK); }' });
    const l = show(g, m, 'dogs-shade'); l.mesh.renderOrder = 3; return l;
  })();

  // ---------------------------------------------------------------------------------------------- pose
  const M = new Float64Array(NB * 12), world = new Float64Array(12), root = new Float64Array(12), tmp = new Float64Array(12), abd = new Float64Array(12); const gap = [0, 0, 0, 0];
  function pose(g, clock) {
    const B = breeds[g.breed], H = B.habit, J = B.J, k = g.k, ph = g.ph, sz = B.size, w = 2 * Math.PI, rest = 1 - k, o = g.row * ROW, X = (i) => J[i * 3], Y = (i) => J[i * 3 + 1], Z = (i) => J[i * 3 + 2], t = clock + g.hash * 97, trot = H.at === TROT;
    const joint = (i, par, x, y, z) => { turn(X(i), Y(i), Z(i), X(i), Y(i), Z(i), x, y, z); mul(M, i * 12, M, par * 12, L, 0); };
    // body: sinks a little when it walks, rises and falls twice a stride, hips swing with the hind legs
    const bob = (trot ? 0.011 : 0.007) * sz * k * Math.cos(2 * w * (ph - (trot ? 0.30 : 0.18))), sway = Math.cos(w * (ph + 0.02)) * k, breath = Math.sin(t * (g.pant ? 7.5 : 2.2)) * (g.pant ? 0.004 : 0.003);
    turn(X(CHEST), Y(CHEST), Z(CHEST), 0, Y(CHEST) - H.drop * (0.55 + 0.45 * k) * (trot ? 0.8 : 1) + bob, Z(CHEST), 0.012 * k * Math.sin(2 * w * ph) + breath, 0.022 * sway, 0.018 * Math.sin(w * (ph - 0.1)) * k); M.set(L, 0);
    joint(LOIN, CHEST, 0.02 * k - breath, -0.040 * sway, 0); joint(HIPS, LOIN, -0.015 * k, -0.045 * sway, 0.030 * Math.sin(w * ph) * k);
    // legs
    const swing = 1 - H.down, A = g.stride * H.down * 0.5;
    B.legs.forEach((l, q) => {
      const f = (ph - H.at[q] + 2) % 1, c = B.cyc[l.hind ? 1 : 0], par = l.hind ? HIPS : CHEST, on = f < H.down; let z, s;
      if (on) z = A * (1 - 2 * f / H.down); else { s = (f - H.down) / swing; const m = -2 * A * swing / H.down, s2 = s * s, s3 = s2 * s; z = -A * (2 * s3 - 3 * s2 + 1) + m * (s3 - 2 * s2 + s) + A * (3 * s2 - 2 * s3) + m * (s3 - s2); }      // leaves and lands at the speed of the ground
      const lift = read(c.y, f) * (on ? 0 : 1) * H.lift[l.hind ? 1 : 0] * k, at = read(c.t, f) * k, ap = read(c.p, f) * k, tipZ = l.mid * k + l.stand * rest + z + (g.shift[q] || 0) * rest * sz, tipX = l.x - l.in * (0.4 + 0.6 * k);
      // toes stand on their tips, the pastern on the toes
      let ty = lift + l.ty * Math.cos(at) - l.tz * Math.sin(at), tz = tipZ + l.ty * Math.sin(at) + l.tz * Math.cos(at), cy = ty + l.py * Math.cos(ap) - l.pz * Math.sin(ap), cz = tz + l.py * Math.sin(ap) + l.pz * Math.cos(ap);
      // seen from the body (undo its small turns)
      const m = par * 12, back = (x, y, zz) => { const a = x - M[m + 3], b = y - M[m + 7], d = zz - M[m + 11]; tmp[0] = M[m] * a + M[m + 4] * b + M[m + 8] * d; tmp[1] = M[m + 1] * a + M[m + 5] * b + M[m + 9] * d; tmp[2] = M[m + 2] * a + M[m + 6] * b + M[m + 10] * d; };
      back(tipX, cy, cz); const cx = tmp[0]; cy = tmp[1]; cz = tmp[2]; back(tipX, ty, tz); ty = tmp[1]; tz = tmp[2];
      const [u, v, p, e] = l.f; let sy = Y(u), sz_ = Z(u), as = 0; if (!l.hind) { as = -0.34 * Math.max(-1, Math.min(1, z / 0.28 / sz)) * k; sy = Y(l.top) + l.sy * Math.cos(as) - l.sz * Math.sin(as); sz_ = Z(l.top) + l.sy * Math.sin(as) + l.sz * Math.cos(as); }                        // the shoulder blade slides with the leg
      const dy = cy - sy, dz = cz - sz_; const h0 = Math.hypot(dy, dz), uy = dy / h0, uz = dz / h0, d = Math.min(h0, (l.l1 + l.l2) * 0.999), slip = h0 - d; if (slip > 0) { gap[q] = Math.max(gap[q], slip); sy += uy * slip; sz_ += uz * slip; }      // at full stretch the shoulder blade slides after the paw
      const a = (l.l1 * l.l1 - l.l2 * l.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l.l1 * l.l1 - a * a)) * (l.hind ? -1 : 1), my = sy + uy * a - uz * h, mz = sz_ + uz * a + uy * h, ey = sy + uy * d, ez = sz_ + uz * d;
      // all of it leans in or out so that the paw is where it should be
      const top = l.top, lean = (cx - l.x) / Math.max(0.1, Y(top) - Y(e)); turn(X(top), Y(top), Z(top), X(top), Y(top), Z(top), 0, 0, lean); mul(abd, 0, M, m, L, 0);
      const bone = (i, py, pz, ang) => { turn(X(i), Y(i), Z(i), X(i), py, pz, ang, 0, 0); mul(M, i * 12, abd, 0, L, 0); };
      if (!l.hind) bone(top, Y(top) + uy * slip, Z(top) + uz * slip, as);
      bone(u, sy, sz_, Math.atan2(mz - sz_, my - sy) - l.a1); bone(v, my, mz, Math.atan2(ez - mz, ey - my) - l.a2); bone(p, ey, ez, ap); bone(e, ty, tz, at);
      g.paw[q * 3] = tipX; g.paw[q * 3 + 1] = tipZ - 0.030 * sz; g.paw[q * 3 + 2] = lift;
    });
    // neck and head: a nod with every step of the front legs, and a look around
    const nod = Math.sin(2 * w * (ph - 0.12)) * k * (trot ? 0.02 : 0.045), lx = g.lookX, ly = g.lookY;
    joint(NECK1, CHEST, H.neck * (0.35 + 0.65 * k) + nod + lx * 0.4, ly * 0.30 - 0.022 * sway, 0); joint(NECK2, NECK1, lx * 0.3, ly * 0.34, 0); joint(HEAD, NECK2, H.head * (0.35 + 0.65 * k) - nod * 0.9 + lx * 0.3, ly * 0.36, -ly * 0.10 + g.tilt);
    const open = g.pant ? 0.62 + 0.12 * Math.sin(t * 15) : 0; joint(JAW, HEAD, B.h.shut * (1 - open), 0, 0);
    EARS.forEach((e, i) => { const s = i ? -1 : 1, f = H.flop * k * Math.sin(2 * w * (ph - 0.30)), tw = 0.18 * ss(0.985, 1, Math.sin(t * 0.7 + i * 2.1)); joint(e, HEAD, 0.4 * f + (H.flop < 0.03 ? tw : 0), 0, s * (f + 0.03 * k)); });
    let by = 0; TAIL.forEach((b, i) => { by = H.wag * (0.55 + 0.45 * Math.sin(t * 0.31)) * g.happy * Math.sin(t * (trot ? 13 : 9) - i * 0.6) * (0.7 + 0.25 * i); joint(b, i ? TAIL[i - 1] : HIPS, H.tail[i] * (0.8 + 0.2 * k) + (i ? 0.02 : 0.05) * Math.sin(2 * w * ph - i) * k, by, 0); });
    // into the world
    const c = Math.cos(g.yaw), s = Math.sin(g.yaw), e = g.scale, sl = Math.atan(g.slope), a = Math.cos(sl), b = Math.sin(sl); world[0] = c * e; world[1] = -s * b * e; world[2] = s * a * e; world[3] = g.x; world[4] = 0; world[5] = a * e; world[6] = b * e; world[7] = g.y; world[8] = -s * e; world[9] = -c * b * e; world[10] = c * a * e; world[11] = g.z;
    for (let i = 0; i < NB; i++) mul(pal, o + i * 12, world, 0, M, i * 12);
    const paws = [T_PF, T_PF, T_PH, T_PH]; for (let q = 0; q < 4; q++) { const x = g.paw[q * 3], z = g.paw[q * 3 + 1], i = o + paws[q] * 4 + (q & 1) * 2; pal[i] = world[0] * x + world[2] * z + world[3]; pal[i + 1] = world[8] * x + world[10] * z + world[11]; pal[o + T_LIFT * 4 + q] = g.paw[q * 3 + 2]; }
    const mz = (Z(CHEST) * 0.6 + Z(HIPS) * 0.6) * e, i = o + T_MID * 4; pal[i] = g.x + s * mz; pal[i + 1] = g.y + g.slope * mz; pal[i + 2] = g.z + c * mz; pal[i + 3] = sz * e; pal[i + 4] = s; pal[i + 5] = c; pal[i + 6] = g.slope; pal[i + 7] = sz * e;
    // the ring of the collar, for the lead
    const r = B.h.ring, n1 = o + NECK1 * 12, n2 = o + NECK2 * 12; for (let j = 0; j < 3; j++) { const f = (m0) => pal[m0 + j * 4] * r[0] + pal[m0 + j * 4 + 1] * r[1] + pal[m0 + j * 4 + 2] * r[2] + pal[m0 + j * 4 + 3]; g.ring[j] = (f(n1) + f(n2)) / 2; } g.ring[1] += 0.045 * sz * e;
  }

  // ---------------------------------------------------------------------------------------------- the dogs
  const dogs = Array.from({ length: cap }, (_, row) => ({ row, on: false, breed: 0, coat: 0, x: 0, y: -1e4, z: 0, yaw: 0, slope: 0, scale: 1, v: 0, k: 0, ph: 0, stride: 0, hash: 0, pant: false, happy: 1, lookX: 0, lookY: 0, tilt: 0, shift: [0, 0, 0, 0], paw: new Float32Array(12), ring: new THREE.Vector3(), lod: 2 }));
  for (const g of dogs) { g.ring = [0, 0, 0]; }
  const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, rings = COLLARS.map(lin);
  /** a new dog; pick: { breed, coat } or nothing for any */
  function claim(pick = {}) {
    const g = dogs.find((d) => !d.on); if (!g) return null; g.on = true; g.y = -1e4; g.breed = pick.breed !== undefined ? byName[pick.breed] ?? pick.breed : (rnd() * breeds.length) | 0; const B = breeds[g.breed], C = B.h.coats, H = B.habit; g.coat = pick.coat !== undefined ? pick.coat : (rnd() * C.length) | 0;
    g.hash = rnd(); g.scale = 0.95 + rnd() * 0.1; g.size = B.size * g.scale; g.ph = rnd(); g.k = 0; g.v = 0; g.pant = rnd() < H.pant; g.happy = 0.5 + rnd() * 0.7; g.tilt = 0; g.shift = [rnd() * 0.05 - 0.02, rnd() * 0.05 - 0.02, rnd() * 0.07 - 0.03, rnd() * 0.07 - 0.03];
    const c = C[g.coat], o = g.row * ROW, ring = rings[(rnd() * rings.length) | 0]; pal.set([...c[1], c[4], ...c[2], g.breed * 2 + c[0], ...c[3], 0.75 + rnd() * 0.6, ...ring, H.hair], o + T_MAIN * 4); return g;
  }
  function release(g) { if (g) g.on = false; }

  const cam = new THREE.Vector3(), stats = { shown: 0 };
  /** once a frame: who is in view, how much detail, and everybody's pose. paused: nobody moves their feet */
  function update(clock, dt, camera) {
    camera.getWorldPosition(cam); const pxK = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); for (const b of lists) for (const l of b) l.n = 0; shade.n = 0; let any = 0; stats.shown = 0;
    for (const g of dogs) {
      if (!g.on) continue; const B = breeds[g.breed], H = B.habit, d = Math.hypot(g.x - cam.x, g.y + 0.4 - cam.y, g.z - cam.z);
      if (dt > 0) {                                    // gait follows the speed: longer and quicker strides together
        g.stride = H.step * g.scale * Math.sqrt(Math.max(0.02, g.v) / 1.3) * ss(0, 0.25, g.v); g.ph = (g.ph + (g.stride > 0.02 ? g.v * dt / g.stride : 0)) % 1; g.k += (ss(0.05, 0.6, g.v) - g.k) * Math.min(1, dt * 6);
        const t = clock + g.hash * 97, a = Math.sin(t * 0.43) + Math.sin(t * 0.71 + 2), b = Math.sin(t * 0.29 + 1); g.lookY += (0.38 * Math.sign(a) * ss(0.5, 1.5, Math.abs(a)) - g.lookY) * Math.min(1, dt * 2.5); g.lookX += (0.75 * ss(0.80, 0.97, b) * (1 - 0.3 * g.k) - g.lookX) * Math.min(1, dt * 2);
      }
      if (d > 160) continue; pose(g, clock); any++; const tall = pxK * B.h.tall * g.scale / Math.max(0.5, d), lod = g.lod = tall > (g.lod < 1 ? 105 : 118) ? 0 : tall > (g.lod < 2 ? 36 : 41) ? 1 : 2, l = lists[g.breed][low && lod === 0 ? 1 : lod]; l.rows.array[l.n++] = g.row; if (d < 40) shade.rows.array[shade.n++] = g.row;
    }
    for (const l of [...lists.flat(), shade]) { l.geo.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) l.rows.needsUpdate = true; } if (any) palTex.needsUpdate = true; stats.shown = any;
  }
  return { breeds: pk.breeds.map((b) => ({ name: b.name, coats: b.coats.length })), dogs, claim, release, update, stats, group, pal, material: mat, gaps: () => { const m = [...gap]; gap.fill(0); return m; } };
}
