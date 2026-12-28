import * as THREE from 'three';
import { openStack } from './diet.js';
import { cutPicture, dismiss } from './bc.js';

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
    } catch (e) { HD.missing.push(name); got.delete(name); console.info('hd: no', name); return null; } finally { clearTimeout(t); }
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
  const n = small ? 512 : 1024, blobs = await Promise.all(names.map((f) => hdBlob(`${f}${small ? '_s' : ''}.webp`))); if (blobs.some((b) => !b)) return null;
  const set = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(small ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) };
  const A = openStack(renderer, n, n, names.length, 3, set), B = openStack(renderer, n, n, names.length, 5, set), pics = [{ w: n, h: n, rgb: [0, 0], a: [n, 0], how: 3 }, { w: n, h: n, r: [0, n], g: [n, n], how: 5 }];
  try { await Promise.all(blobs.map(async (b, l) => { const [c, s] = await cutPicture(b, n * 2, n * 2, pics, A.packed); A.layer(l, c); B.layer(l, s); })); } catch (e) { console.warn('hd: a picture cannot be read', e); A.texture.dispose(); B.texture.dispose(); return null; }
  return { col: A.done(), slope: B.done() };
}
// a stand-in of one pixel per layer until (or if never) the real one is there: grey, or the mean colour of each picture (what a picture adds to it is then nothing)
export const flatStack = (fmt, n, layers, mean = null) => {
  const d = new Uint8Array(n * layers).fill(128), c = new THREE.Color(); if (mean) mean.forEach((m, i) => { c.setRGB(m[0], m[1], m[2]).convertLinearToSRGB(); d[i * n] = Math.round(c.r * 255); d[i * n + 1] = Math.round(c.g * 255); d[i * n + 2] = Math.round(c.b * 255); });
  const t = new THREE.DataArrayTexture(d, 1, 1, layers); t.format = fmt; if (mean) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
};

// Pictures that did not come while the ride was being built (a slow or broken connection) are asked for again while it goes on. put: fetches them and
// puts them on, says whether it worked
export function keepTrying(put, first = 8) {
  let n = 0; const next = () => { if (n < 12) setTimeout(go, 1000 * Math.min(60, first * 1.5 ** n++)); }, go = async () => {
    if (navigator.onLine === false) return next(); until = performance.now() + 90000; let ok = false; try { ok = await put(); } catch (e) { /* once more later */ } if (ok) dismiss(); else next();
  }; next();
}
