import * as THREE from 'three';
import { U, LITE } from './shared.js';
import { lensState } from './weatherfx.js';
import { sent } from '../render/diet.js';

// =============================================================================================
// WEATHER SYSTEM
//   States : sunny | golden | cloudy | rain | storm | windy   (+ 'auto' mode that cycles them)
//   Coupling with the rest of the game is ONLY through the shared uniforms in shared.js `U`
//   (uWet, uRain, uStorm, uGrey/uGreyCol/uOver/uOverDark, uLightning, uWind, uSunVis, uWxTime, uFog*)
//   plus a few scene-light multipliers applied here (sun intensity, environment intensity, exposure).
//   Everything animated is on the GPU: rain streaks, splashes and leaves are instanced meshes whose
//   motion is a pure function of uWxTime; the CPU only sets a handful of uniforms per frame.
//   Draw calls added: rain 1, splashes 1, leaves 1, bolt 1, lens flare 1 (high tier) = max 5.
//
// PUBLIC API (module exports, usable before/after the world is built):
//   setWeather(name, transitionSeconds = 25)  name: 'sunny'|'golden'|'cloudy'|'rain'|'storm'|'windy'|'auto'
//   getWeather()   -> live info object { name, auto, rain, wet, storm, cloudCover, overcast, wind, lightning, ... }
//   onWeatherEvent(cb) -> unsubscribe fn. cb receives
//        { type:'lightning', distance:<m>, azimuth:<rad>, intensity:0..1, visible:<bool> }  (thunder = distance / 343 s later)
//        { type:'weather', name, auto, duration }                                             (state change started)
//   cycleWeather() -> advances Sunny > Golden > Cloudy > Rain > Storm > Auto and returns the new mode name
// =============================================================================================

export const WEATHER_MODES = ['sunny', 'golden', 'cloudy', 'rain', 'storm', 'auto'];

// tunable look per state (values are blended smoothly)
const STATES = {
  sunny:  { cover: 0.30, grey: 0.00, over: 0.00, dark: 0.00, sunMul: 1.25, envMul: 1.00, expMul: 1.00, fogMul: 1.25, rain: 0, storm: 0, wind: 0.55, gust: 0.15, sunVis: 1.0, cr: 0.52, cg: 0.57, cb: 0.65, drift: 1.0, haze: 0.28, shade: 0.60, air: 0.0007, mist: 0.0012, wood: 0.0024, beam: 0.80 },
  golden: { cover: 0.30, grey: 0.00, over: 0.00, dark: 0.00, sunMul: 1.12, envMul: 0.96, expMul: 1.02, fogMul: 2.2, rain: 0, storm: 0, wind: 0.45, gust: 0.15, sunVis: 1.0, cr: 0.62, cg: 0.58, cb: 0.52, drift: 0.8, haze: 0.82, shade: 0.40, air: 0.0008, mist: 0.0032, wood: 0.0040, beam: 0.78 },
  cloudy: { cover: 0.74, grey: 0.55, over: 0.60, dark: 0.15, sunMul: 0.20, envMul: 1.20, expMul: 1.08, fogMul: 1.20, rain: 0, storm: 0, wind: 1.00, gust: 0.25, sunVis: 0.30, cr: 0.50, cg: 0.525, cb: 0.56, drift: 1.8, haze: 0, shade: 0.25, air: 0.0005, mist: 0.0028, wood: 0.0022, beam: 0.05 },
  rain:   { cover: 0.95, grey: 0.97, over: 1.00, dark: 0.50, sunMul: 0.03, envMul: 1.0, expMul: 1.32, fogMul: 3.0, rain: 0.8, storm: 0, wind: 1.60, gust: 0.35, sunVis: 0.0, cr: 0.314, cg: 0.324, cb: 0.336, drift: 2.6, haze: 0, shade: 0, air: 0.0014, mist: 0.0090, wood: 0.0150, beam: 0 },
  storm:  { cover: 1.00, grey: 1.00, over: 1.00, dark: 0.78, sunMul: 0.0, envMul: 0.96, expMul: 1.36, fogMul: 4.2, rain: 1.0, storm: 1.0, wind: 4.20, gust: 0.55, sunVis: 0.0, cr: 0.165, cg: 0.176, cb: 0.196, drift: 6.0, haze: 0, shade: 0, air: 0.0022, mist: 0.0100, wood: 0.0170, beam: 0 },
  windy:  { cover: 0.42, grey: 0.00, over: 0.00, dark: 0.00, sunMul: 1.15, envMul: 1.00, expMul: 1.00, fogMul: 1.1, rain: 0, storm: 0, wind: 3.30, gust: 0.50, sunVis: 1.0, cr: 0.52, cg: 0.57, cb: 0.65, drift: 4.0, haze: 0.20, shade: 0.68, air: 0.0006, mist: 0.0006, wood: 0.0018, beam: 0.70 },
};
const KEYS = Object.keys(STATES.sunny);
const GOLD = new THREE.Color().setRGB(1.0, 0.735, 0.44), GREYGOLD = new THREE.Color().setRGB(0.36, 0.335, 0.300);
const RAIN_LIKE = new Set(['rain', 'storm']);
// auto weather (always on). Weighted next-state choices; plain sunny is the normal state and lasts longest, rain and
// storms are kept fairly rare and short so they stay a treat rather than the default. Golden is a hazy sun low over
// the fields. Roughly: sunny/golden/windy ~70%, cloudy ~17%, rain ~10%, storm ~3% of ride time.
const NEXT = {
  sunny: [['golden', 0.45], ['cloudy', 0.35], ['windy', 0.2]],
  golden: [['sunny', 0.6], ['cloudy', 0.4]],
  windy: [['sunny', 0.4], ['golden', 0.35], ['cloudy', 0.25]],
  cloudy: [['sunny', 0.4], ['golden', 0.25], ['rain', 0.35]],
  rain: [['cloudy', 0.75], ['storm', 0.25]],
  storm: [['rain', 1]],
};
// how long each state holds once its transition has finished (seconds, min..max)
const HOLD = { sunny: [200, 340], golden: [320, 460], windy: [120, 180], cloudy: [150, 240], rain: [90, 150], storm: [50, 80] };

