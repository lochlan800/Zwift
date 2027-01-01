import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, Effect, EffectAttribute, BlendFunction,
  BloomEffect, SMAAEffect, SMAAPreset, FXAAEffect, GodRaysEffect, KernelSize,
} from 'postprocessing';
import { sunDirection } from '../world/sky.js';
import { WetPass } from './wet.js';
import { LensPass } from './lens.js';
import { AOEffect } from './ao.js';
import { AirEffect } from './air.js';
import { TemporalPass } from './temporal.js';
import { U } from '../world/shared.js';
import { FILM } from './lite.js';
import { createLensDrops } from '../world/weatherfx.js'; // WEATHER: rain-on-lens effect


// ---------------------------------------------------------------------------------------------
// Grade: exposure + Khronos "PBR Neutral" tone mapping (keeps hues clean and bright, no ACES
// desaturation) + a filmic-ish grade done in gamma space: gentle S-curve, warm lifted blacks,
// cool shadows / warm highlights split-tone, vibrance with extra push on greens, soft vignette,
// and a tiny dither to kill banding in the sky gradient. ~30 ALU, merged into the single main pass.
// ---------------------------------------------------------------------------------------------
class GradeEffect extends Effect {
  constructor(opts = {}) {
    super('GradeEffect', /* glsl */`
      uniform float uExposure;
      uniform float uContrast;
      uniform float uSat;
      uniform float uVig;
      uniform float uWarm;
      uniform float uDither;
      // ACES filmic (Narkowicz fit) with a gentle highlight desaturation like a real camera response
      vec3 acesTM(vec3 x) {
        x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
        return clamp(x, 0.0, 1.0);
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb; if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.0);   // a broken pixel stays one dark dot
        c = acesTM(max(c, 0.0) * uExposure);
        vec3 g = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
        // S-curve
        g = mix(g, g * g * (3.0 - 2.0 * g), uContrast);
        float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
        // lifted warm blacks, cool shadows, warm highlights
        g = vec3(0.012, 0.012, 0.013) + g * (1.0 - vec3(0.012, 0.012, 0.013));
        g += vec3(-0.002, 0.0, 0.004) * (1.0 - l) * (1.0 - l);
        g += vec3(0.008, 0.004, -0.007) * l * l;
        // grass and leaves: a camera sees them more olive and less strong than plain colour sums make them
        { float green = clamp((g.g - max(g.r, g.b)) / max(g.g, 1e-3) * 3.0, 0.0, 1.0), k = green * (1.0 - 0.35 * uWarm); g.r += (g.g - g.r) * 0.20 * k; float gl = dot(g, vec3(0.2126, 0.7152, 0.0722)); g = mix(vec3(gl), g, 1.0 - 0.17 * k); }
        g = mix(g, g * vec3(1.035, 1.0, 0.915) + vec3(0.012, 0.008, 0.0), uWarm);
        // neutral saturation (no vibrance push)
        float lum = dot(g, vec3(0.2126, 0.7152, 0.0722));
        g = max(mix(vec3(lum), g, uSat), 0.0);
        // vignette
        vec2 q = uv - 0.5;
        q.x *= resolution.x / resolution.y * 0.55 + 0.45;
        g *= 1.0 - uVig * smoothstep(0.30, 0.95, length(q) * 1.25);
        // dither
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        g += (n - 0.5) / 255.0 * uDither;
        outputColor = vec4(pow(clamp(g, 0.0, 1.0), vec3(2.2)), 1.0);
      }`, {
      uniforms: new Map([
        ['uExposure', new THREE.Uniform(opts.exposure ?? 0.95)],
        ['uContrast', new THREE.Uniform(opts.contrast ?? 0.06)],
        ['uSat', new THREE.Uniform(opts.sat ?? 1.02)],
        ['uVig', new THREE.Uniform(opts.vignette ?? 0.14)],
        ['uWarm', new THREE.Uniform(0)],
        ['uDither', new THREE.Uniform(opts.dither ?? 1)],
      ]),
    });
  }
  set exposure(v) { this.uniforms.get('uExposure').value = v; }
  get exposure() { return this.uniforms.get('uExposure').value; }
  set warm(v) { this.uniforms.get('uWarm').value = v; }
  get warm() { return this.uniforms.get('uWarm').value; }
}

