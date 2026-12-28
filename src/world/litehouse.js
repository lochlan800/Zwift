import * as THREE from 'three';
import { MAS } from './masonry.js';
import { PAINTS } from './rows.js';
import { SIGN_GLSL } from './shops.js';

// The light paints (render/lite.js) of houses: walls, roofs, windows, doors, shop fronts and what stands out of a wall.
// The full paint (housepaint.js, glass.js, trim.js) chooses brick, stone, slate, soot and trimmings with many small sums at every dot of the
// picture. Here that choice is made once for every way of building a house and kept in a table; a corner looks up its line, and a dot
// has only the photograph, one blotch of weather, the shade under the eaves and at the foot, and the windows left to do.

const f4 = (x) => x.toFixed(4), v3 = (c) => `vec3(${c.map(f4).join(', ')})`;
const hb = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
// masonry.js: metres one photograph spans, its average colour
const SIZE = [[1.42, 1.50], [1.05, 1.05], [0.98, 1.09], [1.62, 1.62], [2.9, 2.9], [1.62, 1.50], [1.7, 1.7], [2.4, 2.4], [3.0, 2.69], [2.75, 2.05], [7.6, 9.0], [1.6, 1.6]];
const MEAN = [[0.2766, 0.1379, 0.0858], [0.1549, 0.0999, 0.0832], [0.3148, 0.1729, 0.0955], [0.4500, 0.3498, 0.2475], [0.2307, 0.1924, 0.1310], [0.3774, 0.2892, 0.1766], [0.2731, 0.2515, 0.1885], [0.1928, 0.1994, 0.1979], [0.1622, 0.1559, 0.1372], [0.2537, 0.1848, 0.1286], [0.1096, 0.1063, 0.0975], [0.0655, 0.0985, 0.0278]];
const DASH = MEAN[MAS.dash], mul = (c, k) => c.map((v, i) => v * (Array.isArray(k) ? k[i] : k)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// ---------------------------------------------------------------- the table: one column for every way of building (colour + 16 old + 32 x look), two rows for every kind of surface
// first row: colour over the photograph's average, number of the photograph. second: colour of the dressed stone beside it, how strongly the photograph shows and how much soot or moss
const WALL = 0, CHIM = 1, ROOF = 2, ROOFS = 3 /* .. 6: the four roofs of the houses along the ride */, BOARD = 7, RIDGE = 8, CAP = 9, FLAT = 10, DARK = 11, METAL = 12, POT = 13, KIND = 16;   // KIND: rows of one kind of house / 2
function lineOf(cb, kc, m) {
  const look = cb >> 5, craw = cb & 31, old = craw >= 16, c = old ? craw - 16 : craw, church = kc === 1, mill = kc === 2, ind = kc === 3, st = c === 4 || c === 5 || c === 9, plain = (col, dirt = 0) => ({ col, l: MAS.dash, s: 0, dirt, trim: [0.3, 0.28, 0.24] });
  if (m === WALL || m === CHIM) {
    const chim = m === CHIM, stone = (st || church) && !chim, rend = (c === 6 || c === 7 || c === 10 || c === 11) && !chim, fk = look * 3.1 + c, h1 = hb(fk + 0.7), h2 = hb(fk * 1.7 + 2.9), h3 = hb(fk * 2.3 + 5.1); let l, t, s = 1;
    if (stone) { l = church ? MAS.ashlar : c === 5 ? (h1 < 0.55 ? MAS.rubble : MAS.pitch) : c === 9 ? (h1 < 0.7 ? MAS.pitch : MAS.ashlar) : h1 < 0.75 ? MAS.pitch : MAS.rubble; t = church ? [0.225, 0.190, 0.138] : c === 4 ? [0.250, 0.218, 0.165] : c === 5 ? [0.158, 0.141, 0.113] : [0.330, 0.270, 0.185]; }
    else if (rend) { l = MAS.dash; s = 0.26; t = c === 10 ? [0.56, 0.53, 0.46] : c === 11 ? [0.255, 0.265, 0.27] : c === 6 ? [0.42, 0.385, 0.31] : [0.40, 0.385, 0.35]; }
    else {
      l = mill || chim || (old && h1 < 0.42) ? MAS.sooty : old || (c === 0 && h1 < 0.5) || c === 8 ? MAS.brick : MAS.stock;
      t = c === 0 ? [0.225, 0.118, 0.080] : c === 1 ? [0.205, 0.116, 0.086] : c === 2 ? [0.130, 0.077, 0.060] : c === 3 ? [0.300, 0.190, 0.128] : c === 8 ? [0.262, 0.116, 0.076] : [0.21, 0.12, 0.085]; if (chim) t = c >= 4 && c <= 5 ? [0.20, 0.165, 0.12] : [0.17, 0.105, 0.078];
    }
    if (ind && !chim) return { ...plain(h1 < 0.34 ? [0.300, 0.320, 0.320] : h1 < 0.50 ? [0.100, 0.140, 0.112] : h1 < 0.66 ? [0.080, 0.120, 0.195] : h1 < 0.86 ? [0.420, 0.405, 0.350] : [0.160, 0.172, 0.180], 0.05), l: MAS.stock, trim: [0.30, 0.31, 0.315] };   // coloured sheets (their photograph is for the bricks below them)
    t = mul(mul(t, 0.86 + 0.28 * h2), mix([1.05, 1.0, 0.93], [0.95, 1.0, 1.07], h3));
    const dress = (c === 8 || c === 9) && !chim; let d = stone ? mul(t, 1.18) : old ? (h2 < 0.55 ? [0.285, 0.240, 0.170] : h2 < 0.80 ? [0.54, 0.52, 0.46] : h2 < 0.90 ? [0.50, 0.44, 0.31] : [0.045, 0.045, 0.047]) : h2 < 0.6 ? [0.34, 0.325, 0.285] : [0.52, 0.51, 0.475]; if (old && !dress) d = mul(d, 0.82);
    // soot: evenly over the whole wall, and in blotches
    const less = c === 9 ? 0.55 : c === 10 ? 0.3 : 1, base = old ? (stone ? 0.24 : 0.10) + (chim ? 0.2 : 0) : 0, blot = old ? (stone ? 0.38 : rend ? 0.10 : 0.22) : 0.08; return { col: mul(t, (1 - base * less) * 0.97), l, s, dirt: blot * less, trim: d };
  }
  if (m === ROOF || (m >= ROOFS && m < ROOFS + 4)) {
    const fk = look * 3.1 + c, h1 = hb(fk + 9.7), h2 = hb(fk * 1.7 + 12.9), rk = m - ROOFS; let l, t;
    if (m > ROOF) { if (rk === 0) { l = MAS.slate; t = h2 < 0.6 ? [0.092, 0.097, 0.106] : [0.112, 0.112, 0.110]; } else if (rk === 1) { l = MAS.plain; t = [0.150, 0.134, 0.104]; } else if (rk === 2) { l = MAS.plain; t = h2 < 0.4 ? [0.185, 0.088, 0.058] : [0.135, 0.080, 0.060]; } else { l = MAS.conc; t = h2 < 0.4 ? [0.110, 0.102, 0.094] : h2 < 0.75 ? [0.142, 0.094, 0.072] : [0.076, 0.076, 0.078]; } }
    else if (st || church || mill || (old && h1 < 0.75) || c === 2) { l = st && old && h1 < 0.4 ? MAS.plain : MAS.slate; t = l === MAS.plain ? [0.150, 0.138, 0.112] : h2 < 0.6 ? [0.108, 0.114, 0.124] : [0.130, 0.130, 0.128]; }
    else if (c === 0 || c === 3 || c === 8 || old) { l = h1 < 0.72 ? MAS.plain : MAS.pantile; t = h2 < 0.35 ? [0.205, 0.098, 0.064] : h2 < 0.75 ? [0.150, 0.088, 0.064] : [0.110, 0.074, 0.060]; }
    else { l = MAS.conc; t = h2 < 0.4 ? [0.112, 0.104, 0.096] : h2 < 0.75 ? [0.150, 0.098, 0.074] : [0.078, 0.078, 0.080]; }
    if (ind) return plain([0.15, 0.155, 0.16], 0.10); return { col: t, l, s: 1, dirt: old ? 0.42 : 0.18, trim: [0.05, 0.05, 0.05] };
  }
  const h = hb(look * 7.7 + 3.0 + c);
  if (m === BOARD) return plain(old ? (st ? [0.17, 0.15, 0.115] : [0.016, 0.016, 0.018]) : h < 0.55 ? [0.56, 0.56, 0.54] : h < 0.7 ? [0.16, 0.10, 0.06] : [0.022, 0.022, 0.022]);
  if (m === RIDGE) return plain(mul(st || c === 2 || old ? [0.105, 0.108, 0.112] : [0.135, 0.078, 0.056], 0.95));
  if (m === CAP) return plain(church ? [0.19, 0.163, 0.12] : st ? [0.19, 0.17, 0.128] : [0.25, 0.23, 0.195], 0.2);
  if (m === FLAT) return plain(ind ? (h < 0.5 ? [0.215, 0.225, 0.225] : [0.165, 0.17, 0.17]) : h < 0.6 ? [0.082, 0.082, 0.087] : [0.165, 0.165, 0.17], 0.25);
  return plain(m === METAL ? [0.30, 0.31, 0.32] : m === POT ? [0.215, 0.085, 0.043] : [0.015, 0.014, 0.013]);
}
let table = null;
export function houseTable() {
  if (table) return table; const W = 256, H = KIND * 4 * 2, d = new Float32Array(W * H * 4);
  for (let kc = 0; kc < 4; kc++) for (let m = 0; m <= POT; m++) for (let cb = 0; cb < W; cb++) { const q = lineOf(cb, kc, m), i = ((kc * KIND + m) * 2 * W + cb) * 4, M = q.s ? MEAN[q.l] : DASH; q.col.forEach((v, k) => { d[i + k] = v / M[k]; }); d[i + 3] = q.l; d.set(q.trim, i + W * 4); d[i + W * 4 + 3] = Math.floor(q.dirt * 100) * 2 + q.s; }
  table = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); table.minFilter = table.magFilter = THREE.NearestFilter; table.needsUpdate = true; return table;
}

