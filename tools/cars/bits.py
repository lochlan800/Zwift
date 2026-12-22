"""Pieces of a vehicle: which triangles hang together."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def weld(P, tol=1e-4):
    k = np.round(P.reshape(-1, 3) / tol).astype(np.int64); _, i = np.unique(k, axis=0, return_inverse=True); return i.reshape(-1, 3)


def pieces(P, split=None, tol=1e-4):                   # piece number of every triangle (split: triangles with different values never belong together)
    V = weld(P, tol); n = V.max() + 1
    if split is not None: V = V + n * split[:, None].astype(np.int64); _, i = np.unique(V, return_inverse=True); V = i.reshape(-1, 3); n = V.max() + 1
    a = np.concatenate([V[:, 0], V[:, 1]]); b = np.concatenate([V[:, 1], V[:, 2]]); _, l = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), False); _, p = np.unique(l[V[:, 0]], return_inverse=True); return p


def boxes(P, part):                                    # low corner, high corner, triangle count of every piece
    n = part.max() + 1; lo, hi = np.full((n, 3), 1e9), np.full((n, 3), -1e9); np.minimum.at(lo, part, P.min(1)); np.maximum.at(hi, part, P.max(1)); return lo, hi, np.bincount(part, minlength=n)


def area(P): return np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2


def wheels(P, kind, part, n=4):
    """the wheels: [(x middle of the tyre, y and z of the axle, tyre radius, half width)], found from the round pieces that stand on the ground"""
    lo, hi, c = boxes(P, part); s = hi - lo; m = (lo + hi) / 2; on = (lo[:, 1] < 0.06) & (s[:, 1] > 0.45) & (np.abs(s[:, 1] - s[:, 2]) < 0.06) & (s[:, 0] < 0.45); out = []
    for i in np.flatnonzero(on)[np.argsort(-s[on].max(1))]:
        if not any(np.hypot(*(m[i] - w[:3])[[0, 2]]) < 0.4 for w in out): out.append((m[i, 0], m[i, 1], m[i, 2], s[i, 1] / 2, s[i, 0] / 2))
    return sorted(out, key=lambda w: (w[2] < 0, w[0]))   # front right, front left, back right, back left


def in_wheel(P, w, slack=0.012): C = P - np.array(w[:3]); return ((np.hypot(C[..., 1], C[..., 2]) < w[3] + slack) & (np.abs(C[..., 0]) < w[4] + 0.05)).all(1)
