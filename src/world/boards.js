import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial, OCC_GLSL } from './shared.js';

// Things in the street with writing on them: chalk boards on the pavement, signs that hang from an iron bracket, the long board over a pub.
// All the names are made up. One picture holds them all: eight squares (four across, two down) and two long boards under them.
const T = 256, SERIF = 'Georgia, "Times New Roman", serif', HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Trebuchet MS", cursive', SANS = 'Arial, Helvetica, sans-serif';
const CW = T * 4, CH = T * 2 + 192;
const fit = (g, text, size, style, font, most) => { g.font = `${style} ${size}px ${font}`; const w = g.measureText(text).width; return Math.min(1, most / w); };
const line = (g, text, x, y, size, style, font, most, col) => { const k = fit(g, text, size, style, font, most); g.save(); g.translate(x, y); g.scale(k, 1); g.fillStyle = col; g.fillText(text, 0, 0); g.restore(); };
let picture = null;
function boardPicture() {
  if (picture) return picture; const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const tile = (i, f) => { g.save(); g.translate((i % 4) * T, Math.floor(i / 4) * T); g.beginPath(); g.rect(0, 0, T, T); g.clip(); f(); g.restore(); };
  const chalk = (rows, extra) => { g.fillStyle = '#1b1f1e'; g.fillRect(0, 0, T, T); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(210,215,210,${0.012 + 0.02 * ((k * 7) % 5) / 5})`; g.fillRect((k * 53) % T - 20, (k * 97) % T, 60 + (k * 31) % 80, 7); } for (const [t, y, s, col, st = 'bold'] of rows) line(g, t, T / 2, y, s, st, HAND, T - 34, col); if (extra) extra(); };
  const W = '#e9ebe4', Y = '#f0cf6a', P = '#eda0ab', B = '#9fd0e6';
  tile(0, () => chalk([['Coffee', 62, 58, W], ['& cake', 116, 48, Y], ['sit in or take away', 226, 24, W, 'normal']], () => { g.strokeStyle = W; g.lineWidth = 5; g.beginPath(); g.moveTo(96, 160); g.lineTo(104, 200); g.lineTo(148, 200); g.lineTo(156, 160); g.closePath(); g.stroke(); g.beginPath(); g.arc(160, 178, 13, -1.4, 1.5); g.stroke(); }));
  tile(1, () => chalk([['Fresh', 52, 50, W], ['bread', 104, 62, Y], ['baked this morning', 160, 26, W, 'normal'], ['pies · pasties', 206, 32, P]]));
  tile(2, () => chalk([['Cyclists', 50, 50, B], ['welcome', 100, 46, W], ['hot soup', 160, 36, Y], ['bottles filled free', 212, 25, W, 'normal']]));
  tile(3, () => chalk([['We are', 60, 40, W], ['OPEN', 122, 74, Y], ['come on in', 194, 38, P]]));
  const board = (bg, rim, f) => { g.fillStyle = bg; g.fillRect(0, 0, T, T); g.strokeStyle = rim; g.lineWidth = 7; g.strokeRect(13, 13, T - 26, T - 26); f(); };
  tile(4, () => board('#182338', '#c9a24a', () => { line(g, 'THE', T / 2, 48, 30, 'bold', SERIF, 200, '#e8d9ae'); g.strokeStyle = '#d9b766'; g.lineWidth = 6; g.beginPath(); g.arc(T / 2, 126, 44, 0, 7); g.stroke(); for (let a = 0; a < 8; a++) { const s = Math.sin(a * Math.PI / 4), k = Math.cos(a * Math.PI / 4); g.beginPath(); g.moveTo(T / 2 + s * 8, 126 + k * 8); g.lineTo(T / 2 + s * 56, 126 + k * 56); g.stroke(); } line(g, 'MILL WHEEL', T / 2, 212, 38, 'bold', SERIF, 208, '#e8d9ae'); }));
  tile(5, () => board('#f0e8d2', '#7c1f1a', () => { line(g, 'Tea', T / 2, 78, 74, 'italic bold', SERIF, 200, '#7c1f1a'); line(g, 'Room', T / 2, 146, 62, 'italic bold', SERIF, 200, '#7c1f1a'); line(g, 'upstairs', T / 2, 206, 30, 'italic', SERIF, 200, '#2c2a26'); }));
  tile(6, () => board('#f2f1ec', '#1d2b52', () => { for (let k = -4; k < 6; k++) for (const [o, col] of [[0, '#b3262a'], [22, '#1d2b52']]) { g.fillStyle = col; g.beginPath(); const y = 36 + k * 44 + o; g.moveTo(38, y); g.lineTo(76, y - 26); g.lineTo(76, y - 14); g.lineTo(38, y + 12); g.fill(); } g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, T, 34); g.fillRect(0, 222, T, 34); g.strokeStyle = '#1d2b52'; g.lineWidth = 7; g.strokeRect(13, 13, T - 26, T - 26); line(g, 'BARBER', 160, 104, 40, 'bold', SANS, 146, '#1d2b52'); line(g, 'walk in', 160, 156, 30, 'normal', SANS, 140, '#b3262a'); }));
  tile(7, () => board('#23402f', '#d9c58c', () => { line(g, 'Old', T / 2, 70, 52, 'italic bold', SERIF, 200, '#efe3bd'); line(g, '& Curious', T / 2, 128, 48, 'italic bold', SERIF, 206, '#efe3bd'); line(g, 'BOUGHT · SOLD', T / 2, 196, 24, 'bold', SANS, 200, '#d9c58c'); }));
  const long = (k, bg, col, name, small) => { const y = T * 2 + k * 96; g.fillStyle = bg; g.fillRect(0, y, CW, 96); g.strokeStyle = col; g.lineWidth = 4; g.strokeRect(10, y + 10, CW - 20, 76); line(g, name, CW / 2, y + 50, 58, 'bold', SERIF, 560, col); line(g, small[0], 132, y + 50, 26, 'italic', SERIF, 200, col); line(g, small[1], CW - 132, y + 50, 26, 'italic', SERIF, 200, col); };
  long(0, '#14161a', '#e0c27a', 'THE MILL WHEEL', ['Fine ales', 'Good food']); long(1, '#3b1216', '#ead9ac', 'THE STONEMASON', ['Hand-pulled ales', 'Beer garden']);
  picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.flipY = false; picture.anisotropy = 8; picture.generateMipmaps = true; picture.minFilter = THREE.LinearMipmapLinearFilter; return sent(picture);
}

// plain parts carry a colour, printed faces a place on the picture (aT: across, down, 1). The square is chosen by the thing's own colour: r = number / 10
const plain = (g, col) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count; g.deleteAttribute('uv'); g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => col[i % 3]), 3)); g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); return g; };
const box = (w, h, d, x, y, z, col, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return plain(g, col); };
// a flat printed sheet w x h facing +z, turned and moved by f
const sheet = (w, h, f) => { const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv, n = uv.count, t = new Float32Array(n * 3); for (let i = 0; i < n; i++) { t[i * 3] = uv.getX(i); t[i * 3 + 1] = 1 - uv.getY(i); t[i * 3 + 2] = 1; } g.deleteAttribute('uv'); g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aT', new THREE.BufferAttribute(t, 3)); f(g); return g; };
export function pavementBoard() {
  const O = [0.10, 0.052, 0.026], parts = [], a = 0.20;
  for (const s of [1, -1]) {
    for (const x of [-0.31, 0.31]) parts.push(box(0.045, 1.02, 0.03, x, 0.5, s * 0.13, O, -s * a)); for (const y of [0.17, 0.98]) parts.push(box(0.60, 0.05, 0.03, 0, y, s * (0.13 - (y - 0.5) * Math.tan(a)), O, -s * a));
    parts.push(box(0.58, 0.80, 0.012, 0, 0.575, s * (0.13 - 0.075 * Math.tan(a)), [0.012, 0.013, 0.013], -s * a)); parts.push(sheet(0.575, 0.775, (g) => { g.translate(0, 0, 0.0075); g.rotateX(-a); if (s < 0) { g.rotateY(Math.PI); } g.translate(0, 0.575, s * (0.13 - 0.075 * Math.tan(a))); }));
  }
  return mergeGeometries(parts);
}
export function bracketSign() {   // hangs across the pavement: a face for each way along the street (out of the wall = +z)
  const I = [0.014, 0.014, 0.016], parts = [box(0.035, 0.035, 0.98, 0, 4.02, 0.49, I), box(0.04, 0.42, 0.03, 0, 3.92, 0.015, I)];
  const stay = new THREE.CylinderGeometry(0.011, 0.011, 0.72, 6); stay.rotateX(0.62); stay.translate(0, 4.27, 0.24); parts.push(plain(stay, I));
  const curl = new THREE.TorusGeometry(0.10, 0.011, 6, 18, 5); curl.rotateY(Math.PI / 2); curl.translate(0, 3.88, 0.13); parts.push(plain(curl, I));
  for (const z of [0.36, 0.80]) parts.push(box(0.012, 0.09, 0.012, 0, 3.965, z, I)); parts.push(box(0.045, 0.70, 0.70, 0, 3.57, 0.58, [0.03, 0.028, 0.026]));
  for (const s of [1, -1]) parts.push(sheet(0.655, 0.655, (g) => { g.rotateY(s * Math.PI / 2); g.translate(s * 0.0245, 3.57, 0.58); }));
  return mergeGeometries(parts);
}
export function longBoard() {   // 1 wide, scaled to the front of the pub
  return mergeGeometries([box(1, 0.60, 0.05, 0, 0, 0.03, [0.02, 0.02, 0.022]), box(1.02, 0.05, 0.11, 0, 0.32, 0.055, [0.30, 0.22, 0.09]), box(1.02, 0.035, 0.09, 0, -0.31, 0.045, [0.30, 0.22, 0.09]), sheet(0.985, 0.555, (g) => g.translate(0, 0, 0.0565))]);
}
export const boardMaterial = () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, envMapIntensity: 0.9 }), {
  key: 'boards', uniforms: { uBoards: { value: boardPicture() } },
  vertexPars: 'attribute vec3 aC, aT; varying vec3 vC, vT;', vertex: { begin_vertex: `$\n vC = aC; vT = vec3(aT.xy, 0.0); { float k = floor(instanceColor.r * 10.0 + 0.5);
    vT = aT.z < 0.5 ? vec3(-1.0) : k > 7.5 ? vec3(aT.x, (${T * 2}.0 + (k - 8.0 + aT.y) * 96.0) / ${CH}.0, 1.0) : vec3((mod(k, 4.0) + aT.x) * 0.25, (floor(k * 0.25) + aT.y) * ${T}.0 / ${CH}.0, 1.0); }` },
  fragmentPars: `${OCC_GLSL} uniform sampler2D uBoards; varying vec3 vC, vT;`,
  fragment: { alphatest_fragment: '$\n if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;', color_fragment: '$\n diffuseColor.rgb = vT.z > 0.5 ? texture2D(uBoards, vT.xy).rgb * 0.86 : vC;' },
});
