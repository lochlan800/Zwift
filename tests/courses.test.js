// Course registry + per-course stats keying. Run: npm test (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildRegistry, normalize, pickerSub } from '../src/courses/registry.js';
import { summarize } from '../src/ui/stats.js';

const dir = new URL('../src/courses/', import.meta.url);
const specs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
const REG = buildRegistry(specs);

test('the shipped courses keep their storage keys (ghosts already saved must still load)', () => {
  const h = REG.get('horbury'), t = REG.get('thornes');
  assert.equal(h.ghostKey, 'hb.ghost.v1'); assert.equal(h.ghostDoc, 'ghost');
  assert.equal(t.ghostKey, 'hb.ghost.thornes.v4'); assert.equal(t.ghostDoc, 'ghost-thornes-4');
  assert.equal(h.layout, 1); assert.equal(t.layout, 4);
});

test('the picker text matches what the page has always shown', () => {
  assert.equal(pickerSub(REG.get('horbury')), 'Road · 8.8 km');
  assert.equal(pickerSub(REG.get('thornes')), 'Grass · 2.0 km lap');
  assert.equal(pickerSub(REG.get('middleton')), 'Grass · 2.1 km lap');
  assert.equal(pickerSub(REG.get('rothwell')), 'Park paths · 1.8 km lap');
  assert.deepEqual(REG.visible().map((c) => c.id), ['horbury', 'thornes', 'middleton', 'rothwell']);
});

test('per-course behaviour comes from the spec', () => {
  const h = REG.get('horbury'), t = REG.get('thornes');
  assert.equal(h.surface.crr, 0.004); assert.equal(t.surface.crr, 0.022);
  assert.equal(h.surface.cornerMu, null); assert.equal(t.surface.cornerMu, 0.55);
  assert.equal(h.dressing.riderAvoidsTraffic, true); assert.equal(t.dressing.riderAvoidsTraffic, false);
  assert.equal(t.dressing.xcCourse, true); assert.equal(t.hud.lapCounter, true); assert.equal(h.hud.lapCounter, false);
  assert.equal(h.world.line, 'route'); assert.equal(t.world.line, 'xc');
});

test('every shipped course has its world data, with its line in it', () => {
  for (const c of REG.visible()) {
    const at = c.world.bundle === 'wakefield' ? '../src/data/' : `../src/areas/${c.world.bundle}/`;
    const f = JSON.parse(readFileSync(new URL(at + 'features.json', import.meta.url), 'utf8'));
    const line = c.world.line === 'route' ? f.route : (f.courses && f.courses[c.world.line]) || f[c.world.line];
    assert.ok(line, `${c.id}: no line "${c.world.line}" in ${at}`);
    for (const b of ['height.bin', 'landcover.bin', 'meta.json']) assert.ok(readFileSync(new URL(at + b, import.meta.url)).length > 100, c.id + ' ' + b);
  }
});

test('lookups are own-key only', () => {
  for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', null, undefined, 3]) assert.equal(REG.get(k), null);
});

test('a new course gets the default key template; clashes and bad ids are refused', () => {
  const n = normalize({ id: 'pontefract-p2p', name: 'X', topology: 'p2p', layout: 2, laps: 5 });
  assert.equal(n.ghostKey, 'hb.ghost.pontefract-p2p.v2'); assert.equal(n.ghostDoc, 'ghost-pontefract-p2p-2');
  assert.equal(n.laps, 1);   // point-to-point is one go
  assert.throws(() => buildRegistry([...specs, { id: 'horbury' }]), /duplicate/);
  assert.throws(() => buildRegistry([...specs, { id: 'other', storage: { ghostKey: 'hb.ghost.v1', ghostDoc: 'x' } }]), /storage key/);
  for (const id of ['Horbury', '1abc', 'a', 'a b', '../x', 'x'.repeat(40)]) assert.throws(() => normalize({ id }), /bad id/);
});

test('best laps compare only within a course and its current layout; unknown courses are kept, not relabelled', async () => {
  const r = (id, course, layout, bestLap) => ({ id, start: 1, time: 600, dist: 5000, elev: 10, kj: 100, maxV: 10, avgW: 200, laps: 1, bestLap, course, layout });
  const rides = [
    r('a1', 'horbury', 1, 900), r('a2', 'horbury', 1, 880),
    r('b1', 'thornes', 3, 300), r('b2', 'thornes', 4, 373), r('b3', 'thornes', 4, 390),
    r('c1', 'test-p2p', 1, 120),
  ];
  const S = summarize(rides, REG);
  assert.equal(S.R.bestLapBy.horbury.v, 880);
  assert.equal(S.R.bestLapBy.thornes.v, 373);           // the layout-3 lap (300) was on an older line
  assert.equal(S.R.bestLapBy['test-p2p'], undefined);   // not in the registry: no record, but the ride still counts
  assert.equal(S.T.rides, 6);
});
