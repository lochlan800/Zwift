import * as THREE from 'three';
import { U, LITE, SOIL, AERIAL_GLSL, SKY_LUT_GLSL, GRID_GLSL, OCC_GLSL } from '../world/shared.js';

// The light way of drawing, for computers whose graphics chip cannot manage the full one (chosen by fit.js, `lite` in quality.js).
//
// The full game works out every dot of the picture with some ten thousand small sums: photographs laid over each other, bumps, mirrors,
// soft shadows, and then a row of picture effects. An office laptop manages a few hundred per dot, sixty times a second. So here
//   · light, haze and whatever changes slowly over a surface are worked out at the corners of the triangles, not for every dot,
//   · a surface has one photograph and one blotch of noise instead of five or ten of them (world/litepaint.js),
//   · nothing is drawn into pictures in between: every program writes the finished colour itself, looked up in a small cube of colours
//     that holds the same film look as the full game (GradeEffect in post.js), and the chip's own edge smoothing is used.
// Everything stands where it stands in the full game; only the painting differs.

// ---------------------------------------------------------------- the finished colour
const N = 32, RANGE = 4.5;   // steps of the colour cube along each side; the brightest light it knows
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b, clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** how strong the colours are; a made-up world may have them a little stronger */
export const FILM = { sat: 1.02 };
/** the film look of the full game (post.js, GradeEffect without the dark corners): linear light in, colour on the screen out */
export function filmLook(r, g, b, warm, out) {
  const t = (x) => { x = clamp01((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); x = Math.pow(x, 1 / 2.2); return x + (x * x * (3 - 2 * x) - x) * 0.06; };
  r = t(r); g = t(g); b = t(b); const l = lum(r, g, b), d = (1 - l) * (1 - l), h = l * l;
  r = 0.012 + r * 0.988 - 0.002 * d + 0.008 * h; g = 0.012 + g * 0.988 + 0.004 * h; b = 0.013 + b * 0.987 + 0.004 * d - 0.007 * h;
  const k = clamp01((g - Math.max(r, b)) / Math.max(g, 1e-3) * 3) * (1 - 0.35 * warm); r += (g - r) * 0.2 * k; const gl = lum(r, g, b), q = 1 - 0.17 * k; r = gl + (r - gl) * q; g = gl + (g - gl) * q; b = gl + (b - gl) * q;
  r += (r * 0.035 + 0.012) * warm; g += 0.008 * warm; b -= b * 0.085 * warm;
  const m = lum(r, g, b), s = FILM.sat; out[0] = clamp01(m + (r - m) * s); out[1] = clamp01(m + (g - m) * s); out[2] = clamp01(m + (b - m) * s); return out;
}
function colourCube() {
  const t = new THREE.Data3DTexture(new Uint8Array(N * N * N * 4).fill(255), N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.unpackAlignment = 4; return t;
}
function fillCube(t, warm) {
  const d = t.image.data, o = [0, 0, 0], at = Array.from({ length: N }, (_, i) => (i / (N - 1)) ** 2 * RANGE); let i = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { filmLook(at[r], at[g], at[b], warm, o); d[i++] = Math.round(o[0] * 255); d[i++] = Math.round(o[1] * 255); d[i++] = Math.round(o[2] * 255); i++; }
  t.needsUpdate = true;
}

export const LU = {
  uShow: { value: null }, uShowE: { value: 0.95 / RANGE }, uDome: { value: null },
  uLSun: { value: new THREE.Color(1, 1, 1) },   // what sunlight adds to a white surface that faces the sun
  uL0: { value: new THREE.Vector3(1, 1, 1) }, uLx: { value: new THREE.Vector3() }, uLy: { value: new THREE.Vector3() }, uLz: { value: new THREE.Vector3() },   // the light from all round: evenly, and more or less of it towards x, y, z
};
export const SHOW_GLSL = /* glsl */`
#ifndef HB_SHOW
#define HB_SHOW
uniform sampler3D uShow; uniform float uShowE;
vec3 hbShow(vec3 c) { return texture(uShow, sqrt(clamp(c * uShowE, 0.0, 1.0)) * ${((N - 1) / N).toFixed(6)} + ${(0.5 / N).toFixed(6)}).rgb; }
#endif
`;

// ---------------------------------------------------------------- the colour of the sky in each direction, as haze and mirrors need it
// The full way works it out from the sky's picture, the weather and the golden haze whenever it is asked for: some seventy small sums. Here that is done once for a round
// picture of the whole sky (straight up is its middle, the horizon its rim), anew only while the weather changes.
const DOME = 96, SKY_DOME = /* glsl */`uniform sampler2D uDome;
vec3 skyLUT(vec3 d) { float l = inversesqrt(dot(d, d)); return textureLod(uDome, d.xz * inversesqrt(max(dot(d.xz, d.xz), 1e-8)) * ((1.0 - max(d.y * l, 0.07)) * 0.5) + 0.5, 0.0).rgb; }
`, domed = (src) => src.replaceAll(SKY_LUT_GLSL, SKY_DOME);
let dome = null;
/** draws, and says whether something came of it (while the programs are made, a whole picture is gone through without drawing: warmup.js, makeRest) */
const drawn = (renderer, sc, cam) => { const n = renderer.info.render.calls; renderer.render(sc, cam); return renderer.info.autoReset || renderer.info.render.calls !== n; };
function paintDome(renderer) {
  if (!U.uSkyLUT.value) return;
  const v = [U.uGrey, U.uHaze, U.uLightning].map((u) => u.value.toFixed(3)).join() + U.uGreyCol.value.getHexString() + U.uSkyLUT.value.uuid + U.uSunDir.value.x.toFixed(4); if (dome && dome.sig === v) return;
  if (!dome) {
    const rt = new THREE.WebGLRenderTarget(DOME, DOME, { type: THREE.HalfFloatType, depthBuffer: false }), m = new THREE.ShaderMaterial({ uniforms: { ...U }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `#include <common>\nvarying vec2 vP;\n${AERIAL_GLSL}\nvoid main() { float r = length(vP), y = 1.0 - min(r, 0.995), k = sqrt(max(1.0 - y * y, 0.0)) / max(r, 1e-4); gl_FragColor = vec4(skyLUT(vec3(vP.x * k, y, vP.y * k)), 1.0); }` });
    m.userData.shown = true; const sc = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; sc.add(q); dome = { rt, sc, cam: new THREE.Camera(), sig: '' }; LU.uDome.value = rt.texture;
  }
  const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(dome.rt); if (drawn(renderer, dome.sc, dome.cam)) dome.sig = v; renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = auto;
}

// ---------------------------------------------------------------- light and haze at the corners
/** needs AERIAL_GLSL (shared.js). add: haze in front of this place, keep: what is left of the colour behind it */
export const HAZE_CORNER = /* glsl */`
void ltHaze(vec3 w, out vec3 add, out vec3 keep) {
  vec3 rd; float d, t = aerialAmount(w, rd, d); vec3 fc = skyLUT(rd); fc *= min(1.0, 1.3 / max(dot(fc, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
  add = fc * t; keep = mix(vec3(1.0), mix(vec3(0.86, 0.93, 1.06), vec3(1.0, 0.95, 0.88), uHaze), clamp(t * 1.6, 0.0, 1.0)) * (1.0 - t);
}
`;
// names used by the paints (world/litepaint.js) and by the rest of a fragment program:
//   vLn: light from all round / how much it faces the sun · vLf, vLk: haze to add, and what is left of the colour behind it
//   vLs: place in the picture of the shadows, w: 0 near .. 1 beyond it · vLb: the land's own shade, the shade of things further off
const LV_PARS = /* glsl */`
varying vec4 vLn; varying vec3 vLf; varying vec3 vLk; varying vec4 vLs; varying float vLb0; varying float vLb1;   // (two single numbers, which fit in beside the threes: a phone has room for 15 fours)
vec2 vLb = vec2(1.0);
#if defined( LT_GLOSS ) || defined( LT_MIRROR )
varying vec4 vLm;
#endif
#ifdef LT_CUT
varying float vLo;
#endif
uniform vec3 uL0, uLx, uLy, uLz; uniform vec3 uSkyAmb;
#if NUM_SUN_LIGHT_SHADOWS > 0
uniform mat4 sunShadowMatrix[ NUM_SUN_LIGHT_SHADOWS * 2 ]; uniform vec4 sunShadowCascade[ NUM_SUN_LIGHT_SHADOWS * 2 ];
#endif
${HAZE_CORNER}vec4 ltShadeAt(vec3 w, float depth) {
  #if NUM_SUN_LIGHT_SHADOWS > 0
    vec4 c = sunShadowCascade[ 0 ]; return vec4((sunShadowMatrix[ 0 ] * vec4(w, 1.0)).xyz - vec3(0.0, 0.0, 0.0004), (depth - c.z) / max(c.y - c.z, 1e-3));
  #else
    return vec4(0.0, 0.0, 0.0, 2.0);
  #endif
}
`;
// What stands high above the land (a bridge over a gorge, and who rides across it) is not in the shade that lies at the bottom: from there one looks towards the sun over the land itself
const TALL = /* glsl */`
uniform highp sampler2D uLHeight;
float ltLandY(vec2 p) { vec2 g = clamp((p - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001), i = floor(g), f = g - i; ivec2 c = ivec2(i); return mix(mix(texelFetch(uLHeight, c, 0).r, texelFetch(uLHeight, c + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uLHeight, c + ivec2(0, 1), 0).r, texelFetch(uLHeight, c + ivec2(1, 1), 0).r, f.x), f.y); }
float ltTallSun(vec3 w, float sun) {
  if (sun > 0.92 || w.y - ltLandY(w.xz) < 2.5) return sun; float a = 1.0, d = 10.0;
  for (int i = 0; i < 12; i++) { vec3 q = w + uSunDir * d; a = min(a, clamp(0.5 + (q.y - ltLandY(q.xz)) / (1.5 + 0.035 * d), 0.0, 1.0)); d *= 1.38; } return max(a, sun);
}
`;
const LV_END = (L) => /* glsl */`
{
  ltHaze(vAerialWorld, vLf, vLk);
  #ifndef LT_PLAIN
    vec3 ltNw = (vec4(transformedNormal, 0.0) * viewMatrix).xyz; { float l = dot(ltNw, ltNw); ltNw = l > 1e-10 ? ltNw * inversesqrt(l) : vec3(0.0, 1.0, 0.0); }
    vec3 ltTo = uLx * ltNw.x + uLy * ltNw.y + uLz * ltNw.z;
    #ifdef DOUBLE_SIDED
      vLn = vec4(ltTo, dot(ltNw, uSunDir));
    #else
      vLn = vec4(max(uL0 + ltTo, vec3(0.0)), dot(ltNw, uSunDir));
    #endif
    vLs = ltShadeAt(vAerialWorld + ltNw * 0.05, -mvPosition.z);
    #ifndef LT_GROUND
    { vec4 bk = texture2D(uShadowBake, gridUV(vAerialWorld.xz)); float c = cloudSun(vAerialWorld);${SOIL.tall ? ' bk.r = ltTallSun(vAerialWorld, bk.r);' : ''}
      #ifdef LT_HOUSE   // (a wall takes the shade that lies on the ground in front of it: houseSun in shared.js)
        float g = texture2D(uShadowBake, gridUV(vAerialWorld.xz + ltNw.xz / max(length(ltNw.xz), 0.2) * 5.0)).g, up = ${L.up || '4.0'}; vLb = vec2(bk.r * c, mix(g, 1.0, max(0.8 * smoothstep(2.0, 8.0, up), smoothstep(0.2, 0.45, ltNw.y))));
      #else
        vLb = vec2(bk.r * c, mix(1.0, bk.g, 0.85));
      #endif
    }
    #else
      vLb = vec2(cloudSun(vAerialWorld), 1.0);
    #endif
    #if defined( LT_GLOSS ) || defined( LT_MIRROR )   // what a smooth surface mirrors: sky above, dark ground below
    { vec3 rd = normalize(vAerialWorld - cameraPosition); float c = clamp(-dot(rd, ltNw), 0.0, 1.0); vec3 R = reflect(rd, ltNw); vLm = vec4(mix(uSkyAmb * vec3(0.10, 0.11, 0.07), skyLUT(R), smoothstep(-0.10, 0.18, R.y)), pow(1.0 - c, 5.0)); }
    #endif
  #endif
  #ifdef LT_CUT
    vLo = occFade(vAerialWorld);
  #endif
  ${L.vend || ''}
  vLb0 = vLb.x; vLb1 = vLb.y;
}
`;
const LF_PARS = /* glsl */`
varying vec4 vLn; varying vec3 vLf; varying vec3 vLk; varying vec4 vLs; varying float vLb0; varying float vLb1;   // (two single numbers, which fit in beside the threes: a phone has room for 15 fours)
#define vLb vec2(vLb0, vLb1)
#if defined( LT_GLOSS ) || defined( LT_MIRROR )
varying vec4 vLm;
#endif
#ifdef LT_CUT
varying float vLo;
#endif
uniform vec3 uLSun, uL0, uLx, uLy, uLz;
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
uniform sampler2DShadow sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ]; uniform bool receiveShadow;
#endif
// how much of the sun gets here. land: what the land leaves of it, things: what trees and houses leave of it further off (near by their moving shadows are used)
float ltSunAt(float land, float things) {
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
    return land * mix(receiveShadow ? texture(sunShadowMap[ 0 ], vLs.xyz) : 1.0, things, clamp(vLs.w, 0.0, 1.0));
  #else
    return land * things;
  #endif
}
`;

/** each uniform is said once: later declarations of the same name go */
export function tidy(src) {
  const seen = new Set();
  return domed(src).replace(/^([ \t]*)?#(define|if|ifdef|ifndef|else|elif|endif|include|undef|extension|version)[^\n]*$|\buniform\s+((?:highp|mediump|lowp)\s+)?(\w+)\s+([^;{}]+);/gm, (all, _s, dir, prec, type, names) => {
    if (dir) return all; const left = names.split(',').map((n) => n.trim()).filter((n) => { const k = n.replace(/\s*\[.*$/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
    return left.length ? `uniform ${prec || ''}${type} ${left.join(', ')};` : '';
  });
}
const has = (s, name) => new RegExp('\\b' + name + '\\s*\\([^;{)]*\\)\\s*\\{').test(s);
const CUT = /if\s*\(\s*ign\(gl_FragCoord\.xy\)\s*>\s*occFade\(vAerialWorld\)\s*\)\s*discard;/g;

/**
 * patchMaterial (shared.js) in the light way. opts as there, plus opts.lite: {
 *   pars, paint     the light paint: declarations, and what it does (sets diffuseColor and, if it likes, ltAO, ltN, ltK, roughnessFactor, metalnessFactor)
 *   finish          the same after the material's own paint has run
 *   vpars, vend     for the vertex program (vend: after light and haze)
 *   kind            'ground' (shade read for every dot), 'house' (up: metres over its floor), otherwise a thing
 *   normal          true: ltN is the direction of the surface at every dot
 *   matt            true: mirrors nothing
 *   mirror          true: the paint itself uses vLm, the sky a smooth surface mirrors (w: how much more of it at a flat angle)
 *   uniforms        more of them }
 */
function litePatch(mat, opts = {}) {
  const L = opts.lite || {}, key = opts.key || mat.type, plain = !!mat.isMeshBasicMaterial || !!mat.isLineBasicMaterial; mat.customProgramCacheKey = () => 'lt-' + key;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, LU, opts.uniforms || {}, L.uniforms || {}); if (SOIL.tall) shader.uniforms.uLHeight = SOIL.tall;
    const F = opts.fragment || {}, hook = (n) => { const inc = `#include <${n}>`, h = F[n]; return h ? h.replace('$', () => inc) : inc; }, NAMES = ['map_fragment', 'color_fragment', 'alphamap_fragment', 'alphatest_fragment', 'alphahash_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment', 'emissivemap_fragment'];
    let paint = L.paint !== undefined ? `float roughnessFactor = roughness, metalnessFactor = metalness;\n${L.paint}` : NAMES.map(hook).join('\n'), pars = L.pars !== undefined ? L.pars : opts.fragmentPars || '';
    if (L.finish) paint += '\n' + L.finish; const cut = CUT.test(paint); CUT.lastIndex = 0; if (cut) paint = paint.replace(CUT, 'if (vLo < 0.5) discard;');
    const defs = [plain && 'LT_PLAIN', cut && 'LT_CUT', L.kind === 'ground' && 'LT_GROUND', L.kind === 'house' && 'LT_HOUSE', !plain && !L.matt && 'LT_GLOSS', L.mirror && 'LT_MIRROR'].filter(Boolean).map((d) => `#define ${d}\n`).join('');
    // the corners
    let vs = shader.vertexShader, vp = opts.vertexPars || ''; if (L.vpars) vp += '\n' + L.vpars;
    const need = 'varying vec3 vAerialWorld;\n' + (has(vp, 'applyAerial') ? '' : AERIAL_GLSL) + (has(vp, 'gridUV') ? '' : GRID_GLSL) + (cut && !has(vp, 'occFade') ? OCC_GLSL : '');
    for (const [k, v] of Object.entries(opts.vertex || {})) { const inc = `#include <${k}>`; if (!vs.includes(inc)) console.warn('patch: missing vertex chunk', k); vs = vs.replace(inc, () => v.replace('$', () => inc)); }
    vs = vs.replace('#include <common>', () => defs + '#include <common>\n' + need + LV_PARS + (SOIL.tall ? TALL : '') + vp).replace('#include <shadowmap_pars_vertex>', '').replace('#include <shadowmap_vertex>', '');
    vs = vs.replace('#include <project_vertex>', () => `#include <project_vertex>
      { vec4 aw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          aw = instanceMatrix * aw;
        #endif
        vAerialWorld = (modelMatrix * aw).xyz; }`).replace('#include <fog_vertex>', () => LV_END(L));
    // the dots
    const usesN = /\bnormal\b/.test(paint) || /\bfaceDirection\b/.test(paint), usesV = /\bvViewPosition\b/.test(paint + pars);
    const fs = `${defs}
uniform vec3 diffuse; uniform vec3 emissive; uniform float roughness; uniform float metalness; uniform float opacity;
#include <common>
varying vec3 vAerialWorld;
uniform vec2 uFine; uniform vec3 uSkyAmb; uniform float uSunI;
${has(pars, 'applyAerial') ? '' : AERIAL_GLSL}
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <emissivemap_pars_fragment>
#include <normal_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
${usesV ? 'varying vec3 vViewPosition;' : ''}
${LF_PARS}
${SHOW_GLSL}
float ltAO = 1.0, ltK = 1.0; vec3 ltN = vec3(0.0, 1.0, 0.0);
${pars}
void main() {
  vec4 diffuseColor = vec4( diffuse, opacity ); vec3 totalEmissiveRadiance = emissive;
  ${/\bfaceDirection\b/.test(paint) ? 'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;' : ''}
  ${usesN ? `#ifndef FLAT_SHADED
    vec3 normal = normalize( vNormal );
    #ifdef DOUBLE_SIDED
      normal *= gl_FrontFacing ? 1.0 : -1.0;
    #endif
  #else
    vec3 normal = normalize( cross( dFdx( vAerialWorld ), dFdy( vAerialWorld ) ) );
  #endif` : ''}
  ${paint}
  #ifdef LT_PLAIN
    vec3 ltC = diffuseColor.rgb + totalEmissiveRadiance;
  #else
    vec3 amb; float nl;
    #if defined( FLAT_SHADED ) && !defined( LT_N )
      ltN = normalize( cross( dFdx( vAerialWorld ), dFdy( vAerialWorld ) ) ); amb = max(uL0 + uLx * ltN.x + uLy * ltN.y + uLz * ltN.z, vec3(0.0)); nl = max(dot(ltN, uSunDir), 0.0);
    #elif defined( LT_N )
      amb = uL0 + uLx * ltN.x + uLy * ltN.y + uLz * ltN.z; nl = max(dot(ltN, uSunDir), 0.0);
    #elif defined( DOUBLE_SIDED )
      float sd = gl_FrontFacing ? 1.0 : -1.0; amb = max(uL0 + vLn.xyz * sd, vec3(0.0)); nl = max(vLn.w * sd, 0.0);
    #else
      amb = vLn.xyz; nl = max(vLn.w, 0.0);
    #endif
    ${L.light || `vec3 light = uLSun * (nl * ltK * ltSunAt(${L.kind === 'ground' ? 'ltLand, ltThings' : 'vLb.x, vLb.y'})) + amb * ltAO;`}
    #ifdef LT_GLOSS
      float gs = clamp(1.0 - roughnessFactor, 0.0, 1.0); gs *= gs;
      vec3 ltC = diffuseColor.rgb * light * (1.0 - metalnessFactor) + vLm.rgb * (mix(vec3(0.04), diffuseColor.rgb, metalnessFactor) * (0.45 + 0.55 * gs) + vLm.a * gs * 0.9) * ltAO + totalEmissiveRadiance;
    #else
      vec3 ltC = diffuseColor.rgb * light + amb * (0.022 * ltAO) + totalEmissiveRadiance;
    #endif
  #endif
  gl_FragColor = vec4(hbShow(ltC * vLk + vLf), ${mat.transparent || mat.alphaToCoverage ? 'diffuseColor.a' : '1.0'});   // (the screen has no use for it: 1, or some browsers show the colour brighter)
}`;
    shader.vertexShader = tidy(vs); shader.fragmentShader = tidy(SOIL.text((L.normal ? '#define LT_N\n' : '') + fs));
    if (opts.onShader) opts.onShader(shader);
  };
  return mat;
}

// ---------------------------------------------------------------- everything that is not patched
// Programs of the game's own, and three.js's plain ones: their last step becomes the film look when they draw to the screen (not when they paint a picture for later)
const wrapMain = (fs, seeThrough) => tidy(SHOW_GLSL + fs.replace(/\bvoid\s+main\s*\(\s*(?:void)?\s*\)/, 'void hbMain()') + `\nvoid main() { hbMain(); gl_FragColor = vec4(hbShow(gl_FragColor.rgb), ${seeThrough ? 'gl_FragColor.a' : '1.0'}); }\n`);
function plainly(shader, renderer) {
  if (this.isMeshDepthMaterial || this.isMeshDistanceMaterial || this.userData.shown || renderer.getRenderTarget() !== null) return;
  if (this.isShaderMaterial) { if (this.isRawShaderMaterial || /\bgl_FragColor\b/.test(shader.fragmentShader) === false) return; Object.assign(shader.uniforms, { uShow: LU.uShow, uShowE: LU.uShowE, uDome: LU.uDome }); shader.vertexShader = domed(shader.vertexShader); shader.fragmentShader = wrapMain(shader.fragmentShader, this.transparent || this.alphaToCoverage || this.blending !== THREE.NormalBlending); return; }
  if (this.isMeshStandardMaterial) { const own = this.onBeforeCompile, key = this.customProgramCacheKey; litePatch(this, { key: 'plain' }); this.onBeforeCompile(shader, renderer); this.onBeforeCompile = own; this.customProgramCacheKey = key; return; }
  if (shader.fragmentShader.includes('#include <colorspace_fragment>')) { Object.assign(shader.uniforms, { uShow: LU.uShow, uShowE: LU.uShowE }); shader.fragmentShader = SHOW_GLSL + shader.fragmentShader.replace('#include <colorspace_fragment>', 'gl_FragColor.rgb = hbShow(gl_FragColor.rgb);'); }
}

/** a drawing whose rims are smoothed by the chip (alphaToCoverage) must not write how solid they are into the picture: browsers show such dots brighter */
function soft(mesh) {
  mesh.onBeforeRender = (r) => { if (r.getRenderTarget() === null) r.getContext().colorMask(true, true, true, false); }; mesh.onAfterRender = (r) => { r.getContext().colorMask(true, true, true, true); }; return mesh;
}

/** gives a material of the game's own a light pair of programs that write the finished colour themselves. rims: they are smoothed by the chip */
export function lightly(m, vs, fs, rims = false) { m.vertexShader = tidy(vs); m.fragmentShader = tidy(fs); m.defines = {}; m.userData.shown = true; m.alphaToCoverage = rims; Object.assign(m.uniforms, LU); return m; }

/** stronger colours from here on (before the first picture is drawn) */
export function filmSat(s) { if (!s || s === FILM.sat) return; FILM.sat = s; if (LITE.on) fillCube(LU.uShow.value, 0); }

/** switches the light way on, before anything is built */
export function startLite() {
  LITE.on = true; LITE.patch = litePatch; LITE.soft = soft; LU.uShow.value = colourCube(); fillCube(LU.uShow.value, 0); THREE.Material.prototype.onBeforeCompile = plainly;
}

// ---------------------------------------------------------------- light from all round, out of the sky's picture (sky.js)
/** px: half floats, w x h, rows from straight down to straight up */
export function skyLight(px, w, h) {
  const f = THREE.DataUtils.fromHalfFloat, s = [0, 1, 2, 3].map(() => new THREE.Vector3()); let area = 0;
  for (let y = 0; y < h; y += 2) {
    const v = (y + 0.5) / h, up = Math.sin((v - 0.5) * Math.PI), flat = Math.cos((v - 0.5) * Math.PI);
    for (let x = 0; x < w; x += 4) {
      const a = ((x + 0.5) / w - 0.5) * 2 * Math.PI, k = (y * w + x) * 4, r = f(px[k]), g = f(px[k + 1]), b = f(px[k + 2]), d = [1, Math.cos(a) * flat, up, Math.sin(a) * flat]; area += flat;   // (u = atan(z, x) / 2 pi + 0.5: equirectUv of three.js)
      for (let i = 0; i < 4; i++) { const q = d[i] * flat; s[i].x += r * q; s[i].y += g * q; s[i].z += b * q; }
    }
  }
  s[0].multiplyScalar(1 / area); for (let i = 1; i < 4; i++) s[i].multiplyScalar(3 / area * 2 / 3); LITE.sky = s; return s;   // (what a surface gets from its half of the sky)
}

// ---------------------------------------------------------------- the sky, painted once into a picture
const SW = 4096, SH = 640;
export function liteSky(renderer, dome) {
  const src = dome.material, col = 96, rows = 24, g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], lo = -0.10;
  for (let j = 0; j <= rows; j++) { const v = j / rows, el = lo + (Math.PI / 2 - lo) * Math.pow(v, 1.35), y = Math.sin(el), r = Math.cos(el); for (let i = 0; i <= col; i++) { const a = i / col * Math.PI * 2; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(i / col, v); } }
  for (let j = 0; j < rows; j++) for (let i = 0; i < col; i++) { const a = j * (col + 1) + i, b = a + 1, c = a + col + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const max = Math.min(SW, renderer.capabilities.maxTextureSize), make = () => new THREE.WebGLRenderTarget(max, Math.round(SH * max / SW), { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }), rt = [make(), null];
  // the full sky's own program, spread out flat, with the film look on it and a grain finer than the steps between two colours
  const flat = new THREE.ShaderMaterial({ defines: { ...src.defines }, uniforms: src.uniforms, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }',
    fragmentShader: tidy(SHOW_GLSL + src.fragmentShader.replace(/\bvoid\s+main\s*\(\s*\)/, 'void hbMain()') + '\nvoid main() { hbMain(); float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor.rgb = hbShow(gl_FragColor.rgb) + (n - 0.5) / 255.0; }') });
  Object.assign(flat.uniforms, { uShow: LU.uShow, uShowE: LU.uShowE });
  const sc = new THREE.Scene(), cam = new THREE.Camera(), sheet = new THREE.Mesh(g, flat); sheet.frustumCulled = false; sc.add(sheet);
  const seen = new THREE.ShaderMaterial({ name: 'SkyPicture', uniforms: { ...src.uniforms, uSky: { value: rt[0].texture }, uSkyB: { value: rt[0].texture }, uFade: { value: 0 }, uLightning: U.uLightning }, side: THREE.DoubleSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: 'uniform sampler2D uSky, uSkyB; uniform float uLightning, uFade; varying vec2 vUv; void main() { gl_FragColor = vec4(mix(texture2D(uSky, vUv).rgb, texture2D(uSkyB, vUv).rgb, uFade) + uLightning * 0.35, 1.0); }' });
  seen.userData.shown = true; dome.geometry.dispose(); dome.geometry = g; dome.material = seen;
  // two pictures of it: one is seen, the other is painted strip by strip out of sight and then fades in
  const STRIPS = 128; let at = 0, ready = false, k = 0, show = 0, fade = 0, slow = 1; const of = ['', ''], state = () => [U.uGrey, U.uHaze, U.uOver, U.uOverDark, U.uSunVis, U.uStorm, LU.uShowE].map((v) => v.value.toFixed(3)).join();   // of: the weather each of them was painted in
  // all strips of a picture are painted in the weather it was begun in: with the one that is there by then, a straight edge would stand in the sky
  const own = Object.values(flat.uniforms).filter((o) => o.value !== null && !o.value.isTexture), kept = [], keep = () => own.forEach((o, i) => { kept[i] = o.value.clone ? o.value.clone() : o.value; });
  const paint = (to, from, n) => {
    if (from === 0) keep(); const here = own.map((o) => o.value); own.forEach((o, i) => { o.value = kept[i]; });
    const was = renderer.getRenderTarget(), auto = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    const x = Math.floor(from / STRIPS * to.width), w = Math.ceil((from + n) / STRIPS * to.width) - x; to.scissor.set(x, 0, w, to.height); to.scissorTest = true; renderer.setRenderTarget(to); const ok = drawn(renderer, sc, cam); own.forEach((o, i) => { o.value = here[i]; }); renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = sh; return ok;
  };
  return {
    /** all of it, before the ride can start: a piece at a time, so that no single job is a long one for the chip */
    async whole(rest) { of[0] = state(); for (let i = 0; i < STRIPS; i += 16) { paint(rt[0], i, 16); await rest(); } ready = true; },
    /** a strip of the next picture with every fourth picture of the ride; four with every one as long as the sky that is seen is not the one of this weather */
    update() {
      if (!ready) return; const u = seen.uniforms;
      if (fade > 0) { fade = Math.min(1, fade + 0.04 / slow); u.uFade.value = fade; if (fade >= 1) { show = 1 - show; u.uSky.value = rt[show].texture; u.uFade.value = 0; fade = 0; } return; }
      const now = state(), n = now !== of[show] ? 4 : 1; if (n > 1 && at > 0 && of[0] === of[1]) at = 0;   // (a picture of the old weather is not finished first)
      if (n === 1 && ++k % 4) return; if (!rt[1]) rt[1] = make(); if (at === 0) of[1 - show] = now; if (!paint(rt[1 - show], at, n)) return; at += n; if (at >= STRIPS) { at = 0; fade = 0.001; slow = of[0] === of[1] ? 5 : 1; u.uSkyB.value = rt[1 - show].texture; }
    },
  };
}

// ---------------------------------------------------------------- what takes the place of the picture effects (post.js)
export function createLitePost(renderer, scene, camera, { sun, sky }) {
  const tone = { exposure: 0.95, warm: 0 }, g = new THREE.Vector3(), c = new THREE.Vector3(), none = () => {}, all = [LU.uL0, LU.uLx, LU.uLy, LU.uLz]; let warm = 0;
  function light() {
    LU.uLSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI); LU.uShowE.value = tone.exposure / RANGE;
    if (Math.abs(tone.warm - warm) > 0.02) { warm = tone.warm; fillCube(LU.uShow.value, warm); }
    // under cloud the light from all round is grey
    const k = scene.environmentIntensity, q = U.uGrey.value * 0.85, G = U.uGreyCol.value, l = Math.max(lum(G.r, G.g, G.b), 1e-3); g.set(G.r / l, G.g / l, G.b / l);
    if (LITE.sky) LITE.sky.forEach((s, i) => { c.copy(g).multiplyScalar(lum(s.x, s.y, s.z)); all[i].value.copy(s).lerp(c, q).multiplyScalar(k); });
    paintDome(renderer); if (sky && sky.picture) sky.picture.update();
  }
  return {
    tone, bloom: null, ao: null, godrays: null, lens: null, wet: null, air: null, temporal: null, lite: true, light,
    composer: { inputBuffer: null, render() { light(); renderer.setRenderTarget(null); renderer.render(scene, camera); }, dispose: none },
    setSize: none, trackLens: none, setMul: none, setActive: none, setSharpen: none, dry: none,
  };
}
