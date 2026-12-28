import { GRID_GLSL } from './shared.js';
import { MASON_GLSL, MAS } from './masonry.js';
import { SHOP_GLSL } from './shops.js';
import { PAINTS } from './rows.js';
import { GHOST_GLSL } from './ghostsigns.js';

// small tools of the house paint, and what a pane of glass mirrors: also used for the real windows along the ride (glass.js)
export const SEEN_GLSL = /* glsl */`
uniform float uSunI;
vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }
float hb(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float boxAA(vec2 p, vec2 lo, vec2 hi, vec2 fw) {
  fw = max(fw, vec2(1e-4)); vec2 a = smoothstep(lo - fw, lo + fw, p) * (1.0 - smoothstep(hi - fw, hi + fw, p)); return a.x * a.y;
}
// a bar of half width r at distance d; bars thinner than a pixel fade instead of flickering
float lineAA(float d, float r, float fw) { return (1.0 - smoothstep(r - fw, r + fw, abs(d))) * clamp(r / max(fw, 1e-4), 0.0, 1.0); }

// daylight without the blue of the sky overhead: what falls on a wall in the shade is mostly light from clouds, street and houses
vec3 daylight() { vec3 s = skyLUT(vec3(0.0, 1.0, 0.0)); return dot(s, vec3(0.25, 0.65, 0.10)) * vec3(1.03, 1.0, 0.95); }
// what a pane of glass sees: the sky above the roofs and trees of the other side of the street, its houses in the sun or in the shade, and the road.
// Looking along the street the glass shows houses that stand further off, so they reach less high and more of the sky is seen
vec3 mirrorStreet(vec3 R, vec3 N, float sd) {
  float len = max(length(R.xz), 1e-3), over = clamp(dot(R.xz / len, normalize(N.xz + 1e-5)), 0.18, 1.0), el = R.y / len / over, az = atan(R.x, R.z) * 1.9 / max(over, 0.45) + sd, hs = floor(az * 1.7), hx = fract(az * 1.7);
  float roof = 0.17 + 0.13 * hb(hs + 3.0) - 0.12 * abs(hx - 0.5) * step(0.4, hb(hs)), tree = 0.08 + 0.55 * (texture2D(uNoise, vec2(az * 0.21, 0.37)).g - 0.35), top = max(roof, tree);
  vec3 up = daylight(), sk = skyLUT(vec3(R.x, max(R.y, 0.1), R.z)), sun = uSunColor * uSunI * 0.3183 * (1.0 - uGrey);
  sk = mix(sk, vec3(dot(sk, vec3(0.3333))) * 1.5, smoothstep(0.46, 0.64, texture2D(uNoise, R.xz / (abs(R.y) + 0.25) * 0.15 + 0.3).r) * (1.0 - uGrey) * 0.8);
  float face = max(-dot(R.xz / len, uSunDir.xz), 0.0), wx = abs(fract(hx * 2.0) - 0.5), wy = el / roof, win = (1.0 - smoothstep(0.15, 0.19, wx)) * max(smoothstep(0.06, 0.09, wy) * (1.0 - smoothstep(0.30, 0.33, wy)), smoothstep(0.48, 0.51, wy) * (1.0 - smoothstep(0.66, 0.69, wy)));
  vec3 low = tree > roof ? vec3(0.10, 0.14, 0.065) * (0.75 + 0.5 * hb(hs * 1.7)) : mix(vec3(0.24, 0.17, 0.125), vec3(0.33, 0.31, 0.27), step(0.6, hb(hs * 1.3))) * (0.75 + 0.5 * hb(hs * 1.7)) * mix(1.0, 0.22, win); low *= up * 0.85 + sun * face * 0.75;
  low = mix(vec3(0.085) * (up * 0.9 + sun * uSunDir.y * 0.7), low, smoothstep(-0.03, 0.01, el));
  return mix(low, sk, smoothstep(top - 0.014, top + 0.014, el));
}
`;

// How the houses are painted. The shapes are plain walls and roofs (buildings.js); everything on them is drawn here for each
// pixel: photographed brick, stone, render, slates and tiles (masonry.js), weather and soot, windows set back into the wall with
// frames, rooms, curtains and the street mirrored in the glass, doors, lintels and sills that throw a shadow, shop fronts.
// vW.x: metres along the wall. vWf: length of the wall, height of the floor, height of the eaves. vB: colour, kind, surface, seed
const PAINT = /* glsl */`
${GRID_GLSL}
${MASON_GLSL}
/*NEAR*/${GHOST_GLSL}/*END*/
varying vec4 vW; flat varying vec3 vWf; flat varying vec4 vB; varying float vAO;
/*NEAR*/flat varying vec4 vO; varying vec4 vS;
const vec3 TRIM[6] = vec3[6](${PAINTS.map((c) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`).join(', ')});
/*END*/uniform sampler2D uNoise; uniform float uInterior; uniform float uWet;
vec3 bAlb, bEmis, bN; float bRough, bMetal, bAO, hbSun;
vec3 qX, qY; float qU, qV;   // how the place, and the metres along the wall, change from pixel to pixel

${SEEN_GLSL}
/*FAR*/${SHOP_GLSL}
/*END*//*FAR*/vec3 paintFrame(float s) { float h = hb(s * 3.17 + 1.0); return h < 0.66 ? vec3(0.62, 0.62, 0.60) : h < 0.84 ? vec3(0.56, 0.52, 0.42) : h < 0.93 ? vec3(0.030, 0.033, 0.036) : vec3(0.10, 0.055, 0.03); }
vec3 paintDoor(float s) { float h = hb(s * 5.31 + 2.0);
  return h < 0.16 ? vec3(0.018, 0.028, 0.055) : h < 0.32 ? vec3(0.020, 0.052, 0.030) : h < 0.46 ? vec3(0.115, 0.018, 0.016) : h < 0.60 ? vec3(0.014, 0.014, 0.015) : h < 0.72 ? vec3(0.13, 0.065, 0.030) : h < 0.80 ? vec3(0.10, 0.16, 0.17) : vec3(0.58, 0.58, 0.56); }

// glazing bars. st: 0 sash, 1 sash with a middle bar, 2 small panes, 3 casement, 4 wide casement, 5 iron grid of a mill
float bars(vec2 q, vec2 lo, vec2 hi, int st, float flip, vec2 fw) {
  vec2 s = hi - lo, t = (q - lo) / s; float b;
  if (st == 5 || st == 2) { vec2 k = st == 5 ? vec2(4.0) : vec2(max(2.0, floor(s.x / 0.36 + 0.5)), 4.0), d = (0.5 - abs(fract(t * k) - 0.5)) * s / k; b = max(lineAA(d.x, 0.011, fw.x), lineAA(d.y, 0.011, fw.y)); if (st == 2) b = max(b, lineAA((t.y - 0.5) * s.y, 0.024, fw.y)); }
  else if (st <= 1) { b = lineAA((t.y - 0.5) * s.y, 0.026, fw.y); if (st == 1) b = max(b, lineAA((t.x - 0.5) * s.x, 0.013, fw.x)); }
  else if (st == 3) { b = lineAA((t.x - 0.5) * s.x, 0.040, fw.x); b = max(b, lineAA((t.y - 0.70) * s.y, 0.034, fw.y) * step(0.5, flip > 0.5 ? t.x : 1.0 - t.x)); }
  else { b = max(lineAA((t.x - 0.25) * s.x, 0.038, fw.x), lineAA((t.x - 0.75) * s.x, 0.038, fw.x)); b = max(b, lineAA((t.y - 0.72) * s.y, 0.032, fw.y) * step(0.25, abs(t.x - 0.5))); }
  return b;
}
/*END*/// shade under a ledge (sill, lintel) that stands e metres out of the wall; s: how far shadows run, per metre
float under(vec2 q, vec2 lo, vec2 hi, float e, vec2 s, vec2 fw) {
  if (s.y <= 0.0) return 0.0; float d = max(e * s.y, 1e-3), t = (lo.y - q.y) / d;
  return t < 0.0 ? 0.0 : (1.0 - smoothstep(0.8, 1.15, t)) * boxAA(vec2(q.x + s.x * e * t, 0.5), vec2(lo.x, 0.0), vec2(hi.x, 1.0), fw);
}
vec3 fineStone(vec2 p, vec3 tint, vec2 gx, vec2 gy) { vec2 s; vec4 d = mPhoto(${MAS.dash}, p * 0.8, 3.0, gx * 0.8, gy * 0.8, s); return tint * mix(vec3(1.0), d.rgb, 0.9); }

