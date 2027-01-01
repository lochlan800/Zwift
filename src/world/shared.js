import * as THREE from 'three';

// The light way of drawing (render/lite.js): on is set before anything is built
export const LITE = { on: false, patch: null, sky: null, soft: (mesh) => mesh };

// Uniforms shared by every custom/patched material (same objects => one update).
export const U = {
  uTime: { value: 0 },
  uNz: { value: 0 },                                  // moves the grain of soft shadows and fading things on from frame to frame (render/temporal.js puts the frames together)
  uDrawn: { value: new THREE.Vector2(1280, 720) },    // the size of the picture the scene is drawn into (the one on the screen can be bigger)
  uFine: { value: new THREE.Vector2(1, 0) },          // how wide a pixel of the screen is, measured in those the scene is drawn with; the same in steps of the pictures' smaller copies
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSkyLUT: { value: null },
  uFogDensity: { value: 0.00013 },
  uPlaceHaze: { value: 1 },   // location-aware haze multiplier (render/placetune.js via AdaptiveQuality); weather applies it
  uFogFalloff: { value: 0.0045 },
  uFogBase: { value: 20 },
  uNoise: { value: null },
  uWind: { value: new THREE.Vector2(0.8, 0.4) },
  uShadowBake: { value: null },
  uGridOrigin: { value: new THREE.Vector2() },
  uGridSize: { value: new THREE.Vector2() },
  uGridRes: { value: 4 },
  uBakeFade: { value: new THREE.Vector2(180, 260) },
  uSkyAmb: { value: new THREE.Color(0.5, 0.6, 0.8) },
  uSunI: { value: 8.5 },
  uRiderPos: { value: new THREE.Vector3(0, -1e5, 0) },
  // ---- WEATHER (written only by world/weather.js; everyone else just reads) ----
  uWxTime: { value: 0 },                              // weather clock (frozen while paused)
  uWet: { value: 0 },                                 // 0..1 surface wetness (puddles grow with it)
  uRain: { value: 0 },                                // 0..1 rain intensity (drives ripples)
  uMirror: { value: 0 },                              // 1: the finishing pass lays the mirror picture over wet roads (render/wet.js), 0: the materials do it
  uStorm: { value: 0 },                               // 0..1 storminess
  uCloudCover: { value: 0.3 },                        // 0..1 cumulus cover (informational; sky reads its own)
  uLightning: { value: 0 },                           // 0..1 flash envelope (with flicker)
  uLightDir: { value: new THREE.Vector3(0, 0.5, 1) }, // direction of the current strike
  uGrey: { value: 0 },                                // 0 clear .. 1 overcast: sky/fog flatten to uGreyCol
  uGreyCol: { value: new THREE.Color(0.5, 0.55, 0.62) },
  uOver: { value: 0 },                                // overcast cloud sheet coverage
  uOverDark: { value: 0 },                            // 0 pale grey .. 1 charcoal
  uSunVis: { value: 1 },                              // sun disc / glare visibility
  uHaze: { value: 0 },                                // 0..1 golden haze: warm glowing air, thickest towards the sun
  uCloudMap: { value: null },                         // (the noise picture again) shadows of the clouds, drifting over the land further off
  uCut: { value: new THREE.Vector4(0, 5, 0, 0) },     // side camera: how much (0..1) of what stands between it and the rider is taken away, how far away the rider is, the ground there
  uCloudAt: { value: new THREE.Vector3(0, 0, 0) },    // how far they have drifted (m), how dark they are
  uAir: { value: new THREE.Vector4(0, 0, 4, 0) },     // the air near the rider (render/air.js), share of light lost per metre: everywhere, low mist, how high that reaches (m), in woods
  uAirFlat: { value: new THREE.Vector4(0, 0.08, 0.35, 0) },   // the same air where it is not worked out place by place (simpler devices): share of light lost per metre near the ground, 1 / how high it reaches, how much of it there is far away, how high the camera is in it
  uBeam: { value: new THREE.Vector4(0, 0.6, 0.5, 0) },  // the sun's beams in it: how bright, how much of the light goes straight on; how much of the mist there is far away
  uMistCol: { value: new THREE.Color(0.5, 0.55, 0.6) },
  uGo: { value: new THREE.Vector3() }, uGoAt: { value: new THREE.Vector4() },   // made-up worlds: how far and which way the shade on the road is drawn out while one rides; where the rider's own shadow lies (see GO_GLSL)
  uStep: { value: 0 },                                // made-up worlds: how many metres of road go by from one picture to the next (see CALM_GLSL)
  uEdge: { value: 0 },                                // made-up worlds: a thin bright edge of sunlight round the riders when the sun stands behind them (ride/figure.js); the real rides have none
};

