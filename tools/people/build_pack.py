"""Build the game's people pack from the exported library data.

  python -I build_pack.py --npz DIR --avatars <Rocketbox Assets/Avatars> --anim DIR --work DIR --meshopt <node_modules/meshoptimizer> --out src/people/people.bin
                          [--only f01,m05] [--clips all] [--sizes 512,320,192]

What it does for every person in cast.py:
  * bakes a natural half smile into the face and keeps a second "shouting" face as offsets,
  * folds the 80 library bones into the 28 the game animates,
  * makes lighter triangle lists for the distance (lods.mjs),
  * packs body + head + hair pictures into one tile, with a soft mask that says where the top and the bottoms are,
  * squeezes the numbers (integers, differences) so the page stays small.
Source people: Microsoft Rocketbox avatar library, Copyright (c) 2020 Microsoft, MIT licence."""
import argparse, glob, io, json, os, struct, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cast import CAST                      # noqa: E402
from clips import CLIPS, pack_clip         # noqa: E402

B = 'Bip01 '
QP, QU, QN = 4095, 4095, 63                  # steps for places (0.45 mm), picture coordinates (0.2 px) and surface directions
BONES = [('Pelvis', -1), ('Spine', 0), ('Spine1', 1), ('Spine2', 2), ('Neck', 3), ('Head', 4),
         ('L Clavicle', 3), ('L UpperArm', 6), ('L Forearm', 7), ('L Hand', 8), ('L Fingers', 9), ('L Tips', 10), ('L Thumb', 9),
         ('R Clavicle', 3), ('R UpperArm', 13), ('R Forearm', 14), ('R Hand', 15), ('R Fingers', 16), ('R Tips', 17), ('R Thumb', 16),
         ('L Thigh', 0), ('L Calf', 20), ('L Foot', 21), ('L Toe0', 22), ('R Thigh', 0), ('R Calf', 24), ('R Foot', 25), ('R Toe0', 26)]
BN = [b for b, _ in BONES]; BP = [p for _, p in BONES]


def members(name):                          # library bones folded into one of ours
    if name.endswith('Fingers'):
        return [B + name[0] + ' Finger%d' % k for k in (1, 2, 3, 4)]
    if name.endswith('Tips'):
        return [B + name[0] + ' Finger%d%d' % (k, j) for k in (1, 2, 3, 4) for j in (1, 2)]
    if name.endswith('Thumb'):
        return [B + name[0] + ' Finger0', B + name[0] + ' Finger01', B + name[0] + ' Finger02']
    return [B + name]


def bone_map(bones, par):                   # library bone index -> our bone index
    m = {}
    for i, n in enumerate(BN):
        for q in members(n):
            if q in bones:
                m[bones.index(q)] = i
    out = []
    for i in range(len(bones)):
        j = i
        while j not in m:
            j = par[j]
            if j < 0:
                break
        out.append(m.get(j, 0))
    return np.array(out)


def skeleton(d):
    bones = [str(b) for b in d['bones']]; J = []; R = []
    for n in BN:
        ids = [bones.index(q) for q in members(n)]
        if n.endswith('Fingers') or n.endswith('Tips'):
            first = [bones.index(q) for q in members(n) if n.endswith('Fingers') or q[-1] == '1']
            J.append(d['head'][first].mean(0)); R.append(d['axes'][first[1]])
        else:
            J.append(d['head'][ids[0]]); R.append(d['axes'][ids[0]])
    return np.array(J, dtype=np.float64), np.array(R, dtype=np.float64)


# ------------------------------------------------------------------ one person
SMILE = {'AU_12_LipCornerPuller': 0.42, 'AU_06_CheekRaiser': 0.45, 'HB_07_MouthSmile': 0.18}
SHOUT = {'AU_26_JawDrop': 0.55, 'AK_25_JawOpen': 0.35, 'AU_12_LipCornerPuller': 0.35, 'AU_10_UpperLipRaiser': 0.25, 'AU_02_OuterBrowRaiser': 0.6, 'AU_01_InnerBrowRaiser': 0.5}