void wallSurface(vec3 w, vec3 Nw, int c, bool old, int kind, int surf, int look, float seed, float dist) {
  bool shop = surf == 5, bayW = /*FAR*/surf == 7/*END*//*NEAR*/false/*END*/, chim = surf == 3, industrial = kind == 3 || kind == 4 || kind == 5, mill = kind == 13, church = kind == 6;
  bool stone = (c == 4 || c == 5 || c == 9 || church) && !chim, rend = (c == 6 || c == 7 || c == 10 || c == 11) && !chim, brick = !stone && !rend;
  float hgt = w.y - vWf.y, eave = vWf.z - vWf.y, u = vW.x, L = vWf.x, fk = float(look) * 3.1 + float(c);
  float h1 = hb(fk + 0.7), h2 = hb(fk * 1.7 + 2.9), h3 = hb(fk * 2.3 + 5.1);   // the same all along a terrace
  // axes on the wall: Tr to the right as seen from the street, T the way u grows
  vec3 r1 = cross(qY, Nw), r2 = cross(Nw, qX), Tr = normalize(cross(vec3(0.0, 1.0, 0.0), Nw)); float sg = dot(qX, r1) * (qU * dot(r1, Tr) + qV * dot(r2, Tr)) < 0.0 ? -1.0 : 1.0; vec3 T = Tr * sg;
  vec2 p = vec2(u * sg, hgt), gx = vec2(qU * sg, qX.y), gy = vec2(qV * sg, qY.y), fw = max((abs(gx) + abs(gy)) * 0.7, vec2(1e-4)), nn = vec2(0.0);
  float sn = dot(uSunDir, Nw); vec2 sun2 = sn > 0.04 ? clamp(vec2(dot(uSunDir, T), uSunDir.y) / sn, -5.0, 5.0) : vec2(0.0); float shade = 0.0;   // what sticks out of the wall throws its shadow this far
  vec4 n3 = texture2D(uNoise, w.xz / 5.0 + w.y / 9.0), big = texture2D(uNoise, vec2(u * 0.11, hgt * 0.13) + seed * 0.017);

  // ---- what the wall is built of
  int l; vec3 tgt;
  if (stone) {
    l = church ? ${MAS.ashlar} : c == 5 ? (h1 < 0.55 ? ${MAS.rubble} : ${MAS.pitch}) : c == 9 ? (h1 < 0.7 ? ${MAS.pitch} : ${MAS.ashlar}) : (h1 < 0.75 ? ${MAS.pitch} : ${MAS.rubble});
    tgt = church ? vec3(0.225, 0.190, 0.138) : c == 4 ? vec3(0.250, 0.218, 0.165) : c == 5 ? vec3(0.158, 0.141, 0.113) : vec3(0.330, 0.270, 0.185);
  } else if (rend) { l = ${MAS.dash}; tgt = c == 10 ? vec3(0.56, 0.53, 0.46) : c == 11 ? vec3(0.255, 0.265, 0.27) : c == 6 ? vec3(0.42, 0.385, 0.31) : vec3(0.40, 0.385, 0.35); if (c == 10 && old) l = ${MAS.brick}; }
  else {
    l = mill || chim || (old && h1 < 0.42) ? ${MAS.sooty} : old || c == 0 && h1 < 0.5 || c == 8 ? ${MAS.brick} : ${MAS.stock};
    tgt = c == 0 ? vec3(0.225, 0.118, 0.080) : c == 1 ? vec3(0.205, 0.116, 0.086) : c == 2 ? vec3(0.130, 0.077, 0.060) : c == 3 ? vec3(0.300, 0.190, 0.128) : c == 8 ? vec3(0.262, 0.116, 0.076) : vec3(0.21, 0.12, 0.085);
    if (chim) tgt = mix(vec3(0.17, 0.105, 0.078), vec3(0.20, 0.165, 0.12), step(3.5, float(c)) * step(float(c), 5.5));
  }
  tgt *= (0.86 + 0.28 * h2) * mix(vec3(1.05, 1.0, 0.93), vec3(0.95, 1.0, 1.07), h3);
  // the stones of a terrace here are low and long, laid in courses of 14 to 18 cm, their faces worked flat: a smaller, calmer picture than for a field wall
  float ms = l == ${MAS.pitch} ? 1.46 + 0.22 * h2 : l == ${MAS.rubble} ? 1.35 : 1.0, bump = l == ${MAS.pitch} ? 0.50 : l == ${MAS.rubble} ? 0.75 : l == ${MAS.dash} ? 0.8 : 1.0;
  vec2 sl; vec4 m = mPhoto(l, p * ms, float(look) * 7.0 + seed * 0.2, gx * ms, gy * ms, sl); float cav = smoothstep(0.05, 0.6, m.a);
  vec3 col = tgt * (rend ? mix(vec3(1.0), m.rgb, l == ${MAS.dash} ? 0.42 : 0.18) : m.rgb); bRough = 0.93; bAO = mix(rend ? 0.93 : l == ${MAS.pitch} ? 0.40 : 0.55, 1.0, cav); nn = sl * bump;
/*NEAR*/
  // an old advertisement painted on the bricks: gone from the joints, thin where the rain runs, bare in patches
  if (vS.x > 200.0) {
    vec2 lo = vO.xy * 0.01, sz = max(vO.zw * 0.01 - lo, vec2(0.1)), q = (vec2(u, hgt) - lo) / sz; float id = floor(vS.y + 0.5);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      vec4 g = ghostSign(q, id, vec2(gx.x * sg, gx.y) / sz, vec2(gy.x * sg, gy.y) / sz), nw = texture2D(uNoise, p / 2.3 + 0.3), ns = texture2D(uNoise, vec2(p.x * 0.9, p.y * 0.07)); bool fresh = id > 6.5;
      float thin = nw.b * 0.45 + nw.a * 0.2 + ns.g * 0.35, a = g.a * (fresh ? 0.97 : mix(0.92, 0.30, smoothstep(0.38, 0.66, thin))) * mix(fresh ? 0.7 : 0.35, 1.0, cav);
      col = mix(col, g.rgb * (fresh ? 0.78 : 0.66) * mix(vec3(1.0), m.rgb, 0.45), a); bRough = mix(bRough, 0.8, a); nn *= 1.0 - 0.35 * a;
    }
  }
