import * as THREE from 'three';
import { mulberry32 } from './heightfield.js';

// Summer bedding for baskets, tubs and window boxes: a mound of small leaves with blossoms in it, each a little shape of its own.
// rx, ry, rz: half sizes (m); n: leaves and blossoms; trail: how far it hangs down over the edge (share of ry). Colours are linear.
const BLOSSOMS = [[0.62, 0.07, 0.24], [0.52, 0.018, 0.03], [0.76, 0.72, 0.68], [0.24, 0.045, 0.36], [0.74, 0.34, 0.50], [0.72, 0.40, 0.03]];
export function blossomMound({ rx, ry, rz, n, seed = 1, trail = 0.5, x = 0, y = 0, z = 0 }) {
  const rnd = mulberry32(seed * 7919 + 13), pos = [], nor = [], col = [], V = (a, b, c) => new THREE.Vector3(a, b, c), up = V(0, 1, 0), mix = [0, 1, 2].map(() => BLOSSOMS[Math.floor(rnd() * BLOSSOMS.length)]);
  const put = (p, m, c) => { pos.push(p.x + x, p.y + y, p.z + z); nor.push(m.x, m.y, m.z); col.push(c[0], c[1], c[2]); };
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.2832, dy = -trail + (1 + trail) * Math.pow(rnd(), 0.7), r = Math.sqrt(Math.max(0, 1 - Math.min(1, dy * dy))), k = 0.80 + 0.26 * rnd();
    const p = V(Math.cos(a) * r * rx * k, dy * ry * k, Math.sin(a) * r * rz * k), out = V(Math.cos(a) * r / rx, dy / ry, Math.sin(a) * r / rz).normalize();
    const face = out.clone().add(V(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5).multiplyScalar(0.9)).normalize(), s = V(1, 0, 0).cross(face).lengthSq() < 0.02 ? V(0, 0, 1) : V(1, 0, 0).cross(face).normalize(), t = face.clone().cross(s), turn = rnd() * 6.2832;
    const S = s.clone().multiplyScalar(Math.cos(turn)).addScaledVector(t, Math.sin(turn)), T = face.clone().cross(S), m = out.clone().lerp(face, 0.5).addScaledVector(up, 0.15).normalize();
    if (rnd() < 0.62) {   // a leaf
      const L = 0.055 + rnd() * 0.05, W = L * 0.30, g = 0.55 + rnd() * 0.75, c = [0.062 * g, 0.128 * g, 0.026 * g], d = [c[0] * 0.7, c[1] * 0.72, c[2] * 0.7], tip = p.clone().addScaledVector(S, L).addScaledVector(face, -L * 0.25), l = p.clone().addScaledVector(S, L * 0.45).addScaledVector(T, W), q = p.clone().addScaledVector(S, L * 0.45).addScaledVector(T, -W);
      put(p, m, d); put(q, m, c); put(tip, m, c); put(p, m, d); put(tip, m, c); put(l, m, c);
    } else {              // a blossom of five petals round a small eye
      const R = 0.022 + rnd() * 0.020, h = mix[Math.floor(rnd() * 3)], g = 0.8 + rnd() * 0.35, c = [h[0] * g, h[1] * g, h[2] * g], e = [h[0] * 0.45 + 0.05, h[1] * 0.45 + 0.03, h[2] * 0.35], o = p.clone().addScaledVector(face, 0.018);
      for (let q = 0; q < 5; q++) { const A = q * 1.2566, B = A + 1.12, u = o.clone().addScaledVector(S, Math.cos(A) * R).addScaledVector(T, Math.sin(A) * R).addScaledVector(face, 0.006), v = o.clone().addScaledVector(S, Math.cos(B) * R).addScaledVector(T, Math.sin(B) * R).addScaledVector(face, 0.006); put(o, m, e); put(u, m, c); put(v, m, c); }
    }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return G;
}
