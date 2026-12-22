import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL, OCC_GLSL, patchMaterial } from './shared.js';
import { mulberry32, hash2 } from './heightfield.js';

// =====================================================================================
// Procedural trees: 6 species (oak, sycamore, ash, birch, beech, conifer), each with
//   LOD0  detailed model (branching trunk + limbs, many clustered leaf cards)
//   LOD1  medium model (fewer, bigger cards)
//   LOD2  baked impostor atlas (8 side views + 1 top view per species, painted at startup
//         from the very same model description with a 2D painter's algorithm).
// LODs cross-fade with screen-door dithering. Wind: trunk sway + per-card flutter.
// Art direction: clean, lush, slightly stylised crowns with a bright sunlit side.
// =====================================================================================

const SP_COUNT = 6;
const ATLAS_W = 1024, ATLAS_H = 1152;     // leaf cells 2x2 of 512, bark strip underneath
const CELL = 512, BARK_Y = 1024, BARK_H = 128;
const TILE = 192, VIEWS = 8;               // impostor tile size / side views (+1 top)
const BAKE_R0 = 0.38;                      // representative crown radius / height for baking
const BAKE_ELEV = 12 * Math.PI / 180;

// ------------------------------------------------------------------ species table
// colours are linear multipliers (vertex colours)
const SPECIES = [
  /* 0 oak      */ { cell: 0, leaf: [1.00, 1.00, 0.92], bark: [0.165, 0.138, 0.108], birch: 0, cy: 0.60, ry: 0.36, trunkTop: 0.42, trunkR: 0.040, lobes: 8, s0: 0.27, s1: 0.44 },
  /* 1 sycamore */ { cell: 1, leaf: [0.92, 1.02, 0.95], bark: [0.20, 0.175, 0.145], birch: 0, cy: 0.62, ry: 0.35, trunkTop: 0.44, trunkR: 0.035, lobes: 7, s0: 0.26, s1: 0.43 },
  /* 2 ash      */ { cell: 2, leaf: [1.10, 1.10, 0.88], bark: [0.20, 0.18, 0.148], birch: 0, cy: 0.64, ry: 0.38, trunkTop: 0.44, trunkR: 0.034, lobes: 7, s0: 0.25, s1: 0.42 },
  /* 3 birch    */ { cell: 2, leaf: [1.20, 1.18, 0.90], bark: [0.30, 0.295, 0.275], birch: 1, cy: 0.64, ry: 0.36, trunkTop: 0.50, trunkR: 0.025, lobes: 6, s0: 0.24, s1: 0.40 },
  /* 4 beech    */ { cell: 1, leaf: [0.98, 1.0, 0.86], bark: [0.24, 0.222, 0.195], birch: 0, cy: 0.58, ry: 0.38, trunkTop: 0.36, trunkR: 0.042, lobes: 8, s0: 0.27, s1: 0.45 },
  /* 5 conifer  */ { cell: 3, leaf: [1.02, 1.02, 0.74], bark: [0.17, 0.118, 0.082], birch: 0, cy: 0.5, ry: 0.5, trunkTop: 0.95, trunkR: 0.036, lobes: 0, s0: 0.3, s1: 0.4 },
];

// ------------------------------------------------------------------ atlas painter
// ---- realistic leaf painter: real leaf outlines, midrib + veins, two-tone (upper / pale underside), twigs
function leafOutline(kind, L) {
  const pts = [];
  const N = 22;
  if (kind === 'palmate') {
    // sycamore: five pointed lobes radiating from the base
    for (let i = 0; i <= 40; i++) {
      const th = -1.35 + (i / 40) * 2.7;
      const lobe = Math.pow(Math.abs(Math.cos(th * 2.5)), 0.9);
      const r = L * (0.38 + 0.62 * lobe) * (0.85 + 0.15 * Math.cos(th));
      pts.push([Math.cos(th) * r * 0.9 + L * 0.05, Math.sin(th) * r * 0.9]);
    }
    pts.push([0, 0]);
    return pts;
  }
  const W = { oak: 0.30, ovate: 0.30, beech: 0.27, birch: 0.34, leaflet: 0.2 }[kind] || 0.3;
  const half = (t) => {
    let w;
    if (kind === 'oak') w = Math.sin(Math.PI * Math.pow(t, 0.8)) * (0.72 + 0.28 * Math.cos(t * Math.PI * 9));
    else if (kind === 'birch') w = Math.sin(Math.PI * Math.pow(t, 0.65)) * (1 + 0.07 * Math.cos(t * Math.PI * 22));
    else if (kind === 'beech') w = Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 + 0.04 * Math.cos(t * Math.PI * 16));
    else if (kind === 'leaflet') w = Math.sin(Math.PI * Math.pow(t, 0.9));
    else w = Math.sin(Math.PI * Math.pow(t, 0.8));
    return w * W * L;
  };
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push([t * L, -half(t)]); }
  for (let i = N; i >= 0; i--) { const t = i / N; pts.push([t * L, half(t)]); }
  return pts;
}

function leafCell(g, ox, oy, rnd, o) {
  const S = CELL, cx = ox + S / 2, cy = oy + S / 2;
  const R = S * 0.5 * 0.9;
  const leaves = [];
  // a leafy heart, then sprays that follow twigs out past it, so the edge of a cluster is loose leaves, not a disc
  const twigs = [];
  for (let t = 0; t < 17; t++) twigs.push({ a: (t + rnd() * 0.8) / 17 * Math.PI * 2, len: R * (0.72 + rnd() * 0.28), bend: (rnd() - 0.5) * 0.9 });
  const along = (t, u) => { const a = t.a + t.bend * u * u; return [Math.cos(a) * t.len * u, Math.sin(a) * t.len * u, a]; };
  for (let i = 0; i < o.n; i++) {
    let x, y, dir;
    if (i < o.n * 0.5) { const a = rnd() * Math.PI * 2, rd = Math.sqrt(rnd()) * R * (0.60 + 0.08 * Math.sin(a * 5 + o.phase)); x = Math.cos(a) * rd; y = Math.sin(a) * rd; dir = a; }
    else {
      const t = twigs[Math.floor(rnd() * twigs.length)], u = 0.35 + 0.65 * Math.pow(rnd(), 0.8), p = along(t, u), w = R * 0.115 * (1.25 - u);
      const g1 = (rnd() + rnd() - 1) * 1.6; x = p[0] - Math.sin(p[2]) * g1 * w; y = p[1] + Math.cos(p[2]) * g1 * w; dir = p[2] + g1 * 0.8;
    }
    const kind = o.kinds[Math.floor(rnd() * o.kinds.length)];
    leaves.push({ x, y, rot: dir + (rnd() - 0.5) * 1.7, sz: o.size * (0.75 + rnd() * 0.5), r: rnd(), kind, flip: rnd() < 0.05 });
  }
  // clusters are turned every way up on the tree, so no side of the picture may be the sunny one: leaves are light or
  // dark at random and the dark ones go underneath
  for (const L of leaves) L.k = Math.min(1, Math.max(0, rnd() * 0.92 + 0.08 - 0.12 * L.y / R));
  leaves.sort((p, q) => p.k - q.k);
  // twigs behind the foliage: the cluster reads as growing from branches
  g.lineCap = 'round';
  for (const t of twigs) {
    g.strokeStyle = `hsl(${52 + rnd() * 20},${18 + rnd() * 8}%,${15 + rnd() * 6}%)`; g.lineWidth = 1.4 + rnd() * 1.2;
    g.beginPath(); { const p = along(t, 0.5); g.moveTo(cx + p[0], cy + p[1]); } for (let u = 0.6; u <= 0.97; u += 0.09) { const p = along(t, u); g.lineTo(cx + p[0], cy + p[1]); } g.stroke();
  }
  const drawLeaf = (L, hsl, under) => {
    g.save(); g.translate(cx + L.x, cy + L.y); g.rotate(L.rot);
    const sz = L.sz;
    let col = `hsl(${hsl[0]},${hsl[1]}%,${hsl[2]}%)`;
    if (under) col = `hsl(${hsl[0] - 6},${Math.max(14, hsl[1] - 14)}%,${Math.min(50, hsl[2] + 9)}%)`;
    const one = (kind, ox2, oy2, rot, scale) => {
      g.save(); g.translate(ox2, oy2); g.rotate(rot);
      const pts = leafOutline(kind, sz * scale);
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath();
      g.fillStyle = col; g.fill();
      g.strokeStyle = `hsla(${hsl[0]},${hsl[1]}%,${Math.max(5, hsl[2] - 8)}%,0.55)`; g.lineWidth = 0.8; g.stroke();
      // midrib + veins
      g.strokeStyle = `hsla(${hsl[0] + 4},${hsl[1] - 8}%,${Math.min(70, hsl[2] + (under ? 6 : 13))}%,0.6)`; g.lineWidth = Math.max(0.6, sz * scale * 0.035);
      const Lx = sz * scale;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Lx * 0.92, 0);
      if (kind !== 'leaflet' && kind !== 'palmate') for (let v = 1; v <= 5; v++) { const t = v / 6; g.moveTo(Lx * t, 0); g.lineTo(Lx * (t + 0.14), Lx * 0.22 * Math.sin(Math.PI * t)); g.moveTo(Lx * t, 0); g.lineTo(Lx * (t + 0.14), -Lx * 0.22 * Math.sin(Math.PI * t)); }
      g.stroke();
      g.restore();
    };
    if (L.kind === 'pinnate') {
      // ash compound leaf: rachis with opposite leaflet pairs
      g.strokeStyle = `hsl(${hsl[0] + 10},30%,${hsl[2] - 4}%)`; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(sz * 1.6, 0); g.stroke();
      for (let p = 0; p < 4; p++) {
        const x = sz * (0.25 + p * 0.32);
        one('leaflet', x, 0, 0.9, 0.62); one('leaflet', x, 0, -0.9, 0.62);
      }
      one('leaflet', sz * 1.5, 0, 0, 0.7);
    } else one(L.kind, 0, 0, 0, 1);
    g.restore();
  };
  for (const L of leaves) {
    const k = Math.max(0, Math.min(1, L.k));
    const hue = o.hue[1] - (o.hue[1] - o.hue[0]) * k + (L.r - 0.5) * 10;
    const l = o.light[0] + (o.light[1] - o.light[0]) * Math.pow(k, 1.3) + (L.r - 0.5) * 6;
    drawLeaf(L, [hue, o.sat - (1 - k) * 4 + (L.r - 0.5) * 8, l], L.flip);
  }
}