/*END*/
  if (industrial && surf == 0) {   // profiled sheet above a brick base
    if (hgt > 1.8) {
      float ck = hb(float(look) * 3.1 + float(c) + 0.7); vec3 clad = ck < 0.34 ? vec3(0.300, 0.320, 0.320) : ck < 0.50 ? vec3(0.100, 0.140, 0.112) : ck < 0.66 ? vec3(0.080, 0.120, 0.195) : ck < 0.86 ? vec3(0.420, 0.405, 0.350) : vec3(0.160, 0.172, 0.180); float ph = u / 0.25 * 6.2832, far = clamp(fw.x / 0.12, 0.0, 1.0);
      col = clad * mix(0.86 + 0.14 * sin(ph), 0.86, far) * (0.9 + 0.2 * big.g); nn = vec2(-cos(ph) * 0.45 * (1.0 - far) * sg, 0.0); bMetal = 0.25; bRough = 0.48; bAO = 1.0;
      col *= 1.0 - 0.35 * smoothstep(0.6, 0.9, texture2D(uNoise, vec2(u * 0.6, hgt * 0.03) + seed).b) * (1.0 - smoothstep(1.8, 4.5, hgt));
    } else { vec4 b = mPhoto(${MAS.stock}, p, seed, gx, gy, nn); col = vec3(0.19, 0.105, 0.078) * b.rgb; }
  }
  // ---- weather: drifts of tone, soot on old walls, streaks below the eaves, a damp green foot
  col *= 0.86 + 0.28 * big.g;
  float gable = smoothstep(eave - 0.3, eave + 0.8, hgt), eav = smoothstep(eave - 1.5, eave - 0.05, hgt) * (1.0 - smoothstep(eave, eave + 0.3, hgt));
  if (old && !shop && !(industrial && hgt > 1.8)) { float k = (stone ? 0.24 + 0.28 * gable : 0.10 + 0.18 * gable) + (stone ? 0.38 : rend ? 0.10 : 0.22) * smoothstep(0.35, 0.75, big.r * 0.6 + n3.r * 0.5); if (chim) k += 0.2; col *= 1.0 - clamp(k, 0.0, 0.66) * (c == 9 ? 0.55 : c == 10 ? 0.3 : 1.0); }
  if (!shop && !bayW) {
    float streak = smoothstep(0.48, 0.85, texture2D(uNoise, vec2(u * 0.85, hgt * 0.045) + seed * 0.013).b); col *= 1.0 - 0.24 * streak * (0.35 + eav);
    float foot = 1.0 - smoothstep(0.0, 0.35 + 0.7 * n3.g, hgt), north = clamp(-Nw.z, 0.0, 1.0) * smoothstep(0.45, 0.8, n3.g);
    col *= mix(vec3(1.0), vec3(0.62, 0.68, 0.55), clamp(foot * 0.75 + north * (rend ? 0.12 : 0.35), 0.0, 0.85)); col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.10, abs(hgt)));
  }
  col *= 1.0 - 0.12 * eav; bAO *= (0.62 + 0.38 * smoothstep(0.0, 1.3, hgt)) * (1.0 - 0.38 * eav);
  col *= mix(0.8, 1.0, vAO); bAO *= mix(0.6, 1.0, vAO);

  // ---- dressed stone: corners, base course, date stone
  bool dress = (c == 8 || c == 9) && !chim, modern = !old && !stone;
  vec3 dst = stone ? tgt * 1.18 : old ? (h2 < 0.55 ? vec3(0.285, 0.240, 0.170) : h2 < 0.80 ? vec3(0.54, 0.52, 0.46) : h2 < 0.90 ? vec3(0.50, 0.44, 0.31) : vec3(0.045, 0.045, 0.047)) : h2 < 0.6 ? vec3(0.34, 0.325, 0.285) : vec3(0.52, 0.51, 0.475);
  if (old && !dress) dst *= 0.82; vec3 dstone = vec3(0.0); bool haveD = false;
  if (!shop && !industrial && !chim && !bayW && (old || rend) && hgt < 0.62) {
    float pl = 1.0 - smoothstep(0.48 - fw.y, 0.48 + fw.y, hgt); vec2 s2; vec4 b = mPhoto(${MAS.ashlar}, p + 0.7, seed, gx, gy, s2);
    vec3 pc = rend ? vec3(0.075, 0.075, 0.078) * (0.8 + 0.4 * big.r) : (stone ? tgt * 0.72 : vec3(0.175, 0.150, 0.112)) * b.rgb; pc *= mix(vec3(0.62, 0.68, 0.52), vec3(1.0), smoothstep(0.0, 0.4, hgt));
    col = mix(col, pc, pl); nn = mix(nn, rend ? vec2(0.0) : s2, pl); float lip = lineAA(hgt - 0.49, 0.025, fw.y); col = mix(col, pc * 1.45, lip * 0.8); nn.y = mix(nn.y, 0.55, lip);
  }
  if (dress && hgt > (shop ? 3.55 : 0.3) && !bayW) {
    float qd = min(u, L - u), qr = floor(hgt / 0.30), qw = mod(qr, 2.0) < 0.5 ? 0.46 : 0.26, f = fract(hgt / 0.30) * 0.30, q = 1.0 - smoothstep(qw - fw.x, qw + fw.x, qd);
    float edge = min(min(f, 0.30 - f), qw - qd); q *= smoothstep(0.003, 0.012 + fw.y, min(f, 0.30 - f));
    if (q > 0.01) { dstone = fineStone(p, dst, gx, gy); haveD = true; col = mix(col, dstone * (0.86 + 0.28 * hb(qr + seed)), q); nn = mix(nn, vec2(0.0, (1.0 - smoothstep(0.0, 0.02, 0.30 - f)) * 0.5 - (1.0 - smoothstep(0.0, 0.02, f)) * 0.5), q); }
    if (c == 9) { float b = boxAA(vec2(0.5, hgt), vec2(0.0, eave - 0.34), vec2(1.0, eave - 0.2), fw); col = mix(col, dst, b * 0.8); shade = max(shade, under(vec2(0.5, hgt), vec2(-9.0, eave - 0.34), vec2(9.0, eave - 0.2), 0.05, vec2(0.0, sun2.y), fw)); }
  }
  if (old && kind == 1 && surf == 0 && L > 8.0 && hb(seed * 1.7 + L) < 0.3) {
    vec2 q = vec2(u - L * 0.5, hgt - eave + 0.75); float a = boxAA(q, vec2(-0.42, -0.24), vec2(0.42, 0.24), fw), dg = step(0.45, fract((q.x + 0.3) / 0.15)) * step(abs(q.x), 0.3) * step(abs(q.y), 0.08);
    col = mix(col, mix(dst * 1.05, dst * 0.3, dg * 0.8), a);
  }

  vec3 vv = normalize(cameraPosition - w); float ndv = clamp(dot(vv, Nw), 0.02, 1.0);   // (never over 1: seen dead straight on the sum below would break)
