// Things people have built in the made-up worlds: bridges, houses, towers, lanterns, gates, boats. Everything is put together from the game's building kit
// (world/kit.js) with a few materials more, and can be seen once more upside down in a lake that is a mirror (twins).
import * as THREE from 'three';
import { Kit, PAINT, WOOD, METAL, CLOTH, SLATE, PRINT, kitMaterial } from '../world/kit.js';
import { U, LITE, CALM_GLSL } from '../world/shared.js';
import { shades } from '../render/shades.js';
import { WAKE, WAKE_GLSL } from './wake.js';

export { PAINT, WOOD, METAL, CLOTH, SLATE, PRINT };
/** materials of the worlds: roof tiles, thatch, things that glow, lacquer, hewn stone, lit paper, cloth that streams in the wind, marble */
export const TILE = 10, THATCH = 11, GLOW = 12, LACQUER = 13, STONE = 14, PAPER = 15, STREAM = 16, MARBLE = 17, BLOOM = 18;
/** and of the south: a wall of pale stones, lime wash, a road of setts (kG: metres along it, metres across it), the slats of a shutter */
export const LIME = 19, WASH = 20, SETT = 21, SLAT = 22;
/** the boards of a bridge one rides over: they lie along the road (kG: metres across it, metres along it). Nothing in them crosses the way one rides, so nothing flickers */
export const DECK = 28;
export const LAMP = { value: 0.55 };   // how brightly lamps burn in this world: little by day, much at night

