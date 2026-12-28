import { GRID_GLSL, OCC_GLSL } from './shared.js';
import { MAS } from './masonry.js';

// The light paints (render/lite.js) of water, hedges, bushes, field walls and garden walls. The full ones are in water.js, vegbush.js, walls.js and streetlife.js.

const PHOTO = 'precision highp sampler2DArray; uniform sampler2DArray uMCol; uniform sampler2D uNoise;\n', CUT = 'if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;';
const over = (r, g, b) => `vec3(${(1 / r).toFixed(3)}, ${(1 / g).toFixed(3)}, ${(1 / b).toFixed(3)})`, HEDGE = `(vec3(0.052, 0.083, 0.021) * ${over(0.0655, 0.0985, 0.0278)})`;   // (one over the photographs' average colours: masonry.js)

// ---------------------------------------------------------------- water
export const WATER_LITE = {
  matt: true,
  pars: `varying vec4 vB; varying vec3 vFl; uniform sampler2D uNoise; uniform highp sampler2D uHeight; uniform float uTime, uRain;
${GRID_GLSL}
float topAt(vec2 p) { return texelFetch(uHeight, ivec2(clamp((p - uGridOrigin) / uGridRes + 0.5, vec2(0.0), uGridSize - 1.0)), 0).r + textureLod(uShadowBake, gridUV(p), 0.0).b * 51.0; }
`,
  paint: /* glsl */`
    vec3 w = vAerialWorld, V = w - cameraPosition; float dist = length(V), t = uTime, r = vFl.z, deep = 1.2, e = 0.0; V /= max(dist, 1e-3); bool beck = vB.w > 0.0; vec2 q = vB.xy, T = normalize(vFl.xy + 1e-6), A = vec2(T.y, -T.x), s; vec4 a, b;
    if (beck) { a = texture2D(uNoise, vec2(q.x - t * 0.62, q.y * 1.3) / 3.6); b = texture2D(uNoise, vec2(q.x - t * 0.30, q.y) / 1.7 + 0.41); vec2 g = (a.ba - 0.5) * 0.30 + (b.ba - 0.5) * 0.22; s = (T * g.x + A * g.y) * mix(0.35, 1.5, r); e = abs(q.y) / max(vB.z, 0.2); deep = vB.w * (1.0 - e * e) + (b.g - 0.5) * 0.07; }
    else { a = texture2D(uNoise, w.xz / 11.0 + t * vec2(0.012, 0.007)); b = texture2D(uNoise, vec2(w.x * 0.8 + w.z * 0.6, w.z * 0.8 - w.x * 0.6) / 4.3 - t * vec2(0.013, 0.021)); s = ((a.ba - 0.5) * 0.16 + (b.ba - 0.5) * 0.10) * (0.5 + a.r); }
    s *= 1.0 - smoothstep(25.0, 260.0, dist) * 0.75; s += (b.rg - 0.5) * 0.12 * uRain; vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
    vec3 sun = uLSun * ltSunAt(vLb.x, vLb.y), in_ = sun * (uSunDir.y + 0.12) + uSkyAmb * 0.8, bed = (beck ? vec3(0.083, 0.072, 0.050) : vec3(0.088, 0.070, 0.046)) * (0.65 + 0.7 * texture2D(uNoise, w.xz / 0.9 + s).a);
    vec3 ext = exp(-max(deep, 0.0) * vec3(5.0, 5.4, 9.0)), col = in_ * (bed * ext + vec3(0.033, 0.031, 0.016) * (1.0 - ext));
    vec3 R = reflect(V, N); R.y = abs(R.y) + 0.015; float c = clamp(-dot(V, N), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - c, 5.0), open = 1.0;
    { vec3 p = w + R * 5.0; open = smoothstep(-0.5, 0.5, p.y - topAt(p.xz)); p = w + R * 15.0; open = min(open, smoothstep(-1.0, 1.0, p.y - topAt(p.xz))); p = w + R * 42.0; open = min(open, smoothstep(-2.2, 2.2, p.y - topAt(p.xz))); }
    if (beck) open *= mix(0.25, 1.0, smoothstep(0.2, 0.9, R.y));
    vec3 sky = skyLUT(R); sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), sky, 0.45);
    col = mix(col, mix(vec3(0.034, 0.050, 0.017) * (uLSun * 0.40 + uSkyAmb * 0.8) * (0.55 + 0.9 * a.g), sky, open), F);
    col += sun * min(pow(max(dot(N, normalize(uSunDir - V)), 0.0), 420.0) * 6.0, 8.0);
    if (beck) { col = mix(col, vec3(0.42) * in_, smoothstep(0.52, 0.72, a.g * 0.6 + b.a * 0.4) * smoothstep(0.35, 1.0, r) * 0.34); col = mix(bed * 0.55 * in_, col, smoothstep(0.0, 0.04, deep)); }
    diffuseColor.rgb = vec3(0.0); totalEmissiveRadiance = col; ltAO = 0.0;`,
};

