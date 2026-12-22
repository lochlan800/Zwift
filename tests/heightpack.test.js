import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { packHeights, unpackHeights } from '../src/heightpack.js';

const root = new URL('../src/', import.meta.url);
const areas = [new URL('data/', root), ...readdirSync(new URL('areas/', root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => new URL(`areas/${d.name}/`, root))];

for (const a of areas) {
  test('ground heights survive packing exactly: ' + a.pathname.split('/').slice(-2)[0], () => {
    assert.ok(existsSync(new URL('height.bin', a)));
    const raw = readFileSync(new URL('height.bin', a)), { cols, rows } = JSON.parse(readFileSync(new URL('meta.json', a), 'utf8'));
    assert.equal(raw.length, cols * rows * 2);
    const back = unpackHeights(packHeights(raw, cols), cols);
    assert.ok(Buffer.from(back.buffer).equals(raw));
  });
}

test('packing copes with the extremes', () => {
  const v = new Uint16Array([0, 65535, 0, 65535, 1, 32768, 32767, 65535, 0, 0, 65535, 65535]), b = new Uint8Array(v.buffer);
  assert.deepEqual([...unpackHeights(packHeights(b, 4), 4)], [...v]);
});
