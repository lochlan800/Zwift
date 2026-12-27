import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { U, AERIAL_GLSL, GRID_GLSL, SKYLINE_GLSL, WET_GLSL } from '../world/shared.js';

// What a wet road mirrors: the houses, the trees, the lamps, the cars and the rider, drawn out into long soft streaks
// on damp tarmac and clear in the puddles.
//   Wet surfaces write how much of them is a film of water into the picture's alpha (1 = dry, 0.55 = open water).
//   1. half size: from every wet spot follow the mirrored ray through the picture until it meets something. What the
//      picture does not show comes from the sky and from how high the land, trees and houses stand (world/shared.js)
//   2. half size: draw it out up and down, the rougher the surface and the further away the thing, the longer
//   3. full size: lay it over the road, more the flatter one looks along it
// Runs only while the roads are wet; without it the materials mirror the sky themselves (uMirror = 0).

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const HEAD = /* glsl */`
#include <common>
varying vec2 vUv;
uniform sampler2D tColor; uniform highp sampler2D tDepth; uniform mat4 uInvP, uCamW; uniform vec2 uRes; uniform vec3 uCamPos;
#define cameraPosition uCamPos
float film(float a) { return a < 0.5 ? 0.0 : clamp((1.0 - a) / 0.45, 0.0, 1.0); }
vec3 viewPos(vec2 uv, float d) { vec4 p = uInvP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
// how the surface lies (in the world): from its neighbours in the picture, on the side where nothing stands in between
vec3 spot(ivec2 b) { return viewPos((vec2(b) + 0.5) / uRes, texelFetch(tDepth, clamp(b, ivec2(0), ivec2(uRes) - 1), 0).r); }
vec3 lie(ivec2 b, out vec3 P) {
  P = spot(b); vec3 l = spot(b - ivec2(2, 0)), r = spot(b + ivec2(2, 0)), d = spot(b - ivec2(0, 2)), u = spot(b + ivec2(0, 2));
  return normalize(mat3(uCamW) * cross(abs(l.z - P.z) < abs(r.z - P.z) ? P - l : r - P, abs(d.z - P.z) < abs(u.z - P.z) ? P - d : u - P));
}
`;

const TRACE = HEAD + 'uniform sampler2D uNoise; uniform mat4 uProjM; uniform highp sampler2D uHeight;\n' + AERIAL_GLSL + GRID_GLSL + SKYLINE_GLSL + WET_GLSL + /* glsl */`
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * 2, top = ivec2(uRes) - 1; b = min(b, top); float m = film(texelFetch(tColor, b, 0).a);
  gl_FragColor = vec4(0.0); if (m < 0.02) return;
  vec2 uv = (vec2(b) + 0.5) / uRes; vec3 P, N = lie(b, P), w = (uCamW * vec4(P, 1.0)).xyz;
  m *= smoothstep(0.55, 0.85, N.y); if (m < 0.02) return;
  float dist = length(P), near = 1.0 - smoothstep(12.0, 60.0, dist), pud = smoothstep(0.80, 0.98, m);
  // no road is quite flat, and rain rings the puddles
  vec2 s = (texture2D(uNoise, w.xz / 7.0).gb - 0.5) * vec2(0.030, 0.018); s += (hbRingLayer(w.xz, 0.5, 1.0) + hbRingLayer(w.xz + 7.7, 0.85, 5.0)) * near * pud * step(0.01, uRain) * 1.4;
  N = normalize(N + vec3(s.x, 0.0, s.y)); vec3 V = normalize(w - uCamPos), R = reflect(V, N); R.y = max(R.y, 0.01); R = normalize(R); vec3 Rv = R * mat3(uCamW);   // (transpose: world to view)
  float t0 = 0.0, t = 0.10 + 0.012 * dist, sky = 0.0, conf = 0.0; vec3 seen = vec3(0.0); vec2 q = uv;
  for (int i = 0; i < WET_STEPS; i++) {
    vec3 Q = P + Rv * t; if (Q.z > -0.3) break; vec4 c = uProjM * vec4(Q, 1.0); vec2 p = c.xy / c.w * 0.5 + 0.5; if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) { sky *= 0.0; break; }
    q = p; float ds = texture2D(tDepth, q).r; vec2 e = min(q, 1.0 - q); float edge = smoothstep(0.0, 0.07, e.x) * smoothstep(0.0, 0.07, e.y); if (ds > 0.99999) { sky = edge; t0 = t; t *= WET_GROW; continue; }
    float df = viewPos(q, ds).z - Q.z; sky = i > WET_STEPS - 3 ? edge : 0.0;
    if (df > 0.012 + 0.002 * dist && df < 0.4 + (t - t0) * 1.25) {
      for (int k = 0; k < 5; k++) { float h = 0.5 * (t0 + t); Q = P + Rv * h; c = uProjM * vec4(Q, 1.0); p = c.xy / c.w * 0.5 + 0.5; if (viewPos(p, texture2D(tDepth, p).r).z - Q.z > 0.0) { t = h; q = p; } else t0 = h; }
      seen = min(texture2D(tColor, q).rgb, vec3(10.0)); conf = edge; break;
    }
    t0 = t; t *= WET_GROW;
  }
  vec3 col = seen;
  if (conf < 0.99) { float o = sky > 0.99 ? 1.0 : mix(openSky(w, R), 1.0, sky); col = mix(mix(hbBlocked(w, R), skyLUT(R), o), seen, conf); }
  if (!(col.r + col.g + col.b < 1e4)) col = vec3(0.0);
  float far = conf > 0.0 ? t : 60.0, rough = mix(0.085, 0.003, pud);
  gl_FragColor = vec4(col, 1.0 + rough * far / (far + dist) * uProjM[1][1] * 0.25 * uRes.y);   // 1 + how far to draw it out (half size pixels)
}`;

