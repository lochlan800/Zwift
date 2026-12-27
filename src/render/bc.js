// Pictures packed in blocks of 4 x 4 pixels, the way every computer's graphics chip can read them straight from memory: a quarter of the
// room for the colours with one more channel (BC3), half of it for two channels (BC5). Phones do not know these formats and
// get their smaller pictures unpacked. The work is done beside the page (worker) where that is allowed.
// packer() uses nothing from outside itself: its text is what the worker is made of.
export function packer() {
  const lin = new Uint16Array(256), enc = new Uint8Array(16384); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 16383); }
  for (let i = 0; i < 16384; i++) { const c = i / 16383; enc[i] = Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255); }
  // the next smaller size (pixels are numbers of four bytes: red lowest). Colours are averaged as light, not as numbers
  function half(s, w, h, srgb) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), d = new Uint32Array(nw * nh), dx = w > 1 ? 1 : 0, dy = h > 1 ? w : 0;
    for (let y = 0, o = 0; y < nh; y++) for (let x = 0, i = y * 2 * dy; x < nw; x++, i += 2, o++) {
      const a = s[i], b = s[i + dx], c = s[i + dy], e = s[i + dx + dy], z = ((a >>> 24) + (b >>> 24) + (c >>> 24) + (e >>> 24) + 2) >> 2;
      if (srgb) d[o] = enc[(lin[a & 255] + lin[b & 255] + lin[c & 255] + lin[e & 255] + 2) >> 2] | enc[(lin[(a >> 8) & 255] + lin[(b >> 8) & 255] + lin[(c >> 8) & 255] + lin[(e >> 8) & 255] + 2) >> 2] << 8 | enc[(lin[(a >> 16) & 255] + lin[(b >> 16) & 255] + lin[(c >> 16) & 255] + lin[(e >> 16) & 255] + 2) >> 2] << 16 | z << 24;
      else d[o] = ((a & 255) + (b & 255) + (c & 255) + (e & 255) + 2) >> 2 | (((a >> 8) & 255) + ((b >> 8) & 255) + ((c >> 8) & 255) + ((e >> 8) & 255) + 2) >> 2 << 8 | (((a >> 16) & 255) + ((b >> 16) & 255) + ((c >> 16) & 255) + ((e >> 16) & 255) + 2) >> 2 << 16 | z << 24;
    }
    return d;
  }
  // one channel (shift: which) of every block: two ends and six steps between them
  function one(s, w, h, shift, out, at, step) {
    const V = new Uint8Array(16);
    for (let by = 0, o = at; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, o += step) {
      let lo = 255, hi = 0; for (let y = 0, k = 0; y < 4; y++) { const r = Math.min(h - 1, by + y) * w; for (let x = 0; x < 4; x++, k++) { const v = (s[r + Math.min(w - 1, bx + x)] >>> shift) & 255; V[k] = v; if (v < lo) lo = v; if (v > hi) hi = v; } }
      out[o] = hi; out[o + 1] = lo; const R = hi - lo; let a = 0, b = 0;
      if (R) { const f = 7 / R; for (let k = 15; k >= 0; k--) { const t = ((hi - V[k]) * f + 0.5) | 0, c = t === 0 ? 0 : t === 7 ? 1 : t + 1; if (k > 7) b = b << 3 | c; else a = a << 3 | c; } }
      out[o + 2] = a; out[o + 3] = a >> 8; out[o + 4] = a >> 16; out[o + 5] = b; out[o + 6] = b >> 8; out[o + 7] = b >> 16;
    }
  }
  // colour of every block: two colours on the line through its cloud of colours, and two steps between them
  function colour(s, w, h, out, at, step) {
    const R = new Uint8Array(16), G = new Uint8Array(16), B = new Uint8Array(16), I = new Uint8Array(16), W = [1, 0, 2 / 3, 1 / 3], five = new Uint8Array(256), six = new Uint8Array(256); for (let i = 0; i < 256; i++) { five[i] = (i * 31 + 127) / 255; six[i] = (i * 63 + 127) / 255; }
    const clip = (v) => (v < 0 ? 0 : v > 255 ? 255 : v + 0.5 | 0);
    for (let by = 0, o = at; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, o += step) {
      let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, sr = 0, sg = 0, sb = 0;
      for (let y = 0, k = 0; y < 4; y++) { const q = Math.min(h - 1, by + y) * w; for (let x = 0; x < 4; x++, k++) { const p = s[q + Math.min(w - 1, bx + x)], r = p & 255, g = (p >> 8) & 255, b = (p >> 16) & 255; R[k] = r; G[k] = g; B[k] = b; sr += r; sg += g; sb += b; if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b; } }
      let c0 = 0, c1 = 0, bits = 0;
      if (r1 - r0 + g1 - g0 + b1 - b0 < 3) { c0 = five[clip(sr / 16)] << 11 | six[clip(sg / 16)] << 5 | five[clip(sb / 16)]; c1 = c0; } else {
        const mr = sr / 16, mg = sg / 16, mb = sb / 16; let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (let k = 0; k < 16; k++) { const r = R[k] - mr, g = G[k] - mg, b = B[k] - mb; xx += r * r; xy += r * g; xz += r * b; yy += g * g; yz += g * b; zz += b * b; }
        let ax = r1 - r0, ay = xy < 0 && xx >= yy ? g0 - g1 : g1 - g0, az = xz < 0 && xx >= zz ? b0 - b1 : b1 - b0;
        for (let i = 0; i < 4; i++) { const x = ax * xx + ay * xy + az * xz, y = ax * xy + ay * yy + az * yz, z = ax * xz + ay * yz + az * zz, m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)); if (m < 1e-6) break; ax = x / m; ay = y / m; az = z / m; }
        let lo = 1e9, hi = -1e9, il = 0, ih = 0; for (let k = 0; k < 16; k++) { const d = R[k] * ax + G[k] * ay + B[k] * az; if (d < lo) { lo = d; il = k; } if (d > hi) { hi = d; ih = k; } }
        let er = R[ih], eg = G[ih], eb = B[ih], fr = R[il], fg = G[il], fb = B[il];
        for (let pass = 0; ; pass++) {
          c0 = five[er] << 11 | six[eg] << 5 | five[eb]; c1 = five[fr] << 11 | six[fg] << 5 | five[fb]; if (c0 === c1) { I.fill(0); break; }
          const pr = (c0 >> 11) * 255 / 31, pg = ((c0 >> 5) & 63) * 255 / 63, pb = (c0 & 31) * 255 / 31, qr = (c1 >> 11) * 255 / 31, qg = ((c1 >> 5) & 63) * 255 / 63, qb = (c1 & 31) * 255 / 31, dr = pr - qr, dg = pg - qg, db = pb - qb, f = 3 / (dr * dr + dg * dg + db * db);
          let aa = 0, ab = 0, bb = 0, xr = 0, xg = 0, xb = 0, yr = 0, yg = 0, yb = 0;
          for (let k = 0; k < 16; k++) {
            const t = ((R[k] - qr) * dr + (G[k] - qg) * dg + (B[k] - qb) * db) * f, i = t < 1.5 ? (t < 0.5 ? 1 : 3) : t < 2.5 ? 2 : 0; I[k] = i; if (pass) continue;
            const a = W[i], b = 1 - a; aa += a * a; ab += a * b; bb += b * b; xr += a * R[k]; xg += a * G[k]; xb += a * B[k]; yr += b * R[k]; yg += b * G[k]; yb += b * B[k];
          }
          const det = aa * bb - ab * ab; if (pass || det < 1e-4) break;   // once more with the two ends that fit these steps best
          er = clip((xr * bb - yr * ab) / det); eg = clip((xg * bb - yg * ab) / det); eb = clip((xb * bb - yb * ab) / det); fr = clip((yr * aa - xr * ab) / det); fg = clip((yg * aa - xg * ab) / det); fb = clip((yb * aa - xb * ab) / det);
        }
        for (let k = 15; k >= 0; k--) bits = bits << 2 | I[k];
      }
      if (c0 < c1) { const c = c0; c0 = c1; c1 = c; bits ^= 0x55555555; } else if (c0 === c1) bits = 0;
      out[o] = c0; out[o + 1] = c0 >> 8; out[o + 2] = c1; out[o + 3] = c1 >> 8; out[o + 4] = bits; out[o + 5] = bits >> 8; out[o + 6] = bits >> 16; out[o + 7] = bits >> 24;
    }
  }
  const blocks = (w, h) => Math.ceil(w / 4) * Math.ceil(h / 4);
  // one size of a picture -> its blocks. how: 1 colour alone (8 bytes a block), 3 colour and alpha, 5 red and green (16 bytes)
  function pack(s, w, h, how) {
    const out = new Uint8Array(blocks(w, h) * (how === 1 ? 8 : 16));
    if (how === 1) colour(s, w, h, out, 0, 8); else if (how === 3) { one(s, w, h, 24, out, 0, 16); colour(s, w, h, out, 8, 16); } else { one(s, w, h, 0, out, 0, 16); one(s, w, h, 8, out, 8, 16); }
    return out;
  }
  // a picture -> all its sizes, packed
  function sizes(s, w, h, how, srgb) { const L = []; for (;;) { L.push({ data: pack(s, w, h, how), width: w, height: h }); if (w === 1 && h === 1) return L; s = half(s, w, h, srgb); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); } }
  return { half, pack, sizes };
}