def find_tex(root, grp, name, key):
    g = sorted(glob.glob(os.path.join(root, grp, name, 'Textures', '*' + key + '*.tga')), key=len)
    return g[0] if g else None


def oct_encode(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    xy = n[:, :2].copy(); neg = n[:, 2] < 0
    s = np.where(xy >= 0, 1.0, -1.0)
    xy[neg] = ((1 - np.abs(n[:, 1::-1])) * s)[neg]
    return np.clip(np.round(xy * QN), -QN, QN).astype(np.int8)


def load_person(args, c):
    cid, grp, name, skel, tag = c
    d = np.load(os.path.join(args.npz, name + '.npz'))
    bones = [str(b) for b in d['bones']]; par = list(d['par']); bm = bone_map(bones, par)
    P = d['P'].astype(np.float64); sn = [str(s) for s in d['shapes_names']] if 'shapes_names' in d else [str(s) for s in d['shape_names']]
    sh = {n: d['shapes'][i].astype(np.float64) for i, n in enumerate(sn)}
    smile = dict(SMILE); smile.update(tag.get('smile', {}))
    P = P + sum(w * sh[k] for k, w in smile.items() if k in sh)
    M = sum(w * sh[k] for k, w in SHOUT.items() if k in sh)
    W = np.zeros((len(P), len(BN))); np.add.at(W.T, bm, d['W'].T.astype(np.float64))
    mats = [str(m).split('_')[-1] for m in d['mats']]
    tri, tuv, tn, tm = d['tri'], d['tuv'], d['tn'], d['tmat']
    keep = np.ones(len(tri), bool)
    if tag.get('no_helmet') and 'helmet' in mats:
        keep &= tm != mats.index('helmet')
    if 'glasses' in mats:
        keep &= tm != mats.index('glasses')         # see-through lenses need their own drawing pass; not worth it for a crowd
    tri, tuv, tn, tm = tri[keep], tuv[keep], tn[keep], tm[keep]
    hair = np.array([mats[m] == 'opacity' for m in tm])
    # split vertices where the picture or the material jumps
    key = np.concatenate([tri.reshape(-1, 1).astype(np.int64), np.round(tuv.reshape(-1, 2) * 8192).astype(np.int64), np.repeat(tm, 3).reshape(-1, 1)], 1)
    uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
    N = np.zeros((len(uq), 3)); np.add.at(N, inv, tn.reshape(-1, 3).astype(np.float64)); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    vi = uq[:, 0]
    return dict(id=cid, name=name, grp=grp, skel=skel, tag=tag, d=d, P=P[vi], M=M[vi], N=N, UV=tuv.reshape(-1, 2)[first].astype(np.float64), VM=np.repeat(tm, 3)[first], W=W[vi],
                idx=inv.reshape(-1, 3), hair=hair, tmat=tm, mats=mats, src=vi)


# ------------------------------------------------------------------ pictures
def srgb2lin(a):
    a = np.asarray(a, dtype=np.float32) / 255; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def lin2srgb(a):
    a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055) * 255


def shrink(im, size):                       # box-average in linear light, then a touch of sharpening
    a = srgb2lin(np.asarray(im.convert('RGB'))); k = a.shape[0] // size if a.shape[0] % size == 0 else 0
    if k:
        a = a.reshape(size, k, size, k, 3).mean((1, 3))
        out = Image.fromarray(np.round(lin2srgb(a)).astype(np.uint8))
    else:
        out = im.convert('RGB').resize((size, size), Image.LANCZOS)
    return out.filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=1))


