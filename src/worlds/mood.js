// What the light is like in a made-up world: where the sun stands and what colour it has, the colours of the sky, how much haze there is.
// main.js gives it to world/sky.js and world/weather.js before anything is drawn. The real rides have none of this: they keep the sky they always had.

const V = (c) => `vec3(${c.map((v) => (+v).toFixed(4)).join(', ')})`, F = (v) => (+v).toFixed(4);

/** the clear sky, as shader text that takes the place of skyBase() in world/sky.js
 *  top: overhead; rise: what the horizon adds; fall: how high up that reaches (r, g, b); halo: how much brighter the sun's half is; glow: haze round the sun;
 *  low: the air low down on the sun's side; far: the same on the other side */
export const clearSky = ({ top, rise, fall, halo = 1.35, glow = [1, 0.9, 0.72], near = 0.62, wide = 0.16, low, lowK = 0.62, lowH = 0.11, far = null, farK = 0, farH = 0.16 }) => /* glsl */`vec3 skyBase(vec3 d) {
  float y = max(d.y, 0.0), g = acos(clamp(dot(d, uSun), -1.0, 1.0));
  vec3 col = ${V(top)} + ${V(rise)} * vec3(exp(-y / ${F(fall[0])}), exp(-y / ${F(fall[1])}), exp(-y / ${F(fall[2])}));
  float w = exp(-g * g / 0.52), m = exp(-g / 0.20); col *= 1.0 + ${F(halo)} * w; col += ${V(glow)} * (${F(wide)} * w + ${F(near)} * m);
  float away = smoothstep(0.35, -0.9, dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)));
  ${far ? `col = mix(col, ${V(far)}, exp(-pow((y - ${F(farH)}) / ${F(farH * 0.9)}, 2.0)) * away * ${F(farK)});` : ''}
  col = mix(col, ${V(low)}, exp(-y / ${F(lowH)}) * exp(-g * g / 0.9) * ${F(lowK)});
  return col * uScale;
}`;

/** the sky's text with a world's own colours put in (text: SKY_COMMON of world/sky.js) */
export function skyText(text, mood) {
  if (!mood) return text; let t = text; const put = (a, b) => { const n = t.replace(a, b); if (n === t) throw new Error('sky: nothing to put a mood into'); t = n; };
  if (mood.sky) put(/vec3 skyBase\(vec3 d\) \{[\s\S]*?\n\}/, () => clearSky(mood.sky));
  if (mood.clouds) { const c = mood.clouds; put('mix(vec3(0.70, 0.78, 0.96), vec3(1.0, 0.975, 0.93), smoothstep(0.45, 1.15, l))', `mix(${V(c.shade)}, ${V(c.lit)}, smoothstep(0.45, 1.15, l))`); put('c * vec3(1.06, 0.97, 0.84)', `c * ${V(c.gold || [1.06, 0.97, 0.84])}`); }
  if (mood.over) t += mood.over;   // vec3 moodSky(vec3 d, vec3 col): what else there is up there, in front of the clouds
  return t;
}
