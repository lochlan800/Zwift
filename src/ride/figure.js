// The rider's body, clothes, helmet, glasses, shoes, pedals and cranks: one skinned mesh with painted pictures, read from rider.bin.
// Built by tools/rider from a body of the Microsoft Rocketbox avatar library (Copyright (c) 2020 Microsoft, MIT licence, docs/third-party.md);
// the kit, helmet, glasses and shoes are our own designs.
import * as THREE from 'three';
import { patchMaterial } from '../world/shared.js';
import { sent } from '../render/diet.js';
import { readPack, cols16, cols8, dirTo, unpackLists } from '../people/pack.js';
import { straightLegs } from './legshape.js';

// size of the colour picture and of the picture with surface direction, openness and roughness; bumps drawn or not
const PIC = { high: { col: [1536, 2304], det: [1024, 1536], bumps: true, aniso: 8 }, medium: { col: [1024, 1536], det: [768, 1152], bumps: true, aniso: 4 }, low: { col: [768, 1152], det: [384, 576], bumps: false, aniso: 2 } };
export const MUSCLES = 7;                    // bulges: calves, front and back of the thighs (right, left each), then breathing

async function pixels(b, w, h) {
  const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' })), cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); if (bmp.close) bmp.close(); return g.getImageData(0, 0, w, h).data;
}

// Cranks, chainrings and bolts were made in bare grey metal. A race bike has them in black; only the teeth of the big ring, where the chain has worn it off, shine.
// Gives the shade (as it is stored: the root of it), or nothing for metal elsewhere. y, z: at rest, with the cranks' axle where rig.json has it (bb)
const ringTone = (y, z) => { const r = Math.hypot(y - 0.27, z + 0.09); return r > 0.115 ? 0 : r > 0.0985 ? 148 : r > 0.092 ? 58 : 44; };

