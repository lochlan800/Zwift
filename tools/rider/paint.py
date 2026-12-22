"""Paints the rider's pictures: skin from the library photographs, the kit drawn on top by place on the body, folds and seams as surface directions.
Every value is worked out per pixel from where that pixel sits on the standing body, so lines stay crisp whatever the mesh does."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import ras
import cloth as cl
from kit import smooth, POCKET
from pose_body import rotq

W, H, SS = 1536, 2304, 2                                                      # drawn SS times larger, then averaged down
FONTS = '/usr/share/fonts/opentype/inter/InterDisplay-%s.otf'


def lin(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def tolin(a): a = np.asarray(a, np.float32) / 255; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def tosrgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


C = {k: lin(v).astype(np.float32) for k, v in dict(orange='#ea5420', deep='#b92f16', navy='#1a2344', ink='#12162a', yellow='#f7bb3a', white='#f1f1ee', sock='#eceae4', glove='#17181d', palm='#565a63', tape='#0b0c10', reflect='#b9bec6', foil='#d9a21f', teal='#1d8f8a', phone='#08090c').items()}


def noise(p, f, seed=0):                      # smooth value noise in space
    q = p * f + 17.3 * seed; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); o = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[..., 0] + dx) * 73856093 ^ (i[..., 1] + dy) * 19349663 ^ (i[..., 2] + dz) * 83492791 ^ seed * 2654435761) & 0xffffffff; h = (h * 1103515245 + 12345) & 0x7fffffff; h = ((h >> 7) * 48271 % 65521) / 65521
                o = o + h * (t[..., 0] if dx else 1 - t[..., 0]) * (t[..., 1] if dy else 1 - t[..., 1]) * (t[..., 2] if dz else 1 - t[..., 2])
    return o


def stamp(text, height, style='BlackItalic', track=0.03, size=300):   # word as a picture 0..1 (rows = letter height in metres at the drawing scale)
    f = ImageFont.truetype(FONTS % style, size); w = [f.getlength(c) for c in text]; im = Image.new('L', (int(sum(w) + size * track * len(text)) + size, size * 2), 0); d = ImageDraw.Draw(im); x = size // 3
    for c, l in zip(text, w): d.text((x, size // 3), c, font=f, fill=255); x += l + size * track
    im = im.crop(im.getbbox()); h = max(6, round(height / 0.00055)); im = im.resize((max(4, round(im.size[0] * h / im.size[1])), h), Image.LANCZOS); return np.asarray(im, np.float32) / 255


def put(st, u, v, h):                         # sample a word: u, v = metres from its middle, reading direction and up; h = letter height
    w = h * st.shape[1] / st.shape[0]
    a = (u / w + 0.5) * st.shape[1] - 0.5; b = (0.5 - v / h) * st.shape[0] - 0.5; ok = (a > -1) & (b > -1) & (a < st.shape[1]) & (b < st.shape[0]); a, b = np.clip(a, 0, st.shape[1] - 1.001), np.clip(b, 0, st.shape[0] - 1.001); i, j = a.astype(int), b.astype(int); s, t = a - i, b - j
    return np.where(ok, (st[j, i] * (1 - s) + st[j, i + 1] * s) * (1 - t) + (st[j + 1, i] * (1 - s) + st[j + 1, i + 1] * s) * t, 0)


def openness(P, F, N, views=90, size=620, seed=2):   # how much sky every point sees (0..1), by drawing the figure from all round
    rng = np.random.default_rng(seed); k = np.arange(views) + 0.5; ph = np.arccos(1 - 2 * k / views); th = np.pi * (1 + 5 ** 0.5) * k; D = np.stack([np.sin(ph) * np.cos(th), np.cos(ph), np.sin(ph) * np.sin(th)], 1); c = (P.min(0) + P.max(0)) / 2; r = np.linalg.norm(P - c, axis=1).max() * 1.02; got = np.zeros(len(P)); tot = np.zeros(len(P)); del rng
    for d in D:
        a = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); Q = P - c; X, Y, Z = Q @ a, Q @ b, Q @ d; s = size / 2 / r; buf = np.full((size, size), -1e30); tid = np.full((size, size), -1, np.int32); u = np.zeros((size, size)); v = np.zeros((size, size))
        ras.fill(X * s + size / 2, Y * s + size / 2, Z, F, size, size, buf, tid, u, v); i, j = np.clip((X * s + size / 2).astype(int), 0, size - 1), np.clip((Y * s + size / 2).astype(int), 0, size - 1); w = np.maximum(N @ d, 0) * (1.0 if d[1] > -0.2 else 0.6); tot += w; got += w * (Z > buf[j, i] - 0.012)
    return got / np.maximum(tot, 1e-6)


# ---------------------------------------------------------------------------------------------- drawing flat into the picture
def lay(uvp, F3, fields, box):
    """uvp: per face corner pixel places, fields: name -> per face corner values (n, 3, k). -> index of covered pixels (at SS scale, inside box) and the fields there"""
    x0, y0, w, h = box; Q = uvp.reshape(-1, 2) * SS - [x0 * SS, y0 * SS]; f = np.arange(len(Q)).reshape(-1, 3); tid, a, b = ras.raster(Q[:, 0], Q[:, 1], np.zeros(len(Q)), f, w * SS, h * SS); k = np.flatnonzero(tid >= 0); t, a, b = tid.ravel()[k], a.ravel()[k].astype(np.float32), b.ravel()[k].astype(np.float32); out = {}
    for n, v in fields.items():
        v = v.astype(np.float32); v = v[..., None] if v.ndim == 2 else v; r = v[t, 0] * (1 - a - b)[:, None] + v[t, 1] * a[:, None] + v[t, 2] * b[:, None]; out[n] = r[:, 0] if r.shape[1] == 1 else r
    return k, t, out


def tangents(P, F, uvp):                      # directions of the picture's x (right) and y (down) on the surface, and metres per pixel along them; per face
    e1, e2 = P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]; d1, d2 = uvp[:, 1] - uvp[:, 0], uvp[:, 2] - uvp[:, 0]; r = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; r = np.where(np.abs(r) < 1e-9, 1e-9, r)[:, None]
    T, B = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r, (e2 * d1[:, :1] - e1 * d2[:, :1]) / r; return T, B


def spread(im, have):                         # empty pixels take the nearest painted one
    from scipy.ndimage import distance_transform_edt
    i = distance_transform_edt(~have, return_distances=False, return_indices=True); return im[tuple(i)]


def down(a): h, w = a.shape[:2]; return a.reshape(h // SS, SS, w // SS, SS, -1).mean((1, 3))


def bake(box, k, t, P, F, uvp, N, ref, hgt, col, ao, rough, kind, lib=None):
    """what the pictures hold for one panel. k: covered pixels of the box (w, h) at SS scale, t: their faces; hgt: raised by (m); ref: the smooth direction the bumps are measured from; lib: small extra tilt (x, y, direction x, direction y)"""
    bw, bh = box; n = len(k); sq = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9); on = lambda v, d: sq(v - d * (v * d).sum(1, keepdims=True)); T, B = tangents(P, F, uvp); Tf, Bf = T[t], B[t]
    G = np.zeros(bw * bh * SS * SS, np.float32); G[k] = hgt; hv = np.zeros(len(G), bool); hv[k] = True; G = spread(G.reshape(bh * SS, -1), hv.reshape(bh * SS, -1)); gy, gx = np.gradient(G); gx, gy = gx.ravel()[k] * SS, gy.ravel()[k] * SS
    nf = np.cross(Tf, Bf); den = np.maximum((nf * nf).sum(1, keepdims=True), 1e-18); grad = (np.cross(Bf, nf) * gx[:, None] + np.cross(nf, Tf) * gy[:, None]) / den; gl = np.linalg.norm(grad, axis=1, keepdims=True); grad *= np.minimum(1, 0.9 / np.maximum(gl, 1e-9)); NN = N - grad
    if lib is not None: nx, ny, tt, bb = lib; NN = N * np.sqrt(np.maximum(0.05, 1 - nx * nx - ny * ny))[:, None] + on(tt, N) * nx[:, None] + on(bb, N) * ny[:, None] - grad
    NN = sq(NN); te = on(Tf, ref); be = on(Bf, ref); be = sq(be - te * (te * be).sum(1, keepdims=True)); tan = np.stack([(NN * te).sum(1), (NN * be).sum(1)], 1); under = (NN * ref).sum(1) < 0.05; tan[under] /= np.maximum(np.linalg.norm(tan[under], axis=1, keepdims=True), 1e-6) / 0.998; out = {}
    for a, v in (('cov', np.ones(n)), ('rgb', col), ('nor', NN), ('tan', tan), ('ao', ao), ('rough', rough), ('kind', np.broadcast_to(kind, n))): v = np.asarray(v, np.float32).reshape(n, -1); im = np.zeros((bh * SS * bw * SS, v.shape[1]), np.float32); im[k] = v; out[a] = down(im.reshape(bh * SS, bw * SS, -1))
    return out
