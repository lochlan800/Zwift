// The made-up worlds of the levels: every one that is finished is laid out here and walked along from start to finish.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load(url, ctx, next) { return url.endsWith('.json') ? next(url, { ...ctx, importAttributes: { type: 'json' } }) : next(url, ctx); } });
const { WORLDS } = await import('../src/race/levels.js'), { reader, COLS, HALF } = await import('../src/worlds/lay.js');
const courses = fs.readdirSync(new URL('../src/courses/', import.meta.url)).filter((f) => /^level-\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(new URL(`../src/courses/${f}`, import.meta.url), 'utf8'))).filter((c) => !c.picker.hidden || process.env.DRAFTS).sort((a, b) => a.level - b.level);   // (DRAFTS=1: those that are still being built too)

test('the courses of the levels are numbered one after the other', () => { courses.forEach((c, i) => { assert.equal(c.level, i + 1); assert.equal(c.id, `level-${i + 1}`); assert.equal(c.name, WORLDS[i].name); }); });
for (const c of courses) {
  const W = await import(`../src/worlds/${c.world.line}.js`), G = W.land(), F = W.features(G), { S, way } = G, name = `${c.level} ${c.name}`, half = F.roads.find((r) => r._own === undefined && r.w)?.w / 2 || 3.1, at = reader(G.h);
  test(`${name}: as long and as high as it says`, () => {
    let up = 0; for (let s = S.start; s < S.finish; s += 2) up += Math.max(0, way.high(Math.min(S.finish, s + 2)) - way.high(s)); const len = S.finish - S.start, w = WORLDS[c.level - 1];
    assert.ok(Math.abs(len - c.stats.lengthM) < 6, `${len.toFixed(0)} m, not ${c.stats.lengthM}`); assert.ok(Math.abs(up - c.stats.climbM) < 1.6, `${up.toFixed(1)} m up, not ${c.stats.climbM}`); assert.ok(Math.abs(w.km * 1000 - len) < 90, `the ladder says ${w.km} km`); assert.ok(Math.abs(w.up - up) < 1.6, `the ladder says ${w.up} m`);
  });
  test(`${name}: a road one can ride`, () => {
    for (let s = S.start; s < S.finish; s += 5) { const g = (way.high(s + 10) - way.high(s)) / 10; assert.ok(Math.abs(g) < 0.135, `${(g * 100).toFixed(1)} % at ${s.toFixed(0)}`); assert.ok(Math.abs((way.high(s + 4) - 2 * way.high(s + 2) + way.high(s)) / 2) < 0.06, `a step at ${s.toFixed(0)}`); const a = way.at(s, 0), b = way.at(s + 8, 0), turn = Math.acos(Math.min(1, a.tx * b.tx + a.tz * b.tz)); assert.ok(turn < 8 / 13, `a bend of ${(8 / turn).toFixed(0)} m at ${s.toFixed(0)}`); }
    for (let s = 0; s < way.len; s += 10) { const p = way.at(s, 0); assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF - 20, `it leaves the land at ${s}`); }
  });
  test(`${name}: nothing stands on the road, and the land does not come up through it`, () => {
    const cell = new Map(), key = (x, z) => Math.floor(x / 20) * 1000 + Math.floor(z / 20); for (let s = 0; s < way.len; s += 2) { const p = way.at(s, 0), k = key(p.x, p.z); if (!cell.has(k)) cell.set(k, []); cell.get(k).push([p.x, p.z, s]); }
    const near = (x, z) => { let d = 1e9, at_ = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cell.get(key(x + i * 20, z + j * 20)) || []) { const e = Math.hypot(q[0] - x, q[1] - z); if (e < d) { d = e; at_ = q[2]; } } return [d, at_]; };
    for (const t of F.trees) { const [d, s] = near(t[0], t[2]); assert.ok(d > half + 1.1, `a ${t[6]} ${d.toFixed(1)} m from the middle at ${s.toFixed(0)}`); }
    for (const b of F.buildings) for (const p of b.p) { const [d, s] = near(p[0], p[1]); assert.ok(d > half + 0.5, `a building at ${s.toFixed(0)}`); }
    const bridge = (s) => (F.roads.some((r) => r.br && r.p.some((p) => { const a = way.at(s, 0); return Math.hypot(p[0] - a.x, p[2] - a.z) < 14; }))); let bad = 0, worst = ''; for (let s = S.start; s < S.finish; s += 6) { if (bridge(s)) continue; for (const o of [-half + 0.5, 0, half - 0.5]) { const p = way.at(s, o), e = at(p.x, p.z) - way.high(s); if (e > 0.25) { bad++; worst = `${e.toFixed(2)} m of earth at ${s.toFixed(0)}`; } } } assert.equal(bad, 0, worst);
  });
  test(`${name}: something to do all the way, in the order of the road`, () => {
    const st = W.story(G), len = S.finish - S.start, M = st.moments; assert.ok(M.length >= 9); assert.ok(st.film.length >= 2); for (const f of st.film) { assert.ok(f.secs > 2 && f.secs < 9); assert.ok(f.title[0] || f.title[1]); for (const v of [...f.from, ...f.to]) assert.ok(v.length === 3 && v.every(Number.isFinite)); assert.ok(f.from[0][1] > at(f.from[0][0], f.from[0][2]) + 0.5 && f.to[0][1] > at(f.to[0][0], f.to[0][2]) + 0.5, `the film's camera is under the ground: ${f.title[0]}`); }
    let was = 0, busy = 0, free = 0; for (const m of M) { assert.ok(m.s >= was - 1, `${m.kind} at ${m.s} comes before ${was}`); free = Math.max(free, m.s - busy); was = m.s; busy = Math.max(busy, m.to || m.s); if (m.to) assert.ok(m.to > m.s + 60 && m.to <= len + 1, `${m.kind} ends at ${m.to}`); assert.ok(m.s < len); } assert.ok(free < 520, `${free} m with nothing to do`);
    const wake = M.filter((m) => m.kind === 'wake' || m.part !== undefined); for (const m of wake) assert.ok(st.asleep[m.part], `part ${m.part}`); assert.equal(new Set(wake.map((m) => m.part)).size, st.asleep.length); assert.ok(M.some((m) => m.kind === 'crane') && M.some((m) => m.kind === 'sprint') && M.some((m) => m.kind === 'climb')); assert.equal(M[M.length - 1].kind, 'final');
  });
  test(`${name}: the same land every time`, () => { const H = W.land().h; let d = 0; for (let k = 0; k < COLS * COLS; k += 7) if (H[k] !== G.h[k]) d++; assert.equal(d, 0); });
}
