"""Somebody at the wheel: python3 -B driver.py <people .npz folder> <Rocketbox Avatars folder> <work folder>   -> driver_m.npz, driver_f.npz for build_cars.py
   A library person (Microsoft Rocketbox, MIT licence; see tools/people) is sat down with both hands on the wheel; only what shows through a car window is kept. Origin: the hips."""
import os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(1, os.path.join(HERE, '..', 'people'))
import build_pack as bp
from cast import CAST
from gather import SOLID
CLOTH = 14
WRIST = np.array([0.175, 0.315, 0.395])                # from the hips to the left wrist; the middle of the wheel is at (0, 0.30, 0.48)


def rx(d): c, s = np.cos(np.radians(d)), np.sin(np.radians(d)); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def around(axis, d): a = np.asarray(axis, float); a = a / np.linalg.norm(a); c, s = np.cos(np.radians(d)), np.sin(np.radians(d)); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + s * K + (1 - c) * K @ K
def turn(a, b): a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); s = np.linalg.norm(v); return np.eye(3) if s < 1e-6 else around(v, np.degrees(np.arctan2(s, a @ b)))


def sit(J):                                            # every bone's turn (game axes, whole) and new place
    at = {n: i for i, n in enumerate(bp.BN)}; R = [None] * len(bp.BN); X = [None] * len(bp.BN); mid = (J[at['L Thigh']] + J[at['R Thigh']]) / 2
    world = {'Pelvis': rx(-22), 'Spine': rx(-21), 'Spine1': rx(-16), 'Spine2': rx(-10), 'Neck': rx(3), 'Head': rx(1), 'L Thigh': around([0, 1, 0], 7) @ rx(-80), 'R Thigh': around([0, 1, 0], -7) @ rx(-80), 'L Calf': rx(-28), 'R Calf': rx(-28), 'L Foot': rx(-30), 'R Foot': rx(-30)}
    for i, n in enumerate(bp.BN):
        p = bp.BP[i]; X[i] = J[i] - mid if p < 0 else X[p] + R[p] @ (J[i] - J[p]); R[i] = world.get(n, R[p] if p >= 0 else np.eye(3))
        if n[2:] == 'Clavicle': R[i] = around([0, 1, 0], -14 if n[0] == 'L' else 14) @ R[p]
        if n[2:] == 'UpperArm':
            sg = 1 if n[0] == 'L' else -1; e, h = at[n[0] + ' Forearm'], at[n[0] + ' Hand']; a, b = np.linalg.norm(J[e] - J[i]), np.linalg.norm(J[h] - J[e]); T = WRIST * [sg, 1, 1]; v = T - X[i]; L = min(np.linalg.norm(v), (a + b) * 0.985); v = v / np.linalg.norm(v); c = (a * a + L * L - b * b) / (2 * a * L); out = np.array([0.55 * sg, -1.0, -0.15]); out -= v * (out @ v); out /= np.linalg.norm(out); E = X[i] + v * a * c + out * a * np.sqrt(max(0, 1 - c * c)); R[i] = turn(J[e] - J[i], E - X[i]); fore = turn(J[h] - J[e], X[i] + v * L - E)
        if n[2:] == 'Forearm': R[i] = around(X[i] * 0 + (fore @ (J[at[n[0] + ' Hand']] - J[i])), 35 * (1 if n[0] == 'L' else -1)) @ fore
        side = 1 if n[0] == 'L' else -1; across = R[p] @ np.array([0.0, 0.0, 1.0]) if p >= 0 else None
        if n[2:] == 'Hand': R[i] = R[p]
        if n[2:] in ('Fingers', 'Tips'): R[i] = around(across, -side * (62 if n[2:] == 'Fingers' else 58)) @ R[p]
    return np.array(R), np.array(X)