/** -> { geometry, material, pics (its two pictures, wide: how many dots across), stats, addMuscles(Bm, B, dims) } for this quality tier */
export async function loadFigure(bytes, tier, renderer) {
  const pk = readPack(bytes, 'RDR1'), at = (k) => pk.cut(pk.blobs[k]), Q = PIC[tier] || PIC.medium, lod = Math.max(0, pk.lods.findIndex((l) => l[0] === tier)), nAll = pk.nv, n = pk.upto[pk.lods.length - 1 - lod], [QP, QU, QN, QW] = pk.q;
  // points: the simpler versions use only the first ones
  const P = cols16(at('pos'), nAll, 3), T = cols16(at('uv'), nAll, 2), O = cols8(at('nor'), nAll, 2), BI = cols8(at('bi'), nAll, 4), W3 = cols8(at('bw'), nAll, 3), code = cols8(at('code'), nAll, 1), ao = cols8(at('ao'), nAll, 1);
  const position = new Float32Array(n * 3), normal = new Int8Array(n * 4), uv = new Uint16Array(n * 2), bw = new Uint8Array(n * 4), tint = new Uint8Array(n * 4), mat = new Uint8Array(n * 4), k = pk.span / QP, s8 = (v) => (v > 127 ? v - 256 : v);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) position[i * 3 + a] = pk.lo[a] + P[i * 3 + a] * k;
    dirTo(normal, i * 4, s8(O[i * 2]) / QN, s8(O[i * 2 + 1]) / QN); uv[i * 2] = Math.round(T[i * 2] / QU * 65535); uv[i * 2 + 1] = Math.round(T[i * 2 + 1] / QU * 65535);
    let rest = QW; for (let a = 0; a < 3; a++) { bw[i * 4 + a + 1] = W3[i * 3 + a]; rest -= W3[i * 3 + a]; } bw[i * 4] = Math.max(0, rest);
    const c = code[i], p = c > 2 ? pk.plain[c - 3] : null;                // painted (0 skin, 1 cloth, 2 glossy) or a plain colour; the last number: openness of a plain part, strength of the bumps on a painted one
    for (let a = 0; a < 3; a++) tint[i * 4 + a] = p ? Math.round(Math.sqrt(p[a]) * 255) : 255; tint[i * 4 + 3] = p ? ao[i] : 255; mat[i * 4] = p ? p[4] : c; mat[i * 4 + 1] = p ? 1 : 0; mat[i * 4 + 2] = p ? Math.round(p[3] * 255) : 0;
    const m = p && p[4] === 3 ? ringTone(position[i * 3 + 1], position[i * 3 + 2]) : null; if (m) for (let a = 0; a < 3; a++) tint[i * 4 + a] = m;
  }
  const lists = unpackLists(at('ix'), pk.nc, pk.lods.map((l) => l[1] / 3)), from = pk.lods.slice(0, lod).reduce((s, l) => s + l[1], 0);
  const geometry = new THREE.BufferGeometry(), A = (a, s, u) => new THREE.BufferAttribute(a, s, u);
  geometry.setAttribute('position', A(position, 3)); geometry.setAttribute('normal', A(normal, 4, true)); geometry.setAttribute('uv', A(uv, 2, true)); geometry.setAttribute('skinIndex', A(BI.slice(0, n * 4), 4)); geometry.setAttribute('skinWeight', A(bw, 4, true));
  geometry.setAttribute('aTint', A(tint, 4, true)); geometry.setAttribute('aMat', A(mat, 4)); geometry.setIndex(A(lists.slice(from, from + pk.lods[lod][1]), 1));

  // pictures
  const [cw, ch] = Q.col, [dw, dh] = Q.det, [c, x, y, o, r] = await Promise.all([pixels(at('pic_col'), cw, ch), pixels(at('pic_dx'), dw, dh), pixels(at('pic_dy'), dw, dh), pixels(at('pic_ao'), dw, dh), pixels(at('pic_ro'), dw, dh)]);
  const det = new Uint8Array(dw * dh * 4); for (let i = 0; i < det.length; i += 4) { det[i] = x[i]; det[i + 1] = y[i]; det[i + 2] = o[i]; det[i + 3] = r[i]; }
  const tex = (d, w, h, srgb) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Q.aniso; t.needsUpdate = true; return sent(t, renderer); };
  const pics = { uCol: { value: tex(new Uint8Array(c.buffer), cw, ch, true) }, uDet: { value: tex(det, dw, dh, false) } }, material = figureMaterial(pics, Q.bumps);
  return { geometry, material, pics, wide: cw, stats: { tris: pk.lods[lod][1] / 3, points: n }, addMuscles: (Bm, B, dims) => addMuscles(geometry, Bm, B, dims), lens: lensAt(position, mat, n) };
}

// where the middle of the glasses is, for the first-person view
function lensAt(P, mat, n) { const s = [0, 0, 0]; let c = 0; for (let i = 0; i < n; i++) if (mat[i * 4] === 4) { c++; for (let a = 0; a < 3; a++) s[a] += P[i * 3 + a]; } return new THREE.Vector3(...s.map((v) => v / Math.max(1, c))); }

// The bumps are painted for the resting position. In the crook of the knee the skin folds and stretches with every turn of the pedals, and bumps from
// another position show up there as sharp corners: they fade out towards the crease.
function calmCrook(geo, Bm, B) {
  const P = geo.attributes.position, K = geo.attributes.aMat.array, T = geo.attributes.aTint, v = new THREE.Vector3(), inv = B.SH.map((b) => Bm[b].clone().invert());
  for (let i = 0; i < P.count; i++) if (K[i * 4] === 0 && K[i * 4 + 1] === 0) for (const m of inv) {
    v.fromBufferAttribute(P, i).applyMatrix4(m); if (Math.abs(v.x) > 0.09) continue;                    // the shin's own directions: y down the bone from the knee, z forward
    T.array[i * 4 + 3] = Math.min(T.array[i * 4 + 3], Math.round(255 * THREE.MathUtils.smoothstep(Math.hypot(v.y - 0.02, v.z + 0.05), 0.065, 0.13)));
  }
  T.needsUpdate = true;
}