// ---------------------------------------------------------------- hedges and bushes: light also comes through the leaves when one looks towards the sun
const V_GLOW = 'varying float vGl;\n', V_GLOW_END = '{ float b = max(dot(normalize(vAerialWorld - cameraPosition), uSunDir), 0.0); vGl = 0.55 * b * b + 0.22 * max(-dot(ltNw, uSunDir), 0.0); }';
const LEAF_LIGHT = (amb) => `${amb} vec3 light = uLSun * (ltK * ltSunAt(vLb.x, vLb.y)) * (nl + vGl * ltG * vec3(1.55, 1.30, 0.45)) + amb * ltAO;`;
export const BUSH_LITE = {
  matt: true, vpars: V_GLOW, vend: V_GLOW_END,
  pars: `${OCC_GLSL} ${PHOTO} varying vec3 vHg; ${V_GLOW} float ltG = 1.0;\n`,
  paint: /* glsl */`
    if (vHg.z > 1.5 && vHg.z < 2.5) { float h = vHg.x; diffuseColor.rgb = (h < 0.28 ? vec3(0.62, 0.60, 0.55) : h < 0.52 ? vec3(0.52, 0.17, 0.25) : h < 0.68 ? vec3(0.36, 0.05, 0.05) : h < 0.84 ? vec3(0.24, 0.17, 0.42) : vec3(0.62, 0.42, 0.05)) * vColor.rgb; ltG = 0.0; }
    else if (vHg.z > 0.5) { vec4 h = texture(uMCol, vec3(vHg.x / 1.6, vHg.y / -1.6, ${MAS.hedge}.0)); diffuseColor.rgb = h.rgb * ${HEDGE} * vColor.rgb * (0.82 + 0.4 * texture2D(uNoise, vAerialWorld.xz / 3.7).g); ltAO = mix(0.30, 1.0, smoothstep(0.10, 0.75, h.a)); ltK = 0.36 + 0.64 * ltAO; ltG = h.a; }
    else {
      #include <map_fragment>
      #include <color_fragment>
      if (diffuseColor.a < 0.42) discard;
    }
    ${CUT}`,
  light: LEAF_LIGHT('amb = max(uL0 + vLn.xyz, vec3(0.0)); nl = max(vLn.w, 0.0);'),   // (cards take the light of the bush they stand on, whichever side is seen)
};

// ---------------------------------------------------------------- walls and fences between the fields
export const WALLS_LITE = {
  matt: true, vpars: V_GLOW, vend: V_GLOW_END,
  pars: (fence) => `${OCC_GLSL} ${PHOTO} varying vec4 vWl; varying float vAr; ${V_GLOW} float ltG = 0.0; ${fence}\n`,
  paint: /* glsl */`
    int t = int(vWl.z + 0.5); vec4 n = texture2D(uNoise, vAerialWorld.xz / 1.3 + vAerialWorld.y * 0.4); vec3 c;
    if (t == 0) {
      vec4 h = texture(uMCol, vec3(vWl.x * 0.5, vAr * -0.5, ${MAS.hedge}.0)); if (h.a < 0.50 * smoothstep(0.72, 1.0, vWl.y)) discard;
      float low = smoothstep(0.0, 0.45, vWl.y), o = mix(0.30, 1.0, smoothstep(0.10, 0.75, h.a)); c = h.rgb * ${HEDGE} * mix(vec3(0.78, 0.86, 0.76), vec3(1.30, 1.16, 0.94), n.g * 0.6 + vWl.w * 0.4) * mix(0.42, 1.0, low); ltAO = mix(0.5, 1.0, low) * o; ltK = mix(0.55, 1.0, o); ltG = h.a;
    } else if (t == 1 || t == 3) {
      bool dry = t == 1, top = vWl.y > (dry ? 0.99 : 1.175); vec4 h = texture(uMCol, top ? vec3(vWl.x, -vAr, 9.6) * 0.625 : dry ? vec3(vec2(vWl.x + vWl.w * 7.0, -vAr) / 2.9, ${MAS.rubble}.0) : vec3(vec2(vWl.x + vWl.w * 7.0, -vAr) / 1.62, ${MAS.pitch}.0));
      c = (dry ? vec3(0.170, 0.152, 0.120) : vec3(0.262, 0.222, 0.155)) * h.rgb * (top ? ${over(0.2731, 0.2515, 0.1885)} : dry ? ${over(0.2307, 0.1924, 0.1310)} : ${over(0.4500, 0.3498, 0.2475)}) * (0.84 + 0.30 * vWl.w);
      float soot = texture2D(uNoise, vec2(vWl.x * 0.13, vAr * 0.21) + vWl.w * 7.0).g; c *= 1.0 - 0.46 * smoothstep(0.38, 0.72, soot * 0.6 + n.r * 0.4); float foot = 1.0 - smoothstep(0.0, 0.14 + 0.40 * n.g, vWl.y); c *= mix(vec3(1.0), vec3(0.50, 0.60, 0.42), foot * 0.85);
      c = mix(c, vec3(0.066, 0.082, 0.024) * (0.7 + 0.6 * n.b), smoothstep(0.50, 0.68, n.g * 0.65 + soot * 0.35) * (top ? 0.75 : 0.22)); ltAO = mix(0.5, 1.0, smoothstep(0.05, 0.6, h.a)) * (0.55 + 0.45 * smoothstep(-0.05, 0.40, vWl.y));
    } else if (t == 4) { c = mix(vec3(0.218, 0.199, 0.156), vec3(0.093, 0.066, 0.036), smoothstep(0.35, 0.75, n.g)) * (0.62 + 0.55 * n.a) * (0.85 + 0.25 * vWl.w); }
    else { if (fenceGap(vWl.xy)) discard; c = vec3(0.148, 0.119, 0.076) * (0.62 + 0.5 * texture2D(uNoise, vec2(vWl.x * 0.11, vWl.y * 3.1)).r) * (0.85 + 0.3 * n.g); }
    diffuseColor.rgb = c; ${CUT}`,
  light: LEAF_LIGHT(''),
};

