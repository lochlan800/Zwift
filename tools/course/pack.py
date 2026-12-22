"""Approval pack: the one page the user checks before a course goes in the game (docs/course-pipeline.md 2.6).

The built line drawn over the user's own map (their flyer, cropped to the course, shown only to them for checking;
never used in the game), a top-down map of the ground with the same line, ride-along shots from the real game, the
gate results in plain words, the test-rider lap table and at most three questions. On the published page the user
can answer the questions, tap either map to drop a pin where the line should go (with a note), and say "publish" or
"needs changes"; those land in the artifact's db (fixes/, answers/, verdict/main), and each pin's OS grid position
goes straight back into snap.py as a --via point.

  python3 -I tools/course/pack.py --flyer flyer.jpg --georef georef.json --order order.json --trace trace.json \\
      --data draft/data --line <id> --build build.json --gates gates.json --laptest laptest.json \\
      --shots draft/shots --title "Thornes course check" --out draft/pack
  -> draft/pack/index.html plus overlay.jpg, above.jpg, shots/*.jpg, and files.json (the Artifact files map)
"""
import argparse, json, math, os, re, shutil, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
from area import AREA   # noqa: E402  (which world box: tools/areas/<HORBURY_AREA>.json, default wakefield)
import gates as GT   # noqa: E402

LINE = (40, 226, 255); LEAD = (255, 224, 72); CASE = (8, 20, 34); MARK = (255, 143, 46); WHITE = (255, 255, 255); LETTER = (255, 214, 64)


