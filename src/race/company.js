// Who comes along when you ride evenly: the animals of a world join you one by one, fly beside you and in front of you, and leave again when your legs get restless.
// In the lavender evening they are swallows, by the lake of the valley white swans, along the coast gulls (and dolphins: those belong to worlds/sealife.js). moments.js decides how many of them there are; here is what they look like and how
// they fly. Every one has a place of its own near you (to the left, up, ahead) and is drawn to it as if by a soft spring, so they swoop in and out in curves.
import * as THREE from 'three';
import { U, GRID_GLSL } from '../world/shared.js';
import { dice } from '../worlds/lay.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** the body of a bird out of rings, and wings out of strips. aW: which wing (-1, 1; 0 the body) and how far out on it; both sides of a wing have a colour of their own */
class Bird {
  constructor() { this.P = []; this.N = []; this.C = []; this.D = []; this.W = []; this.I = []; }
  put(p, n, c, d = c, w = [0, 0]) { this.P.push(...p); this.N.push(...n); this.C.push(...c); this.D.push(...d); this.W.push(...w); return this.P.length / 3 - 1; }
  /** rings: [z, radius, how high its middle lies, how flat]; col(z, up): the colour there */
  body(rings, seg, col) {
    const first = this.P.length / 3; rings.forEach(([z, r, y = 0, f = 1], i) => { const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)], slope = (a[1] - b[1]) / Math.max(1e-4, b[0] - a[0]); for (let k = 0; k <= seg; k++) { const t = k / seg * TAU, c = Math.cos(t), s = Math.sin(t), l = Math.hypot(1, slope); this.put([s * r, y + c * r * f, z], [s / l, c / l, slope / l], col(z, c)); } });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const a = first + i * (seg + 1) + k, b = a + 1, c = a + seg + 1, d = c + 1; this.I.push(a, c, b, b, c, d); } return this;
  }
  /** parts: [how far out, its front edge, its back edge, the middle's lift]; for both wings. x: where they are hinged, y: how high */
  wings(x, y, parts, top, under) {
    for (const s of [-1, 1]) { const first = this.P.length / 3; parts.forEach(([w, a, b, h = 0], i) => { const t = i / (parts.length - 1); for (const k of [0, 0.34, 1]) this.put([s * x, y + (k === 0.34 ? h : 0), a + (b - a) * k], [0, 1, (0.34 - k) * 0.5], top(t, k), under(t, k), [s, w]); });
      for (let i = 0; i < parts.length - 1; i++) for (let k = 0; k < 2; k++) { const a = first + i * 3 + k, b = a + 1, c = a + 3, d = c + 1; if (s > 0) this.I.push(a, c, b, b, c, d); else this.I.push(a, b, c, b, d, c); } } return this;
  }
  /** a flat piece (a tail): corners from the front round; seen from above they go round to the left */
  flat(list, top, under) { const k = list.map((p) => this.put(p, [0, 1, 0], top, under)); for (let i = 1; i < k.length - 1; i++) this.I.push(k[0], k[i], k[i + 1]); return this; }
  done() { const g = new THREE.InstancedBufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.P, 3); f('normal', this.N, 3); f('aC', this.C, 3); f('aD', this.D, 3); f('aW', this.W, 2); g.setIndex(this.I); return g; }
}

