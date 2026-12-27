// A start that cannot go wrong twice. Every step of the loading is noted; when the browser takes the drawing away on the way (or the
// page dies without saying goodbye) the next start is a light one, and it stays light for a week or until full graphics are asked for.
// Browsers block all 3D after two such losses within two minutes, so the second try has to be the one that surely works.
const KEY = 'hb.start', WEEK = 7 * 864e5, read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
let v = read(), step = '', dead = false;
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage blocked: only this visit knows */ } };
if (v.step && !v.left) v = { light: Date.now(), why: v.step };
if (v.light && !(Date.now() - v.light < WEEK)) v = {};
delete v.step; delete v.left; write();

export const light = !!v.light;
export const lastStep = () => step;
export function note(s) { if (dead) return; step = s; v.step = s; v.left = document.hidden; write(); }
export function safe() { step = ''; delete v.step; delete v.left; write(); }   // all is well
// the drawing was taken away: true when a light start should follow by itself
export function lost() {
  if (!step || document.hidden) return false;
  dead = true; const again = !light; v = { light: Date.now(), why: step }; write(); return again;
}
export function fullAgain() { v = {}; write(); }
// closing the page or looking at something else is not a failure
const away = () => { if (v.step) { v.left = true; write(); } };
if (typeof document !== 'undefined') { addEventListener('pagehide', away); document.addEventListener('visibilitychange', () => { if (!v.step) return; v.left = document.hidden; write(); }); }