// Cuts pieces out of a picture file. W, H: the size it is laid out in (0: its own). pics: { w, h, rgb: [x, y], a: [x, y] or nothing, how } for colours,
// { w, h, r: [x, y], g: [x, y], how: 5 } for two channels. Each comes back with all its sizes packed, or as plain bytes when the chip cannot read packed ones.
export function cutter(P) {
  const sheet = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
  return async (blob, W, H, pics, packed) => {
    const im = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), w = W || im.width, h = H || im.height, c = sheet(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h); im.close();
    const s = new Uint32Array(g.getImageData(0, 0, w, h).data.buffer); c.width = c.height = 1;
    return pics.map((p) => {
      const n = p.w * p.h, d = new Uint32Array(n);
      for (let y = 0, o = 0; y < p.h; y++) {
        if (p.g) { let a = (p.r[1] + y) * w + p.r[0], b = (p.g[1] + y) * w + p.g[0]; for (let x = 0; x < p.w; x++) d[o++] = (s[a++] & 255) | (s[b++] & 255) << 8; continue; }
        let q = (p.rgb[1] + y) * w + p.rgb[0], a = p.a ? (p.a[1] + y) * w + p.a[0] : -1; for (let x = 0; x < p.w; x++) d[o++] = a < 0 ? s[q++] | 0xff000000 : (s[q++] & 0xffffff) | (s[a++] & 255) << 24;
      }
      if (packed) return P.sizes(d, p.w, p.h, p.how, !p.g); if (!p.g) return new Uint8Array(d.buffer);
      const r = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { r[i * 2] = d[i]; r[i * 2 + 1] = d[i] >> 8; } return r;
    });
  };
}

