// The levels on the home page: the way in, the ladder with its ten worlds, and the card of the level you have picked: what you have to do there, how strong the tenth
// rider is, and, if nobody knows it yet, how strong you are. Nobody's strength is guessed. Without a trainer your rider pedals on their own: every world that is finished
// can be looked at like that, but there are no stars for it.
import { GOES, OF, SOMEBODY, WORLDS, isOpen, lineFor, passed, readLevels, saveLevels, settle, starsOf, strength } from './levels.js';
import { rivals } from './rivals.js';
import { picture } from './pictures.js';
import { opened, closed } from '../ui/backkey.js';

const STAR = 'M12 2.500l2.900 6.300 6.800.8-5 4.700 1.300 6.800L12 17.700 6 21.100l1.300-6.800-5-4.700 6.800-.8z', LOCK = 'M7 10V7.500a5 5 0 0 1 10 0V10M5.500 10h13v10.500h-13zM12 14v3', BACK = 'M15 5l-7 7 7 7', GO = 'M5 12h13M13 6l6 6-6 6', svg = (d, c = '') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
/** three stars, k of them won; hand: won with the button there used to be */
export const stars = (k, hand = false) => `<span class="lv-stars${hand ? ' hand' : ''}" role="img" aria-label="${k} of 3 stars">${[1, 2, 3].map((i) => svg(STAR, i <= k ? 'on' : '')).join('')}</span>`;
const best = (p, id) => { const s = starsOf(p, id); return { k: Math.max(s.legs, s.hand), hand: s.hand > s.legs }; }, clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, th = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const FEEL = [['Just starting', 100], ['Now and then', 150], ['Every week', 200], ['I train hard', 260]];

