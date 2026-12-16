#!/usr/bin/env python3
"""Ordnance Survey grid helpers for the course pipeline.

Defra's LiDAR (Survey Data Download, "LIDAR Composite" 2022) comes as 5 km OS tiles named like SE31nw:
  - the 100 km square letters (SE);
  - the 10 km easting and northing digits (3, 1);
  - the 5 km quadrant (nw).
Given a course (points in British National Grid metres) this works out which tiles it needs and prints the exact
zip names to download, both the 1 m DTM and the 1 m First Return DSM, skipping any already in the cache folder.

Usage:
  python3 -I tools/osgrid.py E N                      # the tile containing one point, e.g. 432346 420009 -> SE32sw
  python3 -I tools/osgrid.py --bbox E0 N0 E1 N1 [--margin 1000] [--have DIR]
  python3 -I tools/osgrid.py --points course.json [--margin 1000] [--have DIR]   # JSON list of [E, N, ...]
"""
import json
import sys
from pathlib import Path

LETTERS = "ABCDEFGHJKLMNOPQRSTUVWXYZ"   # OS grid letters skip I
PRODUCTS = ("lidar_composite_dtm-2022-1-{t}.zip", "lidar_composite_first_return_dsm-2022-1-{t}.zip")
# the two products to choose in the Defra portal (its menu wording may differ slightly)
PORTAL_NAMES = ("LIDAR Composite DTM 2022, 1 m", "LIDAR Composite First Return DSM 2022, 1 m")


def square_letters(e, n):
    """100 km square letters for a BNG point, e.g. (432346, 420009) -> 'SE'."""
    if not (0 <= e < 700000 and 0 <= n < 1300000):
        raise ValueError(f"({e}, {n}) is outside the British National Grid")
    e100, n100 = int(e // 100000), int(n // 100000)
    l1 = (19 - n100) - (19 - n100) % 5 + (e100 + 10) // 5
    l2 = (19 - n100) * 5 % 25 + e100 % 5
    return LETTERS[l1] + LETTERS[l2]


def tile_5km(e, n):
    """Defra 5 km LiDAR tile name for a BNG point, e.g. (432346, 420009) -> 'SE32sw'."""
    ew, nw = int(e % 100000), int(n % 100000)
    q = ("n" if nw % 10000 >= 5000 else "s") + ("e" if ew % 10000 >= 5000 else "w")
    return f"{square_letters(e, n)}{ew // 10000}{nw // 10000}{q}"


def tile_bounds(name):
    """(E0, N0, E1, N1) of a 5 km tile name such as 'SE32sw'."""
    name = name.strip()
    l1, l2 = LETTERS.index(name[0].upper()), LETTERS.index(name[1].upper())
    # invert square_letters: the 500 km square from l1, the 100 km square inside it from l2
    e500, n500 = (l1 % 5) - 2, 3 - (l1 // 5)
    e100 = e500 * 5 + l2 % 5
    n100 = n500 * 5 + 4 - l2 // 5
    e0 = e100 * 100000 + int(name[2]) * 10000 + (5000 if name[5].lower() == "e" else 0)
    n0 = n100 * 100000 + int(name[3]) * 10000 + (5000 if name[4].lower() == "n" else 0)
    return e0, n0, e0 + 5000, n0 + 5000


def tiles_for_bbox(e0, n0, e1, n1):
    """Every 5 km tile touched by a bounding box, west to east then south to north."""
    out = []
    n = (int(n0) // 5000) * 5000
    while n < n1:
        e = (int(e0) // 5000) * 5000
        while e < e1:
            t = tile_5km(e + 1, n + 1)
            if t not in out:
                out.append(t)
            e += 5000
        n += 5000
    return out


def tiles_for_points(pts, margin=1000.0):
    """Tiles needed for a course: every tile within `margin` metres of any point (a corridor, not a rectangle)."""
    need = set()
    for p in pts:
        e, n = float(p[0]), float(p[1])
        for t in tiles_for_bbox(e - margin, n - margin, e + margin, n + margin):
            need.add(t)
    return sorted(need, key=lambda t: (tile_bounds(t)[1], tile_bounds(t)[0]))


def download_list(tiles, have_dir=None):
    """(missing zip names, present zip names), checking `have_dir` (searched recursively) for files already supplied."""
    have = set()
    if have_dir:
        have = {p.name for p in Path(have_dir).rglob("*.zip")}
    missing, present = [], []
    for t in tiles:
        for pat in PRODUCTS:
            z = pat.format(t=t)
            (present if z in have else missing).append(z)
    return missing, present


def _self_test():
    assert square_letters(432346, 420009) == "SE"
    assert tile_5km(432346, 420009) == "SE32sw"
    assert tile_5km(432346, 419600) == "SE31nw"
    assert tile_5km(651000, 310000) == "TG51sw"       # Norwich area
    assert tile_5km(529000, 181000) == "TQ28se"       # central London
    assert tile_5km(350000, 520000) == "NY52sw"       # Cumbria
    for t in ("SE32sw", "SE31nw", "TQ28se", "NY52sw", "SX45se", "TG51sw"):
        e0, n0, e1, n1 = tile_bounds(t)
        assert tile_5km(e0 + 1, n0 + 1) == t and tile_5km(e1 - 1, n1 - 1) == t, t
    # the current Wakefield world (E 426500-433700, N 416000-420800)
    assert tiles_for_bbox(426500, 416000, 433700, 420800) == ["SE21ne", "SE31nw", "SE22se", "SE32sw"]


def main(argv):
    _self_test()
    margin, have = 1000.0, None
    if "--margin" in argv:
        i = argv.index("--margin"); margin = float(argv[i + 1]); del argv[i:i + 2]
    if "--have" in argv:
        i = argv.index("--have"); have = argv[i + 1]; del argv[i:i + 2]
    if len(argv) == 2 and not argv[0].startswith("--"):
        print(tile_5km(float(argv[0]), float(argv[1])))
        return 0
    if argv[:1] == ["--bbox"] and len(argv) == 5:
        e0, n0, e1, n1 = map(float, argv[1:5])
        tiles = tiles_for_bbox(e0 - margin, n0 - margin, e1 + margin, n1 + margin)
    elif argv[:1] == ["--points"] and len(argv) == 2:
        pts = json.loads(Path(argv[1]).read_text())
        tiles = tiles_for_points(pts, margin)
    else:
        print(__doc__)
        return 2
    missing, present = download_list(tiles, have)
    print(f"tiles needed ({len(tiles)}): {', '.join(tiles)}")
    if present:
        print(f"already have {len(present)} file(s)")
    if missing:
        print(f"download these {len(missing)} file(s) from https://environment.data.gov.uk/survey :")
        for z in missing:
            print("  " + z)
        print("(in the portal choose the products " + " and ".join(PORTAL_NAMES) + ")")
    else:
        print("all LiDAR files present")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
