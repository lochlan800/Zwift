"""Hard parts: helmet with straps, glasses, shoes, pedals and cranks. Solid shapes described by distance functions, turned into fine meshes, then flattened and painted like the clothes.
Own designs. Head parts are in standing-body coordinates (metres, +z forward, +y up), shoes in the pedal frame (left shoe, +x outwards)."""
import numpy as np
import rig
from scipy.spatial import cKDTree
import atlas, cloth as cl, paint as pt
from design import inside, line, over, bump, stitch
from kit import smooth
from paint import C, put, stamp, lin
from rig import unit

SW = {k: (i, lin(c), r, m) for i, (k, c, r, m) in enumerate((('foam', '#0c0d10', 0.92, 1), ('carbon', '#101216', 0.38, 2), ('black', '#0d0e12', 0.45, 2), ('orange', '#ea5420', 0.38, 2), ('white', '#eeeeec', 0.30, 2), ('lens', '#1b2a55', 0.08, 4), ('strap', '#15171c', 0.85, 1), ('metal', '#9aa0a8', 0.32, 3), ('cleat', '#c9322b', 0.55, 2), ('lining', '#23262e', 0.95, 1), ('teeth', '#6d737b', 0.38, 3), ('crank', '#17191d', 0.30, 2), ('rubber', '#17181c', 0.80, 1), ('silver', '#c3c8d0', 0.30, 3)))}      # plain colours: number, colour, roughness, kind (1 cloth, 2 glossy, 3 metal, 4 mirror lens)
SWAT, SWP = (0, 2280, 22), 24                                                 # first patch: x, y, size; distance from one to the next


def swatch(name, nf): return np.tile([SWAT[0] + SW[name][0] * SWP + SWP / 2, SWAT[1] + SWP / 2], (nf, 3, 1)).astype(float)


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


def flatten(P, F, U, cut=None, density=0.9, stiff=None):
    """-> places in millimetre-like picture units (x right, y down) per face corner. cut(face a, face b) -> True where a slit goes"""
    u, fe = cl.edges(F); pair = np.full((len(u), 2), -1)
    for k in range(3): e = fe[:, k]; o = np.argsort(e, kind='stable'); es = e[o]; d = np.r_[False, es[1:] == es[:-1]]; a = pair[es[~d], 0] >= 0; pair[es[~d], a.astype(int)] = o[~d]; pair[es[d], 1] = o[d]
    j = (pair >= 0).all(1); a, b = np.maximum(pair, 0).T
    if cut is not None: j &= ~cut(a, b)
    T, n = atlas.corners(F, fe, u, pair, j, len(P)); at = np.zeros(n, int); at[T.ravel()] = F.ravel(); V = atlas.flatten(P[at], T, T, U(T, at) if callable(U) else U[at], 260, None, stiff); return V[T] * [1000 * density, -1000 * density]


def tube(path, r, sides=6, flat=1.0, side=None):   # round or flat band along a path; side: per point, direction of the wide axis
    path = np.asarray(path, float); t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); r = np.broadcast_to(r, len(path)); s = np.cross(t, [0, 1, 0]) if side is None else np.asarray(side, float); s = s - t * (s * t).sum(1, keepdims=True); s /= np.linalg.norm(s, axis=1, keepdims=True); n = np.cross(s, t); a = np.arange(sides) * 2 * np.pi / sides + np.pi / sides
    P = (path[:, None] + (s[:, None] * np.cos(a)[None, :, None] + n[:, None] * np.sin(a)[None, :, None] * flat) * r[:, None, None]).reshape(-1, 3); F = []
    for i in range(len(path) - 1):
        for k in range(sides): p, q = i * sides + k, i * sides + (k + 1) % sides; F += [[p, q, p + sides], [q, q + sides, p + sides]]
    for o, w in ((0, -1), ((len(path) - 1) * sides, 1)): F += [[o, o + k, o + k + 1][::w] for k in range(1, sides - 1)]
    F = np.array(F); N = cl.normals(P, F); c = np.repeat(path, sides, 0); return P, (F if ((P - c) * N).sum() > 0 else F[:, ::-1])


# ------------------------------------------------------------------------------------------- helmet
HC = np.array([0, 1.716, 0.010])
RIM = (np.array([-0.20, -0.135, -0.10, -0.065, -0.030, 0.010, 0.050, 0.085, 0.115, 0.17]), np.array([1.680, 1.680, 1.687, 1.708, 1.732, 1.7405, 1.736, 1.725, 1.721, 1.723]))
VENTS = [((0, 0.106), (0, 0.040), 0.0078, 0.0105), ((0.0305, 0.113), (0.0365, 0.004), 0.0078, 0.0115), ((0.0655, 0.094), (0.0735, -0.012), 0.0076, 0.0108), ((0.1005, 0.062), (0.1065, -0.016), 0.0050, 0.0078), ((0, -0.028), (0, -0.086), 0.0105, 0.0078), ((0.036, -0.034), (0.031, -0.100), 0.0112, 0.0076), ((0.0735, -0.046), (0.061, -0.104), 0.0100, 0.0068)]      # along the shell: (across, forward), widths at both ends
PORTS = [((0.0205, 0.012), (0.0165, -0.020), 0.0072, 0.0055), ((0.0520, 0.010), (0.0420, -0.018), 0.0068, 0.0052)]                                                                    # exhaust holes at the back: (across, up)


