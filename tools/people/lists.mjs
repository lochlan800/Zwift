// Packs triangle lists for the game's own reader (src/people/pack.js, unpackLists).
// One byte per triangle: it shares an edge with one of the last 15 edges (high 4 bits) and its third corner is a new vertex (0), one of the
// last 13 (1-13) or spelled out (15). A triangle that touches none of them is 0xff with its three corners spelled out.
export function packList(ix, remap, st, codes, extra) {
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
