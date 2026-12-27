import * as THREE from 'three';
import { patchMaterial, GRID_GLSL } from './shared.js';

// =====================================================================================
// Flags on strings across the street, the way a Yorkshire town hangs them out for a summer: from house to house, or from a lamp post where
// there is no house, every string a little askew. Each flag swings about its string in the wind; the sun comes through the cloth.
// =====================================================================================
const COLOURS = ['#c8202a', '#f2efe6', '#1f4fa3', '#f0b51f', '#1d8a4a', '#e8641f', '#f2efe6', '#7a3fa0', '#23a3b8'].map((h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; });

/** spans: [[from s, to s, step]] along the ride */
export function createBunting({ route, bIdx, lamps, trees, spans, cfg, scene, banner = null }) {
  const pos = [], dat = [], col = [], line = [], list = [], Q = new THREE.Vector3(); let made = 0, seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // where a string can be tied on one side of the ride near s: house walls, lamp posts, the trunks of big trees; a = metres along the ride from s
  const ends = (s, sd) => {
    const out = [], u = route.wrapS(s); route.at(u, Q); const x0 = Q.x, y0 = Q.y, z0 = Q.z, h = route.heading(u), tx = Math.sin(h), tz = Math.cos(h), dx = Math.cos(h) * sd, dz = -Math.sin(h) * sd;
    for (let a = -7; a <= 7; a += 1) for (let d = 4.2; d < 15; d += 0.2) { const x = x0 + tx * a + dx * d, z = z0 + tz * a + dz * d, b = bIdx.find(x, z); if (!b) continue; const top = b.b != null ? b.b + (b.e || b.h || 6) - y0 - 0.3 : 5.2; if (top > 4.3) out.push({ x: x - dx * 0.12, z: z - dz * 0.12, y: y0 + Math.min(5.4, top), a, d, c: 0 }); break; }
    for (const L of lamps) for (let i = 0; i < L.length; i += 10) { const ax = L[i] - x0, az = L[i + 2] - z0, d = ax * dx + az * dz, a = ax * tx + az * tz; if (d > 2.6 && d < 9 && Math.abs(a) < 9) out.push({ x: L[i] - dx * 0.08, z: L[i + 2] - dz * 0.08, y: L[i + 1] + 5.25, a, d, c: 1 }); }
    if (trees) for (const a of [-6, 0, 6]) for (const d of [4, 8]) trees(x0 + tx * a + dx * d, z0 + tz * a + dz * d, 4, (q) => { if (q[3] > 7.5 && !out.some((o) => o.t === q)) { const ex = q[0] - x0, ez = q[2] - z0, dd = ex * dx + ez * dz; if (dd > 3.8 && dd < 12) out.push({ x: q[0] - dx * 0.2, z: q[2] - dz * 0.2, y: y0 + 5.3, a: ex * tx + ez * tz, d: dd, c: 2.5, t: q }); } });
    return out;
  };
  for (const [s0, s1, step] of spans) for (let s = s0, k = 0; s <= s1; s += step, k++) {
    const A = ends(s, 1), B = ends(s, -1), want = (k % 2 ? 3.6 : -3.6) + (rnd() - 0.5) * 2; let a = null, b = null, cost = 1e9;
    for (const p of A) for (const q of B) { const l = Math.hypot(p.x - q.x, p.z - q.z), c = Math.abs(p.a - q.a - want) + Math.abs(p.a + q.a) * 0.5 + l * 0.12 + p.c + q.c; if (c < cost && l > 8 && l < 25) { cost = c; a = p; b = q; } } if (!a) continue;
    const l = Math.hypot(b.x - a.x, b.z - a.z); let hit = false; if (trees) for (let t = 0.1; t < 0.95 && !hit; t += 0.1) trees(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 1.6, (q) => { if (q[4] > 1.2 && q !== a.t && q !== b.t) hit = true; }); list.push([Math.round(s), +l.toFixed(1), hit ? 'tree' : 'ok']); if (hit) continue;
    const sag = l * 0.045 + 0.15, n = Math.floor(l / 0.30), at = (t) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t], ux = (b.x - a.x) / l, uz = (b.z - a.z) / l; made++;
    for (let i = 0; i < n; i++) {
      const p = at((i + 0.14) / n), q = at((i + 0.86) / n), m = at((i + 0.5) / n), c = COLOURS[(i + k * 4) % COLOURS.length], ph = i * 0.55 + k * 1.7, H = 0.29 + 0.02 * rnd();
      for (const [v, d] of [[p, 0], [q, 0], [m, H]]) { pos.push(v[0], v[1] - 0.004, v[2]); dat.push(ux, uz, d, ph); col.push(c[0], c[1], c[2]); }
      line.push(...at(i / n), ...at((i + 1) / n));
    }
  }
  if (!made) return null;
  const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); f('position', pos, 3); f('aF', dat, 4); f('aC', col, 3); f('normal', new Float32Array(pos.length), 3); g.computeBoundingSphere();
  const SWING = /* glsl */`
    float wd = length(uWind), th = 0.10 + 0.30 * min(wd, 2.5) + (0.24 + 0.12 * wd) * sin(uWxTime * (2.3 + 0.5 * wd) + aF.w) + 0.13 * sin(uWxTime * 5.9 + aF.w * 2.3); vec2 sd = vec2(-aF.y, aF.x); sd *= sign(dot(sd, uWind) + 1e-4);`;
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), {
    key: 'bunting', vertexPars: 'attribute vec4 aF; attribute vec3 aC; varying vec3 bC; uniform float uWxTime; uniform vec2 uWind;',
    vertex: { beginnormal_vertex: `${SWING} vec3 objectNormal = vec3(sd.x * cos(th), sin(th), sd.y * cos(th));`, begin_vertex: '$\n transformed += (vec3(sd.x, 0.0, sd.y) * sin(th) - vec3(0.0, cos(th), 0.0)) * aF.z; bC = aC;' },
    fragmentPars: `${GRID_GLSL} varying vec3 bC; uniform float uSunI, uWet;`,
    fragment: { color_fragment: '$\n diffuseColor.rgb = bC * bC * 0.35 + bC * 0.42; diffuseColor.rgb *= 1.0 - 0.3 * uWet;', lights_fragment_end: '$\n { vec3 nw = normalize(vec4(normal, 0.0) * viewMatrix).xyz; vec4 bk = texture2D(uShadowBake, gridUV(vAerialWorld.xz)); reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * uSunI * RECIPROCAL_PI * max(dot(-nw, uSunDir), 0.0) * 0.5 * bk.r * bk.g; }' },
  });
  const flags = new THREE.Mesh(g, mat); flags.name = 'bunting'; flags.receiveShadow = true; flags.castShadow = cfg.tier === 'high';
  if (flags.castShadow) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aF;').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y -= aF.z * 0.9;'); }; d.customProgramCacheKey = () => 'bunting-depth'; flags.customDepthMaterial = d; }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); const wire = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8d8a84 })); wire.name = 'buntingline';
  scene.add(flags, wire); const S = g.boundingSphere;
  return { made, flags: pos.length / 9, list, update(cam) { const v = Math.hypot(S.center.x - cam.x, S.center.z - cam.z) < S.radius + 230; flags.visible = v; wire.visible = v; } };
}
