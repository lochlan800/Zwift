import * as THREE from 'three';
import { patchMaterial, U } from '../world/shared.js';
import { readPack, readPerson, readClip, MORPH_SCALE } from './pack.js';
import { Rig, fitClip, evalPose, ROW, TEXELS } from './pose.js';
import { createMoves } from './moves.js';
import { createProps, signAtlas } from './props.js';

// =============================================================================================
// PEOPLE: photo-textured bodies with recorded movement (spectators, people on the pavements).
//   Bodies, pictures and movements: Microsoft Rocketbox avatar library, Copyright (c) 2020 Microsoft, MIT licence.
//   * one picture array holds every person's skin and clothes; one float picture ("palette") holds the pose of everyone on show,
//     a row each, so all copies of one person at one level of detail are a single draw call;
//   * the nearest people get a fresh pose every frame, the rest take turns (nobody can tell at that distance);
//   * four levels of detail per person share one set of vertices.
// =============================================================================================

const TIER = {
  low: { near: 26, slices: 8, px: [1e9, 190, 62], half: true, normals: false, shadowLod: -1 },
  medium: { near: 56, slices: 6, px: [1e9, 150, 50], half: true, normals: false, shadowLod: 2 },
  high: { near: 110, slices: 5, px: [330, 120, 40], half: false, normals: true, shadowLod: 2 },
};

