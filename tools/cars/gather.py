"""Step 1: every vehicle of the CARLA content library that we use -> one list of triangles with what each is made of.
   python3 -B gather.py <library folder> <work folder> [names...]
   Only shapes and plain colours are taken over: no pictures, badges, lettering or number plates. The cars come out with the wheel on the right."""
import io, os, sys
import numpy as np
from PIL import Image
import mesh, skel, ue

PAINT, PAINT2, SOLID, GLASS, LAMP, HEAD, TAIL, AMBER, CLEAR, PLATE, GAP = range(11)
C = 'Static/Car/4Wheeled/'; K = C + 'ParkedVehicles/'; V = 'Static/Truck/Sprinter/'; B = 'Static/Bus/Mitsubishi_FusoRosa/'
FILES = dict(
    micra=[C + 'Nissan_Micra/SM_NissanMicra'], c3=[C + 'Citroen/SM_Citroen_C3'], leon=[C + 'Leon/SM_SeatLeon'], mini=[K + 'Mini2021/SM_Mini2021_parked'], tesla=[K + 'TeslaM3/SM_TeslaM3_parked'],
    etron=[C + 'AudiETron/SM_EtronParked'], merc=[K + 'MercedesCCC/SM_MercedesCCC_Parked'], patrol=[K + 'NissanPatrol2021/SM_NissanPatrol2021_parked'], t2=[K + 'VolkswagenT2/SM_VolkswagenT2_2021_Parked'],
    van=['sk:' + V + 'SK_Sprinter', V + 'SM_Glass_Sprinter_Ext1', V + 'SM_Sprinter_DoorL@5', V + 'SM_Sprinter_DoorR@6', V + 'SM_DoorL_Sprinter_Ext1_DoorL', V + 'SM_DoorR_Sprinter_Ext1_DoorR', V + 'SM_Sprinter_Lights'],
    bus=['sk:' + B + 'SK_Mitsubishi_FusoRosa', B + 'Glasses/SM_glass_ext_1_FusoRosa', B + 'Glasses/SM_glass_Ext_2_FusoRosa', B + 'SM_Lights_FusoRosa'])
FLAT = [(('tyre', 'rubber_inst'), (0.022, 0.022, 0.023), 0.9, 0), (('rubber', 'plastic', 'interior'), (0.022, 0.023, 0.024), 0.6, 0), (('aluminiumblack',), (0.05, 0.05, 0.055), 0.35, 1), (('alumin', 'chrom', 'metal'), (0.62, 0.63, 0.65), 0.18, 1), (('white',), (0.6, 0.6, 0.6), 0.4, 0)]


def find(root, ref):                                   # /Game/Carla/Static/.../Name/Name -> file, if we have it
    p = ref.split('/'); q = '/'.join(p[3:-1]) if p[-1] == p[-2] else '/'.join(p[3:]); f = f'{root}/{q}.uasset'; return f if os.path.exists(f) else None


def material(f):
    p = ue.Package(f); o = {}
    for e in p.exports:
        if e['cls'] in ('MaterialInstanceConstant', 'Material'):
            q = p.props(ue.Rd(p.b, e['off'])); nm = lambda v: v.get('ParameterInfo', {}).get('Name', v.get('ParameterName'))
            for k in ('Scalar', 'Vector', 'Texture'):
                for v in q.get(k + 'ParameterValues', []) or []: o[nm(v)] = v.get('ParameterValue')
        elif e['cls'] == 'MaterialExpressionTextureSample': o[e['name']] = p.props(ue.Rd(p.b, e['off'])).get('Texture')
    return o


def picture(f):
    p = ue.Package(f); e = next(x for x in p.exports if x['cls'] == 'Texture2D'); r = ue.Rd(p.b, e['off']); q = p.props(r); assert r.i32() == 0; r.raw(2); d = p.bulkdata(r); s = q['Source']; w, h, fm = s['SizeX'], s['SizeY'], s['Format']
    if d[:4] == b'\x89PNG': a = np.asarray(Image.open(io.BytesIO(d)).convert('RGBA'))[..., [2, 1, 0]]
    elif 'BGRA8' in fm: a = np.frombuffer(d, 'u1', w * h * 4).reshape(h, w, 4)[..., [2, 1, 0]]
    else: a = np.repeat(np.frombuffer(d, 'u1', w * h).reshape(h, w, 1), 3, 2)
    return a.astype(np.float32) / 255


def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


BARY = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [2, 2, 1], [2, 1, 2], [1, 2, 2]], float); BARY /= BARY.sum(1, keepdims=True)


