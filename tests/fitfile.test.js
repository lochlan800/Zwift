// A ride as a file for Strava and the others (src/ride/fitfile.js), read back here with a small reader of its own. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Tape, read, MEASURED, GAME, FROM_SPEED } from '../src/ride/tape.js';
import { fitFile, fitName, earth, crc, own, GRID } from '../src/ride/fitfile.js';

const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b} (within ${tol})`), START = Date.UTC(2026, 11, 31, 18, 30, 0), EPOCH = 631065600;
function ride(secs, how, info = {}, breaks = []) {
  const T = new Tape({ id: 'test', course: 'horbury', layout: 1, start: START, lap: 0, lead: 0, closed: true, streets: [], climbs: [], ...info }); let d = 0, wall = START;
  const now = (t) => ({ w: 0, y: 40 + t / 50, x: d, z: -d / 2, g: 0, hr: null, cad: null, src: MEASURED, d, ...how(t) }); T.add(0, now(0), wall);
  for (let t = 0.5; t <= secs; t += 0.5) { const s = how(t); d += (s.v ?? 8) * 0.5; for (const [at, still] of breaks) if (t - 0.5 === at) { wall += still * 1000; T.add(at, now(at), wall); } wall += 500; T.add(t, now(t), wall); if (s.lap) T.lap(t, s.lap, d); }
  return read(structuredClone(T.pack()));
}
// the messages in a file: [{ no, f: { number: value } }], and whether the two sums at the ends are right
function open(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), size = v.getUint32(4, true), kinds = {}, out = []; assert.equal(v.getUint8(0), 14); assert.equal(String.fromCharCode(...b.slice(8, 12)), '.FIT'); assert.equal(b.length, 14 + size + 2);
  assert.equal(v.getUint16(12, true), crc(b, 0, 12)); assert.equal(v.getUint16(b.length - 2, true), crc(b, 0, b.length - 2)); assert.equal(crc(b), 0, 'the sum over everything is nought');
  for (let n = 14; n < 14 + size;) {
    const h = v.getUint8(n++), id = h & 15;
    if (h & 0x40) { n += 2; const no = v.getUint16(n, true), k = v.getUint8(n + 2), f = []; n += 3; for (let i = 0; i < k; i++, n += 3) f.push([v.getUint8(n), v.getUint8(n + 1), v.getUint8(n + 2)]); kinds[id] = { no, f }; continue; }
    const f = {}; for (const [q, len, base] of kinds[id].f) { const g = { 0x00: ['getUint8', 0xff], 0x02: ['getUint8', 0xff], 0x83: ['getInt16', 0x7fff], 0x84: ['getUint16', 0xffff], 0x85: ['getInt32', 0x7fffffff], 0x86: ['getUint32', 0xffffffff], 0x8c: ['getUint32', 0] }[base]; if (base === 7) f[q] = String.fromCharCode(...b.slice(n, n + len)).replace(/\0.*/, ''); else { const x = v[g[0]](n, true); f[q] = x === g[1] ? null : x; } n += len; }
    out.push({ no: kinds[id].no, f });
  }
  return { all: out, of: (no) => out.filter((m) => m.no === no).map((m) => m.f) };
}

test('places: the survey grid to latitude and longitude, within half a metre of the exact grid', () => {
  for (const [E, N, la, lo] of [[429500, 418400, 53.6612770, -1.5550658], [432500, 419500, 53.6709868, -1.5095540], [429700, 428700, 53.7538399, -1.5510562], [435000, 428200, 53.7490188, -1.4707367]]) { const [a, b] = earth(E, N); near((a - la) * 111320, 0, 0.5, 'north'); near((b - lo) * 111320 * Math.cos(la * Math.PI / 180), 0, 0.5, 'east'); }
  const areas = [['wakefield', '../src/data/meta.json'], ...readdirSync(new URL('../src/areas', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).map((a) => [a, `../src/areas/${a}/meta.json`])];
  for (const [a, f] of areas) { const m = JSON.parse(readFileSync(new URL(f, import.meta.url))); assert.deepEqual(GRID[a], [m.E0, m.N0], a); }
});

test('a whole ride: seconds, metres, power, heart, laps and a break', () => {
  const T = ride(600, (t) => ({ w: 200 + (t > 300 ? 50 : 0), v: 8, hr: 120 + Math.floor(t / 20), cad: 88, ...(t === 250 ? { lap: 250 } : t === 500 ? { lap: 250 } : {}) }), {}, [[100, 45]]), b = fitFile(T, { grid: GRID.wakefield, kcal: 135, zone: 60 }), F = open(b), S = F.of(18)[0], R = F.of(20), L = F.of(19), A = F.of(34)[0];
  const id = F.of(0)[0]; assert.equal(F.all[0].no, 0); assert.equal(id[0], 4); assert.equal(id[1], 255); assert.equal(id[4], START / 1000 - EPOCH); assert.equal(id[8], 'Horbury Ride');
  assert.equal(S[5], 2); assert.equal(S[6], 58); assert.equal(S[2], START / 1000 - EPOCH); assert.equal(S[8], 600000); near(S[7], 645000, 1000, 'with the break'); near(S[9] / 100, 4800, 1, 'metres'); near(S[20], 225, 1, 'watts'); near(S[21], 250, 0); near(S[14], 8000, 5); near(S[16], 134, 2); assert.equal(S[17], 150); assert.equal(S[18], 88); assert.equal(S[11], 135); near(S[48], 135000, 100, 'joules'); near(S[22], 12, 1, 'climbing');
  assert.equal(R.length, 601); for (let i = 1; i < R.length; i++) { assert.ok(R[i][253] > R[i - 1][253], 'later'); assert.ok(R[i][5] >= R[i - 1][5], 'further'); } assert.equal(R[0][5], 0); assert.equal(R[600][5], S[9]); assert.equal(R[600][253], S[253]);
  const k = R.findIndex((r, i) => i && r[253] - R[i - 1][253] > 1); assert.equal(k, 101); near(R[k][253] - R[k - 1][253], 46, 1); assert.deepEqual(F.of(21).map((e) => e[1]), [0, 4, 0, 4]);
  const at = earth(429500 + T.x[599], 418400 - T.z[599]); near(R[600][0] * 180 / 2 ** 31, at[0], 1e-6); near(R[600][1] * 180 / 2 ** 31, at[1], 1e-6); near(R[600][2] / 5 - 500, T.y[599], 0.11, 'height');
  assert.equal(L.length, 3); assert.deepEqual(L.map((l) => l[8]), [250000, 250000, 100000]); assert.equal(S[26], 3); near(L.reduce((s, l) => s + l[9], 0), S[9], 3); assert.equal(L.reduce((s, l) => s + l[7], 0), S[7]); assert.deepEqual(L.map((l) => l[254]), [0, 1, 2]);
  assert.equal(A[1], 1); assert.equal(A[5] - A[253], 3600); assert.equal(F.all[F.all.length - 1].no, 34);
});

test('no strap and no cadence: those are not in the file at all', () => { const F = open(fitFile(ride(90, () => ({ w: 150, src: FROM_SPEED })), { grid: GRID.rothwell })), r = F.of(20)[5]; assert.ok(!(3 in r) && !(4 in r)); assert.equal(F.of(18)[0][16], null); assert.equal(r[7], 150); });

test('what the game’s own rider rode is left out', () => {
  const T = ride(300, (t) => ({ w: t > 100 && t <= 200 ? 180 : 220, src: t > 100 && t <= 200 ? MEASURED : GAME })), F = open(fitFile(T, { grid: GRID.middleton })), S = F.of(18)[0], R = F.of(20);
  near(own(T), 100, 1); near(S[8], 100000, 1000); near(S[9] / 100, 800, 9); near(R.length, 101, 1); near(S[20], 180, 1); assert.equal(R[0][5], 0); near(R[0][253], START / 1000 - EPOCH + 100, 1); assert.equal(F.of(19).length, 1);
  assert.throws(() => fitFile(ride(60, () => ({ w: 200, src: GAME })), { grid: GRID.middleton }));
  // the legs of the game's rider are not the rider's own either
  const U = ride(300, (t) => ({ w: 200, cad: t > 100 && t <= 200 ? 95 : 70, src: t > 100 && t <= 200 ? MEASURED : GAME })), G = open(fitFile(U, { grid: GRID.middleton })); assert.deepEqual([G.of(18)[0][18], G.of(18)[0][19]], [95, 95]); assert.ok(G.of(20).slice(1).every((r) => r[4] === 95));
  const V = ride(300, (t) => ({ w: 200, cad: t > 100 && t <= 200 ? null : 70, src: t > 100 && t <= 200 ? MEASURED : GAME })), H = open(fitFile(V, { grid: GRID.middleton })); assert.equal(H.of(18)[0][18], null); assert.ok(H.of(20).every((r) => !(4 in r)));
});

test('a road that is made up is no place on earth: the file has no places, and says it was ridden indoors', () => {
  const T = ride(200, (t) => ({ w: 180, hr: 140, cad: 85, y: 200 + t / 10 })), F = open(fitFile(T, { grid: null, kcal: 40 })), R = F.of(20), S = F.of(18)[0], L = F.of(19)[0];
  assert.equal(R.length, 201); assert.ok(R.every((r) => !(0 in r) && !(1 in r)), 'no places'); near(R[200][2] / 5 - 500, T.y[199], 0.11, 'height'); assert.equal(R[100][3], 140); assert.equal(R[100][7], 180);
  assert.equal(S[3], null); assert.equal(S[4], null); assert.equal(L[3], null); assert.equal(L[6], null); assert.deepEqual([S[5], S[6], L[39]], [2, 6, 6]); near(S[9] / 100, 1600, 1);
});

test('its name', () => { assert.match(fitName('Horbury Loop', new Date(2026, 11, 31, 18, 5).getTime()), /^Horbury-Loop-2026-12-31-1805\.fit$/); assert.match(fitName('  é/..\\', 0), /^Ride-\d{4}-\d\d-\d\d-\d{4}\.fit$/); });