// The hips do not move at all (asked for): what rests on the saddle hangs on the pelvis alone, and only from the crease down, 4 to 15 cm along the
// thigh, does the cloth go with the leg. Left as the library has it, every stroke tugged the shorts by a centimetre, up to the small of the back.
export function stillSeat(geo, Bm, B) {
  const P = geo.attributes.position, BI = geo.attributes.skinIndex.array, BW = geo.attributes.skinWeight.array, v = new THREE.Vector3(), inv = B.TH.map((b) => Bm[b].clone().invert());
  for (let i = 0; i < P.count; i++) {
    const four = [0, 1, 2, 3].map((a) => i * 4 + a);
    for (const a of four) for (let s = 0; s < 2; s++) {
      if (BI[a] !== B.TH[s] || !BW[a]) continue;
      const goes = Math.round(BW[a] * THREE.MathUtils.smoothstep(v.fromBufferAttribute(P, i).applyMatrix4(inv[s]).y, 0.04, 0.15)), stays = BW[a] - goes; if (!stays) continue;
      const to = four.find((c) => BI[c] === B.SPINE) ?? four.find((c) => !BW[c]) ?? (goes ? -1 : a); if (to < 0) continue;
      BW[a] = goes; BI[to] = B.SPINE; BW[to] += stays;
    }
  }
}

// muscles that swell a few millimetres as the legs push, and a chest that breathes: offsets along the surface direction, worked out from where a point lies on its limb
function addMuscles(geo, Bm, B, { thigh, shin }) {
  if (geo.morphAttributes.position) return; straightLegs(geo, Bm, B, { thigh }); calmCrook(geo, Bm, B); stillSeat(geo, Bm, B); const P = geo.attributes.position, N = geo.attributes.normal, n = P.count, D = Array.from({ length: MUSCLES }, () => new Float32Array(n * 3)), inv = Bm.map((m) => m.clone().invert()), v = new THREE.Vector3(), q = new THREE.Vector3(), bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2)), BI = geo.attributes.skinIndex.array, BW = geo.attributes.skinWeight.array;
  const share = (i, b) => { let s = 0; for (let a = 0; a < 4; a++) if (BI[i * 4 + a] === b) s += BW[i * 4 + a] / 255; return s; };
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i); const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), push = (m, a) => { if (Math.abs(a) < 2e-5) return; const o = i * 3; D[m][o] = nx * a; D[m][o + 1] = ny * a; D[m][o + 2] = nz * a; };
    for (let s = 0; s < 2; s++) {
      const ws = share(i, B.SH[s]), wt = share(i, B.TH[s]);
      if (ws > 0.02) { q.copy(v).applyMatrix4(inv[B.SH[s]]); push(s, ws * 0.0045 * bell(q.y / shin, 0.27, 0.15) * THREE.MathUtils.smoothstep(-q.z, -0.01, 0.045)); }
      if (wt > 0.02) { q.copy(v).applyMatrix4(inv[B.TH[s]]); const t = q.y / thigh; push(2 + s, wt * 0.0055 * bell(t, 0.62, 0.22) * THREE.MathUtils.smoothstep(q.z, -0.01, 0.055)); push(4 + s, wt * 0.0045 * bell(t, 0.58, 0.20) * THREE.MathUtils.smoothstep(-q.z, 0.0, 0.055)); }
    }
    const wc = share(i, B.SPINE) + share(i, B.CHEST); if (wc > 0.3) { q.copy(v).applyMatrix4(inv[B.SPINE]); push(6, wc * 0.0045 * bell(q.y, 0.25, 0.16) * THREE.MathUtils.smoothstep(q.z, -0.06, 0.09)); }
  }
  geo.morphTargetsRelative = true; geo.morphAttributes.position = D.map((d) => new THREE.BufferAttribute(d, 3));
}

