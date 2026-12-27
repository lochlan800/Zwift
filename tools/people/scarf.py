"""Repairs one person of the people pack (f06, the woman with the headscarf): dyes the white scarf and its fringe, and gives the two
distance versions a round head (build_pack.py's simplifier turned the scarf into a white point). Run it after build_pack.py.
    python3 scarf.py <src/people/cast.bin> <work dir> <path to meshoptimizer package> [colour, default 1f3a48]
Nobody else's data changes. scarf.mjs does the triangle work."""
import io, json, os, struct, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter

WHO, KEYS = 'f06', ('pos', 'uv', 'nor', 'bi', 'bw', 'mi', 'md', 'ix', 'col', 'alpha', 'nrm', 'data')
pack, work, mesh = sys.argv[1:4]; colour = sys.argv[4] if len(sys.argv) > 4 else '1f3a48'
rgb = np.array([int(colour[i:i + 2], 16) for i in (0, 2, 4)], np.float32); os.makedirs(work, exist_ok=True)
d = open(pack, 'rb').read(); assert d[:4] == b'PPL1'; n = struct.unpack('<I', d[4:8])[0]; head = json.loads(d[8:8 + n]); base = 8 + n
who = next(c for c in head['chars'] if c['id'] == WHO); cut = lambda r: d[base + r[0]:base + r[0] + r[1]]

# --- the picture: cloth is every light grey spot of the head part, apart from teeth and eyes (lower left corner)
im = Image.open(io.BytesIO(cut(who['col']))).convert('RGB'); A = np.asarray(im).astype(np.float32); H, W = A.shape[:2]; top = head['rects']['head'][1]
mx, mn = A.max(2), A.min(2); sat = (mx - mn) / np.maximum(mx, 1); y, x = np.mgrid[0:H, 0:W]; ramp = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1)
m = (1 - ramp(0.13, 0.25, sat)) * ramp(60, 95, mx) * (y >= top)
for x1, y0 in ((37, 708), (48, 743), (64, 772), (112, 786)): m[(y > y0) & (x < x1)] = 0
m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255 * (y >= top)
lum = A @ np.array([.2126, .7152, .0722], np.float32); bright = (m > 0.9) & (lum > 200)
if not bright.any(): sys.exit('the scarf is not white any more: nothing to do')
k = np.clip(lum / np.median(lum[bright]), 0, 1.12); k = np.where(x < 320, 1 - (1 - k) * 1.35, k)          # dark cloth hides folds: a little deeper
B = A * (1 - m[..., None]) + rgb * np.clip(k, 0.25, 1.12)[..., None] * m[..., None]
f = io.BytesIO(); Image.fromarray(np.clip(B + 0.5, 0, 255).astype(np.uint8)).save(f, 'WEBP', method=6, quality=78)

# --- the triangles
Image.fromarray((m * 255).astype(np.uint8)).save(os.path.join(work, 'cloth.pgm'))
subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'scarf.mjs'), pack, WHO, work, mesh], check=True)
lists = json.load(open(os.path.join(work, 'lists.json'))); new = {tuple(who['ix']): open(os.path.join(work, 'lists.bin'), 'rb').read(), tuple(who['col']): f.getvalue()}
who['nc'], who['lods'] = lists['nc'], lists['lods']

# --- write the pack again, everything else as it was
refs = []


def walk(o):
    for key, v in (o.items() if isinstance(o, dict) else enumerate(o) if isinstance(o, list) else ()):
        if key in KEYS and isinstance(v, list) and len(v) == 2: refs.append(v)
        else: walk(v)


walk(head['chars']); walk(head['clips']); refs.sort(key=lambda r: r[0]); assert base + sum(r[1] for r in refs) == len(d); at, out = 0, []
for r in refs:
    b = new.get(tuple(r)) or cut(r); r[0], r[1] = at, len(b); at += len(b); out.append(b)
hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4)
open(pack, 'wb').write(b'PPL1' + struct.pack('<I', len(hj)) + hj + b''.join(out)); print('pack', len(d), '->', 8 + len(hj) + at)
