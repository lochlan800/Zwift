"""Details the library cars lack or show in another way: lamp insides, indicator zones, two-tone paint, British number plates, and a dark core behind the panels."""
import numpy as np
from scipy import ndimage as nd
import ras, bits
from gather import PAINT, PAINT2, SOLID, GLASS, LAMP, HEAD, TAIL, AMBER, CLEAR
TURNF, TURNR = 9, 10                                   # front and rear lamps whose outer part blinks amber

# (kind now, axis 1 = height / 0 = distance from the middle, [(up to, kind) ...]): lamps are cut along these lines
ZONES = dict(
    micra=[(TAIL, 1, [(0.845, TAIL), (0.885, CLEAR), (0.945, AMBER), (9, TAIL)])], c3=[(TAIL, 1, [(0.86, TAIL), (0.93, CLEAR), (1.03, AMBER), (9, TAIL)])],
    leon=[(TAIL, 1, [(0.855, CLEAR), (9, TAIL)]), (CLEAR, 0, [(0.56, CLEAR), (9, AMBER)])], tesla=[(HEAD, 0, [(0.80, HEAD), (9, TURNF)]), (TAIL, 0, [(0.70, TAIL), (9, TURNR)])],
    etron=[(HEAD, 0, [(0.79, HEAD), (9, TURNF)]), (TAIL, 0, [(0.66, TAIL), (9, TURNR)])], van=[(HEAD, 0, [(0.80, HEAD), (9, TURNF)]), (TAIL, 1, [(0.945, TAIL), (1.05, CLEAR), (1.18, TAIL), (1.40, AMBER), (9, TAIL)])],
    bus=[(HEAD, 0, [(1.02, HEAD), (9, TURNF)]), (TAIL, 1, [(1.30, TAIL), (1.50, AMBER), (9, TAIL)])])
# rear lamps whose clear cover hides only black: the cover itself becomes the red (amber above this height) lens
LENS = dict(merc=9, patrol=9, bus=1.3)
ZONES['merc'] = [(TAIL, 1, [(0.842, TAIL), (0.872, TURNR), (9, TAIL)])]; ZONES['patrol'] = [(TAIL, 1, [(1.125, TAIL), (1.165, CLEAR), (1.215, TURNR), (9, TAIL)])]
# round reflectors behind the lamp cover: x, y, radius, kind
BOWLS = dict(c3=[(-0.585, 0.795, 0.058, HEAD), (-0.680, 0.840, 0.046, HEAD), (-0.725, 0.775, 0.024, AMBER)], leon=[(-0.655, 0.700, 0.046, HEAD), (-0.555, 0.705, 0.038, HEAD), (-0.735, 0.705, 0.024, AMBER)])
# the same, but the lamp's many small facets behind the cover are taken out first: x, y, radius, kind, how far behind the cover, how big a piece may be to go
SWAP = dict(mini=[(-0.779, 0.873, 0.122, HEAD, 0.050, 0.60)], t2=[(-0.524, 0.743, 0.098, HEAD, 0.034, 0.21), (-0.636, 0.989, 0.047, AMBER, 0.022, 0.10)])
PLATE_W, PLATE_H = 0.52, 0.111


def split(d, on, ax, at):                              # cut the chosen triangles along a plane, everything else stays
    from tidy import cut
    i = np.flatnonzero(on & (d['P'][..., ax].min(1) < at) & (d['P'][..., ax].max(1) > at))
    if not len(i): return d
    p, n, j = cut(d['P'][i], d['N'][i], ax, at); k = np.ones(len(d['P']), bool); k[i] = False
    return {q: np.concatenate([v[k], p if q == 'P' else n if q == 'N' else v[i][j]]) for q, v in d.items()}


def add(d, P, N, kind, rgb, rough, metal):
    n = len(P); new = dict(P=P, N=N, kind=np.full(n, kind), rgb=np.tile(rgb, (n, 1)), rough=np.full(n, rough), metal=np.full(n, metal), part=np.full(n, d['part'].max() + 1), ok=np.ones(n, bool), wh=np.zeros(n, bool)); return {q: np.concatenate([v, new[q]]) for q, v in d.items()}


def mean_normal(P): g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]).sum(0); return g / np.linalg.norm(g)
def frame(n): a = np.cross([0, 1, 0], n); a /= np.linalg.norm(a); return a, np.cross(n, a)


