// A level while it is ridden: the film before the start, the lights, nineteen riders with a will of their own, the valley that wakes up as you push, the crane, the
// slipstream, the gate that opens for the first ten, and how it all ends. main.js moves your rider; this file tells it when to stand still, how hard your rider pedals
// when nobody does it for them (no trainer: alone.js), and how much of the wind somebody else takes. What is only shown on the screen is in strip.js.
import * as THREE from 'three';
import { createOthers } from '../ride/others.js';
import { Alone } from './alone.js';
import { stars } from './card.js';
import { createWake } from '../worlds/wake.js';
import { companyVoice, createCompany } from './company.js';
import { createCrane } from './crane.js';
import { Moments } from './moments.js';
import { Race } from './race.js';
import { rivals, SAYS } from './rivals.js';
import { createScreen } from './strip.js';
import { createTones, scaleOf } from './tones.js';
import { soundKit } from '../worlds/sounds.js';
import { waySound } from '../worlds/ways.js';
import { GOES, OF, WORLDS } from './levels.js';

const GRID = [1.2, -1.15, -2.3, -3.45];                                  // where they stand across the road, in metres to the left of your own line: the way in front of you is free
const WIND = 15, HELP = { close: 0.74, far: 0.94, tail: 0.58 };          // seconds a tail wind lasts; what is left of the air you have to push out of the way
const ease = (t) => t * t * (3 - 2 * t), mix = (a, b, k) => a + (b - a) * k, one = (list, k) => list[((k % list.length) + list.length) % list.length];

