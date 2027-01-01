// A level while it is ridden: the film before the start, the lights, nineteen riders with a will of their own, the valley that wakes up as you push, the crane, the
// slipstream, the gate that opens for the first ten, and how it all ends. main.js moves your rider; this file tells it when to stand still, how hard somebody
// without a trainer pushes, and how much of the wind somebody else takes. What is only shown on the screen is in strip.js.
import * as THREE from 'three';
import { createOthers } from '../ride/others.js';
import { createWake } from '../worlds/wake.js';
import { createCrane } from './crane.js';
import { Moments } from './moments.js';
import { Push } from './push.js';
import { Race } from './race.js';
import { rivals, SAYS } from './rivals.js';
import { createScreen } from './strip.js';
import { createTones, scaleOf } from './tones.js';
import { soundKit } from '../worlds/sounds.js';
import { GOES, OF, WORLDS, lineFor } from './levels.js';

const GRID = [1.2, -1.15, -2.3, -3.45];                                  // where they stand across the road, in metres to the left of your own line: the way in front of you is free
const WIND = 15, HELP = { close: 0.74, far: 0.94, tail: 0.58 };          // seconds a tail wind lasts; what is left of the air you have to push out of the way
const ease = (t) => t * t * (3 - 2 * t), mix = (a, b, k) => a + (b - a) * k, one = (list, k) => list[((k % list.length) + list.length) % list.length];

