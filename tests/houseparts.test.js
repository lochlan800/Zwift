// The houses' real shapes (features.json "q", measured by tools/house_parts.py) and how they are cut out of the outlines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partsOf, Houses } from '../src/world/houses.js';
import { PolygonIndex } from '../src/world/heightfield.js';
import { backSlopes, roofAt } from '../src/world/backslope.js';
import { polyArea, clipHalfB, shapeOf, S_ROOF, S_PLAN, S_CHIM, S_RIDGE } from '../src/world/bldgeo.js';

const F = JSON.parse(readFileSync(new URL('../src/data/features.json', import.meta.url))), measured = F.buildings.filter((b) => b.q);
const idx = new PolygonIndex(24); for (const b of F.buildings) if (b.p && b.p.length > 2) idx.add(b.p, b); const turned = backSlopes(F.buildings, idx);   // (as main.js does it)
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

// ---- the houses as they are built: every block with its slates, its walls and the boards, gutters and so on of its roof, on level ground without streets
const WAY = { era: 0, old: true, c: 4, side: 4, look: 0, stone: true, rend: false, trim: 0, head: 0, win: 0, pair: false, bay: 0, eaves: 0, roof: 0, pots: 0, hood: 0 };
function build(list, hill = 0) {   // hill: how much the ground rises a metre
  const bIdx = new PolygonIndex(24), blocks = []; let ground = 0; for (const b of list) bIdx.add(b.p, b);
  const H = new Houses({ roadIdx: { query: () => null }, tcIdx: null, bIdx, hf: { sample: (x) => ground + (hill ? hill * x : 0) }, level: 0, shops: [], pubs: [] }), body = H.body, over = H.roofOver; let was, on;
  H.roofOver = function (...a) { was = new Map([...this.trims.values()].map((J) => [J, J.n])); on = new Map([...this.cells.values()].map((c) => [c.G, c.G.n])); over.apply(this, a); };
  H.body = function (b, ...rest) {
    const from = new Map([...this.cells.values()].map((c) => [c.G, c.G.n])); body.call(this, b, ...rest); const slates = [], walls = [], tops = [], trims = [];
    for (const { G } of this.cells.values()) for (let i = from.get(G) || 0; i < G.n; i++) { const kind = G.b[i * 4 + 2], at = { x: G.p[i * 3], y: G.p[i * 3 + 1] - b.b, z: G.p[i * 3 + 2], nx: G.nr[i * 4] / 127, nz: G.nr[i * 4 + 2] / 127 }; if (kind === S_ROOF) { if (i >= (on.get(G) || 0)) slates.push(at); } else if (kind === S_PLAN) walls.push(at); else if (kind === S_CHIM || kind === S_RIDGE) tops.push(at); }
    for (const J of this.trims.values()) for (let i = was.get(J) || 0; i < J.n; i++) trims.push({ x: J.p[i * 3], y: J.p[i * 3 + 1] - b.b, z: J.p[i * 3 + 2] });
    blocks.push({ b, slates, walls, tops, trims });
  };
  for (const b of list) { ground = b.b; H.build(b); } return blocks;
}
let all = null; const everyHouse = () => all || (all = build(measured.map((b) => ({ ...b, _way: WAY }))));
const beside = (p, x, z) => { let c = false, d = 99; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], [bx, bz] = p[i]; if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) c = !c; const l = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)); d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z)); } return c ? 0 : d; };
const highest = (l) => l.reduce((m, q) => Math.max(m, q.y), -99);

test('no roof stands up in the air over its own ridge, whatever is built on to the house', () => {
  let n = 0; for (const { b, slates } of everyHouse()) { if (!slates.length) continue; n++; const over = highest(slates) - Math.max(2.4, b.h); assert.ok(over < 0.7, `a ${b.r} roof at ${b.p[0].map((v) => v.toFixed(0))} runs ${over.toFixed(2)} m over its ridge`); }
  assert.ok(n > 5000, String(n));
});

