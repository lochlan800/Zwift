"""The dog everything starts from: the open-source hound in DeepMind's dm_control (Apache License 2.0), a MuJoCo skin file. Read with this small parser, joined up, and hung on fewer bones.
Ours: +x the dog's left, +y up, +z forwards, metres."""
import struct
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

# our bones: name, parent, which of the original bones move with it
BONES = [('chest', -1, 'torso L_1 L_2'), ('loin', 0, 'L_3 L_4 L_5'), ('hips', 1, 'L_6 L_7 pelvis Ca_1 Ca_2'), ('neck1', 0, 'C_7 C_6 C_5'), ('neck2', 3, 'C_4 C_3 C_2'), ('head', 4, 'C_1 skull'), ('jaw', 5, 'jaw'), ('earL', 5, ''), ('earR', 5, ''),
         ('tail1', 2, 'Ca_3 Ca_4 Ca_5 Ca_6 Ca_7'), ('tail2', 9, 'Ca_8 Ca_9 Ca_10 Ca_11'), ('tail3', 10, 'Ca_12 Ca_13 Ca_14 Ca_15 Ca_16'), ('tail4', 11, 'Ca_17 Ca_18 Ca_19 Ca_20 Ca_21')]
for S in 'LR': n = len(BONES); BONES += [(f'scap{S}', 0, f'scapula_{S}'), (f'arm{S}', n, f'upper_arm_{S}'), (f'fore{S}', n + 1, f'lower_arm_{S}'), (f'hand{S}', n + 2, f'hand_{S}'), (f'toesF{S}', n + 3, f'finger_{S}')]
for S in 'LR': n = len(BONES); BONES += [(f'thigh{S}', 2, f'upper_leg_{S}'), (f'shank{S}', n, f'lower_leg_{S}'), (f'foot{S}', n + 1, f'foot_{S}'), (f'toesH{S}', n + 2, f'toe_{S}')]
NAME = [b[0] for b in BONES]; ID = {n: i for i, n in enumerate(NAME)}; PARENT = [b[1] for b in BONES]
PIVOT = {'loin': 'L_3', 'hips': 'L_6', 'neck1': 'C_6', 'neck2': 'C_3', 'head': 'C_1', 'tail1': 'Ca_3', 'tail2': 'Ca_8', 'tail3': 'Ca_12', 'tail4': 'Ca_17'}
ISLE = dict(skull=39, face=43, nose=45, chin=44, eyeL=None, back=1, belly=0, tail=4, neckL=6, neckR=18, earOutL=48, earOutR=41, earInL=49, earInR=42, earFrontL=47, earFrontR=40, soleHL=34, soleHR=28)


# the middle of each piece of the skin (its number in the first reading of the file)
PIECE_AT = {0: (0, 0.344, -0.064), 1: (0, 0.476, -0.087), 2: (-0.088, 0.261, -0.430), 3: (-0.046, 0.303, -0.404), 4: (0, 0.384, -0.564), 5: (-0.066, 0.436, -0.320), 6: (-0.045, 0.519, 0.209), 7: (-0.059, 0.172, 0.147), 8: (-0.059, 0.022, 0.167), 9: (-0.065, 0.087, 0.123), 10: (-0.034, 0.053, 0.160), 11: (-0.078, 0.013, 0.195), 12: (-0.067, 0.014, 0.206), 13: (-0.052, 0.014, 0.210), 14: (-0.038, 0.013, 0.198),
            27: (-0.076, 0.093, -0.542), 28: (-0.082, 0.003, -0.521), 29: (-0.089, 0.019, -0.503), 30: (-0.072, 0.020, -0.499), 31: (-0.101, 0.019, -0.516), 32: (-0.058, 0.018, -0.508), 39: (0, 0.724, 0.330), 43: (0, 0.666, 0.407), 44: (0, 0.604, 0.376), 45: (0, 0.669, 0.462)}
for a, b in ((2, 15), (3, 16), (5, 17), (6, 18), (7, 19), (8, 20), (9, 21), (10, 22), (11, 23), (12, 24), (13, 25), (14, 26), (27, 33), (28, 34), (29, 35), (30, 36), (31, 37), (32, 38)): x, y, z = PIECE_AT[a]; PIECE_AT[b] = (-x, y, z)
PIECE_AT.update({40: (-0.058, 0.719, 0.305), 41: (-0.069, 0.743, 0.287), 42: (-0.075, 0.739, 0.297), 47: (0.058, 0.719, 0.305), 48: (0.069, 0.743, 0.287), 49: (0.075, 0.739, 0.297)})
EYE_AT = (0.033, 0.795, 0.025)                   # where the eye is painted: middle and radius, from the picture's left and top (0..1)