function needleCell(g, ox, oy, rnd) {
  // dense needle sprays: thin dark needles on short shoots, silvery-blue underside flashes
  const S = CELL, cx = ox + S / 2, cy = oy + S * 0.5;
  g.lineCap = 'round';
  const R = S * 0.5 * 0.86;
  const pts = [];
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * Math.PI * 2;
    const lim = R * (0.80 + 0.18 * Math.sin(a * 4 + 0.7) * Math.sin(a * 7 + 2.0) + 0.06 * Math.sin(a * 13));
    const rd = Math.pow(rnd(), 0.8) * 0.88;
    pts.push({ x: Math.cos(a) * rd * lim, y: Math.sin(a) * rd * lim, rd, r: rnd() });
  }
  for (const p of pts) p.k = (-p.y / R) * 0.5 + 0.5 + (p.r - 0.5) * 0.6;
  pts.sort((p, q) => p.k - q.k);
  // solid dark under-clump (irregular edge) so the card stays a soft clump at distance instead of sparkling needles
  g.fillStyle = '#17240f'; g.beginPath();
  for (let i = 0; i <= 48; i++) { const an = i / 48 * Math.PI * 2; const rr = R * 0.8 * (0.88 + 0.12 * Math.sin(an * 5 + 1.0) * Math.sin(an * 8 + 0.4)); g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); }
  g.fill();
  for (let t = 0; t < 10; t++) {
    const a = rnd() * Math.PI * 2, len = R * (0.6 + rnd() * 0.35);
    g.strokeStyle = '#2d2016'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); g.stroke();
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = pass; i < pts.length; i += pass ? 1 : 2) {
      const p = pts[i];
      const base = Math.atan2(p.y, p.x) + (rnd() - 0.5) * 1.8;
      const len = (pass ? 20 : 26) + rnd() * 14;
      const l = pass ? 15 + (p.k - 0.3) * 20 + rnd() * 6 : 9 + rnd() * 5;
      const blue = rnd() < 0.12;
      g.strokeStyle = blue ? `hsl(120,10%,${l + 9}%)` : `hsl(${84 + rnd() * 20},${pass ? 25 : 22}%,${l}%)`; g.lineWidth = pass ? 3.4 : 4.4;
      g.beginPath(); g.moveTo(cx + p.x, cy + p.y); g.lineTo(cx + p.x + Math.cos(base) * len, cy + p.y + Math.sin(base) * len); g.stroke();
    }
  }
}

// A canvas stores its see-through pixels as black, and filtering (above all the smaller mip levels) mixes that black
// into every leaf edge: dark outlines round each cluster, like a cartoon. So the picture goes to the GPU as raw pixels
// with the colour of the nearest leaves spread out under the see-through parts (pull-push: average the leaf colours into
// ever smaller pictures, then fill the holes back down from them). Alpha is untouched.
function bleedTexture(cv, anisotropy) {
  const W = cv.width, H = cv.height, src = cv.getContext('2d').getImageData(0, 0, W, H).data;
  const levels = [];
  let w = W, h = H, cur = new Float32Array(W * H * 4);
  for (let i = 0; i < W * H * 4; i += 4) { const a = src[i + 3] / 255; cur[i] = src[i] * a; cur[i + 1] = src[i + 1] * a; cur[i + 2] = src[i + 2] * a; cur[i + 3] = a; }
  levels.push([cur, w, h]);
  while (w > 2 && h > 2 && levels.length < 9) {
    const nw = (w + 1) >> 1, nh = (h + 1) >> 1, nx = new Float32Array(nw * nh * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, q = ((y >> 1) * nw + (x >> 1)) * 4; nx[q] += cur[o]; nx[q + 1] += cur[o + 1]; nx[q + 2] += cur[o + 2]; nx[q + 3] += cur[o + 3]; }
    levels.push([nx, nw, nh]); cur = nx; w = nw; h = nh;
  }
  for (let l = levels.length - 1; l >= 0; l--) {   // un-weight, taking what is missing from the coarser picture
    const [d, lw, lh] = levels[l], up = levels[l + 1];
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      const o = (y * lw + x) * 4, a = Math.min(1, d[o + 3]), k = d[o + 3] > 1 ? 1 / d[o + 3] : 1, q = up ? ((y >> 1) * up[1] + (x >> 1)) * 4 : -1;
      for (let c = 0; c < 3; c++) d[o + c] = d[o + c] * k + (q >= 0 ? up[0][q + c] * (1 - a) : 0);
    }
  }
  const out = new Uint8Array(W * H * 4), d0 = levels[0][0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, q = ((H - 1 - y) * W + x) * 4;   // rows upside down: same way up as a canvas texture
    out[q] = d0[o]; out[q + 1] = d0[o + 1]; out[q + 2] = d0[o + 2]; out[q + 3] = src[o + 3];
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

function makeAtlas() {
  const cv = document.createElement('canvas'); cv.width = ATLAS_W; cv.height = ATLAS_H;
  const g = cv.getContext('2d');
  const rnd = mulberry32(4242);
  // 0 oak (lobed), 1 broad (sycamore/beech), 2 small leaflets (ash/birch), 3 conifer sprays
  // 0 oak (lobed), 1 sycamore (palmate) + beech (ovate), 2 ash (pinnate) + birch (small ovate), 3 conifer needles
  leafCell(g, 0, 0, rnd, { n: 1500, size: 25, kinds: ['oak'], hue: [80, 100], sat: 33, light: [15, 30], phase: 0.3 });
  leafCell(g, CELL, 0, rnd, { n: 1000, size: 34, kinds: ['palmate', 'beech', 'beech'], hue: [80, 102], sat: 32, light: [15, 30], phase: 1.1 });
  leafCell(g, 0, CELL, rnd, { n: 700, size: 17, kinds: ['pinnate', 'birch', 'birch', 'birch'], hue: [78, 98], sat: 33, light: [16, 32], phase: 2.2 });
  needleCell(g, CELL, CELL, rnd);
  // bark strip: left = furrowed grey-brown bark with lichen, right = birch
  g.fillStyle = '#b3aba0'; g.fillRect(0, BARK_Y, 512, BARK_H);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 512, w = 4 + rnd() * 12;
    g.fillStyle = `rgba(44,36,30,${0.14 + rnd() * 0.3})`;
    g.beginPath(); g.moveTo(x, BARK_Y); for (let y = 0; y <= BARK_H; y += 16) g.lineTo(x + Math.sin(y * 0.1 + i) * 3, BARK_Y + y); g.lineTo(x + w + 2, BARK_Y + BARK_H); g.lineTo(x + w, BARK_Y); g.fill();
    g.fillStyle = `rgba(210,200,185,${0.1 + rnd() * 0.2})`; g.fillRect(x + w + 1, BARK_Y, 2 + rnd() * 3, BARK_H);
  }
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(25,20,16,${0.2 + rnd() * 0.3})`; g.fillRect(rnd() * 512, BARK_Y + rnd() * BARK_H, 8 + rnd() * 26, 1.5 + rnd() * 2); }
  for (let i = 0; i < 26; i++) {   // lichen / moss patches
    const x = rnd() * 512, y = BARK_Y + rnd() * BARK_H, r = 4 + rnd() * 12, c = rnd();
    g.fillStyle = c < 0.5 ? `hsla(95,22%,62%,0.55)` : c < 0.8 ? `hsla(85,35%,38%,0.5)` : `hsla(38,70%,52%,0.5)`;
    g.beginPath(); g.ellipse(x, y, r, r * 0.8, rnd() * 3, 0, 6.3); g.fill();
    for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * r * 2, y + (rnd() - 0.5) * r * 2, 1 + rnd() * 3, 0, 6.3); g.fill(); }
  }
  g.fillStyle = '#e9e7e1'; g.fillRect(512, BARK_Y, 512, BARK_H);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(140,138,130,${0.1 + rnd() * 0.25})`;
    g.fillRect(512 + rnd() * 512, BARK_Y, 1 + rnd() * 5, BARK_H);
  }
  for (let i = 0; i < 110; i++) {
    g.fillStyle = `rgba(24,22,20,${0.55 + rnd() * 0.4})`;
    g.fillRect(512 + rnd() * 500, BARK_Y + rnd() * (BARK_H - 8), 14 + rnd() * 70, 2 + rnd() * 4);
  }
  return { tex: bleedTexture(cv, 4), cv };
}

