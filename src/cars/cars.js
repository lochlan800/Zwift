import '../render/sunshade.js';
import { sent } from '../render/diet.js';
import * as THREE from 'three';
import { patchMaterial, OCC_GLSL } from '../world/shared.js';
import { depthMaterialFor, setPose } from '../world/lifeutil.js';
import { MOVERS, movedMaterial } from '../render/temporal.js';
import { mulberry32 } from '../world/heightfield.js';
import { readCars } from './read.js';
import streetUrl from './street.webp';
import { shades } from '../render/shades.js';
import { turned } from '../render/corner.js';

// Every vehicle in the game, parked or moving. The shapes come from cars.bin (read.js); each has three versions: near (full bodywork, seats, see-through
// glass), middle and far. One draw per shape and version. Traffic hands over its vehicles every frame (put), parked ones are left once (park).
// Vehicles: CARLA simulator, CC-BY 4.0, changed for this game (docs/third-party.md).

export const FLAG = { BRAKE: 1, LEFT: 2, RIGHT: 4, LIGHTS: 8, GHOST: 16, RUN: 32 };

// ---------------------------------------------------------------- paint
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const deck = (l) => { const o = []; for (const [h, n, m = 0] of l) for (let i = 0; i < n; i++) o.push([...lin(h), m]); return o; };
// what is on British roads: grey, black, white, blue, then red, silver, green and a few bright ones (third number: how metallic)
const PAINT = deck([['#565a60', 5, 0.55], ['#3c4046', 4, 0.5], ['#7d8288', 3, 0.6], ['#0d0f12', 5, 0.35], ['#15181d', 4, 0.45], ['#e6e8e8', 6], ['#dfe0dc', 2], ['#1d3a6e', 4, 0.5], ['#12233f', 3, 0.45], ['#3b6ea8', 2, 0.45], ['#8a1319', 3, 0.15], ['#6d0f18', 2, 0.45], ['#b7babd', 4, 0.65],
  ['#23382c', 2, 0.4], ['#6b7a63', 1, 0.3], ['#c0561c', 1, 0.35], ['#a99f8c', 2, 0.5], ['#5b1f33', 1, 0.45]]);
const VAN = deck([['#e9eaea', 8], ['#d9dbdc', 2], ['#8f9499', 2, 0.55], ['#1b2f5a', 1, 0.2], ['#33373c', 1, 0.45]]);
const CREAM = [...lin('#ece6d2'), 0], WHITE = [...lin('#eceded'), 0], BLACK = [...lin('#0c0d0f'), 0.2];
const CAMPER = deck([['#5f9aa6', 3], ['#c4602a', 2], ['#7f9b78', 2], ['#a32a24', 2], ['#3f6d93', 1]]);
const BUS = [...lin('#0f6b5c'), 0.1], BUS_TOP = [...lin('#e9e4d2'), 0];

/** picks a vehicle and its paint: { type, c, c2, seed } */
export function pickCar(types, r, use = 'parked') {
  const at = (n) => types.findIndex((t) => t.name === n), mix = use === 'bus' ? [['bus', 1]] : [['micra', 14], ['c3', 14], ['leon', 17], ['mini', 11], ['tesla', 7], ['etron', 13], ['merc', 13], ['patrol', 5], ['van', use === 'moving' ? 12 : 7], ['t2', use === 'moving' ? 2 : 1]];
  let q = r() * mix.reduce((a, m) => a + m[1], 0), name = mix[0][0]; for (const [n, w] of mix) { q -= w; if (q <= 0) { name = n; break; } }
  const from = name === 'van' ? VAN : name === 't2' ? CAMPER : PAINT, c = name === 'bus' ? BUS : from[Math.floor(r() * from.length)], u = r();
  const c2 = name === 'bus' ? BUS_TOP : name === 't2' ? CREAM : name === 'mini' ? (u < 0.4 ? WHITE : u < 0.75 ? BLACK : c) : c;
  return { type: at(name), c, c2, seed: Math.floor(r() * 256) };
}

