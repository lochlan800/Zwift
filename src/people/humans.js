import * as THREE from 'three';
import { patchMaterial, U, OCC_GLSL, STAND_GLSL } from '../world/shared.js';
import { readPack, readPerson, readClip, MORPH_SCALE } from './pack.js';
import { Rig, fitClip, evalPose, HAND, NB, ROW, TEXELS, T_TOP, T_BOT, T_MIS, T_FEET, T_POS, T_GND } from './pose.js';
import { createMoves } from './moves.js';
import { createProps, signAtlas } from './props.js';
import { sent, openStack } from '../render/diet.js';
import { packWhole } from '../render/bc.js';
import { MOVERS, movedMaterial } from '../render/temporal.js';
import { shades } from '../render/shades.js';

// =============================================================================================
// PEOPLE: photo-textured bodies with recorded movement (spectators, people on the pavements).
//   Bodies, pictures and movements: Microsoft Rocketbox avatar library, Copyright (c) 2020 Microsoft, MIT licence.
//   * one picture array holds every person's skin and clothes; one float picture ("palette") holds the pose of everyone in view,
//     a row each;
//   * four levels of detail. The two near ones are one draw per person of the cast; the two far ones fetch their corners from a data
//     picture instead, so a whole crowd in the distance is two draws, whoever is in it;
//   * only people in view get a new pose, the nearest every frame, the others every 2nd, 4th or 8th.
// =============================================================================================

const TIER = {
  low: { px: [1e9, 175, 58], half: true, normals: false, shadowLod: -1, rate: [64, 34, 20] },
  medium: { px: [1e9, 140, 46], half: true, normals: false, shadowLod: 2, rate: [54, 30, 16] },
  high: { px: [300, 110, 38], half: false, normals: true, shadowLod: 2, rate: [42, 22, 12] },
};
// how much each bone's flesh grows when somebody is given a bigger build
const FLESH = [1, 1, 1, 0.8, 0.1, 0, 0.6, 0.55, 0.35, 0, 0, 0, 0, 0.6, 0.55, 0.35, 0, 0, 0, 0, 0.7, 0.4, 0, 0, 0.7, 0.4, 0, 0];

