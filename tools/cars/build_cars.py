"""Step 3: python3 -B build_cars.py <work folder> <meshoptimizer package> <out.bin>      <name>.half.npz + <name>.wheel.npz -> the file the game loads (src/cars/cars.bin)
   Vehicles: CARLA simulator, CC-BY 4.0 (docs/third-party.md); changed: badges off, mirrored for the UK, lamps, plates, colours, shading, three versions."""
import gzip, json, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
from gather import PAINT, PAINT2, SOLID, GLASS, LAMP, HEAD, TAIL, AMBER, CLEAR
TURNF, TURNR = 9, 10                                   # as in dress.py
STEP, QN = 0.0004, 511                                 # metres per unit; surface directions, 10 bits each way
# triangles wanted per half: outside, inside, windows, lamp covers, dark core; three versions
WANT = dict(ext=(5000, 900, 190), inn=(520, 0, 0), win=(140, 56, 24), lamp=(110, 24, 0), core=(120, 40, 0)); ERR = dict(ext=(1.0, 10, 45), inn=(8, 0, 0), win=(1.5, 9, 40), lamp=(1.5, 10, 0), core=(25, 35, 0)); LEVELS = 3
MORE = dict(bus=1.4, van=1.1, micra=0.9, c3=0.95, tesla=0.9)
ORDER = ['micra', 'c3', 'leon', 'mini', 'tesla', 'etron', 'merc', 'patrol', 't2', 'van', 'bus']
RIMS = dict(c3='mini', leon='mini', micra='mini', tesla='mini')         # the wheels of these four are only a picture in the library: the game draws its own (src/cars/read.js)
# where the driver's hips are: x, y, z in the library's metres
SEAT = dict(micra=(-0.40, 0.70, 0.10), c3=(-0.38, 0.76, 0.03), leon=(-0.39, 0.64, -0.10), mini=(-0.46, 0.68, 0.0), tesla=(-0.37, 0.58, 0.28), etron=(-0.47, 0.76, 0.40), merc=(-0.46, 0.60, -0.03), patrol=(-0.55, 1.05, 0.14), t2=(-0.50, 1.03, 0.97), van=(-0.62, 1.10, 0.92), bus=(-0.76, 1.35, 2.30))
CLOTH, TALL = 14, 0.845                                # a driver's shirt (coloured by the game); from the hips to the top of the head
SCALE = dict(mini=0.83, patrol=0.92, c3=0.96, t2=0.97, tesla=0.98)      # some library cars are larger than the real ones
KINDS = ('ext', 'inn', 'win', 'lamp', 'core')


def oct10(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9); xy = n[:, :2].copy(); neg = n[:, 2] < 0; s = np.where(xy >= 0, 1.0, -1.0); xy[neg] = ((1 - np.abs(n[:, 1::-1])) * s)[neg]; return np.clip(np.round(xy * QN), -QN, QN).astype(np.int64)
def zz(a): return np.where(a >= 0, a * 2, -a * 2 - 1)
def cols16(A): b = np.concatenate([zz(A[:, c]) for c in range(A.shape[1])]).astype(np.uint16); return (b & 255).astype(np.uint8).tobytes() + (b >> 8).astype(np.uint8).tobytes()
def cols8(A): return b''.join((A[:, c].astype(np.int64) & 255).astype(np.uint8).tobytes() for c in range(A.shape[1]))


def smooth_ao(P, kind, ao):                            # a panel corner tucked under a trim must not draw a dark wedge across the panel
    k = np.round(P.reshape(-1, 3) * 2e4).astype(np.int64); _, at = np.unique(k, axis=0, return_inverse=True); at = at.reshape(-1, 3); a = ao.astype(float).copy(); on = np.isin(kind, (PAINT, PAINT2))
    for _ in range(2):
        s, c = np.zeros(at.max() + 1), np.zeros(at.max() + 1); hi = a[on].max(1); [np.add.at(s, at[on][:, i], hi) for i in range(3)]; [np.add.at(c, at[on][:, i], 1) for i in range(3)]; f = 0.62 * (s / np.maximum(c, 1))[at]; a[on] = np.maximum(a[on], f[on])
    return a


