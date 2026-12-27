#!/usr/bin/env python3
"""Heights of the land round about, for the far hills (src/world/farland.js).

Reads the free one-degree height tiles of the public "Terrain Tiles" collection (skadi/N53/N53W002.hgt.gz ...) and writes one
small grid for all rides: West Yorkshire from E 398 to 462 km and N 392 to 456 km, a height every 200 m, in steps of 2.5 m.

    python3 -I tools/farland.py <folder with the .hgt.gz files> src/data/far.bin

Row 0 is the north edge, column 0 the west edge. Every value is stored as the difference to the value before it (the first of a
row: to the one above), which packs better.
"""
import gzip
import math
import sys
from pathlib import Path

import numpy as np

E0, E1, N0, N1, STEP, UNIT = 398000, 462000, 392000, 456000, 200, 2.5


def to_latlon(e, n):
    """British National Grid (Airy 1830) to WGS84 degrees: the usual series, then a small shift of the datum (a few metres off)."""
    a, b, f0 = 6377563.396, 6356256.909, 0.9996012717
    p0, l0, n0, e0 = math.radians(49), math.radians(-2), -100000.0, 400000.0
    e2 = 1 - b * b / (a * a)
    k = (a - b) / (a + b)
    p = p0
    m = np.zeros_like(n, dtype=float)
    for _ in range(8):
        p = p + (n - n0 - m) / (a * f0)
        d, s = p - p0, p + p0
        m = b * f0 * ((1 + k + 1.25 * k ** 2 + 1.25 * k ** 3) * d - (3 * k + 3 * k ** 2 + 2.625 * k ** 3) * np.sin(d) * np.cos(s)
                      + (1.875 * k ** 2 + 1.875 * k ** 3) * np.sin(2 * d) * np.cos(2 * s) - 35 / 24 * k ** 3 * np.sin(3 * d) * np.cos(3 * s))
    sp, cp, tp = np.sin(p), np.cos(p), np.tan(p)
    nu = a * f0 / np.sqrt(1 - e2 * sp ** 2)
    rho = a * f0 * (1 - e2) / (1 - e2 * sp ** 2) ** 1.5
    eta = nu / rho - 1
    x = e - e0
    lat = p - tp / (2 * rho * nu) * x ** 2 + tp / (24 * rho * nu ** 3) * (5 + 3 * tp ** 2 + eta - 9 * tp ** 2 * eta) * x ** 4
    lon = l0 + x / (cp * nu) - x ** 3 / (6 * cp * nu ** 3) * (nu / rho + 2 * tp ** 2)
    return np.degrees(lat) + 0.00012, np.degrees(lon) - 0.00150     # OSGB36 -> WGS84 in West Yorkshire, good to about 10 m


def main():
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    tiles = {}

    def tile(la, lo):
        key = f"N{la:02d}W{-lo:03d}"
        if key not in tiles:
            raw = gzip.decompress((src / f"{key}.hgt.gz").read_bytes())
            size = int(round((len(raw) // 2) ** 0.5))
            tiles[key] = np.frombuffer(raw, ">i2").reshape(size, size).astype("f4")
        return tiles[key]

    cols, rows = (E1 - E0) // STEP + 1, (N1 - N0) // STEP + 1
    grid = np.zeros((rows, cols), "f4")
    sub = 5                                     # 5 x 5 readings per cell
    off = (np.arange(sub) + 0.5) / sub * STEP - STEP / 2
    for r in range(rows):
        e, n = np.meshgrid(E0 + np.arange(cols) * STEP, N1 - r * STEP + off)
        e = (e[:, :, None] + off[None, None, :]).ravel()
        n = np.repeat(n[:, :, None], sub, 2).ravel()
        la, lo = to_latlon(e, n)
        v = np.zeros_like(e)
        fla, flo = np.floor(la).astype(int), np.floor(lo).astype(int)
        for key in set(zip(fla.tolist(), flo.tolist())):
            m = (fla == key[0]) & (flo == key[1])
            t = tile(*key)
            s = t.shape[0] - 1
            yy, xx = (key[0] + 1 - la[m]) * s, (lo[m] - key[1]) * s
            v[m] = t[np.clip(np.round(yy).astype(int), 0, s), np.clip(np.round(xx).astype(int), 0, s)]
        v = v.reshape(sub, cols, sub)
        mean, top = v.mean((0, 2)), np.percentile(v, 85, axis=(0, 2))
        grid[r] = np.where(mean < 3, 8, 0.5 * mean + 0.5 * top)           # ridges keep their height; old open pits are filled in
    q = np.clip(np.round(grid / UNIT), 0, 255).astype(np.uint8)
    d = q.copy()
    d[:, 1:] = q[:, 1:] - q[:, :-1]
    d[1:, 0] = q[1:, 0] - q[:-1, 0]
    out.write_bytes(d.tobytes())
    print(cols, rows, "lowest", grid.min(), "highest", grid.max(), "packed", len(gzip.compress(d.tobytes(), 9)))

    def at(e, n):
        return float(q[(N1 - n) // STEP, (e - E0) // STEP]) * UNIT
    for name, e, n in (("Emley Moor", 422200, 412900), ("Horbury", 429400, 418400), ("Middleton Park", 429600, 428600), ("Leeds", 430000, 433600), ("Holme Moss", 409600, 404000)):
        print(f"{name}: {at(e, n):.0f} m")


if __name__ == "__main__":
    main()
