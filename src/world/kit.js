import * as THREE from 'three';
import { patchMaterial, OCC_GLSL, GRID_GLSL } from './shared.js';
import { shades, Watch, Sides } from '../render/shades.js';

// =====================================================================================
// A small building kit for things made by people that stand about in a street: tables, chairs, sunshades, benches, bins, post boxes.
// Every piece carries its colour, what it is made of and which way its grain runs; one material draws them all.
// A piece can take the colour of the single thing (tint), so a row of chairs need not all be alike.
// =====================================================================================
export const PAINT = 0, WOOD = 1, METAL = 2, CLOTH = 3, PLANT = 4, LIGHT = 5, GLAZE = 6, PRINT = 7, IRON = 8, SLATE = 9;

const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.part = 0; this.stack = null; }
  /** everything added inside f is moved (and turned about the vertical) */
  at(x, y, z, yaw, f) { const was = this.stack, m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z); this.stack = was ? was.clone().multiply(m) : m; f(this); this.stack = was; return this; }
  add(g, col, kind = PAINT, o = {}) {
    if (o.rx || o.ry || o.rz || o.x || o.y || o.z) { M.compose(V.set(o.x || 0, o.y || 0, o.z || 0), Q.setFromEuler(E.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'YXZ')), ONE); g.applyMatrix4(M); }
    if (g.index) g = g.toNonIndexed(); const P = g.attributes.position, N = g.attributes.normal, n = P.count, m = this.stack, id = this.part++ * 0.377, uv = o.uv, G = g.attributes.grain; const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < n; i++) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(N, i); if (m) { a.applyMatrix4(m); b.transformDirection(m); } this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); this.c.push(col[0], col[1], col[2]); this.k.push(kind, o.tint ? 1 : 0, uv ? uv[i * 2] : G ? G.getX(i) + id : id, uv ? uv[i * 2 + 1] : G ? G.getY(i) + id * 1.7 : 0); }
    return this;
  }
  box(w, h, d, x, y, z, col, kind = PAINT, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), P = g.attributes.position, n = P.count, gr = new Float32Array(n * 2), ax = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    for (let i = 0; i < n; i++) { const v = [P.getX(i), P.getY(i), P.getZ(i)]; gr[i * 2] = v[ax]; gr[i * 2 + 1] = v[(ax + 1) % 3] + v[(ax + 2) % 3]; } g.setAttribute('grain', new THREE.BufferAttribute(gr, 2)); return this.add(g, col, kind, { ...o, x, y, z });
  }
  /** upright, from y to y + h; r0 at the foot, r1 at the top */
  cyl(r0, r1, h, x, y, z, col, kind = PAINT, seg = 10, o = {}) { const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, !!o.open); g.translate(0, h / 2, 0); return this.add(g, col, kind, { ...o, x, y, z }); }
  rod(a, b, r, col, kind = METAL, seg = 6, o = {}) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = new THREE.CylinderGeometry(o.r1 ?? r, r, l, seg, 1, !o.caps); g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a[0], a[1], a[2]); return this.add(g, col, kind, { tint: o.tint });
  }
  /** bent pipe through the points */
  pipe(pts, r, col, kind = METAL, seg = 6, steps = 0, o = {}) { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), !!o.closed, 'catmullrom', o.tight ?? 0.5); return this.add(new THREE.TubeGeometry(c, steps || pts.length * 4, r, seg, !!o.closed), col, kind, { tint: o.tint }); }
  /** turned on a lathe: [[radius, height], ...] from the bottom up */
  lathe(P, x, y, z, col, kind = PAINT, seg = 16, o = {}) { return this.add(new THREE.LatheGeometry(P.map((p) => new THREE.Vector2(Math.max(1e-4, p[0]), p[1])), seg), col, kind, { ...o, x, y, z }); }
  ball(r, x, y, z, col, kind = PAINT, w = 8, h = 6, o = {}) { const g = new THREE.SphereGeometry(r, w, h); if (o.sy) g.scale(1, o.sy, 1); return this.add(g, col, kind, { ...o, x, y, z }); }
  /** flat four-cornered piece, corners anticlockwise as seen from its front; uv: where it lies on the picture (left, top, right, bottom), first corner bottom left */
  face(a, b, c, d, col, kind = PAINT, o = {}) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); const u = o.uv; return this.add(g, col, kind, { tint: o.tint, uv: u ? [u[0], u[3], u[2], u[3], u[2], u[1], u[0], u[3], u[2], u[1], u[0], u[1]] : null });
  }
  /** left and right change places (everything so far) */
  mirror() { const { p, n, c, k } = this; for (let i = 0; i < p.length; i += 3) { p[i] = -p[i]; n[i] = -n[i]; } const swap = (a, s) => { for (let i = 0; i < a.length; i += s * 3) for (let j = 0; j < s; j++) { const v = a[i + s + j]; a[i + s + j] = a[i + 2 * s + j]; a[i + 2 * s + j] = v; } }; swap(p, 3); swap(n, 3); swap(c, 3); swap(k, 4); return this; }
  done() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); f('position', this.p, 3); f('normal', this.n, 3); f('aC', this.c, 3); f('aK', this.k, 4); g.computeBoundingSphere(); return g;
  }
}

