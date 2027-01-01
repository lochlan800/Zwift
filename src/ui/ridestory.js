// The ride in plain words (ui/report.js): short sentences anyone understands, made from the ride's own numbers. Every part of the page
// opens with one of them, so that the answer comes first and the graph after it. The text is html: numbers in <b>, names made safe.
import { bands, best, legsOf, measured, moments, passes, streetOf } from '../ride/sums.js';
import { counted, share } from '../made/aim.js';

const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), b = (s) => `<b>${s}</b>`, n0 = (v) => Math.round(v).toLocaleString();
export const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const some = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** a length of time in words: 45 seconds, 17 minutes 43 seconds, 1 hour 12 minutes */
export function spell(s) { s = Math.round(s); if (s < 60) return some(s, 'second'); if (s >= 3600) { const m = Math.round(s / 60); return some(Math.floor(m / 60), 'hour') + (m % 60 ? ` ${some(m % 60, 'minute')}` : ''); } return some(Math.floor(s / 60), 'minute') + (s % 60 ? ` ${some(s % 60, 'second')}` : ''); }
const gap = (s) => (s < 0.95 ? 'less than a second' : spell(s)), rough = (s) => (s < 600 ? spell(s) : spell(Math.round(s / 60) * 60));
/** a height, beside something everyone round here knows: the mast on Emley Moor is 330 m high, Big Ben 96 m, a floor of a house 3 m */
export function tall(m) {
  if (m < 5) return ''; if (m < 60) return `about ${Math.round(m / 3)} floors of stairs`; const [name, h] = m >= 240 ? ['the Emley Moor mast (330 m)', 330] : ['Big Ben (96 m)', 96], r = m / h;
  return r >= 0.95 && r <= 1.05 ? `about as high as ${name}` : r < 0.95 ? (r > 0.8 ? `nearly as high as ${name}` : r > 0.65 ? `three quarters of the way up ${name}` : `about halfway up ${name}`) : `${r.toFixed(1)} times as high as ${name}`;
}
const at = (T, t) => { const s = streetOf(T, t); return s ? ` on ${b(safe(s))}` : ''; };
/** the narrowest run of bands that holds most (60 %) of the time, or null */
export function mostly(T, of, by) {
  const { list } = bands(T, of, by), all = list.reduce((s, q) => s + q.secs, 0); if (all < 60) return null; let win = null;
  for (let i = 0; i < list.length; i++) { let s = 0; for (let j = i; j < list.length; j++) { s += list[j].secs; if (s >= all * 0.6) { const w = j - i; if (!win || w < win.w || (w === win.w && s > win.s)) win = { w, s, from: list[i].from, to: list[j].to }; break; } } }
  return win;
}

/**
 * R: the saved ride; T: its record (or null); laps: lapsOf(T); old: the rides before it, newest first; kcal, bars: as text; where: the course's name; place: where you came, in words (leaders.js)
 * gives [{ k: icon, html }], the most telling first
 */
