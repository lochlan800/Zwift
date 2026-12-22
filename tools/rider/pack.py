"""Turns the finished figure (fine layers, hard parts, painted pictures) into the small file the game loads: src/ride/rider.bin.
   * triangles nobody can ever see are dropped (looked at from all round, in several pedal positions)
   * three lighter versions (desktop, phone, low) made by levels.mjs; they share one list of points, the lowest version's points first
   * points are tied to the game's 19 bones, numbers squeezed as in the people pack (tools/people)
   * pictures: colour, and four grey ones: the surface direction across and down, openness, roughness"""
import io, json, os, struct, subprocess, sys
import numpy as np
from PIL import Image
import build_rider as br, paint as pt, parts, pose_body as pb, ras, skin
from kit import smooth

HERE = os.path.dirname(os.path.abspath(__file__))
QP, QU, QN, QW = 16383, 8191, 127, 255
TIERS = ('high', 'medium', 'low')
# which piece of the figure: triangles wanted in the three versions, and how far (mm) a version may stray from the fine surface to get there
PIECES = dict(
    face=((3400, 1900, 650), (0.5, 0.9, 2.5)), hair=((500, 260, 90), (2, 3, 6)), arms=((1300, 700, 260), (0.6, 1.0, 2.5)), fingers=((1500, 700, 240), (0.4, 0.8, 2.0)), legs=((2200, 1200, 420), (0.6, 1.0, 2.5)),
    jersey=((4600, 2500, 900), (0.8, 1.3, 3.0)), shorts=((2300, 1250, 450), (0.8, 1.3, 3.0)), glove=((1800, 900, 300), (0.4, 0.8, 2.0)), sock=((900, 480, 180), (0.5, 0.9, 2.0)),
    helmet=((3600, 1900, 620), (0.5, 0.9, 2.5)), foam=((700, 300, 80), (1.2, 2.5, 6.0)), headbits=((1100, 560, 120), (0.3, 0.6, 2.0)), glasses=((900, 480, 130), (0.2, 0.4, 1.5)),
    shoe=((2600, 1500, 480), (0.4, 0.8, 2.0)), sole=((900, 480, 160), (0.6, 1.0, 2.5)), lining=((500, 240, 60), (0.8, 1.5, 4.0)), dials=((420, 280, 60), (0.2, 0.5, 2.0)), pedals=((420, 330, 160), (0.2, 0.5, 2.0)), rings=((2752, 1700, 260), (0.05, 0.5, 6.0)))
NAMES = list(PIECES)


def figure(w):
    """everything in one list: points P, smooth directions R, bones W (n, 19); faces F (points), uv (pictures, pixels), piece"""
    g, v = br.fields(w); a, q = np.load(w + '/atlas.npz'), np.load(w + '/parts.npz'); lib = pb.load(w + '/Sports_Male_01.npz')['bones']; ok = ~a['hide']; W = skin.weights(g['W'].astype(float), lib)[g['src']]; F, ly = g['F'][ok], g['layer'][ok]; names = g['names']; S = v['S'][F].mean(1)
    piece = np.zeros(len(F), int); sk = ly == names.index('skin'); lab = [str(n) for n in a['names']]; at = a['lab'][ok]; x, y = np.abs(S[:, 0]), S[:, 1]
    for nm in ('shorts', 'jersey', 'glove', 'sock'): piece[ly == names.index(nm)] = NAMES.index(nm)
    hand = np.isin(at, [i for i, n in enumerate(lab) if n[:5] == 'glove']) | (W[F][:, :, 7:9].sum(2).mean(1) > 0.5); piece[sk & (x > 0.16) & (y > 0.75)] = NAMES.index('arms'); piece[sk & hand] = NAMES.index('fingers'); piece[sk & (y < 0.80) & ~hand] = NAMES.index('legs'); head = sk & (y > 1.40) & (x < 0.16) & ~hand
    ht = br.unit(np.array([0, 1, -0.45])); hc = S[head].mean(0); up = (S - hc) @ ht; piece[head] = NAMES.index('face'); piece[head & (up > 0.075)] = NAMES.index('hair')
    sw = {i: n for n, (i, _, _, _) in parts.SW.items()}; bone = q['bone'][q['F'][:, 0]]; col = np.array([sw.get(int(i), '') for i in q['sw']]); pp = np.full(len(q['F']), -1); hd, sh = bone == 0, (bone == 1) | (bone == 2); own = q['sw'] < 0
    y3 = q['S'][q['F']].mean(1); gl = hd & (col != 'foam') & ~own & (y3[:, 2] > 0.02) & np.isin(col, ('lens', 'black', 'orange')) & (y3[:, 1] > 1.60)
    for m, n in ((hd & own, 'helmet'), (hd & (col == 'foam'), 'foam'), (hd & ~own & (col != 'foam'), 'headbits'), (gl, 'glasses'), (sh & own, 'shoe'), (sh & (col == 'carbon'), 'sole'), (sh & (col == 'lining'), 'lining'), (sh & np.isin(col, ('black', 'orange', 'cleat')), 'dials'), (bone > 2, 'pedals'), (col == 'teeth', 'rings')): pp[m] = NAMES.index(n)
    Wp = np.zeros((len(q['P']), len(skin.BONES))); Wp[np.arange(len(Wp)), np.array([skin.BONES.index(b) for b in parts.BONE])[q['bone']]] = 1; n = len(g['P'])
    return dict(P=np.concatenate([g['P'], q['P']]).astype(float), N=np.concatenate([g['N'], q['N']]).astype(float), R=np.concatenate([g['R'], q['R']]).astype(float), W=np.concatenate([W, Wp]), F=np.concatenate([F, q['F'] + n]), uv=np.concatenate([a['uvp'][ok], a['puvp']]).astype(float), piece=np.concatenate([piece, pp]), code=np.concatenate([np.where(sk, 0, 1), np.where(own, 2, 3 + q['sw'])]), ao=(lambda x: np.concatenate([x['ao'], x['aop']]))(np.load(w + '/extra.npz')))     # code: 0 skin, 1 cloth, 2 glossy (all three painted), 3... plain colours


