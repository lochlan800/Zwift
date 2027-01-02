// The trees of a made-up world. The game knows seven kinds of tree, each grown branch by branch (world/treegen.js) with a picture of its leaves
// (world/leaves.js). A world that wants others dresses some of these kinds anew before the first picture of them is made: another shape, other leaves,
// or flowers in place of leaves, with the light that falls through petals instead of through leaves. The real rides never come here.
import { KINDS, SHAPE } from '../world/treegen.js';
import { LOOK } from '../world/leaves.js';
import { WAKE, WAKE_GLSL } from './wake.js';
import { DRESS, VARIANTS, VAR_OF, BARK_OF, measure } from '../world/treemesh.js';

const swap = (t, pairs) => { for (const [a, b] of pairs) t = t.split(a).join(b); return t; };
// light through a petal keeps its colour, light through a leaf turns yellow-green; iD.w says of every tree which of the two it has
const LEAF = ['vec3(1.14, 1.12, 0.46)', 'vec3(3.0, 5.2, 1.6)', 'vec3(0.21, 0.40, 0.08)', 'vec3(1.05, 1.03, 0.43)', 'vec3(0.08, 0.16, 0.03)'], PETAL = ['vec3(1.08, 0.88, 0.94)', 'vec3(0.95, 0.62, 0.74)', 'vec3(0.50, 0.24, 0.31)', 'vec3(1.06, 0.88, 0.94)', 'vec3(0.30, 0.15, 0.19)'];
// a tree that is still asleep has small dark buds in place of its blossom. Where the wave passes it lights up for a moment
const BUD = '\nfloat gWake = 1.0; vec3 budTint(float a) { return mix(vec3(0.52, 0.30, 0.31), vec3(1.0), a) * (1.0 + 3.2 * a * (1.0 - a)); }';
/** green: a bush that sleeps is a green bush, and waking it bursts into flower (otherwise it is bare and in bud). green: what turns the colour of its flowers into that of leaves */
const LEAFY = (green) => `\nfloat gWake = 1.0; vec3 budTint(float a) { return mix(vec3(${green.map((v) => v.toFixed(3)).join(', ')}), vec3(1.0), a) * (1.0 + 1.6 * a * (1.0 - a)); }`;
// (the picture of a whole tree far off: most of its blossom is not there yet, and the twigs show)
const BARE = 'vec4 b = texture2D(uFarB, vUv); if (gWake < 0.99 && b.a > 0.5) { vec2 tx = vUv * vec2(textureSize(uFarA, 0)); tx = floor(tx / exp2(ceil(log2(max(1.0, 1.3 * max(length(dFdx(tx)), length(dFdy(tx)))))))); if (fract(sin(dot(tx, vec2(12.9898, 78.233))) * 43758.5453) > mix(0.20, 1.0, gWake)) discard; }';
function petals(bark, green = null) {
  const BUD_ = green ? LEAFY(green) : BUD, BARE_ = green ? 'vec4 b = texture2D(uFarB, vUv);' : BARE, small = green ? '0.84 + 0.10 * bud' : 'bud < 0.46 ? 0.17 + 0.2 * bud : 0.0';
  return (t) => {
    const vert = t.includes('gl_Position'), flag = vert ? 'iD.w' : t.includes('varying vec4 vTint') ? '(1.0 - vTint.a)' : t.includes('varying vec2 vFn;') && t.includes('uLeafA') ? 'vFn.z' : 'vTint.a';
    if (!/uLeafA|uFarA|aO;|aRow|uBark|aL;/.test(t)) return t;
    if (t.includes('uBark') || t.includes('vThin') || t.includes('vec3 own = uKind.w')) return swap(t, [[': vec3(0.82)', `: uKind.w > 3.5 ? vec3(${bark.map((v) => v.toFixed(3)).join(', ')}) : vec3(0.82)`]]);
    const far = /varying vec3 vTint;/.test(t);
    t = swap(t, LEAF.map((a, i) => [a, `mix(${a}, ${PETAL[i]}, gPetal)`]));
    t = t.replace('aM.z), 1.0);', 'aM.z), 1.0 - iD.w);');
    if (far) t = swap(t, [['varying vec3 vTint;', 'varying vec4 vTint;'], ['vTint = iC.rgb;', 'vTint = vec4(iC.rgb, iD.w > 0.5 ? 0.5 + 0.5 * awakeAt(iA.xz, 12.0) : 0.0);'], ['mix(vec3(1.0), vTint, b.a)', 'mix(vec3(1.0), vTint.rgb * budTint(gWake), b.a)'], ['vec4 b = texture2D(uFarB, vUv);', BARE_]]);
    t = swap(t, [['varying vec2 vFn;', 'varying vec3 vFn;'], ['vFn = vec2(vFine, 1.0 - smoothstep(0.5, 1.0, vFade));', 'vFn = vec3(vFine, 1.0 - smoothstep(0.5, 1.0, vFade), iD.w);']]);
    if (vert && t.includes('float len = length(aO) * iB.z;')) t = t.replace('float len = length(aO) * iB.z;', 'float len = length(aO) * iB.z; gWake = iD.w > 0.5 ? awakeAt(p.xz, 6.0) : 1.0; float bud = fract(aM.y * 57.31 + aM.w * 9.7); grow *= mix(' + small + ', 1.0, smoothstep(0.0, 1.0, clamp(gWake * 1.35 - 0.35 * bud, 0.0, 1.0)));').replace('aM.z), 1.0 - iD.w);', 'aM.z) * budTint(gWake), 1.0 - iD.w);');
    if (vert) t = t.replace('void main() {', `${WAKE_GLSL}${BUD_}\nvoid main() {`);
    if (!t.includes('gPetal')) return t;
    return t.replace('#include <common>', `#include <common>\nfloat gPetal = 0.0;${vert || !far ? '' : BUD_}`).replace(/void main\(\) \{/, () => `void main() {\n  gPetal = PETAL_FLAG;`).replace('PETAL_FLAG', far && !vert ? 'step(0.25, vTint.a); gWake = vTint.a > 0.25 ? clamp(vTint.a * 2.0 - 1.0, 0.0, 1.0) : 1.0' : flag);
  };
}

/** kinds: { oak: { grow, shape, look, bark, petals, seeds }, … } */
export function dressTrees({ kinds, bark = [0.46, 0.37, 0.36], green = null }) {
  DRESS.on = true; DRESS.uniforms = WAKE; DRESS.petals = {}; DRESS.text = petals(bark, green);
  for (const [k, d] of Object.entries(kinds)) {
    Object.assign(KINDS[k], d.grow); if (d.shape) SHAPE[k] = d.shape; if (d.look) Object.assign(LOOK[k], d.look); if (d.bark !== undefined) BARK_OF[k] = d.bark; if (d.petals) DRESS.petals[k] = 1;
    if (d.seeds) VAR_OF[k].forEach((v, i) => { VARIANTS[v][1] = d.seeds[i] ?? VARIANTS[v][1]; });
  }
  measure();
}
/** how wide a crown is at each height, t = 0 foot of the crown .. 1 top; widest at `at`, `flat` like a cap or round */
export const crown = (at, full) => (t) => (t < at ? Math.pow(Math.sin(Math.PI / 2 * (0.30 + 0.70 * t / at)), full) : Math.pow(Math.max(0, Math.cos(Math.PI / 2 * (t - at) / (1 - at))), full * 0.9) * 0.97 + 0.03);
