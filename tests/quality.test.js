// the ladder that keeps the game smooth on slower laptops and phones (src/render/quality.js), tried on make-believe devices
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.window = { devicePixelRatio: 1.5 };
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { AdaptiveQuality, MAX_QUALITY_LEVEL } = await import('../src/render/quality.js');

const cfg = (more = {}) => ({ tier: 'medium', mobile: false, dprCap: 1.5, shadowFar: 180, treeNear: 200, lod: 0.9, ao: 6, bloom: true, godrays: false, autoQuality: true, ...more });
const device = (c = cfg()) => { let sized = 0; const q = new AdaptiveQuality(null, () => { sized++; }, c, { setMul() {}, setActive() {}, setSharpen() {}, setRanges() {}, setGround() {} }); q.sized = () => sized; return q; };
/** lets a device ride for some seconds. cost(q): how long it works on a picture (ms); screen: how often it can show one (Hz) */
function ride(q, seconds, cost, screen = 60) {
  const v = 1000 / screen; let t = 0, changes = 0, last = q.level, lateSlow = 0; const levels = [];
  while (t < seconds * 1000) { const ms = Math.max(v, cost(q, t / 1000)); t += ms; q.update(ms / 1000); q.applyPending(); q.frame(ms); if (q.level !== last) { changes++; last = q.level; levels.push([Math.round(t / 1000), last]); } if (t > seconds * 750 && ms > 21) lateSlow += ms; }
  return { changes, levels, lateSlow };
}
// what a picture costs: part goes with the number of pixels, part with what is switched on
const work = (whole) => (q) => { const c = q.cur, r = q.current() / q.baseDpr(); return whole * (0.22 + 0.50 * r * r + (0.06 * c.ao + 0.05 * c.ln + 0.06 * c.ar + 0.03 * c.bl) * r * r + 0.08 * c.gr); };

test('a fast device keeps everything', () => { store.clear(); const q = device(), r = ride(q, 120, work(9)); assert.equal(q.level, 0); assert.equal(r.changes, 0); assert.equal(q.current(), 1.5); });

test('a slow device becomes smooth within seconds and then stays put', () => {
  for (const whole of [24, 32, 45]) {
    store.clear(); const q = device(), a = ride(q, 25, work(whole)); assert.ok(work(whole)(q) < 21, `${whole} ms: still ${work(whole)(q).toFixed(1)} ms at step ${q.level}`);
    const b = ride(q, 900, work(whole)); assert.ok(b.changes <= 14, `${whole} ms: ${b.changes} changes in a quarter of an hour`); assert.ok(b.lateSlow < 12000, `slow for ${b.lateSlow} ms`); assert.ok(a.changes <= 6);
  }
});

test('after a slow start everything comes back, on an ordinary 60 Hz screen too', () => { store.clear(); const q = device(), a = ride(q, 6, () => 60); assert.ok(q.level >= 3, 'went down'); ride(q, 200, work(9)); assert.equal(q.level, 0); assert.ok(a.changes < 4); });

test('a screen held at 30 pictures a second does not cost the looks', () => { store.clear(); const q = device(); ride(q, 120, work(9), 30); assert.equal(q.level, 0); assert.ok(q.target > 30); });

test('what works is remembered for the next ride, for the same kind of device only', () => {
  store.clear(); const q = device(); ride(q, 60, work(32)); const l = q.level; assert.ok(l > 0);
  assert.equal(device().level, l); assert.equal(device(cfg({ tier: 'high' })).level, 0); assert.equal(device(cfg({ autoQuality: false })).level, 0);
});

test('never fewer pixels than a phone has points, and only the last steps touch a screen with one pixel to a point', () => {
  const p = device(cfg({ mobile: true })); for (let l = 0; l <= MAX_QUALITY_LEVEL; l++) assert.ok(p.resOf(l) * 1.5 >= 0.999);
  globalThis.window.devicePixelRatio = 1; const d = device(); assert.equal(d.resOf(0), 1); assert.equal(d.resOf(2), 1); assert.ok(d.resOf(MAX_QUALITY_LEVEL) >= 0.75); globalThis.window.devicePixelRatio = 1.5;
});