// shared singleton atlas + GLSL so hedges / scrub (walls.js, streetlife.js) use the very same painted leaves
let _atlas = null;
function getAtlas() { return _atlas || (_atlas = makeAtlas()); }
export function foliageTexture() { return getAtlas().tex; }
// atlas cell origins/sizes (uv): 0 oak, 1 sycamore+beech, 2 ash+birch small leaves
export const FOLIAGE_GLSL = /* glsl */`
uniform sampler2D uFoliage;
vec4 foliageTri(vec3 w, vec3 n, vec2 org, float scale) {
  vec3 an = pow(abs(n), vec3(4.0)); an /= (an.x + an.y + an.z + 1e-4);
  vec2 sz = vec2(0.5, 0.4444);
  vec4 c = vec4(0.0);
  scale *= 0.68;   // only the dense heart of the leaf picture is used
  // every other tile is shifted sideways and leans a little, so a long clipped hedge shows no rows of the same cluster
  vec2 u0 = (w.zy + w.yz * vec2(0.31, 0.0)) / scale, u1 = w.xz / scale, u2 = (w.xy + w.yx * vec2(0.31, 0.0)) / scale;
  c += an.x * textureGrad(uFoliage, org + (0.31 + 0.38 * fract(u0)) * sz, dFdx(u0) * sz, dFdy(u0) * sz);
  c += an.y * textureGrad(uFoliage, org + (0.31 + 0.38 * fract(u1)) * sz, dFdx(u1) * sz, dFdy(u1) * sz);
  c += an.z * textureGrad(uFoliage, org + (0.31 + 0.38 * fract(u2)) * sz, dFdx(u2) * sz, dFdy(u2) * sz);
  return c;
}
// photoreal leafy surface: returns linear albedo, coverage in .a (gaps show dark twigs/interior)
vec4 foliageSurface(vec3 w, vec2 org, float scale, vec3 tint) {
  vec3 n = cross(dFdx(w), dFdy(w)); n = dot(n, n) > 1e-24 ? normalize(n) : vec3(0.0, 1.0, 0.0);
  vec4 a = foliageTri(w, n, org, scale);
  vec4 b = foliageTri(w + vec3(0.37, 0.21, 0.53), n, org, scale * 0.42);
  float cov = clamp(a.a * 0.8 + b.a * 0.5, 0.0, 1.0);
  vec3 leaf = mix(a.rgb, b.rgb, 0.35 * b.a) * tint;
  leaf *= 0.72 + 0.56 * clamp(foliageTri(w + 3.1, n, org, scale * 3.7).g * 5.0, 0.0, 1.0);   // broad light and dark patches
  vec3 gap = vec3(0.020, 0.026, 0.011);
  return vec4(mix(gap, leaf, smoothstep(0.2, 0.55, cov)), cov);
}`;

// ------------------------------------------------------------------ model description
// Unit tree: base y=0, total height 1, crown horizontal radius 1.
// A model = { segs: [[x0,y0,z0,x1,y1,z1,r0,r1,sides]], cards: [{c,ax,ay,s,ao,col}], sp }
const V = (x, y, z) => ({ x, y, z });
const norm3 = (v) => { const l = Math.hypot(v.x, v.y, v.z) || 1; return V(v.x / l, v.y / l, v.z / l); };
const cross3 = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);

function cardAxes(nc, rnd) {
  const up = Math.abs(nc.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  let ax = norm3(cross3(nc, up));
  const ay0 = cross3(nc, ax);
  const roll = rnd() * Math.PI * 2, cs = Math.cos(roll), sn = Math.sin(roll);
  const a2 = V(ax.x * cs + ay0.x * sn, ax.y * cs + ay0.y * sn, ax.z * cs + ay0.z * sn);
  const b2 = V(-ax.x * sn + ay0.x * cs, -ax.y * sn + ay0.y * cs, -ax.z * sn + ay0.z * cs);
  return [a2, b2];
}

function buildDeciduous(sp, lod, tier) {
  const S = SPECIES[sp];
  const rnd = mulberry32(1000 + sp * 77 + lod * 13);
  const segs = [], cards = [], blobs = [], skirts = [];
  const hi = lod === 0;
  const sides = hi ? 7 : 5;
  const { cy, ry, trunkTop: tT, trunkR: tr } = S;
  const lean = (rnd() - 0.5) * 0.05, lean2 = (rnd() - 0.5) * 0.05;
  // one continuous tapered trunk that runs up into the crown base and disappears inside the foliage
  const tEnd = cy - ry * 0.15;
  segs.push([0, -0.05, 0, 0, 0.06, 0, tr * 1.6, tr * 1.1, sides, 0]);
  segs.push([0, 0.06, 0, lean, tEnd * 0.5, lean2, tr * 1.1, tr * 0.85, sides, 0]);
  segs.push([lean, tEnd * 0.5, lean2, lean * 1.4, tEnd, lean2 * 1.4, tr * 0.85, tr * 0.66, sides, 0]);
  const top = V(lean * 1.4, tEnd, lean2 * 1.4);
  // crown = several big overlapping lobes (ellipsoids) -> bumpy, clumpy, painterly silhouette
  const nLobe = S.lobes;
  const lobes = [];
  // irregular, asymmetric crown: lobes of different sizes at uneven distances/heights (no regular ring)
  lobes.push({ x: (rnd() - 0.5) * 0.15, y: cy + ry * 0.15, z: (rnd() - 0.5) * 0.15, rx: 0.62 + rnd() * 0.12, ry: ry * (0.75 + rnd() * 0.15), rz: 0.62 + rnd() * 0.12 });
  const a0 = rnd() * 6.28;
  const stretch = 0.85 + rnd() * 0.3, sa = rnd() * 6.28;
  for (let i = 0; i < nLobe - 1; i++) {
    const a = a0 + (i / (nLobe - 1)) * Math.PI * 2 + (rnd() - 0.5) * 1.0;
    const d = (0.38 + rnd() * 0.5) * (1 + 0.18 * Math.cos(a - sa) * (stretch - 1) * 3);
    const lr = 0.34 + rnd() * 0.3;
    lobes.push({ x: Math.cos(a) * d, y: cy + ry * (-0.3 + rnd() * 0.65), z: Math.sin(a) * d, rx: lr, ry: ry * (0.5 + rnd() * 0.35), rz: lr * (0.8 + rnd() * 0.4) });
  }
  // limbs start inside the crown (hidden by foliage) and fan out to each outer lobe
  for (let i = 1; i < lobes.length; i++) {
    const L = lobes[i];
    const st = V(top.x, top.y + ry * 0.05, top.z);
    const mid = V(L.x * 0.5, st.y + (L.y - st.y) * 0.5, L.z * 0.5);
    const lr = tr * 0.5;
    segs.push([st.x, st.y, st.z, mid.x, mid.y, mid.z, lr, lr * 0.7, hi ? 5 : 4, 0]);
    segs.push([mid.x, mid.y, mid.z, L.x * 0.85, L.y, L.z * 0.85, lr * 0.7, lr * 0.35, hi ? 5 : 4, 0]);
  }
  // opaque dark cores so the crown never shows sky through it
  for (const L of lobes) blobs.push({ c: V(L.x, L.y, L.z), rx: L.rx * 0.66, ry: L.ry * 0.66, rz: L.rz * 0.66, detail: hi ? 1 : 0 });
  const inside = (p, k, skip) => { let n = 0; for (let i = 0; i < lobes.length; i++) { if (i === skip) continue; const L = lobes[i]; const q = ((p.x - L.x) / L.rx) ** 2 + ((p.y - L.y) / L.ry) ** 2 + ((p.z - L.z) / L.rz) ** 2; if (q < k * k) n++; } return n; };
  const size = hi ? S.s0 * 1.08 : S.s1 * 1.12;
  const per = Math.round(tier.cards / nLobe);
  for (let li = 0; li < lobes.length; li++) {
    const L = lobes[li];
    const nc = li === 0 ? Math.round(per * 0.7) : per;
    for (let k = 0; k < nc; k++) {
      let p = null, nrm = null;
      for (let tries = 0; tries < 8; tries++) {
        let d;
        do { d = V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); } while (d.x * d.x + d.y * d.y + d.z * d.z > 1 || d.x * d.x + d.y * d.y + d.z * d.z < 0.05);
        d = norm3(d);
        const f = 0.78 + rnd() * 0.4;
        const q = V(L.x + d.x * L.rx * f, L.y + (d.y < 0 ? d.y * 0.75 : d.y) * L.ry * f, L.z + d.z * L.rz * f);
        if (inside(q, 0.9, li) === 0 || tries === 7) { p = q; nrm = d; break; }
      }
      const cn = norm3(V(p.x, (p.y - cy) / ry * 0.8, p.z));
      const sph = norm3(V(nrm.x * 0.55 + cn.x * 0.45, nrm.y * 0.55 + cn.y * 0.45 + 0.08, nrm.z * 0.55 + cn.z * 0.45));
      const oc = rnd() < 0.8 ? sph : norm3(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5));
      const [ax, ay] = cardAxes(oc, rnd);
      const depth = Math.min(1, Math.sqrt(p.x * p.x + ((p.y - cy) / ry) ** 2 * 0.7 + p.z * p.z));
      const yn = (p.y - cy) / ry;
      let ao = 0.18 + 0.82 * Math.pow(depth, 1.3);
      ao *= 0.5 + 0.5 * Math.min(1, Math.max(0, (yn + 0.9) / 1.7));      // dark underside
      ao *= Math.pow(0.7, inside(p, 1.0, li));                             // dark creases between lobes
      ao *= 0.85 + 0.3 * Math.max(0, nrm.y);                               // sunlit lobe tops
      cards.push({ c: p, ax, ay, s: size * (0.8 + rnd() * 0.4) * (rnd() < 0.12 ? 0.6 : 1), ao: Math.min(1, ao), n: sph, hue: [0.94 + rnd() * 0.12, 0.95 + rnd() * 0.08, 0.92 + rnd() * 0.12] });
    }
  }
  return { segs, cards, blobs, skirts, sp };
}