def hull(q, grow=0.0):                             # outer skin of the helmet, about in metres
    x, y, z = np.abs(q[:, 0]), q[:, 1] - 0.004, q[:, 2] + 0.006; a, b, c = 0.1045 + grow, np.where(y > 0, 0.1165, 0.30) + grow, np.where(z > 0, 0.140, 0.152) + grow; tail = smooth(-0.03, -0.15, z); a = a - 0.016 * tail; k = 2.25; f = ((x / a) ** k + (np.abs(y) / b) ** k + (np.abs(z) / c) ** k) ** (1 / k); return (f - 1) * np.linalg.norm(np.stack([x, y, z], 1), axis=1) / np.maximum(f, 0.2)


def vents(q):                                      # distance to the nearest opening, along the shell
    ax = np.abs(q[:, 0]); s = 0.1045 * np.arctan2(ax, np.maximum(q[:, 1] + 0.012, 1e-3)); v = np.minimum.reduce([capsule(s, q[:, 2], a, b, r0, r1) for a, b, r0, r1 in VENTS]); w = np.minimum.reduce([capsule(ax, q[:, 1], a, b, r0, r1) for a, b, r0, r1 in PORTS]); return s, v, np.where(q[:, 2] < -0.085, w, 1.0)


def shell(p):                                      # distance to the outer skin with its ribs and the step at the tail, and the distances it is made from
    q = p - HC; up = p[:, 1] - np.interp(p[:, 2], *RIM); s, v, w = vents(q); tail = -q[:, 2] - 0.070 + 0.45 * (s - 0.04); return hull(q) + 0.0034 * smooth(0.0115, 0.0, v) - 0.0010 * smooth(0.0, 0.02, up) + 0.0022 * smooth(-0.0008, 0.0008, tail) * smooth(0.004, 0.012, up), q, up, s, v, w, tail


def helmet_fn(p):
    o, q, up, s, v, w, _ = shell(p); t = 0.013 + 0.010 * smooth(0.0, 0.05, up); inner = hull(q) + t; d = smax(o, -inner, 0.0035); d = smax(d, -v, 0.0032); d = smax(d, -np.maximum(w, -0.004 - o), 0.0026); return smax(d, -up, 0.0042)


