// The back button of a phone (and the browser's back arrow) closes what is open on top of the game, a ride's page or My stats, or pauses
// the ride, instead of leaving the game. Whatever opens says how it is closed; when it is closed in another way it says so too.
// Every open thing has one extra step in the browser's history for the button to take. The steps are put there, or taken away, a moment
// later: what closes and what opens in its place often come together ("Ride again"), and going back takes the browser a while.
const open = [], sys = globalThis.history, at = () => (sys && sys.state && sys.state.hb) || 0; let leaving = 0, due = 0;
function settle() {
  due = 0; if (leaving || !sys) return; const want = open.length;
  try { if (at() > want) { leaving = setTimeout(() => { leaving = 0; soon(); }, 1500); sys.go(want - at()); } else for (let k = at() + 1; k <= want; k++) sys.pushState({ hb: k }, ''); } catch (e) { /* no steps here: the button does what it always did */ }
}
const soon = () => { if (!due) due = setTimeout(settle, 0); };
export function opened(...close) { for (const c of close) if (!open.includes(c)) open.push(c); soon(); }
export function closed(...close) { for (const c of close) { const i = open.indexOf(c); if (i >= 0) open.splice(i, 1); } soon(); }
if (globalThis.addEventListener) addEventListener('popstate', () => { if (leaving) { clearTimeout(leaving); leaving = 0; } else if (at() < open.length) open.pop()(); soon(); });
