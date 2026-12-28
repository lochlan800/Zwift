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
  const v = 1000 / screen; let t = 0, changes = 0, last = q.level, lateSlow = 0, seed = 3; const levels = [], rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (t < seconds * 1000) { const ms = Math.max(v, cost(q, t / 1000) * (0.95 + 0.1 * rnd())); t += ms; q.update(ms / 1000); q.applyPending(); q.frame(ms); if (q.level !== last) { changes++; last = q.level; levels.push([Math.round(t / 1000), last]); } if (t > seconds * 750 && ms > 22) lateSlow += ms; }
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

// a screen that can only show a picture at its own beat: what is not ready in time is shown one beat later. cost: ms for a picture; returns the share of the pictures that came late in the last quarter
function beat(q, seconds, cost, { screen = 60, rough = 0.06, hiccup = 0 } = {}) {
  const v = 1000 / screen; let t = 0, debt = 0, seed = 7, late = 0, n = 0, changes = 0, last = q.level; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (t < seconds * 1000) {
    debt = Math.max(-0.3 * v, debt + cost(q, t / 1000) * (1 + rough * (rnd() * 2 - 1)) - v); let ms = v; while (debt > 0) { ms += v; debt -= v; } if (hiccup && rnd() < hiccup) ms += v;
    t += ms; q.update(ms / 1000); q.applyPending(); q.frame(ms); if (q.level !== last) { changes++; last = q.level; } if (t > seconds * 750) { n++; if (ms > v * 1.5 && ms > 20) late++; }
  }
  return { late: late / n, changes };
}

test('an uneven pace is noticed although the average is fine: every sixth picture late becomes none', () => {
  for (const whole of [19.4, 21, 27]) { store.clear(); const q = device(), a = beat(q, 60, work(whole)); assert.ok(a.late < 0.03, `${whole} ms: ${(a.late * 100).toFixed(1)} % of the pictures late at step ${q.level}`); assert.ok(q.look > 0); }
  store.clear(); const q = device(), a = beat(q, 900, work(24)); assert.ok(a.late < 0.03, `${(a.late * 100).toFixed(1)} % late`); assert.ok(a.changes < 24, `${a.changes} changes`);
});

test('a picture missed now and then is no reason to take anything away', () => {
  store.clear(); const q = device(), r = beat(q, 300, work(9), { hiccup: 1 / 45 }); assert.equal(q.level, 0); assert.equal(r.changes, 0);
  store.clear(); const p = device(); beat(p, 600, work(9), { hiccup: 1 / 25 }); assert.ok(p.look <= 1, `picture at step ${p.look}`);   // (another program that gets in the way all the time)
});

test('where fewer pixels bring nothing the picture gets them back, and only the distances go down', () => {
  const far = (whole) => (q) => { const c = q.cur; return whole * (0.30 + 0.30 * c.dt + 0.15 * c.sh + 0.15 * c.pr + 0.10 * c.gr); };   // (all of it goes with how much there is to draw)
  store.clear(); const q = device(), a = beat(q, 120, far(22)); assert.ok(a.late < 0.04, `${(a.late * 100).toFixed(1)} % late at step ${q.level}`); assert.ok(q.level >= 2, `step ${q.level}`); assert.ok(q.look <= 1, `picture at step ${q.look}, distances at ${q.level}`);
  store.clear(); const p = device(); beat(p, 120, () => 23); assert.equal(p.look, 0); assert.equal(p.level, 0);   // (something else on the computer is in the way)
});

test('a screen with 48, 50 or 75 beats a second is no slow device', () => { for (const screen of [48, 50, 75, 144]) { store.clear(); const q = device(), r = beat(q, 90, work(9), { screen }); assert.equal(q.level, 0, `${screen} Hz`); assert.equal(r.changes, 0); } });

test('what works is remembered for the next ride, for the same kind of device only', () => {
  store.clear(); const q = device(); ride(q, 60, work(32)); const l = q.look, d = q.level; assert.ok(l > 0);
  assert.equal(device().look, l); assert.equal(device().level, d); assert.equal(device(cfg({ tier: 'high' })).level, 0); assert.equal(device(cfg({ autoQuality: false })).level, 0);
});

test('never fewer pixels than a phone has points, and only the last steps touch a screen with one pixel to a point', () => {
  const p = device(cfg({ mobile: true })); for (let l = 0; l <= MAX_QUALITY_LEVEL; l++) assert.ok(p.resOf(l) * 1.5 >= 0.999);
  globalThis.window.devicePixelRatio = 1; const d = device(); assert.equal(d.resOf(0), 1); assert.equal(d.resOf(2), 1); assert.ok(d.resOf(MAX_QUALITY_LEVEL) >= 0.75); globalThis.window.devicePixelRatio = 1.5;
});

test('a very slow device never gets the full picture back, and the light way is kept for its next start', () => {
  store.clear(); let told = 0; const q = device(); q.hooks.tooMuch = () => { told++; }; const heavy = work(230); let i = 0;
  ride(q, 40, (x) => heavy(x) * (++i % 50 < 25 ? 1 : 1.5)); assert.equal(q.look, MAX_QUALITY_LEVEL); assert.equal(q.level, MAX_QUALITY_LEVEL);   // (six pictures a second, now less, now more to draw)
  assert.equal(told, 1); assert.equal(JSON.parse(store.get('hb.fit')).way, 'lite');
});

test('the light way has a ladder and a memory of its own', () => {
  store.clear(); const q = device(cfg({ tier: 'low', lite: true, way: 'lite', ao: 0, bloom: false, shadowFar: 64, treeNear: 60, lod: 0.5 })); ride(q, 60, work(34)); assert.ok(q.look > 0); const l = q.look;
  assert.equal(JSON.parse(store.get('hb.lite')).l, l); assert.equal(store.get('hb.steps'), undefined); assert.equal(device(cfg({ taa: true })).look, 2);   // (nothing known of the full way: a small chip starts a little lower)
  for (let k = 0; k <= MAX_QUALITY_LEVEL; k++) assert.ok(q.resOf(k) * 1.5 >= 0.719);
  let set = null; q.hooks.setRanges = (...a) => { set = a; }; q.set(6, 6); assert.equal(q.cur.gr, q.steps[6].grass); assert.ok(set[0] < 64);
});