function buildConifer(sp, lod, tier) {
  const S = SPECIES[sp];
  const rnd = mulberry32(555 + lod * 31);
  const segs = [], cards = [], blobs = [], skirts = [];
  const hi = lod === 0;
  segs.push([0, -0.05, 0, 0, 0.12, 0, S.trunkR * 1.6, S.trunkR * 1.1, hi ? 7 : 5, 0]);
  segs.push([0, 0.12, 0, 0.005, 0.97, 0, S.trunkR * 1.1, S.trunkR * 0.2, hi ? 7 : 5, 0]);
  const tiers = tier.tiers;
  const y0 = 0.17;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = y0 + f * (0.93 - y0);
    const rad = Math.pow(1 - f, 0.9) * 0.95 + 0.05;
    const dy = 0.075 + 0.02 * (1 - f);
    // opaque drooping skirt (dark core of the tier)
    skirts.push({ y: y + dy * 0.4, h: dy * 1.1, rad: rad * 0.58, sides: hi ? 10 : 8 });
    // drooping sprays hanging off the rim
    const n = Math.max(4, Math.round(tier.ring * (1 - f))) + 3;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rnd() * 0.7 + t * 0.9;
      const rr = rad * (0.62 + rnd() * 0.14);
      const p = V(Math.cos(a) * rr, y + (rnd() - 0.5) * 0.015, Math.sin(a) * rr);
      const ax = norm3(V(Math.cos(a) * 0.9, -0.75, Math.sin(a) * 0.9));
      const ay = V(-Math.sin(a), 0, Math.cos(a));
      const nn = norm3(V(p.x, 0.45 * (0.25 + rad), p.z));
      const ao = 0.28 + 0.72 * Math.min(1, Math.pow(rr / (rad * 0.72 + 1e-3), 1.4)) * (0.78 + 0.22 * f);
      cards.push({ c: p, ax, ay, s: (rad * 0.42 + 0.09) * (hi ? 1 : 1.25), ao: Math.min(1, ao), n: nn, hue: [0.9 + rnd() * 0.2, 0.95 + rnd() * 0.1, 0.9 + rnd() * 0.15], tipUp: true });
    }
  }
  return { segs, cards, blobs, skirts, sp };
}

function buildModel(sp, lod, tierName) {
  const hiDetail = tierName !== 'low';
  const t = sp === 5
    ? (lod === 0 ? { tiers: hiDetail ? 11 : 8, ring: 10 } : { tiers: 8, ring: 6 })
    : (lod === 0 ? { cards: hiDetail ? 280 : 205 } : { cards: hiDetail ? 88 : 66 });
  return sp === 5 ? buildConifer(sp, lod, t) : buildDeciduous(sp, lod, t);
}

