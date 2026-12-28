import * as THREE from 'three';
import { U } from '../world/shared.js';
import { mulberry32 } from '../world/heightfield.js';

// Who everybody is and what goes on in their heads: clothes, build, what they brought, when they get excited, where they look.
// The bodies are drawn by humans.js; this file only sets the fields of an actor each time it is about to be posed.

const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const deck = (list) => { const o = []; for (const [h, n] of list) for (let i = 0; i < n; i++) o.push(lin(h)); return o; };
// what people actually wear standing about outdoors in Yorkshire: mostly navy, black, grey and earth colours, now and then something bright
const TOP_COLOURS = [['#1f2a44', 9], ['#1b1c1f', 8], ['#3a3d42', 8], ['#7b7f85', 6], ['#b4b6b8', 4], ['#e4e3de', 5], ['#4b4f36', 5], ['#1f4034', 4], ['#5c1f2b', 5], ['#a3262c', 4], ['#274b8f', 4], ['#8fb0cf', 4], ['#4a6585', 4],
  ['#b98a2e', 3], ['#a48660', 4], ['#574334', 3], ['#1f6668', 3], ['#b9858a', 3], ['#4d3560', 2], ['#c25a24', 2], ['#cfc3a6', 3], ['#355e3b', 2]], TOPS = deck(TOP_COLOURS);
// a sleeveless top must not have the colour of skin
const NEAR_SKIN = ['#b98a2e', '#a48660', '#574334', '#b9858a', '#cfc3a6', '#c25a24'], TOPS_BARE = deck(TOP_COLOURS.filter(([h]) => !NEAR_SKIN.includes(h)));
const KID_TOPS = deck([['#c22f34', 3], ['#2a5cb0', 3], ['#e0b52c', 2], ['#3b8f4c', 2], ['#cf6f95', 3], ['#6a4796', 2], ['#d96a26', 2], ['#2a9aa0', 2], ['#e4e3de', 2], ['#1f2a44', 2]]);
const BOTTOMS = deck([['#273449', 7], ['#46618a', 5], ['#7288a3', 3], ['#1c1d20', 7], ['#3b3d41', 4], ['#232c40', 4], ['#8d7d5d', 3], ['#6d7074', 2], ['#4a4b38', 2], ['#4a3b2f', 2]]);

const TAU = Math.PI * 2, wrap = (a) => a - Math.round(a / TAU) * TAU, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (u) => u * u * (3 - 2 * u);
const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];

