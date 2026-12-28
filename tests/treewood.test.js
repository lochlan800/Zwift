import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growTree, trunkSkin, KINDS } from '../src/world/treegen.js';
import { treeWood } from '../src/world/treewood.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('limbs leave the trunk on its skin, start steeper than they go on, and stay in one piece', () => {
  for (const kind of Object.keys(KINDS)) {
    const t = growTree(kind, 3), skin = trunkSkin(t); let joined = 0;
    for (const b of t.tubes) {
      assert.equal(b.pts.length, b.r.length); assert.equal(b.pts.length, b.sun.length); for (let i = 1; i < b.pts.length; i++) assert.ok(dist(b.pts[i], b.pts[i - 1]) < 2.2, `${kind}: a piece of ${dist(b.pts[i], b.pts[i - 1]).toFixed(2)} m`);
      if (b.order !== 1 || !b.join) continue; joined++; const E = b.pts[1], m = skin.mid(E[1]), off = Math.hypot(E[0] - m.x, E[2] - m.z); assert.ok(Math.abs(off - m.r) < 0.22, `${kind}: leaves ${(off - m.r).toFixed(2)} m off the skin`);
      const up = (i) => (b.pts[i + 1][1] - b.pts[i][1]) / dist(b.pts[i + 1], b.pts[i]); if (kind !== 'conifer') assert.ok(up(0) > Math.min(0.2, up(Math.min(4, b.pts.length - 2)) - 0.45), kind);
    }
    assert.ok(joined > t.tubes.filter((b) => b.order === 1).length * 0.7, `${kind}: ${joined} joints`);
  }
});

test('the skin is whole: no holes in the numbers, no stray corners, few enough of them', () => {
  for (const kind of Object.keys(KINDS)) {
    const t = growTree(kind, 2);
    for (const [how, most] of [[[[15, 7, 3], 1, 1, 3], 14000], [[[10, 5, 0], 1, 0.6, 1], 6500], [[[6, 4, 0], 2, 0, 0], 3600], [[[3, 0, 0], 4, 0, 0], 80]]) {
      const w = treeWood(t, ...how); assert.ok(w.idx.length / 3 < most, `${kind} ${w.idx.length / 3} faces`); assert.ok(w.corners < 65536); assert.equal(w.pos.length, w.corners * 3); assert.equal(w.nor.length, w.corners * 4); assert.equal(w.sun.length, w.corners * 4); assert.equal(w.mis.length, w.corners * 4); assert.equal(w.uv.length, w.corners * 2);
      for (const v of w.pos) assert.ok(Number.isFinite(v)); for (const v of w.uv) assert.ok(Number.isFinite(v)); for (const i of w.idx) assert.ok(i >= 0 && i < w.corners);
      let long = 0; for (let f = 0; f < w.idx.length; f += 3) for (let e = 0; e < 3; e++) { const a = w.idx[f + e] * 3, b = w.idx[f + (e + 1) % 3] * 3; long = Math.max(long, Math.hypot(w.pos[a] - w.pos[b], w.pos[a + 1] - w.pos[b + 1], w.pos[a + 2] - w.pos[b + 2])); } assert.ok(long < 7, `${kind}: an edge of ${long.toFixed(1)} m`);
      for (let i = 0; i < w.corners; i++) { const l = Math.hypot(w.nor[i * 4], w.nor[i * 4 + 1], w.nor[i * 4 + 2]); assert.ok(l > 110 && l < 142, `${kind}: a direction of length ${l}`); }
    }
  }
});

test('faces look outwards: the light falls on the outside of trunk and limbs', () => {
  const t = growTree('oak', 1), w = treeWood(t, [15, 7, 3], 1, 1, 3); let good = 0, bad = 0;
  for (let f = 0; f < w.idx.length; f += 3) { const [a, b, c] = [w.idx[f], w.idx[f + 1], w.idx[f + 2]], P = (i) => [w.pos[i * 3], w.pos[i * 3 + 1], w.pos[i * 3 + 2]], A = P(a), B = P(b), C = P(c), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); if (l < 1e-7) continue; const d = (n[0] * w.nor[a * 4] + n[1] * w.nor[a * 4 + 1] + n[2] * w.nor[a * 4 + 2]) / l / 127; if (d > 0) good++; else bad++; }
  assert.ok(bad < good * 0.012, `${bad} of ${good + bad} faces look inwards`);
});
