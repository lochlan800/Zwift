// The levels on the home page: the way in, the ladder with its ten worlds, and the card of the level you have picked: what you have to do there, how strong the tenth
// rider is, and, if nobody knows it yet, how strong you are. Nobody's strength is guessed.
import { GOES, OF, WORLDS, isOpen, lineFor, passed, readLevels, saveLevels, settle, starsOf, strength } from './levels.js';
import { rivals } from './rivals.js';
import { picture } from './pictures.js';
import { opened, closed } from '../ui/backkey.js';

const STAR = 'M12 2.500l2.900 6.300 6.800.8-5 4.700 1.300 6.800L12 17.700 6 21.100l1.300-6.800-5-4.700 6.800-.8z', LOCK = 'M7 10V7.500a5 5 0 0 1 10 0V10M5.500 10h13v10.500h-13zM12 14v3', BACK = 'M15 5l-7 7 7 7', GO = 'M5 12h13M13 6l6 6-6 6', svg = (d, c = '') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
/** three stars, k of them won; hand: won without a trainer */
export const stars = (k, hand = false) => `<span class="lv-stars${hand ? ' hand' : ''}" role="img" aria-label="${k} of 3 stars">${[1, 2, 3].map((i) => svg(STAR, i <= k ? 'on' : '')).join('')}</span>`;
const best = (p, id) => { const s = starsOf(p, id); return { k: Math.max(s.legs, s.hand), hand: s.hand > s.legs }; }, clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, th = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const FEEL = [['Just starting', 100], ['Now and then', 150], ['Every week', 200], ['I train hard', 260]];