// ---------------------------------------------------------------- walls and roofs
// vHx: metres along the wall, metres up from the floor (roofs: from the gutter), place on the photograph · vHv: from here to the eye, seen in the wall (right, up, out), shade of corners
// vHa: colour, photograph · vHb: dressed stone, strength of the photograph · vHs: seed, what it is (-1 roof, 0 plain, 1 wall with windows, 2 shop, 3 bay, 4 sheds), soot or moss, painted sign
// far: vHw: width of one window's piece of wall, half a window, height of a storey, height of the eaves · near: vHo: the lintel: middle, half size
const HV = (near) => `varying vec4 vHx, vHv; flat varying vec4 vHa, vHb, vHs; ${near ? 'flat varying vec4 vHo;' : 'flat varying vec4 vHw;'}\n`;
const V_HOUSE = (near) => /* glsl */`
{
  int cb = int(aB.x + 0.5), kind = int(aB.y + 0.5), sf = int(aB.z + 0.5), kc = kind == 6 ? 1 : kind == 13 ? 2 : ${near ? '0' : 'kind >= 3 && kind <= 5 ? 3 : 0'};   // (shops and offices along the ride are built of brick and stone like the houses)
  int m = sf == 0 || sf == 5 || sf == 7 || sf >= 13 ? ${WALL} : sf == 1 ? ${near ? `(aS.x > 0.5 ? ${ROOFS - 1} + int(aS.x + 0.5) : ${ROOF})` : ROOF} : sf == 3 ? ${CHIM} : sf == 8 ? ${BOARD} : sf == 9 ? ${RIDGE} : sf == 11 ? ${CAP} : sf == 12 ? ${METAL} : sf == 6 ? ${POT} : sf == 4 || sf == 10 ? ${DARK} : ${FLAT};
  vHa = texelFetch(uHouse, ivec2(cb, (kc * ${KIND} + m) * 2), 0); vHb = texelFetch(uHouse, ivec2(cb, (kc * ${KIND} + m) * 2 + 1), 0); float so = floor(vHb.w * 0.5); vHb.w -= so * 2.0;
  vec3 w = vAerialWorld, N = ltNw, T = abs(N.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x)), B = cross(N, T), e = cameraPosition - w; float sg = aN4.w < 0.0 ? -1.0 : 1.0; vec2 S = H_SCALE[int(vHa.w + 0.5)];
  bool wall = m == ${WALL} || m == ${CHIM}; float hgt = w.y - aW.z, L = aW.y;
  if (wall) vHx = vec4(aW.x, hgt, vec2(aW.x * sg, -hgt) * S);
  else if (sf == 1) { float sl = max(length(N.xz), 0.2); vHx = vec4(dot(w, T), (w.y - aW.w) / sl, vec2(dot(w, T), -w.y / sl) * S); ${near ? 'if (aS.x > 1.5 && aS.x < 2.5) vHx.zw *= 0.40;' : ''} }
  else vHx = vec4(aW.x, 2.0, (abs(N.y) > 0.5 ? w.xz : vec2(dot(w, T), -w.y)) * 0.42);
  if (m == ${CHIM}) vHx.y = 2.0;
  vHv = vec4(dot(e, T) * sg, e.y, dot(e, N), mix(0.62, 1.0, abs(aN4.w)));
  vHs = vec4(aB.w, sf == 1 ? -1.0 : 0.0, so * 0.01, -1.0);
${near ? `
  bool sign = aS.x > 200.0 && sf != 1; vHo = vec4(0.0, -99.0, 0.0, 0.0);
  if (sf == 14) { vHv.w *= 0.70; vHb.w = 0.0; vHa = vec4(vHb.rgb * 0.8 / ${v3(DASH)}, 6.0); vHs.z = 0.0; }
  if (sign) { vHo = vec4(aO.xy + aO.zw, aO.zw - aO.xy) * 0.005; vHs.w = aS.y; }
  else if (wall && aO.z > aO.x && sf != 14) {
    int pt = int(aS.z + 0.5), head = int(aS.x + 0.5); if (pt > 0) vHb.rgb = H_TRIM[pt]; vec4 o = aO * 0.01;
    if (sf == 7) vHo = vec4(0.0, (o.y - 0.10 + 9.0) * 0.5, 99.0, (9.0 - o.y + 0.10) * 0.5); else if (head == 0 || head == 3) vHo = vec4((o.x + o.z) * 0.5, o.w + 0.11, (o.z - o.x) * 0.5 + 0.12, 0.11);
  }` : `
  vHw = vec4(0.0, 0.0, 1.0, sf == 1 || !wall ? -10.0 : aW.w - aW.z);
  if (wall && sf != 3 && L > 1.8) {
    bool bay = sf == 7, arch = kind == 6 || kind == 11, mill = kind == 13, old = (cb & 31) >= 16, st = (cb & 15) == 4 || (cb & 15) == 5 || (cb & 15) == 9; float nb = max(1.0, floor(L / (kc == 3 ? 5.5 : mill ? 2.6 : 3.1) + 0.5)), bw = L / nb;
    vHs.y = kc == 3 ? 4.0 : bay ? 3.0 : sf == 5 ? 2.0 : 1.0; vHw.xyz = vec3(bw, kc == 3 ? min(bw * 0.35, 1.75) : arch ? 0.55 : mill ? 0.65 : old ? min(bw * (st && fract(aB.w * 0.37) < 0.45 ? 0.31 : 0.21), 0.95) : min(bw * 0.29, 0.86), kc == 3 ? 4.2 : arch ? 7.0 : mill ? 3.5 : 2.75);
  } else if (sf == 7) { vHs.y = 3.0; vHw.xyz = vec3(L, L * 0.5 - 0.07, 9.0); }
  if (sf == 7 && L > 1.8) vHw.xyz = vec3(L, L * 0.5 - 0.10, 9.0);`}
}`;
// ms: how much smaller some of the photographs are laid (housepaint.js)
const SCALES = `const vec2 H_SCALE[12] = vec2[12](${SIZE.map(([a, b], i) => { const k = i === MAS.pitch ? 1.57 : i === MAS.rubble ? 1.35 : 1; return `vec2(${f4(k / a)}, ${f4(k / b)})`; }).join(', ')});\n`;
const TRIMS = `const vec3 H_TRIM[6] = vec3[6](${PAINTS.map((c) => v3(c)).join(', ')});\n`;

