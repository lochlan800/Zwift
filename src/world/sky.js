import * as THREE from 'three';
import { U, LITE } from './shared.js';
import { skyLight, liteSky } from '../render/lite.js';
import { detectTier } from '../render/quality.js';
import { sent } from '../render/diet.js';
import { skyText } from '../worlds/mood.js';
import { WX_SKY_UNIFORMS, WX_SKY_GLSL, WX_SKY_UNIFORM_OBJECTS } from './weathersky.js'; // WEATHER: overcast/storm overlay

// Bright, clear, late afternoon: a lowish warm sun in the WSW, deep-blue sky, big white cumulus.
export const SUN_AZIMUTH_DEG = 244; // clockwise from north
export const SUN_ELEVATION_DEG = 27;
// a made-up world brings a light of its own (worlds/mood.js); none: the sky of the real rides
let mood = null; export const setMood = (m) => { mood = m || null; };

// ---------------------------------------------------------------------------------------------
// The clouds are photographed (Poly Haven, CC0: hd/sky.webp): a map of how much cloud covers each point and how bright it
// is, with the photo's own sun glow taken out. The blue between them is worked out here, with the colours measured in the
// same photo, so it has no steps in it, the sun can glow where the game's sun is, and the clouds can drift.
// Without the photo (page opened on its own) a drawn cumulus layer takes its place.
// One shader serves three uses:
//   dome   : visible background (clouds + sun disc), depth-tested at the far plane so only sky pixels are shaded
//   lut    : equirect 256x128 (no clouds / disc) -> colour of the haze in the distance + the ambient estimate
//   env    : the same with clouds and the light coming back off grass -> PMREM for sky light and reflections
// ---------------------------------------------------------------------------------------------
const SKY_COMMON = /* glsl */`
uniform vec3 uSun;
uniform float uScale;
uniform float uTime;
uniform float uSunDisc;
uniform vec3 uGround;
uniform float uDesat;
uniform vec3 uTint;
uniform sampler2D uClouds;
uniform float uPhoto;
uniform float uTurn;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
  float a = 0.5, s = 0.0;
  for (int i = 0; i < CLOUD_OCT; i++) { s += a * vnoise(p); p = R * p * 2.03 + 11.7; a *= 0.5; }
  return s;
}

// clear sky (linear, before exposure): the blue deepens quickly above the horizon and pales towards the sun
vec3 skyBase(vec3 d) {
  float y = max(d.y, 0.0);
  float mu = dot(d, uSun), g = acos(clamp(mu, -1.0, 1.0));                 // angle from the sun
  vec3 col = vec3(0.115, 0.215, 0.545) + vec3(0.62, 0.70, 0.62) * vec3(exp(-y / 0.135), exp(-y / 0.18), exp(-y * y / 0.075) * 0.55 + 0.45 * exp(-y / 0.22));
  float wide = exp(-g * g / 0.52), mid = exp(-g / 0.20);
  col *= 1.0 + 1.35 * wide;                                                  // the bright half of the sky
  col += vec3(1.0, 0.90, 0.72) * (0.16 * wide + 0.62 * mid);                 // white haze round the sun
  // low down on the sun's side the air is warm and pale
  col = mix(col, vec3(1.25, 1.08, 0.86), exp(-y / 0.11) * exp(-g * g / 0.9) * 0.62);
  return col * uScale;
}

// r cover, g brightness (1 = 2.0), b grey sky (1 = 2.0)
vec3 cloudTex(vec3 d) {
  float v = pow(asin(clamp(d.y, 0.0, 1.0)) * 0.63661977, 0.6666667);
  float u = (atan(d.x, -d.z) - atan(uSun.x, -uSun.z)) / 6.2831853 + 0.5 + uTurn;
  return textureLod(uClouds, vec2(u, v), 0.0).rgb;
}
vec4 photoClouds(vec3 d) {
  vec3 t = cloudTex(d);
  float a = t.r, l = t.g * 2.0, g = acos(clamp(dot(d, uSun), -1.0, 1.0));
  // brighter towards the sun (as measured), with a silver edge where the cloud is thin
  float ph = 1.0 + 1.5 * exp(-g * g / 1.5) + (2.2 + 3.5 * (1.0 - a)) * exp(-g * g / 0.075);
  l *= 1.12;
  vec3 c = mix(vec3(0.70, 0.78, 0.96), vec3(1.0, 0.975, 0.93), smoothstep(0.45, 1.15, l)) * l * ph;
  c = mix(c, c * vec3(1.06, 0.97, 0.84), exp(-g * g / 0.8) * 0.7);
  float low = exp(-max(d.y, 0.0) / 0.055);                                   // far clouds melt into the haze
  a *= 1.0 - 0.80 * low;
  c = mix(c, skyBase(d) / max(uScale, 1e-3) * 1.12, low * 0.75);
  return vec4(c * uScale * 0.96, a);
}
`;

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() {
#ifdef LUT
  float phi = (uv.x - 0.5) * 6.2831853, th = (uv.y - 0.5) * 3.14159265;
  vDir = vec3(cos(th) * cos(phi), sin(th), cos(th) * sin(phi));
  gl_Position = vec4(position.xy, 0.0, 1.0);
#else
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w;   // far plane: depth test then only shades uncovered (sky) pixels
#endif
}`;

const SKY_FS = (common) => /* glsl */`
varying vec3 vDir;
${common}
uniform vec2 uWind;
uniform float uCover;
uniform float uEnv;
${WX_SKY_UNIFORMS}${WX_SKY_GLSL}