const INK = [0.020, 0.030, 0.105], CREAM = [0.66, 0.52, 0.38], RUST = [0.36, 0.060, 0.016], SOOT = [0.030, 0.030, 0.042], WHITE = [0.84, 0.82, 0.78], BEAK = [0.74, 0.40, 0.025], BLACK = [0.020, 0.018, 0.018];
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp(t, 0, 1));
function swallow() {
  const B = new Bird(); B.body([[-0.070, 0.004], [-0.045, 0.0115], [-0.010, 0.0180], [0.025, 0.0190], [0.048, 0.0165], [0.066, 0.0140], [0.079, 0.0085], [0.090, 0.001]], 9, (z, up) => (up > 0.05 ? (z > 0.074 ? RUST : INK) : z > 0.050 ? RUST : z > 0.040 ? INK : CREAM));
  B.wings(0.010, 0.006, [[0, 0.036, -0.036, 0.004], [0.030, 0.052, -0.030, 0.005], [0.056, 0.058, -0.016, 0.005], [0.088, 0.046, -0.010, 0.003], [0.118, 0.022, -0.015, 0.002], [0.145, -0.010, -0.030, 0.001], [0.168, -0.046, -0.050, 0]], (t, k) => mix3(INK, SOOT, k * 0.9 + t * 0.3), (t, k) => mix3([0.34, 0.27, 0.22], [0.13, 0.12, 0.13], k + t * 0.4));
  for (const s of [-1, 1]) { const a = [0.001 * s, 0.002, -0.055], b = [0.010 * s, 0.002, -0.062], c = [0.030 * s, 0.003, -0.165], d = [0.013 * s, 0.002, -0.096], e = [0.001 * s, 0.002, -0.082]; B.flat(s > 0 ? [a, b, c, d, e] : [a, e, d, c, b], SOOT, [0.10, 0.09, 0.10]); } return B.done();
}
function swan() {
  const B = new Bird(); B.body([[-0.60, 0.015, 0.02, 0.5], [-0.46, 0.085, 0.01, 0.6], [-0.26, 0.150, 0, 0.85], [0.00, 0.182, -0.01, 0.95], [0.22, 0.160, 0, 0.95], [0.36, 0.100, 0.02], [0.46, 0.058, 0.035], [0.62, 0.044, 0.045], [0.82, 0.040, 0.060], [0.98, 0.042, 0.078], [1.05, 0.056, 0.086], [1.11, 0.050, 0.084], [1.15, 0.032, 0.074, 0.8], [1.22, 0.024, 0.062, 0.6], [1.27, 0.010, 0.056, 0.5]], 11, (z, up) => (z > 1.205 ? BLACK : z > 1.125 ? BEAK : WHITE));
  B.wings(0.085, 0.085, [[0, 0.23, -0.30, 0.030], [0.20, 0.31, -0.27, 0.040], [0.46, 0.34, -0.21, 0.038], [0.70, 0.27, -0.20, 0.026], [0.92, 0.14, -0.23, 0.016], [1.08, -0.04, -0.27, 0.008], [1.18, -0.20, -0.29, 0]], (t, k) => mix3(WHITE, [0.74, 0.72, 0.70], k * k * 0.7), (t, k) => mix3([0.80, 0.78, 0.74], [0.66, 0.64, 0.63], k));
  for (const s of [-1, 1]) B.flat(s > 0 ? [[0.05 * s, -0.10, -0.30], [0.085 * s, -0.095, -0.44], [0.045 * s, -0.09, -0.64], [0.02 * s, -0.095, -0.44]] : [[0.05 * s, -0.10, -0.30], [0.02 * s, -0.095, -0.44], [0.045 * s, -0.09, -0.64], [0.085 * s, -0.095, -0.44]], BLACK, BLACK); return B.done();
}

const GREY = [0.34, 0.38, 0.42], TIP = [0.020, 0.020, 0.024], YOLK = [0.78, 0.44, 0.05], SNOW = [0.86, 0.85, 0.82];
function gull() {
  const B = new Bird(); B.body([[-0.255, 0.010, 0.010, 0.4], [-0.190, 0.030, 0.006, 0.55], [-0.090, 0.056, 0, 0.9], [0.015, 0.068, -0.004, 0.98], [0.095, 0.058, 0], [0.150, 0.040, 0.010], [0.190, 0.037, 0.018], [0.220, 0.030, 0.018], [0.236, 0.013, 0.012, 0.9], [0.272, 0.009, 0.008, 0.9], [0.288, 0.002, 0.002]], 10, (z, up) => (z > 0.232 ? YOLK : z > 0.196 && z < 0.215 && Math.abs(up) < 0.45 ? [0.05, 0.05, 0.05] : SNOW));
  B.wings(0.034, 0.030, [[0, 0.085, -0.085, 0.012], [0.10, 0.120, -0.078, 0.018], [0.24, 0.142, -0.052, 0.018], [0.36, 0.118, -0.046, 0.013], [0.49, 0.062, -0.062, 0.008], [0.60, -0.010, -0.092, 0.004], [0.685, -0.092, -0.118, 0]], (t, k) => (t > 0.95 ? SNOW : t > 0.74 ? TIP : mix3(GREY, SNOW, k > 0.9 ? 0.85 : 0)), (t, k) => (t > 0.80 ? [0.10, 0.10, 0.11] : mix3([0.70, 0.71, 0.71], SNOW, k)));
  for (const s of [-1, 1]) { const a = [0.003 * s, 0.006, -0.19], b = [0.040 * s, 0.006, -0.245], c = [0.062 * s, 0.004, -0.335], d = [0.002 * s, 0.004, -0.350]; B.flat(s > 0 ? [a, b, c, d] : [a, d, c, b], SNOW, SNOW); } return B.done();
}