const F_WALL = /* glsl */`
    vec4 big = texture2D(uNoise, vHx.zw * 0.23 + vHs.x * 0.017), ph = texture(uMCol, vec3(vHx.zw, vHa.w)); float u = vHx.x, h = vHx.y, cls = vHs.y;
    vec3 col = vHa.rgb * mix(${v3(DASH)}, ph.rgb, vHb.w) * (0.84 + 0.32 * big.g);
    col = mix(col, cls < -0.5 ? vec3(0.070, 0.082, 0.026) : vec3(0.0), smoothstep(0.35, 0.75, big.r) * vHs.z);   // moss on a roof, soot on a wall
    float ft = clamp(h * 0.77, 0.0, 1.0); ltAO = (0.62 + 0.38 * ft) * vHv.w * (1.0 - vHb.w * 0.42 * (1.0 - clamp(ph.a * 1.8, 0.0, 1.0))); col *= mix(vec3(0.70, 0.74, 0.64), vec3(1.0), ft);
    vec2 fw = fwidth(vHx.xy) * 0.7 + 1e-4;
    if (cls > 3.5) {   // ribbed sheets, one above the other, on a base of bricks
      col = h < 1.8 ? ${v3([0.19, 0.105, 0.078].map((v, k) => v / MEAN[MAS.stock][k]))} * ph.rgb * (0.80 + 0.40 * big.b) : vHa.rgb * ${v3(DASH)} * (0.90 + 0.12 * big.g) * (1.0 + 0.17 * sin(u * 25.13) * clamp(1.25 - fw.x * 11.0, 0.0, 1.0)) * (1.0 - 0.30 * clamp(1.0 - abs(mod(h - 1.8, 3.3) - 0.03) / (fw.y + 0.02), 0.0, 1.0) * clamp(0.05 / fw.y, 0.0, 1.0));
      col *= mix(vec3(0.74, 0.76, 0.68), vec3(1.0), ft);
    }`;
