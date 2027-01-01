// The ground of a made-up world: what its grass, its meadows, its rock and its road look like, and what has fallen on them.
// The game's own paints (world/terrain.js, roads.js, grass.js, plants.js, ground.js, litepaint.js) stay as they are; a world puts its own words in a few
// places of them, before any of them is handed to the graphics card. The real rides never come here.
//
// A world gives: map (Uint8Array, four numbers for every reading of its land, which its own paints may read as uSoil: r what has fallen from the trees,
// g flowers, b and a whatever the world likes) and pieces of GLSL:
//   grass   vec3 soilGrass(vec3 g, vec4 a, vec4 b, vec4 c, float rough)        the colour of the grass (noises at 260, 41 and 7.3 m)
//   land    void soilLand(vec3 w, vec2 uv, vec3 N, float px, vec4 sa, vec4 sb, vec4 n1, vec4 n2, vec4 n3, vec4 n4, inout vec3 alb, inout float veg, inout float rgh)
//   road    void soilRoad(vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, inout vec3 c, inout float rough)
//   blade   vec4 soilBlade(vec2 p)                                             the colour of what flowers at the tips of the grass here, and how much of it does
//   flower  bool soilFlower(vec2 p, vec4 m, vec4 r, out float R, out float H, out float notch, out float cup, out vec3 petal, out vec3 mid)
//   litter  { tint: GLSL vec3, size: GLSL float, much: GLSL float soilLitter(vec2 p), air: how many of them are still on their way down }
//   shade   how much of the sky's light reaches a place that high ground shuts in all round (0..1; the real rides: 0)
//   air     { glsl, call, uniforms }   what lies between the eye and a place, where that is not air (under the sea): call(col, haze) -> GLSL for the finished colour, glsl the words it needs
import * as THREE from 'three';
import { SOIL, U, CALM_GLSL, GO_GLSL } from '../world/shared.js';
import { GROUND } from '../world/ground.js';
import { COLS } from './lay.js';
import { WAKE, WAKE_GLSL } from './wake.js';