def heights(P, n, c, w, h, step=0.004):                # how far the surface stands out along n over a w x h window around c (nan = nothing there)
    a, b = frame(n); W, H = int(np.ceil(w / step)) + 1, int(np.ceil(h / step)) + 1; Q = P.reshape(-1, 3) - c; near = (np.abs(Q @ a) < w).reshape(-1, 3).any(1) & (np.abs(Q @ b) < h * 3 + w * 0.3).reshape(-1, 3).any(1); Q = Q.reshape(-1, 3, 3)[near].reshape(-1, 3)
    if not len(Q): return np.full((H, W), np.nan), a, b
    X, Y, Z = Q @ a / step + W / 2, Q @ b / step + H / 2, Q @ n; F = np.arange(len(Q)).reshape(-1, 3); t, *r = ras.raster(X, Y, Z, F, W, H); g = np.cross(np.stack([X, Y, Z], 1)[F[:, 1]] - np.stack([X, Y, Z], 1)[F[:, 0]], np.stack([X, Y, Z], 1)[F[:, 2]] - np.stack([X, Y, Z], 1)[F[:, 0]]); yy, xx = np.mgrid[0:H, 0:W] + 0.5; out = np.full((H, W), np.nan); m = t >= 0; f = t[m]; k = np.where(np.abs(g[f, 2]) < 1e-12, 1e-12, g[f, 2]); p0 = np.stack([X, Y, Z], 1)[F[f, 0]]; out[m] = p0[:, 2] - (g[f, 0] * (xx[m] - p0[:, 0]) + g[f, 1] * (yy[m] - p0[:, 1])) / k
    return out, a, b


def bowl(c, n, r, seg=18):                             # a round reflector: flat, but its surface directions are those of a deep dish; with a small bulb in the middle
    a, b = frame(n); t = np.arange(seg + 1) * 2 * np.pi / seg; T = []
    def pt(q, i, th, up=0.0): e = np.cos(t[i]) * a + np.sin(t[i]) * b; return c + e * r * q + n * up, n * np.cos(th) - e * np.sin(th)
    R = [(0.24, 0.35), (0.6, 0.75), (0.93, 1.05), (1.0, -0.9)]
    for i in range(seg):
        for (q0, h0), (q1, h1) in zip(R, R[1:]): A, B, C, D = pt(q0, i, h0), pt(q1, i, h1), pt(q1, i + 1, h1), pt(q0, i + 1, h0); T += [[A, B, C], [A, C, D]]
        T.append([pt(0, i, 0, 0.004 + r * 0.12), pt(0.26, i, -1.0, 0.004), pt(0.26, i + 1, -1.0, 0.004)])
    T = np.array(T); from tidy import flip; return flip(T[:, :, 0].copy(), T[:, :, 1].copy())