/** one material for all of it. picture: what printed pieces show; more: what a made-up world adds to it (worlds/things.js) */
export function kitMaterial(picture = null, key = 'kit', more = null) {
  return patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }), {
    key, uniforms: { uPrint: { value: picture }, ...(more && more.uniforms) }, vertexPars: (more && more.vertexPars || '') + 'attribute vec3 aC; attribute vec4 aK; varying vec3 kC, kP; varying vec2 kG; flat varying float kK; uniform float uWxTime; uniform vec2 uWind;',
    vertex: { begin_vertex: `$
      kC = aC; kK = floor(aK.x + 0.5); kG = aK.zw; kP = position;
      #ifdef USE_INSTANCING_COLOR
        kC *= mix(vec3(1.0), instanceColor, aK.y);
      #endif
      if (kK == ${CLOTH}.0) { float ph = position.x * 3.1 + position.z * 2.3;
        #ifdef USE_INSTANCING
          ph += instanceMatrix[3].x + instanceMatrix[3].z;
        #endif
        transformed += normal * (sin(uWxTime * 4.3 + ph) + 0.6 * sin(uWxTime * 7.1 + ph * 1.7)) * 0.006 * min(3.0, length(uWind) + 0.4); }${more && more.move || ''}`, ...(more && more.vertex) },
    fragmentPars: `${OCC_GLSL} ${GRID_GLSL} uniform sampler2D uNoise, uPrint; uniform float uWet, uRain, uSunI; uniform vec3 uSkyAmb; varying vec3 kC, kP; varying vec2 kG; flat varying float kK; float kR = 0.6, kM = 0.0;${more && more.pars || ''}`,
    fragment: {
      alphatest_fragment: '$\n if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;' + (more && more.cut || ''),
      color_fragment: `$
      { vec3 al = kC; vec3 w = vAerialWorld; vec4 n = texture2D(uNoise, w.xz * 0.23 + w.y * 0.19), f = texture2D(uNoise, vec2(w.x + w.z, w.y) * 1.3); float por = 0.25;
        if (kK == ${PAINT}.0) { al *= 0.88 + 0.20 * n.g + 0.06 * (f.a - 0.5); kR = 0.40 + 0.18 * n.g; por = 0.12; }
        else if (kK == ${WOOD}.0) { vec4 g = texture2D(uNoise, vec2(kG.x * 0.09, kG.y * 1.7)), h = texture2D(uNoise, vec2(kG.x * 0.35, kG.y * 6.0)); al *= 0.62 + 0.52 * g.g + 0.34 * (h.b - 0.5); al = mix(al, vec3(dot(al, vec3(0.34))) * vec3(1.02, 1.0, 0.96), 0.22 * g.r); kR = 0.72 - 0.14 * h.b; por = 0.55; }
        else if (kK == ${METAL}.0) { kM = 0.85; kR = 0.26 + 0.16 * n.g; al *= 0.92 + 0.14 * f.g; por = 0.0; }
        else if (kK == ${IRON}.0) { kR = 0.48 + 0.18 * n.g; al *= 0.85 + 0.3 * f.g; por = 0.1; }
        else if (kK == ${CLOTH}.0) { float wv = texture2D(uNoise, kP.xz * 3.7 + kP.y).a; al *= 0.93 + 0.10 * wv + 0.05 * (n.g - 0.5); kR = 0.92; por = 0.5; }
        else if (kK == ${PLANT}.0) { kR = 0.75; al *= 0.85 + 0.3 * f.g; }
        else if (kK == ${GLAZE}.0) { kR = 0.16; por = 0.0; }
        else if (kK == ${SLATE}.0) { kR = 0.68; al *= 0.8 + 0.4 * f.g; por = 0.4; }
        ${picture ? `else if (kK == ${PRINT}.0) { al *= texture2D(uPrint, kG).rgb; kR = 0.5; por = 0.15; }` : ''}${more && more.paint || ''}
        if (kK != ${PLANT}.0 && kK != ${LIGHT}.0) al *= mix(0.78, 1.0, smoothstep(0.0, 0.22, kP.y + 0.06 * n.r));   // splashes from the ground
        al *= 1.0 - por * 0.62 * uWet; kR = mix(kR, mix(kR, 0.16, 0.8), uWet * (0.3 + 0.7 * max(0.0, normalize(vNormal * mat3(viewMatrix)).y))); diffuseColor.rgb = al; }`,
      roughnessmap_fragment: 'float roughnessFactor = kR;', metalnessmap_fragment: 'float metalnessFactor = kM;',
      emissivemap_fragment: `$\n if (kK == ${LIGHT}.0) totalEmissiveRadiance += kC * mix(0.8, 7.0, clamp(uGrey + uHaze * 0.8, 0.0, 1.0));${more && more.glow || ''}`,
      // sun coming through the cloth, seen from underneath
      lights_fragment_end: `$
      if (kK == ${CLOTH}.0 || kK == ${PLANT}.0${more && more.leaf ? ` || kK == ${more.leaf}.0` : ''}) { vec3 nw = normalize(vec4(normal, 0.0) * viewMatrix).xyz; float thr = max(dot(-nw, uSunDir), 0.0); vec4 bk = texture2D(uShadowBake, gridUV(vAerialWorld.xz)); reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * uSunI * RECIPROCAL_PI * thr * (kK == ${CLOTH}.0 ? 0.42 : 0.25) * bk.r * bk.g; }`, ...(more && more.fragment),
    },
  });
}