export function story({ R, T, laps = [], old = [], kcal, bars, where, place = '' }) {
  const out = [], put = (k, html) => out.push({ k, html }), here = old.filter((r) => r.course === R.course), done = laps.filter((l) => l.done), real = T && measured(T) >= 60;
  put('dist', `You rode ${b(`${(R.dist / 1000).toFixed(R.dist < 10000 ? 2 : 1)} km`)} in ${b(rough(R.time))}, at ${b(`${(R.time ? R.dist / R.time * 3.6 : 0).toFixed(1)} km/h`)} on average.`);
  if (place) put('podium', place); if (R.aim && counted(R.aim) >= 30) put('heart', aimWords(R.aim));
  if (T && T.turns && T.turns.some((q) => q[1] > 0)) { const n = T.turns.filter((q) => q[1] > 0); put('laps', `You turned round ${n.length === 1 ? 'once' : n.length === 2 ? 'twice' : `${n.length} times`}, ${n.length === 1 ? 'after' : 'the first time after'} ${b(`${(n[0][1] / 1000).toFixed(1)} km`)}, and rode ${n.length === 1 ? 'on the other way' : 'back and forth'}.`); }
  else if (T && T.turns && T.turns.length) put('laps', 'You rode this course the other way round.');
  if (R.bestLap) {
    const rec = here.filter((r) => r.layout === R.layout && r.bestLap).reduce((m, r) => Math.min(m, r.bestLap), Infinity), than = rec === Infinity ? '' : R.bestLap < rec - 0.05 ? ` That is your best ${T && !T.closed ? 'time' : 'lap'} here ever, ${gap(rec - R.bestLap)} quicker than before.` : ` Your best here is ${b(clock(rec))}.`;
    if (done.length > 1) { const q = done.reduce((m, l) => (l.time < m.time ? l : m)), s = done.reduce((m, l) => (l.time > m.time ? l : m)); put('laps', (s.time - q.time < 1 ? `Your laps were all the same: ${b(clock(q.time))}.` : `Lap ${q.no} was your fastest: ${b(clock(q.time))}, ${b(gap(s.time - q.time))} quicker than lap ${s.no}.`) + than); }
    else put('laps', `${R.laps > 1 ? 'Your fastest lap took' : T && !T.closed ? 'From start to finish it took you' : 'You finished a full lap in'} ${b(clock(R.bestLap))}.${than}`);
  }
  else if (R.bestBack) { const rec = here.filter((r) => r.layout === R.layout && r.bestBack).reduce((m, r) => Math.min(m, r.bestBack), Infinity); put('laps', `Your ${R.laps > 1 ? 'fastest ' : ''}lap the other way round took ${b(clock(R.bestBack))}.${rec === Infinity ? '' : R.bestBack < rec - 0.05 ? ` That is your best that way ever, ${gap(rec - R.bestBack)} quicker than before.` : ` Your best that way is ${b(clock(rec))}.`}`); }
  if (real) { const m = best(T, 60) || best(T, 5), last = here.filter((r) => r.by === 1).slice(0, 5), u = last.length > 1 ? last.reduce((s, r) => s + r.avgW, 0) / last.length : 0, k = u ? R.avgW / u : 1;
    put('bolt', `You pushed ${b(`${n0(R.avgW)} watts`)} on average${u ? (k > 1.05 ? ', harder than you usually do here' : k < 0.95 ? ', easier than you usually do here' : ', about the same as usual here') : ''}.${m ? ` Your strongest ${m.secs === 60 ? 'minute' : '5 seconds'} was ${b(`${n0(m.w)} watts`)}${at(T, m.a + m.secs / 2)}.` : ''}`); }
  const L = T ? legsOf(T) : null; if (L && L.avg >= 20 && L.turns >= 30) put('legs', `${R.by === 0 ? 'The rider’s' : 'Your'} legs went round ${b(n0(L.avg))} times a minute on average (that is the RPM), and ${b(n0(L.turns))} times in all.`);
  const hr = T ? moments(T).find((m) => m.of === 'heart') : null; if (hr && R.hr) put('heart', `Your heart beat ${b(R.hr[0])} times a minute on average, and up to ${b(R.hr[1])}${at(T, hr.t)}.`);
  if (R.elev >= 5) put('mtn', `You climbed ${b(`${n0(R.elev)} metres`)}: ${tall(R.elev)}.`);
  put('choc', `You burnt ${b(`${kcal} calories`)}: that is ${b(bars)} chocolate bar${bars === '1.0' ? '' : 's'}.`);
  void where; return out;
}

