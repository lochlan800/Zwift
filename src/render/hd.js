import * as THREE from 'three';
import { openStack } from './diet.js';

// Pictures that live beside the page (hd/*.webp): photographed skies, ground, walls, bark and so on. They are fetched when the game
// starts and are not part of index.html. If one cannot be had (the page opened on its own, no connection) the answer is null
// and whoever asked keeps the look that is drawn by code, so the game always runs.
const base = () => new URL('hd/', document.baseURI);
const got = new Map(); let until = 0;   // what has not come by then is done without: a very slow connection must not hold up the ride
export const HD = { bytes: 0, missing: [] };

export function hdBlob(name) {
  if (!got.has(name)) got.set(name, (async () => {
    if (!until) until = performance.now() + 60000;
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), Math.max(4000, until - performance.now()));
    try {
      const r = await fetch(new URL(name, base()), { signal: stop.signal });
      if (!r.ok) throw new Error(String(r.status));
      const b = await r.blob();
      if (b.type && !/^(image|application)\//.test(b.type)) throw new Error(b.type);   // a "not found" page instead of the picture
      HD.bytes += b.size; return b;
    } catch (e) { HD.missing.push(name); console.info('hd: no', name); return null; } finally { clearTimeout(t); }
  })());
  return got.get(name);
}

// decoded picture (colours exactly as stored); null when it cannot be had
export async function hdImage(name) {
  const b = await hdBlob(name); if (!b) return null;
  try { return await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch (e) { HD.missing.push(name); return null; }
}

// a picture made of grey panels one above the other -> one texture's worth of bytes, one panel per colour channel, bottom row first
export async function hdPanels(name, panels) {
  const im = await hdImage(name); if (!im) return null;
  const W = im.width, H = Math.floor(im.height / panels), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(W * H * 4);
  for (let p = 0; p < panels; p++) {
    g.drawImage(im, 0, p * H, W, H, 0, 0, W, H);
    const s = g.getImageData(0, 0, W, H).data;
    for (let y = 0; y < H; y++) for (let x = 0, a = (H - 1 - y) * W * 4 + p, b = y * W * 4; x < W; x++, a += 4, b += 4) out[a] = s[b];
  }
  if (panels < 4) for (let i = 3; i < out.length; i += 4) out[i] = 255;
  if (im.close) im.close();
  return { data: out, w: W, h: H };
}

// pictures of four panels each (colour | height / slope across | slope up or down) -> two stacks of layers: { col: colour with the height in alpha, slope }.
// null when one of them cannot be had.
export async function hdStack(renderer, names, small) {
  const n = small ? 512 : 1024, L = names.length, W = n * 2, blobs = await Promise.all(names.map((f) => hdBlob(`${f}${small ? '_s' : ''}.webp`))); if (blobs.some((b) => !b)) return null;
  const set = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(small ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) };
  const A = openStack(renderer, n, L, THREE.RGBAFormat, { ...set, colorSpace: THREE.SRGBColorSpace }), B = openStack(renderer, n, L, THREE.RGFormat, set), col = new Uint8Array(n * n * 4), slo = new Uint8Array(n * n * 2);
  const cv = document.createElement('canvas'); cv.width = cv.height = W; const g = cv.getContext('2d', { willReadFrequently: true });
  for (let l = 0; l < L; l++) {
    const im = await hdImage(`${names[l]}${small ? '_s' : ''}.webp`); if (!im) { A.texture.dispose(); B.texture.dispose(); return null; }
    g.drawImage(im, 0, 0, W, W); im.close?.();
    const s = new Uint32Array(g.getImageData(0, 0, W, W).data.buffer);
    for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
      const p = y * W + x, c = s[p]; col[o * 4] = c & 255; col[o * 4 + 1] = (c >> 8) & 255; col[o * 4 + 2] = (c >> 16) & 255; col[o * 4 + 3] = s[p + n] & 255;
      slo[o * 2] = s[p + n * W] & 255; slo[o * 2 + 1] = s[p + n * W + n] & 255;
    }
    A.layer(l, col); B.layer(l, slo); await new Promise((r) => setTimeout(r));
  }
  return { col: A.done(), slope: B.done() };
}
// a stand-in of one grey pixel per layer until (or if never) the real one is there
export const flatStack = (fmt, n, layers) => { const t = new THREE.DataArrayTexture(new Uint8Array(n * layers).fill(128), 1, 1, layers); t.format = fmt; t.needsUpdate = true; return t; };
