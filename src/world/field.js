import { AERIAL_GLSL, GRID_GLSL } from './shared.js';
import { mulberry32 } from './heightfield.js';
import { GROUND_GLSL } from './ground.js';

// =====================================================================================
// What everything that grows by the square has in common (grass.js, plants.js): squares of 2 m that hold a fixed set of places,
// each square turned its own way; where the land is, whether the sun gets there, the wind, and what must keep out of the view.
// =====================================================================================
export const TILE = 2;

// n places spread evenly over a square however many of them are used (the R2 sequence), with a little disorder
export function places(n, seed) { const r = mulberry32(seed), out = []; for (let i = 0; i < n; i++) out.push([(0.5 + i * 0.7548776662 + (r() - 0.5) * 0.05) % 1, (0.5 + i * 0.5698402910 + (r() - 0.5) * 0.05) % 1, i, r()]); return out; }

export const FIELD_GLSL = /* glsl */`
#include <common>
attribute vec4 aB; attribute vec2 aT;
uniform highp sampler2D uHeight; uniform sampler2D uNoise; uniform float uTime, uPix, uWide, uSunI, uZoom; uniform vec2 uWind; uniform vec3 uSkyAmb, uRiderPos;
varying vec3 vCol;
${AERIAL_GLSL}
${GRID_GLSL}
${GROUND_GLSL}
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
  uniform mat4 sunShadowMatrix[ 2 ]; uniform vec4 sunShadowCascade[ 2 ]; uniform highp sampler2DShadow sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ];
#endif
float groundAt(vec2 xz, out vec3 n) {
  vec2 g = clamp((xz - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001), i = floor(g), f = g - i; ivec2 c = ivec2(i);
  float a = texelFetch(uHeight, c, 0).r, b = texelFetch(uHeight, c + ivec2(1, 0), 0).r, d = texelFetch(uHeight, c + ivec2(0, 1), 0).r, e = texelFetch(uHeight, c + ivec2(1, 1), 0).r;
  bool lo = f.x + f.y < 1.0; n = normalize(lo ? vec3(a - b, uGridRes, a - d) : vec3(d - e, uGridRes, b - e));
  return lo ? a + (b - a) * f.x + (d - a) * f.y : e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y);
}
float sunAt(vec3 w, vec2 foot) {
  vec2 k = texture2D(uShadowBake, gridUV(foot)).rg;
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
    float vz = -(viewMatrix * vec4(w, 1.0)).z;
    if (vz < sunShadowCascade[1].z) { vec4 s = (vz < sunShadowCascade[0].z ? sunShadowMatrix[0] : sunShadowMatrix[1]) * vec4(w, 1.0); return k.r * texture(sunShadowMap[0], vec3(s.xy / s.w, s.z / s.w - 0.0006)); }
  #endif
  return k.r * smoothstep(0.25, 0.95, k.g);
}
// the square's own turn, so that no two neighbours are alike; r: four random numbers of this blade
vec2 rootOf(out vec4 r) {
  float th = fract(sin(dot(aT, vec2(0.1271, 0.3117))) * 43758.5453); vec2 q = aB.xy;
  q = th < 0.25 ? q : th < 0.5 ? vec2(1.0 - q.y, q.x) : th < 0.75 ? 1.0 - q : vec2(q.y, 1.0 - q.x);
  r = fract(aB.wwww * vec4(1.0, 17.13, 43.71, 91.97) + th * vec4(1.0, 7.7, 3.3, 5.1)); return aT + q * ${TILE.toFixed(1)};
}
// wind: broad gusts that travel over the field and a flutter inside them
vec2 windAt(vec2 xz, float own) {
  float s = length(uWind); vec2 d = uWind / max(s, 1e-3);
  float gust = textureLod(uNoise, (xz - d * uTime * 5.2) / 47.0, 0.0).r, flut = textureLod(uNoise, (xz - d * uTime * 2.4) / 8.3, 0.0).g;
  return d * s * (0.05 + 1.25 * smoothstep(0.30, 0.78, gust) * (0.55 + 0.9 * flut) + 0.10 * sin(uTime * (3.0 + own * 2.5) + own * 40.0));
}
// nothing tall right in front of the camera or between it and the rider
float clearView(vec3 p) {
  vec3 v = p - cameraPosition, c = uRiderPos + vec3(0.0, 0.7, 0.0) - cameraPosition; float L = length(c); vec3 d = c / max(L, 1e-3); float t = dot(v, d);
  float a = smoothstep(0.5, 1.6, length(v)); if (t > 0.0 && t < L) a = min(a, mix(0.25, 1.0, smoothstep(0.25, 0.9, length(v - d * t)))); return a;
}
`;

// the side camera looks across the verge: nothing on this side of the rider may stand higher than the line from the camera to the wheels
export const SIDE_CUT = /* glsl */`
uniform vec4 uCut;
float sideCut(vec3 root, float h) {
  if (uCut.x < 0.01) return h;
  float t = -(viewMatrix * vec4(root, 1.0)).z; if (t > uCut.y - 0.25) return h;
  return mix(h, min(h, max(mix(cameraPosition.y, uCut.z, clamp(t / uCut.y, 0.0, 1.0)) - root.y, 0.05)), uCut.x);
}
`;
