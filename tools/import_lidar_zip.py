#!/usr/bin/env python3
"""Import Environment Agency LiDAR downloads (Defra Survey Data Download zips, e.g. the 5 km tiles SE31NW / SE32SW of
'LIDAR Composite DTM 1m' and 'LIDAR Composite First Return DSM 1m') into the tile cache used by tools/fetch_lidar.py,
for when the WCS service is unavailable (it rate-limits with HTTP 429).

The zips are treated as data only: members are read with zipfile, never extracted to run or executed. GeoTIFF
(.tif/.tiff, georeferenced on EPSG:27700) and ESRI ASCII grid (.asc) rasters at 1 m are understood. Every 1 km
cache tile that fetch_lidar.py needs and the downloads fully cover is written as
data/raw/tiles/{dtm,dsm}_{E}_{N}.tif (float32, same georeferencing tags as the WCS tiles); existing tiles are kept.

Needs tifffile and imagecodecs (the Defra GeoTIFFs are LZW-compressed): pip install tifffile imagecodecs

Usage:  python3 -I tools/import_lidar_zip.py path/to/*.zip   (product is taken from each file name: dtm / dsm or
        'first return'; pass --dtm or --dsm before a file to force it), then python3 -I tools/fetch_lidar.py
"""
import io
import re
import sys
import zipfile
from pathlib import Path

import numpy as np
import tifffile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_lidar as FL  # noqa: E402  (constants, tile list, georef reader)


def product_of(name, forced):
    if forced: return forced
    n = name.lower()
    if "dsm" in n or "first" in n or "fz" in n: return "dsm"
    if "dtm" in n or "terrain" in n: return "dtm"
    return None


def read_raster(name, blob):
    """-> (array float32 rows from north, west edge E, north edge N) at 1 m, or None"""
    low = name.lower()
    if low.endswith((".tif", ".tiff")):
        with tifffile.TiffFile(io.BytesIO(blob)) as t:
            page = t.pages[0]
            x0, y0, sx, sy, epsg, _ = FL.georef(page)
            if epsg not in (None, 27700) or abs(sx - 1) > 1e-6 or abs(sy + 1) > 1e-6:
                print(f"  skip {name}: not a 1 m OS-grid raster (EPSG {epsg}, pixel {sx},{sy})"); return None
            return page.asarray().astype(np.float32), float(x0), float(y0)
    if low.endswith(".asc"):
        lines = blob.decode("ascii", "replace").splitlines()
        hdr, k = {}, 0
        while k < len(lines) and re.match(r"^[A-Za-z_]+\s", lines[k]):
            key, val = lines[k].split()[:2]; hdr[key.lower()] = float(val); k += 1
        nc, nr, cs = int(hdr["ncols"]), int(hdr["nrows"]), hdr["cellsize"]
        if abs(cs - 1) > 1e-6: print(f"  skip {name}: cell size {cs} m"); return None
        x0 = hdr.get("xllcorner", hdr.get("xllcenter", 0) - cs / 2)
        y0 = hdr.get("yllcorner", hdr.get("yllcenter", 0) - cs / 2) + nr * cs
        a = np.array(" ".join(lines[k:k + nr]).split(), dtype=np.float32)
        if a.size != nr * nc: print(f"  skip {name}: expected {nr * nc} values, got {a.size}"); return None
        a = a.reshape(nr, nc)
        nd = hdr.get("nodata_value")
        if nd is not None: a[a == nd] = np.nan
        return a, float(x0), float(y0)
    return None


def write_tile(path, data, e0, n0, h):
    keys = (1, 1, 0, 3,  1024, 0, 1, 1,  1025, 0, 1, 1,  3072, 0, 1, 27700)   # projected, PixelIsArea, EPSG:27700
    tifffile.imwrite(path, data.astype("<f4"), extratags=[
        (33550, "d", 3, (1.0, 1.0, 0.0), False),
        (33922, "d", 6, (0.0, 0.0, 0.0, float(e0), float(n0 + h), 0.0), False),
        (34735, "H", len(keys), keys, False)])


def main(argv):
    rasters = {"dtm": [], "dsm": []}
    forced = None
    for arg in argv:
        if arg in ("--dtm", "--dsm"): forced = arg[2:]; continue
        p = Path(arg)
        blobs = []
        if p.suffix.lower() == ".zip":
            with zipfile.ZipFile(p) as z:
                for info in z.infolist():
                    if info.is_dir() or not info.filename.lower().endswith((".tif", ".tiff", ".asc")): continue
                    if info.file_size > 400_000_000: print(f"  skip {info.filename}: too large"); continue
                    blobs.append((info.filename, z.read(info)))
        else:
            blobs.append((p.name, p.read_bytes()))
        for name, blob in blobs:
            prod = product_of(name, forced) or product_of(p.name, forced)
            if not prod: print(f"  skip {name}: can't tell DTM from DSM (use --dtm / --dsm)"); continue
            r = read_raster(name, blob)
            if r is None: continue
            a, x0, y0 = r
            print(f"  {prod}: {name} {a.shape[1]}x{a.shape[0]} m from E{x0:.0f} N{y0 - a.shape[0]:.0f}")
            rasters[prod].append(r)
        forced = None
    FL.TILES.mkdir(parents=True, exist_ok=True)
    made = 0
    for prod, rs in rasters.items():
        for (e0, n0, w, h) in FL.tile_list():
            dest = FL.TILES / f"{prod}_{e0}_{n0}.tif"
            if dest.exists() and FL.is_tiff(dest): continue
            tile = np.full((h, w), np.nan, np.float32)
            for a, x0, y0 in rs:
                # overlap of the tile [e0, e0+w) x [n0, n0+h) with this raster
                ea, eb = max(e0, x0), min(e0 + w, x0 + a.shape[1])
                na, nb = max(n0, y0 - a.shape[0]), min(n0 + h, y0)
                if ea >= eb or na >= nb: continue
                r0, c0 = int(round(y0 - nb)), int(round(ea - x0))
                tr, tc = int(round(n0 + h - nb)), int(round(ea - e0))
                blk = a[r0:r0 + int(nb - na), c0:c0 + int(eb - ea)]
                tile[tr:tr + blk.shape[0], tc:tc + blk.shape[1]] = np.where(np.isnan(tile[tr:tr + blk.shape[0], tc:tc + blk.shape[1]]), blk, tile[tr:tr + blk.shape[0], tc:tc + blk.shape[1]])
            cover = np.isfinite(tile) | (tile < -1e30)
            if not rs or not cover.any(): continue
            if cover.mean() < 0.999:
                print(f"  {dest.name}: only {cover.mean() * 100:.1f}% covered by the downloads - not written"); continue
            tile[np.isnan(tile)] = -3.4028235e38      # same NODATA as the WCS tiles
            write_tile(dest, tile, e0, n0, h); made += 1
            FL.read_tile(dest, e0, n0, w, h)        # round-trip check of the georeferencing
            print(f"  wrote {dest.name}")
    print(f"{made} tiles written; now run: python3 -I tools/fetch_lidar.py")


if __name__ == "__main__":
    main(sys.argv[1:])
