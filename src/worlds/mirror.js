import * as THREE from 'three';
import { U, LITE } from '../world/shared.js';

// ---------------------------------------------------------------------------------------------
// A lake that is a mirror. When a ride with a lake is ready, one look all round is taken from the middle of the water: the shore with its trees, the
// hills, the mountains, the clouds. The water then finds in that picture what stands over it. A picture from one spot is only right for that spot, so
// beside it lies a small table of how far away things are in every direction: with it the place a mirrored ray really ends at is found, and the
// mountain stays upside down under the mountain wherever you ride (the real rides work out trees and houses with world/water.js instead).
//
// A world gives: at (the middle: x, height of the water, z), body (the colour of deep water), bed, clear (how fast red, green and blue are lost in it),
// calm (how much the surface leans where it is still and where the wind ruffles it).
// ---------------------------------------------------------------------------------------------
const LOW = -0.02, HIGH = 1.15, AROUND = 512, UP = 64, BRIGHT = 3;   // the picture reaches from the water to a slope of 1.15 (49 degrees up)
const f = (v) => (+v).toFixed(4), V = (c) => `vec3(${c.map(f).join(', ')})`;

const LOOK_GLSL = () => /* glsl */`
uniform sampler2D uMirLook; uniform sampler2D uMirFar; uniform vec4 uMirAt;
vec3 mirLight(vec3 c) { ${LITE.on ? 'c = pow(c, vec3(2.2)); vec3 b = 0.59 * c - 0.03, a = 2.51 - 2.43 * c; return (b + sqrt(b * b + 0.56 * a * c)) / (2.0 * a) * 1.05;' : `return c * c * ${BRIGHT.toFixed(1)};`} }
// the four sides of the picture stand next to each other: north, east, south, west
vec2 mirPlace(vec3 d) {
  vec3 a = abs(d); float m = max(max(a.x, a.z), 1e-4), side, x; if (a.z >= a.x) { side = d.z < 0.0 ? 0.0 : 2.0; x = d.z < 0.0 ? d.x : -d.x; } else { side = d.x > 0.0 ? 1.0 : 3.0; x = d.x > 0.0 ? d.z : -d.z; }
  return vec2((side + 0.5 + 0.5 * x / m) * 0.25, (d.y / m - ${f(LOW)}) / ${f(HIGH - LOW)});
}
vec3 mirrorAt(vec3 w, vec3 R, float blur) {
  vec2 o = w.xz - uMirAt.xy, r = R.xz; float a = max(dot(r, r), 1e-5), b = dot(o, r), k = dot(o, o); vec3 d = R;
  for (int i = 0; i < 3; i++) {
    float D = textureLod(uMirFar, vec2(atan(d.x, -d.z) / 6.2831853, sqrt(clamp(d.y / max(length(d.xz), 1e-4) / ${f(HIGH * 1.42)}, 0.0, 1.0)) * ${f((UP - 1) / UP)} + ${f(0.5 / UP)}), 0.0).r * 100.0;
    float t = (-b + sqrt(max(b * b - a * (k - D * D), 0.0))) / a; t = max(t, 4.0); d = vec3(o.x + r.x * t, R.y * t, o.y + r.y * t);
  }
  vec2 uv = mirPlace(d); vec3 c = mirLight(textureLod(uMirLook, vec2(uv.x, min(uv.y, 0.995)), blur).rgb); vec3 s = skyLUT(R);
  return mix(c, s, max(smoothstep(0.86, 0.995, uv.y), 1.0 - uMirAt.w));
}
`;
const swap = (t, pairs) => { for (const [a, b] of pairs) { if (!t.includes(a)) throw new Error('mirror: the water has changed: ' + a.slice(0, 60)); t = t.split(a).join(b); } return t; };

