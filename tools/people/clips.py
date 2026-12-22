"""Which recorded movements the game uses, and how they are squeezed.

Every bone is stored as its turn relative to its parent, measured from the standing rest pose, as a short list of key moments:
a key is only kept where drawing a straight line between its neighbours would be off by more than TOL degrees."""
import glob, os
import numpy as np

TOL = {'Pelvis': 0.35, 'Spine': 0.5, 'Spine1': 0.6, 'Spine2': 0.6, 'Neck': 0.8, 'Head': 0.8, 'Thigh': 0.4, 'Calf': 0.45, 'Foot': 0.9, 'Toe0': 2.5,
       'Clavicle': 0.9, 'UpperArm': 0.8, 'Forearm': 0.9, 'Hand': 1.4, 'Fingers': 4.0, 'Tips': 6.0, 'Thumb': 5.0}

# name in the game, recording, skeleton it was recorded for, from s, to s (None = whole loop), frames per second kept
def _c(name, src, t0=0, t1=None, fps=15, tol=1.0, **k): return dict(name=name, src=src, skel='F' if name[0] == 'f' else 'M', t0=t0, t1=t1, fps=fps, tol=tol, **k)


FINAL = [
    # standing about
    _c('f_idle1', 'f_idle_neutral_01'), _c('f_idle2', 'f_idle_breathe_03'), _c('f_idle3', 'f_idle_neutral_02'), _c('f_hips', 'f_idle_waiting_01', 17.3, 27.0),
    _c('f_cup', 'f_drink_idle', 4, 16), _c('f_text', 'f_cell_phone_textmessage', 7.8, 14.7), _c('f_umb', 'f_umbrella_idle_01', 5, 15),
    _c('m_idle1', 'm_idle_neutral_01'), _c('m_idle2', 'm_idle_breathe_03'), _c('m_idle3', 'm_idle_neutral_02'), _c('m_hips', 'm_idle_waiting_01', 10.2, 19.4),
    _c('m_cup', 'm_drink_idle', 10, 22), _c('m_text', 'm_cell_phone_textmessage', 6.5, 13.1), _c('m_umb', 'm_umbrella_idle_01', 5, 15),
    # chatting
    _c('f_talk', 'f_gestic_talk_relaxed_01', 9.4, 20.5), _c('f_listen', 'f_gestic_listen_neutral_01', 1, 11), _c('m_talk', 'm_gestic_talk_relaxed_01', 20.1, 28.4), _c('m_listen', 'm_gestic_listen_neutral_01', 5, 16),
    # cheering
    _c('f_clap1', 'f_claphands_01', 7.2, 12.5, 20, 1.2), _c('f_clap2', 'f_claphands_02', 13.8, 19.1, 20, 1.2), _c('f_cheer1', 'f_cheer_01', 1.1, 8.4, 20, 1.5), _c('f_cheer2', 'f_cheer_02', 2.3, 8.8, 20, 1.5),
    _c('f_cheer3', 'f_cheer_04', 1.5, 4.9, 20, 1.3), _c('f_cheer4', 'f_cheer_05', 1.1, 3.5, 20, 1.3), _c('f_wave1', 'f_wave_01', 0.7, 3.7, 20, 1.2), _c('f_wave2', 'f_wave_02', 1.4, 6.6, 20, 1.4),
    _c('m_clap1', 'm_claphands_01', 2.1, 4.5, 20, 1.2), _c('m_clap2', 'm_claphands_02', 4.7, 9.7, 20, 1.2), _c('m_cheer1', 'm_cheer_01', 6.7, 15.5, 20, 1.5), _c('m_cheer2', 'm_cheer_02', 7.7, 13.8, 20, 1.5),
    _c('m_cheer3', 'm_cheer_03', 0.8, 2.6, 20, 1.3), _c('m_cheer4', 'm_cheer_04', 1.1, 3.6, 20, 1.3), _c('m_cheer5', 'm_cheer_05', 0.5, 5.8, 20, 1.4), _c('m_wave1', 'm_wave_01', 0.6, 1.8, 20, 1.2), _c('m_wave2', 'm_wave_02', 1.4, 4.5, 20, 1.4),
    # walking (whole strides; the forward movement is taken out and kept as a speed)
    _c('f_walk1', 'f_walk_neutral', fps=20), _c('f_walk2', 'f_walk_neutral_03', fps=20), _c('f_walk3', 'f_walk_slow_02', fps=20), _c('f_walk4', 'f_walk_stroll_01', fps=20),
    _c('m_walk1', 'm_walk_neutral', fps=20), _c('m_walk2', 'm_walk_neutral_01', fps=20), _c('m_walk3', 'm_walk_slow_01', fps=20), _c('m_walk4', 'm_walk_stroll_01', fps=20),
]


