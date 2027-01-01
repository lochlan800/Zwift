// The other riders as the game uses them: who takes part in a ride, where they are (field.js), how they are drawn (fieldview.js), and the switch that sends them home.
import { CLUB } from './club.js';
import { Field, Lane, bestLap, wattsFor } from './field.js';
import { Physics } from './route.js';
import { roomBeside } from './room.js';
import { createFieldView } from './fieldview.js';

const KEY = 'hb.others';
const wanted = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } };

/** course: its settings; route, back: the lines of the ride there and back (back: or null); roads: all roads and paths; surface(line) -> (s, off): the height of the ground */
export async function createOthers({ scene, cfg, course, route, back, roads, figure, surface, leanFor, seed, rivals = null }) {
  // in the parks the lap is short: two thirds of them are enough there. rivals: { who, kits }, other people than the club, who cannot be sent home (the levels)
  const trail = !!course.surface.cornerMu, who = rivals ? rivals.who : trail ? CLUB.filter((_, i) => i % 3 !== 1) : CLUB, lane = (line) => new Lane(line, roomBeside(line, roads, trail, !!rivals));
  const field = new Field({ there: lane(route), back: back ? () => lane(back) : null, who, crr: course.surface.crr }), view = await createFieldView({ scene, cfg, field, figure, surface, leanFor, ...(rivals ? { who, kits: rivals.kits } : {}) });
  let on = !!rivals || wanted(), turned = false; const day = () => (seed ? seed : Math.floor(Math.random() * 1e9)), near = [], best = [], O = {
    field, view,
    get on() { return on; },
    set on(v) { if (rivals) return; on = view.on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable */ } },
    /** everybody to the start, another day's order and legs; way: true = the other way round */
    line(way = turned) { turned = way; field.lineUp(day(), way); view.fresh(); return O; },
    /** a moment of the ride. me: see field.js; cars: everything that drives. They ride on even while they are switched off: whoever is switched on again is where they would have been */
    step(dt, me, cars) { if (cars && on && dt > 0) watch(cars); field.step(dt, me); },
    /** once a picture. you: where you are; still: a pause */
    draw(dt, camera, you, still) { view.update(dt, camera, you, still); },
    /** everybody's best lap round the course one way or the other, the quickest first: [{ who, time }]. Worked out when somebody first asks, a few of them at a time so that nothing stops for it */
    laps(way = false) {
      const k = way ? 1 : 0; return best[k] || (best[k] = (async () => {
        const lane = field.way(k), all = []; if (!lane) return all; for (const [i, w] of who.entries()) { if (i % 4 === 3) await new Promise((ok) => setTimeout(ok)); const time = bestLap(lane, w, course.surface.crr); if (time < Infinity) all.push({ who: w, time }); } return all.sort((a, b) => a.time - b.time);
      })());
    },
    /** the steady watts somebody of so many kilos (with the bike) needs for a lap in that time, or null */
    watts(way, kg, time) { const lane = field.way(way ? 1 : 0), p = new Physics(); p.m = kg; p.Crr = course.surface.crr; p.h = 1 / 40; return lane ? wattsFor(lane, p, time) : null; },
    /** who is near you: { x, z, tx, tz, v, r } each, for the drivers and for whoever wants to cross the road */
    near(within = 120) { near.length = 0; if (on) for (const v of view.views) if (v.on && !v.r.off && v.r.show > 0.5 && Math.abs(v.r.rel) < within) { v.tx = Math.sin(v.hdg); v.tz = Math.cos(v.hdg); v.v = v.r.body.v; near.push(v); } return near; },
  };
  // What each of them sees of the cars: how far to the right they may go while one is coming, whatever stands or drives in front of them, and how fast they may still ride because of it
  function watch(cars) {
    for (const r of field.riders) { r.slow = Infinity; r.least = -Infinity; r.hit = false; if (r.cars.length) r.cars.length = 0; }
    for (const q of O.near(95)) {
      const r = q.r, v0 = q.v; for (const c of cars) {
        if (!c.on || c.ghostR > 0) continue; const dx = c.x - q.x, dz = c.z - q.z; if (dx > 70 || dx < -70 || dz > 70 || dz < -70) continue;
        const along = dx * q.tx + dz * q.tz, left = dx * q.tz - dz * q.tx, way = c.tx * q.tx + c.tz * q.tz, k = Math.abs(way), side = Math.sqrt(Math.max(0, 1 - k * k)), long = c.len * 0.5 * k + c.hw * side, wide = c.hw * k + c.len * 0.5 * side;
        if (along < -(long + 1.5) || Math.abs(left) > wide + 3) continue; if (Math.abs(along) < long + 0.7 && Math.abs(left) < wide + 0.12) r.hit = true;
        if (way < -0.5) { if (along - long < 5 + (v0 + c.v) * 1.8) r.least = Math.max(r.least, r.o + left + c.hw + 0.62); }                      // coming: their edge, a handlebar and a hand's breadth
        else if (way > 0.5) { if (along - long < 6 + Math.max(0, v0 - c.v) * 3) r.cars.push({ rel: along, o: r.o + left, v: c.v * way, wide: c.hw + 0.52, long: long + 1 }); }
        else { const gap = along - long - 1.4; if (Math.abs(left) < wide + 0.6 && along > 0) r.slow = Math.min(r.slow, Math.max(0, gap) * 0.75); }   // across the road in front of them
      }
    }
  }
  view.on = on; O.line(false); return O;
}