/** C: the course spec; made: the world (worlds/index.js); hud: the ride's screen; audio: audio.js; figure, surface, leanFor, roads: for the riders (ride/others.js) */
export async function createLevel({ C, cfg, scene, hud, route, roads, figure, surface, leanFor, made, audio, devices, seed }) {
  const n = C.level, W = WORLDS[n - 1], R = rivals(n), T = made.W.story(made.G), works = made.works, others = await createOthers({ scene, cfg, course: C, route, back: null, roads, figure, surface, leanFor, seed, rivals: R }), field = others.field, race = new Race({ field, n }), push = new Push();
  const q = new THREE.Vector3(), at = (s, off = 0) => { const d = Math.max(0, Math.min(route.length - 0.1, s)), on = s - d; route.at(d, q); const h = route.heading(d), x = Math.sin(h), z = Math.cos(h); return { x: q.x + z * off + x * on, y: route.groundY(d), z: q.z - x * off + z * on, yaw: h }; };
  const words = { part: 'parts of the valley', all: 'You woke the whole valley', catch: 'Paper cranes caught', again: 'They come back if you ride here again', ...T.words }, wake = createWake(T.asleep, at), crane = createCrane({ scene, at, look: T.chase }), tones = createTones(audio, scaleOf(...T.scale)), screen = createScreen({ root: hud, chase: T.chase });
  let stage = 'title', hand = false, film = null, wind = 0, draft = 1, quiet = 0, calls = 0, waked = 0, result = null, roll = null, froze = false, touch = matchMedia?.('(pointer: coarse)').matches, tenth = true, clock = 0, sent = new Set();
  const me = { s: 0, v: 0, w: 0, t: 0, off: 0, x: 0, y: 0, z: 0, yaw: 0 }, side = new Map(), view = (r) => others.view.views.find((v) => v.r === r), watts = () => Math.round(me.w);
  const secs = (t) => (t < 60 ? `${t.toFixed(1)} s` : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`), th = (k) => `${k}${k % 10 === 1 && k !== 11 ? 'st' : k % 10 === 2 && k !== 12 ? 'nd' : k % 10 === 3 && k !== 13 ? 'rd' : 'th'}`;
  const ear = { x: 0, z: 0, s: 0, on: 0 }; if (works.sound) audio?.addLayer((c, master) => ({ update: works.sound(soundKit(c, master), ear) }));
  const call = (r, text) => { if (quiet > 0 || screen.talking || crane.place) return; const v = r && view(r); if (!v || !v.on || v.d > 30 || v.d < 2.5) return; screen.say(v, text); quiet = 5.5; };
  const nearest = (most = 24) => { let b = null, m = most; for (const v of others.view.views) if (v.on && v.r.rel > 1 && v.r.rel < m) { m = v.r.rel; b = v.r; } return b; };

  // ---------------------------------------------------------------- what there is to do along the road
  const big = (m) => m && (m.kind === 'wake' || m.kind === 'crane' || m.kind === 'sprint'); let doing = null;
  const numbers = (m) => (m.kind === 'wake' ? { n: watts(), unit: 'W', good: me.w >= m.need, fill: m.share, me: (me.s - m.s) / (m.to - m.s) } : m.kind === 'crane' ? { n: watts(), unit: 'W', good: me.w >= m.need * 0.9, fill: 1 - Math.min(1, m.gap / 46), me: 0.015, it: 0.985 - 0.95 * (1 - Math.min(1, m.gap / 46)) } : { n: (me.t - m.t0).toFixed(1), unit: 's', good: true, fill: (me.s - m.s) / (m.to - m.s) });
  const M = new Moments(T.moments, (more) => Math.round(race.watts * more), {
    start(m) {
      const how = hand ? `Keep pushing, and it opens in front of you` : `Hold <b>${m.need} watts</b> and it opens in front of you`;
      if (m.kind === 'wake') { doing = m; waked = m.front; screen.card({ kind: 'wake', title: m.title, text: how, ...numbers(m) }); const r = nearest(); if (r) call(r, one(SAYS.wake, calls++)); }
      else if (m.kind === 'crane') { doing = m; crane.come(me.s); screen.card({ kind: 'crane', title: m.title, text: hand ? 'Push now! It brings you a tail wind' : `Above <b>${Math.round(m.need * 0.9)} watts</b> you come closer. It brings you a tail wind`, ...numbers(m) }); }
      else if (m.kind === 'sprint') { doing = m; screen.card({ kind: 'sprint', title: m.title, text: 'Everybody gets a time here. Go!', ...numbers(m) }); tones.note(6, { vol: 0.05 }); }
      else if (!doing && m.kind !== 'climb') { screen.card({ kind: m.kind, title: m.title, text: m.text, secs: m.secs || 6 }); if (m.kind === 'last' || m.kind === 'final') { const r = nearest(); if (r) call(r, one(SAYS.last, calls++)); tones.note(5, { vol: 0.045 }); } }
    },
    step(m) { if (m.kind === 'wake') { wake.to(m.part, m.done ? 1e9 : m.front); if (m.front - waked > 8) { waked = m.front; tones.wake(Math.min(1, Math.max(0, me.w / m.need - 0.4) / 1.1)); } } else if (m.kind === 'crane') crane.step(0, me, m.gap); if (doing === m) screen.tell(numbers(m)); },
    woken(m) { tones.woken(); if (doing === m) doing = null; screen.card({ kind: 'wake', title: m.won, text: `You woke ${M.woke} of ${M.wakes} ${words.part}`, ends: 'won', secs: 5 }); const r = nearest(); if (r) call(r, one(SAYS.wake, calls++)); },
    end(m) {
      if (doing === m) doing = null; else if (m.kind !== 'climb') return;
      if (m.kind === 'wake' && !m.done) screen.card({ kind: 'wake', title: `${Math.round(m.share * 100)} % is awake`, text: 'The rest sleeps on. Push harder next time', ends: 'lost', secs: 4.5 });
      else if (m.kind === 'crane') { crane.end(m.done ? 'caught' : 'away'); if (m.done) { wind = WIND; tones.caught(); } else tones.lost(); screen.card({ kind: 'crane', title: m.done ? m.won : m.lost, text: m.done ? `Tail wind for ${WIND} seconds` : words.again, ends: m.done ? 'won' : 'lost', secs: 4 }); }
      else if (m.kind === 'sprint' || m.kind === 'climb') { const r = race.stretch(m.s, m.to, m.time); m.place = r.place; m.of = r.of; if (m.kind === 'climb' && doing) return; screen.card({ kind: m.kind, title: `${m.name}: ${secs(m.time)}`, text: r.of > 1 ? (r.place === 1 ? 'The fastest of everybody so far!' : `${th(r.place)} fastest so far`) : 'You set the first time of the day', ends: r.place <= 3 ? 'won' : '', secs: 5 }); if (r.place <= 3) tones.place(true); }
    },
  });

  // whoever is to be beaten stands in front of them all, a little to your right
  const lead = () => { const b = field.riders.find((r) => r.who.boss), far = Math.max(...field.riders.map((r) => r.d)), x = field.riders.filter((r) => r.d > far - 1.2).sort((p, q) => Math.abs(p.o + 1.15) - Math.abs(q.o + 1.15))[0]; if (x && x !== b) { [x.d, b.d] = [b.d, x.d]; [x.o, b.o] = [b.o, x.o]; x.to = x.o; } b.d = far + 0.5; b.to = b.o = -1.15; field.step(0, { s: 0, dist: 0, v: 0, off: 0 }); };
  // what the world does in a picture of the film: the gate burns, a wave of blossom runs through the trees
  const scene_ = (f) => { works.gate.set(f.gate ? 1 : 0); if (f.wave) wake.show(f.wave[0], f.wave[1], f.wave[2], ease(Math.max(0, Math.min(1, (film.t / f.secs - 0.16) / 0.72)))); };
  // the last picture of the film: between the others, up to whoever is to be beaten
  const meet = () => { const b = field.riders.find((r) => r.who.boss), P = (d, o, up) => { const p = at(b.d + d, b.o + o); return [p.x, p.y + up, p.z]; }; return { secs: 4.6, fov: 52, from: [P(2.2 - b.d, 0.2 - b.o, 1.95), P(0.6, 0, 1.3)], to: [P(-3.1, 0.35 - b.o, 1.5), P(0.9, 0.12, 1.25)], title: [`Against 19 ${W.who.toLowerCase()}`, R.boss.name, `${R.title[0].toUpperCase()}${R.title.slice(1)} is the one to beat`] }; };

  // ---------------------------------------------------------------- the button
  const hold = (on) => { if (stage === 'race' && hand) { push.held = on; } }, free = () => { push.held = false; };
  screen.push.addEventListener('pointerdown', (e) => { e.preventDefault(); try { screen.push.setPointerCapture(e.pointerId); } catch (x) { /* gone already */ } touch = e.pointerType !== 'mouse'; hold(true); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) screen.push.addEventListener(k, free); screen.push.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('blur', free);
  const key = (e, on) => { if (e.code !== 'Space' || !hand || (stage !== 'race' && stage !== 'grid' && stage !== 'film') || L.off()) return; e.preventDefault(); if (stage === 'film') { if (on && !e.repeat) L.skip(); } else if (on) { touch = false; if (!e.repeat) hold(true); } else free(); }; addEventListener('keydown', (e) => key(e, true)); addEventListener('keyup', (e) => key(e, false));
  screen.skip.addEventListener('click', () => L.skip());

  const L = {
    n, W, R, race, push, moments: M, others, screen, wake, crane, get stage() { return stage; }, get hand() { return hand; }, get result() { return result; }, get film() { return film; }, off: () => false, keep: null,   // (keep: the place on the screen that the riders' names stay away from)
    /** the home page: everything awake, the gate open, everybody at the start */
    title() { stage = 'title'; result = null; film = roll = null; race.phase = 'off'; M.reset(); doing = null; wind = 0; wake.all(false); works.gate.set(1); crane.end(null); screen.show(false); screen.titles(null); document.documentElement.classList.remove('filming'); field.lineUp(1, false, GRID); others.view.fresh(); push.reset(); hud.classList.remove('over'); },
    /** to the start. watts: what brings you in tenth; body: { kg (with the bike) }; byHand: nobody pedals */
    start({ watts: line, body, byHand, skipFilm = false, again = false }) {
      hand = byHand; result = null; roll = null; push.reset(); M.reset(); doing = null; wind = 0; draft = 1; quiet = 1.5; calls = Math.floor(Math.random() * 9); side.clear(); sent = new Set(); tenth = true; clock = 0; race.line({ watts: line, body: { kg: body.kg, cda: 0.32, crr: C.surface.crr }, columns: GRID, seed: seed || 1 + Math.floor(Math.random() * 1e9) }); lead(); others.view.fresh();
      wake.all(false); works.gate.set(0); crane.end(null); screen.show(true); screen.riders(field.riders); screen.hand(hand ? push : null, !touch); hud.classList.remove('over'); stage = 'film'; film = { k: 0, t: 0, shots: again ? [meet()] : [...T.film, meet()] }; if (skipFilm) L.skip(); else { document.documentElement.classList.add('filming'); screen.skip.classList.remove('hidden'); screen.titles(film.shots[0].title); }
    },
    skip() { if (stage !== 'film') return; film = null; stage = 'grid'; works.gate.set(0); wake.all(true); document.documentElement.classList.remove('filming'); screen.skip.classList.add('hidden'); screen.titles(null); race.begin(!hand); if (!hand) screen.ready('Start pedalling', 'The lights begin as soon as your pedals turn'); calls++; },
    /** before your rider is moved. -> true: stand still */
    before(rdt, vdt, pedalling) {
      if (stage === 'film') { film.t += vdt; const all = film.shots, f = all[film.k]; if (film.t >= f.secs) { film.t = 0; film.k++; if (film.k >= all.length) L.skip(); else screen.titles(all[film.k].title); } if (stage === 'film') scene_(all[film.k]); return true; }
      if (stage === 'grid') { const was = race.phase, stand = race.hold(rdt, pedalling, (k) => { screen.lights(k); tones.count(k); }); if (was === 'wait' && race.phase === 'count') screen.ready(null); if (!stand) { stage = 'race'; if (screen.push.matches(':active')) push.held = true; } return stand; } return false;
    },
    /** somebody without a trainer: the watts of this moment */
    power(rdt, slope) { return stage === 'race' ? push.step(rdt, slope) : 0; },
    /** how much of the air is left to push away: behind somebody, or with a tail wind */
    get air() { return wind > 0 ? HELP.tail : draft; },
    /** after everybody has moved. m: { s, v, w, off, x, y, z, yaw } */
    after(rdt, vdt, m) {
      Object.assign(me, m); ear.x = m.x; ear.z = m.z; ear.s = m.s; ear.on = stage === 'race' ? 1 : 0; race.step(rdt); me.t = race.t; wake.step(vdt); if (stage !== 'race') { screen.place(vdt, race, L.gaps()); return; }
      // behind somebody: from a wheel's length to nine metres, and not beside them
      let d = 1; for (const r of field.riders) if (r.rel > 0.9 && r.rel < 9.5 && Math.abs(r.o - me.off) < 1.35) d = Math.min(d, mix(HELP.close, HELP.far, Math.max(0, (r.rel - 2.2) / 7.3))); draft += (d - draft) * Math.min(1, rdt * 1.6); wind = Math.max(0, wind - rdt);
      const gone = screen.step(vdt); M.step(rdt, me); screen.help(wind > 0 ? 2 : draft < 0.9 ? 1 : 0); if (gone && doing && !screen.moment) { const k = doing; screen.card({ kind: k.kind, title: k.title, text: '', ...numbers(k) }); }
      // who goes past whom
      quiet -= vdt; for (const r of field.riders) { const now = r.rel > 0, was = side.get(r); if (was !== undefined && was !== now && Math.abs(r.rel) < 6 && race.t > 8) call(r, now ? one(r.who.boss ? R.says.slice(0, 2) : SAYS.back, calls++) : one(r.who.boss ? R.says.slice(2) : SAYS.past, calls++)); side.set(r, now); }
      if (race.t > 2 && race.t < 4 && quiet <= 0) { const r = nearest(); if (r) call(r, one(SAYS.start, calls++)); }
      const g = L.gaps(); screen.place(vdt, race, g); if (race.t > 12 && race.through !== tenth) { tenth = race.through; tones.place(tenth); } if (race.t <= 12) tenth = race.through; works.gate.set(race.through ? 1 : 0); if (hand) screen.hand(push, !touch);
      for (const r of field.riders) if (r.d > route.length + 7 && !sent.has(r)) { sent.add(r); works.gate.uni.uFlash.value = Math.max(works.gate.uni.uFlash.value, 0.35); }
    },
    gaps() { const f = (k) => { const g = race.gapTo(k); return g ? g.s : 0; }; return { to: f(GOES), back: f(GOES), win: f(1), back1: f(1) }; },
    /** you have crossed the line */
    finish(m) {
      Object.assign(me, m); race.woke = M.woke; result = race.finish(); result.caught = M.caught; result.wakes = M.wakes; result.cranes = M.list.filter((x) => x.kind === 'crane').length; result.stretches = M.list.filter((x) => x.place); for (const x of result.stretches) { const r = race.stretch(x.s, x.to, x.time); x.place = r.place; x.of = r.of; } /* (by now the others have ridden them too) */ result.words = words; result.hand = hand; result.goal = race.goal; result.watts = race.watts; free(); doing = null; screen.card(null); screen.hand(null); screen.help(0);
      stage = 'gate'; clock = 0; roll = { x: me.x, y: me.y, z: me.z, yaw: me.yaw, v: Math.max(3, me.v), d: 0, through: false }; if (!result.passed) works.gate.set(0); hud.classList.add('over'); return result;
    },
    /** after the line, once a picture: your rider rolls on into the gate, or stops in front of it. rider: what is drawn of you. -> true once the card may come */
    roll(dt, rider) {
      if (!roll) return true; clock += dt; if (result.passed) { roll.d += roll.v * dt; if (!roll.through && roll.d > 7.6) { roll.through = true; works.gate.burst(); tones.gate(true); rider.visible = false; } } else { const was = roll.d; roll.d += Math.max(0, roll.v) * dt; roll.v -= roll.v0 ? roll.v0 * dt : (roll.v0 = roll.v * roll.v / 10.5) * dt; if (roll.v <= 0) { roll.v = 0; roll.d = was; if (!roll.through) { roll.through = true; tones.gate(false); } } }
      rider.position.set(roll.x + Math.sin(roll.yaw) * roll.d, rider.position.y, roll.z + Math.cos(roll.yaw) * roll.d); others.step(dt, { s: route.length, dist: route.length, v: 0, off: me.off, to: me.off, turned: false, busy: false }); for (const r of field.riders) if (r.d > route.length + 7 && !sent.has(r)) { sent.add(r); works.gate.uni.uFlash.value = Math.max(works.gate.uni.uFlash.value, 0.35); } wake.step(dt); return clock > (result.passed ? 2.5 : 2.3);
    },
    get speed() { return roll ? roll.v : 0; },
    /** once a picture, when your own camera is where it wants to be. you: your rider's place */
    draw(dt, camera, you) {
      if (crane.on) { me.x = you.x; me.y = you.y; me.z = you.z; crane.room = Math.max(0.5, Math.min(1, camera.aspect / 1.1)); crane.step(dt, me, null); } screen.talk(dt, camera); L.keep = screen.mark(camera, crane.place, crane.size, doing && doing.kind === 'crane' ? doing.gap : 0);
      if (stage === 'film' && film) { const f = film.shots[film.k], k = film.t / f.secs, e = mix(k, ease(k), 0.35), p = (i) => mix(f.from[0][i], f.to[0][i], e), l = (i) => mix(f.from[1][i], f.to[1][i], e); camera.position.set(p(0), p(1), p(2)); camera.lookAt(l(0), l(1), l(2)); if (camera.fov !== f.fov) { camera.fov = f.fov; camera.updateProjectionMatrix(); } const a = Math.min(film.t / 0.35, (f.secs - film.t) / 0.35, 1); return { dark: 1 - Math.max(0, a) }; }
      if (stage === 'gate') { if (!roll.cam) { const e = camera.matrixWorld.elements; roll.cam = camera.position.clone(); roll.look = new THREE.Vector3(camera.position.x - e[8] * 14, camera.position.y - e[9] * 14, camera.position.z - e[10] * 14); roll.fov = camera.fov; } const r = made.G.things.ring, k = ease(Math.min(1, clock / 3.4)), a = clock * 0.10, h = roll.yaw, px = r.x - Math.sin(h) * 17 + Math.cos(h) * (3.5 + 2.2 * Math.sin(a)), pz = r.z - Math.cos(h) * 17 - Math.sin(h) * (3.5 + 2.2 * Math.sin(a)); camera.position.set(mix(roll.cam.x, px, k), mix(roll.cam.y, roll.y + 2.9, k), mix(roll.cam.z, pz, k)); camera.lookAt(mix(roll.look.x, r.x, k), mix(roll.look.y, roll.y + 4.6, k), mix(roll.look.z, r.z, k)); const f = mix(roll.fov, 58, k); if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); } }
      return null;
    },
    /** the trainer is gone for good in the middle of a race: on with the button */
    toHand() { hand = true; push.reset(); screen.ready(null); screen.hand(push, !touch); },
    /** the trainer has gone quiet in the middle of a race: everybody waits for it */
    freeze(on) { if (on !== froze) hud.classList.toggle('waits', on); froze = on; if (on) free(); }, get frozen() { return froze; }, lineFor: (how, legs) => lineFor(n, how, legs), OF,
  };
  L.title(); return L;
}
