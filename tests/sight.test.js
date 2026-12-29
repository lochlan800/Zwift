// What the trackside camera can see (ride/sight.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sight } from '../src/ride/sight.js';
import { SegmentIndex } from '../src/world/heightfield.js';

const hf = { sample: () => 0 }, bi = { find: (x, z, m = 0) => (Math.abs(x - 40) < 5 + m && Math.abs(z) < 5 + m ? { b: 0, h: 8 } : null) };
const trees = { list: [], each(x0, z0, x1, z1, cb) { for (const t of this.list) if (t[0] >= x0 && t[0] <= x1 && t[1] >= z0 && t[1] <= z1) cb(...t); } };
const world = (things = [], people = [], T = []) => { const I = new SegmentIndex(16); for (const [ax, az, bx, bz, h, dot] of things) I.add(ax, 0, az, bx, 0, bz, dot ? 1.7 : 0.5, { h, dot }); trees.list = T; const S = new Sight({ hf, bi, trees, track: { sIdx: I, folk: (x0, z0, x1, z1, cb) => people.forEach((p) => cb(...p)) } }); S.gather(-60, -60, 60, 60); return S; };
const open = (S) => S.clear(0, 1.5, 0, 0, 1, 30);   // from a camera at (0, 0) to a rider at (0, 30)

test('nothing in the way: free sight', () => { assert.equal(open(world()), true); assert.equal(world().free(0, 1.5, 0), true); });
test('a hedge, a trunk, a bush, a lamp post, a person hide the rider; beside the line they do not', () => {
  assert.equal(open(world([[-5, 12, 5, 12, 1.6]])), false, 'hedge'); assert.equal(open(world([[-5, 12, 5, 12, 0.6]])), true, 'a low wall does not');
  assert.equal(open(world([], [], [[0, 15, 14, 4]])), false, 'trunk'); assert.equal(open(world([], [], [[3, 15, 14, 1]])), true, 'a trunk 3 m beside it does not');
  assert.equal(open(world([], [], [[0.8, 15, 3, 2]])), false, 'bush'); assert.equal(open(world([[0.1, 10, 0.1, 10, 7, 1]])), false, 'lamp post'); assert.equal(open(world([[1, 10, 1, 10, 7, 1]])), true, 'a lamp post 1 m beside it does not');
  assert.equal(open(world([], [[0, 9]])), false, 'person'); assert.equal(open(world([], [[1.4, 9]])), true, 'person beside it');
});
test('houses and hills hide the rider', () => { const S = world(); assert.equal(S.clear(30, 1.5, 0, 50, 1, 0), false); assert.equal(S.clear(30, 12, 0, 50, 11, 0), true, 'over the roof'); const H = new Sight({ hf: { sample: (x, z) => (z > 10 && z < 14 ? 3 : 0) }, bi, trees }); trees.list = []; H.gather(-60, -60, 60, 60); assert.equal(open(H), false); });
test('no camera inside a house, a crown, against a lamp post or among people', () => {
  assert.equal(world().free(36, 1.5, 0), false); assert.equal(world([[1, 1, 1, 1, 7, 1]]).free(0, 1.5, 0), false); assert.equal(world([[4, 4, 4, 4, 7, 1]]).free(0, 1.5, 0), true); assert.equal(world([], [[1, 0]]).free(0, 1.5, 0), false); assert.equal(world([], [[1, 0]]).free(0, 5.2, 0), true, 'over their heads'); assert.equal(world([], [], [[1, 1, 10, 4]]).free(0, 6, 0), false, 'crown');
});
test('the index gives every segment of a box once', () => { const I = new SegmentIndex(16); for (let i = 0; i < 40; i++) I.add(i * 3, 0, 5, i * 3 + 30, 0, 5, 1, { i }); const got = []; I.each(10, 0, 50, 10, (s) => got.push(s.ref.i)); assert.deepEqual(got.sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i).filter((i) => i * 3 >= 10 && i * 3 <= 50)); });
