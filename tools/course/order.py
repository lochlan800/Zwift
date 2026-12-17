"""Trace step 2: order of travel (docs/course-pipeline.md 2.3).

Turns the extracted line graph (extract.py) into a junction graph and lists every trail that visits the checkpoint
letters in the legend's order, using each drawn stretch at most once. Trails are ranked by
  1. no crossing of the rider's own path at a junction visited twice (arms must pair adjacent, not interleaved),
  2. closeness to the lap length stated on the map.
If the best two are within 2 % of each other the choice is flagged as a question for the approval pack.

Letters are read off the map by Claude (vision) as rough pixel positions; each is snapped to the nearest disc found
by extract.py. The start is the start marker (or a letter read as "Start").

  python3 -I tools/course/order.py --route-px route_px.json --georef georef.json --sequence Start,A,B,C,D,E \\
      --letters "A:548,863 B:565,945 C:607,862 D:741,863 E:384,777" --stated-m 2000 --out order.json

On Thornes this picks "turn right at B" (the loop the other way round crosses itself), which was correction #1.
"""
import argparse, itertools, json, math, sys
import numpy as np
import networkx as nx


def parse_letters(s):
    out = {}
    for tok in s.replace(';', ' ').split():
        k, v = tok.split(':'); x, y = v.split(','); out[k] = (float(x), float(y))
    return out


def junction_graph(r, name_px, start_marker='green'):
    G = nx.Graph()
    for n, (x, y, c) in enumerate(r['nodes']): G.add_node(n, p=np.array([x, y]), kind=r['node_kind'][n])
    for i, j, c in r['edges']: G.add_edge(i, j, c=c)
    disc_nodes = {n for n in G.nodes if G.nodes[n]['kind'].startswith('disc')}
    name = {}
    for L, (x, y) in name_px.items():
        cands = disc_nodes if L != 'Start' else set(G.nodes)
        if not cands: raise SystemExit('no checkpoint discs were extracted from the map')
        n = min(cands, key=lambda n: np.hypot(*(G.nodes[n]['p'] - (x, y))))
        if np.hypot(*(G.nodes[n]['p'] - (x, y))) > 25: print(f'warning: letter {L} read at {x:.0f},{y:.0f} is {np.hypot(*(G.nodes[n]["p"] - (x, y))):.0f} px from the nearest disc', file=sys.stderr)
        name[n] = L
    if 'Start' not in name.values():
        st = [n for n in G.nodes if G.nodes[n]['kind'] == start_marker]
        if not st: raise SystemExit('no start marker found: read the start position and pass it as a letter "Start:x,y"')
        name[st[0]] = 'Start'
    # junctions: nodes of degree >= 3 within 35 px of each other are one junction
    clusters = []
    for n in [n for n in G.nodes if G.degree(n) >= 3]:
        for cl in clusters:
            if all(np.hypot(*(G.nodes[n]['p'] - G.nodes[m]['p'])) < 35 for m in cl): cl.append(n); break
        else: clusters.append([n])
    for comp in clusters:
        if len(comp) < 2: continue
        keep = next((n for n in comp if n in name), comp[0])
        for n in comp:
            if n == keep: continue
            for m in list(G.neighbors(n)):
                if m != keep and m not in comp: G.add_edge(keep, m, c=G.edges[n, m]['c'])
            G.remove_node(n)
        if keep not in name: G.nodes[keep]['p'] = np.mean([r['nodes'][n][:2] for n in comp], 0)
    key = {n for n in G.nodes if G.degree(n) != 2 or n in name}
    chains, seen = [], set()
    for k in key:
        for m in G.neighbors(k):
            if (k, m) in seen: continue
            path = [k, m]
            while path[-1] not in key:
                nxt = [q for q in G.neighbors(path[-1]) if q != path[-2]]
                if not nxt: break
                path.append(nxt[0])
            seen.add((path[-1], path[-2])); seen.add((k, m))
            pts = np.array([G.nodes[q]['p'] for q in path])
            cols = {G.edges[path[i], path[i + 1]]['c'] for i in range(len(path) - 1)}
            chains.append({'a': path[0], 'b': path[-1], 'pts': pts, 'len_px': float(np.hypot(*np.diff(pts, axis=0).T).sum()), 'colours': sorted(cols)})
    uniq = []
    for c in sorted(chains, key=lambda c: c['len_px']):
        if any({c['a'], c['b']} == {u['a'], u['b']} and c['len_px'] < 45 for u in uniq): continue
        uniq.append(c)
    return G, name, uniq


def arm_angle(c, at, fwd=None):
    if fwd is None: fwd = c['a'] == at
    pts = c['pts'] if fwd else c['pts'][::-1]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    q = pts[min(np.searchsorted(s, 12), len(pts) - 1)]
    return math.atan2(-(q[1] - pts[0][1]), q[0] - pts[0][0])


def crosses(chains, node, passes):
    """passes = [((in_edge, in_fwd), (out_edge, out_fwd))] at one node: True if two passes interleave in the cyclic
    order of arms (the rider would cut across their own earlier path)"""
    arr = lambda e, f: arm_angle(chains[e], node, not f) % (2 * math.pi)
    dep = lambda e, f: arm_angle(chains[e], node, f) % (2 * math.pi)
    for ((a1, fa1), (b1, fb1)), ((a2, fa2), (b2, fb2)) in itertools.combinations(passes, 2):
        seq = [t for _, t in sorted([(arr(a1, fa1), 1), (dep(b1, fb1), 1), (arr(a2, fa2), 2), (dep(b2, fb2), 2)])]
        if seq in ([1, 2, 1, 2], [2, 1, 2, 1]): return True
    return False


