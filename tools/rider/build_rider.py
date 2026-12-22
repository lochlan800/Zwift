"""Builds the rider: a real body folded into the riding position, dressed by a cloth simulation, painted, and packed for the game.
   python build_rider.py <work dir> <textures dir> [stage ...]      stages: body cloth hard layout paint pack   (each one keeps its result in the work dir)"""
import os, sys, time
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import atlas, cloth as cl, design, kit, legs, paint as pt, parts, pose_body as pb, ras, rig
from kit import smooth
from rig import unit

T0 = time.time()
SHOE, HEADPX = 0.060, 760                                     # below this height the foot is inside the shoe; size of the library's head picture in ours
def say(*a): print('%5.1f s ' % (time.time() - T0), *a, flush=True)
def f32(d): return {k: (v.astype(np.float32) if v.dtype == float else v) for k, v in d.items()}


def body(w):
    b = pb.load(w + '/Sports_Male_01.npz'); X, I = pb.pose(b); F, UV, mat = b['F'], b['UV'], b['mat']; st = np.clip(I['W'][:, 5:34].sum(1), 0, 1)              # the head keeps its shape
    V = dict(X=X, S=I['P0'], W=I['W'], N0=cl.normals(X, F), st=st, Q=I['q'])
    for _ in range(3): F, UV, V, st = cl.subdivide(F, UV, V, st); mat = np.tile(mat, 4)
    J = {n[6:]: b['J'][i] for i, n in enumerate(b['bones'])}; pl = kit.Places(J); g = kit.groups(V['W'], b['bones']); q = V.pop('Q'); q /= np.linalg.norm(q, axis=1, keepdims=True)
    lg, ar = np.clip(g['legL'] + g['legR'], 0, 1), np.clip(g['armL'] + g['armR'], 0, 1); bent = {s + n: I[k + s] for s in 'LR' for n, k in ((' UpperArm', 'sh'), (' Forearm', 'el'), (' Hand', 'wr'))}
    d = legs.raise_muscles(V['S'], lg); V['X'] = V['X'] + pb.rotq(q, d) + legs.fill_arms(V['X'], ar, bent); V['S'] = V['S'] + d + legs.fill_arms(V['S'], ar, J)
    for ln in ('leg', 'short', 'sleeve', 'side', 'raglan'): c = pl.seams(V['S'], cl.normals(V['S'], F), kit.groups(V['W'], b['bones']))[ln]; UV, V, _ = cl.snap(F, UV, V, c)       # seams first: the hems have the last word
    for ln in ('sleeve', 'hem', 'collar', 'bib', 'sock', 'glove'): c = pl.cuts(V['S'], kit.groups(V['W'], b['bones']))[ln]; UV, V, _ = cl.snap(F, UV, V, c)
    hb = b['bones'].index('Bip01 Head'); np.savez(w + '/fine.npz', F=F, UV=UV, mat=mat, headR=I['R'][hb], headT=I['D'][hb] - I['R'][hb] @ I['C'][hb], **f32(V)); say('body', len(F), 'triangles')


def cloth(w):
    b = pb.load(w + '/Sports_Male_01.npz'); d = np.load(w + '/fine.npz'); F = d['F']; X, S, W = (d[k].astype(float) for k in 'XSW'); J = {n[6:]: b['J'][i] for i, n in enumerate(b['bones'])}
    L, C, E = kit.dress(X, S, F, W, b['bones'], J, log=say); G = E['groups']; Ns = cl.normals(S, F); pl = kit.Places(J); hh, ht, hup = np.zeros(len(S)), np.zeros(len(S)), np.zeros(len(S))
    for k, s in (('L', 1), ('R', -1)):
        m = G['hand' + k] > 0.02; h, t = pl.hand(S, k); w0, k1, k2, k4 = (J[k + n] for n in (' Hand', ' Finger1', ' Finger2', ' Finger4')); f0 = unit(k2 - w0); pn = unit(np.cross(unit(k1 - k4), f0)) * s; hh[m], ht[m], hup[m] = h[m], t[m], (Ns @ pn)[m]
    fine = G['head'] + 0.8 * (G['handL'] + G['handR']); o = dict(P=[], N=[], R=[], F=[], src=[], fid=[], layer=[]); at = 0
    for i, (nm, pos, fm) in enumerate(L):
        q = np.flatnonzero(fm); k, f = np.unique(F[q], return_inverse=True); f = f.reshape(-1, 3); N = cl.normals(pos[k], f)
        if nm == 'skin': st = d['st'][k].astype(float)[:, None]; N = N * (1 - st) + d['N0'][k] * st; N /= np.linalg.norm(N, axis=1, keepdims=True)
        near = np.clip(fine[k], 0, 1)[:, None]; Rf = parts.unit_rows(parts.smoothed(pos[k], f, N, 0.018) * (1 - near) + parts.smoothed(pos[k], f, N, 0.006) * near)
        for a, v in (('P', pos[k]), ('N', N), ('R', Rf), ('F', f + at), ('src', k), ('fid', q), ('layer', np.full(len(q), i))): o[a].append(v)
        at += len(k); say(nm, len(q), 'triangles')
    np.savez(w + '/dressed.npz', **f32({k: np.concatenate(v) for k, v in o.items()}), layers=[l[0] for l in L], Ns=Ns.astype(np.float32), **f32(dict(hh=hh, ht=ht, hup=hup, arm=G['armL'] + G['armR'], torso=E['torso'], back=E['back'], cover=E['cover'], **{'c_' + k: v for k, v in C.items()}))); say('dressed')


