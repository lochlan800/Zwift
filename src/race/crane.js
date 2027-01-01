// What flies on in front of you for a while and wants to be caught. In the valley it is a folded paper crane: it beats its wings faster the closer you come, and when you
// have it, it turns a round above your head and carries you along.
import * as THREE from 'three';
import { Kit } from '../world/kit.js';
import { PAPER, CLOTH, material } from '../worlds/things.js';

const WHITE = [0.90, 0.86, 0.80], RED = [0.72, 0.09, 0.07], GOLD = [0.80, 0.50, 0.12];
/** three pieces, its nose along +z, the wings hinged along the body at x = 0 */
export function paperCrane() {
  const B = new Kit(), tri = (K, a, b, c, col, kind = PAPER) => { K.face(a, b, c, c, col, kind); K.face(c, b, a, a, col, kind); };
  // the body: a kite of folded paper, its neck with the beak bent down, and a pointed tail
  const n = [0, 0.10, 0.34], t = [0, 0.10, -0.34], k = [0, -0.20, 0]; for (const s of [-1, 1]) { tri(B, n, [0.10 * s, 0.10, 0], k, WHITE); tri(B, [0.10 * s, 0.10, 0], t, k, s > 0 ? RED : WHITE); tri(B, [0.045 * s, 0.10, 0.28], [0, 0.62, 0.66], [0, 0.02, 0.36], WHITE); tri(B, [0, 0.62, 0.66], [0.016 * s, 0.58, 0.64], [0, 0.46, 0.90], RED); tri(B, [0.045 * s, 0.10, -0.28], [0, 0.66, -0.86], [0, 0.02, -0.34], s > 0 ? GOLD : WHITE); }
  const wing = (s) => { const K = new Kit(), a = [0, 0, 0.30], b = [0, 0, -0.30], e = [0.98 * s, 0.05, -0.16], m = [0.50 * s, 0.03, 0.20]; tri(K, a, m, b, WHITE); tri(K, m, e, b, RED); tri(K, [0.34 * s, 0.012, 0.10], [0.66 * s, 0.040, 0.02], [0.30 * s, 0.012, -0.12], GOLD); return K.done(); };
  return [B.done(), wing(-1), wing(1)];
}
/** at(s, off): a place on the road, { x, y, z, yaw } */
export function createCrane({ scene, at, size = 0.95 }) {
  const mat = material(), g = new THREE.Group(), [body, l, r] = paperCrane().map((geo) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); return m; }); l.position.y = r.position.y = 0.10; g.scale.setScalar(size); g.visible = false; g.name = 'crane'; scene.add(g);
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), from = new THREE.Vector3(); let t = 0, beat = 0, mode = '', gone = 0, gap = 27, yaw = 0, fast = 0.4, side = 0;
  return {
    group: g, get on() { return g.visible; },
    /** it comes down out of the trees and flies in front of you */
    come(s) { mode = 'fly'; gap = 27; gone = 0; g.visible = true; const q = at(s + 46, -6); P.set(q.x, q.y + 11, q.z); yaw = q.yaw; t = 0; },
    /** how: 'caught', 'away' or null (nobody has to see how it ends) */
    end(how) { if (!how) { g.visible = false; mode = ''; return; } mode = how; gone = 0; from.copy(P); },
    /** me: { s, x, y, z, yaw }; left: how many metres there are still between you */
    step(dt, me, left) {
      if (!g.visible) return; t += dt; if (left != null) gap += (left - gap) * Math.min(1, dt * 4); fast += ((mode === 'fly' ? 1.15 - Math.min(1, gap / 30) * 0.6 : 1) - fast) * Math.min(1, dt * 2); beat += dt * (7 + 9 * fast);
      if (mode === 'fly') { const q = at(me.s + Math.max(2.5, gap), 0.2 + Math.sin(t * 0.9) * 0.9); Q.set(q.x, q.y + 1.75 + 0.45 * Math.sin(t * 1.7) + Math.min(1, gap / 20) * 0.5, q.z); P.lerp(Q, Math.min(1, dt * (t < 1.6 ? 2.2 : 6))); yaw = q.yaw + Math.cos(t * 0.9) * 0.14; }
      else if (mode === 'caught') { gone += dt; const a = me.yaw + 0.3 + gone * 2.7, R = 1.5 + 0.5 * gone; Q.set(me.x + Math.sin(a) * R, me.y + 2.1 + gone * 0.75, me.z + Math.cos(a) * R); P.lerp(Q, Math.min(1, dt * 9)); yaw = a + Math.PI / 2; if (gone > 4.2) { mode = 'off'; gone = 0; from.copy(P); } }
      else { gone += dt; const q = at(me.s + 60 + gone * 26, mode === 'off' ? 14 : -9); Q.set(q.x, q.y + 9 + gone * 9, q.z); P.lerp(Q, Math.min(1, dt * 1.3)); yaw = Math.atan2(Q.x - P.x, Q.z - P.z); if (gone > 3.4) { g.visible = false; mode = ''; } }
      const f = Math.sin(beat), up = 0.30 + 0.62 * f; l.rotation.z = -up; r.rotation.z = up; side += ((mode === 'caught' ? 0.45 : Math.sin(t * 0.9) * 0.16) - side) * Math.min(1, dt * 3); g.position.copy(P); g.position.y += -0.10 * f; g.rotation.set(0, yaw, 0); g.rotateZ(side); g.rotateX(mode === 'fly' ? -0.05 : -0.22);
    },
  };
}
