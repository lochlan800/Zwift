import * as THREE from 'three';

// What can throw a shadow into the picture.
// The picture of the sun's shadows has two halves: one for what lies up to some 45 m away, one for the rest (180 m). three.js draws
// into each half whatever stands in its whole square - also what is behind the rider, and twice what is near. Here a thing is drawn
// only into the half where its shadow (the thing drawn out along the sunlight down to the ground) reaches what can be seen.
//
// Things that only exist as shadows (simpler shapes, lists of their own) hang in `near`, `far` or `both`: they are switched on just
// while the shadows are drawn and cost nothing in the picture itself.
export let shades = null;   // (there is one sun)
export function createShades({ sun, sunDir, hf, renderer, scene }) {
  const S = sunDir.clone().normalize(), shadow = sun.shadow, flat = Math.hypot(S.x, S.z), ux = S.x / flat, uz = S.z / flat, tan = S.y / flat;
  const root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group(), both = new THREE.Group(); root.name = 'shades'; near.name = 'near'; far.name = 'far'; both.name = 'both'; root.add(near, far, both); root.visible = false; root.matrixAutoUpdate = near.matrixAutoUpdate = far.matrixAutoUpdate = both.matrixAutoUpdate = false; scene.add(root);
  // for each half six planes round the part of the view it is for (inside: n·p + d >= 0) and n·S, how fast a shadow leaves or nears each plane
  const P = [new Float64Array(24), new Float64Array(24)], G = [new Float64Array(6), new Float64Array(6)], M = new THREE.Matrix4(), F = new THREE.Frustum(), LEAD = [1, 2.5], more = [7.7, 20.7];   // more: how much the edges of the two halves may move before a list is made anew (below)

  /** once a frame, when the camera stands where it will be drawn from, and before anything asks */
  function lay(camera) {
    sun.updateMatrixWorld(); shadow.updateMatrices(sun, camera); F.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], at = fx * cx + fy * cy + fz * cz;
    for (let i = 0; i < 2; i++) {
      const p = P[i], g = G[i], D = shadow._cascadeData[i], put = (k, x, y, z, d) => { p[k * 4] = x; p[k * 4 + 1] = y; p[k * 4 + 2] = z; p[k * 4 + 3] = d; g[k] = x * S.x + y * S.y + z * S.z; };
      for (let k = 0; k < 4; k++) { const q = F.planes[k]; put(k, q.normal.x, q.normal.y, q.normal.z, q.constant); }
      put(4, fx, fy, fz, -at - (i ? D.x : 0)); put(5, -fx, -fy, -fz, at + D.y); more[i] = SLACK.move + SLACK.wide * D.y * 1.35;
    }
  }
  /** how far the sunlight that passes the top of something goes on until it meets the ground */
  function fall(x, z, top) { let t = 0; for (; t < 240; t += 6) if (top - t * tan < hf.sample(x - ux * t, z - uz * t)) break; return t / flat + 2; }
  /** a ball (x, y, z, r) whose shadow is L long: does it reach what half i is for? more: how much the view may still change before this is asked again */
  function ball(i, x, y, z, r, L, more = 0) {
    const p = P[i], g = G[i], m = r + LEAD[i] + more;
    for (let k = 0, a = 0; k < 6; k++, a += 4) { const e = p[a] * x + p[a + 1] * y + p[a + 2] * z + p[a + 3]; if (e < -m && e - g[k] * L < -m) return false; }
    return true;
  }
  /** the same for an upright box: b[o…o + 5] = lowest corner, highest corner */
  function box(i, b, o, L, more = 0) {
    const p = P[i], g = G[i], m = LEAD[i] + more, x = (b[o] + b[o + 3]) / 2, y = (b[o + 1] + b[o + 4]) / 2, z = (b[o + 2] + b[o + 5]) / 2, hx = b[o + 3] - x, hy = b[o + 4] - y, hz = b[o + 5] - z;
    for (let k = 0, a = 0; k < 6; k++, a += 4) { const e = p[a] * x + p[a + 1] * y + p[a + 2] * z + p[a + 3] + Math.abs(p[a]) * hx + Math.abs(p[a + 1]) * hy + Math.abs(p[a + 2]) * hz; if (e < -m && e - g[k] * L < -m) return false; }
    return true;
  }
  /** the longest shadow of anything in a box */
  function boxFall(b, o) { let L = 0; const nx = Math.min(5, Math.ceil((b[o + 3] - b[o]) / 14)), nz = Math.min(5, Math.ceil((b[o + 5] - b[o + 2]) / 14)); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) L = Math.max(L, fall(b[o] + (b[o + 3] - b[o]) * (nx ? i / nx : 0), b[o + 2] + (b[o + 5] - b[o + 2]) * (nz ? j / nz : 0), b[o + 4])); return L; }

  // ---- three.js asks for every single thing: these stand in for the outlines of its two squares
  const kept = new WeakMap(), bx = new THREE.Box3(), bs = new THREE.Sphere();
  const measured = (o) => {
    const e = o.matrixWorld.elements, g = o.geometry; let k = kept.get(o); if (k && k.g === g) { let same = true; for (let q = 0; q < 16; q++) if (k.m[q] !== e[q]) { same = false; break; } if (same) return k; }
    if (!k) kept.set(o, k = { m: new Float64Array(16), b: new Float64Array(6), g: null, L: 0 }); k.m.set(e); k.g = g;
    if (o.boundingSphere !== undefined || !g.attributes.position) { if (o.boundingSphere === null) o.computeBoundingSphere(); bs.copy(o.boundingSphere || g.boundingSphere).applyMatrix4(o.matrixWorld); k.b[0] = bs.center.x - bs.radius; k.b[1] = bs.center.y - bs.radius; k.b[2] = bs.center.z - bs.radius; k.b[3] = bs.center.x + bs.radius; k.b[4] = bs.center.y + bs.radius; k.b[5] = bs.center.z + bs.radius; }
    else { if (!g.boundingBox) g.computeBoundingBox(); bx.copy(g.boundingBox).applyMatrix4(o.matrixWorld); k.b[0] = bx.min.x; k.b[1] = bx.min.y; k.b[2] = bx.min.z; k.b[3] = bx.max.x; k.b[4] = bx.max.y; k.b[5] = bx.max.z; }
    k.L = boxFall(k.b, 0); return k;
  };
  const asks = [0, 1].map((half) => ({ half, intersectsObject(o) { const k = measured(o); return box(half, k.b, 0, k.L); }, intersectsSphere(s) { return ball(half, s.center.x, s.center.y, s.center.z, s.radius, 40); }, intersectsBox() { return true; }, intersectsSprite() { return true; } }));
  // things that would be drawn into both halves without being asked: [thing, reaches(half)]; whatever they had been set to comes back afterwards
  const guests = [], only = (o, reaches) => { guests.push({ o, reaches, was: true }); };
  shadow.getFrustum = (i = 0) => { near.visible = i === 0; far.visible = i === 1; for (const q of guests) q.o.visible = q.was && q.reaches(i); return asks[i]; };
  { const sm = renderer.shadowMap, draw = sm.render.bind(sm); sm.render = (...a) => { root.visible = true; for (const q of guests) q.was = q.o.visible; try { draw(...a); } finally { root.visible = false; for (const q of guests) q.o.visible = q.was; } }; }

  return shades = { lay, fall, ball, box, boxFall, only, near, far, both, more, S };
}

