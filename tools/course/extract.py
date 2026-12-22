"""Trace step 1: pull the drawn course line out of a race flyer or course map image (docs/course-pipeline.md 2.3).

image -> map panel -> colour masks (route colours, checkpoint discs, start/finish markers) -> dash pieces (small,
elongated blobs; solid lines are cut into tiles) -> dash-to-dash links -> gap closing (corners, discs, faint runs) ->
keep only what is attached to a checkpoint disc or start/finish marker -> route graph in image pixels.

The flyer is reference only: nothing from it is copied into the game. Outputs stay in the course's private folder.

  python3 -I tools/course/extract.py FLYER.jpg --out route_px.json [--debug route_extract.png]
          [--route white,orange] [--disc yellow] [--start green] [--finish red]

Colours are preset names (white, orange, red, blue, yellow, green, pink, black) or "rgb:R,G,B[:tol]" sampled from
the map's own legend. Proven on the Thornes Park flyer: median 1.8 m from hand-read corners.
"""
import argparse, json, math, re, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
import networkx as nx


def colour_mask(P, name):
    """boolean mask of pixels of a named colour (or rgb:R,G,B[:tol]) in an RGB int array"""
    R, G, B = P[..., 0], P[..., 1], P[..., 2]
    mn, mx = P.min(-1), P.max(-1)
    if name.startswith('rgb:'):
        parts = name[4:].split(':'); c = np.array([float(v) for v in parts[0].split(',')]); tol = float(parts[1]) if len(parts) > 1 else 60
        return np.abs(P - c).sum(-1) < tol
    presets = {
        'white': lambda: (mn > 175) & (mx - mn < 50),
        'orange': lambda: (R > 150) & (G > 70) & (R - B > 75) & (R - G > 30) & ~((R > 190) & (G > 165)),
        'yellow': lambda: (R > 190) & (G > 165) & (B < 130) & (R - B > 90),
        'red': lambda: (R > 200) & (G < 130) & (B < 130),
        'green': lambda: (G > 150) & (R < 110) & (B > 80) & (B < 150) & (G - R > 80),
        'blue': lambda: (B > 150) & (B - R > 70) & (B - G > 30),
        'pink': lambda: (R > 200) & (B > 120) & (G < 120) & (R - G > 100),
        'black': lambda: mx < 50,
    }
    if name not in presets: raise SystemExit(f'unknown colour {name!r}: use {", ".join(presets)} or rgb:R,G,B[:tol]')
    return presets[name]()


def colour_list(s):
    """'white,rgb:55,62,150:45,orange' -> ('white', 'rgb:55,62,150:45', 'orange'): commas inside an rgb: colour stay"""
    return tuple(re.findall(r'rgb:\d+,\d+,\d+(?::\d+)?|[a-z]+', s))


