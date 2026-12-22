"""Cuts the dressed figure into flat panels along its real seams, flattens each one with as little stretch as possible and packs them into one picture."""
import numpy as np
from scipy.sparse import coo_matrix, identity
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu
import cloth as cl
import design


def labels(S, Ns, C, layer, kinds, F, mat, UV):
    """-> panel number per face, names, and which edges of a panel stay joined (tubes are slit along the inside)"""
    m = lambda a: a[F].mean(1); x, y, z = m(S[:, 0]), m(S[:, 1]), m(S[:, 2]); ax = np.abs(x); left = x > 0; arm = m(C['arm']) > 0.5; names = ['back', 'front', 'sleeveL', 'sleeveR', 'shortL', 'shortR', 'legL', 'legR', 'armL', 'armR', 'gloveL', 'gloveR', 'sockL', 'sockR', 'head']; lab = np.full(len(F), -1); s = lambda n: names.index(n); of = lambda n: layer == kinds.index(n)
    rd, _ = design.raglan(ax, y); jer = of('jersey'); sl = jer & (arm | (rd > 0.004)) & (y > 1.12); zm = -0.012 + 0.05 * (y - 1.12); lab[jer & ~sl & (z < zm)] = s('back'); lab[jer & ~sl & (z >= zm)] = s('front')
    for nm, q in (('sleeve', sl), ('short', of('shorts')), ('glove', of('glove')), ('sock', of('sock')), ('leg', of('skin') & (y < 0.8) & ~arm), ('arm', of('skin') & arm & (mat == 1))): lab[q & left] = s(nm + 'L'); lab[q & ~left] = s(nm + 'R')
    lab[lab < 0] = s('head')
    u, fe = cl.edges(F); pair = np.full((len(u), 2), -1)
    for k in range(3): e = fe[:, k]; o = np.argsort(e, kind='stable'); es = e[o]; d = np.r_[False, es[1:] == es[:-1]]; f = o; a = pair[es[~d], 0] >= 0; pair[es[~d], a.astype(int)] = f[~d]; pair[es[d], 1] = f[d]
    # small stray bits join their neighbours
    for _ in range(12):
        ok = (pair >= 0).all(1); a, b = pair[ok].T; same = lab[a] == lab[b]; n, comp = connected_components(coo_matrix((np.ones(same.sum()), (a[same], b[same])), (len(F),) * 2), directed=False); size = np.bincount(comp); big = np.zeros(len(names), int)
        for i in range(len(names)): q = comp[lab == i]; big[i] = np.bincount(q).argmax() if len(q) else -1
        stray = (comp != big[lab]) & np.isin(lab, [s('back'), s('front'), s('sleeveL'), s('sleeveR'), s('shortL'), s('shortR')])
        if not stray.any(): break
        x1 = stray[a] & ~stray[b]; lab[a[x1]] = lab[b[x1]]; x2 = stray[b] & ~stray[a]; lab[b[x2]] = lab[a[x2]]
    # slits
    ok = (pair >= 0).all(1); a, b = np.where(ok, pair[:, 0], 0), np.where(ok, pair[:, 1], 0); same = ok & (lab[a] == lab[b]); outer = m(Ns[:, 0]) * np.sign(x); inner = (outer[a] < 0) & (outer[b] < 0); cut = np.zeros(len(u), bool)
    zi = z + 0.010; low = (m(Ns[:, 1]) < -0.3) | (outer < 0); cut |= same & np.isin(lab[a], [s('shortL'), s('shortR')]) & low[a] & low[b] & (zi[a] * zi[b] <= 0) & (y[a] < 0.90) & (y[b] < 0.90)
    zl = z + 0.022 - 0.02 * np.clip((y - 0.3) / 0.3, 0, 1); cut |= same & np.isin(lab[a], [s('legL'), s('legR'), s('sockL'), s('sockR')]) & inner & (zl[a] * zl[b] <= 0)
    under = m(Ns[:, 1]); cut |= same & np.isin(lab[a], [s('sleeveL'), s('sleeveR')]) & (under[a] < -0.2) & (under[b] < -0.2) & ((z[a] + 0.022) * (z[b] + 0.022) <= 0)
    # hands, arms and head keep the library's own cuts
    f = np.flatnonzero(ok); near = np.zeros(len(u), bool); d = 0
    for v in (u[f, 0], u[f, 1]): d = d + np.abs(UV[a[f], (F[a[f]] == v[:, None]).argmax(1)] - UV[b[f], (F[b[f]] == v[:, None]).argmax(1)]).sum(1) + 9.0 * (mat[a[f]] != mat[b[f]])
    near[f] = d < 1e-4; cut |= same & np.isin(lab[a], [s('armL'), s('armR'), s('gloveL'), s('gloveR'), s('head')]) & ~near; return lab, names, u, fe, pair, same & ~cut


