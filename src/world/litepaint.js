import * as THREE from 'three';
import { U, SOIL, GRID_GLSL } from './shared.js';
import { GROUND, GROUND_MEAN as MEAN } from './ground.js';

// The light paints (render/lite.js): what land, roads and paths look like when there are only a few hundred small sums for every dot of the picture.
// Same colours, same photographs and same lines as the full paints in terrain.js and roads.js; the slow changes are worked out once, or at the corners.

const f3 = (a, k = 1) => `vec3(${a.map((x) => (x * k).toFixed(4)).join(', ')})`;
// one over the average colour of each ground photograph (ground.js), so that a photograph only adds its detail
const OVER = `const vec3 G_OVER[9] = vec3[9](${MEAN.map((m) => f3(m.map((x) => 1 / x))).join(', ')});\n`;
const AA = `
float ltLine(float d, float w, float f) { return 1.0 - smoothstep(w - f, w + f, abs(d)); }
float ltHash(float x) { return fract(sin(x * 12.9898 + 4.1) * 43758.5453); }
`;

// ---------------------------------------------------------------- the land
// The colour of the land from above, painted once by the full paint (terrain.js) with one dot for each reading of the map: fields, gardens, the floor of the woods, yards.
export function landPicture(renderer, mat, uniforms, pars) {
  const w = Math.min(4096, U.uGridSize.value.x), h = Math.min(4096, U.uGridSize.value.y), rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms, ...(SOIL.still || {}), uTurfC: { value: new THREE.Vector3(1e7, 1e7, 64) } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `#include <common>
      varying vec2 vUv;
      ${SOIL.text(pars)}
      uniform highp sampler2D uHeight;
      void main() { vec2 xz = (vUv * uGridSize - 0.5) * uGridRes + uGridOrigin; terrainSurface(vec3(xz.x, ${SOIL.still ? 'texelFetch(uHeight, ivec2(clamp(vUv * uGridSize, vec2(0.0), uGridSize - 1.0)), 0).r' : '0.0'}, xz.y)); gl_FragColor = vec4(sqrt(clamp(tAlb, 0.0, 1.0)), tVeg); }` });
  const sc = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), was = renderer.getRenderTarget(), eye = new THREE.Camera(); if (SOIL.still) eye.position.y = 1e5; /* (made-up worlds: as seen from far away, and every place at its own height) */ q.frustumCulled = false; sc.add(q); renderer.setRenderTarget(rt); renderer.render(sc, eye); renderer.setRenderTarget(was); q.geometry.dispose(); m.dispose(); return rt.texture;
}
export const LAND = { uLand: { value: null } };

// light on a stretch of standing grass (grassFar in ground.js), the part of it that depends on where one looks: at the corners
const V_GRASS = `varying vec3 vTg;`, V_GRASS_END = `{ vec3 rd = vAerialWorld - cameraPosition; float t = dot(normalize(rd.xz + 1e-5), normalize(uSunDir.xz + 1e-5)); vTg = mix(vec3(1.0 + 0.10 * max(-t, 0.0)), vec3(1.50, 1.32, 0.70), smoothstep(-0.3, 1.0, t) * 0.62); }`;
const GRASS_LIGHT = (land, up) => `vec3 light = uLSun * ltSunAt(${land}) * mix(vec3(nl), vTg * (0.24 + 0.66 * nl), ltVeg) + amb * (ltAO * mix(${up}, vec3(1.45), ltVeg));`;