def helmet_cols(S):                                # colour, height, roughness of the shell
    o, q, up, s, v, w, tail = shell(S); n = len(S); col = np.tile(C['white'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.17, np.float32); z = q[:, 2]
    over(col, C['navy'], inside(tail)); over(col, C['orange'], line(tail + 0.0046, 0.0030)); over(col, C['yellow'], line(tail + 0.0100, 0.0009))
    lo = inside(0.0125 - up); over(col, C['ink'], lo); rough = rough + 0.25 * lo; h -= 0.0004 * bump(up - 0.0130, 0.0008)
    sg = np.sign(q[:, 0]); over(col, C['white'], put(stamp('HORBURY', 0.0135), -sg * (z + 0.0980), (0.1010 - s), 0.0135) * (s > 0.05) * (z < -0.045))
    back = (z < -0.09).astype(np.float32); over(col, C['orange'], back * inside(np.minimum(0.0022 - np.abs(q[:, 1] + 0.0285), 0.030 - np.abs(q[:, 0])))); over(col, C['white'], back * put(stamp('WF4', 0.0085), -q[:, 0], q[:, 1] - 0.0235, 0.0085) * (np.abs(q[:, 0]) < 0.014) * 0)
    ed = smooth(-0.0016, -0.0024, o); over(col, SW['foam'][1], ed); rough = rough + (0.9 - rough) * ed; return col, h, rough


def helmet():
    P, F = mesh(helmet_fn, (-0.118, 1.655, -0.165), (0.118, 1.845, 0.160), 0.0019); P = onto(P, F, shell(P)[0] + 0.0034); fo = shell(P)[0][F].mean(1); lab = tidy_labels(F, fo > -0.0034)
    f = F[lab]; k, g = np.unique(f, return_inverse=True); g = g.reshape(-1, 3); Q = P[k]; e = 4e-4; near = lambda p: (lambda r: np.minimum(r[4], r[5]))(shell(p)); gv = unit_rows(np.stack([near(Q + np.eye(3)[i] * e) - near(Q - np.eye(3)[i] * e) for i in range(3)], 1)); deep = np.clip(-shell(Q)[0], 0, 0.004) * (near(Q) < 0.006); d = Q - gv * deep[:, None] * 1.1 - HC + [0, 0.045, 0.004]; r = np.linalg.norm(d, axis=1); e = np.arccos(np.clip(d[:, 1] / r, -1, 1)); hh = np.maximum(np.hypot(d[:, 0], d[:, 2]), 1e-9); U = (np.stack([d[:, 0], -d[:, 2]], 1) / hh[:, None] * (e * (1 - 0.085 * e))[:, None]) * 0.150      # seen from inside the head: nothing can overlap
    uv = U[g] * 1300; full = np.zeros((len(F), 3, 2)); full[lab] = uv; full[~lab] = np.nan; return P, F, full, helmet_cols


def onto(P, F, d): return cl.snap(F, np.zeros((len(F), 3, 2)), dict(P=P), d)[1]['P']            # slide mesh points onto the line d = 0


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
    F = np.array(F); P = G.reshape(-1, 3); F = F if (cl.normals(P, F) @ [0, 0, 1]).sum() > 0 else F[:, ::-1]; o.append((P, F, 'lens'))
    bar = lens_at(s, top + 0.0012); P, F = tube(bar, 0.0027 + 0.0010 * (a / S) ** 3, 8, 0.72, np.tile([0, 1.0, 0], (nv, 1))); o.append((P, F, 'black'))
    for k in (1, -1):
        h = lens_at(np.array([k * S]), np.array([1.7105]))[0]; arm = seg(h + [0, 0, 0.001], [k * 0.0845, 1.7145, 0.082], [k * 0.0885, 1.7200, 0.030], [k * 0.0885, 1.7225, 0.004], [k * 0.0865, 1.7120, -0.020], n=16); w = np.interp(np.linspace(0, 1, 16), [0, 0.08, 0.6, 1], [0.0048, 0.0052, 0.0034, 0.0026]); P, F = tube(arm, w, 8, 0.42, np.tile([0, 1.0, 0], (16, 1))); o.append((P, F, 'orange'))
        pad = seg(lens_at(np.array([k * 0.0085]), np.array([1.6895]))[0] + [0, 0, -0.003], lens_at(np.array([k * 0.0125]), np.array([1.672]))[0] + [0, 0, -0.008], n=5); P, F = tube(pad, 0.0030, 6, 0.6); o.append((P, F, 'black'))
    return o


# ------------------------------------------------------------------------------------------- shoes
ZS = np.array([-0.190, -0.180, -0.165, -0.140, -0.100, -0.055, -0.010, 0.025, 0.055, 0.078, 0.094, 0.104])
def prof(v): from scipy.interpolate import PchipInterpolator as I; return I(ZS, np.array(v, float))
WID, MID, TOP, BOT = (prof(v) for v in ([0.0, 0.0200, 0.0310, 0.0375, 0.0375, 0.0435, 0.0510, 0.0525, 0.0490, 0.0405, 0.0275, 0.0], [0.006, 0.006, 0.0055, 0.0055, 0.0110, 0.0180, 0.0190, 0.0190, 0.0170, 0.0115, 0.0060, 0.0030], [0.050, 0.086, 0.093, 0.096, 0.097, 0.090, 0.0700, 0.0585, 0.0495, 0.0425, 0.0335, 0.0180], [0.010, 0.0045, 0.0015, 0.0, 0.0015, 0.002, 0.0, 0.0, 0.002, 0.005, 0.0085, 0.0130]))      # sole outline, middle, height, underside; heel to toe
def collar(z): return np.interp(z, [-0.20, -0.180, -0.150, -0.115, -0.080, -0.058, -0.045, 0.2], [0.081, 0.080, 0.066, 0.0600, 0.070, 0.088, 0.120, 0.5])
FOOT = {}


def upper(p):                                      # distance to the closed upper: designed toe box, the real foot from the middle to the heel; and to the foot itself
    x, y, z = p.T; zc = np.clip(z, ZS[0] + 1e-4, ZS[-1] - 1e-4); w, c, t, b = WID(zc), MID(zc), TOP(zc), BOT(zc); u = np.clip((y - b) / (t - b), 0, 1); k = 2.7 - 0.7 * smooth(-0.09, -0.03, z) * smooth(0.06, 0.0, z); half = w * np.maximum(1 - u ** k, 0) ** (1 / 2.2); side = (np.abs(x - c) - half) * 0.85; end = np.maximum(np.maximum(ZS[0] - z, z - ZS[-1]), -1); d = np.maximum(np.maximum(np.maximum(side, end), b - 0.012 - y), (y - t) * 0.8)
    f0 = FOOT['d'](p); d = smin(d, f0 + 0.05 * smooth(-0.015, 0.035, z) - 0.0036, 0.014); return np.maximum(d, b - 0.0020 - y), f0, b


def shoe_fn(p):
    x, y, z = p.T; d, f0, b = upper(p); low = np.minimum(upper(np.stack([x, b + 0.0095, z], 1))[0], upper(np.stack([x, b + 0.0015, z], 1))[0]); sole = np.maximum(low - 0.0010, np.abs(y - b + 0.0022) - 0.0024); d = np.minimum(d, sole)                    # the sole plate follows the outline of the upper, a step wider
    # the way in: hollow inside, cut along the collar, padded edge
    hollow = smax(np.maximum(f0 - 0.0002, z + 0.048), 0.030 - y, 0.004); d = smax(d, y - collar(z), 0.0042); d = smax(d, -hollow, 0.0035); tongue = np.maximum(np.maximum(np.abs(x - 0.004) - 0.021, np.abs(f0 - 0.0036) - 0.0019), np.maximum(y - 0.104 + 0.35 * np.abs(x - 0.004), 0.056 - y)); return np.minimum(d, np.maximum(tongue, -0.088 - z))


DIALS = (((0.021, 0.0), -0.012), ((0.016, 0.0), 0.030))


def shoe_cols(S):
    x, y, z = S.T; zc = np.clip(z, ZS[0], ZS[-1]); b = BOT(zc); c = MID(zc); n = len(S); col = np.tile(C['white'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.34, np.float32); up = y - b; rel = x - c; mid = np.where(z > -0.02, c, 0.010)
    heel = -0.128 - z + 0.42 * (up - 0.03); over(col, C['navy'], inside(heel)); over(col, C['orange'], line(heel + 0.0040, 0.0024)); h += 0.0006 * inside(heel) - 0.0003 * bump(heel, 0.0010)
    for k in (0.0, 0.0115, 0.023): dd = (z + 0.052 - k) + 0.75 * (up - 0.022); over(col, C['orange'] if k < 0.01 else C['navy'], inside(np.minimum(0.0034 - np.abs(dd), np.minimum(0.040 - up, up - 0.0070))) * (np.abs(rel) > 0.018))
    toe = z - 0.062 + 0.25 * np.abs(rel); g = inside(0.0045 - (up - 0.0004)); over(col, C['ink'], g); h += 0.0004 * g; h -= 0.0004 * bump(toe, 0.0010)
    # little breathing holes over the toes, seams, tongue edge
    a, bb = (x * 210) % 1 - 0.5, (z * 210) % 1 - 0.5; hole = inside(0.0011 - np.hypot(a, bb) / 210, 0.0004) * (toe > 0.004) * (up > 0.024) * (z < 0.090); over(col, C['ink'], hole * 0.9); h -= 0.0005 * hole; wing = np.abs(rel) - (0.0165 + 0.05 * np.clip(-z - 0.03, 0, 0.05)); top = (up > 0.030) & (z < 0.046) & (z > -0.075); over(col, C['ink'], top * inside(-wing) * 0.92); h += top * 0.0014 * smooth(-0.001, 0.001, wing); rough = np.where(top & (wing < 0), 0.85, rough); h += top * 0.0002 * stitch(z, wing, 0.0026, 0.0024)
    # wires across the tongue
    for i, z0 in enumerate((-0.044, -0.030, -0.016, 0.000, 0.014, 0.028)): e = z - z0 - (0.28 if i % 2 else -0.28) * rel; m = top * (wing < 0.003) * line(e, 0.00085, 0.0003); over(col, C['reflect'], m); h += 0.0011 * m
    co = collar(z) - y; over(col, C['ink'], inside(0.0065 - co) * (z < -0.05)); rough = np.where((co < 0.0065) & (z < -0.05), 0.85, rough); sl = y < b - 0.0002; over(col, SW['carbon'][1], sl * 1.0); return col, h, rough


def ridge(z): return np.where(z < -0.07, 0.005, MID(np.clip(z, ZS[0], ZS[-1])))      # where the two halves of the upper meet: heel, then over the tongue to the toe


def shoe(V, N):
    """V, N: the foot (with sock) in the pedal frame. -> mesh, flat pattern, kind (0 upper, 1 lining, 2 sole), half (1 outside, 2 inside)"""
    T = cKDTree(V); FOOT['d'] = lambda p: (lambda r: ((p[:, None] - V[r[1]]) * N[r[1]]).sum(2).mean(1))(T.query(p, k=6, workers=4)); P, F = mesh(shoe_fn, (-0.062, -0.010, -0.200), (0.086, 0.112, 0.112), 0.0021); P = onto(P, F, P[:, 0] - ridge(P[:, 2])); n = cl.normals(P, F); m = lambda a: a[F].mean(1); fn = m(n); fp = m(P); ins = (m(FOOT['d'](P)) < 0.0012) & (fp[:, 2] < -0.046) & (fp[:, 1] > 0.027); sole = (fn[:, 1] < -0.50) & (fp[:, 1] < BOT(np.clip(fp[:, 2], ZS[0], ZS[-1])) + 0.0055); lab = tidy_labels(F, ~ins & ~sole)
    half = np.where(m(P[:, 0] - ridge(P[:, 2])) > 0, 1, 2); full = np.full((len(F), 3, 2), np.nan)
    for h, sg in ((1, 1.0), (2, -1.0)):
        own = np.flatnonzero(lab & (half == h)); k, g = np.unique(F[own], return_inverse=True); g = g.reshape(-1, 3); Q = P[k]; zc = np.clip(Q[:, 2], ZS[0], ZS[-1]); a = np.maximum((Q[:, 0] - ridge(Q[:, 2])) * sg, 0); rear = smooth(-0.055, -0.095, Q[:, 2]); back = smooth(-0.140, -0.170, Q[:, 2]); toe = smooth(0.080, 0.100, Q[:, 2])
        U = np.stack([sg * (a * (1 - rear) + 0.036 * rear + np.maximum(TOP(zc) - Q[:, 1], -0.01) * (1 - toe * 0.7)), Q[:, 2] - back * np.maximum(0.036 - a, 0) + toe * np.maximum(0.03 - Q[:, 1], 0)], 1); full[own] = flatten(Q, g, U, None, 0.98)
    return P, F, full, np.where(lab, 0, np.where(ins, 1, 2)), half


def shoe_bits():                                   # dials and the cleat
    o = []
    for (x, _), z in DIALS:
        for _ in range(1): p = np.array([x + 0.004, 0.0, z]); y = np.linspace(0.02, 0.10, 400); q = np.stack([np.full(400, p[0]), y, np.full(400, z)], 1); d = shoe_fn(q); y0 = y[np.flatnonzero(d < 0).max()]; e = 1e-3; g = unit([(shoe_fn(np.array([[p[0] + e * i, y0 + e * j, z + e * k]]))[0] - shoe_fn(np.array([[p[0] - e * i, y0 - e * j, z - e * k]]))[0]) for i, j, k in np.eye(3)]); c = np.array([p[0], y0, z])
        P, F = tube(np.stack([c - g * 0.002, c + g * 0.0035]), [0.0112, 0.0108], 16, 1, np.tile([0, 0, 1.0], (2, 1))); o.append((P, F, 'black')); P, F = tube(np.stack([c + g * 0.003, c + g * 0.0080, c + g * 0.0092]), [0.0094, 0.0092, 0.0074], 16, 1, np.tile([0, 0, 1.0], (3, 1))); o.append((P, F, 'orange'))
    P = np.array([[-0.020, -0.004, -0.036], [0.020, -0.004, -0.036], [0.024, -0.004, -0.006], [0.012, -0.004, 0.030], [-0.012, -0.004, 0.030], [-0.024, -0.004, -0.006]], float) + [0.004, 0, 0]; Q = P + [0, -0.0085, 0]; V = np.concatenate([P, Q]); F = []
    for i in range(6): j = (i + 1) % 6; F += [[i, i + 6, j], [j, i + 6, j + 6]]
    F += [[6, 6 + i, 7 + i] for i in range(1, 5)]; F = np.array(F); c = V.mean(0); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); F[((V[F].mean(1) - c) * n).sum(1) < 0] = F[((V[F].mean(1) - c) * n).sum(1) < 0][:, ::-1]; o.append((V, F, 'cleat')); return o


# ------------------------------------------------------------------------------------------- pedals, cranks, chainrings (in the frames of their bones)
def solid(V, F):                                   # turn every face outwards (star-shaped bodies)
    V, F = np.asarray(V, float), np.array(F); c = V.mean(0); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); w = ((V[F].mean(1) - c) * n).sum(1) < 0; F[w] = F[w][:, ::-1]; return V, F


