// Lighter versions of each person for the distance, sharing one set of vertices (only the triangle lists differ).
//   node lods.mjs <work dir> <path to meshoptimizer package>
// Work dir holds <id>.json + <id>.bin written by build_pack.py; writes <id>.lod.bin / .lod.json back.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { packList } from './lists.mjs';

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