// ---------------------------------------------------------------- number plates: made up; the letter Q is never used in the last group, so none of them can belong to a real car
function plateSheet(px) {
  const cv = document.createElement('canvas'); cv.width = px; cv.height = px; const g = cv.getContext('2d'), r = mulberry32(77), W = px / 2, H = px / 8, pick = (s) => s[Math.floor(r() * s.length)]; g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
  g.fillStyle = '#0a0a0a'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '700 200px "Arial Narrow", Arial, Helvetica, sans-serif'; const cap = 143;                                          // height of a capital in that size
  for (let i = 0; i < 16; i++) {
    const s = 'Y' + pick('ABCDEFGHJKLMNPRSTUVWX') + pick(['12', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '63', '64', '65', '66', '67', '68', '69', '70', '71', '72', '73', '74']) + (() => { const a = ['Q', pick('BCDFGHJKLMNPRSTVWXYZ'), pick('BCDFGHJKLMNPRSTVWXYZ')]; const k = Math.floor(r() * 3); [a[0], a[k]] = [a[k], a[0]]; return a.join(''); })();
    const k = W / 520, x0 = (i & 1) * W, y0 = (i >> 1) * H; let x = 41;                                                      // sizes in millimetres, as the law has them: letters 79 high, 50 wide, 11 between, 33 between the groups
    for (let c = 0; c < 7; c++) { const w = g.measureText(s[c]).width, narrow = s[c] === '1'; g.save(); g.translate(x0 + (x + 25) * k, y0 + H * 0.5 + 39.5 * H / 111); g.scale((narrow ? 30 : 50) / w * k, 79 / cap * H / 111); g.fillText(s[c], 0, 0); g.restore(); x += 50 + (c === 3 ? 33 : 11); }
  }
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.flipY = false; return sent(t);
}