const PAL = /* glsl */`
uniform highp sampler2D uPal; attribute float aRow;
vec4 hbPal(int x) { return texelFetch(uPal, ivec2(x, int(aRow + 0.5)), 0); }
const float FLESH[${NB}] = float[${NB}](${FLESH.map((v) => v.toFixed(2)).join(', ')});
`;
const VARY = /* glsl */`
flat varying vec4 vTopC; flat varying vec4 vBotC; flat varying vec4 vMis; varying vec2 vTUv;
#ifdef HUMAN_VCOL
varying vec4 vFarC;
#endif
`;
// near: ordinary vertex buffers
const VERT_NEAR = PAL + VARY + /* glsl */`
attribute vec4 aBi; attribute vec4 aBw; attribute vec4 aMo;
vec4 hs0, hs1, hs2; vec3 hN, hP; vec2 hUv;
void hbLoad() {
  hs0 = vec4(0.0); hs1 = vec4(0.0); hs2 = vec4(0.0); hN = normal; hUv = uv;
  float sw = 0.0; for (int i = 0; i < HUMAN_BONES; i++) sw += aBw[i];
  for (int i = 0; i < HUMAN_BONES; i++) { float w = aBw[i] / sw; if (w > 0.0) { int k = int(aBi[i] + 0.5) * 3; hs0 += w * hbPal(k); hs1 += w * hbPal(k + 1); hs2 += w * hbPal(k + 2); } }
  vec4 m = hbPal(${T_MIS}); hP = position + aMo.xyz * (MORPH_SCALE * m.y) + normal * (m.z * FLESH[int(aBi.x + 0.5)]);
}
`;
// far: corners of all the cast's simple versions sit in one data picture
const VERT_FAR = PAL + VARY + /* glsl */`
uniform highp usampler2D uGeo; attribute float aCorner;
vec4 hs0, hs1, hs2; vec3 hN, hP; vec2 hUv;
#ifdef HUMAN_VCOL
uniform highp sampler2DArray uTile;
#endif
void hbLoad() {
  vec4 m = hbPal(${T_MIS}); int i = GEO_BASE + int(m.x + 0.5) * GEO_STRIDE + int(aCorner + 0.5); uvec4 g = texelFetch(uGeo, ivec2(i & 1023, i >> 10), 0);
  hP = vec3(float(g.x & 65535u), float(g.x >> 16), float(g.y & 65535u)) * (3.2 / 65535.0) - vec3(1.1, 0.1, 1.1);
  hN = vec3(float(g.y >> 24), float(g.z >> 24), float((g.w >> 10) & 255u)) / 127.0 - 1.0; hUv = vec2(float(g.z & 4095u), float((g.z >> 12) & 4095u)) / 4095.0;
  int a = int(g.w & 31u), b = int((g.w >> 5) & 31u); float w = float((g.y >> 16) & 255u) / 255.0; hP += hN * (m.z * FLESH[a]); a *= 3; b *= 3;
  hs0 = mix(hbPal(b), hbPal(a), w); hs1 = mix(hbPal(b + 1), hbPal(a + 1), w); hs2 = mix(hbPal(b + 2), hbPal(a + 2), w);
}
`;
const VERT_NORMAL = /* glsl */`
hbLoad(); vec3 objectNormal = normalize(vec3(dot(hs0.xyz, hN), dot(hs1.xyz, hN), dot(hs2.xyz, hN)));
`;
const VERT_BEGIN = /* glsl */`
vMis = hbPal(${T_MIS}); vTopC = hbPal(${T_TOP}); vBotC = hbPal(${T_BOT}); vTUv = hUv;
vec4 hp = vec4(hP, 1.0); vec3 transformed = vec3(dot(hs0, hp), dot(hs1, hp), dot(hs2, hp));
#ifdef HUMAN_VCOL
vFarC = textureLod(uTile, vec3(hUv, vMis.x), HUMAN_VCOL);
#endif
`;
// (bone 0 carries the hips)
export const WAIST = '{ vec4 hw = vec4(0.0, 1.0, 0.0, 1.0); vGone = standFade(vec3(dot(hbPal(0), hw), dot(hbPal(1), hw), dot(hbPal(2), hw))); }\n';
const FRAG_PARS = VARY + /* glsl */`
uniform highp sampler2DArray uTile;
#ifdef HUMAN_NORMALS
uniform highp sampler2DArray uNor;
#endif
uniform float uWet;
float hbHead;
`;
const FRAG_MAP = /* glsl */`
{
  #ifdef HUMAN_VCOL
  vec4 tx = vFarC;                                             // a few dots tall: one soft colour per corner instead of a picture that smears across the seams
  #else
  vec4 tx = texture(uTile, vec3(vTUv, vMis.x), uFine.y);
  #endif
  hbHead = step(BODY_Y, vTUv.y);
  #ifdef HUMAN_HAIR
  if (vTUv.x > HAIR_X && vTUv.y > HAIR_Y) { float hw = max(fwidth(tx.a), 0.02); if (tx.a < 0.42 + 0.2 * hw) discard; }
  #endif
  vec3 alb = tx.rgb;
  float lum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  float mt = clamp((tx.a - 0.502) * 2.01, 0.0, 1.0) * (1.0 - hbHead) * vTopC.a, mb = clamp((0.502 - tx.a) * 2.0, 0.0, 1.0) * (1.0 - hbHead) * vBotC.a;
  alb = mix(alb, vTopC.rgb * lum, mt); alb = mix(alb, vBotC.rgb * lum, mb);
  diffuseColor.rgb = alb * (1.0 - 0.28 * uWet * (1.0 - hbHead));
}
`;

