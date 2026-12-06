"""Levels bridge decks in features.json without a full rebuild.

The bare-earth DTM drops into the river/rail cutting under a bridge, and a bridge piece's own end points are sampled
right where that drop starts, so decks (and often the last few metres of approach road) sag several metres. The
riding line is levelled differently, so the rider ended up floating above a sagging deck. Real road bridges here run
straight across from one approach to the other.

For every drivable bridge piece: gather the bridge plus ~40 m of connected road on each side, take the upper convex
hull of (distance, height) - a taut string laid over the top - and raise any point below it (never lower; at most
6 m). Real humps survive; sags are filled. Roads that meet a raised vertex are blended back over 20 m so there's no
step at junctions.

Run:  python3 -I tools/fix_bridge_decks.py   (idempotent)"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "data", "features.json")
NONDRIVE = {"footway", "path", "steps", "track", "cycleway", "pedestrian", "bridleway"}
APPROACH = 40.0
SNAP = 1.5


def d2(a, b):
    return math.hypot(a[0] - b[0], a[2] - b[2])


def main():
    f = json.load(open(OUT))
    R = f["roads"]
    drive = [i for i, r in enumerate(R) if r["k"] not in NONDRIVE and len(r["p"]) > 1 and not r.get("tu")]
    ends = []   # (road index, which end 0/-1, point)
    for i in drive:
        ends.append((i, 0, R[i]["p"][0]))
        ends.append((i, -1, R[i]["p"][-1]))

    def touching(pt, skip):
        return [(i, e) for (i, e, q) in ends if i not in skip and d2(q, pt) < SNAP]

    def heading(r, e):
        p = r["p"]
        a, b = (p[0], p[min(2, len(p) - 1)]) if e == 0 else (p[-1], p[max(-3, -len(p))])
        dx, dz = b[0] - a[0], b[2] - a[2]
        l = math.hypot(dx, dz) or 1
        return dx / l, dz / l      # pointing away from that end, into the road

    def walk(pt, out_dir, skip, name):
        """Follow connected road outwards from pt for APPROACH metres -> list of (road, vertex, dist)."""
        chain, dist, cur, d_out = [], 0.0, pt, out_dir
        seen = set(skip)
        while dist < APPROACH:
            cands = touching(cur, seen)
            if not cands:
                break
            # prefer the same street name, then the straightest continuation
            def score(c):
                hx, hz = heading(R[c[0]], c[1])
                return (R[c[0]].get("n") == name, hx * d_out[0] + hz * d_out[1])
            i, e = max(cands, key=score)
            hx, hz = heading(R[i], e)
            if hx * d_out[0] + hz * d_out[1] < 0.3:
                break
            seen.add(i)
            p = R[i]["p"]
            idx = list(range(len(p))) if e == 0 else list(range(len(p) - 1, -1, -1))
            prev = p[idx[0]]
            for k in idx[1:]:
                dist += d2(p[k], prev)
                prev = p[k]
                chain.append((i, k, dist))
                if dist >= APPROACH:
                    break
            cur = prev
            l = math.hypot(*heading(R[i], -1 if e == 0 else 0)) or 1
            hx2, hz2 = heading(R[i], -1 if e == 0 else 0)
            d_out = (-hx2, -hz2)
        return chain

    raised = {}   # (road, vertex) -> new y
    nb = 0
    for bi in drive:
        r = R[bi]
        if not r.get("br"):
            continue
        p = r["p"]
        L = [0.0]
        for k in range(1, len(p)):
            L.append(L[-1] + d2(p[k], p[k - 1]))
        hx0, hz0 = heading(r, 0)
        hx1, hz1 = heading(r, -1)
        before = walk(p[0], (-hx0, -hz0), {bi}, r.get("n"))
        after = walk(p[-1], (-hx1, -hz1), {bi}, r.get("n"))
        pts = [(-d, i, k) for (i, k, d) in reversed(before)] + [(L[k], bi, k) for k in range(len(p))] + [(L[-1] + d, i, k) for (i, k, d) in after]
        if len(pts) < 3:
            continue
        S = [s for s, _, _ in pts]
        Y = [raised.get((i, k), R[i]["p"][k][1]) for _, i, k in pts]
        # upper convex hull (monotone chain over s)
        hull = []
        for j in range(len(S)):
            while len(hull) >= 2:
                a, b = hull[-2], hull[-1]
                if (S[b] - S[a]) * (Y[j] - Y[a]) - (Y[b] - Y[a]) * (S[j] - S[a]) >= 0:
                    hull.pop()
                else:
                    break
            hull.append(j)
        h = 0
        maxlift = 0.0
        for j in range(len(S)):
            while h + 1 < len(hull) - 1 and S[hull[h + 1]] <= S[j]:
                h += 1
            a, b = hull[h], hull[min(h + 1, len(hull) - 1)]
            t = 0 if S[b] == S[a] else (S[j] - S[a]) / (S[b] - S[a])
            top = Y[a] + (Y[b] - Y[a]) * t
            lift = min(6.0, top - Y[j])
            if lift > 0.05:
                _, i, k = pts[j]
                raised[(i, k)] = round(Y[j] + lift, 2)
                maxlift = max(maxlift, lift)
        if maxlift > 0.05:
            nb += 1
            print(f"  bridge {r.get('n') or r['k']}: deck sag up to {maxlift:.1f} m levelled")

    # apply, then blend any road meeting a raised vertex (that wasn't raised itself) over 20 m
    for (i, k), y in raised.items():
        R[i]["p"][k][1] = y
    moved = [(R[i]["p"][k], y) for (i, k), y in raised.items()]
    blended = 0
    for i in drive:
        p = R[i]["p"]
        for e in (0, -1):
            if (i, 0 if e == 0 else len(p) - 1) in raised:
                continue
            q = p[e]
            hit = [y for (pt, y) in moved if d2(pt, q) < SNAP]
            if not hit:
                continue
            dy = max(hit) - q[1]
            if dy <= 0.05:
                continue
            idx = list(range(len(p))) if e == 0 else list(range(len(p) - 1, -1, -1))
            dist, prev = 0.0, p[idx[0]]
            for k in idx:
                dist += d2(p[k], prev)
                prev = p[k]
                if dist >= 20 or (i, k) in raised:
                    break
                w = 1 - dist / 20
                w = w * w * (3 - 2 * w)
                p[k][1] = round(p[k][1] + dy * w, 2)
            blended += 1
    json.dump(f, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
    print(f"levelled {nb} bridges, {len(raised)} vertices raised, {blended} joining roads blended")


if __name__ == "__main__":
    main()