def font(px):
    for f in ('/usr/share/fonts/opentype/inter/Inter-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        try: return ImageFont.truetype(f, int(px))
        except OSError: pass
    return ImageFont.load_default()


def km(s): return f'{s / 1000:.2f} km'


def along(E, N):
    return np.r_[0, np.cumsum(np.hypot(np.diff(E), np.diff(N)))]


def at_s(E, N, s, q):
    return float(np.interp(q, s, E)), float(np.interp(q, s, N))


def draw_course(d, P, s, sc, chev_every=120, dot_every=250, label_every=500, col=LINE, flag=True):
    """line with casing, direction chevrons, distance dots and labels; P in canvas px, sc = canvas px per base px"""
    pts = [tuple(p) for p in P]
    d.line(pts, fill=CASE, width=int(9 * sc), joint='curve'); d.line(pts, fill=col, width=int(5 * sc), joint='curve')
    L = s[-1]
    for q in np.arange(chev_every / 2, L - 20, chev_every):
        x, y = np.interp(q, s, P[:, 0]), np.interp(q, s, P[:, 1])
        x2, y2 = np.interp(q + 4, s, P[:, 0]), np.interp(q + 4, s, P[:, 1])
        a = math.atan2(y2 - y, x2 - x); r = 7 * sc
        tri = [(x + r * math.cos(a), y + r * math.sin(a)), (x + r * math.cos(a + 2.5), y + r * math.sin(a + 2.5)),
               (x + r * math.cos(a - 2.5), y + r * math.sin(a - 2.5))]
        d.polygon(tri, fill=CASE)
    f = font(13 * sc)
    for q in np.arange(dot_every, L - 30, dot_every):
        x, y = np.interp(q, s, P[:, 0]), np.interp(q, s, P[:, 1]); r = 5 * sc
        d.ellipse([x - r, y - r, x + r, y + r], fill=WHITE, outline=CASE, width=int(2 * sc))
        if abs(q / label_every - round(q / label_every)) < 1e-6 and L - q > 120:
            t = f'{q / 1000:g} km'; d.text((x + 9 * sc, y - 9 * sc), t, font=f, fill=WHITE, stroke_width=int(3 * sc), stroke_fill=CASE)
    if not flag: return
    x, y = P[0]; q = 5 * sc                               # start / finish: chequered square
    for i in range(2):
        for j in range(2):
            d.rectangle([x - q + i * q, y - q + j * q, x + i * q, y + j * q], fill=WHITE if (i + j) % 2 else (17, 17, 17))
    d.rectangle([x - q, y - q, x + q, y + q], outline=CASE, width=int(1.5 * sc))


def ring(d, x, y, r, col, sc, text=None, text_col=CASE, fill=None):
    d.ellipse([x - r, y - r, x + r, y + r], outline=col, width=int(3 * sc), fill=fill)
    if text:
        f = font(r * 1.1); d.text((x, y), text, font=f, fill=text_col, anchor='mm')


def overlay(flyer, A, E, N, s, letters, panel, notes, out, S=2, SS=2, lead=None):
    """the course on the user's map: returns (fwd, inv) affines between output px and E,N"""
    M = np.array(A)[:, :2]; t = np.array(A)[:, 2]; Mi = np.linalg.inv(M)
    to_px = lambda e, n: Mi @ (np.array([e, n]) - t)
    P = np.array([to_px(e, n) for e, n in zip(E, N)])
    PL = np.array([to_px(e, n) for e, n in zip(*lead[:2])]) if lead else P[:0]
    im = Image.open(flyer).convert('RGB')
    B_ = np.vstack([P, PL]); x0, y0 = np.floor(B_.min(0) - 45).astype(int); x1, y1 = np.ceil(B_.max(0) + 45).astype(int)
    if panel: x0, y0, x1, y1 = max(x0, panel[0]), max(y0, panel[1]), min(x1, panel[2]), min(y1, panel[3])
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, im.width), min(y1, im.height)
    k = S * SS
    big = im.crop((x0, y0, x1, y1)).resize(((x1 - x0) * k, (y1 - y0) * k), Image.LANCZOS)
    d = ImageDraw.Draw(big)
    Q = (P - [x0, y0]) * k
    if lead: draw_course(d, (PL - [x0, y0]) * k, lead[2], k, dot_every=1e9, col=LEAD)
    draw_course(d, Q, s, k)
    for L_, en in letters.items():
        u, v = (to_px(*en) - [x0, y0]) * k; ring(d, u, v, 15 * k, LETTER, k)
    for nt in notes:
        u, v = (to_px(*nt['en']) - [x0, y0]) * k
        ring(d, u, v, 11 * k, MARK, k, str(nt['n']), fill=MARK)
    big.resize(((x1 - x0) * S, (y1 - y0) * S), Image.LANCZOS).save(out, quality=86)
    fwd = np.c_[M / S, M @ [x0, y0] + t]                  # output px -> E,N
    inv = np.c_[np.linalg.inv(fwd[:, :2]), -np.linalg.inv(fwd[:, :2]) @ fwd[:, 2]]
    return fwd.tolist(), inv.tolist(), [(x1 - x0) * S, (y1 - y0) * S]