// A pattern that lies across the road (boards, rows of stones, petals) flickers in front of whoever rides over it, and the faster the worse: it hurts the eyes. A film does not show it
// either, there it runs together. calm(every): how much of a pattern that comes again every so many metres may still be seen at this speed; 1 standing still. Lines along the road stay.
// flagsAt(p, size): big worn flagstones of all shapes; no joint runs right across the road, so they stay quiet. p: metres along, metres across. Gives: metres to the nearest joint,
// two numbers 0..1 of the stone's own, and how far that joint lies across the road (those run together at speed, the ones along the road stay)
// Shade of leaves on the road runs by under the wheels: light, dark, light, dark, faster than the pictures follow each other. A film camera draws it out along the way it goes, and so
// does this: goBy(w) = by how much (metres, a direction). Not the shadow of the rider, who comes along: uGoAt = where the rider is (x, z), and from there to where the shadow ends.
export const GO_GLSL = /* glsl */`uniform vec3 uGo; uniform vec4 uGoAt;
vec3 goBy(vec3 w) { vec2 p = w.xz - uGoAt.xy; float k = clamp(dot(p, uGoAt.zw) / max(dot(uGoAt.zw, uGoAt.zw), 1e-4), 0.0, 1.0); return uGo * smoothstep(0.75, 2.0, distance(p, uGoAt.zw * k)); }
`;
export const CALM_GLSL = /* glsl */`uniform float uStep; float calm(float every) { return 1.0 - smoothstep(0.14, 0.42, uStep / every); }
vec4 flagsAt(vec2 p, float size) {
  vec2 q = p / size, i = floor(q), a = vec2(9.0), b = vec2(9.0), id = vec2(0.0); q -= i;
  for (int k = 0; k < 9; k++) { vec2 g = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0), c = i + g, h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453), r = g + 0.13 + 0.74 * h - q;
    if (dot(r, r) < dot(a, a)) { b = a; a = r; id = h; } else if (dot(r, r) < dot(b, b)) b = r; }
  vec2 n = normalize(b - a); return vec4(size * dot(0.5 * (a + b), n), id, abs(n.x));
}
// hewn stones in long rows along the road (p: metres along it, metres across it; wide: one row; pa, pc: how many metres a point of the picture covers along and across)
// -> how dark the joint is here 0..1, two numbers 0..1 of the stone's own, how near its middle one is
vec4 slabAt(vec2 p, float wide, float pa, float pc) {
  float y = p.y / wide + 40.0, r = floor(y), fy = y - r, hr = fract(sin(r * 12.9898 + 4.1) * 43758.5453), L = wide * (1.55 + 0.95 * hr), x = p.x / L + hr * 7.0 + 300.0, c = floor(x), fx = x - c; vec2 h = fract(sin(vec2(c * 127.1 + r * 311.7, c * 269.5 + r * 183.3)) * 43758.5453);
  float dy = min(fy, 1.0 - fy) * wide, dx = min(fx, 1.0 - fx) * L, kc = max(pc * 0.75, 0.005), ka = max(pa * 0.75, 0.005), q = calm(L * 0.8); float j = max((1.0 - smoothstep(0.011 - kc, 0.011 + kc, dy)) * min(1.0, 0.013 / kc), (1.0 - smoothstep(0.011 - ka, 0.011 + ka, dx)) * min(1.0, 0.013 / ka) * q);
  float far = (1.0 - smoothstep(0.25, 0.9, pa / L)) * q; return vec4(j, 0.5 + (h.x - 0.5) * far, h.y * far, smoothstep(0.0, 0.09, min(dx + 1.0 - q, dy)));
}`;

