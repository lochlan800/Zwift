"""Paints the dogs. One picture for all of them (same body, same picture places): hair strokes and soft shade as grey, tinted red where the skin is dark (nose, lips, eye rims, claws, pads) and blue where it is bare and pink (inside the ears).
Coat colours are not in the picture: each point of the mesh carries three small numbers per pattern (white, dark, shade); the game cuts the edges along the hair."""
import sys, os
import numpy as np
from numba import njit
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, distance_transform_edt
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'rider'))
import ras
from base import ID, ISLE, EYE_AT, smooth, unit, normals


def flow(d):
    """which way the hair lies: downhill on a smooth slope from the nose to the tail, the toes and the ear tips"""
    V, T = d.V, d.T; n = len(V); c = np.zeros((len(T), 3))
    for k in range(3): a, b = V[T[:, (k + 1) % 3]] - V[T[:, k]], V[T[:, (k + 2) % 3]] - V[T[:, k]]; c[:, k] = (a * b).sum(1) / np.maximum(np.linalg.norm(np.cross(a, b), axis=1), 1e-10)
    i, j, w = np.concatenate([T[:, 1], T[:, 2], T[:, 0]]), np.concatenate([T[:, 2], T[:, 0], T[:, 1]]), np.clip(np.concatenate([c[:, 0], c[:, 1], c[:, 2]]), 0.02, 20) / 2; A = coo_matrix((np.r_[w, w], (np.r_[i, j], np.r_[j, i])), (n, n)).tocsr(); L = diags(np.asarray(A.sum(1)).ravel()) - A
    val = np.full(n, np.nan); val[V[:, 2] > 0.462] = 0.0; val[d.along > 0.985] = 1.25; low = V[:, 1] < 0.004; val[low] = 1.0
    for S in 'LR': e = d.ear[S]; q = (V[e['v']] - e['root']) @ e['a']; val[e['v'][q > e['L'] * 0.93]] = 0.42
    fix = ~np.isnan(val); f = np.flatnonzero(~fix); x = np.where(fix, val, 0); x[f] = spsolve(L[f][:, f].tocsc(), -(L[f][:, np.flatnonzero(fix)] @ x[fix])); N = normals(V, T); g = np.zeros((n, 3)); area = np.zeros(n)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); A2 = np.linalg.norm(fn, axis=1); fn = fn / np.maximum(A2, 1e-14)[:, None]; gr = sum(np.cross(fn, V[T[:, (k + 2) % 3]] - V[T[:, (k + 1) % 3]]) * x[T[:, k]][:, None] for k in range(3)) / np.maximum(A2, 1e-12)[:, None]
    for k in range(3): np.add.at(g, T[:, k], gr * A2[:, None])
    g += np.array([0, -0.18, -0.10]) * np.median(np.linalg.norm(g, axis=1)); g -= N * (g * N).sum(1, keepdims=True); return unit(g), x


@njit(cache=True, fastmath=True)
def comb(noise, tid, dx, dy, per, length, out):     # smear the noise along the hair; brighter towards the root, so strokes read as overlapping tufts
    H, W = noise.shape
    for j in range(H):
        for i in range(W):
            if tid[j, i] < 0: continue
            s, w = 0.0, 0.0
            for sg in (-1, 1):
                x, y = i + 0.0, j + 0.0; n = min(60, int(length * per[j, i] / 0.8) + 1)
                for k in range(n):
                    a, b = int(x + 0.5), int(y + 0.5)
                    if a < 0 or b < 0 or a >= W or b >= H or tid[b, a] < 0: break
                    t = k / n; q = (1 - t) ** 1.3 if sg > 0 else max(0.0, 1 - t * 3.2)
                    s += noise[b, a] * q; w += q * q; x += sg * dx[b, a] * 0.8; y += sg * dy[b, a] * 0.8
            out[j, i] = s / max(w, 1e-6) ** 0.5


def fields(d, size):
    """what lies under every pixel of the picture"""
    uv, F, of = d.UV * [size, -size] + [0, size], d.F[~d.mouthF], d.of; tid, a, b = ras.raster(uv[:, 0], uv[:, 1], np.zeros(len(uv)), F, size, size); m = tid >= 0; g = lambda A: ras.gather(A[of], F, tid, a, b); f = d.of[F]; E1, E2 = d.V[f[:, 1]] - d.V[f[:, 0]], d.V[f[:, 2]] - d.V[f[:, 0]]; D1, D2 = uv[F[:, 1]] - uv[F[:, 0]], uv[F[:, 2]] - uv[F[:, 0]]
    return dict(tid=tid, m=m, g=g, E1=E1, E2=E2, D1=D1, D2=D2, F=F, uv=uv, isle=np.where(m, d.isle[F[np.maximum(tid, 0), 0]], -9))