test('a lean-to that is higher than the eaves it leans on ends there, with a wall above them', () => {
  const [main, lean] = build([{ p: [[0, 0], [12, 0], [12, 11], [0, 11]], k: 'house', b: 40, e: 5, h: 8, r: 'gabled', _way: WAY, q: [{ v: [0, 0, 12, 0, 12, 8, 0, 8, 5, 8, 1, 0, 0] }, { v: [0, 8, 12, 8, 12, 11, 0, 11, 3.5, 5.8, 3, 0, 2] }] }]);
  assert.equal(lean.b.r, 'lean'); assert.ok(Math.abs(highest(main.slates) - 8) < 0.3); assert.ok(highest(lean.slates) < 6.05, String(highest(lean.slates))); assert.ok(Math.min(...lean.slates.map((q) => q.z)) > 7.5, 'its slates stay on its own side');
  const strip = lean.walls.filter((q) => Math.abs(q.z - 8) < 0.05 && q.nz < -0.9); assert.ok(strip.length && highest(strip) > 5.7 && Math.min(...strip.map((q) => q.y)) < 4.9, 'the gap above the eaves is closed by a wall');
  const joint = main.walls.filter((q) => Math.abs(q.z - 8) < 0.05 && q.nz > 0.9); assert.ok(joint.length && Math.min(...joint.map((q) => q.y)) < 0 && highest(joint) <= 5.01, 'no light through the joint of the two parts');
});

test('two roofs with equally high ridges run into each other, even if the survey says a hand more for one', () => {
  for (const h of [8, 8.2]) {
    const [, wing] = build([{ p: [[0, 0], [12, 0], [12, 8], [9, 8], [9, 13], [4, 13], [4, 8], [0, 8]], k: 'house', b: 40, e: 5, h: 8, r: 'gabled', _way: WAY, q: [{ v: [0, 0, 12, 0, 12, 8, 0, 8, 5, 8, 1, 0, 0] }, { v: [4, 8, 9, 8, 9, 13, 4, 13, 5, h, 1, 1, 0] }] }]);
    assert.ok(Math.min(...wing.slates.map((q) => q.z)) < 5.5, 'its ridge goes on to the other one'); assert.ok(!wing.walls.some((q) => Math.abs(q.z - 8) < 0.05 && q.nz < -0.9 && q.y > 5.05), 'no gable between the two'); assert.ok(highest(wing.slates) < 8.2);
  }
});

test('no chimney and no ridge tile hangs in the air beside its house, however askew the end wall is', () => {
  let n = 0; for (const { b, tops } of everyHouse()) for (const q of tops) { n++; const d = beside((b._whole || b).p, q.x, q.z); assert.ok(d < 0.5, `${d.toFixed(2)} m beside the house at ${q.x.toFixed(0)},${q.z.toFixed(0)}`); } assert.ok(n > 50000, String(n));
});

test('where a roof runs on into the next part of the house, no slates and no boards pass in front of that part\'s walls', () => {
  let n = 0; for (const { b, slates, trims } of everyHouse()) {
    if (!b._parts || b._parts.length < 2) continue; const elsewhere = (q, own) => beside(b.p, q.x, q.z) > own && !b._parts.some((t) => beside(t.p, q.x, q.z) < 0.001), say = (q, what) => `${what} at ${q.x.toFixed(1)},${q.z.toFixed(1)} is ${beside(b.p, q.x, q.z).toFixed(2)} m past its own walls`; n++;
    for (const q of slates) assert.ok(!elsewhere(q, 0.75), say(q, 'a slate')); for (const q of trims) assert.ok(!elsewhere(q, 0.9), say(q, 'a board'));   // (0.85 m: an aerial)
  } assert.ok(n > 2500, String(n));
});