def ring(R, r, x0, x1, teeth=0, n=60):             # flat ring round the x axis, with teeth if wanted
    k = teeth * 4 if teeth else n; a = np.arange(k) * 2 * np.pi / k; ro = np.full(k, R); f = np.arange(k) % 4; ro = ro - np.where((f == 0) | (f == 3), 0.0046, 0.0) if teeth else ro; c, s = np.cos(a), np.sin(a); V = np.concatenate([np.stack([np.full(k, x), q * c, q * s], 1) for x, q in ((x0, ro), (x1, ro), (x0, r), (x1, r))]); i = np.arange(k); j = (i + 1) % k; F = []
    for a0, b0, flip in ((0, 1, 0), (2, 3, 1), (0, 2, 1), (1, 3, 0)): p, q = a0 * k, b0 * k; t = np.concatenate([np.stack([i + p, j + p, i + q], 1), np.stack([j + p, j + q, i + q], 1)]); F.append(t[:, ::-1] if flip else t)
    F = np.concatenate(F); m = np.repeat(V.reshape(4, k, 3).mean(0), 1, 0); n0 = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); cen = V[F].mean(1); mid = m[F[:, 0] % k]; w = ((cen - mid) * n0).sum(1) < 0; F[w] = F[w][:, ::-1]; return V, F


