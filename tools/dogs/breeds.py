"""Shapes the dogs seen on Yorkshire pavements out of the one hound: length and thickness bone by bone, then skull and muzzle, ears, and the depth of the coat. Every breed keeps the same points in the same order."""
import numpy as np
from base import ID, NAME, PARENT, smooth, unit, normals, averager

FRONT, HIND = ('scap', 'arm', 'fore', 'hand', 'toesF'), ('thigh', 'shank', 'foot', 'toesH')

# size: whole dog. bones: how each part is stretched (across, up, along). coat: how far the fur stands out (metres, before `size`), by region.
BREEDS = {
    'labrador': dict(size=1.0, bones={'chest': (1.27, 1.05, 0.95), 'loin': (1.27, 1.10, 0.92), 'hips': (1.24, 1.06, 0.95), 'neck1': (1.32, 0.84, 1.06), 'neck2': (1.28, 0.80, 1.10), 'head': (1.12, 1.05, 1.02),
                                      'scap': (1.2, 0.95, 1.05), 'arm': (1.2, 0.93, 1.12), 'fore': (1.26, 0.86, 1.22), 'hand': (1.26, 0.92, 1.2), 'toesF': (1.2, 1.12, 1.08), 'thigh': (1.22, 0.93, 1.10), 'shank': (1.22, 0.88, 0.95), 'foot': (1.26, 0.86, 1.22), 'toesH': (1.2, 1.12, 1.08), 'tail': (1.9, 1.0, 0.84)},
                     skull=1.12, muzzle=(1.28, 1.23, 0.89), stop=0.007, lips=0.007, nose=1.18, cheeks=0.003, coat=dict(body=0.004, neck=0.010, thigh=0.005, belly=0.018, tail=0.004, leg=0.0015), tail=(0.012, 0.0035),
                     ear=dict(at=(0.000, -0.010, -0.006), long=1.34, wide=(0.78, 1.42), blunt=1.6, flat=0.15, lean=(14, -8), twist=78, t0=-0.02, t1=0.030, bend=152, s0=0.022, s1=0.052)),
    'lurcher': dict(size=0.98, bones={'chest': (0.98, 1.06, 1.0), 'loin': (0.90, 0.98, 1.02), 'hips': (1.02, 1.0, 1.0), 'neck1': (0.92, 0.98, 1.0), 'neck2': (0.90, 1.0, 1.0), 'head': (0.92, 0.93, 1.02), 'thigh': (1.08, 1.0, 1.06), 'fore': (0.98, 1.0, 1.0), 'tail': (1.05, 1.0, 1.0)},
                    skull=0.96, muzzle=(0.98, 0.95, 1.08), stop=-0.003, lips=0.0, nose=1.0, cheeks=0.0, arch=0.022, tuck=0.020, coat=dict(), tail=(0.0, 0.0),
                    ear=dict(at=(0.000, -0.002, -0.004), long=0.86, wide=(0.86, 0.88), blunt=1.25, flat=0.30, lean=(24, -26), twist=52, bend=128, s0=0.030, s1=0.066)),
    'shepherd': dict(size=1.10, bones={'chest': (1.16, 1.07, 1.03), 'loin': (1.20, 1.05, 1.0), 'hips': (1.15, 1.03, 1.0), 'neck1': (1.32, 0.95, 1.06), 'neck2': (1.30, 0.92, 1.12), 'head': (1.06, 1.02, 1.0), 'scap': (1.15, 1, 1), 'arm': (1.15, 0.98, 1.1), 'fore': (1.12, 0.96, 1.12), 'hand': (1.15, 1.0, 1.12), 'toesF': (1.12, 1.1, 1.06),
                                       'thigh': (1.18, 0.97, 1.10), 'shank': (1.15, 0.94, 1.0), 'foot': (1.12, 0.94, 1.12), 'toesH': (1.12, 1.1, 1.06), 'tail': (1.6, 1.0, 0.86)},
                     skull=1.12, muzzle=(1.20, 1.14, 0.97), stop=0.002, lips=0.003, nose=1.12, cheeks=0.004, coat=dict(body=0.009, neck=0.022, thigh=0.016, belly=0.020, tail=0.020, leg=0.003), tail=(0.010, 0.012),
                     ear=dict(at=(0.001, 0.000, 0.002), long=0.96, wide=(1.0, 1.16), blunt=1.25, flat=1.0, lean=(-4, 0), twist=6, bend=0, s0=0.03, s1=0.08)),
    'terrier': dict(size=0.555, bones={'chest': (1.22, 1.02, 0.92), 'loin': (1.24, 1.10, 0.84), 'hips': (1.20, 1.05, 0.94), 'neck1': (1.32, 0.80, 1.12), 'neck2': (1.34, 0.76, 1.20), 'head': (1.38, 1.34, 1.24), 'scap': (1.2, 0.92, 1.05), 'arm': (1.2, 0.84, 1.15), 'fore': (1.42, 0.76, 1.42), 'hand': (1.4, 0.9, 1.35), 'toesF': (1.35, 1.35, 1.2),
                                      'thigh': (1.26, 0.88, 1.16), 'shank': (1.32, 0.78, 0.92), 'foot': (1.4, 0.76, 1.38), 'toesH': (1.35, 1.35, 1.2), 'tail': (2.3, 1.0, 0.50)},
                    skull=1.10, muzzle=(1.12, 1.10, 0.80), stop=0.006, lips=0.002, nose=1.12, cheeks=0.004, coat=dict(body=0.007, neck=0.012, thigh=0.006, belly=0.016, tail=0.004, leg=0.002), tail=(0.010, 0.010),
                    ear=dict(at=(0.002, -0.002, 0.002), long=0.98, wide=(0.90, 1.22), blunt=1.35, flat=0.25, lean=(8, -6), twist=38, bend=150, s0=0.028, s1=0.060)),
}