const PAINTS = /* glsl */`
        else if (kK == ${TILE}.0) { float fx = fwidth(kG.x) / 0.27, fy = fwidth(kG.y) / 0.34, a = abs(fract(kG.x / 0.27) - 0.5) * 2.0, b = fract(kG.y / 0.34); al *= 0.74 + 0.42 * f.g; al *= mix(mix(0.42, 1.22, smoothstep(0.05, 0.75, a)), 0.92, smoothstep(0.25, 0.9, fx)); al *= 1.0 - 0.42 * (1.0 - smoothstep(0.0, 0.16 + fy, b)) * (1.0 - smoothstep(0.3, 1.0, fy)); al = mix(al, vec3(0.060, 0.078, 0.030), smoothstep(0.60, 0.80, n.b * 0.6 + f.r * 0.4) * 0.45); kR = 0.46 + 0.2 * f.g; }
        else if (kK == ${THATCH}.0) { float a = texture2D(uNoise, vec2(kG.x * 1.9, kG.y * 0.10)).a, b = texture2D(uNoise, vec2(kG.x * 0.55, kG.y * 0.35)).g; al *= 0.52 + 0.62 * a + 0.34 * b; al = mix(al, vec3(0.075, 0.095, 0.034), smoothstep(0.52, 0.74, n.b * 0.55 + f.r * 0.45) * 0.55); kR = 0.95; por = 0.5; }
        else if (kK == ${GLOW}.0 || kK == ${PAPER}.0) { kR = 0.7; por = 0.0; al *= 0.62; }
        else if (kK == ${LACQUER}.0) { al *= 0.86 + 0.22 * n.g; kR = 0.22 + 0.10 * f.g; por = 0.0; }
        else if (kK == ${STONE}.0) { float q = texture2D(uNoise, vec2(kP.x + kP.z, kP.y * 1.3) * 0.9).g; al *= 0.64 + 0.40 * q + 0.34 * (f.a - 0.2); al = mix(al, vec3(0.072, 0.092, 0.032), smoothstep(0.54, 0.76, n.b * 0.5 + f.r * 0.5) * 0.62); kR = 0.92; por = 0.5; }
        else if (kK == ${MARBLE}.0) { float q = texture2D(uNoise, vec2(kP.x + kP.z * 0.7, kP.y) * 0.33).g; al *= 0.90 + 0.14 * f.g; al = mix(al, al * vec3(0.66, 0.66, 0.72), smoothstep(0.035, 0.0, abs(q - 0.5)) * 0.5); kR = 0.24; por = 0.05; }
        else if (kK == ${STREAM}.0) { kR = 0.9; al *= 0.94 + 0.10 * f.g; }
        else if (kK == ${BLOOM}.0) { al = mix(vec3(0.90, 0.84, 0.80), al, smoothstep(0.10, 0.95, kG.y)) * (0.94 + 0.08 * f.g); kR = 0.55; por = 0.0; }
        else if (kK == ${LIME}.0) { float y = kG.y / 0.25 + (f.g - 0.5) * 0.24, r = floor(y), h = fract(sin(r * 12.9898 + 4.1) * 43758.5453), x = kG.x / (0.34 + 0.26 * h) + h * 7.0 + (f.b - 0.5) * 0.10, c = floor(x), px = max(fwidth(kG.x), fwidth(kG.y)), near = 1.0 - smoothstep(0.020, 0.090, px); vec2 s = fract(sin(vec2(c * 127.1 + r * 311.7, c * 269.5 + r * 183.3)) * 43758.5453);
          float e = max(1.0 - smoothstep(0.03, 0.16, min(fract(y), 1.0 - fract(y))), 1.0 - smoothstep(0.02, 0.09, min(fract(x), 1.0 - fract(x)))); al *= mix(1.0, 0.74 + 0.48 * s.x, near * 0.9) * (0.84 + 0.28 * n.g); al = mix(al, al * vec3(1.12, 0.94, 0.74), s.y * 0.55 * near); al *= 1.0 - 0.40 * e * near; al = mix(al, al * vec3(0.70, 0.68, 0.66), smoothstep(0.55, 0.80, n.r * 0.6 + f.r * 0.4) * 0.5); kR = 0.93; por = 0.4; }
        else if (kK == ${WASH}.0) { al *= 0.86 + 0.20 * n.g + 0.12 * (f.a - 0.5); al = mix(al, vec3(0.44, 0.36, 0.26) * (0.8 + 0.4 * f.g), smoothstep(0.60, 0.70, n.b * 0.62 + f.r * 0.38) * 0.75); al = mix(al, al * vec3(0.80, 0.74, 0.68), smoothstep(0.50, 0.75, texture2D(uNoise, vec2(kG.x * 0.9, kG.y * 0.12)).g) * 0.4); kR = 0.95; por = 0.45; }
        else if (kK == ${SETT}.0) { vec4 F = flagsAt(kG + 40.0 + (f.rg - 0.5) * 0.07, 0.80); float px = max(fwidth(kG.x), fwidth(kG.y)), k = max(px * 0.7, 0.007), q = mix(1.0, calm(0.40), F.w), j = (1.0 - smoothstep(0.018 - k, 0.018 + k, F.x)) * min(1.0, 0.020 / k) * q, far = (1.0 - smoothstep(0.16, 0.60, px)) * calm(0.80);
          al *= (0.82 + 0.26 * n.g) * (1.0 + 0.36 * (F.y - 0.5) * far) * (1.0 - 0.48 * j) * (1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.10, F.x)) * q * far); al = mix(al, al * vec3(1.07, 0.97, 0.84), F.z * 0.7 * far); kR = 0.74; por = 0.3; }
        else if (kK == ${DECK}.0) { float q = kG.x / 0.235, i = floor(q), e = abs(fract(q) - 0.5), px = fwidth(kG.x) / 0.235, near = 1.0 - smoothstep(0.35, 1.1, px), h = fract(sin(i * 12.9898 + 4.1) * 43758.5453), y = kG.y / 7.0 + h * 7.3, j = floor(y), a = fract(sin(i * 37.7 + j * 78.233) * 43758.5453), b = fract(sin(i * 37.7 + (j + 1.0) * 78.233) * 43758.5453);
          float g = texture2D(uNoise, vec2(kG.x * 2.3 + i * 0.37, kG.y * 0.040 + h)).g, r = texture2D(uNoise, vec2(kG.x * 8.0 + i * 0.71, kG.y * 0.075)).b; al *= mix(1.0, 0.86 + 0.20 * h + 0.10 * mix(a, b, smoothstep(0.80, 1.0, y - j)), near) * (0.84 + 0.24 * g + 0.20 * (r - 0.5) * near) * (1.0 + 0.07 * exp(-pow((abs(kG.x) - 0.95) / 0.55, 2.0)));
          al *= 1.0 - 0.72 * clamp((e - 0.466) / max(px, 0.004) + 0.5, 0.0, 1.0) * near - 0.05 * (1.0 - near); kR = 0.80 - 0.10 * r; por = 0.5; }
        else if (kK == ${SLAT}.0) { float v = fract(kG.y / 0.058), px = fwidth(kG.y) / 0.058; al *= mix(0.50 + 0.62 * v, 0.80, smoothstep(0.35, 1.0, px)) * (0.90 + 0.16 * n.g); kR = 0.62; por = 0.2; }`;
