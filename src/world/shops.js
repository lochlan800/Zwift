import * as THREE from 'three';
import { sent } from '../render/diet.js';

// The shops of the town centre: a made-up name over every door and, behind the glass, a lit room with shelves, a counter
// and something in the window that goes with the trade.
// k: 0 shelves of goods, 1 bread and pies, 2 tables under lamps, 3 hairdresser (frosted glass), 4 flowers, fruit, 5 clothes, 6 houses for sale
const SHOPS = [
  ['The Corner Shop', 0, 'bold 44px Arial, Helvetica, sans-serif'], ['Cluntergate Bakery', 1, 'italic bold 46px Georgia, "Times New Roman", serif'],
  ['Café on the Corner', 2, '600 44px "Trebuchet MS", Verdana, sans-serif'], ['High Street Barbers', 3, 'bold 42px Georgia, "Times New Roman", serif'],
  ['Books & Cards', 0, '46px Georgia, "Times New Roman", serif'], ['Flowers by Rose', 4, 'italic 50px "Brush Script MT", "Segoe Script", Georgia, cursive'],
  ['Wool & Ribbon', 5, 'italic 46px Georgia, "Times New Roman", serif'], ['FISH & CHIPS', 2, 'bold 46px Arial, Helvetica, sans-serif'],
  ['The Fruit Basket', 4, 'bold 44px "Trebuchet MS", Verdana, sans-serif'], ['Family Butchers', 1, 'bold 44px Georgia, "Times New Roman", serif'],
  ['HARDWARE', 0, 'bold 48px "Arial Narrow", Arial, sans-serif'], ['Second Time Round', 5, '600 42px Verdana, "Trebuchet MS", sans-serif'],
  ['Village Pharmacy', 0, 'bold 42px Verdana, Arial, sans-serif'], ['Hair & Beauty', 3, '300 46px "Segoe UI", Helvetica, Arial, sans-serif'],
  ['DRY CLEANING', 5, 'bold 44px Arial, Helvetica, sans-serif'], ['Homes & Lettings', 6, '600 43px "Segoe UI", Helvetica, Arial, sans-serif'],
];
// over the doors of works and workshops: what they do, no names of firms
const WORKS = [
  ['JOINERY WORKS', 'bold 46px Arial, Helvetica, sans-serif'], ['Motor Repairs', 'bold 46px "Trebuchet MS", Verdana, sans-serif'], ['TYRES & EXHAUSTS', 'bold 42px "Arial Narrow", Arial, sans-serif'], ['TIMBER YARD', 'bold 46px Georgia, "Times New Roman", serif'],
  ['Plumbing Supplies', '600 42px Verdana, "Trebuchet MS", sans-serif'], ['ENGINEERING', 'bold 48px Arial, Helvetica, sans-serif'], ['BUILDERS MERCHANT', 'bold 40px Arial, Helvetica, sans-serif'], ['UNIT TO LET', 'bold 48px "Arial Narrow", Arial, sans-serif'],
];
export const TRADES = WORKS.length;
const W = 512, H = 64, NAMES = [...SHOPS.map((s) => [s[0], s[2]]), ...WORKS], ROWS = NAMES.length / 2;
// all the names in one picture, white on black, two across
export function shopSigns() {
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * ROWS; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  NAMES.forEach(([name, font], i) => { g.save(); g.translate((i % 2 + 0.5) * W, (Math.floor(i / 2) + 0.5) * H + 2); g.font = font; const w = g.measureText(name).width, k = Math.min(1, (W - 26) / w); g.scale(k, Math.min(1, k * 1.15)); g.fillText(name, 0, 0); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return sent(t);
}
const trade = SHOPS.map((s) => s[1]), pick = (i, n) => (n === 1 ? trade[i] : `(s < ${i + n / 2}.0 ? ${pick(i, n / 2)} : ${pick(i + n / 2, n / 2)})`);

export const SIGN_GLSL = /* glsl */`
uniform sampler2D uSigns;
float signText(float s, vec2 q, vec2 gx, vec2 gy) { if (abs(q.x) > 0.5 || abs(q.y) > 0.5) return 0.0; vec2 k = vec2(0.5, ${(1 / ROWS).toFixed(6)}); return textureGrad(uSigns, (vec2(mod(s, 2.0), floor(s * 0.5)) + vec2(q.x + 0.5, 0.5 - q.y)) * k, vec2(gx.x, -gx.y) * k, vec2(gy.x, -gy.y) * k).r; }
`;
export const SHOP_GLSL = /* glsl */`
${SIGN_GLSL}
int tradeOf(float s) { return ${pick(0, 16)}; }
vec3 cloth(float h) { return h < 0.18 ? vec3(0.05, 0.08, 0.20) : h < 0.34 ? vec3(0.48, 0.10, 0.12) : h < 0.48 ? vec3(0.58, 0.52, 0.40) : h < 0.62 ? vec3(0.12, 0.30, 0.30) : h < 0.76 ? vec3(0.62, 0.36, 0.40) : h < 0.88 ? vec3(0.20, 0.24, 0.13) : vec3(0.60, 0.60, 0.58); }
vec3 stock(float h) { return h < 0.16 ? vec3(0.50, 0.045, 0.035) : h < 0.30 ? vec3(0.62, 0.40, 0.05) : h < 0.42 ? vec3(0.05, 0.16, 0.42) : h < 0.54 ? vec3(0.62, 0.60, 0.54) : h < 0.66 ? vec3(0.07, 0.28, 0.09) : h < 0.78 ? vec3(0.30, 0.17, 0.08) : h < 0.90 ? vec3(0.66, 0.24, 0.05) : vec3(0.30, 0.09, 0.30); }
// shelves: rows of things in small groups of the same, each with its label. p: metres along and up, r: how wide a pixel is there
vec3 shelves(vec2 p, float id, float rh, float r) {
  float ry = p.y / rh, row = floor(ry), fy = ry - row, cw = 0.09 + 0.09 * hb(row * 3.1 + id), cx = p.x / cw + 9.0 * hb(row * 7.7 + id), c = floor(cx), fx = cx - c, g = floor(c / (2.0 + floor(3.0 * hb(row + id * 2.0)))), h = hb(g * 5.3 + row * 11.7 + id), t = 0.50 + 0.38 * hb(g * 2.9 + row + id), far = clamp(r / cw * 1.6 - 0.4, 0.0, 1.0);
  vec3 s = stock(h) * (0.75 + 0.4 * hb(c + row * 5.0)); s = mix(s, vec3(0.66), 0.8 * step(abs(fx - 0.5), 0.30) * step(abs(fy - t * 0.55), 0.10) * step(0.35, hb(g * 1.7 + row * 3.0)));
  float in_ = step(fy, t) * smoothstep(0.02, 0.10, fx) * (1.0 - smoothstep(0.90, 0.98, fx)); s = mix(vec3(0.045, 0.040, 0.036), s, mix(in_, 0.62, far)); s = mix(s, vec3(0.20, 0.17, 0.14), 0.7 * far);
  return mix(s, vec3(0.46, 0.45, 0.42), lineAA(fy - 0.97, 0.04, r / rh));
}
// what one sees through the window. q: place on the glass (metres along, metres up), rl: the look (along, up, into the shop), uw: how wide the shop is, id: its own number
vec3 shopRoom(vec2 q, vec3 rl, float uw, int k, float id, float r) {
  float D = 4.4 + 1.6 * hb(id + 0.3), H = 2.95, ax = abs(rl.x) < 1e-4 ? (rl.x > 0.0 ? 1e-4 : -1e-4) : rl.x, ay = abs(rl.y) < 1e-4 ? (rl.y > 0.0 ? 1e-4 : -1e-4) : rl.y; vec3 o = vec3(q, 0.0), c, li = k == 1 || k == 2 || k == 5 ? vec3(1.12, 0.94, 0.68) : vec3(1.0, 1.0, 0.96);
  float tx = ((ax > 0.0 ? uw - 0.12 : 0.12) - q.x) / ax, ty = ((ay > 0.0 ? H : 0.10) - q.y) / ay, tz = D / rl.z, tm = min(tx, min(ty, tz)); vec3 p = o + rl * tm; float pr = r * (1.0 + 0.10 * p.z), wh = hb(id * 1.7);
  vec3 wall = wh < 0.3 ? vec3(0.62, 0.60, 0.54) : wh < 0.55 ? vec3(0.50, 0.42, 0.30) : wh < 0.8 ? vec3(0.42, 0.50, 0.46) : vec3(0.60, 0.50, 0.44); bool goods = k == 0 || k == 4 && wh > 0.5;
  if (tm == ty) {
    if (ay > 0.0) { float lamp = step(abs(fract(p.z / 1.5) - 0.5), 0.07) * step(abs(p.x - uw * 0.5), uw * 0.33); if (lamp > 0.5 && k != 2) return li * 3.0; c = vec3(0.60); }
    else c = (wh < 0.5 ? vec3(0.20, 0.125, 0.065) : vec3(0.28, 0.27, 0.25)) * (0.85 + 0.25 * step(0.5, fract(p.x / 0.3 + 0.5 * step(0.5, fract(p.z / 1.2)))));
  } else {
    bool back = tm == tz; vec2 s = back ? p.xy : vec2(p.z, p.y); c = wall * (back ? 1.0 : 0.8);
    if (goods || (back && k != 3 && k != 6)) { if (s.y < 2.25) c = k == 1 && s.y > 0.95 ? mix(vec3(0.30, 0.20, 0.11), mix(vec3(0.44, 0.24, 0.08), vec3(0.62, 0.42, 0.18), hb(floor(s.x / 0.17) + floor(s.y / 0.42) * 7.0)), step(length(vec2(fract(s.x / 0.17) - 0.5, (fract(s.y / 0.42) - 0.24) * 1.6)), 0.42)) : k == 5 ? mix(vec3(0.05), cloth(hb(floor(s.x / 0.07) + floor(s.y / 1.1) * 9.0 + id)) * (0.65 + 0.35 * sin(s.x * 90.0)), step(0.2, fract(s.y / 1.1))) : shelves(s, id + (back ? 0.0 : 4.0), 0.36, pr); }
    else { vec2 a = vec2(fract(s.x / 1.5) - 0.5, s.y - 1.55); if (abs(a.x) < (k == 3 ? 0.30 : 0.18) && abs(a.y) < (k == 3 ? 0.55 : 0.26)) c = k == 3 ? vec3(0.52, 0.58, 0.60) : stock(hb(floor(s.x / 1.5) + id)); }
    c *= 0.72 + 0.28 * smoothstep(0.2, 2.2, p.y);
  }
  // a counter, tables or a low row of shelves in the middle of the floor
  { float ti = 1.9 / rl.z; vec3 i = o + rl * ti; float top = k == 1 ? 1.05 : k == 2 ? 0.75 : 1.30; if (ti < tm && i.y < top && i.x > uw * 0.16 && i.x < uw * 0.84 && k != 6) { p = i; c = k == 0 ? shelves(i.xy, id + 8.0, 0.32, pr) : k == 1 ? mix(vec3(0.40, 0.42, 0.42), mix(vec3(0.50, 0.30, 0.12), vec3(0.62, 0.55, 0.45), hb(floor(i.x / 0.14))), step(0.55, i.y) * step(i.y, 0.95)) : k == 2 ? (abs(fract(i.x / 1.3) - 0.5) < 0.30 && i.y > 0.70 || abs(fract(i.x / 1.3) - 0.5) < 0.03 ? vec3(0.24, 0.13, 0.06) : c) : k == 5 ? cloth(hb(floor(i.x / 0.09) + id * 3.0)) * (0.7 + 0.3 * sin(i.x * 70.0)) * step(0.35, i.y) : vec3(0.32, 0.22, 0.13); } }
  c *= li * (0.95 - 0.07 * p.z);
  // hanging lamps
  if (k == 2) for (int n = 0; n < 2; n++) { float z = 0.9 + 1.5 * float(n), t = z / rl.z; vec3 l = o + rl * t; float a = abs(fract(l.x / 1.25) - 0.5) * 1.25; if (t < tm) { if (a < 0.012 && l.y > 2.2) c *= 0.3; if (length(vec2(a, (l.y - 2.12) * 1.3)) < 0.13) c = li * mix(3.2, 1.3, smoothstep(2.05, 2.2, l.y)); } }
  // in the window
  float t = 0.38 / rl.z; vec3 d = o + rl * t; float wx = d.x, h = d.y - 0.72;
  if (k == 3) { float f = 1.0 - smoothstep(1.52, 1.54, q.y); c = mix(c, vec3(0.62, 0.64, 0.64) * (0.8 + 0.2 * smoothstep(0.6, 1.5, q.y)), f * 0.88); }
  else if (k == 6) { vec2 a = vec2(q.x / 0.36, (q.y - 0.85) / 0.44), i = floor(a), f = fract(a); if (i.y >= 0.0 && i.y < 4.0 && f.x > 0.10 && f.x < 0.90 && f.y > 0.10 && f.y < 0.92) { float e = hb(i.x * 3.0 + i.y * 7.0 + id); c = vec3(0.74, 0.74, 0.71); if (f.y > 0.46 && f.x > 0.16 && f.x < 0.84 && f.y < 0.86) c = f.y > 0.66 + 0.08 * e ? vec3(0.36, 0.50, 0.66) : mix(vec3(0.34, 0.18, 0.11), vec3(0.15, 0.26, 0.08), step(f.y, 0.54)); else if (f.y < 0.40 && f.x > 0.18 && f.x < 0.80) c *= 0.55 + 0.45 * step(0.45, fract(f.y * 14.0)); } }
  else if (d.y > 0.60 && d.y < 0.72) c = vec3(0.34, 0.30, 0.24) * li;
  else if (h > 0.0 && k == 4) { float n = texture2D(uNoise, vec2(wx * 0.31, 0.2 + id)).g, tp = 0.42 + 0.9 * (n - 0.3); if (h < tp) { float v = texture2D(uNoise, d.xy * 1.3 + id).a, b = texture2D(uNoise, d.xy * 2.1 + id).b; c = h < 0.24 ? vec3(0.12, 0.13, 0.13) * (0.7 + 0.6 * step(0.5, fract(wx / 0.34))) : mix(vec3(0.030, 0.085, 0.020), vec3(0.09, 0.19, 0.045), v) * li; if (b > 0.60 && h > 0.26) c = (n > 0.5 ? vec3(0.66, 0.07, 0.14) : v > 0.5 ? vec3(0.72, 0.50, 0.06) : vec3(0.68, 0.60, 0.62)) * (0.7 + 0.5 * v); } }
  else if (h > 0.0 && k == 5) {   // coats, shirts and skirts on stands
    float n = floor(wx / 0.86), x = (fract(wx / 0.86) - 0.5) * 0.86, y = d.y, e = hb(n * 3.3 + id), w = y > 1.60 ? 0.05 : y > 1.50 ? mix(0.215, 0.07, pow((y - 1.50) / 0.10, 1.6)) : y > 1.16 ? mix(0.150, 0.215, (y - 1.16) / 0.34) : mix(0.20 + 0.06 * e, 0.150, pow((y - 0.86) / 0.30, 0.6)), a = abs(x) / w;
    if (y < 1.66 && y > 0.86 && a < 1.0) c = (y > 1.585 ? vec3(0.42, 0.38, 0.32) : y > 1.14 || e > 0.6 ? cloth(hb(e * 9.0)) * (1.0 - 0.45 * step(abs(x), 0.010 + 0.05 * smoothstep(1.40, 1.58, y))) : cloth(hb(e * 17.0)) * (0.8 + 0.2 * sin(x * 60.0))) * (1.0 - 0.6 * a * a) * li; else if (y <= 0.86 && abs(x) < 0.012) c = vec3(0.05);
  }
  else if (h > 0.0 && (k == 0 || k == 1)) { float n = floor(wx / 0.21), g = hb(n * 1.9 + id * 5.0), tp = k == 1 ? 0.11 + 0.05 * g : 0.10 + 0.34 * g * g; vec2 f = vec2(fract(wx / 0.21) - 0.5, h / tp - 0.5); if (g > 0.15 && (k == 1 ? length(f) < 0.5 : h < tp && abs(f.x) < 0.42)) c = (k == 1 ? mix(vec3(0.46, 0.24, 0.08), vec3(0.66, 0.46, 0.20), g) * (0.7 + 0.5 * f.y) : stock(hb(n * 4.7 + id)) * (0.8 + 0.3 * f.x)) * li; }
  // a poster or two stuck on the glass
  if (k == 0 || k == 1 || k == 5) { float n = floor(q.x / 0.72), g = hb(n * 2.3 + id * 9.0); vec2 a = vec2(fract(q.x / 0.72) - 0.5, q.y - 1.62 - 0.12 * g) / vec2(0.36, 0.30); if (g < (k == 0 ? 0.42 : 0.14) && max(abs(a.x), abs(a.y)) < 1.0) { c = stock(hb(n + id * 7.0)) * 0.9; if (a.y < 0.35 && abs(a.x) < 0.75 && a.y > -0.7) c = mix(c, vec3(0.70), step(0.5, fract(a.y * 3.4)) * step(abs(a.x), 0.45 + 0.3 * hb(floor(a.y * 3.4) + n))); } }
  return c;
}
`;
