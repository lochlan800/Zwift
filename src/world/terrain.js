import * as THREE from 'three';
import { U, GRID_GLSL, patchMaterial, WET_GLSL } from './shared.js';
import { GROUND, GROUND_GLSL } from './ground.js';
import { sent } from '../render/diet.js';
import { TERRAIN_LITE, LAND, landPicture } from './litepaint.js';

const CHUNK = 128; // cells per chunk side (512 m)

// ---- CPU-side textures ------------------------------------------------------

export function makeHeightTexture(hf) {
  const t = new THREE.DataTexture(hf.h, hf.cols, hf.rows, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export function makeNormalTexture(hf) {
  const { cols, rows, res } = hf;
  const d = new Uint8Array(cols * rows * 4);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const dx = (hf.at(i + 1, j) - hf.at(i - 1, j)) / (2 * res);
    const dz = (hf.at(i, j + 1) - hf.at(i, j - 1)) / (2 * res);
    let nx = -dx, ny = 1, nz = -dz;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    // concavity -> cheap large-scale AO in alpha
    const c = hf.at(i, j);
    const avg = (hf.at(i - 3, j) + hf.at(i + 3, j) + hf.at(i, j - 3) + hf.at(i, j + 3)) * 0.25;
    const ao = Math.min(1, Math.max(0, 0.85 + (c - avg) * 0.12));
    const k = (j * cols + i) * 4;
    d[k] = (nx * 0.5 + 0.5) * 255; d[k + 1] = (ny * 0.5 + 0.5) * 255; d[k + 2] = (nz * 0.5 + 0.5) * 255; d[k + 3] = ao * 255;
  }
  const t = new THREE.DataTexture(d, cols, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return sent(t);
}

// class -> channel (A: farm, wood, residential, hard | B: mown, scrub, water, allotment); grass = remainder
const CLASS_CH = { 0: -1, 1: 0, 2: 1, 3: 2, 4: 6, 5: 3, 6: 4, 7: 5, 8: 7, 9: 4, 10: 3 };

export function makeSplatTextures(hf, lc) {
  const { cols, rows } = hf;
  const n = cols * rows;
  const w = new Uint8Array(n * 8);
  for (let k = 0; k < n; k++) { const ch = CLASS_CH[lc[k]] ?? -1; if (ch >= 0) w[k * 8 + ch] = 255; }
  // 3x3 blur for soft transitions
  const A = new Uint8Array(n * 4), B = new Uint8Array(n * 4);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const acc = [0, 0, 0, 0, 0, 0, 0, 0]; let cnt = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= cols || jj >= rows) continue;
      const kk = (jj * cols + ii) * 8; const wt = (di === 0 && dj === 0) ? 4 : (di === 0 || dj === 0) ? 2 : 1;
      for (let c = 0; c < 8; c++) acc[c] += w[kk + c] * wt;
      cnt += wt;
    }
    const k = (j * cols + i) * 4;
    for (let c = 0; c < 4; c++) { A[k + c] = acc[c] / cnt; B[k + c] = acc[c + 4] / cnt; }
  }
  // one side-by-side atlas (A | B) so the terrain fragment shader needs a single landcover sampler
  const W = cols * 2, AB = new Uint8Array(W * rows * 4);
  for (let j = 0; j < rows; j++) {
    AB.set(A.subarray(j * cols * 4, (j + 1) * cols * 4), j * W * 4);
    AB.set(B.subarray(j * cols * 4, (j + 1) * cols * 4), (j * W + cols) * 4);
  }
  const t = new THREE.DataTexture(AB, W, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true; sent(t);
  return { splatA: t, splatB: t };
}

// ---- chunk geometry -----------------------------------------------------------

