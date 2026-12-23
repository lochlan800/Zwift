"""The rider's pose solver, the same sums as src/ride/rider.js, so the body can be shaped in exactly the position the game uses at rest.
   The pedal turn here is only for checking the body in other positions: the ride's own movement (hips, knees, feet) is in src/ride/pedalling.js and rider.js."""
import json, os
import numpy as np

RIG = json.load(open(os.environ.get('RIG_JSON') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/ride/rig.json')))


def rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def mat(R, p): m = np.eye(4); m[:3, :3] = R; m[:3, 3] = p; return m
def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)


def aim(a, b):                              # limb frame: +y along the bone, +x towards the rider's right, +z to the front
    y = unit(np.subtract(b, a)); n = np.array([-1.0, 0, 0]); x = unit(n - y * n.dot(y)); return mat(np.stack([x, y, np.cross(x, y)], 1), a)


def ik(a, c, l1, l2, bend):
    t = np.subtract(c, a); d = np.linalg.norm(t); dd = min(d, l1 + l2 - 1e-3); t = t / d; x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd); h = np.sqrt(max(0, l1 * l1 - x * x))
    b = unit(np.asarray(bend) - t * np.dot(bend, t)); return np.asarray(a) + t * x + b * h


def ankling(a): m, k, at = RIG['foot']; return m + k * np.cos(a - at)          # how far the toes point down: most as the foot comes up behind, least as it pushes down in front


KNEE = unit([0, 0.3, 1])


def solve(phase=(np.pi / 2, np.pi / 2), g=RIG):
    """-> bone matrices by name; phase: crank angle seen by the right and the left leg (0 = that pedal at the top)"""
    W = {}; W['SPINE'] = mat(rx(g['phi']), g['hip']); W['CHEST'] = W['SPINE'] @ mat(rx(g['round']), [0, g['chestY'], 0])
    W['HEAD'] = W['CHEST'] @ mat(rx(g['headPitch'] - g['phi'] - g['round']), g['head'])
    for s, k in ((-1, 'R'), (1, 'L')):
        a = phase[0 if s < 0 else 1]; hip = (W['SPINE'] @ [s * g['hipX'], 0, 0, 1])[:3]; q = rx(ankling(a))
        ped = np.array([s * g['stance'], g['bb'][1] + np.cos(a) * g['crank'], g['bb'][2] + np.sin(a) * g['crank']]); shoe = ped + q @ [0, g['cleat'], 0]; ank = shoe + q @ g['ankle']
        knee = ik(hip, ank, g['thigh'], g['shin'], KNEE); W['TH' + k] = aim(hip, knee); W['SH' + k] = aim(knee, ank); W['SHOE' + k] = mat(q, shoe); W['PEDAL' + k] = mat(q, ped); W['CRANK' + k] = aim([s * g['axle'], g['bb'][1], g['bb'][2]], [s * g['axle'], ped[1], ped[2]])
        sh = (W['CHEST'] @ [s * g['shoulder'][0], g['shoulder'][1], g['shoulder'][2], 1])[:3]; w = np.array([s * g['wrist'][0], g['wrist'][1], g['wrist'][2]]); b = unit([s * g['armBend'][0], g['armBend'][1], g['armBend'][2]])
        el = ik(sh, w, g['upper'], g['fore'], b); W['UA' + k] = aim(sh, el); W['FA' + k] = aim(el, w); e = g['grip']; W['HAND' + k] = mat(ry(s * e[1]) @ rx(e[0]) @ rz(s * e[2]), w)
    return W


if __name__ == '__main__':
    W = solve(); np.set_printoptions(precision=3, suppress=True)
    for k in W: print(k.ljust(6), W[k][:3, 3])
    for nm, a in (('top', 0), ('front', np.pi / 2), ('bottom', np.pi), ('back', -np.pi / 2)):
        w = solve((a, a)); u, v = w['THL'][:3, 1], w['SHL'][:3, 1]; print(nm.ljust(7), 'knee bend %.0f' % np.degrees(np.arccos(u @ v)), 'thigh below level %.0f' % np.degrees(np.arcsin(-u[1])), 'reach %.3f' % np.linalg.norm(w['SHOEL'][:3, 3] - w['THL'][:3, 3]))
    u, v = W['UAL'][:3, 1], W['FAL'][:3, 1]; print('elbow bend %.0f' % np.degrees(np.arccos(u @ v)))