def feel(z): return np.concatenate([np.sqrt(np.clip(z['rgb'], 0, 1)), z['rough'][:, None] * 0.18, z['metal'][:, None] * 0.30], 1)      # colours as the eye spaces them


def calm(z, part, name):                               # colours of the older cars come from photo pictures, a little different on every triangle: one colour per part (and per light / dark side of it)
    if name in ('micra', 'c3', 'leon', 'tesla', 'etron'):
        lum = z['rgb'].mean(1); k = z['kind'].astype(int) * 100000 + part; _, g = np.unique(k, return_inverse=True); n = np.bincount(g); mid = np.bincount(g, np.sqrt(lum)) / n; sd = np.sqrt(np.maximum(np.bincount(g, lum) / n - mid ** 2, 0)); g = g * 2 + ((np.sqrt(lum) > mid[g]) & (sd[g] > 0.12)); _, g = np.unique(g, return_inverse=True); n = np.bincount(g)
        for q in ('rough', 'metal'): z[q] = (np.bincount(g, z[q]) / n)[g]
        z['rgb'] = np.stack([(np.bincount(g, z['rgb'][:, i]) / n)[g] for i in range(3)], 1)
    return z


def palette(all_, most=72, least=0.045):               # one list of (colour, roughness, metal) for every vehicle
    X = np.concatenate([feel(c) for c in all_]); q, cnt = np.unique(np.round(X * 60).astype(int), axis=0, return_counts=True); q = q / 60; C = q[np.argsort(-cnt)[:1]]; d = np.linalg.norm(q - C[0], axis=1); w = np.minimum(cnt, 300) ** 0.2 / 300 ** 0.2
    while len(C) < most and (d * w).max() > least: i = (d * w).argmax(); C = np.vstack([C, q[i]]); d = np.minimum(d, np.linalg.norm(q - q[i], axis=1))
    for _ in range(6): a = np.linalg.norm(q[:, None] - C[None], axis=2).argmin(1); C = np.array([np.average(q[a == i], axis=0, weights=cnt[a == i]) if (a == i).any() else C[i] for i in range(len(C))])
    return C


def vehicle(work, name, pal, meshopt, talk=False):
    z = {k: v for k, v in np.load(f'{work}/{name}.half.npz').items()}; P, N, kind, ins = z['P'].astype(float), z['N'].astype(float), z['kind'].astype(int), (z['inside'] > 0) & ~np.isin(z['kind'], (HEAD, TAIL, AMBER, CLEAR, TURNF, TURNR)); z = calm(z, z['part'], name); ao = smooth_ao(P, kind, z['ao']); mat = near_pal(pal, z)
    g = SCALE.get(name, 1.0); core = z['core'].astype(float) * g; P = P * g; z['W'] = z['W'] * g; z['size'] = z['size'] * g; z['plates'] = z['plates'].copy(); z['plates'][:, :3] *= g
    if len(core) and not z['full']: core = core[(core[..., 0].max(1) < 0.031)]; core[..., 0] = np.minimum(core[..., 0], 0)
    piece = np.where(kind == GLASS, 2, np.where(kind == LAMP, 3, np.where(ins, 1, 0))); solo = z['solo'] & ~z['full']
    if len(core): P, N = np.concatenate([P, core]), np.concatenate([N, np.tile([0.0, 1.0, 0.0], (len(core), 3, 1))]); e = len(core); kind, ao, mat, piece, solo = np.append(kind, np.full(e, SOLID)), np.vstack([ao, np.zeros((e, 3))]), np.append(mat, np.full(e, 255)), np.append(piece, np.full(e, 4)), np.append(solo, np.zeros(e, bool))
    m = MORE.get(name, 1.0); lean = [0.004, 0.012, 0.030, 0.050]
    parts = [(n, i, s, [int(round(t * m * (0.25 if s else 1))) if i < 2 or not s else t for t in WANT[n]], ERR[n]) for s in (False, True) for i, n in enumerate(KINDS)]
    lv = levels(work, name, P, N, kind, ao, mat, piece + 10 * solo, [(n + ('*' if s else ''), i + 10 * s, t, e) for n, i, s, t, e in parts], meshopt, LEVELS, talk)
    return z, lv


