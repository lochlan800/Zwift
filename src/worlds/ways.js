// What a road of a made-up world is made of. Every kind looks different, sounds different and rolls differently (crr: how much harder than the road of the level itself): for your
// rider, for everybody else, and for the trainer. Nothing on any of them flickers at speed: whatever lies across the road fades the faster you ride (calm, shared.js), what
// lies along it may stay. A world gives ways(G) -> [{ s, to, kind, a?, b?, size?, name?, own? }] in metres of its road; own: it draws that piece itself (a bridge, a tube of glass).
import { ease } from './lay.js';

const HEAD = 'vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, vec3 a, vec3 b, float z, inout vec3 c, inout float rough';
/** name: what the screen calls it; shake: how much the camera feels it (1: a centimetre); knock: what the tyres play (see soundOf); look: GLSL, a and b: its two colours, z: how big its parts are */
export const WAYS = {
  tarmac: { name: 'Smooth tarmac', crr: 0, shake: 0 },
  stone: {   // big old slabs of all shapes, worn hollow where the wheels go
    name: 'Old stone slabs', crr: 0.0012, shake: 0.30, a: [0.300, 0.270, 0.222], b: [0.435, 0.400, 0.340], size: 1.05, knock: { every: 1.15, f: [86, 148], len: 0.042, dull: 420, vol: 0.055 },
    look: /* glsl */`vec4 F = flagsAt(vec2(u, v) + 40.0 + (n3.rg - 0.5) * 0.10, z); float k = max(px * 0.7, 0.008), q = mix(1.0, calm(z * 0.5), F.w), far = (1.0 - smoothstep(0.16, 0.60, px)) * calm(z), j = (1.0 - smoothstep(0.020 - k, 0.020 + k, F.x)) * min(1.0, 0.022 / k) * q;
      c = mix(a, b, 0.5 + (F.y - 0.5) * 0.9 * far + 0.5 * (n2.g - 0.5)) * (0.84 + 0.20 * n5.g + 0.14 * n3.g); c *= (1.0 - 0.52 * j) * (1.0 - 0.15 * (1.0 - smoothstep(0.0, 0.12, F.x)) * q * far) * (1.0 + 0.07 * exp(-pow((abs(v) - hw * 0.46) / 0.60, 2.0))); rough = 0.74;`,
  },
  slabs: {   // hewn stones laid in long rows along the road, polished by nets and feet: the quays of an old harbour
    name: 'Harbour stones', crr: 0.0012, shake: 0.22, a: [0.215, 0.188, 0.152], b: [0.335, 0.300, 0.248], size: 0.62, knock: { every: 1.45, f: [84, 140], len: 0.040, dull: 400, vol: 0.046 },
    look: /* glsl */`vec4 F = slabAt(vec2(u, v), z, max(px, fwidth(u)), fwidth(v)); c = mix(a, b, 0.5 + (F.y - 0.5) * 0.95 + 0.5 * (n2.g - 0.5)) * (0.84 + 0.20 * n5.g + 0.14 * n3.g); c *= mix(vec3(1.0), vec3(1.10, 0.96, 0.80), F.z * 0.6); c *= (1.0 - 0.56 * F.x) * (1.0 + 0.08 * exp(-pow((abs(v) - hw * 0.46) / 0.60, 2.0))); rough = 0.66 - 0.10 * F.w;`,
  },
  painted: {   // the lanes of a white village: flat stones of all shapes, and every joint between them painted white each spring
    name: 'Painted stones', crr: 0, shake: 0.16, a: [0.196, 0.172, 0.138], b: [0.306, 0.272, 0.222], size: 1.5, knock: { every: 1.25, f: [92, 156], len: 0.038, dull: 430, vol: 0.040 },
    look: /* glsl */`vec4 F = flagsAt(vec2(u, v) + 40.0 + (n3.rg - 0.5) * 0.12, z); float k = max(px * 0.7, 0.008), q = mix(0.55 + 0.45 * calm(z * 0.9), calm(z * 0.9), F.w), far = (1.0 - smoothstep(0.25, 0.90, px)) * calm(z), j = (1.0 - smoothstep(0.030 - k, 0.030 + k, F.x)) * min(1.0, 0.034 / k) * q;
      c = mix(a, b, 0.5 + (F.y - 0.5) * 0.9 * far + 0.5 * (n2.g - 0.5)) * (0.84 + 0.20 * n5.g + 0.14 * n3.g); c = mix(c, vec3(0.520, 0.505, 0.470) * (0.86 + 0.28 * n5.g), j * 0.80 + 0.07 * (1.0 - q)); rough = 0.80;`,
  },
  waves: {   // a promenade laid out of thousands of little stones, cream and slate blue, in long waves that run along with you
    name: 'Waves of little stones', crr: 0.0012, shake: 0.14, a: [0.098, 0.142, 0.190], b: [0.335, 0.305, 0.252], size: 1.56, knock: { every: 1.45, f: [84, 140], len: 0.036, dull: 400, vol: 0.036 },
    look: /* glsl */`float e = max(px, fwidth(v)) * 1.5 / z + 0.03, s = (v + 0.50 * sin(u * 0.3927) + 0.06 * (n5.g - 0.5)) / z, d = smoothstep(0.52 - e, 0.52 + e, abs(fract(s + 0.25) - 0.5) * 2.0), fine = (1.0 - smoothstep(0.010, 0.040, px)) * (1.0 - 0.8 * smoothstep(0.05, 0.16, uStep)); vec2 p = vec2(u, v) / 0.078, f = abs(fract(p) - 0.5); vec4 g = soHash(mod(floor(p), 4096.0));
      c = mix(b, a, d * 0.90) * (0.84 + 0.20 * n5.g + 0.16 * n3.g) * (0.92 + 0.16 * n2.g); c *= 1.0 + fine * ((g.x - 0.5) * 0.44 - 0.34 * smoothstep(0.36, 0.48, max(f.x, f.y))); c *= 1.0 + 0.05 * exp(-pow((abs(v) - hw * 0.46) / 0.60, 2.0)); rough = 0.68;`,
  },
  sand: {    // the beach has blown over it: tongues from both sides, and two lanes where the wheels keep it clean
    name: 'Sand on the road', crr: 0.0020, shake: 0.06, a: [0.385, 0.318, 0.222], b: [0.480, 0.408, 0.300], size: 1, knock: { grains: 46, len: 0.010, f: [520, 1300], dull: 1500, vol: 0.030 },
    look: /* glsl */`float in_ = hw - abs(v), lane = exp(-pow((abs(v) - hw * 0.40) / 0.52, 2.0)), t = texture2D(uNoise, vec2(u / 31.0, v / 11.0)).g, over = smoothstep(0.40, 0.66, 0.52 * t + 0.34 * n3.g + 0.16 * n5.g + 0.36 * smoothstep(1.3, 0.0, in_) - 0.34 * lane - 0.02 + 0.05 * sin(u * 0.071)); vec3 s = mix(a, b, 0.6 * n3.b + 0.4 * n5.a) * (0.93 + 0.14 * n5.g);
      c = mix(c, s, over * 0.94); rough = mix(rough, 0.95, over);`,
  },
  shells: {  // white shells and little stones, crushed by everybody who rode here before you
    name: 'Crushed shells', crr: 0.0026, shake: 0.20, a: [0.420, 0.370, 0.295], b: [0.640, 0.595, 0.515], size: 1, knock: { grains: 120, len: 0.007, f: [700, 2100], dull: 1900, vol: 0.040 },
    look: /* glsl */`float in_ = hw - abs(v), lane = exp(-pow((abs(v) - hw * 0.42) / 0.40, 2.0)), fine = (1.0 - smoothstep(0.006, 0.030, px)) * (1.0 - 0.75 * smoothstep(0.05, 0.16, uStep)); vec2 p = w.xz / 0.021; vec4 g = soHash(mod(floor(p), 4096.0)), m = texture2D(uNoise, vec2(u / 19.0, v / 1.9));
      c = mix(a, b, 0.42 + 0.50 * (n3.g - 0.5) + 0.60 * (n2.g - 0.5) + 0.22 * (n5.g - 0.5)) * (1.0 - 0.16 * lane * (0.7 + 0.6 * m.g)); c *= 1.0 + fine * (g.x - 0.5) * 0.62; c = mix(c, vec3(0.72, 0.69, 0.63), fine * step(0.965, g.y) * 0.8);
      c = mix(c, vec3(0.170, 0.165, 0.070) * (0.7 + 0.6 * n5.g), smoothstep(0.62, 0.05, in_ + 1.1 * (n3.g - 0.5)) * 0.62); rough = 0.95;`,
  },
  cobbles: { // small square stones in rows, rounded by a few hundred years
    name: 'Cobbles', crr: 0.0036, shake: 0.60, a: [0.185, 0.172, 0.160], b: [0.330, 0.305, 0.275], size: 0.145, knock: { every: 0.29, f: [70, 128], len: 0.030, dull: 360, vol: 0.075 },
    look: /* glsl */`float bow = 0.34 * abs(fract(v / 1.55 + 0.5) - 0.5) * 1.55; vec2 p = vec2((u + bow) / (z * 1.12), v / z); float r = floor(p.x); p.y += 0.5 * mod(r, 2.0); vec2 i = floor(p), f = abs(p - i - 0.5); vec4 h = soHash(mod(i + 300.0, 2048.0)); float e = px / z, near = 1.0 - smoothstep(0.22, 0.70, e), across = near * calm(z * 1.3);
      float ja = smoothstep(0.37 - e, 0.47 + e, f.x) * across, jl = smoothstep(0.38 - e, 0.47 + e, f.y) * near, dome = 1.0 - 0.9 * max(f.x * f.x * across, f.y * f.y * near); c = mix(a, b, 0.42 + (h.x - 0.5) * 0.9 * across + 0.45 * (n3.g - 0.5)) * (0.84 + 0.26 * n5.g) * (0.72 + 0.42 * dome); c *= 1.0 - 0.60 * max(ja, jl); c *= mix(vec3(1.0), vec3(1.10, 0.97, 0.84), h.y * 0.7 * across); rough = 0.70;`,
  },
  gravel: {  // little stones, two lanes worn into them, and grass down the middle
    name: 'Gravel', crr: 0.0036, shake: 0.42, a: [0.215, 0.190, 0.158], b: [0.390, 0.352, 0.300], size: 1, knock: { grains: 90, len: 0.011, f: [380, 1500], dull: 1500, vol: 0.050 },
    look: /* glsl */`float in_ = hw - abs(v), lane = exp(-pow((abs(v) - hw * 0.40) / 0.42, 2.0)), fine = (1.0 - smoothstep(0.008, 0.036, px)) * (1.0 - 0.75 * smoothstep(0.05, 0.16, uStep)); vec4 g = soHash(mod(floor(w.xz / 0.028), 4096.0));
      c = mix(a, b, 0.40 + 0.55 * (n3.g - 0.5) + 0.50 * (n2.g - 0.5) + 0.30 * (n5.g - 0.5)) * (1.0 - 0.20 * lane); c *= 1.0 + fine * (g.x - 0.5) * 0.70; float green = max(smoothstep(0.55, 0.05, in_ + 1.2 * (n3.g - 0.5)), exp(-pow(v / 0.26, 2.0)) * smoothstep(0.40, 0.62, n3.g * 0.6 + n5.g * 0.4) * 0.8); c = mix(c, vec3(0.100, 0.118, 0.045) * (0.7 + 0.7 * n5.g), green * 0.75); rough = 0.95;`,
  },
  boards: { name: 'Wooden boards', crr: 0.0008, shake: 0.24, knock: { every: 0.62, f: [172, 296], len: 0.060, dull: 700, vol: 0.060 } },
  glass: { name: 'Road of glass', crr: -0.0007, shake: 0 },
};
const SOFT = 7;   // metres in which one kind becomes the next, for the legs and the ears