def pedal(o):                                      # o: +1 = the outside is at +x
    out = np.array([[-0.030, 0.034], [-0.018, 0.047], [0.018, 0.047], [0.029, 0.036], [0.030, -0.018], [0.021, -0.043], [-0.021, -0.043], [-0.030, -0.018]]); y1 = np.array([0.0045, 0.0075, 0.0075, 0.0045, 0.0030, 0.0060, 0.0060, 0.0030]); y0 = np.array([-0.0065, -0.0010, -0.0010, -0.0065, -0.0085, -0.0050, -0.0050, -0.0085]); n = len(out)
    V = np.concatenate([np.stack([out[:, 0], y1, out[:, 1]], 1), np.stack([out[:, 0], y0, out[:, 1]], 1), [[0, 0.0045, 0.0]], [[0, -0.0095, 0.0]]]); F = []
    for i in range(n): j = (i + 1) % n; F += [[i, j, i + n], [j, j + n, i + n], [i, j, 2 * n], [i + n, j + n, 2 * n + 1]]
    V, F = solid(V, F); inner = -o * 0.043; q = tube([[inner, 0, 0], [-o * 0.024, 0, 0]], [0.0078, 0.0100], 10, 1, np.tile([0, 0, 1.0], (2, 1))); return [(V, F, 'black'), (q[0], q[1], 'metal')]


