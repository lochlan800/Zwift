import { findElbows, makeHold } from './arms.js';

// The crowd's repertoire. Everyone has a calm movement (nobody near) and an excited one (the rider is coming), plus something to hold for some.
// Recorded movements are listed by name (women f_, men m_); the ones with things in the hands are made in arms.js.
const CALM = { F: ['f_idle1', 'f_idle2', 'f_idle3', 'f_hips', 'f_idle1', 'f_idle3'], M: ['m_idle1', 'm_idle2', 'm_idle3', 'm_hips', 'm_hips', 'm_idle1'] };
const CHEER = {
  F: ['f_clap1', 'f_clap2', 'f_cheer1', 'f_cheer2', 'f_cheer3', 'f_cheer4', 'f_wave1', 'f_wave2', 'f_clap1', 'f_clap2'],
  M: ['m_clap1', 'm_clap2', 'm_cheer1', 'm_cheer2', 'm_cheer3', 'm_cheer4', 'm_cheer5', 'm_wave1', 'm_wave2', 'm_clap2', 'm_clap1'],
};
export const WALKS = { F: ['f_walk1', 'f_walk2', 'f_walk3', 'f_walk4'], M: ['m_walk1', 'm_walk2', 'm_walk3', 'm_walk4'] };
const S2 = Math.PI * 2;

