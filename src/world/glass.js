import * as THREE from 'three';
import { patchMaterial, GRID_GLSL } from './shared.js';
import { hdBlob } from '../render/hd.js';
import { cutPicture } from '../render/bc.js';
import { openStack } from '../render/diet.js';
import { SEEN_GLSL } from './housepaint.js';
import { SIGN_GLSL, shopSigns } from './shops.js';
import { GLASS_LITE } from './litehouse.js';

// What sits in the openings of the houses along the ride: sashes and casements with their bars, doors, garage doors, the big
// panes of the shops. Each is one flat piece set back in the wall; frame, beads, panels, curtains and the room behind are worked
// out for every pixel from where one looks: the glass lies deeper than the frame, the curtain behind the glass, the room behind that.
export const P_WINDOW = 0, P_DOOR = 1, P_SHOP = 2, P_SHOPDOOR = 3, P_GARAGE = 4, P_SIGN = 5, P_PATIO = 7;

export class PaneBuf {
  constructor() { this.cap = 1024; this.n = 0; this.a = { p: new Float32Array(this.cap * 3), q: new Int8Array(this.cap * 4), g: new Float32Array(this.cap * 4), h: new Uint8Array(this.cap * 4), c: new Uint8Array(this.cap * 4), o: new Int16Array(this.cap * 4) }; this.idx = []; }
  _v(p, n, ao, g, h, c, o) {
    if (this.n >= this.cap) { this.cap *= 2; for (const [k, v] of Object.entries(this.a)) { const w = new v.constructor(v.length * 2); w.set(v); this.a[k] = w; } }
    const i = this.n++, a = this.a; a.p.set(p, i * 3); for (let k = 0; k < 3; k++) a.q[i * 4 + k] = n[k] * 127; a.q[i * 4 + 3] = ao * 127; a.g.set(g, i * 4); a.h.set(h, i * 4); a.c.set(c, i * 4); a.o.set(o, i * 4); return i;
  }
  _put(P, n, w, h, H, C, O, ao) { const uv = [[0, 0], [w, 0], [w, h], [0, h]], i = P.map((p, k) => this._v(p, n, ao, [uv[k][0], uv[k][1], w, h], H, C, O)); this.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]); }
  // W: the wall, u0..u1 and y0..y1 on it, d: how far it is set back. room: [where in the room it starts, how wide the room is, how high over its floor]
  pane(W, u0, u1, y0, y1, d, { type, st = 0, seed = 0, frame = 0, col = [0.6, 0.6, 0.58], room = [1, 4, 0.9], old = false, back = false }) {
    const c = col.map((v) => Math.round(255 * Math.sqrt(Math.max(0, Math.min(1, v))))); c.push((old ? 1 : 0) + (back ? 2 : 0));
    this._put([W.at(u0, y0, -d), W.at(u1, y0, -d), W.at(u1, y1, -d), W.at(u0, y1, -d)], [W.nx, 0, W.nz], u1 - u0, y1 - y0, [type, st & 255, seed & 255, frame], c, [room[0], room[1], room[2], d].map((v) => Math.round(Math.max(-300, Math.min(300, v)) * 100)), 1);
  }
  // the board over a shop with its name
  board(P, W, w, h, name, col, pale, seed) { const c = col.map((v) => Math.round(255 * Math.sqrt(v))); c.push(pale); this._put(P, [W.nx, 0.05, W.nz], w, h, [P_SIGN, name, seed & 255, 0], c, [0, 0, 0, 0], 1); }
  build() {
    if (!this.n) return null; const g = new THREE.BufferGeometry(), n = this.n, a = this.a, at = (k, s, norm = false) => new THREE.BufferAttribute(a[k].slice(0, n * s), s, norm);
    g.setAttribute('position', at('p', 3)); g.setAttribute('normal', at('q', 4, true)); g.setAttribute('aG', at('g', 4)); g.setAttribute('aH', at('h', 4)); g.setAttribute('aC', at('c', 4)); g.setAttribute('aO', at('o', 4));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// real rooms (Poly Haven, CC0), as much of each as one sees from the window (230 degrees): ten homes in public/hd/rooms.webp, six shops and cafes in shops.webp
const grey = () => { const t = new THREE.DataArrayTexture(new Uint8Array(4 * 10).fill(90), 1, 1, 10); t.needsUpdate = true; return t; };
export const ROOMS = { uRooms: { value: null }, uShops: { value: null }, uRoomOn: { value: 0 } };
async function stack(renderer, name, n, cols, count) {
  const b = await hdBlob(name); if (!b) return null; const S = openStack(renderer, n, n, count, 1, { wrapS: THREE.ClampToEdgeWrapping });
  try { (await cutPicture(b, 0, 0, Array.from({ length: count }, (_, i) => ({ w: n, h: n, rgb: [(i % cols) * n, Math.floor(i / cols) * n], how: 1 })), S.packed)).forEach((x, i) => S.layer(i, x)); } catch (e) { S.texture.dispose(); return null; }
  return S.done();
}
export async function roomPictures(renderer, small) {
  const s = small ? '_s' : '', k = small ? 2 : 1, [a, b] = await Promise.all([stack(renderer, `rooms${s}.webp`, 512 / k, 4, 10), stack(renderer, `shops${s}.webp`, 1024 / k, 3, 6)]); if (!a || !b) return false; ROOMS.uRooms.value = a; ROOMS.uShops.value = b; ROOMS.uRoomOn.value = 1; return true;
}

const GLASS = /* glsl */`
precision highp sampler2DArray;
${GRID_GLSL}
varying vec2 vG; flat varying vec2 vGs; flat varying vec4 vH; flat varying vec4 vC; flat varying vec4 vO;   // (the size flat: questions like 'under 85 cm?' must have the same answer all over a window)
uniform sampler2D uNoise; uniform float uInterior; uniform float uWet; uniform sampler2DArray uRooms; uniform sampler2DArray uShops; uniform float uRoomOn;
const int ROOM_OF[16] = int[16](2, 1, 0, 5, 2, 3, 3, 1, 0, 1, 4, 2, 1, 0, 4, 1);   // which of the shops goes with which name (shops.js)
vec3 bAlb, bEmis, bN; float bRough, bMetal, bAO, hbSun;
${SEEN_GLSL}
${SIGN_GLSL}
// a real room seen through the window. o: where the look enters (metres from the middle of the room, up from its floor), r: where it goes
// (right, up, into the house), s: width, height, depth of the room, px: size of a pixel at the glass, far: how far away the glass is
vec3 roomPic(bool shop, int layer, vec3 o, vec3 r, vec3 s, float px, float far) {
  vec3 q = vec3(abs(r.x) < 1e-4 ? 1e-4 : r.x, abs(r.y) < 1e-4 ? 1e-4 : r.y, max(r.z, 0.03)); float tx = ((q.x > 0.0 ? 0.5 : -0.5) * s.x - o.x) / q.x, ty = ((q.y > 0.0 ? s.y : 0.0) - o.y) / q.y, tz = s.z / q.z, t = max(0.0, min(tx, min(ty, tz)));
  vec3 h = o + q * t, d = h - vec3(0.0, 1.45, shop ? 1.3 : 0.7); float l = length(d); vec2 u = vec2(atan(d.x, d.z) / 4.01426 + 0.5, 0.5 - asin(clamp(d.y / l, -1.0, 1.0)) / 3.14159265); u.x = clamp(u.x, 0.004, 0.996);
  float n = shop ? float(textureSize(uShops, 0).x) : float(textureSize(uRooms, 0).x), lod = clamp(log2(max(px * (far + t) / max(far, 0.5) / l * n / 3.4, 1e-3)), 0.0, 8.0);
  return (shop ? textureLod(uShops, vec3(u, float(layer)), lod).rgb : textureLod(uRooms, vec3(u, float(layer)), lod).rgb) * mix(1.0, 0.6, smoothstep(0.6, s.z, h.z));
}

void glassSurface(vec3 w, vec3 N) {
  vec2 p = vG, s = vGs, fw = max((abs(dFdx(p)) + abs(dFdy(p))) * 0.7, vec2(1e-4)), nn = vec2(0.0); int type = int(vH.x + 0.5), st = int(vH.y + 0.5); float seed = vH.z, dist = distance(w, cameraPosition), dep = vO.w * 0.01, old = mod(vC.w, 2.0);
  vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N)), vv = normalize(cameraPosition - w); float ndv = clamp(dot(vv, N), 0.02, 1.0); vec2 vt = vec2(dot(vv, T), vv.y) / max(ndv, 0.18);   // things t metres behind are seen shifted by vt * t
  float sn = dot(uSunDir, N); vec2 sun2 = sn > 0.04 ? clamp(vec2(dot(uSunDir, T), uSunDir.y) / sn, -6.0, 6.0) : vec2(0.0); vec3 col = vC.rgb * vC.rgb / 65025.0;
  hbSun = houseSun(w, N, 4.0); bRough = 0.4; bMetal = 0.0; bAO = 1.0; bEmis = vec3(0.0); bN = N; float lit = type == 5 ? 1.0 : boxAA(p + sun2 * dep, vec2(0.0), s, fw + 0.006);   // the wall's own shadow into the opening
  vec2 e = min(p, s - p); float edge = min(e.x, e.y), corner = 1.0 - 0.38 * exp(-max(edge, 0.0) / 0.05) * step(0.02, dep), pane = 0.0, h0 = hb(seed * 0.37 + 0.2), h1 = hb(seed * 0.71 + 1.3), h2 = hb(seed * 1.13 + 2.7), h3 = hb(seed * 1.61 + 4.1); vec3 frame = vH.w < 0.5 ? vec3(0.60, 0.60, 0.58) : vH.w < 1.5 ? vec3(0.54, 0.48, 0.35) : vec3(0.030, 0.034, 0.038);
  vec2 c0 = vec2(0.0), c1 = s; float back = 0.03, tilt = 0.0; vec2 gp = p;   // the pane: its corners, how deep it lies, where on it we look

  if (type == 0 || type == 7) {
    // ---- windows. the light (one sash, one casement) we are in, how wide its frame is, how deep it stands
    float rim = 0.052, rx = 0.05, r0 = 0.05, r1 = 0.05, stand = 0.0; vec2 lo = vec2(0.0), hi = s, bar = vec2(0.0);
    if (type == 7) { float m = s.x * 0.5; lo.x = p.x < m ? 0.0 : m; hi.x = p.x < m ? m : s.x; rx = 0.07; r0 = 0.10; r1 = 0.07; stand = p.x < m ? 0.0 : 0.035; }
    else if (st <= 2 || st == 6) { float m = s.y * 0.5; bool top = p.y > m; if (top) { lo.y = m - 0.02; r0 = 0.038; r1 = 0.050; } else { hi.y = m + 0.02; r0 = 0.080; r1 = 0.038; stand = 0.032; } rx = 0.052; if (st == 1) bar = vec2(2.0, 1.0); if (st == 2 || st == 6) bar = vec2(max(2.0, floor(s.x / 0.34 + 0.5)), 2.0); }
    else if (st == 3) { float m = s.y * 0.70; if (p.y > m) { lo.y = m; rx = 0.092; r0 = 0.085; r1 = 0.092; stand = -0.012; } else { hi.y = m; rx = 0.060; r0 = 0.062; r1 = 0.050; } }
    else if (st == 4) { float m = s.x * 0.5; bool op = (p.x < m) == (h1 < 0.5); lo.x = p.x < m ? 0.0 : m; hi.x = p.x < m ? m : s.x; if (s.x < 0.85) { lo.x = 0.0; hi.x = s.x; op = true; } rx = op ? 0.092 : 0.058; r0 = op ? 0.092 : 0.062; r1 = op ? 0.092 : 0.058; stand = op ? -0.012 : 0.0; if (!op && h2 < 0.6) { float q = s.y * 0.70; if (p.y > q) { lo.y = q; rx = r0 = r1 = 0.088; stand = -0.012; } else hi.y = q; } }
    else if (st == 7) { float n = s.x > 1.25 ? 3.0 : 2.0, m = s.x / n; lo.x = floor(clamp(p.x / m, 0.0, n - 0.01)) * m; hi.x = lo.x + m; float q = s.y * 0.72; if (p.y > q) { lo.y = q; r0 = 0.04; r1 = 0.05; } else { hi.y = q; r0 = 0.07; r1 = 0.04; } rx = 0.045; }
    else { float a = s.x > 1.5 ? 0.27 : 0.33; float x = p.x / s.x; bool op = x < a || x > 1.0 - a; lo.x = x < a ? 0.0 : op ? s.x * (1.0 - a) : s.x * a; hi.x = x < a ? s.x * a : op ? s.x : s.x * (1.0 - a); rx = op ? 0.090 : 0.056; r0 = op ? 0.090 : 0.062; r1 = op ? 0.090 : 0.058; stand = op ? -0.012 : 0.0; }
    vec2 q = p - vt * stand, a = q - lo, b = hi - q, g0 = lo + vec2(rx, r0), g1 = hi - vec2(rx, r1), k = max(g0 - q, q - g1); float d = max(k.x, k.y);   // < 0: over the glass
    vec2 dir = k.x > k.y ? vec2(q.x < (lo.x + hi.x) * 0.5 ? 1.0 : -1.0, 0.0) : vec2(0.0, q.y < (lo.y + hi.y) * 0.5 ? 1.0 : -1.0);   // towards the glass
    float bead = smoothstep(0.016 + fw.x, 0.016, d) * smoothstep(-fw.x, 0.0, d), groove = 1.0 - smoothstep(0.0, 0.004 + fw.x, min(min(a.x, a.y), min(b.x, b.y))); nn += dir * bead * 0.62; vec3 fc = frame * (1.0 - 0.45 * groove * clamp(0.004 / fw.x, 0.0, 1.0));
    gp = q - vt * 0.022; vec2 k2 = max(g0 - gp, gp - g1); float in1 = 1.0 - smoothstep(-fw.x, fw.x, d), in2 = 1.0 - smoothstep(-fw.x, fw.x, max(k2.x, k2.y)); fc *= mix(1.0, 0.62, in1 * (1.0 - in2)); pane = in1 * in2; c0 = g0; c1 = g1;
    if (bar.x > 0.5) { vec2 z = c1 - c0, f = (gp - c0) / z * bar, m = (0.5 - abs(fract(f) - 0.5)) * z / bar; if (bar.x < 1.5) m.x = 9.0; if (bar.y < 1.5) m.y = 9.0; float bb = max(lineAA(m.x, 0.012, fw.x), lineAA(m.y, 0.012, fw.y)) * in1; vec2 id = floor(f); c0 += id * z / bar; c1 = c0 + z / bar; nn += bb * vec2(sign(fract(f.x) - 0.5) * step(m.x, m.y), sign(fract(f.y) - 0.5) * step(m.y, m.x)) * -0.5; pane *= 1.0 - bb; }
    // dirt in the corners of the frame, streaks on the lower rail
    float grime = texture2D(uNoise, p * vec2(0.9, 0.35) + seed * 0.031).b; fc *= 1.0 - 0.22 * smoothstep(0.45, 0.8, grime) * old - 0.10 * old; col = fc; bRough = old > 0.5 ? 0.42 : 0.30; back = 0.03 + stand; tilt = hb(lo.x * 7.1 + lo.y * 3.3 + seed);
    if (type == 7) { c0 = g0; c1 = g1; }
  } else if (type == 1) {
    // ---- front doors: four or six panels, two panes, or a modern one with a glass oval; on old houses a light above
    float rim = 0.045, top = old > 0.5 && s.y > 2.25 ? 2.02 : s.y - rim, wd = s.x; vec2 q = p - vt * 0.03; float in1 = boxAA(p, vec2(rim, 0.0), vec2(wd - rim, top), fw); vec2 dq = vec2(q.x - rim, q.y), ds = vec2(wd - rim * 2.0, top); int k = back > 0.0 && vC.w > 1.5 ? 3 : h0 < 0.34 ? 0 : h0 < 0.56 ? 1 : h0 < 0.80 ? 2 : 4;
    float hx = abs(dq.x - ds.x * 0.5); vec2 pc = vec2(ds.x * 0.245, 0.0), ph = vec2(ds.x * 0.155, 0.0); bool glz = false;
    if (k == 1) { float r = dq.y < 0.86 ? 0.0 : dq.y < 1.56 ? 1.0 : 2.0; pc.y = r < 0.5 ? 0.50 : r < 1.5 ? 1.22 : 1.79; ph.y = r < 0.5 ? 0.27 : r < 1.5 ? 0.26 : 0.12; glz = r > 1.5 && h1 < 0.4; }
    else if (k == 3) { bool up = dq.y > 0.95; pc = vec2(0.0, up ? 1.46 : 0.50); ph = vec2(ds.x * 0.36, up ? 0.44 : 0.30); glz = up; }
    else if (k == 4) { bool up = dq.y > 1.02; pc = vec2(0.0, up ? 1.50 : 0.56); ph = vec2(ds.x * (up ? 0.20 : 0.33), up ? 0.36 : 0.34); glz = up; }
    else { bool up = dq.y > 0.92; pc.y = up ? 1.43 : 0.50; ph.y = up ? 0.42 : 0.29; glz = up && (k == 2 || h1 < 0.25); }
    vec2 ee = abs(vec2(hx, dq.y) - pc) - ph; if (k == 4 && glz) { vec2 z = (vec2(hx, dq.y) - pc) / ph; ee = vec2((length(z) - 1.0) * min(ph.x, ph.y)); } float d = max(ee.x, ee.y), bev = smoothstep(-0.042, -0.028, d) * (1.0 - smoothstep(-0.006, 0.004, d)), lx = dq.x > ds.x * 0.5 ? 1.0 : -1.0; vec2 bn = ee.x > ee.y ? vec2(sign(hx - pc.x) * lx, 0.0) : vec2(0.0, sign(dq.y - pc.y));
    vec3 dc = col * (1.0 - 0.20 * (1.0 - smoothstep(-0.004, 0.006 + fw.x, d)) * bev); nn += -bn * bev * 0.6 * in1; float pn = glz ? 1.0 - smoothstep(-0.034 - fw.x, -0.030 + fw.x, d) : 0.0; col = mix(frame, dc, in1); col *= 1.0 - 0.5 * lineAA(min(p.x, wd - p.x) - rim, 0.004, fw.x) * step(p.y, top);
    bRough = 0.24; float iron = boxAA(dq, vec2(ds.x * 0.5 - 0.13, 1.01), vec2(ds.x * 0.5 + 0.13, 1.06), fw); iron = max(iron, 1.0 - smoothstep(0.020, 0.026 + fw.x, length(dq - vec2(h2 < 0.5 ? 0.09 : ds.x - 0.09, 1.02)))); if (k != 3) iron = max(iron, (1.0 - smoothstep(0.012, 0.016 + fw.x, abs(length((dq - vec2(ds.x * 0.5, 1.52)) * vec2(1.3, 1.0)) - 0.045))) * step(dq.y, 1.56) * (h3 < 0.5 && !glz ? 1.0 : 0.0)); iron *= in1;
    col = mix(col, h3 < 0.7 ? vec3(0.44, 0.34, 0.15) : vec3(0.36, 0.37, 0.38), iron); bMetal = iron * 0.9; bRough = mix(bRough, 0.30, iron); pane = pn * in1 * (1.0 - iron);
    float over = 0.0; if (top < s.y - 0.2) { over = boxAA(p, vec2(0.055, top + 0.075), vec2(wd - 0.055, s.y - 0.045), fw); col = mix(col, frame, step(top, p.y)); nn.y += lineAA(p.y - top - 0.02, 0.018, fw.y) * 0.5; }
    // number on the light over the door or on the door itself: a small brass plate
    pane = max(pane, over); c0 = vec2(0.0, over > 0.5 ? top : 0.9); c1 = vec2(wd, over > 0.5 ? s.y : 2.0); gp = p - vt * 0.03; tilt = h2; back = 0.03; corner *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.22, p.y));
  } else if (type == 2) { pane = 1.0; gp = p; back = 0.0; tilt = hb(floor(p.x / 1.25) + seed); c1 = s; corner = 1.0; }
  else if (type == 3) {
    // ---- shop doors: painted wood, a tall pane, a kick plate, a pull handle
    float b0 = h1 < 0.5 ? 0.30 : 0.82; vec2 g0 = vec2(0.115, b0), g1 = s - vec2(0.115, 0.13), k = max(g0 - p, p - g1); float d = max(k.x, k.y), bead = smoothstep(0.022 + fw.x, 0.022, d) * smoothstep(-fw.x, 0.0, d); vec2 dir = k.x > k.y ? vec2(p.x < s.x * 0.5 ? 1.0 : -1.0, 0.0) : vec2(0.0, p.y < 1.2 ? 1.0 : -1.0); nn += dir * bead * 0.6;
    gp = p - vt * 0.02; vec2 k2 = max(g0 - gp, gp - g1); float in1 = 1.0 - smoothstep(-fw.x, fw.x, d); pane = in1 * (1.0 - smoothstep(-fw.x, fw.x, max(k2.x, k2.y))); col *= mix(1.0, 0.6, in1 * (1.0 - pane)); float kick = boxAA(p, vec2(0.06, 0.05), vec2(s.x - 0.06, 0.24), fw) * step(h1, 0.5), hx = h2 < 0.5 ? 0.075 : s.x - 0.075, pull = boxAA(p, vec2(hx - 0.014, 0.92), vec2(hx + 0.014, 1.26), fw); float me = max(kick, pull); col = mix(col, vec3(0.46, 0.36, 0.17), me); bMetal = me * 0.9; bRough = mix(0.32, 0.28, me);
    if (h1 >= 0.5) { vec2 z = abs(p - vec2(s.x * 0.5, 0.45)) - vec2(s.x * 0.5 - 0.17, 0.24); float r = max(z.x, z.y); nn += (z.x > z.y ? vec2(sign(p.x - s.x * 0.5), 0.0) : vec2(0.0, sign(p.y - 0.45))) * smoothstep(-0.03, -0.018, r) * (1.0 - smoothstep(-0.004, 0.004, r)) * 0.5; }
    c0 = g0; c1 = g1; tilt = h3; back = 0.02;
  } else if (type == 4) {
    // ---- garage door: ribbed sheet or boards, in a frame
    float in1 = boxAA(p, vec2(0.07, 0.0), vec2(s.x - 0.07, s.y - 0.06), fw), up = h0 < 0.6 ? 1.0 : 0.0, r = fract((up > 0.5 ? p.x : p.y) / (up > 0.5 ? 0.095 : 0.42)), k = clamp((up > 0.5 ? 0.02 / fw.x : 0.02 / fw.y), 0.0, 1.0); vec3 dc = col * mix(1.0, 0.72 + 0.28 * smoothstep(0.0, 0.16, r) * smoothstep(1.0, 0.86, r), k); nn += (up > 0.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * (r < 0.14 ? 0.5 : r > 0.86 ? -0.5 : 0.0) * k * in1; col = mix(frame, dc, in1); col *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.3, p.y)) * texture2D(uNoise, p * 0.4 + seed).g; float hd = boxAA(p, vec2(s.x * 0.5 - 0.06, 0.85), vec2(s.x * 0.5 + 0.06, 0.90), fw); col = mix(col, vec3(0.02), hd); bRough = 0.42;
  } else if (type == 5) {
    // ---- the board over a shop: a thin line round it and the name in raised letters
    float pale = vC.w; vec3 ink = pale > 0.5 ? vec3(0.014, 0.018, 0.026) : h0 < 0.5 ? vec3(0.62, 0.53, 0.33) : vec3(0.64, 0.62, 0.56); float tw = min(s.x * 0.80, s.y * 7.2), th = tw * 0.125; vec2 q = (p - s * 0.5) / vec2(tw, th), gx = dFdx(q), gy = dFdy(q); float t = signText(float(st), q, gx, gy), m = 0.004; float tx = signText(float(st), q + vec2(m / tw, 0.0), gx, gy) - signText(float(st), q - vec2(m / tw, 0.0), gx, gy), ty = signText(float(st), q + vec2(0.0, m / th), gx, gy) - signText(float(st), q - vec2(0.0, m / th), gx, gy); nn -= vec2(tx, ty) * 0.8 * clamp(m / fw.x, 0.0, 1.0);
    float line = clamp(boxAA(p, vec2(0.05), s - 0.05, fw) - boxAA(p, vec2(0.062), s - 0.062, fw), 0.0, 1.0) * step(h1, 0.7); float sh = signText(float(st), q + vec2(-0.012 / tw * 1.0, 0.014 / th), gx, gy) * (1.0 - t); col *= 0.92 + 0.16 * texture2D(uNoise, p * vec2(0.2, 1.1) + seed).b; col = mix(col, col * 0.45, sh * 0.8); col = mix(col, ink, max(t, line)); bRough = mix(0.34, 0.42, t); corner = 1.0 - 0.35 * smoothstep(s.y - 0.10, s.y, p.y); if (h0 < 0.5) bMetal = 0.55 * max(t, line) * (1.0 - pale);
  }

  if (pane > 0.004) {
    // ---- behind the glass
    bool shop = type == 2 || type == 3; vec2 z = max(c1 - c0, vec2(0.05)); float F = (shop ? 0.09 : old > 0.5 ? 0.13 : 0.17) + 0.86 * pow(1.0 - ndv, 5.0), Rw = max(vO.y * 0.01, 1.0); vec3 rl = vec3(dot(-vv, T), -vv.y, ndv), ro = vec3(gp.x + vO.x * 0.01 - Rw * 0.5, gp.y + vO.z * 0.01, 0.0), in0, day = daylight(); float evening = max(uGrey * 0.42, uHaze * 0.24), lamp = shop ? 1.0 : step(h0 * 0.93 + 0.03, evening);
    if (type == 1) in0 = day * vec3(0.085, 0.09, 0.085) + vec3(0.9, 0.62, 0.32) * 0.35 * lamp;   // rippled glass: only light comes through
    else {
      int layer = shop ? ROOM_OF[st & 15] : int(floor(h1 * 9.99)); vec3 rs = vec3(Rw, shop ? 3.0 : 2.45, shop ? 5.2 : 3.6 + 1.6 * h2), rc = vec3(0.16);
      if ((uInterior > 0.5 && dist < 150.0) || (uRoomOn > 0.5 && dist < 60.0)) { if (uRoomOn > 0.5) { if (h3 < 0.5 && !shop) { ro.x = -ro.x; rl.x = -rl.x; } rc = roomPic(shop, layer, ro, rl, rs, fw.x, dist); } else { float t = rs.z / rl.z; rc = vec3(0.30, 0.27, 0.22) * (0.5 + 0.5 * step(abs(ro.x + rl.x * t), Rw * 0.5)); } }
      in0 = shop ? rc * vec3(1.05, 0.97, 0.86) * mix(0.46, 1.0, max(uGrey, uHaze * 0.75)) : rc * (day * 0.16 + vec3(1.25, 0.86, 0.50) * 0.95 * lamp) + rc * uSunColor * max(sn, 0.0) * 0.010;
      if (!shop) {
        // curtains, nets and blinds hang a hand's breadth behind the glass and take the light from outside; now and then a plant or a vase on the sill
        vec2 cp = p - vt * (back + 0.10), cs = s; float wx = cp.x / cs.x, wy = cp.y / cs.y, sunIn = boxAA(cp + sun2 * (dep + 0.10), vec2(0.0), s, fw + 0.01), cov = 0.0, wv = cp.x * 38.0 + 3.0 * sin(cp.x * 9.0 + seed) + 0.6 * sin(cp.y * 3.0 + seed), fold = mix(0.74 + 0.26 * sin(wv), 0.82, clamp(fw.x * 12.0, 0.0, 1.0)); vec3 cc = vec3(0.0), take = day * 0.62 + uSunColor * max(sn, 0.0) * sunIn * 0.055 * hbSun, glow = vec3(1.0, 0.66, 0.36) * lamp;
        float kind = h2;
        if (kind < 0.30) { cov = kind < 0.12 ? 0.80 : (1.0 - smoothstep(0.53, 0.55, wy)) * 0.80; cc = vec3(0.66, 0.66, 0.63) * (0.70 + 0.30 * fold) * (1.0 - 0.18 * smoothstep(0.55, 0.8, texture2D(uNoise, cp * vec2(1.9, 0.8) + seed).b)); }   // nets
        else if (kind < 0.46) { float b = h3 < 0.3 ? 1.0 : 0.22 + 0.5 * h3, sl = fract(cp.y / 0.05); cov = smoothstep(1.0 - b - 0.004, 1.0 - b + 0.004, wy); cc = (h1 < 0.5 ? vec3(0.56, 0.54, 0.49) : vec3(0.36, 0.34, 0.30)) * mix(0.62 + 0.38 * smoothstep(0.0, 0.35, sl) * smoothstep(1.0, 0.75, sl), 0.84, clamp(fw.y * 25.0, 0.0, 1.0)); cov *= mix(1.0 - 0.55 * step(sl, 0.16) * h1, 0.92, clamp(fw.y * 25.0, 0.0, 1.0)); }   // slats
        else if (kind < 0.58) { float b = 0.10 + 0.38 * h3; cov = smoothstep(1.0 - b - 0.004, 1.0 - b + 0.004, wy); cc = h1 < 0.4 ? vec3(0.52, 0.49, 0.42) : h1 < 0.7 ? vec3(0.30, 0.33, 0.34) : vec3(0.42, 0.30, 0.20); }   // a roller blind
        else if (kind < 0.68) { float v = fract(cp.x / 0.10); cov = 0.96; cc = vec3(0.58, 0.56, 0.50) * mix(0.66 + 0.34 * v, 0.83, clamp(fw.x * 14.0, 0.0, 1.0)); }   // strips
        if (kind > 0.24 && kind < 0.97) { float wd = 0.17 + 0.10 * h1 + 0.015 * sin(wy * 5.0 + seed), a = max(1.0 - smoothstep(wd - 0.012, wd + 0.012, wx), smoothstep(1.0 - wd - 0.012, 1.0 - wd + 0.012, wx)); vec3 cl = h3 < 0.22 ? vec3(0.46, 0.40, 0.30) : h3 < 0.40 ? vec3(0.22, 0.25, 0.28) : h3 < 0.55 ? vec3(0.30, 0.10, 0.09) : h3 < 0.70 ? vec3(0.16, 0.24, 0.20) : h3 < 0.86 ? vec3(0.52, 0.50, 0.46) : vec3(0.40, 0.31, 0.20); if (kind > 0.46) { cc = mix(cc, cl * fold, a); cov = max(cov, a); } else cov = max(cov, 0.0); }
        in0 = mix(in0, cc * (take * 0.60 + glow * 0.55), cov);
        if (h1 > 0.60 && kind > 0.46 && dist < 70.0) { vec2 v = vec2(cp.x - s.x * (0.34 + 0.32 * h0), cp.y); float r = length((v - vec2(0.0, 0.07)) * vec2(1.0, 0.8)), n = texture2D(uNoise, v * 1.7 + seed).a, pot = step(abs(v.x), 0.062 - 0.10 * (0.12 - v.y) * step(v.y, 0.12)) * step(v.y, 0.12), lf = step(length((v - vec2(0.0, 0.24)) * vec2(1.0, 0.8)) + 0.10 * (n - 0.5), 0.125) * step(0.09, v.y); vec3 vc = pot > 0.5 ? (h3 < 0.5 ? vec3(0.34, 0.12, 0.06) : vec3(0.50, 0.50, 0.48)) : (h3 > 0.7 && n > 0.60 ? vec3(0.50, 0.10, 0.16) : vec3(0.06, 0.13, 0.035) * (0.6 + 0.9 * n)); in0 = mix(in0, vc * take * 0.62, max(pot, lf) * (1.0 - smoothstep(35.0, 70.0, dist))); void(r); }
      } else {
        // things in the shop window: a low shelf with a few goods, a card or two stuck to the glass
        vec2 cp = p - vt * 0.32; if (type == 2) { float n = floor(cp.x / 0.24 + seed), a = hb(n * 1.7 + seed), b = hb(n * 2.9 + seed * 0.3), tp = 0.10 + 0.26 * a, x = abs(fract(cp.x / 0.24 + seed) - 0.5) * 0.24; float it = step(b, 0.62) * step(cp.y, tp) * step(x, 0.05 + 0.05 * b); vec3 gc = mix(vec3(0.34, 0.28, 0.20), b < 0.25 ? vec3(0.30, 0.07, 0.05) : b < 0.45 ? vec3(0.09, 0.17, 0.10) : vec3(0.42, 0.40, 0.36), 0.75) * (0.55 + 0.6 * smoothstep(0.0, tp, cp.y)); in0 = mix(in0, gc * vec3(1.05, 0.95, 0.80) * 0.9, it); in0 = mix(in0, vec3(0.30, 0.25, 0.18) * 0.7, step(cp.y, 0.03)); }
        vec2 q = p - vec2(type == 3 ? s.x * 0.5 : s.x * (0.10 + 0.8 * h2), type == 3 ? 1.52 : 1.15 + 0.3 * h3), hs = type == 3 ? vec2(0.115, 0.075) : vec2(0.13, 0.18); float card = boxAA(q, -hs, hs, fw) * (type == 3 ? 1.0 : step(h1, 0.55)); vec3 cd = type == 3 ? mix(vec3(0.60, 0.58, 0.52), vec3(0.03, 0.10, 0.22), step(abs(q.y), 0.028) * step(abs(q.x), 0.085)) : mix(vec3(0.58, 0.57, 0.53), h3 < 0.5 ? vec3(0.42, 0.09, 0.06) : vec3(0.06, 0.18, 0.30), step(0.02, q.y) * step(abs(q.x), 0.10) * step(q.y, 0.14)); in0 = mix(in0, cd * (day * 0.40 + 0.25), card);
      }
    }
    // the street in the glass: every pane lies a little differently, old glass is wavy
    vec3 rip = texture2D(uNoise, gp * (old > 0.5 ? 0.30 : 0.05) + tilt * 7.0).rgb - 0.5; vec3 Ng = normalize(N + T * ((tilt - 0.5) * 0.022 + rip.x * (old > 0.5 ? 0.030 : 0.010)) + vec3(0.0, (h1 - 0.5) * 0.018 + rip.y * (old > 0.5 ? 0.024 : 0.008), 0.0)); vec3 mir = mirrorStreet(reflect(-vv, Ng), N, seed * 0.13 + tilt); mir = mix(mir, vec3(dot(mir, vec3(0.3, 0.6, 0.1))), 0.42);
    float film = 0.035 + 0.05 * smoothstep(0.4, 0.8, texture2D(uNoise, p * vec2(0.45, 0.2) + seed * 0.7).b);   // dust and dried rain
    bEmis += (in0 * (1.0 - F) + mir * F + day * 0.10 * film) * pane; col = mix(col, vec3(0.012), pane); bRough = mix(bRough, shop ? 0.06 : 0.09, pane); bMetal *= 1.0 - pane; nn *= 1.0 - pane; bAO *= 1.0 - pane;
  }
  col *= mix(1.0, corner, 0.8 * (1.0 - pane)); bAO = min(bAO, mix(corner, 0.0, pane)); hbSun *= mix(lit, max(lit, 0.0), 1.0); if (sn > 0.04 && type == 0) hbSun *= mix(1.0, 0.35, (1.0 - smoothstep(0.0, 0.020 + fw.x, abs(p.y - s.y * 0.5 + 0.030))) * step(float(st), 2.5) * step(p.y, s.y * 0.5));
  if (uWet > 0.01 && pane < 0.5) bRough = mix(bRough, 0.22, uWet * 0.6);
  bAlb = col; bN = normalize(N * sqrt(max(0.06, 1.0 - dot(nn, nn))) + T * nn.x + vec3(0.0, 1.0, 0.0) * nn.y);
}
`.replace(/void\(r\); /g, '');

// houses further off than HOLES metres are drawn without holes in their walls (buildings.js): before that the windows have come forward and stand on the wall
export const HOLES = 200;
export function glassMaterial(interior) {
  if (!ROOMS.uRooms.value) ROOMS.uRooms.value = grey();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, envMapIntensity: 1 }), sun = THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;');
  return patchMaterial(mat, {
    key: 'house-glass', lite: GLASS_LITE, uniforms: { uInterior: interior, uSigns: { value: shopSigns() }, ...ROOMS },
    vertexPars: 'attribute vec4 aG; attribute vec4 aH; attribute vec4 aC; attribute vec4 aO; varying vec2 vG; flat varying vec2 vGs; flat varying vec4 vH; flat varying vec4 vC; flat varying vec4 vO;', vertex: { begin_vertex: `$\n vG = aG.xy; vGs = aG.zw; vH = aH; vC = aC; vO = aO; float gD = distance(position.xz, cameraPosition.xz); transformed += normal * smoothstep(${HOLES - 50}.0, ${HOLES - 5}.0, gD) * (aO.w * 0.01 + 0.03 + 4e-7 * gD * gD);` }, fragmentPars: GLASS,
    fragment: {
      map_fragment: 'vec3 gNw = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz); glassSurface(vAerialWorld, gNw); diffuseColor.rgb = bAlb;', roughnessmap_fragment: 'float roughnessFactor = bRough;', metalnessmap_fragment: 'float metalnessFactor = bMetal;',
      normal_fragment_begin: '$\n normal = normalize((viewMatrix * vec4(bN, 0.0)).xyz);', lights_fragment_begin: sun, aomap_fragment: 'reflectedLight.indirectDiffuse *= bAO; reflectedLight.indirectSpecular *= bAO;', emissivemap_fragment: '$\n totalEmissiveRadiance += bEmis;',
    },
  });
}
