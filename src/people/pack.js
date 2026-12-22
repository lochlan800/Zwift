// Reads the people pack (tools/people/build_pack.py): meshes, pictures, recorded movements.
// People and movements: Microsoft Rocketbox avatar library, Copyright (c) 2020 Microsoft, MIT licence (docs/third-party.md).

const unzz = (z) => (z >>> 1) ^ -(z & 1);

export function readPack(buf, tag = 'PPL1') {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== tag) throw new Error(tag + ' pack: wrong file');
  const hl = new DataView(u8.buffer, u8.byteOffset, 8).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl))), base = 8 + hl;
  const cut = ([o, n]) => u8.subarray(base + o, base + o + n);
  return { ...head, cut };
}

// columns of 16-bit differences: all low bytes, then all high bytes
export function cols16(b, n, k) {
  const out = new Int32Array(n * k), m = n * k;
  for (let c = 0; c < k; c++) { let v = 0; for (let i = 0; i < n; i++) { const j = c * n + i; v += unzz(b[j] | (b[m + j] << 8)); out[i * k + c] = v; } }
  return out;
}
export function cols8(b, n, k) {
  const out = new Uint8Array(n * k);
  for (let c = 0; c < k; c++) { let v = 0; for (let i = 0; i < n; i++) { v = (v + b[c * n + i]) & 255; out[i * k + c] = v; } }
  return out;
}

// a direction folded onto a square (x, y in -1..1) -> three signed bytes
export function dirTo(o, i, x, y) {
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
  const l = Math.hypot(x, y, z) || 1; o[i] = Math.round(x / l * 127); o[i + 1] = Math.round(y / l * 127); o[i + 2] = Math.round(z / l * 127);
}

export function readPerson(pk, c) {
  const n = c.nv, P = cols16(pk.cut(c.pos), n, 3), UV = cols16(pk.cut(c.uv), n, 2), O = cols8(pk.cut(c.nor), n, 2), BI = cols8(pk.cut(c.bi), n, 4), BW3 = cols8(pk.cut(c.bw), n, 3);
  const position = new Float32Array(n * 3), normal = new Int8Array(n * 4), uv = new Uint16Array(n * 2), bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4), morph = new Int16Array(n * 4);
  const [QP, QU, QN] = pk.q, k = c.span / QP, s8 = (v) => (v > 127 ? v - 256 : v);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) position[i * 3 + a] = c.lo[a] + P[i * 3 + a] * k;
    dirTo(normal, i * 4, s8(O[i * 2]) / QN, s8(O[i * 2 + 1]) / QN);
    uv[i * 2] = Math.min(65535, Math.round(UV[i * 2] / QU * 65535)); uv[i * 2 + 1] = Math.min(65535, Math.round(UV[i * 2 + 1] / QU * 65535));
    let rest = 63; for (let a = 0; a < 4; a++) bi[i * 4 + a] = BI[i * 4 + a];
    for (let a = 0; a < 3; a++) rest -= BW3[i * 3 + a];
    const w = [rest, BW3[i * 3], BW3[i * 3 + 1], BW3[i * 3 + 2]]; let sum = 0;
    for (let a = 1; a < 4; a++) { bw[i * 4 + a] = Math.round(w[a] / 63 * 255); sum += bw[i * 4 + a]; } bw[i * 4] = 255 - sum;
  }
  if (c.nm) {
    const ids = cols16(pk.cut(c.mi), c.nm, 1), D = cols8(pk.cut(c.md), c.nm, 3);
    for (let i = 0; i < c.nm; i++) for (let a = 0; a < 3; a++) morph[ids[i] * 4 + a] = Math.round(s8(D[i * 3 + a]) / 127 * c.ms / MORPH_SCALE * 32767);
  }
  const index = unpackLists(pk.cut(c.ix), c.nc, c.lods.map((l) => l.count / 3));
  // triangle lists: lists[level] = { solid: Uint16Array, hair: Uint16Array }
  const lists = [];
  for (const it of c.lods) {
    const L = lists[it.lod] || (lists[it.lod] = { solid: [], hair: [] }); L[it.part === 'hair' ? 'hair' : 'solid'].push(index.subarray(it.off, it.off + it.count));
  }
  const join = (a) => { const o = new Uint16Array(a.reduce((s, x) => s + x.length, 0)); let q = 0; for (const x of a) { o.set(x, q); q += x.length; } return o; };
  return { position, normal, uv, bi, bw, morph, lists: lists.map((l) => ({ solid: join(l.solid), hair: join(l.hair) })) };
}
// triangle lists, packed by tools/people/lods.mjs: one byte per triangle, which edge of the last few it hangs on and where its third corner comes from
// pr (optional): for every point, the two ends of the edge it was hung on and the point across that edge (-1 = none); cars guess places from these
export function unpackLists(b, nc, sizes, pr) {
  const out = new Uint16Array(sizes.reduce((s, x) => s + x, 0) * 3); let ci = 0, xi = nc, next = 0, last = 0, o = 0;
  const varint = () => { let v = 0, s = 0, k; do { k = b[xi++]; v |= (k & 127) << s; s += 7; } while (k & 128); return v; };
  const spell = () => { const v = varint(); if (!v) last = next++; else { const z = v - 1; last += z & 1 ? -((z + 1) >> 1) : z >> 1; } return last; };
  for (const n of sizes) {
    const E = [], O = [], V = []; last = 0; const pushE = (x, y, w) => { E.unshift(x, y); O.unshift(w); if (E.length > 30) { E.length = 30; O.length = 15; } }, pushV = (v) => { V.unshift(v); if (V.length > 13) V.length = 13; };
    for (let i = 0; i < n; i++) {
      const c = b[ci++]; let x, y, z;
      if (c === 255) { x = spell(); y = spell(); z = spell(); pushV(x); pushV(y); pushV(z); pushE(y, x, z); }
      else { const e = (c >> 4) * 2, f = c & 15; x = E[e]; y = E[e + 1]; if (f === 0) { z = next++; last = z; pushV(z); if (pr) { pr[z * 3] = x; pr[z * 3 + 1] = y; pr[z * 3 + 2] = O[c >> 4]; } } else if (f === 15) { z = spell(); pushV(z); } else { z = V[f - 1]; last = z; } }
      pushE(z, y, x); pushE(x, z, y); out[o++] = x; out[o++] = y; out[o++] = z;
    }
  }
  return out;
}
export const MORPH_SCALE = 0.08;      // metres at full range

