import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial, OCC_GLSL } from './shared.js';

// ---------------------------------------------------------------------------------------------
// Bar Biccari, High Street / Highfield Road, Horbury: a late-Victorian former bank. Red-brown brick with honey
// sandstone dressings, a stone centre bay with red double doors, a round clock window, round-arched ground-floor
// windows, paired first-floor sashes, a heavy cornice and parapet, hipped slate roof and a clock tower with an
// open arched lantern and stone dome. Modelled from the footprint in the map data, proportions from photos.
// Local frame: x along the High Street front (0..W), y up, z inwards (front face z = 0, outside is -z).
// ---------------------------------------------------------------------------------------------

const OCC_FRAG = { alphatest_fragment: '$\n if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;' };

// world-space masonry: brick (running bond), ashlar sandstone, slate. Horizontal coordinate follows the facade axis.
function masonryMat(kind, uAxis) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: kind === 2 ? 0.55 : 0.88, metalness: 0 });
  return patchMaterial(mat, {
    key: 'bb-' + kind, uniforms: { uFacU: { value: uAxis } },
    fragmentPars: OCC_GLSL + 'uniform sampler2D uNoise; uniform vec2 uFacU; vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); } float hh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    fragment: {
      ...OCC_FRAG,
      color_fragment: `$
      {
        vec3 w = vAerialWorld;
        vec3 Nw = normalize(cross(dFdx(w), dFdy(w)));
        vec2 perp = vec2(-uFacU.y, uFacU.x);
        vec2 tg = length(Nw.xz) > 0.2 ? normalize(vec2(-Nw.z, Nw.x)) : uFacU; float h = dot(w.xz, tg);
        float v = w.y;
        if (abs(Nw.y) > 0.75 && ${kind} != 2) { h = dot(w.xz, uFacU); v = dot(w.xz, perp); }
        vec4 n = texture2D(uNoise, (w.xz + w.y) / 3.1), m = texture2D(uNoise, (w.xz - w.y) / 0.4);
        vec3 c;
        ${kind === 0 ? `
        // brick: 215 x 65 mm + 10 mm joints, deep red-brown with some dark and orange headers
        vec2 st = vec2(h / 0.225, v / 0.075);
        float row = floor(st.y);
        st.x += fract(row * 0.5);
        vec2 f = fract(st), id = floor(st);
        vec2 fw = fwidth(st);
        float j = smoothstep(0.0, 0.06 + fw.x, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.14 + fw.y, min(f.y, 1.0 - f.y));
        float r1 = hh(id), r2 = hh(id + 7.3);
        vec3 b = mix(vec3(0.40, 0.16, 0.11), vec3(0.52, 0.23, 0.15), r1);
        b = mix(b, vec3(0.27, 0.11, 0.08), step(0.82, r2) * 0.8);
        b = mix(b, vec3(0.58, 0.30, 0.18), step(0.93, r1) * 0.6);
        b *= 0.85 + 0.3 * m.b;
        vec3 mortar = vec3(0.50, 0.47, 0.42) * (0.8 + 0.3 * m.g);
        c = mix(mortar, b, j);
        c *= mix(1.0, 0.7, smoothstep(0.55, 0.85, n.g));                       // weathering / soot
        wB = j;` : kind === 1 ? `
        // ashlar sandstone: honey blocks, fine joints, soot under projections
        vec2 st = vec2(h / 0.5, v / 0.27);
        float row = floor(st.y);
        st.x += fract(row * 0.618);
        vec2 f = fract(st), id = floor(st);
        vec2 fw = fwidth(st);
        float j = smoothstep(0.0, 0.025 + fw.x, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.05 + fw.y, min(f.y, 1.0 - f.y));
        float r1 = hh(id);
        vec3 b = mix(vec3(0.72, 0.60, 0.42), vec3(0.80, 0.69, 0.51), r1);
        b = mix(b, vec3(0.55, 0.48, 0.38), smoothstep(0.4, 0.9, hh(id + 3.1)) * 0.4);
        float soot = smoothstep(0.5, 0.85, n.r * 0.8 + m.r * 0.35);
        b = mix(b, vec3(0.36, 0.31, 0.24), soot * 0.3);
        b *= 0.88 + 0.22 * m.b;
        c = b * mix(0.72, 1.0, j);
        wB = j * 0.6 + m.b * 0.2;` : `
        // Welsh slate: dark blue-grey courses with a little variation and moss low down
        vec2 st = vec2(h / 0.3, v / 0.13);
        float row = floor(st.y);
        st.x += fract(row * 0.5);
        vec2 f = fract(st), id = floor(st);
        float j = smoothstep(0.0, 0.05, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.12, f.y);
        float r1 = hh(id);
        vec3 b = mix(vec3(0.17, 0.18, 0.20), vec3(0.25, 0.26, 0.28), r1) * (0.9 + 0.2 * m.b);
        b = mix(b, vec3(0.22, 0.24, 0.16), smoothstep(0.7, 0.95, n.g) * 0.4);
        c = b * mix(0.55, 1.0, j);
        wB = j;`}
        diffuseColor.rgb = lin3(c);
      }`,
      normal_fragment_begin: `$
      {
        vec3 Nw2 = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        vec3 dpx = dFdx(vAerialWorld), dpy = dFdy(vAerialWorld);
        float bx = dFdx(wB), by = dFdy(wB);
        vec3 r1 = cross(dpy, Nw2), r2 = cross(Nw2, dpx);
        float det = dot(dpx, r1);
        float fade = 1.0 - smoothstep(8.0, 40.0, distance(vAerialWorld, cameraPosition));
        vec3 Nb = abs(det) * Nw2 - sign(det) * (bx * r1 + by * r2) * 0.05 * fade; if (dot(Nb, Nb) > 1e-24) Nw2 = normalize(Nb);
        normal = normalize((viewMatrix * vec4(Nw2, 0.0)).xyz);
      }`,
    },
    onShader: (sh) => { sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'float wB = 0.0;\nvoid main() {'); },
  });
}

