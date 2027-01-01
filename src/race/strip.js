// What a level puts on the screen while you race: your place and the twenty as dots (the first ten go through), the card of whatever is going on just now, the lights
// at the start, the button for riding without a trainer, what the others call out, and the titles of the little film before the start. It only shows; level.js decides.
import * as THREE from 'three';
import { kitMark, ordinal } from '../ui/placing.js';
import { GOES, OF } from './levels.js';
import './race.css';

const svg = (d, more = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${more}><path d="${d}"/></svg>`, hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
export const SIGN = {
  wake: 'M12 12c0-3 1.400-5.500 0-8.500C10.600 6.500 12 9 12 12zm0 0c2.400-1.800 5.200-1.700 7.200-4-3.300-.5-6 1-7.200 4zm0 0c.8 2.900 3.200 4.400 4.100 7.300 1.300-3-.6-6-4.100-7.300zm0 0c-3.500 1.300-5.400 4.300-4.100 7.300.9-2.900 3.300-4.400 4.100-7.300zm0 0c-1.200-3-3.900-4.500-7.200-4 2 2.300 4.800 2.200 7.200 4z',
  crane: 'M3 7l7 5.500L21 4l-5.500 10L21 17l-8 1.500L9 21l-.5-5L3 7zm7 5.500L8.500 16m7-2L13 18.500', butterfly: 'M12 6.500v12M12 9c-1.500-4-5-6-9-5.500.2 4.500 2.500 7.500 6 8.300C6 12.500 4.800 15 6 18c1 2.300 4.500 1.500 6-2.500M12 9c1.500-4 5-6 9-5.500-.2 4.500-2.500 7.500-6 8.300 3 .700 4.200 3.200 3 6.200-1 2.300-4.500 1.500-6-2.500', sprint: 'M13 2L5 14h6l-1 8 9-13h-6.500z', climb: 'M3 19L10 6l4 7 2.500-4L21 19z', view: 'M2 12c2.500-4.500 6-6.500 10-6.500S19.500 7.500 22 12c-2.500 4.500-6 6.500-10 6.500S4.500 16.500 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  steady: 'M1.500 8c3.500-1.500 7 .300 9 4 .3-.8.800-1.300 1.500-1.300s1.200.500 1.500 1.300c2-3.700 5.500-5.500 9-4-3.300.500-5.700 2.600-7 6L18 20l-6-3.500L6 20l2.500-6C7.200 10.600 4.800 8.500 1.500 8z',
  balloon: 'M12 2.500c4.300 0 7 3 7 6.600 0 3.300-3 5.900-5 8h-4c-2-2.100-5-4.700-5-8C5 5.500 7.700 2.500 12 2.500zM12 2.500c-2.300 2-3 4.300-3 6.600 0 3 .9 5.500 1.600 8M12 2.500c2.300 2 3 4.300 3 6.600 0 3-.9 5.500-1.600 8M10 19.200h4V22h-4z',
  rest: 'M9 3h6M10 3v3.500C8 8 7.500 9 7.500 11v8A2 2 0 0 0 9.500 21h5a2 2 0 0 0 2-2v-8c0-2-.5-3-2.500-4.500V3M7.500 13.500h9', last: 'M5 21V4h13l-3.500 4L18 12H5', final: 'M5 21V4h13l-3.500 4L18 12H5', tick: 'M5 12.800 9.800 17.500 19.500 7', miss: 'M6 6l12 12M18 6L6 18', crown: 'M3 8l4.500 4L12 5l4.500 7L21 8l-2 11H5z',
};
const el = (cls, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const RING = 2 * Math.PI * 44;

/** chase: what flies on in front of you here (its sign) */
export function createScreen({ root, chase = 'crane' }) {
  const top = el('race hidden', `<div class="rs"><div class="rs-place"><b>–</b><sup></sup><span>of ${OF}</span></div><div class="rs-mid"><div class="rs-dots" aria-hidden="true"></div><div class="rs-say"></div></div></div>
    <div class="mo hidden" role="status"><div class="mo-i"></div><div class="mo-t"><b></b><span></span></div><div class="mo-n"><b></b><em></em></div><div class="mo-bar"><i class="mo-fill"></i><i class="mo-it"></i><i class="mo-me"></i></div></div>`);
  const count = el('cd hidden'), push = el('push hidden', `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="air" cx="50" cy="50" r="44"/></svg><b>PUSH</b><span></span>`, 'button'), bub = el('bub hidden'), film = el('film hidden', '<div class="fi-k"></div><div class="fi-n"></div><div class="fi-t"></div>'), skip = el('fi-skip hidden', 'Skip', 'button'), ready = el('rdy hidden', '<b></b><span></span>'), mark = el('cr-mark hidden', svg(SIGN[chase]) + '<b></b>'), speed = el('wind hidden', svg('M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.500 2.500 0 1 1-2.500 2.500') + '<span></span>');
  push.type = skip.type = 'button'; push.setAttribute('aria-label', 'Hold to push'); root.append(mark, top, count, push, bub, film, skip, ready, speed);
  const q = (s) => top.querySelector(s), box = q('.rs'), dots = q('.rs-dots'), say = q('.rs-say'), P = { b: q('.rs-place b'), s: q('.rs-place sup') }, M = { box: q('.mo'), i: q('.mo-i'), b: q('.mo-t b'), span: q('.mo-t span'), n: q('.mo-n'), nb: q('.mo-n b'), ne: q('.mo-n em'), bar: q('.mo-bar'), fill: q('.mo-fill'), it: q('.mo-it'), me: q('.mo-me') }, air = push.querySelector('.air'), had = new Map(); air.style.strokeDasharray = RING;
  const put = (e, v) => { if (had.get(e) !== v) { had.set(e, v); e.textContent = v; } }, html = (e, v) => { if (had.get(e) !== v) { had.set(e, v); e.innerHTML = v; } }, on = (e, v) => e.classList.toggle('hidden', !v), css = (e, k, v) => { const id = `${k}`; let m = had.get(e.style); if (!m) had.set(e.style, m = {}); if (m[id] !== v) { m[id] = v; e.style.setProperty(k, v); } };
  let marks = [], wide = 0, place = 0, acc = 1, hold = 0, holdT = 0, showing = null, talk = null, last = [];
  const measure = () => { wide = dots.clientWidth; last = []; }; addEventListener('resize', measure);
  const v = new THREE.Vector3(), S = {
    top, push, skip, film, count, get moment() { return showing; },
    /** who takes part: a dot for each of them, and one for you */
    riders(list) { dots.textContent = ''; marks = list.map((r) => { const e = el(r.who.boss ? 'boss' : '', r.who.boss ? svg(SIGN.crown) : '', 'i'); e.style.background = kitMark(r.who); dots.append(e); return { r, e }; }); const e = el('you', '', 'i'); dots.append(e); marks.push({ r: null, e }); last = []; },
    show(v) { on(top, v); if (v) { place = 0; acc = 1; had.clear(); requestAnimationFrame(measure); } else { S.card(null); S.hand(null); S.say(null); S.lights(null); S.ready(null); S.help(0); } },
    /** once a picture. race: race.js; gaps: { to: seconds to the tenth, back: seconds to the eleventh, win: to the first } */
    place(dt, race, gaps) {
      acc += dt; if (acc < 0.3) return; acc = 0; if (!wide) measure(); const n = race.place, ok = n <= GOES;
      if (n !== place) { put(P.b, String(n)); put(P.s, ordinal(n).replace(/\d+/, '')); if (place && race.racing) { box.classList.remove('up', 'down'); void box.offsetWidth; box.classList.add(n < place ? 'up' : 'down'); } place = n; }
      box.classList.toggle('in', ok);
      const all = marks.map((m) => ({ m, d: m.r ? m.r.d : race.field.dist })).sort((a, b) => b.d - a.d || (a.m.r ? 1 : -1)); all.forEach((x, k) => { if (last[k] !== x.m) x.m.e.style.transform = `translateX(${((k + 0.5) * wide / OF).toFixed(1)}px)`; }); last = all.map((x) => x.m);
      const f = (s) => { const a = Math.abs(s); return a < 9.95 ? a.toFixed(1) : String(Math.round(a)); };
      html(say, !race.racing ? `<b>The first ${GOES} go through</b>` : n === 1 ? `<b>You are leading!</b> ${f(gaps.back1)} s in front` : ok ? `<b>You go through</b> · ${n <= 3 ? `${f(gaps.win)} s to the front` : `${f(gaps.back)} s in front of 11th`}` : `<b>${f(gaps.to)} s to 10th place</b> · the first ${GOES} go through`);
    },
    /** the card of a moment: { kind, title, text, n, unit, good, fill (0..1), me (0..1), it (0..1), ends: 'won' | 'lost', secs } or null */
    card(c) { showing = c; if (!c) { on(M.box, false); hold = 0; return; } on(M.box, true); M.box.dataset.kind = c.kind; M.box.dataset.ends = c.ends || ''; html(M.i, svg(c.ends === 'won' ? SIGN.tick : c.ends === 'lost' ? SIGN.miss : SIGN[c.kind === 'crane' ? chase : c.sign || c.kind] || SIGN.view)); put(M.b, c.title); html(M.span, c.text || ''); S.tell(c); hold = c.secs || 0; holdT = 0; M.box.classList.remove('pops'); void M.box.offsetWidth; M.box.classList.add('pops'); },
    /** the same card with new numbers */
    tell(c) { on(M.n, c.n != null); if (c.n != null) { put(M.nb, String(c.n)); put(M.ne, c.unit || ''); M.n.classList.toggle('good', !!c.good); } on(M.bar, c.fill != null); if (c.fill != null) { const w = (x) => `${(100 * Math.max(0, Math.min(1, x))).toFixed(1)}%`; css(M.fill, 'width', w(c.fill)); on(M.me, c.me != null); on(M.it, c.it != null); if (c.me != null) css(M.me, 'left', w(c.me)); if (c.it != null) css(M.it, 'left', w(c.it)); } if (c.text != null) html(M.span, c.text); },
    step(dt) { if (hold > 0 && (holdT += dt) > hold) { const was = showing; S.card(null); return was; } return null; },
    /** the lights: 3, 2, 1, 0 (go), null */
    lights(n) { if (n == null) { on(count, false); return; } count.textContent = n ? String(n) : 'GO!'; count.classList.toggle('go', !n); on(count, true); count.classList.remove('run'); void count.offsetWidth; count.classList.add('run'); },
    ready(a, b) { on(ready, !!a); if (a) { ready.firstChild.textContent = a; ready.lastChild.textContent = b || ''; } },
    /** the button: p = push.js, or null (somebody rides with their own legs) */
    hand(p, keys) { on(push, !!p); document.documentElement.classList.toggle('hand', !!p); if (!p) return; css(air, 'stroke-dashoffset', (RING * (1 - p.air)).toFixed(1)); push.classList.toggle('on', p.pushing); push.classList.toggle('spent', p.spent); put(push.children[1], p.spent ? 'REST' : 'PUSH'); put(push.children[2], p.spent ? 'catch your breath' : p.pushing ? '' : keys ? 'hold space' : 'hold'); },
    /** something helps you: 1 somebody's slipstream, 2 a tail wind, 0 nothing */
    help(k) { const w = k === 2 ? 'Tail wind' : k === 1 ? 'Slipstream' : ''; if (had.get(speed) === w) return; had.set(speed, w); on(speed, !!w); if (w) { speed.lastChild.textContent = w; speed.classList.toggle('strong', k === 2); } },
    /** somebody calls something: view (fieldview.js) is the rider; null: quiet */
    say(view, text, secs = 3.2) { talk = view ? { view, t: secs, look: 0, room: 0 } : null; on(bub, false); if (view) bub.textContent = text; },
    talk(dt, camera) { if (!talk) return; talk.t -= dt; const r = talk.view; if (talk.t <= 0 || !r.on) { talk = null; on(bub, false); return; } v.set(r.x, r.y + 2.05 * r.r.who.size, r.z).project(camera); const ok = v.z < 1 && Math.abs(v.x) < 0.9 && v.y < 0.8 && v.y > -0.6; on(bub, ok); if (ok && (talk.look -= dt) <= 0) { talk.look = 0.4; const b = top.getBoundingClientRect(); talk.room = b.bottom + 10 + bub.offsetHeight + 8; } if (ok) bub.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${Math.max(talk.room, (0.5 - v.y * 0.5) * innerHeight - 20).toFixed(1)}px, 0) translate(-50%, -100%)`; },
    get talking() { return !!talk; },
    /** what you are to catch, marked on the screen: a little sign with the metres above it. p: where it is, or null; size: how big. -> the place on the screen that the riders' names keep away from */
    mark(camera, p, size, gap) { if (!p) { on(mark, false); return null; } v.set(p.x, p.y, p.z).project(camera); const ok = v.z < 1 && Math.abs(v.x) < 0.97 && v.y < 0.97 && v.y > -0.9; on(mark, ok); if (!ok) return null; const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight, k = camera.projectionMatrix.elements[5] * innerHeight * 0.5 / Math.max(1, Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z)), half = 1.1 * size * k; put(mark.lastChild, `${Math.max(1, Math.round(gap))} m`); const beside = x + half * 0.8 + 72 < innerWidth; mark.style.transform = beside ? `translate3d(${(x + half * 0.8 + 6).toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(0, -50%)` : `translate3d(${Math.min(innerWidth - 36, x).toFixed(1)}px, ${(y + half * 0.5 + 10).toFixed(1)}px, 0) translate(-50%, 0)`; return { x, y, rx: half + 62, ry: half * 0.7 + 34 }; },
    /** a title of the film: [small, big, under it], or null */
    titles(t) { on(film, !!t); if (t) { [...film.children].forEach((e, i) => { e.innerHTML = t[i] || ''; }); film.classList.remove('pops'); void film.offsetWidth; film.classList.add('pops'); } },
  };
  return S;
}
export { hex };