export const NEAR_LITE = {
  kind: 'house', up: 'vAerialWorld.y - aW.z', matt: true, uniforms: { uHouse: { get value() { return houseTable(); } } },
  vpars: HV(true) + 'uniform highp sampler2D uHouse;\n' + SCALES + TRIMS, vend: V_HOUSE(true),
  pars: HV(true) + 'precision highp sampler2DArray; uniform sampler2DArray uMCol; uniform sampler2D uNoise, uGhost;\n',
  paint: F_WALL + /* glsl */`
    vec2 o = vHo.zw - abs(vec2(u, h) - vHo.xy); float a = clamp(min(o.x / fw.x, o.y / fw.y) + 0.5, 0.0, 1.0);
    if (vHs.w > -0.5) {   // an old advertisement painted on the bricks
      vec2 q = 0.5 - 0.5 * (vHo.xy - vec2(u, h)) / vHo.zw, k = vec2(0.25, 0.5); vec4 g = texture2D(uGhost, (vec2(mod(vHs.w, 4.0), floor(vHs.w * 0.25)) + vec2(q.x, 1.0 - q.y)) * k); bool fresh = vHs.w > 6.5;
      col = mix(col, g.rgb * (fresh ? 0.78 : 0.62) * mix(1.0, ph.g * 7.0, 0.3), a * g.a * (fresh ? 0.95 : 0.92 - 0.62 * smoothstep(0.38, 0.66, big.b)));
    } else { col = mix(col, vHb.rgb * (0.82 + 0.34 * big.b), a); ltAO = mix(ltAO, 0.95 * vHv.w, a * 0.6); }
    diffuseColor.rgb = col;`,
};
export const FAR_LITE = {
  kind: 'house', up: 'vAerialWorld.y - aW.z', matt: true, mirror: true, uniforms: { uHouse: { get value() { return houseTable(); } } },
  vpars: HV(false) + 'uniform highp sampler2D uHouse;\n' + SCALES, vend: V_HOUSE(false),
  pars: HV(false) + 'precision highp sampler2DArray; uniform sampler2DArray uMCol; uniform sampler2D uNoise;\nfloat ltH(float n) { return fract(sin(n * 127.1) * 43758.5453); }\n',
  paint: F_WALL + /* glsl */`
    { float g = (vHw.w - h) * 0.67; if (g > 0.0) ltAO *= 1.0 - 0.38 * clamp(1.0 - g, 0.0, 1.0); }
        if (cls > 0.5 && h < vHw.w - 0.25) {
      // painted windows and doors, set back in the wall
      float bw = vHw.x, hw = vHw.y, fh = vHw.z, off = 0.0, b0 = 0.86, b1 = 2.22; vec2 k = vec2(1.0, 2.0); bool shop = cls > 1.5 && cls < 2.5;
      if (shop) { if (h > 3.6) off = 3.6; else { fh = 3.6; bw *= max(1.0, floor(3.4 / bw + 0.5)); hw = bw * 0.44; b0 = 0.55; b1 = 2.80; k = vec2(2.0, 1.0); } }
      float bay = floor(u / bw), fl = floor((h - off) / fh), r = ltH(bay * 3.7 + vHs.x * 1.3), r2 = ltH(bay * 1.9 + (fl + off) * 7.0 + vHs.x), st = fract(vHs.x * 0.61803); bool door = fl + off < 0.5 && r < 0.33 && cls < 2.5 && bw > 2.0;
      if (fh > 4.0) { if (fh > 8.0) { b0 = 0.72; b1 = 2.45; } else if (fh > 5.0) { b0 = 1.2; b1 = 99.0; k = vec2(3.0, 6.0); } else { b0 = 2.2; b1 = fl < 0.5 ? 3.4 : 0.0; k = vec2(4.0, 1.0); } } else if (off < 1.0 && !shop) k = st < 0.55 ? k : st < 0.75 ? vec2(2.0) : vec2(2.0, 1.0);
      if (door) { hw = 0.49; b0 = 0.02; b1 = shop ? 2.35 : 2.12; k = vec2(1.0); }
      b1 = min(b1, vHw.w - 0.45 - off - fl * fh);
      if (b1 > b0 + 0.4 && r < 0.93) {
        vec2 hs = vec2(hw, (b1 - b0) * 0.5), lp = vec2(u - (bay + 0.5) * bw, h - off - fl * fh - b0 - hs.y), l2 = lp - clamp(vHv.xy / max(vHv.z, 0.1), -3.0, 3.0) * 0.12, a = hs - abs(lp), b = hs - abs(l2), e = a + vec2(0.10, 0.16);
        if (fh > 5.0 && fh < 8.0) { a.x = hw - length(vec2(lp.x, max(lp.y - hs.y + hw, 0.0))); b.x = hw - length(vec2(l2.x, max(l2.y - hs.y + hw, 0.0))); }   // the round heads of a church
        vec2 t = l2 / hs * 0.5 + 0.5, d = (0.5 - abs(fract(t * k) - 0.5)) * 2.0 * hs / k - 0.022; d = min(d, b - 0.055) / fw;
        float open = clamp(min(a.x / fw.x, a.y / fw.y) + 0.5, 0.0, 1.0), inn = open * clamp(min(b.x / fw.x, b.y / fw.y) + 0.5, 0.0, 1.0), gl = inn * clamp(min(d.x, d.y) + 0.5, 0.0, 1.0), tr = clamp(min(e.x / fw.x, e.y / fw.y) + 0.5, 0.0, 1.0) * step(hs.y, abs(lp.y));
        if (door && !shop) gl *= step(0.80, t.y);
        vec3 fr = st < 0.66 ? vec3(0.60) : st < 0.84 ? vec3(0.54, 0.49, 0.38) : vec3(0.05, 0.05, 0.052); if (door) { float c = fract(r * 37.0); fr = c < 0.25 ? vec3(0.018, 0.028, 0.055) : c < 0.45 ? vec3(0.020, 0.052, 0.030) : c < 0.65 ? vec3(0.115, 0.018, 0.016) : c < 0.8 ? vec3(0.13, 0.065, 0.030) : vec3(0.56); }
        col = mix(col, vHb.rgb, tr * 0.9); col = mix(col, vHb.rgb * 0.62, open); col = mix(col, fr, inn); ltAO = mix(ltAO, 0.75 * ltAO, inn);
        // the glass: a dark room or curtains, over it the sky above the roofs across the street
        float el = -vHv.y * inversesqrt(dot(vHv.xz, vHv.xz) + 1e-4), F = 0.16 + 0.80 * vLm.a, sd = step(0.29 + 0.1 * r2, abs(t.x - 0.5)) * step(0.3, r2); vec3 mir = mix(uSkyAmb * (0.10 + 0.12 * fract(r2 * 7.0)), vLm.rgb, smoothstep(0.08, 0.20, el + 0.10 * (r2 - 0.5)));
        vec3 room = shop && off < 1.0 ? vec3(0.20, 0.17, 0.12) * (0.35 + 0.9 * big.a) : mix(vec3(0.012) + vec3(0.42, 0.28, 0.14) * uGrey * step(r2, 0.36), uSkyAmb * (0.10 + 0.12 * fract(r2 * 13.0)), sd);
        totalEmissiveRadiance += mix(room, mir, F) * gl; col *= 1.0 - gl;
      }
      if (shop && off < 1.0) { float f = clamp((0.27 - abs(h - 3.22)) / fw.y + 0.5, 0.0, 1.0), c = fract(vHs.x * 0.117 + bay * 0.31); vec3 fa = c < 0.3 ? vec3(0.010, 0.012, 0.030) : c < 0.55 ? vec3(0.075, 0.010, 0.013) : c < 0.8 ? vec3(0.012, 0.040, 0.020) : vec3(0.50, 0.48, 0.42); col = mix(col, fa, f); }
      if (cls > 2.5 && cls < 3.5 && h > 0.62) col = mix(vHb.rgb, col, 0.35);
    }
    diffuseColor.rgb = col;`,
};