def lab(rgb):
    l = srgb2lin(rgb); m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]], np.float32)
    x = l @ m.T / np.array([0.9505, 1.0, 1.089], np.float32); f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def bleed(rgb, mask):                       # push edge colours outwards into the empty parts so blurred copies never pick up black
    rgb = rgb.astype(np.float32); w = mask.astype(np.float32); levels = []
    a, m = rgb * w[..., None], w
    while min(a.shape[:2]) > 1:
        levels.append((a, m)); h, v = (a.shape[0] + 1) // 2, (a.shape[1] + 1) // 2
        A = np.zeros((h * 2, v * 2, 3), np.float32); MM = np.zeros((h * 2, v * 2), np.float32); A[:a.shape[0], :a.shape[1]] = a; MM[:a.shape[0], :a.shape[1]] = m
        a = A.reshape(h, 2, v, 2, 3).sum((1, 3)); m = MM.reshape(h, 2, v, 2).sum((1, 3)); s = np.maximum(m, 1); a /= s[..., None]; m = m / s
    up = a / np.maximum(m, 1e-6)[..., None]
    for a, m in reversed(levels):
        u = np.repeat(np.repeat(up, 2, 0), 2, 1)[:a.shape[0], :a.shape[1]]
        up = np.where(m[..., None] > 1e-3, a / np.maximum(m, 1e-3)[..., None], u); up = np.where(m[..., None] > 0.999, up, up * m[..., None] + u * (1 - m[..., None]))
    return np.clip(up, 0, 255)


CLS = {'torso': 1, 'arm': 2, 'hand': 3, 'leg': 4, 'foot': 5}


def bone_class(n):
    if 'Thigh' in n or 'Calf' in n: return 4
    if 'Foot' in n or 'Toe' in n: return 5
    if 'UpperArm' in n or 'Forearm' in n: return 2
    if 'Hand' in n or 'Finger' in n or 'Tips' in n or 'Thumb' in n: return 3
    return 1