// GLSL: air full of golden haze. d: where we look, s: where the sun is. How bright the air is there, and how much of the sky it hides
export const HAZE_GLSL = /* glsl */`
vec3 hazeAir(vec3 d, vec3 s) {
  float g = acos(clamp(dot(d, s), -1.0, 1.0)), wide = exp(-g * g / 1.1), mid = exp(-g * g / 0.13);
  float low = exp(-max(d.y, 0.0) / 0.22);
  return mix(mix(vec3(0.40, 0.555, 0.80), vec3(0.86, 0.825, 0.775), low), vec3(1.20, 1.00, 0.735), wide) + vec3(1.05, 0.78, 0.44) * mid;
}
float hazeHides(float y) { return mix(0.30, 0.97, exp(-max(y, 0.0) / 0.17)); }
`;

// the colour of the sky in a direction (never lower than just above the horizon). The light way of drawing puts one look at a small picture in its place (render/lite.js: SKY_DOME)
export const SKY_LUT_GLSL = /* glsl */`vec3 skyLUT(vec3 d) {
  d = normalize(vec3(d.x, max(d.y, 0.07), d.z));
  vec3 c = texture2D(uSkyLUT, equirectUv(d)).rgb * vec3(0.97, 0.99, 1.05);
  // WEATHER: overcast/storm haze colour (identical grade in the sky dome so the horizon seam vanishes)
  c = mix(c, hazeAir(d, uSunDir), hazeHides(d.y) * uHaze);
  c = mix(c, uGreyCol * (1.12 + 0.3 * (1.0 - d.y)), uGrey);
  c += vec3(0.55, 0.65, 1.0) * uLightning * 0.45 * (0.3 + uGrey);
  return c;
}
`;

// GLSL: aerial perspective / exponential height fog using a sky colour LUT
// (equirect, rendered from the same Preetham sky as the background) so the
// distant terrain dissolves exactly into the horizon colour.
export const AERIAL_GLSL = /* glsl */`
uniform sampler2D uSkyLUT;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uFogDensity;
uniform float uFogFalloff;
uniform float uFogBase;
uniform float uGrey;      // WEATHER: overcast flattening of sky/fog colour
uniform vec3 uGreyCol;
uniform float uLightning;
uniform float uHaze;
uniform vec4 uAirFlat;
${HAZE_GLSL}
${SKY_LUT_GLSL}float aerialAmount(vec3 wpos, out vec3 rd, out float dist) {
  vec3 v = wpos - cameraPosition;
  dist = length(v);
  rd = v / max(dist, 1e-3);
  float b = uFogFalloff;
  float ry = rd.y;
  ry = abs(ry) < 1e-4 ? 1e-4 : ry;
  float f = uFogDensity * exp(-(cameraPosition.y - uFogBase) * b) * (1.0 - exp(-dist * ry * b)) / (ry * b);
  if (uHaze > 0.0) { float m = max(dot(rd, uSunDir), 0.0); f *= 1.0 + uHaze * (0.5 * m + 1.6 * m * m * m * m); }   // looking into the sun the haze is thickest
  if (uAirFlat.x > 0.0) { float n = min(dist, 130.0), x = clamp(rd.y * n * uAirFlat.y, -uAirFlat.w, 40.0); f += uAirFlat.x * exp(-uAirFlat.w) * ((abs(x) < 1e-3 ? 1.0 : (1.0 - exp(-x)) / x) * n + uAirFlat.z * max(dist - 130.0, 0.0) * exp(-max(x, 0.0))); }
  return 1.0 - exp(-max(f, 0.0));
}
vec3 applyAerial(vec3 col, vec3 wpos) {
  vec3 rd; float dist;
  float t = aerialAmount(wpos, rd, dist);
  vec3 fc = skyLUT(rd);
  // keep the near-sun inscatter from veiling nearby objects (LUT is very bright there)
  float fl = dot(fc, vec3(0.2126, 0.7152, 0.0722));
  fc *= min(1.0, 1.3 / max(fl, 1e-4));
  // slight blue extinction tint of mid-distance before full haze
  col *= mix(vec3(1.0), mix(vec3(0.86, 0.93, 1.06), vec3(1.0, 0.95, 0.88), uHaze), clamp(t * 1.6, 0.0, 1.0));
  return mix(col, fc, t);
}
`;