def above(E, N, s, drawn, feats, meta, dtm, dsm, letters, notes, out, Z=2, SS=2, margin=50, lead=None):
    """top-down map of the ground (LiDAR hillshade, tree canopy, buildings, water, paths) with the same line"""
    Emin, Nmax = meta['Emin'], meta['Nmax']; E0, N0 = meta['E0'], meta['N0']
    aE, aN = (np.r_[E, lead[0]], np.r_[N, lead[1]]) if lead else (E, N)
    e0, e1 = int(min(aE) - margin), int(max(aE) + margin); n0, n1 = int(min(aN) - margin), int(max(aN) + margin)
    D = np.load(dtm, mmap_mode='r'); S_ = np.load(dsm, mmap_mode='r')
    r0, c0 = int(Nmax - n1), int(e0 - Emin)
    dt = np.array(D[r0:r0 + (n1 - n0), c0:c0 + (e1 - e0)], float); ds = np.array(S_[r0:r0 + (n1 - n0), c0:c0 + (e1 - e0)], float)
    gy, gx = np.gradient(dt); shade = np.clip(0.78 + (gx - gy) * 0.9, 0.45, 1.15)[..., None]
    rgb = np.ones(dt.shape + (3,)) * np.array([168, 190, 128])          # open grass
    tall = (ds - dt) > 2.5
    rgb[tall] = np.array([58, 102, 62])                                   # tree canopy
    rgb = np.clip(rgb * shade, 0, 255).astype(np.uint8)
    k = Z * SS
    im = Image.fromarray(rgb).resize(((e1 - e0) * k, (n1 - n0) * k), Image.BICUBIC); d = ImageDraw.Draw(im)
    px = lambda e, n: ((e - e0) * k, (n1 - n) * k)
    lp = lambda x, z: px(x + E0, N0 - z)                                  # features.json local metres -> canvas
    inb = lambda pts: any(e0 - 20 <= p[0] + E0 <= e1 + 20 and n0 - 20 <= N0 - p[-1] <= n1 + 20 for p in pts)
    for w in feats.get('water', []):
        for ring_ in w['p'] if w['p'] and isinstance(w['p'][0][0], (list, tuple)) else [w['p']]:
            if len(ring_) > 2 and inb(ring_): d.polygon([lp(p[0], p[-1]) for p in ring_], fill=(84, 140, 196))
    for r in feats.get('roads', []):
        if r['k'] == 'xc' or not inb(r['p']): continue
        wd = max(1.5, min(r.get('w', 3), 8)) * k * 0.8
        d.line([lp(p[0], p[-1]) for p in r['p']], fill=(232, 224, 196) if r['k'] in ('footway', 'path', 'track', 'cycleway', 'steps') else (214, 210, 204), width=int(wd), joint='curve')
    for b in feats.get('buildings', []):
        if inb(b['p']): d.polygon([lp(*p[:2]) for p in b['p']], fill=(96, 92, 100), outline=(60, 58, 64))
    for one in drawn:                                                     # your map's line, dashed (4 m on, 4 m off)
        ds = along(*np.array(one, float).T)
        for q in np.arange(0, ds[-1], 8):
            d.line([px(*at_s(*np.array(one, float).T, ds, q)), px(*at_s(*np.array(one, float).T, ds, min(q + 4, ds[-1])))], fill=WHITE, width=int(2 * k))
    if lead: draw_course(d, np.array([px(e, n) for e, n in zip(*lead[:2])]), lead[2], k, dot_every=1e9, col=LEAD)
    P = np.array([px(e, n) for e, n in zip(E, N)])
    draw_course(d, P, s, k)
    f = font(13 * k)
    for L_, en in letters.items():
        u, v = px(*en); ring(d, u, v, 13 * k, LETTER, k, L_ if len(L_) == 1 else L_[0], text_col=LETTER, fill=CASE)
    for nt in notes:
        u, v = px(*nt['en']); ring(d, u, v, 11 * k, MARK, k, str(nt['n']), fill=MARK)
    W, H = (e1 - e0) * Z, (n1 - n0) * Z
    im.resize((W, H), Image.LANCZOS).save(out, quality=86)
    fwd = [[1 / Z, 0, e0], [0, -1 / Z, n1]]; inv = [[Z, 0, -Z * e0], [0, -Z, Z * n1]]
    return fwd, inv, [W, H]


GRADE_RE = re.compile(r'(-?[\d.]+) % at (\d+) m')