test('eaves over a flat part of the house stay eaves: they end at the wall, and the wall shows below them', () => {
  const [main] = build([{ p: [[0, 0], [10, 0], [10, 12], [0, 12]], k: 'house', b: 40, e: 5, h: 8, r: 'gabled', _way: WAY, q: [{ v: [0, 0, 10, 0, 10, 8, 0, 8, 6.2, 9, 1, 0, 0] }, { v: [0, 8, 10, 8, 10, 12, 0, 12, 5.9, 5.9, 0, 0, 0] }] }]); assert.equal(main.b.r, 'gabled');
  const low = build([{ p: [[0, 0], [10, 0], [10, 12], [0, 12]], k: 'house', b: 40, e: 5, h: 8, r: 'gabled', _way: WAY, q: [{ v: [0, 0, 10, 0, 10, 8, 0, 8, 6.2, 7.4, 1, 0, 0] }, { v: [0, 8, 10, 8, 10, 12, 0, 12, 5.85, 5.85, 0, 0, 0] }] }])[0];
  for (const m of [main, low]) assert.ok(Math.max(...m.slates.map((q) => q.z)) < 8.75, `slates to ${Math.max(...m.slates.map((q) => q.z))}`);
  const strip = low.walls.filter((q) => Math.abs(q.z - 8) < 0.05 && q.nz > 0.9); assert.ok(strip.length && highest(strip) > 6.1 && Math.min(...strip.map((q) => q.y)) < 5.9, 'a flat roof, then a strip of wall, then the eaves');
});

test('no house looks sawn in half: a one-slope roof whose high wall stood free has a ridge now and a short slope behind it', () => {
  assert.ok(turned > 200 && turned < 320, String(turned)); let n = 0, strips = 0;
  for (const b of measured) for (const q of b.q) if (q.behind) {
    n++; const [e, h, kind, across, , rp = 0.5, e0 = e, e1 = e] = q.v.slice(8), D = across ? Math.hypot(q.v[2] - q.v[0], q.v[3] - q.v[1]) : Math.hypot(q.v[6] - q.v[0], q.v[7] - q.v[1]), w = Math.min(rp, 1 - rp) * D; if (kind === 3) { assert.ok(D < 3.2 && h - e > 0.15 * D && h - e < 0.9 * D, `a strip ${e} ${h} over ${D} m`); strips++; continue; } assert.equal(kind, 1); assert.ok(w > 0.95 && w < 2.45, `the slope behind is ${w} m wide`); assert.ok(Math.min(e0, e1) >= e - 0.01 && Math.max(e0, e1) <= h - 0.29, `walls ${e0} ${e1}, ridge ${h}`);
    const mid = [(q.v[0] + q.v[4]) / 2, (q.v[1] + q.v[5]) / 2], y = roofAt(q, ...mid); assert.ok(y > e && y < h + 0.01, `${y}`);
  }
  assert.equal(n, turned); assert.ok(strips > 30, `${strips} strips end under the eaves`); assert.equal(backSlopes(F.buildings, idx), 0, 'and it is done once');
  // a strip in front of a house: its slates end where those of the house begin
  { const b = { p: [[0, 0], [10, 0], [10, 10], [0, 10]], k: 'house', b: 0, q: [{ v: [0, 0, 10, 0, 10, 8, 0, 8, 5, 8, 1, 0, 0] }, { v: [0, 8, 10, 8, 10, 10, 0, 10, 4.6, 6, 3, 0, 2] }] }, i = new PolygonIndex(24); i.add(b.p, b); assert.equal(backSlopes([b], i), 1); const at = (z) => Math.max(...b.q.map((q) => roofAt(q, 5, z) ?? -9)); assert.ok(Math.abs(at(7.99) - at(8.01)) < 0.35, `${at(7.99)} and ${at(8.01)}`); assert.ok(at(9.9) < at(8.1)); }
  // two halves of one roof stay what they are, and so does a shed
  const half = (h2) => { const b = { p: [[0, 0], [10, 0], [10, 8], [0, 8]], k: 'house', b: 0, q: [{ v: [0, 0, 10, 0, 10, 4, 0, 4, 5, 8, 3, 0, 1] }, { v: [0, 4, 10, 4, 10, 8, 0, 8, 5, h2, 3, 0, 2] }] }, i = new PolygonIndex(24); i.add(b.p, b); return backSlopes([b], i); };
  assert.equal(half(8), 0); assert.equal(half(7.8), 0); assert.equal(half(6), 1); const shed = { p: [[0, 0], [3, 0], [3, 2.5], [0, 2.5]], k: 'house', b: 0, q: [{ v: [0, 0, 3, 0, 3, 2.5, 0, 2.5, 2.1, 3, 3, 0, 1] }] }, i = new PolygonIndex(24); i.add(shed.p, shed); assert.equal(backSlopes([shed], i), 0);
});

