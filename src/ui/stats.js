// Ride history + stats. Each finished ride is one record. Records live in browser storage (always: works offline
// and outside claude.ai) and, when the page runs as a claude.ai Artifact with the `db` + `user` capabilities, also
// in the viewer's own private store (data/users/<id>/...), so stats follow the rider across devices.
// Nothing here is shared with other viewers.

import { ID_RE } from '../courses/registry.js';
import { moveHtml } from './moverides.js';
import { BAR, bars, burnt, chocolate, fmtBars, fmtKcal } from './burn.js';
import { FAMILIES, WEATHERS, badgesOf, left, medal, stand, yours } from './badges.js';
import { aimOf, real as heartRide } from '../made/aim.js';
import { ordinal } from './placing.js';
import { dayNo, mondayOf, readGoals, weekGoal, weekNo } from './goals.js';

export { yours };

const LS_KEY = 'hb.rides.v1';
const MAX_RIDES = 4000, FAR = 400;   // so many rides are kept here (some 300 bytes each), and so many are looked for in the store of a claude.ai page

// Each ride records its course id and that course's layout version (src/courses/<id>.json "layout"): bump the layout
// when a course's line changes, so laps and ghosts ridden on the old line stop counting as bests (the rides
// themselves stay in the history). The functions below take the course registry (src/courses/registry.js).

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
// what a ride has kept since the game records every second (ride/sums.js digest): whose watts, the time with breaks, best efforts, heart and legs
const whole = (v, hi) => Math.max(0, Math.min(hi, Math.round(num(v)))), pair = (a, hi) => (Array.isArray(a) && a.length === 2 && num(a[1]) > 0 ? [whole(a[0], hi), whole(a[1], hi)] : null);
function more(r) {
  const o = {}, hr = pair(r.hr, 255), cad = pair(r.cad, 254), aim = aimOf(r.aim); if (aim) o.aim = aim; if (r.by === 0 || r.by === 1 || r.by === 2) o.by = r.by; if (num(r.all) > 0) o.all = whole(r.all, 1e7);
  if (Array.isArray(r.pw) && r.pw.length === 8) { o.pw = r.pw.map((v) => whole(v, 65535)); o.wmax = whole(r.wmax, 65535); } if (num(r.wavg) > 0) o.wavg = whole(r.wavg, 65535); if (hr) o.hr = hr; if (cad) o.cad = cad; if (Array.isArray(r.wx)) { const wx = WEATHERS.filter((w) => r.wx.includes(w)); if (wx.length) o.wx = wx; }
  if (num(r.of) > 1 && num(r.place) >= 1 && num(r.place) <= num(r.of)) { o.place = whole(r.place, 999); o.of = whole(r.of, 999); } return o;   // (where you came among the riders of that day)
}
// records from storage are untrusted: keep only known numeric fields
function clean(r) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{4,40}$/.test(r.id)) return null;
  return {
    id: r.id, start: num(r.start), time: Math.max(0, num(r.time)), dist: Math.max(0, num(r.dist)), elev: Math.max(0, num(r.elev)),
    kj: Math.max(0, num(r.kj)), maxV: Math.max(0, num(r.maxV)), avgW: Math.max(0, num(r.avgW)), laps: Math.max(0, Math.floor(num(r.laps))),
    bestLap: r.bestLap == null ? null : Math.max(0, num(r.bestLap)) || null, ...(num(r.bestBack) > 0 ? { bestBack: num(r.bestBack) } : {}),   // (the best lap the other way round)
    course: typeof r.course === 'string' && ID_RE.test(r.course) ? r.course : 'horbury',   // rides from before courses existed were Horbury
    layout: Math.max(1, Math.floor(num(r.layout, 1))), ...(num(r.kcal) > 0 ? { kcal: num(r.kcal) } : {}),   // (only where the calories are not the measured work: see burn.js)
    ...more(r),
  };
}

function readLocal() {
  try { const a = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); return Array.isArray(a) ? a.map(clean).filter(Boolean) : []; } catch (e) { return []; }
}
function writeLocal(rides) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(rides.slice(0, MAX_RIDES))); } catch (e) { /* storage blocked: keep in memory */ }
}

function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }
// ghost from storage is untrusted: a positive lap time and a non-decreasing list of lap distances in decimetres
function cleanGhost(g) {
  if (!g || typeof g !== 'object' || !Array.isArray(g.pts) || g.pts.length < 20 || g.pts.length > 40000) return null;
  const lapTime = num(g.lapTime), dt = num(g.dt);
  if (!(lapTime > 30) || !(dt >= 0.1 && dt <= 5)) return null;
  const pts = []; let last = 0;
  for (const p of g.pts) { const n = Math.round(num(p, NaN)); if (!Number.isFinite(n) || n < last) return null; pts.push(n); last = n; }
  return { lapTime, dt, pts, date: num(g.date) };
}

// where the best laps of a course are kept: the way there and the other way round, ridden by the game's own rider or by you. (Among rides that go to
// another place all but the first have a name with a tail, `<course>~back`, which an older version of the game passes over)
const TAILS = ['', '~back', '~me', '~me~back'], ghostsOf = (c) => TAILS.map((tail) => ({ key: c.ghostKey + tail.replace(/~/g, '.'), doc: c.ghostDoc + tail.replace(/~/g, '-'), tail }));

