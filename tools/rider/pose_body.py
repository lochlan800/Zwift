"""Folds the standing library body into the riding position of rig.py. -> dict of welded positions, faces, picture coordinates, weights for the game's bones."""
import numpy as np
from rig import RIG, solve, unit, rx, ry, rz

B = 'Bip01 '


def quat(R):
    t = np.trace(R)
    if t > 0: s = np.sqrt(t + 1) * 2; return np.array([s / 4, (R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s])
    i = int(np.argmax(np.diag(R))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-12, 1 + R[i, i] - R[j, j] - R[k, k])) * 2; q = np.zeros(4); q[0] = (R[k, j] - R[j, k]) / s; q[i + 1] = s / 4; q[j + 1] = (R[j, i] + R[i, j]) / s; q[k + 1] = (R[k, i] + R[i, k]) / s; return q


def qmul(a, b): aw, ax, ay, az = np.moveaxis(a, -1, 0); bw, bx, by, bz = np.moveaxis(b, -1, 0); return np.stack([aw * bw - ax * bx - ay * by - az * bz, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw], -1)


def frame(u, n):                            # from a direction along the bone and a hinge direction
    u = unit(u); n = unit(np.asarray(n) - u * np.dot(n, u)); return np.stack([u, n, np.cross(u, n)], 1)


def dqs(P, W, R, T):
    """dual quaternion skinning: keeps the volume of bent joints. R, T: per bone, x -> R x + T"""
    Q = np.array([quat(r) for r in R]); D = 0.5 * qmul(np.concatenate([np.zeros((len(T), 1)), T], 1), Q)
    main = W.argmax(1); sg = np.sign((Q[None] * Q[main][:, None]).sum(-1)); sg[sg == 0] = 1; w = W * sg; q = w @ Q; d = w @ D; l = np.linalg.norm(q, axis=1, keepdims=True); q /= l; d /= l
    v, s = q[:, 1:], q[:, :1]; dv, ds = d[:, 1:], d[:, :1]; X = P + 2 * np.cross(v, np.cross(v, P) + s * P); return X + 2 * (s * dv - ds * v + np.cross(v, dv)), q


def rotq(q, v): u, s = q[:, 1:], q[:, :1]; return v + 2 * np.cross(u, np.cross(u, v) + s * v)


def adjacency(F, n):
    from scipy.sparse import coo_matrix, diags
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1; return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def load(f):
    d = np.load(f); bones = [str(x) for x in d['bones']]; P = d['P'].astype(float); W = d['W'].astype(float); sn = [str(s) for s in d['shape_names']]
    return dict(P=P, W=W, F=d['tri'].astype(np.int64), UV=d['tuv'].astype(float), mat=d['tmat'], bones=bones, par=list(d['par']), J=d['head'].astype(float), shapes=dict(zip(sn, d['shapes'].astype(float))), TN=d['tn'].astype(float))


# the left hand on its brake hood (the right one mirrors it): direction of the palm's bones, of the knuckles (little finger -> index), and how far each joint bends (degrees)
HAND = dict(along=(0.02, -0.50, 0.86), knuckles=(-0.45, 0.77, 0.45), curl=((30, 42, 22), (42, 52, 28), (50, 58, 32), (54, 60, 34)), thumb=(16, 14, 22), thumbAxis=(0.75, 0.35, 0.5))