// ---------------------------------------------------------------------------------------------
// CAS: contrast-adaptive sharpening (AMD FidelityFX CAS style, 5 taps). Only added to the chain while the render
// resolution is reduced, to counter the softness of upscaling; it sharpens low-contrast detail more than edges
// that are already crisp, so it does not ring. ~5 texture fetches per pixel.
// ---------------------------------------------------------------------------------------------
class CASEffect extends Effect {
  constructor(strength = 0.8) {
    super('CASEffect', /* glsl */`
      uniform float uSharp; uniform float uOn;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        if (uOn < 0.5) { outputColor = inputColor; return; }
        vec3 c = inputColor.rgb;
        vec3 n = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
        vec3 s = texture2D(inputBuffer, uv - vec2(0.0, texelSize.y)).rgb;
        vec3 e = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
        vec3 w = texture2D(inputBuffer, uv - vec2(texelSize.x, 0.0)).rgb;
        vec3 mn = min(min(min(n, s), min(e, w)), c), mx = max(max(max(n, s), max(e, w)), c);
        vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-3)), 0.0, 1.0));
        vec3 wgt = -amp * mix(0.125, 0.2, uSharp);
        outputColor = vec4(clamp((c + (n + s + e + w) * wgt) / (1.0 + 4.0 * wgt), 0.0, 1.0), inputColor.a);
      }`, { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map([['uSharp', new THREE.Uniform(strength)], ['uOn', new THREE.Uniform(1)]]) });
  }
}