const GLOWS = `\n if (kK == ${GLOW}.0) totalEmissiveRadiance += kC * uLamp * lampOn(vAerialWorld.xz) * 6.0; else if (kK == ${PAPER}.0) totalEmissiveRadiance += kC * uLamp * lampOn(vAerialWorld.xz) * (0.75 + 0.5 * texture2D(uNoise, kG * 0.7).g) * 1.6; else if (kK == ${BLOOM}.0) totalEmissiveRadiance += kC * (0.05 + 0.9 * waking(awakeAt(vAerialWorld.xz, 4.0)));`;
// cloth that streams from a pole: kG.x is how far from where it is held (metres), kG.y goes round or across it
const MOVES = `\n if (kK == ${STREAM}.0) { float d = kG.x, q = uWxTime * 5.2 - d * 2.7 + aK.y * 7.0;
   #ifdef USE_INSTANCING
     q += instanceMatrix[3].x * 0.7 + instanceMatrix[3].z;
   #endif
   float w = min(1.0, d * 0.55); transformed.x += sin(q) * 0.16 * w * d * 0.55; transformed.y += (cos(q * 0.77 + 1.0) * 0.10 - 0.10) * w * d * 0.6; }
   // a water flower: drawn open; asleep its petals stand up together in a small bud
   if (kK == ${BLOOM}.0) { vec2 r = vec2(0.0);
   #ifdef USE_INSTANCING
     r = instanceMatrix[3].xz;
   #endif
   float a = smoothstep(0.0, 1.0, awakeAt(r, 4.5)), l = length(transformed); vec3 bud = vec3(transformed.xz * (0.30 - 0.20 * kG.y), l * 0.96).xzy; transformed = mix(bud * 0.66, transformed, a) * (1.0 + 0.22 * a * (1.0 - a) * 4.0); }`;
const OWN = { uniforms: {}, vertexPars: '', pars: '', paint: '', glow: '', move: '', leaf: null, fragment: null };
/** materials that only one world has: it says so before it builds anything (paint, glow, move: more of the chains above; leaf: the kind the sun shines through like a leaf) */
export const extend = (o) => { Object.assign(OWN, o); };
const more = () => ({ uniforms: { uLamp: LAMP, ...WAKE, ...OWN.uniforms }, vertexPars: WAKE_GLSL + OWN.vertexPars, pars: ` uniform float uLamp;${WAKE_GLSL} ${CALM_GLSL} float lampOn(vec2 p) { float a = awakeAt(p, 2.5); return a * (1.0 + 2.4 * waking(a)); }${OWN.pars}`, paint: PAINTS + OWN.paint, glow: GLOWS + OWN.glow, move: MOVES + OWN.move, leaf: OWN.leaf, fragment: OWN.fragment });
let own = null;
/** the one material of everything in a world (print: a picture for signs) */
export const material = (print = null) => (own ||= kitMaterial(print, 'world', more()));

