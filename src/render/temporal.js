import * as THREE from 'three';
import { Pass } from 'postprocessing';

// A sharp, calm picture of full size out of a smaller one. Every frame the scene is drawn a fraction of a pixel to one side, always another way;
// what the last frames saw is carried along with the movement of the camera and put together. After a few frames each spot of the screen has
// been looked at in many places: edges, leaves, wires and railings come out smooth instead of in steps, the grain of soft shadows disappears,
// and a picture drawn with half the pixels shows nearly what one with all of them would.
//   begin()   before the scene is drawn: moves the camera's picture by a part of a pixel, works out where everything was in the last frame
//   render()  1. what is new and what is remembered become one picture (kept for the next frame) · 2. a little sharpening, and onto the screen
//   end()     puts the camera back
// The rider, the people and the cars move in ways of their own: how each point of them has moved is drawn into a small picture of its own (MOVERS). Whatever
// else moves (leaves, shadows, water) is recognised by its colours not fitting any more, and is then taken from the new picture alone.

const VERT = 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\nin vec2 vUv;\n';

const JOIN = (n = 5) => HEAD + /* glsl */`
uniform sampler2D tColor, tDepth, tOld, tFar, tMove; uniform vec2 uIn, uOut, uJit; uniform mat4 uInv, uPrev; uniform float uFresh;
layout(location = 0) out vec4 o; layout(location = 1) out vec4 oz;
const int N = ${n};
#define CURVE 0.65
#define SPREAD 0.7
#define RING 0.1
#define LONG 11.0
#define SHORT 2.2
#define ODD 0.7
#define EVEN 0.6
#define SAME0 0.3
#define SAME1 0.9
#define LOOSE 2.0
#define LOOSER 0.05
const ivec2 AT[9] = ivec2[9](ivec2(0), ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1), ivec2(1, 1), ivec2(-1, 1), ivec2(1, -1), ivec2(-1, -1));
vec3 pack(vec3 c) { c = sqrt(clamp(c, 0.0, 1.0)); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), 0.5 * c.g - 0.25 * (c.r + c.b)); }   // brightness and two colours, in steps that look even
// the picture kept from the last frame, read between its pixels without going soft (a cubic curve in each direction, the corners left out). Whatever is
// carried along for many frames is read anew in every one of them: the more it moves, the stronger the curve (c) makes up for what each reading loses
vec4 old(vec2 uv, float c, out vec3 round_) {
  vec2 p = uv * uOut, m = floor(p - 0.5) + 0.5, f = p - m, w0 = f * (-c + f * (2.0 * c - c * f)), w1 = 1.0 + f * f * (c - 3.0 + (2.0 - c) * f), w2 = f * (c + f * (3.0 - 2.0 * c + (c - 2.0) * f)), w3 = f * f * (-c + c * f), w = w1 + w2;
  vec2 a = (m - 1.0) / uOut, b = (m + w2 / w) / uOut, d = (m + 2.0) / uOut; vec4 h = textureLod(tOld, b, 0.0), s = h * (w.x * w.y), g; float k = w.x * w.y, e; round_ = h.rgb; vec3 lo = h.rgb, hi = h.rgb;
  e = w.x * w0.y; g = textureLod(tOld, vec2(b.x, a.y), 0.0); round_ += g.rgb; lo = min(lo, g.rgb); hi = max(hi, g.rgb); s += g * e; k += e; e = w.x * w3.y; g = textureLod(tOld, vec2(b.x, d.y), 0.0); round_ += g.rgb; lo = min(lo, g.rgb); hi = max(hi, g.rgb); s += g * e; k += e;
  e = w0.x * w.y; g = textureLod(tOld, vec2(a.x, b.y), 0.0); round_ += g.rgb; lo = min(lo, g.rgb); hi = max(hi, g.rgb); s += g * e; k += e; e = w3.x * w.y; g = textureLod(tOld, vec2(d.x, b.y), 0.0); round_ += g.rgb; lo = min(lo, g.rgb); hi = max(hi, g.rgb); s += g * e; k += e; round_ *= 0.2;
  vec3 more = (hi - lo) * RING; return vec4(clamp(s.rgb / k, lo - more, hi + more), h.a);
}
void main() {
  // the new picture round this spot. Its pixels stand uJit to the side of where they would
  vec2 q = vUv * uIn + uJit; ivec2 c = ivec2(floor(q)), top = ivec2(uIn) - 1, tn = c; vec2 f = q - vec2(c) - 0.5, wide = uOut / uIn;
  vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0); float w = 0.0, vw = 0.0, near = 0.0, z[N], d = 1.0;
  for (int i = 0; i < N; i++) {
    ivec2 t = clamp(c + AT[i], ivec2(0), top); vec3 k = pack(texelFetch(tColor, t, 0).rgb); vec2 r = vec2(AT[i]) - f; float g = exp(-2.0 * dot(r * wide, r * wide)), v = exp(-SPREAD * dot(r, r));
    sum += k * g; w += g; near = max(near, g); m1 += k * v; m2 += k * k * v; vw += v; z[i] = texelFetch(tDepth, t, 0).r; if (z[i] < d) { d = z[i]; tn = t; }
  }
  vec3 now = sum / max(w, 1e-6), alone = pack(textureLod(tColor, q / uIn, 0.0).rgb), mean = m1 / vw, dev = sqrt(max(m2 / vw - mean * mean, 0.0));   // (weighed by how near they are: what may stay then changes smoothly from spot to spot)
  float flat_ = 1.0 - smoothstep(0.004, 0.02, (abs(z[1] + z[2] - 2.0 * z[0]) + abs(z[3] + z[4] - 2.0 * z[0])) / max(1.0 - z[0], 1e-6));   // 1 on a flat piece, 0 where something ends
  // where that was in the last frame: the rider, who moves in ways of their own, has left a note about it (MOVE below)
  vec4 p = uInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); p /= p.w; vec4 a = uPrev * p, own = texelFetch(tMove, clamp(tn, ivec2(0), top), 0);
  float in_ = -p.z - own.z; bool self = own.z > 0.0 && in_ > -0.25 && in_ < (own.w < 0.0 ? 2.2 : 0.25); vec2 at = self ? vUv + own.xy : a.xy / a.w * 0.5 + 0.5; float was = self ? abs(own.w) : a.w, moved = length((at - vUv) * uOut);
  float seen = uFresh > 0.5 || a.w <= 0.0 || any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0))) ? 0.0 : 1.0;
  // something nearer stood there then (it was hidden behind the rider, a lamp post, a wall): the past knows nothing about it
  // (nor about a place right beside the rider, once they have gone on: their colour runs a little way into it)
  float z0 = textureLod(tFar, at, 0.0).r, zc = 1.0 / (uInv[2][3] * (z[0] * 2.0 - 1.0) + uInv[3][3]); if (abs(z0) < was * (0.92 - 0.002 * min(was, 200.0)) || (z0 < 0.0 && !self && flat_ > 0.5)) seen = 0.0;
  vec3 res = alone; float had = 0.0;   // (alone: a soft guess from the new picture, for whatever has no past)
  if (seen > 0.5) {
    vec3 rnd; vec4 h = old(at, CURVE, rnd); if (h.r > -1.0 && h.r < 9.0) {
      // what does not fit the new picture any more is brought to the nearest that does, and counts for less from now on
      // (as long as it hardly moves and is as bright all round as it was, something fine that this frame's pixels happened to miss may stay)
      float same = (1.0 - smoothstep(SAME0, SAME1, abs(rnd.x - mean.x) / (dev.x + 0.012))) * (1.0 - clamp(moved * 0.25, 0.0, 1.0));
      vec3 r = dev * mix(1.5, 0.85, clamp(moved * 0.06, 0.0, 1.0)) + 0.006, R = dev * LOOSE + LOOSER, k = clamp(h.rgb, mean - mix(r, R, same), mean + mix(r, R, same)); float off = length((h.rgb - k) / (r + 0.02));
      // what changed is taken from this frame evenly: only where nothing did may each pixel wait for the frame that has looked closest to it
      float odd = clamp(off * ODD, 0.0, 1.0); had = min(h.a, mix(LONG, SHORT, clamp(moved * 0.25, 0.0, 1.0) * flat_)) / (1.0 + 0.9 * off); near = mix(near, EVEN, odd); res = mix(k, mix(alone, now, had / (had + 1.5) * (1.0 - odd)), near / (had + near));
    }
  }
  o = vec4(res, had + near); oz = vec4(self && zc > -1.1 * p.z ? -zc : zc);
}`;