export const TERRAIN_LITE = {
  kind: 'ground', normal: true, matt: true,
  vpars: V_GRASS + ' varying vec2 vTuv; varying vec3 vTf; varying vec3 vTd;\nuniform vec3 uTurfC; uniform float uBladeR;',
  vend: V_GRASS_END + `
    vTuv = gridUV(vAerialWorld.xz); vTf.xy = mat2(0.602, 0.799, -0.799, 0.602) * vAerialWorld.xz * 0.137; float d = distance(vAerialWorld, cameraPosition); vec2 q = abs(vAerialWorld.xz - uTurfC.xy);
    vTd = vec3(max(q.x, q.y) / uTurfC.z, 1.0 - smoothstep(uBladeR * 0.35, uBladeR * 0.92, d), 1.0 - 0.5 * smoothstep(20.0, 120.0, d));`,
  pars: V_GRASS + ` varying vec2 vTuv; varying vec3 vTf; varying vec3 vTd;
precision highp sampler2DArray; uniform sampler2DArray uGCol; uniform sampler2D uNormalTex, uLand, uNoise, uShadowBake, uTurf;
${OVER}float ltLand, ltThings, ltVeg;
`,
  paint: `
    vec3 w = vAerialWorld; vec4 n = texture2D(uNoise, w.xz / 7.3), nt = texture2D(uNormalTex, vTuv), bk = texture2D(uShadowBake, vTuv);
    ltN = normalize(nt.xyz * 2.0 - 1.0); ltAO = nt.a; ltLand = bk.r * vLb.x; ltThings = mix(1.0, bk.g, 0.85);
    vec4 c0 = texture2D(uLand, vTuv + (n.rg - 0.5) * 0.0011); vec3 alb = c0.rgb * c0.rgb; ltVeg = c0.a;
    float layer = bk.a * 3.0 + (n.g - 0.5) * 0.9 > 1.9 ? 3.0 : ltVeg < 0.35 ? 7.0 : 4.0, k = vTd.z;
    if (vTd.x < 0.95) {   // what stands on it, near by: laid ground beside the streets, trodden edges, the shade among the blades
      vec4 here = textureLod(uTurf, w.xz / 128.0, 0.0); float x = here.x * 5.0 - 1.0, hk = clamp((0.95 - vTd.x) * 12.0, 0.0, 1.0), y = here.y * here.y, tar = hk * smoothstep(0.10, 0.32, here.z) * (1.0 - smoothstep(-0.08, 0.03, x));
      alb *= 1.0 - hk * here.w * vTd.y * smoothstep(0.0, 0.10, x) * mix(0.14, 0.60, here.z);
      alb = mix(alb, vec3(0.070, 0.054, 0.036), hk * (1.0 - smoothstep(0.01, 0.22, x + (n.r - 0.5) * 0.34)) * step(-0.9, x) * ltVeg * 0.6);
      if (tar > 0.02) { vec3 hard = y < 0.15 ? vec3(0.0562, 0.0553, 0.0525) : y < 0.36 ? vec3(0.262, 0.250, 0.222) * 0.86 : y > 0.62 ? vec3(0.150, 0.136, 0.114) : vec3(0.300, 0.268, 0.215); if (tar > 0.5) layer = y < 0.36 ? 7.0 : y > 0.62 ? 6.0 : 1.0;
        float ed = ltLine(x + 0.045, 0.045, vTd.w); hard = mix(hard, vec3(0.205, 0.196, 0.172) * (0.72 + 0.5 * n.a), ed); alb = mix(alb, hard, tar); ltVeg *= 1.0 - tar; }
    }
    vec3 ph = texture(uGCol, vec3(w.xz / 2.0, layer)).rgb * G_OVER[int(layer)];
    float pf = texture(uGCol, vec3(vTf.xy, 0.0)).g * 13.532;   // (further off the lumps and hollows of the mud picture, laid larger: ground.js, gFar; the largest are in the picture of the land)
    diffuseColor.rgb = alb * mix(vec3(1.0), ph, k) * mix(1.0, pf, vTf.z) * (0.86 + 0.28 * n.b);`,
  light: GRASS_LIGHT('ltLand, ltThings', 'vec3(1.15)'),
};
TERRAIN_LITE.vpars = TERRAIN_LITE.vpars.replace('varying vec3 vTd', 'varying vec4 vTd'); TERRAIN_LITE.pars = TERRAIN_LITE.pars.replace('varying vec3 vTd', 'varying vec4 vTd') + AA;
TERRAIN_LITE.vend = TERRAIN_LITE.vend.replace('vTd = vec3(', 'vTd = vec4(').replace('120.0, d));', '120.0, d), 0.004 + d * 0.0022); vTf.z = 0.55 * smoothstep(3.0, 26.0, d);');