def _seen(job):
    P, F, D, size = job; out = np.zeros(len(F), bool); c = (P.min(0) + P.max(0)) / 2; r = np.linalg.norm(P - c, axis=1).max() * 1.01; s = size / 2 / r
    for d in D: a = br.unit(np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0])); b = np.cross(d, a); Q = P - c; t, _, _ = ras.raster(Q @ a * s + size / 2, Q @ b * s + size / 2, Q @ d, F, size, size); out[np.unique(t[t >= 0])] = True
    return out


def visible(f, views=44, size=1500):
    """faces that show from somewhere outside, in some pedal position (or standing on the pedals), and their neighbours"""
    from concurrent.futures import ProcessPoolExecutor
    k = np.arange(views) + 0.5; ph, th = np.arccos(1 - 2 * k / views), np.pi * (1 + 5 ** 0.5) * k; D = np.stack([np.sin(ph) * np.cos(th), np.cos(ph), np.sin(ph) * np.sin(th)], 1); jobs = []
    for i, a in enumerate((0, np.pi / 2, np.pi, 1.5 * np.pi)): c, s = np.cos(i * 0.4), np.sin(i * 0.4); X = skin.move(f['P'], f['N'], f['W'], (a, a + np.pi))[0]; jobs.append((X, f['F'], D @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]), size))
    with ProcessPoolExecutor(4) as ex: see = np.any(list(ex.map(_seen, jobs)), axis=0)
    _, at = np.unique(np.round(f['P'] * 1e5).astype(np.int64), axis=0, return_inverse=True); FF = at.reshape(-1)[f['F']]                                 # panels meet at the same places
    for _ in range(4): p = np.zeros(at.max() + 1, bool); p[FF[see].ravel()] = True; see = see | (p[FF].sum(1) >= 1)
    return see


def oct8(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9); xy = n[:, :2].copy(); neg = n[:, 2] < 0; s = np.where(xy >= 0, 1.0, -1.0); xy[neg] = ((1 - np.abs(n[:, 1::-1])) * s)[neg]; return np.clip(np.round(xy * QN), -QN, QN).astype(np.int64)


def zz(a): return np.where(a >= 0, a * 2, -a * 2 - 1)
def cols16(A): b = np.concatenate([zz(np.diff(A[:, c], prepend=0)) for c in range(A.shape[1])]).astype(np.uint16); return (b & 255).astype(np.uint8).tobytes() + (b >> 8).astype(np.uint8).tobytes()
def cols8(A): return b''.join((np.diff(A[:, c].astype(np.int64), prepend=0) & 255).astype(np.uint8).tobytes() for c in range(A.shape[1]))


def levels(w, f, meshopt):
    """points = (place, picture place) pairs; the triangle lists come back from levels.mjs"""
    see = f['see']; F, uv, pc = f['F'][see], f['uv'][see], f['piece'][see]; o = np.argsort(pc, kind='stable'); F, uv, pc = F[o], uv[o], pc[o]
    key = np.concatenate([np.round(f['P'][F.ravel()] * 1e6).astype(np.int64), np.round(uv.reshape(-1, 2) * 16).astype(np.int64), np.round(f['R'][F.ravel()] * 40).astype(np.int64), f['W'][F.ravel()].argmax(1)[:, None]], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.reshape(-1, 3); at, T = F.ravel()[first], uv.reshape(-1, 2)[first]; good = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2]); I, pc = I[good], pc[good]
    P, R, W = f['P'][at], f['R'][at], f['W'][at]; code = np.repeat(f['code'][see][o], 3)[first]; ao = np.where(code < 3, 0, np.round(np.clip(f['ao'][at], 0, 1) * 255)).astype(int); attr = np.concatenate([R, T / 1000, W @ np.arange(19)[:, None] * 0.0], 1).astype(np.float32); ix = I.astype(np.uint32); h = dict(nv=len(P), na=attr.shape[1], ni=ix.size, weights=[0.010, 0.010, 0.010, 0.05, 0.05, 0.0], parts=[])
    for i, n in enumerate(NAMES):
        k = np.flatnonzero(pc == i)
        if len(k): h['parts'].append(dict(name=n, off=int(k[0]) * 3, count=len(k) * 3, targets=PIECES[n][0], err=[e / 1000 for e in PIECES[n][1]]))
    json.dump(h, open(w + '/levels.in.json', 'w')); open(w + '/levels.in.bin', 'wb').write(P.astype(np.float32).tobytes() + attr.tobytes() + ix.tobytes()); r = subprocess.run(['node', HERE + '/levels.mjs', w, meshopt], capture_output=True, text=True); print(r.stdout[-6000:], r.stderr[-1500:])
    j = json.load(open(w + '/levels.out.json')); raw = open(w + '/levels.out.bin', 'rb').read(); remap = np.frombuffer(raw[:4 * len(P)], np.uint32); order = np.full(j['used'], 0); u = np.flatnonzero(remap != 0xffffffff); order[remap[u]] = u; return dict(P=P[order], R=R[order], W=W[order], T=T[order], code=code[order], ao=ao[order], lists=raw[4 * len(P):], **j)


