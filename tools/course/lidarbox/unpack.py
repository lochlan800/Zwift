#!/usr/bin/env python3
"""Turn what the LiDAR drop-box page saved back into 1 m GeoTIFFs (see make.py).

Usage:  HORBURY_AREA=middleton python3 -I tools/course/lidarbox/unpack.py --out DIR saved-file [saved-file ...]
The saved files are the page's `parts` and `chunks` collections: any text with one JSON object per line, or one JSON
value; every object holding {part, i, d} is a chunk and every one holding {product, box, sha} is a part's header.
Every part is checked against its SHA-256. Then: python3 -I tools/import_lidar_zip.py DIR/*.tif
"""
import argparse
import base64
import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from import_lidar_zip import write_tile  # noqa: E402

NOD = -1000000


def decode(gz, w, h):
    n = w * h
    if gzip_size(gz) != 3 * n: raise ValueError("wrong size")
    b = np.frombuffer(gzip.decompress(gz), np.uint8).astype(np.int64)
    z = b[:n] | (b[n:2 * n] << 8) | (b[2 * n:] << 16)
    d = np.where(z & 1, -(z >> 1) - 1, z >> 1).reshape(h, w)
    d[:, 0] = np.cumsum(d[:, 0])            # the first cell of a row steps from the one above it
    return np.cumsum(d, axis=1)


def gzip_size(gz): return int.from_bytes(gz[-4:], "little")


def walk(v, parts, chunks):
    if isinstance(v, list):
        for x in v: walk(x, parts, chunks)
    elif isinstance(v, dict):
        if {"part", "i", "d"} <= v.keys(): chunks[(v["part"], int(v["i"]))] = v["d"]
        elif {"product", "box", "sha", "n"} <= v.keys(): parts[f"{v['product']}_{'_'.join(map(str, v['box']))}"] = v
        else:
            for x in v.values(): walk(x, parts, chunks)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("files", nargs="+")
    a = ap.parse_args(); out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    parts, chunks = {}, {}
    for f in a.files:
        t = Path(f).read_text()
        try: walk(json.loads(t), parts, chunks); continue
        except ValueError: pass
        for line in t.splitlines():
            if line.lstrip()[:1] in "{[":
                try: walk(json.loads(line), parts, chunks)
                except ValueError: pass
    bad = 0
    by_part = {}
    for (p, i), d in chunks.items(): by_part.setdefault(p, {})[i] = d
    for key, h in sorted(parts.items()):
        e0, n0, e1, n1 = (int(x) for x in h["box"]); w, hh = e1 - e0, n1 - n0
        if h["product"] not in ("dtm", "dsm") or not (0 < w <= 5000 and 0 < hh <= 5000): print("skip", key); bad += 1; continue
        gz = next((g for c in by_part.values() if all(i in c for i in range(h["n"]))
                   for g in [b"".join(base64.b64decode(c[i]) for i in range(h["n"]))] if hashlib.sha256(g).hexdigest() == h["sha"]), None)
        if gz is None: print(f"{key}: NOT COMPLETE (needs {h['n']} pieces)"); bad += 1; continue
        g = decode(gz, w, hh); z = np.where(g == NOD, np.nan, g / 100).astype(np.float32)
        write_tile(out / f"{key}.tif", np.where(np.isnan(z), -3.4028235e38, z), e0, n0, hh)
        print(f"{key}: {w}x{hh} m, {np.nanmin(z):.2f} to {np.nanmax(z):.2f} m, {np.isnan(z).mean() * 100:.2f}% empty")
    sys.exit(1 if bad or not parts else 0)


if __name__ == "__main__":
    main()
