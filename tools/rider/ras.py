"""Small software painter: quick looks at a mesh from any side, and drawing a mesh flat into its picture coordinates (baking)."""
import numpy as np
from numba import njit


@njit(cache=True, fastmath=True)
def fill(X, Y, Z, F, W, H, buf, tid, ba, bb):     # nearest triangle and its two weights at every pixel; Z larger = nearer
    for t in range(F.shape[0]):
        a, b, c = F[t]; x0, y0, x1, y1, x2, y2 = X[a], Y[a], X[b], Y[b], X[c], Y[c]; d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if d == 0: continue
        i0, i1 = max(0, int(np.ceil(min(x0, x1, x2) - 0.5))), min(W - 1, int(np.floor(max(x0, x1, x2) - 0.5))); j0, j1 = max(0, int(np.ceil(min(y0, y1, y2) - 0.5))), min(H - 1, int(np.floor(max(y0, y1, y2) - 0.5)))
        for j in range(j0, j1 + 1):
            py = j + 0.5
            for i in range(i0, i1 + 1):
                px = i + 0.5; u = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / d; v = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / d
                if u < -1e-6 or v < -1e-6 or u + v > 1.000001: continue
                z = Z[a] * (1 - u - v) + Z[b] * u + Z[c] * v
                if z > buf[j, i]: buf[j, i] = z; tid[j, i] = t; ba[j, i] = u; bb[j, i] = v


def raster(X, Y, Z, F, W, H):
    buf = np.full((H, W), -1e30); tid = np.full((H, W), -1, np.int32); ba = np.zeros((H, W)); bb = np.zeros((H, W))
    fill(np.asarray(X, float), np.asarray(Y, float), np.asarray(Z, float), np.asarray(F, np.int64), W, H, buf, tid, ba, bb); return tid, ba, bb


def gather(A, F, tid, ba, bb):                    # a per-corner value at every covered pixel
    f = F[np.maximum(tid, 0)]; u, v = ba[..., None], bb[..., None]; return A[f[..., 0]] * (1 - u - v) + A[f[..., 1]] * u + A[f[..., 2]] * v


def normals(P, F):
    n = np.zeros_like(P); c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def view(P, F, yaw=0.0, pitch=0.0, centre=(0, 1, 0), span=2.0, size=(700, 700), N=None, col=None, flat=False, tex=None, uv=None, light=(0.4, 0.7, 0.6)):
    """yaw 0 = seen from the front (camera at +z), 90 = from the rider's left (+x)"""
    W, H = size; y, p = np.radians(yaw), np.radians(pitch); R = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]]) @ np.array([[np.cos(y), 0, -np.sin(y)], [0, 1, 0], [np.sin(y), 0, np.cos(y)]])
    Q = (P - np.asarray(centre)) @ R.T; k = H / span; tid, a, b = raster(Q[:, 0] * k + W / 2, H / 2 - Q[:, 1] * k, Q[:, 2], F, W, H); m = tid >= 0
    if flat: c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); n = (c / np.maximum(np.linalg.norm(c, axis=1, keepdims=True), 1e-12))[np.maximum(tid, 0)]
    else: n = gather(normals(P, F) if N is None else N, F, tid, a, b); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
    n = n @ R.T; l = np.asarray(light, float); l /= np.linalg.norm(l); s = 0.25 + 0.2 * n[..., 1] + 0.75 * np.maximum(0, n @ l)
    base = np.full((H, W, 3), 0.62) if col is None else gather(col, F, tid, a, b)
    if tex is not None: q = gather(uv, F, tid, a, b); h, w = tex.shape[:2]; base = tex[np.clip(((1 - q[..., 1]) * h).astype(int), 0, h - 1), np.clip((q[..., 0] * w).astype(int), 0, w - 1)]
    im = np.where(m[..., None], base * s[..., None], 0.16); return (np.clip(im, 0, 1) * 255).astype(np.uint8)
