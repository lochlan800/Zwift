"""Finer surface, filled-in hollows and a small cloth solver: lets a jersey settle on the folded body so it creases where a real one would."""
import numpy as np
from numba import njit
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree


def edges(F):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); s = np.sort(e, 1); u, inv = np.unique(s, axis=0, return_inverse=True); return u, inv.reshape(3, -1).T      # per face: edge ab, bc, ca


def subdivide(F, UV, V, straight=None):
    """Loop subdivision. V: dict of per-point arrays; straight: points that keep their place (0..1, no rounding); UV per face corner."""
    n = len(next(iter(V.values()))); u, fe = edges(F); m = len(u); ab, bc, ca = (n + fe[:, k] for k in range(3)); a, b, c = F.T
    F2 = np.concatenate([np.stack([a, ab, ca], 1), np.stack([ab, b, bc], 1), np.stack([ca, bc, c], 1), np.stack([ab, bc, ca], 1)])
    ua, ub, uc = UV[:, 0], UV[:, 1], UV[:, 2]; mab, mbc, mca = (ua + ub) / 2, (ub + uc) / 2, (uc + ua) / 2
    UV2 = np.concatenate([np.stack([ua, mab, mca], 1), np.stack([mab, ub, mbc], 1), np.stack([mca, mbc, uc], 1), np.stack([mab, mbc, mca], 1)])
    opp = np.zeros((m, 2), np.int64); cnt = np.zeros(m, int)
    for k, o in ((0, c), (1, a), (2, b)):                      # the corner across each edge
        for e, v in ((fe[:, k], o),): idx = cnt.copy(); ordr = np.argsort(e, kind='stable'); es = e[ordr]; dup = np.r_[False, es[1:] == es[:-1]]; opp[es[~dup], np.minimum(idx[es[~dup]], 1)] = v[ordr][~dup]; cnt[es[~dup]] += 1; opp[es[dup], np.minimum(cnt[es[dup]], 1)] = v[ordr][dup]; cnt[es[dup]] += 1
    inner = cnt == 2; bnd = ~inner; onb = np.zeros(n, bool); onb[u[bnd].ravel()] = True
    A = coo_matrix((np.ones(2 * m), (np.r_[u[:, 0], u[:, 1]], np.r_[u[:, 1], u[:, 0]])), (n, n)).tocsr(); val = np.asarray(A.sum(1)).ravel(); beta = np.where(val == 3, 3 / 16, 3 / (8 * np.maximum(val, 1)))
    B = coo_matrix((np.ones(2 * bnd.sum()), (np.r_[u[bnd, 0], u[bnd, 1]], np.r_[u[bnd, 1], u[bnd, 0]])), (n, n)).tocsr(); out = {}
    for k, X in V.items():
        X2 = X.reshape(n, -1); mid = (X2[u[:, 0]] + X2[u[:, 1]]) / 2; lp = np.where(inner[:, None], 0.75 * mid + 0.125 * (X2[opp[:, 0]] + X2[opp[:, 1]]), mid)
        old = X2 * (1 - val * beta)[:, None] + (A @ X2) * beta[:, None]; old = np.where(onb[:, None], 0.75 * X2 + 0.125 * (B @ X2), old)
        if straight is not None: s = straight[:, None]; old = old * (1 - s) + X2 * s; se = ((straight[u[:, 0]] + straight[u[:, 1]]) / 2)[:, None]; lp = lp * (1 - se) + mid * se
        out[k] = np.concatenate([old, lp]).reshape((n + m,) + X.shape[1:])
    return F2, UV2, out, (None if straight is None else np.concatenate([straight, (straight[u[:, 0]] + straight[u[:, 1]]) / 2]))


