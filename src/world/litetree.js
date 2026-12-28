import { AERIAL_GLSL, GRID_GLSL, OCC_GLSL } from './shared.js';
import { SHOW_GLSL, HAZE_CORNER } from '../render/lite.js';

// The light paints (render/lite.js) of trees. Same shapes, same pictures of leaves, bark and far trees as in treemesh.js; the light is worked
// out at the corners of every leaf card, and a dot only asks its picture which way the single leaf hangs.
//
// The chip's own edge smoothing is used for the rims of the leaves and for the change from the real tree to its picture: the picture
// comes first, then the tree goes, so nothing is seen through both (treeMaterials: alphaToCoverage).

// light on leaves for each part of their own colour: what a leaf gets that faces the sun, and what every leaf gets
const CROWN = /* glsl */`
uniform float uSunI; uniform vec3 uSkyAmb;
vec3 crownLight(vec3 nc, float vis, float ao, vec3 toEye, float leafy) {
  float cc = dot(nc, uSunDir), into = pow(clamp(dot(-toEye, uSunDir), 0.0, 1.0), 3.0); vec3 sun = uSunColor * uSunI * 0.3183, thr = mix(vec3(0.5), vec3(1.14, 1.12, 0.46), leafy);
  return sun * vis * (0.27 + 0.25 * cc + thr * ((0.20 - 0.17 * cc) * (0.8 + 0.8 * into))) + uSkyAmb * (ao * (0.62 + 0.38 * nc.y)) + sun * (leafy * ao * (0.30 + 0.25 * vis)) * vec3(0.21, 0.40, 0.08) + uSunColor * (uSunI * clamp(0.5 - nc.y * 0.5, 0.0, 1.0) * ao) * vec3(0.016, 0.018, 0.008);
}
float neighbourShade(float y, float line) { return mix(0.10, 1.0, smoothstep(line - 1.6, line + 1.8, y)); }
float bakeAt(vec2 xz) { return textureLod(uShadowBake, gridUV(xz), 0.0).r; }
`;
const V_PARS = `#include <common>\n${AERIAL_GLSL} ${GRID_GLSL} ${OCC_GLSL} ${HAZE_CORNER} ${CROWN}`;

/** puts the light into the leaf cards' own vertex program (LEAF_VERT in treemesh.js) */
export const leafVert = (vs) => vs.replace('void main() {', () => `varying vec3 vA; varying vec3 vB; varying vec3 vS; varying vec3 vLf; varying vec3 vLk; varying vec2 vFn;\n${V_PARS}\nvoid main() {`).replace(/\}\s*$/, () => /* glsl */`
  vec3 V = normalize(cameraPosition - w), F = normalize(f), T = normalize(dd - F * dot(F, dd)), R = cross(T, F) * aT.w; float sd = dot(F, V) < 0.0 ? -1.0 : 1.0, near = 1.0 - 0.6 * smoothstep(40.0, 130.0, length(w - cameraPosition));
  vis *= neighbourShade(w.y, iD.x) * bakeAt(w.xz) * cloudSun(w); vec3 nc = normalize(vN);
  vS = vec3(dot(R, uSunDir), dot(T, uSunDir), dot(F, uSunDir)) * sd; vA = vTint.rgb * mix(crownLight(nc, vis, aM.x, V, 1.0), crownLight(nc, vis * 0.36, aM.x, V, 1.0), near); vB = vTint.rgb * uSunColor * (uSunI * 0.3183 * 0.72 * vis * near);
  ltHaze(w, vLf, vLk); vFn = vec2(vFine, 1.0 - smoothstep(0.5, 1.0, vFade));
}`);
export const LEAF_LITE = /* glsl */`
#include <common>
uniform sampler2D uLeafA; uniform sampler2D uLeafB;
varying vec2 vUv; varying vec3 vA; varying vec3 vB; varying vec3 vS; varying vec3 vLf; varying vec3 vLk; varying vec2 vFn;
${SHOW_GLSL}
void main() {
  vec2 uv = vUv, gx = dFdx(vUv), gy = dFdy(vUv); float turn = 1.0;
  if (vFn.x > 0.5) { vec2 c4 = vUv * 4.0, cell = floor(c4), m = (c4 - cell) * 2.0, id = floor(m); m -= id; if (abs(id.x + id.y - 1.0) < 0.5) { m.x = 1.0 - m.x; turn = -1.0; } uv = (cell + 0.004 + 0.992 * m) * 0.25; gx *= 2.0; gy *= 2.0; }   // (further off a card stands for more twigs, treemesh.js)
  vec4 a = textureGrad(uLeafA, uv, gx, gy); float cut = clamp((a.a - 0.5) / max(fwidth(a.a), 0.05) + 0.5, 0.0, 1.0) * vFn.y; if (cut < 0.12) discard;
  vec4 b = textureGrad(uLeafB, uv, gx, gy); vec2 q = b.xy * 2.0 - 1.0; q.x *= turn; float c = dot(vec3(q, sqrt(max(0.0, 1.0 - dot(q, q)))), vS);
  vec3 col = a.rgb * (vA * (0.25 + 0.75 * b.z) + vB * (max(c, 0.0) + max(-c, 0.0) * vec3(1.05, 1.03, 0.43)));
  gl_FragColor = vec4(hbShow(col * vLk + vLf), cut);
}`;

