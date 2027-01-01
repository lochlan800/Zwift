import * as THREE from 'three';
import { GRAIN_GLSL } from '../world/shared.js';

// Softer, cleaner edges for the shadows of the sun, for every material (three.js' own reading of the shadow picture is replaced):
//  - more readings than the five three.js takes (the pattern showed as dots in the half shade)
//  - each reading is compared with the height the surface itself has at that place, not with one height for all of them. A wall that the sun
//    only strokes no longer throws a woven pattern of shade on itself.
// setShadeTaps(n) before the first material is built; the number stands in the shader as HB_TAPS.
const C = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[C]; let ok = false, text = src;
const swap = (from, to) => { if (!text.includes(from)) { ok = false; return; } text = text.replace(from, () => to); };
{
  ok = true; const a = src.indexOf('shadow = (\n'), b = src.indexOf(') * 0.2;', a);
  if (a < 0 || b < 0) ok = false; else text = `${src.slice(0, a)}
				float hbB = min((abs(hbSlope.x) + abs(hbSlope.y)) * texelSize.x * 0.9, hbDeep * 0.30); shadow = 0.0;
				for (int i = 0; i < HB_TAPS; i++) { vec2 o = vogelDiskSample(i, HB_TAPS, phi) * radius;
					#ifdef HB_GO   // (a road ridden over at speed: shared.js, GO_GLSL)
						o += hbGoS * (fract(float(i) * 0.618034 + phi * 0.11141) - 0.5);
					#endif
					float dz = clamp(dot(o, hbSlope), -hbDeep, hbDeep);
					#ifdef USE_REVERSED_DEPTH_BUFFER
						shadow += texture(shadowMap, vec3(shadowCoord.xy + o, shadowCoord.z + dz + hbB));
					#else
						shadow += texture(shadowMap, vec3(shadowCoord.xy + o, shadowCoord.z + dz - hbB));
					#endif
				} shadow /= float(HB_TAPS);${src.slice(b + 8)}`;
  swap('float interleavedGradientNoise(', `${GRAIN_GLSL}
		#ifndef HB_TAPS
		#define HB_TAPS 8
		#endif
		#define HB_SPREAD 0.3
		vec2 hbSlope = vec2(0.0); float hbDeep = 0.0;
		#ifdef HB_GO
		vec3 hbGo = vec3(0.0); vec2 hbGoS = vec2(0.0);
		#endif
		   // how the height of the surface changes across the shadow picture; 1.6 m in its units
		float interleavedGradientNoise(`);
  // where several frames are put together (uNz moves on) the ring of readings turns by the golden angle from frame to frame, nearly the same for all pixels: no grain, and together one soft edge
  text = text.replaceAll('interleavedGradientNoise( gl_FragCoord.xy )', 'fract(interleavedGradientNoise( gl_FragCoord.xy ) * (uNz > 0.0 ? HB_SPREAD : 1.0) + uNz * 0.1105955)');
  swap('vec4 cascade = sunShadowCascade[ cascadeOffset + i ];', `vec4 cascade = sunShadowCascade[ cascadeOffset + i ];
				#if defined( STANDARD ) && defined( SHADOWMAP_TYPE_PCF )
				{ mat3 hbM = mat3(sunShadowMatrix[cascadeOffset + i]);
				#ifdef HB_GO
					hbGoS = (hbM * hbGo).xy;
				#endif
				vec3 a = hbM * hbPx, b = hbM * hbPy; float d = a.x * b.y - a.y * b.x; hbDeep = 1.6 * length(vec3(hbM[0].z, hbM[1].z, hbM[2].z));
					hbSlope = d != 0.0 ? vec2(b.y * a.z - a.y * b.z, a.x * b.z - b.x * a.z) / d : vec2(0.0); }
				#endif`);
  swap('float viewDepth = vSunShadowWorldPosition.w;', `float viewDepth = vSunShadowWorldPosition.w;
			#if defined( STANDARD ) && defined( SHADOWMAP_TYPE_PCF )
			vec3 hbPx = (vec4(dFdx(-vViewPosition), 0.0) * viewMatrix).xyz, hbPy = (vec4(dFdy(-vViewPosition), 0.0) * viewMatrix).xyz;
			#endif`);
}
if (ok) THREE.ShaderChunk[C] = text; else console.warn('shadow filter not fitted');
export function setShadeTaps(n) { THREE.ShaderChunk[C] = THREE.ShaderChunk[C].replace(/#define HB_TAPS \d+/, `#define HB_TAPS ${n}`); }