def CLIPS(anim, mode):
    if mode == 'final':
        return FINAL
    want = mode.split(',') if mode != 'all' else ['cheer', 'claphands', 'wave', 'take_picture', 'umbrella', 'idle_', 'walk_', 'cell_phone_text', 'gestic_talk_relaxed', 'gestic_listen_neutral', 'waiting_walk', 'drink_idle', 'moderate']
    out = []
    for f in sorted(glob.glob(os.path.join(anim, '*.npz'))):
        n = os.path.basename(f)[:-4]
        if any(w in n for w in want):
            out.append(dict(name=n, src=n, skel='M' if n[0] == 'm' else 'F', t0=0, t1=None, fps=15, tol=2.0))
    return out


def qmat(R):                                 # rotation matrices -> quaternions x, y, z, w
    R = np.asarray(R, dtype=np.float64); s = R.shape[:-2]; R = R.reshape(-1, 3, 3); q = np.zeros((len(R), 4))
    t = np.stack([1 + R[:, 0, 0] - R[:, 1, 1] - R[:, 2, 2], 1 - R[:, 0, 0] + R[:, 1, 1] - R[:, 2, 2], 1 - R[:, 0, 0] - R[:, 1, 1] + R[:, 2, 2], 1 + R[:, 0, 0] + R[:, 1, 1] + R[:, 2, 2]], 1)
    k = t.argmax(1); a = 0.5 * np.sqrt(np.maximum(t[np.arange(len(k)), k], 1e-12)); f = 0.25 / a
    d = np.stack([R[:, 2, 1] - R[:, 1, 2], R[:, 0, 2] - R[:, 2, 0], R[:, 1, 0] - R[:, 0, 1]], 1); e = np.stack([R[:, 1, 0] + R[:, 0, 1], R[:, 0, 2] + R[:, 2, 0], R[:, 2, 1] + R[:, 1, 2]], 1)
    for i, (c) in enumerate(((None, 0, 1, 'x'), (0, None, 2, 'y'), (1, 2, None, 'z'))):
        m = k == i
        q[m, i] = a[m]; q[m, 3] = d[m, i] * f[m]
        for j in range(3):
            if j != i: q[m, j] = e[m, {(0, 1): 0, (1, 0): 0, (0, 2): 1, (2, 0): 1, (1, 2): 2, (2, 1): 2}[(i, j)]] * f[m]
    m = k == 3; q[m, 3] = a[m]; q[m, :3] = d[m] * f[m][:, None]
    return (q / np.linalg.norm(q, axis=1, keepdims=True)).reshape(*s, 4)


