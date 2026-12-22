// Lighter versions of the rider (desktop, phone, low): each is made from the fine figure, piece by piece, and all three share one list of points.
//   node levels.mjs <work dir> <path to meshoptimizer package>      reads levels.in.json/.bin (written by pack.py), writes levels.out.json/.bin
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { packList } from '../people/lists.mjs';

const [, , dir, pkg] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(path.join(pkg, 'meshopt_simplifier.js')).href);
await S.ready;
const h = JSON.parse(fs.readFileSync(path.join(dir, 'levels.in.json'))), buf = fs.readFileSync(path.join(dir, 'levels.in.bin')), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
let o = 0; const take = (T, n) => { const a = new T(ab, o, n); o += n * T.BYTES_PER_ELEMENT; return a; };
const pos = take(Float32Array, h.nv * 3), attr = take(Float32Array, h.nv * h.na), idx = take(Uint32Array, h.ni), n = h.parts[0].targets.length, lists = Array.from({ length: n }, () => []);
for (const p of h.parts) {
  let src = idx.slice(p.off, p.off + p.count); const says = [];
  p.targets.forEach((t, k) => {
    let out = src, e = 0;
    if (t * 3 < src.length) {
      const go = (err, ...f) => { const r = S.simplifyWithAttributes(src, pos, 3, attr, h.na, p.weights, null, t * 3, err, ['ErrorAbsolute', 'Prune', ...f]); if (r[0].length && (r[0].length < out.length)) [out, e] = r; };
      go(p.err[k]); if (out.length > t * 3 * 1.15) go(p.err[k] * 2); if (p.painted) { if (out.length > t * 3 * 1.3) go(p.err[k] * 4); } else { if (out.length > t * 3 * 1.3) go(p.err[k] * 2, 'Permissive'); if (out.length > t * 3 * 1.6) go(p.err[k] * 5, 'Permissive'); }   // 'Permissive' joins points across seams: never where the picture shows
    }
    lists[k].push(out); says.push(`${out.length / 3} (${(e * 1000).toFixed(2)})`); src = out;                    // the next version is made from this one, so its points are among this one's
  });
  console.log(p.name.padEnd(9), p.count / 3, '->', says.join(', '));
}
const remap = new Uint32Array(h.nv).fill(0xffffffff), st = { next: 0 }, codes = [], extra = [], info = [], upto = [];
for (let k = n - 1; k >= 0; k--) { const l = lists[k], all = new Uint32Array(l.reduce((s, x) => s + x.length, 0)); let q = 0; for (const x of l) { all.set(x, q); q += x.length; } packList(all, remap, st, codes, extra); info.push({ lod: k, count: all.length }); upto[k] = st.next; }
fs.writeFileSync(path.join(dir, 'levels.out.bin'), Buffer.concat([Buffer.from(remap.buffer), Buffer.from(codes), Buffer.from(extra)]));
fs.writeFileSync(path.join(dir, 'levels.out.json'), JSON.stringify({ used: st.next, nc: codes.length, info, upto }));
console.log('points', upto.join(' / '), 'triangles', info.map((i) => i.count / 3).reverse().join(' / '), 'list bytes', codes.length + extra.length);