function chunkGeometry(step) {
  const n = CHUNK / step; // cells per side
  const verts = (n + 1) * (n + 1) + 4 * (n + 1);
  const pos = new Float32Array(verts * 3);
  let v = 0;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    pos[v * 3] = i * step * 4; pos[v * 3 + 1] = 0; pos[v * 3 + 2] = j * step * 4; v++;
  }
  const idx = [];
  const id = (i, j) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1);
    // diagonal b-c (matches HeightField.sample); CCW from above (+y)
    idx.push(a, c, b, b, c, d);
  }
  // skirts: duplicate border vertices flagged y=-1
  const edges = [
    Array.from({ length: n + 1 }, (_, i) => id(i, 0)),
    Array.from({ length: n + 1 }, (_, j) => id(n, j)),
    Array.from({ length: n + 1 }, (_, i) => id(n - i, n)),
    Array.from({ length: n + 1 }, (_, j) => id(0, n - j)),
  ];
  for (const e of edges) {
    const base = v;
    for (const k of e) { pos[v * 3] = pos[k * 3]; pos[v * 3 + 1] = -1; pos[v * 3 + 2] = pos[k * 3 + 2]; v++; }
    for (let q = 0; q < n; q++) {
      const t0 = e[q], t1 = e[q + 1], s0 = base + q, s1 = base + q + 1;
      idx.push(t0, s0, t1, t1, s0, s1);
      idx.push(t0, t1, s0, t1, s1, s0); // both windings, cheap & robust
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}

// ---- material -----------------------------------------------------------------

const TERRAIN_VERT_PARS = /* glsl */`
uniform sampler2D uHeight;
uniform sampler2D uNormalTex;
uniform vec2 uGridOrigin;
uniform vec2 uGridSize;
uniform float uGridRes;
uniform float uSkirt;
attribute vec2 aAt;   // where this piece of land lies
float tH; vec3 tN; vec2 tLocal;
`;

const TERRAIN_FRAG_PARS = /* glsl */`
${GRID_GLSL}
uniform sampler2D uNormalTex;
uniform sampler2D uSplatA; // atlas: left half = weights A, right half = weights B
uniform sampler2D uNoise;
${GROUND_GLSL}
vec3 tAlb; float tRough, tHard = 0.0; vec3 tNw; float tAO; float hbSun; float tVeg; vec3 hbSunC = vec3(0.0);
vec3 lin(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
// voronoi: returns cell id in xy, edge distance (cell units) in z
vec3 voro(vec2 p) {
  vec2 ip = floor(p), fp = fract(p);
  float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = h22(ip + g) * 0.8 + 0.1;
    vec2 r = g + o - fp;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = ip + g; } else if (d < d2) { d2 = d; }
  }
  return vec3(id, (sqrt(d2) - sqrt(d1)) * 0.5);
}
float rows(vec2 xz, float ang, float period) {
  float d = dot(xz, vec2(cos(ang), sin(ang))) / period;
  float fw = fwidth(d);
  float r = 0.5 + 0.5 * sin(d * 6.2831853);
  return mix(r, 0.5, smoothstep(0.05, 0.22, fw));
}
void terrainSurface(vec3 w) {
  vec2 uv = gridUV(w.xz), gx = dFdx(w.xz), gy = dFdy(w.xz);
  float fw = length(gx) + length(gy), dist = distance(w, cameraPosition);   // fw: metres per pixel
  vec4 nt = texture2D(uNormalTex, uv);
  vec3 N = normalize(nt.xyz * 2.0 - 1.0);
  tAO = nt.a;
  // keep half a texel away from the seam between the two halves
  float hx = 0.5 / (uGridSize.x * 2.0);
  float ux = clamp(uv.x, hx * 2.0, 1.0 - hx * 2.0) * 0.5;
  vec4 sa = texture2D(uSplatA, vec2(ux, uv.y));        // farmland, wood, houses and gardens, hard ground
  vec4 sb = texture2D(uSplatA, vec2(ux + 0.5, uv.y));  // mown, scrub, water's edge, allotments
  vec4 n1 = texture2D(uNoise, w.xz / 260.0);
  vec4 n2 = texture2D(uNoise, w.xz / 41.0);
  vec4 n3 = texture2D(uNoise, w.xz / 7.3);
  vec4 n4 = texture2D(uNoise, w.xz / 1.7);
  // organic edges: push blended weights with noise
  float en = (n3.g - 0.5) * 0.35 + (n2.r - 0.5) * 0.2;
  sa = clamp(sa + en * sa * (1.0 - sa) * 2.0, 0.0, 1.0) * step(0.004, sa);
  sb = clamp(sb + en * sb * (1.0 - sb) * 2.0, 0.0, 1.0) * step(0.004, sb);
  float wg = clamp(1.0 - dot(sa, vec4(1.0)) - dot(sb, vec4(1.0)), 0.0, 1.0);
  float tot = max(wg + dot(sa, vec4(1.0)) + dot(sb, vec4(1.0)), 1e-3); wg /= tot; sa /= tot; sb /= tot;
  // the floor of a wood goes wherever trees stand close together, whatever the map calls the place (the same rule as in ground.js)
  // Under single trees old leaves lie in drifts, and at the foot of a big one hardly anything grows
  vec4 here = turfAt(w.xz); float hk = turfHere(w.xz);                  // what stands on it, near the camera
  { float crowd = texture2D(uShadowBake, uv).a * 3.0, k = smoothstep(1.25, 2.7, crowd + (n3.g - 0.5) * 0.9); k = max(k, max(smoothstep(0.21, 1.2, crowd + (n3.g - 0.5) * 0.6) * smoothstep(0.44, 0.60, n3.b * 0.35 + n4.g * 0.45 + n2.g * 0.20) * 0.85, hk * smoothstep(0.50, 0.12, here.w) * smoothstep(0.02, 0.25, here.x) * smoothstep(0.2, 0.6, crowd))) * (wg + sa.r + sb.r + sb.g); float left = 1.0 - k / max(wg + sa.r + sb.r + sb.g, 1e-3); wg *= left; sa.r *= left; sb.r *= left; sb.g *= left; sa.g += k; }

  // ---- grass of every kind, one colour rule (ground.js)
  float rough = (wg + sa.r) * meadow(w.xz, 0.56) + sb.r * meadow(w.xz, 0.605) + sb.g + sa.g * 0.5; rough = mix(rough, here.z, hk);
  vec2 slope; float hgt, ph = gFade(fw);
  vec3 grass = turfGround(w.xz, n1, n2, n3, n4, clamp(rough, 0.0, 1.0), clamp(sb.r + sa.b, 0.0, 1.0), gx, gy, slope, hgt);
  // fields: each its own green, some with the lines of the last cut
  if (sa.r > 0.01) {
    vec3 v = voro(w.xz / 165.0); float h = h12(v.xy), ang = h12(v.xy + 7.7) * 3.14159;
    vec3 c = grass * mix(vec3(0.86, 0.98, 0.86), vec3(1.26, 1.10, 1.05), h);
    if (h > 0.45) c *= 0.955 + 0.09 * smoothstep(-0.25, 0.25, sin(dot(w.xz, vec2(cos(ang), sin(ang))) * 0.70));
    grass = mix(grass, mix(grass * vec3(0.80, 0.88, 0.80), c, smoothstep(0.012, 0.035, v.z)), sa.r);
  }
  grass *= mix(1.0, 0.80 + 0.25 * n3.b, sb.g);
  float blades = bladeShade(here, hk, dist); grass *= 1.0 - blades;   // among standing blades the turf lies in their shade

  // ---- bare and hard ground
  // woodland floor: fallen leaves over dark soil, moss and ivy in patches
  vec3 leaf = G_LEAF * mix(vec3(0.72, 0.88, 1.12), vec3(1.02, 1.00, 1.10), n3.g), wood = leaf * (0.8 + 0.4 * n4.b);
  if (ph > 0.0 && sa.g > 0.01) { vec2 s; vec4 t = gPhoto2(w.xz, 3.0, 2.3, n4.g * 0.7 + n3.r * 0.3, gx, gy, s); wood = mix(wood, leaf * t.rgb / G_LEAF, ph); slope = mix(slope, s, sa.g * ph); }
  vec2 fs; float farM = gFar(w.xz, fw, gx, gy, fs); wood *= farM;
  wood = mix(wood, grass * vec3(0.72, 0.80, 0.70), smoothstep(0.40, 0.64, n3.b * 0.55 + n2.g * 0.45) * 0.80);
  wood = mix(wood, grass, hk * smoothstep(0.35, 0.90, here.w));
  // yards and car parks: mostly tarmac and concrete, now and then gravel, weeds only at the edges
  vec4 nY = texture2D(uNoise, w.xz / 140.0);
  vec3 tarmac = mix(lin(0.30, 0.30, 0.30), lin(0.33, 0.33, 0.32), nY.g) * (0.96 + 0.06 * n4.a);
  vec3 hard = mix(tarmac, lin(0.46, 0.45, 0.43) * (0.95 + 0.07 * n4.a), smoothstep(0.5, 0.7, nY.r) * 0.35);
  hard = mix(hard, lin(0.44, 0.42, 0.38) * (0.92 + 0.1 * n4.a), smoothstep(0.72, 0.85, nY.b) * 0.35);
  float green = smoothstep(0.38, 0.3, nY.r) * 0.9;                      // amenity grass between them (large patches)
  green = max(green, (1.0 - smoothstep(0.55, 0.85, sa.a)) * smoothstep(0.45, 0.65, n2.b) * 0.7);
  hard = mix(hard, grass, green);
  // earth: riverside, allotment beds, steep banks
  vec3 earth = lin(0.27, 0.225, 0.165) * (0.75 + 0.4 * n3.r); if (ph > 0.0) { vec2 s; vec4 t = gPhoto(w.xz, 0.0, 1.3, gx, gy, s); earth *= mix(vec3(1.0), t.rgb / G_MUD, ph); }
  earth *= farM;
  vec2 plot = floor(w.xz / vec2(6.0, 11.0)); float pl = h12(plot);
  vec3 allot = pl < 0.5 ? earth * (0.8 + 0.3 * rows(w.xz, 0.0, 0.6)) : mix(grass, lin(0.28, 0.34, 0.14), pl * 0.5);

  float gw = wg + sa.r + sa.b + sb.r + sb.g;
  vec3 alb = grass * gw + wood * sa.g + hard * sa.a + earth * sb.b + allot * sb.a;
  float veg = gw + sa.g * mix(0.25, 1.0, hk * smoothstep(0.35, 0.90, here.w)) + sa.a * green + sb.a * 0.5;
  float rgh = mix(0.92, 0.80, sa.a * (1.0 - green));
  // trodden edge along paths and roads: soil shows between thinner grass
  { float e = hk * (1.0 - smoothstep(0.01, 0.20, here.x + (n4.r - 0.5) * 0.34)) * step(-0.9, here.x) * veg; alb = mix(alb, earth * 1.05, e * 0.65); veg *= 1.0 - 0.65 * e; }
  { float tar = tarHere(here, hk); if (tar > 0.003) { vec2 s; float r; vec4 hq = here; hq.y = laidCode(w.xz, here.y); vec3 c = hardHere(hq, w.xz, n4, n3, ph, gx, gy, s, r);
    // a row of edging stones where it meets the grass, with a dark joint behind it
    float ew = fw * 0.7 + 0.004, near1 = 1.0 - smoothstep(0.03, 0.12, fw), ed = (1.0 - smoothstep(0.045 - ew, 0.045 + ew, abs(here.x + 0.045))) * near1, jt = (1.0 - smoothstep(0.010, 0.010 + ew, abs(here.x + 0.098))) * near1; c = mix(c, c * 0.45, jt * 0.8); c = mix(c, vec3(0.205, 0.196, 0.172) * (0.72 + 0.34 * n4.a + 0.22 * n3.g), ed); s *= 1.0 - ed; tar = max(tar, ed * hk * smoothstep(0.10, 0.32, here.z)); alb = mix(alb, c, tar); tHard = tar; veg *= 1.0 - tar; rgh = mix(rgh, r, tar); slope = mix(slope, s, tar); } }
  float steep = smoothstep(0.86, 0.70, N.y); alb = mix(alb, earth * 0.85, steep * 0.5); veg *= 1.0 - 0.5 * steep;   // banks: mostly grown over, earth only in patches

  tNw = normalize(N + vec3(slope.x, 0.0, slope.y) * (1.0 - blades));
  tAlb = alb; tRough = rgh; tVeg = clamp(veg, 0.0, 1.0);
  hbSun = bakedSun(w);
}
`;

export function createTerrain(hf, textures) {
  const { heightTex, normalTex, splatA, splatB } = textures;
  U.uGridOrigin.value.set(hf.x0, hf.z0);
  U.uGridSize.value.set(hf.cols, hf.rows);
  U.uGridRes.value = hf.res;
  const uniforms = {
    uHeight: { value: heightTex }, uNormalTex: { value: normalTex },
    uSplatA: { value: splatA }, uSkirt: { value: 6 }, ...GROUND,
  };
  GROUND.uLandN.value = normalTex;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.9 });
  const lightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
    'getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;')
    .replace(/(getSunShadow\([^;]*;\s*#endif)/, '$1\n hbSunC += directLight.color;');   // sunlight that gets here, for the grass
  patchMaterial(mat, {
    key: 'terrain', uniforms: { ...uniforms, ...LAND }, lite: TERRAIN_LITE,
    vertexPars: TERRAIN_VERT_PARS, fragmentPars: TERRAIN_FRAG_PARS + WET_GLSL, // WEATHER: wet GLSL appended
    vertex: {
      beginnormal_vertex: /* glsl */`
        vec2 tg = clamp((position.xz + aAt - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.0);
        ivec2 tgi = ivec2(tg + 0.5);
        tH = texelFetch(uHeight, tgi, 0).r;
        tN = normalize(texelFetch(uNormalTex, tgi, 0).xyz * 2.0 - 1.0);
        tLocal = vec2(tgi) * uGridRes + uGridOrigin;
        vec3 objectNormal = tN;`,
      begin_vertex: /* glsl */`vec3 transformed = vec3(tLocal.x, tH + position.y * uSkirt, tLocal.y);`,
    },
    fragment: {
      // WEATHER: wet ground (darker, sheen); puddles only on hard/paved ground (low base roughness)
      map_fragment: 'terrainSurface(vAerialWorld); float hbDummy = 0.0; hbApplyWet(vAerialWorld, tAlb, tRough, hbDummy, 0.0, 0.65, max(tHard, 0.12 * smoothstep(0.90, 0.82, tRough))); hbWetAmt *= tHard; diffuseColor.rgb = tAlb;',
      emissivemap_fragment: '$\n totalEmissiveRadiance += hbWetRefl(vAerialWorld, tNw);',
      dithering_fragment: '$\n if (hbFilm > 0.0) gl_FragColor.a = 1.0 - 0.45 * hbFilm;',   // (render/wet.js)
      roughnessmap_fragment: 'float roughnessFactor = tRough;',
      normal_fragment_begin: `$
        normal = normalize((viewMatrix * vec4(tNw, 0.0)).xyz); nonPerturbedNormal = normal;`,
      lights_fragment_begin: lightsBegin,
      // Grass is not a flat matt sheet: its blades stand up, shine through against the light and have no gloss of their own.
      // (the standard material's grazing highlight would turn whole fields near-white when you ride towards a low sun)
      aomap_fragment: `{ vec3 rd = normalize(vAerialWorld - cameraPosition);
          reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, hbSunC * RECIPROCAL_PI * grassFar(tAlb, tNw, rd, uSunDir), tVeg); }
        reflectedLight.indirectDiffuse *= tAO * mix(1.15, 1.45, tVeg);   // in the shade light bounces about between blades and leaves
        reflectedLight.indirectSpecular *= tAO;
        { float matt = max(tVeg, smoothstep(0.82, 0.91, tRough)); reflectedLight.directSpecular = min(reflectedLight.directSpecular * (1.0 - uGrey) * (1.0 - 0.92 * matt), vec3(5.0)); reflectedLight.indirectSpecular *= 1.0 - 0.7 * matt; }`,
    },
  });

  const lodSteps = [1, 2, 4, 8, 16];
  const group = new THREE.Group();
  group.name = 'terrain';
  const nx = Math.ceil((hf.cols - 1) / CHUNK), nz = Math.ceil((hf.rows - 1) / CHUNK);
  const chunks = [];
  for (let cz = 0; cz < nz; cz++) for (let cx = 0; cx < nx; cx++) {
    const i0 = cx * CHUNK, j0 = cz * CHUNK;
    let mn = Infinity, mx = -Infinity;
    for (let j = j0; j <= Math.min(j0 + CHUNK, hf.rows - 1); j++) for (let i = i0; i <= Math.min(i0 + CHUNK, hf.cols - 1); i++) {
      const h = hf.h[j * hf.cols + i]; if (h < mn) mn = h; if (h > mx) mx = h;
    }
    const x = hf.x0 + i0 * hf.res, z = hf.z0 + j0 * hf.res;
    chunks.push({ x, z, d: 0, box: new THREE.Box3(new THREE.Vector3(x, mn - 6, z), new THREE.Vector3(Math.min(x + CHUNK * hf.res, hf.x0 + hf.width), mx, Math.min(z + CHUNK * hf.res, hf.z0 + hf.depth))) });
  }
  // all pieces of the same fineness are drawn with one call: aAt says where each of them lies
  const levels = lodSteps.map((step) => {
    const plain = chunkGeometry(step), g = new THREE.InstancedBufferGeometry(); g.index = plain.index; g.setAttribute('position', plain.attributes.position); g.boundingSphere = plain.boundingSphere;
    const at = new THREE.InstancedBufferAttribute(new Float32Array(chunks.length * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', at); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; group.add(m); return { m, g, at, list: [] };
  });

  const frustum = new THREE.Frustum();
  const pm = new THREE.Matrix4();
  let lodDist = [260, 650, 1400, 2800];
  return {
    group, material: mat, chunks, paintLand(renderer) { LAND.uLand.value = landPicture(renderer, mat, uniforms, TERRAIN_FRAG_PARS); },   // (for the light way of drawing)
    setLodScale(s) { lodDist = [260 * s, 650 * s, 1400 * s, 2800 * s]; },
    update(camera) {
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pm);
      const p = camera.position; for (const L of levels) L.list.length = 0;
      for (const c of chunks) {
        if (!frustum.intersectsBox(c.box)) continue;
        c.d = c.box.distanceToPoint(p); let l = 0; while (l < 4 && c.d > lodDist[l]) l++; levels[l].list.push(c);
      }
      for (const { m, g, at, list } of levels) {
        const n = list.length; m.visible = n > 0; if (!n) continue; if (n > 1) list.sort((a, b) => a.d - b.d);   // (what is close by first: it hides the rest)
        const A = at.array; let same = g.instanceCount === n; for (let i = 0; i < n; i++) { const c = list[i]; if (A[i * 2] !== c.x || A[i * 2 + 1] !== c.z) { same = false; A[i * 2] = c.x; A[i * 2 + 1] = c.z; } }
        if (!same) { g.instanceCount = n; at.clearUpdateRanges(); at.addUpdateRange(0, n * 2); at.needsUpdate = true; }
      }
    },
  };
}