def sample(a, uv):                                     # colour of a triangle: seven places in it, the middle one of them all (so a thin line or letter does not tint it)
    h, w = a.shape[:2]; q = np.einsum('kc,ncd->nkd', BARY, uv); x = np.floor((q[..., 0] % 1) * w).astype(int) % w; y = np.floor((q[..., 1] % 1) * h).astype(int) % h; s = a[y, x]; return np.median(s, 1), s.std(1).mean(1)


def gather(root, name):
    out = {k: [] for k in ('P', 'N', 'kind', 'rgb', 'rough', 'metal', 'group', 'vary')}; groups = []; pose = None; cache = {}
    for f in FILES[name]:
        sk = f.startswith('sk:'); f, _, bn = f[3 * sk:].partition('@'); m = (skel.skeletal if sk else mesh.static)(f'{root}/{f}.uasset')
        if sk: pose = m['pose']
        P = m['P'][m['V']] + (pose[int(bn)][4:7] if bn else 0); N = m['N'][m['W']]; uv = m['UV'][m['W']][:, :, 0]; P, N = P[..., [1, 2, 0]] / 100, N[..., [1, 2, 0]]   # y to the left: this mirrors the car, so the steering wheel sits on the right
        s = (np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]) * N.sum(1)).sum(1)
        if np.median(np.sign(s[np.abs(s) > 0])) < 0: P, N, uv = P[:, ::-1], N[:, ::-1], uv[:, ::-1]
        for i, ref in enumerate(m['files']):
            on = m['mat'] == i; n = int(on.sum())
            if not n: continue
            base = ref.split('/')[-1]; low = base.lower(); mf = find(root, ref); q = material(mf) if mf else {}; tex = {}
            for k, v in q.items():
                if isinstance(v, str) and v.startswith('/Game'):
                    t = v.split('/')[-1].lower(); kk = 'orm' if t.endswith('_orm') or 'orm' in k.lower() or 'occl' in k.lower() else 'n' if t.endswith('_n') or 'normal' in t else 'd' if t.endswith(('_d', 'basecolor')) or 'diffuse' in k.lower() or 'basecolor' in k.lower() else None; tf = find(root, v)
                    if kk and tf: tex.setdefault(kk, tf)
            kind = np.full(n, SOLID); rgb = np.full((n, 3), 0.03); rough = np.full(n, 0.55); metal = np.zeros(n); vary = np.zeros(n); u = uv[on]
            get = lambda k: cache.setdefault(tex[k], None) if cache.get(tex[k]) is not None else cache.__setitem__(tex[k], picture(tex[k])) or cache[tex[k]]
            if 'plate' in low: kind[:] = PLATE
            elif 'glass' in low: kind[:] = LAMP if 'light' in low else GLASS
            elif ('bodyw' in low or 'exterior' in low or 'carpaint' in low) and not low.startswith('t_'):
                kind[:] = PAINT
                if name == 'etron': c, _ = sample(get('d'), u); d = c.mean(1) < 0.4; kind[d] = SOLID; rgb[d] = 0.02
            elif 'd' in tex:
                c, vary = sample(get('d'), u); rgb = lin(c)
                if 'orm' in tex: o, _ = sample(get('orm'), u); rough, metal = np.clip(o[:, 1], 0.05, 1), o[:, 2]
                else: rough[:] = 0.3
            elif 'lights' in low: rgb[:] = 0.5; rough[:] = 0.2
            else: _, c, rg, mt = next(x for x in FLAT + [(('',), (0.03, 0.03, 0.032), 0.5, 0)] if any(w in low for w in x[0])); rgb[:] = c; rough[:] = rg; metal[:] = mt
            for k, v in (('P', P[on]), ('N', N[on]), ('kind', kind), ('rgb', rgb), ('rough', rough), ('metal', metal), ('group', np.full(n, len(groups))), ('vary', vary)): out[k].append(v)
            groups.append(base)
    o = {k: np.concatenate(v) for k, v in out.items()}; o['P'][..., 1] -= o['P'][..., 1].min(); return o, groups


if __name__ == '__main__':
    root, work = sys.argv[1:3]; os.makedirs(work, exist_ok=True)
    for n in sys.argv[3:] or list(FILES):
        o, g = gather(root, n); np.savez(f'{work}/{n}.raw.npz', groups=np.array(g), **{k: v.astype(np.float32) if v.dtype.kind == 'f' else v.astype(np.int32) for k, v in o.items()}); print(n, len(o['P']), 'triangles', g)
