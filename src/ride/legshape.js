// The shape of the rider's lower legs, put right once when the body is loaded. The library's leg is bowed: seen from the side its middle lay 2 cm behind the line from
// the knee to the ankle, so even a stretched leg looked like a banana. Here the shin runs straight from the knee to the ankle with the calf behind it, and the kneecap
// stands out a little, with its dip above and the tendon below. Places are in the directions of the bones at rest: y down the bone, z forward, x towards the rider's right.
import * as THREE from 'three';

// millimetres down the shin from the knee; where its front and its back were, and where they are now
const DOWN = [-30, 0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 380, 400, 420];
const WAS_FRONT = [35, 43.9, 49.5, 53, 52.8, 51.8, 50.2, 46.8, 43, 39.2, 35.5, 32, 28.9, 26.4, 24.2, 24.4, 24.7, 26, 28.7, 32, 35.8, 38.7, 41];
const WAS_BACK = [-66, -66, -66, -68.6, -67.9, -71, -74.8, -78.2, -80.1, -78.9, -76.9, -73.9, -70.8, -67.8, -64.8, -61.4, -57.8, -55, -53.6, -52.3, -50.9, -49.6, -49];
export const FRONT = [35, 44.5, 51.5, 53.5, 53, 50.5, 48.5, 47, 45.6, 44.2, 42.8, 41.4, 40, 38.6, 37.3, 36.2, 35.4, 35, 35.2, 36, 37.6, 39.4, 41];
export const BACK = [-66, -65, -64, -66.5, -71.5, -76.5, -80.5, -83, -83.8, -82.8, -80, -75.6, -70.2, -64.6, -59.4, -55, -51.6, -49.4, -48.4, -48.2, -48.6, -49, -49];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), bell = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
export function along(list, y) { const mm = clamp(y * 1000, DOWN[0], DOWN[DOWN.length - 1]); let i = 1; while (DOWN[i] < mm) i++; const t = (mm - DOWN[i - 1]) / (DOWN[i] - DOWN[i - 1]); return (list[i - 1] + (list[i] - list[i - 1]) * t) / 1000; }
/** how far a point of the lower leg goes forward (metres) */
export function shinShift(x, y, z) {
  if (Math.abs(x) > 0.085 || y > 0.46) return 0;
  const f = along(WAS_FRONT, y), b = along(WAS_BACK, y), t = clamp((z - b) / (f - b), 0, 1); return (along(BACK, y) - b) * (1 - t) + (along(FRONT, y) - f) * t;
}
// the kneecap, from the thigh's side (the joint is `thigh` down from the hip) and from the shin's
const capShift = (x, y, z, thigh) => clamp((z - 0.01) / 0.03, 0, 1) * (0.0050 * bell(y, thigh - 0.007, 0.024) * bell(x, 0, 0.026) - 0.0036 * bell(y, thigh - 0.060, 0.022) * bell(x, 0, 0.030) - 0.0030 * bell(y, thigh - 0.005, 0.030) * (bell(x, 0.044, 0.014) + bell(x, -0.044, 0.014)));
const knobShift = (x, y, z) => clamp((z - 0.01) / 0.03, 0, 1) * (0.0022 * bell(y, 0.058, 0.018) * bell(x, 0, 0.016) - 0.0026 * bell(y, 0.024, 0.012) * bell(x, 0, 0.024));

/** moves the points of both legs and turns their surface directions with them. Bm: the bones at rest, B: which bone is which */
export function straightLegs(geo, Bm, B, { thigh }) {
  const P = geo.attributes.position, N = geo.attributes.normal, BI = geo.attributes.skinIndex.array, BW = geo.attributes.skinWeight.array, inv = Bm.map((m) => m.clone().invert()), axis = Bm.map((m) => new THREE.Vector3().setFromMatrixColumn(m, 2));
  const p = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3(), e = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3(), J = new THREE.Matrix3(), H = 0.001;
  for (let i = 0; i < P.count; i++) for (let s = 0; s < 2; s++) {
    let wt = 0, ws = 0; for (let a = i * 4; a < i * 4 + 4; a++) { if (BI[a] === B.TH[s]) wt += BW[a] / 255; else if (BI[a] === B.SH[s]) ws += BW[a] / 255; }
    if (ws < 0.01 && wt < 0.5) continue; const on = wt + ws > 0.5, part = wt / Math.max(1e-6, wt + ws);
    const move = (at, out) => {
      q.copy(at).applyMatrix4(inv[B.SH[s]]); let down = ws * shinShift(q.x, q.y, q.z), up = 0;
      if (on) { down += (1 - part) * knobShift(q.x, q.y, q.z); q.copy(at).applyMatrix4(inv[B.TH[s]]); const c = capShift(q.x, q.y, q.z, thigh); up = c * part; down += 0.5 * c * (1 - part); }
      return out.copy(axis[B.SH[s]]).multiplyScalar(down).addScaledVector(axis[B.TH[s]], up);
    };
    p.fromBufferAttribute(P, i); move(p, d); if (d.lengthSq() < 1e-10) continue;
    for (let a = 0; a < 3; a++) { const x = p.getComponent(a); p.setComponent(a, x + H); move(p, e[a]).sub(d).divideScalar(H); p.setComponent(a, x); }
    J.set(1 + e[0].x, e[1].x, e[2].x, e[0].y, 1 + e[1].y, e[2].y, e[0].z, e[1].z, 1 + e[2].z).invert().transpose(); n.fromBufferAttribute(N, i).applyMatrix3(J).normalize(); N.setXYZ(i, n.x, n.y, n.z); P.setXYZ(i, p.x + d.x, p.y + d.y, p.z + d.z);
  }
  P.needsUpdate = N.needsUpdate = true;
}
