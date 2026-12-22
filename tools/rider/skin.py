"""Ties the finished figure to the game's 19 bones and moves it, the way the game's graphics card will."""
import numpy as np
import rig

BONES = ('SPINE', 'CHEST', 'HEAD', 'UAR', 'UAL', 'FAR', 'FAL', 'HANDR', 'HANDL', 'THR', 'THL', 'SHR', 'SHL', 'SHOER', 'SHOEL', 'PEDALR', 'PEDALL', 'CRANKR', 'CRANKL')      # the order used in src/ride/rider.js


def weights(W, bones):
    """library weights (n, library bones) -> (n, 19)"""
    o = np.zeros((len(W), len(BONES))); b = [n.replace('Bip01 ', '') for n in bones]; head = False
    for i, n in enumerate(b):
        if n == 'Head': head = True
        if n == 'L Clavicle': head = False
        s = n[0] if n[:2] in ('L ', 'R ') else ''; k = n[2:] if s else n; to = dict(Pelvis='SPINE', Spine='SPINE', Spine2='CHEST', Clavicle='CHEST', UpperArm='UA' + s, Forearm='FA' + s, Hand='HAND' + s, Thigh='TH' + s, Calf='SH' + s, Foot='SHOE' + s, Toe0='SHOE' + s).get(k)
        if head: to = 'HEAD'
        elif k.startswith('Finger'): to = 'HAND' + s
        if to: o[:, BONES.index(to)] += W[:, i]
        elif k == 'Spine1': o[:, 0] += W[:, i] * 0.5; o[:, 1] += W[:, i] * 0.5
        elif k == 'Neck': o[:, 1] += W[:, i] * 0.5; o[:, 2] += W[:, i] * 0.5
        elif W[:, i].max() > 0.01: print('bone without a place:', n)
    return o / np.maximum(o.sum(1, keepdims=True), 1e-9)


def mats(phase, g=None): w = rig.solve(phase) if g is None else rig.solve(phase, g); return np.array([w[b] for b in BONES])


def move(P, N, W, phase, bind=(np.pi / 2, np.pi / 2), g=None):      # ordinary skinning
    M = mats(phase, g) @ np.linalg.inv(mats(bind)); T = np.einsum('nb,bij->nij', W, M); return np.einsum('nij,nj->ni', T[:, :3, :3], P) + T[:, :3, 3], (lambda q: q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9))(np.einsum('nij,nj->ni', T[:, :3, :3], N))
