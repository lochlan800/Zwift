// A flat mirror on the water. Before a picture is drawn (or before every second one, where the device is weak) the land, the houses, the boats, the trees and the
// sky are drawn once more, seen from under the water upwards and small; the water then finds in that picture whatever a ray that leaves it meets. What stands at the
// water's edge is mirrored exactly, from wherever one looks. Where no water is near, or the camera is high above it, all this costs nothing.
import * as THREE from 'three';
import { LITE } from '../world/shared.js';

export const MIRRORED = 9;   // things on this layer show in the water
const HIGH = [16, 34];   // metres above the water: from here on the image fades, and up there nobody misses it
const MARGIN = 1.07;

/** uniforms and words for the water's own program */
export const FLAT_GLSL = () => /* glsl */`
uniform sampler2D uFlat; uniform mat4 uFlatM; uniform float uFlatOn;
vec3 flatLight(vec3 c) { ${LITE.on ? 'c = pow(c, vec3(2.2)); vec3 b = 0.59 * c - 0.03, a = 2.51 - 2.43 * c; return (b + sqrt(b * b + 0.56 * a * c)) / (2.0 * a) * 1.05;' : 'return min(c, vec3(14.0));'} }   // (the light way paints finished colours: back to light)
// what a ray meets that leaves the water at w towards R, D metres away. rest: what is there where the mirror does not reach
vec3 flatAt(vec3 w, vec3 R, float D, float lod, vec3 rest) {
  vec4 q = uFlatM * vec4(w + R * D, 1.0); vec2 uv = q.xy / max(q.w, 1e-3); float in_ = uFlatOn * step(0.0, q.w) * smoothstep(1.0, 0.94, uv.y) * smoothstep(-0.02, 0.0, uv.x) * smoothstep(1.02, 1.0, uv.x);
  return in_ > 0.0 ? mix(rest, flatLight(textureLod(uFlat, clamp(uv, vec2(0.002, 0.004), vec2(0.998, 0.996)), lod).rgb), in_) : rest;
}`;

/** level: the height of the water; every: 1 = before every picture, 2 = before every second one; area: how many points the small picture has */
export function createFlatMirror({ renderer, scene, cfg, level = 0, every = cfg.lite || cfg.mobile ? 2 : 1, area = cfg.lite ? 150000 : cfg.mobile || cfg.tier === 'low' ? 170000 : cfg.tier === 'high' ? 460000 : 260000 }) {
  const uni = { uFlat: { value: null }, uFlatM: { value: new THREE.Matrix4() }, uFlatOn: { value: 0 } }, cam = new THREE.PerspectiveCamera(), BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), q = new THREE.Vector4(), P = new THREE.Vector4(), N = new THREE.Vector3(), pt = new THREE.Vector3(), size = new THREE.Vector2();
  cam.layers.set(MIRRORED); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false; let rt = null, n = 0, ratio = 0, seen = new WeakSet(), disc = null; const last = new THREE.Vector3(1e9, 0, 0);
  const target = (r) => {   // (r: how wide for its height)
    const w = Math.round(Math.sqrt(area * r) / 8) * 8, h = Math.round(area / w / 4) * 4; if (rt) { rt.setSize(w, h); return; }
    rt = new THREE.WebGLRenderTarget(w, h, { type: LITE.on ? THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: LITE.on || cfg.mobile ? 0 : 4 });
    if (LITE.on) { rt.isXRRenderTarget = true; rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.internalFormat = 'RGBA8'; }   // (drawn with the very programs that paint the screen: none is made a second time)
    uni.uFlat.value = rt.texture;
  };
  /** these things show in the water (with everything that hangs in them) */
  const show = (...list) => { for (const o of list) if (o && !seen.has(o)) { seen.add(o); o.traverse((c) => c.layers.enable(MIRRORED)); } };
  const hide = (o) => { if (o) o.traverse((c) => c.layers.disable(MIRRORED)); };
  for (const o of scene.children) if (o.isLight) show(o);

  function take(camera) {
    camera.updateMatrixWorld(); const e = camera.matrixWorld.elements, up = e[13] - level, on = up < 0.02 ? 0 : 1 - Math.min(1, Math.max(0, (up - HIGH[0]) / (HIGH[1] - HIGH[0]))); uni.uFlatOn.value = on; if (!on) { n = 0; return; }
    const jump = last.distanceToSquared(pt.set(e[12], e[13], e[14])) > 9; if (n++ % every && !jump) return; last.copy(pt);
    // the camera turned over at the water, and set upright again
    const W = cam.matrixWorld.elements; W[0] = e[0]; W[1] = -e[1]; W[2] = e[2]; W[4] = -e[4]; W[5] = e[5]; W[6] = -e[6]; W[8] = e[8]; W[9] = -e[9]; W[10] = e[10]; W[12] = e[12]; W[13] = 2 * level - e[13]; W[14] = e[14]; cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.coordinateSystem = camera.coordinateSystem;
    // only what lies above the horizon is ever asked for
    const M = camera.projectionMatrix.elements, s = 1 / M[0], t = 1 / M[5], pitch = e[9] / Math.max(Math.hypot(e[8], e[10]), 1e-3), low = Math.max(-t * MARGIN, Math.min(-pitch - 0.05 - Math.abs(e[1]) * s, t * 0.6)), r = camera.near, far = camera.far, asp = s / t / 0.62; if (!rt || Math.abs(asp / ratio - 1) > 0.05) { ratio = asp; target(asp); }
    cam.near = r; cam.far = far; cam.projectionMatrix.makePerspective(-s * MARGIN * r, s * MARGIN * r, t * MARGIN * r, low * r, r, far, cam.coordinateSystem); uni.uFlatM.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // nothing under the water: the near side of the view is laid along it (Lengyel, "Oblique View Frustum Depth Projection and Clipping")
    N.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); pt.set(0, level - 0.04, 0).applyMatrix4(cam.matrixWorldInverse); P.set(N.x, N.y, N.z, -N.dot(pt)); const p = cam.projectionMatrix.elements; q.set((Math.sign(P.x) + p[8]) / p[0], (Math.sign(P.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); P.multiplyScalar(2 / P.dot(q)); p[2] = P.x; p[6] = P.y; p[10] = P.z + 1; p[14] = P.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const old = renderer.getRenderTarget(), sm = renderer.shadowMap.autoUpdate, auto = renderer.autoClear, was = disc ? disc.value : 0; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; if (disc) disc.value = 0;
    try { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); } finally { renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = sm; renderer.autoClear = auto; if (disc) disc.value = was; }
  }
  void size;
  return { uniforms: uni, show, hide, take, camera: cam, get target() { return rt; }, set sun(v) { disc = v; }, off() { uni.uFlatOn.value = 0; } };
}