def snap(F, UV, V, d, reach=1.0):
    """slide points along their edges onto the line d = 0, so that a hem follows the mesh instead of zigzagging through it"""
    u, _ = edges(F); a, b = d[u[:, 0]], d[u[:, 1]]; x = (a * b < 0) & (np.abs(a) < 0.05) & (np.abs(b) < 0.05); i, j = u[x].T; a, b = a[x], b[x]; t = a / (a - b); far = t > 0.5; i, j, t = np.where(far, j, i), np.where(far, i, j), np.where(far, 1 - t, t)
    o = np.argsort(t, kind='stable'); i, j, t = i[o], j[o], t[o]; _, k = np.unique(i, return_index=True); i, j, t = i[k], j[k], t[k] * reach; to = np.full(len(d), -1); to[i] = j; tt = np.zeros(len(d)); tt[i] = t
    out = {k: X.copy() for k, X in V.items()}
    for k, X in V.items(): out[k][i] = (X[i].T * (1 - t) + X[j].T * t).T
    UV2 = UV.copy(); new = {}
    for c in range(3):                                          # corners of the faces that own the edge first ...
        for q in (1, 2):
            m = to[F[:, c]] == F[:, (c + q) % 3]; m &= to[F[:, c]] >= 0; w = tt[F[m, c]][:, None]; val = UV[m, c] * (1 - w) + UV[m, (c + q) % 3] * w; UV2[m, c] = val
            for v, o0, nw in zip(F[m, c], np.round(UV[m, c] * 1e5).astype(int), val): new[(v, o0[0], o0[1])] = nw
    mv = np.flatnonzero((to[F] >= 0).any(1))                    # ... then every other corner that shares the same picture place
    for f in mv:
        for c in range(3):
            v = F[f, c]
            if to[v] >= 0: o0 = np.round(UV[f, c] * 1e5).astype(int); nw = new.get((v, o0[0], o0[1])); UV2[f, c] = UV2[f, c] if nw is None else nw
    d2 = d.copy(); d2[i] = 0; return UV2, out, d2


def normals(P, F):
    c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); n = np.stack([np.bincount(F.ravel(), np.repeat(c[:, k], 3), len(P)) for k in range(3)], 1); return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-15)


def averager(F, n):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1; return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def fill(P, F, A, mask, rounds, keep=0.0):
    """cloth bridges hollows: smooth, but never let the surface sink below where it was (keep: how much may be lost on bumps)"""
    X = P.copy(); N = normals(P, F); sel = np.flatnonzero(mask > 1e-3); As = A[sel]; w = 0.5 * mask[sel][:, None]
    for r in range(rounds):
        Y = As @ X; d = Y - X[sel]; o = (d * N[sel]).sum(1); d -= N[sel] * np.minimum(o, 0)[:, None] * (1 - keep); X[sel] += d * w
        if r % 60 == 59: N = normals(X, F)
    return X


def steady(Q, P, F, A, rounds=30):
    """Q: points of P after smoothing. Smoothing also slides points along the surface, each by its own amount, which makes a straight hem ragged: keep the lift, even out the slide"""
    N = normals(Q, F); d = Q - P; up = N * (d * N).sum(1)[:, None]; t = d - up
    for _ in range(rounds): t = A @ t
    return P + up + t - N * (t * N).sum(1)[:, None]


