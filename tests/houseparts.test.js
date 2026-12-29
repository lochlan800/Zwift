// The houses' real shapes (features.json "q", measured by tools/house_parts.py) and how they are cut out of the outlines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partsOf } from '../src/world/houses.js';
import { polyArea, clipHalfB, shapeOf } from '../src/world/bldgeo.js';

const F = JSON.parse(readFileSync(new URL('../src/data/features.json', import.meta.url))), measured = F.buildings.filter((b) => b.q);
const convex = (P) => { const s = Math.sign(polyArea(P)); return P.every((a, i) => { const b = P[(i + 1) % P.length], c = P[(i + 2) % P.length]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * s > -0.02; }); };
const shared = (A, B) => { let p = A; const s = Math.sign(polyArea(B)); for (let i = 0; i < B.length && p.length; i++) { const a = B[i], b = B[(i + 1) % B.length], nx = -(b[1] - a[1]) * s, nz = (b[0] - a[0]) * s; p = clipHalfB(p, nx, nz, a[0] * nx + a[1] * nz); } return p.length > 2 ? Math.abs(polyArea(p)) : 0; };

test('most of the buildings beside the rides are measured', () => { assert.ok(measured.length > 3500, String(measured.length)); });

test('parts of a house fill its outline and hardly lie on top of each other', () => {
  let none = 0, over = 0, few = 0; for (const b of measured) {
    const T = partsOf(b, b.p); if (!T) { none++; continue; } assert.ok(T[0].main, 'the first part is the house itself'); let sum = 0, both = 0; for (const t of T) sum += t.area;
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) both += convex(T[j].p) ? shared(T[i].p, T[j].p) : shared(T[j].p, T[i].p); if (both > 0.6) over++; if (sum - both < 0.85 * Math.abs(polyArea(b.p))) few++;
  }
  assert.ok(none < 30, `without parts: ${none}`); assert.ok(over < 40, `on top of each other: ${over}`); assert.ok(few < 40, `not filled: ${few}`);
});

test('heights are those of buildings, and no lean-to is steeper than a roof can be', () => {
  for (const b of measured) for (const t of partsOf(b, b.p) || []) {
    assert.ok(t.e > 0.8 && t.h >= t.e - 0.01 && t.h < 60, `${t.e} ${t.h}`); assert.ok(['flat', 'gabled', 'hipped', 'lean'].includes(t.r), t.r);
    if (t.r === 'lean') { const u = t.p.map((q) => q[0] * t.lean[0] + q[1] * t.lean[1]), run = Math.max(...u) - Math.min(...u); assert.ok(t.h - t.e < run * 1.0 + 0.6, `lean-to ${t.e} ${t.h} over ${run.toFixed(1)} m`); }
  }
});

test('a roof is highest at its ridge and as high as the walls at its edges', () => {
  const p = [[0, 0], [12, 0], [12, 8], [0, 8]]; for (const r of ['gabled', 'hipped', 'flat']) {
    const g = shapeOf({ p, e: 5, h: r === 'flat' ? 5 : 8, b: 0, r }, p); let top = -1, low = 99; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) { const [u, v] = g.toUV(i, j), y = g.roofH(u, v); top = Math.max(top, y); low = Math.min(low, y); }
    assert.ok(Math.abs(top - (r === 'flat' ? 5 : 8)) < 0.35, `${r} top ${top}`); assert.ok(low > 4.4 && low < 5.2, `${r} low ${low}`);
  }
});