VF = ('Ns', 'hh', 'ht', 'hup', 'arm', 'torso', 'back', 'cover')
def fields(w):                                    # the dressed figure with everything known about each of its points
    f, d = np.load(w + '/fine.npz'), np.load(w + '/dressed.npz'); s = d['src']; v = {k: d[k][s] for k in VF}; v.update({k[2:]: d[k][s] for k in d.files if k.startswith('c_')}); v['S'] = f['S'][s]; return dict(P=d['P'].astype(float), N=d['N'], R=d['R'], F=d['F'], layer=d['layer'], names=[str(n) for n in d['layers']], UV=f['UV'][d['fid']], mat=f['mat'][d['fid']], src=s, W=f['W']), v


def hard(w):
    f, d = np.load(w + '/fine.npz'), np.load(w + '/dressed.npz'); S = f['S'].astype(float); Ns = d['Ns'].astype(float); b = pb.load(w + '/Sports_Male_01.npz')['bones']; W = f['W']; hd = W[:, b.index('Bip01 Head'):b.index('Bip01 L Clavicle')].sum(1) > 0.5; hd |= (S[:, 1] > 1.45) & (np.abs(S[:, 0]) < 0.16); G = rig.solve()
    M = np.linalg.inv(G['SHOEL']); F = d['F'][d['layer'] == list(d['layers']).index('sock')]; F = F[(S[d['src'][F]][:, :, 0] > 0).all(1)]; k, F = np.unique(F, return_inverse=True); F = F.reshape(-1, 3); V = d['P'][k].astype(float) @ M[:3, :3].T + M[:3, 3]; N = cl.normals(V, F); low = V[:, 1] < 0.13
    m = W[:, [i for i, n in enumerate(b) if n in ('Bip01 L Hand', 'Bip01 L Forearm') or 'L Finger' in n]].sum(1) > 0.5; ly = [list(d['layers']).index(n) for n in ('skin', 'glove')]; hf = d['F'][np.isin(d['layer'], ly)]; hf = hf[m[d['src'][hf]].all(1)]; hk = np.unique(hf)
    o = parts.build(S, Ns, hd, V[low], N[low], (f['headR'], f['headT']), G, rig.RIG['crank'], (d['P'][hk].astype(float), d['N'][hk].astype(float))); np.savez(w + '/parts.npz', **f32(o)); say('hard parts', len(o['F']), 'triangles')


def flat(P, S, Ns, F):
    """straight measures on the folded trunk: across (as read from outside) and along the middle line, plus where three standing heights end up"""
    from scipy.spatial import cKDTree
    u, v = np.zeros(len(P)), np.zeros(len(P)); at = {}
    for back in (True, False):
        m = (Ns[:, 2] < 0) == back; q = m & (np.abs(S[:, 0]) < 0.012) & (S[:, 1] > 0.93) & (S[:, 1] < 1.50); o = np.argsort(S[q, 1]); y = np.linspace(0.94, 1.49, 111); L = np.stack([np.convolve(np.pad(np.interp(y, S[q, 1][o], P[q, k][o]), 6, mode='edge'), np.ones(13) / 13, 'valid') for k in (1, 2)], 1)
        a = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]); fine = np.linspace(0, len(L) - 1, 2200); Lf = np.stack([np.interp(fine, np.arange(len(L)), L[:, k]) for k in (0, 1)], 1); af = np.interp(fine, np.arange(len(L)), a); _, i = cKDTree(Lf).query(P[m][:, 1:3]); v[m] = af[i]; u[m] = -P[m, 0] if back else P[m, 0]
        for nm, h, b in (('v352', 1.352, True), ('v322', 1.318, False), ('v030', 1.030, True)):
            if b == back: at[nm] = float(np.interp(h, y, a))
    return u, v, at