def crank(o, arm):                                 # +y towards the pedal, o: +1 = the outside is at +x
    y = np.array([-0.0185, -0.0165, -0.010, 0.0, 0.012, 0.035, 0.080, 0.125, arm - 0.014, arm, arm + 0.009, arm + 0.0135, arm + 0.0150]); hz = np.array([0.0060, 0.0110, 0.0162, 0.0182, 0.0178, 0.0152, 0.0128, 0.0118, 0.0120, 0.0126, 0.0100, 0.0062, 0.0030]); w = np.interp(y, [0, arm], [0.0205, 0.0265]); p = np.stack([o * w, y, np.zeros(len(y))], 1); r = [tube(p, hz, 12, 0.46, np.tile([0, 0, 1.0], (len(y), 1))) + ('crank',)]
    r.append(tube([[0, 0, 0], [o * 0.026, 0, 0], [o * 0.0305, 0, 0], [o * 0.0315, 0, 0]], [0.0150, 0.0150, 0.0118, 0.0085], 16, 1, np.tile([0, 0, 1.0], (4, 1))) + ('metal',)); r.append(tube([[o * 0.030, arm, 0], [o * 0.0335, arm, 0]], [0.0068, 0.0058], 10, 1, np.tile([0, 0, 1.0], (2, 1))) + ('metal',)); return r


def rings():                                       # on the right-hand crank
    o = [ring(0.1035, 0.0845, 0.0085, 0.0125, 50) + ('teeth',), ring(0.0750, 0.0600, 0.0020, 0.0052, 36) + ('teeth',)]
    for a in np.pi / 4 + np.arange(4) * np.pi / 2 + 0.12: c, s = np.cos(a), np.sin(a); p = np.array([[0.0165, 0.010 * c, 0.010 * s], [0.0150, 0.034 * c, 0.034 * s], [0.0125, 0.068 * c, 0.068 * s], [0.0115, 0.0885 * c, 0.0885 * s], [0.0115, 0.0915 * c, 0.0915 * s]]); o.append(tube(p, [0.0165, 0.0135, 0.0092, 0.0078, 0.0040], 8, 0.36, np.tile([0, -s, c], (5, 1))) + ('crank',)); b = np.array([0, 0.0865 * c, 0.0865 * s]); o.append(tube([b + [0.0135, 0, 0], b + [0.0162, 0, 0]], [0.0050, 0.0040], 8, 1, np.tile([0, -s, c], (2, 1))) + ('metal',))
    o.append(tube([[0.004, 0, 0], [0.0165, 0, 0]], [0.0300, 0.0265], 20, 1, np.tile([0, 0, 1.0], (2, 1))) + ('crank',)); return o


