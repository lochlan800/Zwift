// Lighter versions of one vehicle, piece by piece; all versions share one list of points (the lightest version's points come first).
//   node levels.mjs <work dir> <name> <path to meshoptimizer package>      reads <name>.lin.json/.bin, writes <name>.lout.json/.bin
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { packList } from '../people/lists.mjs';
import { unpackLists } from '../../src/people/pack.js';

const [, , dir, name, pkg] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(path.join(pkg, 'meshopt_simplifier.js')).href);
await S.ready;
const h = JSON.parse(fs.readFileSync(path.join(dir, name + '.lin.json'))), buf = fs.readFileSync(path.join(dir, name + '.lin.bin')), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
let o = 0; const take = (T, n) => { const a = new T(ab, o, n); o += n * T.BYTES_PER_ELEMENT; return a; };
const pos = take(Float32Array, h.nv * 3), attr = take(Float32Array, h.nv * h.na), idx = take(Uint32Array, h.ni), same = take(Uint32Array, h.nv), n = h.levels, lists = Array.from({ length: n }, () => []);
for (const p of h.parts) {
  let src = idx.slice(p.off, p.off + p.count); const says = [];
  for (let k = 0; k < n; k++) {
    const t = p.targets[k]; let out = src, e = 0;
    if (!t) out = new Uint32Array(0);
    else if (t * 3 < src.length) {
      const go = (err, ...f) => { const r = S.simplifyWithAttributes(src, pos, 3, attr, h.na, p.weights, null, t * 3, err, ['ErrorAbsolute', 'Prune', ...f]); if (r[0].length && r[0].length < out.length) [out, e] = r; };
      go(p.err[k]); if (p.strict) ; else if (out.length > t * 3 * 1.1) go(p.err[k], 'Permissive'); if (!p.strict && out.length > t * 3 * 1.2) go(p.err[k] * 2, 'Permissive'); if (!p.strict && out.length > t * 3 * 1.4) go(p.err[k] * 4, 'Permissive');
    }
    lists[k].push(out); says.push(`${out.length / 3} (${(e * 1000).toFixed(1)})`); if (t) src = out;
  }
  if (h.talk) console.log('  ', p.name.padEnd(9), p.count / 3, '->', says.join(', '));
}
// the game works out the light directions itself, so corners that only differ in those become one point
for (const l of lists) l.forEach((x, i) => { const u = Uint32Array.from(x, (v) => same[v]), r = []; for (let t = 0; t < u.length; t += 3) if (u[t] !== u[t + 1] && u[t + 1] !== u[t + 2] && u[t] !== u[t + 2]) r.push(u[t], u[t + 1], u[t + 2]); l[i] = Uint32Array.from(r); });
const remap = new Uint32Array(h.nv).fill(0xffffffff), st = { next: 0 }, codes = [], extra = [], info = [], upto = [];
for (let k = n - 1; k >= 0; k--) { lists[k].forEach((l, i) => { packList(l, remap, st, codes, extra); info.push([k, i, l.length / 3]); }); upto[k] = st.next; }
const pr = new Int32Array(st.next * 3).fill(-1), ls = Buffer.concat([Buffer.from(codes), Buffer.from(extra)]); unpackLists(ls, codes.length, info.map((i) => i[2]), pr);
fs.writeFileSync(path.join(dir, name + '.lout.bin'), Buffer.concat([Buffer.from(remap.buffer), Buffer.from(pr.buffer), ls]));
fs.writeFileSync(path.join(dir, name + '.lout.json'), JSON.stringify({ used: st.next, nc: codes.length, info, upto }));
