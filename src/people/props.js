import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial, U, OCC_GLSL, STAND_GLSL } from '../world/shared.js';
import { T_MIS, PROP } from './pose.js';
import { shades } from '../render/shades.js';

// Things people hold. Each kind is one instanced draw; its place comes from the same pose picture as the bodies (matrix 28 of the row).
// Held in one hand: x = along the fingers, y = towards the thumb (a stick goes through the fist along y), z = out of the palm.
// Held in two hands: x = from the right hand to the left, y = along the thumbs, z = away from the person.

const FONT = '"Marker Felt","Chalkboard SE","Segoe Print","Bradley Hand","Comic Sans MS",cursive,sans-serif';
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// flags people bring to a bike race in Yorkshire, drawn on a 1.54 x 1 sheet (hoist on the left)
const bars = (cols, across) => (g) => cols.forEach((c, i) => { const n = cols.length; g.fillStyle = c; if (across) g.fillRect(0, i / n, 1.54, 1 / n + 0.01); else g.fillRect(i * 1.54 / n, 0, 1.54 / n + 0.01, 1); });
const line = (g, col, w, pts) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (const [a, b, c, d] of pts) { g.moveTo(a, b); g.lineTo(c, d); } g.stroke(); };
const FLAGS = [
  (g) => {                                                                  // the white rose of Yorkshire
    g.fillStyle = '#1657a8'; g.fillRect(0, 0, 1.54, 1); g.translate(0.77, 0.5);
    for (let k = 0; k < 5; k++) { g.save(); g.rotate(k * Math.PI * 0.4 + Math.PI * 0.2); g.fillStyle = '#2f7a3d'; g.beginPath(); g.moveTo(-0.05, -0.22); g.lineTo(0, -0.39); g.lineTo(0.05, -0.22); g.fill(); g.restore(); }
    for (let k = 0; k < 5; k++) { g.save(); g.rotate(k * Math.PI * 0.4); g.fillStyle = '#f6f5f0'; g.strokeStyle = '#b9bcc4'; g.lineWidth = 0.012; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-0.30, -0.14, -0.20, -0.40, 0, -0.33); g.bezierCurveTo(0.20, -0.40, 0.30, -0.14, 0, 0); g.fill(); g.stroke(); g.restore(); }
    g.fillStyle = '#e3b52f'; g.beginPath(); g.arc(0, 0, 0.075, 0, 7); g.fill();
  },
  (g) => {                                                                  // the Union flag
    g.fillStyle = '#17316b'; g.fillRect(0, 0, 1.54, 1); line(g, '#f4f3ee', 0.2, [[0, 0, 1.54, 1], [0, 1, 1.54, 0]]); line(g, '#c02033', 0.07, [[0, 0, 1.54, 1], [0, 1, 1.54, 0]]);
    line(g, '#f4f3ee', 0.33, [[0.77, 0, 0.77, 1], [0, 0.5, 1.54, 0.5]]); line(g, '#c02033', 0.2, [[0.77, 0, 0.77, 1], [0, 0.5, 1.54, 0.5]]);
  },
  bars(['#20419a', '#f4f3ee', '#cf2e3a'], false), bars(['#17181a', '#ecc33a', '#c9283a'], false),
];