/** list: what W.ways gives; real: the road belongs to a level whose times must not change: it only looks and sounds like that */
export function createWays(list, real = false) {
  const L = list.map((q) => ({ ...q, W: WAYS[q.kind], name: q.name || WAYS[q.kind].name })).sort((a, b) => a.s - b.s), used = [...new Set(L.filter((q) => !q.own && q.W.look).map((q) => q.kind))], v3 = (q) => `vec3(${q.map((x) => x.toFixed(4)).join(', ')})`, num = (x) => x.toFixed(2), share = (q, s) => Math.min(ease(q.s - SOFT / 2, q.s + SOFT / 2, s), ease(q.to + SOFT / 2, q.to - SOFT / 2, s)), sum = (s, f) => { let x = 0; for (const q of L) if (s > q.s - SOFT && s < q.to + SOFT) x += f(q) * share(q, s); return x; };
  return {
    list: L, base: list.base || WAYS.tarmac.name, kinds: [...new Set(L.map((q) => q.kind))],
    /** GLSL: void roadWays(...), which a world calls at the end of its soilRoad; u has to be metres of the whole road (u0 of its pieces) */
    words: `${used.map((k) => `void way_${k}(${HEAD}) { ${WAYS[k].look} }`).join('\n')}
void roadWays(vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, inout vec3 c, inout float rough) { float r = u + 1.1 * (n5.g - 0.5) + 0.8 * (n3.g - 0.5); ${L.filter((q) => !q.own && q.W.look).map((q) => `if (r > ${num(q.from ?? q.s)} && r < ${num(q.to)}) way_${q.kind}(w, u, v, hw, px, n2, n3, n5, ${v3(q.a || q.W.a)}, ${v3(q.b || q.W.b)}, ${(q.size || q.W.size).toFixed(3)}, c, rough);`).join(' else ')} }`,
    /** which one it is s metres along the road: null where it is the tarmac of the level */
    at(s) { for (const q of L) if (s >= q.s && s < q.to) return q; return null; },
    /** how much harder it rolls here, as a slope (0.002: as if it went up by 2 mm every metre more) */
    drag: real ? null : (s) => sum(s, (q) => q.W.crr), shake: (s) => sum(s, (q) => q.W.shake), share: (q, s) => share(q, s),
  };
}