export function createStatsStore(onChange) {
  let rides = readLocal().sort((a, b) => b.start - a.start);
  let col = null;                        // db collection for this viewer, once known
  const writing = new Map();             // id -> promise chain (one write at a time per document)
  const queued = new Map();              // id -> latest record waiting to be written
  const emit = () => { try { onChange && onChange(rides); } catch (e) { console.error(e); } };

  function put(r) {
    const i = rides.findIndex((x) => x.id === r.id);
    if (i >= 0) rides[i] = r; else rides.push(r);
    rides.sort((a, b) => b.start - a.start);
    if (rides.length > MAX_RIDES) rides.length = MAX_RIDES;
  }
  function pushRemote(r) {
    if (!col) return;
    queued.set(r.id, r);
    if (writing.has(r.id)) return;      // the running write picks up the newest copy when it finishes
    const run = async () => {
      while (queued.has(r.id)) {
        const rec = queued.get(r.id); queued.delete(r.id);
        try { await col.doc(rec.id).set({ ...rec, v: 1 }); } catch (e) { if (e && e.code === 'unavailable') { await new Promise((res) => setTimeout(res, 800 + Math.random() * 800)); try { await col.doc(rec.id).set({ ...rec, v: 1 }); } catch (e2) { /* keep local copy */ } } }
      }
      writing.delete(r.id);
    };
    writing.set(r.id, run());
  }

  // connect to the viewer's private store when running as an Artifact (resolves null elsewhere)
  (async () => {
    try {
      const c = window.claude && window.claude.use ? window.claude : null;
      if (!c) return;
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      col = db.collection('data/users/' + uid);
      const snap = await col.orderBy('start', 'desc').limit(FAR).get();
      const remote = new Map();
      for (const d of snap.docs) { const r = clean(d.data()); if (r) remote.set(r.id, r); }
      // merge: keep whichever copy has ridden further (a checkpointed ride only grows); upload local-only rides
      for (const r of rides) {
        const o = remote.get(r.id);
        if (!o || r.dist > o.dist + 1) pushRemote(r);
      }
      for (const [id, r] of remote) { const l = rides.find((x) => x.id === id); if (!l || r.dist > l.dist + 1) put(r); }
      writeLocal(rides); emit();
    } catch (e) { /* signed out / not granted / offline: local stats only */ }
  })();

  // best-lap ghosts: one trace (lap distance every `dt` seconds) for each way round the course, kept locally and in the viewer's private store
  let ways = [], now = 0, me = 0;        // as in ghostsOf: { key, doc: its name in the store, ghost, at: its document, last: the write that goes on }; now: which way round, me: 2 for the rider's own laps
  const loadGhost = async (w) => {
    try {
      const c = window.claude && window.claude.use ? window.claude : null;
      if (!c) return;
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
      const uid = db && user ? await user.id() : null;
      if (!uid) return;
      const doc = db.collection('data/users/' + uid).doc(w.doc);
      w.at = doc;
      const snap = await doc.get();
      const remote = snap && snap.exists ? cleanGhost(snap.data()) : null;
      if (remote && (!w.ghost || remote.lapTime < w.ghost.lapTime - 0.05)) { w.ghost = remote; writeJSON(w.key, remote); emit(); }
      else if (w.ghost && (!remote || w.ghost.lapTime < remote.lapTime - 0.05)) pushGhost(w);
    } catch (e) { /* local only */ }
  };
  function pushGhost(w) {
    if (!w.at || !w.ghost) return;
    const g = w.ghost;
    w.last = w.last.then(() => w.at.set({ kind: 'ghost', lapTime: g.lapTime, dt: g.dt, pts: g.pts, date: g.date })).catch(() => {});
  }

  return {
    // the course being ridden (picked on the home page): loads its best-lap ghost, locally and from the viewer's store
    // (course = a registry entry: its ghostKey/ghostDoc already carry the layout version)
    setCourse(course) {
      if (ways.length || !course) return;
      ways = ghostsOf(course).map(({ key, doc }) => ({ key, doc, ghost: cleanGhost(readJSON(key)), at: null, last: Promise.resolve() }));
      // a best lap from before the two were kept apart is the rider's own when the ride it comes from is
      for (const k of [0, 1]) { const a = ways[k], b = ways[k + 2], of = k ? 'bestBack' : 'bestLap'; if (a.ghost && !b.ghost && rides.some((r) => r.course === course.id && r.layout === course.layout && r[of] && Math.abs(r[of] - a.ghost.lapTime) < 0.06 && yours(r))) { b.ghost = a.ghost; writeJSON(b.key, b.ghost); } }
      ways.forEach(loadGhost);
    },
    // who rides now: true when the watts come from a trainer. The rider races their own best lap, never one of the game's own rider
    rider(mine) { me = mine ? 2 : 0; },
    // which way round the course is ridden now: 0 the way there, 1 the way back. Each has its own best lap
    way(k) { now = k ? 1 : 0; },
    ghost: () => (ways[now + me] ? ways[now + me].ghost : null),
    // offer a finished lap; kept only if it beats the stored best. Returns true when it became the new ghost.
    offerLap(lapTime, dt, ptsMetres) {
      const g = cleanGhost({ lapTime, dt, pts: ptsMetres.map((d) => Math.round(d * 10)), date: Date.now() });
      const w = ways[now + me]; if (!w || !g || (w.ghost && g.lapTime >= w.ghost.lapTime)) return false;
      w.ghost = g; writeJSON(w.key, g); pushGhost(w); emit();
      return true;
    },
    all: () => rides,
    // save (or update) a ride in progress or just finished; ignores rides under 100 m
    save(r) {
      const c = clean(r); if (!c || c.dist < 100) return;
      put(c); writeLocal(rides); pushRemote(c); emit();
    },
    // takes rides out of the list, and gives them back for `restore` (the ghost keeps the best lap: it is stored by itself)
    remove(ids) { const out = rides.filter((r) => ids.includes(r.id)); if (!out.length) return out; rides = rides.filter((r) => !ids.includes(r.id)); for (const r of out) { queued.delete(r.id); if (col) Promise.resolve(writing.get(r.id)).then(() => col.doc(r.id).delete()).catch(() => {}); } writeLocal(rides); emit(); return out; },
    restore(list) { for (const x of list) { const c = clean(x); if (c) { put(c); pushRemote(c); } } writeLocal(rides); emit(); },
    // everything that can go along to another place (moverides.js): all rides, and every course's best lap on its current line
    async giveAll(reg) {
      const far = (doc) => (col ? Promise.race([col.doc(doc).get().then((s) => (s && s.exists ? cleanGhost(s.data()) : null)).catch(() => null), new Promise((res) => setTimeout(res, 2500, null))]) : null);
      const laps = await Promise.all(reg.list.flatMap((c) => ghostsOf(c).map(async ({ key, doc, tail }) => { const a = cleanGhost(readJSON(key)), b = await far(doc), g = a && b ? (b.lapTime < a.lapTime ? b : a) : a || b; return g && { course: c.id + tail, layout: c.layout, ...g }; })));
      return { rides, ghosts: laps.filter(Boolean) };
    },
    // rides and best laps from another place: what is new or better stays. How many that were
    takeAll({ rides: R, ghosts: G }, reg) {
      let n = 0, laps = 0;
      for (const x of R.slice(0, MAX_RIDES)) { const c = clean(x); if (!c || c.dist < 100) continue; const l = rides.find((y) => y.id === c.id); if (l && c.dist <= l.dist + 1) continue; if (!l) n++; put(c); pushRemote(c); }
      for (const x of G) {
        const id = String(x.course), cut = id.indexOf('~'), c = reg.get(cut < 0 ? id : id.slice(0, cut)), k = cut < 0 ? 0 : TAILS.indexOf(id.slice(cut)), g = c && k >= 0 && Number(x.layout) === c.layout ? cleanGhost(x) : null, G = g && ghostsOf(c)[k], is = g && cleanGhost(readJSON(G.key)); if (!g || (is && is.lapTime <= g.lapTime)) continue;
        writeJSON(G.key, g); laps++; const w = ways.find((q) => q.key === G.key); if (w) { w.ghost = g; pushGhost(w); } else if (col) { const d = col.doc(G.doc); d.get().then((s) => { const o = s && s.exists ? cleanGhost(s.data()) : null; if (!o || g.lapTime < o.lapTime) return d.set({ kind: 'ghost', ...g }); }).catch(() => {}); }
      }
      if (n || laps) { writeLocal(rides); emit(); } return { rides: n, laps };
    },
  };
}