const COMMON = /* glsl */`
uniform sampler2D uSoil; ${WAKE_GLSL} ${CALM_GLSL}
vec4 soHash(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
// petals lying about, each one where they are near, their colour further off: rgb, and in a how much of the ground they cover. much 0..1, px metres to a pixel
vec4 soPetals(vec2 p, float much, float px, vec3 c0, vec3 c1, int layers) {
  if (much < 0.01) return vec4(0.0);
  vec4 n = texture2D(uNoise, p / 5.3); float drift = clamp(much * (0.20 + 1.55 * smoothstep(0.36, 0.66, n.g * 0.62 + texture2D(uNoise, p / 1.07).r * 0.38)), 0.0, 1.0), near = (1.0 - smoothstep(0.010, 0.040, px)) * (1.0 - 0.62 * smoothstep(0.04, 0.15, uStep)), hit = 0.0; vec3 c = mix(c0, c1, n.b), own = c;
  if (near > 0.0) for (int k = 0; k < layers; k++) {
    float s = 0.030 + 0.010 * float(k); vec2 q = (k == 1 ? mat2(0.8, 0.6, -0.6, 0.8) * p : k == 2 ? mat2(0.28, 0.96, -0.96, 0.28) * p : p) / s + float(k) * 17.3, id = floor(q); vec4 h = soHash(mod(id, 4096.0)); if (h.x > drift * 0.92) continue;
    vec2 f = q - id - 0.5 - (h.yz - 0.5) * 0.40; float a = h.w * 6.2832, ca = cos(a), sa = sin(a); f = vec2(ca * f.x - sa * f.y, sa * f.x + ca * f.y);
    float d = length(vec2(f.x / 0.36, f.y / (0.235 + 0.26 * f.x))) + 0.45 * smoothstep(0.17, 0.36, f.x) * (1.0 - smoothstep(0.0, 0.07, abs(f.y))), e = px / s * 1.5 + 0.08, m = 1.0 - smoothstep(1.0 - e, 1.0 + e, d);   // wide at one end, with a small notch in it
    own = mix(own, mix(c0, c1, h.y) * (0.78 + 0.42 * h.z), m); hit = max(hit, m);
  }
  return vec4(mix(c, own, near), mix(drift * 0.66, hit, near));
}
// the same on the road, u along it and v across: ridden over fast they draw out into lines, each longer than what goes by between two pictures, so that it moves and does not flicker
vec4 soPetalsRoad(vec2 p, float u, float v, float much, float px, vec3 c0, vec3 c1, int layers) {
  float k = smoothstep(0.030, 0.095, uStep); if (much < 0.01) return vec4(0.0); if (k <= 0.0) return soPetals(p, much, px, c0, c1, layers);
  vec4 n = texture2D(uNoise, p / 5.3); float drift = clamp(much * (0.20 + 1.55 * smoothstep(0.36, 0.66, n.g)), 0.0, 1.0), near = 1.0 - smoothstep(0.010, 0.040, px), a = drift * 0.50; vec3 c = mix(c0, c1, n.b);
  if (near > 0.0) for (int i = 0; i < 2; i++) { float w = 0.030 + 0.017 * float(i), x = v / w + 0.37 * float(i), r = floor(x); vec4 b = soHash(vec2(r + 300.0, 7.0 + float(i))); float y = u / (0.62 + 0.25 * b.y) + b.x * 9.0; vec4 h = soHash(mod(vec2(r + 300.0, floor(y)), 2048.0)); if (h.x > drift) continue;
    float m = (1.0 - smoothstep(0.16, 0.34, abs(fract(x) - 0.5 - 0.20 * (h.y - 0.5)))) * (1.0 - smoothstep(0.24, 0.48, abs(fract(y) - 0.5))) * near * (0.30 + 0.30 * h.z); c = mix(c, mix(c0, c1, h.w) * 1.04, m); a = max(a, drift * 0.50 + m * 0.62); }
  vec4 s = vec4(c, min(a, 1.0)); if (k >= 1.0) return s; return mix(soPetals(p, much, px, c0, c1, layers), s, k);
}
`;

// the sun on a road in the light way, with the shade drawn out along the way one goes (GO_GLSL)
const LIGHT_GO = /* glsl */`${GO_GLSL}
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
uniform mat4 sunShadowMatrix[ NUM_SUN_LIGHT_SHADOWS * 2 ];
#endif
float ltSunGo(float land, float things) {
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
    float s = 1.0, f = clamp(vLs.w, 0.0, 1.0); if (receiveShadow && f < 1.0) { vec3 d = mat3(sunShadowMatrix[ 0 ]) * goBy(vAerialWorld) / 6.0; s = 0.0; for (int i = 0; i < 6; i++) s += texture(sunShadowMap[ 0 ], vLs.xyz + d * (float(i) - 2.5)); s /= 6.0; } return land * mix(s, things, f);
  #else
    return land * things;
  #endif
}`;

// a piece of a paint, exactly once; a paint that has changed must not lose its world's words without anybody noticing
const put = (t, a, b, name) => { const i = t.indexOf(a); if (i < 0 || t.indexOf(a, i + 1) >= 0) throw new Error('soil: ' + name); return t.slice(0, i) + b + t.slice(i + a.length); };