def spread(im, m, r):                              # carry the colours a little past the edges of the pieces
    q = distance_transform_edt(~m, return_indices=True); return np.where((q[0] <= r)[..., None] if im.ndim == 3 else q[0] <= r, im[q[1][0], q[1][1]], np.median(im[m], axis=0))


def picture(d, size=1024, say=print):
    from paint import openness
    f = fields(d, size); m, tid, g = f['m'], f['tid'], f['g']; fl, slope = flow(d); D = g(fl); t = np.maximum(tid, 0); E1, E2, D1, D2 = (f[k][t] for k in ('E1', 'E2', 'D1', 'D2'))
    a11, a12, a22 = (E1 * E1).sum(-1), (E1 * E2).sum(-1), (E2 * E2).sum(-1); b1, b2 = (D * E1).sum(-1), (D * E2).sum(-1); det = np.maximum(a11 * a22 - a12 * a12, 1e-16); p, q = (b1 * a22 - b2 * a12) / det, (b2 * a11 - b1 * a12) / det; du = p[..., None] * D1 + q[..., None] * D2; per = np.linalg.norm(du, axis=-1); du = du / np.maximum(per, 1e-6)[..., None]      # pixels per metre along the hair
    rng = np.random.default_rng(7); wh = rng.standard_normal((size, size)); no = gaussian_filter(wh, 0.55); no /= no.std(); clump = gaussian_filter(rng.standard_normal((size, size)), 2.2); clump /= clump.std(); lay = np.zeros((2, size, size)); hair = g(np.where(np.isin(d.lab, [43, 39, 41, 48, 42, 49, 40, 47]), 0.007, 0.018)[:, None])[..., 0]
    for k, (n0, L) in enumerate(((no, 1.0), (clump, 1.6))): comb(n0, tid, du[..., 0], du[..., 1], np.clip(per * hair / 0.018, 0, 4000), 0.018 * L, lay[k])
    x = [l / max(l[m].std(), 1e-6) for l in lay]; stroke = np.clip(0.72 * x[0] + 0.5 * x[1], -2.6, 2.6); say('hair', round(float(np.median(per[m])), 0), 'pixels per metre')
    V, N = d.V, normals(d.V, d.T); jaw = d.W[:, ID['jaw']][:, None]; h = d.J[ID['jaw']]; c, s = np.cos(-0.46), np.sin(-0.46); shut = V * (1 - jaw) + ((V - h) @ np.array([[1, 0, 0], [0, c, -s], [0, s, c]]).T + h) * jaw; op = openness(shut, d.T, normals(shut, d.T), views=70, size=520); op = np.clip(op / np.percentile(op, 92), 0, 1); op[d.lab == -1] = 0.3; say('shade')
    P, isle = g(V), f['isle']; near = lambda pts: cKDTree(pts).query(P.reshape(-1, 3), distance_upper_bound=0.03)[0].reshape(size, size); soft = gaussian_filter(rng.standard_normal((size, size)), 1.6); soft /= soft.std()
    de = near(V[d.rim]); dl = near(V[d.lipline]); dn = near(V[np.unique(np.concatenate([d.isles[45]]))]); dark = np.zeros((size, size)); wob = soft * 0.0004
    dark = np.maximum(dark, 1 - smooth(0.0014, 0.0040, de + wob)); dark = np.maximum(dark, 0.92 * (1 - smooth(0.0022, 0.0052, dl + wob))); dark = np.maximum(dark, 1 - smooth(0.0004, 0.0016, dn + wob)); dark[isle == 45] = 1
    for k in (8, 20, 28, 34): dark = np.maximum(dark, (isle == k) * smooth(0.25, 0.75, g(np.maximum(0, -N[:, 1])[:, None])[..., 0]) * 0.85)
    tips = [q[(lambda s: s > s.max() - 0.0055)(V[q, 2] - 0.55 * V[q, 1])] for q in (d.isles[k] for k in (11, 12, 13, 14, 23, 24, 25, 26, 29, 30, 31, 32, 35, 36, 37, 38))]; dc = near(V[np.concatenate(tips)]); claw = (1 - smooth(0.0010, 0.0030, dc)) * (P[..., 1] < 0.016); dark = np.maximum(dark, claw * 0.9)
    e = {S: d.ear[S] for S in 'LR'}; pink = np.zeros((size, size))
    for S, k in (('L', 49), ('R', 42)): s = (P - e[S]['root']) @ e[S]['a'] / e[S]['L']; pink = np.maximum(pink, (isle == k) * (1 - smooth(0.35, 0.95, s)) * 0.8)
    grey = np.clip(0.76 + 0.095 * stroke, 0.30, 1.0) * (0.42 + 0.58 * g(op[:, None])[..., 0] ** 0.8); smoothskin = np.maximum(dark, pink * 0.8); flat = 0.80 * (0.42 + 0.58 * g(op[:, None])[..., 0]) + 0.035 * soft; grey = grey * (1 - smoothskin) + flat * smoothskin; grey = np.clip(grey, 0.16, 1)
    eye = isle == 60; u = (np.arange(size) + 0.5) / size; X, Y = np.meshgrid(u, u); r = np.hypot(X - EYE_AT[0], Y - EYE_AT[1]) / EYE_AT[2] * 66 / 57.3; dark[eye] = 0; pink[eye] = 0      # r: angle from the middle of the ball. Pupil, iris, dark edge, white of the eye
    ball = 0.04 + 0.52 * smooth(0.21, 0.27, r) * (1 - 0.45 * smooth(0.27, 0.62, r)) * (1 - smooth(0.60, 0.70, r)) + 0.42 * smooth(0.76, 0.90, r); grey = np.where(eye, ball, grey)
    im = np.stack([grey, grey * (1 - 0.8 * dark), grey * (1 - 0.8 * pink)], -1); im = spread(im, m, 12); return np.clip(im, 0, 1), dict(m=m, P=P, fields=f, dark=dark, pink=pink, slope=slope)