def garment_mask(p, body, S):
    """-> (S,S) float: +1 top, -1 bottoms, 0 leave alone; plus the average linear brightness of both garments"""
    tag = p['tag']; cls = np.array([bone_class(n) for n in BN]); vc = cls[p['W'].argmax(1)]
    bi = p['mats'].index('body'); sel = p['tmat'] == bi
    # one class per patch of cloth (connected in the picture)
    ix = p['idx'][sel]; par = np.arange(len(p['P']))

    def root(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    for a, b, c in ix:
        ra, rb, rc = root(a), root(b), root(c); par[rb] = ra; par[root(rc)] = ra
    lab_im = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(lab_im)
    tc = np.array([np.bincount(vc[t], minlength=6).argmax() for t in ix])
    uv = p['UV'] * [S, -S] + [0, S]
    ymid = p['P'][ix].mean(1)[:, 1]; hip = p['J'][BN.index('L Thigh')][1]
    for t, c in zip(ix, tc):
        q = [tuple(uv[v]) for v in t]; dr.polygon(q, fill=int(c), outline=int(c))
    L = np.asarray(lab_im).copy()
    # trousers are drawn as "leg" patches whose waist follows the pelvis/spine: hand those triangles to the bottoms by patch
    isl = np.array([root(t[0]) for t in ix]); e1, e2 = uv[ix[:, 1]] - uv[ix[:, 0]], uv[ix[:, 2]] - uv[ix[:, 0]]; area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
    isl_im = Image.new('I', (S, S), 0); di = ImageDraw.Draw(isl_im); kinds = {}
    for r in np.unique(isl):
        s = isl == r; w = np.bincount(tc[s], weights=area[s], minlength=6); kinds[r] = int(w.argmax()) if w.sum() > 0 else 0
        if kinds[r] == 1 and w[4] > 0.35 * w.sum() and p['P'][ix[s]].mean() < hip: kinds[r] = 4
    for t, r in zip(ix, isl):
        q = [tuple(uv[v]) for v in t]; di.polygon(q, fill=kinds[r], outline=kinds[r])
    K = np.asarray(isl_im).copy()
    rgb = np.asarray(body.convert('RGB').resize((S, S), Image.LANCZOS)); X = lab(rgb)
    skin_ref = X[(L == 3)] if (L == 3).any() else X[:1]
    skin = np.median(skin_ref, 0)

    def garment(where, bare, pattern, core, tight):
        if where.sum() < 50: return np.zeros((S, S), np.float32), 0.2
        Y = X[where & core] if (where & core).sum() > 200 else X[where]
        # most common colour: densest cell of a coarse histogram, then the median around it
        q = np.round(Y / [12, 9, 9]).astype(int); u, n = np.unique(q, axis=0, return_counts=True)
        main = np.median(Y[(np.abs(Y - u[n.argmax()] * np.array([12, 9, 9])) < [18, 12, 12]).all(1)], 0)
        dc = np.hypot(X[..., 1] - main[1], X[..., 2] - main[2]); dl = np.abs(X[..., 0] - main[0])
        m = where.astype(np.float32)
        if not pattern:
            m = m * np.clip(1.6 - np.maximum(dc / (8 if tight else 15), dl / (26 if tight else 42)), 0, 1)
        if bare:                                                   # bare arms / legs on the same patch: nearest of cloth and skin wins
            ds = np.hypot(X[..., 1] - skin[1], X[..., 2] - skin[2]) + 0.25 * np.abs(X[..., 0] - skin[0]); dg = dc + 0.25 * dl
            if pattern: dg = np.minimum(dg, 12)
            m = m * (ds > dg * 1.05)
        im = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)); m = np.asarray(im, np.float32) / 255
        lum = srgb2lin(rgb) @ np.array([0.2126, 0.7152, 0.0722], np.float32); mean = float((lum * m).sum() / max(m.sum(), 1e-3))
        return m, mean
    top_where = ((K == 1) | (K == 2)) & (L != 3); bot_where = (K == 4) & (L != 5) & (L != 3)
    if tag.get('dress'): top_where = top_where | bot_where           # one long garment
    bare = tag.get('bare', '')
    mt, lt = garment(top_where, 'a' in bare, tag.get('pattern', 0), K == 1, tag.get('tight')) if tag.get('top') else (np.zeros((S, S), np.float32), 0.2)
    mb, lb = garment(bot_where, 'l' in bare, 0, K == 4, 0) if tag.get('bottom') else (np.zeros((S, S), np.float32), 0.2)
    m = np.where(mt >= mb, mt, -mb)
    # carry on past the patch edges, so blurred copies for far away don't lose the colour change
    im = np.repeat(((m + 1) * 127.5)[..., None], 3, 2); m = bleed(im, coverage(p, 'body', S))[..., 0] / 127.5 - 1
    return m, lt, lb


PAD = 3


def rects(sz):                              # x, y, size of body / head / hair inside the tile
    b, h, o = sz; return {'body': (0, 0, b), 'head': (0, b, h), 'opacity': (h, b, o)}, (b, b + max(h, o))


def paste_pad(tile, im, r):
    x, y, s = r; a = np.asarray(im)
    tile[y:y + s, x:x + s] = np.pad(a, [(PAD, PAD), (PAD, PAD)] + [(0, 0)] * (a.ndim - 2), 'edge')


def paint_out(im, marks):                   # cover small printed marks with the cloth next to them; marks: (x, y, w, h) in 2048 px
    a = np.asarray(im).copy().astype(np.float32)
    for x, y, w, h in marks:
        m = np.ones(a.shape[:2], bool); m[y:y + h, x:x + w] = False; pad = 24
        ys, xs = slice(max(0, y - pad), y + h + pad), slice(max(0, x - pad), x + w + pad)
        a[ys, xs] = bleed(a[ys, xs], m[ys, xs])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def to_rgb(X):                               # Lab back to 8-bit colour
    fy = (X[..., 0] + 16) / 116; f = np.stack([fy + X[..., 1] / 500, fy, fy - X[..., 2] / 200], -1); t = np.where(f > 0.206893, f ** 3, (f - 16 / 116) / 7.787) * np.array([0.9505, 1.0, 1.089])
    m = np.linalg.inv(np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])); return np.clip(np.round(lin2srgb(t @ m.T)), 0, 255).astype(np.uint8)


