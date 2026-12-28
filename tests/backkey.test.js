import { test } from 'node:test';
import assert from 'node:assert/strict';

// a browser's history that takes a while to go back, as the real one does
const entries = [{ s: null }]; let at = 0, ears = [], left = 0;
globalThis.history = { get state() { return entries[at].s; }, pushState(s) { entries.length = at + 1; entries.push({ s }); at++; }, go(n) { setTimeout(() => { if (at + n < 0) { left++; return; } at += n; for (const f of ears) f({}); }, 5); } };
globalThis.addEventListener = (w, f) => { if (w === 'popstate') ears.push(f); };
const { opened, closed } = await import('../src/ui/backkey.js'), rest = (ms = 25) => new Promise((r) => setTimeout(r, ms)), back = async () => { history.go(-1); await rest(); };

test('the back button closes what is on top, and leaves the game only when nothing is open', async () => {
  const log = [], a = () => log.push('a'), b = () => log.push('b');
  opened(a); await rest(); opened(b); await rest(); assert.equal(at, 2); await back(); assert.deepEqual(log, ['b']); assert.equal(at, 1); await back(); assert.deepEqual(log, ['b', 'a']); assert.equal(at, 0); await back(); assert.equal(left, 1);
});
test('one thing closing and another opening at once does not lose the step', async () => {
  const log = [], a = () => log.push('a'), b = () => log.push('b');
  opened(a); await rest(); closed(a); opened(b); await rest(); assert.equal(at, 1); await back(); assert.deepEqual(log, ['b']); assert.equal(at, 0);
  // also while the browser is still on its way back
  opened(a); await rest(); closed(a); await rest(1); opened(b); await rest(40); assert.equal(at, 1); await back(); assert.deepEqual(log, ['b', 'b']); assert.equal(at, 0);
});
test('closed by its own button: no step is left behind', async () => {
  const a = () => assert.fail('must not be called'); opened(a); await rest(); assert.equal(at, 1); closed(a); await rest(40); assert.equal(at, 0); const l = left; await back(); assert.equal(left, l + 1);
});
test('back pauses and back again rides on, also when pressed twice in a hurry', async () => {
  let mode = 'ride'; const pause = () => { mode = 'paused'; closed(pause); }, resume = () => { mode = 'ride'; opened(resume, pause); }, l = left; opened(resume, pause); await rest(); assert.equal(at, 2);
  await back(); assert.equal(mode, 'paused'); await back(); assert.equal(mode, 'ride'); assert.equal(at, 2); history.go(-1); history.go(-1); await rest(40); assert.equal(mode, 'ride'); assert.equal(at, 2);
  pause(); await rest(); assert.equal(at, 1); resume(); await rest(); assert.equal(at, 2); closed(pause, resume); await rest(40); assert.equal(at, 0); assert.equal(left, l);
});
test('all closed at once from two deep: straight back to the start', async () => { const a = () => {}, b = () => {}; opened(a, b); await rest(); assert.equal(at, 2); closed(a, b); await rest(40); assert.equal(at, 0); assert.equal(entries.length, 3); });
