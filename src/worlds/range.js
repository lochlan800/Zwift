import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL, FINE_GLSL } from '../world/shared.js';

// ---------------------------------------------------------------------------------------------
// The mountains round a made-up world: a ring of land from the edge of the map to fifteen kilometres out. Nobody can go there, it is only looked at.
//
// A world says where its mountains stand and how high they are (shape), and what grows or lies on them (look): two pieces of shader text. Everything
// else is done once, while the ride is loading, by the graphics chip: water cuts its gullies into the slopes, the smaller ones running into the bigger
// ones (every set of them follows the slope the sets before it have left), then the sun and the shadows are worked out, and the whole ring is kept as
// one picture. What is left to do for each frame is to put that picture on a net and some air in front of it, which even a weak laptop can do.
//
// The picture goes round: across is the direction (more of it where the big mountain stands), up is how far away.
// ---------------------------------------------------------------------------------------------
const NEARLY = 7800, SQUEEZE = 8900, TABLE = 2048, TAU = Math.PI * 2;
export const SQUEEZE_GLSL = /* glsl */`
void squeeze(inout vec4 clip) {   // what lies further off than the camera can see: only its depth is changed, not where it is in the picture
  float d = clip.w; if (d > ${NEARLY}.0) { float e = ${NEARLY}.0 + ${SQUEEZE - NEARLY}.0 * (1.0 - exp(-(d - ${NEARLY}.0) / 12000.0)); clip.z += projectionMatrix[3][2] * (d / e - 1.0); }   // (the same place, drawn in to e metres: right for a slanting near side too, see render/flatmirror.js)
}
`;
const NOISE = /* glsl */`
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), u.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + 1.0), u.x), u.y); }
const mat2 TURN = mat2(0.80, 0.60, -0.60, 0.80);
float fbm(vec2 p, int n) { float a = 0.5, s = 0.0, w = 0.0; for (int i = 0; i < n; i++) { s += a * noise(p); w += a; p = TURN * p * 2.03 + 17.3; a *= 0.5; } return s / w; }
// mountains with edges: 1 along the crests
float ridged(vec2 p, int n) { float a = 0.5, s = 0.0, w = 0.0, k = 1.0; for (int i = 0; i < n; i++) { float r = 1.0 - abs(2.0 * noise(p) - 1.0); r *= r; s += a * r * k; w += a; k = clamp(r * 1.6, 0.0, 1.0); p = TURN * p * 2.07 + 9.1; a *= 0.52; } return s / w; }
// a volcano: steep at the top, running out flat, with a broken rim
float cone(vec2 p, vec2 c, float top, float wide, float mouth) { vec2 q = p - c; float r = length(q), a = atan(q.y, q.x); r *= 1.0 + 0.05 * sin(a * 2.0 + 0.7) + 0.035 * sin(a * 5.0 + 2.0); float y = top * exp(-max(r - mouth, 0.0) / wide); float rim = 1.0 - smoothstep(mouth * 0.35, mouth, r); return y - rim * top * 0.045 * (0.6 + 0.8 * noise(vec2(a * 2.2 + 9.0, 1.0))); }
float hump(vec2 p, vec2 c, float top, float wide) { float d = length(p - c) / wide; return top * exp(-d * d); }
`;
const PLACE = /* glsl */`
uniform highp sampler2D uRound; uniform highp sampler2D uBack; uniform vec3 uMid; uniform float uReach;
const float BEND = 1.32;
vec4 roundAt(float u) { float f = fract(u) * ${TABLE}.0, i = floor(f); return mix(texelFetch(uRound, ivec2(int(i), 0), 0), texelFetch(uRound, ivec2(int(i) + 1, 0), 0), f - i); }   // direction, distance and height of the edge of the map
float awayAt(float r0, float v) { return r0 + (uReach - r0) * pow(max(v, 0.0), BEND); }
vec2 spotAt(float u, float v, out vec4 R) { R = roundAt(u); float r = awayAt(R.y, v); return uMid.xz + vec2(sin(R.x), -cos(R.x)) * r; }
// and back: where in the picture a place on the ground is (v below 0: on the map itself)
vec2 pictureAt(vec2 p) { vec2 q = p - uMid.xz; float r = length(q), a = fract(atan(q.x, -q.y) / ${TAU.toFixed(7)}) * ${TABLE}.0, i = floor(a); float u = mix(texelFetch(uBack, ivec2(int(i), 0), 0).r, texelFetch(uBack, ivec2(int(i) + 1, 0), 0).r, a - i), r0 = roundAt(u).y; return vec2(u, r < r0 ? -1.0 : pow((r - r0) / (uReach - r0), 1.0 / BEND)); }
`;
const HIGH = /* glsl */`
uniform sampler2D uHigh; uniform vec2 uSize;
vec4 highAt(vec2 t) { return textureLod(uHigh, vec2(t.x, clamp(t.y, 0.5 / uSize.y, 1.0 - 0.5 / uSize.y)), 0.0); }
float tall(vec2 t) { vec4 q = highAt(t); return q.r + q.g - 500.0; }
`;
const FLAT_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const HEIGHT_FS = (shape) => /* glsl */`
precision highp float; varying vec2 vUv; uniform vec4 uCut;
${NOISE} ${PLACE} ${shape}
// little waves with their crests running down the slope: across it they go up and down
vec3 gullies(vec2 p, vec2 side, float sharp) {
  vec2 i = floor(p), f = p - i; vec3 s = vec3(0.0); float W = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y)), q = f - o + (h2(i + o) - 0.5) * 0.8; float w = exp(-2.2 * dot(q, q)), a = 6.2831853 * dot(q, side), ca = cos(a), sa = sin(a), hs = sin(a * 0.5);
    s += w * mix(vec3(ca, -sa * side), vec3(1.0 - 2.0 * abs(hs), -cos(a * 0.5) * sign(hs) * side), sharp); W += w;
  }
  return s / W;
}
void main() {
  vec4 R; vec2 p = spotAt(vUv.x, vUv.y, R); float out1 = awayAt(R.y, vUv.y) - R.y, grow = smoothstep(0.0, uCut.w, out1);
  const float E = 26.0; vec2 a = rangeShape(p), b = rangeShape(p + vec2(E, 0.0)), c = rangeShape(p + vec2(0.0, E));
  float h = a.x, cut = a.y * grow, deep = 0.0, wl = uCut.x, w = 1.0, W = 0.0; vec2 g = vec2(b.x - h, c.x - h) / E * grow;
  for (int i = 0; i < 7; i++) {
    float s = length(g); vec2 side = vec2(-g.y, g.x) / max(s, 1e-4); float k = smoothstep(0.03, 0.40, s) * cut, am = wl * uCut.y * k;
    vec3 e = gullies(p / wl + float(i) * 7.31, side, uCut.z); h += am * (e.x - 0.25); g += am * e.yz * (6.2831853 / wl); deep += e.x * w * k; W += w; wl *= 0.53; w *= 0.72;
  }
  h = mix(R.z, h, grow) + 500.0; float hi = floor(h / 16.0) * 16.0; gl_FragColor = vec4(hi, h - hi, deep / W, a.y);
}`;

