// The road under the sea: where it lies, and what light becomes down there. Only numbers and words for the graphics card, no things (those are in under.js).
//
// The road is a piece of one large circle, and its heights are a handful of straight slopes with soft ends, so that every program can work out by itself, without
// asking a picture, whether a place lies inside the glass tube round it, and how much water there is between that place and the eye.
export const ARC = { x: -105, z: -1103, r: 1400, a: 0.272 }, LEN = 2 * ARC.a * ARC.r;
/** the glass: its radius, how far its middle is above the road, how far its floor is below it; where it begins and where it ends (metres along the circle) */
export const TUBE = { R: 5.6, UP: 1.3, FLOOR: -0.34, u0: 5, u1: LEN - 6 };
/** level at both ends, then from .. to, rise per metre */
const TOP = 2.6, SOFT = 18, SLOPES = [[14, 300, -0.072], [452, 746, 0.072 * 286 / 294]], HUMP = [376, 34, 0.8];
const ramp = (x) => { const k = Math.min(Math.max(x + SOFT, 0), SOFT * 2); return k * k / (SOFT * 4) + Math.max(x - SOFT, 0); };
/** the height of the road, u metres along the circle */
export const dip = (u) => SLOPES.reduce((y, [a, b, k]) => y + k * (ramp(u - a) - ramp(u - b)), TOP) + HUMP[2] * Math.exp(-(((u - HUMP[0]) / HUMP[1]) ** 2));
/** a place: u along, o to the left of the middle, y above the road */
export const spot = (u, o = 0, y = 0) => { const a = u / ARC.r - ARC.a; return [ARC.x + (ARC.r - o) * Math.sin(a), dip(u) + y, ARC.z + (ARC.r - o) * Math.cos(a)]; };
export const headAt = (u) => Math.PI / 2 + u / ARC.r - ARC.a;
/** the other way round: [u, o to the left, y above the tube's middle] */
export const inTube = (x, y, z) => { const q = x - ARC.x, w = z - ARC.z, u = (Math.atan2(q, w) + ARC.a) * ARC.r; return [u, ARC.r - Math.hypot(q, w), y - dip(u) - TUBE.UP]; };
/** where the sea bed falls away under the road it is so deep that hardly any daylight gets there: 1 bright .. */
const DARK = [286, 340, 442, 498, 0.84], ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const gloom = (u) => 1 - DARK[4] * ease(DARK[0], DARK[1], u) * ease(DARK[3], DARK[2], u);

const f = (v, n = 4) => { const s = (+v).toFixed(n); return s.includes('.') ? s : s + '.0'; };
export const TUBE_GLSL = /* glsl */`
#ifndef TB_R
#define TB_R ${f(TUBE.R)}
#define TB_X ${f(ARC.x)}
#define TB_Z ${f(ARC.z)}
float tbRamp(float x) { float k = clamp(x + ${f(SOFT)}, 0.0, ${f(SOFT * 2)}); return k * k / ${f(SOFT * 4)} + max(x - ${f(SOFT)}, 0.0); }
float tbRoad(float u) { float b = (u - ${f(HUMP[0])}) / ${f(HUMP[1])}; return ${f(TOP)}${SLOPES.map(([a, b, k]) => ` + ${f(k, 6).replace('-', '-')} * (tbRamp(u - ${f(a)}) - tbRamp(u - ${f(b)}))`).join('').replaceAll('+ -', '- ')} + ${f(HUMP[2])} * exp(-b * b); }
// u along the tube, metres to the right of its middle, metres above its middle
vec3 tbAt(vec3 w) { vec2 q = w.xz - vec2(${f(ARC.x)}, ${f(ARC.z)}); float u = (atan(q.x, q.y) + ${f(ARC.a, 6)}) * ${f(ARC.r)}; return vec3(u, length(q) - ${f(ARC.r)}, w.y - tbRoad(u) - ${f(TUBE.UP)}); }
// the other way round: o metres to the left, y above the middle
vec3 tbPut(float u, float o, float y) { float a = u / ${f(ARC.r)} - ${f(ARC.a, 6)}; return vec3(${f(ARC.x)} + (${f(ARC.r)} - o) * sin(a), tbRoad(u) + ${f(TUBE.UP)} + y, ${f(ARC.z)} + (${f(ARC.r)} - o) * cos(a)); }
bool tbIn(vec3 q, float r) { return q.x > ${f(TUBE.u0)} && q.x < ${f(TUBE.u1)} && dot(q.yz, q.yz) < r * r; }
float tbGloom(float u) { return 1.0 - ${f(DARK[4])} * smoothstep(${f(DARK[0])}, ${f(DARK[1])}, u) * (1.0 - smoothstep(${f(DARK[2])}, ${f(DARK[3])}, u)); }
#endif
`;
/** what a place under the sea looks like from where the camera is. uEye: x the camera is inside the tube, y how dark it is round the camera, z how strong the light of the day is;
 *  uEyeC, uEyeT: the nearest place on the middle of the tube, and which way the tube runs there. Needs uSunDir, uNoise, uWxTime */
