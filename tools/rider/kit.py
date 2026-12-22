"""Where every piece of kit begins and ends (measured on the standing body) and how it lies on the folded body."""
import numpy as np
import cloth as cl
from rig import unit

B = 'Bip01 '


def smooth(a, b, x): t = np.clip((np.asarray(x) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


class Places:
    """signed distances (metres, positive = inside) from standing-body coordinates"""
    def __init__(s, joints): s.J = joints

    def arm(s, S, side):                       # along the upper arm 0..1, along the forearm 0..1
        u, e, w = (s.J[side + n] for n in (' UpperArm', ' Forearm', ' Hand')); d = e - u; f = w - e; return (S - u) @ d / (d @ d), (S - e) @ f / (f @ f), np.linalg.norm(d), np.linalg.norm(f)

    def hand(s, S, side):                      # metres from the wrist towards the fingertips, metres towards the thumb side
        w, k2, k1, k4 = (s.J[side + n] for n in (' Hand', ' Finger2', ' Finger1', ' Finger4')); f = unit(k2 - w); t = k1 - k4; t = unit(t - f * (t @ f)); return (S - w) @ f, (S - w) @ t

    def cuts(s, S, W):
        """W: weights by name (torso, armL, armR ... see groups()). -> dict of signed distances"""
        x, y, z = S.T; o = {}; o['collar'] = (1.5355 - 0.28 * z - y) * 0.96; o['hem'] = (y - (0.990 + 0.42 * z - 0.010 * np.cos(np.clip(x * 9, -3, 3)))) * 0.95
        sl = np.full(len(S), 9.0); gl = np.full(len(S), -9.0)
        for side, sg in (('L', 1), ('R', -1)):
            tu, tf, lu, lf = s.arm(S, side); on = x * sg > 0.13; sl = np.where(on & ((W['arm' + side] > 0.06) | (y > 1.30)), np.minimum(sl, (0.80 - tu) * lu), sl)
            h, t = s.hand(S, side); fin = 0.123 - np.abs(t - 0.004) * 0.10; thumb = W['thumb' + side] > 0.5; fin = np.where(thumb, 0.060, fin); q = np.minimum(h - 0.006, fin - h) * 0.98; hd = W['hand' + side] > 0.02; gl = np.where(on & hd, q, gl)
        o['sleeve'] = sl; o['glove'] = gl; low = np.maximum(W['legL'], W['legR']) > 0.02
        o['bib'] = np.where(np.abs(x) < 0.26, y - (0.632 - 0.10 * np.maximum(0, np.abs(x) - 0.09) + 0.0 * z), 9.0); o['sock'] = np.where(low, 0.236 - y, -9.0)
        o['jersey'] = np.minimum(np.minimum(o['collar'], o['hem']), sl); return o


    def seams(s, S, N, W):
        """where the flat pattern is slit open or two panels meet: signed distances like cuts(), 9 where a line does not go (N: directions of the standing body)"""
        import design
        x, y, z = S.T; arm = W['armL'] + W['armR'] > 0.5; inner = N[:, 0] * np.sign(x) < 0.15; on = lambda d, m: np.where(m, d, 9.0); rd, _ = design.raglan(np.abs(x), y)
        return dict(short=on(z + 0.010, (y > 0.622) & (y < 0.93) & inner & ~arm), leg=on(z + 0.022 - 0.02 * np.clip((y - 0.3) / 0.3, 0, 1), (y > 0.05) & (y < 0.660) & inner & ~arm), sleeve=on(z + 0.022, arm & (N[:, 1] < -0.1) & (y > 1.05)),
                    side=on(z + 0.012 - 0.05 * (y - 1.12), ~arm & (y > 0.92) & (y < 1.40) & (np.abs(x) > 0.07)), raglan=on(rd - 0.004, ~arm & (y > 1.20) & (y < 1.56)))


def groups(W, bones):
    i = lambda *n: [bones.index(B + q) for q in n]; g = {}
    for s in 'LR':
        fing = [k for k, b in enumerate(bones) if (B + s + ' Finger') in b]; th = [k for k, b in enumerate(bones) if (B + s + ' Finger0') in b]
        g['hand' + s] = W[:, i(s + ' Hand') + fing].sum(1); g['thumb' + s] = W[:, th].sum(1); g['arm' + s] = W[:, i(s + ' UpperArm', s + ' Forearm')].sum(1) + g['hand' + s]; g['leg' + s] = W[:, i(s + ' Thigh', s + ' Calf', s + ' Foot', s + ' Toe0')].sum(1)
    g['head'] = W[:, bones.index(B + 'Head'):bones.index(B + 'L Clavicle')].sum(1); return g


POCKET = dict(top=1.112, low=0.968, half=0.158, cut=0.054)            # three back pockets: height of the opening and of the bottom, half the whole width, half the middle one


def dress(X, S, F, W, bones, joints, seed=5, log=print):
    """-> positions of the dressed surface, and the cut distances"""
    pl = Places(joints); G = groups(W, bones); C = pl.cuts(S, G); n = len(X); A = cl.averager(F, n); x, y, z = S.T; jer, bib = C['jersey'], C['bib']; torso = np.clip(1 - G['armL'] - G['armR'], 0, 1); eps = 5e-4
    # ---- what lies under the cloth: hollows bridged, shoulder straps of the bibs, the seat pad
    under = smooth(-0.004, 0.012, np.maximum(jer, np.where((y < 1.1) & (torso > 0.5), bib, -1))); Xf = cl.fill(X, F, A, under, 420); Sf = cl.fill(S, F, A, under, 420); seat = smooth(0.15, 0.09, np.abs(x)) * smooth(1.18, 1.10, y) * smooth(0.68, 0.76, y) * (torso > 0.5) * (z < 0.03)
    Xf, Sf = cl.steady(cl.fill(Xf, F, A, seat, 1300), X, F, A), cl.steady(cl.fill(Sf, F, A, seat, 1300), S, F, A); Nf, Nsf = cl.normals(Xf, F), cl.normals(Sf, F)
    back = smooth(0.15, -0.25, Nsf[:, 2]); xs = np.where(back > 0.5, 0.020 + 0.075 * smooth(1.22, 1.46, y), 0.085 + 0.02 * smooth(1.1, 1.35, y)); strap = smooth(0.021, 0.017, np.abs(np.abs(x) - xs)) * smooth(1.12, 1.16, y) * smooth(1.50, 1.46, y) * torso
    pad = smooth(0.075, 0.03, np.abs(x)) * smooth(0.95, 0.88, y) * smooth(0.70, 0.78, y) * (0.4 + 0.6 * back); inb = smooth(0, 0.003, bib) * (torso > 0.5); lift = 0.0018 * inb + 0.0014 * strap + 0.005 * pad * inb
    lift = A @ (A @ lift); body = Xf + Nf * lift[:, None]; bodyS = Sf + Nsf * lift[:, None]
    # ---- things in the back pockets: a rolled-up rain jacket in the middle, a phone on the left, two bars on the right
    box = lambda cx, cy, hx, hy, r, h: h * smooth(r, 0.0, np.hypot(np.maximum(np.abs(x - cx) - hx, 0), np.maximum(np.abs(y - cy) - hy, 0))) * back * torso
    stuff = np.maximum.reduce([box(0.0, 1.018, 0.026, 0.014, 0.032, 0.015), box(0.104, 1.035, 0.024, 0.052, 0.016, 0.0095), box(-0.091, 1.030, 0.006, 0.048, 0.018, 0.011), box(-0.124, 1.022, 0.006, 0.042, 0.018, 0.010)]); stuff = A @ (A @ stuff)
    # ---- the jersey: cut half for standing, half for riding, a touch long, so it creases in front and at the shoulders and stays taut over the back
    f = F[(jer > -eps)[F].all(1) & (jer[F].max(1) > eps)]; gap = 0.0030 + stuff; N = cl.normals(body, F); Ns = cl.normals(bodyS, F); X0 = body + N * (gap + 0.001)[:, None]; S0 = bodyS + Ns * (0.003 + stuff * 0.6)[:, None]
    rng = np.random.default_rng(seed); wob = np.zeros(n)
    for fr, am in ((9, 0.012), (17, 0.010), (31, 0.007)): d = rng.normal(size=(5, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); wob += am * np.sin((S @ d.T) * fr * 2 + rng.uniform(0, 6, 5)).mean(1) * 2
    edge = np.minimum(np.minimum(C['collar'], C['hem']), C['sleeve']); grip = smooth(0.026, 0.006, np.minimum(C['collar'], C['hem'])); cuff = smooth(0.034, 0.012, C['sleeve']); hold = np.maximum(grip, cuff)

    pit = np.maximum(4 * G['armL'] * (1 - G['armL']), 4 * G['armR'] * (1 - G['armR'])) * smooth(1.44, 1.38, y); spare = 1.34 - 0.24 * smooth(0.13, 0.04, C['hem']) - 0.17 * pit                 # how much too long cloth may be: little above the hem and in the armpits, or it folds through itself

    def rest(i, j):
        l0, l1 = np.linalg.norm(X0[i] - X0[j], axis=1), np.linalg.norm(S0[i] - S0[j], axis=1); m = l0 * 0.42 + l1 * 0.58; h = (hold[i] + hold[j]) / 2; m = np.clip(m, 0.93 * l0, np.minimum(spare[i], spare[j]) * l0) * (1.016 + (wob[i] + wob[j]) / 2); return m * (1 - h) + l0 * 0.985 * h      # elastic at the hems
    stick = 0.004 + 0.5 * hold; slip = 0.028 * (1 - hold) + 0.0004; used = np.unique(f); w = np.ones(n); thin = smooth(0.0, 0.016, np.minimum(C['collar'], C['sleeve'])); lay = gap * (0.45 + 0.55 * thin)
    log('cloth', len(f), 'triangles, edge mm', round(1000 * float(np.median(np.linalg.norm(X0[f[:, 0]] - X0[f[:, 1]], axis=1))), 2))
    Y = cl.drape(X0, f, body, N, rest, w, lay, stick, slip, rounds=60, passes=24, kb=0.10)
    Af = cl.averager(f, n); near = smooth(0.012, 0.0, edge)[:, None]
    for _ in range(6): d = Af @ Y - Y; ny = cl.normals(Y, f); Y[used] += (ny * (d * ny).sum(1)[:, None] * 0.5 * near)[used]                 # no curled-up edges
    Y = cl.iron(Y, f, Af, body, N, 0.0022, log=log)
    # ---- the layers: skin runs a centimetre under each edge (further down the collar, one can look into that), the shorts run under the jersey
    trunk = torso > 0.5; bibc = np.where(trunk & (y < 1.3), bib, -9.0); cover = np.maximum.reduce([jer, bibc, C['sock'], C['glove']]); m = lambda a: a[F].mean(1); Nx = cl.normals(X, F); wear = np.maximum(smooth(0.001, 0.008, C['glove']), smooth(0.002, 0.022, C['sock'])); Xg = cl.fill(X, F, A, wear, 60)
    flesh = X + Nx * (0.0010 * np.exp(-((np.where(cover < 0, cover, 0) + 0.008) / 0.004) ** 2) * (np.maximum(bibc, C['sleeve'] * (jer > -0.03)) > -0.02))[:, None]          # tight edges press in, the flesh next to them stands up a little
    flesh -= Nx * (0.0005 * smooth(-0.004, 0.0, cover) + 0.0035 * smooth(0.0, 0.007, cover))[:, None]                          # under the cloth the skin draws back, so it never comes through
    tight = body + N * (0.0010 * smooth(0.010, 0.0, bib) * (y < 0.8) - 0.0030 * smooth(0.0, 0.010, jer))[:, None]
    layers = [('skin', flesh, m(cover) < 0.010 + 0.030 * (m(C['collar']) < 0.045) * (m(y) > 1.40)), ('shorts', tight, (m(bibc) > 0) & (m(jer) < 0.016)), ('jersey', Y, m(jer) > 0), ('glove', Xg + Nx * 0.0014, m(C['glove']) > 0), ('sock', Xg + Nx * 0.0012, m(C['sock']) > 0)]
    return layers, C, dict(cover=cover, groups=G, torso=torso, back=back)