def islands(T, n):                                # which faces hang together, by panel points
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]]]); _, c = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False); return c[T[:, 0]]


def rims(t):                                      # how many separate edges a panel has: 1 = a flat sheet, 2 = still a tube (it would fold over itself when flattened)
    e, c = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0, return_counts=True); k, i = np.unique(e[c == 1], return_inverse=True); i = i.reshape(-1, 2); return connected_components(coo_matrix((np.ones(len(i)), (i[:, 0], i[:, 1])), (len(k),) * 2), directed=False)[0]


def unroll(S, axis0, axis1, e1, r):               # around a limb, slit opposite to e1; seen from outside
    d = axis1 - axis0; d = d / np.linalg.norm(d); e1 = e1 - d * (e1 @ d); e1 = e1 / np.linalg.norm(e1); e2 = np.cross(e1, d); q = S - axis0; return np.stack([np.arctan2(q @ e2, q @ e1) * r, -(q @ d)], 1)


def corners(F, fe, u, pair, joined, n):
    """points of the flattened panels: corners that meet across an edge that isn't cut share one. -> number per face corner"""
    f = np.flatnonzero(joined); a, b = pair[f].T; r, c = [], []
    for v in (u[f, 0], u[f, 1]): r.append(a * 3 + (F[a] == v[:, None]).argmax(1)); c.append(b * 3 + (F[b] == v[:, None]).argmax(1))
    r, c = np.concatenate(r), np.concatenate(c); k, comp = connected_components(coo_matrix((np.ones(len(r)), (r, c)), (F.size,) * 2), directed=False); return comp.reshape(-1, 3), k


