import * as THREE from 'three';
import { Effect } from 'postprocessing';

// ---------------------------------------------------------------------------------------------
// Rain on the camera's front glass.
//   - lensState is written by world/weather.js each frame (amount 0..1, time in seconds).
//   - A drop on the glass is far too close to be sharp: a small soft lens that shows a smeared, upside-down bit of the
//     picture, brighter at the foot (the sky) and darker at the top (the ground). A few larger ones, many tiny ones,
//     and now and then one that runs down. They land, sit for a while and go again.
//   - Merged into the finishing pass: no pass of its own, and only spots inside a drop read the picture again.
//     `lite` = no running drops (medium); on the low tier the effect is not made at all (render/post.js).
// ---------------------------------------------------------------------------------------------
export const lensState = { amount: 0, time: 0 };

export class LensDropsEffect extends Effect {
  constructor(lite = false) {
    super('LensDropsEffect', /* glsl */`
      uniform float uAmt, uT;
      vec3 wxN13(float p) { vec3 q = fract(vec3(p) * vec3(0.1031, 0.11369, 0.13787)); q += dot(q, q.yzx + 19.19); return fract(vec3((q.x + q.y) * q.z, (q.x + q.z) * q.y, (q.y + q.z) * q.x)); }
      // the drop at a place: how far out (0 middle, 1 rim), its middle, its size. cell: one drop at most in each square this wide (1 = the picture's height)
      void wxSheet(vec2 at, float shift, float cell, float seed, float some, float rMin, float rMax, inout vec4 best) {
        vec2 p = at + shift, id = floor(p / cell); vec3 n = wxN13(id.x * 107.45 + id.y * 354.654 + seed); float life = uT * (0.05 + 0.07 * n.z) + n.y * 7.0, k = floor(life), f = life - k;
        vec3 m = wxN13(id.x * 35.2 + id.y * 237.1 + k * 17.7 + seed); if (m.z > some) return;
        float r = mix(rMin, rMax, m.x * m.x) * smoothstep(0.0, 0.012, f) * (1.0 - smoothstep(0.7, 1.0, f)) * cell; vec2 c = (id + 0.5 + (vec2(n.x, m.y) - 0.5) * 0.5) * cell, d = p - c;
        d.x *= 1.0 + 0.25 * n.z; float l = length(d) / max(r, 1e-4) * (1.0 + 0.10 * sin(atan(d.y, d.x) * 2.0 + n.x * 6.0)); if (l < best.x) best = vec4(l, c - shift, r);
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = inputColor; if (uAmt < 0.01) return;
        float asp = resolution.x / resolution.y; vec2 p = (uv - 0.5) * vec2(asp, 1.0); vec4 b = vec4(9.0);
        wxSheet(p, 0.0, 0.115, 1.7, 0.13 * uAmt, 0.07, 0.19, b); wxSheet(p, 0.37, 0.042, 5.3, 0.11 * uAmt, 0.07, 0.17, b);
        #ifndef LENS_LITE
        { float w = 0.13, id = floor(p.x / w); vec3 n = wxN13(id * 17.3 + 3.1); float life = uT * (0.07 + 0.05 * n.x) + n.y * 5.0, k = floor(life), f = (life - k) * 6.0; vec3 m = wxN13(id * 5.7 + k * 11.3);
          if (f < 1.0 && m.z < 0.55 * uAmt) { float y = 0.56 - 1.15 * (f * f * 0.6 + f * 0.4 + 0.03 * sin(f * 23.0)), x = (id + 0.5 + (m.x - 0.5) * 0.4) * w + 0.004 * sin(y * 31.0 + m.y * 6.0), r = 0.0065 + 0.0035 * m.y; vec2 d = p - vec2(x, y); d.y *= d.y > 0.0 ? 0.33 : 1.0; float l = length(d) / r; if (l < b.x) b = vec4(l, x, y, r); } }
        #endif
        if (b.x >= 1.0) return;
        vec2 c = b.yz, d = p - c, o = 1.0 / vec2(asp, 1.0), t = 0.5 + (c - d * 3.4) * o, e = b.w * 0.9 * o; vec3 s = vec3(0.0);
        for (int i = 0; i < 5; i++) { float a = float(i) * 2.399963 + 0.4; s += min(texture2D(inputBuffer, clamp(t + vec2(cos(a), sin(a)) * e * sqrt(float(i) * 0.25), 0.002, 0.998)).rgb, vec3(6.0)); }
        float up = clamp(d.y / b.w, -1.0, 1.0), rim = smoothstep(0.45, 1.0, b.x); s = s * 0.2 * (0.95 - 0.30 * up) * (1.0 - 0.30 * rim * smoothstep(-0.4, 0.8, up)) + vec3(0.075, 0.080, 0.085) * smoothstep(0.55, 0.0, length(d / b.w - vec2(0.0, -0.5)));
        s = max(mix(s, inputColor.rgb, 0.25), inputColor.rgb * 0.70); outputColor.rgb = mix(inputColor.rgb, s, (1.0 - smoothstep(0.62, 1.0, b.x)) * 0.80);   // (what it bends has no mist in it yet: never a black dot)
      }`, {
      defines: new Map(lite ? [['LENS_LITE', '1']] : []),
      uniforms: new Map([
        ['uAmt', new THREE.Uniform(0)],
        ['uT', new THREE.Uniform(0)],
      ]),
    });
  }
  update() {
    this.uniforms.get('uAmt').value = lensState.amount;
    this.uniforms.get('uT').value = lensState.time;
  }
}

export function createLensDrops(cfg) {
  return new LensDropsEffect(cfg.tier !== 'high');   // low/medium: beads only (cheaper), high: beads + sliding drops
}