def lin(c): c = c / 255.0; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def person(npz, avatars, cid):
    c = next(c for c in CAST if c[0] == cid); a = type('A', (), {})(); a.npz = npz; p = bp.load_person(a, c); J, _ = bp.skeleton(p['d']); R, X = sit(J); at = {n: i for i, n in enumerate(bp.BN)}
    P, W, I = p['P'], p['W'], p['idx']; Q = np.einsum('vb,vbk->vk', W, np.einsum('bij,vbj->vbi', R, P[:, None] - J[None]) + X[None]); big = W.argmax(1); cls = np.array(bp.BN)[big]; T = Q[I]; keep = np.isin(cls, ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [s + b for s in 'LR' for b in (' Clavicle', ' UpperArm', ' Forearm', ' Hand', ' Fingers', ' Tips', ' Thumb', ' Thigh')])[I].all(1) & (T[..., 1].max(1) > -0.10) & (T[..., 2].mean(1) < 0.42 + 0.3 * (T[..., 1].mean(1) > 0.15))
    col = np.zeros((len(I), 3, 3))
    for m, key in enumerate(p['mats']):
        f = p['bp_tmat'] == m if 'bp_tmat' in p else p['tmat'] == m; t = bp.find_tex(avatars, p['grp'], p['name'], key + '_color')
        if t is None: keep &= ~f; continue
        im = Image.open(t); S = 256; A = np.asarray(im.convert('RGBA').resize((S, S), Image.BOX)).astype(float); uv = p['UV'][I[f]]; u, v = np.clip((uv[..., 0] % 1 * S).astype(int), 0, S - 1), np.clip(((1 - uv[..., 1]) % 1 * S).astype(int), 0, S - 1); col[f] = lin(A[v, u, :3])
    skin = np.median(col[(np.isin(cls, ['L Hand', 'R Hand'])[I]).all(1)].reshape(-1, 3), 0); feel = lambda x: np.sqrt(np.clip(x, 0, 1)); mean = col.mean(1); torso = np.isin(cls, ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'L Clavicle', 'R Clavicle', 'L UpperArm', 'R UpperArm', 'L Forearm', 'R Forearm'])[I].sum(1) >= 2
    hue = lambda x: x / np.maximum(x.sum(-1, keepdims=True), 1e-3); bare = (np.linalg.norm(hue(mean) - hue(skin), axis=1) < 0.05) & (mean.mean(1) > skin.mean() * 0.4); body = p['tmat'] == p['mats'].index('body'); shirt = torso & ~bare & body & keep; col[shirt] = np.clip(0.55 * col[shirt].mean(2, keepdims=True) / max(col[shirt].mean(), 1e-3), 0.25, 0.8)
    stray = (col.mean(1)[:, 0] > 2.6 * np.maximum(col.mean(1)[:, 1], 0.02)) & (T[..., 1].mean(1) < 0.30); col[stray] = (0.05, 0.07, 0.10); tie = p['hair'] & (col.mean(1)[:, 0] > 2.6 * np.maximum(col.mean(1)[:, 1], 0.02)); col[tie] = (0.02, 0.018, 0.016)
    G = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); vn = np.zeros_like(Q); [np.add.at(vn, I[:, k], G) for k in range(3)]; vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12); print(cid, 'triangles', keep.sum(), 'skin', np.round(skin, 2), 'shirt', int(shirt.sum()), 'top of the head', round(float(T[keep][..., 1].max()), 3), 'at z', round(float(T[keep][T[keep][..., 1].max(1).argmax()][..., 2].mean()), 3), 'back z', round(float(T[keep][..., 2].min()), 3), 'wrists', np.round(X[at['L Hand']], 3), np.round(X[at['R Hand']], 3))
    return dict(P=T[keep], N=vn[I][keep], col=col[keep], kind=np.where(shirt, CLOTH, SOLID)[keep])


if __name__ == '__main__':
    npz, avatars, work = sys.argv[1:4]
    for k, cid in (('m', 'm12'), ('f', 'f01')): d = person(npz, avatars, cid); np.savez(f'{work}/driver_{k}.npz', **{a: b.astype(np.float32) if b.dtype != int else b for a, b in d.items()})
