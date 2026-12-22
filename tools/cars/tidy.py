"""Step 2: python3 -B tidy.py <work folder> [names...]      <name>.raw.npz -> <name>.half.npz
   badges and plates off, wheels apart, what glows sorted by colour, one half kept (the other is its mirror image), only triangles somebody can see."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'rider'))
import ras, bits
from gather import PAINT, PAINT2, SOLID, GLASS, LAMP, HEAD, TAIL, AMBER, CLEAR, PLATE, GAP
import dress, shade

# badges and lettering: boxes (x, y, z of the middle, largest size of a piece that goes); z counts from the middle of the car
OFF = dict(
    micra=[(0, 0.79, 1.68, 0.14), (0, 0.985, -1.64, 0.14)], c3=[(0, 0.86, 1.80, 0.21), (0, 1.02, -1.85, 0.12)], leon=[(0, 0.655, 2.01, 0.1), (0, 0.95, -2.02, 0.1)],
    mini=[(0, 0.931, 2.03, 0.24), (-0.487, 0.73, 2.157, 0.1)], etron=[(0, 0.743, 2.39, 0.31)], merc=[(0, 0.658, 2.31, 0.15), (0, 0.853, -2.26, 0.09)],
    patrol=[(0, 1.023, 2.67, 0.2), (0, 1.364, -2.67, 0.11)], t2=[(0, 1.02, 2.14, 0.45)], van=[(0, 0.86, 2.89, 0.26), (0, 1.3, -2.95, 0.3)], bus=[(0, 1.13, 3.56, 0.1), (-0.363, 1.02, 3.54, 0.1), (-0.127, 1.013, 3.548, 0.1), (0.132, 1.01, 3.548, 0.1), (0.352, 1.015, 3.542, 0.1)], tesla=[])
HUBS = dict(merc=0.09, patrol=0.09, van=0.12)       # wheels with a badge in the middle: pieces smaller than this go
CAPS = dict(merc=(0.030, (0.10, 0.10, 0.11), 0.4, 0.8), patrol=(0.038, (0.03, 0.03, 0.035), 0.4, 0.3), van=(0.052, (0.035, 0.035, 0.037), 0.6, 0.0), bus=(0.050, (0.30, 0.31, 0.33), 0.45, 0.9))      # a plain cap instead: radius, colour, roughness, metal
FULL = ('bus',)                                       # both sides differ (the door): nothing is mirrored
DISCS = dict(merc=(0, 0.658, 0.079, (0.012, 0.012, 0.013), 0.25, 0.2), van=(0, 0.855, 0.105, (0.022, 0.022, 0.023), 0.55, 0.0))                                      # the same for the hole a badge leaves in a grille
TWO = dict(mini='roof')                                # a roof in a second colour


def flip(P, N):                                        # corners always run so that the outside faces out
    g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); b = (g * N.sum(1)).sum(1) < 0; P[b], N[b] = P[b][:, ::-1], N[b][:, ::-1]; return P, N


def cut(P, N, ax, at, keep=None):                      # split triangles along a plane; keep = -1 / 1: only that side stays. returns P, N, index of the old triangle
    d = P[..., ax] - at; d = np.where(np.abs(d) < 1e-5, 0, d); lo, hi = d.min(1), d.max(1); whole = (lo >= 0) | (hi <= 0); idx = [np.flatnonzero(whole)]; Ps, Ns = [P[whole]], [N[whole]]
    for i in np.flatnonzero(~whole):
        for sg in (-1, 1):
            poly = []
            for k in range(3):
                a, b = k, (k + 1) % 3
                if d[i, a] * sg >= 0: poly.append((P[i, a], N[i, a]))
                if d[i, a] * d[i, b] < 0: t = d[i, a] / (d[i, a] - d[i, b]); q = P[i, a] + t * (P[i, b] - P[i, a]); q[ax] = at; poly.append((q, N[i, a] + t * (N[i, b] - N[i, a])))
            for k in range(1, len(poly) - 1): Ps.append(np.array([[poly[0][0], poly[k][0], poly[k + 1][0]]])); Ns.append(np.array([[poly[0][1], poly[k][1], poly[k + 1][1]]])); idx.append([i])
    P, N, idx = np.concatenate(Ps), np.concatenate(Ns), np.concatenate(idx)
    if keep: ok = (P[..., ax].mean(1) - at) * keep > 0; P, N, idx = P[ok], N[ok], idx[ok]
    return P, N, idx


def disc(c, r, ax, sg, dome=0.12, n=18):              # a round plate, slightly domed, facing sg along axis ax
    u, v = [i for i in range(3) if i != ax]; a = np.arange(n + 1) * 2 * np.pi / n; T = []
    def pt(rr, t): p = np.zeros(3); p[u], p[v], p[ax] = np.cos(t) * r * rr, np.sin(t) * r * rr, sg * r * dome * (1 - rr * rr); m = np.zeros(3); m[u], m[v], m[ax] = 2 * dome * rr * np.cos(t), 2 * dome * rr * np.sin(t), sg; return p + c, m / np.linalg.norm(m)
    for i in range(n):
        T.append([pt(0, 0), pt(0.6, a[i]), pt(0.6, a[i + 1])]); T.append([pt(0.6, a[i]), pt(1, a[i]), pt(1, a[i + 1])]); T.append([pt(0.6, a[i]), pt(1, a[i + 1]), pt(0.6, a[i + 1])])
    T = np.array(T); return flip(T[:, :, 0].copy(), T[:, :, 1].copy())


def balls(n, low): i = np.arange(n) + 0.5; y = 1 - i / n * (1 - low); a = np.pi * (1 + 5 ** 0.5) * i; r = np.sqrt(np.maximum(0, 1 - y * y)); return np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)


def seen(P, look, size=1300, views=56, low=-0.04):     # look: which triangles are in the way; -> which of them can be seen from somewhere (only ever from their front)
    out = np.zeros(len(P), bool); c = (P.reshape(-1, 3).min(0) + P.reshape(-1, 3).max(0)) / 2; r = np.linalg.norm(P.reshape(-1, 3) - c, axis=1).max() * 1.01; s = size / 2 / r; G = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); Q = P.reshape(-1, 3) - c; F = np.arange(len(Q)).reshape(-1, 3)
    for d in np.concatenate([balls(views, low), [[np.cos(a), 0.02, np.sin(a)] for a in np.arange(0, 2 * np.pi, np.pi / 8)]]):
        a = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); f = np.flatnonzero(look & (G @ d > 0)); t, _, _ = ras.raster(Q @ a * s + size / 2, Q @ b * s + size / 2, Q @ d, F[f], size, size); out[f[np.unique(t[t >= 0])]] = True
    return out


def tidy(work, name):
    z = {k: v for k, v in np.load(f'{work}/{name}.raw.npz').items()}; g = [str(s).lower() for s in z['groups']]; P, N = z['P'].astype(float), z['N'].astype(float); kind, rgb, rough, metal, grp = z['kind'], z['rgb'].astype(float), z['rough'].astype(float), z['metal'].astype(float), z['group']
    if name == 'bus': P = P * 0.72
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9); P, N = flip(P, N); part = bits.pieces(P, kind * 100 + grp); W = bits.wheels(P, kind, part)
    x0 = np.mean([w[0] for w in W]); z0 = (P[..., 2].min() + P[..., 2].max()) / 2; P[..., 0] -= x0; P[..., 2] -= z0; W = [(w[0] - x0, w[1], w[2] - z0, w[3], w[4]) for w in W]; H = P[..., 1].max(); L0, L1 = P[..., 2].min(), P[..., 2].max(); lo, hi, cnt = bits.boxes(P, part); s, m = hi - lo, (hi + lo) / 2; gone = np.zeros(len(cnt), bool)
    pk = np.zeros(len(cnt), int); pk[part] = kind
    for x, y, zz, big in OFF[name]: gone |= (np.abs(m - [x, y, zz]) < [0.07, 0.07, 0.12]).all(1) & (s.max(1) < big) & (pk == SOLID)
    # number plates: remember where they are
    pl = (pk == PLATE) | ((cnt == 12) & (np.abs(m[:, 0]) < 0.12) & (s[:, 0] > 0.24) & (s[:, 0] < 0.4) & (s[:, 1] > 0.1) & (s[:, 1] < 0.2) & (s[:, 2] < 0.06)); plates = []
    for i in np.flatnonzero(pl): t = part == i; a = bits.area(P[t]); n = np.cross(P[t][:, 1] - P[t][:, 0], P[t][:, 2] - P[t][:, 0]); f = n[:, 2] * np.sign(m[i, 2]) > 0; nn = n[f].sum(0); nn /= np.linalg.norm(nn); out = (P[t][f] @ nn).max(); plates.append((m[i, 0], m[i, 1], m[i, 2], nn[1], nn[2], out - m[i] @ nn, s[i, 0], s[i, 1]))
    gone |= pl; ok = ~gone[part]
    # which glass is a window and which covers a lamp
    win = (hi[:, 1] > 0.72 * H) & ~((s[:, 0] < 0.5) & (s[:, 2] < 0.12)); q = np.isin(kind, (GLASS, LAMP)); kind[q] = np.where(win[part[q]], GLASS, LAMP)
    # what glows
    C, sat = P.mean(1), rgb.max(1) - rgb.min(1); red = (rgb[:, 0] > 0.08) & (rgb[:, 0] > 2.6 * rgb[:, 1]) & (rgb[:, 0] > 2.6 * rgb[:, 2]); amb = (rgb[:, 0] > 0.2) & (rgb[:, 1] > 0.12 * rgb[:, 0]) & (rgb[:, 1] < 0.75 * rgb[:, 0]) & (rgb[:, 2] < 0.45 * rgb[:, 1]); sol = kind == SOLID; wh = np.zeros(len(P), bool)
    for w in W: wh |= bits.in_wheel(P, w)
    front, back = C[:, 2] > L1 - 0.75, C[:, 2] < L0 + 0.75; low = C[:, 1] < 0.78 * H if name not in ('van', 'bus') else np.ones(len(P), bool); side = np.abs(C[:, 0]) > 0.30; lamp = [i for i in np.flatnonzero((np.bincount(part, kind == LAMP) > 0))]; near = np.zeros(len(P), bool)
    for i in lamp: near |= ((P > lo[i] - [0.02, 0.02, 0.14]) & (P < hi[i] + [0.02, 0.02, 0.14])).all((1, 2))
    near = (np.bincount(part, near, len(cnt)) / np.maximum(cnt, 1) > 0.75)[part]                       # whole pieces only
    if name in ('micra', 'c3', 'leon'):
        for i, n in enumerate(g):
            if 'lightsback' in n or 'lightback' in n: kind[grp == i] = TAIL
        if name == 'micra': kind[(grp == 0) & back & side & (C[:, 1] > 0.66)] = TAIL
        fr = sol & front & side & (near | np.array(['lightfront' in n or 'lightsfront' in n for n in g])[grp]); kind[fr & (rgb.mean(1) > 0.12)] = HEAD
    else:
        kind[sol & red & back & ~wh] = TAIL; kind[sol & amb & (front | back) & ~wh] = AMBER; kind[sol & near & front & ~red & ~amb & (rgb.mean(1) > 0.10) & ~wh] = HEAD; kind[sol & near & back & side & ~red & ~amb & (rgb.mean(1) > 0.25) & ~wh] = CLEAR
        if name in ('van', 'bus'): l = np.array(['lights' in n and 'glass' not in n for n in g])[grp] & ~wh; kind[l & front] = HEAD; kind[l & back] = TAIL
    if name == 'bus': rgb[(kind == SOLID) & (np.abs(C[:, 0]) > 0.9) & (C[:, 1] > 1.55) & (C[:, 1] < 2.75) & (np.abs(C[:, 2]) < 3.2)] = 0.012
    if TWO.get(name) == 'roof': kind[(kind == SOLID) & (C[:, 1] > 0.87 * H) & (s[part, 0] > 0.9) & (rgb.mean(1) < 0.1)] = PAINT2
    on = ok & bits.in_wheel(P, W[0]); w = dict(P=P[on] - np.array(W[0][:3]), N=N[on], kind=kind[on], rgb=rgb[on], rough=rough[on], metal=metal[on]); face = w['P'][..., 0].min()
    if name in HUBS: q = bits.pieces(w['P'], w['kind']); a, b, _ = bits.boxes(w['P'], q); hub = ((b - a).max(1) < HUBS[name]) & (np.hypot(*((a + b) / 2)[:, 1:].T) < 0.05); face = a[hub][:, 0].min(); w = {k: v[~hub[q]] for k, v in w.items()}
    if name == 'bus': red = w['rgb'][:, 0] > 1.6 * w['rgb'][:, 1]; w['rgb'][red] = (0.30, 0.31, 0.33); h = np.hypot(*w['P'].mean(1)[:, 1:].T) < 0.05; face = w['P'][h][..., 0].min() if h.any() else face
    if name in CAPS: r, col, ro, me = CAPS[name]; p, n = disc(np.array([face, 0, 0]), r, 0, -1); w = {k: np.concatenate([w[k], x]) for k, x in dict(P=p, N=n, kind=np.full(len(p), SOLID), rgb=np.tile(col, (len(p), 1)), rough=np.full(len(p), ro), metal=np.full(len(p), me)).items()}
    w['ao'] = shade.openness(w['P'], w['N'], w['P'], dirs=70, size=700); np.savez(f'{work}/{name}.wheel.npz', W=np.array(W), **w)
    if name in DISCS:
        x, y, r, col, ro, me = DISCS[name]; f = ok & (np.hypot(C[:, 0] - x, C[:, 1] - y) < r) & (C[:, 2] > 0); p, n = disc(np.array([x, y, P[f][..., 2].max() + 0.001 - 0.12 * r * 0.5]), r, 2, 1); e = len(p); P, N, C = np.concatenate([P, p]), np.concatenate([N, n]), np.concatenate([C, p.mean(1)]); kind, rgb, rough, metal, part = np.concatenate([kind, np.full(e, SOLID)]), np.concatenate([rgb, np.tile(col, (e, 1))]), np.concatenate([rough, np.full(e, ro)]), np.concatenate([metal, np.full(e, me)]), np.concatenate([part, np.full(e, len(cnt))])
        ok, wh = np.concatenate([ok, np.ones(e, bool)]), np.concatenate([wh, np.zeros(e, bool)]); cnt, gone, pl = np.append(cnt, e), np.append(gone, False), np.append(pl, False); lo, hi = np.vstack([lo, p.min((0, 1))]), np.vstack([hi, p.max((0, 1))]); s = hi - lo
    X = dress.dress(name, dict(P=P, N=N, kind=kind, rgb=rgb, rough=rough, metal=metal, part=part, ok=ok, wh=wh)); P, N, kind, rgb, rough, metal, part, ok, wh = (X[k] for k in ('P', 'N', 'kind', 'rgb', 'rough', 'metal', 'part', 'ok', 'wh')); C = P.mean(1); m = part.max() + 1; lo, hi, cnt = bits.boxes(P, part); s = hi - lo
    plates = dress.plates(P[ok & ~wh & (kind != LAMP)], plates); core = dress.core(P[ok & ~wh & (kind != GLASS)], P[ok & (kind == GLASS)])
    body = ok & ~wh; glass = np.isin(kind, (GLASS, LAMP)); ext = seen(P, ok) & body; inn = seen(P, ok & ~glass) & body & ~ext
    # one side only: the driver's (x < 0). pieces of the inside or the wipers that have no twin on the other side are kept whole
    from scipy.spatial import cKDTree
    keep = np.flatnonzero(ext | inn); tr = cKDTree(C[keep]); d, _ = tr.query(C[keep] * [-1, 1, 1]); alone = np.bincount(part[keep], d > 0.03, len(cnt)) / np.maximum(1, np.bincount(part[keep], minlength=len(cnt))) > 0.6; small = (s.max(1) < 0.75) & (hi[:, 0] - lo[:, 0] < 0.7); solo = alone & small & (np.bincount(part[keep], minlength=len(cnt)) > 0)
    if name in FULL: solo[:] = True
    one = solo[part] & (ext | inn); rest = (ext | inn) & ~one; r = np.flatnonzero(rest); p, n, i = cut(P[r], N[r], 0, 0.0, -1); i = r[i]; o = np.flatnonzero(one); j = np.concatenate([i, o]); p, n = np.concatenate([p, P[o]]), np.concatenate([n, N[o]]); mid = np.abs(p[..., 0]) < 1e-5; n[..., 0] = np.where(mid & (np.abs(n[..., 0]) < 0.6), 0, n[..., 0]); n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    ao = shade.openness(p, n, P[ok & ~glass], (P[..., 0].max() * 0.93, (L1 - L0) / 2 * 0.97))
    solof = np.concatenate([np.zeros(len(i), bool), np.ones(len(o), bool)]); np.savez(f'{work}/{name}.half.npz', P=p, N=n, kind=kind[j], rgb=rgb[j], rough=rough[j], metal=metal[j], inside=inn[j], solo=solof, part=part[j], plates=np.array(plates), core=core, ao=ao, full=name in FULL, W=np.array(W), size=np.array([P[..., 0].max() * 2, H, L1 - L0]))
    print(f'{name:7s} {len(P):6d} -> seen {ext.sum()} + through glass {inn.sum()}; kept {len(p)} (one-sided {len(o)}); badges off {gone.sum() - pl.sum()} pieces, plates {len(plates)}, wheels {len(W)}, kinds {np.bincount(kind[j], minlength=11).tolist()}, size {np.round([P[..., 0].max() - P[..., 0].min(), H, L1 - L0], 2).tolist()}', flush=True)


if __name__ == '__main__':
    for n in sys.argv[2:]: tidy(sys.argv[1], n)