/*FAR*/  if (shop && hgt < 3.55) {
    // ---- shop fronts, one every ~5.5 m
    float nu = max(1.0, floor(L / 5.5 + 0.5)), uw = L / nu, unit = floor(u / uw), lu = u - unit * uw, uh = hb(unit * 5.31 + seed * 0.71 + floor(L)), uh2 = hb(unit * 2.17 + seed * 1.37 + 3.0);
    vec3 fasc = uh < 0.18 ? vec3(0.006, 0.008, 0.026) : uh < 0.34 ? vec3(0.006, 0.006, 0.007) : uh < 0.48 ? vec3(0.070, 0.008, 0.012) : uh < 0.62 ? vec3(0.010, 0.036, 0.018) : uh < 0.74 ? vec3(0.012, 0.042, 0.19) : uh < 0.86 ? vec3(0.13, 0.010, 0.012) : vec3(0.56, 0.54, 0.47);
    vec3 letter = uh < 0.86 ? vec3(0.66, 0.60, 0.46) : vec3(0.010, 0.012, 0.015), pil = dress || stone ? dst : rend ? vec3(0.33, 0.32, 0.29) : vec3(0.036, 0.036, 0.038); if (dress || stone) pil = fineStone(p, dst, gx, gy);
    float pw = 0.32; vec2 q = vec2(lu, hgt); vec3 sc = pil;
    float fas = boxAA(q, vec2(pw, 2.95), vec2(uw - pw, 3.45), fw), pin = clamp(boxAA(q, vec2(pw + 0.08, 3.0), vec2(uw - pw - 0.08, 3.4), fw) - boxAA(q, vec2(pw + 0.11, 3.03), vec2(uw - pw - 0.11, 3.37), fw), 0.0, 1.0), plq = boxAA(q, vec2(uw * 0.3, 3.08), vec2(uw * 0.7, 3.32), fw);
    // the name of the shop: on a plate, or straight on the board
    float nameNo = floor(hb(unit * 3.77 + seed * 2.13 + L) * 16.0), tw = uh2 < 0.45 ? min(uw * 0.38, 1.9) : min(3.0, uw - 2.0 * pw - 0.45), named = signText(nameNo, vec2((lu - uw * 0.5) * sg / tw, (hgt - 3.2) / (tw * 0.125)), vec2(gx.x / tw, gx.y / (tw * 0.125)), vec2(gy.x / tw, gy.y / (tw * 0.125))); int trade = tradeOf(nameNo);
    vec3 fcol = mix(fasc, letter, (uh2 < 0.45 ? plq * 0.85 : pin) * (1.0 - smoothstep(80.0, 200.0, dist))); fcol = mix(fcol, uh2 < 0.45 ? fasc * 0.8 : letter, named);
    bool left = uh2 < 0.5, shut = uh2 > 0.86; float dx0 = left ? pw + 0.15 : uw - pw - 1.15, dx1 = dx0 + 1.0, wx0 = left ? dx1 + 0.12 : pw + 0.12, wx1 = left ? uw - pw - 0.12 : dx0 - 0.12;
    float doorM = boxAA(q, vec2(dx0, 0.0), vec2(dx1, 2.35), fw), win = boxAA(q, vec2(wx0, 0.6), vec2(wx1, 2.8), fw), riser = boxAA(q, vec2(wx0, 0.0), vec2(wx1, 0.6), fw), nm = max(1.0, floor((wx1 - wx0) / 1.7 + 0.5)), mw = (wx1 - wx0) / nm;
    float fr = max(lineAA((fract((lu - wx0) / mw + 0.5) - 0.5) * mw, 0.028, fw.x), lineAA(hgt - 2.35, 0.028, fw.y)) * win; fr = max(fr, clamp(win - boxAA(q, vec2(wx0 + 0.05, 0.65), vec2(wx1 - 0.05, 2.75), fw), 0.0, 1.0));
    // behind the glass (shops.js)
    vec3 rl = vec3(dot(-vv, T), -vv.y, ndv); vec3 room = vec3(0.26, 0.23, 0.19);
    float F = 0.09 + 0.91 * pow(1.0 - ndv, 5.0), gl = max(win, boxAA(q, vec2(dx0 + 0.15, 0.9), vec2(dx1 - 0.15, 2.1), fw)) * (1.0 - fr) * (shut ? 0.0 : 1.0); if (gl > 0.01 && dist < 160.0) room = mix(shopRoom(vec2(sg > 0.0 ? lu : uw - lu, hgt), vec3(rl.x * sg, rl.yz), uw, trade, unit * 3.7 + seed, fw.x), room, smoothstep(90.0, 160.0, dist));
    sc = mix(sc, fasc * 1.1, riser); sc = mix(sc, fasc * 0.8, doorM); if (shut) { float r = fract(hgt / 0.08); sc = mix(sc, vec3(0.16, 0.165, 0.17) * (0.8 + 0.25 * smoothstep(0.0, 0.6, r)), win); nn.y = mix(nn.y, (r - 0.5) * 0.7, win); }
    sc = mix(sc, vec3(0.012), gl); sc = mix(sc, uh2 < 0.35 ? vec3(0.011, 0.011, 0.013) : uh2 < 0.62 ? fasc * 1.2 : vec3(0.50, 0.49, 0.45), fr * (shut ? 0.0 : 1.0)); sc = mix(sc, fcol, fas); sc = mix(sc, pil * 0.9, boxAA(q, vec2(0.0, 3.45), vec2(uw, 3.55), fw));
    shade = max(shade, under(q, vec2(0.0, 2.95), vec2(uw, 3.55), 0.14, sun2, fw)); shade = max(shade, under(q, vec2(0.0, 3.45), vec2(uw, 3.55), 0.10, sun2, fw));
    float ao = 1.0 - 0.45 * smoothstep(2.4, 2.95, hgt) * step(hgt, 2.95);
    bEmis += (room * 0.30 * (1.0 - F) + mirrorStreet(reflect(-vv, normalize(Nw + 0.004 * (n3.rgb - 0.5))), Nw, seed) * F) * gl;
    col = sc * ao; nn = mix(nn, vec2(0.0), 1.0 - (shut ? win : 0.0)); bRough = mix(0.55, 0.10, gl); bMetal = 0.0; bAO = mix(ao, 0.0, gl);
  }

  // ---- windows and doors
  bool openings = (surf == 0 || (shop && hgt > 3.6)) && L > 1.8 && hgt < eave - 0.25 && hgt > (old || rend ? -0.05 : 0.0);
  if (openings || bayW) {
    float hOff = shop ? 3.6 : 0.0; bool arched = kind == 6 || kind == 11; float fh = industrial ? 4.2 : (arched ? 7.0 : (mill ? 3.5 : 2.75));
    float nb = max(1.0, floor(L / (industrial ? 5.5 : (mill ? 2.6 : 3.1)) + 0.5)), bw = L / nb, bay = floor(u / bw), lu = u - bay * bw, fl = shop ? 1.0 + floor((hgt - hOff) / fh) : max(0.0, floor(hgt / fh)), lh = shop ? (hgt - hOff) - (fl - 1.0) * fh : hgt - fl * fh;
    float bayH = hb(bay * 3.7 + seed * 1.3 + L), wst = hb(seed * 0.71 + 0.3); bool mull = old && stone && !shop && !arched && !mill && !bayW && wst < 0.45;
    float winW = industrial ? min(bw * 0.7, 3.5) : (arched ? 1.1 : (mill ? 1.3 : (mull ? min(bw * 0.62, 1.9) : modern && !shop ? min(bw * 0.58, fl > 0.0 ? 1.55 : 1.9) : min(bw * 0.42, 1.12))));
    float winB = industrial ? 2.2 : (arched ? 1.2 : 0.85), winT = industrial ? 3.4 : (arched ? max(3.2, eave - 1.0) : 2.25); if (fl == 0.0 && !industrial && !arched) { winB = 0.88; winT = 2.2; }
    winT = min(winT, eave - 0.2 - (shop ? hOff + (fl - 1.0) * fh : fl * fh) - 0.25);
    bool door = !bayW && fl == 0.0 && bayH < (industrial ? 0.2 : 0.33) && L > 4.0, skip = !bayW && ((industrial && fl > 0.0) || (!door && bayH > 0.93 && !industrial));
    vec2 lo = vec2(bw * 0.5 - winW * 0.5, winB), hi = vec2(bw * 0.5 + winW * 0.5, winT);
    if (door) { float dw = industrial ? 1.8 : 0.49; lo = vec2(bw * 0.5 - dw, 0.03); hi = vec2(bw * 0.5 + dw, industrial ? 3.6 : old ? 2.42 : 2.08); hi.y = min(hi.y, eave - 0.3); }
    if (bayW) { lu = u; lh = hgt; bay = floor(w.x * 0.3) + floor(w.z * 0.3); fl = 0.0; float mm = L < 0.75 ? 0.07 : 0.10; lo = vec2(mm, 0.72); hi = vec2(L - mm, 2.45); }
    if (!skip && winT > winB + 0.4) {
      vec2 lp = vec2(lu, lh); float depth = bayW ? 0.05 : door ? 0.20 : modern ? 0.09 : 0.14;
      // the frame stands back in the wall: look through the wall's face to the plane behind it
      vec2 lp2 = lp - vec2(dot(vv, T), vv.y) * depth / max(ndv, 0.3); float open = boxAA(lp, lo, hi, fw), back = boxAA(lp2, lo, hi, fw), rim = industrial ? 0.05 : modern ? 0.065 : 0.055; vec2 li = lo + rim, hi2 = hi - rim; float inn = boxAA(lp2, li, hi2, fw), arch = 1.0;
      if (arched && !door) { float ar = (hi.x - lo.x) * 0.5; vec2 ac = vec2((lo.x + hi.x) * 0.5, hi.y - ar); arch = lh > ac.y ? 1.0 - smoothstep(ar - fw.x, ar + fw.x, length(lp - ac)) : 1.0; float a2 = lp2.y > ac.y ? 1.0 - smoothstep(ar - rim - fw.x, ar - rim + fw.x, length(lp2 - ac)) : 1.0; open *= arch; back *= arch; inn *= a2 * arch; }
      float fade = 1.0 - smoothstep(250.0, 600.0, dist), lit = boxAA(lp2 + sun2 * depth, lo, hi, fw + 0.008), wh = hb(bay * 1.9 + fl * 7.0 + seed), wj = hb(bay * 4.3 + fl * 2.9 + seed * 0.37); vec3 frameCol = shop ? vec3(0.62, 0.62, 0.59) : paintFrame(seed + (rend ? 0.5 : 0.0));
      // the way in through the wall
      vec3 rev = (dress || stone ? dst : rend ? tgt : tgt * m.rgb) * (lp2.y > hi.y ? 0.45 : lp2.y < lo.y ? 1.0 : 0.7);
      col = mix(col, rev, open * (1.0 - back) * fade); nn *= 1.0 - open * fade; bAO *= mix(1.0, 0.62, open); shade = max(shade, open * (1.0 - back) * 0.55 * fade);
      float pane = 0.0, seen = open * back * fade; vec3 inCol = frameCol;
      if (door) {
        // a panelled door, on old houses with a light above it
        vec3 dc = industrial ? vec3(0.17, 0.19, 0.20) : paintDoor(seed + bay * 0.37); vec2 q = lp2 - lo, sz = hi - lo; float top = old && !industrial && sz.y > 2.25 ? 2.0 : sz.y - 0.05, wd = sz.x; inCol = mix(frameCol, dc, boxAA(q, vec2(0.05, 0.0), vec2(wd - 0.05, top), fw));
        if (industrial) { float r = fract(q.y / 0.5); inCol *= 0.86 + 0.14 * smoothstep(0.0, 0.08, r); }
        else {
          float hx = abs(q.x - wd * 0.5); vec2 pc = vec2(wd * 0.235, 0.0), ph = vec2(wd * 0.145, 0.0); bool upper = q.y > 0.92; pc.y = upper ? (top + 0.98) * 0.5 : 0.50; ph.y = upper ? (top - 0.98) * 0.5 - 0.08 : 0.30;
          vec2 e = abs(vec2(hx, q.y) - pc) - ph; float d = max(e.x, e.y), bev = smoothstep(-0.045, -0.030, d) * (1.0 - smoothstep(-0.008, 0.004, d)), pn = 1.0 - smoothstep(-0.002, 0.004 + fw.x, d); bool glz = upper && hb(seed + bay * 2.3) < (modern ? 0.6 : 0.35);
          float lx = q.x > wd * 0.5 ? 1.0 : -1.0; vec2 bn = e.x > e.y ? vec2(sign(hx - pc.x) * lx, 0.0) : vec2(0.0, sign(q.y - pc.y)); nn += -bn * sg * vec2(1.0, sg) * bev * 0.55 * seen; inCol *= 1.0 - 0.22 * pn * bev;
          if (glz) pane = max(pane, 1.0 - smoothstep(-0.05 - fw.x, -0.045 + fw.x, d));
          float brass = max(boxAA(q, vec2(wd * 0.5 - 0.13, 1.00), vec2(wd * 0.5 + 0.13, 1.05), fw), 1.0 - smoothstep(0.022, 0.030 + fw.x, length(q - vec2(wd - 0.13, 0.99)))); inCol = mix(inCol, vec3(0.42, 0.33, 0.15), brass); bMetal = max(bMetal, brass * seen);
          if (top < sz.y - 0.2) { pane = max(pane, boxAA(q, vec2(0.07, top + 0.07), vec2(wd - 0.07, sz.y - 0.06), fw)); inCol = mix(inCol, frameCol, boxAA(q, vec2(0.0, top - 0.005), vec2(wd, top + 0.05), fw)); }
        }
        bRough = mix(bRough, 0.32, seen);
      } else {
        int st = mill ? 5 : industrial ? 4 : bayW ? (old && wst < 0.5 ? 1 : 0) : mull ? 2 : modern ? (hi.x - lo.x > 1.45 ? 4 : 3) : wst < 0.62 ? 0 : wst < 0.80 ? 1 : wst < 0.88 ? 2 : 3; if (bayW && L < 0.8) st = 0; if (shop) st = 1;
        float gb = bars(lp2, li, hi2, st, wj, fw); if (bayW) gb = max(gb, lineAA(lp2.y - 2.02, 0.03, fw.y));
        pane = inn * (1.0 - gb); lit *= 1.0 - 0.75 * bars(lp2 + sun2 * 0.03, li, hi2, st, wj, fw) * inn;   // bars and rail throw a thin line on what is behind them
        bRough = mix(bRough, 0.45, seen);
      }
      col = mix(col, inCol, seen); shade = max(shade, seen * (1.0 - lit)); bAO *= mix(1.0, 0.75, seen); pane *= seen;
      if (pane > 0.003) {
        // ---- behind the glass: a room of its own for every window
        float F = 0.15 + 0.85 * pow(1.0 - ndv, 5.0), lamp = uGrey * step(hb(seed * 1.91 + bay * 3.37 + fl * 1.3), industrial ? 0.6 : 0.36), wy = (lp2.y - lo.y) / max(hi.y - lo.y, 0.1),   // on a dark wet day some have the light on
          wxr = (lp2.x - lo.x) / max(hi.x - lo.x, 0.1); vec3 roomE = vec3(0.012, 0.012, 0.013);
        if (!door && dist < (uInterior > 0.5 ? 140.0 : 45.0)) {
          vec3 rl = vec3(dot(-vv, T), -vv.y, max(ndv, 0.05)); float Wr = max(3.2, (hi.x - lo.x) * 2.2), Hr = max(2.6, hi.y - lo.y + 1.2), Dr = 3.0 + 2.0 * hb(seed + bay * 1.3 + fl), floorY = lo.y - 0.9;   // (a tall church window needs a tall room: from above its ceiling the sums below run away)
           vec3 ro = vec3(lp2.x - (lo.x + hi.x) * 0.5, lp2.y - floorY, 0.0);
          float tx = ((rl.x > 0.0 ? Wr * 0.5 : -Wr * 0.5) - ro.x) / (abs(rl.x) < 1e-4 ? (rl.x > 0.0 ? 1e-4 : -1e-4) : rl.x), ty = ((rl.y > 0.0 ? Hr : 0.0) - ro.y) / (abs(rl.y) < 1e-4 ? (rl.y > 0.0 ? 1e-4 : -1e-4) : rl.y), tz = Dr / rl.z, tm = min(tx, min(ty, tz)); vec3 hp = ro + rl * max(tm, 0.0); float rh = hb(seed * 3.3 + bay * 7.1 + fl * 1.9);
          vec3 wallC = rh < 0.3 ? vec3(0.50, 0.42, 0.30) : rh < 0.55 ? vec3(0.40, 0.45, 0.47) : rh < 0.75 ? vec3(0.46, 0.35, 0.26) : vec3(0.32, 0.37, 0.28), rc;
          if (tm == ty && rl.y < 0.0) rc = rh < 0.5 ? vec3(0.10, 0.042, 0.016) : vec3(0.08, 0.07, 0.09); else if (tm == ty) rc = vec3(0.62, 0.61, 0.56);
          else if (tm == tz) { rc = wallC; float fx = hb(rh * 13.0); if (fx < 0.55 && hp.y < 0.85 && abs(hp.x - (fx - 0.27) * Wr) < 0.9) rc = vec3(0.024, 0.014, 0.010) * (1.0 + 3.0 * fx); if (fx > 0.6 && abs(hp.x) < 0.45 && hp.y < 2.05) rc = vec3(0.15, 0.095, 0.05); if (abs(hp.x + 0.6 * (fx - 0.5)) < 0.3 && abs(hp.y - 1.6) < 0.22) rc = vec3(0.05, 0.07, 0.13) * (0.6 + fx); }
          else rc = wallC * 0.72;
          roomE = rc * (rh < 0.5 ? vec3(1.08, 0.98, 0.86) : vec3(0.95, 1.0, 1.06)) * exp(-1.5 * hp.z / Dr) * (0.55 + 0.6 * hb(rh * 5.0)) * 0.13;
          roomE = mix(roomE, rc * vec3(1.15, 0.80, 0.46) * (0.75 - 0.35 * hp.z / Dr), lamp);
        }
        if (!door) {
          // net curtains, blinds and curtains hang right behind the glass and take the daylight
          vec3 day = (daylight() * 0.55 + uSunColor * max(sn, 0.0) * lit * 0.05) * 0.9; float fold = 0.78 + 0.22 * sin(lp2.x * 62.0 + 4.0 * hb(wh * 3.0) + 1.6 * sin(lp2.x * 17.0)), cov = 0.0; vec3 cc = vec3(0.0); fold = mix(fold, 0.8, clamp(fw.x * 14.0, 0.0, 1.0));
          if (wh < 0.30) { cov = (1.0 - smoothstep(0.52, 0.56, wy)) * 0.72; cc = vec3(0.60, 0.60, 0.57) * fold; }
          else if (wh < 0.52) { float bl = 0.25 + 0.55 * hb(wh * 9.0); cov = smoothstep(1.0 - bl - 0.01, 1.0 - bl + 0.01, wy); cc = (hb(wh * 5.0) < 0.5 ? vec3(0.50, 0.44, 0.32) : vec3(0.42, 0.42, 0.40)) * (0.85 + 0.15 * smoothstep(0.0, 0.5, fract(lp2.y / 0.05))); }
          if (wh > 0.36) { float dr = smoothstep(0.30 + 0.08 * hb(wh * 7.0), 0.34 + 0.08 * hb(wh * 7.0), abs(wxr - 0.5)); cov = max(cov, dr * 0.96); float tn = hb(wh * 13.0); cc = mix(cc, (tn < 0.3 ? vec3(0.34, 0.27, 0.18) : tn < 0.55 ? vec3(0.16, 0.18, 0.21) : tn < 0.8 ? vec3(0.30, 0.13, 0.10) : vec3(0.42, 0.41, 0.38)) * fold, dr); }
          roomE = mix(roomE, cc * day * 0.42 + cc * vec3(0.62, 0.40, 0.20) * lamp, cov);
        } else if (hb(seed + bay) < 0.7) roomE = daylight() * vec3(0.10, 0.105, 0.10);   // frosted
        vec3 R = reflect(-vv, normalize(Nw + (modern ? 0.012 : 0.028) * (texture2D(uNoise, lp2 * (modern ? 0.05 : 0.22) + wj).rgb - 0.5) + 0.010 * vec3(wj - 0.5, wh - 0.5, wj - 0.5)));
        bEmis += (roomE * (1.0 - F) + mirrorStreet(R, Nw, seed * 0.13) * F) * pane; col = mix(col, vec3(0.010), pane); bRough = mix(bRough, 0.10, pane); bMetal *= 1.0 - pane; bAO *= 1.0 - pane;
      }
      // ---- sill, lintel, step
      if (!industrial && !bayW) {
        vec2 a0 = vec2(lo.x - 0.09, lo.y - (modern ? 0.07 : 0.13)), a1 = vec2(hi.x + 0.09, lo.y), b0 = vec2(lo.x - 0.13, hi.y), b1 = vec2(hi.x + 0.13, hi.y + (modern ? 0.215 : 0.20)); bool soldier = brick && (modern ? h3 < 0.6 : h3 < 0.22); float sill = door ? 0.0 : boxAA(lp, a0, a1, fw), lin = arched || rend ? 0.0 : boxAA(lp, b0, b1, fw), stp = door ? boxAA(lp, vec2(lo.x - 0.14, -0.16), vec2(hi.x + 0.14, 0.05), fw) : 0.0;
        float sur = dress && c == 9 ? clamp(boxAA(lp, lo - 0.16, hi + 0.16, fw) - open, 0.0, 1.0) : door && old ? clamp(boxAA(lp, vec2(lo.x - 0.15, lo.y), vec2(hi.x + 0.15, hi.y), fw) - open, 0.0, 1.0) * step(h1, 0.5) : 0.0; float any = max(max(sill, stp), max(lin, sur)) * fade;
        if (any > 0.01) {
          if (!haveD) dstone = fineStone(p + bay * 1.3, dst, gx, gy); vec3 dd = dstone; vec2 dn = vec2(0.0);
          if (soldier && lin > 0.01) { float k = (lp.x - b0.x) / 0.075, f = fract(k), h = hb(floor(k) + seed); dd = mix(vec3(0.27, 0.24, 0.20), tgt * (0.75 + 0.5 * h), smoothstep(0.02, 0.10 + fw.x * 8.0, min(f, 1.0 - f))); dd = mix(dd, tgt, clamp(fw.x * 18.0, 0.0, 1.0)); }
          else if (lin > 0.01) dn.y = (1.0 - smoothstep(0.0, 0.02, lp.y - b0.y)) * -0.5;
          if (sill > 0.01) { float t = smoothstep(a1.y - 0.035, a1.y - 0.01, lp.y); dn.y = t * 0.7; dd *= 1.0 + 0.12 * t; }
          if (stp > 0.01) { dn.y = smoothstep(0.02, 0.045, lp.y) * 0.8; dd *= 0.8 + 0.2 * smoothstep(-0.1, 0.05, lp.y); }
          col = mix(col, dd, any); nn = mix(nn, dn, any); bRough = mix(bRough, 0.85, any); bAO = mix(bAO, 0.9, any);
        }
        if (!door) { float us = under(lp, a0, a1, modern ? 0.04 : 0.06, sun2, fw) * (1.0 - sill); shade = max(shade, us * fade); col *= 1.0 - 0.30 * fade * boxAA(lp, vec2(a0.x, a0.y - 0.05), vec2(a1.x, a0.y), fw + vec2(0.0, 0.015)); float run = smoothstep(0.0, 1.0, 1.0 - (a0.y - lp.y) / 0.9) * step(lp.y, a0.y) * (lineAA(lp.x - a0.x - 0.03, 0.035, fw.x + 0.02) + lineAA(lp.x - a1.x + 0.03, 0.035, fw.x + 0.02)); col *= 1.0 - 0.30 * run * wj * fade; }
        if (mull && !door) { float wq = hi.x - lo.x, nl = max(2.0, floor(wq / 0.6 + 0.5)), mp = abs(fract((lp.x - lo.x) / wq * nl + 0.5) - 0.5) * wq / nl, mu = (1.0 - smoothstep(0.06 - fw.x, 0.06 + fw.x, mp)) * open * step(lo.x + 0.1, lp.x) * step(lp.x, hi.x - 0.1) * fade; col = mix(col, dst * 0.9, mu); bEmis *= 1.0 - mu; bAO = mix(bAO, 0.9, mu); shade *= 1.0 - mu; bRough = mix(bRough, 0.9, mu); }
      }
      if (bayW) {
        // sill and head of a bay in stone or paint, the wall's own brick or stone below
        float a = max(boxAA(lp, vec2(-0.1, 0.60), vec2(L + 0.1, 0.72), fw), boxAA(lp, vec2(-0.1, 2.45), vec2(L + 0.1, 2.96), fw)), sd = clamp(1.0 - open - a, 0.0, 1.0) * step(0.72, lp.y); dstone = fineStone(p, dst, gx, gy); col = mix(col, dstone, max(a, sd)); nn *= 1.0 - max(a, sd);
        nn.y += lineAA(lp.y - 0.71, 0.02, fw.y) * 0.6 + lineAA(lp.y - 2.93, 0.03, fw.y) * 0.5; shade = max(shade, under(lp, vec2(-0.1, 0.60), vec2(L + 0.1, 0.72), 0.05, sun2, fw)); shade = max(shade, under(lp, vec2(-0.1, 2.72), vec2(L + 0.1, 2.96), 0.07, sun2, fw) * (1.0 - open)); bAO = mix(bAO, 0.9, max(a, sd));
      }
    }
  }
