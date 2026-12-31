import { mulberry32 } from '../world/heightfield.js';
import { makeLand } from './land.js';
import { Hills } from './hills.js';
import { Lift, liftPrograms, N, way } from './lift.js';

// The heart rate ride, put together: the land (land.js), its hills (hills.js) and how they get into the picture (lift.js).

/** before anything of the ride is made. seed: a number for a certain land, or a new one each time */
export function createMade(renderer, seed = Math.floor(Math.random() * 4294967296)) {
  const land = makeLand(seed), { ring } = land, lift = new Lift(liftPrograms(renderer.getContext())), rnd = mulberry32(land.seed ^ 0x5bd1e995), L = ring.len;
  // how far along the road each of the 512 directions lies
  const along = new Float64Array(N), up = new Float64Array(N); for (let i = 0; i < N; i++) { const q = (i + 0.5) / (N / 4), k = Math.floor(q), t = q - k, [x, z] = k === 0 ? [1 - t, t] : k === 1 ? [-t, 1 - t] : k === 2 ? [t - 1, -t] : [t, t - 1]; if (Math.abs(way(x, z) - q) > 1e-6) throw new Error('directions'); along[i] = ring.along(x * 1000, z * 1000); }
  let hills = new Hills(rnd), at = 0, risen = 0, line = null; const p = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, round = (d) => ((d + L / 2) % L + L) % L - L / 2;
  const lay = () => { line.at(at, p); const s = ring.along(p.x, p.z); for (let i = 0; i < N; i++) up[i] = hills.shown(round(along[i] - s)); lift.set(up, p.x, p.z); };
  const high = (s) => { line.at(s, p); return lift.at(p.x, p.z); };
  return {
    land, lift, get hills() { return hills; }, get risen() { return risen; },
    /** old stone for the farms and barns, whatever a village would be built of */
    dress({ buildings }) { for (const b of buildings) if (b._made) { b._old = b._made < 3; b.c = b._made === 3 ? 6 : b.c === 5 ? 5 : 4; } },
    /** the line that is ridden: its slope and its height are those of the hills now */
    ride(route) { line = Object.create(Object.getPrototypeOf(route)); Object.assign(line, route); const plain = route.smoothY(0); route.gradient = (s) => (high(s + 8) - high(s - 8)) / 16; route.smoothY = () => plain + risen; lay(); },
    /** a new ride from the start */
    reset() { hills = new Hills(rnd); at = risen = 0; lay(); },
    /** once a frame while riding */
    step(dt, state) { const s = state.s, d = round(s - at); const g = (high(s) - high(at)); risen += g; at = s; hills.step(dt, hills.d + d, state.speed); lay(); },
    draw(camera, rider) { lift.look(camera, camera.position.distanceTo(rider)); },
  };
}