// ---------------------------------------------------------------- roads and paths
const RT = { MAJOR: 0, MAJOR_DASH: 1, MINOR: 2, SERVICE: 3, TRACK: 4, FOOT: 5, PATH: 6, PAVE: 7, KERB: 8, BALLAST: 9, RAIL: 10, PARAPET: 11, CYCLE: 12, TOWN: 13, BLOCK: 14, XC: 15, STONE: 16, BANK: 17, TACT: 18 };
const RV = `
varying vec3 vRa, vRb, vRg, vRq; varying vec4 vRk, vRs;   // two colours and the grass beside; the first photograph's place and number; kind, number of the second photograph, noise in the edge, how much grass; middle, one over width, from, to
`;
export const ROAD_LITE = {
  kind: 'ground',
  vpars: V_GRASS + RV + 'uniform sampler2D uNoise; uniform float uWet; uniform vec4 uLines[2]; varying float vRw;\n',
  vend: V_GRASS_END + /* glsl */`
  {
    float t = aRoad.w; if (t > 19.5) t -= 20.0; int k = int(t + 0.5); float u = aRoad.x, v = aRoad.y, hw = aRoad.z; vec2 xz = vAerialWorld.xz; vec4 a = textureLod(uNoise, xz / 260.0, 0.0), b = textureLod(uNoise, xz / 41.0, 0.0);
    vec3 g = mix(vec3(0.047, 0.083, 0.0165), vec3(0.082, 0.116, 0.0260), b.g); g = mix(g, vec3(0.118, 0.124, 0.0350), smoothstep(0.50, 0.88, a.r) * 0.50); vRg = g * vec3(0.90, 0.86, 0.90);
    const vec3 TAR = vec3(0.0561, 0.0552, 0.0539); vRk = vec4(3.0, 0.0, 0.0, 0.0); vRs = vec4(0.0, 1.0 / max(hw, 0.1), 0.7, 1.0); vRq = vec3(xz / 2.0, 7.0); vRa = TAR; vRb = TAR; vRw = 1.0;
    if (k <= 3 || k == ${RT.TOWN}) { vRk.x = 0.0; vRa = TAR * (0.90 + 0.2 * b.g); vRq = vec3(vec2(u, v + hw) / 30.0, 8.0); vRb = vec3(k == 0 ? 0.5 : k == 2 || k == 3 ? 0.0 : 0.33, k == 0 ? 1.0 : 0.0, k == ${RT.TOWN} ? 1.0 : 0.0); vRg = vec3(0.0); for (int i = 0; i < 2; i++) if (dot(uLines[i].zw, uLines[i].zw) > 0.5 && distance(xz, uLines[i].xy) < 16.0) vRg.x = 1.0; }   // (dashes in the middle, lines at the sides, yellow lines; the start or the finish is near)
    else if (k == ${RT.PAVE}) { vRk.x = 1.0; vRa = vec3(0.262, 0.254, 0.232) * 0.80; vRq = vec3(vec2(u, abs(v) - hw) / 1.8, 5.0); vRb = vec3(1.0); }
    else if (k == ${RT.FOOT} && abs(v) > hw - 0.01 && aMark.x > 1.01) { vRk.x = 1.0; vRa = TAR * vec3(1.12, 1.10, 1.08); vRq.xy = xz / 3.1; vRb = vec3(0.0); }
    else if (k == ${RT.XC}) { float line = (textureLod(uNoise, xz / 61.0, 0.0).r - 0.5) * hw * 0.9; vRk = vec4(2.0, 2.0, 0.7, 1.0); vRa = G_OVER_MUD * vec3(1.02, 0.96, 0.90); vRb = mix(g * vec3(1.12, 0.92, 0.88), vec3(0.0956, 0.0719, 0.0339), 0.72) * 0.92; vRq.z = 0.0; vRs = vec4(line, 1.0 / (0.45 + 0.35 * b.g), 0.40, 1.15); vRb = mix(vRb, vec3(0.0722, 0.0472, 0.0189) * vec3(0.95, 0.96, 1.0), aMark.x * 0.7); vRw = 0.6; }
    else if (k == ${RT.PATH}) { vRk = vec4(2.0, 4.0, 0.6, 1.0); vRa = mix(g * vec3(1.06, 0.88, 0.84), vec3(0.0924, 0.0695, 0.0329), 0.72) * 0.94; vRb = vRg; vRq.z = 2.0; vRs.zw = vec2(0.35, 0.85); vRb = mix(vRb, vec3(0.0722, 0.0472, 0.0189), aMark.x * 0.6); vRw = 0.4; }
    else if (k == ${RT.STONE}) { vRk = vec4(2.0, 0.0, 0.5, 0.6); vRa = vec3(0.222, 0.188, 0.142) * 0.94; vRb = vec3(0.092, 0.070, 0.046); vRq.z = 1.0; vRs.zw = vec2(0.72, 1.02); vRw = 0.4; }
    else if (k == ${RT.TRACK}) { vRk = vec4(2.5, 4.0, 0.5, 1.0); vRa = vec3(0.1545, 0.1248, 0.0881); vRb = vRg; vRq.z = 1.0; vRs = vec4(0.8, 1.0 / 0.42, 0.55, 1.25); vRw = 0.4; }
    else if (k == ${RT.BANK}) { vRk = vec4(2.2, 4.0, 0.0, 1.0); vRa = vec3(0.0829, 0.0650, 0.0428); vRb = vRg; vRq.z = 0.0; vRs = vec4(0.0, 1.0, 0.10, 0.25); vRb = mix(vRb, vec3(0.0600, 0.0420, 0.0180), aMark.x * 0.7); vRw = 0.0; }
    else if (k == ${RT.FOOT} || k == ${RT.CYCLE}) { vRk = vec4(2.0, 0.0, 0.35, 0.3); vRa = TAR * (k == ${RT.CYCLE} ? vec3(1.35, 0.85, 0.80) : vec3(1.10)); vRb = vec3(0.057, 0.058, 0.029); vRq.xy = xz / 3.1; vRs.zw = vec2(0.80, 1.02); }
    else if (k == ${RT.KERB}) { vRk.y = 1.0; vRa = vec3(0.198, 0.184, 0.159); vRq = vec3(u / 2.0, v / 2.0, 7.0); vRw = 0.6; }
    else if (k == ${RT.BLOCK}) { vRa = vec3(0.200, 0.142, 0.103); vRq.z = 6.0; }
    else if (k == ${RT.TACT}) { vRa = vec3(0.300, 0.215, 0.118); vRq = vec3(vec2(u, v) / 3.0, 7.0); }
    else if (k == ${RT.BALLAST}) { vRa = vec3(0.120, 0.101, 0.084); vRq.z = 1.0; vRw = 0.2; }
    else if (k == ${RT.RAIL}) { vRa = vec3(0.148, 0.106, 0.071); vRw = 0.3; }
    else { vRa = vec3(0.200, 0.155, 0.098); vRq = vec3(vec2(u, v) / 2.0, 6.0); vRw = 0.4; }
    vRw *= uWet;
  }`.replace('G_OVER_MUD', 'vec3(0.0942, 0.0739, 0.0486)'),
  pars: `${V_GRASS + RV}varying vec4 vRoad; varying float vMark; varying vec3 vGw; varying float vRw;
precision highp sampler2DArray; uniform sampler2DArray uGCol; uniform sampler2D uNoise, uShadowBake; uniform vec4 uLines[2];
${GRID_GLSL}
${OVER}${AA}float ltLand, ltThings, ltVeg;
`,
  paint: /* glsl */`
    vec3 w = vAerialWorld; vec4 n = texture2D(uNoise, w.xz / 3.1), n2 = texture2D(uNoise, w.xz / 23.0), bk = texture2D(uShadowBake, gridUV(w.xz)); ltLand = bk.r * vLb.x; ltThings = mix(1.0, bk.g, 0.85); ltVeg = 0.0;
    float u = vRoad.x, v = vRoad.y, hw = vRoad.z, av = abs(v), f = fwidth(v) * 0.7 + 0.001; vec3 p1 = texture(uGCol, vRq).rgb * G_OVER[int(vRq.z + 0.5)], c; roughnessFactor = 0.90; metalnessFactor = 0.0;
    if (vRk.x < 0.5) {   // a road one drives on
      float lay = smoothstep(0.0, 0.8, vMark), in_ = hw - av; vec3 p2 = texture(uGCol, vec3(w.xz / 3.1, 7.0)).rgb * 8.787;
      c = vRa * mix(1.0, clamp(p1.g, 0.45, 1.6), 0.85 * lay) * mix(vec3(1.0), p2, 0.38) * (0.88 + 0.24 * n2.g);
      c = mix(c, vec3(0.118, 0.096, 0.066) * (0.72 + 0.6 * n.a), smoothstep(0.55, 0.02, in_ - 0.9 * (n.g - 0.45)) * lay * 0.45);
      float g = vGw.z > 1.5 ? abs(vGw.x) : 99.0, paint = 0.0;
      if (vMark > 0.75) {
        paint = g > 14.0 ? ltLine(v, 0.06, f) * step(fract(u / 9.0), vRb.x) : 0.0; paint = max(paint, vRb.y * ltLine(in_ - 0.35, 0.05, f));
        if (vRb.z > 0.5 && g > 14.5) c = mix(c, vec3(0.612, 0.349, 0.0178), ltLine(abs(in_ - 0.32) - 0.10, 0.05, f) * 0.80);
      }
      if (vGw.z > 0.5) {
        if (g < 90.0) paint = max(paint, max(step(g, 1.5) * step(0.5, fract(v + hw)) * step(av, hw - 0.1), ltLine(g - 2.5, 0.12, 0.02) * step(fract(v / 0.9), 0.55) * step(av, hw - 0.15)));
        else if (vGw.x > -0.5 && vGw.x < 1.2) paint = max(paint, (ltLine(vGw.x - 0.1, 0.12, 0.02) + ltLine(vGw.x - 0.5, 0.12, 0.02)) * step(fract(v / 0.9), 0.6) * step(0.0, v * vGw.y) * step(av, hw - 0.15));
      }
      c = mix(c, vec3(0.60, 0.60, 0.57), paint * (0.80 - 0.45 * smoothstep(0.55, 0.75, n.r)));
      if (vRg.x > 0.0) for (int i = 0; i < 2; i++) { vec4 L = uLines[i]; vec2 d = w.xz - L.xy; float a = dot(d, L.zw), b = d.x * L.w - d.y * L.z; if (dot(L.zw, L.zw) > 0.5 && abs(a) < 0.45 && abs(b) < 9.0 && in_ > 0.15) c = mix(c, abs(a) > 0.30 ? (abs(a) > 0.37 ? vec3(0.60) : c) : vec3(sin(15.708 * (a + 0.1)) * sin(15.708 * b) > 0.0 ? 0.60 : 0.030), 0.9); }
    } else if (vRk.x < 1.5) {   // the pavement beside it: a stone kerb first, then slabs or tarmac
      float e = av - hw, id = floor(u / 0.915), h = ltHash(id + (v < 0.0 ? 37.0 : 0.0)), top = 1.0 - smoothstep(0.125 - f, 0.125 + f, e), kj = abs(fract(u / 0.915) - 0.5);
      vec2 sq = floor(vec2(u, e) / 0.6); float sl = ltHash(sq.x + sq.y * 17.0); c = vRa * p1 * mix(0.90 + 0.2 * n.g, 0.70 + 0.55 * sl, vRb.x) * (1.0 - 0.25 * smoothstep(0.5, 0.8, n2.r * 0.6 + n.g * 0.4));
      if (vRb.x < 0.5) c = mix(c, vec3(0.054, 0.055, 0.027), smoothstep(0.34, 0.0, vMark - 1.0 - e + (n.g - 0.5) * 0.4) * 0.7);
      if (vGw.z > 1.5 && abs(vGw.x) < 1.8 && e < 1.2) c = vec3(0.330, 0.068, 0.058) * (0.8 + 0.3 * n.a);
      c = mix(c, mix(vec3(0.185, 0.163, 0.128), vec3(0.245, 0.237, 0.217), fract(h * 57.3)) * (0.70 + 0.50 * h) * (0.82 + 0.36 * n.a) * (1.0 - 0.6 * smoothstep(0.487, 0.494, kj) * clamp(1.5 - f * 40.0, 0.0, 1.0)), top); c *= 1.0 - 0.6 * ltLine(e - 0.131, 0.007, f);
    } else if (vRk.x < 2.9) {   // paths, trails and banks: two kinds of ground, and the grass that comes in from the sides
      float q = av / hw, m = smoothstep(vRs.z, vRs.w, abs((vRk.x > 2.4 ? av : v) - vRs.x) * vRs.y + (n.g - 0.5) * vRk.z + (n2.b - 0.5) * vRk.z * 0.8), o = vRk.x > 2.1 && vRk.x < 2.4 ? 0.0 : smoothstep(0.68, 1.04, q + (n.b - 0.5) * 0.5);
      if (o > 0.5 && q > 0.93 + 0.06 * n.r) discard;
      vec3 p2 = texture(uGCol, vec3(w.xz / 2.3, vRk.y)).rgb * G_OVER[int(vRk.y + 0.5)]; c = mix(vRa * p1, vRb * p2, m) * (0.86 + 0.28 * n2.g); c = mix(c, vRg * p2, o * vRk.w); ltVeg = max(o, vRk.y > 3.5 ? m : m * 0.4) * vRk.w;
    } else c = vRa * p1 * (0.78 + 0.44 * n.g) * (vRk.y > 0.5 ? mix(0.42, 1.0, smoothstep(0.0, 0.55, v / 0.12 + (n.a - 0.5) * 0.5)) : 1.0);
    { float wet = vRw * (1.0 - 0.8 * ltVeg), pud = wet * smoothstep(0.52, 0.78, n2.a * 0.74 + n.b * 0.26); c *= 1.0 - 0.42 * wet - 0.22 * pud; roughnessFactor = mix(mix(0.90, 0.36, wet), 0.12, pud); }   // (puddles with soft rims)
    diffuseColor.rgb = c;`,
  light: GRASS_LIGHT('ltLand, ltThings', 'vec3(1.24, 1.19, 1.08)'),
};