export function createCrowd(H) {
  const M = H.moves.M, F = (sk) => sk[0] === 'F', NAME = (sk) => (F(sk) ? 'f' : 'm');
  const by = (f) => H.chars.map((c, i) => i).filter((i) => f(H.chars[i].tag || {}, H.chars[i]));
  const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sr = mulberry32(4711), adults = shuffle(by((t) => !t.kid && !t.marshal && !t.medic), sr), kids = by((t) => t.kid), marshals = by((t) => t.marshal), medics = by((t) => t.medic);
  let step = 7; while (adults.length % step === 0 || step >= adults.length) step = step > 2 ? step - 2 : 1;         // neighbours are never the same person

  function dress(a, r) {
    const c = H.chars[a.ch], t = c.tag || {}, set = (list, l) => { const p = pick(list, r()), k = 0.85 + r() * 0.3, g = Math.max(p[0], p[1], p[2]) * k / l, m = g > 7 ? 7 / g : 1; return [p[0] * k * m, p[1] * k * m, p[2] * k * m]; };
    a.top = t.top && r() > 0.34 ? set(t.kid ? KID_TOPS : F(c.skel) ? TOPS_BARE : TOPS, c.lt) : null; a.bot = t.bottom && r() > 0.42 ? set(BOTTOMS, c.lb) : null;
    const f = F(c.skel); a.scale = t.kid ? 0.82 + r() * 0.2 : t.marshal || t.medic ? 0.97 + r() * 0.06 : (f ? 0.945 : 0.935) + r() * 0.105;
    const b = r(); a.fat = t.kid ? r() * 0.006 : (b * b * (f ? 0.019 : 0.024) - 0.004) + (t.older ? 0.004 : 0); a.hash = r();
  }
  /** picks somebody from the cast for place number i */
  function cast(a, i, r, role = 'adult') {
    const l = role === 'kid' && kids.length ? kids : role === 'marshal' && marshals.length ? marshals : role === 'medic' && medics.length ? medics : adults;
    a.ch = l === adults ? adults[(i * step + (r() < 0.25 ? 1 : 0)) % adults.length] : l[(i * 3 + Math.floor(r() * l.length)) % l.length]; dress(a, r); return H.chars[a.ch];
  }

  // ---------------------------------------------------------------- moving from one movement to the next
  // an actor plays A; a change brings B in over tau seconds, after which B becomes A
  const mv = (clip, grip = null) => ({ clip, grip });
  function start(a, m, at) { a.A = m.clip; a.tA = at; a.B = null; a.w = 0; a.grip = m.grip; a.mind.cur = m; a.mind.next = null; }
  function change(a, m, at, tau) { const k = a.mind; if (k.next || k.cur === m || k.cur.clip === m.clip) return false; a.B = m.clip; a.tB = at; k.next = m; k.u = 0; k.tau = tau; return true; }
  function advance(a, dt, rate) {
    const k = a.mind; a.tA += dt * rate; if (!k.next) return;
    a.tB += dt * rate; k.u += dt / k.tau; a.w = smooth(Math.min(1, k.u)); a.grip = a.w < 0.5 ? k.cur.grip : k.next.grip;
    if (k.u >= 1) { a.A = a.B; a.tA = a.tB; a.B = null; a.w = 0; k.cur = k.next; k.next = null; }
  }
  // eyes on something: eased, never faster than a real neck
  function gaze(a, want, lw, pitch, dt, quick) {
    const k = a.mind, e = 1 - Math.exp(-dt / quick), lim = 4.2 * dt; let d = (want - k.g) * e; d = clamp(d, -lim, lim); k.g += d; a.look = k.g; a.twist = clamp(k.g * 0.34, -0.42, 0.42);
    a.lookW += clamp(lw - a.lookW, -dt * 1.8, dt * 1.8); k.p += (pitch - k.p) * e; a.pitch = k.p;
  }
  function glance(k, t, r, wide) { if (t > k.gt) { k.gt = t + 1.4 + r() * 4.5; k.gw = r() < 0.4 ? 0 : (r() - 0.5) * 2 * wide; k.gp = (r() - 0.35) * 0.22; } }

  // ---------------------------------------------------------------- the rider, as the crowd sees them
  const R = { x: 1e9, y: 0, z: 0, hx: 0, hz: 1, v: 0, still: 99 };
  function rider(p, dt) {
    if (dt > 0) {
      const dx = p.x - R.x, dz = p.z - R.z, l = Math.hypot(dx, dz);
      if (l > 25) { R.v = 0; R.still = 0; } else { const v = l / dt; R.v += (v - R.v) * Math.min(1, dt * 4); if (l > 0.02) { R.hx += (dx / l - R.hx) * Math.min(1, dt * 6); R.hz += (dz / l - R.hz) * Math.min(1, dt * 6); const h = Math.hypot(R.hx, R.hz) || 1; R.hx /= h; R.hz /= h; } R.still = R.v < 0.5 ? R.still + dt : 0; }
    }
    R.x = p.x; R.y = p.y; R.z = p.z;
  }

  // ---------------------------------------------------------------- spectators
  //            how many in 100: standing free, at the front behind a barrier, children
  const KIND = { clap: [18, 14, 20], cheer: [30, 24, 42], wave: [9, 7, 12], sign: [11, 11, 5], film: [9, 8, 2], bell: [7, 8, 7], flag: [8, 9, 12], lean: [0, 8, 0], bang: [0, 7, 0], watch: [4, 2, 0], cup: [4, 2, 0] };
  const kinds = [0, 1, 2].map((q) => { const o = []; for (const k in KIND) for (let i = 0; i < KIND[k][q]; i++) o.push(k); return o; });
  const EARLY = { sign: 14, flag: 12, film: 8, bell: 8 };

  function repertoire(kind, sk, r) {
    const n = NAME(sk), c = (x) => mv(H.clip(n + '_' + x, sk)), calm = () => mv(H.moves.calm(sk, r())), cheer = () => mv(H.moves.cheer(sk, r())), pk = mv(M.pockets(sk));
    const big = () => { const q = r(); return mv(q < 0.3 ? M.armsUp(sk, 0) : q < 0.5 ? M.armsUp(sk, 1) : q < 0.75 ? M.overClap(sk) : M.pump(sk)); };          // arms in the air
    switch (kind) {
      case 'clap': return { calm: [calm(), r() < 0.3 ? pk : calm()], up: [c(r() < 0.5 ? 'clap1' : 'clap2'), r() < 0.5 ? big() : cheer(), c('clap1')], shout: 0.6 };
      case 'cheer': { const as = c('cheer' + (1 + Math.floor(r() * (n === 'f' ? 4 : 5)))), top = big(); return { calm: [calm(), calm()], up: r() < 0.6 ? [top, as, c('clap2'), big()] : [as, top, c('clap1')], shout: 1 }; }
      case 'wave': return { calm: [calm(), calm()], up: [c('wave1'), c('wave2'), cheer()], shout: 0.8 };
      case 'sign': return { calm: [mv(M.signDown(sk))], up: [mv(M.signUp(sk, 0)), mv(M.signUp(sk, 1))], shout: 0.8, prop: { kind: 'sign', hand: 'LR' } };
      case 'film': return { calm: [mv(M.text(sk), { R: true })], up: [mv(M.film(sk))], shout: 0.15, prop: { kind: 'phone', hand: 'R' } };
      case 'bell': return { calm: [mv(M.bellDown(sk))], up: [mv(M.bell(sk))], shout: 0.8, prop: { kind: 'bell', hand: 'R' } };
      case 'flag': return { calm: [mv(M.flagRest(sk))], up: [mv(M.flag(sk))], shout: 0.8, prop: { kind: 'flag', hand: 'R' } };
      case 'lean': return { calm: [mv(M.lean(sk))], up: [r() < 0.4 ? mv(M.pump(sk)) : c('clap2'), cheer(), mv(M.lean(sk))], shout: 0.7, still: true };
      case 'bang': return { calm: [mv(M.lean(sk)), calm()], up: [mv(M.bang(sk)), mv(M.bang(sk)), cheer()], shout: 0.9, still: true };
      case 'cup': { const cup = M.cup(sk), g = { R: true }; return { calm: [mv(cup, g)], up: [mv(H.moves.withArm(sk, H.clip(n + '_cheer1', sk), cup, 'R'), g), mv(cup, g)], shout: 0.7, prop: { kind: 'cup', hand: 'R' } }; }
      default: return { calm: [pk, calm()], up: r() < 0.55 ? [c('clap1'), pk] : null, shout: 0.2 };                                                                           // happy just to watch
    }
  }

  /**
   * p: { i, x, y, z, gx, gz, yaw, front (first row), bar (behind a barrier), kid, mate: { x, z, first } | null }
   */
  function spectator(a, p, t) {
    const r = mulberry32((p.i * 2654435761) >>> 0), q = r(), role = p.kid ? 'kid' : p.front && q < 0.022 ? 'marshal' : p.front && q < 0.03 ? 'medic' : 'adult', c = cast(a, p.i, r, role), sk = c.skel;
    const crew = role === 'marshal' || role === 'medic', turn = r(), kind = crew ? 'watch' : pick(kinds[p.kid ? 2 : p.bar && p.front ? 1 : 0], (p.i * 0.618034 + turn * 0.10) % 1);   // (steps of the golden section: neighbours never do the same, and all kinds come round evenly)
    a.x = p.x; a.y = p.y; a.z = p.z; a.gx = p.gx; a.gz = p.gz; a.yaw = p.yaw;
    const rep = repertoire(kind, sk, r), mate = p.mate && !rep.prop && !crew && kind !== 'lean' ? p.mate : null;
    if (mate) rep.calm = [mv(mate.first ? M.talk(sk) : M.listen(sk))];
    const k = a.mind = { t, cur: null, next: null, u: 0, tau: 1, g: 0, p: 0, gt: 0, gw: 0, gp: 0, r, rep, up: false, since: t, wait: 0, n: 0, yaw0: p.yaw, yawC: mate ? p.yaw + clamp(wrap(Math.atan2(mate.x - p.x, mate.z - p.z) - p.yaw), -0.95, 0.95) : p.yaw,
      near: 31 + r() * 38 + (EARLY[kind] || 0), past: 5 + r() * 17, late: r() * 0.7, rate: 0.93 + r() * 0.16, quick: 0.16 + r() * 0.2, ph: r() * TAU, sp: 0.55 + r() * 0.5, holdT: 4 + r() * 6, wet: 0.2 + r() * 0.28, brolly: r() < 0.72 && !rep.prop && !p.kid, umb: false, dry: rep, change: t + 6 + r() * 14, patience: 3 + r() * 9 };
    a.prop = rep.prop || null; a.step = spectate; k.fresh = true; start(a, rep.calm[0], r() * 60);
  }

  const settle = (a, rep, r, yaw, t) => {
    const k = a.mind = { t, cur: null, next: null, u: 0, tau: 1, g: 0, p: 0, gt: 0, gw: 0, gp: 0, r, rep, up: false, since: t, wait: 0, n: 0, yaw0: yaw, yawC: yaw, near: 24 + r() * 26, past: 4 + r() * 14, late: r() * 0.9, rate: 0.93 + r() * 0.14, quick: 0.18 + r() * 0.2, ph: r() * TAU, sp: 0.55 + r() * 0.5, holdT: 4 + r() * 6, wet: 9, brolly: false, umb: false, dry: rep, change: t + 5 + r() * 12, patience: 3 + r() * 9 };
    a.prop = rep.prop || null; a.step = spectate; k.fresh = true; start(a, rep.calm[0], r() * 60);
  };
  /** somebody standing about; p.kind: 'crew' behind a counter, 'queue' in front of it */
  function waiting(a, p, t) {
    const r = mulberry32(((p.i + 77) * 2654435761) >>> 0), c = cast(a, p.i * 7 + 3, r), sk = c.skel, m = (x) => mv(H.clip(NAME(sk) + '_' + x, sk)), crew = p.kind === 'crew'; if (crew) a.scale = Math.min(a.scale, 0.97);
    a.x = p.x; a.y = p.y; a.z = p.z; a.gx = a.gz = 0; a.yaw = p.yaw;
    settle(a, crew ? { calm: [m('idle2'), m('talk'), m('idle1')], up: [m('wave1'), m('clap1')], shout: 0.7, still: true } : { calm: [mv(M.pockets(sk)), m('talk'), m('idle1')], up: [m('wave2'), m('clap2'), m('cheer1')], shout: 0.6 }, r, p.yaw, t);
  }
  /** somebody sitting at a table; p: { i, x, y (the ground), z, yaw, kid } */
  function seated(a, p, t) {
    const r = mulberry32(((p.i + 501) * 2654435761) >>> 0), c = cast(a, p.i * 5 + 2, r, p.kid ? 'kid' : 'adult'), sk = c.skel, n = Math.floor(r() * 3), g = { R: true }, cup = !p.kid && r() < 0.55; if (!p.kid) a.scale = clamp(a.scale, 0.97, 1.02);
    a.x = p.x; a.z = p.z; a.y = p.y + (1 - a.scale) * 0.56; a.gx = a.gz = 0; a.yaw = p.yaw; const hold = cup ? mv(M.sitCup(sk, n), g) : null, arm = (m) => mv(H.moves.withArm(sk, m, hold.clip, 'R'), g);
    const rep = cup ? { calm: [hold], up: [arm(M.sitWave(sk, n)), arm(M.sitUp(sk, n)), hold], shout: 0.7, still: true, prop: { kind: 'cup', hand: 'R' } }
      : { calm: [mv(M.sitTalk(sk, n)), mv(M.sitBack(sk, n)), mv(M.sitTalk(sk, (n + 1) % 3))], up: r() < 0.5 ? [mv(M.sitClap(sk, n)), mv(M.sitUp(sk, n))] : [mv(M.sitWave(sk, n)), mv(M.sitClap(sk, n + 3))], shout: 0.7, still: true };
    settle(a, rep, r, p.yaw, t);
  }

  function spectate(a, t) {
    const k = a.mind, cold = k.fresh || t - k.t > 0.7, dt = cold ? 0.6 : Math.max(0, t - k.t); k.t = t; k.fresh = false;
    const dx = R.x - a.x, dz = R.z - a.z, d = Math.hypot(dx, dz), togo = -(dx * R.hx + dz * R.hz);       // togo: metres the rider still has to come (negative: gone past)
    // umbrellas go up one by one as it starts to rain
    const wet = U.uRain.value; if (k.brolly && wet > k.wet !== k.umb) {
      k.umb = wet > k.wet; const sk = H.chars[a.ch].skel, u = M.umbrella(sk), g = { L: true };
      k.rep = k.umb ? { calm: [mv(u, g)], up: [mv(H.moves.withArm(sk, H.clip(NAME(sk) + (k.r() < 0.5 ? '_wave1' : '_wave2'), sk), u, 'L'), g)], shout: 0.7, prop: { kind: 'umbrella', hand: 'L' } } : k.dry;
      a.prop = k.rep.prop || null; k.up = false; k.next = null; start(a, k.rep.calm[0], k.r() * 60);
    }
    const on = !!k.rep.up && d < k.near && togo > -k.past && R.still < k.patience;
    if (on !== k.want) { k.want = on; k.since = t; }
    if (cold) {
      k.up = on; const m = on ? k.rep.up[0] : k.rep.calm[0]; if (k.cur !== m) start(a, m, k.r() * 60); k.change = t + k.holdT;
    } else if (on && !k.up && t - k.since > k.late) { if (change(a, k.rep.up[k.n++ % k.rep.up.length], k.r() * 60, 0.45 + k.late * 0.45)) { k.up = true; k.change = t + k.holdT; } }
    else if (!on && k.up && t - k.since > 0.5 + k.late * 2.2) { if (change(a, k.rep.calm[0], k.r() * 60, 1.0 + k.late * 0.7)) { k.up = false; k.change = t + 8 + k.r() * 14; } }
    else if (t > k.change) { const l = k.up ? k.rep.up : k.rep.calm; if (l.length < 2 || change(a, k.up ? l[k.n++ % l.length] : l[Math.floor(k.r() * l.length)], k.r() * 60, k.up ? 0.6 : 1.3)) k.change = t + (k.up ? k.holdT : 9 + k.r() * 16); }
    advance(a, dt, k.rate);
    // shouting comes in bursts while they are excited
    const ex = k.next ? (k.up ? a.w : 1 - a.w) : k.up ? 1 : 0, s = Math.sin(t * k.sp * 3.1 + k.ph) + 0.6 * Math.sin(t * k.sp * 1.7 + k.ph * 2.3), f = clamp(0.25 + s * 0.9, 0, 1) * ex * k.rep.shout; a.face += (f - a.face) * Math.min(1, dt * 11);
    // feet: chatting people turn to each other, and back to the road when something comes
    const see = d < 85 && togo > -42 && (R.still < 14 || d < 14), base = see || k.up ? k.yaw0 : k.yawC, ang = wrap(Math.atan2(dx, dz) - k.yaw0), turn = see && !k.rep.still ? clamp(ang, -0.9, 0.9) * 0.45 : 0;
    const dy = wrap(base + turn - a.yaw); a.yaw += cold ? dy : clamp(dy * (1 - Math.exp(-dt * 2.6)), -1.7 * dt, 1.7 * dt);
    if (cold) { k.g = 0; a.lookW = see ? 1 : 0.5; }
    if (see) gaze(a, clamp(wrap(Math.atan2(dx, dz) - a.yaw), -1.5, 1.5), 1, clamp(Math.atan2(a.y + 1.62 * a.scale - (R.y + 1.45), Math.max(1.5, d)), -0.3, 0.3), dt, k.quick);
    else { glance(k, t, k.r, k.yawC !== k.yaw0 ? 0.35 : 0.8); gaze(a, clamp(k.gw, -1.2, 1.2), 0.6, k.gp, dt, 0.3); }
  }

  // ---------------------------------------------------------------- people out and about (moved by world/people.js)
  function walker(a, i, seed, t) {
    const r = mulberry32((seed * 2654435761 + i * 97) >>> 0), c = cast(a, i + Math.floor(r() * 400), r, r() < 0.05 ? 'kid' : 'adult'), sk = c.skel, q = r(), kid = (c.tag || {}).kid;
    const walk = H.moves.walk(sk, r()), k = a.mind = { t, cur: null, next: null, u: 0, tau: 1, g: 0, p: 0, gt: 0, gw: 0, gp: 0, r, quick: 0.25 + r() * 0.2, curious: r() < 0.7, walk: null, rest: null, wet: 0.2 + r() * 0.28, brolly: r() < 0.65 && !kid, umb: false, carry: kid ? '' : q < 0.15 ? 'bag' : q < 0.24 ? 'cup' : '', base: walk, sk, change: 0, chat: 0 };
    outfit(a, k); a.maxRate = 2; a.fresh = true; start(a, k.walk, r() * 60); return a;
  }
  function outfit(a, k) {
    const sk = k.sk, n = NAME(sk), g = k.umb ? { L: true } : k.carry ? { R: true } : null;
    if (k.umb) { const u = M.umbrella(sk); k.walk = mv(H.moves.withArm(sk, k.base, u, 'L'), g); k.rest = [mv(u, g)]; a.prop = { kind: 'umbrella', hand: 'L' }; }
    else if (k.carry === 'cup') { const u = M.cup(sk); k.walk = mv(H.moves.withArm(sk, k.base, u, 'R'), g); k.rest = [mv(u, g)]; a.prop = { kind: 'cup', hand: 'R' }; }
    else { k.walk = mv(k.base, g); k.rest = k.carry ? [mv(H.clip(n + '_idle1', sk), g), mv(H.clip(n + '_idle3', sk), g)] : [mv(H.moves.calm(sk, k.r())), mv(M.pockets(sk)), mv(H.moves.calm(sk, k.r()))]; a.prop = k.carry ? { kind: 'bag', hand: 'R' } : null; }
  }
  /** what they do while standing: 'talk' and 'listen' for a pair chatting, 'text' on the phone, anything else just waits */
  function standing(a, how) { const k = a.mind; k.chat = how; k.standClip = how === 'talk' ? mv(M.talk(k.sk)) : how === 'listen' ? mv(M.listen(k.sk)) : how === 'text' ? mv(M.text(k.sk), { R: true }) : null; if (how === 'text') a.prop = { kind: 'phone', hand: 'R' }; }

  /** once a frame per person, from world/people.js: v = walking speed now, yaw = where the body should point */
  function stroll(a, t, x, y, z, yaw, v) {
    const k = a.mind, cold = t - k.t > 0.7, dt = Math.max(0, Math.min(0.2, t - k.t)); k.t = t; a.x = x; a.y = y; a.z = z;
    const wet = U.uRain.value; if (k.brolly && !k.chat && wet > k.wet !== k.umb) { k.umb = wet > k.wet; k.next = null; outfit(a, k); start(a, v > 0.1 ? k.walk : k.rest[0], k.r() * 60); }
    const go = v > 0.1, m = go ? k.walk : k.standClip || k.rest[0];
    if (cold) { if (k.cur !== m) start(a, m, k.r() * 60); a.yaw = yaw; } else if (go !== k.go) { if (change(a, m, k.r() * 60, 0.4)) k.go = go; } else if (!go && !k.standClip && t > k.change) { change(a, pick(k.rest, k.r()), k.r() * 60, 1.2); k.change = t + 7 + k.r() * 12; }
    // legs keep time with the ground
    const w = k.next, wa = a.A.speed ? v / (a.A.speed * a.scale) : 1; a.tA += dt * wa; if (w) { a.tB += dt * (a.B.speed ? Math.max(0.5, v / (a.B.speed * a.scale)) : 1); k.u += dt / k.tau; a.w = smooth(Math.min(1, k.u)); a.grip = a.w < 0.5 ? k.cur.grip : w.grip; if (k.u >= 1) { a.A = a.B; a.tA = a.tB; a.B = null; a.w = 0; k.cur = w; k.next = null; } }
    const dy = wrap(yaw - a.yaw); a.yaw += clamp(dy * (1 - Math.exp(-dt * 7)), -4 * dt, 4 * dt);
    const dx = R.x - x, dz = R.z - z, d = Math.hypot(dx, dz), ang = wrap(Math.atan2(dx, dz) - a.yaw);
    if (k.curious && d < 24 && Math.abs(ang) < (go ? 1.5 : 2.2)) gaze(a, clamp(ang, -1.3, 1.3), go ? 0.9 : 1, 0, dt, k.quick);
    else { glance(k, t, k.r, go ? 0.45 : 0.3); gaze(a, k.gw, k.chat ? 0.25 : 0.5, k.chat ? 0 : k.gp * 0.6, dt, 0.35); }
  }
  return { R, rider, cast, dress, spectator, seated, waiting, walker, standing, stroll, lists: { adults, kids, marshals, medics } };
}
