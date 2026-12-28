import * as THREE from 'three';

// Sends shapes to the graphics chip before they come into view.
// A stretch of street is one to three megabytes. three.js sends it when its first corner is seen, all of it for that one picture: on a laptop,
// where a browser copies it several times on its way, long enough to be felt as a jolt, and there are hundreds of stretches along a lap through
// a town. Here whatever lies beside the next part of the ride goes over beforehand, one list of numbers in a frame: a triangle that nobody
// can see is drawn with it into a picture of one point, which is what makes a driver really put it on the chip.
const BIG = 6e5, LOOK = 960, STEP = 80;   // metres: how far along the ride, in steps of (each metre along counts for a little more than half); what is not beside this stretch follows, the nearest first

/** route.at(s, out, wrap) gives a point of the ride; what stays where it was built is judged by where it is, the rest (cars, people) goes first */
export function createAhead({ renderer, scene, route }) {
  const list = [], known = new Set(), M = new THREE.Vector3();
  const open = (a) => a && a.isBufferAttribute && !a.isInterleavedBufferAttribute && a.usage === THREE.StaticDrawUsage && a.array && a.array.byteLength > 16384;
  scene.updateMatrixWorld(); scene.traverse((o) => {
    const g = o.geometry; if (!g || !(o.isMesh || o.isPoints) || o.isSkinnedMesh || known.has(g)) return; known.add(g);
    const all = [...new Set(Object.values(g.attributes))].filter((a) => open(a) && a.gpuType !== THREE.IntType && !(a.array instanceof Uint32Array)); if (g.index && open(g.index)) all.push(g.index); if (!all.length) return;   // (the order of the corners last: it is drawn with one of the others)
    const roams = o.isInstancedMesh || g.isInstancedBufferGeometry || !g.boundingSphere || !(g.boundingSphere.radius < 4000), c = roams ? null : M.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
    list.push({ g, all, big: all.some((a) => a.array.byteLength > BIG), x: c ? c.x : 0, z: c ? c.z : 0, r: c ? g.boundingSphere.radius : 0, roams, cost: 0 });
  });
  // the unseen triangle
  const stage = new THREE.Scene(), eye = new THREE.Camera(), rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false }), P = new THREE.Vector3(); stage.matrixWorldAutoUpdate = false;
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: 'in vec4 position; void main() { gl_Position = vec4(position.xyz * 1e-20 + 3.0, 1.0); }', fragmentShader: 'precision lowp float; out vec4 c; void main() { c = vec4(1.0); }' });
  const tri = new THREE.Mesh(new THREE.BufferGeometry(), mat); tri.frustumCulled = false; tri.matrixAutoUpdate = false; stage.add(tri); const ball = new THREE.Sphere();
  const draw = (corners, index) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', corners); if (index) g.setIndex(index); g.setDrawRange(0, 3); g.boundingSphere = ball; tri.geometry = g;   // (its size is given: three.js would measure it when its points are already gone)
    const was = renderer.getRenderTarget(), clear = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(stage, eye); renderer.setRenderTarget(was); renderer.autoClear = clear;
    g.deleteAttribute('position'); g.index = null; g.dispose();   // (only the frame goes: what was sent stays)
  };

  let from = -1e9, wait = 0;
  // in the order in which they will be met
  function sort(s) {
    from = s; const way = []; for (let d = 0; d <= LOOK; d += STEP) { route.at(s + d, P, true); way.push(P.x, P.z, d * 0.6); }
    for (const q of list) { if (q.big || q.roams) { q.cost = q.big ? -2 : -1; continue; }   // (the few that are large in themselves go while the title is up)
      let c = 1e9; for (let i = 0; i < way.length; i += 3) c = Math.min(c, Math.max(0, Math.hypot(q.x - way[i], q.z - way[i + 1]) - q.r) + way[i + 2]); q.cost = c; }
    list.sort((a, b) => b.cost - a.cost);
  }
  /** once a frame, before the picture is drawn. s: where on the ride; quota: how many bytes may go over; how many went */
  function update(s, quota) {
    if (!list.length) return 0; if (Math.abs(s - from) > 40 || ++wait > 600) { wait = 0; sort(s); }
    let n = 0;
    while (list.length && n < quota) {
      const q = list[list.length - 1], a = q.all.shift(); if (!q.all.length) list.pop(); if (!a.array) continue;                      // it has been drawn in the meantime
      const size = a.array.byteLength; if (n && n + size > quota) { if (!q.all.length) list.push(q); q.all.unshift(a); break; }
      if (a === q.g.index) { const c = Object.values(q.g.attributes).find((k) => k.isBufferAttribute && !k.isInstancedBufferAttribute && k.gpuType !== THREE.IntType); if (c) draw(c, a); } else draw(a, null); n += size;
    }
    return n;
  }
  return { update, list, left: () => list.reduce((t, q) => t + q.all.reduce((u, a) => u + (a.array ? a.array.byteLength : 0), 0), 0) };
}

/** every picture that something in the scene is painted with goes over now, not when the first of those things turns up */
export function sendPictures(renderer, scenes) {
  let n = 0; const seen = new Set(), send = (t) => { if (!t || !t.isTexture || seen.has(t) || t.isRenderTargetTexture || t.isDepthTexture) return; seen.add(t); const p = renderer.properties.get(t); if (t.version > 0 && p.__version !== t.version && t.image) { renderer.initTexture(t); n++; } };
  for (const s of scenes) s.traverse((o) => { for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) { for (const k in m) send(m[k]); const u = renderer.properties.get(m).uniforms || m.uniforms; for (const k in u) { const v = u[k] && u[k].value; if (Array.isArray(v)) v.forEach(send); else send(v); } } });
  return n;
}