def skn(path):
    b = open(path, 'rb').read(); nv, nt, nf, nb = struct.unpack('4i', b[:16]); o = 16
    def take(t, n):
        nonlocal o; a = np.frombuffer(b, t, n, o); o += a.nbytes; return a
    P = take('<f4', nv * 3).reshape(-1, 3)[:, [1, 2, 0]].astype(float); UV = take('<f4', nt * 2).reshape(-1, 2).astype(float); F = take('<i4', nf * 3).reshape(-1, 3).astype(np.int64); bones = {}
    for _ in range(nb):
        name = b[o:o + 40].split(b'\0')[0].decode(); o += 40; pos = take('<f4', 3).astype(float); take('<f4', 4); n = struct.unpack('i', b[o:o + 4])[0]; o += 4; ids = take('<i4', n); bones[name] = (pos[[1, 2, 0]], ids, take('<f4', n))
    assert o == len(b); return P, UV, F, bones


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def normals(P, F):
    n = np.zeros_like(P); c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], c)
    return unit(n)


def averager(F, n):
    A = coo_matrix((np.ones(F.size * 2), (np.r_[F.ravel(), np.roll(F, 1, 1).ravel()], np.r_[np.roll(F, 1, 1).ravel(), F.ravel()])), (n, n)).tocsr(); A.data[:] = 1; s = np.asarray(A.sum(1)).ravel(); A = A.multiply(1 / np.maximum(s, 1)[:, None]).tocsr(); return A


def refine(P, UV, F, W, where, longest):
    """halve the edges longer than `longest` whose ends are both in `where` (points), keeping the surface round; points that share a place are treated alike"""
    _, of = np.unique(np.round(P, 6), axis=0, return_inverse=True); of = of.ravel(); N = np.zeros((of.max() + 1, 3)); c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(N, of[F[:, k]], c)
    N = unit(N)[of]; new, add, out = {}, [], []; n = len(P)
    def mid(a, b):
        if not (where[a] and where[b]) or np.linalg.norm(P[a] - P[b]) < longest: return -1
        k = (min(a, b), max(a, b))
        if k not in new: a, b = k; new[k] = n + len(add); add.append(k)
        return new[k]
    for t in F:
        a, b, c = t; m = [mid(a, b), mid(b, c), mid(c, a)]; h = [x >= 0 for x in m]
        if not any(h): out.append((a, b, c)); continue
        while sum(h) < 3 and not (h[0] and (sum(h) == 1 or h[1])): a, b, c = b, c, a; m = m[1:] + m[:1]; h = h[1:] + h[:1]          # turn it until the split edges come first
        if sum(h) == 1: out += [(a, m[0], c), (m[0], b, c)]
        elif sum(h) == 2: out += [(m[0], b, m[1]), (a, m[0], m[1]), (a, m[1], c)]
        else: out += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), (m[0], m[1], m[2])]
    if not add: return P, UV, F, W, where
    a, b = np.array(add).T; m = (P[a] + P[b]) / 2; q = lambda i: m - ((m - P[i]) * N[i]).sum(1, keepdims=True) * N[i]; m = m * 0.25 + (q(a) + q(b)) * 0.375
    return np.r_[P, m], np.r_[UV, (UV[a] + UV[b]) / 2], np.array(out, np.int64), {k: np.r_[w, (w[a] + w[b]) / 2] for k, w in W.items()}, np.r_[where, np.ones(len(a), bool)]


