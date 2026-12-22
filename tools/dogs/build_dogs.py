"""Shapes, paints and packs the four dogs into the small file the game loads: src/people/dogs.bin
     python build_dogs.py <dog_skin.skn> <work dir> <path to meshoptimizer package> <out file>
   The hound is from dm_control, Copyright 2020 The dm_control Authors, Apache License 2.0 (docs/third-party.md); breeds, coats, eyes and collars are ours.
   * every breed uses the same triangles, picture places and bones: only the points move
   * three versions (near, middle, far) share one list of points, the far version's first (tools/rider/levels.mjs)"""
import gzip, io, json, os, struct, subprocess, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..', 'rider')]
import base, breeds, coats
from base import ID, unit, normals
from pack import oct8, cols16, cols8        # tools/rider/pack.py

QP, QU, QN, QW = 16383, 8191, 127, 255
TARGET, STRAY = (6200, 2000, 560), (0.0009, 0.0035, 0.0100)      # triangles wanted, and how far (m) a version may stray to get there
FUR, SKIN, EYE, MOUTH, COLLAR = 0, 0, 1, 2, 3
WIDE = dict(labrador=0.024, lurcher=0.036, shepherd=0.026, terrier=0.013); AT = dict(labrador=0.62, lurcher=0.80, shepherd=0.66, terrier=0.62)      # collar: width, and where it sits between the two neck joints