// ---------------------------------------------------------------- shader pieces
const V_PARS = /* glsl */`
attribute vec4 aC;       // colour (square root) and roughness
attribute vec4 aD;       // kind, openness to the sky, metal, wheel (1 front right, 2 front left, 3 back right, 4 back left), 5 / 6 a man / a woman at the wheel
attribute vec4 aI;       // wheel turn, steering, lights (FLAG), number + how far it has come (part of a STREET)
attribute vec4 aCol;     // paint and how metallic it is
attribute vec4 aCol2;    // second colour (roof)
attribute vec4 aW;       // wheels: half track, z front, z rear, radius
vec3 onWheel(vec3 p, bool place) {
  float w = aD.w; if (w < 0.5) return p;
  if (w > 4.5) return mod(floor(aI.z / 32.0), 2.0) > 0.5 && abs(mod(floor(aI.w), 2.0) - (w - 5.0)) < 0.5 ? p : place ? vec3(0.0, 0.5, 0.0) : p;                          // nobody sits in a parked car
  bool front = w < 2.5; float side = mod(w, 2.0) < 0.5 ? 1.0 : -1.0, c = cos(aI.x), s = sin(aI.x); p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z);
  if (front) { c = cos(aI.y); s = sin(aI.y); p.xz = vec2(c * p.x + s * p.z, c * p.z - s * p.x); }
  return place ? p + vec3(side * aW.x, aW.w, front ? aW.y : aW.z) : p;
}
`;
const V_LOOK = /* glsl */`
flat varying vec4 vK;    // kind, see-through, number, radius of the wheel (0 = not on a wheel)
varying vec4 vC;         // colour, roughness
varying vec4 vO;         // where on the car (metres), openness
varying vec4 vE;         // light it gives off, metal
flat varying vec4 vF;    // the way it faces (x, z), where it is along the street (metres)
`;
const V_BEGIN = /* glsl */`
vec3 transformed = onWheel(position, true);
{
  float kd = aD.x, f = aI.z + 0.5, brake = mod(floor(f), 2.0), fl = mod(floor(f / 2.0), 2.0), fr = mod(floor(f / 4.0), 2.0), night = mod(floor(f / 8.0), 2.0), run = mod(floor(f / 32.0), 2.0), blink = position.x > 0.0 ? fl : fr;
  vec3 c = kd > 10.5 && kd < 11.5 ? aC.rgb : aC.rgb * aC.rgb, e = vec3(0.0); float ro = aC.a, me = aD.z / 255.0;
  if (kd < 0.5) { c = aCol.rgb; me = aCol.a; ro = 0.42 + 0.14 * me; }
  else if (kd < 1.5) { c = aCol2.rgb; me = aCol2.a; ro = 0.42; }
  else if (kd < 2.5) {}
  else if (kd < 3.5) { c = vec3(0.012, 0.014, 0.016); ro = 0.04; me = 0.0; }
  else if (kd < 4.5) { c = vec3(0.02); ro = 0.04; me = 0.0; }
  else if (kd < 5.5) { e = vec3(1.0, 0.95, 0.86) * (night * 6.0 + run * 0.35); }
  else if (kd < 6.5) { float hi = 1.0 - step(0.28, abs(position.x)), n = night * (1.0 - hi), k = clamp(brake + n * 0.4, 0.0, 1.0); e = vec3(1.0, 0.0, 0.0) * (brake * 2.6 + n * 0.8); c = mix(vec3(0.24, 0.006, 0.008), vec3(0.8, 0.0, 0.0), k); ro = 0.12; me = 0.0; }
  else if (kd < 7.5) { e = vec3(1.0, 0.17, 0.0) * blink * 1.7; c = mix(vec3(0.5, 0.17, 0.015), vec3(0.95, 0.33, 0.0), blink); ro = 0.12; me = 0.0; }
  else if (kd < 8.5) { c = vec3(0.62, 0.63, 0.64); ro = 0.1; me = 0.0; }
  else if (kd < 10.5) { e = vec3(1.0, 0.17, 0.0) * blink * 1.9; c = mix(c, vec3(0.95, 0.33, 0.0), blink); }
  else if (kd > 13.5) { float h = mod(floor(aI.w) * 7.0, 11.0); c *= h < 1.0 ? vec3(0.05, 0.09, 0.22) : h < 2.0 ? vec3(0.9) : h < 3.0 ? vec3(0.05) : h < 4.0 ? vec3(0.45, 0.05, 0.07) : h < 5.0 ? vec3(0.30, 0.34, 0.38) : h < 6.0 ? vec3(0.07, 0.17, 0.10) : h < 7.0 ? vec3(0.16, 0.26, 0.42) : h < 8.0 ? vec3(0.55, 0.45, 0.30) : h < 9.0 ? vec3(0.75, 0.80, 0.90) : h < 10.0 ? vec3(0.10, 0.11, 0.13) : vec3(0.42, 0.20, 0.30); }
  vK = vec4(kd, mod(floor(f / 16.0), 2.0), floor(aI.w), aD.w > 0.5 && aD.w < 4.5 ? aW.w : 0.0); vF = vec4(normalize(instanceMatrix[2].xz), fract(aI.w) * 99.0 + floor(aI.w) * 7.3, 0.0); vC = vec4(c, ro); vO = vec4(position, aD.y / 255.0); vE = vec4(e, me);
}
`;
// what shiny paint and glass mirror: a row of houses and trees nine metres away on both sides (street.webp, 99 m long and 14 m high, made from the game's own streets by
// tools/cars/street.py), the open sky above it and the road below; it slides along the doors as the car drives
const F_PARS = OCC_GLSL + V_LOOK + /* glsl */`
uniform sampler2D uPlates; uniform sampler2D uStreet; uniform sampler2D uNoise; uniform float uWet; uniform float uSunI;
float cdirt = 0.0, cnear = 1.0;
vec3 street(vec3 rad, vec3 n, float ro) {
  vec3 r = reflect(-normalize(vViewPosition), n); r = normalize((vec4(r, 0.0) * viewMatrix).xyz);
  float side = dot(r.xz, vec2(vF.y, -vF.x)), t = 9.0 / max(abs(side), 0.02), h = vO.y + r.y * t, u = vO.z + dot(r.xz, vF.xy) * t + vF.z + (side > 0.0 ? 0.0 : 46.0);
  vec4 s = texture(uStreet, vec2(u / 99.0, 1.0 - clamp(h / 14.0, 0.004, 0.996)), ro * 9.0); float light = 0.42 + 0.58 * uSunI / 6.6;
  s.rgb = mix(vec3(dot(s.rgb, vec3(0.3, 0.6, 0.1))), s.rgb, 0.55 - 0.35 * min(ro * 2.5, 1.0));                         // a blurred mirror picture loses its colours
  float wall = s.a * (1.0 - smoothstep(12.5, 14.0, h)) * smoothstep(-0.05 - ro * 2.0, 0.25 + ro * 2.0, h), road = 1.0 - smoothstep(-0.05 - ro * 2.0, 0.25 + ro * 2.0, h);
  return mix(mix(rad, s.rgb * light, wall), vec3(0.150, 0.150, 0.153) * light, road);
}
float seen(vec3 w) {                                    // a car only clears away when it is in the way: between the camera and the rider, or right against the lens
  vec3 v = w - cameraPosition; float a = smoothstep(0.35, 1.1, length(v)); vec3 cr = uRiderPos + vec3(0.0, 1.0, 0.0) - cameraPosition; float L = length(cr); vec3 d = cr / max(L, 1e-3); float t = dot(v, d);
  if (t > 0.0 && t < L - 1.0) a = min(a, smoothstep(0.45, 1.1, length(v - d * t))); return a;
}
`;
const F_SEEN = '$\n { float q = ign(gl_FragCoord.xy); if ((vK.y > 0.5 && q < 0.72) || q > seen(vAerialWorld)) discard; }';
const F_SOLID = {
  alphatest_fragment: F_SEEN,
  color_fragment: /* glsl */`$
  {
    float kd = vK.x; vec3 c = vC.rgb; cnear = clamp(1.6 - length(vViewPosition) / 14.0, 0.0, 1.0);
    if (kd > 10.5 && kd < 11.5) {                        // number plate: white in front, yellow behind
      vec2 uv = vC.rg; float n = mod(vK.z, 16.0); vec2 cell = vec2(mod(n, 2.0), floor(n / 2.0)); float ink = texture2D(uPlates, (cell + vec2(uv.x, 1.0 - uv.y)) * vec2(0.5, 0.125)).r;
      c = mix(vec3(0.012), vC.b > 0.5 ? vec3(0.78, 0.50, 0.02) : vec3(0.74), ink);
    }
    if (kd > 4.5 && kd < 10.5) { vec2 q = vO.xy * 760.0; c *= 1.0 + 0.30 * sin(q.x) * sin(q.y) * clamp(2.0 - length(vViewPosition) / 3.0, 0.0, 1.0); }                          // the fine ribs of a lens
    if (kd > 11.5 && kd < 12.5) { float g = abs(fract(vO.x * 26.0) - 0.5); c *= 1.0 - 0.75 * cnear * smoothstep(0.36, 0.42, g) * step(0.965, length(vO.yz) / vK.w); }                          // grooves in the tread
    vec3 nz = texture2D(uNoise, vO.zy * 0.55 + vK.z * 0.031).rgb;                                                                // road film along the bottom of the car and on the wheels
    cdirt = (vK.w > 0.05 ? 0.30 * nz.g + 0.05 : smoothstep(0.75, 0.12, vO.y) * (0.25 + 0.75 * nz.r) * 0.55 + 0.05 * nz.g) * (kd > 2.5 && kd < 4.5 ? 0.3 : 1.0) * (1.0 - 0.6 * uWet);
    c = mix(c, vec3(0.115, 0.103, 0.088), cdirt); diffuseColor.rgb = c;
  }`,
  roughnessmap_fragment: 'float roughnessFactor = mix(vC.a, 0.85, cdirt * 0.8);',
  metalnessmap_fragment: 'float metalnessFactor = vE.a * (1.0 - cdirt);',
  emissivemap_fragment: '$\n totalEmissiveRadiance += vE.rgb * (vK.x > 4.5 && vK.x < 5.5 ? 0.35 + 0.65 * smoothstep(0.35, 0.95, vO.w + 0.3) : 1.0);',
  aomap_fragment: /* glsl */`
  {
    float o = vO.w, so = smoothstep(0.02, 0.62, o); reflectedLight.indirectDiffuse *= o; reflectedLight.indirectSpecular *= so;
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= so;
    #endif
  }`,
};