export function signAtlas(rnd, place) {
  const T = [['GO ON LAD!', '#c9a26b', '#16181c'], ['PAIN NOW\nPIE LATER', '#f4f1e8', '#16181c'], ['DIG IN!', '#ffe14a', '#1d1f24'], ['UP UP UP!', '#f4f1e8', '#b3202a'],
    [place ? `${place.toUpperCase()}\n♥` : 'GO GO GO!', '#c9a26b', '#8f1d24'], ['LOOKING\nSTRONG!', '#f7f7f2', '#1b4fa0'], ['PEDAL!', '#f4a6bd', '#1d1f24'], ['ONE MORE HILL\n(SORRY)', '#c9a26b', '#1d1f24']];
  const c = canvas(1024, 1280), g = c.getContext('2d');                       // eight signs, and a row of four flags underneath
  T.forEach(([txt, bg, ink], i) => {
    const x0 = (i % 2) * 512, y0 = Math.floor(i / 2) * 256, W = 512, H = 256; g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip(); g.fillStyle = bg; g.fillRect(x0, y0, W, H);
    for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.02 + rnd() * 0.035})`; g.fillRect(x0 + rnd() * W, y0 + rnd() * H, 10 + rnd() * 90, 1); }   // card fibres
    g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + W * (0.3 + rnd() * 0.4), y0); g.lineTo(x0 + W * (0.3 + rnd() * 0.4), y0 + H); g.stroke();                       // fold
    const L = txt.split('\n'); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = L.length > 1 ? 104 : 150; g.font = `bold ${s}px ${FONT}`;
    while (Math.max(...L.map((l) => g.measureText(l).width)) > 440 && s > 30) { s -= 4; g.font = `bold ${s}px ${FONT}`; }
    L.forEach((l, k) => { g.save(); g.translate(x0 + W / 2, y0 + H / 2 + (k - (L.length - 1) / 2) * s * 1.02 + 4); g.rotate((rnd() - 0.5) * 0.07); g.strokeStyle = ink; g.lineWidth = s * 0.05; g.lineJoin = 'round'; g.strokeText(l, 0, 0); g.fillText(l, 0, 0); g.restore(); });
    g.restore();
  });
  FLAGS.forEach((draw, i) => { g.save(); g.beginPath(); g.rect(i * 256, 1024, 256, 256); g.clip(); g.translate(i * 256, 1024); g.scale(256 / 1.54, 256); draw(g); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return sent(t);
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
  bag: () => {                                                 // hangs from the fingers (x)
    const t = (g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = (p.getX(i) - 0.12) / 0.36; p.setZ(i, p.getZ(i) * (0.35 + 1.0 * Math.min(1, k * 1.6))); p.setY(i, p.getY(i) * (0.94 + 0.10 * k)); } g.computeVertexNormals(); return g; };
    const strap = (z) => new THREE.TorusGeometry(0.075, 0.006, 4, 9, Math.PI).rotateZ(Math.PI / 2).scale(1.5, 1, 1).translate(0.12, 0, z);
    return mergeGeometries([paint(t(new THREE.BoxGeometry(0.36, 0.33, 0.13, 3, 2, 2).translate(0.30, 0, 0)), '#ffffff', 1), paint(strap(0.02), '#ffffff', 1), paint(strap(-0.02), '#ffffff', 1)]);
  },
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
vec4 pm0 = hbPal(${PROP * 3}), pm1 = hbPal(${PROP * 3 + 1}), pm2 = hbPal(${PROP * 3 + 2}), pk = hbPal(${T_MIS});
vec3 pp = position;
float limp = 0.0;                                                          // a flag held still hangs from its stick; waved, it streams out
if (aCol.w > 2.5) { float u = position.x; limp = smoothstep(0.86, 0.62, pm1.y / length(vec3(pm0.y, pm1.y, pm2.y))); pp.z += (sin(uTime * 9.0 + pk.w * 40.0 - u * 13.0) * 0.055 + sin(uTime * 5.3 + pk.w * 17.0 - u * 7.0) * 0.03) * u / 0.4 * (1.0 - 0.8 * limp) + limp * 0.032 * sin(u * 46.0 + pk.w * 9.0) * min(1.0, u * 9.0); pp.y -= u * u * 0.22; pp.x *= 1.0 - 0.66 * limp; }
vec3 transformed = vec3(dot(pm0, vec4(pp, 1.0)), dot(pm1, vec4(pp, 1.0)), dot(pm2, vec4(pp, 1.0))); transformed.y -= limp * position.x * 0.62;
`;
  const NORMAL = /* glsl */`
vec3 objectNormal = normalize(vec3(dot(hbPal(${PROP * 3}).xyz, normal), dot(hbPal(${PROP * 3 + 1}).xyz, normal), dot(hbPal(${PROP * 3 + 2}).xyz, normal)));
`;
  const COLOUR = /* glsl */`
{ float h = pk.w; vec3 pc = 0.5 + 0.5 * cos(6.2832 * (h * 7.0 + vec3(0.0, 0.33, 0.67))); pc = mix(vec3(dot(pc, vec3(0.333))), pc, 0.75) * (0.15 + 0.6 * fract(h * 31.0));
  vPT = aCol.w; float cell = floor(fract(h * 53.0) * 7.999); vPU = vec2((mod(cell, 2.0) + uv.x) * 0.5, 1.0 - (floor(cell / 2.0) + 1.0 - uv.y) * 0.2);
  if (aCol.w > 2.5) { float w = fract(h * 11.0), k = w < 0.52 ? 0.0 : w < 0.72 ? 1.0 : w < 0.86 ? 2.0 : 3.0; vPU = vec2((k + 0.012 + 0.976 * clamp((position.x - 0.005) / 0.4, 0.0, 1.0)) * 0.25, (0.012 + 0.976 * uv.y) * 0.2); vPC = vec3(1.0); }
  else vPC = aCol.w > 0.5 && aCol.w < 1.5 ? pc : aCol.rgb; }
`;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  patchMaterial(mat, { key: 'people-props', uniforms: { uPal: uniforms.uPal, uSigns: { value: atlas } }, vertexPars: `${PARS} ${OCC_GLSL} ${STAND_GLSL} varying float vGone;`, vertex: { beginnormal_vertex: NORMAL, begin_vertex: BEGIN + COLOUR + '{ vec4 hw = vec4(0.0, 1.0, 0.0, 1.0); vGone = standFade(vec3(dot(hbPal(0), hw), dot(hbPal(1), hw), dot(hbPal(2), hw))); }\n' },
    fragmentPars: `${OCC_GLSL} uniform sampler2D uSigns; varying vec3 vPC; varying vec2 vPU; flat varying float vPT; varying float vGone;`, fragment: { opaque_fragment: '$\n gl_FragColor.a = 0.6;', map_fragment: 'if (ign(gl_FragCoord.xy) > vGone) discard;\n diffuseColor.rgb = vPT > 1.5 ? texture2D(uSigns, vPU).rgb : vPC;' } });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uPal: uniforms.uPal, uTime: U.uTime }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PARS.replace('varying vec3 vPC; varying vec2 vPU; flat varying float vPT;', '')).replace('#include <begin_vertex>', BEGIN); };
  depth.customProgramCacheKey = () => 'people-props-depth';
  const out = {};
  for (const k of PROP_KINDS) {
    const src = MAKE[k](), geo = new THREE.InstancedBufferGeometry(); for (const a in src.attributes) geo.setAttribute(a, src.attributes[a]);
    const rows = new THREE.InstancedBufferAttribute(new Uint16Array(cap), 1); rows.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aRow', rows); geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = shadows; mesh.customDepthMaterial = depth; mesh.visible = false; mesh.matrixAutoUpdate = false; mesh.name = 'prop-' + k; group.add(mesh);
    const l = out[k] = { mesh, geo, rows, n: 0, half: 0, tris: src.attributes.position.count / 3, far: k === 'phone' || k === 'cup' || k === 'bell' ? 45 : k === 'bag' ? 90 : 400 }; if (shadows) shades.only(mesh, (half) => l.half >> half & 1);
  }
  return out;
}
