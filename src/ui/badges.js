// The badges: what somebody has done on the bike, as a collection to look at and to add to. They are worked out from the saved rides, so what
// was ridden before there were badges counts as well, and nothing has to be stored. Every badge can be reached by anybody who goes on
// riding: none asks for so many watts or for a certain speed, and none can be lost (a deleted ride takes its share with it).
import { bars, burnt } from './burn.js';
import { COUNTS, weekCounter, dayNo } from './goals.js';
import { readPlay } from '../play/scores.js';

/** whose ride it was: true when the rider pedalled it (the watts came from a trainer). Rides from before the game noted that are told apart by
 *  their watts: the game's own rider holds 220 W all the way */
export const yours = (r) => (r.by == null ? Math.abs(r.avgW - 220) > 2 : r.by > 0);
export const WEATHERS = ['sunny', 'golden', 'cloudy', 'windy', 'rain', 'storm'];

// ------------------------------------------------------------------ the pictures on them (24 × 24, drawn as lines)
const ART = {
  flag: '<path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/>',
  loop: '<path d="M4.5 12a7.5 7.5 0 1 1 2.6 5.7"/><path d="M4.5 19v-5h5"/>',
  all: '<circle cx="6" cy="6.5" r="2.6"/><circle cx="18" cy="6.5" r="2.6"/><circle cx="6" cy="17.5" r="2.6"/><circle cx="18" cy="17.5" r="2.6"/><path d="M8.6 6.5h6.800M6 9.100v5.800M18 9.100v5.800M8.600 17.500h6.800"/>',
  turn: '<path d="M4 8h14M14.500 4.500L18 8l-3.500 3.500M20 16H6M9.500 12.500L6 16l3.500 3.500"/>',
  gate: '<path d="M4 20V9l3-3 3 3v11M14 20V9l3-3 3 3v11M10 12h4M3 20h18"/>',
  sea: '<path d="M3 16.500c2 0 2 1.500 4 1.500s2-1.500 4-1.500 2 1.500 4 1.500 2-1.500 4-1.500M3 20.500c2 0 2 1 4 1s2-1 4-1 2 1 4 1 2-1 4-1"/><circle cx="12" cy="8.500" r="3.500"/><path d="M12 2.500v.01M5.500 8.500h.01M18.500 8.500h.01"/>',
  clock: '<path d="M9 21V8l3-5 3 5v13M7 21h10"/><circle cx="12" cy="11" r="1.900"/>',
  tower: '<path d="M12 3v3M12 6c-.5 6-2.500 11-5 15M12 6c.5 6 2.500 11 5 15M9.300 15h5.400M10.600 10.500h2.800"/>',
  map: '<path d="M13 2.500l-3 3 1.500 2.500-3 3.500 2 3-2.500 3 3.500.5-3.500 3.500 8-1.500 1-4-2.500-3.500-1.500-4 2-3z"/>',
  mast: '<path d="M12 2.500V9M10.500 9h3l.8 12H9.700zM9 6.500a4.500 4.500 0 0 1 0-4M15 6.500a4.500 4.500 0 0 0 0-4"/>',
  hill: '<path d="M2.500 19c3-7 5-10 7-10s3 3 5 3 3-2 4-2 2 4 3 9z"/>',
  peak: '<path d="M2.500 20L10 6l4 7 2.500-4 5 11z"/><path d="M8 9.800l2 1.700 1.800-1.500"/>',
  high: '<path d="M2.500 20L12 3.500 21.500 20z"/><path d="M8.800 9l2 2 1.400-1.500L14 11.300 15.200 9"/>',
  road: '<path d="M7 21L10 3M17 21L14 3M12 6v2M12 11.500v2.500M12 17.500v2.500"/>',
  hour: '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/>',
  bar: '<path d="M4 7h16v10H4zM9.300 7v10M14.700 7v10M4 12h16"/>',
  bars: '<path d="M3 9.500h13v8H3zM7.300 9.500v8M11.700 9.500v8M3 13.500h13M7 9.500v-3h14v8h-5"/>',
  wheel: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="1.500"/><path d="M12 3.500v7M12 13.500v7M3.500 12h7M13.500 12h7"/>',
  week: '<path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4"/><path d="M9 15l2.200 2.200 4-4"/>',
  fire: '<path d="M12 3c1 4 5 5.500 5 10.500a5 5 0 0 1-10 0c0-3 2-4.500 2-7.500 1 1 2 2 3 4 .5-3-.5-5 0-7z"/>',
  dawn: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 5v4M4.500 10.500l2 2M19.500 10.500l-2 2M9.800 7l2.200-2.200L14.200 7"/>',
  moon: '<path d="M19 14.500A7.500 7.500 0 1 1 10 4.500a6 6 0 0 0 9 10z"/><path d="M17 4v3M15.500 5.500h3"/>',
  rain: '<path d="M7 14.500a4 4 0 1 1 .8-7.900A5 5 0 0 1 17.500 8a3.300 3.300 0 0 1-.5 6.500z"/><path d="M8.500 17.500l-1 3M12.500 17.500l-1 3M16.500 17.500l-1 3"/>',
  bolt: '<path d="M7 13.500a4 4 0 1 1 .8-7.900A5 5 0 0 1 17.500 7a3.300 3.300 0 0 1-.5 6.500"/><path d="M13 10.500l-3 5h4l-2.500 5"/>',
  sky: '<circle cx="8.500" cy="8" r="3.200"/><path d="M8.500 2v.8M2.500 8h.8M4.300 3.800l.6.6M12.700 3.800l-.6.6"/><path d="M9 19.500a3.500 3.500 0 1 1 .6-6.900 4.300 4.300 0 0 1 8.300 1.100 2.900 2.900 0 0 1-.4 5.800z"/>',
  legs: '<circle cx="8" cy="16" r="4"/><path d="M8 16l5-8.500h4M12.500 8.500l3 8h4.500M14.500 4h3"/>',
  ghost: '<path d="M5.500 20V11a6.500 6.500 0 0 1 13 0v9l-2.200-1.800L14.200 20 12 18.200 9.800 20l-2.100-1.800z"/><path d="M9.700 11v.6M14.300 11v.6"/>',
  up: '<path d="M4 18l5.500-6 3.500 3.500L20 7M15 7h5v5"/>',
  star: '<path d="M12.500 3.500l2.600 5.700 6.100.700-4.600 4.200 1.300 6.100-5.400-3.100-5.400 3.100 1.300-6.100-4.600-4.200 6.100-.700z"/>',
  kite: '<path d="M12.500 2.500L19 9l-6.500 7L6 9zM12.500 2.500V16M6 9h13M12.500 16c-1 1.500 1 2.500 0 4s-2.500 1-3.500 2"/>',
};
// the colour of each family; they are told apart by picture and name as well
const COLOUR = { places: '#3c9a62', far: '#d9731a', high: '#4f78d8', long: '#c4527f', choc: '#8a5229', weeks: '#c8930f', sky: '#3a8ba6', self: '#8560cf', play: '#cf4b4b' };
export const FAMILIES = [['places', 'Places'], ['far', 'All your kilometres together'], ['high', 'All your climbing together'], ['long', 'In one ride'], ['weeks', 'Coming back'], ['self', 'Better than yourself'], ['sky', 'Weather and time of day'], ['choc', 'Chocolate'], ['play', 'Games']];
// a round medal with a soft wavy edge
const EDGE = (() => { let d = ''; for (let i = 0; i < 96; i++) { const a = i / 96 * 2 * Math.PI, r = 29.6 + 1.5 * Math.cos(a * 12); d += `${i ? 'L' : 'M'}${(32 + r * Math.sin(a)).toFixed(1)} ${(32 - r * Math.cos(a)).toFixed(1)}`; } return d + 'z'; })();
/** the medal: in its colour when it is yours; before that grey, with a ring that closes */
export function medal(b, cls = '') {
  const got = b.at != null, c = got ? COLOUR[b.family] : '#2a3446', C = 2 * Math.PI * 25;
  return `<svg class="medal${got ? ' got' : ''}${cls ? ' ' + cls : ''}" viewBox="0 0 64 64" aria-hidden="true"><path d="${EDGE}" fill="${c}"/><circle cx="32" cy="32" r="25" fill="${got ? 'rgba(0,0,0,.2)' : 'rgba(0,0,0,.25)'}" stroke="${got ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.1)'}" stroke-width="${got ? 1.4 : 3}"/>`
    + (got ? '<path d="M12.500 22a22 22 0 0 1 39 0" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3" stroke-linecap="round"/>' : b.part > 0 ? `<circle cx="32" cy="32" r="25" fill="none" stroke="#ff9e3d" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(C * Math.min(1, b.part)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/>` : '')
    + `<g transform="translate(15.200 15.200) scale(1.4)" fill="none" stroke="${got ? '#fff' : '#8d97aa'}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round">${ART[b.art] || ART.flag}</g></svg>`;
}