def turn(im, pick, hue=None, dh=0.0, c=1.0, l=1.0):   # change one family of colours; pick(L, chroma, hue in degrees) -> 0..1, how much of the change a pixel gets
    X = lab(np.asarray(im)).astype(np.float64); C, h = np.hypot(X[..., 1], X[..., 2]), np.degrees(np.arctan2(X[..., 2], X[..., 1])); w = np.clip(pick(X[..., 0], C, h), 0, 1)
    h2 = np.radians(h + dh if hue is None else np.full_like(h, hue)); Y = np.stack([X[..., 0] * l, C * c * np.cos(h2), C * c * np.sin(h2)], -1); return Image.fromarray(to_rgb(X + (Y - X) * w[..., None]))


def ramp(v, a, b): return np.clip((v - a) / (b - a), 0, 1)


def coverage(p, mat, S=1024, only=None):     # which parts of a picture are used by the body (only: one kind of body part, see bone_class)
    im = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(im); uv = p['UV'] * [S, -S] + [0, S]; vc = np.array([bone_class(n) for n in BN])[p['W'].argmax(1)]
    for t in p['idx'][p['tmat'] == p['mats'].index(mat)]:
        if only and not (vc[t] == only).all(): continue
        q = [tuple(uv[v]) for v in t]; dr.polygon(q, fill=255, outline=255)
    return np.asarray(im.filter(ImageFilter.MaxFilter(3))) > 0


def filled(im, cov):                        # unused parts take the colour of the nearest cloth or skin: no dark seams far away, and it packs smaller
    S = cov.shape[0]; a = np.asarray(im.convert('RGB').resize((S, S), Image.BOX)); return Image.fromarray(bleed(a, cov).astype(np.uint8))


