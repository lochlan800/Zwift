"""Hard parts: helmet with straps, glasses, shoes. Solid shapes described by distance functions, turned into fine meshes, then flattened and painted like the clothes.
Own designs. Head parts are in standing-body coordinates (metres, +z forward, +y up), shoes in the pedal frame (left shoe, +x outwards)."""
import numpy as np
from scipy.spatial import cKDTree
import atlas, cloth as cl, paint as pt
from design import inside, line, over, bump, stitch
from kit import smooth
from paint import C, put, stamp, lin
from rig import unit

SW = {k: (i, lin(c), r, m) for i, (k, c, r, m) in enumerate((('foam', '#0c0d10', 0.92, 2), ('carbon', '#101216', 0.38, 2), ('black', '#0d0e12', 0.45, 2), ('orange', '#ea5420', 0.38, 2), ('white', '#eeeeec', 0.30, 2), ('lens', '#1b2a55', 0.08, 3), ('strap', '#15171c', 0.85, 1), ('metal', '#9aa0a8', 0.32, 2), ('cleat', '#c9322b', 0.55, 2), ('lining', '#23262e', 0.95, 1)))}      # plain colours: number, colour, roughness, kind
SWAT = (772, 2284, 20)                                                        # first patch: x, y, size


def swatch(name, nf): x = SWAT[0] + SW[name][0] * (SWAT[2] + 2) + SWAT[2] / 2; return np.tile([x, SWAT[1] + SWAT[2] / 2 - 2], (nf, 3, 1)).astype(float)


# ------------------------------------------------------------------------------------------- distance functions -> meshes
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def capsule(x, y, a, b, r0, r1): d = np.subtract(b, a); t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d @ d), 0, 1); return np.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t) - (r0 + (r1 - r0) * t)