def vnorm(T): g = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)
def near_pal(pal, z): from scipy.spatial import cKDTree; return cKDTree(pal).query(feel(z))[1]


def levels(work, name, P, N, kind, ao, mat, piece, parts, meshopt, n, talk):
    K = kind.astype(int) * 256 + np.where(np.isin(kind, (PAINT, PAINT2, GLASS, LAMP)), 0, mat); K = np.repeat(K, 3); pc = np.repeat(piece, 3); key = np.concatenate([np.round(P.reshape(-1, 3) / STEP), np.round(N.reshape(-1, 3) * 100), K[:, None], pc[:, None]], 1).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.reshape(-1, 3); good = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2]); I, pcs = I[good], piece[good]
    p, nn, k, a = P.reshape(-1, 3)[first], N.reshape(-1, 3)[first], K[first], ao.reshape(-1)[first]; rgb = np.where((k & 255)[:, None] == 255, 0, PAL[np.minimum(k & 255, len(PAL) - 1)][:, :3]); attr = np.concatenate([nn, rgb, a[:, None], (k >> 8)[:, None] * 0.3], 1).astype(np.float32); ix, hp = [], []; off = 0
    for nm, c, t, e in parts: f = I[pcs == c]; hp.append(dict(name=nm, off=off, count=len(f) * 3, targets=[int(x) for x in t], err=[x / 1000 for x in e], strict=nm[:4] == 'core', weights=[0.022] * 3 + [0.03] * 3 + [0.02, 0.10] if nm[:4] != 'core' else [0.0] * 8)); ix.append(f.astype(np.uint32)); off += len(f) * 3
    _, sf, si = np.unique(np.concatenate([np.round(p / STEP), k[:, None], np.round(a * 14)[:, None]], 1).astype(np.int64), axis=0, return_index=True, return_inverse=True); same = sf[si.ravel()].astype(np.uint32)
    ix = np.concatenate(ix); json.dump(dict(nv=len(p), na=attr.shape[1], ni=ix.size, levels=n, talk=talk, parts=hp), open(f'{work}/{name}.lin.json', 'w')); open(f'{work}/{name}.lin.bin', 'wb').write(p.astype(np.float32).tobytes() + attr.tobytes() + ix.tobytes() + same.tobytes()); r = subprocess.run(['node', HERE + '/levels.mjs', work, name, meshopt], capture_output=True, text=True)
    if r.returncode or talk: print(name, r.stdout[-3000:], r.stderr[-1500:])
    j = json.load(open(f'{work}/{name}.lout.json')); raw = open(f'{work}/{name}.lout.bin', 'rb').read(); remap = np.frombuffer(raw[:4 * len(p)], np.uint32); q = 4 * len(p); pr = np.frombuffer(raw[q:q + 12 * j['used']], np.int32).reshape(-1, 3); q += 12 * j['used']; order = np.zeros(j['used'], int); u = np.flatnonzero(remap != 0xffffffff); order[remap[u]] = u
    return dict(P=p[order], N=nn[order], k=k[order], ao=a[order], lists=raw[q:], pr=pr, parts=[q['name'] for q in hp], **j)