export async function createHumans({ scene, renderer, cfg, bytes, cap = 256, only = null, place = '', rnd = Math.random }) {
  const T = TIER[cfg.tier] || TIER.medium, pk = readPack(bytes), chars = only ? pk.chars.filter((c) => only.includes(c.id)) : pk.chars, NC = chars.length;
  const rigs = {}; for (const k of Object.keys(pk.skels)) rigs[k] = new Rig(pk, k);
  // ---- movements: decoded when first asked for, fitted to each build
  const raw = new Map(pk.clips.map((c) => [c.name, c])), done = new Map();
  function clip(name, skel) {
    const key = name + '/' + skel; let c = done.get(key); if (c) return c;
    const h = raw.get(name); if (!h) throw new Error('no movement ' + name);
    c = skel === h.skel ? readClip(pk, h) : fitClip(clip(name, h.skel), rigs[h.skel], rigs[skel]); done.set(key, c); return c;
  }

  // ---- pictures
  const [tw, th] = pk.tile, k = T.half ? 2 : 1, W = tw / k, H = th / k, R = pk.rects;
  const nw = tw / 2, nh = th / 2, norD = T.normals ? new Uint8Array(nw * nh * 2 * NC) : null, aniso = cfg.tier === 'low' ? 1 : 4, looks = openStack(renderer, W, H, NC, 3, { anisotropy: aniso });
  const read = async (b, w, h) => {
    const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' })), cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); if (bmp.close) bmp.close(); return g.getImageData(0, 0, w, h).data;
  };
  const hs = R.opacity[2], hx = R.opacity[0] / k, hy = R.opacity[1] / k, bw = R.body[2] / k;
  await Promise.all(chars.map(async (c, i) => {
    const [a, m, n] = await Promise.all([read(pk.cut(c.col), W, H), read(pk.cut(c.alpha), hs, hs * 2), norD ? read(pk.cut(c.nrm), nw, nh) : null]);
    const col = new Uint8Array(a.buffer); for (let j = 3; j < col.length; j += 4) col[j] = 128;
    // small extra picture: top half = which cloth may be recoloured (stretched over the body part), bottom half = hair cut-out
    const at = (x, y) => m[(Math.min(hs - 1, y) * hs + Math.min(hs - 1, x)) * 4], base = 3;
    for (let y = 0; y < bw; y++) for (let x = 0; x < bw; x++) { const u = Math.max(0, (x + 0.5) / bw * hs - 0.5), v = Math.max(0, (y + 0.5) / bw * hs - 0.5), x0 = u | 0, y0 = v | 0, f = u - x0, g = v - y0; col[base + (y * W + x) * 4] = (at(x0, y0) * (1 - f) + at(x0 + 1, y0) * f) * (1 - g) + (at(x0, y0 + 1) * (1 - f) + at(x0 + 1, y0 + 1) * f) * g; }
    for (let y = 0; y < hs / k; y++) for (let x = 0; x < hs / k; x++) { let s = 0; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) s += m[((hs + y * k + v) * hs + x * k + u) * 4]; col[base + ((hy + y) * W + hx + x) * 4] = s / (k * k); }
    looks.layer(i, looks.packed ? await packWhole(col, W, H, 3, true) : col);
    if (n) { let q = i * nw * nh * 2; for (let j = 0; j < n.length; j += 4, q += 2) { norD[q] = n[j]; norD[q + 1] = n[j + 1]; } }
  }));
  const bumps = (d) => { const t = new THREE.DataArrayTexture(d, nw, nh, NC); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.unpackAlignment = 1; t.needsUpdate = true; return sent(t, renderer); };
  const uTile = { value: looks.done() }, uNor = { value: norD ? bumps(norD) : null };

  // ---- bodies: near versions as vertex buffers, far versions as corner records
  const bodies = chars.map((c) => readPerson(pk, c));
  const nCorner = [2, 3].map((l) => Math.max(...bodies.map((b) => b.lists[l].solid.length))), STRIDE = nCorner[0] + nCorner[1], GH = Math.ceil(STRIDE * NC / 1024);
  const geoD = new Uint32Array(1024 * GH * 4);
  bodies.forEach((g, ci) => [2, 3].forEach((l, li) => {
    const ix = g.lists[l].solid, base = ci * STRIDE + (li ? nCorner[0] : 0), q16 = (v, lo) => Math.max(0, Math.min(65535, Math.round((v - lo) / 3.2 * 65535)));
    for (let j = 0; j < nCorner[li]; j++) {
      const v = j < ix.length ? ix[j] : ix[0], e = (base + j) * 4, w0 = g.bw[v * 4], w1 = g.bw[v * 4 + 1], w = w0 + w1 ? Math.round(255 * w0 / (w0 + w1)) : 255;   // spare corners collapse onto one point
      geoD[e] = (q16(g.position[v * 3], -1.1) | (q16(g.position[v * 3 + 1], -0.1) << 16)) >>> 0;
      geoD[e + 1] = (q16(g.position[v * 3 + 2], -1.1) | (w << 16) | ((g.normal[v * 4] + 127) << 24)) >>> 0;
      geoD[e + 2] = ((g.uv[v * 2] >> 4) | ((g.uv[v * 2 + 1] >> 4) << 12) | ((g.normal[v * 4 + 1] + 127) << 24)) >>> 0;
      geoD[e + 3] = (g.bi[v * 4] | (g.bi[v * 4 + 1] << 5) | ((g.normal[v * 4 + 2] + 127) << 10)) >>> 0;
    }
  }));
  const geoTex = new THREE.DataTexture(geoD, 1024, GH, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); geoTex.internalFormat = 'RGBA32UI'; geoTex.minFilter = geoTex.magFilter = THREE.NearestFilter; geoTex.generateMipmaps = false; geoTex.unpackAlignment = 4; geoTex.needsUpdate = true;

  // ---- poses: one row of texels per person in view, kept together at the top so one upload a frame does it
  const pal = new Float32Array(cap * ROW), palTex = new THREE.DataTexture(pal, TEXELS, cap, THREE.RGBAFormat, THREE.FloatType);
  palTex.minFilter = palTex.magFilter = THREE.NearestFilter; palTex.generateMipmaps = false; palTex.needsUpdate = true;
  const uPal = { value: palTex }, uGeo = { value: geoTex }, uniforms = { uPal, uTile, uNor, uGeo }; let first = true;
  function upload(rows, tex = palTex, from = pal) {
    if (first) { renderer.initTexture(palTex); first = false; }
    const gl = renderer.getContext(), h = renderer.properties.get(tex).__webglTexture, st = renderer.state; if (!h) { tex.needsUpdate = true; return; }
    if (!rows) return;
    st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, h);
    for (const [p, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_SKIP_PIXELS, 0]]) st.pixelStorei(p, v);
    st.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEXELS, rows, gl.RGBA, gl.FLOAT, from, 0);
  }

  // ---- materials
  const defs = { HAIR_X: (R.opacity[0] / tw).toFixed(5), HAIR_Y: (R.opacity[1] / th).toFixed(5), BODY_Y: (R.head[1] / th).toFixed(5), MORPH_SCALE: MORPH_SCALE.toFixed(4) };
  const farDefs = (lod) => ({ GEO_BASE: lod === 2 ? 0 : nCorner[0], GEO_STRIDE: STRIDE });
  function material(lod) {
    const near = lod < 2, far = lod > 2;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: near ? THREE.DoubleSide : THREE.FrontSide });
    m.defines = { ...m.defines, ...defs, ...(near ? { HUMAN_BONES: 4, HUMAN_HAIR: 1 } : farDefs(lod)), ...(near && T.normals ? { HUMAN_NORMALS: 1 } : {}), ...(far ? { HUMAN_VCOL: T.half ? '2.6' : '3.6' } : {}) };
    patchMaterial(m, {
      key: 'human' + (near ? 0 : lod) + (T.normals ? 'N' : ''), uniforms, vertexPars: (near ? VERT_NEAR : VERT_FAR) + OCC_GLSL + STAND_GLSL + 'varying float vGone;\n', vertex: { beginnormal_vertex: VERT_NORMAL, begin_vertex: VERT_BEGIN + WAIST }, fragmentPars: `${FRAG_PARS} ${OCC_GLSL} varying float vGone;`,
      fragment: {
        map_fragment: 'if (ign(gl_FragCoord.xy) > vGone) discard;\n' + FRAG_MAP, opaque_fragment: '$\n gl_FragColor.a = 0.6;   // people carry their own painted shading: only a little of the (grainy) contact shading (render/post.js)',
        roughnessmap_fragment: 'float roughnessFactor = mix(mix(0.86, 0.56, hbHead), 0.42, uWet * 0.6);',
        ...(near && T.normals ? { normal_fragment_maps: /* glsl */`
        {
          vec3 q0 = dFdx(vViewPosition), q1 = dFdy(vViewPosition); vec2 st0 = dFdx(vTUv), st1 = dFdy(vTUv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0); vec3 tT = q1p * st0.x + q0p * st1.x, tB = q1p * st0.y + q0p * st1.y;
          float dt = max(dot(tT, tT), dot(tB, tB)); float sc = dt == 0.0 ? 0.0 : inversesqrt(dt) * faceDirection;
          vec2 nm = texture(uNor, vec3(vTUv, vMis.x), uFine.y).rg * 2.0 - 1.0; nm *= vTUv.x > HAIR_X && vTUv.y > HAIR_Y ? 0.0 : 1.0;
          normal = normalize(normal * sqrt(max(0.0, 1.0 - dot(nm, nm))) + tT * (nm.x * sc) + tB * (nm.y * sc));
        }` } : {}),
      },
    });
    return m;
  }
  const strip = (s) => s.replace(/(flat )?varying [^;]*;/g, '').replace(/uniform highp sampler2DArray uTile;/g, '');
  function shadowMat(lod) {                                       // thin wisps of hair don't cast
    const near = lod < 2, d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.defines = { ...d.defines, ...defs, ...(near ? { HUMAN_BONES: 2 } : farDefs(lod)) };
    d.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + strip(near ? VERT_NEAR : VERT_FAR)).replace('#include <begin_vertex>', `hbLoad(); vec4 hp = vec4(hP, 1.0); vec3 transformed = vec3(dot(hs0, hp), dot(hs1, hp), dot(hs2, hp));${near ? ' if (hUv.x > HAIR_X && hUv.y > HAIR_Y) transformed = vec3(dot(hs0, vec4(0.0, 1.0, 0.0, 1.0)));' : ''}`);
    };
    d.customProgramCacheKey = () => 'human-depth' + (near ? 0 : lod); return d;
  }
  const mNear = material(0), mats = [mNear, mNear, material(2), material(3)], sNear = shadowMat(0), shad = [sNear, sNear, shadowMat(2), null];

  // ---- meshes: near[person][level], far[level]
  const group = new THREE.Group(); group.name = 'humans'; scene.add(group);
  const rowsAttr = () => { const r = new THREE.InstancedBufferAttribute(new Uint16Array(cap), 1); r.setUsage(THREE.DynamicDrawUsage); return r; };
  const list = (geo, lod, tris, name) => {
    const rows = rowsAttr(); geo.setAttribute('aRow', rows); geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, mats[lod]); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = lod <= T.shadowLod; if (shad[lod]) mesh.customDepthMaterial = shad[lod]; mesh.visible = false; mesh.name = name; mesh.matrixAutoUpdate = false; group.add(mesh);
    const l = { mesh, geo, rows, n: 0, tris, half: 0 }; if (mesh.castShadow) shades.only(mesh, (half) => l.half >> half & 1); return l;
  };
  const near = chars.map((c, i) => {
    const g = bodies[i], at = {
      position: new THREE.BufferAttribute(g.position, 3), normal: new THREE.BufferAttribute(g.normal, 4, true), uv: new THREE.BufferAttribute(g.uv, 2, true),
      aBi: new THREE.BufferAttribute(g.bi, 4), aBw: new THREE.BufferAttribute(g.bw, 4, true), aMo: new THREE.BufferAttribute(g.morph, 4, true),
    };
    return [0, 1].map((lod) => {
      if (lod === 0 && T.px[0] > 1e6) return null;
      const l = g.lists[lod], geo = new THREE.InstancedBufferGeometry(); for (const a in at) geo.setAttribute(a, at[a]);
      const ix = new Uint16Array(l.solid.length + l.hair.length); ix.set(l.solid); ix.set(l.hair, l.solid.length); geo.setIndex(new THREE.BufferAttribute(ix, 1));
      return list(geo, lod, ix.length / 3, `human-${c.id}-${lod}`);
    });
  });
  const far = [2, 3].map((lod, i) => {
    const geo = new THREE.InstancedBufferGeometry(), n = nCorner[i], a = new Uint16Array(n); for (let j = 0; j < n; j++) a[j] = j;
    geo.setAttribute('aCorner', new THREE.BufferAttribute(a, 1)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(3), 3)); geo.setDrawRange(0, n);   // (without a normal attribute three.js would shade every facet flat)
    return list(geo, lod, n / 3, `humans-far-${lod}`);
  });
  const listOf = (ch, lod) => (lod < 2 ? near[ch][lod] || near[ch][1] : far[lod - 2]);
  const lists = [...near.flat().filter(Boolean), ...far];

  const props = createProps({ group, uniforms, cap, atlas: signAtlas(rnd, place), shadows: T.shadowLod >= 0 });

  // ---- soft shadow where the feet meet the ground (the sun's own shadows are too coarse for it, or off)
  const blob = (() => {
    const g = new THREE.InstancedBufferGeometry(), p = [], ix = []; for (let q = 0; q < 3; q++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(x, y, q); ix.push(q * 4, q * 4 + 2, q * 4 + 1, q * 4, q * 4 + 3, q * 4 + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const rows = rowsAttr(); g.setAttribute('aRow', rows); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, uniforms: { uPal, uK: { value: T.shadowLod < 0 ? 0.62 : 0.5 } },
      vertexShader: PAL + /* glsl */`
        varying vec2 vQ; varying float vA;
        void main() {
          vec4 f = hbPal(${T_FEET}), a = hbPal(${T_POS}), g = hbPal(${T_GND}); vec2 c = position.z < 0.5 ? f.xy : position.z < 1.5 ? f.zw : (f.xy + f.zw) * 0.5; float h = position.z < 0.5 ? g.z : position.z < 1.5 ? g.w : (g.z + g.w) * 0.5;
          float r = (position.z < 1.5 ? 0.17 : 0.40) * a.w; vec2 p = c + position.xy * r, d = p - a.xz; vQ = position.xy; vA = (position.z < 1.5 ? 1.0 : 0.62) * clamp(1.0 - h * 5.0, 0.0, 1.0);
          vec4 mv = viewMatrix * vec4(p.x, a.y + dot(d, g.xy) + 0.012, p.y, 1.0); vA *= clamp((48.0 + mv.z) / 14.0, 0.0, 1.0); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'uniform float uK; varying vec2 vQ; varying float vA; void main() { float d = clamp(1.0 - dot(vQ, vQ), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * vA * uK); }' });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 3; mesh.name = 'humans-feet'; group.add(mesh);
    return { mesh, geo: g, rows, n: 0, tris: 6 };
  })();

  // ---- how everybody has moved since the last frame (render/temporal.js), drawn with the simple version of each body, a finger fatter than they are
  const moved = !cfg.taa || cfg.tier === 'low' ? null : (() => {
    const was = new Float32Array(pal.length), wasTex = new THREE.DataTexture(was, TEXELS, cap, THREE.RGBAFormat, THREE.FloatType); wasTex.minFilter = wasTex.magFilter = THREE.NearestFilter; wasTex.generateMipmaps = false; wasTex.needsUpdate = true;
    const geo = new THREE.InstancedBufferGeometry(), rows = rowsAttr(); geo.setAttribute('aCorner', far[0].geo.getAttribute('aCorner')); geo.setAttribute('aRow', rows); geo.setDrawRange(0, nCorner[0]); geo.instanceCount = 0;
    const m = movedMaterial(strip(VERT_FAR).replace(/vec4 hbPal[^\n]*/, 'uniform highp sampler2D uWas; bool then_ = false; vec4 hbPal(int x) { ivec2 q = ivec2(x, int(aRow + 0.5)); return then_ ? texelFetch(uWas, q, 0) : texelFetch(uPal, q, 0); }') + /* glsl */`
      vec3 stand() { hbLoad(); vec4 p = vec4(hP + hN * 0.012, 1.0); return vec3(dot(hs0, p), dot(hs1, p), dot(hs2, p)); }
      void main() { vec4 v = viewMatrix * vec4(stand(), 1.0); then_ = true; vB = uThen * vec4(stand(), 1.0); vA = uNow * v; vZ = -v.z; gl_Position = projectionMatrix * v; }`, { uPal, uGeo, uWas: { value: wasTex } }, { side: THREE.DoubleSide });
    m.defines = { ...defs, ...farDefs(2) }; const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'humans-moved';
    const o = { was, geo, rows, n: 0, mesh, before() { if (o.n) upload(nRow, wasTex, was); return o.n > 0; }, after() { if (nRow) was.set(pal.subarray(0, nRow * ROW)); } }; MOVERS.push(o); return o;
  })();

  // ---- actors
  const actors = [], free = []; const byRow = new Array(cap).fill(null); let nRow = 0;
  class Actor {
    constructor() { this.on = false; this.reset(); }
    reset() {
      this.row = -1; this.vis = false; this.lodNow = 3; this.rate = 1; this.fresh = true; this.d = 0; this.px = 0;
      this.ch = 0; this.x = 0; this.y = -1e4; this.z = 0; this.gx = 0; this.gz = 0; this.yaw = 0; this.scale = 1; this.fat = 0; this.A = null; this.B = null; this.tA = 0; this.tB = 0; this.w = 0;
      this.look = 0; this.lookW = 0; this.pitch = 0; this.twist = 0; this.grip = null; this.prop = null; this.face = 0; this.hash = 0; this.top = null; this.bot = null; this.step = null; this.lod = undefined; this.maxRate = 8; this.mind = null;
    }
  }
  let dirty = true, frame = 0; const V = new THREE.Vector3(), order = [], fresh = [], stats = { shown: 0, posed: 0, tris: 0, draws: 0 };
  function claim() { const a = free.pop() || (actors.length < cap ? (actors.push(new Actor()), actors[actors.length - 1]) : null); if (!a) return null; a.reset(); a.on = true; dirty = true; return a; }
  function release(a) { if (!a || !a.on) return; a.on = false; a.vis = false; if (a.row >= 0) { byRow[a.row] = null; a.row = -1; } free.push(a); dirty = true; }

  function pose(a) {
    const c = chars[a.ch], o = a.row * ROW; evalPose(pal, o, a, rigs[c.skel]);
    const e = o + T_TOP * 4, b = o + T_BOT * 4, m = o + T_MIS * 4, t = a.top, u = a.bot;
    if (t) { pal[e] = t[0] / c.lt; pal[e + 1] = t[1] / c.lt; pal[e + 2] = t[2] / c.lt; pal[e + 3] = 1; } else pal[e + 3] = 0;
    if (u) { pal[b] = u[0] / c.lb; pal[b + 1] = u[1] / c.lb; pal[b + 2] = u[2] / c.lb; pal[b + 3] = 1; } else pal[b + 3] = 0;
    pal[m] = a.ch; pal[m + 1] = a.face; pal[m + 2] = a.fat; pal[m + 3] = a.hash; a.fresh = false;
  }

  const wide = 0.6;                                             // half the width of a person with their arms out
  // who is in view, how much detail they get, and how often they move
  function relist(cam) {
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, f = cam.getWorldDirection(V), fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = f.z / fl, hv = Math.tan(cam.fov * Math.PI / 360);
    const level = Math.abs(f.y) < 0.55, ha = Math.atan(hv * cam.aspect / Math.max(0.6, fl)) + 0.05, sa = Math.sin(ha), ca = Math.cos(ha);
    const pxK = Math.min(U.uDrawn.value.y, 1.5 * innerHeight) * 1.75 / (2 * hv); order.length = 0; fresh.length = 0;
    for (const a of actors) {
      if (!a.on) continue; const dx = a.x - cx, dz = a.z - cz, dy = a.y + 1 - cy, g = Math.hypot(dx, dz); a.d = Math.hypot(g, dy);
      const along = dx * fx + dz * fz, across = Math.abs(dx * fz - dz * fx);
      const vis = a.y > -9000 && (!level || a.d < 9 || across * ca - along * sa < wide + 0.4 + g * 0.02);
      if (vis) { order.push(a); if (!a.vis) a.fresh = true; } else if (a.row >= 0) { byRow[a.row] = null; a.row = -1; }
      a.vis = vis;
    }
    const n = order.length; let h = 0;
    for (const a of order) { if (a.row >= 0 && a.row < n) continue; while (byRow[h]) h++; if (a.row >= 0) { pal.copyWithin(h * ROW, a.row * ROW, a.row * ROW + ROW); if (moved) moved.was.copyWithin(h * ROW, a.row * ROW, a.row * ROW + ROW); byRow[a.row] = null; } a.row = h; byRow[h] = a; }
    nRow = n;
    for (const l of lists) l.n = l.half = 0; for (const p in props) props[p].n = props[p].half = 0; blob.n = 0; if (moved) moved.n = 0; stats.shown = n; stats.tris = 0; stats.draws = 0;
    for (const a of order) {
      const px = a.px = pxK * a.scale / Math.max(a.d, 0.5), th = (i) => T.px[i] * (a.lodNow <= i ? 0.93 : 1.04);
      const lod = a.lodNow = a.lod !== undefined ? a.lod : px > th(0) ? 0 : px > th(1) ? 1 : px > th(2) ? 2 : 3, l = listOf(a.ch, lod);
      a.rate = Math.min(a.maxRate, px > T.rate[0] ? 1 : px > T.rate[1] ? 2 : px > T.rate[2] ? 4 : 8);
      const reach = a.half = (shades.ball(0, a.x, a.y + 1, a.z, 1.2, 9, 1.5) ? 1 : 0) | (shades.ball(1, a.x, a.y + 1, a.z, 1.2, 9, 1.5) ? 2 : 0); l.half |= reach;   // (which halves of the shadow picture this person reaches)
      l.rows.array[l.n++] = a.row; if (moved && px > 34) moved.rows.array[moved.n++] = a.row; if (a.d < 48) blob.rows.array[blob.n++] = a.row;
      if (a.prop) { const p = props[a.prop.kind]; if (a.d < p.far) { p.rows.array[p.n++] = a.row; p.half |= reach; } }
    }
    const send = (l) => { l.geo.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) { l.rows.clearUpdateRanges(); l.rows.addUpdateRange(0, l.n); l.rows.needsUpdate = true; stats.tris += l.n * l.tris; stats.draws++; } };
    lists.forEach(send); for (const p in props) send(props[p]); send(blob); if (moved) { moved.geo.instanceCount = moved.n; moved.rows.needsUpdate = moved.n > 0; }
  }

  /** once per frame, after everyone has moved and before drawing. An actor's step(actor, clock) runs just before it is posed. */
  function update(clock, cam) {
    frame++; if (dirty || frame % 5 === 0) { dirty = false; relist(cam); }
    let n = 0; for (let r = 0; r < nRow; r++) { const a = byRow[r]; if (!a || !(a.fresh || (frame + r) % a.rate === 0)) continue; const first = a.fresh; if (a.step) a.step(a, clock); pose(a); if (first && moved) moved.was.set(pal.subarray(r * ROW, r * ROW + ROW), r * ROW); n++; }
    stats.posed = n; if (n) upload(nRow);
  }
  // where the grip of a hand is (as last posed); false when the person isn't in view
  function hand(a, S, out) {
    if (a.row < 0 || a.fresh) return false; const o = a.row * ROW + HAND[S] * 12, c = rigs[chars[a.ch].skel].grip[S].c;
    out.set(pal[o] * c[0] + pal[o + 1] * c[1] + pal[o + 2] * c[2] + pal[o + 3], pal[o + 4] * c[0] + pal[o + 5] * c[1] + pal[o + 6] * c[2] + pal[o + 7], pal[o + 8] * c[0] + pal[o + 9] * c[1] + pal[o + 10] * c[2] + pal[o + 11]); return true;
  }
  const moves = createMoves({ rigs, clip });
  return { pk, chars, rigs, clip, moves, props, actors, claim, release, update, hand, lists, group, stats, T, uniforms, pal, cap, charIndex: (id) => chars.findIndex((c) => c.id === id), dirty: () => { dirty = true; }, all: () => { for (const a of actors) a.fresh = true; } };
}