/** where they have their places, how they come, beat their wings (how often a second, how far, the outer half behind the inner one) and glide */
export const COMPANY = {
  swallow: {
    n: 9, size: 2.85, parts: swallow, elbow: 0.050, beat: 5.6, swing: [0.74, 0.56], rest: [0.20, -0.16], late: 0.7, lift: 0.34, glides: true, spring: 2.1, through: 0.26,
    place: (i, r) => ({ l: (i % 2 ? 1 : -1) * (1.45 + 0.36 * (i >> 1) + 0.3 * r()), u: [0.75, 1.9, 2.5, 1.1, 1.7, 2.9, 0.9, 2.2, 2.7][i], a: 2.0 + 0.86 * i, wl: 0.80, wu: 0.55, wa: 1.05, f: 0.60 + 0.4 * r() }),
    come: (i, r) => [(i % 2 ? 1 : -1) * (10 + 7 * r()), 5 + 5 * r(), 4 + 18 * r()], go: (i, r) => [(i % 2 ? 1 : -1) * (26 + 20 * r()), 12 + 10 * r(), 26 + 26 * r()],
  },
  swan: {
    n: 5, size: 1.0, parts: swan, elbow: 0.46, beat: 2.15, swing: [0.46, 0.42], rest: [0.10, -0.12], late: 1.0, lift: 0.14, glides: false, spring: 1.15, through: 0.42,
    place: (i, r) => ({ l: [0.3, -2.5, 2.9, -4.9, 5.3][i], u: [4.5, 4.0, 4.1, 3.6, 3.7][i], a: [13.5, 10.9, 10.7, 8.0, 7.8][i], wl: 0.16, wu: 0.13, wa: 0.30, f: 0.42 + 0.1 * r() }),
    come: (i) => [-15 - 3 * i, 9 + 1.5 * i, 24 + 4 * i], go: (i) => [-34 - 3 * i, 15 + 2 * i, 52 + 3 * i],
  },
  // (lazy: they only beat their wings when this is less than a slow wave, and sail on bent wings in between)
  gull: {
    n: 7, size: 1.28, parts: gull, elbow: 0.24, beat: 2.6, swing: [0.50, 0.40], rest: [0.26, -0.34], late: 0.9, lift: 0.06, glides: true, lazy: 0.45, slow: 0.75, spring: 1.35, through: 0.34,
    place: (i, r) => ({ l: [1.9, -2.3, 3.5, -3.9, 0.3, 5.2, -5.4][i], u: [1.9, 2.5, 2.9, 1.8, 3.7, 2.2, 3.1][i], a: [5.2, 6.4, 8.4, 8.8, 11.2, 10.4, 12.0][i], wl: 0.75, wu: 0.42, wa: 0.95, f: 0.34 + 0.2 * r() }),
    come: (i, r) => [15 + 10 * r(), 7 + 5 * r(), -4 + 18 * r()], go: (i, r) => [24 + 20 * r(), 12 + 9 * r(), 20 + 26 * r()],
  },
};