// Lists of what is in view are not made anew for every picture: they are made a little too large, and again once the camera has moved
// or turned by as much as was allowed for.
export const SLACK = { move: 3, turn: 0.045, wide: 0.075 };   // metres; radians; how much a sideways plane may have moved for each metre of distance (turning, and a view that widens by 3 degrees)
export class Watch {
  constructor(k = 1) { this.k = k; this.e = new Float64Array(16); this.fov = -1; this.aspect = 0; }
  reset() { this.fov = -1; }
  /** true: time for a new list (made for the camera as it is now) */
  stale(camera) {
    const a = camera.matrixWorld.elements, e = this.e, c = Math.cos(SLACK.turn * this.k), m = SLACK.move * this.k;
    if (this.fov > 0 && camera.fov < this.fov + 3 * this.k && camera.aspect === this.aspect && (a[12] - e[12]) ** 2 + (a[13] - e[13]) ** 2 + (a[14] - e[14]) ** 2 < m * m && a[8] * e[8] + a[9] * e[9] + a[10] * e[10] > c && a[4] * e[4] + a[5] * e[5] + a[6] * e[6] > c) return false;
    e.set(a); this.fov = camera.fov; this.aspect = camera.aspect; return true;
  }
}
// the four sides of the view as a list was made for it
export class Sides {
  constructor() { this.p = new Float64Array(16); this.x = this.y = this.z = 0; this.M = new THREE.Matrix4(); this.F = new THREE.Frustum(); }
  set(camera) { this.F.setFromProjectionMatrix(this.M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (let k = 0; k < 4; k++) { const q = this.F.planes[k]; this.p[k * 4] = q.normal.x; this.p[k * 4 + 1] = q.normal.y; this.p[k * 4 + 2] = q.normal.z; this.p[k * 4 + 3] = q.constant; } const e = camera.matrixWorld.elements; this.x = e[12]; this.y = e[13]; this.z = e[14]; return this; }
  /** may a ball at distance d be seen before the list is made again? (sides 3: whatever is too high for the picture too, because it may still show in the water) */
  sees(x, y, z, r, d, sides = 4) { const p = this.p, m = -(r + SLACK.move + SLACK.wide * d); for (let a = 0; a < sides * 4; a += 4) if (p[a] * x + p[a + 1] * y + p[a + 2] * z + p[a + 3] < m) return false; return true; }
}