def order(r, name_px, sequence, stated_m, mpp, start_marker='green', limit=200000):
    G, name, chains = junction_graph(r, name_px, start_marker)
    inv = {v: k for k, v in name.items()}
    missing = [L for L in sequence if L not in inv]
    if missing: raise SystemExit(f'letters not found on the map: {missing}')
    targets = [inv[L] for L in sequence]
    adj = {}
    for i, c in enumerate(chains):
        adj.setdefault(c['a'], []).append((i, c['b'], True)); adj.setdefault(c['b'], []).append((i, c['a'], False))
    results = []
    def dfs(node, used, trail, li):
        if len(results) >= limit: return
        if li == len(targets): results.append(list(trail)); return
        for e, nb, fwd in adj.get(node, []):
            if e in used: continue
            used.add(e); trail.append((e, node, nb, fwd))
            dfs(nb, used, trail, li + 1 if nb == targets[li] else li)
            used.discard(e); trail.pop()
    dfs(targets[0], set(), [], 1)
    ranked = []
    for t in results:
        L = sum(chains[e]['len_px'] for e, _, _, _ in t) * mpp
        passes = {}
        for k in range(len(t) - 1): passes.setdefault(t[k][2], []).append(((t[k][0], t[k][3]), (t[k + 1][0], t[k + 1][3])))
        x = [n for n, ps in passes.items() if len(ps) > 1 and crosses(chains, n, ps)]
        twice = [n for n, ps in passes.items() if len(ps) > 1]
        score = -(abs(L - stated_m) / stated_m if stated_m else 0) - 0.5 * len(x)
        ranked.append({'score': score, 'length_m': L, 'crossings': x, 'junctions_twice': twice, 'trail': t})
    ranked.sort(key=lambda z: -z['score'])
    label = lambda n: name.get(n, f'j{n}')
    def describe(t):
        seq = [label(t[0][1])]
        for e, _, nb, f in t:
            seq.append(label(nb) + ('(loop ' + ('fwd' if f else 'rev') + ')' if chains[e]['a'] == chains[e]['b'] else ''))
        return ' > '.join(seq)
    def pts_of(t):
        p = [chains[t[0][0]]['pts'][0 if t[0][3] else -1].tolist()]
        for e, a, b, f in t:
            q = chains[e]['pts'] if f else chains[e]['pts'][::-1]
            p += q[1:].tolist()
        return p
    return {'graph': {'key_nodes': len({c['a'] for c in chains} | {c['b'] for c in chains}), 'chains': len(chains)},
            'n_trails': len(results), 'truncated': len(results) >= limit,
            'candidates': [{'score': round(c['score'], 3), 'length_m': round(c['length_m'], 1), 'crossings': [label(n) for n in c['crossings']],
                            'junctions_twice': [label(n) for n in c['junctions_twice']], 'path': describe(c['trail'])} for c in ranked[:8]],
            'best': {'trail_px': pts_of(ranked[0]['trail']), 'length_m': round(ranked[0]['length_m'], 1),
                     'junctions_twice': [{'name': label(n), 'px': G.nodes[n]['p'].tolist()} for n in ranked[0]['junctions_twice']]} if ranked else None,
            'letters': {L: {'px': G.nodes[n]['p'].tolist()} for n, L in name.items()},
            'question': (len(ranked) > 1 and ranked[0]['score'] - ranked[1]['score'] < 0.02)}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--route-px', required=True); ap.add_argument('--georef', required=True)
    ap.add_argument('--sequence', required=True, help='letters in the legend order, e.g. Start,A,B,C,D,E')
    ap.add_argument('--letters', required=True, help='rough pixel position of each letter, "A:x,y B:x,y ..."')
    ap.add_argument('--stated-m', type=float, help='lap length printed on the map')
    ap.add_argument('--start-marker', default='green'); ap.add_argument('--out')
    a = ap.parse_args(argv)
    r = json.load(open(a.route_px)); g = json.load(open(a.georef))
    A = np.array(g['affine_flyer']); mpp = math.sqrt(abs(np.linalg.det(A[:, :2])))
    res = order(r, parse_letters(a.letters), a.sequence.split(','), a.stated_m, mpp, a.start_marker)
    print(f"junction graph: {res['graph']['chains']} stretches; {res['n_trails']} trails visit {a.sequence} in order"
          + (f"; stated lap {a.stated_m:.0f} m" if a.stated_m else ''))
    for c in res['candidates'][:6]:
        print(f"  score {c['score']:+.3f}  {c['length_m']:5.0f} m  crossings at {c['crossings'] or 'none'}  : {c['path']}")
    if res['question']: print('  -> the top two are close: ask the user (approval pack question)')
    if res['best']:
        P = np.array(res['best']['trail_px']); EN = np.c_[P, np.ones(len(P))] @ A.T
        res['best']['trail_en'] = np.round(EN, 2).tolist()
        for j in res['best']['junctions_twice']: j['en'] = np.round(A @ [*j['px'], 1], 1).tolist()
    for v in res['letters'].values(): v['en'] = np.round(A @ [*v['px'], 1], 1).tolist()
    res['sequence'] = a.sequence.split(','); res['stated_m'] = a.stated_m
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)
    return 0 if res['best'] and not res['best'] is None and not res['candidates'][0]['crossings'] else 1


if __name__ == '__main__':
    sys.exit(main())