function figureMaterial(uniforms, bumps) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  if (bumps) m.defines = { ...m.defines, RD_BUMPS: 1 };
  return patchMaterial(m, { key: 'riderFigure' + (bumps ? 'B' : ''), uniforms, ...figureHooks('diffuseColor.rgb = plain ? vTint.rgb * vTint.rgb : texture(uCol, vRUv, uFine.y).rgb;') });
}
/** a thin bright edge of sunlight round a rider when the sun stands behind them (uEdge: how strong). only: what of it takes part. Written once for the full way of drawing (after the lights) and once for the light way (before them) */
const edgeSum = (n, back, d) => `uEdge * ${n} * ${n} * ${n} * smoothstep(-0.15, 0.75, ${back}) * smoothstep(0.02, 0.38, ${d})`;
export const EDGE = (only = '') => /* glsl */`
        #if NUM_SUN_LIGHTS > 0
        if (uEdge > 0.001${only}) { vec3 eV = normalize(vViewPosition), eL = directLight.direction; float eN = 1.0 - clamp(dot(normal, eV), 0.0, 1.0);
          reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * (0.80 * diffuseColor.rgb + 0.22) * (${edgeSum('eN', '-dot(eV, eL)', 'dot(normal, eL)')}); }
        #endif`;
export const EDGE_LITE = (only = '') => /* glsl */`
        if (uEdge > 0.001${only}) { vec3 eW = normalize((vec4(normal, 0.0) * viewMatrix).xyz), eR = normalize(vAerialWorld - cameraPosition); float eN = 1.0 - clamp(-dot(eR, eW), 0.0, 1.0);
          totalEmissiveRadiance += uLSun * ltSunAt(vLb.x, vLb.y) * (0.80 * diffuseColor.rgb + 0.22) * (${edgeSum('eN', 'dot(eR, uSunDir)', 'dot(eW, uSunDir)')}); }`;
