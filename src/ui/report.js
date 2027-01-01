// The page after a ride. It opens with the ride in plain words, then the whole ride second by second (height, power, speed, heart rate,
// cadence) beside a map, then a row of buttons for everything else: power, heart rate, laps, climbs, how it compares, and every number there
// is. Each of those says the answer first, in words, and shows the graph after it. It opens when a ride ends and from the list of rides, and
// is worked out from the ride's own record (ride/tape.js, ride/sums.js).
import './report.css';
import { read, MEASURED, FROM_SPEED } from '../ride/tape.js';
import { EFFORTS, POWER_ZONES, HEART_ZONES, bands, best, curve, distAt, lapsOf, legsOf, measured, moments, part, passes, splits, strain, streetOf, weighted, whose, zones } from '../ride/sums.js';
import { createRideChart, clock, colourOf, steps } from './ridechart.js';
import { createRideMap } from './ridemap.js';
import { columns, curveChart, curveTips, tips, trend } from './ridebars.js';
import { WORDS, aimWords, climbWords, heartWords, lapWords, legWords, placeWords, powerWords, story } from './ridestory.js';
import { BAR, bars, burnt, chocolate, fmtBars, fmtKcal } from './burn.js';
import { esc, fmtDate, fmtKm, ic, summarize, yours } from './stats.js';
import { stravaSheet } from './sendoff.js';
import { badgesOf, left, medal } from './badges.js';
import { PARTS, counted, real as heartRide, share as perfectly } from '../made/aim.js';
import { NEAR } from '../made/steer.js';
import { ordinal, readStanding } from './placing.js';
import { resultHtml, resultWords } from './leaders.js';
import { readGoals } from './goals.js';