function plainMat(color, rough, metal = 0, extra = {}) {
  return patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }), { key: 'bbp', fragmentPars: OCC_GLSL, fragment: OCC_FRAG });
}

function letteringTexture(text, w, h, size) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.font = `italic 700 ${size}px Georgia, 'Times New Roman', serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = size * 0.08; g.strokeStyle = 'rgba(40,20,5,0.9)'; g.strokeText(text, w / 2, h / 2 + 2);
  const gr = g.createLinearGradient(0, h * 0.2, 0, h * 0.8);
  gr.addColorStop(0, '#f6dc8a'); gr.addColorStop(0.5, '#c99a3a'); gr.addColorStop(1, '#8a6420');
  g.fillStyle = gr; g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createBarBiccari(features, hf, cfg) {
  // the footprint from the map: its longest edge is the High Street front
  const fp = features.buildings.find((b) => b.landmarkModel === 'biccari');
  if (!fp) return null;
  const P = fp.p;
  const A = [-197.3, 123.9], B = [-196.3, 134.1];   // east face, towards the High Street junction
  const W = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const ux = (B[0] - A[0]) / W, uz = (B[1] - A[1]) / W;
  const zx = -uz, zz = ux;                                      // inward axis (right-handed with x and y)
  const D = 13.0;
  const low = cfg.tier === 'low';
  const y0 = Math.min(hf.sample(A[0], A[1]), hf.sample(B[0], B[1]), hf.sample(A[0] + zx * D, A[1] + zz * D)) - 0.05;

  const MAT = {
    brick: masonryMat(0, new THREE.Vector2(ux, uz)), stone: masonryMat(1, new THREE.Vector2(ux, uz)), slate: masonryMat(2, new THREE.Vector2(ux, uz)),
    glass: plainMat(0x1c262d, 0.06, 0.7, { envMapIntensity: 1.4, side: THREE.DoubleSide }), frame: plainMat(0xe9e6dc, 0.5), door: plainMat(0x7a0f2a, 0.32, 0.05),
    iron: plainMat(0x121314, 0.45, 0.6), joint: plainMat(0x4a3c2a, 0.95), brass: plainMat(0xc9a14a, 0.3, 0.9), dark: plainMat(0x0d0c0b, 0.95),
    lamp: plainMat(0xfff1cc, 0.4, 0, { emissive: new THREE.Color(0xffd28a), emissiveIntensity: 0.6 }),
    clock: plainMat(0xf2efe6, 0.6, 0, { side: THREE.DoubleSide }), soil: plainMat(0x3a2a1c, 1.0), flowers: plainMat(0xffffff, 0.8, 0, { vertexColors: true }),
  };
  const bins = new Map();
  let M = new THREE.Matrix4();
  const push = (g, mat) => {
    if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (mat === MAT.flowers && !g.attributes.color) return;
    if (mat !== MAT.flowers && g.attributes.color) g.deleteAttribute('color');
    g.applyMatrix4(M);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
  };
  const box = (x0, x1, ya, yb, z0, z1, mat) => { const g = new THREE.BoxGeometry(x1 - x0, yb - ya, z1 - z0); g.translate((x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2); push(g, mat); };
  const cyl = (x, z, ya, yb, r, mat, seg = 8) => { const g = new THREE.CylinderGeometry(r, r, yb - ya, seg); g.translate(x, (ya + yb) / 2, z); push(g, mat); };
  // extruded facade panel: shape in (x, y), slab from z0 to z0 + depth
  const slab = (shape, z0, depth, mat) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 0, z0); push(g, mat); };
  const archPath = (P2, cx, ya, w, ySpring) => { const r = w / 2; P2.moveTo(cx - r, ya); P2.lineTo(cx + r, ya); P2.lineTo(cx + r, ySpring); P2.absarc(cx, ySpring, r, 0, Math.PI, false); P2.lineTo(cx - r, ya); return P2; };
  const rectPath = (P2, x0, ya, x1, yb) => { P2.moveTo(x0, ya); P2.lineTo(x1, ya); P2.lineTo(x1, yb); P2.lineTo(x0, yb); P2.lineTo(x0, ya); return P2; };
  const flowersAt = (x0, x1, y, z0, z1, n, seed) => {
    let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const cols = [[0.92, 0.25, 0.55], [0.85, 0.12, 0.3], [0.98, 0.6, 0.78], [0.95, 0.95, 0.9], [0.55, 0.18, 0.62], [0.2, 0.42, 0.14], [0.16, 0.36, 0.12]];
    for (let i = 0; i < n; i++) {
      const g = new THREE.IcosahedronGeometry(0.07 + rnd() * 0.06, 0);
      const c = cols[(rnd() * cols.length) | 0], nv = g.attributes.position.count, ca = new Float32Array(nv * 3);
      for (let k = 0; k < nv; k++) { ca[k * 3] = c[0]; ca[k * 3 + 1] = c[1]; ca[k * 3 + 2] = c[2]; }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      g.translate(x0 + rnd() * (x1 - x0), y + rnd() * 0.18 - (rnd() < 0.3 ? 0.25 : 0), z0 + rnd() * (z1 - z0));
      push(g, MAT.flowers);
    }
  };

  // ------------------------------------------------------------------ one facade (front or side), in its own frame
  // len: facade length; bays: centres of the window bays; centre: true for the stone centre bay with door / clock
  function facade(len, bays, centre) {
    const cx = len / 2, cb0 = cx - 1.5, cb1 = cx + 1.5;
    // brick panels with window openings (the openings get stone dressings, recessed glass and white joinery)
    const panels = centre ? [[0.55, cb0], [cb1, len - 0.55]] : [[0.55, len - 0.55]];
    for (const [p0, p1] of panels) {
      const sh = rectPath(new THREE.Shape(), p0, 0.6, p1, 8.0);
      for (const bx of bays) {
        if (bx < p0 || bx > p1) continue;
        sh.holes.push(archPath(new THREE.Path(), bx, 1.0, 2.0, 3.0));
        for (const o of [-0.62, 0.62]) sh.holes.push(rectPath(new THREE.Path(), bx + o - 0.46, 5.45, bx + o + 0.46, 7.25));
      }
      slab(sh, 0, 0.42, MAT.brick);
    }
    // windows
    for (const bx of bays) {
      // ground floor: round-arched, stone voussoirs + keystone, jambs, sill; glazing with transom and fanlight bars
      const gl = archPath(new THREE.Shape(), bx, 1.0, 2.0, 3.0);
      const gg = new THREE.ShapeGeometry(gl, 14); gg.translate(0, 0, 0.24); push(gg, MAT.glass);
      const ring = new THREE.Shape(); ring.absarc(bx, 3.0, 1.3, 0, Math.PI, false); ring.lineTo(bx - 1.0, 3.0); ring.absarc(bx, 3.0, 1.0, Math.PI, 0, true); ring.lineTo(bx + 1.3, 3.0);
      slab(ring, -0.08, 0.12, MAT.stone);
      box(bx - 0.17, bx + 0.17, 3.85, 4.42, -0.12, 0.05, MAT.stone);
      for (const s of [-1, 1]) box(bx + s * 1.0 - (s < 0 ? 0.3 : 0), bx + s * 1.0 + (s > 0 ? 0.3 : 0), 0.65, 3.0, -0.08, 0.04, MAT.stone);
      box(bx - 1.32, bx + 1.32, 0.82, 1.0, -0.16, 0.2, MAT.stone);
      box(bx - 1.0, bx + 1.0, 2.94, 3.04, 0.19, 0.24, MAT.frame);                          // transom
      for (const o of [-0.34, 0.34]) box(bx + o - 0.03, bx + o + 0.03, 1.0, 3.0, 0.19, 0.24, MAT.frame);
      for (const a of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) { const g = new THREE.BoxGeometry(0.05, 0.98, 0.05); g.translate(0, 0.49, 0); g.rotateZ(a - Math.PI / 2); g.translate(bx, 3.0, 0.215); push(g, MAT.frame); }
      for (const s of [-1, 1]) box(bx + s * 0.97 - 0.03, bx + s * 0.97 + 0.03, 1.0, 3.0, 0.18, 0.24, MAT.frame);
      // first floor: a pair of sashes with architraves, shared hood cornice, sills and a flower box
      for (const o of [-0.62, 0.62]) {
        const wx = bx + o;
        box(wx - 0.46, wx + 0.46, 5.45, 7.25, 0.22, 0.24, MAT.glass);
        box(wx - 0.6, wx - 0.46, 5.4, 7.32, -0.06, 0.05, MAT.stone); box(wx + 0.46, wx + 0.6, 5.4, 7.32, -0.06, 0.05, MAT.stone);
        box(wx - 0.46, wx + 0.46, 6.31, 6.38, 0.16, 0.22, MAT.frame); box(wx - 0.025, wx + 0.025, 5.45, 7.25, 0.17, 0.22, MAT.frame);
        box(wx - 0.46, wx + 0.46, 7.2, 7.25, 0.16, 0.22, MAT.frame); box(wx - 0.46, wx + 0.46, 5.45, 5.5, 0.16, 0.22, MAT.frame);
        box(wx - 0.62, wx + 0.62, 5.3, 5.45, -0.14, 0.2, MAT.stone);
      }
      box(bx - 1.32, bx + 1.32, 7.32, 7.52, -0.18, 0.05, MAT.stone);
      box(bx - 1.25, bx + 1.25, 7.52, 7.58, -0.12, 0.0, MAT.stone);
      box(bx - 1.1, bx + 1.1, 5.0, 5.3, -0.42, -0.14, MAT.dark);
      flowersAt(bx - 1.1, bx + 1.1, 5.3, -0.42, -0.16, 46, Math.round(bx * 97));
    }
    // corner pilasters (rusticated stone), plinth, fascia band, bed mould
    for (const [x0, x1] of [[0, 0.6], [len - 0.6, len]]) {
      box(x0, x1, -0.3, 8.0, -0.14, 0.42, MAT.stone);
      for (let y = 0.9; y < 7.8; y += 0.62) box(x0 - 0.005, x1 + 0.005, y, y + 0.035, -0.145, 0.42, MAT.joint);   // rustication grooves
    }
    box(0, len, -0.4, 0.62, -0.16, 0.42, MAT.stone);
    box(0, len, 4.4, 4.9, -0.13, 0.42, MAT.stone);
    box(0, len, 4.34, 4.4, -0.18, 0.42, MAT.stone);
    box(0, len, 7.82, 8.0, -0.22, 0.42, MAT.stone);
    // railings on a low stone kerb in front of the window bays
    for (const bx of bays) {
      const r0 = bx - 1.9, r1 = bx + 1.9, zr = -1.0;
      box(r0, r1, -0.2, 0.28, zr - 0.12, zr + 0.12, MAT.stone);
      box(r0, r1, 0.36, 0.4, zr - 0.02, zr + 0.02, MAT.iron); box(r0, r1, 1.04, 1.08, zr - 0.025, zr + 0.025, MAT.iron);
      const step = low ? 0.3 : 0.13;
      for (let x = r0 + 0.05; x < r1; x += step) box(x - 0.012, x + 0.012, 0.28, 1.16, zr - 0.012, zr + 0.012, MAT.iron);
      for (const x of [r0, r1]) box(x - 0.05, x + 0.05, 0.28, 1.25, zr - 0.05, zr + 0.05, MAT.iron);
    }
    // hanging baskets on the pilasters
    for (const x of [0.3, len - 0.3]) { box(x - 0.02, x + 0.02, 5.5, 5.55, -0.7, -0.14, MAT.iron); box(x - 0.005 - 0.4 * 0, x + 0.005, 5.0, 5.55, -0.66, -0.64, MAT.iron); flowersAt(x - 0.28, x + 0.28, 4.75, -0.95, -0.4, 34, Math.round(x * 31 + len)); }

    if (!centre) return;
    // ---- stone centre bay with the entrance and the clock window
    const cs = rectPath(new THREE.Shape(), cb0, -0.3, cb1, 8.0);
    cs.holes.push(rectPath(new THREE.Path(), cx - 0.86, 0.25, cx + 0.86, 3.25));
    const oc = new THREE.Path(); oc.absarc(cx, 6.25, 0.62, 0, Math.PI * 2, false); cs.holes.push(oc);
    slab(cs, -0.3, 0.72, MAT.stone);
    // doors: two red panelled leaves, brass handles, glazed transom with a gold lattice
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? cx - 0.84 : cx + 0.01, x1 = s < 0 ? cx - 0.01 : cx + 0.84;
      box(x0, x1, 0.25, 2.75, 0.16, 0.22, MAT.door);
      for (const [ya, yb] of [[0.45, 1.35], [1.55, 2.6]]) box(x0 + 0.12, x1 - 0.12, ya, yb, 0.13, 0.16, MAT.door);
      box(cx + s * 0.1 - 0.02, cx + s * 0.1 + 0.02, 1.25, 1.45, 0.09, 0.13, MAT.brass);
    }
    box(cx - 0.86, cx + 0.86, 2.75, 2.82, 0.15, 0.22, MAT.frame);
    box(cx - 0.86, cx + 0.86, 2.82, 3.25, 0.2, 0.22, MAT.glass);
    for (let k = -3; k <= 3; k++) box(cx + k * 0.24 - 0.012, cx + k * 0.24 + 0.012, 2.82, 3.25, 0.17, 0.2, MAT.brass);
    // door surround: pilasters, entablature carrying the name, projecting hood cornice
    for (const s of [-1, 1]) box(cx + s * 1.0 - 0.15, cx + s * 1.0 + 0.15, 0.25, 3.35, -0.45, -0.3, MAT.stone);
    box(cx - 1.35, cx + 1.35, 3.35, 3.9, -0.5, -0.3, MAT.stone);
    box(cx - 1.5, cx + 1.5, 3.9, 4.1, -0.66, -0.3, MAT.stone);
    box(cx - 1.25, cx + 1.25, 4.1, 4.34, -0.4, -0.3, MAT.stone);
    // wall lanterns either side of the door
    for (const s of [-1, 1]) { const x = cx + s * 1.5; box(x - 0.1, x + 0.1, 2.4, 2.75, -0.55, -0.35, MAT.lamp); box(x - 0.12, x + 0.12, 2.75, 2.82, -0.57, -0.33, MAT.iron); box(x - 0.02, x + 0.02, 2.5, 2.55, -0.36, -0.3, MAT.iron); }
    // clock window: moulded ring, four key blocks, white dial with hour marks and hands
    { const g = new THREE.TorusGeometry(0.73, 0.09, 8, 32); g.translate(cx, 6.25, -0.34); push(g, MAT.stone); }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; box(cx + Math.cos(a) * 0.8 - 0.13, cx + Math.cos(a) * 0.8 + 0.13, 6.25 + Math.sin(a) * 0.8 - 0.13, 6.25 + Math.sin(a) * 0.8 + 0.13, -0.42, -0.28, MAT.stone); }
    { const g = new THREE.CircleGeometry(0.62, 32); g.translate(cx, 6.25, 0.05); push(g, MAT.clock); }
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; const g = new THREE.BoxGeometry(0.03, k % 3 ? 0.07 : 0.12, 0.02); g.translate(0, 0.52, 0); g.rotateZ(a); g.translate(cx, 6.25, 0.03); push(g, MAT.dark); }
    { const g = new THREE.BoxGeometry(0.035, 0.38, 0.02); g.translate(0, 0.17, 0); g.rotateZ(-0.9); g.translate(cx, 6.25, 0.02); push(g, MAT.dark); }
    { const g = new THREE.BoxGeometry(0.045, 0.28, 0.02); g.translate(0, 0.12, 0); g.rotateZ(2.1); g.translate(cx, 6.25, 0.02); push(g, MAT.dark); }
    // carved panel and swags under the clock
    box(cx - 0.9, cx + 0.9, 5.05, 5.25, -0.42, -0.3, MAT.stone);
  }

  // ------------------------------------------------------------------ assemble
  const baseM = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(zx, 0, zz)).setPosition(A[0], y0, A[1]);
  // front (High Street)
  M = baseM.clone();
  facade(W, [1.85, W - 1.85], true);
  // side (Highfield Road corner): along +z, outward +x
  M = baseM.clone().multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(W, 0, 0));
  facade(D, [2.6, D - 2.6], false);
  // other side (north), outward -x
  M = baseM.clone().multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)).setPosition(0, 0, D));
  facade(D, [2.6, D - 2.6], false);
  M = baseM.clone();
  // back wall + left party wall (plain brick), cornice, parapet
  box(0, W, 0, 8.0, D - 0.35, D, MAT.brick);
  box(-0.3, W + 0.32, 8.0, 8.42, -0.36, D + 0.3, MAT.stone);
  box(-0.05, W + 0.08, 8.42, 8.95, -0.14, 0.18, MAT.stone);
  box(W - 0.18, W + 0.14, 8.42, 8.95, -0.14, D, MAT.stone);
  box(-0.14, 0.18, 8.42, 8.95, -0.14, D, MAT.stone);
  // hipped slate roof
  {
    const x0 = 0.2, x1 = W - 0.2, z0 = 0.3, z1 = D - 0.1, ya = 8.6, yr = 11.5, zm = (z0 + z1) / 2, hr = (z1 - z0) / 2;
    const r0 = x0 + hr, r1 = x1 - hr;
    const v = [x0, ya, z0, x1, ya, z0, r1, yr, zm, x0, ya, z0, r1, yr, zm, r0, yr, zm,
      x1, ya, z1, x0, ya, z1, r0, yr, zm, x1, ya, z1, r0, yr, zm, r1, yr, zm,
      x0, ya, z1, x0, ya, z0, r0, yr, zm, x1, ya, z0, x1, ya, z1, r1, yr, zm];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    push(g, MAT.slate);
    box(r0, r1, yr - 0.05, yr + 0.08, zm - 0.12, zm + 0.12, MAT.dark);           // ridge tiles
    for (const x of [1.2, W - 1.2]) box(x - 0.4, x + 0.4, 9.5, 12.2, D - 1.6, D - 0.9, MAT.brick);   // chimney stacks
    for (const x of [1.2, W - 1.2]) box(x - 0.48, x + 0.48, 12.2, 12.4, D - 1.68, D - 0.82, MAT.stone);
  }
  // rear wing: the rest of the mapped footprint, lower, flat-roofed brick
  {
    // keep only the part of the footprint behind the main block (clip to local z > D - 0.4)
    let L = P.map((p) => { const dx = p[0] - A[0], dz = p[1] - A[1]; return [dx * ux + dz * uz, dx * zx + dz * zz]; });
    const zc = D - 0.4, out = [];
    for (let i = 0; i < L.length; i++) {
      const a = L[i], b = L[(i + 1) % L.length], ia = a[1] >= zc, ib = b[1] >= zc;
      if (ia) out.push(a);
      if (ia !== ib) { const t = (zc - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, zc]); }
    }
    L = out;
    const sh = new THREE.Shape();
    L.forEach((q, i) => (i ? sh.lineTo(q[0], -q[1]) : sh.moveTo(q[0], -q[1])));
    if (L.length >= 3) { const g = new THREE.ExtrudeGeometry(sh, { depth: 6.6, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, -0.3, 0); push(g, MAT.brick); }
  }
  // clock tower: stone base rising from the centre bay, balustrade, open arched lantern, dome and finial
  {
    const cx = W / 2, tz0 = -0.3, tz1 = 3.0, tzm = (tz0 + tz1) / 2;
    box(cx - 1.5, cx + 1.5, 8.0, 10.4, tz0, tz1, MAT.stone);
    box(cx - 1.95, cx + 1.95, 10.4, 10.66, tz0 - 0.2, tz1 + 0.2, MAT.stone);
    const hb = 1.72;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(cx + sx * hb - 0.14, cx + sx * hb + 0.14, 10.66, 11.6, tzm + sz * hb - 0.14, tzm + sz * hb + 0.14, MAT.stone);
    for (const s of [-1, 1]) { box(cx - hb, cx + hb, 11.38, 11.5, tzm + s * hb - 0.1, tzm + s * hb + 0.1, MAT.stone); box(cx + s * hb - 0.1, cx + s * hb + 0.1, 11.38, 11.5, tzm - hb, tzm + hb, MAT.stone); }
    const bs = low ? 0.45 : 0.24;
    for (let t = -hb + 0.25; t < hb - 0.15; t += bs) for (const s of [-1, 1]) { cyl(cx + t, tzm + s * hb, 10.66, 11.38, 0.055, MAT.stone, 6); cyl(cx + s * hb, tzm + t, 10.66, 11.38, 0.055, MAT.stone, 6); }
    // lantern
    const lh = 1.15, ly0 = 10.66, ly1 = 13.25;
    box(cx - 0.8, cx + 0.8, ly0, ly1 - 0.1, tzm - 0.8, tzm + 0.8, MAT.dark);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(cx + sx * lh - 0.22, cx + sx * lh + 0.22, ly0, ly1, tzm + sz * lh - 0.22, tzm + sz * lh + 0.22, MAT.stone);
    const saveM = M.clone();
    for (let k = 0; k < 4; k++) {
      // each side: a panel with an arched opening and two slender columns
      M = saveM.clone().multiply(new THREE.Matrix4().makeTranslation(cx, 0, tzm)).multiply(new THREE.Matrix4().makeRotationY(k * Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -lh));
      const ps = rectPath(new THREE.Shape(), -lh + 0.2, ly0, lh - 0.2, ly1);
      ps.holes.push(archPath(new THREE.Path(), 0, ly0 + 0.15, 1.3, 12.3));
      slab(ps, -0.1, 0.2, MAT.stone);
      for (const o of [-0.5, 0.5]) cyl(o, 0, ly0 + 0.15, 12.3, 0.06, MAT.stone, 8);
      box(-0.75, 0.75, ly0, ly0 + 0.15, -0.12, 0.12, MAT.stone);
    }
    M = saveM;
    box(cx - 1.4, cx + 1.4, ly1, ly1 + 0.32, tzm - 1.4, tzm + 1.4, MAT.stone);
    box(cx - 1.55, cx + 1.55, ly1 + 0.32, ly1 + 0.46, tzm - 1.55, tzm + 1.55, MAT.stone);
    box(cx - 1.2, cx + 1.2, ly1 + 0.46, ly1 + 0.7, tzm - 1.2, tzm + 1.2, MAT.stone);
    { const g = new THREE.SphereGeometry(1.18, low ? 12 : 24, low ? 6 : 10, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 1.15, 1); g.translate(cx, ly1 + 0.7, tzm); push(g, MAT.stone); }
    if (!low) for (let k = 0; k < 8; k++) { const g = new THREE.TorusGeometry(1.2, 0.035, 4, 16, Math.PI / 2); g.scale(1, 1.15, 1); g.rotateY(k * Math.PI / 4); g.translate(cx, ly1 + 0.7, tzm); push(g, MAT.stone); }   // dome ribs
    cyl(cx, tzm, ly1 + 2.0, ly1 + 2.25, 0.18, MAT.stone, 10);
    { const g = new THREE.SphereGeometry(0.16, 10, 8); g.translate(cx, ly1 + 2.4, tzm); push(g, MAT.stone); }
    { const g = new THREE.ConeGeometry(0.05, 0.5, 6); g.translate(cx, ly1 + 2.8, tzm); push(g, MAT.iron); }
  }
  // lettering (gold on the stone fascia and on the door entablature)
  const group = new THREE.Group(); group.name = 'bar-biccari';
  const signs = [['Bar Biccari', W / 2, 3.62, 2.5, 0.42, -0.505], ['Pizzeria', 1.85, 4.65, 2.4, 0.46, -0.135], ['Ristorante', W - 1.85, 4.65, 2.5, 0.46, -0.135]];
  for (const [t, x, y, w, h, z] of signs) {
    const tex = letteringTexture(t, 1024, 176, 128);
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, roughness: 0.35, metalness: 0.75, depthWrite: true });
    const g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI); g.translate(x, y, z); g.applyMatrix4(baseM);
    const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; group.add(mesh);
  }
  for (const [mat, list] of bins) {
    const g = mergeGeometries(list, false);
    if (!g) continue;
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
    for (const x of list) x.dispose();
  }
  return group;
}