// ---- what stands in or by a mirror lake is drawn once more, upside down: the thing itself turned over at the height of the water. Every corner keeps its place in the
// picture, but takes the distance of the spot of water one sees it in, so banks and boats in front of that spot hide it. Little shows where one looks steeply down
let other = null;
function twinMaterial(level, print) {
  if (other) return other; const m = more(); m.uniforms.uLevel = { value: level }; m.vertexPars = WAKE_GLSL + ' varying vec4 vTw; uniform float uLevel; '; m.pars += ' varying vec4 vTw;';
  m.vertex = { fog_vertex: `$\n { vec3 a = vAerialWorld, v = vec3(a.x, 2.0 * uLevel - a.y, a.z), C = cameraPosition; float up = max(C.y - uLevel, 0.05), t = up / max(C.y - v.y, 0.05); vec3 w = C + (v - C) * t;
      float far = distance(v, w); vec2 ph = vec2(w.x * 1.9 + uWxTime * 1.3, w.z * 2.3 - uWxTime * 1.1); v.x += (sin(ph.x + w.z * 0.9) + 0.6 * sin(ph.y * 2.3)) * 0.022 * min(far, 9.0); v.y += sin(ph.y + w.x * 1.1) * 0.030 * min(far, 9.0);
      vec4 c = projectionMatrix * viewMatrix * vec4(v, 1.0), d = projectionMatrix * viewMatrix * vec4(w, 1.0); gl_Position = vec4(c.xy, (d.z / d.w - 0.00002) * c.w, c.w); float k = up / max(distance(C, w), 0.05); vTw = vec4(a.y - uLevel, 0.02 + 0.98 * pow(1.0 - clamp(k, 0.0, 1.0), 5.0), 0.0, 0.0); }` };
  m.cut = '\n if (vTw.x < 0.0) discard; diffuseColor.a = min(vTw.y * 1.1, 0.92);';
  m.fragment = { normal_fragment_maps: '$\n normal = normalize(vNormal);' };   // (turned over, every front looks like a back: its light is that of the real thing all the same)
  other = kitMaterial(print, 'world-twin', m); other.transparent = true; other.depthWrite = false; other.blending = THREE.CustomBlending; other.blendEquation = THREE.AddEquation; other.blendSrc = THREE.SrcAlphaFactor; other.blendDst = THREE.OneMinusSrcAlphaFactor; other.blendSrcAlpha = THREE.ZeroFactor; other.blendDstAlpha = THREE.OneFactor; other.side = THREE.DoubleSide;
  return other;
}