/** reg: the courses; go: the way in (an element of the home page); card: the card of a level; page: the ladder; rides(), ftp(): what is known of the rider; devices; choose(id): loads a course; changed(): something about what is missing has changed */
export function createLevels({ reg, go, card, page, rides, ftp, devices, choose, changed = () => {}, manage }) {
  const P = readLevels(), there = (id) => !!reg.get(id), legs = () => strength(rides(), ftp(), P.told); let C = null, goal = null, legsOpen = false;
  const now = () => { let n = 1; while (n < WORLDS.length && passed(P, WORLDS[n - 1].id)) n++; return n; }, total = () => WORLDS.reduce((a, w) => a + best(P, w.id).k, 0);
  // ---------------------------------------------------------------- the way in
  function door() { const n = now(), w = WORLDS[n - 1]; go.innerHTML = `<span class="lv-pic">${picture(there(w.id) ? w.id : WORLDS[0].id)}</span><span class="lv-in"><small>Made-up worlds to win</small><b>Levels</b><span>${total() ? `Level ${n}: ${w.name}` : 'Ten worlds, each one harder. Finish in the first 10 and the next one opens.'}</span></span><span class="lv-sum">${total() ? `${svg(STAR, 'on')}<b>${total()}</b> of 30` : 'New'}</span>`; }
  // ---------------------------------------------------------------- the ladder
  const row = (w, i) => {
    const n = i + 1, open = isOpen(P, n), ok = passed(P, w.id), b = best(P, w.id), here = there(w.id), state = ok ? 'won' : open && here ? 'open' : open ? 'soon' : 'shut';
    return `<li><button type="button" class="wl ${state}" data-n="${n}"><span class="lv-pic">${picture(w.id)}${open ? '' : `<span class="wl-lock">${svg(LOCK)}</span>`}</span><span class="wl-t"><small>Level ${n} · ${w.when}</small><b>${w.name}</b><span>${w.line}</span><span class="wl-f"><i>${w.km.toFixed(1)} km</i><i>${w.up} m up</i><i>${w.who}</i></span>
      <span class="wl-s">${ok ? stars(b.k, b.hand) + '<em>Ride it again</em>' : state === 'open' ? `<em class="wl-go">Ride this level ${svg(GO)}</em>` : state === 'soon' ? '<em>Open for you. It is still being built and comes by itself with an update</em>' : `<em>Opens when you pass level ${n - 1}</em>`}</span></span></button></li>`;
  };
  function ladder() { const n = now(); page.innerHTML = `<div class="st-wrap"><div class="st-head"><button type="button" class="back-btn" aria-label="Back">${svg(BACK)}</button><div><div class="kicker">Ten made-up worlds</div><h2>Levels</h2></div><div class="lv-sum big">${svg(STAR, 'on')}<b>${total()}</b> of 30</div></div><p class="wl-say">Each level is a race against ${OF - 1} riders, and they get better every time. <b>Finish in the first ${GOES} and the next world opens.</b> In the first 3 you get two stars, and if you win, three.</p><ol class="wl-list">${WORLDS.map(row).join('')}</ol></div>`; return n; }
  const close = () => { closed(close); page.classList.add('hidden'); go.focus({ preventScroll: true }); };
  function open() { const n = ladder(); page.classList.remove('hidden'); opened(close); const e = page.querySelector(`[data-n="${n}"]`); page.scrollTop = 0; if (n > 1) e.scrollIntoView({ block: 'center' }); page.querySelector('.back-btn').focus({ preventScroll: true }); }
  go.addEventListener('click', open);
  page.addEventListener('click', (e) => { if (e.target.closest('.back-btn')) { close(); return; } const b = e.target.closest('.wl'); if (!b) return; const n = +b.dataset.n, w = WORLDS[n - 1]; if (!isOpen(P, n) || !there(w.id)) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; } close(); choose(w.id); });
  page.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });

  // ---------------------------------------------------------------- the card of the level you have picked
  const byHand = () => !devices.driving, how = () => (byHand() ? 'hand' : 'legs');
  function draw() {
    if (!C) { card.classList.add('hidden'); return; } card.classList.remove('hidden'); const n = C.level, w = WORLDS[n - 1], R = rivals(n), L = legs(), hand = byHand(), d = P.done[w.id], b = d && d[how()], line = hand ? lineFor(n, 'hand') : d && d.line.legs ? d.line.legs : L ? lineFor(n, 'legs', L) : null, k = best(P, w.id);
    card.innerHTML = `<div class="lv-head"><span class="lv-pic">${picture(w.id)}</span><div class="lv-name"><small>Level ${n} · ${w.when}</small><b>${w.name}</b><span>${(C.stats.lengthM / 1000).toFixed(1)} km · ${C.stats.climbM} m up · ${OF - 1} ${w.who.toLowerCase()}</span></div>${stars(k.k, k.hand)}</div>
      <div class="lv-goal"><b>Finish in the first ${GOES} of ${OF}</b><span>and the next world opens.${line && !hand ? ` The tenth rider holds about <b>${line} watts</b>${goal ? ` and needs <b>${clock(goal)}</b>` : ''}.` : hand && goal ? ` The tenth rider needs <b>${clock(goal)}</b>.` : ''}</span></div>
      <div class="lv-steps"><span>${stars(1)}<em>first 10</em></span><span>${stars(2)}<em>first 3</em></span><span>${stars(3)}<em>you win</em></span></div>
      ${!hand && (!line || legsOpen) ? `<div class="lv-ask"><b>How strong are your legs?</b><span>Then the riders are set so that it is a fair fight. You can change it at any time.</span><div class="lv-feel">${FEEL.map(([t, v]) => `<button type="button" data-w="${v}" aria-pressed="${P.told === v}"><b>${t}</b><small>about ${v} W</small></button>`).join('')}</div><label>Or your own number: <input type="number" min="40" max="600" inputmode="numeric" placeholder="––" value="${P.told && !FEEL.some((f) => f[1] === P.told) ? P.told : ''}" aria-label="Watts you can hold for 20 minutes"> watts for 20 minutes</label></div>` : ''}
      <p class="lv-how">${hand ? `<b>No trainer?</b> Hold the PUSH button (or the space bar) and your rider pushes until the breath runs out. <button type="button" class="hs-link" data-do="pair">Connect a trainer</button> to ride with your own legs.` : line ? `You ride with your own legs. <button type="button" class="hs-link" data-do="legs">${legsOpen ? 'Keep it as it is' : 'Too easy or too hard?'}</button>` : ''}</p>
      <div class="lv-boss"><i style="background:linear-gradient(115deg, #${R.boss.dress.a.toString(16).padStart(6, '0')} 56%, #${R.boss.dress.b.toString(16).padStart(6, '0')} 57%)"></i><span><b>${R.boss.name}</b>, ${R.title}, is the one to beat.</span></div>${b ? `<p class="lv-best">Your best: <b>${th(b.place)}</b> in <b>${clock(b.time)}</b></p>` : ''}<svg class="rc-profile" aria-label="Elevation profile"></svg>`;
    drawn && drawn(card.querySelector('.rc-profile'));
  }
  let drawn = null;
  const tell = (v) => { if (!(v >= 40 && v <= 600)) return; P.told = Math.round(v); legsOpen = false; if (C && P.done[C.id]) delete P.done[C.id].line.legs; saveLevels(P); goal = null; api.sized(); draw(); changed(); };
  card.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.w) tell(+b.dataset.w); else if (b.dataset.do === 'pair') manage(); else if (b.dataset.do === 'legs') { legsOpen = !legsOpen; draw(); } });
  card.addEventListener('change', (e) => { if (e.target.matches('input')) tell(e.target.valueAsNumber); }); card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.stopPropagation(); e.target.blur(); } });
  let was = null; devices.onChange(() => { if (!C || was === how()) return; was = how(); goal = null; api.sized(); draw(); changed(); });

  const api = {
    progress: P, open, close, get isOpen() { return !page.classList.contains('hidden'); }, get hand() { return byHand(); },
    /** c: the level that is picked, or null */
    show(c) { C = c; was = how(); draw(); door(); }, refresh() { door(); draw(); }, sized: () => {},
    /** once the road is there: draw(svg) paints its height into the card, size(watts) -> how long the tenth takes */
    road(paint, size) { drawn = paint; api.sized = () => { if (!C) return; const n = C.level, L = legs(), d = P.done[C.id], line = byHand() ? lineFor(n, 'hand') : d && d.line.legs ? d.line.legs : L ? lineFor(n, 'legs', L) : null; goal = line ? size(line) : null; }; api.sized(); draw(); },
    /** what has to be said before one can ride: 'legs' or null */
    get missing() { return C && !byHand() && !(P.done[C.id] && P.done[C.id].line.legs) && !legs() ? 'legs' : null; },
    ask() { draw(); const e = card.querySelector('.lv-ask'); if (!e) return; e.scrollIntoView({ behavior: 'smooth', block: 'center' }); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); },
    /** the watts of the tenth rider for the ride that begins now. They stay the same from then on */
    line() { const w = settle(P, C.level, how(), legs()); saveLevels(P); return w; }, save: () => saveLevels(P),
  };
  door(); return api;
}
