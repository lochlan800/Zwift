// What is chased in the lavender evening: a big butterfly with wings of stained glass. The low sun shines through them, so they glow in front of you, and it leaves a trail of
// little coloured lights. (crane.js flies it; here is only what it looks like.)
import * as THREE from 'three';
import { Kit } from '../world/kit.js';
import { U } from '../world/shared.js';
import { dice, lerp } from '../worlds/lay.js';

const BODY = 0, SPARK = 1, GLASS = 2, DARK = [0.032, 0.022, 0.040], FUR = [0.36, 0.17, 0.05], GOLD = [0.72, 0.40, 0.06];
// the outlines, x away from the body, z to the front; each of them seen from its own foot
const FORE = { foot: [0, 0.16], P: [[0.02, 0.27], [0.30, 0.62], [0.68, 0.94], [1.04, 1.08], [1.27, 1.02], [1.30, 0.80], [1.19, 0.52], [1.10, 0.22], [0.96, 0.05], [0.66, 0.00], [0.32, 0.00], [0.02, 0.04]] };
const HIND = { foot: [0, -0.06], P: [[0.02, 0.06], [0.40, 0.07], [0.78, 0.02], [1.00, -0.18], [1.03, -0.44], [0.90, -0.66], [0.72, -0.80], [0.66, -0.98], [0.60, -1.22], [0.52, -1.24], [0.49, -1.00], [0.38, -0.86], [0.20, -0.66], [0.07, -0.40], [0.02, -0.20]] };
/** the outline made smooth: `n` points from one corner to the next */
const round = ({ P }, n) => { const out = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, f = (q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); out.push([Math.max(0.012, f(0)), f(1)]); } } out.push(P[P.length - 1]); return out; };
const WIDE = 1.40, LOW = -1.30, TALL = 2.46, at = ([x, z]) => [x / WIDE, (z - LOW) / TALL];

/** the picture of a wing: panes of glass between lines of lead */
function windows() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), { rnd, pick } = dice(77), px = (p) => { const [u, v] = at(p); return [u * N, (1 - v) * N]; }; g.fillStyle = '#0b0710'; g.fillRect(0, 0, N, N);
  const poly = (P) => { g.beginPath(); P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...px(p))); g.closePath(); }, mix = (f, p, t) => [lerp(f[0], p[0], t), lerp(f[1], p[1], t)];
  const pane = (P, h, s, l) => { const [a, b] = [px(P[0]), px(P[Math.floor(P.length / 2)])], f = g.createLinearGradient(...a, ...b), d = pick(-7, 7); f.addColorStop(0, `hsl(${h + d} ${s}% ${l - 9}%)`); f.addColorStop(0.55, `hsl(${h + d} ${s}% ${l + 4}%)`); f.addColorStop(1, `hsl(${h + d + 8} ${s}% ${l + 12}%)`); g.fillStyle = f; poly(P); g.fill(); g.save(); g.clip(); for (let i = 0; i < 5; i++) { const q = px(P[Math.floor(rnd() * P.length)]); g.fillStyle = `hsla(${h + 14} ${s}% ${rnd() < 0.5 ? l + 22 : l - 18}% / 0.22)`; g.beginPath(); g.ellipse(q[0] + pick(-26, 26), q[1] + pick(-26, 26), pick(8, 30), pick(3, 9), pick(0, 3.1), 0, 7); g.fill(); } g.restore(); };
  // hue, strength and lightness of the rings, from the foot outwards
  const paint = (w, n, veins, rings, hues) => {
    const O = round(w, n), m = O.length - 1, V = Array.from({ length: veins + 1 }, (_, i) => Math.round(m * i / veins)), R = V.map((_, i) => rings.map((r, k) => (k === 0 || k === rings.length - 1 ? r : r + 0.055 * Math.sin(i * 2.1 + k * 1.7)))), cells = [];
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < veins; i++) { const a = V[i], b = V[i + 1], arc = (r0, r1) => { const q = []; for (let j = a; j <= b; j++) q.push(mix(w.foot, O[j], lerp(r0, r1, (j - a) / (b - a)))); return q; }, P = [...arc(R[i][k], R[i + 1][k]), ...arc(R[i][k + 1], R[i + 1][k + 1]).reverse()]; pane(P, ...hues[k][(i + k) % hues[k].length]); cells.push(P); }
    g.lineJoin = 'round'; g.strokeStyle = '#0b0710'; g.lineWidth = 7; for (const P of cells) { poly(P); g.stroke(); } g.lineWidth = 15; poly([...O, w.foot]); g.stroke();
    // little round panes along the rim
    for (let j = 2; j < m - 1; j += n) { const p = px(mix(w.foot, O[j], 0.935)); g.fillStyle = '#0b0710'; g.beginPath(); g.arc(p[0], p[1], 9.5, 0, 7); g.fill(); g.fillStyle = 'hsl(48 100% 76%)'; g.beginPath(); g.arc(p[0], p[1], 5.6, 0, 7); g.fill(); }
  };
  paint(HIND, 5, 9, [0.10, 0.44, 0.74, 1], [[[318, 84, 50], [292, 74, 52]], [[22, 100, 54], [350, 88, 56]], [[190, 92, 46], [216, 88, 56], [262, 74, 60]]]);
  paint(FORE, 5, 8, [0.10, 0.40, 0.70, 1], [[[334, 86, 52], [306, 78, 50]], [[34, 100, 54], [14, 96, 54], [46, 100, 56]], [[200, 92, 52], [178, 84, 44], [246, 78, 62]]]);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