const VS = /* glsl */`
attribute vec3 aC, aD; attribute vec2 aW; attribute vec4 iA, iB, iC; uniform vec4 uWing; uniform vec3 uRest; varying vec3 vC, vD, vN, vW_;
void main() {
  // iA: where it is and where it flies to; iB: nose up, bank, where its wings are in their beat, how big; iC: how hard it beats
  vec3 p = position, n = normal; if (aW.x != 0.0) { float a = uRest.x + uWing.x * iC.x * sin(iB.z), b = uRest.y * (1.0 - 0.5 * iC.x) + uWing.y * iC.x * sin(iB.z - uRest.z), w = aW.y, e = uWing.z, t = w > e ? a + b : a; vec2 q = vec2(cos(a), sin(a)) * min(w, e); if (w > e) q += vec2(cos(t), sin(t)) * (w - e); p.xy += vec2(q.x * aW.x, q.y); n = normalize(vec3(-sin(t) * aW.x * n.y, cos(t) * n.y, n.z)); }
  p *= iB.w; float c = cos(iB.y), s = sin(iB.y); p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c); n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c); c = cos(iB.x); s = sin(iB.x); p.yz = vec2(p.y * c + p.z * s, p.z * c - p.y * s); n.yz = vec2(n.y * c + n.z * s, n.z * c - n.y * s);
  c = cos(iA.w); s = sin(iA.w); p.xz = vec2(p.x * c + p.z * s, p.z * c - p.x * s); n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s); vC = aC; vD = aD; vN = n; vW_ = iA.xyz + p; gl_Position = projectionMatrix * viewMatrix * vec4(vW_, 1.0);
}`;
const FS = /* glsl */`
uniform vec3 uSunDir, uSunColor, uSkyAmb; uniform float uSunI, uThrough; varying vec3 vC, vD, vN, vW_;
${GRID_GLSL}
void main() {
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), v = normalize(cameraPosition - vW_), c = gl_FrontFacing ? vC : vD, L = uSunColor * uSunI * 0.318; float d = dot(n, uSunDir), e = 1.0 - abs(dot(n, v)), sun = mix(0.35, 1.0, texture2D(uShadowBake, gridUV(vW_.xz)).r);
  // the sun on the feathers, or through them; a bright edge against the light
  vec3 col = c * (L * sun * (0.92 * max(d, 0.0) + uThrough * max(-d, 0.0) * (1.0 + 1.6 * pow(max(dot(-v, uSunDir), 0.0), 4.0))) + uSkyAmb * (0.72 + 0.34 * n.y)); col += L * sun * (0.030 * pow(max(dot(n, normalize(v + uSunDir)), 0.0), 22.0) + (0.05 + 0.25 * c) * pow(e, 4.0) * (0.25 + 0.75 * max(dot(-v, uSunDir), 0.0))); gl_FragColor = vec4(col, 0.4);
}`;

