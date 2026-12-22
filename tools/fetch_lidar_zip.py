#!/usr/bin/env python3
"""Download the Defra LiDAR zips an area needs: the 5 km "LIDAR Composite" 2022 tiles, 1 m DTM and First Return DSM.

These are the plain public links behind the names in the "Available tiles" list on https://environment.data.gov.uk/survey
(Open Government Licence v3), so nobody has to fetch the zips by hand. The coverage service fetch_lidar.py talks to often
answers "too many requests"; this is the way to use first.

One file at a time with a pause between them. If the site refuses a file it stops and says so: it doesn't hammer.
Zips already in the folder are kept. Each one is about 65-75 MB, and is opened and checked before it counts.

  HORBURY_AREA=<id> python3 -I tools/fetch_lidar_zip.py [--out DIR] [--list]
  then: python3 -I tools/import_lidar_zip.py DIR/*.zip && python3 -I tools/fetch_lidar.py && python3 -I tools/build_features.py
"""
import argparse
import os
import subprocess
import sys
import time
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import osgrid  # noqa: E402
from area import AREA  # noqa: E402

BASE = "https://environment.data.gov.uk/tiles/collections/survey"
PRODUCTS = ("lidar_composite_dtm", "lidar_composite_first_return_dsm")
PAUSE_S = 5


def tile_id(name):
    """the site's own id for a 5 km tile: letters, then its south-west corner in km, e.g. SE32ne -> SE3525"""
    e0, n0, _, _ = osgrid.tile_bounds(name)
    return f"{name[:2].upper()}{e0 % 100000 // 1000:02d}{n0 % 100000 // 1000:02d}"


def good_zip(path):
    try:
        with zipfile.ZipFile(path) as z:
            return z.testzip() is None and any(i.filename.lower().endswith((".tif", ".tiff", ".asc")) for i in z.infolist())
    except (OSError, zipfile.BadZipFile):
        return False


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=AREA["raw"] / "zips")
    ap.add_argument("--list", action="store_true", help="only say what is needed")
    a = ap.parse_args(argv)
    tiles = osgrid.tiles_for_bbox(AREA["Emin"], AREA["Nmin"], AREA["Emax"], AREA["Nmax"])
    a.out.mkdir(parents=True, exist_ok=True)
    asked = False
    for t in tiles:
        for p in PRODUCTS:
            dest = a.out / f"{p}-2022-1-{t}.zip"
            if dest.exists() and good_zip(dest): print(f"have  {dest.name}"); continue
            url = f"{BASE}/{p}/2022/1/{tile_id(t)}"
            if a.list: print(f"need  {dest.name}  {url}"); continue
            if asked: time.sleep(PAUSE_S)
            asked = True
            part = dest.with_suffix(".part")
            ca = "/root/.ccr/ca-bundle.crt"
            r = subprocess.run(["curl", "-sS", "--connect-timeout", "30", "--max-time", "400", *(["--cacert", ca] if os.path.exists(ca) else []),
                                "-o", str(part), "-w", "%{http_code}", url], capture_output=True, text=True)
            if r.stdout != "200" or not good_zip(part):
                part.unlink(missing_ok=True)
                raise SystemExit(f"{dest.name}: the site answered {r.stdout or r.stderr.strip()}, stopping. Try later, or use the drop-box page (tools/course/lidarbox).")
            part.rename(dest); print(f"got   {dest.name}  {dest.stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
