"""Static mesh of a CARLA package -> points, triangles, corner directions and picture places, material of each triangle."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, ue


def sources(p):                                        # the shape data of every level that has some
    m = next(e for e in p.exports if e['cls'] == 'StaticMesh'); r = ue.Rd(p.b, m['off']); q = p.props(r); assert r.i32() == 0; r.raw(2); r.i32(); r.i32(); r.i32(); r.str(); r.u32(); r.raw(16); n = r.i32(); [r.i32() for _ in range(n)]; out = []
    for k in range(len(q['SourceModels'])):
        ok = r.i32()
        if ok: out.append(p.bulkdata(r)); r.raw(16); r.i32()
        else: out.append(None)
    return q, out


TYPES = {0: '<f4x4', 1: '<3f4', 2: '<2f4', 3: '<f4', 4: '<i4', 5: '<u1', 6: None}


def elements(r):
    n = r.i32(); w = r.arr('<u4', (n + 31) // 32); bits = np.unpackbits(w.view(np.uint8), bitorder='little')[:n].astype(bool); return n, np.flatnonzero(bits)


def name(r): return r.str().strip()


def attributes(r):
    r.i32(); k = r.i32(); out = {}
    for _ in range(k):
        n = name(r); t = r.i32(); num = r.i32(); ni = r.i32(); arrs = []
        for _ in range(ni):
            if t == 6: c = r.i32(); arrs.append([r.str() for _ in range(c)])
            else:
                size = r.i32(); c = r.i32(); a = r.arr(f'<{size // 4}f4' if size >= 4 and t != 4 else '<i4' if t == 4 else 'u1', c); arrs.append(a)
        r.str() if t == 6 else r.raw(4 if t == 5 else size); r.i32(); out[n] = arrs                     # (the value new entries get, flags)
    return out


def static(path, level=0):
    p = ue.Package(path); q, src = sources(p); r = ue.Rd(src[level]); _, vi = elements(r); _, wi = elements(r); wv = np.zeros(wi.max() + 1, np.int64); wv[wi] = r.arr('<i4', len(wi)); _, ei = elements(r); r.arr('<i4', 2 * len(ei)); npoly, pi = elements(r); poly, grp = [], []
    for _ in range(len(pi)): c = r.i32(); poly.append(r.arr('<i4', c)); grp.append(r.i32())
    _, gi = elements(r); A = attributes(r); B = attributes(r); attributes(r); attributes(r); G = attributes(r); _, ti = elements(r); tri = r.arr('<i4', 4 * len(ti)).reshape(-1, 4) if len(ti) else np.zeros((0, 4), int)
    g = np.zeros(npoly, int); g[pi] = grp
    if len(tri): W = tri[:, :3]; mat = g[tri[:, 3]]
    else: W = np.array([[c[0], c[i], c[i + 1]] for c in poly for i in range(1, len(c) - 1)]); mat = np.array([grp[j] for j, c in enumerate(poly) for i in range(1, len(c) - 1)])
    slots = G['ImportedMaterialSlotName'][0]; mats = [m.get('MaterialInterface', '') for m in q['StaticMaterials']]; key = [m.get('ImportedMaterialSlotName', '') for m in q['StaticMaterials']]
    return dict(P=A['Position'][0].astype(float), W=W, V=wv[W], N=B['Normal'][0].astype(float), T=B['Tangent'][0], S=B['BinormalSign'][0], UV=np.stack([u for u in B['TextureCoordinate']], 1), mat=mat, slots=slots, files=[mats[key.index(s)] if s in key else mats[int(s.split('_')[-1])] if s.startswith('MaterialSlot_') and int(s.split('_')[-1]) < len(mats) else '?' for s in slots], levels=[len(s) if s else 0 for s in src])