export function createMoves(H) {
  const cache = new Map();
  const base = (skel) => (skel[0] === 'F' ? 'f' : 'm');
  for (const k of Object.keys(H.rigs)) findElbows(H.rigs[k], H.clip((k[0] === 'F' ? 'f' : 'm') + '_clap2', k));
  const made = (skel, name, fn) => { const key = skel + '/' + name; let c = cache.get(key); if (!c) { c = fn(H.rigs[skel], base(skel)); cache.set(key, c); } return c; };
  const side = (S) => (S === 'L' ? 1 : -1);

  // a board gripped by its two edges: fingers forward, thumbs up
  const board = (skel, name, body, dur, at) => made(skel, name, (rig, b) => makeHold(rig, H.clip(b + body, skel), {
    name, dur, fps: 20, hands: (S, t, i) => { const p = at(t, i), c = Math.cos(p.roll || 0), s = Math.sin(p.roll || 0), w = side(S) * 0.325 * i.k; return { g: [p.x + w * c, p.y + w * s, p.z], u: [0, -Math.sin(p.tilt || 0), Math.cos(p.tilt || 0)], v: [-s, c, p.lean || 0], fist: true, elbow: [side(S) * 0.7, -1, p.back || -0.1] }; },
  }));
  // both arms thrown up in a V, bouncing with the shouting
  const vee = (n) => (S, t, i) => { const a = t / (n ? 2.6 : 2.0) * S2 * (n ? 3 : 4) + (S === 'L' ? 0.35 : 0), s = Math.sin(a), w = 0.33 + 0.05 * Math.sin(a * 0.5 + (S === 'L' ? 1 : 0)); return { g: [(i.head[0] + side(S) * w * i.k), i.head[1] + (0.42 + 0.075 * s) * i.k, i.head[2] + (0.08 + 0.03 * s) * i.k], u: [side(S) * (0.24 + 0.06 * s), 1, 0.16 - 0.12 * s], v: [-side(S), 0.18, n ? 0.25 : 0], fist: n ? 0.8 : 0.2, elbow: [side(S), -0.55, -0.1] }; };
  // at a table: how somebody sits (n: three ways with the feet), a hand lying on the table (0.73 m high), one that talks along
  const SEAT = (n, h = 0.465, back = 0.14, lean = 0.22) => ({ h, back, lean, feet: (w, k) => (n === 1 ? [0.045 * k, 0, (w > 0 ? 0.56 : 0.50) * k, 0.25] : n === 2 ? [0.13 * k, 0, (w > 0 ? 0.30 : 0.47) * k, 0.2] : [0.12 * k, 0, 0.40 * k, 0.15]) });
  const onTable = (S, i, x = 0.17, z = 0.40) => ({ g: [side(S) * x, 0.775, z], u: [side(S) * -0.6, -0.03, 0.8], v: [side(S) * -0.8, 0.10, -0.55], fist: 0.25, elbow: [side(S) * 0.8, -0.7, -0.4] });
  const sit = (k, name, body, o) => made(k, name, (rig, b) => makeHold(rig, H.clip(b + body, k), { name, ...o }));
  const mix = (a, b, u) => a.map((v, j) => v + (b[j] - v) * u), ease = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const M = {
    // sitting at a table outside a cafe: chatting, drinking, leaning back; and when the rider comes by: clapping, waving, arms up
    sitTalk: (k, n = 0) => sit(k, 'sitTalk' + n, n ? '_listen' : '_talk', { dur: 8 + n, fps: 12, seat: SEAT(n), hands: (S, t, i) => { if (S === 'L') return onTable(S, i); const a = t / (8 + n) * S2, q = 0.5 + 0.5 * Math.sin(a * 2 + 0.6); return n === 1 ? onTable(S, i, 0.10, 0.37) : { g: [-0.20 + 0.05 * Math.sin(a * 3), 0.84 + 0.13 * q, 0.36 + 0.03 * Math.sin(a * 2)], u: [0.35, 0.2 + 0.4 * q, 0.9], v: [0.45, 1, -0.1], fist: 0.3, elbow: [-0.7, -1, -0.3] }; } }),
    sitCup: (k, n = 0) => sit(k, 'sitCup' + n, '_idle' + (n + 1), { dur: 13, fps: 12, seat: SEAT(n), hands: (S, t, i) => { if (S === 'L') return onTable(S, i, 0.19, 0.38); const u = ease(4, 5.2, t) - ease(7.2, 8.4, t); return { g: mix([-0.13, 0.80, 0.40], [i.head[0] - 0.012, i.head[1] - 0.042 * i.k, i.head[2] + 0.165 * i.k], u), u: mix([0.35, 0, 0.94], [0.72, 0.30, 0.55], u), v: mix([0, 1, 0], [0.02, 0.88, -0.46], u), fist: true, elbow: [-0.75, -0.8, -0.2] }; } }),
    sitBack: (k, n = 0) => sit(k, 'sitBack' + n, '_idle3', { dur: 11, fps: 12, seat: SEAT(n, 0.465, 0.30, 0.10), hands: (S, t, i) => ({ g: [side(S) * 0.075, (S === 'L' ? 0.625 : 0.66) + 0.004 * Math.sin(t / 11 * S2), 0.235], u: [side(S) * -0.95, -0.1, 0.35], v: [side(S) * -0.25, 0.55, -0.75], fist: 0.35, elbow: [side(S) * 0.9, -0.5, -0.5] }) }),
    sitClap: (k, n = 0) => sit(k, 'sitClap' + n, '_clap' + (n % 2 + 1), { fps: 24, seat: SEAT(n, 0.465, 0.12, 0.12) }), sitWave: (k, n = 0) => sit(k, 'sitWave' + n, '_wave' + (n % 2 + 1), { fps: 18, seat: SEAT(n, 0.465, 0.14, 0.10) }),
    sitUp: (k, n = 0) => sit(k, 'sitUp' + n, '_cheer1', { dur: n % 2 ? 2.6 : 2, fps: 24, seat: SEAT(n, 0.465, 0.12, 0.08), hands: vee(n % 2) }),
    signUp: (k, n) => board(k, 'signUp' + n, n ? '_cheer4' : '_clap1', 2.4, (t, i) => { const a = t / 2.4 * S2 * (n ? 3 : 2); return { x: i.sh[0] * 0 + 0.04 * Math.sin(a / (n ? 3 : 2)), y: (i.head[1] + 0.47 * i.k) + 0.05 * i.k * Math.sin(a), z: 0.16 * i.k, roll: 0.10 * Math.sin(a * 0.5 + 0.7), lean: 0.12 }; }),
    signDown: (k) => board(k, 'signDown', '_idle1', 9, (t, i) => ({ x: 0.01 * Math.sin(t / 9 * S2), y: i.sh[1] - (0.13 - 0.012 * Math.sin(t / 9 * S2 * 2)) * i.k, z: 0.27 * i.k, roll: 0.03 * Math.sin(t / 9 * S2), lean: -0.10, back: -0.5 })),
    // filming on a phone, both hands near the face
    film: (k) => made(k, 'film', (rig, b) => makeHold(rig, H.clip(b + '_idle2', k), {
      name: 'film', dur: 8, fps: 15, hands: (S, t, i) => (S === 'R' ? { g: [-0.055 * i.k + 0.012 * Math.sin(t / 8 * S2), i.head[1] + 0.035 * i.k + 0.01 * Math.sin(t / 8 * S2 * 2), i.head[2] + 0.40 * i.k], u: [0.42, 0.75, 0.5], v: [0.55, 0.35, -0.75], fist: 0.55, elbow: [-0.45, -1, 0.1] }
        : { g: [0.045 * i.k + 0.012 * Math.sin(t / 8 * S2), i.head[1] - 0.045 * i.k + 0.01 * Math.sin(t / 8 * S2 * 2), i.head[2] + 0.37 * i.k], u: [-0.6, 0.6, 0.5], v: [-0.2, 0.55, -0.8], fist: 0.5, elbow: [0.45, -1, 0.1] }),
    })),
    // cowbell: arm half raised, quick shakes of the wrist and forearm
    bell: (k) => made(k, 'bell', (rig, b) => makeHold(rig, H.clip(b + (b === 'f' ? '_cheer3' : '_cheer5'), k), {
      name: 'bell', dur: 2, fps: 30, hands: (S, t, i) => { if (S === 'L') return null; const a = t * S2 * 4; return { g: [-0.30 * i.k + 0.03 * Math.sin(a * 0.5), i.sh[1] + (0.17 + 0.055 * Math.sin(a)) * i.k, 0.32 * i.k], u: [0.25 + 0.25 * Math.sin(a), 0.1, 1], v: [0.15, 1, 0.30 * Math.sin(a) - 0.1], fist: true, elbow: [-0.6, -1, -0.2] }; },
    })),
    bellDown: (k) => made(k, 'bellDown', (rig, b) => makeHold(rig, H.clip(b + '_idle2', k), { name: 'bellDown', dur: 8, fps: 12, hands: (S, t, i) => (S === 'L' ? null : { g: [-0.27 * i.k, 0.80 * i.k, 0.05], u: [0, -1, 0.15], v: [0.1, 0.12, 1], fist: true, elbow: [-0.5, -0.3, -1] }) })),
    // little flag waved from side to side above the head
    flag: (k) => made(k, 'flag', (rig, b) => makeHold(rig, H.clip(b + (b === 'f' ? '_wave1' : '_cheer4'), k), {
      name: 'flag', dur: 2.4, fps: 24, hands: (S, t, i) => { if (S === 'L') return null; const a = t / 2.4 * S2 * 2, s = Math.sin(a); return { g: [(-0.30 + 0.16 * s) * i.k, i.sh[1] + (0.40 - 0.05 * s * s) * i.k, 0.16 * i.k], u: [0.5, 0.15, 0.9], v: [0.55 * s + 0.05, 1, 0.05], fist: true, elbow: [-1, -0.7, -0.1] }; },
    })),
    // the same flag at rest: held low in front, stick leaning out, the cloth hanging
    flagRest: (k) => made(k, 'flagRest', (rig, b) => makeHold(rig, H.clip(b + '_idle3', k), { name: 'flagRest', dur: 9, fps: 12, hands: (S, t, i) => (S === 'L' ? null : { g: [(-0.20 + 0.008 * Math.sin(t / 9 * S2)) * i.k, i.sh[1] - 0.36 * i.k, 0.24 * i.k], u: [0.75, -0.35, 0.6], v: [-0.42, 0.62, 0.55], fist: true, elbow: [-0.55, -1, -0.2] }) })),
    armsUp: (k, n = 0) => made(k, 'armsUp' + n, (rig, b) => makeHold(rig, H.clip(b + (n ? '_cheer2' : '_cheer1'), k), { name: 'armsUp' + n, dur: n ? 2.6 : 2.0, fps: 24, hands: vee(n) })),
    // clapping above the head
    overClap: (k) => made(k, 'overClap', (rig, b) => makeHold(rig, H.clip(b + '_clap1', k), { name: 'overClap', dur: 2.0, fps: 30, hands: (S, t, i) => {
      const o = Math.pow(0.5 - 0.5 * Math.cos(t / 2.0 * S2 * 4), 0.8); return { g: [i.head[0] + side(S) * (0.022 + 0.19 * o) * i.k, i.head[1] + (0.41 - 0.05 * o) * i.k, i.head[2] + 0.13 * i.k], u: [side(S) * (0.05 + 0.32 * o), 1, 0.12], v: [side(S) * 0.12, 0.1, -1], fist: 0.12, elbow: [side(S), -0.45, 0.15] }; } })),
    // one fist punching the air (come on!), the other arm as recorded
    pump: (k) => made(k, 'pump', (rig, b) => makeHold(rig, H.clip(b + '_cheer4', k), { name: 'pump', dur: 2.0, fps: 24, hands: (S, t, i) => {
      if (S === 'L') return null; const a = t / 2.0 * S2 * 4, s = Math.sin(a); return { g: [i.head[0] - (0.25 - 0.03 * s) * i.k, i.head[1] + (0.23 + 0.17 * s) * i.k, i.head[2] + (0.17 - 0.05 * s) * i.k], u: [0.15, 1, 0.35 - 0.25 * s], v: [1, -0.1, 0.45], fist: true, elbow: [-1, -0.75, 0.05] }; } })),
    // leaning on the top rail of the barrier (1.08 m high, about half a metre in front)
    lean: (k) => made(k, 'lean', (rig, b) => makeHold(rig, H.clip(b + '_idle2', k), { name: 'lean', dur: 9, fps: 12, lean: 0.20, hands: (S, t, i) => ({ g: [side(S) * 0.27 * i.k, 1.13, 0.47], u: [side(S) * -0.35, -0.25, 1], v: [side(S) * -0.9, 0.1, -0.2], fist: 0.6, elbow: [side(S) * 0.8, -0.6, -0.5] }) })),
    // banging on the boards with flat hands, one after the other
    bang: (k) => made(k, 'bang', (rig, b) => makeHold(rig, H.clip(b + '_clap2', k), { name: 'bang', dur: 2, fps: 30, lean: 0.24, hands: (S, t, i) => { const a = t * S2 * 3 + (S === 'L' ? 0 : Math.PI), h = Math.max(0, Math.sin(a)); return { g: [side(S) * 0.21 * i.k, 0.93 + 0.13 * h, 0.52 - 0.10 * h], u: [side(S) * -0.12, -0.75 + 0.9 * h, 0.75], v: [side(S) * -1, 0.05, 0], fist: 0.15, elbow: [side(S) * 0.8, -0.35, -0.4] }; } })),
    // hands in the pockets
    pockets: (k) => made(k, 'pockets', (rig, b) => makeHold(rig, H.clip(b + '_idle1', k), { name: 'pockets', dur: 11, fps: 12, hands: (S, t, i) => ({ g: [side(S) * 0.150 * i.k, 0.865 * i.k, 0.045 * i.k], u: [side(S) * -0.30, -1, 0.12], v: [side(S) * -0.35, 0.10, 1], fist: 0.45, elbow: [side(S) * 0.9, -0.2, -0.9] }) })),
    cup: (k) => H.clip(base(k) + '_cup', k), text: (k) => H.clip(base(k) + '_text', k), umbrella: (k) => H.clip(base(k) + '_umb', k), talk: (k) => H.clip(base(k) + '_talk', k), listen: (k) => H.clip(base(k) + '_listen', k),
  };
  const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];
  const sx = (skel) => (skel[0] === 'F' ? 'F' : 'M');
  return {
    M, calm: (skel, r) => H.clip(pick(CALM[sx(skel)], r), skel), cheer: (skel, r) => H.clip(pick(CHEER[sx(skel)], r), skel), walk: (skel, r) => H.clip(pick(WALKS[sx(skel)], r), skel),
    // one movement with an arm borrowed from another (walking or cheering while holding an umbrella or a drink)
    withArm: (skel, base, arm, side) => made(skel, base.name + '+' + arm.name + side, () => {
      const q = base.q.slice(), b0 = side === 'L' ? 6 : 13;
      for (let f = 0; f <= base.n; f++) { const g = Math.round(f / base.n * Math.max(1, Math.round(base.dur / arm.dur)) * arm.n) % arm.n; for (let b = b0; b < b0 + 7; b++) for (let c = 0; c < 4; c++) q[(f * 28 + b) * 4 + c] = arm.q[((base.speed ? 0 : g) * 28 + b) * 4 + c]; }
      for (let f = 1; f <= base.n; f++) for (let b = b0; b < b0 + 7; b++) { const e = (f * 28 + b) * 4, p = e - 112; if (q[e] * q[p] + q[e + 1] * q[p + 1] + q[e + 2] * q[p + 2] + q[e + 3] * q[p + 3] < 0) for (let c = 0; c < 4; c++) q[e + c] = -q[e + c]; }
      return { ...base, q, name: base.name + '+' + arm.name };
    }),
  };
}