def dress(name, d):
    from tidy import cut
    P, kind, part = d['P'], d['kind'], d['part']; lo, hi, cnt = bits.boxes(P, part); pk = np.zeros(len(cnt), int); pk[part] = kind
    # paint that shows through a lamp cover is really the inside of the lamp
    C = P.mean(1); cand = np.flatnonzero(np.isin(kind, (PAINT, PAINT2)) & d['ok'] & ~d['wh'])
    for i in np.flatnonzero(pk == LAMP):
        L = P[part == i]; n = mean_normal(L); c = L.mean((0, 1)); s = np.ptp(L.reshape(-1, 3), 0).max() + 0.02; h, a, b = heights(L, n, c, s, s, 0.003); q = C[cand] - c; x, y, zc = (q @ a / 0.003 + h.shape[1] / 2).astype(int), (q @ b / 0.003 + h.shape[0] / 2).astype(int), q @ n; ok = (x >= 0) & (y >= 0) & (x < h.shape[1]) & (y < h.shape[0]); v = np.full(len(q), np.nan); v[ok] = h[y[ok], x[ok]]; g = cand[(zc < v - 0.002) & (zc > v - (0.30 if name == 'micra' else 0.16))]; cor = (P[g].reshape(-1, 3) * 0.6 + np.repeat(C[g], 3, 0) * 0.4) - c; x, y = (cor @ a / 0.003 + h.shape[1] / 2).astype(int).clip(0, h.shape[1] - 1), (cor @ b / 0.003 + h.shape[0] / 2).astype(int).clip(0, h.shape[0] - 1); g = g if name == 'micra' else g[~np.isnan(h[y, x]).reshape(-1, 3).any(1)]; kind[g] = SOLID; d['rgb'][g] = 0.30; d['rough'][g] = 0.35; d['metal'][g] = 0.85
    if name == 'c3': g = (kind == HEAD) & (C[:, 1] > 0.6); kind[g] = SOLID; d['rgb'][g] = 0.22; d['rough'][g] = 0.3; d['metal'][g] = 0.85
    if name in LENS:
        c = d['P'].mean(1); on = (d['kind'] == LAMP) & (c[:, 2] < -0.55 * c[:, 2].max()); d['kind'][on] = np.where(c[on, 1] > LENS[name], AMBER, TAIL); d['rgb'][on] = (0.42, 0.40, 0.38); d['rough'][on] = 0.12; d['metal'][on] = 0
    for kd, ax, cuts in ZONES.get(name, []):
        for at, _ in cuts[:-1]:
            for v in ((-at, at) if ax == 0 else (at,)): d = split(d, d['kind'] == kd, ax, v)
        x = d['P'].mean(1)[:, ax]; x = np.abs(x) if ax == 0 else x; on = d['kind'] == kd; new = d['kind'].copy(); last = -9
        for at, to in cuts: new[on & (x > last) & (x <= at)] = to; last = at
        d['kind'] = new
    if name == 'leon': g = (d['kind'] == SOLID) & (d['P'].mean(1)[:, 2] > 1.6) & (np.abs(d['P'].mean(1)[:, 0]) > 0.38) & (np.abs(d['P'].mean(1)[:, 1] - 0.7) < 0.08) & d['ok'] & ~d['wh']; d['rgb'][g] = 0.10; d['rough'][g] = 0.35; d['metal'][g] = 0.7
    if name in BOWLS:
        L = d['P'][(d['kind'] == LAMP) & (d['P'][..., 2].min(1) > 1.4) & (d['P'][..., 0].max(1) < 0)]; n = mean_normal(L); n = n * 0.75 + np.array([0, 0, 0.25]); n /= np.linalg.norm(n); B = d['P'][d['ok'] & ~d['wh'] & (d['kind'] != LAMP)]
        for x, y, r, kd in BOWLS[name]:
            hh = heights(B, np.array([0, 0, 1.0]), np.array([x, y, 0.0]), 2 * r, 2 * r, 0.004)[0]; yy, xx = np.mgrid[0:hh.shape[0], 0:hh.shape[1]]; xx, yy = (xx + 0.5 - hh.shape[1] / 2) * 0.004, (yy + 0.5 - hh.shape[0] / 2) * 0.004; m = ~np.isnan(hh) & (np.hypot(xx, yy) < r) & (hh > np.nanmax(hh) - 0.15); A = np.stack([xx[m], yy[m], np.ones(m.sum())], 1); k = np.linalg.lstsq(A, hh[m], rcond=None)[0]; n = np.array([-k[0], -k[1], 1.0]); n /= np.linalg.norm(n); up = np.percentile(hh[m] - A @ k, 97) * n[2] + 0.003; p, m = bowl(np.array([x, y, k[2]]) + n * up, n, r); col = (0.85, 0.42, 0.10) if kd == AMBER else (0.80, 0.80, 0.82)
            for sg in (1, -1): d = add(d, p[:, ::sg] * [sg, 1, 1], m[:, ::sg] * [sg, 1, 1], kd, col, 0.14, 1.0)
    if name in SWAP:
        cover = d['P'][(d['kind'] == LAMP) & (d['P'][..., 2].min(1) > 1.4)]
        for x, y, r, kd, back, big in SWAP[name]:
            lo, hi, cnt = bits.boxes(d['P'], d['part']); s, c = hi - lo, (lo + hi) / 2; go = (np.hypot(np.abs(c[:, 0]) + x, c[:, 1] - y) < 0.06) & (s[:, 0] < big) & (c[:, 2] > 1.4) & ~((name == 'mini') & (s[:, 0] > 0.29) & (c[:, 2] > 1.86)); d['ok'][go[d['part']] & np.isin(d['kind'], (HEAD, AMBER, SOLID))] = False
            hh = heights(cover, np.array([0, 0, 1.0]), np.array([x, y, 0.0]), 2 * r, 2 * r, 0.004)[0]; yy, xx = np.mgrid[0:hh.shape[0], 0:hh.shape[1]]; xx, yy = (xx + 0.5 - hh.shape[1] / 2) * 0.004, (yy + 0.5 - hh.shape[0] / 2) * 0.004; m = ~np.isnan(hh) & (np.hypot(xx, yy) < r); A = np.stack([xx[m], yy[m], np.ones(m.sum())], 1); k = np.linalg.lstsq(A, hh[m], rcond=None)[0]; n = np.array([-k[0], -k[1], 1.0]); n /= np.linalg.norm(n); p, m = bowl(np.array([x, y, k[2]]) - n * back, n, r)
            for sg in (1, -1): d = add(d, p[:, ::sg] * [sg, 1, 1], m[:, ::sg] * [sg, 1, 1], kd, (0.85, 0.42, 0.10) if kd == AMBER else (0.80, 0.80, 0.82), 0.14, 1.0)
    if name in ('mini', 'bus'):                                                                              # a grille of shiny threads sparkles from afar: dark plastic
        lo, hi, cnt = bits.boxes(d['P'], d['part']); s, c = hi - lo, (lo + hi) / 2; g = ((s[:, 1] < 0.045) & (s[:, 0] > 0.30) & (np.abs(c[:, 2]) > 2.05) & (np.abs(c[:, 1] - np.where(c[:, 2] > 0, 0.75, 0.40)) < 0.1) & (cnt > 150)) if name == 'mini' else ((s[:, 0] > 1.2) & (s[:, 1] < 0.35) & (s[:, 2] < 0.05) & (c[:, 2] > 3.4) & (c[:, 1] < 0.95)); q = g[d['part']] & (d['kind'] == SOLID); d['rgb'][q] = 0.022; d['metal'][q] = 0; d['rough'][q] = 0.5; print('   dark grille', int(g.sum()), 'pieces')
    if name == 't2':                                                                                         # upper half and the V on the nose in the second colour, bumpers too
        d = split(d, d['kind'] == PAINT, 1, 1.262); lo, hi, cnt = bits.boxes(d['P'], d['part']); s = hi - lo; c = d['P'].mean(1); p = d['part']; v = (hi[:, 2] > 2.10) & (hi[:, 1] > 1.34) & (lo[:, 1] < 0.52); bump = (hi[:, 1] < 0.60) & (np.abs((lo + hi)[:, 2]) > 3.0); d['kind'][(d['kind'] == PAINT) & ((c[:, 1] > 1.262) | v[p] | bump[p])] = PAINT2
    if name == 'bus': d = split(d, d['kind'] == PAINT, 1, 2.62); d['kind'][(d['kind'] == PAINT) & (d['P'].mean(1)[:, 1] > 2.62)] = PAINT2          # the roof
    return d