def mesh(fn, lo, hi, h, tidy=3):
    """surface nets, then every point is slid onto the surface itself"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[k] + h * np.arange(n[k]) for k in range(3)], indexing='ij'), -1); D = np.concatenate([fn(c.reshape(-1, 3)) for c in np.array_split(g, max(1, n[0] // 24))]).reshape(n); s = D < 0; m = n - 1
    acc, cnt = np.zeros(tuple(m) + (3,)), np.zeros(tuple(m), int); quads = []
    for ax in range(3):
        a = [slice(None)] * 3; b = [slice(None)] * 3; a[ax] = slice(0, -1); b[ax] = slice(1, None); d0, d1 = D[tuple(a)], D[tuple(b)]; x = (d0 < 0) != (d1 < 0); t = np.where(x, d0 / np.where(x, d0 - d1, 1), 0); i = np.argwhere(x); p = i.astype(float); p[:, ax] += t[x]; u, v = [k for k in range(3) if k != ax]
        for du in (0, -1):
            for dv in (0, -1): c = i.copy(); c[:, u] += du; c[:, v] += dv; ok = ((c >= 0) & (c < m)).all(1); np.add.at(acc, tuple(c[ok].T), p[ok]); np.add.at(cnt, tuple(c[ok].T), 1)
        ok = (i[:, u] > 0) & (i[:, v] > 0) & (i[:, u] < m[u]) & (i[:, v] < m[v]); i = i[ok]; q = []
        for du, dv in ((-1, -1), (0, -1), (0, 0), (-1, 0)): c = i.copy(); c[:, u] += du; c[:, v] += dv; q.append(np.ravel_multi_index(c.T, m))
        q = np.stack(q, 1); fl = s[tuple(i.T)] ^ (ax == 1); q[~fl] = q[~fl][:, ::-1]; quads.append(q)
    q = np.concatenate(quads); k, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); P = lo + h * (acc.reshape(-1, 3)[k] / cnt.reshape(-1)[k][:, None]); F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); A = cl.averager(F, len(P))
    for r in range(tidy):
        if r: P = P * 0.4 + (A @ P) * 0.6
        for _ in range(2): d = fn(P); e = h * 0.3; G = np.stack([(fn(P + np.eye(3)[k] * e) - fn(P - np.eye(3)[k] * e)) / (2 * e) for k in range(3)], 1); st = d[:, None] * G / np.maximum((G * G).sum(1, keepdims=True), 0.25); P = P - np.clip(st, -h, h)
    N = cl.normals(P, F); e = h * 0.3; G = np.stack([(fn(P + np.eye(3)[k] * e) - fn(P - np.eye(3)[k] * e)) for k in range(3)], 1)
    if (N * G).sum() < 0: F = F[:, ::-1]
    return P, F


def flatten(P, F, U, cut=None, density=0.9):
    """-> places in millimetre-like picture units (x right, y down) per face corner. cut(face a, face b) -> True where a slit goes"""
    u, fe = cl.edges(F); pair = np.full((len(u), 2), -1)
    for k in range(3): e = fe[:, k]; o = np.argsort(e, kind='stable'); es = e[o]; d = np.r_[False, es[1:] == es[:-1]]; a = pair[es[~d], 0] >= 0; pair[es[~d], a.astype(int)] = o[~d]; pair[es[d], 1] = o[d]
    j = (pair >= 0).all(1); a, b = np.maximum(pair, 0).T
    if cut is not None: j &= ~cut(a, b)
    T, n = atlas.corners(F, fe, u, pair, j, len(P)); at = np.zeros(n, int); at[T.ravel()] = F.ravel(); V = atlas.flatten(P[at], T, T, U[at] if len(U) == len(P) else U(T, at), 120); return V[T] * [1000 * density, -1000 * density]


def tube(path, r, sides=6, flat=1.0, side=None):   # round or flat band along a path; side: per point, direction of the wide axis
    path = np.asarray(path, float); t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); r = np.broadcast_to(r, len(path)); s = np.cross(t, [0, 1, 0]) if side is None else np.asarray(side, float); s = s - t * (s * t).sum(1, keepdims=True); s /= np.linalg.norm(s, axis=1, keepdims=True); n = np.cross(s, t); a = np.arange(sides) * 2 * np.pi / sides + np.pi / sides
    P = (path[:, None] + (s[:, None] * np.cos(a)[None, :, None] + n[:, None] * np.sin(a)[None, :, None] * flat) * r[:, None, None]).reshape(-1, 3); F = []
    for i in range(len(path) - 1):
        for k in range(sides): p, q = i * sides + k, i * sides + (k + 1) % sides; F += [[p, q, p + sides], [q, q + sides, p + sides]]
    for o, w in ((0, -1), ((len(path) - 1) * sides, 1)): F += [[o, o + k, o + k + 1][::w] for k in range(1, sides - 1)]
    F = np.array(F); N = cl.normals(P, F); c = np.repeat(path, sides, 0); return P, (F if ((P - c) * N).sum() > 0 else F[:, ::-1])


# ------------------------------------------------------------------------------------------- helmet
HC = np.array([0, 1.716, 0.010])
RIM = (np.array([-0.20, -0.135, -0.10, -0.065, -0.030, 0.010, 0.050, 0.085, 0.115, 0.17]), np.array([1.676, 1.676, 1.684, 1.708, 1.738, 1.748, 1.742, 1.727, 1.722, 1.724]))
VENTS = [((0, 0.104), (0, 0.040), 0.0080, 0.0110), ((0.031, 0.113), (0.037, 0.004), 0.0080, 0.0120), ((0.067, 0.094), (0.075, -0.012), 0.0078, 0.0112), ((0.103, 0.058), (0.110, -0.022), 0.0052, 0.0085), ((0, -0.028), (0, -0.092), 0.0110, 0.0080), ((0.036, -0.036), (0.030, -0.110), 0.0115, 0.0078), ((0.074, -0.050), (0.060, -0.112), 0.0105, 0.0070)]


def hull(q, grow=0.0):                             # outer skin of the helmet, about in metres
    x, y, z = np.abs(q[:, 0]), q[:, 1] - 0.004, q[:, 2] + 0.006; a, b, c = 0.1045 + grow, np.where(y > 0, 0.1165, 0.30) + grow, np.where(z > 0, 0.140, 0.152) + grow; tail = smooth(-0.03, -0.15, z); a = a - 0.016 * tail; k = 2.25; f = ((x / a) ** k + (np.abs(y) / b) ** k + (np.abs(z) / c) ** k) ** (1 / k); return (f - 1) * np.linalg.norm(np.stack([x, y, z], 1), axis=1) / np.maximum(f, 0.2)


def helmet_fn(p):
    q = p - HC; ax = np.abs(q[:, 0]); s = 0.1045 * np.arctan2(ax, np.maximum(q[:, 1] + 0.012, 1e-3)); z = q[:, 2]; o = hull(q); rim = np.interp(p[:, 2], *RIM); up = p[:, 1] - rim
    # ribs stand a little proud, with a soft fold line beside the vents
    v = np.full(len(p), 1.0)
    for a, b, r0, r1 in VENTS: v = np.minimum(v, capsule(s, z, a, b, r0, r1))
    o = o + 0.0032 * smooth(0.012, 0.0, v) - 0.0012 * smooth(0.0, 0.02, up); t = 0.013 + 0.010 * smooth(0.0, 0.05, up); inner = hull(q) + t; d = smax(o, -inner, 0.004); d = smax(d, -v, 0.0055); return smax(d, -up, 0.005)


def helmet_cols(S):                                # colour, height, roughness of the shell
    q = S - HC; ax = np.abs(q[:, 0]); s = 0.1045 * np.arctan2(ax, np.maximum(q[:, 1] + 0.012, 1e-3)); z = q[:, 2]; up = S[:, 1] - np.interp(S[:, 2], *RIM); n = len(S); col = np.tile(C['white'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.20, np.float32); deep = hull(q)
    band = 0.0125 - np.abs(s - (0.0895 + 0.05 * np.clip(-z - 0.02, 0, 1))); over(col, C['navy'], inside(np.maximum(-z - 0.066 + 0.42 * (s - 0.05), up * 0 - 1))); over(col, C['orange'], line(-z - 0.066 + 0.42 * (s - 0.05) + 0.0045, 0.0030)); over(col, C['yellow'], line(-z - 0.066 + 0.42 * (s - 0.05) + 0.0100, 0.0010)); lo = inside(0.0135 - up); over(col, C['ink'], lo); over(col, C['orange'], line(up - 0.0150, 0.0010))
    for a, b, r0, r1 in VENTS[4:6]: pass
    sg = np.sign(q[:, 0]); over(col, C['navy'], put(stamp('HORBURY', 0.0085), -sg * (z - 0.022), (0.0895 - s), 0.0085) * inside(band)); ed = smooth(-0.0022, -0.0040, deep + 0.0012); over(col, SW['foam'][1], ed); rough = rough + (0.9 - rough) * ed; h -= 0.0004 * bump(up - 0.0135, 0.0008); return col, h, rough


def helmet():
    P, F = mesh(helmet_fn, (-0.118, 1.655, -0.165), (0.118, 1.845, 0.160), 0.0021); m = lambda a: a[F].mean(1); q = P - HC; N = cl.normals(P, F); out = (m(hull(q)) > -0.0052) & ((m(N) * m(q)).sum(1) > 0); out = out & (m(P[:, 1]) > 0); lab = tidy_labels(F, out)
    f = F[lab]; k, g = np.unique(f, return_inverse=True); g = g.reshape(-1, 3); Q = P[k]; d = Q - HC + [0, 0.05, 0]; r = np.linalg.norm(d, axis=1); e = np.arccos(np.clip(d[:, 1] / r, -1, 1)); hh = np.maximum(np.hypot(d[:, 0], d[:, 2]), 1e-9); U = np.stack([d[:, 0] / hh * e, -d[:, 2] / hh * e], 1) * 0.13
    uv = flatten(Q, g, U, None, 0.92); full = np.zeros((len(F), 3, 2)); full[lab] = uv; full[~lab] = np.nan; return P, F, full, helmet_cols


def tidy_labels(F, on, rounds=3):                  # stray faces join their neighbours; only the biggest piece stays
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    u, fe = cl.edges(F); f = np.arange(len(F)); E = coo_matrix((np.ones(F.size), (np.repeat(f, 3), fe.ravel())), (len(F), len(u))).tocsr(); A = (E @ E.T).tocsr(); A.setdiag(0)
    for _ in range(rounds): s = A @ on.astype(float) / np.maximum(np.asarray(A.sum(1)).ravel(), 1); on = np.where(s > 0.6, True, np.where(s < 0.4, False, on))
    for want in (True, False):
        i = np.flatnonzero(on == want); k, c = connected_components(A[i][:, i], directed=False); z = np.bincount(c)
        if want: on[i[c != z.argmax()]] = False
        else: on[i[z[c] < 60]] = True
    return on


# ------------------------------------------------------------------------------------------- straps, cradle, glasses
def hug(path, tree, V, N, gap):                    # a tight strap: straight between its ends, but never inside the skin
    path = np.asarray(path, float)
    for _ in range(40): path[1:-1] = path[1:-1] * 0.5 + (path[:-2] + path[2:]) * 0.25; _, i = tree.query(path[1:-1]); d = ((path[1:-1] - V[i]) * N[i]).sum(1); path[1:-1] += N[i] * np.maximum(gap - d, 0)[:, None]
    _, i = tree.query(path); return path, N[i]


def seg(*pts, n=14): p = np.array(pts, float); t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); u = np.linspace(0, t[-1], n); return np.stack([np.interp(u, t, p[:, k]) for k in range(3)], 1)


def head_bits(V, N):
    """V, N: skin of the head (standing). -> [(P, F, colour name)]"""
    T = cKDTree(V); o = []
    def strap(a, w=0.0052): q, n = hug(a, T, V, N, 0.0022); t = np.gradient(q, axis=0); P, F = tube(q, w, 6, 0.17, np.cross(t, n)); o.append((P, F, 'strap'))
    for s in (1, -1):
        J = [s * 0.079, 1.632, 0.024]; strap(seg([s * 0.086, 1.752, 0.066], [s * 0.081, 1.690, 0.048], J)); strap(seg([s * 0.086, 1.735, -0.040], [s * 0.086, 1.68, -0.028], J)); strap(seg(J, [s * 0.060, 1.590, 0.050], [s * 0.030, 1.560, 0.078], [0, 1.552, 0.088], n=18)); P, F = tube(seg([J[0] + s * 0.002, J[1] + 0.009, J[2]], [J[0], J[1] - 0.008, J[2] + 0.001], n=5), [0.004, 0.0062, 0.0066, 0.006, 0.0035], 8, 0.42, np.tile([0, 0, 1.0], (5, 1))); o.append((P, F, 'black'))
    # cradle at the back of the head with its dial
    a = np.linspace(-1, 1, 23); y = 1.652 - 0.012 * np.cos(a * np.pi / 2) ** 2; ring = np.stack([0.078 * np.sin(a * 1.45), y, -0.02 - 0.075 * np.cos(a * 1.45)], 1); q, n = hug(ring, T, V, N, 0.0042); w = 0.0045 + 0.010 * np.exp(-(a / 0.22) ** 2); P, F = tube(q, w, 8, 0.24, np.tile([0, 1.0, 0], (len(a), 1))); o.append((P, F, 'black'))
    c, d = q[11], unit(n[11] * [1, 0.6, 1]); ax = np.stack([c + d * t for t in (0.001, 0.0075, 0.0085)]); P, F = tube(ax, [0.0105, 0.0105, 0.0085], 14, 1.0, np.tile([1.0, 0, 0], (3, 1))); o.append((P, F, 'orange'))
    for s in (1, -1): r = seg(q[11 + s * 5] + n[11 + s * 5] * 0.001, [s * 0.068, 1.715, -0.066], n=6); P, F = tube(r, 0.0042, 6, 0.35, np.tile([1.0, 0, 0.4], (6, 1))); o.append((P, F, 'black'))
    return o


LENS = dict(R=0.090, z=0.1535, tilt=np.radians(7))
def lens_at(s, y):                                 # along the wrap (m), height -> place
    R, z0 = LENS['R'], LENS['z']; a = s / R; r = R - (y - 1.692) ** 2 / (2 * 0.11); p = np.stack([r * np.sin(a), np.zeros_like(a) + y, z0 - R + r * np.cos(a)], -1); c, k = np.cos(LENS['tilt']), np.sin(LENS['tilt']); dy, dz = p[..., 1] - 1.715, p[..., 2] - z0; return np.stack([p[..., 0], 1.715 + dy * c - dz * k * 0, z0 + dz + dy * k], -1)


def glasses():
    o = []; S = 0.094; s = np.linspace(-1, 1, 49); s = S * np.sign(s) * np.abs(s) ** 0.95; a = np.abs(s); top = 1.7185 - 0.008 * (a / S) ** 2.5; bot = 1.6585 + 0.0370 * smooth(0.052, 0.094, a) + 0.0270 * smooth(0.021, 0.0045, a) + 0.002 * smooth(0.02, 0.05, a); t = np.linspace(0, 1, 11); G = np.stack([lens_at(s, bot + (top - bot) * u) for u in t]); nv = len(s); F = []
    for j in range(len(t) - 1):
        for i in range(nv - 1): p = j * nv + i; F += [[p, p + 1, p + nv], [p + 1, p + nv + 1, p + nv]]
    F = np.array(F); P = G.reshape(-1, 3); F = F if (cl.normals(P, F) @ [0, 0, 1]).sum() > 0 else F[:, ::-1]; o.append((P, F, 'lens')); o.append((P - cl.normals(P, F) * 0.0014, F[:, ::-1], 'black'))
    bar = lens_at(s, top + 0.0012); P, F = tube(bar, 0.0027 + 0.0010 * (a / S) ** 3, 8, 0.72, np.tile([0, 1.0, 0], (nv, 1))); o.append((P, F, 'black'))
    for k in (1, -1):
        h = lens_at(np.array([k * S]), np.array([1.7105]))[0]; arm = seg(h + [0, 0, 0.001], [k * 0.0845, 1.7145, 0.082], [k * 0.0885, 1.7200, 0.030], [k * 0.0885, 1.7225, 0.004], [k * 0.0865, 1.7120, -0.020], n=16); w = np.interp(np.linspace(0, 1, 16), [0, 0.08, 0.6, 1], [0.0048, 0.0052, 0.0034, 0.0026]); P, F = tube(arm, w, 8, 0.42, np.tile([0, 1.0, 0], (16, 1))); o.append((P, F, 'orange'))
        pad = seg(lens_at(np.array([k * 0.0085]), np.array([1.6895]))[0] + [0, 0, -0.003], lens_at(np.array([k * 0.0125]), np.array([1.672]))[0] + [0, 0, -0.008], n=5); P, F = tube(pad, 0.0030, 6, 0.6); o.append((P, F, 'black'))
    return o


# ------------------------------------------------------------------------------------------- shoes
ZS = np.array([-0.190, -0.180, -0.165, -0.140, -0.100, -0.055, -0.010, 0.025, 0.055, 0.078, 0.094, 0.104])
def prof(v): from scipy.interpolate import PchipInterpolator as I; return I(ZS, np.array(v, float))
WID, MID, TOP, BOT = (prof(v) for v in ([0.0, 0.0195, 0.0305, 0.0365, 0.0360, 0.0385, 0.0470, 0.0490, 0.0445, 0.0345, 0.0215, 0.0], [0.006, 0.006, 0.005, 0.004, 0.003, 0.004, 0.009, 0.010, 0.007, 0.003, 0.000, -0.001], [0.050, 0.086, 0.093, 0.096, 0.097, 0.094, 0.066, 0.052, 0.0435, 0.0370, 0.0300, 0.0180], [0.010, 0.0045, 0.0015, 0.0, 0.0015, 0.002, 0.0, 0.0, 0.002, 0.005, 0.0085, 0.0130]))
def collar(z): return np.interp(z, [-0.20, -0.180, -0.150, -0.115, -0.080, -0.058, -0.045, 0.2], [0.081, 0.080, 0.066, 0.0600, 0.070, 0.088, 0.120, 0.5])
FOOT = {}


def shoe_fn(p):
    x, y, z = p.T; zc = np.clip(z, ZS[0] + 1e-4, ZS[-1] - 1e-4); w, c, t, b = WID(zc), MID(zc), TOP(zc), BOT(zc); u = np.clip((y - b) / (t - b), 0, 1); half = w * np.maximum(1 - u ** 2.7, 0) ** (1 / 2.3); side = (np.abs(x - c) - half) * 0.85; end = np.maximum(np.maximum(ZS[0] - z, z - ZS[-1]), -1); d = smax(np.maximum(side, end), b - y, 0.006); d = np.maximum(d, (y - t) * 0.8)
    foot = FOOT['d'](p); d = smin(d, foot - 0.0036, 0.014); d = smax(d, b - y - 0.0002, 0.005)
    # sole plate, a step wider than the upper
    sole = np.maximum(np.maximum(np.abs(x - c) - w - 0.0006, end), np.abs(y - b + 0.0022) - 0.0024); d = np.minimum(d, smax(sole, sole - 1, 0.001))
    # the way in: hollow inside, cut along the collar, padded edge
    hollow = smax(foot - 0.0002, 0.030 - y, 0.004); d = smax(d, y - collar(z), 0.0042); d = smax(d, -hollow, 0.0035); tongue = np.maximum(np.maximum(np.abs(x - 0.004) - 0.021, np.abs(foot - 0.0036) - 0.0019), np.maximum(y - 0.104 + 0.35 * np.abs(x - 0.004), 0.056 - y)); tongue = np.maximum(tongue, -0.088 - z); return np.minimum(d, smax(tongue, tongue - 1, 0.001))


DIALS = (((0.021, 0.0), -0.012), ((0.016, 0.0), 0.030))


def shoe_cols(S):
    x, y, z = S.T; zc = np.clip(z, ZS[0], ZS[-1]); b = BOT(zc); c = MID(zc); n = len(S); col = np.tile(C['white'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.34, np.float32); up = y - b; rel = x - c
    heel = -0.128 - z + 0.42 * (up - 0.03); over(col, C['navy'], inside(heel)); over(col, C['orange'], line(heel + 0.0040, 0.0024)); h += 0.0006 * inside(heel) - 0.0003 * bump(heel, 0.0010)
    for k in (0.0, 0.0115, 0.023): dd = (z + 0.052 - k) + 0.75 * (up - 0.022); over(col, C['orange'] if k < 0.01 else C['navy'], inside(np.minimum(0.0034 - np.abs(dd), np.minimum(0.040 - up, up - 0.0070))) * (np.abs(rel) > 0.018))
    toe = z - 0.062 + 0.25 * np.abs(rel); g = inside(0.0045 - (up - 0.0004)); over(col, C['ink'], g); h += 0.0004 * g; h -= 0.0004 * bump(toe, 0.0010)
    # little breathing holes over the toes, seams, tongue edge
    a, bb = (x * 210) % 1 - 0.5, (z * 210) % 1 - 0.5; hole = inside(0.0011 - np.hypot(a, bb) / 210, 0.0004) * (toe > 0.004) * (up > 0.024) * (z < 0.090); over(col, C['ink'], hole * 0.9); h -= 0.0005 * hole; wing = np.abs(rel) - (0.0165 + 0.05 * np.clip(-z - 0.03, 0, 0.05)); top = (up > 0.030) & (z < 0.046) & (z > -0.075); over(col, C['ink'], top * inside(-wing) * 0.92); h += top * 0.0014 * smooth(-0.001, 0.001, wing); rough = np.where(top & (wing < 0), 0.85, rough); h += top * 0.0002 * stitch(z, wing, 0.0026, 0.0024)
    # wires across the tongue
    for i, z0 in enumerate((-0.044, -0.030, -0.016, 0.000, 0.014, 0.028)): e = z - z0 - (0.28 if i % 2 else -0.28) * rel; m = top * (wing < 0.003) * line(e, 0.00085, 0.0003); over(col, C['reflect'], m); h += 0.0011 * m
    co = collar(z) - y; over(col, C['ink'], inside(0.0065 - co) * (z < -0.05)); rough = np.where((co < 0.0065) & (z < -0.05), 0.85, rough); sl = y < b - 0.0002; over(col, SW['carbon'][1], sl * 1.0); return col, h, rough


def shoe(V, N):
    """V, N: the foot (with sock) in the pedal frame"""
    T = cKDTree(V); FOOT['d'] = lambda p: (lambda r: ((p[:, None] - V[r[1]]) * N[r[1]]).sum(2).mean(1))(T.query(p, k=6, workers=4)); P, F = mesh(shoe_fn, (-0.056, -0.010, -0.200), (0.070, 0.112, 0.112), 0.0021); n = cl.normals(P, F); m = lambda a: a[F].mean(1); fn = m(n); fp = m(P); ins = m(FOOT['d'](P)) < 0.0012; sole = (fn[:, 1] < -0.55) & (fp[:, 1] < BOT(np.clip(fp[:, 2], ZS[0], ZS[-1])) + 0.0006); lab = tidy_labels(F, ~ins & ~sole)
    f = F[lab]; k, g = np.unique(f, return_inverse=True); g = g.reshape(-1, 3); Q = P[k]; q = Q[g].mean(1); r = lambda p: np.arctan2(p[:, 0] - 0.004, p[:, 2] + 0.045)
    def cut(a, b): return (q[a, 2] < -0.10) & (q[b, 2] < -0.10) & ((q[a, 0] - 0.005) * (q[b, 0] - 0.005) <= 0)
    def start(T, at): s = Q[at]; e = np.zeros(len(at)); fc = np.zeros(len(at)); fc[T.ravel()] = np.repeat(np.sign(q[:, 0] - 0.005), 3); a = r(s); back = (s[:, 2] < -0.10); a = np.where(back & (np.abs(a) > 2.2), np.abs(a) * fc, a); rad = 0.175 - 0.9 * s[:, 1]; e = a * 0.75; return np.stack([rad * np.sin(e), rad * np.cos(e)], 1)
    uv = flatten(Q, g, start, cut, 0.98); full = np.zeros((len(F), 3, 2)); full[lab] = uv; full[~lab] = np.nan; kind = np.where(lab, 0, np.where(ins, 1, 2)); return P, F, full, kind


def shoe_bits():                                   # dials and the cleat
    o = []
    for (x, _), z in DIALS:
        for _ in range(1): p = np.array([x + 0.004, 0.0, z]); y = np.linspace(0.02, 0.10, 400); q = np.stack([np.full(400, p[0]), y, np.full(400, z)], 1); d = shoe_fn(q); y0 = y[np.flatnonzero(d < 0).max()]; e = 1e-3; g = unit([(shoe_fn(np.array([[p[0] + e * i, y0 + e * j, z + e * k]]))[0] - shoe_fn(np.array([[p[0] - e * i, y0 - e * j, z - e * k]]))[0]) for i, j, k in np.eye(3)]); c = np.array([p[0], y0, z])
        P, F = tube(np.stack([c - g * 0.002, c + g * 0.0035]), [0.0112, 0.0108], 16, 1, np.tile([0, 0, 1.0], (2, 1))); o.append((P, F, 'black')); P, F = tube(np.stack([c + g * 0.003, c + g * 0.0080, c + g * 0.0092]), [0.0094, 0.0092, 0.0074], 16, 1, np.tile([0, 0, 1.0], (3, 1))); o.append((P, F, 'orange'))
    P = np.array([[-0.020, -0.004, -0.036], [0.020, -0.004, -0.036], [0.024, -0.004, -0.006], [0.012, -0.004, 0.030], [-0.012, -0.004, 0.030], [-0.024, -0.004, -0.006]], float) + [0.004, 0, 0]; Q = P + [0, -0.0085, 0]; V = np.concatenate([P, Q]); F = []
    for i in range(6): j = (i + 1) % 6; F += [[i, i + 6, j], [j, i + 6, j + 6]]
    F += [[6, 6 + i, 7 + i] for i in range(1, 5)]; F = np.array(F); c = V.mean(0); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); F[((V[F].mean(1) - c) * n).sum(1) < 0] = F[((V[F].mean(1) - c) * n).sum(1) < 0][:, ::-1]; o.append((V, F, 'cleat')); return o