def plain_checks(gates, lap, E, N, s, width, lead=None):
    """gate rows in plain words, and numbered map notes for the warn/fail rows that have a place on the lap"""
    rows, notes = [], []
    lapE = (E, N, s)
    for g in gates['gates']:
        name, st, val, det = g['gate'], g['status'], g['value'], g['detail']
        on_start = name.startswith('Start section: '); name = name.replace('Start section: ', '')
        E, N, s = lead if on_start and lead else lapE
        title, text, where = name, det, None
        if name.startswith('Sustained grade') or name.startswith('Peak grade'):
            span = '50 m' if '50' in name else '10 m'
            hits = [(float(a), int(b)) for a, b in GRADE_RE.findall(det)]
            up = max(hits, key=lambda h: h[0]); dn = min(hits, key=lambda h: h[0])
            worst = max(hits, key=lambda h: abs(h[0]))
            title = f'Steepest {span}'
            text = f'{up[0]:.1f} % up at {km(up[1])}, {abs(dn[0]):.1f} % down at {km(dn[1])}, as the LiDAR measures the ground'
            where = worst[1]
        elif name.startswith('Junction'):
            j = name.split()[1]; title = f'Junction {j}'
            parts = re.findall(r'(\d+) m (turns (\d+) deg|goes over), ([\d.]+) m off(?: \(its bend needs ([\d.]+)\))?', det)
            bits = []
            for i, (sm, kind, turn, off, need) in enumerate(parts):
                nth = ['first', 'second', 'third', 'fourth'][min(i, 3)]
                if kind.startswith('turns'):
                    bits.append(f'{nth} time ({km(int(sm))}) it turns and passes {float(off):.0f} m from the point')
                else:
                    bits.append(f'{nth} time ({km(int(sm))}) it goes straight over, {float(off):.0f} m from the point')
                if where is None or float(off) - float(need or 0) > 0: where = int(sm) if float(off) - float(need or 0) > width else where
            text = '; '.join(bits) or det
        elif name == 'Self-crossing':
            title = 'Line crosses itself'; text = 'never, apart from junctions on your map' if st == 'pass' else det
        elif name.startswith('Close parallel'):
            title = 'Two parts of the lap side by side'; text = 'none' if st == 'pass' else det
        elif name == 'Corner radius':
            m = re.search(r'tightest at (\d+) m(?: \(taken at up to (\d+) km/h)?', det)
            title = 'Tightest corner'
            text = f'{val} radius at {km(int(m.group(1)))}' + (f', taken at up to {m.group(2)} km/h' if m and m.group(2) else '') if m else det
            where = int(m.group(1)) if m and st != 'pass' else None
        elif name.startswith('Length'):
            title = 'Length' if on_start else 'Lap length'; text = f'{val}; {det}'
        elif name.startswith('Buildings'): title, text = 'Buildings on the line', 'none' if st == 'pass' else det
        elif name.startswith('Trees'): title, text = 'Trees left on the line', 'none (any in the way were cleared)' if st == 'pass' else det
        elif name.startswith('Walls'): title, text = 'Walls crossed without a gap', 'none' if st == 'pass' else det
        elif name.startswith('Water'): title, text = 'Water crossed', 'none' if st == 'pass' else det
        elif name.startswith('Lap test'):
            title = 'Test riders'
            if lap:
                slow = min(lap['riders'], key=lambda r: r['minKmh'])
                text = (f"all {len(lap['riders'])} get round" if not sum(r['stalls'] for r in lap['riders']) else det) + \
                       f"; slowest is the {slow['kg']} kg rider at {slow['W']} W, {slow['minKmh']} km/h at {km(slow['minAtM'])}"
                if slow.get('minOnStart'): text += ' of the start section'
                where = slow['minAtM'] if st != 'pass' and not slow.get('minOnStart') else None
        elif name.startswith('joins'): title, text = 'Joins the lap', 'once, at its end' if st == 'pass' else det
        if on_start: title = 'Start section: ' + title[:1].lower() + title[1:]
        row = {'title': title, 'status': st, 'text': text}
        if st != 'pass' and where is not None:
            row['n'] = len(notes) + 1; notes.append({'n': row['n'], 'title': title, 'en': at_s(E, N, s, where), 's': where})
        rows.append(row)
    return rows, notes


