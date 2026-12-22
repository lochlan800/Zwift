"""Reads the packages of the CARLA content library (Unreal Engine 4 files): names, objects, properties, bulk data. Only what is needed for bodies and pictures."""
import struct, zlib
import numpy as np


class Rd:
    def __init__(s, b, at=0): s.b, s.p = b, at
    def raw(s, n): v = s.b[s.p:s.p + n]; assert len(v) == n, ('end of data', s.p, n); s.p += n; return v
    def i32(s): return struct.unpack_from('<i', s.raw(4))[0]
    def u32(s): return struct.unpack_from('<I', s.raw(4))[0]
    def i64(s): return struct.unpack_from('<q', s.raw(8))[0]
    def u16(s): return struct.unpack_from('<H', s.raw(2))[0]
    def u8(s): return s.raw(1)[0]
    def f32(s): return struct.unpack_from('<f', s.raw(4))[0]
    def str(s):
        n = s.i32(); assert -100000 < n < 1000000, ('string', n, s.p)
        if n == 0: return ''
        return s.raw(n)[:-1].decode('latin1') if n > 0 else s.raw(-2 * n)[:-2].decode('utf-16le')
    def arr(s, dt, n): d = np.dtype(dt); v = np.frombuffer(s.b, d, n, s.p); s.p += d.itemsize * n; return v