/*END*//*NEAR*/
  // ---- round the real openings of a wall: lintel, the shade and the dirt under a sill, the thickness of the wall
  if (vO.z > vO.x && vS.x < 200.0) {
    vec2 lo = vO.xy * 0.01, hi = vO.zw * 0.01, lp = vec2(u, hgt); int head = int(vS.x + 0.5), pt = int(vS.z + 0.5); bool sill = vS.y > 0.5; float din = vS.w * 0.01; vec3 tr = pt > 0 ? TRIM[pt] * (0.86 + 0.2 * n3.g) : fineStone(p + lo.x * 1.3, dst, gx, gy);
    if (surf == 14) {
      // jambs, underside: in the shade of the wall except where the sun comes in through the opening
      vec3 up = vec3(0.0, 1.0, 0.0); float side = u <= lo.x + 1e-3 ? 1.0 : -1.0; if (abs(Nw.y) > 0.5) { col = Nw.y < 0.0 ? tgt * 0.75 : dst * 0.7; nn = vec2(0.0); bAO = 1.0; }
      else { vec3 Nf = cross(Nw * side, up), Tf = Nw * side; float s2 = dot(uSunDir, Nf); vec2 to = s2 > 0.04 ? vec2(dot(uSunDir, Tf), uSunDir.y) / s2 : vec2(99.0); shade = max(shade, 1.0 - boxAA(vec2(side > 0.0 ? lo.x : hi.x, hgt) + to * din, lo - vec2(0.004), hi + vec2(0.004), vec2(max(fw.y, 0.006)))); if (pt > 0 && head == 4) { col = tr; nn = vec2(0.0); } }
      bAO *= mix(1.0, 0.62, clamp(din / 0.18, 0.0, 1.0));
    } else {
      float fade = 1.0 - smoothstep(110.0, 200.0, dist), by = max(max(lo.x - u, u - hi.x), max(lo.y - hgt, hgt - hi.y)); bAO *= 1.0 - 0.30 * fade * (1.0 - smoothstep(0.0, 0.07, by));
      if (surf == 7 && hgt > lo.y - 0.10) { col = tr; nn = vec2(0.0); bAO = max(bAO, 0.85); }   // posts and head of a bay
      if (head == 0 || head == 3) {   // a slab of stone, or bricks on end
        float h = modern ? 0.215 : 0.225, wd = modern ? 0.11 : 0.12; vec2 b0 = vec2(lo.x - wd, hi.y), b1 = vec2(hi.x + wd, hi.y + h); float a = boxAA(lp, b0, b1, fw) * fade; vec3 dd = tr * (0.90 + 0.16 * hb(lo.x + seed)); vec2 dn = vec2(0.0);
        if (head == 3) { float k = (lp.x - b0.x) / 0.075, f = fract(k), hh = hb(floor(k) + seed); dd = mix(vec3(0.25, 0.225, 0.185), tgt * (0.78 + 0.45 * hh), smoothstep(0.02, 0.10 + fw.x * 8.0, min(f, 1.0 - f))); dd = mix(dd, tgt, clamp(fw.x * 18.0, 0.0, 1.0)); }
        else { vec2 q = min(lp - b0, b1 - lp); float jt = 1.0 - smoothstep(0.0, 0.007 + fw.y, min(q.x, q.y)); dd *= 1.0 - 0.35 * jt * step(0.012, lp.y - b0.y); dn = vec2(0.0, smoothstep(0.02, 0.0, b1.y - lp.y) * 0.35 - smoothstep(0.02, 0.0, lp.y - b0.y) * 0.4); }
        col = mix(col, dd, a); nn = mix(nn, dn, a); bRough = mix(bRough, 0.85, a); bAO = mix(bAO, 0.94, a);
      }
      if (sill) { vec2 a0 = vec2(lo.x - 0.09, lo.y - (modern ? 0.06 : 0.12)), a1 = vec2(hi.x + 0.09, lo.y); float us = under(lp, a0, a1, modern ? 0.045 : 0.062, sun2, fw); shade = max(shade, us * fade); bAO *= 1.0 - 0.35 * fade * smoothstep(0.12, 0.0, a0.y - lp.y) * step(lp.y, a0.y) * step(a0.x, lp.x) * step(lp.x, a1.x);
        float run = smoothstep(0.0, 1.0, 1.0 - (a0.y - lp.y) / 1.1) * step(lp.y, a0.y), wv = texture2D(uNoise, vec2(lp.x * 2.1, lp.y * 0.12) + seed * 0.07).b; col *= 1.0 - (old ? 0.36 : 0.22) * run * fade * smoothstep(0.35, 0.75, wv + 0.35 * (lineAA(lp.x - a0.x - 0.03, 0.05, fw.x + 0.03) + lineAA(lp.x - a1.x + 0.03, 0.05, fw.x + 0.03))) * step(a0.x - 0.05, lp.x) * step(lp.x, a1.x + 0.05); }
      if (head == 1 || head == 2 || head == 4) { float e = head == 4 ? 0.09 : 0.05; vec2 b0 = vec2(lo.x - 0.18, hi.y + (head == 4 ? 0.13 : 0.02)), b1 = vec2(hi.x + 0.18, hi.y + 0.2); shade = max(shade, under(lp, b0, b1, e, sun2, fw) * fade * step(0.0, by)); }
    }
  }