// ---------------------------------------------------------------- glass, doors, shop boards (glass.js)
const GV = 'varying vec2 vGa; flat varying vec2 vGb; varying vec3 vGv; flat varying vec4 vGk, vGc, vGp, vGq;\n';
const ROOM_OF = [2, 1, 0, 5, 2, 3, 3, 1, 0, 1, 4, 2, 1, 0, 4, 1];   // glass.js: which of the shops goes with which name
export const GLASS_LITE = {
  kind: 'house', up: '4.0', mirror: true, matt: true,
  // vGk: panes across and up, width of the frame, half a bar · vGc: colour of frame or door, from which row up it is glass (99: never) · vGp: curtain, how it hangs · vGq: 0 window, 1 door, 2 shop, 3 board; picture; old; seed
  vpars: GV + `float ltH(float n) { return fract(sin(n * 127.1) * 43758.5453); }\nconst int ROOM_OF[16] = int[16](${ROOM_OF.join(', ')});\n`,
  vend: /* glsl */`
  {
    int ty = int(aH.x + 0.5), st = int(aH.y + 0.5); float seed = aH.z, h0 = ltH(seed * 0.37 + 0.2), h1 = ltH(seed * 0.71 + 1.3), h2 = ltH(seed * 1.13 + 2.7), h3 = ltH(seed * 1.61 + 4.1), old = mod(aC.w, 2.0); vec2 s = aG.zw; vec3 c = aC.rgb * aC.rgb / 65025.0;
    vec3 N = ltNw, T = normalize(vec3(N.z, 0.0, -N.x) + 1e-6), e = cameraPosition - vAerialWorld; vGv = vec3(dot(e, T), e.y, dot(e, N)); vGa = aG.xy; vGb = s;
    vec3 fr = aH.w < 0.5 ? vec3(0.60, 0.60, 0.58) : aH.w < 1.5 ? vec3(0.54, 0.48, 0.35) : vec3(0.030, 0.034, 0.038);
    vGk = vec4(1.0, 2.0, 0.055, 0.020); vGc = vec4(fr, 0.0); vGq = vec4(0.0, floor(h1 * 9.99), old, seed);
    if (ty == 0) { if (st == 1) vGk.xy = vec2(2.0); else if (st == 2 || st == 6) vGk = vec4(max(2.0, floor(s.x / 0.34 + 0.5)), 4.0, 0.055, 0.013); else if (st == 3) vGk.xy = vec2(1.0); else if (st == 4) vGk = vec4(s.x < 0.85 ? 1.0 : 2.0, 1.0, 0.062, 0.045); else if (st > 6) vGk = vec4(s.x > 1.25 ? 3.0 : 2.0, 1.0, 0.060, 0.045); }
    else if (ty == 7) vGk = vec4(2.0, 1.0, 0.08, 0.05);
    else if (ty == 1) { vGc = vec4(c, h0 < 0.34 ? 99.0 : h0 < 0.56 ? 2.0 : 1.0); vGk = vec4(h0 > 0.80 ? 1.0 : 2.0, h0 < 0.34 || h0 >= 0.56 ? 2.0 : 3.0, 0.13, 0.05); vGq.x = 1.0; }
    else if (ty == 4) { vGc = vec4(c, 99.0); vGk = vec4(h0 < 0.6 ? floor(s.x / 0.095 + 0.5) : 1.0, h0 < 0.6 ? 1.0 : 5.0, 0.07, 0.004); vGq.x = 1.0; }
    else if (ty == 2) { vGk = vec4(1.0, 1.0, 0.0, 0.0); vGq.xy = vec2(2.0, float(ROOM_OF[st & 15])); }
    else if (ty == 3) { vGc.rgb = c; vGk = vec4(1.0, 1.0, 0.115, 0.0); vGq.xy = vec2(2.0, float(ROOM_OF[st & 15])); }
    else if (ty == 5) { vGc = vec4(c, 99.0); vGq = vec4(3.0, float(st), aC.w, h0); }
    // what hangs behind the glass: nothing, nets below, a blind above, curtains at the sides
    vec3 cl = h3 < 0.22 ? vec3(0.46, 0.40, 0.30) : h3 < 0.40 ? vec3(0.22, 0.25, 0.28) : h3 < 0.55 ? vec3(0.30, 0.10, 0.09) : h3 < 0.70 ? vec3(0.16, 0.24, 0.20) : vec3(0.52, 0.50, 0.46);
    vGp = h2 < 0.30 ? vec4(vec3(0.60), h2 < 0.12 ? 2.0 : 0.54) : h2 < 0.58 ? vec4(h1 < 0.5 ? vec3(0.52, 0.50, 0.44) : vec3(0.34, 0.33, 0.30), -(0.25 + 0.5 * h3)) : h2 < 0.9 ? vec4(cl, 10.0 + 0.18 + 0.10 * h1) : vec4(0.0); if (vGq.x > 1.5) vGp = vec4(0.0);
  }`,
  pars: GV + 'precision highp sampler2DArray; uniform sampler2DArray uRooms, uShops; uniform float uRoomOn; uniform sampler2D uNoise;\n' + SIGN_GLSL,
  paint: /* glsl */`
    vec2 p = vGa, s = vGb, fw = fwidth(p) * 0.7 + 1e-4, par = clamp(vGv.xy / max(vGv.z, 0.05), -4.0, 4.0); vec3 col = vGc.rgb; float n = texture2D(uNoise, p * vec2(0.45, 0.2) + vGq.w * 0.031).b, gl = 0.0; col *= 0.88 + 0.24 * n;
    if (vGq.x > 2.5) {   // the board over a shop and its name
      float tw = min(s.x * 0.80, s.y * 7.2), th = tw * 0.125; vec2 q = (p - s * 0.5) / vec2(tw, th); float t = signText(vGq.y, q, dFdx(q), dFdy(q)); vec2 e = min(p, s - p); float ln = clamp((0.007 - abs(min(e.x, e.y) - 0.056)) / fw.y + 0.5, 0.0, 1.0);
      col = mix(col, vGq.z > 0.5 ? vec3(0.014, 0.018, 0.026) : vec3(0.63, 0.57, 0.44), max(t, ln * 0.8));
    } else {
      vec2 q = p - par * 0.02, k = vGk.xy, z = s / k, t = q / z, f = (0.5 - abs(fract(t) - 0.5)) * z - vGk.w, e = min(q, s - q) - vGk.z, d2 = min(f, e); float d = min(d2.x / fw.x, d2.y / fw.y), in1 = clamp(d + 0.5, 0.0, 1.0); bool glass = floor(t.y) >= vGc.w;
      col *= 1.0 - 0.38 * clamp(1.5 - abs(min(d2.x, d2.y) + 0.006) / (0.008 + fw.x), 0.0, 1.0) * clamp(0.02 / fw.x, 0.0, 1.0);   // the bead round every pane and panel
      if (vGq.x > 0.5 && vGq.x < 1.5) { vec2 kn = abs(p - vec2(s.x - 0.12, 1.02)); if (kn.x < 0.025 && kn.y < 0.045) col = vec3(0.40, 0.32, 0.15); }
      gl = glass ? in1 : 0.0;
      if (gl > 0.004) {
        vec2 c2 = p - par * 0.12, wh = c2 / s; bool shop = vGq.x > 1.5; vec3 day = uSkyAmb * 0.62; float cov = 0.0, h = vGp.w;
        vec3 room = vec3(0.016);
        if (uRoomOn > 0.5) {   // a photographed room, seen from the window
          float D = shop ? 4.2 : 3.4; vec2 b = vec2(p.x - s.x * 0.5, p.y - (shop ? 1.0 : 0.55)) / D - par, a = b / (1.0 + 0.28 * b * b); float lod = clamp(log2(max(fw.x * 50.0, fw.y * 88.0) * (shop ? 1.0 : 0.55)), 0.0, 6.0);   // (as many dots of the picture as there are on the screen: 1 m of window is about 50 across and 60 up)
          vec3 uvw = vec3(clamp(0.5 + a.x * 0.249, 0.01, 0.99), clamp(0.5 - a.y * 0.318, 0.02, 0.98), vGq.y);
          room = shop ? textureLod(uShops, uvw, lod).rgb * vec3(1.05, 0.97, 0.86) * mix(0.46, 0.66, max(uGrey, uHaze * 0.75)) : textureLod(uRooms, uvw, lod).rgb * (day * 0.22 + vec3(1.2, 0.82, 0.48) * step(fract(vGq.w * 0.37), max(uGrey * 0.42, uHaze * 0.24)));
        }
        if (vGq.x > 0.5 && !shop) room = day * 0.14;
        else if (h > 9.0) cov = step(h - 10.0, 0.5 - abs(wh.x - 0.5)) < 0.5 ? 1.0 : 0.0; else if (h > 0.0) cov = wh.y < h ? 0.8 : 0.0; else if (h < 0.0) cov = wh.y > 1.0 + h ? 0.95 : 0.0;
        room = mix(room, vGp.rgb * day * (0.72 + 0.28 * sin(c2.x * 42.0)), cov);
        float el = -vGv.y * inversesqrt(dot(vGv.xz, vGv.xz) + 1e-4), F = (shop ? 0.09 : 0.15) + 0.84 * vLm.a; vec3 mir = mix(uSkyAmb * vec3(0.17, 0.155, 0.14), vLm.rgb, smoothstep(0.13, 0.21, el + 0.12 * (n - 0.5) + 0.05 * sin(p.x * 3.0 + vGq.w)));
        totalEmissiveRadiance += (mix(room, mir, F) + day * 0.007) * gl; col *= 1.0 - gl;
      }
      vec2 o = min(p, s - p); ltAO = 1.0 - 0.38 * (1.0 - clamp(min(o.x, o.y) * 12.0, 0.0, 1.0));
    }
    diffuseColor.rgb = col;`,
};

