"""How open every point of a car is to the sky: looked at from many directions, with the road under it."""
import numpy as np
import ras


def openness(P, N, occ, ground=None, dirs=110, size=1500, off=0.005, bias=0.004):
    """P, N (n, 3, 3) corners to judge; occ (m, 3, 3) triangles in the way; ground = (half width, half length) of the dark patch under the car. -> (n, 3) 0..1"""
    n = len(P); key = np.concatenate([np.round(P.reshape(-1, 3) * 2e4), np.round(N.reshape(-1, 3) * 60)], 1).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); q, m = P.reshape(-1, 3)[first], N.reshape(-1, 3)[first]; q = q + m * off
    Q = occ.reshape(-1, 3); c = (Q.min(0) + Q.max(0)) / 2; r = np.linalg.norm(Q - c, axis=1).max() * 1.02; s = size / 2 / r; T = np.arange(len(Q)).reshape(-1, 3); G = np.cross(occ[:, 1] - occ[:, 0], occ[:, 2] - occ[:, 0]); num, den = np.zeros(len(q)), np.zeros(len(q)); k = np.arange(dirs) + 0.5; y = 1 - 2 * k / dirs; a = np.pi * (1 + 5 ** 0.5) * k; R = np.sqrt(1 - y * y)
    for d in np.stack([np.cos(a) * R, y, np.sin(a) * R], 1):
        w = np.maximum(m @ d, 0); on = w > 0
        if not on.any(): continue
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u); X, Y, Z = (Q - c) @ u * s + size / 2, (Q - c) @ v * s + size / 2, (Q - c) @ d; t, *_ = ras.raster(X, Y, Z, T, size, size); p = q[on] - c; px, py, pz = p @ u * s + size / 2, p @ v * s + size / 2, p @ d; ix, iy = px.astype(int).clip(0, size - 1), py.astype(int).clip(0, size - 1); f = t[iy, ix]; g = np.maximum(f, 0); nd = G[g] @ d; nd = np.where(np.abs(nd) < 1e-12, 1e-12, nd)
        pc = p - (Q[T[g, 0]] - c); z = pz - (pc * G[g]).sum(1) / nd                                                     # how far along d the thing in the way sits, exactly at this point
        free = (f < 0) | (z < pz + bias)
        if ground is not None and d[1] < -1e-3: h = q[on] - d * (q[on][:, 1:2] / d[1]); free &= ~((np.abs(h[:, 0]) < ground[0]) & (np.abs(h[:, 2]) < ground[1]))
        num[on] += w[on] * free; den[on] += w[on]
    return (num / np.maximum(den, 1e-9))[inv.reshape(-1)].reshape(n, 3).astype(np.float32)