/** what createWater (world/water.js) needs to draw this water, and take(): the look all round */
export function createMirror({ at, body = [0.008, 0.052, 0.060], bed = [0.150, 0.138, 0.108], clear = [1.05, 0.34, 0.30], calm = [0.030, 0.30] }) {
  const uni = { uMirLook: { value: null }, uMirFar: { value: null }, uMirAt: { value: new THREE.Vector4(at[0], at[2], at[1], 0) } };
  const text = (t) => swap(t, [
    ['vec3 waterCol(vec3 w) {', `${LOOK_GLSL()}\nvec3 waterCol(vec3 w) {`],
    ['mix(0.10, 0.50, smoothstep(0.40, 0.68,', `mix(${f(calm[0])}, ${f(calm[1])}, smoothstep(0.50, 0.74,`],
    [', open = openSky(w, R);', ', open = 1.0;'],
    ['vec3(2.2, 2.3, 3.6)', V(clear)], [': vec3(0.032, 0.031, 0.016))', `: ${V(body)})`], ['bed = vec3(0.088, 0.070, 0.046);', `bed = ${V(bed)};`], ['gPhoto(bp, 0.0, 1.3, gx, gy, sl).rgb / G_MUD, ph)', 'gPhoto(bp, 1.0, 1.9, gx, gy, sl).rgb / G_PATH, ph * 0.8)'],
    ['col = mix(col, mix(leaf, sky, open), F);', 'if (!beck) sky = mirrorAt(w, R, log2(1.0 + 900.0 * (0.0010 + 0.0065 * smoothstep(20.0, 700.0, dist)))); col = mix(col, beck ? mix(leaf, sky, open) : sky, F);'],
  ]);
  const lite = (L) => ({ ...L, pars: L.pars + LOOK_GLSL(), paint: swap(L.paint, [
    ['((a.ba - 0.5) * 0.16 + (b.ba - 0.5) * 0.10) * (0.5 + a.r)', `((a.ba - 0.5) * 0.16 + (b.ba - 0.5) * 0.10) * mix(${f(calm[0] * 2.2)}, ${f(calm[1] * 2.2)}, smoothstep(0.50, 0.74, texture2D(uNoise, w.xz / 130.0 + t * 0.002).r))`],
    [': vec3(0.088, 0.070, 0.046))', `: ${V(bed)})`], ['vec3(0.033, 0.031, 0.016) * (1.0 - ext)', `(beck ? vec3(0.033, 0.031, 0.016) : ${V(body)}) * (1.0 - ext)`], ['deep = 1.2, e = 0.0;', 'deep = 1.2, e = 0.0; if (vB.w <= 0.0) deep = clamp(w.y - texelFetch(uHeight, ivec2(clamp((w.xz - uGridOrigin) / uGridRes + 0.5, vec2(0.0), uGridSize - 1.0)), 0).r, 0.0, 3.0);'], ['vec3(5.0, 5.4, 9.0))', `(beck ? vec3(5.0, 5.4, 9.0) : ${V(clear.map((v) => v * 2.1))}))`],
    ['vec3 p = w + R * 5.0;', 'vec3 p = w + R * 5.0; if (beck) {'], ['p.y - topAt(p.xz))); }\n', 'p.y - topAt(p.xz))); } }\n'],
    ['col = mix(col, mix(vec3(0.034, 0.050, 0.017)', 'if (!beck) { col = mix(col, mirrorAt(w, R, 1.0 + 1.6 * smoothstep(20.0, 500.0, dist)), F); } else col = mix(col, mix(vec3(0.034, 0.050, 0.017)'],
  ]) });

  /** dsm: how high everything on the map stands (trees and houses too), hide: what must not be in the picture (it stands in the water itself) */
  async function take({ renderer, scene, cfg, hf, dsm, trees, terrain, far, hide = [], rest, sky }) {
    const t0 = performance.now(), C = new THREE.Vector3(at[0], at[1] + 1.2, at[2]), size = cfg.lite || cfg.mobile ? 512 : cfg.tier === 'high' ? 1024 : 768, tallness = Math.round(size * (HIGH - LOW) / 2);
    // how far: from the middle outwards in every direction, what stands up against the sky first and how high
    const table = new Uint16Array(AROUND * UP * 4), H = THREE.DataUtils.toHalfFloat, top = HIGH * 1.42; for (let i = 0; i < AROUND; i++) {
      const a = i / AROUND * Math.PI * 2, dx = Math.sin(a), dz = -Math.cos(a); let done = -1; const put = (v, d) => { for (; done < v; ) { done++; table.set([H(d / 100), 0, 0, H(1)], (done * AROUND + i) * 4); } };
      for (let r = 24; r < 2600 && done < UP - 1; r += Math.max(hf.res * 0.9, r * 0.008)) { const x = Math.round((C.x + dx * r - hf.x0) / hf.res), z = Math.round((C.z + dz * r - hf.z0) / hf.res); if (x < 0 || z < 0 || x >= hf.cols || z >= hf.rows) break; const k = z * hf.cols + x, y = Math.max(hf.h[k], dsm ? dsm[k] : -1e9) - at[1]; if (y < 0.5) continue; put(Math.min(UP - 1, Math.floor(Math.sqrt(y / r / top) * (UP - 1) + 0.5)), r); }
      put(UP - 1, 9000);
    }
    const tab = new THREE.DataTexture(table, AROUND, UP, THREE.RGBAFormat, THREE.HalfFloatType); tab.wrapS = THREE.RepeatWrapping; tab.minFilter = tab.magFilter = THREE.LinearFilter; tab.needsUpdate = true;
    // the look itself
    const cam = new THREE.PerspectiveCamera(90, 1, 0.5, 9000), n = cam.near; cam.position.copy(C); cam.projectionMatrix.makePerspective(-n, n, HIGH * n, LOW * n, n, cam.far, cam.coordinateSystem); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const was = hide.filter(Boolean).map((o) => [o, o.visible]); for (const [o] of was) o.visible = false; const sm = renderer.shadowMap.autoUpdate, auto = renderer.autoClear, disc = sky && sky.dome && sky.dome.material.uniforms.uSunDisc, sunWas = disc && disc.value; renderer.shadowMap.autoUpdate = false; if (disc) disc.value = 0;
    const opts = { depthBuffer: false, wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }, out = new THREE.WebGLRenderTarget(size * 4, tallness, opts);
    const old = new THREE.Vector4(); renderer.getViewport(old); const ratio = renderer.getPixelRatio(), cw = renderer.domElement.width, ch = renderer.domElement.height, fw = Math.min(size, cw), fh = Math.min(tallness, ch);
    const face = LITE.on ? new THREE.FramebufferTexture(fw, fh) : new THREE.WebGLRenderTarget(size, tallness, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: false }); if (LITE.on) { face.minFilter = face.magFilter = THREE.LinearFilter; }
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: LITE.on ? face : face.texture }, uLit: { value: LITE.on ? 1 : 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D t; uniform float uLit; varying vec2 vUv; void main() { vec3 c = texture2D(t, vUv).rgb; gl_FragColor = vec4(uLit > 0.5 ? c : sqrt(clamp(c / ${BRIGHT.toFixed(1)}, 0.0, 1.0)), 1.0); }`, depthTest: false, depthWrite: false, toneMapped: false })); quad.material.userData.shown = true; quad.frustumCulled = false; const sc = new THREE.Scene(); sc.add(quad); const flat = new THREE.Camera();
    for (let s = 0; s < 4; s++) {
      cam.rotation.set(0, -s * Math.PI / 2, 0); cam.updateMatrixWorld(true); if (trees) trees.update(cam.position, cam); if (terrain) terrain.update(cam); if (far && far.update) far.update(cam);
      if (LITE.on) {   // (the light way paints straight to the screen, in finished colours: it is taken from there, behind the loading page)
        renderer.setRenderTarget(null); renderer.setViewport(0, 0, fw / ratio, fh / ratio); renderer.render(scene, cam); renderer.copyFramebufferToTexture(face, new THREE.Vector2(0, 0)); quad.material.uniforms.t.value = face;
      } else { renderer.setRenderTarget(face); renderer.clear(); renderer.render(scene, cam); }
      renderer.autoClear = false; out.viewport.set(s * size, 0, size, tallness); out.texture.generateMipmaps = s === 3; renderer.setRenderTarget(out); renderer.render(sc, flat); renderer.setRenderTarget(null); renderer.autoClear = auto; if (rest) await rest();
    }
    renderer.setViewport(old); renderer.shadowMap.autoUpdate = sm; if (disc) disc.value = sunWas; for (const [o, v] of was) o.visible = v; face.dispose(); quad.geometry.dispose(); quad.material.dispose();
    uni.uMirLook.value = out.texture; uni.uMirFar.value = tab; uni.uMirAt.value.w = 1; console.info('mirror', (performance.now() - t0).toFixed(0), 'ms', size * 4, 'x', tallness);
  }
  return { key: 'mirror', uniforms: uni, text, lite, take, at };
}
