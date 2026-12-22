"""Paints the rider's pictures: skin from the library photographs, the kit drawn on top by place on the body, folds and seams as surface directions.
Every value is worked out per pixel from where that pixel sits on the standing body, so lines stay crisp whatever the mesh does."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import ras, cloth as cl
from kit import smooth, POCKET
from pose_body import rotq

W, H, HS = 1024, 1536, 512                                                    # picture: body 1024 x 1024 on top, head 512 x 512 lower left, hard parts lower right
FONT = [f for f in ('/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(f)][0]


def lin(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def tolin(a): a = np.asarray(a, np.float32) / 255; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def tosrgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


ORANGE, DEEP, NAVY, INK, YELLOW, WHITE, SOCK, GLOVE = (lin(c) for c in ('#e8501f', '#c2331c', '#1d2647', '#14182b', '#f6b93b', '#f3f2ee', '#ecebe6', '#1b1c20'))


def atlas_uv(UV, mat): u, v = UV[..., 0], 1 - UV[..., 1]; hd = (mat == 0)[:, None]; return np.stack([np.where(hd, u * HS, u * W), np.where(hd, W + v * HS, v * W)], -1)      # -> pixels


def noise(p, f, seed=0):                      # smooth value noise in space
    q = p * f + 17.3 * seed; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); o = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[..., 0] + dx) * 73856093 ^ (i[..., 1] + dy) * 19349663 ^ (i[..., 2] + dz) * 83492791 ^ seed * 2654435761) & 0xffffffff; h = (h * 1103515245 + 12345) & 0x7fffffff; h = ((h >> 7) * 48271 % 65521) / 65521
                o = o + h * (t[..., 0] if dx else 1 - t[..., 0]) * (t[..., 1] if dy else 1 - t[..., 1]) * (t[..., 2] if dz else 1 - t[..., 2])
    return o


def stamp(text, size=260, track=0.06):        # word as a picture 0..1, cropped
    f = ImageFont.truetype(FONT, size); w = [f.getlength(c) for c in text]; im = Image.new('L', (int(sum(w) + size * track * len(text)) + size, size * 2), 0); d = ImageDraw.Draw(im); x = size // 3
    for c, l in zip(text, w): d.text((x, size // 3), c, font=f, fill=255); x += l + size * track
    return np.asarray(im.crop(im.getbbox()), np.float32) / 255


def put(st, u, v, w, h):                      # sample a word: u, v = metres from its middle, reading direction and up; w = width, h = height
    a = (u / w + 0.5) * st.shape[1] - 0.5; b = (0.5 - v / h) * st.shape[0] - 0.5; ok = (a > -1) & (b > -1) & (a < st.shape[1]) & (b < st.shape[0]); a, b = np.clip(a, 0, st.shape[1] - 1.001), np.clip(b, 0, st.shape[0] - 1.001); i, j = a.astype(int), b.astype(int); s, t = a - i, b - j
    return np.where(ok, (st[j, i] * (1 - s) + st[j, i + 1] * s) * (1 - t) + (st[j + 1, i] * (1 - s) + st[j + 1, i + 1] * s) * t, 0)


def openness(P, F, N, views=90, size=620, seed=2):   # how much sky every point sees (0..1), by drawing the figure from all round
    rng = np.random.default_rng(seed); k = np.arange(views) + 0.5; ph = np.arccos(1 - 2 * k / views); th = np.pi * (1 + 5 ** 0.5) * k; D = np.stack([np.sin(ph) * np.cos(th), np.cos(ph), np.sin(ph) * np.sin(th)], 1); c = (P.min(0) + P.max(0)) / 2; r = np.linalg.norm(P - c, axis=1).max() * 1.02; got = np.zeros(len(P)); tot = np.zeros(len(P)); del rng
    for d in D:
        a = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); Q = P - c; X, Y, Z = Q @ a, Q @ b, Q @ d; s = size / 2 / r; buf = np.full((size, size), -1e30); tid = np.full((size, size), -1, np.int32); u = np.zeros((size, size)); v = np.zeros((size, size))
        ras.fill(X * s + size / 2, Y * s + size / 2, Z, F, size, size, buf, tid, u, v); i, j = np.clip((X * s + size / 2).astype(int), 0, size - 1), np.clip((Y * s + size / 2).astype(int), 0, size - 1); w = np.maximum(N @ d, 0) * (1.0 if d[1] > -0.2 else 0.6); tot += w; got += w * (Z > buf[j, i] - 0.012)
    return got / np.maximum(tot, 1e-6)