// ------------------------------------------------------------------ aggregation
export function summarize(rides, reg, goals = []) {
  const T = { rides: rides.length, dist: 0, time: 0, elev: 0, kj: 0, kcal: 0, laps: 0, rpm: null };
  const R = { bestLapBy: Object.create(null), bestBackBy: Object.create(null), longest: null, fastest: null, topSpeed: null, climb: null, burn: null, perfect: null, power: null, legs: null };
  for (const r of rides) { T.dist += r.dist; T.time += r.time; T.elev += r.elev; T.kj += r.kj; T.kcal += burnt(r); T.laps += r.laps; if (heartRide(r) && r.aim.perfect > (R.perfect ? R.perfect.v : 0)) R.perfect = { v: r.aim.perfect, r }; }
  // records are from the rides the rider pedalled, once there are any; laps from the game's own rider only stand where there is no other yet
  const own = rides.filter(yours); { let s = 0, t = 0; for (const r of own.some((q) => q.cad) ? own : rides) if (r.cad) { s += r.cad[0] * r.time; t += r.time; } if (t) T.rpm = s / t; }   // (how fast the legs turn: your own, once a trainer has counted them)
  for (const r of own) { if (r.wmax && r.wmax > (R.power ? R.power.v : 0)) R.power = { v: r.wmax, r }; if (r.cad && r.cad[1] > (R.legs ? R.legs.v : 0)) R.legs = { v: r.cad[1], r }; }
  for (const r of own.length ? own : rides) {
    // laps only compare within the same course, on its current line
    for (const [of, by] of [['bestLap', R.bestLapBy], ['bestBack', R.bestBackBy]]) { const b = by[r.course]; if (r[of] && reg && r.layout === reg.layout(r.course) && (!b || r[of] < b.v)) by[r.course] = { v: r[of], r }; }
    if (!R.longest || r.dist > R.longest.v) R.longest = { v: r.dist, r };
    const avg = r.time > 60 ? r.dist / r.time : 0;
    if (r.dist >= 1000 && (!R.fastest || avg > R.fastest.v)) R.fastest = { v: avg, r };
    if (!R.topSpeed || r.maxV > R.topSpeed.v) R.topSpeed = { v: r.maxV, r };
    if (!R.climb || r.elev > R.climb.v) R.climb = { v: r.elev, r };
    if (burnt(r) > (R.burn ? R.burn.v : 0)) R.burn = { v: burnt(r), r };
  }
  if (own.length) for (const [of, by] of [['bestLap', R.bestLapBy], ['bestBack', R.bestBackBy]]) { const seen = { ...by }; for (const r of rides) if (r[of] && !seen[r.course] && reg && r.layout === reg.layout(r.course) && (!by[r.course] || r[of] < by[r.course].v)) by[r.course] = { v: r[of], r }; }
  // weekly distance, last 12 weeks (oldest first)
  const W = weekNo(Date.now()), today = dayNo(Date.now());
  const weeks = [];
  for (let i = 11; i >= 0; i--) weeks.push({ start: mondayOf(W - i), dist: 0, rides: 0, time: 0, kcal: 0 });
  for (const r of rides) { const k = weekNo(r.start) - W + 11; if (k >= 0 && k < 12) { weeks[k].dist += r.dist; weeks[k].rides++; weeks[k].time += r.time; weeks[k].kcal += burnt(r); } }
  // this week by day (Mon..Sun)
  const d0 = W * 7 - 3, days = Array.from({ length: 7 }, (_, i) => ({ dist: 0, today: d0 + i === today }));
  for (const r of rides) { const k = dayNo(r.start) - d0; if (k >= 0 && k < 7) days[k].dist += r.dist; }
  const km = T.dist / 1000;
  const level = Math.floor(Math.sqrt(km / 5)) + 1;   // (on the page this is your RANK: the levels are the made-up worlds, race/levels.js)
  const lo = 5 * (level - 1) ** 2, hi = 5 * level ** 2;
  return { T, R, own: own.length, weeks, days, goal: weekGoal(rides, goals), level, levelP: Math.min(1, (km - lo) / (hi - lo)), toNext: Math.max(0, hi - km), week: weeks[11] };
}