// ---------------------------------------------------------------- sills, lintels, gutters, pipes, chimney pots (trim.js)
export const TRIM_LITE = {
  kind: 'house', up: '4.0',
  vpars: 'varying vec4 vTc; varying vec2 vTg; flat varying vec3 vTr;\n',
  vend: /* glsl */`{ int m = int(aC.a * 255.0 + 0.5); vTc = vec4(aC.rgb * aC.rgb, aN4.w); vTg = vec2(vAerialWorld.x + vAerialWorld.z * 0.7, vAerialWorld.y) / (m == 7 ? 14.0 : 1.1); vTr = m == 7 ? vec3(0.46, 0.0, 0.25) : m == 2 ? vec3(0.36, 0.0, 1.0) : m == 4 ? vec3(0.48, 0.2, 1.0) : m == 5 ? vec3(0.32, 0.8, 1.0) : m == 0 ? vec3(0.46, 0.0, 1.0) : vec3(0.88, 0.0, 1.0); if (m == 1) vTc.rgb *= 0.92; }`,
  pars: 'varying vec4 vTc; varying vec2 vTg; flat varying vec3 vTr; uniform sampler2D uNoise;\n',
  paint: `vec4 n = texture2D(uNoise, vTg); diffuseColor.rgb = vTc.rgb * mix(0.93, (0.78 + 0.36 * n.g) * (1.0 - 0.22 * smoothstep(0.45, 0.75, n.b)), vTr.z); ltAO = vTc.a; roughnessFactor = vTr.x; metalnessFactor = vTr.y;`,
};
