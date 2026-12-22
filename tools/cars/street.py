"""The street that shiny cars mirror: pictures of the game's own houses (taken squarely from the middle of the road, 16 pixels a metre, a second one with a pink sky) joined into one endless strip.
   street.py <folder> <out.webp> name:from:to ...      made with: 40_r:0:1024 100_r:20:600"""
import sys
import numpy as np
from PIL import Image

folder, out, *parts = sys.argv[1:]; TOP, FOOT, MIX = 8, 232, 40; strips = []
for p in parts:
    n, a, b = p.split(':'); a, b = int(a), int(b); im = np.asarray(Image.open(f'{folder}/{n}.png').convert('RGB')).astype(float)[TOP:FOOT, a:b] / 255; m = np.asarray(Image.open(f'{folder}/{n}_m.png').convert('RGB')).astype(float)[TOP:FOOT, a:b] / 255
    pink = np.clip((np.minimum(m[..., 0], m[..., 2]) - m[..., 1] - 0.25) * 3, 0, 1); strips.append(np.dstack([im ** 2.2, 1 - pink]))
w = np.linspace(0, 1, MIX)[None, :, None]; row = strips[0]
for s in strips[1:]: row = np.concatenate([row[:, :-MIX], row[:, -MIX:] * (1 - w) + s[:, :MIX] * w, s[:, MIX:]], 1)
row = np.concatenate([row[:, -MIX:] * (1 - w) + row[:, :MIX] * w, row[:, MIX:-MIX]], 1); print('length', row.shape[1] / 16, 'm')
a = row[..., 3:]; fill = (row[..., :3] * a).sum((0, 1)) / a.sum(); rgb = np.where(a > 0.6, row[..., :3], fill); im = Image.fromarray((np.dstack([np.clip(rgb, 0, 1) ** (1 / 2.2), a[..., 0]]) * 255 + 0.5).astype(np.uint8), 'RGBA').resize((1024, 128), Image.LANCZOS); im.save(out, quality=52, alpha_quality=60, method=6, exact=True)
import os; print(os.path.getsize(out), 'bytes')
