import * as THREE from 'three';
import { sent } from '../render/diet.js';

// Old painted advertisements, half worn away, on the blank gables that face an oncoming rider, and one big new mural.
// Every name is made up. Eight in one picture, four across and two down; the paint is laid on the bricks by housepaint.js.
const W = 512, H = 352, SERIF = 'Georgia, "Times New Roman", serif', SANS = '"Arial Narrow", Arial, Helvetica, sans-serif';
export const SIGN_ASPECT = W / H, SIGNS = 8;
// panel colour (or none: letters straight on the wall), then lines: [text, height, colour, font, letter spacing]
const LIST = [
  ['#1b1d22', [['A. HINCHLIFFE', 74, '#e8dcc0', 'bold ' + SERIF], ['& SONS', 44, '#d9b25a', 'italic ' + SERIF], ['DRAPERS · HATTERS', 48, '#e8dcc0', 'bold ' + SANS], ['ESTABLISHED 1884', 30, '#d9b25a', SANS]]],
  ['#17355a', [['DRINK', 46, '#f0e6cc', 'italic bold ' + SERIF], ['CALDER VALE', 72, '#f0e6cc', 'bold ' + SERIF], ['TEA', 92, '#e9b64a', 'bold ' + SERIF], ['A CUP ABOVE THE REST', 30, '#f0e6cc', SANS]]],
  ['#d8c9a0', [["BROOK'S", 82, '#7c1f1a', 'bold ' + SERIF], ['CYCLE WORKS', 66, '#1d2430', 'bold ' + SANS], ['TYRES · LAMPS · REPAIRS', 38, '#7c1f1a', 'bold ' + SANS], ['CYCLES FOR HIRE', 32, '#1d2430', 'italic ' + SERIF]]],
  [null, [['J. T. MARSDEN', 70, '#efe9da', 'bold ' + SANS], ['COAL & COKE', 88, '#efe9da', 'bold ' + SANS], ['DELIVERED DAILY', 44, '#efe9da', 'bold ' + SANS]]],
  ['#c98f2e', [['THE PEOPLE’S', 44, '#20160c', 'italic bold ' + SERIF], ['BREAD', 118, '#20160c', 'bold ' + SERIF], ['BAKED ON THE PREMISES', 36, '#5b1712', 'bold ' + SANS]]],
  ['#20482f', [['FRESH', 40, '#f1e4cf', 'italic bold ' + SERIF], ['RHUBARB', 92, '#eba6a4', 'bold ' + SERIF], ['GROWN BY CANDLELIGHT', 38, '#f1e4cf', 'bold ' + SANS], ['JANUARY TO MARCH', 30, '#eba6a4', SANS]]],
  [null, [['LOCKWOOD & CO', 64, '#efe9da', 'bold ' + SERIF], ['WOOL & WORSTED', 60, '#efe9da', 'bold ' + SANS], ['SUITS TO MEASURE', 40, '#efe9da', 'italic bold ' + SERIF]]],
];
// the mural: hills, a low sun and a rider going for it
function mural(g) {
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#16456e'); sky.addColorStop(0.55, '#e58a4a'); sky.addColorStop(1, '#f3c76a'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fbe6a2'; g.beginPath(); g.arc(372, 176, 62, 0, 7); g.fill();
  for (const [c, y, a, f, s] of [['#8c5a78', 214, 26, 0.011, 1], ['#4d4a74', 244, 30, 0.014, 2.4], ['#223a5c', 282, 22, 0.018, 4.1], ['#12263c', 318, 12, 0.03, 5]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + a * Math.sin(x * f + s) + a * 0.4 * Math.sin(x * f * 2.7 + s)); g.lineTo(W, H); g.fill(); }
  // rider and bike, seen from the side
  const X = 176, Y = 262, L = (c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(X + q[0], Y + q[1]) : g.moveTo(X + q[0], Y + q[1]))); g.stroke(); };
  for (const x of [-58, 62]) { g.strokeStyle = '#f5efe2'; g.lineWidth = 6; g.beginPath(); g.arc(X + x, Y + 20, 40, 0, 7); g.stroke(); }
  L('#f5efe2', 7, [-58, 20], [-34, -32], [36, -36], [2, 20], [-58, 20]); L('#f5efe2', 7, [-34, -32], [2, 20]); L('#f5efe2', 7, [62, 20], [34, -46]); L('#f5efe2', 6, [34, -46], [54, -50], [58, -38]);
  L('#10202f', 16, [-38, -44], [6, -18], [-4, 30], [12, 34]); L('#24465f', 15, [-38, -44], [2, -30], [14, 8], [26, 14]); L('#d8442f', 30, [-34, -54], [12, -92]); L('#e9b98e', 10, [16, -90], [34, -62], [54, -52]);
  g.fillStyle = '#e9b98e'; g.beginPath(); g.arc(X + 34, Y - 108, 14, 0, 7); g.fill(); g.fillStyle = '#f7f2e4'; g.beginPath(); g.ellipse(X + 30, Y - 116, 22, 13, 0.25, 0, 7); g.fill();
  g.fillStyle = '#f7f2e4'; g.textAlign = 'left'; g.textBaseline = 'middle'; for (const [t, s, y] of [['HORBURY', 58, 50], ['RIDES EVERY DAY', 28, 92]]) { g.font = `bold ${s}px ${SANS}`; const k = Math.min(1, 222 / g.measureText(t).width); g.save(); g.translate(258, y); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); }
}
let picture = null;
export function ghostPicture() {
  if (picture) return picture; const c = document.createElement('canvas'); c.width = W * 4; c.height = H * 2; const g = c.getContext('2d');
  LIST.forEach(([panel, lines], i) => {
    g.save(); g.translate((i % 4) * W, Math.floor(i / 4) * H); g.beginPath(); g.rect(2, 2, W - 4, H - 4); g.clip();
    if (panel) { g.fillStyle = panel; g.fillRect(4, 4, W - 8, H - 8); g.strokeStyle = lines[0][2]; g.lineWidth = 5; g.strokeRect(18, 18, W - 36, H - 36); }
    const gap = 14, tall = lines.reduce((s, l) => s + l[1] * 0.86 + gap, -gap); let y = (H - tall) / 2; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const [text, size, col, font] of lines) { const k = font.search(/["A-Z]/); g.font = `${font.slice(0, k)}${size}px ${font.slice(k)}`; const w = g.measureText(text).width, s = Math.min(1, (W - 62) / w); y += size * 0.80; g.save(); g.translate(W / 2, y); g.scale(s, 1); if (!panel) { g.fillStyle = 'rgba(20,18,16,0.75)'; g.fillText(text, 4 / s, 4); } g.fillStyle = col; g.fillText(text, 0, 0); g.restore(); y += size * 0.06 + gap; }
    g.restore();
  });
  g.save(); g.translate(3 * W, H); g.beginPath(); g.rect(2, 2, W - 4, H - 4); g.clip(); mural(g); g.restore();
  picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.flipY = false; picture.anisotropy = 8; picture.generateMipmaps = true; picture.minFilter = THREE.LinearMipmapLinearFilter; return sent(picture);
}
export const GHOST_GLSL = /* glsl */`
uniform sampler2D uGhost;
// q: 0..1 across and up the sign, id: which one
vec4 ghostSign(vec2 q, float id, vec2 gx, vec2 gy) { vec2 k = vec2(0.25, 0.5); return textureGrad(uGhost, (vec2(mod(id, 4.0), floor(id * 0.25)) + vec2(q.x, 1.0 - q.y)) * k, vec2(gx.x, -gx.y) * k, vec2(gy.x, -gy.y) * k); }
`;