// ---- the helpers beside the page. One or two, each does one job after the other (so that never more than a picture or two is unpacked
// at a time); where the browser allows none the page does the work itself
const text = () => `const P=(${packer})(),cut=(${cutter})(P);let q=Promise.resolve();onmessage=({data:m})=>{q=q.then(async()=>{let r,e=null;try{r=m.blob?await cut(m.blob,m.W,m.H,m.pics,m.packed):m.whole?P.sizes(m.whole.data,m.whole.width,m.whole.height,m.how,m.srgb):m.levels.map((l)=>({data:P.pack(l.data,l.width,l.height,m.how),width:l.width,height:l.height}))}catch(x){e=String(x)}
const t=[],walk=(v)=>{if(!v)return;if(v.buffer)t.push(v.buffer);else if(Array.isArray(v))v.forEach(walk);else if(v.data)walk(v.data)};walk(r);postMessage({id:m.id,r,e},t)})};postMessage({id:0})`;
let team = null, own = null, jobs = new Map(), last = 0, open = 0;
const hire = () => (team ||= (async () => {
  let url = null; try { url = URL.createObjectURL(new Blob([text()], { type: 'text/javascript' })); } catch (e) { return []; }
  const n = (navigator.hardwareConcurrency || 2) > 3 ? 2 : 1, one = () => new Promise((ok) => {
    let w; try { w = new Worker(url); } catch (e) { ok(null); return; } const t = setTimeout(() => ok(null), 5000);
    w.onerror = () => { clearTimeout(t); ok(null); for (const [id, j] of jobs) if (j.w === w) { jobs.delete(id); j.no(new Error('helper stopped')); } };
    w.onmessage = ({ data: m }) => { if (!m.id) { clearTimeout(t); ok(w); return; } const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id); if (m.e) j.no(new Error(m.e)); else j.ok(m.r); };
  });
  const list = (await Promise.all(Array.from({ length: n }, one))).filter(Boolean); URL.revokeObjectURL(url); return list;
})());
async function ask(m, give = []) {
  open++;
  try {
    const list = await hire();
    if (list.length) { const w = list.reduce((a, b) => (count(b) < count(a) ? b : a)); return await new Promise((ok, no) => { const id = ++last; jobs.set(id, { ok, no, w }); w.postMessage({ ...m, id }, give); }); }
    own ||= (() => { const P = packer(); return { P, cut: cutter(P) }; })(); await new Promise((r) => setTimeout(r));
    if (m.blob) return await own.cut(m.blob, m.W, m.H, m.pics, m.packed); if (m.whole) return own.P.sizes(m.whole.data, m.whole.width, m.whole.height, m.how, m.srgb);
    return m.levels.map((l) => ({ data: own.P.pack(l.data, l.width, l.height, m.how), width: l.width, height: l.height }));
  } finally { open--; }
}
const count = (w) => { let n = 0; for (const j of jobs.values()) if (j.w === w) n++; return n; };
const four = (l) => ({ data: new Uint32Array(l.data.buffer, l.data.byteOffset, l.width * l.height), width: l.width, height: l.height });
export const cutPicture = (blob, W, H, pics, packed) => ask({ blob, W, H, pics, packed });
// sizes made by hand (bytes: red, green, blue, alpha), each packed as it is; the bytes are given away
export const packLevels = (levels, how) => { const L = levels.map(four); return ask({ levels: L, how }, [...new Set(L.map((l) => l.data.buffer))]); };
// one picture (the same bytes), packed with all its smaller sizes
export const packWhole = (data, width, height, how, srgb) => { const l = four({ data, width, height }); return ask({ whole: l, how, srgb }, [l.data.buffer]); };
// nothing more to pack: the helpers go home and take their memory with them
export async function dismiss() { if (!team || open) return false; for (const w of await team) w.terminate(); team = null; own = null; return true; }