const SMEAR = HEAD + /* glsl */`
uniform sampler2D tRefl; uniform float uNz;
void main() {
  vec4 c = texelFetch(tRefl, ivec2(gl_FragCoord.xy), 0); gl_FragColor = vec4(0.0); if (c.a < 0.5) return;
  float r = c.a - 1.0, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uNz * 0.1105955) - 0.5; vec2 e = 2.0 / uRes; vec4 s = vec4(c.rgb, 1.0) * 0.6;
  if (r > 0.4) for (int i = -WET_TAPS; i <= WET_TAPS; i++) {
    float x = (float(i) + j) / float(WET_TAPS), y = x * r * 1.5; vec4 k = texture2D(tRefl, vUv + vec2(y * 0.05 + 1.4 * sin(float(i) * 2.4 + j * 6.0) * min(r * 0.1, 1.0), y) * e);
    float a = exp(-2.2 * x * x) * step(0.99, k.a) / (1.0 + 0.10 * dot(k.rgb, vec3(0.3333))); s += vec4(k.rgb, 1.0) * a;
  }
  gl_FragColor = vec4(s.rgb / s.a, 1.0);
}`;

const LAY = HEAD + 'uniform sampler2D tRefl; uniform float uMirror;\n' + AERIAL_GLSL + /* glsl */`
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tColor, b, 0); gl_FragColor = c; float m = film(c.a); if (m < 0.02) return;
  vec4 k = (texture2D(tRefl, vUv + vec2(-0.8, -0.8) / uRes) + texture2D(tRefl, vUv + vec2(0.8, -0.8) / uRes) + texture2D(tRefl, vUv + vec2(-0.8, 0.8) / uRes) + texture2D(tRefl, vUv + vec2(0.8, 0.8) / uRes)) * 0.25; if (k.a < 0.02) return;
  vec3 P, N = lie(b, P), w = (uCamW * vec4(P, 1.0)).xyz, rd; float dist, fog = aerialAmount(w, rd, dist);
  float x = clamp(dot(-rd, N), 0.0, 1.0), F = (0.02 + 0.98 * pow(1.0 - x, 5.0)) * m * uMirror * (1.0 - fog);
  gl_FragColor.rgb = mix(c.rgb, k.rgb / k.a, F);
}`;

const mat = (fragmentShader, uniforms, defines) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });

export class WetPass extends Pass {
  constructor(camera, steps, heightTex) {
    super('WetPass'); this.needsDepthTexture = true; this.needsSwap = true; this.enabled = false; this.cam = camera;
    const u = this.u = { tColor: { value: null }, tDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uProjM: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1, 1) }, uCamPos: { value: new THREE.Vector3() } };
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rA = new THREE.WebGLRenderTarget(4, 4, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.rB = new THREE.WebGLRenderTarget(4, 4, { ...half, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const grow = Math.pow(620, 1 / (steps - 1)).toFixed(4);   // the last step reaches some 60 to 90 metres
    this.mTrace = mat(TRACE, { ...U, ...u, uHeight: { value: heightTex } }, { WET_STEPS: steps, WET_GROW: grow });
    this.mSmear = mat(SMEAR, { uNz: U.uNz, uRes: u.uRes, tRefl: { value: this.rA.texture } }, { WET_TAPS: steps > 14 ? 9 : 6 });
    this.mLay = mat(LAY, { ...U, ...u, tRefl: { value: this.rB.texture } }, {});
    this.fullscreenMaterial = this.mTrace;
  }
  setDepthTexture(t) { this.u.tDepth.value = t; }
  setSize(w, h) { this.u.uRes.value.set(w, h); const a = Math.max(1, w >> 1), b = Math.max(1, h >> 1); this.rA.setSize(a, b); this.rB.setSize(a, b); }
  // once a frame, before drawing; k: 0 .. 1, let off by the quality steps
  track(k) {
    this.enabled = U.uWet.value > 0.02 && k > 0.01; U.uMirror.value = this.enabled ? k : 0; if (!this.enabled) return;
    const c = this.cam, u = this.u; c.updateMatrixWorld(); u.uInvP.value.copy(c.projectionMatrixInverse); u.uProjM.value.copy(c.projectionMatrix); u.uCamW.value.copy(c.matrixWorld); u.uCamPos.value.setFromMatrixPosition(c.matrixWorld);
  }
  render(renderer, input, output) {
    const go = (m, rt) => { this.fullscreenMaterial = m; renderer.setRenderTarget(rt); renderer.render(this.scene, this.camera); };
    this.u.tColor.value = input.texture; go(this.mTrace, this.rA); go(this.mSmear, this.rB); go(this.mLay, this.renderToScreen ? null : output);
  }
  dispose() { this.rA.dispose(); this.rB.dispose(); this.mTrace.dispose(); this.mSmear.dispose(); this.mLay.dispose(); super.dispose(); }
}