def rim(work, name, pal, meshopt, talk=False):         # one wheel without its tyre, front right, seen from outside
    from tidy import seen; import bits
    w = {k: v for k, v in np.load(f'{work}/{name}.wheel.npz').items()}; P, N, R = w['P'].astype(float), w['N'].astype(float), w['W'][0][3]; q = bits.pieces(P, w['kind']); rad = np.hypot(P[..., 1], P[..., 2]); big = np.zeros(q.max() + 1); np.maximum.at(big, q, rad.max(1)); tyre = (big > 0.95 * R)[q]; shade_ = (np.bincount(q, w['rgb'].mean(1)) / np.bincount(q))[q]; rubber = tyre & ((shade_ if name in ('van', 'bus') else w['rgb'].mean(1)) < 0.12); red = w['rgb'][:, 0] > 2.2 * np.maximum(w['rgb'][:, 1], 0.01); lo, hi, _ = bits.boxes(P, q); off = np.hypot(*((lo + hi) / 2)[:, 1:].T) > 0.03
    keep = ~rubber & ~red & ~off[q]; keep[keep] = seen_out(P[keep]); r = rad[keep].max(); ao = w['ao'][keep]; z = {k: w[k][keep] for k in ('rgb', 'rough', 'metal')}; mat = near_pal(pal, z)
    lv = levels(work, name + '_rim', P[keep], N[keep], w['kind'][keep].astype(int) * 0 + SOLID, ao, mat, np.zeros(keep.sum(), int), [('rim', 0, (760, 90, 0), (0.8, 9, 0))], meshopt, LEVELS, talk); return dict(R=float(R), r=float(r), lv=lv)


def driver(work, k, pal, meshopt, talk=False):         # somebody at the wheel (driver.py)
    d = np.load(f'{work}/driver_{k}.npz'); P, N, col, kind = d['P'].astype(float) * 0.96, d['N'].astype(float), d['col'].astype(float).mean(1), d['kind'].astype(int); mat = near_pal(pal, dict(rgb=col, rough=np.full(len(P), 0.8), metal=np.zeros(len(P)))); ao = np.clip(0.30 + 0.70 * (P[..., 1] + 0.05) / 0.50, 0.2, 1) * (0.55 + 0.45 * np.clip(d['col'].astype(float).mean(2) / np.maximum(col.mean(1)[:, None], 1e-3), 0, 1.2) / 1.2)
    return levels(work, 'driver_' + k, P, N, kind, ao, mat, np.zeros(len(P), int), [('who', 0, (640, 0, 0), (6, 0, 0))], meshopt, LEVELS, talk)


def seen_out(P, size=700):                             # from the outside of the car, straight and slanting
    import ras; Q = P.reshape(-1, 3); F = np.arange(len(Q)).reshape(-1, 3); out = np.zeros(len(P), bool); s = size / 2 / (np.linalg.norm(Q, axis=1).max() * 1.02); G = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    for t in (0, 25, 45, 62):
        for a in range(0, 360, 30 if t else 360): d = np.array([-np.cos(np.radians(t)), np.sin(np.radians(t)) * np.cos(np.radians(a)), np.sin(np.radians(t)) * np.sin(np.radians(a))]); u = np.cross(d, [0, 1, 0.01]); u /= np.linalg.norm(u); v = np.cross(d, u); f = np.flatnonzero(G @ d > 0); i, *_ = ras.raster(Q @ u * s + size / 2, Q @ v * s + size / 2, Q @ d, F[f], size, size); out[f[np.unique(i[i >= 0])]] = True
    return out