// ------------------------------------------------------------------ formatting
export const fmtDur = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
export const fmtHours = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; };
export const fmtKm = (m, d = 1) => (m / 1000).toFixed(d);
export const fmtDate = (t, opt) => new Date(t).toLocaleDateString(undefined, opt || { day: 'numeric', month: 'short' });
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  legs: '<circle cx="12" cy="12" r="3.6"/><path d="M14.3 9.3l3.200-3.800M15.200 5.500h4.800M9.700 14.700l-3.200 3.800M4 18.500h4.800"/>',
  dist: '<path d="M4 18c3-8 6 0 9-6s5-6 7-6"/><circle cx="4" cy="18" r="1.6"/><circle cx="20" cy="6" r="1.6"/>',
  time: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 3h5"/>',
  elev: '<path d="M3 19l6-9 4 5 3-4 5 8z"/>',
  rides: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2.5 7"/>',
  kj: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  laps: '<path d="M4 12a8 8 0 1 1 3 6.2"/><path d="M4 19v-5h5"/>',
  trophy: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>',
  fire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 3 4 0-3-1-5 0-7z"/>',
  mtn: '<path d="M3 19l6-9 4 5 3-4 5 8z"/>',
  podium: '<path d="M9 21V9.500h6V21M9 21H3v-7h6M15 21h6v-4.500h-6"/><path d="M12 2.700l1 2 2.200.300-1.600 1.500.400 2.200-2-1-2 1 .400-2.200L8.800 5l2.200-.300z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  heart: '<path d="M12 20C5 15 3.5 11.5 3.5 8.7A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.5 1.7C20.5 11.5 19 15 12 20z"/>',
};
export const ic = (k) => (k === 'choc' ? chocolate('ic-choc') : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`);

// ------------------------------------------------------------------ home summary (side cards + profile chip)
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], some = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const flame = '<svg class="flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12.500 2c.8 4.200 5.500 6.200 5.500 11.800A6 6 0 0 1 6 14c0-3 1.900-4.800 2.300-8 1.300 1 2.300 2.300 2.900 4 .9-2.400 1.700-5 1.300-8z" fill="#ff9e3d"/><path d="M12.200 11.500c.4 2 2.600 2.900 2.600 5.300a2.900 2.900 0 0 1-5.700.2c0-1.700 1.300-2.500 1.500-4 .7.500 1.100 1 1.300 1.800.3-1 .5-2.200.3-3.300z" fill="#ffe08a"/></svg>';
/** the goal for the week: how to choose one, or how far it is. choose: the question is open */
export function goalHtml(G, choose) {
  if (G.goal == null || choose) return `<p class="gl-q">On how many days a week would you like to ride?</p><div class="gl-pick" role="group" aria-label="Days a week">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" data-goal="${n}" aria-pressed="${n === G.goal}">${n}</button>`).join('')}</div>`;
  const more = G.goal - G.done, dots = Array.from({ length: Math.max(G.goal, G.done) }, (_, i) => `<i class="${i < G.done ? 'on' : ''}"></i>`).join(''), row = (n) => `${some(n, 'week')} in a row`;
  const say = G.reached ? (G.weeks > 1 ? `Goal reached. That makes ${row(G.weeks)}!` : 'Goal reached. Well done!')
    : G.rest ? `Last week was a rest. ${some(more, 'more day')} this week and your ${some(G.weeks, 'week')} go on.` : G.weeks ? `${some(more, 'more day')} and it is ${row(G.weeks + 1)}.` : `${some(more, 'more day')} to your goal. Rest days are fine.`;
  return `<div class="gl-row"><span class="gl-dots" aria-hidden="true">${dots}</span><b>${G.done} of ${some(G.goal, 'day')}</b><button type="button" class="gl-ch" data-change>Change</button></div><p class="gl-say">${say}</p>`;
}
/** a badge that is still to come, with how far it is */
export const nextHtml = (b) => `<div class="bn">${medal(b)}<div><b>${esc(b.name)}</b><span>${esc(b.how)}</span>${b.of > 1 || b.half ? `<i class="bn-bar"><i style="width:${Math.max(2, b.part * 100).toFixed(1)}%"></i></i>` : ''}${left(b) ? `<small>${esc(left(b))}</small>` : ''}</div></div>`;