# ------------------------------------------------------------------------------------------- brake hood and lever, moulded round the left hand (places on the bike)
GRIP = np.array(rig.RIG['wrist']) - [0.200, 0.985, 0.462]          # the hoods were first drawn for a wrist here; they go where the hands go
HOOD = dict(a=np.array([0.1835, 0.9105, 0.4950]) + GRIP, b=np.array([0.1690, 0.9565, 0.5840]) + GRIP, horn=np.array([0.1645, 0.9850, 0.6090]) + GRIP)


def rod(p, a, b, r0, r1, sx=1.0):                  # capsule, thickness from r0 to r1, squeezed sideways by sx
    a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); q = p - a - t[:, None] * d; q = q * [1 / sx, 1, 1]; return (np.linalg.norm(q, axis=1) - (r0 + (r1 - r0) * t)) * min(1, sx)


def hood_fn(p):
    a, b, horn = HOOD['a'], HOOD['b'], HOOD['horn']; ln = np.linalg.norm(b - a); d = (b - a) / ln; s = unit(np.cross([0, 1, 0], d)); u = np.cross(d, s); q = p - a; t = q @ d / ln; tc = np.clip(t, 0, 1); w = np.interp(tc, [0, 0.25, 0.55, 0.85, 1], [0.0172, 0.0160, 0.0152, 0.0158, 0.0140]); h = np.interp(tc, [0, 0.25, 0.55, 0.85, 1], [0.0175, 0.0190, 0.0202, 0.0212, 0.0180]); k = 2.5
    body = ((np.abs(q @ s / w) ** k + np.abs(q @ u / h) ** k) ** (1 / k) - 1) * np.minimum(w, h); body = smax(body, np.maximum(-0.012 - t * ln, t * ln - ln - 0.006), 0.010); up = rod(p, b + [0, 0.002, -0.004], horn, 0.0146, 0.0116, 0.92); low = rod(p, b + [0, -0.004, -0.010], b + [-0.0005, -0.028, 0.004], 0.0130, 0.0112, 0.92); return smin(smin(body, up, 0.012), low, 0.010)


def hood(V, N):
    """V, N: the dressed left hand in place. The hood is a full shape with the hand taken out of it, so palm and fingers lie on it whatever they do"""
    T = cKDTree(V); hand = lambda p: (lambda r: ((p[:, None] - V[r[1]]) * N[r[1]]).sum(2).mean(1))(T.query(p, k=5, workers=4)); fn = lambda p: smax(hood_fn(p), -hand(p) - 0.0004, 0.0020); P, F = mesh(fn, np.array([0.135, 0.885, 0.470]) + GRIP, np.array([0.215, 1.020, 0.635]) + GRIP, 0.0022); k = tidy_labels(F, np.ones(len(F), bool)); F = F[k]; at, F = np.unique(F, return_inverse=True); o = [(P[at], F.reshape(-1, 3), 'rubber')]
    b = HOOD['b']; path = np.array([[0, -0.016, 0.006], [0.0002, -0.032, 0.0125], [0.0015, -0.052, 0.0135], [0.0045, -0.076, 0.0070], [0.0085, -0.100, -0.0055], [0.0125, -0.121, -0.0215], [0.0150, -0.132, -0.0315]]) + b; from scipy.interpolate import CubicSpline; t = np.linspace(0, 1, len(path)); u = np.linspace(0, 1, 26); path = CubicSpline(t, path)(u)
    P, F = tube(path, np.interp(u, [0, 0.15, 0.6, 0.93, 0.98, 1], [0.0085, 0.0088, 0.0072, 0.0062, 0.0048, 0.0022]), 12, 0.36, np.tile([1.0, 0, 0], (26, 1))); o.append((P, F, 'crank')); return o


# ------------------------------------------------------------------------------------------- everything together, in the riding position
BONE = ('HEAD', 'SHOEL', 'SHOER', 'PEDALL', 'PEDALR', 'CRANKL', 'CRANKR', 'HANDL', 'HANDR')