/** look: which animals. -> come(k): how many of them are to be with you; step(dt, me): once a picture, me = { x, y, z, yaw, v } */
export function createCompany({ scene, look }) {
  const K = COMPANY[look]; if (!K) return null; const { rnd } = dice(915), N = K.n, g = K.parts(), A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), C = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); for (const [n, a] of [['iA', A], ['iB', B], ['iC', C]]) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'Company', side: THREE.DoubleSide, uniforms: { ...U, uWing: { value: new THREE.Vector4(K.swing[0], K.swing[1], K.elbow, 0) }, uRest: { value: new THREE.Vector3(K.rest[0], K.rest[1], K.late) }, uThrough: { value: K.through } }, vertexShader: VS, fragmentShader: FS })); mesh.name = 'company'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.visible = false; scene.add(mesh);
  const birds = Array.from({ length: N }, (_, i) => ({ i, at: K.place(i, rnd), from: K.come(i, rnd), to: K.go(i, rnd), o: [0, 0, 0], v: [0, 0, 0], on: 0, t: 0, size: 0, phase: -0.55 * i, hard: 1, x: 0, y: 0, z: 0, yaw: 0, nose: 0, bank: 0, k: rnd() * 9 })); let want = 0, time = 0, yaw = null, lx = 0, lz = 0;
  const api = {
    n: N, look, mesh, get on() { return mesh.visible; }, get count() { return birds.reduce((a, b) => a + (b.on === 1 ? 1 : 0), 0); }, come(k) { want = clamp(Math.round(k), 0, N); if (want) mesh.visible = true; }, away() { want = 0; }, clear() { want = 0; for (const b of birds) { b.on = 0; b.size = 0; } g.instanceCount = 0; mesh.visible = false; yaw = null; },
    step(dt, me) {
      if (!mesh.visible || !(dt > 0)) return; dt = Math.min(dt, 0.06); time += dt; if (yaw == null) yaw = me.yaw; yaw += Math.atan2(Math.sin(me.yaw - yaw), Math.cos(me.yaw - yaw)) * (1 - Math.exp(-dt / 0.45)); const fx = Math.sin(yaw), fz = Math.cos(yaw); let n = 0;
      for (const b of birds) {
        if (b.i < want && b.on !== 1) { if (!b.on) { b.o = [...b.from]; b.v = [0, -1, -2]; b.size = 0; b.x = 0; } b.on = 1; b.t = 0; } else if (b.i >= want && b.on === 1) { b.on = 2; b.t = 0; } if (!b.on) continue; b.t += dt; if (b.on === 2 && b.t > 3.6) { b.on = 0; continue; }
        // its place, and a little wandering about it; the spring is softer while it is on its way
        const P = b.at, f = P.f, q = b.on === 1 ? [P.l + P.wl * Math.sin(time * f * 1.3 + b.k), P.u + P.wu * Math.sin(time * f * 1.9 + b.k * 2.3), P.a + P.wa * Math.sin(time * f + b.k * 1.7)] : b.to, w = b.on === 1 ? K.spring : K.spring * 0.55; let side = 0; for (let j = 0; j < 3; j++) { const a = w * w * (q[j] - b.o[j]) - 1.5 * w * b.v[j]; if (j === 0) side = a; b.v[j] += a * dt; b.o[j] += b.v[j] * dt; }
        const [l, u, a] = b.o, x = me.x + fx * a + fz * l, y = me.y + Math.max(0.5, u), z = me.z + fz * a - fx * l, go = Math.max(3, me.v), vx = fx * (go + b.v[2]) + fz * b.v[0], vz = fz * (go + b.v[2]) - fx * b.v[0], h = Math.hypot(vx, vz) || 1, soft = 1 - Math.exp(-dt * 7);
        b.x = x; b.y = y; b.z = z; const t = Math.atan2(vx, vz); b.yaw += Math.atan2(Math.sin(t - b.yaw), Math.cos(t - b.yaw)) * (b.t < 0.05 && b.size < 0.05 ? 1 : soft); b.nose += (clamp(Math.atan2(b.v[1], h) * 1.1, -0.7, 0.7) - b.nose) * soft; b.bank += (clamp(-side * 0.13, -1.1, 1.1) - b.bank) * soft; b.size += ((b.on === 2 && b.t > 2.6 ? 0 : 1) - b.size) * (1 - Math.exp(-dt * 3.2));
        const hard = !K.glides ? 1 : b.v[1] > 0.5 || b.t < 0.8 || Math.sin(time * (K.slow ?? 1.7) + b.k * 3) > (K.lazy ?? -0.15) ? 1 : 0.10; b.hard += (hard - b.hard) * (1 - Math.exp(-dt * 9)); b.phase += dt * TAU * K.beat * (0.94 + 0.12 * Math.sin(b.k * 5));
        A.setXYZW(n, x, y, z, b.yaw); B.setXYZW(n, b.nose + K.lift, b.bank, b.phase, K.size * b.size); C.setXYZW(n, b.hard, 0, 0, 0); n++;
      }
      g.instanceCount = n; A.needsUpdate = B.needsUpdate = C.needsUpdate = true; if (!n && !want) { mesh.visible = false; yaw = null; }
    },
    birds,
  };
  return api;
}

