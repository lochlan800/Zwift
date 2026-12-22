"""The area (world box) being built: tools/areas/<id>.json, picked with the HORBURY_AREA environment variable
(default: wakefield). A new place in England is a new small JSON file here; see docs/course-pipeline.md 2.2.

  E0, N0                  local origin (OS grid): x = E - E0, z = N0 - N
  Emin, Emax, Nmin, Nmax  the box, whole multiples of 4 m
  raw, out                working folder (LiDAR, map downloads; not committed) and the app's data folder
  treeCap, focus          most trees kept, and [E, N, radius] of the course, where every tree is kept first
  checks                  known heights to sanity-check: [label, E, N, lowest, highest]
"""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(area_id=None):
    a = json.load(open(ROOT / "tools" / "areas" / f"{area_id or os.environ.get('HORBURY_AREA') or 'wakefield'}.json"))
    for k in ("Emin", "Emax", "Nmin", "Nmax"):
        if (a[k] - (a["E0"] if k[0] == "E" else a["N0"])) % 4: raise SystemExit(f"area {a['id']}: {k} must be a whole number of 4 m cells from the origin")
    a["raw"], a["out"] = ROOT / a["raw"], ROOT / a["out"]
    return a


AREA = load()
