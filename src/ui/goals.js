// The goal for the week, chosen by the rider: on how many days they want to ride; and the weeks in a row it was reached.
//
// Kind on purpose. What people hate about streaks in other apps is that one bad day takes everything away, so here a streak is counted in
// weeks, rest days are part of it, and one week off does not end it: it takes two in a row. Nothing is lost that a ride can't bring back.
// Days are counted by the calendar, not in hours, so that the weekends on which the clocks change count like all the others.
const KEY = 'hb.goal.v1', DAY = 86400000;
export const COUNTS = 1000;               // metres: from here on a ride counts as a day ridden (not somebody just having a look)
export const SAME = 'days a week';

/** the calendar day of a moment as a running number (1 January 1970 = 0), the week it is in (weeks begin on Monday), and its day of the week (Monday = 0) */
export const dayNo = (t) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
export const weekNo = (t) => Math.floor((dayNo(t) + 3) / 7);
export const weekday = (t) => (dayNo(t) + 3) % 7;
/** when that week began, as a moment (for showing its date) */
export const mondayOf = (week) => { const d = new Date((week * 7 - 3) * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };

// the goals so far: [[from which week on, days], …]. A week is measured by the goal it had, so that a new goal takes nothing away
const clean = (a) => (Array.isArray(a) ? a.filter((g) => Array.isArray(g) && Number.isInteger(g[0]) && g[1] >= 1 && g[1] <= 7).map(([w, n]) => [w, Math.floor(n)]).sort((x, y) => x[0] - y[0]) : []);
export function readGoals() { try { return clean(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) { return []; } }
/** from this week on: n days a week. Gives the new list */
export function setGoal(n, goals = readGoals(), now = Date.now()) {
  const w = weekNo(now), list = clean([...goals.filter((g) => g[0] < w), [w, Math.max(1, Math.min(7, Math.floor(n)))]]);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* it holds until the page is closed */ } return list;
}
export const goalIn = (goals, week) => { let n = goals.length ? goals[0][1] : 1; for (const g of goals) if (g[0] <= week) n = g[1]; return n; };

/** goes through the rides from old to new and says which weeks reached their goal: step(ride) gives the streak it made, or 0 */
export function weekCounter(goals) {
  let week = null, days = null, hit = null, run = 0;
  return {
    step(r) {
      if (!(r.dist >= COUNTS)) return 0; const w = weekNo(r.start); if (w !== week) { week = w; days = new Set(); } days.add(weekday(r.start));
      if (days.size < goalIn(goals, w) || hit === w) return 0; run = hit != null && w - hit <= 2 ? run + 1 : 1; hit = w; return run;
    },
    get hit() { return hit; }, get run() { return run; },
  };
}

/**
 * This week, and the weeks before it. rides: any order.
 * goal: days a week, or null when none was chosen · days: ridden, Monday to Sunday · done: how many of them · reached · weeks: in a row, this one
 * included once it is reached · best: the longest there has been · rest: last week was off, so this one has to count for the streak to go on
 */
export function weekGoal(rides, goals, now = Date.now()) {
  const W = weekNo(now), c = weekCounter(goals), days = Array(7).fill(false); let best = 0;
  for (const r of [...rides].sort((a, b) => a.start - b.start)) { if (weekNo(r.start) > W) continue; best = Math.max(best, c.step(r)); if (r.dist >= COUNTS && weekNo(r.start) === W) days[weekday(r.start)] = true; }
  const alive = c.hit != null && W - c.hit <= 2, done = days.filter(Boolean).length, goal = goals.length ? goalIn(goals, W) : null;
  return { goal, days, done, reached: c.hit === W, weeks: alive ? c.run : 0, best, rest: alive && W - c.hit === 2 };
}
