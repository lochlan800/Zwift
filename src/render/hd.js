// Pictures that live beside the page (hd/*.webp): photographed skies, ground, bark and so on. They are fetched when the game
// starts and are not part of index.html. If one cannot be had (the page opened on its own, no connection) the answer is null
// and whoever asked keeps the look that is drawn by code, so the game always runs.
const base = () => new URL('hd/', document.baseURI);
const got = new Map();
export const HD = { bytes: 0, missing: [] };

export function hdBlob(name) {
  if (!got.has(name)) got.set(name, (async () => {
    try {
      const r = await fetch(new URL(name, base()));
      if (!r.ok) throw new Error(String(r.status));
      const b = await r.blob();
      if (b.type && !/^(image|application)\//.test(b.type)) throw new Error(b.type);   // a "not found" page instead of the picture
      HD.bytes += b.size; return b;
    } catch (e) { HD.missing.push(name); console.info('hd: no', name); return null; }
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