// ----------------------------------------------------------------------- module level singleton
const listeners = [];
let inst = null;
let pending = null;
const info = {
  name: 'sunny', target: 'sunny', auto: false, mode: 'sunny', transition: 1,
  rain: 0, wet: 0, storm: 0, cloudCover: 0.3, overcast: 0, wind: 0.55, windVec: [0, 0], lightning: 0, sunVis: 1, leaves: 0,
};
export function getWeather() { return info; }
export function onWeatherEvent(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; }
function emit(ev) { for (const cb of listeners.slice()) { try { cb(ev); } catch (e) { console.error(e); } } }
export function setWeather(name, seconds = 25) {
  if (!inst) { pending = [name, seconds]; return; }
  inst.set(name, seconds);
}
export function cycleWeather(seconds = 8) {
  const cur = info.auto ? 'auto' : info.target;
  const i = WEATHER_MODES.indexOf(cur === 'windy' ? 'sunny' : cur);
  const n = WEATHER_MODES[(i + 1) % WEATHER_MODES.length];
  setWeather(n, seconds);
  return n;
}

// ----------------------------------------------------------------------- GLSL for the particles
const RAIN_VS = /* glsl */`
attribute vec4 aS;
uniform float uT; uniform vec3 uVel; uniform float uPx; uniform float uFlash;
varying vec2 vQ; varying float vA; varying float vAlong;
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  float L = aS.w < 0.42 ? 0.0 : (aS.w < 0.78 ? 1.0 : 2.0);
  vec3 box = L < 0.5 ? vec3(20.0, 15.0, 20.0) : (L < 1.5 ? vec3(60.0, 38.0, 60.0) : vec3(170.0, 90.0, 170.0));
  float wd = L < 0.5 ? 0.006 : (L < 1.5 ? 0.018 : 0.06);
  float ln = L < 0.5 ? 0.34 : (L < 1.5 ? 1.05 : 3.4);
  float al = L < 0.5 ? 0.36 : (L < 1.5 ? 0.22 : 0.13);
  float sv = 0.85 + 0.35 * h11(aS.w * 97.0 + aS.x * 13.0);
  vec3 vel = uVel * sv;
  vec3 p0 = aS.xyz * box + vel * uT;
  vec3 rel = mod(p0 - cameraPosition + box * 0.5, box) - box * 0.5;
  vec3 head = cameraPosition + rel;
  vec3 tail = head - normalize(vel) * ln * sv;
  float rr = length(rel.xz) / (box.x * 0.5);
  float fade = (1.0 - smoothstep(0.62, 1.0, rr)) * (1.0 - smoothstep(0.7, 1.0, abs(rel.y) / (box.y * 0.5)));
  float dcam = length(rel);
  fade *= smoothstep(0.5, 2.4, dcam);
  vec3 vh = (viewMatrix * vec4(head, 1.0)).xyz;
  vec3 vt = (viewMatrix * vec4(tail, 1.0)).xyz;
  vh.z = min(vh.z, -0.2); vt.z = min(vt.z, -0.2);
  float s = position.y + 0.5;                    // 0 head .. 1 tail
  vec3 pv = mix(vh, vt, s);
  vec3 dir = normalize(vh - vt + 1e-5);
  vec3 side = normalize(cross(dir, normalize(pv)));
  float wpx = -pv.z * uPx * 1.25;                // never thinner than ~1.25 px (kills shimmer)
  float w = max(wd, wpx);
  vA = al * fade * min(1.0, wd / w) * (0.6 + 0.4 * (1.0 - s));
  vAlong = 1.0 - s;
  vQ = vec2(position.x * 2.0, s);
  pv += side * position.x * w;
  gl_Position = projectionMatrix * vec4(pv, 1.0);
}`;
const RAIN_FS = /* glsl */`
uniform vec3 uCol; uniform float uFlash;
varying vec2 vQ; varying float vA; varying float vAlong;
void main() {
  float a = (1.0 - vQ.x * vQ.x) * vA * pow(vAlong, 0.6);
  if (a < 0.004) discard;
  gl_FragColor = vec4(uCol * (1.0 + uFlash * 5.0), a);
}`;

const SPLASH_VS = /* glsl */`
attribute vec4 aS; attribute float aPart;
uniform float uT; uniform float uR; uniform sampler2D uHeight;
uniform vec2 uGridOrigin; uniform vec2 uGridSize; uniform float uGridRes; uniform sampler2D uRoad; uniform sampler2D uNoise; uniform float uWet;
varying vec2 vUv; varying float vPart; varying float vAge; varying float vA; varying float vHard; varying float vPud;
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  float per = 0.55 + 0.5 * aS.w;
  float t = uT / per + aS.z * 17.0;
  float cyc = floor(t); float age = t - cyc;
  vec2 r2 = vec2(h11(aS.x * 91.7 + cyc * 1.31), h11(aS.y * 53.3 + cyc * 2.17)) * 2.0 - 1.0;
  r2 = sign(r2) * pow(abs(r2), vec2(1.7));
  vec2 s = r2 * uR;
  vec2 wxz = s + 2.0 * uR * floor((cameraPosition.xz - s) / (2.0 * uR) + 0.5);
  float dd = length(wxz - cameraPosition.xz) / uR;
  float fade = 1.0 - smoothstep(0.55, 1.0, dd);
  vec2 tg = clamp((wxz - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.0);
  float gh = texelFetch(uHeight, ivec2(tg + 0.5), 0).r + 0.25;
  { float na = texture2D(uNoise, wxz / 37.0).r, nb = texture2D(uNoise, wxz / 11.0).g, nc = texture2D(uNoise, wxz / 3.3).b;
    float n = na * 0.5 + nb * 0.38 + nc * 0.12;
    float thr = mix(1.2, 0.585, smoothstep(0.25, 0.95, uWet));
    vPud = smoothstep(thr, thr + 0.09, n); }
  vHard = texture2D(uRoad, ((wxz - uGridOrigin) / uGridRes + 0.5) / uGridSize).r;
  float sz = 0.9 + 0.8 * h11(aS.x * 7.0 + cyc);
  vec3 wp;
  vec2 q = position.xy;                          // -0.5..0.5
  if (aPart < 0.5) {
    float rad = (0.07 + 0.30 * sqrt(age)) * sz;
    wp = vec3(wxz.x + q.x * 2.0 * rad, gh + 0.01, wxz.y + q.y * 2.0 * rad);
  } else {
    float hh = (aS.w > 0.5 ? 0.0 : 0.13) * sz;   // half the instances get no crown, the rest are small
    float yv = q.y + 0.5;
    vec2 off = aPart < 1.5 ? vec2(q.x * 2.0 * hh, 0.0) : vec2(0.0, q.x * 2.0 * hh);
    wp = vec3(wxz.x + off.x, gh + yv * hh * 1.6, wxz.y + off.y);
  }
  vUv = q * 2.0; vPart = aPart; vAge = age; vA = fade;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const SPLASH_FS = /* glsl */`