export function renderHome(el, rides, reg, course, back = false, choose = false) {
  const goals = readGoals(), S = summarize(rides, reg, goals), B = badgesOf(rides, reg, goals);
  el.level.textContent = S.level;
  el.levelSub.textContent = `Rank ${S.level} · ${fmtKm(S.T.dist, S.T.dist < 100000 ? 1 : 0)} km`;
  el.ring.style.setProperty('--p', S.levelP.toFixed(3));
  const bl = course ? (back ? S.R.bestBackBy : S.R.bestLapBy)[course] : null;
  el.best.textContent = bl ? fmtDur(bl.v) : '—';
  // this week card
  const maxD = Math.max(1, ...S.days.map((d) => d.dist));
  el.weekKm.textContent = fmtKm(S.week.dist);
  el.weekSub.textContent = `${S.week.rides} ride${S.week.rides === 1 ? '' : 's'} · ${fmtHours(S.week.time)}`;
  el.weekBars.innerHTML = S.days.map((d, i) => `<div class="wb${d.today ? ' today' : ''}" title="${DAYS[i]}: ${fmtKm(d.dist)} km">`
    + `<i style="height:${d.dist > 0 ? Math.max(8, (d.dist / maxD) * 100).toFixed(0) : 0}%"></i><span>${'MTWTFSS'[i]}</span></div>`).join('');
  el.streak.innerHTML = S.goal.weeks ? `${flame}${some(S.goal.weeks, 'week')} in a row` : ''; el.streak.classList.toggle('on', S.goal.weeks > 0);
  el.goal.innerHTML = goalHtml(S.goal, choose);
  el.badgeN.textContent = `${B.got.length} of ${B.all.length}`; el.badges.innerHTML = `${B.got.length ? `<div class="bd-line">${B.got.slice(0, 6).map((b) => `<span title="${esc(b.name)}">${medal(b)}</span>`).join('')}</div>` : ''}${B.next.length ? `<h4>Next ones</h4>${B.next.slice(0, 2).map(nextHtml).join('')}` : ''}`;
  el.weekBurn.innerHTML = `${chocolate()}<span><b>${fmtBars(S.week.kcal)}</b> chocolate bars · <b>${fmtKcal(S.week.kcal)}</b> calories burnt</span>`;
  // lifetime
  el.lifeKcal.textContent = fmtKcal(S.T.kcal); el.lifeBars.innerHTML = fmtBars(S.T.kcal) + chocolate();
  el.lifeKm.textContent = fmtKm(S.T.dist);
  el.lifeTime.textContent = fmtHours(S.T.time);
  el.lifeElev.textContent = Math.round(S.T.elev).toLocaleString();
  el.lifeRides.textContent = S.T.rides;
  // last ride
  const r = rides[0], card = el.last.closest('.card'); if (r) { card.setAttribute('role', 'button'); card.tabIndex = 0; card.setAttribute('aria-label', 'Your last ride: see all of it'); } else { card.removeAttribute('role'); card.removeAttribute('tabindex'); card.removeAttribute('aria-label'); }
  if (r) {
    el.last.innerHTML = `<div class="lr-top"><span>${esc(fmtDate(r.start, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span>${esc(new Date(r.start).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }))}</span></div>`
      + `<div class="lr-grid"><div><b>${fmtKm(r.dist, 2)}</b><span>km</span></div><div><b>${fmtDur(r.time)}</b><span>time</span></div>`
      + `<div><b>${(r.time > 0 ? r.dist / r.time * 3.6 : 0).toFixed(1)}</b><span>km/h avg</span></div><div><b>${Math.round(r.elev)}</b><span>m climb</span></div>`
      + `<div><b>${Math.round(r.avgW)}</b><span>watts avg</span></div><div><b>${r.cad ? r.cad[0] : '–'}</b><span>RPM avg</span></div>`
      + `<div><b>${fmtKcal(burnt(r))}</b><span>calories burnt</span></div><div><b>${fmtBars(burnt(r))}${chocolate()}</b><span>chocolate bars burnt</span></div></div>`;
  } else el.last.innerHTML = '<p class="empty-s">No rides yet. Your first ride will show up here.</p>';
  return S;
}

// the collection in My stats: what you have, then the nearest ones; all of them, family by family, on request
function badgeSection(B) {
  const tile = (b) => `<div class="bd${b.at != null ? ' got' : ''}">${medal(b)}<b>${esc(b.name)}</b><span>${esc(b.how)}</span><small>${b.at != null ? esc(fmtDate(b.at, { day: 'numeric', month: 'short', year: 'numeric' })) : esc(stand(b))}</small></div>`, few = [...B.got.slice(0, 8), ...B.next];
  return `<section class="st-sec" id="stBadges"><div class="sec-h"><h3>Badges <small>${B.got.length} of ${B.all.length}</small></h3><button class="tbl-btn" id="bdAll" aria-expanded="false">Show all</button></div>
      <div class="bd-grid" id="bdFew">${few.map(tile).join('')}</div>
      <div class="hidden" id="bdFull">${FAMILIES.map(([f, name]) => { const L = B.all.filter((b) => b.family === f); return L.length ? `<h4>${esc(name)}</h4><div class="bd-grid">${L.map(tile).join('')}</div>` : ''; }).join('')}</div>
    </section>`;
}

