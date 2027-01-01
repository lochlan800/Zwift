// What flies on in front of you for a while and wants to be caught. In the valley it is a folded paper crane: it beats its wings faster the closer you come, and when you
// have it, it turns a round above your head and carries you along.
import * as THREE from 'three';
import { Kit } from '../world/kit.js';
import { PAPER, CLOTH, GLOW, material } from '../worlds/things.js';

const WHITE = [0.90, 0.86, 0.80], RED = [0.72, 0.09, 0.07], GOLD = [0.80, 0.50, 0.12];
/** three pieces, its nose along +z, the wings hinged along the body at x = 0 */
export function paperCrane() {
  const B = new Kit(), tri = (K, a, b, c, col, kind = PAPER) => { K.face(a, b, c, c, col, kind); K.face(c, b, a, a, col, kind); };
  // the body: a kite of folded paper, its neck with the beak bent down, and a pointed tail
  const n = [0, 0.10, 0.34], t = [0, 0.10, -0.34], k = [0, -0.20, 0]; for (const s of [-1, 1]) { tri(B, n, [0.10 * s, 0.10, 0], k, WHITE); tri(B, [0.10 * s, 0.10, 0], t, k, s > 0 ? RED : WHITE); tri(B, [0.045 * s, 0.10, 0.28], [0, 0.62, 0.66], [0, 0.02, 0.36], WHITE); tri(B, [0, 0.62, 0.66], [0.016 * s, 0.58, 0.64], [0, 0.46, 0.90], RED); tri(B, [0.045 * s, 0.10, -0.28], [0, 0.66, -0.86], [0, 0.02, -0.34], s > 0 ? GOLD : WHITE); }
  const wing = (s) => { const K = new Kit(), a = [0, 0, 0.30], b = [0, 0, -0.30], e = [0.98 * s, 0.05, -0.16], m = [0.50 * s, 0.03, 0.20]; tri(K, a, m, b, WHITE); tri(K, m, e, b, RED); tri(K, [0.34 * s, 0.012, 0.10], [0.66 * s, 0.040, 0.02], [0.30 * s, 0.012, -0.12], GOLD); return K.done(); };
  return [B.done(), wing(-1), wing(1)];
}
const TAIL = 46, PINK = [[0.95, 0.55, 0.66], [0.98, 0.80, 0.86], [0.92, 0.62, 0.20]];
/** the petals it leaves behind: one thing with a few small faces that are put where the crane has just been. */
function createTail(mat) {
  const K = new Kit(); for (let i = 0; i < TAIL; i++) K.face([0, 0, 1], [0.6, 0, 0], [0, 0, -1], [-0.6, 0, 0], PINK[i % 3], i % 3 === 2 ? GLOW : CLOTH);
  const geo = K.done(), P = geo.attributes.position, home = P.array.slice(), each = home.length / 3 / TAIL, L = Array.from({ length: TAIL }, (_, i) => ({ t: 9, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: i * 2.4, b: i * 1.7, s: 0 })), mesh = new THREE.Mesh(geo, mat), u = new THREE.Vector3(), E = new THREE.Euler(), M = new THREE.Matrix4(); P.setUsage(THREE.DynamicDrawUsage); P.array.fill(0); mesh.frustumCulled = false; mesh.castShadow = false; mesh.name = 'crane-tail'; mesh.visible = false; let next = 0, due = 0;
  return {
    mesh, get on() { return L.some((q) => q.t < q.life); },
    /** much: how many a second; from: where it is now; size */
    step(dt, from, much, size) {
      due += much * dt; while (due >= 1) { due -= 1; const q = L[next]; next = (next + 1) % TAIL; const r = () => Math.random() - 0.5; Object.assign(q, { t: 0, life: 1.3 + 0.9 * Math.random(), x: from.x + r() * 0.5 * size, y: from.y + r() * 0.3 * size, z: from.z + r() * 0.5 * size, vx: r() * 0.9, vy: 0.25 + r() * 0.7, vz: r() * 0.9, s: (0.055 + 0.045 * Math.random()) * size }); }
      let any = false; L.forEach((q, i) => { const o = i * each * 3; if (q.t >= q.life) { if (q.s) { q.s = 0; P.array.fill(0, o, o + each * 3); any = true; } return; } any = true; q.t += dt; q.vy -= 0.75 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const k = q.t / q.life, s = q.s * Math.min(1, k * 9) * Math.min(1, (1 - k) * 3.2); E.set(q.a + q.t * 3.1, q.b + q.t * 2.3, q.t * 1.4); M.makeRotationFromEuler(E); for (let j = 0; j < each; j++) { u.fromArray(home, o + j * 3).multiplyScalar(s).applyMatrix4(M); P.array[o + j * 3] = q.x + u.x; P.array[o + j * 3 + 1] = q.y + u.y; P.array[o + j * 3 + 2] = q.z + u.z; } }); if (any) P.needsUpdate = true; mesh.visible = any;
    },
  };
}
/** at(s, off): a place on the road, { x, y, z, yaw } */
export function createCrane({ scene, at, size = 1.15 }) {
  const mat = material(), g = new THREE.Group(), [body, l, r] = paperCrane().map((geo) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); return m; }); l.position.y = r.position.y = 0.10; g.scale.setScalar(size); g.visible = false; g.name = 'crane'; scene.add(g); const tail = createTail(mat); scene.add(tail.mesh);
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), from = new THREE.Vector3(); let t = 0, beat = 0, mode = '', gone = 0, gap = 27, yaw = 0, fast = 0.4, side = 0, big = 1;
  return {
    group: g, get on() { return g.visible || tail.mesh.visible; },
    /** it comes down out of the trees and flies in front of you */
    come(s) { mode = 'fly'; gap = 27; gone = 0; g.visible = true; const q = at(s + 46, -6); P.set(q.x, q.y + 11, q.z); yaw = q.yaw; t = 0; },
    /** how: 'caught', 'away' or null (nobody has to see how it ends) */
    end(how) { if (!how) { g.visible = false; mode = ''; tail.step(9, P, 0, 1); return; } mode = how; gone = 0; from.copy(P); },
    /** me: { s, x, y, z, yaw }; left: how many metres there are still between you */
    step(dt, me, left) {
      if (!g.visible) { tail.step(dt, P, 0, 1); return; } t += dt; if (left != null) gap += (left - gap) * Math.min(1, dt * 4); fast += ((mode === 'fly' ? 1.15 - Math.min(1, gap / 30) * 0.6 : 1) - fast) * Math.min(1, dt * 2); beat += dt * (7 + 9 * fast);
      if (mode === 'fly') { const far = Math.min(1, gap / 20), q = at(me.s + Math.max(2.5, gap), -1.3 + Math.sin(t * 0.9) * 1.1); Q.set(q.x, q.y + 2.5 + 0.4 * Math.sin(t * 1.7) + far * 1.5, q.z); P.lerp(Q, Math.min(1, dt * (t < 1.6 ? 2.2 : 6))); yaw = q.yaw + Math.cos(t * 0.9) * 0.14; }
      else if (mode === 'caught') { gone += dt; const a = me.yaw + 0.3 + gone * 2.7, R = 1.5 + 0.5 * gone; Q.set(me.x + Math.sin(a) * R, me.y + 2.1 + gone * 0.75, me.z + Math.cos(a) * R); P.lerp(Q, Math.min(1, dt * 9)); yaw = a + Math.PI / 2; if (gone > 4.2) { mode = 'off'; gone = 0; from.copy(P); } }
      else { gone += dt; const q = at(me.s + 60 + gone * 26, mode === 'off' ? 14 : -9); Q.set(q.x, q.y + 9 + gone * 9, q.z); P.lerp(Q, Math.min(1, dt * 1.3)); yaw = Math.atan2(Q.x - P.x, Q.z - P.z); if (gone > 3.4) { g.visible = false; mode = ''; } }
      // far away it is a good deal bigger than life, so that you see it over the rider's shoulder
      big += ((mode === 'fly' ? 1.05 + 0.75 * Math.min(1, gap / 18) : mode === 'caught' ? 0.95 : 1.3) - big) * Math.min(1, dt * 2.5); g.scale.setScalar(size * big); tail.step(dt, P, mode === 'caught' ? 22 : 13, size * big);
      const f = Math.sin(beat), up = 0.30 + 0.62 * f; l.rotation.z = -up; r.rotation.z = up; side += ((mode === 'caught' ? 0.45 : Math.sin(t * 0.9) * 0.16) - side) * Math.min(1, dt * 3); g.position.copy(P); g.position.y += -0.10 * f; g.rotation.set(0, yaw, 0); g.rotateZ(side); g.rotateX(mode === 'fly' ? -0.05 : -0.22);
    },
  };
}
