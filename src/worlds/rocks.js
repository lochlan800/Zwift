// The rocks of Turquoise Coast: walls of limestone in layers wherever the land ends high above the water and where the road down from the lighthouse was cut into it, the
// bow of rock that road goes through, and the pillars and the gate of rock that stand in the sea. All of it grown out of a few sums: nothing of it is a copy of a real place.
import { bow, place, skin, stack, walls } from './cliffs.js';
import { STACKS } from './coast.js';
import { clamp, dice } from './lay.js';

export async function createRocks({ G, cfg, Y, rest = async () => {} }) {
  const lite = !!cfg.lite || cfg.tier === 'low', { S, way, coast: C, H, WIDE } = G, t0 = performance.now(); let pieces = 0, faces = 0; const add = ([a, b]) => { pieces += a; faces += b; };
  // ---- where the land ends above the sea: which way is inland, smoothed over some metres
  const shore = (L, closed) => { const N = L.length, at = (i) => L[closed ? ((i % N) + N) % N : clamp(i, 0, N - 1)], dry = (x, z) => H(x, z) > 0.2; return L.map((p, i) => { const a = at(i - 3), b = at(i + 3), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; let s = 0; for (const d of [5, 9, 14]) s += (dry(p[0] + nx * d, p[1] + nz * d) ? 1 : 0) - (dry(p[0] - nx * d, p[1] - nz * d) ? 1 : 0); return { x: p[0], z: p[1], foot: -2.4, nx: s >= 0 ? nx : -nx, nz: s >= 0 ? nz : -nz }; }); };
  { const end = way.at(S.arch0 + 9, 0).x, quay = (p) => p.x > end && p.x < 1254 && p.z > -175 && p.z < -18, parts = [[]]; for (const [i, p] of shore(C.main, false).entries()) { if (!quay(p) && !(C.along[i] > S.wall0 - 5 && C.along[i] < S.wall1 + 1)) parts[parts.length - 1].push(p); else if (parts[parts.length - 1].length) parts.push([]); } let a0 = 0; for (const line of parts) if (line.length > 4) { add(walls({ G, Y, line, far: 400, lite, D: dice(4401), a0 })); a0 += 3000; await rest(); } }   // (not along the quays of the harbour, nor along the promenade)
  {   // the rock of the lighthouse, all round it but for the quay of the fishermen in the channel
    const L = shore(C.rock, true), N = L.length, quay = L.map((p) => { const s = G.alongRoad(p.x, p.z); return G.offRoad(p.x, p.z) < 13 && s > S.mouth + 22 && s < S.slip - 20; }), from = quay.indexOf(true); let i0 = from; while (from >= 0 && quay[i0 % N]) i0++; const line = []; for (let i = i0; i < i0 + N && !quay[i % N]; i++) line.push(L[i % N]);
    add(walls({ G, Y, line: from < 0 ? L : line, closed: from < 0, far: 300, lite, D: dice(4402), a0: 9000 })); await rest();
  }
  // ---- the wall on the other side of the road down, which was cut into the rock
  { const L = []; for (let s = S.down - 30; s < S.mouth + 20; s += 4) { const p = way.at(s, -(WIDE / 2 + 2.0)), r = way.at(s, -(WIDE / 2 + 12)), l = Math.hypot(r.x - p.x, r.z - p.z); L.push({ x: p.x, z: p.z, foot: Math.min(way.at(s, 0).y, H(p.x, p.z), H((p.x * 4 + r.x) / 5, (p.z * 4 + r.z) / 5)) - 1.0, nx: (r.x - p.x) / l, nz: (r.z - p.z) / l }); } add(walls({ G, Y, line: L, sea: false, far: 1e9, lite, D: dice(4403), a0: 20000, lim: -0.5 })); } await rest();
  const put = (rows, near, from, flip = true) => { const g = skin(rows, { flip, loop: true }); faces += g.index.count / 3; Y.put(g, { near, from, name: 'rock' }); }, both = (make, at, close, far) => { for (const simple of lite ? [true] : [false, true]) put(place(make(simple), at), simple ? far : close, simple && !lite ? close : -1e9); };
  const A = way.at(S.arch, 0), arch = { x: A.x, y: A.y, z: A.z, yaw: A.yaw, half: 5.6, high: 8.4 }; both((simple) => bow({ D: dice(4410), half: arch.half, high: arch.high, thick: 5.6, long: 6.0, left: A.y + 4, right: 5, spread: 6.5, lite: simple }), arch, 420, 2600);   // (its outer foot stands in the sea)
  // ---- out in the water: a gate that the waves have made, and the pillars that are left of older ones
  STACKS.forEach(([x, z, r, h, lean], i) => { if (h && !(H(x, z) > 0.2 || G.offRoad(x, z) < r + 9)) both((simple) => stack({ D: dice(4420 + i), r, h, lean, lite: simple }), { x, y: 0, z, yaw: i * 1.7 }, 380, 3000); });
  both((simple) => bow({ D: dice(4431), half: 9.5, high: 17, thick: 7.5, long: 6.5, left: 7, right: 7, spread: 2, spring: 0.45, lite: simple }), { x: -1118, y: 0, z: 786, yaw: 0.9 }, 420, 3000);
  console.info(`rocks: ${pieces} pieces of cliff, ${Math.round(faces / 1000)} thousand faces, ${(performance.now() - t0).toFixed(0)} ms`);
  // the camera stays under the bow as long as it is near it, and may be further off the further away it is
  const sn = Math.sin(arch.yaw), cs = Math.cos(arch.yaw), hall = (p, at) => {
    const rx = at.x - arch.x, rz = at.z - arch.z; if (rx * rx + rz * rz > 2500) return; const dx = p.x - arch.x, dz = p.z - arch.z, a = sn * dx + cs * dz, o = cs * dx - sn * dz, out = Math.max(0, Math.abs(a) - 8); if (out > 26 || Math.abs(o) > 50) return;
    const side = arch.half - 1.3 + out * 1.1, top = arch.y + arch.high - 1.7 + out * 1.1, no = clamp(o, -side, side); p.x += cs * (no - o); p.z -= sn * (no - o); if (p.y > top) p.y = top; };
  return { arch, hall };
}
