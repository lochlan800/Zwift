// What flies on in front of you for a while and wants to be caught. In the valley it is a folded paper crane with a long silk ribbon: it beats its wings faster the
// closer you come, and when you have it, it turns a round above your head, the ribbon behind it, and carries you along.
import * as THREE from 'three';
import { Kit } from '../world/kit.js';
import { U } from '../world/shared.js';
import { butterfly } from './butterfly.js';
import { pelican } from './pelican.js';

const WHITE = [0.84, 0.76, 0.62], RED = [0.50, 0.014, 0.014], DEEP = [0.34, 0.008, 0.014], GOLD = [0.66, 0.30, 0.035], PAPER = 0, SPARK = 1;
// its own simple paint: paper and silk with the sun on them or shining through, and no white shine, so that the red stays red wherever the sun stands
const paint = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSunDir: U.uSunDir }, vertexShader: 'attribute vec3 aC; attribute vec4 aK; varying vec3 vC, vN, vV; varying float vK; void main() { vC = aC; vK = aK.x; vN = mat3(modelMatrix) * normal; vV = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 uSunDir; varying vec3 vC, vN, vV; varying float vK; void main() { vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), v = normalize(vV); float d = dot(n, uSunDir), e = dot(n, v), lit = vK > 0.5 ? 1.9 : 0.50 + 0.20 * n.y + 0.80 * max(d, 0.0) + 0.55 * max(-d, 0.0); vec3 c = vC * lit; if (vK < 0.5) c += (vC * 0.5 + 0.035) * pow(1.0 - abs(e), 3.0) * 0.8 + vC * 0.5 * pow(max(dot(n, normalize(v + uSunDir)), 0.0), 18.0); gl_FragColor = vec4(c, 0.4); }' });
/** three pieces, its nose along +z, the wings hinged along the body at x = 0. Red and gold, so that it stands out from pink trees, green hills and a blue sky alike */
export function paperCrane() {
  const B = new Kit(), tri = (K, a, b, c, col, kind = PAPER) => K.face(a, b, c, c, col, kind);
  // the body: a kite of folded paper, its neck with the beak bent down, and a pointed tail
  const n = [0, 0.10, 0.34], t = [0, 0.10, -0.34], k = [0, -0.20, 0]; for (const s of [-1, 1]) { tri(B, n, [0.10 * s, 0.10, 0], k, WHITE); tri(B, [0.10 * s, 0.10, 0], t, k, RED); tri(B, [0.05 * s, 0.10, 0.28], [0, 0.64, 0.64], [0, 0.02, 0.36], WHITE); tri(B, [0, 0.64, 0.64], [0.018 * s, 0.58, 0.64], [0, 0.46, 0.92], RED); tri(B, [0.05 * s, 0.10, -0.28], [0, 0.70, -0.88], [0, 0.02, -0.34], GOLD); }
  // a wing: folded once across, a gold edge in front, pale underneath
  const wing = (s) => { const K = new Kit(), P = (x, y, z) => [x * s, y, z], a = P(0, 0, 0.36), b = P(0, 0, -0.36), m = P(0.56, 0.055, 0.25), q = P(0.52, 0.035, -0.38), e = P(1.24, 0.03, -0.14), a1 = P(0, 0, 0.27), m1 = P(0.55, 0.054, 0.15), low = (p) => [p[0], p[1] - 0.008, p[2]];
    K.face(a, m, m1, a1, GOLD, PAPER); tri(K, m, e, m1, GOLD); K.face(a1, m1, q, b, RED, PAPER); tri(K, m1, e, q, DEEP); K.face(low(a), low(m), low(q), low(b), WHITE, PAPER); tri(K, low(m), low(e), low(q), RED); return K.done(); };
  return [B.done(), wing(-1), wing(1)];
}