/** there(id): whether a world is finished; go: the way in (an element of the home page); card: the card of a level; page: the ladder; rides(), ftp(): what is known of the rider; devices; choose(id): loads a course; changed(): something about what is missing has changed */
export function createLevels({ there, go, card, page, rides, ftp, devices, choose, changed = () => {}, manage }) {
  const P = readLevels(), alone = () => !devices.driving, legs = () => strength(rides(), ftp(), P.told); let C = null, goal = null, legsOpen = false;
  const now = () => { let n = 1; while (n < WORLDS.length && passed(P, WORLDS[n - 1].id)) n++; return n; }, total = () => WORLDS.reduce((a, w) => a + best(P, w.id).k, 0);
  // ---------------------------------------------------------------- the way in
  function door() { const n = now(), w = WORLDS[n - 1]; go.innerHTML = `<span class="lv-pic">${picture(there(w.id) ? w.id : WORLDS[0].id)}</span><span class="lv-in"><small>Made-up worlds to win</small><b>Levels</b><span>${total() ? `Level ${n}: ${w.name}` : 'Ten worlds, each one harder. Finish in the first 10 and the next one opens.'}</span></span><span class="lv-sum">${total() ? `${svg(STAR, 'on')}<b>${total()}</b> of 30` : 'New'}</span>`; }
  // ---------------------------------------------------------------- the ladder
  const row = (w, i) => {
    const n = i + 1, open = isOpen(P, n), ok = passed(P, w.id), b = best(P, w.id), here = there(w.id), look = here && alone(), state = ok ? 'won' : open && here ? 'open' : open ? 'soon' : look ? 'look' : 'shut', on = (t) => `<em class="wl-go">${t} ${svg(GO)}</em>`;
    return `<li><button type="button" class="wl ${state}" data-n="${n}"><span class="lv-pic">${picture(w.id)}${open || look ? '' : `<span class="wl-lock">${svg(LOCK)}</span>`}</span><span class="wl-t"><small>Level ${n} · ${w.when}</small><b>${w.name}</b><span>${w.line}</span><span class="wl-f"><i>${w.km.toFixed(1)} km</i><i>${w.up} m up</i><i>${w.who}</i></span>
      <span class="wl-s">${ok ? stars(b.k, b.hand) + '<em>Ride it again</em>' : state === 'open' ? on('Ride this level') : state === 'look' ? on('Look round') : state === 'soon' ? '<em>Open for you. It is still being built and comes by itself with an update</em>' : `<em>${here ? '' : 'Still being built. '}Opens when you pass level ${n - 1}</em>`}</span></span></button></li>`;
  };
  function ladder() { const n = now(); page.innerHTML = `<div class="st-wrap"><div class="st-head"><button type="button" class="back-btn" aria-label="Back">${svg(BACK)}</button><div><div class="kicker">Ten made-up worlds</div><h2>Levels</h2></div><div class="lv-sum big">${svg(STAR, 'on')}<b>${total()}</b> of 30</div></div><p class="wl-say">Each level is a race against ${OF - 1} riders, and they get better every time. <b>Finish in the first ${GOES} and the next world opens.</b> In the first 3 you get two stars, and if you win, three.${alone() ? ' For that you need a trainer. Without one your rider pedals on their own, and you can look round every world that is finished.' : ''}</p><ol class="wl-list">${WORLDS.map(row).join('')}</ol></div>`; return n; }
  const close = () => { closed(close); page.classList.add('hidden'); go.focus({ preventScroll: true }); };
  function open() { const n = ladder(); page.classList.remove('hidden'); opened(close); const e = page.querySelector(`[data-n="${n}"]`); page.scrollTop = 0; if (n > 1) e.scrollIntoView({ block: 'center' }); page.querySelector('.back-btn').focus({ preventScroll: true }); }
  go.addEventListener('click', open);
  page.addEventListener('click', (e) => { if (e.target.closest('.back-btn')) { close(); return; } const b = e.target.closest('.wl'); if (!b) return; const n = +b.dataset.n, w = WORLDS[n - 1]; if (!there(w.id) || (!isOpen(P, n) && !alone())) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; } close(); choose(w.id); });
  page.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });

  // ---------------------------------------------------------------- the card of the level you have picked
  // the watts of the tenth: settled, or what they would be. null: nobody has said yet how strong they are
  const known = () => { const d = P.done[C.id], L = legs(); return d && d.line.legs ? d.line.legs : L ? lineFor(C.level, L) : null; }, locked = () => !alone() && !isOpen(P, C.level);
  function draw() {
    if (!C) { card.classList.add('hidden'); return; } card.classList.remove('hidden'); const n = C.level, w = WORLDS[n - 1], up = WORLDS[n], R = rivals(n), self = alone(), shut = locked(), d = P.done[w.id], b = d && (d.legs || d.hand), line = known(), k = best(P, w.id);
    card.innerHTML = `<div class="lv-head"><span class="lv-pic">${picture(w.id)}</span><div class="lv-name"><small>Level ${n} · ${w.when}</small><b>${w.name}</b><span>${(C.stats.lengthM / 1000).toFixed(1)} km · ${C.stats.climbM} m up · ${OF - 1} ${w.who.toLowerCase()}</span></div>${stars(k.k, k.hand)}</div>
      <div class="lv-goal"><b>${shut ? `Pass level ${n - 1} first` : `Finish in the first ${GOES} of ${OF}`}</b><span>${shut ? `Then this world opens for you: finish in the first ${GOES} of ${OF} in <b>${WORLDS[n - 2].name}</b>.` : `and ${up ? `<b>level ${n + 1}, ${up.name}</b>, opens` : '<b>you have won all ten worlds</b>'}.${line ? ` The tenth rider holds about <b>${line} watts</b>${goal ? ` and needs <b>${clock(goal)}</b>` : ''}.` : ''}`}</span></div>
      <div class="lv-steps"><span>${stars(1)}<em>first 10</em></span><span>${stars(2)}<em>first 3</em></span><span>${stars(3)}<em>you win</em></span></div>
      ${!self && !shut && (!line || legsOpen) ? `<div class="lv-ask"><b>How strong are your legs?</b><span>Then the riders are set so that it is a fair fight. You can change it at any time.</span><div class="lv-feel">${FEEL.map(([t, v]) => `<button type="button" data-w="${v}" aria-pressed="${P.told === v}"><b>${t}</b><small>about ${v} W</small></button>`).join('')}</div><label>Or your own number: <input type="number" min="40" max="600" inputmode="numeric" placeholder="––" value="${P.told && !FEEL.some((f) => f[1] === P.told) ? P.told : ''}" aria-label="Watts you can hold for 20 minutes"> watts for 20 minutes</label></div>` : ''}
      <p class="lv-how">${self ? '<b>No trainer connected.</b> Your rider pedals on their own, and you can look round. <button type="button" class="hs-link" data-do="pair">Connect a trainer</button> to race for stars.' : line && !shut ? `You ride with your own legs. <button type="button" class="hs-link" data-do="legs">${legsOpen ? 'Keep it as it is' : 'Too easy or too hard?'}</button>` : ''}</p>
      <div class="lv-boss"><i style="background:linear-gradient(115deg, #${R.boss.dress.a.toString(16).padStart(6, '0')} 56%, #${R.boss.dress.b.toString(16).padStart(6, '0')} 57%)"></i><span><b>${R.boss.name}</b>, ${R.title}, is the one to beat.</span></div>${b ? `<p class="lv-best">Your best: <b>${th(b.place)}</b> in <b>${clock(b.time)}</b></p>` : ''}<svg class="rc-profile" aria-label="Elevation profile"></svg>`;
    drawn && drawn(card.querySelector('.rc-profile'));
  }
  let drawn = null;
  const tell = (v) => { if (!(v >= 40 && v <= 600)) return; P.told = Math.round(v); legsOpen = false; if (C && P.done[C.id]) delete P.done[C.id].line.legs; saveLevels(P); goal = null; api.sized(); draw(); changed(); };
  card.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.w) tell(+b.dataset.w); else if (b.dataset.do === 'pair') manage(); else if (b.dataset.do === 'legs') { legsOpen = !legsOpen; draw(); } });
  card.addEventListener('change', (e) => { if (e.target.matches('input')) tell(e.target.valueAsNumber); }); card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.stopPropagation(); e.target.blur(); } });
  let was = alone(); devices.onChange(() => { if (was === alone()) return; was = alone(); if (api.isOpen) ladder(); if (!C) return; goal = null; api.sized(); draw(); changed(); });

  const api = {
    progress: P, open, close, get isOpen() { return !page.classList.contains('hidden'); },
    /** c: the level that is picked, or null */
    show(c) { C = c; draw(); door(); }, refresh() { door(); draw(); }, sized: () => {},
    /** once the road is there: draw(svg) paints its height into the card, size(watts) -> how long the tenth takes */
    road(paint, size) { drawn = paint; api.sized = () => { if (!C) return; const line = known(); goal = line ? size(line) : null; }; api.sized(); draw(); },
    /** what stands in the way: 'level' (the one before has to be passed first), 'legs' (nobody knows how strong they are), or null */
    get missing() { return !C ? null : locked() ? 'level' : !alone() && !known() ? 'legs' : null; },
    ask() { if (locked()) { open(); return; } draw(); const e = card.querySelector('.lv-ask'); if (!e) return; e.scrollIntoView({ behavior: 'smooth', block: 'center' }); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); },
    /** the watts of the tenth rider for the ride that begins now. With a trainer they stay the same from then on */
    line() { if (alone()) return known() || lineFor(C.level, SOMEBODY); const w = settle(P, C.level, legs()); saveLevels(P); return w; }, get known() { return !!known(); }, save: () => saveLevels(P),
  };
  door(); return api;
}