DENSITY = dict(back=1.12, front=1.0, sleeveL=0.92, sleeveR=0.92, shortL=0.98, shortR=0.98, legL=0.86, legR=0.86, armL=0.92, armR=0.92, gloveL=1.1, gloveR=1.1, sockL=0.8, sockR=0.8)       # pixels per millimetre before fitting


HARD = ('helmet', 'shoe outside', 'shoe inside')


def layout(w):
    """the flat pattern: every panel flattened and packed into the picture"""
    b = pb.load(w + '/Sports_Male_01.npz'); g, v = fields(w); F, UV, mat, P = g['F'], g['UV'].astype(float), g['mat'], g['P']; S, Ns = v['S'].astype(float), v['Ns'].astype(float); J = {n[6:]: b['J'][i] for i, n in enumerate(b['bones'])}
    lab, names, u, fe, pair, joined = atlas.labels(S, Ns, v, g['layer'], g['names'], F, mat, UV); hide = np.array([names[i][:4] == 'sock' for i in lab]) & (S[F][:, :, 1].max(1) < SHOE); joined &= ~(hide[np.maximum(pair[:, 0], 0)] | hide[np.maximum(pair[:, 1], 0)]); T, n = atlas.corners(F, fe, u, pair, joined, len(S)); pu, pv, _ = flat(P, S, Ns, F); shapes, sel, tag = [], [], []; bits = atlas.islands(T, n)
    for i, nm in enumerate(names):
        own = np.flatnonzero((lab == i) & ~hide); ids, c = np.unique(bits[own], return_counts=True); ids = ids[np.argsort(-c)]; sets = [[ids[0]], list(ids[1:])] if nm == 'head' else [[k] for k in ids]
        for st in sets:
            q = own[np.isin(bits[own], st)]
            if len(q) < 12: hide[q] = True; continue
            t = T[q]; f3 = F[q]; k, tt = np.unique(t, return_inverse=True); tt = tt.reshape(-1, 3); at = np.zeros(len(k), int); at[tt.ravel()] = f3.ravel(); s = 1 if nm.endswith('L') else -1; side = nm[-1]; lib = np.zeros((len(k), 2)); lib[tt.ravel()] = UV[q].reshape(-1, 2)
            if nm == 'head': U = lib * HEADPX / 1000
            else:
                if nm in ('back', 'front'): U = np.stack([pu[at], pv[at]], 1)
                elif nm[:3] == 'sle': U = atlas.unroll(S[at], J[side + ' UpperArm'], J[side + ' Forearm'], np.array([0, 1.0, 0.1]), 0.055)
                elif nm[:3] == 'sho': U = atlas.unroll(S[at], np.array([s * 0.088, 0.9, -0.010]), np.array([s * 0.108, 0.5, -0.010]), np.array([s * 1.0, 0, 0]), 0.085)
                elif nm[:3] in ('leg', 'soc'): U = atlas.unroll(S[at], np.array([s * 0.108, 0.5, -0.022]), np.array([s * 0.116, 0.1, -0.030]), np.array([s * 1.0, 0, 0]), 0.05)
                else: U = lib * 1.7
                U = atlas.flatten(P[at], tt, tt, U, 60) * DENSITY[nm]
            if nm[:4] in ('back', 'fron', 'slee', 'shor', 'legL', 'legR', 'sock') and atlas.rims(tt) != 1: raise SystemExit(f'the seam of {nm} is not cut all the way')
            shapes.append(U[tt] * [1000, -1000]); sel.append(q); tag.append(nm)
            if len(q) > 3000: say(nm, len(q), 'triangles, size', np.round(np.ptp(shapes[-1].reshape(-1, 2), axis=0)))
    hp = np.load(w + '/parts.npz'); own = (hp['hard'] == 0) & (hp['sw'] < 0)
    for i, nm in enumerate(HARD): q = np.flatnonzero(own & (hp['piece'] == i)); shapes.append(hp['flat'][q].astype(float)); sel.append(q); tag.append(nm); say(nm, len(q), 'triangles, size', np.round(np.ptp(shapes[-1].reshape(-1, 2), axis=0)))
    order = sorted(range(len(shapes)), key=lambda i: -np.prod(np.ptp(shapes[i].reshape(-1, 2), axis=0))); lo, hi, best = 0.7, 1.35, None; k = [1 if t == 'head' else 0 for t in tag]
    for _ in range(5):
        m = (lo + hi) / 2; r = atlas.pack([shapes[i] * (1 if k[i] else m) for i in order], pt.W, pt.H, taken=[(parts.SWAT[0], parts.SWAT[1], len(parts.SW) * parts.SWP, parts.SWP)])
        if r: best, lo = (m, r), m
        else: hi = m
    m, r = best; uvp = np.full((len(F), 3, 2), -10.0); puvp = np.zeros((len(hp['F']), 3, 2)); turn = lambda q, t, dx, dy: (lambda c, s: np.stack([q[..., 0] * c - q[..., 1] * s + dx, q[..., 0] * s + q[..., 1] * c + dy], -1))(*[(1, 0), (0, 1), (-1, 0), (0, -1)][t])
    for i, (t, dx, dy) in zip(order, r):
        if tag[i] in HARD: q = np.flatnonzero((hp['piece'] == HARD.index(tag[i])) & (hp['sw'] < 0)); puvp[q] = turn(hp['flat'][q].astype(float) * m, t, dx, dy)
        else: uvp[sel[i]] = turn(shapes[i] * (1 if k[i] else m), t, dx, dy)
    for nm, (i, _, _, _) in parts.SW.items(): q = hp['sw'] == i; puvp[q] = parts.swatch(nm, int(q.sum()))
    np.savez(w + '/atlas.npz', puvp=puvp.astype(np.float32), uvp=uvp.astype(np.float32), lab=lab, names=names, hide=hide); say('pattern: scale %.2f' % m, len(shapes), 'pieces')
    im = Image.new('RGB', (pt.W // 2, pt.H // 2), (30, 30, 30)); from PIL import ImageDraw; dr = ImageDraw.Draw(im); rng = np.random.default_rng(3); hue = [tuple(int(v) for v in rng.integers(80, 240, 3)) for _ in names]
    for q, nm in zip(sel, tag):
        for t in (puvp if nm in HARD else uvp)[q[::3]]: dr.polygon([tuple(v / 2) for v in t], fill=hue[names.index(nm)] if nm in names else (230, 230, 230))
    im.save(w + '/atlas.png')


def bilinear(im, uv):                             # library picture (h, w, k) at library coordinates (v up)
    h, w = im.shape[:2]; x, y = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001), np.clip((1 - uv[:, 1]) * h - 0.5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); s, t = (x - i).astype(np.float32)[:, None], (y - j).astype(np.float32)[:, None]; return (im[j, i] * (1 - s) + im[j, i + 1] * s) * (1 - t) + (im[j + 1, i] * (1 - s) + im[j + 1, i + 1] * s) * t


def panel(job):
    """one flat panel (or a pair): colour, surface direction, openness, roughness and kind (0 skin, 1 cloth) for each of its pixels"""
    w, tex, which, at = job; g, vf = fields(w); a, x = np.load(w + '/atlas.npz'), np.load(w + '/extra.npz'); names = [str(n) for n in a['names']]; sel = np.isin(a['lab'], [names.index(n) for n in which]) & ~a['hide']; F = g['F'][sel]; uvp = a['uvp'][sel].astype(float); mat = g['mat'][sel]; UV = g['UV'][sel]; kindof = g['names'][g['layer'][sel][0]]
    lo = np.floor(uvp.reshape(-1, 2).min(0)).astype(int) - 2; hi = np.ceil(uvp.reshape(-1, 2).max(0)).astype(int) + 2; bw, bh = hi - lo; P = g['P']; ss = pt.SS
    vf.update(N=g['N'], R=g['R'], ao=x['ao'], pu=x['pu'], pv=x['pv']); fl = {n: np.asarray(v)[F] for n, v in vf.items()}; fl['uv0'] = UV
    k, t, q = pt.lay(uvp, F, fl, (lo[0], lo[1], bw, bh)); n = len(k); q['N'] /= np.linalg.norm(q['N'], axis=1, keepdims=True); q['S'] = q['S'].astype(np.float64)
    alb, nm3, spec = np.zeros((n, 3), np.float32), np.zeros((n, 3), np.float32), np.zeros(n, np.float32)
    for m, nm in ((1, 'body'), (0, 'head')):
        i = np.flatnonzero(mat[t] == m)
        if len(i): rd = lambda c: np.asarray(Image.open(f'{tex}/m021_{nm}_{c}.tga').convert('RGB'), np.float32); alb[i] = bilinear(pt.tolin(rd('color')), q['uv0'][i]); nm3[i] = bilinear(rd('normal') / 127.5 - 1, q['uv0'][i]); spec[i] = bilinear(rd('specular') / 255, q['uv0'][i])[:, 0]
    col = alb.copy(); rough = np.clip(0.60 - 0.9 * spec, 0.34, 0.62); hgt = np.zeros(n, np.float32); kind = np.zeros(n, np.float32); det = np.ones(n, np.float32); hair = smooth(0.10, 0.045, alb.mean(1)) * (q['S'][:, 1] > 1.55); rough = rough * (1 - hair) + 0.62 * hair
    if kindof == 'skin': d = np.maximum(-q['cover'], 0); press = np.exp(-(d / 0.0035) ** 2); q['ao'] = q['ao'] * (1 - 0.45 * press); col *= (1 - 0.18 * press)[:, None]            # skin right beside an edge is in its shade
    else: col, hgt, rough = dict(shorts=design.shorts, jersey=lambda f: design.jersey(f, f['arm']), sock=design.socks, glove=design.gloves)[kindof]({**q, **at}); kind += 1; det *= 0
    T0, B0 = pt.tangents(P, F, np.stack([UV[..., 0], 1 - UV[..., 1]], -1).astype(float)); return lo, pt.bake((bw, bh), k, t, P, F, uvp, q['N'], parts.unit_rows(q['R']), hgt, col, q['ao'], rough, kind, (nm3[:, 0] * det, nm3[:, 1] * det, T0[t], B0[t]))


def shade(w, tex):
    from concurrent.futures import ProcessPoolExecutor
    g, v = fields(w); P, F = g['P'], g['F']; pu, pv, at = flat(P, v['S'], v['Ns'], F); occ = [(P, F, g['N'].astype(float))]
    if os.path.exists(w + '/parts.npz'): q = np.load(w + '/parts.npz'); occ.append((q['P'].astype(float), q['F'], q['N'].astype(float)))
    off = np.cumsum([0] + [len(o[0]) for o in occ]); ao = pt.openness(np.concatenate([o[0] for o in occ]), np.concatenate([o[1] + k for o, k in zip(occ, off)]), np.concatenate([o[2] for o in occ])); np.savez(w + '/extra.npz', ao=ao[:len(P)].astype(np.float32), aop=ao[len(P):].astype(np.float32), pu=pu.astype(np.float32), pv=pv.astype(np.float32)); say('openness')
    sets = [(n,) for n in ('head', 'front', 'back', 'armL', 'armR', 'shortL', 'shortR', 'sleeveL', 'sleeveR', 'legL', 'legR', 'gloveL', 'gloveR', 'sockL', 'sockR')]; keys = dict(rgb=3, nor=3, tan=2, ao=1, rough=1, kind=1); im = {k: np.zeros((pt.H, pt.W, n), np.float32) for k, n in keys.items()}; cov = np.zeros((pt.H, pt.W, 1), np.float32)
    with ProcessPoolExecutor(4) as ex: res = list(ex.map(panel, [(w, tex, s, at) for s in sets]))
    say('painted')
    res += parts.painted(w)
    for (x, y), o in res:
        h, v = o['cov'].shape[:2]; y0, x0, y1, x1 = max(y, 0), max(x, 0), min(y + h, pt.H), min(x + v, pt.W); s = (slice(y0 - y, y1 - y), slice(x0 - x, x1 - x)); r = (slice(y0, y1), slice(x0, x1)); cov[r] += o['cov'][s]
        for k in keys: im[k][r] += o[k][s]
    ok = cov[..., 0] > 0.02; out = {k: pt.spread(v / np.maximum(cov, 1e-6), ok).astype(np.float32) for k, v in im.items()}
    for k in ('nor',): out[k] /= np.maximum(np.linalg.norm(out[k], axis=2, keepdims=True), 1e-6)
    np.savez(w + '/pictures.npz', have=ok, **out); say('pictures')


def scene(w):                                     # every triangle's corners: place, picture place, direction, and where its direction comes from (0 picture, 1 picture mirrored, 2 the mesh)
    e, g, q = np.load(w + '/dressed.npz'), np.load(w + '/atlas.npz'), np.load(w + '/parts.npz'); ok = ~g['hide']; f = e['F'][ok]; cat = lambda a, b: np.concatenate([a.reshape(-1, a.shape[-1]), b.reshape(-1, b.shape[-1])]).astype(float)
    return cat(e['P'][f], q['P'][q['F']]), cat(g['uvp'][ok], g['puvp']), cat(e['N'][f], q['N'][q['F']]), np.concatenate([np.zeros(len(f)), np.where(q['sw'] >= 0, 2, q['hard'])]).astype(int) if not os.path.exists(w + '/moved') else np.full(len(f) + len(q['F']), 2)


SUN = unit([0.55, 0.75, 0.35])


def one(job):
    w, size, yaw, pitch, cen, span = job; Q, uv, Nm, md = scene(w); p = np.load(w + '/pictures.npz'); pk = {k: p[k] for k in ('rgb', 'nor', 'ao', 'rough', 'kind')}; ff = np.arange(len(Q)).reshape(-1, 3)
    # where the sun gets to: a shadow picture from its side
    a = unit(np.cross(SUN, [0, 1, 0])); b = np.cross(SUN, a); c = Q.mean(0); r = np.abs(Q - c).max() * 1.3; n = 2200; sx, sy, sz = (Q - c) @ a / r * n / 2 + n / 2, (Q - c) @ b / r * n / 2 + n / 2, (Q - c) @ SUN; buf = np.full((n, n), -1e30); ras.fill(sx, sy, sz, ff, n, n, buf, np.zeros((n, n), np.int32), np.zeros((n, n)), np.zeros((n, n)))
    WW, HH = size[0] * 2, size[1] * 2; y, z = np.radians(yaw), np.radians(pitch); R = np.array([[1, 0, 0], [0, np.cos(z), -np.sin(z)], [0, np.sin(z), np.cos(z)]]) @ np.array([[np.cos(y), 0, -np.sin(y)], [0, 1, 0], [np.sin(y), 0, np.cos(y)]]); V = (Q - np.asarray(cen)) @ R.T; k = HH / span
    tid, u, v = ras.raster(V[:, 0] * k + WW / 2, HH / 2 - V[:, 1] * k, V[:, 2], ff, WW, HH); m = tid >= 0; uvq = ras.gather(uv, ff, tid, u, v); px, py = np.clip(uvq[..., 0] - 0.5, 0, pt.W - 1.01), np.clip(uvq[..., 1] - 0.5, 0, pt.H - 1.01); i, j = px.astype(int), py.astype(int); s, t = (px - i)[..., None], (py - j)[..., None]
    g = {nme: (im[j, i] * (1 - s) + im[j, i + 1] * s) * (1 - t) + (im[j + 1, i] * (1 - s) + im[j + 1, i + 1] * s) * t for nme, im in pk.items()}
    N = np.where((md[np.maximum(tid, 0)] == 2)[..., None], ras.gather(Nm, ff, tid, u, v), g['nor'] * np.where(md[np.maximum(tid, 0)] == 1, -1, 1)[..., None] ** np.array([1, 0, 0])); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-6); X = ras.gather(Q, ff, tid, u, v); D = X - c; lit = 0; dz = D @ SUN
    for ox, oy in ((-.7, -.3), (.3, -.7), (.7, .3), (-.3, .7)): qi, qj = np.clip((D @ a / r * n / 2 + n / 2 + ox).astype(int), 0, n - 1), np.clip((D @ b / r * n / 2 + n / 2 + oy).astype(int), 0, n - 1); lit = lit + (dz > buf[qj, qi] - 0.010) / 4
    nl = N @ SUN; eye = R[2]; hv = unit(SUN + eye); skin = (g['kind'] < 0.5); wr = np.array([0.35, 0.12, 0.08]); wrap = np.where(skin, np.maximum(0, (nl[..., None] + wr) / (1 + wr)), np.maximum(0, nl)[..., None]); sky = (0.5 + 0.5 * N[..., 1])[..., None]; amb = sky * np.array([0.62, 0.72, 0.95]) + (1 - sky) * np.array([0.30, 0.28, 0.22])
    a2 = np.maximum(g['rough'], 0.1) ** 4; nh = np.maximum(0, N @ hv)[..., None]; knd = np.round(g['kind']); f0 = np.where(knd == 3, 0.55, np.where(knd == 4, 0.35, 0.04)); fr = f0 + 0.5 * (1 - np.clip(N @ eye, 0, 1))[..., None] ** 5; spc = fr * a2 / (np.pi * ((nh * nh) * (a2 - 1) + 1) ** 2) * np.maximum(nl, 0)[..., None]; rf = 2 * (N @ eye)[..., None] * N - eye; gloss = np.clip(1 - g['rough'] * 1.6, 0, 1); env = np.where(rf[..., 1:2] > 0, 0.55 + 0.45 * rf[..., 1:2], 0.12) * np.array([0.8, 0.95, 1.2])
    L = g['rgb'] * (wrap * lit[..., None] * np.array([2.3, 2.2, 2.0]) + amb * g['ao'] * 0.85) + np.minimum(spc, 12) * lit[..., None] * 2.0 + env * fr * gloss * g['ao']; back = np.linspace(0.62, 0.36, HH)[:, None, None] * np.array([0.92, 0.97, 1.02]); im = np.where(m[..., None], L, back ** 2.2); im = im * (2.51 * im + 0.03) / (im * (2.43 * im + 0.59) + 0.14); im = im.reshape(size[1], 2, size[0], 2, 3).mean((1, 3)); return (pt.tosrgb(im) * 255).astype(np.uint8)