/** keeps everything a world has built: what is drawn, what throws a shadow, what shows in the water */
export class Yard {
  constructor({ scene, level = null, print = null, far = 900 }) { this.group = new THREE.Group(); this.group.name = 'things'; this.twins = new THREE.Group(); this.twins.name = 'twins'; this.level = level; this.print = print; this.list = []; this.far = far; scene.add(this.group, this.twins); }
  /** one thing that stands where its corners are. twin: it also shows in the lake; near: how far away it is still drawn */
  put(kit, { twin = false, shadow = true, near = this.far, from = -1e9, name = '' } = {}) {
    const g = kit.isBufferGeometry ? kit : kit.done(), m = new THREE.Mesh(g, material(this.print)); m.name = name; m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; g.computeBoundingBox(); this.group.add(m); const b = g.boundingSphere, it = { m, t: null, x: b.center.x, z: b.center.z, r: b.radius, near, from };
    if (twin && this.level !== null) { const t = it.t = new THREE.Mesh(g, twinMaterial(this.level, this.print)); t.renderOrder = 3; t.frustumCulled = false; t.matrixAutoUpdate = false; this.twins.add(t); } this.list.push(it); return m;
  }
  /** many of the same: at [{ x, y, z, yaw, s, c }]; shadow: 'only' = nothing but the shadow is ever seen of it */
  many(kit, at, { twin = false, shadow = true, near = 260, from = -1e9, name = '', part = 24 } = {}) {
    const g = kit.isBufferGeometry ? kit : kit.done(), o = new THREE.Object3D(); g.computeBoundingBox();
    for (let i = 0; i < at.length; i += part) {
      const L = at.slice(i, i + part), make = (mat) => { const m = new THREE.InstancedMesh(g, mat, L.length); L.forEach((q, k) => { o.position.set(q.x, q.y, q.z); o.rotation.set(q.tilt || 0, q.yaw || 0, q.roll || 0, 'YXZ'); o.scale.setScalar(q.s || 1); o.updateMatrix(); m.setMatrixAt(k, o.matrix); if (q.c) m.setColorAt(k, new THREE.Color(...q.c)); }); m.matrixAutoUpdate = false; m.computeBoundingSphere(); m.name = name; return m; };
      const m = make(material(this.print)); m.castShadow = !!shadow; m.receiveShadow = true; if (shadow === 'only') shades.both.add(m); else this.group.add(m); const b = m.boundingSphere, it = { m, t: null, x: b.center.x, z: b.center.z, r: b.radius, near, from };
      if (twin && this.level !== null) { const t = it.t = make(twinMaterial(this.level, this.print)); t.renderOrder = 3; t.frustumCulled = false; this.twins.add(t); } this.list.push(it);
    }
  }
  /** what must not be in the look all round that the lake is given (mirror.js): it has an image of its own */
  get mirrored() { return [this.twins, ...this.list.filter((q) => q.t).map((q) => q.m)]; }
  update(camera, k = 1) { const p = camera.position; for (const q of this.list) { const d = Math.hypot(q.x - p.x, q.z - p.z) - q.r; q.m.visible = d < q.near * k && d >= q.from * k; if (q.t) q.t.visible = d < Math.min(q.near, 420) * k && p.y > this.level + 0.1; } }
}

/** boards with writing: list of { text, sub, bg, fg } -> { texture, uv: [[x0, y0, x1, y1], ...] } */
export function createPrint(list, { w = 1024, h = 208 } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), n = list.length; c.width = w; c.height = h * n; const uv = list.map((q, i) => {
    const y = i * h; g.fillStyle = q.bg || '#20140c'; g.fillRect(0, y, w, h); g.strokeStyle = q.fg || '#ffcf7a'; g.lineWidth = 5; g.strokeRect(12, y + 12, w - 24, h - 24); g.fillStyle = q.fg || '#ffcf7a'; g.textAlign = 'center'; g.textBaseline = 'middle'; const big = q.sub ? h * 0.44 : h * 0.56; let size = big; const face = (s) => `700 ${s}px Georgia, "Times New Roman", serif`; g.font = face(size); while (g.measureText(q.text).width > w * 0.90 && size > 12) g.font = face(size -= 2);
    g.fillText(q.text, w / 2, y + h * (q.sub ? 0.40 : 0.52)); if (q.sub) { g.font = `600 ${Math.round(h * 0.17)}px Georgia, "Times New Roman", serif`; g.fillText(q.sub.split('').join('\u200a'), w / 2, y + h * 0.77); } return [0, 1 - (y + h) / (h * n), 1, 1 - y / (h * n)];
  }); const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; return { texture, uv };
}

