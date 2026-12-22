import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial, U } from '../world/shared.js';
import { TEXELS, PROP } from './pose.js';

// Things people hold. Each kind is one instanced draw; its place comes from the same pose picture as the bodies (matrix 28 of the row).
// Held in one hand: x = along the fingers, y = towards the thumb (a stick goes through the fist along y), z = out of the palm.
// Held in two hands: x = from the right hand to the left, y = along the thumbs, z = away from the person.

const FONT = '"Marker Felt","Chalkboard SE","Segoe Print","Bradley Hand","Comic Sans MS",cursive,sans-serif';
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export function signAtlas(rnd, place) {
  const T = [['GO ON LAD!', '#c9a26b', '#16181c'], ['PAIN NOW\nPIE LATER', '#f4f1e8', '#16181c'], ['DIG IN!', '#ffe14a', '#1d1f24'], ['UP UP UP!', '#f4f1e8', '#b3202a'],
    [place ? `${place.toUpperCase()}\n♥` : 'GO GO GO!', '#c9a26b', '#8f1d24'], ['LOOKING\nSTRONG!', '#f7f7f2', '#1b4fa0'], ['PEDAL!', '#f4a6bd', '#1d1f24'], ['ONE MORE HILL\n(SORRY)', '#c9a26b', '#1d1f24']];
  const c = canvas(1024, 1024), g = c.getContext('2d');
  T.forEach(([txt, bg, ink], i) => {
    const x0 = (i % 2) * 512, y0 = Math.floor(i / 2) * 256, W = 512, H = 256; g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip(); g.fillStyle = bg; g.fillRect(x0, y0, W, H);
    for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.02 + rnd() * 0.035})`; g.fillRect(x0 + rnd() * W, y0 + rnd() * H, 10 + rnd() * 90, 1); }   // card fibres
    g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + W * (0.3 + rnd() * 0.4), y0); g.lineTo(x0 + W * (0.3 + rnd() * 0.4), y0 + H); g.stroke();                       // fold
    const L = txt.split('\n'); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = L.length > 1 ? 104 : 150; g.font = `bold ${s}px ${FONT}`;
    while (Math.max(...L.map((l) => g.measureText(l).width)) > 440 && s > 30) { s -= 4; g.font = `bold ${s}px ${FONT}`; }
    L.forEach((l, k) => { g.save(); g.translate(x0 + W / 2, y0 + H / 2 + (k - (L.length - 1) / 2) * s * 1.02 + 4); g.rotate((rnd() - 0.5) * 0.07); g.strokeStyle = ink; g.lineWidth = s * 0.05; g.lineJoin = 'round'; g.strokeText(l, 0, 0); g.fillText(l, 0, 0); g.restore(); });
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const paint = (geo, col, tint = 0, ex = {}) => {   // tint 1: takes the person's own prop colour; 2: picture from the sign atlas; 3: moves in the wind
  const n = geo.attributes.position.count, c = new THREE.Color(col), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = c.r; a[i * 4 + 1] = c.g; a[i * 4 + 2] = c.b; a[i * 4 + 3] = tint; }
  const g = geo.index ? geo.toNonIndexed() : geo, m = g.attributes.position.count, b = new Float32Array(m * 4); for (let i = 0; i < m; i++) b.set([c.r, c.g, c.b, tint], i * 4);
  void a; void ex; g.setAttribute('aCol', new THREE.BufferAttribute(b, 4)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aCol'].includes(k)) g.deleteAttribute(k); return g;
};
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0, r1, h, seg, x = 0, y = 0, z = 0, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).translate(x, y, z);

const MAKE = {
  sign: () => mergeGeometries([paint(new THREE.PlaneGeometry(0.62, 0.40).translate(0, 0.05, 0.004), '#ffffff', 2), paint(new THREE.PlaneGeometry(0.62, 0.40).rotateY(Math.PI).translate(0, 0.05, -0.004), '#b28d58')]),
  phone: () => mergeGeometries([paint(box(0.076, 0.156, 0.009, 0, 0, 0), '#15171a'), paint(new THREE.PlaneGeometry(0.068, 0.146).rotateY(Math.PI).translate(0, 0, -0.0052), '#5f7f95'), paint(box(0.026, 0.03, 0.003, 0.018, 0.055, 0.006), '#2b2e33')]),
  bell: () => mergeGeometries([paint(cyl(0.011, 0.011, 0.11, 7, 0, 0.0, 0), '#3a2a1c'), paint(cyl(0.028, 0.055, 0.095, 10, 0, -0.105, 0), '#b58a3a'), paint(cyl(0.03, 0.03, 0.012, 10, 0, -0.054, 0), '#8f6c2c')]),
  flag: () => mergeGeometries([paint(cyl(0.006, 0.006, 0.62, 5, 0, 0.24, 0), '#d8d2c4'), paint(new THREE.PlaneGeometry(0.40, 0.26, 8, 1).translate(0.205, 0.41, 0), '#ffffff', 3), paint(new THREE.PlaneGeometry(0.40, 0.26, 8, 1).rotateY(Math.PI).translate(0.205, 0.41, -0.002), '#ffffff', 3)]),
  cup: () => mergeGeometries([paint(cyl(0.041, 0.030, 0.115, 12, 0, 0.012, 0), '#e9e4da', 0), paint(cyl(0.043, 0.043, 0.010, 12, 0, 0.073, 0), '#2a2422'), paint(cyl(0.0405, 0.0345, 0.052, 12, 0, 0.012, 0, true).scale(1.03, 1, 1.03), '#7a5a3c', 1)]),
  umbrella: () => {
    const R = 0.56, N = 8, rows = 3, pos = [], idx = [], nrm = [], H = 0.92;
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= N * 2; i++) { const t = r / rows, a = i / (N * 2) * Math.PI * 2, rib = i % 2 ? 0.93 : 1, rad = R * t * (t > 0.3 ? 1 - (1 - rib) * t : 1), y = H - 0.20 * t * t - (i % 2 ? -0.012 * t : 0.012 * t); pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad); const n = new THREE.Vector3(Math.cos(a) * 0.55 * t, 1, Math.sin(a) * 0.55 * t).normalize(); nrm.push(n.x, n.y, n.z); }
    const w = N * 2 + 1; for (let r = 0; r < rows; r++) for (let i = 0; i < N * 2; i++) { const a = r * w + i; if (r) idx.push(a, a + 1, a + w); idx.push(a + 1, a + w + 1, a + w); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
    return mergeGeometries([paint(g, '#ffffff', 1), paint(cyl(0.007, 0.007, 1.0, 5, 0, 0.43, 0), '#777a7d'), paint(cyl(0.013, 0.013, 0.14, 7, 0, -0.03, 0), '#1c1c1e')]);
  },
};
export const PROP_KINDS = Object.keys(MAKE);

export function createProps({ group, uniforms, cap, atlas, shadows }) {
  const PARS = /* glsl */`
uniform highp sampler2D uPal; uniform float uTime; attribute float aRow; attribute vec4 aCol; varying vec3 vPC; varying vec2 vPU; flat varying float vPT;
vec4 hbPal(int x) { return texelFetch(uPal, ivec2(x, int(aRow + 0.5)), 0); }
`;
  const BEGIN = /* glsl */`
vec4 pm0 = hbPal(${PROP * 3}), pm1 = hbPal(${PROP * 3 + 1}), pm2 = hbPal(${PROP * 3 + 2}), pk = hbPal(${TEXELS - 1});
vec3 pp = position;
if (aCol.w > 2.5) { float u = position.x; pp.z += sin(uTime * 9.0 + pk.w * 40.0 - u * 13.0) * 0.055 * u / 0.4 + sin(uTime * 5.3 + pk.w * 17.0 - u * 7.0) * 0.03 * u / 0.4; pp.y -= u * u * 0.22; }
vec3 transformed = vec3(dot(pm0, vec4(pp, 1.0)), dot(pm1, vec4(pp, 1.0)), dot(pm2, vec4(pp, 1.0)));
`;
  const NORMAL = /* glsl */`
vec3 objectNormal = normalize(vec3(dot(hbPal(${PROP * 3}).xyz, normal), dot(hbPal(${PROP * 3 + 1}).xyz, normal), dot(hbPal(${PROP * 3 + 2}).xyz, normal)));
`;
  const COLOUR = /* glsl */`
{ float h = pk.w; vec3 pc = 0.5 + 0.5 * cos(6.2832 * (h * 7.0 + vec3(0.0, 0.33, 0.67))); pc = mix(vec3(dot(pc, vec3(0.333))), pc, 0.75) * (0.15 + 0.6 * fract(h * 31.0));
  vPT = aCol.w; float cell = floor(fract(h * 53.0) * 7.999); vPU = vec2((mod(cell, 2.0) + uv.x) * 0.5, 1.0 - (floor(cell / 2.0) + 1.0 - uv.y) * 0.25);
  if (aCol.w > 2.5) { vPC = fract(h * 11.0) < 0.6 ? (uv.y > 0.66 ? vec3(0.02, 0.09, 0.42) : uv.y > 0.33 ? vec3(0.78) : vec3(0.02, 0.09, 0.42)) : (uv.x < 0.5 ? vec3(0.62, 0.02, 0.03) : vec3(0.78, 0.55, 0.02)); }
  else vPC = aCol.w > 0.5 && aCol.w < 1.5 ? pc : aCol.rgb; }
`;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  patchMaterial(mat, { key: 'people-props', uniforms: { uPal: uniforms.uPal, uSigns: { value: atlas } }, vertexPars: PARS, vertex: { beginnormal_vertex: NORMAL, begin_vertex: BEGIN + COLOUR },
    fragmentPars: 'uniform sampler2D uSigns; varying vec3 vPC; varying vec2 vPU; flat varying float vPT;', fragment: { map_fragment: 'diffuseColor.rgb = vPT > 1.5 && vPT < 2.5 ? texture2D(uSigns, vPU).rgb : vPC;' } });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uPal: uniforms.uPal, uTime: U.uTime }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PARS.replace('varying vec3 vPC; varying vec2 vPU; flat varying float vPT;', '')).replace('#include <begin_vertex>', BEGIN); };
  depth.customProgramCacheKey = () => 'people-props-depth';
  const out = {};
  for (const k of PROP_KINDS) {
    const src = MAKE[k](), geo = new THREE.InstancedBufferGeometry(); for (const a in src.attributes) geo.setAttribute(a, src.attributes[a]);
    const rows = new THREE.InstancedBufferAttribute(new Uint16Array(cap), 1); rows.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aRow', rows); geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = shadows; mesh.customDepthMaterial = depth; mesh.visible = false; mesh.matrixAutoUpdate = false; mesh.name = 'prop-' + k; group.add(mesh);
    out[k] = { mesh, geo, rows, n: 0, tris: src.attributes.position.count / 3, far: k === 'phone' || k === 'cup' || k === 'bell' ? 45 : 400 };
  }
  return out;
}