// ---- the ribbon: a chain of short pieces that is pulled along, drawn with waves that run through it
const LINKS = 30, LINK = 0.17, EDGE = [[-1, -0.60, GOLD], [-0.60, 0.60, RED], [0.60, 1, GOLD]];
function createRibbon(mat) {
  const K = new Kit(); for (let i = 0; i < LINKS; i++) for (const [a, b, c] of EDGE) K.face([a, i, 0], [b, i, 0], [b, i + 1, 0], [a, i + 1, 0], c, PAPER);
  const geo = K.done(), P = geo.attributes.position, N = geo.attributes.normal, side = [], row = []; for (let i = 0; i < P.count; i++) { side.push(P.getX(i)); row.push(Math.round(P.getY(i))); } P.setUsage(THREE.DynamicDrawUsage); N.setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'crane-ribbon'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.visible = false;
  const at = Array.from({ length: LINKS + 1 }, () => new THREE.Vector3()), C = at.map(() => new THREE.Vector3()), W = at.map(() => new THREE.Vector3()), F = at.map(() => new THREE.Vector3()), T = new THREE.Vector3(), R = new THREE.Vector3(), V = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0); let t = 0;
  return {
    mesh,
    /** everything hangs straight behind it. p: where it is tied on; dir: where the crane flies to */
    lay(p, dir, size) { at.forEach((q, i) => q.copy(p).addScaledVector(dir, -LINK * size * i)); },
    step(dt, p, size, show, along = null, short = 1) {
      mesh.visible = show > 0.01; if (!mesh.visible) return; t += dt; const d = LINK * size * short; if (along) for (const q of at) q.add(along); at[0].copy(p); for (let i = 1; i <= LINKS; i++) { const q = at[i], o = at[i - 1]; q.y -= dt * 0.9 * (i / LINKS); V.subVectors(q, o); const l = V.length(); if (l > d) q.copy(o).addScaledVector(V, d / l); else if (l < d * 0.5) q.addScaledVector(UP, -dt * 0.6); }
      for (let i = 0; i <= LINKS; i++) {
        T.subVectors(at[Math.max(0, i - 1)], at[Math.min(LINKS, i + 1)]); if (T.lengthSq() < 1e-8) T.set(0, 0, 1); T.normalize(); R.crossVectors(UP, T); if (R.lengthSq() < 1e-4) R.set(1, 0, 0); R.normalize(); V.crossVectors(T, R); const far = i / LINKS, a = 0.34 * size * Math.min(1, far * 1.6), x = i * LINK;
        C[i].copy(at[i]).addScaledVector(R, a * Math.sin(t * 5.1 - x * 2.5)).addScaledVector(V, a * 0.85 * Math.sin(t * 4.1 - x * 2.1 + 1.2)); const turn = 1.15 + 0.75 * Math.sin(t * 2.3 - x * 1.5); W[i].copy(R).multiplyScalar(Math.cos(turn)).addScaledVector(V, Math.sin(turn)).multiplyScalar(size * (0.105 + 0.035 * far) * (i === LINKS ? 0.35 : 1) * show);
      }
      for (let i = 0; i <= LINKS; i++) { T.subVectors(C[Math.max(0, i - 1)], C[Math.min(LINKS, i + 1)]); F[i].crossVectors(W[i], T).normalize(); }
      for (let j = 0; j < P.count; j++) { const i = row[j], s = side[j], c = C[i], w = W[i], f = F[i]; P.setXYZ(j, c.x + w.x * s, c.y + w.y * s, c.z + w.z * s); N.setXYZ(j, f.x, f.y, f.z); } P.needsUpdate = N.needsUpdate = true;
    },
  };
}

// ---- a soft golden light round it, so that the eye finds it at once
function createHalo(colour) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uMuch: { value: 0 }, uWide: { value: 1 }, uGlow: { value: new THREE.Vector3(...colour) } },
    vertexShader: 'varying vec2 vQ; uniform float uWide; void main() { vQ = position.xy; vec4 c = viewMatrix * vec4(modelMatrix[3].xyz, 1.0); c.xy += position.xy * uWide; c.z -= uWide * 1.1; gl_Position = projectionMatrix * c; }', fragmentShader: 'varying vec2 vQ; uniform float uMuch; uniform vec3 uGlow; void main() { float r = length(vQ), a = pow(max(0.0, 1.0 - r), 2.4); gl_FragColor = vec4(uGlow * a * uMuch, 1.0); }' }));
  m.name = 'crane-halo'; m.frustumCulled = false; m.renderOrder = 4; m.visible = false; return m;
}