export const woodVert = (vs) => vs.replace('void main() {', () => `varying vec4 vA; varying vec3 vB; varying vec3 vLf; varying vec3 vLk; varying vec3 vC; varying vec2 vFn;\n${V_PARS}\nvoid main() {`).replace(/\}\s*$/, () => /* glsl */`
  vec3 n = normalize(vN); vis *= neighbourShade(w.y, iD.x) * bakeAt(w.xz) * cloudSun(w); float ao = aM.x;
  vA = vec4(uSkyAmb * ao * (0.55 + 0.45 * n.y) + uSunColor * uSunI * vec3(0.022, 0.024, 0.010) * (0.55 - 0.45 * n.y) * ao, dot(n, uSunDir)); vB = uSunColor * (uSunI * 0.3183 * vis);
  vec3 own = uKind.w > 4.5 ? vec3(0.62, 0.72, 0.80) : vec3(0.82); float thin = smoothstep(0.1, 0.55, aM.w), ms = smoothstep(0.35, 0.8, textureLod(uNoise, w.xz * 0.31 + w.y * 0.17, 0.0).g + 0.30 * dot(n.xz, -uSunDir.xz) + 0.45 * exp(-max(hh, 0.0) * 0.9) - 0.12);
  vC = mix(vec3(0.60, 0.56, 0.50) * (uKind.w > 2.5 && uKind.w < 3.5 ? 0.5 : 1.0), own, thin) * (0.70 + 0.45 * textureLod(uNoise, vec2(vUv.x * 0.21 + uKind.w * 0.3, vUv.y * 0.045), 0.0).g); vC = mix(vC, vC * vec3(0.62, 0.86, 0.36), ms * 0.6 * aM.w);
  ltHaze(w, vLf, vLk); vFn = vec2(occFade(w), vFade);
}`);
export const WOOD_LITE = /* glsl */`
#include <common>
precision highp sampler2DArray; uniform sampler2DArray uBark; uniform vec4 uKind;
varying vec2 vUv; varying vec4 vA; varying vec3 vB; varying vec3 vC; varying vec3 vLf; varying vec3 vLk; varying vec2 vFn;
${SHOW_GLSL}
void main() {
  if (vFn.x < 0.5 || vFn.y > 0.75) discard;
  vec4 t = texture(uBark, vec3(vUv, uKind.w)); float dp = clamp(t.a * 1.8 - 0.1, 0.0, 1.0);
  vec3 col = t.rgb * vC * mix(0.36, 1.0, dp) * (vB * max(vA.w + (t.a - 0.55) * 0.5 * (1.0 - vA.w), 0.0) + vA.rgb * (0.45 + 0.55 * t.a));
  gl_FragColor = vec4(hbShow(col * vLk + vLf), 1.0);
}`;

/** the flat pictures of trees further off (FAR_VERT in treemesh.js) */
export const farVert = (vs) => vs.replace('void main() {', () => `varying vec3 vA; varying vec3 vB; varying vec3 vS; varying vec3 vLf; varying vec3 vLk;\n${HAZE_CORNER}\nuniform float uSunI; uniform vec3 uSkyAmb;\nvoid main() {`).replace('uniform vec4 uLod;', () => `uniform vec4 uLod;\n#include <common>\n${AERIAL_GLSL}`).replace(/\}\s*$/, () => /* glsl */`
  vec3 V = normalize(cameraPosition - w); float into = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 3.0), low = mix(0.10, 1.0, smoothstep(iD.x - 1.6, iD.x + 1.8, w.y));
  vS = vec3(dot(vR, uSunDir), dot(vUp, uSunDir), dot(vB0, uSunDir)); vA = uSkyAmb * 0.80; vB = uSunColor * (uSunI * 0.3183 * vK.x * low); vK.z = 0.8 + 0.8 * into; ltHaze(w, vLf, vLk);
}`).replace(/\bvB = vec3\(0\.0, 1\.0, 0\.0\)/, 'vB0 = vec3(0.0, 1.0, 0.0)').replace('vB = normalize(cross(right, up))', 'vB0 = normalize(cross(right, up))').replace('varying vec3 vB; varying vec3 vTint;', 'vec3 vB0; varying vec3 vTint;');
export const FAR_LITE = /* glsl */`
#include <common>
uniform sampler2D uFarA; uniform sampler2D uFarB; uniform sampler2D uFarC;
varying vec2 vUv; varying vec3 vTint; varying vec3 vK; varying vec4 vYaw; varying float vFade; varying vec3 vA; varying vec3 vB; varying vec3 vS; varying vec3 vLf; varying vec3 vLk;
${SHOW_GLSL}
void main() {
  vec4 a = texture2D(uFarA, vUv); float cut = clamp((a.a - 0.5) / max(fwidth(a.a), 0.05) + 0.5, 0.0, 1.0) * clamp(vFade * 2.0, 0.0, 1.0); if (cut < 0.12) discard;
  vec4 b = texture2D(uFarB, vUv); float vis = dot(texture2D(uFarC, vUv), vYaw); vec2 q = b.xy * 2.0 - 1.0; float cc = dot(vec3(q, sqrt(max(0.0, 1.0 - dot(q, q)))), vS);
  vec3 L = vB * vis * mix(vec3(max(cc, 0.0) * 0.62), 0.27 + 0.25 * cc + vec3(1.14, 1.12, 0.46) * ((0.20 - 0.17 * cc) * vK.z), b.a) + b.z * (vA + vB * vec3(0.08, 0.16, 0.03) * b.a);   // b.a: leaves, not wood
  gl_FragColor = vec4(hbShow(a.rgb * mix(vec3(1.0), vTint, b.a) * L * vLk + vLf), cut);
}`;