// the edge of a shadow is drawn with grain everywhere in the game; on smooth paint that grain shows as dots, so cars always look at the same five places
const SMOOTH = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/interleavedGradientNoise\( gl_FragCoord\.xy[^)]*\) \* PI2/g, '0.6');
function solidMaterial(low, uniforms) {
  const m = low ? new THREE.MeshStandardMaterial({ color: 0xffffff, envMapIntensity: 1.15 }) : new THREE.MeshPhysicalMaterial({ color: 0xffffff, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.1 });
  return patchMaterial(m, {
    key: 'fleet' + (low ? 'L' : ''), uniforms, vertexPars: V_PARS + V_LOOK, fragmentPars: F_PARS,
    vertex: { beginnormal_vertex: 'vec3 objectNormal = onWheel(normal, false);', begin_vertex: V_BEGIN },
    fragment: {
      ...F_SOLID, shadowmap_pars_fragment: SMOOTH,
      lights_physical_fragment: low ? '$\n if (vK.x < 1.5) material.roughness = 0.16 + 0.5 * cdirt;' : '$\n material.clearcoat = vK.x < 1.5 ? 1.0 - cdirt * 0.8 : vK.x > 2.5 && vK.x < 4.5 ? 0.9 : vK.x > 5.5 && vK.x < 10.5 ? 0.7 : 0.0; material.clearcoatRoughness = max(material.clearcoatRoughness, 0.05 + 0.4 * cdirt);',
      lights_fragment_maps: low ? '$\n radiance = street(radiance, geometryNormal, material.roughness);' : '$\n radiance = street(radiance, geometryNormal, material.roughness); clearcoatRadiance = street(clearcoatRadiance, geometryClearcoatNormal, material.clearcoatRoughness);',
      opaque_fragment: '$\n gl_FragColor.a = 0.7;   // its own shading already darkens the corners (render/post.js)',
    },
  });
}
// windows and lamp covers, near: what is behind them darkens a little, the street is mirrored on top
function glassMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, envMapIntensity: 1.1, transparent: true, depthWrite: false });
  m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;                    // the shading pass reads the alpha of what is behind
  return patchMaterial(m, {
    key: 'fleetglass', uniforms, vertexPars: V_PARS + V_LOOK, fragmentPars: F_PARS, vertex: { beginnormal_vertex: 'vec3 objectNormal = onWheel(normal, false);', begin_vertex: V_BEGIN },
    fragment: {
      alphatest_fragment: F_SEEN, lights_fragment_maps: '$\n radiance = street(radiance, geometryNormal, material.roughness);',
      opaque_fragment: /* glsl */`$
      { float nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), fr = 0.04 + 0.96 * pow(1.0 - nv, 5.0), dark = vK.x > 3.5 ? 0.06 : (vO.z < -0.35 && mod(vK.z, 3.0) < 1.0 ? 0.80 : 0.42); gl_FragColor.a = 1.0 - (1.0 - dark) * (1.0 - fr); }`,
    },
  });
}