def build(S, Ns, headish, foot, footN, headm, G, arm, hand):
    """S, Ns, headish: standing skin of the head and neck; foot, footN: left foot in the pedal frame; headm: (R, t) of the head; G: bones; hand: points and directions of the dressed left hand. -> dict of arrays, two flat patterns (mm) and the plain colours"""
    o = dict(P=[], S=[], N=[], F=[], flat=[], piece=[], sw=[], bone=[], hard=[]); at = 0
    def put(P, F, R, t, bone, flat=None, piece=-1, sw=None, mirror=False, crease=False):
        nonlocal at
        if mirror: Q = P * [-1, 1, 1]; F = F[:, ::-1]; flat = None if flat is None else flat[:, ::-1]; sw = sw[::-1] if False else sw
        else: Q = P
        N = cl.normals(Q, F); S0 = P
        if crease: Q, N, S0 = Q[F].reshape(-1, 3), np.repeat(unit_rows(np.cross(Q[F[:, 1]] - Q[F[:, 0]], Q[F[:, 2]] - Q[F[:, 0]])), 3, 0), P[F].reshape(-1, 3); F = np.arange(len(Q)).reshape(-1, 3)
        for k, v in (('P', Q @ R.T + t), ('S', S0), ('N', N @ R.T), ('F', F + at), ('flat', np.full((len(F), 3, 2), np.nan) if flat is None else flat), ('piece', np.broadcast_to(piece, len(F))), ('sw', np.asarray(sw)), ('bone', np.full(len(Q), BONE.index(bone))), ('hard', np.full(len(F), int(mirror)))): o[k].append(v)
        at += len(Q)
    num = lambda c, n: np.full(n, SW[c][0]); R, t = headm
    P, F, uv, _ = helmet(); own = ~np.isnan(uv[:, 0, 0]); put(P, F, R, t, 'HEAD', uv, 0, np.where(own, -1, SW['foam'][0]))
    for P, F, c in head_bits(S[headish], Ns[headish]) + glasses(): put(P, F, R, t, 'HEAD', sw=num(c, len(F)))
    P, F, uv, kind, half = shoe(foot, footN); bits = shoe_bits(); grips = hood(*hand)
    for side, mi in (('L', False), ('R', True)):
        M = G['SHOE' + side]; put(P, F, M[:3, :3], M[:3, 3], 'SHOE' + side, uv, half, np.array([-1, SW['lining'][0], SW['carbon'][0]])[kind], mi)
        for p, f, c in bits: put(p, f, M[:3, :3], M[:3, 3], 'SHOE' + side, sw=num(c, len(f)), mirror=mi, crease=c == 'cleat')
        for p, f, c in grips: put(p, f, np.eye(3), np.zeros(3), 'HAND' + side, sw=num(c, len(f)), mirror=mi)
        s = 1 if side == 'L' else -1; M = G['PEDAL' + side]
        for p, f, c in pedal(s): put(p, f, M[:3, :3], M[:3, 3], 'PEDAL' + side, sw=num(c, len(f)), crease=c == 'black')
        M = G['CRANK' + side]                                                   # its +x points to the rider's right
        for p, f, c in crank(-s, arm) + (rings() if side == 'R' else []): put(p, f, M[:3, :3], M[:3, 3], 'CRANK' + side, sw=num(c, len(f)), crease=c == 'teeth')
    o = {k: np.concatenate(v) for k, v in o.items()}; o['R'] = np.where((np.bincount(o['F'].ravel(), np.repeat(o['sw'] < 0, 3), len(o['P'])) > 0)[:, None], smoothed(o['P'], o['F'], o['N'], 0.006), o['N']); return o


def unit_rows(v): return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)


def smoothed(P, F, N, reach):                      # surface directions evened out over about `reach` metres
    A = cl.averager(F, len(P)); e = np.median(np.linalg.norm(P[F[:, 0]] - P[F[:, 1]], axis=1)); R = N.copy()
    for _ in range(int(np.clip(2 * (reach / e) ** 2, 1, 400))): R = R * 0.5 + (A @ R) * 0.5
    return unit_rows(R)


def painted(w):
    """pictures of the helmet, the shoe and the plain colours, like build_rider.panel()"""
    q = np.load(w + '/parts.npz'); u = np.load(w + '/atlas.npz')['puvp'].astype(float); ao = np.load(w + '/extra.npz')['aop']; out = []
    for piece, cols in ((0, helmet_cols), (1, shoe_cols), (2, shoe_cols)):
        s = (q['piece'] == piece) & (q['sw'] < 0) & (q['hard'] == 0); uvp, F = u[s], q['F'][s]; lo = np.floor(uvp.reshape(-1, 2).min(0)).astype(int) - 2; bw, bh = np.ceil(uvp.reshape(-1, 2).max(0)).astype(int) + 2 - lo
        k, t, f = pt.lay(uvp, F, dict(S=q['S'][F], N=q['N'][F], R=q['R'][F], ao=ao[F]), (lo[0], lo[1], bw, bh)); col, h, rough = cols(f['S'].astype(np.float64)); out.append((lo, pt.bake((bw, bh), k, t, q['P'].astype(float), F, uvp, unit_rows(f['N']), unit_rows(f['R']), h, col, f['ao'], rough, 2.0)))
    for i, c, r, m in SW.values(): one = lambda v: np.tile(np.asarray(v, np.float32), (SWP, SWP, 1)); out.append(((SWAT[0] + i * SWP, SWAT[1]), dict(cov=one([1]), rgb=one(c), nor=one([0, 1, 0]), tan=one([0, 0]), ao=one([1]), rough=one([r]), kind=one([m]))))
    return out