/** the call of a gull: a few notes that rise a little and fall, each lower than the one before. far: 0 close, 1 far off (softer, duller) */
export function mew({ ctx, out }, { vol = 0.02, pan = 0, far = 0, n = 1 + Math.floor(Math.random() * 4), f = 820 + 260 * Math.random() } = {}) {
  let t = ctx.currentTime + 0.02; const p = ctx.createStereoPanner(), b = ctx.createBiquadFilter(), v = ctx.createGain(); p.pan.value = pan; b.type = 'bandpass'; b.frequency.value = 1650 - 550 * far; b.Q.value = 0.9; v.gain.value = vol * (1 - 0.6 * far); b.connect(v).connect(p).connect(out);
  for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), l = (i ? 0.21 : 0.44) * (0.9 + 0.3 * Math.random()), q = f * (1 - 0.05 * i); o.type = 'sawtooth'; o.frequency.setValueAtTime(q * 0.86, t); o.frequency.linearRampToValueAtTime(q * 1.22, t + l * 0.28); o.frequency.exponentialRampToValueAtTime(q * 0.74, t + l); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + l * 0.24); g.gain.setValueAtTime(0.9, t + l * 0.55); g.gain.exponentialRampToValueAtTime(0.001, t + l); o.connect(g).connect(b); o.start(t); o.stop(t + l + 0.03); t += l + 0.05 + 0.06 * Math.random(); } setTimeout(() => p.disconnect(), 4500);
}
/** a dolphin: a quick row of clicks, and now and then a whistle that runs up and down */
export function chatter({ ctx, out }, { vol = 0.02, pan = 0 } = {}) {
  let t = ctx.currentTime + 0.02; const p = ctx.createStereoPanner(), g0 = ctx.createGain(); p.pan.value = pan; g0.gain.value = vol; g0.connect(p).connect(out); const n = 7 + Math.floor(Math.random() * 12), gap = 0.030 + 0.03 * Math.random(); for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), f = 2300 + 500 * Math.sin(i * 0.7); o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.014); g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.018); o.connect(g).connect(g0); o.start(t); o.stop(t + 0.02); t += gap * (1 - 0.4 * i / n); }
  if (Math.random() < 0.7) { const o = ctx.createOscillator(), g = ctx.createGain(), f = 2600 + 900 * Math.random(), l = 0.38 + 0.3 * Math.random(); t += 0.05; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.7, t + l * 0.45); o.frequency.exponentialRampToValueAtTime(f * 1.05, t + l); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.42, t + 0.05); g.gain.linearRampToValueAtTime(0.30, t + l * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + l); o.connect(g).connect(g0); o.start(t); o.stop(t + l + 0.02); } setTimeout(() => p.disconnect(), 3500);
}

/** what one hears of them: the twitter of swallows, the singing wings of swans, the calls of gulls. kit: worlds/sounds.js; how(): 0..1, how many of them are there. -> step(dt) */
export function companyVoice(kit, look, how) {
  const { ctx, out } = kit; if (look === 'swan') { const b = kit.bed({ f: 590, q: 4.5, vol: 0.10, lfo: COMPANY.swan.beat, deep: 0.9 }); return () => b.set(how(), 0.6); }
  const call = { gull: mew, dolphin: chatter }[look]; if (call) { let due = 0.7; return (dt) => { const k = how(); if (k <= 0 || ctx.state === 'suspended') return; due -= dt; if (due > 0) return; due = 1.8 + 4.2 * Math.random() * (1.5 - k); call(kit, { vol: 0.022 * (0.7 + 0.5 * k), pan: Math.random() * 1.3 - 0.5 }); }; }
  let due = 0.4; return (dt) => {
    const k = how(); if (k <= 0 || ctx.state === 'suspended') return; due -= dt; if (due > 0) return; due = 0.35 + 1.5 * Math.random() * (1.4 - k); let t = ctx.currentTime + 0.02; const p = ctx.createStereoPanner(), n = 3 + Math.floor(Math.random() * 6); p.pan.value = Math.random() * 1.4 - 0.7; p.connect(out);
    for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), f = 3300 + 2300 * Math.random(), l = 0.035 + 0.045 * Math.random(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.6 ? 1.35 : 0.78), t + l); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.026 * (0.6 + 0.4 * k), t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + l); o.connect(g).connect(p); o.start(t); o.stop(t + l + 0.02); t += l + 0.02 + 0.05 * Math.random(); } setTimeout(() => p.disconnect(), 2500);
  };
}
