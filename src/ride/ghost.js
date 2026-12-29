// Ghost rider: a second rider and bike made of blue light that rides a recorded lap (trace.js), with a small arrow over the head to find it by.
import * as THREE from 'three';
import { createRider } from './rider.js';

const BODY = new THREE.Color(0.035, 0.30, 0.86), RIM = new THREE.Color(0.62, 1.05, 1.45), MARK = new THREE.Color(0.10, 0.62, 1.25);

// Light, not cloth: deep blue inside so that it stands out on sunny grass and pale paths, bright at its rims so that it stands out in the dark of a
// wood, with faint bands of light that wander up. One program for every way of drawing.
const VERT = /* glsl */`
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vN, vV; varying float vUp; uniform float uFoot;
void main() {
  #include <beginnormal_vertex>
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vV = -mv.xyz; vN = normalMatrix * objectNormal; vUp = (modelMatrix * vec4(transformed, 1.0)).y - uFoot;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
uniform vec3 uBody, uRim; uniform float uA, uT; varying vec3 vN, vV; varying float vUp;
void main() {
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f *= f; float band = 0.5 + 0.5 * sin(vUp * 30.0 - uT * 4.0);
  gl_FragColor = vec4(mix(uBody * (0.85 + 0.35 * band), uRim, clamp(f * 1.15 + 0.05 * band, 0.0, 1.0)), uA * min(1.0, 0.66 + 0.5 * f));
}`;
// the arrow is as big on the screen from far away as it is near by, and shines through trees and houses
const MV = /* glsl */`uniform vec3 uAt; uniform float uSize; varying vec2 vQ; void main() { vQ = position.xy; vec4 c = viewMatrix * vec4(uAt, 1.0); float s = uSize * max(1.0, -c.z / 13.0); c.xy += (position.xy + vec2(0.0, 0.75)) * s; gl_Position = projectionMatrix * c; }`;
const MF = /* glsl */`uniform vec3 uCol; uniform float uA; varying vec2 vQ; void main() { float d = max(abs(vQ.x) * 1.15 - (vQ.y + 0.62), vQ.y - 0.45), w = fwidth(d) + 0.02; float a = 1.0 - smoothstep(-w, w, d), rim = smoothstep(-0.26, -0.12, d); if (a < 0.02) discard; gl_FragColor = vec4(mix(uCol, vec3(1.3), rim), uA * a); }`;

export function createGhost(cfg, figure) {
  const r = createRider(cfg, figure, { shade: false, spokes: false });
  const u = { uBody: { value: BODY }, uRim: { value: RIM }, uA: { value: 0 }, uT: { value: 0 }, uFoot: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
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
  r.root.name = 'ghost'; r.root.visible = false;
  const mu = { uCol: { value: MARK }, uA: { value: 0 }, uAt: { value: new THREE.Vector3() }, uSize: { value: 0.26 } };
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.7), new THREE.ShaderMaterial({ uniforms: mu, vertexShader: MV, fragmentShader: MF, transparent: true, depthWrite: false, depthTest: false }));
  mark.frustumCulled = false; mark.renderOrder = 998; mark.visible = false; mark.name = 'ghost arrow';
  let fade = 0, near = 1;
  const apply = () => { const k = fade * near; u.uA.value = k; r.root.visible = k > 0.01; mu.uA.value = 0.95 * fade * Math.max(near, 0.35); mark.visible = fade > 0.02; };
  return {
    root: r.root, mark,
    update(dt, ...rest) { u.uT.value = (u.uT.value + dt) % 1000; return r.update(dt, ...rest); },
    // after the ghost has been put in its place: the arrow hovers over its head
    follow(t) { const p = r.root.position; u.uFoot.value = p.y; mu.uAt.value.set(p.x, p.y + 1.98 + 0.05 * Math.sin(t * 2.4), p.z); },
    // 0..1 overall visibility (eased by the caller)
    setFade(f) { fade = f; apply(); },
    // 0..1 extra fade when the camera is right on top of the ghost, so it never fills the screen
    setNear(k) { near = k; apply(); },
    get fade() { return fade; },
  };
}