/** a wing: two fans of triangles from the foot, a little arched */
function wing(s) {
  const pos = [], nor = [], aC = [], aK = [], idx = [], lift = (x, z, low) => 0.10 * Math.sin(Math.min(1, x / 1.3) * 2.4) - 0.05 * x * x * 0.5 - low + 0.02 * Math.sin(z * 3);
  for (const [w, low] of [[HIND, 0.016], [FORE, 0]]) {
    const O = round(w, 3), k = pos.length / 3, rows = 4, put = (x, z) => { pos.push(x * s, lift(x, z, low), z); const e = 0.02, nx = -(lift(x + e, z, low) - lift(x, z, low)) / e, nz = -(lift(x, z + e, low) - lift(x, z, low)) / e, l = Math.hypot(nx, 1, nz); nor.push(nx * s / l, 1 / l, nz / l); aC.push(1, 1, 1); aK.push(GLASS, 0, ...at([x, z])); };
    for (let r = 0; r <= rows; r++) for (const p of O) put(lerp(w.foot[0], p[0], r / rows), lerp(w.foot[1], p[1], r / rows)); const n = O.length; for (let r = 0; r < rows; r++) for (let i = 0; i < n - 1; i++) { const a = k + r * n + i, b = a + 1, c = a + n, d = c + 1; if (s > 0) idx.push(a, c, d, a, d, b); else idx.push(a, d, c, a, b, d); }
  }
  const g = new THREE.BufferGeometry(), f = (n, a, q) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, q)); f('position', pos, 3); f('normal', nor, 3); f('aC', aC, 3); f('aK', aK, 4); g.setIndex(idx); return g;
}
function body() {
  const K = new Kit(); K.add(new THREE.SphereGeometry(1, 10, 8).scale(0.075, 0.075, 0.17), FUR, BODY, { z: 0.10, y: 0.01 }); K.add(new THREE.SphereGeometry(1, 8, 6).scale(0.055, 0.055, 0.06), DARK, BODY, { z: 0.31, y: 0.03 }); K.add(new THREE.SphereGeometry(1, 8, 8).scale(0.046, 0.046, 0.36), DARK, BODY, { z: -0.36, y: -0.01 });
  for (let i = 0; i < 4; i++) K.add(new THREE.SphereGeometry(1, 8, 4).scale(0.050 - i * 0.004, 0.050 - i * 0.004, 0.018), GOLD, BODY, { z: -0.18 - i * 0.12, y: -0.008 });
  for (const s of [-1, 1]) { K.pipe([[0.02 * s, 0.06, 0.34], [0.10 * s, 0.15, 0.56], [0.22 * s, 0.20, 0.78]], 0.007, DARK, BODY, 4, 6); K.add(new THREE.SphereGeometry(0.022, 6, 5), GOLD, BODY, { x: 0.225 * s, y: 0.205, z: 0.79 }); }
  return K.done();
}

export const butterfly = {
  /** body, left wing, right wing; where the wings are hinged */
  parts: () => [body(), wing(-1), wing(1)], hinge: 0.03,
  paint: () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSunDir: U.uSunDir, uWing: { value: windows() } }, vertexShader: 'attribute vec3 aC; attribute vec4 aK; varying vec3 vC, vN, vV; varying vec4 vK; void main() { vC = aC; vK = aK; vN = mat3(modelMatrix) * normal; vV = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // glass: most of its light is the sun behind it; a shine runs over it as it beats
    fragmentShader: 'uniform vec3 uSunDir; uniform sampler2D uWing; varying vec3 vC, vN, vV; varying vec4 vK; void main() { vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), v = normalize(vV); float d = dot(n, uSunDir), e = abs(dot(n, v)); vec3 h = normalize(v + uSunDir), c; if (vK.x > 1.5) { c = texture2D(uWing, vK.zw).rgb; float pane = smoothstep(0.03, 0.16, max(c.r, max(c.g, c.b))); c = c * c * 0.35 + c * 0.75; c *= 0.52 + 0.30 * max(d, 0.0) + 1.15 * max(-d, 0.0) + 0.55 * pow(max(dot(-v, uSunDir), 0.0), 6.0); c += pane * vec3(1.0, 0.82, 0.58) * (0.55 * pow(max(dot(n, h), 0.0), 60.0) + 0.05 * pow(1.0 - e, 3.0)); } else if (vK.x > 0.5) c = vC * 2.1; else c = vC * (0.45 + 0.25 * n.y + 0.9 * max(d, 0.0)) + vec3(0.5, 0.34, 0.18) * pow(1.0 - e, 3.0) * 0.5; gl_FragColor = vec4(c, 0.4); }' }),
  ribbon: false, halo: [0.86, 0.52, 0.42], tail: [[0.95, 0.30, 0.62], [0.98, 0.62, 0.16], [0.26, 0.72, 0.86]], tailKinds: [SPARK, SPARK, SPARK], much: [30, 20],
  /** how it beats its wings: how fast (quiet, chased), how high they stand in the middle and how far they go; how much the body goes up and down with it; how much it lifts its breast */
  beat: [4.4, 7.0], rest: 0.34, swing: 0.74, bob: 0.13, nose: [0.80, 0.30], size: 1.05,
};