def plates(P, old):                                    # British plates are wider and lower: find how far the bodywork stands out behind them
    out = []
    for x, y, z, ny, nz, off, w, h in old:
        n = np.array([0, ny, nz]); n /= np.linalg.norm(n); c = np.array([0.0, y, z]); hh, a, b = heights(P, n, c, PLATE_W, PLATE_H); v = hh[~np.isnan(hh)]; v = v[np.abs(v) < 0.09]; o = max(np.percentile(v, 96) + 0.004 if len(v) else 0, 0); out.append((*(c + n * o), ny, nz, o)); print('   plate at', np.round(c + n * o, 3), 'leaning', round(float(np.degrees(np.arcsin(n[1]))), 1), 'moved', round(o, 3), 'from', round(off, 3))
    return out


def core(P, glass, h=0.03, inside=0.07):                     # a black shape a few cm under the panels, so gaps look dark instead of see-through; -> triangles (n, 3, 3)
    lo = P.reshape(-1, 3).min(0) - 4 * h; dim = np.ceil((P.reshape(-1, 3).max(0) + 4 * h - lo) / h).astype(int); occ = np.zeros(dim, bool); L = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1); k = np.ceil(L / (h * 0.6)).astype(int).clip(1, 400)
    for n in np.unique(k):
        Q = P[k == n]; i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1), indexing='ij'); m = i + j <= n; u, v = i[m] / n, j[m] / n
        for q in np.array_split(Q, max(1, len(Q) * len(u) // 2000000)): S = (q[:, None, 0] * (1 - u - v)[None, :, None] + q[:, None, 1] * u[None, :, None] + q[:, None, 2] * v[None, :, None]).reshape(-1, 3); g = ((S - lo) / h).astype(int); occ[g[:, 0], g[:, 1], g[:, 2]] = True
    # inside = hidden from nearly every direction above the ground, and never to be seen through a window
    from tidy import balls
    vox = (np.argwhere(np.ones(dim, bool)) + 0.5) * h + lo; hid, thru = np.zeros(len(vox), np.int32), np.zeros(len(vox), bool); D = balls(48, 0.03); Q, Qg = P.reshape(-1, 3), glass.reshape(-1, 3); mid = (Q.min(0) + Q.max(0)) / 2; R = np.linalg.norm(Q - mid, axis=1).max() * 1.02; px = 0.025; W = int(2 * R / px); q = vox - mid
    def depth(Q, d, a, b): T = np.arange(len(Q)).reshape(-1, 3); X, Y, Z = (Q - mid) @ a / px + W / 2, (Q - mid) @ b / px + W / 2, (Q - mid) @ d; t, *r = ras.raster(X, Y, Z, T, W, W); e = np.full(W * W + 1, -9.0); m = np.flatnonzero(t.ravel() >= 0); e[m] = Z.reshape(-1, 3).mean(1)[t.ravel()[m]]; return e
    for d in D:
        a = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); u, v = (q @ a / px + W / 2).astype(int), (q @ b / px + W / 2).astype(int); at = np.where((u >= 0) & (v >= 0) & (u < W) & (v < W), v * W + u, W * W); z = q @ d; e = depth(Q, d, a, b)[at] > z; hid += e; thru |= ~e & (depth(Qg, d, a, b)[at] > z)
    inn = ((hid >= 0.92 * len(D)) & ~thru).reshape(tuple(dim)); inn[:, :int((0.17 - lo[1]) / h)] = False; inn = nd.binary_opening(inn, iterations=1); near = nd.distance_transform_edt(~occ) * h
    f = np.where(inn, np.minimum(near, nd.distance_transform_edt(inn) * h + 0.02) - inside, -h); f = nd.gaussian_filter(np.clip(f, -h, h), 1.2); lab, k = nd.label(f > 0); big = np.bincount(lab.ravel()) * h ** 3 > 0.02; big[0] = False; f = np.where(big[lab] | (f <= 0), f, -h * 0.5); s = f > 0
    # surface nets: one point per cell the surface runs through, one square per grid edge it crosses
    c = np.zeros(tuple(dim - 1), int); acc = np.zeros((*(dim - 1), 3)); cn = np.zeros(tuple(dim - 1)); E = [(np.array(p), np.array(q)) for p in np.ndindex(2, 2, 2) for q in np.ndindex(2, 2, 2) if sum(np.abs(np.array(p) - q)) == 1 and tuple(p) < tuple(q)]
    sl = lambda o: tuple(slice(o[i], dim[i] - 1 + o[i]) for i in range(3))
    for p, q in E: fp, fq = f[sl(p)], f[sl(q)]; x = (fp > 0) != (fq > 0); t = np.where(x, fp / np.where(fp == fq, 1, fp - fq), 0); acc += (p + (q - p) * t[..., None]) * x[..., None]; cn += x
    cell = np.argwhere(cn > 0); id = np.full(tuple(dim - 1), -1); id[tuple(cell.T)] = np.arange(len(cell)); V = (cell + acc[tuple(cell.T)] / cn[tuple(cell.T)][:, None] + 0.5) * h + lo; T = []
    for ax in range(3):
        o = np.eye(3, dtype=int)[ax]; a, b = [np.eye(3, dtype=int)[i] for i in range(3) if i != ax]; g0, g1 = s[:-1] if ax == 0 else s[:, :-1] if ax == 1 else s[:, :, :-1], s[1:] if ax == 0 else s[:, 1:] if ax == 1 else s[:, :, 1:]; g = np.argwhere(g0 != g1); g = g[((g[:, [i for i in range(3) if i != ax]] > 0).all(1))]; up = s[tuple(g.T)]; I = [id[tuple((g - w).T)] for w in (a + b, a, 0 * a, b)]; Q = np.stack(I, 1); Q = Q[(Q >= 0).all(1)]; T.append(np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]))
    F = np.concatenate(T); M = V[F]; G = np.stack(np.gradient(nd.gaussian_filter(f, 1.0)), -1); ce = np.clip(((M.mean(1) - lo) / h - 0.5).round().astype(int), 0, dim - 1); n = -G[tuple(ce.T)]; bad = (np.cross(M[:, 1] - M[:, 0], M[:, 2] - M[:, 0]) * n).sum(1) < 0; M[bad] = M[bad][:, ::-1]; print('   core', len(M), 'triangles, volume', round(s.sum() * h ** 3, 2), 'm3'); return M