const VERT_PARS = /* glsl */`
uniform highp sampler2D uPal;
attribute float aRow; attribute vec4 aBi; attribute vec4 aBw; attribute vec4 aMo;
flat varying vec4 vTopC; flat varying vec4 vBotC; flat varying vec4 vMis; varying vec2 vTUv;
#ifdef HUMAN_VCOL
uniform highp sampler2DArray uTile; varying vec4 vFarC;
#endif
vec4 hbPal(int x) { return texelFetch(uPal, ivec2(x, int(aRow + 0.5)), 0); }
void hbSkin(out vec4 r0, out vec4 r1, out vec4 r2) {
  r0 = vec4(0.0); r1 = vec4(0.0); r2 = vec4(0.0);
  float sw = 0.0; for (int i = 0; i < HUMAN_BONES; i++) sw += aBw[i];           // far away only the two strongest bones count
  for (int i = 0; i < HUMAN_BONES; i++) { float w = aBw[i] / sw; if (w > 0.0) { int k = int(aBi[i] + 0.5) * 3; r0 += w * hbPal(k); r1 += w * hbPal(k + 1); r2 += w * hbPal(k + 2); } }
}
`;
const VERT_NORMAL = /* glsl */`
vec4 hs0, hs1, hs2; hbSkin(hs0, hs1, hs2);
vec3 objectNormal = normalize(vec3(dot(hs0.xyz, normal), dot(hs1.xyz, normal), dot(hs2.xyz, normal)));
`;
const VERT_BEGIN = (own) => /* glsl */`
${own ? 'vec4 hs0, hs1, hs2; hbSkin(hs0, hs1, hs2);' : ''}
vMis = hbPal(${TEXELS - 1}); vTopC = hbPal(${TEXELS - 3}); vBotC = hbPal(${TEXELS - 2}); vTUv = uv;
vec4 hp = vec4(position + aMo.xyz * (MORPH_SCALE * vMis.y), 1.0);
vec3 transformed = vec3(dot(hs0, hp), dot(hs1, hp), dot(hs2, hp));
#ifdef HUMAN_VCOL
vFarC = textureLod(uTile, vec3(uv, vMis.x), HUMAN_VCOL);
#endif
${own ? 'if (uv.x > HAIR_X && uv.y > HAIR_Y) transformed = vec3(dot(hs0, vec4(0.0, 1.0, 0.0, 1.0)));' : ''}
`;
const FRAG_PARS = /* glsl */`
uniform highp sampler2DArray uTile;
#ifdef HUMAN_NORMALS
uniform highp sampler2DArray uNor;
#endif
flat varying vec4 vTopC; flat varying vec4 vBotC; flat varying vec4 vMis; varying vec2 vTUv;
#ifdef HUMAN_VCOL
varying vec4 vFarC;
#endif
uniform float uWet;
float hbHead;
`;
const FRAG_MAP = /* glsl */`
{
  #ifdef HUMAN_VCOL
  vec4 tx = vFarC;                                             // a few dots tall: one soft colour per corner instead of a picture that smears across the seams
  #else
  vec4 tx = texture(uTile, vec3(vTUv, vMis.x));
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
  const colD = new Uint8Array(W * H * 4 * NC), nw = tw / 2, nh = th / 2, norD = T.normals ? new Uint8Array(nw * nh * 2 * NC) : null;
  const read = async (b, w, h) => {
    const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' })), cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); if (bmp.close) bmp.close(); return g.getImageData(0, 0, w, h).data;
  };
  const hs = R.opacity[2], hx = R.opacity[0] / k, hy = R.opacity[1] / k, bw = R.body[2] / k;
  await Promise.all(chars.map(async (c, i) => {
    const [a, m, n] = await Promise.all([read(pk.cut(c.col), W, H), read(pk.cut(c.alpha), hs, hs * 2), norD ? read(pk.cut(c.nrm), nw, nh) : null]);
    let o = i * W * H * 4; for (let j = 0; j < a.length; j += 4, o += 4) { colD[o] = a[j]; colD[o + 1] = a[j + 1]; colD[o + 2] = a[j + 2]; colD[o + 3] = 128; }
    // small extra picture: top half = which cloth may be recoloured (stretched over the body part), bottom half = hair cut-out
    const at = (x, y) => m[(Math.min(hs - 1, y) * hs + Math.min(hs - 1, x)) * 4], base = i * W * H * 4 + 3;
    for (let y = 0; y < bw; y++) for (let x = 0; x < bw; x++) { const u = Math.max(0, (x + 0.5) / bw * hs - 0.5), v = Math.max(0, (y + 0.5) / bw * hs - 0.5), x0 = u | 0, y0 = v | 0, f = u - x0, g = v - y0; colD[base + (y * W + x) * 4] = (at(x0, y0) * (1 - f) + at(x0 + 1, y0) * f) * (1 - g) + (at(x0, y0 + 1) * (1 - f) + at(x0 + 1, y0 + 1) * f) * g; }
    for (let y = 0; y < hs / k; y++) for (let x = 0; x < hs / k; x++) { let s = 0; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) s += m[((hs + y * k + v) * hs + x * k + u) * 4]; colD[base + ((hy + y) * W + hx + x) * 4] = s / (k * k); }
    if (n) { let q = i * nw * nh * 2; for (let j = 0; j < n.length; j += 4, q += 2) { norD[q] = n[j]; norD[q + 1] = n[j + 1]; } }
  }));
  const arrTex = (d, w, h, fmt, srgb) => {
    const t = new THREE.DataArrayTexture(d, w, h, NC); t.format = fmt; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = cfg.tier === 'low' ? 1 : 4; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  };
  const uTile = { value: arrTex(colD, W, H, THREE.RGBAFormat, true) }, uNor = { value: norD ? arrTex(norD, nw, nh, THREE.RGFormat, false) : null };

  // ---- poses: one row of texels per person on show
  const pal = new Float32Array(cap * ROW), palTex = new THREE.DataTexture(pal, TEXELS, cap, THREE.RGBAFormat, THREE.FloatType);
  palTex.minFilter = palTex.magFilter = THREE.NearestFilter; palTex.generateMipmaps = false; palTex.needsUpdate = true;
  const uPal = { value: palTex }, uniforms = { uPal, uTile, uNor };
  const NEAR = Math.min(T.near, cap); let fullUpload = true, uploads = [];
  function upload() {                                      // three.js would send row by row; we send whole blocks
    if (fullUpload) { palTex.needsUpdate = true; renderer.initTexture(palTex); fullUpload = false; uploads.length = 0; return; }
    if (!uploads.length) return;
    const gl = renderer.getContext(), h = renderer.properties.get(palTex).__webglTexture, st = renderer.state; if (!h) { palTex.needsUpdate = true; return; }
    st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, h);
    for (const [p, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_SKIP_PIXELS, 0]]) st.pixelStorei(p, v);
    for (const [r, n] of uploads) st.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, TEXELS, n, gl.RGBA, gl.FLOAT, pal, r * ROW);
    uploads.length = 0;
  }

  // ---- materials
  const defs = { HAIR_X: (R.opacity[0] / tw).toFixed(5), HAIR_Y: (R.opacity[1] / th).toFixed(5), BODY_Y: (R.head[1] / th).toFixed(5), MORPH_SCALE: MORPH_SCALE.toFixed(4) };
  function material(lod) {
    const near = lod < 2, far = lod > 2;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: near ? THREE.DoubleSide : THREE.FrontSide });
    m.defines = { ...m.defines, ...defs, HUMAN_BONES: near ? 4 : 2, ...(near ? { HUMAN_HAIR: 1 } : {}), ...(near && T.normals ? { HUMAN_NORMALS: 1 } : {}), ...(far ? { HUMAN_VCOL: T.half ? '2.6' : '3.6' } : {}) };
    patchMaterial(m, {
      key: 'human' + lod + (T.normals ? 'N' : ''), uniforms, vertexPars: VERT_PARS, vertex: { beginnormal_vertex: VERT_NORMAL, begin_vertex: VERT_BEGIN(false) }, fragmentPars: FRAG_PARS,
      fragment: {
        map_fragment: FRAG_MAP,
        roughnessmap_fragment: 'float roughnessFactor = mix(mix(0.86, 0.56, hbHead), 0.42, uWet * 0.6);',
        ...(near && T.normals ? { normal_fragment_maps: /* glsl */`
        {
          vec3 q0 = dFdx(vViewPosition), q1 = dFdy(vViewPosition); vec2 st0 = dFdx(vTUv), st1 = dFdy(vTUv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0); vec3 tT = q1p * st0.x + q0p * st1.x, tB = q1p * st0.y + q0p * st1.y;
          float dt = max(dot(tT, tT), dot(tB, tB)); float sc = dt == 0.0 ? 0.0 : inversesqrt(dt) * faceDirection;
          vec2 nm = texture(uNor, vec3(vTUv, vMis.x)).rg * 2.0 - 1.0; nm *= vTUv.x > HAIR_X && vTUv.y > HAIR_Y ? 0.0 : 1.0;
          normal = normalize(normal * sqrt(max(0.0, 1.0 - dot(nm, nm))) + tT * (nm.x * sc) + tB * (nm.y * sc));
        }` } : {}),
      },
    });
    return m;
  }
  const mNear = material(0), mats = [mNear, mNear, material(2), material(3)];
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.defines = { ...depth.defines, ...defs, HUMAN_BONES: 2 };
  depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <begin_vertex>', VERT_BEGIN(true)); };
  depth.customProgramCacheKey = () => 'human-depth';

  // ---- meshes: [person][level]
  const group = new THREE.Group(); group.name = 'humans'; scene.add(group);
  const lists = chars.map((c, i) => {
    const g = readPerson(pk, c), at = {
      position: new THREE.BufferAttribute(g.position, 3), normal: new THREE.BufferAttribute(g.normal, 4, true), uv: new THREE.BufferAttribute(g.uv, 2, true),
      aBi: new THREE.BufferAttribute(g.bi, 4), aBw: new THREE.BufferAttribute(g.bw, 4, true), aMo: new THREE.BufferAttribute(g.morph, 4, true),
    };
    return g.lists.map((l, lod) => {
      const geo = new THREE.InstancedBufferGeometry(); for (const a in at) geo.setAttribute(a, at[a]);
      const ix = new Uint16Array(l.solid.length + l.hair.length); ix.set(l.solid); ix.set(l.hair, l.solid.length); geo.setIndex(new THREE.BufferAttribute(ix, 1));
      const rows = new THREE.InstancedBufferAttribute(new Uint16Array(cap), 1); rows.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aRow', rows); geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, mats[lod]); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = lod <= T.shadowLod; mesh.customDepthMaterial = depth; mesh.visible = false; mesh.name = `human-${c.id}-${lod}`;
      mesh.matrixAutoUpdate = false; group.add(mesh); void i; return { mesh, geo, rows, n: 0, tris: ix.length / 3 };
    });
  });

  const props = createProps({ group, uniforms, cap, atlas: signAtlas(rnd, place), shadows: T.shadowLod >= 0 });

  // ---- actors
  const actors = [], free = []; const byRow = new Array(cap).fill(null);
  class Actor {
    constructor() { this.on = false; this.row = -1; this.reset(); }
    reset() {
      this.ch = 0; this.x = 0; this.y = -1e4; this.z = 0; this.yaw = 0; this.scale = 1; this.A = null; this.B = null; this.tA = 0; this.tB = 0; this.w = 0;
      this.look = 0; this.lookW = 0; this.pitch = 0; this.twist = 0; this.grip = null; this.prop = null; this.face = 0; this.hash = 0; this.top = null; this.bot = null; this.step = null; this.fresh = true; this.d = 0;
    }
  }
  function claim() { const a = free.pop() || (actors.length < cap ? (actors.push(new Actor()), actors[actors.length - 1]) : null); if (!a) return null; a.reset(); a.on = true; dirty = true; return a; }
  function release(a) { if (!a || !a.on) return; a.on = false; if (a.row >= 0) { byRow[a.row] = null; a.row = -1; } free.push(a); dirty = true; }

  function pose(a) {
    const c = chars[a.ch], o = a.row * ROW; evalPose(pal, o, a, rigs[c.skel]);
    const e = o + (TEXELS - 3) * 4, t = a.top, b = a.bot;
    if (t) { pal[e] = t[0] / c.lt; pal[e + 1] = t[1] / c.lt; pal[e + 2] = t[2] / c.lt; pal[e + 3] = 1; } else pal[e + 3] = 0;
    if (b) { pal[e + 4] = b[0] / c.lb; pal[e + 5] = b[1] / c.lb; pal[e + 6] = b[2] / c.lb; pal[e + 7] = 1; } else pal[e + 7] = 0;
    pal[e + 8] = a.ch; pal[e + 9] = a.face; pal[e + 10] = 0; pal[e + 11] = a.hash; a.fresh = false;
  }

  let dirty = true, frame = 0, slice = 0; const order = [], V = new THREE.Vector3(), stats = { shown: 0, posed: 0, tris: 0, draws: 0 };
  // who is near (posed every frame) and who takes turns; which level of detail everyone gets
  function relist(cam) {
    order.length = 0; const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    for (const a of actors) if (a.on) { a.d = Math.hypot(a.x - cx, a.y + 1 - cy, a.z - cz); order.push(a); }
    order.sort((p, q) => p.d - q.d);
    const moved = [];
    for (let i = 0; i < order.length; i++) { const a = order[i], inNear = a.row >= 0 && a.row < NEAR; if (a.row < 0 || (i < NEAR) !== inNear) moved.push(a); }
    if (moved.length) {
      const keep = moved.map((a) => { const r = a.row; if (r >= 0) { byRow[r] = null; return pal.slice(r * ROW, r * ROW + ROW); } return null; });
      let n = 0, f = NEAR; const near = new Set(order.slice(0, NEAR));
      moved.forEach((a, i) => {
        if (near.has(a)) { while (n < NEAR && byRow[n]) n++; a.row = n; } else { while (f < cap && byRow[f]) f++; a.row = f; }
        byRow[a.row] = a; if (keep[i]) pal.set(keep[i], a.row * ROW); else a.fresh = true;
      });
      fullUpload = true;
    }
    for (const c of lists) for (const l of c) l.n = 0;
    for (const k in props) props[k].n = 0;
    const f = cam.getWorldDirection(V), fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = f.z / fl, flat = Math.abs(f.y) < 0.6, hv = Math.tan(cam.fov * Math.PI / 360), ha = Math.atan(hv * cam.aspect) + 0.25, ca = Math.cos(ha);
    const pxK = renderer.domElement.height / renderer.getPixelRatio() * Math.min(renderer.getPixelRatio(), 1.5) * 1.75 / (2 * hv); stats.shown = 0; stats.tris = 0; stats.draws = 0;
    for (const a of order) {
      const dx = a.x - cx, dz = a.z - cz; if (flat && a.d > 11 && dx * fx + dz * fz < Math.hypot(dx, dz) * ca) continue;
      const px = pxK * a.scale / Math.max(a.d, 0.5), lod = a.lod !== undefined ? a.lod : px > T.px[0] ? 0 : px > T.px[1] ? 1 : px > T.px[2] ? 2 : 3, l = lists[a.ch][lod];
      l.rows.array[l.n++] = a.row; stats.shown++;
      if (a.prop) { const p = props[a.prop.kind]; if (a.d < p.far) p.rows.array[p.n++] = a.row; }
    }
    const send = (l) => { l.geo.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) { l.rows.clearUpdateRanges(); l.rows.addUpdateRange(0, l.n); l.rows.needsUpdate = true; stats.tris += l.n * l.tris; stats.draws++; } };
    for (const c of lists) for (const l of c) send(l);
    for (const k in props) send(props[k]);
  }

  /** once per frame, after everyone has moved and before drawing. onPose(actor, seconds since its last pose) may set its fields */
  function update(clock, cam, onPose = null) {
    frame++; if (dirty || frame % 5 === 0) { dirty = false; relist(cam); }
    let n = 0; const run = (a) => { if (a.step) a.step(a, clock); if (onPose) onPose(a, clock); pose(a); n++; };
    let hi = 0; for (let r = 0; r < NEAR; r++) { const a = byRow[r]; if (a) { run(a); hi = r + 1; } }
    if (hi) uploads.push([0, hi]);
    slice = (slice + 1) % T.slices; const L = cap - NEAR, s0 = NEAR + Math.floor(L * slice / T.slices), s1 = NEAR + Math.floor(L * (slice + 1) / T.slices); let any = false;
    for (let r = NEAR; r < cap; r++) { const a = byRow[r]; if (!a) continue; if ((r >= s0 && r < s1)) { run(a); any = true; } else if (a.fresh) { run(a); fullUpload = true; } }
    if (any && s1 > s0) uploads.push([s0, s1 - s0]);
    stats.posed = n; upload();
  }
  const moves = createMoves({ rigs, clip });
  return { pk, chars, rigs, clip, moves, props, actors, claim, release, update, lists, group, stats, T, uniforms, pal, charIndex: (id) => chars.findIndex((c) => c.id === id), dirty: () => { dirty = true; } };
}
