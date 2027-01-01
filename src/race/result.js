// The card after a race: whether you have passed, your stars, what you did on the way, what is open now, and what was missing if it was not enough. Said in
// watts and seconds, so that the next try has an aim.
import { GOES, OF, WORLDS } from './levels.js';
import { soloTime } from './race.js';
import { stars } from './card.js';
import { picture } from './pictures.js';
import { ordinal } from '../ui/placing.js';

const clock = (t) => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, TICK = 'M5 12.800 9.800 17.500 19.500 7', DOT = 'M8 12h8';
/** how many watts more it takes to be `by` seconds quicker than `time`, for somebody like you on this road */
export function wattsMore(lane, body, time, by) {
  const at = (t) => { let a = 30, b = 900; for (let i = 0; i < 13; i++) { const m = (a + b) / 2; if (soloTime(lane, body, m) > t) a = m; else b = m; } return (a + b) / 2; }; return Math.max(1, Math.ceil(at(time - by - 0.3) - at(time)));
}
const WORDS = (p) => (p === 1 ? 'You won!' : p <= 3 ? 'On the podium!' : p <= GOES ? 'You passed!' : p <= GOES + 2 ? 'So close!' : 'Not this time');
export function createResult(el, { again, see, home, next, pair }) {
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; ({ again, see, home, next, pair })[b.dataset.do]?.(); });
  return {
    get open() { return !el.classList.contains('hidden'); }, hide() { el.classList.add('hidden'); },
    /** r: what race.js says at the end, with everything level.js adds; rec: levels.js record(), or null if this ride was not a race for stars (r.counts); n: the level; lane, body: for what was missing; watts: your average; ready(id): whether a world is there to be ridden */
    show(r, { rec, n, lane, body, watts, ready }) {
      const w = WORLDS[n - 1], up = WORLDS[n], ok = r.passed, T = r.order, tenth = T[GOES - 1], third = T[2], first = T[0], more = (t) => wattsMore(lane, body, r.time, t), did = []; let say = '';
      const aim = (k, t) => { const d = Math.max(0.1, r.time - t); return `${k} was <b>${d.toFixed(1)} seconds</b> in front of you. About <b>${more(d)} watts</b> more and it is yours.`; };
      if (!rec) say = r.self ? 'Your rider pedalled on their own, so there are no stars for this one. Connect a trainer, and it is your race.' : 'The trainer was not there all the way, so there are no stars for this one. Ride it again from the start.'; else if (!ok) say = aim('10th place', tenth.time); else if (r.place > 3) say = `For two stars: ${aim('3rd place', third.time)}`; else if (r.place > 1) say = `For three stars: ${aim(`${first.who.name}`, first.time)}`; else say = `Nobody was faster. ${T[1].time - r.time > 0 ? `You were <b>${(T[1].time - r.time).toFixed(1)} seconds</b> in front of ${T[1].who.name}.` : ''}`;
      if (r.wakes) did.push([r.woke === r.wakes, r.woke === r.wakes ? r.words.all : `You woke ${r.woke} of ${r.wakes} ${r.words.part}`]); if (r.cranes) did.push([r.caught > 0, `${r.words.catch}: ${r.caught} of ${r.cranes}`]); for (const c of r.company || []) did.push([c.done, c.done ? `All the ${c.name} ${c.swim ? 'swam' : 'flew'} with you` : `${c.name[0].toUpperCase()}${c.name.slice(1)} that came along: ${c.n} of ${c.of}`]); for (const s of r.stretches) did.push([s.place <= 3, `${s.name}: ${s.time < 60 ? `${s.time.toFixed(1)} s` : clock(s.time)}, ${ordinal(s.place)} of ${s.of}`]);
      const best = !rec ? '' : rec.better && rec.before ? 'Your best so far' : rec.before ? `Your best: ${ordinal(rec.before.place)} in ${clock(rec.before.time)}` : '';
      el.innerHTML = `<div class="dn ${ok && rec ? 'ok' : 'no'}"><div class="dn-k">Level ${n}${rec ? ` · ${w.name}` : ''}</div><h2>${rec ? WORDS(r.place) : w.name}</h2>${rec ? `<div class="dn-st">${stars(r.stars)}</div>` : ''}
        <div class="dn-n"><div><b>${ordinal(r.place)}</b><span>of ${OF}</span></div><div><b>${clock(r.time)}</b><span>your time</span></div><div><b>${Math.round(watts)}</b><span>watts on average</span></div></div>
        <p class="dn-say">${say}</p>${best ? `<p class="dn-best">${best}</p>` : ''}<ul class="dn-did">${did.map(([y, t]) => `<li class="${y ? 'y' : ''}">${svg(y ? TICK : DOT)}${t}</li>`).join('')}</ul>
        ${rec && rec.opened ? `<div class="dn-up"><span class="lv-pic">${picture(up.id)}</span><span><small>Now open: level ${n + 1}</small><b>${up.name}</b><em>${ready(up.id) ? up.line : 'It is still being built and comes by itself with an update.'}</em></span></div>` : ''}
        <div class="dn-b">${!rec && r.self ? '<button type="button" class="ride-btn" data-do="pair"><span>Connect a trainer</span></button><button type="button" class="ghost-btn" data-do="again">Ride it again</button>' : rec && ok && up && ready(up.id) ? '<button type="button" class="ride-btn" data-do="next"><span>Next level</span></button><button type="button" class="ghost-btn" data-do="again">Ride it again</button>' : `<button type="button" class="ride-btn" data-do="again"><span>${ok || !rec ? 'Ride it again' : 'Try again'}</span></button>`}<button type="button" class="ghost-btn" data-do="see">See the whole ride</button><button type="button" class="ghost-btn" data-do="home">Home</button></div></div>`;
      el.classList.remove('hidden'); el.querySelector('.ride-btn').focus({ preventScroll: true });
    },
  };
}