def collar(d, name, P, J, seg=24):                # a band that follows the neck: shoot outwards from its middle
    c = J[ID['neck1']] + (J[ID['neck2']] - J[ID['neck1']]) * AT[name]; a = unit(J[ID['head']] - J[ID['neck1']]); u = np.array([1.0, 0, 0]); v = np.cross(a, u); F = d.T[~d.mouthF]; q = P[F]; near = np.abs(((q.mean(1) - c) @ a)) < 0.09; q = q[near]; rows = []
    for off in (-0.5, 0.5):
        o = c + a * off * WIDE[name]; r = []
        for k in range(seg):
            b = 2 * np.pi * k / seg; w = np.cos(b) * u + np.sin(b) * v; e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; h = np.cross(np.broadcast_to(w, e2.shape), e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-14; f = np.where(ok, 1 / np.where(ok, det, 1), 0); s = o - q[:, 0]; x = f * (s * h).sum(1); g = np.cross(s, e1); y = f * (g @ w); t = f * (e2 * g).sum(1); hit = ok & (x >= -1e-6) & (y >= -1e-6) & (x + y <= 1 + 1e-6) & (t > 0.005) & (t < 0.16); r.append(t[hit].min() if hit.any() else np.nan)
        r = np.array(r); i = np.arange(seg); g = ~np.isnan(r); r = np.interp(i, i[g], r[g], period=seg); r = np.maximum(r, (np.roll(r, 1) + np.roll(r, -1)) / 2); rows.append((o, r))
    s = breeds.BREEDS[name]['size']; pts = []; W = lambda b: np.cos(b) * u + np.sin(b) * v
    for (o, r), lift in ((rows[0], 0.0), (rows[0], 0.0034), (rows[1], 0.0034), (rows[1], 0.0)): pts += [o + W(2 * np.pi * k / seg) * (r[k] + (lift + (0.0045 if name == 'shepherd' else 0.0012)) * (0.55 + 0.45 * s)) for k in range(seg)]
    f = [];
    for row in range(3):
        for k in range(seg): p, n = row * seg + k, row * seg + (k + 1) % seg; f += [(p, n, p + seg), (n, n + seg, p + seg)]
    return np.array(pts), np.array(f), (c, a)


def soften(d, steps=44):                          # let trunk, shoulders and thighs flow into each other: the hound's own joins fold sharply when a leg swings far
    A = base.averager(d.T, len(d.V)); W = d.W.copy(); core = W[:, [ID[k] for k in ('chest', 'loin', 'hips', 'neck1', 'neck2', 'scapL', 'armL', 'thighL', 'scapR', 'armR', 'thighR')]].sum(1); m = (0.5 * base.smooth(0.6, 1.0, core) * (d.lab != -1) * (d.lab != 99) * (d.lab != 60))[:, None]
    for _ in range(steps): W = W * (1 - m) + (A @ W) * m
    return W / W.sum(1, keepdims=True)


def main(path, work, meshopt, out):
    os.makedirs(work, exist_ok=True); d = base.Dog(path); names = list(breeds.BREEDS); shapes = {n: breeds.shape(d, n) for n in names}; WS = soften(d); from scipy.spatial import cKDTree
    # points of the game: a place on the body and its place in the picture (none inside the mouth)
    F = d.F; mouth = np.repeat(d.mouthF[:, None], 3, 1).ravel(); c = F.ravel(); j = d.of[c]; uv = np.round(d.UV[c] * 16384).astype(np.int64); uv[mouth] = -1; key = np.c_[j, uv]; _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.reshape(-1, 3); j0 = j[first]; UV = np.where(mouth[first][:, None], 0.0, d.UV[c[first]]); UV[:, 1] = np.where(mouth[first], 0, 1 - UV[:, 1]); part = np.where(mouth[first], MOUTH, np.where(d.eye[c[first]], EYE, FUR)); W = WS[j0]
    PP = {n: shapes[n][0][j0] for n in names}; NN = {n: normals(shapes[n][0], d.T)[j0] for n in names}; rings = {n: collar(d, n, *shapes[n]) for n in names}; m = len(j0); k = len(rings[names[0]][0]); fc = rings[names[0]][1]
    for n in names:                                # hard edges on the band: its four rows look outwards, up or down the neck
        q, f, (cc, a) = rings[n]; o = unit((q - cc) - ((q - cc) @ a)[:, None] * a); side = np.repeat([-0.55, -0.25, 0.25, 0.55], k // 4)[:, None] * a; PP[n] = np.r_[PP[n], q]; NN[n] = np.r_[NN[n], unit(o + side)]
    lab = names[0]; own = np.flatnonzero(~np.isin(d.lab, [-1, 99])); near = own[cKDTree(shapes[lab][0][own]).query(rings[lab][0])[1]]; w = WS[near].reshape(4, -1, WS.shape[1]); w = np.stack([w[1], w[1], w[2], w[2]]); w = (np.roll(w, 1, 1) + 2 * w + np.roll(w, -1, 1)) / 4; W = np.r_[W, w.reshape(k, -1)]; UV = np.r_[UV, np.zeros((k, 2))]; part = np.r_[part, np.full(k, COLLAR)]; n = len(part)
    skin = I[~np.isin(part[I[:, 0]], [EYE])]; eyes = I[part[I[:, 0]] == EYE]; ix = np.concatenate([skin, eyes, fc + m]).astype(np.uint32)
    # an error on the head counts more, and the other breeds' shapes count as much as the first one's
    P0 = PP[lab]; H = W[:, [ID['head'], ID['jaw'], ID['earL'], ID['earR']]].sum(1)[:, None]; attr = np.concatenate([PP[b] * (1.7 if b == 'terrier' else 1.0) for b in names[1:]] + [P0 * H * 1.6, NN[lab], UV], 1).astype(np.float32); weights = [0.75] * 9 + [1.0] * 3 + [0.0030] * 3 + [0.16] * 2
    h = dict(nv=n, na=attr.shape[1], ni=int(ix.size), parts=[dict(name=nm, off=o * 3, count=len(q) * 3, targets=t, err=e, painted=nm == 'skin', weights=weights) for nm, q, o, t, e in (('skin', skin, 0, list(TARGET), list(STRAY)), ('eyes', eyes, len(skin), [180, 64, 24], [0.0002, 0.0012, 0.004]), ('collar', fc, len(skin) + len(eyes), [144, 72, 36], [0.0004, 0.003, 0.012]))])
    json.dump(h, open(work + '/levels.in.json', 'w')); open(work + '/levels.in.bin', 'wb').write(P0.astype(np.float32).tobytes() + attr.tobytes() + ix.tobytes()); r = subprocess.run(['node', HERE + '/../rider/levels.mjs', work, meshopt], capture_output=True, text=True); print(r.stdout, r.stderr[-1500:])
    q = json.load(open(work + '/levels.out.json')); raw = open(work + '/levels.out.bin', 'rb').read(); remap = np.frombuffer(raw[:4 * n], np.uint32); order = np.zeros(q['used'], int); u = np.flatnonzero(remap != 0xffffffff); order[remap[u]] = u
    # pictures: hair, and eight coat patterns side by side
    pic, _ = coats.picture(d, 1024, lambda *a: None); im = Image.fromarray((pic * 255).round().astype(np.uint8)); C = coats.coats(d); f = coats.fields(d, 256); tiles = np.zeros((512, 1024, 3))
    for i, b in enumerate(names):
        for p in (0, 1): tiles[p * 256:p * 256 + 256, i * 256:i * 256 + 256] = coats.spread(f['g'](C[b][p]), f['m'], 10)
    def webp(x, qq): b = io.BytesIO(); x.save(b, 'WEBP', quality=qq, method=6); return b.getvalue()
    blob = dict(fur=webp(im.resize((768, 768), Image.LANCZOS), 74), coats=webp(Image.fromarray((np.clip(tiles, 0, 1) * 255).round().astype(np.uint8)), 78)); im.save(work + '/fur.png'); Image.fromarray((tiles * 255).round().astype(np.uint8)).save(work + '/coats.png')
    w = W[order]; o = np.sort(np.argsort(-w, 1)[:, :4], 1); ww = np.take_along_axis(w, o, 1); ww = np.where(ww < 0.01, 0, ww); s = np.argsort(ww <= 0, 1, kind='stable'); o, ww = np.take_along_axis(o, s, 1), np.take_along_axis(ww, s, 1); ww /= ww.sum(1, keepdims=True); o = np.where(ww > 0, o, o[:, :1])
    blob.update(uv=cols16(np.round(np.clip(UV[order], 0, 1) * QU).astype(int)), bi=cols8(o), bw=cols8(np.round(ww[:, 1:] * QW).astype(int)), part=cols8(part[order][:, None]), ix=raw[4 * n:]); head = []
    for b in names:
        P = PP[b][order]; lo = P.min(0); span = float(np.ptp(P, axis=0).max()); blob['p_' + b] = cols16(np.round((P - lo) / span * QP).astype(int)); blob['n_' + b] = cols8(oct8(NN[b][order])); J = shapes[b][1]; cc, a = rings[b][2]; g = lambda M: [round(float(v), 4) for v in np.ravel(M)]; tip = lambda e: g([shapes[b][0][(d.W[:, ID['toesFL' if e else 'toesHL']] > 0.5)][:, 2].max()])[0]
        head.append(dict(name=b, lo=g(lo), span=round(span, 5), J=g(J), shut=round(float(breeds.BREEDS[b]['shut']), 4), tall=g([P[:, 1].max()])[0], tip=[tip(1), tip(0)], ring=g(cc + a * WIDE[b] * 0.2), dir=g(a), coats=[[p[0], *[g(coats.tolin(x)) for x in p[1:4]], p[4]] for p in coats.PALETTE[b]]))
    data = b''; at = {}
    for key_, b in blob.items(): at[key_] = [len(data), len(b)]; data += b
    hd = json.dumps(dict(q=[QP, QU, QN, QW], nv=len(order), nc=q['nc'], upto=q['upto'], lods=[[i['lod'], i['count']] for i in q['info']], bones=base.NAME, parent=[int(x) for x in base.PARENT], breeds=head, blobs=at), separators=(',', ':')).encode()
    with open(out, 'wb') as fo: fo.write(b'DOG1' + struct.pack('<I', len(hd)) + hd + data)
    print({k_: '%.1f (%.1f)' % (b[1] / 1024, len(gzip.compress(data[b[0]:b[0] + b[1]], 9)) / 1024) for k_, b in at.items()}, 'KB; total', os.path.getsize(out) // 1024, 'squeezed', len(gzip.compress(open(out, 'rb').read(), 9)) // 1024)


if __name__ == '__main__': main(*sys.argv[1:5])
