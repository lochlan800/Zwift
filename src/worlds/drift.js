// What is in the air of a made-up world: petals, snow, leaves, sparks, glow-worms, seeds. Small flat pieces in a box that moves with the camera: one that leaves it
// on one side comes in again on the other, so there are always enough of them round the rider and never one where nobody looks. All the moving is done by the
// graphics chip; a thousand of them cost about as much as one tree.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { GROUND } from '../world/ground.js';
import { WAKE, WAKE_GLSL } from './wake.js';

const SHAPES = {
  petal: 'float d = length(vec2(q.x / 0.92, q.y / (0.60 + 0.34 * q.x))) + 0.5 * smoothstep(0.5, 0.95, q.x) * (1.0 - smoothstep(0.0, 0.18, abs(q.y))); if (d > 1.0) discard;',
  leaf: 'float d = length(vec2(q.x, q.y / (0.46 * (1.0 - q.x * q.x) + 0.02))); if (d > 1.0) discard;',
  flake: 'float d = length(q); if (d > 1.0) discard; a *= 1.0 - smoothstep(0.35, 1.0, d);',
  spark: 'float d = length(q); if (d > 1.0) discard; a *= pow(1.0 - d, 1.6);',
};
/** n: how many (on a good laptop); box: [wide, high] metres; size; fall: metres a second; sway; spin; glow: how much light of its own; much: GLSL float driftMuch(vec2 p), where there are any;
 *  c0, c1: the colours they have; flash: they come and go (glow-worms) */
export function createDrift({ scene, cfg, heightTex, n = 900, box = [34, 9], size = 0.030, fall = 0.55, sway = 0.45, spin = 1.6, glow = 0, shape = 'petal', c0 = [0.8, 0.5, 0.58], c1 = [0.88, 0.72, 0.76], much = 'float driftMuch(vec2 p) { return 1.0; }', flash = 0, low = 0.05, level = null }) {
  const N = Math.round(n * (cfg.lite ? 0.34 : cfg.tier === 'low' ? 0.4 : cfg.mobile ? 0.6 : cfg.tier === 'high' ? 1.6 : 1)), g = new THREE.InstancedBufferGeometry(), A = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) A[i] = Math.abs(Math.sin(i * 12.9898 + 3.7) * 43758.5453) % 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = N;
  const soft = shape === 'flake' || shape === 'spark', v3 = (c) => `vec3(${c.map((x) => (+x).toFixed(4)).join(', ')})`, own = { uHeight: { value: heightTex }, uSoil: GROUND.uSoil || { value: null }, uMuch: { value: 1 }, uPx: { value: 0.001 }, uDT: { value: 0 }, uBlow: { value: new THREE.Vector2(0.9, 0.35) } };
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U, ...WAKE, ...own }, transparent: soft, depthWrite: !soft, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
#include <common>
attribute vec4 aP; uniform highp sampler2D uHeight; uniform sampler2D uSoil; uniform float uMuch, uPx, uDT, uSunI; uniform vec2 uBlow; uniform vec3 uSkyAmb; varying vec3 vCol; varying vec3 vQ;
${AERIAL_GLSL}
${GRID_GLSL}
${WAKE_GLSL}
${much}
float landAt(vec2 p) { vec2 g = clamp((p - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001), i = floor(g), f = g - i; ivec2 c = ivec2(i); return mix(mix(texelFetch(uHeight, c, 0).r, texelFetch(uHeight, c + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHeight, c + ivec2(0, 1), 0).r, texelFetch(uHeight, c + ivec2(1, 1), 0).r, f.x), f.y); }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); vQ = vec3(0.0); const vec2 B = vec2(${box[0].toFixed(1)}, ${box[1].toFixed(1)}); float q = fract(aP.w * 7.31), t = uDT;
  vec2 xz = aP.xz * B.x + uBlow * t * (0.7 + 0.6 * q) + ${sway.toFixed(3)} * vec2(sin(t * (1.3 + q) + aP.w * 40.0), cos(t * (1.0 + aP.w) + q * 50.0)); xz = mod(xz - cameraPosition.xz + 0.5 * B.x, vec2(B.x)) - 0.5 * B.x + cameraPosition.xz;
  float aw = awakeAt(xz, 9.0), here = driftMuch(xz) * uMuch * aw + 0.9 * waking(aw); if (q > here) return; float y = B.y * fract(aP.y - t * ${fall.toFixed(3)} * (0.75 + 0.5 * aP.w) / B.y), g = max(landAt(xz), ${level === null ? '-1e4' : level.toFixed(2)}); vec3 p = vec3(xz.x, g + y + ${low.toFixed(3)}, xz.y);
  float far = distance(p, cameraPosition), s = ${size.toFixed(4)} * (0.75 + 0.55 * aP.w), e = smoothstep(0.0, 0.5, y) * smoothstep(B.y, B.y * 0.8, y) * (1.0 - smoothstep(B.x * 0.34, B.x * 0.49, far)) * smoothstep(0.7, 1.9, far); if (e <= 0.0) return;
  float least = 1.15 * far * uPx, thin = min(1.0, s / least); s = max(s, least);
  float a = t * ${spin.toFixed(2)} * (0.6 + q) + aP.w * 30.0, b = t * ${(spin * 0.7).toFixed(2)} * (0.6 + aP.w) + q * 30.0; vec3 X = vec3(cos(a) * cos(b), sin(b), sin(a) * cos(b)), Y = normalize(cross(X, vec3(sin(a * 0.7), 0.6, cos(b * 1.3)))), N = cross(X, Y);
  ${soft ? 'X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); N = vec3(0.0, 1.0, 0.0);' : ''}
  vec3 w = p + (X * position.x + Y * position.y) * s * e; float sun = texture2D(uShadowBake, gridUV(p.xz)).r, nl = dot(N, uSunDir); vec3 c = mix(${v3(c0)}, ${v3(c1)}, aP.w);
  vCol = c * (uSunColor * uSunI * RECIPROCAL_PI * mix(0.35, 1.0, sun) * (0.35 + 0.65 * abs(nl)) + uSkyAmb * 1.1) ${glow ? `* 0.15 + c * ${glow.toFixed(2)}${flash ? ' * pow(0.5 + 0.5 * sin(t * (1.1 + q) + aP.w * 60.0), 4.0)' : ''}` : ''};
  vCol = applyAerial(vCol, w); vQ = vec3(position.xy, thin); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;'),
    fragmentShader: /* glsl */`varying vec3 vCol; varying vec3 vQ; void main() { vec2 q = vQ.xy; float a = vQ.z; ${SHAPES[shape]} gl_FragColor = vec4(vCol, ${soft ? 'a' : '0.4'}); }` });
  if (soft) { mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = glow ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor; }
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = false; mesh.name = 'drift'; if (soft) mesh.renderOrder = 6; scene.add(mesh); const wind = own.uBlow.value;
  return { mesh, mat, much: own.uMuch, step(dt) { own.uDT.value = (own.uDT.value + dt) % 7200; const w = U.uWind ? U.uWind.value : null; if (w) { wind.x += (0.5 + w.x * 0.55 - wind.x) * Math.min(1, dt * 0.4); wind.y += (0.2 + w.y * 0.55 - wind.y) * Math.min(1, dt * 0.4); } }, draw(camera, tall) { own.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(320, tall); } };
}
