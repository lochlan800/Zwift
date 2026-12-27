import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { patchMaterial, GRID_GLSL, OCC_GLSL } from './shared.js';

// =====================================================================================
// The start and finish of a ride on the road: a cloth banner on ropes across the street, from house to house, with a row of pennants under
// each rope, over a chequered line on the tarmac (the line itself is painted by the road: roads.js, LINES).
// =====================================================================================
const NAVY = '#12264a', ORANGE = '#f0641e', CREAM = '#f6f0e0';
function cloth(title, sub) {
  const W = 2048, H = 288, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
  g.fillStyle = ORANGE; for (const [x, k] of [[0, 1], [W, -1]]) for (const o of [0, 92]) { g.beginPath(); g.moveTo(x + k * (o + (o ? 26 : 0)), 0); g.lineTo(x + k * (o + 92), 0); g.lineTo(x + k * (o + 22), H); g.lineTo(x + k * (o - 48 + (o ? 4 : 0)), H); g.fill(); } g.fillStyle = CREAM; g.fillRect(0, 0, W, 9); g.fillRect(0, H - 9, W, 9);
  const say = (t, y, px, col, most, sp) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; if ('letterSpacing' in g) g.letterSpacing = sp + 'px'; let s = px; do { g.font = `900 ${s}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; s -= 4; } while (g.measureText(t).width > most && s > 20); g.fillText(t, W / 2 + sp / 2, y); };
  say(title, 118, 158, CREAM, 1500, 10); say(sub, 234, 58, '#ffb27c', 1300, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return sent(t);
}

/** o: the road at the line (kerbside.js: here); ties: how high and how far out the ropes can be tied is looked up in bIdx */
export function createStartBanner({ o, bIdx, cfg, scene, title, sub = 'START  ·  FINISH' }) {
  const W = 7.2, H = 1.0, low = 5.15, group = new THREE.Group(); group.name = 'startbanner'; const cx = o.x, cy = o.y, cz = o.z, end = (sd) => {
    let best = null; for (let a = -9; a <= 9; a += 1) for (let d = 4.4; d < 17; d += 0.2) { const x = cx + o.tx * a + o.lx * sd * d, z = cz + o.tz * a + o.lz * sd * d, b = bIdx.find(x, z); if (!b) continue; const top = b.b != null ? b.b + (b.e || b.h || 6) - cy - 0.3 : 5.6, c = Math.abs(a) * 0.7 + d * 0.3 + Math.max(0, 5.6 - top) * 3; if (top > 4.6 && (!best || c < best.c)) best = { c, x: x - o.lx * sd * 0.1, z: z - o.lz * sd * 0.1, y: cy + Math.min(6.3, top), a, d }; break; }
    return best;
  };
  const L = end(1), R = end(-1); if (!L || !R) return null;
  // the banner hangs square to the road, in its middle; local x runs to the rider's right as seen coming up to it
  const at = (x, y) => [cx - o.lx * x, cy + low + y, cz - o.lz * x], tex = cloth(title, sub), NX = 36, NY = 4;
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }), {
    key: 'startcloth', vertexPars: 'attribute float aH; uniform float uWxTime; uniform vec2 uWind;',
    vertex: { beginnormal_vertex: `float wd = length(uWind), wA = (0.035 + 0.05 * min(wd, 2.5)) * aH, wP = position.x * 1.7 - uWxTime * (1.6 + 0.6 * wd); vec3 objectNormal = normalize(normal + vec3(-1.7 * wA * cos(wP) - 3.9 * 0.4 * wA * cos(position.x * 3.9 - uWxTime * 3.1), 0.0, 0.0) * sign(normal.z));`, begin_vertex: '$\n transformed.z += wA * sin(wP) + 0.4 * wA * sin(position.x * 3.9 - uWxTime * 3.1);' },
    fragmentPars: `${OCC_GLSL} ${GRID_GLSL} uniform float uSunI, uWet;`, fragment: { alphatest_fragment: '$\n if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;', color_fragment: '$\n diffuseColor.rgb *= 1.0 - 0.25 * uWet;', lights_fragment_end: '$\n { vec3 nw = normalize(vec4(normal, 0.0) * viewMatrix).xyz; vec4 bk = texture2D(uShadowBake, gridUV(vAerialWorld.xz)); reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * uSunI * RECIPROCAL_PI * max(dot(-nw, uSunDir), 0.0) * 0.30 * bk.r * bk.g; }' },
  });
  for (const f of [0, 1]) {
    const g = new THREE.PlaneGeometry(W, H, NX, NY), P = g.attributes.position, a = new Float32Array(P.count); for (let i = 0; i < P.count; i++) { const v = P.getY(i) / H + 0.5, x = P.getX(i) / W; P.setY(i, v * H - 0.10 * (1 - 4 * x * x)); a[i] = 1 - 0.75 * v; if (f) P.setX(i, P.getX(i)); } g.setAttribute('aH', new THREE.BufferAttribute(a, 1)); if (f) { const U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setX(i, 1 - U.getX(i)); const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, mat); m.position.set(cx, cy + low, cz); m.rotation.y = Math.atan2(-o.tx, -o.tz); m.castShadow = !f && cfg.tier !== 'low'; m.receiveShadow = true; group.add(m);
  }
  // ropes from the corners to the walls, and pennants on them
  const line = [], pos = [], col = [], rope = (a, b, n, sag, flags) => { const p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; for (let i = 0; i < n; i++) line.push(...p(i / n), ...p((i + 1) / n)); if (flags) for (let i = 1; i < n * 2 - 1; i++) { const u = p((i + 0.15) / (n * 2)), v = p((i + 0.85) / (n * 2)), w = p((i + 0.5) / (n * 2)), c = new THREE.Color([ORANGE, CREAM, '#2f62a8'][i % 3]); pos.push(...u, ...v, w[0], w[1] - 0.26, w[2]); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b); } };
  for (const [e, sd] of [[L, -1], [R, 1]]) { const w = [e.x, e.y, e.z], n = Math.max(4, Math.round(Math.hypot(e.x - at(sd * W / 2, 0)[0], e.z - at(sd * W / 2, 0)[2]) / 0.75)); rope(at(sd * W / 2, H), w, n, 0.10, false); rope(at(sd * W / 2, 0), [w[0], w[1] - 0.95, w[2]], n, 0.12, true); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9a958a })));
  if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { key: 'pennants' })); m.receiveShadow = true; group.add(m); }
  scene.add(group); return { group, ends: [L, R], update(cam) { group.visible = Math.hypot(cx - cam.x, cz - cam.z) < 420; } };
}