# ------------------------------------------------------------------------------------------- coats: white, dark, shade at every point (0..1; an edge lies at 0.5)
def lumps(P, seed, size, octaves=2):
    rng = np.random.default_rng(seed); s = np.zeros(len(P)); w = 0
    for o in range(octaves):
        f = 1 / size * 2 ** o; a = 0.6 ** o
        for _ in range(10): k = unit(rng.standard_normal(3)) * f * rng.uniform(0.7, 1.4); s += a * np.sin(P @ k * 2 * np.pi + rng.uniform(0, 2 * np.pi)); w += a * a / 2
    return s / np.sqrt(w * 10 / 1)


def blob(P, c, r, both=False):                     # 1 in the middle, 0 at the edge, below 0 outside
    q = np.abs(P[:, :1]) if both else P[:, :1]; Q = np.concatenate([q, P[:, 1:]], 1); return 1 - np.linalg.norm((Q - np.array(c)) / np.array(r), axis=1)


def edge(x, w=0.045): return np.clip(0.5 + x / w * 0.5, 0, 1)                      # x: metres inside the edge


def coats(d):
    """-> {breed: [pattern, pattern]}, each (points, 3): white, dark, shade (0.5 = as it is)"""
    V = d.V; x, y, z = V.T; ax = np.abs(x); N = normals(V, d.T); W = d.W; H = W[:, ID['head']] + W[:, ID['jaw']] + W[:, ID['earL']] + W[:, ID['earR']]; H[np.isin(d.lab, [41, 48, 42, 49, 40, 47])] = 1; al = d.along; tail = W[:, 9:13].sum(1); n1, n2, n3 = lumps(V, 1, 0.30), lumps(V, 2, 0.13), lumps(V, 3, 0.07, 1); n = 0.010 * n1 + 0.006 * n2 + 0.003 * n3
    low = np.isin(d.lab, [0]) ; under = smooth(0.1, 0.8, -N[:, 1]); ears = np.isin(d.lab, [41, 48]) * 1.0; frontleg = sum(W[:, ID[k + s]] for k in ('fore', 'hand', 'toesF') for s in 'LR'); hindleg = sum(W[:, ID[k + s]] for k in ('shank', 'foot', 'toesH') for s in 'LR'); leg = np.clip(frontleg + hindleg, 0, 1); inner = np.clip(1 - ax / 0.07, 0, 1) * leg
    chest = np.minimum(0.62 - 0 * y, 0.05 - ax) * 1.0; Z = np.zeros(len(V)); st = lambda w, k, s: np.stack([np.clip(w, 0, 1), np.clip(k, 0, 1), np.clip(s, 0, 1)], 1); zz = (z + 0.42) / 0.89
    pale = 0.55 * under * (1 - H) + 0.45 * np.exp(-((z + 0.40) / 0.05) ** 2 - ((y - 0.40) / 0.08) ** 2) + 0.35 * smooth(0.0, 0.7, N[:, 2]) * smooth(0.12, 0.2, z) * (1 - H) * (1 - leg) + 0.35 * inner + 0.25 * H * smooth(0.36, 0.42, z) * (y < 0.67) + 0.3 * tail * under; top = smooth(0.2, 0.9, N[:, 1]) * (1 - leg)
    lab1 = st(0.42 * np.clip(pale, 0, 1), 0.30 * ears + 0.05 * top, 0.5 - 0.06 * ears - 0.08 * top * (1 - H) + 0.06 * n1 + 0.18 * pale)
    lab2 = st(np.maximum(edge(0.022 - np.linalg.norm(np.c_[ax * 0.9, (y - 0.42) * 0.62, (z - 0.235) * 0.6], axis=1) + 0.3 * n, 0.03) * (z > 0.15), 0.35 * pale), 0.3 * ears, 0.5 - 0.10 * ears - 0.06 * top + 0.05 * n1 + 0.10 * pale)      # a little white star on the chest
    # shepherd: black saddle, dark muzzle and ear backs, tail dark along the top, pale underneath
    body = (1 - H) * (1 - leg); sad = (y - (0.455 - 0.050 * np.exp(-((z + 0.02) / 0.12) ** 2) + 0.030 * smooth(-0.22, -0.34, z) + 0.05 * smooth(0.12, 0.22, z) * 0)) ; neck = W[:, ID['neck1']] + W[:, ID['neck2']]; nape = 0.05 * (N @ unit(np.array([0, 0.62, -0.78])) - 0.50 - 0.25 * smooth(0.60, 0.70, y))
    t = smooth(0.13, 0.27, z + 0.55 * (y - 0.52)) * (1 - leg); d1 = nape * t + np.clip(sad, -0.04, 0.04) * (1 - t) + n * 1.0; d1 = np.where(leg > 0.5, -0.05, d1); d1 = np.where(tail > 0.5, 0.05 * N[:, 1] + 0.03 * smooth(0.6, 0.9, al) + n, d1); muz = 0.030 - np.maximum(0, 0.402 - z) * 0.9 - np.maximum(0, y - 0.690) * 1.2 + n * 0.5; face = np.maximum(muz, 0.016 - np.linalg.norm(np.c_[(ax - 0.026), (y - 0.704), (z - 0.36)], axis=1) + n * 0.2); d1 = np.where(H > 0.5, np.maximum(face, np.where(ears > 0, 0.012 + n, -0.03) + 0.022 * smooth(0.5, 0.9, N[:, 1]) * (z < 0.34)), d1)
    lt = np.maximum.reduce([0.035 * under - 0.012, 0.020 * inner * 2 - 0.012, np.where((H > 0.5) & (ears == 0), 0.016 - np.abs(y - 0.655) * 0.6 - np.abs(z - 0.33) * 0.35, -0.05), np.where(neck + W[:, 0] > 0.5, smooth(0.2, 0.9, N[:, 2]) * 0.05 - 0.03, -0.05)]) + n
    shep1 = st(0.8 * edge(lt, 0.07), edge(d1, 0.050), 0.5 + 0.10 * n2 * 0.5 - 0.10 * leg * smooth(0.0, 0.6, -N[:, 2])); shep2 = st(0.6 * edge(lt, 0.07), edge(np.where(H > 0.5, face, d1 + 0.05 * (1 - leg)), 0.055), 0.5 + 0.06 * n2)       # the second one nearly all dark
    # lurcher: one colour with white socks, chest and blaze; or white with big patches
    toes = np.where(leg > 0.4, 0.050 - y, -0.05); ch = np.where((z > 0.12) & (H < 0.5), 0.045 - np.linalg.norm(np.c_[ax, np.maximum(0, y - 0.52) * 0.7], axis=1) + 0.03 * smooth(0.3, 0.9, N[:, 2]) - 0.02, -0.05); blaze = np.where(H > 0.5, 0.0085 - ax - np.maximum(0, 0.335 - z) * 0.2 + 0.007 * smooth(0.40, 0.45, z), -0.05); tip = np.where(tail > 0.5, (al - 0.86) * 0.35, -0.05)
    w1 = np.maximum.reduce([toes, ch, blaze, tip]) + 0.45 * n; lur1 = st(edge(w1, 0.035), edge(np.where(H > 0.5, muz * 0.7 - 0.017, -0.05), 0.05) * (w1 < 0), 0.5 + 0.05 * n1 + 0.16 * pale - 0.14 * top * (1 - H))
    pat = np.maximum.reduce([blob(V, (0.06, 0.50, -0.02), (0.12, 0.12, 0.13)) * 0.11, blob(V, (-0.05, 0.48, -0.16), (0.10, 0.12, 0.12)) * 0.10, blob(V, (0.02, 0.50, -0.31), (0.10, 0.09, 0.08)) * 0.08, np.where(H > 0.5, ax - 0.013 + 0.01 * (z < 0.34) - np.maximum(0, z - 0.40) * 0.9, -0.05)]) + 1.1 * n
    lur2 = st(edge(-pat, 0.04), edge(np.where(H > 0.5, muz - 0.03, -0.05), 0.05), 0.5 + 0.05 * n1)
    # terrier: white with a coloured head and a patch or two; or tan all over with a dark saddle
    hd = np.where(H > 0.5, np.minimum(ax - 0.0095 - np.maximum(0, z - 0.36) * 0.12, 0.030 - np.maximum(0, z - 0.385) * 1.1 + 0.3 * n), np.where(neck > 0.5, (y - 0.655) + 0.02 * N[:, 1], -0.05)); tp = np.maximum.reduce([hd, blob(V, (0.0, 0.53, -0.33), (0.11, 0.10, 0.085)) * 0.085, np.where(tail > 0.5, (0.42 - al) * 0.2, -0.05), blob(V, (0.07, 0.49, -0.03), (0.09, 0.10, 0.09)) * 0.08]) + 0.8 * n
    ter1 = st(edge(-tp, 0.032), edge(np.where(H > 0.5, 0.020 * ears - 0.012 + (y - 0.735) * 0.4, np.where(z < 0.1, np.minimum(tp + 0.004, 0.02), -0.05)), 0.032), 0.5 + 0.04 * n1); ter2 = st(np.maximum(0.55 * edge(lt - 0.01, 0.06), edge(ch * 0.8 - 0.012 + 0.3 * n, 0.03)), edge(np.where(H > 0.5, 0.010 * ears - 0.012, d1 - 0.012), 0.06), 0.5 + 0.05 * n2)
    return dict(labrador=[lab1, lab2], lurcher=[lur1, lur2], shepherd=[shep1, shep2], terrier=[ter1, ter2])


