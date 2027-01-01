// What everything that lives under the sea is drawn with: one light for all of them (the day from above through the water, the lamps of the glass road close by), and
// bodies built out of rings and fins. sealife.js makes animals of it, reef.js corals and plants. All of it drawn for this game.
import * as THREE from 'three';
import { U } from '../world/shared.js';
import { TUBE_GLSL, LOOK_GLSL } from './tube.js';
import { WAKE, WAKE_GLSL } from './wake.js';

export const EYE = { uEye: { value: new THREE.Vector4(0, 1, 1, 0) }, uEyeC: { value: new THREE.Vector3() }, uEyeT: { value: new THREE.Vector3(1, 0, 0) } };
/** see-through things keep what the picture knows about the place behind them (render/post.js) */
export const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }, GLOWS = { ...OVER, blendDst: THREE.OneFactor };

/** vertex: GLSL that turns p, n (the thing's own corner) into vW, vN (the world); colour: GLSL that may change al (the colour aC), sheen (how much it glitters), thru (how
 *  much light comes through it), al_ (how solid it is), seaGlow (light of its own), N; vT: where on the body (t from nose to tail, how far up -1..1, which part, free); vO: the corner itself */
export function living({ name, attrs = '', vertex, pars = '', colour = '', uniforms = {}, two = false, glass = null, defines = '' }) {
  return new THREE.ShaderMaterial({ name, side: two ? THREE.DoubleSide : THREE.FrontSide, ...(glass || {}), uniforms: { ...U, ...EYE, ...WAKE, ...uniforms },
    vertexShader: `${defines}\nattribute vec3 aC, aT, aM; ${attrs} varying vec3 vW, vN, vC, vO; varying vec4 vT; uniform float uWxTime; uniform sampler2D uNoise; ${TUBE_GLSL} ${WAKE_GLSL} ${pars}
void main() { vec3 p = position, n = normal; vC = aC; vO = position; vT = vec4(aT, 0.0); ${vertex}\n gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */`${defines}
#include <common>
varying vec3 vW, vN, vC, vO; varying vec4 vT; uniform sampler2D uNoise; uniform float uWxTime, uSunI; uniform vec3 uSunDir, uSunColor, uSkyAmb;
${TUBE_GLSL} ${WAKE_GLSL}
#define SEA_GLOWS
vec3 seaGlow = vec3(0.0);
${LOOK_GLSL}
void main() {
  vec3 N = normalize(vN), E = normalize(cameraPosition - vW); ${two ? 'if (dot(N, E) < 0.0) N = -N;' : ''} vec3 al = vC; float sheen = 0.0, thru = 0.0, al_ = 1.0;
  { ${colour} }
  vec3 D = normalize(vec3(uSunDir.x * 0.6, uSunDir.y + 0.3, uSunDir.z * 0.6)), q = tbAt(vW); float nl = dot(N, D), day = max(nl, 0.0) * 0.85 + 0.11 + thru * max(-nl, 0.0), dk = 1.0 - tbGloom(q.x);
  vec3 sun = uSunColor * uSunI * 0.3183, c = al * (sun * day + uSkyAmb * (0.62 + 0.38 * N.y)); if (sheen > 0.0) { vec3 R = reflect(-E, N); c += sheen * sun * (pow(max(dot(R, D), 0.0), 9.0) * 1.3 + 0.30 * smoothstep(-0.2, 0.9, R.y)) * (0.35 + al); }
  if (dk > 0.0) { float r = length(q.yz); vec2 h = normalize(vW.xz - vec2(TB_X, TB_Z)); vec3 A = -vec3(h.x * q.y, q.z, h.y * q.y) / max(r, 0.1); seaGlow += (al + 0.25 * sheen) * vec3(0.55, 1.00, 0.94) * 1.5 * dk * (0.30 + 0.70 * max(dot(N, A), 0.0)) * exp(-max(r - TB_R, 0.0) / 7.5); }   // the lamps of the glass road
  gl_FragColor = vec4(vW.y < 0.05 ? seaLook(c, vW) : c, al_);
}` });
}

/** bodies: skins over rings along z (the nose towards +z), fins, balls. Every corner has a colour, a place on the body (aT) and how it moves (aM) */
export class Body {
  constructor() { this.P = []; this.C = []; this.T = []; this.M = []; this.I = []; this.N = null; }
  v(p, c, t, m = [0, 0, 0]) { this.P.push(p[0], p[1], p[2]); this.C.push(c[0], c[1], c[2]); this.T.push(t[0], t[1], t[2]); this.M.push(m[0], m[1], m[2]); return this.P.length / 3 - 1; }
  /** rows of points, every one as long as the others: a skin over them. close: the last point of a row is its first again */
  skin(rows, col, tex, move = () => [0, 0, 0], { flip = false } = {}) {
    const n = rows[0].length, o = this.P.length / 3; rows.forEach((r, i) => r.forEach((p, j) => this.v(p, typeof col === 'function' ? col(i, j, p) : col, tex(i, j, p), move(i, j, p))));
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = o + i * n + j, b = a + 1, c = a + n, d = c + 1; if (flip) this.I.push(a, b, c, b, d, c); else this.I.push(a, c, b, b, c, d); } return this;
  }
  /** rings: [z, half its width, how high above its middle, how deep below it, how high the middle lies]; t from nose to tail */
  rings(list, seg, col = [1, 1, 1], part = 0, move) {
    const z0 = list[0][0], z1 = list[list.length - 1][0], R = list.map(([z, w, up, dn = up, y = 0]) => Array.from({ length: seg + 1 }, (_, k) => { const a = k / seg * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); return [s * w, y + c * (c > 0 ? up : dn), z]; }));
    return this.skin(R, col, (i, j) => [(z0 - list[i][0]) / (z0 - z1), Math.cos(j / seg * Math.PI * 2), part], move);
  }
  /** a fin from its root to its tip: the front edge and the back edge point by point, and how thick it is at the root (0: a leaf) */
  fin(front, back, thick, col = [1, 1, 1], part = 1, move = () => [0, 0, 0]) {
    const n = front.length, mid = (i, s) => { const a = front[i], b = back[i], q = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e = i + 1 < n ? [front[i + 1][0] - a[0], front[i + 1][1] - a[1], front[i + 1][2] - a[2]] : [a[0] - front[i - 1][0], a[1] - front[i - 1][1], a[2] - front[i - 1][2]], m = [q[1] * e[2] - q[2] * e[1], q[2] * e[0] - q[0] * e[2], q[0] * e[1] - q[1] * e[0]], l = Math.hypot(...m) || 1, k = s * thick * (1 - 0.86 * i / (n - 1)) / l; return [a[0] + q[0] * 0.36 + m[0] * k, a[1] + q[1] * 0.36 + m[1] * k, a[2] + q[2] * 0.36 + m[2] * k]; };
    const rows = front.map((f, i) => (thick ? [f, mid(i, 1), back[i], mid(i, -1), f] : [f, mid(i, 0), back[i]])); return this.skin(rows, col, (i, j) => [i / (n - 1), [0, 0.4, 1, 0.4, 0][j], part], (i, j, p) => move(i / (n - 1), p));
  }
  ball(r, x, y, z, col, part = 2, w = 8, h = 6, sy = 1, move) { const rows = []; for (let i = 0; i <= h; i++) { const a = i / h * Math.PI; rows.push(Array.from({ length: w + 1 }, (_, j) => { const b = j / w * Math.PI * 2; return [x + r * Math.sin(a) * Math.sin(b), y + r * sy * Math.cos(a), z + r * Math.sin(a) * Math.cos(b)]; })); } return this.skin(rows, col, (i) => [0.5, Math.cos(i / h * Math.PI), part], move); }
  /** a round stalk along points; r(t): how thick */
  stalk(pts, r, seg, col, part = 0, move) { const rows = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(u, d).normalize(), t = new THREE.Vector3().crossVectors(d, s), q = r(i / (pts.length - 1)); return Array.from({ length: seg + 1 }, (_, k) => { const g = k / seg * Math.PI * 2, x = Math.cos(g) * q, y = Math.sin(g) * q; return [p[0] + s.x * x + t.x * y, p[1] + s.y * x + t.y * y, p[2] + s.z * x + t.z * y]; }); }); return this.skin(rows, col, (i, j) => [i / (pts.length - 1), j / seg, part], move, { flip: true }); }
  get count() { return this.I.length / 3; }
  /** -> a thing to be drawn many times over */
  done() {
    const g = new THREE.InstancedBufferGeometry(), f = (n, a) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); f('position', this.P); f('aC', this.C); f('aT', this.T); f('aM', this.M); g.setIndex(this.I);
    // smooth, also where the last point of a ring meets its first
    const P = this.P, N = new Float32Array(P.length), key = new Map(), to = new Uint32Array(P.length / 3); for (let i = 0; i < to.length; i++) { const k = `${Math.round(P[i * 3] * 2e3)},${Math.round(P[i * 3 + 1] * 2e3)},${Math.round(P[i * 3 + 2] * 2e3)},${this.T[i * 3 + 2]}`; if (!key.has(k)) key.set(k, i); to[i] = key.get(k); }
    for (let i = 0; i < this.I.length; i += 3) { const [a, b, c] = [this.I[i] * 3, this.I[i + 1] * 3, this.I[i + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (const k of [a, b, c]) { const q = to[k / 3] * 3; N[q] += n[0]; N[q + 1] += n[1]; N[q + 2] += n[2]; } }
    for (let i = 0; i < to.length; i++) { const q = to[i] * 3, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; f.n ||= new Float32Array(P.length); f.n[i * 3] = N[q] / l; f.n[i * 3 + 1] = N[q + 1] / l; f.n[i * 3 + 2] = N[q + 2] / l; } g.setAttribute('normal', new THREE.BufferAttribute(f.n, 3)); return g;
  }
}
/** many of one thing: per: { name: [numbers each, Float32Array] } */
export function many(g, per, mat, name) { let n = Infinity; for (const [k, [s, a]] of Object.entries(per)) { g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s)); n = Math.min(n, a.length / s); } g.instanceCount = n; const m = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; return m; }
