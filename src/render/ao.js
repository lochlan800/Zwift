import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';

// Shade in corners, under eaves, behind drainpipes, where a wall meets the ground: how much of the sky each place can see within a few metres
// (ground-truth ambient occlusion after Jimenez and others, 2016). Worked out from the depth picture at half size, smoothed over the
// four by four pixels its pattern repeats in and laid back over the picture along the edges of things, so no grain is left.
const RAW = (frag, uniforms, defines = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false,
  vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: `precision highp float; precision highp sampler2D;\nlayout(location = 0) out vec4 o;\n${frag}` });
const LOOK = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uProj, uFull; uniform float uNear, uFar, uRadius;
const float PI = 3.14159265; const float A[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
vec3 at(vec2 uv) { float z = uNear * uFar / ((uFar - uNear) * textureLod(tDepth, uv, 0.0).x - uFar); return vec3((uv * 2.0 - 1.0) * -z / uProj, z); }
void main() {
  vec2 px = 1.0 / uFull, uv = (floor(gl_FragCoord.xy) * 2.0 + 0.5) * px; vec3 P = at(uv); float dist = -P.z; o = vec4(1.0, 1.0 / dist, 0.0, 1.0); if (dist > 200.0) return;
  // the way the surface faces, from whichever neighbour lies on the same surface
  vec3 r = at(uv + vec2(px.x, 0.0)) - P, l = P - at(uv - vec2(px.x, 0.0)), u = at(uv + vec2(0.0, px.y)) - P, d = P - at(uv - vec2(0.0, px.y)), N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u)), V = normalize(-P);
  float R = uRadius, far = clamp(R * uProj.y * 0.5 * uFull.y / dist, 5.0, 0.17 * uFull.y), vis = 0.0; ivec2 c = ivec2(gl_FragCoord.xy) & 3; float na = A[c.y * 4 + c.x] / 16.0, nb = (A[c.x * 4 + 3 - c.y] + 0.5) / 16.0;
  R = min(R, far * dist / (uProj.y * 0.5 * uFull.y) * 1.2);   // close by the look round is shorter
  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + na) * PI / float(SLICES); vec2 om = vec2(cos(phi), sin(phi)); vec3 dir = vec3(om, 0.0), ort = dir - dot(dir, V) * V, axis = normalize(cross(ort, V)), pn = N - axis * dot(N, axis); float len = max(length(pn), 1e-4), cn = clamp(dot(pn, V) / len, 0.0, 1.0), n = sign(dot(ort, pn)) * acos(cn);
    float l0 = cos(n + PI * 0.5), l1 = cos(n - PI * 0.5), h0 = l0, h1 = l1;
    for (int j = 0; j < STEPS; j++) {
      float t = (float(j) + nb) / float(STEPS); vec2 off = om * (t * t * far + 1.3) * px; vec3 a = at(uv + off) - P, b = at(uv - off) - P; float da = length(a), db = length(b);
      h0 = max(h0, mix(l0, dot(a, V) / da, clamp((R - da) / (0.6 * R), 0.0, 1.0))); h1 = max(h1, mix(l1, dot(b, V) / db, clamp((R - db) / (0.6 * R), 0.0, 1.0)));
    }
    float g1 = acos(clamp(h0, -1.0, 1.0)), g0 = -acos(clamp(h1, -1.0, 1.0)), sn = sin(n); vis += len * 0.25 * ((cn + 2.0 * g0 * sn - cos(2.0 * g0 - n)) + (cn + 2.0 * g1 * sn - cos(2.0 * g1 - n)));
  }
  o.x = clamp(vis / float(SLICES), 0.0, 1.0);
}`;
// five places in a row, the outer two counted half: exactly one round of the pattern. 1 / distance runs in a straight line over a flat surface, so a slanted road counts as one surface
const CALM = /* glsl */`
uniform sampler2D tIn; uniform ivec2 uDir;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(tIn, 0) - 1; vec2 c = texelFetch(tIn, p, 0).xy; vec2 v[5]; for (int i = 0; i < 5; i++) v[i] = texelFetch(tIn, clamp(p + uDir * (i - 2), ivec2(0), m), 0).xy;
  float a = v[3].y - c.y, b = c.y - v[1].y, g = abs(a) < abs(b) ? a : b, s = 0.0, w = 0.0;
  for (int i = 0; i < 5; i++) { float k = (i == 0 || i == 4 ? 0.5 : 1.0) * exp2(-abs(v[i].y - c.y - g * float(i - 2)) / (c.y * 0.010)); s += v[i].x * k; w += k; }
  o = vec4(s / w, c.y, 0.0, 1.0);
}`;

export class AOEffect extends Effect {
  constructor(camera, taps) {
    super('AOEffect', /* glsl */`
      uniform sampler2D tAO; uniform float uStrength; uniform vec2 uFade;
      uniform vec2 uSoft;   // the lens: circle at infinity (px), focus distance
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        outputColor = inputColor;
        // leaves write alpha 0.4: contact shading between thousands of overlapping leaf cards only draws a dark line
        // round each one, so they (almost) skip it; their own shading already darkens the inside of a crown
        float solid = 0.25 + 0.75 * smoothstep(0.45, 0.95, inputColor.a);
        if (depth > 0.99995 || uStrength < 0.001) return;   // switched off by adaptive quality: no sampling cost
        float dist = -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
        if (dist > uFade.y) return;
        solid *= 1.0 - smoothstep(0.8, 3.0, uSoft.x * abs(1.0 - uSoft.y / max(dist, 0.1)));   // no crisp contact shade on what is out of focus
        if (solid < 0.01) return;
        // the four nearest places of the half-size picture; those on the same surface count
        vec2 q = uv * resolution * 0.5 - 0.25; ivec2 b = ivec2(floor(q)), m = textureSize(tAO, 0) - 1; vec2 f = q - vec2(b); float s = 0.0, w = 0.0, z = 1.0 / dist;
        for (int i = 0; i < 4; i++) { ivec2 k = ivec2(i & 1, i >> 1); vec2 a = texelFetch(tAO, clamp(b + k, ivec2(0), m), 0).xy; float g = ((k.x == 1 ? f.x : 1.0 - f.x) * (k.y == 1 ? f.y : 1.0 - f.y) + 0.004) / (0.004 + abs(a.y - z) / z); s += a.x * g; w += g; }
        float vis = s / w, lit = dot(inputColor.rgb, vec3(0.25, 0.6, 0.15)), k = min(1.0, uStrength * 1.65) * (1.0 - 0.5 * smoothstep(0.45, 1.7, lit));   // what the sun shines on loses less of its light
        float ao = mix(1.0, max(vis, 0.12), k); ao = mix(1.0, ao, solid * (1.0 - smoothstep(uFade.x, uFade.y, dist)));
        outputColor.rgb = inputColor.rgb * ao;
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([['tAO', new THREE.Uniform(null)], ['uStrength', new THREE.Uniform(0.6)], ['uFade', new THREE.Uniform(new THREE.Vector2(80, 180))], ['uSoft', new THREE.Uniform(new THREE.Vector2(0, 5))]]),
    });
    this.eye = camera; const o = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.a = new THREE.WebGLRenderTarget(4, 4, o); this.b = new THREE.WebGLRenderTarget(4, 4, o); this.uniforms.get('tAO').value = this.a.texture;
    this.look = RAW(LOOK, { tDepth: { value: null }, uProj: { value: new THREE.Vector2(1, 1) }, uFull: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uRadius: { value: 2.2 } }, { SLICES: taps > 8 ? 2 : 1, STEPS: 4 });
    this.calm = RAW(CALM, { tIn: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad = new THREE.Mesh(g, this.look); this.quad.frustumCulled = false; this.stage = new THREE.Scene(); this.stage.add(this.quad); this.flat = new THREE.Camera();
  }
  setDepthTexture(t) { this.look.uniforms.tDepth.value = t; }
  setSize(w, h) { this.look.uniforms.uFull.value.set(w, h); const a = Math.max(1, Math.ceil(w / 2)), b = Math.max(1, Math.ceil(h / 2)); this.a.setSize(a, b); this.b.setSize(a, b); }
  update(renderer) {
    if (this.uniforms.get('uStrength').value < 0.001) return; const c = this.eye, u = this.look.uniforms, e = c.projectionMatrix.elements; u.uProj.value.set(e[0], e[5]); u.uNear.value = c.near; u.uFar.value = c.far;
    const go = (m, rt) => { this.quad.material = m; renderer.setRenderTarget(rt); renderer.render(this.stage, this.flat); }; go(this.look, this.a);
    const k = this.calm.uniforms; k.tIn.value = this.a.texture; k.uDir.value.set(1, 0); go(this.calm, this.b); k.tIn.value = this.b.texture; k.uDir.value.set(0, 1); go(this.calm, this.a);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.look.dispose(); this.calm.dispose(); super.dispose(); }
}