// ---- where to put things that are not many: each kind is one instanced mesh, shown while the camera is near; shadows have lists of their own (render/shades.js)
export class Stand {
  /** items: [{ x, y, z, yaw, tilt?, s?, c: [r, g, b] }] */
  constructor(geo, mat, items, { near = 160, shadow = true, name = '' } = {}) {
    this.items = items; this.near = near; this.k = 0; this.watch = new Watch(0.8); this.sides = new Sides(); const n = this.n = Math.max(1, items.length), o = Stand.o, F = this.m = new Float32Array(n * 16), c = this.c = new Float32Array(n * 3).fill(1), b = this.b = new Float32Array(n * 5);
    if (!geo.boundingSphere) geo.computeBoundingSphere(); if (!geo.boundingBox) geo.computeBoundingBox(); const bs = geo.boundingSphere, top = geo.boundingBox.max.y;
    items.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(q.tilt || 0, q.yaw || 0, q.roll || 0, 'YXZ'); o.scale.setScalar(q.s || 1); o.updateMatrix(); o.matrix.toArray(F, i * 16); if (q.c) c.set(q.c, i * 3); Stand.v.copy(bs.center).applyMatrix4(o.matrix); b.set([Stand.v.x, Stand.v.y, Stand.v.z, bs.radius * (q.s || 1), shades.fall(q.x, q.z, q.y + top * (q.s || 1))], i * 5); });
    const make = (tinted) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (tinted) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); } m.name = name; m.frustumCulled = false; m.castShadow = !tinted; m.receiveShadow = true; m.count = 0; m.visible = false; return m; };
    this.mesh = make(true); this.cast = shadow ? [make(false), make(false)] : []; if (shadow) { shades.near.add(this.cast[0]); shades.far.add(this.cast[1]); }
  }
  update(camera, k = 1) {
    if (k !== this.k) { this.k = k; this.watch.reset(); } if (!this.watch.stale(camera)) return; const v = this.sides.set(camera), R = (this.near * k) ** 2, b = this.b, [a0, a1] = this.cast, m = this.mesh; for (const q of [m, a0, a1]) if (q) q.count = 0;
    const put = (q, i) => { const j = q.count++; q.instanceMatrix.array.set(this.m.subarray(i * 16, i * 16 + 16), j * 16); if (q.instanceColor) q.instanceColor.array.set(this.c.subarray(i * 3, i * 3 + 3), j * 3); };
    for (let i = 0, n = this.items.length; i < n; i++) {
      const o = i * 5, x = b[o], y = b[o + 1], z = b[o + 2], r = b[o + 3], d2 = (x - v.x) ** 2 + (z - v.z) ** 2; if (d2 > R) continue; if (v.sees(x, y, z, r, Math.hypot(Math.sqrt(d2), y - v.y))) put(m, i);
      if (a0) { if (shades.ball(0, x, y, z, r, b[o + 4], shades.more[0])) put(a0, i); if (shades.ball(1, x, y, z, r, b[o + 4], shades.more[1])) put(a1, i); }
    }
    for (const q of [m, a0, a1]) if (q) { q.visible = q.count > 0; if (!q.count) continue; q.instanceMatrix.clearUpdateRanges(); q.instanceMatrix.addUpdateRange(0, q.count * 16); q.instanceMatrix.needsUpdate = true; if (q.instanceColor) { q.instanceColor.clearUpdateRanges(); q.instanceColor.addUpdateRange(0, q.count * 3); q.instanceColor.needsUpdate = true; } }
  }
}
Stand.o = new THREE.Object3D(); Stand.v = new THREE.Vector3();