vec4 drawnClouds(vec3 d) {
  float y = d.y, mu = dot(d, uSun);
  vec2 p = d.xz / (y * 0.9 + 0.24);
  p = p * 1.05 + uWind * uTime;
  p += 0.45 * vec2(vnoise(p * 1.4), vnoise(p * 1.4 + 7.3)) - 0.22;   // billow warp
  float n = fbm(p), th = 1.0 - uCover;
  float a = smoothstep(th, th + 0.13, n) * smoothstep(0.008, 0.10, y);
  if (a < 0.003) return vec4(0.0);
  vec2 ld = normalize(normalize(uSun.xz + 1e-4) - normalize(d.xz + 1e-4) * 0.9);
  float lit = clamp(0.55 + (n - fbm(p + ld * 0.05)) * 7.0 + (n - fbm(p + ld * 0.13)) * 3.5, 0.0, 1.0), core = smoothstep(th + 0.03, th + 0.30, n);
  vec3 shade = vec3(0.42, 0.50, 0.66), sunl = vec3(1.40, 1.32, 1.18), cc = mix(shade, sunl, lit);
  cc = mix(cc, shade * 0.85, core * 0.35 * (1.0 - lit));
  cc += vec3(1.0, 0.85, 0.6) * pow(max(mu, 0.0), 8.0) * (1.0 - core) * 0.8;
  cc = mix(cc, skyBase(d) / max(uScale, 1e-3) * 1.1, (1.0 - smoothstep(0.0, 0.22, y)) * 0.45);
  return vec4(cc * uScale, a);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyBase(d);
#ifdef LUT
  if (uEnv > 0.5 && uPhoto > 0.5 && d.y > 0.0) { vec4 c = photoClouds(d); col = mix(col, c.rgb, c.a); }
  if (uEnv > 0.5) { MOOD_SKY }
  if (uEnv > 0.5) col = min(col, vec3(4.0));                                  // the sun itself is the scene's own light
  float sl = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, vec3(sl), uDesat) * uTint;
  col = mix(col, uGround, smoothstep(0.0, -0.25, d.y));
#else
  float mu = dot(d, uSun);
  // sun disc (HDR, drives glow + light shafts) with a soft limb
  col += vec3(1.0, 0.93, 0.80) * 60.0 * smoothstep(0.99972, 0.99986, mu) * uSunDisc * uSunVis; // WEATHER: uSunVis
  if (d.y > 0.0) { vec4 c = uPhoto > 0.5 ? photoClouds(d) : drawnClouds(d); col = mix(col, c.rgb, c.a); }
  MOOD_SKY
  col = wxSky(d, col); // WEATHER: overcast sheet, grey grade, lightning flash
