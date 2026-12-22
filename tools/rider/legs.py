"""Gives the library body a cyclist's legs: both heads of the calf with the groove between them, the narrow lower leg with its tendon, the muscles above and beside the knee.
All places are measured on the standing body: along the bone (0 at the knee, 1 at the ankle or the hip) and round it (0 = back, + = inside of the leg, 180 = front)."""
import numpy as np

KNEE, ANKLE, HIP = np.array([0.108, 0.500, 0.018]), np.array([0.116, 0.082, -0.015]), np.array([0.0925, 0.945, 0.008])
# middle of the leg's cross-section, from the ankle up (height, across, front)
MID = np.array([[0.10, .117, -.013], [0.16, .116, -.023], [0.22, .115, -.025], [0.28, .112, -.022], [0.34, .108, -.014], [0.40, .110, -.002], [0.46, .109, .011], [0.52, .102, .021], [0.61, .096, .023], [0.70, .095, .024], [0.79, .095, .026], [0.95, .095, .026]])
# name: millimetres, where along the bone, how far it reaches towards the knee and away from it, where round the leg, how wide (degrees)
CALF = dict(
    inner=(8.0, .305, .22, .145, 52, 31), inback=(3.6, .27, .17, .15, 23, 19), outer=(6.8, .245, .19, .130, -54, 29), outback=(3.2, .24, .17, .13, -23, 18), groove=(-3.2, .27, .15, .14, 1, 7.5),      # the two heads: the inner one bigger and reaching lower, both ending in a clear edge
    taper=(-4.5, .68, .17, .22, 0, 44), full=(2.0, .28, .15, .12, 0, 50), tendon1=(-4.0, .60, .13, .20, 40, 24), tendon2=(-3.8, .57, .13, .20, -40, 24), soleus1=(2.2, .48, .13, .12, 84, 20), soleus2=(2.6, .45, .13, .13, -86, 20),
    hollow=(-5.5, -.01, .07, .07, 0, 34), waist1=(-4.6, .055, .075, .065, 88, 36), waist2=(-4.0, .055, .075, .06, -88, 36),                            # behind and just below the knee
    shin=(2.4, .27, .16, .24, -148, 16), bone=(-1.2, .35, .2, .3, 140, 22), knob=(3.0, .105, .035, .06, 178, 13), pit1=(-2.4, .035, .035, .035, 146, 13), pit2=(-2.4, .035, .035, .035, -146, 13))
THIGH = dict(
    drop=(8.0, .150, .075, .13, 126, 23), sweep=(6.0, .34, .19, .26, -112, 30), front=(4.0, .50, .24, .25, 180, 24), over=(-3.0, .115, .045, .06, 180, 20), cap=(2.4, .015, .035, .035, 180, 19),
    ham1=(4.0, .42, .22, .28, 34, 22), ham2=(4.0, .42, .22, .28, -34, 22), split=(-2.0, .36, .2, .22, 0, 9), cord1=(3.0, .06, .06, .12, 42, 11), cord2=(3.0, .06, .06, .12, -44, 11))


def _bumps(table, t, a):
    d = np.zeros(len(t))
    for mm, at, near, far, ang, wide in table.values():
        r = t - at; along = np.exp(-np.abs(r / np.where(r < 0, near, far)) ** 2.3); turn = (a - ang + 180) % 360 - 180; d += mm * along * np.exp(-(turn / wide) ** 2)
    return d / 1000


# smoothing the coarse library body made it thinner (a calf lost 3 cm round): how much wider each height has to be to get back to the measured girth
WIDER = np.array([[0.10, 1.0], [0.16, 1.035], [0.22, 1.06], [0.30, 1.075], [0.38, 1.078], [0.46, 1.06], [0.52, 1.055], [0.60, 1.065], [0.70, 1.055], [0.80, 1.04], [0.92, 1.0]])
ARM = np.array([[-0.05, 1.0], [0.20, 1.03], [0.45, 1.07], [0.80, 1.06], [1.0, 1.05], [1.25, 1.075], [1.60, 1.06], [1.90, 1.0]])                          # the same for the arm: 0 shoulder, 1 elbow, 2 wrist


def fill_arms(S, arm, joints):
    """arm: how much each point belongs to an arm (0..1) -> how far to move each point, standing"""
    D = np.zeros_like(S)
    for side, sg in (('L', 1), ('R', -1)):
        u, e, w = (joints[side + n] for n in (' UpperArm', ' Forearm', ' Hand')); on = (S[:, 0] * sg > 0) & (arm > 0); P = S[on]; a, b = e - u, w - e; t = (P - u) @ a / (a @ a); f = (P - e) @ b / (b @ b); far = f > 0; k = np.where(far, 1 + f, np.minimum(t, 1.0)); foot = np.where(far[:, None], e + b * np.clip(f, 0, 1)[:, None], u + a * np.clip(t, 0, 1)[:, None])
        D[on] = (P - foot) * ((np.interp(k, ARM[:, 0], ARM[:, 1]) - 1) * arm[on])[:, None]
    return D


def raise_muscles(S, leg, amount=1.0):
    """S: standing points, leg: how much each belongs to a leg (0..1) -> how far to move each point, standing"""
    s = np.where(S[:, 0] >= 0, 1.0, -1.0); P = S * np.stack([s, np.ones_like(s), np.ones_like(s)], 1); y = P[:, 1]; c = np.stack([np.interp(y, MID[:, 0], MID[:, k]) for k in (1, 2)], 1)
    ox, oz = P[:, 0] - c[:, 0], P[:, 2] - c[:, 1]; r = np.maximum(np.hypot(ox, oz), 1e-6); a = np.degrees(np.arctan2(-ox, -oz))                                   # inside of the leg = towards the middle of the body
    t = (KNEE[1] - y) / (KNEE[1] - ANKLE[1]); u = (y - KNEE[1]) / (HIP[1] - KNEE[1]); low = np.clip((0.94 - t) / 0.10, 0, 1); high = np.clip((0.86 - u) / 0.22, 0, 1)
    d = ((_bumps(CALF, t, a) * low + _bumps(THIGH, u, a) * high) * amount + r * (np.interp(y, WIDER[:, 0], WIDER[:, 1]) - 1)) * leg
    dx = np.maximum(ox / r * d, -0.35 * np.abs(P[:, 0]))                       # where the thighs meet nothing crosses the middle
    return np.stack([dx * s, np.zeros_like(d), oz / r * d], 1)
