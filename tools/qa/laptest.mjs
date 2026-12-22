// Lap test over a grid of test riders (docs/course-pipeline.md 2.5): the game's own physics and corner limits on a
// course's line, for riders of 50 / 75 / 100 kg at 150 / 250 / 350 W. Test-only riders: nothing is assumed about, or
// saved for, a real rider's weight. Reports time, slowest and fastest speed, stalls and corner-limit hits per rider.
//
//   node tools/qa/laptest.mjs --course thornes [--features src/data/features.json] [--json out.json]
//   node tools/qa/laptest.mjs --spec draft/spec.json --features draft/features.json   (a draft course, not yet in src/)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Route, Physics } from '../../src/ride/route.js';
import { ridingLine } from '../../src/ride/smoothline.js';
import { normalize } from '../../src/courses/registry.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const specPath = arg('spec') || (arg('course') && `${ROOT}src/courses/${arg('course')}.json`);
if (!specPath) { console.error('usage: node tools/qa/laptest.mjs (--course <id> | --spec <file>) [--features F] [--json OUT]'); process.exit(2); }
const C = normalize(JSON.parse(readFileSync(specPath, 'utf8'))), id = C.id;
const F = JSON.parse(readFileSync(arg('features', `${ROOT}src/data/features.json`), 'utf8'));
const def = (F.courses && Object.prototype.hasOwnProperty.call(F.courses, C.world.line) && F.courses[C.world.line]) || F[C.world.line];
if (!def) { console.error(`no line "${C.world.line}" in features`); process.exit(2); }
const route = new Route(ridingLine(def, C).ride, { closed: C.topology === 'loop' });   // the smoothed line, as in the game
if (C.surface.cornerMu) route.buildCornerLimits(C.surface.cornerMu);

const BIKE_KG = 9, DT = 0.1, STALL_V = 0.3;   // under 0.3 m/s (about 1 km/h) for 5 s = stopped: a stall
const riders = [];
for (const kg of [50, 75, 100]) for (const W of [150, 250, 350]) {
  const ph = new Physics(); ph.Crr = C.surface.crr; ph.m = kg + BIKE_KG; ph.P = W; ph.minV = 0; ph.v = 2.5;
  let s = 0, t = 0, vmin = Infinity, vmax = 0, tLap = 0, slowT = 0, stalls = 0, capHits = 0, minAt = 0;
  while (s < route.length && t < 4 * 3600) {
    let v = ph.step(DT, route.gradient(s));
    const cap = route.vmax(s); if (v > cap) { v = ph.v = cap; capHits++; }
    s += v * DT; t += DT; if (!tLap && s >= route.lead) tLap = t;   // a start section ridden once is timed on its own
    if (s > 50) { if (v < vmin) { vmin = v; minAt = s; } vmax = Math.max(vmax, v); }
    slowT = v < STALL_V ? slowT + DT : 0;
    if (slowT >= 5) { stalls++; break; }
  }
  riders.push({ kg, W, time: +(t - (route.lead ? tLap : 0)).toFixed(1), ...(route.lead ? { startTime: +tLap.toFixed(1), minOnStart: minAt < route.lead } : {}), minKmh: +(vmin * 3.6).toFixed(1), minAtM: Math.round(minAt < route.lead ? minAt : minAt - route.lead), maxKmh: +(vmax * 3.6).toFixed(1), stalls, capHits, finished: s >= route.length });
}
const fmt = (t) => { t = Math.round(t); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
console.log(`${C.name}: ${(route.lap / 1000).toFixed(2)} km, ${Math.round(route.climb)} m climbing,${route.lead ? ` after a ${Math.round(route.lead)} m start section,` : ''} ${C.topology}${C.surface.cornerMu ? `, corner grip ${C.surface.cornerMu}` : ''}`);
console.log('  rider        time    slowest (where)      fastest  stalls');
for (const r of riders) console.log(`  ${String(r.kg).padStart(3)} kg ${String(r.W).padStart(3)} W  ${fmt(r.time).padStart(6)}  ${String(r.minKmh).padStart(5)} km/h (${String(r.minAtM).padStart(5)} m${r.minOnStart ? ' of the start' : ''})  ${String(r.maxKmh).padStart(5)} km/h  ${r.stalls}`);
// A stall (any rider stopped) fails, and so does a strong rider crawling (350 W under 6 km/h means a data or physics
// fault). A light-power rider going slowly up a real steep hill is just physics: that only warns.
const worst = Math.min(...riders.map((r) => r.minKmh)), stalls = riders.reduce((a, r) => a + r.stalls, 0);
const strong = Math.min(...riders.filter((r) => r.W >= 350).map((r) => r.minKmh));
const verdict = stalls || strong < 6 ? 'FAIL' : worst < 4 ? 'WARN' : 'PASS';
console.log(`  ${verdict}: ${stalls} stall(s); slowest rider ${worst} km/h; slowest 350 W rider ${strong} km/h`);
const out = arg('json');
if (out) writeFileSync(out, JSON.stringify({ course: id, lengthM: route.lap, ...(route.lead ? { leadM: route.lead } : {}), climbM: route.climb, riders, verdict }, null, 1));
process.exit(verdict === 'FAIL' ? 1 : 0);