def pictures(w):
    p = np.load(w + '/pictures.npz'); a = lambda k: (p[k][..., 0] if p[k].ndim == 3 else p[k]); webp = lambda im, q: (lambda b: (im.save(b, 'WEBP', quality=q, method=6), b.getvalue())[1])(io.BytesIO())
    col = webp(Image.fromarray((pt.tosrgb(p['rgb']) * 255).round().astype(np.uint8)), 82); g = lambda x, s: np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).round().astype(np.uint8)).resize(s, Image.LANCZOS)); t = p['tan']
    return dict(col=col, dx=webp(Image.fromarray(g(t[..., 0] * 0.5 + 0.5, (1024, 1536))), 80), dy=webp(Image.fromarray(g(t[..., 1] * 0.5 + 0.5, (1024, 1536))), 80), ao=webp(Image.fromarray(g(a('ao'), (768, 1152))), 80), ro=webp(Image.fromarray(g(a('rough'), (768, 1152))), 80))


def write(path, v, pics):
    P, T, W = v['P'], v['T'], v['W']; lo = P.min(0); span = float(np.ptp(P, axis=0).max()); o = np.sort(np.argsort(-W, 1)[:, :4], 1); ww = np.take_along_axis(W, o, 1); ww = np.where(ww < 0.006, 0, ww); k = np.argsort(ww <= 0, 1, kind='stable'); o, ww = np.take_along_axis(o, k, 1), np.take_along_axis(ww, k, 1); ww /= ww.sum(1, keepdims=True); o = np.where(ww > 0, o, o[:, :1]); qw = np.round(ww[:, 1:] * QW).astype(int); blobs = {}; out = b''
    data = dict(pos=cols16(np.round((P - lo) / span * QP).astype(int)), uv=cols16(np.round(np.clip(T / [pt.W, pt.H], 0, 1) * QU).astype(int)), nor=cols8(oct8(v['R'])), bi=cols8(o), bw=cols8(qw), code=cols8(v['code'][:, None]), ao=cols8(v['ao'][:, None]), ix=v['lists'], **{'pic_' + k: b for k, b in pics.items()})
    for k, b in data.items(): blobs[k] = [len(out), len(b)]; out += b
    head = json.dumps(dict(q=[QP, QU, QN, QW], lo=[round(float(x), 6) for x in lo], span=round(span, 6), nv=len(P), nc=v['nc'], upto=v['upto'], lods=[[TIERS[i['lod']], i['count']] for i in v['info']], plain=[[round(float(x), 4) for x in c] + [r, k] for _, c, r, k in parts.SW.values()], blobs=blobs), separators=(',', ':')).encode()
    with open(path, 'wb') as f: f.write(b'RDR1' + struct.pack('<I', len(head)) + head + out)
    import gzip; print({k: '%d (%d)' % (b[1] // 1024, len(gzip.compress(out[b[0]:b[0] + b[1]], 9)) // 1024) for k, b in blobs.items()}, 'KB, total', os.path.getsize(path) // 1024, 'squeezed', len(gzip.compress(open(path, 'rb').read(), 9)) // 1024)


def run(w, meshopt, path):
    f = figure(w); say = br.say; say('figure', len(f['F']), 'triangles'); c = w + '/see.npz'
    if os.path.exists(c) and os.path.getmtime(c) > os.path.getmtime(w + '/atlas.npz'): f['see'] = np.load(c)['see']
    else: f['see'] = visible(f); np.savez(c, see=f['see'])
    say('in view', int(f['see'].sum()), {n: int((f['piece'][f['see']] == i).sum()) for i, n in enumerate(NAMES)}); v = levels(w, f, meshopt); say('versions'); write(path, v, pictures(w)); say('written'); np.savez(w + '/pack.npz', P=v['P'], R=v['R'], W=v['W'], T=v['T'])


if __name__ == '__main__': run(sys.argv[1], sys.argv[2], sys.argv[3])