def scales(b):
    M = np.ones((len(NAME), 3))
    for i, n in enumerate(NAME):
        k = next((q for q in b['bones'] if n == q or n.rstrip('1234') == q or (n[-1] in 'LR' and n[:-1] == q)), None)
        if k: M[i] = b['bones'][k]
        if n in ('jaw', 'earL', 'earR'): M[i] = M[ID['head']]
        if n.startswith('tail'): x, y, z = b['bones'].get('tail', (1, 1, 1)); M[i] = (x, z, z)                         # along its length only; the thickness is done below
    return M


def shape(d, name):
    b = BREEDS[name]; M = scales(b); V, W, J = d.V, d.W, d.J; N = normals(V, d.T); n = len(V); D = V.copy(); H = W[:, ID['head']] + W[:, ID['jaw']] + W[:, ID['earL']] + W[:, ID['earR']]; x, y, z = V.T
    # ---- head, in the hound's own size
    mz, my, ml = b['muzzle']; m = smooth(0.352, 0.402, z); sx = np.sign(x); jaw = W[:, ID['jaw']] > 0.5
    D[:, 0] = x * (1 + H * ((mz - 1) * m + (b['skull'] - 1) * (1 - m))); D[:, 1] = y + H * m * (my - 1) * (y - 0.668); D[:, 2] = z + H * (ml - 1) * np.maximum(0, z - 0.352) * smooth(0.352, 0.38, z)
    stop = np.exp(-((z - 0.352) / 0.020) ** 2) * smooth(0.700, 0.728, y) * H; D[:, 1] += b['stop'] * stop; D[:, 2] += b['stop'] * 0.8 * stop
    lip = smooth(0.365, 0.395, z) * (1 - smooth(0.440, 0.464, z)) * (1 - smooth(0.638, 0.664, y)) * (1 - W[:, ID['jaw']]) ** 2 * smooth(0.004, 0.018, np.abs(x)) * H; D[:, 1] -= b['lips'] * lip; D[:, 0] += sx * b['lips'] * 0.25 * lip
    ck = np.exp(-((z - 0.325) / 0.028) ** 2 - ((y - 0.672) / 0.030) ** 2) * H * smooth(0.02, 0.04, np.abs(x)); D[:, 0] += sx * b['cheeks'] * ck
    q = smooth(0.440, 0.456, z) * smooth(0.650, 0.658, y) * H; c = np.array([0, 0.670, 0.455]); c2 = c + [0, (my - 1) * 0.002, (ml - 1) * 0.103]; D += (q * (b['nose'] - 1))[:, None] * (D - c2) * [1, 1, 0.6]
    # ---- ears
    for S, sg in (('L', 1), ('R', -1)): D = ear(d, D, S, sg, b['ear'], M[ID['head']])
    # ---- back line and belly
    if b.get('arch'): D[:, 1] += b['arch'] * np.exp(-((z + 0.17) / 0.12) ** 2) * smooth(0.40, 0.54, y) * (1 - H) * (W[:, :3].sum(1))
    if b.get('tuck'): D[:, 1] += b['tuck'] * np.exp(-((z + 0.13) / 0.08) ** 2) * (1 - smooth(0.36, 0.46, y)) * W[:, :3].sum(1); D[:, 1] -= 0.010 * np.exp(-((z - 0.07) / 0.09) ** 2) * (1 - smooth(0.31, 0.40, y)) * W[:, :3].sum(1)
    # ---- the coat
    f = b['coat']; body = W[:, :3].sum(1) + W[:, [ID[k + s] for k in ('scap',) for s in 'LR']].sum(1); neck = W[:, ID['neck1']] + W[:, ID['neck2']]; tail = W[:, 9:13].sum(1); al = d.along
    leg = sum(W[:, ID[k + s]] for k in ('fore', 'shank', 'foot', 'hand') for s in 'LR'); th = sum(W[:, ID[k + s]] for k in ('thigh', 'arm') for s in 'LR'); down = smooth(-0.1, -0.7, -(-N[:, 1])) if False else smooth(0.1, 0.8, -N[:, 1])
    k = f.get('body', 0) * body + f.get('belly', 0) * W[:, :3].sum(1) * down * (0.35 + 0.65 * np.exp(-((z + 0.16) / 0.12) ** 2)) + f.get('neck', 0) * (neck + 0.5 * W[:, 0] * smooth(0.10, 0.20, z)) * (0.6 + 0.4 * smooth(-0.2, 0.7, -N[:, 1] + 0.6 * N[:, 2])) + f.get('leg', 0) * leg + f.get('thigh', 0) * th * (0.45 + 0.55 * smooth(0.0, 0.8, -N[:, 2]))
    t0, t1 = b['tail']; k = k + tail * (t0 * (1 - smooth(0.0, 0.9, al)) + t1 * np.sin(np.pi * np.clip(al * 0.97 + 0.02, 0, 1)) ** 0.7 + f.get('tail', 0) * 0.25 * (1 - al))
    pw = np.zeros(n); nz = np.isin(d.lab, [45, 60, -1]); k = np.where(nz, 0, k * (1 - H * 0.85)); A = averager(d.T, n)
    for _ in range(6): k = k * 0.4 + (A @ k) * 0.6
    D = D + N * k[:, None]
    # ---- proportions, bone by bone; the whole dog's size; feet on the ground
    J2 = np.zeros_like(J)
    for i, p in enumerate(PARENT): J2[i] = J[i] * [M[0][0], 1, 1] if p < 0 else J2[p] + M[p] * (J[i] - J[p])
    P = np.einsum('ni,nix->nx', W, J2[None] + M[None] * (D[:, None] - J[None])); s = b['size']; lo = {}
    P, J2 = P * s, J2 * s; b['shut'] = shut(d, P, J2); g = P[:, 1].min(); P[:, 1] -= g; J2[:, 1] -= g
    return P, J2


