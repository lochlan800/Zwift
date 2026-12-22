"""The kit itself: colours, lettering, seams and stitches, from places on the standing body. Original design, made-up lettering (place names only)."""
import numpy as np
import paint as pt
from paint import C, put, stamp, noise
from kit import smooth, POCKET

AA = 0.0005                                                       # half the width of a soft edge (m)


def inside(d, w=AA): return smooth(-w, w, d)                      # 0..1 from a signed distance
def line(d, half, w=AA): return inside(half - np.abs(d), w)
def over(col, c, m): col += (np.asarray(c, np.float32) - col) * m[:, None]
def bump(d, w): return np.exp(-(d / w) ** 2)
def stitch(along, d, off, pitch=0.0032): return bump(np.abs(d) - off, 0.0006) * (0.5 + 0.5 * np.cos(along * 2 * np.pi / pitch))


def raglan(ax, y): a, b = np.array([0.066, 1.512]), np.array([0.176, 1.262]); d = b - a; d = d / np.hypot(*d); return (ax - a[0]) * -d[1] + (y - a[1]) * d[0], (ax - a[0]) * d[0] + (y - a[1]) * d[1]      # across (+ = towards the arm), along


def jersey(f, arm):
    x, y, z = f['S'].T; ax = np.abs(x); n = len(x); col = np.tile(C['orange'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.80, np.float32); back = f['back']; front = 1 - back
    # tone on tone chevrons that fade in towards the hem
    v = y - 0.62 * ax; wave = v * 23.0; k = np.floor(wave); frac = wave - k; width = np.clip(0.30 + 0.09 * (np.mod(k, 4) - 1.5), 0.1, 0.8); per = 1 / 23.0; cd = (width / 2 - np.abs(frac - 0.5)) * per * 0.85; fade = smooth(1.30, 1.06, y); over(col, C['deep'], inside(cd, 0.0008) * (0.18 + 0.62 * fade))
    # raglan shoulders and sleeves, side panels
    zm = -0.012 + 0.05 * (y - 1.12); hw = 0.026 + 0.030 * smooth(1.26, 0.98, y); side = np.where(ax > 0.09, hw - np.abs(z - zm), -1.0); side = np.where(arm > 0.5, -1.0, side); rd, ra = raglan(ax, y); rd = np.where(arm > 0.5, np.maximum(rd, 0.02), rd); nav = np.maximum(rd, side)
    over(col, C['navy'], inside(nav)); pipe = line(nav + 0.0022, 0.0021); over(col, C['yellow'], pipe * (rd > -0.03)); over(col, C['white'], pipe * (rd <= -0.03)); h += 0.0004 * line(nav + 0.0022, 0.0024, 0.0006) + 0.00030 * stitch(np.where(np.abs(rd + 0.0022) < 0.012, ra, y), nav + 0.0022, 0.0042)
    # sleeves: a faint stripe of lighter navy, cuff with yellow line and an elastic band
    cuff = f['sleeve']; on = (cuff < 1).astype(np.float32); over(col, C['yellow'], on * line(cuff - 0.0305, 0.0022)); over(col, C['orange'], on * inside(0.0265 - cuff)); h += on * (0.00035 * inside(0.0265 - cuff) + 0.00012 * inside(0.0265 - cuff) * np.sin(cuff * 2 * np.pi / 0.0022))
    # collar
    co = f['collar']; ci = inside(0.0215 - co); over(col, C['navy'], ci); over(col, C['yellow'], line(co - 0.0232, 0.0016)); h += 0.0006 * ci - 0.0003 * bump(co - 0.0215, 0.0008)
    # front zip
    body = (arm < 0.5).astype(np.float32); zp = front * body * (ax < 0.03); over(col, C['navy'], zp * line(x, 0.0052)); over(col, C['tape'], zp * line(x, 0.0026)); teeth = 0.5 + 0.5 * np.sign(np.cos(y * 2 * np.pi / 0.0030) * np.sign(x + 1e-9)); over(col, C['reflect'] * 0.35, zp * line(x, 0.0014) * teeth)
    h += zp * (0.0007 * line(x, 0.0056, 0.0008) - 0.0005 * line(x, 0.0030) + 0.0006 * line(x, 0.0016) * teeth + 0.00025 * stitch(y, ax, 0.0085, 0.0034)); rough = np.where(zp * line(x, 0.0014) > 0.5, 0.45, rough); pull = zp * inside(np.minimum(0.0030 - ax, 0.010 - np.abs(co - 0.032))); over(col, C['white'], pull); h += 0.0014 * pull
    # words: measured on the folded body, so they stay straight
    u, v = f['pu'], f['pv']; bb, fb = (back > 0.97) * body, (back < 0.03) * body * (1 - line(x, 0.0026))
    over(col, C['white'], put(stamp('HORBURY', 0.0335), u, v - f['v352'], 0.0335) * bb); over(col, C['yellow'], inside(np.minimum(0.0014 - np.abs(v - f['v352'] + 0.0275), 0.080 - np.abs(u))) * bb); over(col, C['white'], put(stamp('WEST YORKSHIRE', 0.0108, 'Bold', 0.16), u, v - f['v352'] + 0.0405, 0.0108) * bb)
    over(col, C['white'], put(stamp('HORBURY', 0.031), u, v - f['v322'], 0.031) * fb); over(col, C['white'], put(stamp('WEST YORKSHIRE', 0.0100, 'Bold', 0.16), u, v - f['v322'] + 0.029, 0.0100) * fb)
    # three back pockets: openings bound in navy, stitched sides, things peeping out
    q = POCKET; top = q['top'] - 0.10 * np.maximum(0, ax - q['cut']) - 0.0035 * np.cos(np.clip((ax % 0.104) / 0.104 * 2 * np.pi, 0, 7)); bk = back * body * (ax < q['half'] + 0.002); dy = y - top
    over(col, C['tape'], bk * line(dy - 0.0008, 0.0011) * 0.85); bind = bk * inside(np.minimum(-dy, dy + 0.0095)); over(col, C['navy'], bind); h += 0.0011 * bk * inside(-dy) * smooth(-0.02, 0.0, dy) + 0.0004 * bind + bind * 0.00015 * np.sin(x * 2 * np.pi / 0.0021)
    for c in (q['cut'], q['half']):
        e = ax - c; w = bk * inside(np.minimum(-dy - 0.004, y - q['low'] + 0.02)); h -= w * 0.0009 * bump(e, 0.0016); h += w * 0.0003 * stitch(y, e, 0.0030); over(col, col * 0.62, w * bump(e, 0.0011) * 0.8)
    b = y - q['low']; w = bk * inside(np.minimum(-dy, 0.03 - np.abs(b))); h -= w * 0.0007 * bump(b, 0.0016)
    t = put(stamp('WF4', 0.031), u, v - f['v030'], 0.031) * bk * bb; over(col, C['white'], t); rf = bk * inside(np.minimum(0.0028 - np.abs(y - 0.990), 0.040 - ax)); over(col, C['reflect'], rf); rough = np.where(rf > 0.5, 0.35, rough)
    # elastic hem
    he = f['hem']; hb = inside(0.023 - he) * (he < 0.5); over(col, C['navy'], hb); h += hb * (0.0004 + 0.00013 * np.sin(he * 2 * np.pi / 0.0023)) - 0.0004 * bump(he - 0.0235, 0.0009)
    col *= (1 + 0.05 * (noise(f['S'], 160, 3) - 0.5) + 0.05 * (noise(f['S'], 55, 4) - 0.5))[:, None]; return col, h, rough


def shorts(f):
    x, y, z = f['S'].T; ax = np.abs(x); n = len(x); col = np.tile(C['ink'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.62, np.float32); d = f['bib']; N = f['Ns']; outer = np.sign(x) * N[:, 0]; zc = 0.004; zr = z - zc
    # outer thigh panel with seams and lettering, orange grippers
    pw = 0.036 + 0.018 * smooth(0.72, 0.93, y); pan = np.where(outer > 0.0, pw - np.abs(zr), -1.0); pan = np.minimum(pan, 0.99 - y); over(col, C['navy'], inside(pan)); over(col, C['orange'], line(pan, 0.0016)); h += 0.0004 * line(pan, 0.0018, 0.0006) + 0.00028 * stitch(y, pan, 0.0040)
    s = np.sign(x); t = put(stamp('HORBURY', 0.031), s * (y - 0.800), zr, 0.031) * (outer > 0.25); over(col, C['white'], t)
    gr = inside(0.047 - d); over(col, C['orange'], gr); over(col, C['yellow'], line(d - 0.0500, 0.0022)); h += gr * (0.0004 + 0.00013 * np.sin(d * 2 * np.pi / 0.0026)) - 0.0004 * bump(d - 0.0475, 0.0009)
    inn = np.where((outer < 0) & (y < 0.86), zr + 0.012, 1.0); h += 0.0005 * bump(inn, 0.0013) + 0.00025 * stitch(y, inn, 0.0032); mid = np.where(y > 0.83, x, 1.0); h += 0.0004 * bump(mid, 0.0013) + 0.00025 * stitch(y + z, mid, 0.0034)
    col *= (1 + 0.10 * (noise(f['S'], 170, 5) - 0.5))[:, None]; return col, h, rough


def socks(f):
    x, y, z = f['S'].T; n = len(x); col = np.tile(C['sock'], (n, 1)); d = f['sock']; rough = np.full(n, 0.95, np.float32); over(col, C['navy'], inside(0.020 - d)); over(col, C['orange'], line(d - 0.0265, 0.0035)); over(col, C['navy'], line(d - 0.0350, 0.0018))
    a = np.arctan2(np.abs(x) - 0.113, z + 0.03); h = 0.00028 * np.sin(a * 64) * (0.6 + 0.4 * inside(d - 0.022)) + 0.0004 * inside(0.020 - d) - 0.0003 * bump(d - 0.0205, 0.0008); col *= (1 + 0.06 * np.sin(a * 64) + 0.05 * (noise(f['S'], 240, 6) - 0.5))[:, None]; return col, h.astype(np.float32), rough


def gloves(f):
    """f: h = metres from the wrist, t = towards the thumb, up = out of the back of the hand (-1..1)"""
    h0, t, up, d = f['hh'], f['ht'], f['hup'], f['glove']; n = len(h0); col = np.tile(C['ink'], (n, 1)); h = np.zeros(n, np.float32); rough = np.full(n, 0.72, np.float32); pal = smooth(0.05, -0.12, up); over(col, C['palm'], pal * 0.9); rough = rough + 0.15 * pal
    k = inside(np.minimum(0.006 - np.abs(h0 - 0.066 + 0.25 * np.abs(t)), up)); over(col, C['orange'], k); k = inside(np.minimum(0.0014 - np.abs(h0 - 0.056 + 0.25 * np.abs(t)), up)); over(col, C['yellow'], k); tab = inside(np.minimum(np.minimum(0.0085 - np.abs(h0 - 0.0165), 0.016 - np.abs(t - 0.004)), up - 0.2)); over(col, C['orange'], tab); h += 0.0011 * tab
    for a, b, r in ((0.030, 0.012, 0.013), (0.034, -0.022, 0.012), (0.078, 0.0, 0.012)): p = pal * smooth(r, r * 0.55, np.hypot(h0 - a, (t - b) * 0.7)); h += 0.0016 * p; over(col, C['ink'], p * 0.45)
    e = inside(0.0034 - d); over(col, C['navy'] * 1.4, e); h += 0.0004 * e - 0.0004 * bump(d - 0.0036, 0.0007); g = np.abs(((t + 0.05) * 47) % 1 - 0.5); h -= 0.0005 * smooth(0.09, 0.0, g) * smooth(0.075, 0.10, h0) * (up > 0.2); col *= (1 + 0.14 * (noise(f['S'], 260, 7) - 0.5))[:, None]; return col, h, rough