/** before any material of the ground is made */
export function dressSoil({ map, grass, land, road, blade, flower, litter, uniforms, air = null, shade = 0 }) {
  if (air) Object.assign(U, air.uniforms);
  const tex = new THREE.DataTexture(map, COLS, COLS, THREE.RGBAFormat, THREE.UnsignedByteType); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  GROUND.uSoil = { value: tex }; Object.assign(GROUND, WAKE, uniforms);   /* (uniforms: what else its paints ask for) */ SOIL.still = { uStep: { value: 0 }, ...Object.fromEntries(Object.entries(WAKE).map(([k, u]) => [k, { value: u.value.map((v) => v.clone()) }])) };   // (still: the light way paints its land once, as it is when everything is awake)
  const common = COMMON.replaceAll('uniform sampler2D uNoise;', ''), done = new Set();
  SOIL.done = done;
  SOIL.text = (t) => {
    if (t.includes('vec3 grassTone(vec4 a, vec4 b, vec4 c, float rough) {') && grass) {
      t = put(t, 'vec3 grassTone(vec4 a, vec4 b, vec4 c, float rough) {', grass + '\nvec3 grassTone(vec4 a, vec4 b, vec4 c, float rough) {', 'grass'); t = put(t, 'return mix(g, vec3(0.152, 0.140, 0.0680), rough * (0.20 + 0.32 * b.b));', 'return soilGrass(mix(g, vec3(0.152, 0.140, 0.0680), rough * (0.20 + 0.32 * b.b)), a, b, c, rough);', 'grass end'); done.add('grass');
    }
    if (t.includes('void terrainSurface(vec3 w) {') && land) {
      t = put(t, 'void terrainSurface(vec3 w) {', common + land + '\nvoid terrainSurface(vec3 w) {', 'land');
      t = put(t, '  tNw = normalize(N + vec3(slope.x, 0.0, slope.y) * (1.0 - blades));', '  soilLand(w, uv, N, fw, sa, sb, n1, n2, n3, n4, alb, veg, rgh);\n  tNw = normalize(N + vec3(slope.x, 0.0, slope.y) * (1.0 - blades));', 'land end'); if (shade) t = put(t, '  tAO = nt.a;', `  tAO = mix(${shade.toFixed(3)}, 1.0, nt.a);`, 'shade'); done.add('land');
    }
    if (shade && t.includes('ltAO = nt.a;')) t = put(t, 'ltAO = nt.a;', `ltAO = mix(${shade.toFixed(3)}, 1.0, nt.a);`, 'light shade');
    if (t.includes('void roadSurface(vec3 w) {') && road) {
      t = put(t, 'void roadSurface(vec3 w) {', common + road + '\nvoid roadSurface(vec3 w) {', 'road');
      t = put(t, '  // oil drips / tar bleed along the lane centres', '  if (drive) { soilRoad(w, u, v, hw, px, n2, n3, n5, asph, photoRough); tar = 0.0; rSl = vec2(0.0); rDry = 0.3; track = 0.0; }\n', 'road end'); t = put(t, 'float oil = smoothstep(0.72, 0.9, n3.r) * lane;', 'float oil = 0.0;', 'oil'); t = put(t, 'if (vRoad.w < 3.5 && vMark > 0.5 && hw > 2.0) {', 'if (false) {', 'gullies'); t = put(t, 'if (rural && vMark > 0.5 && hw > 1.6) {', 'if (false) {', 'edges'); t = '#define HB_GO\n' + put(put(t, 'getSunLightInfo( sunLight, directLight );', 'hbGo = goBy(vAerialWorld); getSunLightInfo( sunLight, directLight );', 'road shade'), 'void roadSurface(vec3 w) {', `${GO_GLSL}void roadSurface(vec3 w) {`, 'road shade words'); done.add('road');
    }
    if (t.includes('if (vMark > 0.75) {') && t.includes('float g = vGw.z > 1.5 ? abs(vGw.x) : 99.0, paint = 0.0;') && road) {   // the light way's roads
      t = put(t, 'void main() {\n  vec4 diffuseColor', common + road + '\nvoid main() {\n  vec4 diffuseColor', 'light road'); t = put(t, 'float g = vGw.z > 1.5 ? abs(vGw.x) : 99.0, paint = 0.0;', '{ float r_ = 0.9; soilRoad(w, u, v, hw, f * 1.4, n2, n, texture2D(uNoise, w.xz / 0.37), c, r_); }\n      float g = vGw.z > 1.5 ? abs(vGw.x) : 99.0, paint = 0.0;', 'light road end'); t = put(put(t, 'ltSunAt(ltLand, ltThings)', 'ltSunGo(ltLand, ltThings)', 'light road shade'), 'void main() {\n  vec4 diffuseColor', `${LIGHT_GO}\nvoid main() {\n  vec4 diffuseColor`, 'light road shade words'); done.add('light road');
    }
    if (t.includes('const bool FEW = true;') && blade) {
      t = put(t, 'void main() {', common + blade + '\nvoid main() {', 'blade'); t = put(t, '  hw = max(hw, 0.46 * dist * uPix);', '  vec4 soB = soilBlade(rz); hw *= 1.0 + 1.1 * soB.a;\n  hw = max(hw, 0.46 * dist * uPix);', 'blade wide');
      t = put(t, '  // light: sun on the side we see', '  alb = mix(alb, soB.rgb * (0.72 + 0.5 * r.x), soB.a * smoothstep(0.22, 0.50, t) * mix(0.62, 1.0, step(r.w, 0.92)));\n\n  // light: sun on the side we see', 'blade colour'); done.add('blade');
    }
    if (t.includes('bool wild = m.z > 0.5;') && flower) {
      const a = t.indexOf('  bool wild = m.z > 0.5;'), b = t.indexOf('  R *= (0.80 + 0.45 * r.x) * s;'); if (a < 0 || b < a) throw new Error('soil: flowers');
      t = t.slice(0, a) + '  float R, H, notch, cup; vec3 petal, mid; if (!soilFlower(rz, m, r, R, H, notch, cup, petal, mid)) return;\n' + t.slice(b); t = put(t, 'void main() {', common + flower + '\nvoid main() {', 'flower'); done.add('flower');
    }
    if (t.includes('float wood = woodAt(rz, 7.0);') && litter) {
      t = put(t, 'void main() {', common + litter.much + '\nvoid main() {', 'litter'); t = put(t, 'float wood = woodAt(rz, 7.0);', 'float wood = soilLitter(rz);', 'litter much'); t = put(t, 'step(0.978, r.w)', `step(${(1 - litter.air).toFixed(3)}, r.w)`, 'litter air');
      t = put(t, 'mix(0.052, 0.105, r.x * r.x)', litter.size, 'litter size'); t = put(t, 'vTint = mix(vec3(0.40, 0.36, 0.34), vec3(1.05, 1.0, 0.95), r.x * 0.75 + 0.25 * q2);', `vTint = 4.0 + ${litter.tint};`, 'litter tint'); done.add('litter');
    }
    if (t.includes('vec3 alb = a.rgb * vTint * (1.0 - 0.24 * uWet);') && litter) t = put(t, 'vec3 alb = a.rgb * vTint * (1.0 - 0.24 * uWet);', 'vec3 alb = (vTint.r > 3.0 ? vTint - 4.0 : a.rgb * vTint) * (1.0 - 0.24 * uWet);', 'litter paint');
    if (air) for (const [a, col] of [['applyAerial(gl_FragColor.rgb, vAerialWorld);', 'gl_FragColor.rgb'], ['ltC * vLk + vLf', 'ltC']]) if (t.includes(a)) {
      const own = a.replace(';', ''), has = (type, name) => new RegExp('uniform\\s+(?:(?:highp|mediump|lowp)\\s+)?' + type + '\\s[^;]*\\b' + name + '\\b').test(t); t = put(t, own, air.call(col, own), 'air');
      t = put(t, 'void main() {', `${has('sampler2D', 'uNoise') ? '' : 'uniform sampler2D uNoise;\n'}${has('float', 'uWxTime') ? '' : 'uniform float uWxTime;\n'}${air.glsl}\nvoid main() {`, 'air words'); done.add('air'); break;
    }
    return t;
  };
  return { done };
}