// The scene can be drawn with fewer pixels than the screen has (render/temporal.js puts several such pictures together): surfaces then have to
// show what belongs to the pixels of the screen, or they stay soft. So everything that asks how much of a surface fits into one pixel gets the
// smaller number, and pictures are read from a sharper copy. (Every fragment shader with textures starts with this.)
export const FINE_GLSL = `
#ifndef HB_FINE
#define HB_FINE
uniform vec2 uFine;
#undef texture2D
#define texture2D(s, u) texture(s, u, uFine.y)
#define dFdx(p) (dFdx(p) * uFine.x)
#define dFdy(p) (dFdy(p) * uFine.x)
#define fwidth(p) (fwidth(p) * uFine.x)
#endif
`;
export const GRAIN_GLSL = '#ifndef HB_NZ\n#define HB_NZ\nuniform float uNz;\n#endif';
// Screen-door fade for things that get too close to the camera or sit between camera and rider
export const OCC_GLSL = /* glsl */`
uniform vec3 uRiderPos;
${GRAIN_GLSL}
float ign(vec2 p) { p += uNz; return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float occFade(vec3 w) {
  vec3 v = w - cameraPosition;
  float a = smoothstep(0.8, 2.0, length(v));   // only what the camera is about to run into
  vec3 cr = uRiderPos + vec3(0.0, 1.0, 0.0) - cameraPosition;
  float L = length(cr);
  vec3 d = cr / max(L, 1e-3);
  float t = dot(v, d);
  if (t > 0.0 && t < L - 1.2) a = min(a, smoothstep(0.7, 1.8, length(v - d * t)));
  return a;
}
`;
// People, and what they hold, are taken away whole and not cut open: somebody right in front of the lens, or between it and the rider. w: their waist
// (after OCC_GLSL)
export const STAND_GLSL = /* glsl */`
float standFade(vec3 w) {
  vec3 v = w - cameraPosition; float a = smoothstep(1.0, 1.9, length(vec3(v.x, max(abs(v.y) - 0.9, 0.0), v.z)));
  vec2 r = uRiderPos.xz - cameraPosition.xz; float L = max(length(r), 1e-3); r /= L; float t = dot(v.xz, r);
  if (t > 0.0 && t < L - 1.0) a = min(a, max(smoothstep(0.45, 1.0, abs(v.x * r.y - v.z * r.x)), smoothstep(1.3, 1.9, mix(cameraPosition.y, uRiderPos.y + 1.0, t / L) - w.y)));   // (a camera high up looks over their heads)
  return a;
}
`;

