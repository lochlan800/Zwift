// Lighter versions of each person for the distance, sharing one set of vertices (only the triangle lists differ).
//   node lods.mjs <work dir> <path to meshoptimizer package>
// Work dir holds <id>.json + <id>.bin written by build_pack.py; writes <id>.lod.bin / .lod.json back.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , dir, pkg] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(path.join(pkg, 'meshopt_simplifier.js')).href);
await S.ready;

for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.in.json'))) {
  const id = f.slice(0, -8), h = JSON.parse(fs.readFileSync(path.join(dir, f))), buf = fs.readFileSync(path.join(dir, id + '.in.bin'));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  let o = 0; const take = (T, n) => { const a = new T(ab, o, n); o += n * T.BYTES_PER_ELEMENT; return a; };
  const pos = take(Float32Array, h.nv * 3), attr = take(Float32Array, h.nv * h.na), idx = take(Uint32Array, h.ni);
  // h.parts: [{ name, off, count, targets: [t0, t1, ...] (triangles), err: [e0, ...] (metres), permissive: [..] }]
  const lists = [], info = [];
  for (const part of h.parts) {
    let src = idx.slice(part.off, part.off + part.count);
    part.targets.forEach((t, k) => {
      let out;
      if (t <= 0) out = new Uint32Array(0);
      else if (t * 3 >= src.length) out = src;
      else {
        const flags = ['ErrorAbsolute', 'Prune']; if (part.permissive[k]) flags.push('Permissive');
        let e; [out, e] = S.simplifyWithAttributes(src, pos, 3, attr, h.na, h.weights, null, t * 3, part.err[k], flags);
        for (const m of [3, 8]) if (out.length > t * 3 * 1.2) { const r = S.simplifyWithAttributes(src, pos, 3, attr, h.na, h.weights, null, t * 3, part.err[k] * m, flags); if (r[0].length < out.length) [out, e] = r; }
        if (out.length > t * 3 * 1.7) { const r = S.simplifyWithAttributes(src, pos, 3, attr, h.na, h.weights, null, t * 3, part.err[k] * 4, [...flags, 'Permissive']); if (r[0].length < out.length) [out, e] = r; }
        void e;
      }
      if (part.chain && out.length) src = out;                    // next level starts from this one
      info.push({ part: part.name, lod: k, off: lists.reduce((a, b) => a + b.length, 0), count: out.length });
      lists.push(out);
    });
  }
  // vertex numbers follow the order in which the packed triangle lists first need them
  const remap = new Uint32Array(h.nv).fill(0xffffffff), st = { next: 0 }, codes = [], extra = [];
  for (const it of [...info].sort((a, b) => a.lod - b.lod || a.off - b.off)) { it.k = info.indexOf(it); }
  const byLod = [...info].sort((a, b) => a.lod - b.lod || a.k - b.k);
  for (const it of byLod) packList(lists[it.k], remap, st, codes, extra);
  fs.writeFileSync(path.join(dir, id + '.lod.bin'), Buffer.concat([Buffer.from(remap.buffer), Buffer.from(codes), Buffer.from(extra)]));
  let off = 0; const out = byLod.map((it) => { const o = { part: it.part, lod: it.lod, off, count: it.count }; off += it.count; return o; });
  fs.writeFileSync(path.join(dir, id + '.lod.json'), JSON.stringify({ nv: h.nv, used: st.next, nc: codes.length, info: out }));
  console.log(id, 'verts', h.nv, '->', st.next, out.map((i) => `${i.part}${i.lod}:${i.count / 3}`).join(' '), 'bytes', codes.length + extra.length);
}

// One byte per triangle: it shares an edge with one of the last 15 edges (high 4 bits) and its third corner is a new vertex (0), one of the
// last 13 (1-13) or spelled out (15). A triangle that touches none of them is 0xff with its three corners spelled out.
function packList(ix, remap, st, codes, extra) {
  const n = ix.length / 3, tris = [], byEdge = new Map(), used = new Uint8Array(n), E = [], V = []; let last = 0, scan = 0;
  for (let i = 0; i < n; i++) { const t = [ix[i * 3], ix[i * 3 + 1], ix[i * 3 + 2]]; tris.push(t); for (let k = 0; k < 3; k++) { const key = t[k] * 1e6 + t[(k + 1) % 3]; if (!byEdge.has(key)) byEdge.set(key, []); byEdge.get(key).push([i, k]); } }
  const num = (v) => remap[v], varint = (x) => { while (x > 127) { extra.push((x & 127) | 128); x >>>= 7; } extra.push(x); };
  const spell = (v) => { if (num(v) === 0xffffffff) { remap[v] = st.next++; last = num(v); varint(0); } else { const d = num(v) - last; last = num(v); varint(1 + (d >= 0 ? d * 2 : -d * 2 - 1)); } };
  const pushE = (a, b) => { E.unshift([a, b]); if (E.length > 15) E.pop(); }, pushV = (v) => { V.unshift(v); if (V.length > 13) V.pop(); };
  for (let done = 0; done < n; done++) {
    let best = null, score = -1;
    for (let e = 0; e < E.length; e++) for (const [i, k] of byEdge.get(E[e][0] * 1e6 + E[e][1]) || []) {
      if (used[i]) continue; const c = tris[i][(k + 2) % 3], vi = V.indexOf(c), sc = (vi >= 0 ? 40 - vi : num(c) === 0xffffffff ? 20 : 0) + (15 - e) * 0.9; if (sc > score) { score = sc; best = [i, k, e, c, vi]; }
    }
    if (best) {
      const [i, k, e, c, vi] = best, a = tris[i][k], b = tris[i][(k + 1) % 3]; used[i] = 1; let f;
      if (vi >= 0) f = vi + 1; else if (num(c) === 0xffffffff) { f = 0; remap[c] = st.next++; } else f = 15;
      codes.push((e << 4) | f); if (f === 15) spell(c); else last = num(c); if (vi < 0) pushV(c); pushE(c, b); pushE(a, c);
    } else {
      while (used[scan]) scan++; const [a, b, c] = tris[scan]; used[scan] = 1; codes.push(255); spell(a); spell(b); spell(c); pushV(a); pushV(b); pushV(c); pushE(b, a); pushE(c, b); pushE(a, c);
    }
  }
}