def iron(Y, F, A, base, baseN, least, rounds=60, log=print):
    """where the cloth has folded over onto itself (its outside turned to the body) smooth it until it lies the right way up again; everything else stays as it fell"""
    X = Y.copy(); n = len(X); used = np.zeros(n); used[F.ravel()] = 1; G = baseN.copy(); log0 = None
    for _ in range(6): G = A @ G
    G /= np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-12); g = G[F].mean(1); flat = fill(base, F, A, used, 240); flat = flat + normals(flat, F) * (1.4 * least); near = A.copy(); near.data[:] = 1; near.setdiag(1)
    for r in range(rounds):
        c = np.cross(X[F[:, 1]] - X[F[:, 0]], X[F[:, 2]] - X[F[:, 0]]); bad = (c * g).sum(1) < 0.08 * np.linalg.norm(c, axis=1); log0 = int(bad.sum()) if log0 is None else log0
        if not bad.any(): break
        m = np.zeros(n); m[F[bad].ravel()] = 1
        for _ in range(3 + r // 12): m = np.minimum(near @ m, 1)
        for _ in range(5): m = A @ m
        m *= used; X += (A @ X - X) * (0.8 * m)[:, None]
        if r > 24: X += (flat - X) * (0.5 * m)[:, None]                     # stubborn: lay it flat on the body
        else: X += G * (np.maximum(0, least - ((X - base) * G).sum(1)) * (m > 0.02))[:, None]
    log('ironed', log0, 'turned-over triangles ->', int(bad.sum()), 'after', r, 'rounds, moved at most mm', round(1000 * float(np.linalg.norm(X - Y, axis=1).max()), 1)); return X


@njit(cache=True, fastmath=True)
def relax(X, V, w, E, L, ks, kc, O, LO, kb, Bp, Bn, gap, stick, home, slip, g, rounds, damp):
    """position based cloth. E/L edges and lengths (ks when pulled, kc when squashed), O/LO bending pairs, Bp/Bn nearest body place and direction, home: where it is tacked to the body"""
    n = X.shape[0]; P = X.copy()
    for r in range(rounds):
        for i in range(n):
            if w[i] > 0:
                for k in range(3): v = (X[i, k] - P[i, k]) * damp; P[i, k] = X[i, k]; X[i, k] += v + g[k]
        for q in range(2):
            for e in range(E.shape[0]):
                i, j = E[e]; d0, d1, d2 = X[j, 0] - X[i, 0], X[j, 1] - X[i, 1], X[j, 2] - X[i, 2]; l = np.sqrt(d0 * d0 + d1 * d1 + d2 * d2) + 1e-12; s = w[i] + w[j]
                if s == 0: continue
                c = (l - L[e]) / l / s * (ks[e] if l > L[e] else kc[e]); X[i, 0] += d0 * c * w[i]; X[i, 1] += d1 * c * w[i]; X[i, 2] += d2 * c * w[i]; X[j, 0] -= d0 * c * w[j]; X[j, 1] -= d1 * c * w[j]; X[j, 2] -= d2 * c * w[j]
        for e in range(O.shape[0]):
            i, j = O[e]; d0, d1, d2 = X[j, 0] - X[i, 0], X[j, 1] - X[i, 1], X[j, 2] - X[i, 2]; l = np.sqrt(d0 * d0 + d1 * d1 + d2 * d2) + 1e-12; s = w[i] + w[j]
            if s == 0 or l > LO[e]: continue
            c = (l - LO[e]) / l / s * kb[e]; X[i, 0] += d0 * c * w[i]; X[i, 1] += d1 * c * w[i]; X[i, 2] += d2 * c * w[i]; X[j, 0] -= d0 * c * w[j]; X[j, 1] -= d1 * c * w[j]; X[j, 2] -= d2 * c * w[j]
        for i in range(n):
            if w[i] == 0: continue
            d = 0.0
            for k in range(3): d += (X[i, k] - Bp[i, k]) * Bn[i, k]
            if d < gap[i]:
                for k in range(3): X[i, k] += Bn[i, k] * (gap[i] - d); P[i, k] += (X[i, k] - P[i, k]) * 0.6     # and it rubs on the body
            if stick[i] > 0:
                t = 0.0; m = np.zeros(3)
                for k in range(3): m[k] = X[i, k] - home[i, k]; t += m[k] * m[k]
                t = np.sqrt(t)
                if t > slip[i]:
                    for k in range(3): X[i, k] -= m[k] * (1 - slip[i] / t) * stick[i]
    return X


def drape(X0, F, body, bodyN, rest, w, gap, stick, slip, rounds=60, passes=30, kc=0.75, ks=0.9, kb=0.08, g=(0, -2.0e-6, 0), damp=0.96, seed=3, rel=None):
    """F: cloth triangles over the points of X0; rest(i, j) -> edge lengths"""
    rng = np.random.default_rng(seed); E, fe = edges(F); order = rng.permutation(len(E)); L = rest(E[:, 0], E[:, 1]); m = len(E)
    a = np.full((m, 2), -1)
    for k, o in ((0, 2), (1, 0), (2, 1)):
        e, v = fe[:, k], F[:, o]; s = np.argsort(e, kind='stable'); es, vs = e[s], v[s]; dup = np.r_[False, es[1:] == es[:-1]]
        for sel in (~dup, dup): ee, vv = es[sel], vs[sel]; slot = (a[ee, 0] >= 0).astype(int); a[ee, slot] = vv
    inn = (a >= 0).all(1); O = a[inn]; LO = rest(O[:, 0], O[:, 1]); X = X0.copy(); tree = cKDTree(body); used = np.unique(F); home = X0.copy(); g = np.array(g, float); ksv = np.full(m, ks); kcv = np.full(m, kc); kbv = np.full(len(O), kb)
    if rel is not None: ksv, kcv, kbv = rel(E, O, ksv, kcv, kbv)
    Bp, Bn = X.copy(), np.zeros_like(X); Bn[:, 1] = 1; W = np.zeros(len(X)); W[used] = w[used]; V = np.zeros_like(X)
    for p in range(passes):
        _, i = tree.query(X[used], workers=4); Bp[used], Bn[used] = body[i], bodyN[i]
        X = relax(X, V, W, E[order], L[order], ksv[order], kcv[order], O, LO, kbv, Bp, Bn, gap, stick, home, slip, g, rounds, damp)
    return X