uniform vec3 uCol; uniform float uFlash;
varying vec2 vUv; varying float vPart; varying float vAge; varying float vA; varying float vHard; varying float vPud;
void main() {
  float a = 0.0;
  if (vPart < 0.5) {
    float r = length(vUv);
    float R = mix(0.12, 0.95, sqrt(vAge));
    float w = mix(0.06, 0.025, vAge);
    a = smoothstep(w, 0.0, abs(r - R)) * pow(1.0 - vAge, 3.0) * 0.22 * vHard * (0.12 + 0.88 * vPud);   // thin, faint, quickly fading; mostly in puddles
  } else {
    // crown: a few droplets thrown up on parabolic arcs
    float y = vUv.y * 0.5 + 0.5;
    float x = vUv.x;
    for (int k = 0; k < 5; k++) {
      float fk = float(k) - 2.0;
      float ph = clamp(vAge * 1.6 - 0.05 * abs(fk), 0.0, 1.0);
      float ty = 4.0 * ph * (1.0 - ph) * (0.8 - 0.12 * abs(fk));
      float tx = fk * 0.30 * (0.3 + ph);
      float d = length(vec2((x - tx) * 1.0, (y - ty) * 1.3));
      a += smoothstep(0.10, 0.03, d) * step(ph, 0.999) * step(0.001, ph);
    }
    a *= (1.0 - vAge) * (0.02 + 0.045 * vHard);
  }
  a *= vA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uCol * (1.0 + uFlash * 4.0), min(a, 0.85));
}`;

const LEAF_VS = /* glsl */`
attribute vec4 aS;
uniform float uT; uniform vec2 uWind; uniform float uSpeed; uniform vec3 uSun; uniform float uSunK;
uniform float uPx;
varying vec2 vUv; varying vec3 vCol; varying vec4 vK;   // vK: x leaf type, y seed, z sun on the face, w backlit (translucency)
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  vec3 box = vec3(40.0, 13.0, 40.0);
  float h1 = h11(aS.w * 71.0), h2 = h11(aS.w * 113.0 + 3.0), h3 = h11(aS.w * 29.0 + 7.0), h4 = h11(aS.w * 197.0 + 11.0);
  float t = uT;
  vec3 drift = vec3(uWind.x, 0.0, uWind.y) * uSpeed * (0.8 + 0.5 * h1);
  vec3 p0 = aS.xyz * box + drift * t
          + vec3(sin(t * (0.8 + h2) + aS.x * 40.0) * 1.4, sin(t * (1.3 + h3) + aS.y * 30.0) * 1.1 - 0.30 * t * (0.6 + h2), cos(t * (0.7 + h1) + aS.z * 50.0) * 1.4);
  vec3 off = vec3(box.x * 0.5, 2.0, box.z * 0.5);
  vec3 rel = mod(p0 - cameraPosition + off, box) - off;
  float rr = length(rel.xz) / (box.x * 0.5);
  // real leaf sizes: 6-12 cm long
  float sz = (0.06 + 0.06 * h2) * (1.0 - smoothstep(0.65, 1.0, rr)) * smoothstep(1.2, 3.0, length(rel));
  float type = floor(h4 * 3.999);
  float wdt = type < 0.5 ? 0.8 : type < 1.5 ? 0.95 : type < 2.5 ? 0.7 : 0.42;
  // leaf in its own frame: folded along the midrib and curled along its length
  vec3 lp = vec3(position.x * sz * wdt, position.y * sz, 0.0);
  lp.z = abs(position.x) * sz * wdt * (0.35 + 0.5 * h1) + position.y * position.y * sz * 0.35 * (h3 - 0.4);
  // tumbling
  vec3 ax = normalize(vec3(h1 - 0.5, h2 - 0.5 + 0.3, h3 - 0.5) + 1e-3);
  float ang = t * (2.0 + 5.0 * h3) + h1 * 6.283;
  float c = cos(ang), s = sin(ang);
  vec3 rp = lp * c + cross(ax, lp) * s + ax * dot(ax, lp) * (1.0 - c);
  vec3 n = vec3(0.0, 0.0, 1.0);
  n = n * c + cross(ax, n) * s + ax * dot(ax, n) * (1.0 - c);
  vec3 wp = cameraPosition + rel + rp;
  vUv = position.xy + 0.5;
  // mostly summer greens torn off by the wind, some yellowing and a few dead brown ones
  vec3 base;
  if (h1 < 0.5) base = mix(vec3(0.075, 0.15, 0.03), vec3(0.14, 0.23, 0.045), h2);
  else if (h1 < 0.72) base = mix(vec3(0.20, 0.25, 0.05), vec3(0.32, 0.30, 0.06), h3);
  else if (h1 < 0.88) base = mix(vec3(0.42, 0.30, 0.06), vec3(0.50, 0.36, 0.08), h2);
  else base = mix(vec3(0.24, 0.13, 0.05), vec3(0.34, 0.19, 0.07), h3);
  vCol = base;
  vec3 V = normalize(cameraPosition - wp);
  float ns = dot(n, uSun), nv = dot(n, V);
  vK = vec4(type, h3, abs(ns) * uSunK, (ns * nv < 0.0 ? abs(ns) : 0.0) * uSunK);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const LEAF_FS = /* glsl */`
varying vec2 vUv; varying vec3 vCol; varying vec4 vK;
float hh(float p) { return fract(sin(p * 127.1) * 43758.5453); }
void main() {
  // leaf space: y from the stalk (-1) to the tip (+1), x across (-1..1)
  vec2 q = (vUv - 0.5) * 2.0;
  float ax = abs(q.x);
  // stalk
  if (q.y < -0.72) { if (ax > 0.045 || q.y < -0.98) discard; gl_FragColor = vec4(vCol * 0.55, 1.0); return; }
  float y = (q.y + 0.72) / 1.72;                       // 0 at the base of the blade, 1 at the tip
  float w;
  if (vK.x < 0.5) {            // oak: rounded lobes
    w = pow(sin(3.14159 * y), 0.7) * (0.9 - 0.25 * y) * (0.68 + 0.32 * abs(cos(y * 3.14159 * 3.6)));
  } else if (vK.x < 1.5) {     // maple: five pointed lobes around the stalk end
    vec2 p = vec2(q.x, q.y + 0.35);
    float a = atan(p.x, p.y);
    float r = 0.38 + 0.6 * pow(abs(cos(a * 2.5)), 3.0) * step(abs(a), 2.6);
    if (length(p) > r) discard;
    w = 2.0;
  } else if (vK.x < 2.5) {     // birch / beech: ovate with a toothed edge
    w = pow(sin(3.14159 * pow(y, 0.8)), 0.8) * 0.95 * (1.0 - 0.08 * abs(sin(y * 46.0)));
  } else {                     // ash / willow: long and slim
    w = pow(sin(3.14159 * y), 1.1);
  }
  float edge = w - ax;
  if (edge < 0.0) discard;
  // midrib + side veins, browned/dried rim, a few spots
  float mid = smoothstep(0.05, 0.0, ax) * (1.0 - 0.6 * y);
  float vein = smoothstep(0.06, 0.0, abs(fract((y - ax * 0.55) * 7.0) - 0.5) - 0.44) * smoothstep(0.03, 0.12, ax);
  vec3 c = vCol;
  c *= 1.0 - 0.18 * vein;
  c = mix(c, c * 1.5 + vec3(0.03, 0.03, 0.0), mid);
  float rim = (1.0 - smoothstep(0.0, 0.1, edge)) * 0.45;
  c = mix(c, vec3(0.20, 0.12, 0.04), rim);
  float sp = hh(floor(q.x * 9.0 + vK.y * 50.0) + floor(q.y * 9.0) * 17.0);
  c *= 1.0 - 0.25 * step(0.93, sp);
  // light: ambient + direct on the face + yellow-green glow when the sun shines through it
  vec3 lit = c * (0.32 + 0.6 * vK.z) + c * vec3(1.1, 1.3, 0.5) * 0.55 * vK.w;
  gl_FragColor = vec4(lit, 1.0);
}`;