/*END*/
  bAlb = col; hbSun *= 1.0 - shade; float z = sqrt(max(0.06, 1.0 - dot(nn, nn))); bN = normalize(Nw * z + Tr * nn.x + vec3(0.0, 1.0, 0.0) * nn.y);
}

void roofSurface(vec3 w, vec3 Nw, int c, bool old, int kind, int look, float seed, float dist) {
  vec3 Tr = normalize(cross(vec3(0.0, 1.0, 0.0), Nw) + vec3(1e-5)); float slope = sqrt(max(1.0 - Nw.y * Nw.y, 0.05)); vec3 Up = normalize(cross(Nw, Tr));
  vec2 p = vec2(dot(w, Tr), w.y / slope), gx = vec2(dot(qX, Tr), qX.y / slope), gy = vec2(dot(qY, Tr), qY.y / slope), fw = max((abs(gx) + abs(gy)) * 0.7, vec2(1e-4)); float up = (w.y - vWf.z) / slope;
  bool industrial = kind == 3 || kind == 4 || kind == 5, st = c == 4 || c == 5 || c == 9; float fk = float(look) * 3.1 + float(c), h1 = hb(fk + 9.7), h2 = hb(fk * 1.7 + 12.9);
  int l; vec3 tgt;   // slates on stone and old houses, clay or concrete tiles on the rest
  if (st || kind == 6 || kind == 13 || (old && h1 < 0.75) || c == 2) { l = st && old && h1 < 0.4 ? ${MAS.plain} : ${MAS.slate}; tgt = l == ${MAS.plain} ? vec3(0.150, 0.138, 0.112) : h2 < 0.6 ? vec3(0.108, 0.114, 0.124) : vec3(0.130, 0.130, 0.128); }
  else if (c == 0 || c == 3 || c == 8 || old) { l = h1 < 0.72 ? ${MAS.plain} : ${MAS.pantile}; tgt = h2 < 0.35 ? vec3(0.205, 0.098, 0.064) : h2 < 0.75 ? vec3(0.150, 0.088, 0.064) : vec3(0.110, 0.074, 0.060); }
  else { l = ${MAS.conc}; tgt = h2 < 0.4 ? vec3(0.112, 0.104, 0.096) : h2 < 0.75 ? vec3(0.150, 0.098, 0.074) : vec3(0.078, 0.078, 0.080); }
  if (industrial) { l = ${MAS.conc}; tgt = vec3(0.15, 0.155, 0.16); }
  float sc = 1.0;
/*NEAR*/
  { int rk = int(vS.x + 0.5); if (rk == 1) { l = ${MAS.slate}; tgt = h2 < 0.6 ? vec3(0.092, 0.097, 0.106) : vec3(0.112, 0.112, 0.110); } else if (rk == 2) { l = ${MAS.plain}; sc = 0.40; tgt = vec3(0.150, 0.134, 0.104); } else if (rk == 3) { l = ${MAS.plain}; tgt = h2 < 0.4 ? vec3(0.185, 0.088, 0.058) : vec3(0.135, 0.080, 0.060); } else if (rk == 4) { l = ${MAS.conc}; tgt = h2 < 0.4 ? vec3(0.110, 0.102, 0.094) : h2 < 0.75 ? vec3(0.142, 0.094, 0.072) : vec3(0.076, 0.076, 0.078); } }
/*END*/
  vec2 sl; vec4 m = mPhoto(l, p * sc, float(look) * 5.0 + seed * 0.3, gx * sc, gy * sc, sl); vec4 big = texture2D(uNoise, w.xz / 9.0), n = texture2D(uNoise, w.xz / 2.3);
  vec3 col = tgt * m.rgb * (0.84 + 0.32 * big.g); float cav = smoothstep(0.05, 0.5, m.a);
  if (industrial) { float ph = p.x / 0.3 * 6.2832, far = clamp(fw.x / 0.14, 0.0, 1.0); col = tgt * (0.9 + 0.2 * big.g) * mix(0.9 + 0.1 * sin(ph), 0.9, far); sl = vec2(-cos(ph) * 0.4 * (1.0 - far), 0.0); cav = 1.0; }
  // moss and lichen: on old roofs, on the side the sun does not reach, thicker towards the gutter
  float moss = smoothstep(0.52, 0.80, n.g * 0.55 + big.r * 0.55 - 0.10 * m.a) * (old ? 0.55 : 0.28) * (0.6 + 0.7 * clamp(-Nw.z, 0.0, 1.0)) * (1.0 - 0.5 * smoothstep(0.0, 3.5, up));
  col = mix(col, vec3(0.070, 0.082, 0.026), moss); col = mix(col, vec3(0.34, 0.31, 0.20), smoothstep(0.80, 0.92, n.b) * (old ? 0.35 : 0.12) * (1.0 - smoothstep(30.0, 60.0, dist)));
  col *= mix(0.74, 1.0, smoothstep(-0.1, 0.8, up)) * (1.0 - 0.18 * smoothstep(0.55, 0.85, texture2D(uNoise, vec2(p.x * 0.5, p.y * 0.05)).b));
  bAO = mix(0.6, 1.0, cav); bRough = l == ${MAS.slate} ? 0.76 : 0.88; bRough = mix(bRough, 0.95, moss); vec2 nn = sl * 1.1;
  // roof-lights, and here and there solar panels on the sunny side
  { float ca = floor(p.x / 6.5), hs = hb(ca * 3.1 + seed * 0.37); vec2 q = vec2(p.x - ca * 6.5 - 3.25, up); float a = boxAA(q, vec2(-0.32, 0.98), vec2(0.32, 1.92), fw) * step(hs, 0.16), b = boxAA(q, vec2(-0.27, 1.03), vec2(0.27, 1.87), fw) * step(hs, 0.16);
    float F = 0.06 + 0.94 * pow(1.0 - clamp(dot(normalize(cameraPosition - w), Nw), 0.0, 1.0), 5.0); col = mix(col, vec3(0.045), a); col = mix(col, vec3(0.012), b); bEmis += mirrorStreet(reflect(normalize(w - cameraPosition), Nw), Nw, seed) * F * b; bRough = mix(bRough, 0.12, b); nn *= 1.0 - a; bAO *= 1.0 - b; }
  if (!old && !st && kind <= 2 && Nw.z > 0.25 && hb(seed * 1.37 + 0.4) < 0.13) {
    float one = step(500.0, vW.x), px = vW.x - 1000.0 * one; vec2 q = vec2(px, up - 0.7) / vec2(1.02, 1.68), id = floor(q), f = fract(q); float on = step(abs(px), 2.04) * step(0.0, q.y) * step(q.y, 2.0 - one);   // (how many rows fit: panelRows in bldgeo.js)
    if (on > 0.5) { vec2 fq = fw / vec2(1.02, 1.68); float fr = 1.0 - boxAA(f, vec2(0.02, 0.015), vec2(0.98, 0.985), fq); vec2 cq = abs(fract(f * vec2(6.0, 10.0)) - 0.5); float cl = smoothstep(0.46, 0.49, max(cq.x, cq.y)) * (1.0 - smoothstep(0.02, 0.06, fq.x)); vec3 vv = normalize(cameraPosition - w); float F = 0.05 + 0.95 * pow(1.0 - clamp(dot(vv, Nw), 0.0, 1.0), 5.0);
      col = mix(mix(vec3(0.006, 0.010, 0.026), vec3(0.05, 0.055, 0.06), cl), vec3(0.20, 0.205, 0.21), fr); bEmis += mirrorStreet(reflect(-vv, Nw), Nw, seed) * F * (1.0 - fr); bRough = 0.16; nn = vec2(0.0); bAO = fr; }
  }
  bAlb = col; bN = normalize(Nw * sqrt(max(0.06, 1.0 - dot(nn, nn))) + Tr * nn.x + Up * nn.y);
}