class Package:
    def __init__(s, path):
        s.b = open(path, 'rb').read(); r = Rd(s.b); assert r.u32() == 0x9E2A83C1; leg = r.i32()
        if leg != -4: r.i32()
        s.ver = r.i32(); s.lic = r.i32(); n = r.i32(); s.custom = {}
        for _ in range(n): g = r.raw(16).hex(); s.custom[g] = r.i32()
        s.head = r.i32(); s.folder = r.str(); s.flags = r.u32(); nn, no = r.i32(), r.i32()
        if s.ver >= 516 and not s.flags & 0x80000000: r.str()
        if s.ver >= 459: r.i32(); r.i32()
        ne, eo, ni, io, do = (r.i32() for _ in range(5))
        if s.ver >= 384: r.i32(); r.i32()                                        # soft package references
        if s.ver >= 510: r.i32()                                                 # searchable names
        r.i32()                                                                  # thumbnail table
        r.raw(16)                                                                # guid
        if s.ver >= 518 and not s.flags & 0x80000000: r.raw(16); (r.raw(16) if s.ver < 520 else None)
        g = r.i32()
        for _ in range(g): r.i32(); r.i32()
        for _ in range(2): r.u16(); r.u16(); r.u16(); r.u32(); r.str()            # engine versions
        r.u32(); k = r.i32(); assert k == 0; r.u32(); k = r.i32(); [r.str() for _ in range(k)]
        if leg > -7: r.i32()
        r.i32(); s.bulk = r.i64()
        r = Rd(s.b, no); s.names = []
        for _ in range(nn): s.names.append(r.str()); (r.raw(4) if s.ver >= 504 else None)
        r = Rd(s.b, io); s.imports = []
        for _ in range(ni): cp, cn, o, nm = s.name(r), s.name(r), r.i32(), s.name(r); (s.name(r) if s.ver >= 520 and not s.flags & 0x80000000 else None); s.imports.append((cn, nm, o))
        r = Rd(s.b, eo); s.exports = []
        for _ in range(ne):
            c, sup = r.i32(), r.i32(); (r.i32() if s.ver >= 508 else None); out = r.i32(); nm = s.name(r); r.u32(); size, off = (r.i64(), r.i64()) if s.ver >= 511 else (r.i32(), r.i32()); r.raw(12 + 16 + 4); r.i32(); (r.i32() if s.ver >= 485 else None); (r.raw(20) if s.ver >= 507 else None)
            s.exports.append(dict(cls=s.obj(c), name=nm, outer=out, size=size, off=off))
        for e in s.exports: e['cls'] = s.obj_now(e['cls'])

    def name(s, r): i, n = r.i32(), r.i32(); assert 0 <= i < len(s.names), ('name', i, r.p); return s.names[i] + (f'_{n - 1}' if n else '')
    def obj(s, i): return i
    def obj_now(s, i): return '' if i == 0 else s.imports[-i - 1][1] if i < 0 else s.exports[i - 1]['name']
    def path(s, i):                                    # where another object lives
        if i >= 0: return s.obj_now(i)
        c, n, o = s.imports[-i - 1]; return (s.path(o) + '/' if o else '') + n

    def props(s, r, stop=None):
        """tagged properties up to 'None' -> dict"""
        out = {}
        while True:
            n = s.name(r)
            if n == 'None': return out
            t = s.name(r); size, ix = r.i32(), r.i32(); extra = None
            if t == 'StructProperty': extra = s.name(r); r.raw(16)
            elif t == 'BoolProperty': extra = r.u8()
            elif t in ('ByteProperty', 'EnumProperty'): extra = s.name(r)
            elif t in ('ArrayProperty', 'SetProperty'): extra = s.name(r)
            elif t == 'MapProperty': extra = (s.name(r), s.name(r))
            if s.ver >= 503 and r.u8(): r.raw(16)
            at = r.p; v = None
            try: v = s.value(r, t, extra, size)
            except Exception as e: v = ('?', t, extra, size, str(e)[:60])
            r.p = at + size; out[n if ix == 0 else f'{n}[{ix}]'] = v

    PLAIN = {'Vector': '<3f4', 'Vector4': '<4f4', 'Vector2D': '<2f4', 'Rotator': '<3f4', 'Quat': '<4f4', 'LinearColor': '<4f4', 'Color': '<4u1', 'Guid': '<4u4', 'IntPoint': '<2i4', 'Box': '<25u1'}
    def value(s, r, t, extra, size):
        if t == 'IntProperty': return r.i32()
        if t == 'UInt32Property': return r.u32()
        if t == 'FloatProperty': return round(r.f32(), 5)
        if t == 'BoolProperty': return bool(extra)
        if t == 'NameProperty': return s.name(r)
        if t == 'StrProperty': return r.str()
        if t == 'ByteProperty': return r.u8() if extra == 'None' else s.name(r)
        if t == 'EnumProperty': return s.name(r)
        if t in ('ObjectProperty', 'InterfaceProperty'): return s.path(r.i32())
        if t == 'StructProperty': return s.struct(r, extra)
        if t == 'ArrayProperty':
            n = r.i32()
            if extra == 'StructProperty':
                s.name(r); s.name(r); r.i32(); r.i32(); st = s.name(r); r.raw(16); (r.raw(16) if s.ver >= 503 and r.u8() else None); return [s.struct(r, st) for _ in range(n)]
            return [s.value(r, extra, None if extra != 'ByteProperty' else 'None', 0) for _ in range(n)]
        return ('raw', t, size)
    def struct(s, r, n):
        if n in s.PLAIN: d = np.dtype(s.PLAIN[n]); v = np.frombuffer(r.b, d, 1, r.p)[0]; r.p += d.itemsize; return v.tolist()
        return s.props(r)

    def bulkdata(s, r):
        f = r.u32(); n = r.i64() if f & 0x2000 else r.i32(); disk = r.i64() if f & 0x2000 else r.i32(); off = r.i64() if s.ver >= 198 else r.i32()
        if f & 0x8000: r.raw(2)
        if f & 0x20 or n == 0: return b''
        if f & 0x40 or not f & 1: d = r.raw(disk)
        else: off = off if f & 0x10000 else off + s.bulk; d = s.b[off:off + disk]
        return inflate(d, n) if f & 2 else d


def inflate(d, n):
    r = Rd(d); assert r.i64() == 0x9E2A83C1; chunk = r.i64(); _, total = r.i64(), r.i64(); k = (total + chunk - 1) // chunk; sizes = [(r.i64(), r.i64()) for _ in range(k)]; o = b''.join(zlib.decompress(r.raw(c)) for c, _ in sizes); assert len(o) == n, (len(o), n); return o