def pictures(job):
    p, root, sz = job
    R, (TW, TH) = rects(sz); g, n = p['grp'], p['name']
    body = Image.open(find_tex(root, g, n, 'body_color')).convert('RGB'); head = Image.open(find_tex(root, g, n, 'head_color')).convert('RGB')
    if p['tag'].get('marks'): body = paint_out(body, p['tag']['marks'])
    if p['tag'].get('skin'):                                     # a few pictures were taken in very warm light: (hue change, colour strength)
        dh, c = p['tag']['skin']; skin = lambda L, C, h: ramp(C, 12, 20) * ramp(h, 25, 38) * ramp(h, 88, 78); head = turn(head, skin, dh=dh, c=c)
        hands = np.asarray(Image.fromarray(coverage(p, 'body', 1024, 3)).resize(body.size)) > 0; body = turn(body, lambda *v: skin(*v) * hands, dh=dh, c=c)
    if p['tag'].get('medic'): body = turn(body, lambda L, C, h: ramp(C, 8, 20) * ramp(np.abs(h + 70), 55, 40), hue=158, c=0.40, l=0.84)      # British ambulance green
    mask, lt, lb = garment_mask(p, body, 512); fine = ImageFilter.UnsharpMask(0.8, 40, 1); col = np.zeros((TH, TW, 3), np.uint8)
    for im, k in ((body, 'body'), (head, 'head')):
        paste_pad(col, filled(im, coverage(p, k)).resize((R[k][2] - 2 * PAD,) * 2, Image.LANCZOS).filter(fine), R[k])
    s = sz[2] - 2 * PAD; small = np.full((2 * sz[2], sz[2]), 128, np.uint8)          # top half: what may be recoloured; bottom half: hair cut-out
    small[:sz[2]] = np.asarray(Image.fromarray(np.clip(np.round(mask * 127 + 128), 0, 255).astype(np.uint8)).resize((sz[2],) * 2, Image.BOX)); small[sz[2]:] = 0
    hair = find_tex(root, g, n, 'opacity_color')
    if hair and 'opacity' in p['mats']:
        o = np.asarray(Image.open(hair).convert('RGBA').resize((2048, 2048), Image.BOX)).astype(np.float32); al = o[..., 3] / 255; k = 4
        cs = (o[..., :3] * al[..., None]).reshape(512, k, 512, k, 3).sum((1, 3)); aw = al.reshape(512, k, 512, k).sum((1, 3))
        c5 = np.where(aw[..., None] > 0.5, cs / np.maximum(aw, 1e-3)[..., None], 0); c5 = bleed(c5, aw > 0.5 * k)
        paste_pad(col, Image.fromarray(c5.astype(np.uint8)).resize((s, s), Image.LANCZOS), R['opacity'])
        paste_pad(small, Image.fromarray(o[..., 3].astype(np.uint8)).resize((s, s), Image.LANCZOS), (0, sz[2], sz[2]))
    else: col[R['opacity'][1]:, R['opacity'][0]:] = col[TH - 8, 8]
    # normal map: x, y of body and head at half size
    nw, nh = TW // 2, TH // 2; nor = np.full((nh, nw, 3), 128, np.uint8)
    for k, key in (('body', 'body_normal'), ('head', 'head_normal')):
        f = find_tex(root, g, n, key)
        if f:
            x, y, s = (v // 2 for v in R[k]); im = np.asarray(Image.open(f).convert('RGB').resize((s, s), Image.LANCZOS)).copy(); im[..., 2] = 128; nor[y:y + s, x:x + s] = im

    def webp(a, **k):
        f = io.BytesIO(); Image.fromarray(a).save(f, 'WEBP', method=6, **k); return f.getvalue()
    out = dict(col=webp(col, quality=74), alpha=webp(np.repeat(small[..., None], 3, 2), quality=55), nor=webp(nor, quality=62), lt=lt, lb=lb)
    m = np.asarray(Image.fromarray(small[:sz[2]]).resize((512, 512))); m = np.concatenate([m, np.full((TH - 512, 512), 128, np.uint8)]); m[TH - sz[2]:, 512 - sz[2]:] = small[sz[2]:]
    return p['id'], out, np.concatenate([col, np.repeat(m[..., None], 3, 2)], 1)


# ------------------------------------------------------------------ numbers
def zz(a): return ((a << 1) ^ (a >> 31)).astype(np.uint32)


def planes16(a):                            # differences along each column, low bytes then high bytes
    a = a.astype(np.int32); d = np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.int32)); z = zz(d).T.reshape(-1)
    assert z.max(initial=0) < 65536; return (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes()


def planes8(a):                             # byte columns, differences modulo 256
    a = a.astype(np.int32); d = np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.int32)) & 255; return d.T.reshape(-1).astype(np.uint8).tobytes()