void buildingSurface(vec3 w, vec3 Nw) {
  qX = dFdx(w); qY = dFdy(w); qU = dFdx(vW.x); qV = dFdy(vW.x);
  int cb = int(vB.x + 0.5), kind = int(vB.y + 0.5), surf = int(vB.z + 0.5), look = cb / 32, craw = cb - look * 32; bool old = craw >= 16; int c = old ? craw - 16 : craw; float seed = vB.w, dist = distance(w, cameraPosition);
  bRough = 0.85; bMetal = 0.0; bAO = 1.0; bEmis = vec3(0.0); bN = Nw; hbSun = houseSun(w, Nw, w.y - vWf.y);
  bool industrial = kind == 3 || kind == 4 || kind == 5, st = c == 4 || c == 5 || c == 9; vec4 n4 = texture2D(uNoise, vec2(w.x + w.z, w.y) / 1.1);
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), Nw) + vec3(1e-5)); vec2 pp = vec2(dot(w, r), w.y), px = vec2(dot(qX, r), qX.y), py = vec2(dot(qY, r), qY.y);
  if (surf == 0 || surf == 3 || surf == 5 || surf == 7 || surf == 13 || surf == 14) wallSurface(w, Nw, c, old, kind, surf, look, seed, dist);
  else if (surf == 1) roofSurface(w, Nw, c, old, kind, look, seed, dist);
  else if (surf == 8) {   // boards along the edge of the roof
    float h = hb(seed * 7.7 + 3.0); vec3 fc = old ? (st ? vec3(0.17, 0.15, 0.115) : vec3(0.016, 0.016, 0.018)) : h < 0.55 ? vec3(0.56, 0.56, 0.54) : h < 0.7 ? vec3(0.16, 0.10, 0.06) : vec3(0.022);
    bAlb = fc * (0.82 + 0.3 * n4.g); bRough = 0.5;
  } else if (surf == 9) {   // ridge tiles
    float q = fract(vW.x / 0.45); bAlb = ((st || c == 2 || old) ? vec3(0.105, 0.108, 0.112) : vec3(0.135, 0.078, 0.056)) * (0.7 + 0.4 * smoothstep(0.0, 0.12, q)) * (0.8 + 0.4 * n4.g); bRough = 0.8;
  } else if (surf == 12) { bAlb = vec3(0.33, 0.34, 0.35); bRough = 0.4; bMetal = 0.3; }
  else if (surf == 10) { bAlb = vec3(0.012, 0.012, 0.014); bRough = 0.35; }
  else if (surf == 11) {   // coping of a chimney, church tower
    vec2 s; vec4 d = kind == 6 ? mPhoto(${MAS.ashlar}, pp, seed, px, py, s) : mPhoto(${MAS.dash}, pp * 0.8, seed, px * 0.8, py * 0.8, s); bAlb = (kind == 6 ? vec3(0.205, 0.176, 0.130) : st ? vec3(0.20, 0.178, 0.135) : vec3(0.27, 0.25, 0.21)) * d.rgb * (1.0 - 0.35 * smoothstep(0.4, 0.8, n4.r)); bRough = 0.9;
  } else if (surf == 6) { bAlb = vec3(0.225, 0.088, 0.045) * (0.7 + 0.5 * n4.r) * (1.0 - 0.35 * smoothstep(0.5, 0.8, n4.b)); bRough = 0.85; }
  else if (surf == 4) { bAlb = vec3(0.018, 0.016, 0.014); bRough = 0.9; bAO = 0.6; }
  else {
    // flat roofs: felt or grey sheet, puddle marks, algae, a few roof-lights
    float rt = hb(seed * 2.3); vec3 col = industrial ? (rt < 0.5 ? vec3(0.215, 0.225, 0.225) : vec3(0.165, 0.17, 0.17)) : (rt < 0.6 ? vec3(0.082, 0.082, 0.087) : vec3(0.165, 0.165, 0.17)); vec4 rs = texture2D(uNoise, w.xz / 23.0);
    col *= 0.85 + 0.25 * n4.r; col = mix(col, col * 0.7, smoothstep(0.55, 0.8, rs.r) * 0.6); col = mix(col, col * vec3(0.8, 0.9, 0.7), smoothstep(0.6, 0.85, rs.g) * 0.5); bRough = 0.85;
    if (industrial) { float far = clamp((abs(qX.x) + abs(qY.x)) / 0.15, 0.0, 1.0); col *= 0.94 + 0.06 * mix(0.5 + 0.5 * sin(w.x * 20.944), 0.5, far); float rl = step(0.86, fract(w.z / 7.0)) * step(0.3, fract(w.x / 9.0)); col = mix(col, vec3(0.15, 0.165, 0.175), rl * 0.8); bRough = mix(0.6, 0.3, rl); }
    bAlb = col;
  }
  // rain: slates shine, brick and stone soak it up from the top and the foot
  if (uWet > 0.01) { float up = max(Nw.y, 0.0), soak = uWet * (surf == 1 ? 1.0 : 0.35 + 0.65 * up); bAlb *= 1.0 - 0.42 * soak; bRough = mix(bRough, surf == 1 ? 0.24 : 0.55, soak * (surf == 1 ? 0.85 : 0.4)); }
}
`;
// near: the houses along the ride, whose windows and doors are real openings (houses.js); otherwise everything is painted on
const keep = (s, no) => s.replace(new RegExp(`/\\*${no}\\*/[\\s\\S]*?/\\*END\\*/`, 'g'), '').replace(/\/\*(NEAR|FAR|END)\*\//g, '');
export const HOUSE_GLSL = keep(PAINT, 'NEAR'), NEAR_GLSL = keep(PAINT, 'FAR');