// ---------------------------------------------------------------- shapes
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** a strip of faces from rows of points: rows[j][i] = [x, y, z], uv(i, j) in metres */
export function sheet(K, rows, col, kind, uv, { flip = false, smooth = true } = {}) {
  const m = rows.length, n = rows[0].length, P = new Float32Array(m * n * 3), G = new Float32Array(m * n * 2), I = []; rows.forEach((r, j) => r.forEach((p, i) => { P.set(p, (j * n + i) * 3); G.set(uv ? uv(i, j) : [0, 0], (j * n + i) * 2); }));
  for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (flip) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('grain', new THREE.BufferAttribute(G, 2)); g.setIndex(I); if (!smooth) g = g.toNonIndexed(); g.computeVertexNormals(); return K.add(g, col, kind, kind === STREAM ? { uv: I.flatMap((k) => [G[k * 2], G[k * 2 + 1]]) } : {});   // (cloth has to know how far it is from where it is held; everything else starts its grain somewhere else each time)
}
/** a roof with swept-up corners: outside w x d at height y, inside iw x id at y + h (id 0: a ridge). lift: how far the corners turn up; thick: of its edge */
export function roof(K, { w, d, iw = 0, id = 0, y, h, lift = 0.5, thick = 0.22, sag = 1.45, col, kind = TILE, rim = [0.060, 0.038, 0.026], su = 9, sv = 5, x = 0, z = 0, under = true, ridge = null }) {
  const A = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], B = [[-iw / 2, id / 2], [iw / 2, id / 2], [iw / 2, -id / 2], [-iw / 2, -id / 2]];
  const pt = (k, u, v) => { const a = A[k], b = A[(k + 1) % 4], p = B[k], q = B[(k + 1) % 4], ox = a[0] + (b[0] - a[0]) * u, oz = a[1] + (b[1] - a[1]) * u, ix = p[0] + (q[0] - p[0]) * u, iz = p[1] + (q[1] - p[1]) * u, e = Math.abs(2 * u - 1); return [x + ox + (ix - ox) * v, y + h * Math.pow(v, sag) + lift * Math.pow(e, 3.2) * Math.pow(1 - v, 2.6), z + oz + (iz - oz) * v]; };
  for (let k = 0; k < 4; k++) {
    const L = k % 2 ? d : w, s = Math.hypot(h, (k % 2 ? w - iw : d - id) / 2), rows = []; for (let j = 0; j <= sv; j++) { const r = []; for (let i = 0; i <= su; i++) r.push(pt(k, i / su, j / sv)); rows.push(r); }
    sheet(K, rows, col, kind, (i, j) => [i / su * L, (1 - j / sv) * s]);
    const low = (i, dy) => { const p = pt(k, i / su, 0); return [p[0], p[1] - dy, p[2]]; }, r0 = [], r1 = [], r2 = []; for (let i = 0; i <= su; i++) { r0.push(low(i, 0)); r1.push(low(i, thick)); const q = pt(k, i / su, 0.45); r2.push([q[0], y - thick * 0.6, q[2]]); }
    sheet(K, [r1, r0], kind === THATCH ? [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7] : rim, kind === THATCH ? THATCH : WOOD, (i, j) => [i / su * L, j * thick], { smooth: false }); if (under) sheet(K, [r2, r1], [rim[0] * 1.5, rim[1] * 1.5, rim[2] * 1.5], WOOD, (i, j) => [i / su * L, j], { smooth: false });
    // the hips: a raised line where two sides meet
    const hip = []; for (let j = 0; j <= 4; j++) { const p = pt(k, 0, j / 4); hip.push([p[0], p[1] + 0.05, p[2]]); } K.pipe(hip, kind === THATCH ? 0.10 : 0.075, kind === THATCH ? col : [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], kind === THATCH ? THATCH : SLATE, 5, 6);
  }
  if (iw > 0 && id === 0) { const r = ridge || {}; K.box(iw + 0.5, 0.26, 0.30, x, y + h + 0.05, z, r.col || [col[0] * 0.75, col[1] * 0.75, col[2] * 0.75], r.kind ?? SLATE); if (r.ends) for (const s of [-1, 1]) K.box(0.20, 0.55, 0.34, x + s * (iw / 2 + 0.24), y + h + 0.17, z, r.ends, r.kind ?? SLATE); }
  return K;
}
const TIMBER = [0.060, 0.038, 0.026], WARM = [1.0, 0.66, 0.30], PLASTER = [0.72, 0.68, 0.59];
/** a wall from a to b ([x, z], its outside on the left going from a to b), in bays: P plaster, W paper window over boards, D paper doors, B boards, G lattice, O open */
export function wall(K, a, b, y, h, bays, { frame = TIMBER, plaster = PLASTER, paper = WARM, post = 0.13 } = {}) {
  const n = bays.length, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), t = L / n, yaw = Math.atan2(-dz, dx);
  K.at(a[0], y, a[1], yaw, () => {   // in here x runs along the wall, -z is outside
    for (let i = 0; i <= n; i++) K.box(post, h, post, i * t, h / 2, 0, frame, WOOD); K.box(L, post, post * 0.9, L / 2, h - post / 2, 0, frame, WOOD); K.box(L, post, post * 0.9, L / 2, post / 2, 0, frame, WOOD);
    for (let i = 0; i < n; i++) {
      const c = bays[i], x0 = i * t + post / 2, x1 = (i + 1) * t - post / 2, m = (x0 + x1) / 2, w = x1 - x0, pane = (y0, y1, col, kind) => K.face([x1, y0, 0.03], [x0, y0, 0.03], [x0, y1, 0.03], [x1, y1, 0.03], col, kind, { uv: [x0, y1, x1, y0] }); if (c === 'O') continue;
      const bars = (y0, y1, nx, ny, r = 0.022) => { for (let q = 1; q < nx; q++) K.box(r, y1 - y0, r, x0 + w * q / nx, (y0 + y1) / 2, 0, frame, WOOD); for (let q = 1; q < ny; q++) K.box(w, r, r, m, y0 + (y1 - y0) * q / ny, 0, frame, WOOD); };
      if (c === 'P') { pane(post, h - post, plaster, PAINT); K.box(w, post * 0.7, post * 0.6, m, h * 0.60, 0, frame, WOOD); }
      else if (c === 'W') { const s = h * 0.36; pane(post, s, [0.13, 0.085, 0.055], WOOD); pane(s, h - post, paper, PAPER); K.box(w, post * 0.6, post * 0.7, m, s, 0, frame, WOOD); bars(s, h - post, 4, 4); }
      else if (c === 'D') { pane(h * 0.14, h - post, paper, PAPER); pane(post, h * 0.14, [0.13, 0.085, 0.055], WOOD); K.box(0.05, h - post * 2, 0.05, m, h / 2, 0, frame, WOOD); bars(h * 0.14, h - post, 6, 5); }
      else if (c === 'B') { pane(post, h - post, [0.15, 0.098, 0.062], WOOD); for (let q = 1; q < 5; q++) K.box(0.03, h - post * 2, 0.03, x0 + w * q / 5, h / 2, 0, [0.10, 0.065, 0.042], WOOD); }
      else if (c === 'G') { pane(post, h - post, [0.045, 0.033, 0.025], WOOD); for (let q = 1; q < 9; q++) K.box(0.035, h - post * 2, 0.045, x0 + w * q / 9, h / 2, 0, frame, WOOD); }
    }
  });
  return K;
}
/** four walls round a box w x d (front = +z) */
const room = (K, w, d, y, h, [front, right, back, left], o) => { wall(K, [w / 2, d / 2], [-w / 2, d / 2], y, h, front, o); wall(K, [w / 2, -d / 2], [w / 2, d / 2], y, h, right, o); wall(K, [-w / 2, -d / 2], [w / 2, -d / 2], y, h, back, o); wall(K, [-w / 2, d / 2], [-w / 2, -d / 2], y, h, left, o); return K; };
/** a hanging lantern of paper (its top at 0) */
export function paperLantern(K, x, y, z, { r = 0.17, h = 0.42, col = WARM, cap = TIMBER } = {}) { const P = []; for (let i = 0; i <= 8; i++) { const t = i / 8, q = Math.sin(Math.PI * (0.10 + 0.80 * t)); P.push([r * Math.pow(q, 0.55) * (i % 2 ? 1 : 0.96), -h * (1 - t) - 0.04]); } K.lathe(P, x, y, z, col, PAPER, 12); K.cyl(r * 0.52, r * 0.52, 0.045, x, y - 0.05, z, cap, WOOD, 10); K.cyl(r * 0.52, r * 0.52, 0.045, x, y - h - 0.075, z, cap, WOOD, 10); return K; }