# colours offered for each breed: which pattern, main, light, dark, and how soft the edges between them are
PALETTE = dict(
    labrador=[(0, '#b39168', '#ddcbae', '#93704a', 0.50), (1, '#1a191c', '#4a4540', '#0e0e10', 0.35), (0, '#51301f', '#7a5238', '#321c12', 0.50), (0, '#925c36', '#b98c62', '#6e4226', 0.50)],
    lurcher=[(0, '#a27c58', '#eae5dc', '#3b2c22', 0.20), (0, '#4c4f57', '#e4e2de', '#2c2e33', 0.20), (0, '#1d1c1f', '#eae7e2', '#101012', 0.20), (1, '#96704c', '#e8e4dc', '#4a3424', 0.18)],
    shepherd=[(0, '#8f623a', '#bd9c74', '#1b1715', 0.36), (0, '#7c6349', '#b3a084', '#231e1a', 0.36), (1, '#7d5531', '#a37f56', '#17151a', 0.36)],
    terrier=[(0, '#8f5a30', '#e6e2da', '#231d1b', 0.16), (0, '#7a4a28', '#e6e2da', '#7a4a28', 0.16), (1, '#916440', '#c8b492', '#2b211c', 0.36), (1, '#9a7048', '#cfbe9e', '#6b4c30', 0.36)])


def tolin(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def compose(pic, mask, pal):
    """the game's own sum, for looking at coats here. pic (.., 3), mask (.., 3), colours -> linear colour"""
    g = pic[..., 0]; dark = np.clip((1 - pic[..., 1] / np.maximum(g, 0.05)) / 0.8, 0, 1)[..., None]; pink = np.clip((1 - pic[..., 2] / np.maximum(g, 0.05)) / 0.8, 0, 1)[..., None]; main, light, deep = (tolin(c) for c in pal[1:4]); s = pal[4]; r = (g - 0.72) * 0.6
    w, k = (smooth(0.5 - s, 0.5 + s, mask[..., i] + r)[..., None] for i in (0, 1)); c = main * (1 - w) + light * w; c = c * (1 - k) + deep * k; c = c * (0.5 + mask[..., 2:3]) * (g[..., None] / 0.72) ** 1.35
    c = c * (1 - dark) + np.array([0.020, 0.017, 0.016]) * (g[..., None] / 0.72) * dark; return c * (1 - pink) + np.array([0.42, 0.22, 0.18]) * g[..., None] * pink
