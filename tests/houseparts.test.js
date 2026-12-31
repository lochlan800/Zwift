// The houses' real shapes (features.json "q", measured by tools/house_parts.py) and how they are cut out of the outlines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partsOf, Houses } from '../src/world/houses.js';
import { PolygonIndex } from '../src/world/heightfield.js';
import { polyArea, clipHalfB, shapeOf, S_ROOF, S_PLAN, S_CHIM, S_RIDGE } from '../src/world/bldgeo.js';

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

// ---- the houses as they are built: every block with its slates and walls, on level ground without streets
const WAY = { era: 0, old: true, c: 4, side: 4, look: 0, stone: true, rend: false, trim: 0, head: 0, win: 0, pair: false, bay: 0, eaves: 0, roof: 0, pots: 0, hood: 0 };
function build(list) {
  const bIdx = new PolygonIndex(24), blocks = []; let ground = 0; for (const b of list) bIdx.add(b.p, b);
  const H = new Houses({ roadIdx: { query: () => null }, tcIdx: null, bIdx, hf: { sample: () => ground }, level: 0, shops: [], pubs: [] }), body = H.body;
  H.body = function (b, ...rest) {
    const from = new Map([...this.cells.values()].map((c) => [c.G, c.G.n])); body.call(this, b, ...rest); const slates = [], walls = [], tops = [];
    for (const { G } of this.cells.values()) for (let i = from.get(G) || 0; i < G.n; i++) { const kind = G.b[i * 4 + 2], at = { x: G.p[i * 3], y: G.p[i * 3 + 1] - b.b, z: G.p[i * 3 + 2], nx: G.nr[i * 4] / 127, nz: G.nr[i * 4 + 2] / 127 }; if (kind === S_ROOF) slates.push(at); else if (kind === S_PLAN) walls.push(at); else if (kind === S_CHIM || kind === S_RIDGE) tops.push(at); }
    blocks.push({ b, slates, walls, tops });
  };
  for (const b of list) { ground = b.b; H.build(b); } return blocks;
}
let all = null; const everyHouse = () => all || (all = build(measured.map((b) => ({ ...b, _way: WAY }))));
const highest = (l) => l.reduce((m, q) => Math.max(m, q.y), -99);

test('no roof stands up in the air over its own ridge, whatever is built on to the house', () => {
  let n = 0; for (const { b, slates } of everyHouse()) { if (!slates.length) continue; n++; const over = highest(slates) - Math.max(2.4, b.h); assert.ok(over < 0.7, `a ${b.r} roof at ${b.p[0].map((v) => v.toFixed(0))} runs ${over.toFixed(2)} m over its ridge`); }
  assert.ok(n > 5000, String(n));
});

test('a lean-to that is higher than the eaves it leans on ends there, with a wall above them', () => {
  const [main, lean] = build([{ p: [[0, 0], [12, 0], [12, 11], [0, 11]], k: 'house', b: 40, e: 5, h: 8, r: 'gabled', _way: WAY, q: [{ v: [0, 0, 12, 0, 12, 8, 0, 8, 5, 8, 1, 0, 0] }, { v: [0, 8, 12, 8, 12, 11, 0, 11, 3.5, 5.8, 3, 0, 2] }] }]);
  assert.equal(lean.b.r, 'lean'); assert.ok(Math.abs(highest(main.slates) - 8) < 0.3); assert.ok(highest(lean.slates) < 6.05, String(highest(lean.slates))); assert.ok(Math.min(...lean.slates.map((q) => q.z)) > 7.5, 'its slates stay on its own side');
  const strip = lean.walls.filter((q) => Math.abs(q.z - 8) < 0.05 && q.nz < -0.9); assert.ok(strip.length && highest(strip) > 5.7 && Math.min(...strip.map((q) => q.y)) < 4.9, 'the gap above the eaves is closed by a wall');
});

test('two roofs with equally high ridges run into each other, even if the survey says a hand more for one', () => {
  for (const h of [8, 8.2]) {
    const [, wing] = build([{ p: [[0, 0], [12, 0], [12, 8], [9, 8], [9, 13], [4, 13], [4, 8], [0, 8]], k: 'house', b: 40, e: 5, h: 8, r: 'gabled', _way: WAY, q: [{ v: [0, 0, 12, 0, 12, 8, 0, 8, 5, 8, 1, 0, 0] }, { v: [4, 8, 9, 8, 9, 13, 4, 13, 5, h, 1, 1, 0] }] }]);
    assert.ok(Math.min(...wing.slates.map((q) => q.z)) < 5.5, 'its ridge goes on to the other one'); assert.ok(!wing.walls.some((q) => Math.abs(q.z - 8) < 0.05 && q.nz < -0.9), 'no gable between the two'); assert.ok(highest(wing.slates) < 8.2);
  }
});

test('no chimney and no ridge tile hangs in the air beside its house, however askew the end wall is', () => {
  const beside = (p, x, z) => { let c = false, d = 99; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], [bx, bz] = p[i]; if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) c = !c; const l = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)); d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z)); } return c ? 0 : d; };
  let n = 0; for (const { b, tops } of everyHouse()) for (const q of tops) { n++; const d = beside((b._whole || b).p, q.x, q.z); assert.ok(d < 0.5, `${d.toFixed(2)} m beside the house at ${q.x.toFixed(0)},${q.z.toFixed(0)}`); } assert.ok(n > 50000, String(n));
});