// ------------------------------------------------------------------ which there are
const n0 = (v) => Math.floor(v + 1e-6).toLocaleString(), km = (v) => `${v < 10 ? (Math.floor(v * 10 + 1e-6) / 10).toFixed(1) : n0(v)} km`, m = (v) => `${n0(v)} m`, times = (v) => n0(v);
// a few courses have a name of their own; a new one gets that of the course
const NAMED = { horbury: 'Round Horbury', thornes: 'Thornes Park racer', middleton: 'Into the woods', rothwell: 'Springhead lap' };

/** all badges: v(S) says how far somebody is, `of` where it is reached; how: what there is to do; say(v): that number in words */
export function badgeList(reg) {
  const rides = reg.visible(false), N = rides.length, B = [], add = (family, id, art, name, how, of, v, say, more = {}) => B.push({ family, id, art, name, how, of, v, say, ...more });
  add('places', 'first', 'flag', 'Off you go', 'Finish your first ride', 1, (S) => S.rides);
  for (const c of rides) add('places', `lap-${c.id}`, 'loop', NAMED[c.id] || c.name, c.topology === 'p2p' ? `Ride ${c.name} to the finish` : `One full lap of ${c.name}`, 1, (S) => (S.laps.has(c.id) ? 1 : 0));
  if (N > 1) add('places', 'every', 'all', 'The full set', `A full lap on all ${N} rides`, N, (S) => rides.filter((c) => S.laps.has(c.id)).length, times);
  add('places', 'back', 'turn', 'The other way', 'A full lap the other way round (press Reverse, or Turn while you ride)', 1, (S) => (S.backs.size ? 1 : 0));
  { const L = rides.filter((c) => c.topology !== 'p2p'); if (L.length > 1) add('places', 'backs', 'all', 'There and back', `The other way round on all ${L.length} rides`, L.length, (S) => L.filter((c) => S.backs.has(c.id)).length, times); }
  // how far: as the crow flies from Horbury; the last one by road
  for (const [id, art, name, far, what] of [['york', 'gate', 'As far as York', 46], ['sea', 'sea', 'To the seaside', 103, 'as far as Scarborough'], ['london', 'clock', 'As far as London', 258], ['paris', 'tower', 'As far as Paris', 599], ['britain', 'map', 'The whole of Britain', 1407, 'Land’s End to John o’ Groats']])
    add('far', `far-${id}`, art, name, `${n0(far)} km in all${what ? `: ${what}` : ''}`, far, (S) => S.km, km);
  for (const [id, art, name, up, what] of [['mast', 'mast', 'Up the mast', 330, 'as high as the Emley Moor mast'], ['scafell', 'hill', 'Scafell Pike', 978, 'the highest hill in England'], ['nevis', 'peak', 'Ben Nevis', 1345, 'the highest in Britain'], ['kili', 'peak', 'Kilimanjaro', 5895, 'the highest in Africa'], ['everest', 'high', 'Everest', 8849, 'as high as it gets']])
    add('high', `up-${id}`, art, name, `${n0(up)} m of climbing in all: ${what}`, up, (S) => S.up, m);
  for (const [n, name] of [[10, 'Ten in one go'], [20, 'Twenty in one go'], [40, 'A proper long one']]) add('long', `ride-${n}`, 'road', name, `${n} km in one ride`, n, (S) => S.long / 1000, km);
  add('long', 'hour', 'hour', 'An hour on the bike', 'Ride for an hour in one go', 60, (S) => S.time / 60, (v) => `${n0(v)} minutes`);
  for (const [n, name] of [[5, 'Getting into it'], [25, 'A regular'], [100, 'One hundred rides']]) add('weeks', `rides-${n}`, 'wheel', name, `${n} rides`, n, (S) => S.rides, times);
  for (const [n, name, how] of [[1, 'A good week', 'Reach your goal for the week'], [4, 'A good month', 'Reach your goal 4 weeks in a row'], [12, 'A whole season', 'Reach your goal 12 weeks in a row'], [26, 'Half a year', 'Reach your goal 26 weeks in a row']]) add('weeks', `week-${n}`, n > 1 ? 'fire' : 'week', name, how, n, (S) => S.run, times);
  add('self', 'legs', 'legs', 'Your own legs', 'Ride with your trainer connected', 1, (S) => S.own);
  for (const [n, name, how, art] of [[1, 'Ghost hunter', 'Beat your own best lap', 'ghost'], [5, 'Getting faster', 'Beat your own best lap 5 times', 'up'], [20, 'Faster and faster', 'Beat your own best lap 20 times', 'up']]) add('self', `beat-${n}`, art, name, how, n, (S) => S.beat, times);
  add('sky', 'wet', 'rain', 'Wet socks', 'Ride through rain', 1, (S) => (S.sky.has('rain') || S.sky.has('storm') ? 1 : 0));
  add('sky', 'thunder', 'bolt', 'Into the storm', 'Ride through a storm', 1, (S) => (S.sky.has('storm') ? 1 : 0));
  add('sky', 'skies', 'sky', 'Every kind of weather', 'Ride in all six kinds of weather', WEATHERS.length, (S) => S.sky.size, times);
  add('sky', 'dawn', 'dawn', 'Before breakfast', 'Set off before 8 in the morning', 1, (S) => S.early);
  add('sky', 'night', 'moon', 'Night rider', 'Set off after 9 in the evening', 1, (S) => S.late);
  add('choc', 'bar', 'bar', 'A whole bar', 'Burn a whole chocolate bar in one ride', 1, (S) => S.most, null, { half: true });
  for (const [n, name] of [[10, 'Ten bars'], [50, 'Fifty bars'], [100, 'A box of a hundred']]) add('choc', `bars-${n}`, 'bars', name, `Burn ${n} chocolate bars in all`, n, (S) => S.bars, (v) => (v < 10 ? (Math.floor(v * 10 + 1e-6) / 10).toFixed(1) : n0(v)));
  // the kite game (play/): counted from its own scores, not from the rides
  add('play', 'kite', 'kite', 'First flight', 'Play Chocolate Kite', 1, (S) => S.kite.n);
  add('play', 'kite-bars', 'bars', 'A boxful', 'Catch 10 whole bars in one game', 10, (S) => S.kite.bars, times);
  add('play', 'kite-stars', 'star', 'Three stars', 'Get all three stars in one game', 3, (S) => S.kite.stars, times);
  add('play', 'kite-days', 'week', 'A week of kites', 'Play on 7 different days', 7, (S) => S.kite.days.size, times);
  add('play', 'kite-all', 'bar', 'Sweet tooth', 'Catch 1,000 squares in all', 1000, (S) => S.kite.squares, times);
  add('play', 'kite-legs', 'legs', 'Strong wind', 'Play it with your trainer connected', 1, (S) => S.kite.legs);
  add('play', 'kite-dare', 'flag', 'Beat that!', 'Win a challenge somebody sent you', 1, (S) => S.kite.won);
  return B;
}