// how something has moved since the last frame: way across the picture, distance now and then (uHollow: one can look inside, a car). Every vertex shader for it gives
// vA, vB: where the point is and was in the picture (matrices uNow from the eye's space and uThen from the world's), vZ: how far away it is
export const MOVED = 'uniform float uHollow; varying vec4 vA; varying vec4 vB; varying float vZ; void main() { gl_FragColor = vec4(vB.xy / vB.w * 0.5 - vA.xy / vA.w * 0.5, vZ, vB.w * uHollow); }';
/** the others that move: { mesh, before(renderer), after() }: a second set of their shapes whose material is made by movedMaterial; before: shall it be drawn (true) */
export const MOVERS = [];
export const movedMaterial = (vertexShader, uniforms = {}, o = {}) => new THREE.ShaderMaterial({ vertexShader: 'uniform mat4 uNow, uThen; varying vec4 vA; varying vec4 vB; varying float vZ;\n' + vertexShader, fragmentShader: MOVED, uniforms: { uNow: { value: new THREE.Matrix4() }, uThen: { value: new THREE.Matrix4() }, uHollow: { value: o.hollow ? -1 : 1 }, ...uniforms }, side: o.side ?? THREE.FrontSide, blending: THREE.NoBlending });

// the rider's. The body bends (bones of now and of then), the bike goes with it in one piece
// (its wheels too: their spokes may run into each other)
const MOVE = (bends) => /* glsl */`
#ifdef USE_SKINNING
uniform highp sampler2D tThen;
mat4 then_(float i) { int s = textureSize(tThen, 0).x, j = int(i) * 4, x = j % s, y = j / s; return mat4(texelFetch(tThen, ivec2(x, y), 0), texelFetch(tThen, ivec2(x + 1, y), 0), texelFetch(tThen, ivec2(x + 2, y), 0), texelFetch(tThen, ivec2(x + 3, y), 0)); }
#endif
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vec3 was = transformed;
  #include <skinbase_vertex>
  #include <skinning_vertex>
  ${bends ? 'vec4 q = bindMatrix * vec4(was, 1.0); was = (bindMatrixInverse * ((then_(skinIndex.x) * q) * skinWeight.x + (then_(skinIndex.y) * q) * skinWeight.y + (then_(skinIndex.z) * q) * skinWeight.z + (then_(skinIndex.w) * q) * skinWeight.w)).xyz;' : ''}
  vec4 v = modelViewMatrix * vec4(transformed, 1.0); vA = uNow * v; vB = uThen * vec4(was, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;

const SHOW = HEAD + /* glsl */`
uniform sampler2D tNew; uniform float uSharp, uGrain;
layout(location = 0) out vec4 o;
vec3 open(vec3 k) { float t = k.x - k.z; return clamp(vec3(t + k.y, k.x + k.z, t - k.y), 0.0, 1.0); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(tNew, 0) - 1; vec3 c = open(texelFetch(tNew, p, 0).rgb), n = open(texelFetch(tNew, min(p + ivec2(0, 1), top), 0).rgb), s = open(texelFetch(tNew, max(p - ivec2(0, 1), ivec2(0)), 0).rgb), e = open(texelFetch(tNew, min(p + ivec2(1, 0), top), 0).rgb), w = open(texelFetch(tNew, max(p - ivec2(1, 0), ivec2(0)), 0).rgb);
  // sharper the less there is to sharpen already, and never beyond what the neighbours leave room for
  vec3 lo = min(min(min(n, s), min(e, w)), c), hi = max(max(max(n, s), max(e, w)), c), k = -sqrt(clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-3)), 0.0, 1.0)) * uSharp;
  c = clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0); c *= c;
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  o = vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy + uGrain, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0);   // a trace of grain against bands in the sky
}`;

const mat = (fragmentShader, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class TemporalPass extends Pass {
  /** grain: a shared uniform that moves the pattern of soft shadows and fading things from frame to frame */
  constructor(camera, { sharp = 0.15, grain = null } = {}) {
    super('TemporalPass'); this.needsDepthTexture = true; this.needsSwap = false; this.cam = camera; this.grain = grain;
    const u = this.u = { tColor: { value: null }, tDepth: { value: null }, tOld: { value: null }, tFar: { value: null }, uIn: { value: new THREE.Vector2(1, 1) }, uOut: { value: new THREE.Vector2(1, 1) }, uJit: { value: new THREE.Vector2() },
      tMove: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uFresh: { value: 1 } };
    const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    // two pictures of the past, one to read and one to write: colour and how much it is worth; distance
    const kept = () => { const rt = new THREE.WebGLRenderTarget(4, 4, { ...o, count: 2 }), z = rt.textures[1]; z.format = THREE.RedFormat; z.minFilter = z.magFilter = THREE.NearestFilter; return rt; }; this.a = kept(); this.b = kept();
    this.mv = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.u.tMove.value = this.mv.texture; this.stage = new THREE.Scene(); this.stage.matrixWorldAutoUpdate = false; this.parts = [];
    this.mJoin = mat(JOIN(), u); this.mShow = mat(SHOW, { tNew: { value: null }, uSharp: { value: sharp }, uGrain: { value: 0 } }); this.fullscreenMaterial = this.mJoin;
    this.n = 0; this.fresh = true; this.all = false; this.rider = null;   // (all: draw everything that could ever move, to have its programs made)
     this.vp = new THREE.Matrix4(); this.old = new THREE.Matrix4(); this.rOld = new THREE.Matrix4(); this.m = new THREE.Matrix4(); this.r = new THREE.Matrix4(); this.proj = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.at = new THREE.Vector3(); this.was = new THREE.Vector3(); this.t = 0;
  }
  setDepthTexture(t) { this.u.tDepth.value = t; }
  /** the size the scene is drawn in */
  setSize(w, h) { this.u.uIn.value.set(w, h); this.mv.setSize(w, h); }
  /** the size of the screen's picture */
  setOut(w, h) { const o = this.u.uOut.value; if (o.x === w && o.y === h) return; o.set(w, h); this.a.setSize(w, h); this.b.setSize(w, h); this.fresh = true; }
  /** the rider: a second set of the same shapes, drawn only to note down how each point of them has moved */
  follow(root) {
    if (this.rider === root) return; this.rider = root; this.roll = root.children[0]; for (const p of this.parts) this.stage.remove(p.twin); this.parts = [];
    root.updateMatrixWorld(true); root.traverse((o) => {
      if (!o.isMesh || !o.castShadow) return; const bends = !!o.isSkinnedMesh, m = movedMaterial(MOVE(bends), { tThen: { value: null } }, { side: o.material.side }), uniforms = m.uniforms;
      const twin = bends ? new THREE.SkinnedMesh(o.geometry, m) : new THREE.Mesh(o.geometry, m), p = { o, twin, uniforms, bends }; twin.matrixAutoUpdate = false; twin.frustumCulled = false;
      if (bends) { twin.bindMode = THREE.DetachedBindMode; twin.bind(o.skeleton, o.bindMatrix); if (!o.skeleton.boneTexture) o.skeleton.computeBoneTexture(); const b = o.skeleton.boneTexture; p.then = new THREE.DataTexture(new Float32Array(b.image.data), b.image.width, b.image.height, b.format, b.type); p.then.needsUpdate = true; uniforms.tThen.value = p.then; }
      if (o.morphTargetInfluences) { twin.morphTargetInfluences = o.morphTargetInfluences; twin.morphTargetDictionary = o.morphTargetDictionary; } this.parts.push(p); this.stage.add(twin);
    }); this.fresh = true;
  }
  /** draws that second set (after the scene, so the bones are those of this frame) */
  note(renderer) {
    const rt = this.mv, col = renderer.getClearColor(this.col ||= new THREE.Color()), al = renderer.getClearAlpha(), clear = renderer.autoClear; renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(true, true, false); renderer.setClearColor(col, al);
    if (!this.rider) return; const cam = this.cam; this.r.copy(this.roll.matrixWorld).invert().premultiply(this.rOld).premultiply(this.old);   // from the world of now, along with the leaning bike, to the picture of then
    for (const p of this.parts) { const { o, twin, uniforms: u } = p; twin.visible = this.rider.visible && o.visible && o.parent.visible; twin.matrixWorld.copy(o.matrixWorld); u.uNow.value.copy(this.proj); if (p.bends) u.uThen.value.multiplyMatrices(this.old, this.rOld); else u.uThen.value.multiplyMatrices(this.r, o.matrixWorld); }
    for (const m of MOVERS) { if (m.mesh.parent !== this.stage) this.stage.add(m.mesh); m.mesh.visible = this.all || (!this.u.uFresh.value && m.before(renderer)); if (m.mesh.visible) m.mesh.traverse((o) => { if (this.all) o.visible = true; if (o.material) { o.material.uniforms.uNow.value.copy(this.proj); o.material.uniforms.uThen.value.copy(this.old); } }); }
    renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(this.stage, cam); renderer.autoClear = clear;
  }
  begin() {
    const cam = this.cam, u = this.u, P = cam.projectionMatrix; cam.updateMatrixWorld(); this.proj.copy(P); this.inv.copy(cam.projectionMatrixInverse); this.at.setFromMatrixPosition(cam.matrixWorld);
    // a cut or a jump: nothing of the last picture is of use
    if (this.at.distanceTo(this.was) > 4) this.fresh = true; this.was.copy(this.at);
    this.vp.multiplyMatrices(P, cam.matrixWorldInverse); if (this.fresh) this.old.copy(this.vp); u.uInv.value.copy(cam.projectionMatrixInverse); u.uPrev.value.multiplyMatrices(this.old, cam.matrixWorld);
    if (this.rider) { this.rider.updateMatrixWorld(); if (this.fresh) this.rOld.copy(this.roll.matrixWorld); }
    u.uFresh.value = this.fresh ? 1 : 0; this.fresh = false;
    // the part of a pixel this frame stands to the side: as many different places as it takes to fill the pixels of the screen evenly
    const I = u.uIn.value, O = u.uOut.value, many = Math.min(40, Math.max(8, Math.ceil(8 * (O.x / I.x) * (O.y / I.y)))), i = this.n++ % many + 1, j = u.uJit.value.set(halton(i, 2) - 0.5, halton(i, 3) - 0.5);
    P.elements[8] -= 2 * j.x / I.x; P.elements[9] -= 2 * j.y / I.y; cam.projectionMatrixInverse.copy(P).invert();
    const g = (this.n % 64 + 1) * 5.588238; if (this.grain) this.grain.value = g; this.mShow.uniforms.uGrain.value = g;
  }
  end() {
    const cam = this.cam; cam.projectionMatrix.copy(this.proj); cam.projectionMatrixInverse.copy(this.inv); this.old.copy(this.vp); if (this.rider) { this.rOld.copy(this.roll.matrixWorld); for (const m of MOVERS) m.after(); for (const p of this.parts) if (p.then) { p.then.image.data.set(p.o.skeleton.boneMatrices); p.then.needsUpdate = true; } }
  }
  render(renderer, input, output) {
    this.note(renderer);
    const go = (m, rt) => { this.fullscreenMaterial = m; renderer.setRenderTarget(rt); renderer.render(this.scene, this.camera); };
    this.u.tColor.value = input.texture; this.u.tOld.value = this.a.textures[0]; this.u.tFar.value = this.a.textures[1]; go(this.mJoin, this.b); const t = this.a; this.a = this.b; this.b = t;
    this.mShow.uniforms.tNew.value = this.a.textures[0]; go(this.mShow, this.renderToScreen ? null : output);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.mv.dispose(); for (const p of this.parts) { p.twin.material.dispose(); if (p.then) p.then.dispose(); } this.mJoin.dispose(); this.mShow.dispose(); super.dispose(); }
}
