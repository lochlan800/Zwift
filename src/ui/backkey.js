// The back button of a phone (and the browser's back arrow) closes what is open on top of the game, a ride's page or My stats, or pauses
// the ride, instead of leaving the game. Whatever opens says how it is closed; when it is closed in another way it says so too.
const open = []; let quiet = 0;
export function opened(close) { if (open.includes(close)) return; open.push(close); try { history.pushState({ hb: open.length }, ''); } catch (e) { open.pop(); } }
export function closed(close) { const i = open.indexOf(close); if (i < 0) return; open.splice(i, 1); quiet++; try { history.back(); } catch (e) { quiet--; } }
addEventListener('popstate', () => { if (quiet > 0) { quiet--; return; } const c = open.pop(); if (c) c(); });