export function createPost(renderer, scene, camera, cfg, heightTex = null, air = null) {
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: cfg.msaa || 0 });
  composer.addPass(new RenderPass(scene, camera));
  let lensPass = null, wetPass = null;
  if (cfg.wet && heightTex) { wetPass = new WetPass(camera, cfg.wet, heightTex); composer.addPass(wetPass); }
  if (cfg.lens) { lensPass = new LensPass(camera, cfg.lens); composer.addPass(lensPass); }

  const effects = [];
  let ao = null;
  if (cfg.ao) { ao = new AOEffect(camera, cfg.ao); effects.push(ao); }
  // mist and sunbeams. air: { sun, map } (the sun's light and what the land is like, air.js)
  let mist = null;
  if (cfg.air && air) { mist = new AirEffect(camera, air.sun, air.map, cfg.air); effects.push(mist); }

  // Bloom on HDR highlights only (sun disc, specular glints, windows catching the sun): threshold is in
  // scene-linear units, well above normal sunlit surfaces. mipmapBlur = ~2*levels small passes.
  // Medium 4 levels / High 6; Off on Low. ADD blend because screen-blend misbehaves on HDR input.
  let bloom = null;
  if (cfg.bloom) {
    bloom = new BloomEffect({
      blendFunction: BlendFunction.ADD, intensity: cfg.tier === 'high' ? 0.28 : 0.22,
      luminanceThreshold: 3.4, luminanceSmoothing: 0.6, mipmapBlur: true, radius: 0.55, levels: cfg.tier === 'high' ? 6 : 4,
    });
    // one broken (not-a-number) pixel must not be spread into a black square by the glow
    const lm = bloom.luminancePass.fullscreenMaterial, k = 'vec4 texel=texture2D(inputBuffer,vUv);';
    if (lm.fragmentShader.includes(k)) lm.fragmentShader = lm.fragmentShader.replace(k, k + 'if(!(texel.r+texel.g+texel.b<1e6))texel=vec4(0.0);');
    else console.warn('glow: broken-pixel guard not fitted');
    effects.push(bloom);
  }

  // Sun light shafts (high tier only): a small emissive mesh at the sun position, occluded by scene depth,
  // radial-blurred at 1/2 res. Cost: light-mask render + copy + blur + 40-tap radial pass at half res.
  let godrays = null, sunMesh = null;
  if (cfg.godrays) {
    sunMesh = new THREE.Mesh(new THREE.SphereGeometry(110, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.85, 0.6), transparent: true, fog: false })); sunMesh.frustumCulled = false;
    sunMesh.frustumCulled = false;
    godrays = new GodRaysEffect(camera, sunMesh, {
      blendFunction: BlendFunction.ADD, samples: 40, density: 0.93, decay: 0.93, weight: 0.32, exposure: 0.5, clampMax: 0.7,
      resolutionScale: 0.4, kernelSize: KernelSize.SMALL, blur: true,
    });
    effects.push(godrays);
  }

  // WEATHER: water drops on the camera lens (refraction via mainUv, merged into this pass; not created on low tier)
  const lens = createLensDrops(cfg);
  if (lens) effects.push(lens);

  const tone = new GradeEffect({ exposure: 0.95, sat: FILM.sat, dither: cfg.taa ? 0 : 1 });
  effects.push(tone);
  composer.addPass(new EffectPass(camera, ...effects));

  // several frames put together into one sharp picture of full size (temporal.js); without it: smoothed edges (SMAA, on low FXAA) and sharpening
  let temporal = null; if (cfg.taa) { temporal = new TemporalPass(camera, { grain: U.uNz }); composer.addPass(temporal); }
  else if (cfg.smaa) composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: cfg.mobile ? SMAAPreset.MEDIUM : SMAAPreset.HIGH })));
  else if (cfg.fxaa) composer.addPass(new EffectPass(camera, new FXAAEffect()));
  // sharpening: always in the chain (switching it on/off must not rebuild anything), active only while the resolution is reduced
  const cas = temporal ? null : new CASEffect(0.8); if (cas) { cas.uniforms.get('uOn').value = cfg.sharpen ? 1 : 0; composer.addPass(new EffectPass(camera, cas)); }

  if (sunMesh) {
    const sd = sunDirection().multiplyScalar(4200);
    const render = composer.render.bind(composer);
    composer.render = (dt) => { sunMesh.position.copy(camera.position).add(sd); sunMesh.updateMatrixWorld(true); render(dt); };
  }
  if (temporal) { const render = composer.render.bind(composer); composer.render = (dt) => { temporal.begin(); try { render(dt); } finally { temporal.end(); } }; }
  // the size of it all: the picture on the screen has the size of the canvas, the scene is drawn `share` as wide and as high
  const size = new THREE.Vector2(), setSize = (share = 1) => {
    renderer.getDrawingBufferSize(size); const k = temporal ? share : 1, w = Math.max(16, Math.round(size.x * k)), h = Math.max(16, Math.round(size.y * k));
    for (const b of [composer.inputBuffer, composer.outputBuffer, composer.depthRenderTarget]) if (b) b.setSize(w, h); for (const p of composer.passes) p.setSize(w, h); if (temporal) temporal.setOut(size.x, size.y); U.uDrawn.value.set(w, h); const fine = temporal ? 0.8 * w / size.x : 1; U.uFine.value.set(fine, Math.log2(fine));
  };
  // smooth fades: the adaptive-quality controller eases these multipliers instead of toggling effects
  const bloomBase = bloom ? bloom.intensity : 0;
  const setMul = (aoM, bloomM, godM) => {
    if (ao) ao.uniforms.get('uStrength').value = 0.6 * aoM;
    if (bloom) bloom.intensity = bloom.hbOn ? bloomBase * bloomM : 0;
    if (godrays) godrays.blendMode.opacity.value = godrays.hbOn ? godM : 0;
  };
  // pause/resume heavy effects without rebuilding the chain (a rebuild = new buffers + shader compile = a visible glitch).
  // A paused effect skips its own render passes and is blended at zero, so it costs ~nothing.
  const gate = (fx) => { if (!fx) return; const up = fx.update.bind(fx); fx.hbOn = true; fx.update = (r, i, d) => { if (fx.hbOn) up(r, i, d); }; };
  gate(bloom); gate(godrays);
  const setActive = (w) => {
    if (bloom) bloom.hbOn = !!w.bloom;
    if (godrays) { godrays.hbOn = !!w.godrays; if (!w.godrays) godrays.blendMode.opacity.value = 0; }
  };
  const setSharpen = (on) => { if (cas) cas.uniforms.get('uOn').value = on ? 1 : 0; };
  const trackLens = (dt, rider, lean, sun, shot, k, wet = 1, airK = 1, mates = null) => { if (wetPass) wetPass.track(wet); if (mist) mist.k = airK; if (temporal) temporal.follow(rider); if (!lensPass) return; lensPass.track(dt, rider, lean, sun, shot, k, mates); if (ao) { const l = lensPass.u.uLens.value; ao.uniforms.get('uSoft').value.set(lensPass.enabled ? l.x : 0, l.y); } };
  // for the picture that is only made to see which programs it needs (warmup.js): everything in it that may ever be switched on
  const dry = (on) => { if (temporal) temporal.all = on; if (lensPass) lensPass.dry = lensPass.enabled = on; if (wetPass) wetPass.enabled = on; };
  return { composer, bloom, tone, ao, godrays, lens: lensPass, wet: wetPass, air: mist, temporal, setSize, trackLens, setMul, setActive, setSharpen, dry };
}
