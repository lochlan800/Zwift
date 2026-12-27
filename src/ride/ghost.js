// Ghost rider: a second rider + bike drawn as a faded, glowing see-through figure that replays a recorded lap.
// The trace is the lap distance every `dt` seconds of lap time, with the final point at the finish (lapTime).
import * as THREE from 'three';
import { createRider } from './rider.js';

const GHOST_COL = new THREE.Color(0xa9dcff), RIM_COL = new THREE.Color(0xe6f6ff);

function ghostMaterial() {
  const m = new THREE.MeshStandardMaterial({
    color: GHOST_COL, emissive: new THREE.Color(0x2c6a9a), roughness: 0.55, metalness: 0,
    transparent: true, opacity: 0.42, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  m.userData.rim = { value: RIM_COL };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = m.userData.rim;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 uRim;\nvoid main() {')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float gFr = 1.0 - abs(dot(normalize(vViewPosition), normalize(normal)));
        gFr = gFr * gFr;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uRim, gFr * 0.75);
        gl_FragColor.a = opacity * (0.55 + 1.1 * gFr);`);
  };
  m.customProgramCacheKey = () => 'hb-ghost';
  return m;
}

export function createGhost(cfg, figure) {
  const r = createRider(cfg, figure, { shade: false, spokes: false });
  const mat = ghostMaterial();
  // depth pre-pass (no colour): only the front-most ghost surface is shaded, so the body doesn't look like a jumble of
  // overlapping see-through layers. Drawn after all other opaque objects so it never punches holes in the world.
  const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  const meshes = [];
  r.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    o.material = mat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 2;
    let d;
    if (o.isSkinnedMesh) {
      d = new THREE.SkinnedMesh(o.geometry, depthMat);
      d.bindMode = o.bindMode; d.bind(o.skeleton, o.bindMatrix);
      d.morphTargetInfluences = o.morphTargetInfluences; d.morphTargetDictionary = o.morphTargetDictionary;
    } else d = new THREE.Mesh(o.geometry, depthMat);
    d.position.copy(o.position); d.quaternion.copy(o.quaternion); d.scale.copy(o.scale);
    d.frustumCulled = o.frustumCulled; d.renderOrder = 50; d.castShadow = false; d.receiveShadow = false;
    o.parent.add(d);
  }
  r.root.name = 'ghost';
  r.root.visible = false;
  let fade = 0, near = 1;
  const apply = () => { mat.opacity = 0.42 * fade * near; r.root.visible = fade * near > 0.01; };
  return {
    root: r.root,
    update: r.update,
    // 0..1 overall visibility (eased by the caller)
    setFade(f) { fade = f; apply(); },
    // 0..1 extra fade when the camera is right on top of the ghost, so it never fills the screen
    setNear(k) { near = k; apply(); },
    get fade() { return fade; },
  };
}

// ---------------------------------------------------------------- traces
// lap distance (m) at lap time t
export function ghostDist(g, t) {
  const n = g.pts.length, dt = g.dt;
  if (t <= 0) return g.pts[0] / 10;
  const tLast = (n - 2) * dt;
  if (t >= g.lapTime) return g.pts[n - 1] / 10;
  if (t >= tLast) { const a = (t - tLast) / Math.max(1e-3, g.lapTime - tLast); return (g.pts[n - 2] + (g.pts[n - 1] - g.pts[n - 2]) * a) / 10; }
  const i = Math.floor(t / dt), a = t / dt - i;
  return (g.pts[i] + (g.pts[i + 1] - g.pts[i]) * a) / 10;
}
// lap time (s) at which the ghost reached lap distance d, or null past its finish
export function ghostTime(g, d) {
  const n = g.pts.length, dm = d * 10;
  if (dm > g.pts[n - 1]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.pts[m] < dm) lo = m; else hi = m; }
  const tl = lo * g.dt, th = hi === n - 1 ? g.lapTime : hi * g.dt;
  const span = g.pts[hi] - g.pts[lo];
  return span > 0 ? tl + (th - tl) * (dm - g.pts[lo]) / span : tl;
}