/** how skin, cloth, helmet and glasses take the light (hooks for patchMaterial). colour: what gives a dot its colour: the other riders (fieldview.js) wear kits of their own */
export const figureHooks = (colour) => ({
    vertexPars: 'attribute vec4 aTint; attribute vec4 aMat; varying vec2 vRUv; varying vec4 vTint; flat varying vec3 vKind;',
    vertex: { begin_vertex: '$\n vRUv = uv; vTint = aTint; vKind = aMat.xyz;' },
    fragmentPars: /* glsl */`
      uniform sampler2D uCol; uniform sampler2D uDet; uniform float uWet, uEdge;
      varying vec2 vRUv; varying vec4 vTint; flat varying vec3 vKind;
      int rdK; bool rdIn; float rdAo, rdRough; vec4 rdD;`,
    fragment: {
      map_fragment: /* glsl */`
        {
          // 0 skin, 1 cloth, 2 glossy, 3 metal, 4 mirror lens
          bool plain = vKind.y > 0.5; rdK = int(vKind.x + 0.5); rdD = texture(uDet, vRUv, uFine.y);
          ${colour} rdAo = plain ? vTint.a : rdD.z; rdRough = plain ? vKind.z / 255.0 : rdD.w;
          rdIn = !gl_FrontFacing && rdK != 0;                                                                                // skin is never seen from inside: where a bent knee folds it over, it is still skin
          if (rdIn) { if (rdK == 4) rdK = 2; diffuseColor.rgb *= 0.30; rdAo *= 0.35; rdRough = 0.9; }                                   // looking into a sleeve, a collar or the helmet
          if (rdK == 0) diffuseColor.rgb *= vec3(0.76, 0.65, 0.74);                                                          // the photographs are taken bright: in full sun the skin went cream
          if (rdK == 1) { diffuseColor.rgb *= 1.0 - 0.30 * uWet; rdRough = mix(rdRough, 0.42, 0.55 * uWet); } else if (rdK == 0) rdRough = mix(rdRough, 0.30, 0.7 * uWet);
        }`,
      opaque_fragment: '$\n gl_FragColor.a = 0.6;   // as the crowd: mostly its own painted shading, little of the grainy contact shading',
      roughnessmap_fragment: 'float roughnessFactor = rdRough;',
      lights_physical_fragment: '$\n if (rdK == 1) material.specularF90 = 0.25; if (rdIn) { material.specularColor *= 0.3; material.specularF90 = 0.0; }',       // cloth has no glassy edge
      metalnessmap_fragment: 'float metalnessFactor = rdK == 3 ? 0.85 : rdK == 4 ? 0.85 : 0.0;',
      normal_fragment_maps: /* glsl */`
        if (!gl_FrontFacing && !rdIn) normal = -normal;
        #ifdef RD_BUMPS
        if (vKind.y < 0.5) {
          vec3 q0 = dFdx(vViewPosition), q1 = dFdy(vViewPosition); vec2 st0 = dFdx(vRUv), st1 = dFdy(vRUv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0), tT = q1p * st0.x + q0p * st1.x, tB = q1p * st0.y + q0p * st1.y;
          vec2 nm = (rdD.xy * 2.0 - 1.0) * vTint.a; if (dot(nm, nm) < 0.0002 || (!gl_FrontFacing && !rdIn)) nm = vec2(0.0);
          float lb = dot(tB, tB); if (lb > 0.0) {                                                                             // the same two directions the picture was made with: along u, and square to it
            tB *= inversesqrt(lb); tT -= tB * dot(tT, tB); float lt = dot(tT, tT);
            if (lt > 0.0) normal = normalize(normal * sqrt(max(0.05, 1.0 - dot(nm, nm))) + (tT * (nm.x * inversesqrt(lt)) + tB * nm.y) * faceDirection);
          }
        }
        #endif
        { vec3 vn = normalize(vViewPosition); float a = dot(normal, vn); if (a < 0.05) normal = normalize(normal + vn * (0.05 - a)); }                      // a fold seen from outside never faces away`,
      aomap_fragment: /* glsl */`
        {
          vec3 vd = normalize(vViewPosition); float nv = clamp(dot(normal, vd), 0.0, 1.0);
          if (rdK == 4) {                                                                                                    // mirrored lens: sky, horizon and ground in a coloured coating
            vec3 rw = normalize((vec4(reflect(-vd, normal), 0.0) * viewMatrix).xyz); float fres = pow(1.0 - nv, 3.0);
            vec3 env = mix(vec3(0.16, 0.15, 0.13), vec3(0.95, 0.9, 0.82), smoothstep(-0.08, 0.02, rw.y)); env = mix(env, vec3(0.45, 0.66, 0.98), smoothstep(0.05, 0.6, rw.y));
            vec3 irid = 0.55 + 0.45 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + 1.6 * nv + 0.6 * rw.y)); reflectedLight.indirectSpecular += env * mix(vec3(0.25, 0.42, 1.0), irid, 0.55) * (0.55 + 0.45 * fres); reflectedLight.directDiffuse *= 0.3;
          }
          if (rdK == 1) reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * (0.35 * diffuseColor.rgb + 0.03) * pow(1.0 - nv, 3.0);   // knitted cloth catches light at its edge
          if (rdK == 0) {
            float up = 0.5 + 0.5 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
            reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(vec3(0.15, 0.09, 0.07), vec3(0.10, 0.10, 0.11), up) * 0.8;                 // light that travels through skin
            #if NUM_DIR_LIGHTS > 0
              float nl = dot(normal, directionalLights[0].direction), wrap = max(0.0, (nl + 0.4) / 1.4) - max(nl, 0.0);
              reflectedLight.directDiffuse += wrap * directionalLights[0].color * RECIPROCAL_PI * diffuseColor.rgb * vec3(0.55, 0.16, 0.10) * rdAo;
            #endif
          }
          reflectedLight.indirectDiffuse *= rdAo; reflectedLight.directDiffuse *= mix(1.0, rdAo, 0.25);
          reflectedLight.indirectSpecular *= clamp(pow(nv + rdAo, exp2(-16.0 * roughnessFactor - 1.0)) - 1.0 + rdAo, 0.0, 1.0);
        }` + EDGE(' && rdK < 3 && !rdIn'),
    },
    lite: { finish: EDGE_LITE(' && rdK < 3 && !rdIn') },
});
