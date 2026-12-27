import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { createFiles } from '../src/files.js';

// a small server whose answers can be made to go wrong; `plan` = what to do with each request for a path, the last entry for all that follow
const raw = { a: Buffer.from('the ground '.repeat(40000)), b: Buffer.from([1, 2, 3, 250]) };
const text = JSON.stringify({ about: 'test', a: gzipSync(raw.a).toString('base64'), b: gzipSync(raw.b).toString('base64') }), size = Buffer.byteLength(text);
async function serve(plan) {
  const asked = {}, s = http.createServer((q, r) => {
    const p = q.url.slice(1), n = asked[p] = (asked[p] || 0) + 1, list = plan[p] || ['ok'], what = list[Math.min(n, list.length) - 1];
    if (what === 'missing') { r.writeHead(404); r.end('<html>not here</html>'); } else if (what === 'page') { r.writeHead(200); r.end('<html>something else</html>'); }
    else if (what === 'other') { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"error":"not here"}'); } else if (what === 'neat') { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(JSON.parse(text), null, 2) + '\n'); }
    else if (what === 'cut') { r.writeHead(200, { 'content-length': size }); r.write(text.slice(0, size >> 1)); setTimeout(() => r.destroy(), 20); } else if (what === 'short') { r.writeHead(200); r.end(text.slice(0, size >> 1)); }
    else { r.writeHead(200, { 'content-type': 'application/json' }); r.end(text); }
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); return { asked, base: () => `http://127.0.0.1:${s.address().port}/page.html`, close: () => { s.closeAllConnections(); s.close(); } };
}
const file = (url) => ({ url, bytes: size });

test('files: comes in one go, unpacks each part, tells how far it is', async () => {
  const s = await serve({}), f = createFiles({ base: s.base, waits: [5, 5] }), seen = [];
  const [m] = await f.get([file('m')], (k) => seen.push(k));
  assert.deepEqual(Object.keys(m), ['a', 'b']); assert.ok(Buffer.from(await m.a()).equals(raw.a)); assert.ok(Buffer.from(await m.b()).equals(raw.b));
  assert.equal(seen[0], 0); assert.equal(seen.at(-1), 1); assert.ok(seen.every((v, i) => !i || v >= seen[i - 1])); assert.equal(s.asked.m, 1); await assert.rejects(async () => m.a()); s.close();
});

test('files: a file cut short, half a file, a wrong page or a missing one is fetched again by itself', async () => {
  for (const plan of [['cut', 'ok'], ['short', 'ok'], ['page', 'missing', 'ok'], ['other', 'ok'], ['neat']]) {   // (a host may write the same JSON out differently: that is fine)
    const s = await serve({ m: plan }), f = createFiles({ base: s.base, waits: [5, 5], askAgain: () => assert.fail('nobody should be asked') });
    const [m] = await f.get([file('m')]); assert.ok(Buffer.from(await m.a()).equals(raw.a)); assert.equal(s.asked.m, plan.length); s.close();
  }
});

test('files: after three tries the player is asked, once for all files, and it carries on from there', async () => {
  const s = await serve({ m: ['missing', 'missing', 'missing', 'ok'], n: ['cut', 'cut', 'cut', 'cut', 'ok'] }); let asked = 0;
  const f = createFiles({ base: s.base, waits: [5, 5], askAgain: () => { asked++; return new Promise((r) => setTimeout(r, 120)); } });
  const got = await f.get([file('m'), file('n'), file('o')]); assert.equal(got.length, 3); for (const g of got) assert.ok(Buffer.from(await g.b()).equals(raw.b));
  assert.equal(asked, 1); assert.deepEqual(s.asked, { m: 4, n: 5, o: 1 }); s.close();
});

test('files: fetching ahead bothers nobody; it is tried afresh once somebody waits for it, and not fetched twice', async () => {
  const s = await serve({ m: ['missing', 'missing', 'missing', 'ok'] }), f = createFiles({ base: s.base, waits: [5, 5], askAgain: () => assert.fail('nobody should be asked') }), m = file('m'), n = file('n');
  f.ahead([m, n]); await new Promise((r) => setTimeout(r, 250)); assert.deepEqual(s.asked, { m: 3, n: 1 });
  const got = await f.get([m, n]); assert.ok(Buffer.from(await got[0].b()).equals(raw.b)); assert.deepEqual(s.asked, { m: 4, n: 1 }); s.close();
});

test('files: data handed over with the page (vite dev) needs no fetching', async () => {
  const f = createFiles({ base: () => 'http://127.0.0.1:1/' }), { about, ...parts } = JSON.parse(text); assert.equal(about, 'test');
  const [m] = await f.get([{ url: 'x', bytes: size, parts }]); assert.ok(Buffer.from(await m.b()).equals(raw.b));
});