const BOLT_VS = /* glsl */`
attribute vec2 aK;   // x: side -1..1, y: kind (0 core, 1 glow)
varying vec2 vK;
void main() { vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const BOLT_FS = /* glsl */`
uniform float uEnv;
varying vec2 vK;
void main() {
  float x = abs(vK.x);
  vec3 c;
  if (vK.y < 0.5) c = vec3(0.95, 0.97, 1.0) * 7.0 * pow(1.0 - x, 2.0);
  else c = vec3(0.50, 0.62, 1.0) * 0.8 * exp(-x * x * 4.0);
  gl_FragColor = vec4(c * uEnv, 1.0);
}`;

const FLARE_VS = /* glsl */`
attribute vec4 aK;    // x: position along sun->centre line, y: size (ndc-y), z: kind (0 glare, 1 ghost disc, 2 ring, 3 streak), w: intensity
uniform vec3 uSunW; uniform float uAspect; uniform float uVis;
varying vec2 vP; varying float vKind; varying float vI;
void main() {
  vec4 c = projectionMatrix * viewMatrix * vec4(cameraPosition + uSunW * 1000.0, 1.0);
  float ok = step(0.05, c.w);
  vec2 ndc = c.xy / max(c.w, 0.05);
  float edge = 1.0 - smoothstep(0.75, 1.35, max(abs(ndc.x), abs(ndc.y)));
  vec2 centre = ndc * aK.x;
  vec2 q = position.xy;
  vec2 sz = vec2(aK.y / uAspect, aK.y);
  if (aK.z > 2.5) sz.x *= 6.0;
  vec2 pos = centre + q * 2.0 * sz;
  vP = q * 2.0; vKind = aK.z;
  float k = aK.z < 0.5 ? 1.0 : edge;
  vI = aK.w * uVis * ok * k;
  gl_Position = vec4(pos, aK.z < 0.5 ? 0.99999 : 0.0, 1.0);   // glare sits at the far plane (hidden behind geometry), ghosts are not occluded
}`;
const FLARE_FS = /* glsl */`
varying vec2 vP; varying float vKind; varying float vI;
void main() {
  float r = length(vP);
  vec3 c = vec3(0.0);
  if (vKind < 0.5) {            // glare: soft halo + subtle star
    float a = exp(-r * r * 5.0) * 0.42 + exp(-r * 2.2) * 0.10;
    float ang = atan(vP.y, vP.x);
    a += pow(max(cos(ang * 3.0), 0.0), 24.0) * exp(-r * 3.0) * 0.05;
    c = vec3(1.0, 0.93, 0.78) * a;
  } else if (vKind < 1.5) {     // ghost disc
    c = vec3(1.0, 0.9, 0.75) * smoothstep(1.0, 0.6, r) * 0.05;
  } else if (vKind < 2.5) {     // ring
    c = vec3(0.9, 0.95, 1.0) * smoothstep(0.2, 0.0, abs(r - 0.82)) * 0.03;
  } else {                      // horizontal anamorphic streak
    c = vec3(1.0, 0.95, 0.9) * exp(-abs(vP.y) * 30.0) * smoothstep(1.0, 0.2, abs(vP.x)) * 0.05;
  }
  gl_FragColor = vec4(c * vI, 1.0);
}`;

// ----------------------------------------------------------------------- helpers
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const smooth = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

function quadGeo(extra) {
  const g = new THREE.InstancedBufferGeometry();
  const p = new THREE.PlaneGeometry(1, 1);
  g.setIndex(p.index); g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv);
  if (extra) extra(g);
  return g;
}
function seeds(n, seed) {
  const r = rng(seed), a = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) a[i] = r();
  return new THREE.InstancedBufferAttribute(a, 4);
}

// =============================================================================================
export function createWeather(ctx) {
  const { scene, camera, renderer, sun, sky, cfg, hf, heightTex } = ctx;
  const getPost = ctx.getPost || (() => null);
  const tier = cfg.tier;
  const COUNTS = { low: { rain: 3000, splash: 180, leaves: 200 }, medium: { rain: 8000, splash: 520, leaves: 500 }, high: { rain: 20000, splash: 1300, leaves: 1200 } }[tier];

  // base (sunny) values captured from the other systems so we only ever multiply them
  const base = {
    sunI: sun.intensity, env: scene.environmentIntensity, fog: U.uFogDensity.value, shadowR: sun.shadow.radius,
    amb: U.uSkyAmb.value.clone(),
    sunCol: U.uSunColor.value.clone(),
    exposure: (getPost() && getPost().tone && getPost().tone.exposure) || 1.1,
  };
  const du = sky.dome.material.uniforms;
  const baseDrift = du.uWind.value.clone();

  const cur = {}, from = {}, tgt = {};
  for (const k of KEYS) { cur[k] = STATES.sunny[k]; from[k] = cur[k]; tgt[k] = cur[k]; }
  let name = 'sunny', auto = false, tp = 1, dur = 1, clock = 0, autoT = 0;
  let wet = 0, lensWet = 0, leafAmt = 0;

  // ---------------------------------------------------------------- rain
  const rainGeo = quadGeo((g) => g.setAttribute('aS', seeds(COUNTS.rain, 1234)));
  rainGeo.instanceCount = 0;
  const rainMat = new THREE.ShaderMaterial({
    vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
    uniforms: { uT: U.uWxTime, uVel: { value: new THREE.Vector3(0, -9.5, 0) }, uPx: { value: 0.002 }, uCol: { value: new THREE.Color(0.6, 0.66, 0.74) }, uFlash: U.uLightning },
  });
  const rain = new THREE.Mesh(rainGeo, rainMat);
  rain.frustumCulled = false; rain.renderOrder = 1010; rain.visible = false; rain.name = 'wxRain';
  scene.add(rain);

  // road/pavement mask (1 byte per heightfield node) so splash rings only appear on hard surfaces
  const roadMask = (() => {
    const cols = hf.cols, rows = hf.rows, data = new Uint8Array(cols * rows);
    for (const r of (ctx.features && ctx.features.roads) || []) {
      if (r.tu || !r.p || r.p.length < 2) continue;
      const hw = (r._w || r.w || 4) / 2 + (r._pave || 0) + 0.3, rc = Math.ceil(hw / hf.res);
      for (let i = 0; i + 1 < r.p.length; i++) {
        const a = r.p[i], b = r.p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / (hf.res * 0.5)));
        for (let k = 0; k <= n; k++) {
          const x = a[0] + (b[0] - a[0]) * k / n, z = a[2] + (b[2] - a[2]) * k / n;
          const ci = Math.round((x - hf.x0) / hf.res), cj = Math.round((z - hf.z0) / hf.res);
          for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
            const ii = ci + di, jj = cj + dj;
            if (ii < 0 || jj < 0 || ii >= cols || jj >= rows) continue;
            if (Math.hypot(ii * hf.res + hf.x0 - x, jj * hf.res + hf.z0 - z) <= hw) data[jj * cols + ii] = 255;
          }
        }
      }
    }
    const t = new THREE.DataTexture(data, cols, rows, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return sent(t);
  })();

  // ---------------------------------------------------------------- splashes (ring + crown, one draw call)
  const splashGeo = (() => {
    const g = new THREE.InstancedBufferGeometry();
    const pos = [], idx = [], part = [];
    const quad = (pId) => {
      const o = pos.length / 3;
      pos.push(-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0);
      part.push(pId, pId, pId, pId);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    quad(0); quad(1); quad(2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    g.setIndex(idx);
    g.setAttribute('aS', seeds(COUNTS.splash, 777));
    g.instanceCount = 0;
    return g;
  })();
  const splashMat = new THREE.ShaderMaterial({
    vertexShader: SPLASH_VS, fragmentShader: SPLASH_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { uT: U.uWxTime, uR: { value: tier === 'low' ? 9 : 12 }, uHeight: { value: heightTex }, uRoad: { value: roadMask }, uNoise: U.uNoise, uWet: U.uWet, uGridOrigin: U.uGridOrigin, uGridSize: U.uGridSize, uGridRes: U.uGridRes, uCol: { value: new THREE.Color(0.8, 0.85, 0.92) }, uFlash: U.uLightning },
  });
  const splash = new THREE.Mesh(splashGeo, splashMat);
  splash.frustumCulled = false; splash.renderOrder = 1011; splash.visible = false; splash.name = 'wxSplash';
  scene.add(splash);

  // ---------------------------------------------------------------- leaves
  const leafGeo = new THREE.InstancedBufferGeometry();
  { const p = new THREE.PlaneGeometry(1, 1, 2, 2); leafGeo.setIndex(p.index); leafGeo.setAttribute('position', p.attributes.position); leafGeo.setAttribute('uv', p.attributes.uv); leafGeo.setAttribute('aS', seeds(COUNTS.leaves, 4242)); }
  leafGeo.instanceCount = 0;
  const leafMat = new THREE.ShaderMaterial({
    vertexShader: LEAF_VS, fragmentShader: LEAF_FS, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uT: U.uWxTime, uWind: U.uWind, uSpeed: { value: 2.2 }, uSun: { value: U.uSunDir.value }, uSunK: { value: 1 }, uPx: { value: 0.002 } },
  });
  const leaves = new THREE.Mesh(leafGeo, leafMat);
  leaves.frustumCulled = false; leaves.visible = false; leaves.name = 'wxLeaves';
  scene.add(leaves);

  // ---------------------------------------------------------------- lightning bolt (CPU-built once per strike)
  const MAXSEG = 80, MAXQ = MAXSEG * 2;
  const boltPos = new Float32Array(MAXQ * 4 * 3), boltK = new Float32Array(MAXQ * 4 * 2);
  const boltIdx = new Uint16Array(MAXQ * 6);
  for (let q = 0; q < MAXQ; q++) { const o = q * 4; boltIdx.set([o, o + 1, o + 2, o + 1, o + 3, o + 2], q * 6); }
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPos, 3).setUsage(THREE.DynamicDrawUsage));
  boltGeo.setAttribute('aK', new THREE.BufferAttribute(boltK, 2).setUsage(THREE.DynamicDrawUsage));
  boltGeo.setIndex(new THREE.BufferAttribute(boltIdx, 1));
  boltGeo.setDrawRange(0, 0);
  const boltMat = new THREE.ShaderMaterial({
    vertexShader: BOLT_VS, fragmentShader: BOLT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uEnv: { value: 0 } },
  });
  const bolt = new THREE.Mesh(boltGeo, boltMat);
  bolt.frustumCulled = false; bolt.renderOrder = 1012; bolt.visible = false; bolt.name = 'wxBolt';
  scene.add(bolt);

  // scratch (no per-frame allocation)
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const nodes = [];     // reused polyline scratch
  const segs = [];      // [ax,ay,az,bx,by,bz,w]
  for (let i = 0; i < MAXSEG; i++) segs.push(new Float32Array(7));
  let segN = 0;

  function addSeg(ax, ay, az, bx, by, bz, w) { if (segN >= MAXSEG) return; const s = segs[segN++]; s[0] = ax; s[1] = ay; s[2] = az; s[3] = bx; s[4] = by; s[5] = bz; s[6] = w; }
  // midpoint-displacement jagged line; pushes segments
  function jag(ax, ay, az, bx, by, bz, iters, disp, w, rnd) {
    nodes.length = 0; nodes.push([ax, ay, az], [bx, by, bz]);
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < nodes.length - 1; i += 2) {
        const a = nodes[i], b = nodes[i + 1];
        const m = [(a[0] + b[0]) / 2 + (rnd() - 0.5) * 2 * disp, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + (rnd() - 0.5) * 2 * disp];
        nodes.splice(i + 1, 0, m);
      }
      disp *= 0.55;
    }
    for (let i = 0; i < nodes.length - 1; i++) addSeg(nodes[i][0], nodes[i][1], nodes[i][2], nodes[i + 1][0], nodes[i + 1][1], nodes[i + 1][2], w);
    return nodes.length > 0 ? nodes[nodes.length - 1] : null;
  }
  function buildBolt(bx, bz, dist, seed) {
    const rnd = rng(seed);
    segN = 0;
    const gy = hf.sample(bx, bz);
    const topY = camera.position.y + 700 + rnd() * 500;
    const H = topY - gy;
    const sx = bx + (rnd() - 0.5) * H * 0.25, sz = bz + (rnd() - 0.5) * H * 0.25;
    // main channel: 5 doublings -> 32 segments; keep copies of nodes for branching
    nodes.length = 0;
    const main = [];
    {
      nodes.push([sx, topY, sz], [bx, gy, bz]);
      let disp = H * 0.10;
      for (let it = 0; it < 5; it++) {
        for (let i = 0; i < nodes.length - 1; i += 2) {
          const a = nodes[i], b = nodes[i + 1];
          nodes.splice(i + 1, 0, [(a[0] + b[0]) / 2 + (rnd() - 0.5) * 2 * disp, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + (rnd() - 0.5) * 2 * disp]);
        }
        disp *= 0.55;
      }
      for (const n of nodes) main.push(n);
    }
    for (let i = 0; i < main.length - 1; i++) addSeg(main[i][0], main[i][1], main[i][2], main[i + 1][0], main[i + 1][1], main[i + 1][2], 1);
    // branches (3 iterations -> 8 segs each)
    const nb = 4;
    for (let b = 0; b < nb; b++) {
      const k = 2 + Math.floor(rnd() * (main.length * 0.6));
      const n = main[k];
      const ang = rnd() * Math.PI * 2, len = H * (0.12 + rnd() * 0.22);
      jag(n[0], n[1], n[2], n[0] + Math.cos(ang) * len, n[1] - H * (0.12 + rnd() * 0.3), n[2] + Math.sin(ang) * len, 3, len * 0.18, 0.5, rnd);
    }
    // ribbons facing the camera
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    let q = 0;
    for (let i = 0; i < segN; i++) {
      const s = segs[i];
      v1.set(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
      v2.set((s[0] + s[3]) / 2 - cx, (s[1] + s[4]) / 2 - cy, (s[2] + s[5]) / 2 - cz);
      const d = v2.length();
      v3.crossVectors(v1, v2).normalize();
      for (let kind = 0; kind < 2; kind++) {
        const w = d * 0.0022 * s[6] * (kind === 0 ? 1 : 7.0);
        const o = q * 4;
        for (let j = 0; j < 4; j++) {
          const end = j >> 1, side = (j & 1) ? 1 : -1;
          const px = (end ? s[3] : s[0]) + v3.x * w * side, py = (end ? s[4] : s[1]) + v3.y * w * side, pz = (end ? s[5] : s[2]) + v3.z * w * side;
          boltPos[(o + j) * 3] = px; boltPos[(o + j) * 3 + 1] = py; boltPos[(o + j) * 3 + 2] = pz;
          boltK[(o + j) * 2] = side; boltK[(o + j) * 2 + 1] = kind;
        }
        q++;
      }
    }
    boltGeo.attributes.position.needsUpdate = true; boltGeo.attributes.aK.needsUpdate = true;
    boltGeo.setDrawRange(0, q * 6);
  }

  // ---------------------------------------------------------------- lens flare (high tier)
  let flare = null, flareVis = 0;
  if (tier === 'high') {
    const fg = new THREE.InstancedBufferGeometry();
    const p = new THREE.PlaneGeometry(1, 1);
    fg.setIndex(p.index); fg.setAttribute('position', p.attributes.position);
    const K = [
      [1.0, 0.55, 0, 1.0],
      [-0.35, 0.05, 1, 0.5], [-0.75, 0.09, 1, 0.35], [0.45, 0.04, 1, 0.45], [-1.25, 0.16, 2, 0.5], [0.8, 0.07, 1, 0.3], [1.0, 0.09, 3, 0.6],
    ];
    fg.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(K.flat()), 4));
    fg.instanceCount = K.length;
    const fm = new THREE.ShaderMaterial({
      vertexShader: FLARE_VS, fragmentShader: FLARE_FS, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uSunW: { value: U.uSunDir.value }, uAspect: { value: 1.6 }, uVis: { value: 0 } },
    });
    flare = new THREE.Mesh(fg, fm);
    flare.frustumCulled = false; flare.renderOrder = 1013; flare.visible = false; flare.name = 'wxFlare';
    scene.add(flare);
  }
  const cScr = new THREE.Color();
  function sunBlocked() {
    // coarse terrain horizon test toward the sun (buildings/trees are handled by the depth test on the glare quad)
    const sd = U.uSunDir.value, cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
    for (let t = 60; t < 3000; t *= 1.5) {
      if (hf.sample(cx + sd.x * t, cz + sd.z * t) > cy + sd.y * t - 2) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- lightning scheduling
  let strikeT = -1, strikeHold = false, nextStrike = 6, lightEnv = 0;
  const PULSES = [[0, 1.0, 0.07], [0.12, 0.5, 0.05], [0.21, 0.95, 0.10], [0.38, 0.35, 0.14], [0.55, 0.18, 0.18]];
  function envelope(t) {
    let v = 0;
    for (const p of PULSES) { const d = t - p[0]; if (d >= 0) v = Math.max(v, p[1] * Math.exp(-d / p[2]) * smooth(d / 0.012)); }
    return v;
  }
  function strike(opts = {}) {
    const rnd = Math.random;
    let az, dist;
    if (opts.inView) {
      camera.getWorldDirection(v1);
      az = Math.atan2(v1.z, v1.x) + (opts.offset != null ? opts.offset : (rnd() - 0.5) * 0.5);
      dist = opts.distance || 1500;
    } else {
      az = rnd() * Math.PI * 2;
      dist = opts.distance || (rnd() < 0.45 ? 800 + rnd() * 1400 : 2400 + rnd() * 3600);
    }
    const bx = camera.position.x + Math.cos(az) * dist, bz = camera.position.z + Math.sin(az) * dist;
    const visible = dist <= 2600;
    if (visible) buildBolt(bx, bz, dist, (Math.random() * 1e9) | 0);
    bolt.visible = visible;
    // direction to the strike (cloud base elevation ~ atan(900/dist))
    const el = Math.atan2(900, dist);
    U.uLightDir.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    strikeT = 0; strikeHold = !!opts.hold;
    emit({ type: 'lightning', distance: dist, azimuth: az, intensity: 0.6 + 0.4 * (1 - Math.min(1, dist / 6000)), visible });
  }

  // ---------------------------------------------------------------- state machine
  function set(n, seconds) {
    if (n === 'auto') {
      auto = true; autoT = HOLD[name] ? HOLD[name][0] + Math.random() * (HOLD[name][1] - HOLD[name][0]) : 200;
      info.auto = true; info.mode = 'auto';
      emit({ type: 'weather', name, auto: true, duration: 0 });
      return;
    }
    if (!STATES[n]) { console.warn('unknown weather', n); return; }
    // manual selection leaves auto mode unless called by the auto cycler itself
    if (!set._fromAuto) { auto = false; info.auto = false; }
    info.mode = auto ? 'auto' : n;
    name = n; info.name = n; info.target = n;
    for (const k of KEYS) { from[k] = cur[k]; tgt[k] = STATES[n][k]; }
    dur = Math.max(0, seconds);
    tp = dur <= 0 ? 1 : 0;
    if (dur <= 0) {
      for (const k of KEYS) cur[k] = tgt[k];
      wet = RAIN_LIKE.has(n) ? 1 : 0;
      lensWet = RAIN_LIKE.has(n) ? 1 : 0;
      leafAmt = 0;
    }
    emit({ type: 'weather', name: n, auto, duration: dur });
  }
  function autoNext() {
    const opts = NEXT[name] || [['sunny', 1]];
    let r = Math.random(), n = opts[opts.length - 1][0];
    for (const [k, w] of opts) { if ((r -= w) <= 0) { n = k; break; } }
    set._fromAuto = true;
    const d = 30 + Math.random() * 15;              // gradual, realistic change-over
    set(n, d);
    set._fromAuto = false;
    const h = HOLD[n] || [180, 240];
    autoT = d + h[0] + Math.random() * (h[1] - h[0]);
  }

  // ---------------------------------------------------------------- per-frame
  const gustPhase = Math.random() * 100;
  function update(dt, paused, speed = 0, drone = false) {
    if (paused) dt = 0;
    clock += dt;
    U.uWxTime.value = clock;

    // transition
    if (tp < 1) {
      tp = Math.min(1, tp + dt / Math.max(dur, 1e-3));
      for (const k of KEYS) {
        let e = smooth(tp);
        if (k === 'rain' || k === 'storm') e = tgt[k] > from[k] ? smooth((tp - 0.35) / 0.65) : smooth(tp / 0.55);
        cur[k] = from[k] + (tgt[k] - from[k]) * e;
      }
      info.transition = tp;
    }
    if (auto && dt > 0) { autoT -= dt; if (autoT <= 0) autoNext(); }

    // wetness: soaks quickly, dries slowly
    const wetT = clamp01(cur.rain * 1.8);
    if (dt > 0) wet += (wetT - wet) * Math.min(1, dt * (wetT > wet ? 0.12 : 0.012));
    lensWet += ((cur.rain > 0.15 ? 1 : 0) - lensWet) * Math.min(1, dt * (cur.rain > 0.15 ? 0.6 : 0.05));

    // wind with gusts
    const g = 0.55 * Math.sin(clock * 0.45 + gustPhase) + 0.30 * Math.sin(clock * 1.3 + gustPhase * 2.1) + 0.15 * Math.sin(clock * 3.1 + gustPhase * 0.7);
    const gustK = Math.max(0.2, 1 + cur.gust * g * 1.4);
    const wk = cur.wind * gustK;
    const th = 0.46 + 0.25 * Math.sin(clock * 0.05 + 2);
    U.uWind.value.set(Math.cos(th) * wk, Math.sin(th) * wk);
    leafAmt = smooth((wk - 1.8) / 2.0);

    // shared uniforms
    U.uWet.value = wet; U.uRain.value = cur.rain; U.uStorm.value = cur.storm; U.uCloudCover.value = cur.cover;
    U.uGrey.value = cur.grey; U.uOver.value = cur.over; U.uOverDark.value = cur.dark; U.uSunVis.value = cur.sunVis;
    U.uGreyCol.value.setRGB(cur.cr, cur.cg, cur.cb);

    // lightning
    if (cur.storm > 0.5 && dt > 0 && strikeT < 0) { nextStrike -= dt; if (nextStrike <= 0) { strike(); nextStrike = 3.5 + Math.random() * 9 / (0.5 + cur.storm); } }
    if (strikeT >= 0) {
      if (!strikeHold) strikeT += dt; else strikeT = 0.003;
      lightEnv = envelope(strikeT);
      if (strikeT > 0.9) { strikeT = -1; lightEnv = 0; bolt.visible = false; boltGeo.setDrawRange(0, 0); }
    }
    const flick = lightEnv * (0.85 + 0.15 * Math.sin(clock * 90));
    U.uLightning.value = flick * (0.35 + 0.65 * cur.storm);
    boltMat.uniforms.uEnv.value = lightEnv;

    // lights / environment / exposure / fog / ambient
    sun.intensity = base.sunI * cur.sunMul;
    U.uSunI.value = sun.intensity;
    sun.shadow.radius = base.shadowR * (0.7 + 1.6 * clamp01(cur.grey));
    const gk = clamp01(cur.grey), up = 1 + (LITE.on ? 0.42 : 0.60) * gk;   // up: eyes get used to a dull day, so the land under a grey sky is shown a little lighter than it is
    scene.environmentIntensity = base.env * cur.envMul * up + U.uLightning.value * 2.2;
    const post = getPost();
    if (post && post.tone) post.tone.exposure = base.exposure * cur.expMul;
    if (post && post.godrays) post.godrays.blendMode.opacity.value = clamp01(cur.sunVis) * (1 - cur.grey);
    U.uFogDensity.value = base.fog * cur.fogMul * U.uPlaceHaze.value * (LITE.on ? 1 + 1.6 * gk : 1);   // (the light way has no mist in its air: the haze stands in for it)
    U.uSkyAmb.value.copy(base.amb).lerp(cScr.setRGB(cur.cr * 2.2, cur.cg * 2.2, cur.cb * 2.2), gk * 0.7).multiplyScalar(up);
    // golden haze: the sun warmer and lower in feeling, its light also coming out of the air all round
    const hz = cur.haze * (1 - gk);
    U.uHaze.value = hz; U.uSunColor.value.copy(base.sunCol).lerp(GOLD, hz); sun.color.copy(U.uSunColor.value);
    U.uSkyAmb.value.lerp(cScr.setRGB(1.02 * U.uSkyAmb.value.g, 0.92 * U.uSkyAmb.value.g, 0.76 * U.uSkyAmb.value.g), hz * 0.8);
    // the air near the rider (render/air.js): mist between the trees and in the hollows, the sun's beams in it
    U.uAir.value.set(cur.air, cur.mist, 3.2 + 3.5 * gk, cur.wood); U.uBeam.value.set(cur.beam * (1 - gk), 0.62, 0.35 + 0.25 * gk, 0);
    U.uMistCol.value.copy(U.uGreyCol.value).multiplyScalar(1.18).lerp(cScr.setRGB(U.uSkyAmb.value.r * 0.40, U.uSkyAmb.value.g * 0.40, U.uSkyAmb.value.b * 0.40).lerp(GREYGOLD, hz * 0.7), 1 - gk);
    // the clouds' shadows drift the way the wind blows
    const cs = Math.hypot(U.uWind.value.x, U.uWind.value.y) || 1, cv = 5 * cur.drift * dt; U.uCloudAt.value.x -= U.uWind.value.x / cs * cv; U.uCloudAt.value.y -= U.uWind.value.y / cs * cv; U.uCloudAt.value.z = cur.shade;
    if (post && post.tone && post.tone.warm !== undefined) post.tone.warm = hz;
    U.uSkyAmb.value.r += U.uLightning.value * 0.8; U.uSkyAmb.value.g += U.uLightning.value * 0.95; U.uSkyAmb.value.b += U.uLightning.value * 1.5;

    // sky dome clouds
    du.uCover.value = cur.cover;
    du.uWind.value.copy(baseDrift).multiplyScalar(cur.drift);

    // ---- particles
    const rainA = cur.rain;
    rain.visible = rainA > 0.02;
    if (rain.visible) {
      const n = Math.floor(COUNTS.rain * Math.min(1, rainA));
      rainGeo.instanceCount = n;
      const wx = U.uWind.value.x, wz = U.uWind.value.y;
      rainMat.uniforms.uVel.value.set(wx * 0.7, -9.5, wz * 0.7);
      rainMat.uniforms.uPx.value = 2 / (camera.projectionMatrix.elements[5] * U.uDrawn.value.y);
      const gc = U.uGreyCol.value;
      rainMat.uniforms.uCol.value.setRGB(gc.r * 1.25 + 0.06, gc.g * 1.25 + 0.065, gc.b * 1.25 + 0.075);
    }
    splash.visible = rain.visible && (wet > 0.3 || rainA > 0.3);
    if (splash.visible) {
      splashGeo.instanceCount = Math.floor(COUNTS.splash * Math.min(1, rainA));
      const gc = U.uGreyCol.value;
      splashMat.uniforms.uCol.value.setRGB(gc.r * 1.9 + 0.22, gc.g * 1.9 + 0.24, gc.b * 1.9 + 0.27);
    }
    leaves.visible = leafAmt > 0.02;
    if (leaves.visible) {
      leafGeo.instanceCount = Math.floor(COUNTS.leaves * leafAmt);
      leafMat.uniforms.uSpeed.value = 1.1 + 0.55 * wk;
      leafMat.uniforms.uSunK.value = clamp01(cur.sunMul * 1.1);
    }

    // lens flare
    if (flare) {
      const want = clamp01((cur.sunVis - 0.5) * 2) * (1 - cur.grey);
      flare.visible = want > 0.02;
      if (flare.visible) {
        if ((frameNo++ & 7) === 0) flareBlocked = sunBlocked();
        flareVis += ((flareBlocked ? 0 : want) - flareVis) * Math.min(1, dt * 4 + 0.02);
        flare.material.uniforms.uVis.value = flareVis * 0.8;
        flare.material.uniforms.uAspect.value = camera.aspect;
      }
    }

    // screen drops
    lensState.time = clock;
    lensState.amount = (0.32 + 0.18 * cur.storm) * lensWet * clamp01(cur.rain * 1.3) * (1 - 0.3 * clamp01(speed / 14)) * (drone ? 0.35 : 1);

    // public info
    info.rain = cur.rain; info.wet = wet; info.storm = cur.storm; info.cloudCover = cur.cover; info.overcast = cur.over;
    info.wind = wk; info.windVec[0] = U.uWind.value.x; info.windVec[1] = U.uWind.value.y; info.lightning = U.uLightning.value;
    info.sunVis = cur.sunVis; info.leaves = leafAmt;
  }
  let frameNo = 0, flareBlocked = false;

  const api = { update, set, strike, cur,
    releaseStrike() { strikeHold = false; },
    get lens() { return lensState; } };
  inst = api;
  // a made-up world has one weather, its own
  if (ctx.mood) { STATES.world = { ...STATES.sunny, ...ctx.mood.weather }; set('world', 0); pending = null; api.set = () => {}; return api; }
  // initial state (optionally from ?wx=)
  const q = new URLSearchParams(location.search).get('wx');
  if (pending) { const [n, s] = pending; pending = null; set(n, s); }
  else if (q && (STATES[q] || q === 'auto')) { if (q === 'auto') { set('sunny', 0); set('auto', 0); } else set(q, 0); }
  else { set('golden', 0); set('auto', 0); }   // every ride starts in the best light
  return api;
}
