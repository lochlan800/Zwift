// The trees of a made-up world. The game knows seven kinds of tree, each grown branch by branch (world/treegen.js) with a picture of its leaves
// (world/leaves.js). A world that wants others dresses some of these kinds anew before the first picture of them is made: another shape, other leaves,
// or flowers in place of leaves, with the light that falls through petals instead of through leaves. The real rides never come here.
import { KINDS, SHAPE } from '../world/treegen.js';
import { LOOK } from '../world/leaves.js';
import { DRESS, VARIANTS, VAR_OF, BARK_OF, measure } from '../world/treemesh.js';

const swap = (t, pairs) => { for (const [a, b] of pairs) t = t.split(a).join(b); return t; };
// light through a petal keeps its colour, light through a leaf turns yellow-green; iD.w says of every tree which of the two it has
const LEAF = ['vec3(1.14, 1.12, 0.46)', 'vec3(3.0, 5.2, 1.6)', 'vec3(0.21, 0.40, 0.08)', 'vec3(1.05, 1.03, 0.43)', 'vec3(0.08, 0.16, 0.03)'], PETAL = ['vec3(1.08, 0.88, 0.94)', 'vec3(0.95, 0.62, 0.74)', 'vec3(0.50, 0.24, 0.31)', 'vec3(1.06, 0.88, 0.94)', 'vec3(0.30, 0.15, 0.19)'];
function petals(bark) {
  return (t) => {
    const vert = t.includes('gl_Position'), flag = vert ? 'iD.w' : t.includes('varying vec4 vTint') ? '(1.0 - vTint.a)' : t.includes('varying vec2 vFn;') && t.includes('uLeafA') ? 'vFn.z' : 'vTint.a';
    if (!/uLeafA|uFarA|aO;|aRow|uBark|aL;/.test(t)) return t;
    if (t.includes('uBark') || t.includes('vThin') || t.includes('vec3 own = uKind.w')) return swap(t, [[': vec3(0.82)', `: uKind.w > 3.5 ? vec3(${bark.map((v) => v.toFixed(3)).join(', ')}) : vec3(0.82)`]]);
    const far = /varying vec3 vTint;/.test(t);
    t = swap(t, LEAF.map((a, i) => [a, `mix(${a}, ${PETAL[i]}, gPetal)`]));
    t = t.replace('aM.z), 1.0);', 'aM.z), 1.0 - iD.w);');
    if (far) t = swap(t, [['varying vec3 vTint;', 'varying vec4 vTint;'], ['vTint = iC.rgb;', 'vTint = vec4(iC.rgb, iD.w);'], ['mix(vec3(1.0), vTint, b.a)', 'mix(vec3(1.0), vTint.rgb, b.a)']]);
    t = swap(t, [['varying vec2 vFn;', 'varying vec3 vFn;'], ['vFn = vec2(vFine, 1.0 - smoothstep(0.5, 1.0, vFade));', 'vFn = vec3(vFine, 1.0 - smoothstep(0.5, 1.0, vFade), iD.w);']]);
    if (!t.includes('gPetal')) return t;
    return t.replace('#include <common>', '#include <common>\nfloat gPetal = 0.0;').replace(/void main\(\) \{/, () => `void main() {\n  gPetal = PETAL_FLAG;`).replace('PETAL_FLAG', far && !vert ? 'vTint.a' : flag);
  };
}

/** kinds: { oak: { grow, shape, look, bark, petals, seeds }, … } */
export function dressTrees({ kinds, bark = [0.46, 0.37, 0.36] }) {
  DRESS.on = true; DRESS.petals = {}; DRESS.text = petals(bark);
  for (const [k, d] of Object.entries(kinds)) {
    Object.assign(KINDS[k], d.grow); if (d.shape) SHAPE[k] = d.shape; if (d.look) Object.assign(LOOK[k], d.look); if (d.bark !== undefined) BARK_OF[k] = d.bark; if (d.petals) DRESS.petals[k] = 1;
    if (d.seeds) VAR_OF[k].forEach((v, i) => { VARIANTS[v][1] = d.seeds[i] ?? VARIANTS[v][1]; });
  }
  measure();
}
/** how wide a crown is at each height, t = 0 foot of the crown .. 1 top; widest at `at`, `flat` like a cap or round */
export const crown = (at, full) => (t) => (t < at ? Math.pow(Math.sin(Math.PI / 2 * (0.30 + 0.70 * t / at)), full) : Math.pow(Math.max(0, Math.cos(Math.PI / 2 * (t - at) / (1 - at))), full * 0.9) * 0.97 + 0.03);