/** C: the course spec; there(id): whether a world is finished; made: the world (worlds/index.js); hud: the ride's screen; audio: audio.js; figure, surface, leanFor, roads: for the riders (ride/others.js) */
export async function createLevel({ C, cfg, scene, hud, route, roads, figure, surface, leanFor, made, audio, devices, seed, there = () => true }) {
  const n = C.level, W = WORLDS[n - 1], R = rivals(n), T = made.W.story(made.G), works = made.works, others = await createOthers({ scene, cfg, course: C, route, back: null, roads, figure, surface, leanFor, seed, rivals: R }), field = others.field, race = new Race({ field, n }), alone = new Alone();
  const q = new THREE.Vector3(), at = (s, off = 0) => { const d = Math.max(0, Math.min(route.length - 0.1, s)), on = s - d; route.at(d, q); const h = route.heading(d), x = Math.sin(h), z = Math.cos(h); return { x: q.x + z * off + x * on, y: route.groundY(d), z: q.z - x * off + z * on, yaw: h }; };
  const words = { part: 'parts of the valley', all: 'You woke the whole valley', catch: 'Paper cranes caught', again: 'They come back if you ride here again', ...T.words }, wake = createWake(T.asleep, at), crane = createCrane({ scene, at, look: T.chase }), herds = Object.fromEntries([[T.company, createCompany({ scene, look: T.company })], ...Object.entries(works.herds || {})].filter(([, h]) => h)), herd = Object.values(herds), tones = createTones(audio, scaleOf(...T.scale)), screen = createScreen({ root: hud, chase: T.chase });
  let stage = 'title', self = false, counts = true, sure = true, film = null, wind = 0, draft = 1, quiet = 0, calls = 0, waked = 0, result = null, roll = null, froze = false, tenth = true, company = herds[T.company] || herd[0] || null, clock = 0, sent = new Set();
  const me = { s: 0, v: 0, w: 0, t: 0, off: 0, x: 0, y: 0, z: 0, yaw: 0 }, side = new Map(), view = (r) => others.view.views.find((v) => v.r === r), watts = () => Math.round(me.w);
  const secs = (t) => (t < 60 ? `${t.toFixed(1)} s` : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`), th = (k) => `${k}${k % 10 === 1 && k !== 11 ? 'st' : k % 10 === 2 && k !== 12 ? 'nd' : k % 10 === 3 && k !== 13 ? 'rd' : 'th'}`;
  const ear = { x: 0, z: 0, s: 0, v: 0, on: 0 }, ways = made.ways, from = made.G.S.start, sounds = [ways && ((c, master) => ({ update: waySound(soundKit(c, master), ear, ways, from) })), works.sound && ((c, master) => ({ update: works.sound(soundKit(c, master), ear) })), ...herd.map((h) => (c, master) => ({ update: companyVoice(soundKit(c, master), h.look, () => h.count / h.n) }))].filter(Boolean); for (const f of sounds) audio?.addLayer(f);
  const call = (r, text) => { if (quiet > 0 || screen.talking || crane.place) return; const v = r && view(r); if (!v || !v.on || v.d > 30 || v.d < 2.5) return; screen.say(v, text); quiet = 5.5; };
  const nearest = (most = 24) => { let b = null, m = most; for (const v of others.view.views) if (v.on && v.r.rel > 1 && v.r.rel < m) { m = v.r.rel; b = v.r; } return b; };

  // ---------------------------------------------------------------- what there is to do along the road
  let doing = null, stay = 0;
  // (self: nobody is on the pedals, your rider goes by themselves. counts: whether this ride is a race for stars)
  const even = (m) => (m.calm > 0 ? (m.n ? 'Just like that. One after the other joins you' : 'Just like that. They are on their way') : m.calm === 0 ? 'Keep your legs as even as you can' : m.fast ? 'Too fast for them. Let it roll' : 'They like it even. Keep turning');
  const numbers = (m) => (m.kind === 'steady' ? { n: m.n, unit: `of ${m.of}`, good: m.calm > 0, fill: m.share, text: even(m), word: m.calm > 0 ? 'Just like that' : m.calm === 0 ? 'Keep it even' : m.fast ? 'Too fast' : 'Keep turning' } : m.kind === 'wake' ? { n: watts(), unit: `of ${m.need} W`, good: me.w >= m.need, fill: m.share, me: (me.s - m.s) / (m.to - m.s) } : m.kind === 'crane' ? { n: watts(), unit: `of ${Math.round(m.need * 0.9)} W`, good: me.w >= m.need * 0.9, fill: 1 - Math.min(1, m.gap / 46), me: 0.015, it: 0.985 - 0.95 * (1 - Math.min(1, m.gap / 46)) } : { n: (me.t - m.t0).toFixed(1), unit: 's', good: true, fill: (me.s - m.s) / (m.to - m.s) });
  const M = new Moments(T.moments, (more) => Math.round(race.watts * more), {
    start(m) {
      const how = `Hold <b>${m.need} watts</b> and ${m.how || 'it opens in front of you'}`;
      if (m.kind === 'wake') { doing = m; waked = m.front; screen.card({ kind: 'wake', sign: m.sign, title: m.title, text: how, ...numbers(m) }); const r = nearest(); if (r) call(r, one(SAYS.wake, calls++)); }
      else if (m.kind === 'crane') { doing = m; crane.come(me.s); screen.card({ kind: 'crane', title: m.title, text: `Above <b>${Math.round(m.need * 0.9)} watts</b> you come closer. It brings you a tail wind`, ...numbers(m) }); }
      else if (m.kind === 'steady') { if (company.count) company.away(); company = herds[m.look] || herds[T.company]; m.of = company.n; stay = 0; doing = m; screen.card({ kind: 'steady', title: m.title, ...numbers(m), text: 'Find a pace you like and hold it. They come one by one' }); m.told = 0; }
      else if (m.kind === 'sprint') { doing = m; screen.card({ kind: 'sprint', title: m.title, text: 'Everybody gets a time here. Go!', ...numbers(m) }); tones.note(6, { vol: 0.05 }); }
      else if (!doing && m.kind !== 'climb') { if (m.out) { L.vista?.(m.out); tones.view(); } screen.card({ kind: m.kind, title: m.title, text: m.text, secs: m.secs || 6 }); if (m.kind === 'last' || m.kind === 'final') { const r = nearest(); if (r) call(r, one(SAYS.last, calls++)); tones.note(5, { vol: 0.045 }); } }
    },
    step(m) { if (m.kind === 'wake') { wake.to(m.part, m.done ? 1e9 : m.front); if (m.front - waked > 8) { waked = m.front; tones.wake(Math.min(1, Math.max(0, me.w / m.need - 0.4) / 1.1)); } } else if (m.kind === 'crane') crane.step(0, me, m.gap); else if (m.kind === 'steady') { if (m.n !== m.told) { if (m.n > m.told) tones.note(1 + m.n, { vol: 0.05, len: 1.5 }); m.told = m.n; company.come(m.n); } } if (doing === m && screen.moment?.kind === m.kind && !screen.moment.ends) { const x = numbers(m); if (m.kind === 'steady' && me.t - m.t0 < 3.2) delete x.text; screen.tell(x); } },
    woken(m) { tones.woken(); if (doing === m) doing = null; screen.card({ kind: 'wake', title: m.won, text: `You woke ${M.woke} of ${M.wakes} ${words.part}`, ends: 'won', secs: 5 }); const r = nearest(); if (r) call(r, one(SAYS.wake, calls++)); },
    end(m) {
      const mine = doing === m; if (mine) doing = null; if (m.kind === 'crane') { crane.end(m.done ? 'caught' : 'away'); if (m.done) { wind = WIND; tones.caught(); } else if (mine) tones.lost(); if (mine || m.done) screen.card({ kind: 'crane', title: m.done ? m.won : m.lost, text: m.done ? `Tail wind for ${WIND} seconds` : words.again, ends: m.done ? 'won' : 'lost', secs: 4 }); return; }
      if (!mine && m.kind !== 'climb') return;
      if (m.kind === 'steady') { stay = m.done ? WIND : 2.5; if (m.done) { wind = WIND; tones.caught(); } screen.card({ kind: 'steady', title: m.done ? m.won : `${m.n} of ${m.of} ${m.name} came`, text: m.done ? `They carry you along: tail wind for ${WIND} seconds` : 'The more evenly you ride, the more of them come', ends: m.done ? 'won' : m.n ? '' : 'lost', secs: 4.5 }); }
      if (m.kind === 'wake' && !m.done) screen.card({ kind: 'wake', title: `${Math.round(m.share * 100)} % is awake`, text: 'The rest sleeps on. Push harder next time', ends: 'lost', secs: 4.5 });
      else if (m.kind === 'sprint' || m.kind === 'climb') { const r = race.stretch(m.s, m.to, m.time); m.place = r.place; m.of = r.of; if (m.kind === 'climb' && doing) return; screen.card({ kind: m.kind, title: `${m.name}: ${secs(m.time)}`, text: r.of > 1 ? (r.place === 1 ? 'The fastest of everybody so far!' : `${th(r.place)} fastest so far`) : 'You set the first time of the day', ends: r.place <= 3 ? 'won' : '', secs: 5 }); if (r.place <= 3) tones.place(true); }
    },
  });

  // whoever is to be beaten stands in front of them all, a little to your right
  const lead = () => { const b = field.riders.find((r) => r.who.boss), far = Math.max(...field.riders.map((r) => r.d)), x = field.riders.filter((r) => r.d > far - 1.2).sort((p, q) => Math.abs(p.o + 1.15) - Math.abs(q.o + 1.15))[0]; if (x && x !== b) { [x.d, b.d] = [b.d, x.d]; [x.o, b.o] = [b.o, x.o]; x.to = x.o; } b.d = far + 0.5; b.to = b.o = -1.15; field.step(0, { s: 0, dist: 0, v: 0, off: 0 }); };
  // what the world does in a picture of the film: the gate burns, a wave of blossom runs through the trees
  const scene_ = (f) => { works.gate.set(f.gate ? 1 : 0); if (f.wave) wake.show(f.wave[0], f.wave[1], f.wave[2], ease(Math.max(0, Math.min(1, (film.t / f.secs - 0.16) / 0.72)))); };
  // between the others, up to whoever is to be beaten
  const meet = () => { const b = field.riders.find((r) => r.who.boss), P = (d, o, up) => { const p = at(b.d + d, b.o + o); return [p.x, p.y + up, p.z]; }; return { secs: 4.6, fov: 52, from: [P(2.2 - b.d, 0.2 - b.o, 1.95), P(0.6, 0, 1.3)], to: [P(-3.1, 0.35 - b.o, 1.5), P(0.9, 0.12, 1.25)], title: [`Against 19 ${W.who.toLowerCase()}`, R.boss.name, `${R.title[0].toUpperCase()}${R.title.slice(1)} is the one to beat`] }; };

  // the last one: what has to be done here to get on. It is said in front of the gate, which opens
  const goal = () => { const g = T.film.find((f) => f.gate), up = WORLDS[n], what = up ? `<b>Level ${n + 1}: ${up.name}</b> opens${there(up.id) ? '' : ' as soon as it is built'}` : '<b>you have won all ten worlds</b>'; return { ...g, secs: 7, goal: true,
    title: ['Your goal', `Finish in the first ${GOES}`, `of ${OF} riders, and ${what}.<span class="fi-row">${[[1, 'first 10'], [2, 'first 3'], [3, 'you win']].map(([k, s]) => `<i>${stars(k)}${s}</i>`).join('')}</span><span class="fi-how">${self ? 'To race for it you need a trainer. Without one your rider pedals on their own, and you can look round.' : `To be in the first ${GOES}, hold about <b>${race.watts} watts</b>.`}</span>`] }; };
  addEventListener('keydown', (e) => { if (e.code !== 'Space' || stage !== 'film' || L.off() || e.target.closest?.('button')) return; e.preventDefault(); if (!e.repeat) L.skip(); });
  screen.skip.addEventListener('click', () => L.skip());

  const L = {
    n, W, R, race, alone, moments: M, others, screen, wake, crane, get company() { return company; }, herds, sounds, ear, get stage() { return stage; }, get self() { return self; }, get counts() { return counts; }, get result() { return result; }, get film() { return film; }, off: () => false, vista: null, keep: null,   // (keep: the place on the screen that the riders' names stay away from)
    /** the home page: everything awake, the gate open, everybody at the start */
    title() { stage = 'title'; result = null; screen.road(null); works.reset?.(); film = roll = null; race.phase = 'off'; M.reset(); doing = null; wind = 0; wake.all(false); works.gate.set(1); crane.end(null); for (const h of herd) h.clear(); screen.show(false); screen.titles(null); document.documentElement.classList.remove('filming'); field.lineUp(1, false, GRID); others.view.fresh(); alone.reset(); hud.classList.remove('over'); },
    /** to the start. watts: what brings you in tenth; known: whether that comes from your own legs; body: { kg (with the bike) }; again: you have been here before */
    start({ watts: line, known = true, body, skipFilm = false, again = false }) {
      self = !devices.driving; counts = !self; sure = known; result = null; roll = null; alone.reset(); M.reset(); doing = null; wind = 0; draft = 1; quiet = 1.5; calls = Math.floor(Math.random() * 9); side.clear(); sent = new Set(); tenth = true; clock = 0; race.line({ watts: line, body: { kg: body.kg, cda: 0.32, crr: C.surface.crr }, columns: GRID, seed: seed || 1 + Math.floor(Math.random() * 1e9) }); lead(); others.view.fresh();
      wake.all(false); works.gate.set(0); crane.end(null); for (const h of herd) h.clear(); screen.show(true); screen.riders(field.riders); hud.classList.remove('over'); stage = 'film'; film = { k: 0, t: 0, shots: again ? [goal()] : [...T.film.filter((f) => !f.gate), meet(), goal()] }; if (skipFilm) L.skip(); else { document.documentElement.classList.add('filming'); screen.skip.classList.remove('hidden'); screen.titles(film.shots[0].title); }
    },
    skip() { if (stage !== 'film') return; film = null; stage = 'grid'; works.gate.set(0); wake.all(true); document.documentElement.classList.remove('filming'); screen.skip.classList.add('hidden'); screen.titles(null); race.begin(!self); works.reset?.(); if (!self) screen.ready('Start pedalling', 'The lights begin as soon as your pedals turn'); calls++; },
    /** before your rider is moved. -> true: stand still */
    before(rdt, vdt, pedalling) {
      // a trainer comes, or has gone for good: before the start that is all right, in the middle of it this is no race any more
      if (self === !!devices.driving) { self = !self; if (stage === 'race') { counts = false; alone.reset(me.w); screen.card({ kind: 'view', title: self ? 'Your rider goes on alone' : 'Now it is your legs', text: self ? 'The trainer is gone, so there are no stars for this ride' : 'Ride it again from the start to race for stars', secs: 6 }); } else if (stage === 'film' || stage === 'grid') { counts = !self && sure; if (stage === 'grid' && self && race.phase === 'wait') { race.begin(false); screen.ready(null); } } }
      if (stage === 'film') { film.t += vdt; const all = film.shots, f = all[film.k]; if (film.t >= f.secs) { film.t = 0; film.k++; if (film.k >= all.length) L.skip(); else screen.titles(all[film.k].title); } if (stage === 'film') scene_(all[film.k]); return true; }
      if (stage === 'grid') { const was = race.phase, stand = race.hold(rdt, pedalling, (k) => { screen.lights(k); tones.count(k); }); if (was === 'wait' && race.phase === 'count') screen.ready(null); if (!stand) { stage = 'race'; if (self) screen.card({ kind: 'view', title: 'Look round and enjoy it', text: 'Your rider pedals on their own. Connect a trainer to race for stars', secs: 6.5 }); } return stand; } return false;
    },
    /** nobody is on the pedals: the watts of this moment */
    power(rdt) { return stage === 'race' ? alone.step(rdt, race.watts, doing, route.length - me.s) : 0; },
    /** how much of the air is left to push away: behind somebody, or with a tail wind */
    get air() { return wind > 0 ? HELP.tail : draft; },
    /** after everybody has moved. m: { s, v, w, off, x, y, z, yaw } */
    after(rdt, vdt, m) {
      Object.assign(me, m); ear.x = m.x; ear.z = m.z; ear.s = m.s; ear.v = m.v; ear.on = stage === 'race' ? 1 : 0; if (ways) screen.road(stage === 'race' ? ways.at(from + m.s)?.name || ways.base : null); race.step(rdt); me.t = race.t; wake.step(vdt); if (stage !== 'race') { screen.place(vdt, race, L.gaps()); return; }
      // behind somebody: from a wheel's length to nine metres, and not beside them
      let d = 1; for (const r of field.riders) if (r.rel > 0.9 && r.rel < 9.5 && Math.abs(r.o - me.off) < 1.35) d = Math.min(d, mix(HELP.close, HELP.far, Math.max(0, (r.rel - 2.2) / 7.3))); draft += (d - draft) * Math.min(1, rdt * 1.6); wind = Math.max(0, wind - rdt); if (stay > 0 && (stay -= rdt) <= 0) company.away();
      const gone = screen.step(vdt); M.step(rdt, me); screen.help(wind > 0 ? 2 : draft < 0.9 ? 1 : 0); if (gone && doing && !screen.moment) { const k = doing; screen.card({ kind: k.kind, title: k.title, text: '', ...numbers(k) }); }
      // who goes past whom
      quiet -= vdt; for (const r of field.riders) { const now = r.rel > 0, was = side.get(r); if (was !== undefined && was !== now && Math.abs(r.rel) < 6 && race.t > 8) call(r, now ? one(r.who.boss ? R.says.slice(0, 2) : SAYS.back, calls++) : one(r.who.boss ? R.says.slice(2) : SAYS.past, calls++)); side.set(r, now); }
      if (race.t > 2 && race.t < 4 && quiet <= 0) { const r = nearest(); if (r) call(r, one(SAYS.start, calls++)); }
      const g = L.gaps(); screen.place(vdt, race, g); if (race.t > 12 && race.through !== tenth) { tenth = race.through; tones.place(tenth); } if (race.t <= 12) tenth = race.through; works.gate.set(race.through ? 1 : 0);
      for (const r of field.riders) if (r.d > route.length + 7 && !sent.has(r)) { sent.add(r); works.gate.uni.uFlash.value = Math.max(works.gate.uni.uFlash.value, 0.35); }
    },
    gaps() { const f = (k) => { const g = race.gapTo(k); return g ? g.s : 0; }; return { to: f(GOES), back: f(GOES), win: f(1), back1: f(1) }; },
    /** you have crossed the line */
    finish(m) {
      Object.assign(me, m); race.woke = M.woke; result = race.finish(); result.caught = M.caught; result.wakes = M.wakes; result.cranes = M.list.filter((x) => x.kind === 'crane').length; result.company = M.list.filter((x) => x.kind === 'steady').map((x) => ({ done: x.done, n: x.best || 0, of: x.of || (herds[x.look] || company).n, name: x.name, swim: x.look === 'dolphin' })); result.stretches = M.list.filter((x) => x.place); for (const x of result.stretches) { const r = race.stretch(x.s, x.to, x.time); x.place = r.place; x.of = r.of; } /* (by now the others have ridden them too) */ result.words = words; result.counts = counts; result.self = self; result.goal = race.goal; result.watts = race.watts; doing = null; company?.away(); screen.card(null); screen.help(0);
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
      if (crane.on) { me.x = you.x; me.y = you.y; me.z = you.z; crane.room = Math.max(0.5, Math.min(1, camera.aspect / 1.1)); crane.step(dt, me, null); } for (const h of herd) if (h.on) h.step(dt, { s: me.s, x: you.x, y: you.y, z: you.z, yaw: me.yaw, v: stage === 'gate' ? 4 : me.v }); screen.talk(dt, camera); L.keep = screen.mark(camera, crane.place, crane.size, doing && doing.kind === 'crane' ? doing.gap : 0);
      if (stage === 'film' && film) { const f = film.shots[film.k], k = film.t / f.secs, e = mix(k, ease(k), 0.35), p = (i) => mix(f.from[0][i], f.to[0][i], e), l = (i) => mix(f.from[1][i], f.to[1][i], e); camera.position.set(p(0), p(1), p(2)); camera.lookAt(l(0), l(1), l(2)); if (camera.fov !== f.fov) { camera.fov = f.fov; camera.updateProjectionMatrix(); } const a = Math.min(film.t / 0.35, (f.secs - film.t) / 0.35, 1); return { dark: 1 - Math.max(0, a) }; }
      if (stage === 'gate') { if (!roll.cam) { const e = camera.matrixWorld.elements; roll.cam = camera.position.clone(); roll.look = new THREE.Vector3(camera.position.x - e[8] * 14, camera.position.y - e[9] * 14, camera.position.z - e[10] * 14); roll.fov = camera.fov; } const r = made.G.things.ring, k = ease(Math.min(1, clock / 3.4)), a = clock * 0.10, h = roll.yaw, px = r.x - Math.sin(h) * 17 + Math.cos(h) * (3.5 + 2.2 * Math.sin(a)), pz = r.z - Math.cos(h) * 17 - Math.sin(h) * (3.5 + 2.2 * Math.sin(a)); camera.position.set(mix(roll.cam.x, px, k), mix(roll.cam.y, roll.y + 2.9, k), mix(roll.cam.z, pz, k)); camera.lookAt(mix(roll.look.x, r.x, k), mix(roll.look.y, roll.y + 4.6, k), mix(roll.look.z, r.z, k)); const f = mix(roll.fov, 58, k); if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); } }
      return null;
    },
    /** the trainer has gone quiet in the middle of a race: everybody waits for it */
    freeze(on) { if (on !== froze) hud.classList.toggle('waits', on); froze = on; }, get frozen() { return froze; }, OF,
  };
  L.title(); return L;
}