const n0 = (v) => Math.round(v).toLocaleString(), kmh = (v) => (v * 3.6).toFixed(1), at2 = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const LONG = { 5: '5 seconds', 15: '15 seconds', 30: '30 seconds', 60: '1 minute', 300: '5 minutes', 600: '10 minutes', 1200: '20 minutes', 3600: '1 hour' };
const words = (s) => { s = Math.round(s); if (s < 60) return `${s} second${s === 1 ? '' : 's'}`; const m = Math.floor(s / 60); return s % 60 ? `${clock(s)} min` : m < 120 ? `${m} minute${m === 1 ? '' : 's'}` : `${m / 60} hours`; };
const steep = (g) => { const p = Math.abs(g * 100); return p < 0.5 ? 'flat' : `${p.toFixed(1)} % ${g > 0 ? 'up' : 'down'}`; };
const lay = (m) => (m < 995 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`);
const own = (key, lo, hi) => ({ get() { try { const v = parseFloat(localStorage.getItem(key)); return v >= lo && v <= hi ? v : null; } catch (e) { return null; } }, set(v) { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, String(v)); } catch (e) { /* storage blocked */ } } });
const FTP = own('hb.ftp', 50, 600), PULSE = own('hb.maxhr', 100, 230);   // the rider's own numbers, typed in on this page; never guessed
const seg = (id, list, on) => `<div class="seg" role="group" id="${id}">${list.map(([k, name]) => `<button type="button" data-k="${k}" aria-pressed="${k === on}">${name}</button>`).join('')}</div>`;
const key = (id) => `<i class="key" style="background:${colourOf(id)}"></i>`;
const go = (a, b, name) => `data-a="${a.toFixed(1)}" data-b="${b.toFixed(1)}" data-name="${esc(name)}"`;

/** root: the page's own section; reg: the courses; rides(): all saved rides, newest first; tapes: ui/tapes.js; on.again(), on.close(), on.remove(ride) */
export function createReport({ root, reg, rides, tapes, on = {} }) {
  let T = null, R = null, chart = null, rmap = null, fresh = false, lit = null, turn = 0, seen = null, tab = null, cv = null, D = null;
  const $ = (s) => root.querySelector(s), nameOf = (id) => { const c = reg && reg.get(id); return c ? c.name : 'Ride'; }, race = (r) => { const c = reg && reg.get(r.course); return !!c && !!c.level; }, isOpen = () => !root.classList.contains('hidden');

  /** ride: a saved ride; opt.tape: the recorder, when the ride has only just ended; opt.map: its street map; opt.fresh: straight after the ride */
  async function open(ride, opt = {}) {
    const mine = ++turn; R = ride; fresh = !!opt.fresh; T = null; chart = rmap = null; lit = null; seen = null; root.classList.remove('hidden'); root.scrollTop = 0; document.documentElement.classList.add('report-open');
    if (opt.tape) T = read(opt.tape.pack()); else { root.innerHTML = `<div class="st-wrap">${head()}<p class="empty-s">Getting the ride…</p></div>`; wireHead(); T = read(await tapes.get(ride.id).catch(() => null)); }
    if (T) { const here = nameOf(R.course); T.streets = T.streets.map(([s, n]) => [s, n === here ? '' : n]); }   // ("on Springhead Park" says nothing when the whole ride is there)
    if (mine !== turn) return; const map = opt.map || (T ? await tapes.map(`${ride.course}:${ride.layout}`).catch(() => null) : null); if (mine !== turn) return;
    if (T && T.n < 5) T = null; draw(map); const b = $('#rpBack'); if (b && !matchMedia('(pointer: coarse)').matches) b.focus({ preventScroll: true });
  }
  function close() { if (!isOpen()) return; turn++; root.classList.add('hidden'); document.documentElement.classList.remove('report-open'); root.innerHTML = ''; T = chart = rmap = null; if (watch) watch.disconnect(); on.close && on.close(fresh); }

  const head = () => { const S = summarize(rides().filter((r) => r.start <= R.start), reg); return `<header class="st-head"><button class="back-btn" id="rpBack" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div><div class="kicker">${fresh ? 'Ride finished and saved' : esc(fmtDate(R.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div><h2>${esc(nameOf(R.course))}</h2></div>
    <div class="st-level"><div class="lvl-ring big" style="--p:${S.levelP.toFixed(3)}"><span>${S.level}</span></div><div><b>Rank ${S.level}</b><small>${S.toNext.toFixed(1)} km to rank ${S.level + 1}</small></div></div></header>`; };
  const earlier = () => rides().filter((r) => r.id !== R.id && r.start < R.start), alike = () => earlier().filter((r) => yours(r) === yours(R));   // (a ride of yours is measured against your own, not against those of the game's own rider)
  const wireHead = () => $('#rpBack').addEventListener('click', close);

  // what was better than on every ride before
  function firsts() {
    const all = earlier(), old = alike(), out = [], here = old.filter((r) => r.course === R.course), top = (f, list = old) => list.reduce((m, r) => Math.max(m, f(r) || 0), 0), add = (k, a, b) => out.push(`<span class="badge">${ic(k)}<span><b>${a}</b>${b ? `<small>${b}</small>` : ''}</span></span>`);
    if (!all.length) add('flag', 'Your first ride', 'The next one can beat it'); else if (!old.length && yours(R)) add('flag', 'The first ride you pedalled', 'The next one can beat it'); else if (!here.length) add('flag', R.aim ? 'Your first heart rate ride' : 'First ride here', R.aim ? '' : esc(nameOf(R.course)));
    if (R.bestLap && here.length) { const l = here.filter((r) => r.layout === R.layout && r.bestLap).reduce((m, r) => Math.min(m, r.bestLap), Infinity); if (l === Infinity) add('trophy', race(R) ? 'First time over the line here' : 'First full lap here', clock(R.bestLap)); else if (R.bestLap < l - 0.05) add('trophy', `${race(R) ? 'Your best time here' : 'Fastest lap here'}: ${clock(R.bestLap)}`, `${(l - R.bestLap).toFixed(1)} seconds faster than before`); }
    if (R.bestBack && here.length) { const l = here.filter((r) => r.layout === R.layout && r.bestBack).reduce((m, r) => Math.min(m, r.bestBack), Infinity); if (l === Infinity) add('trophy', 'First lap the other way round', clock(R.bestBack)); else if (R.bestBack < l - 0.05) add('trophy', `Fastest the other way round: ${clock(R.bestBack)}`, `${(l - R.bestBack).toFixed(1)} seconds faster than before`); }
    { const was = all.filter(heartRide), m = was.reduce((s, r) => Math.max(s, r.aim.perfect), 0); if (heartRide(R) && was.length && R.aim.perfect > m && m) add('heart', `Longest on “Perfect”: ${clock(R.aim.perfect)}`, `${words(R.aim.perfect - m)} longer than before`); }
    if (old.length) {
      if (R.dist > top((r) => r.dist)) add('dist', 'Your longest ride', lay(R.dist)); if (R.elev > top((r) => r.elev) && R.elev > 5) add('mtn', 'Most climbing in a ride', `${n0(R.elev)} m`);
      if (R.maxV > top((r) => r.maxV) + 0.01) add('gauge', 'New top speed', `${kmh(R.maxV)} km/h`); if (R.dist >= 1000 && R.time > 60 && R.dist / R.time > top((r) => (r.dist >= 1000 && r.time > 60 ? r.dist / r.time : 0))) add('gauge', 'Fastest average speed', `${kmh(R.dist / R.time)} km/h`);
      if (R.pw) { const pw = old.filter((r) => r.pw), up = EFFORTS.filter((s, i) => R.pw[i] > 0 && pw.length && R.pw[i] > top((r) => r.pw[i], pw)); if (up.length) add('bolt', 'New best power', `for ${up.map((s) => LONG[s]).join(', ')}`); }
      if (burnt(R) > top(burnt)) add('choc', 'Most chocolate bars in a ride', fmtBars(burnt(R)));
      const a = summarize(all, reg).level, b = summarize([...all, R], reg).level; if (b > a) add('trophy', `Rank ${b} reached`, '');
    }
    return out.length ? `<div class="badges">${out.slice(0, 7).join('')}</div>` : '';
  }

  // the badges this ride brought, and straight after it what is nearest now
  function medals() {
    const B = badgesOf([...earlier(), R], reg, readGoals()), mine = B.got.filter((b) => b.ride === R.id), next = fresh ? B.next.slice(0, 2) : []; if (!mine.length && !next.length) return '';
    return `<section class="st-sec rp-bd">${mine.length ? `<h3>${mine.length === 1 ? 'New badge' : `${mine.length} new badges`}</h3><div class="rp-got">${mine.map((b) => `<div>${medal(b)}<b>${esc(b.name)}</b><span>${esc(b.how)}</span></div>`).join('')}</div>` : ''}${next.length ? `<p class="rp-next"><b>Next:</b> ${next.map((b) => `${esc(b.name)}${left(b) ? ` (${esc(left(b))})` : ` (${esc(b.how.charAt(0).toLowerCase() + b.how.slice(1))})`}`).join(' or ')}</p>` : ''}</section>`;
  }

  // ---- the page
  function draw(map) {
    const P = T ? part(T) : null, by = T ? whose(T) : R.by, real = T ? measured(T) >= 10 : !!R.pw, kg = T && T.kg, laps = T ? lapsOf(T) : [], kcal = burnt(R), wavg = T ? (real ? weighted(T) : null) : R.wavg, hr = P && P.hr ? [P.hr, P.hrMax] : R.hr, cad = P && P.cad ? [P.cad, P.cadMax] : R.cad;
    const w = by === FROM_SPEED && P ? P.w : R.avgW;   // (a trainer that knows only its speed: the watts worked out from it)
    const board = T ? readStanding(T.field, R.dist, R.place) : null, place = board ? board.findIndex((x) => !x.who) + 1 : R.place, of = board ? board.length : R.of;
    D = { P, by, real, kg, laps, wavg, hr, cad, w, old: alike(), board };
    const tile = (val, unit, name, more = '') => `<div class="tile"><b>${val}${unit ? `<em>${unit}</em>` : ''}</b><span>${name}${more ? `<small>${more}</small>` : ''}</span></div>`;
    const tiles = [tile(fmtKm(R.dist, 2), 'km', 'Distance'), tile(clock(R.time), '', 'Riding time'), ...(place ? [tile(ordinal(place), '', 'Place', `of ${of} riders`)] : []), ...(R.aim && counted(R.aim) ? [tile(clock(R.aim.perfect), '', 'On “Perfect”', `${Math.round(perfectly(R.aim) * 100)} % of the time`)] : []), tile(kmh(R.time ? R.dist / R.time : 0), 'km/h', 'Average speed', R.maxV ? `top ${kmh(R.maxV)}` : ''), tile(n0(w), 'W', 'Average power', real && T ? `top ${n0(best(T, 1).w)}` : ''),
      ...(cad ? [tile(n0(cad[0]), '', 'Average RPM', `top ${n0(cad[1])}`)] : []), ...(hr ? [tile(n0(hr[0]), 'bpm', 'Heart rate', `top ${n0(hr[1])}`)] : wavg ? [tile(n0(wavg), 'W', 'Weighted average', 'hard parts count more')] : []), tile(n0(R.elev), 'm', 'Climbing'),
      tile(fmtKcal(kcal), '', 'Calories burnt'), tile(`<span class="nb">${fmtBars(kcal)}${chocolate()}</span>`, '', 'Chocolate bars'), ...(R.bestLap || R.bestBack ? [tile(clock(R.bestLap || R.bestBack), '', 'Best lap', R.bestLap ? `${R.laps} lap${R.laps === 1 ? '' : 's'}` : 'the other way round')] : R.maxV ? [tile(kmh(R.maxV), 'km/h', 'Top speed')] : [])];
    if (tiles.length % 2) tiles.push(P && P.turns ? tile(n0(P.turns), '', 'Turns of the pedals', by ? 'by your legs' : 'by the rider’s legs') : tile(n0(R.time ? kcal / R.time * 3600 : 0), '', 'Calories an hour'));   // (two full rows)
    const say = by === FROM_SPEED ? 'Your trainer sends its speed but not its watts, so the power on this page is worked out from the speed.' : by === MEASURED ? '' : T || R.by === 0 ? 'No trainer was connected on this ride, so the power and the RPM are the game rider’s own. Connect your trainer before a ride and this page shows your real power, how fast your legs went round, your best efforts and how hard you worked.' : '';
    const tale = story({ R: { ...R, hr: hr && hr.map(Math.round) }, T, laps, old: D.old, kcal: fmtKcal(kcal), bars: fmtBars(kcal), place: place ? resultWords(place, of, board, race(R) && !R.bestLap) : '' });
    root.innerHTML = `<div class="st-wrap rp">${head()}${firsts()}
      <div class="rp-hero${T ? '' : ' alone'}">${T ? '<div class="st-sec rp-map"><div id="rpMap"></div></div>' : ''}<section class="st-sec rp-tale"><h3>Your ride in short</h3><ul>${tale.map((s) => `<li>${ic(s.k)}<span>${s.html}</span></li>`).join('')}</ul></section></div>
      <div class="tiles rp-tiles m${tiles.length % 3}" style="--c:${tiles.length / 2}">${tiles.join('')}</div>
      ${say ? `<p class="rp-say">${ic('bolt')}<span>${say}</span></p>` : ''}${medals()}
      ${T ? `<section class="st-sec rp-whole" id="rpWhole"><div class="sec-h"><h3>The whole ride</h3>${seg('rpAlong', [['time', 'Time'], ['dist', 'Distance']], 'time')}</div>
        <div class="ro" id="rpRead"></div><div id="rpChart"></div><p class="rp-hint">Move along the graph with your mouse or finger to see any moment. Drag the ends of the strip to look closer.</p></section>${moment()}`
        : `<section class="st-sec"><h3>The whole ride</h3><p class="empty-s">${R.by == null ? 'This ride is from before the game kept every second, so there is no graph of it. Your next rides have one.' : 'The second-by-second record of this ride is not on this device, so there is no graph of it. Its numbers are still here.'}</p></section>`}
      <div class="rp-tabs" role="tablist" aria-label="More about this ride" id="rpTabs">${tabs().map(([k, icon, name]) => `<button type="button" role="tab" id="tab-${k}" data-tab="${k}" aria-controls="rpMore">${ic(icon)}<span>${name}</span></button>`).join('')}</div><div id="rpMore" role="tabpanel" tabindex="-1"></div>
      <div class="rp-foot">${fresh && on.again ? '<button class="big-btn" id="rpAgain">Ride again</button>' : ''}<button class="ghost-btn" id="rpHome">${fresh ? 'Back to home' : 'Back'}</button><button class="ghost-btn" id="rpSend">Put it on Strava</button>${on.remove ? '<button class="ghost-btn del" id="rpDel">Delete this ride</button>' : ''}</div></div>`;
    wireHead(); $('#rpHome').addEventListener('click', close); if ($('#rpAgain')) $('#rpAgain').addEventListener('click', () => { close(); on.again(); });
    $('#rpSend').addEventListener('click', () => { const c = reg && reg.get(R.course); stravaSheet({ T, R, name: nameOf(R.course), area: c ? c.world.bundle : '', kcal: Math.floor(kcal) }); });
    if ($('#rpDel')) $('#rpDel').addEventListener('click', () => { const r = R; Promise.resolve(on.remove(r)).then((gone) => { if (gone) close(); }); });
    if (T) {
      rmap = createRideMap({ box: $('#rpMap'), T, map, on: { move: (t) => { chart.moveTo(t, true); moved(t); } } });
      chart = createRideChart({ box: $('#rpChart'), T, aim: R.aim ? { at: R.aim.at, near: NEAR } : null, on: { move: moved, pick: (a, b) => choose(a, b, 'The part you picked'), zoom: tell } });
      wireSeg('#rpAlong', (k) => chart.along(k)); size(); watch = new ResizeObserver(() => { if (isOpen() && chart && root.clientWidth !== wide) { size(); fill(); } }); watch.observe(root); tell();
    }
    tab = tabs()[0][0]; fill(); wire();
  }
  // the buttons for the rest, only those that have something to show
  const tabs = () => [...(D.board ? [['board', 'podium', 'Leaderboard']] : []), ...(R.aim && counted(R.aim) ? [['aim', 'heart', '“Perfect”']] : []), ...(T && (D.real || D.by) ? [['power', 'bolt', 'Power']] : []), ...(T && D.cad ? [['legs', 'legs', 'RPM']] : []), ...(T && D.hr ? [['heart', R.aim ? 'gauge' : 'heart', 'Heart rate']] : []), ...(D.laps.some((l) => l.done) ? [['laps', 'laps', 'Laps']] : []), ...(T && passes(T).length ? [['climbs', 'mtn', 'Climbs']] : []), ...(peers().length > 1 ? [['rides', 'rides', R.aim ? 'Your heart rate rides' : 'Your rides here']] : []), ['all', 'list', 'All numbers']];
  function fill() {
    const box = $('#rpMore'); root.querySelectorAll('[data-tab]').forEach((b) => { const me = b.dataset.tab === tab; b.setAttribute('aria-selected', String(me)); b.tabIndex = me ? 0 : -1; }); box.setAttribute('aria-labelledby', `tab-${tab}`);
    box.innerHTML = { board: () => `<section class="st-sec" id="rpBoard">${resultHtml({ list: D.board, time: R.time, watts: D.w, mine: D.by > 0, small: root.clientWidth < 620 })}</section>`, aim: aimed, power: () => power() + effortTime(), legs, heart, laps: lapTable, climbs, rides: () => '<section class="st-sec" id="rpOthers"></section>', all: () => numbers() + explained() }[tab]();
    if (tab === 'power') { pieces(); if (cv) curveTips($('.rp-curve'), cv, (q, o) => `${words(q.secs)}: ${n0(q.w)} W${o ? `, best before ${n0(o.w)} W` : ''}`); } if (tab === 'rides') others(); if (tab === 'climbs') bestClimbs(); tips(box);
  }
  const lead = (html) => (html ? `<p class="lead">${html}</p>` : '');
  let watch = null, wide = 0;
  function size() { wide = root.clientWidth; chart.draw(); rmap.draw(); }
  const wireSeg = (id, f) => { const g = $(id); if (g) g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; g.querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', String(q === b))); f(b.dataset.k); }); };

  // ---- the line above the graph: one moment, one part, or the whole ride
  function moved(t) { seen = t; if (rmap) rmap.mark(t); tell(); }
  function tell() {
    const box = $('#rpRead'); if (!box || !chart) return; const has = Object.fromEntries(chart.lanes.map((l) => [l.id, true])); let top, cells;
    const small = root.clientWidth < 620, cell = (id, name, val, unit) => `<div class="ro-c"><span>${key(id)}${name}</span><b>${val}<em>${unit}</em></b></div>`, num = (x, f = n0) => (x == null || Number.isNaN(x) ? '–' : f(x));
    if (seen != null) {
      const V = chart.values(seen), i = Math.max(0, Math.min(T.n - 1, Math.ceil(seen) - 1)), st = streetOf(T, seen); top = [`<b>${clock(seen)}</b>`, `<span>${fmtKm(distAt(T, seen), 2)} km</span>`, `<span>${steep(T.g[i] / 1000)}</span>`, st ? `<span>${esc(st)}</span>` : ''];
      cells = [cell('w', 'Power', num(V.w), 'W'), cell('v', 'Speed', num(V.v, (x) => x.toFixed(1)), 'km/h'), cell('y', 'Height', num(V.y), 'm'), has.hr ? cell('hr', small ? 'Heart' : 'Heart rate', num(V.hr), 'bpm') : '', has.cad ? cell('cad', 'RPM', num(V.cad), '') : ''];
      chart.say(`${clock(seen)}, ${num(V.w)} watts, ${num(V.v, (x) => x.toFixed(1))} kilometres an hour${has.hr ? `, heart rate ${num(V.hr)}` : ''}${has.cad ? `, legs ${num(V.cad)} times a minute` : ''}`);
    } else {
      const [a, b] = lit ? lit.at : chart.view, P = part(T, a, b); if (!lit && chart.whole && Math.abs(R.time - T.n) < 3) Object.assign(P, { time: R.time, dist: R.dist, up: R.elev });   // the whole ride: the same numbers as on the tiles above
      top = [`<b>${esc(lit ? lit.name : chart.whole ? 'Whole ride' : 'This part')}</b>`, `<span>${clock(lit ? b - a : P.time)}</span>`, `<span>${lay(P.dist)}</span>`, lit && Math.abs(P.g) >= 0.005 ? `<span>${steep(P.g)}</span>` : small ? '<span>averages</span>' : ''];
      cells = [cell('w', small ? 'Power' : 'Average power', n0(P.w), 'W'), cell('v', small ? 'Speed' : 'Average speed', kmh(P.v), 'km/h'), cell('y', small ? 'Climb' : 'Climbing', n0(P.up), 'm'), has.hr ? cell('hr', small ? 'Heart' : 'Average heart rate', num(P.hr), 'bpm') : '', has.cad ? cell('cad', small ? 'RPM' : 'Average RPM', num(P.cad), '') : ''];
    }
    box.innerHTML = `<div class="ro-t">${top.join('')}${lit && chart.whole && seen == null ? '<button type="button" class="tbl-btn" data-do="closer">Look closer</button>' : ''}${(lit || !chart.whole) && seen == null ? '<button type="button" class="tbl-btn" data-do="whole">Whole ride</button>' : ''}</div><div class="ro-v" style="--n:${cells.filter(Boolean).length}">${cells.join('')}</div>`;
  }
  // a part of the ride, named: shown on the graph, on the map and in the line above the graph
  function choose(a, b, name, go = false) { lit = { at: [a, b], name }; seen = null; chart.moveTo(null, true); rmap.mark(null); chart.light(a, b); rmap.light(a, b); tell(); root.querySelectorAll('.on-now').forEach((e) => e.classList.remove('on-now')); if (go) $('#rpWhole').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
  function clear() { lit = null; chart.light(null); rmap.light(null); chart.zoom(); root.querySelectorAll('.on-now').forEach((e) => e.classList.remove('on-now')); tell(); }

  const spot = (t) => { const s = streetOf(T, t); return s ? `${clock(t)} · ${esc(s)}` : `${clock(t)} · ${fmtKm(distAt(T, t), 1)} km`; };
  function moment() {
    const text = { watts: ['bolt', 'Highest power', (v) => `${n0(v)}<em>W</em>`], speed: ['gauge', 'Top speed', (v) => `${kmh(v)}<em>km/h</em>`], heart: ['heart', 'Highest heart rate', (v) => `${n0(v)}<em>bpm</em>`], legs: ['laps', 'Fastest legs', (v) => `${n0(v)}<em>RPM</em>`], steep: ['mtn', 'Steepest climb', (v) => `${(v * 100).toFixed(1)}<em>%</em>`], top: ['flag', 'Highest point', (v) => `${n0(v)}<em>m</em>`] };
    return `<section class="st-sec"><h3>The big moments <small>tap one to see it on the graph and the map</small></h3><div class="moms">${moments(T).map((m) => { const [k, name, f] = text[m.of]; return `<button type="button" class="mom" data-t="${m.t}">${ic(k)}<span class="mom-n">${name}</span><b>${f(m.v)}</b><small>${spot(m.t)}</small></button>`; }).join('')}</div></section>`;
  }
  // best power before this ride: [{ secs, w }] of the rides that kept it
  const before = () => { const old = rides().filter((r) => r.pw && r.id !== R.id && r.start < R.start); return old.length ? EFFORTS.map((secs, i) => ({ secs, w: Math.max(...old.map((r) => r.pw[i])) })).filter((q) => q.w > 0) : []; };
  function power() {
    const kg = D.kg, old = before(), E = EFFORTS.map((s) => best(T, s)).filter(Boolean), now = curve(T); cv = null; const top = `<section class="st-sec">${lead(powerWords(T))}<div id="rpSplits"></div></section>`; if (!D.real) return top;
    cv = now.length > 1 ? curveChart(now, old, colW(), root.clientWidth > 900 ? 300 : 214) : null;
    return `${top}<div class="st-cols even"><section class="st-sec"><h3>Your best power <small>the most you held for so long</small></h3><div class="effs">${E.map((e) => { const o = old.find((q) => q.secs === e.secs), up = o && e.w > o.w + 0.5; return `<button type="button" class="eff" ${go(e.a, e.b, `Best ${LONG[e.secs]}`)}><span class="eff-n">${LONG[e.secs]}<small>${spot(e.a)}</small></span><span class="eff-o">${up ? `<i class="new">${ic('trophy')}New best</i>` : o ? `best ever ${n0(o.w)}` : ''}</span><b>${n0(e.w)}<em>W</em>${kg ? `<small>${(e.w / kg).toFixed(1)} W/kg</small>` : ''}</b></button>`; }).join('')}</div></section>
      <section class="st-sec"><h3>Power curve <small>short sprints on the left, long efforts on the right</small></h3>${cv ? `${old.length ? `<div class="lg"><span><i class="key ln-k" style="background:${colourOf('w')}"></i>This ride</span><span><i class="key ln-k old-k"></i>Your best before</span></div>` : ''}${cv.html}` : '<p class="empty-s">The ride was too short for a curve.</p>'}<p class="rp-hint">The higher the line, the stronger you were.${old.length ? ' Where it is above the grey line, you beat yourself.' : ' From your next ride on it also shows your best so far.'}</p></section></div>`;
  }
  const fullW = () => { const w = root.clientWidth || 1080; return Math.max(280, Math.min(1080, w - (w > 560 ? 32 : 32)) - (w > 560 ? 34 : 26)); };
  const colW = () => { const w = Math.min(1080, root.clientWidth || 1080); return w > 900 ? Math.round((w - 32 - 14) / 2 - 34) : Math.max(280, w - 32 - 26); };
  const share = (s, all) => `${Math.max(s > 0 ? 1 : 0, Math.round(s / all * 100))} %`, table = (h, rows) => `<table class="st-table hidden"><thead><tr>${h.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  // bands of so many watts or beats; the few seconds far out go together into the last band
  function group(of, by) { const { rest, list } = bands(T, of, by), all = list.reduce((s, q) => s + q.secs, 0); let out = [...list], s = 0; while (out.length > 6) { const q = out[out.length - 1]; s += q.secs; if (s > all * 0.006) break; out.pop(); } if (out.length < list.length) out.push({ from: out[out.length - 1].to, to: null, secs: list.slice(out.length).reduce((n, q) => n + q.secs, 0) }); return { rest, list: out, all }; }
  const zoneRows = (list, of, unit) => { const most = Math.max(...list.map((z) => z.secs), 1); return `<div class="zones">${list.map((z, i) => `<div class="zone"><span class="z-n">${i + 1}. ${z.name}<small>${z.to == null ? `over ${z.from}` : z.from ? `${z.from} to ${z.to}` : `under ${z.to}`} ${unit}</small></span><span class="z-b"><i style="width:${(z.secs / most * 100).toFixed(1)}%;background:${colourOf(of)}"></i></span><b>${clock(z.secs)}<small>${share(z.secs, T.n)}</small></b></div>`).join('')}</div>`; };
  function effortTime() {
    const g = group('w', 25), ftp = FTP.get(), tw = best(T, 1200), pastTw = Math.max(0, ...rides().filter((r) => r.pw).map((r) => r.pw[6])), guess = Math.round(Math.max(tw ? tw.w : 0, pastTw) * 0.95), st = strain(T, ftp);
    return `<section class="st-sec" id="rpPow"><div class="sec-h"><h3>How long at each power <small>minutes, in steps of 25 watts</small></h3><button class="tbl-btn" data-do="table" aria-pressed="false">Table</button></div>
      ${columns({ list: g.list.map((q) => ({ v: q.secs / 60, lab: q.to == null ? `${q.from}+` : q.from % 50 === 0 ? String(q.from) : null, edge: q.to != null, tip: `${q.to == null ? `Over ${q.from}` : `${q.from} to ${q.to}`} watts: ${words(q.secs)}, ${share(q.secs, T.n)}` })), colour: colourOf('w'), W: fullW(), H: 190, label: 'Minutes ridden at each power' })}
      ${table(['Watts', 'Time', 'Share'], g.list.map((q) => [q.to == null ? `over ${q.from}` : `${q.from}–${q.to}`, clock(q.secs), share(q.secs, T.n)]))}
      <p class="rp-hint">Rolling without pedalling: ${words(g.rest)} (${share(g.rest, T.n)}).</p>
      ${ftp ? `<h3 class="second">Your training zones <small>from your FTP of ${n0(ftp)} watts</small></h3>${zoneRows(zones(T, 'w', ftp, POWER_ZONES), 'w', 'W')}${st ? `<div class="st-sub">How hard <b>${Math.round(st.hard * 100)} %</b> of your FTP<i></i>Training load <b>${Math.round(st.load)}</b></div><p class="rp-hint">A training load of 100 is one hour as hard as you can. The higher it is, the more rest you need afterwards.</p>` : ''}<button class="tbl-btn" data-do="ftp">Change my FTP</button>`
        : `<form class="rp-ask" data-form="ftp"><b>See your training zones</b><p>Type in your FTP: the most watts you can hold for about an hour. If you do not know it, leave it empty.</p><div><input type="number" inputmode="numeric" min="50" max="600" aria-label="Your FTP in watts" placeholder="watts"><button class="tbl-btn">Save</button>${guess >= 50 ? `<button type="button" class="tbl-btn" data-do="guess" data-v="${guess}">Use ${guess} W (95 % of your best 20 minutes)</button>` : ''}</div></form>`}</section>`;
  }
  // the heart rate ride: how long each of the words stood there
  function aimed() {
    const a = R.aim, all = counted(a), most = Math.max(...PARTS.map(([k]) => a[k]), 1);
    return `<section class="st-sec" id="rpAim">${lead(aimWords(a))}<h3>How long you had each word <small>after the warm-up</small></h3>
      <div class="zones">${PARTS.map(([k, name, colour, span]) => `<div class="zone"><span class="z-n">${name}<small>${span(a.at)} beats</small></span><span class="z-b"><i style="width:${(a[k] / most * 100).toFixed(1)}%;background:${colour}"></i></span><b>${clock(a[k])}<small>${share(a[k], all)}</small></b></div>`).join('')}</div>
      <p class="rp-hint">Warming up: ${words(a.warm)}.${a.lost > 2 ? ` No heartbeat came through for ${words(a.lost)}.` : ''} ${a.pretend ? 'This was the pretend heart. With a strap or a watch that sends your heart rate, this page shows your own.' : T && D.hr ? 'The green band in the graph above is “Perfect”.' : ''}</p></section>`;
  }
  function legs() {
    const g = group('cad', 10), mine = D.by, L = legsOf(T);
    return `<section class="st-sec" id="rpLegs">${lead(legWords(T, mine))}<div class="sec-h"><h3>How long at each RPM <small>minutes, in steps of 10 turns a minute</small></h3><button class="tbl-btn" data-do="table" aria-pressed="false">Table</button></div>
      ${columns({ list: g.list.map((q) => ({ v: q.secs / 60, lab: String(q.from), edge: true, tip: `${q.to == null ? `Over ${q.from}` : `${q.from} to ${q.to}`} turns a minute: ${words(q.secs)}, ${share(q.secs, T.n)}` })), colour: colourOf('cad'), W: fullW(), H: 190, label: 'Minutes ridden at each RPM' })}
      ${table(['Turns a minute', 'Time', 'Share'], g.list.map((q) => [q.to == null ? `over ${q.from}` : `${q.from}–${q.to}`, clock(q.secs), share(q.secs, T.n)]))}
      <p class="rp-hint">${L ? `The pedals went round ${n0(L.turns)} times. ` : ''}Rolling without pedalling: ${words(g.rest)} (${share(g.rest, T.n)}). RPM means turns a minute. Everyday riders turn their legs about 60 to 80 times a minute, racers about 90. Up a steep hill it is less.</p></section>`;
  }
  function heart() {
    if (!T.hr.some((v) => v > 0)) return ''; const g = group('hr', 10), most = PULSE.get();
    return `<section class="st-sec" id="rpHeart">${lead(heartWords(T))}<div class="sec-h"><h3>How long at each heart rate <small>minutes, in steps of 10 beats</small></h3><button class="tbl-btn" data-do="table" aria-pressed="false">Table</button></div>
      ${columns({ list: g.list.map((q) => ({ v: q.secs / 60, lab: String(q.from), edge: true, tip: `${q.to == null ? `Over ${q.from}` : `${q.from} to ${q.to}`} beats a minute: ${words(q.secs)}, ${share(q.secs, T.n)}` })), colour: colourOf('hr'), W: fullW(), H: 190, label: 'Minutes ridden at each heart rate' })}
      ${table(['Beats a minute', 'Time', 'Share'], g.list.map((q) => [q.to == null ? `over ${q.from}` : `${q.from}–${q.to}`, clock(q.secs), share(q.secs, T.n)]))}
      ${most ? `<h3 class="second">Your heart rate zones <small>from your highest of ${n0(most)}</small></h3>${zoneRows(zones(T, 'hr', most, HEART_ZONES), 'hr', 'bpm')}<button class="tbl-btn" data-do="pulse">Change my highest heart rate</button>`
        : '<form class="rp-ask" data-form="pulse"><b>See your heart rate zones</b><p>Type in the highest heart rate you have ever seen on yourself. If you do not know it, leave it empty.</p><div><input type="number" inputmode="numeric" min="100" max="230" aria-label="Your highest heart rate" placeholder="beats"><button class="tbl-btn">Save</button></div></form>'}</section>`;
  }
  function lapTable() {
    const L = D.laps, done = L.filter((l) => l.done), top = done.length ? Math.min(...done.map((l) => l.time)) : 0, H = L.some((l) => l.hr), C = L.some((l) => l.cad), S = root.clientWidth > 620;
    return `<section class="st-sec">${lead(lapWords(L))}<div class="tbl-scroll"><table class="st-table tap"><thead><tr><th>Lap</th><th>Time</th><th>${S ? 'Behind the best' : 'Behind'}</th><th>km/h</th><th>Power</th>${H ? '<th>Heart</th>' : ''}${C ? '<th>RPM</th>' : ''}${S ? '<th>Work</th>' : ''}</tr></thead><tbody>${L.map((l) => `<tr tabindex="0" ${go(l.a, l.b, `Lap ${l.no}`)}><td>${l.no}${l.way ? '<small class="nl">other way round</small>' : ''}${l.done ? '' : `<small class="nl">not finished</small>`}</td><td><b>${clock(l.time)}</b></td><td>${l.done && l.time === top && done.length > 1 ? `<i class="new">${ic('trophy')}Best</i>` : l.done && done.length > 1 ? `+${clock(l.time - top)}` : ''}</td><td>${kmh(l.v)}</td><td>${n0(l.w)} W</td>${H ? `<td>${l.hr ? n0(l.hr) : '–'}</td>` : ''}${C ? `<td>${l.cad ? n0(l.cad) : '–'}</td>` : ''}${S ? `<td>${n0(l.work)} kJ</td>` : ''}</tr>`).join('')}</tbody></table></div><p class="rp-hint">Tap a lap to see it on the graph and the map.</p></section>`;
  }
  const climbName = (i) => { const c = T.climbs[i]; return c.name || (T.climbs.length > 1 ? `Climb ${i + 1}` : 'The climb'); };
  function climbs() {
    const all = passes(T), kg = D.kg, real = D.real;
    const one = (c, i) => { const mine = all.filter((p) => p.climb === i); if (!mine.length) return ''; const top = Math.min(...mine.map((p) => p.time));
      return `<div class="climb" data-climb="${i}"><div class="cl-h"><b>${esc(climbName(i))}</b><span>${lay(c.b - c.a)} long, ${n0(c.up)} m up, ${(c.up / (c.b - c.a) * 100).toFixed(1)} % steep</span><span class="cl-o"></span></div><div class="cl-r">${mine.map((p) => `<button type="button" class="cl" ${go(p.t0, p.t1, `${climbName(i)}${T.closed ? `, lap ${p.lap}` : ''}`)}><span>${T.closed ? `Lap ${p.lap}` : 'Your time'}</span><b>${clock(p.time)}</b><small>${n0(p.w)} W${kg && real ? `, ${(p.w / kg).toFixed(1)} W/kg` : ''}</small>${p.cad ? `<small>${n0(p.cad)} RPM</small>` : ''}${p.hr ? `<small>${n0(p.hr)} bpm</small>` : ''}${mine.length > 1 && p.time === top ? `<i class="new">${ic('trophy')}Best</i>` : ''}</button>`).join('')}</div></div>`; };
    return `<section class="st-sec" id="rpClimbs">${lead(climbWords(T, climbName))}<div class="climbs">${T.climbs.map(one).join('')}</div><p class="rp-hint">Tap a climb to see it on the graph and the map.</p></section>`;
  }
  // the best time up each climb on the rides before, from their records (they are read one after the other, after the page is up)
  async function bestClimbs() {
    const mine = turn, me = T, all = passes(T); for (const r of rides().filter((q) => q.course === R.course && q.layout === R.layout && q.id !== R.id && q.start < R.start && q.by != null).slice(0, 40)) {
      const o = read(await tapes.get(r.id).catch(() => null)); if (mine !== turn || tab !== 'climbs' || me !== T) return; if (!o) continue;
      T.climbs.forEach((c, i) => { const t = passes(o, [c]).reduce((m, p) => Math.min(m, p.time), Infinity), box = root.querySelector(`[data-climb="${i}"] .cl-o`), was = box && box._t; if (!box || !(t < (was || Infinity))) return; box._t = t; box._d = r.start; const now = Math.min(...all.filter((p) => p.climb === i).map((p) => p.time)); box.innerHTML = now < t - 0.05 ? `<i class="new">${ic('trophy')}New best</i> before: ${clock(t)}` : `your best: ${clock(t)} (${esc(fmtDate(r.start))})`; });
    }
  }
  // the ride piece by piece
  let cut = 'time';
  function pieces() {
    const box = $('#rpSplits'), sec = [60, 120, 300, 600, 900, 1800, 3600].find((s) => T.n / s <= 13) || 3600, met = [250, 500, 1000, 2000, 5000, 10000, 20000].find((m) => T.d[T.n - 1] / m <= 13) || 20000, L = cut === 'time' ? splits(T, sec, false) : splits(T, met), most = Math.max(...L.map((p) => p.w), 1), H = L.some((p) => p.hr), small = root.clientWidth < 560;
    const name = (p) => (cut === 'time' ? `${clock(p.from)}–${clock(p.to)}` : met % 1000 ? `${p.from}–${Math.round(p.to)} m` : `${p.from / 1000}–${p.whole ? p.to / 1000 : (p.to / 1000).toFixed(1)} km`);
    box.innerHTML = `<div class="sec-h"><h3>Power through the ride <small>tap a line to see it on the graph</small></h3>${seg('rpCut', [['time', `Every ${sec < 60 ? sec + ' s' : sec / 60 + ' min'}`], ['dist', `Every ${met < 1000 ? met + ' m' : met / 1000 + ' km'}`]], cut)}</div><div class="tbl-scroll"><table class="st-table tap pcs"><thead><tr><th>${cut === 'time' ? 'Time' : 'Distance'}</th><th class="w">Average power</th><th>km/h</th>${H ? '<th>Heart</th>' : ''}<th>Climb</th>${small ? '' : `<th>${cut === 'time' ? 'Distance' : 'Time'}</th>`}</tr></thead><tbody>${L.map((p) => `<tr tabindex="0" ${go(p.a, p.b, name(p))}><td>${name(p)}</td><td class="w"><span class="pb"><i style="width:${(p.w / most * 100).toFixed(1)}%"></i></span><b>${n0(p.w)} W</b></td><td>${kmh(p.v)}</td>${H ? `<td>${p.hr ? n0(p.hr) : '–'}</td>` : ''}<td>${n0(p.up)} m</td>${small ? '' : `<td>${cut === 'time' ? lay(p.dist) : clock(p.time)}</td>`}</tr>`).join('')}</tbody></table></div>`;
    wireSeg('#rpCut', (k) => { cut = k; pieces(); });
  }
  // this ride beside the others on the same course
  let sort = null; const peers = () => rides().filter((r) => r.course === R.course && (!R.aim || (r.aim && !r.aim.pretend === !R.aim.pretend)) && (r.id === R.id || (r.dist > 300 && r.time > 60))).sort((a, b) => a.start - b.start);
  function others() {
    const box = $('#rpOthers'), L = peers(), i = L.findIndex((r) => r.id === R.id), from = Math.max(0, Math.min(i - 5, L.length - 12)), show = L.slice(from, from + 12), lap = R.bestLap && L.filter((r) => r.bestLap && r.layout === R.layout).length > 1;
    const kinds = { ...(R.aim ? { perfect: ['“Perfect”', (r) => perfectly(r.aim) * 100, (v) => `${n0(v)} %`, 'The higher the dot, the longer your heart was where you wanted it.'] } : {}), ...(lap ? { lap: ['Best lap', (r) => (r.layout === R.layout && r.bestLap) || 0, clock, 'The higher the dot, the faster the lap.'] } : {}), speed: ['Speed', (r) => r.dist / r.time * 3.6, (v) => `${v.toFixed(1)} km/h`, 'The higher the dot, the faster the ride.'], power: ['Power', (r) => r.avgW, (v) => `${n0(v)} watts`, 'The higher the dot, the harder you pushed.'] }; if (!kinds[sort]) sort = Object.keys(kinds)[0];
    const [, f, u, note] = kinds[sort], times = (a, b) => { const by = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((q) => (b - a) / q <= 5) || 3600, out = []; for (let v = Math.ceil(a / by) * by; v <= b; v += by) out.push(v); return out; };
    box.innerHTML = `${lead(placeWords(R, L, sort, f, u))}<div class="sec-h"><h3>${R.aim ? 'Your last heart rate rides' : `Your last rides on ${esc(nameOf(R.course))}`}</h3>${seg('rpKind', Object.entries(kinds).map(([k, v]) => [k, v[0]]), sort)}</div>
      ${trend({ list: show.map((r) => ({ v: f(r), cur: r.id === R.id, lab: r.id === R.id ? 'This ride' : fmtDate(r.start), tip: `${r.id === R.id ? 'This ride' : `${fmtDate(r.start)}, ${at2(r.start)}`}: ${f(r) ? u(f(r)) : 'no full lap'}` })), colour: sort === 'perfect' ? PARTS[0][2] : sort === 'speed' ? colourOf('v') : sort === 'power' ? colourOf('w') : '#ffcf6b', W: fullW(), up: sort !== 'lap', unit: (v) => (sort === 'lap' ? clock(v) : String(v)), tell: u, ticks: sort === 'lap' ? times : (a, b) => steps(a, b, 4), label: `${kinds[sort][0]} of your last rides here` })}<p class="rp-hint">${note}</p>`;
    wireSeg('#rpKind', (k) => { sort = k; others(); }); tips(box);
  }
  function numbers() {
    const { P, wavg, laps, real, kg } = D, all = T ? Math.max(T.n, (T.end - T.start) / 1000) : R.all, end = all ? R.start + all * 1000 : null, stop = T ? T.stops.reduce((s, q) => s + q[1], 0) : 0, done = laps.filter((l) => l.done), kj = R.kj || (P ? P.work : 0), list = [];
    const add = (name, val, more = '') => list.push(`<div><dt>${name}${more ? `<small>${more}</small>` : ''}</dt><dd>${val}</dd></div>`);
    add('Day', esc(fmtDate(R.start, { day: 'numeric', month: 'long', year: 'numeric' }))); add('Started', at2(R.start)); if (end) add('Finished', at2(end)); add('Riding time', clock(R.time), 'the clock waits while you stand still'); if (all && all - R.time > 5) add('With all breaks', clock(all), T && T.stops.length ? `${T.stops.length} break${T.stops.length === 1 ? '' : 's'}, ${clock(stop)} in all` : '');
    add('Distance', `${fmtKm(R.dist, 2)} km`); if (R.laps) add('Full laps', R.laps); if (R.bestLap) add('Best lap', clock(R.bestLap)); if (R.bestBack) add('Best lap the other way round', clock(R.bestBack)); if (done.length > 1) add('Average lap', clock(done.reduce((s, l) => s + l.time, 0) / done.length));
    add('Average speed', `${kmh(R.time ? R.dist / R.time : 0)} km/h`); if (R.maxV) add('Top speed', `${kmh(R.maxV)} km/h`);
    add('Climbing', `${n0(R.elev)} m`); if (P) { add('Going down', `${n0(P.down + Math.max(0, R.elev - P.up))} m`); if (!R.aim) { add('Highest point', `${n0(P.top)} m`, 'above the sea'); add('Lowest point', `${n0(P.low)} m`, 'above the sea'); } let hi = 0, lo = 0; for (let i = 0; i < T.n; i++) { hi = Math.max(hi, T.g[i]); lo = Math.min(lo, T.g[i]); } add('Steepest uphill', `${(hi / 10).toFixed(1)} %`); add('Steepest downhill', `${(-lo / 10).toFixed(1)} %`); }
    add('Average power', `${n0(D.w)} W`); if (kg && real) add('Power for your weight', `${(D.w / kg).toFixed(2)} W/kg`, `at ${kg} kg`); if (wavg) add('Weighted average power', `${n0(wavg)} W`, 'hard parts count for more'); if (real) add('Highest power', `${n0(T ? best(T, 1).w : R.wmax)} W`, 'for one second');
    if (P && P.legs && (real || whose(T))) { let up = 0; for (let i = 0; i < T.n; i++) if (T.w[i] > 0) up++; if (up < T.n - 5) add('Power while pedalling', `${n0(P.work * 1000 / up)} W`, 'without the rolling'); add('Pedalling', clock(up)); add('Rolling', clock(T.n - up)); }
    add('Work', `${n0(kj)} kJ`, 'what reached the pedals'); add('Calories burnt', fmtKcal(burnt(R))); add('Chocolate bars burnt', bars(burnt(R)).toFixed(2), `${BAR} calories each`); if (R.time > 600) add('Calories an hour', n0(burnt(R) / R.time * 3600));
    if (R.aim) { const a = R.aim; add('Heart rate you picked', `${a.at} bpm`); add('On “Perfect”', clock(a.perfect), `${Math.round(perfectly(a) * 100)} % of the time after the warm-up`); add('“Go faster”', clock(a.faster)); add('“Go slower”', clock(a.slower)); }
    const { hr, cad } = D; if (hr) { add('Average heart rate', `${n0(hr[0])} bpm`); add('Highest heart rate', `${n0(hr[1])} bpm`); if (P && P.w > 0 && real) add('Watts for each heartbeat', (P.w / hr[0]).toFixed(2), 'more is fitter'); } if (cad) { add('Average RPM', n0(cad[0]), 'turns of the legs a minute, without the rolling'); add('Highest RPM', n0(cad[1])); } if (P && P.turns) add('Turns of the pedals', n0(P.turns));
    return `<section class="st-sec"><h3>All the numbers</h3><dl class="nums">${list.join('')}</dl></section>`;
  }
  const explained = () => `<section class="st-sec"><h3>What the words mean</h3><dl class="wds">${WORDS.map(([w, s]) => `<div><dt>${w}</dt><dd>${s}</dd></div>`).join('')}</dl></section>
    <section class="st-sec"><h3>How it is worked out</h3><ul class="rp-how"><li><b>Power</b> ${D.by === FROM_SPEED ? 'is worked out from the speed your trainer sends.' : D.real ? 'comes from your trainer, second by second.' : 'is the game rider’s steady pace, because no trainer was connected.'}</li>
    <li><b>Calories</b> come from that power: every kilojoule you push into the pedals burns about one calorie. Your weight counts through the hills: a heavier rider takes longer to get up them, and so burns more on the same lap.</li>
    <li><b>Riding time</b> only runs while you ride. Breaks are counted separately.</li><li><b>Climbs</b> are the longer uphill parts of the course. The time runs from the bottom to the top of each.</li>${T && !D.hr ? '<li>With a <b>heart-rate strap</b> or a watch that sends its pulse over Bluetooth, this page shows your heart rate too.</li>' : ''}</ul></section>`;

  // ---- what can be tapped
  const again = (id, html) => { $(id).outerHTML = html; tips($(id)); };
  function wire() {
    if (root._wired) return; root._wired = true;
    const act = (e) => {
      const d = e.target.closest('[data-do]'); if (d) {
        const k = d.dataset.do; if (k === 'whole') clear(); else if (k === 'closer' && lit) { const [a, b] = lit.at, m = Math.max(10, (b - a) * 0.2); chart.zoom(a - m, b + m); tell(); }
        else if (k === 'table') { const s = d.closest('.st-sec'), on = s.querySelector('.st-table').classList.toggle('hidden') === false; s.querySelector('.rp-cols').classList.toggle('hidden', on); d.setAttribute('aria-pressed', String(on)); d.textContent = on ? 'Graph' : 'Table'; }
        else if (k === 'everybody') { const on = d.closest('.st-sec').querySelector('.ld').classList.toggle('all'); d.setAttribute('aria-pressed', String(on)); d.textContent = on ? 'Show fewer' : 'Show everybody'; }
        else if (k === 'ftp') { FTP.set(null); again('#rpPow', effortTime()); $('#rpPow input').focus({ preventScroll: true }); } else if (k === 'pulse') { PULSE.set(null); again('#rpHeart', heart()); $('#rpHeart input').focus({ preventScroll: true }); } else if (k === 'guess') { FTP.set(+d.dataset.v); again('#rpPow', effortTime()); }
        return; }
      const m = e.target.closest('[data-t]'); if (m) { lit = null; chart.light(null); rmap.light(null); chart.zoom(); chart.moveTo(+m.dataset.t); mark(m); $('#rpWhole').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const p = e.target.closest('[data-a]'); if (p) { if (!chart.whole) chart.zoom(); choose(+p.dataset.a, +p.dataset.b, p.dataset.name, true); mark(p); }
    };
    const mark = (e) => { root.querySelectorAll('.on-now').forEach((q) => q.classList.remove('on-now')); e.classList.add('on-now'); };
    const pickTab = (k, focus) => { tab = k; fill(); const b = $(`#tab-${k}`); if (focus) b.focus({ preventScroll: true }); const bar = $('#rpTabs'), y = bar.offsetTop; if (root.scrollTop > y) root.scrollTop = y - 4; };
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) pickTab(b.dataset.tab); });
    root.addEventListener('keydown', (e) => { const b = e.target.closest && e.target.closest('[data-tab]'), k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!b || !k) return; const all = tabs().map((q) => q[0]), i = (all.indexOf(tab) + k + all.length) % all.length; pickTab(all[i], true); e.preventDefault(); });
    root.addEventListener('click', act); root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-a]')) act(e); });
    root.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, i = f.querySelector('input'), v = Math.round(parseFloat(i.value)), ftp = f.dataset.form === 'ftp', o = ftp ? FTP : PULSE; if (!(v >= +i.min && v <= +i.max)) { i.setCustomValidity(`Please type a number from ${i.min} to ${i.max}`); i.reportValidity(); i.addEventListener('input', () => i.setCustomValidity(''), { once: true }); return; } o.set(v); again(ftp ? '#rpPow' : '#rpHeart', ftp ? effortTime() : heart()); });
  }
  return { open, close, isOpen, get ride() { return R; } };
}