def slerp(a, b, t):
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); d = np.abs(d).clip(0, 1); th = np.arccos(d); s = np.sin(th); t = np.asarray(t)[..., None]
    lin = s < 1e-4; s = np.where(lin, 1, s); r = np.where(lin, a + (b - a) * t, (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / s); return r / np.linalg.norm(r, axis=-1, keepdims=True)


def ang(a, b): return np.degrees(2 * np.arccos(np.abs((a * b).sum(-1)).clip(0, 1)))


def keys(q, tol):                            # farthest-point splitting; first and last frame always kept
    keep = {0, len(q) - 1}; st = [(0, len(q) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        i = np.arange(a + 1, b); e = ang(slerp(np.repeat(q[a][None], len(i), 0), np.repeat(q[b][None], len(i), 0), (i - a) / (b - a)), q[i]); k = e.argmax()
        if e[k] > tol: m = int(i[k]); keep.add(m); st += [(a, m), (m, b)]
    return sorted(keep)


def local_tracks(anim, spec, BN, BP, members, skels):
    d = np.load(os.path.join(anim, spec['src'] + '.npz')); bones = [str(b) for b in d['bones']]; fps0 = int(d['fps'])
    a = int(round(spec['t0'] * fps0)); b = len(d['R']) - 1 if spec['t1'] is None else int(round(spec['t1'] * fps0))
    R, T = d['R'][a:b + 1].astype(np.float64), d['T'][a:b + 1].astype(np.float64); J0, R0 = skels[spec['skel']]
    D = []
    for i, n in enumerate(BN):
        ms = members(n); rep = ms[1] if n.endswith('Fingers') else (B21(n) if n.endswith('Tips') else ms[0]); D.append(R[:, bones.index(rep)] @ R0[i].T)
    D = np.stack(D, 1); L = D.copy()
    for i, p in enumerate(BP):
        if p >= 0: L[:, i] = np.einsum('fji,fjk->fik', D[:, p], D[:, i])
    q = qmat(L); pp = T[:, bones.index('Bip01 Pelvis')] - J0[0]
    drift = pp[-1] - pp[0]; drift[1] = 0; F = len(q); u = np.linspace(0, 1, F)[:, None]; pp = pp - drift * u; pp[:, [0, 2]] -= pp[:, [0, 2]].mean(0)
    dur = (F - 1) / fps0; n = max(2, int(round(dur * spec['fps'])))           # n steps, frame n == frame 0 for loops
    x = np.arange(n + 1) * (F - 1) / n; i0 = np.minimum(np.floor(x).astype(int), F - 2); t = x - i0
    q = np.stack([slerp(q[i0, k], q[i0 + 1, k], t) for k in range(q.shape[1])], 1); pp = pp[i0] * (1 - t[:, None]) + pp[i0 + 1] * t[:, None]
    if spec.get('loop', True) and spec['t1'] is not None:                      # a slice out of a longer take: ease its end back into its start
        m = min(n // 3, int(spec['fps'] * 0.6)); w = np.clip((np.arange(n + 1) - (n - m)) / m, 0, 1); w = w * w * (3 - 2 * w)
        for k in range(q.shape[1]): q[:, k] = slerp(q[:, k], np.repeat(q[0, k][None], n + 1, 0), w)
        pp = pp * (1 - w[:, None]) + pp[0] * w[:, None]
    for k in range(q.shape[1]):                                                # no sign flips between neighbours
        s = np.sign((q[1:, k] * q[:-1, k]).sum(1)); s[s == 0] = 1; q[1:, k] *= np.cumprod(s)[:, None]
    return q, pp, dur, float(np.hypot(drift[0], drift[2]))


def B21(n): return 'Bip01 ' + n[0] + ' Finger21'


def quant(q):                                # drop the largest part (it follows from the others); its place goes in the lowest 2 bits
    k = np.abs(q).argmax(1); s = np.sign(q[np.arange(len(q)), k]); s[s == 0] = 1; q = q * s[:, None]
    o = np.array([[j for j in range(4) if j != i] for i in range(4)])[k]; v = np.take_along_axis(q, o, 1)
    z = np.round(v * 1.41421356 * 4095).astype(np.int32); return np.concatenate([z, k[:, None]], 1)


def pack_clip(anim, spec, BN, BP, members, skels):
    q, pp, dur, drift = local_tracks(anim, spec, BN, BP, members, skels); n = len(q) - 1; tol = spec.get('tol', 1.0); times, vals, cnt = [], [], []
    for i, nme in enumerate(BN):
        tl = next(v for k, v in TOL.items() if nme.endswith(k) and (k != 'Spine' or nme == 'Spine')) * tol; ks = keys(q[:, i], tl)
        if len(ks) == 2 and ang(q[0, i], q[-1, i]) < tl: ks = [0]
        cnt.append(len(ks)); times += list(np.diff([0] + ks)); vals.append(quant(q[ks, i]))
    v = np.concatenate(vals); P = np.round(pp * 8000).astype(np.int32)

    def zz(a): return ((a << 1) ^ (a >> 31)).astype(np.uint32)
    dv = np.diff(v[:, :3], axis=0, prepend=np.zeros((1, 3), np.int32)); z = zz(dv).T.reshape(-1); dp = zz(np.diff(P, axis=0, prepend=np.zeros((1, 3), np.int32))).T.reshape(-1); assert z.max() < 65536 and dp.max() < 65536
    tm = np.array(times); assert tm.max() < 65536
    blob = np.array(cnt, '<u2').tobytes() + (tm & 255).astype(np.uint8).tobytes() + (tm >> 8).astype(np.uint8).tobytes() + v[:, 3].astype(np.uint8).tobytes() + (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes() + (dp & 255).astype(np.uint8).tobytes() + (dp >> 8).astype(np.uint8).tobytes()
    h = dict(name=spec['name'], skel=spec['skel'], n=n, dur=round(dur, 4), keys=int(len(v)))
    if drift > 0.5 and spec['t1'] is None: h['speed'] = round(drift / dur, 3)
    for k in ('kind', 'prop', 'w'):
        if k in spec: h[k] = spec[k]
    return h, blob