// Shared grid helpers (terrain textures)
export const GRID_GLSL = /* glsl */`
uniform vec2 uGridOrigin;
uniform vec2 uGridSize;
uniform float uGridRes;
uniform sampler2D uShadowBake;
uniform vec2 uBakeFade;
uniform sampler2D uCloudMap;
uniform vec3 uCloudAt;
vec2 gridUV(vec2 xz) { return ((xz - uGridOrigin) / uGridRes + 0.5) / uGridSize; }
// shadows of the clouds further off (none round the rider, who would stay in the sun)
float cloudSun(vec3 w) {
  float d = distance(w, cameraPosition); if (uCloudAt.z < 0.01 || d < 110.0) return 1.0;
  float n = textureLod(uCloudMap, (w.xz + uCloudAt.xy) / 2600.0, 0.0).r + 0.16 * (textureLod(uCloudMap, (w.xz + uCloudAt.xy) / 720.0, 0.0).g - 0.5);
  return 1.0 - uCloudAt.z * smoothstep(0.50, 0.63, n) * smoothstep(110.0, 330.0, d);
}
// x: terrain self-shadow (always), y: objects shadow (only beyond realtime cascades)
float bakedSun(vec3 wpos) {
  vec2 s = texture2D(uShadowBake, gridUV(wpos.xz)).rg;
  float d = distance(wpos, cameraPosition);
  float far = smoothstep(uBakeFade.x, uBakeFade.y, d);
  return s.r * mix(1.0, s.g, far) * cloudSun(wpos);
}
// the same for a house (N: which way that part of it faces, up: metres over its floor). The ground it stands on is always dark in that picture, and would
// paint a far house like a barrel: a wall gets the light that lies on the ground in front of it, more of it the higher up, and a roof is in the sun
float houseSun(vec3 w, vec3 N, float up) {
  float g = texture2D(uShadowBake, gridUV(w.xz + N.xz / max(length(N.xz), 0.2) * 5.0)).g, far = smoothstep(uBakeFade.x, uBakeFade.y, distance(w, cameraPosition));
  g = mix(g, 1.0, max(0.8 * smoothstep(2.0, 8.0, up), smoothstep(0.2, 0.45, N.y)));
  return texture2D(uShadowBake, gridUV(w.xz)).r * mix(1.0, g, far) * cloudSun(w);
}
`;

// how high things stand: the land from the height picture, trees and houses on top of it from the baked shade picture
export const SKYLINE_GLSL = /* glsl */`
#define HB_SKYLINE
float topAt(vec2 p) { return texelFetch(uHeight, ivec2(clamp((p - uGridOrigin) / uGridRes + 0.5, vec2(0.0), uGridSize - 1.0)), 0).r + texture2D(uShadowBake, gridUV(p)).b * 51.0; }
// how much open sky a mirrored ray finds
float openSky(vec3 w, vec3 R) {
  float open = 1.0, t = 1.5;
  for (int i = 0; i < 10; i++) { vec3 p = w + R * t; float s = 0.25 + t * 0.045; open = min(open, smoothstep(-s, s, p.y - topAt(p.xz))); if (open < 0.02) break; t *= 1.55; }
  return open;
}
`;

const AERIAL_VARYING = 'varying vec3 vAerialWorld;\n';

/**
 * Patch a built-in (Standard/Lambert/Physical) material:
 * - adds shared uniforms + aerial perspective fog replacing <fog_fragment>
 * - opts.uniforms: extra uniforms
 * - opts.vertexPars / fragmentPars: GLSL prepended after <common>
 * - opts.vertex: { chunkName: replacementCode } (use '$' to refer to original include)
 * - opts.fragment: same for fragment shader
 */
/** the words a made-up world puts into the paints of the ground (worlds/soil.js). On the real rides they stay as they are */
export const SOIL = { text: (t) => t, tall: null };   // (tall: { value: the heights of the land } in a world with bridges high above it: see TALL in render/lite.js)