def turn(P, h, a): c, s = np.cos(a), np.sin(a); q = P - h; return np.stack([q[:, 0], q[:, 1] * c - q[:, 2] * s, q[:, 1] * s + q[:, 2] * c], 1) + h      # about the left-right line; + tips forwards and down


def shut(d, P, J):                                 # how far the jaw turns (radians) until the lips just meet
    jaw = d.W[:, ID['jaw']][:, None]; up, low = (d.lab == 43) & (jaw[:, 0] < 0.3) & (np.abs(d.V[:, 0]) > 0.010), d.lipline & (jaw[:, 0] > 0.9); h = J[ID['jaw']]
    def gap(a):
        Q = P * (1 - jaw) + turn(P, h, a) * jaw; u, l = Q[up], Q[low]; z0 = l[:, 2].max(); L = z0 - h[2]; o = []
        for z in np.linspace(z0 - 0.35 * L, z0 - 0.05 * L, 8): i, j = np.abs(u[:, 2] - z) < 0.05 * L, np.argsort(abs(l[:, 2] - z))[:6]; o.append(np.percentile(u[i, 1], 12) + 0.02 * L - l[j, 1].mean())
        return np.mean(o)
    a, b = 0.0, -0.9
    for _ in range(30): c = (a + b) / 2; a, b = (c, b) if gap(c) > 0 else (a, c)
    return a


