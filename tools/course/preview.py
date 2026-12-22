"""Preview build of a draft course: the real game, built with the draft world data and the draft course spec, written
to a scratch folder. Nothing in src/ changes: the spec is copied into src/courses only for the length of the build
(it is hidden, so it shows only with ?dev=1 or ?course=<id>) and removed again, and the data comes from the draft
folder through HORBURY_DATA, or HORBURY_AREAS for a course outside the original area, whose --data folder is then
<anything>/<bundle> with all four files in it (vite.config.js).

  python3 -I tools/course/preview.py --spec draft/<id>.json --data draft/data --out draft/preview
  -> draft/preview/index.html  (open with ?course=<id>)
"""
import argparse, json, os, shutil, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DATA_FILES = ('meta.json', 'height.bin', 'landcover.bin', 'features.json')


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--spec', required=True, help='draft course spec (build.py --spec-out)')
    ap.add_argument('--data', required=True, help='draft data folder: features.json from build.py; the rest is filled from src/data')
    ap.add_argument('--out', required=True)
    a = ap.parse_args(argv)
    spec = json.load(open(a.spec))
    cid = spec['id']
    if not (spec.get('picker') or {}).get('hidden'):
        raise SystemExit('the draft spec should be hidden until approved (picker.hidden: true)')
    data = os.path.abspath(a.data)
    if not os.path.exists(os.path.join(data, 'features.json')):
        raise SystemExit(f'{data}/features.json missing: run build.py first')
    bundle = (spec.get('world') or {}).get('bundle', 'wakefield')
    if bundle != 'wakefield':
        if os.path.basename(data) != bundle: raise SystemExit(f'--data for this course should be a folder called {bundle}')
        for f in DATA_FILES:
            if not os.path.exists(os.path.join(data, f)): raise SystemExit(f'{data}/{f} missing')
    for f in DATA_FILES:                      # terrain, land cover and meta are the area's, unchanged by a course
        if not os.path.exists(os.path.join(data, f)):
            shutil.copy2(os.path.join(ROOT, 'src', 'data', f), os.path.join(data, f))
    dst = os.path.join(ROOT, 'src', 'courses', f'{cid}.json')
    if os.path.exists(dst):
        raise SystemExit(f'src/courses/{cid}.json already exists: a draft never overwrites a course')
    out = os.path.abspath(a.out)
    shutil.copy2(a.spec, dst)
    try:
        env = dict(os.environ, **({'HORBURY_DATA': data} if bundle == 'wakefield' else {'HORBURY_AREAS': os.path.dirname(data)}))
        r = subprocess.run(['npx', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], cwd=ROOT, env=env)
    finally:
        os.remove(dst)
    if r.returncode: raise SystemExit(f'vite build failed ({r.returncode})')
    print(f'{out}/index.html  (open with ?course={cid})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