// the net: every knot moves a little towards or away from us, to the place that stands highest against the sky, so that no crest is cut off between two knots
const NET_FS = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec2 uNet;
${PLACE} ${HIGH}
void main() {
  float u = floor(vUv.x * uNet.x) / uNet.x, j = floor(vUv.y * uNet.y), v = j / (uNet.y - 1.0), best = -1e9, at = v; vec4 R = roundAt(u);
  if (j > 0.5 && j < uNet.y - 1.5) for (int k = -4; k <= 4; k++) { float t = v + float(k) * 0.11 / (uNet.y - 1.0), e = (tall(vec2(u, t)) - R.z) / awayAt(R.y, t) - abs(float(k)) * 2e-5; if (e > best) { best = e; at = t; } }
  float h = tall(vec2(u, at)) + 500.0, hi = floor(h / 16.0) * 16.0; gl_FragColor = vec4(at, hi, h - hi, 1.0);
}`;

// what it looks like: its own colour, and how much of the sun gets there
const LOOK_FS = (look) => /* glsl */`
precision highp float; varying vec2 vUv; uniform vec3 uSun; uniform vec2 uStep; uniform float uRough;
${NOISE} ${PLACE} ${HIGH}
float crowns(vec2 p, out vec2 tilt) {   // a wood from far off: every crown is a little hill
  vec2 i = floor(p), f = p - i; float best = 9.0, who = 0.0; vec2 to = vec2(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), q = o + 0.15 + 0.7 * h2(i + o) - f; float d = dot(q, q); if (d < best) { best = d; to = q; who = h1(i + o + 3.7); } }
  tilt = -to * 1.5; return who;
}
${look}
void main() {
  vec4 R; vec2 p = spotAt(vUv.x, vUv.y, R), e = uStep; vec4 Ra, t = highAt(vUv); float h = tall(vUv), far = awayAt(R.y, vUv.y);
  float v0 = max(vUv.y - e.y, 0.0), v1 = min(vUv.y + e.y, 1.0);
  vec2 pa = spotAt(vUv.x - e.x, vUv.y, Ra), pb = spotAt(vUv.x + e.x, vUv.y, Ra), pc = spotAt(vUv.x, v0, Ra), pd = spotAt(vUv.x, v1, Ra);
  vec3 A = vec3(pb.x - pa.x, tall(vec2(vUv.x + e.x, vUv.y)) - tall(vec2(vUv.x - e.x, vUv.y)), pb.y - pa.y), B = vec3(pd.x - pc.x, tall(vec2(vUv.x, v1)) - tall(vec2(vUv.x, v0)), pd.y - pc.y), n = normalize(cross(A, B)); if (n.y < 0.0) n = -n;
  // how open it is to the sky: lower than what stands round about means less light
  float open = 1.0; { float s = 0.0, w = 0.0; for (int k = 0; k < 16; k++) { float an = float(k) * 2.39996, r = 60.0 * pow(1.34, float(k)); vec2 q = p + vec2(cos(an), sin(an)) * r, c = pictureAt(q); if (c.y < 0.0) continue; s += clamp((tall(c) - h) / r, -0.6, 1.6); w += 1.0; } open = clamp(1.0 - 0.95 * s / max(w, 1.0), 0.25, 1.15); }
  // the shadows of the mountains on each other
  float lit = 1.0; { vec2 d = normalize(uSun.xz); float tl = uSun.y / length(uSun.xz), r = 24.0; for (int k = 0; k < 44; k++) { vec2 c = pictureAt(p + d * r); if (c.y > 1.0) break; if (c.y >= 0.0) lit = min(lit, 0.5 + (h + 6.0 + r * tl - tall(c)) / (10.0 + r * 0.035)); if (lit <= 0.0) break; r += 20.0 + r * 0.095; } lit = smoothstep(0.0, 1.0, clamp(lit, 0.0, 1.0)); }
  float soft = 0.0; vec3 m = n; vec3 alb = rangeLook(vec3(p.x, h, p.y), far, t.b, open, m, soft);
  float c = dot(m, uSun), sun = max(mix(c, (c + 0.45) / 1.45, soft), 0.0) * lit;
  gl_FragColor = vec4(sqrt(clamp(alb * mix(0.55, 1.0, open), 0.0, 1.0)), sqrt(clamp(sun, 0.0, 1.0)));
}`;

const RING_VS = /* glsl */`
attribute vec2 position2; attribute float iPart; uniform sampler2D uNetMap; uniform vec2 uNet; uniform float uPer; varying vec3 vW; varying vec2 vU;
${PLACE} ${SQUEEZE_GLSL}
void main() {
  float i = position2.x + iPart * uPer, j = position2.y, u = i / uNet.x; vec4 R = roundAt(u); float v = 0.0, h = R.z - 7.0, r = R.y * 0.990;
  if (j > 0.5) { vec4 q = texelFetch(uNetMap, ivec2(int(mod(i, uNet.x) + 0.5), int(j - 0.5)), 0); v = q.x; h = q.y + q.z - 500.0 - (j < 1.5 ? 0.3 : 0.0); r = awayAt(R.y, v); }
  vW = vec3(uMid.x + sin(R.x) * r, h, uMid.z - cos(R.x) * r); vU = vec2(u, v); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); squeeze(gl_Position);
}`;
const RING_FS = (own) => /* glsl */`
#include <common>
uniform sampler2D uPaint; uniform sampler2D uNoise; uniform vec3 uAir; uniform vec3 uAirTint; uniform float uSunI; uniform vec3 uSkyAmb; uniform float uTime; varying vec3 vW; varying vec2 vU;
${FINE_GLSL} ${AERIAL_GLSL} ${GRID_GLSL}
// air: thick down in the valleys, thin round the summits. x: how far one sees down there (m), y: how high it reaches (m), z: where it starts (m)
vec3 rangeAir(vec3 col, vec3 w) {
  vec3 rd; float dist, t = aerialAmount(w, rd, dist), up = max(w.y - uAir.z, 1.0) / uAir.y, thin = (1.0 - exp(-up)) / up; float more = max(dist - 1900.0, 0.0) / uAir.x * thin; t = 1.0 - (1.0 - min(t, 0.45)) * exp(-more);
  vec3 fc = skyLUT(normalize(vec3(rd.x, max(rd.y, 0.015), rd.z))); float fl = dot(fc, vec3(0.2126, 0.7152, 0.0722)); fc *= min(1.0, 1.25 / max(fl, 1e-4));
  float at = dot(normalize(rd.xz + 1e-5), normalize(uSunDir.xz + 1e-5)); fc *= mix(uAirTint, vec3(1.0), smoothstep(-0.2, 0.9, at)); col *= mix(vec3(1.0), vec3(0.90, 0.95, 1.04), clamp(t * 1.5, 0.0, 1.0)); return mix(col, fc, t);
}
${own || ''}
void main() {
  vec4 a = texture2D(uPaint, vU); vec3 alb = a.rgb * a.rgb; float sun = a.a * a.a, near = 1.0 - smoothstep(2500.0, 9000.0, distance(vW, cameraPosition));
  float g = texture2D(uNoise, vW.xz / 173.0 + vW.y / 97.0).g * 0.6 + texture2D(uNoise, vW.xz / 41.0 + vW.y / 29.0).b * 0.4; alb *= 1.0 + (g - 0.5) * (0.35 + 0.35 * near); sun *= 1.0 + (g - 0.5) * 0.5;
  vec3 col = alb * (uSunColor * uSunI * 0.3183 * sun * cloudSun(vW) + uSkyAmb * 0.92);
  ${own ? 'col = rangeOwn(col, vW, vU);' : ''}
  gl_FragColor = vec4(rangeAir(col, vW), 0.4);
}`;

/** R: a world's own mountains { shape, look, own, reach, cut: { wide, deep, sharp, start }, focus: [[direction, how wide, how much finer], …], air: { see, high, from, tint }, top } */
export async function createRange({ renderer, scene, hf, cfg, sunDir, R, slicer }) {
  const t0 = performance.now(), low = cfg.tier === 'low', lite = !!cfg.lite, cx = hf.x0 + hf.width / 2, cz = hf.z0 + hf.depth / 2, hx = hf.width / 2, hz = hf.depth / 2, reach = R.reach || 15000;
  // directions: more of the picture for what matters
  const dens = (a) => { let d = 1; for (const [c, w, k] of R.focus || []) { let q = Math.abs(a - c) % TAU; if (q > Math.PI) q = TAU - q; d += k * Math.exp(-((q / w) ** 2)); } return d; }, N = 16384, sum = new Float64Array(N + 1); for (let i = 0; i < N; i++) sum[i + 1] = sum[i] + dens((i + 0.5) / N * TAU);
  const all = sum[N], rnd = new Float32Array((TABLE + 1) * 4), back = new Float32Array((TABLE + 1) * 4), edge = (a) => 0.9995 * Math.min(hx / Math.max(Math.abs(Math.sin(a)), 1e-6), hz / Math.max(Math.abs(Math.cos(a)), 1e-6));
  for (let k = 0, i = 0; k <= TABLE; k++) { const want = k / TABLE * all; while (i < N - 1 && sum[i + 1] < want) i++; const a = Math.min(TAU, (i + (want - sum[i]) / (sum[i + 1] - sum[i])) / N * TAU), r = edge(a); rnd.set([a, r, hf.sample(cx + Math.sin(a) * r, cz - Math.cos(a) * r), 0], k * 4); back.set([sum[Math.round(k / TABLE * N)] / all, 0, 0, 1], k * 4); }
  const table = (d) => { const t = new THREE.DataTexture(d, TABLE + 1, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const W = lite || cfg.mobile ? 2048 : 4096, H = lite ? 512 : low || cfg.mobile ? 640 : 1024, max = renderer.capabilities.maxTextureSize, w = Math.min(W, max), nx = lite ? 576 : low ? 768 : cfg.tier === 'high' ? 1344 : 1056, ny = lite ? 48 : low ? 60 : cfg.tier === 'high' ? 104 : 84, parts = 24, per = nx / parts;
  const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, generateMipmaps: false }, high = new THREE.WebGLRenderTarget(w, H, { ...half, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), net = new THREE.WebGLRenderTarget(nx, ny, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const paint = new THREE.WebGLRenderTarget(w, H, { depthBuffer: false, wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: low ? 2 : 4 });
  const cut = R.cut || {}, place = { uRound: { value: table(rnd) }, uBack: { value: table(back) }, uMid: { value: new THREE.Vector3(cx, 0, cz) }, uReach: { value: reach } };
  const uni = { ...place, uHigh: { value: high.texture }, uSize: { value: new THREE.Vector2(w, H) }, uStep: { value: new THREE.Vector2(1 / w, 1 / H) }, uNet: { value: new THREE.Vector2(nx, ny) }, uSun: { value: sunDir.clone() }, uRough: { value: w / 4096 }, uCut: { value: new THREE.Vector4(cut.wide || 2300, cut.deep ?? 0.075, cut.sharp ?? 0.5, cut.start || 1100) } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(), cam = new THREE.Camera(); quad.frustumCulled = false; sc.add(quad);
  // in strips, with a breath between them: no single order keeps a weak chip busy for long
  const pass = async (fs, rt, strips) => {
    const m = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: FLAT_VS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: false }); m.userData.shown = true; quad.material = m; rt.scissorTest = true; const mips = rt.texture.generateMipmaps; rt.texture.generateMipmaps = false;
    for (let i = 0; i < strips; i++) { const y0 = Math.round(rt.height * i / strips), y1 = Math.round(rt.height * (i + 1) / strips); rt.scissor.set(0, y0, rt.width, y1 - y0); if (i === strips - 1) rt.texture.generateMipmaps = mips; const old = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(old); renderer.autoClear = auto; if (slicer) await slicer.tick(); else await new Promise((ok) => setTimeout(ok)); }
    rt.scissorTest = false; m.dispose();
  };
  await pass(HEIGHT_FS(R.shape), high, 16); await pass(NET_FS, net, 1); await pass(LOOK_FS(R.look), paint, 16); high.dispose(); quad.geometry.dispose();

  const pos = new Uint16Array((per + 1) * (ny + 1) * 2), idx = []; for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= per; i++, k++) { pos[k * 2] = i; pos[k * 2 + 1] = j; if (i < per && j < ny) { const a = k, b = k + 1, c = k + per + 1, d = c + 1; idx.push(a, b, c, b, d, c); } }
  const geo = new THREE.InstancedBufferGeometry(), which = new THREE.InstancedBufferAttribute(new Float32Array(parts), 1); which.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position2', new THREE.BufferAttribute(pos, 2)); geo.setAttribute('iPart', which); geo.setIndex(idx); geo.instanceCount = parts;
  const air = R.air || {}, mat = new THREE.ShaderMaterial({ name: 'Range', uniforms: { ...U, ...place, uNetMap: { value: net.texture }, uNet: uni.uNet, uPer: { value: per }, uPaint: { value: paint.texture }, uAir: { value: new THREE.Vector3(air.see || 15000, air.high || 900, air.from ?? 50) }, uAirTint: { value: new THREE.Color(...(air.tint || [0.72, 0.85, 1.05])) }, ...(R.uniforms || {}) }, vertexShader: RING_VS, fragmentShader: RING_FS(R.own), side: THREE.DoubleSide });
  const ring = new THREE.Mesh(geo, mat); ring.name = 'range'; ring.frustumCulled = false; ring.renderOrder = 3; ring.matrixAutoUpdate = false; scene.add(ring);

  // only the parts of the ring that are in the picture: a part is its eight corners
  const box = Array.from({ length: parts }, (_, s) => { const c = []; for (const k of [s, s + 1]) { const u = (k * per / nx % 1) * TABLE, i = Math.floor(u), a = rnd[i * 4] + (rnd[(i + 1) * 4] - rnd[i * 4]) * (u - i), a1 = k === parts ? TAU : a; for (const r of [edge(a1) * 0.985, reach * 1.02]) for (const y of [-120, R.top || 3000]) c.push(new THREE.Vector3(cx + Math.sin(a1) * r, y, cz - Math.cos(a1) * r)); } return c; });
  const fr = new THREE.Frustum(), M = new THREE.Matrix4(); let shown = '';
  const update = (camera) => {
    fr.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let n = 0, key = '';
    for (let s = 0; s < parts; s++) { let inside = true; for (let k = 0; k < 4 && inside; k++) { const pl = fr.planes[k]; let any = false; for (const p of box[s]) if (pl.distanceToPoint(p) > -60) { any = true; break; } inside = any; } if (inside) { which.array[n++] = s; key += s + ','; } }
    geo.instanceCount = n; if (key !== shown) { shown = key; which.needsUpdate = true; }
  };
  console.info('range', (performance.now() - t0).toFixed(0), 'ms', w, 'x', H, 'net', nx, 'x', ny);
  return { group: ring, mesh: ring, mat, update, net, paint, uniforms: mat.uniforms, place, reach };
}