def questions(gates, order, trace, E, N, s, width, stated, ask=()):
    Q = []
    for a in ask:                                              # something only the person can say, written by hand
        qid, text, yes, no = a.split('|'); Q.append({'id': qid, 'km': '', 'text': text, 'yes': yes, 'no': no})
    for g in gates['gates']:
        if not g['gate'].startswith('Junction') or g['status'] == 'pass': continue
        j = g['gate'].split()[1]
        for i, (sm, turn, off, need) in enumerate(re.findall(r'(\d+) m turns (\d+) deg, ([\d.]+) m off \(its bend needs ([\d.]+)\)', g['detail'])):
            if float(off) - float(need) <= width: continue
            q = int(sm); a = np.interp(q - 25, s, np.arange(len(s))); b = np.interp(q + 25, s, np.arange(len(s)))
            i0, i1, im_ = int(a), int(b), int(np.interp(q, s, np.arange(len(s))))
            u = np.array([E[im_] - E[i0], N[im_] - N[i0]]); v = np.array([E[i1] - E[im_], N[i1] - N[im_]])
            side = 'right' if u[0] * v[1] - u[1] * v[0] < 0 else 'left'
            nth = ['first', 'second', 'third'][min(i, 2)]
            Q.append({'id': f'junction-{j}-{i}', 'km': km(q),
                      'text': f'At {j}, the {nth} time round ({km(q)}), the line turns {side} about {float(off):.0f} m before the junction point, '
                              f'where the open ground rounds the corner. Your map draws the turn at {j} itself. Is the earlier turn fine?',
                      'yes': 'Fine as it is', 'no': f'No, turn at {j}'})
    if order and order.get('question'):
        c = order['candidates'][:2]
        Q.append({'id': 'order', 'km': '', 'text': f"Two ways round your map are almost the same length ({c[0]['length_m']:.0f} m and {c[1]['length_m']:.0f} m). "
                  "The line shown takes the first. Is that the way the race goes?", 'yes': 'Yes', 'no': 'No, the other way'})
    if stated:
        L = s[-1]
        if abs(L / stated - 1) > 0.05:
            Q.append({'id': 'length', 'km': '', 'text': f'Your map says {stated / 1000:g} km; this line measures {km(L)}. Is the map\'s figure rounded?',
                      'yes': 'Yes, rounded', 'no': 'No, something is missing'})
    dev = (trace.get('deviation_m') or {}).get('max', 0)
    if dev > 25:
        Q.append({'id': 'drift', 'km': '', 'text': f'In one place the line runs {dev:.0f} m from your map\'s line, to stay on rideable ground. Is that the right side?',
                  'yes': 'Yes', 'no': 'No, I\'ll mark it'})
    Q = Q[:2]
    Q.append({'id': 'everywhere', 'km': '', 'text': f"Does the line follow your map everywhere{' else' if Q else ''}, in the right direction?",
              'yes': 'Yes', 'no': 'No, I\'ll mark where'})
    return Q


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for k in ('flyer', 'georef', 'order', 'lead-order', 'trace', 'data', 'line', 'build', 'gates', 'laptest', 'shots', 'out', 'title'):
        ap.add_argument('--' + k, required=k not in ('lead-order', 'order', 'laptest', 'shots'))
    ap.add_argument('--stated-m', type=float)
    ap.add_argument('--ask', action='append', default=[], help='an extra question: "id|text|yes button|no button"')
    ap.add_argument('--dtm', default=AREA['raw'] / 'dtm_1m.npy'); ap.add_argument('--dsm', default=AREA['raw'] / 'dsm_1m.npy')
    a = ap.parse_args(argv)
    os.makedirs(os.path.join(a.out, 'shots'), exist_ok=True)
    meta = json.load(open(os.path.join(a.data, 'meta.json'))); feats = json.load(open(os.path.join(a.data, 'features.json')))
    C = (feats.get('courses') or {}).get(a.line) or feats[a.line]
    P = np.array(C['pts'], float); E = P[:, 0] + meta['E0']; N = meta['N0'] - P[:, 2]
    closed = C.get('closed', True)
    k = C.get('lead', 0); lead = (E[:k + 1], N[:k + 1], along(E[:k + 1], N[:k + 1])) if k else None
    E, N = E[k:], N[k:]
    if closed: E, N = np.r_[E, E[:1]], np.r_[N, N[:1]]
    s = along(E, N)
    geo = json.load(open(a.georef)); tr = json.load(open(a.trace)); gates = json.load(open(a.gates)); bld = json.load(open(a.build))
    order = json.load(open(a.order)) if a.order else None
    lap = json.load(open(a.laptest)) if a.laptest else None
    width = gates.get('width_m', 5.0)
    stated = a.stated_m or (order or {}).get('stated_m')
    rows, notes = plain_checks(gates, lap, E, N, s, width, lead)
    Q = questions(gates, order, tr, E, N, s, width, stated, a.ask)
    letters = {k: v for k, v in tr['letters'].items() if k.lower() not in ('start', 'finish')}
    fv, iv, fsz = overlay(a.flyer, geo['affine_flyer'], E, N, s, letters, geo.get('panel'), notes, os.path.join(a.out, 'overlay.jpg'), lead=lead)
    drawn = [o['best']['trail_en'] for o in (order, json.load(open(a.lead_order)) if a.lead_order else None) if o]
    av, ai, asz = above(E, N, s, drawn, feats, meta, a.dtm, a.dsm, letters, notes, os.path.join(a.out, 'above.jpg'), lead=lead)
    shots = []
    if a.shots and os.path.exists(os.path.join(a.shots, 'shots.json')):
        for sh in json.load(open(os.path.join(a.shots, 'shots.json')))['shots']:
            shutil.copy2(os.path.join(a.shots, sh['file']), os.path.join(a.out, 'shots', sh['file']))
            g = sh['grade']; slope = 'flat' if abs(g) < 1.5 else f'{abs(g):.0f} % {"up" if g > 0 else "down"}'
            at = '' if not lead else 'Start section, ' if sh['s'] < lead[2][-1] else 'Lap, '
            shots.append({'file': 'shots/' + sh['file'], 'cap': f"{at}{km(sh['s'] - (lead[2][-1] if at == 'Lap, ' else 0))} · {slope}"})
    riders = []
    if lap:
        for r in lap['riders']:
            t = round(r['time']); riders.append({'r': f"{r['kg']} kg, {r['W']} W", 't': f'{t // 60}:{t % 60:02d}', 'slow': f"{r['minKmh']} km/h at {km(r['minAtM'])}", 'stall': r['stalls']})
    ref = next((r for r in (lap or {}).get('riders', []) if r['kg'] == 75 and r['W'] == 250), None)
    counts = {k: sum(1 for r in rows if r['status'] == k) for k in ('pass', 'warn', 'fail')}
    D = {'start_m': round(lead[2][-1]) if lead else 0, 'name': C.get('name', a.line), 'line': a.line, 'km': round(s[-1] / 1000, 2), 'climb': round(bld.get('climb_m', 0)),
         'lap75': (f"{round(ref['time']) // 60}:{round(ref['time']) % 60:02d}" if ref else None),
         'counts': counts, 'checks': rows, 'notes': [{k: v for k, v in n.items() if k != 'en'} for n in notes],
         'letters': bool(letters), 'questions': Q, 'riders': riders, 'shots': shots,
         'fixes': [re.sub(r'\s*\(user correction\)', '', o['reason']) for o in tr.get('overrides', []) if o.get('source') == 'user'],
         'views': {'flyer': {'fwd': fv, 'inv': iv, 'size': fsz}, 'above': {'fwd': av, 'inv': ai, 'size': asz}}}
    page = open(os.path.join(HERE, 'pack.html')).read()
    page = page.replace('{{TITLE}}', a.title).replace('{{NAME}}', D['name']).replace('{{DATA}}', json.dumps(D, default=lambda o: o.item() if hasattr(o, 'item') else o.tolist()).replace('<', '\\u003c'))
    open(os.path.join(a.out, 'index.html'), 'w').write(page)
    files = {'overlay.jpg': os.path.abspath(os.path.join(a.out, 'overlay.jpg')), 'above.jpg': os.path.abspath(os.path.join(a.out, 'above.jpg'))}
    for sh in shots: files[sh['file']] = os.path.abspath(os.path.join(a.out, sh['file']))
    json.dump(files, open(os.path.join(a.out, 'files.json'), 'w'), indent=1)
    print(f"{a.out}/index.html: {counts['fail']} fail, {counts['warn']} warn; {len(Q)} questions; {len(shots)} shots; {len(notes)} map notes")
    return 0


if __name__ == '__main__':
    sys.exit(main())