def flatten(P, F, T, start, rounds=40, log=None, stiff=None):
    """as rigid as possible. P: places (by point of F), T: the same faces by panel point, start: first guess per panel point, stiff: how much each face minds being squashed"""
    A, B, D = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]; e1, e2 = B - A, D - A; l = np.maximum(np.linalg.norm(e1, axis=1), 1e-9); ex = e1 / l[:, None]; px = (e2 * ex).sum(1); py = np.maximum(np.linalg.norm(e2 - ex * px[:, None], axis=1), 1e-7); X = np.zeros((len(F), 3, 2)); X[:, 1, 0] = l; X[:, 2, 0] = px; X[:, 2, 1] = py; ar = l * py
    w = np.stack([((X[:, (k + 1) % 3] - X[:, k]) * (X[:, (k + 2) % 3] - X[:, k])).sum(1) / ar for k in range(3)], 1); w = np.clip(w, 0.05, 8) * (1 if stiff is None else stiff[:, None])               # cotangent at each corner = weight of the edge across from it
    n = T.max() + 1; I, J, W = [], [], []
    for k in range(3): i, j = T[:, (k + 1) % 3], T[:, (k + 2) % 3]; I += [i, j, i, j]; J += [j, i, i, j]; W += [-w[:, k], -w[:, k], w[:, k], w[:, k]]
    L = coo_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), (n, n)).tocsc(); L = L + 1e-5 * identity(n, format='csc'); L[0, 0] += 1e3; lu = splu(L, permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0, options=dict(SymmetricMode=True)); U = start.copy()
    for r in range(rounds):
        u = U[T]; S = np.zeros((len(F), 2, 2))
        for k in range(3): i, j = (k + 1) % 3, (k + 2) % 3; S += w[:, k, None, None] * np.einsum('ni,nj->nij', u[:, i] - u[:, j], X[:, i] - X[:, j])
        a, b = S[:, 0, 0] + S[:, 1, 1], S[:, 1, 0] - S[:, 0, 1]; q = np.maximum(np.hypot(a, b), 1e-12); c, s = a / q, b / q; rhs = np.zeros((n, 2))
        for k in range(3):
            i, j = (k + 1) % 3, (k + 2) % 3; d = X[:, i] - X[:, j]; t = np.stack([c * d[:, 0] - s * d[:, 1], s * d[:, 0] + c * d[:, 1]], 1) * w[:, k, None]
            for h in (0, 1): rhs[:, h] += np.bincount(T[:, i], t[:, h], n) - np.bincount(T[:, j], t[:, h], n)
        rhs[0] += 1e3 * U[0]; rhs += 1e-5 * U; U = np.stack([lu.solve(rhs[:, h]) for h in (0, 1)], 1)
    u = U[T]; d1, d2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; a2 = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    if log: log('   %d faces, turned over %.2f%%, stretch 5/50/95: %s' % (len(F), 100 * (a2 < 0).mean(), np.round(np.sqrt(np.percentile(np.maximum(a2, 0) / ar, [5, 50, 95])), 2)))
    return U


def pack(shapes, W, H, grid=8, pad=1, taken=()):
    """shapes: [(points (n, 3, 2) in pixels, scale fixed)], biggest first is best. -> [(turn, dx, dy)], or None when it doesn't fit. taken: rectangles that are in use"""
    import ras
    from scipy.signal import fftconvolve
    gw, gh = W // grid, H // grid; occ = np.zeros((gh, gw), np.float32); out = []
    for x, y, w, h in taken: occ[y // grid:(y + h + grid - 1) // grid, x // grid:(x + w + grid - 1) // grid] = 1
    for q in shapes:
        best = None
        for t in range(4):
            c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][t]; r = np.stack([q[..., 0] * c - q[..., 1] * s, q[..., 0] * s + q[..., 1] * c], -1); lo = r.reshape(-1, 2).min(0); r = (r - lo) / grid + pad; w, h = (np.ceil(r.reshape(-1, 2).max(0)) + pad).astype(int)
            if w > gw or h > gh: continue
            f = np.arange(r.shape[0] * 3).reshape(-1, 3); m = np.zeros((h, w), np.float32)
            for ox in (-0.5, 0, 0.5):
                for oy in (-0.5, 0, 0.5): tid, _, _ = ras.raster(r[..., 0].ravel() + ox, r[..., 1].ravel() + oy, np.zeros(r.shape[0] * 3), f, w, h); m[tid >= 0] = 1
            p = np.floor(r.reshape(-1, 2)).astype(int); m[np.clip(p[:, 1], 0, h - 1), np.clip(p[:, 0], 0, w - 1)] = 1; m = np.maximum.reduce([np.roll(np.roll(m, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1)])
            v = fftconvolve(occ, m[::-1, ::-1], 'valid') < 0.5; ys, xs = np.nonzero(v)
            if len(ys):
                k = np.lexsort((xs, ys + h))[0]; score = (ys[k] + h) * 1000 + xs[k]
                if best is None or score < best[0]: best = (score, t, xs[k], ys[k], lo, m)
        if best is None: return None
        _, t, x, y, lo, m = best; occ[y:y + m.shape[0], x:x + m.shape[1]] += m; out.append((t, (x + pad) * grid - lo[0], (y + pad) * grid - lo[1]))
    return out