test('what is built on to a row that goes down a hill in steps goes down with it', () => {
  const row = () => ({ p: [[0, 0], [20, 0], [20, 10], [0, 10]], k: 'terrace', r: 'gabled', b: 0, h: 7.4, e: 5.2, _way: WAY, q: [{ v: [0, 0, 20, 0, 20, 8, 0, 8, 5.2, 7.4, 1, 0, 0] }, { v: [0, 8, 6, 8, 6, 10, 0, 10, 4.4, 5.2, 3, 0, 2] }] });
  const flat = build([row()]), hill = build([row()], 0.08), wing = (B) => B.find((q) => q.b._part && !q.b._part.main), top = (l, y = 0) => highest(l) + y;
  assert.equal(flat.length, 2); assert.ok(hill.length > 3, 'on the hill it stands in steps'); const low = hill.filter((q) => q.b._part.main).sort((p, q) => p.b.p[0][0] - q.b.p[0][0])[0];
  const over = (B, m) => top(wing(B).slates, wing(B).b.b) - (m.b.b + m.b.e); assert.ok(Math.abs(over(flat, flat[0])) < 0.1, `${over(flat, flat[0])}`); assert.ok(over(hill, low) < 0.1, `it stands ${over(hill, low)} m above the eaves beside it`); assert.ok(highest(wing(hill).slates) > 2.3, 'and it is still a room high');
});

test('two slopes back to back are one roof with one ridge, and there is no slit between them', () => {
  // a row of 42 metres as the survey has it: its corners are rounded to ten centimetres
  const b = { p: [[622.5, 200.7], [629.9, 202.4], [639, 161.4], [631.6, 159.7]], k: 'other', r: 'gabled', b: 0, h: 9, e: 6.5, q: [{ v: [635.1, 160.5, 626, 201.5, 622.5, 200.7, 631.6, 159.7, 6.9, 9, 3, 0, 2] }, { v: [639, 161.4, 634, 183.8, 630.1, 183, 635.1, 160.5, 5.7, 9, 3, 0, 1] }, { v: [634, 183.8, 629.9, 202.4, 626, 201.5, 630.1, 183, 4.1, 7.8, 3, 0, 1] }] }, i = new PolygonIndex(24);
  i.add(b.p, b); backSlopes([b], i); const T = partsOf(b, b.p); assert.deepEqual(T.map((t) => t.h), [9, 9, 9]);
  for (let k = 0; k < 40; k++) { const f = (k + 0.5) / 40, x = 635.1 - 9.1 * f, z = 160.5 + 41 * f; for (const d of [0.08, -0.08]) assert.ok(T.some((t) => beside(t.p, x + d * 0.976, z + d * 0.217) === 0), `a gap at ${x.toFixed(1)} ${z.toFixed(1)}`); }
  // and all measured houses together: hardly anything of their outlines is left without a roof
  let all = 0, roofed = 0; for (const h of measured) { const P = partsOf(h, h.p); if (!P) continue; all += Math.abs(polyArea(h.p)); for (const t of P) roofed += Math.abs(polyArea(t.p)); } assert.ok(roofed > 0.992 * all && roofed < 1.001 * all, `${roofed.toFixed(0)} of ${all.toFixed(0)} square metres`);
});
