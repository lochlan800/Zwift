// What one hears along Turquoise Coast: waves that come in and run back, gulls far off, ropes that tick against the masts in the harbour, the bells of the church and of the
// little chapel, cicadas on the hill; and under the sea a deep quiet hum, bubbles, dolphins, the song of the whale, and small bright notes where the garden of light wakes up.
// Nothing hisses and nothing goes on for ever: every sound comes and goes. All of it is made on the spot (sounds.js).
import { chatter, mew } from '../race/company.js';
import { ease } from './lay.js';
import { nearBy } from './sounds.js';
import { LEN, dip } from './tube.js';
import { awakeNow } from './wake.js';

const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];

/** under: what lives in the deep (under.js). -> sound(kit, ear) => step(dt) */
export const coastSound = (G, under) => (K, ear) => {
  const { way, S } = G, T = G.things, R = Math.random, pan = (w = 0.8) => (R() * 2 - 1) * w, at = { light: way.at(S.top, 20), via: way.at((S.via0 + S.via1) / 2, 0), chapel: T.chapel, church: T.church };
  const surf = [[-0.75, 0.118], [0.75, 0.094], [0, 0.070]].map(([p, l]) => K.bed({ type: 'lowpass', f: 400, q: 0.2, vol: 0.060, at: p, lfo: l, deep: 0.94 })), wash = [[-0.5, 0.118], [0.5, 0.094]].map(([p, l]) => K.bed({ f: 820, q: 0.35, vol: 0.0075, at: p, lfo: l, deep: 0.97 }));
  const hum = K.bed({ type: 'lowpass', f: 135, q: 0.7, vol: 0.15, lfo: 0.06, deep: 0.45 }), lens = K.bed({ type: 'lowpass', f: 210, q: 1.4, vol: 0.05, at: 0.3, lfo: 0.14, deep: 0.8 }), cic = [K.cicadas({ at: -0.55, tempo: 6.3 }), K.cicadas({ at: 0.5, tempo: 5.7, f: 5200 })];
  const bells = [{ s: S.start + 14, q: 'church', f: 392, n: 4, gap: 1.9, at: -0.35, near: 0.55 }, { s: S.head - 74, q: 'chapel', f: 587, n: 5, gap: 1.25, at: 0.4, near: 0.8 }, { s: S.via1 + 40, q: 'church', f: 392, n: 3, gap: 1.9, at: 0.5, near: 0.25 }];
  const due = { gull: 2, rope: 1, blip: 1, click: 3, note: 1 }; let t = 0, was = 1e9; const when = (k, dt, a, b) => { due[k] -= dt; if (due[k] > 0) return false; due[k] = a + b * R(); return true; };
  return (dt) => {
    t += dt; const s = ear.s + S.start, u = s - S.arc0, tall = way.at(Math.max(0, Math.min(way.len, s)), 0).y, down = u > 0 && u < LEN ? ease(-1.0, -5.5, dip(u) + 1.3) : 0, dry = 1 - down, far = G.far(ear.x, ear.z), shore = Math.exp(-far / 46) * Math.exp(-Math.max(0, tall - 4) / 24) * dry;
    for (const b of surf) b.set(shore, 0.7); for (const b of wash) b.set(shore * Math.exp(-far / 20), 0.7); hum.set(down, 0.8); lens.set(nearBy(ear, at.light, 60) * dry, 0.5);
    const trees = (s > S.head - 40 && s < S.beach ? 0.55 : s > S.climb - 20 && s < S.via0 ? 0.85 : s > S.via1 + 30 && s < S.top - 60 ? 0.9 : s > S.top + 20 && s < S.down + 40 ? 0.5 : s > S.land + 40 ? 0.35 : 0) * (0.62 + 0.38 * Math.sin(t * 0.37) * Math.sin(t * 0.083 + 1)); cic[0].set(trees, 0.9); cic[1].set(trees * 0.8, 0.9);
    if (dry > 0.5) {
      if (when('gull', dt, 5, 11)) mew(K, { vol: 0.020 * (0.5 + 0.5 * Math.exp(-far / 150)), far: 0.35 + 0.6 * R(), pan: pan() });
      const port = Math.max(ease(S.start - 60, S.start + 10, s) * ease(S.quay + 60, S.quay - 10, s), 0.6 * nearBy(ear, at.via, 160)); if (port > 0.05 && when('rope', dt, 0.35, 1.9)) for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) K.bell(1750 + 900 * R(), { vol: 0.0046 * port, at: 0.25 + 0.6 * R(), near: 0.7, when: i * (0.13 + 0.05 * R()), slow: 0.10 });
      if (ear.on && was < ear.s && ear.s - was < 40) for (const e of bells) if (was + S.start < e.s && s >= e.s) for (let i = 0; i < e.n; i++) K.bell(e.f, { vol: 0.030, at: e.at, near: e.near, when: i * e.gap });
    }
    if (down > 0.25) {
      if (when('blip', dt, 1.1, 3.6)) for (let i = 0, n = 2 + Math.floor(R() * 6), w = 0, p = pan(0.7); i < n; i++) { const f = 260 + 420 * R(); K.voice([[0, f, 0], [0.012, f, 1], [0.05 + 0.04 * R(), f * 1.9, 0]], { vol: 0.011 * down, at: p, when: w, echo: 0.3 }); w += 0.05 + 0.12 * R(); }
      if (u > 440 && u < 740 && when('click', dt, 2.6, 4.5)) chatter(K, { vol: 0.016, pan: pan(0.9) });
      const q = way.at(s + 12, 0), lit = u > 250 && u < 480 ? awakeNow(q.x, q.z) * (under.life && under.life.group.visible ? 1 : 0) : 0; if (lit > 0.4 && when('note', dt, 0.22, 0.75)) K.bell(NOTES[Math.floor(R() * NOTES.length)], { vol: 0.0085, at: pan(0.8), near: 0.45, slow: 0.34 });
    }
    // what just happened down there, and beside the road
    const on = under.life ? under.life.on : []; for (const e of on.splice(0)) {
      if (e === 'whale') { let w = 1.2; for (const [f0, f1, f2, l] of [[196, 262, 175, 3.4], [330, 247, 294, 2.6], [147, 220, 131, 3.9], [392, 494, 294, 2.2], [175, 262, 196, 3.6], [131, 165, 98, 4.4]]) { K.voice([[0, f0, 0], [l * 0.22, f0 * 1.02, 0.8], [l * 0.55, f1, 1], [l * 0.85, f2, 0.6], [l, f2 * 0.94, 0]], { vol: 0.060, at: 0.45 - 0.9 * (w / 24), when: w, soft: 950, echo: 1, wave: 5.2 }); w += l + 0.5; } }
      else if (e === 'jump') { K.puff({ f: 620, q: 0.7, vol: 0.055 * (down > 0.5 ? 0.5 : 1), secs: 0.34, at: -0.35 + pan(0.3) }); } else if (e === 'dive') K.puff({ f: 430, q: 0.6, vol: 0.085 * (down > 0.5 ? 0.5 : 1), secs: 0.55, at: -0.35 + pan(0.3) });
    }
    was = ear.s;
  };
};