// ---------------------------------------------------------------- the fleet
export async function createFleet({ scene, cfg, bytes, hf, pause = null }) {
  const types = await readCars(bytes, pause), low = cfg.tier === 'low', phone = cfg.tier !== 'high';
  const D = { low: { near: 9, mid: 30, maxNear: 2, seat: false, shade: 60 }, medium: { near: 17, mid: 50, maxNear: 5, seat: true, shade: 70 }, high: { near: 36, mid: 105, maxNear: 26, seat: true, shade: 110 } }[cfg.tier], CASTER = low ? 2 : 1;
  const row = new THREE.TextureLoader().load(streetUrl); row.wrapS = THREE.RepeatWrapping; row.colorSpace = THREE.SRGBColorSpace; row.anisotropy = 4;
  const uniforms = { uPlates: { value: plateSheet(phone ? 512 : 1024) }, uStreet: { value: row } }, matS = solidMaterial(low, uniforms), matG = D.seat ? glassMaterial(uniforms) : null, group = new THREE.Group(); group.name = 'fleet'; scene.add(group);
  const depth = depthMaterialFor(V_PARS, 'vec3 transformed = onWheel(position - normal * 0.05, true);', '', {}); matS.shadowSide = THREE.FrontSide;                             // shadows are thrown by a slightly slimmer car: no speckles on its own paint
  depth.customProgramCacheKey = () => 'fleet-depth';

  const CAP = [D.maxNear + 2, 72, 260];
  const sets = types.map((t) => t.geo.map((g, level) => {
    const cap = CAP[level], rows = {}; for (const k of ['aI', 'aCol', 'aCol2', 'aW']) { rows[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); rows[k].setUsage(THREE.DynamicDrawUsage); }
    const make = (list, mat, name, order) => {
      const geo = new THREE.BufferGeometry(); for (const k in g.attrs) geo.setAttribute(k, g.attrs[k]); for (const k in rows) geo.setAttribute(k, rows[k]); geo.setIndex(new THREE.BufferAttribute(turned(g.n > 65535 ? new Uint32Array(list) : new Uint16Array(list)), 1));
      const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.count = 0; m.visible = false; m.receiveShadow = true; m.renderOrder = order; m.name = `fleet-${t.name}-${level}${name}`; group.add(m); return m;
    };
    const solid = make(level ? g.solid : D.seat ? g.solid.concat(g.inside) : g.solid.concat(g.glass), matS, '', 0), glass = level || !D.seat ? null : make(g.glass.concat(g.cover), matG, '-glass', 5); if (glass) glass.instanceMatrix = solid.instanceMatrix;
    const S = { solid, glass, rows, cap, n: 0, own: 0, half: 0, list: [] };
    if (level >= CASTER) { solid.castShadow = true; solid.customDepthMaterial = depth; shades.only(solid, (half) => S.half >> half & 1); }
    // the shadow of a near car is drawn with its lighter version: those cars are added at the end of that list and only counted while shadows are drawn
    if (level === CASTER) { solid.onBeforeShadow = () => { solid.count = S.n; }; solid.onBeforeRender = () => { solid.count = S.own; }; }
    return S;
  }));
  // where the lamps are: the middle of the upper lamp on each side
  const lampAt = (g, kind, back) => {
    const p = g.attrs.position.array, d = g.attrs.aD.array, L = []; for (let i = 0; i < g.n; i++) if (d[i * 4] === kind && p[i * 3] > 0.28 && p[i * 3 + 2] * back < -0.4) L.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); if (!L.length) return null;
    const ys = L.map((q) => q[1]), mid = (Math.min(...ys) + Math.max(...ys)) / 2, U = L.filter((q) => q[1] >= mid), m = (k) => U.reduce((a, q) => a + q[k], 0) / U.length; return [m(0), m(1), m(2) - 0.1 * back];
  };
  // how the cars on the road have moved since the last frame (render/temporal.js), drawn with their simplest version
  const moved = !cfg.taa || low ? null : (() => {
    const cap = 12, was = new THREE.Vector4(), m = movedMaterial(V_PARS + /* glsl */`attribute vec4 aWas;
      void main() { vec3 c = instanceMatrix[3].xyz, p = (instanceMatrix * vec4(onWheel(position, true) + normal * 0.015, 1.0)).xyz, r = p - c; vec4 v = viewMatrix * vec4(p, 1.0);
        vB = uThen * vec4(p - aWas.xyz - aWas.w * vec3(r.z, 0.0, -r.x), 1.0); vA = uNow * v; vZ = -v.z; gl_Position = projectionMatrix * v; }`, {}, { hollow: true, side: THREE.DoubleSide });
    const mesh = new THREE.Group(); mesh.name = 'fleet-moved'; void was;
    const lists = types.map((t) => { const g = t.geo[2], rows = {}, geo = new THREE.BufferGeometry(); for (const k in g.attrs) geo.setAttribute(k, g.attrs[k]); for (const k of ['aI', 'aCol', 'aCol2', 'aW', 'aWas']) { rows[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); rows[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, rows[k]); }
      const list = turned(g.solid.concat(g.glass)); geo.setIndex(new THREE.BufferAttribute(g.n > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1)); const solid = new THREE.InstancedMesh(geo, m, cap); solid.instanceMatrix.setUsage(THREE.DynamicDrawUsage); solid.frustumCulled = false; solid.matrixAutoUpdate = false; solid.count = 0; mesh.add(solid); return { solid, rows, cap, n: 0 }; });
    const o = { mesh, any: 0,
      put(v) { if (v.d > 90) return; const S = lists[v.type]; if (S.n >= cap) return; const k = S.n++, w = v.was; write(S, k, v); const a = S.rows.aWas.array, q = k * 4; a[q] = v.x - w[0]; a[q + 1] = v.y - w[1]; a[q + 2] = v.z - w[2]; a[q + 3] = Math.atan2(Math.sin(v.yaw - w[3]), Math.cos(v.yaw - w[3])); if (Math.hypot(a[q], a[q + 2]) > 3) a.fill(0, q, q + 4); },
      done() { o.any = 0; for (const S of lists) { S.solid.count = S.n; S.solid.visible = S.n > 0; o.any += S.n; if (S.n) { send(S.solid.instanceMatrix, S.n); for (const a in S.rows) send(S.rows[a], S.n); } S.n = 0; } },
      before() { return o.any > 0; }, after() { for (const v of moving) if (v.on) { const w = v.was; w[0] = v.x; w[1] = v.y; w[2] = v.z; w[3] = v.yaw; } } };
    MOVERS.push(o); return o;
  })();
  for (const t of types) { t.front = lampAt(t.geo[0], 5, -1); t.back = lampAt(t.geo[0], 6, 1); delete t.geo; }

  // ---- soft shade on the road under each vehicle
  const pads = (() => {
    const cap = 120, geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-Math.PI / 2); const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), wh = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); wh.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSize', at); geo.setAttribute('aWh', wh);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -5, uniforms: { uK: { value: low ? 0.86 : 0.78 } },
      vertexShader: 'attribute vec4 aSize; attribute vec4 aWh; varying vec2 vP; flat varying vec4 vS, vW; void main() { vP = position.xz * (aSize.xy + 0.7); vS = aSize; vW = aWh; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(vP.x, 0.025, vP.y, 1.0); }',
      fragmentShader: /* glsl */`uniform float uK; varying vec2 vP; flat varying vec4 vS, vW;
        void main() { vec2 q = abs(vP) - (vS.xy - 0.45); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.25, a = 1.0 - smoothstep(-0.55, 0.42, d);
          vec2 w = vec2(abs(vP.x) - vW.x, vP.y > 0.0 ? vP.y - vW.y : vP.y - vW.z); float t = exp(-dot(w * vec2(5.0, 3.6), w * vec2(5.0, 3.6))); gl_FragColor = vec4(0.0, 0.0, 0.0, max(a * uK, t * 0.8) * vS.z); }` });
    const mesh = new THREE.InstancedMesh(geo, m, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2; mesh.count = 0; mesh.name = 'fleet-shade'; group.add(mesh); return { mesh, at, wh, cap };
  })();

  // ---- the glare round lamps that are on (rain, dusk)
  const glare = (() => {
    const cap = 80, geo = new THREE.PlaneGeometry(2, 2), at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), way = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); way.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAt', at); geo.setAttribute('aWay', way);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uK: { value: cfg.bloom ? 0.6 : 1 } },
      vertexShader: /* glsl */`attribute vec4 aAt; attribute vec4 aWay; uniform float uK; varying vec2 vP; varying vec3 vC;
        void main() { vec3 to = cameraPosition - aAt.xyz; float d = length(to), red = aAt.w, f = clamp(dot(to / d, vec3(aWay.x, 0.0, aWay.y)), 0.0, 1.0), k = (red > 0.5 ? f : f * f * f) * aWay.z * uK, r = (red > 0.5 ? 0.40 : 0.95) * (0.5 + 0.5 * f) + d * 0.006;
          vP = position.xy; vC = (red > 0.5 ? vec3(0.55, 0.012, 0.0) : vec3(1.0, 0.94, 0.82)) * k; vec4 mv = viewMatrix * vec4(aAt.xyz + to / d * 0.3, 1.0); mv.xy += position.xy * r; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'varying vec2 vP; varying vec3 vC; void main() { float q = dot(vP, vP), a = (0.34 * exp(-q * 5.0) + 0.9 * exp(-q * 70.0)) * (1.0 - smoothstep(0.55, 1.0, q)); gl_FragColor = vec4(vC * a, 0.0); }' });
    const mesh = new THREE.InstancedMesh(geo, m, cap); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 6; mesh.count = 0; mesh.visible = false; mesh.name = 'fleet-glare'; group.add(mesh); let n = 0;
    return {
      add(v, dx, dz) { const s = Math.sin(v.yaw), c = Math.cos(v.yaw), ahead = -dx * s - dz * c > 0, t = types[v.type], p = ahead ? t.front : t.back; if (!p) return; for (const x of [-p[0], p[0]]) { if (n >= cap) return; const o = n++ * 4; at.array[o] = v.x + x * c + p[2] * s; at.array[o + 1] = v.y + p[1] + p[2] * Math.sin(v.pitch); at.array[o + 2] = v.z - x * s + p[2] * c; at.array[o + 3] = ahead ? 0 : 1; way.array[o] = ahead ? s : -s; way.array[o + 1] = ahead ? c : -c; way.array[o + 2] = ahead ? 1 : v.flags & 1 ? 1.5 : 0.8; } },
      done() { mesh.count = n; mesh.visible = n > 0; if (n) { send(at, n); send(way, n); } n = 0; },
    };
  })();

  // ---- parked vehicles, in squares of 96 m
  const C = 96, cells = new Map(), key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C), parked = []; let R = cfg.propRadius * 0.9, scale = 1, near = [], lastX = 1e9, lastZ = 0;
  const car = (p, o) => Object.assign({ on: true, spin: 0, steer: 0, flags: 0, roll: 0, lod: 2 }, p, { half: types[p.type].half, len: types[p.type].L, high: types[p.type].H }, o);
  function park(x, y, z, yaw, pitch, r) { const v = car(pickCar(types, r, 'parked'), { x, y, z, yaw, pitch, steer: r() < 0.3 ? (r() - 0.5) * 0.7 : (r() - 0.5) * 0.06, spin: r() * 6.28 }); if (fleet.free && !fleet.free(v)) return null; parked.push(v); const k = key(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(v); return v; }
  function around(p) {
    if ((p.x - lastX) ** 2 + (p.z - lastZ) ** 2 < 64) return; lastX = p.x; lastZ = p.z; near = []; const r = R * scale + 10;
    for (let a = Math.floor((p.x - r) / C); a <= Math.floor((p.x + r) / C); a++) for (let b = Math.floor((p.z - r) / C); b <= Math.floor((p.z + r) / C); b++) for (const v of cells.get(a * 100003 + b) || []) if ((v.x - p.x) ** 2 + (v.z - p.z) ** 2 < r * r) near.push(v);
  }

  const moving = [], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), ball = new THREE.Sphere(), cand = [];
  function write(S, k, v) {
    const t = types[v.type], o = k * 4, { aI, aCol, aCol2, aW } = S.rows; setPose(S.solid.instanceMatrix.array, k * 16, v.x, v.y, v.z, v.yaw, v.pitch);
    aI.array[o] = v.spin; aI.array[o + 1] = v.steer; aI.array[o + 2] = v.flags; aI.array[o + 3] = v.seed + Math.min(0.999, ((v.gone || 0) / 99) % 1); for (let i = 0; i < 4; i++) { aCol.array[o + i] = v.c[i]; aCol2.array[o + i] = v.c2[i]; } aW.array[o] = Math.abs(t.wheel[0]); aW.array[o + 1] = t.wheel[1]; aW.array[o + 2] = t.wheel[2]; aW.array[o + 3] = t.wheel[3];
  }
  const send = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };

  /** draws what traffic has put in `moving` this frame and the parked cars round the camera */
  function update(camera) {
    around(camera.position); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const cp = camera.position, zoom = Math.tan(camera.fov * Math.PI / 360) / 0.577; cand.length = 0;
    for (const row of sets) for (const S of row) S.list.length = 0; let pc = 0;
    const look = (v) => {
      const dx = v.x - cp.x, dy = v.y - cp.y, dz = v.z - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 5 && dy > -v.high - 0.15 && dy < 0.2) { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); if (Math.abs(dx * c - dz * s) < v.half + 0.12 && Math.abs(dx * s + dz * c) < v.len / 2 + 0.12) return; }      // the camera is inside it
      ball.center.set(v.x, v.y + 1, v.z); ball.radius = v.len * 0.5 + (d < 70 ? 6 : 1); if (!fr.intersectsSphere(ball)) return;
      if ((v.flags & 24) === 8 && d < 140) glare.add(v, dx, dz);
      const q = d * zoom; v.d = d; v.lod = q < D.near * (v.lod === 0 ? 1.12 : 1) ? 0 : q < D.mid * (v.lod < 2 ? 1.1 : 1) ? 1 : 2; if (v.lod === 0) cand.push(v); else sets[v.type][v.lod].list.push(v);
      if (d < D.shade && pc < pads.cap) { setPose(pads.mesh.instanceMatrix.array, pc * 16, v.x, v.y, v.z, v.yaw, v.pitch); const o = pc * 4, t = types[v.type]; pads.at.array[o] = v.half; pads.at.array[o + 1] = v.len / 2; pads.at.array[o + 2] = Math.min(1, (D.shade - d) / 15) * (v.flags & 16 ? 0.3 : 1); pads.wh.array[o] = Math.abs(t.wheel[0]); pads.wh.array[o + 1] = t.wheel[1]; pads.wh.array[o + 2] = t.wheel[2]; pc++; }
    };
    for (const v of moving) if (v.on) { v.d = 1e9; look(v); if (moved) { v.was ||= [v.x, v.y, v.z, v.yaw]; moved.put(v); } } if (moved) moved.done(); for (const v of near) look(v);
    if (cand.length > 1) cand.sort((a, b) => a.d - b.d); cand.forEach((v, i) => { if (i >= D.maxNear) v.lod = 1; sets[v.type][v.lod].list.push(v); });
    for (let t = 0; t < sets.length; t++) for (let l = 2; l >= 0; l--) {
      const S = sets[t][l], L = S.list; if (l === 0) L.reverse(); let k = 0; for (const v of L) { if (k >= S.cap) break; write(S, k++, v); }                       // near ones back to front, so that glass lies over glass
      S.own = k; if (l === CASTER) for (let q = 0; q < l; q++) for (const v of sets[t][q].list) { if (k >= S.cap) break; write(S, k++, v); }
      if (l >= CASTER) { S.half = 0; for (let q = 0; q < k && S.half < 3; q++) { const o = q * 16, a = S.solid.instanceMatrix.array, h = types[t].H; for (let i = 0; i < 2; i++) if (!(S.half >> i & 1) && shades.ball(i, a[o + 12], a[o + 13] + h / 2, a[o + 14], types[t].L / 2 + 0.2, h * 4 + 2)) S.half |= 1 << i; } }
      S.n = k; S.solid.count = S.own; S.solid.visible = k > 0; if (S.glass) { S.glass.count = k; S.glass.visible = k > 0; } if (!k) continue; send(S.solid.instanceMatrix, k); for (const a in S.rows) send(S.rows[a], k);
    }
    glare.done(); pads.mesh.count = pc; pads.mesh.visible = pc > 0; if (pc) { send(pads.mesh.instanceMatrix, pc); send(pads.at, pc); send(pads.wh, pc); }
  }
  // free(v): may a car stand there? (null: anywhere the street allows it)
  const fleet = { free: null, types, group, parked, moving, park, update, pick: (r, use) => car(pickCar(types, r, use), {}), setRadiusScale(k) { scale = k; lastX = 1e9; }, count: () => sets.map((s) => s.map((S) => S.own)) }; return fleet;
}
