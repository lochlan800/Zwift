"""Reads the shape of a CARLA vehicle with moving parts (skeletal mesh): finds the vertex lists by their own look (unit-length directions)."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, ue


def verts_at(b, o, R, n):
    a = np.frombuffer(b, 'u1', n * R, o).reshape(n, R); f = a[:, :88 // 4 * 4].copy().view('<f4'); return a, f


def good(b, o, R, n):                                  # do n records of size R at o look like vertices (position, 3 unit directions)?
    if n < 3 or n > 400000 or o + n * R > len(b): return False
    k = np.unique(np.linspace(0, n - 1, min(n, 24)).astype(int)); a = np.stack([np.frombuffer(b, '<f4', 13, o + int(i) * R) for i in k])
    if not np.isfinite(a).all() or np.abs(a[:, :3]).max() > 5000: return False
    l = [np.linalg.norm(a[:, 3:6], axis=1), np.linalg.norm(a[:, 6:9], axis=1), np.linalg.norm(a[:, 9:12], axis=1)]
    return np.abs(l[2] - 1).max() < 0.02 and np.mean(np.abs(l[0] - 1) < 0.05) > 0.8 and np.all(np.abs(np.abs(a[:, 12]) - 1) < 0.01)


def lists(b, sizes=(100, 104, 108, 112, 116, 120, 124)):
    out = []; N = len(b)
    for al in range(4):                                # an int32 count, then the records
        q = np.frombuffer(b, '<i4', (N - al) // 4, al); c = np.flatnonzero((q > 2) & (q < 400000)); c = c[c * 4 + al + 4 + 56 < N]
        f = np.frombuffer(b, '<f4', (N - al) // 4, al)
        with np.errstate(all='ignore'):
            z = f[c + 10] ** 2 + f[c + 11] ** 2 + f[c + 12] ** 2; w = np.abs(f[c + 13]); ok = (np.abs(z - 1) < 0.02) & (np.abs(w - 1) < 0.01)
        for i in c[ok]:
            o = int(i) * 4 + al; n = int(q[i])
            for R in sizes:
                if good(b, o + 4, R, n): out.append((o, n, R)); break
    out.sort(); return out


def skeletal(path):
    """first (most detailed) level -> same kind of dict as mesh.static: P points (cm), V triangles, W = V, N, UV (corner lists by vertex), mat per triangle, files"""
    p = ue.Package(path); b = p.b; L = lists(b); secs = []; base = 0
    for o, n, R in L:                                  # the first run of parts whose vertices follow on from each other = the first level
        bv = int.from_bytes(b[o - 4:o], 'little')
        if bv != base: break
        secs.append(dict(o=o, n=n, R=R, mat=int.from_bytes(b[o - 23:o - 21], 'little'), first=int.from_bytes(b[o - 21:o - 17], 'little'), tris=int.from_bytes(b[o - 17:o - 13], 'little'))); base += n
    want = sum(s['tris'] for s in secs) * 3; at = secs[-1]['o'] + 4 + secs[-1]['n'] * secs[-1]['R']; key = want.to_bytes(4, 'little'); ix = None
    while True:
        at = b.find(key, at); assert at > 0, 'no triangle list'
        if at + 4 + want * 4 <= len(b):
            q = np.frombuffer(b, '<u4', want, at + 4)
            if q.max() < base: ix = q; break
        at += 1
    F = np.concatenate([verts_at(b, s['o'] + 4, s['R'], s['n'])[1] for s in secs]); V = ix.reshape(-1, 3).astype(int); mat = np.zeros(len(V), int); bone = np.zeros(base, int); k = 0; bones = []
    for s in secs:
        mat[s['first'] // 3:s['first'] // 3 + s['tris']] = s['mat']; a = np.frombuffer(b, 'u1', s['n'] * s['R'], s['o'] + 4).reshape(s['n'], s['R']); nb = (s['R'] - 88) // 3; bi = a[:, 88:88 + 2 * nb].copy().view('<u2'); w = a[:, 88 + 2 * nb:]
        e = s['o'] + 4 + s['n'] * s['R'] + 4; c = int.from_bytes(b[e:e + 4], 'little'); bm = np.frombuffer(b, '<u2', c, e + 4); bone[k:k + s['n']] = bm[bi[np.arange(s['n']), w.argmax(1)]]; k += s['n']
    e = next(x for x in p.exports if x['cls'] == 'SkeletalMesh'); r = ue.Rd(b, e['off']); q = p.props(r); g = r.i32(); (r.raw(16) if g else None); r.raw(2); r.raw(28); n = r.i32(); files = []; slots = []
    for _ in range(n):
        files.append(p.path(r.i32())); slots.append(p.name(r)); (p.name(r) if r.i32() else None); r.raw(4 + 4 + 16)
    n = r.i32(); names = []
    for _ in range(n): nm = p.name(r); par = r.i32(); r.str(); names.append((nm, par))
    n = r.i32(); pose = np.array([r.arr('<f4', 10) for _ in range(n)])
    return dict(P=F[:, :3].astype(float), V=V, W=V, N=F[:, 9:12].astype(float), UV=F[:, 13:21].reshape(-1, 4, 2).astype(float), mat=mat, slots=slots, files=files, bone=bone, bones=names, pose=pose)
