// The other riders as the game uses them: who takes part in a ride, where they are (field.js), how they are drawn (fieldview.js), and the switch that sends them home.
import { CLUB } from './club.js';
import { Field, Lane } from './field.js';
import { roomBeside } from './room.js';
import { createFieldView } from './fieldview.js';

const KEY = 'hb.others';
const wanted = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } };

/** course: its settings; route, back: the lines of the ride there and back (back: or null); roads: all roads and paths; surface(line) -> (s, off): the height of the ground */
export async function createOthers({ scene, cfg, course, route, back, roads, figure, surface, leanFor, seed }) {
  // in the parks the lap is short: two thirds of them are enough there
  const trail = !!course.surface.cornerMu, who = trail ? CLUB.filter((_, i) => i % 3 !== 1) : CLUB, lane = (line) => new Lane(line, roomBeside(line, roads, trail));
  const field = new Field({ there: lane(route), back: back ? () => lane(back) : null, who, crr: course.surface.crr }), view = await createFieldView({ scene, cfg, field, figure, surface, leanFor });
  let on = wanted(), turned = false; const day = () => (seed ? seed : Math.floor(Math.random() * 1e9)), near = [], O = {
    field, view,
    get on() { return on; },
    set on(v) { on = view.on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable */ } },
    /** everybody to the start, another day's order and legs; way: true = the other way round */
    line(way = turned) { turned = way; field.lineUp(day(), way); view.fresh(); return O; },
    /** a moment of the ride. me: see field.js. They ride on even while they are switched off: whoever is switched on again is where they would have been */
    step(dt, me) { field.step(dt, me); },
    /** once a picture. you: where you are; still: a pause */
    draw(dt, camera, you, still) { view.update(dt, camera, you, still); },
    /** who is near you: { x, z, yaw, v } each, for the drivers and for whoever wants to cross the road */
    near(within = 120) { near.length = 0; if (on) for (const v of view.views) if (v.on && !v.r.off && v.r.show > 0.5 && Math.abs(v.r.rel) < within) near.push(v); return near; },
  };
  view.on = on; O.line(false); return O;
}