class Dog:
    """V joined points, T triangles on them, C corners -> (point, picture place); W weights; J joints"""
    def __init__(s, path):
        P, UV, F, B = skn(path); n = len(P); D = {}
        for k, (_, ids, w) in B.items(): D[k] = np.zeros(n); D[k][ids] = w
        _, lab = connected_components(coo_matrix((np.ones(F.size), (F.ravel(), np.roll(F, 1, 1).ravel())), (n, n)), False); near = {tuple(p) for p in np.round(P[np.isin(lab, [ISLE[k] for k in ('earOutL', 'earOutR', 'earInL', 'earInR', 'earFrontL', 'earFrontR')])], 6)}; where = np.array([tuple(p) in near for p in np.round(P, 6)])
        P, UV, F, D, where, lab = s.eyes(P, UV, F, D, where, lab)
        for _ in range(2): P, UV, F, D, where = refine(P, UV, F, D, where, 0.0052)
        n = len(P); s.eye = UV[:, 0] > 1.5; UV = np.where(s.eye[:, None], (UV - [2, 0]) * 2 * EYE_AT[2] + [EYE_AT[0] - EYE_AT[2], EYE_AT[1] - EYE_AT[2]], UV); s.V, s.of = np.unique(np.round(P, 6), axis=0, return_inverse=True); s.of = s.of.ravel(); s.T = s.of[F]; s.F = F; s.UV = np.c_[UV[:, 0], 1 - UV[:, 1]]      # picture: x right, y up from the bottom
        _, lab = connected_components(coo_matrix((np.ones(F.size), (F.ravel(), np.roll(F, 1, 1).ravel())), (n, n)), False); s.isle = np.where(UV[:, 0] < -0.05, -1, lab); s.names(P); s.mouthF = np.isin(s.isle[F], [-1, 99]).any(1)           # the mouth has no paint of its own: one plain colour
        nv = len(s.V); W = np.zeros((nv, len(BONES))); J = np.zeros((len(BONES), 3)); s.raw = {}
        first = np.zeros(nv, int); first[s.of] = np.arange(n)
        for i, (name, par, src) in enumerate(BONES):
            for k in src.split(): W[:, i] += D[k][first]; s.raw[k] = D[k][first]
            if src: J[i] = B[PIVOT.get(name, src.split()[0])][0]
        s.pos = {k: v[0] for k, v in B.items()}; s.lab = np.full(nv, -1); s.lab[s.of] = s.isle; s.isles = [np.unique(s.of[s.isle == k]) for k in range(100)]; s.rim = np.flatnonzero(np.isin([hash(tuple(p)) for p in np.round(s.V, 6)], [hash(tuple(p)) for r in s.rims for p in r])); s.W, s.J = W, J
        in_m = np.zeros(nv, bool); in_m[np.unique(s.T[s.mouthF])] = True; in_o = np.zeros(nv, bool); in_o[np.unique(s.T[~s.mouthF])] = True; s.lipline = in_m & in_o; J[ID['neck1']] = [0, 0.492, 0.178]; J[ID['jaw']] = [0, 0.664, 0.312]; s.tail(); s.ears()

    def eyes(s, P, UV, F, D, where, lab):          # the hound only has hollow sockets: fit a ball in each, and drop the hollow
        for k, c in ((46, (-0.0255, 0.7041, 0.3590)), (50, (0.0255, 0.7041, 0.3590))):
            c = np.array(c); t = (lab[F] == k).all(1); hole = {tuple(p) for p in np.round(P[np.unique(F[~t])], 6)}; q = np.unique(F[t]); rim = q[[tuple(p) in hole for p in np.round(P[q], 6)]]; r = np.linalg.norm(P[rim] - c, axis=1).min() - 0.0002; o = unit(P[rim].mean(0) - c); u = unit(np.cross([0, 1, 0], o)); v = np.cross(o, u); s.rims = getattr(s, 'rims', []) + [np.round(P[rim], 6)]
            pts, uv = [c + o * r], [(0.5, 0.5)]; rings, seg = 5, 14
            for i in range(1, rings + 1):
                a = np.radians(66) * i / rings
                for j in range(seg): b = 2 * np.pi * (j + 0.5 * (i % 2)) / seg; pts.append(c + r * (np.cos(a) * o + np.sin(a) * (np.cos(b) * u + np.sin(b) * v))); uv.append((0.5 + 0.5 * i / rings * np.cos(b), 0.5 + 0.5 * i / rings * np.sin(b)))
            f = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
            for i in range(1, rings):
                for j in range(seg):
                    a, b, e, g = 1 + (i - 1) * seg + j, 1 + (i - 1) * seg + (j + 1) % seg, 1 + i * seg + j, 1 + i * seg + (j + 1) % seg; f += [(a, e, g), (a, g, b)] if i % 2 == 0 else [(a, e, b), (b, e, g)]
            m = len(P); P = np.r_[P, pts]; UV = np.r_[UV, np.array(uv) + [2, 0]]; F = np.r_[F[~t], np.array(f) + m]; w = {n: x[rim[0]] for n, x in D.items()}; D = {n: np.r_[x, np.full(len(pts), w[n])] for n, x in D.items()}; where = np.r_[where, np.zeros(len(pts), bool)]; lab = np.r_[lab, np.full(len(pts), 60)]
        k = np.unique(F); at = np.full(len(P), -1); at[k] = np.arange(len(k)); return P[k], UV[k], at[F], {n: x[k] for n, x in D.items()}, where[k], lab[k]

    def names(s, P):                               # the pieces are told apart by where they lie (their numbers change when points are added)
        c = lambda k: P[s.isle == k].mean(0); lab = s.isle.copy(); have = [k for k in np.unique(lab) if k >= 0]; C = np.array([c(k) for k in have])
        for n, at in PIECE_AT.items(): j = np.linalg.norm(C - at, axis=1).argmin(); s.isle[lab == have[j]] = n + 1000
        s.isle[(lab >= 0) & (s.isle < 1000)] = 1099; s.isle = np.where(s.isle >= 1000, s.isle - 1000, s.isle); s.isle[s.eye] = 60

    def group(s, *isles): m = np.zeros(len(s.V), bool); m[np.concatenate([s.isles[ISLE[k]] for k in isles])] = True; return m

    def tail(s):                                   # one smooth curve: every point leans on the two nearest tail bones
        names = [f'Ca_{k}' for k in range(3, 22)]; c = np.array([s.pos[k] for k in names]); c = np.r_[c, [c[-1] + (c[-1] - c[-2]) * 1.0]]; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; m = np.arange(9, 13); tot = s.W[:, m].sum(1); q = s.V[tot > 1e-4]
        best = np.full(len(q), 1e9); at = np.zeros(len(q))
        for i in range(len(c) - 1): d = c[i + 1] - c[i]; t = np.clip(((q - c[i]) @ d) / (d @ d), 0, 1); r = np.linalg.norm(q - c[i] - t[:, None] * d, axis=1); k = r < best; best[k] = r[k]; at[k] = L[i] + t[k] * (L[i + 1] - L[i])
        knots = np.array([L[names.index(PIVOT[f'tail{k}'])] for k in range(1, 5)] + [L[-1]]); u = np.interp(at, knots, np.arange(5.0)); w = np.zeros((len(q), 4))
        for k in range(4): lo, hi = smooth(k - 0.5, k + 0.5, u) if k else 1.0, 1 - smooth(k + 0.5, k + 1.5, u) if k < 3 else 1.0; w[:, k] = lo * hi
        s.W[np.ix_(tot > 1e-4, m)] = w / w.sum(1, keepdims=True) * tot[tot > 1e-4][:, None]; s.along = np.zeros(len(s.V)); s.along[tot > 1e-4] = at / L[-1]; s.tailc = c

    def ears(s):                                   # a frame for each ear: up its length, across it, and the way it opens
        s.ear = {}; N = normals(s.V, s.T)
        for S, sg in (('L', 1), ('R', -1)):
            inn = s.isles[ISLE['earIn' + S]]; allv = np.unique(np.concatenate([s.isles[ISLE[k + S]] for k in ('earIn', 'earOut', 'earFront')])); tip = s.V[allv[s.V[allv, 1].argmax()]]; root = np.array([sg * 0.052, 0.712, 0.287]); a = unit(tip - root); o = N[inn].mean(0); o = unit(o - a * (o @ a)); u = np.cross(a, o)
            s.ear[S] = dict(root=root, a=a, o=o, u=u, L=np.linalg.norm(tip - root), v=allv, inner=inn); s.J[ID['ear' + S]] = root + a * 0.012


if __name__ == '__main__':
    import sys; d = Dog(sys.argv[1]); print(len(d.V), len(d.T), 'weights', d.W.sum(1).min(), d.W.sum(1).max())
    for i, n in enumerate(NAME): print(i, n, NAME[PARENT[i]] if PARENT[i] >= 0 else '-', np.round(d.J[i], 3), int((d.W[:, i] > 0.5).sum()))
    for S in 'LR': e = d.ear[S]; print({k: (np.round(v, 3) if k not in ('v', 'inner') else len(v)) for k, v in e.items()})