const TAIL = 46;
/** the petals and sparks it leaves behind: one thing with a few small faces that are put where the crane has just been. */
function createTail(mat, { tail, tailKinds }) {
  const K = new Kit(); for (let i = 0; i < TAIL; i++) K.face([0, 0, 1], [0.6, 0, 0], [0, 0, -1], [-0.6, 0, 0], tail[i % 3], tailKinds[i % 3]);
  const geo = K.done(), P = geo.attributes.position, home = P.array.slice(), each = home.length / 3 / TAIL, L = Array.from({ length: TAIL }, (_, i) => ({ t: 9, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: i * 2.4, b: i * 1.7, s: 0 })), mesh = new THREE.Mesh(geo, mat), u = new THREE.Vector3(), E = new THREE.Euler(), M = new THREE.Matrix4(); P.setUsage(THREE.DynamicDrawUsage); P.array.fill(0); mesh.frustumCulled = false; mesh.castShadow = false; mesh.name = 'crane-tail'; mesh.visible = false; let next = 0, due = 0;
  return {
    mesh, get on() { return L.some((q) => q.t < q.life); },
    /** much: how many a second; from: where it is now; size */
    step(dt, from, much, size) {
      due += much * dt; while (due >= 1) { due -= 1; const q = L[next]; next = (next + 1) % TAIL; const r = () => Math.random() - 0.5; Object.assign(q, { t: 0, life: 1.3 + 0.9 * Math.random(), x: from.x + r() * 0.5 * size, y: from.y + r() * 0.3 * size, z: from.z + r() * 0.5 * size, vx: r() * 0.9, vy: 0.25 + r() * 0.7, vz: r() * 0.9, s: (0.040 + 0.034 * Math.random()) * size }); }
      let any = false; L.forEach((q, i) => { const o = i * each * 3; if (q.t >= q.life) { if (q.s) { q.s = 0; P.array.fill(0, o, o + each * 3); any = true; } return; } any = true; q.t += dt; q.vy -= 0.75 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const k = q.t / q.life, s = q.s * Math.min(1, k * 9) * Math.min(1, (1 - k) * 3.2); E.set(q.a + q.t * 3.1, q.b + q.t * 2.3, q.t * 1.4); M.makeRotationFromEuler(E); for (let j = 0; j < each; j++) { u.fromArray(home, o + j * 3).multiplyScalar(s).applyMatrix4(M); P.array[o + j * 3] = q.x + u.x; P.array[o + j * 3 + 1] = q.y + u.y; P.array[o + j * 3 + 2] = q.z + u.z; } }); if (any) P.needsUpdate = true; mesh.visible = any;
    },
  };
}
/** what flies: every world has its own. The numbers are explained in butterfly.js */
const LOOKS = { crane: { parts: paperCrane, hinge: 0.10, paint, ribbon: true, halo: [1.0, 0.60, 0.20], tail: [[0.90, 0.34, 0.48], [0.95, 0.52, 0.10], [0.98, 0.70, 0.26]], tailKinds: [PAPER, SPARK, SPARK], much: [24, 15], beat: [6, 8], rest: 0.20, swing: 0.50, bob: 0.10, nose: [0.66, 0.24], size: 1.15 }, butterfly, pelican };
/** at(s, off): a place on the road, { x, y, z, yaw }; look: which of them */
export function createCrane({ scene, at, look = 'crane' }) {
  const F = LOOKS[look] || LOOKS.crane, size = F.size, mat = F.paint(), g = new THREE.Group(), [body, l, r] = F.parts().map((geo) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); return m; }); l.position.y = r.position.y = F.hinge; g.scale.setScalar(size); g.visible = false; g.name = 'crane'; const tail = createTail(mat, F), silk = F.ribbon ? createRibbon(mat) : null, halo = createHalo(F.halo), uH = halo.material.uniforms; scene.add(g, tail.mesh, halo); if (silk) scene.add(silk.mesh);
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), from = new THREE.Vector3(), K = new THREE.Vector3(), was = new THREE.Vector3(), along = new THREE.Vector3(); let t = 0, beat = 0, short = 1, mode = '', gone = 0, gap = 27, yaw = 0, fast = 0.4, side = 0, big = 1, nose = F.nose[0], show = 0;
  const off = () => { g.visible = halo.visible = false; if (silk) silk.mesh.visible = false; mode = ''; show = 0; };
  const api = {
    room: 1,   // 0.5…1: how wide its circle round you may be (a phone held upright sees less to the sides)
    group: g, get on() { return g.visible || tail.mesh.visible; },
    /** where it is while it can still be caught (for its mark on the screen), or null */
    get place() { return mode === 'fly' && t > 0.5 ? P : null; }, get size() { return size * big; },
    /** it comes down out of the trees and flies in front of you */
    come(s) { mode = 'fly'; gap = 27; gone = 0; g.visible = halo.visible = true; const q = at(s + 46, -6); P.set(q.x, q.y + 11, q.z); yaw = q.yaw; t = 0; show = 0; if (silk) silk.lay(P, K.set(Math.sin(yaw), 0, Math.cos(yaw)), size); },
    /** how: 'caught', 'away' or null (nobody has to see how it ends) */
    end(how) { if (!how) { off(); tail.step(9, P, 0, 1); return; } mode = how; gone = 0; from.copy(P); },
    /** me: { s, x, y, z, yaw }; left: how many metres there are still between you */
    step(dt, me, left) {
      if (left != null) gap += (left - gap) * Math.min(1, Math.max(dt, 1 / 60) * 4); if (!g.visible) { tail.step(dt, P, 0, 1); return; } if (!(dt > 0)) return; t += dt; show += ((mode === 'fly' || mode === 'caught' || mode === 'off' ? 1 : 0.6) - show) * Math.min(1, dt * 3); fast += ((mode === 'fly' ? 1.15 - Math.min(1, gap / 30) * 0.6 : 1) - fast) * Math.min(1, dt * 2); beat += dt * (F.beat[0] + F.beat[1] * fast);
      if (mode === 'fly') { const far = Math.min(1, gap / 20), q = at(me.s + Math.max(3.2, gap), -0.5 - 2.9 * far * far + Math.sin(t * 0.8) * (0.25 + 0.5 * far)); Q.set(q.x, q.y + 1.95 + 0.5 * far + (0.12 + 0.14 * far) * Math.sin(t * 1.5), q.z);   /* to the right of your line and not much above your head: there the cards at the top do not cover it */ P.lerp(Q, Math.min(1, dt * (t < 1.6 ? 2.2 : 6))); yaw = q.yaw + Math.cos(t * 0.8) * 0.16; }
      else if (mode === 'caught') { gone += dt; const a = me.yaw + 0.3 + gone * 2.9, k = api.room, R = (1.5 + 0.12 * gone) * k, fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), d = 2.9 + 0.3 * gone; Q.set(me.x + fx * d - fz * 0.9 * k + Math.sin(a) * R, me.y + 1.85 + gone * 0.34, me.z + fz * d + fx * 0.9 * k + Math.cos(a) * R);   /* rounds in front of you, where you see them */ P.lerp(Q, Math.min(1, dt * 9)); yaw = a + Math.PI / 2; if (gone > 4.4) { mode = 'off'; gone = 0; from.copy(P); } }
      else { gone += dt; const q = at(me.s + 60 + gone * 26, mode === 'off' ? 14 : -9); Q.set(q.x, q.y + 9 + gone * 9, q.z); P.lerp(Q, Math.min(1, dt * 1.3)); yaw = Math.atan2(Q.x - P.x, Q.z - P.z); if (gone > 3.4) { off(); tail.step(dt, P, 0, 1); return; } }
      // far away it is a good deal bigger than life, so that you see it over the rider's shoulder; and it flies with its breast up, so that you look onto its wings from behind
      big += ((mode === 'fly' ? 0.72 + 0.98 * Math.min(1, gap / 18) : mode === 'caught' ? 0.66 : 1.2) - big) * Math.min(1, dt * 2.5); nose += ((mode === 'fly' ? F.nose[0] : F.nose[1]) - nose) * Math.min(1, dt * 2); g.scale.setScalar(size * big); tail.step(dt, P, mode === 'caught' ? F.much[0] : F.much[1], size * big);
      F.move?.(mat, { dt, t, beat, fast, mode }); const f = Math.sin(beat), up = F.rest + F.swing * f; l.rotation.z = -up; r.rotation.z = up; side += ((mode === 'caught' ? 0.45 : Math.sin(t * 0.8) * 0.30) - side) * Math.min(1, dt * 3); g.position.copy(P); g.position.y -= F.bob * f; g.rotation.set(0, yaw, 0); g.rotateZ(side); g.rotateX(-nose);
      g.updateMatrixWorld(); K.set(0, 0.12, -0.42).applyMatrix4(g.matrixWorld); along.set(me.x, me.y, me.z).sub(was); was.set(me.x, me.y, me.z); const mine = mode === 'caught'; short += ((mine ? 0.72 : 1) - short) * Math.min(1, dt * 3); if (silk) silk.step(dt, K, size * big * 0.9, show, mine && along.length() < 2 ? along.multiplyScalar(0.93) : null, short); halo.position.copy(P); uH.uWide.value = 1.9 * size * big; uH.uMuch.value = show * (mode === 'caught' ? 0.30 : 0.20) * (0.9 + 0.1 * Math.sin(t * 6)) * Math.min(1, t * 1.5) * (mode === 'away' || mode === 'off' ? Math.max(0, 1 - gone / 2.5) : 1);
    },
  };
  return api;
}