export function patchMaterial(mat, opts = {}) {
  if (LITE.on) return LITE.patch(mat, opts);
  const key = opts.key || mat.type;
  mat.customProgramCacheKey = () => 'hb-' + key;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, opts.uniforms || {});
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    vs = vs.replace('#include <common>', '#include <common>\n' + AERIAL_VARYING + (opts.vertexPars || ''));
    fs = fs.replace('#include <common>', '#include <common>\n' + FINE_GLSL + AERIAL_VARYING + AERIAL_GLSL + (opts.fragmentPars || ''));
    for (const [k, v] of Object.entries(opts.vertex || {})) {
      const inc = `#include <${k}>`;
      if (!vs.includes(inc)) console.warn('patch: missing vertex chunk', k);
      vs = vs.replace(inc, v.replace('$', inc));
    }
    vs = vs.replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec4 aw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          aw = instanceMatrix * aw;
        #endif
        vAerialWorld = (modelMatrix * aw).xyz;
      }`);
    for (const [k, v] of Object.entries(opts.fragment || {})) {
      const inc = `#include <${k}>`;
      if (!fs.includes(inc)) console.warn('patch: missing fragment chunk', k);
      fs = fs.replace(inc, v.replace('$', inc));
    }
    // the light that comes from all round was taken from a clear sky (blue above, warm below): under cloud it is grey
    fs = fs.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if (uGrey > 0.003) { vec3 hbG = uGreyCol / max(dot(uGreyCol, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
        #if defined( RE_IndirectDiffuse )
          iblIrradiance = mix(iblIrradiance, dot(iblIrradiance, vec3(0.2126, 0.7152, 0.0722)) * hbG, uGrey * 0.85);
        #endif
        #if defined( RE_IndirectSpecular )
          radiance = mix(radiance, dot(radiance, vec3(0.2126, 0.7152, 0.0722)) * hbG, uGrey * 0.85);
        #endif
      }`);
    fs = fs.replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyAerial(gl_FragColor.rgb, vAerialWorld);');
    shader.vertexShader = vs;
    shader.fragmentShader = SOIL.text(fs);
    if (opts.onShader) opts.onShader(shader);
  };
  return mat;
}

// Tileable multi-octave value noise texture, RGBA8 256^2:
// R = low freq fbm (period 4 cells), G = mid (8), B = high (32), A = very fine (64)
export function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const lattice = (p, seed) => {
    const g = new Float32Array(p * p);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; g[i] = s / 4294967296; }
    return g;
  };
  const sampleNoise = (g, p, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
    const a = g[y0 * p + x0], b = g[y0 * p + x1], c = g[y1 * p + x0], d = g[y1 * p + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm = (base, oct, seed) => {
    const layers = [];
    for (let o = 0; o < oct; o++) { const p = base << o; layers.push([lattice(p, seed + o * 977), p]); }
    const out = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let v = 0, a = 0.5, tot = 0;
      for (const [g, p] of layers) { v += a * sampleNoise(g, p, x * p / size, y * p / size); tot += a; a *= 0.5; }
      out[y * size + x] = v / tot;
    }
    // normalise contrast
    let mn = 1, mx = 0;
    for (const v of out) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - mn) / (mx - mn);
    return out;
  };
  const ch = [fbm(4, 5, 11), fbm(8, 4, 23), fbm(32, 3, 37), fbm(64, 2, 51)];
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(ch[c][i] * 255);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// ---------------------------------------------------------------------------------------------
// WEATHER: wet-surface GLSL (roads / pavements / terrain). Append AFTER the host material's own
// fragment pars (it needs `uniform sampler2D uNoise;` and AERIAL_GLSL's skyLUT()). Usage:
//   after computing albedo/roughness/bump:   hbApplyWet(w, alb, rough, bump, edge01, porosity, puddleAmount);
//   normal_fragment_begin (world normal Nw): Nw = hbWetNormal(Nw);
//   emissivemap_fragment:                     totalEmissiveRadiance += hbWetRefl(w, Nw);
// All of it is a no-op while uWet == 0.
// ---------------------------------------------------------------------------------------------
export const WET_GLSL = /* glsl */`
uniform float uWet;
uniform float uRain;
uniform float uWxTime;
uniform float uMirror;
float hbFilm = 0.0;   // how much of the surface is a film of water; the picture's alpha carries it to render/wet.js
float hbPud = 0.0; float hbWetAmt = 0.0; vec2 hbRip = vec2(0.0);
float hbHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hbRingLayer(vec2 p, float cs, float seed) {
  vec2 q = p / cs; vec2 id = floor(q); vec2 f = fract(q) - 0.5;
  float h1 = hbHash(id + seed), h2 = hbHash(id * 1.7 + seed + 3.1);
  float t = uWxTime * (0.8 + 0.6 * h2) + h1;
  float cyc = floor(t), ph = t - cyc;
  float act = step(hbHash(id + cyc * 7.3 + seed), uRain);
  vec2 off = (vec2(hbHash(id + cyc + 1.7), hbHash(id + cyc + 5.3)) - 0.5) * 0.3;
  vec2 d = (f - off) * cs; float r = length(d);
  float x = r - ph * cs * 0.34;
  float amp = (1.0 - ph) * (1.0 - ph) * (1.0 - ph) * act;
  float g = cos(x * 80.0) * exp(-x * x * 2600.0) * amp * 0.22;
  return d / max(r, 1e-3) * g;
}
float hbPuddle(vec3 w, float edge) {
  float a = texture2D(uNoise, w.xz / 37.0).r;
  float b = texture2D(uNoise, w.xz / 11.0).g;
  float c = texture2D(uNoise, w.xz / 3.3).b;
  float n = a * 0.5 + b * 0.38 + c * 0.12 + edge * 0.10;
  float thr = mix(1.2, 0.585, smoothstep(0.25, 0.95, uWet));
  return smoothstep(thr, thr + 0.09, n);
}
void hbApplyWet(vec3 w, inout vec3 alb, inout float rough, inout float bump, float edge, float por, float pudAmt) {
  hbPud = 0.0; hbWetAmt = 0.0; hbRip = vec2(0.0);
  if (uWet < 0.005) return;
  float d = uWet * por;
  float near = 1.0 - smoothstep(25.0, 110.0, distance(w, cameraPosition));
  hbPud = hbPuddle(w, edge) * pudAmt * smoothstep(0.3, 0.8, uWet);
  hbWetAmt = d * (1.0 - hbPud);
  alb *= mix(1.0, 0.42, d);
  rough = mix(rough, 0.2, d * 0.8);
  alb = mix(alb, alb * 0.38, hbPud);
  rough = mix(rough, 0.03, hbPud);
  bump *= 1.0 - 0.85 * hbPud;
  if (uRain > 0.01 && near > 0.0) {
    vec2 g = hbRingLayer(w.xz, 0.5, 1.0) + hbRingLayer(w.xz + 7.7, 0.85, 5.0);
    hbRip = g * near * (hbPud + 0.03 * hbWetAmt);   // rings only in puddles; wet asphalt gets a barely-there normal shimmer
  }
}
vec3 hbWetNormal(vec3 Nw) { return normalize(Nw + vec3(hbRip.x, 0.0, hbRip.y) + vec3(0.0, 0.0, 0.0)); }
// what stands in the way of the sky: a house front or a crown of leaves in the shade
vec3 hbBlocked(vec3 w, vec3 R) { return skyLUT(vec3(0.0, 1.0, 0.0)) * vec3(0.115, 0.105, 0.090) * (0.6 + 0.8 * texture2D(uNoise, vec2(atan(R.z, R.x) * 0.9, R.y * 0.7) + w.xz / 140.0).g); }
vec3 hbWetRefl(vec3 w, vec3 Nw) {
  if (uWet < 0.005) return vec3(0.0);
  // tarmac holds a film between its stones, more in some places than in others
  hbFilm = clamp(hbPud + hbWetAmt * (0.42 + 0.50 * smoothstep(0.35, 0.65, texture2D(uNoise, w.xz / 5.3).r)), 0.0, 1.0);
  if (uMirror > 0.99) return vec3(0.0);
  vec3 rd = normalize(w - cameraPosition), N = normalize(mix(Nw, vec3(0.0, 1.0, 0.0), 0.7)), R = reflect(rd, N); R.y = max(R.y, 0.01);
  float c = clamp(dot(-rd, N), 0.0, 1.0), open = 1.0;
  #ifdef HB_SKYLINE
  open = openSky(w, normalize(R));
  #endif
  return mix(hbBlocked(w, R), skyLUT(R), open) * (0.02 + 0.98 * pow(1.0 - c, 5.0)) * hbFilm * (1.0 - uMirror);
}
`;