def main():
    ap = argparse.ArgumentParser(); [ap.add_argument('--' + k, required=True) for k in ('npz', 'avatars', 'anim', 'work', 'meshopt', 'out')]
    ap.add_argument('--only', default=''); ap.add_argument('--clips', default='final'); ap.add_argument('--sizes', default='512,320,192'); ap.add_argument('--debug', default='')
    args = ap.parse_args(); sz = [int(v) for v in args.sizes.split(',')]
    cast = [c for c in CAST if (not args.only and not c[4].get('off')) or c[0] in args.only.split(',')]
    os.makedirs(args.work, exist_ok=True); [os.remove(f) for f in glob.glob(args.work + '/*.in.*') + glob.glob(args.work + '/*.lod.*')]
    people = [load_person(args, c) for c in cast]; skels = {}
    for p in people:
        J, R = skeleton(p['d']); p['J'] = J
        if p['skel'] not in skels: skels[p['skel']] = (J, R)
        else: assert np.abs(skels[p['skel']][0] - J).max() < 0.004, (p['id'], 'different skeleton', np.abs(skels[p['skel']][0] - J).max())
    # --- lighter versions
    for p in people:
        nv = len(p['P']); hd = np.isin(p['VM'], [i for i, m in enumerate(p['mats']) if m == 'head'])
        attr = np.concatenate([p['N'], p['UV'] * 1.0, p['M'] * 20], 1).astype(np.float32); parts = []; order = []; off = 0
        kid = 1.0
        for name, sel, targets, err, perm, chain in (
                ('head', (~p['hair']) & np.isin(p['tmat'], [i for i, m in enumerate(p['mats']) if m == 'head']), [1500, 520, 190, 60], [0.0012, 0.004, 0.012, 0.03], [0, 0, 0, 1], True),
                ('body', (~p['hair']) & ~np.isin(p['tmat'], [i for i, m in enumerate(p['mats']) if m == 'head']), [2300, 860, 340, 140], [0.0025, 0.007, 0.02, 0.05], [0, 0, 0, 1], True),
                ('hair', p['hair'], [int(min(520, p['hair'].sum() * 0.8)), int(min(200, p['hair'].sum() * 0.35)), 0, 0], [0.004, 0.012, 0, 0], [0, 1, 1, 1], True)):
            t = p['idx'][sel]; parts.append(dict(name=name, off=off * 3, count=len(t) * 3, targets=[int(x * kid) for x in targets], err=err, permissive=perm, chain=chain)); order.append(t); off += len(t)
        ix = np.concatenate(order).astype(np.uint32).reshape(-1)
        # the simplifier measures detail in metres: make the head count double so faces keep their shape
        pos = p['P'].copy(); pos[hd] *= 1.0
        json.dump(dict(nv=nv, na=attr.shape[1], ni=len(ix), parts=parts, weights=[0.35, 0.35, 0.35, 0.6, 0.6, 0.3, 0.3, 0.3]), open(f"{args.work}/{p['id']}.in.json", 'w'))
        open(f"{args.work}/{p['id']}.in.bin", 'wb').write(pos.astype(np.float32).tobytes() + attr.tobytes() + ix.tobytes())
    r = subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lods.mjs'), args.work, args.meshopt], capture_output=True, text=True); print(r.stdout[-9000:], r.stderr[-1500:])
    if r.returncode: sys.exit(1)
    # --- pictures (4 at a time)
    pics = {}
    with ProcessPoolExecutor(4) as ex:
        for i, out, dbg in ex.map(pictures, [({k: p[k] for k in ('id', 'grp', 'name', 'tag', 'P', 'UV', 'W', 'idx', 'tmat', 'mats', 'J')}, args.avatars, sz) for p in people]):
            pics[i] = out
            if args.debug: os.makedirs(args.debug, exist_ok=True); Image.fromarray(dbg).save(f'{args.debug}/{i}.jpg', quality=85)
    # --- pack
    R, tile = rects(sz); sect = []; pos = [0]

    def put(b):
        o = pos[0]; sect.append(b); pos[0] += len(b); return [o, len(b)]
    chars = []; stat = dict(geo=0, pic=0)
    for p in people:
        i = p['id']; lj = json.load(open(f'{args.work}/{i}.lod.json')); raw = open(f'{args.work}/{i}.lod.bin', 'rb').read(); remap, ix = np.frombuffer(raw[:lj['nv'] * 4], np.uint32), raw[lj['nv'] * 4:]
        used = lj['used']; src = np.full(used, -1, np.int64); ok = remap != 0xffffffff; src[remap[ok]] = np.nonzero(ok)[0]; assert (src >= 0).all()
        P, N, UV, M, W, VM = p['P'][src], p['N'][src], p['UV'][src], p['M'][src], p['W'][src], p['VM'][src]
        lo = P.min(0); span = (P.max(0) - lo).max(); qP = np.round((P - lo) / span * QP).astype(np.int32)
        r = np.array([R[p['mats'][m] if p['mats'][m] in R else 'body'] for m in VM], dtype=np.float64)
        uv = np.stack([r[:, 0] + PAD + UV[:, 0] * (r[:, 2] - 2 * PAD), r[:, 1] + PAD + (1 - UV[:, 1]) * (r[:, 2] - 2 * PAD)], 1) / tile; qU = np.clip(np.round(uv * QU), 0, QU).astype(np.int32)
        o4 = np.argsort(-W, 1)[:, :4]; w4 = np.take_along_axis(W, o4, 1); w4[w4 < 0.04] = 0; w4 /= w4.sum(1, keepdims=True); q4 = np.round(w4 * 63).astype(np.int32); q4[:, 0] += 63 - q4.sum(1); o4[q4 == 0] = 0
        mv = np.nonzero(np.linalg.norm(M, axis=1) > 0.0004)[0]; ms = float(np.abs(M).max()) if len(mv) else 1.0; qM = np.round(M[mv] / ms * 127).astype(np.int32)
        a = pos[0]
        c = dict(id=i, skel=p['skel'], nv=used, lo=[round(float(v), 5) for v in lo], span=round(float(span), 5), ms=round(ms, 5), nm=len(mv), lt=round(pics[i]['lt'], 4), lb=round(pics[i]['lb'], 4),
                 tag={k: v for k, v in p['tag'].items() if k in ('older', 'young', 'kid', 'marshal', 'medic', 'sport', 'top', 'bottom')}, lods=lj['info'],
                 pos=put(planes16(qP)), uv=put(planes16(qU)), nor=put(planes8(oct_encode(N))), bi=put(planes8(o4)), bw=put(planes8(q4[:, 1:])), mi=put(planes16(mv.reshape(-1, 1))), md=put(planes8(qM)), ix=put(ix), nc=lj['nc'])
        stat['geo'] += pos[0] - a; a = pos[0]
        c.update(col=put(pics[i]['col']), alpha=put(pics[i]['alpha']), nrm=put(pics[i]['nor'])); stat['pic'] += pos[0] - a; chars.append(c)
    clips = []; a = pos[0]
    for spec in CLIPS(args.anim, args.clips):
        h, blob = pack_clip(args.anim, spec, BN, BP, members, skels); h['data'] = put(blob); clips.append(h)
    stat['anim'] = pos[0] - a
    from clips import qmat                  # noqa: E402
    head = dict(v=1, q=[QP, QU, QN], tile=list(tile), rects={k: list(v) for k, v in R.items()}, pad=PAD, bones=BN, parents=BP,
                skels={k: dict(J=np.round(J, 5).reshape(-1).tolist(), R=np.round(qmat(Q), 5).reshape(-1).tolist()) for k, (J, Q) in skels.items()}, chars=chars, clips=clips)
    hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    data = b'PPL1' + struct.pack('<I', len(hj)) + hj + b''.join(sect); open(args.out, 'wb').write(data)
    import gzip
    body = b''.join(sect); z = lambda k: len(gzip.compress(b''.join(body[c[q][0]:c[q][0] + c[q][1]] for c in chars for q in k), 9)); gz = len(gzip.compress(data, 9))
    print('people', len(chars), 'clips', len(clips), 'raw', stat, 'header', len(hj), 'file', len(data), 'gz', gz, 'in page', gz * 4 // 3)
    print('gz each', {k: z([k]) // max(1, len(chars)) for k in ('pos', 'uv', 'nor', 'bi', 'bw', 'mi', 'md', 'ix', 'col', 'alpha', 'nrm')}, 'per person', z(['pos', 'uv', 'nor', 'bi', 'bw', 'mi', 'md', 'ix', 'col', 'alpha', 'nrm']) // max(1, len(chars)), 'moves', len(gzip.compress(b''.join(body[c['data'][0]:c['data'][0] + c['data'][1]] for c in clips), 9)))


if __name__ == '__main__':
    main()