// ------------------------------------------------------------------ geometry from model
function modelGeometry(model) {
  const S = SPECIES[model.sp];
  const pos = [], nor = [], uv = [], col = [], aT = [], aC = [], idx = [];
  const bark = S.bark;
  const bu0 = S.birch ? 0.5 : 0.0;
  const bv0 = 1 - (BARK_Y + BARK_H * 0.1) / ATLAS_H, bv1 = 1 - (BARK_Y + BARK_H * 0.9) / ATLAS_H;
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpD = new THREE.Vector3(), tmpU = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpT = new THREE.Vector3();
  let flipV = 0;
  for (const sgm of model.segs) {
    const [x0, y0, z0, x1, y1, z1, r0, r1, seg] = sgm;
    flipV = 1 - flipV;   // each piece runs the bark picture the other way, so pieces meet on the same row of it
    tmpA.set(x0, y0, z0); tmpB.set(x1, y1, z1);
    tmpD.subVectors(tmpB, tmpA).normalize();
    if (tmpD.y > 0.9) tmpD.set(0, 1, 0);   // trunk pieces: level rings, so two pieces with a different lean still meet without a gap
    tmpT.set(0, 1, 0); if (Math.abs(tmpD.y) > 0.9) tmpT.set(1, 0, 0);
    tmpU.crossVectors(tmpD, tmpT).normalize(); tmpV.crossVectors(tmpD, tmpU);
    const base = pos.length / 3;
    for (let k = 0; k <= seg; k++) {
      const ang = k / seg * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
      const nx = tmpU.x * cs + tmpV.x * sn, ny = tmpU.y * cs + tmpV.y * sn, nz = tmpU.z * cs + tmpV.z * sn;
      for (let e = 0; e < 2; e++) {
        const r = e ? r1 : r0, px = (e ? x1 : x0) + nx * r, py = (e ? y1 : y0) + ny * r, pz = (e ? z1 : z0) + nz * r;
        pos.push(px, py, pz); nor.push(nx, ny, nz);
        uv.push(bu0 + 0.5 * (0.02 + 0.96 * k / seg), bv0 + (bv1 - bv0) * (flipV ? e : 1 - e));
        const sh = 0.78 + 0.22 * Math.min(1, (e ? y1 : y0) * 3);
        col.push(bark[0] * sh, bark[1] * sh, bark[2] * sh); aT.push(0, 0.9); aC.push(px, py, pz);
      }
    }
    for (let k = 0; k < seg; k++) { const i = base + k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
  }
  // opaque dark cores (ellipsoid lobes / drooping tier skirts): fill the crown so it reads as a solid mass
  const coreU = 0.25, coreV = bv0;
  const pushV = (x, y, z, nx, ny, nz, ao, k) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(coreU, coreV);
    col.push(0.2 * k * 2, 0.3 * k * 2, 0.12 * k * 2); aT.push(0.4, ao); aC.push(x, y, z);
  };
  for (const b of model.blobs || []) {
    const ico = new THREE.IcosahedronGeometry(1, b.detail);
    const ip = ico.attributes.position;
    const base0 = pos.length / 3;
    for (let i = 0; i < ip.count; i++) {
      const dx = ip.getX(i), dy = ip.getY(i), dz = ip.getZ(i);
      const x = b.c.x + dx * b.rx, y = b.c.y + dy * b.ry, z = b.c.z + dz * b.rz;
      const sph = norm3(V(x, (y - S.cy) / (S.ry || 0.4) * 0.8, z));
      pushV(x, y, z, sph.x, sph.y + 0.1, sph.z, 0.55 + 0.2 * Math.max(0, dy), 0.55);
      idx.push(base0 + i);
    }
    ico.dispose();
  }
  for (const k of model.skirts || []) {
    const sd = k.sides, base0 = pos.length / 3;
    pushV(0, k.y + k.h, 0, 0, 1, 0, 0.55, 0.5);
    for (let i = 0; i <= sd; i++) {
      const a = i / sd * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      pushV(cs * k.rad, k.y - k.h * 0.35, sn * k.rad, cs * 0.8, 0.6, sn * 0.8, 0.45, 0.5);
    }
    for (let i = 0; i < sd; i++) idx.push(base0, base0 + 1 + i, base0 + 2 + i);
  }
  // leaf cards
  const cell = S.cell, cx0 = (cell % 2) * CELL, cy0 = Math.floor(cell / 2) * CELL;
  const inset = 2;
  const u0 = (cx0 + inset) / ATLAS_W, u1 = (cx0 + CELL - inset) / ATLAS_W;
  const v0 = 1 - (cy0 + CELL - inset) / ATLAS_H, v1 = 1 - (cy0 + inset) / ATLAS_H;
  const cornerI = [-1, 1, 1, -1], cornerJ = [-1, -1, 1, 1];
  for (const cd of model.cards) {
    const base = pos.length / 3;
    for (let q = 0; q < 4; q++) {
      const i = cornerI[q], j = cornerJ[q];
      const x = cd.c.x + (cd.ax.x * i + cd.ay.x * j) * cd.s, y = cd.c.y + (cd.ax.y * i + cd.ay.y * j) * cd.s, z = cd.c.z + (cd.ax.z * i + cd.ay.z * j) * cd.s;
      pos.push(x, y, z);
      const n = cd.tipUp ? cd.n : norm3(V(x * 0.6 + cd.n.x * 0.4, (y - S.cy) / (S.ry || 0.4) * 0.5 * 0.6 + cd.n.y * 0.4, z * 0.6 + cd.n.z * 0.4));
      nor.push(n.x, n.y, n.z);
      uv.push(u0 + (i * 0.5 + 0.5) * (u1 - u0), v0 + (j * 0.5 + 0.5) * (v1 - v0));
      col.push(S.leaf[0] * cd.hue[0], S.leaf[1] * cd.hue[1], S.leaf[2] * cd.hue[2]);
      aT.push(1, cd.ao); aC.push(cd.c.x, cd.c.y, cd.c.z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 2));
  g.setAttribute('aC', new THREE.Float32BufferAttribute(aC, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 2);
  return g;
}

// ------------------------------------------------------------------ impostor bake (2D painter)
function bakeImpostors(model, atlasCv, tierName) {
  const cv = document.createElement('canvas');
  const COLS = VIEWS + 1;
  cv.width = TILE * COLS; cv.height = TILE * SP_COUNT;
  const g = cv.getContext('2d');
  // pre-shaded, species-tinted copies of the leaf cells (4 shade levels)
  const LV = [0.5, 0.68, 0.84, 1.0];
  const variants = [];
  const VS = 192;
  for (let sp = 0; sp < SP_COUNT; sp++) {
    const S = SPECIES[sp], arr = [];
    for (let l = 0; l < LV.length; l++) {
      const c = document.createElement('canvas'); c.width = c.height = VS;
      const x = c.getContext('2d');
      x.drawImage(atlasCv, (S.cell % 2) * CELL, Math.floor(S.cell / 2) * CELL, CELL, CELL, 0, 0, VS, VS);
      x.globalCompositeOperation = 'source-atop';
      const tc = (v) => Math.round(Math.min(1, Math.pow(v, 1 / 2.2)) * 255);
      x.globalAlpha = 0.28; x.fillStyle = `rgb(${tc(S.leaf[0] * 0.55)},${tc(S.leaf[1] * 0.75)},${tc(S.leaf[2] * 0.5)})`; x.fillRect(0, 0, VS, VS);
      x.globalAlpha = 1 - LV[l]; x.fillStyle = '#04100a'; x.fillRect(0, 0, VS, VS);
      arr.push(c);
    }
    variants.push(arr);
  }
  const sx = TILE / (2.3 * BAKE_R0);
  const coreCol = SPECIES.map((S) => `rgb(${Math.round(34 * S.leaf[0])},${Math.round(44 * S.leaf[1])},${Math.round(26 * S.leaf[2])})`);
  const items = [];
  for (let sp = 0; sp < SP_COUNT; sp++) {
    const m = model[sp];
    const S = SPECIES[sp];
    for (let v = 0; v <= VIEWS; v++) {
      const top = v === VIEWS;
      const phi = v / VIEWS * Math.PI * 2, E = top ? Math.PI / 2 : BAKE_ELEV;
      const cvx = Math.sin(phi) * Math.cos(E), cvy = Math.sin(E), cvz = Math.cos(phi) * Math.cos(E);
      let rx, ry, rz, ux, uy, uz;
      if (top) { rx = 1; ry = 0; rz = 0; ux = 0; uy = 0; uz = -1; }
      else {
        const l = Math.hypot(cvz, cvx); rx = cvz / l; ry = 0; rz = -cvx / l;
        ux = cvy * rz - cvz * ry; uy = cvz * rx - cvx * rz; uz = cvx * ry - cvy * rx; // up = c x right
      }
      const ox = v * TILE, oy = sp * TILE;
      g.save(); g.beginPath(); g.rect(ox, oy, TILE, TILE); g.clip();
      items.length = 0;
      const proj = (x, y, z) => {
        const wx = x * BAKE_R0, wz = z * BAKE_R0;
        const sxp = wx * rx + y * ry + wz * rz, syp = wx * ux + y * uy + wz * uz;
        const d = wx * cvx + y * cvy + wz * cvz;
        return [ox + TILE / 2 + sxp * sx, top ? oy + TILE / 2 - syp * sx : oy + TILE * (1 - syp / 1.05), d];
      };
      for (const s of m.segs) {
        const a = proj(s[0], s[1], s[2]), b = proj(s[3], s[4], s[5]);
        items.push({ d: (a[2] + b[2]) / 2, seg: s, a, b });
      }
      for (const c of m.cards) {
        const p = proj(c.c.x, c.c.y, c.c.z);
        items.push({ d: p[2], card: c, p });
      }
      for (const b of m.blobs) { const p = proj(b.c.x, b.c.y, b.c.z); items.push({ d: p[2] - 0.02, blob: b, p }); }
      for (const k of m.skirts) { const p = proj(0, k.y, 0); items.push({ d: p[2] - 0.02, skirt: k, p }); }
      items.sort((p, q) => p.d - q.d);
      for (const it of items) {
        if (it.blob) {
          const b = it.blob, p = it.p;
          const rxp = b.rx * 0.85 * BAKE_R0 * sx, ryp = b.ry * 0.85 * (top ? BAKE_R0 * sx : TILE / 1.05);
          g.fillStyle = coreCol[sp]; g.beginPath(); g.ellipse(p[0], p[1], rxp, top ? b.rz * 0.85 * BAKE_R0 * sx : ryp, 0, 0, 6.3); g.fill();
        } else if (it.skirt) {
          const k = it.skirt;
          g.fillStyle = coreCol[sp]; g.beginPath();
          const ap = proj(0, k.y + k.h, 0);
          g.moveTo(ap[0], ap[1]);
          for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2; const q = proj(Math.cos(a) * k.rad, k.y - k.h * 0.35, Math.sin(a) * k.rad); g.lineTo(q[0], q[1]); }
          g.closePath(); g.fill();
        } else if (it.seg) {
          const [a, b, s] = [it.a, it.b, it.seg];
          const wl = [s[6] * BAKE_R0 * sx * 2, s[7] * BAKE_R0 * sx * 2];
          const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
          if (L < 0.01 && top) continue;
          const nx = L > 0.01 ? -dy / L : 1, ny = L > 0.01 ? dx / L : 0;
          const bk = S.bark;
          const tcv = (q) => Math.round(Math.min(1, Math.pow(q * 0.9, 1 / 2.2)) * 255);
          g.fillStyle = `rgb(${tcv(bk[0])},${tcv(bk[1])},${tcv(bk[2])})`;
          g.beginPath();
          g.moveTo(a[0] + nx * wl[0] / 2, a[1] + ny * wl[0] / 2); g.lineTo(b[0] + nx * wl[1] / 2, b[1] + ny * wl[1] / 2);
          g.lineTo(b[0] - nx * wl[1] / 2, b[1] - ny * wl[1] / 2); g.lineTo(a[0] - nx * wl[0] / 2, a[1] - ny * wl[0] / 2); g.fill();
        } else {
          const c = it.card, p = it.p;
          const sh = Math.min(1, 0.55 * c.ao + 0.5);
          let lvl = 0; for (let l = 0; l < LV.length; l++) if (sh >= LV[l] - 0.08) lvl = l;
          const sA = c.s * BAKE_R0;
          const sxv = [(c.ax.x * rx + c.ax.z * rz) * sA * sx, (c.ax.x * ux + c.ax.y * uy + c.ax.z * uz) * sA * (top ? sx : TILE / 1.05) * (top ? -1 : -1)];
          const syv = [(c.ay.x * rx + c.ay.z * rz) * sA * sx, (c.ay.x * ux + c.ay.y * uy + c.ay.z * uz) * sA * (top ? sx : TILE / 1.05) * (top ? -1 : -1)];
          // note: ux,uy,uz dot uses full vector (x,y,z are unit space scaled by BAKE_R0 for x/z handled below)
          const axw = [c.ax.x * BAKE_R0, c.ax.y / BAKE_R0, c.ax.z * BAKE_R0];
          const ayw = [c.ay.x * BAKE_R0, c.ay.y / BAKE_R0, c.ay.z * BAKE_R0];
          // card half-extent in world units is s*R0 along each axis (isotropic); recompute properly
          const hx = [c.ax.x, c.ax.y, c.ax.z], hy = [c.ay.x, c.ay.y, c.ay.z];
          const pr = (v) => [(v[0] * rx + v[2] * rz) * sA * sx, (top ? -1 : -1) * (v[0] * ux + v[1] * uy + v[2] * uz) * sA * (top ? sx : TILE / 1.05)];
          const Sx = pr(hx), Sy = pr(hy);
          void sxv; void syv; void axw; void ayw;
          const k = 2 / VS;
          g.setTransform(Sx[0] * k, Sx[1] * k, -Sy[0] * k, -Sy[1] * k, p[0] - Sx[0] + Sy[0], p[1] - Sx[1] + Sy[1]);
          g.drawImage(variants[c.sp !== undefined ? c.sp : m.sp][lvl], 0, 0);
          g.setTransform(1, 0, 0, 1, 0, 0);
        }
      }
      g.restore();
    }
  }
  return bleedTexture(cv, 2);
}

// ------------------------------------------------------------------ shader snippets
const DITHER = 'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';

const WIND_VERT = /* glsl */`
  float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
  vec3 off = position - aC;
  // street trees: stretch the trunk and push the crown up (aTint.w = lift as a fraction of height)
  float Ls = aTint.w, yc = aC.y;
  float ym = yc < 0.25 ? yc * (0.25 + Ls) / 0.25 : 0.25 + Ls + (yc - 0.25) * (0.75 - Ls) / 0.75;
  transformed = vec3(aC.x, ym, aC.z) + off * vec3(1.0, sx / sy, 1.0);
  vec3 ip = instanceMatrix[3].xyz;
  bool hideTree = false;
  {
    // collapse the WHOLE tree instance (trunk, cores, skirts, cards) when the camera is inside/under its crown
    // or it stands on the camera->rider line, so no big solid piece ever fills the view
    vec3 cp = cameraPosition;
    float hd = length(ip.xz - cp.xz);
    vec3 rp = uRiderPos + vec3(0.0, 1.0, 0.0);
    vec2 ab = rp.xz - cp.xz; float L2 = max(dot(ab, ab), 1e-3);
    float tq = clamp(dot(ip.xz - cp.xz, ab) / L2, 0.0, 1.0);
    float ld = length(ip.xz - (cp.xz + ab * tq));
    // whole crown plus a 3 m margin: a broad conifer whose branches spread past the camera would otherwise fill the view
    // (the camera->rider check uses the crown's spread, so a roadside tree overhanging the sightline is hidden too)
    if (hd < 3.0 + 1.3 * sx || (tq < 1.0 && tq > 0.0 && ld < 1.2 + 1.05 * sx)) hideTree = true;
  }
  float ph = ip.x * 0.13 + ip.z * 0.17;
  {
    float hh = clamp(position.y, 0.0, 1.2);
    float sway = sin(uTime * 1.1 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.25 + 0.35;
    vec3 dW = vec3(uWind.x, 0.0, uWind.y) * sway * 0.014 * sy * hh * hh;
    vec3 ex = instanceMatrix[0].xyz / sx, ez = instanceMatrix[2].xyz / sx;
    transformed.x += dot(dW, ex) / sx; transformed.z += dot(dW, ez) / sx;
    float phc = dot(aC, vec3(7.1, 5.3, 6.7)) + ph;
    float amp = 0.010 * (0.5 + length(uWind)) * aT.x;
    transformed += vec3(sin(uTime * 4.7 + phc), sin(uTime * 6.1 + phc * 1.3) * 0.5 * sx / sy, cos(uTime * 5.3 + phc * 0.7)) * amp;
  }
  if (hideTree) transformed = vec3(0.0);
`;

// ------------------------------------------------------------------ main
function buildRoadTest(features, margin) {
  const RC = 32, rg = new Map(), segs = [];
  for (const r of features.roads || []) {
    if (r.tu || r.k === 'footway' || r.k === 'path' || r.k === 'stone' || r.k === 'steps' || r.k === 'cycleway' || r.k === 'track') continue;
    const hw = (r.w || 6) / 2 + margin;
    for (let k = 0; k + 1 < r.p.length; k++) {
      const a = r.p[k], b = r.p[k + 1];
      const si = segs.length; segs.push(a[0], a[2], b[0], b[2], hw);
      const x0 = Math.floor((Math.min(a[0], b[0]) - hw) / RC), x1 = Math.floor((Math.max(a[0], b[0]) + hw) / RC);
      const z0 = Math.floor((Math.min(a[2], b[2]) - hw) / RC), z1 = Math.floor((Math.max(a[2], b[2]) + hw) / RC);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) { const key = cx * 100003 + cz; let l = rg.get(key); if (!l) rg.set(key, l = []); l.push(si); }
    }
  }
  return (x, z) => {
    const l = rg.get(Math.floor(x / RC) * 100003 + Math.floor(z / RC));
    if (!l) return false;
    for (let q = 0; q < l.length; q++) {
      const o = l[q], ax = segs[o], az = segs[o + 1], bx = segs[o + 2], bz = segs[o + 3];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < segs[o + 4]) return true;
    }
    return false;
  };
}