def find_panel(im):
    """the map panel: the largest region enclosed by the flyer's frame colour (rows that are mostly one saturated
    colour). Falls back to the whole image for a map with no frame."""
    H, W, _ = im.shape
    fc = None
    for y in range(H):
        row = im[y]; c = np.median(row[W // 8: -W // 8], 0)
        if (np.abs(row - c).sum(-1) < 40).mean() > 0.6 and c.max() - c.min() > 60: fc = c; break
    if fc is None: return 0, 0, W, H, None
    m = np.abs(im - fc).sum(-1) < 60
    hole = ndi.binary_fill_holes(m) & ~m
    lab, n = ndi.label(hole)
    if n == 0: return 0, 0, W, H, fc
    k = int(np.argmax(ndi.sum(hole, lab, range(1, n + 1)))) + 1
    sl = ndi.find_objects(lab)[k - 1]
    if (sl[1].stop - sl[1].start) * (sl[0].stop - sl[0].start) < 0.05 * W * H: return 0, 0, W, H, fc
    return sl[1].start, sl[0].start, sl[1].stop, sl[0].stop, fc


def blobs(mask, amin, amax):
    lab, n = ndi.label(ndi.binary_fill_holes(mask))
    out = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        a = (lab[sl] == i).sum()
        if amin <= a <= amax:
            yy, xx = np.nonzero(lab[sl] == i)
            out.append([float(xx.mean() + sl[1].start), float(yy.mean() + sl[0].start), float(math.sqrt(a / math.pi))])
    return out


def pca(xs, ys):
    cov = np.cov(np.vstack([xs, ys])) if len(xs) > 2 else np.eye(2)
    ev, evec = np.linalg.eigh(cov)
    return 4 * math.sqrt(max(ev[1], 1e-6)), 4 * math.sqrt(max(ev[0], 1e-6)), evec[:, 1]


def dashes_of(mask, colour, discs, tile=9):
    """dash = small elongated blob. A long thin blob (a solid or blurred-together line) is cut into tile-sized pieces,
    each treated as a dash; thick blobs (roofs, text boxes) are rejected."""
    lab, n = ndi.label(mask, structure=np.ones((3, 3)))
    pieces = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        yy, xx = np.nonzero(lab[sl] == i)
        xs, ys = xx + sl[1].start, yy + sl[0].start
        if len(xs) < 4: continue
        major, minor, u = pca(xs, ys)
        if len(xs) <= 90 and major <= 26: pieces.append((xs, ys)); continue
        cells = {}
        for x, y in zip(xs, ys): cells.setdefault((x // tile, y // tile), []).append((x, y))
        sub = [np.array(v) for v in cells.values() if len(v) >= 4]
        if not sub or np.median([len(v) for v in sub]) > 4.5 * tile: continue
        pieces += [(v[:, 0], v[:, 1]) for v in sub]
    out = []
    for xs, ys in pieces:
        c = np.array([xs.mean(), ys.mean()])
        if any(math.hypot(c[0] - d[0], c[1] - d[1]) < d[2] + 3 for d in discs): continue
        major, minor, u = pca(xs, ys)
        if major < 3.5 or major > 26 or minor > 5.5 or major / max(minor, 0.5) < 1.6: continue
        out.append({'c': c, 'u': u, 'half': major / 2, 'colour': colour, 'area': len(xs)})
    return out


def extract(image_path, route=('white', 'orange'), disc='yellow', start='green', finish='red', gap=13.0):
    im = np.array(Image.open(image_path).convert('RGB')).astype(int)
    x0, y0, x1, y1, fc = find_panel(im)
    P = im[y0:y1, x0:x1]
    discs = [d for d in blobs(colour_mask(P, disc), 60, 600) if d[2] > 4.5] if disc else []
    reds = sorted(blobs(colour_mask(P, finish), 8, 400), key=lambda b: -b[2]) if finish else []
    greens = sorted(blobs(colour_mask(P, start), 8, 400), key=lambda b: -b[2]) if start else []
    D = []
    for c in route: D += dashes_of(colour_mask(P, c), c, discs)

    def ends(d): return [d['c'] - d['u'] * d['half'], d['c'] + d['u'] * d['half']]
    links = []
    for i in range(len(D)):
        for j in range(i + 1, len(D)):
            if np.hypot(*(D[i]['c'] - D[j]['c'])) > gap + D[i]['half'] + D[j]['half'] + 2: continue
            best = None
            for pi in ends(D[i]):
                for pj in ends(D[j]):
                    g = np.hypot(*(pj - pi))
                    if best is None or g < best[0]: best = (g, pi, pj)
            g = best[0]
            if g > gap: continue
            v = D[j]['c'] - D[i]['c']; v = v / (np.hypot(*v) + 1e-9)
            ai, aj = abs(float(v @ D[i]['u'])), abs(float(v @ D[j]['u']))
            if (min(ai, aj) > 0.55 and max(ai, aj) > 0.8) or g < 3.0: links.append((i, j, g))
    Gd = nx.Graph(); Gd.add_nodes_from(range(len(D)))
    for i, j, g in links: Gd.add_edge(i, j, gap=g)
    keep = set()
    for comp in nx.connected_components(Gd):
        if len(comp) >= 2: keep |= comp
    Gk = Gd.subgraph(keep).copy()
    pos = {i: D[i]['c'] for i in Gk.nodes}
    col_of = {i: D[i]['colour'] for i in Gk.nodes}

    def prune_triangles(G):
        """a dash linked to both its neighbour and its neighbour's neighbour makes a triangle: drop the longest side"""
        changed = True
        while changed:
            changed = False
            for a, b, c in [tuple(cl) for cl in nx.enumerate_all_cliques(G) if len(cl) == 3]:
                if not (G.has_edge(a, b) and G.has_edge(b, c) and G.has_edge(a, c)): continue
                sides = sorted([(np.hypot(*(pos[a] - pos[b])), a, b), (np.hypot(*(pos[b] - pos[c])), b, c), (np.hypot(*(pos[a] - pos[c])), a, c)], key=lambda t: t[0])
                G.remove_edge(sides[-1][1], sides[-1][2]); changed = True

    for n_, dd in enumerate(discs): k = ('disc', n_); Gk.add_node(k); pos[k] = np.array(dd[:2]); col_of[k] = 'disc'
    for nm, lst in (('red', reds), ('green', greens)):
        if lst: k = ('mk', nm); Gk.add_node(k); pos[k] = np.array(lst[0][:2]); col_of[k] = nm

    def heading(i):
        nb = list(Gk.neighbors(i))
        if len(nb) == 1:
            v = pos[i] - pos[nb[0]]; return [v / (np.hypot(*v) + 1e-9)]
        v = D[i]['u'] if not isinstance(i, tuple) else np.array([1.0, 0.0])
        return [v, -v]

    prune_triangles(Gk)
    # close gaps: every loose end looks ahead along its chain for another dash, disc or marker within a cone
    for rnd in range(3):
        loose = [i for i in Gk.nodes if not isinstance(i, tuple) and Gk.degree(i) <= 1]
        for i in loose:
            best = None
            for h in heading(i):
                for k in Gk.nodes:
                    if k == i or Gk.has_edge(i, k): continue
                    v = pos[k] - pos[i]; dist = np.hypot(*v)
                    lim = 34 + (discs[k[1]][2] if isinstance(k, tuple) and k[0] == 'disc' else 0)
                    if dist < 1 or dist > lim: continue
                    cosang = float(v @ h) / dist
                    if isinstance(k, tuple): ok = cosang > 0.3 or dist < 16
                    elif Gk.degree(k) <= 1 and dist < 36:
                        hk = heading(k)[0] if Gk.degree(k) == 1 else None
                        ok = cosang > 0.2 and (hk is None or float(-v @ hk) / dist > 0.2)
                    else: ok = cosang > 0.82
                    if ok and (best is None or dist < best[0]): best = (dist, k)
            if best: Gk.add_edge(i, best[1], gap=best[0])
    # sharp corners: two loose ends whose forward rays meet within 30 px -> a corner node at the meeting point
    loose = [i for i in Gk.nodes if not isinstance(i, tuple) and Gk.degree(i) == 1]
    used = set(); ncorner = 0
    for a in loose:
        for b in loose:
            if a >= b or a in used or b in used: continue
            if np.hypot(*(pos[a] - pos[b])) > 45: continue
            ha, hb = heading(a)[0], heading(b)[0]
            M = np.array([ha, -hb]).T
            if abs(np.linalg.det(M)) < 0.15: continue
            t, u_ = np.linalg.solve(M, pos[b] - pos[a])
            if 0 <= t <= 30 and 0 <= u_ <= 30:
                k = ('corner', ncorner); ncorner += 1
                pos[k] = pos[a] + ha * t; col_of[k] = col_of[a]
                Gk.add_edge(a, k); Gk.add_edge(k, b); used |= {a, b}
    # a checkpoint disc sits on the line and interrupts it: link it to route nodes just outside its rim
    for k in [k for k in Gk.nodes if isinstance(k, tuple) and k[0] == 'disc']:
        r_ = discs[k[1]][2]
        for i in [i for i in Gk.nodes if not isinstance(i, tuple)]:
            if np.hypot(*(pos[i] - pos[k])) < r_ + 11 and not Gk.has_edge(i, k) and Gk.degree(i) <= 2:
                if not any(np.hypot(*(pos[j] - pos[k])) < np.hypot(*(pos[i] - pos[k])) for j in Gk.neighbors(i) if not isinstance(j, tuple)):
                    Gk.add_edge(i, k)
    prune_triangles(Gk)
    # the course is what the discs / markers sit on: anything not attached to one is clutter (roofs, legend, text)
    for k in [k for k in Gk.nodes if isinstance(k, tuple) and Gk.degree(k) == 0]: Gk.remove_node(k)
    for comp in list(nx.connected_components(Gk)):
        anchored = any(isinstance(k, tuple) and k[0] != 'corner' for k in comp)
        if sum(1 for k in comp if not isinstance(k, tuple)) < 4 or not anchored: Gk.remove_nodes_from(comp)

    nodes = {i: [float(pos[i][0] + x0), float(pos[i][1] + y0), col_of[i]] for i in Gk.nodes}
    def ecol(i, j):
        a, b = col_of[i], col_of[j]
        if a in route and b in route: return a if a == b else 'mixed'
        return a if a in route else b
    order = sorted(nodes, key=lambda k: (isinstance(k, tuple), str(k)))
    idx = {k: n for n, k in enumerate(order)}
    kind = lambda k: ('disc%d' % k[1]) if isinstance(k, tuple) and k[0] == 'disc' else ('corner' if isinstance(k, tuple) and k[0] == 'corner' else (k[1] if isinstance(k, tuple) else 'dash'))
    return {
        'image': str(image_path), 'panel': [int(x0), int(y0), int(x1), int(y1)],
        'colours': {'route': list(route), 'disc': disc, 'start': start, 'finish': finish},
        'nodes': [nodes[k] for k in order], 'node_kind': [kind(k) for k in order],
        'edges': [[idx[i], idx[j], ecol(i, j)] for i, j in Gk.edges],
        'discs': [[d[0] + x0, d[1] + y0, d[2]] for d in discs],
        'markers': {'red': [reds[0][0] + x0, reds[0][1] + y0] if reds else None,
                    'green': [greens[0][0] + x0, greens[0][1] + y0] if greens else None},
        'stats': {'dash_candidates': len(D)},
    }


def debug_png(out, image_path, path, Z=2):
    im = np.array(Image.open(image_path).convert('RGB')).astype(int)
    x0, y0, x1, y1 = out['panel']
    dbg = Image.fromarray((im[y0:y1, x0:x1] * 0.45).astype(np.uint8)).resize(((x1 - x0) * Z, (y1 - y0) * Z), Image.NEAREST)
    d = ImageDraw.Draw(dbg)
    pal = [(255, 255, 255), (255, 140, 0), (90, 170, 255), (255, 80, 200)]
    col = {c: pal[i % len(pal)] for i, c in enumerate(out['colours']['route'])}; col['mixed'] = (255, 0, 255)
    for i, j, c in out['edges']:
        a, b = out['nodes'][i], out['nodes'][j]
        d.line([((a[0] - x0) * Z, (a[1] - y0) * Z), ((b[0] - x0) * Z, (b[1] - y0) * Z)], fill=col.get(c, (255, 0, 255)), width=3)
    for x, y, r in out['discs']:
        d.ellipse([((x - x0) - r) * Z, ((y - y0) - r) * Z, ((x - x0) + r) * Z, ((y - y0) + r) * Z], outline=(255, 255, 0), width=3)
    for k, c in (('red', (255, 60, 60)), ('green', (60, 255, 60))):
        m = out['markers'][k]
        if m: d.rectangle([(m[0] - x0) * Z - 6, (m[1] - y0) * Z - 6, (m[0] - x0) * Z + 6, (m[1] - y0) * Z + 6], outline=c, width=3)
    dbg.save(path)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('image'); ap.add_argument('--out', required=True); ap.add_argument('--debug')
    ap.add_argument('--route', default='white,orange'); ap.add_argument('--disc', default='yellow')
    ap.add_argument('--start', default='green'); ap.add_argument('--finish', default='red')
    a = ap.parse_args(argv)
    out = extract(a.image, colour_list(a.route), a.disc or None, a.start or None, a.finish or None)
    json.dump(out, open(a.out, 'w'))
    if a.debug: debug_png(out, a.image, a.debug)
    deg = np.bincount(np.array([e[:2] for e in out['edges']]).ravel(), minlength=len(out['nodes'])) if out['edges'] else np.zeros(1, int)
    print(f"panel {out['panel']}; dash candidates {out['stats']['dash_candidates']}, kept {len(out['nodes'])} nodes, {len(out['edges'])} links")
    print('node degree histogram', np.bincount(deg).tolist())
    print('discs', [[round(v, 1) for v in dd] for dd in out['discs']])
    print('markers', out['markers'])
    return 0 if out['edges'] else 1


if __name__ == '__main__':
    sys.exit(main())