// ------------------------------------------------------------------ movements
// -> { name, skel, n, dur, speed, q: Float32Array((n + 1) * bones * 4), p: Float32Array((n + 1) * 3) }
// q = turn of each bone relative to its parent, measured from the standing rest pose (x, y, z, w; no sign flips between frames)
export function readClip(pk, c) {
  const B = pk.bones.length, b = pk.cut(c.data), n = c.n, K = c.keys, F = n + 1;
  let o = 0; const cnt = new Array(B); for (let i = 0; i < B; i++) { cnt[i] = b[o] | (b[o + 1] << 8); o += 2; }
  const tl = b.subarray(o, o + K), th = b.subarray(o + K, o + 2 * K), wh = b.subarray(o + 2 * K, o + 3 * K); o += 3 * K;
  const V = cols16(b.subarray(o, o + K * 6), K, 3); o += K * 6; const PP = cols16(b.subarray(o, o + F * 6), F, 3);
  const keyq = new Float32Array(K * 4), S = 1 / (Math.SQRT2 * 4095);
  for (let i = 0; i < K; i++) {
    const w = wh[i]; let s = 0, j = 0;
    for (let a = 0; a < 4; a++) if (a !== w) { const v = V[i * 3 + j++] * S; keyq[i * 4 + a] = v; s += v * v; }
    keyq[i * 4 + w] = Math.sqrt(Math.max(0, 1 - s));
  }
  const q = new Float32Array(F * B * 4), p = new Float32Array(F * 3); for (let i = 0; i < p.length; i++) p[i] = PP[i] / 8000;
  let k0 = 0;
  for (let i = 0; i < B; i++) {
    const m = cnt[i], ts = new Int32Array(m); let t = 0; for (let k = 0; k < m; k++) { t += tl[k0 + k] | (th[k0 + k] << 8); ts[k] = t; }
    for (let f = 0, k = 0; f < F; f++) {
      while (k + 1 < m && f >= ts[k + 1]) k++;
      const a = (k0 + k) * 4, e = (f * B + i) * 4;
      if (k + 1 >= m) { for (let j = 0; j < 4; j++) q[e + j] = keyq[a + j]; } else slerpTo(q, e, keyq, a, keyq, a + 4, (f - ts[k]) / (ts[k + 1] - ts[k]));
      const h = e - B * 4; if (f ? q[e] * q[h] + q[e + 1] * q[h + 1] + q[e + 2] * q[h + 2] + q[e + 3] * q[h + 3] < 0 : q[e + 3] < 0) for (let j = 0; j < 4; j++) q[e + j] = -q[e + j];
    }
    k0 += m;
  }
  return { name: c.name, skel: c.skel, n, dur: c.dur, speed: c.speed || 0, q, p, kind: c.kind, prop: c.prop, w: c.w };
}

// quaternion helpers on flat arrays (x, y, z, w)
export function mulTo(o, i, a, j, b, k) {
  const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function slerpTo(o, i, a, j, b, k, t) {
  let d = a[j] * b[k] + a[j + 1] * b[k + 1] + a[j + 2] * b[k + 2] + a[j + 3] * b[k + 3], s = 1; if (d < 0) { d = -d; s = -1; }
  let u, v; if (d > 0.9995) { u = 1 - t; v = t * s; } else { const th = Math.acos(Math.min(1, d)), q = 1 / Math.sin(th); u = Math.sin((1 - t) * th) * q; v = Math.sin(t * th) * q * s; }
  let x = a[j] * u + b[k] * v, y = a[j + 1] * u + b[k + 1] * v, z = a[j + 2] * u + b[k + 2] * v, w = a[j + 3] * u + b[k + 3] * v; const l = 1 / Math.hypot(x, y, z, w);
  o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
}