/** what the tyres play on it: a second or two of little knocks or grains, made once and run through faster the faster you ride. Never a hiss: every knock stands alone */
function loopOf(ctx, { every = 0, grains = 0, f, len }, seed) {
  const R = 24000, pace = 8, secs = every ? Math.max(2, Math.round(2.4 * pace / every) * every / pace) : 2.4, n = Math.round(secs * R), B = ctx.createBuffer(1, n, R), d = B.getChannelData(0); let q = seed; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, count = every ? Math.round(secs * pace / every) : Math.round(grains * secs);
  for (let k = 0; k < count; k++) {
    const at = every ? Math.round((k + 0.16 * (rnd() - 0.5)) * every / pace * R) : Math.floor(rnd() * n), a = every ? 0.45 + 0.55 * rnd() : 0.12 + 0.88 * rnd() ** 4, w = f[0] + (f[1] - f[0]) * rnd(), l = len * (0.7 + 0.6 * rnd()) * R, m = Math.round(l * 4);
    for (let i = 0; i < m; i++) { const e = Math.min(1, i / (every ? 40 : 8)) * Math.exp(-i / l), x = every ? Math.sin(i / R * 6.2832 * w) + 0.45 * Math.sin(i / R * 6.2832 * w * 2.31) : Math.sin(i / R * 6.2832 * w) * 0.6 + (rnd() - 0.5) * 0.8; d[(((at + i) % n) + n) % n] += a * e * x * 0.5; }
  }
  return B;
}
/** kit: soundKit of this ride; ear: { s (metres of the ride), v, on }; from: metres of the road where the ride begins -> step(dt) */
export function waySound(kit, ear, ways, from) {
  const { ctx, out } = kit, V = ways.list.filter((q) => q.W.knock), made = new Map(); for (const q of V) if (!made.has(q.kind)) { const N = q.W.knock, s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = loopOf(ctx, N, 7 + made.size * 31); s.loop = true; lp.type = 'lowpass'; lp.frequency.value = N.dull; lp.Q.value = 0.3; g.gain.value = 0; s.connect(lp).connect(g).connect(out); s.start(); made.set(q.kind, { s, g, vol: N.vol }); }
  return () => { const s = ear.s + from, v = ear.on ? ear.v || 0 : 0, t = ctx.currentTime; for (const [kind, m] of made) { let k = 0; for (const q of V) if (q.kind === kind) k = Math.max(k, ways.share(q, s)); m.g.gain.setTargetAtTime(m.vol * k * Math.min(1, v / 5) ** 1.3 * (0.75 + 0.25 * Math.min(1, v / 12)), t, 0.12); m.s.playbackRate.setTargetAtTime(Math.min(1.7, Math.max(0.25, v / 8)), t, 0.15); } };
}
