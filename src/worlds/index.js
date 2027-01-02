// The made-up worlds of the levels (docs/levels.md). Each one is a file of its own here; this one hands main.js whatever it builds a ride from,
// in the same shape as the map of a real ride, together with everything that is particular to the world: its sky, its plants, its landmarks.
import { HALF, COLS, RES } from './lay.js';
import { dressTrees } from './dress.js';
import { dressSoil } from './soil.js';
import { createMirror } from './mirror.js';
import { createWays } from './ways.js';
import { SOIL } from '../world/shared.js';

const E0 = 400000, N0 = 300000;   // (only numbers: these places are on no map)
const WORLDS = { blossom: () => import('./blossom.js'), lavender: () => import('./lavender.js'), coast: () => import('./coast.js') };

/** level: the course spec of a level. -> the world, before anything of the ride is made */
export async function createWorld(C, cfg, renderer) {
  const W = await WORLDS[C.world.line](), t0 = performance.now(), G = W.land(), ways = G.ways = W.ways ? createWays(W.ways(G), C.level < 3) : null, features = W.features(G), { way, h, lc } = G;   // (the times of levels 1 and 2 must stay what they are: there a road only looks and sounds different)
  let lo = 1e9, hi = -1e9; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const meta = { E0, N0, Emin: E0 - HALF, Emax: E0 + HALF, Nmin: N0 - HALF, Nmax: N0 + HALF, res: RES, cols: COLS, rows: COLS, hMin: lo, hScale: 0.01, attribution: 'The land of this ride is made up by the game.' };
  if (W.trees) dressTrees(W.trees);
  SOIL.tall = W.tall ? { value: null } : null;
  const ground = W.soil ? dressSoil(W.soil(G, features)) : null;
  C.world.from = G.S.start; C.world.to = G.S.finish;
  console.info('world', C.world.line, Math.round(performance.now() - t0), 'ms, road', Math.round(way.len), 'm, trees', features.trees.length);
  return {
    level: C.level, G, W, ways, ground, mood: W.mood, range: W.range, sponsors: W.sponsors || null, quiet: W.quiet ? W.quiet(G) : null, party: W.crowd ? W.crowd(G) : null, open: W.open ? W.open(G) : null, mirror: W.mirror ? createMirror(W.mirror) : null, land: { meta, height: h, landcover: lc, features, herds: [], solid: G.solid || [] },
    /** the things people have built, what falls and what flies: when the land, its trees and its water are there */
    async build(ctx) { if (W.build) { this.works = await W.build(G, ctx); this.noMirror = this.works.hide; } },
    posts: W.posts !== false, heights(tex) { if (SOIL.tall) SOIL.tall.value = tex; },
    dress() {}, ride(route) { if (ways && ways.drag) route.drag = (s) => ways.drag(G.S.start + s); }, reset() {}, step(dt) { if (this.works) this.works.step(dt); }, draw(camera, at, tall) { if (this.works) this.works.draw(camera, tall, at); },
  };
}