// ---------------------------------------------------------------- walls of gardens and yards (vWk: kind, number, 1 on the coping, its foot)
const V_GW = 'flat varying vec4 vGt; varying vec4 vGp; flat varying float vGh;\n';   // colour over the photograph's average, the photograph; place on it, metres up, along; strength of soot
export const GARDEN_LITE = {
  matt: true, vpars: V_GW + 'float gwH(float n) { return fract(sin(n * 127.1) * 43758.5453); }\n',
  vend: /* glsl */`
  {
    vec3 A = normalize(vAx), w = vAerialWorld; bool flat_ = abs(ltNw.y) > 0.6; vec3 T = flat_ ? A : normalize(vec3(ltNw.z, 0.0, -ltNw.x) + 1e-5); vec2 p = vec2(dot(w.xz, T.xz), flat_ ? dot(w.xz, vec2(-A.z, A.x)) : w.y);
    int kind = vWk.x > 0.9 ? 1 : int(vWk.x * 4.0 + 0.5); float id = vWk.x > 0.9 ? 7.0 : vWk.y, h = gwH(id + 1.0); bool cope = vWk.z > 0.5;
    vec3 t = kind == 0 ? vec3(0.170, 0.152, 0.120) : kind == 1 ? vec3(0.262, 0.222, 0.155) : kind == 2 ? vec3(0.205, 0.108, 0.076) : vec3(0.38, 0.365, 0.325); t *= (0.80 + 0.36 * h) * mix(vec3(1.05, 1.0, 0.93), vec3(0.95, 1.0, 1.06), gwH(id * 1.7 + 2.0));
    if (cope && kind == 2 && h < 0.55) t = vec3(0.27, 0.247, 0.20);
    int l = cope || kind == 3 ? ${MAS.dash} : kind == 0 ? ${MAS.rubble} : kind == 1 ? ${MAS.pitch} : ${MAS.brick}; vec2 S = l == ${MAS.dash} ? vec2(1.7) : kind == 0 ? vec2(2.9) : kind == 1 ? vec2(1.62) : vec2(1.42, 1.50);
    vGt = vec4(t * (l == ${MAS.dash} ? ${over(0.2731, 0.2515, 0.1885)} : kind == 0 ? ${over(0.2307, 0.1924, 0.1310)} : kind == 1 ? ${over(0.4500, 0.3498, 0.2475)} : ${over(0.2766, 0.1379, 0.0858)}), float(l)); vGp = vec4(vec2(p.x + id * 0.37, -p.y) / S, w.y - vWk.w - 0.2, p.x); vGh = kind == 2 ? 0.30 : kind == 3 ? 0.18 : 0.46;
  }`,
  pars: `${OCC_GLSL} ${PHOTO} varying vec4 vWk; varying vec3 vAx; ${V_GW}`,
  paint: /* glsl */`
    vec4 h = texture(uMCol, vec3(vGp.xy, vGt.w)), n = texture2D(uNoise, vec2(vGp.w, vGp.z) / 1.9 + vWk.y * 0.071); vec3 c = vGt.rgb * h.rgb; float top = step(0.5, vWk.z);
    c *= 1.0 - vGh * smoothstep(0.38, 0.72, n.g * 0.6 + n.r * 0.4) - 0.1 * top; float foot = 1.0 - smoothstep(0.0, 0.14 + 0.40 * n.g, vGp.z); c *= mix(vec3(1.0), vec3(0.50, 0.60, 0.42), foot * 0.85);
    if (top > 0.5) c *= 1.0 - 0.5 * step(0.97, abs(fract(vGp.w / 0.72) * 2.0 - 1.0)); c = mix(c, vec3(0.066, 0.082, 0.024) * (0.7 + 0.6 * n.b), smoothstep(0.52, 0.70, n.g * 0.65 + n.b * 0.35) * mix(0.22, 0.75, top));
    ltAO = mix(mix(0.5, 1.0, smoothstep(0.05, 0.6, h.a)), 1.0, top) * (0.55 + 0.45 * smoothstep(-0.05, 0.40, vGp.z)); diffuseColor.rgb = c; ${CUT}`,
};