#endif
  gl_FragColor = vec4(min(col, vec3(60.0)), 1.0);
}`;

function skyMaterial({ lut, cloudOct }) {
  return new THREE.ShaderMaterial({
    name: lut ? 'SkyLUT' : 'SkyDome',
    defines: { CLOUD_OCT: cloudOct, MOOD_SKY: mood && mood.over ? 'col = moodSky(d, col);' : '', ...(lut ? { LUT: 1 } : {}) },
    uniforms: {
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uScale: { value: SKY_SCALE },
      uTime: { value: 0 },
      uSunDisc: { value: 1 },
      uGround: { value: new THREE.Color(0.10, 0.12, 0.055) },
      uDesat: { value: 0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uWind: { value: new THREE.Vector2(0.008, 0.0025) },
      uCover: { value: 0.50 },
      uClouds: { value: null }, uPhoto: { value: 0 }, uTurn: { value: 0 }, uEnv: { value: 0 },
      ...WX_SKY_UNIFORM_OBJECTS, // WEATHER: shared weather uniforms
    },
    vertexShader: SKY_VS, fragmentShader: SKY_FS(skyText(SKY_COMMON, mood)),
    side: lut ? THREE.FrontSide : THREE.BackSide,
    depthWrite: false, depthTest: !lut, depthFunc: THREE.LessEqualDepth, toneMapped: false,
  });
}
const SKY_SCALE = 0.80;
export const SUN_INTENSITY = 8.4;                        // (times 1.25 in sunny weather) against that sky: about three parts sun to one part sky on open ground, as outdoors
const TURN0 = -0.13, TURN_SWING = 0.075, TURN_TIME = 1500;   // clouds drift slowly to and fro (turns, seconds), never over the sun

export function sunDirection() {
  const az = THREE.MathUtils.degToRad(mood ? mood.sun.az : SUN_AZIMUTH_DEG), el = THREE.MathUtils.degToRad(mood ? mood.sun.el : SUN_ELEVATION_DEG);
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
}

// photo: { data, w, h } from hdPanels('sky.webp', 3), or null
export function createSky(renderer, photo = null) {
  const sunDir = sunDirection();
  U.uSunDir.value.copy(sunDir);
  const cfg = detectTier();
  const low = cfg.tier === 'low';

  // Aerial perspective: keep the foreground crisp and let haze build with distance.
  U.uFogDensity.value = mood ? mood.fog : 0.00013;

  let clouds = null;
  if (photo) {
    clouds = new THREE.DataTexture(photo.data, photo.w, photo.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    clouds.wrapS = THREE.RepeatWrapping; clouds.wrapT = THREE.ClampToEdgeWrapping; clouds.magFilter = clouds.minFilter = THREE.LinearFilter; clouds.generateMipmaps = false; clouds.needsUpdate = true; sent(clouds);
  }

  // visible dome. Drawn AFTER opaque geometry (renderOrder 1000) with depth test at the far plane, so it only costs where sky shows.
  const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skyMaterial({ lut: false, cloudOct: low ? 3 : 5 }));
  dome.scale.setScalar(5000);
  dome.frustumCulled = false;
  dome.renderOrder = 1000;
  const du = dome.material.uniforms;
  du.uSun.value.copy(sunDir); du.uClouds.value = clouds; du.uPhoto.value = clouds ? 1 : 0; du.uTurn.value = TURN0;

  // LUT: equirect 256x128 HDR, no sun disc, no clouds -> haze colour + ambient estimate
  const lutRT = new THREE.WebGLRenderTarget(256, 128, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  lutRT.texture.mapping = THREE.EquirectangularReflectionMapping;
  lutRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const lutMat = skyMaterial({ lut: true, cloudOct: 3 });
  const lu = lutMat.uniforms;
  lu.uSun.value.copy(sunDir); lu.uClouds.value = clouds; lu.uPhoto.value = clouds ? 1 : 0; lu.uTurn.value = TURN0;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lutMat);
  quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer.setRenderTarget(lutRT);
  renderer.render(sc, cam);
  renderer.setRenderTarget(null);
  U.uSkyLUT.value = lutRT.texture;

  // environment for sky light and reflections: sky with its clouds above, sunlit grass below
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envLut = lutRT.clone();
  lu.uEnv.value = 1; lu.uGround.value.setRGB(...(mood?.ground || [0.36, 0.36, 0.20])); lu.uDesat.value = mood?.desat ?? 0.74; lu.uTint.value.setRGB(1.03, 1.0, 0.93);   // (light in the shade has already bounced about: less blue than the sky itself)
  renderer.setRenderTarget(envLut); renderer.render(sc, cam);

  // ambient estimate for the hand-written materials (grass, far trees): cosine-weighted upper half of that sky
  const px = new Uint16Array(256 * 128 * 4);
  U.uSkyAmb.value.setRGB(0.42, 0.52, 0.74);
  try {
    renderer.readRenderTargetPixels(envLut, 0, 0, 256, 128, px);
    const f = THREE.DataUtils.fromHalfFloat;
    let r = 0, g = 0, b = 0, w = 0;
    for (let y = 64; y < 128; y++) {
      const th = ((y + 0.5) / 128 - 0.5) * Math.PI, wt = Math.sin(th) * Math.cos(th);
      for (let x = 0; x < 256; x += 8) {
        const k = (y * 256 + x) * 4; r += wt * f(px[k]); g += wt * f(px[k + 1]); b += wt * f(px[k + 2]); w += wt;
      }
    }
    if (LITE.on) skyLight(px, 256, 128);
    if (r > 0) U.uSkyAmb.value.setRGB(r / w, g / w, b / w).multiplyScalar(2.7);   // sky light, plus what comes back off the ground and leaves round about
  } catch (e) { /* not fatal */ }
  renderer.setRenderTarget(null);
  const envRT = pmrem.fromEquirectangular(envLut.texture);
  pmrem.dispose();
  envLut.dispose();

  // Sun colour: warm late-afternoon light
  const sunCol = new THREE.Color().setRGB(...(mood ? mood.sun.color : [1.0, 0.865, 0.665]));
  U.uSunColor.value.copy(sunCol);

  const picture = LITE.on ? liteSky(renderer, dome) : null;   // (painted once; the dome only shows it)
  return {
    dome, sunDir, sunColor: sunCol, envMap: envRT.texture, lut: lutRT.texture, picture,
    update(t, camPos) { du.uTime.value = t; du.uTurn.value = TURN0 + TURN_SWING * Math.sin(t / TURN_TIME * Math.PI * 2); dome.position.copy(camPos); },
  };
}