/**
 * Which badges somebody has. rides: any order; goals: goals.js.
 * all: every badge with v (how far), of, part (0 … 1), at (when it was reached, or null) and ride (the ride that did it)
 * got: those reached, the newest first · next: up to four that are nearest, each of another family
 */
export function badgesOf(rides, reg, goals = [], games = readPlay()) {
  const S = { rides: 0, km: 0, up: 0, bars: 0, most: 0, long: 0, time: 0, laps: new Set(), backs: new Set(), run: 0, own: 0, beat: 0, sky: new Set(), early: 0, late: 0, kite: { n: 0, bars: 0, stars: 0, days: new Set(), squares: games.old.squares, legs: 0, won: 0 } }, weeks = weekCounter(goals), best = new Map();
  const all = badgeList(reg).map((b) => ({ ...b, at: null, ride: null })), open = new Set(all);
  for (const r of [...rides].sort((a, b) => a.start - b.start)) {
    S.km += r.dist / 1000; S.up += r.elev; S.bars += bars(burnt(r));
    if (r.dist >= COUNTS) {
      S.rides++; S.most = Math.max(S.most, bars(burnt(r))); S.long = Math.max(S.long, r.dist); S.time = Math.max(S.time, r.time); S.run = Math.max(S.run, weeks.step(r)); const h = new Date(r.start).getHours(); if (h >= 4 && h < 8) S.early = 1; if (h >= 21 || h < 4) S.late = 1;
      if (yours(r)) S.own++;
    }
    if (r.bestLap) S.laps.add(r.course); if (r.bestBack) S.backs.add(r.course); for (const w of r.wx || []) S.sky.add(w);
    if (yours(r)) for (const k of ['bestLap', 'bestBack']) if (r[k]) { const key = `${r.course} ${r.layout} ${k}`, was = best.get(key); if (was && r[k] < was - 0.05) S.beat++; if (!was || r[k] < was) best.set(key, r[k]); }
    for (const b of open) if (b.v(S) >= b.of - 1e-9) { b.at = r.start; b.ride = r.id; open.delete(b); }
  }
  for (const g of [...games.rounds].sort((a, b) => a.t - b.t)) {
    const k = S.kite; k.n++; k.squares += g.q; k.bars = Math.max(k.bars, Math.floor(g.q / 8)); k.stars = Math.max(k.stars, g.p); k.days.add(dayNo(g.t)); if (g.m) k.legs = 1; if (g.b) k.won = 1;
    for (const b of open) if (b.family === 'play' && b.v(S) >= b.of - 1e-9) { b.at = g.t; b.ride = g.i || null; open.delete(b); }
  }
  for (const b of all) { b.now = b.v(S); b.part = Math.max(0, Math.min(1, b.now / b.of)); if (b.at == null) b.part = Math.min(b.part, 0.995); }
  const got = all.filter((b) => b.at != null).sort((a, b) => b.at - a.at), next = [], had = new Set();
  // (something that is done or not, like a lap the other way round, has no way to go: it stands in the middle of those that have)
  const near = (b) => (b.of === 1 && !b.half ? 0.45 : b.part); for (const b of all.filter((x) => x.at == null).sort((a, b) => near(b) - near(a))) if (!had.has(b.family) && next.length < 4) { had.add(b.family); next.push(b); }
  return { all, got, next };
}

/** how far it is, in words: "28 of 46 km"; nothing for what is done or not */
export function stand(b) { if (b.at != null || !b.say || b.of <= 1) return b.half ? `${Math.floor(b.part * 100)} % of a bar so far` : ''; const u = b.say(b.of), v = b.say(Math.min(b.now, b.of)), unit = (u.match(/ .+$/) || [''])[0]; return `${unit && v.endsWith(unit) ? v.slice(0, -unit.length) : v} of ${u}`; }
/** what is left, in words: "18 km to go" */
export function left(b) { if (b.at != null || !b.say || b.of <= 1) return ''; const d = b.of - b.now, whole = b.say === times; return `${whole ? Math.ceil(d - 1e-9) : b.say(Math.max(d, 0.1))} to go`; }