def main(work, meshopt, out, talk=False):
    global PAL
    names = [n for n in ORDER if os.path.exists(f'{work}/{n}.half.npz')]; raw = [(lambda z: calm({k: z[k] for k in ('rgb', 'rough', 'metal', 'kind')}, z['part'], n))(np.load(f'{work}/{n}.half.npz')) for n in names] + [(lambda z: {k: z[k] for k in ('rgb', 'rough', 'metal', 'kind')})(np.load(f'{work}/{n}.wheel.npz')) for n in names]; folk = [np.load(f'{work}/driver_{k}.npz')['col'].astype(float).mean(1) for k in 'mf']; PAL = palette([{k: z[k][~np.isin(z['kind'], (PAINT, PAINT2, GLASS, LAMP))] for k in ('rgb', 'rough', 'metal')} for z in raw] + [dict(rgb=c, rough=np.full(len(c), 0.8), metal=np.zeros(len(c))) for c in folk], 84); print('colours', len(PAL)); rims = [n for n in names if n not in RIMS]
    with ThreadPoolExecutor(4) as ex: V = list(ex.map(lambda n: vehicle(work, n, PAL, meshopt, talk), names)); K = list(ex.map(lambda n: rim(work, n, PAL, meshopt, talk), rims)); F = list(ex.map(lambda k: driver(work, k, PAL, meshopt, talk), 'mf'))
    blob, head = b'', dict(step=STEP, pal=[[round(float(v), 3) for v in (*(c[:3] ** 2), c[3] / 0.18, c[4] / 0.30)] for c in PAL], cars=[], rims=[], folk=[])
    def put(b): nonlocal blob; o = [len(blob), len(b)]; blob += b; return o
    def mesh(lv):                                      # only the difference from what the neighbours suggest is stored
        p = lv['pr']; on = p[:, 0] >= 0; a, b, c = np.where(on[:, None], p, 0).T; prev = np.arange(len(p)) - 1; q = np.round(lv['P'] / STEP).astype(np.int64); k = np.stack([lv['k'] >> 8, lv['k'] & 255, np.round(np.clip(lv['ao'], 0, 1) * 255).astype(int)], 1); last = lambda A: np.where(prev[:, None] < 0, 0, A[prev]); gq = np.where(on[:, None], q[a] + q[b] - q[c], last(q)); gk = np.where(on[:, None], np.stack([k[a, 0], k[a, 1], (k[a, 2] + k[b, 2]) >> 1], 1), last(k))
        return dict(nv=lv['used'], pos=put(cols16(q - gq)), k=put(cols8(k - gk)), ix=put(lv['lists']), nc=lv['nc'], info=lv['info'], upto=lv['upto'], parts=lv['parts'])
    for n, (z, lv) in zip(names, V):
        W = z['W']; x = max(abs(w[0]) for w in W); head['cars'].append(dict(name=n, full=bool(z['full']), size=[round(float(v), 3) for v in z['size']], wheel=[round(float(v), 4) for v in (x, W[0][2], W[-1][2], W[0][3], W[0][4])], rim=rims.index(RIMS.get(n, n)) if RIMS.get(n, n) in rims else 0, plates=[[round(float(v), 4) for v in p[1:5]] for p in z['plates']], seat=[round(SEAT[n][0] * SCALE.get(n, 1), 3), round(float(min(SEAT[n][1] * SCALE.get(n, 1), z['size'][1] - 0.07 - TALL)), 3), round(SEAT[n][2] * SCALE.get(n, 1), 3)], **mesh(lv)))
        c = [sum(t for k, i, t in lv['info'] if k == l) for l in range(LEVELS)]; print(f'{n:7s} points {lv["used"]:5d}  triangles kept {c}')
    for n, r in zip(rims, K): head['rims'].append(dict(name=n, R=round(r['R'], 4), r=round(r['r'], 4), **mesh(r['lv']))); print(f'rim {n:7s} r {r["r"]:.3f} of {r["R"]:.3f} points {r["lv"]["used"]} triangles {[t for _, _, t in r["lv"]["info"]][::-1]}')
    for lv in F: head['folk'].append(mesh(lv)); print('driver points', lv['used'], 'triangles', [t for _, _, t in lv['info']][::-1])
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); f = b'CAR1' + struct.pack('<I', len(h)) + h + blob; os.makedirs(os.path.dirname(out) or '.', exist_ok=True); open(out, 'wb').write(f); print('file', len(f), 'squeezed', len(gzip.compress(f, 9)))


if __name__ == '__main__': main(*sys.argv[1:4], talk=len(sys.argv) > 4)