/** the heart rate ride in words: how long the heart was where it was meant to be, and what it was the rest of the time */
export function aimWords(a) {
  const p = share(a), n = Math.round(p * 100), rest = a.faster > a.slower * 1.5 ? 'too slow' : a.slower > a.faster * 1.5 ? 'too fast' : '', who = a.pretend ? 'The pretend heart' : 'Your heart';
  if (a.perfect < 5) return `${who} did not get to ${b(a.at)} this time: it was ${rest || 'too fast or too slow'}. ${a.pretend ? '' : rest === 'too fast' ? 'Try a higher number next time.' : rest === 'too slow' ? 'Give it a little longer, or try a lower number.' : ''}`.trim();
  return `${who} was ${b('“Perfect”')} for ${b(rough(a.perfect))}: close to ${b(a.at)} for ${b(`${n}\u00a0%`)} of the time after the warm-up.${rest && p < 0.75 ? ` The rest of the time it was mostly ${rest}.` : ''}`;
}
export function powerWords(T) {
  const m = mostly(T, 'w', 25), h = best(T, 60) || best(T, 5); return `${m ? `Most of the time you pushed between ${b(m.from)} and ${b(`${m.to} watts`)}.` : ''}${h ? ` Your strongest ${h.secs === 60 ? 'minute' : '5 seconds'} was ${b(`${n0(h.w)} watts`)} at ${clock(h.a)}${at(T, h.a + h.secs / 2)}.` : ''}`.trim();
}
/** by: 0 = nobody's own legs, those of the game's rider */
export function legWords(T, by) { const m = mostly(T, 'cad', 10), h = moments(T).find((q) => q.of === 'legs'), who = by ? 'your' : 'the rider’s'; return `${m ? `Most of the time ${who} legs turned between ${b(m.from)} and ${b(m.to)} times a minute.` : ''}${h ? ` The fastest was ${b(n0(h.v))} at ${clock(h.t)}${at(T, h.t)}.` : ''}`.trim(); }
export function heartWords(T) { const m = mostly(T, 'hr', 10), h = moments(T).find((q) => q.of === 'heart'); return `${m ? `Most of the time your heart beat between ${b(m.from)} and ${b(m.to)} times a minute.` : ''}${h ? ` The highest was ${b(n0(h.v))} at ${clock(h.t)}${at(T, h.t)}.` : ''}`.trim(); }
export function lapWords(laps) {
  const done = laps.filter((l) => l.done); if (!done.length) return ''; if (done.length === 1) return `You finished one full lap in ${b(clock(done[0].time))}, pushing ${b(`${n0(done[0].w)} watts`)}.`;
  const q = done.reduce((m, l) => (l.time < m.time ? l : m)), s = done.reduce((m, l) => (l.time > m.time ? l : m)), d = s.time - q.time; return d < q.time * 0.015 ? `Your laps were very even: only ${b(gap(d))} between the fastest and the slowest.` : `Lap ${q.no} was the fastest: ${b(clock(q.time))}. Lap ${s.no} was the slowest, ${b(gap(d))} behind.`;
}
export function climbWords(T, name) {
  const all = passes(T); if (!all.length) return ''; let i = all[0].climb; for (const p of all) if (T.climbs[p.climb].up > T.climbs[i].up) i = p.climb; const c = T.climbs[i], mine = all.filter((p) => p.climb === i), top = Math.min(...mine.map((p) => p.time));
  return `The biggest climb was ${b(safe(name(i)))}: ${b(`${n0(c.up)} metres`)} up. ${mine.length > 1 ? `You rode it ${mine.length === 2 ? 'twice' : `${mine.length} times`}, the fastest in` : 'It took you'} ${b(clock(top))}.`;
}
/** kind: 'lap' | 'speed' | 'power'; f: the ride's number; u: that number as text; list: all rides here, oldest first, this one included */
export function placeWords(R, list, kind, f, u) {
  const here = R.aim ? 'heart rate ride' : 'ride here', best1 = R.aim ? 'best so far' : 'best here', ever = R.aim ? 'the best you have done' : 'the best you have ever done here', v = f(R), rest = list.filter((r) => r.id !== R.id && f(r) > 0), low = kind === 'lap', what = { lap: 'best lap', speed: 'average speed', power: 'average power', perfect: 'share of “Perfect”' }[kind], n = list.filter((r) => r.start <= R.start).length;
  const nth = `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`; if (!v || !rest.length) return `This was your ${b(nth)} ${here}.`; const top = rest.reduce((m, r) => (low ? Math.min(m, f(r)) : Math.max(m, f(r))), low ? Infinity : 0), better = low ? v < top - 0.05 : v > top + 1e-6;
  return `This was your ${b(nth)} ${here}. Your ${what} was ${b(u(v))}${better ? `, ${ever}.` : `. Your ${best1} is ${b(u(top))}.`}`;
}

/** the words on the page, explained */
export const WORDS = [
  ['Power (watts)', 'How hard you push the pedals. More watts mean more speed, on the flat and up hills.'],
  ['Weighted average power', 'The steady power that would have felt as hard as this ride. Short hard efforts tire you more than the average says, so they count for more.'],
  ['Watts per kilo (W/kg)', 'Your watts divided by your weight. It decides how fast you get up a hill.'],
  ['RPM', 'How many times your legs go round in a minute. Cyclists also call it cadence. Turning them faster is easier on your muscles, turning them slower is easier on your breath.'],
  ['Heart rate (bpm)', 'How many times your heart beats in a minute. The harder you work, the higher it goes.'],
  ['Steepness (%)', '10 % means one metre up for every ten metres forward.'],
  ['Work (kJ)', 'All the energy you pushed into the pedals. Every kilojoule burns about one calorie.'],
  ['FTP', 'The most watts you can hold for about an hour. It is different for everyone and goes up as you get fitter.'],
  ['Training load', 'How much the whole ride took out of you. 100 is one hour as hard as you can.'],
];