export const LOOK_GLSL = /* glsl */`
#ifndef SEA_LOOK
#define SEA_LOOK
uniform vec4 uEye; uniform vec3 uEyeC, uEyeT;
const vec3 SEA_DN = vec3(0.118, 0.036, 0.026), SEA_EX = vec3(0.098, 0.036, 0.029), SEA_OWN = vec3(0.0030, 0.0118, 0.0138);   // what each metre of depth takes from the daylight; what each metre of the way takes from a colour; what the water itself adds to it
// metres of water between the eye and a place d metres away; in_: the place is inside the tube
float seaWay(vec3 rd, float d, bool in_) {
  float air = 0.0;
  if (uEye.x > 0.5) { if (in_) return max(d - 240.0, 0.0); vec3 o = cameraPosition - uEyeC, p = o - uEyeT * dot(o, uEyeT), q = rd - uEyeT * dot(rd, uEyeT); float a = max(dot(q, q), 1e-5), b = dot(p, q), c = dot(p, p) - TB_R * TB_R; air = min((-b + sqrt(max(b * b - a * c, 0.0))) / a, 130.0); }
  if (cameraPosition.y > 0.0) { if (in_) return 0.0; air = max(air, cameraPosition.y / max(-rd.y, 1e-3)); }
  return max(d - air, 0.0);
}
// the light of the water itself along way metres, seen from a place y metres deep, looking rd
vec3 seaVeil(float y, float up, float way, float dark) { vec3 x = (SEA_EX - SEA_DN * up * 0.85) * way; x += vec3(lessThan(abs(x), vec3(1e-3))) * 2e-3; return SEA_OWN * uEye.z * dark * exp(-SEA_DN * max(y, 0.0) * 0.55) * way * (1.0 - exp(-x)) / x; }
// light gathered by the waves into threads
float seaThreads(vec2 p, float t) { float a = texture2D(uNoise, p / 10.3 + vec2(0.0121, 0.0083) * t).g, b = texture2D(uNoise, p / 8.9 - vec2(0.0094, 0.0147) * t + 0.37).g; float k = 1.0 - min(abs(a - b) / 0.15, 1.0); return k * k * k; }
vec3 seaLook(vec3 col, vec3 w) {
  vec3 v = w - cameraPosition; float d = length(v), deep = max(-w.y, 0.0); vec3 rd = v / max(d, 1e-3), q = tbAt(w); bool in_ = tbIn(q, TB_R * 1.004); float way = seaWay(rd, d, in_), dark = tbGloom(q.x);
  vec3 lit = exp(-SEA_DN * deep * (in_ ? 0.30 : 0.60)); float near = 1.0 - smoothstep(30.0, 95.0, d);
  if (near > 0.0) { float th = seaThreads(w.xz + uSunDir.xz / max(uSunDir.y, 0.2) * deep * 0.75, uWxTime); lit *= 1.0 + (th * 2.5 - 0.52) * near * smoothstep(0.0, 0.6, deep) * exp(-deep * 0.075) * (in_ ? 0.62 : 1.0); }
  lit *= in_ ? mix(1.0, dark, 0.62) : dark; if (in_) lit = max(lit, vec3(0.30, 0.33, 0.36));   // (the lamps of the tube)
  vec3 left = exp(-SEA_EX * way); col = col * lit * left + seaVeil(-cameraPosition.y, rd.y, way, uEye.y);
  #ifdef SEA_GLOWS
    col += seaGlow * mix(vec3(1.0), left, 0.72);   // (what shines by itself does not need the daylight)
  #endif
  return col;
}
#endif
`;
