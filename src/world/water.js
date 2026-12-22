import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from './shared.js';

// Rivers, canal, ponds: flat polygons + ribbons for line-only waterways.
export function createWater(features, hf) {
  const pos = [], uvA = [], idx = [];
  let n = 0;
  for (const w of features.water) {
    if (!w.p || !w.p.length || w.p[0].length < 3) continue;
    const y = w.y ?? hf.sample(w.p[0][0][0], w.p[0][0][1]);
    const contour = w.p[0].map((q) => new THREE.Vector2(q[0], q[1]));
    const holes = w.p.slice(1).filter((h) => h.length >= 3).map((h) => h.map((q) => new THREE.Vector2(q[0], q[1])));
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { continue; }
    const all = contour.concat(...holes);
    const flow = w.k === 'river' ? 1 : w.k === 'canal' ? 0.25 : 0.05;
    for (const p of all) { pos.push(p.x, y, p.y); uvA.push(flow, 0); }
    for (const t of tris) {
      const a = all[t[0]], b = all[t[1]], c = all[t[2]];
      const ny = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
      if (ny > 0) idx.push(n + t[0], n + t[1], n + t[2]); else idx.push(n + t[0], n + t[2], n + t[1]);
    }
    n += all.length;
  }
  for (const w of features.waterways) {
    if (!w.p || w.p.length < 2) continue;
    const hw = Math.max(0.6, (w.w || (w.k === 'river' ? 8 : w.k === 'canal' ? 6 : 1.5)) / 2);
    const p = w.p;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const y = p[i][1] + 0.02;
      pos.push(p[i][0] + dz * hw, y, p[i][2] - dx * hw, p[i][0] - dz * hw, y, p[i][2] + dx * hw);
      const fl = w.k === 'river' || w.k === 'canal' || /canal|navigation/i.test(w.n || '') ? 0.9 : 0.6;   // 0.6 marks a small stream for the shader
      uvA.push(fl, 1, fl, -1);
      if (i > 0) { const k = n + i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
    n += p.length * 2;
  }
  if (!n) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(uvA, 2));
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec2 aF; varying vec2 vF; varying vec3 vWorld;
      void main() { vF = aF; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      #include <common>
      uniform sampler2D uNoise; uniform float uTime; uniform float uSunI;
      ${AERIAL_GLSL}
      ${GRID_GLSL}
      varying vec2 vF; varying vec3 vWorld;
      // the sky as dull water shows it: pale, never the deep blue overhead
      vec3 paleSky(vec3 R) { vec3 c = skyLUT(vec3(R.x, min(R.y, 0.45), R.z)); return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.28) * 0.72; }
      vec2 nrm(vec2 p) {
        float e = 0.02;
        float h0 = texture2D(uNoise, p).b, hx = texture2D(uNoise, p + vec2(e, 0.0)).b, hz = texture2D(uNoise, p + vec2(0.0, e)).b;
        return vec2(h0 - hx, h0 - hz);
      }
      void main() {
        vec3 vdir = vWorld - cameraPosition; float dist = length(vdir); vdir /= dist;
        float t = uTime;
        vec3 sunC = uSunColor * clamp(uSunI / 8.0, 0.0, 1.0);   // dims under cloud and in the rain
        vec2 p = vWorld.xz;
        vec2 flow = vec2(0.7, 0.3) * vF.x;
        bool beck = abs(vF.x - 0.6) < 0.05;
        vec2 g = nrm(p / 9.0 + flow * t * 0.02 + vec2(t * 0.004, 0.0)) * 1.0 + nrm(p / 3.3 - flow * t * 0.03 + vec2(0.0, t * 0.011)) * 0.6
               + nrm(p / 1.1 + vec2(t * 0.02, -t * 0.015)) * 0.3;
        float fade = 1.0 - smoothstep(30.0, 400.0, dist);
        if (beck) g = nrm(p / 1.7 + flow * t * 0.09) * 0.42 + nrm(p / 0.62 - flow * t * 0.05) * 0.2;   // short, low riffles
        vec3 N = normalize(vec3(g.x * (beck ? 3.0 : 1.15) * fade, 1.0, g.y * (beck ? 3.0 : 1.15) * fade));
        vec3 R = reflect(vdir, N);
        R.y = abs(R.y);
        float cosT = max(dot(-vdir, N), 0.0);
        float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
        vec3 amb0 = skyLUT(vec3(0.0, 1.0, 0.0)); amb0 = mix(vec3(dot(amb0, vec3(0.2126, 0.7152, 0.0722))), amb0, 0.4);
        // what a slow northern river mirrors: tree-lined banks low down, then a pale sky
        vec3 refl = paleSky(R);
        refl = mix(vec3(0.040, 0.052, 0.024) * (sunC * 0.9 + amb0 * 1.6), refl, smoothstep(0.0, 0.62, R.y + (texture2D(uNoise, p / 23.0).r - 0.5) * 0.22));
        vec3 H = normalize(uSunDir - vdir);
        float spec = (pow(max(dot(N, H), 0.0), 600.0) * 60.0 + pow(max(dot(N, H), 0.0), 60.0) * 0.6) * (beck ? 1.0 : 0.3);
        float sh = texture2D(uShadowBake, gridUV(vWorld.xz)).r * texture2D(uShadowBake, gridUV(vWorld.xz)).g;
        // peaty olive-brown water, lit by the sun and the sky
        vec3 body = mix(vec3(0.030, 0.028, 0.013), vec3(0.021, 0.023, 0.013), texture2D(uNoise, p / 31.0).g) * (sunC * 1.5 * sh + amb0 * 2.2);
        if (beck) {
          // a shallow beck: you see the stony bed through brown, clear water; what it mirrors is mostly its own banks and
          // the trees over it, with sky only when you look nearly straight down on to it
          float av = abs(vF.y) + (texture2D(uNoise, p / 2.3).r - 0.5) * 0.35;
          vec4 b1 = texture2D(uNoise, p / 0.8 + g * 0.25), b2 = texture2D(uNoise, p / 2.9);
          vec3 bed = mix(vec3(0.026, 0.021, 0.010), vec3(0.062, 0.050, 0.026), smoothstep(0.35, 0.75, b1.r)) * (0.6 + 0.7 * b2.g);
          vec3 amb = amb0;                                             // follows the weather and the time of day
          vec3 lit = sunC * 1.5 * sh + amb * 2.2;
          body = bed * lit * mix(0.7, 1.35, smoothstep(0.45, 0.95, av));
          vec3 bank = vec3(0.042, 0.056, 0.024) * (sunC * (0.5 + 0.7 * sh) + amb * 1.6);
          refl = mix(bank, paleSky(R) * 0.6, smoothstep(0.16, 0.50, R.y + (b2.b - 0.5) * 0.55 + g.x * 2.2));
          F = 0.03 + 0.97 * pow(1.0 - cosT, 3.6);

          spec *= 0.35;
          // wet mud and stones at the water's edge
          body = mix(body, vec3(0.085, 0.066, 0.040) * lit * (0.6 + 0.8 * b1.g), smoothstep(0.78, 0.98, av));
          F *= 1.0 - 0.8 * smoothstep(0.78, 0.98, av);
        }
        vec3 col = mix(body, refl, F) + uSunColor * spec * sh;
        col = applyAerial(col, vWorld);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'water';
  return { mesh };
}

// Lower terrain under water so the (flat) water surface never z-fights the LiDAR water returns.
import { pointInPoly } from './heightfield.js';
export function carveWater(hf, features) {
  const { cols, rows, res } = hf;
  for (const w of features.water) {
    if (!w.p || !w.p.length || w.p[0].length < 3) continue;
    const outer = w.p[0];
    const y = w.y ?? hf.sample(outer[0][0], outer[0][1]);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const q of outer) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    const i0 = Math.max(0, Math.floor((x0 - hf.x0) / res)), i1 = Math.min(cols - 1, Math.ceil((x1 - hf.x0) / res));
    const j0 = Math.max(0, Math.floor((z0 - hf.z0) / res)), j1 = Math.min(rows - 1, Math.ceil((z1 - hf.z0) / res));
    const depth = w.k === 'river' ? 1.6 : w.k === 'canal' ? 1.4 : 0.8;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = hf.x0 + i * res, z = hf.z0 + j * res;
      if (!pointInPoly(x, z, outer)) continue;
      let inHole = false;
      for (let hI = 1; hI < w.p.length; hI++) if (w.p[hI].length >= 3 && pointInPoly(x, z, w.p[hI])) { inHole = true; break; }
      if (inHole) continue;
      const k = j * cols + i;
      hf.h[k] = Math.min(hf.h[k], y - depth);
    }
  }
  for (const w of features.waterways) {
    if (!w.p || w.p.length < 2) continue;
    const hw = Math.max(0.6, (w.w || 1.5) / 2);
    for (let s = 0; s + 1 < w.p.length; s++) {
      const a = w.p[s], b = w.p[s + 1];
      const R = hw + 1;
      const ia = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R - hf.x0) / res)), ib = Math.min(cols - 1, Math.ceil((Math.max(a[0], b[0]) + R - hf.x0) / res));
      const ja = Math.max(0, Math.floor((Math.min(a[2], b[2]) - R - hf.z0) / res)), jb = Math.min(rows - 1, Math.ceil((Math.max(a[2], b[2]) + R - hf.z0) / res));
      const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1;
      for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
        const x = hf.x0 + i * res, z = hf.z0 + j * res;
        let t = ((x - a[0]) * dx + (z - a[2]) * dz) / L2; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
        if (d > R) continue;
        const y = a[1] + (b[1] - a[1]) * t;
        const k = j * cols + i;
        hf.h[k] = Math.min(hf.h[k], y - (d < hw ? 0.6 : 0.25));
      }
    }
  }
}
