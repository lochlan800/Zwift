// Parts of a made-up world that are still asleep when you arrive: blossom that is not open yet, flowers in bud, lanterns that do not burn. They wake up from
// where the road comes in, as far as `front` metres of road (race/moments.js says how far). Trees, ground and lanterns all ask the same few numbers:
//   uSleep[k]  the middle of the part (x, z), how far it reaches, and how much of it is asleep at all (0: nothing)
//   uWaker[k]  where the waking began (x, z), and how far it has come
import * as THREE from 'three';

export const PARTS = 4;
export const WAKE = { uSleep: { value: Array.from({ length: PARTS }, () => new THREE.Vector4(0, 0, 1, 0)) }, uWaker: { value: Array.from({ length: PARTS }, () => new THREE.Vector4(0, 0, 1e5, 0)) } };
/** float awake(vec2 p): 1 = wide awake, 0 = fast asleep; awakeAt(p, e): the same with a wave front that is e metres deep */
export const WAKE_GLSL = /* glsl */`
uniform vec4 uSleep[${PARTS}]; uniform vec4 uWaker[${PARTS}];
float awakeAt(vec2 p, float e) { float a = 1.0; for (int k = 0; k < ${PARTS}; k++) { if (uSleep[k].w <= 0.0) continue; float in_ = (1.0 - smoothstep(uSleep[k].z * 0.86, uSleep[k].z, distance(p, uSleep[k].xy))) * uSleep[k].w; if (in_ <= 0.0) continue; float d = distance(p, uWaker[k].xy); a = min(a, 1.0 - in_ * smoothstep(uWaker[k].z - e, uWaker[k].z + e, d)); } return a; }
float awake(vec2 p) { return awakeAt(p, 9.0); }
float waking(float a) { return 4.0 * a * (1.0 - a); }   // the edge of the wave: 1 where it is passing just now
`;
/** the same asked by the game itself: how wide awake the place (x, z) is, 0..1 */
export function awakeNow(x, z, e = 9) { let a = 1; for (let k = 0; k < PARTS; k++) { const S = WAKE.uSleep.value[k], W = WAKE.uWaker.value[k]; if (S.w <= 0) continue; const d = Math.hypot(x - S.x, z - S.y); if (d > S.z) continue; const f = Math.hypot(x - W.x, z - W.y), t = Math.min(1, Math.max(0, (f - W.z + e) / (2 * e))), i = Math.min(1, Math.max(0, (d - S.z * 0.86) / (S.z * 0.14))); a = Math.min(a, 1 - (1 - i * i * (3 - 2 * i)) * S.w * t * t * (3 - 2 * t)); } return a; }
/** parts: [{ s, to (metres of road), reach? }]; at(s): a place on the road, { x, z } */
export function createWake(parts, at) {
  const P = parts.map((q) => { const a = at(q.s - 12), b = at(q.to), m = at((q.s + q.to) / 2), x = (a.x + b.x + 2 * m.x) / 4, z = (a.z + b.z + 2 * m.z) / 4; let r = 0; for (let s = q.s - 12; s <= q.to; s += 20) { const p = at(s); r = Math.max(r, Math.hypot(p.x - x, p.z - z)); } return { ...q, a, x, z, r: r + (q.reach ?? 70), front: 1e5, show: 1e5 }; });
  const far = (q, s) => { const p = at(Math.min(q.to + 30, s)); return s >= q.to ? 1e5 : Math.hypot(p.x - q.a.x, p.z - q.a.z); }, put = (q, k) => { WAKE.uWaker.value[k].set(q.a.x, q.a.z, q.show, 0); WAKE.uSleep.value[k].set(q.x, q.z, q.r, q.show < 9e4 ? 1 : 0); };
  const W = {
    parts: P,
    /** everything asleep (a race begins), or everything awake */
    all(asleep) { P.forEach((q, k) => { q.front = asleep ? 0 : 1e5; q.show = asleep ? 0 : 1e5; q.goal = null; put(q, k); }); },
    /** part k is awake as far as the place s of the road; s beyond its end: all of it, and the wave runs on to the edge */
    to(k, s) { const q = P[k]; if (!q) return; q.goal = s >= q.to ? q.r * 2.4 : far(q, s); },
    /** for the film: the wave stands u (0..1) of the way between two distances from where it began */
    show(k, from, to, u) { const q = P[k]; if (!q) return; q.goal = null; q.show = from + (to - from) * u; put(q, k); },
    step(dt) { P.forEach((q, k) => { if (q.goal == null || q.show >= 9e4) return; const run = q.goal > q.r * 2 ? 75 : 30; q.show = Math.max(q.show, Math.min(q.goal, q.show + Math.max(run, (q.goal - q.show) * 2.5) * dt)); if (q.show >= q.r * 2.35) q.show = 1e5; put(q, k); }); },
  };
  W.all(false); return W;
}