def rot(v, k, a): c, s = np.cos(a), np.sin(a); return v * c + np.cross(k, v) * s + k * (k @ v) * (1 - c)


def ear(d, D, S, sg, e, Mh):
    """lay the ear out by its own length and width, thin it, then roll it up again along a line that leans, twists and folds; the skin round it follows softly"""
    E = d.ear[S]; v, a, o, L = E['v'], E['a'], E['o'], E['L']; u = np.cross(a, o); q = d.V[v] - E['root']; s, w, t = q @ a, q @ u, q @ o; inner = np.isin(v, E['inner']); side = np.where(inner, 1.0, np.where(np.isin(d.lab[v], [40, 47]), 0.0, -1.0))
    f = s > 0.012; X = np.c_[np.ones(len(s)), s, w, s * s, s * w, w * w, w ** 3, s * w * w]; k = np.linalg.lstsq(X[f], t[f], rcond=None)[0]; mid = X @ k; r = t - mid; flat, thick = e['flat'], 0.0022
    keep = smooth(e['s0'] - 0.034, e['s0'] - 0.002, s) if flat < 1 else 0 * s; t2 = t * (1 - keep) + (mid * flat + side * np.clip(np.abs(r), 0.0009, thick)) * keep
    p = np.clip(s / L, 0, 1); s2 = np.where(s > 0, L * e['long'] * (p * 0.35 + (1 - (1 - p) ** e['blunt']) * 0.65) / (1 if e['long'] else 1), s); w2 = w * (1 + (e['wide'][0] - 1) * smooth(-0.005, 0.012, s) + (e['wide'][1] - e['wide'][0]) * smooth(0.02, 0.06, s))
    ss = np.linspace(-0.05, s2.max() + 1e-3, 500); ds = ss[1] - ss[0]; lean = np.radians(e['lean']); up, out = a, o; up, out = rot(up, np.array([0, 0, 1.0]), -sg * lean[0]), rot(out, np.array([0, 0, 1.0]), -sg * lean[0]); up, out = rot(up, np.array([1.0, 0, 0]), lean[1]), rot(out, np.array([1.0, 0, 0]), lean[1])   # lean: outwards, forwards
    dt = np.gradient(np.radians(e['twist']) * sg * smooth(e.get('t0', -0.004), e.get('t1', e['s1']), ss)); db = np.gradient(np.radians(e['bend']) * smooth(e['s0'], e['s1'], ss)); C, U, O, c = [], [], [], up * ss[0]
    for i in range(len(ss)):
        C.append(c); U.append(up); O.append(out); out = rot(out, up, dt[i]); x = np.cross(up, out); up, out = rot(up, x, db[i]), rot(out, x, db[i]); c = c + up * ds
    C, U, O = map(np.array, (C, U, O)); g = lambda A: np.stack([np.interp(s2, ss, A[:, i]) for i in range(3)], 1); cc, uu, oo = g(C), g(U), g(O); root = E['root'] + np.array(e['at']) * [sg, 1, 1]
    new = root + (cc + w2[:, None] * np.cross(uu, oo) + t2[:, None] * oo) / Mh * Mh.mean(); m = smooth(-0.012, 0.012, s)[:, None]; move = np.zeros_like(D); move[v] = (new - D[v]) * m
    if not hasattr(d, 'A'): d.A = averager(d.T, len(d.V))
    fix = np.zeros(len(d.V), bool); fix[v] = s > 0.012; near = (np.linalg.norm(d.V - E['root'], axis=1) < 0.042) & ~fix & (d.lab != 60)
    for _ in range(80): move[near] = (d.A @ move)[near]
    D = D + move; k = np.zeros(len(d.V)); k[v] = smooth(-0.02, 0.0, s) * (1 - smooth(e['s1'], e['s1'] + 0.02, s2)); k = k[:, None] * 0.4 * (flat < 1)
    for _ in range(3): D = D * (1 - k) + (d.A @ D) * k
    return D