def look(w, out, views, size=(800, 800)):
    """lit pictures with the painted surface, to judge it before it goes into the game"""
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as ex: ims = list(ex.map(one, [(w, size) + tuple(v) for v in views]))
    c = 3 if len(ims) > 4 else len(ims) if len(ims) < 4 else 2; rows = [np.concatenate(ims[i:i + c], 1) for i in range(0, len(ims), c)]; Image.fromarray(np.concatenate(rows)).save(out, quality=90); say('look', out)


VIEWS = dict(all=((90, 3, (0, 0.95, 0.05), 1.7), (180, 22, (0, 1.12, -0.05), 1.0), (22, 5, (0, 1.15, 0.1), 1.05), (150, 28, (0, 1.15, 0), 1.0), (60, 5, (0.05, 1.2, 0.1), 0.85), (95, 5, (0.1, 0.82, 0.05), 0.9)),
             head=((180, 12, (0, 1.52, 0.2), 0.42), (90, 5, (0, 1.52, 0.25), 0.42), (20, 5, (0, 1.52, 0.3), 0.42), (0, 0, (0, 1.52, 0.3), 0.42), (140, 30, (0, 1.54, 0.2), 0.42), (45, -10, (0, 1.5, 0.3), 0.42)),
             feet=((90, 5, (0.1, 0.33, 0.05), 0.5), (-90, 5, (0.1, 0.33, 0.05), 0.5), (180, 20, (0.1, 0.33, 0.05), 0.5), (20, 25, (0.1, 0.33, 0.05), 0.5), (120, 25, (0.1, 0.33, 0.05), 0.5), (60, -20, (0.1, 0.33, 0.05), 0.5)),
             hands=((90, 5, (0.2, 1.0, 0.45), 0.36), (0, 10, (0.2, 1.0, 0.45), 0.36), (180, 35, (0.2, 1.0, 0.45), 0.36), (-90, 5, (0.2, 1.0, 0.45), 0.36), (45, 30, (0.2, 1.0, 0.45), 0.36), (135, 45, (0.2, 1.0, 0.45), 0.36)),
             trunk=((180, 30, (0, 1.2, -0.05), 0.75), (100, 5, (0, 1.15, 0), 0.75), (25, 0, (0, 1.2, 0.1), 0.75), (135, 10, (0, 1.0, -0.1), 0.6), (60, 0, (0.1, 1.0, 0), 0.6), (200, 50, (0, 1.3, 0.1), 0.6)))


if __name__ == '__main__':
    w, tex, todo = sys.argv[1], sys.argv[2], sys.argv[3:]
    for s in todo:
        if s in ('body', 'cloth', 'hard', 'layout'): globals()[s](w)
        elif s == 'paint': shade(w, tex)
        else: look(w, w + '/look_%s.jpg' % s, VIEWS[s])