// ------------------------------------------------------------------ full stats screen
// on.open(id): a ride of the list was tapped; on.remove(ids): these rides are to go
export function renderStats(root, rides, reg, on = {}) {
  const goals = readGoals(), S = summarize(rides, reg, goals), B = badgesOf(rides, reg, goals);
  const T = S.T;
  const avgSpd = T.time > 0 ? T.dist / T.time * 3.6 : 0;
  const tiles = [
    ['dist', fmtKm(T.dist), 'km', 'Distance'], ['time', fmtHours(T.time), '', 'Ride time'], ['elev', Math.round(T.elev).toLocaleString(), 'm', 'Climbing'],
    ['rides', T.rides, '', 'Rides'], ['fire', fmtKcal(T.kcal), '', 'Calories burnt'], ['choc', fmtBars(T.kcal), '', 'Chocolate bars burnt'], ['laps', T.laps, '', 'Laps'], ['gauge', avgSpd.toFixed(1), 'km/h', 'Average speed'],
    ['bolt', T.time > 0 ? Math.round(T.kj * 1000 / T.time) : 0, 'W', 'Average power'], ['legs', T.rpm ? Math.round(T.rpm) : '–', '', 'Average RPM (leg turns a minute)'],
  ];
  const courseRecs = reg ? reg.list.filter((c) => (!c.picker.hidden && !c.made) || S.R.bestLapBy[c.id]) : [];
  const cname = (id) => { const c = reg && reg.get(id); return c ? c.name : id; };
  const rec = (k, label, val, r, more = '') => `<div class="pr${val ? '' : ' none'}">${ic(k)}<div class="pr-t"><span>${label}</span><b>${val || '—'}</b>`
    + `${r ? `<small>${esc(fmtDate(r.start, { day: 'numeric', month: 'short', year: 'numeric' }))}${more}</small>` : '<small>Not set yet</small>'}</div></div>`;
  // weekly charts: one measure each, so one colour and no legend (the title names it); each bar tells its week on hover and focus, the table has all the numbers
  const W = Math.round(Math.max(330, Math.min(600, (window.innerWidth || 600) - 70))), H = W < 420 ? 190 : 200, padL = 34, padB = 26, padT = 12, n = S.weeks.length, step = (W - padL - 8) / n, bw = Math.min(24, step - 6);
  const weekly = (cls, val, tell, label) => {
    const most = Math.max(...S.weeks.map(val), 1), raw = most / 4, p = 10 ** Math.floor(Math.log10(raw)), by = [1, 2, 5, 10].find((m) => raw / p <= m + 1e-9) * p, top = Math.ceil(most / by - 1e-9) * by, y = (v) => H - padB - (v / top) * (H - padB - padT);
    let out = '';
    for (let v = 0; v <= top + by / 9; v += by) { const yy = y(v).toFixed(1); out += `<line x1="${padL}" x2="${W - 4}" y1="${yy}" y2="${yy}" class="gl${v ? '' : ' base'}"/><text x="${padL - 6}" y="${(+yy + 3.5).toFixed(1)}" class="ax" text-anchor="end">${+v.toFixed(1)}</text>`; }
    S.weeks.forEach((w, i) => {
      const x = padL + i * step + (step - bw) / 2, yy = y(val(w)), h = H - padB - yy, r = Math.min(4, h), rx = Math.min(4, bw / 2);
      out += `<g class="bar" tabindex="0" data-tip="${esc(`Week of ${fmtDate(w.start)}: ${tell(w)}`)}"><rect class="hit" x="${(padL + i * step).toFixed(1)}" y="${padT}" width="${step.toFixed(1)}" height="${H - padB - padT}"/>`
        + (h > 0.5 ? `<path class="mk${i === n - 1 ? ' cur' : ''}" d="M${x.toFixed(1)},${(H - padB).toFixed(1)}V${(yy + r).toFixed(1)}q0,-${r.toFixed(1)} ${rx},-${r.toFixed(1)}H${(x + bw - rx).toFixed(1)}q${rx},0 ${rx},${r.toFixed(1)}V${(H - padB).toFixed(1)}Z"/>` : '')
        + (i % 2 === 1 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" class="ax" text-anchor="middle">${esc(fmtDate(w.start))}</text>` : '') + '</g>';
    });
    return `<div class="chart ${cls}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${out}</svg><div class="tip" role="status"></div></div>`;
  };
  const kmChart = weekly('far', (w) => w.dist / 1000, (w) => `${(w.dist / 1000).toFixed(1)} km, ${w.rides} ride${w.rides === 1 ? '' : 's'}`, 'Weekly distance in kilometres for the last 12 weeks');
  const barChart = weekly('sweet', (w) => bars(w.kcal), (w) => `${fmtBars(w.kcal)} chocolate bars, ${fmtKcal(w.kcal)} calories`, 'Chocolate bars burnt each week, for the last 12 weeks');
  const placed = rides.some((r) => r.place);   // (rides from before there were other riders have none)
  const row = (r) => `<tr tabindex="0" data-ride="${esc(r.id)}"><td><i class="pick" aria-hidden="true"></i><span class="wd">${esc(fmtDate(r.start, { weekday: 'short' }))} </span>${esc(fmtDate(r.start))}</td><td>${esc(cname(r.course))}</td><td>${fmtKm(r.dist, 2)}</td>`
    + `<td>${fmtDur(r.time)}</td>${placed ? `<td>${r.place ? `${ordinal(r.place)} of ${r.of}` : '–'}</td>` : ''}<td>${fmtBars(burnt(r))}</td><td>${fmtKcal(burnt(r))}</td><td>${(r.time > 0 ? r.dist / r.time * 3.6 : 0).toFixed(1)}</td><td>${Math.round(r.avgW)}</td><td>${r.cad ? r.cad[0] : '–'}</td><td>${Math.round(r.elev)}</td><td>${r.bestLap ? fmtDur(r.bestLap) : r.bestBack ? `<span title="the other way round">${fmtDur(r.bestBack)} ↺</span>` : '—'}</td></tr>`, recent = rides.slice(0, 25).map(row).join('');
  const weekRows = S.weeks.slice().reverse().map((w) => `<tr><td>${esc(fmtDate(w.start))}</td><td>${(w.dist / 1000).toFixed(1)}</td><td>${w.rides}</td><td>${fmtHours(w.time)}</td><td>${fmtBars(w.kcal)}</td><td>${fmtKcal(w.kcal)}</td></tr>`).join('');

  root.innerHTML = `
  <div class="st-wrap">
    <header class="st-head">
      <button class="back-btn" id="statsBack" aria-label="Back to home"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div><div class="kicker">Your profile</div><h2>My stats</h2></div>
      <div class="st-level"><div class="lvl-ring big" style="--p:${S.levelP.toFixed(3)}"><span>${S.level}</span></div>
        <div><b>Rank ${S.level}</b><small>${S.toNext.toFixed(1)} km to rank ${S.level + 1}</small></div></div>
    </header>
    ${rides.length ? '' : `<div class="st-empty">${ic('rides')}<div><b>No rides recorded yet</b><span>Hit Ride on the home page. Distance, time, climbing and your lap records are saved automatically as you ride.</span></div></div>`}
    <section class="st-sec"><h3>Lifetime</h3>
      <div class="tiles life">${tiles.map(([k, v, u, l]) => `<div class="tile">${ic(k)}<b>${v}<em>${u}</em></b><span>${l}</span></div>`).join('')}</div>
      <div class="st-sub">1 chocolate bar <b>= ${BAR} calories</b><i></i>Weeks in a row <b>${S.goal.weeks}${S.goal.best > S.goal.weeks ? `, most ${S.goal.best}` : ''}</b></div>
    </section>
    ${badgeSection(B)}
    <div class="st-cols">
      <section class="st-sec"><h3>Personal records</h3>${S.own && S.own < rides.length ? '<p class="pr-note">From the rides you pedalled yourself. Rides by the game’s own rider, when no trainer was connected, don’t count here.</p>' : ''}
        <div class="prs">
          ${courseRecs.map((c) => { const b = S.R.bestLapBy[c.id]; return rec('trophy', `${c.topology === 'p2p' ? 'Best time' : 'Fastest lap'}, ${c.name}`, b && fmtDur(b.v), b && b.r); }).join('')}
          ${courseRecs.map((c) => { const b = S.R.bestBackBy[c.id]; return b ? rec('trophy', `Fastest lap, ${c.name}, the other way round`, fmtDur(b.v), b.r) : ''; }).join('')}
          ${rec('flag', 'Longest ride', S.R.longest && `${fmtKm(S.R.longest.v, 2)} km`, S.R.longest && S.R.longest.r)}
          ${rec('gauge', 'Fastest average', S.R.fastest && `${(S.R.fastest.v * 3.6).toFixed(1)} km/h`, S.R.fastest && S.R.fastest.r)}
          ${rec('bolt', 'Top speed', S.R.topSpeed && S.R.topSpeed.v > 0 && `${(S.R.topSpeed.v * 3.6).toFixed(1)} km/h`, S.R.topSpeed && S.R.topSpeed.v > 0 && S.R.topSpeed.r)}
          ${rec('bolt', 'Highest power', S.R.power && `${S.R.power.v} W`, S.R.power && S.R.power.r, ' · for a second')}
          ${rec('legs', 'Fastest legs', S.R.legs && `${S.R.legs.v} RPM`, S.R.legs && S.R.legs.r)}
          ${rec('mtn', 'Most climbing in a ride', S.R.climb && S.R.climb.v > 0 && `${Math.round(S.R.climb.v)} m`, S.R.climb && S.R.climb.v > 0 && S.R.climb.r)}
          ${S.R.perfect ? rec('heart', 'Longest on “Perfect” in a heart rate ride', fmtDur(S.R.perfect.v), S.R.perfect.r, ` · at ${S.R.perfect.r.aim.at} beats a minute`) : ''}
          ${rec('choc', 'Most chocolate bars in a ride', S.R.burn && fmtBars(S.R.burn.v), S.R.burn && S.R.burn.r, S.R.burn ? ` · ${fmtKcal(S.R.burn.v)} calories` : '')}
        </div>
      </section>
      <section class="st-sec chart-sec"><div class="sec-h"><h3 id="wkTitle">Weekly distance <small>km, last 12 weeks</small></h3>
        <button class="tbl-btn" id="wkTbl" aria-pressed="false">Table</button></div>
        <div id="wkCharts">${kmChart}<h3 class="second">Weekly chocolate bars <small>burnt, last 12 weeks</small></h3>${barChart}</div>
        <table class="st-table hidden" id="wkTable"><thead><tr><th>Week of</th><th>km</th><th>Rides</th><th>Time</th><th aria-label="Chocolate bars">${chocolate()}</th><th>Calories</th></tr></thead><tbody>${weekRows}</tbody></table>
      </section>
    </div>
    <section class="st-sec" id="stRides"><div class="sec-h"><h3>${rides.length > 25 ? 'Recent rides' : 'Your rides'} <small>tap one to see all of it</small></h3>${rides.length ? '<span class="ed"><button class="tbl-btn" data-ed="all">Pick all</button><button class="tbl-btn bad" data-ed="go">Delete</button><button class="tbl-btn" data-ed="mode">Delete rides</button></span>' : ''}</div>
      ${rides.length ? `<div class="tbl-scroll"><table class="st-table tap"><thead><tr><th>Date</th><th>Course</th><th>km</th><th>Time</th>${placed ? '<th>Place</th>' : ''}<th aria-label="Chocolate bars">${chocolate()}</th><th>Calories</th><th>km/h</th><th>Watts</th><th>RPM</th><th>Climb m</th><th>Best lap</th></tr></thead><tbody>${recent}</tbody></table></div>${rides.length > 25 ? `<button class="tbl-btn" id="stMore">Show all ${rides.length} rides</button>` : ''}`
        : '<p class="empty-s">Your rides will be listed here.</p>'}
    </section>
    ${moveHtml()}
    <p class="st-note">Stats are saved on this device${window.claude ? ' and, when you are signed in, to your private Claude storage so they follow you between devices' : ''}. Only you can see them.</p>
  </div>`;

  // the list of rides: tap one to see all of it; or pick some and delete them
  { const sec = root.querySelector('#stRides'), body = sec.querySelector('tbody'), go = sec.querySelector('[data-ed="go"]'), all = sec.querySelector('[data-ed="all"]'), mode = sec.querySelector('[data-ed="mode"]'), picked = () => [...body.querySelectorAll('tr.on')].map((r) => r.dataset.ride);
    const count = () => { const n = picked().length; go.disabled = !n; go.textContent = n ? `Delete ${n} ride${n === 1 ? '' : 's'}` : 'Delete'; all.textContent = n && n === body.rows.length ? 'Pick none' : 'Pick all'; }, picking = (y) => { sec.classList.toggle('picking', y); mode.textContent = y ? 'Done' : 'Delete rides'; if (!y) body.querySelectorAll('.on').forEach((r) => r.classList.remove('on')); count(); };
    const hit = (r) => { if (sec.classList.contains('picking')) { r.classList.toggle('on'); count(); } else if (on.open) on.open(r.dataset.ride); };
    if (body) { picking(false); body.addEventListener('click', (e) => { const r = e.target.closest('tr'); if (r) hit(r); }); body.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr')) { e.preventDefault(); hit(e.target); } });
      const more = sec.querySelector('#stMore'), full = () => { if (more && more.isConnected) { body.innerHTML = rides.map(row).join(''); more.remove(); } }; if (more) more.addEventListener('click', full);
      mode.addEventListener('click', () => picking(!sec.classList.contains('picking'))); all.addEventListener('click', () => { full(); const y = picked().length < body.rows.length; for (const r of body.rows) r.classList.toggle('on', y); count(); }); go.addEventListener('click', () => on.remove && on.remove(picked())); } }
  { const b = root.querySelector('#bdAll'); b.addEventListener('click', () => { const y = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(y)); b.textContent = y ? 'Show fewer' : 'Show all'; root.querySelector('#bdFew').classList.toggle('hidden', y); root.querySelector('#bdFull').classList.toggle('hidden', !y); }); }
  // interactions: tooltip on hover/focus, table toggle
  for (const chart of root.querySelectorAll('.chart')) {
    const tip = chart.querySelector('.tip'), hide = () => { tip.classList.remove('on'); chart.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on')); };
    const show = (g) => {
      hide(); tip.textContent = g.getAttribute('data-tip'); tip.classList.add('on'); g.classList.add('on');
      const r = g.getBoundingClientRect(), c = chart.getBoundingClientRect(), x = Math.max(0, Math.min(c.width - tip.offsetWidth, r.left - c.left + r.width / 2 - tip.offsetWidth / 2));
      tip.style.transform = `translate(${x.toFixed(0)}px, 0)`;
    };
    chart.querySelectorAll('.bar').forEach((g) => { for (const e of ['pointerenter', 'focus', 'click']) g.addEventListener(e, () => show(g)); g.addEventListener('blur', hide); });
    chart.addEventListener('pointerleave', hide);
  }
  const tb = root.querySelector('#wkTbl'), tbl = root.querySelector('#wkTable'), charts = root.querySelector('#wkCharts');
  tb.addEventListener('click', () => { const on = tbl.classList.toggle('hidden') === false; charts.classList.toggle('hidden', on); tb.setAttribute('aria-pressed', String(on)); tb.textContent = on ? 'Charts' : 'Table'; root.querySelector('#wkTitle').innerHTML = on ? 'Week by week <small>last 12 weeks</small>' : 'Weekly distance <small>km, last 12 weeks</small>'; });
}

// ------------------------------------------------------------------ route preview (map + profile) for the home card
export function drawRoutePreview(svgMap, svgProf, route) {
  const N = 220, P = [], tmp = { x: 0, y: 0, z: 0 };
  const V = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  for (let k = 0; k <= N; k++) { route.at((k / N) * route.length, V); P.push([V.x, V.z]); }
  void tmp;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const MW = 200, MH = 140, pad = 12, sc = Math.min((MW - 2 * pad) / (x1 - x0), (MH - 2 * pad) / (z1 - z0));
  const ox = (MW - (x1 - x0) * sc) / 2, oz = (MH - (z1 - z0) * sc) / 2;
  const pts = P.map(([x, z]) => [(ox + (x - x0) * sc).toFixed(1), (oz + (z - z0) * sc).toFixed(1)]);
  const d = 'M' + pts.map((p) => p.join(',')).join('L') + (route.closed && !route.lead ? 'Z' : '');
  const e = pts[pts.length - 1];
  svgMap.setAttribute('viewBox', `0 0 ${MW} ${MH}`);
  svgMap.innerHTML = `<path d="${d}" class="rm-glow"/><path d="${d}" class="rm-line"/><path d="${d}" class="rm-dash"/>`
    + (route.closed ? '' : `<rect x="${(e[0] - 5).toFixed(1)}" y="${(e[1] - 5).toFixed(1)}" width="10" height="10" rx="2" class="rm-fin"/>`)
    + `<circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="5.5" class="rm-start"/><circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="11" class="rm-pulse"/>`;
  // elevation profile
  const PW = 400, PH = 64, M = 160, ys = [];
  for (let k = 0; k <= M; k++) ys.push(route.smoothY((k / M) * route.length));
  const mn = Math.min(...ys) - 2, mx = Math.max(...ys) + 2;
  const pp = ys.map((v, k) => [(k / M * PW).toFixed(1), (PH - 4 - (v - mn) / (mx - mn) * (PH - 14)).toFixed(1)]);
  const line = 'M' + pp.map((p) => p.join(',')).join('L');
  svgProf.setAttribute('viewBox', `0 0 ${PW} ${PH}`); svgProf.setAttribute('preserveAspectRatio', 'none');
  svgProf.innerHTML = `<defs><linearGradient id="rpG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb35c" stop-opacity=".55"/><stop offset="1" stop-color="#ff8f2e" stop-opacity="0"/></linearGradient></defs>`
    + `<path d="${line}L${PW},${PH}L0,${PH}Z" fill="url(#rpG)"/><path d="${line}" class="rp-line" vector-effect="non-scaling-stroke"/>`;
}