def pose(b, face=(('AU_25_LipsPart', 0.55), ('AK_25_JawOpen', 0.10), ('AU_44_Squint', 0.4)), log=print):
    bi = {n: i for i, n in enumerate(b['bones'])}; J = b['J']; j = lambda n: J[bi[B + n]].copy(); G = solve(); P0 = b['P'] + sum(w * b['shapes'][k] for k, w in face if k in b['shapes'])
    n = len(b['bones']); R = np.tile(np.eye(3), (n, 1, 1)); C = np.zeros((n, 3)); D = np.zeros((n, 3)); done = set()          # bone: x -> R (x - C) + D

    def put(name, r, c, d): i = bi[B + name]; R[i], C[i], D[i] = r, c, d; done.add(i)
    def at(name, x): i = bi[B + name]; return R[i] @ (np.asarray(x) - C[i]) + D[i]
    hip0 = np.array([0, 0.945, 0.008]); hip = np.array(RIG['hip'])
    # --- pelvis and back: rounded a little more at every joint
    lean = np.radians(RIG['lean']); put('Pelvis', rx(lean[0]), hip0, hip)
    for nm, up, a in (('Spine', 'Pelvis', lean[1]), ('Spine1', 'Spine', lean[2]), ('Spine2', 'Spine1', lean[3])): put(nm, rx(a), j(nm), at(up, j(nm)))
    put('Neck', rx(np.radians(RIG['neck'])), j('Neck'), at('Spine2', j('Neck'))); put('Head', rx(RIG['headPitch']), j('Head'), at('Neck', j('Head')))
    head = bi[B + 'Head']; info = dict(headJ=D[head].copy(), chest=at('Spine2', j('Spine2')))
    for s, S in ((1, 'L'), (-1, 'R')):
        # --- shoulders come forward and a little up when the arms reach out
        c0 = j(S + ' Clavicle'); rc = rx(lean[3]) @ ry(-s * np.radians(RIG['collar'][0])) @ rz(s * np.radians(RIG['collar'][1])); put(S + ' Clavicle', rc, c0, at('Spine2', c0)); sh = at(S + ' Clavicle', j(S + ' UpperArm')); info['sh' + S] = sh
        # --- arm: same bend plane as the solver
        u0, e0, w0 = j(S + ' UpperArm'), j(S + ' Forearm'), j(S + ' Hand'); lu, lf = np.linalg.norm(e0 - u0), np.linalg.norm(w0 - e0); wr = G['HAND' + S][:3, 3]
        from rig import ik; bd = unit([s * RIG['armBend'][0], RIG['armBend'][1], RIG['armBend'][2]]); el = ik(sh, wr, lu, lf, bd); info['el' + S] = el; info['wr' + S] = wr
        h0 = np.cross(e0 - u0, w0 - e0); h1 = np.cross(el - sh, wr - el); put(S + ' UpperArm', frame(el - sh, h1) @ frame(e0 - u0, h0).T, u0, sh); fr = frame(wr - el, h1) @ frame(w0 - e0, h0).T; put(S + ' Forearm', fr, e0, el)
        # --- hand on the hood: knuckles up and out, palm down and in
        k1, k2, k4 = j(S + ' Finger1'), j(S + ' Finger2'), j(S + ' Finger4'); f0 = unit(k2 - w0); side0 = unit(k1 - k4); H = G['HAND' + S][:3, :3]; info['H' + S] = H
        f1, side1 = (unit(np.array(v) * [s, 1, 1]) for v in (HAND['along'], HAND['knuckles'])); hr = frame(f1, side1) @ frame(f0, side0).T; put(S + ' Hand', hr, w0, wr)
        info['twist' + S] = (fr, hr, e0, w0)
        # fingers curl about the knuckle line; the thumb goes round the inside
        for f, ang in enumerate(HAND['curl'], 1):
            up, tot = S + ' Hand', 0
            for q, a in enumerate(ang):
                nm = S + ' Finger%d%s' % (f, '' if q == 0 else str(q)); ax = unit(side0 - f0 * f0.dot(side0)); tot += np.radians(a) * -s; K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); r = np.eye(3) + np.sin(tot) * K + (1 - np.cos(tot)) * K @ K
                put(nm, hr @ r, j(nm), at(up, j(nm))); up = nm
        pn = unit(np.cross(side0, f0)) * s                                    # out of the back of the hand
        up, tot = S + ' Hand', 0
        for q, a in enumerate(HAND['thumb']):
            nm = S + ' Finger0%s' % ('' if q == 0 else str(q)); ax = unit(HAND['thumbAxis'][0] * f0 + HAND['thumbAxis'][1] * side0 + HAND['thumbAxis'][2] * pn); tot += np.radians(a) * s; K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); r = np.eye(3) + np.sin(tot) * K + (1 - np.cos(tot)) * K @ K
            put(nm, hr @ r, j(nm), at(up, j(nm))); up = nm
        # --- leg
        h, k, a = np.array([s * RIG['hipX'], 0.945, 0.008]), np.array([s * 0.108, 0.500, 0.018]), np.array([s * 0.116, 0.082, -0.015]); hp, kn, an = G['TH' + S][:3, 3], G['SH' + S][:3, 3], (G['SHOE' + S] @ np.append(RIG['ankle'], 1))[:3]
        ax = np.array([1.0, 0, 0]); put(S + ' Thigh', frame(kn - hp, ax) @ frame(k - h, ax).T, h, hp); put(S + ' Calf', frame(an - kn, ax) @ frame(a - k, ax).T, k, kn); put(S + ' Foot', G['SHOE' + S][:3, :3] @ ry(-s * np.radians(9)), a, an)
        put(S + ' Toe0', R[bi[B + S + ' Foot']], j(S + ' Toe0'), at(S + ' Foot', j(S + ' Toe0')))
    for i in range(n):                                                         # face bones ride on the head
        if i not in done: p = b['par'][i]; R[i], C[i], D[i] = R[p], C[p], D[p]
    # the thighs' pivot is higher than the library's: hand part of the pelvis area over to them, smoothly
    W = b['W'].copy(); W /= W.sum(1, keepdims=True)
    A = adjacency(b['F'], len(P0)); hipz = (P0[:, 1] > 0.70) & (P0[:, 1] < 1.10) & (np.abs(P0[:, 0]) < 0.3)
    arm = np.zeros(len(P0), bool)
    for S in 'LR': arm |= W[:, [bi[B + S + ' Hand'], bi[B + S + ' Forearm']]].sum(1) > 0.3
    hipz &= ~arm; near = np.clip(A @ (A @ hipz.astype(float)), 0, 1)
    for _ in range(4): W = W * (1 - 0.5 * near[:, None]) + (A @ W) * 0.5 * near[:, None]
    # an even curve along the back instead of a bend at every joint
    back = (np.clip((P0[:, 1] - 0.93) / 0.05, 0, 1) * np.clip((1.50 - P0[:, 1]) / 0.05, 0, 1) * ~arm * (W[:, [bi[B + S + ' UpperArm'] for S in 'LR']].sum(1) < 0.25))[:, None]
    for _ in range(14): W = W * (1 - 0.5 * back) + (A @ W) * 0.5 * back
    X, q = dqs(P0, W, R, np.stack([D[i] - R[i] @ C[i] for i in range(n)]))
    # the forearm turns gradually from the elbow to the wrist
    for S in 'LR':
        fr, hr, e0, w0 = info['twist' + S]; ax = unit(w0 - e0); d = quat(fr.T @ hr); tw = 2 * np.arctan2(np.dot(d[1:], ax), d[0]); tw = (tw + np.pi) % (2 * np.pi) - np.pi; info['tw' + S] = tw
        wf = W[:, bi[B + S + ' Forearm']]; t = np.clip(((P0 - e0) @ ax) / np.linalg.norm(w0 - e0), 0, 1); a = tw * t * t * (3 - 2 * t) * wf; el, wr = info['el' + S], G['HAND' + S][:3, 3]; v = unit(wr - el); x = X - el; ca, sa = np.cos(a)[:, None], np.sin(a)[:, None]
        X = el + x * ca + np.cross(np.tile(v, (len(x), 1)), x) * sa + v * (x @ v)[:, None] * (1 - ca)
    # delta mush: smooth the folded shape, then put the small bumps of the standing body back
    def smooth(Y, k, l=0.5):
        for _ in range(k): Y = Y * (1 - l) + (A @ Y) * l
        return Y
    k = 8; s0, s1 = smooth(P0, k), smooth(X, k); dl = rotq(q, P0 - s0); joint = np.zeros(len(P0))
    lim = [bi[B + S + x] for S in 'LR' for x in (' Thigh', ' Calf', ' UpperArm', ' Forearm', ' Clavicle')]; w1 = W.max(1); joint = np.clip((1 - w1) * 2.4, 0, 1) * (1 - (W[:, [i for i, nn in enumerate(b['bones']) if 'Finger' in nn or 'Toe' in nn or i > head and i < bi[B + 'L Clavicle']]].sum(1) > 0.05)); joint = np.clip(A @ joint, 0, 1); joint[W[:, head] > 0.6] = 0
    X = X * (1 - joint[:, None]) + (s1 + dl) * joint[:, None]; info.update(q=q, W=W, R=R, C=C, D=D, A=A, P0=P0, G=G); return X, info