export function createTrees(features, hf, opts) {
  const noise2 = (x, z, s) => {
    const gx = Math.floor(x / s), gz = Math.floor(z / s);
    let fx = x / s - gx, fz = z / s - gz; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash2(gx, gz), b = hash2(gx + 1, gz), c = hash2(gx, gz + 1), d = hash2(gx + 1, gz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const nearRoad = buildRoadTest(features, 7);
  // denser woodland: understorey / filler trees tucked between existing trees in woodland patches
  const trees = features.trees.slice();
  {
    const baseN = trees.length;
    for (let i = 0; i < baseN; i++) {
      const [x, , z, h, r] = trees[i];
      if (h < 6) continue;
      const patch = noise2(x, z, 150);
      const pr = patch > 0.6 ? 0.9 : patch > 0.5 ? 0.45 : 0.1;
      if (hash2(x * 2.1, z * 1.3) >= pr) continue;
      const cnt = patch > 0.6 ? 2 : 1;
      for (let q = 0; q < cnt; q++) {
        const ang = hash2(x * 3.3 + q, z * 1.7) * Math.PI * 2, dd = Math.max(r, 1.5) * (0.8 + 0.9 * hash2(z * 0.7, x * 1.9 + q));
        const ex = x + Math.cos(ang) * dd, ez = z + Math.sin(ang) * dd;
        if (nearRoad(ex, ez)) continue;
        const f = 0.42 + 0.3 * hash2(ex * 1.1, ez * 0.9);
        trees.push([ex, hf.sample(ex, ez), ez, h * f, Math.max(1.4, r * (0.7 + 0.5 * f))]);
      }
    }
  }
  // bridges: a riverbank tree is rooted metres below the deck, so its crown would poke up through the parapet and
  // over the carriageway. Drop any tree whose crown reaches the deck footprint (road + pavements) above deck level.
  {
    const decks = [];
    for (const r of features.roads || []) {
      if (!r.br || r.tu || r.p.length < 2 || r.k === 'footway' || r.k === 'path' || r.k === 'stone' || r.k === 'steps') continue;
      const hw = (r.w || 6) / 2 + 2.5;
      for (let k = 0; k + 1 < r.p.length; k++) decks.push(r.p[k], r.p[k + 1], hw);
    }
    if (decks.length) {
      const keep = [];
      for (const t of trees) {
        const [x, y, z, h, r] = t;
        const crown = Math.min(h * 0.75, Math.max(1.3, r * 1.12 + 0.45)) + 1.0;
        let hit = false;
        for (let q = 0; q < decks.length && !hit; q += 3) {
          const a = decks[q], b = decks[q + 1];
          const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz;
          let u = L2 > 0 ? ((x - a[0]) * dx + (z - a[2]) * dz) / L2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
          if (Math.hypot(a[0] + dx * u - x, a[2] + dz * u - z) > decks[q + 2] + crown) continue;
          const deckY = a[1] + (b[1] - a[1]) * u;
          if (y + h > deckY - 0.5) hit = true;
        }
        if (!hit) keep.push(t);
      }
      trees.length = 0; trees.push(...keep);
    }
  }
  const N = trees.length;
  const tx = new Float32Array(N), ty = new Float32Array(N), tz = new Float32Array(N), th = new Float32Array(N), tr = new Float32Array(N);
  const tsp = new Uint8Array(N);
  const ttint = new Float32Array(N * 3);
  const tlift = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const [x, y, z, h, r] = trees[i];
    tx[i] = x; ty[i] = y; tz[i] = z; th[i] = Math.max(2.5, h); tr[i] = Math.min(h * 0.75, Math.max(1.3, r * 1.12 + 0.45));
    const hs = hash2(x, z), hu = hash2(z * 1.9 + 3, x * 0.7);
    const patch = noise2(x, z, 150);
    const conBias = patch > 0.64 ? 0.14 : patch > 0.54 ? 0.07 : 0.03;   // Yorkshire parks and valley woods: oak, beech, ash, birch, sycamore
    const narrow = tr[i] < th[i] * 0.22;
    let sp;
    if (hs < conBias || (narrow && hash2(x * 0.3, z * 0.9) < 0.18)) sp = 5;
    else {
      const small = th[i] < 8;
      const u = hu;
      if (small && u < 0.35) sp = 3;
      else if (u < 0.28) sp = 0;
      else if (u < 0.50) sp = 1;
      else if (u < 0.70) sp = 2;
      else if (u < 0.82) sp = 3;
      else sp = 4;
    }
    tsp[i] = sp;
    // tint (multiplies leaf colour): healthy greens, a few trees touched by early autumn
    const a = hash2(x * 0.37, z * 0.71), b = hash2(x * 1.3 + 9, z * 0.2), c = hash2(z * 0.9, x * 1.1 + 5);
    let r0 = 0.96 + 0.10 * b, g0 = 1.0 + 0.06 * c, b0 = 0.92 + 0.12 * a;
    if (sp !== 5) {
      const au = sp === 3 ? 0.80 : 0.90;
      if (a > au) { const k = 0.35 + 0.35 * b; r0 += (1.5 - r0) * k; g0 += (1.02 - g0) * k; b0 += (0.55 - b0) * k; }
      else if (a > au - 0.12) { const k = 0.25; r0 += (1.2 - r0) * k; g0 += (1.04 - g0) * k; b0 += (0.78 - b0) * k; }
    }
    ttint[i * 3] = r0; ttint[i * 3 + 1] = g0; ttint[i * 3 + 2] = b0;
  }
  // roadside trees get a clear stem (~4 m under the canopy) like real street trees
  for (let i = 0; i < N; i++) {
    if (tsp[i] !== 5 && nearRoad(tx[i], tz[i])) tlift[i] = Math.min(0.3, Math.max(0, (4.2 - 0.28 * th[i]) / th[i]));
  }
  // spatial grid
  const CELLW = 64;
  const gx = Math.ceil(hf.width / CELLW) + 1, gz = Math.ceil(hf.depth / CELLW) + 1;
  const cellStart = new Int32Array(gx * gz + 1);
  const cellOf = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const cx = Math.min(gx - 1, Math.max(0, Math.floor((tx[i] - hf.x0) / CELLW)));
    const cz = Math.min(gz - 1, Math.max(0, Math.floor((tz[i] - hf.z0) / CELLW)));
    cellOf[i] = cz * gx + cx; cellStart[cellOf[i] + 1]++;
  }
  for (let c = 0; c < gx * gz; c++) cellStart[c + 1] += cellStart[c];
  const order = new Int32Array(N); const fill = cellStart.slice(0, gx * gz);
  for (let i = 0; i < N; i++) order[fill[cellOf[i]]++] = i;

  const { tex: leafTex, cv: atlasCv } = getAtlas();
  const group = new THREE.Group(); group.name = 'trees';

  const models0 = [], models1 = [];
  for (let s = 0; s < SP_COUNT; s++) { models0.push(buildModel(s, 0, opts.tier)); models1.push(buildModel(s, 1, opts.tier)); }
  const geo0 = models0.map(modelGeometry), geo1 = models1.map(modelGeometry);
  const impTex = bakeImpostors(models0, atlasCv, opts.tier);

  const fadeBand = 30;
  const uNear = { value: opts.nearRadius };
  const uD0 = { value: Math.max(60, opts.nearRadius * 0.6) };

  function makeMat(lod) {
    const mat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1.0, metalness: 0, envMapIntensity: 0.5, color: 0xffffff, vertexColors: true });
    patchMaterial(mat, {
      key: 'treesL' + lod, uniforms: { uNear, uD0, uFoliage: { value: leafTex } },
      vertexPars: `attribute vec2 aT; attribute vec3 aC; attribute vec4 aTint; varying vec2 vT; flat varying vec3 vTint; flat varying vec3 vCW; flat varying float vCR; flat varying float vIDist; flat varying float vIH; uniform vec3 uRiderPos; uniform float uTime; uniform float uNear; uniform float uD0; uniform vec2 uWind;`,
      vertex: {
        begin_vertex: `$
          vT = aT; vTint = aTint.rgb;
          ${WIND_VERT}
          vCW = (modelMatrix * instanceMatrix * vec4(aC.x, ym, aC.z, 1.0)).xyz; vCR = sx;
          vIDist = distance(ip, cameraPosition);
          // per-tree switch threshold (same hash as the impostors) so each tree swaps LOD as a whole — no per-pixel dot pattern
          vIH = fract(sin(dot(floor(ip.xz * 10.0) * 0.1, vec2(12.9898, 78.233))) * 43758.5453);
          // the other level of detail is showing all of this tree: drop it here instead of shading and discarding every
          // leaf (near trees are in both lists, because the simpler one casts their shadows)
          { float f0 = smoothstep(uD0 - 20.0, uD0 + 20.0, vIDist + (vIH - 0.5) * 12.0); if (${lod === 0 ? 'f0 >= 1.0' : 'f0 <= 0.0'}) transformed = vec3(0.0); }`,
      },
      fragmentPars: `${FOLIAGE_GLSL} ${GRID_GLSL} ${OCC_GLSL} varying vec2 vT; flat varying vec3 vTint; flat varying vec3 vCW; flat varying float vCR; flat varying float vIDist; flat varying float vIH; uniform float uNear; uniform float uD0; uniform vec3 uSkyAmb; float hbSun;`,
      fragment: {
        opaque_fragment: '$\n gl_FragColor.a = 0.4;   // marks leaves for the contact-shading pass (render/post.js)',
        map_fragment: `$
          {
            float fFar = smoothstep(uNear - ${fadeBand.toFixed(1)}, uNear, vIDist);
            // gradual near<->mid swap over ~30 m: individual leaf clusters swap one by one (per-cluster hash,
            // staggered per tree), with a small overlap so the crown never thins — no screen-space dots, no pop
            float f0 = smoothstep(uD0 - 20.0, uD0 + 20.0, vIDist + (vIH - 0.5) * 12.0);
            float hc = fract(sin(dot(floor(vCW * 4.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            float ov = 0.48 * f0 * (1.0 - f0);   // overlap only inside the band (0 at both ends)
            float ovF = 0.48 * fFar * (1.0 - fFar);
            ${lod === 0 ? 'if (hc < f0 - ov) discard;' : 'if (hc >= f0 + ov || hc < fFar - ovF) discard;'}
            {
              // near-camera / camera-to-rider clearing: whole leaf cards are hidden by a per-card hash
              // (no screen-door veil); trunk and core pieces just get a hard cut-out
              vec3 cv = vCW - cameraPosition;
              float dc = length(cv);
              float hh = fract(sin(dot(vCW, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
              vec3 cr = uRiderPos + vec3(0.0, 1.0, 0.0) - cameraPosition;
              float Lr = length(cr); vec3 dr = cr / max(Lr, 1e-3);
              if (vT.x > 0.9) {
                float tr_ = dot(cv, dr);
                if (dc < 3.0 + 0.3 * vCR + 3.5 * hh) discard;
                if (tr_ > 0.0 && tr_ < Lr - 1.0 && length(cv - dr * tr_) < 3.4 + 0.6 * vCR + 1.6 * hh) discard;
                { vec3 pv = vAerialWorld - cameraPosition; float tp = dot(pv, dr); if (tp > 0.0 && tp < Lr - 0.5 && length(pv - dr * tp) < 2.6) discard; }
              } else {
                vec3 fv = vAerialWorld - cameraPosition;
                float tf = dot(fv, dr);
                // (the heart of a crown goes wherever its leaf cards have gone, or it would hang there as a bare ball)
                float isCore = step(0.25, vT.x);
                if (length(fv) < 2.0 + isCore * (5.5 + 0.3 * vCR)) discard;
                if (tf > 0.0 && tf < Lr - 1.0 && length(fv - dr * tf) < 1.4 + isCore * (4.0 + 0.6 * vCR)) discard;
              }
            }
          }
          diffuseColor.rgb *= mix(vec3(1.0), vTint, vT.x);
          // painterly value structure: deep blue-green interior, rich mid greens outside
          diffuseColor.rgb *= mix(vec3(0.46, 0.60, 0.46), vec3(1.0), smoothstep(0.12, 0.85, vT.y));
          // the solid heart of a crown, seen through gaps: shaded leaves, not a plain green ball
          if (vT.x > 0.25 && vT.x < 0.6) diffuseColor.rgb = foliageSurface(vAerialWorld, vec2(0.0, 0.1111), 1.1, vTint * vec3(0.85, 0.88, 0.75)).rgb + vec3(0.010, 0.017, 0.005);`,
        // mip-aware alpha test: mipmapping averages leaf alpha down at distance, which made crown edges
        // break up into speckle; boosting alpha with mip level keeps far foliage solid and clean-edged
        alphatest_fragment: `
          {
            vec2 tsz = vec2(textureSize(map, 0));
            vec2 ddx = dFdx(vMapUv * tsz), ddy = dFdy(vMapUv * tsz);
            float mipL = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
            diffuseColor.a *= 1.0 + 0.32 * mipL;
          }
          if (diffuseColor.a < alphaTest) discard;`,
        lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;'),
        // double-sided leaf cards keep their (spherical) normal on both faces for soft crown shading
        normal_fragment_begin: `
          float faceDirection = 1.0;
          vec3 normal = normalize(vNormal);
          vec3 nonPerturbedNormal = normal;
          hbSun = texture2D(uShadowBake, gridUV(vAerialWorld.xz)).r;`,
        aomap_fragment: `float tao = mix(1.0, vT.y, 0.8);
          reflectedLight.indirectDiffuse *= tao; reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(1.06, 1.02, 0.84), smoothstep(0.55, 1.0, vT.y)) * mix(1.0, vT.y, 0.7); reflectedLight.indirectSpecular *= tao; reflectedLight.directSpecular *= 0.15; /* no plastic glare on leaves towards the sun */
          reflectedLight.indirectDiffuse += diffuseColor.rgb * uSkyAmb * 0.45; /* min ambient: shaded canopy never goes pure black */
          {
            vec3 vd = normalize(vAerialWorld - cameraPosition);
            float back = pow(max(dot(vd, uSunDir), 0.0), 4.0) * vT.x * hbSun;
            // backlit translucency: yellow-green glow, stronger on thin outer leaves
            reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.95, 1.1, 0.42) * uSunColor * back * (0.35 + 0.65 * vT.y) * 1.0;
            // soft wrap light so the shaded side stays lush rather than muddy
            float wrap = clamp(dot(normal, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * wrap * wrap * 0.06 * hbSun * vT.x * vT.y;
          }`,
      },
    });
    return mat;
  }
  const mat0 = makeMat(0), mat1 = makeMat(1);

  // shadow caster: same card isotropy / sway as the visible material
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide });
  depthMat.customProgramCacheKey = () => 'hb-treesDepth';
  const uMainCam = { value: new THREE.Vector3(1e9, 0, 0) };
  depthMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: U.uTime, uWind: U.uWind, uMainCam, uRiderPos: U.uRiderPos });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aT; attribute vec3 aC; attribute vec4 aTint; uniform vec3 uRiderPos; uniform vec3 uMainCam; uniform float uTime; uniform vec2 uWind; flat varying vec3 vCW; flat varying float vCR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND_VERT.replace('cameraPosition', 'uMainCam') + '\n vCW = (modelMatrix * instanceMatrix * vec4(aC.x, ym, aC.z, 1.0)).xyz; vCR = sx;');
    // no shadows from foliage right next to the camera or on the camera-to-rider line (they would speckle the rider / road)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying vec3 vCW; flat varying float vCR; uniform vec3 uMainCam; uniform vec3 uRiderPos;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        {
          vec3 cv = vCW - uMainCam; float dc = length(cv);
          vec3 cr = uRiderPos + vec3(0.0, 1.0, 0.0) - uMainCam; float Lr = length(cr); vec3 dr = cr / max(Lr, 1e-3);
          float tq = dot(cv, dr);
          if (dc < 9.0 + 0.3 * vCR) discard;
          if (tq > 0.0 && tq < Lr - 1.0 && length(cv - dr * tq) < 2.6 + 0.45 * vCR) discard;
        }`);
  };

  const MAXN = opts.maxNear;
  const mkMesh = (geo, mat) => {
    const m = new THREE.InstancedMesh(geo, mat, MAXN);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const ta = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4);
    ta.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aTint', ta);
    m.userData.tint = ta;
    m.count = 0; m.frustumCulled = false;
    m.castShadow = true; m.receiveShadow = true;
    m.customDepthMaterial = depthMat;
    group.add(m);
    return m;
  };
  const meshes0 = geo0.map((g) => { const m = mkMesh(g, mat0); m.castShadow = false; m.receiveShadow = false; /* LOD1 is the caster: LOD0 receiving it self-shadows to black */ return m; });
  // LOD1 still casts shadows but no longer receives real-time ones, so it is lit exactly like LOD0
  // (baked sun term only) and the LOD swap doesn't change the tree's brightness/style
  const meshes1 = geo1.map((g) => { const m = mkMesh(g, mat1); m.receiveShadow = false; return m; });

  // --- far impostors (all trees)
  const farGeo = new THREE.InstancedBufferGeometry();
  farGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  farGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const a1 = new Float32Array(N * 4), a2 = new Float32Array(N * 4), a3 = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    a1[i * 4] = tx[i]; a1[i * 4 + 1] = ty[i] - 0.3; a1[i * 4 + 2] = tz[i]; a1[i * 4 + 3] = th[i];
    a2[i * 4] = tr[i]; a2[i * 4 + 1] = tsp[i]; a2[i * 4 + 2] = hash2(tx[i] * 0.9, tz[i] * 1.7); a2[i * 4 + 3] = 0;
    a3[i * 3] = ttint[i * 3]; a3[i * 3 + 1] = ttint[i * 3 + 1]; a3[i * 3 + 2] = ttint[i * 3 + 2];
  }
  farGeo.setAttribute('aA', new THREE.InstancedBufferAttribute(a1, 4));
  farGeo.setAttribute('aB', new THREE.InstancedBufferAttribute(a2, 4));
  farGeo.setAttribute('aD', new THREE.InstancedBufferAttribute(a3, 3));
  farGeo.instanceCount = N;
  farGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const farMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uImp: { value: impTex }, uNear },
    vertexShader: /* glsl */`
      #include <common>
      attribute vec4 aA; attribute vec4 aB; attribute vec3 aD;
      uniform float uNear; uniform vec3 uSunDir; uniform float uTime; uniform vec2 uWind;
      ${GRID_GLSL}
      varying vec2 vUv; varying vec3 vWorld; flat varying vec3 vTint; varying float vFade; varying vec3 vRight; varying vec3 vUp; varying vec3 vFwd; varying float vSun; varying float vSp; varying float vAz; varying float vElev; flat varying float vIH;
      void main() {
        vec3 base = aA.xyz; float h = aA.w; float r = aB.x;
        vIH = fract(sin(dot(floor(base.xz * 10.0) * 0.1, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 cc = base + vec3(0.0, h * 0.55, 0.0);
        vec3 dir = normalize(cameraPosition - cc);
        float elevF = smoothstep(0.5, 0.95, dir.y);
        vec3 hd = normalize(vec3(dir.x, 0.0, dir.z) + vec3(1e-4, 0.0, 1e-4));
        vec3 right = vec3(hd.z, 0.0, -hd.x);
        vec3 up3 = normalize(cross(dir, right));
        vec3 upq = normalize(mix(vec3(0.0, 1.0, 0.0), up3, elevF));
        float w = r * 1.15;
        float H = mix(h * 1.05, 2.3 * r, elevF);
        vec3 ctr = mix(base + vec3(0.0, H * 0.5, 0.0), cc, elevF);
        // light sway so far trees are not frozen
        float ph = base.x * 0.13 + base.z * 0.17;
        vec3 p = ctr + right * position.x * w + upq * (position.y - 0.5) * H;
        p.xz += uWind * (sin(uTime * 1.1 + ph) * 0.6 + 0.35) * 0.012 * h * position.y * position.y;
        vUv = vec2(position.x * 0.5 + 0.5, position.y);
        vRight = right; vUp = upq; vFwd = dir;
        vWorld = p; vTint = aD;
        vFade = smoothstep(uNear - 30.0, uNear, distance(base, cameraPosition));
        vSp = aB.y; vAz = atan(dir.x, dir.z); vElev = elevF;
        vSun = texture2D(uShadowBake, gridUV(base.xz)).r;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        if (vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      uniform sampler2D uImp; uniform float uSunI; uniform vec3 uSkyAmb;
      ${AERIAL_GLSL}
      ${DITHER}
      varying vec2 vUv; varying vec3 vWorld; flat varying vec3 vTint; varying float vFade; varying vec3 vRight; varying vec3 vUp; varying vec3 vFwd; varying float vSun; varying float vSp; varying float vAz; varying float vElev; flat varying float vIH;
      void main() {
        // gradual mid->far swap: the impostor appears in leaf-cluster-sized blobs (object space, not screen
        // dots) while the 3D tree's clusters drop out, with a little overlap so the crown never thins
        {
          float blob = fract(sin(dot(floor(vUv * vec2(5.0, 7.0)) + vIH * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
          float ovI = 0.48 * vFade * (1.0 - vFade);
          if (blob > vFade + ovI) discard;
        }
        // pick the nearest of the 8 baked side views, or the top view, per tree (no per-pixel noise)
        float f = vAz / 6.2831853 * ${VIEWS.toFixed(1)}; f = f - floor(f / ${VIEWS.toFixed(1)}) * ${VIEWS.toFixed(1)};
        float view = mod(floor(f + 0.5), ${VIEWS.toFixed(1)});
        bool top = vElev > 0.5;
        if (top) view = ${VIEWS.toFixed(1)};
        vec2 uv = vec2((view + clamp(vUv.x, 0.006, 0.994)) / ${(VIEWS + 1).toFixed(1)}, 1.0 - (vSp + 1.0 - clamp(vUv.y, 0.003, 0.997)) / ${SP_COUNT.toFixed(1)});
        vec4 t = texture2D(uImp, uv);
        if (t.a < 0.42) discard;
        vec3 alb = t.rgb * mix(vec3(1.0), vTint, step(0.0, vSp - 4.5) < 0.5 ? 1.0 : 0.0);
        // darker underside / deep interior, soft sunlit top
        alb *= mix(0.55, 1.08, smoothstep(0.12, 0.8, vUv.y));
        vec2 q = vec2(vUv.x * 2.0 - 1.0, (vUv.y - 0.5) * 2.0);
        float z = sqrt(max(0.0, 1.0 - dot(q, q) * 0.7));
        vec3 n = normalize(vRight * q.x * 0.9 + vUp * q.y * 0.7 + vFwd * z);
        n = normalize(n + vec3(0.0, 0.15, 0.0));
        float edge = clamp(dot(q, q), 0.0, 1.0);
        float ndl = max(dot(n, uSunDir), 0.0);
        vec3 vd = normalize(vWorld - cameraPosition);
        float back = pow(max(dot(vd, uSunDir), 0.0), 4.0) * 0.3;
        float wrap = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = alb * (uSunColor * uSunI * (ndl * 0.85 + wrap * wrap * 0.1 + back) * vSun * 0.3183 * 0.68 + uSkyAmb * 0.42 * (0.4 + 0.6 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0)));
        col = applyAerial(col, vWorld);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const far = new THREE.Mesh(farGeo, farMat);
  far.frustumCulled = false;
  group.add(far);

  // --- soft dark contact-shadow blob under every near tree (grounds trees on the grass)
  const GCAP = MAXN * 2;
  const gArr = new Float32Array(GCAP * 4);
  const gAttr = new THREE.InstancedBufferAttribute(gArr, 4); gAttr.setUsage(THREE.DynamicDrawUsage);
  const gGeo = new THREE.InstancedBufferGeometry();
  gGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  gGeo.setIndex([0, 2, 1, 0, 3, 2]);
  gGeo.setAttribute('aG', gAttr);
  gGeo.instanceCount = 0;
  gGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const gMat = new THREE.ShaderMaterial({
    uniforms: { uNear },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */`
      attribute vec4 aG; uniform float uNear; varying vec2 vP; varying float vA;
      void main() {
        vP = position.xz;
        vec3 w = aG.xyz + vec3(position.x * aG.w, 0.12, position.z * aG.w);
        float d = distance(aG.xz, cameraPosition.xz);
        vA = 1.0 - smoothstep(uNear - 40.0, uNear, d);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying float vA;
      void main() {
        float r = length(vP);
        float a = pow(clamp(1.0 - r, 0.0, 1.0), 1.4) * 0.42 * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(0.012, 0.03, 0.012, a);
      }`,
  });
  const gMesh = new THREE.Mesh(gGeo, gMat); gMesh.frustumCulled = false; gMesh.renderOrder = 2;
  group.add(gMesh);

  // --- near set maintenance (no allocations)
  const last = new THREE.Vector3(1e9, 0, 0);
  const cnt0 = new Int32Array(SP_COUNT), cnt1 = new Int32Array(SP_COUNT);
  function put(m, n, i) {
    const e = m.instanceMatrix.array, o = n * 16;
    const ang = hash2(tx[i], tz[i] * 3.1) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
    const r = tr[i], h = th[i];
    e[o] = r * cs; e[o + 1] = 0; e[o + 2] = -r * sn; e[o + 3] = 0;
    e[o + 4] = 0; e[o + 5] = h; e[o + 6] = 0; e[o + 7] = 0;
    e[o + 8] = r * sn; e[o + 9] = 0; e[o + 10] = r * cs; e[o + 11] = 0;
    e[o + 12] = tx[i]; e[o + 13] = ty[i] - 0.3; e[o + 14] = tz[i]; e[o + 15] = 1;
    const ta = m.userData.tint.array;
    ta[n * 4] = ttint[i * 3]; ta[n * 4 + 1] = ttint[i * 3 + 1]; ta[n * 4 + 2] = ttint[i * 3 + 2]; ta[n * 4 + 3] = tlift[i];
  }
  function rebuild(cam) {
    cnt0.fill(0); cnt1.fill(0);
    let gn = 0;
    const R = uNear.value + 5, R2 = R * R;
    const d0 = uD0.value, in0 = (d0 + 40) * (d0 + 40), in1 = 0; // covers the ±15 m swap band + per-tree stagger + rebuild slack // LOD1 also holds the near trees: it is the shadow caster for all of them (LOD0 casts none -> fewer draw calls)
    const cx0 = Math.max(0, Math.floor((cam.x - R - hf.x0) / CELLW)), cx1 = Math.min(gx - 1, Math.floor((cam.x + R - hf.x0) / CELLW));
    const cz0 = Math.max(0, Math.floor((cam.z - R - hf.z0) / CELLW)), cz1 = Math.min(gz - 1, Math.floor((cam.z + R - hf.z0) / CELLW));
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = cz * gx + cx;
      for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
        const i = order[k];
        const dx = tx[i] - cam.x, dz = tz[i] - cam.z, d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        const sp = tsp[i];
        if (gn < GCAP) { const o = gn++ * 4; gArr[o] = tx[i]; gArr[o + 1] = ty[i]; gArr[o + 2] = tz[i]; gArr[o + 3] = Math.max(1.2, tr[i] * (sp === 5 ? 0.9 : 1.15)); }
        if (d2 < in0 && cnt0[sp] < MAXN) put(meshes0[sp], cnt0[sp]++, i);
        if (d2 >= in1 && cnt1[sp] < MAXN) put(meshes1[sp], cnt1[sp]++, i);
      }
    }
    gGeo.instanceCount = gn; gAttr.clearUpdateRanges(); gAttr.addUpdateRange(0, gn * 4); gAttr.needsUpdate = true;
    for (let v = 0; v < SP_COUNT; v++) {
      for (let l = 0; l < 2; l++) {
        const m = l ? meshes1[v] : meshes0[v], n = l ? cnt1[v] : cnt0[v];
        m.count = n; m.visible = n > 0;
        m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
        const ta = m.userData.tint;
        ta.clearUpdateRanges(); ta.addUpdateRange(0, n * 4); ta.needsUpdate = true;
      }
    }
  }
  return {
    group, count: N, farMaterial: farMat,
    setNearRadius(r) { uNear.value = r; uD0.value = Math.max(60, r * 0.6); last.set(1e9, 0, 0); },
    update(cam) {
      uMainCam.value.copy(cam);
      const dx = cam.x - last.x, dz = cam.z - last.z;
      if (dx * dx + dz * dz > 36) { rebuild(cam); last.copy(cam); }
    },
  };
}
